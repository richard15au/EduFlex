import { expect, test } from "@playwright/test";
import { loginAs } from "./helpers/auth";

async function openWeeklySubmissions(page: import("@playwright/test").Page) {
  await page.getByRole("button", { name: "Assessments", exact: true }).click();
  await page.getByRole("button", { name: /Assessment 1/ }).click();
  await page.getByRole("button", { name: /Submissions/ }).click();
}

test("weekly submissions show progress and open a focused submission record", async ({ page }) => {
  await loginAs(page, "student");
  await openWeeklySubmissions(page);

  await expect(page.getByText("1 of 10")).toBeVisible();
  const week2 = page.getByRole("button", { name: /Week 2 Submitted/ });
  await expect(week2).toBeVisible();
  await week2.click();

  await expect(page.getByRole("heading", { name: "Week 2 Progress" })).toBeVisible();
  await expect(page.getByText("#EDF-2026-3021")).toBeVisible();
  await expect(page.getByText("9.5/10")).toBeVisible();
  await expect(page.getByText("Exceptional Week 2 progress report", { exact: false })).toBeVisible();
  await expect(page.getByText("Week 3 Progress", { exact: true })).toHaveCount(0);

  await page.goBack();
  await expect(page.getByRole("heading", { name: "Submissions" })).toBeVisible();
  await page.goForward();
  await expect(page.getByRole("heading", { name: "Week 2 Progress" })).toBeVisible();
});

test("future weekly submissions explain their opening date", async ({ page }) => {
  await loginAs(page, "student");
  await openWeeklySubmissions(page);

  const week8 = page.getByRole("button", { name: /Week 8/ });
  await expect(week8).toBeVisible();
  await week8.click();
  await expect(page.getByRole("heading", { name: "Week 8 Progress" })).toBeVisible();

  const opensAt = Date.parse("Dec 14, 2026");
  if (opensAt > Date.now()) {
    await expect(page.getByRole("heading", { name: "This submission is not open yet" })).toBeVisible();
    await expect(page.getByText(/Opens 14 Dec 2026/)).toBeVisible();
    await expect(page.getByLabel("Choose assessment submission file")).toHaveCount(0);
  } else {
    await expect(page.getByRole("heading", { name: "This submission is not open yet" })).toHaveCount(0);
  }
});
