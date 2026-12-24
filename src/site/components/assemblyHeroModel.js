import { generateBlueprint } from '../../product/assembly/generateBlueprint.js';
import { validateBlueprint } from '../../product/assembly/validateBlueprint.js';

export function heroSpec(brightness) {
  return {
    device: 'Light', room: 'Living Room',
    capabilities: [
      { id: 'power', type: 'boolean' },
      ...(brightness ? [{ id: 'brightness', type: 'range', min: 0, max: 100, unit: '%', defaultValue: 60 }] : []),
    ],
  };
}

export function heroFrame(progress) {
  const value = Math.min(1, Math.max(0, Number(progress) || 0));
  const sourceAdded = value >= .12;
  const assembled = value >= .72;
  const spec = heroSpec(assembled);
  const blueprint = generateBlueprint(spec);
  return {
    sourceAdded, assembled,
    phase: value === 0 ? 'ready' : value < .36 ? 'spec' : value < .72 ? 'mapping' : 'rendered',
    blueprint, validation: validateBlueprint(blueprint, spec),
    nodes: blueprint.sections.flatMap(section => section.nodes),
  };
}
