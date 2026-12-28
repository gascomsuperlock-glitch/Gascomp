# Serah terima migrasi data website ke Odoo

Diperbarui: 2026-12-28
Status: Dijeda atas permintaan pengguna; tahap 0 selesai lokal dan di-ACC, pemasangan ditahan

## Tujuan

Memindahkan data `support.gascompsuperlock.com` dari Supabase ke Odoo Community yang terpisah dari ERP, dengan tampilan website tetap React/Node. Rencana dan keputusan: [migrasi Odoo](../../product/integrations/odoo.md).

## Bukti saat ini

- Kode tahap 0 ada di worktree `/Users/surya/Documents/douke-web-tahap0`, branch `feat/support-catalog-snapshot` dari `origin/main` (`14914bd`). Belum di-commit, di-push, atau di-deploy.
- Situs memakai `src/features/catalog/data/catalog-snapshot.json` dan `public/catalog-media/` (104 berkas), dibuat oleh `scripts/catalog/build-catalog-snapshot.mjs` dari cadangan ditambah daftar produk yang lebih baru (`--register=.data/catalog-recovery`). Tiket dan bukti garansi tidak ikut.
- Koreksi pemilik, 28 Desember 2026: katalog sudah lengkap sebelum Supabase mati, jadi 8 produk terbit dari cadangan 15 September tidak cukup. Sumber status, nama, SKU, dan slug sekarang `.data/qr-exports/gascomp-semua-qr-2026-09-22-1790074224008/daftar-produk.csv`: 71 produk, terdiri atas 61 terbit, 9 arsip, dan 1 draf. Semua alamat QR publik dari daftar itu terbuka.
- Foto, kategori, dan keterangan produk yang kurang dilengkapi dari `/Users/surya/Documents/compro/Gascomp 2026 Product Catalog.pdf` (106 halaman) dan `/Users/surya/Downloads/Brosur A5 Baru Update 2026 + Pricelist.pdf`. Hasil gabungannya ada di `.data/catalog-recovery/`. Hanya fakta spesifikasi yang dipakai; harga dan klaim keamanan tidak disalin.
- QR katalog cetak memuat empat alamat yang tidak ada di daftar 22 September: `new-product-6gwxsf` (GHS-03 1,8 m), `new-product-6hcon9` (Ultra Pro), `new-product-6k9n7e` (BCS-02), dan `new-product-6q1ra7` (EMRC-01). Dua pertama ditambahkan sebagai produk terbit; dua terakhir menjadi alamat arsip untuk produk yang sama. Pola waktunya menunjuk 18 September 2026, sehingga alamat itu mungkin tidak pernah tersimpan di Supabase (dugaan, belum dibuktikan).
- Total sekarang 63 produk terbit, sama dengan hitungan 22 Oktober. Pemilik menyatakan daftar 63 produk ini sudah benar pada 28 Desember 2026.
- Belum ada foto: GRS-03, GRS-915-PRO, dan GRS-935 (SKU tertulis `GRS-915F PRO`). Video dan FAQ hanya ada pada 9 produk terbit; sisanya tidak ada di Mac ini.
- Selisih pada materi resmi untuk diputuskan pemilik: halaman katalog Double Tornado memakai QR Ultra Pro; gambar BCS-02 website utama menulis 3800 W, sedangkan katalog 2400 W.
- Tinjauan Codex hanya-baca, 28 Desember 2026, menghasilkan tujuh temuan. Enam diperbaiki: `getAdminSession()` dan `loginAction` tertutup saat layanan data mati sehingga Server Action admin tidak bisa menulis file lokal; `careDatabase()` tidak membuat klien; pembuat salinan katalog tidak menyalin gambar draf dan memeriksa riwayat publikasi arsip. Satu dibiarkan dengan sengaja: pada mode `supabase`, kegagalan kueri menampilkan salinan katalog, sehingga produk yang sudah ditarik bisa tampil sementara. Tinjau ulang bila mode itu dipakai lagi.
- ACC tahap 0, 28 Desember 2026: hasil lokal diterima dan pekerjaan dihentikan sampai diminta lagi. Database Odoo website akan memakai server kecil sendiri, terpisah dari server ERP. Harga server belum dicek dan belum ada yang dibeli.
- Koreksi peran, 28 Desember 2026: pengguna yang memberi keputusan dalam sesi ini adalah Tim IT, bukan Owner. Kata "pemilik" pada catatan migrasi ini merujuk ke pengguna tersebut. Akses server Alibaba dipegang Owner; Tim IT tidak memilikinya. Persetujuan Owner atas rencana ini belum tercatat.
- Keputusan pemilik, 28 Desember 2026: 8 JET 2 tungku adalah tipe Tanam dan namanya sudah diubah di pratinjau; lima video 9 Jet di Mac ini jangan ditampilkan dulu; upgrade Next.js dan pemasangan ke `support` jangan dilakukan dulu.
- Pemilik mengonfirmasi nomor WhatsApp lama tetap dipakai.
- `/admin/login` menampilkan pemberitahuan tanpa kolom isian selama layanan data mati, karena pemilik mencoba login ke pratinjau dan gagal.
- Supabase hanya dipakai bila `GASCOMP_DATA_SERVICE=supabase`. Tanpa nilai itu, formulir, GascompCare, service center, asisten AI, dan admin menampilkan pemberitahuan atau menjawab 503.
- Cadangan 15 September 2026 lolos uji pemulihan lokal: 32 produk (8 terbit, 24 arsip), 32 FAQ, 31 tutorial, 31 gambar, 3 masalah, 7 tiket, 19 bukti, dan 88 berkas dengan checksum cocok. Semua berkas yang dirujuk tersedia.
- Akun Supabase lama belum ditemukan; lihat [gangguan Supabase](handoff-supabase-storage-restricted-blocked-v1.md).
- ERP Odoo membuka `/web/database/manager` ke internet, termasuk tombol Backup dan Delete yang meminta master password. Pemilik sudah diberi tahu; perbaikannya memerlukan akses server.

