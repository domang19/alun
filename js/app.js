// Alun: tampilan dan alur aplikasi.
import * as db from './db.js';
import * as L from './library.js';
import { lib } from './library.js';
import * as P from './player.js';
import { player } from './player.js';
import * as C from './catalog.js';
import { parseLyrics, activeLine } from './lrc.js';
import { summarize, fmtDuration } from './stats.js';
import { $, $$, h, icon, fmtTime, fmtTotal, hueOf, toast, openSheet, closeSheet, sheetOpen, promptSheet, confirmSheet, pickFile, downloadBlob } from './ui.js';

export const VERSION = '1.3.0';
const app = $('#app');
const state = {
  settings: {
    theme: 'dark', crossfade: 0, history: true, autoplay: true,
    scheme: 'amber', customAccent: '#ffb547', compact: false, fontScale: 'normal', coverShape: 'round', userCss: '',
    shelves: { recent: true, mix: true, top: true, rediscover: true, added: true, albums: true, playlists: true },
    ext: { trueShuffle: false, skipShort: false, resumeLong: true, formatBadge: false, coverBg: true, queueTime: true },
  },
  select: null,
  plSort: 'custom',
  plFilter: '',
  libTab: 'playlists',
  songSort: 'added',
  statsPeriod: '30d',
  searchQ: '',
  searchMode: 'lib',
  cat: { q: '', items: [], page: 1, pages: 1, loading: false, error: '' },
  panel: 'art',
  lists: {},
  editPlaylist: false,
  scroll: {},
};

// ================= ikon & warna =================
function artHTML(obj, cls = '') {
  const t = obj || {};
  const label = t.title || t.name || '?';
  const hue = hueOf(label + (t.artist || ''));
  const ph = `<span class="ph" style="--h:${hue}">${icon('note')}</span>`;
  if (t.coverId) return `<span class="art ${cls}">${ph}<img alt="" data-cover="${h(t.coverId)}" hidden></span>`;
  const thumb = t.thumb || (t.remote && t.remote.thumb);
  if (thumb) return `<span class="art ${cls}">${ph}<img alt="" loading="lazy" referrerpolicy="no-referrer" src="${h(thumb)}" onerror="this.remove()"></span>`;
  return `<span class="art ${cls}">${ph}</span>`;
}
function mosaicHTML(tracks, cls = '') {
  const withArt = [];
  const seen = new Set();
  for (const t of tracks) {
    const k = t.coverId || (t.remote && t.remote.thumb);
    if (k && !seen.has(k)) { seen.add(k); withArt.push(t); }
    if (withArt.length === 4) break;
  }
  if (withArt.length < 4) return withArt.length ? artHTML(withArt[0], cls) : `<span class="art ${cls}"><span class="ph pl">${icon('list')}</span></span>`;
  return `<span class="art mosaic ${cls}">${withArt.map(t => artHTML(t)).join('')}</span>`;
}
function plArt(p, cls = '') {
  if (p.coverId) return artHTML({ title: p.name, coverId: p.coverId }, cls);
  return mosaicHTML(L.playlistTracks(p), cls);
}
function hydrate(root = document) {
  $$('img[data-cover]', root).forEach(async img => {
    const id = img.dataset.cover;
    img.removeAttribute('data-cover');
    const u = await L.coverUrl(id);
    if (u) { img.src = u; img.hidden = false; }
  });
}

// ================= daftar lagu =================
function listId(tids, ctx) {
  const id = 'l' + Math.random().toString(36).slice(2, 8);
  state.lists[id] = { tids, ctx };
  return id;
}
function rowHTML(t, list, idx, opts = {}) {
  const cur = player.track && player.track.id === t.id;
  const sub = [t.artist || 'Artis tidak dikenal', opts.showAlbum !== false && t.album ? t.album : ''].filter(Boolean).join(' · ');
  const badge = t.source === 'catalog' ? (t.hasAudio ? `<span class="badge" title="Tersimpan untuk offline">${icon('download')}</span>` : `<span class="badge" title="Butuh internet">${icon('cloud')}</span>`) : '';
  const sel = state.select;
  const hid = t.hidden ? `<span class="badge" title="Disembunyikan">${icon('eyeOff')}</span>` : '';
  const qual = qualityBadge(t);
  if (sel) {
    return `<div class="row selrow ${sel.ids.has(t.id) ? 'picked' : ''} ${t.hidden ? 'hid' : ''}" data-sel="${h(t.id)}">
      <span class="check">${icon('check')}</span>${artHTML(t, 'sm')}
      <span class="meta"><b>${h(t.title)}</b><span>${hid}${h(sub)}</span></span></div>`;
  }
  const lead = opts.num ? `<span class="num">${cur && player.playing ? '<span class="eq"><i></i><i></i><i></i></span>' : (t.trackNo || idx + 1)}</span>` : artHTML(t, 'sm');
  return `<div class="row ${cur ? 'cur' : ''} ${t.hidden ? 'hid' : ''}" data-row data-tid="${h(t.id)}" data-list="${list}" data-idx="${idx}">
    ${lead}
    <span class="meta"><b>${t.fav ? `<span class="fav-dot">${icon('heartFill')}</span>` : ''}${h(t.title)}</b><span>${badge}${hid}${qual}${h(sub)}</span></span>
    ${opts.extra || ''}
    <span class="dur">${t.duration ? fmtTime(t.duration) : ''}</span>
    <button class="icbtn more" data-more="${h(t.id)}" data-list="${list}" data-idx="${idx}" aria-label="Pilihan untuk ${h(t.title)}">${icon('more')}</button>
  </div>`;
}
function listHTML(tracks, ctx, opts = {}) {
  if (!tracks.length) return opts.empty || '<p class="muted pad">Belum ada lagu.</p>';
  const lid = listId(tracks.map(t => t.id), ctx);
  return `<div class="rows">${tracks.map((t, i) => rowHTML(t, lid, i, opts)).join('')}</div>`;
}
// Label kualitas: Lossless / Hi-Res Lossless untuk FLAC, ALAC, WAV, AIFF.
function qualityBadge(t, long = false) {
  const q = t.quality;
  if (q && !q.lossless && state.settings.ext.formatBadge && !long) {
    const kbps = t.size && t.duration ? Math.round(t.size * 8 / t.duration / 1000) : null;
    return `<em class="qbadge lossy">${h(q.codec || '')}${kbps ? ' ' + kbps : ''}</em>`;
  }
  if (!q || !q.lossless) return '';
  const hires = (q.bits && q.bits > 16) || (q.rate && q.rate > 48000);
  const detail = long && (q.bits || q.rate) ? ` ${q.bits ? q.bits + '-bit' : ''}${q.bits && q.rate ? ' / ' : ''}${q.rate ? (q.rate / 1000).toString().replace('.', ',') + ' kHz' : ''}` : '';
  return `<em class="qbadge ${hires ? 'hires' : ''}">${hires ? 'Hi-Res Lossless' : 'Lossless'}${detail}</em>`;
}
function selectBar() {
  const n = state.select ? state.select.ids.size : 0;
  return `<div class="selbar" id="selbar">
    <span><b>${n}</b> dipilih</span>
    <button class="btn sm" data-sel-act="all">Semua</button>
    <button class="btn sm primary" data-sel-act="done">Selesai</button>
  </div>
  <div class="selacts" id="selacts" ${n ? '' : 'hidden'}>
    <button data-sel-act="play">${icon('play')}<span>Putar</span></button>
    <button data-sel-act="queue">${icon('queue')}<span>Antrean</span></button>
    <button data-sel-act="pl">${icon('plus')}<span>Playlist</span></button>
    <button data-sel-act="fav">${icon('heart')}<span>Suka</span></button>
    <button data-sel-act="del" class="danger">${icon('trash')}<span>Hapus</span></button>
  </div>`;
}
function selectToggleBtn() {
  return `<button class="btn sm" data-act="select-on">${icon('select')} Pilih</button>`;
}

function cardHTML({ href, art, title, sub, play }) {
  return `<a class="card" href="${href}">${art}<b>${h(title)}</b>${sub ? `<span>${h(sub)}</span>` : ''}${play ? `<button class="card-play" data-play="${play}" aria-label="Putar">${icon('play')}</button>` : ''}</a>`;
}
function shelf(title, inner, more) {
  if (!inner) return '';
  return `<section class="shelf"><div class="shelf-head"><h2>${h(title)}</h2>${more ? `<a href="${more}" class="link">Lihat semua</a>` : ''}</div><div class="hscroll">${inner}</div></section>`;
}
const enc = s => encodeURIComponent(s);
function playKey(tids, ctx) { return listId(tids, ctx); }

// ================= navigasi =================
const NAV = [['home', 'Beranda', 'home'], ['search', 'Cari', 'search'], ['library', 'Pustaka', 'library'], ['stats', 'Rekap', 'stats']];
function renderNav() {
  $('#nav').innerHTML = NAV.map(([r, label, ic]) => `<a href="#${r}" data-nav="${r}">${icon(ic)}<span>${label}</span></a>`).join('');
}
function route() {
  const raw = location.hash.slice(1) || 'home';
  const [name, ...rest] = raw.split('/');
  return { name, arg: rest.length ? decodeURIComponent(rest.join('/')) : '' };
}
const TOP = { hidden: 'library', lossless: 'library', album: 'library', artist: 'library', playlist: 'library', liked: 'library', recent: 'home', top: 'home', added: 'home', genre: 'search', settings: 'home', mix: 'home', offline: 'library', rediscover: 'home' };

let lastRouteKey = '';
async function render(keepScroll = false) {
  const r = route();
  const key = r.name + '/' + r.arg;
  if (lastRouteKey && !keepScroll) state.scroll[lastRouteKey] = window.scrollY;
  state.lists = {};
  const top = TOP[r.name] || r.name;
  $$('#nav a').forEach(a => a.classList.toggle('on', a.dataset.nav === top));
  const page = PAGES[r.name] || PAGES.home;
  let html;
  try { html = await page(r.arg); } catch (e) { console.error(e); html = `<div class="pad"><p>Terjadi kesalahan saat membuka halaman ini.</p><a class="btn" href="#home">Ke Beranda</a></div>`; }
  app.innerHTML = html;
  hydrate(app);
  if (r.name === 'search') bindSearch();
  if (keepScroll) { /* biarkan */ } else window.scrollTo(0, key !== lastRouteKey ? (state.scroll[key] || 0) : window.scrollY);
  lastRouteKey = key;
}
function rerender() { render(true); }

function backBtn() { return `<button class="icbtn back" data-back aria-label="Kembali">${icon('back')}</button>`; }
function pageHead(title, right = '') {
  return `<header class="phead"><h1>${h(title)}</h1><div class="phead-r">${right}</div></header>`;
}

// ================= halaman =================
const PAGES = {};

function greeting() {
  const hr = new Date().getHours();
  return hr < 11 ? 'Selamat pagi' : hr < 15 ? 'Selamat siang' : hr < 18 ? 'Selamat sore' : 'Selamat malam';
}

PAGES.home = async () => {
  const all = L.realTracks();
  const offline = !navigator.onLine ? `<div class="note">${icon('wifiOff')} Kamu sedang offline. Lagu yang tersimpan di HP tetap bisa diputar.</div>` : '';
  const head = `<header class="phead"><h1>${greeting()}</h1><div class="phead-r"><a class="icbtn" href="#settings" aria-label="Pengaturan">${icon('gear')}</a></div></header>`;
  if (!all.length) {
    return head + offline + `<section class="hero">
      <div class="hero-art">${icon('note')}</div>
      <h2>Mulai dengan lagumu sendiri</h2>
      <p>Pilih file lagu (MP3, M4A, AAC, serta lossless FLAC, ALAC, WAV) dari HP. Lagu disimpan di HP dan bisa diputar tanpa internet.</p>
      <button class="btn primary wide" data-act="samples">${icon('play')} Coba dengan 5 lagu contoh</button>
      <button class="btn wide" data-act="import">${icon('plus')} Impor lagu dari HP</button>
      <a class="btn wide" href="#search" data-catalog>${icon('cloud')} Jelajahi musik berlisensi bebas</a>
      <p class="tiny muted">Di iPhone: simpan lagu ke app File dulu (misalnya dari iCloud Drive atau unduhan), lalu ketuk Impor lagu.</p>
    </section>`;
  }
  const recent = L.trackList('recent').filter(t => t.lastPlayed).slice(0, 12);
  const added = L.trackList('added').slice(0, 12);
  const top = L.trackList('plays').filter(t => t.plays).slice(0, 12);
  const likedN = L.liked().length;
  const pinned = pinnedItems().slice(0, 4).map(x => ({ href: x.href, art: x.art('sm'), title: x.title, sub: 'Disematkan' }));
  const quick = [
    ...pinned,
    { href: '#liked', art: `<span class="art sm"><span class="ph liked">${icon('heartFill')}</span></span>`, title: 'Lagu yang disukai', sub: likedN + ' lagu' },
    { act: 'shuffle-all', art: `<span class="art sm"><span class="ph shuf">${icon('shuffle')}</span></span>`, title: 'Acak semua', sub: all.length + ' lagu' },
    { href: '#added', art: `<span class="art sm"><span class="ph new">${icon('sparkle')}</span></span>`, title: 'Baru ditambahkan' },
    { href: '#top', art: `<span class="art sm"><span class="ph top">${icon('stats')}</span></span>`, title: 'Paling sering' },
    ...lib.playlists.filter(p => !L.isPinned('playlist', p.id)).slice(0, 2).map(p => ({ href: '#playlist/' + p.id, art: plArt(p, 'sm'), title: p.name })),
  ].slice(0, 8);
  const quickHTML = `<div class="quick">${quick.map(q => q.href
    ? `<a class="qtile" href="${q.href}">${q.art}<span><b>${h(q.title)}</b>${q.sub ? `<small>${h(q.sub)}</small>` : ''}</span></a>`
    : `<button class="qtile" data-act="${q.act}">${q.art}<span><b>${h(q.title)}</b>${q.sub ? `<small>${h(q.sub)}</small>` : ''}</span></button>`).join('')}</div>`;
  const trackCards = (arr, name) => {
    if (!arr.length) return '';
    const lid = playKey(arr.map(t => t.id), { type: 'shelf', name });
    return arr.map((t, i) => `<button class="card" data-row data-tid="${h(t.id)}" data-list="${lid}" data-idx="${i}">${artHTML(t)}<b>${h(t.title)}</b><span>${h(t.artist || '')}</span></button>`).join('');
  };
  const mixes = makeMixes();
  const mixHTML = mixes.map((m, i) => cardHTML({ href: '#mix/' + i, art: `<span class="art mix" style="--h:${m.hue}">${mosaicHTML(m.tracks)}<em>${h(m.short)}</em></span>`, title: m.name, sub: m.sub, play: playKey(m.tracks.map(t => t.id), { type: 'mix', id: String(i), name: m.name }) })).join('');
  const albums = L.albums().sort((a, b) => b.added - a.added).slice(0, 12);
  const albHTML = albums.map(a => cardHTML({ href: '#album/' + enc(a.key), art: artHTML({ title: a.title, coverId: a.coverId, thumb: a.thumb }), title: a.title, sub: a.artist })).join('');
  const plHTML = lib.playlists.map(p => cardHTML({ href: '#playlist/' + p.id, art: plArt(p), title: p.name, sub: p.trackIds.length + ' lagu' })).join('');
  const redis = rediscover();
  const sh = state.settings.shelves;
  const sampleCard = !state.samplesAdded ? `<button class="note sample-card" data-act="samples">${icon('note')}<span><b>Lagu contoh</b><br>5 lagu orisinal bebas pakai untuk mencoba Alun, termasuk lossless dan lirik.</span></button>` : '';
  return head + offline + quickHTML + sampleCard +
    (sh.recent ? shelf('Baru diputar', trackCards(recent, 'Baru diputar'), '#recent') : '') +
    (sh.mix ? shelf('Mix untukmu', mixHTML) : '') +
    (sh.top ? shelf('Paling sering kamu putar', trackCards(top, 'Paling sering diputar'), '#top') : '') +
    (sh.rediscover ? shelf('Temukan lagi', trackCards(redis, 'Temukan lagi'), redis.length > 6 ? '#rediscover' : '') : '') +
    (sh.added ? shelf('Baru ditambahkan', trackCards(added, 'Baru ditambahkan'), '#added') : '') +
    (sh.albums ? shelf('Album', albHTML, '#library') : '') +
    (sh.playlists ? shelf('Playlist kamu', plHTML) : '') +
    `<div class="pad center"><button class="btn" data-act="import">${icon('plus')} Impor lagu lagi</button></div>`;
};

