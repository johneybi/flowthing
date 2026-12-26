import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { compileDeviceSpec } from '../src/product/assembly/compileDeviceSpec.js';
import { createCommandRuntime } from '../src/product/assembly/commandRuntime.js';

const cases = JSON.parse(readFileSync(new URL('./fixtures/home-device-pairs.json', import.meta.url), 'utf8'));

// Change identifiers and order together while preserving explicit references.
// The protocol defines its own numeric field identifiers.
function permute(spec) {
  const copy = structuredClone(spec);
  if (copy.capabilities) {
    copy.device = 'X';
    const ids = new Map(copy.capabilities.map((c,i) => [c.id,'field'+(100-i)]));
    for (const cap of copy.capabilities.reverse()) {
      cap.id = ids.get(cap.id);
      if (cap.observationId) cap.observationId = ids.get(cap.observationId);
    }
  } else {
    copy.deviceName = 'X';
    for (const endpoint of copy.endpoints) endpoint.clusters.reverse();
  }
  return copy;
}

function principal({mapping}) {
  return mapping.presentation.map(zone => ({
    power:zone.power?.component,
    component:zone.tasks[0]?.component,
    role:mapping.controls.find(c => c.id === zone.tasks[0]?.focus)?.role,
  }));
}

for (const { id, spec:input, goal, act } of cases) {
  test(id+' '+goal, async () => {
    const built = compileDeviceSpec(input);
    const {spec, blueprint} = built;
    assert.deepEqual(principal(compileDeviceSpec(permute(input))),principal(built));
    const cap = spec.capabilities.find(c => act.id ? c.id === act.id : c.role === act.role);
    assert.ok(cap);
    const capabilityId = cap.id;
    let online = false;
    const runtime = createCommandRuntime({trustedSpec:spec,blueprint,isOnline:()=>online});
    const command = act.next ? {type:'invoke',capabilityId} : {type:'set',capabilityId,value:act.value ?? 0};
    try {
      const initial = runtime.getValues();
      assert.equal((await runtime.dispatch(command)).status,'failed');
      assert.deepEqual(runtime.getValues(),initial);
      online = true;
      if (act.read) {
        assert.equal(built.mapping.controls.find(c=>c.id===capabilityId).permission,'read-only');
        assert.equal((await runtime.dispatch(command)).status,'failed');
        assert.deepEqual(runtime.getValues(),initial);
      } else if (act.next) {
        assert.equal((await runtime.dispatch(command)).status,'succeeded');
        const process = spec.capabilities.find(c=>c.role==='operationState');
        assert.deepEqual(runtime.getValues(),{...initial,[process.id]:'일시 정지'});
        assert.equal((await runtime.dispatch({type:'invoke',capabilityId:act.next})).status,'succeeded');
        assert.deepEqual(runtime.getValues(),initial);
      } else {
        assert.equal((await runtime.dispatch(command)).status,'succeeded');
        assert.deepEqual(runtime.getValues(),{...initial,[capabilityId]:act.value});
      }
    } finally {
      runtime.dispose();
    }
  });
}
