# Migrasi situs utama ke JavaScript

[Indeks](../spec.md) · [Konteks fitur](../../../src/features/main-site/CONTEXT.md)

> **Catatan 28 Desember 2026:** atas perintah pemilik "oke kita jangan gunakan rust deh kalau gitu. re write code menggunakan Bun 1.5", pembangkit situs, pipeline rilis, dan pemeriksa ditulis ulang ke TypeScript di atas Bun 1.5 dalam [`main-site/`](../../../main-site/CONTEXT.md) dan `rust/` dihapus. Keluarannya identik per bita; nama skrip npm `main-site:*` tetap. Penyebutan Rust, `gs-site`, `gs-pipeline`, dan `gs-check` di bawah adalah sejarah; lihat [serah terima Bun](../../work/handoffs/handoff-bun-rewrite-complete-v1.md).
>
> **Catatan 18 November 2026:** atas perintah pemilik "langsung kerjakan semuanya" (penulisan ulang seluruh kode ke Rust), implementasi JavaScript situs utama dihapus dari aplikasi Next.js: rute `src/app/site*`, `src/app/main-media`, `src/app/wp-content`, seluruh `src/features/main-site/` kecuali bagian lead dan inbox admin (`server/leads.ts`, `server/lead-config.ts`, `model/lead.mjs`, `components/leads-admin.tsx`), halaman pratinjau admin `/admin/main-site`, mode situs utama di `next.config.ts` dan `src/app/layout.tsx`, serta skrip `scripts/main-site/*` kecuali `send-notifications.mjs`. Situs utama kini dibangkitkan Rust (`rust/crates/gs-site`), pipeline rilis oleh `gs-pipeline`, pemeriksa ledger/paritas/pengerasan oleh `gs-check`. Skrip npm `main-site:export|triage|approve|release|fixture` memanggil `gs-pipeline`, `main-site:ledger|parity|hardening` memanggil `gs-check`, `main-site:site` memanggil `gs-site`; `main-site:build` dihapus dan `main-site:test:browser` tetap. Arsip kode lama: `.data/main-site/archive/main-site-js-20261118.tar.gz` (privat, tidak masuk Git). Bagian di bawah yang menyebut berkas `.mjs`/`.tsx`/`routes.ts` situs utama, `GASCOMP_MAIN_SITE_ENABLED` sebagai mode build, atau `src/app/site-gone` menjelaskan perilaku dan perwakilannya di arsip; padanan Rust ada di `rust/` dan [serah terima Rust](../../work/handoffs/handoff-rust-rewrite-active-v2.md). Bagian lead (formulir tahap 2) belum diport dan tetap di Next.js.

## Cakupan yang disetujui

Pada 23 Oktober 2026 pemilik meminta PHP ditulis ulang ke JavaScript dan pengamanan. Klarifikasi "Semua" mencakup situs utama WordPress dan plugin `gascomp-site-tools`; jawaban "atur saja sesuai rekomendasi" menyerahkan pilihan teknis kepada agen. Aplikasi bantuan yang sudah memakai Next.js dipertahankan.

