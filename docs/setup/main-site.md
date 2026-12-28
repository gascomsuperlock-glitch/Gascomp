# Penyiapan migrasi situs utama

> Pembaruan 28 Desember 2026: alat situs utama ditulis ulang untuk Bun 1.5 di [`main-site/`](../../main-site/CONTEXT.md) dan `rust/` dihapus. Nama skrip npm `main-site:*` tidak berubah.
>
> Pembaruan 18 November 2026: implementasi Next.js/JavaScript situs utama dan skrip JavaScript-nya dihapus. `main-site:build` dan mode situs utama pada build Next.js sudah tidak ada; bagian di bawah yang menyebut keduanya tidak berlaku lagi. Arsip kode lama ada di `.data/main-site/archive/main-site-js-20261118.tar.gz`.

[Spesifikasi](../product/features/main-site.md) · [Serah terima alat Bun](../work/handoffs/handoff-bun-rewrite-complete-v1.md) · [Serah terima migrasi](../work/handoffs/handoff-php-javascript-active-v2.md)

## Lingkungan dan data

Pipeline dan pembangkit situs utama membutuhkan Bun 1.5 (`~/.bun/bin`; awali dengan `export PATH="$HOME/.bun/bin:$PATH"` bila `bun` tidak ditemukan) dan `node_modules` proyek (`parse5`, `sharp`). Versi Bun lain ditolak agar keluaran tidak berubah diam-diam. Skripnya memakai `--no-env-file`, jadi variabel di bawah harus diberikan lewat lingkungan shell, bukan `.env.local`. Node dengan Next.js 16.4.2 hanya diperlukan untuk aplikasi support, inbox lead, dan `main-site:test:browser` (Playwright). Jangan menjalankan alat glob/build dengan pola tidak tepercaya; audit alat pengembangan masih memiliki temuan `braces`.

Konfigurasi tersedia pada `.env.example`. Jangan menyimpan rahasia di Markdown atau Git. Pada aplikasi Next.js, `GASCOMP_MAIN_SITE_ENABLED` kini hanya membuka API lead (`/api/main-site/leads`); aplikasi bantuan mempertahankan nilai false. Pilih deployment terpisah untuk situs utama setelah meninjau topologi hosting; jangan mengganti atau menghapus docroot support/bantuan.

- `GASCOMP_MAIN_SITE_ORIGIN`: origin HTTPS final, tanpa path/query. HTTP hanya diterima untuk loopback lokal.
- `GASCOMP_MAIN_SITE_DATA_DIR`: direktori absolut persisten berisi `release.json` dan `media/`. Bawaan lokal adalah `.data/main-site`. Lokasi ini harus berada di luar direktori statis publik, dicadangkan, dan dipertahankan saat deployment.
- `GASCOMP_MAIN_SITE_INDEXABLE`: bawaan `false`; hanya `true` yang menghapus `X-Robots-Tag: noindex, nofollow` dan membuka robots. Ubah hanya atas keputusan cutover pemilik.
- `GASCOMP_MAIN_SITE_LEADS_ENABLED`: bawaan `false`; membaca saat build dan runtime. Selama `false`, formulir tidak tampil dan endpoint gagal tertutup.
- `GASCOMP_MAIN_SITE_WHATSAPP`: nomor pemesanan; belum ditetapkan pemilik. Jangan menulis nomor di dokumen atau Git.
- `GASCOMP_MAIN_SITE_PREVIEW_ENABLED` dihapus bersama halaman pratinjau admin `/admin/main-site` pada 18 November 2026.
- `GASCOMP_TURNSTILE_SITE_KEY` dan `GASCOMP_TURNSTILE_SECRET_KEY`: konfigurasi provider untuk hostname final. Kunci rahasia hanya berada di server.
- Konfigurasi Supabase mengikuti penyiapan yang sudah ada. Migrasi `202612280001_main_site_leads.sql` harus diterapkan melalui alur rilis yang diotorisasi sebelum formulir digunakan. File lokal bukan bukti migrasi produksi.

<a id="export-and-review"></a>
## Ekspor, triage, dan persetujuan

Semua perintah dijalankan dari akar proyek dan menulis ke `.data/main-site` (privat, tidak masuk Git). Tanpa `--write`, perintah hanya dry run.

1. Ekspor v2, baca-saja terhadap situs live (halaman, artikel, kategori artikel, produk, dan CPT `panduan` lewat `rest_base` dari `/wp-json/wp/v2/types`, dengan jeda 2 detik antar permintaan):

   ```bash
   npm run main-site:export
   npm run main-site:export -- --write
   ```

