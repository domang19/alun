// Membaca info lagu (judul, artis, album, sampul, lirik) dari file MP3 (ID3), M4A/AAC (MP4) dan FLAC.
// Ditulis sendiri tanpa pustaka luar.

function latin1(bytes, s = 0, e = bytes.length) {
  let out = '';
  for (let i = s; i < e; i++) out += String.fromCharCode(bytes[i]);
  return out;
}
function utf8(bytes, s = 0, e = bytes.length) {
  try { return new TextDecoder('utf-8').decode(bytes.subarray(s, e)); } catch { return latin1(bytes, s, e); }
}
function utf16(bytes, s, e, be) {
  if (e - s >= 2) {
    if (bytes[s] === 0xff && bytes[s + 1] === 0xfe) { be = false; s += 2; }
    else if (bytes[s] === 0xfe && bytes[s + 1] === 0xff) { be = true; s += 2; }
  }
  let out = '';
  for (let i = s; i + 1 < e; i += 2) {
    const c = be ? (bytes[i] << 8) | bytes[i + 1] : bytes[i] | (bytes[i + 1] << 8);
    out += String.fromCharCode(c);
  }
  return out;
}
function decodeText(enc, bytes, s, e) {
  let str;
  if (enc === 0) str = latin1(bytes, s, e);
  else if (enc === 1) str = utf16(bytes, s, e, false);
  else if (enc === 2) str = utf16(bytes, s, e, true);
  else str = utf8(bytes, s, e);
  return str.replace(/\u0000+$/g, '').replace(/\u0000/g, ' / ').trim();
}
// Mencari akhir string ber-terminator null sesuai encoding.
function findNull(enc, bytes, s, e) {
  if (enc === 1 || enc === 2) {
    for (let i = s; i + 1 < e; i += 2) if (bytes[i] === 0 && bytes[i + 1] === 0) return i;
    return e;
  }
  for (let i = s; i < e; i++) if (bytes[i] === 0) return i;
  return e;
}
const nullLen = enc => (enc === 1 || enc === 2 ? 2 : 1);

function synchsafe(b, o) { return (b[o] << 21) | (b[o + 1] << 14) | (b[o + 2] << 7) | b[o + 3]; }
function be32(b, o) { return ((b[o] << 24) >>> 0) + (b[o + 1] << 16) + (b[o + 2] << 8) + b[o + 3]; }
function le32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }
function unsync(bytes) {
  const out = [];
  for (let i = 0; i < bytes.length; i++) {
    out.push(bytes[i]);
    if (bytes[i] === 0xff && bytes[i + 1] === 0x00) i++;
  }
  return Uint8Array.from(out);
}

function parseNum(s) {
  const m = String(s || '').match(/\d+/);
  return m ? parseInt(m[0], 10) : null;
}

const ID3_GENRES = ['Blues', 'Classic Rock', 'Country', 'Dance', 'Disco', 'Funk', 'Grunge', 'Hip-Hop', 'Jazz', 'Metal', 'New Age', 'Oldies', 'Other', 'Pop', 'R&B', 'Rap', 'Reggae', 'Rock', 'Techno', 'Industrial', 'Alternative', 'Ska', 'Death Metal', 'Pranks', 'Soundtrack', 'Euro-Techno', 'Ambient', 'Trip-Hop', 'Vocal', 'Jazz+Funk', 'Fusion', 'Trance', 'Classical', 'Instrumental', 'Acid', 'House', 'Game', 'Sound Clip', 'Gospel', 'Noise', 'Alt. Rock', 'Bass', 'Soul', 'Punk', 'Space', 'Meditative', 'Instrumental Pop', 'Instrumental Rock', 'Ethnic', 'Gothic', 'Darkwave', 'Techno-Industrial', 'Electronic', 'Pop-Folk', 'Eurodance', 'Dream', 'Southern Rock', 'Comedy', 'Cult', 'Gangsta', 'Top 40', 'Christian Rap', 'Pop/Funk', 'Jungle', 'Native American', 'Cabaret', 'New Wave', 'Psychedelic', 'Rave', 'Showtunes', 'Trailer', 'Lo-Fi', 'Tribal', 'Acid Punk', 'Acid Jazz', 'Polka', 'Retro', 'Musical', 'Rock & Roll', 'Hard Rock'];
function cleanGenre(g) {
  if (!g) return '';
  const m = String(g).match(/^\((\d+)\)(.*)$/) || String(g).match(/^(\d+)$/);
  if (m) return (m[2] && m[2].trim()) || ID3_GENRES[+m[1]] || '';
  return String(g).trim();
}

