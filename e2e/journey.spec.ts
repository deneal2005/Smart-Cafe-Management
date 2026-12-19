import { expect, test, type Locator, type Page } from "@playwright/test";

/**
 * The full guest journey from the spec's acceptance list, through the real UI:
 * register → table → QR → scan → menu → join → points not from scan → bill → points →
 * redeem → feedback visible to staff → follow-up recorded (skipped: WhatsApp not connected).
 */
const run = Date.now().toString(36);
const owner = { email: `owner-${run}@e2e.test`, password: "e2e-password-123", restaurant: `E2E Bistro ${run}` };
const guestPhone = `98${String(Date.now()).slice(-8)}`;

async function field(page: Page | Locator, label: string, value: string) {
  await page.getByLabel(label, { exact: true }).fill(value);
}

test("restaurant setup through a guest's verified visit and follow-up", async ({ browser }) => {
  const staff = await browser.newPage();

  // 1–2. Restaurant registration and admin session
  await staff.goto("/signup");
  await field(staff, "Restaurant name", owner.restaurant);
  await field(staff, "Your name", "E2E Owner");
  await field(staff, "Work email", owner.email);
  await field(staff, "Password", owner.password);
  await staff.getByLabel(/I agree to the/).check();
  await staff.getByRole("button", { name: "Start 14-day trial" }).click();
  await expect(staff.getByRole("heading", { name: "Your restaurant is set up" })).toBeVisible();

  const desktop = staff.viewportSize()!;
  await staff.setViewportSize({ width: 390, height: 844 });
  const trigger = staff.getByRole("button", { name: "Open menu" });
  await trigger.focus();
  await staff.keyboard.press("Enter");
  const drawer = staff.getByRole("dialog", { name: "Menu" });
  await expect(drawer.getByRole("link", { name: "Overview" })).toBeVisible();
  await staff.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await staff.setViewportSize(desktop);

  // 3–5. Branch exists by default; create a table and get its QR
  await staff.goto("/app/tables");
  await staff.getByRole("button", { name: "Add table" }).first().click();
  await field(staff, "Table name or number", "9");
  await staff.getByRole("dialog").getByRole("button", { name: "Add table" }).click();
  await expect(staff.getByText("Table added")).toBeVisible();
  await staff.getByRole("row", { name: /9/ }).getByRole("button", { name: "QR & NFC" }).click();
  const qrLink = await staff.getByLabel("QR link", { exact: true }).inputValue();
  expect(qrLink).toMatch(/\/t\/[2-9A-Z]{10}$/);
  const png = await staff.request.get((await staff.getByRole("link", { name: "PNG" }).getAttribute("href"))!);
  expect(png.headers()["content-type"]).toBe("image/png");
  await staff.keyboard.press("Escape");

  // Menu and a reward so the guest has something to see and redeem
  await staff.goto("/app/menu");
  await staff.getByRole("button", { name: "Add category" }).first().click();
  await field(staff, "Name", "Coffee");
  await staff.getByRole("button", { name: "Save category" }).click();
  await expect(staff.getByText("Category saved")).toBeVisible();
  await staff.getByRole("button", { name: "Add dish" }).first().click();
  await field(staff, "Name", "Filter coffee");
  await field(staff, "Price (₹)", "60");
  await staff.getByRole("button", { name: "Save dish" }).click();
  await expect(staff.getByText("Dish saved")).toBeVisible();

  await staff.goto("/app/loyalty");
  await staff.getByRole("button", { name: "Add reward" }).click();
  await field(staff.getByRole("dialog"), "Reward", "Free cookie");
  await field(staff.getByRole("dialog"), "Points", "10");
  await staff.getByRole("button", { name: "Save reward" }).click();
  await expect(staff.getByText("Reward saved")).toBeVisible();

  // Switch on the thank-you automation so a follow-up is due after the visit
  await staff.goto("/app/automations");
  await staff.getByRole("switch", { name: "Thank you after a visit on" }).click();
  await expect(staff.getByText("Thank you after a visit is on")).toBeVisible();

  // 6–8. Guest scans the QR on a phone, lands on the right restaurant and table, browses the menu
  const phone = await browser.newContext({ ...test.info().project.use, viewport: { width: 390, height: 844 }, isMobile: true });
  const guest = await phone.newPage();
  await guest.goto(qrLink);
  await expect(guest.getByRole("heading", { name: `Welcome to ${owner.restaurant}` })).toBeVisible();
  await expect(guest.getByText("Table 9", { exact: true })).toBeVisible();
  await guest.getByRole("link", { name: /Menu/ }).first().click();
  await expect(guest.getByText("Filter coffee").first()).toBeVisible();

  const search = guest.getByRole("searchbox", { name: "Search the menu" });
  await search.fill("no matching dishes");
  await expect(guest.getByText("Nothing matches that")).toBeVisible();
  await guest.getByRole("button", { name: "Clear filters" }).click();
  await expect(search).toHaveValue("");
  await expect(guest.getByText("Filter coffee").first()).toBeVisible();

  // Joining rewards: no points from scanning or registering
  await guest.goto(new URL(guest.url()).pathname.replace(/\/menu$/, "/rewards"));
  await field(guest, "Your name", "Asha");
  await field(guest, "Mobile number", guestPhone);
  await guest.getByText(/Send me booking and rewards updates/).click();
  await guest.getByRole("button", { name: /Join/ }).last().click();
  await expect(guest.getByText("points", { exact: true })).toBeVisible();
  await expect(guest.getByRole("region", { name: "Your points" })).toContainText("0");

  // 9–10. Staff record a verified bill; points are credited
  await staff.goto("/app/till");
  await staff.getByLabel("Guest mobile number").fill(guestPhone);
  await staff.getByRole("button", { name: "Find guest" }).click();
  await expect(staff.getByText("Asha")).toBeVisible();
  await field(staff, "Bill number", `B-${run}`);
  await field(staff, "Bill total (₹)", "2500");
  await staff.getByRole("button", { name: "Record bill" }).click();
  await expect(staff.getByText("Bill recorded: +25 points")).toBeVisible();

  // Duplicate bill is refused
  await field(staff, "Bill number", `B-${run}`);
  await field(staff, "Bill total (₹)", "2500");
  await staff.getByRole("button", { name: "Record bill" }).click();
  await expect(staff.getByText(/already been recorded/)).toBeVisible();

  // 11–12. Guest sees points and redeems a reward
  await guest.reload();
  await expect(guest.getByRole("region", { name: "Your points" })).toContainText("25");
  await guest.getByRole("button", { name: "Redeem" }).first().click();
  await guest.getByRole("button", { name: "Use 10 points" }).click();
  await expect(guest.locator(".chit-lg")).toHaveText(/^[2-9A-Z]{8}$/);

  // 13. Feedback reaches staff
  await guest.goto(new URL(guest.url()).pathname.replace(/\/rewards$/, "/feedback"));
  await guest.getByRole("radio", { name: "4 of 5" }).first().click();
  await guest.getByPlaceholder("What went well, what could be better").fill(`Great coffee ${run}`);
  await guest.getByRole("button", { name: "Send feedback" }).click();
  await expect(guest.getByRole("heading", { name: "Thank you" })).toBeVisible();
  await staff.goto("/app/feedback");
  await expect(staff.getByText(`Great coffee ${run}`)).toBeVisible();

  // 14. The follow-up was scheduled with an auditable reason; it is not sent because WhatsApp is not connected
  await staff.goto("/app/automations");
  await expect(staff.getByRole("cell", { name: /bill:/ })).toBeVisible();

  await phone.close();
});

test("an unknown table code shows a clear message", async ({ page }) => {
  await page.goto("/t/ZZZZZZZZZZ");
  await expect(page.getByRole("heading", { name: "This table code is not recognised" })).toBeVisible();
});

test("dashboard pages need a session", async ({ page }) => {
  await page.goto("/app/customers");
  await expect(page).toHaveURL(/\/login/);
});
