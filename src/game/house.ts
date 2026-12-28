import * as THREE from 'three';
import type { Assets, ModelId } from './assets';
import { boxCol, cylCol, type Collider, type ColOpts } from './physics';
import { cheeseGeometry, cheeseTexture, glowTexture, noteTexture, rng, shaftTexture, stainTexture, webTexture } from './fx';
import {
  bannerTexture, blanketTexture, bookTitleTexture, clockFaceTexture, curtainTexture, dialFaceTexture,
  flameTexture, nightSkyTexture, pageTexture, paintingTexture, patchworkTexture, rugRoundTexture, rugTexture, shaftTintTexture,
  wallpaperTexture, woodFloorTexture,
} from './housetex';
import { tileBox, WHEEL_R } from './world';
import { DISTRICTS, RULERS, type Ruler } from './story';
import { HouseCat, Human, makeMouse, makeRegalia } from './creatures';
import type { Mouse } from './mouse';

/** Chapter 4: the whole house. 1 unit = 10 cm. Six connected districts, ~24 m x 17 m. */
export const HROOM = { x0: -32, x1: 72, z0: -148, z1: 24, h: 28 };
export type InteractKind = 'npc' | 'puzzle' | 'note' | 'kindness' | 'food' | 'human' | 'exit';
export interface Interact {
  id: string;
  kind: InteractKind;
  x: number;
  y: number;
  z: number;
  r: number;
  label: string;
  district: string;
  used: boolean;
  hint?: string;
  /** Puzzle objects (valves / jars / dials / candles / buttons / gears) */
  pieces?: Array<{ mesh: THREE.Object3D; x: number; y: number; z: number; a: number; done: boolean }>;
  rot?: number;
  order?: number[];
}
export interface RulerBody {
  def: Ruler;
  group: THREE.Group;
  x: number;
  y: number;
  z: number;
  hp: number;
  alive: boolean;
  active: boolean;
  flash: number;
  kx: number;
  kz: number;
  cd: number;
  aggro: boolean;
  mats: THREE.MeshStandardMaterial[];
  marker: THREE.Sprite;
  mouse: Mouse;
  scaling: number;
  /** Rulers who hold a piece of furniture never leave it: a legible boss arena. */
  perch?: { x0: number; x1: number; z0: number; z1: number; y: number };
}
export interface House {
  scene: THREE.Scene;
  cols: Collider[];
  interacts: Interact[];
  rulers: RulerBody[];
  wheel: THREE.Group;
  wheelSpin: THREE.Group;
  playerLight: THREE.PointLight;
  humanLight: THREE.PointLight;
  hemi: THREE.HemisphereLight;
  sun: THREE.DirectionalLight;
  cat: HouseCat;
  catPos: THREE.Vector3;
  catAwake: number;
  human: Human;
  /** The acorn crown on its pedestal (animated by the king cut-scene). */
  crown: THREE.Group;
  /** Colony warmth, pushed up by the colony cut-scene. */
  lampBoost: number;
  /** 0..1: how hard the colony mice are cheering. */
  cheer: number;
  /** Every rigged colony mouse, so a cut-scene can make them look up. */
  colonyMice: Mouse[];
  crumbs: Array<{ x: number; y: number; z: number; got: boolean }>;
  stainMat: THREE.MeshBasicMaterial;
  treatAt(x: number, z: number): void;
  setQuality(q: 'low' | 'med' | 'high'): void;
  resetProps(): void;
  update(dt: number, t: number): void;
  pulseInteract(id: string, t: number): void;
  setSolved(id: string): void;
}

const sstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function houseEnv(renderer: THREE.WebGLRenderer): THREE.Texture {
  const s = new THREE.Scene();
  const geo = new THREE.SphereGeometry(40, 24, 14);
  const p = geo.attributes.position;
  const col = new Float32Array(p.count * 3);
  const warm = new THREE.Vector3(0.3, 0.7, -0.5).normalize();
  const cool = new THREE.Vector3(-0.5, 0.35, 0.75).normalize();
  const d = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    d.set(p.getX(i), p.getY(i), p.getZ(i)).normalize();
    const up = sstep(-0.5, 0.7, d.y);
    const w = Math.pow(Math.max(0, d.dot(warm)), 5) * 2.2;
    const c = Math.pow(Math.max(0, d.dot(cool)), 6) * 0.5;
    col[i * 3] = 0.1 + up * 0.13 + w + c * 0.6;
    col[i * 3 + 1] = 0.075 + up * 0.13 + w * 0.72 + c * 0.75;
    col[i * 3 + 2] = 0.055 + up * 0.18 + w * 0.42 + c;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  s.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(s, 0.04);
  pm.dispose();
  geo.dispose();
  return rt.texture;
}

function exclaimTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const x = c.getContext('2d')!;
  x.fillStyle = '#c81e1e';
  x.beginPath();
  x.arc(32, 32, 28, 0, 6.3);
  x.fill();
  x.strokeStyle = '#fff2d8';
  x.lineWidth = 5;
  x.stroke();
  x.fillStyle = '#fff2d8';
  x.font = 'bold 40px Georgia, serif';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText('!', 32, 34);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A mouse-shaped ruler with crown, cape, sceptre, whiskers and glowing eyes. */
