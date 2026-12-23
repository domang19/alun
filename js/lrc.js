// Lirik: baca file .lrc (bertanda waktu) atau teks biasa.
const TIME = /\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g;

export function parseLyrics(text) {
  const src = String(text || '').replace(/\r\n?/g, '\n');
  let offset = 0;
  const lines = [];
  const plain = [];
  const meta = {};
  for (const raw of src.split('\n')) {
    const mm = raw.match(/^\s*\[(ar|ti|al|by|offset|length|re|ve|au):(.*)\]\s*$/i);
    if (mm) {
      const k = mm[1].toLowerCase();
      if (k === 'offset') offset = parseInt(mm[2], 10) || 0;
      else meta[k] = mm[2].trim();
      continue;
    }
    const times = [];
    let m, last = 0;
    TIME.lastIndex = 0;
    while ((m = TIME.exec(raw))) {
      if (m.index !== last) break;
      times.push(parseInt(m[1], 10) * 60 + parseFloat(m[2].replace(':', '.')));
      last = TIME.lastIndex;
    }
    const txt = raw.slice(last).replace(/<\d{1,2}:\d{2}(?:\.\d+)?>/g, '').trim();
    if (times.length) times.forEach(t => lines.push({ t, text: txt }));
    else if (raw.trim()) plain.push(raw.trim());
  }
  if (lines.length) {
    lines.forEach(l => { l.t = Math.max(0, l.t + offset / 1000); });
    lines.sort((a, b) => a.t - b.t);
    return { synced: true, lines, meta };
  }
  return { synced: false, lines: plain.map(text => ({ t: null, text })), meta };
}

// Baris yang sedang dinyanyikan pada waktu t (detik). -1 kalau belum mulai.
export function activeLine(parsed, t) {
  if (!parsed || !parsed.synced) return -1;
  const L = parsed.lines;
  let lo = 0, hi = L.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (L[mid].t <= t + 0.05) { ans = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return ans;
}
