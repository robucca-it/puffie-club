// Panggung 3D: box, loyang, dan donat yang bisa diketuk atau diseret.
// Satuan milimeter. Di dalam `world`: x ke kanan, y ke belakang, z ke atas.
import { BOX, buildBox } from './box.js';
import { loadDonutKit } from './donut.js';
import { retry } from './retry.js';

const DEG = Math.PI / 180;
const INK = { krem: { out: '#F5E9D4', in: '#5B0F1A', shadow: '#1E0308', shade: 0.62 }, maroon: { out: '#5B0F1A', in: '#F5E9D4', shadow: '#5A3320', shade: 0.42 } };
const LID_OPEN = 104 * DEG;
const VIEW = { open: { yaw: 0, pitch: 47 * DEG }, closed: { yaw: -26 * DEG, pitch: 36 * DEG } };
const SCALE = 0.97; // supaya donat tidak menembus dinding box
const STEP = 95;
const REST = 16.9 * SCALE;
const SLOT_Z = REST + 1;
const TRAY = { gap: 40, rim: 13, corner: 20, floor: 2, step: 101, row: 98, cols: 4 };
const TRAY_Z = TRAY.floor + 0.6 + REST;
const DRAG_Z = 90;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const ease = {
  io: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  out: (t) => 1 - Math.pow(1 - t, 3),
  back: (t) => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2),
  line: (t) => t,
};

// Bayangan bawaan three.js cuma 5 sampel, jadi tepinya kasar kalau dilebarkan. Diganti 24 sampel.
function softenShadows(THREE) {
  const src = THREE.ShaderChunk.shadowmap_pars_fragment;
  const old = /shadow = \(\s*texture\( shadowMap, vec3\( shadowCoord\.xy \+ vogelDiskSample\( 0, 5[\s\S]*?\) \* 0\.2;/;
  if (!old.test(src)) return;
  THREE.ShaderChunk.shadowmap_pars_fragment = src.replace(old, `shadow = 0.0;
    for ( int i = 0; i < 24; i ++ ) shadow += texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( i, 24, phi ) * radius, shadowCoord.z ) );
    shadow /= 24.0;`);
}

function studio(THREE, renderer) {
  const room = new THREE.Scene(), box = new THREE.BoxGeometry(1, 1, 1);
  const add = (color, power, pos, scale, side = THREE.DoubleSide) => {
    const m = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side }));
    m.position.set(...pos);
    m.scale.set(...scale);
    room.add(m);
  };
  add('#d8c6b2', 0.55, [0, 4, 0], [20, 12, 20], THREE.BackSide);
  add('#fff6ea', 9, [-3.5, 7, -4.5], [5.5, 0.1, 3.5]);
  add('#fff1df', 2.6, [2, 8, 4], [7, 0.1, 5]);
  add('#ffe3c4', 3, [8.5, 3, 1], [0.1, 4, 6]);
  const pmrem = new THREE.PMREMGenerator(renderer), env = pmrem.fromScene(room, 0.02).texture;
  pmrem.dispose();
  return env;
}

