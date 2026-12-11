import { expect, test } from '@playwright/test';

test.describe('Week 3: Academic Assessments & Timed Quiz Engine Suite', () => {
  test.beforeEach(async ({ page }) => {
    // Authenticate as student Richard Vitug
    await page.goto('/login');
    await page.getByLabel('Email address').fill('20030988@eduflex.richv.win');
    await page.locator('input[type="password"]').fill('student123');
    await page.getByRole('button', { name: 'Log in' }).click();

    await expect(page).toHaveURL(/\/student$/, { timeout: 15000 });
    await expect(page.getByRole('heading', { name: 'Welcome to EduFlex, Richard!' })).toBeVisible();
  });

  test('3.5: Authoritative Neon Database Time is synced without the removed pill badge', async ({ page }) => {
    // Welcome bar or page should display authoritative live date and time
    await expect(page.getByText(/Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday/i).first()).toBeVisible();
    await expect(page.getByText(/2026/i).first()).toBeVisible();

    // Verify the "• Neon DB Synced" badge is NOT rendered
    await expect(page.getByText('• Neon DB Synced')).not.toBeVisible();
    await expect(page.getByText('Neon DB Synced')).not.toBeVisible();
  });

  test('3.1 & 3.2: Submission workflow requires an uploaded file and integrity acceptance', async ({ page }) => {
    await page.route("**/api/submissions/upload", async (route) => {
      await route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          fileName: "ICT302_Week3_Report.pdf",
          fileSizeLabel: "1.2 KB",
          fileSizeBytes: 1200,
          mimeType: "application/pdf",
          storageKey: "playwright/ICT302_Week3_Report.pdf",
        }),
      });
    });

    await page.getByRole("button", { name: "Assessments", exact: true }).click();
    await page.getByRole("button", { name: /Assessment 1/ }).click();
    await page.getByRole("button", { name: /Submissions/ }).click();
    await page.getByRole("button", { name: /Week 3/ }).click();
    await expect(page.getByRole("heading", { name: "Week 3 Progress" })).toBeVisible();

    const submitButton = page.getByRole("button", { name: /Submit Week 3 Progress/i });
    await expect(submitButton).toBeDisabled();
    await page.getByLabel("Choose assessment submission file").setInputFiles({
      name: "ICT302_Week3_Report.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("student work"),
    });
    await expect(page.getByText("ICT302_Week3_Report.pdf")).toBeVisible();
    await expect(submitButton).toBeDisabled();

    await page.getByRole("checkbox", { name: /I confirm this submission is my own work/ }).check();
    await expect(submitButton).toBeEnabled();
    await expect(page.getByText("Submission received")).toHaveCount(0);
  });

  test('3.3: A completed weekly submission shows its record and permitted revision option', async ({ page }) => {
    await page.getByRole("button", { name: "Assessments", exact: true }).click();
    await page.getByRole("button", { name: /Assessment 1/ }).click();
    await page.getByRole("button", { name: /Submissions/ }).click();
    await page.getByRole("button", { name: /Week 2/ }).click();

    await expect(page.getByRole("heading", { name: "Week 2 Progress" })).toBeVisible();
    await expect(page.getByText("#EDF-2026-3021")).toBeVisible();
    await expect(page.getByRole("button", { name: "Submit a revision" })).toBeVisible();
    await page.getByRole("button", { name: "Submit a revision" }).click();
    await expect(page.getByRole("heading", { name: "Submit a revision" })).toBeVisible();
    await expect(page.getByLabel("Choose assessment submission file")).toBeVisible();
  });

  test('3.4 & 3.6: Timed quiz engine protects answer keys server-side and scores attempt', async ({ page }) => {
    // Navigate to Quizzes
    await page.getByRole('button', { name: 'Quizzes', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Quizzes & Exams' })).toBeVisible();
    await page.getByRole('link', { name: /ICT302/ }).click();

    // Select ICT302 Sprint 1 Knowledge Check
    const quizItem = page.getByText(/Sprint 1 Knowledge Check/i).first();
    await quizItem.click();

    // Verify Quiz Details View is loaded
    await expect(page.getByRole('heading', { name: /Sprint 1 Knowledge Check/i })).toBeVisible();

    // Check if quiz is open or already completed
    const startBtn = page.getByRole('button', { name: /Start Quiz Now/i });
    const reviewBtn = page.getByRole('button', { name: /Review Answers/i });

    if (await startBtn.isVisible()) {
      // Start the timed quiz
      await startBtn.click();

      // Verify timer is active and counting down
      await expect(page.getByText(/Time Left:/i)).toBeVisible({ timeout: 15000 });

      // Task 3.6: Verify answer key is not leaked in the DOM during active attempt
      const leakedExplanations = page.locator('div, span, p').filter({ hasText: /Explanation:/i });
      await expect(leakedExplanations).toHaveCount(0);

      // Select an option for Question 1
      const firstOption = page.locator('div.space-y-3 button').first();
      await firstOption.click();

      // Proceed or Submit
      const finishBtn = page.getByRole('button', { name: /Submit Quiz|Finish Attempt/i });
      if (await finishBtn.isVisible()) {
        await finishBtn.click();

        // Confirm submission if modal appears
        const confirmModalBtn = page.getByRole('button', { name: /Yes, Submit|Confirm/i });
        if (await confirmModalBtn.isVisible()) {
          await confirmModalBtn.click();
        }
      }
    } else if (await reviewBtn.isVisible()) {
      // Review existing attempt
      await reviewBtn.click();
    }

    // Verify Quiz Results View
    await expect(page.getByRole('heading', { name: /Results/i })).toBeVisible();
    await expect(page.getByText(/Final Score/i)).toBeVisible();
    await expect(page.getByText('Percentage', { exact: true })).toBeVisible();

    // Post-submission review: explanations are now legitimately unlocked
    await expect(page.getByText(/Explanation:/i).first()).toBeVisible();
  });

  test('3.7: Subject topics expose a structured overview and dedicated assessment workspace', async ({ page }) => {
    await page.getByRole("button", { name: "Assessments", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Information Technology Project 2" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Overview/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /Assessment 1/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /Assessment 2/ })).toBeVisible();
    await expect(page.getByText("Week 2 Progress")).toHaveCount(0);

    await page.getByRole("button", { name: /Overview/ }).click();
    await expect(page.getByRole("table").getByRole("columnheader", { name: "Weight" })).toBeVisible();
    await expect(page.getByText("100%", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: /Assessment 2:/ }).click();

    await expect(page.getByRole("heading", { name: /Assessment 2/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /Instructions/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /Submissions/ })).toBeVisible();
    await expect(page.getByText("Group Activity Log Submission Link")).toHaveCount(0);
  });

  test('3.8: Weekly submissions show compact progress and open one focused submission', async ({ page }) => {
    await page.getByRole("button", { name: "Assessments", exact: true }).click();
    await page.getByRole("button", { name: /Assessment 1/ }).click();
    await page.getByRole("button", { name: /Submissions/ }).click();

    await expect(page.getByText("1 of 10")).toBeVisible();
    await expect(page.getByRole("button", { name: /Week 2 Submitted/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /Week 3/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /Week 11/ })).toBeVisible();
    await expect(page.getByText("Connecting EduFlex to Neon PostgreSQL", { exact: false })).toHaveCount(0);

    await page.getByRole("button", { name: /Week 2 Submitted/ }).click();
    await expect(page.getByRole("heading", { name: "Week 2 Progress" })).toBeVisible();
    await expect(page.getByText("9.5/10")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Submission record" })).toBeVisible();
  });
});
