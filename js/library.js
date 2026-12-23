// Pustaka: impor file, data lagu, album, artis, playlist, sampul, unduhan katalog.
import * as db from './db.js';
import { readTags } from './tags.js';

export const lib = {
  tracks: new Map(),
  playlists: [],
  listeners: new Set(),
};

export function onChange(fn) { lib.listeners.add(fn); return () => lib.listeners.delete(fn); }
function emit(what) { lib.listeners.forEach(fn => { try { fn(what); } catch (e) { console.error(e); } }); }

export async function load() {
  const [tracks, pls] = await Promise.all([db.all('tracks'), db.all('playlists')]);
  lib.tracks = new Map(tracks.map(t => [t.id, t]));
  lib.playlists = pls.sort((a, b) => (b.updated || 0) - (a.updated || 0));
}

export const AUDIO_EXT = /\.(mp3|m4a|aac|mp4|alac|wav|wave|flac|ogg|oga|opus|webm|aif|aiff|aifc|caf)$/i;
export const LYRIC_EXT = /\.(lrc|txt)$/i;
const baseName = n => String(n || '').replace(/\.[^.]+$/, '').toLowerCase().trim();

export function sortKey(s) { return String(s || '').toLocaleLowerCase('id').replace(/^(the|a)\s+/, ''); }

export function realTracks() { return [...lib.tracks.values()].filter(t => !t.temp); }

export function trackList(sort = 'added') {
  const arr = realTracks();
  const by = {
    added: (a, b) => (b.added || 0) - (a.added || 0),
    title: (a, b) => sortKey(a.title).localeCompare(sortKey(b.title), 'id'),
    artist: (a, b) => sortKey(a.artist).localeCompare(sortKey(b.artist), 'id') || sortKey(a.album).localeCompare(sortKey(b.album), 'id') || (a.trackNo || 0) - (b.trackNo || 0),
    plays: (a, b) => (b.plays || 0) - (a.plays || 0) || (b.lastPlayed || 0) - (a.lastPlayed || 0),
    recent: (a, b) => (b.lastPlayed || 0) - (a.lastPlayed || 0),
  }[sort] || ((a, b) => 0);
  return arr.sort(by);
}

export function albumKey(t) { return t.album ? (sortKey(t.albumArtist || t.artist) + '\u0001' + sortKey(t.album)) : ''; }
export function artistKey(name) { return sortKey(name || 'Artis tidak dikenal'); }

export function albums() {
  const m = new Map();
  for (const t of realTracks()) {
    const k = albumKey(t);
    if (!k) continue;
    const a = m.get(k) || { key: k, title: t.album, artist: t.albumArtist || t.artist || '', year: t.year || null, tracks: [], coverId: null, thumb: null, added: 0 };
    a.tracks.push(t);
    if (!a.coverId && t.coverId) a.coverId = t.coverId;
    if (!a.thumb && t.remote && t.remote.thumb) a.thumb = t.remote.thumb;
    if (!a.year && t.year) a.year = t.year;
    a.added = Math.max(a.added, t.added || 0);
    m.set(k, a);
  }
  for (const a of m.values()) a.tracks.sort((x, y) => (x.discNo || 1) - (y.discNo || 1) || (x.trackNo || 999) - (y.trackNo || 999) || sortKey(x.title).localeCompare(sortKey(y.title)));
  return [...m.values()].sort((a, b) => sortKey(a.title).localeCompare(sortKey(b.title), 'id'));
}

export function artists() {
  const m = new Map();
  for (const t of realTracks()) {
    const name = t.artist || 'Artis tidak dikenal';
    const k = artistKey(name);
    const a = m.get(k) || { key: k, name, tracks: [], coverId: null, thumb: null, plays: 0 };
    a.tracks.push(t);
    a.plays += t.plays || 0;
    if (!a.coverId && t.coverId) a.coverId = t.coverId;
    if (!a.thumb && t.remote && t.remote.thumb) a.thumb = t.remote.thumb;
    m.set(k, a);
  }
  return [...m.values()].sort((a, b) => sortKey(a.name).localeCompare(sortKey(b.name), 'id'));
}

