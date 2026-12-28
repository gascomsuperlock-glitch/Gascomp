<a id="odoo-migration-plan"></a>
# Rencana migrasi data website ke Odoo

[Indeks spesifikasi](../spec.md) · [Penyimpanan Supabase](supabase.md) · [Serah terima](../../work/handoffs/handoff-odoo-migration-active-v1.md)

**Status: ACC pemilik pada 28 Desember 2026 (balasan "acc").** Tahap 0 selesai dan terverifikasi secara lokal; katalog 63 produk disetujui pemilik, tetapi pemasangan ke situs live ditahan. Keputusan 28 Desember 2026: database Odoo website memakai server kecil sendiri. Keputusan ini diberikan Tim IT; akses server ERP dan persetujuan biaya server ada pada Owner. Situs live, server, dan data produksi belum diubah.

## Ringkasan

- Tampilan `support.gascompsuperlock.com` tetap React/Node. Alamat halaman dan QR cetak tidak berubah.
- Data website pindah dari Supabase ke **Odoo Community yang terpisah dari ERP**. Tim mengelola tiket, laporan, dan produk dari layar Odoo.
- ERP Odoo dan Accurate tidak disentuh.
- Katalog dihidupkan lebih dulu dari cadangan 15 September, tanpa menunggu Odoo selesai.
- Katalog selalu punya salinan di website, sehingga tetap tampil walaupun Odoo mati.

## Keputusan pemilik

- **Recorded:** 2026-12-28
- **Source:** Pemilik menjawab "setuju, tulis rencana migrasinya ke odoo" atas pertanyaan apakah website tetap React/Node dengan data di database Odoo Community yang terpisah dari ERP.
- **Alasan yang disebut pemilik:** biaya Supabase, sudah memiliki Odoo, dan tidak ingin database tercampur.
- **Acceptance:** ACC rencana sudah diberikan. Lima keputusan di bawah belum dijawab satu per satu. Setiap perubahan pada situs live tetap meminta izin terpisah.

## Sistem akhir

```
Pengunjung -> Website React/Node (Hostinger) -> Odoo Community (server sendiri) -> database + file
                     |
                     +-> salinan katalog, dipakai saat Odoo mati
```

- Browser pengunjung tidak pernah terhubung langsung ke Odoo. Hanya server website yang boleh, dengan permintaan bertanda tangan rahasia.
- Satu addon baru, `gascomp_support`, berisi data, layar untuk tim, dan pintu khusus website.
- Kunci API resmi Odoo 20 berlaku paling lama tiga bulan. Karena itu jalur harian memakai pintu khusus addon, supaya website tidak mati bila kunci lupa diperpanjang.
- Bukti garansi dan video laporan bersifat privat dan hanya dapat dibuka tim yang sudah login.
- Usulan alamat: `data.gascompsuperlock.com`. Halaman pengelola database ditutup dari internet.
- Tersedia dua database: satu untuk uji, satu untuk produksi.
- Database dan file dicadangkan setiap hari ke luar server, dan pemulihannya diuji.

## Tempat server dan biaya

