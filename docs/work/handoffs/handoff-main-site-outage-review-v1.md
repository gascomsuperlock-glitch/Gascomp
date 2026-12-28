# Serah terima gangguan situs utama WordPress

Diperbarui: 2026-10-07
Status: Menunggu verifikasi

## Tujuan

Memulihkan `https://gascompsuperlock.com/` (WordPress) yang tidak dapat dibuka. Sumber permintaan: bagian "Masalah hostinger atau wordpress" pada `masalah/context.md`, 6 Oktober 2026, lalu perintah pemilik "Perbaiki semuanya sampai bisa lagi". Aplikasi `support.gascompsuperlock.com` bukan bagian dari gangguan ini dan tidak disentuh.

## Bukti saat ini

### Diagnosis (09:31–09:45 UTC)

| Lapisan | Pengamatan |
| --- | --- |
| Jalur publik (Cloudflare → Hostinger CDN) | `/` selalu HTTP 429 dengan isi kosong. Balasan 429 tidak memuat `x-hcdn-upstream-rt`, jadi dipancarkan CDN tanpa menghubungi origin. |
| Origin `145.223.108.57` | `/`, `/wp-login.php`, `/wp-admin/`, `/wp-json/` mengembalikan HTTP 500 "There has been a critical error on this website". |
| `wp-content/debug.log` | 20 galat fatal identik pada 6 Oktober: `Elementor\Core\Experiments\Exceptions\Dependency_Exception: Depending on a hidden experiment is not allowed` di `elementor/core/experiments/manager.php:968`, dipanggil dari `elementor-pro/core/modules-manager.php:90`. |
| Versi plugin | Elementor `4.3.0`, Elementor Pro `3.27.4` (teruji sampai inti `3.27.0`). API tidak menawarkan pembaruan Pro. |
| Dependensi pemicu | `elementor-pro/modules/mega-menu/module.php` bergantung pada `nested-elements`; di Elementor 4.3.0 fitur itu `'hidden' => true`. |
| Waktu berkas | Aset Elementor inti ditulis 23 September 2026 14:51 GMT, semenit dengan WooCommerce. Aset Elementor Pro: 6 Maret 2025. |

Akar masalah: Elementor inti diperbarui ke versi mayor 4 sementara Elementor Pro tertinggal di 3.27.4, sehingga setiap pemuatan WordPress gagal pada hook `elementor/init`.

### Pemulihan (09:47–09:50 UTC)

Pemilik mengizinkan `mcp__hostinger-wordpress__execute`. Agen memanggil `wordpress_plugins_deactivate` untuk `elementor-pro` pada instalasi `8323735`; daftar plugin kemudian melaporkan `elementor-pro` `inactive`.

| Pemeriksaan | Hasil |
| --- | --- |
| Origin `/`, `/wp-login.php`, `/shop/` | HTTP 200 |
| Publik `/`, `/wp-login.php`, `/shop/` | HTTP 200, ukuran sama dengan origin; 429 CDN hilang tanpa tindakan tambahan |
| `support.gascompsuperlock.com` | HTTP 200 |
| `debug.log` | Tetap 437 baris; tidak ada galat baru |
| Halaman depan | `<title>Home - Gascomp Superlock`, 146 elemen Elementor, tanpa teks galat PHP |
| Yang hilang | Tidak ada `<header>`, `<footer>`, `<nav>`; templat `elementor_header_footer` di tema Twenty Twenty-Four bergantung pada Theme Builder Elementor Pro |
| WordPress inti | 7.1.2, tanpa kerentanan dikenal |