// Teduh lembut di titik sentuh benda dengan alasnya.
function contactShade(THREE, w, d, r, spread, strength, color) {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { halfSize: { value: new THREE.Vector2(w / 2, d / 2) }, r: { value: r }, spread: { value: spread }, strength: { value: strength }, color: { value: new THREE.Color(color) } },
    vertexShader: 'varying vec2 p; void main() { p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 p; uniform vec2 halfSize; uniform float r, spread, strength; uniform vec3 color;
      void main() {
        vec2 q = abs(p) - halfSize + r;
        float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
        float k = 1.0 - smoothstep(-spread * 0.35, spread, d);
        gl_FragColor = vec4(color, strength * k * k);
        #include <colorspace_fragment>
      }`,
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(w + spread * 2, d + spread * 2), mat);
}

function roundedRect(THREE, w, d, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -d / 2, q = Math.PI / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -q, 0, false);
  s.lineTo(x + w, y + d - r); s.absarc(x + w - r, y + d - r, r, 0, q, false);
  s.lineTo(x + r, y + d); s.absarc(x + r, y + d - r, r, q, 2 * q, false);
  s.lineTo(x, y + r); s.absarc(x + r, y + r, r, 2 * q, 3 * q, false);
  return s;
}

export async function createScene(THREE, { canvas, flavors, onChange, onNotice }) {
  softenShadows(THREE);
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.NeutralToneMapping;
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const kit = await loadDonutKit(THREE, flavors, maxAniso);

  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(24, 1, 100, 12000), world = new THREE.Group();
  scene.environment = studio(THREE, renderer);
  scene.environmentIntensity = 0.78;
  world.rotation.x = -Math.PI / 2;
  scene.add(world);
  world.updateMatrixWorld(true);
  const worldInv = world.matrixWorld.clone().invert();

  const key = new THREE.DirectionalLight('#fff8f0', 1.75), phone = Math.min(window.innerWidth, window.innerHeight) < 700;
  key.position.set(-430, -300, 1000);
  key.target.position.set(0, 60, 0);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(phone ? 1536 : 2048);
  Object.assign(key.shadow.camera, { left: -460, right: 460, top: 460, bottom: -460, near: 300, far: 2000 });
  key.shadow.bias = -0.0012;
  key.shadow.normalBias = 2.2;
  key.shadow.radius = phone ? 16 : 21;
  const fill = new THREE.DirectionalLight('#fff6ee', 0.95);
  fill.position.set(160, -900, 420);
  world.add(key, key.target, fill);

  const floorMat = new THREE.ShadowMaterial({ opacity: 0.5 }), floor = new THREE.Mesh(new THREE.PlaneGeometry(5000, 5000), floorMat);
  floor.position.z = -0.6;
  floor.receiveShadow = true;
  world.add(floor);

  // ---------- Keadaan ----------
  let size = 0, theme = '', closed = false, lidAngle = LID_OPEN, trayShift = 0, instant = false;
  let box = null, marks = [], slots = [], drag = null, touchId = null, artReq = 0, raf = 0, frames = 0, last = 0;
  const tweens = new Set(), owners = { lid: { tw: new Set() }, cam: { tw: new Set() }, box: { tw: new Set() }, tray: { tw: new Set() } };
  const cam = { target: new THREE.Vector3(), dist: 1800, ...VIEW.open };

  const outside = new THREE.MeshStandardMaterial({ roughness: 0.82 }), inside = new THREE.MeshStandardMaterial({ roughness: 0.82 });
  const edge = new THREE.MeshStandardMaterial({ color: '#EFE4D2', roughness: 0.9, side: THREE.DoubleSide });

  // ---------- Loyang ----------
  const cols = Math.min(TRAY.cols, flavors.length), rows = Math.ceil(flavors.length / cols);
  const trayW = TRAY.step * cols + 14, trayD = TRAY.row * rows + 18, trayY = -(TRAY.gap + trayD / 2), tray = new THREE.Group(), trayShade = contactShade(THREE, trayW + 14, trayD + 14, 26, 46, 0.5, '#1E0308');
  {
    const metal = new THREE.MeshStandardMaterial({ color: '#CFC9C1', metalness: 1, roughness: 0.34 });
    const paper = new THREE.MeshStandardMaterial({ color: '#F4EADA', roughness: 0.95 });
    const flat = { bevelEnabled: false, curveSegments: 12 };
    const ring = (wOut, dOut, rOut, wIn, dIn, rIn, depth, z, bevel) => {
      const s = roundedRect(THREE, wOut, dOut, rOut);
      s.holes.push(roundedRect(THREE, wIn, dIn, rIn));
      const g = new THREE.Mesh(new THREE.ExtrudeGeometry(s, bevel ? { depth, curveSegments: 12, bevelEnabled: true, bevelSize: 1, bevelThickness: 1, bevelSegments: 3 } : { ...flat, depth }), metal);
      g.position.z = z;
      return g;
    };
    const bottom = new THREE.Mesh(new THREE.ExtrudeGeometry(roundedRect(THREE, trayW, trayD, TRAY.corner), { ...flat, depth: TRAY.floor }), metal);
    const sheet = new THREE.Mesh(new THREE.ShapeGeometry(roundedRect(THREE, trayW - 9, trayD - 9, TRAY.corner - 7), 12), paper);
    sheet.position.z = TRAY.floor + 0.5;
    for (const m of [bottom, sheet, ring(trayW + 3, trayD + 3, TRAY.corner + 1.5, trayW, trayD, TRAY.corner, TRAY.rim, 0), ring(trayW + 13, trayD + 13, TRAY.corner + 6.5, trayW + 2, trayD + 2, TRAY.corner + 1, 1.2, TRAY.rim - 1, true)]) {
      m.castShadow = m !== sheet;
      m.receiveShadow = true;
      tray.add(m);
    }
    trayShade.position.z = 0.1;
    tray.add(trayShade);
    tray.position.y = trayY;
    world.add(tray);
  }
  const trayPos = (fi) => {
    const row = Math.floor(fi / cols), inRow = Math.min(cols, flavors.length - row * cols);
    return new THREE.Vector3((fi % cols - (inRow - 1) / 2) * TRAY.step, trayY + ((rows - 1) / 2 - row) * TRAY.row + trayShift, TRAY_Z);
  };
  const slotPos = (i) => new THREE.Vector3(-BOX[size].L / 2 + STEP / 2 + STEP * (i % 3), BOX[size].W - STEP / 2 - STEP * Math.floor(i / 3), SLOT_Z);

  // ---------- Animasi, digambar hanya saat ada yang berubah ----------
  function tween(owner, { dur, delay = 0, fn = ease.out, update, done }) {
    const off = instant || reduce.matches;
    const tw = { t0: performance.now() + (off ? 0 : delay), dur: off ? 0 : dur, fn, update, done, owner };
    tweens.add(tw);
    owner.tw.add(tw);
    redraw();
  }
  function stop(owner) {
    for (const tw of owner.tw) tweens.delete(tw);
    owner.tw.clear();
  }
  function redraw(n = 2) {
    frames = Math.max(frames, n);
    if (!raf) raf = requestAnimationFrame(tick);
  }
  function tick() {
    raf = 0;
    const now = performance.now(), dt = last ? Math.min(50, now - last) : 16;
    last = now;
    for (const tw of [...tweens]) {
      if (now < tw.t0 || !tweens.has(tw)) continue;
      const k = tw.dur ? Math.min(1, (now - tw.t0) / tw.dur) : 1;
      tw.update(tw.fn(k));
      if (k >= 1) { tweens.delete(tw); tw.owner.tw.delete(tw); tw.done?.(); }
    }
    if (drag?.moved) {
      const p = drag.d.g.position, r = drag.d.g.rotation, a = 1 - Math.exp(-dt / 65), px = p.x, py = p.y;
      p.x += (drag.target.x - p.x) * a;
      p.y += (drag.target.y - p.y) * a;
      p.z += (DRAG_Z - p.z) * a;
      r.y += (clamp(((p.x - px) / dt) * 0.3, -0.3, 0.3) - r.y) * 0.25;
      r.x += (clamp((-(p.y - py) / dt) * 0.3, -0.3, 0.3) - r.x) * 0.25;
    }
    for (const d of [...slots, ...trayDonuts, drag?.d]) if (d) groundShade(d);
    renderer.render(scene, camera);
    frames--;
    if (tweens.size || drag?.moved || frames > 0) raf = requestAnimationFrame(tick);
    else last = 0;
  }

  // ---------- Donat ----------
  const shadeGeo = contactShade(THREE, 62, 62, 31, 24, 1, '#1E0308');
  function makeDonut(fi) {
    const g = new THREE.Group(), body = new THREE.Group(), f = kit[fi];
    for (const m of [new THREE.Mesh(f.body, f.bodyMat), new THREE.Mesh(f.tops, f.topsMat)]) {
      m.castShadow = m.receiveShadow = true;
      body.add(m);
    }
    body.rotation.z = Math.random() * Math.PI * 2;
    body.scale.setScalar(SCALE);
    g.add(body);
    const shade = new THREE.Mesh(shadeGeo.geometry, shadeGeo.material.clone());
    world.add(g, shade);
    return { g, shade, fi, busy: false, tw: new Set() };
  }
  // Teduh di bawah donat memudar waktu donatnya terangkat.
  function groundShade(d) {
    const p = d.g.position, inTray = p.y < -20, base = inTray ? TRAY.floor + 0.8 : 1.3, lift = clamp((p.z - base - REST) / 60, 0, 1);
    d.shade.position.set(p.x, p.y, base);
    d.shade.visible = d.g.visible && lift < 1;
    d.shade.material.uniforms.strength.value = 0.62 * (1 - lift) * (1 - lift) * Math.min(1, d.g.scale.x);
  }
  function drop(d) {
    world.remove(d.g, d.shade);
    d.shade.material.dispose();
  }
  function squash(d) {
    tween(d, { dur: 240, fn: ease.line, update: (k) => {
      const s = Math.sin(Math.PI * k);
      d.g.scale.set(1 + 0.05 * s, 1 + 0.05 * s, 1 - 0.1 * s);
    } });
  }
  function spawnTray(fi, delay = 0) {
    const d = makeDonut(fi);
    d.g.position.copy(trayPos(fi));
    d.g.scale.setScalar(0.001);
    d.busy = true;
    tween(d, { dur: 420, delay, fn: ease.back, update: (k) => d.g.scale.setScalar(Math.max(0.001, k)), done: () => { d.g.scale.setScalar(1); d.busy = false; } });
    return d;
  }
  function takeFromTray(fi) {
    const d = trayDonuts[fi];
    stop(d);
    d.g.scale.setScalar(1);
    d.g.position.copy(trayPos(fi));
    d.busy = false;
    trayDonuts[fi] = spawnTray(fi, 170);
    return d;
  }
  function extraFromTray(fi) {
    const d = makeDonut(fi);
    d.g.position.copy(trayPos(fi));
    d.g.visible = false;
    return d;
  }
  function hop(d, to, delay = 0) {
    stop(d);
    d.busy = true;
    d.g.scale.setScalar(1);
    const from = d.g.position.clone(), dist = from.distanceTo(to), height = clamp(dist * 0.45, 70, 130), r0 = d.g.rotation.z;
    tween(d, { dur: 440 + dist * 0.35, delay, fn: ease.io, update: (k) => {
      d.g.visible = true;
      d.g.position.lerpVectors(from, to, k);
      d.g.position.z += Math.sin(Math.PI * k) * height;
      d.g.rotation.z = r0 + k * Math.PI * 0.5;
      d.g.rotation.x = Math.sin(Math.PI * k) * 0.22;
    }, done: () => { d.g.position.copy(to); d.g.rotation.x = 0; d.busy = false; squash(d); } });
  }
  function settle(d, to) {
    stop(d);
    d.busy = true;
    d.g.visible = true;
    d.g.scale.setScalar(1);
    const from = d.g.position.clone(), rx = d.g.rotation.x, ry = d.g.rotation.y;
    tween(d, { dur: 260, update: (k) => {
      d.g.position.lerpVectors(from, to, k);
      d.g.rotation.x = rx * (1 - k);
      d.g.rotation.y = ry * (1 - k);
    }, done: () => { d.busy = false; squash(d); } });
  }
  function flyBack(d, delay = 0) {
    stop(d);
    d.busy = true;
    d.g.visible = true;
    d.g.scale.setScalar(1);
    const from = d.g.position.clone(), to = trayPos(d.fi);
    to.z += 26;
    tween(d, { dur: 430, delay, fn: ease.io, update: (k) => {
      d.g.position.lerpVectors(from, to, k);
      d.g.position.z += Math.sin(Math.PI * k) * 70;
      d.g.scale.setScalar(Math.max(0.001, k < 0.55 ? 1 : 1 - (k - 0.55) / 0.45));
      groundShade(d);
    }, done: () => drop(d) });
  }
  function wiggle(d) {
    if (!d || d.busy) return;
    const x0 = trayPos(d.fi).x;
    tween(d, { dur: 380, fn: ease.line, update: (k) => { d.g.position.x = x0 + Math.sin(k * Math.PI * 4) * 6 * (1 - k); } });
  }
  let trayDonuts = [];
  trayDonuts = flavors.map((_, i) => spawnTray(i, 200 + i * 110));

  // ---------- Box ----------
  const loader = new THREE.TextureLoader(), cache = new Map();
  function texture(file, srgb) {
    if (!cache.has(file)) {
      cache.set(file, retry(() => loader.loadAsync(new URL(`img/${file}`, document.baseURI).href)).then((t) => {
        if (srgb) t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = maxAniso;
        return t;
      }));
    }
    return cache.get(file);
  }
  function rebuild() {
    if (box) {
      world.remove(box.group);
      box.group.traverse((o) => o.geometry?.dispose());
      for (const m of marks) m.material.dispose();
    }
    const b = BOX[size];
    box = buildBox(THREE, size, { outside, inside, edge });
    const shade = contactShade(THREE, b.L, b.W, 4, 52, 0.55, INK[theme].shadow);
    shade.position.set(b.L / 2, b.W / 2, -0.3);
    box.group.add(shade);
    const ring = new THREE.RingGeometry(38.6, 40, 72);
    marks = Array.from({ length: size }, (_, i) => {
      const m = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ color: INK[theme].out, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
      m.position.set(STEP / 2 + STEP * (i % 3), b.W - STEP / 2 - STEP * Math.floor(i / 3), 1.15);
      box.group.add(m);
      return m;
    });
    mark(-1);
    box.lid.rotation.x = -lidAngle;
    world.add(box.group);
  }
  function paint() {
    const ink = INK[theme], req = ++artReq;
    floorMat.color.set(ink.shadow);
    floorMat.opacity = ink.shade;
    trayShade.material.uniforms.color.value.set(ink.shadow);
    Promise.all([texture(`box-${size}-${theme}-luar.png`, true), texture(`box-${size}-${theme}-dalam.png`, true), texture(`ao-${size}.png`)]).then(([a, b, ao]) => {
      if (req !== artReq) return;
      outside.map = a;
      inside.map = b;
      inside.aoMap = ao;
      inside.aoMapIntensity = theme === 'krem' ? 1 : 0.85;
      outside.needsUpdate = inside.needsUpdate = true;
      box.group.visible = true;
      redraw();
    }).catch((err) => console.warn('Gambar box gagal dimuat.', err));
  }
  function setClosed(next, animate) {
    if (next === closed) return;
    closed = next;
    stop(owners.lid);
    stop(owners.tray);
    stop(owners.box);
    box.group.position.z = 0;
    if (!closed) for (const d of slots) if (d) d.g.visible = true;
    const a0 = lidAngle, a1 = closed ? 0 : LID_OPEN, s0 = trayShift, s1 = closed ? -620 : 0, keep = instant;
    instant = instant || !animate;
    tray.visible = true;
    for (const d of trayDonuts) d.g.visible = true;
    tween(owners.tray, { dur: 620, delay: closed ? 0 : 260, fn: ease.io, update: (k) => {
      trayShift = s0 + (s1 - s0) * k;
      tray.position.y = trayY + trayShift;
      trayDonuts.forEach((d, i) => { d.g.position.y = trayPos(i).y; });
    }, done: () => { tray.visible = !closed; for (const d of trayDonuts) d.g.visible = !closed; } });
    tween(owners.lid, { dur: 900, delay: closed ? 180 : 0, fn: ease.io, update: (k) => { lidAngle = a0 + (a1 - a0) * k; box.lid.rotation.x = -lidAngle; }, done: () => {
      if (!closed) return;
      for (const d of slots) if (d) d.g.visible = false;
      tween(owners.box, { dur: 420, fn: ease.line, update: (k) => { box.group.position.z = Math.sin(Math.PI * k) * 14; } });
    } });
    fit(true);
    instant = keep;
  }

  // ---------- Kamera: selalu memuat semua benda di dalam kanvas ----------
  const toScene = (x, y, z) => new THREE.Vector3(x, z, -y);
  function keyPoints() {
    const b = BOX[size], hx = b.L / 2, pts = [];
    for (const s of [-1, 1]) {
      pts.push(toScene(s * hx, 0, 0), toScene(s * hx, b.W, 0), toScene(s * hx, b.W, b.H + 8), toScene(s * hx, 0, closed ? b.H + 8 : 30));
      if (closed) continue;
      const c = Math.cos(LID_OPEN), n = Math.sin(LID_OPEN), ly = -(b.W + 0.7), w = trayW / 2 + 8;
      pts.push(toScene(s * w, trayY - trayD / 2 - 8, 0), toScene(s * hx, b.W + ly * c, b.H - ly * n), toScene(s * hx, b.W + ly * c - 56 * n, b.H - ly * n - 56 * c));
    }
    return pts;
  }
  const dir = new THREE.Vector3();
  function place(t, dist, yaw, pitch) {
    dir.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    camera.position.copy(t).addScaledVector(dir, dist);
    camera.lookAt(t);
    camera.updateMatrixWorld(true);
  }
  function fit(animate) {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h || !size) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const pts = keyPoints(), v = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3(), t = new THREE.Vector3();
    const view = closed ? VIEW.closed : VIEW.open, pad = closed ? 0.16 : 0.05, px = Math.max((w > 560 ? 84 : 14) / w, pad) * 2, py = Math.max(12 / h, pad) * 2, half = Math.tan((camera.fov * DEG) / 2);
    for (const p of pts) t.add(p);
    t.multiplyScalar(1 / pts.length);
    let dist = 2200;
    for (let i = 0; i < 12; i++) {
      place(t, dist, view.yaw, view.pitch);
      let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
      for (const p of pts) { v.copy(p).project(camera); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
      right.setFromMatrixColumn(camera.matrixWorld, 0);
      up.setFromMatrixColumn(camera.matrixWorld, 1);
      t.addScaledVector(right, ((x0 + x1) / 2) * half * dist * camera.aspect).addScaledVector(up, ((y0 + y1) / 2) * half * dist);
      dist *= Math.max((x1 - x0) / (2 - px), (y1 - y0) / (2 - py));
    }
    stop(owners.cam);
    const a = { t: cam.target.clone(), dist: cam.dist, yaw: cam.yaw, pitch: cam.pitch }, keep = instant;
    instant = instant || !animate;
    tween(owners.cam, { dur: 900, fn: ease.io, update: (k) => {
      cam.target.lerpVectors(a.t, t, k);
      cam.dist = a.dist + (dist - a.dist) * k;
      cam.yaw = a.yaw + (view.yaw - a.yaw) * k;
      cam.pitch = a.pitch + (view.pitch - a.pitch) * k;
      place(cam.target, cam.dist, cam.yaw, cam.pitch);
    } });
    instant = keep;
  }

  // ---------- Ketuk dan seret ----------
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), ball = new THREE.Sphere(), hit3 = new THREE.Vector3(), plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -DRAG_Z);
  function rayAt(cx, cy) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -(((cy - r.top) / r.height) * 2 - 1));
    ray.setFromCamera(ndc, camera);
    return ray.ray.clone().applyMatrix4(worldInv);
  }
  function pick(line) {
    if (closed) return null;
    let best = null, near = Infinity;
    const test = (d, where, index) => {
      if (!d || d.busy) return;
      ball.set(d.g.position, 42);
      const p = line.intersectSphere(ball, hit3), t = p ? p.distanceTo(line.origin) : Infinity;
      if (t < near) { near = t; best = { d, where, index }; }
    };
    trayDonuts.forEach((d, i) => test(d, 'tray', i));
    slots.forEach((d, i) => test(d, 'slot', i));
    return best;
  }
  const overBox = (p) => Math.abs(p.x) < BOX[size].L / 2 + 40 && p.y > -40 && p.y < BOX[size].W + 40;
  function nearestFree(p) {
    let best = -1, near = Infinity;
    for (let i = 0; i < size; i++) {
      if (slots[i]) continue;
      const s = slotPos(i), d = Math.hypot(s.x - p.x, s.y - p.y);
      if (d < near) { near = d; best = i; }
    }
    return best;
  }
  function mark(i) {
    marks.forEach((m, k) => { m.visible = !slots[k]; m.material.opacity = k === i ? 1 : 0.38; });
  }
  function emit() {
    mark(-1);
    onChange(slots.map((d) => (d ? flavors[d.fi].id : null)));
  }
  function addFromTray(fi) {
    const i = slots.indexOf(null);
    if (i < 0) { onNotice('full'); wiggle(trayDonuts[fi]); return; }
    slots[i] = takeFromTray(fi);
    hop(slots[i], slotPos(i));
    emit();
  }
  function removeAt(i) {
    const d = slots[i];
    slots[i] = null;
    flyBack(d);
    emit();
  }
  function startDrag(hit, x, y, touch) {
    drag = { ...hit, x0: x, y0: y, moved: false, touch, target: hit.d.g.position.clone() };
    canvas.style.cursor = 'grabbing';
  }
  function moveDrag(x, y) {
    if (!drag) return;
    if (!drag.moved) {
      // Jari lebih goyang daripada mouse, jadi batas antara ketuk dan seret dibuat lebih longgar.
      if (Math.hypot(x - drag.x0, y - drag.y0) < (drag.touch ? 12 : 6)) return;
      drag.moved = true;
      const { d, where, index } = drag;
      stop(d);
      d.g.scale.setScalar(1);
      d.busy = true;
      if (where === 'tray') trayDonuts[index] = spawnTray(index, 150); else slots[index] = null;
    }
    if (rayAt(x, y).intersectPlane(plane, hit3)) {
      drag.target.set(clamp(hit3.x, -340, 340), clamp(hit3.y + (drag.touch ? 30 : 0), trayY - trayD / 2 - 30, BOX[size].W + 150), DRAG_Z);
    }
    mark(overBox(drag.target) ? nearestFree(drag.target) : -1);
    redraw();
  }
  function endDrag(cancel) {
    const g = drag;
    if (!g) return;
    drag = null;
    touchId = null;
    canvas.style.cursor = '';
    mark(-1);
    const { d, where, index } = g;
    if (!g.moved) {
      if (!cancel) { if (where === 'tray') addFromTray(index); else removeAt(index); }
      return;
    }
    const inBox = !cancel && overBox(g.target), i = inBox ? nearestFree(g.target) : -1;
    if (i >= 0) {
      slots[i] = d;
      settle(d, slotPos(i));
      emit();
    } else if (cancel && where === 'slot') {
      slots[index] = d;
      settle(d, slotPos(index));
    } else {
      if (inBox) onNotice('full');
      flyBack(d);
      if (where === 'slot') emit();
    }
    redraw();
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch' || e.button !== 0 || drag) return;
    const hit = pick(rayAt(e.clientX, e.clientY));
    if (!hit) return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    startDrag(hit, e.clientX, e.clientY, false);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    if (drag) moveDrag(e.clientX, e.clientY);
    else {
      const hit = pick(rayAt(e.clientX, e.clientY));
      canvas.style.cursor = hit ? 'grab' : '';
      canvas.title = hit ? flavors[hit.d.fi].name : '';
    }
  });
  canvas.addEventListener('pointerup', (e) => { if (e.pointerType !== 'touch') endDrag(false); });
  canvas.addEventListener('pointercancel', (e) => { if (e.pointerType !== 'touch') endDrag(true); });
  // Sentuhan ditangani sendiri supaya halaman tetap bisa digulir kalau jari tidak mengenai donat.
  const touchOf = (e) => [...e.changedTouches].find((t) => t.identifier === touchId);
  canvas.addEventListener('touchstart', (e) => {
    if (drag || e.touches.length !== 1) return;
    const t = e.changedTouches[0], hit = pick(rayAt(t.clientX, t.clientY));
    if (!hit) return;
    e.preventDefault();
    touchId = t.identifier;
    startDrag(hit, t.clientX, t.clientY, true);
  }, { passive: false });
  canvas.addEventListener('touchmove', (e) => {
    const t = drag?.touch && touchOf(e);
    if (!t) return;
    e.preventDefault();
    moveDrag(t.clientX, t.clientY);
  }, { passive: false });
  canvas.addEventListener('touchend', (e) => {
    if (!(drag?.touch && touchOf(e))) return;
    e.preventDefault();
    endDrag(false);
  }, { passive: false });
  canvas.addEventListener('touchcancel', () => { if (drag?.touch) endDrag(true); });

  new ResizeObserver(() => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(Math.max(window.devicePixelRatio || 1, 1.5), 2)); // minimal 1,5 supaya tepi kertas tidak putus-putus
    renderer.setSize(w, h, false);
    fit(false);
    redraw();
  }).observe(canvas);
  canvas.addEventListener('webglcontextrestored', () => redraw(3));

  // Samakan tampilan dengan data pesanan.
  function set(next, { animate = true } = {}) {
    if (drag) endDrag(true);
    instant = !animate;
    const resized = next.size !== size, recolored = next.box !== theme;
    theme = next.box;
    if (resized) {
      const old = slots;
      size = next.size;
      slots = Array(size).fill(null);
      rebuild();
      old.forEach((d, i) => {
        if (!d) return;
        if (i < size) { slots[i] = d; settle(d, slotPos(i)); } else flyBack(d);
      });
      fit(animate);
    } else if (recolored) {
      rebuild();
    }
    if (resized || recolored) { box.group.visible = Boolean(outside.map); paint(); }
    let n = 0;
    for (let i = 0; i < size; i++) {
      const want = next.slots[i] ?? null, have = slots[i];
      if ((have ? flavors[have.fi].id : null) === want) continue;
      if (have) { slots[i] = null; flyBack(have, n * 40); }
      const fi = flavors.findIndex((f) => f.id === want);
      if (fi >= 0) { slots[i] = n ? extraFromTray(fi) : takeFromTray(fi); hop(slots[i], slotPos(i), n * 80); n++; }
    }
    setClosed(next.step !== 'isi', animate);
    mark(-1);
    instant = false;
    redraw();
  }

  return {
    kind: '3d',
    set,
    full: (fi) => wiggle(trayDonuts[fi]),
    debug: {
      at: (kind, i) => {
        const p = kind === 'tray' ? trayPos(i) : slotPos(i), r = canvas.getBoundingClientRect();
        const s = toScene(p.x, p.y, kind === 'high' ? DRAG_Z : p.z).project(camera);
        return { x: r.left + ((s.x + 1) / 2) * r.width, y: r.top + ((1 - s.y) / 2) * r.height };
      },
      slots: () => slots.map((d) => (d ? flavors[d.fi].id : null)).join(','),
      idle: () => !tweens.size && !drag,
      lid: () => Math.round(lidAngle / DEG),
      info: () => ({ tris: renderer.info.render.triangles, calls: renderer.info.render.calls }),
    },
  };
}
