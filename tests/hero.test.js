import test from 'node:test';
import assert from 'node:assert/strict';
import { heroFrame, heroSpec } from '../src/site/components/assemblyHeroModel.js';

test('hero starts with a real validated power-only blueprint', () => {
  const frame = heroFrame(0);
  assert.equal(frame.phase, 'ready');
  assert.equal(frame.sourceAdded, false);
  assert.deepEqual(frame.nodes.map(node => node.component), ['BinaryDeviceCard']);
  assert.equal(frame.validation.ok, true);
});
test('source then mapping precede the rendered control', () => {
  assert.equal(heroFrame(.2).sourceAdded, true);
  assert.equal(heroFrame(.5).phase, 'mapping');
  assert.equal(heroFrame(.5).nodes.length, 1);
  const frame = heroFrame(1);
  assert.equal(frame.validation.ok, true);
  assert.deepEqual(frame.nodes.map(node => node.component), ['BinaryDeviceCard', 'LinearSlider']);
  assert.equal(frame.nodes[1].props.min, 0);
  assert.equal(frame.nodes[1].props.max, 100);
  assert.equal(frame.nodes[1].slot, 'primaryControl');
});
test('timeline can be scrubbed backwards without stale nodes', () => {
  for (const value of [1, .8, .5, .2, 0, 1, 0]) {
    assert.equal(heroFrame(value).nodes.length, value >= .72 ? 2 : 1);
  }
  assert.equal(heroFrame(-1).phase, 'ready');
  assert.equal(heroFrame(9).nodes.length, 2);
  assert.equal(heroFrame(NaN).nodes.length, 1);
  assert.equal(heroSpec(true).capabilities[1].defaultValue, 60);
});
