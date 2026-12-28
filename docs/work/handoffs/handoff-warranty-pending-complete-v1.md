# Penambahan status Pending pada tiket garansi

Diperbarui: 2026-10-14
Status: Selesai

## Tujuan

Menambahkan Pending pada dropdown **Ticket status** di Warranty tickets, kemudian push dan deploy sesuai permintaan pemilik.

## Bukti saat ini

Commit `9fa4235` menambahkan nilai `pending`, label Pending, migrasi constraint status, serta regresi aksi, normalisasi/CSV, dan SQL. Commit sudah didorong ke `release`. Keputusan produk berada di [spesifikasi garansi](../../product/features/warranty.md#restored-status-controls).

Perubahan `CONTEXT.md`, indeks handoff, handoff tukar tambah, dua handoff lain, dan folder `masalah/` sudah ada sebelum tugas ini dan tidak ikut commit implementasi.

## Pekerjaan dan keputusan yang tersisa

Tidak ada pekerjaan implementasi atau rilis yang tersisa untuk permintaan ini. Mutasi tiket produksi tidak dilakukan sebagai tes; penerimaan penyimpanan dibuktikan di penyimpanan lokal nyata dan constraint SQL terisolasi.

## Keputusan dan koreksi

Sumber: permintaan pemilik pada 14 Oktober 2026. Pending ditambahkan sebagai status tersimpan tersendiri dengan nilai `pending`, mengikuti [aturan produk](../../product/features/warranty.md#restored-status-controls). Tidak ada alasan tambahan yang dinyatakan pemilik.

## Verifikasi

Pada pohon implementasi commit `9fa4235`, `npm run lint`, `npm run typecheck`, `npm run test`, dan `npm run build` berhasil. Semua 319 tes lulus tanpa skip; kedua variabel `WARRANTY_PGLITE_MODULE` dan `CARE_PGLITE_MODULE` menunjuk PGlite repo. Lint memiliki dua peringatan `no-unused-vars` pada file `masalah/gascomp-site-tools/assets/widgets.js` yang sudah ada.

Chromium lokal pada 1440 × 900 dan 390 × 844 memverifikasi opsi Pending, membuka kembali tiket Closed, menyimpan/muat ulang Pending, solusi tersimpan dan draf yang terjaga, CSV Pending, filter Pending/Done serta keadaan kosong, kontrol selama permintaan berjalan, dan kegagalan simpan. Penyimpanan memakai tiket sintetis di direktori sementara terisolasi dengan Supabase dinonaktifkan. Tidak ada galat halaman atau luapan horizontal. Bukti berada di `.data/warranty-pending/local-report.json` dan tangkapan layar pada folder yang sama.

Tes SQL PGlite mengonfirmasi perluasan constraint tanpa perubahan baris historis, solusi, default `new`, atau akses anonim. Tes aksi memakai persistensi dan sesi tiruan; pemeriksaan browser memakai penyimpanan lokal nyata. Mutasi tiket produksi tidak dilakukan sebagai tes.

Tautan relatif spesifikasi dan `git diff --check` berhasil. GitHub Actions `38542448669` lulus seluruh langkah verifikasi, preview, apply/konfirmasi riwayat migrasi, dan promosi `main`. Log rilis mengonfirmasi hanya `202610140001_warranty_pending_status.sql` yang tertunda dan diterapkan. `HEAD`, `origin/release`, dan `origin/main` sama-sama `9fa4235072ff9fb1e920fe650cd3e3cd9404e733`.

Hostinger menjalankan tepat satu build baru pada `support`, UUID `01a139be-98a8-73c0-aef8-82f75288861a`, dengan hash commit yang sama dan state `completed`. Build selesai dan runtime mencatat `last_deployed_at` pada 14 Oktober 2026 pukul 16.30.32 WIB (`09:30:32Z`). Daftar build `bantuan` tidak bertambah. Satu galat `Server is not running` muncul saat pergantian versi; pembacaan log berikutnya setelah probe browser/rute tidak berisi entri baru.

Chromium produksi desktop dan ponsel mengonfirmasi enam pilihan status, termasuk nilai `pending` berlabel Pending, kontrol aktif, tanpa mutasi admin, galat halaman, atau luapan horizontal. Halaman depan, klaim garansi, pusat layanan, login GascompCare, dan produk `/produk/grs-01` mengembalikan HTTP 200; `/admin` tanpa sesi mengembalikan 307 ke login. Bukti tersimpan pada `.data/warranty-pending/live-report.json`, `actions-report.json`, dan `migration-release-evidence.json`. Pemeriksaan browser produksi bersifat baca saja; penyimpanan status tiket pelanggan tidak diuji melalui mutasi produksi.

## Tindakan selanjutnya

Tidak ada tindakan lanjutan yang diketahui. Catatan hasil rilis ini disimpan lokal setelah commit implementasi; perubahan pengguna sebelumnya tetap dipertahankan.

## Referensi

- [Spesifikasi garansi](../../product/features/warranty.md)
- [Spesifikasi Supabase](../../product/integrations/supabase.md)
- [Prosedur deployment](../procedures/hostinger-deployment.md)
- [Tipe dan label status](../../../src/features/warranty/model/types.ts)
- [Migrasi Pending](../../../supabase/migrations/202610140001_warranty_pending_status.sql)
