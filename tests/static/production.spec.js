import { test, expect } from '@playwright/test';

const routes = [
  ['home', './', '작은 스펙에서,살아있는 UI로.'],
  ['system', '?page=system', 'Flowthing Assembly System'],
  ['story', '?page=story', '화면을 늘리는 대신, 일관성을 만드는 구조.'],
  ['lab', '?page=lab', 'Assembly Lab'],
  ['ha-entry', '?app=home-assistant', '우리 집 기기 연결하기'],
  ['demo', '?app=demo', '가상 기기로 체험하기'],
];

test.beforeEach(async ({ page, baseURL }) => {
  const origin = new URL(baseURL).origin;
  await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  await page.routeWebSocket('**/*', socket => socket.close());
});

for (const width of [1440, 390]) {
  for (const [name, query, heading] of routes) {
    test(`production ${name} renders its route and assets at ${width}px`, async ({ page, baseURL }, testInfo) => {
      await page.setViewportSize({ width, height: 1000 });
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('response', response => {
        if (response.url().startsWith(new URL(baseURL).origin) && response.status() >= 400) errors.push(`${response.status()} ${response.url()}`);
      });
      await page.goto(query);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      if (name === 'system') {
        await page.getByRole('button', { name: 'Lighting 제품 화면 미리보기', exact: true }).click();
        await expect(page.getByRole('dialog')).toBeVisible();
        const frame = page.locator('.mobile-phone-bezel');
        await expect(frame).toHaveCount(1);
        await expect.poll(() => frame.evaluate(image => image.complete && image.naturalWidth > 0)).toBe(true);
        await page.screenshot({ path: testInfo.outputPath(`mobile-frame-${width}.png`), fullPage: true });
        await page.getByRole('button', { name: '미리보기 닫기', exact: true }).click();
      }
      if (name === 'ha-entry') {
        await expect(page.getByRole('status', { name: '연결 상태', exact: true })).toHaveText('연결 안 됨');
        await expect(page.getByLabel('서버 주소', { exact: true })).toHaveValue('');
      }
      if (name === 'demo') await expect(page.getByLabel('서버 주소', { exact: true })).toHaveCount(0);
      await page.screenshot({ path: testInfo.outputPath(`${name}-${width}.png`), fullPage: name !== 'home' });
      expect(errors).toEqual([]);
    });
  }

  test(`production lab preserves commands, numeric steps and guardrails at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto('?page=lab');
    const slider = page.getByRole('slider', { name: 'Openness', exact: true });
    await expect(slider).toHaveAttribute('aria-valuenow', '50');
    await page.getByRole('button', { name: 'Open', exact: true }).click();
    await expect(slider).toHaveAttribute('aria-valuenow', '100');
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(slider).toHaveAttribute('aria-valuenow', '0');
    await page.getByRole('button', { name: '0.5 단위 온도', exact: true }).click();
    const temperature = page.getByRole('slider', { name: 'Target temperature', exact: true });
    await temperature.focus();
    await page.keyboard.press('ArrowRight');
    await expect(temperature).toHaveAttribute('aria-valuenow', '23');
    await page.getByRole('button', { name: '읽기 전용 센서', exact: true }).click();
    await expect(page.getByRole('slider')).toHaveCount(0);
    await page.getByRole('button', { name: '잘못된 범위', exact: true }).click();
    await expect(page.getByRole('textbox', { name: 'Input', exact: true })).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByRole('slider')).toHaveCount(0);
    await page.getByRole('button', { name: 'Reset', exact: true }).click();
    await expect(page.getByRole('textbox', { name: 'Input', exact: true })).toHaveAttribute('aria-invalid', 'true');
    await page.getByRole('button', { name: 'Lighting', exact: true }).click();
    await expect(page.getByRole('slider', { name: 'Brightness', exact: true })).toHaveAttribute('aria-valuenow', '72');
  });

  test(`production mock flow separates receipts and observations at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto('?app=demo');
    await page.getByRole('button', { name: '데모 시작', exact: true }).click();
    const status = page.getByRole('status', { name: '연결 상태', exact: true });
    const request = page.getByRole('status', { name: '요청 상태', exact: true });
    const slider = page.getByRole('slider', { name: '열림 정도', exact: true });
    await expect(status).toHaveText('연결됨');
    await expect(slider).toHaveAttribute('aria-valuenow', '35');
    await slider.focus();
    await page.keyboard.press('ArrowRight');
    await expect(request).toContainText('요청이 접수되었어요');
    await expect(slider).toHaveAttribute('aria-valuenow', '35');
    await expect(request).toContainText('요청한 값이 기기 상태에 반영되었어요');
    await expect(slider).toHaveAttribute('aria-valuenow', '36');
    await page.getByRole('button', { name: '외부 값 수신', exact: true }).click();
    await expect(slider).toHaveAttribute('aria-valuenow', '72');
    await page.getByRole('button', { name: '알 수 없는 값', exact: true }).click();
    await expect(slider).toHaveCount(0);
    await expect(page.getByText('확인 중', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: '기기 오프라인', exact: true }).click();
    await expect(page.getByRole('button', { name: '정지', exact: true })).toBeDisabled();
    await page.getByRole('button', { name: '모의 연결 복구', exact: true }).click();
    await expect(slider).toHaveAttribute('aria-valuenow', '35');
    await page.getByRole('button', { name: '다음 요청 거절', exact: true }).click();
    await slider.focus();
    await page.keyboard.press('End');
    await expect(request).toContainText('요청을 처리하지 못했어요');
    await expect(slider).toHaveAttribute('aria-valuenow', '35');
    await page.getByRole('button', { name: '연결 끊김', exact: true }).click();
    await expect(status).toHaveText('연결 안 됨');
    await page.getByRole('button', { name: '모의 연결 복구', exact: true }).click();
    await expect(status).toHaveText('연결됨');
    await expect(slider).toHaveAttribute('aria-valuenow', '35');
    await page.getByRole('combobox').selectOption('light.demo_light');
    const brightness = page.getByRole('slider', { name: '밝기', exact: true });
    await expect(brightness).toHaveAttribute('aria-valuenow', '60');
    await brightness.focus();
    await page.keyboard.press('End');
    await expect(request).toContainText('요청한 값이 기기 상태에 반영되었어요');
    await expect(brightness).toHaveAttribute('aria-valuenow', '100');
    await page.screenshot({ path: testInfo.outputPath(`demo-connected-${width}.png`), fullPage: true });
    await page.getByRole('button', { name: '연결 해제', exact: true }).click();
    await expect(status).toHaveText('연결 안 됨');
    await expect(page.getByRole('slider')).toHaveCount(0);
  });
}

test('homepage navigation, locale and browser history preserve public routes', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'System', exact: true }).first().click();
  await expect(page).toHaveURL(/page=system/);
  await page.getByRole('button', { name: 'Story', exact: true }).first().click();
  await expect(page).toHaveURL(/page=story/);
  await page.goBack();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Flowthing Assembly System');
  await page.getByRole('button', { name: 'Assembly Lab', exact: true }).first().click();
  await expect(page).toHaveURL(/page=lab/);
  await page.getByRole('link', { name: '가상 기기 연결 체험', exact: true }).click();
  await expect(page).toHaveURL(/app=demo/);
  await page.getByRole('link', { name: 'Flowthing 홈', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('작은 스펙에서,살아있는 UI로.');
  await page.getByRole('button', { name: 'Switch to English', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('A little spec.A living interface.');
});
