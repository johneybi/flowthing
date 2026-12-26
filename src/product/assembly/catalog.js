import { z } from 'zod';
import { componentContracts } from './componentContracts.js';
import { CATALOG_VERSION, BLUEPRINT_SCHEMA_VERSION, PRODUCT_BLUEPRINT_VERSION, deviceSpecSchema, commandSchema, blueprintSchema } from './schemas.js';

// Export on demand; do not ship generated JSON copies that can drift from code.
export const exportCatalog = () => ({
  catalogVersion: CATALOG_VERSION,
  blueprintVersion: BLUEPRINT_SCHEMA_VERSION,
  productBlueprintVersion: PRODUCT_BLUEPRINT_VERSION,
  deviceSpec: z.toJSONSchema(deviceSpecSchema),
  blueprint: z.toJSONSchema(blueprintSchema),
  command: z.toJSONSchema(commandSchema),
  components: Object.fromEntries(Object.entries(componentContracts).map(([id, contract]) => [id, {
    pattern: contract.pattern, slots: contract.slots, writable: contract.writable,
    description: contract.description, props: z.toJSONSchema(contract.propsSchema),
  }])),
});
export const catalogPrompt = () => [
  'Compose a Flowthing blueprint using only the catalog below.',
  'Device capabilities, write permissions, action effects, bounds and option labels are supplied by the trusted host. Never invent or override them.',
  'Represent each capability exactly once in an allowed slot. Do not execute commands during generation.',
  'For a device screen, use compileDeviceSpec(input). It derives v3 tasks from the source. Preserve labels, units and endpoint bindings. Never pair values by unit alone.',
  'For numeric controls, honor explicit presentation.intent: magnitude uses HorizontalSlider (filled extent); numeric-value uses LinearSlider (target value). Legacy position/level aliases remain supported. Without an intent, use LinearSlider rather than guessing from names. Presentation never changes permissions or bounds.',
  'All output requires structural AND trusted-device semantic validation before rendering.',
  JSON.stringify(exportCatalog()),
].join('\n');
