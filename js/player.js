// Mesin pemutar: dua elemen <audio> (untuk crossfade), antrean, riwayat, timer tidur, kontrol layar kunci.
import * as Q from './queue.js';
import * as db from './db.js';
import { lib, coverUrl, updateTrack } from './library.js';
import { countsAsPlay } from './stats.js';

export const player = {
  q: Q.createQueue(),
  track: null,
  playing: false,
  loading: false,
  time: 0,
  duration: 0,
  crossfade: 0,
  canVolume: true,
  volume: 1,
  sleep: { until: 0, endOfTrack: false },
  error: '',
  recordHistory: true,
  autoplay: true,
  trueShuffle: false,
  skipShort: false,
  resumeLong: true,
  rate: 1,
  suggest: null, // (seedTid, excludeSet) => [tid]
};

const listeners = new Set();
export function onPlayer(fn) { listeners.add(fn); return () => listeners.delete(fn); }
let emitQueued = false;
function emit(kind = 'state') {
  if (kind === 'time') { listeners.forEach(fn => fn('time')); return; }
  if (emitQueued) return;
  emitQueued = true;
  queueMicrotask(() => { emitQueued = false; listeners.forEach(fn => { try { fn('state'); } catch (e) { console.error(e); } }); });
}

let els = [];
let active = 0;
let urls = [null, null];
let session = null; // { tid, secs, lastT }
let fade = null;
let errStreak = 0;
let saveTimer = 0;
const unlocked = new WeakSet();
const artistOf = tid => (lib.tracks.get(tid) || {}).artist || '';
const isRecent = tid => { const t = lib.tracks.get(tid); return !!(t && t.lastPlayed && Date.now() - t.lastPlayed < 36 * 3600e3); };
const isHidden = tid => { const t = lib.tracks.get(tid); return !!(t && t.hidden); };
const qopts = () => (player.trueShuffle ? {} : { artistOf, isRecent });
const isShort = tid => { const t = lib.tracks.get(tid); return !!(player.skipShort && t && t.duration && t.duration < 30); };

// Kalau antrean habis dan putar otomatis aktif, sambung dengan lagu mirip.
function autoFill() {
  const q = player.q;
  if (!player.autoplay || !player.suggest || q.repeat !== 'off') return false;
  const seed = Q.current(q);
  if (!seed) return false;
  const recent = new Set(q.items.slice(-60).map(i => i.tid));
  const add = (player.suggest(seed, recent) || []).filter(t => !isShort(t));
  if (!add.length) return false;
  Q.appendAuto(q, add);
  return true;
}

// WAV hening sangat pendek untuk "membuka" audio di iPhone pada ketukan pertama.
function silentWav() {
  const n = 800, buf = new ArrayBuffer(44 + n), v = new DataView(buf);
  const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true);
  v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true);
  for (let i = 0; i < n; i++) v.setUint8(44 + i, 128);
  let s = ''; new Uint8Array(buf).forEach(b => { s += String.fromCharCode(b); });
  return 'data:audio/wav;base64,' + btoa(s);
}
let SILENT = null;

export function initPlayer() {
  for (let i = 0; i < 2; i++) {
    const a = document.createElement('audio');
    a.preload = 'auto';
    a.setAttribute('playsinline', '');
    a.setAttribute('webkit-playsinline', '');
    a.style.display = 'none';
    document.body.appendChild(a);
    bind(a, i);
    els.push(a);
  }
  const probe = document.createElement('audio');
  probe.volume = 0.5;
  player.canVolume = Math.abs(probe.volume - 0.5) < 0.01; // iPhone/iPad: volume hanya lewat tombol HP
  setupMediaSession();
  setInterval(tick, 500);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveState(); });
  window.addEventListener('pagehide', saveState);
}

// Dipanggil langsung di dalam ketukan pengguna.
export function unlock() {
  if (!SILENT) SILENT = silentWav();
  els.forEach(a => {
    if (unlocked.has(a) || a.src) { unlocked.add(a); return; }
    unlocked.add(a);
    try {
      a.src = SILENT;
      const p = a.play();
      if (p && p.then) p.then(() => { if (a.src === SILENT) a.pause(); }).catch(() => { });
    } catch (e) { /* abaikan */ }
  });
}

