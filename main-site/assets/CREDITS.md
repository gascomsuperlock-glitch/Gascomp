# Rujukan desain dan kredit

Dokumen ini mencatat sumber ide tata letak untuk situs utama (generator Rust) dan halaman publik aplikasi support. Rujukan diambil dari galeri komponen 21st.dev pada 18 November 2026. Tidak ada kode dari 21st.dev yang disalin: semua CSS dan markup ditulis sendiri berdasarkan gagasan tata letak dan perilakunya. Tabel di bawah menyebut penulis dan lisensi sebagai bentuk penghargaan.

## Pola yang diikuti

| Pola | Komponen rujukan | Lisensi |
| --- | --- | --- |
| Navigasi bergaris bawah | navigation-menu-05 | MIT |
| Hero terbelah, teks di kiri dan gambar di kanan | hero-08 dan hero karya tommyjepsen | MIT |
| Pola grid pada latar bagian | grid-pattern | MIT |
| Bagian fitur berkisi garis rambut dengan efek hover | komponen karya manuarora700 | MIT |
| Bento dan kartu abu-abu lembut | komponen karya tommyjepsen | MIT |
| Kartu ajakan di tengah dengan lencana dan dua tombol | call-to-action karya tommyjepsen | MIT |
| Footer berkolom | footer-section | MIT |

Dari komponen yang berlisensi tidak jelas ("unknown") hanya gagasan tata letak yang umum yang dipertimbangkan, tanpa menyalin struktur atau kodenya: grid-feature-cards (efferd), cta-4 dan footer-7 (shadcnblocks), serta spotlight-card.

Penulis dan URL tiap komponen mengikuti halaman komponen di 21st.dev (`https://21st.dev`); lembar tangkapan layar rujukan disimpan di folder kerja tim desain dan tidak disertakan dalam repositori.

## Foto

`img/hero-home-1873.webp` dan `img/hero-home-1280.webp` dikodekan ulang dari [`Banner Web.png`](<../../docs/reference/main-site/Banner Web.png>) yang diserahkan pemilik pada 19 November 2026 untuk hero beranda. Berkas PNG sumber tidak ikut dipublikasikan.

## Reset CSS

Aturan reset di `base.css` diadaptasi dari preflight Tailwind CSS v4 (lisensi MIT, https://tailwindcss.com).

## Font

Manrope dan Raleway dilayani dari `public/fonts` (lisensi OFL Raleway ada di folder yang sama). Tidak ada permintaan ke origin lain.
