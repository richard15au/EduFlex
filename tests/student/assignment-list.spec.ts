import { expect, test } from "@playwright/test";
import { loginAs } from "../helpers/auth";

test("students navigate subjects, assessment topics, and a weekly submission", async ({ page }) => {
  await loginAs(page, "student");
  await page.getByRole("navigation").getByRole("button", { name: "Assessments", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Information Technology Project 2" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Overview/ })).toBeVisible();
  const assessmentTopic = page.getByRole("button", { name: /^Assessment 1\b/ });
  await expect(assessmentTopic).toBeVisible();
  await expect(assessmentTopic).not.toContainText("Assessment 1:");
  await expect(page.getByText("Week 2 Progress")).toHaveCount(0);

  await page.getByRole("button", { name: /Overview/ }).click();
  await expect(page.getByRole("heading", { name: "Assessment overview" })).toBeVisible();
  await expect(page.getByRole("table").getByRole("columnheader", { name: "Due date" })).toBeVisible();
  await page.getByRole("button", { name: /Assessment 1:/ }).click();

  await expect(page.getByRole("heading", { name: /Assessment 1/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Instructions/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Submissions/ })).toBeVisible();
  await expect(page.getByText("Week 2 Progress")).toHaveCount(0);

  await page.getByRole("button", { name: /Submissions/ }).click();
  await expect(page.getByRole("heading", { name: "Submissions" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Week 2/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Week 3/ })).toBeVisible();

  await page.getByRole("button", { name: /Week 2/ }).click();
  await expect(page.getByRole("heading", { name: "Week 2 Progress" })).toBeVisible();
  await expect(page.getByText("#EDF-2026-3021")).toBeVisible();
  await expect(page.getByText("9.5/10")).toBeVisible();

  await page.goBack();
  await expect(page.getByRole("heading", { name: "Submissions" })).toBeVisible();
});

test("assessment deep links resolve directly and remain usable on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await loginAs(page, "student");
  await expect(page).toHaveURL(/\/student$/);
  await page.goto("/student#tab=assignments/subject/ICT302/assessment/ict302-a1/submission/ict302-ass1-w2");

  await expect(page.getByRole("heading", { name: "Week 2 Progress" })).toBeVisible();
  await expect(page.getByText("#EDF-2026-3021")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
