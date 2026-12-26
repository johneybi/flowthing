import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { compileDeviceSpec } from '../src/product/assembly/compileDeviceSpec.js';
import { derivePanelState } from '../src/product/assembly/derivePanelState.js';
import { describePresentation } from '../src/product/assembly/productPresentation.js';

const cases = JSON.parse(readFileSync(new URL('./fixtures/home-secondary-pairs.json', import.meta.url)));
const render = (compiled, props) => describePresentation(derivePanelState({
  ...compiled, values:compiled.initial, ...props,
}));

test('sections preserve the spec and expose only original writable IDs across home device variants', () => {
  for (const {id, spec} of cases) {
    const compiled = compileDeviceSpec(spec);
    const {presentation, controls} = compiled.mapping;
    assert.deepEqual(render(compiled), presentation, id);
    const regions = presentation.flatMap(s => s.regions);
    const power = presentation.flatMap(s => s.power ? [s.power.id] : []);
    const ids = [...power,...regions.flatMap(r => r.ids)];
    assert.deepEqual(ids.sort(), compiled.spec.capabilities.map(c => c.id).sort(), id);
    for (const ref of regions.flatMap(r => r.references)) assert.ok(ids.includes(ref), id);
    for (const target of regions.flatMap(r => r.writableIds)) {
      const control = controls.find(c => c.id === target);
      assert.ok(control && control.permission !== 'read-only', id);
    }
    assert.deepEqual(render(compiled, {spec:{...compiled.spec,isOnline:false}})
      .flatMap(s => s.regions.flatMap(r => r.ids)).sort(), regions.flatMap(r => r.ids).sort(), id);
  }
});

test('a failed switch or timer stays in its original region after reordering and relabeling the device', () => {
  const {spec} = cases.find(c => c.id === '11b');
  const shuffled = spec.capabilities.map((cap, i) => ({...cap, id:'item-'+i})).reverse();
  for (const capabilities of [spec.capabilities, shuffled]) {
    const compiled = compileDeviceSpec({device:'Unit', capabilities});
    const initial = render(compiled);
    const {regions} = initial[0];
    assert.equal(regions.find(r => r.kind === 'axes').writableIds.length, 2);
    assert.ok(regions.some(r => r.disclosure === 'timer'));
    for (const region of regions.filter(r => ['schedule','axes'].includes(r.kind))) {
      for (const id of region.ids) {
        const failed = render(compiled, {feedback:{id, status:'failed', message:'전송 실패'}});
        assert.deepEqual(failed, initial);
      }
    }
  }
});

test('an explicit observation accepts a missing qualifier while conflicting subjects remain separate', () => {
  const {spec} = cases.find(c => c.id === '10a');
  const change = patch => compileDeviceSpec({...spec, capabilities:spec.capabilities.map(c => {
    if (!c.observationId) return c;
    const target = {...c, ...patch};
    if (!target.observationId) delete target.observationId;
    return target;
  })}).mapping.decisions[0].links;
  assert.equal(change({})[0].evidence, 'declared');
  assert.deepEqual(change({label:'외부 설정 온도'}), []);
  assert.deepEqual(change({observationId:undefined}), []);
});