| | Server kecil sendiri (disarankan) | Server ECS yang dipakai ERP |
|---|---|---|
| Biaya tambahan | Contoh [Hostinger KVM 2](https://www.hostinger.com/vps-hosting): promo sekitar $8,99, perpanjangan $14,99 per bulan | Tidak ada bila kapasitasnya cukup |
| Risiko ke ERP | Tidak ada | Video dan pengunjung memakai disk serta prosesor yang sama dengan pabrik |
| Yang dibutuhkan | Pembelian oleh pemilik | Akses SSH dan pemeriksaan kapasitas |

Lisensi Odoo Community gratis. Sebagai pembanding, Supabase Pro mulai $25 per bulan. Selisihnya dibayar dengan perawatan: pembaruan, cadangan, dan pemantauan server menjadi tanggung jawab sendiri. Ukuran server yang pasti ditentukan setelah uji beban.

## Tahapan

Tahap 0, 1, dan 2 dapat berjalan bersamaan. Tahap berikutnya dimulai setelah tes tahap sebelumnya lulus.

| Tahap | Hasil | Tanda berhasil | Cara mundur |
|---|---|---|---|
| 0. Katalog hidup lagi | 8 produk tampil di katalog; 24 produk arsip tetap terbuka lewat QR. Formulir garansi, laporan kendala, login GascompCare, dan asisten AI diarahkan ke WhatsApp | Semua alamat produk dan QR berisi; tidak ada permintaan ke Supabase | Pasang ulang versi sebelumnya |
| 1. Server Odoo | Odoo 20 Community, database uji dan produksi, HTTPS, cadangan harian | Cadangan berhasil dipulihkan di mesin lain; pengelola database tertutup | Matikan server; belum ada yang bergantung padanya |
| 2. Addon Odoo | Data, layar tim, dan aturan bisnis di database uji | Dua klaim serentak untuk pesanan dan SKU yang sama hanya diterima satu | Hapus database uji |
| 3. Sambungan website | Setiap fitur punya saklar sendiri | Odoo dimatikan, katalog tetap tampil; video 50 MB terkirim dan dapat diputar tim | Kembalikan saklar |
| 4. Masukkan data | Isi cadangan masuk ke uji, lalu produksi | Jumlah cocok: 32 produk, 32 FAQ, 31 tutorial, 31 gambar, 3 masalah, 7 tiket, 19 bukti, 88 file | Kosongkan dan ulangi |
| 5. Peralihan | Satu fitur setiap kali: service center dan Resolution, garansi, laporan kendala, GascompCare, asisten AI, lalu katalog | Kiriman uji bertanda `[UJI]` terlihat di Odoo, lalu dihapus | Matikan saklar fitur itu |
| 6. Penutupan | Kode Supabase dihapus dan dokumen diperbarui | Semua tes lulus tanpa Supabase | Kembali ke versi tahap 5 |

## Pembagian kerja

| Pemilik | Agen |
|---|---|
| Memberi ACC rencana dan izin setiap perubahan situs live | Menulis addon, sambungan website, dan skrip impor |
| Menyediakan server dan menunjuk penanggung jawabnya | Menyiapkan skrip pemasangan, cadangan, dan tes |
| Memastikan nomor WhatsApp yang benar | Memasang nomor itu pada tahap 0 |
| Menentukan akun staf dan hak aksesnya | Melatih alur lewat panduan singkat |

Setelah satu fitur beralih, data fitur itu hanya diedit di Odoo. Layar edit yang sama di panel admin lama ditutup supaya tidak ada dua sumber data. Katalog beralih terakhir karena pengunggah video dan thumbnail masih berada di panel admin.

## Pemetaan data

| Data sekarang | Di Odoo | Aturan yang wajib ikut |
|---|---|---|
| `products`, `product_variations`, `product_images`, `tutorial_videos`, `product_issues`, `faq_items` | Produk website dan turunannya | Alamat unik; produk arsip yang pernah terbit tetap terbuka |
| `site_settings` | Satu halaman pengaturan | Nomor WhatsApp dan jam layanan |
| `warranty_tickets`, `warranty_evidence` | Tiket garansi dan lampiran privat | Pembelian paling lama satu tahun (WIB); satu klaim per nomor pesanan dan SKU, termasuk tiket terhapus |
| `care_direct_reports` | Laporan kendala dan video privat | Kiriman ulang tidak membuat laporan ganda |
| `resolution_records` | Catatan Resolution | Perubahan ditolak bila versinya sudah usang |
| `service_centers` | Service center | Hanya lokasi aktif yang tampil |
| `care_members`, `care_purchases`, `care_claims` | Anggota, pembelian, dan klaim; bukan user Odoo | Kuota klaim 3 kali jumlah unit |
| `care_sessions`, `care_login_attempts` | Data teknis | Dalam 15 menit: 5 percobaan per nama pengguna, 30 per alamat IP |
| `ai_assistance_*` (5 tabel) | Data teknis | Satu tugas satu jawaban; percakapan dihapus sesudah masa simpan |
| `duoke_import_runs` | Tidak dipindah | Menjadi berkas log |
| `main_site_leads` | Ditunda | Belum ada pada versi live |

## Risiko utama

| Risiko | Pencegahan |
|---|---|
| Odoo mati | Salinan katalog, pesan formulir yang jelas, dan pemantauan dengan peringatan |
| Data hilang lagi | Cadangan harian di luar server dan uji pulih berkala |
| Disk penuh oleh video | Batas masa simpan video dan peringatan kapasitas |
| Server tidak dirawat | Penanggung jawab ditunjuk sebelum tahap 1 |
| Perubahan lain ikut terpasang | Pekerjaan dimulai dari versi live `origin/main`, terpisah dari perubahan yang belum di-commit |

## Yang perlu diputuskan pemilik

1. **Tempat server.** Saran: server kecil sendiri. Siapa penanggung jawabnya?
2. **Tahap 0.** Saran: dikerjakan lebih dulu. Nomor WhatsApp mana yang dipakai?
3. **Data sesudah 15 September.** Saran: tetap mencari akun Supabase lama sampai tanggal yang ditentukan, lalu lanjut tanpa data itu. Lokasi service center diisi ulang dan anggota GascompCare didaftarkan ulang, karena keduanya tidak ada di cadangan.
4. **Masa simpan video garansi.** Saran: ditetapkan sebelum fitur garansi beralih.
5. **Versi Rust untuk support.** Dijawab 28 Desember 2026: pemilik menghentikan Rust. Kode support Rust dihapus dan situs utama ditulis ulang dengan Bun; lihat [serah terima Bun](../../work/handoffs/handoff-bun-rewrite-complete-v1.md).

## Yang masih asumsi

- Folder di Hostinger dapat menyimpan salinan katalog melewati pemasangan versi baru.
- Batas unggah Hostinger cukup untuk video 50 MB yang diteruskan ke Odoo.
- Addon dengan pintu sendiri tidak terkena pembatasan paket API Odoo; halaman yang dibaca tidak membahas Community.
- Kapasitas ECS, ukuran server baru, dan kenaikan harga setelah promo.

## Dasar teknis

- Cadangan: `.data/gascomp-care-release-2/`; uji pemulihan lokal: `.data/supabase-recovery/rehearse.mjs`.
- Tiga aturan garansi dijalankan sebagai satu perintah dengan kunci transaksi PostgreSQL, sama seperti sekarang.
- Skrip impor Duoke, gudang, brosur, dan ekspor pengetahuan yang memakai Supabase harus ikut dialihkan.
- Sumber: [API Odoo 20](https://www.odoo.com/documentation/20.0/developer/reference/external_api.html), [pemasangan Odoo 20](https://www.odoo.com/documentation/20.0/administration/on_premise/deploy.html), [image Docker Odoo](https://hub.docker.com/_/odoo).
