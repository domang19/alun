// Ringkasan kebiasaan mendengar dari riwayat putar.
export const MIN_PLAY_SECS = 30;

// Sebuah putaran dihitung kalau didengar >= 30 detik atau >= setengah lagu.
export function countsAsPlay(secs, duration) {
  if (!secs) return false;
  if (secs >= MIN_PLAY_SECS) return true;
  return !!duration && secs >= duration / 2;
}

function dayKey(ts) {
  const d = new Date(ts);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

export function periodStart(period, now = Date.now()) {
  const d = new Date(now);
  if (period === '7d') return now - 7 * 864e5;
  if (period === '30d') return now - 30 * 864e5;
  if (period === 'year') return new Date(d.getFullYear(), 0, 1).getTime();
  return 0;
}

export function summarize(history, tracksById, period = '30d', now = Date.now()) {
  const from = periodStart(period, now);
  const h = history.filter(e => e.at >= from && e.at <= now);
  const totalSecs = h.reduce((s, e) => s + (e.secs || 0), 0);
  const plays = h.filter(e => e.play);
  const byTrack = new Map(), byArtist = new Map(), byAlbum = new Map(), byGenre = new Map();
  const hours = new Array(24).fill(0);
  const days = new Map();
  for (const e of h) {
    hours[new Date(e.at).getHours()] += e.secs || 0;
    const k = dayKey(e.at);
    days.set(k, (days.get(k) || 0) + (e.secs || 0));
    const t = tracksById.get(e.trackId);
    const add = (m, key, label) => {
      if (!key) return;
      const r = m.get(key) || { key, label, plays: 0, secs: 0, trackId: e.trackId };
      r.secs += e.secs || 0;
      if (e.play) r.plays++;
      m.set(key, r);
    };
    add(byTrack, e.trackId, t ? t.title : (e.title || '(lagu terhapus)'));
    const artist = t ? t.artist : e.artist;
    add(byArtist, artist || 'Artis tidak dikenal', artist || 'Artis tidak dikenal');
    if (t) {
      if (t.album) add(byAlbum, (t.albumArtist || t.artist || '') + '\u0001' + t.album, t.album);
      if (t.genre) add(byGenre, t.genre, t.genre);
    }
  }
  const top = m => [...m.values()].sort((a, b) => b.plays - a.plays || b.secs - a.secs).slice(0, 10);
  // 7 hari terakhir per hari (menit)
  const last7 = [];
  for (let i = 6; i >= 0; i--) {
    const ts = now - i * 864e5;
    last7.push({ key: dayKey(ts), label: new Date(ts).toLocaleDateString('id-ID', { weekday: 'short' }), secs: days.get(dayKey(ts)) || 0 });
  }
  const peakHour = hours.some(x => x) ? hours.indexOf(Math.max(...hours)) : null;
  return {
    totalSecs, plays: plays.length, uniqueTracks: byTrack.size, daysActive: days.size,
    topTracks: top(byTrack), topArtists: top(byArtist), topAlbums: top(byAlbum), topGenres: top(byGenre),
    hours, peakHour, last7, streak: streak(history, now),
  };
}

// Hari berturut-turut (sampai hari ini atau kemarin) yang ada putaran.
export function streak(history, now = Date.now()) {
  const set = new Set(history.filter(e => e.play).map(e => dayKey(e.at)));
  let n = 0;
  let ts = now;
  if (!set.has(dayKey(ts))) ts -= 864e5;
  while (set.has(dayKey(ts))) { n++; ts -= 864e5; }
  return n;
}

export function fmtDuration(secs) {
  secs = Math.round(secs || 0);
  const h = Math.floor(secs / 3600), m = Math.floor((secs % 3600) / 60);
  if (h) return `${h} jam ${m} mnt`;
  if (m) return `${m} mnt`;
  return `${secs} dtk`;
}
