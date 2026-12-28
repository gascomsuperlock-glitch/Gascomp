<a id="resolution-records"></a>
# Catatan Resolution (admin)

[Indeks spesifikasi](../spec.md) · [Panel admin](admin.md) · [Garansi](warranty.md) · [Supabase](../integrations/supabase.md)

<a id="owner-decision-2026-11-13"></a>
## Keputusan pemilik

### Menu admin Resolution

Recorded: 2026-11-13
Source: permintaan pemilik di sesi kerja 13 November 2026: "fitur baru yang hanya muncul di admin, dan yang submit hanya admin ... fitur untuk Resolution tapi di new tab, isinya hanya kirim sperpart dan kirim barang kurang, kirim barang salah". Tiga jawaban konfirmasi pemilik: (1) formulir seperti tiket garansi; (2) daftar catatan dan ekspor CSV tersendiri; (3) admin dapat mengedit dan menghapus catatan.
Decision: tambahkan menu **Resolution** pada sidebar admin yang hanya terlihat dan hanya dapat diisi oleh admin; tidak ada rute atau formulir publik. Formulir memuat nama pelanggan, No. WhatsApp, `order number/No.Resi/No Pesanan`, toko, produk dan SKU, catatan masalah, serta jenis Resolution. Jenis hanya tiga, dengan label persis `Kirim sparepart`, `Kirim Barang Kurang`, dan `Kirim Barang Salah`. Menu memiliki daftar catatan dan ekspor CSV per rentang tanggal sendiri. Admin dapat membuat, mengedit, dan menghapus catatan.
Reason: alasan tambahan tidak disebutkan pemilik.
Supersedes: None
Acceptance: admin yang masuk melihat menu **Resolution**, membuat catatan dengan salah satu dari tiga jenis, melihatnya di daftar, mengeditnya, mengunduh CSV untuk rentang tanggalnya, dan menghapusnya; pengunjung tanpa sesi tidak dapat membaca atau mengubah apa pun (401).
Evidence: diimplementasikan secara lokal; hasil verifikasi dicatat pada catatan serah terima setelah verifikasi orchestrator selesai. Belum ada bukti produksi.

<a id="agent-assumptions"></a>
## Asumsi agen

Butir berikut disimpulkan agen, bukan keputusan pemilik. Yang paling perlu dikonfirmasi pemilik adalah butir 1 (field opsional No. WhatsApp dan SKU) dan butir 3 (tanggal laporan sama dengan waktu catatan dibuat).

1. Wajib: nama pelanggan, nomor pesanan, toko, produk, catatan masalah, dan jenis. Opsional: No. WhatsApp dan SKU (disimpan sebagai `""`).
2. Tidak ada email, harga, tanggal pembelian, lampiran, maupun status.
3. Tanggal laporan adalah waktu catatan dibuat (waktu server) dan tidak dapat diubah; mengedit catatan tidak memindahkannya antar bulan ekspor.
4. Enam kolom CSV pertama sama dengan ekspor tiket garansi agar mudah digabungkan.
5. Menu **Resolution** berada tepat di bawah **Warranty tickets** dengan ikon `PackageCheck` (lucide-react).
6. Semua catatan dimuat sekaligus; pencarian dan filter berjalan di browser; belum ada paginasi.

<a id="menu-and-form"></a>
## Menu dan formulir

