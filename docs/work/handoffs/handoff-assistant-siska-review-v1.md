# Serah terima nama asisten Siska

Diperbarui: 2026-10-22
Status: Menunggu verifikasi

## Tujuan

Mengganti identitas Ayu pada asisten website menjadi Siska sesuai [koreksi pemilik](../../product/features/ai-assistance.md#nama-siska--koreksi-22-oktober-2026). Cakupan website disimpulkan dari percakapan tentang halaman publik; rekan manusia Aya dan otomasi Duoke terpisah tetap.

## Bukti saat ini

Label tombol, panel, pesan asisten, aksesibilitas, status layanan, panel admin dan prompt model telah diganti. Template antarmuka yang disiapkan berada di `.data/siska-validation/interface-templates`; keenam template berasal dari direktori privat produksi dan hanya nama Ayu yang diganti. `build_snapshot` memvalidasi keenamnya, kedua sapaan memakai Siska, dan prompt model telah diperiksa.

Perubahan pengguna yang sudah ada tetap dipertahankan. Template produksi belum ditimpa dan layanan tidak dijalankan ulang. Modul respons model menjalankan proses terisolasi dari sumber lokal sehingga prompt baru dapat terbaca saat giliran berikutnya; ini belum diuji lewat percakapan produksi.

## Pekerjaan dan keputusan yang tersisa

Deployment website dan publikasi sapaan privat masih diperlukan untuk menyelaraskan seluruh pengalaman live. Belum ada pengujian model nyata atau sapaan produksi dengan nama baru. Permintaan live sebelumnya berlaku pada penghapusan blok CareDirect yang sudah selesai dirilis; perubahan nama ini belum dirilis.

## Keputusan dan koreksi

Sumber: permintaan pemilik 22 Oktober 2026, “Ganti nama admin jangan AYU, ganti nama jadi Siska”. Keputusan kanonik berada di spesifikasi; alasan tambahan tidak disebutkan. Riwayat percakapan dan jawaban produk tidak ditulis ulang.

## Verifikasi

- `npm run lint`: lulus; dua peringatan lama di `masalah/gascomp-site-tools/assets/widgets.js`.
- `npm run typecheck`: lulus saat dijalankan ulang setelah build. Percobaan paralel pertama gagal karena file hasil `.next/types` berubah selama build, bukan galat tipe kode.
- `npm run test`: 315 tes, 308 lulus, tujuh dilewati, nol gagal.
- `npm run duoke:test`: 209 tes lulus menggunakan lingkungan virtual repo.
- `npm run build`: lulus.
- Chromium lokal: Indonesia/Inggris × 390/1440 piksel lulus untuk tombol, judul panel, keadaan kosong, offline, dijeda, tidak tersedia dan galat API. Respons API ditirukan; tidak ada penulisan percakapan atau pengiriman pelanggan. Tidak ada galat halaman atau luapan horizontal. Bukti `.data/siska-validation/browser.mjs`, `browser-report.json`, dan tangkapan layar.
- `git diff --check` dan tautan dokumentasi diperiksa.

## Tindakan selanjutnya

Saat pemilik meminta penerapan live, gunakan [prosedur Hostinger](../procedures/hostinger-deployment.md) untuk merilis perubahan website. Periksa ulang konfigurasi pekerja privat; cadangkan lalu terapkan hanya perubahan nama pada template yang digunakan, tanpa menimpa perubahan baru lain. Verifikasi publikasi sapaan Indonesia/Inggris lewat percakapan baru serta identitas model Siska. Catat hasil aktual; pengujian UI tiruan tidak membuktikan identitas model produksi.

## Referensi

- [Spesifikasi bantuan AI](../../product/features/ai-assistance.md)
- [Konteks fitur](../../../src/features/ai-assistance/CONTEXT.md)
- [Penyiapan pekerja](../../setup/ai-assistance.md)
