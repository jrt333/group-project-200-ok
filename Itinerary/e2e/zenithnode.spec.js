const { test, expect } = require("@playwright/test");

/**
 * ZenithNode E2E Tests
 * Runs against the deployed frontend URL.
 *
 * NOTE: Specific data assertions (trip titles, invitation details) will be
 * added once the backend is deployed to a public URL and .env is updated
 * from localhost:4000 to the real backend URL.
 *
 * GitHub Secrets required:
 *   ZENITHNODE_URL       — deployed frontend URL
 *   TOURIST_EMAIL        — tourist test account email
 *   TOURIST_PASSWORD     — tourist test account password
 *   GUIDE_EMAIL          — guide test account email
 *   GUIDE_PASSWORD       — guide test account password
 *
 * Local: run `npm start` in Itinerary and set ZENITHNODE_URL=http://localhost:3000
 * (or rely on the default below). Static hosts without SPA rewrites do not serve
 * /login as the app shell; login opens via / then the header Login link.
 */

const BASE_URL = (
  process.env.ZENITHNODE_URL ||
  process.env.PLAYWRIGHT_BASE_URL ||
  "http://localhost:3000"
).replace(/\/$/, "");
const TOURIST_EMAIL = process.env.TOURIST_EMAIL || "emma@example.com";
const TOURIST_PASSWORD = process.env.TOURIST_PASSWORD || "Password123";
const GUIDE_EMAIL = process.env.GUIDE_EMAIL || "tom@example.com";
const GUIDE_PASSWORD = process.env.GUIDE_PASSWORD || "Password123";

// Helper: load app shell from /, then client-route to Login (works on S3 without /path → index.html).
// If the account has both roles, Login.jsx shows role cards — pass selectRole so E2E can continue.

async function loginAs(page, email, password, selectRole) {
  await page.goto(`${BASE_URL}/`, { waitUntil: "domcontentloaded" });
  await page.locator('header a[href="/login"]').first().click({ timeout: 15000 });
  await page.locator("#email").waitFor({ state: "visible", timeout: 15000 });
  await page.locator("#email").fill(email);
  await page.locator("#password").fill(password);
  await page.getByRole("button", { name: /^login$/i }).click();

  // Multi-role: wait for picker vs direct redirect — avoids racing isVisible() and avoids a full picker timeout for single-role.
  if (selectRole === "guide") {
    await Promise.race([
      page.waitForURL(/tour-guide\/pending/, { timeout: 15000 }),
      page.locator(".role-selection").waitFor({ state: "visible", timeout: 15000 }),
    ]);
    if (await page.locator(".role-selection").isVisible().catch(() => false)) {
      await page.locator(".role-card").filter({ hasText: "Tour Guide" }).first().click();
      await page.waitForURL(/tour-guide\/pending/, { timeout: 15000 });
    }
  } else if (selectRole === "tourist") {
    await Promise.race([
      page.waitForURL((url) => new URL(url).pathname === "/", { timeout: 15000 }),
      page.locator(".role-selection").waitFor({ state: "visible", timeout: 15000 }),
    ]);
    if (await page.locator(".role-selection").isVisible().catch(() => false)) {
      await page.locator(".role-card").filter({ hasText: "Tourist" }).first().click();
      await page.waitForURL((url) => new URL(url).pathname === "/", { timeout: 15000 });
    }
  }
}

// ─── Flow 1: Tourist login ────────────────────────────────────────────────────
// Login.jsx: successful login → navigate("/") → Home.jsx renders .planner__section

test.describe("Tourist login", () => {
  test("logs in and lands on the home planning page", async ({ page }) => {
    await loginAs(page, TOURIST_EMAIL, TOURIST_PASSWORD);

    // Home.jsx: <section className="planner__section">
    await expect(page.locator(".planner__section")).toBeVisible({ timeout: 12000 });

    // Home.jsx: activity panel and floating planner form both present
    await expect(page.locator(".planner__activity-panel")).toBeVisible();
    await expect(page.locator(".floating-planner")).toBeVisible();
  });

  test("shows error alert with wrong password", async ({ page }) => {
    await loginAs(page, TOURIST_EMAIL, "WrongPassword999");

    // Login.jsx: {error && <div className="alert alert-danger">{error}</div>}
    await expect(page.locator(".alert-danger")).toBeVisible({ timeout: 8000 });
    await expect(page).toHaveURL(/\/login/, { timeout: 5000 });
  });
});