export function genres() {
  const m = new Map();
  for (const t of realTracks()) if (t.genre) m.set(t.genre, (m.get(t.genre) || 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([name, n]) => ({ name, n }));
}

export function liked() { return realTracks().filter(t => t.fav).sort((a, b) => (b.favAt || 0) - (a.favAt || 0)); }

// ---------- sampul ----------
const coverUrls = new Map();
export async function coverUrl(coverId) {
  if (!coverId) return null;
  if (coverUrls.has(coverId)) return coverUrls.get(coverId);
  const b = await db.getBlob(coverId);
  if (!b) return null;
  const u = URL.createObjectURL(b);
  coverUrls.set(coverId, u);
  return u;
}
export function trackArt(t) { return t && (t.coverId ? coverUrl(t.coverId) : Promise.resolve(t.remote && t.remote.thumb || null)); }

// Perkecil gambar ke maks 600 px (hemat ruang) dan ambil warna rata-rata untuk latar pemutar.
export async function processImage(blob, max = 600) {
  try {
    const bmp = await createImageBitmap(blob);
    const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * s)), h = Math.max(1, Math.round(bmp.height * s));
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    g.drawImage(bmp, 0, 0, w, h);
    const color = avgColor(g, w, h);
    const out = await new Promise(res => c.toBlob(res, 'image/jpeg', 0.86));
    return { blob: out || blob, color };
  } catch (e) {
    return { blob, color: null };
  }
}
function avgColor(g, w, h) {
  try {
    const d = g.getImageData(0, 0, w, h).data;
    let r = 0, gg = 0, b = 0, n = 0;
    const step = Math.max(4, Math.floor(d.length / 4 / 2000)) * 4;
    for (let i = 0; i < d.length; i += step) {
      const R = d[i], G = d[i + 1], B = d[i + 2];
      const mx = Math.max(R, G, B), mn = Math.min(R, G, B);
      const wgt = 1 + (mx - mn) / 32; // warna yang lebih "berwarna" diberi bobot lebih
      r += R * wgt; gg += G * wgt; b += B * wgt; n += wgt;
    }
    if (!n) return null;
    return [Math.round(r / n), Math.round(gg / n), Math.round(b / n)];
  } catch { return null; }
}

// ---------- durasi ----------
export function probeDuration(blob, timeout = 8000) {
  return new Promise(resolve => {
    let done = false;
    const a = document.createElement('audio');
    a.preload = 'metadata';
    const u = URL.createObjectURL(blob);
    const end = v => { if (done) return; done = true; URL.revokeObjectURL(u); a.removeAttribute('src'); resolve(v); };
    a.onloadedmetadata = () => end(isFinite(a.duration) ? a.duration : null);
    a.onerror = () => end(null);
    setTimeout(() => end(null), timeout);
    a.src = u;
    try { a.load(); } catch (e) { }
  });
}

export function canPlay(file) {
  const a = document.createElement('audio');
  if (!a.canPlayType) return true;
  const guessed = guessType(file.name);
  const types = [file.type, guessed, guessed === 'audio/flac' ? 'audio/x-flac' : '', guessed === 'audio/wav' ? 'audio/wave' : ''].filter(Boolean);
  return types.some(t => a.canPlayType(t) !== '');
}
// Jenis file standar (beberapa sistem memberi "audio/x-flac" dsb.)
function normType(file) {
  const g = guessType(file.name);
  if (!file.type || /^audio\/x-|octet-stream/.test(file.type)) return g;
  return file.type;
}

