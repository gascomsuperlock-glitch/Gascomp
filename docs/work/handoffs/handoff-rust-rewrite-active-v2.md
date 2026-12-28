<a id="rust-rewrite-handoff"></a>
# Penulisan ulang ke Rust (2026-11-18, aktif: situs utama dan seluruh support S0–S7 ditulis dan diverifikasi lokal; belum ada yang melayani produksi)

[Indeks serah terima](../README.md) · [Prosedur peralihan support](../procedures/support-rust-cutover.md) · [Spesifikasi situs utama](../../product/features/main-site.md) · [Serah terima situs utama JavaScript](handoff-php-javascript-active-v2.md) · [Catatan v1 (digantikan)](_archive/handoff-rust-rewrite-blocked-v1.md)

> **Dihentikan pemilik pada 28 Desember 2026.** Seluruh `rust/` sudah dihapus; arsipnya `.data/archive/rust-20261228.tar.gz`. Catatan ini tinggal sebagai acuan sejarah; penggantinya [penulisan ulang Bun](handoff-bun-rewrite-complete-v1.md). Jangan melanjutkan tindakan di bawah.

## Permintaan dan keputusan pemilik

Sumber: percakapan 18 November 2026. Permintaan persis: "saya ingin kita rewrite semua code menggunakan bahasa pemrograman Rust Programming Language".

| Pertanyaan | Jawaban pemilik |
| --- | --- |
| Cakupan | "Semua, termasuk support". Pilihan itu ditulis sebagai membatalkan pesan 17 November "support jangan diubah". |
| Hosting | "Halaman jadi di Hostinger" (statis, tanpa VPS). |
| Urutan | "Tanpa commit, langsung Rust" di folder baru. |
| Tujuan | Lebih cepat, lebih aman, lebih ringan atau murah, tanpa JavaScript/Node. |

Pemilik memasang Rust sendiri ("sudah saya install"); terpasang di `~/.cargo/bin` (cargo 1.100.0), belum ada di PATH sesi agen, jadi tiap perintah diawali `export PATH="$HOME/.cargo/bin:$PATH"`.

Tafsiran agen (belum dikonfirmasi pemilik):

- Jawaban cakupan dan hosting bertabrakan untuk aplikasi `support`: klaim garansi, unggahan, sesi, dan admin memproses data saat diminta dan tidak bisa menjadi halaman statis. Tempat menjalankan `support` versi Rust belum diputuskan dan harus ditanyakan lagi sebelum tahap itu.
- Izin menulis ulang kode `support` bukan izin mengubah produksi. Deployment, pengalihan rute, dan perubahan hosting tetap butuh izin terpisah sesuai [aturan akar](../../../AGENTS.md).
- "Tanpa JavaScript/Node" ditafsirkan sebagai tanpa Node.js dan Next.js di sisi server. Browser tidak menjalankan Rust langsung, sehingga satu skrip kecil tetap ada (lihat perbedaan di bawah).

## Tahap 1: situs utama sebagai pembangkit statis Rust

