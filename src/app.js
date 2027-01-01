import { CONFIG } from './config.js';
import * as order from './order.js';
import { loadThree } from './load-three.js';
import { retry } from './retry.js';

const STORE_KEY = 'puffie-box-v2';
const FULL_TEXT = 'Box-nya sudah penuh. Keluarkan satu donat, atau pilih box yang lebih besar.';
const ANGKA = ['', 'Satu', 'Dua', 'Tiga', 'Empat', 'Lima', 'Enam', 'Tujuh', 'Delapan', 'Sembilan', 'Sepuluh'];
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const photo = (f) => `img/foto-${f.id}.webp`;
const above = (id) => `<img src="img/atas-${esc(id)}.webp" alt="" width="48" height="48">`;
const stepper = (f) => `<button type="button" data-act="kurang" aria-label="Kurangi ${esc(f.name)}">&minus;</button><output aria-label="Jumlah ${esc(f.name)}">0</output><button type="button" data-act="tambah" aria-label="Tambah ${esc(f.name)}">+</button>`;
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const scrollTo = (node) => node.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'start' });

const state = { size: 6, box: 'krem', slots: Array(6).fill(null), qty: 1, step: 'isi', form: { nama: '', outlet: '', tanggal: '', catatan: '' } };
const STEPS = ['isi', 'ambil', 'kirim'];
const FIELDS = { nama: '#nama', outlet: '#f-outlet', tanggal: '#f-tanggal' };
const form = $('#form');
const phone = window.matchMedia('(max-width: 959px)');
const seen = { builder: false, total: false }; // bagian yang sedang kelihatan di layar
const touched = new Set(); // kolom yang sudah pernah diisi lalu ditinggal
let view = null;
let noticeTimer = 0;
let tried = false;
let before = {};
let added = ''; // rasa yang barusan masuk, disebut di teks status

// ---------- Simpan dan pulihkan: di perangkat cuma isi box, bukan data diri ----------
function restore(data) {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(STORE_KEY) || '{}') || {}; } catch { /* penyimpanan tidak tersedia */ }
  const src = { ...saved, ...data };
  if (CONFIG.sizes.includes(src.size)) state.size = src.size;
  if (order.BOX_NAMES[src.box]) state.box = src.box;
  const ids = CONFIG.flavors.map((f) => f.id), slots = Array.isArray(src.slots) ? src.slots : [];
  state.slots = Array.from({ length: state.size }, (_, i) => (ids.includes(slots[i]) ? slots[i] : null));
  if (Number.isInteger(src.qty)) state.qty = Math.min(CONFIG.maxBoxes, Math.max(1, src.qty));
  if (data.form) for (const k of Object.keys(state.form)) if (typeof data.form[k] === 'string') state.form[k] = data.form[k];
}
function save() {
  const { size, box, slots, qty } = state;
  try { localStorage.setItem(STORE_KEY, JSON.stringify({ size, box, slots, qty })); } catch { /* penyimpanan tidak tersedia */ }
}