## Pekerjaan dan keputusan yang tersisa

- Lima keputusan pada [daftar keputusan pemilik](../../product/integrations/odoo.md#yang-perlu-diputuskan-pemilik).
- Jalur rilis: `release.yml` memeriksa migrasi lewat API Supabase sebelum memajukan `main`, sehingga rilis otomatis kemungkinan gagal selama proyek Supabase tidak aktif. Perlu unggah arsip ke Hostinger atau perubahan alur rilis, dengan izin pemilik.
- Next.js 16.4.2 terkena tujuh pemberitahuan keamanan tingkat sedang (rentang sampai 16.4.4). Versi 16.4.6 tersedia pada seri yang sama. Upgrade menunggu izin pemilik.
- Izin terpisah sebelum mengubah situs live, membeli server, atau memasukkan data ke produksi.

## Verifikasi

- Tahap 0, 28 Desember 2026: `npm run lint` dan `npm run typecheck` lulus; `npm run test` 381 lulus, 0 gagal, 8 dilewati; `npm run build` berhenti sekali di pemberitahuan keamanan Next.js lalu lulus saat diulang. Terhadap build produksi lokal: 74 halaman produk dan 104 media terbuka, 10 dari 10 video dapat diputar, sembilan rute data menjawab 503, tampilan 1440 px dan 390 px tanpa galat, dan tidak ada panggilan ke alamat Supabase tiruan yang dipantau.
- Dijalankan: `node .data/supabase-recovery/rehearse.mjs`, pencocokan checksum, pemeriksaan aturan garansi, login, dan kuota Care terhadap migrasi di `origin/main`.
- Tidak dijalankan: Playwright bawaan repo, layar admin sesudah login, pemasangan Odoo Community, dan uji batas unggah Hostinger.

## Tindakan selanjutnya

1. Tunggu pengguna meminta pekerjaan dilanjutkan atau versi ini dipasang. Sebelum itu jangan upgrade Next.js, commit, push, atau deploy tahap 0.
2. Pilih jalur rilis tahap 0, pasang ke `support`, lalu verifikasi halaman live.
3. Siapkan kerangka addon `gascomp_support` di Docker lokal sambil menunggu server.
