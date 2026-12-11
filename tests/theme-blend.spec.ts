import { expect, test } from '@playwright/test';
import { loginAs } from './helpers/auth';

test('assignment lists follow the portal theme and keep the open course', async ({ page }) => {
  await loginAs(page, 'student');
  await page.getByRole('navigation').getByRole('button', { name: 'Assignments', exact: true }).click();

  await expect(page).toHaveURL(/\/student$/);
  const courseCard = page.getByRole('region', { name: 'Information Technology Project 1' });
  await courseCard.getByRole('button', { name: /Open ICT301/ }).click();
  const row = page.getByRole('region', { name: 'Information Technology Project 1' })
    .getByRole('button', { name: /Weekly Journal Entry 1/ });
  await expect(row).toBeVisible();
  const weekCard = page.getByRole('heading', { name: /^Week/ }).first().locator('..');
  const surfaceColor = () => weekCard.evaluate(element => getComputedStyle(element).backgroundColor);
  const lightColor = await surfaceColor();

  const toggle = page.getByRole('button', { name: 'Toggle Theme' });
  await toggle.click();
  await expect.poll(surfaceColor).not.toBe(lightColor);
  await expect(row).toBeVisible();
  await toggle.click();
  await expect.poll(surfaceColor).toBe(lightColor);
  await expect(row).toBeVisible();
});