Cakupan ini dibuka kembali dan dibatasi ulang oleh [keputusan 17 November 2026](#decision-2026-11-17) di bawah; bila ada perbedaan, keputusan 17 November berlaku.

<a id="decision-2026-11-17"></a>
## Keputusan 17 November 2026

- **Recorded:** 2026-11-17
- **Source:** Permintaan pemilik pada 17 November 2026 (kutipan persis): "Gunakan Skill REA, Ini website yang punya domainnya support.gascompsuperlock.com jangan di ubah apapun... Saya ingin website yang https://gascompsuperlock.com/ nya. kita code disini supaya bisa kita aktifkan tanpa wordpress". Pemilik lalu menjawab empat pertanyaan dengan memilih opsi yang tercantum di bawah, dan menyetujui rencana kerja yang memuatnya. Pemilik tidak menyatakan alasan selain yang tertulis pada opsi yang dipilih; alasan lain tidak dicatat.
- **Decision:** Migrasi situs utama dibuka kembali sebagai permintaan baru. Tujuannya situs `https://gascompsuperlock.com/` yang kodenya berada di repo ini dan dapat diaktifkan tanpa WordPress. `support.gascompsuperlock.com` tidak boleh diubah apa pun. Skill REA dipakai untuk mencocokkan isi dan URL situs live, bukan tampilan.
- **Supersedes:** "Koreksi target" 23 Oktober 2026 yang tercatat di [serah terima](../../work/handoffs/handoff-php-javascript-active-v2.md) (migrasi WordPress dinyatakan di luar cakupan rilis support). Keputusan checkout 23 Oktober 2026 pada bagian [Pembelian dan checkout](#purchase-and-checkout) disesuaikan menjadi bertahap, bukan dibatalkan.
- **Acceptance:** Lihat [Penerimaan dan batas rilis](#acceptance-and-release-limits).
- **Evidence:** Diimplementasikan dan diverifikasi lokal pada 17 November 2026 (kode belum di-commit dan belum di-deploy): kontrak `version: 2`, routing mode utama, server, UI, pipeline, dan triage. Pemilik menyetujui ringkasan konten pada 17 November 2026, `approval.json` dan `release.json` nyata sudah dibuat secara lokal bersama media (belum di-deploy), dan plugin PHP `gascomp-site-tools` sudah diaudit serta sisa perilakunya diporting (lihat [padanan plugin PHP](#php-plugin-equivalents)). Belum ada situs uji maupun deployment. Hasil pemeriksaan aktual dicatat di [serah terima](../../work/handoffs/handoff-php-javascript-active-v2.md).

### Jawaban pemilik atas empat pertanyaan

| Pertanyaan | Pilihan pemilik | Arti dalam cakupan kerja |
| --- | --- | --- |
| Tampilan | "Pakai desain di branch" | Desain yang sudah ada di branch dipertahankan. REA dipakai untuk mencocokkan isi dan URL, bukan untuk meniru tampilan Elementor. |
| Checkout | "Checkout menyusul" | Tahap 1 aktif tanpa keranjang. Produk 7266 sementara memakai tombol pesan lewat WhatsApp/Hubungi Kami. Checkout JavaScript dibangun di tahap 2 setelah pemilik memberi data rekening dan ongkir. |
| Konten | "Agen menilai, saya setujui" | Agen menilai tiap catatan dengan alasan; pemilik menyetujui satu ringkasan sebelum rilis dibuat. Halaman tag tidak dibangun ulang; URL-nya dialihkan ke `/blog/`. |
| Hosting | "Hostinger, website terpisah" | Aplikasi Node.js baru di subdomain uji dengan docroot sendiri (bukan `public_html`). WordPress tetap utuh sebagai cadangan. Pemindahan domain utama adalah langkah tersendiri yang membutuhkan izin pemilik. |

### Asumsi yang belum diputuskan pemilik

Butir berikut adalah pilihan agen dalam cakupan keputusan di atas, bukan pernyataan pemilik, dan dapat dikoreksi:

- Nomor WhatsApp pemesanan belum ditetapkan. Usulan agen: nomor yang sudah tampil di halaman Hubungi Kami live; pemilik perlu mengonfirmasi.
- Nama subdomain uji (usulan `uji.gascompsuperlock.com`) dan mekanisme pemindahan apex (usulan reverse proxy di tepi Cloudflare ke host uji) hanya usulan; keduanya diperiksa ulang dan memerlukan izin pemilik sebelum dilaksanakan.
- Mode tetap memakai flag lingkungan per deployment (`GASCOMP_MAIN_SITE_ENABLED`), dan `trailingSlash: true` hanya pada mode utama. Konfigurasi ini sudah diimplementasikan dan diperiksa pada build lokal 17 November 2026; build default untuk aplikasi bantuan tidak berubah menurut perbandingan `routes-manifest.json`.
- Permukaan aplikasi bantuan (`/admin/*`, `/api/*`, `/warranty/*`, `/care-direct/*`) ditutup dengan 404 pada host utama di tahap 1. Perilaku ini diimplementasikan dan diverifikasi lokal pada 17 November 2026; belum diverifikasi pada deployment.

## Kontrak migrasi

- Pertahankan permalink halaman, artikel, produk, kategori, media yang dirujuk eksternal, serta tujuan QR dan pengalihan `/dll/` ke klaim garansi aplikasi bantuan.
- Rendering baru menggunakan React/Next.js. HTML lama diparse menjadi data dengan daftar elemen dan protokol yang diizinkan, bukan dimasukkan kembali sebagai HTML mentah. Skrip, iframe, formulir lama, style, event handler, dan atribut aktif tidak dibawa ke renderer.
- Impor baca-saja hanya mengambil halaman, artikel, kategori, dan katalog publik dari origin tetap. Redirect jaringan ditolak, ukuran respons dan pagination dibatasi. Tidak mengambil akun, pesanan, atau kiriman formulir.
- Hasil impor lokal adalah bahan tinjauan, belum persetujuan publikasi. Sanitasi teknis tidak membuktikan isi bebas spam atau klaim usang. Formulir yang dikeluarkan dari HTML dicatat untuk implementasi ulang, bukan dianggap sudah bermigrasi.
- Pratinjau berada di `/admin/main-site`, dilindungi sesi admin, nonindeks, dan dinonaktifkan kecuali `GASCOMP_MAIN_SITE_PREVIEW_ENABLED=true`. Snapshot lokal tidak disajikan sebagai berkas publik.
- Data privat tetap di penyimpanan server. Formulir pengganti membutuhkan validasi server, perlindungan penyalahgunaan, pembatasan unggahan, otorisasi pembacaan, dan penyimpanan yang tahan restart sebelum penerimaan.
- Operasi PHP yang menghapus akun/file atau memperbaiki WordPress adalah operasi migrasi/pensiun, bukan fitur publik JavaScript. Jangan menerjemahkannya menjadi endpoint destruktif.
- Antarmuka baru mengikuti standar bahasa proyek; terjemahan konten lama dan desain akhir memerlukan tinjauan sebelum rilis.

<a id="acceptance-and-release-limits"></a>
## Penerimaan dan batas rilis

Status dan hasil pemeriksaan aktual berada di [serah terima](../../work/handoffs/handoff-php-javascript-active-v2.md). Pada 17 November 2026 butir kode, paritas, dan uji browser lokal telah dijalankan (rinciannya di serah terima); persetujuan pemilik, `release.json` nyata, dan media lokal kini sudah ada, sedangkan butir yang bergantung pada situs uji dan deployment belum terpenuhi.

### Penerimaan tahap 1 (situs utama aktif tanpa keranjang dan tanpa formulir)

- Semua rute, konten yang disetujui, media lokal, metadata, sitemap, dan pengalihan cocok dengan [paritas URL](#url-parity) dan buku besar kesetaraan hasil capture REA terhadap situs live. Baris massal dari REST diberi label "bukan Evidence REA".
- Produk `simple` yang dapat dibeli menampilkan harga dan tombol pesan; produk `external` menampilkan tombol marketplace tervalidasi.
- Tanpa formulir dan tanpa pesan sukses selama `GASCOMP_MAIN_SITE_LEADS_ENABLED` bernilai false; hanya saluran langsung tampil.
- Ringkasan konten disetujui pemilik dan terikat pada digest `review.json`; `release.json` nyata dibuat hanya sesudahnya.
- Uji desktop dan ponsel (keadaan kosong, galat, 404), audit dependensi, serta build mode default tetap tidak berubah untuk aplikasi bantuan.
- Permukaan aplikasi bantuan memberi 404 pada host utama; `support.gascompsuperlock.com` tidak diubah.
- Situs uji aktif di Hostinger dengan docroot sendiri dan terbukti lewat state build serta penanda live, sesuai [prosedur aktivasi situs utama](../../work/procedures/main-site-activation.md) dan [prosedur deployment Hostinger](../../work/procedures/hostinger-deployment.md). Belum ada situs uji.

### Penerimaan tahap 2 (checkout dan formulir)

- Checkout JavaScript sesuai riwayat keputusan 23 Oktober 2026: jumlah dan harga dihitung server, pengiriman dan metode pembayaran yang benar-benar dikonfigurasi, pesanan tersimpan tanpa duplikasi, stok, notifikasi, dan pembayaran gagal direkonsiliasi. Prasyaratnya data rekening dan ongkir dari pemilik.
- Formulir kontak/reseller menyala setelah syarat pada [formulir tahap 1](#lead-forms-stage-1) terpenuhi dan diuji dengan database serta provider sebenarnya.
- Fungsi WooCommerce lain yang benar-benar dipakai diverifikasi terhadap inventaris sumber terautentikasi.

<a id="hosting-and-cutover"></a>
### Hosting dan cutover

Langkah, prasyarat, dan rollback ada di [prosedur aktivasi situs utama](../../work/procedures/main-site-activation.md) (tingkat bukti: diusulkan, belum pernah dijalankan).

- Situs utama baru berjalan sebagai website Node.js terpisah di Hostinger dengan docroot sendiri, bukan `public_html`. `support` dan `bantuan` berbagi satu docroot dan tidak disentuh; WordPress tetap utuh sebagai cadangan.
- Pemindahan domain apex `gascompsuperlock.com` adalah langkah berizin tersendiri. Usulan agen: reverse proxy di tepi Cloudflare ke host uji, dengan rollback dengan mematikan route. Topologi diperiksa ulang lewat API sebelum bertindak.
- Penerimaan lokal tidak mengotorisasi deployment, penghapusan WordPress, perubahan DNS, atau perubahan docroot bersama aplikasi bantuan.

## Mode situs utama dan aplikasi bantuan

(Berlaku sampai 18 November 2026; mode ini sudah dihapus dari Next.js, lihat catatan di atas.) `GASCOMP_MAIN_SITE_ENABLED=true` digunakan pada build dan runtime situs utama yang terpisah. Kini variabel itu hanya membuka API lead di aplikasi Next.js; nilai bawaan tetap false. Dahulu mode utama merutekan beranda serta URL WordPress ke fitur `main-site`; URL bantuan pelanggan diarahkan ke hostname support. Konfigurasi ini tidak memisahkan docroot Hostinger secara otomatis dan tidak boleh diaktifkan begitu saja pada deployment support.

Implementasi publik menyediakan beranda, katalog dengan pencarian/pagination 12 item, kategori, detail produk, daftar/detail artikel, halaman informasi, sitemap, robots, serta navigasi Indonesia/Inggris. Isi warisan tetap berbahasa sumber; terjemahan lengkap belum dihasilkan otomatis. Header/footer, galeri, grid, dan formulir tidak membutuhkan Elementor/PHP. Promosi, countdown, dan klaim pemasaran yang belum terverifikasi tidak ditambahkan. Checkout di situs dibangun bertahap sesuai bagian [Pembelian dan checkout](#purchase-and-checkout); implementasi katalog saja belum memenuhi penerimaan tahap 2.

<a id="url-parity"></a>
## Paritas URL

Diimplementasikan dan diverifikasi lokal pada 17 November 2026: `parity-check.mjs` terhadap build lokal dengan `release.json` nyata mencocokkan 394 dari 394 baris buku besar (38 baris REA dan 356 baris REST berlabel "bukan Evidence REA"). `hardening-check.mjs` terhadap build yang sama lulus 25 dari 25 probe. Belum diverifikasi pada deployment. Pola URL situs live ditangani sebagai berikut.

| Pola live | Putusan |
| --- | --- |
| 9 halaman utama, artikel `keep`, `/produk/<slug>/`, `/product-category/...`, `/category/<slug>/`, `/panduan/superlock-grs01/` | Render |
| Pasangan duplikat (`/produk/`, `/shop/`, `/tentang-kami/`, `/hubungi-kami/`, `/join-gascomp/`, `/home/`) | 308 ke halaman yang dipakai navigasi |
| `/tag/*`, `/author/*`, `/feed/` | 308 ke `/blog/` |
| `/product-tag/*`, `/brand/*`, `/product/<slug>/` | 308 ke katalog atau `/produk/<slug>/` |
| `/blog/page/N/` dan pagination lain | 308 ke induk dengan `?page=N` |
| Salinan placeholder `/panduan/...-copy-N/`, `/kategori/*` | 308 ke `/panduan-instalasi/` |
| `/dll/`, `/klaim-garansi`, `/lapor-kendala`, `/service-center`, `/gascomp-care` | 308 ke `support` (sudah ada) |
| `/?p=ID` | 308 ke permalink bila `keep` |
| `/wp-content/uploads/*` | 307 ke media lokal (sudah ada), dengan cadangan varian `-WxH` |
| `/wp-admin/*`, `/wp-login.php`, `*.php`, `/wp-json/*`, `/wp-includes/*`, `/xmlrpc.php` | 410 lewat `src/app/site-gone/route.ts`, bukan pengalihan ke `/admin` |
| Ekstensi mirip PHP (`.php1` sampai `.php7`, `.phtml`, `.pht`, `.phps`, `.phar`), `/wp-content/{plugins,themes,mu-plugins,upgrade,cache}/*`, berkas langsung di `/wp-content/`, berkas dump/cadangan (`.sql`, `.zip`, `.tar`, `.gz`, `.bak`, `.old`, `.log`, `.swp`), dan berkas titik (`/.env`, `/.git/*`, `/.htaccess*`, `/.htpasswd`) | 410 lewat `GONE_SOURCES` di `model/routes.ts` (padanan blok pengerasan `.htaccess` plugin PHP). `/wp-content/uploads/*` gambar, `/main-media/*`, dan `/.well-known/*` tidak terkena |
| `/admin/*`, `/api/*`, `/warranty/*`, `/care-direct/*` | 404 pada host utama di tahap 1 (rute leads dikecualikan bila `GASCOMP_MAIN_SITE_LEADS_ENABLED=true` saat build) |
| Artikel `drop` (spam) dan URL tak dikenal | 404 dan noindex, keluar dari sitemap |
| `www.` | 308 ke apex |

Halaman tag tidak dibangun ulang (keputusan pemilik 17 November 2026). Mode utama memakai `trailingSlash: true` hanya pada build utama sehingga URL berslash WordPress dan canonical cocok; konfigurasi build default untuk aplikasi bantuan tidak boleh berubah. Bukti REA menunjukkan situs live mengalihkan (301) URL tak dikenal, `/promo/`, `/home/`, `/panduan/`, `/product/<slug>/`, `/?p=7266`, dan permalink bertanggal `/YYYY/MM/DD/<slug>/` ke beranda, sedangkan `/tag/*`, `/product-tag/*`, `/brand/*`, `/kategori/*`, `/shop/`, dan pagination `/page/N/` merender 200. Itu pengamatan satu replay terkontrol, bukan bukti keadaan saat ini. Delapan belas perbedaan disengaja terhadap situs live tercatat pada pemeriksaan paritas: duplikat dialihkan, tag/brand/kategori dialihkan, permalink bertanggal kini menuju artikelnya, dan URL tak dikenal menjawab 404 (bukan 301 ke beranda). Header `X-Robots-Tag` tidak terkirim pada respons 3xx.

<a id="lead-forms-stage-1"></a>
## Formulir pada tahap 1

Flag `GASCOMP_MAIN_SITE_LEADS_ENABLED` bernilai false secara bawaan. Selama false, `/kontak/` dan `/join-reseller/` menampilkan isi halaman dan saluran langsung (WhatsApp dan Pusat Bantuan), tanpa formulir dan tanpa pesan sukses. Endpoint pengiriman tidak menerima kiriman.

Syarat menyalakan flag:

- Pembatasan layanan Supabase sudah dicabut.
- Migrasi `202612280001` (`supabase/migrations/202612280001_main_site_leads.sql`, sebelum 28 Desember 2026 bernomor `202610230001`) sudah diterapkan lewat rilis yang diizinkan pemilik.
- Kunci Turnstile tersedia.

Bagian "Kontak dan reseller" di bawah menjelaskan perilaku formulir ketika flag menyala.

<a id="seo"></a>
## SEO dan indeksasi

- Flag `GASCOMP_MAIN_SITE_INDEXABLE` bernilai false secara bawaan sehingga situs uji tidak terindeks. Rilis yang boleh diindeks memerlukan keputusan terpisah.
- Bahasa bawaan situs utama adalah `id`. Canonical berslash hanya untuk path yang dikenal; metadata Open Graph berasal dari record.
- Structured data memakai Microdata. JSON-LD ditolak karena membutuhkan `dangerouslySetInnerHTML`, yang dilarang oleh `src/features/main-site/CONTEXT.md`.
- Tidak dibawa dari situs lama: canonical `/home/`, Open Graph spam, Lorem Ipsum, pelacak TikTok, newsletter palsu, penulis, dan tag.

<a id="data-model-v2"></a>
## Model data versi 2

Kontrak tipe berada di `src/features/main-site/model/types.ts` dan sudah naik ke `version: 2` (typecheck, lint, dan tes lulus lokal pada 17 November 2026). Ringkasan:

- Jenis catatan: `page`, `post`, `product`, dan `guide` (tipe konten `panduan`).
- Catatan membawa `slug`, `date`, `modified`, `excerpt` teks biasa maksimal 320 karakter, dan gambar unggulan di urutan pertama untuk artikel dan panduan. Artikel dan produk membawa kategori; produk membawa `productType`, `purchasable`, `inStock`, `price`, dan `purchaseUrl`.
- Keputusan tinjauan membawa `key`, `digest`, `action`, `reason`, `rule`, `signals`, dan `redirectTo` opsional pada `drop`, serta `keepNodes` opsional pada `keep` (lihat [Tinjauan dan media](#review-and-media)).
- Persetujuan pemilik dicatat sebagai `MainSiteApproval` yang terikat pada digest `review.json`.
- Rilis memuat `redirects` (permalink yang di-drop ke path catatan yang dipertahankan), `retired` (permalink yang di-drop tanpa pengganti dan menjawab 404), dan `media` (URL sumber ke `/main-media/<sha256>.webp`).
- Penulis dan tag tidak diekspor.

Pembaruan 18 November 2026: tampilan situs utama versi Rust dirancang ulang mengikuti [sistem desain bersama](../design/brand.md#design-system-2026-11-18). Isi, URL, dan kontrak di dokumen ini tidak berubah; gaya situs kini berada di `main-site/assets/` dan tidak lagi disalin dari `src/features/main-site/components/`.

<a id="landing-sections"></a>
## Bagian halaman landas

Bahan rujukan: [gambar "Konsep Website"](<../../reference/main-site/WhatsApp Image 2026-11-18 at 12.10.25.jpeg>) dan flowchart yang digambar ulang darinya ([PNG](../../reference/main-site/konsep-website-flowchart.png), [draw.io](../../reference/main-site/konsep-website-flowchart.drawio)). Belum ada keputusan produk yang dicatat dari konsep ini.

Alasan: pada 18 November 2026 pemilik melihat pratinjau lokal dan menilai "seperti ada yang kurang kalau menurut saya". Agen menafsirkannya sebagai bagian visual yang hilang, karena kurasi konten membuang bagian visual halaman landas. Tafsiran ini dibuktikan dengan membandingkan tangkapan layar halaman penuh 1440 px pratinjau terhadap situs live untuk lima halaman; pemilik belum mengonfirmasi tafsiran itu.

Keputusan teknis:

- Konten bagian hidup di `src/features/main-site/model/landing.mjs`. Setiap teks impor menyebut node sumber (`[path halaman, indeks node]` pada `snapshot.json`); teks yang hanya ada di plugin tata letak WordPress diberi sumber `layout`.
- `review.json` dan persetujuan konten tidak berubah. Bagian ini menyusun tata letak dari teks yang sudah ada di snapshot.
- Gambar landas ikut dicerminkan sebagai media lokal saat rilis; gambar yang tidak terpetakan membuat bagian tampil tanpa `<img>`, bukan gambar rusak atau URL jarak jauh.
- Persiapan rilis gagal bila ada teks yang tidak cocok dengan snapshot (`landingSourceMismatches`).
- Setiap bagian memakai kait `data-landing` yang diperiksa tes browser.

| Halaman | Bagian (urutan) |
| --- | --- |
| `/` | `hero`, `categories`, `featured`, `about`, `products`, `difference`, `help` |
| `/about-us/` | `hero`, `products` (tiga produk kategori Superlock; disembunyikan bila kosong), `service`, `difference`, `help` |
| `/join-reseller/` | `hero`, `benefits`, `perks`, `channels` |
| `/kontak/` | `hero`, `contact-cards`, `channels` |
| `/product/` | `hero` dan `categories` hanya di halaman 1 tanpa pencarian; `reseller-cta` di bawah grid |

`featured` disembunyikan bila produk dengan path unggulan tidak ada di rilis; bagian itu tidak pernah jatuh ke produk lain. Footer gelap berkolom (merek, Situs, Bantuan, Legal) ada di `components/public-chrome.tsx`; tanpa tahun hak cipta agar tidak ada selisih hydration.

<a id="home-hero-banner"></a>
### Gambar hero beranda (keputusan pemilik 19 November 2026)

Sumber: pemilik menyerahkan [`Banner Web.png`](<../../reference/main-site/Banner Web.png>) (1873×569, kompor tanam Gascomp dengan panci di meja dapur) dan meminta "terapkan ini ke hero image".

- Hero beranda (`/`) memakai foto banner itu, menggantikan foto regulator hasil impor WordPress. Hero katalog (`/product/`) tetap memakai foto regulator.
- Foto adalah berkas milik situs, bukan media rilis: `main-site/assets/img/hero-home-1873.webp` dan `hero-home-1280.webp` (dikodekan ulang dari PNG sumber, 63 KB dan 28 KB), disalin ke `/assets/img/` saat build dan dirujuk lewat `HOME_BANNER` di `main-site/html/landing.ts`. `LANDING.home.hero.image` di `main-site/core/landing.ts` tetap mencatat foto impor.
- Tata letak: foto mengisi seluruh bagian `main-landing-hero` dari tepi ke tepi. Ini koreksi pemilik pada 19 November 2026 ("bukan full hero. tapi full main-landing-hero") atas percobaan pertama agen yang menaruh foto di dalam kartu bersudut bulat selebar kontainer. Mulai lebar 1200 px foto menjadi latar bagian itu (tinggi 35vw, minimal 430 px, maksimal 900 px, tanpa pemotongan vertikal karena kompor dan panci hampir setinggi foto) dan teks hero berada di atas dinding kosong di kiri dengan lapisan gelap hangat supaya teks putih terbaca; di bawah 1200 px foto tampil selebar layar di bawah teks, dipotong di sekitar kompor. Rincian lapisan gelap, titik batas 1200 px, dan tata letak ponsel adalah pilihan agen. Teks, tombol, kait `data-landing="hero"`, dan satu `h1` tidak berubah.
- Teks alternatif: "Kompor gas tanam Gascomp dua tungku dengan panci stainless di meja dapur" (versi Inggris tersedia).
- Penggantian gambar ini disengaja; bagian lain hero mengikuti situs lama. Tes acuannya kini `main-site/fixtures/golden/`.

Status: diverifikasi lokal pada 19 November 2026 (hasil di [serah terima Rust](../../work/handoffs/handoff-rust-rewrite-active-v2.md#rust-round-5)); belum dirilis, dan tampilannya belum disetujui pemilik.

<a id="category-tiles-round"></a>
### Kategori produk berbentuk bulat (keputusan pemilik 19 November 2026)

Sumber: tangkapan layar beranotasi dari pemilik ([`Screenshot 2026-11-19 at 17.23.35.png`](<../../reference/main-site/Screenshot 2026-11-19 at 17.23.35.png>)) atas bagian "Kategori produk" situs utama: "Ini jadi bulet jangan kotak, untuk semua ya. tapi kepanjangan ini. bikin ke kanan kirinya cuman 4 aja."

- Setiap kategori di bagian `categories` (beranda dan `/product/`) tampil sebagai gambar bulat dengan nama dan jumlah produk di bawahnya, tanpa kartu kotak.
- Empat kategori per baris. Pilihan agen: tiga per baris di layar selebar 680 px ke bawah, karena empat lingkaran per baris terlalu kecil di ponsel; diameter lingkaran paling besar 200 px.
- Akibat yang diketahui: poster kategori berbentuk persegi, sehingga sudut-sudutnya (termasuk sebagian tulisan di poster) terpotong oleh lingkaran.
- Isi, tautan, urutan, dan kait `data-landing="categories"` tidak berubah.

Status: diverifikasi lokal pada 19 November 2026 (hasil di [serah terima Rust](../../work/handoffs/handoff-rust-rewrite-active-v2.md#rust-round-5)); belum dirilis.

Sengaja tidak dibawa:

- Kartu Lorem Ipsum dan FAQ berjawaban dummy: isinya placeholder.
- Empat kartu service center beralamat sama: diganti tautan ke direktori nyata di `https://support.gascompsuperlock.com/service-center`.
- Hitung mundur dan harga promo: kedaluwarsa dan menyesatkan.
- 12 logo marketplace dan klaim 10 juta pelanggan: tidak ada bukti yang dapat diperiksa.
- Testimoni: menunggu keputusan pemilik.
- Newsletter: tahap 1 tanpa formulir.
- Foto hero teknisi `image-52.jpg`, foto tim `image-52.png`, dan foto pabrik `Group-1.png`: foto stok yang menampilkan pihak lain.

Status: diverifikasi lokal (hasil di [serah terima](../../work/handoffs/handoff-php-javascript-active-v2.md)), belum disetujui pemilik. Digest konten landas yang ditunjukkan kepada pemilik tercatat di `model/landing.test.mjs` (`78162dab…dd1e`). Isi yang dipulihkan, yaitu klaim "bersertifikat SNI", enam fasilitas reseller termasuk "Min Order 15 Koli" dan "Cashback", serta tagline footer, masih menunggu persetujuan pemilik sebelum rilis.

<a id="review-and-media"></a>
## Tinjauan dan media

Setiap catatan snapshot memerlukan keputusan `keep` atau `drop`, alasan, serta digest yang cocok dengan konten saat ini. Setiap catatan tetap wajib memiliki keputusan, alasan, aturan, dan digest sendiri. Berdasarkan keputusan pemilik 17 November 2026, penilaian per catatan dilakukan agen memakai aturan triage terdokumentasi dan pemilik menyetujui satu ringkasan yang terikat pada digest `review.json`. Persetujuan tanpa keputusan per catatan, atau atas digest yang sudah berubah, ditolak. Keputusan stale, catatan tanpa keputusan, dan hilangnya beranda menggagalkan persiapan rilis. `review.json` lokal adalah artefak operasional; konten sumber tidak dimasukkan Git.

`keepNodes` adalah daftar indeks simpul tingkat atas yang diterbitkan pada keputusan `keep`. Dengan itu halaman lama dikurasi: blok placeholder atau promosi dibuang dan hanya blok yang layak yang tampil. `curateRecord` di `model/release.mjs` memvalidasi indeksnya. Pada triage 17 November 2026 sembilan catatan dikurasi: `/`, `/product/`, dan `/panduan-instalasi/` (isi lama tidak diterbitkan sama sekali), `/about-us/`, `/kontak/`, `/join-reseller/` (hanya blok yang layak), serta tiga artikel 2024 yang paragraf ajakan giveaway-nya dibuang. Hasil triage: 356 catatan, 333 `keep` dan 23 `drop`; ringkasan untuk pemilik berada di `.data/main-site/review-summary.md`. Pemilik menyetujui ringkasan itu pada 17 November 2026 dengan balasan persis "Setuju" atas digest `review.json` `8b1ee3b2e95528f7d7cee4a27e437ca1c361f0bc0b59242699767c0d2f274f78`, dicatat dengan `record-approval.mjs` ke `.data/main-site/approval.json`. Setelah itu `release.json` nyata dibuat di `.data/main-site/` (belum di-deploy): 333 catatan (halaman 9, artikel 273, produk 50, panduan 1), 8 path pensiun, dan 15 pengalihan. Penyempurnaan aturan triage sesudah persetujuan (lihat [padanan plugin PHP](#php-plugin-equivalents)) tidak mengubah `review.json` yang disetujui.

Gambar yang dipilih diunduh hanya dari origin yang diizinkan, tanpa redirect, maksimal 12 MB dan 32 juta piksel; decoder hanya menerima format raster. Gambar dikodekan ulang ke WebP maksimal 1600×1600 dan metadata sumber dibuang. Rilis menunjuk nama hash konten lokal. Handler hanya melayani hash yang ada pada manifest rilis; URL unggahan WordPress yang telah dimigrasikan diarahkan ke gambar lokal. Gambar lain tidak disajikan. Kegagalan satu gambar mempertahankan manifest rilis sebelumnya; file gambar parsial tidak otomatis menjadi publik. Pengecualian sejak 17 November 2026: gambar sumber yang melampaui batas 12 MB atau 32 juta piksel, atau yang sudah tidak ada di sumber, bukan kegagalan sementara, sehingga dilewati dan dicatat di `media-skipped.json` pada direktori data; halaman yang memakainya diterbitkan tanpa gambar itu. Sumber dianggap hilang bila menjawab 301, 302, 303, 307, 308, 404, atau 410 (redirect tidak pernah diikuti, `redirect: "manual"`, karena WordPress menjawab unggahan yang dihapus dengan pengalihan). Ukuran ditolak dari header `Content-Length` sebelum isi dibaca. Koneksi putus dicoba ulang dua kali berjeda 5 detik; kegagalan lain tetap membatalkan rilis dan pesan galatnya menyebut path gambar. Pemicunya satu GIF animasi 50 MB yang dipakai sembilan artikel. Ini pilihan implementasi agen, bukan keputusan pemilik.

Hasil pada rilis nyata 17 November 2026: 557 gambar dirujuk; 380 terpetakan ke media lokal (376 berkas WebP unik) dan 177 dilewati dan dicatat di `media-skipped.json`, yaitu 8 yang melampaui 12 MB (banner GIF/PNG "bergabung" berukuran 13 sampai 52 MB) dan 169 yang sudah tidak ada di situs live (dijawab pengalihan). Bukti REA untuk gambar berada di `.data/main-site/rea/image-survey/` (42 berkas, skenario `request` HEAD satu per detik): 48 gambar terperiksa, 8 di atas 12 MB dan 40 pengalihan; survei dihentikan pada batas 40 run dan sisanya ditangani pembuat rilis. Folder itu dipisah dari `.data/main-site/rea/` karena `build-ledger.mjs` membaca semua `*.json` tingkat atas di `rea/` sebagai capture halaman.

## Kontak dan reseller

Berlaku ketika `GASCOMP_MAIN_SITE_LEADS_ENABLED` menyala; lihat [formulir pada tahap 1](#lead-forms-stage-1).

Formulir baru memerlukan nama, email, telepon, pesan, dan persetujuan penggunaan data untuk tindak lanjut. Tidak menerima lampiran; bukti garansi tetap menggunakan aplikasi bantuan. Endpoint memvalidasi origin terhadap origin situs yang dikonfigurasi, tipe dan batas badan JSON 24 KB, serta panjang dan format setiap kolom.

Turnstile divalidasi di server dengan pemeriksaan `success`, hostname, dan action `main-site-lead`; kesalahan layanan tidak meloloskan pengiriman. Token sekali pakai harus diperbarui saat retry sesuai [dokumentasi Cloudflare](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/). Tanpa konfigurasi provider atau database, endpoint gagal tertutup. Ini tidak membuktikan bahwa semua bot dapat dicegah.

`main_site_leads` privat menggunakan RLS tanpa izin untuk `anon`/`authenticated`; hanya server service-role boleh mengakses. RPC penerimaan menyerialkan pemeriksaan untuk mencegah duplikasi idempotency ID dan membatasi 5 kiriman per email per 24 jam serta 200 kiriman total per jam. Batas ini adalah pilihan implementasi awal agen dalam otorisasi pemilik, bukan hasil pengukuran volume produksi. Inbox admin menyediakan pagination 50 catatan dan status `new`, `in_progress`, `resolved`; setiap API memeriksa sesi, dan mutasi memeriksa origin.

## Notifikasi

Notifikasi dipisahkan dari penyimpanan formulir. Pekerja mengambil paling banyak 20 pesan menggunakan lease database 15 menit dan `skip locked`; kegagalan SMTP tidak menghapus kiriman. Email berisi tautan inbox privat dan referensi, bukan data pribadi pelanggan. SMTP memakai TLS terverifikasi pada port 465. Perintah bawaan hanya dry run; `--send` mengirim ke alamat admin yang dikonfigurasi. Pekerja belum dijadwalkan atau dijalankan mengirim pada sesi implementasi.

Pengiriman email bersifat setidaknya sekali: kegagalan setelah SMTP menerima email tetapi sebelum acknowledgement database dapat menghasilkan duplikasi setelah lease habis. `Message-ID` stabil membantu identifikasi, bukan jaminan tepat sekali. Konfigurasi penerima dan retensi data harus direkonsiliasi dengan pemilik operasional sebelum rilis; tidak ada penghapusan kiriman lama secara otomatis.

Lihat [penyiapan situs utama](../../setup/main-site.md) untuk urutan lokal dan batas produksi.

<a id="purchase-and-checkout"></a>
## Pembelian dan checkout

Pembelian dibangun bertahap berdasarkan [keputusan 17 November 2026](#decision-2026-11-17) ("Checkout menyusul").

### Tahap 1: tanpa keranjang

- Tidak ada keranjang, halaman checkout, atau pembuatan pesanan di situs utama pada tahap 1.
- Aturan tampilan berlaku generik dan tidak memakai penanda khusus satu produk. Produk `simple` yang `purchasable` dan memiliki harga menampilkan harga dan tombol pesan lewat WhatsApp/Hubungi Kami. Saat ini hanya produk 7266 yang memenuhi syarat itu (harga Rp350.000 menurut inventaris 23 Oktober 2026).
- Produk `external` tetap menampilkan tombol marketplace yang tervalidasi seperti dijelaskan di bawah. Produk `simple` tanpa harga atau tidak dapat dibeli tidak menampilkan tombol beli.
- Nomor WhatsApp pemesanan belum ditetapkan; lihat asumsi pada keputusan 17 November 2026.
- Diimplementasikan dan diverifikasi lokal terhadap fixture dan `release.json` nyata pada build lokal (produk 7266 menampilkan Rp350.000 dan tombol WhatsApp dengan nomor uji tiruan lokal, bukan nomor pemilik); belum diverifikasi pada deployment. Aturan generik tombol "Pesan lewat WhatsApp" hanya tampil bila `GASCOMP_MAIN_SITE_WHATSAPP` terisi.

### Tahap 2: checkout JavaScript

Checkout penuh tetap menjadi syarat penerimaan tahap 2 dan dimulai setelah pemilik memberi data rekening dan ongkir. Penerimaan tahap 2 mengikuti keputusan 23 Oktober 2026 di bawah.

### Riwayat: keputusan 23 Oktober 2026 (disesuaikan)

Keputusan ini disesuaikan oleh keputusan 17 November 2026: kewajiban checkout di situs tidak dibatalkan, tetapi ditunda ke tahap 2 dan pada tahap 1 diganti sementara oleh tombol pesan. Teks aslinya dipertahankan sebagai riwayat.

Dicatat pada 23 Oktober 2026, berdasarkan jawaban pemilik "Pertahankan checkout di situs" setelah inventaris terautentikasi menemukan produk 7266 masih dapat dibeli melalui keranjang WooCommerce. Produk ini tidak boleh diam-diam dialihkan menjadi formulir kontak atau tautan marketplace. Pemilik kemudian meminta metode pembayaran dan ongkir disamakan dengan sebelumnya; jangan memilih provider atau tarif pengganti tanpa sumber. Pemilik tidak menyatakan alasan tambahan.

Penerimaan: pelanggan dapat menambahkan produk, meninjau jumlah/harga yang dihitung server, memilih pengiriman dan metode pembayaran yang memang dikonfigurasi, serta memperoleh pesanan tersimpan tanpa duplikasi. Metode pembayaran, ongkir, pengurangan stok, notifikasi dan penanganan pembayaran gagal harus direkonsiliasi sebelum cutover. Jangan menyatakan pesanan lunas dari status klien. Bukti saat ini baru inventaris; belum ada checkout JavaScript yang diterapkan atau transaksi uji.

Sebanyak 42 produk bertipe `external` menggunakan tautan Shopee pada sumber terautentikasi. Ekspor mempertahankan `add_to_cart.url` hanya untuk produk eksternal, mendekode entitas HTML WooCommerce dan memvalidasi HTTPS, hostname, tanpa kredensial/port/fragment. Tautan panjang dibatasi pada toko `780929103`; tautan pendek `s.shopee.co.id` dari sumber tetap disimpan. Tujuan pendek akhirnya belum diverifikasi. Renderer memvalidasi kembali tujuan sebelum menampilkan tombol bilingual. Tidak ada request checkout atau penempatan pesanan saat migrasi katalog.

<a id="php-plugin-equivalents"></a>
## Padanan JavaScript untuk plugin PHP `gascomp-site-tools`

Dicatat pada 17 November 2026 atas permintaan pemilik: "Gunakan REA juga. syaa ingin mengganti bahasa pemrograman. jadi bahasa JavaScript.", lalu "jalan gunakan /router". Audit dilakukan lewat router: `brainstormer` (Fable 5.2) dengan opini kedua Codex `gpt-6-astra` (`CODEX_RESULT status=ok`); keduanya sepakat pada butir inti. Kesimpulannya: perilaku inti sudah berpadanan, lima kekurangan kecil dan satu skrip baru dikerjakan pada hari yang sama. Sumber PHP di `masalah/gascomp-site-tools/` tetap menjadi referensi baca-saja; repositori Git-nya terpisah dan setiap push ke branch `wp-site-tools` ter-deploy ke WordPress live, jadi tidak diubah oleh pekerjaan ini.

Pembaruan 18 November 2026: atas perintah pemilik ("Hapus aja yang masih berhubungan sama .php kita kan udah migrasi ke rust") salinan lokal `masalah/gascomp-site-tools/` dan `masalah/gascomp-site-tools.zip` dipindahkan ke Trash macOS. Sebelum dihapus diperiksa: pohon kerjanya bersih dan `HEAD` lokal `0d17cc7` sama dengan `origin/wp-site-tools` di GitHub, sehingga riwayatnya tidak hilang. Branch di GitHub dan plugin yang terpasang di WordPress live tidak disentuh, karena WordPress masih menjadi situs live dan mengubah branch itu mengubah situs. Tabel padanan di bawah tetap berlaku sebagai catatan; nama berkas PHP di dalamnya merujuk ke branch tersebut.

Bukti perilaku live berasal dari capture REA (`.data/main-site/rea/page-kontak.json`, `page-join-reseller.json`, `page-join-gascomp.json`): formulir `gst-form` mengirim `multipart/form-data` ke `/wp-admin/admin-post.php` dengan kolom nama, email, telepon, pesan, kolom jebakan `gst_hp`, dan nonce. Formulir tidak dikirim saat pemeriksaan. Formulir klaim garansi di `/dll/` tidak di-capture karena jalur publiknya dialihkan ke aplikasi bantuan.

Bukti tambahan: lima capture situs baru dari build lokal (`/`, `/kontak/`, `/join-reseller/`, `/product/`, `/panduan-instalasi/`) berada di `.data/main-site/rea-local/` dengan skenario yang sama seperti capture live, beserta lima hasil `compare-web-captures` (`compare-*.json`, status `changed` sebagaimana diharapkan karena desainnya berbeda). Folder itu sengaja terpisah dari `.data/main-site/rea/` agar tidak terbaca sebagai capture live oleh `build-ledger.mjs`. Menurut bukti itu, halaman live memuat satu permintaan ke `cdn-reach.hostinger.com`, mengirim formulir POST ke `/wp-admin/admin-post.php`, memuat formulir newsletter GET ke `/kontak/`, dan hanya mengirim header `content-security-policy`. Halaman baru tidak membuat permintaan keluar origin, tidak punya formulir ke admin-post maupun newsletter (hanya formulir pencarian GET di katalog dan panduan), dan mengirim `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Content-Security-Policy`, dan `X-Robots-Tag`.

| Berkas PHP | Fungsi | Padanan JavaScript | Status |
| --- | --- | --- | --- |
| `includes/forms.php` | Menerima formulir kontak dan reseller, menyimpan kiriman secara privat, mengirim email | `src/features/main-site/model/lead.mjs`, `server/leads.ts`, `components/lead-form.tsx`, `src/app/api/main-site/leads/route.ts`, inbox `/admin/main-site/inbox`, `scripts/main-site/send-notifications.mjs` | Diimplementasikan; nonaktif di tahap 1 lewat `GASCOMP_MAIN_SITE_LEADS_ENABLED` |
| `includes/forms.php` (`gst_hp`) | Kolom jebakan bot: bot menerima jawaban sukses dan tidak ada yang disimpan | `honeypotTripped` di `model/lead.mjs`, kolom tersembunyi `gst_ref` di `lead-form.tsx` (nama non-semantik agar tidak terisi otomatis peramban); bot menerima jawaban sukses tanpa verifikasi maupun penyimpanan | Diporting 17 November 2026 |
| `includes/forms.php` (`gst_store_upload`) | Unggahan gambar/PDF ke pustaka media | Tidak diporting ke situs utama; bukti garansi diterima aplikasi bantuan | Sengaja tidak dibawa |
| `includes/layout.php`, `assets/layout.*` | Header, menu, menu ponsel, footer | `components/public-chrome.tsx`, `public.css` | Diimplementasikan dengan desain di branch |
| `includes/layout.php` (`gst_nav_list`, `gst_current_path`) | Penanda menu aktif | `aria-current="page"` dan kelas `is-active` pada nav desktop dan panel ponsel di `components/public-chrome.tsx`, `public-page.tsx`, `public.css` | Diporting 17 November 2026 |
| `assets/layout.js` | Perilaku menu ponsel | Tetap `<details>` native: Escape menutup dan mengembalikan fokus ke `summary`, menutup sesudah tautan dipilih, label "Buka menu" dan "Tutup menu" | Diporting 17 November 2026 |
| Kartu daftar (tanpa padanan PHP langsung) | Tanggal dan gambar kartu | Tanggal kartu sebagai `<time dateTime>`; empat gambar kartu pertama `loading="eager"` | Diperbaiki 17 November 2026 |
| `includes/layout.php` (newsletter) | Formulir newsletter yang hanya meneruskan email ke `/kontak/` | Tidak ada | Sengaja tidak dibawa |
| `includes/widget-classes.php` `wc-categories`, `woocommerce-products` | Grid kategori dan produk | `components/listing-view.tsx`, beranda di `public-page.tsx` | Diimplementasikan |
| `woocommerce-breadcrumb`, `woocommerce-product-title` | Remah roti dan judul produk | `components/product-view.tsx`, `structured-data.tsx` | Diimplementasikan |
| `loop-grid` | Grid panduan | Daftar panduan di `/panduan-instalasi/` | Diimplementasikan |
| `form` | Markup formulir | `components/lead-form.tsx` | Diimplementasikan; nonaktif di tahap 1 |
| `testimonial-carousel`, `countdown`, `assets/widgets.js` | Carousel testimoni dan hitung mundur evergreen | Tidak ada | Sengaja tidak dibawa (klaim pemasaran dan urgensi yang belum terverifikasi) |
| `includes/widgets.php` | Pendaftaran widget Elementor dan pengganti placeholder | Tidak diperlukan tanpa Elementor | Tidak berlaku |
| `maintenance.php` (blok pengerasan `.htaccess`) | Menolak ekstensi mirip PHP, direktori plugin/tema, berkas dump/cadangan, dan berkas titik | `GONE_SOURCES` di `model/routes.ts` (respons 410, lihat [paritas URL](#url-parity)) dan `scripts/main-site/hardening-check.mjs` (`npm run main-site:hardening`) | Diporting 17 November 2026 |
| `includes/cleanup.php`, `maintenance.php` | Pemeriksaan dan pembersihan sisa peretasan WordPress | `hardening-check.mjs`: pemeriksaan BACA-SAJA, 25 probe (bentuk berkas dump/arsip/backdoor, `wp-config.php`, `xmlrpc.php`, log plugin, listing uploads, PHP di uploads, berkas titik, permukaan admin/API saat leads mati) harus menjawab 404 atau 410 tanpa `Location` ke origin lain, dan `/` harus 200 dengan empat header keamanan. Mengikuti satu lompatan garis-miring-akhir milik situs sendiri | Diporting sebagai pemeriksaan; operasi penghapusan tidak dibawa |
| `includes/spam-cleanup.php` | Aturan pembuangan konten spam | Aturan `spam-slug` di `model/triage.mjs` (token pada segmen slug; token ambigu seperti `slot` atau `bet` hanya bersama token lain) dan `normalizeHtml` di `model/content.mjs` yang membuang seluruh subpohon blok tersembunyi yang disuntikkan (`so-news-block`, `data-batch`, gaya di luar layar) dan menghitungnya sebagai `removed["hidden-injection"]`; catatan seperti itu menjadi `needs-agent` | Diporting 17 November 2026 |
| `includes/repair.php` dan operasi pembersihan lain (hapus berkas, akun, `.htaccess`, cache) | Operasi sekali jalan atas WordPress | Tidak diterjemahkan menjadi endpoint | Operasi pensiun, bukan fitur publik |
| `gascomp-site-tools.php` | `DISALLOW_FILE_EDIT`, pembersihan cache LiteSpeed/Elementor | Tidak diperlukan: tidak ada editor berkas maupun cache halaman WordPress | Tidak berlaku |

Perbedaan perilaku yang disengaja pada formulir: perlindungan CSRF memakai pemeriksaan origin dan Turnstile sebagai pengganti nonce WordPress; kiriman disimpan di tabel privat `main_site_leads`, bukan sebagai post; email pemberitahuan hanya berisi tautan inbox dan referensi, bukan isi kiriman; alamat IP pengirim tidak dicatat.

Hanya tiga penanda dari PHP (kelas `so-news-block`, atribut `data-batch`, gaya `left:-9999px`) yang membuang subpohon. Gaya penyembunyian umum seperti `display:none` atau `font-size:0` dipakai tema untuk konten sah, sehingga isinya dipertahankan dan hanya dihitung sebagai `removed["hidden-style"]`; kedua hitungan menjadikan catatan `needs-agent`. Pada data sekarang 0 catatan terkena `hidden-injection`; triage ulang (dry run) memberi angka yang sama (302 `keep` otomatis, 10 `drop`, 44 perlu tinjauan), dan satu `drop` berpindah dari `spam-topic` ke `spam-slug`. `review.json` yang disetujui tidak diubah. Mode utama juga mematikan `poweredByHeader` di `next.config.ts`.

Sengaja tidak diporting: operasi pembersihan WordPress, newsletter, countdown, dan unggahan formulir. Carousel testimoni belum dibawa dan menunggu jawaban pemilik (empat testimoni lama belum dikonfirmasi asli dan boleh tampil; rekomendasi audit: jangan tampilkan sampai dikonfirmasi).
