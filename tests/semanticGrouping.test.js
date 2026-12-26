import test from 'node:test';
import assert from 'node:assert/strict';
import { compileDeviceSpec } from '../src/product/assembly/compileDeviceSpec.js';
import { validateBlueprint } from '../src/product/assembly/validateBlueprint.js';
import { taskProfile } from '../src/product/assembly/composeTasks.js';
import { runReadings } from '../src/product/assembly/taskFacts.js';

const range = (id, label, extra) => ({ id, type: 'range', label, min: 0, max: 100, value: 25, ...extra });
const mode = (id, label, extra) => ({ id, type: 'enum', label, options: ['A', 'B'], value: 'A', ...extra });
const sensor = (id, label, unit, extra) => ({ id, type: 'sensor', label, unit, value: 10, ...extra });
const state = sensor('s', 'State', '', { role: 'operationState', value: '작동 중' });
const remaining = sensor('r', '남은 시간', '분');
const owner = (group, id) => group.tasks.find(task => task.ids.includes(id));

function compile(capabilities, preferences) {
  const compiled = compileDeviceSpec({ capabilities }, undefined, preferences);
  for (const [i, group] of compiled.groups.entries()) {
    const expected = group.capabilities.map(c => c.id).sort();
    assert.deepEqual(group.tasks.flatMap(t => t.ids).sort(), expected);
    assert.deepEqual(compiled.blueprint.groups[i].bindings.map(b => b.id).sort(), expected);
  }
  return compiled;
}

function checkOrders(items, verify) {
  for (let i = 0; i < items.length; i++) {
    const order = [...items.slice(i), ...items.slice(0, i)];
    verify(compile(order).groups[0]);
    verify(compile(order.reverse()).groups[0]);
  }
}

test('the unique run owns each qualified reading once, alongside the state and action', () => {
  const items = [state, remaining, sensor('p', 'Progress', '%'),
    sensor('e', 'Duration', 's', { role: 'elapsedTime' }),
    { id: 'a', type: 'action', command: { operation: 'simulate', action: 'pause' } },
    range('t', '남은 시간', { unit: '분' }), sensor('b', 'Battery', '%')];
  checkOrders(items, group => {
    const run = owner(group, 's');
    assert.equal(run.pattern, 'operation');
    assert.equal(run.primaryId, 's');
    assert.deepEqual([...run.ids].sort(), ['a', 'e', 'p', 'r', 's']);
    assert.equal(owner(group, 'b').pattern, 'metrics');
    assert.equal(owner(group, 't').pattern, 'settings');
  });
});

test('a competing process, target, timer, power exemption or conflicting subject prevents attribution', () => {
  for (const extra of [
    { requiresPower: false }, { subject: 'line B' }, { role: 'timer' }, { unit: '%' },
    { label: 'Timer remaining time' }, { label: 'Remaining filter life' },
    { label: 'Previous run remaining time' }, { label: 'Progress', unit: 'min' },
    { label: 'Time', unit: 'min' }, { label: undefined, id: 'Remaining time' },
  ]) {
    const cap = { ...remaining, ...extra };
    const [group] = compile([{ ...state, subject: 'line A' }, cap]).groups;
    assert.equal(owner(group, cap.id).pattern, 'metrics');
  }
  const candidates = [state, remaining, sensor('p', '진행률', '%')];
  for (const rival of [{ ...state, id: 'other' }, { ...remaining, id: 'other', role: 'remainingTime' },
    range('other', 'Target', { observationId: 'r', unit: '분' })]) {
    checkOrders([...candidates, rival], group => {
      assert.notEqual(owner(group, 'r').pattern, 'operation');
      assert.equal(owner(group, 'p').pattern === 'operation', rival.role !== 'operationState');
    });
  }
});

test('validation recomputes readout evidence and saved v3 can keep readings separate', () => {
  const { blueprint, spec, groups } = compile([state, remaining, sensor('x', 'Countdown', 'min')]);
  const group = blueprint.groups[0];
  const run = owner(group, 's');
  const metrics = owner(group, 'x');
  assert.deepEqual(runReadings(groups[0].capabilities).map(c => c.id), ['r']);
  run.ids = ['s', 'x'];
  metrics.ids = ['r'];
  metrics.primaryId = 'r';
  assert.equal(validateBlueprint(blueprint, spec).ok, false);
  run.ids = ['s'];
  metrics.ids.push('x');
  assert.equal(validateBlueprint(blueprint, spec).ok, true);
});

