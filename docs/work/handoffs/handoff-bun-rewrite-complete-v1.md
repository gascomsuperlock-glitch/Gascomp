# Serah terima penulisan ulang ke Bun 1.5

[Indeks serah terima](../README.md) · [Spesifikasi situs utama](../../product/features/main-site.md) · [Konteks folder](../../../main-site/CONTEXT.md) · [Acuan perilaku Rust](handoff-rust-rewrite-active-v2.md)

Diperbarui: 2026-12-29
Status: Selesai dan di-commit di `feat/main-site-javascript-migration`; sudah di-push ke GitHub; belum ada deployment

## Tujuan

Permintaan pemilik 28 Desember 2026, kutipan persis: "oke kita jangan gunakan rust deh kalau gitu. re write code menggunakan Bun 1.5 hapus aja code rust yang gak terpakai, maupun javascript yang gak terpakai". Ini menggantikan keputusan Rust 18 November 2026.

## Bukti saat ini

- [`main-site/`](../../../main-site/CONTEXT.md) berisi pembangkit halaman, pipeline rilis, dan pemeriksa dalam TypeScript untuk Bun 1.5. Semua skrip npm `main-site:*` memanggilnya; `main-site:verify` dan `main-site:test` baru.
- `rust/` tidak ada lagi di repo. Isinya dicocokkan dengan arsip sebelum dihapus; yang berbeda hanya `Cargo.lock`, yang berubah ketika crate support dihapus. Folder itu dipindahkan ke Trash macOS, tetapi Trash sudah kosong saat diperiksa sesudahnya, jadi arsip di bawah adalah satu-satunya salinan.
- Kode tak terpakai yang dihapus: 18 crate `sp-*` beserta aset dan fixture-nya, serta sepuluh berkas `scripts/scratch/db.cjs`, `src/shared/components/ui/button.tsx`, `src/shared/components/ui/handwriting-text.tsx`, `src/shared/lib/youtube.ts`, `public/fonts/handwriting.ttf`, dan lima SVG bawaan Next.js di `public/`. Sepuluh berkas itu masih ada di riwayat Git.
- Dipertahankan: `src/features/catalog/model/branded-qr.ts`, karena [catatan QR](handoff-branded-qr-complete-v2.md) sengaja menyimpannya untuk QR beranda.

Arsip dan acuan privat, diabaikan Git:

- `.data/archive/rust-20261228.tar.gz`: seluruh `rust/` tanpa `target`, 983 berkas, termasuk crate support.
- `.data/archive/rust-bin-20261228/`: biner `gs-site`, `gs-check`, dan `gs-pipeline`.
- `.data/main-site/reference-rust/`: keluaran acuan `real`, `fixture`, dan varian konfigurasinya; masukan `fixture-data`; dan 16.108 jawaban server lama (`responses-*.json`).

## Keputusan dan koreksi

Tafsiran agen yang sudah disampaikan kepada pemilik dan belum dibantah:

- Yang ditulis ulang hanya alat situs utama `gascompsuperlock.com`. Aplikasi support di `src/` tetap Next.js, sesuai [arah Odoo](../../product/integrations/odoo.md) yang disetujui pada hari yang sama.
- Keluaran harus identik per bita dengan versi Rust, supaya persetujuan konten dan pemeriksaan sebelumnya tetap berlaku.

Perbedaan yang disengaja dari versi Rust, semuanya lebih ketat:

- `release` memvalidasi rilis dan ukurannya sebelum menulis, serta memeriksa ulang review dan persetujuan tepat sebelum `release.json` terbit.
- Pemuatan rilis menolak UTF-8 yang tidak sah, karakter kontrol pada path, dan struktur yang terlalu dalam. `verify` menolak berkas yang bukan berkas biasa.
- `triage` memeriksa semua kecocokan nomor telepon, bukan hanya yang pertama. Pada data nyata akibatnya satu tanda baru, `contact-or-person-data` pada `post-4993`, yang ternyata harga dan bukan nomor telepon. Aturannya sengaja tidak dilonggarkan: tanda itu hanya meminta peninjauan.

## Verifikasi

Lokal, macOS, 28 Desember 2026, pohon kerja tanpa commit di atas `e491fe2`. Semua baris kecuali yang ditandai diulang sesudah `rust/` dihapus.

