import { eq } from "drizzle-orm";
import { db, schema, withTenant } from "@/server/db";
import { hashPassword } from "@/server/lib/crypto";
import { provisionRestaurant } from "@/server/services/restaurants";

let n = 0;

/** Creates an isolated restaurant with owner, default branch and a few tables. */
export async function makeRestaurant(name = "Test Cafe") {
  n++;
  const [user] = await db
    .insert(schema.users)
    .values({ email: `owner${n}-${Date.now()}@example.test`, name: "Owner", passwordHash: await hashPassword("password-123") })
    .returning();
  const restaurantId = crypto.randomUUID();
  const out = await withTenant(
    restaurantId,
    async (tx) => {
      await tx.insert(schema.restaurants).values({ id: restaurantId, slug: `test-${n}-${Date.now()}`, name });
      await tx.insert(schema.memberships).values({ restaurantId, userId: user.id, role: "owner" });
      const branch = await provisionRestaurant(tx, restaurantId, user.id);
      const tables = await tx
        .insert(schema.diningTables)
        .values([
          { restaurantId, branchId: branch.id, label: "T1", capacity: 2 },
          { restaurantId, branchId: branch.id, label: "T2", capacity: 4 },
        ])
        .returning();
      return { branch, tables };
    },
    user.id,
  );
  return { restaurantId, userId: user.id, ...out };
}

export async function setProgram(restaurantId: string, values: Partial<typeof schema.loyaltyPrograms.$inferInsert>) {
  await withTenant(restaurantId, (tx) =>
    tx.update(schema.loyaltyPrograms).set(values).where(eq(schema.loyaltyPrograms.restaurantId, restaurantId)),
  );
}
