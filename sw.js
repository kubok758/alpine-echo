/* Alpine Echo · self-contained offline release. No analytics, account data or world saves are cached here.
 * Update with every public asset change. To refresh the integrity table and cache version from the release root:
 * python3 -c 'import json,pathlib,hashlib,base64,re; p=pathlib.Path("sw.js"); s=p.read_text(); h=lambda b:hashlib.sha256(b).digest(); a=json.loads(re.search(r"const DIGESTS = (\{.*?\});",s,re.S)[1]); a={k:base64.b64encode(h(pathlib.Path(k).read_bytes())).decode() for k in a}; t=json.dumps(a,indent=2,ensure_ascii=False); s=re.sub(r"const DIGESTS = \{.*?\};","const DIGESTS = "+t+";",s,flags=re.S); p.write_text(re.sub(r"const VERSION = \x22[0-9a-f]{16}\x22;","const VERSION = "+json.dumps(h(t.encode()).hex()[:16])+";",s))'
 * For new files, add each relative path to DIGESTS before running that command. Bump CACHE_FORMAT for SW-only storage changes.
 */
'use strict';
const CACHE_FORMAT = 'v1';
const VERSION = "c0c0ba8bc145e3d9";
const DIGESTS = {
  "assets/materials/albedo-1024.webp": "4KPQTdunsELFsSa7cYZWFAf8erKd8wYoHC6E3sueIaY=",
  "assets/materials/albedo-128.webp": "okuAVai01usfekLUHPxgvZSp/9tFq83cuvGUwE8NU8I=",
  "assets/materials/albedo-256.webp": "Nxxhjupi5kflYbw01MC9OS84H7IeQoT6fpNQnTlM+Xk=",
  "assets/materials/albedo-512.webp": "GbYo2Pci/H4ltkBAyvr4bxMJBXwnI+VS0nPEvBKvfRk=",
  "assets/materials/botanics.webp": "cY//QeWXB1ZLaIn4U4ofLFdHnjNsO8aDUgnLkXRY6A4=",
  "assets/materials/cloud-field.jpg": "fFLbTEFGIze3jW9DHCBmLza8Pt+7QJU9J/RVzseBjc4=",
  "assets/materials/surface-1024.webp": "/uiKezBDJoPHTzaparfcUiGKE9fsGtIecEF0DsDepb0=",
  "assets/materials/surface-128.webp": "3KaV1EiCJrNU+9B/czENjDj906ndamlJxChyeRMgNcE=",
  "assets/materials/surface-256.webp": "ltjPotQeKd7Dibb+d1ayw5K8hgnX2zVpxt1rcxqfbQY=",
  "assets/materials/surface-512.webp": "xIUbrk6NLAfB4bXLEd7Q42r5y7TPsWJG9rh0lmVP5I8=",
  "audio.mjs": "dri3o45nvKJAYvq9MtlbvfBQ2g/52rftu5wELimONoA=",
  "cpu-render.mjs": "ySE9cGHSZolPO92Re9IPdyQihfPyq52GlR8XLsrGSgY=",
  "game.mjs": "KHLrcON9hDoYS8dVoye7HaTqLOhraHFZZragSaEMnmA=",
  "gfx/backends.mjs": "WsIsYMjcwyJ+RlytpYtIHHWiKndpRoOqH8H8iqboIAE=",
  "gfx/kernels.mjs": "zydqgilNeGyfdxPl6rdyo+okaVcI/JElfO73dwg4AxE=",
  "icon-180.png": "NiMS748eE2+zLPIuQO3UL52vvxtCWbaeGQwSdoAGcrU=",
  "icon-192.png": "buLv5JGwToVCsIaUF+2DZGFZFKoVCsI6u2NnsY5gXvo=",
  "icon-512.png": "hk6ggVuqa6K8xiDGBbQpY1aHEr3XUCxnP1qnCEZ8N9M=",
  "icon-maskable-512.png": "pBByhngefW5NKM4/FhTtt69HZAO0uZy8kLM5gncMs7M=",
  "index.html": "XsP3sTokOQsC1NZ5HVMNyhAFecFLjp8p85a+dU2Dw3Y=",
  "main.mjs": "j+3p5g5i3xfp72g9JErYXbTOqU99qEKbL0GQiAV8nqA=",
  "manifest.webmanifest": "FgZJINh/G533Yusr3GsBrkdyD6BTFLwxRlfYu1HeSVA=",
  "materials.mjs": "pJ3+LnAvw7KflDc4rxH8y7h44VY8Z0uuxOgcrB8t+/0=",
  "pwa.mjs": "lDVVK3JOF/5/kB6DsCX88EHPbMnJc1WQoCvjxjDny9w=",
  "render.mjs": "QOwr9gyTYserJEsnNthkTE/I+ZigFpDbQYgWlmuXiTA=",
  "save.mjs": "DyNSae5dIsG9+MXAGKYIgWh6aSB6py337uecxmNIRSo=",
  "settings.mjs": "NHhiBsR+vUTj3nw7VpWUNvedWzBsWmHdgqK/cr/VCKM=",
  "stream.mjs": "qSh4dYb33QtKCBE9a5D5MXPdM9W2dpPl+gwzc66Dx+A=",
  "ui.css": "1jAXXjF4G2TXk1FvqUZbtLhzG0zJODzmAZuA4g0/0eY=",
  "ui.mjs": "wDi8EUZ5bK6T9/TDFq9jhvKYrkolIjLjfjx/FLgiOLM=",
  "world-worker.mjs": "7Nv8i3iCkC4JtSuAvQSydtcOtUsIA16s58c8LBW9s0A=",
  "world.mjs": "FaYkaYSFDyJcTgp9wULkr9vEN9NbWtyo/A6iQSaRZns="
};
const scope = new URL(self.registration.scope);
const prefix = 'alpine-echo::' + scope.href + '::';
const current = prefix + CACHE_FORMAT + '::' + VERSION;
const entries = new Map(Object.entries(DIGESTS).map(([path,hash])=>[new URL(path,scope).href,hash]));
const home = new URL('index.html',scope).href;
const releaseRequest = url => new Request(url, {mode:'same-origin',credentials:'same-origin',cache:'reload',redirect:'error',integrity:'sha256-'+entries.get(url)});

