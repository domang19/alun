// Logika antrean: urutan konteks, "putar berikutnya", "tambah ke antrean", acak, ulang.
// Murni data, tanpa DOM, supaya mudah diuji.

export function shuffleArr(arr, rnd = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Acak, lalu usahakan lagu dari artis yang sama tidak berurutan.
// isRecent: lagu yang baru diputar ditaruh di belakang supaya tidak terasa "itu-itu saja".
export function smartShuffle(tids, artistOf = () => '', rnd = Math.random, isRecent = null) {
  let a = shuffleArr(tids, rnd);
  if (isRecent) a = [...a.filter(t => !isRecent(t)), ...a.filter(t => isRecent(t))];
  for (let i = 1; i < a.length; i++) {
    if (artistOf(a[i]) && artistOf(a[i]) === artistOf(a[i - 1])) {
      for (let j = i + 1; j < a.length; j++) {
        if (artistOf(a[j]) !== artistOf(a[i - 1])) { [a[i], a[j]] = [a[j], a[i]]; break; }
      }
    }
  }
  return a;
}

export function createQueue() {
  return { ctx: null, base: [], items: [], index: -1, shuffle: false, repeat: 'off' };
}

export function start(q, tids, startIdx = 0, ctx = null, opts = {}) {
  const artistOf = opts.artistOf || (() => '');
  q.ctx = ctx;
  q.base = tids.slice();
  if (q.shuffle) {
    const first = startIdx >= 0 && startIdx < tids.length ? tids[startIdx] : null;
    const rest = tids.filter((_, i) => i !== startIdx);
    const order = first != null && !opts.randomStart ? [first, ...smartShuffle(rest, artistOf, opts.rnd, opts.isRecent)] : smartShuffle(tids, artistOf, opts.rnd, opts.isRecent);
    q.items = order.map(tid => ({ tid, user: false }));
    q.index = q.items.length ? 0 : -1;
  } else {
    q.items = tids.map(tid => ({ tid, user: false }));
    q.index = q.items.length ? Math.max(0, Math.min(startIdx, tids.length - 1)) : -1;
  }
  return current(q);
}

export function current(q) {
  return q.index >= 0 && q.index < q.items.length ? q.items[q.index].tid : null;
}

export function upcoming(q) {
  return q.items.slice(q.index + 1).map((it, k) => ({ ...it, pos: q.index + 1 + k }));
}

export function hasNext(q) {
  return q.index + 1 < q.items.length || (q.repeat === 'all' && q.items.length > 0);
}

// auto = lagu habis sendiri (bukan tombol). Mengembalikan tid berikutnya atau null.
export function next(q, auto = false, opts = {}) {
  if (!q.items.length) return null;
  if (auto && q.repeat === 'one') return current(q);
  if (q.index + 1 < q.items.length) { q.index++; return current(q); }
  if (q.repeat === 'all') {
    const ctxItems = q.base.slice();
    const order = q.shuffle ? smartShuffle(ctxItems, opts.artistOf || (() => ''), opts.rnd, opts.isRecent) : ctxItems;
    q.items = order.map(tid => ({ tid, user: false }));
    q.index = 0;
    return current(q);
  }
  return null;
}

export function prev(q) {
  if (!q.items.length) return null;
  if (q.index > 0) q.index--;
  else if (q.repeat === 'all') q.index = q.items.length - 1;
  return current(q);
}

export function playNext(q, tids) {
  const add = tids.map(tid => ({ tid, user: true }));
  if (q.index < 0) { q.items = add; q.index = 0; if (!q.base.length) q.base = tids.slice(); return; }
  q.items.splice(q.index + 1, 0, ...add);
}

export function addToQueue(q, tids) {
  const add = tids.map(tid => ({ tid, user: true }));
  if (q.index < 0) { q.items = add; q.index = 0; if (!q.base.length) q.base = tids.slice(); return; }
  let j = q.index + 1;
  while (j < q.items.length && q.items[j].user) j++;
  q.items.splice(j, 0, ...add);
}

export function setShuffle(q, on, opts = {}) {
  q.shuffle = !!on;
  if (q.index < 0) return;
  const head = q.items.slice(0, q.index + 1);
  const after = q.items.slice(q.index + 1);
  const user = [];
  let k = 0;
  while (k < after.length && after[k].user) user.push(after[k++]);
  const cur = current(q);
  let rest;
  if (q.shuffle) {
    rest = smartShuffle(after.slice(k).filter(x => !x.auto).map(x => x.tid), opts.artistOf || (() => ''), opts.rnd, opts.isRecent).map(tid => ({ tid, user: false }));
  } else {
    const played = new Set(head.map(x => x.tid));
    const pos = q.base.indexOf(cur);
    const remaining = pos >= 0 ? q.base.slice(pos + 1) : q.base.filter(t => !played.has(t));
    rest = remaining.map(tid => ({ tid, user: false }));
  }
  q.items = [...head, ...user, ...rest];
}

// Putar otomatis: tambahkan lagu mirip di akhir antrean (ditandai auto).
export function appendAuto(q, tids) {
  q.items.push(...tids.map(tid => ({ tid, user: false, auto: true })));
}

export function cycleRepeat(q) {
  q.repeat = q.repeat === 'off' ? 'all' : q.repeat === 'all' ? 'one' : 'off';
  return q.repeat;
}

export function jumpTo(q, pos) {
  if (pos < 0 || pos >= q.items.length) return null;
  q.index = pos;
  return current(q);
}

export function removeAt(q, pos) {
  if (pos <= q.index || pos >= q.items.length) return false;
  q.items.splice(pos, 1);
  return true;
}

export function move(q, from, to) {
  if (from <= q.index || to <= q.index || from >= q.items.length || to >= q.items.length) return false;
  const [it] = q.items.splice(from, 1);
  q.items.splice(to, 0, it);
  return true;
}

export function clearUpcoming(q) {
  q.items = q.items.slice(0, q.index + 1);
}

// Hapus lagu yang sudah dihapus dari pustaka. Kalau lagu yang sedang diputar ikut terhapus,
// posisi pindah ke lagu sesudahnya.
export function purge(q, tid) {
  q.base = q.base.filter(t => t !== tid);
  const out = [];
  let ni = -1;
  q.items.forEach((x, i) => {
    if (i === q.index) ni = out.length;
    if (x.tid !== tid) out.push(x);
  });
  q.items = out;
  q.index = out.length ? Math.max(0, Math.min(ni, out.length - 1)) : -1;
}
