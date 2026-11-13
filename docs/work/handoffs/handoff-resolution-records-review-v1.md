# Serah terima catatan Resolution input admin

Diperbarui: 2026-11-13
Status: Di-commit untuk rilis; menunggu verifikasi rilis

## Tujuan

Admin punya menu **Resolution** di dashboard untuk mencatat sendiri pengiriman `Kirim sparepart`, `Kirim Barang Kurang`, dan `Kirim Barang Salah`, lengkap dengan daftar, edit, hapus, dan ekspor CSV per rentang tanggal. Pelanggan tidak melihat dan tidak mengisi fitur ini. Perilaku kanonik berada di [spesifikasi Resolution](../../product/features/resolution.md).

## Bukti saat ini

Fitur dikembangkan di pohon kerja `feat/main-site-javascript-migration`, lalu dipindahkan ke branch `feat/admin-resolution-records` yang dibuat dari `origin/main` pada `9ca5d6e` untuk dirilis lewat `release`. Pemilik mengizinkan commit dan deployment pada 13 November 2026.

- Fitur baru `src/features/resolution/`: model (`types`, `input`, `record-export`, `record-filter`), penyimpanan dan handler server, tiga komponen klien, serta tujuh file uji.
- Rute terlindungi `src/app/admin/resolution/` untuk daftar, buat, edit, hapus, dan ekspor.
- Integrasi admin pada `src/features/admin/model/types.ts`, `admin-sidebar.tsx`, dan `admin-dashboard.tsx`.
- Migrasi `supabase/migrations/202611130001_resolution_records.sql` membuat tabel `resolution_records`. Pada saat commit, migrasi ini belum diterapkan ke database mana pun; jalur rilis menerapkannya sebelum promosi.
- Dokumen: spesifikasi Resolution, konteks folder fitur, serta sisipan pada indeks spesifikasi, spesifikasi admin, struktur proyek, standar bahasa, peta konteks akar, dan spesifikasi Supabase.

Commit rilis hanya memuat fitur Resolution. Perubahan lain yang belum di-commit di pohon kerja pengembangan (garansi, CareDirect, bantuan AI, scraping, dan `AGENTS.md`) tidak ikut dan tidak disentuh; hash diff-nya sama sebelum dan sesudah pekerjaan.

## Pekerjaan dan keputusan yang tersisa

- Hasil rilis belum tercatat di catatan ini pada saat commit: GitHub Actions, penerapan migrasi, build Hostinger, dan penanda pada situs live harus diperiksa sesuai prosedur deployment sebelum rilis disebut aktif.
- Tabel `resolution_records` harus ada sebelum aplikasi dipromosikan; jalur rilis menjaga urutan itu. Tanpa tabel itu menu Resolution menampilkan galat muat (503), sementara menu lain tetap bekerja.
- Pohon kerja `feat/main-site-javascript-migration` masih memuat salinan fitur ini yang belum di-commit. Sebelum menggabungkan `main` ke branch itu, salinan tersebut perlu dibuang atau disimpan agar tidak bertabrakan dengan commit rilis.
- Enam asumsi agen pada spesifikasi belum dikonfirmasi pemilik. Yang paling berpengaruh: No. WhatsApp dan SKU opsional, serta tanggal laporan memakai waktu catatan dibuat dan tidak bisa diubah.
- Penyimpanan Supabase hanya diuji dengan klien palsu dan PGlite. Jalur Supabase nyata belum dijalankan.
- Perilaku komponen klien dibuktikan lewat pemeriksaan browser, bukan uji otomatis di `npm run test`.
- Ditunda dari tinjauan: file JSON cadangan lokal yang rusak (hanya non-produksi) belum punya penanganan khusus, dan `verifiedOrigin`, pembaca badan terbatas, serta util tanggal/CSV masih diduplikasi dari CareDirect dan garansi. Ekstraksi ke `src/shared` menunggu perubahan garansi pemilik di-commit.

## Keputusan dan koreksi

Sumber: permintaan pemilik pada 13 November 2026 beserta tiga jawaban konfirmasi pada sesi yang sama: formulir seperti tiket garansi, daftar dengan ekspor CSV sendiri, serta edit dan hapus. Alasan tambahan tidak disebutkan pemilik. Keputusan dan asumsi agen dicatat di [spesifikasi Resolution](../../product/features/resolution.md).

Tinjauan kode oleh dua peninjau independen menemukan dua cacat pada komponen klien yang sudah diperbaiki sebelum verifikasi akhir: draf basi dapat menimpa perubahan admin lain setelah **Refresh**, dan draf edit tidak dapat disimpan setelah sesi kedaluwarsa. Perbaikan lain dari tinjauan: ID draf dipertahankan saat 409 pada pembuatan, 401 dari ekspor diteruskan ke ruang kerja, ekspor diberi batas waktu, dan kecocokan produk katalog tidak lagi mengosongkan SKU yang sudah diketik.

## Verifikasi

Semua pemeriksaan dijalankan pada 13 November 2026, setelah perbaikan tinjauan.

Pada pohon branch rilis setelah `npm ci`, sebelum commit:

- `npm run lint` dan `npm run typecheck`: berhasil.
- `npm run test` dengan `WARRANTY_PGLITE_MODULE` dan `CARE_PGLITE_MODULE` menunjuk PGlite: 408 tes lulus, tanpa skip.
- `npm run build`: berhasil; keluaran memuat `/admin/resolution/export`, `/admin/resolution/records`, dan `/admin/resolution/records/[recordId]`.
- Uji fitur juga lulus di Node 22, versi yang dipakai GitHub Actions: 51 dari 51.

Pada pohon kerja pengembangan dengan kode fitur yang sama:

- Uji fitur (51 tes pada tujuh file) mencakup validasi dan paritas label dengan solusi garansi, penyimpanan lokal dan Supabase palsu, migrasi di PGlite termasuk RLS, CSV, kelima handler, dan filter daftar.
- Chromium terhadap `next dev` lokal pada 1440 × 900 dan 375 × 812, 33 dari 33 pemeriksaan lulus: 401 tanpa sesi pada tiga rute, keadaan kosong, enam galat field wajib, tiga label jenis persis, buat, edit, 409 untuk versi basi, penolakan draf basi setelah **Refresh** lalu **Overwrite with my changes**, sesi kedaluwarsa dengan draf edit yang tetap bisa disimpan, isi dan nama file CSV yang diunduh, draf bertahan saat pindah menu, Save/Cancel katalog tersembunyi, Warranty tickets tetap tampil, tanpa luapan horizontal di ponsel, hapus dan hapus ulang (204), serta tanpa galat konsol.
- Pemeriksaan browser memakai kredensial admin uji dan variabel Supabase yang dikosongkan pada proses server, sehingga tidak ada pembacaan atau penulisan ke Supabase. Banner **Local mode.** dipastikan sebelum penulisan pertama. Satu catatan sintetis dibuat lalu dihapus. Skrip, tangkapan layar, dan CSV contoh berada di `.data/resolution-check/`.

Tidak diverifikasi pada saat commit: perilaku di produksi, penerapan migrasi pada Supabase nyata, dan browser selain Chromium.

## Tindakan selanjutnya

Dorong commit ke `release`, lalu ikuti [prosedur deployment Hostinger](../procedures/hostinger-deployment.md): periksa GitHub Actions, state build `support`, dan penanda live (`/admin/resolution/records` mengembalikan 401 tanpa sesi, bukan 404). Minta pemilik membuka menu Resolution di admin produksi dan mengonfirmasi enam asumsi agen pada spesifikasi.