export function parseID3v2(bytes) {
  if (bytes.length < 10 || latin1(bytes, 0, 3) !== 'ID3') return null;
  const ver = bytes[3];
  const flags = bytes[5];
  const size = synchsafe(bytes, 6);
  let body = bytes.subarray(10, Math.min(bytes.length, 10 + size));
  if ((flags & 0x80) && ver < 4) body = unsync(body);
  let p = 0;
  if (flags & 0x40) { // header tambahan
    const ext = ver === 4 ? synchsafe(body, 0) : be32(body, 0) + 4;
    p = ext;
  }
  const tags = {};
  const idLen = ver === 2 ? 3 : 4;
  const hdrLen = ver === 2 ? 6 : 10;
  while (p + hdrLen <= body.length) {
    const id = latin1(body, p, p + idLen);
    if (!/^[A-Z0-9]{3,4}$/.test(id)) break;
    let fsize;
    if (ver === 2) fsize = (body[p + 3] << 16) | (body[p + 4] << 8) | body[p + 5];
    else if (ver === 4) fsize = synchsafe(body, p + 4);
    else fsize = be32(body, p + 4);
    const fflags = ver === 2 ? 0 : body[p + 9];
    const s = p + hdrLen;
    const e = Math.min(body.length, s + fsize);
    if (fsize <= 0) break;
    let f = body.subarray(s, e);
    if (ver === 4 && (fflags & 0x02)) f = unsync(f);
    if (ver === 4 && (fflags & 0x01)) f = f.subarray(4); // panjang data
    handleFrame(id, f, tags, ver);
    p = e;
  }
  return tags;
}

const TEXT_MAP = { TIT2: 'title', TT2: 'title', TPE1: 'artist', TP1: 'artist', TALB: 'album', TAL: 'album', TPE2: 'albumArtist', TP2: 'albumArtist', TRCK: 'track', TRK: 'track', TPOS: 'disc', TPA: 'disc', TYER: 'year', TYE: 'year', TDRC: 'year', TCON: 'genre', TCO: 'genre' };

