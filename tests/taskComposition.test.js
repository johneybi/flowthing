import test from 'node:test';
import assert from 'node:assert/strict';
import { compileDeviceSpec } from '../src/product/assembly/compileDeviceSpec.js';
import { generateBlueprint } from '../src/product/assembly/generateBlueprint.js';
import { validateBlueprint } from '../src/product/assembly/validateBlueprint.js';
import { legacyProductLayout } from '../src/product/assembly/productLayout.js';
import { GROUPED_BLUEPRINT_VERSION, PRODUCT_BLUEPRINT_VERSION } from '../src/product/assembly/schemas.js';

const control = (id, label, unit, extra) => ({ id, label, unit, type: 'range', min: 0, max: 100, value: 60, ...extra });
const reading = (id, label, unit) => ({ id, label, type: 'sensor', value: 42, unit });
const mixed = { capabilities: [
  control('m', 'A', '%', { role: 'volume' }),
  control('s', 'B', '%', { role: 'brightness' }),
  reading('x', 'C', '%'),
] };
const compare = { capabilities: [
  control('set', '챔버 목표 온도', '°C'), reading('now', '챔버 현재 온도', '°C'), reading('alt', '재료 온도', '°C'),
] };

test('independent tasks can coexist without a product template, including after renaming and reordering', () => {
  const compiled = compileDeviceSpec(mixed);
  assert.equal(compiled.blueprint.schemaVersion, PRODUCT_BLUEPRINT_VERSION);
  const expected = ['level', 'media', 'metrics'];
  const patterns = input => compileDeviceSpec(input).groups[0].tasks.map(t => t.pattern).sort();
  assert.deepEqual(patterns(mixed), expected);
  assert.deepEqual(patterns({device: 'Anything', capabilities: mixed.capabilities.map((c, i) => ({...c, id: 'x' + i})).reverse()}), expected);
  assert.equal(compiled.groups[0].layout, 'compare');
  assert.ok(compiled.mapping.decisions[0].candidates.length >= 2);
});

test('one unnamed numeric role is a peer of an identified level, a hint only chooses presentation order', () => {
  const input = { capabilities: [mixed.capabilities[0], control('p', '변위', 'mm')] };
  const normal = compileDeviceSpec(input);
  const named = compileDeviceSpec(input, undefined, { focusId: 'p' });
  assert.equal(normal.groups[0].layout, 'compare');
  assert.deepEqual(normal.groups[0].tasks.map(t => t.priority), ['primary', 'primary']);
  assert.equal(named.groups[0].tasks[0].primaryId, 'p');
  assert.deepEqual(normal.initial, named.initial);
  assert.deepEqual(compileDeviceSpec(input, named.blueprint).groups, named.groups);
});

test('equal units do not erase a different physical subject, even if only one sensor exists', () => {
  const paired = compileDeviceSpec(compare);
  assert.equal(paired.groups[0].tasks[0].observationId, 'now');
  const other = compileDeviceSpec({capabilities: [compare.capabilities[0], compare.capabilities[2]]});
  assert.equal(other.groups[0].tasks.some(t => t.observationId !== undefined), false);
  assert.equal(other.groups[0].tasks.some(t => t.pattern === 'metrics'), true);
});

test('validate task constraints without requiring the exact generated candidate', () => {
  const { spec, blueprint } = compileDeviceSpec(compare);
  const reject = fn => {
    const copy = structuredClone(blueprint);
    fn(copy.groups[0]);
    assert.equal(validateBlueprint(copy, spec).ok, false);
  };
  reject(g => { g.tasks[0].ids.push('alt'); });
  reject(g => { g.tasks[0].ids[1] = 'alt'; g.tasks[0].observationId = 'alt';
    g.tasks[1].ids = ['now']; g.tasks[1].primaryId = 'now'; });
  reject(g => { g.bindings[0].role = 'power'; });
  reject(g => { g.tasks[0].primaryId = 'now'; });
  reject(g => { g.tasks.pop(); });
  reject(g => { g.tasks[0].pattern = 'metrics'; });
  reject(g => { g.tasks[0].command = 'arbitrary'; });
  const alternative = compileDeviceSpec(mixed);
  alternative.blueprint.groups[0].tasks.reverse();
  alternative.blueprint.groups[0].tasks[0].priority = 'primary';
  alternative.blueprint.groups[0].tasks.at(-1).priority = 'secondary';
  assert.equal(validateBlueprint(alternative.blueprint, mixed).ok, true);
});

test('a forged cross-zone task or duplicated command is refused even with valid v1 section nodes', () => {
  const spec = {capabilities: ['zone1', 'zone2'].flatMap(groupId => [
    {...reading(groupId+'-sensor', '현황', '%'), groupId},
    {id: groupId+'-action', type: 'action', groupId, label: '확인'},
  ])};
  const {blueprint} = compileDeviceSpec(spec);
  const [a,b] = blueprint.groups;
  a.tasks[0].ids.push(b.tasks[0].primaryId);
  assert.equal(validateBlueprint(blueprint, spec).ok, false);
  a.tasks[0].ids.pop();
  a.tasks[0].ids.push(a.tasks[0].primaryId);
  assert.equal(validateBlueprint(blueprint, spec).ok, false);
});

test('saved v1 and v2 files are validated before they migrate; unsafe v2 pairs are not revived', () => {
  const spec = {capabilities: [compare.capabilities[0], compare.capabilities[2]]};
  const v1 = generateBlueprint(spec);
  const v2 = {...v1, schemaVersion: GROUPED_BLUEPRINT_VERSION, groups: legacyProductLayout(v1.capabilities)};
  for (const old of [v1, v2]) {
    const result = compileDeviceSpec(spec, old);
    assert.equal(result.blueprint.schemaVersion, PRODUCT_BLUEPRINT_VERSION);
    assert.equal(result.groups[0].tasks.some(t => t.observationId), false);
  }
  v2.groups[0].bindings[0].id = 'missing';
  assert.throws(() => compileDeviceSpec(spec, v2), /Groups/);
});
