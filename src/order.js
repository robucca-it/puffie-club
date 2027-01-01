// Aturan pesanan, tanpa menyentuh halaman, supaya gampang dites.
export const BOX_NAMES = { krem: 'Krem', maroon: 'Maroon' };

const pad = (n) => String(n).padStart(2, '0');
export const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const readDate = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const isDate = (iso) => /^\d{4}-\d{2}-\d{2}$/.test(iso) && isoDate(readDate(iso)) === iso;
export const longDate = (iso) => readDate(iso).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
export const rupiah = (n) => `Rp${Math.round(n).toLocaleString('id-ID')}`;

// Paling cepat besok, atau tanggal buka kalau toko belum buka.
export function firstDate(config, now = new Date()) {
  const t = new Date(now);
  t.setDate(t.getDate() + 1);
  const tomorrow = isoDate(t);
  return tomorrow > config.openDate ? tomorrow : config.openDate;
}

// Beberapa tanggal ambil paling dekat, buat tombol pilihan cepat.
export function nextDates(config, n, now) {
  const d = readDate(firstDate(config, now));
  return Array.from({ length: n }, (_, i) => isoDate(new Date(d.getFullYear(), d.getMonth(), d.getDate() + i)));
}
export const shortDate = (iso) => {
  const d = readDate(iso);
  return [d.toLocaleDateString('id-ID', { weekday: 'short' }), d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })];
};

export const filled = (o) => o.slots.filter(Boolean).length;
export const counts = (config, o) => Object.fromEntries(config.flavors.map((f) => [f.id, o.slots.filter((s) => s === f.id).length]));
export const total = (config, o) => filled(o) * config.pricePerDonut * o.qty;
export function contents(config, o) {
  const c = counts(config, o);
  return config.flavors.filter((f) => c[f.id]).map((f) => `${c[f.id]} ${f.name}`).join(', ');
}

// Mengisi slot kosong supaya jumlah tiap rasa serata mungkin. Kalau seri, dipilih acak.
export function fillEven(config, o, random = Math.random) {
  const c = counts(config, o);
  return o.slots.map((s) => {
    if (s) return s;
    const least = Math.min(...Object.values(c)), ties = config.flavors.filter((x) => c[x.id] === least);
    const f = ties[Math.floor(random() * ties.length)];
    c[f.id]++;
    return f.id;
  });
}

export function resize(o, n) {
  return Array.from({ length: n }, (_, i) => o.slots[i] ?? null);
}

export function validate(config, o, now) {
  const errors = {}, left = o.size - filled(o), first = firstDate(config, now);
  if (left > 0) errors.box = `Box-nya masih kurang ${left} donat.`;
  if (o.form.nama.trim().length < 2) errors.nama = 'Isi namamu dulu ya.';
  if (!config.outlets.includes(o.form.outlet)) errors.outlet = 'Pilih outlet tempat kamu ambil.';
  if (!isDate(o.form.tanggal)) errors.tanggal = 'Pilih tanggal ambil.';
  else if (o.form.tanggal < first) errors.tanggal = `Paling cepat ${longDate(first)}.`;
  return errors;
}

export function orderText(config, o) {
  const lines = [
    'Halo Puffie Club, aku mau pre-order.',
    '',
    `${o.qty} box isi ${o.size}, box ${BOX_NAMES[o.box].toLowerCase()}`,
    `Isi tiap box: ${contents(config, o)}`,
    `Total ${filled(o) * o.qty} donat, ${rupiah(total(config, o))}`,
    '',
    `Nama: ${o.form.nama.trim()}`,
    `Ambil di: ${o.form.outlet}`,
    `Tanggal ambil: ${longDate(o.form.tanggal)}`,
  ];
  if (o.form.catatan.trim()) lines.push(`Catatan: ${o.form.catatan.trim()}`);
  return lines.join('\n');
}

export const waLink = (config, o) => `https://wa.me/${config.waNumber.replace(/\D/g, '')}?text=${encodeURIComponent(orderText(config, o))}`;
