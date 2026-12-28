import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Assets, ModelId } from './assets';
import { boxCol, cylCol, type Collider, type ColOpts } from './physics';
import { cheeseGeometry, cheeseTexture, glowTexture, rng } from './fx';
import { tileBox, WHEEL_R } from './world';

/** Chapter 3. 1 unit = 10 cm: a 16 m x 12 m back garden — enormous, to a mouse. */
export const GROOM = { x0: -80, x1: 80, z0: -60, z1: 60, h: 70 };
export const POND = { x: -52, z: 36, rx: 24, rz: 19 };
const GATE_X = 57;
const GATE_W = 12;

export interface Shroom {
  x: number;
  z: number;
  r: number;
  top: number;
  squash: number;
  mesh: THREE.Object3D;
}
export interface Pad {
  x: number;
  z: number;
  r: number;
  y: number;
  load: number;
  col: Collider;
  mesh: THREE.Object3D;
}
export interface Arena {
  id: string;
  name: string;
  x: number;
  z: number;
  r: number;
  ring: THREE.Mesh;
}
export interface Garden {
  scene: THREE.Scene;
  cols: Collider[];
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  playerLight: THREE.PointLight;
  wheel: THREE.Group;
  wheelSpin: THREE.Group;
  shrooms: Shroom[];
  pads: Pad[];
  apples: Array<{ x: number; y: number; z: number; got: boolean; mesh: THREE.Object3D }>;
  sprinkler: { x: number; z: number; a: number; model: THREE.Object3D };
  gate: { x: number; z: number; open: number; col: Collider; left: THREE.Group; right: THREE.Group };
  arenas: Arena[];
  acorns: THREE.Group[];
  crumbs: Array<{ x: number; y: number; z: number; got: boolean }>;
  start: { x: number; z: number; heading: number };
  /** Where the mouse stands right now (drives lily pads, the sprinkler and wind). */
  player: { x: number; y: number; z: number };
  water: PuffsLike;
  setSunTarget(x: number, y: number, z: number): void;
  collect(i: number): void;
  setPad(p: Pad, y: number): void;
  resetProps(): void;
  update(dt: number, t: number): void;
}
interface PuffsLike {
  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, r: number, g: number, b: number): void;
  update(dt: number): void;
}

const sstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function skyDome(): THREE.Mesh {
  const geo = new THREE.SphereGeometry(330, 24, 14);
  const p = geo.attributes.position;
  const col = new Float32Array(p.count * 3);
  const top = new THREE.Color(0x3f8fe6);
  const mid = new THREE.Color(0x9fd0ff);
  const hor = new THREE.Color(0xeaf5ff);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const h = p.getY(i) / 330;
    if (h > 0.25) c.copy(mid).lerp(top, sstep(0.25, 0.9, h));
    else c.copy(hor).lerp(mid, sstep(-0.02, 0.25, h));
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  m.renderOrder = -10;
  return m;
}

function colored(g: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const c = new THREE.Color(hex);
  const n = g.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    a[i * 3] = c.r;
    a[i * 3 + 1] = c.g;
    a[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

function flowerGeometry(petal: number, centre: number, h: number): THREE.BufferGeometry {
  const stem = colored(new THREE.CylinderGeometry(0.03, 0.045, h, 5).translate(0, h / 2, 0), 0x3f8a2e);
  const head = colored(new THREE.SphereGeometry(0.21, 10, 6).scale(1, 0.3, 1).translate(0, h, 0), petal);
  const eye = colored(new THREE.SphereGeometry(0.1, 8, 5).scale(1, 0.7, 1).translate(0, h + 0.05, 0), centre);
  const leaf = colored(new THREE.SphereGeometry(0.2, 6, 4).scale(1.6, 0.15, 0.6).translate(0.2, h * 0.2, 0), 0x4a9a36);
  return mergeGeometries([stem, head, eye, leaf]);
}

function grassTuft(): THREE.BufferGeometry {
  const pos: number[] = [];
  for (let b = 0; b < 5; b++) {
    const a = (b / 5) * Math.PI * 2 + 0.4;
    const r = 0.13;
    const lean = 0.28;
    const bx = Math.cos(a) * r;
    const bz = Math.sin(a) * r;
    const px = -Math.sin(a) * 0.07;
    const pz = Math.cos(a) * 0.07;
    pos.push(bx - px, 0, bz - pz, bx + px, 0, bz + pz, bx + Math.cos(a) * lean, 1, bz + Math.sin(a) * lean);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const n = new Float32Array((pos.length / 3) * 3);
  for (let i = 0; i < n.length; i += 3) n[i + 1] = 1;
  g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
  return g;
}

function acornModel(): THREE.Group {
  const g = new THREE.Group();
  const nut = new THREE.Mesh(new THREE.SphereGeometry(0.7, 16, 12), new THREE.MeshStandardMaterial({ color: 0xc98a2b, roughness: 0.25, metalness: 0.5, emissive: 0x6a3c00, emissiveIntensity: 0.6 }));
  nut.scale.set(1, 1.25, 1);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.76, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x6b4420, roughness: 0.85 }));
  cap.position.y = 0.32;
  cap.scale.set(1, 0.8, 1);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 0.4, 6), cap.material);
  stem.position.y = 1.05;
  g.add(nut, cap, stem);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(255, 214, 110), blending: THREE.AdditiveBlending, depthWrite: false, fog: false, opacity: 0.55 }));
  glow.scale.setScalar(5);
  g.add(glow);
  g.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) o.castShadow = true;
  });
  return g;
}