function el() { return els[active]; }

function bind(a, i) {
  a.addEventListener('timeupdate', () => {
    if (i !== active) return;
    player.time = a.currentTime || 0;
    if (session && a.src && !a.src.startsWith('data:')) {
      const dt = a.currentTime - session.lastT;
      if (dt > 0 && dt < 1.6) session.secs += dt;
      session.lastT = a.currentTime;
    }
    emit('time');
  });
  a.addEventListener('durationchange', () => { if (i === active && isFinite(a.duration)) { player.duration = a.duration; positionState(); emit(); } });
  a.addEventListener('play', () => { if (i === active && !a.src.startsWith('data:')) { player.playing = true; setPlaybackState(); emit(); } });
  a.addEventListener('playing', () => { if (i === active) { player.loading = false; errStreak = 0; emit(); } });
  a.addEventListener('waiting', () => { if (i === active) { player.loading = true; emit(); } });
  a.addEventListener('pause', () => { if (i === active && !fade) { player.playing = false; setPlaybackState(); saveState(); emit(); } });
  a.addEventListener('ended', () => { if (i === active && !fade) onEnded(); });
  a.addEventListener('error', () => {
    if (i !== active || !a.src || a.src.startsWith('data:')) return;
    player.loading = false;
    const t = player.track;
    player.error = t && t.source === 'catalog' && !t.hasAudio && !navigator.onLine
      ? 'Lagu katalog ini belum disimpan untuk offline.'
      : 'Lagu ini tidak bisa diputar.';
    emit();
    errStreak++;
    if (errStreak < Math.min(5, player.q.items.length)) setTimeout(() => next(true), 700);
  });
}

async function srcFor(t) {
  const blob = await db.getBlob('a' + t.id);
  if (blob) return { url: URL.createObjectURL(blob), local: true };
  if (t.remote && t.remote.url) return { url: t.remote.url, local: false };
  return null;
}

function rememberPosition() {
  const t = player.track;
  if (!t || !player.resumeLong || !(t.duration > 600)) return;
  const pos = player.time || 0;
  const keep = pos > 30 && pos < t.duration - 30 ? Math.round(pos) : 0;
  if ((t.resumeAt || 0) !== keep) updateTrack(t.id, { resumeAt: keep });
}
function finishSession(skipped = false) {
  rememberPosition();
  if (!session) return;
  const s = session; session = null;
  const t = lib.tracks.get(s.tid);
  const secs = Math.round(s.secs);
  if (!player.recordHistory) return;
  if (secs < 5 || !t) { if (t && skipped) updateTrack(t.id, { skips: (t.skips || 0) + 1 }); return; }
  const play = countsAsPlay(secs, t.duration);
  const now = Date.now();
  db.put('history', { trackId: t.id, at: now, secs, play, title: t.title, artist: t.artist || '' }).catch(() => { });
  const patch = { lastPlayed: now };
  if (play) patch.plays = (t.plays || 0) + 1;
  else if (skipped) patch.skips = (t.skips || 0) + 1;
  updateTrack(t.id, patch);
}

async function loadInto(idx, tid, { autoplay = true, startAt = 0 } = {}) {
  const a = els[idx];
  const t = lib.tracks.get(tid);
  if (!t) return false;
  const s = await srcFor(t);
  if (!s) { player.error = 'Lagu ini tidak punya file audio.'; emit(); return false; }
  if (urls[idx]) URL.revokeObjectURL(urls[idx]);
  urls[idx] = s.local ? s.url : null;
  a.src = s.url;
  a.playbackRate = a.defaultPlaybackRate = player.rate || 1;
  if (startAt > 0) {
    const seekOnce = () => { try { a.currentTime = startAt; } catch (e) { } a.removeEventListener('loadedmetadata', seekOnce); };
    a.addEventListener('loadedmetadata', seekOnce);
  }
  try { a.load(); } catch (e) { }
  if (autoplay) {
    try { await a.play(); } catch (e) {
      if (e && e.name === 'NotAllowedError') { player.playing = false; player.error = 'Ketuk tombol putar untuk mulai.'; emit(); }
    }
  }
  return true;
}

