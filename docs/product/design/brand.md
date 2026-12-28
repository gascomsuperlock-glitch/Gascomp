<a id="brand-identity-and-public-design"></a>
# Identitas merek dan desain publik

[Indeks spesifikasi](../spec.md)

Panduan merek disimpan di [Gascomp - Panduan.pdf](<../../brand/Gascomp - Guidelines.pdf>); dokumentasi merek harus berada di `docs/brand/`; aset yang digunakan langsung oleh situs web tetap berada di `public/`.

Referensi visual adalah [Situs web Gascomp Superlock](https://gascompsuperlock.com/).

- Gunakan logo resmi, warna, dan tipografi secara konsisten.
- Ikon browser menggunakan supergrafik berbentuk huruf A resmi yang dijelaskan pada halaman 2 dan 5 panduan merek, berwarna putih di atas biru laut Gascomp `#021B40`. `src/app/icon.svg` menyediakan ikon yang dapat diperbesar, dan `src/app/favicon.ico` menyediakan cadangan berukuran 16, 32, dan 48 piksel dengan desain yang sama.
- Arah saat ini menggunakan nama merek biru laut resmi, biru Gascomp jenuh, sian, jarak antar elemen yang luas, dan kontrol berbentuk kapsul. Update tanggal 14 September 2026 menambahkan aksen kuning lime dan merah muda mengikuti preferensi pemilik untuk situs web yang berani dan berwarna-warni.
- Gantikan ilustrasi sementara dengan aset logo dan foto produk yang disetujui ketika file tersebut tersedia.
- Pertahankan alur bantuan yang disepakati: katalog dapat dicari di URL akar dan halaman bantuan khusus produk dibuka melalui QR code.
- Prioritaskan penggunaan mobile karena banyak pelanggan datang dengan memindai kemasan. Pastikan identitas produk, akses tutorial, pemecahan masalah, dan WhatsApp mudah diakses.

<a id="public-home-page-design"></a>
## Desain halaman depan publik

Redesain tanggal 14 September 2026 mencakup halaman depan dan header publik yang dibagikan:

- Gunakan biru Gascomp `#0035B9` untuk hero, biru laut `#021B40` untuk teks dan bagian kontak, sian `#31B4DD`, kuning lime `#DAEF69`, merah muda `#FFB39D`, dan permukaan putih off-white hangat `#FFFDF7`.
- Pertahankan logo resmi. Hero menggunakan judul Raleway yang dihosting secara lokal dan teks pendukung Open Sans; sisinya situs mempertahankan Manrope. File font dan lisensi yang ada tetap berada di `public/fonts`.
- Gunakan judul besar dan ekspresif, ilustrasi panduan miring yang dibangun dari HTML/CSS, pengingat QR code, kartu bantuan berwarna-warni, dan kartu produk yang jelas. Grafik dekoratif tetap disembunyikan dari teknologi bantu.
- Pertahankan pemilihan produk sebagai tindakan utama. Tautan cepat mengarah ke panduan produk, dukungan garansi, dan detail kontak. Pertahankan `#produk`, `#bantuan`, `#hubungi`, URL produk, dan tujuan WhatsApp yang dikonfigurasi.
- Pertahankan katalog dapat dicari berdasarkan nama, model, dan SKU. Sediakan pencarian berlabel, pengumuman hasil, tindakan pencarian yang jelas, dan tautan dukungan ketika tidak ada hasil atau panduan yang diterbitkan tersedia.
- Susun konten secara vertikal di mobile. Pertahankan fokus keyboard yang terlihat, tautan lompat, aksi ramah sentuhan, kontras yang dapat dibaca, dan dukungan gerak berkurang. Kartu produk menggunakan visibilitas konten untuk membatasi pekerjaan rendering untuk katalog besar.
- Dashboard admin mempertahankan sistem desainnya sendiri. Formulir bantuan produk dan garansi publik mempertahankan tata letak yang ada.

<a id="design-system-2026-11-18"></a>
## Sistem desain bersama (18 November 2026)

Sumber: permintaan pemilik pada 18 November 2026, "Saya ingin kamu cari desain dari https://21st.dev/ untuk desain UI/UX Web ini", dengan pilihan: diterapkan ke situs utama dan support, semua halaman sekaligus, gaya "modern dengan efek", langsung dieksekusi. Status: diverifikasi lokal, belum dilihat pemilik secara utuh dan belum dirilis; hasil pelaksanaan ada di [serah terima Rust](../../work/handoffs/handoff-rust-rewrite-active-v2.md).

- Rujukan: pola visual dari komponen komunitas 21st.dev (navigasi bergaris bawah, hero terbelah, pola grid, kisi fitur dengan efek hover, kartu ajakan, footer berkolom). Komponen di sana dibuat dengan React dan Tailwind; tidak ada kodenya yang disalin. Daftar rujukan dan lisensinya ada di [CREDITS.md](../../../main-site/assets/CREDITS.md). Dari komponen yang lisensinya tidak tertulis hanya gagasan tata letak umum yang diambil.
- Token: satu sumber di [tokens.css](../../../main-site/assets/tokens.css) (awalan `--gs-`) untuk warna, radius, bayangan, tipografi, gradasi, dan kaca. Aplikasi support menyalin nilainya ke `src/app/globals.css`; kedua salinan harus diubah bersamaan.
- Palet tetap mengikuti panduan merek: biru `#0035B9`, biru laut `#021B40`, sian `#31B4DD` sebagai pasangan gradasi, dan lime `#DAEF69` untuk sorotan kecil. Merah muda `#FFB39D` dan off-white `#FFFDF7` tidak lagi dipakai pada halaman yang dirancang ulang.
- Efek hanya CSS: pola grid atau titik, cahaya radial, permukaan kaca pada header lengket dan kartu di atas pita gelap, kartu terangkat saat hover, dan butir yang muncul saat digulir. Animasi hanya berjalan bila pengguna tidak meminta gerak dikurangi dan browser mendukungnya; tanpa itu isi tampil langsung. Tidak ada JavaScript baru.
- Perubahan dari desain 14 September 2026 pada beranda support: ilustrasi panduan kini tegak dalam bingkai kaca (tidak miring), kartu bantuan menjadi kisi bergaris rambut satu warna (tidak berwarna-warni), dan header menjadi kaca yang lengket.
- Tetap berlaku: logo resmi, judul hero Raleway dengan teks pendukung Open Sans, jangkar `#produk`, `#bantuan`, `#hubungi`, pencarian katalog berlabel, navigasi satu baris dengan tombol `Menu` di bawah 1280 piksel, pemilih bahasa yang terlihat, dan tata letak halaman bantuan produk serta formulir garansi (keduanya hanya diperhalus warna, radius, bayangan, dan fokusnya). Dashboard admin tidak ikut dirancang ulang.
- Situs utama memakai token dan efek yang sama lewat `main-site/assets/*.css`; isi, URL, dan metadata halamannya tidak berubah.

<a id="responsive-public-navigation"></a>
## Navigasi publik responsif

Sumber: koreksi pemilik pada 25 September 2026 bahwa navbar ponsel berantakan; dropdown diperlukan hanya ketika ruang layar tidak cukup.

- Header mempertahankan logo dan kontrol navigasi dalam satu baris. Di bawah lebar 1280 piksel, tombol `Menu` membuka dropdown; mulai 1280 piksel, seluruh navigasi tampil langsung. Ambang ini diperbarui pada 22 Oktober 2026 untuk menampung tautan CareDirect, label kedua bahasa, dan header `compact`.
- Dropdown menyediakan seluruh tautan, pemilih bahasa, login admin, dan kontak. Panduan produk serta cara kerja tetap dapat diakses di ponsel.
- Menu menutup setelah tautan dipilih, klik di luar header, fokus meninggalkan header, tombol Escape, atau perpindahan mode layar. Escape mengembalikan fokus ke tombol menu. Panel dapat digulir pada layar pendek.
- Penerimaan: header tidak membungkus atau meluber pada ponsel; dropdown dapat digunakan dengan sentuhan dan keyboard; desktop menampilkan navigasi langsung dalam kedua bahasa. Cakupan regresi browser berada di [pengujian navigasi](../../../tests/navigation.spec.ts).
