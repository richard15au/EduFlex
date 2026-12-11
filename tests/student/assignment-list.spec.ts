import { expect, test } from '@playwright/test';
import { loginAs } from '../helpers/auth';

test('a filtered assessment opens its full brief and returns to the same list', async ({ page }) => {
  await loginAs(page, 'student');
  await page.getByRole('navigation').getByRole('button', { name: 'Assignments', exact: true }).click();
  const courseFilter = page.getByRole('combobox', { name: 'Course', exact: true });
  await courseFilter.selectOption('ICT272');
  await page.getByRole('combobox', { name: 'Sort by' }).selectOption('newest');

  const course = page.getByRole('region', { name: 'Web Design and Development' });
  const courseCard = course.getByRole('button', { name: 'Open ICT272 Web Design and Development assignments' });
  await courseCard.click();
  const row = course.getByRole('listitem').first().getByRole('button');
  const title = 'Major Project: Interactive Web Application';
  const description = 'Production-ready web application built with responsive design and modern frontend framework.';
  await expect(row).toContainText(title);
  await expect(row).toContainText('Sep 22, 2026');
  await expect(course.getByText(description)).toHaveCount(0);
  await expect(course.getByText(/30%/)).toHaveCount(0);

  await row.focus();
  await row.press('Enter');
  await expect(page.getByRole('heading', { name: title })).toBeFocused();
  await expect(page.getByText(description, { exact: true }).first()).toBeVisible();
  await expect(page.getByText('30% of unit mark')).toBeVisible();
  await expect(page.getByRole('heading', { name: /Instructions & Objectives/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: /Attached Resources/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Submit Assessment' })).toBeVisible();

  await page.getByRole('button', { name: 'Back to Assignments' }).click();
  await expect(row).toBeFocused();
  await page.getByRole('button', { name: 'Back to Assignments' }).click();
  await expect(courseCard).toBeFocused();
  await expect(courseFilter).toHaveValue('ICT272');
  await expect(page.getByRole('combobox', { name: 'Sort by' })).toHaveValue('newest');
  await page.getByRole('button', { name: /^Submitted \(/ }).click();
  await courseCard.click();
  await expect(course.getByRole('listitem')).toHaveCount(2);
  await expect(course.getByText(title)).toHaveCount(0);
});

test('groups named weeks, calendar weeks and undated work on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await loginAs(page, 'student');
  await expect(page).toHaveURL(/\/student$/);
  await page.evaluate(() => {
    // Test records only exist in this browser context.
    const item = (title: string, due: string) => ({
      id: title, title, due, submissions: 0, total: 1, type: 'Assignment', graded: false,
    });
    localStorage.setItem('eduflex_assignment_courses', JSON.stringify([{
      code: 'TEST', name: 'Test Course', color: '#2563eb',
      assignments: [item('Week 3 lab', 'Aug 28, 2026'), item('Week 3 reflection', ''),
        item('First draft', '2026-08-24'), item('Final draft', 'Aug 30, 2026'), item('Reading response', '')],
    }]));
  });
  await page.getByRole('button', { name: 'Open navigation menu' }).click();
  await page.getByRole('navigation').getByRole('button', { name: 'Assignments', exact: true }).click();
  const course = page.getByRole('region', { name: 'Test Course' });
  await course.getByRole('button', { name: 'Open TEST Test Course assignments' }).click();
  await expect(course.getByRole('heading', { name: 'Week 3', exact: true }).locator('..').getByRole('listitem')).toHaveCount(2);
  await expect(course.getByRole('heading', { name: 'Week of 24 Aug 2026' }).locator('..').getByRole('listitem')).toHaveCount(2);
  await expect(course.getByRole('heading', { name: 'No week specified' })).toBeVisible();

  await expect(course.getByText('Reading response')).toBeVisible();
  await page.getByRole('button', { name: 'Back to Assignments' }).click();
  await page.getByRole('button', { name: /^Submitted \(/ }).click();
  await expect(page.getByRole('status').filter({ hasText: 'No assignments match these filters.' })).toBeVisible();
});