async function setCurrent(tid, opts = {}) {
  finishSession(!!opts.skipped);
  cancelFade();
  const t = lib.tracks.get(tid);
  player.track = t || null;
  player.error = '';
  player.time = opts.startAt || 0;
  player.duration = (t && t.duration) || 0;
  player.loading = true;
  emit();
  if (!t) { player.loading = false; return; }
  els.forEach((x, i) => { if (i !== active) { x.pause(); } });
  if (!opts.startAt && player.resumeLong && t.duration > 600 && t.resumeAt > 0) { opts = { ...opts, startAt: t.resumeAt }; player.time = t.resumeAt; }
  session = { tid, secs: 0, lastT: opts.startAt || 0 };
  updateMediaMeta(t);
  const ok = await loadInto(active, tid, opts);
  if (!ok) { player.loading = false; emit(); }
  saveState();
}

// ---------- API ----------
export async function playList(tids, startIdx = 0, ctx = null, opts = {}) {
  unlock();
  if (opts.shuffle != null) player.q.shuffle = !!opts.shuffle;
  // lagu yang disembunyikan dilewati, kecuali lagu yang diketuk langsung
  const pick = tids[startIdx];
  const list = tids.filter((t, i) => i === startIdx || (!isHidden(t) && !isShort(t)));
  const si = Math.max(0, list.indexOf(pick));
  const tid = Q.start(player.q, list, si, ctx, { ...qopts(), randomStart: !!opts.randomStart });
  if (tid) await setCurrent(tid, { autoplay: true });
}

export async function playTrackIn(tids, tid, ctx) {
  const i = tids.indexOf(tid);
  return playList(tids, i < 0 ? 0 : i, ctx);
}

export function togglePlay() {
  unlock();
  const a = el();
  if (!player.track) return;
  if (a.paused || !a.src || a.src.startsWith('data:')) {
    if (!a.src || a.src.startsWith('data:')) setCurrent(player.track.id, { autoplay: true, startAt: player.time });
    else a.play().catch(() => { });
  } else a.pause();
}
export function play() { if (el().paused) togglePlay(); }
export function pause() { if (!el().paused) el().pause(); }

export async function next(auto = false) {
  unlock();
  if (player.q.index + 1 >= player.q.items.length) autoFill();
  const tid = Q.next(player.q, auto, qopts());
  if (tid == null) {
    // akhir antrean: berhenti di awal lagu terakhir
    finishSession(false);
    el().pause();
    try { el().currentTime = 0; } catch (e) { }
    player.time = 0;
    emit();
    return;
  }
  if (auto && player.q.repeat === 'one') { finishSession(false); session = { tid, secs: 0, lastT: 0 }; el().currentTime = 0; el().play().catch(() => { }); return; }
  await setCurrent(tid, { autoplay: true, skipped: !auto });
}

export async function prev() {
  unlock();
  if (player.time > 3) { seek(0); return; }
  const before = player.q.index;
  const tid = Q.prev(player.q);
  if (tid == null) return;
  if (player.q.index === before) { seek(0); return; }
  await setCurrent(tid, { autoplay: true });
}

export function seek(t) {
  const a = el();
  t = Math.max(0, Math.min(t, (player.duration || a.duration || 0) - 0.25));
  if (session) session.lastT = t;
  try { a.currentTime = t; } catch (e) { }
  player.time = t;
  positionState();
  emit('time');
}

