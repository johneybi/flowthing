const roles = new Map([
  ['instant', new Set([
    'temperature', 'humidity', 'pressure', 'flow', 'voltage', 'current', 'illuminance', 'airQuality', 'fanPercent',
    'power', 'position', 'motion', 'playback', 'operationState', 'washerState', 'booleanState',
    'door', 'occupancy', 'detection', 'alarm', 'battery', 'concentration', 'progress', 'remainingTime', 'elapsedTime', 'countdown',
  ])],
  ['mode', new Set(['mode', 'fanMode', 'program'])],
  ['adjustment', new Set([
    'coolTarget', 'heatTarget', 'temperatureTarget', 'humidityTarget', 'fridgeTarget',
    'targetPosition', 'brightness', 'colorTemperature', 'volume', 'water', 'intensity', 'speed',
  ])],
  ['maintenance', new Set(['filterLife', 'consumableLife', 'maintenance'])],
  ['history', new Set(['energyUsage', 'cumulativeEnergy', 'history'])],
  ['timer', new Set(['timer', 'schedule', 'delay'])],
  ['auxiliary', new Set(['indicator', 'indicatorLight', 'backlight', 'auxiliary'])],
]);

export const words = (value = '') => value.normalize('NFKC').trim()
  .replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/[\s_-]+/g, ' ');

const duration = /^(초|분|시간|s|sec|min|h|hr|seconds?|minutes?|hours?)$/;
const timer = /예약|타이머|지연|자동\s*꺼짐|\b(timer|schedule|delay|auto off|shut ?off)\b/;
const energy = /^[kmgt]?wh$/;
const concentration = /^(μg\/m3|mg\/m3|ppm|ppb|mg\/l|μg\/l)$/;

// Specific qualifiers such as "daily" or "target" precede the quantity they qualify.
const readings = [
  /온도|습도|압력|유량|조도|공기질|전압|전류|풍량|잔량|배터리|면적|진행률|감지/,
  /\b(temperature|humidity|pressure|flow|illuminance|air quality|voltage|current draw)\b/,
  /\b(battery|water level|area|progress|occupancy|position|moisture|distance)\b/,
];
const adjustments = /밝기|음량|세기|강도|흡입력|속도|변위|\b(brightness|volume|intensity|strength|speed|displacement)\b/;

export const isSupport = purpose => ['history', 'maintenance', 'timer', 'auxiliary'].includes(purpose);

// Supply health is still a live reading, but it should not compete with the
// event being monitored. Prefer explicit roles and ignore fallback keys.
export function isSupply(cap) {
  if (['battery', 'batteryLevel', 'batteryPercent', 'batteryCharge'].includes(cap.role)) return true;
  if (cap.role && cap.role !== 'other') return false;
  const terms = words(cap.quantity || (cap.label !== cap.id ? cap.label : ''));
  if (/필터|\bfilter\b/.test(terms)) return true;
  return /배터리|전지 잔량|잔량$|\b(battery|remaining supply|charge remaining)\b/.test(terms);
}

// A mode that selects the operating state is more general than a speed,
// program or fan selector. Both keep their source options and permissions.
export function operatingMode(cap) {
  return ['State', 'Info'].includes(cap.pattern) && (cap.role === 'mode' ||
    ((!cap.role || cap.role === 'other') && purposeOf(cap) === 'mode' &&
      /^(?:(?:operating|operation|system) )?mode$|^(?:운전|동작|작동)?\s*모드$/.test(
        words(cap.quantity || (cap.label !== cap.id ? cap.label : '')))));
}

// A threshold and an alert can share a scan order without sharing state.
// Reject conflicting physical evidence instead of choosing by unit alone.
export function alertQuantity(cap, fallback) {
  const explicit = words(cap.quantity);
  const label = cap.label === cap.id ? '' : words(cap.label);
  const unit = words(cap.unit);
  const known = new Set();
  if (cap.role === 'temperature' || cap.source?.field === 'temperatureAlarm' ||
      /온도|고온|저온|\b(temperature|thermal|overheat|freezing)\b/.test(label)) known.add('temperature');
  if (cap.role === 'humidity' || /습도|\bhumidity\b/.test(label)) known.add('humidity');
  if (explicit) known.add(explicit);
  if (!isThreshold(cap) && cap.role && !['other', 'alarm'].includes(cap.role)) known.add(words(cap.role));
  if (known.size > 1) return;
  const [quantity = fallback] = known;
  if (quantity === 'temperature' && unit && !/^(°[cf]|k)$/.test(unit)) return;
  if (quantity === 'humidity' && unit && unit !== '%') return;
  return quantity;
}

export function isThreshold(cap) {
  if (cap.pattern !== 'Linear') return false;
  const terms = words([cap.role, cap.quantity, cap.label !== cap.id && cap.label].filter(Boolean).join(' '));
  return /기준|임계|한계|상한|하한|경보|경고|알림|\b(threshold|limit|alarm|alert|warning|trip point)\b/.test(terms);
}

const signals = new Map([
  ['alarm', 'alarm'], ['occupancy', 'detection'], ['booleanState', 'detection'],
  ['motion', 'detection'], ['detection', 'detection'], ['door', 'detection'], ['airQuality', 'quality'],
]);

