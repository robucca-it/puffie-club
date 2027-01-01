import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../src/config.js';
import * as o from '../src/order.js';

const flavors = ['cokelat', 'krim', 'kopi'].map((id, i) => ({ id, name: ['Cokelat', 'Krim Susu', 'Kopi Susu'][i] }));
const config = { ...CONFIG, flavors, waNumber: '62 812-000', pricePerDonut: 18000, openDate: '2027-02-01', maxBoxes: 10 };
const make = (over = {}) => ({ size: 3, box: 'krem', slots: ['cokelat', 'krim', 'krim'], qty: 2, form: { nama: 'Sari', outlet: config.outlets[0], tanggal: '2027-02-05', catatan: '' }, ...over });
const now = new Date(2027, 0, 1, 23, 30);

test('sebelum buka, paling cepat diambil di tanggal buka', () => assert.equal(o.firstDate(config, now), '2027-02-01'));
test('sesudah buka, paling cepat besok, juga di akhir bulan', () => {
  assert.equal(o.firstDate(config, new Date(2027, 1, 1, 8)), '2027-02-02');
  assert.equal(o.firstDate(config, new Date(2027, 1, 28, 8)), '2027-03-01');
});
test('tanggal yang tidak ada ditolak', () => {
  assert.equal(o.isDate('2027-02-30'), false);
  assert.equal(o.isDate('2027-02-28'), true);
  assert.equal(o.isDate(''), false);
});
test('total ikut jumlah donat dan jumlah box', () => assert.equal(o.total(config, make()), 3 * 18000 * 2));
test('campur rata mengisi yang kosong tanpa mengubah yang sudah ada', () => {
  const slots = o.fillEven(config, make({ size: 9, slots: ['kopi', ...Array(8).fill(null)] }));
  assert.equal(slots[0], 'kopi');
  for (const f of config.flavors) assert.equal(slots.filter((s) => s === f.id).length, 3);
});
test('rasa lebih banyak dari isi box: tidak ada yang dobel', () => {
  const slots = o.fillEven(CONFIG, { slots: Array(6).fill(null) });
  assert.equal(new Set(slots).size, 6);
});
test('ganti ukuran mempertahankan posisi donat', () => {
  assert.deepEqual(o.resize(make(), 6), ['cokelat', 'krim', 'krim', null, null, null]);
  assert.deepEqual(o.resize(make({ slots: [null, 'kopi', 'krim', 'krim', null, null] }), 3), [null, 'kopi', 'krim']);
});
test('pesanan lengkap lolos, yang kurang ditolak per isian', () => {
  assert.deepEqual(o.validate(config, make(), now), {});
  const bad = o.validate(config, make({ slots: ['kopi', null, null], form: { nama: ' ', outlet: 'Lain', tanggal: '2027-01-20', catatan: '' } }), now);
  assert.deepEqual(Object.keys(bad).sort(), ['box', 'nama', 'outlet', 'tanggal']);
});
test('tautan WhatsApp membawa isi pesanan dan nomor tanpa spasi', () => {
  const url = new URL(o.waLink(config, make({ form: { ...make().form, catatan: 'tolong & dipisah' } })));
  const text = url.searchParams.get('text');
  assert.equal(url.pathname, '/62812000');
  for (const part of ['2 box isi 3, box krem', '1 Cokelat, 2 Krim Susu', 'Total 6 donat, Rp108.000', 'Nama: Sari', 'Catatan: tolong & dipisah']) assert.ok(text.includes(part), part);
});

test('pilihan tanggal cepat mulai dari tanggal paling awal dan melewati akhir bulan', () => {
  assert.deepEqual(o.nextDates(config, 3, now), ['2027-02-01', '2027-02-02', '2027-02-03']);
  assert.deepEqual(o.nextDates(config, 3, new Date(2027, 1, 26, 8)), ['2027-02-27', '2027-02-28', '2027-03-01']);
});