function handleFrame(id, f, tags, ver) {
  if (!f.length) return;
  if (TEXT_MAP[id]) {
    const v = decodeText(f[0], f, 1, f.length);
    if (v && !tags[TEXT_MAP[id]]) tags[TEXT_MAP[id]] = v;
    return;
  }
  if (id === 'APIC' || id === 'PIC') {
    const enc = f[0];
    let p = 1, mime;
    if (id === 'PIC') { const fmt = latin1(f, 1, 4).toLowerCase(); mime = fmt === 'png' ? 'image/png' : 'image/jpeg'; p = 4; }
    else { const z = findNull(0, f, 1, f.length); mime = latin1(f, 1, z) || 'image/jpeg'; p = z + 1; }
    const picType = f[p]; p++;
    const dz = findNull(enc, f, p, f.length); p = dz + nullLen(enc);
    if (!mime.includes('/')) mime = 'image/' + (mime.toLowerCase() === 'png' ? 'png' : 'jpeg');
    const data = f.slice(p);
    if (data.length > 100 && (!tags.picture || picType === 3)) tags.picture = { mime, data };
    return;
  }
  if (id === 'TXXX' || id === 'TXX') {
    const enc = f[0];
    const z = findNull(enc, f, 1, f.length);
    const desc = decodeText(enc, f, 1, z).toLowerCase();
    const val = decodeText(enc, f, z + nullLen(enc), f.length);
    if (/^(lyrics|unsyncedlyrics|uslt|unsynced lyrics)$/.test(desc) && val && !tags.lyrics) tags.lyrics = val;
    if (desc === 'syncedlyrics' && val && !tags.syncedLyrics) tags.syncedLyrics = val;
    return;
  }
  if (id === 'USLT' || id === 'ULT') {
    const enc = f[0];
    let p = 4; // encoding + bahasa (3)
    const dz = findNull(enc, f, p, f.length); p = dz + nullLen(enc);
    const txt = decodeText(enc, f, p, f.length);
    if (txt && !tags.lyrics) tags.lyrics = txt;
    return;
  }
  if (id === 'SYLT' && !tags.syncedLyrics) {
    // Lirik tersinkron bawaan ID3 -> ubah ke format LRC
    const enc = f[0], fmt = f[4];
    if (fmt !== 2) return; // hanya milidetik
    let p = 6;
    const dz = findNull(enc, f, p, f.length); p = dz + nullLen(enc);
    const lines = [];
    while (p < f.length) {
      const z = findNull(enc, f, p, f.length);
      const text = decodeText(enc, f, p, z);
      p = z + nullLen(enc);
      if (p + 4 > f.length) break;
      const ms = be32(f, p); p += 4;
      lines.push(`[${fmtLrcTime(ms / 1000)}]${text.replace(/^\n/, '')}`);
    }
    if (lines.length) tags.syncedLyrics = lines.join('\n');
  }
}

function fmtLrcTime(t) {
  const m = Math.floor(t / 60), s = t - m * 60;
  return String(m).padStart(2, '0') + ':' + s.toFixed(2).padStart(5, '0');
}

export function parseID3v1(bytes) {
  if (bytes.length < 128) return null;
  const o = bytes.length - 128;
  if (latin1(bytes, o, o + 3) !== 'TAG') return null;
  const t = (s, n) => latin1(bytes, o + s, o + s + n).replace(/\u0000.*$/, '').trim();
  const tags = { title: t(3, 30), artist: t(33, 30), album: t(63, 30), year: t(93, 4) };
  if (bytes[o + 125] === 0 && bytes[o + 126]) tags.track = String(bytes[o + 126]);
  const g = bytes[o + 127];
  if (g < ID3_GENRES.length) tags.genre = ID3_GENRES[g];
  return tags;
}

// ---- MP4 / M4A ----
function atoms(bytes, s, e, cb) {
  let p = s;
  while (p + 8 <= e) {
    let size = be32(bytes, p);
    const type = latin1(bytes, p + 4, p + 8);
    let hdr = 8;
    if (size === 1) { size = be32(bytes, p + 12) + be32(bytes, p + 8) * 4294967296; hdr = 16; }
    else if (size === 0) size = e - p;
    if (size < hdr) break;
    const end = Math.min(e, p + size);
    if (cb(type, p + hdr, end) === false) return;
    p = p + size;
  }
}

