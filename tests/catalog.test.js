import test from 'node:test';
import assert from 'node:assert/strict';
import { exportCatalog, catalogPrompt } from '../src/product/assembly/catalog.js';
import { generateBlueprint } from '../src/product/assembly/generateBlueprint.js';
import { validateBlueprint } from '../src/product/assembly/validateBlueprint.js';

test('one catalog exports machine schemas and AI instructions for every component', () => {
  const catalog = exportCatalog();
  assert.equal(Object.keys(catalog.components).length, 6);
  assert.equal(catalog.components.LinearSlider.props.properties.max.type, 'number');
  assert.equal(catalog.components.LinearSlider.props.additionalProperties, false);
  assert.match(catalogPrompt(), /trusted-device semantic validation/);
  assert.match(catalogPrompt(), /LinearSlider/);
  assert.deepEqual(catalog.deviceSpec.properties.capabilities.items.properties.presentation.properties.intent.enum, ['numeric-value', 'magnitude', 'position', 'level']);
  assert.match(catalogPrompt(), /rather than guessing from names/);
});

test('unknown props are rejected structurally while device bounds remain a semantic check', () => {
  const spec = { capabilities: [{ id: 'level', type: 'range', min: 0, max: 10 }] };
  const b = generateBlueprint(spec);
  b.sections[0].nodes[0].props.onClick = 'arbitrary code';
  let result = validateBlueprint(b, spec);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.code === 'SCHEMA_UNRECOGNIZED_KEYS' && e.path.endsWith('props')));
  delete b.sections[0].nodes[0].props.onClick;
  b.sections[0].nodes[0].props.max = 100;
  result = validateBlueprint(b, spec);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.message.includes('trusted')));
});
