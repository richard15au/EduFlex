import { expect, test } from '@playwright/test';
import { loginAs } from '../helpers/auth';

test.describe('Carousel & Announcement Ticker Notifications Verification', () => {
  test('Student dashboard omits the announcement ticker', async ({ page }) => {
    await loginAs(page, 'student');
    await expect(page.getByRole('heading', { name: /Welcome to EduFlex/ })).toBeVisible();
    await expect(page.getByLabel('Student announcements ticker')).toHaveCount(0);
  });

  test('Instructor portal omits the duplicate notice ticker', async ({ page }) => {
    await loginAs(page, 'instructor');
    await expect(page).toHaveURL(/\/instructor$/);
    await expect(page.locator('.marquee-container')).toHaveCount(0);
    await expect(page.getByLabel('Announcements', { exact: true })).toBeVisible();
  });

  test('Admin dashboard uses the header notification control without a duplicate notice ticker', async ({ page }) => {
    await loginAs(page, 'admin');
    await expect(page).toHaveURL(/\/admin$/);

    await expect(page.locator('.marquee-container')).toHaveCount(0);
    const announcements = page.getByRole('banner').getByRole('button', { name: 'Announcements', exact: true });
    await expect(announcements).toBeVisible();
    await announcements.click();
    await expect(page.getByRole('heading', { name: 'Announcements', exact: true })).toBeVisible();
  });

  test('Instructor dashboard remains free of the notice ticker on mobile', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await loginAs(page, 'instructor');
    await expect(page.locator('.marquee-container')).toHaveCount(0);
  });
});
