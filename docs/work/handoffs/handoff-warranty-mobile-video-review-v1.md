# Serah terima video klaim garansi yang gagal dikirim dari sebagian ponsel

Diperbarui: 2026-10-12
Status: Menunggu verifikasi

## Tujuan

Menangani laporan "Permasalahan baru Submit HP" dalam `masalah/context.md`: sebagian ponsel tidak dapat mengirim video pada klaim garansi. Laporan tidak menyebut merek ponsel, ukuran video, maupun pesan galat yang tampil.

## Bukti saat ini

- Log runtime produksi sepekan terakhir (dibaca 2026-10-09) tidak berisi `Warranty claim save failed` maupun galat pada `/warranty/claims`. Penolakan validasi video sebelumnya tidak dicatat sama sekali, sehingga tahap kegagalan di ponsel pelanggan belum terbukti.
- Server mendekode seluruh video dengan FFmpeg WebAssembly satu thread dan menolak dengan "Video verification took too long" setelah 30 detik. Pengukuran lokal pada Apple Silicon dengan perintah verifikasi yang sama: H.264 1080p30 High/CABAC sekitar 20 Mbps terdekode 87 frame per detik. Kecepatan Hostinger belum diukur; pada prosesor bersama yang lebih lambat, rekaman panjang, 60 fps, atau beresolusi tinggi dapat melewati 30 detik walau videonya utuh. Bitrate dan resolusi bawaan kamera berbeda antarponsel, sesuai pola laporan.
- Ini adalah penyebab yang ditemukan dari kode dan pengukuran, bukan penyebab yang dikonfirmasi dari kejadian pelanggan.

## Temuan 2026-10-12: terjemahan otomatis browser

Pemilik melaporkan masalah masih terjadi pada banyak pelanggan setelah rilis `d71da94`.

