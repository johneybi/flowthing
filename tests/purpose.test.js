import test from 'node:test';
import assert from 'node:assert/strict';
import { purposeOf } from '../src/product/assembly/purpose.js';
import { normalizeDeviceSpec } from '../src/product/assembly/validateDeviceSpec.js';
import { classifyCapabilities } from '../src/product/assembly/classifyCapabilities.js';

test('declared roles take priority over display text and control shape', () => {
  for (const [role, expected] of [
    ['humidity', 'instant'], ['operationState', 'instant'], ['position', 'instant'],
    ['heatTarget', 'adjustment'], ['targetPosition', 'adjustment'], ['brightness', 'adjustment'],
    ['program', 'mode'], ['fanMode', 'mode'], ['filterLife', 'maintenance'],
    ['energyUsage', 'history'], ['indicatorLight', 'auxiliary'], ['timer', 'timer'],
  ]) {
    assert.equal(purposeOf({ role, label: '오늘 사용량', pattern: 'Info' }), expected, role);
  }
});

test('distinguishes live measurements, period totals and consumable life', () => {
  for (const [label, unit, expected] of [
    ['현재 전력', 'W', 'instant'], ['오늘 사용량', 'kWh', 'history'],
    ['누적 유량', 'L', 'history'], ['Daily energy', 'Wh', 'history'],
    ['초미세먼지', '㎍/㎥', 'instant'], ['PM2.5', 'µg/m³', 'instant'],
    ['필터 잔여 수명', '%', 'maintenance'], ['Remaining cartridge life', 'h', 'maintenance'],
    ['필터 잔량', '%', 'maintenance'], ['필터 압력', 'hPa', 'instant'],
    ['배터리 잔량', '%', 'instant'], ['물통 잔량', '%', 'instant'], ['작업 면적', 'm²', 'instant'],
  ]) {
    assert.equal(purposeOf({ label, unit, pattern: 'Info' }), expected, label);
  }
});

test('uses quantity metadata and compatible units with opaque labels', () => {
  for (const [quantity, unit, expected] of [
    ['power', 'kW', 'instant'], ['power', 'min', 'unknown'], ['energy', 'kWh', 'history'],
    ['particleConcentration', 'μg/m3', 'instant'], ['concentration', 'min', 'unknown'],
    ['filter_life', '%', 'maintenance'], ['targetHumidity', '%', 'adjustment'],
    ['operatingMode', '', 'mode'], ['weekly_usage', 'L', 'history'],
  ]) {
    assert.equal(purposeOf({ label: 'A', quantity, unit }), expected, quantity);
  }
});

test('distinguishes countdowns from scheduled settings and ambiguous durations', () => {
  assert.equal(purposeOf({ pattern: 'Info', label: '남은 시간', unit: '분' }), 'instant');
  assert.equal(purposeOf({ pattern: 'Info', quantity: 'timeRemaining', unit: 'min' }), 'instant');
  assert.equal(purposeOf({ pattern: 'Info', label: 'Timer remaining time' }), 'instant');
  assert.equal(purposeOf({ pattern: 'Linear', label: '자동 꺼짐 예약', unit: '분' }), 'timer');
  assert.equal(purposeOf({ pattern: 'Info', label: 'Shutdown delay', unit: 'min' }), 'timer');
  assert.equal(purposeOf({ pattern: 'Info', label: 'A', unit: '분' }), 'unknown');
});

test('secondary controls stay distinct from modes and direct adjustments', () => {
  for (const [label, pattern, expected] of [
    ['표시등', 'Binary', 'auxiliary'], ['Indicator brightness', 'Linear', 'auxiliary'],
    ['운전 모드', 'State', 'mode'], ['Operating mode', 'Info', 'mode'],
    ['바람 세기', 'Linear', 'adjustment'], ['목표 습도', 'Info', 'adjustment'],
    ['센서 A', 'Info', 'unknown'], ['센서 B', 'Info', 'unknown'],
  ]) {
    assert.equal(purposeOf({ label, pattern, unit: '%' }), expected, label);
  }
});

test('identifiers, device names and fallback display keys supply no meaning', () => {
  const spec = normalizeDeviceSpec({
    device: 'Timer',
    capabilities: [
      { id: 'filterLife', type: 'sensor', unit: '%' },
      { id: 'dailyUsage', label: 'Sensor A', groupId: 'mode', type: 'sensor', unit: '%' },
      { id: 'timer', label: '현재 전력', type: 'sensor', unit: 'W' },
    ],
  });
  assert.deepEqual(classifyCapabilities(spec.capabilities).map(purposeOf), ['unknown', 'unknown', 'instant']);
  assert.equal(purposeOf({}), 'unknown');
  assert.equal(purposeOf({ label: 'Model', pattern: 'Action' }), 'unknown');
});

test('classifying a read-only target neither changes permissions nor creates commands', () => {
  const [cap] = classifyCapabilities([{ type: 'range', label: '목표 압력', unit: 'kPa', readOnly: true }]);
  const before = structuredClone(cap);
  assert.equal(cap.pattern, 'Info');
  assert.equal(purposeOf(Object.freeze(cap)), 'adjustment');
  assert.deepEqual(cap, before);
});
