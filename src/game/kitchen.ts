import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Assets, ModelId } from './assets';
import { boxCol, cylCol, type Collider, type ColOpts } from './physics';
import { cheeseGeometry, cheeseTexture, glowTexture, holeTexture, shaftTexture } from './fx';
import { tileBox, WHEEL_R } from './world';

/** Chapter 2. 1 unit = 10 cm: a 4 m x 3.2 m kitchen with a 2.5 m ceiling. */
export const KROOM = { x0: -20, x1: 20, z0: -16, z1: 16, h: 25 };
const CY = 8.6; // worktop height (matches the real stove model)
const CZ = -10; // front edge of the worktops
const TABLE_Y = 8.0;
const SY = 8.5; // the stove's hot plates sit just below its rim
const SHELF_A = 14.6;
const HOOD_Y = 16.4;
const TRANSOM = 17;

export interface Crumb {
  x: number;
  y: number;
  z: number;
  got: boolean;
}
export interface Checkpoint {
  x: number;
  y: number;
  z: number;
  r: number;
  yaw: number; // camera yaw to restore on respawn
  name: string;
}
export interface HotPlate {
  x: number;
  y: number;
  z: number;
  r: number;
  phase: number;
  heat: number;
  hot: boolean;
}

export interface Kitchen {
  scene: THREE.Scene;
  cols: Collider[];
  start: { x: number; z: number; heading: number };
  hole: { x: number; z: number };
  playerLight: THREE.PointLight;
  sun: THREE.SpotLight;
  fill: THREE.PointLight;
  hemi: THREE.HemisphereLight;
  sunPos: THREE.Vector3;
  sunDir: THREE.Vector3;
  wheel: THREE.Group;
  wheelSpin: THREE.Group;
  crumbs: Crumb[];
  cps: Checkpoint[];
  plates: HotPlate[];
  toaster: { x: number; z: number; hw: number; hd: number; y: number };
  goal: { x0: number; x1: number; y: number; z: number };
  windowPos: THREE.Vector3;
  bowl: { x: number; z: number };
  collect(i: number): void;
  pop(): void;
  resetProps(): void;
  update(dt: number, t: number): void;
}

const sstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Bright procedural environment: sky through the window, warm walls, terracotta floor. */
function kitchenEnv(renderer: THREE.WebGLRenderer): THREE.Texture {
  const s = new THREE.Scene();
  const geo = new THREE.SphereGeometry(40, 32, 20);
  const p = geo.attributes.position;
  const col = new Float32Array(p.count * 3);
  const win = new THREE.Vector3(0.25, 0.45, -0.85).normalize();
  const d = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    d.set(p.getX(i), p.getY(i), p.getZ(i)).normalize();
    const up = sstep(-0.5, 0.6, d.y);
    const w = Math.pow(Math.max(0, d.dot(win)), 6) * 4.5;
    col[i * 3] = 0.32 + up * 0.38 + w * 1.0;
    col[i * 3 + 1] = 0.2 + up * 0.42 + w * 1.02;
    col[i * 3 + 2] = 0.12 + up * 0.4 + w * 1.1;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  s.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(s, 0.04);
  pm.dispose();
  geo.dispose();
  return rt.texture;
}