export function buildHouse(assets: Assets, renderer: THREE.WebGLRenderer): House {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x2a1e16);
  scene.fog = new THREE.FogExp2(0x2a1e16, 0.0034);
  scene.environment = houseEnv(renderer);
  scene.environmentIntensity = 0.5;
  const cols: Collider[] = [];
  const interacts: Interact[] = [];
  const T = assets.tex;
  const R = rng(404);
  const { x0, x1, z0, z1, h: H } = HROOM;
  const WX = x1 - x0;
  const WZ = z1 - z0;

  // ---------------------------------------------------------- materials
  const std = (diff: THREE.Texture, nor: THREE.Texture | null, rx: number, ry: number, extra: THREE.MeshStandardMaterialParameters = {}) => {
    const r = (t: THREE.Texture) => {
      const c = t.clone();
      c.repeat.set(rx, ry);
      c.needsUpdate = true;
      return c;
    };
    const m = new THREE.MeshStandardMaterial({ map: r(diff), roughness: 0.92, metalness: 0, ...extra });
    if (nor) m.normalMap = r(nor);
    return m;
  };
  const ctex = (t: THREE.Texture, rx: number, ry: number, extra: THREE.MeshStandardMaterialParameters = {}) => {
    const c = t.clone();
    c.repeat.set(rx, ry);
    c.needsUpdate = true;
    return new THREE.MeshStandardMaterial({ map: c, roughness: 0.9, metalness: 0, ...extra });
  };
  const woodFloorA = ctex(woodFloorTexture('#7d5c3a', '#2e1d0e', 11), WX / 14, WZ / 14, { roughness: 0.75 });
  const cellarFloorM = std(T.floorDiff, T.floorNor, WX / 7, 44 / 7, { color: 0x9a8878 });
  const kitchenFloorM = std(T.tileDiff, T.tileNor, 8, 5, { color: 0xf2e2cc, roughness: 0.5 });
  const bedroomCarpetM = std(T.carpetDiff, T.carpetNor, 5, 7, { color: 0x8d96ad });
  const livingWallM = ctex(wallpaperTexture('#cbc0a8', '#d4cab3', '#a0906f', 3), 14, 2.4, { roughness: 0.9 });
  const studyWallM = ctex(woodFloorTexture('#6d4c30', '#2b1a0e', 33), 4, 2, { roughness: 0.88 });
  const bedroomWallM = ctex(wallpaperTexture('#3c4d72', '#45567d', '#c9b58c', 7), 12, 2.4, { roughness: 0.92 });
  const kitchenWallM = ctex(woodFloorTexture('#7a5232', '#2d1a0c', 71), 4, 2, { roughness: 0.88 });
  const atticWallM = ctex(woodFloorTexture('#5e4128', '#1f130a', 31), 14, 3, { roughness: 0.9 });
  const cellarWallM = std(T.wallDiff, T.wallNor, WX / 12, H / 12, { color: 0x9d9484 });
  const partitionM = std(T.plasterDiff, T.plasterNor, 6, 2, { color: 0xd6cbb6 });
  const livingWood = ctex(woodFloorTexture('#7a5a38', '#2e1d0e', 17), 3.2, 4.6, { roughness: 0.74 });
  const studyWood = ctex(woodFloorTexture('#6a4a2e', '#241708', 19), 4.6, 4.6, { roughness: 0.8 });
  const atticPlanks = ctex(woodFloorTexture('#5e4128', '#1f130a', 51), 5, 5, { roughness: 0.92 });
  const ceilM = new THREE.MeshStandardMaterial({ color: 0x8f7a63, roughness: 0.95 });
  const wood = std(T.woodDiff, T.woodNor, 1, 1, { color: 0xa78a6a });
  const darkWood = std(T.planksDiff, T.planksNor, 1, 1, { color: 0x6c5340 });
  const cream = new THREE.MeshStandardMaterial({ color: 0xe6dbc7, roughness: 0.75 });
  const brass = new THREE.MeshStandardMaterial({ color: 0xd4a445, roughness: 0.28, metalness: 0.9, emissive: 0x402400, emissiveIntensity: 0.25 });
  const copper = new THREE.MeshStandardMaterial({ color: 0xb56a3c, roughness: 0.35, metalness: 0.9 });
  const iron = new THREE.MeshStandardMaterial({ color: 0x3b3e42, roughness: 0.45, metalness: 0.8 });
  const goldTrim = new THREE.MeshStandardMaterial({ color: 0xc9982f, roughness: 0.3, metalness: 0.85, emissive: 0x3a2600, emissiveIntensity: 0.3 });

  const add = (m: THREE.Object3D, cast = true) => {
    m.traverse((c) => {
      const me = c as THREE.Mesh;
      if (me.isMesh) {
        me.castShadow = cast;
        me.receiveShadow = true;
      }
    });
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
  const flat = (xa: number, xb: number, za: number, zb: number, y: number, mat: THREE.Material) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(xb - xa, zb - za), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set((xa + xb) / 2, y, (za + zb) / 2);
    m.receiveShadow = true;
    scene.add(m);
    return m;
  };
  const pool = (x: number, z: number, r: number, color: number, opacity: number, y = 0.035) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(r * 2, r * 2),
      new THREE.MeshBasicMaterial({ map: glowTexture(255, 255, 255, 0.5), color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending })
    );
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    m.renderOrder = 2;
    scene.add(m);
    return m;
  };
  const aoBlob = (x: number, z: number, w: number, d: number, opacity = 0.4) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshBasicMaterial({ map: glowTexture(0, 0, 0, 0.55), transparent: true, opacity, depthWrite: false })
    );
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.025, z);
    m.renderOrder = 1;
    scene.add(m);
    return m;
  };
  const spawn = (id: ModelId, x: number, y: number, z: number, o: { ry?: number; rx?: number; rz?: number; s?: number; nocol?: boolean } = {}) => {
    const g = assets.models[id].clone(true);
    g.rotation.order = 'YXZ';
    g.position.set(x, y, z);
    g.rotation.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
    if (o.s) g.scale.setScalar(o.s);
    add(g);
    if (!o.nocol) autoCollide(g, id);
    return g;
  };
  // Measure the real footprint of a prop and make it solid. Small things (cups, books, lamps on
  // tables) are left walkable-on by the stepping rule; big furniture blocks the mouse outright.
  const SMALL = 1.2;
  const autoCollide = (g: THREE.Object3D, id: ModelId) => {
    g.updateMatrixWorld(true);
    const bx = new THREE.Box3().setFromObject(g);
    const size = bx.getSize(new THREE.Vector3());
    const cen = bx.getCenter(new THREE.Vector3());
    if (size.y < 0.5 || (size.x < 0.3 && size.z < 0.3)) return;
    if (id === 'mirror' || id === 'frame' || id === 'clipboard' || id === 'dartboard' || id === 'laptop' || id === 'desklamp') return;
    const hx = Math.max(size.x, 0.4);
    const hz = Math.max(size.z, 0.4);
    const top = bx.max.y;
    const h = top - Math.max(0, bx.min.y);
    const footprintSmall = hx < SMALL && hz < SMALL;
    // tall and wide things (wardrobes, sofas, beds) always block; little things stay as shelf-top steps
    const solidTop = footprintSmall && h < 3 ? top : top + 0.01;
    cols.push(boxCol(cen.x, cen.z, hx, hz, Math.max(0, bx.min.y), solidTop, 0, { tag: id }));
  };

  // ---------------------------------------------------------- shell & floors
  // Ground floor: stone cellar, tiled kitchen. Middle: oak living room and study.
  // Top floor: blue-grey carpet in the bedroom, raw planks in the attic.
  flat(x0, x1, z0, z1, 0, woodFloorA);
  flat(x0, 10, -22, z1, 0.015, cellarFloorM);
  flat(10, x1, -22, z1, 0.015, kitchenFloorM);
  flat(x0, 10, -84, -22, 0.015, livingWood);
  flat(10, x1, -84, -22, 0.015, studyWood);
  flat(x0, 10, z0, -84, 0.015, bedroomCarpetM);
  flat(10, x1, z0, -84, 0.015, atticPlanks);

  // ceiling + beams
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(WX, WZ), ceilM);
  ceil.rotation.x = Math.PI / 2;
  ceil.position.y = H;
  scene.add(ceil);
  for (let bz = z0 + 6; bz < z1; bz += 12) box(x0, x1, H - 1.6, H, bz, bz + 1.6, darkWood, { grain: 'x', cast: false });
  // cross beams in the attic, where they are part of the scenery
  for (let bx = 14; bx < x1; bx += 10) box(bx, bx + 1.2, 21.4, 22.2, z0, -84, darkWood, { grain: 'z', cast: false });

  const wallSeg = (xa: number, xb: number, z: number, rot: number, mat: THREE.Material) => {
    const len = xb - xa;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(len, H), mat);
    m.rotation.y = rot;
    m.position.set((xa + xb) / 2, H / 2, z);
    m.receiveShadow = true;
    scene.add(m);
  };
  const sideWall = (za: number, zb: number, x: number, rot: number, mat: THREE.Material) => {
    const len = zb - za;
    if (len < 0.05) return;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(len, H), mat);
    m.rotation.y = rot;
    m.position.set(x, H / 2, (za + zb) / 2);
    m.receiveShadow = true;
    scene.add(m);
  };
  // Outer walls are papered one room at a time, so every district reads as its own place.
  wallSeg(x0, 10, z0, 0, bedroomWallM);
  wallSeg(10, x1, z0, 0, atticWallM);
  wallSeg(x0, 10, z1, Math.PI, cellarWallM);
  wallSeg(10, x1, z1, Math.PI, kitchenWallM);
  sideWall(z0, -84, x0, Math.PI / 2, bedroomWallM);
  sideWall(-84, -22, x0, Math.PI / 2, livingWallM);
  sideWall(-22, z1, x0, Math.PI / 2, cellarWallM);
  sideWall(z0, -84, x1, -Math.PI / 2, atticWallM);
  sideWall(-84, -22, x1, -Math.PI / 2, studyWallM);
  sideWall(-22, z1, x1, -Math.PI / 2, kitchenWallM);

  // wainscot + baseboards + crown molding on the outer walls
  const trim = (xa: number, xb: number, za: number, zb: number) => {
    box(xa, xb, 0, 1.1, za, zb, cream, { cast: false });
    box(xa, xb, 3.4, 3.8, za, zb, darkWood, { cast: false });
  };
  trim(x0, x1, z0, z0 + 0.35);
  trim(x0, x1, z1 - 0.35, z1);
  trim(x0, x0 + 0.35, z0, z1);
  trim(x1 - 0.35, x1, z0, z1);
  box(x0, x1, H - 1.2, H, z0, z0 + 0.5, cream, { cast: false });
  box(x0, x1, H - 1.2, H, z1 - 0.5, z1, cream, { cast: false });

  // The internal north/south walls with arched doorways between the rows of rooms.
  const divider = (za: number, gaps: Array<[number, number]>) => {
    let prev = x0;
    for (const [ga, gb] of [...gaps, [x1, x1] as [number, number]]) {
      if (ga > prev) {
        box(prev, ga, 0, H, za, za + 1.4, partitionM, { grain: 'x', col: true });
        box(prev, ga, 0, 1.1, za - 0.12, za + 1.52, cream, { cast: false });
        box(prev, ga, 16.2, 16.9, za - 0.12, za + 1.52, darkWood, { cast: false });
      }
      if (gb < x1) {
        // arch above the doorway
        box(ga, gb, 16.7, H, za, za + 1.4, partitionM, { col: true });
        box(ga - 0.55, ga + 0.15, 0, 17.3, za - 0.2, za + 1.6, cream, { cast: false });
        box(gb - 0.15, gb + 0.55, 0, 17.3, za - 0.2, za + 1.6, cream, { cast: false });
        box(ga - 0.55, gb + 0.55, 16.5, 17.3, za - 0.2, za + 1.6, cream, { cast: false });
        box(ga, gb, 0, 0.35, za - 0.6, za + 2.0, darkWood, { cast: false }); // threshold
      }
      prev = gb;
    }
  };
  divider(-22, [[-18, -8], [36, 46]]);
  divider(-84, [[-12, -2], [42, 52]]);

  // The wall down the middle of the house (x = 9) with one doorway per floor.
  const partitionWall = (za: number, zb: number, doorA: number, doorB: number, west: THREE.Material, east: THREE.Material) => {
    for (const [sa, sb] of [[za, doorA], [doorB, zb]] as const) {
      if (sb - sa < 0.1) continue;
      cols.push(boxCol(9, (sa + sb) / 2, 2, sb - sa, 0, H, 0, { tag: 'wall' }));
      sideWall(sa, sb, 8.0, -Math.PI / 2, west);
      sideWall(sa, sb, 10.0, Math.PI / 2, east);
      box(7.8, 8.0, 0, 1.1, sa, sb, cream, { cast: false });
      box(10.0, 10.2, 0, 1.1, sa, sb, cream, { cast: false });
      box(7.8, 8.0, 3.4, 3.8, sa, sb, darkWood, { cast: false });
      box(10.0, 10.2, 3.4, 3.8, sa, sb, darkWood, { cast: false });
    }
    // arch over the doorway
    box(8, 10, 16.7, H, doorA, doorB, partitionM, { cast: false });
    cols.push(boxCol(9, (doorA + doorB) / 2, 2, doorB - doorA, 16.7, H, 0, { tag: 'wall' }));
    box(7.7, 10.3, 0, 17.3, doorA - 0.6, doorA + 0.1, cream, { cast: false });
    box(7.7, 10.3, 0, 17.3, doorB - 0.1, doorB + 0.6, cream, { cast: false });
    box(7.7, 10.3, 16.5, 17.3, doorA - 0.6, doorB + 0.6, cream, { cast: false });
    box(8, 10, 0, 0.35, doorA, doorB, darkWood, { cast: false });
  };
  partitionWall(-22, z1, 0, 8, cellarWallM, kitchenWallM);
  partitionWall(-84, -22, -50, -40, livingWallM, studyWallM);
  partitionWall(z0, -84, -124, -114, bedroomWallM, atticWallM);

  // ---------------------------------------------------------- lights
  const hemi = new THREE.HemisphereLight(0xcfdcef, 0x4a3324, 0.95);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe2b4, 1.05);
  sun.position.set(40, 90, 40);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -60;
  sun.shadow.camera.right = 60;
  sun.shadow.camera.top = 90;
  sun.shadow.camera.bottom = -90;
  sun.shadow.camera.near = 10;
  sun.shadow.camera.far = 240;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.08;
  scene.add(sun, sun.target);
  const lamps: Array<[number, number, number, number, number]> = [
    [0, 20, 0, 0xffb96d, 420],
    [40, 20, 0, 0xffe0a8, 420],
    [0, 20, -54, 0xffbe7a, 420],
    [40, 20, -54, 0xffca90, 420],
    [0, 20, -116, 0x9fb8ff, 300],
    [40, 20, -116, 0xffd8a4, 420],
  ];
  const lampGlows: THREE.Sprite[] = [];
  const lampLights: THREE.PointLight[] = [];
  for (const [lx, ly, lz, col] of lamps) {
    const l = new THREE.PointLight(col, 460, 78, 1.8);
    l.position.set(lx, ly, lz);
    scene.add(l);
    lampLights.push(l);
    // pendant shade
    const shade = new THREE.Mesh(
      new THREE.ConeGeometry(2.2, 1.7, 20, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x2e4a3e, roughness: 0.5, metalness: 0.3, side: THREE.DoubleSide })
    );
    shade.position.set(lx, ly + 1.6, lz);
    scene.add(shade);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.55, 12, 10), new THREE.MeshBasicMaterial({ color: col, fog: false }));
    bulb.position.set(lx, ly + 0.9, lz);
    scene.add(bulb);
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, H - ly, 6), iron);
    cord.position.set(lx, (H + ly) / 2 + 1, lz);
    scene.add(cord);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(255, 210, 150), blending: THREE.AdditiveBlending, depthWrite: false, fog: false, opacity: 0.32 }));
    glow.position.copy(bulb.position);
    glow.scale.setScalar(12);
    scene.add(glow);
    lampGlows.push(glow);
    pool(lx, lz, 11, col, 0.16);
  }
  lampLights[4].intensity = 300;
  lampLights[4].color.set(0x9fb8ff);
  const playerLight = new THREE.PointLight(0xfff0d8, 3.5, 9, 1.5);
  scene.add(playerLight);
  let humanLight: THREE.PointLight;

  // ---------------------------------------------------------- windows with curtains + shafts
  const gardenTex = T.gardenDiff;
  const nightTex = nightSkyTexture();
  const shaftWarm = shaftTintTexture(255, 214, 150);
  const shaftCool = shaftTexture();
  const curtainRed = curtainTexture('#7a2e2a', '#4a1a18', '#a8544c');
  const curtainGreen = curtainTexture('#2e4a3e', '#1a2c26', '#4a6a5c');
  const curtainBlue = curtainTexture('#3a4a6e', '#232c48', '#5a6ea0');
  const wavyCurtain = (w: number, h: number, mat: THREE.Material) => {
    const g = new THREE.PlaneGeometry(w, h, 12, 1);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin((p.getX(i) / w) * Math.PI * 5) * 0.5);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat);
    m.castShadow = true;
    return m;
  };
  const windowUnit = (wx: number, wz: number, ry: number, w: number, night: boolean, curtain: THREE.Texture) => {
    const grp = new THREE.Group();
    const view = new THREE.Mesh(new THREE.PlaneGeometry(w, 10), new THREE.MeshBasicMaterial({ map: night ? nightTex : gardenTex, fog: false }));
    if (!night) (view.material as THREE.MeshBasicMaterial).color.set(0x9ab4c8);
    grp.add(view);
    const fw = 0.5;
    const fd = 0.5;
    const mkBar = (bw: number, bh: number, px: number, py: number) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, fd), cream);
      b.position.set(px, py, 0.15);
      grp.add(b);
    };
    mkBar(w + fw * 2, fw, 0, 5 + fw / 2);
    mkBar(w + fw * 2, fw, 0, -5 - fw / 2);
    mkBar(fw, 10, -w / 2 - fw / 2, 0);
    mkBar(fw, 10, w / 2 + fw / 2, 0);
    mkBar(0.22, 10, 0, 0);
    mkBar(w, 0.22, 0, 0.5);
    const sill = new THREE.Mesh(new THREE.BoxGeometry(w + 1.6, 0.5, 1.4), cream);
    sill.position.set(0, -5.4, 0.5);
    sill.castShadow = true;
    grp.add(sill);
    const cmat = new THREE.MeshStandardMaterial({ map: curtain, roughness: 0.95, side: THREE.DoubleSide });
    for (const sx of [-1, 1]) {
      const c = wavyCurtain(3.2, 12.5, cmat);
      c.position.set(sx * (w / 2 + 1.8), 0.4, 0.5);
      grp.add(c);
    }
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, w + 7, 8), darkWood);
    rod.rotation.z = Math.PI / 2;
    rod.position.set(0, 6.4, 0.5);
    grp.add(rod);
    // unit faces into the room; nx/nz is the inward normal
    const nx = ry === -Math.PI / 2 ? -1 : ry === Math.PI / 2 ? 1 : 0;
    const nz = ry === 0 ? 1 : ry === Math.PI ? -1 : 0;
    grp.rotation.y = ry;
    grp.position.set(wx + nx * 0.1, 17, wz + nz * 0.1);
    scene.add(grp);
    // light shaft + floor pool
    const shaftM = new THREE.MeshBasicMaterial({ map: night ? shaftCool : shaftWarm, transparent: true, opacity: night ? 0.16 : 0.22, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    for (const off of [-w / 4, w / 4]) {
      const sh = new THREE.Mesh(new THREE.PlaneGeometry(w / 2.2, 16), shaftM);
      if (nx !== 0) {
        sh.position.set(wx + nx * 4, 10, wz + off);
        sh.rotation.set(0, ry, 0.5);
      } else {
        sh.position.set(wx + off, 10, wz + nz * 4);
        sh.rotation.x = nz * -0.5;
      }
      sh.renderOrder = 4;
      scene.add(sh);
    }
    pool(wx + nx * 6, wz + nz * 6, w * 0.75, night ? 0x8fb0ff : 0xffe2b0, 0.2);
  };
  windowUnit(-12, z0, 0, 12, true, curtainBlue);
  windowUnit(44, z0, 0, 12, true, curtainBlue);
  windowUnit(-18, z1, Math.PI, 12, false, curtainRed);
  windowUnit(46, z1, Math.PI, 12, false, curtainGreen);
  windowUnit(x1, -50, -Math.PI / 2, 14, false, curtainGreen);
  windowUnit(x0, -58, Math.PI / 2, 12, false, curtainRed);
  windowUnit(x0, 16, Math.PI / 2, 8, false, curtainRed);

  // ---------------------------------------------------------- shared clutter: books, pebbles, coins, dust
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  const bookGeo = new THREE.BoxGeometry(0.65, 1.9, 1.1);
  const bookMat = new THREE.MeshStandardMaterial({ roughness: 0.85 });
  const BOOK_N = 230;
  const books = new THREE.InstancedMesh(bookGeo, bookMat, BOOK_N);
  const bookCols = [0x7a2e2a, 0x2e4a6e, 0x2e5a3a, 0x8a6a2a, 0x5a2e6e, 0xa8542e, 0x3a6a7a, 0x94414f];
  let bi = 0;
  const bookRow = (cx: number, cz: number, alongZ: boolean, len: number, levels: number[], y0 = 0) => {
    for (const ly of levels) {
      const n = Math.floor(len / 0.85);
      for (let k = 0; k < n && bi < BOOK_N; k++) {
        if (R() < 0.12) continue; // gaps
        const off = -len / 2 + 0.6 + k * 0.85;
        dummy.position.set(alongZ ? cx + (R() - 0.5) * 0.2 : cx + off, y0 + ly + 0.95, alongZ ? cz + off : cz + (R() - 0.5) * 0.2);
        dummy.rotation.set(0, (alongZ ? Math.PI / 2 : 0) + (R() - 0.5) * 0.12, R() < 0.06 ? 0.28 : 0);
        dummy.scale.set(0.85 + R() * 0.4, 0.85 + R() * 0.35, 1);
        dummy.updateMatrix();
        books.setMatrixAt(bi, dummy.matrix);
        books.setColorAt(bi, tint.setHex(bookCols[Math.floor(R() * bookCols.length)]).multiplyScalar(0.75 + R() * 0.4));
        bi++;
      }
    }
  };
  // (filled after shelves are placed)
  const pebbles = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.22, 0), new THREE.MeshStandardMaterial({ color: 0x8a7a68, roughness: 1 }), 90);
  let pi = 0;
  const scatterPebbles = (xa: number, xb: number, za: number, zb: number, n: number) => {
    for (let i = 0; i < n && pi < 90; i++) {
      dummy.position.set(xa + R() * (xb - xa), 0.12, za + R() * (zb - za));
      dummy.rotation.set(R() * 3, R() * 3, R() * 3);
      dummy.scale.setScalar(0.5 + R() * 1.1);
      dummy.updateMatrix();
      pebbles.setMatrixAt(pi++, dummy.matrix);
    }
  };
  const coins = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.32, 0.32, 0.09, 12), new THREE.MeshStandardMaterial({ color: 0xffd35a, metalness: 0.9, roughness: 0.25, emissive: 0x6a4a00, emissiveIntensity: 0.4 }), 60);
  let ci = 0;
  const coinPile = (cx: number, cz: number, y: number, n: number) => {
    for (let i = 0; i < n && ci < 60; i++) {
      const a = R() * 6.28;
      const d = R() * 1.6;
      dummy.position.set(cx + Math.cos(a) * d, y + 0.05 + R() * 0.35 * (1 - d / 2.2), cz + Math.sin(a) * d);
      dummy.rotation.set(R() * 0.4, R() * 6.28, R() * 0.4);
      dummy.scale.setScalar(0.8 + R() * 0.5);
      dummy.updateMatrix();
      coins.setMatrixAt(ci++, dummy.matrix);
    }
  };
  // floating dust across the whole house
  const DUST_N = 650;
  const dustPos = new Float32Array(DUST_N * 3);
  const dustSeed = new Float32Array(DUST_N);
  for (let i = 0; i < DUST_N; i++) {
    dustPos[i * 3] = x0 + R() * WX;
    dustPos[i * 3 + 1] = 0.5 + R() * 20;
    dustPos[i * 3 + 2] = z0 + R() * WZ;
    dustSeed[i] = R() * 100;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ map: glowTexture(255, 235, 200), size: 0.42, transparent: true, opacity: 0.32, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true }));
  dust.frustumCulled = false;
  dust.renderOrder = 5;
  scene.add(dust);
  const cobweb = (x: number, y: number, z: number, s: number, ry: number) => {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(s, s), new THREE.MeshBasicMaterial({ map: webTexture(Math.floor(R() * 90)), transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }));
    w.position.set(x, y, z);
    w.rotation.y = ry;
    w.renderOrder = 3;
    scene.add(w);
  };

  // ---------------------------------------------------------- district 1: CELLAR
  spawn('heater', -24, 0, -4, { ry: Math.PI / 2, nocol: true });
  cols.push(cylCol(-24, -4, 4.9, 0, 23.6));
  // furnace glow: ember door + light + pool
  const furnaceLight = new THREE.PointLight(0xff7a2a, 55, 20, 2);
  furnaceLight.position.set(-19.5, 2.5, -4);
  scene.add(furnaceLight);
  const emberDoor = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.6), new THREE.MeshBasicMaterial({ color: 0xff8a30, fog: false }));
  emberDoor.rotation.y = Math.PI / 2;
  emberDoor.position.set(-19.4, 2.2, -4);
  scene.add(emberDoor);
  const emberGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(255, 140, 50), blending: THREE.AdditiveBlending, depthWrite: false, fog: false, opacity: 0.5 }));
  emberGlow.position.set(-19, 2.4, -4);
  emberGlow.scale.setScalar(7);
  scene.add(emberGlow);
  pool(-17.5, -4, 6, 0xff8a3a, 0.22);
  box(-19, -16.6, 0, 23, -4, 3, darkWood, { col: true });
  // copper pipe run along the north wall feeding the valve manifold
  const pipeRun = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 20, 10), copper);
  pipeRun.rotation.z = Math.PI / 2;
  pipeRun.position.set(0, 4.4, -21.2);
  pipeRun.castShadow = true;
  scene.add(pipeRun);
  for (let i = 0; i < 3; i++) {
    const drop = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 2.2, 10), copper);
    drop.position.set(-6 + i * 6, 3.4, -21.2);
    scene.add(drop);
  }
  box(-9.5, 9.5, 1.0, 3.9, -21.6, -20.9, iron, { cast: false }); // manifold backplate
  for (const [px, pz, r] of [[-26, -12, 2.8], [22, -16, 2.8], [26, 15, 2.8]] as const) {
    spawn('barrel', px, 0, pz, { nocol: true });
    cols.push(cylCol(px, pz, r, 0, 8.7));
    aoBlob(px, pz, 7, 7, 0.35);
  }
  // cellar shelving, kept clear of the valve manifold on the north wall
  const shelfX = -10;
  const shelfZ = -11.5;
  spawn('shelves', shelfX, 0, shelfZ, { nocol: true });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) cols.push(boxCol(shelfX + sx * 5.3, shelfZ + sz * 2.35, 0.4, 0.4, 0, 21.4));
  for (const y of [1.15, 5.6, 10.8, 16.1, 20.6]) cols.push(boxCol(shelfX, shelfZ, 10.9, 5.0, y, y + 0.8));
  for (const [jx, jy, jz, jr, jh, jc] of [
    [-13, 1.95, -11.6, 0.55, 1.4, 0xc9a25a], [-11, 1.95, -11.1, 0.45, 1.1, 0x8a9a7a], [-7.5, 1.95, -11.7, 0.5, 1.3, 0xa86a4a],
    [-12, 6.4, -11.5, 0.5, 1.2, 0x7a8a9a], [-8, 6.4, -11.8, 0.6, 1.5, 0xc9b87a],
    [-10, 11.6, -11.5, 0.55, 1.3, 0x9a7a5a],
  ] as const) {
    const jar = new THREE.Mesh(new THREE.CylinderGeometry(jr, jr, jh, 12), new THREE.MeshStandardMaterial({ color: jc, roughness: 0.6 }));
    jar.position.set(jx, jy + jh / 2, jz);
    jar.castShadow = true;
    scene.add(jar);
  }
  spawn('crate', -2, 0, 8, { s: 0.6 });
  cols.push(boxCol(-2, 8, 4.9, 2.4, 0, 2.05));
  spawn('cardboard', 16, 0, 12, { s: 0.65 });
  cols.push(boxCol(16, 12, 2.5, 3.2, 0, 2.2));
  // parkour: crates up to the first shelf level
  box(-7.5, -4.5, 0, 2.2, -17.5, -14.5, wood, { col: true });
  box(-9.5, -7.0, 2.2, 4.2, -18.5, -16.0, wood, { col: true });
  scatterPebbles(x0 + 2, 8, -20, 20, 30);
  cobweb(x0 + 1.5, 6, -20.5, 7, Math.PI / 4);
  cobweb(7, 7, 21, 6, -Math.PI / 3);

  // ---- colony nook behind the boiler
  const colonyRug = new THREE.Mesh(new THREE.CircleGeometry(4.6, 28), ctex(rugRoundTexture(['#a8543c', '#c98a4a', '#7a5a8a', '#4a7a5c']), 1, 1, { roughness: 1 }));
  colonyRug.rotation.x = -Math.PI / 2;
  colonyRug.position.set(-24, 1.25, 14);
  colonyRug.receiveShadow = true;
  scene.add(colonyRug);
  box(-28, -20, 0, 1.2, 10, 18, darkWood, { col: true, cast: false });
  const colonyLamp = new THREE.PointLight(0xffc46a, 60, 18, 2);
  colonyLamp.position.set(-24, 3.2, 14);
  scene.add(colonyLamp);
  pool(-24, 14, 7, 0xffc46a, 0.2, 1.3);
  const lantern = spawn('oillamp', -24, 1.2, 14, { s: 0.45 });
  lantern.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      const mt = m.material as THREE.MeshStandardMaterial;
      if (mt.emissive) mt.emissiveIntensity = 0.9;
    }
  });
  const lanternGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(255, 190, 110), blending: THREE.AdditiveBlending, depthWrite: false, fog: false, opacity: 0.55 }));
  lanternGlow.position.set(-24, 2.6, 14);
  lanternGlow.scale.setScalar(5);
  scene.add(lanternGlow);
  // matchbox houses with lit windows
  const matchCols = [0xb84a3c, 0x3c6ab8, 0x4a8a4c];
  for (let i = 0; i < 3; i++) {
    const hx = -27 + i * 3.1;
    const hz = 16.6;
    const hb = box(hx - 1.1, hx + 1.1, 1.2, 3.0, hz - 0.9, hz + 0.9, new THREE.MeshStandardMaterial({ color: matchCols[i], roughness: 0.8 }), { cast: false });
    void hb;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(1.6, 1.0, 4), darkWood);
    roof.position.set(hx, 3.5, hz);
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    scene.add(roof);
    const win = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.6), new THREE.MeshBasicMaterial({ color: 0xffd88a, fog: false }));
    win.position.set(hx, 2.2, hz - 0.92);
    win.rotation.y = Math.PI;
    scene.add(win);
    const door = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 1.1), new THREE.MeshStandardMaterial({ color: 0x3a2418, roughness: 0.9 }));
    door.position.set(hx + 0.1, 1.75, hz - 0.92);
    door.rotation.y = Math.PI;
    scene.add(door);
  }
  // string lights between two poles
  const stringMats: THREE.MeshBasicMaterial[] = [];
  for (const strand of [0, 1]) {
    const ax = -28 + strand * 8;
    const poleA = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 5.5, 6), darkWood);
    poleA.position.set(ax, 1.2 + 2.75, 11.2 + strand * 5.4);
    scene.add(poleA);
    const poleB = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 5.5, 6), darkWood);
    poleB.position.set(ax + 7, 1.2 + 2.75, 11.6 + strand * 5.4);
    scene.add(poleB);
    for (let k = 0; k <= 7; k++) {
      const u = k / 7;
      const bx = ax + u * 7;
      const bz = 11.4 + strand * 5.4;
      const by = 1.2 + 5.4 - Math.sin(u * Math.PI) * 1.1;
      const bulbM = new THREE.MeshBasicMaterial({ color: 0xffd88a, fog: false });
      const bulbS = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), bulbM);
      bulbS.position.set(bx, by, bz);
      scene.add(bulbS);
      stringMats.push(bulbM);
    }
  }
  // tiny table + stools + bowls + cheese wedge
  spawn('board', -24, 1.2, 15.6, { s: 0.9 });
  cols.push(boxCol(-24, 15.6, 4.0, 2.2, 1.2, 1.6, 0, { cam: false }));
  for (const [sx, sz] of [[-25.6, 14.2], [-22.4, 14.2]] as const) {
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.5, 0.7, 10), wood);
    st.position.set(sx, 1.55, sz);
    st.castShadow = true;
    scene.add(st);
  }
  for (const [bx, bz] of [[-24.6, 15.6], [-23.4, 15.6]] as const) {
    const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), cream);
    bowl.rotation.x = Math.PI;
    bowl.position.set(bx, 1.85, bz);
    scene.add(bowl);
  }
  const wedge = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.28, 3), new THREE.MeshStandardMaterial({ color: 0xffc83a, roughness: 0.5, emissive: 0x8a5200, emissiveIntensity: 0.5 }));
  wedge.position.set(-24, 1.75, 15.0);
  scene.add(wedge);
  // colony mice: the scanned mouse rig, re-coated and scaled (one animator per mouse)
  const colonyMice: Array<{ m: Mouse; baseY: number; baseRot: number; phase: number; big: boolean }> = [];
  const colonyDefs: Array<[number, number, number, [number, number, number], number, number]> = [
    [-26.8, 1.2, 14.5, [1.75, 1.5, 1.25], 0.84, 2.2],
    [-21.5, 1.2, 15.0, [2.15, 1.75, 1.4], 0.8, 4.1],
    [-24.0, 1.2, 11.4, [1.6, 1.62, 1.72], 0.86, 0.4],
    [-22.6, 1.2, 12.6, [1.95, 1.55, 1.22], 0.78, 5.5],
    [-26.0, 1.2, 12.2, [1.45, 1.25, 1.1], 0.8, 3.3],
    [-13.0, 0, -9.0, [1.95, 1.6, 1.3], 0.92, 0.9],
    [-26.2, 1.2, 15.6, [1.4, 1.2, 1.05], 0.96, 2.5],
    [-27.4, 1.2, 11.8, [1.8, 1.6, 1.35], 0.9, 4.8],
  ];
  for (const [cx, cy, cz, tint, sc, rot] of colonyDefs) {
    const m = makeMouse(assets.models.rat, tint, sc);
    m.group.position.set(cx, cy, cz);
    m.group.rotation.y = rot;
    m.mesh.castShadow = true;
    scene.add(m.group);
    const phase = colonyMice.length * 1.7;
    colonyMice.push({ m, baseY: cy, baseRot: rot, phase, big: false });
  }
  const pipM = makeMouse(assets.models.rat, [2.25, 2.05, 1.78], 1.08);
  pipM.group.position.set(-24, 1.2, 11.6);
  pipM.group.rotation.y = 0.15;
  pipM.mesh.castShadow = true;
  scene.add(pipM.group);
  colonyMice.push({ m: pipM, baseY: 1.2, baseRot: 0.15, phase: 0.6, big: true });
  // mouse hole in the west wall with warm light
  const holeGlow = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.2), new THREE.MeshBasicMaterial({ color: 0xff9a4a, fog: false }));
  holeGlow.rotation.y = Math.PI / 2;
  holeGlow.position.set(x0 + 0.12, 1.1, 14);
  scene.add(holeGlow);
  interacts.push({ id: 'pip', kind: 'npc', x: -24, y: 1.2, z: 11.6, r: 2.6, label: 'Speak to Elder Pip', district: 'cellar', used: false });
  interacts.push({ id: 'tansy', kind: 'npc', x: -13, y: 0, z: -9, r: 2.2, label: 'Talk to Tansy the Scout', district: 'cellar', used: false });
  interacts.push({ id: 'bramble', kind: 'npc', x: -26.2, y: 1.2, z: 15.6, r: 2.2, label: 'Talk to Bramble', district: 'cellar', used: false });
  interacts.push({ id: 'olive', kind: 'npc', x: -27.4, y: 1.2, z: 11.8, r: 2.2, label: 'Talk to Old Olive', district: 'cellar', used: false });

  // valve puzzle on the manifold
  const valvePuzzle = { id: 'valves', kind: 'puzzle' as const, hint: 'The red markers must point up, down, up.', x: 0, y: 1.2, z: -19.8, r: 8, label: 'Turn the three valve wheels', district: 'cellar', used: false, rot: 0, pieces: [] as NonNullable<Interact['pieces']> };
  const gaugeNeedle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.9, 0.05), new THREE.MeshBasicMaterial({ color: 0xd41e1e }));
  {
    const gauge = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.25, 20), brass);
    gauge.rotation.x = Math.PI / 2;
    gauge.position.set(0, 5.6, -21.1);
    scene.add(gauge);
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.55, 20), new THREE.MeshBasicMaterial({ color: 0xf2e8d0 }));
    face.position.set(0, 5.6, -20.95);
    scene.add(face);
    gaugeNeedle.position.set(0, 5.6, -20.9);
    gaugeNeedle.geometry.translate(0, 0.3, 0);
    gaugeNeedle.rotation.z = 0.9;
    scene.add(gaugeNeedle);
  }
  for (let i = 0; i < 3; i++) {
    const vx = -6 + i * 6;
    const vg = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.12, 8, 20), brass);
    const spoke1 = new THREE.Mesh(new THREE.BoxGeometry(0.15, 1.6, 0.15), brass);
    const spoke2 = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.15, 0.15), brass);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.4, 10), copper);
    hub.rotation.x = Math.PI / 2;
    const marker = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.28, 0.28), new THREE.MeshBasicMaterial({ color: 0xff5533 }));
    marker.position.set(0, 0.72, 0.1);
    const glow = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.07, 8, 24), new THREE.MeshBasicMaterial({ color: 0x7dff9a, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    glow.visible = false;
    vg.add(ring, spoke1, spoke2, hub, marker, glow);
    vg.position.set(vx, 2.4, -20.6);
    const a0 = [1, 3, 2][i];
    vg.rotation.z = a0 * (Math.PI / 2);
    scene.add(vg);
    valvePuzzle.pieces.push({ mesh: vg, x: vx, y: 2.4, z: -20.6, a: a0, done: a0 === [0, 2, 0][i] });
  }
  interacts.push(valvePuzzle);

  // ---------------------------------------------------------- district 2: KITCHEN
  box(14, 22, 0, 1.0, -20, -10, iron, { cast: false });
  box(28, 36, 0, 1.0, -20, -10, iron, { cast: false });
  box(50, 68, 0, 1.0, -20, -10, iron, { cast: false });
  const cabM = std(T.paintDiff, T.paintNor, 2, 1, { color: 0xa8d5c4 });
  box(14, 22, 1.0, 8.5, -20, -10, cabM, { col: true });
  box(28, 36, 1.0, 8.5, -20, -10, cabM, { col: true });
  box(50, 68, 1.0, 8.5, -20, -10, cabM, { col: true });
  for (const cx of [16, 20, 30, 34, 54, 60, 66]) {
    const h = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), brass);
    h.position.set(cx, 6.4, -9.85);
    scene.add(h);
  }
  box(14, 68, 8.5, 11.5, -20, -19.6, std(T.wtileDiff, T.wtileNor, 8, 1, { roughness: 0.35 }), { grain: 'x', cast: false }); // backsplash
  for (const [xa, xb] of [[14, 22], [28, 36], [50, 68]]) box(xa, xb, 8.5, 8.9, -20, -9.5, wood, { grain: 'x', col: true });
  spawn('stove', 24, 0, -15, { nocol: true });
  cols.push(boxCol(24, -15, 5, 6, 0, 8.5));
  const kettleG = spawn('kettle', 32, 8.9, -14.5);
  void kettleG;
  cols.push(cylCol(32, -14.5, 1.3, 8.9, 11));
  // kettle steam
  const steamSprites: THREE.Sprite[] = [];
  for (let i = 0; i < 3; i++) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(235, 242, 250), transparent: true, opacity: 0.28, depthWrite: false }));
    sp.position.set(32, 11.5 + i * 0.8, -14.5);
    sp.scale.setScalar(1.2 + i * 0.5);
    scene.add(sp);
    steamSprites.push(sp);
  }
  spawn('dtable', 40, 0, 4, { nocol: true });
  cols.push(boxCol(40, 4, 20.5, 11.5, 7.8, 8.15));
  cols.push(boxCol(40, 4, 17.4, 8.4, 0, 7.8, 0, { walk: false })); // table body: legs and apron block the mouse
  aoBlob(40, 4, 23, 14, 0.3);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) cols.push(boxCol(40 + sx * 9, 4 + sz * 5, 0.9, 0.9, 0, 7.8, 0, { cam: false }));
  // table runner + plates + cups
  const runner = new THREE.Mesh(new THREE.PlaneGeometry(16, 3.2), ctex(blanketTexture('#b84a3c', '#e8d8b8', '#3c6ab8'), 3, 1, { roughness: 1 }));
  runner.rotation.x = -Math.PI / 2;
  runner.position.set(40, 8.18, 4);
  runner.receiveShadow = true;
  scene.add(runner);
  for (const [px, pz] of [[35, 2.5], [45, 5.5]] as const) {
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 0.9, 0.12, 18), cream);
    plate.position.set(px, 8.25, pz);
    plate.castShadow = true;
    scene.add(plate);
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.26, 0.6, 12), new THREE.MeshStandardMaterial({ color: 0x3c6ab8, roughness: 0.4 }));
    cup.position.set(px + 1.4, 8.5, pz + 0.4);
    cup.castShadow = true;
    scene.add(cup);
  }
  // pendant over the table
  {
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 8, 6), iron);
    cord.position.set(40, 18, 4);
    scene.add(cord);
    const shade = new THREE.Mesh(new THREE.ConeGeometry(2.6, 2.0, 20, 1, true), new THREE.MeshStandardMaterial({ color: 0xb84a3c, roughness: 0.5, side: THREE.DoubleSide }));
    shade.position.set(40, 13.6, 4);
    scene.add(shade);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 10), new THREE.MeshBasicMaterial({ color: 0xffe0a8, fog: false }));
    bulb.position.set(40, 13.0, 4);
    scene.add(bulb);
    const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(255, 220, 170), blending: THREE.AdditiveBlending, depthWrite: false, fog: false, opacity: 0.4 }));
    gl.position.set(40, 13.0, 4);
    gl.scale.setScalar(8);
    scene.add(gl);
  }
  // stacked flour crates: the way up to the worktop for a mouse on foot
  for (let i = 0; i < 5; i++) {
    const shade = [0x8a6a48, 0x7a5a3c, 0x94704c, 0x6a4e34, 0x836043][i];
    box(52, 56, i * 1.7, (i + 1) * 1.7, -2 - (i + 1) * 2, -0 - i * 2, new THREE.MeshStandardMaterial({ color: shade, roughness: 0.92 }), { col: true });
  }
  spawn('chairW', 27, 0, 4, { ry: Math.PI / 2, nocol: true });
  cols.push(boxCol(27, 4, 4.3, 4.7, 3.9, 4.4));
  spawn('stool', 26, 0, -1, { nocol: true });
  cols.push(boxCol(26, -1, 3.8, 4.0, 5.3, 5.8));
  spawn('chairB', 54, 0, 6, { ry: -Math.PI / 2, nocol: true });
  cols.push(boxCol(54, 6, 4.5, 4.5, 4.1, 4.65));
  spawn('cake', 43, 8.15, 4, { s: 1.5 });
  cols.push(cylCol(43, 4, 1.7, 8.15, 9.6, { cam: false }));
  spawn('croissant', 36, 8.15, 2, { s: 1.3 });
  spawn('apple', 34, 8.15, 5.5, { s: 1.3 });
  // pantry shelf with glass jars + spice-rack steps (parkour up)
  box(58, 68, 13.6, 14.1, -20, -17.2, wood, { col: true });
  for (const bx of [59, 67]) box(bx - 0.25, bx + 0.25, 12.2, 14, -20, -17.6, iron, { cast: false });
  box(64, 67.5, 9.0, 10.6, -16.5, -13.5, wood, { col: true }); // rack step 1
  box(60.5, 64, 10.6, 12.4, -16.5, -13.5, wood, { col: true }); // rack step 2
  for (const [jx, jy, jz] of [[65.5, 10.6, -15], [62, 12.4, -15]] as const) {
    const sj = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 1.0, 10), new THREE.MeshStandardMaterial({ color: 0xc98a4a, roughness: 0.7 }));
    sj.position.set(jx, jy + 0.5, jz);
    scene.add(sj);
  }
  const jarPuzzle = { id: 'jars', kind: 'puzzle' as const, hint: 'Each jar belongs on the ring of its own colour.', x: 63, y: 14.1, z: -18.6, r: 6.5, label: 'Arrange the spice jars', district: 'kitchen', used: false, pieces: [] as NonNullable<Interact['pieces']> };
  const jarCols = [0xd9a441, 0xa84b36, 0x6a9a5e];
  const jarGlassM = new THREE.MeshStandardMaterial({ color: 0xe8f0e8, roughness: 0.1, metalness: 0, transparent: true, opacity: 0.4 });
  const slotX = [59.5, 63, 66.5];
  for (let i = 0; i < 3; i++) {
    const jg = new THREE.Group();
    const contents = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 1.5, 14), new THREE.MeshStandardMaterial({ color: jarCols[i], roughness: 0.8 }));
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.65, 2.2, 16), jarGlassM);
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.28, 16), brass);
    lid.position.y = 1.2;
    const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.45), cream);
    tag.position.set(0, 0.1, 0.66);
    jg.add(contents, glass, lid, tag);
    jg.position.set(slotX[i], 15.2, -18.6);
    jg.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = true;
    });
    scene.add(jg);
    // the painted ring under each jar is the clue: match the jar's colour to the ring
    const mark = new THREE.Mesh(new THREE.RingGeometry(0.85, 1.05, 20), new THREE.MeshBasicMaterial({ color: jarCols[i], side: THREE.DoubleSide, transparent: true, opacity: 0.9 }));
    mark.rotation.x = -Math.PI / 2;
    mark.position.set(slotX[i], 14.02, -18.6);
    scene.add(mark);
    jg.userData.mark = mark;
    jg.userData.matchCol = jarCols[i];
    jg.userData.slotX = slotX;
    jg.userData.slot = [1, 2, 0][i];
    jg.position.x = slotX[[1, 2, 0][i]];
    jarPuzzle.pieces.push({ mesh: jg, x: slotX[i], y: 15.2, z: -18.6, a: [1, 2, 0][i], done: false });
  }
  interacts.push(jarPuzzle);

  // sink run beneath the window, with the crowded sill from the kitchen reference
  box(36, 56, 0, 8.6, 17.4, 23.4, cabM, { col: true });
  box(35.4, 56.6, 8.6, 9.05, 16.9, 23.8, std(T.wtileDiff, T.wtileNor, 6, 1, { roughness: 0.4 }), { col: true, grain: 'x' });
  box(42, 50, 8.95, 9.35, 18.9, 22.4, iron, { cast: false });
  box(42.4, 49.6, 9.3, 9.32, 19.3, 22.0, new THREE.MeshStandardMaterial({ color: 0x1a1d20, roughness: 0.35, metalness: 0.6 }), { cast: false });
  for (const fx of [44.4, 47.6]) {
    const tap = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 2.6, 8), brass);
    tap.position.set(fx, 10.7, 22.8);
    scene.add(tap);
    const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 1.8, 8), brass);
    spout.rotation.x = Math.PI / 2;
    spout.position.set(fx, 11.9, 21.9);
    scene.add(spout);
  }
  box(35.0, 57.0, 9.05, 9.5, 23.0, 23.85, wood, { grain: 'x', cast: false }); // wide sill
  for (let i = 0; i < 11; i++) {
    const jarR = 0.42 + R() * 0.22;
    const jc = [0xc9a25a, 0x8a9a7a, 0xb87a5a, 0xe0d8c0, 0x7a8a9a][i % 5];
    const jt = new THREE.Mesh(new THREE.CylinderGeometry(jarR, jarR, 0.9 + R() * 1.1, 10), new THREE.MeshStandardMaterial({ color: jc, roughness: 0.35, transparent: true, opacity: 0.85 }));
    jt.position.set(35.9 + i * 1.9, 10.0 + (jt.geometry as THREE.CylinderGeometry).parameters.height / 2, 23.4 + (R() - 0.5) * 0.3);
    jt.castShadow = true;
    scene.add(jt);
  }
  // hanging pan rail above the sink
  box(37, 55, 12.15, 12.3, 22.55, 22.72, iron, { cast: false });
  for (const [px, pr] of [[39, 1.05], [43.5, 0.8], [48, 1.25], [52.5, 0.95]] as const) {
    const hook = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 6), iron);
    hook.position.set(px, 11.75, 22.63);
    scene.add(hook);
    const pan = new THREE.Mesh(new THREE.CylinderGeometry(pr, pr * 0.92, 0.55, 14), copper);
    pan.rotation.x = Math.PI / 2;
    pan.position.set(px, 11.0, 22.63);
    pan.castShadow = true;
    scene.add(pan);
  }
  // copper pots on the range
  for (const [px, pz, pr] of [[21.5, -16.5, 0.9], [26, -13.2, 0.7], [24.5, -16.8, 0.55]] as const) {
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(pr, pr * 0.9, 0.9, 14), copper);
    pot.position.set(px, 9.35, pz);
    pot.castShadow = true;
    scene.add(pot);
  }

  // ---------------------------------------------------------- district 3: LIVING ROOM
  const persian = new THREE.Mesh(new THREE.PlaneGeometry(26, 18), ctex(rugTexture('#7a2e2a', '#a83c32', '#d8a858'), 1, 1, { roughness: 1 }));
  persian.rotation.x = -Math.PI / 2;
  persian.position.set(-12, 0.06, -54);
  persian.receiveShadow = true;
  scene.add(persian);
  spawn('psofa', -12, 0, -74, { ry: 0, nocol: true });
  cols.push(boxCol(-12, -71, 24, 7.9, 0, 12.8));
  aoBlob(-12, -71, 25, 9, 0.35);
  // sofa cushions + throw blanket fort
  const blanketM = ctex(blanketTexture('#8a3c32', '#d8c8a8', '#3c5a8a'), 2, 2, { roughness: 1, side: THREE.DoubleSide });
  for (const [cx, cy, cz, ry] of [[-18, 12.2, -71, 0.2], [-6, 12.2, -71, -0.15]] as const) {
    const cu = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.6, 3.4), blanketM);
    cu.position.set(cx, cy, cz);
    cu.rotation.y = ry;
    cu.castShadow = true;
    scene.add(cu);
  }
  const fort = new THREE.Mesh(new THREE.PlaneGeometry(9, 7, 10, 6), blanketM);
  {
    const p = fort.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 0.8) * 0.5 + Math.cos(p.getY(i) * 0.9) * 0.4);
    fort.geometry.computeVertexNormals();
  }
  fort.position.set(-12, 9.5, -66.5);
  fort.rotation.x = -0.5;
  fort.castShadow = true;
  scene.add(fort);
  spawn('ottoman', -12, 0, -58, { nocol: true });
  cols.push(boxCol(-12, -58, 8.8, 6.2, 0, 6.2));
  aoBlob(-12, -58, 10, 8, 0.3);
  spawn('armchair', -25, 0, -54, { ry: Math.PI / 2, nocol: true });
  cols.push(boxCol(-25, -54, 8.4, 7.7, 0, 10.6));
  spawn('armchair', 2, 0, -54, { ry: -Math.PI / 2, nocol: true });
  cols.push(boxCol(2, -54, 8.4, 7.7, 0, 10.6));
  // side table with tea + books + game console (the human's!)
  const sideT = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.2, 0.4, 18), wood);
  sideT.position.set(6.5, 5.2, -62);
  sideT.castShadow = true;
  scene.add(sideT);
  const sideL = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, 5.2, 10), darkWood);
  sideL.position.set(6.5, 2.6, -62);
  scene.add(sideL);
  cols.push(cylCol(6.5, -62, 2.4, 0, 5.4));
  spawn('console_', 6.5, 5.4, -62, { s: 0.9 });
  spawn('gamepad', 5.2, 5.4, -61, { s: 0.9 });
  const teacup = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.3, 0.55, 12), cream);
  teacup.position.set(7.6, 5.7, -62.8);
  scene.add(teacup);
  bookRow(-28, -40, true, 11, [2, 6.5, 11, 15.5]);
  bookRow(14, -76, true, 11, [2, 6.5, 11, 15.5]);
  spawn('bookshelf', -28, 0, -40, { ry: Math.PI / 2, nocol: true });
  cols.push(boxCol(-28, -40, 5.8, 13.8, 0, 20.6));
  spawn('bookshelf', 14, 0, -76, { ry: -Math.PI / 2, nocol: true });
  cols.push(boxCol(14, -76, 5.8, 13.8, 0, 20.6));
  // fireplace with animated fire
  const brickM = std(T.brickDiff, T.brickNor, 3, 2, { color: 0xc4a58c });
  box(-3, 9, 0, 14, -82, -78, brickM, { col: true });
  box(-4, 10, 14, 15, -82, -76.5, wood, { grain: 'x', col: true });
  box(0.5, 5.5, 0, 6.5, -78.4, -77.6, new THREE.MeshStandardMaterial({ color: 0x0a0806, roughness: 1 }), { cast: false }); // firebox
  for (const [lx, lz, ry] of [[1.5, -77.9, 0.3], [4.5, -77.9, -0.2], [3, -77.8, 1.2]] as const) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.4, 3.2, 8), darkWood);
    log.rotation.z = Math.PI / 2;
    log.rotation.y = ry;
    log.position.set(lx, 0.8, lz);
    scene.add(log);
  }
  const fireLight = new THREE.PointLight(0xff6a22, 90, 24, 2);
  fireLight.position.set(3, 3.5, -76.5);
  scene.add(fireLight);
  const flameM = flameTexture();
  const flames: THREE.Sprite[] = [];
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameM, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, opacity: 0.9 }));
    f.position.set(1.8 + i * 0.8, 2.2, -77.9);
    f.scale.set(1.6, 2.6, 1);
    scene.add(f);
    flames.push(f);
  }
  const emberGeo = new THREE.BufferGeometry();
  const EMB_N = 26;
  const emberPos = new Float32Array(EMB_N * 3);
  for (let i = 0; i < EMB_N; i++) {
    emberPos[i * 3] = 1.5 + R() * 3;
    emberPos[i * 3 + 1] = 1 + R() * 5;
    emberPos[i * 3 + 2] = -77.9 + (R() - 0.5);
  }
  emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPos, 3));
  const embers = new THREE.Points(emberGeo, new THREE.PointsMaterial({ map: glowTexture(255, 150, 60), size: 0.5, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }));
  embers.frustumCulled = false;
  scene.add(embers);
  pool(3, -74.5, 8, 0xff7a30, 0.25);
  // library steps up to the mantel (parkour)
  const stepCols = [0x7a2e2a, 0x2e4a6e, 0x2e5a3a, 0x8a6a2a, 0x5a2e6e, 0xa8542e, 0x2e6a7a];
  for (let i = 0; i < 7; i++) {
    const top = 1.9 * (i + 1);
    box(6, 9, top - 1.9, top, -69.4 - i * 1.4, -68 - i * 1.4, new THREE.MeshStandardMaterial({ color: stepCols[i], roughness: 0.85 }), { col: true });
  }
  spawn('mantelClock', 7.6, 15, -79.5, { s: 1.1 });
  // clock face + dials puzzle
  const clockFace = new THREE.Mesh(new THREE.CircleGeometry(2.6, 28), new THREE.MeshBasicMaterial({ map: clockFaceTexture(), fog: false }));
  clockFace.position.set(3, 21.5, -79.4);
  scene.add(clockFace);
  const clockPuzzle = { id: 'dials', kind: 'puzzle' as const, hint: 'The wall clock above the mantel reads 2 · 0 · 2.', x: 3, y: 15, z: -77, r: 6.5, label: 'Set the mantel clock dials', district: 'living', used: false, pieces: [] as NonNullable<Interact['pieces']> };
  box(-3, 9, 16.2, 19.2, -80.5, -79.8, darkWood, { cast: false }); // dial housing
  for (let i = 0; i < 3; i++) {
    const dg = new THREE.Group();
    const dial = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 0.3, 20), brass);
    dial.rotation.x = Math.PI / 2;
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.6, 0.1), new THREE.MeshBasicMaterial({ color: 0xd41e1e }));
    hand.position.y = 0.45;
    const pipDot = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshBasicMaterial({ color: 0x7dff9a, fog: false }));
    pipDot.position.set(0, -1.25, 0.18);
    pipDot.visible = false;
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.92, 24), new THREE.MeshBasicMaterial({ map: dialFaceTexture(), fog: false }));
    face.position.z = 0.16;
    dg.add(dial, hand, pipDot, face);
    dg.position.set(-1 + i * 4, 17.6, -79.5);
    scene.add(dg);
    const a0 = [1, 3, 1][i];
    dg.rotation.z = a0 * (Math.PI / 2);
    clockPuzzle.pieces.push({ mesh: dg, x: -1 + i * 4, y: 17.6, z: -79.5, a: a0, done: a0 === [2, 0, 2][i] });
  }
  interacts.push(clockPuzzle);
  {
    const card = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.4), new THREE.MeshStandardMaterial({ map: noteTexture(['THE MANTEL', 'CLOCK READS', '2 · 0 · 2']), roughness: 0.92, side: THREE.DoubleSide }));
    card.position.set(-5.6, 17.4, -79.7);
    scene.add(card);
    const pin = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), brass);
    pin.position.set(-5.6, 18.4, -79.6);
    scene.add(pin);
  }
  {
    // chimney breast above the mantel carries the landscape, like the reference
    box(-3, 9, 15, H - 1.2, -84, -80, brickM, { col: true, cast: false });
    const art = new THREE.Mesh(new THREE.PlaneGeometry(8.4, 5.6), new THREE.MeshStandardMaterial({ map: paintingTexture(), roughness: 0.82 }));
    art.position.set(3, 21.2, -79.94);
    scene.add(art);
    const fr = new THREE.MeshStandardMaterial({ color: 0x3a2a1c, roughness: 0.7 });
    box(-1.4, 7.4, 18.2, 18.7, -80.02, -79.9, fr, { cast: false });
    box(-1.4, 7.4, 24.2, 24.7, -80.02, -79.9, fr, { cast: false });
    box(-1.4, -0.9, 18.2, 24.7, -80.02, -79.9, fr, { cast: false });
    box(6.9, 7.4, 18.2, 24.7, -80.02, -79.9, fr, { cast: false });
  }
  spawn('frame', -8, 20, -81.8, { s: 1.4, ry: Math.PI });
  spawn('gclock', -6.4, 0, -81.4, { nocol: true });
  cols.push(boxCol(-6.4, -80.0, 6.2, 4.2, 0, 21.9));
  spawn('mirror', -14, 18, -22.5, { s: 1.3, ry: Math.PI });
  spawn('plant', -26, 0, -30, { s: 1.2, nocol: true });
  cols.push(cylCol(-26, -30, 1.2, 0, 3.2, { cam: false }));
  spawn('dartboard', 6.5, 16, -23.2, { s: 1.2, ry: Math.PI });
  const letter = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 2.2), new THREE.MeshStandardMaterial({ map: noteTexture(['To whoever lives', 'in the walls:', 'You are not', 'a pest to me.', '— E.']), roughness: 0.9, side: THREE.DoubleSide }));
  letter.rotation.x = -Math.PI / 2;
  letter.rotation.z = 0.4;
  letter.position.set(-12, 0.12, -46);
  scene.add(letter);
  const letterGlow = new THREE.Mesh(new THREE.RingGeometry(1.3, 1.6, 24), new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.5, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
  letterGlow.rotation.x = -Math.PI / 2;
  letterGlow.position.set(-12, 0.1, -46);
  scene.add(letterGlow);
  interacts.push({ id: 'letter', kind: 'note', x: -12, y: 0, z: -46, r: 2, label: 'Read the folded letter', district: 'living', used: false });

  // ---------------------------------------------------------- district 4: STUDY
  const runnerM = new THREE.Mesh(new THREE.PlaneGeometry(8, 34), ctex(rugTexture('#2e4a3e', '#3c5a4c', '#c8a858'), 1, 2, { roughness: 1 }));
  runnerM.rotation.x = -Math.PI / 2;
  runnerM.position.set(40, 0.05, -53);
  runnerM.receiveShadow = true;
  scene.add(runnerM);
  spawn('officeDesk', 40, 0, -60, { nocol: true });
  cols.push(boxCol(40, -60, 20, 9.6, 7.4, 7.9));
  cols.push(boxCol(40, -60, 17.4, 7.6, 0, 7.4, 0, { walk: false })); // desk body
  aoBlob(40, -60, 22, 12, 0.3);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) cols.push(boxCol(40 + sx * 9, -60 + sz * 4, 1.0, 1.0, 0, 7.4, 0, { cam: false }));
  // desk dressing: papers, ink, quill, books
  for (let i = 0; i < 5; i++) {
    const pg = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 2.0), new THREE.MeshStandardMaterial({ map: pageTexture(), roughness: 0.9, side: THREE.DoubleSide }));
    pg.rotation.x = -Math.PI / 2;
    pg.rotation.z = R() * 1.2 - 0.6;
    pg.position.set(33 + R() * 10, 7.95 + i * 0.015, -62 + R() * 5);
    scene.add(pg);
  }
  const inkpot = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.42, 0.6, 12), new THREE.MeshStandardMaterial({ color: 0x1a1a2a, roughness: 0.3 }));
  inkpot.position.set(44.5, 8.2, -57);
  scene.add(inkpot);
  const quill = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 2.4, 6), cream);
  const feather = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 1.8), new THREE.MeshStandardMaterial({ color: 0xf2ead8, roughness: 0.9, side: THREE.DoubleSide }));
  feather.position.y = 0.6;
  quill.add(shaft, feather);
  quill.position.set(44.5, 9.2, -57);
  quill.rotation.z = 0.5;
  scene.add(quill);
  // banker's lamp with green shade
  const bankBase = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.7, 0.3, 12), brass);
  bankBase.position.set(45, 8.05, -62);
  scene.add(bankBase);
  const bankArm = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 2.6, 8), brass);
  bankArm.position.set(45, 9.3, -62);
  scene.add(bankArm);
  const bankShade = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 0.9, 14, 1, true), new THREE.MeshStandardMaterial({ color: 0x1e5a3c, roughness: 0.4, side: THREE.DoubleSide, emissive: 0x1e5a3c, emissiveIntensity: 0.4 }));
  bankShade.position.set(45, 10.6, -62);
  scene.add(bankShade);
  const bankGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(180, 255, 200), blending: THREE.AdditiveBlending, depthWrite: false, fog: false, opacity: 0.4 }));
  bankGlow.position.set(45, 10.2, -62);
  bankGlow.scale.setScalar(6);
  scene.add(bankGlow);
  pool(45, -60, 6, 0xbfffd8, 0.18, 7.95);
  spawn('desklamp', 35, 7.9, -62, { s: 1.0 });
  spawn('laptop', 37, 7.9, -59, { s: 0.8 });
  cols.push(boxCol(37, -59, 5.3, 3.8, 7.9, 12.2, 0, { cam: false }));
  const laptopGlow = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 2.8), new THREE.MeshBasicMaterial({ color: 0xbfe0ff, fog: false }));
  laptopGlow.position.set(37, 10.4, -60.6);
  laptopGlow.rotation.x = -0.25;
  laptopGlow.rotation.y = Math.PI;
  scene.add(laptopGlow);
  spawn('clipboard', 42, 7.9, -58, { s: 0.8 });
  bookRow(68, -72, true, 11, [2, 6.5, 11, 15.5]);
  bookRow(14, -72, true, 11, [2, 6.5, 11, 15.5]);
  spawn('bookshelf', 68, 0, -72, { ry: -Math.PI / 2 });
  cols.push(boxCol(68, -72, 5.8, 13.8, 0, 20.6));
  spawn('bookshelf', 14, 0, -72, { ry: Math.PI / 2 });
  cols.push(boxCol(14, -72, 5.8, 13.8, 0, 20.6));
  spawn('bookshelf', 32, 0, -82.7, { nocol: true });
  cols.push(boxCol(32, -82.7, 5.8, 13.8, 0, 20.6));
  bookRow(32, -82.0, false, 11, [2, 6.5, 11, 15.5]);
  spawn('bookshelf', 58, 0, -82.7, { nocol: true });
  cols.push(boxCol(58, -82.7, 5.8, 13.8, 0, 20.6));
  bookRow(58, -82.0, false, 11, [2, 6.5, 11, 15.5]);
  spawn('armchair', 22, 0, -66, { ry: -Math.PI / 2, nocol: true });
  cols.push(boxCol(22, -66, 8.4, 7.7, 0, 10.6));
  aoBlob(22, -66, 9, 8, 0.32);
  spawn('trashCan', 52, 0, -52, { s: 0.8, nocol: true });
  cols.push(cylCol(52, -52, 1.4, 0, 7.3));
  for (let i = 0; i < 4; i++) {
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 6), cream);
    ball.position.set(50 + R() * 4, 0.35, -50 + R() * 3);
    ball.castShadow = true;
    scene.add(ball);
  }
  const pendulum = new THREE.Group();
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 6, 6), brass);
  rod.position.y = -3;
  const bob = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 0.25, 16), brass);
  bob.rotation.x = Math.PI / 2;
  bob.position.y = -6;
  pendulum.add(rod, bob);
  pendulum.position.set(-6.4, 14, -81.4);
  scene.add(pendulum);
  spawn('ukulele', 62, 0, -44, { s: 1.2, rz: 0.35 });
  // parkour up to the desk: four stacked book crates, one hop each
  const studySteps = [0x7a2e2a, 0x2e4a6e, 0x8a6a2a, 0x2e5a3a];
  for (let i = 0; i < 4; i++) {
    box(31, 34.5, i * 1.9, (i + 1) * 1.9, -43 - (i + 1) * 2.8, -43 - i * 2.8, new THREE.MeshStandardMaterial({ color: studySteps[i], roughness: 0.86 }), { col: true });
  }
  spawn('stool', 28, 0, -45, { s: 0.9 });
  cols.push(boxCol(28, -45, 3.4, 3.6, 0, 5.2));
  // candles puzzle with brass holders + glow
  const candlePuzzle = { id: 'candles', kind: 'puzzle' as const, hint: 'The books name the order: cook, poetry, letters.', x: 36.6, y: 7.9, z: -58, r: 9, label: 'Light the candles in order', district: 'study', used: false, order: [] as number[], pieces: [] as NonNullable<Interact['pieces']> };
  const candleTitles = ['LETTERS', 'COOK', 'POETRY'];
  for (let i = 0; i < 3; i++) {
    const cx = 34 + i * 2.6;
    const cg = new THREE.Group();
    const holder = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.65, 0.25, 12), brass);
    const wax = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.4, 1.6, 12), cream);
    wax.position.y = 0.9;
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.65, 8), new THREE.MeshBasicMaterial({ color: 0xffc040, fog: false }));
    flame.position.y = 2.0;
    flame.visible = false;
    const cglow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(255, 190, 110), blending: THREE.AdditiveBlending, depthWrite: false, fog: false, opacity: 0.6 }));
    cglow.position.y = 2.0;
    cglow.scale.setScalar(3);
    cglow.visible = false;
    cg.add(holder, wax, flame, cglow);
    cg.position.set(cx, 7.95, -56);
    scene.add(cg);
    // the little book in front of each candle names it, and the titles give the order
    const bk = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.4, 1.1), new THREE.MeshStandardMaterial({ color: bookCols[i * 2], roughness: 0.85 }));
    bk.position.set(cx, 8.12, -54.3);
    bk.castShadow = true;
    scene.add(bk);
    const cover = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 0.95), new THREE.MeshStandardMaterial({ map: bookTitleTexture(candleTitles[i]), roughness: 0.92, side: THREE.DoubleSide }));
    cover.position.set(cx, 8.62, -53.85);
    cover.rotation.x = -0.5;
    scene.add(cover);
    candlePuzzle.pieces.push({ mesh: cg, x: cx, y: 7.95, z: -56, a: i, done: false });
  }
  interacts.push(candlePuzzle);
  const button = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.18, 16), brass);
  button.position.set(46, 7.98, -58);
  scene.add(button);
  const kindGlow = new THREE.Mesh(new THREE.RingGeometry(0.7, 0.95, 20), new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.6, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
  kindGlow.rotation.x = -Math.PI / 2;
  kindGlow.position.set(46, 7.96, -58);
  scene.add(kindGlow);
  interacts.push({ id: 'kindness', kind: 'kindness', x: 46, y: 7.9, z: -58, r: 2.2, label: 'Leave a shiny button for the human', district: 'study', used: false });

  // ---------------------------------------------------------- district 5: BEDROOM (night)
  spawn('daybed', -16, 0, -128, { nocol: true });
  // bed with crawl space: mattress slab + legs + headboard (buttons hide underneath)
  cols.push(boxCol(-16, -128, 19.8, 8.6, 6.0, 11.3));
  cols.push(boxCol(-16, -128, 17.8, 6.6, 2.5, 6.0, 0, { walk: false })); // bed frame body (clear crawl space below)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) cols.push(boxCol(-16 + sx * 9, -128 + sz * 3.6, 1.0, 1.0, 0, 6.0, 0, { cam: false }));
  const bedBlanket = new THREE.Mesh(new THREE.PlaneGeometry(14, 7.5, 12, 8), ctex(patchworkTexture(), 1.6, 0.9, { roughness: 1, side: THREE.DoubleSide }));
  {
    const p = bedBlanket.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 0.9) * 0.35 + Math.cos(p.getY(i) * 1.1) * 0.3);
    bedBlanket.geometry.computeVertexNormals();
  }
  bedBlanket.rotation.x = -Math.PI / 2;
  bedBlanket.position.set(-16, 11.5, -127);
  bedBlanket.castShadow = true;
  bedBlanket.receiveShadow = true;
  scene.add(bedBlanket);
  {
    // plank headboard wall, warm as the bedroom reference
    const planks = ctex(woodFloorTexture('#8a4a2a', '#331408', 77), 3, 3, { roughness: 0.86 });
    box(-27, -5, 0, 12.4, -134.2, -133.4, planks, { cast: false });
    box(-27.3, -26.7, 0, 13.0, -134.4, -133.2, darkWood, { cast: false });
    box(-5.3, -4.7, 0, 13.0, -134.4, -133.2, darkWood, { cast: false });
    box(-27.3, -4.7, 12.4, 13.0, -134.4, -133.2, darkWood, { cast: false });
  }
  for (const px of [-21, -11]) {
    const pillow = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.4, 2.6), cream);
    pillow.position.set(px, 11.9, -130.5);
    pillow.rotation.y = (R() - 0.5) * 0.2;
    pillow.castShadow = true;
    scene.add(pillow);
  }
  spawn('nightstand', -28, 0, -128, { nocol: true });
  cols.push(boxCol(-28, -128, 5.6, 4.2, 0, 7));
  spawn('oillamp', -28, 7, -128, { s: 0.8 });
  const nightGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(255, 200, 140), blending: THREE.AdditiveBlending, depthWrite: false, fog: false, opacity: 0.5 }));
  nightGlow.position.set(-28, 8.6, -128);
  nightGlow.scale.setScalar(6);
  scene.add(nightGlow);
  pool(-28, -128, 6, 0xffc890, 0.2);
  // moths around the lamp
  const moths: THREE.Sprite[] = [];
  for (let i = 0; i < 2; i++) {
    const mo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(240, 235, 220), transparent: true, opacity: 0.8, depthWrite: false }));
    mo.scale.setScalar(0.4);
    scene.add(mo);
    moths.push(mo);
  }
  const waterGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.35, 0.9, 12), new THREE.MeshStandardMaterial({ color: 0xcfe0f0, roughness: 0.1, transparent: true, opacity: 0.5 }));
  waterGlass.position.set(-26.6, 7.45, -128.6);
  scene.add(waterGlass);
  for (const [fx, fy, fz, fs] of [[-26, 19.5, -147.6, 1.35], [1.5, 18.5, -147.6, 1.05]] as const) {
    spawn('frame', fx, fy, fz, { s: fs, nocol: true });
  }
  spawn('vdrawers', 2, 0, -138, { nocol: true });
  cols.push(boxCol(2, -135.5, 17.2, 10.1, 0, 10.9));
  spawn('mirror', 2, 16, -144.3, { s: 1.4 });
  spawn('suitcase', -22, 0, -94, { s: 0.8, nocol: true });
  cols.push(boxCol(-22, -94, 12.8, 1.7, 0, 4.6));
  for (const [sx, col] of [[-24, 0xb84a3c], [-21.5, 0x3c6ab8], [-19.5, 0x4a8a4c]] as const) {
    const sticker = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.0), new THREE.MeshBasicMaterial({ color: col }));
    sticker.position.set(sx, 2.6, -93.1);
    scene.add(sticker);
  }
  // parkour: books → nightstand → headboard ledge → bed
  // a staggered stack of books: one honest step at a time up to the nightstand
  box(-30.5, -28.0, 0, 2.0, -119.0, -116.5, new THREE.MeshStandardMaterial({ color: 0x2e4a6e, roughness: 0.85 }), { col: true });
  box(-30.5, -28.0, 2.0, 3.8, -121.5, -119.0, new THREE.MeshStandardMaterial({ color: 0x7a2e2a, roughness: 0.85 }), { col: true });
  box(-30.5, -28.0, 3.8, 5.6, -124.0, -121.5, new THREE.MeshStandardMaterial({ color: 0x2e5a3a, roughness: 0.85 }), { col: true });
  box(-30.4, -27.6, 7.0, 8.4, -130.0, -127.6, new THREE.MeshStandardMaterial({ color: 0x8a6a2a, roughness: 0.85 }), { col: true }); // books on the nightstand
  box(-26.5, -20.5, 8.6, 9.2, -132.5, -130.5, wood, { col: true }); // headboard ledge
  box(-26.4, -21.6, 9.2, 10.6, -134.0, -132.55, new THREE.MeshStandardMaterial({ color: 0x9a4a5a, roughness: 1 }), { col: true }); // upper pillow ledge
  // the cat: a tabby-and-white donut curled on the cushion (built from the reference photos)
  const cat = new HouseCat();
  const cushion = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.9, 1.0, 28), ctex(blanketTexture('#94414f', '#d8a8a8', '#5a2e42'), 2, 1, { roughness: 1 }));
  cushion.position.set(-8, 0.5, -96);
  cushion.receiveShadow = true;
  cushion.castShadow = true;
  scene.add(cushion);
  cat.setPosition(-8, 1.0, -96);
  cat.group.rotation.y = 0.7;
  scene.add(cat.group);
  const catPos = cat.pos.clone();
  cols.push(cylCol(-8, -96, 3.3, 0, 3.2, { cam: false }));
  const buttonPuzzle = { id: 'buttons', kind: 'puzzle' as const, hint: 'Soft steps: left, right, middle.', x: -16, y: 0, z: -124.5, r: 10, label: 'Press the three buttons under the bed', district: 'bedroom', used: false, pieces: [] as NonNullable<Interact['pieces']> };
  for (let i = 0; i < 3; i++) {
    const bg = new THREE.Group();
    const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.12, 16), iron);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.2, 16), brass);
    disc.position.y = 0.1;
    const glow = new THREE.Mesh(new THREE.CircleGeometry(0.85, 18), new THREE.MeshBasicMaterial({ color: 0xff7060, transparent: true, opacity: 0.35, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = 0.02;
    bg.add(sock, disc, glow);
    bg.position.set(-22 + i * 6, 0.1, -124.5);
    scene.add(bg);
    bg.userData.glow = glow;
    bg.userData.disc = disc;
    buttonPuzzle.pieces.push({ mesh: bg, x: -22 + i * 6, y: 0.1, z: -124.5, a: 0, done: false });
  }
  interacts.push(buttonPuzzle);

  // ---------------------------------------------------------- district 6: ATTIC
  for (let i = 0; i < 8; i++) box(10, 70, 22, 24, -140 + i * 7, -138 + i * 7, darkWood, { grain: 'x', cast: false });
  // rafter walkway (parkour in the sky) + wall brackets up
  box(20, 60, 20.6, 21.2, -112, -109.5, wood, { col: true, grain: 'x' });
  box(20, 20.6, 18, 21.2, -112, -109.5, darkWood, { cast: false });
  box(59.4, 60, 18, 21.2, -112, -109.5, darkWood, { cast: false });
  // stacked luggage beside the clockwork chest
  box(44, 48, 0, 2.2, -122, -118, new THREE.MeshStandardMaterial({ color: 0x6a4a2e, roughness: 0.9 }), { col: true });
  box(44, 48, 2.2, 4.2, -118, -114, new THREE.MeshStandardMaterial({ color: 0x3c5a6a, roughness: 0.9 }), { col: true });
  box(45, 48, 4.2, 6.2, -116, -112, new THREE.MeshStandardMaterial({ color: 0x7a3e34, roughness: 0.9 }), { col: true });
  box(45, 48, 6.2, 8.0, -114, -110, new THREE.MeshStandardMaterial({ color: 0x4a5a3a, roughness: 0.9 }), { col: true });
  // wall brackets climb from the chest to the rafter walkway
  const bracketSteps: Array<[number, number, number, number]> = [
    [62, 65.5, 9.6, 10.4], [62, 65.5, 11.0, 11.8], [62, 65.5, 12.4, 13.2], [62, 65.5, 13.8, 14.6],
    [62, 65.5, 15.2, 16.0], [62, 65.5, 16.6, 17.4], [62, 65.5, 18.0, 18.8], [62, 65.5, 19.4, 20.2],
  ];
  for (const [xa, xb, ya, yb] of bracketSteps) box(xa, xb, ya, yb, -116, -112.5, wood, { col: true });
  const atticLadder = new THREE.Group();
  for (const sx of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 12, 8), wood);
    rail.position.set(sx * 1.2, 6, 0);
    atticLadder.add(rail);
  }
  for (let i = 0; i < 6; i++) {
    const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 2.4, 8), wood);
    rung.rotation.z = Math.PI / 2;
    rung.position.set(0, 1 + i * 2, 0);
    atticLadder.add(rung);
  }
  atticLadder.position.set(64.5, 9, -111.5);
  atticLadder.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) o.castShadow = true;
  });
  scene.add(atticLadder);
  // A-frame trusses, braces and a ridge beam — the attic reference is all exposed timber
  const beam = (ax: number, ay: number, bx: number, by: number, z: number, th: number, mat: THREE.Material) => {
    const len = Math.hypot(bx - ax, by - ay);
    const m = new THREE.Mesh(new THREE.BoxGeometry(len, th, th * 1.6), mat);
    m.position.set((ax + bx) / 2, (ay + by) / 2, z);
    m.rotation.z = Math.atan2(by - ay, bx - ax);
    m.castShadow = true;
    scene.add(m);
  };
  for (const tz of [-142, -128, -96, -88]) {
    beam(10, 20.5, 41, 26.6, tz, 1.05, darkWood);
    beam(41, 26.6, 72, 20.5, tz, 1.05, darkWood);
    beam(10, 20.5, 72, 20.5, tz, 0.85, darkWood);
    beam(41, 20.5, 41, 26.6, tz, 0.8, darkWood);
    // knee braces
    beam(41, 22.8, 30, 20.5, tz, 0.55, darkWood);
    beam(41, 22.8, 52, 20.5, tz, 0.55, darkWood);
  }
  beam(10, 26.6, 72, 26.6, -114, 0.9, darkWood); // ridge
  // sunbeam through the attic + dust
  const atticShaft = new THREE.Mesh(new THREE.PlaneGeometry(10, 22), new THREE.MeshBasicMaterial({ map: shaftTintTexture(255, 225, 170), transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  atticShaft.position.set(40, 13, -116);
  atticShaft.rotation.set(0.35, 0.4, 0.1);
  atticShaft.renderOrder = 4;
  scene.add(atticShaft);
  pool(38, -112, 8, 0xffdf9a, 0.22);
  spawn('suitcase', 20, 0, -136, { s: 1.5, ry: 0.2, nocol: true });
  cols.push(boxCol(20, -136, 24, 3.4, 0, 8.5, 0.2));
  spawn('suitcase', 56, 0, -100, { s: 1.1, ry: -0.3, nocol: true });
  cols.push(boxCol(56, -100, 17.6, 2.3, 0, 6.3, -0.3));
  // open trunk with folded clothes
  box(24, 32, 0, 4.5, -104, -98, darkWood, { col: true });
  const lid = box(24, 32, 4.5, 5.2, -104.5, -103.5, darkWood, {});
  lid.rotation.x = -0.9;
  for (let i = 0; i < 4; i++) {
    const item = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.5, 1.2), new THREE.MeshStandardMaterial({ color: bookCols[i], roughness: 0.95 }));
    item.position.set(25.5 + i * 1.7, 4.7, -101);
    item.rotation.y = (R() - 0.5) * 0.4;
    scene.add(item);
  }
  spawn('bust', 28, 0, -98, { s: 1.4, nocol: true });
  cols.push(cylCol(28, -98, 2.0, 0, 7.1));
  aoBlob(28, -98, 5, 5, 0.35);
  spawn('trashCan', 64, 0, -136, { s: 0.9, nocol: true });
  cols.push(cylCol(64, -136, 1.6, 0, 8.2));
  cobweb(12, 20, -142, 8, Math.PI / 4);
  cobweb(68, 18, -90, 7, -Math.PI / 3);
  scatterPebbles(12, 68, -142, -90, 25);
  // clockwork trunk with 3 brass gears
  box(48, 62, 0, 8, -124, -114, darkWood, { col: true });
  box(47.5, 62.5, 8, 9, -124.5, -113.5, brass, { col: true });
  const gearGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(255, 215, 130), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  gearGlow.position.set(55, 10.2, -119);
  gearGlow.scale.setScalar(13);
  scene.add(gearGlow);
  const gearPuzzle = { id: 'gears', kind: 'puzzle' as const, hint: 'Smallest gear first, then the largest, then the middle.', x: 55, y: 9, z: -119, r: 8.5, label: 'Fit the three brass gears', district: 'attic', used: false, pieces: [] as NonNullable<Interact['pieces']> };
  const gearSizes = [1.25, 0.85, 1.0]; // deliberately out of order on the chest lid
  for (let i = 0; i < 3; i++) {
    const gg = new THREE.Group();
    const gear = new THREE.Mesh(new THREE.TorusGeometry(1.1 * gearSizes[i], 0.35, 8, 12), brass);
    gear.rotation.x = Math.PI / 2;
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.3, 0.5), brass);
      tooth.position.set(Math.cos(a) * 1.35 * gearSizes[i], 0, Math.sin(a) * 1.35 * gearSizes[i]);
      tooth.rotation.y = -a;
      gg.add(tooth);
    }
    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 1.2, 8), iron);
    gg.add(gear, axle);
    gg.position.set(51 + i * 4, 9.4, -119);
    gg.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = true;
    });
    scene.add(gg);
    const socket = new THREE.Mesh(new THREE.RingGeometry(1.5 * gearSizes[i], 1.7 * gearSizes[i], 20), new THREE.MeshBasicMaterial({ color: 0xffdf7a, transparent: true, opacity: 0.5, side: THREE.DoubleSide }));
    socket.rotation.x = -Math.PI / 2;
    socket.position.set(51 + i * 4, 9.05, -119);
    scene.add(socket);
    gg.userData.socket = socket;
    gearPuzzle.pieces.push({ mesh: gg, x: 51 + i * 4, y: 9.4, z: -119, a: 0, done: false });
  }
  interacts.push(gearPuzzle);
  // the old crown on a velvet pedestal with a spotlight beam
  const ped = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 3, 6, 12), darkWood);
  ped.position.set(55, 3, -110);
  ped.castShadow = true;
  scene.add(ped);
  const velvet = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 0.7, 16), new THREE.MeshStandardMaterial({ color: 0x7a1e2e, roughness: 1 }));
  velvet.position.set(55, 6.3, -110);
  scene.add(velvet);
  const bigCrown = new THREE.Group();
  const band = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 0.95, 0.8, 10, 1, true), goldTrim);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    const pt = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.6, 4), goldTrim);
    pt.position.set(Math.cos(a) * 1.0, 0.65, Math.sin(a) * 1.0);
    bigCrown.add(pt);
  }
  bigCrown.add(band);
  bigCrown.position.set(55, 7.1, -110);
  bigCrown.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) o.castShadow = true;
  });
  scene.add(bigCrown);
  const crownBeam = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.6, 14, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.14, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  crownBeam.position.set(55, 14, -110);
  scene.add(crownBeam);
  const crownGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(255, 215, 130), blending: THREE.AdditiveBlending, depthWrite: false, fog: false, opacity: 0.5 }));
  crownGlow.position.set(55, 7.4, -110);
  crownGlow.scale.setScalar(5);
  scene.add(crownGlow);
  cols.push(cylCol(55, -110, 2.8, 0, 6));
  interacts.push({ id: 'crown', kind: 'note', x: 55, y: 6, z: -110, r: 3.6, label: 'Examine the Acorn Crown', district: 'attic', used: false });

  // finalize instanced sets
  books.count = bi;
  books.instanceMatrix.needsUpdate = true;
  if (books.instanceColor) books.instanceColor.needsUpdate = true;
  books.castShadow = true;
  books.receiveShadow = true;
  scene.add(books);
  pebbles.count = pi;
  pebbles.instanceMatrix.needsUpdate = true;
  pebbles.receiveShadow = true;
  scene.add(pebbles);

  // ---------------------------------------------------------- rulers + thrones + banners
  // coat tints multiply the scanned texture; rulers are simply the biggest, best-fed mice in the house
  const rulerTints: Array<[number, number, number]> = [
    [1.32, 1.12, 1.0],   // Bram: scarred cellar brown
    [2.15, 1.78, 1.38],  // Mina: warm pantry agouti
    [1.52, 1.56, 1.66],  // Duke: blue-grey show mouse
    [1.72, 1.62, 1.92],  // Quill: lilac-grey scholar
    [2.2, 2.04, 2.06],   // Mochi: cream-white
    [1.98, 1.46, 1.02],  // Nutmeg: golden attic mouse
  ];
  const capeCols = [0x5a3a2e, 0x3c6a4c, 0x4c2e52, 0x2e3c5c, 0x8a4a5e, 0x6a4a1e];
  const throneSpots: Record<string, [number, number, string]> = {
    bram: [4, -11.5, 'B'], mina: [58, -13.5, 'M'], duke: [-10, -66.5, 'D'],
    quill: [47, -63.5, 'Q'], mochi: [-2, -118.5, 'M'], nutmeg: [40, -122.5, 'N'],
  };
  const exclaimTex = exclaimTexture();
  const rulers: RulerBody[] = RULERS.map((def, i) => {
    const scaling = 2.15 + i * 0.15;
    const mouse = makeMouse(assets.models.rat, rulerTints[i], scaling);
    const reg = makeRegalia(capeCols[i]);
    mouse.attachHead(reg.crown);
    mouse.attachBack(reg.cape);
    mouse.attachBack(reg.sceptre);
    let px = def.x;
    let py = def.y;
    let pz = def.z;
    if (def.id === 'mina') { px = 54; py = 8.9; pz = -14; }
    if (def.id === 'quill') { px = 40; py = 7.9; pz = -58; }
    mouse.group.position.set(px, py, pz);
    scene.add(mouse.group);
    const marker = new THREE.Sprite(new THREE.SpriteMaterial({ map: exclaimTex, depthWrite: false, fog: false, transparent: true }));
    marker.position.set(px, py + 2.2, pz);
    marker.scale.setScalar(1.5);
    marker.visible = false;
    scene.add(marker);
    (mouse.mesh.material as THREE.MeshStandardMaterial).emissive.setHex(0xff5a2a);
    // throne: seat + banner + coins
    const [tx, tz, glyph] = throneSpots[def.id];
    const ty = def.id === 'mina' ? 8.9 : def.id === 'quill' ? 7.9 : 0;
    const throneWood = std(T.woodDiff, T.woodNor, 1, 1, { color: 0x8a6a48 });
    const seat = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.4, 2.2), throneWood);
    seat.position.set(tx, ty + 0.7, tz);
    seat.castShadow = true;
    scene.add(seat);
    const cushionT = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.4, 1.8), new THREE.MeshStandardMaterial({ color: capeCols[i], roughness: 1 }));
    cushionT.position.set(tx, ty + 1.6, tz);
    cushionT.castShadow = true;
    scene.add(cushionT);
    const back = new THREE.Mesh(new THREE.BoxGeometry(2.6, 3.2, 0.5), throneWood);
    back.position.set(tx, ty + 2.6, tz - 1.0);
    back.castShadow = true;
    scene.add(back);
    for (const [bx, by, bw, bh] of [[tx, ty + 4.35, 2.9, 0.28], [tx - 1.42, ty + 2.6, 0.28, 3.8], [tx + 1.42, ty + 2.6, 0.28, 3.8]] as const) {
      const trimM = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 0.6), brass);
      trimM.position.set(bx, by, tz - 1.0);
      trimM.castShadow = true;
      scene.add(trimM);
    }
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 10), brass);
    finial.position.set(tx, ty + 4.7, tz - 1.0);
    scene.add(finial);
    const dcol = DISTRICTS.find((d) => d.id === def.district)?.colour ?? '#c9982f';
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 2.6), new THREE.MeshStandardMaterial({ map: bannerTexture(dcol, '#e8c86a', glyph), transparent: true, side: THREE.DoubleSide, roughness: 0.9 }));
    flag.position.set(tx + 2.2, ty + 4.4, tz);
    scene.add(flag);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 6.4, 8), darkWood);
    pole.position.set(tx + 2.2, ty + 3.2, tz);
    scene.add(pole);
    coinPile(tx - 2.4, tz + 1.2, ty, 8);
    const perch =
      def.id === 'mina' ? { x0: 50, x1: 67, z0: -19, z1: -11, y: 8.9 } :
      def.id === 'quill' ? { x0: 32, x1: 48, z0: -66.5, z1: -53, y: 7.9 } :
      def.id === 'mochi' ? { x0: -24, x1: -8, z0: -130.5, z1: -125, y: 11.3 } :
      undefined;
    return { def, group: mouse.group, x: px, y: py, z: pz, hp: def.hp, alive: true, active: true, flash: 0, kx: 0, kz: 0, cd: 0, aggro: false, mats: [mouse.mesh.material as THREE.MeshStandardMaterial], marker, mouse, scaling, perch };
  });
  coinPile(55, -106.5, 0, 12);
  coins.count = ci;
  coins.instanceMatrix.needsUpdate = true;
  scene.add(coins);

  // ---------------------------------------------------------- the human who lives here
  const human = new Human();
  humanLight = human.light;
  scene.add(human.group);
  // a living interact: it moves with her, and is only offered once she trusts you
  interacts.push({ id: 'human', kind: 'human', x: 0, y: 0, z: 0, r: 3.4, label: 'Reach toward her hand', district: 'living', used: false });

  // ---------------------------------------------------------- wheel and crumbs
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

  const crumbPts: Array<[number, number, number]> = [
    [-22, 0, 12], [-18, 0, 4], [-8, 0, -2], [2, 0, -10], [12, 0, -12], [20, 0, -6],
    [30, 0, 2], [40, 0, 8], [50, 0, -2], [60, 0, -8], [64, 0, -18], [56, 0, -34],
    [46, 0, -44], [36, 0, -50], [24, 0, -40], [14, 0, -32], [2, 0, -36], [-10, 0, -40],
    [-20, 0, -48], [-26, 0, -60], [-12, 0, -64], [0, 0, -68], [16, 0, -64], [30, 0, -70],
    [46, 0, -68], [60, 0, -78], [52, 0, -92], [36, 0, -96], [22, 0, -100], [12, 0, -110],
    [20, 0, -124], [34, 0, -128], [46, 0, -132], [60, 0, -126], [-6, 0, -92], [-20, 0, -100],
    [-26, 0, -118], [-12, 0, -132], [0, 0, -138],
    // parkour bonus crumbs
    [-8, 4.2, -17], [65.5, 10.6, -15], [62, 12.4, -15], [7.5, 13.3, -76.6], [3, 15, -79],
    [33.5, 5.2, -52.5], [40, 21.2, -110.7], [-28, 7, -128], [-16, 11.3, -127], [55, 7.5, -110],
  ];
  const crumbs = crumbPts.map(([x, y, z]) => ({ x, y: y + 0.45, z, got: false }));
  const crumbMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.2, 0.2, 0.15, 3), new THREE.MeshStandardMaterial({ color: 0xffc83a, roughness: 0.45, emissive: 0x8a5200, emissiveIntensity: 0.8 }), crumbs.length);
  crumbMesh.frustumCulled = false;
  scene.add(crumbMesh);
  const glowPos = new Float32Array(crumbs.length * 3);
  const glowGeo = new THREE.BufferGeometry();
  glowGeo.setAttribute('position', new THREE.BufferAttribute(glowPos, 3));
  const crumbGlow = new THREE.Points(glowGeo, new THREE.PointsMaterial({ map: glowTexture(255, 205, 90), size: 1.5, sizeAttenuation: true, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  crumbGlow.frustumCulled = false;
  crumbGlow.renderOrder = 5;
  scene.add(crumbGlow);

  // a treat the human leaves for you (only appears while she is being kind)
  const treat = new THREE.Mesh(cheeseGeometry(0.85, 0.3), new THREE.MeshStandardMaterial({ map: cheeseTexture(), roughness: 0.5 }));
  treat.rotation.set(-Math.PI / 2, 0, 0);
  treat.castShadow = true;
  treat.visible = false;
  scene.add(treat);
  const treatGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(255, 220, 130), transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  treatGlow.scale.setScalar(2.4);
  treatGlow.visible = false;
  scene.add(treatGlow);
  const treatInteract: Interact = { id: 'treat', kind: 'food', x: 0, y: 0.4, z: 0, r: 1.8, label: 'Nibble the treat she left', district: 'living', used: true, hint: 'Still warm from her hand. Worth every crumb.' };
  interacts.push(treatInteract);

  // grime stains
  const stainMat = new THREE.MeshBasicMaterial({ map: stainTexture(63), transparent: true, depthWrite: false, opacity: 0.75, polygonOffset: true, polygonOffsetFactor: -2 });
  const stainGeo = new THREE.PlaneGeometry(1, 1);
  stainGeo.rotateX(-Math.PI / 2);
  for (let i = 0; i < 26; i++) {
    const m = new THREE.Mesh(stainGeo, stainMat);
    const s = 3 + R() * 8;
    m.position.set(x0 + 3 + R() * (WX - 6), 0.02 + i * 0.0005, z0 + 3 + R() * (WZ - 6));
    m.scale.set(s, 1, s * (0.6 + R() * 0.6));
    m.rotation.y = R() * 6.28;
    scene.add(m);
  }

  const dummy2 = new THREE.Object3D();
  const solvedFx = new Set<string>();
  let qLevel = 2;
  const house: House = {
    scene, cols, interacts, rulers, wheel, wheelSpin, playerLight, humanLight, hemi, sun, cat, catPos,
    catAwake: 0, human, crumbs, stainMat,
    crown: bigCrown, lampBoost: 0, cheer: 0, colonyMice: colonyMice.map((c) => c.m),
    treatAt(x: number, z: number) {
      // the human steps in, bends and leaves a treat where the mouse is
      const hx = x + 4.6;
      const hz = z + 2.8;
      human.startTreat(hx, hz, Math.atan2(x - hx, z - hz));
      treat.position.set(x, 0.22, z);
      treat.visible = true;
      treatGlow.visible = true;
      treatInteract.x = x;
      treatInteract.y = 0.22;
      treatInteract.z = z;
      treatInteract.used = false;
    },
    setQuality(q) {
      qLevel = q === 'low' ? 0 : q === 'med' ? 1 : 2;
      for (const r of rulers) r.mouse.mesh.castShadow = q !== 'low';
      for (const r of rulers) r.group.visible = r.alive;
      dust.visible = q !== 'low';
      for (const cm of colonyMice) cm.m.group.visible = cm.big || q !== 'low';
    },
    resetProps() {
      for (const c of crumbs) c.got = false;
      bigCrown.position.set(55, 7.1, -110);
      bigCrown.scale.setScalar(1);
      house.lampBoost = 0;
      house.cheer = 0;
      // starting scrambles, shared by every restart (none of them may begin solved)
      const starts: Record<string, number[]> = { valves: [1, 3, 2], dials: [1, 3, 1], jars: [1, 2, 0] };
      for (const i of interacts) {
        i.used = false;
        if (i.order) i.order.length = 0;
        const st = starts[i.id];
        for (const [k, p] of (i.pieces ?? []).entries()) {
          p.done = false;
          if (st) p.a = st[k];
          if (i.id === 'valves' || i.id === 'dials') p.mesh.rotation.z = p.a * (Math.PI / 2);
          if (i.id === 'jars') p.mesh.position.x = (p.mesh.userData.slotX as number[])[p.a];
          if (i.id === 'candles') {
            (p.mesh.children[2] as THREE.Object3D).visible = false;
            (p.mesh.children[3] as THREE.Object3D).visible = false;
          }
          if (i.id === 'buttons') p.mesh.scale.setScalar(1);
          if (i.id === 'gears') {
            p.mesh.rotation.y = 0;
            const socket = p.mesh.userData.socket as THREE.Object3D | undefined;
            if (socket) socket.visible = true;
          }
        }
      }
      treat.visible = false;
      treatGlow.visible = false;
      treatInteract.used = true;
      for (const r of rulers) {
        r.hp = r.def.hp;
        r.alive = true;
        r.aggro = false;
        r.flash = 0;
        r.marker.visible = false;
        for (const m of r.mats) m.emissiveIntensity = 0;
        let px = r.def.x;
        let py = r.def.y;
        let pz = r.def.z;
        if (r.def.id === 'mina') { px = 54; py = 8.9; pz = -14; }
        if (r.def.id === 'quill') { px = 40; py = 7.9; pz = -58; }
        r.x = px; r.y = py; r.z = pz;
        r.kx = r.kz = 0;
        r.group.visible = true;
        r.group.position.set(r.x, r.y, r.z);
      }
      solvedFx.clear();
      house.catAwake = 0;
      human.hide();
      wheel.visible = false;
      wheel.scale.setScalar(1);
    },
    pulseInteract(id: string, t: number) {
      const i = interacts.find((q) => q.id === id);
      if (!i || !i.pieces) return;
      for (const p of i.pieces) p.mesh.scale.setScalar(1 + Math.sin(t * 18) * 0.11);
    },
    setSolved(id: string) {
      solvedFx.add(id);
    },
    update(dt: number, t: number) {
      for (let i = 0; i < crumbs.length; i++) {
        const c = crumbs[i];
        const y = c.got ? -60 : c.y + Math.sin(t * 2.2 + i) * 0.08;
        dummy2.position.set(c.x, y, c.z);
        dummy2.rotation.set(0.5, t * 1.8 + i, 0);
        dummy2.updateMatrix();
        crumbMesh.setMatrixAt(i, dummy2.matrix);
        glowPos[i * 3] = c.x;
        glowPos[i * 3 + 1] = y;
        glowPos[i * 3 + 2] = c.z;
      }
      crumbMesh.instanceMatrix.needsUpdate = true;
      glowGeo.attributes.position.needsUpdate = true;
      const flick = 1 + Math.sin(t * 2.3) * 0.04 + Math.sin(t * 11) * 0.02;
      for (const gl2 of lampGlows) gl2.material.opacity = 0.32 * flick;
      // fireplace
      fireLight.intensity = 90 + Math.sin(t * 13) * 14 + Math.sin(t * 31) * 8;
      flames.forEach((f, i) => {
        const s = 1 + Math.sin(t * (11 + i * 2.3) + i * 2) * 0.22;
        f.scale.set(1.6 * s, 2.6 * (1 + Math.sin(t * 9 + i) * 0.18), 1);
        (f.material as THREE.SpriteMaterial).opacity = 0.75 + Math.sin(t * 17 + i * 3) * 0.2;
      });
      for (let i = 0; i < EMB_N; i++) {
        emberPos[i * 3 + 1] += dt * (1.5 + (i % 5) * 0.3);
        emberPos[i * 3] += Math.sin(t * 3 + i) * dt * 0.6;
        if (emberPos[i * 3 + 1] > 6.5) {
          emberPos[i * 3] = 1.5 + R() * 3;
          emberPos[i * 3 + 1] = 1;
        }
      }
      emberGeo.attributes.position.needsUpdate = true;
      furnaceLight.intensity = 55 + Math.sin(t * 7) * 6;
      emberGlow.material.opacity = 0.45 + Math.sin(t * 7) * 0.08;
      // the valve puzzle really does bring the colony's light back up
      colonyLamp.intensity = (solvedFx.has('valves') ? 105 : 60) + house.lampBoost + Math.sin(t * 5) * 5;
      // kettle steam
      steamSprites.forEach((sp, i) => {
        const u = ((t * 0.5 + i / 3) % 1);
        sp.position.y = 11.5 + u * 3;
        sp.position.x = 32 + Math.sin(t * 2 + i * 2) * 0.4;
        (sp.material as THREE.SpriteMaterial).opacity = 0.3 * (1 - u);
      });
      // moths
      moths.forEach((mo, i) => {
        const a = t * (2.2 + i * 0.7) + i * 3;
        mo.position.set(-28 + Math.cos(a) * 1.6, 8.6 + Math.sin(a * 1.7) * 0.7, -128 + Math.sin(a) * 1.6);
      });
      // string light twinkle
      stringMats.forEach((m, si) => {
        (m as THREE.MeshBasicMaterial).color.setHSL(0.11, 0.85, 0.62 + Math.sin(t * 3 + si * 1.7) * 0.08);
      });
      // pendulum + dust + shafts
      pendulum.rotation.z = Math.sin(t * 2.2) * 0.22;
      for (let i = 0; i < DUST_N; i++) {
        dustPos[i * 3 + 1] += dt * 0.22;
        dustPos[i * 3] += Math.sin(t * 0.4 + dustSeed[i]) * dt * 0.25;
        if (dustPos[i * 3 + 1] > 21) dustPos[i * 3 + 1] = 0.5;
      }
      dustGeo.attributes.position.needsUpdate = true;
      if (treat.visible) {
        treat.position.y = 0.22 + Math.sin(t * 2.4) * 0.05;
        treat.rotation.z = t * 0.9;
        treatGlow.position.set(treat.position.x, treat.position.y + 0.4, treat.position.z);
        treatGlow.material.opacity = 0.45 + Math.sin(t * 3) * 0.15;
      }
      letterGlow.material.opacity = 0.4 + Math.sin(t * 2.5) * 0.15;
      kindGlow.material.opacity = 0.5 + Math.sin(t * 3) * 0.2;
      crownGlow.material.opacity = 0.45 + Math.sin(t * 2) * 0.12;
      bigCrown.rotation.y = t * 0.4;
      // puzzle visuals follow piece state
      for (const it of interacts) {
        if (!it.pieces) continue;
        for (const p of it.pieces) {
          if (it.id === 'valves') (p.mesh.children[5] as THREE.Mesh).visible = p.done;
          if (it.id === 'dials') (p.mesh.children[2] as THREE.Mesh).visible = p.done;
          if (it.id === 'jars') {
            const rm = (p.mesh.userData.mark as THREE.Mesh).material as THREE.MeshBasicMaterial;
            rm.opacity = p.done ? 1 : 0.45;
            rm.color.setHex((p.mesh.userData.matchCol as number) ?? 0xffdf7a).multiplyScalar(p.done ? 1.35 : 1);
          }
          if (it.id === 'candles') {
            const fl = p.mesh.children[2] as THREE.Mesh;
            (p.mesh.children[3] as THREE.Sprite).visible = fl.visible;
            if (fl.visible) fl.scale.set(1 + Math.sin(t * 12 + p.x) * 0.15, 1 + Math.sin(t * 15 + p.x) * 0.2, 1);
          }
          if (it.id === 'buttons') {
            const glw = p.mesh.userData.glow as THREE.Mesh;
            (glw.material as THREE.MeshBasicMaterial).color.set(p.done ? 0x7dff9a : 0xff7060);
          }
          if (it.id === 'gears') {
            if (p.done) p.mesh.rotation.y += dt * 0.8;
            ((p.mesh.userData.socket as THREE.Mesh).material as THREE.MeshBasicMaterial).color.set(p.done ? 0x7dff9a : 0xffdf7a);
          }
        }
      }
      gaugeNeedle.rotation.z = solvedFx.has('valves') ? -0.9 : 0.9 + Math.sin(t * 1.5) * 0.06;
      gearGlow.material.opacity = solvedFx.has('gears') ? 0.45 + Math.sin(t * 2.2) * 0.12 : 0;
      // colony mice: real rigged mice idling by the fire
      for (const cm of colonyMice) {
        const m = cm.m;
        if (!cm.big && qLevel === 0) continue;
        const tgt = cm.baseRot + Math.sin(t * 0.45 + cm.phase) * 0.55;
        let dy = tgt - m.group.rotation.y;
        dy = ((dy + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
        m.group.rotation.y += dy * Math.min(1, dt * 1.4);
        m.speed = 0;
        m.gait = 0;
        const cheer = house.cheer;
        m.lookYaw = cm.big
          ? Math.sin(t * 0.7) * 0.5 * (1 - cheer) + cheer * Math.sin(t * 4) * 0.18
          : 0;
        if (cheer > 0.001) {
          const hop = Math.max(0, Math.sin(t * 5.2 + cm.phase)) * cheer;
          m.group.position.y = cm.baseY + hop * 0.42;
          m.lookYaw = Math.sin(t * 3 + cm.phase) * 0.3;
        } else m.group.position.y = cm.baseY;
        m.update(dt, t + cm.phase);
      }
      // the cat: breathe, twitch, wake when the mouse is careless
      cat.setAwake(house.catAwake);
      cat.update(dt, t);
      // the human: patrols, bends to leave treats, otherwise hidden
      human.update(dt, t);
      // rulers: scanned mice in regalia; roused ones trot in place, idle ones look about
      const pxr = house.playerLight.position.x;
      const pzr = house.playerLight.position.z;
      for (const r of rulers) {
        if (!r.alive) continue;
        r.flash = Math.max(0, r.flash - dt);
        const mat = r.mats[0];
        mat.emissiveIntensity = r.flash > 0 ? 1.3 : 0;
        r.mouse.group.position.set(r.x, r.y, r.z);
        r.mouse.group.rotation.y = Math.atan2(pxr - r.x, pzr - r.z);
        if (r.aggro) {
          r.mouse.speed = 6.4;
          r.mouse.gait += dt * 12;
          r.mouse.lookYaw = 0;
        } else {
          r.mouse.speed = 0;
          r.mouse.lookYaw = Math.sin(t * 0.6 + r.def.hp) * 0.55;
        }
        r.mouse.update(dt, t);
        r.marker.visible = r.aggro;
        r.marker.position.set(r.x, r.y + 2.3 + r.scaling * 0.55 + Math.sin(t * 6) * 0.16, r.z);
      }
    },
  };
  house.resetProps();
  return house;
}
