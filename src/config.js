// Semua isi toko ada di sini. Yang bertanda CONTOH masih bisa berubah.
export const CONFIG = {
  // Nomor WhatsApp toko, angka saja dengan kode negara, misalnya "62812xxxxxxx".
  // Kalau kosong, WhatsApp akan meminta pembeli memilih kontak sendiri.
  waNumber: '',

  pricePerDonut: 18000, // CONTOH
  openDate: '2027-02-01', // target buka, jadi tanggal ambil paling cepat
  maxBoxes: 10, // CONTOH
  sizes: [3, 6, 9],

  // `id` harus sama dengan nama di scripts/donat/peta.py. Teksnya CONTOH.
  flavors: [
    { id: 'klasik-dancow', name: 'Klasik Dancow', text: 'Donat klasik, ditabur tebal susu Dancow.' },
    { id: 'klasik-oreo', name: 'Klasik Oreo', text: 'Donat klasik, dibalur remah Oreo.' },
    { id: 'matcha', name: 'Matcha', text: 'Glaze matcha, garis cokelat putih.' },
    { id: 'almond', name: 'Almond', text: 'Glaze karamel, irisan almond.' },
    { id: 'ube', name: 'Ube', text: 'Glaze ubi ungu, remah ungu.' },
    { id: 'chocomint', name: 'Chocomint', text: 'Glaze mint, garis dan remah cokelat.' },
    { id: 'pistachio', name: 'Pistachio', text: 'Glaze pistachio, cacahan kacangnya.' },
    { id: 'oreo', name: 'Oreo', text: 'Glaze krim putih, potongan Oreo.' },
  ],

  // CONTOH
  outlets: ['Robucca Ijen', 'Robucca Suhat', 'Kalm Malang', 'Zumma Malang'],
};
