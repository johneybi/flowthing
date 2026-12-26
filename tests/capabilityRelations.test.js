import test from 'node:test';
import assert from 'node:assert/strict';
import { inferRelations } from '../src/product/assembly/capabilityRelations.js';

const target = (label, props) => ({ id: 'a', pattern: 'Linear', label, ...props });
const sensor = (label, props) => ({ id: 'b', pattern: 'Info', label, ...props });
const pair = (evidence, targetId = 'a', observationId = 'b') => ({ targetId, observationId, evidence });

test('an explicit link selects one local observation and never falls back to inference', () => {
  const set = target('Demand', { observationId: 'b', subject: 'inlet', quantity: 'flow' });
  const reading = sensor('Meter', { subject: 'inlet', quantity: 'flow' });
  const duplicate = { ...reading, id: 'c' };
  assert.deepEqual(inferRelations([set, reading, duplicate]), [pair('declared')]);
  assert.deepEqual(inferRelations([set, duplicate]), []);
  assert.deepEqual(inferRelations([set, { ...reading, subject: 'outlet' }, duplicate]), []);
  assert.deepEqual(inferRelations([set, { ...reading, quantity: 'pressure' }]), []);
  assert.deepEqual(inferRelations([target('', { observationId: 'b' }), sensor('')]), [pair('declared')]);
});

test('observations must be read-only readings, even when referenced by ID', () => {
  const set = target('Target pressure', { observationId: 'b' });
  for (const props of [
    { pattern: 'Linear' }, { pattern: 'State' }, { pattern: 'Binary' }, { pattern: 'Action' }, { command: {} },
    { readOnly: false }, { writable: true }, { write: 'Set' }, { role: 'heatTarget' },
    { label: 'Target pressure' }, { observationId: 'a' },
  ]) {
    assert.deepEqual(inferRelations([set, sensor('Pressure', props)]), []);
  }
  assert.deepEqual(inferRelations([{ ...set, pattern: 'Info' }, sensor('Pressure')]), [pair('declared')]);
});

test('known role pairs support inactive targets, discrete setpoints and shared heating/cooling', () => {
  const temperature = sensor('현재 온도', { role: 'temperature' });
  const cool = target('냉방 목표', { role: 'coolTarget' });
  const heat = target('난방 목표', { role: 'heatTarget', id: 'c', pattern: 'Info' });
  const expected = [pair('role'), pair('role', 'c')];
  assert.deepEqual(inferRelations([temperature, heat, cool]), expected);
  assert.deepEqual(inferRelations([cool, heat, temperature]), expected);
  for (const [role, observationRole, pattern] of [
    ['fridgeTarget', 'temperature', 'State'], ['temperatureTarget', 'temperature', 'Linear'],
    ['humidityTarget', 'humidity', 'Info'], ['targetPosition', 'position', 'Linear'],
  ]) {
    assert.deepEqual(inferRelations([target('', { role, pattern }), sensor('', { role: observationRole })]), [pair('role')]);
  }
});

test('declarations, roles, labels and units must agree', () => {
  const set = target('Target inlet temperature', { role: 'temperatureTarget', observationId: 'b', unit: '°C' });
  const inlet = sensor('Inlet temperature', { role: 'temperature', unit: '°C' });
  for (const props of [
    { role: 'humidity' }, { quantity: 'position' }, { unit: '°F' },
    { label: 'Outlet temperature' }, { label: 'Inlet pressure' },
  ]) {
    assert.deepEqual(inferRelations([set, { ...inlet, ...props }]), []);
  }
  assert.deepEqual(inferRelations([{ ...set, observationId: 'missing' }, inlet]), []);
  assert.deepEqual(inferRelations([{ ...set, observationId: undefined }, { ...inlet, role: 'position' }]), []);
  assert.deepEqual(inferRelations([{ ...set, unit: '%' }, { ...inlet, unit: '%' }]), []);
});

