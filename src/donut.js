// Donat 3D dari peta permukaan yang dibuat scripts/donat/peta.py.
// Bentuk dasarnya torus (u keliling, v penampang) dengan tinggi dari kisi kasar; detail halusnya dari normal map.

import { retry } from './retry.js';

export async function loadDonutKit(THREE, flavors, maxAniso) {
  const data = await retry(async () => {
    const res = await fetch(new URL('data/donat.json', document.baseURI));
    if (!res.ok) throw new Error('Data donat gagal dimuat.');
    return res.json();
  });
  const loader = new THREE.TextureLoader();
  const load = async (file, srgb) => {
    const t = await retry(() => loader.loadAsync(new URL(`img/${file}`, document.baseURI).href));
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = maxAniso;
    return t;
  };
  return Promise.all(flavors.map(async (f) => {
    const d = data.flavors[f.id];
    const [map, normalMap, gloss] = await Promise.all([load(`donat-${f.id}-warna.webp`, true), load(`donat-${f.id}-normal.webp`), load(`donat-${f.id}-kilap.webp`)]);
    return {
      body: bodyGeometry(THREE, data, d),
      bodyMat: new THREE.MeshPhysicalMaterial({
        map, normalMap, roughnessMap: gloss, clearcoatMap: gloss, roughness: 1, clearcoat: 0.55, clearcoatRoughness: 0.1, normalScale: new THREE.Vector2(1, 1),
      }),
      tops: topsGeometry(THREE, data, d),
      topsMat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42 }),
    };
  }));
}

function surface(data, seed, u, v, h) {
  const c = data.R + 0.9 * Math.sin(2 * u + seed) + 0.5 * Math.sin(3 * u + 2.1 * seed);
  const rad = data.r + 0.7 * Math.sin(2 * u + 1.7 * seed + 1) * Math.cos(v) + 0.5 * Math.sin(5 * u + seed) + h;
  const s = Math.sin(v), q = c + rad * Math.cos(v);
  return [q * Math.cos(u), q * Math.sin(u), rad * s * (s > 0 ? 1.14 : 0.92)];
}

function bodyGeometry(THREE, data, d) {
  const { gu, gv } = data, P = [], pos = [], nor = [], uv = [], idx = [];
  const at = (i, j) => P[((j + gv) % gv) * gu + ((i + gu) % gu)];
  for (let j = 0; j < gv; j++) for (let i = 0; i < gu; i++) P.push(surface(data, d.seed, (i / gu) * 2 * Math.PI, (j / gv) * 2 * Math.PI, d.h[j * gu + i]));
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  for (let j = 0; j <= gv; j++) {
    for (let i = 0; i <= gu; i++) {
      pos.push(...at(i, j));
      a.fromArray(at(i + 1, j)).sub(b.fromArray(at(i - 1, j)));
      const t = a.clone();
      a.fromArray(at(i, j + 1)).sub(b.fromArray(at(i, j - 1)));
      t.cross(a).normalize();
      nor.push(t.x, t.y, t.z);
      uv.push(i / gu, j / gv);
      if (i < gu && j < gv) {
        const k = j * (gu + 1) + i;
        idx.push(k, k + 1, k + gu + 2, k, k + gu + 2, k + gu + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// Semua topping satu donat digabung jadi satu bentuk supaya ringan digambar.
function topsGeometry(THREE, data, d) {
  const stick = new THREE.CapsuleGeometry(0.78, 2.9, 2, 6).rotateZ(Math.PI / 2).toNonIndexed();
  const shapes = {
    meses: [stick, 0.45],
    remah: [new THREE.IcosahedronGeometry(1.15, 0).scale(1.3, 1, 0.85), 0.45],
    almond: [new THREE.IcosahedronGeometry(1, 1).scale(3.2, 2, 0.45), 0.5],
    keping: [new THREE.DodecahedronGeometry(1.25, 0).scale(1.45, 1.05, 0.8), 0.7],
  };
  const pos = [], nor = [], col = [], c = new THREE.Color(), m = new THREE.Matrix4(), v = new THREE.Vector3();
  const n = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), x = new THREE.Vector3(), y = new THREE.Vector3();
  for (const [kind, color, a, b, turn, h, s] of d.tops) {
    n.set(Math.cos(b) * Math.cos(a), Math.cos(b) * Math.sin(a), Math.sin(b));
    e1.set(-Math.sin(a), Math.cos(a), 0);
    e2.crossVectors(n, e1);
    x.copy(e1).multiplyScalar(Math.cos(turn)).addScaledVector(e2, Math.sin(turn));
    y.crossVectors(n, x);
    m.makeBasis(x, y, n);
    const [g, lift] = shapes[kind], p = surface(data, d.seed, a, b, h + lift);
    c.set(color);
    for (let i = 0; i < g.attributes.position.count; i++) {
      v.fromBufferAttribute(g.attributes.position, i).multiplyScalar(s).applyMatrix4(m);
      pos.push(v.x + p[0], v.y + p[1], v.z + p[2]);
      v.fromBufferAttribute(g.attributes.normal, i).applyMatrix4(m);
      nor.push(v.x, v.y, v.z);
      col.push(c.r, c.g, c.b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
