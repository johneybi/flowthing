import test from 'node:test';
import assert from 'node:assert/strict';
import { compileDeviceSpec } from '../src/product/assembly/compileDeviceSpec.js';
import { derivePanelState } from '../src/product/assembly/derivePanelState.js';
import { lightPresentation } from '../src/product/assembly/lightPresentation.js';
import { planSections } from '../src/product/assembly/sectionPlan.js';

const level = { type:'range', role:'brightness', label:'밝기', min:0, max:100, step:1, unit:'%', value:50 };
const toggle = label => ({ type:'switch', role:'auxiliary', label, value:false });
const choice = { type:'enum', role:'fanMode', label:'풍량', options:['낮음','높음'], value:'낮음' };
const timer = { ...level, role:'timer', label:'예약 시간', unit:'min' };
const reading = (role, label) => ({ type:'sensor', role, label, value:12 });

function bind(...caps) {
  const capabilities = caps.map((cap, i) => ({ id:String(i), ...cap }));
  const compiled = compileDeviceSpec({ device:'A', capabilities });
  const [group] = derivePanelState({ ...compiled, values:compiled.initial }).sections;
  return { group, tasks:lightPresentation(group.tasks) };
}

function check(group, tasks) {
  const before = structuredClone(tasks);
  const sections = planSections(group, tasks);
  assert.deepEqual(tasks, before);
  const flat = sections.flatMap(s => s.tasks);
  assert.equal(flat.length, tasks.length);
  for (const task of tasks) assert.equal(flat.filter(t => t === task).length, 1);
  assert.ok(sections.every(s => s.tasks.length && s.reason));
  return sections;
}

test('one fan choice follows the primary and separated switches and timers stay independent', () => {
  const { group, tasks } = bind(level, toggle('알림음'), timer, choice, toggle('표시등'),
    { ...toggle('예약 사용'), role:'schedule' }, reading('remainingTime','남은 시간'));
  const order = ['밝기','알림음','예약 시간','남은 시간','표시등','풍량','예약 사용'];
  const rows = order.map(label => tasks.find(t => t.primary.label === label));
  const plan = check(group, rows);
  assert.deepEqual(plan.map(s => s.kind), ['primary','mode','controls','schedule','observations']);
  assert.deepEqual(plan[2].tasks, [rows[1],rows[4]]);
  assert.deepEqual(plan[3].tasks, [rows[2],rows[6]]);
});

test('unique perpendicular switches keep labels, values and separate bindings across permutations', () => {
  for (const [a,b,title] of [['좌우 이동','상하 이동','이동'], ['Horizontal Tilt','Vertical Tilt','Tilt'],
    ['가로펼침','세로펼침','펼침'], ['안쪽 수평 기울임','안쪽 수직 기울임','안쪽 기울임']]) {
    const { group, tasks } = bind(level, toggle(a), toggle('상태등'), { ...toggle(b), value:true });
    for (const order of [tasks, [tasks[0], ...tasks.slice(1).reverse()]]) {
      const plan = check(group, order);
      assert.deepEqual(plan.map(s => s.kind), ['primary','axes','controls']);
      assert.equal(plan[1].title, title);
      assert.deepEqual(plan[1].tasks.map(t => t.primary.label), [a,b]);
      assert.deepEqual(plan[1].tasks.map(t => t.primary.value).sort(), [false,true]);
    }
  }
});

test('separate endpoint bindings and legacy settings preserve their exact positions', () => {
  const caps = [level, toggle('상하 이동'), timer, toggle('좌우 이동')];
  const { group, tasks } = bind(...caps);
  const [main,vertical,schedule,horizontal] = caps.map(cap => tasks.find(t => t.primary.label === cap.label));
  function at(task, endpointId) {
    const primary = { ...task.primary, source:{ endpointId } };
    return { ...task, primary, items:[primary] };
  }
  const split = [main, at(vertical,1), schedule, at(horizontal,2)];
  const legacy = { ...vertical, items:[vertical.primary, horizontal.primary],
    ids:[...vertical.ids,...horizontal.ids], purposes:[...vertical.purposes,...horizontal.purposes] };
  for (const rows of [split, [main,schedule,legacy]]) {
    const sections = check(group, rows);
    assert.deepEqual(sections.flatMap(s => s.tasks), rows);
    assert.ok(!sections.some(s => s.kind === 'axes'));
  }
});

