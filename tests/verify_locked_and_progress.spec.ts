import { expect, test } from "@playwright/test";
import { loginAs } from "./helpers/auth";

test("weekly status is date-aware and locked submissions show availability information", async ({ page }) => {
  await loginAs(page, "student");
  await page.getByRole("button", { name: "Assessments", exact: true }).click();
  await page.getByRole("button", { name: /Assessment 1/ }).click();
  await page.getByRole("button", { name: /Submissions/ }).click();

  await expect(page.getByText("1 of 10")).toBeVisible();
  await expect(page.getByRole("button", { name: /Week 2 Submitted/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Week 3 Overdue/ })).toBeVisible();

  const week8 = page.getByRole("button", { name: /Week 8/ });
  await expect(week8).toBeVisible();
  const opensAt = Date.parse("Dec 14, 2026");
  if (opensAt > Date.now()) {
    await expect(week8).toContainText("Opens later");
  }
  await week8.click();
  await expect(page.getByRole("heading", { name: "Week 8 Progress" })).toBeVisible();

  if (opensAt > Date.now()) {
    await expect(page.getByRole("heading", { name: "This submission is not open yet" })).toBeVisible();
    await expect(page.getByText(/Opens 14 Dec 2026/)).toBeVisible();
  } else {
    await expect(page.getByRole("heading", { name: "This submission is not open yet" })).toHaveCount(0);
  }
});
