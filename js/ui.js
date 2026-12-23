// Bantuan tampilan: ikon, format, toast, lembar bawah, dialog isian.
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export function h(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function fmtTime(sec) {
  if (!isFinite(sec) || sec < 0) sec = 0;
  sec = Math.floor(sec);
  const hh = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return (hh ? hh + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0');
}

export function fmtTotal(sec) {
  sec = Math.round(sec || 0);
  const hh = Math.floor(sec / 3600), m = Math.round((sec % 3600) / 60);
  return hh ? `${hh} jam ${m} mnt` : `${m} mnt`;
}

const P = {
  home: '<path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="m15.5 15.5 5 5" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
  library: '<path d="M4 3h3v18H4zM9.5 3h3v18h-3zM15 4.2l2.9-.8 4 17.4-2.9.7z"/>',
  stats: '<path d="M3 20h18v2H3zM5 11h3v7H5zM10.5 5h3v13h-3zM16 14h3v4h-3z"/>',
  play: '<path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5z"/>',
  pause: '<rect x="5.5" y="4" width="4.5" height="16" rx="1.2"/><rect x="14" y="4" width="4.5" height="16" rx="1.2"/>',
  next: '<path d="M4 5.2v13.6a.9.9 0 0 0 1.4.75L15 12.75a.9.9 0 0 0 0-1.5L5.4 4.45A.9.9 0 0 0 4 5.2zM17 4h3v16h-3z"/>',
  prev: '<path d="M20 5.2v13.6a.9.9 0 0 1-1.4.75L9 12.75a.9.9 0 0 1 0-1.5l9.6-6.8a.9.9 0 0 1 1.4.75zM4 4h3v16H4z"/>',
  shuffle: '<path d="M3 7h3.5c2 0 3.2.9 4.3 2.5l2.4 3.6c1.1 1.6 2.3 2.4 4.3 2.4H19M3 17h3.5c2 0 3.2-.9 4.3-2.5M13.2 9.5c1.1-1.6 2.3-2.5 4.3-2.5H19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M18 3.5 21.5 7 18 10.5zM18 13.5l3.5 3.5-3.5 3.5z"/>',
  repeat: '<path d="M4 12V9a3 3 0 0 1 3-3h12M20 12v3a3 3 0 0 1-3 3H5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M17 2.5 21 6l-4 3.5zM7 14.5 3 18l4 3.5z"/>',
  heart: '<path d="M12 20.5s-7.5-4.6-9.3-9.1C1.4 8 3.3 4.5 6.8 4.5c2.1 0 3.6 1.2 5.2 3 1.6-1.8 3.1-3 5.2-3 3.5 0 5.4 3.5 4.1 6.9-1.8 4.5-9.3 9.1-9.3 9.1z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
  heartFill: '<path d="M12 20.5s-7.5-4.6-9.3-9.1C1.4 8 3.3 4.5 6.8 4.5c2.1 0 3.6 1.2 5.2 3 1.6-1.8 3.1-3 5.2-3 3.5 0 5.4 3.5 4.1 6.9-1.8 4.5-9.3 9.1-9.3 9.1z"/>',
  more: '<circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/>',
  plus: '<path d="M11 4h2v16h-2z"/><path d="M4 11h16v2H4z"/>',
  back: '<path d="M15.5 4 7.5 12l8 8" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
  down: '<path d="M5 9l7 7 7-7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
  queue: '<path d="M3 5h13v2H3zM3 10h13v2H3zM3 15h8v2H3z"/><path d="M14 14v6l5-3z"/>',
  lyrics: '<path d="M4 4h16v12H9l-5 4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M8 8h8M8 11.5h5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  moon: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/>',
  gear: '<path d="M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M19.4 13.5a7.6 7.6 0 0 0 0-3l2-1.6-2-3.4-2.4 1a7.5 7.5 0 0 0-2.6-1.5L14 2.5h-4l-.4 2.5A7.5 7.5 0 0 0 7 6.5l-2.4-1-2 3.4 2 1.6a7.6 7.6 0 0 0 0 3l-2 1.6 2 3.4 2.4-1a7.5 7.5 0 0 0 2.6 1.5l.4 2.5h4l.4-2.5a7.5 7.5 0 0 0 2.6-1.5l2.4 1 2-3.4z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
  download: '<path d="M11 3h2v10.2l3.6-3.6 1.4 1.4-6 6-6-6 1.4-1.4 3.6 3.6zM4 19h16v2H4z"/>',
  check: '<path d="m4.5 12.5 5 5 10-11" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>',
  x: '<path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
  up: '<path d="M6 15l6-6 6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
  trash: '<path d="M4 6h16M9 6V4h6v2M6.5 6l1 14h9l1-14" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
  note: '<path d="M9 18.5a3 3 0 1 1-2-2.83V5l12-2.5v12a3 3 0 1 1-2-2.83V6.9L9 8.5z"/>',
  cloud: '<path d="M7 19a5 5 0 0 1-.6-9.96A6.5 6.5 0 0 1 19 9.5a4.75 4.75 0 0 1-.5 9.5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
  album: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="2.5"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0z"/>',
  list: '<path d="M4 6h16v2H4zM4 11h16v2H4zM4 16h10v2H4z"/>',
  sparkle: '<path d="M12 2l1.8 6.2L20 10l-6.2 1.8L12 18l-1.8-6.2L4 10l6.2-1.8zM19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z"/>',
  wifiOff: '<path d="M2 8.5a15 15 0 0 1 20 0M5.5 12a10 10 0 0 1 13 0M9 15.5a5 5 0 0 1 6 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="19" r="1.6"/><path d="M3 3l18 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  pin: '<path d="M14.5 3 21 9.5l-2.2.6-3.6 3.6.4 4.4-1.4 1.4-4.2-4.2L5 20.3 3.7 19l5-5-4.2-4.2 1.4-1.4 4.4.4 3.6-3.6z"/>',
  radio: '<circle cx="12" cy="12" r="2.4"/><path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4M4.9 4.9a10 10 0 0 0 0 14.2M19.1 4.9a10 10 0 0 1 0 14.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  eyeOff: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="3"/><path d="M4 20 20 4" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  info: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M11 10.5h2V17h-2z"/><circle cx="12" cy="7.6" r="1.3"/>',
  select: '<rect x="3.5" y="3.5" width="17" height="17" rx="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="m7.5 12.5 3 3 6-7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
  speed: '<path d="M12 4a9 9 0 0 0-9 9h2.2a6.8 6.8 0 0 1 13.6 0H21a9 9 0 0 0-9-9z"/><path d="M11 13.5 16.5 8l1 1L12 14.5z"/>',
  share: '<path d="M12 3v12M7.5 7.5 12 3l4.5 4.5M5 12v8h14v-8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
};
export function icon(name, cls = '') {
  return `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">${P[name] || ''}</svg>`;
}

// Warna sampul pengganti berdasarkan teks (untuk lagu tanpa sampul)
export function hueOf(s) {
  let x = 0;
  for (const c of String(s || '')) x = (x * 31 + c.charCodeAt(0)) >>> 0;
  return x % 360;
}

let toastTimer = 0;
export function toast(msg, ms = 2600) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.classList.remove('show'); setTimeout(() => { t.hidden = true; }, 250); }, ms);
}

