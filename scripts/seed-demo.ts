/**
 * Demo data for local development and sales demos ONLY. Creates a sample restaurant whose slug
 * starts with "demo-" (the dashboard labels it as sample data) plus demo staff and a platform admin.
 *   npm run db:seed
 * Refuses to run when NODE_ENV=production unless SEED_DEMO_ALLOW=true.
 */
import "dotenv/config";
import { eq, sql } from "drizzle-orm";
import { closeDb, db, schema, withTenant } from "../src/server/db";
import { hashPassword } from "../src/server/lib/crypto";
import { addDays, localDate, zonedToUtc } from "../src/server/lib/time";
import { findOrCreateCustomer } from "../src/server/services/customers";
import { createLink } from "../src/server/services/links";
import { enrol, recordBill } from "../src/server/services/loyalty";
import { recordConsent } from "../src/server/services/messaging";
import { createReservation, transitionReservation } from "../src/server/services/reservations";
import { provisionRestaurant } from "../src/server/services/restaurants";

if (process.env.NODE_ENV === "production" && process.env.SEED_DEMO_ALLOW !== "true") {
  throw new Error("Refusing to seed demo data in production");
}

let seed = 42;
const rand = () => ((seed = (seed * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32);
const pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)];
const TZ = "Asia/Kolkata";
const SLUG = "demo-kaapi-kitchen";

async function user(email: string, name: string, platformRole: "super_admin" | null = null) {
  const [found] = await db.select().from(schema.users).where(sql`lower(${schema.users.email}) = ${email}`);
  if (found) return found;
  const [u] = await db.insert(schema.users).values({ email, name, passwordHash: await hashPassword("demo-password-123"), platformRole }).returning();
  return u;
}

