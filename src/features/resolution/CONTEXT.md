<a id="resolution-records"></a>
# Catatan Resolution admin

[Peta ruang kerja](../../../CONTEXT.md) · [Aturan akar](../../../AGENTS.md)

<a id="context"></a>
## Konteks

Cakupan: `src/features/resolution` dan turunannya, kecuali konteks yang lebih dekat terdaftar dalam peta ruang kerja.

Pemilik catatan Resolution yang diinput admin (kirim sparepart, kirim barang kurang, kirim barang salah): validasi, penyimpanan, rute JSON admin, ruang kerja admin, dan ekspor CSV.

<a id="inputs"></a>
## Input

Baca rujukan yang relevan dengan tugas, bukan semua dokumen yang tertaut.

- [Spesifikasi Resolution](../../../docs/product/features/resolution.md)
- [Spesifikasi admin](../../../docs/product/features/admin.md)
- [Supabase dan migrasi](../../../docs/product/integrations/supabase.md)
- [Bahasa dan kompatibilitas](../../../docs/architecture/language-standard.md)

<a id="tasks"></a>
## Tugas

Tanggung jawab berikut berlaku saat diminta dalam tugas saat ini, bukan daftar pekerjaan otomatis.

| Saat diminta mengerjakan | Proses | Hasil yang diharapkan |
| --- | --- | --- |
| Formulir, validasi, atau daftar | Telusuri `model/input.ts`, komponen ruang kerja, dan pesan galat persis. | Aturan klien dan server sama; label pemilik tidak berubah. |
| Rute atau penyimpanan | Periksa urutan sesi, asal permintaan, batas badan, `version`, idempotensi, dan hapus keras. | Mutasi hanya oleh admin; pengulangan aman; versi basi menghasilkan 409. |
| Ekspor CSV | Periksa batas tanggal Asia/Jakarta, urutan kolom, dan pengamanan sel rumus. | Unduhan sesuai spesifikasi; ekspor tiket garansi tidak terpengaruh. |

<a id="boundaries"></a>
## Batasan

- Fitur mandiri: jangan mengimpor `admin`, `catalog`, atau `warranty`; boleh memakai `@/features/auth/server/session` dan `@/shared/...`. Produk masuk sebagai prop dari dasbor admin.
- Tidak ada rute publik. Setiap route handler memeriksa sesi admin sendiri; modul server memakai `server-only`.
- Jangan mencampur catatan dengan tiket garansi, CareDirect, atau GascompCare. Ikuti [standar bahasa](../../../docs/architecture/language-standard.md): label `Kirim sparepart`, `Kirim Barang Kurang`, `Kirim Barang Salah`, dan `order number/No.Resi/No Pesanan` tetap persis.
- Tidak ada penerapan migrasi atau penulisan produksi tanpa cakupan rilis yang diotorisasi. Data uji harus sintetis.

<a id="outputs-and-verification"></a>
## Output dan verifikasi

Gunakan `components/` untuk antarmuka, `model/` untuk tipe, validasi, filter, dan ekspor murni, serta `server/` untuk penyimpanan dan handler rute. Rute tipis berada di `src/app/admin/resolution/`. Perbarui [spesifikasi Resolution](../../../docs/product/features/resolution.md) bila perilaku berubah.

Jalankan `npm run lint`, `npm run typecheck`, dan `npm run test`; tambahkan `npm run build` untuk perubahan rute atau rendering. Untuk perubahan yang terlihat, periksa ruang kerja di browser desktop dan ponsel, termasuk keadaan memuat, kosong, galat, sesi kedaluwarsa, dan konflik versi. Laporkan pemeriksaan yang terhalang.

Untuk permintaan yang tidak terkait, kembali ke peta ruang kerja. Untuk pekerjaan yang belum selesai, gunakan [indeks serah terima](../../../docs/work/README.md) dan [alur kerja](../../../docs/work/workflow.md).