function pinnedItems() {
  const out = [];
  for (const pin of lib.pins) {
    if (pin.type === 'playlist') { const p = L.playlist(pin.id); if (p) out.push({ ...pin, href: '#playlist/' + p.id, title: p.name, sub: 'Playlist · ' + p.trackIds.length + ' lagu', art: c => plArt(p, c) }); }
    else if (pin.type === 'album') { const a = L.albums().find(x => x.key === pin.id); if (a) out.push({ ...pin, href: '#album/' + enc(a.key), title: a.title, sub: 'Album · ' + (a.artist || ''), art: c => artHTML({ title: a.title, coverId: a.coverId, thumb: a.thumb }, c) }); }
    else if (pin.type === 'artist') { const a = L.artists().find(x => x.key === pin.id); if (a) out.push({ ...pin, href: '#artist/' + enc(a.key), title: a.name, sub: 'Artis', art: c => artHTML({ title: a.name, coverId: a.coverId, thumb: a.thumb }, c + ' round') }); }
  }
  return out;
}
function pinBtn(type, id) {
  const on = L.isPinned(type, id);
  return `<button class="icbtn ${on ? 'on' : ''}" data-pin-type="${type}" data-pin-id="${h(id)}" aria-label="${on ? 'Lepas sematan' : 'Sematkan'}">${icon('pin')}</button>`;
}

// Mix otomatis dari artis dan genre yang paling sering diputar.
function makeMixes() {
  const all = L.realTracks();
  if (all.length < 4) return [];
  const mixes = [];
  const arts = L.artists().filter(a => a.tracks.length >= 1).sort((a, b) => b.plays - a.plays || b.tracks.length - a.tracks.length);
  const genres = L.genres();
  const pick = (arr, n) => arr.slice().sort(() => Math.random() - 0.5).slice(0, n);
  for (const a of arts.slice(0, 3)) {
    if (a.name === 'Artis tidak dikenal') continue;
    const g = new Set(a.tracks.map(t => t.genre).filter(Boolean));
    const similar = all.filter(t => t.artist !== a.name && g.has(t.genre));
    const tracks = [...pick(a.tracks, 12), ...pick(similar, 13)];
    if (tracks.length >= 3) mixes.push({ name: 'Mix ' + a.name, short: a.name, sub: 'Bersama lagu yang mirip', tracks, hue: hueOf(a.name) });
  }
  for (const g of genres.slice(0, 2)) {
    const tracks = pick(all.filter(t => t.genre === g.name), 25);
    if (tracks.length >= 3) mixes.push({ name: 'Mix ' + g.name, short: g.name, sub: 'Dari pustakamu', tracks, hue: hueOf(g.name) });
  }
  const favs = L.liked();
  if (favs.length >= 3) mixes.push({ name: 'Favorit acak', short: 'Favorit', sub: 'Lagu yang kamu sukai', tracks: pick(favs, 30), hue: 30 });
  state.mixes = mixes;
  return mixes;
}
function rediscover() {
  const cutoff = Date.now() - 21 * 864e5;
  return L.realTracks().filter(t => (t.plays || 0) >= 2 && t.lastPlayed && t.lastPlayed < cutoff).sort((a, b) => b.plays - a.plays).slice(0, 20);
}

function collectionPage({ title, sub, art, tracks, ctx, opts = {}, actions = '', right = '', tools = '' }) {
  const total = tracks.reduce((s, t) => s + (t.duration || 0), 0);
  const lid = listId(tracks.map(t => t.id), ctx);
  if (state.select) state.select.pool = tracks.map(t => t.id);
  const lossless = tracks.length && tracks.every(t => t.quality && t.quality.lossless) ? qualityBadge(tracks[0]) : '';
  return `<div class="topbar">${backBtn()}<span class="topbar-r">${right}</span></div>
  <header class="chead">
    ${art}
    <h1>${h(title)}</h1>
    ${sub ? `<p class="chead-sub">${sub}</p>` : ''}
    <p class="muted tiny">${lossless}${tracks.length} lagu${total ? ' · ' + fmtTotal(total) : ''}</p>
    <div class="chead-btns">
      <button class="btn primary" data-playlist-play="${lid}" ${tracks.length ? '' : 'disabled'}>${icon('play')} Putar</button>
      <button class="btn" data-playlist-shuffle="${lid}" ${tracks.length ? '' : 'disabled'}>${icon('shuffle')} Acak</button>
      ${actions}
    </div>
  </header>
  ${state.select ? selectBar() : (tracks.length > 1 || tools ? `<div class="toolbar">${tools || '<span></span>'}${tracks.length > 1 ? selectToggleBtn() : ''}</div>` : '')}
  ${tracks.length ? `<div class="rows">${tracks.map((t, i) => rowHTML(t, lid, i, opts)).join('')}</div>` : (opts.empty || '<p class="muted pad center">Belum ada lagu.</p>')}`;
}

PAGES.album = async key => {
  const a = L.albums().find(x => x.key === key);
  if (!a) return notFound('Album tidak ditemukan.');
  return collectionPage({
    title: a.title, sub: `<a href="#artist/${enc(L.artistKey(a.artist))}">${h(a.artist || 'Artis tidak dikenal')}</a>${a.year ? ' · ' + a.year : ''}`,
    art: artHTML({ title: a.title, coverId: a.coverId, thumb: a.thumb }, 'xl'), tracks: a.tracks,
    ctx: { type: 'album', id: key, name: a.title }, opts: { num: true, showAlbum: false },
    right: pinBtn('album', key),
  });
};

PAGES.artist = async key => {
  const a = L.artists().find(x => x.key === key);
  if (!a) return notFound('Artis tidak ditemukan.');
  const popular = a.tracks.slice().sort((x, y) => (y.plays || 0) - (x.plays || 0)).slice(0, 5);
  const albums = L.albums().filter(al => L.artistKey(al.artist) === key || al.tracks.some(t => L.artistKey(t.artist) === key));
  const all = a.tracks.slice().sort((x, y) => L.sortKey(x.album).localeCompare(L.sortKey(y.album)) || (x.trackNo || 0) - (y.trackNo || 0));
  const lid = listId(all.map(t => t.id), { type: 'artist', id: key, name: a.name });
  return `<div class="topbar">${backBtn()}<span class="topbar-r">${pinBtn('artist', key)}</span></div>
  <header class="chead">
    ${artHTML({ title: a.name, coverId: a.coverId, thumb: a.thumb }, 'xl round')}
    <h1>${h(a.name)}</h1>
    <p class="muted tiny">${a.tracks.length} lagu · ${a.plays} kali diputar</p>
    <div class="chead-btns"><button class="btn primary" data-playlist-play="${lid}">${icon('play')} Putar</button><button class="btn" data-playlist-shuffle="${lid}">${icon('shuffle')} Acak</button><button class="btn" data-act="artist-radio" data-artist="${h(key)}">${icon('radio')} Radio</button></div>
  </header>
  <h2 class="sec">Populer di pustakamu</h2>${listHTML(popular, { type: 'artist', id: key, name: a.name })}
  ${albums.length ? shelf('Album', albums.map(al => cardHTML({ href: '#album/' + enc(al.key), art: artHTML({ title: al.title, coverId: al.coverId, thumb: al.thumb }), title: al.title, sub: al.year || '' })).join('')) : ''}
  <h2 class="sec">Semua lagu</h2><div class="rows">${all.map((t, i) => rowHTML(t, lid, i)).join('')}</div>`;
};

PAGES.playlist = async id => {
  const p = L.playlist(id);
  if (!p) return notFound('Playlist tidak ditemukan.');
  const all = L.playlistTracks(p);
  const edit = state.editPlaylist === id;
  let tracks = all;
  const f = norm(state.plFilter).trim();
  if (!edit) {
    if (f) tracks = tracks.filter(t => norm(t.title + ' ' + t.artist + ' ' + t.album).includes(f));
    const srt = { title: (a, b) => L.sortKey(a.title).localeCompare(L.sortKey(b.title), 'id'), artist: (a, b) => L.sortKey(a.artist).localeCompare(L.sortKey(b.artist), 'id') || L.sortKey(a.title).localeCompare(L.sortKey(b.title), 'id'), recent: (a, b) => all.indexOf(b) - all.indexOf(a), duration: (a, b) => (a.duration || 0) - (b.duration || 0) }[state.plSort];
    if (srt) tracks = tracks.slice().sort(srt);
  }
  const tools = all.length > 1 ? `<span class="pl-tools"><input id="pl-filter" type="search" placeholder="Cari di playlist" value="${h(state.plFilter)}" autocomplete="off">
    <select id="pl-sort" aria-label="Urutkan">${[['custom', 'Urutan sendiri'], ['recent', 'Baru ditambah'], ['title', 'Judul'], ['artist', 'Artis'], ['duration', 'Durasi']].map(([v, l]) => `<option value="${v}" ${state.plSort === v ? 'selected' : ''}>${l}</option>`).join('')}</select></span>` : '';
  const opts = {
    empty: `<div class="pad center"><p class="muted">Playlist ini masih kosong.</p><button class="btn primary" data-act="pl-add" data-pid="${p.id}">${icon('plus')} Tambah lagu</button></div>`,
    extra: '',
  };
  let html = collectionPage({
    title: p.name, sub: p.desc ? h(p.desc) : '', art: plArt(p, 'xl'), tracks,
    ctx: { type: 'playlist', id: p.id, name: p.name }, opts, tools, right: pinBtn('playlist', p.id),
    actions: `<button class="btn" data-act="pl-add" data-pid="${p.id}">${icon('plus')}</button><button class="btn" data-act="pl-menu" data-pid="${p.id}" aria-label="Pilihan playlist">${icon('more')}</button>`,
  });
  if (edit) {
    html = html.replace(/<div class="toolbar">[\s\S]*$/, '').replace(/<div class="rows">[\s\S]*$/, '') + `<div class="note">Atur urutan, lalu ketuk Selesai. <button class="btn sm primary" data-act="pl-edit-done">Selesai</button></div>
    <div class="rows">${tracks.map((t, i) => `<div class="row edit">${artHTML(t, 'sm')}<span class="meta"><b>${h(t.title)}</b><span>${h(t.artist || '')}</span></span>
      <button class="icbtn" data-pl-move="${i}" data-dir="-1" aria-label="Naik">${icon('up')}</button>
      <button class="icbtn" data-pl-move="${i}" data-dir="1" aria-label="Turun">${icon('down')}</button>
      <button class="icbtn" data-pl-remove="${i}" aria-label="Hapus dari playlist">${icon('x')}</button></div>`).join('')}</div>`;
  }
  return html;
};

