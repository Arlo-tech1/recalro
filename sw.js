'use strict';
const CACHE='recalro-offline-v1';
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(['/offline.html','/assets/recalro-mark-2026.png']))));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('recalro-offline-')&&k!==CACHE).map(k=>caches.delete(k))))));
self.addEventListener('fetch',e=>{const url=new URL(e.request.url);if(e.request.method!=='GET'||url.origin!==self.location.origin||e.request.mode!=='navigate'||url.pathname.startsWith('/admin')||url.pathname.startsWith('/api/'))return;e.respondWith(fetch(e.request).catch(()=>caches.match('/offline.html')));});
