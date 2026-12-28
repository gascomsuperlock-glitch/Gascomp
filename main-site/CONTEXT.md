# Alat situs utama (Bun)

[Peta ruang kerja](../CONTEXT.md) · [Aturan akar](../AGENTS.md)

<a id="context"></a>
## Konteks

Cakupan: `main-site/` dan turunannya. TypeScript untuk Bun 1.5 yang membangkitkan situs statis `gascompsuperlock.com`, menyiapkan rilisnya, dan memeriksanya. Aplikasi support di `src/` adalah Next.js dan tidak mengimpor apa pun dari sini, begitu juga sebaliknya.

| Folder | Isi |
| --- | --- |
| `cli.ts` | Satu pintu masuk untuk semua perintah |
| `core/` | Tipe data, pemuatan dan validasi rilis, tautan, SEO, metadata, teks beranda |
| `routes/` | Aturan rute sebagai data; ditulis ke `routes.json` dan `.htaccess` |
| `html/` | Tampilan halaman; `h.ts` meloloskan semua teks secara bawaan |
| `site/` | `build` (keluaran statis) dan `serve` (pratinjau lokal) |
| `pipeline/` | `export`, `triage`, `approve`, `release`, `fixture` |
| `check/` | `ledger`, `parity`, `hardening`, `verify` |
| `assets/` | CSS, JavaScript peramban, dan gambar hero |
| `fixtures/` | Rilis sintetis dan halaman acuan (`golden/`) untuk tes; bukan data nyata |

<a id="inputs"></a>
## Input

- [Spesifikasi situs utama](../docs/product/features/main-site.md)
- [Penyiapan, perintah, dan variabel lingkungan](../docs/setup/main-site.md)
- [Sistem desain](../docs/product/design/brand.md#design-system-2026-11-18) untuk perubahan tampilan
- [Prosedur aktivasi](../docs/work/procedures/main-site-activation.md) hanya untuk pekerjaan rilis yang diminta pemilik

<a id="tasks"></a>
## Tugas

| Ketika diminta mengubah | Proses | Hasil yang diharapkan |
| --- | --- | --- |
| Tampilan atau teks | Ubah `html/`, `core/landing.ts`, atau `assets/`; perbarui halaman acuan dengan `UPDATE_GOLDEN=1 npm run main-site:test` lalu tinjau diff-nya | Perbedaan hanya pada halaman yang dimaksud |
| Pengalihan atau URL | Ubah `routes/build.ts`; jangan menulis `.htaccess` dengan tangan | `.htaccess` dan pratinjau memberi jawaban yang sama |
| Isi rilis | Ikuti urutan ekspor, triage, persetujuan, rilis | `release.json` hanya terbit dengan `approval.json` yang cocok |
| Pemeriksaan | Ubah `check/`; pertahankan daftar host yang ditolak | Pemeriksa tetap baca-saja |

<a id="boundaries"></a>
## Batasan

- `.data/main-site` adalah data privat pemilik. Uji perintah yang menulis pada salinan, bukan di sana.
- Rilis tanpa kata-kata persetujuan pemilik ditolak; jangan mengisi `approve` atas nama pemilik.
- Keluaran harus sama pada setiap mesin: jangan memakai `Intl`, `localeCompare`, `toLocale*`, atau `Date.parse` (dijaga ESLint). Urutan kunci memakai `lib/order.ts`.
- `serve` memakai `node:http`, bukan `Bun.serve`, karena `Bun.serve` menormalkan path seperti `/a/../b` sebelum aturan rute melihatnya.
- Jalankan dengan `--no-env-file`: Bun membaca `.env*` secara otomatis dan nilainya dapat mengubah keluaran.
- Isi dari WordPress tidak tepercaya. `raw()` hanya untuk markup buatan kode sendiri.
- Tidak ada deployment dari folder ini.

<a id="outputs-and-verification"></a>
## Output dan verifikasi

Bun ada di `~/.bun/bin`; awali dengan `export PATH="$HOME/.bun/bin:$PATH"` bila `bun` tidak ditemukan.

- `npm run lint`, `npm run typecheck`, dan `npm run main-site:test`.
- Untuk perubahan yang memengaruhi keluaran: `main-site:site -- build`, lalu `serve`, `main-site:parity`, `main-site:hardening`, dan `main-site:test:browser`.
- `main-site:verify -- --reference <dir> --actual <dir>` membandingkan dua keluaran per bita. Acuan sebelum perpindahan ke Bun ada di `.data/main-site/reference-rust/`.
