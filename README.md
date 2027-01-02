# Puffie Club

Website pre-order Puffie Club: penyusun box 3D (isi 6 dan 9) dengan loyang putar, form ambil di outlet, lalu pesanan dikirim lewat WhatsApp.

## Jalankan

```
npm install
npm run dev      # buka alamat yang muncul di terminal
npm test         # tes aturan pesanan
npm run build    # hasil siap pasang di folder dist/
```

`npm run pratinjau` membuat folder `pratinjau/`: file yang sama tanpa bundler, three.js diambil dari CDN.

## Ganti isi toko

Semua ada di `src/config.js`: nomor WhatsApp, harga, rasa, outlet, tanggal buka, batas jumlah box.
Yang bertanda CONTOH masih bisa berubah. Foto donatnya gambar komputer, dibuat di `scripts/donat/`.

Ukuran box yang dijual diatur di `sizes`. Model 3D-nya baru ada untuk isi 3, 6, dan 9.

## GitHub Pages

Setiap push ke `main` menjalankan tes, build, lalu memasang hasilnya (`.github/workflows/pages.yml`).
Sekali saja di awal: Settings, Pages, Source, pilih **GitHub Actions**.

Halaman masih contoh, jadi `index.html` memakai `noindex` supaya tidak muncul di Google. Hapus baris itu waktu toko resmi buka.

## Isi folder

| Tempat | Isi |
| --- | --- |
| `index.html`, `src/site.css` | halaman dan gaya |
| `src/app.js` | tombol, form, langkah pesanan |
| `src/order.js` | aturan pesanan dan teks WhatsApp |
| `src/scene.js`, `box.js`, `donut.js` | panggung 3D |
| `public/` | gambar, tekstur, data donat |
| `scripts/donat/`, `scripts/bake-ao.py` | pembuat donat dan foto (Python, Blender `bpy`) |

Kalau 3D tidak bisa jalan di perangkat pembeli, halaman otomatis pindah ke tampilan foto dan tetap bisa dipakai pesan.

## Font

Puffie Pita (judul) dan Manrope (teks). Lisensinya di `src/fonts/LISENSI.txt`.