// ---------- impor ----------
export async function importFiles(fileList, onProgress = () => { }) {
  const files = [...fileList];
  const audio = files.filter(f => AUDIO_EXT.test(f.name) || (f.type || '').startsWith('audio/'));
  const lyricFiles = files.filter(f => LYRIC_EXT.test(f.name));
  const result = { added: [], skipped: [], failed: [], lyrics: 0 };
  const existing = new Set(realTracks().map(t => (sortKey(t.title) + '|' + sortKey(t.artist) + '|' + (t.size || 0))));
  let i = 0;
  for (const f of audio) {
    i++;
    onProgress(i, audio.length, f.name);
    try {
      const maybe = canPlay(f);
      // File sangat besar: baca 8 MB awal saja untuk info lagu, simpan file aslinya.
      const big = f.size > 150 * 1048576;
      const buf = new Uint8Array(await (big ? f.slice(0, 8 * 1048576) : f).arrayBuffer());
      const tags = readTags(buf, f.name);
      const key = sortKey(tags.title) + '|' + sortKey(tags.artist) + '|' + f.size;
      if (existing.has(key)) { result.skipped.push(f.name); continue; }
      const id = db.uid('t');
      // Disimpan apa adanya (byte demi byte), tanpa dikompres ulang, jadi file lossless tetap lossless.
      const blob = big ? f.slice(0, f.size, normType(f)) : new Blob([buf], { type: normType(f) });
      let duration = tags.duration;
      if (!maybe || !duration) {
        const probed = await probeDuration(blob);
        if (!maybe && probed == null) { result.failed.push({ name: f.name, why: 'Format ini tidak bisa diputar di browser ini.' }); continue; }
        duration = duration || probed;
      }
      let coverId = null, color = null;
      if (tags.picture) {
        const img = await processImage(new Blob([tags.picture.data], { type: tags.picture.mime }));
        coverId = 'c' + id;
        color = img.color;
        await db.putBlob(coverId, img.blob);
      }
      await db.putBlob('a' + id, blob);
      const t = {
        id, title: tags.title, artist: tags.artist, albumArtist: tags.albumArtist, album: tags.album,
        year: tags.year, trackNo: tags.trackNo, discNo: tags.discNo, genre: tags.genre,
        duration: duration || null, lyrics: tags.lyrics || '', coverId, color, quality: tags.quality || null,
        size: f.size, type: blob.type, fileName: f.name, source: 'local', hasAudio: true,
        added: Date.now() + i, fav: false, plays: 0, skips: 0, lastPlayed: 0,
      };
      await db.put('tracks', t);
      lib.tracks.set(id, t);
      existing.add(key);
      result.added.push(t);
    } catch (e) {
      console.error(e);
      result.failed.push({ name: f.name, why: friendlyError(e) });
    }
  }
  for (const lf of lyricFiles) {
    const bn = baseName(lf.name);
    const t = [...lib.tracks.values()].find(x => baseName(x.fileName) === bn) ||
      [...lib.tracks.values()].find(x => sortKey(x.title) === bn || sortKey((x.artist ? x.artist + ' - ' : '') + x.title) === bn);
    if (t) { await setLyrics(t.id, await lf.text()); result.lyrics++; }
  }
  emit('tracks');
  return result;
}

function friendlyError(e) {
  if (e && (e.name === 'QuotaExceededError' || /quota/i.test(e.message || ''))) return 'Ruang penyimpanan di HP penuh.';
  return 'File tidak bisa dibaca.';
}
function guessType(name) {
  const ext = (name.split('.').pop() || '').toLowerCase();
  return { mp3: 'audio/mpeg', m4a: 'audio/mp4', mp4: 'audio/mp4', alac: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', wave: 'audio/wav', flac: 'audio/flac', ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', webm: 'audio/webm', aif: 'audio/aiff', aiff: 'audio/aiff', aifc: 'audio/aiff', caf: 'audio/x-caf' }[ext] || 'audio/mpeg';
}

export async function updateTrack(id, patch) {
  const t = lib.tracks.get(id);
  if (!t) return null;
  Object.assign(t, patch);
  if (!t.temp) await db.put('tracks', t);
  emit('tracks');
  return t;
}

export async function setLyrics(id, text) { return updateTrack(id, { lyrics: String(text || '') }); }

