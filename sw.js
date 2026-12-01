const C='gameforge-v54';
const CDN=['cdnjs.cloudflare.com','unpkg.com','fonts.googleapis.com','fonts.gstatic.com'];
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(c=>c.addAll(['./','./index.html','./manifest.webmanifest','./icon-192.png','./icon-512.png','./apple-touch-icon.png'])).catch(()=>{}));});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==C).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET')return;
  const u=new URL(e.request.url);
  const same=u.origin===self.location.origin, cdn=CDN.includes(u.hostname);
  if(!same&&!cdn)return;
  if(same){ // network first so updates arrive, cache as fallback for offline
    e.respondWith(fetch(e.request,{cache:'no-cache'}).then(r=>{if(r.ok){const c=r.clone();caches.open(C).then(x=>x.put(e.request,c));}return r;}).catch(()=>caches.match(e.request,{ignoreSearch:true}).then(r=>r||caches.match('./index.html'))));
  }else{
    e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request).then(res=>{if(res.ok){const c=res.clone();caches.open(C).then(x=>x.put(e.request,c));}return res;})));
  }
});
// Join alerts: the room server sends an empty push when a friend joins while you're away (see worker.js).
self.addEventListener('push',e=>{e.waitUntil((async()=>{let code='';
  try{const r=await (await caches.open('gf-meta')).match('./__gfhost');if(r){const j=await r.json();code=String(j.code||'').replace(/[^A-Z]/g,'').slice(0,4);}}catch(x){}
  await self.registration.showNotification('Game Forge',{body:code?'A friend joined room '+code+'! Tap to start the game.':'A friend joined your room! Tap to start the game.',icon:'icon-192.png',badge:'icon-192.png',tag:'gf-join',renotify:true,data:{code}});})());});
self.addEventListener('notificationclick',e=>{e.notification.close();const code=(e.notification.data&&e.notification.data.code)||'';
  e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(list=>{const w=list[0];
    if(w){w.postMessage({t:'gf-rehost',code});return w.focus();}
    return self.clients.openWindow('./'+(code?'#rehost='+code:''));}));});
