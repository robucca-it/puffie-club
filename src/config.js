// Semua isi toko ada di sini. Yang bertanda CONTOH masih bisa berubah.
export const CONFIG = {
  // Nomor WhatsApp toko, angka saja dengan kode negara, misalnya "62812xxxxxxx".
  // Kalau kosong, WhatsApp akan meminta pembeli memilih kontak sendiri.
  waNumber: '',

  pricePerDonut: 18000, // CONTOH
  openDate: '2027-02-01', // target buka, jadi tanggal ambil paling cepat
  maxBoxes: 10, // CONTOH
  sizes: [3, 6, 9],

  // `id` harus sama dengan nama di scripts/donat/peta.py.
  flavors: [
    { id: 'klasik-dancow', name: 'Klasik Dancow' },
    { id: 'klasik-oreo', name: 'Klasik Oreo' },
    { id: 'matcha', name: 'Matcha' },
    { id: 'almond', name: 'Almond' },
    { id: 'ube', name: 'Ube' },
    { id: 'chocomint', name: 'Chocomint' },
    { id: 'pistachio', name: 'Pistachio' },
    { id: 'oreo', name: 'Oreo' },
  ],

  // CONTOH
  outlets: ['Robucca Ijen', 'Robucca Suhat', 'Kalm Malang', 'Zumma Malang'],
};
