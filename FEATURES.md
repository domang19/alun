# Daftar fitur Alun

Rincian lengkap ada di folder replica/ (recon, features.csv, fixes, parity).

Disusun dengan cara kerja "replica" (petakan fitur dan alur, bukan kode, nama, atau tampilan aplikasi lain). Semua kode, nama, ikon, dan desain ditulis sendiri.

| Fitur yang umum di aplikasi musik | Alun | Catatan |
|---|---|---|
| Pustaka: lagu, album, artis, genre | Ada | Dibaca dari info di file (ID3, MP4, FLAC) |
| Playlist (buat, ubah nama, urutkan, hapus, duplikat) | Ada | |
| Lagu yang disukai | Ada | |
| Pencarian | Ada | Termasuk mencari di isi lirik, tanpa peka aksen |
| Antrean, putar berikutnya, tambah ke antrean | Ada | Bisa diurutkan dan dihapus per lagu |
| Acak dan ulang (semua / satu) | Ada | Acak memisahkan lagu artis yang sama |
| Pemutar layar penuh dan mini | Ada | Warna latar dari sampul |
| Kontrol layar kunci | Ada | Media Session API |
| Crossfade | Ada, bukan di iPhone | Safari iOS tidak mengizinkan web app mengatur volume |
| Lirik tersinkron | Ada | File .lrc, lirik bawaan file, atau tempel sendiri |
| Timer tidur | Ada | Menit atau akhir lagu |
| Riwayat dan rekap mendengar | Ada | Lagu, artis, album, genre, jam, hari beruntun |
| Mix otomatis | Ada | Dari artis dan genre yang sering diputar |
| Mode tanpa internet | Ada | Lagu di IndexedDB, aplikasi di service worker |
| Tema gelap dan terang | Ada | |
| Katalog musik online | Katalog berlisensi Creative Commons (Openverse) | Bukan katalog berbayar |
| Lossless (FLAC, ALAC, WAV, AIFF) | Ada | Diputar apa adanya, label Lossless / Hi-Res Lossless, info bit dan sample rate |
| Putar otomatis, radio lagu/artis | Ada | Dari pustaka sendiri |
| Sembunyikan lagu, pilih banyak, sematkan, kecepatan putar | Ada | |
| Tema warna, aksen sendiri, CSS sendiri, ukuran huruf, bentuk sampul, daftar ringkas, rak Beranda | Ada | Ide dari Spicetify, kode ditulis sendiri |
| Ekstensi: acak murni, lewati lagu pendek, lanjutkan lagu panjang, label format, latar dari sampul, sisa waktu antrean | Ada | Bisa dinyalakan/dimatikan di Pengaturan |
| Ekualiser | Belum | Web Audio memutus pemutaran latar di iPhone |
| Sinkron antar perangkat, akun | Tidak ada | Disengaja: semua data di HP; ada cadangan JSON |

Keluhan umum pengguna aplikasi musik yang dijawab: tidak ada iklan, tidak ada batas lewati lagu, acak tidak memutar artis yang sama berturut-turut, lagu milik sendiri bisa diputar tanpa internet.
