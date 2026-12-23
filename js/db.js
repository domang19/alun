// Penyimpanan Alun di IndexedDB: lagu, file audio/sampul, playlist, riwayat, pengaturan.
const DB_NAME = 'alun';
const DB_VERSION = 1;
let dbp = null;

export function openDB() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('tracks')) db.createObjectStore('tracks', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('blobs')) db.createObjectStore('blobs', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('playlists')) db.createObjectStore('playlists', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('history')) {
        const h = db.createObjectStore('history', { keyPath: 'id', autoIncrement: true });
        h.createIndex('at', 'at');
      }
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv', { keyPath: 'k' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

function wrap(req) {
  return new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });
}

async function store(name, mode = 'readonly') {
  const db = await openDB();
  return db.transaction(name, mode).objectStore(name);
}

export async function all(name) { return wrap((await store(name)).getAll()); }
export async function get(name, key) { return wrap((await store(name)).get(key)); }
export async function put(name, val) { return wrap((await store(name, 'readwrite')).put(val)); }
export async function del(name, key) { return wrap((await store(name, 'readwrite')).delete(key)); }
export async function clear(name) { return wrap((await store(name, 'readwrite')).clear()); }

export async function putMany(name, vals) {
  const db = await openDB();
  const tx = db.transaction(name, 'readwrite');
  const st = tx.objectStore(name);
  vals.forEach(v => st.put(v));
  return new Promise((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); });
}

export async function kvGet(k, def = null) {
  const r = await get('kv', k);
  return r ? r.v : def;
}
export async function kvSet(k, v) { return put('kv', { k, v }); }

export async function getBlob(id) {
  const r = await get('blobs', id);
  return r ? r.blob : null;
}
export async function putBlob(id, blob) { return put('blobs', { id, blob }); }

export function uid(prefix = '') {
  return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
