import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const homeSpec = name => JSON.parse(readFileSync(`examples/home/${name}.json`, 'utf8'));

async function open(page, spec, width = 390) {
  await page.setViewportSize({ width, height: 760 });
  await page.goto('./?spec=' + encodeURIComponent(JSON.stringify(spec)));
  await expect(page.getByRole('heading', { name: spec.device ?? spec.deviceName })).toBeInViewport();
}

async function expectTarget(control) {
  await expect(control).toBeInViewport({ ratio: 1 });
  const box = await control.boundingBox();
  expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  return box;
}

test('a twelve-value timer announces the step and respects power', async ({ page }) => {
  await open(page, homeSpec('smart-plug'), 320);
  const up = page.getByRole('button', { name: '자동 꺼짐 예약 올리기', exact: true });
  const down = page.getByRole('button', { name: '자동 꺼짐 예약 내리기', exact: true });
  const picker = page.getByRole('combobox', { name: '자동 꺼짐 예약', exact: true });
  const current = page.locator('strong').filter({ hasText: /^\d+분$/ });
  await expect(page.getByRole('slider')).toHaveCount(0);
  await expect(picker.locator('option')).toHaveCount(12);
  await expect(picker).toHaveValue('30');
  await expect(current).toHaveText('30분');
  await expect(current).toBeVisible();
  await expectTarget(picker);
  for (const button of [down, up]) {
    await expect(button).toHaveAccessibleDescription(/30분.*조절 간격 10분/);
    await expectTarget(button);
  }
  await up.press('Enter');
  await expect(up).toBeFocused();
  await expect(current).toHaveText('40분');
  await expect(picker).toHaveValue('40');
  await expect(down).toHaveAccessibleDescription(/40분.*조절 간격 10분/);
  await down.click();
  await expect(current).toHaveText('30분');
  await expect(picker).toHaveValue('30');
  await picker.selectOption({ label: '120분' });
  await expect(current).toHaveText('120분');
  await expect(picker).toHaveValue('120');
  await expect(up).toBeDisabled();
  await down.click();
  await expect(picker).toHaveValue('110');
  await expect(page.getByText('42 W', { exact: true })).toBeVisible();

  const power = page.getByRole('switch', { name: '전원' });
  await power.click();
  await expect(picker).toBeDisabled();
  await expect(up).toBeDisabled();
  await expect(down).toBeDisabled();
  await power.click();
  await expect(picker).toBeEnabled();
  await expect(picker).toHaveValue('110');
  await expect(up).toBeEnabled();
  await expect(down).toBeEnabled();
});

test('a three-value timer still steps through zero and stops at both limits', async ({ page }) => {
  const timer = homeSpec('smart-plug').capabilities.find(cap => cap.type === 'range');
  await open(page, { device: '타이머', capabilities: [
    { ...timer, min: 0, max: 20, value: 10, requiresPower: false },
  ] }, 320);
  const down = page.getByRole('button', { name: '자동 꺼짐 예약 내리기' });
  const up = page.getByRole('button', { name: '자동 꺼짐 예약 올리기' });
  await expect(page.getByRole('slider')).toHaveCount(0);
  await down.click();
  await expect(page.locator('strong').filter({ hasText: /^0분$/ })).toBeVisible();
  await expect(down).toBeDisabled();
  await up.click();
  await up.click();
  await expect(page.locator('strong').filter({ hasText: /^20분$/ })).toBeVisible();
  await expect(up).toBeDisabled();
});

test('thirteen timer values including zero keep the slider, endpoints and keyboard step', async ({ page }) => {
  const spec = homeSpec('smart-plug');
  spec.capabilities.find(cap => cap.type === 'range').min = 0;
  await open(page, spec, 320);
  const slider = page.getByRole('slider', { name: '자동 꺼짐 예약' });
  await expect(slider).toHaveAccessibleDescription('조절 간격 10분');
  await expect(slider.locator('..').locator('span')).toHaveText(['0분', '120분']);
  await expect(slider.locator('..').locator('[aria-hidden=true] i')).toHaveCount(13);
  await slider.press('ArrowRight');
  await expect(slider).toHaveValue('40');
  await expect(slider).toBeFocused();
  await slider.press('Home');
  await expect(slider).toHaveValue('0');
  await slider.press('End');
  await expect(slider).toHaveValue('120');
});

test('temperature increments are part of each action and keep the other room unchanged', async ({ page }) => {
  await open(page, homeSpec('floor-heating'), 320);
  const room = page.getByRole('group', { name: '안방', exact: true });
  const plus = room.getByRole('button', {name: '희망 온도 올리기'});
  await expect(plus).toHaveText('+0.5°C');
  await expect(room.getByRole('button', {name:'희망 온도 내리기'})).toHaveText('−0.5°C');
  await plus.click();
  await expect(room.locator('strong')).toHaveText('23°C');
  await expect(room.getByText('현재 21.5°C')).toBeVisible();
  await expect(page.getByRole('group',{name:'거실',exact:true}).locator('strong')).toHaveText('23°C');
  await expect(room).not.toContainText('씩');
});

test('linked measurement keeps its subject and changing the target leaves both readings alone', async ({ page }) => {
  await open(page, { device: '테스트', capabilities: [
    { id: 'a', type: 'range', min: 0, max: 20, step: 1, label: '목표 유량', unit: 'L/min', value: 7 },
    { id: 'b', type: 'sensor', label: '현재 유량', unit: 'L/min', value: 4 },
    { id: 'c', type: 'sensor', label: '배출 유량', unit: 'L/min', value: 3 },
  ] }, 320);
  const pair = page.locator('[data-pattern=compare]');
  await pair.getByRole('button', { name: '목표 유량 올리기' }).click();
  await expect(pair.locator('strong')).toHaveText('8 L/min');
  await expect(pair).toContainText('현재 유량4 L/min');
  await expect(pair).not.toContainText('배출');
  await expect(page.locator('[data-pattern=metrics]')).toContainText('배출 유량3 L/min');
});

