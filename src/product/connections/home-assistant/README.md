# Home Assistant adapter

Flowthing renders the UI. This adapter maps HA entity contracts and observations;
it accepts only Flowthing commands and keeps service resolution private.

```js
import { createHomeAssistantSession } from './index.js';
const { connection, logout } = await createHomeAssistantSession({ url });
const unsubscribe = connection.subscribe(event => { /* status or full devices */ });
await connection.connect();
// Wait for status ready before execute({ deviceId, revision, command }).
connection.disconnect(); // retains the in-memory OAuth session
await logout(); // disconnects, clears memory, and revokes the OAuth tokens
unsubscribe();
```

The async browser factory returns `{connection, logout}`. It accepts optional
`client` dependency injection; otherwise it imports the installed official module.
`url` can be empty on the OAuth callback. `redirectUrl` defaults to the current
page, with `app=home-assistant` preserved/set and OAuth query parameters removed.
No external auth server is required. The official client handles authorization,
PKCE callback state and token refresh. Its PKCE verifier may use sessionStorage;
this adapter stores OAuth **tokens** only in a closure. Reloading intentionally
requires another authorization flow. `createHomeAssistantAuth({client, ...options})`
is the lower-level helper exposing `getAuth()`, `disconnect(connection)`, and
`logout(connection)`; injected token persistence callbacks are replaced by memory
save/load callbacks.

`createHomeAssistantConnection({auth, client})` uses the official module's
`createConnection({auth})`, `subscribeEntities`, and `callService`. `connect()`
resolves when its subscription is attached; a `ready` status follows the first
entity snapshot. Reconnect emits `syncing`, waits for the official subscription's
replacement snapshot, emits `devices`, then `ready`. A disconnect invalidates
availability but retains the last observed values as stale history. Explicit
disconnect clears the device list, closes the socket and removes
adapter listeners; subscribers opt out with the returned unsubscribe function.

`mapEntities(states)` consumes the official dictionary keyed by `entity_id`.
Only `cover.*` and `light.*` are mapped. IDs retain the entity ID. Cover features
1/2/4/8 permit open/close/set-position/stop; light dimming is declared through
supported color modes, never brightness observations or legacy feature bits.
Position and brightness are integer percent 0–100. Brightness observations use
`round(raw * 100 / 255)` and services use `round(percent * 255 / 100)`. These
mapper defaults present extent and brightness as `magnitude`, without inferring
intent from device names. No missing values/defaults
are invented. `unknown`/`unavailable` entities cannot accept commands. Spec
fingerprints serve as revisions; values and availability do not change them.

Receipts `{accepted:true, deviceId, revision, command}` confirm only HA's service
acceptance. Only entity subscription updates change observed values. Commands
are never retried. Client 9.8.1 has no `queue:false` option: immediately before the
synchronous callService submission, the adapter requires the public `connected`
flag. The pinned library only queues during suspension without a connected
socket; no await separates this check and submission. No private APIs are used.

## Verified sources

Verified against installed official `home-assistant-js-websocket` 9.8.1 README and
dist/auth.js, dist/commands.js, dist/connection.js, dist/entities.js, and these
official online sources during implementation:

- [Client API documentation](https://github.com/home-assistant/home-assistant-js-websocket#readme)
- [9.8.1 connection implementation](https://github.com/home-assistant/home-assistant-js-websocket/blob/9.8.1/lib/connection.ts)
- [Cover entity contract](https://developers.home-assistant.io/docs/core/entity/cover/)
- [Cover constants and feature flags](https://github.com/home-assistant/core/blob/dev/homeassistant/components/cover/const.py)
- [Light entity and color modes](https://developers.home-assistant.io/docs/core/entity/light/)

Tests use injected fake clients and official client code with a fake socket.
They do not authenticate to a real HA instance or verify physical hardware.