test('semantic matches preserve the complete subject and quantity across generic modifiers', () => {
  for (const [goal, observation, unit] of [
    ['배관 상단 목표 압력', '현재 배관 상단 압력', 'kPa'],
    ['목표 구역 2 습도', '구역 2 측정 습도', '%'],
    ['수조 설정온도', '수조 현재온도', '°C'],
    ['Target North Wing Humidity', 'north-wing ACTUAL humidity', '%'],
    ['Outlet flow rate set point', 'Current outlet flow rate', 'L/s'],
    ['Zone 3 desired position', 'Zone 3 position', '%'],
    ['Temperature setting', 'Measured temperature', '°C'],
  ]) {
    const items = [target(goal, { unit }), sensor(observation, { unit }), sensor('Battery level', { id: 'c', unit })];
    assert.deepEqual(inferRelations(items), [pair('semantic')], goal);
    assert.deepEqual(inferRelations(items.reverse()), [pair('semantic')], observation);
  }
});

test('exact subject and quantity on both endpoints suffice without a target word', () => {
  const fields = { subject: 'zone 4', quantity: 'turbidity' };
  const control = target('Adjustment', fields);
  const reading = sensor('Reading', fields);
  const other = { ...reading, subject: 'zone 40', id: 'c' };
  assert.deepEqual(inferRelations([control, other, reading]), [pair('semantic')]);
  assert.deepEqual(inferRelations([control, other]), []);
  assert.deepEqual(inferRelations([control, { ...reading, quantity: 'salinity' }]), []);
  assert.deepEqual(inferRelations([control, { ...reading, quantity: undefined }]), []);
  assert.deepEqual(inferRelations([control, reading, { ...reading, id: 'c' }]), []);
  assert.deepEqual(inferRelations([{ ...control, pattern: 'Info' }, reading]), []);
  assert.deepEqual(inferRelations([target('Speed', { ...fields, quantity: 'speed' }), sensor('Speed')]), []);
});

test('a unit, a partial noun, generic words and fallback identifiers are insufficient', () => {
  for (const [goal, observation] of [
    ['Target', 'Current'], ['목표 값', '현재 값'], ['Desired value', 'Measured value'],
    ['Front chamber target temperature', 'Rear chamber temperature'],
    ['Target air humidity', 'Airflow humidity'], ['Target humidity', 'Water level'],
    ['목표 외부 온도', '내부 온도'], ['목표 배관 압력', '압력'], ['목표 수분', '현재 습도'],
    ['Target room temperature', 'Room temperature limit'], ['Target temperature', ''],
    ['Target speed', 'Current airspeed'], ['Speed', 'Speed'],
  ]) {
    assert.deepEqual(inferRelations([target(goal, { unit: '%' }), sensor(observation, { unit: '%' })]), [], goal);
    assert.deepEqual(inferRelations([target(goal), sensor(observation)]), [], goal);
  }
  assert.deepEqual(inferRelations([
    target('Target air temperature', { id: 'Target air temperature' }),
    sensor('Current air temperature', { id: 'Current air temperature' }),
  ]), []);
});

test('ambiguous matches are rejected in either direction without losing unrelated pairs', () => {
  const set = target('Target line pressure');
  const reading = sensor('Line pressure');
  const other = [target('목표 위치', { id: 'd' }), sensor('현재 위치', { id: 'e' })];
  for (const duplicate of [{ ...set, id: 'c' }, { ...reading, id: 'c' }]) {
    const items = [set, reading, duplicate, ...other];
    assert.deepEqual(inferRelations(items), [pair('semantic', 'd', 'e')]);
    assert.deepEqual(inferRelations(items.reverse()), [pair('semantic', 'd', 'e')]);
  }
  const goal = target('', { role: 'coolTarget' });
  const temperature = sensor('', { role: 'temperature' });
  assert.deepEqual(inferRelations([goal, temperature, { ...temperature, id: 'c' }]), []);
  assert.deepEqual(inferRelations([goal, temperature, { ...goal, id: 'c' }]), []);
  const linked = target('', { observationId: reading.id, id: 'c' });
  assert.deepEqual(inferRelations([linked, reading, set, { ...reading, id: 'f' }]), []);
  assert.deepEqual(inferRelations([linked, reading, { ...linked, id: 'f' }]), []);
});
