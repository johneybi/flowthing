import test from 'node:test';
import assert from 'node:assert/strict';
import { compileDeviceSpec } from '../src/product/assembly/compileDeviceSpec.js';
import { derivePanelState } from '../src/product/assembly/derivePanelState.js';

const info = (id, role, fields) => ({ id, role, type:'sensor', value:0, ...fields });
const level = (id, role, fields) => ({ id, role, type:'range', min:0, max:100, value:25, ...fields });
const mode = (id, fields) => ({ id, role:'mode', type:'enum', options:['A','B'], value:'A', ...fields });
const extras = [
  info('b', 'battery'), info('f', 'filterLife'), info('h', 'energyUsage'),
  ...Array.from({length:12}, (_,i) => level('e'+i, 'timer', {unit:'min'})),
];
const plan = capabilities => compileDeviceSpec({ capabilities }).screen.zones[0];
const owner = (zone, id) => zone.tasks.find(t => t.ids.includes(id));

test('the projected and bound event keep their elapsed time ahead of support, including saved v3', () => {
  const capabilities = [
    info('s', 'occupancy', {value:false}), info('t', 'elapsedTime'),
    info('b', 'battery'), info('m', 'humidity'), info('h','history'),
  ];
  for (const order of [capabilities, capabilities.toReversed()]) {
    const compiled = compileDeviceSpec({ capabilities:order });
    const { blueprint, spec } = compiled;
    const [group] = blueprint.groups;
    assert.match(blueprint.schemaVersion, /\.v3$/);
    assert.deepEqual(group.tasks[0].ids, ['s','t']);
    assert.equal(group.tasks[0].primaryId, 's');
    assert.deepEqual(owner(compiled.screen.zones[0],'b').support, true);
    // Simulate a v3 plan which put the battery ahead of every live signal.
    group.tasks = [{pattern:'metrics', priority:'primary', ids:['b','m','h','t','s'], primaryId:'b'}];
    const saved = structuredClone(blueprint);
    const replay = compileDeviceSpec(spec, blueprint);
    assert.deepEqual(blueprint, saved);
    const panel = derivePanelState({ ...replay, values:replay.initial });
    const tasks = panel.sections[0].tasks;
    assert.deepEqual(tasks.flatMap(t => t.ids).sort(), ['b','h','m','s','t']);
    assert.deepEqual(tasks[0].ids, ['s','t']);
    assert.deepEqual(tasks[0].primaryIds, ['s']);
    assert.deepEqual(tasks[0].contextIds, ['t']);
    assert.equal(tasks[0].primary.value, false);
    assert.equal(tasks[0].items[1].value, 0);
    for (const task of tasks) {
      assert.equal(typeof task.compact, 'boolean');
      assert.deepEqual(task.items.map(c => c.id), task.ids);
      assert.deepEqual(task.purposes.map(p => p.id), task.ids);
      assert.deepEqual([...task.primaryIds, ...task.contextIds].sort(), [...task.ids].sort());
    }
  }
});

test('a confirmed alarm keeps a unique measurement, with no arbitrary choice between candidates', () => {
  const alarm = info('a','alarm',{ value:true, subject:'line', quantity:'pressure' });
  const current = info('r','pressure',{ subject:'line' });
  const other = info('x','pressure',{ subject:'other' });
  const expanded = [other, info('d','door'), ...extras, alarm, current];
  const [lead] = plan(expanded).tasks;
  assert.equal(lead.reason, 'attention');
  assert.deepEqual(lead.ids, ['a','r']);
  assert.deepEqual(lead.contextIds, ['r']);
  const tied = plan([...expanded, { ...current, id:'p' }]);
  assert.deepEqual(tied.tasks[0].ids, ['a']);
  assert.deepEqual(owner(tied, 'p').contextIds, []);
});

