import test from 'node:test';
import assert from 'node:assert/strict';
import { compileDeviceSpec } from '../src/product/assembly/compileDeviceSpec.js';
import { derivePanelState } from '../src/product/assembly/derivePanelState.js';
import { planReadingComparison } from '../src/product/assembly/readingComparison.js';

const current = { role: 'other', label: '현재 입력 전력', unit: 'W' };
const period = { role: 'energyUsage', label: '주간 사용량', unit: 'kWh' };
const supply = { role: 'battery', label: '잔량', unit: '%' };

function panel(readings, state = {}) {
  const capabilities = ['동관', '서관'].flatMap((groupLabel, index) =>
    readings.map((cap, i) => ({
      type: 'sensor', id: `r${index}_${i}`, groupId: `g${index}`, groupLabel, ...cap,
    })));
  return derivePanelState({ ...compileDeviceSpec({ device: '계측', capabilities }), ...state }).sections;
}

test('one surface keeps the same location order and every independent source as support grows', () => {
  const sections = panel([current, period, supply]);
  sections[0].items.reverse();
  sections[1].items = sections[1].items.filter(cap => cap.role !== 'battery');
  const plan = planReadingComparison(sections);
  assert.deepEqual(plan.primary, planReadingComparison(panel([current])).primary);
  assert.deepEqual(plan.primary, [
    { sectionId: 'g0', id: 'r0_0' }, { sectionId: 'g1', id: 'r1_0' },
  ]);
  assert.deepEqual(plan.support[0], [
    { sectionId: 'g0', id: 'r0_1' }, { sectionId: 'g1', id: 'r1_1' },
  ]);
  const all = [plan.primary, ...plan.support].flat();
  assert.deepEqual(all.map(ref => ref.id).sort(), sections.flatMap(s => s.items.map(c => c.id)).sort());
  assert.deepEqual(JSON.parse(JSON.stringify(plan)), plan);
});

test('bound readings retain zero, missing data, stale names, offline reasons and local feedback', () => {
  const feedback = { id: 'r1_1', status: 'failed', message: '수신 실패' };
  const sections = panel([current, period], {
    values: { r0_0: 0, r0_1: 1.25, r1_1: 4 }, staleIds: ['r0_0'], feedback,
  });
  const before = structuredClone(sections);
  const plan = planReadingComparison(sections);
  assert.deepEqual(plan, planReadingComparison(panel([current, period])));
  assert.deepEqual(sections, before);
  const resolve = ({ sectionId, id }) =>
    sections.find(s => s.id === sectionId).items.find(c => c.id === id);
  const [last, missing] = plan.primary.map(resolve);
  assert.equal(last.value, 0);
  assert.ok(last.stale && last.readOnly);
  assert.equal(missing.value, undefined);
  assert.equal(resolve(plan.support[0][1]).feedback, feedback);
  const offline = panel([current, period], { spec: { isOnline: false } });
  assert.deepEqual(planReadingComparison(offline), plan);
  assert.ok(offline.every(s => s.items.every(cap => cap.offline && cap.reason)));
});

test('preserves the existing simultaneous measurement columns and keeps periods separate', () => {
  const temp = { role: 'temperature', label: '실내 온도', unit: '°C' };
  const env = panel([temp, { role: 'humidity', label: '실내 습도', unit: '%' }]);
  assert.equal(planReadingComparison(env), null);
  assert.ok(env.every(section => section.columns.length === 2));
  assert.ok(planReadingComparison(panel([temp])));
  assert.equal(planReadingComparison(panel([period])), null);
  const extended = panel([current, period]);
  extended[1].items[1].label = '일간 사용량';
  assert.deepEqual(planReadingComparison(extended).support.map(rows => rows.length), [1, 1]);
});

test('leaves controls, signals, ambiguous locations and conflicting quantities to the panel', () => {
  const sections = panel([current]);
  assert.equal(planReadingComparison(sections.slice(0, 1)), null);
  assert.equal(planReadingComparison(panel([current, current])), null);
  for (const change of [
    { power: {} }, { label: '' }, { label: sections[0].label }, { id: sections[0].id },
    { tasks: [{ pattern: 'settings' }] }, { alarmActive: true }, { items: [] },
  ]) {
    assert.equal(planReadingComparison([sections[0], { ...sections[1], ...change }]), null);
  }
  for (const change of [
    { unit: 'kW' }, { unit: 'kWh' }, { unit: '' }, { label: '평균 입력 전력' },
    { subject: 'outlet' }, { quantity: 'current' }, { role: 'power' }, { role: 'alarm' },
    { pattern: 'Binary' }, { readOnly: false }, { control: 'range' }, { command: {} },
    { attention: true }, { groupId: sections[0].id }, { id: sections[0].items[0].id },
  ]) {
    const second = sections[1];
    const items = [{ ...second.items[0], ...change }];
    assert.equal(planReadingComparison([sections[0], { ...second, items }]), null, JSON.stringify(change));
  }
  for (const change of [{ label: '측정 A', unit: '%' }, { role: 'power' }, { role: 'alarm' }]) {
    assert.equal(planReadingComparison(panel([{ ...current, ...change }])), null);
  }
});
