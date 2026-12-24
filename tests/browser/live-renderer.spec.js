import { test, expect } from '@playwright/test';

for (const name of ['목표값', '정도']) {
  test(`live ${name} coalesces keys and never treats the draft as an observation`, async ({ page }) => {
    await page.goto('tests/browser/live-renderer.html');
    const slider = page.getByRole('slider', { name, exact: true });
    await slider.focus();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(page.getByTestId('commands')).toHaveText('[]');
    await expect(page.getByTestId('commands')).toContainText('"value":50');
    await expect(slider).toHaveAttribute('aria-valuenow', '40');
    await page.getByRole('button', { name: '외부 변경' }).click();
    await expect(slider).toHaveAttribute('aria-valuenow', '10');
    await slider.focus();
    await page.keyboard.press('ArrowRight');
    await page.getByRole('button', { name: '연결 끊기' }).click();
    await expect(slider).toHaveAttribute('aria-disabled', 'true');
    await page.waitForTimeout(300);
    expect(JSON.parse(await page.getByTestId('commands').textContent())).toHaveLength(1);
  });

  test(`live ${name} commits pointer movement only on release`, async ({ page }) => {
    await page.goto('tests/browser/live-renderer.html');
    const slider = page.getByRole('slider', { name, exact: true });
    const box = await slider.boundingBox();
    await page.mouse.move(box.x + box.width * .4, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * .7, box.y + box.height / 2);
    await expect(page.getByTestId('commands')).toHaveText('[]');
    await page.mouse.up();
    await expect(page.getByTestId('commands')).not.toHaveText('[]');
    expect(JSON.parse(await page.getByTestId('commands').textContent())).toHaveLength(1);
    await expect(slider).toHaveAttribute('aria-valuenow', '40');
  });
}
