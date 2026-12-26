import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compileDeviceSpec } from '../src/product/assembly/compileDeviceSpec.js';

const load = path => JSON.parse(readFileSync('examples/' + path + '.json', 'utf8'));
const home = name => load('home/' + name);
const compile = raw => compileDeviceSpec(raw);
const examples = ['home/air-purifier', 'home/smart-plug', 'home/robot-vacuum', 'home/humidifier', 'home/ceiling-fan',
  'home/floor-heating', ...['2','4','5','speaker','refrigerator','washer'].map(n => 'matter/matter-' + n)];

test('every task belongs to its source zone and has one visual owner across the twelve regressions', () => {
  for (const path of examples) {
    const { groups, screen, mapping } = compile(load(path));
    assert.deepEqual(mapping.screen, screen);
    for (const [i, zone] of screen.zones.entries()) {
      assert.equal(zone.id, groups[i].id);
      const ids = zone.tasks.flatMap(t => t.ids);
      if (zone.powerId) ids.push(zone.powerId);
      assert.deepEqual(ids.sort(), groups[i].capabilities.map(c => c.id).sort(), path);
    }
  }
});

test('a timer, service reading or indicator cannot displace a live signal', () => {
  for (const [name, key] of [['smart-plug','w'],['air-purifier','dust'],['humidifier','target'],['robot-vacuum','state']]) {
    const raw = home(name);
    const lead = spec => compile(spec).screen.zones[0].tasks[0];
    assert.equal(lead(raw).primaryId, key);
    const changed = raw.capabilities.map((c,i) => ({...c, id:'opaque-'+i}));
    const other = {device: 'unknown', capabilities: changed.toReversed()};
    assert.equal(lead(other).primaryId, changed[raw.capabilities.findIndex(c=>c.id===key)].id);
  }
});

test('compact comparisons depend on the entire screen and never group across endpoints', () => {
  const rows = home('floor-heating').capabilities.slice(0,2);
  for (const count of [1,2,4]) {
    const capabilities = Array.from({length:count}, (_,i)=>rows.map(c=>({
      ...c, groupId:'room'+i, groupLabel:'공간 '+i, id:i+'-'+c.id,
    }))).flat();
    const { screen } = compile({capabilities});
    assert.equal(screen.zones.every(z => z.compact), count > 1);
    assert.ok(screen.zones.every((z, i)=>z.tasks[0].observationId === i+'-'+rows[1].id));
  }
});

test('removing permission preserves observation but never recreates the control', () => {
  const raw = home('humidifier');
  raw.capabilities[1].readOnly = true;
  const result = compile(raw);
  assert.equal(result.mapping.controls.find(c=>c.id==='target').permission,'read-only');
  assert.ok(result.screen.zones[0].tasks.some(t=>t.ids.includes('target')));
});

test('visual candidates preserve role-based independent controls when labels, IDs and input order change', () => {
  const channels = ['brightness','volume'].map(role => ({
    id:role, role, label:role, type:'range', min:0, max:100, step:1, value:45,
  }));
  const get = capabilities => compile({device:'unknown',capabilities}).screen.zones[0];
  const zone = get(channels);
  assert.equal(zone.paired,true);
  assert.equal(zone.candidates.filter(c=>!c.rejected).length,1);
  assert.ok(zone.candidates.some(c=>!c.paired && c.rejected && c.penalties.repetition > 0));
  assert.equal(get(channels.toReversed().map((c,i)=>({...c,id:'x'+i,label:'input '+i}))).paired,true);
  assert.equal(get([{...channels[0],readOnly:true},channels[1]]).paired,false);
  assert.equal(get([...channels,{id:'s',role:'playback',type:'sensor',value:'정지'}]).paired,false);
});

test('only repeated readouts align, with independent ownership and stable columns', () => {
  const data = ['z','a'].flatMap((groupId,i) => [
    {id:groupId+'x',groupId,label:'측정량',type:'sensor',value:i},
    {id:groupId+'y',groupId,label:i?'잔량':'경과 시간',type:'sensor',unit:'분',value:10},
  ]);
  const plan = capabilities => compile({capabilities}).screen.zones;
  for (const zone of plan(data.toReversed())) assert.deepEqual(zone.columns,[zone.id+'x',zone.id+'y']);
  const other = plan([{...data[0],type:'range',min:0,max:4},...data.slice(1)]);
  assert.ok(other.every(zone=>!zone.columns));
});

test('fractional and uneven ranges are never rounded to enumerated stages', () => {
  const control = fields => compile({capabilities:[{
    id:'x',label:'값',type:'range',min:0,max:8,value:0,unit:'mL', ...fields,
  }]}).screen.zones[0].tasks[0].purposes[0].control;
  assert.equal(control({step:2}),'stages');
  assert.equal(control({step:3}),'precision');
  assert.equal(control({step:0.5}),'precision');
  assert.equal(control({step:0.1}),'range');
});
