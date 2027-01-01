// Box dari pola potong: tiap panel dilipat ke tempatnya dan diberi tebal kertas.
import { BOX } from './data/box.js';

export { BOX };
const THICK = 0.9; // mm
const LID_PARTS = new Set(['top', 'flap', 'earL', 'earR']);

export function buildBox(THREE, n, { outside, inside, edge }) {
  const m = BOX[n], { L, W, H } = m, [, x1, x2] = m.x, [, y1, y2, y3, y4] = m.y;
  const tw = m.size[0] + 20, th = m.size[1] + 20, o = 0.7;
  const fold = {
    base: (a, b) => [a - x1, b - y1, 0],
    low: (a, b) => [a - x1, 0, y1 - b],
    back: (a, b) => [a - x1, W, b - y2],
    left: (a, b) => [0, b - y1, x1 - a],
    right: (a, b) => [L, b - y1, a - x2],
    top: (a, b) => [a - x1, -(b - y3) * (W + o) / W, 0],
    flap: (a, b) => [a - x1, -(W + o), -(b - y4)],
    earL: (a, b) => [1.2, -(W + o) + (x1 - a), -(b - y4)],
    earR: (a, b) => [L - 1.2, -(W + o) + (a - x2), -(b - y4)],
  };
  const group = new THREE.Group(), lid = new THREE.Group();
  lid.position.set(0, W, H + 0.3);
  group.add(lid);
  for (const [name, pts] of Object.entries(m.poly)) {
    const P = pts.map(([a, b]) => new THREE.Vector3(...fold[name](a, b)));
    const tri = THREE.ShapeUtils.triangulateShape(pts.map(([a, b]) => new THREE.Vector2(a, b)), []).map(([i, j, k]) => {
      const s = (pts[j][0] - pts[i][0]) * (pts[k][1] - pts[i][1]) - (pts[k][0] - pts[i][0]) * (pts[j][1] - pts[i][1]);
      return s < 0 ? [i, j, k] : [i, k, j]; // searah jarum jam di lembar = menghadap ke sisi cetak luar
    });
    const [i0, j0, k0] = tri[0];
    const normal = P[j0].clone().sub(P[i0]).cross(P[k0].clone().sub(P[i0])).normalize();
    const uv = pts.flatMap(([a, b]) => [(a + 10) / tw, 1 - (b + 10) / th]);
    const face = (shift, flip) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(P.flatMap((p) => p.clone().addScaledVector(normal, -shift).toArray()), 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(tri.flatMap(([i, j, k]) => (flip ? [i, k, j] : [i, j, k])));
      g.computeVertexNormals();
      return g;
    };
    const rim = [];
    P.forEach((p, i) => {
      const q = P[(i + 1) % P.length], a = p.clone().addScaledVector(normal, -THICK), b = q.clone().addScaledVector(normal, -THICK);
      for (const w of [p, q, b, p, b, a]) rim.push(w.x, w.y, w.z);
    });
    const rimGeo = new THREE.BufferGeometry();
    rimGeo.setAttribute('position', new THREE.Float32BufferAttribute(rim, 3));
    rimGeo.computeVertexNormals();
    for (const [g, mat] of [[face(0, false), outside], [face(THICK, true), inside], [rimGeo, edge]]) {
      const mesh = new THREE.Mesh(g, mat);
      mesh.castShadow = mesh.receiveShadow = true;
      (LID_PARTS.has(name) ? lid : group).add(mesh);
    }
  }
  group.position.set(-L / 2, 0, 0);
  return { group, lid };
}
