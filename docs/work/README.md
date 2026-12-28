<a id="work-handoff-index"></a>
# Indeks serah terima pekerjaan

[Peta tugas](../product/spec.md) · [Alur kerja](workflow.md) · [Struktur proyek](../architecture/project-structure.md)

Buka hanya catatan yang relevan dengan pekerjaan yang diminta. Catatan adalah pengamatan bertanggal;
verifikasi file saat ini sebelum mempercayainya. Indeks ini bukan daftar tugas produk lengkap. Status dan tindakan selanjutnya berada di dalam catatan yang terhubung. Catatan yang sudah digantikan versi baru ada di `handoffs/_archive/`, dan riwayat tugas di [log perubahan](changelog.md).

| Alur kerja | Serah terima |
| --- | --- |
| Migrasi situs utama ke JavaScript (dibuka kembali 17 November 2026) | [Migrasi situs utama](handoffs/handoff-php-javascript-active-v2.md) |
| Penulisan ulang situs utama ke Bun 1.5 dan penghapusan Rust (diminta 28 Desember 2026) | [Penulisan ulang Bun](handoffs/handoff-bun-rewrite-complete-v1.md) |
| Penulisan ulang ke Rust (dihentikan pemilik 28 Desember 2026; acuan sejarah) | [Penulisan ulang Rust](handoffs/handoff-rust-rewrite-active-v2.md) |
| Perapian struktur folder dengan metode ICM (28 Desember 2026) | [Perapian folder](handoffs/handoff-folder-tidy-complete-v1.md) |
| Perbaikan parser konfigurasi proyek Codex | [Konfigurasi Codex](handoffs/handoff-codex-config-complete-v1.md) |
| Rilis seluruh perubahan ke GitHub dan Hostinger | [Rilis seluruh perubahan](handoffs/handoff-full-release-complete-v1.md) |
| QR produk biasa dan QR halaman depan bermerk | [QR Bermerk](handoffs/handoff-branded-qr-complete-v2.md) |
| Pagination produk halaman utama | [Pagination katalog](handoffs/handoff-catalog-pagination-complete-v1.md) |
| Simpan diagnosis produk baru online | [Katalog Simpan](handoffs/handoff-catalog-save-review-v1.md) |
| Laporan kendala CareDirect | [CareDirect](handoffs/handoff-care-direct-complete-v1.md) |
| Kontrol status tiket garansi | [Garansi](handoffs/handoff-warranty-review-v1.md) |
| Status Pending pada dropdown tiket garansi | [Status Pending](handoffs/handoff-warranty-pending-complete-v1.md) |
| Kegagalan halaman browser saat mengirim klaim garansi | [Pengiriman garansi](handoffs/handoff-warranty-submission-complete-v1.md) |
| Video klaim garansi gagal dikirim dari sebagian ponsel | [Video ponsel](handoffs/handoff-warranty-mobile-video-review-v1.md) |
| Solusi klaim garansi tukar tambah pada tiket garansi | [Solusi tukar tambah](handoffs/handoff-warranty-trade-in-complete-v2.md) |
| Ekspor tiket garansi berdasarkan tanggal solusi | [Ekspor tanggal solusi](handoffs/handoff-warranty-solution-date-export-review-v1.md) |
| Catatan Resolution input admin | [Catatan Resolution](handoffs/handoff-resolution-records-review-v1.md) |
| Layanan Supabase dibatasi karena kuota penyimpanan | [Pembatasan Supabase](handoffs/handoff-supabase-storage-restricted-blocked-v1.md) |
| Migrasi data website dari Supabase ke Odoo Community | [Migrasi Odoo](handoffs/handoff-odoo-migration-active-v1.md) |
| Gangguan situs utama WordPress `gascompsuperlock.com` | [Gangguan situs utama](handoffs/handoff-main-site-outage-review-v1.md) |
| Perubahan pengetahuan yang ada dan catatan produk | [Pengetahuan](handoffs/handoff-knowledge-review-v1.md) |
| Penggantian nama asisten website menjadi Siska | [Nama Siska](handoffs/handoff-assistant-siska-review-v1.md) |
| Seluruh vault pengetahuan untuk Gascomp Assistant | [Pengetahuan penuh asisten](handoffs/handoff-full-knowledge-assistant-v1.md) |
| Balasan Duoke 24/7 dari Obsidian admin Q&A, diorkestasi oleh Hermes melalui Chrome tanpa antarmuka | [Hermes Duoke](handoffs/handoff-duoke-hermes-active-v2.md) |

<a id="reusable-methods"></a>
## Metode yang dapat digunakan kembali

- [Menangkap koreksi dan keputusan](learning.md): ubah dialog aktual dan verifikasi menjadi instruksi yang dapat digunakan kembali.
- [Prosedur status garansi](procedures/warranty-status.md): periksa, ubah, dan verifikasi perilaku status/penyelesaian; bukti saat ini tetap berada di serah terima.
- [Prosedur deployment Hostinger](procedures/hostinger-deployment.md): rilis, periksa, dan pulihkan deployment `support.gascompsuperlock.com`, termasuk batasan docroot bersama.
- [Prosedur aktivasi situs utama](procedures/main-site-activation.md): situs uji Node.js di Hostinger lalu cutover apex `gascompsuperlock.com`; diusulkan, belum pernah dijalankan, tiap tahap butuh izin pemilik.
- [Prosedur peralihan support ke server Rust](procedures/support-rust-cutover.md): dibatalkan 28 Desember 2026; jangan dijalankan.