// ---------- Isi halaman dari config ----------
function build() {
  const price = order.rupiah(CONFIG.pricePerDonut), first = order.longDate(order.firstDate(CONFIG));
  const count = ANGKA[CONFIG.flavors.length] || CONFIG.flavors.length;
  $('#judul-menu').textContent = `${count} rasa, campur sesukamu`;
  $('#harga-menu').textContent = `Semua rasa ${price} per donat.`;
  $('#harga-mulai').textContent = `Isi ${CONFIG.sizes[0]} mulai ${order.rupiah(CONFIG.sizes[0] * CONFIG.pricePerDonut)}`;
  $('#daftar-menu').innerHTML = CONFIG.flavors.map((f) => `
    <li class="item" data-id="${esc(f.id)}">
      <img src="${photo(f)}" alt="Donat ${esc(f.name)}" width="760" height="580" loading="lazy">
      <h3>${esc(f.name)}</h3>
      <p>${esc(f.text)}</p>
      <button type="button" class="btn btn-small" data-tambah aria-label="Tambah ${esc(f.name)} ke box">Tambah</button>
      <span class="stepper" hidden>${stepper(f)}</span>
    </li>`).join('');
  $('#ukuran').innerHTML = CONFIG.sizes.map((n) => `
    <label class="size"><input type="radio" name="ukuran" value="${n}"><span><b>${n}</b><small>${order.rupiah(n * CONFIG.pricePerDonut)}</small></span></label>`).join('');
  $('#warna').innerHTML = Object.entries(order.BOX_NAMES).map(([id, name]) => `
    <label class="color"><input type="radio" name="warna" value="${id}"><span><i class="sw sw-${id}"></i>${name}</span></label>`).join('');
  $('#rasa').innerHTML = CONFIG.flavors.map((f) => `
    <li data-id="${esc(f.id)}">
      ${above(f.id)}
      <span class="rasa-nama">${esc(f.name)}</span>
      <span class="stepper">${stepper(f)}</span>
    </li>`).join('');
  $('#pilih-outlet').innerHTML = CONFIG.outlets.map((o) => `<label><input type="radio" name="outlet" value="${esc(o)}"><span>${esc(o)}</span></label>`).join('');
  $('#pilih-hari').innerHTML = [...order.nextDates(CONFIG, 4).map((d) => [d, ...order.shortDate(d), order.longDate(d)]), ['lain', 'Tanggal', 'lain', 'Tanggal lain']]
    .map(([v, a, b, full]) => `<label><input type="radio" name="hari" value="${v}" aria-label="${full}"><span>${a}<b>${b}</b></span></label>`).join('');
  $('#daftar-outlet').innerHTML = CONFIG.outlets.map((o) => `
    <li><h3>${esc(o)}</h3><p>
      <a href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(`${o} Malang`)}" target="_blank" rel="noopener">Lihat di Maps</a>
      <button type="button" class="btn btn-small" data-outlet="${esc(o)}">Ambil di sini</button></p></li>`).join('');
  form.tanggal.min = order.firstDate(CONFIG);
  for (const el of $$('[data-tanggal]')) el.textContent = first;
  $('#catatan-wa').hidden = Boolean(CONFIG.waNumber.replace(/\D/g, ''));
  for (const k of Object.keys(state.form)) form[k].value = state.form[k];
  if (state.form.tanggal) {
    form.hari.value = state.form.tanggal;
    if (!form.hari.value) { form.hari.value = 'lain'; form.tanggal.hidden = false; }
  }
}

