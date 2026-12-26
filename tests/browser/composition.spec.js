import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

async function render(page, spec, width = 390) {
  await page.setViewportSize({ width, height: 760 });
  await page.goto('./?spec=' + encodeURIComponent(JSON.stringify(spec)));
  const panel = page.locator('.product-system');
  await expect(panel.getByRole('heading', { name: spec.device, exact: true })).toBeInViewport();
  return panel;
}

const button = (root, name) => root.getByRole('button', { name, exact: true });
const group = (root, name) => root.getByRole('group', { name, exact: true });
const slider = (root, name) => root.getByRole('slider', { name, exact: true });

const strength = {
  id: 'strength', label: '분사 세기', type: 'range', min: 1, max: 6, step: 1, value: 3, unit: '단계',
};
const light = {
  id: 'lamp', label: '밝기', role: 'brightness', type: 'range', min: 0, max: 100, step: 1, value: 67, unit: '%',
};
const volume = { ...light, id: 'sound', label: '음량', role: 'volume', value: 24 };
const timer = { id: 'delay', type: 'range', label: '꺼짐 예약', min: 0, max: 30, step: 5, unit: '분', value: 10 };

async function expectStages(root, values) {
  await expect(root.getByRole('button')).toHaveCount(values.length);
  for (const value of values) {
    await expect(button(root, value + '단계')).toBeVisible();
  }
  // Read all controls in a single frame after the host's fonts have loaded.
  await root.evaluate(() => document.fonts.ready.then(() => true));
  const targets = await root.getByRole('button').evaluateAll(nodes =>
    nodes.map(node => node.getBoundingClientRect().toJSON()));
  for (const [index, rect] of targets.entries()) {
    expect(Math.min(rect.width, rect.height)).toBeGreaterThanOrEqual(44);
    for (const other of targets.slice(0, index)) {
      expect(rect.x + rect.width <= other.x || other.x + other.width <= rect.x ||
        rect.y + rect.height <= other.y || other.y + other.height <= rect.y, JSON.stringify(targets)).toBe(true);
    }
  }
}

test('six fan stages share their mode and leave lighting independent at 320px', async ({ page }) => {
  const fan = JSON.parse(readFileSync('examples/home/ceiling-fan.json', 'utf8'));
  const panel = await render(page, fan, 320);
  const speed = group(panel, '바람 세기');
  const mode = group(panel, '바람 모드');
  const brightness = slider(panel, '조명 밝기');
  const task = panel.locator('[data-pattern]').filter({ has: group(page, '바람 세기') });
  await expect(task).toHaveCount(1);
  await expect(task).toContainText('바람 모드');
  await expect(task).not.toContainText('조명 밝기');
  await expect(panel.getByRole('slider')).toHaveCount(1);
  await expectStages(speed, [1, 2, 3, 4, 5, 6]);
  await expect(button(speed, '3단계')).toHaveAttribute('aria-pressed', 'true');
  const fifth = button(speed, '5단계');
  await fifth.press('Space');
  await expect(fifth).toBeFocused();
  await expect(fifth).toHaveAttribute('aria-pressed', 'true');
  await expect(speed.getByRole('button', { pressed: true })).toHaveCount(1);
  await expect(button(mode, '일반')).toHaveAttribute('aria-pressed', 'true');
  await button(mode, '수면').click();
  await expect(button(mode, '수면')).toHaveAttribute('aria-pressed', 'true');
  await expect(fifth).toHaveAttribute('aria-pressed', 'true');
  await expect(brightness).toHaveValue('64');
  await brightness.press('ArrowUp');
  await expect(brightness).toHaveValue('65');
  await expect(fifth).toHaveAttribute('aria-pressed', 'true');
  await panel.getByRole('switch', { name: '전원' }).click();
  await expect(speed.getByRole('button', { disabled: true })).toHaveCount(6);
  await expect(brightness).toBeDisabled();
});