self.addEventListener('install', event => {
  // Cache.addAll commits as one batch. A quota error, truncated download or mixed CDN release leaves the previous install untouched.
  // No skipWaiting(): keep the active gameplay session and its modules on a single coherent release.
  event.waitUntil((async () => {
    const cache = await caches.open(current);
    await cache.addAll([...entries.keys()].map(releaseRequest));
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    // Browsers activate an update after previous controlled clients have closed. Never touch other projects on this origin.
    await Promise.all((await caches.keys()).filter(name => name.startsWith(prefix) && name !== current).map(name=>caches.delete(name)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;
  const url = new URL(req.url);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  // Preserve the actual address and game query string; serve the same immutable HTML for the two real entry paths only.
  const absolute = url.origin + url.pathname;
  const canonical = req.mode === 'navigate' && absolute === scope.href ? home : absolute;
  if (!entries.has(canonical)) return;
  event.respondWith((async () => {
    const cache = await caches.open(current);
    const hit = await cache.match(canonical);
    if (hit) return hit;
    // Rare partial browser eviction: recover only bytes verified for this release, never newer incompatible code.
    const response = await fetch(releaseRequest(canonical));
    if (!response.ok) return Response.error();
    try { await cache.put(canonical,response.clone()); } catch (_) { /* Quota: keep online play available. */ }
    return response;
  })());
});
self.addEventListener('message', event => {
  if (event.data?.type !== 'GET_PWA_STATUS') return;
  const port = event.ports?.[0] || event.source;
  if (!port) return;
  event.waitUntil((async () => {
    let offlineReady=false;
    try {
      if(await caches.has(current)) {
        const keys=await (await caches.open(current)).keys();
        const present=new Set(keys.map(k=>k.url));
        offlineReady=[...entries.keys()].every(url=>present.has(url));
      }
    } catch (_) { /* If storage is unavailable, do not claim readiness. */ }
    port.postMessage({type:'PWA_STATUS',offlineReady,version:VERSION,scope:scope.href});
  })());
});
