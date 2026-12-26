import { test, expect } from '@playwright/test';

async function render(page,capabilities,width=390) {
  await page.setViewportSize({width,height:760});
  await page.goto('./?spec='+encodeURIComponent(JSON.stringify({device:'조절기',capabilities})));
  const panel = page.locator('.product-system');
  await expect(panel.getByRole('heading',{name:'조절기'})).toBeVisible();
  await page.evaluate(()=>document.fonts.ready);
  return panel;
}

test('fractional setpoints retain emphasis and stable button positions across widths',async({page})=>{
  const panel = await render(page,[
    {id:'q',role:'temperature',type:'sensor',unit:'°C',label:'공간 온도',value:21.3},
    {id:'v',role:'temperatureTarget',type:'range',unit:'°C',label:'목표',min:5,max:30,step:0.5,value:19.5,observationId:'q'},
    {id:'b',role:'humidity',type:'sensor',unit:'%',label:'습도',value:40},
  ]);
  const plus = panel.getByRole('button',{name:'목표 올리기'});
  const value = panel.getByRole('group',{name:'목표'}).locator('strong');
  await expect(panel.getByText('습도')).toBeVisible();
  for (const width of [390,374,360,343,320,430]) {
    await page.setViewportSize({width,height:760});
    const start = await plus.boundingBox();
    expect(start.width).toBeGreaterThanOrEqual(44);
    expect(await value.evaluate(el=>parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(width>=390 ? 36 : 32);
    await plus.press('Enter');
    await expect(value).toContainText('20°C');
    const end = await plus.boundingBox();
    expect(Math.abs(start.x-end.x)+Math.abs(start.y-end.y)).toBeLessThanOrEqual(1);
    expect(await panel.evaluate(el=>el.scrollWidth-el.clientWidth)).toBe(0);
    await panel.getByRole('button',{name:'목표 내리기'}).click();
    await expect(value).toContainText('19.5°C');
  }
});

test('the card, unboxed options and switch track share the screen edges',async({page})=>{
  const panel = await render(page,[
    {id:'light',type:'range',role:'brightness',label:'출력',value:35,min:0,max:100,step:1,unit:'%'},
    {id:'mode',type:'enum',label:'분위기',value:'차분함',options:['차분함','활기참']},
    {id:'sound',type:'switch',role:'auxiliary',label:'알림음',value:false},
  ]);
  const card = panel.getByRole('group',{name:'출력',exact:true});
  const option = panel.getByRole('button',{name:'차분함'});
  const toggle = panel.getByRole('switch',{name:'알림음'});
  for(const width of [390,360,320]) {
    await page.setViewportSize({width,height:760});
    const host = await panel.boundingBox();
    const inset = host.width>=375 ? 24 : host.width>=344 ? 20 : 16;
    const left = host.x + inset;
    const right = host.x + host.width - inset;
    const edge = await card.boundingBox();
    expect(Math.abs(edge.x-left)).toBeLessThanOrEqual(1);
    expect(Math.abs(edge.x+edge.width-right)).toBeLessThanOrEqual(1);
    for(const target of [option,toggle]) {
      expect(Math.abs((await target.boundingBox()).x-left)).toBeLessThanOrEqual(1);
    }
    const track = await toggle.locator(':scope > :last-child').boundingBox();
    expect(Math.abs(track.x+track.width-right)).toBeLessThanOrEqual(1);
  }
  await expect(toggle).toHaveText('알림음');
  await toggle.press('Space');
  await expect(toggle).toBeChecked();
  await expect(toggle).toBeFocused();
});

test('a circuit retains its editor and power target when other zones are present',async({page})=>{
  const caps = ['a','b','c'].flatMap((groupId,i)=>[
    {type:'switch',id:'p'+i,role:'power',label:'전원',value:i!==0},
    {type:'range',id:'b'+i,role:'brightness',label:'출력',value:50+i,min:0,max:100,step:1,unit:'%'},
    {type:'range',id:'c'+i,role:'colorTemperature',label:'백색',value:4000,min:2500,max:6000,step:100,unit:'K'},
  ].map(cap=>({...cap,groupId,groupLabel:'구역'+(i+1)})));
  const panel = await render(page,caps);
  const switches = panel.getByRole('switch');
  await expect(switches.first()).toHaveAccessibleName('구역2 전원');
  const group = panel.getByRole('group',{name:'구역2',exact:true});
  const details = group.getByRole('button',{name:/색 조절/});
  await details.press('Enter');
  await expect(details).toBeFocused();
  const slider = group.getByRole('slider',{name:'구역2 백색'});
  await expect(slider).toBeVisible();
  await switches.first().press('Enter');
  await expect(switches.first()).toHaveAccessibleName('구역2 전원');
  await expect(switches.first()).toBeFocused();
  await expect(slider).toBeDisabled();
  await expect(details).toHaveAttribute('aria-expanded','true');
  await expect(panel.getByRole('switch',{name:'구역3 전원'})).toBeChecked();
});