PAGES.liked = async () => collectionPage({
  title: 'Lagu yang disukai', art: `<span class="art xl"><span class="ph liked">${icon('heartFill')}</span></span>`, tracks: L.liked(),
  ctx: { type: 'liked', id: '', name: 'Lagu yang disukai' }, opts: { empty: '<p class="muted pad center">Ketuk ikon hati di lagu mana pun untuk menyimpannya di sini.</p>' },
});
PAGES.recent = async () => collectionPage({ title: 'Baru diputar', art: `<span class="art xl"><span class="ph new">${icon('queue')}</span></span>`, tracks: L.trackList('recent').filter(t => t.lastPlayed).slice(0, 100), ctx: { type: 'recent', name: 'Baru diputar' } });
PAGES.top = async () => collectionPage({ title: 'Paling sering diputar', art: `<span class="art xl"><span class="ph top">${icon('stats')}</span></span>`, tracks: L.trackList('plays').filter(t => t.plays).slice(0, 100), ctx: { type: 'top', name: 'Paling sering diputar' }, opts: { extra: '' } });
PAGES.added = async () => collectionPage({ title: 'Baru ditambahkan', art: `<span class="art xl"><span class="ph new">${icon('sparkle')}</span></span>`, tracks: L.trackList('added').slice(0, 100), ctx: { type: 'added', name: 'Baru ditambahkan' } });
PAGES.rediscover = async () => collectionPage({ title: 'Temukan lagi', art: `<span class="art xl"><span class="ph shuf">${icon('sparkle')}</span></span>`, tracks: rediscover(), ctx: { type: 'rediscover', name: 'Temukan lagi' } });
PAGES.offline = async () => collectionPage({ title: 'Tersimpan dari katalog', art: `<span class="art xl"><span class="ph new">${icon('download')}</span></span>`, tracks: L.realTracks().filter(t => t.source === 'catalog' && t.hasAudio), ctx: { type: 'offline', name: 'Tersimpan dari katalog' } });
PAGES.genre = async g => collectionPage({ title: g, art: `<span class="art xl"><span class="ph" style="--h:${hueOf(g)}">${icon('note')}</span></span>`, tracks: L.trackList('artist').filter(t => t.genre === g), ctx: { type: 'genre', id: g, name: g } });
PAGES.mix = async i => {
  const m = (state.mixes || makeMixes())[+i];
  if (!m) return notFound('Mix sudah berubah. Buka lagi dari Beranda.');
  return collectionPage({ title: m.name, sub: h(m.sub), art: `<span class="art xl mix" style="--h:${m.hue}">${mosaicHTML(m.tracks)}<em>${h(m.short)}</em></span>`, tracks: m.tracks, ctx: { type: 'mix', id: String(i), name: m.name },
    actions: `<button class="btn" data-act="mix-save" data-mix="${i}">Simpan</button>` });
};
PAGES.hidden = async () => collectionPage({ title: 'Lagu yang disembunyikan', art: `<span class="art xl"><span class="ph pl">${icon('eyeOff')}</span></span>`, tracks: L.hiddenTracks(), ctx: { type: 'hidden', name: 'Lagu yang disembunyikan' },
  opts: { empty: '<p class="muted pad center">Belum ada. Lagu yang disembunyikan tidak ikut diputar saat acak, mix, radio, dan putar otomatis, tapi tetap bisa diputar kalau diketuk langsung.</p>' } });
PAGES.lossless = async () => collectionPage({ title: 'Lossless', sub: 'File FLAC, ALAC, WAV, dan AIFF milikmu, diputar apa adanya tanpa kompresi ulang.', art: `<span class="art xl"><span class="ph top">${icon('note')}</span></span>`, tracks: L.trackList('artist').filter(t => t.quality && t.quality.lossless), ctx: { type: 'lossless', name: 'Lossless' } });
function notFound(msg) { return `<div class="topbar">${backBtn()}</div><p class="pad muted">${h(msg)}</p>`; }

// ---------- Pustaka ----------
PAGES.library = async () => {
  const tabs = [['playlists', 'Playlist'], ['songs', 'Lagu'], ['albums', 'Album'], ['artists', 'Artis'], ['genres', 'Genre']];
  const right = `<button class="icbtn" data-act="import" aria-label="Impor lagu">${icon('plus')}</button>`;
  let body = '';
  const t = state.libTab;
  if (t === 'playlists') {
    const likedN = L.liked().length;
    const offN = L.realTracks().filter(x => x.source === 'catalog' && x.hasAudio).length;
    body = `<div class="rows">
      <button class="row" data-act="new-playlist"><span class="art sm"><span class="ph plus">${icon('plus')}</span></span><span class="meta"><b>Buat playlist</b></span></button>
      <a class="row" href="#liked"><span class="art sm"><span class="ph liked">${icon('heartFill')}</span></span><span class="meta"><b>Lagu yang disukai</b><span>${likedN} lagu</span></span></a>
      ${L.realTracks().some(x => x.quality && x.quality.lossless) ? `<a class="row" href="#lossless"><span class="art sm"><span class="ph top">${icon('note')}</span></span><span class="meta"><b>Lossless</b><span>${L.realTracks().filter(x => x.quality && x.quality.lossless).length} lagu kualitas penuh</span></span></a>` : ''}
      ${offN ? `<a class="row" href="#offline"><span class="art sm"><span class="ph new">${icon('download')}</span></span><span class="meta"><b>Tersimpan dari katalog</b><span>${offN} lagu</span></span></a>` : ''}
      ${pinnedItems().map(x => `<a class="row" href="${x.href}">${x.art('sm')}<span class="meta"><b><span class="pin-dot">${icon('pin')}</span>${h(x.title)}</b><span>${h(x.sub)}</span></span></a>`).join('')}
      ${lib.playlists.filter(p => !L.isPinned('playlist', p.id)).map(p => `<a class="row" href="#playlist/${p.id}">${plArt(p, 'sm')}<span class="meta"><b>${h(p.name)}</b><span>Playlist · ${p.trackIds.length} lagu</span></span></a>`).join('')}
    </div>`;
  } else if (t === 'songs') {
    const sorts = [['added', 'Terbaru'], ['title', 'Judul'], ['artist', 'Artis'], ['plays', 'Paling sering']];
    const tracks = L.trackList(state.songSort);
    if (state.select) state.select.pool = tracks.map(t => t.id);
    body = (state.select ? selectBar() : `<div class="toolbar"><span class="muted tiny">${tracks.length} lagu</span><span class="tb-r">${tracks.length > 1 ? selectToggleBtn() : ''}<select id="song-sort" aria-label="Urutkan">${sorts.map(([v, l]) => `<option value="${v}" ${state.songSort === v ? 'selected' : ''}>${l}</option>`).join('')}</select></span></div>`) +
      listHTML(tracks, { type: 'library', name: 'Semua lagu' }, { empty: emptyLib() });
  } else if (t === 'albums') {
    const albums = L.albums();
    body = albums.length ? `<div class="grid">${albums.map(a => cardHTML({ href: '#album/' + enc(a.key), art: artHTML({ title: a.title, coverId: a.coverId, thumb: a.thumb }), title: a.title, sub: a.artist })).join('')}</div>` : emptyLib('Album muncul otomatis dari info di file lagu.');
  } else if (t === 'artists') {
    const arts = L.artists();
    body = arts.length ? `<div class="rows">${arts.map(a => `<a class="row" href="#artist/${enc(a.key)}">${artHTML({ title: a.name, coverId: a.coverId, thumb: a.thumb }, 'sm round')}<span class="meta"><b>${h(a.name)}</b><span>${a.tracks.length} lagu</span></span></a>`).join('')}</div>` : emptyLib();
  } else if (t === 'genres') {
    const gs = L.genres();
    body = gs.length ? `<div class="chips wrap">${gs.map(g => `<a class="chip big" href="#genre/${enc(g.name)}" style="--h:${hueOf(g.name)}">${h(g.name)} <small>${g.n}</small></a>`).join('')}</div>` : emptyLib('Genre dibaca dari info di file lagu.');
  }
  return pageHead('Pustaka', right) +
    `<div class="chips sticky">${tabs.map(([k, l]) => `<button class="chip ${t === k ? 'on' : ''}" data-libtab="${k}">${l}</button>`).join('')}</div>` + body;
};
function emptyLib(extra = '') {
  return `<div class="pad center"><p class="muted">${extra || 'Pustakamu masih kosong.'}</p><button class="btn primary" data-act="import">${icon('plus')} Impor lagu</button></div>`;
}