async function expectReadable(readout) {
  await expect(readout).toBeVisible();
  const overflow = await readout.evaluate(el => ({
    text: el.textContent,
    horizontal: el.scrollWidth - el.clientWidth,
    // Font ink can extend beyond the line box when overflow is visible.
    vertical: getComputedStyle(el).overflowY === 'visible' ? 0 : el.scrollHeight - el.clientHeight,
  }));
  expect(Math.max(overflow.horizontal, overflow.vertical), JSON.stringify(overflow)).toBeLessThanOrEqual(1);
  return readout.boundingBox();
}

function expectSeparate(boxes) {
  for (const [i, a] of boxes.entries()) {
    for (const b of boxes.slice(i + 1)) {
      const horizontal = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
      const vertical = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
      expect(Math.min(horizontal, vertical), JSON.stringify({ a, b })).toBeLessThanOrEqual(0);
    }
  }
}

test('independent levels stay readable, reachable and focused as their host narrows', async ({ page }) => {
  const range = (role, label, value) => ({ id: role, type: 'range', role, label, unit: '%', value });
  await open(page, { device: '복합 장치', capabilities: [
    range('volume', '음량', 30), range('brightness', '조명', 64),
  ] }, 1280);
  const panel = page.locator('.product-system');
  const volume = panel.getByRole('slider', { name: '음량', exact: true });
  const light = panel.getByRole('slider', { name: '조명', exact: true });
  await expect(panel.getByRole('slider')).toHaveCount(2);
  await expect(page.getByRole('button', { name: '재생' })).toHaveCount(0);
  await volume.press('ArrowUp');
  await expect(volume).toBeFocused();
  await expect(volume).toHaveValue('31');
  await expect(light).toHaveValue('64');

  for (const width of [1280, 390, 320]) {
    await page.setViewportSize({ width, height: 760 });
    await panel.evaluate((el, size) => { el.style.width = size; }, width === 1280 ? '340px' : '');
    await expect(volume).toBeFocused();
    const targets = [];
    for (const slider of [volume, light]) {
      await expect(slider).toHaveAttribute('aria-orientation', 'vertical');
      targets.push(await expectTarget(slider));
    }
    const [left, right] = targets.sort((a, b) => a.x - b.x);
    expect(Math.max(left.y, right.y)).toBeLessThan(Math.min(left.y + left.height, right.y + right.height));
    for (const text of ['음량', '31%', '조명', '64%']) {
      const readout = panel.getByText(text, { exact: true });
      await expect(readout).toBeInViewport({ ratio: 1 });
      targets.push(await expectReadable(readout));
    }
    expectSeparate(targets);
    expect(await panel.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  }

  const first = panel.getByRole('slider').first();
  const second = panel.getByRole('slider').last();
  await first.focus();
  await page.keyboard.press('Tab');
  await expect(second).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(first).toBeFocused();
  await light.press('ArrowDown');
  await expect(light).toBeFocused();
  await expect(light).toHaveValue('63');
  await expect(panel.getByText('63%', { exact: true })).toBeVisible();
  await expect(volume).toHaveValue('31');

  // Double used font sizes, including sizes declared in px. Keep the host at 320px.
  await panel.evaluate(el => {
    const elements = [...el.querySelectorAll('*')];
    const sizes = elements.map(node => parseFloat(getComputedStyle(node).fontSize));
    elements.forEach((node, i) => { node.style.fontSize = 2 * sizes[i] + 'px'; });
  });
  const boxes = [];
  for (const text of ['음량', '31%', '조명', '63%']) {
    boxes.push(await expectReadable(panel.getByText(text, { exact: true })));
  }
  expectSeparate([...boxes, await volume.boundingBox(), await light.boundingBox()]);
  expect(await panel.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await volume.press('ArrowDown');
  await expect(volume).toHaveValue('30');
  await expect(light).toHaveValue('63');
});

test('generic operation keeps keyboard focus when the valid transition changes', async ({ page }) => {
  await open(page, { deviceName: '장치', deviceType: { id: 61000, name: 'Test' }, endpoints: [
    {endpointId: 3, clusters: [{clusterId: 96, clusterName: 'OperationalState', attributes: { operationalState: 1 },
      commands: ['Pause','Stop','Resume']}]},
  ] });
  const panel = page.locator('[data-pattern=operation]');
  await expect(panel).toContainText('작동 중');
  await expect(page.locator('main h2').locator('..')).not.toContainText('Unassigned');
  await panel.getByRole('button',{name:'일시 정지'}).press('Enter');
  await expect(panel.getByRole('button',{name:'재개'})).toBeFocused();
  await panel.getByRole('button',{name:'정지'}).click();
  await expect(panel.getByRole('button')).toHaveCount(0);
});

test('out-of-range observations remain visible without a misleading clamped thumb', async ({page}) => {
  await open(page,{device:'범위 확인', capabilities:[
    {id:'r',label:'설정',type:'range',min:2,max:8,value:9,unit:'V'},
    {id:'m',type:'enum',label:'모드',value:1,options:[1,2,3,4,5,6,7]},
  ]});
  await expect(page.getByRole('alert')).toContainText('설정 범위');
  await expect(page.locator('strong')).toHaveText('9 V');
  await expect(page.getByRole('slider')).toHaveCount(0);
  await page.getByRole('combobox').selectOption({label:'6'});
  await expect(page.getByRole('combobox').locator('option:checked')).toHaveText('6');
});
