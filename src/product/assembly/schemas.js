// @ts-check
import { z } from 'zod';

export const CATALOG_VERSION = 'flowthing.catalog.v1';
export const BLUEPRINT_SCHEMA_VERSION = 'flowthing.blueprint.v1';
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
]);
export const commandSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('set'), capabilityId: identifierSchema, value: scalarSchema }),
  z.strictObject({ type: z.literal('invoke'), capabilityId: identifierSchema }),
]);

// Legacy aliases are accepted at this boundary, then normalized once per compile.
export const deviceSpecSchema = z.looseObject({
  device: z.string().optional(), deviceType: z.string().optional(), room: z.string().optional(),
  capabilities: z.array(z.looseObject({
    id: z.string().optional(), name: z.string().optional(), key: z.string().optional(),
    label: z.string().optional(), unit: z.string().optional(), type: z.string().optional(), kind: z.string().optional(),
    cluster: z.string().optional(), matterCluster: z.string().optional(), action: z.string().optional(),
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
export const blueprintSchema = z.strictObject({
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