export function buildGarden(assets: Assets, renderer: THREE.WebGLRenderer): Garden {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xbfe0ff);
  scene.fog = new THREE.FogExp2(0xcfe6fb, 0.0034);
  {
    const s = new THREE.Scene();
    s.add(skyDome());
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(s, 0.05).texture;
    scene.environmentIntensity = 0.55;
    pm.dispose();
  }
  scene.add(skyDome());
  const cols: Collider[] = [];
  const T = assets.tex;
  const R = rng(777);
  const { x0, x1, z0, z1 } = GROOM;

  const std = (diff: THREE.Texture, nor: THREE.Texture | null, rx: number, ry: number, extra: THREE.MeshStandardMaterialParameters = {}) => {
    const r = (t: THREE.Texture) => {
      const c = t.clone();
      c.repeat.set(rx, ry);
      c.needsUpdate = true;
      return c;
    };
    const m = new THREE.MeshStandardMaterial({ map: r(diff), roughness: 0.95, metalness: 0, ...extra });
    if (nor) m.normalMap = r(nor);
    return m;
  };
  const wood = std(T.woodDiff, T.woodNor, 1, 1, { color: 0xc8b59a });
  const white = new THREE.MeshStandardMaterial({ color: 0xf2ede2, roughness: 0.6 });
  const stone = std(T.rockDiff, T.rockNor, 1, 1, { color: 0xd8d6cf });

  const flat = (xa: number, xb: number, za: number, zb: number, y: number, mat: THREE.Material, recv = true) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(xb - xa, zb - za), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set((xa + xb) / 2, y, (za + zb) / 2);
    m.receiveShadow = recv;
    scene.add(m);
    return m;
  };
  const box = (xa: number, xb: number, ya: number, yb: number, za: number, zb: number, mat: THREE.Material, o: { col?: boolean | ColOpts; grain?: 'x' | 'y' | 'z'; s?: number; cast?: boolean } = {}) => {
    const m = new THREE.Mesh(tileBox(xb - xa, yb - ya, zb - za, o.grain ?? 'y', o.s ?? 6), mat);
    m.position.set((xa + xb) / 2, (ya + yb) / 2, (za + zb) / 2);
    m.castShadow = o.cast ?? true;
    m.receiveShadow = true;
    scene.add(m);
    if (o.col) cols.push(boxCol((xa + xb) / 2, (za + zb) / 2, xb - xa, zb - za, ya, yb, 0, typeof o.col === 'object' ? o.col : {}));
    return m;
  };
  const bb = new THREE.Box3();
  const sz = new THREE.Vector3();
  const ctr = new THREE.Vector3();
  /** Place a scanned prop; its collider is derived from the real bounds so nothing floats or sinks. */
  const tmpBox = new THREE.Box3();
  const visibleBox = (root: THREE.Object3D, out: THREE.Box3) => {
    out.makeEmpty();
    const walk = (o: THREE.Object3D) => {
      if (!o.visible) return;
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
        out.union(tmpBox.copy(m.geometry.boundingBox!).applyMatrix4(m.matrixWorld));
      }
      for (const c of o.children) walk(c);
    };
    walk(root);
    return out;
  };
  const prop = (id: ModelId, x: number, z: number, o: { y?: number; ry?: number; rx?: number; rz?: number; s?: number; col?: 'box' | 'cyl' | 'none'; cam?: boolean; walk?: boolean; only?: string } = {}) => {
    const g = assets.models[id].clone(true);
    if (o.only) {
      // scanned plant sets come as a row of variants: keep just the one we asked for
      const keep = new Set<THREE.Object3D>();
      g.traverse((n) => {
        if (n.name.includes(o.only!)) for (let p: THREE.Object3D | null = n; p; p = p.parent) keep.add(p);
      });
      g.traverse((n) => {
        if (!keep.has(n)) n.visible = false;
      });
    }
    g.rotation.order = 'YXZ';
    g.rotation.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
    g.scale.setScalar(o.s ?? 1);
    g.position.set(x, o.y ?? 0, z);
    scene.add(g);
    // small scatter (flowers, pebbles) doesn't need to be drawn again into the shadow map
    if (o.col === 'none') g.traverse((n) => ((n as THREE.Mesh).castShadow = false));
    g.updateMatrixWorld(true);
    if (o.only) {
      // re-centre the chosen variant on the requested spot
      visibleBox(g, bb);
      bb.getCenter(ctr);
      g.position.x += x - ctr.x;
      g.position.z += z - ctr.z;
      g.position.y += (o.y ?? 0) - bb.min.y;
      g.updateMatrixWorld(true);
    }
    visibleBox(g, bb);
    bb.getSize(sz);
    bb.getCenter(ctr);
    if (o.col !== 'none') {
      const c: ColOpts = { cam: o.cam ?? true, walk: o.walk ?? true };
      if (o.col === 'cyl') cols.push(cylCol(ctr.x, ctr.z, Math.max(sz.x, sz.z) * 0.46, Math.max(0, bb.min.y), bb.max.y, c));
      else cols.push(boxCol(ctr.x, ctr.z, sz.x, sz.z, Math.max(0, bb.min.y), bb.max.y, 0, c));
    }
    return g;
  };

  // ------------------------------------------------------------------ ground
  flat(-260, 260, -260, 260, 0, std(T.grassDiff, T.grassNor, 520 / 12, 520 / 12, { color: 0xa9cf8c }));
  flat(x0, 32, z0, -34, 0.04, std(T.pavingDiff, T.pavingNor, 112 / 14, 26 / 14, { color: 0xf2ead8 }));
  flat(36, x1, z0, z1, 0.04, std(T.soilDiff, T.soilNor, 44 / 12, 120 / 12, { color: 0xe2c8ae }));

  // ------------------------------------------------------------------ the house (north)
  const wallMat = std(T.brickDiff, T.brickNor, 160 / 12, 36 / 12, { color: 0xf0d8c0 });
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(260, 40), wallMat);
  wall.position.set(0, 20, z0);
  wall.receiveShadow = true;
  scene.add(wall);
  box(-260, 260, 0, 1.4, z0, z0 + 0.3, white, { cast: false });
  // the kitchen window we climbed out of
  const WX = -10;
  box(WX - 5, WX + 5, 12, 12.5, z0, z0 + 1.4, white, { col: { cam: false } });
  box(WX - 5.5, WX - 5, 12.5, 23, z0, z0 + 0.4, white, { cast: false });
  box(WX + 5, WX + 5.5, 12.5, 23, z0, z0 + 0.4, white, { cast: false });
  box(WX - 5.5, WX + 5.5, 23, 23.6, z0, z0 + 0.5, white, { cast: false });
  const warm = new THREE.Mesh(new THREE.PlaneGeometry(10, 10.5), new THREE.MeshBasicMaterial({ color: 0xfff0cc, fog: false }));
  warm.position.set(WX, 17.75, z0 + 0.06);
  scene.add(warm);
  const sashG = new THREE.Group();
  const sashM = new THREE.Mesh(new THREE.PlaneGeometry(5, 10.5), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.05, transparent: true, opacity: 0.25, depthWrite: false }));
  sashM.position.y = -5.25;
  sashG.add(sashM);
  const sf = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.3, 0.25), white);
  sf.position.y = -10.4;
  sashG.add(sf);
  sashG.position.set(WX, 23, z0 + 0.4);
  sashG.rotation.x = -0.6;
  scene.add(sashG);
  // drainpipe
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 36, 12), new THREE.MeshStandardMaterial({ color: 0x4a4f52, roughness: 0.5, metalness: 0.6 }));
  pipe.position.set(3, 18, z0 + 0.7);
  pipe.castShadow = true;
  scene.add(pipe);
  cols.push(boxCol(3, z0 + 0.7, 1.2, 1.2, 0, 36));
  // back door and step
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x8fb5a6, roughness: 0.6 });
  box(16, 28, 0, 22, z0, z0 + 0.25, white, { cast: false });
  box(16.6, 27.4, 0.2, 21.4, z0 + 0.25, z0 + 0.4, doorMat, { cast: false });
  box(12, 32, 0, 1.2, z0, z0 + 4.5, stone, { col: true, s: 5 });
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.4, 12, 10), new THREE.MeshStandardMaterial({ color: 0xc9a14a, roughness: 0.3, metalness: 1 }));
  knob.position.set(18, 10, z0 + 0.8);
  scene.add(knob);

  // ------------------------------------------------------------------ lights
  const hemi = new THREE.HemisphereLight(0xcfe6ff, 0x7a8f4a, 0.85);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0d2, 2.7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -36;
  sc.right = 36;
  sc.top = 36;
  sc.bottom = -36;
  sc.near = 10;
  sc.far = 220;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.08;
  scene.add(sun, sun.target);
  const SUN_DIR = new THREE.Vector3(-0.45, 1, 0.42).normalize(); // from the south-west, so the house wall is in the sun
  const setSunTarget = (x: number, y: number, z: number) => {
    sun.target.position.set(x, y, z);
    sun.position.set(x + SUN_DIR.x * 110, y + SUN_DIR.y * 110, z + SUN_DIR.z * 110);
  };
  setSunTarget(0, 0, 0);
  const playerLight = new THREE.PointLight(0xfff4e2, 0, 6, 1.5);
  scene.add(playerLight);

  // ------------------------------------------------------------------ fence, gate, hedges and sky dressing
  const planks: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();
  const plank = (x: number, z: number, alongX: boolean, h: number, tilt: number) => {
    dummy.position.set(x, h / 2, z);
    dummy.rotation.set(0, alongX ? 0 : Math.PI / 2, tilt);
    dummy.scale.set(1, h, 1);
    dummy.updateMatrix();
    planks.push(dummy.matrix.clone());
  };
  for (let x = x0 - 6; x <= x1 + 6; x += 2.05) {
    if (Math.abs(x - GATE_X) > GATE_W / 2 + 0.6) plank(x, z1, true, 11.5 + R() * 1.8, (R() - 0.5) * 0.05);
    plank(x, z0 - 0.2, true, 11.5, 0);
  }
  for (let z = z0; z <= z1; z += 2.05) {
    plank(x0, z, false, 11.5 + R() * 1.8, (R() - 0.5) * 0.05);
    plank(x1, z, false, 11.5 + R() * 1.8, (R() - 0.5) * 0.05);
  }
  const fence = new THREE.InstancedMesh(tileBox(1.85, 1, 0.3, 'y', 5), wood, planks.length);
  planks.forEach((m, i) => fence.setMatrixAt(i, m));
  fence.castShadow = true;
  fence.receiveShadow = true;
  scene.add(fence);
  for (let x = x0 - 6; x <= x1 + 6; x += 10) {
    box(x - 0.5, x + 0.5, 0, 14, z1 - 0.4, z1 + 0.4, wood, { grain: 'y', cast: false });
  }
  for (const gx of [GATE_X - GATE_W / 2 - 0.9, GATE_X + GATE_W / 2 + 0.9]) box(gx - 0.8, gx + 0.8, 0, 16, z1 - 0.7, z1 + 0.7, stone, { s: 4 });
  // gate leaves (hinged at the pillars)
  const leaf = (hingeX: number, dir: number) => {
    const g = new THREE.Group();
    g.position.set(hingeX, 0, z1);
    for (let i = 0; i < 6; i++) {
      const p = new THREE.Mesh(tileBox(0.85, 11 + (i % 2) * 1.2, 0.3, 'y', 5), wood);
      p.position.set(dir * (0.5 + i * 0.95), 6, 0);
      p.castShadow = true;
      g.add(p);
    }
    for (const y of [2.2, 8.5]) {
      const r = new THREE.Mesh(tileBox(GATE_W / 2 - 0.2, 0.6, 0.4, 'x', 5), wood);
      r.position.set(dir * GATE_W / 4, y, 0.1);
      g.add(r);
    }
    const brace = new THREE.Mesh(tileBox(8.6, 0.5, 0.35, 'x', 5), wood);
    brace.position.set(dir * GATE_W / 4, 5.3, 0.1);
    brace.rotation.z = dir * 0.72;
    g.add(brace);
    scene.add(g);
    return g;
  };
  const gateLeft = leaf(GATE_X - GATE_W / 2, 1);
  const gateRight = leaf(GATE_X + GATE_W / 2, -1);
  const gateCol = boxCol(GATE_X, z1, GATE_W + 1.6, 2, 0, 16, 0, { walk: false, tag: 'gate' });
  cols.push(gateCol);
  // hedges and trees beyond the fence
  const blobGeo = new THREE.IcosahedronGeometry(1, 1);
  const hedge = new THREE.InstancedMesh(blobGeo, new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), 150);
  const tint = new THREE.Color();
  for (let i = 0; i < 150; i++) {
    const side = i % 3;
    const d = 5 + R() * 26;
    let x: number;
    let z: number;
    if (side === 0) { x = x0 - d; z = z0 + R() * 190 - 35; }
    else if (side === 1) { x = x1 + d; z = z0 + R() * 190 - 35; }
    else { x = x0 - 20 + R() * 200; z = z1 + d + (Math.abs(x - GATE_X) < 16 ? 30 : 0); }
    const s = 6 + R() * 9;
    dummy.position.set(x, s * 0.55, z);
    dummy.rotation.set(R() * 3, R() * 3, R() * 3);
    dummy.scale.set(s, s * (0.8 + R() * 0.5), s);
    dummy.updateMatrix();
    hedge.setMatrixAt(i, dummy.matrix);
    hedge.setColorAt(i, tint.setHSL(0.27 + R() * 0.07, 0.5 + R() * 0.2, 0.22 + R() * 0.14));
  }
  scene.add(hedge);
  for (const [tx, tz, s] of [[-108, -30, 1.3], [112, 10, 1.1], [-30, 118, 1.4], [70, 122, 1.2], [-118, 60, 1], [30, 130, 1.5], [118, -50, 1.2]] as const) {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(2.2 * s, 3 * s, 34 * s, 10), std(T.woodDiff, T.woodNor, 2, 6, { color: 0x8a6a4a }));
    trunk.position.set(tx, 17 * s, tz);
    scene.add(trunk);
    for (let k = 0; k < 4; k++) {
      const c = new THREE.Mesh(blobGeo, new THREE.MeshLambertMaterial({ color: tint.setHSL(0.28 + R() * 0.05, 0.55, 0.26 + R() * 0.1).getHex(), flatShading: true }));
      c.position.set(tx + (R() - 0.5) * 16 * s, (38 + R() * 12) * s, tz + (R() - 0.5) * 16 * s);
      c.scale.setScalar((11 + R() * 6) * s);
      scene.add(c);
    }
  }
  const clouds = new THREE.InstancedMesh(blobGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }), 36);
  for (let i = 0; i < 36; i++) {
    const a = R() * Math.PI * 2;
    const d = 150 + R() * 120;
    dummy.position.set(Math.cos(a) * d, 110 + R() * 70, Math.sin(a) * d);
    dummy.rotation.set(0, R() * 3, 0);
    dummy.scale.set(26 + R() * 22, 7 + R() * 5, 14 + R() * 10);
    dummy.updateMatrix();
    clouds.setMatrixAt(i, dummy.matrix);
  }
  scene.add(clouds);

  // ------------------------------------------------------------------ patio furniture and clutter
  const bistro = prop('bistro', -38, -47, { col: 'none' });
  // colliders from each piece of the set's real bounds: a round table and two chair seats
  for (const part of ['table', 'chair_01', 'chair_02']) {
    const node = bistro.getObjectByName('outdoor_table_chair_set_01_' + part);
    if (!node) continue;
    visibleBox(node, bb);
    bb.getSize(sz);
    bb.getCenter(ctr);
    if (part === 'table') cols.push(cylCol(ctr.x, ctr.z, Math.max(sz.x, sz.z) * 0.48, 0, bb.max.y));
    else cols.push(boxCol(ctr.x, ctr.z, sz.x * 0.9, sz.z * 0.9, bb.max.y * 0.42, bb.max.y * 0.5, 0, { cam: false }));
  }
  prop('bench', 6, -57.2, { s: 1 });
  prop('gnome', -22, -55.5, { s: 1, col: 'cyl' });
  prop('wcan', 24, -40, { ry: 0.8, col: 'cyl' });
  prop('bucket', -30, -38, { ry: 1, col: 'cyl' });
  prop('wbasket', -60, -54, { ry: 0.4, col: 'cyl' });
  prop('gpot', -48, -57, { s: 1.5, col: 'cyl' });
  prop('gpot', -44.5, -57.3, { s: 1.2, col: 'cyl' });
  prop('gpot', 30, -57, { s: 1.6, col: 'cyl' });
  prop('trowel', -26, -41, { rx: Math.PI / 2, ry: 0.7, col: 'none' });
  prop('compost', 26, -50, { ry: 0.3, s: 1.2 });
  prop('compost', 28.6, -53.5, { ry: 1.4, s: 1.2 });
  for (const [px, pz, ry] of [[-52, -35.2, 0], [-30, -35.2, 0], [18, -35.2, 0]] as const) {
    prop('planter', px, pz, { ry, col: 'box' });
    for (let k = -2; k <= 2; k++) {
      const v = Math.abs(k) + 1;
      if (k % 2) prop('gazania', px + k * 1.5, pz + (k > 0 ? 0.4 : -0.4), { s: 1.3, ry: k * 1.3, col: 'none', y: 3.5, only: 'gazania_' + 'abcdefgh'[v % 8] + '_LOD0' });
      else prop('empodium', px + k * 1.5, pz, { s: 1.3, ry: k * 2.1, col: 'none', y: 3.5, only: 'empodium_' + 'abcde'[v % 5] + '_LOD0' });
    }
  }

  // ------------------------------------------------------------------ lawn: grass tufts, flowers, mushrooms, trees
  const inPond = (x: number, z: number, pad = 0) => ((x - POND.x) / (POND.rx + pad)) ** 2 + ((z - POND.z) / (POND.rz + pad)) ** 2 < 1;
  const onLawn = (x: number, z: number) => x < 34 && z > -33 && !inPond(x, z, 1.5) && !inPond(x, z, -3);
  const tufts = new THREE.InstancedMesh(grassTuft(), new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }), 4200);
  let n = 0;
  for (let i = 0; i < 9000 && n < 4200; i++) {
    const x = x0 + R() * (x1 - x0);
    const z = -33 + R() * (z1 + 33);
    if (!onLawn(x, z)) continue;
    const s = 0.34 + R() * 0.46;
    dummy.position.set(x, 0, z);
    dummy.rotation.set(0, R() * 6.28, 0);
    dummy.scale.set(s, s * (0.8 + R() * 0.9), s);
    dummy.updateMatrix();
    tufts.setMatrixAt(n, dummy.matrix);
    tufts.setColorAt(n, tint.setHSL(0.24 + R() * 0.07, 0.55 + R() * 0.25, 0.3 + R() * 0.16));
    n++;
  }
  tufts.count = n;
  tufts.receiveShadow = true;
  scene.add(tufts);
  const flowerMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const daisies = new THREE.InstancedMesh(flowerGeometry(0xffffff, 0xffd23a, 1.9), flowerMat, 200);
  const dandy = new THREE.InstancedMesh(flowerGeometry(0xffd21f, 0xf2a900, 2.4), flowerMat, 120);
  for (const [mesh, count, r0] of [[daisies, 200, 0.9], [dandy, 120, 1.15]] as const) {
    let k = 0;
    while (k < count) {
      const x = x0 + R() * (x1 - x0);
      const z = -33 + R() * (z1 + 33);
      if (!onLawn(x, z)) continue;
      const s = r0 * (0.8 + R() * 0.5);
      dummy.position.set(x, 0, z);
      dummy.rotation.set((R() - 0.5) * 0.3, R() * 6.28, (R() - 0.5) * 0.3);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      mesh.setMatrixAt(k++, dummy.matrix);
    }
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
  const capTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d')!;
    x.fillStyle = '#d8302a';
    x.fillRect(0, 0, 128, 128);
    x.fillStyle = '#fff6e6';
    for (let i = 0; i < 16; i++) {
      x.beginPath();
      x.arc(R() * 128, R() * 128, 4 + R() * 7, 0, 6.3);
      x.fill();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const capMat = new THREE.MeshStandardMaterial({ map: capTex, roughness: 0.45 });
  const stemMat = new THREE.MeshStandardMaterial({ color: 0xf3ead6, roughness: 0.8 });
  const shrooms: Shroom[] = [];
  const shroom = (x: number, z: number, s = 1) => {
    const g = new THREE.Group();
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.5 * s, 0.7 * s, 1.5 * s, 12), stemMat);
    stem.position.y = 0.75 * s;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(1.7 * s, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), capMat);
    cap.position.y = 1.4 * s;
    cap.scale.y = 0.62;
    const under = new THREE.Mesh(new THREE.CircleGeometry(1.7 * s, 20), new THREE.MeshStandardMaterial({ color: 0xe9d9b8, roughness: 0.9 }));
    under.rotation.x = Math.PI / 2;
    under.position.y = 1.4 * s;
    g.add(stem, cap, under);
    g.position.set(x, 0, z);
    g.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    scene.add(g);
    const top = 1.4 * s + 1.7 * s * 0.62;
    shrooms.push({ x, z, r: 1.7 * s, top, squash: 0, mesh: g });
    cols.push(cylCol(x, z, 1.7 * s * 0.82, 0, top, { cam: false }));
    return g;
  };
  for (const [sx, sz, ss] of [[-34, -22, 1], [-70, 14, 1.1], [-18, 44, 1], [26, -8, 0.9], [-44, -2, 1.2], [40, 18, 1], [66, -38, 1.1], [-66, 52, 0.9], [8, 50, 1], [-22, -51, 0.9], [-57.5, -10.5, 0.8], [-1.5, -52.5, 1]] as const) shroom(sx, sz, ss);

  for (const [tx, tz, s] of [[-72, -22, 1], [-6, 54, 1.1], [20, 6, 0.9]] as const) {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(2.2 * s, 3.2 * s, 40 * s, 12), std(T.woodDiff, T.woodNor, 2, 6, { color: 0x8a6a4a }));
    trunk.position.set(tx, 20 * s, tz);
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    scene.add(trunk);
    cols.push(cylCol(tx, tz, 3 * s, 0, 40 * s));
    for (let k = 0; k < 5; k++) {
      const c = new THREE.Mesh(blobGeo, new THREE.MeshLambertMaterial({ color: tint.setHSL(0.27 + R() * 0.05, 0.55, 0.27 + R() * 0.1).getHex(), flatShading: true }));
      c.position.set(tx + (R() - 0.5) * 18 * s, (42 + R() * 12) * s, tz + (R() - 0.5) * 18 * s);
      c.scale.setScalar((11 + R() * 6) * s);
      c.castShadow = true;
      scene.add(c);
    }
  }
  const apples: Garden['apples'] = [];
  for (const [ax, az] of [[-68, -17], [-3, 49], [24, 10], [-74, 4]] as const) {
    const m = prop('apple', ax, az, { s: 1.8, col: 'none' });
    apples.push({ x: ax, y: 0.75, z: az, got: false, mesh: m });
  }

  // ------------------------------------------------------------------ sprinkler
  const sprinkler = { x: 12, z: 28, a: 0, model: prop('sprinkler', 12, 28, { s: 1.2, col: 'cyl', cam: false }) };

  // ------------------------------------------------------------------ flower bed and beehive (north-west)
  for (let i = 0; i < 16; i++) {
    const x = -78 + R() * 30;
    const z = -32 + R() * 26;
    const s = 1.2 + R() * 0.6;
    if (i % 3 === 0) prop('fern', x, z, { s, ry: R() * 6.28, col: 'none', only: 'fern_02_' + 'abcd'[i % 4] });
    else if (i % 3 === 1) prop('gazania', x, z, { s: s * 1.4, ry: R() * 6.28, col: 'none', only: 'gazania_' + 'abcdefgh'[(i * 3) % 8] + '_LOD0' });
    else prop('empodium', x, z, { s, ry: R() * 6.28, col: 'none', only: 'empodium_' + 'abcde'[i % 5] + '_LOD0' });
  }
  const stump = prop('stump', -62, -14, { s: 0.6, y: 0.6, col: 'cyl' });
  visibleBox(stump, bb);
  const STUMP_TOP = bb.max.y;
  const hive = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    const r = 2.6 - i * 0.28;
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(r, r + 0.12, 1.0, 20), new THREE.MeshStandardMaterial({ color: i % 2 ? 0xe2b24a : 0xf0c660, roughness: 0.8 }));
    ring.position.y = 0.5 + i * 1.0;
    ring.castShadow = true;
    ring.receiveShadow = true;
    hive.add(ring);
  }
  const hiveHole = new THREE.Mesh(new THREE.CircleGeometry(0.5, 14), new THREE.MeshBasicMaterial({ color: 0x1a0f05 }));
  hiveHole.position.set(0, 0.55, 2.55);
  hive.add(hiveHole);
  const hiveTop = new THREE.Mesh(new THREE.ConeGeometry(1.7, 1.1, 20), new THREE.MeshStandardMaterial({ color: 0xb9862f, roughness: 0.85 }));
  hiveTop.position.y = 5.5;
  hiveTop.castShadow = true;
  hive.add(hiveTop);
  hive.position.set(-62, STUMP_TOP - 0.05, -14);
  scene.add(hive);
  cols.push(cylCol(-62, -14, 2.6, STUMP_TOP, STUMP_TOP + 5.2));
  for (const [rx, rz, ry, s] of [[-58, -6, 0.4, 3.2], [-70, -24, 2.1, 5], [-50, -27, 4, 2.8], [-74, -6, 1, 6]] as const) prop(rx % 2 ? 'rockA' : 'rockB', rx, rz, { ry, s, col: 'cyl', y: -0.2 });

  // ------------------------------------------------------------------ pond (south-west): lily pads, island, reeds
  const water = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshStandardMaterial({ color: 0x2f6f8a, roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.82, envMapIntensity: 2.4 }));
  water.rotation.x = -Math.PI / 2;
  water.position.set(POND.x, 0.06, POND.z);
  water.scale.set(POND.rx, POND.rz, 1);
  water.receiveShadow = true;
  scene.add(water);
  const rim = new THREE.Mesh(new THREE.RingGeometry(0.96, 1.1, 48), std(T.gravelDiff, T.gravelNor, 14, 2, { color: 0xcdbf9f }));
  rim.rotation.x = -Math.PI / 2;
  rim.position.set(POND.x, 0.05, POND.z);
  rim.scale.set(POND.rx, POND.rz, 1);
  rim.receiveShadow = true;
  scene.add(rim);
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + R() * 0.2;
    const x = POND.x + Math.cos(a) * (POND.rx + 0.6);
    const z = POND.z + Math.sin(a) * (POND.rz + 0.6);
    prop(i % 2 ? 'rockA' : 'rockB', x, z, { ry: R() * 6.28, s: (i % 2 ? 0.5 : 1.5) + R() * 0.9, col: 'none', y: -0.15 });
  }
  const reeds = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.06, 0.1, 1, 5).translate(0, 0.5, 0), new THREE.MeshLambertMaterial({ color: 0xffffff }), 70);
  for (let i = 0; i < 70; i++) {
    const a = R() * Math.PI * 2;
    const k = 0.82 + R() * 0.14;
    dummy.position.set(POND.x + Math.cos(a) * POND.rx * k, 0, POND.z + Math.sin(a) * POND.rz * k);
    dummy.rotation.set((R() - 0.5) * 0.2, 0, (R() - 0.5) * 0.2);
    dummy.scale.set(1, 3.5 + R() * 4, 1);
    dummy.updateMatrix();
    reeds.setMatrixAt(i, dummy.matrix);
    reeds.setColorAt(i, tint.setHSL(0.2 + R() * 0.08, 0.45, 0.3 + R() * 0.15));
  }
  scene.add(reeds);
  const island = new THREE.Mesh(new THREE.CylinderGeometry(5, 6.2, 0.9, 24), std(T.grassDiff, T.grassNor, 2, 2, { color: 0xbfe8a8 }));
  island.position.set(POND.x, 0.35, POND.z);
  island.castShadow = island.receiveShadow = true;
  scene.add(island);
  cols.push(cylCol(POND.x, POND.z, 5.4, 0, 0.8, { cam: false }));
  shroom(POND.x + 2.4, POND.z + 1.5, 0.8);
  const padMat = new THREE.MeshStandardMaterial({ color: 0x4f9a3c, roughness: 0.6, side: THREE.DoubleSide });
  const pads: Pad[] = [];
  const padAt = (x: number, z: number, r = 2.7) => {
    const g = new THREE.Group();
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.16, 22, 1, false, 0.5, 5.75), padMat);
    disc.receiveShadow = true;
    disc.castShadow = true;
    g.add(disc);
    if (R() < 0.5) {
      const f = new THREE.Mesh(flowerGeometry(0xff9ecb, 0xffe066, 0.25), flowerMat);
      f.position.y = 0.05;
      f.scale.setScalar(1.6);
      g.add(f);
    }
    g.position.set(x, 0.22, z);
    g.rotation.y = R() * 6.28;
    scene.add(g);
    const col = cylCol(x, z, r * 0.93, -3, 0.3, { cam: false });
    cols.push(col);
    pads.push({ x, z, r, y: 0.3, load: 0, col, mesh: g });
  };
  // a ring of pads from the north shore to the island, and on round the west side
  for (const [dx, dz] of [[1, -16.5], [-1.5, -12.6], [1.6, -8.8], [-9.5, -2], [-13.4, 2.4], [-16.6, -1.2], [9.4, -3], [12.6, 1.2], [15.4, -1.6], [-8.8, 8.2], [-12.4, 11.6]]) padAt(POND.x + dx, POND.z + dz);

  // ------------------------------------------------------------------ vegetable patch (east): cabbages, carrots, bean poles
  const cabbage = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7, flatShading: true }), 64);
  let ci = 0;
  for (let row = 0; row < 5; row++) {
    for (let k = 0; k < 9 && ci < 64; k++) {
      const x = 41 + k * 4.2 + (row % 2) * 0.8;
      const z = -52 + row * 6.5;
      const s = 1.0 + R() * 0.35;
      dummy.position.set(x, 0.62 * s, z);
      dummy.rotation.set(0, R() * 6.28, 0);
      dummy.scale.set(s, s * 0.72, s);
      dummy.updateMatrix();
      cabbage.setMatrixAt(ci, dummy.matrix);
      cabbage.setColorAt(ci, tint.setHSL(0.27 + R() * 0.06, 0.6, 0.27 + R() * 0.1));
      ci++;
      cols.push(cylCol(x, z, 0.95 * s, 0, 1.25 * s, { cam: false }));
    }
  }
  cabbage.castShadow = true;
  cabbage.receiveShadow = true;
  scene.add(cabbage);
  const tops = new THREE.InstancedMesh(new THREE.ConeGeometry(0.5, 1.3, 6).translate(0, 0.65, 0), new THREE.MeshLambertMaterial({ color: 0x3f9a36 }), 60);
  for (let i = 0; i < 60; i++) {
    dummy.position.set(39 + (i % 12) * 3.2, 0, -49 + Math.floor(i / 12) * 6.5 + 3.1);
    dummy.rotation.set(0, R() * 6.28, 0);
    dummy.scale.setScalar(0.8 + R() * 0.5);
    dummy.updateMatrix();
    tops.setMatrixAt(i, dummy.matrix);
  }
  scene.add(tops);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x9a7b4f, roughness: 0.9 });
  for (const [bx, bz] of [[40, -24], [74, -30], [72, -6]] as const) {
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 13, 6), poleMat);
      pole.position.set(bx + Math.cos(a) * 1.5, 6.3, bz + Math.sin(a) * 1.5);
      pole.rotation.set(Math.sin(a) * 0.24, 0, -Math.cos(a) * 0.24);
      pole.castShadow = true;
      scene.add(pole);
    }
    cols.push(cylCol(bx, bz, 1.3, 0, 12.5, { walk: false }));
  }
  // a wheelbarrow-size crate and the watering can mark the way to the gate
  prop('crate', 44, 2, { s: 0.6, ry: 0.3 });
  prop('bucket', 70, 6, { ry: 2, col: 'cyl' });

  // ------------------------------------------------------------------ collectibles: crumbs and the three golden acorns
  const crumbDefs: Array<[number, number, number]> = [
    [-10, 0, -50], [-16, 0, -46], [-22, 0, -50.5], [-28, 0, -42], [-36, 0, -39], [-46, 0, -40], [-52, 0, -36],
    [-6, 0, -30], [-14, 0, -22], [-20, 0, -14], [-26, 0, -6], [-34, 2.9, -22], [-30, 0, 8], [-22, 0, 16], [-10, 0, 22],
    [2, 0, 30], [12, 0, 36], [22, 0, 30], [28, 0, 18], [30, 0, 4], [26, 2.7, -8], [20, 0, -14], [10, 0, -22], [2, 0, -30],
    [-40, 0, 30], [-30, 0, 40], [-22, 0, 52], [-10, 0, 56], [6, 0, 58], [-60, 0, 10], [-70, 2.9, 14], [-66, 0, 24],
    [-52, 0.3, 19.5], [-53.5, 0.3, 23.4], [-50.4, 0.3, 27.2], [-52, 0.8, 36], [-61.5, 0.3, 34], [-65.4, 0.3, 38.4], [-68.6, 0.3, 34.8],
    [-72, 0.3, 40], [-64, 0, 14], [-52, 0, -2], [-58, 0, -10], [-66, 0, -20], [-56, 0, -26], [-62, STUMP_TOP + 5.3, -14], [-22, 6.3, -55.5],
    [40, 0, 24], [48, 0, 34], [66, 0, 46], [50, 0, 52], [40, 0, 48], [42, 0, -4], [50, 0, -10], [58, 0, -4], [66, 0, -14], [40, 12.5, -24],
  ];
  const crumbs = crumbDefs.map(([x, y, z]) => ({ x, y: y + 0.45, z, got: false }));
  const crumbMesh = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.2, 0.2, 0.15, 3),
    new THREE.MeshStandardMaterial({ color: 0xffc83a, roughness: 0.45, emissive: 0x8a5200, emissiveIntensity: 0.9 }),
    crumbs.length,
  );
  crumbMesh.frustumCulled = false;
  scene.add(crumbMesh);
  const glowPos = new Float32Array(crumbs.length * 3);
  const glowGeo = new THREE.BufferGeometry();
  glowGeo.setAttribute('position', new THREE.BufferAttribute(glowPos, 3));
  const crumbGlow = new THREE.Points(glowGeo, new THREE.PointsMaterial({ map: glowTexture(255, 205, 90), size: 1.5, sizeAttenuation: true, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  crumbGlow.frustumCulled = false;
  crumbGlow.renderOrder = 5;
  scene.add(crumbGlow);

  const acorns: THREE.Group[] = [];
  for (const [ax, az] of [[-10, 5], [-55, -8], [POND.x - 1.2, POND.z - 0.6]] as const) {
    const a = acornModel();
    a.position.set(ax, 1.6, az);
    a.visible = false;
    scene.add(a);
    acorns.push(a);
  }
  const arenas: Arena[] = [
    { id: 'lawn', name: 'the lawn', x: -10, z: 5, r: 24, ring: null as unknown as THREE.Mesh },
    { id: 'hive', name: 'the beehive', x: -55, z: -8, r: 17, ring: null as unknown as THREE.Mesh },
    { id: 'pond', name: 'the pond', x: POND.x, z: POND.z, r: 12, ring: null as unknown as THREE.Mesh },
  ];
  for (const a of arenas) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(a.r - 0.5, a.r, 72), new THREE.MeshBasicMaterial({ color: 0xffd35a, transparent: true, opacity: 0.6, depthWrite: false, fog: false, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(a.x, a.r > 20 ? 0.12 : 0.95, a.z);
    ring.visible = false;
    scene.add(ring);
    a.ring = ring;
  }

  // ------------------------------------------------------------------ the wheel
  const wheel = new THREE.Group();
  wheel.rotation.order = 'YXZ';
  const wheelSpin = new THREE.Group();
  const cheese = new THREE.Mesh(cheeseGeometry(WHEEL_R, 0.34), new THREE.MeshStandardMaterial({ map: cheeseTexture(), roughness: 0.42 }));
  cheese.rotation.z = Math.PI / 2;
  cheese.castShadow = true;
  wheelSpin.add(cheese);
  wheel.add(wheelSpin);
  wheel.visible = false;
  scene.add(wheel);

  const garden: Garden = {
    scene, cols, sun, hemi, playerLight, wheel, wheelSpin, shrooms, pads, apples, sprinkler, gate: { x: GATE_X, z: z1, open: 0, col: gateCol, left: gateLeft, right: gateRight },
    arenas, acorns, crumbs, start: { x: -10, z: -55, heading: 0 },
    player: { x: 0, y: 0, z: 0 }, water: null as unknown as PuffsLike,
    setSunTarget,
    collect(i) {
      crumbs[i].got = true;
    },
    setPad(p, y) {
      p.y = y;
      p.col.y1 = p.col.y1b = y;
      p.mesh.position.y = y - 0.08;
    },
    resetProps() {
      for (const c of crumbs) c.got = false;
      for (const a of apples) {
        a.got = false;
        a.mesh.visible = true;
      }
      for (const a of acorns) a.visible = false;
      for (const a of arenas) a.ring.visible = false;
      for (const p of pads) {
        p.load = 0;
        garden.setPad(p, 0.3);
      }
      gateCol.on = true;
      garden.gate.open = 0;
      wheel.visible = false;
      wheel.scale.setScalar(1);
    },
    update(dt, t) {
      for (let i = 0; i < crumbs.length; i++) {
        const c = crumbs[i];
        const y = c.got ? -60 : c.y + Math.sin(t * 2.2 + i * 1.3) * 0.08;
        dummy.position.set(c.x, y, c.z);
        dummy.rotation.set(0.5, t * 1.8 + i, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        crumbMesh.setMatrixAt(i, dummy.matrix);
        glowPos[i * 3] = c.x;
        glowPos[i * 3 + 1] = y;
        glowPos[i * 3 + 2] = c.z;
      }
      crumbMesh.instanceMatrix.needsUpdate = true;
      glowGeo.attributes.position.needsUpdate = true;
      for (const a of acorns) if (a.visible) {
        a.rotation.y = t * 1.6;
        a.position.y = (a.position.x === POND.x - 1.2 ? 2.2 : 1.6) + Math.sin(t * 2.4) * 0.25;
      }
      for (const s of shrooms) {
        s.squash = Math.max(0, s.squash - dt * 3.2);
        s.mesh.scale.set(1 + s.squash * 0.25, 1 - s.squash * 0.45, 1 + s.squash * 0.25);
      }
      // lily pads: they sag, then sink, then slowly rise again
      const pl = garden.player;
      for (const p of pads) {
        const on = Math.hypot(pl.x - p.x, pl.z - p.z) < p.r * 0.95 && Math.abs(pl.y - p.y) < 0.2;
        if (p.y > 0.05) {
          p.load = on ? p.load + dt : Math.max(0, p.load - dt * 0.6);
          const sag = on ? Math.min(0.12, p.load * 0.25) : 0;
          if (p.load > 1.1) p.load = 1.1;
          garden.setPad(p, 0.3 - sag - (p.load > 0.9 ? (p.load - 0.9) * 10 : 0));
        } else if (!on) {
          p.load = Math.max(0, p.load - dt * 0.5);
          garden.setPad(p, Math.min(0.3, p.y + dt * 0.6));
        }
      }
      // sprinkler: two jets sweep round; they shove whatever they touch
      const sp = garden.sprinkler;
      sp.a += dt * 1.5;
      sp.model.rotation.y = sp.a;
      if (garden.water) {
        for (const side of [0, Math.PI]) {
          const a = sp.a + side;
          for (let k = 0; k < 2; k++) {
            const v = 11 + Math.random() * 2;
            garden.water.emit(sp.x + Math.cos(a) * 1.2, 1.2, sp.z + Math.sin(a) * 1.2, Math.cos(a) * v, 6.5 + Math.random(), Math.sin(a) * v, 1.05, 0.75, 0.9, 1.0);
          }
        }
        garden.water.update(dt);
      }
      // gate swings open
      const g = garden.gate;
      if (g.open > 0 && g.open < 1) g.open = Math.min(1, g.open + dt * 0.7);
      const o = sstep(0, 1, g.open);
      g.left.rotation.y = -o * 1.75;
      g.right.rotation.y = o * 1.75;
      water.material.opacity = 0.8 + Math.sin(t * 1.3) * 0.03;
    },
  };
  garden.resetProps();
  garden.update(0, 0);
  return garden;
}
