"use server";

import { eq } from "drizzle-orm";
import { z } from "zod";
import { tenantAction } from "@/server/action";
import { schema } from "@/server/db";
import { optionalText, text } from "@/lib/fields";
import { audit } from "@/server/services/activity";

const validTz = z.string().refine((tz) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}, "Choose a valid time zone");

export const saveProfile = tenantAction(
  {
    permission: "restaurant.manage",
    schema: z.object({
      name: text(100),
      legalName: optionalText(150),
      phone: optionalText(30),
      email: z.preprocess((v) => (v === "" ? null : v), z.email("Enter a valid email").nullable()),
      address: optionalText(300),
      timezone: validTz,
    }),
  },
  async (v, ctx) => {
    await ctx.tx.update(schema.restaurants).set(v).where(eq(schema.restaurants.id, ctx.restaurant.id));
    await audit(ctx.tx, { restaurantId: ctx.restaurant.id, actorUserId: ctx.user.id, action: "restaurant.updated", metadata: { fields: Object.keys(v) } });
  },
);

export const sendSupportRequest = tenantAction(
  { permission: "restaurant.manage", schema: z.object({ subject: text(120), body: text(3000) }) },
  async (v, ctx) => {
    await ctx.tx.insert(schema.supportTickets).values({ ...v, restaurantId: ctx.restaurant.id, openedBy: ctx.user.id });
  },
);