- Ruang kerja **Resolution** terpisah dari **Save**/**Cancel** katalog; tombol itu disembunyikan saat menu ini aktif dan setiap catatan disimpan dengan tindakan simpan sendiri. Ruang kerja dimuat saat pertama dibuka dan tetap terpasang (disembunyikan) saat admin berpindah menu.
- Produk dari konten admin dipakai sebagai saran pada isian produk dan SKU; memilih nama atau SKU yang cocok tepat satu produk mengisi pasangannya secara otomatis. Teks bebas tetap diterima. Saran toko berasal dari toko yang sudah ada pada catatan termuat.
- Header memuat **New record** dan **Refresh**; panel **Export Report** dapat dibuka dari header. Daftar di kiri dengan pencarian (id, nama, WhatsApp, pesanan, produk, SKU, toko), filter jenis, dan teks `N records · newest first`; detail atau formulir di kanan. Di bawah lebar `xl` tampil satu panel dengan tombol **Back to records**.
- Label antarmuka berbahasa Inggris, kecuali `order number/No.Resi/No Pesanan` dan tiga label jenis yang persis. Dropdown jenis tanpa nilai bawaan, placeholder `Choose a Resolution`.
- Membuat catatan: ID `RES-` ditambah UUID huruf kecil dibuat browser sekali per draf baru dan dipakai ulang saat mengirim ulang, sehingga pengulangan aman. Validasi klien memakai aturan yang sama dengan server. Bila server menjawab 409 saat membuat, ID draf tetap dipakai dan admin diminta menyegarkan daftar: jawaban itu berarti percobaan sebelumnya sudah tersimpan dengan isi berbeda, sehingga mengganti ID akan membuat catatan ganda.
- Mengedit: PATCH membawa `version` yang dicatat saat **Edit record** ditekan; **Refresh** atau sesi kedaluwarsa tidak mengganti versi dasar itu. Bila catatan sudah diubah pihak lain (409), entri daftar diganti dengan versi terbaru, draf dipertahankan, dan panel **Latest saved version** menampilkan nilai tersimpan yang berbeda dari draf. Draf hanya menimpa versi terbaru setelah admin memilih **Overwrite with my changes**. Bila catatan sudah tidak ada (404), catatan dibuang dari daftar.
- Menghapus: dialog konfirmasi menyebut nama pelanggan dan nomor pesanan; sukses hanya pada 204.
- Keadaan: memuat (batas 20 detik), kosong `No Resolution records yet.`, tanpa hasil pencarian, galat dengan **Retry**, `Saving…`, `Record saved.`. Sesi kedaluwarsa (401) mengosongkan daftar dan menampilkan tautan **Sign in** ke `/admin/login`, termasuk ketika 401 datang dari ekspor; draf baru maupun draf edit dipertahankan dan dapat disimpan setelah masuk kembali lalu **Refresh**. Berpindah catatan saat ada draf belum tersimpan meminta konfirmasi.

<a id="validation"></a>
## Aturan validasi

Aturan yang sama dijalankan di klien dan server. Teks satu baris dinormalisasi (deret spasi putih atau karakter kontrol menjadi satu spasi, lalu dipangkas); catatan masalah mempertahankan baris baru dan tab. Panjang dihitung per code point.

| Field | Aturan | Pesan galat |
| --- | --- | --- |
| `customerName` | 2 sampai 120 karakter | `Enter a customer name of 2 to 120 characters.` |
| `whatsapp` | Kosong atau 8 sampai 15 digit; spasi, `()+.-` dibuang dan awalan `0` menjadi `62` | `Enter a valid WhatsApp number with its country code, or leave it blank.` |
| `orderNumber` | 1 sampai 120 karakter | `Enter an order, tracking, or receipt number of up to 120 characters.` |
| `store` | 1 sampai 160 karakter | `Enter the store name in up to 160 characters.` |
| `productName` | 1 sampai 180 karakter | `Enter the product name in up to 180 characters.` |
| `sku` | 0 sampai 80 karakter | `Enter an SKU of up to 80 characters, or leave it blank.` |
| `problem` | 1 sampai 3.000 karakter | `Describe the issue in up to 3,000 characters.` |
| `resolution` | Salah satu dari tiga jenis | `Choose one of the three Resolution types.` |

Nilai jenis tersimpan `spare_part` (`Kirim sparepart`), `missing_item` (`Kirim Barang Kurang`), dan `wrong_item` (`Kirim Barang Salah`). Lima solusi garansi lainnya ditolak.

<a id="routes"></a>
## Rute

Semua rute berupa route handler JSON di `/admin/resolution/...` (bukan Server Action) dengan `runtime = "nodejs"`. Setiap respons membawa `Cache-Control: private, no-store` dan `X-Content-Type-Options: nosniff`. Layout `(protected)` tidak melindungi route handler, sehingga setiap handler memeriksa sesi sendiri. Bentuk galat: `{ error, fieldErrors?, record? }`.

| Method dan path | Body | Sukses | Galat |
| --- | --- | --- | --- |
| GET `/admin/resolution/records` | - | 200 `{ records }`, terbaru dulu | 401, 503 |
| POST `/admin/resolution/records` | `{ id, ...input }` | 201 `{ record }`; ulang dengan id dan isi sama 200 | 400, 401, 403, 409, 413, 415, 503 |
| PATCH `/admin/resolution/records/[recordId]` | `{ version, ...input }` (semua field) | 200 `{ record }` | 400, 401, 403, 404, 409 beserta `record` terbaru, 413, 415, 503 |
| DELETE `/admin/resolution/records/[recordId]` | - | 204, juga bila catatan sudah tidak ada | 401, 403, 404 (format id salah), 503 |
| GET `/admin/resolution/export?start=YYYY-MM-DD&end=YYYY-MM-DD` | - | 200 CSV | 400, 401, 503 |

Urutan pemeriksaan mutasi: sesi admin (401), asal permintaan terverifikasi (403), format id untuk PATCH dan DELETE (404), `Content-Type` JSON (415), badan maksimum 32.768 byte dengan tenggat 10 detik (413; JSON rusak 400), `id` atau `version` yang valid (400), validasi field (400 dengan `fieldErrors`), lalu penyimpanan. Penyimpanan tidak dibaca sebelum sesi lolos.

Pesan galat persis: `Your admin session has expired. Sign in again.` (401), `This request could not be verified.` (403), `Record not found.` (404), `This record ID was already used for different details. Start a new record.` (409 POST), `This record was changed by someone else. Review the latest version before saving again.` (409 PATCH), `The request is too large.` (413), `Send the record as JSON.` (415), `The record details could not be read.` dan `Check the highlighted fields.` (400), `Resolution records could not be loaded.`, `The record could not be saved. Refresh the list before retrying.`, `The record could not be deleted. Please retry.`, serta `The export could not be prepared. Please try again.` (503).

<a id="csv-export"></a>
## Ekspor CSV

Panel **Export Report** mengunduh catatan yang `createdAt`-nya jatuh pada rentang tanggal Asia/Jakarta (awal inklusif, akhir eksklusif sampai tengah malam hari terakhir). Rentang bawaan: dari catatan paling awal sampai hari ini (Jakarta), disegarkan tiap 30 detik. Tanpa catatan, tombol nonaktif dengan teks `No Resolution records available to export.`; rentang tanpa hasil mengunduh header saja dengan pesan `No records in this date range. Downloaded the column headers.` Tanggal akhir yang melewati hari ini atau lebih awal dari tanggal awal ditolak (400, `Select valid dates, with the end on or after the start and no later than today.`).

Header sukses: `Content-Type: text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="resolution-records-<start>-to-<end>.csv"`, dan `X-Record-Count`.

Kolom CSV berurutan persis:

| No. | Kolom | Isi |
| --- | --- | --- |
| 1 | `Date` | Tanggal `createdAt` (`en-GB`, `dateStyle: "short"`, Asia/Jakarta) |
| 2 | `Name` | Nama pelanggan |
| 3 | `Phone` | No. WhatsApp |
| 4 | `Order / Tracking number` | Nomor pesanan |
| 5 | `Issue` | Catatan masalah |
| 6 | `Product` | Nama produk |
| 7 | `Resolution` | Label pemilik jenis Resolution |
| 8 | `Record ID` | ID `RES-...` |
| 9 | `SKU` | SKU |
| 10 | `Store` | Toko |
| 11 | `Created at (Jakarta)` | `en-GB`, `dateStyle: "short"`, `timeStyle: "medium"`, Asia/Jakarta |
| 12 | `Updated at (Jakarta)` | Format yang sama |

File diawali BOM, baris dipisah CRLF, setiap sel dikutip, dan `"` digandakan. Sel yang diawali `=`, `+`, `@`, atau `-` (setelah spasi putih atau karakter kontrol) diberi awalan `'` agar tidak dibaca sebagai rumus. Ekspor [tiket garansi](warranty.md) tidak berubah.

<a id="storage"></a>
## Penyimpanan

- Tabel baru `public.resolution_records` dengan kolom bertipe (`id`, `version`, `created_at`, `updated_at`, `customer_name`, `whatsapp`, `order_number`, `store`, `product_name`, `sku`, `problem`, `resolution`), constraint panjang dan format, serta indeks `created_at desc, id`. RLS aktif; akses dicabut dari `public`, `anon`, dan `authenticated`; hanya `service_role` (server) yang dapat membaca dan menulis. Lihat [Supabase](../integrations/supabase.md#resolution-records-migration).
- `id` berformat `RES-` ditambah UUID huruf kecil. `version` naik satu pada setiap edit; pembaruan hanya berhasil bila versi yang dikirim sama dengan versi tersimpan (optimistic concurrency), selain itu 409 dengan catatan terbaru. Pengiriman ulang pembaruan yang responsnya hilang dikenali sebagai sukses.
- Hapus bersifat keras, idempoten, dan tanpa syarat versi. Tidak ada tempat sampah.
- Cadangan lokal `.data/resolution-records/<id>.json` hanya untuk non-produksi tanpa Supabase (diabaikan Git). Produksi tanpa konfigurasi penyimpanan menolak operasi dengan galat `Resolution storage is not configured.` Kegagalan Supabase tidak dialihkan ke penyimpanan lokal.

<a id="boundaries"></a>
## Batasan

- Tidak ada rute publik, QR, atau keterkaitan dengan tiket garansi, CareDirect, maupun GascompCare. Catatan tidak membuat atau mengubah tiket.
- Data pelanggan nyata tidak boleh masuk kode, fixture, atau laporan; pengujian memakai data sintetis.
- Fitur mandiri di `src/features/resolution/`; komposisi menu di fitur admin.

<a id="status"></a>
## Status

Dirilis pada 13 November 2026 dengan commit `14914bd`. Migrasi `202611130001_resolution_records.sql` diterapkan lewat jalur rilis oleh [GitHub Actions 43361590227](https://github.com/gascomsuperlock-glitch/Gascomp/actions/runs/43361590227) sebelum promosi ke `main`. Build Hostinger `01a1d30a-074f-71d7-93fc-92cd200db333` selesai pada pukul 10.55.28 WIB dan runtime mengonfirmasi rilis aktif. Menu Resolution dan isi tabel belum diperiksa langsung di produksi. Bukti eksekusi dan pemeriksaan yang tersisa dicatat dalam [serah terima](../../work/handoffs/handoff-resolution-records-review-v1.md).

Urutan rilis: migrasi harus diterapkan lewat jalur rilis sebelum aplikasi dipromosikan, dengan otorisasi pemilik terpisah untuk penerapan migrasi dan deployment. Ikuti [prosedur deployment Hostinger](../../work/procedures/hostinger-deployment.md).