export function parseMP4(bytes) {
  if (bytes.length < 12 || latin1(bytes, 4, 8) !== 'ftyp') return null;
  const tags = {};
  let found = false;
  const walk = (s, e, path) => {
    atoms(bytes, s, e, (type, cs, ce) => {
      if (type === 'moov' || type === 'udta' || type === 'trak' || type === 'mdia' || type === 'minf' || type === 'stbl') walk(cs, ce, path + '/' + type);
      else if (type === 'stsd' && !tags.quality) {
        // entri sampel audio pertama: kodek, saluran, bit, sample rate
        const es = cs + 8;
        if (es + 36 <= ce) {
          const fmt = latin1(bytes, es + 4, es + 8);
          const b = es + 8; // awal isi entri
          const channels = (bytes[b + 16] << 8) | bytes[b + 17];
          const bits = (bytes[b + 18] << 8) | bytes[b + 19];
          let rate = ((bytes[b + 24] << 8) | bytes[b + 25]);
          if (fmt === 'alac') {
            // "magic cookie" ALAC berisi bit depth dan sample rate yang sebenarnya
            const ck = es + 36;
            atoms(bytes, ck, Math.min(ce, es + be32(bytes, es)), (t2, s2) => {
              if (t2 === 'alac') { const q = s2 + 4; tags.quality = { codec: 'ALAC', lossless: true, bits: bytes[q + 5], channels: bytes[q + 9], rate: be32(bytes, q + 20) || rate }; }
            });
            if (!tags.quality) tags.quality = { codec: 'ALAC', lossless: true, bits, channels, rate };
          } else if (fmt === 'mp4a') tags.quality = { codec: 'AAC', lossless: false, channels, rate };
          else if (fmt === 'fLaC') tags.quality = { codec: 'FLAC', lossless: true, bits, channels, rate };
          else if (fmt === 'ac-3' || fmt === 'ec-3') tags.quality = { codec: fmt === 'ec-3' ? 'Dolby Digital Plus' : 'Dolby Digital', lossless: false, channels, rate };
        }
      }
      else if (type === 'meta') walk(cs + 4, ce, path + '/meta');
      else if (type === 'ilst') { found = true; readIlst(cs, ce); }
      else if (type === 'mvhd' && !tags.duration) {
        const v = bytes[cs];
        if (v === 0) { const ts = be32(bytes, cs + 12), d = be32(bytes, cs + 16); if (ts) tags.duration = d / ts; }
        else { const ts = be32(bytes, cs + 20), d = be32(bytes, cs + 28) + be32(bytes, cs + 24) * 4294967296; if (ts) tags.duration = d / ts; }
      }
    });
  };
  const readIlst = (s, e) => {
    atoms(bytes, s, e, (type, cs, ce) => {
      atoms(bytes, cs, ce, (dt, ds, de) => {
        if (dt !== 'data') return;
        const kind = be32(bytes, ds) & 0xffffff;
        const ps = ds + 8;
        const str = () => utf8(bytes, ps, de).trim();
        switch (type) {
          case '\u00a9nam': tags.title = str(); break;
          case '\u00a9ART': tags.artist = str(); break;
          case 'aART': tags.albumArtist = str(); break;
          case '\u00a9alb': tags.album = str(); break;
          case '\u00a9day': tags.year = str(); break;
          case '\u00a9gen': tags.genre = str(); break;
          case 'gnre': { const n = (bytes[ps] << 8) | bytes[ps + 1]; if (n) tags.genre = ID3_GENRES[n - 1] || ''; break; }
          case '\u00a9lyr': tags.lyrics = str(); break;
          case 'trkn': tags.track = String((bytes[ps + 2] << 8) | bytes[ps + 3]); break;
          case 'disk': tags.disc = String((bytes[ps + 2] << 8) | bytes[ps + 3]); break;
          case 'covr':
            if (!tags.picture) tags.picture = { mime: kind === 14 ? 'image/png' : 'image/jpeg', data: bytes.slice(ps, de) };
            break;
        }
      });
    });
  };
  walk(0, bytes.length, '');
  return found || tags.duration || tags.quality ? tags : null;
}

