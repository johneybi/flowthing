import { z } from 'zod';

// The repository's JSON profile, not a wire protocol. No live writes are inferred here.
const code = z.number().int().nonnegative();
const name = z.string().trim().min(1).max(90);
const type = z.object({ id: code, name });
const scope = { readOnly: z.boolean().optional(), readonly: z.boolean().optional() };
const input = z.object({
  deviceType: type, deviceName: name.optional(), location: z.string().optional(),
  nodeId: z.union([code, z.string()]).optional(), isOnline: z.boolean().optional(), ...scope,
  endpoints: z.array(z.object({
    endpointId: code, deviceType: z.union([name, type]).optional(), label: name.optional(), ...scope,
    clusters: z.array(z.object({
      clusterId: code, clusterName: name, ...scope,
      attributes: z.record(z.string(), z.json()).default({}),
      commands: z.array(name).default([]),
    })).max(128),
  })).min(1).max(128),
});

const clusterIds = new Map(Object.entries({
  OnOff: 6, LevelControl: 8, ColorControl: 768, Thermostat: 513, FanControl: 514,
  TemperatureMeasurement: 1026, RelativeHumidityMeasurement: 1029, OccupancySensing: 1030,
  IlluminanceMeasurement: 1024, PressureMeasurement: 1027, FlowMeasurement: 1028,
  BooleanState: 69, AirQuality: 91,
  TemperatureControl: 86, RefrigeratorAlarm: 87, WindowCovering: 258,
  MediaPlayback: 1286, OperationalState: 96, LaundryWasherMode: 83,
}));
const zoneNames = new Map([['RefrigeratorCompartment', '냉장실'], ['FreezerCompartment', '냉동실']]);
const actions = new Map(Object.entries({
  Play: ['play', '재생'], Pause: ['pause', '일시 정지'], Stop: ['stop', '정지'],
  Previous: ['previous', '이전 곡'], Next: ['next', '다음 곡'], Start: ['start', '시작'],
  Resume: ['resume', '재개'], ResetAlarm: ['reset', '경보 해제'],
  UpOrOpen: ['open', '열기'], DownOrClose: ['close', '닫기'], StopMotion: ['stop', '정지'],
}));
const pct = value => Math.round(value * 100 / 254);
const kelvin = value => Math.round(1e6 / value);
const degrees = value => Math.round(value * 360 / 254);
const validChannel = value => Number.isInteger(value) && value >= 0 && value <= 254;
export const colorModes = Object.freeze(['색상·채도', 'XY 좌표', '색온도']);
export const hueAndSaturation = 'MoveToHueAndSaturation';
const readonly = record => record.readOnly || record.readonly;
const metadata = new Set(['attributeList', 'acceptedCommandList', 'generatedCommandList', 'eventList',
  'featureMap', 'clusterRevision', 'colorCapabilities', 'options']);
const optionList = (items, key) => z.array(z.object({ [key]: z.number(), label: name })).min(1)
  .parse(items).map(item => ({ value: item[key], label: item.label }));

