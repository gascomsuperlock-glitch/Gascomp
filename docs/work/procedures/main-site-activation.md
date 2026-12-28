<a id="main-site-activation-procedure"></a>
# Prosedur aktivasi situs utama

[Spesifikasi situs utama](../../product/features/main-site.md) · [Penyiapan lokal](../../setup/main-site.md) · [Prosedur deployment Hostinger](hostinger-deployment.md) · [Serah terima](../handoffs/handoff-php-javascript-active-v2.md) · [Indeks pekerjaan](../README.md)

> **Pembaruan 28 Desember 2026:** pembangkit, pipeline, dan pemeriksa situs utama kini berjalan di Bun 1.5 ([`main-site/`](../../../main-site/CONTEXT.md)), bukan Rust. Perintah npm di bawah tetap sama dan keluarannya identik; lihat [serah terima Bun](../handoffs/handoff-bun-rewrite-complete-v1.md).
>
> **Pembaruan 18 November 2026:** implementasi Next.js situs utama dihapus; situs utama kini hasil statis dari `gs-site build` (Rust), bukan aplikasi Node.js. Perintah yang berlaku: `npm run main-site:site -- build --data <dir> --out <dir>` dan `-- serve --dir <dir>`, pipeline lewat `main-site:export|triage|approve|release|fixture` (`gs-pipeline`), pemeriksa lewat `main-site:ledger|parity|hardening` (`gs-check`). Butir di bawah yang mengandaikan situs Node.js tidak berlaku lagi: website Node.js dan build Hostinger (tahap A langkah 2, 5 sebagian, 7), variabel `GASCOMP_MAIN_SITE_ENABLED` pada situs utama (kini hanya membuka API lead), prasyarat butir 4 (pemberitahuan keamanan Next.js untuk situs utama), dan baris kasus kegagalan `next build` serta "Mode utama tidak aktif". Topologi hosting untuk keluaran statis belum diputuskan; lihat [serah terima Rust](../handoffs/handoff-rust-rewrite-active-v2.md). Prosedur selebihnya (izin pemilik per tahap, bukti penanda live, larangan menyentuh `support`/`bantuan`) tetap berlaku.

<a id="trigger-and-scope"></a>
## Pemicu dan cakupan

Digunakan ketika pemilik meminta situs utama JavaScript (`gascompsuperlock.com`) diaktifkan: membuat situs uji di Hostinger (tahap A) atau memindahkan domain apex (tahap B). Permintaan status atau permintaan menulis kode saja tidak mengizinkan salah satu tahap. Setiap tahap membutuhkan izin eksplisit pemilik sendiri-sendiri; izin tahap A tidak berlaku untuk tahap B.

Prosedur ini berbeda dari [prosedur deployment Hostinger](hostinger-deployment.md), yang hanya mengurus `support.gascompsuperlock.com`. Aturan prosedur itu tetap berlaku selama tahap A dan B: `support` dan `bantuan` berbagi satu docroot dan tidak boleh disentuh.

