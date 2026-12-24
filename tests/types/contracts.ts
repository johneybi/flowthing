import type { ComponentProps, Command } from '../../src/product/assembly/types';
const slider: ComponentProps<'LinearSlider'> = { valueKey: 'level', min: 0, max: 100, step: 1 };
// @ts-expect-error Schema-derived props reject text bounds.
const badSlider: ComponentProps<'LinearSlider'> = { valueKey: 'level', min: 'zero', max: 100, step: 1 };
// @ts-expect-error Commands cannot define their own execution targets.
const badCommand: Command = { type: 'invoke', capabilityId: 'open', targetCapability: 'sensor' };
void [slider, badSlider, badCommand];
