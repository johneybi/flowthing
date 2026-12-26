import { colorModes } from './matter.js';
import { outsideRange } from './taskFacts.js';

const [hueMode, , temperatureMode] = colorModes;

function hasReport(cap) {
  return cap?.value != null && !cap.stale && !cap.offline && !outsideRange(cap, cap.value);
}

export function currentLightValue(cap) {
  return hasReport(cap) && !cap.off;
}

// Reported mode and editor selection have different lifetimes. Only the
// device report can mark a channel as applied or determine the light tint.
export function lightChannels(colors) {
  const mode = colors.find(c => c.role === 'colorMode');
  const reported = colorModes.includes(mode?.value) ? mode.value : null;
  const active = currentLightValue(mode) ? reported : null;
  const white = colors.filter(c => c.role === 'colorTemperature');
  const rgb = ['hue', 'saturation'].flatMap(role => colors.filter(c => c.role === role));
  const both = white.length > 0 && rgb.length > 0;
  const matching = reported === hueMode ? rgb : reported === temperatureMode ? white : [];
  const controls = [...white, ...rgb];

  function valueLabel(cap) {
    if (cap.value == null || outsideRange(cap, cap.value)) return null;
    if (cap.stale || cap.offline) return '마지막 값';
    if (cap.off || mode?.off || (active && !matching.some(c => c.role === cap.role))) return '저장값';
    if (both || (mode && !active)) return active ? '적용 중' : '설정값';
    return null;
  }

  // A normal single channel is self-explanatory. Keep exceptional reports
  // even if there is no matching editor (for example a coordinate mode).
  const needsMode = mode ? !hasReport(mode) || !matching.length || !matching.every(hasReport) : both;
  return { mode, active, white, rgb, both, controls, needsMode, valueLabel };
}

// Merge only controls of one light in one zone. Keep the original capabilities
// and the runtime's individual permissions as the sole dispatch authority.
const channels = new Set(['colorMode','colorTemperature','hue','saturation']);
export function lightPresentation(tasks) {
  const all = tasks.flatMap(t => t.items);
  const colors = all.filter(c => channels.has(c.role));
  const levels = all.filter(c => c.role === 'brightness');
  if (!colors.length || levels.length > 1 ||
    colors.some(c => c.role !== 'colorMode' && !['Linear','Info'].includes(c.pattern)) ||
    new Set(colors.map(c => c.role)).size !== colors.length ||
    new Set([...colors, ...levels].map(c => c.subject).filter(Boolean)).size > 1 ||
    colors.some(c => c.pattern === 'Action' || (c.role === 'colorMode' && !c.readOnly && c.pattern !== 'Info'))) return tasks;
  const base = tasks.find(t => t.pattern === 'level' && t.primary.role === 'brightness');
  const candidates = tasks.filter(t => t.items.some(c => colors.includes(c)));
  if (candidates.some(t => !['metrics','level','settings'].includes(t.pattern) ||
    (t.pattern === 'settings' && t.items.some(c => !colors.includes(c))))) return tasks;
  const anchor = base ?? candidates[0];
  // Avoid reparenting controls that could belong to a different light.
  if (levels.length && !base && levels[0].pattern !== 'Info') return tasks;
  return tasks.flatMap(task => {
    if (task !== anchor && !candidates.includes(task)) return [task];
    const items = task.items.filter(c => !colors.includes(c));
    const retained = items.length ? [{ ...task, items, primary: items.includes(task.primary) ? task.primary : items[0] }] : [];
    if (task !== anchor) return retained;
    if (base) return [{ ...task, items, colors, support: false }];
    return [...retained, { ...task, pattern:'lightColor', primaryId: colors[0].id, items: [], colors, support:false }];
  });
}

export function colorLevels(cap) {
  const conversion = cap.source?.conversion;
  if (conversion === 'hue254') return Array.from({length:255}, (_,i) => Math.round(i * 360 / 254));
  if (conversion !== 'mired' || !Number.isInteger(cap.rawMin) || !Number.isInteger(cap.rawMax) ||
    cap.rawMin <= 0 || cap.rawMax < cap.rawMin || cap.rawMax > 0xfeff) return undefined;
  return [...new Set(Array.from({length:cap.rawMax-cap.rawMin+1}, (_,i) => Math.round(1e6/(cap.rawMax-i))))];
}
