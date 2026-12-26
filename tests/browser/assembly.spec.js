import { test, expect } from '@playwright/test';

const openDemo = async page => {
  await page.goto('./');
  await page.getByRole('button', { name: '직접 조립해 보기', exact: true }).click();
};

for (const width of [1280, 390]) {
  test(`explicit numeric intent renders and preserves keyboard control at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await openDemo(page);
    const input = page.getByRole('textbox', { name: 'Input' });
    const capability = { id: 'travel', label: '거실 창문 열림 위치', type: 'range', min: 0, max: 100, step: 5, unit: '%', defaultValue: 40 };
    for (const intent of ['position', 'level']) {
      await input.fill(JSON.stringify({ device: '이름으로 추측하지 않는 기기', capabilities: [
        { ...capability, presentation: { intent } },
        { id: 'reading', label: '측정한 열림 위치', type: 'number', kind: 'sensor', value: 12, presentation: { intent: 'position' } },
      ] }));
      const slider = page.getByRole('slider', { name: capability.label });
      await expect(slider).toHaveAttribute('aria-valuenow', '40');
      await expect(page.getByRole('slider')).toHaveCount(1);
      await expect(page.locator('.horizontal-slider-container')).toHaveCount(intent === 'position' ? 1 : 0);
      await slider.focus();
      await page.keyboard.press('ArrowRight');
      await expect(slider).toHaveAttribute('aria-valuenow', '45');
      await page.keyboard.press('End');
      await expect(slider).toHaveAttribute('aria-valuenow', '100');
      const bounds = await slider.boundingBox();
      expect(bounds.x).toBeGreaterThanOrEqual(0);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
      await page.getByRole('group', { name: 'Primary Control', exact: true }).screenshot({ path: testInfo.outputPath(`${intent}.png`) });
    }
    await input.fill(JSON.stringify({ capabilities: [{ ...capability, presentation: { intent: 'unknown' } }] }));
    await expect(input).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByRole('slider')).toHaveCount(0);
    await input.fill(JSON.stringify({ capabilities: [{ ...capability, presentation: { intent: 'position' } }] }));
    await expect(page.getByRole('slider')).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test(`three device actions share a row at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openDemo(page);
    for (const name of ['Open', 'Pause', 'Close']) {
      const button = page.getByRole('button', { name, exact: true });
      await expect(button).toBeVisible();
    }
    // Read one frame: entrance animation can move the whole preview between awaits.
    const buttons = page.getByRole('group', { name: 'Actions', exact: true }).getByRole('button');
    await expect(buttons).toHaveCount(3);
    const bounds = await buttons.evaluateAll(elements => elements.map(element => {
      const { x, y, width } = element.getBoundingClientRect();
      return { x, y, width };
    }));
    expect(Math.abs(bounds[0].y - bounds[1].y)).toBeLessThan(1);
    expect(Math.abs(bounds[1].y - bounds[2].y)).toBeLessThan(1);
    expect(bounds[0].x + bounds[0].width).toBeLessThanOrEqual(bounds[1].x);
    expect(bounds[1].x + bounds[1].width).toBeLessThanOrEqual(bounds[2].x);
  });
}

test('a device-spec link opens its interactive preview', async ({ page }) => {
  const spec = {
    device: 'Air Purifier', room: 'Living Room', capabilities: [
      { id: 'fanSpeed', label: 'Fan speed', type: 'range', min: 1, max: 5, defaultValue: 3 },
      { id: 'pm25', label: 'PM2.5', kind: 'sensor', type: 'number', value: 12 },
    ],
  };
  await page.goto(`./?spec=${encodeURIComponent(JSON.stringify(spec))}`);
  await expect(page.getByText('Air Purifier', { exact: true }).last()).toBeVisible();
  const stages = page.getByRole('group', { name: 'Fan speed' });
  await expect(stages.getByRole('button', { name: '3', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('PM2.5', { exact: true }).last()).toBeVisible();
  await expect(stages.getByRole('button')).toHaveCount(5);
});

test('a local preview loads its spec from the rendering server', async ({ page }) => {
  const spec = {
    device: 'Air Purifier', room: 'Living Room', capabilities: [
      { id: 'fanSpeed', label: 'Fan speed', type: 'range', min: 1, max: 10, defaultValue: 3 },
    ],
  };
  await page.route('**/__flowthing-preview-spec.json', (route) => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify(spec),
  }));
  await page.goto('./?preview=local');
  await expect(page.getByText('Air Purifier', { exact: true }).last()).toBeVisible();
  const slider = page.getByRole('slider', { name: 'Fan speed' });
  await expect(slider).toHaveAttribute('aria-valuenow', '3');
  await slider.focus();
  await page.keyboard.press('ArrowRight');
  await expect(slider).toHaveAttribute('aria-valuenow', '4');
});

test('commands, keyboard control and reset use the real assembly screen', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await openDemo(page);
  const slider = page.getByRole('slider', { name: 'Openness' });
  await expect(slider).toHaveAttribute('aria-valuenow', '50');
  await page.getByRole('button', { name: 'Open', exact: true }).click();
  await expect(slider).toHaveAttribute('aria-valuenow', '100');
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(slider).toHaveAttribute('aria-valuenow', '0');
  await slider.focus();
  await page.keyboard.press('ArrowRight');
  await expect(slider).toHaveAttribute('aria-valuenow', '1');
  await page.getByRole('button', { name: 'Reset', exact: true }).click();
  await expect(slider).toHaveAttribute('aria-valuenow', '50');
  expect(errors).toEqual([]);
});

test('sensor hints never produce writable UI and invalid input blocks rendering', async ({ page }) => {
  await openDemo(page);
  const input = page.getByRole('textbox', { name: 'Input' });
  await input.fill(JSON.stringify({ capabilities: [{ id: 't', label: 'Measured temperature', type: 'number', kind: 'sensor', min: 0, max: 100 }] }));
  await expect(page.getByRole('slider')).toHaveCount(0);
  await expect(page.getByText('Measured temperature', { exact: true }).last()).toBeVisible();
  await input.fill(JSON.stringify({ capabilities: [{ id: 't', type: 'range', readOnly: 'true' }] }));
  await expect(input).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByRole('slider')).toHaveCount(0);
});

test('unmapped actions report failure without pretending to change the device', async ({ page }) => {
  await openDemo(page);
  await page.getByRole('textbox', { name: 'Input' }).fill(JSON.stringify({ capabilities: [
    { id: 'level', type: 'range', min: 0, max: 100, defaultValue: 20 },
    { id: 'open', label: 'Unmapped action', type: 'action' },
  ] }));
  await page.getByRole('button', { name: 'Unmapped action', exact: true }).click();
  await expect(page.locator('[aria-live="polite"]')).toContainText('UNSUPPORTED_ACTION');
  await expect(page.getByRole('slider')).toHaveAttribute('aria-valuenow', '20');
});

test('one failed control is isolated and a new blueprint recovers it', async ({ page }) => {
  await page.goto('tests/browser/boundary.html');
  await expect(page.getByRole('alert')).toContainText('Control unavailable');
  await expect(page.getByText('Healthy reading', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Recover' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByText('Recovered reading', { exact: true })).toBeVisible();
});
