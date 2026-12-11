import { expect, test } from "@playwright/test";
import { loginAs } from "../helpers/auth";

test("quiz subjects have dedicated pages and preserve direct navigation", async ({ page }) => {
  await page.route("**/api/seed", route => route.fulfill({ json: {} }));
  await loginAs(page, "student");
  await page.getByRole("button", { name: "Quizzes", exact: true }).click();
  const main = page.getByRole("main");
  const subjects = main.getByRole("heading", { name: "Quizzes & Exams", exact: true });
  await expect(subjects).toBeVisible();
  const ict302 = main.getByRole("button", { name: /ICT302/ });
  await expect(ict302).toBeVisible();
  await expect(main.getByRole("button", { name: /^(Start|Review)$/ })).toHaveCount(0);
  await ict302.click();
  await expect(page).toHaveURL(/#tab=quizzes\/subject\/ICT302$/);
  await expect(main.getByRole("heading", { name: /ICT302/ })).toBeVisible();
  const summary = main.getByRole("group", { name: "ICT302 quiz summary" });
  await expect(summary.getByRole("button", { name: /^Total Quizzes/ })).toBeVisible();
  const list = main.getByRole("region", { name: "ICT302 quiz list" });
  await expect(list).toBeVisible();
  await summary.getByRole("button", { name: /^Completed/ }).click();
  await expect(summary.getByRole("button", { name: /^Completed/ })).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(main.getByRole("heading", { name: /ICT302/ })).toBeVisible();
  await expect(main.getByRole("link", { name: /All quiz subjects/ })).toBeVisible();
  await page.goBack();
  await expect(subjects).toBeVisible();
  await page.goForward();
  await expect(main.getByRole("heading", { name: /ICT302/ })).toBeVisible();

  await page.setViewportSize({ width: 360, height: 780 });
  await expect.poll(() => main.getByRole("combobox", { name: "Sort by" }).evaluate(el => el.getBoundingClientRect().right)).toBeLessThanOrEqual(360);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await main.getByRole("link", { name: /All quiz subjects/ }).click();
  await expect(subjects).toBeVisible();
});