export function setShuffle(on) { Q.setShuffle(player.q, on, qopts()); saveState(); emit(); }
export function setRate(r) { player.rate = r; els.forEach(a => { a.playbackRate = r; a.defaultPlaybackRate = r; }); emit(); }
export function previewAuto() {
  if (!player.autoplay || !player.suggest || player.q.repeat !== 'off') return [];
  const seed = Q.current(player.q);
  return seed ? (player.suggest(seed, new Set(player.q.items.slice(-60).map(i => i.tid))) || []).slice(0, 5) : [];
}
export function cycleRepeat() { Q.cycleRepeat(player.q); saveState(); emit(); }
export function playNext(tids) { const was = !player.track; Q.playNext(player.q, tids); afterQueueAdd(was); }
export function addToQueue(tids) { const was = !player.track; Q.addToQueue(player.q, tids); afterQueueAdd(was); }
function afterQueueAdd(wasEmpty) {
  if (wasEmpty && Q.current(player.q)) setCurrent(Q.current(player.q), { autoplay: true });
  saveState(); emit();
}
export async function jumpTo(pos) { unlock(); const tid = Q.jumpTo(player.q, pos); if (tid) await setCurrent(tid, { autoplay: true, skipped: true }); }
export function removeAt(pos) { if (Q.removeAt(player.q, pos)) { saveState(); emit(); } }
export function moveItem(from, to) { if (Q.move(player.q, from, to)) { saveState(); emit(); } }
export function clearUpcoming() { Q.clearUpcoming(player.q); saveState(); emit(); }
export function upcoming() { return Q.upcoming(player.q); }

export function onTrackDeleted(tid) {
  const wasCur = player.track && player.track.id === tid;
  Q.purge(player.q, tid);
  if (wasCur) {
    session = null;
    el().pause();
    const c = Q.current(player.q);
    if (c) setCurrent(c, { autoplay: false });
    else { player.track = null; player.playing = false; el().removeAttribute('src'); }
  }
  saveState(); emit();
}

export function setCrossfade(secs) { player.crossfade = player.canVolume ? Math.max(0, Math.min(12, secs | 0)) : 0; }
export function setVolume(v) {
  player.volume = Math.max(0, Math.min(1, v));
  if (!fade) el().volume = player.volume;
  emit();
}

export function setSleep(minutes) {
  player.sleep = minutes === 'end' ? { until: 0, endOfTrack: true } : minutes > 0 ? { until: Date.now() + minutes * 60000, endOfTrack: false } : { until: 0, endOfTrack: false };
  emit();
}

function onEnded() {
  if (player.track && player.track.resumeAt) updateTrack(player.track.id, { resumeAt: 0 });
  if (player.sleep.endOfTrack) {
    player.sleep = { until: 0, endOfTrack: false };
    finishSession(false);
    player.playing = false;
    emit();
    if (player.q.index + 1 >= player.q.items.length) autoFill();
    Q.next(player.q, false, qopts()); // siapkan lagu berikutnya tanpa memutar
    const c = Q.current(player.q);
    if (c) setCurrent(c, { autoplay: false });
    return;
  }
  next(true);
}

function tick() {
  const a = el();
  // timer tidur
  if (player.sleep.until && Date.now() >= player.sleep.until) {
    player.sleep = { until: 0, endOfTrack: false };
    if (player.canVolume && !a.paused) {
      const start = a.volume, t0 = Date.now();
      const iv = setInterval(() => {
        const k = Math.min(1, (Date.now() - t0) / 6000);
        a.volume = start * (1 - k);
        if (k >= 1) { clearInterval(iv); a.pause(); a.volume = player.volume; }
      }, 100);
    } else a.pause();
    emit();
  }
  // crossfade
  if (player.crossfade > 0 && player.canVolume && !fade && !a.paused && player.q.repeat !== 'one' && !player.sleep.endOfTrack) {
    const d = a.duration;
    if (isFinite(d) && d > player.crossfade * 2 + 5 && d - a.currentTime <= player.crossfade) {
      if (!Q.hasNext(player.q)) autoFill();
      if (Q.hasNext(player.q)) startFade();
    }
  }
  if (!a.paused && Date.now() - saveTimer > 5000) { saveState(); rememberPosition(); }
}

