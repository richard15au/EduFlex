import { expect, test } from '@playwright/test';
import { loginAs } from '../helpers/auth';

test.describe('Student Portal Feature Workflows', () => {
  test.beforeEach(async ({ page }) => {
    await loginAs(page, 'student');
    await expect(page).toHaveURL(/\/student$/);
  });

  test('Assessments navigate through a focused subject and submission view', async ({ page }) => {
    await page.getByRole('button', { name: 'Assessments', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Information Technology Project 2' })).toBeVisible();
    await page.getByRole('button', { name: /Assessment 1/ }).click();
    await expect(page.getByRole('button', { name: /Instructions/ })).toBeVisible();
    await page.getByRole('button', { name: /Submissions/ }).click();
    await expect(page.getByRole('heading', { name: 'Submissions' })).toBeVisible();
    await page.getByRole('button', { name: /Week 2 Submitted/ }).click();
    await expect(page.getByRole('heading', { name: 'Week 2 Progress' })).toBeVisible();
    await expect(page.getByText('#EDF-2026-3021')).toBeVisible();
  });

  test('Quiz attempt, answering and submission flow', async ({ page }) => {
    await page.getByRole('button', { name: 'Quizzes', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Quizzes & Exams' })).toBeVisible();
    await page.getByRole('link', { name: /ICT302/ }).click();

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

  test('Calendar schedules and event details modal', async ({ page }) => {
    await page.getByRole('button', { name: 'Calendar', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Calendar', exact: true })).toBeVisible();

    // Upcoming event items should be clickable
    const eventItem = page.locator('div[role="button"], button').filter({ hasText: /ICT301|ICT302|Sprint|Lecture/i }).first();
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