// ---------- Tampilan ----------
function statusText() {
  const left = state.size - order.filled(state);
  if (!view) return 'Menyiapkan box…';
  if (left === state.size) return view.kind === 'foto' ? 'Ketuk donat di bawah buat masuk ke box.' : 'Seret donat ke box, atau ketuk saja.';
  return `${added ? `${added} masuk. ` : ''}${left ? `Kurang ${left} donat lagi.` : 'Box-nya penuh, siap dipesan.'}`;
}
function notice(text) {
  $('#status').textContent = text;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { noticeTimer = 0; $('#status').textContent = statusText(); }, 3800);
}
function showErrors(errors) {
  for (const [k, sel] of Object.entries(FIELDS)) {
    const text = tried || touched.has(k) ? errors[k] || '' : '';
    $(`#err-${k}`).textContent = text;
    $(sel).toggleAttribute('data-salah', Boolean(text));
  }
  form.nama.setAttribute('aria-invalid', String(form.nama.closest('.f').querySelector('.err').textContent !== ''));
}
// Bar kecil di bawah layar: isi box tetap kelihatan waktu boxnya sendiri tidak ada di layar.
function renderBar() {
  const n = order.filled(state), left = state.size - n, inside = seen.builder;
  const open = n > 0 && state.step !== 'kirim' && (!inside || (phone.matches && state.step === 'isi' && !seen.total));
  $('#bar').hidden = !open;
  document.body.classList.toggle('ada-bar', open);
  if (!open) return;
  const node = $('#bar-slot'), key = state.slots.join();
  if (node.dataset.isi !== key) {
    const old = (node.dataset.isi || '').split(',');
    node.innerHTML = state.slots.map((id, i) => `<i${id && id !== old[i] ? ' class="baru"' : ''}>${id ? above(id) : ''}</i>`).join('');
    node.dataset.isi = key;
  }
  $('#bar-sisa').textContent = left ? `Kurang ${left} donat` : 'Box penuh';
  $('#bar-harga').textContent = order.rupiah(n * CONFIG.pricePerDonut);
  $('#bar-aksi').hidden = inside && left > 0;
  $('#bar-aksi').textContent = state.step === 'ambil' ? 'Lanjut pesan' : left ? 'Lihat box' : 'Lanjut';
}
function render() {
  const n = order.filled(state), c = order.counts(CONFIG, state), full = n === state.size, builder = $('#pesan');
  builder.dataset.box = state.box;
  builder.dataset.step = state.step;
  for (const p of $$('[data-panel]')) p.hidden = p.dataset.panel !== state.step;
  for (const i of $$('#ukuran input')) i.checked = Number(i.value) === state.size;
  for (const i of $$('#warna input')) i.checked = i.value === state.box;
  for (const li of $$('#rasa li, #daftar-menu li')) {
    const many = c[li.dataset.id], first = $('[data-tambah]', li);
    li.dataset.n = many;
    $('output', li).textContent = many;
    $('[data-act="tambah"]', li).disabled = full;
    if (first) { first.disabled = full; first.hidden = many > 0; $('.stepper', li).hidden = !many; }
  }
  for (const b of $$('[data-langkah]')) {
    const k = STEPS.indexOf(b.dataset.langkah), now = STEPS.indexOf(state.step);
    b.disabled = k > now && !(k === 1 && full);
    b.parentNode.dataset.status = k === now ? 'kini' : k < now ? 'lewat' : '';
    if (k === now) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
  }
  $('#campur').textContent = n && !full ? 'Isi sisanya otomatis' : 'Isi otomatis';
  $('#campur').disabled = full;
  $('#kosongkan').disabled = !n;
  $('#hitung').textContent = `${n} dari ${state.size} donat`;
  $('#harga').textContent = order.rupiah(n * CONFIG.pricePerDonut);
  $('#lanjut').disabled = !full;
  $('#lanjut').textContent = full ? 'Lanjut pilih outlet' : `Kurang ${state.size - n} donat lagi`;
  if (!noticeTimer) $('#status').textContent = statusText();
  $('#kanvas').setAttribute('aria-label', `Box isi ${state.size} warna ${order.BOX_NAMES[state.box].toLowerCase()}: ${order.contents(CONFIG, state) || 'masih kosong'}.`);

  $('#jumlah').textContent = state.qty;
  $('#jumlah-kurang').disabled = state.qty <= 1;
  $('#jumlah-tambah').disabled = state.qty >= CONFIG.maxBoxes;
  $('#ringkas').textContent = `Box ${order.BOX_NAMES[state.box].toLowerCase()} isi ${state.size}`;
  $('#ringkas-isi').textContent = order.contents(CONFIG, state);
  $('#total').textContent = order.rupiah(order.total(CONFIG, state));
  const errors = order.validate(CONFIG, state), ok = !Object.keys(errors).length;
  showErrors(errors);
  $('#kirim').href = ok ? order.waLink(CONFIG, state) : '#pesan';
  renderBar();
  if (state.step === 'kirim') {
    $('#buka-lagi').href = order.waLink(CONFIG, state);
    $('#ringkas-akhir').textContent = `${state.qty} box isi ${state.size}, ${order.rupiah(order.total(CONFIG, state))}. Diambil ${order.longDate(state.form.tanggal)} di ${state.form.outlet}.`;
  }
}
function commit(sync = true) {
  const now = order.counts(CONFIG, state), more = CONFIG.flavors.filter((f) => now[f.id] > (before[f.id] || 0));
  added = more.length === 1 ? more[0].name : '';
  before = now;
  render();
  if (sync) view?.set(state);
  save();
}