test('air quality leads independent measures while peers retain equal emphasis', () => {
  const peers = [info('u','humidity'), info('v','temperature')];
  const dust = info('d','other',{unit:'µg/m³'});
  const result = info('a','airQuality');
  for (const settings of [[], extras]) {
    const [quality] = plan([...settings, ...peers, dust, result]).tasks;
    assert.deepEqual(quality.ids, ['a','d']);
    assert.deepEqual(quality.primaryIds, ['a']);
    assert.deepEqual(quality.contextIds, ['d']);
    const [measurements] = plan([...settings, ...peers.toReversed()]).tasks;
    assert.deepEqual(measurements.primaryIds, measurements.ids);
    assert.deepEqual(measurements.primaryIds.toSorted(), ['u','v']);
    assert.deepEqual(measurements.contextIds, []);
  }
});

test('multiple events, conflicting subjects and duplicate durations never claim an elapsed value', () => {
  const state = info('s','booleanState');
  const time = info('t','elapsedTime',{unit:'s'});
  for (const extra of [info('x','occupancy'), {...time,id:'x'}, info('x','operationState')]) {
    const group = plan([state,time,extra]);
    assert.ok(!owner(group,'s').contextIds.includes('t'));
  }
  assert.deepEqual(plan([state,{...time,subject:'elsewhere'}]).tasks[0].ids, ['s']);
  assert.deepEqual(plan([state,{...time,unit:'%'}]).tasks[0].ids, ['s']);
});

test('independent mode is adjacent to the targets without owning or choosing one', () => {
  const targets = ['north','south'].map(subject => level(subject, 'heatTarget', { subject }));
  const generic = mode('m');
  for (const inputs of [targets, targets.toReversed()]) {
    const group = plan([generic, mode('fmode',{role:'fanMode'}),...inputs,level('w','speed'),...extras]);
    const context = owner(group, 'm');
    assert.equal(context.placement, 'setpoint-context');
    assert.deepEqual(context.ids, ['m']);
    assert.equal(group.tasks[group.tasks.indexOf(context)-1].pattern,'compare');
    assert.ok(targets.every(t => owner(group, t.id).priority === 'primary'));
  }
  const scoped = plan([...targets, mode('m', {subject:'south'})]);
  assert.deepEqual(owner(scoped,'m').ids, ['south','m']);
  const rivals = plan([...targets, mode('m', {subject:'south'}), mode('n', {subject:'south'})]);
  for (const id of ['m','n']) assert.deepEqual(owner(rivals,id).ids, [id]);
});

test('a saved compare cannot make an unverified mode choose between writable targets', () => {
  const inputs = [level('c','coolTarget'),level('h','heatTarget'),info('r','temperature'),mode('m')];
  const { spec, blueprint } = compileDeviceSpec({ capabilities:inputs });
  const [group] = blueprint.groups;
  group.tasks = group.tasks.filter(t => !t.ids.includes('m'));
  group.tasks[0].ids.push('m');
  const [zone] = compileDeviceSpec(spec,blueprint).screen.zones;
  assert.deepEqual(owner(zone,'m').ids,['m']);
  assert.equal(owner(zone,'m').placement,'setpoint-context');
  const paired = plan(inputs.map(c => ({...c,cluster:'Thermostat'})));
  assert.equal(owner(paired,'m').pattern,'compare');
  assert.equal(owner(paired,'m').observationId,'r');
});

test('primary controls and process evidence keep their density as secondary settings accumulate', () => {
  const run = [
    info('s','operationState'), info('r','remainingTime'), info('p','progress'),
    { id:'a', type:'action', command:{operation:'simulate',action:'pause'} },
  ];
  for (const base of [
    run, [level('l','brightness')], [level('t','heatTarget'),info('o','temperature')],
    [info('s','occupancy'),info('d','elapsedTime')],
  ]) {
    const before = plan(base).tasks[0];
    const zone = plan([...extras,...base.toReversed()]);
    const after = zone.tasks[0];
    assert.deepEqual(after.ids,before.ids);
    assert.equal(after.primaryId,before.primaryId);
    assert.deepEqual(after.runIds,before.runIds);
    assert.equal(after.priority,'primary');
    assert.equal(after.compact,false);
    assert.ok(zone.tasks.slice(1).every(t => t.priority === 'secondary' && t.support));
    assert.equal(zone.candidates.filter(c => !c.rejected).length,1);
  }
});

