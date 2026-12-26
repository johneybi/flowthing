import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const openSpec = async (page, name, width = 390) => {
  const input = JSON.parse(readFileSync(`examples/matter/matter-${name}.json`, 'utf8'));
  await page.setViewportSize({ width, height: 844 });
  await page.goto(`./?spec=${encodeURIComponent(JSON.stringify(input))}`);
  await expect(page.getByRole('heading', { name: input.deviceName })).toBeInViewport();
  await expect(page.getByText('Curtain', { exact: true })).toHaveCount(0);
  await expect(page.locator('main')).not.toHaveText(/Invalid assembly/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
};
const button = (page, name) => page.getByRole('button', { name, exact: true });

test('readings stay passive and the thermostat resets to the submitted file', async ({ page }, info) => {
  await openSpec(page, 6, 320);
  await page.screenshot({ path: info.outputPath('sensor.png') });
  await expect(page.getByText('45%', { exact: true })).toBeInViewport();
  await expect(page.getByRole('slider')).toHaveCount(0);
  await openSpec(page, 3);
  await expect(button(page, '냉방 목표 올리기')).toBeInViewport();
  await page.screenshot({ path: info.outputPath('climate.png') });
  await button(page, '냉방 목표 올리기').click();
  await expect(page.locator('strong').filter({ hasText: /^25°C$/ })).toBeVisible();
  await expect(page.getByText('현재 21.5°C')).toBeVisible();
  await button(page, '초기화').click();
  await expect(page.locator('strong').filter({ hasText: /^24°C$/ })).toBeVisible();
});

test('the light and speaker render different controls with the same level cluster', async ({ page }, info) => {
  await openSpec(page, 2);
  await expect(page.getByRole('slider', { name: '밝기' })).toHaveValue('79');
  const temperature = page.getByRole('slider', { name: '색온도', exact: true });
  await expect(temperature).toBeInViewport();
  await expect(temperature).toHaveValue('4000');
  await expect(button(page, '색온도 직접 입력')).toContainText('4,000 K');
  await page.screenshot({ path: info.outputPath('light.png') });
  await openSpec(page, 'speaker');
  await expect(button(page, '이전 곡')).toBeDisabled();
  await expect(button(page, '일시 정지').locator('svg')).toBeVisible();
  await expect(button(page, '일시 정지')).toHaveText('');
  await expect(page.getByRole('slider', { name: '음량' })).toHaveValue('50');
  await page.screenshot({ path: info.outputPath('speaker.png') });
  await button(page, '일시 정지').click();
  await expect(button(page, '재생')).toBeEnabled();
  await button(page, '재생').click();
  await expect(button(page, '일시 정지')).toBeEnabled();
});

test('the freezer and washer have independent, state-aware controls', async ({ page }, info) => {
  await openSpec(page, 'refrigerator', 1280);
  const freezer = page.getByRole('group', { name: '냉동실', exact: true });
  await button(freezer, '냉동실 목표 온도 내리기').click();
  await expect(freezer.locator('strong').filter({ hasText: /^-19°C$/ })).toBeVisible();
  await expect(freezer.getByText('현재 -18°C')).toBeVisible();
  await page.screenshot({ path: info.outputPath('fridge.png') });
  await openSpec(page, 'washer', 320);
  await expect(button(page, '시작')).toBeDisabled();
  await expect(page.getByRole('alert')).toContainText('30°C');
  await page.screenshot({ path: info.outputPath('washer.png') });
  await button(page, '40°C').click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await button(page, '시작').click();
  await expect(button(page, '일시 정지')).toBeEnabled();
  await expect(button(page, '일시 정지')).toHaveText('일시 정지');
  await expect(button(page, '일시 정지').locator('svg')).toHaveCount(0);
  await expect(button(page, '시작')).toHaveCount(0);
  await button(page, '일시 정지').click();
  await button(page, '재개').click();
  await button(page, '정지').click();
  await expect(button(page, '시작')).toBeEnabled();
});
