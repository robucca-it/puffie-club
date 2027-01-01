// Menyusun folder pratinjau/ tanpa bundler: file yang sama persis, kecuali three.js diambil dari CDN.
import { cp, rm, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url), out = new URL('pratinjau/', root);
await rm(out, { recursive: true, force: true });
await cp(new URL('public/', root), out, { recursive: true });
await cp(new URL('src/', root), new URL('src/', out), { recursive: true });
await cp(new URL('index.html', root), new URL('index.html', out));
await writeFile(new URL('src/load-three.js', out), `// Khusus pratinjau: three.js dari CDN, dengan satu cadangan.
const SOURCES = [
  'https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.module.js',
  'https://unpkg.com/three@0.187.0/build/three.module.js',
];
const limit = (ms) => new Promise((_, no) => { setTimeout(() => no(new Error('three.js terlalu lama dimuat')), ms); });

export async function loadThree() {
  let last;
  for (const url of SOURCES) {
    try { return await Promise.race([import(url), limit(8000)]); } catch (err) { last = err; }
  }
  throw last;
}
`);
