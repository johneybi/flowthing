// @ts-check
import { z } from 'zod';

export const CATALOG_VERSION = 'flowthing.catalog.v1';
export const BLUEPRINT_SCHEMA_VERSION = 'flowthing.blueprint.v1';
export const GROUPED_BLUEPRINT_VERSION = 'flowthing.blueprint.v2';
export const PRODUCT_BLUEPRINT_VERSION = 'flowthing.blueprint.v3';
export const identifierSchema = z.string().min(1).max(160).regex(/\S/);
export const scalarSchema = z.union([z.string(), z.number(), z.boolean()]);
export const optionSchema = z.union([
  z.string(), z.number(),
  z.strictObject({ value: scalarSchema, label: z.union([z.string(), z.number()]) }),
  z.strictObject({ value: z.union([z.string(), z.number()]) }),
]);
const display = { label: z.string().optional(), unit: z.string().optional() };
const numericProps = z.strictObject({
  valueKey: identifierSchema, ...display, min: z.number(), max: z.number(), step: z.number().positive(),
});
export const componentSchemas = Object.freeze({
  BinaryDeviceCard: z.strictObject({ valueKey: identifierSchema, statusKey: identifierSchema, label: z.string().optional() }),
  HorizontalSlider: numericProps,
  LinearSlider: numericProps,
  ChipGroup: z.strictObject({ valueKey: identifierSchema, label: z.string().optional(), options: z.array(optionSchema).min(1) }),
  ActionButton: z.strictObject({ actionKey: identifierSchema, label: z.string().min(1) }),
  Readout: z.strictObject({ valueKey: identifierSchema, ...display }),
});

// Execution meaning belongs to the trusted device manifest, never AI layout.
export const actionEffectSchema = z.discriminatedUnion('operation', [
  z.strictObject({ operation: z.literal('setMinimum'), targetCapability: identifierSchema }),
  z.strictObject({ operation: z.literal('setMaximum'), targetCapability: identifierSchema }),
  z.strictObject({ operation: z.literal('noop') }),
  z.strictObject({ operation: z.literal('simulate'), action: z.enum(['play', 'pause', 'stop', 'open', 'close', 'previous', 'next', 'start', 'resume', 'reset']) }),
]);
export const commandSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('set'), capabilityId: identifierSchema, value: scalarSchema }),
  z.strictObject({ type: z.literal('invoke'), capabilityId: identifierSchema }),
]);

// Legacy aliases are accepted at this boundary, then normalized once per compile.
export const deviceSpecSchema = z.looseObject({
  isOnline: z.boolean().optional(),
  notices: z.array(z.string()).optional(),
  device: z.string().optional(), deviceType: z.string().optional(), room: z.string().optional(),
  capabilities: z.array(z.looseObject({
    id: z.string().optional(), name: z.string().optional(), key: z.string().optional(),
    label: z.string().optional(), unit: z.string().optional(), type: z.string().optional(), kind: z.string().optional(),
    cluster: z.string().optional(), matterCluster: z.string().optional(), action: z.string().optional(),
    groupId: identifierSchema.optional(), groupLabel: z.string().optional(),
    role: identifierSchema.optional(), requiresPower: z.boolean().optional(),
    subject: identifierSchema.optional(), quantity: identifierSchema.optional(),
    observationId: identifierSchema.optional(),
    readOnly: z.boolean().optional(), readonly: z.boolean().optional(),
    min: z.number().optional(), max: z.number().optional(), step: z.number().positive().optional(),
    options: z.array(optionSchema).optional(), values: z.array(optionSchema).optional(),
    presentation: z.strictObject({ intent: z.enum(['numeric-value', 'magnitude', 'position', 'level']) }).optional(),
    command: actionEffectSchema.optional(), defaultValue: z.json().optional(), value: z.json().optional(),
  })).max(256),
});

/** @param {import('zod').ZodError} error @param {(string | number)[]} [prefix] */
export const schemaIssues = (error, prefix = []) => error.issues.map(issue => ({
  code: `SCHEMA_${issue.code.toUpperCase()}`,
  path: [...prefix, ...issue.path].map(String).join('.'),
  message: issue.message,
}));

const nonemptyText = z.string().min(1).regex(/\S/);
const slotSchema = z.enum(['summary', 'primaryControl', 'secondaryControl', 'actions', 'status']);
const legacyBlueprint = z.strictObject({
  schemaVersion: z.literal(BLUEPRINT_SCHEMA_VERSION), generator: nonemptyText,
  device: nonemptyText, room: nonemptyText,
  // Explanatory metadata only; it cannot grant permissions.
  capabilities: z.array(z.json()).optional(),
  sections: z.array(z.strictObject({
    id: slotSchema, title: nonemptyText,
    nodes: z.array(z.strictObject({
      id: identifierSchema,
      component: z.enum(['BinaryDeviceCard', 'HorizontalSlider', 'LinearSlider', 'ChipGroup', 'ActionButton', 'Readout']),
      pattern: z.enum(['Binary', 'Linear', 'State', 'Action', 'Info']),
      slot: slotSchema, sourceCapability: identifierSchema,
      props: z.record(z.string(), z.json()),
    })).max(256),
  })).max(5),
});

const group = z.strictObject({
  id: identifierSchema, label: z.string(),
  bindings: z.array(z.strictObject({ id: identifierSchema, role: identifierSchema })).min(1).max(256),
});
const groupedBlueprint = legacyBlueprint.extend({
  schemaVersion: z.literal(GROUPED_BLUEPRINT_VERSION),
  groups: z.array(group.extend({
    kind: z.enum(['light', 'climate', 'sensor', 'cover', 'speaker', 'fridge', 'washer', 'generic']),
  })).max(256),
});
const task = z.strictObject({
  pattern: z.enum(['compare', 'level', 'media', 'position', 'operation', 'metrics', 'settings']),
  ids: z.array(identifierSchema).min(1).max(256),
  primaryId: identifierSchema,
  observationId: identifierSchema.optional(),
  priority: z.enum(['primary', 'secondary']),
});
const productBlueprint = legacyBlueprint.extend({
  schemaVersion: z.literal(PRODUCT_BLUEPRINT_VERSION),
  groups: z.array(group.extend({
    layout: z.enum(['focus', 'compare', 'sequence']),
    tasks: z.array(task).min(1).max(256),
  })).min(1).max(256),
});
export const blueprintSchema = z.discriminatedUnion('schemaVersion', [legacyBlueprint, groupedBlueprint, productBlueprint]);
