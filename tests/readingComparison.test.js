import test from 'node:test';
import assert from 'node:assert/strict';
import { compileDeviceSpec } from '../src/product/assembly/compileDeviceSpec.js';
import { derivePanelState } from '../src/product/assembly/derivePanelState.js';
import { bindReadingColumns, bindReadingComparison, planReadingComparison } from '../src/product/assembly/readingComparison.js';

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

test('shared headings require two matching and available quantities at each location', () => {
  const readings = [
    { role:'humidity', label:'상대 습도', unit:'%' },
    { role:'temperature', label:'실내 온도', unit:'°C' },
  ];
  const sections = panel(readings,{values:{r0_0:42,r0_1:0,r1_0:51,r1_1:12}});
  sections[1].items.reverse();
  const rows = bindReadingColumns(sections);
  assert.deepEqual(rows.map(row=>row.cells.map(c=>c.value)),[[0,42],[12,51]]);
  for (const change of [{stale:true},{unit:'°F'},{label:'외기 온도'},{attention:true},{value:null}]) {
    const changed = structuredClone(sections);
    Object.assign(changed[1].items[0],change);
    assert.equal(bindReadingColumns(changed),null);
  }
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

const instant = { role: 'temperature', label: '현재 외기 온도', unit: '°C' };
const low = { role: 'history', label: '오늘 최저 외기 온도', unit: '°C' };
const high = { ...low, label: '오늘 최고 외기 온도' };

function observed(readings = [instant, low, high, supply]) {
  const sections = panel(readings);
  for (const [index, section] of sections.entries()) {
    for (const cap of section.items) {
      cap.value = (cap.label.includes('최고') ? 8 : 0) + index;
    }
  }
  return sections;
}

test('binds each period once beside its own current sample and leaves batteries in location order', () => {
  const sections = observed([instant, high, supply, low,
    { ...high, label: '어제 최고 외기 온도' }, { ...low, label: '어제 최저 외기 온도' }]);
  sections[1].items.reverse();
  const plan = planReadingComparison(sections);
  const before = structuredClone(sections);
  const { primary, support } = bindReadingComparison(sections, plan);
  assert.deepEqual(Object.keys(plan), ['primary', 'support']);
  assert.deepEqual(plan.primary, planReadingComparison(panel([instant])).primary);
  assert.equal(plan.support.length, 5);
  const order = primary[0].ranges.map(range => range.period);
  assert.deepEqual([...order].sort(), ['어제', '오늘']);
  for (const [index, row] of primary.entries()) {
    assert.deepEqual(row.ranges.map(range => range.period), order);
    for (const { period, low, high } of row.ranges) {
      assert.ok(low.label.startsWith(period) && high.label.startsWith(period));
      assert.deepEqual([low.value, high.value], [index, 8 + index]);
    }
  }
  assert.deepEqual(support.map(rows => rows.map(({ cap }) => cap.id)), [['r0_2', 'r1_2']]);
  assert.deepEqual(sections, before);
});

test('keeps incomplete records in their own location and rebinds live values without changing the plan', () => {
  const sections = observed();
  const plan = planReadingComparison(sections);
  const first = sections[0].items.find(cap => cap.label === high.label);
  const second = sections[1].items.find(cap => cap.label === low.label);
  first.value = undefined;
  second.value = -1.25;
  const { primary, support } = bindReadingComparison(sections, plan);
  assert.deepEqual(primary[0].ranges, []);
  assert.equal(primary[1].ranges[0].low.value, -1.25);
  assert.deepEqual(support.map(rows => rows.length), [1, 1, 2]);
  assert.ok(support.flat().some(row => row.cap === first));
  first.value = 0;
  assert.equal(bindReadingComparison(sections, plan).primary[0].ranges[0].high.value, 0);
  sections[0].items = sections[0].items.filter(cap => cap !== first);
  sections[1].items = sections[1].items.filter(cap => cap !== second);
  const split = bindReadingComparison(sections, planReadingComparison(sections));
  assert.ok(split.primary.every(row => !row.ranges.length));
  assert.deepEqual(split.support.map(rows => rows.length), [1, 1, 2]);
});

test('keeps conflicting evidence, ambiguous extrema and notices as independent sources', () => {
  const sections = observed();
  const highest = sections[0].items.find(cap => cap.label === high.label);
  for (const change of [
    { subject: 'another' }, { quantity: 'humidity' }, { unit: '°F' }, { unit: '' },
    { source: { endpointId: 7 } }, { period: 'weekly' }, { label: '어제 최고 외기 온도' },
    { label: '오늘 최고 수온' }, { label: '오늘 최고 실내 온도' }, { label: '오늘 평균 외기 온도' },
    { label: '오늘 최고 최저 외기 온도' }, { label: '오늘 주간 최고 외기 온도' },
    { value: -1 }, { value: null }, { value: '8' }, { stale: true }, { offline: true },
    { feedback: { status: 'failed', message: '수신 실패' } },
  ]) {
    const items = sections[0].items.map(cap => cap === highest ? { ...cap, ...change } : cap);
    const mixed = [{ ...sections[0], items }, sections[1]];
    const { primary, support } = bindReadingComparison(mixed, planReadingComparison(mixed));
    assert.deepEqual(primary[0].ranges, [], JSON.stringify(change));
    assert.equal(primary[1].ranges.length, 1);
    assert.ok(support.flat().some(row => row.cap.id === highest.id));
  }

  for (const readings of [
    [instant, low, high, { ...high, label: '오늘 외기 온도 최고' }],
    [instant, { ...low, label: '최저 외기 온도' }, { ...high, label: '최고 외기 온도' }],
    [instant, { ...low, label: '오늘 최저' }, { ...high, label: '오늘 최고' }],
  ]) {
    const ambiguous = observed(readings);
    const { primary, support } = bindReadingComparison(ambiguous, planReadingComparison(ambiguous));
    assert.ok(primary.every(row => !row.ranges.length));
    assert.equal(support.length, readings.length - 1);
  }
});

test('requires a named physical quantity even for percentages and keeps battery history independent', () => {
  const humidity = { role: 'humidity', label: '현재 상대 습도', unit: '%' };
  const sections = observed([
    humidity,
    { role: 'history', label: '최근 24시간 최저 상대 습도', unit: '%' },
    { role: 'history', label: '최근 24시간 최고 상대 습도', unit: '%' },
    { role: 'history', label: '오늘 최저 배터리 잔량', unit: '%' },
    { role: 'history', label: '오늘 최고 배터리 잔량', unit: '%' },
    supply,
  ]);
  const { primary, support } = bindReadingComparison(sections, planReadingComparison(sections));
  assert.deepEqual(primary.map(row => row.ranges.map(range => range.period)), [['최근 24시간'], ['최근 24시간']]);
  assert.deepEqual(support.map(rows => rows[0].cap.label).sort(),
    [supply.label, '오늘 최저 배터리 잔량', '오늘 최고 배터리 잔량'].sort());

  const generic = observed([
    { ...humidity, label: '현재 실내' },
    { role: 'history', label: '오늘 최저 실내', unit: '%' },
    { role: 'history', label: '오늘 최고 실내', unit: '%' },
  ]);
  const separate = bindReadingComparison(generic, planReadingComparison(generic));
  assert.ok(separate.primary.every(row => !row.ranges.length));
  assert.equal(separate.support.length, 2);
});