async function startFade() {
  const from = active, to = 1 - active;
  const tid = Q.next(player.q, false, qopts());
  if (!tid) return;
  fade = { from, to };
  finishSession(false);
  const t = lib.tracks.get(tid);
  els[to].volume = 0;
  const ok = await loadInto(to, tid, { autoplay: true });
  if (!ok || !fade) { fade = null; els[to].volume = player.volume; return; }
  active = to;
  player.track = t;
  player.time = 0;
  player.duration = t.duration || 0;
  session = { tid, secs: 0, lastT: 0 };
  updateMediaMeta(t);
  emit();
  const dur = player.crossfade * 1000, t0 = Date.now();
  fade.iv = setInterval(() => {
    const k = Math.min(1, (Date.now() - t0) / dur);
    els[from].volume = player.volume * (1 - k);
    els[to].volume = player.volume * k;
    if (k >= 1) { els[from].pause(); cancelFade(); }
  }, 80);
  saveState();
}
function cancelFade() {
  if (!fade) return;
  clearInterval(fade.iv);
  const f = fade; fade = null;
  if (els[f.from] !== el()) { els[f.from].pause(); }
  els.forEach(x => { if (player.canVolume) x.volume = player.volume; });
}

// ---------- simpan & pulihkan ----------
function saveState() {
  saveTimer = Date.now();
  const q = player.q;
  db.kvSet('player', { base: q.base, items: q.items, index: q.index, ctx: q.ctx, shuffle: q.shuffle, repeat: q.repeat, time: player.time || 0 }).catch(() => { });
}

export async function restoreState() {
  const s = await db.kvGet('player');
  if (!s || !s.items) return;
  const q = player.q;
  q.base = (s.base || []).filter(id => lib.tracks.has(id));
  q.items = s.items.filter(it => lib.tracks.has(it.tid));
  q.index = Math.min(s.index, q.items.length - 1);
  q.ctx = s.ctx; q.shuffle = !!s.shuffle; q.repeat = s.repeat || 'off';
  const tid = Q.current(q);
  if (tid) {
    const t = lib.tracks.get(tid);
    player.track = t;
    player.time = s.time || 0;
    player.duration = t.duration || 0;
    updateMediaMeta(t);
  }
  emit();
}

// ---------- layar kunci (Media Session) ----------
function setupMediaSession() {
  if (!('mediaSession' in navigator)) return;
  const ms = navigator.mediaSession;
  const h = (a, f) => { try { ms.setActionHandler(a, f); } catch (e) { } };
  h('play', () => play());
  h('pause', () => pause());
  h('previoustrack', () => prev());
  h('nexttrack', () => next(false));
  h('seekto', d => { if (d && d.seekTime != null) seek(d.seekTime); });
  // seekbackward/seekforward sengaja tidak dipasang: di iPhone itu mengganti tombol lagu sebelumnya/berikutnya.
}
async function updateMediaMeta(t) {
  if (!('mediaSession' in navigator) || !t) return;
  let artwork = [];
  try {
    if (t.coverId) {
      const b = await db.getBlob(t.coverId);
      if (b) {
        const data = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.onerror = () => r(null); fr.readAsDataURL(b); });
        if (data) artwork = [{ src: data, sizes: '600x600', type: b.type || 'image/jpeg' }];
      }
    } else if (t.remote && t.remote.thumb) artwork = [{ src: t.remote.thumb, sizes: '512x512' }];
    else artwork = [{ src: new URL('icons/icon-512.png', location.href).href, sizes: '512x512', type: 'image/png' }];
  } catch (e) { }
  if (!player.track || player.track.id !== t.id) return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({ title: t.title, artist: t.artist || 'Artis tidak dikenal', album: t.album || '', artwork });
  } catch (e) { }
}
function setPlaybackState() {
  if ('mediaSession' in navigator) try { navigator.mediaSession.playbackState = player.playing ? 'playing' : 'paused'; } catch (e) { }
  positionState();
}
function positionState() {
  if (!('mediaSession' in navigator) || !navigator.mediaSession.setPositionState) return;
  const d = player.duration || el().duration;
  if (!isFinite(d) || d <= 0) return;
  try { navigator.mediaSession.setPositionState({ duration: d, playbackRate: 1, position: Math.min(player.time, d) }); } catch (e) { }
}

export { coverUrl };
