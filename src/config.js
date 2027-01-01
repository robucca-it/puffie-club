// Semua isi toko ada di sini. Yang bertanda CONTOH masih bisa berubah.
export const CONFIG = {
  // Nomor WhatsApp toko, angka saja dengan kode negara, misalnya "62812xxxxxxx".
  // Kalau kosong, WhatsApp akan meminta pembeli memilih kontak sendiri.
  waNumber: '',

  pricePerDonut: 18000, // CONTOH
  openDate: '2027-02-01', // target buka, jadi tanggal ambil paling cepat
  maxBoxes: 10, // CONTOH
  sizes: [3, 6, 9],

  // CONTOH. `id` harus sama dengan nama di scripts/donat/peta.py.
  flavors: [
    { id: 'cokelat', name: 'Cokelat', text: 'Glaze cokelat pekat, ditabur meses.' },
    { id: 'krim', name: 'Krim Susu', text: 'Glaze susu lembut, meses merah marun.' },
    { id: 'kopi', name: 'Kopi Susu', text: 'Glaze kopi susu, garis kopi, remah renyah.' },
  ],

  // CONTOH
  outlets: ['Robucca Ijen', 'Robucca Suhat', 'Kalm Malang', 'Zumma Malang'],
};
