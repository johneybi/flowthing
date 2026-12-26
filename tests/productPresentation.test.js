import test from 'node:test';
import assert from 'node:assert/strict';
import { compileDeviceSpec } from '../src/product/assembly/compileDeviceSpec.js';
import { colorLevels, lightPresentation } from '../src/product/assembly/lightPresentation.js';
import { describePresentation } from '../src/product/assembly/productPresentation.js';
import { derivePanelState } from '../src/product/assembly/derivePanelState.js';
import { tintFromHue } from '../src/design-system/product/utils/light.js';
import { stepRange } from '../src/design-system/product/components/molecules/Linear/AdaptiveLightSlider/stepRange.js';

const compile = capabilities => compileDeviceSpec({device:'A', capabilities});
const range = (id,role,unit,value=30) => ({type:'range',id,label:role,role,unit,value,min:0,max:100,step:1});
const read = (id,role,unit,value) => ({type:'sensor',id,label:role,role,unit,value});
const accessory = { type:'switch', label:'보조등', id:'z', role:'auxiliary', value:false };

test('presentation preserves a dial and reports its binding across reorder and rename', () => {
  for (const [role, unit] of [['humidity','%'], ['temperature','°C']]) {
    const target = {...range('t',role+'Target',unit), observationId:'m'};
    const measure = read('m', role, unit, 25);
    for (const caps of [[target,measure], [accessory, {...measure,id:'a'}, {...target,id:'b',observationId:'a'}]]) {
      const compiled = compile(caps);
      const [task] = compiled.mapping.presentation[0].tasks;
      assert.equal(task.component,'TemperatureControl');
      assert.equal(task.focus,caps.find(c=>c.type==='range').id);
      const empty = derivePanelState({...compiled,values:{}});
      assert.notEqual(describePresentation(empty)[0].tasks[0].component,'TemperatureControl');
    }
  }
});

test('only siblings of one light merge and all their controls remain traceable', () => {
  const level = range('alpha','brightness','%');
  const white = {...range('beta','colorTemperature','K',3900),min:2100,max:6000,step:100};
  const cards = compile([accessory,white,level]).mapping.presentation;
  assert.equal(cards[0].tasks[0].component, 'AdaptiveLightSlider');
  assert.deepEqual(cards[0].tasks[0].colors, [{id:'beta',component:'ColorTemperatureSlider'}]);
  const zones = compile([level,white].flatMap(c=>['xa','xb'].map(groupId=>({...c,groupId,id:groupId+c.id}))));
  for (const z of zones.mapping.presentation) {
    assert.deepEqual(z.tasks[0].ids,[z.zone+'alpha']);
    assert.equal(z.tasks[0].component,'Range');
    assert.equal(z.tasks[0].colors[0].id,z.zone+'beta');
  }
  const tasks = [{pattern:'level',primary:level,items:[{...level,subject:'A'}]},
    {pattern:'settings',primary:white,items:[{...white,subject:'B'}]}];
  assert.equal(lightPresentation(tasks),tasks);
});

test('color previews, discrete steps and unsupported levels are distinct', () => {
  assert.deepEqual([0,120,240].map(h=>tintFromHue(h,100)),
    ['rgb(255, 0, 0)','rgb(0, 255, 0)','rgb(0, 0, 255)']);
  assert.equal(tintFromHue(137,0),'rgb(255, 255, 255)');
  const cap = {source:{conversion:'mired'},rawMin:249,rawMax:251};
  const levels = colorLevels(cap);
  assert.deepEqual(levels,[3984,4000,4016]);
  const steps = stepRange(3984,4016,1,levels);
  assert.equal(steps.keyValue('ArrowLeft',4000),3984);
  assert.equal(steps.keyValue('ArrowRight',4000),4016);
  assert.equal(colorLevels({...cap,rawMin:0}),undefined);
  assert.equal(colorLevels({source:{conversion:'hue254'}}).length,255);
});

test('adding a second quantity preserves the first comparable column without merging zones', () => {
  const meters = ['n','s'].flatMap(groupId => [
    read('aux','other','',0), read('main','pressure','hPa',1011),
  ].map((c,i) => ({...c,label:i ? 'Pressure' : 'Extra',id:groupId+c.id,groupId})));
  for (const z of compile(meters).screen.zones) assert.equal(z.columns[0],z.id+'main');
  for (const extend of [false,true]) {
    const caps = ['w','k'].flatMap(groupId=>[
      ...(extend ? [read('h','humidity','%',35)] : []), read('t','temperature','°C',0),
    ].map(c=>({...c,id:groupId+c.id,groupId})));
    for (const z of compile(caps).screen.zones) {
      assert.equal(z.columns[0],z.id+'t');
      assert.equal(z.columns.length,extend?2:1);
    }
  }
});
