import { test, expect } from "@playwright/test";

const MARKET = {
  id: "11111111-1111-4111-8111-111111111111",
  title: "Will 5+ thefts be reported in Oakville in the next 24h?",
  status: "open",
  marketType: "parimutuel",
  createdAtMs: Date.parse("2026-11-30T12:00:00Z"),
  closeTimeMs: Date.parse("2026-12-01T05:00:00Z"),
};

test.describe("Markets list states", () => {
  test("shows an error with retry, then the markets once retry succeeds", async ({ page }) => {
    let fail = true;
    await page.route("**/api/markets", (route) =>
      fail
        ? route.fulfill({
            status: 500,
            json: { error: "INTERNAL", message: "Something went wrong on our end." },
          })
        : route.fulfill({ json: { markets: [MARKET] } }),
    );
    await page.goto("/markets", { timeout: 30_000 });

    const alert = page.getByRole("alert").filter({ hasText: "Something went wrong on our end." });
    await expect(alert).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText("No markets yet")).toHaveCount(0);

    fail = false;
    await alert.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByText(MARKET.title)).toBeVisible();
    await expect(alert).toHaveCount(0);
    await expect(page.getByText("Closes Dec 1, 12:00 AM ET")).toBeVisible();
  });

  test("shows the rate-limit message from a 429", async ({ page }) => {
    await page.route("**/api/markets", (route) =>
      route.fulfill({
        status: 429,
        headers: { "Retry-After": "30" },
        json: { error: "RATE_LIMITED", message: "You're doing that too often. Please wait a minute and try again." },
      }),
    );
    await page.goto("/markets", { timeout: 30_000 });
    await expect(
      page.getByRole("alert").filter({ hasText: "Please wait a minute and try again." }),
    ).toBeVisible({ timeout: 10_000 });
  });

  test("shows an honest empty state", async ({ page }) => {
    await page.route("**/api/markets", (route) => route.fulfill({ json: { markets: [] } }));
    await page.goto("/markets", { timeout: 30_000 });
    await expect(page.getByText("No markets yet.")).toBeVisible({ timeout: 10_000 });
  });
});
