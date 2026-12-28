# Serah terima ekspor tiket garansi berdasarkan tanggal solusi

Diperbarui: 2026-11-10
Status: Menunggu verifikasi

## Tujuan

Admin dapat mengekspor laporan tiket garansi menurut tanggal solusi disimpan, sehingga tiket yang masuk bulan sebelumnya tetapi baru diberi solusi bulan ini ikut dalam laporan bulan ini. Ekspor menurut tanggal klaim masuk tetap menjadi bawaan.

## Bukti saat ini

Commit `9ca5d6e` pada branch `feat/warranty-solution-date-export`, dibuat dari `origin/main` pada `0bb7b9d`, sudah dirilis: `origin/release` dan `origin/main` sama-sama `9ca5d6e`, dan Hostinger membangun commit itu pada `support`.

- Migrasi `202611100001_warranty_solution_timestamp.sql` menambah `solution_at`, mengisi tiket lama, dan memperluas trigger pembaruan tiket.
- Model, penyimpanan Supabase dan lokal, layanan tiket, rute ekspor, panel Export Report, dan kotak masuk membaca serta memakai waktu solusi.
- Uji baru dan uji yang diperluas berada di `src/features/warranty/` dan `scripts/supabase/`.

Sejak 28 Desember 2026 `origin/main` (termasuk `9ca5d6e`) sudah digabungkan ke `feat/main-site-javascript-migration` lewat commit `78cc974`, dan salinan lokal perubahan ini ternyata sama persis. Catatan ini serta pembaruan status rilis pada spesifikasi garansi dan Supabase ikut di-commit di branch itu.

## Pekerjaan dan keputusan yang tersisa

- Panel **Filter dates by** dan ekspor mode `Solution saved date` belum diperiksa di admin produksi. Fitur ini hanya terlihat setelah login admin, dan pemeriksaan dengan kredensial produksi tidak dijalankan pada sesi ini.
- Isi kolom `solution_at` di produksi belum dibaca langsung. Pembacaan baca-saja ke database produksi ditolak oleh aturan izin sesi. Bukti penerapan migrasi berasal dari langkah GitHub Actions, bukan dari pembacaan tabel.
- Tanggal solusi tiket lama di produksi adalah perkiraan dari `updated_at`. Belum ada permintaan koreksi manual.
- Migrasi `202610230001_main_site_leads.sql` pada branch migrasi situs utama belum diterapkan dan bernomor lebih awal daripada migrasi ini. Skrip rilis menolak migrasi yang disisipkan sebelum rilis yang sudah diterapkan, sehingga migrasi tersebut harus diberi nomor versi yang lebih baru sebelum branch itu dirilis.

## Keputusan dan koreksi

