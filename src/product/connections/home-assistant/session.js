import { createHomeAssistantAuth } from './auth.js';
import { createHomeAssistantConnection } from './connection.js';

const oauthKeys = ['auth_callback', 'code', 'state'];
const appUrl = value => {
  const parsed = new URL(value);
  oauthKeys.forEach(key => parsed.searchParams.delete(key));
  parsed.searchParams.set('app', 'home-assistant');
  parsed.hash = '';
  return parsed.href;
};

/** Browser OAuth factory. Pass client to use fixtures instead of the official module. */
export const createHomeAssistantSession = async ({ url, client, redirectUrl, location = globalThis.location, history = globalThis.history } = {}) => {
  const officialClient = client ?? await import('home-assistant-js-websocket');
  let hassUrl;
  if (typeof url === 'string' && url.trim()) {
    const parsed = new URL(url.trim());
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password || parsed.search || parsed.hash) throw new TypeError('Enter a Home Assistant HTTP(S) URL without credentials, query, or fragment.');
    hassUrl = parsed.href.replace(/\/$/, '');
  }
  const target = appUrl(redirectUrl ?? location.href);
  const authentication = createHomeAssistantAuth({ client: officialClient, ...(hassUrl ? { hassUrl } : {}), redirectUrl: target });
  const auth = await authentication.getAuth();
  // The official getAuth reads the current query. Clean one-use OAuth parameters
  // only after it succeeds so reloads and subsequent sessions do not reuse codes.
  if (location?.href && new URL(location.href).searchParams.has('auth_callback')) history?.replaceState(null, '', appUrl(location.href));
  const connection = createHomeAssistantConnection({ auth, client: officialClient });
  return { connection, logout: () => authentication.logout(connection) };
};