export async function setCover(id, file) {
  const t = lib.tracks.get(id);
  if (!t) return;
  const img = await processImage(file);
  const coverId = 'c' + id + '_' + Date.now().toString(36);
  await db.putBlob(coverId, img.blob);
  if (t.coverId && !isCoverShared(t.coverId, id)) { await db.del('blobs', t.coverId); coverUrls.delete(t.coverId); }
  return updateTrack(id, { coverId, color: img.color });
}
function isCoverShared(coverId, exceptId) { return [...lib.tracks.values()].some(x => x.id !== exceptId && x.coverId === coverId); }

export async function toggleFav(id) {
  const t = lib.tracks.get(id);
  if (!t) return false;
  return (await updateTrack(id, { fav: !t.fav, favAt: !t.fav ? Date.now() : 0 })).fav;
}

export async function deleteTrack(id) {
  const t = lib.tracks.get(id);
  if (!t) return;
  await db.del('tracks', id);
  await db.del('blobs', 'a' + id);
  if (t.coverId && !isCoverShared(t.coverId, id)) { await db.del('blobs', t.coverId); coverUrls.delete(t.coverId); }
  lib.tracks.delete(id);
  for (const p of lib.playlists) {
    if (p.trackIds.includes(id)) { p.trackIds = p.trackIds.filter(x => x !== id); await db.put('playlists', p); }
  }
  emit('tracks');
}

// ---------- katalog ----------
// Lagu katalog sementara (hasil pencarian) hanya di memori, tidak disimpan.
export function tempCatalog(item) {
  const cur = lib.tracks.get(item.id);
  if (cur) return cur;
  const t = { ...item, temp: true, added: Date.now(), fav: false, plays: 0, skips: 0, lastPlayed: 0, hasAudio: false, lyrics: '' };
  lib.tracks.set(t.id, t);
  return t;
}

export async function addCatalog(item) {
  const cur = lib.tracks.get(item.id);
  if (cur && !cur.temp) return cur;
  const t = cur ? Object.assign(cur, { added: Date.now() }) : { ...item, added: Date.now(), fav: false, plays: 0, skips: 0, lastPlayed: 0, hasAudio: false, lyrics: '' };
  delete t.temp;
  await db.put('tracks', t);
  lib.tracks.set(t.id, t);
  emit('tracks');
  return t;
}

// Simpan lagu katalog di HP supaya bisa diputar tanpa internet. Bisa gagal kalau server sumber menolak.
export async function downloadCatalog(id, fetchFn = fetch) {
  const t = lib.tracks.get(id);
  if (!t || !t.remote) throw new Error('Lagu tidak ditemukan.');
  let res;
  try { res = await fetchFn(t.remote.url, { mode: 'cors' }); } catch (e) {
    throw new Error('Server sumber lagu ini tidak mengizinkan unduhan dari aplikasi. Lagu tetap bisa diputar saat online.');
  }
  if (!res.ok) throw new Error('Unduhan gagal (kode ' + res.status + ').');
  const blob = await res.blob();
  await db.putBlob('a' + id, blob);
  let coverId = t.coverId, color = t.color;
  if (!coverId && t.remote.thumb) {
    try {
      const r2 = await fetchFn(t.remote.thumb, { mode: 'cors' });
      if (r2.ok) { const img = await processImage(await r2.blob()); coverId = 'c' + id; color = img.color; await db.putBlob(coverId, img.blob); }
    } catch (e) { /* sampul opsional */ }
  }
  return updateTrack(id, { hasAudio: true, size: blob.size, type: blob.type, coverId, color });
}

export async function removeDownload(id) {
  await db.del('blobs', 'a' + id);
  return updateTrack(id, { hasAudio: false });
}