test('prioritize the only mode, directional pair and settings over earlier support rows', () => {
  const caps = [level, reading('history','주간 합계'), timer, toggle('상하 이동'), toggle('버튼음'),
    toggle('좌우 이동'), choice];
  const { group, tasks } = bind(...caps);
  const rows = caps.map(cap => tasks.find(t => t.primary.label === cap.label));
  assert.deepEqual(check(group,rows).map(s => s.kind),
    ['primary','mode','axes','controls','schedule','history']);
});

test('an operation retains adjacent readings and any explicitly placed context', () => {
  const { group, tasks } = bind(level, reading('remainingTime','남은 시간'), choice, timer);
  const main = { ...tasks[0], pattern:'operation' };
  const readingTask = tasks.find(t => t.pattern === 'metrics');
  const mode = tasks.find(t => t.primary.role === 'fanMode');
  const schedule = tasks.find(t => t.primary.role === 'timer');
  for (const placement of [undefined, 'process-context']) {
    const rows = [main, {...readingTask, placement}, schedule, mode];
    const plan = check(group, rows);
    assert.deepEqual(plan.slice(0,2).flatMap(s => s.tasks), rows.slice(0,2));
  }
});

test('ambiguous, conflicting and unlabelled switches supply no axis relationship', () => {
  const a = toggle('좌우 이동'), b = toggle('상하 이동');
  for (const caps of [
    [a,b,a], [a,a], [a,toggle('상하 이동 금지')], [a,toggle('상하 이동 속도')],
    [toggle('기능 A'),toggle('기능 B')], [a,{...b,readOnly:true}],
    [{...a,subject:'front'}, {...b,subject:'rear'}],
    [{...a,id:a.label}, {...b,id:b.label}],
  ]) {
    const { group, tasks } = bind(level, ...caps);
    assert.ok(!check(group,tasks).some(s => s.kind === 'axes'));
  }
});

test('keep instantaneous, historical and supply tiers distinct without splitting a mixed task', () => {
  const live = reading('humidity','습도'), past = reading('energyUsage','오늘 사용량');
  const supply = reading('battery','배터리');
  for (const [caps, kind] of [[[live],'observations'], [[past],'history'], [[supply],'maintenance'],
    [[past,supply],'standalone'], [[reading('timer','예약 시간')],'standalone']]) {
    const { group, tasks } = bind(level, ...caps);
    assert.deepEqual(check(group,tasks).map(s => s.kind), ['primary',kind]);
  }
});

test('protect anchors, correction rows, transport and paired layouts from reordering', () => {
  const { group, tasks } = bind(level, toggle('알림음'), timer, choice, toggle('완료음'));
  const [main, first, duration, mode, last] = [level, toggle('알림음'), timer, choice, toggle('완료음')]
    .map(cap => tasks.find(t => t.primary.label === cap.label));
  for (const changes of [{ placement:'process-context' }, { attention:true }, { reason:'attention' },
    { pattern:'compare' }, { pattern:'operation' }, { pattern:'media' }, { pattern:'position' },
    { priority:'primary' }]) {
    const order = [main,first,{...duration,...changes},mode,last];
    assert.deepEqual(check(group,order).flatMap(s => s.tasks), order);
  }
  const order = [main,first,duration,mode,last];
  assert.deepEqual(check({...group,paired:true}, order).flatMap(s => s.tasks),order);
});

test('merged color bindings remain on the exact display task', () => {
  const { group, tasks } = bind(level, { ...level, role:'colorTemperature', label:'색온도',
    unit:'K', min:2000, max:6000, value:4000 }, toggle('상태등'));
  const [main] = check(group,tasks);
  assert.equal(main.kind,'primary');
  assert.equal(main.tasks[0].colors.length,1);
});
