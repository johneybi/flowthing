import type { z } from 'zod';
import type { componentSchemas, commandSchema, deviceSpecSchema } from './schemas.js';
import type { ReactNode } from 'react';

export type ComponentId = keyof typeof componentSchemas;
export type ComponentProps<K extends ComponentId> = z.infer<(typeof componentSchemas)[K]>;
export type Command = z.infer<typeof commandSchema>;
export type DeviceSpec = z.infer<typeof deviceSpecSchema>;
export type AdapterContext<K extends ComponentId> = {
  node: { component: K; props: ComponentProps<K> };
  deviceName: string;
  currentValue: string | number | boolean | undefined;
  onChange: (key: string, value: string | number | boolean) => void;
  onAction: (key: string, label: string) => void;
  compact?: boolean;
  live?: boolean;
  disabled?: boolean;
};
export type AdapterRegistry = { [K in ComponentId]: (context: AdapterContext<K>) => ReactNode };
