import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { schema, type Tx } from "@/server/db";
import { env } from "@/server/env";
import { DomainError } from "@/server/errors";
import { getWhatsApp } from "@/server/integrations";
import { sendTemplate } from "@/server/integrations/whatsapp";
import { hmac, numericCode, safeEqualHex } from "@/server/lib/crypto";
import { logger } from "@/server/lib/logger";

const TTL_MIN = 10;
const MAX_ATTEMPTS = 5;
const MAX_PER_HOUR = 4;

const codeHash = (restaurantId: string, phone: string, code: string) => hmac(env().SESSION_SECRET, `${restaurantId}:${phone}:${code}`);

export type OtpDelivery = { channel: "whatsapp" | "dev_log" };

/**
 * Sends a 6-digit code through the restaurant's WhatsApp authentication template
 * (template name `otp_code`). Without one, development builds print the code to the server
 * log; production refuses, so a guest is never told a code was sent when it was not.
 */
export async function startOtp(tx: Tx, restaurantId: string, phone: string, ip: string | null): Promise<OtpDelivery> {
  const [{ recent }] = await tx
    .select({ recent: sql<number>`count(*)::int` })
    .from(schema.otpChallenges)
    .where(and(eq(schema.otpChallenges.phone, phone), gt(schema.otpChallenges.createdAt, new Date(Date.now() - 3600_000))));
  if (recent >= MAX_PER_HOUR) throw new DomainError("Too many codes requested. Try again in an hour.", "rate_limited");

  const code = numericCode(6);
  const wa = await getWhatsApp(tx);
  const [template] = wa
    ? await tx
        .select()
        .from(schema.messageTemplates)
        .where(and(eq(schema.messageTemplates.name, "otp_code"), eq(schema.messageTemplates.providerStatus, "approved")))
    : [];

  let channel: OtpDelivery["channel"];
  if (wa && template) {
    const res = await sendTemplate({ ...wa, to: phone, template: template.name, language: template.language, params: [code] });
    if (!res.ok) throw new DomainError("We could not send the code on WhatsApp. Check the number and try again.");
    channel = "whatsapp";
  } else if (env().DEV_ECHO_CODES) {
    logger.info("dev_otp_code", { restaurantId, phone, code });
    channel = "dev_log";
  } else {
    throw new DomainError("Phone verification is not available here yet. Ask the staff to add your visit at the counter.", "otp_unavailable");
  }

  await tx.insert(schema.otpChallenges).values({
    restaurantId,
    phone,
    codeHash: codeHash(restaurantId, phone, code),
    channel,
    ip,
    expiresAt: new Date(Date.now() + TTL_MIN * 60_000),
  });
  return { channel };
}

export async function verifyOtp(tx: Tx, restaurantId: string, phone: string, code: string) {
  const [challenge] = await tx
    .select()
    .from(schema.otpChallenges)
    .where(
      and(
        eq(schema.otpChallenges.phone, phone),
        isNull(schema.otpChallenges.consumedAt),
        gt(schema.otpChallenges.expiresAt, new Date()),
      ),
    )
    .orderBy(desc(schema.otpChallenges.createdAt))
    .limit(1)
    .for("update");
  if (!challenge) throw new DomainError("That code has expired. Request a new one.", "otp_expired");
  if (challenge.attempts >= MAX_ATTEMPTS) throw new DomainError("Too many wrong attempts. Request a new code.", "otp_locked");
  const ok = /^\d{6}$/.test(code) && safeEqualHex(challenge.codeHash, codeHash(restaurantId, phone, code));
  await tx
    .update(schema.otpChallenges)
    .set(ok ? { consumedAt: new Date() } : { attempts: challenge.attempts + 1 })
    .where(eq(schema.otpChallenges.id, challenge.id));
  if (!ok) throw new DomainError("That code is not right. Check the message and try again.", "otp_invalid");
  return true;
}