/** Sunlight "cookie": the kitchen window's panes, projected by the sun spot-light. */
function sunCookie(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d')!;
  x.fillStyle = '#000';
  x.fillRect(0, 0, 256, 256);
  const w = 132;
  const h = 118;
  const x0 = (256 - w) / 2;
  const y0 = (256 - h) / 2;
  x.fillStyle = '#fff';
  x.fillRect(x0, y0, w, h);
  x.fillStyle = '#000';
  x.fillRect(x0 + w / 3 - 3, y0, 6, h);
  x.fillRect(x0 + (2 * w) / 3 - 3, y0, 6, h);
  x.fillRect(x0, y0 + h * 0.44 - 4, w, 8);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildKitchen(assets: Assets, renderer: THREE.WebGLRenderer): Kitchen {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xe6d8c0);
  scene.fog = new THREE.FogExp2(0xeadcc4, 0.0035);
  scene.environment = kitchenEnv(renderer);
  scene.environmentIntensity = 0.5;

  const cols: Collider[] = [];
  const T = assets.tex;
  const { x0, x1, z0, z1, h: H } = KROOM;
  const WX = x1 - x0;
  const WZ = z1 - z0;

  // ------------------------------------------------------------------ materials
  const std = (diff: THREE.Texture, nor: THREE.Texture | null, arm: THREE.Texture | null, rx: number, ry: number, extra: THREE.MeshStandardMaterialParameters = {}) => {
    const r = (t: THREE.Texture) => {
      const c = t.clone();
      c.repeat.set(rx, ry);
      c.needsUpdate = true;
      return c;
    };
    const m = new THREE.MeshStandardMaterial({ map: r(diff), roughness: 1, metalness: 0, ...extra });
    if (nor) m.normalMap = r(nor);
    if (arm) {
      const a = r(arm);
      m.roughnessMap = a;
      m.aoMap = a;
    }
    return m;
  };
  const mCab = std(T.paintDiff, T.paintNor, null, 1, 1, { color: 0xd9efe6, roughness: 0.75 });
  const mCab2 = std(T.paintDiff, T.paintNor, null, 1, 1, { color: 0xf2fff8, roughness: 0.7 });
  const mOak = std(T.oakDiff, T.oakNor, null, 1, 1, { color: 0xf0d9b6, roughness: 0.55 });
  const mTile = std(T.wtileDiff, T.wtileNor, null, 1, 1, { roughness: 0.3 });
  const mWhite = new THREE.MeshStandardMaterial({ color: 0xf1ece2, roughness: 0.55 });
  const mDark = new THREE.MeshStandardMaterial({ color: 0x1b1a19, roughness: 0.7 });
  const mChrome = new THREE.MeshStandardMaterial({ color: 0xd9dcdf, roughness: 0.2, metalness: 1, envMapIntensity: 1.1 });
  const mSteel = new THREE.MeshStandardMaterial({ color: 0xbfc3c6, roughness: 0.38, metalness: 0.9, envMapIntensity: 1.3 });
  const mEnamel = new THREE.MeshStandardMaterial({ color: 0xe8dfc8, roughness: 0.28, metalness: 0.05, envMapIntensity: 1.2 });
  const mBrass = new THREE.MeshStandardMaterial({ color: 0xc9a14a, roughness: 0.3, metalness: 1 });

  const box = (
    xa: number, xb: number, ya: number, yb: number, za: number, zb: number, mat: THREE.Material,
    o: { col?: boolean | ColOpts; grain?: 'x' | 'y' | 'z'; s?: number; cast?: boolean } = {},
  ) => {
    const m = new THREE.Mesh(tileBox(xb - xa, yb - ya, zb - za, o.grain ?? 'y', o.s ?? 6), mat);
    m.position.set((xa + xb) / 2, (ya + yb) / 2, (za + zb) / 2);
    m.castShadow = o.cast ?? true;
    m.receiveShadow = true;
    scene.add(m);
    if (o.col) cols.push(boxCol((xa + xb) / 2, (za + zb) / 2, xb - xa, zb - za, ya, yb, 0, typeof o.col === 'object' ? o.col : {}));
    return m;
  };
  const cyl = (x: number, y: number, z: number, r: number, h: number, mat: THREE.Material, seg = 20, rTop = r) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, r, h, seg), mat);
    m.position.set(x, y + h / 2, z);
    m.castShadow = true;
    m.receiveShadow = true;
    scene.add(m);
    return m;
  };
  const spawn = (id: ModelId, x: number, y: number, z: number, o: { ry?: number; rx?: number; rz?: number; s?: number | [number, number, number] } = {}) => {
    const g = assets.models[id].clone(true);
    g.rotation.order = 'YXZ';
    g.position.set(x, y, z);
    g.rotation.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
    if (typeof o.s === 'number') g.scale.setScalar(o.s);
    else if (o.s) g.scale.set(o.s[0], o.s[1], o.s[2]);
    scene.add(g);
    return g;
  };

  // ------------------------------------------------------------------ shell
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(WX, WZ), std(T.tileDiff, T.tileNor, T.tileArm, WX / 9, WZ / 9, { color: 0xffe9d9 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  const wallMat = (len: number) => std(T.plasterDiff, T.plasterNor, null, len / 14, H / 14, { color: 0xf3e2bf, roughness: 0.9 });
  const wall = (len: number, rotY: number, px: number, pz: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(len, H), wallMat(len));
    m.rotation.y = rotY;
    m.position.set(px, H / 2, pz);
    m.receiveShadow = true;
    scene.add(m);
  };
  wall(WX, 0, 0, z0);
  wall(WX, Math.PI, 0, z1);
  wall(WZ, Math.PI / 2, x0, 0);
  wall(WZ, -Math.PI / 2, x1, 0);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(WX, WZ), new THREE.MeshStandardMaterial({ color: 0xf6f0e4, roughness: 0.95 }));
  ceil.rotation.x = Math.PI / 2;
  ceil.position.y = H;
  scene.add(ceil);
  // skirting boards
  box(x0, x1, 0, 1.0, z1 - 0.18, z1, mWhite, { cast: false });
  box(x1 - 0.18, x1, 0, 1.0, z0, z1, mWhite, { cast: false });
  box(x0, x0 + 0.18, 0, 1.0, -9.6, 8.9, mWhite, { cast: false });
  box(x0, x0 + 0.18, 0, 1.0, 11.1, z1, mWhite, { cast: false });
  box(x0, x0 + 0.18, 1.0, 1.25, 8.9, 11.1, mWhite, { cast: false });
  // the mouse hole we came out of
  const hole = { x: x0, z: 10 };
  const holeM = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 2.1), new THREE.MeshBasicMaterial({ map: holeTexture(), transparent: true, depthWrite: false, color: 0x55504a }));
  holeM.rotation.y = Math.PI / 2;
  holeM.position.set(x0 + 0.05, 1.05, hole.z);
  holeM.renderOrder = 2;
  scene.add(holeM);

  // ------------------------------------------------------------------ lights
  const hemi = new THREE.HemisphereLight(0xdcebff, 0x9a6a48, 1.05);
  scene.add(hemi);
  const windowPos = new THREE.Vector3(10, 16.6, z0);
  const sunHit = new THREE.Vector3(3.5, 0, 4);
  const sunDir = sunHit.clone().sub(windowPos).normalize();
  const sunPos = windowPos.clone().addScaledVector(sunDir, -30);
  const sun = new THREE.SpotLight(0xffe0ae, 8.5, 0, 0.27, 0.08, 0);
  sun.position.copy(sunPos);
  sun.target.position.copy(sunHit);
  sun.map = sunCookie();
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.near = 22;
  sun.shadow.camera.far = 80;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.07;
  scene.add(sun, sun.target);
  const fill = new THREE.PointLight(0xfff0d8, 330, 70, 2);
  fill.position.set(2, 20, 3);
  scene.add(fill);
  const playerLight = new THREE.PointLight(0xfff4e2, 1.2, 6, 1.5);
  scene.add(playerLight);

  // fake volumetric sun shafts
  const sideV = new THREE.Vector3().crossVectors(sunDir, new THREE.Vector3(0, 1, 0)).normalize();
  const upV = new THREE.Vector3().crossVectors(sideV, sunDir).normalize();
  const shaftMat = new THREE.MeshBasicMaterial({ map: shaftTexture(), transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  shaftMat.color.setRGB(1.35, 1.0, 0.62);
  const shaft = (u: THREE.Vector3, w0: number, w1: number) => {
    const a = windowPos.clone().addScaledVector(u, -w0);
    const b = windowPos.clone().addScaledVector(u, w0);
    const c = sunHit.clone().addScaledVector(u, w1);
    const d = sunHit.clone().addScaledVector(u, -w1);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, d.x, d.y, d.z], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0], 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const m = new THREE.Mesh(g, shaftMat);
    m.renderOrder = 4;
    scene.add(m);
  };
  shaft(sideV, 4.3, 5.2);
  shaft(upV, 3.6, 4.4);
  shaft(sideV.clone().add(upV).normalize(), 4, 4.8);
  shaft(sideV.clone().sub(upV).normalize(), 4, 4.8);

  // ------------------------------------------------------------------ worktops & cabinets (north wall)
  const cabinet = (xa: number, xb: number, top = true) => {
    box(xa, xb, 0, 1.0, z0, CZ - 0.9, mDark, { cast: false });
    box(xa, xb, 1.0, top ? CY - 0.4 : 6.3, z0, CZ - 0.3, mCab, { grain: 'x' });
    const n = Math.max(1, Math.round((xb - xa) / 3.4));
    const w = (xb - xa) / n;
    for (let i = 0; i < n; i++) {
      const cx = xa + w * (i + 0.5);
      box(cx - w / 2 + 0.22, cx + w / 2 - 0.22, 1.5, 6.2, CZ - 0.3, CZ - 0.16, mCab2, { grain: 'x', cast: false });
      box(cx - w / 2 + 0.22, cx + w / 2 - 0.22, 6.55, CY - 0.75, CZ - 0.3, CZ - 0.16, mCab2, { grain: 'z', cast: false });
      for (const [kx, ky] of [[cx + (i % 2 ? -1 : 1) * (w / 2 - 0.75), 5.3], [cx, 7.2]]) {
        const k = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), mBrass);
        k.position.set(kx, ky, CZ - 0.02);
        scene.add(k);
      }
    }
    if (top) {
      box(xa, xb, CY - 0.4, CY, z0, CZ, mOak, { grain: 'x', s: 7 });
      cols.push(boxCol((xa + xb) / 2, (z0 + CZ) / 2, xb - xa, CZ - z0, 0, CY));
    }
  };
  cabinet(-13.5, -6); // A: toaster
  cabinet(-1, 6); // B: chopping board
  cabinet(14, 20); // C: kettle
  cabinet(6, 14, false); // sink unit
  // tiled splash-back
  box(-13.5, x1, CY, 13.2, z0, z0 + 0.12, mTile, { grain: 'y', s: 5, cast: false });

  // --- sink: worktop strips around a steel basin
  const BX0 = 7.2;
  const BX1 = 12.8;
  const BZ0 = -15;
  const BZ1 = -11.3;
  const BY = 6.4;
  box(6, BX0, 6.3, CY - 0.4, z0, CZ - 0.3, mCab, { grain: 'x' });
  box(BX1, 14, 6.3, CY - 0.4, z0, CZ - 0.3, mCab, { grain: 'x' });
  box(BX0, BX1, 6.3, CY - 0.4, BZ1 + 0.02, CZ - 0.3, mCab, { grain: 'x' });
  box(6, BX0, CY - 0.4, CY, z0, CZ, mOak, { grain: 'x', s: 7 });
  box(BX1, 14, CY - 0.4, CY, z0, CZ, mOak, { grain: 'x', s: 7 });
  box(BX0, BX1, CY - 0.4, CY, BZ1, CZ, mOak, { grain: 'x', s: 7 });
  box(BX0, BX1, CY - 0.4, CY, z0, BZ0, mOak, { grain: 'x', s: 7 });
  cols.push(boxCol(6.6, -13, 1.2, 6, 0, CY), boxCol(13.4, -13, 1.2, 6, 0, CY));
  cols.push(boxCol(10, (BZ1 + CZ) / 2, BX1 - BX0, CZ - BZ1, 0, CY), boxCol(10, (z0 + BZ0) / 2, BX1 - BX0, BZ0 - z0, 0, CY));
  cols.push(boxCol(10, (BZ0 + BZ1) / 2, BX1 - BX0, BZ1 - BZ0, 0, BY, 0, { cam: false }));
  const basin = new THREE.Mesh(new THREE.BoxGeometry(BX1 - BX0, CY - BY, BZ1 - BZ0), new THREE.MeshStandardMaterial({ color: 0xc9cdd0, roughness: 0.3, metalness: 0.9, side: THREE.BackSide, envMapIntensity: 1.2 }));
  basin.position.set(10, (CY + BY) / 2 - 0.01, (BZ0 + BZ1) / 2);
  basin.receiveShadow = true;
  scene.add(basin);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(BX1 - BX0, BZ1 - BZ0), new THREE.MeshStandardMaterial({ color: 0x6f9aa6, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.55, envMapIntensity: 2.2 }));
  water.rotation.x = -Math.PI / 2;
  water.position.set(10, BY + 0.35, (BZ0 + BZ1) / 2);
  scene.add(water);
  // tap
  const tapCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(10, CY, -15.5), new THREE.Vector3(10, CY + 2.9, -15.5), new THREE.Vector3(10, CY + 3.7, -15.0),
    new THREE.Vector3(10, CY + 3.6, -14.1), new THREE.Vector3(10, CY + 2.9, -13.7),
  ]);
  const tap = new THREE.Mesh(new THREE.TubeGeometry(tapCurve, 28, 0.17, 10), mChrome);
  tap.castShadow = true;
  scene.add(tap);
  cyl(10, CY, -15.5, 0.36, 0.5, mChrome);
  for (const sx of [-1, 1]) {
    cyl(10 + sx * 1.1, CY, -15.5, 0.2, 0.7, mChrome);
    cyl(10 + sx * 1.1, CY + 0.7, -15.5, 0.34, 0.22, mChrome, 6);
  }
  cols.push(cylCol(10, -15.5, 0.4, CY, CY + 3.6, { walk: false, cam: false }));
  // sponge + washing-up liquid
  box(13.0, 13.9, CY, CY + 0.32, -14.6, -13.2, new THREE.MeshStandardMaterial({ color: 0xf0c53a, roughness: 1 }), { col: { cam: false } });
  box(13.0, 13.9, CY + 0.32, CY + 0.46, -14.6, -13.2, new THREE.MeshStandardMaterial({ color: 0x3c8f4a, roughness: 1 }));
  cyl(6.7, CY, -15.1, 0.42, 1.7, new THREE.MeshStandardMaterial({ color: 0x4fb35a, roughness: 0.25, transparent: true, opacity: 0.85 }), 14, 0.34);
  cyl(6.7, CY + 1.7, -15.1, 0.14, 0.4, mWhite, 10);
  cols.push(cylCol(6.7, -15.1, 0.45, CY, CY + 2.1, { cam: false }));

  // --- fridge (west end)
  const fridge = new THREE.Mesh(new RoundedBoxGeometry(6.4, 18, 6.3, 4, 0.55), mEnamel);
  fridge.position.set(-16.75, 9, -12.8);
  fridge.castShadow = fridge.receiveShadow = true;
  scene.add(fridge);
  box(-19.4, -14.1, 11.9, 12.0, -9.67, -9.63, mDark, { cast: false });
  for (const [ya, yb] of [[7.4, 11.2], [12.7, 15.2]]) {
    const hnd = new THREE.Mesh(new RoundedBoxGeometry(0.34, yb - ya, 0.42, 3, 0.15), mChrome);
    hnd.position.set(-14.5, (ya + yb) / 2, -9.45);
    hnd.castShadow = true;
    scene.add(hnd);
  }
  for (const [nx, ny, c, rz] of [[-17.6, 14.6, 0xfff7c9, 0.08], [-16.2, 13.9, 0xffd3d3, -0.12], [-18.2, 9.6, 0xd6f0ff, 0.05]] as const) {
    const note = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.3), new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 }));
    note.position.set(nx, ny, -9.63);
    note.rotation.z = rz;
    scene.add(note);
  }
  cols.push(boxCol(-16.75, -12.8, 6.5, 6.4, 0, 18));
  // …watched over by a cat (only a statue. Probably.)
  spawn('cat', -16.6, 18, -11.6, { s: 1.5 });
  cols.push(cylCol(-16.6, -12, 1.3, 18, 22, { cam: false }));

  // --- stove (real model), with two pulsing hot plates
  const STX = -3.5;
  const STZ = -13;
  spawn('stove', STX, 0, STZ);
  cols.push(boxCol(STX, STZ, 5, 6, 0, SY));
  const plateDefs: Array<[number, number, number, number]> = [[-1.1, 1.3, 0, 0.92], [1.1, 1.3, 2.3, 0.68]];
  const plates: HotPlate[] = [];
  const plateGlow: THREE.Mesh[] = [];
  for (const [px, pz, phase, pr] of plateDefs) {
    plates.push({ x: STX + px, y: SY, z: STZ + pz, r: pr, phase, heat: 0, hot: false });
    const g = new THREE.Mesh(new THREE.CircleGeometry(pr, 28), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, fog: false }));
    (g.material as THREE.MeshBasicMaterial).color.setRGB(2.6, 0.32, 0.06);
    g.rotation.x = -Math.PI / 2;
    g.position.set(STX + px, SY + 0.03, STZ + pz);
    g.renderOrder = 3;
    scene.add(g);
    plateGlow.push(g);
  }
  const heatLight = new THREE.PointLight(0xff4a1a, 0, 7, 2);
  heatLight.position.set(STX, CY + 1.2, STZ + 1.2);
  scene.add(heatLight);
  spawn('pot', STX - 1.1, SY, STZ - 0.85, { s: 1.05, ry: 0.4 });
  cols.push(cylCol(STX - 1.1, STZ - 0.85, 1.0, SY, SY + 1.85, { cam: false }));
  spawn('pan', STX + 1.15, SY, STZ - 0.85, { ry: -Math.PI / 2 - 0.9 });
  cols.push(cylCol(STX + 1.15, STZ - 0.85, 0.98, SY, SY + 0.52, { cam: false }));
  // tea-towel on the oven door
  const towelGeo = new THREE.PlaneGeometry(2.3, 3.6, 8, 10);
  const tp = towelGeo.attributes.position;
  for (let i = 0; i < tp.count; i++) tp.setZ(i, Math.sin(tp.getX(i) * 3.2) * 0.07 + (1.8 - tp.getY(i)) * 0.03);
  towelGeo.computeVertexNormals();
  const towelTex = T.ginghamDiff.clone();
  towelTex.repeat.set(1.4, 2.2);
  towelTex.needsUpdate = true;
  const towel = new THREE.Mesh(towelGeo, new THREE.MeshStandardMaterial({ map: towelTex, roughness: 1, side: THREE.DoubleSide, color: 0xffe0e0 }));
  towel.position.set(STX + 0.4, 5.0, STZ + 3.56);
  towel.castShadow = true;
  scene.add(towel);
  // extractor hood
  box(-6.2, -1, HOOD_Y - 2, HOOD_Y, z0, -11, mSteel, { col: true });
  box(-4.7, -2.4, HOOD_Y, H, z0, -13.6, mSteel, { col: true });

  // --- shelves
  const shelf = (xa: number, xb: number, y: number, depth: number) => {
    box(xa, xb, y - 0.4, y, z0, z0 + depth, mOak, { grain: 'x', s: 7, col: true });
    for (const bx of [xa + 0.8, xb - 0.8]) box(bx - 0.15, bx + 0.15, y - 1.6, y - 0.4, z0, z0 + depth * 0.7, mWhite, { cast: false });
  };
  shelf(-13.4, -6.4, SHELF_A, 2.8); // above the toaster
  shelf(-0.8, 4.9, 14.0, 2.6); // jar shelf
  spawn('pantry', -9.9, SHELF_A, -15.25);
  cols.push(boxCol(-10.1, -15.25, 5.3, 1.15, SHELF_A, SHELF_A + 2.4, 0, { cam: false, walk: false }));
  // storage jars: stepping stones
  const jarGlass = new THREE.MeshStandardMaterial({ color: 0xe9f3f1, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.32, envMapIntensity: 2, depthWrite: false });
  const jar = (x: number, z: number, y: number, h: number, fillCol: number) => {
    cyl(x, y + 0.04, z, 0.7, h * 0.62, new THREE.MeshStandardMaterial({ color: fillCol, roughness: 0.9 }), 18);
    const g = cyl(x, y, z, 0.8, h - 0.3, jarGlass, 20);
    g.castShadow = false;
    g.renderOrder = 2;
    cyl(x, y + h - 0.3, z, 0.86, 0.3, mOak, 20);
    cols.push(cylCol(x, z, 0.86, y, y + h, { cam: false }));
  };
  jar(1.0, -14.7, 14.0, 2.0, 0xd9b36a); // pasta
  jar(3.2, -14.7, 14.0, 2.4, 0x7a3b22); // beans

  // --- window above the sink, with a plant shelf across it (as in the reference photo)
  const WXA = 5.5;
  const WXB = 14.5;
  const WYA = 11.6;
  const WYB = 21.6;
  const viewTex = T.gardenDiff.clone();
  viewTex.wrapS = viewTex.wrapT = THREE.ClampToEdgeWrapping;
  viewTex.needsUpdate = true;
  const view = new THREE.Mesh(new THREE.PlaneGeometry(WXB - WXA, WYB - WYA), new THREE.MeshBasicMaterial({ map: viewTex, fog: false }));
  (view.material as THREE.MeshBasicMaterial).color.setRGB(1.9, 1.85, 1.7);
  view.position.set((WXA + WXB) / 2, (WYA + WYB) / 2, z0 + 0.04);
  scene.add(view);
  const glassMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.03, metalness: 0, transparent: true, opacity: 0.1, envMapIntensity: 1.5, depthWrite: false });
  const frameBox = (xa: number, xb: number, ya: number, yb: number, d = 0.55) => box(xa, xb, ya, yb, z0, z0 + d, mWhite, { cast: false });
  frameBox(WXA - 0.5, WXB + 0.5, WYB, WYB + 0.6);
  frameBox(WXA - 0.5, WXA, WYA, WYB);
  frameBox(WXB, WXB + 0.5, WYA, WYB);
  frameBox(8.35, 8.65, WYA, WYB, 0.4);
  frameBox(11.35, 11.65, WYA, WYB, 0.4);
  box(WXA - 0.7, WXB + 0.7, WYA - 0.4, WYA, z0, z0 + 1.3, mWhite, { col: { cam: false } }); // sill
  for (const [xa, xb, ya, yb] of [[WXA, 8.35, WYA, TRANSOM - 0.4], [8.65, 11.35, WYA, TRANSOM - 0.4], [11.65, WXB, WYA, TRANSOM - 0.4], [WXA, 8.35, TRANSOM, WYB], [11.65, WXB, TRANSOM, WYB]]) {
    const g = new THREE.Mesh(new THREE.PlaneGeometry(xb - xa, yb - ya), glassMat);
    g.position.set((xa + xb) / 2, (ya + yb) / 2, z0 + 0.2);
    g.renderOrder = 2;
    scene.add(g);
  }
  // the open top-light: a sash tilted into the room
  const sash = new THREE.Group();
  const sw = 2.7;
  const sh = WYB - TRANSOM;
  const sg = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), glassMat);
  sg.position.y = -sh / 2;
  sash.add(sg);
  for (const [w, h, px, py] of [[sw, 0.22, 0, -0.11], [sw, 0.22, 0, -sh + 0.11], [0.22, sh, -sw / 2 + 0.11, -sh / 2], [0.22, sh, sw / 2 - 0.11, -sh / 2]]) {
    const f = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.2), mWhite);
    f.position.set(px, py, 0);
    f.castShadow = true;
    sash.add(f);
  }
  sash.position.set(10, WYB, z0 + 0.3);
  sash.rotation.x = -0.6; // hinged at the top, swung into the room
  scene.add(sash);
  shelf(4.8, 15.2, TRANSOM, 2.1);
  spawn('plant', 13.4, TRANSOM, -15.1, { s: 0.75 });
  cols.push(cylCol(13.4, -15.1, 0.66, TRANSOM, TRANSOM + 1.4, { cam: false }));
  spawn('vase', 14.6, TRANSOM, -15.2, { s: 0.42 });
  spawn('plant', 6.6, WYA, -15.3, { s: 0.9, ry: 1 });
  spawn('onion', 12.9, WYA, -15.3, { s: 1.2 });
  const winGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(255, 236, 200), blending: THREE.AdditiveBlending, depthWrite: false, fog: false, opacity: 0.3 }));
  winGlow.scale.set(22, 18, 1);
  winGlow.position.set(10, 16.8, z0 + 0.8);
  scene.add(winGlow);
  // a breath of wind marks the way out
  const goal = { x0: 8.8, x1: 11.2, y: TRANSOM, z: -14.2 };

  // --- the toaster: a launch pad
  const TX = -10.4;
  const TZ = -12.0;
  const toaster = { x: TX, z: TZ, hw: 1.7, hd: 0.85, y: CY + 2.0 };
  const tBody = new THREE.Mesh(new RoundedBoxGeometry(3.4, 1.86, 1.7, 4, 0.36), mChrome);
  tBody.position.set(TX, CY + 1.07, TZ);
  tBody.castShadow = tBody.receiveShadow = true;
  scene.add(tBody);
  box(TX - 1.62, TX + 1.62, CY, CY + 0.16, TZ - 0.8, TZ + 0.8, mDark, { cast: false });
  for (const sz of [-0.36, 0.36]) box(TX - 1.25, TX + 1.25, CY + 1.99, CY + 2.012, TZ + sz - 0.16, TZ + sz + 0.16, mDark, { cast: false });
  const lever = box(TX + 1.7, TX + 1.92, CY + 1.2, CY + 1.42, TZ - 0.22, TZ + 0.22, mDark, { cast: false });
  const breadMat = new THREE.MeshStandardMaterial({ color: 0xc98c45, roughness: 0.95 });
  const bread: THREE.Mesh[] = [];
  for (const sz of [-0.36, 0.36]) {
    const b = new THREE.Mesh(new RoundedBoxGeometry(2.2, 1.9, 0.24, 3, 0.11), breadMat);
    b.position.set(TX, CY + 1.0, TZ + sz);
    b.castShadow = true;
    scene.add(b);
    bread.push(b);
  }
  cols.push(boxCol(TX, TZ, 3.4, 1.7, CY, CY + 2.0, 0, { tag: 'toaster', cam: false }));

  // ------------------------------------------------------------------ worktop clutter
  spawn('kettle', 18.4, CY, -14.2, { ry: -0.6 });
  cols.push(cylCol(18.4, -14.2, 1.3, CY, CY + 2.2, { cam: false }));
  const ban = spawn('bananas', 12.0, CY + 0.38, -13.9, { ry: 0.5 });
  ban.traverse((o) => {
    if (/bananas_[abcd]$/.test(o.name)) o.visible = false;
  });
  spawn('basket', 18.7, CY, -11.3, { s: 1.1, ry: 2.2 });
  cols.push(cylCol(18.7, -11.3, 1.25, CY, CY + 2.2, { cam: false }));
  spawn('board', 2.6, CY, -14.3);
  cols.push(boxCol(2.6, -14.3, 4.4, 2.4, CY, CY + 0.41, 0, { cam: false }));
  spawn('lemon', 1.6, CY + 0.41 + 0.5, -14.4, { s: 1.3, rz: 1.2 });
  spawn('lemon', 2.5, CY + 0.41 + 0.5, -14.0, { s: 1.2, rz: 1.9, ry: 2 });
  spawn('apple', 3.7, CY + 0.41, -14.5, { s: 1.25 });
  cols.push(cylCol(3.7, -14.5, 0.6, CY, CY + 1.4, { cam: false }));
  spawn('jug', 15.2, CY, -15.0, { ry: 2.4 });
  cols.push(cylCol(15.2, -15.0, 0.9, CY, CY + 2.1, { cam: false }));
  spawn('onion', -0.2, CY, -14.9, { s: 1.3 });
  spawn('croissant', -7.3, CY, -14.6, { s: 1.3, ry: 0.5 });
  cols.push(cylCol(-7.3, -14.6, 0.9, CY, CY + 0.7, { cam: false }));
  spawn('bowl', -12.6, CY, -14.6, { s: 1.5 });
  cols.push(cylCol(-12.6, -14.6, 0.95, CY, CY + 1.05, { cam: false }));

  // ------------------------------------------------------------------ table, chairs and the way up
  const TBX = 7;
  const TBZ = 4;
  const tableObj = spawn('dtable', TBX, 0, TBZ);
  tableObj.updateMatrixWorld(true);
  const cloth = tableObj.getObjectByName('dining_table_cloth') as THREE.Mesh | undefined;
  if (cloth && cloth.isMesh) {
    // The scanned cloth is wrinkled by up to 6 cm — a hill to a mouse. Press its top flat so feet meet fabric.
    const g = cloth.geometry.clone();
    cloth.geometry = g;
    const pos = g.attributes.position;
    const mw = cloth.matrixWorld;
    const inv = mw.clone().invert();
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mw);
      // only the part lying on the table top; the drape over the edges keeps its folds
      if (v.y < 7.4 || Math.abs(v.x - TBX) > 10.1 || v.z < TBZ - 5.7 || v.z > TBZ + 5.6) continue;
      v.y = TABLE_Y - 0.015;
      v.applyMatrix4(inv);
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    pos.needsUpdate = true;
    // the old normals still describe the wrinkles; rebuild them so light and shadow bias match the new shape
    g.deleteAttribute('normal');
    g.computeVertexNormals();
  }
  cols.push(boxCol(TBX, TBZ - 0.06, 20.48, 11.52, TABLE_Y - 0.5, TABLE_Y));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) cols.push(boxCol(TBX + sx * 9.5, TBZ + sz * 5.0, 0.9, 0.9, 0, TABLE_Y - 0.5, 0, { cam: false }));
  spawn('cake', 9.2, TABLE_Y, 4.4, { s: 1.6 });
  cols.push(cylCol(9.2, 4.4, 1.75, TABLE_Y, TABLE_Y + 1.48, { cam: false }));
  spawn('pears', 4.2, TABLE_Y, 6.4, { s: 1.5, ry: 0.7 });
  cols.push(cylCol(4.0, 6.3, 1.0, TABLE_Y, TABLE_Y + 1.0, { cam: false }));
  spawn('apple', 12.8, TABLE_Y, 1.6, { s: 1.3 });
  cols.push(cylCol(12.8, 1.6, 0.62, TABLE_Y, TABLE_Y + 1.1, { cam: false }));
  spawn('apple', 2.6, TABLE_Y, 0.9, { s: 1.2, ry: 2 });
  cols.push(cylCol(2.6, 0.9, 0.58, TABLE_Y, TABLE_Y + 1.0, { cam: false }));
  spawn('jug', 13.8, TABLE_Y, 7.0, { s: 1.2, ry: -0.8 });
  cols.push(cylCol(13.8, 7.0, 1.05, TABLE_Y, TABLE_Y + 2.5, { cam: false }));
  spawn('bowl', -0.2, TABLE_Y, 6.8, { s: 2 });
  cols.push(cylCol(-0.2, 6.8, 1.28, TABLE_Y, TABLE_Y + 1.45, { cam: false }));
  spawn('spoon', 6.2, TABLE_Y + 0.2, 1.2, { ry: 1.1, s: 1.3 });
  spawn('croissant', 6.0, TABLE_Y, 7.4, { s: 1.2, ry: 2.6 });

  // white chair pulled out at the head of the table (faces east)
  const chair = (x: number, z: number, ry: number) => {
    spawn('chairW', x, 0, z, { ry });
    const c = Math.cos(ry);
    const s = Math.sin(ry);
    const w = (lx: number, lz: number): [number, number] => [x + lx * c + lz * s, z - lx * s + lz * c];
    const seat = w(0, 0.04);
    cols.push(boxCol(seat[0], seat[1], 4.3, 4.7, 3.9, 4.4, ry));
    const back = w(0, -2.5);
    cols.push(boxCol(back[0], back[1], 4.0, 0.6, 4.4, 9.5, ry, { cam: false }));
    for (const lx of [-1.85, 1.85]) for (const lz of [-2.0, 2.0]) {
      const p = w(lx, lz);
      cols.push(boxCol(p[0], p[1], 0.42, 0.42, 0, 3.9, ry, { cam: false }));
    }
  };
  chair(-6.2, 4, Math.PI / 2);
  chair(5, -4.2, 0);
  spawn('chairB', 9.5, 0, 12.4, { ry: Math.PI / 2, s: 0.8 });
  cols.push(boxCol(9.5, 12.2, 4.5, 4.5, 4.1, 4.64), boxCol(9.5, 14.9, 5.2, 0.6, 4.64, 10.1, 0, { cam: false }));
  // stool beside it, crate and box as the first steps
  spawn('stool', -6.4, 0, -0.4);
  cols.push(boxCol(-6.35, -0.27, 3.82, 4.05, 5.3, 5.8));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) cols.push(boxCol(-6.35 + sx * 1.5, -0.27 + sz * 1.6, 0.5, 0.5, 0, 5.3, 0, { cam: false }));
  spawn('cardboard', -6.4, 0, 9.3, { s: 0.95 });
  cols.push(boxCol(-6.39, 9.61, 3.44, 4.7, 0, 3.18));
  spawn('crate', -10.4, 0, 10.9, { s: 0.5, ry: 0.22 });
  cols.push(boxCol(-10.4, 10.9, 4.12, 2.03, 0, 1.71, 0.22));
  // bar stool: the stepping stone between table and worktop
  spawn('barstool', 16.4, 0, -5.9, { s: [1.5, 0.955, 1.5] });
  cols.push(cylCol(16.4, -5.9, 1.85, 7.9, 8.4));
  cols.push(cylCol(16.4, -5.9, 0.5, 0, 7.9, { walk: false, cam: false }));

  // ------------------------------------------------------------------ the rest of the room
  spawn('hutch', -17.2, 0, -2, { ry: Math.PI / 2, s: 0.85 });
  cols.push(boxCol(-16.95, -2, 6.1, 8.5, 0, 21.8));
  spawn('clock', 2, 19.5, z1 - 0.04, { ry: Math.PI, s: 1.25 });
  // back door (shut)
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x8fb5a6, roughness: 0.6 });
  box(x1 - 0.3, x1, 0, 20.6, 4.2, 12.8, mWhite, { cast: false });
  box(x1 - 0.42, x1 - 0.2, 0.2, 20.2, 4.7, 12.3, doorMat, { cast: false });
  for (const [ya, yb] of [[1.6, 8.6], [10.2, 18.6]]) for (const [za, zb] of [[5.4, 8.2], [8.8, 11.6]]) box(x1 - 0.5, x1 - 0.4, ya, yb, za, zb, doorMat, { cast: false });
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), mBrass);
  knob.position.set(x1 - 0.75, 9.6, 5.3);
  scene.add(knob);
  // pendant lamp over the table
  cyl(TBX, 18.6, TBZ, 0.05, H - 18.6, mDark, 6);
  const shade = new THREE.Mesh(new THREE.ConeGeometry(2.3, 1.9, 24, 1, true), new THREE.MeshStandardMaterial({ color: 0x2f6f66, roughness: 0.4, side: THREE.DoubleSide }));
  shade.position.set(TBX, 17.8, TBZ);
  shade.castShadow = true;
  scene.add(shade);
  // the cat's bowl. Foreshadowing.
  const bowl = { x: -17.2, z: 14.3 };
  const bowlM = new THREE.Mesh(
    new THREE.LatheGeometry([new THREE.Vector2(0.9, 0), new THREE.Vector2(1.5, 0), new THREE.Vector2(1.25, 0.75), new THREE.Vector2(1.12, 0.75), new THREE.Vector2(1.0, 0.25), new THREE.Vector2(0, 0.22)], 28),
    new THREE.MeshStandardMaterial({ color: 0xc8463c, roughness: 0.25, side: THREE.DoubleSide }),
  );
  bowlM.position.set(bowl.x, 0, bowl.z);
  bowlM.castShadow = bowlM.receiveShadow = true;
  scene.add(bowlM);
  const kibble = new THREE.Mesh(new THREE.CircleGeometry(1.08, 20), new THREE.MeshStandardMaterial({ color: 0x6b4526, roughness: 1 }));
  kibble.rotation.x = -Math.PI / 2;
  kibble.position.set(bowl.x, 0.5, bowl.z);
  scene.add(kibble);
  cols.push(cylCol(bowl.x, bowl.z, 1.5, 0, 0.75, { cam: false }));

  // ------------------------------------------------------------------ the cheese wheel (ridden in the cut-scenes)
  const wheel = new THREE.Group();
  wheel.rotation.order = 'YXZ';
  const wheelSpin = new THREE.Group();
  const cheeseMat = new THREE.MeshStandardMaterial({ map: cheeseTexture(), roughness: 0.42, metalness: 0 });
  const wheelMesh = new THREE.Mesh(cheeseGeometry(WHEEL_R, 0.34), cheeseMat);
  wheelMesh.rotation.z = Math.PI / 2;
  wheelMesh.castShadow = true;
  wheelSpin.add(wheelMesh);
  wheel.add(wheelSpin);
  wheel.visible = false;
  scene.add(wheel);

  // ------------------------------------------------------------------ cheese crumbs: collectibles that also mark the route
  const F = 0;
  const crumbDefs: Array<[number, number, number]> = [
    [-13.6, F, 10.3], [-12.0, F, 11.6], [-10.4, 1.71, 10.9], [-6.4, 3.18, 9.4], [-6.2, 4.4, 4.2], [-6.35, 5.8, -0.3],
    [-1.2, TABLE_Y, 2.2], [2.2, TABLE_Y, 4.6], [6.4, TABLE_Y, 3.2], [9.2, TABLE_Y + 1.48, 4.4], [12.2, TABLE_Y, 4.6], [15.6, TABLE_Y, 0.2],
    [16.4, 8.4, -5.9], [16.4, CY, -11.4], [12.2, CY, -10.6], [8.2, CY, -10.6], [10, BY, -13.4],
    [4.2, CY, -11.4], [0.6, CY, -11.8], [-3.5, SY, -10.4], [-7.4, CY, -11.6], [TX, CY + 2, TZ],
    [-11.2, SHELF_A, -14.0], [-7.4, SHELF_A, -14.0], [-5.2, HOOD_Y, -12.1], [-1.9, HOOD_Y, -12.1],
    [1.0, 16.0, -14.7], [3.2, 16.4, -14.7], [6.4, TRANSOM, -14.7], [-14.6, 18, -10.9],
  ];
  const crumbs: Crumb[] = crumbDefs.map(([x, y, z]) => ({ x, y: y + 0.42, z, got: false }));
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
  const crumbGlow = new THREE.Points(glowGeo, new THREE.PointsMaterial({ map: glowTexture(255, 205, 90), size: 1.5, sizeAttenuation: true, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  crumbGlow.frustumCulled = false;
  crumbGlow.renderOrder = 5;
  scene.add(crumbGlow);
  const dummy = new THREE.Object3D();

  const cps: Checkpoint[] = [
    { x: 0.6, y: TABLE_Y, z: 3.6, r: 3.4, yaw: -Math.PI / 2, name: 'the table' },
    { x: 16.4, y: CY, z: -11.3, r: 2.2, yaw: Math.PI / 2, name: 'the worktop' },
    { x: 4.2, y: CY, z: -11.4, r: 2.0, yaw: Math.PI / 2, name: 'past the sink' },
    { x: -7.4, y: CY, z: -11.5, r: 1.3, yaw: Math.PI / 2, name: 'past the stove' },
    { x: -10.2, y: SHELF_A, z: -14.1, r: 3.2, yaw: -Math.PI / 2, name: 'the high shelf' },
    { x: -3.6, y: HOOD_Y, z: -12.2, r: 2.4, yaw: -Math.PI / 2, name: 'the extractor hood' },
  ];

  let popT = 9;
  const leverY = lever.position.y;
  const breadY = bread[0].position.y;

  const kit: Kitchen = {
    scene, cols, start: { x: -16.6, z: 10, heading: Math.PI / 2 }, hole, playerLight, sun, fill, hemi, sunPos, sunDir,
    wheel, wheelSpin, crumbs, cps, plates, toaster, goal, windowPos, bowl,
    collect(i: number) {
      crumbs[i].got = true;
    },
    pop() {
      popT = 0;
    },
    resetProps() {
      for (const c of crumbs) c.got = false;
      wheel.visible = false;
      wheel.scale.setScalar(1);
      popT = 9;
    },
    update(dt: number, t: number) {
      // crumbs spin and bob
      for (let i = 0; i < crumbs.length; i++) {
        const c = crumbs[i];
        const y = c.got ? -50 : c.y + Math.sin(t * 2.2 + i * 1.3) * 0.08;
        dummy.position.set(c.x, y, c.z);
        dummy.rotation.set(0.5, t * 1.8 + i, 0);
        dummy.updateMatrix();
        crumbMesh.setMatrixAt(i, dummy.matrix);
        glowPos[i * 3] = c.x;
        glowPos[i * 3 + 1] = y;
        glowPos[i * 3 + 2] = c.z;
      }
      crumbMesh.instanceMatrix.needsUpdate = true;
      glowGeo.attributes.position.needsUpdate = true;
      // hot plates glow in turn; they telegraph before they can burn
      let heatSum = 0;
      for (let i = 0; i < plates.length; i++) {
        const p = plates[i];
        // a full second of warm-up glow before a plate can burn; it cools off almost at once
        const on = (t + p.phase) % 4.6 < 2.3;
        p.heat += ((on ? 1 : 0) - p.heat) * Math.min(1, dt * (on ? 1.6 : 3.5));
        p.hot = p.heat > 0.8;
        (plateGlow[i].material as THREE.MeshBasicMaterial).opacity = p.heat * (0.85 + 0.1 * Math.sin(t * 17 + i));
        heatSum += p.heat;
      }
      heatLight.intensity = heatSum * 26;
      // toaster pop
      popT += dt;
      const u = Math.min(1, popT / 0.75);
      const jump = popT < 0.75 ? Math.sin(u * Math.PI) * 1.5 : 0;
      for (const b of bread) b.position.y = breadY + jump + (popT < 2.2 ? 0.35 * (1 - sstep(1.4, 2.2, popT)) : 0);
      lever.position.y = leverY - (popT < 2.2 ? 0 : 0.5 * sstep(2.2, 2.6, popT));
      shaftMat.opacity = 0.095 + 0.02 * Math.sin(t * 0.35);
    },
  };
  kit.update(0, 0);
  return kit;
}
