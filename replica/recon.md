# Recon: aplikasi musik (cara kerja replica-recon)

Dibuat 23 Des 2026 dengan mengikuti langkah skill replica-recon (github.com/Jakeschincariol/replica-skill, MIT) sebagai panduan. Tidak ada skrip dari repo itu yang dipasang atau dijalankan. Yang dipetakan hanya fitur dan alur dari sumber publik; tidak ada kode, aset, nama, atau tampilan yang disalin.

## Lingkup
Pemutar musik pribadi di web (PWA) untuk iPhone, Android, dan komputer. Bagian yang ditiru: pustaka, playlist, pemutaran, antrean, lirik, rekap. Bagian di luar lingkup: katalog berlisensi, akun, sosial.

## Sumber
1. Panduan Pengguna iPhone, topik aplikasi Musik (support.apple.com, dibaca 23 Des 2026).
2. Bantuan Spotify, "Local files" (support.spotify.com, dibaca 23 Des 2026).
3. BGR, "3 Of The Most Common Customer Complaints About Spotify".
4. Trustpilot, ulasan Spotify halaman 9 (24 ulasan).

## Alur inti
Impor/temukan lagu -> putar dari daftar -> atur antrean -> simpan ke playlist/suka -> dengar lagi lewat Beranda, mix, radio, putar otomatis -> lihat rekap.

## Layar
Beranda, Cari (pustaka + katalog bebas), Pustaka (playlist, lagu, album, artis, genre), halaman album/artis/playlist, pemutar mini, pemutar layar penuh (sampul, lirik, antrean), Rekap, Pengaturan, lembar menu lagu.

## Model data
Track (info file, kualitas, lirik, suka, sembunyi, hitungan putar), Playlist (urutan lagu, sampul), History (lagu, waktu, detik, dihitung/tidak), Pin, Settings, status pemutar.

## Di luar lingkup (skip)
Katalog Spotify/Apple Music (konten berlisensi), Spatial Audio, podcast/buku audio/video/radio siaran, sosial dan playlist kolaborasi, sinkron akun.

## Bagian tersulit
Pemutaran latar dan layar kunci di Safari iPhone, crossfade (volume dikunci iOS), dan penyimpanan file besar di IndexedDB.
