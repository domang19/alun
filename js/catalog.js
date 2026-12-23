// Katalog musik berlisensi Creative Commons lewat Openverse (api.openverse.org),
// layanan resmi milik WordPress.org yang mengumpulkan karya berlisensi terbuka (antara lain dari Jamendo dan Freesound).
const API = 'https://api.openverse.org/v1/audio/';

export const LICENSE_NAMES = {
  by: 'CC BY', 'by-sa': 'CC BY-SA', 'by-nd': 'CC BY-ND', 'by-nc': 'CC BY-NC', 'by-nc-sa': 'CC BY-NC-SA', 'by-nc-nd': 'CC BY-NC-ND',
  cc0: 'CC0 (domain publik)', pdm: 'Domain publik', sampling: 'Sampling+', 'sampling+': 'Sampling+', 'nc-sampling+': 'NC Sampling+',
};

export function licenseLabel(r) {
  const base = LICENSE_NAMES[(r.license || '').toLowerCase()] || (r.license || '').toUpperCase();
  return r.license_version && !/cc0|domain/i.test(base) ? `${base} ${r.license_version}` : base;
}

export function buildUrl(q, page = 1, size = 20) {
  const p = new URLSearchParams({ q, page: String(page), page_size: String(size), category: 'music', filter_dead: 'true', mature: 'false' });
  return API + '?' + p.toString();
}

export function mapResult(r) {
  return {
    id: 'ov_' + r.id,
    title: (r.title || 'Tanpa judul').trim(),
    artist: (r.creator || '').trim(),
    album: (r.audio_set && r.audio_set.title) || '',
    albumArtist: '',
    genre: Array.isArray(r.genres) && r.genres[0] ? String(r.genres[0]) : '',
    duration: r.duration ? r.duration / 1000 : null,
    source: 'catalog',
    remote: {
      url: r.url,
      thumb: r.thumbnail || (r.audio_set && r.audio_set.thumbnail) || '',
      landing: r.foreign_landing_url || '',
      creatorUrl: r.creator_url || '',
      license: licenseLabel(r),
      licenseUrl: r.license_url || '',
      provider: r.source || r.provider || '',
      attribution: r.attribution || '',
      filetype: r.filetype || '',
    },
  };
}

export async function search(q, page = 1, fetchFn = fetch) {
  const res = await fetchFn(buildUrl(q, page), { headers: { Accept: 'application/json' } });
  if (res.status === 429) throw new Error('Terlalu banyak pencarian. Coba lagi beberapa menit lagi.');
  if (!res.ok) throw new Error('Katalog sedang tidak bisa dibuka (kode ' + res.status + ').');
  const data = await res.json();
  return {
    total: data.result_count || 0,
    pages: data.page_count || 1,
    page,
    items: (data.results || []).filter(r => r.url).map(mapResult),
  };
}

export const MOODS = [
  { q: 'lofi', label: 'Lo-fi santai' }, { q: 'piano', label: 'Piano' }, { q: 'acoustic guitar', label: 'Akustik' },
  { q: 'jazz', label: 'Jazz' }, { q: 'electronic', label: 'Elektronik' }, { q: 'rock', label: 'Rock' },
  { q: 'ambient', label: 'Ambient' }, { q: 'classical', label: 'Klasik' }, { q: 'gamelan', label: 'Gamelan' },
  { q: 'hip hop instrumental', label: 'Hip hop' }, { q: 'chill', label: 'Chill' }, { q: 'workout', label: 'Olahraga' },
];
