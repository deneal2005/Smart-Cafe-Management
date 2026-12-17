/**
 * Database schema. Every tenant-owned table carries `restaurant_id` and is protected by
 * row-level security (see drizzle/0001_security.sql). Money is stored in minor units (paise).
 */
import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  index,
  inet,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  time,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
/** Wall-clock time, so several rows written in one transaction keep their real order. */
const recordedAt = () => timestamp("created_at", { withTimezone: true }).notNull().default(sql`clock_timestamp()`);
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();
const tenant = () =>
  uuid("restaurant_id")
    .notNull()
    .references(() => restaurants.id, { onDelete: "cascade" });
const ts = (name: string) => timestamp(name, { withTimezone: true });

/* ───────────────────────────── Enums ───────────────────────────── */

export const platformRole = pgEnum("platform_role", ["super_admin", "support_admin", "billing_admin"]);
export const userStatus = pgEnum("user_status", ["active", "disabled"]);
export const restaurantStatus = pgEnum("restaurant_status", ["active", "suspended"]);
export const memberRole = pgEnum("member_role", [
  "owner",
  "manager",
  "marketing",
  "reception",
  "staff",
  "analyst",
]);
export const memberStatus = pgEnum("member_status", ["active", "invited", "disabled"]);
export const linkScope = pgEnum("link_scope", ["restaurant", "branch", "table"]);
export const tableStatus = pgEnum("table_status", ["available", "out_of_service"]);
export const dietType = pgEnum("diet_type", ["veg", "non_veg", "egg", "vegan"]);
export const offerAudience = pgEnum("offer_audience", ["everyone", "members"]);
export const consentChannel = pgEnum("consent_channel", ["whatsapp", "sms", "email"]);
export const consentPurpose = pgEnum("consent_purpose", ["marketing", "transactional"]);
export const consentStatus = pgEnum("consent_status", ["granted", "withdrawn"]);
export const eventReliability = pgEnum("event_reliability", ["verified", "self_reported", "inferred"]);
export const billSource = pgEnum("bill_source", ["staff_entry", "pos", "payment"]);
export const billStatus = pgEnum("bill_status", ["posted", "refunded"]);
export const loyaltyKind = pgEnum("loyalty_kind", [
  "earn",
  "bonus",
  "redeem",
  "reverse_earn",
  "reverse_redeem",
  "adjust",
  "expire",
]);
export const redemptionStatus = pgEnum("redemption_status", ["issued", "used", "cancelled", "expired"]);
export const referralStatus = pgEnum("referral_status", ["pending", "rewarded", "rejected"]);
export const reservationStatus = pgEnum("reservation_status", [
  "pending",
  "confirmed",
  "seated",
  "completed",
  "cancelled",
  "no_show",
]);
export const reservationSource = pgEnum("reservation_source", [
  "portal",
  "website",
  "whatsapp",
  "staff",
  "assistant",
]);
export const feedbackStatus = pgEnum("feedback_status", ["new", "under_review", "in_progress", "resolved"]);
export const feedbackCategory = pgEnum("feedback_category", ["compliment", "complaint", "suggestion", "general"]);
export const integrationStatus = pgEnum("integration_status", [
  "not_configured",
  "connected",
  "error",
  "disconnected",
]);
export const messageStatus = pgEnum("message_status", [
  "queued",
  "sending",
  "sent",
  "delivered",
  "read",
  "failed",
  "skipped",
]);
export const messagePurpose = pgEnum("message_purpose", ["marketing", "transactional", "service"]);
export const campaignStatus = pgEnum("campaign_status", [
  "draft",
  "scheduled",
  "sending",
  "sent",
  "cancelled",
]);
export const executionStatus = pgEnum("execution_status", ["scheduled", "running", "done", "skipped", "failed"]);
export const subscriptionStatus = pgEnum("subscription_status", [
  "trialing",
  "active",
  "past_due",
  "cancelled",
  "expired",
]);
export const invoiceStatus = pgEnum("invoice_status", ["open", "paid", "void"]);
export const fileVisibility = pgEnum("file_visibility", ["public", "private"]);
export const conversationStatus = pgEnum("conversation_status", ["open", "handed_over", "closed"]);

/* ───────────────────────────── Platform (global) ───────────────────────────── */

