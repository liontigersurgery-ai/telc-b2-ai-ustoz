// Oflayn ishlash: ilova fayllari telefon xotirasiga saqlanadi (faqat uy Wi‑Fi serveri bilan — https). Mac'ning o'zida (localhost) hech narsa keshlanmaydi.
const LOCAL = ['localhost', '127.0.0.1', '[::1]'].includes(self.location.hostname) && !self.location.search.includes('force=1');
const CACHE = 'telc-app-v1'; // v2: navigatsiya taym-auti
const AUDIO = 'telc-audio-v1';
async function precache() {
  try {
    let list; try { list = await (await fetch('/api/precache-list', { cache: 'no-store' })).json(); if (!Array.isArray(list)) throw 0; } catch { list = await (await fetch('/precache.json', { cache: 'no-store' })).json(); } // internetdagi (hosted) nusxada statik ro'yxat
    const c = await caches.open(CACHE);
    for (const u of list) { if (!(await c.match(u))) { try { await c.add(new Request(u, { cache: 'reload' })); } catch {} } }
    const cl = await self.clients.matchAll(); cl.forEach(x => x.postMessage({ type: 'precached', n: list.length }));
  } catch {}
}
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => { for (const k of await caches.keys()) if (k !== CACHE && k !== AUDIO && k.startsWith('telc-')) await caches.delete(k); await self.clients.claim(); if (!LOCAL) precache(); })()));
self.addEventListener('message', (e) => { if (!LOCAL && e.data?.type === 'precache') e.waitUntil(precache()); });
// Audio keshdan beriladi (iPhone Range so'rovini talab qiladi, shuning uchun bo'lak qirqib beramiz)
async function audio(req, url) {
  const hit = await (await caches.open(AUDIO)).match(url.pathname);
  if (!hit) return fetch(req);
  const type = hit.headers.get('Content-Type') || 'audio/mpeg';
  if (req.method === 'HEAD') return new Response(null, { status: 200, headers: { 'Content-Type': type } });
  const buf = await hit.arrayBuffer(); const rg = (req.headers.get('range') || '').match(/bytes=(\d*)-(\d*)/);
  if (!rg) return new Response(buf, { status: 200, headers: { 'Content-Type': type, 'Content-Length': buf.byteLength, 'Accept-Ranges': 'bytes' } });
  const start = rg[1] ? Number(rg[1]) : 0; const end = rg[2] ? Math.min(Number(rg[2]), buf.byteLength - 1) : buf.byteLength - 1;
  return new Response(buf.slice(start, end + 1), { status: 206, headers: { 'Content-Type': type, 'Content-Range': `bytes ${start}-${end}/${buf.byteLength}`, 'Content-Length': end - start + 1, 'Accept-Ranges': 'bytes' } });
}
self.addEventListener('fetch', (e) => {
  const req = e.request; if (LOCAL) return;
  const url = new URL(req.url); if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/audio/') && (req.method === 'GET' || req.method === 'HEAD')) { e.respondWith(audio(req, url)); return; }
  if (req.method !== 'GET') return;
  if (url.pathname === '/api/wortschatz/items') { // matn lug'ati: tarmoq birinchi, oflayn bo'lsa keshdagi
    e.respondWith((async () => {
      const hit = await caches.match(url.pathname);
      const net = fetch(req).then(r => { if (r.ok) caches.open(CACHE).then(c => c.put(url.pathname, r.clone())); return r; });
      if (!hit) return net.catch(() => Response.error());
      return Promise.race([net, new Promise(res => setTimeout(() => res(null), 3000))]).then(r => r || hit).catch(() => hit);
    })());
    return;
  }
  if (url.pathname.startsWith('/api/')) return;
  if (req.mode === 'navigate') { // sahifa: avval tarmoq, bo'lmasa keshdagi ilova
    // tarmoq 2,5 soniyada javob bermasa — darhol keshdagi ilova (svet o'chganda ham ochiladi)
    e.respondWith((async () => {
      const cached = await caches.match('/', { ignoreSearch: true });
      const net = fetch(req).then(r => { if (r.ok) caches.open(CACHE).then(c => c.put('/', r.clone())); return r; });
      if (!cached) return net.catch(() => Response.error());
      return Promise.race([net, new Promise(res => setTimeout(() => res(null), 2500))]).then(r => r || cached).catch(() => cached);
    })());
    return;
  }
  e.respondWith((async () => { // fayllar: keshdan darhol, fonda yangilash
    const c = await caches.open(CACHE); const hit = await c.match(req);
    const net = fetch(req).then(r => { if (r.ok) c.put(req, r.clone()); return r; }).catch(() => null);
    return hit || (await net) || Response.error();
  })());
});
