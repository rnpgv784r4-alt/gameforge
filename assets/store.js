/* GameForge shared storage: My Creations (3D models kids make or remix), their history, and small settings.
   Used by the home page, the level editor (editor/editor.js) and Volcano sculpt (sculpt/), which all live on the
   same site, so they share one IndexedDB database on the device. Nothing here leaves the device.

   window.GFStore
     put(rec)            save a creation {id?, name, glb:ArrayBuffer, thumb:dataURL, beh, from, kind} -> verified rec
     get(id) / list() / del(id)
     history(id)         older versions of a creation, newest first (the last 6 are kept)
     restore(id, hid)    make an older version current again (the current one goes into history first)
     url(key, base)      'mc:<id>' -> blob: URL (cached);  'assets/..' -> base + path;  anything else unchanged
     resolveSpec(spec, base)  copy of a level spec whose model links all work right now
     kv(key[, value])    small settings (favourites, recent, admin token...)
     catalog(base)       the built-in library (assets/catalog.json), loaded once
     newId(prefix)
*/
(function () {
  'use strict';
  const DB = 'gameforge', VER = 1, KEEP = 6;
  let dbp = null;
  function db() {
    if (dbp) return dbp;
    dbp = new Promise((ok, no) => {
      let r;
      try { r = indexedDB.open(DB, VER); } catch (e) { no(e); return; }
      r.onupgradeneeded = () => {
        const d = r.result;
        if (!d.objectStoreNames.contains('assets')) d.createObjectStore('assets', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('history')) d.createObjectStore('history', { keyPath: 'hid' }).createIndex('id', 'id');
        if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv');
        if (!d.objectStoreNames.contains('projects')) d.createObjectStore('projects', { keyPath: 'id' });
      };
      r.onsuccess = () => ok(r.result);
      r.onerror = () => no(r.error);
      r.onblocked = () => no(new Error('storage busy: close other GameForge tabs'));
    });
    dbp.catch(() => { dbp = null; });
    return dbp;
  }
  function tx(store, mode, fn) {
    return db().then(d => new Promise((ok, no) => {
      const t = d.transaction(store, mode), s = t.objectStore(store);
      let out;
      try { out = fn(s); } catch (e) { no(e); return; }
      t.oncomplete = () => ok(out && 'result' in out ? out.result : out);
      t.onerror = () => no(t.error || new Error('storage error'));
      t.onabort = () => no(t.error || new Error('storage full?'));
    }));
  }
  const newId = (p) => (p || 'mc') + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const same = (a, b) => {
    if (!a || !b || a.byteLength !== b.byteLength) return false;
    const x = new Uint8Array(a), y = new Uint8Array(b);
    for (let i = 0; i < x.length; i += Math.max(1, (x.length / 4096) | 0)) if (x[i] !== y[i]) return false;
    return x[x.length - 1] === y[y.length - 1];
  };
  async function get(id) { return tx('assets', 'readonly', s => s.get(id)); }
  async function put(rec) {
    if (!rec || !rec.glb || !rec.glb.byteLength) throw new Error('nothing to save');
    const now = Date.now(), old = rec.id ? await get(rec.id) : null;
    const r = Object.assign({}, old || {}, rec, { id: rec.id || newId('mc'), updated: now, created: (old && old.created) || now, v: ((old && old.v) || 0) + 1 });
    if (old && old.glb) {
      await tx('history', 'readwrite', s => s.put({ hid: newId('h'), id: old.id, v: old.v || 1, at: old.updated || now, glb: old.glb, thumb: old.thumb, name: old.name }));
      const hs = await history(old.id);
      for (const h of hs.slice(KEEP)) await tx('history', 'readwrite', s => s.delete(h.hid));
    }
    await tx('assets', 'readwrite', s => s.put(r));
    const back = await get(r.id); // never report a save that didn't really land
    if (!back || !same(back.glb, r.glb) || back.name !== r.name) throw new Error('the save could not be checked');
    drop(r.id);
    return back;
  }
  async function list() {
    const a = await tx('assets', 'readonly', s => s.getAll());
    return (a || []).sort((x, y) => (y.updated || 0) - (x.updated || 0));
  }
  async function del(id) { await tx('assets', 'readwrite', s => s.delete(id)); drop(id); }
  async function history(id) {
    const a = await db().then(d => new Promise((ok, no) => {
      const r = d.transaction('history').objectStore('history').index('id').getAll(id);
      r.onsuccess = () => ok(r.result || []); r.onerror = () => no(r.error);
    }));
    return a.sort((x, y) => y.at - x.at);
  }
  async function restore(id, hid) {
    const h = (await history(id)).find(x => x.hid === hid), cur = await get(id);
    if (!h || !cur) throw new Error('version not found');
    return put(Object.assign({}, cur, { glb: h.glb, thumb: h.thumb || cur.thumb }));
  }
  const urls = {};
  function drop(id) { const k = 'mc:' + id; if (urls[k]) { try { URL.revokeObjectURL(urls[k]); } catch (e) {} delete urls[k]; } }
  async function url(key, base) {
    if (!key) return null;
    if (key.startsWith('mc:')) {
      if (urls[key]) return urls[key];
      const r = await get(key.slice(3));
      if (!r || !r.glb) return null;
      return (urls[key] = URL.createObjectURL(new Blob([r.glb], { type: 'model/gltf-binary' })));
    }
    if (/^(blob:|data:|https?:)/.test(key)) return key;
    return (base || '') + key;
  }
  async function resolveSpec(spec, base) {
    const s = JSON.parse(JSON.stringify(spec || {}));
    for (const p of s.props || []) { if (p && p.u) p.u = await url(p.u, base) || null; }
    return s;
  }
  async function kv(k, v) {
    if (v === undefined) return tx('kv', 'readonly', s => s.get(k));
    await tx('kv', 'readwrite', s => s.put(v, k));
    return v;
  }
  let catp = null;
  function catalog(base) {
    if (!catp) catp = fetch((base || '') + 'assets/catalog.json', { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error('catalog ' + r.status); return r.json(); });
    catp.catch(() => { catp = null; });
    return catp;
  }
  // a project (level) mirror in IndexedDB; the playable copy also lives in My games (localStorage)
  async function putProject(p) {
    await tx('projects', 'readwrite', s => s.put(p));
    const b = await tx('projects', 'readonly', s => s.get(p.id));
    if (!b || JSON.stringify(b.ed) !== JSON.stringify(p.ed)) throw new Error('the save could not be checked');
    return b;
  }
  const getProject = id => tx('projects', 'readonly', s => s.get(id));
  const delProject = id => tx('projects', 'readwrite', s => s.delete(id));
  const listProjects = () => tx('projects', 'readonly', s => s.getAll());
  window.GFStore = { db, put, get, list, del, history, restore, url, resolveSpec, kv, catalog, newId, putProject, getProject, delProject, listProjects };
})();