test('alarm evidence and matching thresholds stay together before supplies and independent readings', () => {
  const alarm = info('a','alarm',{ label:'High temperature alarm', value:false });
  const temperature = info('r','temperature',{ unit:'°C' });
  const thresholds = ['Upper','Lower'].map((word,i) =>
    level('q'+i, 'other',{ label:word+' alert threshold', unit:'°C', step:0.5 }));
  const extras = [
    info('h','humidity',{ unit:'%' }), info('b','battery'), info('f','filterLife'),
    level('a1','timer',{unit:'min'}), level('x','other',{unit:'%',label:'Threshold'}),
  ];
  const [event,...rest] = plan([...extras,...thresholds,temperature,alarm]).tasks;
  assert.deepEqual(event.ids,['a','r']);
  assert.deepEqual(event.contextIds,['r']);
  assert.deepEqual(rest.slice(0,2).map(t=>t.primaryId).sort(),['q0','q1']);
  assert.ok(rest.slice(0,2).every(t=>!t.support && t.placement === 'threshold-context'));
  for (const conflict of [
    {...temperature, id:'x2'}, {...temperature, subject:'other'}, {...temperature, unit:'%'},
  ]) {
    const zone = plan([alarm,...(conflict.id === 'r' ? [] : [temperature]),conflict,...thresholds]);
    if (conflict.id === 'r') assert.deepEqual(zone.tasks[0].contextIds, []);
    assert.ok(zone.tasks.every(t=>t.placement !== 'threshold-context'));
  }
});

test('a general mode follows an air quality summary ahead of fan settings and maintenance', () => {
  const zone = plan([
    info('a','airQuality'), info('d','concentration'), info('l','other',{label:'Filter remaining'}),
    mode('selector',{role:'fanMode'}), mode('m'), level('v','fanPercent'), ...extras,
  ]);
  assert.deepEqual(zone.tasks[0].ids,['a','d']);
  assert.deepEqual(zone.tasks[1].ids,['m']);
  assert.equal(zone.tasks[1].placement,'observation-context');
  assert.equal(owner(zone,'l').support,true);
});

test('the repeated level pattern has task density on every independent endpoint', () => {
  const inputs = ['left','right'].flatMap(groupId => [
    level(groupId,'brightness',{groupId}), info(groupId+'b','battery',{groupId}),
  ]);
  const {screen} = compileDeviceSpec({ capabilities:inputs });
  for (const zone of screen.zones) {
    assert.equal(zone.tasks[0].priority,'primary');
    assert.equal(zone.tasks[0].pattern,'level');
    assert.equal(zone.tasks[0].compact,true);
    assert.deepEqual(zone.tasks[0].ids,[zone.id]);
  }
});

test('one cleared alarm cannot suppress an action when its owner is ambiguous', () => {
  const capabilities = [
    info('a','alarm',{ value:false, subject:'one' }), info('b','alarm',{ value:true, subject:'two' }),
    { id:'r', type:'action', command:{operation:'simulate', action:'reset'} },
  ];
  const compiled = compileDeviceSpec({ capabilities });
  for (const staleIds of [[], ['b']]) {
    const {sections:[zone]} = derivePanelState({ ...compiled, values:compiled.initial, staleIds });
    assert.equal(zone.alarmActive,undefined);
    assert.deepEqual(owner(zone,'r').ids,['r']);
  }
});

test('the scan order cannot make a conflicting threshold share the current reading', () => {
  const zone = plan([
    info('a','alarm',{quantity:'temperature'}),info('r','temperature',{unit:'°C'}),
    level('l','other',{label:'Humidity alarm limit',unit:'°C'}),
    level('s','other',{label:'Indoor temperature threshold',unit:'°C',subject:'side'}),
    level('x','other',{label:'Calibration',unit:'°C'}),
  ]);
  assert.deepEqual(zone.tasks[0].contextIds, ['r']);
  assert.ok(zone.tasks.every(t => t.placement !== 'threshold-context'));
});
