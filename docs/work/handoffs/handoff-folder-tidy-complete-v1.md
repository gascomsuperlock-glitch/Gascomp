# Serah terima perapian struktur folder

[Indeks serah terima](../README.md) · [Peta ruang kerja](../../../CONTEXT.md) · [Struktur proyek](../../architecture/project-structure.md)

Diperbarui: 2026-12-28
Status: Selesai dan di-commit di `feat/main-site-javascript-migration`; sudah di-push ke GitHub; belum ada deployment

## Tujuan

Permintaan pemilik 28 Desember 2026, kutipan persis: "Rapihkan struktur file ini menggunakan https://github.com/RinDig/icm-architect". Daftar perubahannya diajukan lebih dulu dan disetujui dengan "oke rapikan juga foldernya".

## Bukti saat ini

| Dari | Ke |
| --- | --- |
| `Banner Web.png`, `Screenshot 2026-11-19 at 17.23.35.png`, `WhatsApp Image 2026-11-18 at 12.10.25.jpeg`, `konsep-website-flowchart.drawio`, `konsep-website-flowchart.png` di akar | `docs/reference/main-site/`, nama tetap |
| `handoff-php-javascript-blocked-v1.md`, `handoff-rust-rewrite-blocked-v1.md` | `docs/work/handoffs/_archive/` |
| Log lengkap di `CONTEXT.md` akar | [Log perubahan](../changelog.md); `CONTEXT.md` menyimpan sepuluh entri terbaru, satu baris per entri |

- Baru: [konteks folder masalah](../../architecture/folder-contexts/masalah.md) dan bagian [pengecualian ICM](../../../CONTEXT.md#icm-exceptions).
- Peta akar kini memuat `tests/` dan `tests-main-site/`. Rujukan ke `awesome-codex-subagents/` dicabut karena foldernya sudah tidak ada.
- Tautan ke tiga berkas JavaScript situs utama yang sudah dihapus dijadikan teks biasa.
- `/.claude-flow/` ditambahkan ke `.gitignore`.

## Keputusan dan koreksi

- Folder kode, `AGENTS.md`, dan isi `masalah/` sengaja tidak diubah; alasannya di [pengecualian ICM](../../../CONTEXT.md#icm-exceptions).
- `rust/CONTEXT.md` dari rencana awal tidak dibuat karena `rust/` sudah dihapus; lihat [penulisan ulang Bun](handoff-bun-rewrite-complete-v1.md).

## Verifikasi

Lokal, 28 Desember 2026:

- Hash ketujuh file yang pindah cocok sebelum dan sesudah; di kedua catatan arsip hanya tautannya yang kemudian disesuaikan.
- `masalah/` (15 file) dan `AGENTS.md` tidak berubah. Ke-25 entri log lama ada di `changelog.md` dengan teks yang sama; hanya tautannya disesuaikan.
- Pemeriksa tautan ICM (`links.py`): 0 rusak; sebelumnya 3.
- Walk test oleh agen tanpa konteks: enam dari enam pertanyaan terjawab lewat tautan. Petunjuk yang kurang jelas atau usang di `spec.md`, `project-structure.md`, `CONTEXT.md`, `main-site/CONTEXT.md`, `docs/setup/main-site.md`, dan konteks masalah sudah diperbaiki sesudahnya.
- `npm run lint` lulus dan `npm run main-site:test` 297 lulus. Pemeriksaan aplikasi lain tidak diulang karena tidak ada kode yang berubah.

Cadangan sebelum perapian ada di `~/Documents/douke-web-cadangan-20261228`, di luar repo: semua berkas yang belum dilacak, patch perubahan terhadap `e491fe2`, dan daftar status. File yang diabaikan Git, termasuk `.data/`, tidak ikut.

## Pekerjaan dan keputusan yang tersisa

`handoff-rust-rewrite-active-v2.md` dan `handoff-php-javascript-active-v2.md` masih bernama `active` walaupun pekerjaannya sudah dihentikan atau digantikan; keduanya di luar daftar yang disetujui, jadi tidak dipindah. `masalah/` sengaja tidak di-commit karena repo ini publik dan isinya memuat tangkapan layar akun serta percakapan pelanggan; satu-satunya salinan lain ada di cadangan.

## Tindakan selanjutnya

Tidak ada. Cadangan boleh dihapus pemilik, tetapi simpan isi `masalah/` bila salinannya masih diperlukan.
