<a id="rust-rewrite-handoff"></a>
# Penulisan ulang ke Rust (2026-11-18, terhalang: Rust belum terpasang)

Catatan ini digantikan oleh [serah terima v2](../handoff-rust-rewrite-active-v2.md): Rust sudah terpasang dan tahap 1 sudah dikerjakan. Isi di bawah dipertahankan sebagai riwayat.

[Indeks serah terima](../../README.md) · [Spesifikasi situs utama](../../../product/features/main-site.md) · [Serah terima situs utama JavaScript](../handoff-php-javascript-active-v2.md)

## Permintaan dan keputusan pemilik

Sumber: percakapan 18 November 2026. Permintaan persis: "saya ingin kita rewrite semua code menggunakan bahasa pemrograman Rust Programming Language".

Jawaban pemilik atas empat pertanyaan pilihan (dicatat apa adanya):

| Pertanyaan | Jawaban pemilik |
| --- | --- |
| Cakupan | "Semua, termasuk support". Pilihan itu ditulis sebagai membatalkan pesan 17 November "support jangan diubah". |
| Hosting | "Halaman jadi di Hostinger" (statis, tanpa VPS). |
| Urutan | "Tanpa commit, langsung Rust" di folder baru. |
| Tujuan | Lebih cepat, lebih aman, lebih ringan atau murah, tanpa JavaScript/Node. |

Tafsiran agen (belum dikonfirmasi pemilik):

- Jawaban cakupan dan hosting bertabrakan untuk aplikasi `support`: klaim garansi, unggahan, sesi, dan admin memproses data saat diminta dan tidak bisa menjadi halaman statis. Tempat menjalankan `support` versi Rust belum diputuskan dan harus ditanyakan lagi sebelum tahap itu.
- Izin menulis ulang kode `support` bukan izin mengubah produksi. Deployment, pengalihan rute, dan perubahan hosting tetap butuh izin terpisah sesuai [aturan akar](../../../../AGENTS.md).
- Browser tidak menjalankan Rust secara langsung; pencarian produk dan penutupan menu dengan Escape membutuhkan skrip kecil atau WebAssembly. "Tanpa JavaScript/Node" ditafsirkan sebagai tanpa Node.js dan Next.js di sisi server.

## Hasil analisis (baca-saja, lewat router)

`brainstormer` (Fable 5.2) dan Codex `gpt-6-astra` menilai secara terpisah dan sepakat:

- Urutan aman untuk cakupan penuh dimulai dari situs utama sebagai pembangkit situs statis Rust yang membaca `release.json` versi 2. Kontrak rilis, `review.json`, dan persetujuan konten tidak berubah.
- Paket Hostinger yang terdokumentasi hanya menjalankan PHP dan Node.js di bawah Passenger; server Rust yang hidup terus praktis butuh VPS atau platform lain. Ini penilaian, belum diverifikasi: server MCP `hostinger` belum terotorisasi.
- Yang tidak menjadi Rust secara wajar: SQL migrasi Supabase, CSS, komponen UI interaktif (peta Leaflet, kompresi video di browser), dan otomasi browser Python.
- Untuk `support`, strategi yang disarankan adalah pemindahan rute demi rute dengan aplikasi Node tetap melayani sisanya, kontrak data Supabase dan cookie sesi dibekukan, dan titik berhenti setelah tiap tahap.

Besaran terukur: TypeScript 8.049 baris, TSX 9.254, MJS 14.481, Python 13.425, CSS 1.650, SQL 1.516; 56 komponen klien.

## Rancangan tahap 1 (diusulkan, belum ada kode)

- Folder tingkat atas baru `rust/` berisi workspace Cargo; tidak pernah didorong ke `release`.
- Pembangkit membaca `release.json` dan menulis pohon HTML, media, CSS yang sama (`public.css`, `landing.css`), `sitemap.xml`, `robots.txt`, dan satu manifest rute netral.
- Dari manifest dibuat `.htaccess` (pengalihan 308/307, 410, 404 khusus, header keamanan, aturan query `?page=N` dan `?p=ID`) dan dijalankan server pratinjau lokal kecil untuk pengujian.
- Nama kelas, peran, teks, dan kait `data-landing` dipertahankan agar paritas URL (394), pemeriksa pengerasan (25), dan uji browser (110) yang ada bisa dijalankan apa adanya terhadap keluaran Rust.
- Perbedaan yang perlu persetujuan pemilik bila diambil: pencarian katalog lewat skrip kecil, dan pilihan bahasa Inggris dilepas atau dijadikan pohon kedua.

## Yang sudah dikerjakan

- Acuan pembanding dari build Next.js mode utama direkam ke `.data/main-site/reference-next/` (privat, tidak masuk Git): `real/` 463 alamat (455 berstatus 200) dan `fixture/` 59 alamat, masing-masing dengan `index.json` (status dan header) dan HTML tiap halaman, tiga berkas CSS terkompilasi, serta `routes-manifest.main.json` (46 pengalihan, 23 rewrite awal, 2 aturan header). Skrip perekamnya ada di folder yang sama.
- Build mode bawaan dijalankan terakhir; tidak ada server lokal yang menyala.
- Tidak ada kode Rust yang ditulis, tidak ada commit, tidak ada deployment, `support` dan `masalah/` tidak disentuh.

## Penghalang

Rust tidak terpasang di mesin ini (`cargo`, `rustc`, `rustup` tidak ada). Pemasangan lewat `rustup` oleh agen ditolak pengaman izin sesi pada 18 November 2026. Tanpa kompilator, kode Rust tidak bisa dibangun atau diuji, jadi penulisan tidak dimulai.

## Tindakan selanjutnya

1. Pemilik memasang Rust (lihat <https://rustup.rs>) atau mengizinkan agen memasangnya.
2. Bukti lokal: crate membaca `release.json` nyata dan merender beranda, satu produk, dan satu artikel; bandingkan DOM-nya dengan `reference-next/`.
3. Port penuh situs utama, lalu paritas, pengerasan, dan uji browser terhadap server pratinjau Rust.
4. Bukti hosting (butuh otorisasi MCP Hostinger dan izin situs uji): folder statis dengan lima jenis aturan `.htaccess` di docroot sendiri.
5. Sebelum menyentuh `support`: tanyakan lagi tempat menjalankannya, karena pilihan "halaman jadi" tidak mencakup bagian dinamis.
