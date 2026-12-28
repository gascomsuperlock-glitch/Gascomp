# Lead situs utama dan inbox admin

[Peta ruang kerja](../../../CONTEXT.md) · [Spesifikasi](../../../docs/product/features/main-site.md)

## Cakupan dan masukan

Pada 18 November 2026, atas perintah pemilik "langsung kerjakan semuanya", implementasi Next.js/JavaScript situs utama dihapus. Situs utama `gascompsuperlock.com` kini dibangkitkan alat Bun di [`main-site/`](../../../main-site/CONTEXT.md) (lihat [penyiapan](../../../docs/setup/main-site.md)). Fitur ini hanya memegang bagian lead (formulir kontak/reseller tahap 2, belum diport) dan inbox admin. Arsip kode lama: `.data/main-site/archive/main-site-js-20261118.tar.gz` (privat). Salinan lokal sumber PHP dihapus pada 18 November 2026; sumbernya ada di branch `wp-site-tools` pada GitHub dan plugin itu masih terpasang di WordPress live. Jangan menjalankan operasi pembersihannya secara otomatis.

## Tugas dan keluaran

| Tugas | Proses | Keluaran |
| --- | --- | --- |
| API lead | `server/leads.ts` memeriksa gerbang `server/lead-config.ts` (`GASCOMP_MAIN_SITE_ENABLED`, `GASCOMP_MAIN_SITE_LEADS_ENABLED`, `GASCOMP_MAIN_SITE_ORIGIN`), origin, Turnstile, honeypot `gst_ref` (`model/lead.mjs`), dan batas ukuran; gagal tertutup. Rute: `src/app/api/main-site/leads`. | Kiriman tersimpan lewat RPC Supabase dan antrean notifikasi. |
| Inbox admin | `components/leads-admin.tsx` di `/admin/main-site/inbox`; rute JSON admin `src/app/admin/main-site/leads` memeriksa sesi admin. Header keamanan untuk `/admin/main-site/:path*` ada di `next.config.ts`. | Daftar dan perubahan status kiriman; tanpa akses publik. |
| Notifikasi | `scripts/main-site/send-notifications.mjs` membaca antrean; `--send` hanya bila pengiriman diotorisasi. | Email ke mailbox admin. |
| Situs publik, pipeline, pemeriksa | Dikerjakan di `main-site/` pada akar proyek; jangan dibuat ulang di sini. | Lihat [penyiapan](../../../docs/setup/main-site.md). |

## Batasan dan verifikasi

Jangan menyalin kredensial, pengguna, atau kiriman formulir ke sumber. Formulir publik pada situs statis tahap 1 belum aktif (`GASCOMP_MAIN_SITE_LEADS_ENABLED=false`); jangan mengaktifkannya tanpa izin pemilik. Halaman pratinjau admin `/admin/main-site` dan `GASCOMP_MAIN_SITE_PREVIEW_ENABLED` sudah dihapus. Aplikasi support dalam mode bawaan tidak boleh berubah (bandingkan `routes-manifest.json` saat build). Tidak ada `dangerouslySetInnerHTML` atau akses database dari klien. Jalankan lint, typecheck, dan test untuk perubahan di sini; tambahkan `npm run build` bila rute berubah.
