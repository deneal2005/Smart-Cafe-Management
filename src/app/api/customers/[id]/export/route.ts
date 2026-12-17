import { getRestaurantContext } from "@/server/auth/context";
import { withTenant } from "@/server/db";
import { audit } from "@/server/services/activity";
import { exportCustomerData } from "@/server/services/customers";

/** Data-access request: everything held about one customer, as JSON. Logged in the audit trail. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getRestaurantContext();
  if (!ctx) return new Response("Sign in required", { status: 401 });
  if (!ctx.can("customers.privacy")) return new Response("Forbidden", { status: 403 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response("Not found", { status: 404 });
  try {
    const data = await withTenant(
      ctx.restaurant.id,
      async (tx) => {
        const out = await exportCustomerData(tx, id);
        await audit(tx, { restaurantId: ctx.restaurant.id, actorUserId: ctx.user.id, action: "customer.exported", targetType: "customer", targetId: id });
        return out;
      },
      ctx.user.id,
    );
    return new Response(JSON.stringify({ exportedAt: new Date().toISOString(), restaurant: ctx.restaurant.name, ...data }, null, 2), {
      headers: { "Content-Type": "application/json", "Content-Disposition": `attachment; filename="customer-${id}.json"`, "Cache-Control": "no-store" },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