export const users = pgTable(
  "users",
  {
    id: id(),
    email: text("email").notNull(),
    name: text("name").notNull(),
    passwordHash: text("password_hash").notNull(),
    platformRole: platformRole("platform_role"),
    status: userStatus("status").notNull().default("active"),
    emailVerifiedAt: ts("email_verified_at"),
    lastLoginAt: ts("last_login_at"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("users_email_key").on(sql`lower(${t.email})`)],
);

export const sessions = pgTable(
  "sessions",
  {
    id: id(),
    tokenHash: text("token_hash").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    activeRestaurantId: uuid("active_restaurant_id"),
    ip: inet("ip"),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
    lastSeenAt: ts("last_seen_at").notNull().defaultNow(),
    expiresAt: ts("expires_at").notNull(),
    revokedAt: ts("revoked_at"),
  },
  (t) => [uniqueIndex("sessions_token_hash_key").on(t.tokenHash), index("sessions_user_idx").on(t.userId)],
);

export const passwordResetTokens = pgTable(
  "password_reset_tokens",
  {
    id: id(),
    tokenHash: text("token_hash").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: ts("expires_at").notNull(),
    usedAt: ts("used_at"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("password_reset_tokens_hash_key").on(t.tokenHash)],
);

export type PlanEntitlements = {
  features: string[];
  limits: { branches: number; staff: number; monthlyMessages: number };
};

export const subscriptionPlans = pgTable(
  "subscription_plans",
  {
    id: id(),
    code: text("code").notNull(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    interval: text("interval", { enum: ["month", "year"] }).notNull(),
    priceMinor: bigint("price_minor", { mode: "number" }).notNull(),
    currency: text("currency").notNull().default("INR"),
    trialDays: integer("trial_days").notNull().default(14),
    entitlements: jsonb("entitlements").$type<PlanEntitlements>().notNull(),
    isActive: boolean("is_active").notNull().default(true),
    sort: integer("sort").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("subscription_plans_code_key").on(t.code)],
);

/* ───────────────────────────── Restaurants ───────────────────────────── */

export const restaurants = pgTable(
  "restaurants",
  {
    id: id(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    legalName: text("legal_name"),
    status: restaurantStatus("status").notNull().default("active"),
    timezone: text("timezone").notNull().default("Asia/Kolkata"),
    currency: text("currency").notNull().default("INR"),
    locale: text("locale").notNull().default("en-IN"),
    country: text("country").notNull().default("IN"),
    phone: text("phone"),
    email: text("email"),
    address: text("address"),
    suspendedAt: ts("suspended_at"),
    suspensionReason: text("suspension_reason"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("restaurants_slug_key").on(t.slug)],
);

export type SocialLinks = {
  instagram?: string;
  facebook?: string;
  youtube?: string;
  whatsapp?: string;
  website?: string;
  other?: { label: string; url: string }[];
};
export type PortalFeatures = {
  menu: boolean;
  loyalty: boolean;
  offers: boolean;
  feedback: boolean;
  review: boolean;
  wifi: boolean;
  reservations: boolean;
};

/** Customer-portal branding and public restaurant information (one row per restaurant). */
export const portalSettings = pgTable("portal_settings", {
  restaurantId: uuid("restaurant_id")
    .primaryKey()
    .references(() => restaurants.id, { onDelete: "cascade" }),
  logoFileId: uuid("logo_file_id"),
  coverFileId: uuid("cover_file_id"),
  brandColor: text("brand_color").notNull().default("#1d6b52"),
  accentColor: text("accent_color").notNull().default("#e0a43a"),
  fontStyle: text("font_style", { enum: ["sans", "serif"] }).notNull().default("sans"),
  welcomeTitle: text("welcome_title").notNull().default(""),
  welcomeMessage: text("welcome_message").notNull().default(""),
  googleReviewUrl: text("google_review_url"),
  wifiSsid: text("wifi_ssid"),
  wifiPassword: text("wifi_password"),
  wifiSecurity: text("wifi_security", { enum: ["WPA", "WEP", "nopass"] }).notNull().default("WPA"),
  wifiNotes: text("wifi_notes"),
  social: jsonb("social").$type<SocialLinks>().notNull().default({}),
  features: jsonb("features")
    .$type<PortalFeatures>()
    .notNull()
    .default({ menu: true, loyalty: true, offers: true, feedback: true, review: true, wifi: true, reservations: true }),
  privacyContact: text("privacy_contact"),
  updatedAt: updatedAt(),
});

export const memberships = pgTable(
  "memberships",
  {
    id: id(),
    restaurantId: tenant(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: memberRole("role").notNull(),
    /** Extra permissions granted on top of the role. */
    grants: text("grants").array().notNull().default(sql`'{}'::text[]`),
    /** Permissions removed from the role. */
    revokes: text("revokes").array().notNull().default(sql`'{}'::text[]`),
    /** Null = every branch. */
    branchIds: uuid("branch_ids").array(),
    status: memberStatus("status").notNull().default("active"),
    invitedBy: uuid("invited_by"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("memberships_restaurant_user_key").on(t.restaurantId, t.userId),
    index("memberships_user_idx").on(t.userId),
  ],
);

export const branches = pgTable(
  "branches",
  {
    id: id(),
    restaurantId: tenant(),
    name: text("name").notNull(),
    address: text("address"),
    phone: text("phone"),
    mapsUrl: text("maps_url"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [index("branches_restaurant_idx").on(t.restaurantId)],
);

export const diningTables = pgTable(
  "restaurant_tables",
  {
    id: id(),
    restaurantId: tenant(),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    capacity: smallint("capacity").notNull(),
    zone: text("zone"),
    status: tableStatus("status").notNull().default("available"),
    reservable: boolean("reservable").notNull().default(true),
    isActive: boolean("is_active").notNull().default(true),
    sort: integer("sort").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("restaurant_tables_branch_label_key").on(t.branchId, t.label),
    index("restaurant_tables_restaurant_idx").on(t.restaurantId),
    check("restaurant_tables_capacity_check", sql`${t.capacity} between 1 and 50`),
  ],
);

/** A stable public identifier printed as a QR code and written to NFC tags. Both open /t/{code}. */
export const portalLinks = pgTable(
  "portal_links",
  {
    id: id(),
    restaurantId: tenant(),
    code: text("code").notNull(),
    scope: linkScope("scope").notNull(),
    branchId: uuid("branch_id").references(() => branches.id, { onDelete: "cascade" }),
    tableId: uuid("table_id").references(() => diningTables.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    replacedById: uuid("replaced_by_id"),
    createdAt: createdAt(),
    deactivatedAt: ts("deactivated_at"),
  },
  (t) => [
    uniqueIndex("portal_links_code_key").on(t.code),
    index("portal_links_restaurant_idx").on(t.restaurantId),
    check(
      "portal_links_scope_check",
      sql`(${t.scope} = 'restaurant' and ${t.branchId} is null and ${t.tableId} is null)
       or (${t.scope} = 'branch' and ${t.branchId} is not null and ${t.tableId} is null)
       or (${t.scope} = 'table' and ${t.branchId} is not null and ${t.tableId} is not null)`,
    ),
  ],
);

/* ───────────────────────────── Files ───────────────────────────── */

export const files = pgTable(
  "files",
  {
    id: id(),
    restaurantId: tenant(),
    visibility: fileVisibility("visibility").notNull(),
    storageKey: text("storage_key").notNull(),
    mime: text("mime").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    sha256: text("sha256").notNull(),
    uploadedBy: uuid("uploaded_by"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("files_storage_key_key").on(t.storageKey), index("files_restaurant_idx").on(t.restaurantId)],
);

/* ───────────────────────────── Menu ───────────────────────────── */

export const menuCategories = pgTable(
  "menu_categories",
  {
    id: id(),
    restaurantId: tenant(),
    name: text("name").notNull(),
    description: text("description"),
    sort: integer("sort").notNull().default(0),
    isActive: boolean("is_active").notNull().default(true),
    /** Null = every branch. */
    branchIds: uuid("branch_ids").array(),
    createdAt: createdAt(),
  },
  (t) => [index("menu_categories_restaurant_idx").on(t.restaurantId, t.sort)],
);

export const menuItems = pgTable(
  "menu_items",
  {
    id: id(),
    restaurantId: tenant(),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => menuCategories.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    priceMinor: bigint("price_minor", { mode: "number" }).notNull(),
    imageFileId: uuid("image_file_id"),
    /** Null = the restaurant has not stated it. Never inferred. */
    diet: dietType("diet"),
    allergens: text("allergens").array().notNull().default(sql`'{}'::text[]`),
    tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
    isPopular: boolean("is_popular").notNull().default(false),
    isRecommended: boolean("is_recommended").notNull().default(false),
    isAvailable: boolean("is_available").notNull().default(true),
    sort: integer("sort").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("menu_items_category_idx").on(t.categoryId, t.sort),
    index("menu_items_restaurant_idx").on(t.restaurantId),
    check("menu_items_price_check", sql`${t.priceMinor} >= 0`),
  ],
);

export const menuItemVariants = pgTable(
  "menu_item_variants",
  {
    id: id(),
    restaurantId: tenant(),
    itemId: uuid("item_id")
      .notNull()
      .references(() => menuItems.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    priceMinor: bigint("price_minor", { mode: "number" }).notNull(),
    sort: integer("sort").notNull().default(0),
  },
  (t) => [index("menu_item_variants_item_idx").on(t.itemId), check("menu_item_variants_price_check", sql`${t.priceMinor} >= 0`)],
);

/** Branch-specific price or availability. A null column means "use the item default". */
export const menuItemBranchOverrides = pgTable(
  "menu_item_branch_overrides",
  {
    restaurantId: tenant(),
    itemId: uuid("item_id")
      .notNull()
      .references(() => menuItems.id, { onDelete: "cascade" }),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id, { onDelete: "cascade" }),
    priceMinor: bigint("price_minor", { mode: "number" }),
    isAvailable: boolean("is_available"),
  },
  (t) => [primaryKey({ columns: [t.itemId, t.branchId] })],
);

/* ───────────────────────────── Offers ───────────────────────────── */

export const offers = pgTable(
  "offers",
  {
    id: id(),
    restaurantId: tenant(),
    title: text("title").notNull(),
    description: text("description"),
    imageFileId: uuid("image_file_id"),
    kind: text("kind").notNull().default("special"),
    startsAt: ts("starts_at").notNull(),
    endsAt: ts("ends_at"),
    /** 0 = Sunday. Null = every day. */
    daysOfWeek: smallint("days_of_week").array(),
    dailyStart: time("daily_start"),
    dailyEnd: time("daily_end"),
    audience: offerAudience("audience").notNull().default("everyone"),
    branchIds: uuid("branch_ids").array(),
    terms: text("terms"),
    perCustomerLimit: integer("per_customer_limit"),
    totalLimit: integer("total_limit"),
    isActive: boolean("is_active").notNull().default(true),
    sort: integer("sort").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("offers_restaurant_idx").on(t.restaurantId, t.startsAt)],
);

export const offerRedemptions = pgTable(
  "offer_redemptions",
  {
    id: id(),
    restaurantId: tenant(),
    offerId: uuid("offer_id")
      .notNull()
      .references(() => offers.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    branchId: uuid("branch_id"),
    recordedBy: uuid("recorded_by"),
    createdAt: createdAt(),
  },
  (t) => [index("offer_redemptions_offer_idx").on(t.offerId, t.customerId)],
);

/* ───────────────────────────── Customers & CRM ───────────────────────────── */

export const customers = pgTable(
  "customers",
  {
    id: id(),
    restaurantId: tenant(),
    phone: text("phone_e164"),
    name: text("name"),
    email: text("email"),
    birthMonth: smallint("birth_month"),
    birthDay: smallint("birth_day"),
    anniversary: date("anniversary"),
    phoneVerifiedAt: ts("phone_verified_at"),
    source: text("source").notNull(),
    referralCode: text("referral_code").notNull(),
    referredById: uuid("referred_by_id"),
    /** Derived from verified visits only (bills, completed reservations). */
    visitCount: integer("visit_count").notNull().default(0),
    lastVisitAt: ts("last_visit_at"),
    verifiedSpendMinor: bigint("verified_spend_minor", { mode: "number" }).notNull().default(0),
    notes: text("notes"),
    anonymizedAt: ts("anonymized_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("customers_restaurant_phone_key").on(t.restaurantId, t.phone),
    uniqueIndex("customers_restaurant_referral_key").on(t.restaurantId, t.referralCode),
    index("customers_restaurant_last_visit_idx").on(t.restaurantId, t.lastVisitAt),
    check("customers_birth_check", sql`(${t.birthMonth} is null) = (${t.birthDay} is null)
      and (${t.birthMonth} is null or (${t.birthMonth} between 1 and 12 and ${t.birthDay} between 1 and 31))`),
  ],
);

/** Append-only consent history. Current status = most recent row per (customer, channel, purpose). */
export const customerConsents = pgTable(
  "customer_consents",
  {
    id: id(),
    restaurantId: tenant(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    channel: consentChannel("channel").notNull(),
    purpose: consentPurpose("purpose").notNull(),
    status: consentStatus("status").notNull(),
    source: text("source").notNull(),
    /** The exact wording the customer agreed to or the opt-out keyword received. */
    evidence: text("evidence").notNull(),
    ip: inet("ip"),
    userAgent: text("user_agent"),
    recordedBy: uuid("recorded_by"),
    createdAt: recordedAt(),
  },
  (t) => [index("customer_consents_lookup_idx").on(t.customerId, t.channel, t.purpose, t.createdAt)],
);

export const customerSessions = pgTable(
  "customer_sessions",
  {
    id: id(),
    restaurantId: tenant(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    verified: boolean("verified").notNull().default(false),
    expiresAt: ts("expires_at").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("customer_sessions_token_key").on(t.tokenHash)],
);

export const otpChallenges = pgTable(
  "otp_challenges",
  {
    id: id(),
    restaurantId: tenant(),
    phone: text("phone_e164").notNull(),
    codeHash: text("code_hash").notNull(),
    attempts: smallint("attempts").notNull().default(0),
    channel: text("channel").notNull(),
    ip: inet("ip"),
    expiresAt: ts("expires_at").notNull(),
    consumedAt: ts("consumed_at"),
    createdAt: createdAt(),
  },
  (t) => [index("otp_challenges_phone_idx").on(t.restaurantId, t.phone, t.createdAt)],
);

export type SegmentRules = {
  match: "all";
  conditions: SegmentCondition[];
};
export type SegmentCondition =
  | { field: "visit_count"; op: "gte" | "lte" | "eq"; value: number }
  | { field: "last_visit_days"; op: "gte" | "lte"; value: number }
  | { field: "registered_days"; op: "gte" | "lte"; value: number }
  | { field: "verified_spend"; op: "gte" | "lte"; value: number }
  | { field: "birthday_month"; op: "current" | "next" }
  | { field: "loyalty_member"; op: "is"; value: boolean }
  | { field: "marketing_consent"; op: "is"; value: boolean }
  | { field: "branch"; op: "visited"; value: string }
  | { field: "upcoming_reservation"; op: "is"; value: boolean };

export const customerSegments = pgTable(
  "customer_segments",
  {
    id: id(),
    restaurantId: tenant(),
    name: text("name").notNull(),
    description: text("description"),
    rules: jsonb("rules").$type<SegmentRules>().notNull(),
    createdBy: uuid("created_by"),
    createdAt: createdAt(),
  },
  (t) => [index("customer_segments_restaurant_idx").on(t.restaurantId)],
);

/**
 * Activity stream used for the customer timeline and for portal analytics.
 * `customer_id` is null for anonymous portal events; `visitor_id` is a random cookie id.
 */
export const activityEvents = pgTable(
  "activity_events",
  {
    id: id(),
    restaurantId: tenant(),
    type: text("type").notNull(),
    customerId: uuid("customer_id").references(() => customers.id, { onDelete: "set null" }),
    visitorId: text("visitor_id"),
    branchId: uuid("branch_id"),
    tableId: uuid("table_id"),
    source: text("source").notNull(),
    reliability: eventReliability("reliability").notNull(),
    refType: text("ref_type"),
    refId: text("ref_id"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    occurredAt: ts("occurred_at").notNull().defaultNow(),
  },
  (t) => [
    index("activity_events_type_time_idx").on(t.restaurantId, t.type, t.occurredAt),
    index("activity_events_customer_idx").on(t.customerId, t.occurredAt),
  ],
);

/* ───────────────────────────── Loyalty ───────────────────────────── */

export const loyaltyPrograms = pgTable(
  "loyalty_programs",
  {
    restaurantId: uuid("restaurant_id")
      .primaryKey()
      .references(() => restaurants.id, { onDelete: "cascade" }),
    isEnabled: boolean("is_enabled").notNull().default(true),
    name: text("name").notNull().default("Rewards"),
    /** Points earned for every `earnPerMinor` of eligible spend. */
    earnPoints: integer("earn_points").notNull().default(1),
    earnPerMinor: integer("earn_per_minor").notNull().default(10000),
    /** Value of one point when shown to guests (informational, rewards are catalogue-priced). */
    pointValueMinor: integer("point_value_minor").notNull().default(100),
    minBillMinor: bigint("min_bill_minor", { mode: "number" }).notNull().default(0),
    minRedeemPoints: integer("min_redeem_points").notNull().default(0),
    pointsExpiryDays: integer("points_expiry_days"),
    welcomeBonus: integer("welcome_bonus").notNull().default(0),
    birthdayBonus: integer("birthday_bonus").notNull().default(0),
    referrerBonus: integer("referrer_bonus").notNull().default(0),
    refereeBonus: integer("referee_bonus").notNull().default(0),
    terms: text("terms"),
    version: integer("version").notNull().default(1),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("loyalty_programs_rates_check", sql`${t.earnPoints} >= 0 and ${t.earnPerMinor} > 0`),
    check(
      "loyalty_programs_bonus_check",
      sql`${t.welcomeBonus} >= 0 and ${t.birthdayBonus} >= 0 and ${t.referrerBonus} >= 0 and ${t.refereeBonus} >= 0`,
    ),
  ],
);

export const loyaltyAccounts = pgTable(
  "loyalty_accounts",
  {
    id: id(),
    restaurantId: tenant(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    balance: integer("balance").notNull().default(0),
    lifetimeEarned: integer("lifetime_earned").notNull().default(0),
    lifetimeRedeemed: integer("lifetime_redeemed").notNull().default(0),
    joinedAt: ts("joined_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("loyalty_accounts_customer_key").on(t.customerId),
    index("loyalty_accounts_restaurant_idx").on(t.restaurantId),
    check("loyalty_accounts_balance_check", sql`${t.balance} >= 0`),
  ],
);

/** Verified purchase events. Points are only ever earned against a row here. */
export const bills = pgTable(
  "bills",
  {
    id: id(),
    restaurantId: tenant(),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    customerId: uuid("customer_id").references(() => customers.id, { onDelete: "set null" }),
    source: billSource("source").notNull(),
    externalRef: text("external_ref").notNull(),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    status: billStatus("status").notNull().default("posted"),
    enteredBy: uuid("entered_by"),
    occurredAt: ts("occurred_at").notNull(),
    refundedAt: ts("refunded_at"),
    refundReason: text("refund_reason"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("bills_source_ref_key").on(t.restaurantId, t.source, t.externalRef),
    index("bills_customer_idx").on(t.customerId, t.occurredAt),
    check("bills_amount_check", sql`${t.amountMinor} > 0`),
  ],
);

/** Immutable ledger. UPDATE and DELETE are rejected by trigger. */
export const loyaltyTransactions = pgTable(
  "loyalty_transactions",
  {
    id: id(),
    restaurantId: tenant(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => loyaltyAccounts.id),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id),
    branchId: uuid("branch_id"),
    kind: loyaltyKind("kind").notNull(),
    /** Signed. Credits are positive, debits negative. */
    points: integer("points").notNull(),
    balanceAfter: integer("balance_after").notNull(),
    sourceType: text("source_type").notNull(),
    sourceRef: text("source_ref"),
    idempotencyKey: text("idempotency_key").notNull(),
    reason: text("reason").notNull(),
    reversalOf: uuid("reversal_of"),
    actorUserId: uuid("actor_user_id"),
    /** Rule values used to compute this row, so later rule edits never rewrite history. */
    ruleSnapshot: jsonb("rule_snapshot").$type<Record<string, unknown>>(),
    expiresAt: ts("expires_at"),
    createdAt: recordedAt(),
  },
  (t) => [
    uniqueIndex("loyalty_transactions_idem_key").on(t.restaurantId, t.idempotencyKey),
    uniqueIndex("loyalty_transactions_reversal_key").on(t.reversalOf),
    index("loyalty_transactions_account_idx").on(t.accountId, t.createdAt),
    check("loyalty_transactions_points_check", sql`${t.points} <> 0`),
    check("loyalty_transactions_balance_check", sql`${t.balanceAfter} >= 0`),
  ],
);

export const loyaltyRewards = pgTable(
  "loyalty_rewards",
  {
    id: id(),
    restaurantId: tenant(),
    name: text("name").notNull(),
    description: text("description"),
    pointsCost: integer("points_cost").notNull(),
    imageFileId: uuid("image_file_id"),
    /** Days a redeemed voucher stays valid. */
    validDays: integer("valid_days").notNull().default(30),
    stock: integer("stock"),
    isActive: boolean("is_active").notNull().default(true),
    sort: integer("sort").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [check("loyalty_rewards_cost_check", sql`${t.pointsCost} > 0`), check("loyalty_rewards_stock_check", sql`${t.stock} is null or ${t.stock} >= 0`)],
);

export const rewardRedemptions = pgTable(
  "reward_redemptions",
  {
    id: id(),
    restaurantId: tenant(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id),
    rewardId: uuid("reward_id")
      .notNull()
      .references(() => loyaltyRewards.id),
    transactionId: uuid("transaction_id")
      .notNull()
      .references(() => loyaltyTransactions.id),
    code: text("code").notNull(),
    pointsCost: integer("points_cost").notNull(),
    status: redemptionStatus("status").notNull().default("issued"),
    expiresAt: ts("expires_at").notNull(),
    usedAt: ts("used_at"),
    usedBy: uuid("used_by"),
    usedBranchId: uuid("used_branch_id"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("reward_redemptions_code_key").on(t.restaurantId, t.code), index("reward_redemptions_customer_idx").on(t.customerId)],
);

export const referrals = pgTable(
  "referral_records",
  {
    id: id(),
    restaurantId: tenant(),
    referrerId: uuid("referrer_id")
      .notNull()
      .references(() => customers.id),
    refereeId: uuid("referee_id")
      .notNull()
      .references(() => customers.id),
    status: referralStatus("status").notNull().default("pending"),
    rewardedAt: ts("rewarded_at"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("referral_records_referee_key").on(t.refereeId),
    check("referral_records_self_check", sql`${t.referrerId} <> ${t.refereeId}`),
  ],
);

/* ───────────────────────────── Reservations ───────────────────────────── */

export const reservationSettings = pgTable("reservation_settings", {
  branchId: uuid("branch_id")
    .primaryKey()
    .references(() => branches.id, { onDelete: "cascade" }),
  restaurantId: tenant(),
  isEnabled: boolean("is_enabled").notNull().default(true),
  slotIntervalMin: smallint("slot_interval_min").notNull().default(30),
  durationMin: smallint("duration_min").notNull().default(90),
  bufferMin: smallint("buffer_min").notNull().default(15),
  minParty: smallint("min_party").notNull().default(1),
  maxParty: smallint("max_party").notNull().default(10),
  advanceDays: smallint("advance_days").notNull().default(30),
  /** Minimum notice before a booking starts. */
  noticeMin: smallint("notice_min").notNull().default(60),
  /** Guests can cancel online until this many minutes before the booking. */
  cancelCutoffMin: smallint("cancel_cutoff_min").notNull().default(120),
  autoConfirm: boolean("auto_confirm").notNull().default(false),
  policy: text("policy"),
});

export const operatingHours = pgTable(
  "restaurant_operating_hours",
  {
    id: id(),
    restaurantId: tenant(),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id, { onDelete: "cascade" }),
    weekday: smallint("weekday").notNull(),
    opens: time("opens").notNull(),
    closes: time("closes").notNull(),
  },
  (t) => [
    index("operating_hours_branch_idx").on(t.branchId, t.weekday),
    check("operating_hours_weekday_check", sql`${t.weekday} between 0 and 6`),
    // shortcut: no overnight spans; split 22:00–02:00 into two days when needed.
    check("operating_hours_order_check", sql`${t.opens} < ${t.closes}`),
  ],
);

export const closures = pgTable(
  "restaurant_closures",
  {
    id: id(),
    restaurantId: tenant(),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id, { onDelete: "cascade" }),
    date: date("date").notNull(),
    reason: text("reason"),
  },
  (t) => [uniqueIndex("closures_branch_date_key").on(t.branchId, t.date)],
);

export const reservations = pgTable(
  "reservations",
  {
    id: id(),
    restaurantId: tenant(),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id),
    customerId: uuid("customer_id").references(() => customers.id, { onDelete: "set null" }),
    reference: text("reference").notNull(),
    guestName: text("guest_name").notNull(),
    guestPhone: text("guest_phone").notNull(),
    partySize: smallint("party_size").notNull(),
    startsAt: ts("starts_at").notNull(),
    endsAt: ts("ends_at").notNull(),
    status: reservationStatus("status").notNull(),
    source: reservationSource("source").notNull(),
    seatingPreference: text("seating_preference"),
    occasion: text("occasion"),
    requests: text("requests"),
    internalNotes: text("internal_notes"),
    createdBy: uuid("created_by"),
    cancelReason: text("cancel_reason"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("reservations_reference_key").on(t.restaurantId, t.reference),
    index("reservations_branch_time_idx").on(t.branchId, t.startsAt),
    check("reservations_party_check", sql`${t.partySize} > 0`),
    check("reservations_time_check", sql`${t.endsAt} > ${t.startsAt}`),
  ],
);

/**
 * Table holds. An exclusion constraint (0001_security.sql) makes overlapping active holds
 * on one table impossible, so concurrent bookings cannot double-allocate.
 */
export const reservationTables = pgTable(
  "reservation_tables",
  {
    id: id(),
    restaurantId: tenant(),
    reservationId: uuid("reservation_id")
      .notNull()
      .references(() => reservations.id, { onDelete: "cascade" }),
    tableId: uuid("table_id")
      .notNull()
      .references(() => diningTables.id),
    /** Hold window: booking start → end + buffer. */
    holdStart: ts("hold_start").notNull(),
    holdEnd: ts("hold_end").notNull(),
    active: boolean("active").notNull().default(true),
  },
  (t) => [index("reservation_tables_reservation_idx").on(t.reservationId)],
);

export const reservationStatusHistory = pgTable(
  "reservation_status_history",
  {
    id: id(),
    restaurantId: tenant(),
    reservationId: uuid("reservation_id")
      .notNull()
      .references(() => reservations.id, { onDelete: "cascade" }),
    fromStatus: reservationStatus("from_status"),
    toStatus: reservationStatus("to_status").notNull(),
    actorUserId: uuid("actor_user_id"),
    note: text("note"),
    createdAt: recordedAt(),
  },
  (t) => [index("reservation_status_history_idx").on(t.reservationId, t.createdAt)],
);

/* ───────────────────────────── Feedback ───────────────────────────── */

export type FeedbackRatings = Partial<
  Record<"food" | "taste" | "service" | "staff" | "cleanliness" | "ambience" | "waiting", number>
>;

export const feedback = pgTable(
  "customer_feedback",
  {
    id: id(),
    restaurantId: tenant(),
    branchId: uuid("branch_id"),
    tableId: uuid("table_id"),
    customerId: uuid("customer_id").references(() => customers.id, { onDelete: "set null" }),
    isAnonymous: boolean("is_anonymous").notNull().default(true),
    contactName: text("contact_name"),
    contactPhone: text("contact_phone"),
    contactEmail: text("contact_email"),
    overallRating: smallint("overall_rating").notNull(),
    ratings: jsonb("ratings").$type<FeedbackRatings>().notNull().default({}),
    category: feedbackCategory("category").notNull(),
    comment: text("comment"),
    status: feedbackStatus("status").notNull().default("new"),
    assignedTo: uuid("assigned_to"),
    resolvedAt: ts("resolved_at"),
    createdAt: createdAt(),
  },
  (t) => [
    index("customer_feedback_restaurant_idx").on(t.restaurantId, t.createdAt),
    check("customer_feedback_rating_check", sql`${t.overallRating} between 1 and 5`),
  ],
);

export const feedbackAttachments = pgTable("feedback_attachments", {
  id: id(),
  restaurantId: tenant(),
  feedbackId: uuid("feedback_id")
    .notNull()
    .references(() => feedback.id, { onDelete: "cascade" }),
  fileId: uuid("file_id")
    .notNull()
    .references(() => files.id),
  createdAt: createdAt(),
});

export const feedbackNotes = pgTable(
  "feedback_responses",
  {
    id: id(),
    restaurantId: tenant(),
    feedbackId: uuid("feedback_id")
      .notNull()
      .references(() => feedback.id, { onDelete: "cascade" }),
    authorUserId: uuid("author_user_id").notNull(),
    kind: text("kind", { enum: ["note", "response"] }).notNull(),
    body: text("body").notNull(),
    messageLogId: uuid("message_log_id"),
    createdAt: recordedAt(),
  },
  (t) => [index("feedback_responses_feedback_idx").on(t.feedbackId, t.createdAt)],
);

/* ───────────────────────────── Integrations & messaging ───────────────────────────── */

export const integrationConnections = pgTable(
  "integration_connections",
  {
    id: id(),
    restaurantId: tenant(),
    provider: text("provider").notNull(),
    status: integrationStatus("status").notNull().default("not_configured"),
    /** Non-secret settings (ids, display numbers). */
    config: jsonb("config").$type<Record<string, string>>().notNull().default({}),
    /** AES-256-GCM encrypted JSON of secrets. Never returned to the browser. */
    secretsEnc: text("secrets_enc"),
    lastCheckedAt: ts("last_checked_at"),
    lastError: text("last_error"),
    connectedAt: ts("connected_at"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("integration_connections_provider_key").on(t.restaurantId, t.provider)],
);

/** Inbound webhooks, deduplicated by (provider, external_id). Not tenant-scoped until resolved. */
export const webhookEvents = pgTable(
  "webhook_events",
  {
    id: id(),
    provider: text("provider").notNull(),
    externalId: text("external_id").notNull(),
    restaurantId: uuid("restaurant_id"),
    signatureValid: boolean("signature_valid").notNull(),
    payload: jsonb("payload").notNull(),
    status: text("status", { enum: ["received", "processed", "ignored", "failed"] }).notNull().default("received"),
    error: text("error"),
    receivedAt: ts("received_at").notNull().defaultNow(),
    processedAt: ts("processed_at"),
  },
  (t) => [uniqueIndex("webhook_events_external_key").on(t.provider, t.externalId)],
);

export const messageTemplates = pgTable(
  "message_templates",
  {
    id: id(),
    restaurantId: tenant(),
    channel: text("channel").notNull().default("whatsapp"),
    /** Provider template name, e.g. the approved WhatsApp template name. */
    name: text("name").notNull(),
    language: text("language").notNull().default("en"),
    category: text("category", { enum: ["marketing", "utility", "authentication"] }).notNull(),
    body: text("body").notNull(),
    /** Ordered variable sources for {{1}}, {{2}}… e.g. ["customer.first_name", "restaurant.name"]. */
    variables: text("variables").array().notNull().default(sql`'{}'::text[]`),
    providerStatus: text("provider_status").notNull().default("unknown"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("message_templates_name_key").on(t.restaurantId, t.channel, t.name, t.language)],
);

/** Outbox + delivery log. Every row records why it exists (`reason`). */
export const messageLogs = pgTable(
  "message_logs",
  {
    id: id(),
    restaurantId: tenant(),
    customerId: uuid("customer_id").references(() => customers.id, { onDelete: "set null" }),
    channel: text("channel").notNull(),
    toAddress: text("to_address").notNull(),
    templateId: uuid("template_id"),
    variables: text("variables").array().notNull().default(sql`'{}'::text[]`),
    bodyPreview: text("body_preview").notNull(),
    purpose: messagePurpose("purpose").notNull(),
    reason: text("reason").notNull(),
    dedupeKey: text("dedupe_key").notNull(),
    status: messageStatus("status").notNull().default("queued"),
    providerMessageId: text("provider_message_id"),
    error: text("error"),
    attempts: smallint("attempts").notNull().default(0),
    nextAttemptAt: ts("next_attempt_at").notNull().defaultNow(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("message_logs_dedupe_key").on(t.restaurantId, t.dedupeKey),
    uniqueIndex("message_logs_provider_id_key").on(t.providerMessageId),
    index("message_logs_queue_idx").on(t.status, t.nextAttemptAt),
  ],
);

export const conversations = pgTable(
  "conversations",
  {
    id: id(),
    restaurantId: tenant(),
    customerId: uuid("customer_id").references(() => customers.id, { onDelete: "set null" }),
    channel: text("channel").notNull(),
    address: text("address").notNull(),
    status: conversationStatus("status").notNull().default("open"),
    assignedTo: uuid("assigned_to"),
    lastInboundAt: ts("last_inbound_at"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("conversations_address_key").on(t.restaurantId, t.channel, t.address)],
);

export const conversationMessages = pgTable(
  "conversation_messages",
  {
    id: id(),
    restaurantId: tenant(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    direction: text("direction", { enum: ["in", "out"] }).notNull(),
    author: text("author", { enum: ["customer", "staff", "assistant", "system"] }).notNull(),
    authorUserId: uuid("author_user_id"),
    body: text("body").notNull(),
    providerMessageId: text("provider_message_id"),
    createdAt: recordedAt(),
  },
  (t) => [index("conversation_messages_idx").on(t.conversationId, t.createdAt)],
);

export const campaigns = pgTable(
  "marketing_campaigns",
  {
    id: id(),
    restaurantId: tenant(),
    name: text("name").notNull(),
    channel: text("channel").notNull().default("whatsapp"),
    templateId: uuid("template_id")
      .notNull()
      .references(() => messageTemplates.id),
    segmentId: uuid("segment_id").references(() => customerSegments.id),
    status: campaignStatus("status").notNull().default("draft"),
    scheduledAt: ts("scheduled_at"),
    approvedBy: uuid("approved_by"),
    approvedAt: ts("approved_at"),
    createdBy: uuid("created_by"),
    createdAt: createdAt(),
  },
  (t) => [index("marketing_campaigns_restaurant_idx").on(t.restaurantId, t.createdAt)],
);

export const campaignRecipients = pgTable(
  "campaign_recipients",
  {
    id: id(),
    restaurantId: tenant(),
    campaignId: uuid("campaign_id")
      .notNull()
      .references(() => campaigns.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    messageLogId: uuid("message_log_id"),
    excludedReason: text("excluded_reason"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("campaign_recipients_key").on(t.campaignId, t.customerId)],
);

/* ───────────────────────────── Automation ───────────────────────────── */

export const automationWorkflows = pgTable(
  "automation_workflows",
  {
    id: id(),
    restaurantId: tenant(),
    name: text("name").notNull(),
    trigger: text("trigger").notNull(),
    /** Trigger-specific settings, e.g. { days: 30 } for customer.inactive. */
    triggerConfig: jsonb("trigger_config").$type<Record<string, number>>().notNull().default({}),
    delayMinutes: integer("delay_minutes").notNull().default(0),
    templateId: uuid("template_id")
      .notNull()
      .references(() => messageTemplates.id),
    isActive: boolean("is_active").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index("automation_workflows_trigger_idx").on(t.restaurantId, t.trigger)],
);

export const automationExecutions = pgTable(
  "automation_executions",
  {
    id: id(),
    restaurantId: tenant(),
    workflowId: uuid("workflow_id")
      .notNull()
      .references(() => automationWorkflows.id, { onDelete: "cascade" }),
    /** Unique per workflow: a repeated event or webhook retry cannot enqueue twice. */
    eventKey: text("event_key").notNull(),
    customerId: uuid("customer_id").references(() => customers.id, { onDelete: "cascade" }),
    status: executionStatus("status").notNull().default("scheduled"),
    runAt: ts("run_at").notNull(),
    attempts: smallint("attempts").notNull().default(0),
    result: text("result"),
    messageLogId: uuid("message_log_id"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("automation_executions_event_key").on(t.workflowId, t.eventKey),
    index("automation_executions_due_idx").on(t.status, t.runAt),
  ],
);

/* ───────────────────────────── Billing & audit ───────────────────────────── */

export const subscriptions = pgTable(
  "subscriptions",
  {
    id: id(),
    restaurantId: tenant(),
    planId: uuid("plan_id")
      .notNull()
      .references(() => subscriptionPlans.id),
    status: subscriptionStatus("status").notNull(),
    trialEndsAt: ts("trial_ends_at"),
    currentPeriodStart: ts("current_period_start"),
    currentPeriodEnd: ts("current_period_end"),
    cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
    provider: text("provider"),
    providerRef: text("provider_ref"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("subscriptions_restaurant_key").on(t.restaurantId)],
);

export const invoices = pgTable(
  "invoices",
  {
    id: id(),
    restaurantId: tenant(),
    subscriptionId: uuid("subscription_id").references(() => subscriptions.id),
    number: text("number").notNull(),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    currency: text("currency").notNull(),
    status: invoiceStatus("status").notNull().default("open"),
    periodStart: ts("period_start"),
    periodEnd: ts("period_end"),
    issuedAt: ts("issued_at").notNull().defaultNow(),
    paidAt: ts("paid_at"),
    providerRef: text("provider_ref"),
  },
  (t) => [uniqueIndex("invoices_number_key").on(t.number)],
);

/** Monthly usage counters used for plan limits (e.g. marketing messages). */
export const usageCounters = pgTable(
  "usage_counters",
  {
    restaurantId: tenant(),
    metric: text("metric").notNull(),
    period: text("period").notNull(),
    value: integer("value").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.restaurantId, t.metric, t.period] })],
);

/** Restaurant-scoped audit log (append-only). */
export const auditLogs = pgTable(
  "audit_logs",
  {
    id: id(),
    restaurantId: tenant(),
    actorUserId: uuid("actor_user_id"),
    actorLabel: text("actor_label"),
    action: text("action").notNull(),
    targetType: text("target_type"),
    targetId: text("target_id"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    ip: inet("ip"),
    createdAt: recordedAt(),
  },
  (t) => [index("audit_logs_restaurant_idx").on(t.restaurantId, t.createdAt)],
);

/** Platform operator actions (append-only). */
export const platformAuditLogs = pgTable(
  "platform_audit_logs",
  {
    id: id(),
    actorUserId: uuid("actor_user_id"),
    action: text("action").notNull(),
    restaurantId: uuid("restaurant_id"),
    targetType: text("target_type"),
    targetId: text("target_id"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    ip: inet("ip"),
    createdAt: createdAt(),
  },
  (t) => [index("platform_audit_logs_time_idx").on(t.createdAt)],
);

export const supportTickets = pgTable(
  "support_tickets",
  {
    id: id(),
    restaurantId: tenant(),
    openedBy: uuid("opened_by").notNull(),
    subject: text("subject").notNull(),
    body: text("body").notNull(),
    status: text("status", { enum: ["open", "answered", "closed"] }).notNull().default("open"),
    platformReply: text("platform_reply"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("support_tickets_status_idx").on(t.status, t.createdAt)],
);