2. Triage otomatis menulis keputusan per catatan (`keep`/`drop` dengan alasan, aturan, dan digest):

   ```bash
   npm run main-site:triage
   npm run main-site:triage -- --write
   ```

3. Tinjauan agen: tulis `review.agent.json` berisi keputusan untuk catatan yang tidak dapat diputuskan otomatis (termasuk `keepNodes` bila halaman perlu dikurasi), lalu gabungkan:

   ```bash
   npm run main-site:triage -- --finalize
   npm run main-site:triage -- --finalize --replace
   ```

   `--replace` diperlukan bila `review.json` sudah ada. `--write` dan `--finalize` tidak boleh digabung. Keputusan dengan digest yang sudah berubah ditolak; jalankan `--write` ulang.
4. Ringkasan untuk pemilik: `.data/main-site/review-summary.md`, memuat digest `review.json`. Pemilik membaca dan menyetujui ringkasan itu; agen tidak boleh menganggap persetujuan tanpa kata-kata pemilik.
5. Catat persetujuan, terikat pada digest:

   ```bash
   npm run main-site:approve -- --digest <sha256> --quote "<kata-kata pemilik>" [--replace]
   ```

6. Rilis: dry run dahulu, lalu tulis. Perintah menolak bila `approval.json` tidak cocok dengan digest `review.json`. Dengan `--write` media diunduh dari situs live (satu per detik, dapat dilanjutkan bila terputus), dan `release.json` diganti atomik hanya setelah semuanya berhasil. Gambar sumber yang melampaui batas ukuran atau sudah tidak ada di sumber (301, 302, 303, 307, 308, 404, atau 410; redirect tidak pernah diikuti) dilewati dan dicatat di `media-skipped.json`; koneksi putus dicoba ulang dua kali berjeda 5 detik, dan kegagalan lain membatalkan rilis dengan pesan yang menyebut path gambar. Gambar yang sudah diunduh dicatat di `media-cache.json` sehingga proses dapat dilanjutkan:

   ```bash
   npm run main-site:release
   npm run main-site:release -- --write
   ```

   `--review-template` membuat templat tinjauan lama dan tidak dipakai pada alur triage. Perintah rilis tidak melakukan deployment. Per 17 November 2026 langkah 4 sampai 6 sudah dilakukan secara lokal: pemilik menyetujui digest, dan `release.json` nyata beserta `media/` ada di `.data/main-site` (333 catatan; 380 gambar terpetakan, 177 dilewati dan tercatat di `media-skipped.json`). Berkas itu belum di-deploy dan harus diunggah apa adanya, bukan dibangun ulang di server.

Jangan menganggap konten aman hanya karena skrip sudah dibuang: artikel spam, placeholder, klaim produk, dan terjemahan tetap perlu ditinjau. Jangan kirim tangkapan layar berisi spam sebagai desain akhir.

## Buku besar dan REA

REA (skill `reverse-engineer-anything`) dipakai untuk mencocokkan isi dan URL situs live, bukan tampilan. CLI `rea` 6.9.0 membutuhkan Node di atas versi sistem pada 17 November 2026, sehingga dijalankan lewat:

```bash
npx -y -p node@26.13.1 -p rea-agents@latest rea ...
```

Node 26.13.1 hanya berada di cache npx dan Node sistem tidak diubah. Server MCP REA tidak dipasang. Capture memakai `capture-browser-scenario` mode launch (Chromium Playwright), satu halaman per run dengan jeda 10 detik; hentikan pada respons 429 pertama. Bukti disimpan di `.data/main-site/rea/` (capture halaman live; privat, tidak masuk Git). `/dll/` sengaja tidak di-capture karena dialihkan ke aplikasi support. Batas bukti: observasi satu replay terkontrol, bukan keadaan aplikasi saat ini.

Buku besar paritas dibangun dari capture REA dan ekspor REST:

```bash
npm run main-site:ledger
npm run main-site:ledger -- --write
```

Hasilnya `.data/main-site/ledger.json`; baris REST diberi label "not REA Evidence".

Folder bukti REA lain di `.data/main-site/`:

- `rea/image-survey/`: survei gambar (skenario `request` HEAD, satu per detik). Dipisah dari `rea/` karena `main-site:ledger` membaca semua `*.json` tingkat atas di `rea/` sebagai capture halaman.
- `rea-local/`: capture build lokal (situs baru) beserta hasil `compare-web-captures` (`compare-*.json`). Jangan menaruhnya di `rea/` agar tidak tercampur dengan capture live di buku besar.

## Fixture, build, dan pemeriksaan

