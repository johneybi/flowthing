import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

async function render(page, input, width=390) {
  const spec = typeof input === 'string' ? JSON.parse(readFileSync('examples/' + input + '.json', 'utf8')) : input;
  await page.setViewportSize({width, height:844});
  await page.goto('./?spec=' + encodeURIComponent(JSON.stringify(spec)));
  const panel = page.locator('.product-system');
  await expect(panel.getByRole('heading', {name:spec.deviceName ?? spec.device, exact:true})).toBeVisible();
  return panel;
}
const button = (panel, name) => panel.getByRole('button', {name, exact:true});
const power = panel => panel.getByRole('switch', {name:'전원', exact:true});
const rect = locator => locator.boundingBox();

test('correction keeps the selected input anchored and does not duplicate the start warning', async ({page}) => {
  const panel = await render(page,'matter/matter-washer');
  const temp = button(panel,'40°C');
  const before = await rect(temp);
  expect(before.y).toBeLessThan((await rect(button(panel,'시작'))).y);
  await temp.click();
  await expect(button(panel,'시작')).toBeEnabled();
  expect(Math.abs((await rect(temp)).y-before.y)).toBeLessThanOrEqual(8);
  await button(panel,'시작').click();
  await expect(button(panel,'일시 정지')).toBeEnabled();
  await power(panel).click();
  await expect(panel).not.toContainText('세탁 중');
  await expect(panel).not.toContainText('세탁을 정지한 후');
  await expect(panel.getByText('먼저 전원을 켜 주세요.')).toHaveCount(1);
});

test('power changes govern the presentation of readings and operation', async ({page}) => {
  for(const [file,staleText] of [['matter/matter-4','현재 풍량'],['matter/matter-speaker','재생 중'],['home/smart-plug','현재 전력']]){
    const panel = await render(page,file);
    await expect(panel).toContainText(staleText);
    await power(panel).click();
    await expect(panel).not.toContainText(staleText);
    await expect(panel.getByText('먼저 전원을 켜 주세요.')).toHaveCount(1);
    if (file.endsWith('-4')) await expect(button(panel,'냉방 목표 내리기')).toBeDisabled();
    if (file.endsWith('plug')) {
      await expect(panel).toContainText('마지막 측정 · 전력');
      await expect(panel).toContainText('42 W');
    }
    await power(panel).click();
    await expect(panel).not.toContainText(staleText);
  }
});

test('on mobile both rooms have full controls and unambiguous names above the fold', async ({page}) => {
  const panel = await render(page,'home/floor-heating',320);
  for (const room of ['거실','안방']) {
    for (const action of ['올리기','내리기']) {
      const el = button(panel,room+' 희망 온도 '+action);
      await expect(el).toBeInViewport({ratio:1});
      const {width,height} = await rect(el);
      expect(Math.min(width,height)).toBeGreaterThanOrEqual(44);
    }
  }
  expect(await panel.evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
});

test('status influences visible priority and duplicate explanations stay local to a zone', async ({page})=>{
  const purifier = await render(page,'home/air-purifier');
  expect((await rect(purifier.getByText('초미세먼지'))).y).toBeLessThan((await rect(button(purifier,'자동'))).y);
  const vacuum = await render(page,'home/robot-vacuum');
  const suction = await rect(button(vacuum,'표준'));
  expect((await rect(button(vacuum,'일시 정지'))).y).toBeLessThan(suction.y);
  expect((await rect(vacuum.getByText('청소 면적'))).y).toBeLessThan(suction.y);
  expect((await rect(vacuum.getByText('배터리'))).y).toBeGreaterThan(suction.y);
  await expect(vacuum.getByText('82%', {exact:true})).toBeInViewport();
  for(const file of ['home/humidifier','home/ceiling-fan','matter/matter-2']){
    const panel = await render(page,file);
    await power(panel).click();
    await expect(panel.getByText('먼저 전원을 켜 주세요.')).toHaveCount(1);
  }
});

test('large text and long labels do not force a horizontal scroll or lose the selection', async ({page})=>{
  const panel=await render(page,{device:'공동 현관과 연결된 복도 및 다용도실 조명',capabilities:[
    {type:'range',role:'brightness',label:'밝기 조절 (복도 · 다용도실)',unit:'%',min:0,max:100,value:33,id:'b'},
    {type:'enum',label:'전원을 켜면 사용할 조명 모드',options:['밤 동안 은은하게 켜 두기','외출 중 자동으로 끄기'],id:'p',value:'외출 중 자동으로 끄기'},
  ]},320);
  await panel.evaluate(el=>{el.style.zoom='1.5';});
  await expect(panel.getByRole('combobox')).toHaveValue('1');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('parallel comparison rows share a baseline even with a switch in only one group', async ({page})=>{
  const panel = await render(page,'matter/matter-refrigerator',1280);
  const a = await rect(panel.getByText('현재 3°C'));
  const b = await rect(panel.getByText('현재 -18°C'));
  expect(Math.abs(a.y-b.y)).toBeLessThan(2);
});

test('ending and restarting a cycle retires its countdown and keeps unrelated settings', async ({page})=>{
  const panel = await render(page, {device:'운전', capabilities:[
    {id:'a', label:'운전',type:'sensor',role:'operationState',value:'작동 중'},
    {id:'b', label:'남은 시간',type:'sensor',unit:'분',value:25},
    {id:'c', label:'예약',type:'range',unit:'분',value:15,min:0,max:60,step:5},
    {id:'d', label:'모드',type:'enum',options:['자동','절약'],value:'자동'},
    {id:'e', label:'정지',type:'action',command:{operation:'simulate',action:'stop'}},
    {id:'f', label:'시작',type:'action',command:{operation:'simulate',action:'start'}},
  ]});
  await button(panel,'정지').click();
  await expect(panel).toContainText('이전 기록 · 남은 시간');
  expect((await rect(button(panel,'절약'))).y).toBeLessThan((await rect(button(panel,'시작'))).y);
  await button(panel,'시작').click();
  await expect(panel).toContainText('이전 기록 · 남은 시간');
  const timer = panel.locator('summary').filter({hasText:'예약'});
  await expect(timer).toContainText('15분');
  await timer.press('Enter');
  await expect(panel.getByRole('slider',{name:'예약'})).toHaveValue('15');
});