Sumber: permintaan pemilik pada 10 November 2026. Pemilik memilih pilihan dasar tanggal di panel ekspor dan menolak saringan per jenis solusi. Aturan waktu solusi, kolom CSV baru, dan perkiraan tiket lama disetujui pemilik sebagai bagian dari rencana. Pemilik kemudian mengizinkan commit dan rilis pada hari yang sama. Keputusan kanonik berada di [spesifikasi garansi](../../product/features/warranty.md#solution-date-export). Alasan tambahan tidak disebutkan pemilik.

## Verifikasi

Semua pemeriksaan dijalankan pada 10 November 2026.

Sebelum commit, pada pohon branch rilis setelah `npm ci`:

- `npm run lint`, `npm run typecheck`, dan `npm run build`: berhasil.
- `npm run test` dengan `WARRANTY_PGLITE_MODULE` dan `CARE_PGLITE_MODULE` menunjuk PGlite: 357 tes lulus, tanpa skip.
- Uji migrasi PGlite: pengisian tiket lama tidak mengubah kolom lain, migrasi aman dijalankan ulang, perubahan status saja dan simpan ulang solusi yang sama mempertahankan `solution_at`, perubahan solusi mencatat waktu baru, trigger aktif kembali, dan akses anonim tetap tertutup.
- Uji penyimpanan lokal nyata: klaim bulan lalu muncul pada rentang saat solusinya disimpan, tidak muncul pada ekspor tanggal masuk rentang itu, dan tiket tanpa solusi tidak ikut mode solusi.

Pada pohon kerja `feat/main-site-javascript-migration` dengan perubahan garansi yang sama:

- Chromium terhadap build produksi lokal pada 1440 × 900 dan 390 × 844, 15 dari 15 pemeriksaan lulus: keadaan kosong mode solusi, ekspor kedua mode setelah menyimpan `Kirim sparepart` pada tiket sintetis bulan lalu, isi file CSV yang diunduh, nama file, perubahan status saja, dasar tanggal tidak dikenal (400), tanpa sesi (401), galat sesi kedaluwarsa di panel, tanpa luapan horizontal, teks pilihan 16 px, dan tanpa galat halaman. Waktu solusi setelah perubahan status hanya dibandingkan sampai detik pada pemeriksaan ini; ketepatannya dibuktikan oleh uji penyimpanan dan uji SQL.
- Pemeriksaan browser memakai dua tiket sintetis di penyimpanan lokal dengan kunci rahasia Supabase dikosongkan pada proses server, sehingga tidak ada penulisan ke Supabase. Tiket sintetis dihapus setelah pemeriksaan. Skrip dan tangkapan layar berada di `.data/warranty-solution-export/`.

Rilis:

- [GitHub Actions 42793036072](https://github.com/gascomsuperlock-glitch/Gascomp/actions/runs/42793036072) lulus pada kedua job. Job `verify` lulus lint, typecheck, tes aplikasi dan SQL, serta build. Job `release` lulus pratinjau migrasi, penerapan dan verifikasi migrasi, serta promosi `main`, selesai pukul 09:45:30 UTC. Isi log langkah migrasi tidak dibaca; skrip rilis menghentikan langkah itu bila migrasi tidak terkonfirmasi di riwayat remote.
- Hostinger membuat tepat satu build baru pada `support`, UUID `01a1c4d9-4017-7087-80c3-90578e861d48`, commit `9ca5d6e`, state `completed`, selesai pukul 09:47:27 UTC (16.47.27 WIB). `last_deployed_at` runtime sama dengan waktu itu, dan log build menyalin keluaran ke versi dengan UUID yang sama. Daftar build `bantuan` tidak bertambah; auto-deploy-nya tetap nonaktif.
- Uji asap rute setelah rilis: halaman depan, `/klaim-garansi`, `/service-center`, `/gascomp-care/login`, dan `/produk/grs-01` mengembalikan 200; `/admin` mengembalikan 307 ke login; `/admin/warranty-tickets` dan rute ekspor dengan `basis=solution` mengembalikan 401 tanpa sesi.
- Log runtime satu jam terakhir hanya memuat baris mulai Next.js setelah pergantian versi, tanpa galat.

Uji asap rute tidak membuktikan perilaku fitur di produksi; lihat pekerjaan yang tersisa.

## Tindakan selanjutnya

Minta pemilik membuka admin produksi, masuk ke Warranty tickets, membuka Export Report, dan memastikan pilihan **Filter dates by** muncul serta mode `Solution saved date` menampilkan rentang dari solusi tersimpan pertama. Setelah terkonfirmasi, ubah catatan ini menjadi selesai sesuai aturan penamaan.

## Referensi

- [Spesifikasi garansi](../../product/features/warranty.md#solution-date-export)
- [Spesifikasi Supabase](../../product/integrations/supabase.md)
- [Prosedur deployment](../procedures/hostinger-deployment.md)
- [Prosedur status garansi](../procedures/warranty-status.md)
- [Logika ekspor](../../../src/features/warranty/model/ticket-export.ts)
- [Panel ekspor](../../../src/features/warranty/components/ticket-export.tsx)
- [Rute ekspor](../../../src/app/admin/warranty-tickets/export/route.ts)
- [Migrasi waktu solusi](../../../supabase/migrations/202611100001_warranty_solution_timestamp.sql)