// ---------- playlist ----------
export async function createPlaylist(name, trackIds = []) {
  const p = { id: db.uid('p'), name: name.trim() || 'Playlist baru', desc: '', trackIds: [...new Set(trackIds)], created: Date.now(), updated: Date.now() };
  await db.put('playlists', p);
  lib.playlists.unshift(p);
  emit('playlists');
  return p;
}
export function playlist(id) { return lib.playlists.find(p => p.id === id) || null; }
export async function savePlaylist(p) {
  p.updated = Date.now();
  await db.put('playlists', p);
  lib.playlists.sort((a, b) => (b.updated || 0) - (a.updated || 0));
  emit('playlists');
  return p;
}
export async function addToPlaylist(pid, ids) {
  const p = playlist(pid);
  if (!p) return 0;
  const before = p.trackIds.length;
  for (const id of ids) if (!p.trackIds.includes(id)) p.trackIds.push(id);
  await savePlaylist(p);
  return p.trackIds.length - before;
}
export async function removeFromPlaylist(pid, idx) {
  const p = playlist(pid);
  if (!p) return;
  p.trackIds.splice(idx, 1);
  await savePlaylist(p);
}
export async function movePlaylistItem(pid, from, to) {
  const p = playlist(pid);
  if (!p || to < 0 || to >= p.trackIds.length) return;
  const [x] = p.trackIds.splice(from, 1);
  p.trackIds.splice(to, 0, x);
  await savePlaylist(p);
}
export async function deletePlaylist(pid) {
  await db.del('playlists', pid);
  lib.playlists = lib.playlists.filter(p => p.id !== pid);
  emit('playlists');
}
export function playlistTracks(p) { return p.trackIds.map(id => lib.tracks.get(id)).filter(Boolean); }

// ---------- cadangan (tanpa file audio) ----------
export async function exportBackup() {
  const [history, kv] = await Promise.all([db.all('history'), db.all('kv')]);
  const tracks = realTracks().map(t => ({ ...t }));
  return { app: 'alun', version: 1, exported: new Date().toISOString(), tracks, playlists: lib.playlists, history, settings: kv.filter(x => x.k === 'settings') };
}
export async function importBackup(data) {
  if (!data || data.app !== 'alun') throw new Error('File ini bukan cadangan Alun.');
  let merged = 0;
  const idMap = new Map();
  const byKey = new Map([...lib.tracks.values()].map(t => [sortKey(t.title) + '|' + sortKey(t.artist), t]));
  for (const t of data.tracks || []) {
    const cur = lib.tracks.get(t.id) || (t.source !== 'catalog' ? byKey.get(sortKey(t.title) + '|' + sortKey(t.artist)) : null);
    if (cur) {
      idMap.set(t.id, cur.id);
      const patch = { fav: cur.fav || t.fav, favAt: cur.favAt || t.favAt, plays: Math.max(cur.plays || 0, t.plays || 0), lastPlayed: Math.max(cur.lastPlayed || 0, t.lastPlayed || 0) };
      if (!cur.lyrics && t.lyrics) patch.lyrics = t.lyrics;
      await updateTrack(cur.id, patch); merged++;
    } else if (t.source === 'catalog') {
      const n = { ...t, hasAudio: false, coverId: null };
      await db.put('tracks', n); lib.tracks.set(n.id, n); idMap.set(t.id, n.id); merged++;
    }
  }
  for (const p of data.playlists || []) {
    const ids = [...new Set(p.trackIds.map(id => idMap.get(id)).filter(Boolean))];
    const ex = playlist(p.id);
    if (ex) { ex.trackIds = [...new Set([...ex.trackIds, ...ids])]; await db.put('playlists', ex); }
    else { const np = { ...p, trackIds: ids }; await db.put('playlists', np); lib.playlists.push(np); }
  }
  const hist = await db.all('history');
  const seen = new Set(hist.map(h => h.trackId + '|' + h.at));
  const add = (data.history || []).filter(h => idMap.has(h.trackId)).map(({ id, ...rest }) => ({ ...rest, trackId: idMap.get(rest.trackId) }))
    .filter(h => !seen.has(h.trackId + '|' + h.at));
  if (add.length) await db.putMany('history', add);
  emit('tracks'); emit('playlists');
  return { merged, history: add.length };
}