// ---------- Aksi ----------
function add(id) {
  const i = state.slots.indexOf(null);
  if (i < 0) { view?.full(CONFIG.flavors.findIndex((f) => f.id === id)); notice(FULL_TEXT); return false; }
  state.slots[i] = id;
  commit();
  return true;
}
function removeAt(i) {
  if (i < 0) return;
  state.slots[i] = null;
  commit();
}
function go(step, push = true) {
  // Tombol kembali di HP balik ke langkah sebelumnya, bukan keluar dari halaman.
  if (push && step !== state.step) try { history.pushState({ step }, ''); } catch { /* riwayat tidak tersedia */ }
  state.step = step;
  commit();
  scrollTo($('#pesan'));
  $(`[data-panel="${step}"] h2`).focus({ preventScroll: true });
}
function check() {
  const errors = order.validate(CONFIG, state);
  if (!Object.keys(errors).length) return true;
  tried = true;
  if (errors.box) { go('isi'); notice(errors.box); return false; }
  showErrors(errors);
  const node = $(FIELDS[['outlet', 'tanggal', 'nama'].find((k) => errors[k])]);
  (node.matches('input') ? node : $('input:checked, input', node)).focus();
  return false;
}
function bind() {
  $('#ukuran').addEventListener('change', (e) => {
    const n = Number(e.target.value), dropped = state.slots.slice(n).filter(Boolean).length;
    state.slots = order.resize(state, n);
    state.size = n;
    commit();
    if (dropped) notice(`${dropped} donat balik ke loyang karena box-nya lebih kecil.`);
  });
  $('#warna').addEventListener('change', (e) => { state.box = e.target.value; commit(); });
  for (const list of [$('#rasa'), $('#daftar-menu')]) list.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const li = b.closest('li'), { id } = li.dataset;
    state.step = 'isi';
    if (b.dataset.act === 'kurang') removeAt(state.slots.lastIndexOf(id)); else add(id);
    // Tombol yang barusan ditekan bisa hilang, jadi fokusnya dipindah ke tombol penggantinya.
    if (!b.offsetParent || b.disabled) $$('button', li).find((x) => x.offsetParent && !x.disabled)?.focus({ preventScroll: true });
  });
  $('#daftar-outlet').addEventListener('click', (e) => {
    const b = e.target.closest('[data-outlet]');
    if (!b) return;
    state.form.outlet = b.dataset.outlet;
    form.outlet.value = b.dataset.outlet;
    const full = order.filled(state) === state.size;
    go(full ? 'ambil' : 'isi');
    if (!full) notice(`${b.dataset.outlet} sudah dipilih. Sekarang isi box-nya.`);
  });
  $('#campur').addEventListener('click', () => { state.slots = order.fillEven(CONFIG, state); commit(); });
  $('#kosongkan').addEventListener('click', () => { state.slots = state.slots.map(() => null); commit(); });
  $('#lanjut').addEventListener('click', () => go('ambil'));
  for (const b of $$('[data-ubah]')) b.addEventListener('click', () => go('isi'));
  for (const b of $$('[data-langkah]')) b.addEventListener('click', () => { if (b.dataset.langkah !== state.step) go(b.dataset.langkah); });
  $('#bar-aksi').addEventListener('click', () => {
    if (state.step === 'isi' && order.filled(state) === state.size) go('ambil'); else scrollTo($('#pesan'));
  });
  const watch = (node, key, margin) => new IntersectionObserver((list) => { seen[key] = list.at(-1).isIntersecting; renderBar(); }, { rootMargin: margin }).observe(node);
  watch($('#pesan'), 'builder', '-45% 0px -45% 0px');
  watch($('[data-panel="isi"] .f-total'), 'total', '0px');
  phone.addEventListener('change', renderBar);
  try { history.replaceState({ step: state.step }, ''); } catch { /* riwayat tidak tersedia */ }
  window.addEventListener('popstate', (e) => { if (STEPS.includes(e.state?.step) && e.state.step !== state.step) go(e.state.step, false); });
  $('#jumlah-kurang').addEventListener('click', () => { state.qty = Math.max(1, state.qty - 1); commit(false); });
  $('#jumlah-tambah').addEventListener('click', () => { state.qty = Math.min(CONFIG.maxBoxes, state.qty + 1); commit(false); });
  const read = () => { for (const k of Object.keys(state.form)) state.form[k] = form[k].value; render(); };
  form.addEventListener('input', (e) => {
    if (e.target.name === 'hari') {
      const other = e.target.value === 'lain';
      form.tanggal.hidden = !other;
      form.tanggal.value = other ? '' : e.target.value;
      if (other) form.tanggal.focus();
    }
    if (e.target === form.tanggal && form.tanggal.value) touched.add('tanggal');
    read();
  });
  form.nama.addEventListener('blur', () => { if (form.nama.value) { touched.add('nama'); render(); } });
  form.addEventListener('submit', (e) => { e.preventDefault(); if (check()) $('#kirim').focus(); });
  // Tautan WhatsApp dibuka browser sendiri. Di sini datanya cuma dicek dulu.
  $('#kirim').addEventListener('click', (e) => {
    if (!check()) { e.preventDefault(); return; }
    setTimeout(() => go('kirim'), 500);
  });
  $('#salin').addEventListener('click', async (e) => {
    const b = e.currentTarget;
    if (!check()) return;
    try { await navigator.clipboard.writeText(order.orderText(CONFIG, state)); b.textContent = 'Pesanan tersalin'; } catch { b.textContent = 'Tidak bisa menyalin di sini'; }
    setTimeout(() => { b.textContent = 'Salin teks pesanan'; }, 2400);
  });
}