// ---- lembar bawah ----
let sheetClose = null;
let closeTimer = 0;
export function openSheet(html, onMount, opts = {}) {
  const s = $('#sheet');
  clearTimeout(closeTimer);
  $('#sheet-body').innerHTML = html;
  s.hidden = false;
  s.classList.toggle('tall', !!opts.tall);
  requestAnimationFrame(() => s.classList.add('open'));
  sheetClose = opts.onClose || null;
  if (onMount) onMount($('#sheet-body'));
}
export function closeSheet() {
  const s = $('#sheet');
  if (s.hidden) return;
  s.classList.remove('open');
  const cb = sheetClose; sheetClose = null;
  clearTimeout(closeTimer);
  closeTimer = setTimeout(() => { s.hidden = true; $('#sheet-body').innerHTML = ''; }, 220);
  if (cb) cb();
}
export function sheetOpen() { return !$('#sheet').hidden; }

export function promptSheet({ title, value = '', placeholder = '', ok = 'Simpan', multiline = false }) {
  return new Promise(resolve => {
    let done = false;
    const finish = v => { if (done) return; done = true; resolve(v); closeSheet(); };
    openSheet(`<h3 class="sheet-title">${h(title)}</h3>
      <form class="form" id="pf">
        ${multiline ? `<textarea id="pv" rows="8" placeholder="${h(placeholder)}">${h(value)}</textarea>` : `<input id="pv" value="${h(value)}" placeholder="${h(placeholder)}" autocomplete="off">`}
        <div class="row-btns"><button type="button" class="btn ghost" id="pc">Batal</button><button class="btn primary">${h(ok)}</button></div>
      </form>`, body => {
      const inp = $('#pv', body);
      setTimeout(() => { inp.focus(); if (!multiline) inp.select(); }, 60);
      $('#pf', body).onsubmit = e => { e.preventDefault(); finish(inp.value); };
      $('#pc', body).onclick = () => finish(null);
    }, { onClose: () => { if (!done) { done = true; resolve(null); } } });
  });
}

export function confirmSheet({ title, text = '', ok = 'Hapus', danger = true }) {
  return new Promise(resolve => {
    let done = false;
    const finish = v => { if (done) return; done = true; resolve(v); closeSheet(); };
    openSheet(`<h3 class="sheet-title">${h(title)}</h3>${text ? `<p class="muted">${h(text)}</p>` : ''}
      <div class="row-btns"><button class="btn ghost" id="cc">Batal</button><button class="btn ${danger ? 'danger' : 'primary'}" id="co">${h(ok)}</button></div>`, body => {
      $('#cc', body).onclick = () => finish(false);
      $('#co', body).onclick = () => finish(true);
    }, { onClose: () => { if (!done) { done = true; resolve(false); } } });
  });
}

export function pickFile(id) {
  return new Promise(resolve => {
    const inp = $('#' + id);
    inp.value = '';
    inp.onchange = () => resolve(inp.files && inp.files.length ? inp.files : null);
    inp.click();
  });
}

export function downloadBlob(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}
