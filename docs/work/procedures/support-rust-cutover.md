<a id="support-rust-cutover-procedure"></a>
# Prosedur peralihan aplikasi support ke server Rust (S8)

[Serah terima penulisan ulang Rust](../handoffs/handoff-rust-rewrite-active-v2.md) · [Prosedur deployment Hostinger](hostinger-deployment.md) · [Spesifikasi deployment](../../product/operations/deployment.md) · [Indeks pekerjaan](../README.md)

**Dibatalkan pemilik pada 28 Desember 2026: Rust tidak dipakai lagi dan kode `gs-support` sudah dihapus. Jangan dijalankan; lihat [serah terima Bun](../handoffs/handoff-bun-rewrite-complete-v1.md).**

**Status sebelum dibatalkan: diusulkan. Belum pernah dijalankan. Setiap langkah butuh izin pemilik tersendiri.** Dokumen ini disusun pada 18 November 2026 dari pekerjaan penulisan ulang; tidak ada bagiannya yang terbukti terhadap hosting, Supabase, atau `ffmpeg` yang sebenarnya.

<a id="cutover-trigger-and-scope"></a>
## Pemicu dan cakupan

Digunakan ketika pemilik meminta memindahkan `support.gascompsuperlock.com` dari aplikasi Next.js ke biner `gs-support` (crate `rust/crates/sp-server`). Permintaan menulis atau memperbaiki kode Rust tidak mengizinkan satu pun langkah di sini.

`gs-support` adalah proses yang terus hidup. Ia berdiri di depan aplikasi Node dan meneruskan setiap rute yang belum dinyalakan, sehingga peralihan dilakukan per rute dan bisa dibatalkan per rute.

<a id="cutover-prerequisites"></a>
## Prasyarat (semua tindakan pemilik atau butuh izin pemilik)

| Prasyarat | Mengapa |
| --- | --- |
| Supabase dipulihkan dari pembatasan kuota (HTTP 402) | Tanpa itu tidak ada halaman berdata yang bisa diuji |
| Proyek Supabase non-produksi dengan migrasi yang sama | Semua bukti sejauh ini memakai Supabase tiruan; RLS, trigger, Storage, dan RPC yang sebenarnya belum pernah disentuh |
| Server (VPS atau kontainer) dengan `ffmpeg`, direktori sementara minimal 2 GB, layanan tanpa hak root dan dengan batas memori | Hosting bersama Hostinger tidak menjalankan biner yang terus hidup; verifikasi video butuh `ffmpeg` |
| `ffmpeg` terpasang di mesin kerja dan tes fixture video lulus dengannya | Di mesin kerja `ffmpeg` tidak ada pada 18 November 2026; semua tes video dilewati |
| Rahasia hanya di lingkungan server | Tidak ada rahasia di repo |
| Cloudflare di depan dengan batas body minimal 80 MB, dan origin tidak bisa diakses langsung tanpa Cloudflare | Batas unggahan 72 MiB; bila origin bisa diakses langsung, header `CF-Connecting-IP` bisa dipalsukan |
| Cadangan basis data | Jalan kembali |
| `GASCOMP_AI_ASSISTANCE_ENABLED` tetap `false` | Panel asisten Siska tidak diport |
| Gerbang penuh Rust hijau pada commit yang akan dipasang | Lihat [serah terima](../handoffs/handoff-rust-rewrite-active-v2.md) |

<a id="cutover-start-rules"></a>
## Aturan menyalakan `gs-support`

Periksa dulu tanpa membuka port: `gs-support --check-config` (mencetak rute yang menyala, status Supabase, `ffmpeg`, admin, dan peringatan; tidak mencetak rahasia).

| Kombinasi | Hasil |
| --- | --- |
| `--trust-proxy` tanpa `--client-ip`, atau dengan `--client-ip peer` | Ditolak saat start |
| `--client-ip cf-connecting-ip` atau `x-forwarded-for-last` tanpa `--trust-proxy` | Ditolak saat start |
| `--trust-proxy --client-ip cf-connecting-ip` (Cloudflare) | Diterima |
| `GS_SUPPORT_ENV` tidak disetel dan `--listen` bukan loopback | Ditolak saat start |
| `GS_SUPPORT_ENV=production` dengan `--client-ip peer` pada listen non-loopback | Diterima dengan peringatan: batas laju dan batas unggahan per alamat akan memakai alamat proxy |

Alamat pengunjung yang benar adalah syarat keamanan, bukan kenyamanan. Batas percobaan login admin dan GascompCare, jeda klaim garansi, dan batas dua unggahan bersamaan per alamat semuanya memakai alamat itu. Bila semua pengunjung terbaca sebagai satu alamat, mereka berbagi satu jatah; bila alamat tidak terbaca sama sekali, login admin hanya diperlambat dan tidak diblokir.

Variabel lingkungan baru: `GS_SUPPORT_ROUTES`, `GS_SUPPORT_TMP_DIR`, `GS_SUPPORT_CONTENT_TTL_SECONDS` (bawaan 30), `GS_SUPPORT_CSP` (`enforce`, `report-only`, `off`), `GS_SUPPORT_FFMPEG`, `SUPABASE_PUBLISHABLE_KEY`. Formulir GascompCare (ganti sandi, keluar) butuh `GASCOMP_AUTH_SECRET` dan sandi admin yang terkonfigurasi, karena token formulirnya diturunkan dari rahasia itu. Kode QR produk butuh `GASCOMP_PUBLIC_BASE_URL` ber-`https`.

`GS_SUPPORT_ROUTES` berisi token dipisah koma di atas bawaan `resolution.*,ai.*,leads.*`: id persis, awalan `nama.*`, atau `*`; awalan `-` mematikan; token terakhir yang cocok menang; token tak dikenal menghentikan start. Semua rute baru mati secara bawaan.

