import { expect, test } from '@playwright/test';
import { loginAs } from './helpers/auth';

test('assessment topic blocks follow the portal theme', async ({ page }) => {
  await loginAs(page, 'student');
  await page.getByRole('navigation').getByRole('button', { name: 'Assessments', exact: true }).click();

  await expect(page).toHaveURL(/\/student(?:#.*)?$/);
  const topic = page.getByRole('button', { name: /Assessment 1/ });
  await expect(topic).toBeVisible();
  const surfaceColor = () => topic.evaluate(element => getComputedStyle(element).backgroundColor);
  const lightColor = await surfaceColor();

  const toggle = page.getByRole('button', { name: 'Toggle Theme' });
  await toggle.click();
  await expect.poll(surfaceColor).not.toBe(lightColor);
  await expect(topic).toBeVisible();
  await toggle.click();
  await expect.poll(surfaceColor).toBe(lightColor);
  await expect(topic).toBeVisible();
});