// ---------- Cadangan tanpa 3D: foto donat di dalam box dilihat dari atas ----------
function createPhotoView() {
  const node = $('#cadangan');
  node.hidden = false;
  const img = (id) => `<img src="img/atas-${id}.webp" alt="">`;
  node.innerHTML = `<div class="c-box"></div><div class="c-loyang">${CONFIG.flavors.map((f) => `<button type="button" data-id="${esc(f.id)}" aria-label="Tambah ${esc(f.name)}">${img(f.id)}</button>`).join('')}</div>`;
  const boxNode = $('.c-box', node);
  node.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || state.step !== 'isi') return;
    if (b.dataset.id) add(b.dataset.id); else removeAt(Number(b.dataset.i));
  });
  return {
    kind: 'foto',
    set(next) {
      boxNode.innerHTML = next.slots.map((id, i) => (id ? `<button type="button" data-i="${i}" aria-label="Keluarkan donat ${i + 1}">${img(id)}</button>` : '<span></span>')).join('');
    },
    full() {},
  };
}

async function openView() {
  try {
    const [THREE, { createScene }] = await Promise.all([retry(loadThree), retry(() => import('./scene.js'))]);
    view = await createScene(THREE, {
      canvas: $('#kanvas'),
      flavors: CONFIG.flavors,
      onChange: (slots) => { state.slots = slots; commit(false); },
      onNotice: () => notice(FULL_TEXT),
    });
  } catch (err) {
    console.warn('Tampilan 3D tidak bisa dipakai, jadi pakai tampilan foto.', err);
    view = createPhotoView();
  }
  $('#panggung').dataset.view = view.kind;
  view.set(state, { animate: false });
  render();
  if (new URLSearchParams(location.search).has('debug')) window.puffie = { view, state };
}

// Gambar yang gagal dimuat dicoba lagi sampai tiga kali.
function watchImages() {
  const again = (img) => {
    const n = Number(img.dataset.coba || 0);
    if (n >= 3) return;
    img.dataset.coba = n + 1;
    setTimeout(() => { img.src = img.getAttribute('src'); }, 800 * 2 ** n);
  };
  document.addEventListener('error', (e) => { if (e.target instanceof HTMLImageElement) again(e.target); }, true);
  for (const img of document.images) if (img.complete && !img.naturalWidth) again(img);
}

function start(data) {
  watchImages();
  restore(data || {});
  build();
  before = order.counts(CONFIG, state);
  bind();
  render();
  openView();
  window.claude?.hot?.snapshot?.(() => ({ ...state, slots: [...state.slots], form: { ...state.form } }));
}
if (window.claude?.hot?.ready) window.claude.hot.ready(start);
else start(window.claude?.hot?.data ?? {});