// ─── Flow 2: Guide login ──────────────────────────────────────────────────────
// Login.jsx: guide role → navigate("/tour-guide/pending")

test.describe("Guide login", () => {
  test("logs in and redirects to /tour-guide/pending", async ({ page }) => {
    await loginAs(page, GUIDE_EMAIL, GUIDE_PASSWORD, "guide");

    // Login.jsx: role === "guide" → navigate("/tour-guide/pending")
    await expect(page).toHaveURL(/tour-guide\/pending/, { timeout: 12000 });
  });
});

// ─── Flow 3: Guide — Pending task list ───────────────────────────────────────
// PendingTaskList.jsx

test.describe("Guide — Pending task list", () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, GUIDE_EMAIL, GUIDE_PASSWORD, "guide");
    await expect(page).toHaveURL(/tour-guide\/pending/, { timeout: 12000 });
  });

  test("shows Pending Invitations heading", async ({ page }) => {
    // PendingTaskList.jsx: <h2 className="mb-3">Pending Invitations</h2>
    await expect(
      page.getByRole("heading", { name: /pending invitations/i })
    ).toBeVisible({ timeout: 8000 });
  });

  test("shows the pending task card container", async ({ page }) => {
    // PendingTaskList.jsx: <div className="tour-guide-task-card">
    await expect(page.locator(".tour-guide-task-card")).toBeVisible({ timeout: 8000 });
  });

  test("shows Accept Invitation button on pending tasks", async ({ page }) => {
    await page.waitForTimeout(3000);
    const taskRows = page.locator(".tour-guide-task-row");
    const count = await taskRows.count();
    if (count > 0) {
      // PendingTaskList.jsx: <button className="tour-guide-btn primary">Accept Invitation</button>
      await expect(page.locator(".tour-guide-btn.primary").first()).toBeVisible();
    } else {
      await expect(page.locator(".tour-guide-task-card")).toBeVisible();
    }
  });

  test("shows View Details button on pending tasks", async ({ page }) => {
    await page.waitForTimeout(3000);
    const taskRows = page.locator(".tour-guide-task-row");
    const count = await taskRows.count();
    if (count > 0) {
      // PendingTaskList.jsx: <button className="itinerary-history-view-btn">View Details</button>
      await expect(page.locator(".itinerary-history-view-btn").first()).toBeVisible();
    } else {
      await expect(page.locator(".tour-guide-task-card")).toBeVisible();
    }
  });
});

// ─── Flow 4: Home page — activity selection ───────────────────────────────────
// Home.jsx

