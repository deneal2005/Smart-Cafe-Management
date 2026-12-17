"use server";

import { eq } from "drizzle-orm";
import { z } from "zod";
import { tenantAction } from "@/server/action";
import { schema, type Tx } from "@/server/db";
import { DomainError } from "@/server/errors";
import { bool, hexColor, optionalText, optionalUuid, url } from "@/lib/fields";
import { audit } from "@/server/services/activity";

/** Accepts a file id only if it belongs to this restaurant (RLS hides others). */
const ownFile = async (tx: Tx, id: string | undefined) => {
  if (!id) return null;
  const [f] = await tx.select({ id: schema.files.id }).from(schema.files).where(eq(schema.files.id, id));
  if (!f) throw new DomainError("That image could not be found. Upload it again.");
  return f.id;
};

export const saveBranding = tenantAction(
  {
    permission: "portal.manage",
    schema: z.object({
      brandColor: hexColor,
      accentColor: hexColor,
      fontStyle: z.enum(["sans", "serif"]),
      welcomeTitle: z.string().trim().max(80),
      welcomeMessage: z.string().trim().max(300),
      logoFileId: optionalUuid,
      coverFileId: optionalUuid,
    }),
  },
  async (input, ctx) => {
    await ctx.tx
      .update(schema.portalSettings)
      .set({
        brandColor: input.brandColor.toLowerCase(),
        accentColor: input.accentColor.toLowerCase(),
        fontStyle: input.fontStyle,
        welcomeTitle: input.welcomeTitle,
        welcomeMessage: input.welcomeMessage,
        logoFileId: await ownFile(ctx.tx, input.logoFileId),
        coverFileId: await ownFile(ctx.tx, input.coverFileId),
        updatedAt: new Date(),
      })
      .where(eq(schema.portalSettings.restaurantId, ctx.restaurant.id));
    await audit(ctx.tx, { restaurantId: ctx.restaurant.id, actorUserId: ctx.user.id, action: "portal.branding_updated" });
  },
);

export const saveFeatures = tenantAction(
  {
    permission: "portal.manage",
    schema: z.object({ menu: bool, loyalty: bool, offers: bool, feedback: bool, review: bool, wifi: bool, reservations: bool }),
  },
  async (features, ctx) => {
    await ctx.tx.update(schema.portalSettings).set({ features, updatedAt: new Date() }).where(eq(schema.portalSettings.restaurantId, ctx.restaurant.id));
    await audit(ctx.tx, { restaurantId: ctx.restaurant.id, actorUserId: ctx.user.id, action: "portal.features_updated", metadata: features });
  },
);

export const saveWifi = tenantAction(
  {
    permission: "portal.manage",
    schema: z
      .object({
        wifiSsid: optionalText(64),
        wifiPassword: optionalText(64),
        wifiSecurity: z.enum(["WPA", "WEP", "nopass"]),
        wifiNotes: optionalText(200),
      })
      .refine((v) => !v.wifiSsid || v.wifiSecurity === "nopass" || v.wifiPassword, { message: "Enter the password or choose open network", path: ["wifiPassword"] }),
  },
  async (input, ctx) => {
    await ctx.tx.update(schema.portalSettings).set({ ...input, updatedAt: new Date() }).where(eq(schema.portalSettings.restaurantId, ctx.restaurant.id));
  },
);

const reviewUrl = z.preprocess(
  (v) => (v === "" ? undefined : v),
  z
    .url({ protocol: /^https$/, message: "Paste the review link from your Google Business Profile" })
    .refine((u) => /(^|\.)(google\.[a-z.]+|g\.page|goo\.gl|maps\.app\.goo\.gl)$/.test(new URL(u).hostname), "Use a google.com, g.page or goo.gl review link")
    .optional(),
);

export const saveLinks = tenantAction(
  {
    permission: "portal.manage",
    schema: z.object({
      googleReviewUrl: reviewUrl,
      instagram: url,
      facebook: url,
      youtube: url,
      whatsapp: url,
      website: url,
      privacyContact: optionalText(120),
    }),
  },
  async (input, ctx) => {
    const [current] = await ctx.tx.select().from(schema.portalSettings).where(eq(schema.portalSettings.restaurantId, ctx.restaurant.id));
    const social = {
      ...(current?.social ?? {}),
      instagram: input.instagram,
      facebook: input.facebook,
      youtube: input.youtube,
      whatsapp: input.whatsapp,
      website: input.website,
    };
    await ctx.tx
      .update(schema.portalSettings)
      .set({ googleReviewUrl: input.googleReviewUrl ?? null, social, privacyContact: input.privacyContact, updatedAt: new Date() })
      .where(eq(schema.portalSettings.restaurantId, ctx.restaurant.id));
  },
);