// ---------- sembunyikan lagu (sarankan lebih sedikit) ----------
export async function toggleHidden(id) {
  const t = lib.tracks.get(id);
  if (!t) return false;
  if (t.temp) await addCatalog(t);
  return (await updateTrack(id, { hidden: !t.hidden })).hidden;
}
export function hiddenTracks() { return realTracks().filter(t => t.hidden); }

// ---------- sematkan (playlist, album, artis) ----------
lib.pins = [];
export async function loadPins() { lib.pins = (await db.kvGet('pins', [])) || []; }
export function isPinned(type, id) { return lib.pins.some(p => p.type === type && p.id === id); }
export async function togglePin(type, id) {
  if (isPinned(type, id)) lib.pins = lib.pins.filter(p => !(p.type === type && p.id === id));
  else lib.pins = [{ type, id, at: Date.now() }, ...lib.pins];
  await db.kvSet('pins', lib.pins);
  emit('pins');
  return isPinned(type, id);
}

// ---------- sampul playlist ----------
export async function setPlaylistCover(pid, file) {
  const p = playlist(pid);
  if (!p) return;
  const img = await processImage(file);
  const coverId = 'cp' + pid + '_' + Date.now().toString(36);
  await db.putBlob(coverId, img.blob);
  if (p.coverId) { await db.del('blobs', p.coverId); coverUrls.delete(p.coverId); }
  p.coverId = coverId;
  return savePlaylist(p);
}
export async function clearPlaylistCover(pid) {
  const p = playlist(pid);
  if (!p || !p.coverId) return;
  await db.del('blobs', p.coverId); coverUrls.delete(p.coverId);
  delete p.coverId;
  return savePlaylist(p);
}

// ---------- radio / lagu mirip ----------
// Skor kemiripan sederhana dari info lagu di pustaka.
export function similar(seedId, exclude = new Set(), n = 25, rnd = Math.random) {
  const seed = lib.tracks.get(seedId);
  if (!seed) return [];
  const pool = realTracks().filter(t => t.id !== seedId && !t.hidden && !exclude.has(t.id) && (t.source === 'local' || t.hasAudio || (t.remote && t.remote.url)));
  const sa = sortKey(seed.artist), saa = sortKey(seed.albumArtist || seed.artist), sg = sortKey(seed.genre);
  const scored = pool.map(t => {
    let s = 0;
    if (sa && sortKey(t.artist) === sa) s += 3;
    else if (saa && sortKey(t.albumArtist || t.artist) === saa) s += 2;
    if (sg && sortKey(t.genre) === sg) s += 2;
    if (seed.album && sortKey(t.album) === sortKey(seed.album)) s += 1;
    if (seed.year && t.year && Math.abs(seed.year - t.year) <= 3) s += 0.5;
    if (t.fav) s += 0.7;
    if (t.skips > (t.plays || 0) + 2) s -= 1;
    return { t, s: s + rnd() * 1.5 };
  }).sort((a, b) => b.s - a.s);
  const out = [];
  const perArtist = new Map();
  for (const { t } of scored) {
    const k = sortKey(t.artist);
    const c = perArtist.get(k) || 0;
    if (c >= Math.max(4, Math.ceil(n / 3))) continue; // jangan didominasi satu artis
    perArtist.set(k, c + 1);
    out.push(t.id);
    if (out.length >= n) break;
  }
  return out;
}

// ---------- pencarian terakhir ----------
export async function recentSearches() { return (await db.kvGet('recentSearches', [])) || []; }
export async function addRecentSearch(q) {
  q = String(q || '').trim();
  if (q.length < 2) return;
  const arr = (await recentSearches()).filter(x => x.toLowerCase() !== q.toLowerCase());
  arr.unshift(q);
  await db.kvSet('recentSearches', arr.slice(0, 10));
}
export async function clearRecentSearches() { await db.kvSet('recentSearches', []); }