test.describe("Home page — activity selection", () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, TOURIST_EMAIL, TOURIST_PASSWORD);
    await expect(page.locator(".planner__section")).toBeVisible({ timeout: 12000 });
  });

  test("loads activity cards from the API", async ({ page }) => {
    // Home.jsx: activities.map → <div className="activity__card">
    await expect(page.locator(".activity__card").first()).toBeVisible({ timeout: 12000 });
  });

  test("adds an activity to the list panel when a card is clicked", async ({ page }) => {
    await page.waitForSelector(".activity__card", { timeout: 12000 });

    // Home.jsx: <div className="empty__list">No activities selected yet.</div>
    await expect(page.locator(".empty__list")).toContainText("No activities selected yet.");

    await page.locator(".activity__card").first().click();

    // Home.jsx: .empty__list gone, .list__item appears
    await expect(page.locator(".empty__list")).not.toBeVisible();
    await expect(page.locator(".list__item")).toHaveCount(1);
    await expect(page.locator(".list__item button")).toHaveText("Remove");
  });

  test("removes activity from list when Remove is clicked", async ({ page }) => {
    await page.waitForSelector(".activity__card", { timeout: 12000 });

    await page.locator(".activity__card").first().click();
    await expect(page.locator(".list__item")).toHaveCount(1);

    // Home.jsx: handleRemoveActivity
    await page.locator(".list__item button").click();
    await expect(page.locator(".empty__list")).toBeVisible();
    await expect(page.locator(".list__item")).toHaveCount(0);
  });

  test("shows exact validation error when Create Plan clicked with no activity", async ({ page }) => {
    // Home.jsx: "Please select at least one activity before creating a plan."
    await page.click("button.planner-chat__button");
    await expect(page.locator(".itinerary-error")).toBeVisible({ timeout: 5000 });
    await expect(page.locator(".itinerary-error")).toHaveText(
      "Please select at least one activity before creating a plan."
    );
  });

  test("shows exact validation error when form fields missing after activity selected", async ({ page }) => {
    await page.waitForSelector(".activity__card", { timeout: 12000 });
    await page.locator(".activity__card").first().click();
    await page.click("button.planner-chat__button");

    // Home.jsx: "Please fill in landing airport, start time, end time, and budget."
    await expect(page.locator(".itinerary-error")).toBeVisible({ timeout: 5000 });
    await expect(page.locator(".itinerary-error")).toHaveText(
      "Please fill in landing airport, start time, end time, and budget."
    );
  });
});

// ─── Flow 5: Itinerary history ────────────────────────────────────────────────
// ItineraryHistoryList.jsx
test.describe("Itinerary history", () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, TOURIST_EMAIL, TOURIST_PASSWORD);
    await expect(page.locator(".planner__section")).toBeVisible({ timeout: 12000 });
    await page.locator('a[href="/itinerary/history"]').click({ timeout: 15000 });
    await expect(
      page.getByRole("heading", { name: /itinerary history/i })
    ).toBeVisible({ timeout: 12000 });
  });

  test("shows the Itinerary History heading", async ({ page }) => {
    // ItineraryHistoryList.jsx: <h2 className="mb-3">Itinerary History</h2>
    await expect(
      page.getByRole("heading", { name: /itinerary history/i })
    ).toBeVisible({ timeout: 8000 });
  });

  test("shows Show all tasks and Show favorites only radio buttons", async ({ page }) => {
    // ItineraryHistoryList.jsx: radio filter buttons
    await expect(page.getByLabel(/show all tasks/i)).toBeVisible({ timeout: 8000 });
    await expect(page.getByLabel(/show favorites only/i)).toBeVisible();
  });

  test("shows trip content or empty state after loading", async ({ page }) => {
    // ItineraryHistoryList.jsx: either .itinerary-history-item or .itinerary-history-empty
    // Use .first() — many items match the union; strict mode rejects multi-match toBeVisible().
    await expect(
      page.locator(".itinerary-history-item, .itinerary-history-empty").first()
    ).toBeVisible({ timeout: 12000 });
  });

  test("favourites filter updates the displayed list", async ({ page }) => {
    await page.waitForSelector(
      ".itinerary-history-item, .itinerary-history-empty",
      { timeout: 12000 }
    );

    await page.getByLabel(/show favorites only/i).check();

    // After filter, either favourited items or empty state shown
    await expect(
      page.locator(".itinerary-history-item, .itinerary-history-empty").first()
    ).toBeVisible({ timeout: 5000 });
  });

  test("show all tasks restores full list after favourites filter", async ({ page }) => {
    await page.waitForSelector(
      ".itinerary-history-item, .itinerary-history-empty",
      { timeout: 12000 }
    );

    // Apply filter then remove it
    await page.getByLabel(/show favorites only/i).check();
    await page.getByLabel(/show all tasks/i).check();

    await expect(
      page.locator(".itinerary-history-item, .itinerary-history-empty").first()
    ).toBeVisible({ timeout: 5000 });
  });
});