| Pemeriksaan | Hasil |
| --- | --- |
| Keluaran dibanding acuan Rust (`main-site:verify`) | 873/873 dan 70/70, masing-masing pada dua konfigurasi |
| Jawaban server pratinjau dibanding server lama (sebelum `rust/` dihapus) | 16.108 sama, 0 berbeda |
| `main-site:parity` / `main-site:hardening` | 394/394 dan 25/25 |
| `main-site:test:browser` | 120 lulus, 8 dilewati |
| `main-site:test` | 297 lulus, 0 gagal |
| `npm run lint`, `npm run typecheck` | Lulus |
| `npm run test` | 379 tes, 371 lulus, 0 gagal, 8 dilewati |
| `npm run build` | Lulus pada percobaan kedua |

- Percobaan pertama `npm run build` mengompilasi semua halaman lalu dihentikan pemeriksaan keamanan Next.js 16.4.2. Penghentian itu hanya berlaku saat dijalankan agen AI (`node_modules/next/dist/lib/upgrade/nudge.js`). Keputusan upgrade ada di [catatan Odoo](handoff-odoo-migration-active-v1.md).
- Dua tinjauan independen (Claude dan Codex) mencari pengaman yang hilang. Empat penghalang dari Codex dan tiga temuan dari Claude sudah diperbaiki, dengan tes regresi.
- Belum diverifikasi: `main-site:export` terhadap WordPress yang sebenarnya, serta pengunduhan dan pengodean ulang gambar dari jaringan. Keduanya baru diuji dengan jawaban tiruan.

## Pekerjaan dan keputusan yang tersisa

- Rilis menunggu perintah pemilik. Atas perintah pemilik "bereskan selisih branch dengan origin/main, lalu commit" (28 Desember 2026), `origin/main` digabungkan lewat commit `78cc974`, lalu pekerjaan lokal di-commit per topik.
- Migrasi lead situs utama diganti nomornya dari `202610230001` menjadi `202612280001_main_site_leads.sql` atas perintah pemilik (28 Desember 2026), karena skrip rilis menolak nomor yang lebih awal daripada migrasi yang sudah diterapkan. Isi SQL tidak berubah dan migrasi ini belum pernah diterapkan. Bila ada migrasi lain yang dirilis lebih dulu dengan nomor lebih baru, nomor ini harus diganti lagi. Sejak 28 Desember 2026 support memakai MySQL (`5bb7321`), sehingga migrasi Supabase ini mungkin tidak terpakai: formulir lead perlu penyimpanan MySQL sebelum dinyalakan. Sampai saat itu API lead dan kotak masuknya tertutup pada mode `mysql`.
- Formulir lead tahap 2 belum dipindahkan dan tetap di Next.js.

## Penggabungan `main` 29 Desember 2026

Atas perintah pemilik "oke gabungkan main terbaru, lalu commit", `origin/main` sampai `70593b1` digabungkan. Bentrok di `next.config.ts`, `package.json`, dan `product-help-page.tsx` diselesaikan dengan mempertahankan kedua sisi. Diuji di salinan kerja terpisah:

- Lint, typecheck, dan build lulus. `npm run test`: 446 tes, 438 lulus, 0 gagal, 8 dilewati; kedelapannya lulus ketika `WARRANTY_PGLITE_MODULE` dan `CARE_PGLITE_MODULE` menunjuk PGlite. Tes alat situs utama: 0 gagal.
- `npx playwright test`: 16 lulus dan 6 gagal, karena daftar produk kosong tanpa Supabase; kegagalan yang sama sudah dicatat pada `main`. Keenamnya lulus ketika `NEXT_PUBLIC_SUPABASE_URL` diarahkan ke port lokal yang mati dengan kunci palsu, sehingga katalog bawaan dipakai. Setelah penggabungan, `playwright.config.ts` dibetulkan: tes memakai `tests/refusing-database.mjs`, server lokal di port 3101 yang langsung menolak setiap permintaan Supabase, sehingga aplikasi memakai katalog bawaan dan tidak pernah menyentuh proyek asli dari `.env.local`. Port mati tidak dipakai karena klien Supabase mengulang koneksi selama sekitar 7 detik per halaman dan membuat tes navigasi gagal. Hasil dengan `CI=1`: 22 lulus dari 22, sekitar 20 detik.
- Tidak dijalankan: `npm run test:mysql` terhadap MariaDB, karena tidak ada di mesin ini. GitHub Actions menjalankannya pada pull request.

## Tindakan selanjutnya

Bila pemilik meminta ekspor konten baru, jalankan `main-site:export` ke salinan data lebih dulu dan bandingkan `snapshot.json` dengan yang sekarang. Aktivasi situs mengikuti [prosedur aktivasi](../procedures/main-site-activation.md) dan butuh izin tersendiri.

## Referensi

- [Penyiapan dan perintah](../../setup/main-site.md)
- [Struktur proyek](../../architecture/project-structure.md)