```bash
npm run lint
npm run typecheck
npm run test
npm run main-site:test
npm run main-site:fixture -- --out /path/absolut/fixture [--replace]
npm run main-site:site -- build --data /path/absolut/fixture --out /path/absolut/keluaran
npm run main-site:site -- serve --dir /path/absolut/keluaran --port 3200
npm run main-site:test:browser
npm run main-site:parity -- --base http://127.0.0.1:3200 [--limit N] [--only rea|rest] [--report <file>]
npm run main-site:hardening -- --base http://127.0.0.1:3200 [--allow-host <host>] [--report <file>]
npm run main-site:verify -- --reference <dir> --actual <dir>
```

`main-site:fixture` membuat rilis sintetis (bukan rilis nyata; jangan disalin menjadi rilis) pada direktori absolut. `main-site:site` menerima `build` dan `serve`. `main-site:verify` membandingkan dua keluaran per bita. Server `serve` hanya melayani keluaran statis hasil `build`.

Spec Playwright (`playwright.main-site.config.ts`, direktori `tests-main-site`) berjalan pada desktop 1440 x 900 dan ponsel 390 x 844; `MAIN_SITE_BASE_URL` mengganti basis bawaan `http://127.0.0.1:3200`. `main-site:parity` dan `main-site:hardening` memakai aturan host yang sama: `127.0.0.1` dan `localhost` selalu boleh; `gascompsuperlock.com`, `www.`, `support.`, dan `bantuan.` selalu ditolak walau dengan `--allow-host`; host lain, misalnya `uji.gascompsuperlock.com`, hanya diterima dengan `--allow-host` yang persis sama, dan gunakan flag itu secara sadar dan pelan.

`main-site:hardening` adalah pemeriksaan baca-saja pengganti `cleanup.php` dan `maintenance.php` (bukan operasi pembersihan): 25 probe berkas dump, arsip, backdoor, `wp-config.php`, `xmlrpc.php`, log plugin, listing uploads, PHP di uploads, berkas titik, serta permukaan admin dan API saat leads mati harus menjawab 404 atau 410 tanpa `Location` ke origin lain, dan `/` harus 200 dengan empat header keamanan. Pemeriksa membaca `GASCOMP_MAIN_SITE_LEADS_ENABLED` dari lingkungan; samakan nilainya dengan target. Ia mengikuti satu lompatan garis-miring-akhir milik situs sendiri dan tidak mengunduh isi respons.

Pemeriksaan Next.js untuk aplikasi support (`npm run build`) berdiri sendiri; build itu tidak lagi memuat rute situs utama.

Periksa beranda, katalog `/product/`, daftar panduan `/panduan-instalasi/`, produk, kategori artikel, artikel, kontak/reseller, kebijakan, sitemap, robots, URL gambar lama, dan pengalihan `/dll`.

## Inbox dan email

Inbox: `/admin/main-site/inbox`. Tidak ada kiriman yang dapat dibaca melalui endpoint publik. Status dapat diubah oleh admin. Tanpa database/Turnstile yang terkonfigurasi, aplikasi menampilkan atau mengembalikan ketidaktersediaan; jangan mengklaim pengiriman berhasil.

Konfigurasi notifikasi opsional: `GASCOMP_SMTP_HOST`, `GASCOMP_SMTP_USERNAME`, `GASCOMP_SMTP_PASSWORD`, `GASCOMP_MAIN_SITE_NOTIFY_FROM`, dan `GASCOMP_MAIN_SITE_NOTIFY_TO`. Alamat penerima tunggal harus menjadi mailbox admin yang sah. SMTP memerlukan TLS pada port 465.

```bash
node scripts/main-site/send-notifications.mjs
```

Perintah tersebut membaca jumlah antrean saja. Varian `--send` benar-benar mengirim email dan hanya dijalankan ketika pengiriman diotorisasi. Penjadwalan pekerja, mailbox penerima, retensi, cadangan, dan pengiriman nyata belum diverifikasi. Lease database berakhir setelah 15 menit jika pekerja gagal; jangan menghapus kiriman untuk memulihkan antrean.

## Batas kesiapan

Akses WordPress/Hostinger terautentikasi diperlukan untuk mencocokkan inventaris lengkap, konfigurasi lama, dan keamanan server. Pemindahan konten privat, penghapusan WordPress, perubahan DNS/docroot, migrasi produksi, dan deployment adalah tindakan terpisah. Aktivasi mengikuti [prosedur aktivasi situs utama](../work/procedures/main-site-activation.md) (diusulkan, belum pernah dijalankan), dan rilis `support` mengikuti [prosedur Hostinger](../work/procedures/hostinger-deployment.md); keduanya wajib membuktikan penanda live, bukan hanya build lokal.
