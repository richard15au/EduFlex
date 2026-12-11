import { expect, test } from '@playwright/test';
import { loginAs } from '../helpers/auth';

test.describe('Student Server Actions & SSR Data Binding', () => {
  test('unauthenticated request redirects to /login', async ({ page }) => {
    // Clear cookies/storage and visit /student
    await page.context().clearCookies();
    await page.goto('/student');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('authenticated student receives live course and deadline data from database', async ({ page }) => {
    await loginAs(page, 'student');
    await expect(page).toHaveURL(/\/student$/);

    // Verify student name and program rendered from Neon DB
    await expect(page.getByRole('heading', { name: 'Welcome to EduFlex, Richard!' })).toBeVisible();
    await expect(page.getByText(/Bachelor of Information Technology · T\d+ 20\d{2}/)).toBeVisible();

    // Verify enrolled course cards from DB
    await expect(page.getByRole('heading', { name: 'Enrolled courses', exact: true })).toBeVisible();
    const courseCard = page.getByRole('button', { name: /ICT302.*Information Technology Project 2/ });
    await expect(courseCard).toBeVisible();

    // Verify navigation to My Courses shows active courses grid
    await page.getByRole('button', { name: 'My Courses', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'My Courses', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Current period', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /ICT302.*Information Technology Project 2/ })).toBeVisible();
  });
});