// ---------- Cari ----------
PAGES.search = async () => {
  const mode = state.searchMode;
  state.recentSearches = await L.recentSearches();
  return pageHead('Cari') + `
  <div class="searchbar"><span>${icon('search')}</span><input id="q" type="search" placeholder="${mode === 'lib' ? 'Lagu, artis, album, atau lirik' : 'Cari musik berlisensi bebas'}" value="${h(mode === 'lib' ? state.searchQ : state.cat.q)}" autocomplete="off" enterkeyhint="search"></div>
  <div class="seg"><button class="${mode === 'lib' ? 'on' : ''}" data-smode="lib">Pustakamu</button><button class="${mode === 'cat' ? 'on' : ''}" data-smode="cat">Katalog bebas</button></div>
  <div id="sres">${mode === 'lib' ? libResults(state.searchQ) : catResults()}</div>`;
};
function norm(s) { return String(s || '').toLocaleLowerCase('id').normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
function libResults(q) {
  q = norm(q).trim();
  if (!q) {
    const gs = L.genres().slice(0, 12);
    const rs = state.recentSearches || [];
    return `${rs.length ? `<div class="qhead pad-x"><h2 class="sec" style="padding-left:0">Pencarian terakhir</h2><button class="link" data-act="clear-recent">Hapus</button></div><div class="chips wrap">${rs.map(r => `<button class="chip" data-recent="${h(r)}">${h(r)}</button>`).join('')}</div>` : ''}${gs.length ? `<h2 class="sec">Genre di pustakamu</h2><div class="tiles">${gs.map(g => `<a class="tile" href="#genre/${enc(g.name)}" style="--h:${hueOf(g.name)}">${h(g.name)}</a>`).join('')}</div>` : ''}
    <h2 class="sec">Jelajahi katalog bebas</h2><div class="tiles">${C.MOODS.map(m => `<button class="tile" data-mood="${h(m.q)}" style="--h:${hueOf(m.label)}">${h(m.label)}</button>`).join('')}</div>`;
  }
  const words = q.split(/\s+/);
  const match = s => { const n = norm(s); return words.every(w => n.includes(w)); };
  const all = L.realTracks();
  const songs = all.filter(t => match(t.title + ' ' + t.artist + ' ' + t.album));
  const lyr = all.filter(t => t.lyrics && !songs.includes(t) && norm(t.lyrics).includes(q)).slice(0, 10);
  const arts = L.artists().filter(a => match(a.name)).slice(0, 8);
  const albs = L.albums().filter(a => match(a.title + ' ' + a.artist)).slice(0, 12);
  const pls = lib.playlists.filter(p => match(p.name));
  if (!songs.length && !lyr.length && !arts.length && !albs.length && !pls.length) {
    return `<p class="pad muted center">Tidak ada yang cocok di pustakamu. <button class="link" data-smode="cat" data-carry="1">Cari "${h(state.searchQ)}" di katalog bebas</button></p>`;
  }
  let out = '';
  if (arts.length) out += `<h2 class="sec">Artis</h2><div class="rows">${arts.map(a => `<a class="row" href="#artist/${enc(a.key)}">${artHTML({ title: a.name, coverId: a.coverId, thumb: a.thumb }, 'sm round')}<span class="meta"><b>${h(a.name)}</b><span>Artis · ${a.tracks.length} lagu</span></span></a>`).join('')}</div>`;
  if (songs.length) out += `<h2 class="sec">Lagu</h2>` + listHTML(songs.slice(0, 50), { type: 'search', name: 'Pencarian "' + state.searchQ + '"' });
  if (albs.length) out += shelf('Album', albs.map(a => cardHTML({ href: '#album/' + enc(a.key), art: artHTML({ title: a.title, coverId: a.coverId, thumb: a.thumb }), title: a.title, sub: a.artist })).join(''));
  if (pls.length) out += `<h2 class="sec">Playlist</h2><div class="rows">${pls.map(p => `<a class="row" href="#playlist/${p.id}">${plArt(p, 'sm')}<span class="meta"><b>${h(p.name)}</b><span>${p.trackIds.length} lagu</span></span></a>`).join('')}</div>`;
  if (lyr.length) out += `<h2 class="sec">Ada di lirik</h2>` + listHTML(lyr, { type: 'search', name: 'Lirik "' + state.searchQ + '"' });
  return out;
}
function catResults() {
  const c = state.cat;
  const intro = `<p class="tiny muted pad-x">Musik dari Openverse: karya berlisensi Creative Commons yang boleh didengar gratis, kebanyakan dari Jamendo, Freesound, dan Wikimedia. Butuh internet untuk memutar, kecuali kamu simpan untuk offline.</p>`;
  if (!navigator.onLine) return intro + `<div class="note">${icon('wifiOff')} Katalog butuh internet.</div>`;
  if (!c.q) return intro + `<div class="tiles">${C.MOODS.map(m => `<button class="tile" data-mood="${h(m.q)}" style="--h:${hueOf(m.label)}">${h(m.label)}</button>`).join('')}</div>`;
  if (c.loading && !c.items.length) return `<p class="pad muted center">Mencari…</p>`;
  if (c.error) return `<div class="note">${h(c.error)}</div>`;
  if (!c.items.length) return `<p class="pad muted center">Tidak ada hasil untuk "${h(c.q)}". Coba kata dalam bahasa Inggris, misalnya "piano" atau "chill".</p>`;
  const lid = listId(c.items.map(t => t.id), { type: 'catalog', name: 'Katalog: ' + c.q });
  return intro + `<div class="rows">${c.items.map((it, i) => {
    const t = lib.tracks.get(it.id) || it;
    const inLib = lib.tracks.has(it.id) && !lib.tracks.get(it.id).temp;
    return rowHTML(t, lid, i, { extra: `<button class="icbtn ${inLib ? 'on' : ''}" data-cat-add="${h(it.id)}" aria-label="${inLib ? 'Sudah di pustaka' : 'Tambah ke pustaka'}">${icon(inLib ? 'check' : 'plus')}</button>` }).replace('<span class="meta">', `<span class="meta" title="${h(it.remote.license)}">`).replace(/(<span class="meta"[^>]*><b>[\s\S]*?<\/b><span>)/, `$1<em class="lic">${h(it.remote.license)}</em> `);
  }).join('')}</div>
  ${c.page < c.pages ? `<div class="pad center"><button class="btn" data-act="cat-more" ${c.loading ? 'disabled' : ''}>${c.loading ? 'Memuat…' : 'Muat lagi'}</button></div>` : ''}`;
}

let searchTimer = 0;
function bindSearch() {
  const q = $('#q');
  if (!q) return;
  q.oninput = () => {
    clearTimeout(searchTimer);
    if (state.searchMode === 'lib') {
      state.searchQ = q.value;
      searchTimer = setTimeout(() => { $('#sres').innerHTML = libResults(state.searchQ); hydrate($('#sres')); }, 150);
    }
  };
  q.onkeydown = e => {
    if (e.key === 'Enter') { e.preventDefault(); L.addRecentSearch(q.value); if (state.searchMode === 'cat') runCatalog(q.value.trim()); q.blur(); }
  };
  q.onsearch = () => { if (!q.value && state.searchMode === 'cat') { state.cat = { q: '', items: [], page: 1, pages: 1 }; refreshSearch(); } };
}
function refreshSearch() {
  const box = $('#sres');
  if (!box) return;
  state.lists = {};
  box.innerHTML = state.searchMode === 'lib' ? libResults(state.searchQ) : catResults();
  hydrate(box);
}
async function runCatalog(q, more = false) {
  if (!q) return;
  const c = state.cat;
  if (!more) { state.cat = { q, items: [], page: 1, pages: 1, loading: true, error: '' }; }
  else { c.loading = true; c.page++; }
  refreshSearch();
  const cur = state.cat;
  try {
    const r = await C.search(q, cur.page);
    if (state.cat !== cur) return;
    const items = r.items.map(it => { L.tempCatalog(it); return it; });
    cur.items = more ? cur.items.concat(items.filter(x => !cur.items.some(y => y.id === x.id))) : items;
    cur.pages = r.pages;
  } catch (e) {
    cur.error = e.message && /Katalog|Terlalu/.test(e.message) ? e.message : 'Katalog tidak bisa dibuka. Periksa koneksi internet, lalu coba lagi.';
  }
  cur.loading = false;
  refreshSearch();
}

// ---------- Rekap ----------
PAGES.stats = async () => {
  const history = await db.all('history');
  const byId = new Map([...lib.tracks].map(([k, v]) => [k, v]));
  const s = summarize(history, byId, state.statsPeriod);
  const periods = [['7d', '7 hari'], ['30d', '30 hari'], ['year', 'Tahun ini'], ['all', 'Semua']];
  const maxDay = Math.max(1, ...s.last7.map(d => d.secs));
  const maxHour = Math.max(1, ...s.hours);
  const chips = `<div class="chips">${periods.map(([k, l]) => `<button class="chip ${state.statsPeriod === k ? 'on' : ''}" data-period="${k}">${l}</button>`).join('')}</div>`;
  if (!history.length) return pageHead('Rekap') + chips + `<p class="pad muted center">Rekap muncul setelah kamu mendengarkan beberapa lagu. Sebuah lagu dihitung kalau didengar minimal 30 detik.</p>`;
  const topT = s.topTracks.map(r => ({ r, t: lib.tracks.get(r.key) }));
  const playable = topT.filter(x => x.t).map(x => x.t);
  const lid = listId(playable.map(t => t.id), { type: 'stats', name: 'Teratas ' + periods.find(p => p[0] === state.statsPeriod)[1] });
  return pageHead('Rekap') + chips + `
  <div class="bigstats">
    <div><b>${fmtDuration(s.totalSecs)}</b><span>waktu mendengar</span></div>
    <div><b>${s.plays}</b><span>kali diputar</span></div>
    <div><b>${s.uniqueTracks}</b><span>lagu berbeda</span></div>
    <div><b>${s.streak}</b><span>hari beruntun</span></div>
  </div>
  <section class="card-box"><h2>7 hari terakhir</h2><div class="bars">${s.last7.map(d => `<div class="bar"><i style="height:${Math.round(d.secs / maxDay * 100)}%"></i><span>${h(d.label)}</span><small>${Math.round(d.secs / 60)}m</small></div>`).join('')}</div></section>
  ${s.topArtists.length ? `<section class="card-box"><h2>Artis teratas</h2><ol class="rank">${s.topArtists.slice(0, 5).map((a, i) => `<li><span class="rk">${i + 1}</span><a href="#artist/${enc(L.artistKey(a.label))}">${h(a.label)}</a><small>${a.plays}× · ${fmtDuration(a.secs)}</small></li>`).join('')}</ol></section>` : ''}
  <section class="card-box"><h2>Lagu teratas</h2><ol class="rank">${topT.map((x, i) => `<li><span class="rk">${i + 1}</span>${x.t ? `<button class="link-row" data-row data-tid="${h(x.t.id)}" data-list="${lid}" data-idx="${playable.indexOf(x.t)}">${h(x.r.label)}</button>` : `<span>${h(x.r.label)}</span>`}<small>${x.r.plays}×</small></li>`).join('')}</ol>
    ${playable.length ? `<div class="row-btns"><button class="btn" data-playlist-play="${lid}">${icon('play')} Putar</button><button class="btn" data-act="stats-save" data-list="${lid}">Simpan sebagai playlist</button></div>` : ''}</section>
  ${s.topAlbums.length ? `<section class="card-box"><h2>Album teratas</h2><ol class="rank">${s.topAlbums.slice(0, 5).map((a, i) => `<li><span class="rk">${i + 1}</span><a href="#album/${enc(L.albumKey(lib.tracks.get(a.trackId) || {}))}">${h(a.label)}</a><small>${a.plays}×</small></li>`).join('')}</ol></section>` : ''}
  ${s.topGenres.length ? `<section class="card-box"><h2>Genre</h2><div class="chips wrap">${s.topGenres.slice(0, 8).map(g => `<span class="chip" style="--h:${hueOf(g.label)}">${h(g.label)} <small>${g.plays}×</small></span>`).join('')}</div></section>` : ''}
  <section class="card-box"><h2>Jam mendengar</h2><div class="bars hours">${s.hours.map((x, i) => `<div class="bar"><i style="height:${Math.round(x / maxHour * 100)}%"></i>${i % 6 === 0 ? `<span>${i}</span>` : '<span></span>'}</div>`).join('')}</div>
    ${s.peakHour != null ? `<p class="muted tiny">Paling sering sekitar pukul ${s.peakHour}.00 sampai ${(s.peakHour + 1) % 24}.00.</p>` : ''}</section>
  <p class="tiny muted pad">${s.daysActive} hari aktif pada periode ini. Sebuah lagu dihitung diputar kalau didengar minimal 30 detik atau setengah durasinya.</p>`;
};

// ---------- Pengaturan ----------
PAGES.settings = async () => {
  const s = state.settings;
  let storage = '';
  try {
    if (navigator.storage && navigator.storage.estimate) {
      const e = await navigator.storage.estimate();
      const persisted = navigator.storage.persisted ? await navigator.storage.persisted() : false;
      storage = `<p>${(e.usage / 1048576).toFixed(0)} MB dipakai${e.quota ? ` dari sekitar ${(e.quota / 1073741824).toFixed(1)} GB yang tersedia untuk aplikasi ini` : ''}.</p>
      <p class="tiny muted">${persisted ? 'Penyimpanan permanen aktif: browser tidak akan menghapus lagumu saat ruang HP menipis.' : 'Browser bisa menghapus data aplikasi kalau ruang HP sangat penuh. Simpan file asli lagumu di app File sebagai cadangan.'}</p>
      ${!persisted && navigator.storage.persist ? '<button class="btn sm" data-act="persist">Minta penyimpanan permanen</button>' : ''}`;
    }
  } catch (e) { }
  const n = L.realTracks().length;
  return `<div class="topbar">${backBtn()}</div>` + pageHead('Pengaturan') + `
  <section class="card-box"><h2>Tema</h2>
    <div class="seg">${[['dark', 'Gelap'], ['light', 'Terang'], ['auto', 'Ikuti HP']].map(([v, l]) => `<button class="${s.theme === v ? 'on' : ''}" data-theme-set="${v}">${l}</button>`).join('')}</div>
    <p class="tiny muted">Warna aksen</p>
    <div class="swatches">${Object.entries(SCHEMES).map(([k, c]) => `<button class="swatch ${s.scheme === k ? 'on' : ''}" data-scheme="${k}" style="--a:${c.a};--b:${c.b}" aria-label="${h(c.name)}"><i></i><span>${h(c.name)}</span></button>`).join('')}
      <label class="swatch ${s.scheme === 'custom' ? 'on' : ''}"><input type="color" id="custom-accent" value="${h(s.customAccent)}"><i style="--a:${h(s.customAccent)};--b:${h(s.customAccent)}"></i><span>Pilih sendiri</span></label></div>
  </section>
  <section class="card-box"><h2>Tampilan</h2>
    <p class="tiny muted">Ukuran huruf</p>
    <div class="seg">${[['small', 'Kecil'], ['normal', 'Normal'], ['large', 'Besar']].map(([v, l]) => `<button class="${s.fontScale === v ? 'on' : ''}" data-font="${v}">${l}</button>`).join('')}</div>
    <p class="tiny muted">Bentuk sampul</p>
    <div class="seg">${[['round', 'Sudut bulat'], ['square', 'Kotak'], ['circle', 'Lingkaran']].map(([v, l]) => `<button class="${s.coverShape === v ? 'on' : ''}" data-shape="${v}">${l}</button>`).join('')}</div>
    <label class="switch"><input type="checkbox" data-opt="compact" ${s.compact ? 'checked' : ''}><span>Daftar lagu ringkas (lebih banyak lagu per layar)</span></label>
    <p class="tiny muted" style="margin-top:12px">Rak di Beranda</p>
    ${[['recent', 'Baru diputar'], ['mix', 'Mix untukmu'], ['top', 'Paling sering diputar'], ['rediscover', 'Temukan lagi'], ['added', 'Baru ditambahkan'], ['albums', 'Album'], ['playlists', 'Playlist kamu']].map(([k, l]) => `<label class="switch"><input type="checkbox" data-shelf="${k}" ${s.shelves[k] ? 'checked' : ''}><span>${l}</span></label>`).join('')}
  </section>
  <section class="card-box"><h2>Ekstensi</h2>
    <p class="tiny muted">Fitur tambahan yang bisa kamu nyalakan atau matikan.</p>
    ${EXTENSIONS.map(x => `<label class="switch ext"><input type="checkbox" data-ext="${x.key}" ${s.ext[x.key] ? 'checked' : ''}><span><b>${h(x.name)}</b><small>${h(x.desc)}</small></span></label>`).join('')}
  </section>
  <section class="card-box"><h2>CSS sendiri</h2>
    <p class="tiny muted">Untuk yang ingin mengubah tampilan lebih jauh. Contoh: <code>.row .meta b { font-weight: 800 }</code>. Kosongkan untuk kembali normal.</p>
    <textarea id="user-css" rows="5" spellcheck="false" placeholder="/* CSS kamu */">${h(s.userCss || '')}</textarea>
    <div class="row-btns"><button class="btn sm" data-act="css-save">Terapkan</button></div>
  </section>
  <section class="card-box"><h2>Pemutaran</h2>
    <label class="field"><span>Crossfade antar lagu: <b id="cf-v">${s.crossfade ? s.crossfade + ' detik' : 'mati'}</b></span>
      <input type="range" id="cf" min="0" max="12" step="1" value="${s.crossfade}" ${player.canVolume ? '' : 'disabled'}></label>
    ${player.canVolume ? '' : '<p class="tiny muted">Di iPhone dan iPad, Safari tidak mengizinkan web app mengatur volume, jadi crossfade tidak bisa dipakai. Lagu tetap berganti langsung tanpa jeda panjang.</p>'}
    ${player.canVolume ? `<label class="field"><span>Volume</span><input type="range" id="vol" min="0" max="100" value="${Math.round(player.volume * 100)}"></label>` : ''}
    <label class="switch"><input type="checkbox" id="autoplay" ${s.autoplay !== false ? 'checked' : ''}><span>Putar otomatis lagu mirip dari pustaka saat antrean habis</span></label>
    <label class="switch"><input type="checkbox" id="hist" ${s.history ? 'checked' : ''}><span>Catat riwayat putar untuk Rekap</span></label>
    <a class="row" href="#hidden" style="padding-left:0"><span class="meta"><b>Lagu yang disembunyikan</b><span>${L.hiddenTracks().length} lagu</span></span></a>
  </section>
  <section class="card-box"><h2>Penyimpanan</h2><p>${n} lagu di pustaka.</p>${storage}</section>
  <section class="card-box"><h2>Cadangan</h2>
    <p class="tiny muted">Cadangan berisi daftar lagu, playlist, suka, lirik, dan riwayat, tanpa file audio. Kalau pindah HP, impor lagu lagi lalu pulihkan cadangan ini.</p>
    <div class="row-btns"><button class="btn" data-act="backup">${icon('download')} Simpan cadangan</button><button class="btn" data-act="restore">Pulihkan</button></div>
  </section>
  <section class="card-box"><h2>Data</h2>
    <div class="row-btns"><button class="btn" data-act="samples">${icon('note')} Tambah lagu contoh</button><button class="btn danger-ghost" data-act="clear-history">Hapus riwayat putar</button></div>
  </section>
  <section class="card-box"><h2>Tentang Alun</h2>
    <p class="tiny muted">Versi ${VERSION}. Semua lagu, playlist, dan riwayat hanya tersimpan di HP ini. Tidak ada akun, iklan, atau pelacakan.</p>
    <p class="tiny muted">Katalog bebas memakai <a href="https://openverse.org" target="_blank" rel="noopener">Openverse</a>. Setiap lagu katalog punya lisensi Creative Commons sendiri; lihat lewat menu lagu, Info lisensi.</p>
    <p class="tiny muted">Cara pasang di iPhone: buka di Safari, ketuk Bagikan, lalu Tambahkan ke Layar Utama.</p>
  </section>`;
};

// ================= aksi klik =================
document.addEventListener('click', async e => {
  const tgt = e.target.closest('button, a, [data-row], [data-sel]');
  if (!tgt) return;
  const d = tgt.dataset;
  if (d.back != null) { e.preventDefault(); history.length > 1 ? history.back() : (location.hash = '#home'); return; }
  if (d.sel) { e.preventDefault(); const ids = state.select.ids; ids.has(d.sel) ? ids.delete(d.sel) : ids.add(d.sel); tgt.classList.toggle('picked', ids.has(d.sel)); updateSelBar(); return; }
  if (d.selAct) { e.preventDefault(); await selAction(d.selAct); return; }
  if (d.pinType) { e.preventDefault(); const on = await L.togglePin(d.pinType, d.pinId); toast(on ? 'Disematkan di Pustaka dan Beranda' : 'Sematan dilepas'); rerender(); return; }
  if (d.recent) { const q = $('#q'); q.value = d.recent; state.searchQ = d.recent; refreshSearch(); return; }
  if (d.more) { e.preventDefault(); e.stopPropagation(); trackMenu(d.more, d.list, +d.idx); return; }
  if (d.catAdd) { e.preventDefault(); e.stopPropagation(); await addCatalogTrack(d.catAdd); return; }
  if (d.play) { e.preventDefault(); e.stopPropagation(); const l = state.lists[d.play]; if (l) P.playList(l.tids, 0, l.ctx, { shuffle: false }); return; }
  if (d.playlistPlay) { const l = state.lists[d.playlistPlay]; if (l) P.playList(l.tids, 0, l.ctx, { shuffle: false }); return; }
  if (d.playlistShuffle) { const l = state.lists[d.playlistShuffle]; if (l) P.playList(l.tids, 0, l.ctx, { shuffle: true, randomStart: true }); return; }
  if (d.sel == null && tgt.closest('[data-sel]')) return;
  if (d.row != null && tgt.dataset.tid) {
    e.preventDefault();
    const l = state.lists[d.list];
    if (!l) return;
    const tid = d.tid;
    if (player.track && player.track.id === tid) { openFull(); return; }
    if (route().name === 'search' && state.searchQ && state.searchMode === 'lib') L.addRecentSearch(state.searchQ);
    P.playList(l.tids, +d.idx, l.ctx);
    return;
  }
  if (d.catalog != null) { state.searchMode = 'cat'; }
  if (d.libtab) { state.libTab = d.libtab; rerender(); return; }
  if (d.period) { state.statsPeriod = d.period; rerender(); return; }
  if (d.smode) {
    const carry = d.carry && state.searchQ;
    state.searchMode = d.smode;
    await render(true);
    if (carry) { $('#q').value = state.searchQ; runCatalog(state.searchQ); }
    return;
  }
  if (d.mood) { state.searchMode = 'cat'; await render(true); $('#q').value = d.mood; runCatalog(d.mood); return; }
  if (d.scheme) { state.settings.scheme = d.scheme; saveSettings(); applyTheme(); rerender(); return; }
  if (d.font) { state.settings.fontScale = d.font; saveSettings(); applyTheme(); rerender(); return; }
  if (d.shape) { state.settings.coverShape = d.shape; saveSettings(); applyTheme(); rerender(); return; }
  if (d.themeSet) { state.settings.theme = d.themeSet; saveSettings(); applyTheme(); rerender(); return; }
  if (d.plMove != null) { const r = route(); await L.movePlaylistItem(r.arg, +d.plMove, +d.plMove + +d.dir); rerender(); return; }
  if (d.plRemove != null) { const r = route(); await L.removeFromPlaylist(r.arg, +d.plRemove); rerender(); return; }
  if (d.act) { e.preventDefault(); await ACTIONS[d.act]?.(tgt); return; }
});

document.addEventListener('change', e => {
  if (e.target.id === 'song-sort') { state.songSort = e.target.value; rerender(); }
  if (e.target.id === 'custom-accent') { state.settings.customAccent = e.target.value; state.settings.scheme = 'custom'; saveSettings(); applyTheme(); rerender(); }
  if (e.target.dataset.opt) { state.settings[e.target.dataset.opt] = e.target.checked; saveSettings(); applyTheme(); }
  if (e.target.dataset.shelf) { state.settings.shelves[e.target.dataset.shelf] = e.target.checked; saveSettings(); }
  if (e.target.dataset.ext) { state.settings.ext[e.target.dataset.ext] = e.target.checked; saveSettings(); applyExtensions(); toast((e.target.checked ? 'Dinyalakan: ' : 'Dimatikan: ') + EXTENSIONS.find(x => x.key === e.target.dataset.ext).name, 1600); }
  if (e.target.id === 'autoplay') { state.settings.autoplay = e.target.checked; player.autoplay = e.target.checked; saveSettings(); }
  if (e.target.id === 'pl-sort') { state.plSort = e.target.value; rerender(); }
  if (e.target.id === 'hist') { state.settings.history = e.target.checked; player.recordHistory = e.target.checked; saveSettings(); }
  if (e.target.id === 'cf') { state.settings.crossfade = +e.target.value; P.setCrossfade(state.settings.crossfade); saveSettings(); }
});
document.addEventListener('input', e => {
  if (e.target.id === 'cf') $('#cf-v').textContent = +e.target.value ? e.target.value + ' detik' : 'mati';
  if (e.target.id === 'vol') P.setVolume(+e.target.value / 100);
  if (e.target.id === 'pl-filter') {
    state.plFilter = e.target.value;
    clearTimeout(plFilterTimer);
    plFilterTimer = setTimeout(async () => { await render(true); const i = $('#pl-filter'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 250);
  }
});

let plFilterTimer = 0;
const ACTIONS = {
  samples: () => samplesSheet(),
  'css-save': () => { state.settings.userCss = $('#user-css').value; saveSettings(); applyTheme(); toast('CSS diterapkan'); },
  'select-on': () => { state.select = { ids: new Set(), pool: [] }; rerender(); },
  'artist-radio': el => {
    const a = L.artists().find(x => x.key === el.dataset.artist);
    if (!a) return;
    const top = a.tracks.slice().sort((x, y) => (y.plays || 0) - (x.plays || 0))[0];
    startRadio(top.id, 'Radio ' + a.name, a.tracks.map(t => t.id));
  },
  'clear-recent': async () => { await L.clearRecentSearches(); state.recentSearches = []; refreshSearch(); },
  import: () => doImport(),
  'shuffle-all': () => { const all = L.realTracks().map(t => t.id); P.playList(all, 0, { type: 'library', name: 'Semua lagu' }, { shuffle: true, randomStart: true }); },
  'new-playlist': async () => { const name = await promptSheet({ title: 'Playlist baru', placeholder: 'Nama playlist', ok: 'Buat' }); if (name != null) { const p = await L.createPlaylist(name || 'Playlist baru'); location.hash = '#playlist/' + p.id; } },
  'pl-add': el => addSongsSheet(el.dataset.pid),
  'pl-menu': el => playlistMenu(el.dataset.pid),
  'pl-edit-done': () => { state.editPlaylist = false; rerender(); },
  'mix-save': async el => { const m = state.mixes[+el.dataset.mix]; if (!m) return; const p = await L.createPlaylist(m.name, m.tracks.map(t => t.id)); toast('Disimpan sebagai playlist "' + p.name + '"'); },
  'stats-save': async el => { const l = state.lists[el.dataset.list]; if (!l) return; const p = await L.createPlaylist(l.ctx.name, l.tids); toast('Playlist "' + p.name + '" dibuat'); },
  'cat-more': () => runCatalog(state.cat.q, true),
  persist: async () => { const ok = await navigator.storage.persist(); toast(ok ? 'Penyimpanan permanen aktif' : 'Browser belum mengizinkan. Pasang Alun ke Layar Utama lalu coba lagi.'); rerender(); },
  backup: async () => { const data = await L.exportBackup(); downloadBlob(new Blob([JSON.stringify(data)], { type: 'application/json' }), 'alun-cadangan-' + new Date().toISOString().slice(0, 10) + '.json'); },
  restore: async () => {
    const f = await pickFile('pick-backup');
    if (!f) return;
    try { const r = await L.importBackup(JSON.parse(await f[0].text())); toast(`Dipulihkan: ${r.merged} lagu cocok, ${r.history} riwayat`); rerender(); }
    catch (err) { toast(err.message || 'File cadangan tidak bisa dibaca.'); }
  },
  'clear-history': async () => { if (await confirmSheet({ title: 'Hapus semua riwayat putar?', text: 'Rekap dan hitungan putar akan mulai dari nol. Lagu dan playlist tidak terhapus.' })) { await db.clear('history'); for (const t of L.realTracks()) if (t.plays || t.lastPlayed) await L.updateTrack(t.id, { plays: 0, lastPlayed: 0, skips: 0 }); toast('Riwayat dihapus'); rerender(); } },
};

// ================= impor =================
async function doImport() {
  const files = await pickFile('pick-audio');
  if (!files) return;
  const n = files.length;
  openSheet(`<h3 class="sheet-title">Mengimpor lagu</h3><div class="progress"><i id="imp-bar"></i></div><p class="muted tiny" id="imp-txt">Menyiapkan ${n} file…</p>`);
  const res = await L.importFiles(files, (i, total, name) => {
    const b = $('#imp-bar'), t = $('#imp-txt');
    if (b) b.style.width = Math.round((i - 1) / total * 100) + '%';
    if (t) t.textContent = `${i} dari ${total}: ${name}`;
  });
  closeSheet();
  const parts = [];
  if (res.added.length) parts.push(`${res.added.length} lagu ditambahkan`);
  if (res.skipped.length) parts.push(`${res.skipped.length} sudah ada`);
  if (res.failed.length) parts.push(`${res.failed.length} gagal`);
  toast(parts.join(', ') || 'Tidak ada file lagu yang dipilih.', 4000);
  if (res.failed.length) setTimeout(() => openSheet(`<h3 class="sheet-title">Tidak bisa diimpor</h3><ul class="plain">${res.failed.map(f => `<li><b>${h(f.name)}</b><br><span class="muted tiny">${h(f.why)}</span></li>`).join('')}</ul><button class="btn wide" onclick="document.getElementById('sheet-bg').click()">Tutup</button>`), 400);
  if (res.added.length && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => { });
  rerender();
}

async function addCatalogTrack(id) {
  const t = lib.tracks.get(id);
  if (!t) return;
  if (!t.temp) { toast('Sudah ada di pustaka'); return; }
  await L.addCatalog(t);
  toast('Ditambahkan ke pustaka');
  refreshSearch();
}

// ================= pilih banyak =================
function updateSelBar() {
  const n = state.select ? state.select.ids.size : 0;
  const b = $('#selbar b'); if (b) b.textContent = n;
  const a = $('#selacts'); if (a) a.hidden = !n;
}
async function selAction(act) {
  const sel = state.select;
  if (!sel) return;
  const ordered = sel.pool.filter(id => sel.ids.has(id));
  if (act === 'done') { state.select = null; rerender(); return; }
  if (act === 'all') {
    const allOn = sel.pool.every(id => sel.ids.has(id));
    sel.ids = allOn ? new Set() : new Set(sel.pool);
    $$('[data-sel]').forEach(r => r.classList.toggle('picked', sel.ids.has(r.dataset.sel)));
    updateSelBar();
    return;
  }
  if (!ordered.length) return;
  if (act === 'play') { P.playList(ordered, 0, { type: 'select', name: ordered.length + ' lagu pilihan' }); }
  else if (act === 'queue') { P.addToQueue(ordered); toast(ordered.length + ' lagu ditambahkan ke antrean'); }
  else if (act === 'pl') { addToPlaylistSheet(ordered); return; }
  else if (act === 'fav') {
    for (const id of ordered) { const t = lib.tracks.get(id); if (t && !t.fav) await L.toggleFav(id); }
    toast(ordered.length + ' lagu disukai');
  } else if (act === 'del') {
    const r = route();
    const pl = r.name === 'playlist' ? L.playlist(r.arg) : null;
    if (pl) {
      if (!(await confirmSheet({ title: `Hapus ${ordered.length} lagu dari playlist ini?`, text: 'Lagu tetap ada di pustaka.' }))) return;
      pl.trackIds = pl.trackIds.filter(id => !sel.ids.has(id)); await L.savePlaylist(pl);
    } else {
      if (!(await confirmSheet({ title: `Hapus ${ordered.length} lagu dari pustaka?`, text: 'File lagu di Alun ikut terhapus dari HP ini. File asli di app File tidak tersentuh.' }))) return;
      for (const id of ordered) { await L.deleteTrack(id); P.onTrackDeleted(id); }
    }
    toast(ordered.length + ' lagu dihapus');
  }
  state.select = null;
  rerender();
}

// ================= radio =================
function startRadio(seedId, name, extraSeeds = []) {
  const seed = lib.tracks.get(seedId);
  if (!seed) return;
  const ex = new Set([seedId]);
  const fromArtist = extraSeeds.filter(id => id !== seedId && !(lib.tracks.get(id) || {}).hidden).sort(() => Math.random() - 0.5).slice(0, 10);
  fromArtist.forEach(id => ex.add(id));
  const more = L.similar(seedId, ex, 40 - fromArtist.length);
  const mixed = [];
  const a = fromArtist.slice(), b = more.slice();
  while (a.length || b.length) { if (b.length) mixed.push(b.shift()); if (a.length) mixed.push(a.shift()); if (b.length) mixed.push(b.shift()); }
  const tids = [seedId, ...mixed];
  if (tids.length < 2) { toast('Belum ada lagu lain yang mirip di pustakamu.'); return; }
  P.playList(tids, 0, { type: 'radio', id: seedId, name: name || 'Radio ' + seed.title }, { shuffle: false });
  toast('Radio dimulai: ' + (tids.length - 1) + ' lagu mirip, lalu berlanjut otomatis', 3000);
}

function infoSheet(tid) {
  const t = lib.tracks.get(tid);
  const row = (k, v) => v || v === 0 ? `<li><span class="muted">${k}</span><b>${h(v)}</b></li>` : '';
  const q = t.quality || {};
  const fmt = q.codec || (t.type ? t.type.replace('audio/', '').replace('mpeg', 'MP3').replace('mp4', 'M4A').toUpperCase() : '');
  const kbps = t.size && t.duration ? Math.round(t.size * 8 / t.duration / 1000) : null;
  const dt = ts => ts ? new Date(ts).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : '';
  openSheet(`<h3 class="sheet-title">Info lagu</h3>${qualityBadge(t, true) ? `<p>${qualityBadge(t, true)}</p>` : ''}<ul class="kv">
    ${row('Judul', t.title)}${row('Artis', t.artist)}${row('Album', t.album)}${row('Artis album', t.albumArtist)}${row('Tahun', t.year)}${row('Nomor lagu', t.trackNo)}${row('Genre', t.genre)}
    ${row('Durasi', t.duration ? fmtTime(t.duration) : '')}${row('Format', fmt)}${row('Kedalaman bit', q.bits ? q.bits + '-bit' : '')}${row('Sample rate', q.rate ? (q.rate / 1000).toString().replace('.', ',') + ' kHz' : '')}${row('Saluran', q.channels ? (q.channels === 1 ? 'Mono' : q.channels === 2 ? 'Stereo' : q.channels + ' saluran') : '')}
    ${row('Bitrate rata-rata', kbps ? kbps + ' kbps' : '')}${row('Ukuran', t.size ? (t.size / 1048576).toFixed(1) + ' MB' : '')}
    ${row('Nama file', t.fileName)}${row('Sumber', t.source === 'catalog' ? 'Katalog bebas (' + ((t.remote && t.remote.license) || '') + ')' : 'File di HP')}
    ${row('Ditambahkan', dt(t.added))}${row('Diputar', (t.plays || 0) + ' kali')}${row('Dilewati', (t.skips || 0) + ' kali')}${row('Terakhir diputar', dt(t.lastPlayed))}
    ${row('Lirik', t.lyrics ? (parseLyrics(t.lyrics).synced ? 'Ada, bertanda waktu' : 'Ada') : 'Belum ada')}
  </ul>${q.lossless ? '<p class="tiny muted">File lossless diputar apa adanya, tanpa dikompres ulang. Yang terdengar tetap tergantung HP dan earphone: AirPods dan earphone Bluetooth lain mengompres suara lagi saat dikirim.</p>' : ''}`);
}

function rateSheet() {
  const rates = [0.75, 0.9, 1, 1.1, 1.25, 1.5];
  openSheet(`<h3 class="sheet-title">Kecepatan putar</h3><div class="menu">${rates.map(r => `<button data-r="${r}" class="${player.rate === r ? 'on' : ''}">${icon(player.rate === r ? 'check' : 'speed')}<span>${String(r).replace('.', ',')}×${r === 1 ? ' (normal)' : ''}</span></button>`).join('')}</div>`, body => {
    body.onclick = e => { const b = e.target.closest('[data-r]'); if (!b) return; P.setRate(+b.dataset.r); closeSheet(); toast('Kecepatan ' + b.dataset.r.replace('.', ',') + '×'); };
  });
}

// ================= lagu contoh =================
// 5 lagu orisinal CC0 di folder samples/ repo ini. Diunduh sekali, lalu disimpan di HP seperti lagu impor.
async function samplesSheet() {
  let man;
  try {
    const r = await fetch(new URL('samples/index.json', location.href), { cache: 'no-cache' });
    if (!r.ok) throw new Error();
    man = await r.json();
  } catch (e) { toast('Daftar lagu contoh tidak bisa dibuka. Periksa koneksi internet.'); return; }
  const mb = b => (b / 1048576).toFixed(1).replace('.', ',') + ' MB';
  const total = man.tracks.reduce((a, t) => a + t.size, 0);
  openSheet(`<h3 class="sheet-title">Lagu contoh</h3>
    <p class="tiny muted">${h(man.note)} Lisensi: ${h(man.license)}, jadi bebas dipakai.</p>
    <ul class="kv">${man.tracks.map(t => `<li><span><b>${h(t.title)}</b><br><span class="muted tiny">${h(t.desc)}</span></span><span class="muted">${mb(t.size)}</span></li>`).join('')}</ul>
    <div class="progress" hidden id="smp-prog"><i id="smp-bar"></i></div><p class="tiny muted" id="smp-txt">Total sekitar ${mb(total)}. Setelah diunduh, semua bisa diputar tanpa internet.</p>
    <div class="row-btns"><button class="btn ghost" id="smp-cancel">Batal</button><button class="btn primary" id="smp-go">${icon('download')} Tambahkan semua</button></div>`, body => {
    $('#smp-cancel', body).onclick = () => closeSheet();
    $('#smp-go', body).onclick = async () => {
      const go = $('#smp-go', body); go.disabled = true; go.textContent = 'Mengunduh…';
      $('#smp-prog', body).hidden = false;
      const files = [];
      let done = 0;
      try {
        for (const t of man.tracks) {
          $('#smp-txt', body).textContent = `Mengunduh ${t.title}…`;
          const r = await fetch(new URL('samples/' + t.file, location.href));
          if (!r.ok) throw new Error(t.title);
          const b = await r.blob();
          files.push(new File([b], t.file, { type: b.type }));
          done += t.size;
          $('#smp-bar', body).style.width = Math.round(done / total * 100) + '%';
        }
        for (const x of man.extra || []) {
          const r = await fetch(new URL('samples/' + x, location.href));
          if (r.ok) files.push(new File([await r.text()], x, { type: 'text/plain' }));
        }
      } catch (e) {
        toast('Unduhan lagu contoh terputus. Coba lagi saat koneksi lebih stabil.', 4000);
        go.disabled = false; go.textContent = 'Coba lagi';
        return;
      }
      $('#smp-txt', body).textContent = 'Menyimpan di HP…';
      const res = await L.importFiles(files);
      await db.kvSet('samplesAdded', true);
      state.samplesAdded = true;
      closeSheet();
      toast(res.added.length ? `${res.added.length} lagu contoh ditambahkan` : 'Lagu contoh sudah ada di pustakamu', 3000);
      const any = [...lib.tracks.values()].find(t => t.album === man.album);
      location.hash = any ? '#album/' + enc(L.albumKey(any)) : '#library';
      if (any) render();
    };
  });
}

// ================= menu lagu =================
function trackMenu(tid, listKey, idx) {
  const t = lib.tracks.get(tid);
  if (!t) return;
  const r = route();
  const inPlaylist = r.name === 'playlist' ? L.playlist(r.arg) : null;
  const items = [
    ['play-next', 'queue', 'Putar berikutnya'],
    ['add-queue', 'list', 'Tambah ke antrean'],
    ['add-pl', 'plus', 'Tambah ke playlist'],
    ['fav', t.fav ? 'heartFill' : 'heart', t.fav ? 'Hapus dari lagu yang disukai' : 'Sukai'],
    ['radio', 'radio', 'Mulai radio dari lagu ini'],
    t.album ? ['go-album', 'album', 'Buka album'] : null,
    ['go-artist', 'user', 'Buka artis'],
    ['lyrics', 'lyrics', t.lyrics ? 'Ubah lirik' : 'Tambah lirik'],
    player.track && player.track.id === tid ? ['rate', 'speed', 'Kecepatan putar (' + String(player.rate).replace('.', ',') + '×)'] : null,
    ['info', 'info', 'Info lagu'],
    ['hide', 'eyeOff', t.hidden ? 'Tampilkan lagi di acak dan mix' : 'Sembunyikan dari acak dan mix'],
    !t.temp ? ['edit', 'edit', 'Ubah info dan sampul'] : null,
    t.source === 'catalog' && !t.hasAudio ? ['download', 'download', 'Simpan untuk offline'] : null,
    t.source === 'catalog' && t.hasAudio ? ['undownload', 'cloud', 'Hapus simpanan offline'] : null,
    t.source === 'catalog' ? ['license', 'note', 'Info lisensi'] : null,
    inPlaylist ? ['pl-remove', 'x', 'Hapus dari playlist ini'] : null,
    !t.temp ? ['delete', 'trash', 'Hapus dari pustaka'] : null,
  ].filter(Boolean);
  openSheet(`<div class="sheet-track">${artHTML(t, 'md')}<div><b>${h(t.title)}</b><span class="muted">${h(t.artist || 'Artis tidak dikenal')}${t.album ? ' · ' + h(t.album) : ''}</span></div></div>
    <div class="menu">${items.map(([k, ic, l]) => `<button data-m="${k}" class="${k === 'delete' ? 'danger' : ''}">${icon(ic)}<span>${h(l)}</span></button>`).join('')}</div>`, body => {
    hydrate(body);
    body.onclick = async e => {
      const b = e.target.closest('[data-m]');
      if (!b) return;
      const m = b.dataset.m;
      if (m === 'play-next') { P.playNext([tid]); closeSheet(); toast('Diputar berikutnya'); }
      else if (m === 'add-queue') { P.addToQueue([tid]); closeSheet(); toast('Ditambahkan ke antrean'); }
      else if (m === 'add-pl') { addToPlaylistSheet([tid]); }
      else if (m === 'fav') { closeSheet(); await toggleFav(tid); }
      else if (m === 'go-album') { navTo('#album/' + enc(L.albumKey(t))); }
      else if (m === 'go-artist') { navTo('#artist/' + enc(L.artistKey(t.artist))); }
      else if (m === 'lyrics') { lyricsEditor(tid); }
      else if (m === 'radio') { closeSheet(); startRadio(tid); }
      else if (m === 'info') { infoSheet(tid); }
      else if (m === 'rate') { rateSheet(); }
      else if (m === 'hide') { closeSheet(); const on = await L.toggleHidden(tid); toast(on ? 'Disembunyikan. Lagu ini tidak ikut diputar saat acak, mix, radio, dan putar otomatis.' : 'Lagu ditampilkan lagi', 3500); rerender(); }
      else if (m === 'edit') { editTrack(tid); }
      else if (m === 'download') { closeSheet(); await downloadTrack(tid); }
      else if (m === 'undownload') { closeSheet(); await L.removeDownload(tid); toast('Simpanan offline dihapus'); rerender(); }
      else if (m === 'license') { licenseSheet(tid); }
      else if (m === 'pl-remove') { closeSheet(); const pos = inPlaylist.trackIds.indexOf(tid); if (pos >= 0) { await L.removeFromPlaylist(inPlaylist.id, pos); rerender(); toast('Dihapus dari playlist'); } }
      else if (m === 'delete') {
        const ok = await confirmSheet({ title: `Hapus "${t.title}" dari pustaka?`, text: t.source === 'local' ? 'File lagu di Alun ikut terhapus dari HP ini. File asli di app File tidak tersentuh.' : 'Lagu katalog ini dihapus dari pustakamu.' });
        if (ok) { await L.deleteTrack(tid); P.onTrackDeleted(tid); toast('Lagu dihapus'); rerender(); }
      }
    };
  });
}

async function toggleFav(tid) {
  const t = lib.tracks.get(tid);
  if (!t) return;
  if (t.temp) await L.addCatalog(t);
  const on = await L.toggleFav(tid);
  toast(on ? 'Ditambahkan ke lagu yang disukai' : 'Dihapus dari lagu yang disukai');
  updatePlayerUI();
  if (!$('#full').hidden) return;
  rerender();
}

async function downloadTrack(tid) {
  const t = lib.tracks.get(tid);
  const wasTemp = !!t.temp;
  if (wasTemp) await L.addCatalog(t);
  toast('Menyimpan untuk offline…', 6000);
  try { await L.downloadCatalog(tid); toast('Tersimpan. Lagu ini bisa diputar tanpa internet.'); }
  catch (err) { toast(err.message + (wasTemp ? ' Lagu tetap ditambahkan ke pustaka.' : ''), 6000); }
  rerender();
}

function licenseSheet(tid) {
  const t = lib.tracks.get(tid);
  const r = t.remote || {};
  const link = (u, label) => u && /^https:\/\//.test(u) ? `<a href="${h(u)}" target="_blank" rel="noopener">${h(label)}</a>` : '';
  openSheet(`<h3 class="sheet-title">Info lisensi</h3>
    <p><b>${h(t.title)}</b> oleh ${h(t.artist || 'pembuat tidak diketahui')}</p>
    <p>Lisensi: <b>${h(r.license || '-')}</b> ${link(r.licenseUrl, '(baca lisensi)')}</p>
    ${r.provider ? `<p class="muted tiny">Sumber: ${h(r.provider)}</p>` : ''}
    ${r.attribution ? `<p class="tiny muted">${h(r.attribution)}</p>` : ''}
    <p class="tiny">${link(r.landing, 'Buka halaman asli lagu')}</p>
    <p class="tiny muted">Lisensi Creative Commons membolehkan lagu ini didengar gratis. Kalau ingin memakainya di video atau konten, ikuti syarat lisensinya, misalnya mencantumkan nama pembuat, dan jangan dipakai komersial kalau lisensinya NC.</p>`);
}

function addToPlaylistSheet(tids) {
  openSheet(`<h3 class="sheet-title">Tambah ke playlist</h3><div class="menu">
    <button data-new>${icon('plus')}<span>Playlist baru</span></button>
    ${lib.playlists.map(p => `<button data-pid="${p.id}">${icon('list')}<span>${h(p.name)} <small class="muted">${p.trackIds.length}</small></span></button>`).join('')}
  </div>`, body => {
    body.onclick = async e => {
      const b = e.target.closest('button');
      if (!b) return;
      for (const id of tids) { const t = lib.tracks.get(id); if (t && t.temp) await L.addCatalog(t); }
      if (b.dataset.new != null) {
        const name = await promptSheet({ title: 'Playlist baru', placeholder: 'Nama playlist', ok: 'Buat' });
        if (name == null) return;
        const p = await L.createPlaylist(name || 'Playlist baru', tids);
        toast('Ditambahkan ke "' + p.name + '"');
      } else {
        const n = await L.addToPlaylist(b.dataset.pid, tids);
        closeSheet();
        toast(n ? 'Ditambahkan ke "' + L.playlist(b.dataset.pid).name + '"' : 'Sudah ada di playlist itu');
      }
      if (route().name === 'playlist') rerender();
    };
  });
}

function addSongsSheet(pid) {
  const p = L.playlist(pid);
  const sel = new Set();
  const draw = q => {
    const nq = norm(q);
    const arr = L.trackList('title').filter(t => !p.trackIds.includes(t.id) && (!nq || norm(t.title + ' ' + t.artist + ' ' + t.album).includes(nq))).slice(0, 200);
    return arr.length ? arr.map(t => `<label class="row pick">${artHTML(t, 'sm')}<span class="meta"><b>${h(t.title)}</b><span>${h(t.artist || '')}</span></span><input type="checkbox" value="${h(t.id)}" ${sel.has(t.id) ? 'checked' : ''}></label>`).join('') : '<p class="muted pad center">Tidak ada lagu lain.</p>';
  };
  openSheet(`<h3 class="sheet-title">Tambah lagu ke "${h(p.name)}"</h3>
    <div class="searchbar sm"><span>${icon('search')}</span><input id="aq" type="search" placeholder="Cari di pustaka" autocomplete="off"></div>
    <div class="rows pickbox" id="alist">${draw('')}</div>
    <div class="row-btns"><button class="btn ghost" id="acancel">Batal</button><button class="btn primary" id="aok">Tambah</button></div>`, body => {
    hydrate(body);
    $('#aq', body).oninput = e => { $('#alist', body).innerHTML = draw(e.target.value); hydrate($('#alist', body)); };
    $('#alist', body).onchange = e => { if (e.target.checked) sel.add(e.target.value); else sel.delete(e.target.value); $('#aok', body).textContent = sel.size ? `Tambah (${sel.size})` : 'Tambah'; };
    $('#acancel', body).onclick = () => closeSheet();
    $('#aok', body).onclick = async () => { if (sel.size) await L.addToPlaylist(pid, [...sel]); closeSheet(); rerender(); if (sel.size) toast(sel.size + ' lagu ditambahkan'); };
  }, { tall: true });
}

function playlistMenu(pid) {
  const p = L.playlist(pid);
  openSheet(`<h3 class="sheet-title">${h(p.name)}</h3><div class="menu">
    <button data-m="rename">${icon('edit')}<span>Ubah nama dan deskripsi</span></button>
    <button data-m="cover">${icon('album')}<span>${p.coverId ? 'Ganti sampul' : 'Pasang sampul sendiri'}</span></button>
    ${p.coverId ? `<button data-m="uncover">${icon('x')}<span>Kembalikan sampul otomatis</span></button>` : ''}
    <button data-m="order">${icon('list')}<span>Atur urutan</span></button>
    <button data-m="queue">${icon('queue')}<span>Tambah semua ke antrean</span></button>
    <button data-m="dup">${icon('plus')}<span>Duplikat playlist</span></button>
    <button data-m="del" class="danger">${icon('trash')}<span>Hapus playlist</span></button></div>`, body => {
    body.onclick = async e => {
      const b = e.target.closest('[data-m]');
      if (!b) return;
      const m = b.dataset.m;
      if (m === 'rename') {
        const name = await promptSheet({ title: 'Nama playlist', value: p.name });
        if (name == null) return;
        const desc = await promptSheet({ title: 'Deskripsi (boleh kosong)', value: p.desc || '' });
        p.name = name.trim() || p.name; if (desc != null) p.desc = desc.trim();
        await L.savePlaylist(p); rerender();
      } else if (m === 'cover') { const f = await pickFile('pick-img'); if (f) { await L.setPlaylistCover(pid, f[0]); closeSheet(); toast('Sampul playlist diganti'); rerender(); } }
      else if (m === 'uncover') { await L.clearPlaylistCover(pid); closeSheet(); rerender(); }
      else if (m === 'order') { closeSheet(); state.editPlaylist = pid; rerender(); }
      else if (m === 'queue') { P.addToQueue(p.trackIds.slice()); closeSheet(); toast('Ditambahkan ke antrean'); }
      else if (m === 'dup') { const np = await L.createPlaylist(p.name + ' (salinan)', p.trackIds); closeSheet(); location.hash = '#playlist/' + np.id; }
      else if (m === 'del') { if (await confirmSheet({ title: `Hapus playlist "${p.name}"?`, text: 'Lagu di dalamnya tetap ada di pustaka.' })) { await L.deletePlaylist(pid); history.back(); } }
    };
  });
}

function editTrack(tid) {
  const t = lib.tracks.get(tid);
  let newCover = null;
  openSheet(`<h3 class="sheet-title">Ubah info lagu</h3>
    <form class="form" id="ef">
      <div class="cover-edit"><span id="ecov">${artHTML(t, 'md')}</span><button type="button" class="btn sm" id="ecbtn">Ganti sampul</button></div>
      <label>Judul<input name="title" value="${h(t.title)}" required></label>
      <label>Artis<input name="artist" value="${h(t.artist || '')}"></label>
      <label>Album<input name="album" value="${h(t.album || '')}"></label>
      <label>Artis album<input name="albumArtist" value="${h(t.albumArtist || '')}" placeholder="Kosongkan kalau sama"></label>
      <div class="two"><label>Tahun<input name="year" inputmode="numeric" value="${h(t.year || '')}"></label><label>Nomor lagu<input name="trackNo" inputmode="numeric" value="${h(t.trackNo || '')}"></label></div>
      <label>Genre<input name="genre" value="${h(t.genre || '')}"></label>
      <div class="row-btns"><button type="button" class="btn ghost" id="ecancel">Batal</button><button class="btn primary">Simpan</button></div>
    </form>`, body => {
    hydrate(body);
    $('#ecbtn', body).onclick = async () => {
      const f = await pickFile('pick-img');
      if (!f) return;
      newCover = f[0];
      $('#ecov', body).innerHTML = `<span class="art md"><img src="${URL.createObjectURL(newCover)}" alt=""></span>`;
    };
    $('#ecancel', body).onclick = () => closeSheet();
    $('#ef', body).onsubmit = async e => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const num = v => (String(v).match(/\d+/) ? parseInt(String(v).match(/\d+/)[0], 10) : null);
      await L.updateTrack(tid, { title: fd.get('title').trim() || t.title, artist: fd.get('artist').trim(), album: fd.get('album').trim(), albumArtist: fd.get('albumArtist').trim(), year: num(fd.get('year')), trackNo: num(fd.get('trackNo')), genre: fd.get('genre').trim() });
      if (newCover) await L.setCover(tid, newCover);
      closeSheet(); toast('Info lagu disimpan'); rerender(); updatePlayerUI(true);
    };
  }, { tall: true });
}

function lyricsEditor(tid) {
  const t = lib.tracks.get(tid);
  openSheet(`<h3 class="sheet-title">Lirik: ${h(t.title)}</h3>
    <p class="tiny muted">Tempel lirik biasa, atau lirik bertanda waktu (format LRC, misalnya <code>[00:12.50] baris lirik</code>) supaya lirik bergerak mengikuti lagu.</p>
    <textarea id="lt" rows="12" placeholder="Tempel lirik di sini">${h(t.lyrics || '')}</textarea>
    <div class="row-btns"><button class="btn" id="lfile">Impor file .lrc</button>${t.lyrics ? '<button class="btn danger-ghost" id="ldel">Hapus</button>' : ''}<button class="btn primary" id="lsave">Simpan</button></div>`, body => {
    $('#lfile', body).onclick = async () => { const f = await pickFile('pick-lrc'); if (f) $('#lt', body).value = await f[0].text(); };
    const del = $('#ldel', body);
    if (del) del.onclick = async () => { if (t.temp) await L.addCatalog(t); await L.setLyrics(tid, ''); closeSheet(); toast('Lirik dihapus'); lyricsCache = null; updatePlayerUI(true); };
    $('#lsave', body).onclick = async () => { if (t.temp) await L.addCatalog(t); await L.setLyrics(tid, $('#lt', body).value); closeSheet(); toast('Lirik disimpan'); lyricsCache = null; updatePlayerUI(true); };
  }, { tall: true });
}

// ================= pemutar: mini & layar penuh =================
let lastTrackId = null;
let lyricsCache = null;
let seeking = false;

function setIcon(el, name, label) { el.innerHTML = icon(name); if (label) el.setAttribute('aria-label', label); }

function updatePlayerUI(force = false) {
  const t = player.track;
  const mini = $('#mini');
  document.body.classList.toggle('has-mini', !!t);
  mini.hidden = !t;
  if (!t) { if (!$('#full').hidden) closeFull(); return; }
  const changed = force || lastTrackId !== t.id;
  if (changed) {
    lastTrackId = t.id;
    lyricsCache = null;
    $('#mini-title').textContent = t.title;
    $('#mini-artist').textContent = t.artist || 'Artis tidak dikenal';
    $('#mini-art').outerHTML = artHTML(t, 'sm').replace('class="art sm"', 'class="art sm" id="mini-art"');
    hydrate(mini);
    $('#full-title').textContent = t.title;
    $('#full-artist').textContent = t.artist || 'Artis tidak dikenal';
    $('#full-qual').innerHTML = qualityBadge(t, true);
    const c = t.color;
    const col = !state.settings.ext.coverBg ? 'var(--surface2)' : c ? `rgb(${c[0]},${c[1]},${c[2]})` : `hsl(${hueOf(t.title + (t.artist || ''))} 45% 35%)`;
    document.documentElement.style.setProperty('--np', col);
    if (state.panel === 'art' || !$('#full').hidden) renderStage();
    $$('.row').forEach(r => r.classList.toggle('cur', r.dataset.tid === t.id));
  }
  const q = player.q;
  setIcon($('#mini-play'), player.playing ? 'pause' : 'play', player.playing ? 'Jeda' : 'Putar');
  setIcon($('#c-play'), player.playing ? 'pause' : 'play', player.playing ? 'Jeda' : 'Putar');
  $('#c-play').classList.toggle('loading', player.loading && player.playing);
  setIcon($('#mini-next'), 'next', 'Berikutnya');
  setIcon($('#mini-fav'), t.fav ? 'heartFill' : 'heart', t.fav ? 'Batal suka' : 'Suka');
  $('#mini-fav').classList.toggle('on', !!t.fav);
  setIcon($('#full-fav'), t.fav ? 'heartFill' : 'heart', t.fav ? 'Batal suka' : 'Suka');
  $('#full-fav').classList.toggle('on', !!t.fav);
  setIcon($('#c-shuffle'), 'shuffle', q.shuffle ? 'Acak: aktif' : 'Acak: mati');
  $('#c-shuffle').classList.toggle('on', q.shuffle);
  $('#c-repeat').innerHTML = icon('repeat') + (q.repeat === 'one' ? '<i class="one">1</i>' : '');
  $('#c-repeat').setAttribute('aria-label', q.repeat === 'off' ? 'Ulang: mati' : q.repeat === 'all' ? 'Ulang semua' : 'Ulang satu lagu');
  $('#c-repeat').classList.toggle('on', q.repeat !== 'off');
  $('#full-ctx').textContent = (q.ctx && q.ctx.name) || 'Antrean';
  const sl = player.sleep;
  $('#t-sleep').innerHTML = icon('moon') + `<span>${sl.until ? Math.max(1, Math.ceil((sl.until - Date.now()) / 60000)) + ' mnt' : sl.endOfTrack ? 'Akhir lagu' : 'Timer'}</span>`;
  $('#t-sleep').classList.toggle('on', !!(sl.until || sl.endOfTrack));
  $('#t-lyrics').innerHTML = icon('lyrics') + '<span>Lirik</span>';
  $('#t-lyrics').classList.toggle('on', state.panel === 'lyrics');
  $('#t-queue').innerHTML = icon('queue') + '<span>Antrean</span>';
  $('#t-queue').classList.toggle('on', state.panel === 'queue');
  const err = $('#full-err');
  err.hidden = !player.error;
  err.textContent = player.error;
  if (player.error && changed === false && !$('#full').hidden) { /* tetap */ }
  if (state.panel === 'queue' && !$('#full').hidden) renderStage();
  // indikator sedang diputar di daftar
  $$('.row .num').forEach(n => {
    const row = n.closest('.row');
    if (row.dataset.tid === t.id) n.innerHTML = player.playing ? '<span class="eq"><i></i><i></i><i></i></span>' : (lib.tracks.get(t.id).trackNo || (+row.dataset.idx + 1));
  });
  updateTime();
}

function updateTime() {
  const t = player.track;
  if (!t) return;
  const d = player.duration || t.duration || 0;
  const cur = player.time || 0;
  $('#mini-p').style.width = d ? (cur / d * 100).toFixed(2) + '%' : '0';
  if ($('#full').hidden) return;
  if (!seeking) {
    $('#seek').value = d ? Math.round(cur / d * 1000) : 0;
    $('#t-cur').textContent = fmtTime(cur);
    $('#t-left').textContent = '-' + fmtTime(Math.max(0, d - cur));
  }
  $('#seek').style.setProperty('--p', (d ? cur / d * 100 : 0) + '%');
  if (state.panel === 'lyrics') syncLyrics();
}

function renderStage() {
  const st = $('#full-stage');
  const t = player.track;
  if (!t) return;
  st.className = 'full-stage panel-' + state.panel;
  if (state.panel === 'art') {
    st.innerHTML = artHTML(t, 'hero');
    hydrate(st);
  } else if (state.panel === 'lyrics') {
    const lp = getLyrics();
    if (!lp || !lp.lines.length) {
      st.innerHTML = `<div class="lyr-empty"><p>Belum ada lirik untuk lagu ini.</p><button class="btn" data-lyr-edit>${icon('edit')} Tambah lirik</button></div>`;
    } else {
      st.innerHTML = `<div class="lyrics ${lp.synced ? 'synced' : ''}" id="lyr">${lp.lines.map((l, i) => `<p data-li="${i}" ${l.t != null ? `data-t="${l.t}"` : ''}>${h(l.text) || '♪'}</p>`).join('')}${lp.synced ? '' : '<p class="tiny muted">Lirik ini belum bertanda waktu, jadi tidak bergerak mengikuti lagu.</p>'}</div>`;
      lastLine = -2;
      syncLyrics();
    }
  } else if (state.panel === 'queue') {
    renderQueue(st);
  }
}

function getLyrics() {
  const t = player.track;
  if (!t || !t.lyrics) return null;
  if (!lyricsCache || lyricsCache.id !== t.id) lyricsCache = { id: t.id, p: parseLyrics(t.lyrics) };
  return lyricsCache.p;
}
let lastLine = -2;
function syncLyrics() {
  const lp = getLyrics();
  if (!lp || !lp.synced) return;
  const i = activeLine(lp, player.time);
  if (i === lastLine) return;
  lastLine = i;
  const box = $('#lyr');
  if (!box) return;
  $$('p.on', box).forEach(p => p.classList.remove('on'));
  const p = box.querySelector(`[data-li="${i}"]`);
  if (p) {
    p.classList.add('on');
    box.scrollTo({ top: p.offsetTop - box.clientHeight * 0.38, behavior: 'smooth' });
  }
}

function renderQueue(st) {
  const q = player.q;
  const up = P.upcoming();
  const user = [], ctx = [], auto = [];
  let k = 0;
  while (k < up.length && up[k].user) user.push(up[k++]);
  for (const it of up.slice(k)) (it.auto ? auto : ctx).push(it);
  const preview = !up.length ? P.previewAuto() : [];
  const t = player.track;
  const item = (it, i, total) => {
    const tr = lib.tracks.get(it.tid);
    if (!tr) return '';
    return `<div class="row q" data-qpos="${it.pos}">${artHTML(tr, 'sm')}<span class="meta"><b>${h(tr.title)}</b><span>${h(tr.artist || '')}</span></span>
      <button class="icbtn" data-qmove="${it.pos}" data-dir="-1" aria-label="Naik" ${it.pos === q.index + 1 ? 'disabled' : ''}>${icon('up')}</button>
      <button class="icbtn" data-qmove="${it.pos}" data-dir="1" aria-label="Turun" ${it.pos === q.items.length - 1 ? 'disabled' : ''}>${icon('down')}</button>
      <button class="icbtn" data-qrm="${it.pos}" aria-label="Hapus dari antrean">${icon('x')}</button></div>`;
  };
  const remain = up.reduce((s, it) => s + ((lib.tracks.get(it.tid) || {}).duration || 0), 0) + Math.max(0, (player.duration || 0) - player.time);
  st.innerHTML = `<div class="queue">
    ${state.settings.ext.queueTime && up.length ? `<p class="tiny muted">Sisa antrean: ${up.length + 1} lagu, sekitar ${fmtTotal(remain)}</p>` : ''}
    <h3>Sedang diputar</h3>
    <div class="row cur">${artHTML(t, 'sm')}<span class="meta"><b>${h(t.title)}</b><span>${h(t.artist || '')}</span></span></div>
    ${user.length ? `<div class="qhead"><h3>Berikutnya di antrean</h3><button class="link" data-qclear-user>Bersihkan</button></div>${user.map(item).join('')}` : ''}
    ${ctx.length ? `<div class="qhead"><h3>Berikutnya dari ${h((q.ctx && q.ctx.name) || 'daftar')}</h3>${user.length ? '' : '<button class="link" data-qclear>Bersihkan</button>'}</div>${ctx.slice(0, 100).map(item).join('')}${ctx.length > 100 ? `<p class="muted tiny">+${ctx.length - 100} lagu lagi</p>` : ''}` : ''}
    ${auto.length ? `<div class="qhead"><h3>Putar otomatis: lagu mirip</h3></div>${auto.map(item).join('')}` : ''}
    ${preview.length ? `<div class="qhead"><h3>Berikutnya: putar otomatis</h3></div><p class="muted tiny">Setelah lagu ini, Alun memutar lagu mirip dari pustakamu, misalnya ${preview.slice(0, 3).map(id => h((lib.tracks.get(id) || {}).title || '')).join(', ')}. Bisa dimatikan di Pengaturan.</p>` : ''}
    ${!up.length && !preview.length ? `<p class="muted tiny">${q.repeat === 'all' ? 'Antrean akan diulang dari awal.' : 'Tidak ada lagu berikutnya.'}</p>` : ''}
  </div>`;
  hydrate(st);
}

// Pindah halaman dari pemutar layar penuh: tutup dulu (history.back), baru ganti alamat.
function navTo(hash) {
  closeSheet();
  if (!$('#full').hidden && history.state && history.state.full) {
    let done = false;
    const go = () => { if (done) return; done = true; window.removeEventListener('popstate', go); location.hash = hash; };
    window.addEventListener('popstate', go);
    closeFull();
    setTimeout(go, 400);
  } else { closeFull(); location.hash = hash; }
}

function openFull() {
  const f = $('#full');
  if (!player.track) return;
  f.hidden = false;
  document.body.classList.add('full-open');
  requestAnimationFrame(() => f.classList.add('open'));
  renderStage();
  updatePlayerUI();
  if (!history.state || !history.state.full) history.pushState({ full: true }, '');
}
function closeFull(fromPop = false) {
  const f = $('#full');
  if (f.hidden) return;
  f.classList.remove('open');
  document.body.classList.remove('full-open');
  setTimeout(() => { f.hidden = true; }, 260);
  if (!fromPop && history.state && history.state.full) history.back();
}

function bindPlayer() {
  setIcon($('#full-close'), 'down', 'Tutup pemutar');
  setIcon($('#full-more'), 'more', 'Pilihan lagu');
  setIcon($('#c-prev'), 'prev', 'Sebelumnya');
  setIcon($('#c-next'), 'next', 'Berikutnya');
  $('#mini-open').onclick = () => openFull();
  $('#mini-play').onclick = () => P.togglePlay();
  $('#mini-next').onclick = () => P.next(false);
  $('#mini-fav').onclick = () => player.track && toggleFav(player.track.id);
  $('#full-close').onclick = () => closeFull();
  $('#full-more').onclick = () => player.track && trackMenu(player.track.id);
  $('#full-fav').onclick = () => player.track && toggleFav(player.track.id);
  $('#full-artist').onclick = () => { if (player.track) navTo('#artist/' + enc(L.artistKey(player.track.artist))); };
  $('#c-play').onclick = () => P.togglePlay();
  $('#c-prev').onclick = () => P.prev();
  $('#c-next').onclick = () => P.next(false);
  $('#c-shuffle').onclick = () => { P.setShuffle(!player.q.shuffle); toast(player.q.shuffle ? 'Acak aktif' : 'Acak mati', 1200); };
  $('#c-repeat').onclick = () => { P.cycleRepeat(); toast({ off: 'Ulang mati', all: 'Ulang semua', one: 'Ulang satu lagu' }[player.q.repeat], 1200); };
  $('#t-lyrics').onclick = () => { state.panel = state.panel === 'lyrics' ? 'art' : 'lyrics'; renderStage(); updatePlayerUI(); };
  $('#t-queue').onclick = () => { state.panel = state.panel === 'queue' ? 'art' : 'queue'; renderStage(); updatePlayerUI(); };
  $('#t-sleep').onclick = () => sleepSheet();
  const seek = $('#seek');
  seek.addEventListener('input', () => {
    seeking = true;
    const d = player.duration || 0;
    const v = seek.value / 1000 * d;
    $('#t-cur').textContent = fmtTime(v);
    $('#t-left').textContent = '-' + fmtTime(d - v);
    seek.style.setProperty('--p', seek.value / 10 + '%');
  });
  seek.addEventListener('change', () => { P.seek(seek.value / 1000 * (player.duration || 0)); seeking = false; });
  $('#full-stage').addEventListener('click', e => {
    const li = e.target.closest('[data-t]');
    if (li) { P.seek(+li.dataset.t); return; }
    if (e.target.closest('[data-lyr-edit]')) { lyricsEditor(player.track.id); return; }
    const mv = e.target.closest('[data-qmove]');
    if (mv) { const pos = +mv.dataset.qmove; P.moveItem(pos, pos + +mv.dataset.dir); return; }
    const rm = e.target.closest('[data-qrm]');
    if (rm) { P.removeAt(+rm.dataset.qrm); return; }
    if (e.target.closest('[data-qclear]')) { P.clearUpcoming(); return; }
    if (e.target.closest('[data-qclear-user]')) {
      const q = player.q;
      let k = q.index + 1;
      while (k < q.items.length && q.items[k].user) P.removeAt(k);
      return;
    }
    const row = e.target.closest('[data-qpos]');
    if (row) { P.jumpTo(+row.dataset.qpos); return; }
  });
  // geser ke bawah untuk menutup
  let y0 = null;
  const head = $('.full-head');
  const art = $('#full-stage');
  [head, art].forEach(el => {
    el.addEventListener('touchstart', e => { if (state.panel !== 'art' && el === art) return; y0 = e.touches[0].clientY; }, { passive: true });
    el.addEventListener('touchend', e => { if (y0 == null) return; const dy = e.changedTouches[0].clientY - y0; y0 = null; if (dy > 90) closeFull(); }, { passive: true });
  });
}

function sleepSheet() {
  const opts = [[5, '5 menit'], [15, '15 menit'], [30, '30 menit'], [45, '45 menit'], [60, '1 jam'], ['end', 'Akhir lagu ini']];
  const on = player.sleep.until || player.sleep.endOfTrack;
  openSheet(`<h3 class="sheet-title">Timer tidur</h3><p class="tiny muted">Musik berhenti sendiri${player.canVolume ? ' dengan pelan' : ''} setelah waktu yang dipilih.</p>
    <div class="menu">${opts.map(([v, l]) => `<button data-s="${v}">${icon('moon')}<span>${l}</span></button>`).join('')}
    ${on ? `<button data-s="0" class="danger">${icon('x')}<span>Matikan timer</span></button>` : ''}</div>`, body => {
    body.onclick = e => {
      const b = e.target.closest('[data-s]');
      if (!b) return;
      const v = b.dataset.s === 'end' ? 'end' : +b.dataset.s;
      P.setSleep(v);
      closeSheet();
      toast(v === 0 ? 'Timer tidur dimatikan' : v === 'end' ? 'Musik berhenti di akhir lagu ini' : `Musik berhenti dalam ${v} menit`);
    };
  });
}

// ================= gestur & papan ketik =================
function bindGestures() {
  const mini = $('#mini');
  let x0 = null, y0 = null;
  mini.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  mini.addEventListener('touchend', e => {
    if (x0 == null) return;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    x0 = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) { dx < 0 ? P.next(false) : P.prev(); }
  }, { passive: true });
  document.addEventListener('keydown', e => {
    if (e.target.closest('input, textarea, select') || e.metaKey || e.ctrlKey || e.altKey) return;
    if (!player.track) return;
    if (e.code === 'Space') { e.preventDefault(); P.togglePlay(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); e.shiftKey ? P.next(false) : P.seek(player.time + 5); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); e.shiftKey ? P.prev() : P.seek(player.time - 5); }
    else if (e.key.toLowerCase() === 'l') toggleFav(player.track.id);
  });
}

