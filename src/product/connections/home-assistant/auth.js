/** OAuth tokens live only in this helper's closure, never in local/session storage. */
export const createHomeAssistantAuth = ({ client, ...options }) => {
  if (typeof client?.getAuth !== 'function') throw new TypeError('The official Home Assistant client is required.');
  let tokens = null;
  let auth = null;
  let pending = null;
  let generation = 0;
  const helper = {
    getAuth() {
      if (auth) return Promise.resolve(auth);
      if (pending) return pending;
      const current = generation;
      const work = client.getAuth({
        ...options,
        // On the OAuth return trip there may be no URL input: the official client
        // restores it from OAuth state. Enforcing an undefined host rejects it.
        limitHassInstance: options.hassUrl !== undefined,
        loadTokens: async () => tokens ? structuredClone(tokens) : null,
        saveTokens: data => { if (current === generation) tokens = data ? structuredClone(data) : null; },
      }).then(result => {
        if (current !== generation) throw new Error('The authentication attempt was cancelled.');
        auth = result;
        return result;
      });
      pending = work.finally(() => { if (current === generation) pending = null; });
      return pending;
    },
    // Disconnect keeps the in-memory OAuth session for an intentional reconnect.
    disconnect(connection) { return connection?.disconnect(); },
    async logout(connection) {
      ++generation;
      const previousAuth = auth;
      auth = null;
      tokens = null;
      pending = null;
      try { await connection?.disconnect(); } finally {
        // Local tokens stay cleared even if server-side revocation fails.
        if (previousAuth) await previousAuth.revoke();
      }
    },
  };
  return helper;
};