Workspace Cargo di `rust/` (belum di-commit, `rust/target/` di-ignore). Kontrak `release.json` versi 2, `review.json`, dan persetujuan konten tidak berubah. Implementasi TypeScript situs utama yang semula menjadi acuan sudah dihapus dan diarsipkan (lihat [putaran "kerjakan semuanya"](#rust-round-2)).

| Crate | Isi |
| --- | --- |
| `gs-core` | Tipe rilis, pemuatan dan validasi, indeks, konfigurasi build, SEO, tautan, label, pembelian, konten landas, metadata halaman |
| `gs-media` | Aturan pengalihan unggahan WordPress lama ke media lokal |
| `gs-routes` | Manifest rute netral, pembuat `.htaccess`, pemutus permintaan untuk pratinjau |
| `gs-html` | Dokumen, chrome, konten aman, microdata, kartu dan listing, produk, artikel, halaman info, 404 dan 410 |
| `gs-landing` | Lima komposisi halaman landas |
| `gs-site` | Biner `build` (pohon situs) dan `serve` (pratinjau lokal) |
| `gs-pipeline` | Biner `export`, `triage`, `approve`, `release`, `fixture` (pengganti skrip JavaScript pipeline rilis) |
| `gs-check` | Biner `ledger`, `parity`, `hardening` (pengganti skrip pemeriksa JavaScript) |

Aset buatan tangan ada di `rust/assets/`: delapan berkas CSS yang digabung saat build menjadi `assets/site.css` (lihat bagian desain ulang) dan `site.js` (menu ponsel dan pencarian). Tidak ada lagi berkas yang disalin dari `src/`.

Perintah:

```
export PATH="$HOME/.cargo/bin:$PATH"
cd rust && cargo build --release -p gs-site
target/release/gs-site build --data ../.data/main-site --out <direktori keluaran> --repo ..
target/release/gs-site serve --dir <direktori keluaran> --port 3250
```

Keluaran data nyata: 479 berkas HTML, 872 berkas, sekitar 30 MB, dibangun dalam 0,3 detik. Isinya `index.html` per halaman, `_p/<N>/…` (paginasi) dan `_p/all/…` (pencarian), `main-media/`, `assets/`, `sitemap.xml`, `robots.txt`, `.htaccess` (2.281 baris), `routes.json`, `404.html`, `410.html`.

## Hasil yang benar-benar dijalankan (18 November 2026)

- `cargo fmt --all --check` bersih; `cargo clippy --workspace --all-targets -- -D warnings` bersih; `cargo test --workspace`: 122 lulus, 0 gagal.
- Kesetaraan dengan keluaran Next.js yang direkam di `.data/main-site/reference-next/` (dari laporan tes crate): head dan seluruh `div.main-website` cocok untuk 450 dari 450 halaman data nyata dan 45 dari 45 halaman fixture, termasuk lima halaman landas; status dan `location` cocok untuk 460 dari 463 alamat nyata dan 56 dari 59 alamat fixture (tiga sisanya tiap set adalah CSS `/_next/` yang tidak punya padanan); `sitemap.xml` dan `robots.txt` sama byte demi byte.
- Dijalankan agen utama terhadap `gs-site serve` dengan data nyata: `scripts/main-site/parity-check.mjs` 394/394, `hardening-check.mjs` 25/25.
- Dijalankan agen utama terhadap `gs-site serve` dengan fixture: `playwright.main-site.config.ts` 110 lulus, 6 dilewati (`--workers=4`), tanpa mengubah berkas tes.
- Tangkapan layar desktop (beranda, Join Reseller, satu produk) dan ponsel (beranda) diperiksa agen; tampilannya sama dengan versi JavaScript. Tinggi halaman berbeda 11 sampai 46 piksel dari versi Next (mis. beranda 5.283 vs 5.307); penyebabnya belum ditelusuri.
- `npm run lint` 0 galat (2 peringatan lama di `masalah/`). Tidak ada berkas TypeScript/JavaScript proyek yang berubah untuk tahap ini.
- Review ganda baca-saja (Claude Sonnet dan Codex `gpt-6-astra`): tidak ada celah pada pelolosan HTML. Temuan yang diperbaiki: penghapusan direktori sementara yang bukan buatan proses build, symlink media, blok `/_p/` yang bisa dilewati lewat alamat ter-enkode, pola path non-ASCII yang tidak cocok di Apache, prioritas `?p=`/`?page_id=`, pencarian berisi spasi saja, paginasi di luar rentang, dan penggabungan query pada pengalihan.

## Penghapusan sumber PHP lokal (18 November 2026)

Perintah pemilik: "Hapus aja yang masih berhubungan sama .php kita kan udah migrasi ke rust". Dipindahkan ke Trash macOS (`~/.Trash/gascomp-site-tools-20261118` dan `.zip`): folder `masalah/gascomp-site-tools/` (9 berkas PHP, 4 aset, riwayat Git 11 commit) dan `masalah/gascomp-site-tools.zip`. Tidak ada berkas `.php` lain di ruang kerja. Diperiksa sebelum dihapus: pohon kerja bersih dan `HEAD` `0d17cc7` sama dengan `origin/wp-site-tools`. Tidak disentuh: branch `wp-site-tools` di GitHub, plugin yang terpasang di WordPress live, catatan serah terima lama yang menyebut PHP, dan isi `masalah/` lainnya. `npm run lint` sesudahnya: 0 galat, 0 peringatan (dua peringatan lama berasal dari folder itu).

## Desain ulang UI/UX bergaya 21st.dev (18 November 2026, diverifikasi lokal)

Perintah pemilik: "Saya ingin kamu cari desain dari https://21st.dev/ untuk desain UI/UX Web ini". Pilihan pemilik: situs utama dan support, semua halaman sekaligus, gaya "modern dengan efek", dan "langsung eksekusi aja". Rencana yang disetujui ada di luar repo (`/Users/surya/.claude/plans/gunakan-skill-rea-ini-harmonic-curry.md`); keputusan desainnya dicatat di [pedoman merek](../../product/design/brand.md#design-system-2026-11-18).

Yang dikerjakan lewat router (sebelas agen Claude Sonnet, Codex `gpt-6-astra` sebagai peninjau baca-saja):

- Rujukan: tangkapan layar 12 komponen 21st.dev diambil dan lisensinya dicatat di `rust/assets/CREDITS.md`; tidak ada kode yang disalin.
- Situs utama Rust: CSS dipindah dari `src/features/main-site/components/` ke `rust/assets/` (`tokens`, `base`, `ui`, `chrome`, `catalog`, `prose`, `sections`, `effects`, digabung saat build menjadi satu `assets/site.css`, 66,7 KB) dan seluruh halaman dirancang ulang: header kaca lengket, hero berpola grid dengan bingkai kaca, ubin kategori, kartu terangkat, halaman produk dua kolom, artikel bergaya editorial, kisi fasilitas reseller, kartu kontak kaca, 404, footer navy berkolom. Isi, URL, metadata, microdata, `site.js`, `gs-core`, dan `gs-routes` tidak berubah. Implementasi Next.js lama tetap bertampilan lama.
- Tes Rust: perbandingan DOM ketat terhadap keluaran Next.js diganti pembanding kesetaraan isi (teks, heading, tautan, gambar, formulir, peran, `data-landing`, pohon microdata; head tetap persis). Sebelum dipensiunkan, pembanding lama dan baru sama-sama hijau pada markup lama (450 halaman nyata, 46 fixture). Fixture sintetis kini di `rust/fixtures/site/`; HTML emas 14 halaman fixture di `rust/crates/gs-site/tests/golden/` (rekam ulang: `GS_UPDATE_GOLDEN=1 cargo test -p gs-site --test golden`).
- Support: token yang sama dan kelas `gs-*` di `src/app/globals.css`; header bersama, beranda, service center, GascompCare, dan Lapor Kendala dirancang ulang; halaman bantuan produk dan formulir garansi hanya diperhalus (tata letak tetap). `CareMemberCard` dan `ProductVisual` mendapat prop `variant`; tampilan bawaan yang dipakai admin tidak berubah.

Hasil yang benar-benar dijalankan agen utama sesudah perbaikan review:

- Rust: `cargo fmt --all --check` bersih, `cargo clippy --workspace --all-targets -- -D warnings` bersih, `cargo test --workspace` 131 lulus, 0 gagal, tanpa tes yang dilewati.
- Situs utama terhadap `gs-site serve`: `parity-check` 394/394, `hardening-check` 25/25, Playwright 120 lulus dan 8 dilewati (termasuk uji baru tanpa JavaScript, gerak dikurangi, dan fokus terlihat). Tangkapan layar 11 jenis halaman pada 1440 dan 390 piksel: tanpa luapan horizontal, tanpa gambar rusak, satu `h1` per halaman.
- Support: `npm run lint` 0 temuan, `npx tsc --noEmit` bersih, `npm run test` 624 tes (616 lulus, 8 dilewati), `npm run build` berhasil pada percobaan kedua (percobaan pertama berhenti di pemberitahuan keamanan Next.js 16.4.2), `npx playwright test` terhadap build produksi: 12 lulus, 6 gagal. Keenam yang gagal adalah uji pengiriman garansi yang menunggu pilihan produk; daftar produk kosong karena Supabase masih dibatasi (`exceed_storage_size_quota`), sehingga alur itu belum terbukti di browser. Terhadap `next dev`, overlay galat Next.js menutupi tautan dan menggagalkan uji navigasi; itu sebabnya uji dijalankan terhadap build produksi.
- Tangkapan layar support (beranda, service center, GascompCare, Lapor Kendala, klaim garansi; 1440 dan 390): tanpa luapan; header bersama 73 piksel.
- Review ganda baca-saja: tidak ada perubahan logika, teks, atau atribut fungsional pada formulir. Temuan yang diperbaiki: efek angkat kartu yang mati, cincin fokus tak terlihat di pita biru, kontras tombol dan teks gradasi di ujung sian, cadangan kaca gelap, mode kontras tinggi, placeholder garansi, peta service center tertutup header lengket, target sentuh di bawah 44 piksel, warna di luar token, serta tampilan admin yang ikut berubah lewat komponen bersama dan `--ring`.

Belum terbukti atau sengaja dibiarkan:

- Kartu produk, halaman bantuan produk, direktori service center, dan GascompCare di support belum terlihat dengan data nyata (Supabase dibatasi); yang terlihat hanya keadaan kosong atau galatnya.
- Header sebaris di halaman bantuan produk dan klaim garansi membungkus jadi dua baris (101 piksel) pada lebar 390 piksel; perilaku itu sudah ada sebelum desain ulang dan tidak diubah karena tata letak dua halaman itu harus tetap.
- `SiteHeader` dan pemilih bahasa juga dipakai halaman login admin dan sidebar admin, sehingga keduanya ikut bergaya baru di sana.
- Tampilan belum dilihat pemilik secara utuh; pratinjau lokal: situs utama `http://localhost:3250/`, support `http://127.0.0.1:3100/`.
- Tidak ada commit dan tidak ada deployment. Rilis support mengikuti [prosedur deployment Hostinger](../procedures/hostinger-deployment.md) dan butuh izin pemilik.

<a id="rust-round-2"></a>
## Putaran "langsung kerjakan semuanya" (18 November 2026, diverifikasi lokal)

Sumber: pemilik melihat masih ada kode TypeScript, agen menawarkan empat pekerjaan (hapus situs utama JavaScript, pindahkan skrip rilis dan pemeriksa ke Rust, pindahkan support ke Rust, automasi Duoke Python), dan pemilik menjawab "langsung kerjakan semuanya". Tafsiran agen: perintah itu mengizinkan penulisan kode dan penghapusan kode lama di ruang kerja, bukan perubahan pada produksi; automasi Duoke Python dan irisan support yang bergantung pada keputusan hosting ditahan (lihat keputusan di bawah).

Yang dikerjakan lewat router (rencana oleh `brainstormer`, kode oleh agen Claude Sonnet, Codex `gpt-6-astra` sebagai peninjau baca-saja karena sandbox-nya tidak bisa mengompilasi Rust):

- **Pipeline dan pemeriksa situs utama ke Rust.** `gs-pipeline` dan `gs-check` menggantikan delapan skrip di `scripts/main-site/`. `review.json` dan laporan pemeriksa yang dihasilkan sama byte demi byte dengan keluaran skrip JavaScript pada data yang sama, sehingga digest persetujuan konten tetap berlaku. Skrip npm `main-site:*` bernama sama dan kini memanggil biner itu; `main-site:build` dihapus, `main-site:site` ditambahkan.
- **Situs utama JavaScript dihapus.** Rute `src/app/{site,site-gone,site-robots,site-sitemap,main-media,wp-content}`, sebagian besar `src/features/main-site/`, halaman pratinjau `/admin/main-site`, mode situs utama di `next.config.ts` dan `src/app/layout.tsx`, serta skrip pipeline lama. Arsip privat 100 berkas: `.data/main-site/archive/main-site-js-20261118.tar.gz`. Yang tetap: bagian lead (`server/leads.ts`, `server/lead-config.ts`, `model/lead.mjs`, `components/leads-admin.tsx`, `src/app/api/main-site/leads`, inbox admin, `scripts/main-site/send-notifications.mjs`), `tests-main-site/`, dan `playwright.main-site.config.ts`.
- **Support ke Rust dengan pola strangler, irisan S0–S3.** Server `gs-support` (axum) berdiri di depan aplikasi Node dan meneruskan setiap rute yang belum diport, sehingga pemindahan bisa per rute. Aplikasi Next.js di `src/` tidak diubah dan tetap menjadi spesifikasi perilaku serta yang melayani produksi.

| Crate | Irisan | Isi |
| --- | --- | --- |
| `sp-core` | S0 | Bahasa, kebijakan cookie, pemeriksaan origin, ID tiket, tautan tiket, WhatsApp, YouTube, Range, CSV, jam dan angka acak yang bisa ditiru |
| `sp-auth` | S0 | Token sesi admin (HMAC), sandi anggota scrypt, token asisten, spesifikasi cookie |
| `sp-supabase` | S0 | Klien PostgREST dan Storage di atas trait `Transport`; HTTP 402 menjadi galat `ProjectRestricted`; `reqwest` di balik fitur |
| `sp-testkit` | S0 | Supabase tiruan di memori dengan perekam permintaan dan penyuntik galat |
| `sp-resolution` | S1 | Catatan Resolution: rute, penyimpanan lokal `.data/resolution-records`, penyimpanan Supabase, ekspor CSV |
| `sp-ai` | S2 | API asisten AI (snapshot pengetahuan, pratinjau, token) |
| `sp-leads` | S3 | Kiriman, daftar, dan pembaruan lead; Turnstile lewat trait |
| `sp-mail` | S3 | Notifikasi lead; biner `gs-support-notify`; SMTP (`lettre`) di balik fitur `smtp` |
| `sp-server` | S0–S3 | Biner `gs-support` (`--listen`, `--upstream`, `--data-dir`, `--trust-proxy`, `GS_SUPPORT_ENV`); fitur `supabase-store` |

Bukti kesetaraan: 22 berkas vektor di `rust/fixtures/support/vectors/` dihasilkan fungsi TypeScript asli lewat skrip di `rust/fixtures/support/gen/*.mjs` (hanya membaca `src/`), kasus `*.test.mjs` yang ada diport, dan permintaan ke Supabase dibandingkan lewat `sp-testkit`. Tes yang membutuhkan Node atau server berjalan bersifat pilihan: `GS_NODE_ORACLE=1` dan `GS_AI_E2E=1`.

Hasil yang benar-benar dijalankan agen utama pada akhir putaran:

- Rust (17 crate, sekitar 29.600 baris kode dan 20.300 baris tes): `cargo fmt --all --check` bersih; `cargo clippy --workspace --all-targets -- -D warnings` bersih, juga dengan fitur `sp-server/supabase-store,sp-mail/smtp`; `cargo test --workspace` 519 lulus, 0 gagal. Enam crate juga dijalankan sendiri-sendiri (`-p`) dan lulus.
- Situs utama lewat skrip npm baru terhadap `gs-site serve`: `main-site:parity` 394/394 (18 selisih terhadap situs live yang sudah dicatat), `main-site:hardening` 25/25, `main-site:test:browser` 120 lulus dan 8 dilewati. Build data nyata: 479 berkas HTML, 871 berkas.
- Support (Next.js) sesudah penghapusan: `npm run lint` 0 temuan, `npm run typecheck` bersih, `npm run test` 379 tes (371 lulus, 8 dilewati; jumlah turun dari 624 karena tes situs utama JavaScript ikut dihapus), `npm run build` berhasil dan manifest rute tidak berubah selain hilangnya rute situs utama. Playwright support: 12 lulus, 6 uji pengiriman garansi masih terhalang pembatasan Supabase.

Perubahan kecil yang perlu diketahui:

- Semua crate mengaktifkan `preserve_order` pada `serde_json`. Sebelumnya hanya `gs-pipeline`, sehingga urutan kunci JSON bergantung pada apakah biner dibangun sendiri (`-p`) atau bersama seluruh workspace.
- `gs-check` memakai `#[allow(clippy::large_enum_variant)]` pada `LedgerRow`; alasannya ditulis di kode.

Perbedaan perilaku Rust terhadap TypeScript yang menunggu tinjauan pemilik: pemeriksaan origin di `sp-ai` memakai header `Host`, dan `sp-auth` menolak token admin tanpa `expiresAt` (lebih ketat).

Belum terbukti: apa pun terhadap Supabase, SMTP, atau Turnstile yang sebenarnya (semuanya baru diuji dengan tiruan); `gs-support` belum pernah dijalankan di hosting mana pun dan tidak melayani pengguna.

Keputusan yang diajukan ke pemilik sebelum irisan berikutnya (S4 halaman publik baca-saja, S5 GascompCare, S6 unggahan garansi dan CareDirect, S7 admin, S8 peralihan). Jawaban pemilik ada di [bagian berikutnya](#rust-round-3):

1. Tempat menjalankan server support Rust. Hosting bersama Hostinger menjalankan aplikasi Node, bukan biner Rust yang terus hidup; rekomendasi perencana adalah VPS atau kontainer kecil di belakang Cloudflare. Verifikasi video dan scrypt tidak bisa dijalankan di Cloudflare Workers.
2. Pemulihan Supabase (kini dibatasi karena kuota penyimpanan) dan, idealnya, satu proyek Supabase non-produksi untuk pengujian.
3. Perubahan UX yang dibawa versi tanpa JavaScript: admin menjadi beberapa halaman, tidak ada kompresi video di browser, ganti bahasa memuat ulang halaman.
4. Automasi Duoke (Python, Playwright): rekomendasi perencana tetap Python; belum disentuh.

<a id="rust-round-3"></a>
## Keputusan pemilik atas empat pertanyaan dan kelanjutan S4–S7 (18 November 2026)

Sumber: pemilik menjawab daftar empat keputusan di atas dengan "ikuti rekomendasi kamu, lanjutkan semuanya". Dicatat sebagai keputusan pemilik:

| Pertanyaan | Keputusan |
| --- | --- |
| Tempat menjalankan server support Rust | Proses yang terus hidup pada VPS atau kontainer kecil di belakang Cloudflare. Ini menggantikan jawaban "halaman jadi, tanpa VPS" untuk aplikasi support; situs utama tetap halaman statis di Hostinger. |
| Perubahan UX | Diterima: admin beberapa halaman yang dirender server, tanpa kompresi video di browser, ganti bahasa memuat ulang halaman. |
| Automasi Duoke | Tetap Python; tidak ditulis ulang. |
| Supabase | Pemulihan kuota dan proyek non-produksi direkomendasikan, tetapi keduanya tindakan pemilik pada akun Supabase dan belum dilakukan. |

Tafsiran agen (belum dikonfirmasi): jawaban itu mengizinkan penulisan kode S4–S7 di ruang kerja. Ia tidak mengizinkan pembelian atau penyiapan server, perubahan DNS atau Cloudflare, pemulihan Supabase, peralihan rute (S8), commit, atau deployment; masing-masing butuh perintah tersendiri.

<a id="rust-round-4"></a>
## Support S4–S7 dalam Rust (18 November 2026, diverifikasi lokal terhadap Supabase tiruan)

Dikerjakan lewat router atas keputusan di [bagian sebelumnya](#rust-round-3): rencana oleh `brainstormer` (Fable 5.2, dengan opini kedua Codex), kode oleh agen Claude Sonnet dalam gelombang paralel dengan aturan satu berkas satu pemilik, tinjauan keamanan ganda (Claude Sonnet dan Codex `gpt-6-astra`, baca-saja) pada dua titik. `gpt-6.1-sol` dan `gpt-6.1-terra` ditolak akun, sehingga Codex selalu jatuh ke `gpt-6-astra`.

Aplikasi Next.js di `src/` tidak diubah sama sekali dan tetap yang melayani produksi. Tidak ada commit, push, deployment, perubahan hosting, atau pembacaan Supabase produksi.

### Yang ada sekarang

| Crate | Isi |
| --- | --- |
| `sp-http` | Tipe permintaan dan jawaban, form, cookie, multipart yang mengalir ke berkas sementara, gerbang origin, gerbang unggahan (global dan per alamat), laju minimum |
| `sp-web` | Dokumen, header, footer, pemilih bahasa, komponen, ikon, kamus ID/EN (181 teks per bahasa), kerangka admin, aset tertanam |
| `sp-media` | Deteksi kontainer video, pemeriksa video lewat `ffmpeg`, pratinjau MP4, bingkai thumbnail, pengendus tipe berkas, pengecil gambar |
| `sp-catalog` | Beranda, bantuan produk; admin produk (daftar, editor, gambar, video, QR), pengaturan, persistensi katalog |
| `sp-service-center` | Direktori publik; admin CRUD dan impor Google Maps |
| `sp-care` | GascompCare anggota (login, ganti sandi, keluar); admin anggota, cakupan, klaim |
| `sp-warranty` | Formulir dan pengiriman klaim; admin tiket, ekspor CSV, lampiran, pratinjau video |
| `sp-care-direct` | Lapor Kendala dua langkah dan pengiriman; admin laporan dan video |
| `sp-admin` | Login dan keluar admin, ringkasan, layar Resolution, inbox lead, status asisten |
| `sp-server` (`gs-support`) | Registri rute dengan saklar `GS_SUPPORT_ROUTES`, penjaga sesi, CSP, proxy ke Node, batas koneksi, `--check-config` |
| `sp-testkit` | Supabase tiruan di memori dan lewat HTTP (`mock-supabase-http`), emulasi RPC `care_*` dan trigger garansi, pembanding isi HTML |

Semua rute baru mati secara bawaan dan diteruskan ke aplikasi Node. Dari 35 rute Next, 16 dimiliki slice Rust, 12 oleh tiga grup API lama, dan 7 (API JSON milik admin Next) diteruskan sampai admin Next dihapus.

Acuan: 54 keadaan halaman × 2 bahasa direkam dari aplikasi Next yang dibangun di salinan kerja tanpa `.env*` dan membaca Supabase tiruan (`rust/fixtures/support/reference-next/`, 0 permintaan ke host selain loopback). Halaman publik Rust dibandingkan isinya terhadap acuan itu; layar admin dibandingkan sebagai inventaris isi karena admin Next adalah satu halaman bertab.

### Hasil yang benar-benar dijalankan agen utama pada akhir putaran

- `cargo fmt --all --check` bersih; `cargo clippy --workspace --all-targets -- -D warnings` bersih, juga dengan `--features sp-server/supabase-store,sp-mail/smtp`.
- `cargo test --workspace`: 1.887 lulus, 0 gagal, 1 diabaikan (alat bantu debug `dump_all_states`), dijalankan ulang 19 November 2026 sesudah dependensi khusus tes ditambahkan. Angka 18 November adalah 1.888: 37 tes klaim garansi kini ikut berjalan, dan 38 tes pembanding HTML milik `sp-testkit` tidak lagi terhitung tiga kali (dulu ikut terkompilasi ke dua berkas tes `sp-admin` lewat `#[path]`). 26 crate; crate `sp-*` sekitar 57.600 baris kode dan 64.700 baris tes.
- Tidak ada `maud::PreEscaped` maupun `unsafe` di `rust/crates/sp-*/src`. Tidak ada berkas di `src/`, `scripts/`, `supabase/`, `.github/`, `public/`, `tests/`, `package.json`, atau crate `gs-*` yang berubah selama putaran ini (diperiksa dengan `find -newer`).
- `gs-support` dijalankan terhadap `mock-supabase-http` dengan semua rute menyala, lalu 19 halaman (8 publik, 11 admin) dipotret pada 1440 dan 390 piksel: semua status sesuai, tanpa luapan horizontal, satu `h1` per halaman, tanpa galat skrip. Beranda Rust setinggi 3.749 piksel, acuan Next 3.748. Yang dilihat agen: beranda, daftar produk admin, formulir klaim ponsel. Server dan tiruan dihentikan sesudahnya; pratinjau pemilik di 3100 dan 3250 tidak disentuh.
- Sisi JavaScript sesudah putaran ini: `npm run lint` 0 temuan (sesudah `rust/target/**` dan `rust/assets/support/vendor/**` dikecualikan di `eslint.config.mjs` dan variabel tak terpakai di skrip `rust/fixtures/support/gen/` dirapikan; tiga berkas vektor yang skripnya disentuh dibangkitkan ulang dengan hasil identik), `npm run typecheck` bersih, `npm run test` 379 tes (371 lulus, 8 dilewati). `npm run build` dan Playwright tidak dijalankan ulang karena `src/` tidak berubah.
- `GS_SUPPORT_ROUTES='-*'` terbukti mematikan semua rute (dipakai langkah 1 [prosedur peralihan](../procedures/support-rust-cutover.md)).

### Tinjauan keamanan dan perbaikannya

Dua putaran, masing-masing dua peninjau independen. Tidak ditemukan jalan masuk ke admin tanpa sesi, penyisipan skrip, pengalihan terbuka, penyisipan filter PostgREST, atau bocornya sandi sementara.

Diperbaiki dan diuji: unggahan Lapor Kendala yang bisa memenuhi disk (gerbang kini diambil sebelum body dibaca); header multipart tanpa batas (67 MB tertarik, kini paling banyak 64 KiB); slot klaim yang bisa ditahan empat koneksi lambat; izin scrypt yang lepas saat koneksi diputus; mode bawaan yang gagal terbuka (server kini menolak start); rantai `X-Forwarded-For` ke Node; lingkungan `ffmpeg` yang mewarisi rahasia; klaim GascompCare yang terhitung dua kali sesudah jawaban hilang; pembersihan yang menghapus media yang sudah dirujuk basis data; video draf yang tertinggal di bucket publik; batas login admin yang bisa dilewati lewat Server Action Next; pembatas login yang bisa mengunci pemilik; pratinjau video yang menumpuk; pengurai halaman Maps yang kuadratik dan bisa panik; lampiran bertipe tak dikenal yang tampil inline.

Kejujuran bukti: perbaikan GascompCare dan `sp-server` dibuktikan gagal-dulu (tes dijalankan terhadap kode lama). Perbaikan katalog (16 tes) dan service center serta login admin tidak dijalankan terhadap kode lama; agennya menyimpulkan dari membaca.

Sisa yang diketahui: inbox tiket dan ekspor memuat seluruh tabel ke memori (perilaku TS); simpan katalog tanpa transaksi dan tanpa kunci optimistis (perilaku TS); pembatas login admin hanya memperlambat bila alamat pengunjung tidak terbaca; bila tabel pembatas penuh oleh 4.096 alamat terblokir, klien baru ditolak 15 menit.

### Belum terbukti

- Apa pun terhadap Supabase yang sebenarnya (RLS, trigger, Storage, RPC, 402, 416). Semua bukti memakai tiruan.
- `ffmpeg` yang sebenarnya: tidak terpasang di mesin kerja. Verifikasi video, pratinjau, dan thumbnail hanya diuji dengan pengganti.
- Penangan `Slice::handle` crate fitur selain `sp-warranty` diuji lewat `sp-server`, bukan di crate-nya.
- Impor Google Maps, SMTP, dan Turnstile yang sebenarnya; perilaku di belakang Cloudflare; beban.
- Tampilan dengan data nyata dan persetujuan visual pemilik. Rekaman acuan `service-center.error` menampilkan direktori kosong padahal kode TS menampilkan galat (kemungkinan cache saat merekam); Rust mengikuti kode TS.

### Perbedaan dari aplikasi Next yang menunggu persetujuan pemilik

Diusulkan oleh pekerjaan ini, belum menjadi keputusan produk:

- Admin beberapa halaman; tiap formulir langsung menyimpan (tanpa Save/Cancel bertahap); hapus dan arsip lewat konfirmasi dua langkah; status tiket dan laporan disimpan lewat tombol.
- `/produk/<slug>` tak dikenal menjawab 404 dengan isi yang sama (Next: 200).
- Halaman konfirmasi `…/terkirim` menggantikan pengalihan otomatis ke WhatsApp sesudah klaim dan laporan.
- Tanpa kompresi video di browser; ganti bahasa memuat ulang halaman; panel asisten Siska tidak ada.
- Thumbnail video dan pengecilan gambar dibuat server (gambar bisa JPEG atau PNG); thumbnail dipilih saat unggah.
- Admin service center tanpa peta pemilih titik; admin Lapor Kendala tanpa pencarian dan filter status; hapus massal anggota tanpa "pilih semua".
- Formulir klaim memakai dua isian dengan saran produk (`datalist`), bukan kotak pencarian berskrip.
- Batas panjang baru di admin produk (misalnya nama 200 karakter) dan batas baru pada unggahan (2 unggahan bersamaan per alamat, laju minimum 8 KiB/s sesudah 30 detik).
- Sejumlah teks baru yang tidak ada di kamus TS (pesan galat unggahan, pemberitahuan simpan, label tombol, pengingat memilih ulang berkas).
- Harga beli berisi pecahan dipotong di Rust.

<a id="rust-round-5"></a>
## Putaran 19 November 2026: dependensi khusus tes dan pratinjau support Rust

Sumber: jawaban pemilik "boleh, nyalakan pratinjau Rust support" atas pertanyaan izin di putaran sebelumnya.

- **Dependensi khusus tes (diverifikasi).** `sp-auth` ditambahkan ke `[dev-dependencies]` `sp-warranty`; gerbang `cfg(claim_env_tests)` dihapus dari `claim_flows`, `claim_gate`, dan `claim_vectors`, sehingga 37 tesnya berjalan di repo (27 + 5 + 5, semua lulus). `sp-testkit` ditambahkan ke `[dev-dependencies]` `sp-admin`; `core_o5.rs` dan `screens_o5.rs` memakai `sp_testkit::html` dan tidak lagi mengompilasi sumbernya lewat `#[path]`. `sp-catalog`, `sp-care-direct`, dan `sp-service-center` tidak diubah karena belum ada tes yang membutuhkannya. Hanya pengujian yang berubah, bukan kode program. `cargo fmt --all --check`, `cargo clippy --workspace --all-targets -- -D warnings`, dan `cargo test --workspace` (1.887 lulus, 0 gagal, 1 diabaikan) dijalankan sesudahnya.
- **Pratinjau lokal `gs-support` (bukan deployment).** Berjalan di `http://localhost:3300/` (jaringan lokal: port 3300 pada alamat mesin kerja) dengan semua rute menyala, terhadap `mock-supabase-http` berisi data contoh sintetis (`rust/fixtures/support/seed/demo.json`), tanpa `--upstream`, `GS_SUPPORT_ENV=development`, `GS_SUPPORT_CSP=off`. Tidak ada data pelanggan dan tidak ada sambungan ke Supabase produksi. Mock hanya mendengarkan di loopback (port 3262); penerus kecil hanya-baca di port 3263 membuka objek Storage publik supaya gambar tampil di perangkat lain. Berkas pratinjau (salinan biner, seed, `start.sh`) semula ada di folder sementara sesi dan hilang saat mesin dinyalakan ulang pada 19 November 2026; sejak itu berada di `rust/target/preview/` (diabaikan Git, hilang bila `cargo clean`). `rust/target/preview/start.sh` membangun ulang situs utama dan menyalakan kedua pratinjau Rust (3250 dan 3300); pratinjau support lama (Next, 3100) tidak dinyalakan lagi sesudah mesin dinyalakan ulang. Diperiksa lewat alamat jaringan lokal: halaman publik menjawab 200, login admin dan lima layar admin jalan. Unggahan video ditolak di pratinjau karena `ffmpeg` belum terpasang. Pratinjau support lama (Next, port 3100) dan situs utama (port 3250) tidak diubah.
- **Banner hero beranda situs utama (diverifikasi lokal, belum disetujui tampilannya).** Atas permintaan pemilik "terapkan ini ke hero image" dengan berkas `Banner Web.png`, hero beranda memakai foto banner itu; keputusan dan rinciannya di [spesifikasi situs utama](../../product/features/main-site.md#home-hero-banner). Yang dijalankan agen utama: `cargo fmt --all --check` dan `cargo clippy --workspace --all-targets -- -D warnings` bersih; `cargo test --workspace` 1.887 lulus, 0 gagal, 1 diabaikan; terhadap `gs-site serve` dengan build baru: `main-site:parity` 394/394, `main-site:hardening` 25/25, `main-site:test:browser` 120 lulus dan 8 dilewati (pemeriksaan "gambar lokal" di `tests-main-site/main-site.spec.ts` kini juga menerima `/assets/img/`). HTML emas beranda direkam ulang. Tes keluaran `gs-site` kini memeriksa bahwa setiap `src` di `/assets/` dan setiap entri `srcset` ada di keluaran; terbukti gagal bila satu berkas banner hilang. Percobaan pertama menaruh foto di kartu selebar kontainer; pemilik mengoreksi ("bukan full hero. tapi full main-landing-hero"), sehingga foto kini mengisi seluruh bagian hero dari tepi ke tepi, dan semua pemeriksaan di atas dijalankan ulang sesudah koreksi itu dengan hasil yang sama. Dipotret pada 390, 1100, 1200, 1366, 1440, 1920, 2560, dan 3440 px: tanpa luapan horizontal. Kontras teks putih di atas foto pada lebar 1200 sampai 3440 px: judul paling rendah 3,91:1 (teks besar, ambang 3:1), paragraf paling rendah 5,92:1 (ambang 4,5:1). Pratinjau situs utama di port 3250 dibangun ulang dengan banner. `Banner Web.png` di akar repo adalah berkas pemilik dan tidak diubah.
- **Kategori produk bulat, empat per baris (diverifikasi lokal).** Atas tangkapan layar beranotasi dari pemilik; keputusan di [spesifikasi situs utama](../../product/features/main-site.md#category-tiles-round). Perubahan di `rust/assets/sections.css` dan kelas tautan ubin di `gs-landing` (tanpa `fx-lift`). Dijalankan agen utama sesudahnya: `cargo fmt --all --check` dan clippy bersih; `cargo test --workspace` 1.887 lulus, 0 gagal, 1 diabaikan; `main-site:parity` 394/394; `main-site:hardening` 25/25; `main-site:test:browser` 120 lulus dan 8 dilewati; HTML emas direkam ulang. Bagian itu dipotret di beranda dan `/product/` pada 320, 390, 820, 1024, dan 1440 px: 14 kategori, 4 per baris (3 di bawah 680 px), tanpa luapan. Pratinjau port 3250 dibangun ulang.

## Perbedaan disengaja dari versi JavaScript

- Hanya bahasa Indonesia; pemilih bahasa di header tidak ada.
- Formulir tidak dirender (tahap 1); `/api/*` 404.
- Pencarian katalog berjalan di browser: `?q=` menyajikan halaman berisi semua butir dan `site.js` membuang yang tidak cocok. Tanpa skrip, semua butir tampil. Hasil pencarian tidak berpaginasi.
- `/gone` dan permukaan terblokir dijawab langsung 410/404 tanpa pengalihan garis miring lebih dulu.
- Halaman 404 memakai judul "Halaman tidak ditemukan | Gascomp Superlock".
- `/blog/page/2/?page=5` dialihkan ke `/blog/?page=2` (query bentrok dibuang).

## Belum terbukti

- Perilaku `.htaccess` di LiteSpeed Hostinger: `DirectorySlash Off`, `[R=404]`, `[G]` dengan `ErrorDocument 410`, `Header always set` pada jawaban galat, `E=`/`%{ENV:…}` (blok `/_p/` bergantung padanya; bila variabel tidak terbawa, paginasi dan pencarian bisa menjawab 404), dan `%1` di dalam uji `-f`. `/.htaccess` mungkin dijawab 403 oleh server, sedangkan pemeriksa pengerasan hanya menerima 404/410. Semua ini baru disimulasikan penafsir mod_rewrite mini di tes.
- Keluaran dibangun dengan `GASCOMP_MAIN_SITE_INDEXABLE` bawaan (false): `X-Robots-Tag: noindex, nofollow` ada di `.htaccess`. Saat peluncuran harus dibangun ulang dengan nilai `true`.
- Tombol WhatsApp tidak tampil sampai `GASCOMP_MAIN_SITE_WHATSAPP` diisi saat build.
- Persetujuan pemilik atas isi halaman landas (lihat serah terima JavaScript) dan atas perbedaan di atas.

## Tindakan selanjutnya

1. Bukti hosting (butuh otorisasi ulang MCP `hostinger` dan izin situs uji): unggah satu keluaran build ke docroot sendiri di luar `public_html/bantuan`, jalankan `main-site:hardening` dan `main-site:parity` terhadap host itu, perbaiki aturan yang tidak didukung.
2. Keputusan pemilik yang tertunda: persetujuan atas daftar perbedaan di [bagian S4–S7](#rust-round-4); pemasangan `ffmpeg` di mesin kerja.
3. S8 peralihan mengikuti [prosedur peralihan support](../procedures/support-rust-cutover.md): butuh server, pemulihan Supabase, proyek Supabase non-produksi, dan izin pemilik di tiap langkah. Kode Next, kode lead JavaScript, inbox admin, dan `send-notifications.mjs` baru dihapus sesudah langkah 10 prosedur itu.
4. Belum dikerjakan: tenggat kepala untuk permintaan lanjutan pada koneksi keep-alive (butuh `hyper-util` sebagai dependensi langsung); penguraian halaman Maps di `spawn_blocking`; pemindahan agregasi inbox tiket ke basis data.
5. Tes browser (`tests/`, `tests-main-site/`) tetap TypeScript karena Playwright; automasi Duoke tetap Python (keputusan pemilik); kelompok lain di `scripts/` belum dipindah.
6. Commit hanya atas permintaan pemilik. Seluruh pekerjaan Rust, penghapusan, dan dokumen ini baru ada di pohon kerja.