// ---- FLAC ----
export function parseFLAC(bytes) {
  let p = 0;
  if (latin1(bytes, 0, 3) === 'ID3') p = 10 + synchsafe(bytes, 6);
  if (latin1(bytes, p, p + 4) !== 'fLaC') return null;
  p += 4;
  const tags = {};
  let last = false;
  while (!last && p + 4 <= bytes.length) {
    last = !!(bytes[p] & 0x80);
    const type = bytes[p] & 0x7f;
    const len = (bytes[p + 1] << 16) | (bytes[p + 2] << 8) | bytes[p + 3];
    const s = p + 4, e = Math.min(bytes.length, s + len);
    if (type === 0 && len >= 18) {
      const sr = (bytes[s + 10] << 12) | (bytes[s + 11] << 4) | (bytes[s + 12] >> 4);
      const total = (bytes[s + 13] & 0x0f) * 4294967296 + be32(bytes, s + 14);
      if (sr) tags.duration = total / sr;
      tags.quality = { codec: 'FLAC', lossless: true, rate: sr, channels: ((bytes[s + 12] >> 1) & 7) + 1, bits: (((bytes[s + 12] & 1) << 4) | (bytes[s + 13] >> 4)) + 1 };
    } else if (type === 4) {
      let q = s;
      const vl = le32(bytes, q); q += 4 + vl;
      const n = le32(bytes, q); q += 4;
      for (let i = 0; i < n && q + 4 <= e; i++) {
        const l = le32(bytes, q); q += 4;
        const kv = utf8(bytes, q, q + l); q += l;
        const eq = kv.indexOf('=');
        if (eq < 0) continue;
        const k = kv.slice(0, eq).toUpperCase(), v = kv.slice(eq + 1).trim();
        const map = { TITLE: 'title', ARTIST: 'artist', ALBUM: 'album', ALBUMARTIST: 'albumArtist', DATE: 'year', GENRE: 'genre', TRACKNUMBER: 'track', DISCNUMBER: 'disc', LYRICS: 'lyrics', UNSYNCEDLYRICS: 'lyrics' };
        if (map[k] && !tags[map[k]]) tags[map[k]] = v;
      }
    } else if (type === 6 && !tags.picture) {
      let q = s + 4;
      const ml = be32(bytes, q); q += 4;
      const mime = latin1(bytes, q, q + ml); q += ml;
      const dl = be32(bytes, q); q += 4 + dl + 16;
      const len2 = be32(bytes, q); q += 4;
      tags.picture = { mime: mime || 'image/jpeg', data: bytes.slice(q, q + len2) };
    }
    p = e;
  }
  return tags;
}

// ---- WAV ----
function le16(b, o) { return b[o] | (b[o + 1] << 8); }
export function parseWAV(bytes) {
  if (latin1(bytes, 0, 4) !== 'RIFF' || latin1(bytes, 8, 12) !== 'WAVE') return null;
  const tags = {};
  let p = 12, byteRate = 0, dataSize = 0;
  while (p + 8 <= bytes.length) {
    const id = latin1(bytes, p, p + 4), size = le32(bytes, p + 4), s = p + 8, e = Math.min(bytes.length, s + size);
    if (id === 'fmt ') {
      let fmtTag = le16(bytes, s);
      const channels = le16(bytes, s + 2), rate = le32(bytes, s + 4), bits = le16(bytes, s + 14);
      byteRate = le32(bytes, s + 8);
      if (fmtTag === 0xfffe && size >= 40) fmtTag = le16(bytes, s + 24);
      tags.quality = { codec: fmtTag === 3 ? 'WAV (PCM float)' : 'WAV (PCM)', lossless: fmtTag === 1 || fmtTag === 3, bits, channels, rate };
    } else if (id === 'data') { dataSize = size; }
    else if (id === 'LIST' && latin1(bytes, s, s + 4) === 'INFO') {
      let q = s + 4;
      const map = { INAM: 'title', IART: 'artist', IPRD: 'album', IGNR: 'genre', ICRD: 'year', ITRK: 'track' };
      while (q + 8 <= e) {
        const k = latin1(bytes, q, q + 4), l = le32(bytes, q + 4);
        if (map[k]) tags[map[k]] = utf8(bytes, q + 8, q + 8 + l).replace(/\u0000+$/, '').trim();
        q += 8 + l + (l & 1);
      }
    } else if (id === 'id3 ' || id === 'ID3 ') {
      const t = parseID3v2(bytes.subarray(s, e));
      if (t) Object.keys(t).forEach(k => { if (!tags[k]) tags[k] = t[k]; });
    }
    p = s + size + (size & 1);
  }
  if (byteRate && dataSize) tags.duration = dataSize / byteRate;
  return tags;
}

