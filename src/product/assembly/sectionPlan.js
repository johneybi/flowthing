import { isSupply, purposeOf } from './purpose.js';

function sameScope(a, b) {
  return a.groupId === b.groupId && a.subject === b.subject &&
    (a.source?.endpointId ?? a.endpointId) === (b.source?.endpointId ?? b.endpointId);
}

function category(cap) {
  const purpose = purposeOf(cap);
  if (cap.pattern === 'Action') return 'standalone';
  if (purpose === 'history') return 'history';
  if (purpose === 'maintenance' || isSupply(cap)) return 'maintenance';
  if (cap.pattern === 'Info') return purpose === 'instant' ? 'observations' : 'standalone';
  if (cap.readOnly) return 'standalone';
  if (purpose === 'timer') return 'schedule';
  if (cap.pattern === 'State' && purpose === 'mode') return 'mode';
  if (['Binary', 'State'].includes(cap.pattern) || purpose === 'auxiliary') return 'controls';
  return 'standalone';
}

function kindOf(task) {
  if (task.priority === 'primary') return 'primary';
  // A failed write is already reported next to its control. Keep its DOM
  // owner stable so focus and a timer's open editor survive the response.
  const failed = task.items.some(c => c.feedback?.status === 'failed');
  if (task.priority !== 'secondary' || task.colors || (task.attention && !failed) || task.reason === 'attention' ||
      !['settings', 'metrics'].includes(task.pattern)) return 'standalone';
  const [first, ...rest] = task.items;
  if (!first || (task.pattern === 'settings' && rest.length)) return 'standalone';
  const kind = category(first);
  // A bound metric tier can span purposes or targets. It is indivisible.
  if (rest.some(c => !sameScope(first, c) || category(c) !== kind)) return 'standalone';
  return kind;
}

// Match a whole axis term and retain the entire shared action, including its subject.
// Only the display label can supply a direction. A fallback key is opaque.
const direction = /좌우|상하|위아래|수평|수직|가로|세로|\b(?:horizontal|vertical|left right|up down)\b/gi;
const negative = /금지|해제|정지|중지|차단|비활성|없음|끄기|꺼짐|안 함|않음|미사용|\b(?:no|not|off|stop|disabled?|without|non)\b/i;

function axis(cap) {
  if (cap.pattern !== 'Binary' || cap.readOnly || !cap.label || cap.label === cap.id) return;
  const label = cap.label.normalize('NFKC').replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[\s_/-]+/g, ' ').trim();
  const terms = label.match(direction);
  if (terms?.length !== 1 || negative.test(label)) return;
  const [term] = terms;
  const [before, after] = label.split(term);
  if (before && after && (!before.endsWith(' ') || !after.startsWith(' '))) return;
  const title = [before.trim(), after.trim()].filter(Boolean).join(' ');
  if (!/^\p{L}{2,}(?: \p{L}+)*$/u.test(title)) return;
  const horizontal = ['좌우', '수평', '가로', 'horizontal', 'left right'].includes(term.toLowerCase());
  return { title, horizontal };
}

function controlSections(rows, candidates) {
  const sections = [];
  const singles = new Set(rows);
  for (const { task, title, horizontal } of candidates) {
    if (!horizontal || !singles.has(task)) continue;
    const peers = candidates.filter(other => other.title.toLowerCase() === title.toLowerCase() &&
      sameScope(task.items[0], other.task.items[0]));
    if (peers.length !== 2) continue;
    const vertical = peers.find(other => !other.horizontal);
    if (!vertical || !singles.has(vertical.task)) continue;
    singles.delete(task);
    singles.delete(vertical.task);
    sections.push({ ...section('axes', [task, vertical.task]), title });
  }
  if (singles.size) sections.push(section('controls', [...singles]));
  return sections;
}

const reasons = {
  primary:'primary-task', mode:'mode-choice', axes:'complementary-axes',
  controls:'independent-settings', schedule:'timer-settings', observations:'live-readings',
  history:'period-readings', maintenance:'maintenance-or-supply', standalone:'preserve-task',
};

function section(kind, tasks) {
  return { kind, tasks, reason:reasons[kind] };
}

function secondaryRows(rows, candidates, prioritize) {
  const sections = [];
  for (const [kind, members] of rows) {
    if (kind === 'mode') {
      for (const task of members) sections.push(section(kind, [task]));
    } else if (kind === 'controls') {
      sections.push(...controlSections(members, candidates));
    } else {
      sections.push(section(kind, members));
    }
  }
  if (prioritize) {
    const order = ['mode','axes','controls','schedule','observations','history','maintenance'];
    sections.sort((a,b) => order.indexOf(a.kind) - order.indexOf(b.kind));
  }
  return sections;
}

// Only reorder a contiguous run of secondary rows. A placement depends on the
// preceding task, so its anchor must stay put even if that anchor is secondary.
export function planSections(group, tasks) {
  const kinds = tasks.map(kindOf);
  const singletons = () => tasks.map((task, i) => section(kinds[i], [task]));
  if (group.paired || group.columns || group.inline || group.groupedSignal ||
      tasks.some(t => ['media', 'position'].includes(t.pattern) ||
        (t.pattern === 'settings' && t.items.length !== 1))) return singletons();

  const primary = tasks.findIndex(t => t.priority === 'primary');
  const uniquePrimary = primary >= 0 && kinds.lastIndexOf('primary') === primary;
  const operation = tasks.some(t => t.pattern === 'operation');
  const movable = i => !['primary', 'standalone'].includes(kinds[i]) &&
    !tasks[i].placement && !tasks[i+1]?.placement && !(operation && kinds[i] === 'observations');
  const candidates = [];
  for (const task of tasks) {
    if (task.pattern !== 'settings' || task.items.length !== 1) continue;
    const match = axis(task.items[0]);
    if (match) candidates.push({ task, ...match });
  }
  const result = [];
  for (let i = 0; i < tasks.length;) {
    if (!movable(i)) {
      result.push(section(kinds[i], [tasks[i]]));
      i++;
      continue;
    }
    const start = i;
    const rows = new Map();
    while (i < tasks.length && movable(i) && sameScope(tasks[start].items[0], tasks[i].items[0])) {
      const kind = kinds[i];
      if (!rows.has(kind)) rows.set(kind, []);
      rows.get(kind).push(tasks[i]);
      i++;
    }
    const prioritize = uniquePrimary && start > primary &&
      tasks[primary].items.every(c => sameScope(c, tasks[start].items[0]));
    result.push(...secondaryRows(rows, candidates, prioritize));
  }
  // Verify the post-lightPresentation partition by reference. IDs can still
  // describe the original pre-merge task, especially for color channels.
  const remaining = new Set(tasks);
  for (const row of result) {
    for (const task of row.tasks) if (!remaining.delete(task)) return singletons();
  }
  if (remaining.size) return singletons();
  return result;
}
