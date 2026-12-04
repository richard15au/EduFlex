import { expect, test } from '@playwright/test';
import { loginAs } from '../helpers/auth';

test('Student navigation opens each implemented dashboard section', async ({ page }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await loginAs(page, 'student');
  await expect(page).toHaveURL(/\/student$/);
  await expect(page.getByRole('heading', { name: 'Welcome to EduFlex, Richard!' })).toBeVisible();

  await page.getByRole('button', { name: 'My Courses', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'My Courses', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Assignments', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Assignments & Assessments' })).toBeVisible();

  await page.getByRole('button', { name: 'Quizzes', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Quizzes & Exams' })).toBeVisible();

  await page.getByRole('button', { name: 'Learning Materials', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Learning Materials', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Grades', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Grades', exact: true })).toBeVisible();
  await expect(page.getByText('Assessment results for Semester T226')).toBeVisible();
  await expect(page.getByText('Overall Average', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Completed Courses', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Credits Earned', { exact: true })).toHaveCount(0);
  const projectCourse = page.locator('summary').filter({ hasText: 'ICT301' }).first();
  await expect(projectCourse).toBeVisible();
  await expect(page.getByText('Assessment 1', { exact: true })).toBeHidden();
  await projectCourse.click();
  await expect(page.getByText('Assessment 1', { exact: true })).toBeVisible();
  await page.locator('summary').filter({ hasText: 'Assessment 1' }).first().click();
  await expect(page.getByText('80% of available marks').first()).toBeVisible();
  await expect(page.getByText('Final Examination', { exact: true })).toHaveCount(0);

  await page.getByRole('button', { name: 'Calendar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Calendar', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Announcements', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Announcements', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Messages', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Messages', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Profile', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'My Profile', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Student Portal', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Institution Student Portal', exact: true })).toBeVisible();

  const themeBtn = page.getByRole('button', { name: 'Toggle Theme' });
  await expect(themeBtn).toBeVisible();
  await themeBtn.click();
  expect(pageErrors).toEqual([]);
});