for (const values of [[2, 4], [1, 3, 5], [0, 1, 2, 3], [2, 3, 4, 5, 6]]) {
  test(`${values.length} choices expose exactly the permitted values in a narrow panel`, async ({ page }) => {
    const [min, next] = values;
    const max = values.at(-1);
    const panel = await render(page, { device: '분사기', capabilities: [
      { ...strength, min, max, step: next - min, value: min },
    ] }, 320);
    const stages = group(panel, strength.label);
    await expectStages(stages, values);
    await expect(panel.getByRole('slider')).toHaveCount(0);
    await expect(button(stages, min + '단계')).toHaveAttribute('aria-pressed', 'true');
    await button(stages, max + '단계').click();
    await expect(button(stages, max + '단계')).toHaveAttribute('aria-pressed', 'true');
    await expect(button(stages, min + '단계')).toHaveAttribute('aria-pressed', 'false');
    await expect(stages.locator('strong')).toHaveText(max + '단계');
  });
}

test('seven stages and coarse continuous levels retain exact slider steps', async ({ page }) => {
  const panel = await render(page, { device: '복합 조절기', capabilities: [
    { ...strength, max: 7 }, { ...light, step: 20, value: 60 },
  ] });
  const speed = slider(panel, strength.label);
  const brightness = slider(panel, light.label);
  await expect(panel.getByRole('slider')).toHaveCount(2);
  await speed.press('End');
  await expect(speed).toHaveValue('7');
  await brightness.press('ArrowUp');
  await expect(brightness).toHaveValue('80');
  await expect(speed).toHaveValue('7');
});

test('a timer follows both independent levels and writes only its own value', async ({ page }) => {
  const panel = await render(page, { device: '빛과 소리', capabilities: [timer, volume, light] });
  const picker = panel.getByRole('combobox', { name: timer.label });
  const levels = panel.getByRole('slider');
  await expect(levels).toHaveCount(2);
  await expect(picker).toBeInViewport({ ratio: 1 });
  const selection = await picker.boundingBox();
  for (const level of await levels.all()) {
    await expect(level).toBeInViewport({ ratio: 1 });
    const box = await level.boundingBox();
    expect(box.y + box.height).toBeLessThanOrEqual(selection.y);
  }
  await button(panel, timer.label + ' 올리기').click();
  await expect(picker).toHaveValue('15');
  await expect(slider(panel, light.label)).toHaveValue('67');
  await expect(slider(panel, volume.label)).toHaveValue('24');
  await slider(panel, light.label).press('ArrowDown');
  await expect(slider(panel, light.label)).toHaveValue('66');
  await expect(picker).toHaveValue('15');
  await expect(slider(panel, volume.label)).toHaveValue('24');
});

test('revoking one level leaves its reading visible and the other level writable', async ({ page }) => {
  const panel = await render(page, { device: '관측 장치', capabilities: [
    { ...volume, readOnly: true }, light,
  ] }, 320);
  await expect(panel.getByRole('slider')).toHaveCount(1);
  await expect(panel.getByText(volume.label, { exact: true })).toBeVisible();
  await expect(panel.getByText('24%', { exact: true })).toBeVisible();
  const brightness = slider(panel, light.label);
  await brightness.press('ArrowUp');
  await expect(brightness).toHaveValue('68');
  await expect(panel.getByText('24%', { exact: true })).toBeVisible();
  await expect(panel.getByRole('button')).toHaveCount(0);
});