export function signalKind(cap) {
  if (cap.pattern !== 'Info') return;
  const role = signals.get(cap.role);
  if (role) return role;
  if (cap.role && cap.role !== 'other') return;
  const cluster = cap.cluster ?? cap.matterCluster;
  if (cluster === 'AirQuality') return 'quality';
  if (['OccupancySensing', 'BooleanState'].includes(cluster)) return 'detection';
  const quantity = words(cap.quantity || (cap.label === cap.id ? '' : cap.label));
  if (quantity === 'air quality' || quantity === '공기질') return 'quality';
  if (/경보$|경고$|\balarm$/.test(quantity)) return 'alarm';
  if (/감지$|감지 상태$|\b(occupancy|detection|boolean state|detected)$/.test(quantity)) return 'detection';
}

export function isAirMeasurement(cap) {
  if (cap.role === 'concentration') return true;
  const cluster = cap.cluster ?? cap.matterCluster;
  if (/ConcentrationMeasurement$/.test(cluster ?? '')) return true;
  const quantity = words(cap.quantity || cap.role);
  if (/\b(concentration|particulate matter|pm ?\d+(?:\.\d+)?|co2|voc)\b/.test(quantity)) return true;
  const unit = words(cap.unit).replaceAll(' ', '');
  return (!cap.role || cap.role === 'other') && !cap.quantity &&
    /^(μg\/m3|mg\/m3|ppm|ppb)$/.test(unit);
}

const runFields = new Map([
  ['remaining time', 'remainingTime'], ['time remaining', 'remainingTime'],
  ['남은 시간', 'remainingTime'], ['잔여 시간', 'remainingTime'],
  ['elapsed time', 'elapsedTime'], ['경과 시간', 'elapsedTime'],
  ['progress', 'progress'], ['진행률', 'progress'],
]);

// A process role can supply the meaning without a unit. Text alone must
// identify both the quantity and its dimension, with no timer qualifiers.
export function runField(cap) {
  const label = cap.label === cap.id ? '' : words(cap.label);
  const quantity = words(cap.quantity);
  const role = ['remainingTime', 'elapsedTime', 'progress'].includes(cap.role) ? cap.role : undefined;
  if (!role && cap.role && cap.role !== 'other') return;
  const kind = role ?? runFields.get(quantity || label);
  if (!kind || (quantity && runFields.get(quantity) !== kind) ||
      (runFields.has(label) && runFields.get(label) !== kind)) return;
  if (timer.test(label) || isSupport(textPurpose(cap))) return;
  const unit = words(cap.unit);
  if ((role && !unit) || (kind === 'progress' ? unit === '%' : duration.test(unit))) return kind;
}

// Presentation only. A stored target can be read-only and still describe a setting.
export function purposeOf(cap) {
  for (const [purpose, known] of roles) {
    if (known.has(cap.role)) return purpose;
  }
  const purpose = textPurpose(cap);
  if (cap.pattern === 'Info' && !isSupport(purpose) && (signalKind(cap) || isAirMeasurement(cap))) return 'instant';
  return purpose;
}

function textPurpose(cap) {
  // normalizeDeviceSpec supplies the key as display text when the label is missing.
  const label = cap.label === cap.id ? '' : words(cap.label);
  const terms = `${words(cap.quantity)} ${label}`;
  const unit = words(cap.unit).replaceAll(' ', '');

  if (/수명|교체|소모품|정비|유지\s*보수|성능\s*유지율|\b(life|lifespan|replacement|maintenance|consumable|state of health)\b/.test(terms) ||
      (/필터|\bfilter\b/.test(terms) && /잔량|잔여|남은|\bremaining\b/.test(terms))) {
    return 'maintenance';
  }
  if ((!cap.pattern || cap.pattern === 'Info') && (/누적|합계|이력|지난|직전|오늘|어제|일간|주간|월간|평균|이번\s*(달|주|월|해)|사용 일수|후 운전 시간/.test(terms) ||
      /\b(total|cumulative|history|today|yesterday|daily|weekly|monthly|average|this month|this week)\b/.test(terms))) {
    return 'history';
  }
  if (/표시등|상태등|백라이트|알림음|경보음|버튼음|완료음|알림$|소리$|확인음|기억$|\b(indicator|backlight|beep|chime|notification)\b/.test(terms)) {
    return 'auxiliary';
  }
  if (cap.pattern === 'Info' && (/(남은|잔여|경과)\s*시간|\b(countdown|time remaining|remaining time|elapsed time)\b/.test(terms) ||
      (duration.test(unit) && /남은|잔여|남음|\b(remaining|left)\b/.test(terms)))) {
    return 'instant';
  }
  if ((duration.test(unit) && cap.pattern === 'Linear') || timer.test(terms)) {
    return 'timer';
  }
  if (cap.pattern === 'Info' && /상태$|수온$|현재 단계|^이번 |\b(status|current session|current phase)\b/.test(terms.trim())) return 'instant';
  if (/모드|코스|프로그램|\b(mode|program|preset)\b/.test(terms)) return 'mode';
  if (/목표|희망|설정|\b(target|desired|set ?point|setting)\b/.test(terms)) return 'adjustment';

  if (energy.test(unit) && /전력량|사용량|소비량|\b(energy|usage|consumption)\b/.test(terms)) {
    return 'history';
  }
  if (/전력|전기 출력|\bpower\b/.test(terms)) {
    return !unit || /^[kmg]?w$/.test(unit) ? 'instant' : 'unknown';
  }
  if (cap.pattern === 'Info' && concentration.test(unit)) return 'instant';
  if (/미세먼지|농도|\b(pm ?(1|2\.5|10)|particulate matter|dust|concentration|co2|voc)\b/.test(terms)) {
    return concentration.test(unit) ? 'instant' : 'unknown';
  }
  if (readings.some(term => term.test(terms))) return 'instant';
  if (adjustments.test(terms) || adjustments.test(words(cap.role))) return 'adjustment';
  return 'unknown';
}
