# Serah terima ekspor tiket garansi berdasarkan tanggal solusi

Diperbarui: 2026-11-10
Status: Menunggu verifikasi

## Tujuan

Admin dapat mengekspor laporan tiket garansi menurut tanggal solusi disimpan, sehingga tiket yang masuk bulan sebelumnya tetapi baru diberi solusi bulan ini ikut dalam laporan bulan ini. Ekspor menurut tanggal klaim masuk tetap menjadi bawaan.

## Bukti saat ini

Implementasi berada pada branch `feat/warranty-solution-date-export`, dibuat dari `origin/main` pada commit `0bb7b9d`:

- Migrasi `202611100001_warranty_solution_timestamp.sql` menambah `solution_at`, mengisi tiket lama, dan memperluas trigger pembaruan tiket.
- Model, penyimpanan Supabase dan lokal, layanan tiket, rute ekspor, panel Export Report, dan kotak masuk membaca serta memakai waktu solusi.
- Uji baru dan uji yang diperluas berada di `src/features/warranty/` dan `scripts/supabase/`.

Pekerjaan migrasi situs utama pada branch `feat/main-site-javascript-migration` tidak termasuk dalam branch ini.

## Pekerjaan dan keputusan yang tersisa

- Pemilik mengizinkan commit dan rilis pada 10 November 2026. Hasil GitHub Actions, penerapan migrasi, build Hostinger, dan pemeriksaan situs live belum tercatat di catatan ini; jangan menyimpulkan rilis aktif dari commit ini saja.
- Perilaku terhadap Supabase nyata belum diuji sebelum rilis. Query kolom `solution_at` diuji dengan klien tiruan, dan SQL migrasi diuji di PGlite terisolasi.
- Tanggal solusi tiket lama di produksi adalah perkiraan dari `updated_at`. Belum ada permintaan koreksi manual.
- Migrasi `202610230001_main_site_leads.sql` pada branch migrasi situs utama belum diterapkan dan bernomor lebih awal daripada migrasi ini. Setelah migrasi ini diterapkan, skrip rilis menolak migrasi yang disisipkan sebelum rilis yang sudah diterapkan, sehingga migrasi tersebut harus diberi nomor versi yang lebih baru sebelum branch itu dirilis.

## Keputusan dan koreksi

Sumber: permintaan pemilik pada 10 November 2026. Pemilik memilih pilihan dasar tanggal di panel ekspor dan menolak saringan per jenis solusi. Aturan waktu solusi, kolom CSV baru, dan perkiraan tiket lama disetujui pemilik sebagai bagian dari rencana. Keputusan kanonik berada di [spesifikasi garansi](../../product/features/warranty.md#solution-date-export). Alasan tambahan tidak disebutkan pemilik.

## Verifikasi

Semua pemeriksaan dijalankan pada 10 November 2026.

Pada pohon branch ini sebelum commit, setelah `npm ci`:

- `npm run lint`, `npm run typecheck`, dan `npm run build`: berhasil.
- `npm run test` dengan `WARRANTY_PGLITE_MODULE` dan `CARE_PGLITE_MODULE` menunjuk PGlite: 357 tes lulus, tanpa skip.
- Uji migrasi PGlite: pengisian tiket lama tidak mengubah kolom lain, migrasi aman dijalankan ulang, perubahan status saja dan simpan ulang solusi yang sama mempertahankan `solution_at`, perubahan solusi mencatat waktu baru, trigger aktif kembali, dan akses anonim tetap tertutup.
- Uji penyimpanan lokal nyata: klaim bulan lalu muncul pada rentang saat solusinya disimpan, tidak muncul pada ekspor tanggal masuk rentang itu, dan tiket tanpa solusi tidak ikut mode solusi.

Pada pohon kerja `feat/main-site-javascript-migration` dengan perubahan garansi yang sama:

- Chromium terhadap build produksi lokal pada 1440 × 900 dan 390 × 844, 15 dari 15 pemeriksaan lulus: keadaan kosong mode solusi, ekspor kedua mode setelah menyimpan `Kirim sparepart` pada tiket sintetis bulan lalu, isi file CSV yang diunduh, nama file, perubahan status saja, dasar tanggal tidak dikenal (400), tanpa sesi (401), galat sesi kedaluwarsa di panel, tanpa luapan horizontal, teks pilihan 16 px, dan tanpa galat halaman. Waktu solusi setelah perubahan status hanya dibandingkan sampai detik pada pemeriksaan ini; ketepatannya dibuktikan oleh uji penyimpanan dan uji SQL.
- Pemeriksaan browser memakai dua tiket sintetis di penyimpanan lokal dengan kunci rahasia Supabase dikosongkan pada proses server, sehingga tidak ada penulisan ke Supabase. Tiket sintetis dihapus setelah pemeriksaan. Skrip dan tangkapan layar berada di `.data/warranty-solution-export/` pada mesin pengembang.

Pemeriksaan browser belum diulang pada pohon branch ini.

## Tindakan selanjutnya

Ikuti [prosedur deployment](../procedures/hostinger-deployment.md): periksa hasil GitHub Actions dan riwayat migrasi, state build Hostinger pada `support`, lalu pastikan di admin produksi bahwa pilihan **Filter dates by** muncul dan mode `Solution saved date` menampilkan rentang dari solusi tersimpan pertama, tanpa mengubah tiket pelanggan.

## Referensi

- [Spesifikasi garansi](../../product/features/warranty.md#solution-date-export)
- [Spesifikasi Supabase](../../product/integrations/supabase.md)
- [Prosedur status garansi](../procedures/warranty-status.md)
- [Logika ekspor](../../../src/features/warranty/model/ticket-export.ts)
- [Panel ekspor](../../../src/features/warranty/components/ticket-export.tsx)
- [Rute ekspor](../../../src/app/admin/warranty-tickets/export/route.ts)
- [Migrasi waktu solusi](../../../supabase/migrations/202611100001_warranty_solution_timestamp.sql)