async function main() {
  const existing = await db.execute<{ restaurant_id: string }>(sql`select restaurant_id from portal_resolve_slug(${SLUG})`);
  if (existing.rows.length) {
    console.log(`Demo restaurant already exists (/r/${SLUG}). Nothing to do.`);
    return;
  }
  const owner = await user("owner@demo.regulars.test", "Anita Rao");
  const manager = await user("manager@demo.regulars.test", "Karthik Iyer");
  const reception = await user("host@demo.regulars.test", "Meera Nair");
  await user("admin@demo.regulars.test", "Platform Admin", "super_admin");
  const rid = crypto.randomUUID();

  await withTenant(rid, async (tx) => {
    await tx.insert(schema.restaurants).values({
      id: rid,
      slug: SLUG,
      name: "Kaapi Kitchen",
      legalName: "Demo restaurant (sample data)",
      timezone: TZ,
      phone: "+91 80 4000 0000",
      email: "hello@kaapi.example",
      address: "12th Main, Jayanagar, Bengaluru",
    });
    await tx.insert(schema.memberships).values([
      { restaurantId: rid, userId: owner.id, role: "owner" },
      { restaurantId: rid, userId: manager.id, role: "manager" },
      { restaurantId: rid, userId: reception.id, role: "reception" },
    ]);
    const main = await provisionRestaurant(tx, rid, owner.id);
    await tx.update(schema.branches).set({ name: "Jayanagar", address: "12th Main, Jayanagar, Bengaluru", phone: "+91 80 4000 0000" }).where(eq(schema.branches.id, main.id));
    await tx
      .update(schema.portalSettings)
      .set({
        brandColor: "#2c4a3e",
        accentColor: "#e0a43a",
        fontStyle: "serif",
        welcomeTitle: "Coffee first, then everything else",
        welcomeMessage: "Filter coffee roasted in-house, dosas off the tawa and a quiet corner to stay a while.",
        googleReviewUrl: "https://g.page/r/DEMO-REPLACE-WITH-YOUR-LINK/review",
        wifiSsid: "KaapiGuest",
        wifiPassword: "filtercoffee",
        wifiNotes: "The 5 GHz network is faster near the window tables.",
        social: { instagram: "https://instagram.com/", website: "https://example.com/" },
      })
      .where(eq(schema.portalSettings.restaurantId, rid));
    await tx
      .update(schema.loyaltyPrograms)
      .set({ name: "Kaapi Rewards", earnPoints: 1, earnPerMinor: 1000, minBillMinor: 10000, pointsExpiryDays: 365, welcomeBonus: 20, referrerBonus: 50, refereeBonus: 25, terms: "Points are added to verified bills. One point per ₹10. Points expire 12 months after they are earned." })
      .where(eq(schema.loyaltyPrograms.restaurantId, rid));
    await tx.update(schema.reservationSettings).set({ autoConfirm: false, maxParty: 8, policy: "Tables are held for 15 minutes after the booking time." }).where(eq(schema.reservationSettings.branchId, main.id));
    await tx.update(schema.operatingHours).set({ opens: "07:30", closes: "22:30" }).where(eq(schema.operatingHours.branchId, main.id));

    const [second] = await tx.insert(schema.branches).values({ restaurantId: rid, name: "Indiranagar", address: "100 Feet Road, Indiranagar" }).returning();
    await tx.insert(schema.reservationSettings).values({ restaurantId: rid, branchId: second.id, maxParty: 6 });
    await tx.insert(schema.operatingHours).values([0, 1, 2, 3, 4, 5, 6].map((w) => ({ restaurantId: rid, branchId: second.id, weekday: w, opens: "08:00", closes: "23:00" })));
    await createLink(tx, { restaurantId: rid, scope: "branch", branchId: second.id, label: "Indiranagar" });

    for (const [branch, count] of [[main, 12], [second, 6]] as const) {
      for (let i = 1; i <= count; i++) {
        const [t] = await tx
          .insert(schema.diningTables)
          .values({ restaurantId: rid, branchId: branch.id, label: String(i), capacity: i % 4 === 0 ? 6 : i % 3 === 0 ? 4 : 2, zone: i > count - 3 ? "Courtyard" : "Hall", sort: i })
          .returning();
        await createLink(tx, { restaurantId: rid, scope: "table", branchId: branch.id, tableId: t.id, label: `Table ${t.label}` });
      }
    }

    const menu: [string, string, [string, string, number, "veg" | "non_veg" | "egg" | null, string[], boolean?][]][] = [
      ["Coffee & tea", "Brewed to order", [
        ["Filter coffee", "Chicory blend, boiled milk, served in a dabara", 6000, "veg", ["dairy"], true],
        ["Cold coffee", "Filter decoction over ice with jaggery syrup", 14000, "veg", ["dairy"]],
        ["Masala chai", "Ginger, cardamom and black pepper", 5000, "veg", ["dairy"]],
        ["Black kaapi", "Strong decoction, no milk", 5000, "veg", []],
      ]],
      ["Breakfast", "Until 11:30 am", [
        ["Ghee podi dosa", "Crisp dosa with gunpowder podi and ghee", 16000, "veg", ["dairy", "sesame"], true],
        ["Masala dosa", "Potato palya, coconut chutney, sambar", 14000, "veg", ["dairy"]],
        ["Idli vada", "Two idlis and one medu vada", 11000, "veg", []],
        ["Egg kothu parotta", "Shredded parotta tossed with egg and salna", 18000, "egg", ["gluten", "egg"]],
      ]],
      ["Meals", "Served from noon", [
        ["South Indian thali", "Rice, sambar, rasam, two poriyals, curd, payasam", 26000, "veg", ["dairy"], true],
        ["Chicken chettinad", "With two appams", 32000, "non_veg", ["mustard"]],
        ["Curd rice", "Tempered with mustard and curry leaves", 13000, "veg", ["dairy", "mustard"]],
      ]],
      ["Sweets", null as unknown as string, [
        ["Kesari bath", "Semolina, saffron and ghee", 9000, "veg", ["gluten", "dairy", "nuts"]],
        ["Mysore pak", "Two pieces", 8000, "veg", ["dairy"]],
      ]],
    ];
    let cs = 10;
    for (const [cat, desc, items] of menu) {
      const [c] = await tx.insert(schema.menuCategories).values({ restaurantId: rid, name: cat, description: desc, sort: cs }).returning();
      cs += 10;
      let s = 10;
      for (const [name, d, price, diet, allergens, popular] of items) {
        await tx.insert(schema.menuItems).values({ restaurantId: rid, categoryId: c.id, name, description: d, priceMinor: price, diet, allergens, isPopular: !!popular, sort: s });
        s += 10;
      }
    }

    await tx.insert(schema.loyaltyRewards).values([
      { restaurantId: rid, name: "Free filter coffee", pointsCost: 60, sort: 1 },
      { restaurantId: rid, name: "Ghee podi dosa on us", pointsCost: 160, sort: 2 },
      { restaurantId: rid, name: "₹250 off your bill", pointsCost: 250, sort: 3 },
    ]);
    const now = new Date();
    await tx.insert(schema.offers).values([
      { restaurantId: rid, title: "Second coffee half price", description: "Every weekday before 10 am", kind: "happy_hour", startsAt: addDaysDate(now, -10), daysOfWeek: [1, 2, 3, 4, 5], dailyStart: "07:30", dailyEnd: "10:00" },
      { restaurantId: rid, title: "Weekend thali with payasam refill", description: "Saturday and Sunday lunch", kind: "weekend", startsAt: addDaysDate(now, -10), daysOfWeek: [0, 6] },
      { restaurantId: rid, title: "Members: free Mysore pak on your birthday month", kind: "member", audience: "members", startsAt: addDaysDate(now, -30), terms: "Show your rewards page to the staff." },
      { restaurantId: rid, title: "New: cold coffee with jaggery", description: "Our summer special is back", kind: "launch", startsAt: addDaysDate(now, -5), endsAt: addDaysDate(now, 25) },
    ]);
  }, owner.id);

  // Guests, verified bills and consents spread over the last 75 days.
  const first = ["Aarav", "Diya", "Rohan", "Ishita", "Kabir", "Saanvi", "Vikram", "Ananya", "Arjun", "Meghna", "Nikhil", "Pooja", "Rahul", "Sneha", "Tanvi", "Varun", "Kavya", "Siddharth", "Lakshmi", "Harish", "Neha", "Manoj", "Priya", "Aditya", "Ritu", "Suresh", "Divya", "Gautam", "Shalini", "Pranav"];
  const last = ["Sharma", "Reddy", "Menon", "Gowda", "Iyer", "Pillai", "Shetty", "Nair", "Rao", "Kulkarni", "Das", "Hegde"];
  const tables = await withTenant(rid, (tx) => tx.select().from(schema.diningTables));
  const branches = await withTenant(rid, (tx) => tx.select().from(schema.branches));
  let billNo = 1000;
  for (let i = 0; i < 46; i++) {
    const phone = `98${String(40000000 + i * 7919).padStart(8, "0")}`;
    const name = `${pick(first)} ${pick(last)}`;
    const visits = rand() < 0.35 ? 1 : 1 + Math.floor(rand() * 7);
    const startDaysAgo = 5 + Math.floor(rand() * 70);
    await withTenant(rid, async (tx) => {
      const c = await findOrCreateCustomer(tx, { restaurantId: rid, phone, name, source: rand() < 0.7 ? "portal" : "staff" });
      await tx.update(schema.customers).set({ createdAt: daysAgo(startDaysAgo + 1), ...(rand() < 0.4 ? { birthMonth: 1 + Math.floor(rand() * 12), birthDay: 1 + Math.floor(rand() * 28) } : {}) }).where(eq(schema.customers.id, c.id));
      if (rand() < 0.85) await enrol(tx, rid, c.id);
      if (rand() < 0.75) await recordConsent(tx, { restaurantId: rid, customerId: c.id, channel: "whatsapp", purpose: "transactional", granted: true, source: "portal_join", evidence: "Send me booking and rewards updates from Kaapi Kitchen on WhatsApp." });
      if (rand() < 0.5) await recordConsent(tx, { restaurantId: rid, customerId: c.id, channel: "whatsapp", purpose: "marketing", granted: true, source: "portal_join", evidence: "Send me offers and news from Kaapi Kitchen on WhatsApp. I can reply STOP at any time." });
      for (let v = 0; v < visits; v++) {
        const at = daysAgo(Math.max(0, startDaysAgo - Math.floor((v * startDaysAgo) / visits)) , 9 + Math.floor(rand() * 11));
        await recordBill(tx, { restaurantId: rid, branchId: rand() < 0.75 ? branches[0].id : branches[1].id, customerId: c.id, externalRef: `JY-${billNo++}`, amountMinor: (18 + Math.floor(rand() * 90)) * 1000, occurredAt: at, source: "staff_entry", actorUserId: reception.id });
      }
    });
  }

  // Portal traffic (scans and visits) for the last 30 days.
  await withTenant(rid, async (tx) => {
    const links = await tx.select().from(schema.portalLinks);
    const rows: (typeof schema.activityEvents.$inferInsert)[] = [];
    for (let d = 0; d < 30; d++) {
      const n = 14 + Math.floor(rand() * 22) + (new Date(daysAgo(d)).getDay() % 6 === 0 ? 14 : 0);
      for (let k = 0; k < n; k++) {
        const l = pick(links.filter((x) => x.scope === "table"));
        const vid = crypto.randomUUID();
        const at = daysAgo(d, 8 + Math.floor(rand() * 14));
        rows.push({ restaurantId: rid, type: "portal.scan", visitorId: vid, branchId: l.branchId, tableId: l.tableId, source: "customer", reliability: "verified", refType: "portal_link", refId: l.id, metadata: { via: rand() < 0.2 ? "nfc" : "qr" }, occurredAt: at });
        rows.push({ restaurantId: rid, type: "portal.visit", visitorId: vid, branchId: l.branchId, tableId: l.tableId, source: "customer", reliability: "verified", occurredAt: at });
        if (rand() < 0.7) rows.push({ restaurantId: rid, type: "menu.view", visitorId: vid, branchId: l.branchId, source: "customer", reliability: "verified", occurredAt: at });
        if (rand() < 0.08) rows.push({ restaurantId: rid, type: "review.click", visitorId: vid, source: "customer", reliability: "verified", occurredAt: at });
      }
    }
    for (let i = 0; i < rows.length; i += 500) await tx.insert(schema.activityEvents).values(rows.slice(i, i + 500));

    const comments: [number, string, "compliment" | "complaint" | "suggestion" | "general", string | null][] = [
      [5, "compliment", "compliment", "The filter coffee is exactly like home. Staff remembered my order."],
      [2, "complaint", "complaint", "Waited 25 minutes for a dosa on Sunday morning, and the table was not cleaned."],
      [4, "suggestion", "suggestion", "Would love an oat milk option for the cold coffee."],
      [5, "compliment", "compliment", "Thali was generous and the payasam refill made my day."],
      [3, "general", "general", "Good food, a bit noisy near the counter."],
      [1, "complaint", "complaint", "Found the sambar cold. The server replaced it but no apology."],
      [4, "general", "general", null],
      [5, "compliment", "compliment", "Lovely courtyard seating in the evening."],
      [3, "suggestion", "suggestion", "Please add more vegan dishes."],
      [4, "compliment", "compliment", "Quick service at breakfast."],
    ].map(([r, , c, t]) => [r as number, "", c as never, t as string | null]);
    for (const [k, [rating, , category, comment]] of comments.entries()) {
      const t = pick(tables);
      await tx.insert(schema.feedback).values({
        restaurantId: rid,
        branchId: t.branchId,
        tableId: t.id,
        isAnonymous: k % 3 !== 0,
        contactName: k % 3 === 0 ? `${pick(first)} ${pick(last)}` : null,
        contactPhone: k % 3 === 0 ? `+91981111${String(1000 + k)}` : null,
        overallRating: rating,
        ratings: { food: Math.min(5, rating + 1), service: Math.max(1, rating - (category === "complaint" ? 1 : 0)), cleanliness: rating },
        category,
        comment,
        status: k < 3 ? "new" : k < 6 ? "in_progress" : "resolved",
        createdAt: daysAgo(k * 2 + 1),
        resolvedAt: k >= 6 ? daysAgo(k * 2) : null,
      });
    }
  });

  // Reservations: upcoming pending/confirmed, past completed/no-show.
  const today = localDate(new Date(), TZ);
  const guests = ["Rohan Menon", "Ishita Rao", "Kabir Shetty", "Ananya Iyer", "Vikram Gowda", "Tanvi Das", "Siddharth Hegde", "Divya Nair"];
  for (const [i, g] of guests.entries()) {
    const date = addDays(today, (i % 4) + 1);
    const time = ["12:30", "13:00", "19:30", "20:00"][i % 4];
    try {
      await withTenant(rid, async (tx) => {
        const { reservation } = await createReservation(tx, { restaurantId: rid, branchId: branches[0].id, tz: TZ, date, time, party: 2 + (i % 4), name: g, phone: `97${String(31000000 + i * 1237).padStart(8, "0")}`, source: i % 3 === 0 ? "staff" : "portal", occasion: i === 2 ? "Anniversary" : null, actorUserId: i % 3 === 0 ? reception.id : null });
        if (i % 2 === 0 && reservation.status === "pending") await transitionReservation(tx, { restaurantId: rid, reservationId: reservation.id, to: "confirmed", actorUserId: reception.id, tz: TZ });
      });
    } catch (e) {
      console.warn("reservation skipped:", (e as Error).message);
    }
  }
  // Past bookings are inserted directly (the booking engine refuses past dates by design).
  await withTenant(rid, async (tx) => {
    for (let i = 0; i < 14; i++) {
      const date = addDays(today, -(i + 1));
      const startsAt = zonedToUtc(date, i % 2 ? "13:00" : "20:00", TZ);
      const status = i % 7 === 3 ? "no_show" : i % 9 === 4 ? "cancelled" : "completed";
      const [r] = await tx.insert(schema.reservations).values({ restaurantId: rid, branchId: branches[0].id, reference: `P${String(10000 + i)}`.slice(0, 6), guestName: `${pick(first)} ${pick(last)}`, guestPhone: `+9196${String(11000000 + i * 31).padStart(8, "0")}`, partySize: 2 + (i % 5), startsAt, endsAt: new Date(startsAt.getTime() + 90 * 60_000), status, source: pick(["portal", "staff", "whatsapp"] as const), createdAt: daysAgo(i + 4) }).returning();
      await tx.insert(schema.reservationStatusHistory).values({ restaurantId: rid, reservationId: r.id, fromStatus: null, toStatus: status, note: "Sample data" });
    }
  });

  console.log(`Demo restaurant ready: /r/${SLUG}`);
  console.log("Sign in: owner@demo.regulars.test / demo-password-123 (also manager@, host@, admin@ for the platform console)");
}

function daysAgo(n: number, hour = 12) {
  const d = localDate(new Date(Date.now() - n * 86_400_000), TZ);
  return zonedToUtc(d, `${String(hour).padStart(2, "0")}:${String(Math.floor(rand() * 59)).padStart(2, "0")}`, TZ);
}
function addDaysDate(d: Date, n: number) {
  return new Date(d.getTime() + n * 86_400_000);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(closeDb);
