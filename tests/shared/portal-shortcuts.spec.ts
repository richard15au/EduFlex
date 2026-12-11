import { expect, test } from '@playwright/test';
import { loginAs } from '../helpers/auth';

test('student course links open the chosen course in one step', async ({ page }) => {
  await loginAs(page, 'student');
  const courseName = 'Web Design and Development';
  await page.getByRole('button').filter({ hasText: courseName }).click();
  await expect(page.getByRole('heading', { level: 1, name: courseName })).toBeVisible();
  await page.getByRole('button', { name: 'Back to My Courses' }).click();
  await expect(page.getByRole('heading', { name: 'My Courses', exact: true })).toBeVisible();
});

test('student status filters show counts and work in both themes', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 1000 });
  await loginAs(page, 'student');
  for (const [section, status] of [['Assignments', 'Due Soon'], ['Quizzes', 'Upcoming']]) {
    await page.getByRole('navigation').getByRole('button', { name: section, exact: true }).click();
    const filter = page.getByRole('button', { name: new RegExp(status + ' \\(\\d+\\)') });
    await filter.click();
    await expect(filter).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Toggle Theme' }).click();
    await expect(filter).toBeVisible();
  }
});

test('instructor dashboard opens the chosen course and retains access to announcements', async ({ page }) => {
  await loginAs(page, 'instructor');
  await page.locator('summary').filter({ hasText: 'Announcements' }).click();
  await expect(page.getByText('Assignment Submission Deadline Approaching', { exact: false })).toBeVisible();
  const courseName = 'Web Design and Development';
  await page.getByText(courseName, { exact: true }).locator('..').getByRole('button', { name: 'View Course' }).click();
  await expect(page.getByRole('heading', { name: courseName, exact: true })).toBeVisible();
  await page.getByRole('button', { name: /Back to All Courses/ }).click();
  await expect(page.getByRole('heading', { name: 'My Courses', exact: true })).toBeVisible();
});

test('admin approval shortcut opens the pending list and normal navigation opens all users', async ({ page }) => {
  await loginAs(page, 'admin');
  await page.getByRole('button', { name: /Pending Approvals/i }).click();
  const statusFilter = page.getByRole('combobox').filter({ has: page.getByRole('option', { name: 'Pending', includeHidden: true, exact: true }) });
  await expect(statusFilter).toHaveValue('Pending');
  await page.getByRole('navigation').getByRole('button', { name: 'User Management' }).click();
  await expect(statusFilter).toHaveValue('All Status');
});
