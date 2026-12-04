import { expect, test } from '@playwright/test';
import { loginAs } from '../helpers/auth';

test.describe('Student Portal Feature Workflows', () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, 'student');
    await expect(page).toHaveURL(/\/student$/);
  });

  test('Assignments view, form validation, and deliverable submission', async ({ page }) => {
    await page.getByRole('button', { name: 'Assignments', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Assignments & Assessments' })).toBeVisible();

    await page.getByRole('button', { name: /^Open .* assignments$/ }).first().click();

    // Click on the first unsubmitted assignment row to view details
    await page.getByTitle(/Click to view details/i).first().click();

    // Verify assignment detail view opens
    await expect(page.getByRole('button', { name: /Back to Assignments/i })).toBeVisible();

    const submitBtn = page.getByRole('button', { name: /^Submit (Assignment|Assessment)$/i });
    if (await submitBtn.isVisible()) {
      // 1. Verify form validation when no file is attached
      await submitBtn.click();
      await expect(page.getByText(/Please upload or attach your submission file/i)).toBeVisible();

      // 2. Attach sample file
      await page.getByRole('button', { name: /\+ Attach sample file/i }).click();

      // 3. Verify form validation when academic integrity checkbox is unchecked
      const integrityCheckbox = page.getByRole('checkbox').first();
      await expect(integrityCheckbox).not.toBeChecked();
      await submitBtn.click();
      await expect(page.getByText(/Please accept the Academic Integrity Declaration/i)).toBeVisible();

      // 4. Check academic integrity declaration and submit
      await integrityCheckbox.check();
      await submitBtn.click();
    }

    // Should display submitted status and receipt
    await expect(page.getByText(/Submitted Successfully|Submitted|Graded/i).first()).toBeVisible();
  });

  test('Quiz attempt, answering and submission flow', async ({ page }) => {
    await page.getByRole('button', { name: 'Quizzes', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Quizzes & Exams' })).toBeVisible();

    // Click Start on the first open quiz in the list to open QuizDetailsView
    const startBtn = page.getByRole('button', { name: /^Start$/i }).first();
    await expect(startBtn).toBeVisible();
    await startBtn.click();

    // Inside QuizDetailsView, click Start Quiz Now to begin the timed attempt
    const startQuizNowBtn = page.getByRole('button', { name: /Start Quiz Now/i });
    await expect(startQuizNowBtn).toBeVisible();
    await startQuizNowBtn.click();

    // Select an option on the first question (Option A inside main quiz area)
    const optionA = page.locator('main button').filter({ hasText: /^A/ }).first();
    await expect(optionA).toBeVisible();
    await optionA.click();

    // Click Submit Quiz in the header
    const submitQuizBtn = page.getByRole('button', { name: 'Submit Quiz' }).first();
    await expect(submitQuizBtn).toBeVisible();
    await submitQuizBtn.click();

    // Confirm submission in the confirmation modal
    const confirmSubmitBtn = page.getByRole('button', { name: /Confirm & Submit/i });
    await expect(confirmSubmitBtn).toBeVisible();
    await confirmSubmitBtn.click();

    // Verify result score view is displayed
    await expect(page.getByText(/Quiz Completed|Score|Result|Question Breakdown/i).first()).toBeVisible();
  });

  test('Learning materials are grouped by course and retain download details', async ({ page }) => {
    await page.getByRole('button', { name: 'Learning Materials', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Learning Materials', exact: true })).toBeVisible();

    await expect(page.getByText('Recent Materials')).toHaveCount(0);
    const courseFilter = page.getByLabel('Filter by course');
    await courseFilter.selectOption('enrolled');
    await expect(page.getByRole('button', { name: 'Open ICT301 learning materials' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Open ICT272 learning materials' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Open ICT126 learning materials' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Open ICT101 learning materials' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Open ICT102 learning materials' })).toHaveCount(0);

    await courseFilter.selectOption('ICT301');
    const courseCard = page.getByRole('button', { name: 'Open ICT301 learning materials' });
    await expect(courseCard).toBeVisible();
    await expect(page.getByRole('button', { name: 'Open ICT272 learning materials' })).toHaveCount(0);

    await courseCard.click();
    await expect(page.getByRole('heading', { name: /ICT301.*Information Technology Project 1/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Back to Learning Materials' })).toBeVisible();
    await expect(page.locator('summary').filter({ hasText: 'Week 7' })).toBeVisible();
    await page.locator('summary').filter({ hasText: 'Other materials' }).click();
    const downloadButton = page.getByRole('button', { name: 'Download' }).first();
    await expect(downloadButton).toBeVisible();
    await downloadButton.click();

    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByRole('heading', { name: /Project Charter Template/ })).toBeVisible();
    await page.getByRole('button', { name: 'Download', exact: true }).last().click();
    await expect(page.getByRole('status')).toContainText('Downloaded');
    await page.getByRole('button', { name: 'Back to Learning Materials' }).click();
    await expect(courseCard).toBeVisible();
  });

  test('Calendar schedules and event details modal', async ({ page }) => {
    await page.getByRole('button', { name: 'Calendar', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Calendar', exact: true })).toBeVisible();

    // Upcoming event items should be clickable
    const eventItem = page.locator('div[role="button"], button').filter({ hasText: /ICT301|ICT272|ICT126|Sprint|Lecture/i }).first();
    if (await eventItem.isVisible()) {
      await eventItem.click();
      // Event modal opens
      await expect(page.getByText(/Event Details|Schedule|Location|Reminder/i).first()).toBeVisible();
      const closeBtn = page.getByRole('button', { name: /Close/i }).first();
      if (await closeBtn.isVisible()) {
        await closeBtn.click();
      }
    }
  });

  test('Student profile and header theme preferences', async ({ page }) => {
    await page.getByRole('button', { name: 'Profile', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'My Profile', exact: true })).toBeVisible();

    const themeBtn = page.getByRole('button', { name: 'Toggle Theme' });
    await expect(themeBtn).toBeVisible();
    await themeBtn.click();
  });
});
