# Serah terima migrasi situs utama ke JavaScript

Diperbarui: 2026-11-17
Status: Dalam pengerjaan

Catatan ini menggantikan [catatan v1 yang terhambat](_archive/handoff-php-javascript-blocked-v1.md) karena tujuan diganti oleh permintaan pemilik 17 November 2026.

## Tujuan

Menyiapkan situs `https://gascompsuperlock.com/` dalam kode repo ini sehingga dapat diaktifkan tanpa WordPress, tanpa mengubah apa pun pada `support.gascompsuperlock.com`. Permintaan pemilik 17 November 2026 (kutipan persis): "Gunakan Skill REA, Ini website yang punya domainnya support.gascompsuperlock.com jangan di ubah apapun... Saya ingin website yang https://gascompsuperlock.com/ nya. kita code disini supaya bisa kita aktifkan tanpa wordpress". Ini permintaan baru yang membuka kembali migrasi setelah "koreksi target" 23 Oktober 2026.

Hasil yang dituju pada sesi ini: kode, konten rilis, dan verifikasi lokal sampai siap aktivasi, ditambah prosedur aktivasi tertulis. Per 17 November 2026 kode dan verifikasi lokal selesai, prosedur aktivasi tertulis, pemilik menyetujui ringkasan konten, dan `release.json` nyata dibuat secara lokal. Deployment dan pemindahan domain adalah langkah terpisah yang membutuhkan izin pemilik lagi. Keputusan produk berada di [spesifikasi pemilik](../../product/features/main-site.md#decision-2026-11-17), bukan di catatan ini.

## Bukti saat ini

Dibedakan menurut tingkat: diimplementasikan (ada di kode, belum di-commit), diverifikasi lokal (dijalankan 17 November 2026), belum diverifikasi, dan menunggu pemilik. Fakta di bawah berasal dari orchestrator sesi ini; cocokkan dengan `git status` dan kode sebelum dipakai.

### Dasar keputusan

- Pemilik menjawab empat pertanyaan dengan memilih opsi: tampilan "Pakai desain di branch"; checkout "Checkout menyusul"; konten "Agen menilai, saya setujui"; hosting "Hostinger, website terpisah". Pemilik lalu menyetujui rencana kerja. Alasan tidak dinyatakan pemilik selain yang tertulis pada pilihan itu.
- Dari catatan v1 yang masih relevan (pengamatan 23 Oktober 2026, belum diperiksa ulang): inventaris terautentikasi memuat 50 produk (42 `external`, 8 `simple`), dan hanya produk 7266 `simple` yang berharga serta `is_purchasable`. Tarif ongkir semua zona, rekening bank, dan instruksi transfer belum terbaca. Situs utama WordPress memakai `public_html`, sedangkan `support` dan `bantuan` berbagi satu docroot `public_html/bantuan` dengan Node 22; direktori `public_html` memuat `bantuan`, `GC-technology`, dan `zengxin-technology`. Topologi harus diperiksa ulang sebelum tindakan hosting apa pun. Server MCP `hostinger` memerlukan otorisasi ulang di sesi interaktif.
- Commit sebelumnya di branch `feat/main-site-javascript-migration`: `043b95e` (migrasi JavaScript situs utama dan inbox terlindungi), `e491fe2` (tautan pembelian marketplace tervalidasi). Branch memuat banyak perubahan pemilik yang belum di-commit; jangan memakai `git add -A`, stash, atau restore.

### Diimplementasikan (kode belum di-commit, belum di-deploy)

- Kontrak data `version: 2` di `src/features/main-site/model/types.ts`, termasuk `ReviewDecision.keepNodes` (indeks simpul tingkat atas yang diterbitkan pada keputusan `keep`; membuang blok placeholder atau promosi halaman lama; divalidasi `curateRecord` di `model/release.mjs`).
- Routing mode utama (`next.config.ts`, `model/routes.ts`, `src/app/site-gone/`): `trailingSlash: true` dan `htmlLimitedBots` hanya di mode utama; tabel redirect statis; 410 untuk `/wp-admin/*`, `/wp-login.php`, `*.php`, `/wp-json/*`, `/wp-includes/*`; 404 untuk `/admin/*`, `/api/*`, `/warranty/*`, `/care-direct/*` (kecuali rute leads bila `GASCOMP_MAIN_SITE_LEADS_ENABLED=true` saat build); `www` ke apex; `X-Robots-Tag: noindex, nofollow` kecuali `GASCOMP_MAIN_SITE_INDEXABLE=true` (header tidak terkirim pada respons 3xx).
- Server: `loadMainSiteIndex()` ber-cache dengan validasi v2, bahasa bawaan `id` lewat cookie saja, sitemap dengan `lastmod`, robots mengikuti flag indexable, leads gagal tertutup saat flag mati, fallback ukuran `-WxH`/`-scaled` untuk URL unggahan lama.
- UI: katalog `/product/`, daftar panduan `/panduan-instalasi/`, kategori artikel, detail produk dengan aturan CTA generik (produk `external` memakai tombol marketplace tervalidasi tanpa harga; `simple` yang `purchasable` dan berharga memakai harga, tombol "Pesan lewat WhatsApp" bila `GASCOMP_MAIN_SITE_WHATSAPP` terisi, dan "Hubungi Kami"), saluran kontak tanpa formulir saat leads mati, Microdata Product/Article/BreadcrumbList, 404 khusus, `?p=`/`?page_id=` di beranda, deskripsi meta halaman memakai kalimat generik, paragraf kosong tidak dirender, `h1` isi lama diturunkan ke `h2`.
- Pipeline: `export-public.mjs` v2, `triage.mjs`, `record-approval.mjs`, `prepare-release.mjs` (menolak tanpa `approval.json` yang cocok dengan digest `review.json`; unduhan media dapat dilanjutkan, satu per detik), `build-ledger.mjs`, `parity-check.mjs`, `create-fixture.mjs`. Skrip npm: `main-site:export`, `main-site:triage`, `main-site:approve`, `main-site:release`, `main-site:ledger`, `main-site:parity`, `main-site:hardening`, `main-site:fixture`, `main-site:build`, `main-site:test:browser`. Env baru di `.env.example`: `GASCOMP_MAIN_SITE_INDEXABLE`, `GASCOMP_MAIN_SITE_LEADS_ENABLED`, `GASCOMP_MAIN_SITE_WHATSAPP`.
- Tiga potongan pipeline dikerjakan Codex lewat `codex-run.sh`, semuanya `ok` dengan fallback `gpt-6-astra` (`gpt-6.1-sol` ditolak akun). Review baca-saja kemudian dijalankan dua kali secara independen (Claude dan Codex `gpt-6-astra`). Keduanya tidak menemukan XSS, traversal, pelemahan endpoint formulir, atau perubahan perilaku mode default. Temuan yang diperbaiki pada hari yang sama: keputusan agen kini wajib menyertakan digest catatan yang ditinjau; excerpt catatan terkurasi dihitung ulang dari blok yang diterbitkan; `redirects` rilis didahulukan atas halaman bawaan; `/?p=<id tak dikenal>` menjawab 404; canonical halaman berpaginasi memuat `?page=N`; 404 di bawah `/site` pada mode default tidak lagi memakai tampilan situs utama; pemeriksa paritas menolak hostname bertitik di akhir; URL unggahan lama dengan `@` pada nama berkas kini terpetakan; nomor WhatsApp format lokal ditolak; validasi path rilis dan URL unduhan media diperketat. Temuan yang tidak diubah: sitemap dan validasi rilis tidak memeriksa apakah path catatan tertutup redirect statis; gerbangnya adalah `main-site:parity`, yang mewajibkan setiap path catatan menjawab 200.

### Konten dan REA

- CLI `rea` 6.9.0 dijalankan lewat `npx -y -p node@26.13.1 -p rea-agents@latest rea ...` karena Node sistem 26.8.1 di bawah syarat REA; Node 26.13.1 hanya berada di cache npx. Server MCP REA tidak dipasang. 38 capture `capture-browser-scenario` (mode launch, Chromium Playwright, satu halaman per run, jeda 10 detik, tanpa 429) berada di `.data/main-site/rea/` (privat, tidak masuk Git): beranda, 12 halaman, 14 templat, 11 probe redirect. `/dll/` sengaja tidak di-capture karena dialihkan ke aplikasi support. Batas bukti: observasi satu replay terkontrol, bukan keadaan aplikasi saat ini.
- Temuan REA: URL tak dikenal, `/promo/`, `/home/`, `/panduan/`, `/product/<slug>/`, `/?p=7266`, dan permalink bertanggal `/YYYY/MM/DD/<slug>/` di situs live semuanya 301 ke beranda; `/tag/*`, `/product-tag/*`, `/brand/*`, `/kategori/*`, `/shop/`, dan pagination `/page/N/` merender 200. Buku besar `.data/main-site/ledger.json`: 38 baris REA dan 356 baris REST (berlabel "not REA Evidence").
- Ekspor v2 live: 14 halaman, 280 artikel, 50 produk, 12 panduan (356 catatan); 42 produk punya `purchaseUrl`, satu `purchasable`; 91 artikel punya gambar; penolakan gambar tinggal 33 (27 same-host di luar `uploads` atau non-raster, sisanya host asing). Snapshot lama disimpan sebagai `.data/main-site/snapshot-v1-20261023.json` dan review lama sebagai `review-v1-20261023.json`.
- Triage: 309 keputusan otomatis dan 47 keputusan `agent-review`, total 356. Hasil 333 `keep` dan 23 `drop` (halaman 9/5, artikel 273/7, produk 50/0, panduan 1/11). Drop: 6 spam atau bahasa asing 2026 dan satu lumbung tautan spam 2022 (`/info-sepakbola-terbaru/`), 4 halaman duplikat (dialihkan), `/dll/` (alur support), 11 salinan placeholder panduan (dialihkan ke `/panduan-instalasi/`). Sembilan catatan dikurasi dengan `keepNodes`: `/`, `/product/`, `/panduan-instalasi/` (isi lama tidak diterbitkan), `/about-us/`, `/kontak/`, `/join-reseller/`, dan tiga artikel 2024 yang paragraf ajakan giveaway-nya dibuang.
- `review.json` digest sha256 `8b1ee3b2e95528f7d7cee4a27e437ca1c361f0bc0b59242699767c0d2f274f78`; ringkasan untuk pemilik di `.data/main-site/review-summary.md`.

### Persetujuan dan rilis nyata (lokal, belum di-deploy)

- Pemilik menyetujui ringkasan konten dengan balasan persis "Setuju" atas digest `review.json` `8b1ee3b2e95528f7d7cee4a27e437ca1c361f0bc0b59242699767c0d2f274f78`. Dicatat dengan `record-approval.mjs` ke `.data/main-site/approval.json`.
- `release.json` nyata ada di `.data/main-site/`: 333 catatan (halaman 9, artikel 273, produk 50, panduan 1), 8 path pensiun, 15 pengalihan, 557 gambar dirujuk. Sebanyak 380 gambar terpetakan ke media lokal (376 berkas WebP unik, sekitar puluhan MB) dan 177 dilewati serta dicatat di `media-skipped.json`: 8 melampaui 12 MB (banner GIF/PNG "bergabung" 13 sampai 52 MB) dan 169 sudah tidak ada di situs live (dijawab pengalihan).
- Perubahan pembuat rilis (pilihan implementasi agen, tercatat di [spesifikasi](../../product/features/main-site.md#review-and-media)): gambar di atas batas ukuran atau yang sudah tidak ada di sumber (301/302/303/307/308/404/410; redirect tidak pernah diikuti) dilewati dan dilaporkan; ukuran ditolak dari `Content-Length` sebelum isi dibaca; koneksi putus dicoba ulang dua kali berjeda 5 detik; kegagalan lain tetap membatalkan rilis dan galatnya menyebut path gambar.
- Bukti REA gambar: 42 berkas di `.data/main-site/rea/image-survey/` (skenario `request` HEAD, satu per detik): 48 gambar terperiksa, 8 di atas 12 MB, 40 pengalihan; survei dihentikan pada batas 40 run dan sisanya ditangani pembuat rilis. Folder dipisah dari `.data/main-site/rea/` karena `build-ledger.mjs` membaca semua `*.json` tingkat atas di `rea/` sebagai capture halaman.

### Konversi plugin PHP `gascomp-site-tools` (lokal)

- Diaudit lewat router: `brainstormer` (Fable 5.2) dengan opini kedua Codex `gpt-6-astra` (`CODEX_RESULT status=ok`); keduanya sepakat pada butir inti. Perilaku inti sudah berpadanan; lima kekurangan kecil dan satu skrip baru dikerjakan pada hari yang sama. Tabel padanan lengkap ada di [spesifikasi](../../product/features/main-site.md#php-plugin-equivalents).
- Penanda menu aktif (`aria-current="page"` dan kelas `is-active`) di nav desktop dan panel ponsel: `components/public-chrome.tsx`, `public-page.tsx`, `public.css`.
- Menu ponsel: Escape menutup dan mengembalikan fokus ke `summary`, menutup sesudah tautan dipilih, label "Buka menu" dan "Tutup menu"; tetap `<details>` native.
- Tanggal kartu sebagai `<time dateTime>`; empat gambar kartu pertama `loading="eager"`.
- Honeypot: kolom tersembunyi kini bernama `gst_ref`, `honeypotTripped` di `model/lead.mjs`; bot menerima jawaban sukses tanpa verifikasi maupun penyimpanan.
- Respons 410 diperluas di `GONE_SOURCES` (`model/routes.ts`): ekstensi mirip PHP, `/wp-content/{plugins,themes,mu-plugins,upgrade,cache}/*` dan berkas langsung di `/wp-content/`, berkas dump/cadangan, dan berkas titik. `/wp-content/uploads/*` gambar, `/main-media/*`, `/.well-known/*` tidak terkena.
- Aturan spam: `spam-slug` di `model/triage.mjs`, dan `normalizeHtml` di `model/content.mjs` membuang subpohon blok tersembunyi yang disuntikkan (dihitung `removed["hidden-injection"]`; catatannya menjadi `needs-agent`). Pada data sekarang 0 catatan terkena; triage ulang (dry run) memberi angka yang sama (302 `keep` otomatis, 10 `drop`, 44 perlu tinjauan), satu `drop` berpindah dari `spam-topic` ke `spam-slug`. `review.json` yang disetujui tidak diubah.
- Skrip baru `scripts/main-site/hardening-check.mjs` (`npm run main-site:hardening -- --base <url> [--allow-host <host>] [--report <file>]`): pemeriksaan baca-saja, 25 probe harus menjawab 404 atau 410 tanpa `Location` ke origin lain, dan `/` harus 200 dengan empat header keamanan.
- `parity-check.mjs`: `127.0.0.1` dan `localhost` selalu boleh; `gascompsuperlock.com`, `www.`, `support.`, `bantuan.` selalu ditolak walau dengan `--allow-host`; host lain hanya dengan `--allow-host` yang persis sama (sebelumnya semua subdomain ditolak sehingga perintah di prosedur aktivasi untuk `uji.gascompsuperlock.com` tidak dapat berjalan).
- `poweredByHeader: false` di mode utama (`next.config.ts`).
- Sengaja tidak diporting: operasi pembersihan WordPress, newsletter, countdown, unggahan formulir. Carousel testimoni belum dibawa dan menunggu jawaban pemilik.
- Bukti REA tambahan: lima capture situs baru dari build lokal di `.data/main-site/rea-local/` (`/`, `/kontak/`, `/join-reseller/`, `/product/`, `/panduan-instalasi/`) dengan skenario yang sama seperti capture live, plus lima hasil `compare-web-captures` (`compare-*.json`, status `changed` sebagaimana diharapkan). Halaman live memuat satu permintaan ke `cdn-reach.hostinger.com`, formulir POST ke `/wp-admin/admin-post.php`, formulir newsletter GET ke `/kontak/`, dan hanya header `content-security-policy`; halaman baru tidak membuat permintaan keluar origin, tidak punya formulir ke admin-post maupun newsletter (hanya formulir pencarian GET di katalog dan panduan), dan mengirim `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Content-Security-Policy`, `X-Robots-Tag`.

### Belum ada

- Situs uji, deployment, dan perubahan DNS/Cloudflare: belum ada, belum disentuh. Tidak ada commit, push, atau perubahan pada `support`, WordPress live, DNS, maupun folder `masalah/`.

## Pekerjaan dan keputusan yang tersisa

Fase 0 sampai 3 dari rencana kerja yang disetujui pemilik (`/Users/surya/.claude/plans/gunakan-skill-rea-ini-harmonic-curry.md`, di luar repo) telah dikerjakan secara lokal, termasuk persetujuan konten, `release.json` nyata, dan konversi plugin PHP. Yang tersisa dan menunggu pemilik:

1. Nomor WhatsApp pemesanan (env `GASCOMP_MAIN_SITE_WHATSAPP`); tanpa itu tombol WhatsApp tidak tampil.
2. Keputusan upgrade Next.js 16.4.2: pemberitahuan keamanan (`SecurityFatalError`, "affected by a known security vulnerability") menghentikan build pertama dan lulus saat diulang, di kedua mode. Upgrade tidak dijalankan karena mengubah dependensi aplikasi `support` dan tidak diminta pemilik; berdampak juga pada build `support`.
3. Empat testimoni lama: asli dan boleh tampil? Rekomendasi audit: jangan tampilkan sampai dikonfirmasi.
4. URL resmi media sosial dan halaman Syarat & Ketentuan untuk footer.
5. Log plugin di WordPress live: `cleanup.php` menulis daftar pengguna ke `/wp-content/gascomp-site-tools.log` di bawah web root. Belum diperiksa apakah dapat diakses publik (pemeriksaan butuh satu permintaan ke situs live dan izin pemilik). Rekomendasi: periksa dan hapus atau blokir lewat hosting.
6. Isi panduan `/panduan/superlock-grs01/` (hanya gambar) dan tanda `**` literal pada kebijakan privasi.
7. Izin membuat situs uji di Hostinger dan, terpisah, cutover. Langkah ada di [prosedur aktivasi](../procedures/main-site-activation.md) (tingkat bukti: diusulkan); server MCP `hostinger` perlu otorisasi ulang di sesi interaktif.

Tahap 2 (checkout, formulir dengan Supabase dan Turnstile nyata, terjemahan konten) tetap di luar cakupan tahap 1.

Ketidakpastian yang tetap: root direktori subdomain Hostinger, SSH/SFTP, batas aplikasi Node, konkurensi build antar-situs, paket Cloudflare untuk proxy apex, dan riwayat pembatas 429 CDN Hostinger harus dicek saat aktivasi. Belum diverifikasi: apa pun di Hostinger/Cloudflare, formulir dengan Supabase/Turnstile nyata, dan nomor WhatsApp nyata.

## Keputusan dan koreksi

### Keputusan 17 November 2026 (berlaku)

Ringkasan: tampilan memakai desain di branch; checkout bertahap (tahap 1 tanpa keranjang, produk 7266 memakai tombol pesan, checkout JavaScript di tahap 2 setelah pemilik memberi data rekening dan ongkir); konten dinilai agen per catatan dan pemilik menyetujui satu ringkasan, halaman tag dialihkan ke `/blog/`; hosting berupa website Node.js terpisah di Hostinger dengan docroot sendiri, WordPress tetap utuh, dan pemindahan domain utama adalah langkah terpisah dengan izin pemilik. Rincian, asumsi, dan penerimaan ada di [spesifikasi pemilik](../../product/features/main-site.md#decision-2026-11-17). Asumsi yang belum diputuskan pemilik (nomor WhatsApp, nama subdomain uji, mekanisme apex) tercatat di sana.

### Persetujuan ringkasan konten (17 November 2026)

Pemilik menyetujui ringkasan konten dengan balasan persis "Setuju" atas digest `review.json` `8b1ee3b2e95528f7d7cee4a27e437ca1c361f0bc0b59242699767c0d2f274f78`. Persetujuan dicatat dengan `record-approval.mjs` ke `.data/main-site/approval.json`, lalu `release.json` nyata dibuat secara lokal. Pemilik tidak menyatakan alasan tambahan. Persetujuan ini tidak mengizinkan deployment, situs uji, atau cutover.

### Permintaan konversi plugin PHP (17 November 2026)

Permintaan pemilik (kutipan persis): "Gunakan REA juga. syaa ingin mengganti bahasa pemrograman. jadi bahasa JavaScript.", lalu "jalan gunakan /router". Cakupan yang dipahami agen: memastikan perilaku plugin PHP `gascomp-site-tools` yang relevan bagi situs publik berpadanan di JavaScript, memakai bukti REA, dan mengerjakannya lewat router. Operasi pembersihan WordPress (hapus berkas/akun, `.htaccess`, cache), newsletter, countdown, dan unggahan formulir sengaja tidak diporting; sumber PHP di `masalah/` tidak diubah. Ini tafsiran agen atas permintaan itu, bukan penegasan pemilik; koreksi bila cakupannya berbeda.

### Keputusan 23 Oktober 2026 (riwayat)

Pemilik mengotorisasi implementasi penuh dan penggunaan Ruflo pada 23 Oktober 2026. Ruflo digunakan untuk pelacakan lintas sesi; tidak dianggap pengganti akses hosting. Pilihan agen dalam cakupan rekomendasi: mode deployment terpisah, rilis berbasis tinjauan, media lokal yang dikodekan ulang, penyimpanan privat Supabase, Turnstile, dan antrean SMTP. Pilihan tersebut adalah implementasi yang sudah diuji sebagian secara lokal, bukan konfigurasi produksi yang sudah diterima. Persyaratan permanen ada pada spesifikasi, bukan di catatan kemajuan ini.

### Koreksi target oleh pemilik (23 Oktober 2026; digantikan oleh permintaan 17 November 2026)

Pada 23 Oktober 2026 pemilik menegaskan aplikasi yang dimaksud adalah kode murni dan memilih `support.gascompsuperlock.com`. Migrasi WordPress di branch ini merupakan salah penetapan cakupan oleh agen dan tidak termasuk rilis support. Tugas Ruflo migrasi dibatalkan karena koreksi target, bukan dinyatakan selesai. Jangan melanjutkan migrasi atau checkout WordPress dari catatan ini tanpa permintaan baru. Rilis support dikerjakan pada worktree terpisah dari `origin/main` dan tidak membawa modul, SQL, ataupun dependensi khusus migrasi WordPress.

Penanda penggantian: paragraf di atas disalin utuh sebagai riwayat. Permintaan baru 17 November 2026 membuka kembali migrasi situs utama, sehingga larangan "Jangan melanjutkan migrasi atau checkout WordPress" tidak lagi berlaku untuk pekerjaan ini. Bagian yang tetap berlaku: `support.gascompsuperlock.com` tidak diubah, dan rilis support tidak membawa modul, SQL, atau dependensi khusus situs utama (build default tetap identik).

## Verifikasi

Dijalankan secara lokal pada 17 November 2026 oleh orchestrator sesudah semua perubahan (kode belum di-commit):

- `npm run lint`: 0 error, 2 peringatan lama. `npm run typecheck`: lulus. `npm run test` (setelah perbaikan review gelombang porting): 616 tes, 608 lulus, 8 dilewati, 0 gagal. Review ganda sesudahnya (Claude dan Codex `gpt-6-astra`, baca-saja) mempersempit perilaku ini: hanya tiga penanda dari PHP (kelas `so-news-block`, atribut `data-batch`, gaya `left:-9999px`) yang membuang subpohon; gaya penyembunyian umum (`display:none`, `visibility:hidden`, `font-size:0`, tinggi nol dengan `overflow:hidden`, posisi absolut jauh di luar layar) TIDAK membuang isi dan hanya dihitung sebagai `removed["hidden-style"]`, yang juga menjadikan catatan `needs-agent`. Bentuk jamak `slots`, `spins`, `bets` diperlakukan ambigu seperti bentuk tunggalnya. `/.well-known/*` dikecualikan dari pola 410 berkas cadangan, daftar arsip ditambah `.7z`, `.rar`, `.bz2`, pemeriksa pengerasan hanya memakai HEAD (jawaban 405 dilaporkan gagal, tanpa GET), dan `gc-technology.` serta `zengxin-technology.` masuk daftar host yang selalu ditolak. Temuan yang tidak diubah: titik terenkode (`%2e`) dan ekstensi ganda seperti `.php.jpg` tidak mendapat 410 dan jatuh ke 404 biasa; tidak ada yang dieksekusi atau disajikan.
- Build mode utama dan mode default lulus; keduanya masih berhenti sekali di `SecurityFatalError` Next.js 16.4.2 lalu lulus saat diulang.
- Dengan `release.json` nyata pada build lokal: `main-site:parity` 394 dari 394 (18 perbedaan disengaja terhadap situs live), `main-site:hardening` 25 dari 25, halaman produk memuat gambar dari `/main-media/` tanpa rujukan ke `wp-content` jarak jauh, produk 7266 menampilkan Rp350.000 dan tombol WhatsApp (dengan nomor uji tiruan lokal), tangkapan layar desktop dan ponsel tanpa overflow, `pageerror`, atau permintaan keluar origin.
- Playwright terhadap fixture: 70 lulus, 6 dilewati (khusus proyek desktop atau ponsel).
- Mode default: `routes-manifest.json` hanya berisi redirect host `bantuan`, `rewrites` kosong, dan `headers` hanya `/admin/main-site/:path*`; `/`, `/klaim-garansi`, `/service-center` menjawab 200, `/admin` 307, `/site` dan `/site-gone` 404. `.next` terakhir dalam mode default.

Belum diverifikasi: apa pun di Hostinger atau Cloudflare, perilaku pada deployment, build otomatis di CI/Hostinger, seluruh langkah [prosedur aktivasi](../procedures/main-site-activation.md), formulir dengan Supabase dan Turnstile nyata, dan nomor WhatsApp nyata. Hasil verifikasi 23 Oktober 2026 pada catatan v1 berlaku untuk kode saat itu dan tidak dipakai sebagai bukti untuk pekerjaan ini.

## Bagian halaman landas (2026-11-18, diverifikasi lokal, belum disetujui pemilik)

Pemicu: pemilik menilai pratinjau lokal "seperti ada yang kurang kalau menurut saya". Perbandingan tangkapan layar terhadap situs live menunjukkan lima halaman landas hanya membawa teks (beranda 2.719 px dan 10 gambar, live 4.731 px dan 27 gambar). Spesifikasi produk ada di [bagian halaman landas](../../product/features/main-site.md#landing-sections).

Yang dibangun: hero bergambar, kategori bergambar, sorotan Superlock GRS-01 Pro, pita "Rasakan Bedanya!", daftar dan kartu keuntungan reseller, kartu kontak, kepala katalog, dan footer gelap berkolom. `review.json` dan persetujuan konten tidak berubah (digest tetap `8b1ee3b2…4f78`).

File: `src/features/main-site/model/landing.mjs` (konten dan node sumber) beserta tesnya, `components/landing.tsx` dan `landing.css`, `components/public-page.tsx` dan `listing-view.tsx` (penyambungan), `components/public-chrome.tsx` dan `public.css` (footer), `scripts/main-site/prepare-release.mjs` dan `create-fixture.mjs` beserta tesnya, `tests-main-site/main-site.spec.ts` (blok `landing sections`), serta dokumen pemilik topik.

Hasil yang benar-benar dijalankan pada 18 November 2026:

- `npm run test`: 624 tes, 616 lulus, 8 dilewati, 0 gagal. `npm run lint`: 0 galat (2 peringatan lama di `masalah/`). `npx tsc --noEmit`: bersih.
- `main-site:release --write`: 333 catatan, 384 entri media (380 lama dan 4 gambar landas), 177 gambar dilewati seperti sebelumnya. Keempat gambar landas terpetakan ke `/main-media/`.
- Build mode utama dengan rilis nyata: `main-site:parity` 394/394, `main-site:hardening` 25/25.
- Playwright terhadap fixture, desktop 1440 dan ponsel 390: 110 lulus, 6 dilewati dengan `--workers=4`. Dengan jumlah pekerja bawaan dua tes ponsel kehabisan waktu 30 detik karena beban mesin dan lulus saat diulang.
- Tangkapan layar halaman penuh kelima halaman (desktop) dan tiga halaman (ponsel) diperiksa agen; beranda kini 5.307 px.
- Build mode bawaan dijalankan terakhir: manifest rute tetap (satu pengalihan host `bantuan`, tanpa rewrite), `/`, `/klaim-garansi`, `/service-center`, `/gascomp-care/login` 200, `/admin` 307, `/site` dan `/site-gone` 404.

Belum terpenuhi: persetujuan pemilik atas isi yang dipulihkan. Digest konten landas yang tercatat di `model/landing.test.mjs` adalah `78162dab…dd1e`; mengubah teks atau gambar landas menggagalkan tes itu sampai keputusan pemilik dicatat. Tidak ada commit dan tidak ada deployment. Server pratinjau lokal dimatikan atas permintaan pemilik.

## Tindakan selanjutnya

Tunggu keputusan pemilik pada tujuh butir di atas dan persetujuan atas isi halaman landas. Aktivasi (situs uji lalu cutover) hanya setelah izin eksplisit dan mengikuti [prosedur aktivasi](../procedures/main-site-activation.md): unggah `release.json` dan `media/` yang sudah disetujui apa adanya, jalankan `main-site:parity` dan `main-site:hardening` terhadap situs uji, dan perbarui catatan ini dengan hasil yang benar-benar dijalankan. Bila satu butir pemilik mengubah konten (misalnya testimoni atau isi panduan), `review.json` baru memerlukan persetujuan dan rilis baru.

## Referensi

- [Spesifikasi situs utama](../../product/features/main-site.md)
- [Penyiapan dan perintah](../../setup/main-site.md)
- [Konteks implementasi](../../../src/features/main-site/CONTEXT.md)
- Kontrak tipe v2: `src/features/main-site/model/types.ts` (dihapus 18 November 2026); penerusnya [`main-site/core/types.ts`](../../../main-site/core/types.ts)
- [Migrasi SQL](../../../supabase/migrations/202610230001_main_site_leads.sql)
- [Prosedur aktivasi situs utama](../procedures/main-site-activation.md)
- [Prosedur deployment Hostinger](../procedures/hostinger-deployment.md)
- Rencana kerja (di luar repo): `/Users/surya/.claude/plans/gunakan-skill-rea-ini-harmonic-curry.md`
- [Catatan v1 (digantikan)](_archive/handoff-php-javascript-blocked-v1.md)