// ================= tema & pengaturan =================
const SCHEMES = {
  amber: { name: 'Amber', a: '#ffb547', b: '#ff7a59' },
  laut: { name: 'Laut', a: '#4cc9f0', b: '#4361ee' },
  hutan: { name: 'Hutan', a: '#7bd389', b: '#2a9d8f' },
  senja: { name: 'Senja', a: '#ff8fab', b: '#b5179e' },
  neon: { name: 'Neon', a: '#c6ff00', b: '#00e5ff' },
  ungu: { name: 'Ungu', a: '#b8a1ff', b: '#7048e8' },
  mono: { name: 'Mono', a: '#e9e6df', b: '#9b978f' },
};
const EXTENSIONS = [
  { key: 'trueShuffle', name: 'Acak murni', desc: 'Acak tanpa aturan tambahan: lagu artis sama boleh berurutan dan lagu yang baru diputar tidak ditaruh di belakang.' },
  { key: 'skipShort', name: 'Lewati lagu pendek', desc: 'Lagu di bawah 30 detik (intro, jeda, skit) dilewati saat memutar daftar, kecuali diketuk langsung.' },
  { key: 'resumeLong', name: 'Lanjutkan lagu panjang', desc: 'Lagu di atas 10 menit (mix, podcast, rekaman) diputar lagi dari posisi terakhir.' },
  { key: 'formatBadge', name: 'Label format di daftar', desc: 'Tampilkan format dan bitrate (misalnya MP3 320) untuk semua lagu, bukan hanya yang lossless.' },
  { key: 'coverBg', name: 'Warna latar dari sampul', desc: 'Pemutar memakai warna sampul lagu sebagai latar.' },
  { key: 'queueTime', name: 'Sisa waktu antrean', desc: 'Tampilkan jumlah lagu dan perkiraan sisa waktu di panel antrean.' },
];
// Warna kedua untuk aksen pilihan sendiri: geser rona sedikit.
function shiftHue(hex, deg) {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  let hh = 0, ss = 0;
  const l = (mx + mn) / 2;
  if (mx !== mn) {
    const dd = mx - mn;
    ss = l > 0.5 ? dd / (2 - mx - mn) : dd / (mx + mn);
    hh = mx === r ? (g - b) / dd + (g < b ? 6 : 0) : mx === g ? (b - r) / dd + 2 : (r - g) / dd + 4;
    hh *= 60;
  }
  return `hsl(${Math.round((hh + deg + 360) % 360)} ${Math.round(ss * 100)}% ${Math.round(Math.max(25, l * 100 - 8))}%)`;
}
function applyExtensions() {
  const x = state.settings.ext;
  player.trueShuffle = !!x.trueShuffle;
  player.skipShort = !!x.skipShort;
  player.resumeLong = !!x.resumeLong;
  updatePlayerUI(true);
}
function applyTheme() {
  const st = state.settings;
  const root = document.documentElement;
  const sc = st.scheme === 'custom' ? { a: st.customAccent, b: shiftHue(st.customAccent, -28) } : (SCHEMES[st.scheme] || SCHEMES.amber);
  root.style.setProperty('--accent-base', sc.a);
  root.style.setProperty('--accent2-base', sc.b);
  root.dataset.font = st.fontScale || 'normal';
  root.dataset.shape = st.coverShape || 'round';
  root.dataset.compact = st.compact ? '1' : '0';
  let tag = document.getElementById('user-css-style');
  if (!tag) { tag = document.createElement('style'); tag.id = 'user-css-style'; document.head.appendChild(tag); }
  tag.textContent = st.userCss || '';
  const t = st.theme;
  const dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  $('meta[name="theme-color"]').setAttribute('content', dark ? '#101116' : '#f6f3ed');
}
function saveSettings() { db.kvSet('settings', state.settings); }

