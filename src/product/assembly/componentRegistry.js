// Compatibility exports. Pure contracts are independent from React renderer adapters.
export {
  CONTROL_PATTERNS,
  componentContracts as componentRegistry,
  registryByPattern,
  getComponentContract as getRegistryEntry,
  selectComponentId,
} from './componentContracts.js';
