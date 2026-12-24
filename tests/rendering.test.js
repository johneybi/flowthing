import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { componentContracts } from '../src/product/assembly/componentContracts.js';
import { generateBlueprint } from '../src/product/assembly/generateBlueprint.js';
import { createInitialValues } from '../src/product/assembly/assemblyState.js';

test('validated blueprints render through every registered React adapter and invalid entry fails closed', async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'silent' });
  try {
    const { default: AssembledPreview } = await server.ssrLoadModule('/src/product/assembly/AssembledPreview.jsx');
    const { reactComponentAdapters, renderRegistryNode } = await server.ssrLoadModule('/src/product/assembly/componentAdapters.jsx');
    assert.deepEqual(Object.keys(reactComponentAdapters).sort(), Object.keys(componentContracts).sort());

    const trustedSpec = {
      device: 'Device', room: 'Living Room', capabilities: [
        { id: 'power', type: 'boolean', label: 'Power' },
        { id: 'position', type: 'range', min: 0, max: 100, label: 'Position', presentation: { intent: 'position' } },
        { id: 'brightness', type: 'range', min: 0, max: 100, label: 'Brightness' },
        { id: 'mode', type: 'enum', options: [{ value: 'auto', label: 'Automatic' }, { value: 'manual', label: 'Manual' }], label: 'Mode' },
        { id: 'open', type: 'action', label: 'Open' },
        { id: 'temperature', cluster: 'TemperatureMeasurement', type: 'number', label: 'Temperature' },
      ],
    };
    const blueprint = generateBlueprint(trustedSpec);
    const values = createInitialValues(blueprint, trustedSpec);
    assert.deepEqual(new Set(blueprint.sections.flatMap((section) => section.nodes.map((node) => node.component))), new Set(['BinaryDeviceCard', 'HorizontalSlider', 'LinearSlider', 'ChipGroup', 'ActionButton', 'Readout']));
    const html = renderToStaticMarkup(createElement(AssembledPreview, { blueprint, trustedSpec, values }));
    assert.match(html, /Living Room/);
    assert.match(html, /Power/);
    assert.match(html, /Position/);
    assert.match(html, /Brightness/);
    assert.match(html, /Automatic/);
    assert.match(html, /Open/);
    assert.match(html, /Temperature/);

    const unknownHtml = renderToStaticMarkup(createElement(AssembledPreview, { blueprint, trustedSpec, live: true }));
    assert.match(unknownHtml, /확인 중/);
    assert.doesNotMatch(unknownHtml, /role="slider"/);
    assert.doesNotMatch(unknownHtml, /aria-label="Power"/);
    const offlineHtml = renderToStaticMarkup(createElement(AssembledPreview, { blueprint, trustedSpec, values, live: true, disabled: true }));
    assert.match(offlineHtml, /aria-disabled="true"/);

    const invalidBlueprint = { ...blueprint, device: { unsafe: true }, sections: null };
    const invalidHtml = renderToStaticMarkup(createElement(AssembledPreview, { blueprint: invalidBlueprint, trustedSpec, values }));
    assert.match(invalidHtml, /role="alert"/);
    assert.match(invalidHtml, /Invalid assembly blueprint/);

    for (const mutate of [
      (candidate) => { candidate.sections[0].nodes[0].component = { toString: null }; },
      (candidate) => { candidate.sections[0].nodes[0].sourceCapability = { toString: null }; },
      (candidate) => {
        const stateNode = candidate.sections.flatMap((section) => section.nodes).find((node) => node.component === 'ChipGroup');
        stateNode.props.options[0].label = { toString: null };
      },
    ]) {
      const malformed = structuredClone(blueprint);
      mutate(malformed);
      let rejectedHtml;
      assert.doesNotThrow(() => {
        rejectedHtml = renderToStaticMarkup(createElement(AssembledPreview, { blueprint: malformed, trustedSpec, values }));
      });
      assert.match(rejectedHtml, /Invalid assembly blueprint/);
    }

    const inheritedAdapterHtml = renderToStaticMarkup(renderRegistryNode({ node: { component: 'toString' } }));
    assert.match(inheritedAdapterHtml, /Unregistered component/);
  } finally {
    await server.close();
  }
});