<a id="cutover-topology"></a>
## Topologi selama peralihan (harus diputuskan pemilik)

- **(a) Direkomendasikan:** aplikasi Node dijalankan sementara di server yang sama pada loopback sebagai `--upstream`. Hostinger tidak disentuh dan menjadi tujuan kembali lewat DNS.
- **(b)** `gs-support` meneruskan ke Hostinger lewat nama host kedua. Ini butuh perubahan hosting dan terikat aturan docroot bersama `support`/`bantuan` di [prosedur Hostinger](hostinger-deployment.md): jangan menghapus salah satu record, dan periksa `root_directory` kedua record serta `.htaccess` sebelum tindakan apa pun.

<a id="cutover-ordered-steps"></a>
## Langkah berurutan

Tiap langkah: catat waktu, id rute, hasil periksa, dan siapa yang memberi izin; tunggu satu periode pengamatan sebelum langkah berikutnya. Push atau proses yang hijau bukan bukti rilis. Yang dihitung adalah header `X-Gs-Route` pada jawaban situs yang sebenarnya.

| Langkah | Tindakan | Periksa sebelum | Periksa sesudah | Kembali |
| --- | --- | --- | --- | --- |
| 0 | Uji semua rute di staging terhadap Supabase non-produksi | Migrasi staging sama dengan produksi | Alur lengkap klaim, Lapor Kendala, GascompCare, admin; contoh QR; satu video nyata lewat `ffmpeg` | – |
| 1 | `gs-support` di depan Node dengan `GS_SUPPORT_ROUTES=-*` (terusan murni) | `root_directory` kedua record dan `.htaccess` Hostinger dicatat; TTL DNS | Tidak ada jawaban ber-`X-Gs-Route`; login GascompCare dan admin jalan; dua pengunjung berbeda tidak berbagi batas | DNS atau origin kembali ke Hostinger |
| 2 | `resolution.*,ai.*,leads.*` | – | API lama menjawab dengan `X-Gs-Route` | Hapus pola |
| 3 | `public.static,public.language,public.service-center` | – | Bahasa berganti dan bertahan; direktori tampil | Hapus pola |
| 4 | `public.home`, lalu `public.product` | Tiga slug QR tercetak yang nyata disiapkan; persetujuan visual pemilik | QR nyata menjawab 200; video dan gambar tampil; produk arsip tetap tampil | Hapus pola |
| 5 | `care.*` (keempat rute bersamaan) | Akun uji anggota | Login, ganti sandi, keluar; sesi lama dari Node tetap sah | Hapus pola |
| 6 | `caredirect.submit`, lalu `caredirect.form,caredirect.done` | `ffmpeg` terdeteksi di log start | Satu laporan uji: baris dan objek ada; video bisa diputar admin | Hapus pola; hapus data uji |
| 7 | `claims.submit`, lalu `claims.form,claims.done` | Sama | Satu klaim uji: tiket dan tiga jenis bukti; duplikat ditolak; tautan WhatsApp | Hapus pola; hapus data uji |
| 8 | Layar admin selain login (`admin.tickets.*`, …) untuk dicoba pemilik selagi `/admin` masih Next | Pemilik siap mencoba | Ekspor CSV dibandingkan dengan ekspor Next untuk rentang yang sama | Hapus pola |
| 9 | `admin.*` seluruhnya, termasuk login | Persetujuan pemilik atas alur kerja admin yang baru | Login; tautan tiket WhatsApp `?ticket=` sampai ke tiketnya | Hapus pola |
| 10 | Matikan `--upstream` | Minimal 7 hari tanpa galat sesudah langkah 9; log tidak menunjukkan path terusan yang masih dipakai | Path tak dikenal menjawab 404; pantau 5xx | Nyalakan Node lagi |
| 11 | Penghapusan kode Next dan pembaruan dokumen | Izin terpisah | – | Arsip |

Catatan untuk langkah 8 dan 9: tujuh API JSON milik admin Next (`/admin/content`, `/admin/images/upload`, `/admin/videos/upload`, `/admin/videos/thumbnail-upload`, `/admin/warranty-tickets`, `/admin/care-direct/reports`, `/admin/care-direct/reports/{id}`) tetap diteruskan ke Node sampai langkah 10. Begitu rute login milik Rust menyala, permintaan login bergaya Next ke path itu tidak lagi diteruskan, supaya batas percobaan login tidak bisa dilewati.

<a id="cutover-not-proven"></a>
## Yang belum terbukti saat dokumen ini ditulis

- Apa pun terhadap Supabase yang sebenarnya: RLS dengan kunci publishable, bentuk galat trigger lewat PostgREST, batas bucket, jawaban 402 dan 416.
- `ffmpeg` yang sebenarnya: verifikasi video, pratinjau MP4, bingkai thumbnail, dan apakah batas alokasi 64 MiB menolak video sah beresolusi sangat tinggi.
- Perilaku di belakang Cloudflare dan pada server: alamat pengunjung, batas body, cookie `Secure`, HTTP/2.
- Impor Google Maps yang sebenarnya, SMTP, dan Turnstile.
- Beban: pemeriksaan sandi scrypt (32 MiB per pekerjaan, dua bersamaan) dan unggahan bersamaan.
- Tampilan dengan data nyata dan persetujuan visual pemilik.

<a id="cutover-acceptance"></a>
## Bukti penerimaan

Prosedur ini berstatus diusulkan sampai langkah 0 dan 1 pernah dijalankan dengan izin pemilik dan hasilnya dicatat di [serah terima](../handoffs/handoff-rust-rewrite-active-v2.md). Perbarui tabel dan aturan di atas dari pengamatan itu, bukan dari ingatan.