test('an adjustment and its mode form a task only for a unique matching subject', () => {
  for (const [level, choice] of [
    [range('v', '바람 세기'), mode('m', '바람 모드')],
    [range('v', 'Line 2 intensity'), mode('m', 'Line 2 mode')],
    [range('v', 'A', { subject: 'x', quantity: 'intensity' }), mode('m', 'B', { subject: 'x', quantity: 'mode' })],
    [range('v', 'A', { role: 'fanSpeed' }), mode('m', 'B', { role: 'fanMode' })],
  ]) {
    checkOrders([level, choice, range('l', 'Light brightness', { role: 'brightness' })], group => {
      assert.deepEqual(owner(group, 'v').ids, ['v', 'm']);
      assert.equal(owner(group, 'v').primaryId, 'v');
      assert.deepEqual(owner(group, 'l').ids, ['l']);
    });
  }
});

test('independent controls and competing claims survive as individually labelled settings', () => {
  const value = range('v', 'Upper outlet speed', { unit: '%' });
  const choice = mode('m', 'Upper outlet mode');
  for (const items of [
    [value, mode('m', 'Mode')], [value, mode('m', 'Lower outlet mode')],
    [{ ...value, subject: 'left' }, { ...choice, subject: 'right' }],
    [value, choice, range('x', 'Upper outlet strength')],
    [value, choice, { ...choice, id: 'x' }],
    [{ ...value, readOnly: true }, choice],
    [range('a', 'A', { unit: '%' }), range('b', 'B', { unit: '%' }), mode('m', 'Mode')],
    [{ ...value, label: undefined, id: 'Upper outlet speed' }, choice],
  ]) {
    checkOrders(items, group => assert.ok(group.tasks.every(t => t.ids.length === 1)));
  }
});

test('two independent targets keep their own observation and control after reordering', () => {
  const controls = ['east', 'west'].flatMap(subject => [
    range(subject + 'a', 'Target', { subject, quantity: 'pressure', unit: 'kPa' }),
    sensor(subject + 'b', 'Measured', 'kPa', { subject, quantity: 'pressure' }),
  ]);
  checkOrders([...controls, mode('m', 'Mode')], group => {
    for (const subject of ['east', 'west']) {
      const task = owner(group, subject + 'a');
      assert.equal(task.observationId, subject + 'b');
      assert.deepEqual(task.ids, [subject + 'a', subject + 'b']);
    }
    assert.deepEqual(owner(group, 'm').ids, ['m']);
  });
});

test('opaque renaming and swapped subjects move the mode only to its actual target', () => {
  for (const subject of ['upper', 'lower']) {
    const capabilities = [
      range('a', 'Upper intensity', { subject: 'upper' }),
      range('b', 'Lower intensity', { subject: 'lower' }),
      mode('c', 'Mode', { subject }),
    ];
    for (const inputs of [capabilities, capabilities.map((c, i) => ({ ...c, id: String(3 - i) })).reverse()]) {
      const [group] = compile(inputs).groups;
      const companion = group.capabilities.find(c => c.pattern === 'State');
      const target = group.capabilities.find(c => c.pattern === 'Linear' && c.subject === subject);
      assert.deepEqual(owner(group, companion.id).ids, [target.id, companion.id]);
    }
  }
});

test('shared setpoint roles cannot claim a generic mode across distinct subjects', () => {
  const targets = ['left', 'right'].map(subject => range(subject, 'Target', { role: 'heatTarget', subject }));
  const generic = mode('m', 'Mode', { role: 'mode' });
  checkOrders([...targets, generic], group => assert.deepEqual(owner(group, 'm').ids, ['m']));
  checkOrders([...targets, { ...generic, subject: 'right' }], group => {
    assert.deepEqual(owner(group, 'm').ids, ['right', 'm']);
    assert.deepEqual(owner(group, 'left').ids, ['left']);
  });
});

test('numeric shape, a shared unit or saved focus cannot elevate a weak extra', () => {
  const level = range('l', 'Brightness', { role: 'brightness', unit: '%' });
  for (const extra of [range('x', 'X', { unit: '%' }), range('x', 'Remaining time', { unit: 'min' }),
    range('x', 'Indicator brightness'), range('x', 'X', { role: 'delay' })]) {
    const [group] = compile([level, extra], { focusId: extra.id }).groups;
    const task = owner(group, 'x');
    assert.equal(task.priority, 'secondary');
    assert.equal(taskProfile(task, new Map(group.capabilities.map(c => [c.id, c]))).hero, false);
    assert.equal(group.tasks[0].primaryId, 'l');
  }
});
