import { expect, test } from "@playwright/test";
import { assessmentBand } from "../../src/lib/grading-scale";
import { loginAs } from "../helpers/auth";

test("classifies released marks at the exact grade boundaries", () => {
  for (const [points, band] of [[0, "F"], [9.99, "F"], [10, "P"], [12.99, "P"],
    [13, "CR"], [14.99, "CR"], [15, "DI"], [16.99, "DI"], [17, "HD"], [20, "HD"]] as const) {
    expect(assessmentBand(points, 20)).toBe(band);
  }
  expect(assessmentBand(0, 0)).toBeNull();
  expect(assessmentBand(5.1, 6)).toBe("HD");
});

test("student can read current marks and feedback, open past grades and consult the guide", async ({ page }) => {
  // Isolate the report from the dashboard's unrelated seed and enrolment sync.
  await page.route("**/api/seed", route => route.fulfill({ json: {} }));
  let loadingDashboard = true;
  const dashboardActions = new Set<string>();
  let dashboardIntercepted!: () => void;
  const dashboardIsolated = new Promise<void>(resolve => { dashboardIntercepted = resolve; });
  await page.route("**/student", route => {
    const action = route.request().headers()["next-action"];
    if (action && loadingDashboard) {
      dashboardActions.add(action);
      dashboardIntercepted();
    }
    return dashboardActions.has(action) ? route.abort() : route.continue();
  });

  await loginAs(page, "student");
  const grades = page.getByRole("button", { name: "Grades", exact: true });
  await expect(grades).toBeVisible();
  await dashboardIsolated;
  loadingDashboard = false;
  await grades.click();
  const current = page.getByRole("region", { name: "Current Grades" });
  const past = page.getByRole("region", { name: "Past Grades" });
  const table = current.getByRole("table").first();
  await expect(table).toBeVisible();
  await expect(table.getByRole("columnheader", { name: "Mark" })).toBeVisible();
  await expect(table.getByRole("columnheader", { name: "Weight" })).toBeVisible();
  await expect(current.getByText("Not released", { exact: true }).first()).toBeVisible();
  const names = await table.locator("tbody th > span").allTextContents();
  expect(new Set(names).size).toBe(names.length);
  await expect(past.getByRole("table")).toHaveCount(0);
  await past.locator("summary").first().click();
  await expect(past.getByRole("table").first()).toBeVisible();
  const feedback = page.locator('summary[aria-label^="Feedback for"]:visible').first();
  await feedback.click();
  await expect(feedback.locator("+ p")).toBeVisible();

  const guide = page.getByRole("button", { name: "Grading Guide", exact: true });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await guide.click();
  const dialog = page.getByRole("dialog", { name: "Grading Guide" });
  await expect(dialog.getByText("High Distinction (HD)", { exact: true })).toBeVisible();
  await expect(dialog.locator("dt")).toHaveCount(5);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(guide).toBeFocused();

  await page.getByRole("button", { name: "Toggle Theme" }).click();
  await page.setViewportSize({ width: 360, height: 780 });
  const markHeader = table.getByRole("columnheader", { name: "Mark" });
  await expect(markHeader).toBeInViewport();
  await expect.poll(() => table.evaluate(el => el.getBoundingClientRect().right)).toBeLessThanOrEqual(360);
  await guide.click();
  await expect(dialog).toBeInViewport();
  await dialog.getByRole("button", { name: "Close grading guide" }).click();
  await expect(dialog).toBeHidden();

  // Returning with only the client-side identity must not restore cached marks.
  await page.context().clearCookies();
  await page.getByRole("button", { name: "Open navigation menu" }).click();
  await page.getByRole("button", { name: "My Courses", exact: true }).click();
  await page.getByRole("button", { name: "Open navigation menu" }).click();
  await grades.click();
  await expect(page.getByRole("alert").filter({ hasText: "Sign in with your student account" })).toBeVisible();
  await expect(page.getByRole("table")).toHaveCount(0);
});