export function fromMatter(raw) {
  const data = input.parse(raw);
  const capabilities = [], notices = [], sources = [];
  const endpoints = new Set();
  for (const [endpointIndex, endpoint] of data.endpoints.entries()) {
    const eid = endpoint.endpointId;
    const groupId = `ep${eid}`;
    if (endpoints.has(eid)) throw Error(`Duplicate endpointId: ${eid}`);
    endpoints.add(eid);
    const deviceType = endpoint.deviceType ?? data.deviceType;
    const typeName = typeof deviceType === 'string' ? deviceType : deviceType.name;
    const groupLabel = endpoint.label ?? zoneNames.get(typeName) ?? (data.endpoints.length > 1 ? `구역 ${eid}` : '');
    const has = key => endpoint.clusters.some(c => c.clusterName === key);
    // Use the endpoint's protocol type or mode cluster, never its display name.
    const endpointType = endpoint.deviceType ?? (data.endpoints.length === 1 ? data.deviceType : undefined);
    const washer = has('LaundryWasherMode') || endpointType?.id === 0x0073 || endpointType === 'LaundryWasher';
    const ids = new Set();
    const names = new Set();
    for (const [clusterIndex, cluster] of endpoint.clusters.entries()) {
      const { clusterName: key, clusterId, attributes: a, commands } = cluster;
      const path = `endpoints[${endpointIndex}].clusters[${clusterIndex}]`;
      if (names.has(key) || ids.has(clusterId)) throw Error(`${path}: duplicate cluster`);
      if (clusterIds.has(key) && clusterIds.get(key) !== clusterId) throw Error(`${path}: clusterId mismatch`);
      ids.add(clusterId);
      names.add(key);
      const locked = [data, endpoint, cluster].some(readonly);
      const used = new Set(), mapped = new Set();
      const first = capabilities.length;
      const number = (field, fallback) => {
        used.add(field);
        const value = a[field] ?? fallback;
        if (!Number.isFinite(value)) throw Error(`${path}.attributes.${field}: expected a number`);
        return value;
      };
      const supports = cmd => !locked && commands.includes(cmd);
      const add = (field, role, label, value, unit = '', props = {}, conversion = 'identity') => {
        if (props.type !== 'action') used.add(field);
        const id = `${groupId}.${clusterId}.${field}`;
        const source = { endpointId: eid, clusterId, cluster: key, field, conversion, path };
        if (data.nodeId !== undefined) source.nodeId = data.nodeId;
        if (props.write) mapped.add(props.write);
        capabilities.push({ id, groupId, groupLabel, role, label, cluster: key, source,
          ...(value !== undefined ? { value } : {}), ...(unit ? { unit } : {}),
          ...(props.type ? props : { type: 'info', readOnly: true, ...props }) });
      };
      const range = (write, min, max, step = 1) => supports(write) && min < max
        ? { type: 'range', min, max, step, write } : {};
      const state = (write, options) => supports(write) ? { type: 'enum', options, write } : {};
      const commandButtons = (...allowed) => {
        for (const cmd of allowed.filter(supports)) {
          const [action, label] = actions.get(cmd);
          add(cmd, 'action', label, undefined, '', { type: 'action', action, write: cmd,
            command: { operation: 'simulate', action }, requiresPower: has('OnOff') && key !== 'RefrigeratorAlarm' });
        }
      };
      const describe = (field, labels) => {
        const value = number(field);
        return Object.hasOwn(labels, value) ? labels[value] : `알 수 없음 (${value})`;
      };
      const present = field => a[field] !== undefined && a[field] !== null;
      switch (key) {
        case 'OnOff': {
          if (typeof a.onOff !== 'boolean') break;
          const pair = supports('On') && supports('Off');
          if (pair) { mapped.add('On'); mapped.add('Off'); }
          add('onOff', 'power', '전원', a.onOff, '', pair || supports('Toggle')
            ? { type: 'boolean', write: pair ? 'On/Off' : 'Toggle' } : {});
          break;
        }
        case 'LevelControl': {
          if (!present('currentLevel')) break;
          const min = number('minLevel', 0), max = number('maxLevel', 254);
          const level = number('currentLevel');
          if (min < 0 || max > 254 || min > max || level < min || level > max) throw Error(`${path}.currentLevel: invalid bounds`);
          const audio = has('MediaPlayback') || typeName === 'Speaker' || deviceType.id === 45;
          const light = has('ColorControl') || [257, 268].includes(deviceType.id) || ['Dimmable Light', 'Color Temperature Light'].includes(typeName);
          add('currentLevel', audio ? 'volume' : light ? 'brightness' : 'other', audio ? '음량' : light ? '밝기' : '레벨',
            pct(level), '%', { ...range('MoveToLevel', pct(min), pct(max)), rawMin: min, rawMax: max }, 'level254');
          break;
        }
        case 'ColorControl': {
          const colorRange = (write, min, max) => {
            const props = range(write, min, max);
            if (props.type && has('OnOff')) props.requiresPower = true;
            return props;
          };
          if (Object.hasOwn(a, 'colorMode')) {
            const mode = a.colorMode;
            const label = Number.isInteger(mode) ? colorModes[mode] ?? `알 수 없음 (${mode})` : undefined;
            add('colorMode', 'colorMode', '현재 색상 모드', label, '', { rawValue: mode }, 'colorMode');
            if (!colorModes.includes(label)) notices.push(`${path}.attributes.colorMode · 현재 색상 모드를 확인할 수 없습니다.`);
          }
          const paired = validChannel(a.currentHue) && validChannel(a.currentSaturation);
          const channel = (field, role, label, unit, convert, max, single, conversion) => {
            if (!Object.hasOwn(a, field)) return;
            const rawValue = a[field];
            const valid = validChannel(rawValue);
            const write = supports(single) ? single : paired && hueAndSaturation;
            const props = valid && write ? colorRange(write, 0, max) : {};
            add(field, role, label, valid ? convert(rawValue) : undefined, unit, valid ? { ...props, rawValue } : {}, conversion);
            if (!valid) notices.push(`${path}.attributes.${field} · ${label} 값을 확인할 수 없습니다.`);
          };
          channel('currentHue', 'hue', '색상', '°', degrees, 360, 'MoveToHue', 'hue254');
          channel('currentSaturation', 'saturation', '채도', '%', pct, 100, 'MoveToSaturation', 'saturation254');
          if (!present('colorTemperatureMireds') || a.colorTemperatureMireds === 0xffff) break;
          const rawValue = number('colorTemperatureMireds');
          if (!Number.isInteger(rawValue) || rawValue <= 0 || rawValue > 0xfeff) throw Error(`${path}: invalid mired value`);
          let props = { rawValue };
          if (present('colorTempPhysicalMinMireds') && present('colorTempPhysicalMaxMireds')) {
            const min = number('colorTempPhysicalMinMireds'), max = number('colorTempPhysicalMaxMireds');
            if (!Number.isInteger(min) || !Number.isInteger(max) || min <= 0 || min > rawValue || max < rawValue || max > 0xfeff) {
              throw Error(`${path}: invalid mired range`);
            }
            props = { ...props, ...colorRange('MoveToColorTemperature', kelvin(max), kelvin(min)), rawMin: min, rawMax: max };
          }
          add('colorTemperatureMireds', 'colorTemperature', '색온도', kelvin(rawValue), 'K', props, 'mired');
          break;
        }
        case 'TemperatureMeasurement':
        case 'RelativeHumidityMeasurement': {
          if (!present('measuredValue')) break;
          const temp = key === 'TemperatureMeasurement';
          add('measuredValue', temp ? 'temperature' : 'humidity', temp ? '현재 온도' : '현재 습도',
            number('measuredValue') / 100, temp ? '°C' : '%', {}, 'hundredths');
          break;
        }
        case 'IlluminanceMeasurement': {
          // The profile encodes log10(lux) in ten-thousandths plus one.
          // Zero means below range, and 0xffff is an invalid reading.
          const rawValue = a.measuredValue;
          if (!Number.isInteger(rawValue) || rawValue < 1 || rawValue >= 0xffff) break;
          add('measuredValue', 'illuminance', '조도', 10 ** ((rawValue - 1) / 10000), 'lx', {}, 'logLux');
          break;
        }
        case 'PressureMeasurement':
          if (present('measuredValue')) add('measuredValue', 'pressure', '압력', number('measuredValue'), 'hPa');
          break;
        case 'FlowMeasurement':
          if (present('measuredValue')) add('measuredValue', 'flow', '유량', number('measuredValue') / 10, 'm³/h', {}, 'tenths');
          break;
        case 'BooleanState':
          if (typeof a.stateValue === 'boolean') add('stateValue', 'booleanState', '감지 상태', a.stateValue);
          break;
        case 'AirQuality':
          if (present('airQuality')) add('airQuality', 'airQuality', '공기질',
            describe('airQuality', ['알 수 없음', '좋음', '양호', '보통', '나쁨', '매우 나쁨', '극히 나쁨']));
          break;
        case 'OccupancySensing':
          if ([false, true, 0, 1].includes(a.occupancy)) {
            add('occupancy', 'occupancy', '재실 감지', Boolean(a.occupancy), '', {},
              typeof a.occupancy === 'number' ? 'bit' : 'identity');
          }
          break;
        case 'Thermostat': {
          if (present('localTemperature')) add('localTemperature', 'temperature', '현재 온도', number('localTemperature') / 100, '°C', {}, 'hundredths');
          if (present('systemMode')) add('systemMode', 'mode', '운전 모드', describe('systemMode', { 0: '꺼짐', 1: '자동', 3: '냉방', 4: '난방' }));
          for (const [prefix, role, label, mode] of [['Cool', 'coolTarget', '냉방 목표', 3], ['Heat', 'heatTarget', '난방 목표', 4]]) {
            const field = `occupied${prefix}ingSetpoint`;
            if (!present(field)) continue;
            const value = number(field) / 100;
            const low = `min${prefix}SetpointLimit`, high = `max${prefix}SetpointLimit`;
            // Only the local preview uses the documented profile when limits are absent.
            const min = number(low, 1600) / 100, max = number(high, 3000) / 100;
            const step = number('setpointStep', 100) / 100;
            const props = a.systemMode === mode && value >= min && value <= max
              ? range('SetpointRaiseLower', min, max, step) : {};
            if (props.type && (!present(low) || !present(high) || !present('setpointStep'))) {
              notices.push(`${label}의 누락된 범위·간격에는 모의 조작 기준을 적용했습니다. ${min}~${max}°C, 조절 간격 ${step}°C`);
            }
            add(field, role, label, value, '°C', props, 'hundredths');
          }
          break;
        }
        case 'FanControl':
          if (present('fanMode')) add('fanMode', 'fanMode', '풍량 설정', describe('fanMode', { 0: '꺼짐', 1: '약풍', 2: '중풍', 3: '강풍' }));
          if (present('percentCurrent')) add('percentCurrent', 'fanPercent', '현재 풍량', number('percentCurrent'), '%');
          break;
        case 'TemperatureControl': {
          if (present('temperatureMeasurement')) add('temperatureMeasurement', 'temperature', '현재 온도', number('temperatureMeasurement'), '°C');
          if (!present('temperatureSetpoint')) break;
          let props = {};
          const value = number('temperatureSetpoint');
          if (present('supportedTemperatures')) {
            used.add('supportedTemperatures');
            const options = optionList(a.supportedTemperatures, 'value').map(o => ({ ...o, label: `${o.value}°C` }));
            props = state('SetTemperature', options);
          } else if (present('minTemperature') && present('maxTemperature')) {
            props = range('SetTemperature', number('minTemperature'), number('maxTemperature'), number('step', 1));
          }
          const fridge = zoneNames.has(typeName) || data.deviceType.name === 'Refrigerator';
          add('temperatureSetpoint', washer ? 'water' : fridge ? 'fridgeTarget' : 'other',
            washer ? '세탁 온도' : '목표 온도', value, '°C', props);
          break;
        }
        case 'RefrigeratorAlarm':
          if (typeof a.doorOpen === 'boolean') add('doorOpen', 'door', '문 상태', a.doorOpen);
          if (typeof a.temperatureAlarm === 'boolean') add('temperatureAlarm', 'alarm', '온도 경보', a.temperatureAlarm);
          commandButtons('ResetAlarm');
          break;
        case 'LaundryWasherMode':
          if (present('currentMode')) {
            const options = present('supportedModes') ? optionList(a.supportedModes, 'mode') : [];
            used.add('supportedModes');
            const value = number('currentMode');
            const props = options.length ? state('ChangeToMode', options) : {};
            add('currentMode', 'program', '세탁 코스', props.type ? value : options.find(o => o.value === value)?.label ?? value, '', props);
          }
          break;
        case 'OperationalState': {
          if (present('operationalState')) {
            const labels = ['정지', washer ? '세탁 중' : '작동 중', '일시 정지', '오류'];
            add('operationalState', washer ? 'washerState' : 'operationState', '동작 상태',
              describe('operationalState', labels));
            if ([0, 1, 2].includes(a.operationalState) && !a.operationalError?.errorStateID) {
              commandButtons('Start', 'Pause', 'Resume', 'Stop');
            }
          }
          if (a.operationalError?.errorStateID) add('operationalError', 'other', '오류', a.operationalError.errorStateLabel ?? a.operationalError.errorStateID);
          break;
        }
        case 'MediaPlayback':
          if (present('currentState')) add('currentState', 'playback', '재생 상태',
            describe('currentState', ['재생 중', '일시 정지', '정지', '버퍼링']));
          commandButtons('Previous', 'Play', 'Pause', 'Next', 'Stop');
          break;
        case 'WindowCovering':
          if (present('currentPositionLiftPercentage')) add('currentPositionLiftPercentage', 'position', '현재 위치', number('currentPositionLiftPercentage'), '%');
          if (present('targetPositionLiftPercentage')) add('targetPositionLiftPercentage', 'targetPosition', '목표 위치',
            number('targetPositionLiftPercentage'), '%', range('GoToLiftPercentage', 0, 100));
          if (present('operationalStatus')) add('operationalStatus', 'motion', '동작 상태', describe('operationalStatus', ['정지', '열리는 중', '닫히는 중']));
          commandButtons('UpOrOpen', 'StopMotion', 'DownOrClose');
          break;
      }
      const controls = capabilities.slice(first);
      const coverage = [];
      for (const field of Object.keys(a)) {
        const control = controls.find(c => c.type !== 'action' && c.source.field === field);
        const status = control ? (control.readOnly ? 'display' : 'control')
          : used.has(field) || metadata.has(field) ? 'metadata' : 'unsupported';
        coverage.push({ field, status, ...(control && { capabilityId: control.id }) });
        if (status === 'unsupported') notices.push(`${path}.attributes.${field} (${key}) · 지원하지 않는 속성으로 표시할 수 없습니다.`);
      }
      for (const [index, command] of commands.entries()) {
        const toggle = command === 'Toggle' && key === 'OnOff' && mapped.has('On') && mapped.has('Off');
        const targets = controls.filter(c => c.write === command ||
          (c.write === 'On/Off' && (toggle || ['On', 'Off'].includes(command))));
        if (toggle) mapped.add(command);
        let status = locked ? 'read-only' : 'unsupported';
        if (mapped.has(command)) status = toggle ? 'equivalent' : 'control';
        const entry = { command, index, status, capabilityIds: targets.map(c => c.id) };
        if (toggle) entry.replacedBy = ['On', 'Off'];
        if (!mapped.has(command)) {
          entry.reason = '지원하는 조작 또는 실행에 필요한 정보가 없습니다.';
          if (locked) entry.reason = '읽기 전용입니다.';
          else if (key === 'ColorControl' && command === hueAndSaturation) {
            entry.reason = validChannel(a.currentHue) && validChannel(a.currentSaturation)
              ? '개별 조작만 연결되어 동시 변경을 지원하지 않습니다.'
              : '같은 구역에 유효한 색상과 채도가 모두 필요합니다.';
          } else if (key === 'ColorControl' && command === 'MoveToColorTemperature') {
            entry.reason = '현재 색온도와 조절 가능한 물리적 범위를 확인할 수 없습니다.';
          }
          notices.push(`${path}.commands[${index}] (${key} · ${command}) · 조작할 수 없습니다. ${entry.reason}`);
        }
        coverage.push(entry);
      }
      if (!controls.length && !commands.length && !Object.keys(a).length) notices.push(`지원하지 않는 기능 · ${path} (${key})`);
      sources.push({ path, endpointId: eid, clusterId, cluster: key, attributes: a, commands, coverage,
        ...(locked && { readOnly: true }),
        unboundAttributes: Object.keys(a).filter(field => !used.has(field) && !metadata.has(field)),
        unboundCommands: commands.filter(cmd => !mapped.has(cmd)) });
    }
  }
  if (!capabilities.length) {
    const paths = sources.map(source => {
      const fields = [
        ...source.unboundAttributes.map(field => `${source.path}.attributes.${field}`),
        ...source.commands.map((cmd, index) => `${source.path}.commands[${index}] (${cmd})`),
      ];
      return `${source.cluster} (${source.clusterId}) · ${fields.join(', ') || source.path}`;
    });
    const error = Error(['endpoints: 표시 가능한 속성 또는 지원하는 명령이 없습니다.', ...paths].join('\n'));
    throw Object.assign(error, { sources, notices });
  }
  const room = data.location?.trim();
  return { device: data.deviceName ?? data.deviceType.name, ...(room ? { room } : {}),
    isOnline: data.isOnline, capabilities, notices, sources };
}

