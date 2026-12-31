import { expect, test } from "@playwright/test";

test.describe("Pomodoro+ local flows", () => {
  test("starts, pauses, and stops the timer", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("25:00")).toBeVisible();

    await page.getByTitle("Start timer").click();
    await expect(page.getByTitle("Pause timer")).toBeVisible();
    await expect(page.getByText("24:59")).toBeVisible({ timeout: 4000 });

    await page.getByTitle("Pause timer").click();
    await expect(page.getByTitle("Start timer")).toBeVisible();
    const pausedAt = await page.locator("text=/\\d+:\\d{2}/").first().textContent();
    await page.waitForTimeout(1500);
    await expect(page.getByText(pausedAt ?? "24:59")).toBeVisible();

    await page.getByTitle("Stop timer").click();
    await expect(page.getByText("25:00")).toBeVisible();
  });

  test("navigates to settings and history without signing in", async ({
    page,
  }) => {
    await page.goto("/");
    await page.getByTitle("Settings").click();
    await expect(page.getByRole("heading", { name: "Templates" })).toBeVisible();
    await expect(
      page.getByText("Sign in to sync templates, preferences, and history across devices."),
    ).toBeVisible();

    await page.getByTitle("History").click();
    await expect(
      page.getByRole("heading", { name: "Session History" }),
    ).toBeVisible();
    await expect(
      page.getByText("No sessions yet. Start a timer to build your history."),
    ).toBeVisible();
  });

  test("adds a custom template and persists it across reload", async ({
    page,
  }) => {
    await page.goto("/");
    await page.getByTitle("Settings").click();
    await page.getByTitle("Add new template").click();
    await page.getByLabel("Template Name").fill("Side Project");
    await page.getByRole("button", { name: "Save Template" }).click();

    await expect(
      page.getByRole("combobox").filter({ hasText: "Side Project" }),
    ).toBeVisible();

    await page.reload();
    await page.getByTitle("Settings").click();
    await expect(
      page.getByRole("combobox").filter({ hasText: "Side Project" }),
    ).toBeVisible();
  });
});
