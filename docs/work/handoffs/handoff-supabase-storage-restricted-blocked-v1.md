# Serah terima layanan Supabase dibatasi karena kuota penyimpanan

Diperbarui: 2026-12-28
Status: Terhalang; proyek dijeda menurut pemilik, menunggu pemilik login ke dashboard Supabase

## Tujuan

Memulihkan akses ke data produksi. Pemilik melaporkan pada 16 November 2026 bahwa data di Supabase tampak hilang.

## Bukti 28 Desember 2026 (menggantikan status HTTP 402)

Semua pemeriksaan baca-saja; tidak ada query ke database.

- Nama host proyek Supabase produksi tidak lagi ada di DNS (`NXDOMAIN` dari 1.1.1.1 dan 8.8.8.8). Nama host di log situs live sama dengan yang ada di konfigurasi lokal.
- Log runtime Hostinger periode `30d` mengembalikan 1.000 baris (batas hasil), semuanya `ENOTFOUND`, dari 6 Desember 21.53 UTC sampai 28 Desember 04.59 UTC. Awal kejadian bisa lebih dulu dari baris tertua itu.
- `https://support.gascompsuperlock.com/` menjawab 200 dalam sekitar 7 detik, tetapi muatannya `products: []` dengan `storageMode: "local"`. Nomor WhatsApp yang tampil adalah nilai bawaan kode, `6281234567890`, karena pengaturan situs tidak dapat dimuat.
- Arti yang mungkin: proyek dijeda (paket Free dijeda setelah satu minggu tidak aktif) atau dihapus. Mana yang benar hanya terlihat di dashboard pemilik; dokumentasi Supabase yang dibaca tidak menyatakan bahwa proyek yang dijeda menjadi `NXDOMAIN`.
- Keterangan pemilik pada 28 Desember 2026: "supabase kan udah ke pause, karna dia harus bayar." Belum diperiksa di dashboard karena Chrome meminta login. Apakah pemulihan memang mensyaratkan pembayaran juga belum diketahui.
- [Dokumentasi jeda proyek](https://supabase.com/docs/guides/platform/paused-projects): proyek yang dijeda dapat dipulihkan sampai 1 tahun. [Dokumentasi penghapusan](https://supabase.com/docs/guides/platform/delete-project): proyek yang dihapus tidak dapat dipulihkan, termasuk cadangannya.
- Cadangan lokal terakhir yang ditemukan bertanggal 15 September 2026 (`.data/gascomp-care-release-2/`). Tidak ditemukan salinan lokal untuk tiket, bukti, dan laporan setelah tanggal itu. Isi cadangan menurut hitungan: 32 produk, 32 FAQ, 31 tutorial, 31 catatan gambar, 7 tiket garansi, 19 catatan bukti, dan 88 berkas Storage. Tidak ada anggota Care, pusat layanan, laporan CareDirect, atau catatan Resolution di dalamnya. Uji lokal 28 Desember 2026 dengan PGlite di memori (`.data/supabase-recovery/rehearse.mjs`): semua migrasi berjalan pada database kosong, semua baris cadangan masuk dengan jumlah sama, tidak ada relasi yang putus, 32 produk terbaca oleh peran `anon`, dan tiket garansi tertolak bagi peran itu. Checksum 88 berkas Storage cocok dengan manifes. `storage` dan `cron` memakai tiruan; pemulihan pada proyek Supabase nyata belum diuji.
- Pemilik menyatakan akun lama tidak ditemukan. Email pemilik proyek belum diketahui. Server MCP `supabase` milik Codex masih terdaftar dengan OAuth, tetapi inisialisasinya gagal pada 28 Desember 2026. Rahasia GitHub `SUPABASE_ACCESS_TOKEN` berasal dari akun yang punya akses ke proyek lama; masa berlakunya belum diperiksa dan pemakaiannya untuk tujuan ini menunggu izin pemilik.

## Bukti 16 November 2026

Semua pemeriksaan pada 16 November 2026 bersifat baca-saja; tidak ada penulisan ke Supabase, Storage, atau hosting.

- Proyek Supabase produksi menjawab setiap permintaan dengan HTTP 402 dan pesan `Service for this project is restricted due to the following violations: exceed_storage_size_quota. The project owner must upgrade their plan or remove spend caps to restore service.` Ini berlaku untuk Auth, Storage, dan REST pada lima belas tabel yang dicoba, termasuk `products`, `warranty_tickets`, dan `resolution_records`.
- Permintaan hitung baris tidak mengembalikan angka karena ditolak 402. Jumlah baris dan ukuran Storage saat ini tidak dapat dibaca dari luar.
- Situs `support.gascompsuperlock.com` tetap menjawab 200, tetapi halaman depan tidak memuat tautan produk satu pun.
- Log runtime Hostinger hanya menyimpan sekitar satu hari. Seluruh 87 baris yang tersedia, dari 15 November 08.54 UTC (15.54 WIB) sampai 16 November 06.29 UTC, berisi galat pembatasan yang sama: `Supabase public content load failed`, `Warranty tickets load failed`, `Supabase admin content load failed`, dan `Warranty notification refresh failed`. Waktu mulai pembatasan yang sebenarnya bisa lebih awal dari batas log itu.
- Sejak 12 November hanya ada satu rilis, yaitu [GitHub Actions 43361590227](https://github.com/gascomsuperlock-glitch/Gascomp/actions/runs/43361590227) untuk commit `14914bd`. Satu-satunya migrasi yang diterapkannya, `202611130001_resolution_records.sql`, hanya membuat tabel baru. Tidak ada migrasi di `main` yang memuat `drop table`, `truncate`, atau penghapusan data pelanggan.
- Fitur Resolution tidak mengunggah berkas ke Storage, dan pemeriksaan browser fitur itu berjalan tanpa koneksi Supabase. Lihat [serah terima Resolution](handoff-resolution-records-review-v1.md).

Kesimpulan dari bukti: data tidak dihapus oleh rilis atau migrasi; Supabase menolak melayani proyek sampai pembatasan kuota dicabut. Bahwa seluruh data masih utuh belum dapat dibuktikan sebelum layanan pulih.

## Pekerjaan dan keputusan yang tersisa

- Hanya pemilik proyek Supabase yang dapat mencabut pembatasan, dengan menaikkan paket atau mencabut batas pengeluaran (spend cap) di pengaturan tagihan organisasi.
- Paket yang sedang dipakai dan ukuran Storage per bucket belum diketahui.
- Selama pembatasan berlaku, katalog publik kosong, admin tidak dapat memuat tiket, dan klaim garansi maupun laporan CareDirect baru kemungkinan besar gagal tersimpan. Alur pengiriman itu belum diuji pada kondisi ini agar tidak menulis ke produksi.
- Belum ada keputusan tentang retensi bukti video atau pembersihan Storage.

## Verifikasi

- Dijalankan: permintaan kesehatan Auth dan Storage, permintaan `HEAD` hitung baris pada lima belas tabel, uji asap rute publik, pembacaan log runtime Hostinger periode `1d`, daftar run GitHub Actions sejak 12 November, dan pemindaian perintah SQL merusak pada semua migrasi di `origin/main`.
- Tidak dijalankan: pembacaan isi tabel, pembacaan daftar berkas Storage, dan pengiriman klaim uji.

## Tindakan selanjutnya

1. Pemilik login ke dashboard Supabase; periksa status proyek, syarat pemulihan, dan tombol unduh cadangan. Jangan menghapus proyek.
2. Bila dijeda: unduh cadangan database dan seluruh berkas Storage dari Project Overview lebih dulu, lalu pulihkan proyek. Bila kuota penyimpanan masih menghalangi, naikkan paket; menghapus berkas hanya menurunkan ukuran rata-rata secara bertahap.
3. Bila terhapus: hubungi dukungan Supabase, lalu nilai pemulihan dari cadangan 15 September 2026.
4. Setelah layanan pulih, hitung baris tabel utama, pastikan halaman depan kembali memuat produk dan admin memuat tiket, lalu ukur Storage per bucket.
5. Putuskan aturan retensi atau pembersihan bukti video bersama pemilik sebelum menghapus apa pun.