// A one-kelvin step can map back to the very same device setting.
export function nextColorTemperature(capability, current, direction) {
  if (!Number.isFinite(direction) || !direction || !Number.isFinite(current) || current <= 0) return current;
  if (!Number.isInteger(capability.rawMin) || !Number.isInteger(capability.rawMax)) return current;
  const raw = toSourceValue(capability, current);
  const sign = Math.sign(direction);
  let next = raw - sign;
  while (next >= capability.rawMin && next <= capability.rawMax && kelvin(next) === current) next -= sign;
  return next < capability.rawMin || next > capability.rawMax ? current : kelvin(next);
}

export function reportedColorValue(capability, raw) {
  switch (capability.source?.conversion) {
    case 'hue254': return degrees(raw);
    case 'saturation254': return pct(raw);
    case 'mired': return kelvin(raw);
    default: return undefined;
  }
}

// Inverse conversion for mapping inspection by a host. Never dispatch from a blueprint.
export function toSourceValue(capability, value) {
  if (value == null) return value;
  // An unchanged partner must retain the device's exact sample, even when
  // multiple source values share a rounded display value.
  if (Number.isInteger(capability.rawValue) &&
      reportedColorValue(capability, capability.rawValue) === value) return capability.rawValue;
  switch (capability.source?.conversion) {
    case 'colorMode': return colorModes.includes(value) ? colorModes.indexOf(value) : capability.rawValue;
    case 'hue254': return Math.round(value * 254 / 360);
    case 'saturation254': return Math.round(value * 254 / 100);
    case 'level254': return Math.max(capability.rawMin, Math.min(capability.rawMax, Math.round(value * 254 / 100)));
    case 'mired': return Math.max(capability.rawMin ?? 1, Math.min(capability.rawMax ?? Infinity, kelvin(value)));
    case 'hundredths': return Math.round(value * 100);
    case 'tenths': return Math.round(value * 10);
    case 'logLux': return Math.round(10000 * Math.log10(value)) + 1;
    case 'bit': return Number(value);
    default: return value;
  }
}