test('a running process owns its countdown while a writable delay stays independent', async ({ page }) => {
  const panel = await render(page, { device: '건조 장치', capabilities: [
    timer,
    { id: 'end', type: 'action', label: '정지', command: { operation: 'simulate', action: 'stop' } },
    { id: 'time', type: 'sensor', label: '남은 시간', unit: '분', value: 18 },
    { id: 'state', type: 'sensor', role: 'operationState', label: '동작 상태', value: '작동 중' },
    { id: 'start', type: 'action', label: '시작', command: { operation: 'simulate', action: 'start' } },
  ] });
  const process = panel.locator('[data-pattern=operation]');
  const picker = panel.getByRole('combobox', { name: timer.label });
  await expect(process.getByText('작동 중', { exact: true })).toBeInViewport();
  await expect(process.getByText('18분', { exact: true })).toBeInViewport();
  await expect(button(process, '정지')).toBeInViewport({ ratio: 1 });
  await expect(process).not.toContainText(timer.label);
  await expect(panel.getByRole('progressbar')).toHaveCount(0);
  await button(panel, timer.label + ' 올리기').click();
  await expect(picker).toHaveValue('15');
  await expect(process.getByText('18분', { exact: true })).toBeVisible();
  await button(process, '정지').click();
  await expect(panel).toContainText('이전 기록 · 남은 시간');
  await button(process, '시작').click();
  await expect(panel).toContainText('이전 기록 · 남은 시간');
  await expect(picker).toHaveValue('15');
});

test('two operations with no time reference leave the reading independent', async ({ page }) => {
  const state = { type: 'sensor', role: 'operationState', value: '작동 중' };
  const panel = await render(page, { device: '복합 운전', capabilities: [
    { ...state, id: 'a', label: '세척 상태' },
    { id: 't', type: 'sensor', label: '남은 시간', value: 18, unit: '분' },
    { ...state, id: 'b', label: '건조 상태' },
  ] });
  await expect(panel.getByText('세척 상태', { exact: true })).toBeVisible();
  await expect(panel.getByText('건조 상태', { exact: true })).toBeVisible();
  await expect(panel.getByText('18분', { exact: true })).toBeVisible();
  await expect(panel.locator('[data-pattern=operation]').getByText('남은 시간')).toHaveCount(0);
  await expect(panel.locator('[data-pattern=metrics]')).toContainText('남은 시간');
  await expect(panel.getByRole('button')).toHaveCount(0);
});

test('a powered-down subsystem does not block its independent neighbour', async ({page}) => {
  const panel = await render(page, {device:'복합 제어',capabilities:[
    {id:'a',label:'구동 전원',role:'power',type:'switch',value:false},
    {...strength,requiresPower:true},
    {id:'b',label:'동작 감지',type:'sensor',value:true,requiresPower:false},
    {id:'c',label:'안내등',type:'switch',value:false,requiresPower:false},
  ]},320);
  const local = group(panel,strength.label);
  await expect(local).toContainText('먼저 전원을 켜 주세요.');
  await expect(local.getByRole('button',{disabled:true})).toHaveCount(6);
  await expect(panel.getByText('감지됨',{exact:true})).toBeVisible();
  const light = panel.getByRole('switch',{name:'안내등'});
  await light.click();
  await expect(light).toBeChecked();
  await expect(panel.getByRole('switch',{name:'구동 전원'})).not.toBeChecked();
});

test('direct entry for fine ranges rejects unsupported steps and respects cancel and permission', async ({page}) => {
  const panel = await render(page, {device:'세부 조절',capabilities:[
    {id:'x',label:'크기',type:'range',min:0,max:1000,step:5,value:80,unit:'mm'},
    {id:'y',label:'깊이',type:'range',min:0,max:1000,step:1,value:25,readOnly:true},
  ]},320);
  const trigger = button(panel,'크기 직접 입력');
  const entry = panel.getByRole('spinbutton',{name:'크기 값'});
  const range = slider(panel,'크기');
  await expect(button(panel,'깊이 직접 입력')).toHaveCount(0);
  await trigger.click();
  await entry.fill('82');
  await button(panel,'적용').click();
  await expect(range).toHaveValue('80');
  await expect(entry).toBeVisible();
  await button(panel,'취소').click();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await entry.fill('315');
  await entry.press('Enter');
  await expect(range).toHaveValue('315');
  await expect(trigger).toHaveAccessibleDescription('315 mm');
});
