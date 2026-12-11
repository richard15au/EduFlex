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

  test('Admin Portal: Notice ticker has slow animation, navigates on click, and pauses on focus', async ({ page }) => {
    await loginAs(page, 'admin');
    await expect(page).toHaveURL(/\/admin$/);

    const tickerContainer = page.locator('.marquee-container').first();
    await expect(tickerContainer).toBeVisible();

    const tickerText = tickerContainer.locator('.marquee-text');
    await expect(tickerText).toBeVisible();

    // Verify 52s duration
    const animDuration = await tickerText.evaluate((el) => window.getComputedStyle(el).animationDuration);
    expect(animDuration).toBe('52s');

    // Focus pauses animation
    await tickerContainer.focus();
    const playState = await tickerText.evaluate((el) => window.getComputedStyle(el).animationPlayState);
    expect(playState).toBe('paused');

    // Click navigates to announcements
    await tickerContainer.click();
    await expect(page.getByRole('heading', { name: 'Announcements', exact: true })).toBeVisible();
  });

  test('Instructor dashboard remains free of the notice ticker on mobile', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await loginAs(page, 'instructor');
    await expect(page.locator('.marquee-container')).toHaveCount(0);
  });
});
