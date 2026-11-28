const prefix = 'ar-royal-shell-';
const cacheName = prefix + 'v2.0.1';
const shell = [
  './index.html','./royal.css','./royal.mjs','./firebase-client.mjs','./identity.mjs',
  './questions.mjs','./ui.mjs','./memories.mjs','./journal.mjs','./games.mjs','./manifest.webmanifest',
  './icons/royal-180.png','./icons/royal-192.png','./icons/royal-512.png'
];
const urls = new Set(shell.map(path=>new URL(path,self.registration.scope).href));
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(cacheName).then(cache=>cache.addAll(shell)));
});
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith(prefix) && key!==cacheName)
    .map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',event=>{
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (request.mode === 'navigate' && request.url.startsWith(self.registration.scope)) {
    event.respondWith(fetch(request).catch(async()=>{
      const cache = await caches.open(cacheName);
      return cache.match(new URL('./index.html',self.registration.scope));
    }));
  } else if (url.origin === self.location.origin && urls.has(url.href)) {
    event.respondWith(fetch(request).catch(async()=>{
      const cache = await caches.open(cacheName);
      return cache.match(request);
    }));
  }
});