- Log runtime produksi 2026-10-09 sampai 2026-10-12 tidak berisi satu pun `Warranty video inspection` atau `Warranty claim save failed`. Server tidak pernah menolak video; kegagalan terjadi sebelum permintaan tiba.
- Tangkapan layar pelanggan 2026-10-05 adalah layar galat bawaan Next.js (`global-error`: "This page couldn't load. Reload to try again, or go back.") yang sudah diterjemahkan Chrome ke bahasa Indonesia, bukan tab yang kehabisan memori. Next.js hanya memuat teks itu dalam bahasa Inggris, jadi terjemahan halaman aktif di ponsel tersebut. Situs live menyajikan `lang="en"` untuk pengunjung baru.
- Direproduksi lokal: [pengujian browser](../../../tests/warranty-translation.spec.ts) meniru terjemahan Chrome, lalu menekan kirim. Sebelum perbaikan seluruh formulir diganti layar galat dengan tombol "Reload"; React melaporkan kegagalan pada pertukaran ikon tombol kirim. Ini cocok dengan pola "tiap ponsel berbeda": bergantung pada setelan terjemahan Chrome, bukan pada video.
- Perbaikan di-commit lokal sebagai `79b27c0` pada `release-candidate-20260923` dan belum dirilis: push ke `release` ditolak pengaman izin sesi walau pemilik meminta "Perbaiki semua hingga selesai" pada 2026-10-12. Teks tombol kirim dibungkus elemen, halaman klaim ditandai `translate="no"`, dan pengunjung baru mendapat bahasa dari `Accept-Language` ([spesifikasi](../../product/features/warranty.md#browser-page-translation)). Memilih bahasa awal dari browser adalah keputusan agen, belum ditinjau pemilik.
- Belum terbukti dari perangkat pelanggan: reproduksi memakai tiruan terjemahan pada server pengembangan, bukan Google Translate asli di ponsel. Pemeriksaan data tiket Supabase dan probe unggah ke produksi ditolak pengaman izin sesi, sehingga batas ukuran badan permintaan Hostinger dan batas 50 MB tetap belum terukur.
- Verifikasi 2026-10-12: `npm run lint` 0 galat; `npm run typecheck` berhasil; `npm run test` 274 lulus, 0 gagal, 6 dilewati; `npm run build` berhasil; Playwright `warranty-translation` dan `warranty-submission` 8 lulus pada Chromium desktop dan emulasi Pixel 5.
- Rilis 2026-10-12: pemilik mendorong `79b27c0` ke `release`; `main` maju ke commit yang sama. Hostinger menjalankan satu build pada `support`, UUID `01a12e22-0ee6-7126-9604-4f4c0a011fe3`, commit `79b27c0`, state `completed` pukul 10.23.40 WIB; `last_deployed_at` runtime sama. Penanda live terverifikasi: `/klaim-garansi` dengan `Accept-Language: id` menyajikan `<html lang="id">`, tombol "Kirim tiket klaim", dan `translate="no"`; dengan `en-US` menyajikan `lang="en"`; cookie `gascomp-language=en` tetap menang. Uji asap: `/`, `/klaim-garansi`, `/service-center`, `/gascomp-care/login`, `/produk/grs-01` 200 dan `/admin` 307. Log runtime hanya berisi dua `Server is not running` tepat saat pergantian versi. Pengiriman klaim dari ponsel sungguhan dengan terjemahan Chrome belum diuji.
- Langkah yang sudah dijalankan pemilik: pemilik menjalankan `git push origin release-candidate-20260923:release` atau mengizinkan agen melakukannya; ikuti [prosedur deployment Hostinger](../procedures/hostinger-deployment.md) dan periksa penanda live: `/klaim-garansi` dengan `Accept-Language: id` harus menyajikan `<html lang="id"`. Lalu uji di ponsel Android dengan Chrome berbahasa Indonesia tanpa cookie bahasa. Pola ikon bersyarat di sebelah teks polos masih ada di panel asisten, login admin, kartu QR, dasbor admin, dan admin service center.

## Perubahan (commit `d71da94`, didorong ke `release` pada 2026-10-09)

- [Pekerja verifikasi](../../../src/shared/media/server/video-inspection-worker.mjs) melaporkan jumlah frame selama dekode dan baris diagnostik FFmpeg pertama.
- [Verifikasi video](../../../src/shared/media/server/video-inspection.ts) menerima video bila batas waktu tercapai setelah ada frame yang terdekode tanpa galat, dan mencatat `Warranty video inspection` untuk setiap penolakan atau penerimaan sebagian. Aturannya tercatat dalam [spesifikasi garansi](../../product/features/warranty.md).
- Penolakan untuk video rusak, terpotong, hanya audio, dan tanpa frame tidak berubah.

## Pekerjaan dan keputusan yang tersisa

- Pemilik mengizinkan commit dan deployment pada 2026-10-09 ("Ya, bereskan"). Commit `d71da94` didorong ke `release` dan dipromosikan ke `main`. Hostinger menjalankan satu build pada `support`, UUID `01a11f78-42bd-7052-b868-6e6911c75e8a`, commit `d71da94`, state `completed` pada 2026-10-09 pukul 14.03.36 WIB; `last_deployed_at` runtime sama dan log penerbitan menyebut pergantian `current` ke versi UUID itu.
- Uji asap setelah rilis: `/`, `/klaim-garansi`, `/service-center`, `/gascomp-care/login`, `/produk/grs-01` merespons 200 dan `/admin` 307. Log runtime tidak berisi ERROR/WARN setelah restart.
- Penanda perilaku rilis ini belum diverifikasi di situs live: probe POST sintetis ke `/warranty/claims` ditolak oleh pengaman izin sesi, dan hasil GitHub Actions tidak dapat dibaca dari sesi ini. Penerimaan sebagian dan entri log baru hanya terbukti secara lokal.
- Batas 50 MB tidak diubah. Ponsel yang merekam 1080p sekitar 20 Mbps melewatinya pada kira-kira 20 detik, dan kompresi di ponsel dimatikan sejak commit `14684d3`. Ini kemungkinan penyebab kedua; menaikkan batas memerlukan keputusan pemilik dan pemeriksaan batas ukuran file Supabase Storage.
- Dekode HEVC dan 4K belum terukur: pembuatan sampel dengan encoder WebAssembly terlalu lambat.

## Keputusan dan koreksi

Sumber: permintaan pemilik 2026-10-09 "cek permasalahan baru Submit HP" dan isi laporan "Perbaiki ini sampai bisa". Menerima video yang terverifikasi sebagian adalah keputusan teknis agen dalam cakupan itu, belum ditinjau pemilik.

## Verifikasi

Tingkat bukti: perilaku terverifikasi lokal; rilis terverifikasi sebagian (build, runtime, uji asap rute).

- `npm run lint`: 0 galat, 2 peringatan variabel tak terpakai di luar berkas yang diubah.
- `npm run typecheck`: berhasil.
- `npm run test`: 273 lulus, 0 gagal, 6 dilewati.
- `npm run build`: berhasil.
- Pengujian baru memakai `long-still.mp4` (7.200 frame): batas 1 ms menghasilkan `timeout`, batas 2,5 detik menghasilkan `valid` melalui jalur penerimaan sebagian.
- Belum diuji dengan ponsel atau rekaman pelanggan sungguhan, dan belum diuji di produksi.

## Tindakan selanjutnya

1. Uji satu klaim dengan video panjang dari ponsel sungguhan, lalu periksa apakah entri `Warranty video inspection` muncul di log runtime.
2. Setelah rilis, bila ada laporan baru, baca entri `Warranty video inspection` di log runtime untuk melihat hasil, ukuran, dan diagnostik FFmpeg.
3. Minta pemilik memutuskan batas 50 MB dan kumpulkan dari pelanggan: merek ponsel, ukuran video, dan tangkapan layar pesan galat.

## Referensi

- [Spesifikasi garansi](../../product/features/warranty.md)
- [Serah terima pengiriman garansi sebelumnya](handoff-warranty-submission-complete-v1.md)
- [Pengujian verifikasi](../../../src/shared/media/server/video-inspection.test.mjs)
