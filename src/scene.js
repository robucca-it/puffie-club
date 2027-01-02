// Panggung 3D: loyang bulat yang bisa diputar di kiri, box di kanan, dan donat yang bisa diketuk atau diseret.
// Satuan milimeter. Di dalam `world`: x ke kanan, y ke belakang, z ke atas.
import { BOX, buildBox } from './box.js';
import { loadDonutKit } from './donut.js';
import { retry } from './retry.js';

const DEG = Math.PI / 180;
const INK = { krem: { out: '#F5E9D4', in: '#5B0F1A', shadow: '#1E0308', shade: 0.62 }, maroon: { out: '#5B0F1A', in: '#F5E9D4', shadow: '#5A3320', shade: 0.42 } };
const LID_OPEN = 92 * DEG;
const VIEW = { wide: { yaw: 0, pitch: 52 * DEG }, slim: { yaw: 0, pitch: 56 * DEG }, closed: { yaw: -26 * DEG, pitch: 36 * DEG } };
const SCALE = 0.97; // supaya donat tidak menembus dinding box
const STEP = 95;
const REST = 16.9 * SCALE;
const SLOT_Z = REST + 1;
// Loyang bulat, pusatnya di tepi kiri layar. `ring` jarak donat dari pusat, `outer` jari-jari loyang,
// `big` pembesaran donat selama di loyang. Donatnya mengecil ke ukuran box waktu dipindah.
const TRAY = { rim: 13, floor: 2, wide: { ring: 258, outer: 350, big: 1.5 }, slim: { ring: 250, outer: 372, big: 1.4 } };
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

function disc(THREE, r) {
  const s = new THREE.Shape();
  s.absarc(0, 0, r, 0, Math.PI * 2, false);
  return s;
}

