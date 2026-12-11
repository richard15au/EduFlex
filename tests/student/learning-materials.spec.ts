import { expect, test } from "@playwright/test";
import { courseResources, materialGroups } from "../../src/lib/student-materials";
import { loginAs } from "../helpers/auth";

test("organises weeks numerically and keeps assessment links explicit", () => {
  const assignment = { id: "a1", slug: "unit-a1", title: "Assessment 1: Report", description: "Write the report." };
  const resource = {
    id: "notes", title: "Lecture notes", description: null, format: "PDF",
    externalUrl: null, fileName: null, fileSizeLabel: null, tags: [], weekLabel: "Week 10",
  };
  const resources = courseResources({
    modulesJson: [], assignments: [assignment, { ...assignment, id: "unit-ass1", slug: null }],
    materials: [resource,
      { ...resource, id: "guide", title: "Assessment 1 guide", weekLabel: "week 02", externalUrl: "https://example.edu/guide" },
      { ...resource, id: "other", title: "Assessment 10 notes", weekLabel: null },
      { ...resource, id: "template", title: "Report template", tags: ["unit-a1"] },
    ],
  });
  expect(materialGroups(resources, "week", "", "").map(([label]) => label)).toEqual([
    "Week 2", "Week 10", "Assessment resources", "General resources",
  ]);
  const groups = new Map(materialGroups(resources, "assessment", "", ""));
  expect(groups.get(assignment.title)?.map(row => row.id)).toEqual(["material-guide", "material-template", "brief-a1"]);
  expect(groups.get("Course resources")?.map(row => row.id)).toEqual(["material-notes", "material-other"]);
  expect(materialGroups(resources, "assessment", "Week 2", "")[0][1][0].href).toBe("https://example.edu/guide");
});

test("student selects a subject before browsing and searching its materials", async ({ page }) => {
  await page.route("**/api/seed", route => route.fulfill({ json: {} }));
  let dashboardAction: string | undefined;
  await page.route("**/student", route => {
    const action = route.request().headers()["next-action"];
    if (action && !dashboardAction) dashboardAction = action;
    return action && action === dashboardAction ? route.abort() : route.continue();
  });
  await loginAs(page, "student");
  await expect.poll(() => dashboardAction).toBeTruthy();
  await page.getByRole("button", { name: "Learning Materials", exact: true }).click();
  const main = page.getByRole("main");
  const subjects = main.getByRole("region", { name: "Enrolled subjects" });
  const subject = subjects.getByRole("button", { name: /ICT302/ });
  await expect(subject).toBeVisible();
  await expect(main.getByRole("searchbox", { name: "Search this subject" })).toHaveCount(0);
  await subject.click();
  await expect(main.getByRole("navigation", { name: "Breadcrumb" })).toContainText("ICT302");

  await expect(main.getByRole("button", { name: "By week" })).toHaveAttribute("aria-pressed", "true");
  const resources = main.getByRole("region", { name: "ICT302 resources" });
  await expect(resources.locator("details").first()).toHaveAttribute("open", "");
  await main.getByRole("button", { name: "By assessment" }).click();
  await expect(main.getByRole("button", { name: "By assessment" })).toHaveAttribute("aria-pressed", "true");
  const search = main.getByRole("searchbox", { name: "Search this subject" });
  await search.fill("no-matching-resource-97452");
  await expect(main.getByText("No materials match your search.")).toBeVisible();
  await page.getByRole("button", { name: "Toggle Theme" }).click();
  await page.setViewportSize({ width: 360, height: 780 });
  await expect.poll(() => search.evaluate(el => el.getBoundingClientRect().right)).toBeLessThanOrEqual(360);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await main.getByRole("navigation", { name: "Breadcrumb" }).getByRole("button", { name: "Learning Materials" }).click();
  await expect(subjects.getByRole("button", { name: /ICT302/ })).toBeVisible();
});