// ---- AIFF ----
function ext80(b, o) {
  const exp = ((b[o] & 0x7f) << 8) | b[o + 1];
  const hi = be32(b, o + 2), lo = be32(b, o + 6);
  if (!exp && !hi && !lo) return 0;
  return (hi * 4294967296 + lo) * Math.pow(2, exp - 16383 - 63);
}
export function parseAIFF(bytes) {
  if (latin1(bytes, 0, 4) !== 'FORM' || !/^AIF[FC]$/.test(latin1(bytes, 8, 12))) return null;
  const tags = {};
  let p = 12;
  while (p + 8 <= bytes.length) {
    const id = latin1(bytes, p, p + 4), size = be32(bytes, p + 4), s = p + 8, e = Math.min(bytes.length, s + size);
    if (id === 'COMM') {
      const channels = (bytes[s] << 8) | bytes[s + 1], frames = be32(bytes, s + 2), bits = (bytes[s + 6] << 8) | bytes[s + 7], rate = Math.round(ext80(bytes, s + 8));
      const comp = latin1(bytes, 8, 12) === 'AIFC' && size >= 22 ? latin1(bytes, s + 18, s + 22) : 'NONE';
      tags.quality = { codec: 'AIFF', lossless: comp === 'NONE' || comp === 'sowt' || comp === 'twos' || comp === 'fl32', bits, channels, rate };
      if (rate) tags.duration = frames / rate;
    } else if (id === 'NAME') tags.title = latin1(bytes, s, e).trim();
    else if (id === 'AUTH') tags.artist = latin1(bytes, s, e).trim();
    else if (id === 'ID3 ' || id === 'id3 ') {
      const t = parseID3v2(bytes.subarray(s, e));
      if (t) Object.keys(t).forEach(k => { if (!tags[k]) tags[k] = t[k]; });
    }
    p = s + size + (size & 1);
  }
  return tags;
}

// Tebak judul/artis dari nama file, misal "01 - Artis - Judul.mp3".
export function fromFilename(name) {
  let base = String(name || '').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/_/g, ' ').trim();
  base = base.replace(/^\d{1,3}[\s.\-)]+(?=\S)/, '').trim();
  const parts = base.split(/\s+[-–—]\s+/);
  if (parts.length >= 2) return { artist: parts[0].trim(), title: parts.slice(1).join(' - ').trim() };
  return { title: base };
}

// Pintu utama: bytes (Uint8Array) dari awal file, plus nama file.
export function readTags(bytes, filename = '') {
  let t = null;
  try { t = parseMP4(bytes); } catch (e) { t = null; }
  if (!t) try { t = parseFLAC(bytes); } catch (e) { t = null; }
  if (!t) try { t = parseWAV(bytes); } catch (e) { t = null; }
  if (!t) try { t = parseAIFF(bytes); } catch (e) { t = null; }
  if (!t) try { t = parseID3v2(bytes); } catch (e) { t = null; }
  const v1 = (() => { try { return parseID3v1(bytes); } catch { return null; } })();
  t = Object.assign({}, v1 || {}, t || {});
  const fn = fromFilename(filename);
  const out = {
    title: (t.title || fn.title || 'Tanpa judul').trim(),
    artist: (t.artist || fn.artist || '').trim(),
    albumArtist: (t.albumArtist || '').trim(),
    album: (t.album || '').trim(),
    year: parseNum(t.year),
    trackNo: parseNum(t.track),
    discNo: parseNum(t.disc),
    genre: cleanGenre(t.genre),
    lyrics: t.syncedLyrics || t.lyrics || '',
    picture: t.picture || null,
    duration: t.duration || null,
    quality: t.quality || (/\.mp3$/i.test(filename) || latin1(bytes, 0, 3) === 'ID3' || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0) ? { codec: 'MP3', lossless: false } : null),
  };
  return out;
}