export async function createScene(THREE, { canvas, area, flavors, labels, onChange, onNotice }) {
  softenShadows(THREE);
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.NeutralToneMapping;
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const kit = await loadDonutKit(THREE, flavors, maxAniso);

  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(9, 1, 500, 14000), world = new THREE.Group();
  scene.environment = studio(THREE, renderer);
  scene.environmentIntensity = 0.78;
  world.rotation.x = -Math.PI / 2;
  scene.add(world);
  world.updateMatrixWorld(true);
  const worldInv = world.matrixWorld.clone().invert();

  const key = new THREE.DirectionalLight('#fff8f0', 1.75), phone = Math.min(window.innerWidth, window.innerHeight) < 700;
  key.castShadow = true;
  key.shadow.mapSize.setScalar(phone ? 1536 : 2048);
  key.shadow.bias = -0.0012;
  key.shadow.normalBias = 2.2;
  const fill = new THREE.DirectionalLight('#fff6ee', 0.95);
  fill.position.set(160, -900, 420);
  world.add(key, key.target, fill);
  // Lampu utama mengikuti jarak loyang ke box supaya bayangannya tetap tajam dan tidak terpotong.
  function aimLight(span, depth) {
    const half = Math.hypot(span / 2 + 80, Math.max(300, depth)) + 140;
    key.target.position.set(-span / 2, 60, 0);
    key.position.set(-430 - span / 2, -300, 1000);
    Object.assign(key.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 200, far: 2200 });
    key.shadow.camera.updateProjectionMatrix();
    key.shadow.radius = ((phone ? 16 : 21) * 460) / half;
  }

  const floorMat = new THREE.ShadowMaterial({ opacity: 0.5 }), floor = new THREE.Mesh(new THREE.PlaneGeometry(5000, 5000), floorMat);
  floor.position.z = -0.6;
  floor.receiveShadow = true;
  world.add(floor);

  // ---------- Keadaan ----------
  let size = 0, theme = '', closed = false, lidAngle = LID_OPEN, trayShift = 0, spin = -Math.PI, scale = 1, instant = false;
  let box = null, marks = [], slots = [], drag = null, touchId = null, artReq = 0, raf = 0, frames = 0, last = 0;
  const tweens = new Set(), owners = { lid: { tw: new Set() }, cam: { tw: new Set() }, box: { tw: new Set() }, tray: { tw: new Set() }, spin: { tw: new Set() } };
  const cam = { target: new THREE.Vector3(), dist: 5000, cx: 0, cy: 0, ...VIEW.wide }, hub = new THREE.Vector3(-400, 120, 0);

  const outside = new THREE.MeshStandardMaterial({ roughness: 0.82 }), inside = new THREE.MeshStandardMaterial({ roughness: 0.82 });
  const edge = new THREE.MeshStandardMaterial({ color: '#EFE4D2', roughness: 0.9, side: THREE.DoubleSide });

  // ---------- Loyang ----------
  const turn = (Math.PI * 2) / flavors.length, tray = new THREE.Group(), metal = new THREE.MeshStandardMaterial({ color: '#CFC9C1', metalness: 1, roughness: 0.34 });
  const paper = new THREE.MeshStandardMaterial({ color: '#F4EADA', roughness: 0.95 });
  // Ukuran loyang di layar lepas dari skala box: `now` = ukuran `ring` dikali pembesarannya.
  let ring = null, trayShade = null, zoom = 1;
  const now = { ring: 0, outer: 0, big: 1 };
  function setZoom(z) {
    zoom = z;
    for (const k of Object.keys(now)) now[k] = ring[k] * z;
    tray.scale.setScalar(z);
  }
  world.add(tray);
  function buildTray(next) {
    if (next === ring) return;
    ring = next;
    for (const m of [...tray.children]) { m.geometry.dispose(); tray.remove(m); }
    const r = ring.outer - 7, hoop = (out, hole, depth, z, bevel) => {
      const shape = disc(THREE, out);
      shape.holes.push(disc(THREE, hole));
      const m = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth, curveSegments: 72, bevelEnabled: bevel, bevelSize: 1, bevelThickness: 1, bevelSegments: 3 }), metal);
      m.position.z = z;
      return m;
    };
    const bottom = new THREE.Mesh(new THREE.ExtrudeGeometry(disc(THREE, r), { depth: TRAY.floor, curveSegments: 72, bevelEnabled: false }), metal);
    const sheet = new THREE.Mesh(new THREE.ShapeGeometry(disc(THREE, r - 4.5), 72), paper);
    sheet.position.z = TRAY.floor + 0.5;
    for (const m of [bottom, sheet, hoop(r + 1.5, r, TRAY.rim, 0, false), hoop(r + 6.5, r + 1, 1.2, TRAY.rim - 1, true)]) {
      m.castShadow = m !== sheet;
      m.receiveShadow = true;
      tray.add(m);
    }
    trayShade = contactShade(THREE, ring.outer * 2, ring.outer * 2, ring.outer, 46, 0.5, INK[theme || 'krem'].shadow);
    trayShade.position.z = 0.1;
    tray.add(trayShade);
  }
  buildTray(TRAY.wide);
  setZoom(1);
  // Dengan spin 0, empat rasa pertama tampak utuh dari atas ke bawah.
  const angleOf = (fi) => turn * 1.5 - fi * turn + spin;
  const trayPos = (fi) => new THREE.Vector3(hub.x + trayShift + Math.cos(angleOf(fi)) * now.ring, hub.y + Math.sin(angleOf(fi)) * now.ring, (TRAY.floor + 0.6) * zoom + REST * now.big);
  const onTray = (p) => Math.hypot(p.x - hub.x - trayShift, p.y - hub.y) < now.outer;
  const spot = new THREE.Vector3();
  function placeTray() {
    tray.position.set(hub.x + trayShift, hub.y, 0);
    tray.rotation.z = spin;
    trayDonuts.forEach((d, i) => {
      resize(d, now.big);
      d.g.position.copy(trayPos(i));
      d.g.position.x += d.shake || 0;
      d.g.rotation.z = spin;
    });
    // Nama rasa ikut di bawah donatnya, dan digeser sedikit kalau akan keluar dari tepi loyang.
    labels.forEach((node, i) => {
      const p = trayPos(i), y = p.y - 45 * now.big - 11 * zoom, rim = Math.sqrt(Math.max(0, (now.outer - 16 * zoom) ** 2 - (Math.abs(y - hub.y) + 8 * zoom) ** 2));
      spot.copy(toScene(p.x, y, TRAY.floor)).project(camera);
      const x = ((spot.x + 1) / 2) * canvas.clientWidth, side = widths[i] / 2, right = rim * scale - side;
      names[i].set(x < 0 || closed || trayShift ? x : Math.max(side + 4, Math.min(x, right)), ((1 - spot.y) / 2) * canvas.clientHeight);
      node.style.transform = `translate(${names[i].x.toFixed(1)}px, ${names[i].y.toFixed(1)}px) translate(-50%, -50%)`;
      node.style.opacity = closed || x < 0 ? 0 : 1;
    });
  }
  let widths = flavors.map(() => 0);
  const names = flavors.map(() => new THREE.Vector2());
  let spinGoal = spin; // ketukan panah yang cepat dihitung dari tujuan, bukan dari posisi yang masih berputar
  function spinTo(to, dur = 620, fn = ease.out) {
    stop(owners.spin);
    const from = spin;
    spinGoal = to;
    tween(owners.spin, { dur, fn, update: (k) => { spin = from + (to - from) * k; } });
  }
  const snap = (a) => Math.round(a / turn) * turn;
  // Putar secukupnya sampai rasa ini kelihatan utuh.
  function turnTo(fi) {
    const a = Math.atan2(Math.sin(angleOf(fi)), Math.cos(angleOf(fi))), edge = turn * 1.6;
    if (Math.abs(a) > edge) spinTo(snap(spin + Math.sign(a) * turn * 1.5 - a));
  }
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
    const time = performance.now(), dt = last ? Math.min(50, time - last) : 16;
    last = time;
    for (const tw of [...tweens]) {
      if (time < tw.t0 || !tweens.has(tw)) continue;
      const k = tw.dur ? Math.min(1, (time - tw.t0) / tw.dur) : 1;
      tw.update(tw.fn(k));
      if (k >= 1) { tweens.delete(tw); tw.owner.tw.delete(tw); tw.done?.(); }
    }
    if (drag?.moved) {
      const p = drag.d.g.position, r = drag.d.g.rotation, a = 1 - Math.exp(-dt / 65), px = p.x, py = p.y;
      p.x += (drag.target.x - p.x) * a;
      p.y += (drag.target.y - p.y) * a;
      p.z += (DRAG_Z - p.z) * a;
      resize(drag.d, drag.d.big + (1 - drag.d.big) * a);
      r.y += (clamp(((p.x - px) / dt) * 0.3, -0.3, 0.3) - r.y) * 0.25;
      r.x += (clamp((-(p.y - py) / dt) * 0.3, -0.3, 0.3) - r.x) * 0.25;
    }
    placeTray();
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
    return { g, body, shade, fi, big: 1, busy: false, tw: new Set() };
  }
  function resize(d, big) {
    d.big = big;
    d.body.scale.setScalar(SCALE * big);
    d.shade.scale.setScalar(big);
  }
  // Teduh di bawah donat memudar waktu donatnya terangkat.
  function groundShade(d) {
    const p = d.g.position, inTray = onTray(p), base = inTray ? (TRAY.floor + 0.8) * zoom : 1.3, lift = clamp((p.z - base - REST * d.big) / 60, 0, 1);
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
    resize(d, now.big);
    d.g.position.copy(trayPos(fi));
    d.g.visible = false;
    return d;
  }
  function hop(d, to, delay = 0) {
    stop(d);
    d.busy = true;
    d.g.scale.setScalar(1);
    const from = d.g.position.clone(), dist = from.distanceTo(to), height = clamp(dist * 0.45, 70, 130), r0 = d.g.rotation.z, big = d.big;
    tween(d, { dur: 440 + dist * 0.35, delay, fn: ease.io, update: (k) => {
      d.g.visible = true;
      resize(d, big + (1 - big) * k);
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
    const from = d.g.position.clone(), rx = d.g.rotation.x, ry = d.g.rotation.y, big = d.big;
    tween(d, { dur: 260, update: (k) => {
      resize(d, big + (1 - big) * k);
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
    const from = d.g.position.clone(), big = d.big;
    tween(d, { dur: 430, delay, fn: ease.io, update: (k) => {
      resize(d, big + (now.big - big) * k);
      d.g.position.lerpVectors(from, trayPos(d.fi), k); // loyangnya bisa sedang berputar
      d.g.position.z += Math.sin(Math.PI * k) * 70 + 26 * k;
      d.g.scale.setScalar(Math.max(0.001, k < 0.55 ? 1 : 1 - (k - 0.55) / 0.45));
      groundShade(d);
    }, done: () => drop(d) });
  }
  function wiggle(d) {
    if (!d || d.busy) return;
    tween(d, { dur: 380, fn: ease.line, update: (k) => { d.shake = Math.sin(k * Math.PI * 4) * 6 * (1 - k); } });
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
    const a0 = lidAngle, a1 = closed ? 0 : LID_OPEN, s0 = trayShift, s1 = closed ? -now.outer - 80 : 0, keep = instant;
    instant = instant || !animate;
    tray.visible = true;
    for (const d of trayDonuts) d.g.visible = true;
    tween(owners.tray, { dur: 620, delay: closed ? 0 : 260, fn: ease.io, update: (k) => {
      trayShift = s0 + (s1 - s0) * k;
    }, done: () => { tray.visible = !closed; for (const d of trayDonuts) d.g.visible = !closed; } });
    tween(owners.lid, { dur: 900, delay: closed ? 180 : 0, fn: ease.io, update: (k) => { lidAngle = a0 + (a1 - a0) * k; box.lid.rotation.x = -lidAngle; }, done: () => {
      if (!closed) return;
      for (const d of slots) if (d) d.g.visible = false;
      tween(owners.box, { dur: 420, fn: ease.line, update: (k) => { box.group.position.z = Math.sin(Math.PI * k) * 14; } });
    } });
    fit(true);
    instant = keep;
  }

  // ---------- Kamera: loyang menempel di tepi kiri, box sebesar mungkin di dalam elemen `area` ----------
  const toScene = (x, y, z) => new THREE.Vector3(x, z, -y);
  function keyPoints() {
    const b = BOX[size], hx = b.L / 2, pts = [];
    for (const s of [-1, 1]) {
      pts.push(toScene(s * hx, 0, 0), toScene(s * hx, b.W, 0), toScene(s * hx, b.W, b.H + 8), toScene(s * hx, 0, closed ? b.H + 8 : 30));
      if (closed) continue;
      const c = Math.cos(LID_OPEN), n = Math.sin(LID_OPEN), ly = -(b.W + 0.7);
      pts.push(toScene(s * hx, b.W + ly * c, b.H - ly * n), toScene(s * hx, b.W + ly * c - 56 * n, b.H - ly * n - 56 * c));
    }
    return pts;
  }
  const dir = new THREE.Vector3();
  // (cx, cy) titik di kanvas yang dilihat lurus oleh kamera, supaya box di samping tidak tampak miring.
  function place(t, dist, yaw, pitch, cx, cy) {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    camera.setViewOffset(w, h, w / 2 - cx, h / 2 - cy, w, h);
    dir.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    camera.position.copy(t).addScaledVector(dir, dist);
    camera.lookAt(t);
    camera.updateMatrixWorld(true);
  }
  function bounds(pts, w, h) {
    const v = new THREE.Vector3(), b = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
    for (const p of pts) {
      v.copy(p).project(camera);
      const x = ((v.x + 1) / 2) * w, y = ((1 - v.y) / 2) * h;
      b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x); b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y);
    }
    return b;
  }
  function fit(animate) {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h || !size) return;
    const wide = w >= 560, view = closed ? VIEW.closed : wide ? VIEW.wide : VIEW.slim;
    buildTray(wide ? TRAY.wide : TRAY.slim);
    camera.aspect = w / h;
    const pts = keyPoints(), c = canvas.getBoundingClientRect(), a0 = area.getBoundingClientRect(), pad = closed ? 0.14 : 0;
    const cx = a0.left - c.left + a0.width / 2, cy = a0.top - c.top + a0.height / 2, room = a0.width * (1 - 2 * pad), tall = a0.height * (1 - 2 * pad);
    const right = new THREE.Vector3(), up = new THREE.Vector3(), t = new THREE.Vector3(), half = Math.tan((camera.fov * DEG) / 2);
    for (const p of pts) t.add(p);
    t.multiplyScalar(1 / pts.length);
    let dist = 5000, px = 1;
    for (let i = 0; i < 14; i++) {
      place(t, dist, view.yaw, view.pitch, cx, cy);
      const b = bounds(pts, w, h), perPx = (2 * half * dist) / h;
      px = 1 / perPx;
      right.setFromMatrixColumn(camera.matrixWorld, 0);
      up.setFromMatrixColumn(camera.matrixWorld, 1);
      t.addScaledVector(right, ((b.x0 + b.x1) / 2 - cx) * perPx).addScaledVector(up, -((b.y0 + b.y1) / 2 - cy) * perPx);
      dist *= Math.max((b.x1 - b.x0) / room, (b.y1 - b.y0) / tall);
    }
    place(t, dist, view.yaw, view.pitch, cx, cy);
    const h0 = hub.clone(), h1 = hub.clone(), z0 = zoom;
    let z1 = zoom;
    if (!closed) {
      scale = px;
      widths = labels.map((node) => node.offsetWidth);
      // Pusat loyang tepat di tepi kiri kanvas.
      ray.setFromCamera(ndc.set(-1, -0.02), camera);
      ray.ray.clone().applyMatrix4(worldInv).intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), h1);
      const reach = Math.min(a0.left - c.left - 4, (h - 20) / (2 * Math.sin(view.pitch)));
      z1 = reach / (ring.outer * px);
      aimLight(-h1.x, ring.outer * z1);
    }
    stop(owners.cam);
    const a = { t: cam.target.clone(), dist: cam.dist, yaw: cam.yaw, pitch: cam.pitch, cx: cam.cx, cy: cam.cy }, keep = instant;
    instant = instant || !animate;
    tween(owners.cam, { dur: 900, fn: ease.io, update: (k) => {
      const mix = (p, q) => p + (q - p) * k;
      hub.lerpVectors(h0, h1, k);
      setZoom(mix(z0, z1));
      cam.target.lerpVectors(a.t, t, k);
      Object.assign(cam, { dist: mix(a.dist, dist), yaw: mix(a.yaw, view.yaw), pitch: mix(a.pitch, view.pitch), cx: mix(a.cx, cx), cy: mix(a.cy, cy) });
      place(cam.target, cam.dist, cam.yaw, cam.pitch, cam.cx, cam.cy);
    } });
    instant = keep;
  }

  // ---------- Ketuk dan seret ----------
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), ball = new THREE.Sphere(), hit3 = new THREE.Vector3(), ground = new THREE.Plane(new THREE.Vector3(0, 0, 1), -TRAY.floor), plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -DRAG_Z);
  function rayAt(cx, cy) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -(((cy - r.top) / r.height) * 2 - 1));
    ray.setFromCamera(ndc, camera);
    return ray.ray.clone().applyMatrix4(worldInv);
  }
  function pick(x, y) {
    if (closed) return null;
    const line = rayAt(x, y), r = canvas.getBoundingClientRect();
    let best = null, near = Infinity;
    const test = (d, where, index) => {
      if (!d || d.busy) return;
      ball.set(d.g.position, 42 * d.big);
      const p = line.intersectSphere(ball, hit3), t = p ? p.distanceTo(line.origin) : Infinity;
      if (t < near) { near = t; best = { d, where, index }; }
    };
    trayDonuts.forEach((d, i) => test(d, 'tray', i));
    slots.forEach((d, i) => test(d, 'slot', i));
    if (best) return best;
    if (!line.intersectPlane(ground, hit3) || !onTray(hit3)) return null;
    const i = names.findIndex((n) => Math.abs(n.x - x + r.left) < 56 && Math.abs(n.y - y + r.top) < 15);
    return i >= 0 && !trayDonuts[i].busy ? { d: trayDonuts[i], where: 'tray', index: i } : { where: 'disc' };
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
    drag = { ...hit, x0: x, y0: y, moved: false, touch, target: hit.d?.g.position.clone() };
    if (hit.where !== 'slot') stop(owners.spin);
    canvas.style.cursor = 'grabbing';
  }
  function moveDrag(x, y) {
    if (!drag) return;
    if (drag.spin) {
      const time = performance.now(), before = spin;
      spin = drag.spin.from - (y - drag.y0) / (scale * now.ring * 0.8);
      drag.spin.speed += ((spin - before) / Math.max(1, time - drag.spin.at) - drag.spin.speed) * 0.5;
      drag.spin.at = time;
      redraw();
      return;
    }
    if (!drag.moved) {
      // Jari lebih goyang daripada mouse, jadi batas antara ketuk dan seret dibuat lebih longgar.
      if (Math.hypot(x - drag.x0, y - drag.y0) < (drag.touch ? 12 : 6)) return;
      // Di loyang: geser naik turun memutar, tarik ke arah box mengambil donatnya.
      if (drag.where === 'disc' || (drag.where === 'tray' && Math.abs(y - drag.y0) > x - drag.x0)) {
        drag.spin = { from: spin, speed: 0, at: performance.now() };
        drag.y0 = y;
        return;
      }
      drag.moved = true;
      const { d, where, index } = drag;
      stop(d);
      d.g.scale.setScalar(1);
      d.busy = true;
      if (where === 'tray') trayDonuts[index] = spawnTray(index, 150); else slots[index] = null;
    }
    if (rayAt(x, y).intersectPlane(plane, hit3)) {
      drag.target.set(clamp(hit3.x, hub.x, 340), clamp(hit3.y + (drag.touch ? 30 : 0), -now.outer, BOX[size].W + 150), DRAG_Z);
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
    if (g.spin) {
      const calm = performance.now() - g.spin.at > 90; // sudah berhenti sebelum dilepas
      const moved = spin - g.spin.from, rest = snap(g.spin.from);
      let to = snap(spin + (calm ? 0 : clamp(g.spin.speed * 260, -Math.PI, Math.PI)));
      if (to === rest && Math.abs(moved) > turn * 0.15) to += Math.sign(moved) * turn; // geseran pendek tetap pindah satu rasa
      spinTo(to, 700);
      return;
    }
    if (g.where !== 'slot' && !g.moved) spinTo(snap(spin), 300);
    if (g.where === 'disc') return;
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
    const hit = pick(e.clientX, e.clientY);
    if (!hit) return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    startDrag(hit, e.clientX, e.clientY, false);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    if (drag) moveDrag(e.clientX, e.clientY);
    else {
      const hit = pick(e.clientX, e.clientY);
      canvas.style.cursor = hit ? 'grab' : '';
    }
  });
  canvas.addEventListener('pointerup', (e) => { if (e.pointerType !== 'touch') endDrag(false); });
  canvas.addEventListener('pointercancel', (e) => { if (e.pointerType !== 'touch') endDrag(true); });
  // Sentuhan ditangani sendiri supaya halaman tetap bisa digulir kalau jari tidak mengenai donat.
  const touchOf = (e) => [...e.changedTouches].find((t) => t.identifier === touchId);
  canvas.addEventListener('touchstart', (e) => {
    if (drag || e.touches.length !== 1) return;
    const t = e.changedTouches[0], hit = pick(t.clientX, t.clientY);
    if (!hit) return;
    if (e.cancelable) e.preventDefault(); // tidak bisa dicegah kalau halaman masih bergulir, tapi ketukannya tetap dihitung
    touchId = t.identifier;
    startDrag(hit, t.clientX, t.clientY, true);
  }, { passive: false });
  canvas.addEventListener('touchmove', (e) => {
    const t = drag?.touch && touchOf(e);
    if (!t || !e.cancelable) return;
    e.preventDefault();
    moveDrag(t.clientX, t.clientY);
  }, { passive: false });
  canvas.addEventListener('touchend', (e) => {
    if (!(drag?.touch && touchOf(e))) return;
    if (e.cancelable) e.preventDefault();
    endDrag(false);
  }, { passive: false });
  canvas.addEventListener('touchcancel', () => { if (drag?.touch) endDrag(true); });

  new ResizeObserver(() => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(Math.max(window.devicePixelRatio || 1, 1.5), 2)); // minimal 1,5 supaya tepi kertas tidak putus-putus
    renderer.setSize(w, h, false);
    fit(false);
    cancelAnimationFrame(raf);
    tick(); // langsung digambar supaya kanvas tidak berkedip kosong
  }).observe(canvas);
  document.fonts?.ready.then(() => fit(false)); // tinggi panel bisa berubah sesudah font masuk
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
    turn: (n) => spinTo(snap(owners.spin.tw.size ? spinGoal : spin) + n * turn),
    turnTo,
    intro: () => spinTo(0, 1300),
    debug: {
      at: (kind, i) => {
        const p = kind === 'tray' ? trayPos(i) : slotPos(i), r = canvas.getBoundingClientRect();
        const s = toScene(p.x, p.y, kind === 'high' ? DRAG_Z : p.z).project(camera);
        return { x: r.left + ((s.x + 1) / 2) * r.width, y: r.top + ((1 - s.y) / 2) * r.height };
      },
      slots: () => slots.map((d) => (d ? flavors[d.fi].id : null)).join(','),
      idle: () => !tweens.size && !drag,
      spin: () => Math.round(spin / DEG),
      lid: () => Math.round(lidAngle / DEG),
      info: () => ({ tris: renderer.info.render.triangles, calls: renderer.info.render.calls }),
    },
  };
}
