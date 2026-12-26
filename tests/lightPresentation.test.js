import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { lightChannels } from '../src/product/assembly/lightPresentation.js';
import { colorModes } from '../src/product/assembly/matter.js';
import { outsideRange } from '../src/product/assembly/taskFacts.js';

const [hueMode, coordinateMode, temperatureMode] = colorModes;
const mode = { id:'report', role:'colorMode', label:'색상 모드', value:temperatureMode };
const white = { id:'white', role:'colorTemperature', label:'색온도', value:4100, unit:'K',
  pattern:'Linear', min:2000, max:6500, step:100, accessibleName:'색온도' };
const hue = { id:'angle', role:'hue', label:'색상', value:0, unit:'°',
  pattern:'Linear', min:0, max:360, step:1, accessibleName:'색상' };
const saturation = { ...hue, id:'depth', role:'saturation', label:'채도', accessibleName:'채도', max:100, value:46, unit:'%' };

test('a matching single channel needs no badge, but other reports stay visible', () => {
  const single = lightChannels([white, mode]);
  assert.equal(single.needsMode, false);
  assert.equal(single.valueLabel(white), null);
  const saved = { ...white, off:true };
  const off = lightChannels([saved, { ...mode, off:true }]);
  assert.equal(off.needsMode, false);
  assert.equal(off.valueLabel(saved), '저장값');
  assert.equal(lightChannels([white]).valueLabel(white), null);
  for (const value of [coordinateMode, hueMode]) {
    const different = lightChannels([white, { ...mode, value }]);
    assert.equal(different.needsMode, true);
    assert.equal(different.valueLabel(white), '저장값');
  }
  for (const report of [{ stale:true }, { offline:true }, { value:null }, { value:'?' }]) {
    const unknown = lightChannels([white, { ...mode, ...report }]);
    assert.equal(unknown.active, null);
    assert.equal(unknown.needsMode, true);
    assert.equal(unknown.valueLabel(white), '설정값');
  }
});

test('only a reported channel is applied, including zero values and partial color support', () => {
  const colors = [saturation, white, hue];
  const channels = lightChannels([...colors, { ...mode, value:hueMode }]);
  assert.deepEqual(channels.rgb, [hue, saturation]);
  assert.deepEqual(colors.map(channels.valueLabel), ['적용 중', '저장값', '적용 중']);
  assert.equal(channels.valueLabel({ ...hue, stale:true }), '마지막 값');
  assert.equal(channels.valueLabel({ ...white, value:9999 }), null);
  assert.equal(lightChannels(colors).active, null);
  assert.equal(lightChannels(colors).valueLabel(hue), '설정값');
  const off = lightChannels([...colors, { ...mode, off:true }]);
  assert.equal(off.active, null);
  assert.deepEqual(colors.map(off.valueLabel), ['저장값', '저장값', '저장값']);
  assert.equal(lightChannels([mode, white, saturation]).both, true);
});

test('light controls render directly by default and preserve readings and notices in compact circuits', async t => {
  const server = await createServer({
    configFile:false, esbuild:{ jsx:'automatic' }, optimizeDeps:{ noDiscovery:true },
    server: { middlewareMode:true, watch:null, ws:false }, appType:'custom', logLevel:'silent',
  });
  t.after(() => server.close());
  const { default: createLightControls } = await server.ssrLoadModule('/src/product/assembly/LightControls.jsx');
  const { LightColors, Level } = createLightControls({
    display: cap => String(cap.value) + (cap.unit ?? ''),
    EditableValue: ({ children }) => children,
    Measurement: ({ cap }) => String(cap.value),
    Notice: ({ cap }) => outsideRange(cap, cap.value) ? '범위 오류' : cap.feedback?.message || cap.reason || null,
    Setting: () => 'setting',
    Range: () => 'range',
  });
  const render = (component, props) => renderToStaticMarkup(createElement(component, props));
  const colors = [mode, white, hue, saturation];
  const direct = render(LightColors, { colors, circuit:true });
  assert.doesNotMatch(direct, /aria-expanded/);
  assert.match(direct, /type="range"/);
  // The pressed chip and applied value agree. Reserve the two labels for
  // cases where the editor differs from the report or it is unavailable.
  assert.match(direct, /적용 중/);
  assert.match(direct, /aria-pressed="true"[^>]*>색온도/);
  assert.doesNotMatch(direct, /편집 · 색온도/);
  const unknown = render(LightColors,{colors:[white,hue,saturation]});
  assert.match(unknown,/적용 미확인/);
  assert.match(unknown,/편집 · 색온도/);
  assert.doesNotMatch(render(LightColors, { colors:[mode, white] }), /적용|편집|저장값/);
  const blocked = render(LightColors, { colors:[{ ...white, reason:'잠김' }] });
  assert.match(blocked, /<input[^>]*disabled/);
  assert.doesNotMatch(render(LightColors, { colors:[{ ...white, readOnly:true }] }), /type="range"/);

  const compact = render(LightColors, { compactChannels:true, colors:[
    mode, { ...white, reason:'조절 잠김' }, { ...hue, feedback:{ message:'변경 실패' } },
    { ...saturation, value:112 },
  ] });
  assert.match(compact, /<button type="button"[^>]*aria-expanded="false"/);
  const target = compact.match(/aria-controls="([^"]+)"/)[1];
  assert.ok(compact.includes('id="' + target + '"'));
  assert.doesNotMatch(compact, /type="range"/);
  for (const text of ['적용 중', '4100K', '저장값', '0°', '112%', '조절 잠김', '변경 실패', '범위 오류']) {
    assert.ok(compact.includes(text), text);
  }
  assert.match(render(LightColors, { colors:[white], compactChannels:true }), /aria-expanded="false"/);

  const brightness = { ...hue, role:'brightness', label:'밝기', value:50, max:100 };
  for (const props of [{}, { compact:true }, { paired:true }, { cap:{ ...brightness, readOnly:true } },
    { cap:{ ...brightness, value:null } }]) {
    const html = render(Level, { cap:brightness, ...props, aside:createElement('span', null, '조도') });
    assert.equal(html.match(/조도/g)?.length, 1);
    if (html.includes('밝게')) assert.ok(html.indexOf('조도') < html.indexOf('밝게'));
  }
});