Sumber persyaratan: [Hosting dan cutover](../../product/features/main-site.md#hosting-and-cutover) dan [Penerimaan tahap 1](../../product/features/main-site.md#acceptance-and-release-limits).

<a id="prerequisites"></a>
## Prasyarat

Semua butir harus terpenuhi sebelum tahap A dimulai.

1. Pemilik menyetujui ringkasan konten yang terikat pada digest `review.json` (lihat [penyiapan](../../setup/main-site.md#export-and-review)), dan `approval.json` dibuat lewat `npm run main-site:approve`.
2. `release.json` nyata dan `media/` dibuat lewat `npm run main-site:release -- --write`. Dry run lebih dulu. Per 17 November 2026 butir 1 dan 2 sudah ada secara lokal: pemilik menyetujui digest dengan balasan "Setuju", dan `release.json` nyata beserta `media/` ada di `.data/main-site` (333 catatan, 380 gambar terpetakan, 177 dilewati dan tercatat di `media-skipped.json`). Berkas itu harus diunggah apa adanya ke situs uji; jangan membangun ulang rilis di server, karena rilis membutuhkan akses ke situs live dan `approval.json` yang cocok. Bila konten berubah, digest baru memerlukan persetujuan baru.
3. Nomor WhatsApp pemesanan dikonfirmasi pemilik (nilai `GASCOMP_MAIN_SITE_WHATSAPP`). Jangan menyalin nomor ke dokumen.
4. Pemilik memutuskan soal pemberitahuan keamanan Next.js 16.4.2 (lihat [kasus kegagalan](#failure-cases)), atau menerima bahwa build pertama bisa perlu diulang.
5. Izin eksplisit pemilik untuk membuat situs uji. Izin terpisah untuk cutover.
6. Server MCP `hostinger` diotorisasi ulang oleh pemilik di sesi interaktif; sesi tanpa otorisasi tidak dapat menjalankan tahap A.

<a id="topology-that-must-not-be-guessed"></a>
## Topologi yang tidak boleh ditebak

Periksa ulang lewat API atau hPanel sebelum bertindak. Nilai di bawah berasal dari catatan sebelumnya, bukan dari pemeriksaan sesi ini.

| Fakta | Nilai terakhir yang diketahui | Status |
| --- | --- | --- |
| Situs apex | WordPress di `public_html` | Dari catatan 23 Oktober 2026; belum diperiksa ulang |
| Isi `public_html` | `bantuan`, `GC-technology`, `zengxin-technology` | Dari catatan 23 Oktober 2026; belum diperiksa ulang |
| `.htaccess` di `public_html` | Diwarisi oleh `bantuan`, `GC-technology`, dan `zengxin-technology` | Perlu diperiksa isinya sebelum tindakan apa pun |
| `support` dan `bantuan` | Satu docroot `public_html/bantuan`, satu aplikasi berjalan | Lihat [prosedur deployment](hostinger-deployment.md#topology-that-must-not-be-guessed) |
| Zona DNS | Cloudflare, di luar akun Hostinger | Pemilik yang mengubah record |

Hal yang belum diketahui dan harus dicek lebih dulu:

- Apakah subdomain baru mendapat root direktori sendiri di luar `public_html`.
- Apakah tersedia SSH/SFTP atau API berkas untuk mengunggah `release.json` dan `media/` ke direktori persisten.
- Batas jumlah aplikasi Node.js pada paket dan versi Node yang tersedia (Node hosting harus diuji; lokal memakai Node 26.8.1).
- Apakah build pada situs berbeda di akun yang sama dapat berjalan bersamaan tanpa saling menggagalkan.
- Apakah paket Cloudflare pemilik mendukung Worker atau aturan route untuk tahap B.
- Riwayat pembatas laju (429) pada CDN Hostinger terhadap permintaan beruntun; relevan untuk pemeriksaan paritas.

<a id="stage-a"></a>
## Tahap A: situs uji di Hostinger

<a id="stage-a-ordered-work"></a>
### Pekerjaan berurutan

1. Periksa topologi di atas lewat API/hPanel dan catat temuan. Bila subdomain `uji.gascompsuperlock.com` jatuh di bawah `public_html`, jangan dipakai; gunakan domain sementara Hostinger.
2. Buat website Node.js BARU. Jangan memakai `hosting_deploy` ke `gascompsuperlock.com`: operasi itu menimpa `public_html` termasuk `bantuan`, tanpa undo.
3. Nama usulan `uji.gascompsuperlock.com` dengan docroot sendiri di luar `public_html`. Pemilik menambahkan record A `uji` di Cloudflare dengan mode DNS only.
4. Sumber kode: branch `deploy/main-site` dengan auto-deploy mati. Jangan pernah mendorong branch ini ke `release` (job rilis menerapkan migrasi ke produksi) atau ke `main`.
5. Setel lingkungan situs uji. API lingkungan mengganti seluruh set, jadi tulis lengkap dan hanya untuk situs uji; jangan menyalin nilai tersamar hasil pembacaan.

   | Variabel | Nilai |
   | --- | --- |
   | `GASCOMP_MAIN_SITE_ENABLED` | `true` (sama pada build dan runtime) |
   | `GASCOMP_MAIN_SITE_ORIGIN` | `https://uji.gascompsuperlock.com` (atau hostname sementara yang dipakai) |
   | `GASCOMP_MAIN_SITE_DATA_DIR` | Direktori persisten di luar docroot dan di luar `hbuilds` |
   | `GASCOMP_MAIN_SITE_INDEXABLE` | `false` |
   | `GASCOMP_MAIN_SITE_LEADS_ENABLED` | `false` |
   | `GASCOMP_MAIN_SITE_WHATSAPP` | Nomor yang dikonfirmasi pemilik |

   Tahap 1 tidak memakai kunci Supabase atau kunci admin; jangan menambahkannya. Variabel build-time memerlukan build baru setelah diubah.
6. Unggah `media/` yang sudah ada secara lokal ke `GASCOMP_MAIN_SITE_DATA_DIR` terlebih dahulu, baru `release.json` lewat rename atomik, agar rilis tidak pernah menunjuk media yang belum ada. Unggah apa adanya; jangan menjalankan `main-site:release` di server.
7. Jalankan satu build manual pada situs uji. Satu build pada satu waktu, dan jangan bersamaan dengan build `support`. Tunggu state `completed`.
8. Verifikasi seperti bagian di bawah, lalu catat hasilnya di serah terima.

<a id="verification-set"></a>
### Himpunan verifikasi situs uji

| Pemeriksaan | Harapan |
| --- | --- |
| State build situs uji | `completed`, dengan hash commit yang diharapkan |
| Penanda live | Perilaku atau teks khas mode utama muncul pada hostname uji |
| Paritas | `npm run main-site:parity -- --base https://uji.gascompsuperlock.com --allow-host uji.gascompsuperlock.com`; perbedaan disengaja dibandingkan dengan daftar di [spesifikasi](../../product/features/main-site.md#url-parity). Skrip selalu menolak `gascompsuperlock.com`, `www.`, `support.`, dan `bantuan.` (walau dengan `--allow-host`), dan menerima host lain hanya dengan `--allow-host` yang persis sama; sebaiknya dijalankan pelan karena riwayat 429 CDN belum diketahui |
| Pengerasan | `npm run main-site:hardening -- --base https://uji.gascompsuperlock.com --allow-host uji.gascompsuperlock.com`: 25 probe harus lulus (404 atau 410 tanpa `Location` ke origin lain, `/` 200 dengan empat header keamanan). Setel `GASCOMP_MAIN_SITE_LEADS_ENABLED` pada perintah sama dengan nilai situs uji (`false` pada tahap 1) |
| Browser | `MAIN_SITE_BASE_URL=https://uji.gascompsuperlock.com npm run main-site:test:browser`, desktop dan ponsel; spec berasumsi fixture sintetis, jadi bedakan kegagalan yang berasal dari konten nyata |
| Robots | `/robots.txt` memuat `Disallow: /`, dan header `X-Robots-Tag: noindex, nofollow` ada pada respons 200 |
| Permukaan bantuan | `/admin/`, `/api/`, `/warranty/`, `/care-direct/` memberi 404 pada host uji |
| `support` tidak berubah | `support.gascompsuperlock.com` tetap HTTP 200 pada rute publik; build `support` terakhir (id dan hash commit) sama dengan sebelum tahap A |

State build `completed` saja tidak membuktikan perilaku. Nyatakan pemeriksaan rute sebagai uji asap dan sebutkan yang belum diperiksa di browser.

<a id="stage-b"></a>
## Tahap B: cutover apex (izin terpisah)

Dimulai hanya setelah tahap A terbukti dan pemilik memberi izin cutover tersendiri.

<a id="stage-b-rejected"></a>
### Opsi yang ditolak

- Men-deploy aplikasi Node ke situs apex: menimpa `public_html`, tempat `bantuan` berada, tanpa undo.
- Mengganti `public_html/.htaccess`: berkas itu diwarisi `bantuan`, `GC-technology`, dan `zengxin-technology`, sehingga perubahannya memengaruhi situs lain.

<a id="stage-b-proposed"></a>
### Opsi yang diusulkan

Reverse proxy di tepi Cloudflare, khusus apex, ke host uji. Tidak ada yang berubah di Hostinger. Langkah usulan:

1. Gladi dulu pada hostname percobaan (bukan apex) dan ulangi himpunan verifikasi di atas melalui proxy.
2. Saat cutover, ubah `GASCOMP_MAIN_SITE_ORIGIN` ke `https://gascompsuperlock.com`, setel `GASCOMP_MAIN_SITE_INDEXABLE=true`, lalu build ulang (variabel build-time). Keputusan mengizinkan indeks adalah bagian dari izin cutover.
3. Aktifkan route proxy untuk apex. Perhatikan bahwa `www` dialihkan ke apex oleh aplikasi.
4. Ulangi verifikasi pada apex: host produksi (apex, `www.`, `support.`, `bantuan.`) selalu ditolak oleh `parity-check` dan `hardening-check` sehingga kedua perintah itu tidak dapat diarahkan ke apex; pakai host percobaan atau situs uji, dan periksa apex dengan permintaan manual yang pelan dan berizin. Pastikan robots sesuai flag dan `support` tetap 200.

Bila Hostinger ternyata punya cara resmi mengikat apex ke situs baru tanpa mengubah isi `public_html`, cara itu menggantikan proxy; periksa lebih dulu.

<a id="stage-b-rollback"></a>
### Rollback

Matikan route proxy atau kembalikan record ke DNS only sehingga apex kembali ke WordPress. Jangan menghapus WordPress sampai kesetaraan dan cadangan terbukti dan pemilik menyetujui.

<a id="constraints"></a>
## Batasan

- Jangan hapus atau ubah `support`, `bantuan`, `GC-technology`, maupun `zengxin-technology`.
- Jangan jalankan dua build bersamaan pada akun yang sama sebelum konkurensi antar-situs diketahui.
- Jangan jalankan `hosting_deploy` ke `gascompsuperlock.com`.
- Jangan dorong `deploy/main-site` ke `release` atau `main`.
- Jangan menaruh `release.json`, `media/`, atau berkas data di docroot atau `hbuilds`; keduanya diganti saat build.
- Jangan menaruh kredensial, nomor telepon, atau data pelanggan di dokumen, log, atau laporan.
- Jangan mengaktifkan formulir (`GASCOMP_MAIN_SITE_LEADS_ENABLED`) di tahap ini; syaratnya ada di [spesifikasi](../../product/features/main-site.md#lead-forms-stage-1).
- Perubahan DNS dan Cloudflare dilakukan pemilik atau dengan izin eksplisit.

<a id="failure-cases"></a>
## Kasus kegagalan representatif

| Gejala | Tafsiran |
| --- | --- |
| `next build` berhenti dengan `SecurityFatalError` ("affected by a known security vulnerability") | Terjadi pada Next.js 16.4.2 saat percobaan pertama di lokal pada 17 November 2026 dan lulus pada percobaan kedua. Jalankan ulang build; sampai pemilik memutuskan upgrade, hal ini juga dapat menggagalkan build otomatis. Jangan upgrade tanpa izin karena mengubah dependensi aplikasi `support` |
| Build gagal cepat dengan log kosong | Kemungkinan perebutan sumber daya dengan build lain; pastikan hanya satu build berjalan, lalu bandingkan dengan [pola pada prosedur deployment](hostinger-deployment.md#failure-cases) |
| Halaman memuat tetapi rilis kosong atau 404 massal | `GASCOMP_MAIN_SITE_DATA_DIR` salah atau `release.json` belum ada; periksa jalur dan urutan unggah |
| Mode utama tidak aktif pada situs uji | `GASCOMP_MAIN_SITE_ENABLED` tidak ada pada saat build; setel ulang dan build ulang |
| Paritas atau pengerasan menolak host | Perilaku yang disengaja; berikan `--allow-host` hanya untuk host uji yang persis sama. Host produksi tidak dapat dibuka dengan flag itu |
| Respons 429 saat paritas | Kurangi laju atau gunakan `--limit`; catat sebagai bukti pembatas laju |

<a id="evidence-level"></a>
## Tingkat bukti

Diusulkan. Prosedur ini belum pernah dijalankan. Tidak ada situs uji, deployment, atau perubahan DNS/Cloudflare per 17 November 2026. Bukti yang ada hanya verifikasi lokal yang dicatat di [serah terima](../handoffs/handoff-php-javascript-active-v2.md). Perbarui bagian ini setelah tiap tahap benar-benar dijalankan, dengan membedakan hasil terverifikasi dari yang diusulkan.