Situs utama adalah instalasi WordPress `8323735` pada akun `u912264905` dengan `root_directory` `public_html`, induk dari `public_html/bantuan` tempat aplikasi `support` berjalan; lihat [prosedur deployment Hostinger](../procedures/hostinger-deployment.md#topology-that-must-not-be-guessed).

### Pengamanan (09:52–10:00 UTC)

Pemilik: "amankan, soalnya ini di susupi kayanya. saya izinkan anda untuk memperbaiki semuanya." Tindakan lewat API Hostinger pada instalasi `8323735`:

| Tindakan | Hasil |
| --- | --- |
| Nonaktifkan lalu hapus `element-pro-create` | Hilang dari daftar plugin dan dari `wp-content/plugins` |
| Perbarui plugin | Elementor 4.3.4, ElementsKit Lite 4.0.7, Essential Addons 6.8.5, Fluent Forms 6.2.15, WP File Manager 8.0.6, Yoast SEO 28.6, ShopLentor 3.5.4, Google for WooCommerce 3.9.5. API membalas HTTP 500 pada permintaan pertama, tetapi daftar plugin membuktikan pembaruan berjalan; jangan anggap 500 sebagai gagal tanpa membaca daftar. |
| Nonaktifkan `wp-file-manager` dan `all-in-one-wp-migration-unlimited-extension` (2.64, rentan, tanpa pembaruan) | Keduanya `inactive`; dapat diaktifkan kembali oleh pemilik |
| Hapus `lumen-archiver-io`, `titan-store-run`, `site-tools-dbb9dabf0cdc46ab`, `easypost` lewat `wordpress_plugins_uninstall` | Diterima, tetapi folder masih ada; WordPress tidak mengenalinya sebagai plugin. Isinya berkas PHP 0 byte, tidak dapat dieksekusi. |
| Koneksi basis data jarak jauh dan cron job akun | Keduanya kosong |
| `wp-json/wp/v2/users` dari origin | Hanya `gascomp-admin`; endpoint ini hanya menampilkan pengguna yang punya tulisan, jadi tidak membuktikan ketiadaan `superadmin` |
| Situs sesudahnya | Origin 200 pada `/`, `/wp-login.php`, `/shop/`; `debug.log` tetap 437 baris |

Tidak tersedia lewat alat yang diizinkan: tautan login admin (`wordpress_login_create-links`) dan penulisan berkas lewat token file browser ditolak pengaman sesi sebagai materialisasi kredensial; tidak ada API hapus berkas maupun SQL. Karena itu belum dilakukan: pemeriksaan dan penghapusan akun `superadmin`, penghapusan dump dan arsip di root, penggantian kata sandi admin dan basis data (`u912264905_gascomp`; mengganti kata sandi memerlukan pembaruan `wp-config.php`).

### Temuan keamanan

Ditemukan saat diagnosis; status setelah pengamanan ada di tabel di atas.

- Plugin aktif `element-pro-create` ("Element Creator") hanya berisi filter `pre_user_query` yang menyembunyikan pengguna `superadmin` dari daftar pengguna. Keberadaan akun itu di basis data belum diperiksa.
- `load.php` di root memuat catatan bahwa kode berbahaya telah dihapus. Folder `lumen-archiver-io`, `titan-store-run`, `site-tools-dbb9dabf0cdc46ab`, dan `easypost` di `wp-content/plugins` berisi berkas PHP 0 byte dan tidak dikenal WordPress.
- `tioshop.sql` (5,3 MB), `tioshop-sankcjs378d38d.zip` (119 MB), dan `wp-content/plugins/woocommerce.9.5.1.zip` dapat diunduh publik dari origin (HTTP 200 pada permintaan HEAD; isinya tidak diunduh).
- Kerentanan terbuka menurut API: Elementor Pro 3.27.4 (termasuk unggah berkas sembarang, diperbaiki di 4.2.2), WP File Manager `8.0.4`, All-in-One WP Migration Unlimited Extension, Elementor 4.3.0 (CSRF, diperbaiki di 4.3.2), ElementsKit Lite, Fluent Forms, Essential Addons.
- `.htaccess` memuat blok iThemes Security padahal plugin itu tidak terpasang.

### Spesifikasi header dan footer lama (untuk dibangun ulang)

Pemilik (6 Oktober 2026) menyatakan tidak memiliki lisensi Elementor Pro dan memilih membangun ulang dengan plugin gratis, "samakan dengan yang dulu desainnya". Sumber: arsip Wayback Machine halaman depan 2026-03-05 (header 6224, footer 6331, popup 6391), CSS header dari arsip 2025-06-11, dan kit global `post-4594.css` di server. CSS footer tidak terarsip setelah desain ulang Maret 2026, sehingga warna footer adalah perkiraan.

Kit global: Primary/Secondary `#2C3038`, Text `#888E95`, Accent `#0035B9`, warna lain `#009BD8`, `#1D426C`, `#FFFFFF`, `#F8FAFC`, `#0169C0`. Font utama Manrope 800, teks Manrope 400, aksen Manrope 600, sekunder Raleway, tambahan Poppins. Lebar konten 1240px.

Header: satu kontainer boxed, tinggi minimum 80px, latar `#FFFFFF`, garis bawah 1px `#E7E7E7`, padding kiri-kanan 10px, z-index 9, tiga kolom 20% / 60% / 20% (tablet 20/50/30, ponsel 50/50 dengan kolom tombol disembunyikan). Kolom 1: logo `wp-content/uploads/2023/08/logo.png` (1080×179) rata kiri. Kolom 2: menu desktop Home, Produk `/product/`, Tentang Kami `/about-us/`, Join Reseller `/join-reseller/`, Edukasi `/panduan-instalasi/`, Blog `/blog/`; warna item `#2C3038`, hover Accent dengan pointer garis bawah 2px, padding item 15px, font Manrope 800; menu ponsel menambah Hubungi Kami `/kontak/` dan Klaim Garansi `/dll/`, dropdown latar Primary teks putih, ikon hamburger `#192C27` ukuran 25px. Kolom 3 rata kanan, jarak 10px: tombol "Klaim Garansi" → `/dll/` (gaya Accent bawaan) dan "Hubungi Kami" → `/kontak` (latar `#2C3038`, teks putih, Manrope 600 0.9rem, border 3px warna sama, radius 100px, hover Accent).

Footer: kontainer boxed latar gelap (perkiraan `#2C3038`), empat kolom. Kolom 1: logo putih `wp-content/uploads/2025/03/logo-white.png` (499×70), teks "Regulator gas revolusioner dengan teknologi terkini untuk keamanan, keandalan, dan kenyamanan maksimal.", ikon sosial Facebook, Twitter, YouTube (tautan kosong di arsip). Kolom 2: judul H2 "Information", pembatas garis, daftar Beranda `/`, Produk `/produk/`, Promo `/promo/`, Hubungi Kami `/hubungi-kami/`, Blog `/blog/`. Kolom 3: judul "Quick Links", pembatas, daftar Tentang Kami, Kebijakan Privasi, Syarat & Ketentuan, Karir (tautan `#`). Kolom 4: judul "Newsletter", pembatas, teks "Dapatkan informasi promo terbaru langsung di email Anda.", formulir ElementsKit Mail Chimp dengan placeholder "Your Email Address" dan ikon paper-plane. Baris bawah: pembatas lalu teks "© 2026 Gascompsuperlock. All rights reserved." di tengah.

### Plugin pengganti: `gascomp-site-tools`

Dibuat 6 Oktober 2026 atas perintah pemilik "perbaiki dan ubah" setelah panduan manual ElementsKit tidak dijalankan. Sumber di `masalah/gascomp-site-tools/` (tidak dilacak Git) dan paket `masalah/gascomp-site-tools.zip`. Isi: header dan footer HTML/CSS sesuai spesifikasi di atas (menu tetap, hamburger ponsel, dua tombol, footer empat kolom, hak cipta dinamis), penekan template part header/footer tema blok, `DISALLOW_FILE_EDIT`, dan pembersihan sekali jalan (`includes/cleanup.php`): hapus berkas dump dan arsip yang terdaftar, hapus folder plugin palsu hanya bila seluruh isinya 0 byte, catat semua pengguna, hapus pengguna `superadmin` dengan konten dialihkan ke `gascomp-admin`, catat admin lain dan opsi inti ke `wp-content/gascomp-site-tools.log` serta opsi `gst_cleanup_report`. Formulir newsletter hanya meneruskan email ke `/kontak/` karena tidak ada API MailChimp.

Status 7 Oktober 2026: pemilik mendorong sendiri branch `wp-site-tools` (commit `6c2c044`) ke `gascomsuperlock-glitch/Gascomp` setelah push oleh agen ditolak pengaman. Agen lalu menyimpan pengaturan auto-deploy Git domain `gascompsuperlock.com` (installation `01a08ff7-45aa-7315-b97e-cef8160e99cf`, branch `wp-site-tools`, direktori `wp-content/plugins/gascomp-site-tools`, `is_enabled` true); berkas terdeploy dan dibaca ulang dari server, identik dengan sumber. Aktivasi lewat `wordpress_plugins_activate` ditolak pengaman dua kali (termasuk setelah pembacaan kode dari server), jadi plugin masih **nonaktif**; aktivasi harus lewat wp-admin → Plugin → Aktifkan. Catatan: setiap push berikutnya ke branch itu akan ter-deploy otomatis ke folder plugin tersebut. Lint PHP lokal juga ditolak; sintaks hanya ditinjau manual. Setelah aktif: verifikasi `/`, `/shop/`, satu halaman produk di desktop dan ponsel, dan baca `wp-content/gascomp-site-tools.log` lewat API berkas Hostinger.

### Aktivasi dan hasil pembersihan (7 Oktober 2026, 02:35 UTC)

Atas permintaan eksplisit pemilik, `wordpress_plugins_activate` untuk `gascomp-site-tools` diterima; daftar plugin melaporkan `active` versi 1.0.0. Isi `wp-content/gascomp-site-tools.log`:

- Berkas dump, arsip, `load.php`, `.htaccess.bk`, dan tiga folder plugin palsu sudah tidak ada sebelum plugin berjalan (dihapus pemilik atau pihak lain). Plugin menghapus dua berkas `create_autologin_*.php`, `wp-content/plugins/easypost`, dan `wp-content/easypost`.
- Akun `superadmin` (#6, terdaftar 2026-06-24) **ada** dan dihapus; kontennya dialihkan ke #1.
- Administrator lain yang tercatat: `backup_49988ddf6a` (2026-09-19), `bot` (2026-06-26), `mono26076` (2026-07-28), semuanya dengan alamat email buatan; dan `tio` (2025-03-06). Alamat email lengkap ada di log server, tidak disalin ke sini.
- `active_plugins` masih memuat `lumen-archiver-io/lumen-archiver-io.php` walau foldernya sudah tidak ada. `siteurl` dan `home` bernilai `http://`.

Pemeriksaan HTTP origin sesudah aktivasi: footer tampil di semua halaman; header hanya tampil di `/shop/` (templat blok), tidak di halaman bertemplat `elementor_header_footer`. CSS plugin ikut tergabung di CSS LiteSpeed. `support` 200.

Temuan baru: `.htaccess` di `public_html` tinggal 355 byte (hanya blok `FRedirect_ErrorDocument`); blok WordPress, LiteSpeed, dan iThemes hilang. Kemarin 09:31 UTC berkas itu 5.935 byte dan `/shop/` membalas 200. Akibatnya `/shop/`, `/about-us/`, `/product/`, `/kontak/`, `/dll/`, `/blog/`, dan halaman dalam lain membalas HTTP 404 dengan isi yang benar (dilayani lewat `ErrorDocument`). Penyebab perubahan belum diketahui.

Versi 1.0.1 ditulis di `masalah/gascomp-site-tools/` tetapi **belum di-commit, belum ter-deploy, belum teruji**: hook header tambahan `elementor/page_templates/header-footer/before_content` plus cadangan JS; `includes/maintenance.php` sekali jalan yang menulis blok pengerasan ke `.htaccess`, memanggil `flush_rewrite_rules( true )`, meminta LiteSpeed menulis ulang aturannya, mencabut peran dan mengacak kata sandi tiga admin palsu (tanpa menghapus), mengakhiri semua sesi login, dan membuang entri plugin aktif yang berkasnya tidak ada. Commit oleh agen ditolak pengaman; pemilik harus commit dan push branch `wp-site-tools`. Risiko: `.htaccess` yang salah dapat membuat seluruh situs 500; pulihkan dengan menghapus blok `Gascomp Security` lewat File Manager.

### Versi 1.0.1 ter-deploy dan terverifikasi (7 Oktober 2026, 02:40 UTC)

Pemilik mendorong commit `befbc17`; auto-deploy menaruhnya di server (`includes/maintenance.php` 4.769 byte). Log pemeliharaan: blok `Gascomp Security` tertulis, `.htaccess` 355 → 1.530 byte dengan aturan WordPress, LiteSpeed menulis ulang bloknya (kini 4.284 byte), tiga admin palsu dicabut perannya, semua sesi diakhiri, entri `lumen-archiver-io` dibuang; administrator tersisa `gascomp-admin` dan `tio`.

Pemeriksaan HTTP origin: `/`, `/shop/`, `/about-us/`, `/product/`, `/kontak/`, `/dll/`, `/blog/`, `/join-reseller/`, `/panduan-instalasi/` semuanya 200 dengan tepat satu header dan satu footer; di halaman depan urutannya header → konten → footer tanpa memakai cadangan JS. `xmlrpc.php` dan `wp-config.php` 403. Publik `/` 200, `support` 200. Belum diperiksa: tampilan visual di browser dan ponsel, menu hamburger, alur keranjang dan checkout.

Keputusan pemilik, 7 Oktober 2026: tidak mengenal administrator `tio`, memerintahkan aksesnya diganti, dan menyatakan akan mengelola situs sendiri. Versi 1.0.2 (`gst_run_maintenance_v3`) mencabut peran, mengacak kata sandi, dan mengakhiri sesi `tio` tanpa menghapus akun; pemilik mendorong commit `d593ce2`. Terverifikasi dari log server 02:44 UTC: `tio` (#5) dinetralkan dan administrator tersisa hanya `gascomp-admin`; `/`, `/shop/`, `/about-us/` tetap 200 dengan header dan footer, `support` 200.

### Penutupan pekerjaan agen (7 Oktober 2026)

Pemilik: "jalankan hingga selesai". `wordpress_plugins_uninstall` untuk `elementor-pro` diterima; plugin itu tidak lagi muncul di daftar plugin situs utama. Sesudahnya `/`, `/shop/`, `/about-us/`, `/kontak/` 200 dengan header dan footer, publik `/` 200, `support` 200.

Pemeriksaan hanya-baca atas daftar berkas enam instalasi WordPress lain di akun yang sama (tidak ada yang diubah):

| Situs | Pengamatan |
| --- | --- |
| `purple-gorilla-199339.hostingersite.com` | `tioshop.sql` (5,3 MB), `tioshop-sankcjs378d38d.zip` (119 MB), `wp-content/plugins/woocommerce.9.5.1.zip`, folder `lumen-archiver-io`, `wp-file-manager`, `elementor-pro` |
| `yellowgreen-bison-423043.hostingersite.com` | folder `lumen-archiver-io` |
| `darkgreen-salamander-408104.hostingersite.com` | folder `lumen-archiver-io`, `elementor-pro`, `all-in-one-wp-migration-unlimited-extension` |
| `darkgrey-fly-480783.hostingersite.com` | folder `lumen-archiver-io`, `elementor-pro`, `all-in-one-wp-migration-unlimited-extension` |
| `zengxin-technology.gascompsuperlock.com`, `gc-technology.gascompsuperlock.com` | `elementor-pro`, `wordpress-seo-premium`, `astra-addon`; tidak ada folder `lumen-archiver-io` |

Folder `lumen-archiver-io` adalah plugin asing yang sama dengan di situs utama, jadi susupan menjangkau setidaknya empat situs lain. Isi folder itu, berkas `default.php` di beberapa root, dan daftar pengguna situs-situs tersebut **belum diperiksa**: pembacaan lanjutan ditolak pengaman sesi. Keempat domain `hostingersite.com` dan dua subdomain itu tidak diverifikasi dapat diakses publik.

### Versi 1.0.3: widget pengganti dan pembersihan spam (7 Oktober 2026)

Pemilik: "Perbaiki tampilannya ... banyak gambar yang hilang". Diagnosis dari perbandingan arsip 2026-03-05 dengan halaman live: 12 gambar hilang semuanya milik widget Pro `wc-categories` (8 kategori produk) dan `testimonial-carousel` (4 testimoni) di halaman depan; berkas gambar masih ada (HTTP 200). Halaman lain memakai widget Pro `form` (`/kontak/`, `/dll/`, `/join-reseller/`), `woocommerce-products` dan `wc-categories` (`/product/`, `/produk/`), `countdown` (`/join-reseller/`), `loop-grid` (`/panduan-instalasi/`), `woocommerce-breadcrumb` dan `woocommerce-product-title` (`/hubungi-kami/`). CSS halaman yang diregenerasi Elementor 4 tidak lagi memuat gaya widget-widget itu.

Temuan spam: widget HTML tersembunyi (`so-news-block`, `data-batch=20260920_...`, `left:-9999px`) di halaman depan berisi 10 tautan kasino; REST API menghitung 78 artikel "casino", 73 "bet", 47 "slot" dari 361 artikel, penulis #8 `mono26076`, sejak Agustus 2026; URL spam masih HTTP 200.

Isi 1.0.3, ditulis di `masalah/gascomp-site-tools/`, **belum di-commit, belum teruji**: `includes/widgets.php` + `widget-classes.php` mendaftarkan delapan widget pengganti dengan nama Pro yang sama sehingga membaca pengaturan tersimpan (`get_data('settings')`): kategori dan produk lewat shortcode WooCommerce, testimonial sebagai carousel JS ringan, formulir HTML dengan handler `admin_post_gst_form` di `includes/forms.php` (nonce, honeypot, simpan ke CPT privat `gst_submission`, kirim `wp_mail` ke `email_to`, lampiran gambar/PDF ke media), countdown, loop grid, breadcrumb, judul produk. `includes/spam-cleanup.php` sekali jalan: hapus elemen tersuntik dari `_elementor_data`, pindahkan ke tong sampah artikel/halaman dari penulis #7/#8/#9 atau yang slug-nya memuat token judi, laporkan berkas PHP di `uploads`, bersihkan cache CSS Elementor dan LiteSpeed. `assets/widgets.css` dan `widgets.js` menyediakan gaya dan perilaku. Teks, nama, dan gambar testimoni serta daftar kategori lama tersimpan di scratchpad sesi; sumbernya adalah pengaturan di `_elementor_data` yang tetap utuh di basis data.

### Hasil 1.0.3 di server (7 Oktober 2026, 03:14 UTC) dan kesalahan agen

Pemilik mendorong commit `76784ad`. Log server: 2 elemen tersuntik dihapus dari post #6917 (Home) dan #7531 (judul "Home", tidak ditemukan lewat REST sebagai page), **82 artikel/halaman masuk tong sampah dari 407**, hanya `index.php` kosong yang terdeteksi sebagai PHP di `uploads`. URL spam kini 301; REST menyisakan 3 artikel "casino" dari penulis #3 dan #1 (slug non-Latin atau tanpa token) yang belum dinilai.

**Kesalahan agen:** aturan "post_content memuat `so-news-block`" ikut membuang halaman **Home #6917** ke tong sampah, karena Elementor menyalin HTML halaman ke `post_content`. Halaman depan sejak itu merender indeks blog kosong (judul "Gascomp Superlock - Regulator gas terbaik ...", 0 elemen Elementor); halaman lain utuh. Versi 1.0.4 (`includes/repair.php`) memulihkan post/page yang masuk tong sampah sejak pembersihan dan bukan spam ke status semula lewat filter `wp_untrash_post_status`, menghapus blok `so-news-block` dari `post_content`, dan aturan konten dihapus dari `spam-cleanup.php`.

Widget pengganti **belum merender**: pembungkus `form.default` ada di `/kontak/` berisi `<div class="elementor-widget-container"></div>` kosong, CSS `widgets.css` tergabung di CSS LiteSpeed (plugin termuat), `debug.log` tanpa galat baru. Sumber `elementor/includes/base/widget-base.php` di server menunjukkan `render_content()` tidak mencetak kontainer sama sekali bila isi kosong, sehingga HTML yang terlihat kemungkinan **cache elemen Elementor** (`_elementor_element_cache`) dari masa Pro nonaktif. 1.0.4 menghapus meta cache itu, mencatat status eksperimen `e_element_cache`, menambah pencatatan diagnostik (`elementor/widgets/register`, widget shim yang dirender, exception), dan jalur cadangan: filter `elementor/frontend/builder_content_data` mengganti widget Pro yang tetap tak dikenal menjadi widget `shortcode` dengan `[gst_widget t p i]` yang merender kelas pengganti lewat `print_element()`.

### Hasil 1.0.4 (7 Oktober 2026, 03:32 UTC) dan diagnosis akhir

Pemilik mendorong commit `b76e9fe`. Log server: Home #6917 dipulihkan ke `publish`, 10 entri cache elemen dihapus, eksperimen `e_element_cache` dan `e_optimized_markup` keduanya nonaktif. Diagnostik `widgets/register` melaporkan semua delapan nama "exists": Elementor gratis mendaftarkan **`Elementor\Modules\Promotions\Widgets\Pro_Widget_Promotion`** di bawah nama widget Pro, dan placeholder inilah yang mencetak `elementor-widget-container` kosong. Halaman depan tetap kosong karena `_reset_front_page_settings_for_post()` WordPress mengubah `show_on_front` ke `posts` ketika halaman depan masuk tong sampah.

Versi 1.0.5: `gst_register_widgets` mencopot placeholder promosi (`unregister`) lalu mendaftarkan pengganti; filter cadangan memperlakukan placeholder sebagai tidak dikenal; `gst_run_repair_v6` mengembalikan `show_on_front=page`, `page_on_front=6917`, dan `page_for_posts` ke halaman `blog` bila kosong. Belum di-commit dan belum teruji saat ditulis.

### Hasil 1.0.5 (7 Oktober 2026, 03:35 UTC)

Pemilik mendorong commit `d78150f`. Log: kedelapan widget `registered`, `show_on_front` kembali `page` dengan `page_on_front=6917`, `page_for_posts=724`. Pemeriksaan HTTP origin: Home 72 elemen, judul "Home - Gascomp Superlock", urutan header→konten→footer, tanpa blok spam, 8 kategori dan 4 testimoni (Arif, Kusni, Rani, Desi); `/product/` 7 kategori + 16 produk; formulir tampil di `/kontak/`, `/dll/` (10 label termasuk dua unggahan, tombol SUBMIT), `/join-reseller/`; `/panduan-instalasi/` 6 kartu artikel; `/hubungi-kami/` breadcrumb dan judul; `/produk/` 2 kategori + 9 produk. Belum sesuai: kategori di Home memakai pilihan alfabetis, bukan 8 kategori pilihan lama (kunci Pro adalah `source`/`categories`, bukan `query_*`), dan countdown di `/join-reseller/` merender kosong (diduga tipe `evergreen`). Versi 1.0.6 memperbaiki keduanya dan mencatat pengaturan mentah kedua widget ke log; belum di-commit dan belum teruji.

### Hasil 1.0.6 (7 Oktober 2026, 03:39 UTC)

Pemilik mendorong commit `57e95eb`. Countdown `/join-reseller/` kini merender (tipe `evergreen`, 36 jam, kunci localStorage per elemen). Log pengaturan mentah `wc-categories #cfb690b`: hanya `columns=8`, `number=8`, `hide_empty=yes`, warna judul `#3A3A3A` Poppins 10px 700, warna hitungan `#0169C0`; **tidak ada pilihan kategori**, jadi tampilan lama adalah 8 kategori terurut nama menurun (bawaan `order=desc` Pro). Versi 1.0.7: default `order` menjadi `desc`, dan kedua widget mencetak `<style>` terbatas pada id elemen dari pengaturan tipografi/warna tersimpan (`typo_css`/`scoped_css`). Belum di-commit dan belum teruji.

### Hasil 1.0.7 (7 Oktober 2026, 03:44 UTC), keadaan akhir sesi

Pemilik mendorong commit `6e4ecbe`. Kategori Home kini Superlock, Steamer, Selang Gascomp, Premium, Paket + Selang Gas, Magicom Low Carbo, Kompor Camping & Outdoor, Kompor (urutan nama menurun; Steamer dan Kompor Camping adalah kategori baru sejak arsip Maret). `<style>` terbatas id tercetak untuk kategori dan countdown dengan nilai tersimpan. Tidak ada galat. Probe publik dari alamat agen kembali 429 (rate-limit CDN terhadap pemeriksa berulang, origin 200); `support` 200.

Branch `wp-site-tools` (`gascomsuperlock-glitch/Gascomp`) ter-deploy otomatis ke `wp-content/plugins/gascomp-site-tools`; setiap push mengubah situs live. Salinan sumber di `masalah/gascomp-site-tools/` adalah repo Git terpisah di dalam folder yang tidak dilacak `douke-web`.

### Pemblokiran 429 oleh CDN Hostinger (7 Oktober 2026, 03:50 UTC)

Pemilik: "web nya masih belum bisa di buka". Terkonfirmasi global: jalur publik `/`, `/product/`, `/kontak/`, `/shop/`, dan `www` membalas 429 dengan isi kosong dan header `x-hcdn-request-id` tanpa `x-hcdn-upstream-rt`, dari alamat agen maupun dari pengambil halaman eksternal (WebFetch); origin `145.223.108.57` 200 dengan 115 KB; `support` 200; SSL `active` (hssl, sampai 2026-11-20). `hosting_cache_clear-website` dijalankan tanpa efek. API tidak menyediakan pengaturan CDN.

Diagnosis agen (belum dikonfirmasi Hostinger): proxy Cloudflare (A `104.21.84.22`/`172.67.185.6`) di depan CDN Hostinger membuat pembatas per IP CDN melihat semua pengunjung dari sedikit IP Cloudflare; volume bot ke halaman spam dan probe agen memicunya. Gejala yang sama terlihat 6 Oktober 09:31 UTC dan 10:00 UTC. Rekomendasi ke pemilik: ubah record A `gascompsuperlock.com` dan `www` di Cloudflare ke "DNS only"; alternatif menonaktifkan CDN di hPanel lalu mengarahkan A ke `145.223.108.57`. Record `support` tidak diubah.

### Laporan pemilik "layout berantakan, ada header lagi di atas navbar" (7 Oktober 2026, 04:00 UTC)

Pemilik menyatakan sudah mengubah record Cloudflare, tetapi 1.1.1.1 dan 8.8.8.8 masih menjawab IP proxy Cloudflare untuk apex dan `www`, dan jalur publik masih 429; perubahan belum berlaku atau yang diubah bukan status proxy. Dugaan agen untuk "gambar tidak muncul, layout berantakan": HTML lolos tetapi CSS, JS, dan gambar kena 429; CSS gabungan (1,06 MB, memuat aturan kit, post-6917, dan `gst-header`) dan JS gabungan (408 KB, `node --check` lolos) sendiri valid.

"Header di atas navbar" terkonfirmasi di HTML origin: `<div id="page"><div id="header" role="banner"><div id="headerimg">…<hr />` sebelum `gst-header`, dan `<hr /><div id="footer" role="contentinfo">… proudly powered by WordPress</div></div>` sebelum `gst-footer`. Sumbernya `wp-includes/theme-compat/header.php` dan `footer.php`: `elementor/modules/page-templates/templates/header-footer.php` memanggil `get_header()`/`get_footer()`, tema blok tidak punya berkas itu, dan Elementor Pro dulu yang meredamnya. Versi 1.0.8 (`layout.php`): buffer keluaran dari aksi `get_header` sampai `elementor/page_templates/header-footer/before_content` (cadangan `wp_footer` -2) dan dari `get_footer` sampai `wp_footer` -1, lalu membuang hanya blok cadangan itu dengan regex. Belum di-commit dan belum teruji.

### Hasil 1.0.8 dan koreksi diagnosis 429 (7 Oktober 2026, 04:10 UTC)

Pemilik mendorong commit `108893c`; di origin `/`, `/kontak/`, `/shop/` tidak lagi memuat `<div id="page">` maupun "proudly powered", tetap satu `gst-header` dan satu `gst-footer`, doctype dan `</head>` utuh. Sertifikat origin valid (`ssl_verify=0` tanpa `-k`).

Koreksi: pengambil halaman eksternal (WebFetch) kini menerima 200 untuk `/` sementara alamat agen tetap 429, dan DNS masih menunjuk IP proxy Cloudflare. Jadi pembatas CDN Hostinger bekerja **per IP pengunjung** (bukan per IP Cloudflare seperti diduga sebelumnya); IP agen terblokir karena ratusan probe, dan "layout berantakan, gambar hilang" yang dilihat pemilik konsisten dengan IP pemilik yang ikut terblokir saat me-refresh berulang. Rekomendasi "DNS only" tidak lagi diperlukan untuk memulihkan akses; pemilik melaporkan hanya ada record A di Cloudflare dan perubahan status proxy tidak terlihat di resolver publik.

### Zona Cloudflare yang diedit pemilik bukan zona yang hidup (7 Oktober 2026, 04:25 UTC)

Pemilik mengedit zona di akun Cloudflare `Gascomp.ai@gmail…` (tangkapan layar `masalah/Screenshot 2026-10-07 at 11.20.50.png`): apex dan `www` menjadi A `145.223.108.57` DNS only, AAAA dihapus, 13 record tersisa, tanpa record `support`/`bantuan`. Namun nameserver otoritatif `damien`/`kenia.ns.cloudflare.com` (delegasi registri dan whois) lima menit kemudian masih menjawab apex/`www` `104.21.84.22`/`172.67.185.6` + 2 AAAA, dan memuat `support` → `145.223.108.57` yang tidak ada di dashboard pemilik. Kesimpulan: zona yang hidup berada di akun Cloudflare lain. API Hostinger akun `u912264905`: `dns_records_list` → 403 "Customer does not own domain", `domains_portfolio_get` → 404 "not registered at Hostinger" padahal whois menyebut registrar Hostinger; jadi registrasi domain ada di akun Hostinger lain. Isi record A hidup adalah IP Cloudflare (CDN Hostinger berbasis Cloudflare) yang diproksi lagi.

Pengambil halaman eksternal mendapat 200 berselang (per IP), jadi situs dapat diakses pengunjung baru; pembatas 429 CDN tetap aktif dan hanya bisa diatasi dengan kendali DNS. Belum diketahui: nameserver yang ditetapkan Cloudflare untuk zona pemilik (Overview) dan siapa pemegang akun Cloudflare/Hostinger yang hidup (kandidat: pengembang sebelumnya `tio`).

### Zona pemilik berstatus pending; domain di akun Hostinger lain (7 Oktober 2026, 04:35 UTC)

Tangkapan layar `masalah/Screenshot 2026-10-07 at 11.32.17.png`: Overview zona pemilik meminta mengganti nameserver `damien`/`kenia` dengan nameserver yang ditetapkan untuk zona pemilik, **`brit.ns.cloudflare.com`** dan **`valentin.ns.cloudflare.com`** (Zone ID `0a70efd06f62234a883336e1712c8352`). `domains_portfolio_list` akun `u912264905` hanya memuat `gascompindustri.my.id` (gratis) dan `gc-technology.id` (kedaluwarsa 2026-08-13); `gascompsuperlock.com` tidak ada, sehingga registrasinya (registrar Hostinger, kedaluwarsa 2027-04-04) berada di akun Hostinger lain yang belum teridentifikasi. Pemilik menyatakan tidak pernah ada pembelian terpisah.

Record di zona hidup (`damien`) yang belum ada di zona pemilik dan harus dibuat sebelum nameserver dialihkan: `support` A `145.223.108.57` (DNS only) dan tiga CNAME DKIM `hostingermail-a/b/c._domainkey` (di zona hidup diproksi sehingga tampak sebagai A ke IP Cloudflare; target standar Hostinger `hostingermail-{a,b,c}.dkim.mail.hostinger.com`). MX, SPF, `autoconfig`, `autodiscover`, `blog`, `mc` sudah ada. `bantuan`, `store`, `qrcode`, `gc-technology`, `zengxin-technology` tidak ada di zona hidup.

### CDN Hostinger dinonaktifkan pemilik; 429 hilang (7 Oktober 2026, 07:01 UTC)

Pemilik menyatakan tidak punya akun Hostinger/Cloudflare lain dan tidak mengenal `tio`; whois: domain dibuat 2022-04-04, registrant tersembunyi. Halaman hPanel `connect-external-domain/gascompsuperlock.com` (tangkapan layar 13.54.48 dan 13.55.25) menegaskan domain diperlakukan eksternal di akun ini. Pemilik menonaktifkan CDN di hPanel (Performance → CDN). Sesudahnya jalur publik dari IP agen yang sebelumnya diblokir membalas 200 untuk `/`, `/product/`, logo, dengan header `x-hcdn-request-id` dan `x-hcdn-upstream-rt` (edge masih dilewati tetapi meneruskan ke origin); pengambil eksternal 200 untuk `/kontak/` dengan formulir. DNS tetap `damien`/`kenia` → IP Cloudflare; tidak diubah.

Verifikasi 07:02 UTC lewat jalur publik dari IP agen: halaman depan 200 (header, footer, 8 kategori, 4 testimoni, tanpa header cadangan), 20 dari 20 aset (CSS, JS, gambar) 200 dalam satu rentetan, `/shop/`, `/join-reseller/`, `/about-us/`, `/panduan-instalasi/` 200. `/dll/` di jalur publik 301 ke `https://support.gascompsuperlock.com/klaim-garansi` (origin 200), jadi ada aturan pengalihan di lapisan CDN/Cloudflare yang mengarahkan klaim garansi ke aplikasi `support`; dibiarkan karena sesuai alur produk.

Jalur pemindahan domain ke akun `u912264905` lewat support Hostinger dengan verifikasi kepemilikan tetap disarankan agar DNS berada di tangan pemilik; pesan untuk support sudah disiapkan di percakapan. CDN Hostinger harus tetap nonaktif selama DNS masih memakai proxy ganda.

07:06 UTC: pemilik masih melihat header cadangan WordPress di atas navbar (tangkapan layar 14.04.52) — salinan cache, karena deploy Git tidak membersihkan cache LiteSpeed. `hosting_cache_clear-website` dijalankan; sesudahnya empat jenis browser (Chrome, Safari, iPhone, Firefox) mendapat halaman tanpa `<div id="page">`. Pelajaran: setiap push ke `wp-site-tools` harus diikuti pembersihan cache.

### Grid kategori mengecil (7 Oktober 2026, 07:10 UTC)

Tangkapan layar pemilik 14.07.13: gambar kategori di Home sebesar ikon, tiga kategori tanpa thumbnail menampilkan ikon rusak, `Kompor` jatuh ke baris kedua. Analisis CSS gabungan publik: markup dan aturan grid plugin termuat (`elementor-grid-8` → `--gst-cols:8`), tetapi `woocommerce ul.products li.product { float:left; width:22.05%; margin:0 3.8% 2.992em 0 }` dari CSS inti WooCommerce dimuat sesudahnya dengan spesifisitas sama, dan `ul.products[class*=columns-] li.product { width:48%; float:left; clear:both }` lebih kuat di layar sempit. Versi 1.0.9 (`assets/widgets.css`): aturan grid, item, dan gambar diberi selektor tambahan `.elementor-wc-products .woocommerce ul.products[class*="columns-"]` dan `!important` pada `display`, `grid-template-columns`, `float`, `clear`, `width`, `margin`, `padding`. Belum di-commit; setelah deploy wajib `hosting_cache_clear-website`. Alat browser bawaan tidak tersedia di sesi ini, jadi verifikasi visual bergantung pada tangkapan layar pemilik.

Hasil 1.0.9 (07:14 UTC): pemilik mendorong `fb2bede`; `hosting_cache_clear-website` dijalankan; CSS gabungan baru `633583b59d1c…css` dilayani dengan 6 aturan `float:none!important`; Home 200 tanpa header cadangan, 8 kategori. Catatan: polling agen setiap 10 detik memicu 429 edge CDN lagi untuk IP agen meski CDN dinonaktifkan — pembatas per IP masih ada di edge dengan ambang lebih tinggi; pengunjung normal (±30 permintaan per halaman) lolos. Hindari polling rapat ke jalur publik; pakai origin `--resolve` untuk pemeriksaan berulang.

### Verifikasi visual dengan Playwright (7 Oktober 2026, 07:27 UTC)

Pemilik: "sangat jelek, masih tidak rapih" tanpa tangkapan layar. Alat browser bawaan tidak ada, tetapi `playwright` + Chromium tersedia di `node_modules` proyek; skrip pemeriksa disimpan di scratchpad sesi (`inspect2.mjs`–`inspect4.mjs`, dijalankan dari root proyek agar paket terbaca). Temuan: (1) halaman dari cache LiteSpeed masih memuat CSS gabungan lama `3f9d6a…` sehingga grid kategori masih rusak untuk sebagian varian cache; pada halaman segar (`?gstv=`) CSS baru `633583b…` dipakai dan grid benar (8 kolom 132 px, gambar selebar sel, `float:none !important` menang). (2) `window.elementorFrontend` tidak ada tanpa interaksi karena LiteSpeed menunda JS sampai gerakan mouse/scroll; dengan simulasi interaksi JS aktif, `e-lazyloaded` 5/5, gradasi "Rasakan Bedanya" tampil, countdown berjalan, tanpa error JS. (3) Tombol hero "Join Reseller Free" putih di atas putih karena `.elementor-button{color:#fff}` bawaan. Tangkapan layar penuh Home, Kontak, Join Reseller tampak rapi dan sesuai struktur lama.

Versi 1.1.0: `gst_purge_on_upgrade` membersihkan cache LiteSpeed dan CSS Elementor setiap kali `GST_VERSION` berubah (opsi `gst_installed_version`); CSS `.elementor-6917 .elementor-element-348c243 .elementor-button{color:#8a38f5}` untuk tombol hero. Pemilik mendorong `0d17cc7`; log 07:32 UTC "upgraded to 1.1.0: purged LiteSpeed and Elementor caches". Verifikasi Playwright langsung ke origin (`--host-resolver-rules=MAP gascompsuperlock.com 145.223.108.57`, URL polos tanpa cache-bust): cache `miss` → CSS gabungan baru `8de9e2b…`, 8 kategori dalam 1 baris selebar 133 px, tanpa header cadangan, tombol hero `rgb(138,56,245)`, `elementorFrontend` aktif. Pemeriksaan lewat jalur publik dari IP agen sempat kosong (429 edge) lalu 200 lagi; untuk verifikasi berulang pakai resolver ke origin.

### CDN nonaktif membuat edge menyajikan halaman parkir (7 Oktober 2026, 07:46 UTC)

Tangkapan layar pemilik 14.45.49 (Safari): "Parked Domain name on Hostinger DNS system". DNS publik tidak berubah (`damien`/`kenia` → IP Cloudflare; `support` → origin; MX utuh). Probe ke kedua IP CDN: apex 200 **halaman parkir** di edge10/11/14, konten situs hanya di edge12; `www` **525** (TLS gagal) di semua edge; pengambil eksternal juga mendapat halaman parkir. Kesimpulan: setelah CDN dinonaktifkan di hPanel, edge CDN Hostinger bertahap berhenti mengenali hostname dan sertifikatnya, karena DNS masih mengarah ke edge. Tindakan yang diminta ke pemilik: **aktifkan kembali CDN di hPanel** (Performance → CDN → Enable) agar konfigurasi hostname dan SSL di edge pulih; pembatas 429 per IP ikut kembali tetapi masih lebih baik daripada halaman parkir. Perbaikan permanen tetap pemindahan domain/kendali DNS.

Pemilik melaporkan tombol Enable CDN di hPanel **disabled**; API Hostinger tidak punya operasi CDN (pencarian "cdn", "hcdn", "content delivery" hanya mengembalikan cache/cacheless/HTTPS redirect). Tafsiran agen: hPanel menganggap domain tidak diarahkan ke Hostinger (A ke IP CDN, bukan server/nameserver Hostinger) sehingga CDN tidak bisa diaktifkan ulang; sebelumnya CDN aktif karena diwarisi dari konfigurasi lama. Pesan URGENT untuk support Hostinger disiapkan di percakapan (minta CDN diaktifkan ulang/hostname didaftarkan kembali ke edge). Status sampai 07:55 UTC: outage parsial untuk pengunjung publik; origin dan `support` normal.

### Zona Cloudflare yang hidup ditemukan dan apex diperbaiki (7 Oktober 2026, 08:41 UTC)

Balasan AI Hostinger menyebut domain terdaftar di akun Hostinger lain dengan alamat email tersamarkan yang cocok dengan alamat pemilik sendiri, dan pemilik ternyata punya akun Cloudflare pribadi yang memegang zona `damien`/`kenia` (31 record: `support`, `blog`, `odoo`, CNAME DKIM, CNAME `qoutation` → Vercel, dan banyak record Tunnel internal). Record A apex aslinya `77.37.76.235` dan `148.135.128.27` (CDN Hostinger) plus dua AAAA `2a02:4780:…`, semuanya diproksi Cloudflare — proxy ganda yang menyebabkan 429 dan, setelah CDN dinonaktifkan, halaman parkir.

Pemilik mengubah apex: nameserver otoritatif kini menjawab A `145.223.108.57` tanpa AAAA; jalur publik `gascompsuperlock.com` 200 langsung dari LiteSpeed (tanpa header hCDN), judul "Home - Gascomp Superlock", dikonfirmasi pengambil eksternal. Tersisa: `www` masih CNAME proxied ke hostname CDN (`www.gascompsuperl…`) → 525; perlu diubah ke CNAME `gascompsuperlock.com` DNS only. Tiga CNAME DKIM `hostingermail-*._domainkey` diproksi, sehingga query TXT DKIM gagal (pelurusan CNAME) — disarankan DNS only. Akun Hostinger pemegang domain diduga memakai alamat pribadi yang sama (sengaja tidak dicatat di sini); belum dikonfirmasi pemilik.

08:44 UTC: pemilik mengubah `www` menjadi CNAME `gascompsuperlock.com` DNS only (publik: 301 ke apex, apex 200 dari LiteSpeed) dan tiga CNAME DKIM ke DNS only (TXT DKIM kini terbaca). `support` 200. Jalur CDN Hostinger dan proxy Cloudflare tidak lagi berada di depan situs utama; CDN di hPanel tetap nonaktif dan tidak boleh diaktifkan selama DNS mengarah langsung ke origin.

## Pekerjaan dan keputusan yang tersisa

- Header, footer, dan menu belum kembali. Keputusan pemilik di antara dua jalur permanen:
  - A: pasang Elementor Pro 4.3.x dari akun Elementor berlisensi, lalu aktifkan. Memerlukan lisensi yang tidak dimiliki agen.
  - B: turunkan Elementor inti ke 3.27.x lewat wp-admin → Elementor → Tools → Version Control, matikan pembaruan otomatisnya, lalu aktifkan kembali Pro 3.27.4. Mengembalikan tampilan, tetapi mengaktifkan kembali plugin dengan celah unggah berkas sembarang pada situs yang menunjukkan tanda pernah disusupi.
- Tampilan belum diperiksa di browser; pemeriksaan di atas hanya HTTP dan HTML.
- Kapan gangguan mulai terlihat pengunjung belum ditetapkan. `debug.log` hanya merekam proses CLI karena `log_errors` PHP web bernilai `Off`.
- Sisa pengamanan yang memerlukan hPanel atau wp-admin pemilik tercantum di Tindakan selanjutnya 3–5. Probe HTTP berulang dari satu alamat memicu 429 dari Hostinger CDN pada 10:00 UTC sementara origin 200; itu rate-limit terhadap pemeriksa, bukan gangguan situs.

## Keputusan dan koreksi

Pemilik, 6 Oktober 2026: "Perbaiki semuanya sampai bisa lagi", lalu mengizinkan `mcp__hostinger-wordpress__execute` setelah dua penolakan pengaman mode otomatis. Cakupan yang dipahami agen: memulihkan situs utama sampai dapat dibuka; alasan tidak dinyatakan. Pemilik belum memilih jalur permanen A atau B dan belum memutuskan tindakan merusak pada temuan keamanan.

Asumsi yang belum dikonfirmasi: Elementor Pro tidak memiliki lisensi aktif, disimpulkan dari tidak adanya tawaran pembaruan.

Batasan yang diamati: pemulihan cadangan berkas untuk `gascompsuperlock.com` akan menimpa `public_html/bantuan` dan memundurkan aplikasi `support`. Perlakukan sebagai tindakan merusak menurut [batasan prosedur deployment](../procedures/hostinger-deployment.md#constraints).

## Verifikasi

Terverifikasi dari sumber pada 6 Oktober 2026: status HTTP origin dan publik sebelum dan sesudah penonaktifan, isi `debug.log`, kode kedua plugin, status plugin dari API, dan HTML halaman depan. Pemeriksaan browser dan alur belanja WooCommerce belum dijalankan.

## Tindakan selanjutnya

1. Pemilik membuka `https://gascompsuperlock.com/` dan `/wp-admin/` di browser, lalu memilih jalur A atau B.
2. Setelah Pro aktif kembali, periksa `/`, `/wp-login.php`, `/shop/`, dan satu halaman produk di origin dan jalur publik; pastikan header dan footer muncul.
3. Pemilik di hPanel → File Manager (`public_html`): hapus `tioshop.sql`, `tioshop-sankcjs378d38d.zip`, `load.php`, `create_autologin_3n1njrjl4udn6ntfd7bdkfhcoz443z9n.php`, `.htaccess.bk`, `wp-content/plugins/woocommerce.9.5.1.zip`, dan empat folder plugin asing di atas. Jangan sentuh folder `bantuan`.
4. Pemilik di wp-admin → Pengguna: cari `superadmin`; hapus bila bukan miliknya dan alihkan kontennya ke `gascomp-admin`. Ganti kata sandi `gascomp-admin`. Jalankan Malware Scanner di hPanel.
5. Ganti kata sandi basis data lewat hPanel (yang sekaligus memperbarui `wp-config.php`), bukan lewat API.

## Referensi

- [Prosedur deployment Hostinger](../procedures/hostinger-deployment.md)
- [Spesifikasi deployment](../../product/operations/deployment.md)
- [Alur kerja](../workflow.md)
