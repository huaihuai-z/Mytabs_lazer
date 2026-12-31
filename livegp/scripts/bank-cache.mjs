// Used by the first page (before it has a controller) and embedded verbatim
// in the offline worker. Each URL contains the hash of the complete SF2.
export function bankCache(scope) {
  const name = "livegp-banks:" + scope;
  const legacy = "livegp:" + scope + ":";
  const match = { ignoreVary: true };
  // WebViews can expose CacheStorage but throw even on property access.
  const store = Promise.resolve().then(() => caches.open(name)).catch(() => null);
  let previous;
  async function migrate(url, size) {
    previous ??= caches.keys().then(keys => keys.filter(k => k.startsWith(legacy)));
    for (const key of await previous) {
      const old = await caches.match(url, { ...match, cacheName: key });
      if (!old?.ok) continue;
      const candidate = await old.blob();
      if (candidate.size === size) return candidate;
    }
  }
  async function part(url, size, required = false) {
    const cache = await store;
    if (!cache) {
      if (required) throw Error("Offline storage unavailable");
      return fetch(url);
    }
    const hit = await cache.match(url, match).catch(() => null);
    if (hit?.ok && hit.headers.get("Content-Length") === String(size)) return hit;
    // Migrate from an installed 1.0.x release in this scope. A stale or
    // incomplete part must never replace a good copy from another cache.
    let blob = await migrate(url, size).catch(() => null);
    if (!blob) {
      const response = await fetch(url);
      if (!response.ok) return response;
      blob = await response.blob();
      if (blob.size !== size) throw Error("Incomplete SoundFont part");
    }
    const headers = { "Content-Type": "application/octet-stream", "Content-Length": String(size) };
    try {
      await cache.put(url, new Response(blob, {headers}));
    } catch (err) {
      // Browsers with very little disk space can still play online.
      if (required) throw err;
    }
    return new Response(blob, {headers});
  }
  async function prune(allowed) {
    const cache = await store;
    if (!cache) return;
    for (const request of await cache.keys())
      if (!allowed.has(request.url)) await cache.delete(request, match);
  }
  return {part, prune};
}