// ================= mulai =================
async function init() {
  renderNav();
  const s = await db.kvGet('settings');
  if (s) {
    const def = state.settings;
    Object.assign(state.settings, s, { shelves: { ...def.shelves, ...(s.shelves || {}) }, ext: { ...def.ext, ...(s.ext || {}) } });
  }
  applyTheme();
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);
  await L.load();
  await L.loadPins();
  state.samplesAdded = !!(await db.kvGet('samplesAdded')) || L.realTracks().some(t => t.album === 'Lagu Contoh Alun');
  P.initPlayer();
  player.autoplay = state.settings.autoplay !== false;
  player.trueShuffle = !!state.settings.ext.trueShuffle;
  player.skipShort = !!state.settings.ext.skipShort;
  player.resumeLong = !!state.settings.ext.resumeLong;
  player.suggest = (seed, ex) => L.similar(seed, ex, 20);
  P.setCrossfade(state.settings.crossfade);
  player.recordHistory = state.settings.history !== false;
  await P.restoreState();
  bindPlayer();
  P.onPlayer(kind => { if (kind === 'time') updateTime(); else updatePlayerUI(); });
  L.onChange(() => { /* data berubah: tampilan diperbarui oleh pemanggil */ });
  window.addEventListener('hashchange', () => { closeSheet(); state.editPlaylist = false; state.select = null; state.plFilter = ''; state.plSort = 'custom'; render(); });
  window.addEventListener('popstate', () => { if (!$('#full').hidden && !(history.state && history.state.full)) closeFull(true); });
  window.addEventListener('online', () => rerender());
  window.addEventListener('offline', () => rerender());
  $('#sheet-bg').onclick = () => closeSheet();
  document.addEventListener('pointerdown', () => P.unlock(), { once: true, capture: true });
  bindGestures();
  setInterval(() => { if (player.sleep.until) updatePlayerUI(); }, 30000);
  await render();
  updatePlayerUI(true);
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });
}
window.__alun = { state, player, lib, render };
init();
