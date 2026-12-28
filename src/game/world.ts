import * as THREE from 'three';
import type { Assets, ModelId } from './assets';
import { boxCol, cylCol, rampCol, type Collider, type ColOpts } from './physics';
import {
  cheeseGeometry, cheeseTexture, cookieTexture, glassTexture, glowTexture, holeTexture, rng, shaftTexture, stainTexture, webTexture,
} from './fx';

/** 1 unit = 10 cm. The basement is 6 m x 4.4 m with a 2.4 m ceiling — vast, to a mouse. */
export const ROOM = { x0: -30, x1: 30, z0: -22, z1: 22, h: 24 };
export const WHEEL_R = 0.45;

export interface Spot {
  id: string;
  x: number;
  z: number;
  r: number;
  label: string;
  lines: string[];
  done: boolean;
}
export interface CheeseSpot {
  x: number;
  z: number;
  yaw: number;
  ox: number; // where the wheel lands once freed
  oz: number;
}
/** The cheese box hides in a different place every run. */
export const CHEESE_SPOTS: CheeseSpot[] = [
  { x: -20.6, z: 19.7, yaw: 0.25, ox: -20.3, oz: 17.2 }, // deep under the stairs
  { x: 24.3, z: -20.6, yaw: 0.1, ox: 21.6, oz: -20.6 }, // behind the barrels
  { x: 27.3, z: 20.3, yaw: 0.12, ox: 24.5, oz: 19.5 }, // the dark nook behind the bench and the cement bags
];

interface Rest {
  o: THREE.Object3D;
  p: THREE.Vector3;
  q: THREE.Quaternion;
}

export interface World {
  scene: THREE.Scene;
  cols: Collider[];
  spots: Spot[];
  start: { x: number; z: number; heading: number };
  bulbPos: THREE.Vector3;
  bulbLevel: number;
  flickered: boolean;
  fillScale: number;
  bulbLight: THREE.SpotLight;
  moonLight: THREE.SpotLight;
  playerLight: THREE.PointLight;
  cheeseLight: THREE.PointLight;
  exitLight: THREE.PointLight;
  hemi: THREE.HemisphereLight;
  moonPos: THREE.Vector3;
  moonDir: THREE.Vector3;
  firePos: THREE.Vector3;
  spot: CheeseSpot;
  lid: THREE.Object3D;
  lidRest: Rest;
  boxCollider: Collider;
  wheel: THREE.Group;
  wheelSpin: THREE.Group;
  cans: Rest[];
  barricade: Collider;
  exit: { x: number; z: number };
  ball: THREE.Object3D;
  ballStart: THREE.Vector3;
  puddle: { x: number; z: number; r: number };
  drop: THREE.Mesh;
  ripple: THREE.Mesh;
  dripY: number;
  placeCheese(i: number): void;
  resetProps(): void;
  update(dt: number, t: number): void;
}

const sstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Box with world-scale UVs; v follows the wood grain axis wherever it lies in the face. */
export function tileBox(w: number, h: number, d: number, grain: 'x' | 'y' | 'z', s: number): THREE.BoxGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  const p = g.attributes.position;
  const nrm = g.attributes.normal;
  const uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    let a: number;
    let b: number;
    if (Math.abs(nrm.getX(i)) > 0.5) {
      a = y; b = z;
      if (grain === 'y') { a = z; b = y; }
    } else if (Math.abs(nrm.getY(i)) > 0.5) {
      a = x; b = z;
      if (grain === 'x') { a = z; b = x; }
    } else {
      a = x; b = y;
      if (grain === 'x') { a = y; b = x; }
    }
    uv.setXY(i, a / s + 0.37, b / s + 0.11);
  }
  return g;
}

function paint(geo: THREE.BufferGeometry, f: (x: number, y: number, z: number) => number) {
  const p = geo.attributes.position;
  const c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const v = f(p.getX(i), p.getY(i), p.getZ(i));
    c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = v;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
}

/** A tiny procedural environment so metal and wet surfaces have something dim to reflect. */
function makeEnv(renderer: THREE.WebGLRenderer): THREE.Texture {
  const s = new THREE.Scene();
  const geo = new THREE.SphereGeometry(40, 32, 20);
  const p = geo.attributes.position;
  const col = new Float32Array(p.count * 3);
  const warm = new THREE.Vector3(0.1, 0.9, 0.2).normalize();
  const cool = new THREE.Vector3(0.25, 0.55, -0.8).normalize();
  const d = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    d.set(p.getX(i), p.getY(i), p.getZ(i)).normalize();
    const up = sstep(-0.4, 0.7, d.y);
    const w = Math.pow(Math.max(0, d.dot(warm)), 5) * 1.6;
    const c = Math.pow(Math.max(0, d.dot(cool)), 12) * 1.4;
    col[i * 3] = 0.014 + up * 0.02 + w * 1.0 + c * 0.45;
    col[i * 3 + 1] = 0.012 + up * 0.026 + w * 0.62 + c * 0.6;
    col[i * 3 + 2] = 0.01 + up * 0.04 + w * 0.3 + c * 1.0;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  s.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const pm = new THREE.PMREMGenerator(renderer);
  const rt = pm.fromScene(s, 0.03);
  pm.dispose();
  geo.dispose();
  return rt.texture;
}

const BB: Partial<Record<ModelId, [number, number, number, number, number]>> = {
  cardboard: [-1.8, 1.82, -2.15, 2.8, 3.35],
  crate: [-4.12, 4.12, -1.95, 2.12, 3.42],
  tv: [-3, 3, -2.58, 2.12, 4.57],
  cement: [-2.29, 2.34, -3.48, 3.51, 1.81],
  toolbox: [-2, 2, -1.56, 1.14, 1.55],
  trap: [-0.27, 0.27, -0.5, 0.5, 0.18],
};

export function buildWorld(assets: Assets, renderer: THREE.WebGLRenderer, spotIndex: number): World {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x050608);
  scene.fog = new THREE.FogExp2(0x06070a, 0.019);
  scene.environment = makeEnv(renderer);
  scene.environmentIntensity = 0.35;

  const cols: Collider[] = [];
  const T = assets.tex;
  const R = rng(20240);
  const { x0, x1, z0, z1, h: H } = ROOM;
  const WX = x1 - x0;
  const WZ = z1 - z0;

  const std = (
    diff: THREE.Texture, nor: THREE.Texture | null, arm: THREE.Texture | null, rx: number, ry: number,
    extra: THREE.MeshStandardMaterialParameters = {},
  ) => {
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
  const add = <O extends THREE.Object3D>(o: O, cast = false, receive = true): O => {
    o.traverse((c) => {
      const m = c as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = cast;
        m.receiveShadow = receive;
      }
    });
    scene.add(o);
    return o;
  };

  // ------------------------------------------------------------------ shell
  const floorGeo = new THREE.PlaneGeometry(WX, WZ, 30, 22);
  floorGeo.rotateX(-Math.PI / 2);
  paint(floorGeo, (x, _y, z) => 0.4 + 0.6 * sstep(0, 5, Math.min(x - x0, x1 - x, z - z0, z1 - z)));
  add(new THREE.Mesh(floorGeo, std(T.floorDiff, T.floorNor, T.floorArm, WX / 6, WZ / 6, { vertexColors: true, normalScale: new THREE.Vector2(1.3, 1.3) })));

  const wall = (len: number, rotY: number, px: number, pz: number) => {
    const g = new THREE.PlaneGeometry(len, H, Math.round(len / 3), 10);
    g.rotateY(rotY);
    g.translate(px, H / 2, pz);
    paint(g, (x, y, z) => {
      const d = Math.max(Math.min(x - x0, x1 - x), Math.min(z - z0, z1 - z));
      return (0.38 + 0.62 * sstep(0, 4, y)) * (0.72 + 0.28 * sstep(0, 5, d)) * (1 - 0.3 * sstep(H - 6, H, y));
    });
    add(new THREE.Mesh(g, std(T.wallDiff, T.wallNor, T.wallArm, len / 16, H / 16, { vertexColors: true, color: 0xcfc6ba })));
  };
  wall(WX, 0, 0, z0);
  wall(WX, Math.PI, 0, z1);
  wall(WZ, Math.PI / 2, x0, 0);
  wall(WZ, -Math.PI / 2, x1, 0);

  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(WX, WZ), std(T.planksDiff, T.planksNor, null, WX / 8, WZ / 8, { color: 0x8a8076 }));
  ceil.rotation.x = Math.PI / 2;
  ceil.position.y = H;
  add(ceil);

  const wood = std(T.woodDiff, T.woodNor, null, 1, 1, { color: 0xa89a88 });
  const joists = new THREE.InstancedMesh(tileBox(0.6, 2.2, WZ, 'z', 5), wood, 15);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < 15; i++) joists.setMatrixAt(i, m4.makeTranslation(-28 + i * 4, H - 1.1, 0));
  add(joists);

  // brick pillar holding the house up
  const brick = std(T.brickDiff, T.brickNor, null, 1, 1, { color: 0xd8cfc6 });
  const pillar = new THREE.Mesh(tileBox(3, H, 3, 'y', 7), brick);
  pillar.position.set(-7, H / 2, -2);
  add(pillar, true);
  cols.push(boxCol(-7, -2, 3, 3, 0, H));

  // rusty pipes under the joists
  const pipe = (len: number, r: number, x: number, y: number, z: number, axis: 'x' | 'z') => {
    const mat = std(T.rustDiff, T.rustNor, T.rustArm, 2, len / 5, { metalness: 0.55 });
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 12, 1, true), mat));
    for (let i = 0; i < 4; i++) {
      const j = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.4, r * 1.4, 0.5, 12), mat);
      j.position.y = -len / 2 + len * (0.15 + i * 0.235);
      g.add(j);
    }
    if (axis === 'x') g.rotation.z = Math.PI / 2;
    else g.rotation.x = Math.PI / 2;
    g.position.set(x, y, z);
    add(g);
  };
  pipe(WX, 0.45, 0, 21.2, -3, 'x');
  pipe(WZ, 0.3, 14, 20.4, 0, 'z');
  pipe(WZ, 0.22, 15, 20.5, 0, 'z');

  // ------------------------------------------------------------------ lights
  const hemi = new THREE.HemisphereLight(0x2c3854, 0x140e0a, 0.6);
  scene.add(hemi);

  const bulbPos = new THREE.Vector3(3, 15.4, 3);
  const BULB_I = 1250;
  const bulbLight = new THREE.SpotLight(0xffc27a, BULB_I, 0, 1.2, 0.55, 2);
  bulbLight.position.copy(bulbPos);
  bulbLight.target.position.set(bulbPos.x, 0, bulbPos.z);
  bulbLight.castShadow = true;
  bulbLight.shadow.mapSize.set(1024, 1024);
  bulbLight.shadow.camera.near = 1;
  bulbLight.shadow.camera.far = 60;
  bulbLight.shadow.bias = -0.0006;
  bulbLight.shadow.normalBias = 0.05;
  scene.add(bulbLight, bulbLight.target);
  const FILL_I = 200;
  const fill = new THREE.PointLight(0xffb76b, FILL_I, 46, 2);
  fill.position.copy(bulbPos).y += 0.4;
  scene.add(fill);

  const bulb = assets.models.bulb.clone(true);
  bulb.scale.setScalar(1.7);
  bulb.rotation.x = Math.PI;
  bulb.position.copy(bulbPos);
  const bulbMats: THREE.MeshStandardMaterial[] = [];
  bulb.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.castShadow = false;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    for (const mt of mats) {
      const s = mt as THREE.MeshStandardMaterial;
      s.emissive = new THREE.Color(0xffb866);
      s.emissiveIntensity = 3;
      s.fog = false;
      bulbMats.push(s);
    }
  });
  scene.add(bulb);
  const dark = new THREE.MeshStandardMaterial({ color: 0x15120f, roughness: 0.8 });
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, H - bulbPos.y - 0.9, 6), dark);
  cord.position.set(bulbPos.x, (H + bulbPos.y + 0.9) / 2, bulbPos.z);
  const socket = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.36, 0.8, 12), dark);
  socket.position.set(bulbPos.x, bulbPos.y + 0.75, bulbPos.z);
  scene.add(cord, socket);
  const bulbGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: glowTexture(255, 196, 120), blending: THREE.AdditiveBlending, depthWrite: false, fog: false, opacity: 0.8 }),
  );
  bulbGlow.scale.setScalar(9);
  bulbGlow.position.copy(bulbPos).y -= 0.4;
  scene.add(bulbGlow);

  // moonlight through the cellar window (north wall)
  const winC = new THREE.Vector3(12, 19.25, z0 + 0.06);
  const moonHit = new THREE.Vector3(9.5, 0, -7);
  const moonDir = moonHit.clone().sub(winC).normalize();
  const moonPos = winC.clone().addScaledVector(moonDir, -25);
  const moonLight = new THREE.SpotLight(0x9fbcff, 3.4, 0, 0.22, 0.12, 0);
  moonLight.position.copy(moonPos);
  moonLight.target.position.copy(moonHit);
  moonLight.castShadow = true;
  moonLight.map = cookieTexture();
  moonLight.shadow.mapSize.set(512, 512);
  moonLight.shadow.camera.near = 18;
  moonLight.shadow.camera.far = 75;
  moonLight.shadow.bias = -0.0006;
  moonLight.shadow.normalBias = 0.05;
  scene.add(moonLight, moonLight.target);

  const glass = new THREE.Mesh(new THREE.PlaneGeometry(9, 4.5), new THREE.MeshBasicMaterial({ map: glassTexture(), fog: false }));
  (glass.material as THREE.MeshBasicMaterial).color.setRGB(0.8, 0.95, 1.4);
  glass.position.copy(winC);
  scene.add(glass);
  const frame = (w: number, h: number, x: number, y: number, grain: 'x' | 'y') => {
    const f = new THREE.Mesh(tileBox(w, h, 0.5, grain, 4), wood);
    f.position.set(winC.x + x, winC.y + y, z0 + 0.25);
    add(f);
  };
  frame(10, 0.45, 0, 2.45, 'x');
  frame(10, 0.45, 0, -2.45, 'x');
  frame(0.45, 4.5, -4.75, 0, 'y');
  frame(0.45, 4.5, 4.75, 0, 'y');
  frame(0.25, 4.5, -1.5, 0, 'y');
  frame(0.25, 4.5, 1.5, 0, 'y');
  const winGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: glowTexture(150, 190, 255), blending: THREE.AdditiveBlending, depthWrite: false, fog: false, opacity: 0.32 }),
  );
  winGlow.scale.set(20, 13, 1);
  winGlow.position.set(winC.x, winC.y, z0 + 0.6);
  scene.add(winGlow);

  // fake volumetric shafts: a few crossed, additive, gradient quads along the beam
  const sideV = new THREE.Vector3().crossVectors(moonDir, new THREE.Vector3(0, 1, 0)).normalize();
  const upV = new THREE.Vector3().crossVectors(sideV, moonDir).normalize();
  const shaftMat = new THREE.MeshBasicMaterial({
    map: shaftTexture(), transparent: true, opacity: 0.17, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false,
  });
  const shaft = (u: THREE.Vector3, w0: number, w1: number) => {
    const a = winC.clone().addScaledVector(u, -w0);
    const b = winC.clone().addScaledVector(u, w0);
    const c = moonHit.clone().addScaledVector(u, w1);
    const d = moonHit.clone().addScaledVector(u, -w1);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, d.x, d.y, d.z], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0], 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const m = new THREE.Mesh(g, shaftMat);
    m.renderOrder = 4;
    scene.add(m);
  };
  shaft(sideV, 4.4, 5);
  shaft(upV, 2, 2.6);
  shaft(sideV.clone().add(upV).normalize(), 3.2, 3.8);
  shaft(sideV.clone().sub(upV).normalize(), 3.2, 3.8);

  // furnace glow
  const firePos = new THREE.Vector3(-19.4, 3.4, -3);
  const FIRE_I = 70;
  const fire = new THREE.PointLight(0xff5a1a, FIRE_I, 17, 2);
  fire.position.copy(firePos);
  scene.add(fire);

  const playerLight = new THREE.PointLight(0xaab8d0, 3.8, 9, 1.4);
  scene.add(playerLight);
  const cheeseLight = new THREE.PointLight(0xffc64a, 0, 8, 2);
  scene.add(cheeseLight);

  // ------------------------------------------------------------------ props
  const spawn = (id: ModelId, x: number, z: number, o: { y?: number; ry?: number; rx?: number; rz?: number; s?: number } = {}) => {
    const g = assets.models[id].clone(true);
    g.rotation.order = 'YXZ';
    g.position.set(x, o.y ?? 0, z);
    g.rotation.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
    if (o.s) g.scale.setScalar(o.s);
    scene.add(g);
    return g;
  };
  const placeBox = (id: ModelId, x: number, z: number, ry = 0, s = 1, y = 0, opts: ColOpts = {}) => {
    const g = spawn(id, x, z, { ry, s, y });
    const b = BB[id]!;
    const cx = ((b[0] + b[1]) / 2) * s;
    const cz = ((b[2] + b[3]) / 2) * s;
    const c = Math.cos(ry);
    const sn = Math.sin(ry);
    cols.push(boxCol(x + cx * c + cz * sn, z - cx * sn + cz * c, (b[1] - b[0]) * s, (b[3] - b[2]) * s, y, y + b[4] * s, ry, opts));
    return g;
  };
  const can = (x: number, z: number, y = 0) => {
    spawn('can', x, z, { y, ry: R() * 6.28 });
    cols.push(cylCol(x, z, 0.64, y, y + 1.5));
  };

  // -- furnace against the west wall, the warm spot the mouse fell asleep by
  spawn('heater', -24.8, -3, { ry: Math.PI / 2 });
  cols.push(cylCol(-24.8, -3, 4.9, 0, 23.6));
  cols.push(boxCol(-18.3, -2.9, 4.1, 9.3, 0, 0.22, 0, { cam: false }));

  // -- the mouse's bed: a scrap of filthy carpet
  const ragGeo = new THREE.PlaneGeometry(2.4, 1.8, 14, 10);
  ragGeo.rotateX(-Math.PI / 2);
  const rp = ragGeo.attributes.position;
  for (let i = 0; i < rp.count; i++) {
    const x = rp.getX(i);
    const z = rp.getZ(i);
    const edge = Math.max(Math.abs(x) / 1.2, Math.abs(z) / 0.9);
    rp.setY(i, 0.03 + (Math.sin(x * 4.1 + z * 2.3) * 0.5 + Math.sin(z * 6.3 - x) * 0.5) * 0.035 * edge + edge * edge * 0.03);
  }
  ragGeo.computeVertexNormals();
  const rag = new THREE.Mesh(ragGeo, std(T.carpetDiff, T.carpetNor, null, 1, 1, { side: THREE.DoubleSide, color: 0xb9ab9c }));
  (rag.material as THREE.MeshStandardMaterial).color.setRGB(1.7, 1.55, 1.4);
  rag.position.set(-18, 0, 4.2);
  rag.rotation.y = 0.35;
  add(rag);
  const start = { x: -18, z: 4.2, heading: 1.63 };

  // -- clutter, west / south-west
  placeBox('cardboard', -25.6, 10, 0.2);
  placeBox('cardboard', -21.3, 12.6, 1.45, 0.9);
  placeBox('cardboard', -25.4, 10.2, -0.35, 0.8, 3.35);
  placeBox('tv', -10.8, 5.2, 0.9);
  placeBox('cardboard', -12.5, -8.5, 0.5);
  placeBox('cardboard', 15.5, -11.2, -0.35, 0.9);

  // -- old boots (search spot)
  const boots = spawn('boots', -15.5, 9.5);
  boots.updateMatrixWorld(true);
  boots.traverse((o) => {
    if (o.name === 'rubber_boots_l' || o.name === 'rubber_boots_r') o.visible = false;
  });
  cols.push(boxCol(-13.5, 9.5, 1.1, 2.8, 0, 3.7));
  let bootX = -9.75;
  let bootZ = 8.86;
  const fallen = boots.getObjectByName('rubber_boots_dirty_l');
  if (fallen) {
    // Tip one boot over. Pivot about the middle of its sole: node origins are not usable after mesh quantisation.
    const bb = new THREE.Box3().setFromObject(fallen);
    const pivot = new THREE.Group();
    pivot.rotation.order = 'YXZ';
    pivot.position.set((bb.min.x + bb.max.x) / 2, 0, (bb.min.z + bb.max.z) / 2);
    scene.add(pivot);
    pivot.attach(fallen);
    pivot.rotation.set(0, 0.35, -Math.PI / 2);
    pivot.position.y = (bb.max.x - bb.min.x) / 2;
    const len = bb.max.y - bb.min.y;
    bootX = pivot.position.x + Math.cos(0.35) * len * 0.5;
    bootZ = pivot.position.z - Math.sin(0.35) * len * 0.5;
    cols.push(boxCol(bootX, bootZ, len, bb.max.z - bb.min.z, 0, (bb.max.x - bb.min.x) * 0.95, 0.35));
  }

  // -- crate with a plank ramp in the middle of the room, a baseball on top
  placeBox('crate', -1.5, 10, 0);
  const plank = new THREE.Mesh(tileBox(8.7, 0.24, 1.5, 'x', 4), wood);
  plank.position.set(6.62, 1.64, 10.2);
  plank.rotation.z = -0.404;
  add(plank, true);
  cols.push(rampCol(6.62, 10.2, 1.5, 8.0, 3.45, 0.04, Math.PI / 2));
  const ballStart = new THREE.Vector3(-2.6, 3.42 + 0.37, 9.6);
  const ball = spawn('baseball', ballStart.x, ballStart.z, { y: ballStart.y });
  can(0.6, 11.1, 3.42);

  // -- loose planks, like the reference photo's scattered timber
  const loose = (x: number, z: number, len: number, ry: number) => {
    const p = new THREE.Mesh(tileBox(len, 0.2, 1.3, 'x', 4), wood);
    p.position.set(x, 0.1, z);
    p.rotation.y = ry;
    add(p, true);
    cols.push(boxCol(x, z, len, 1.3, 0, 0.2, ry, { cam: false }));
  };
  loose(-5.5, 15.2, 7.5, 0.18);
  loose(13.5, 9.5, 6.5, 1.1);
  loose(-14, -13.5, 6, -0.5);

  // -- mousetrap with mouldy bait, right under the bulb (search spot)
  placeBox('trap', 13.5, 3, 0.7, 1, 0, { cam: false });
  // -- hammer on the floor
  spawn('hammer', 17.6, 7, { rx: Math.PI / 2, ry: 0.8, y: 0.14 });
  cols.push(boxCol(17.8, 7.2, 1.0, 3.0, 0, 0.24, 0.8, { cam: false }));

  // -- steel shelving along the north wall
  const shelvesAt = (x: number, z: number) => {
    spawn('shelves', x, z);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) cols.push(boxCol(x + sx * 5.32, z + sz * 2.35, 0.4, 0.4, 0, 21.4));
    for (const [a, b] of [[1.15, 1.75], [5.6, 6.4], [10.8, 11.6], [16.1, 16.9], [20.6, 21.4]]) cols.push(boxCol(x, z, 10.9, 5.0, a, b));
  };
  shelvesAt(-17, -19.2);
  shelvesAt(-4.8, -19.2);
  can(-20, -19.4, 1.75);
  can(-18.4, -18.6, 1.75);
  can(-13.6, -19.6, 1.75);
  can(-7.5, -19, 1.75);
  can(-2.2, -19.6, 1.75);
  can(-15, -19.5, 6.4);
  can(-6, -19.2, 6.4);
  can(-3.8, -19.8, 11.6);
  spawn('cardboard', -19.3, -19.4, { y: 6.4, ry: 1.57, s: 0.78 });
  spawn('cardboard', -3.2, -19.5, { y: 6.4, ry: 1.5, s: 0.7 });
  spawn('foodcans', -16.4, -18.2, { y: 1.75, ry: 0.3, s: 1.6 });
  spawn('foodcans', -5.2, -18, { y: 1.75, ry: -0.4, s: 1.6 });
  spawn('foodcans', -17.5, -19, { y: 11.6, ry: 0.2, s: 1.8 });
  can(-12.2, -14.8);
  can(-10.4, -15.5);
  spawn('can', -11.6, -12.6, { rx: Math.PI / 2, ry: 0.7, y: 0.62 });
  cols.push(boxCol(-11.1, -12.05, 1.25, 1.55, 0, 1.24, 0.7));

  // -- tyre under the window, rubber duck in the moonlight (search spot)
  spawn('tyre', 6.5, -17.8, { rx: Math.PI / 2, y: 0.83 });
  cols.push(cylCol(6.5, -17.8, 3.0, 0, 1.66));
  spawn('duck', 10.6, -8.2, { ry: -2.2, s: 0.36 });
  cols.push(cylCol(10.6, -8.2, 0.5, 0, 1.0));

  // -- barrels in the north-east corner
  spawn('barrel', 26, -15.5, { ry: 1.2 });
  cols.push(cylCol(26, -15.5, 2.85, 0, 8.73));
  spawn('winebarrel', 19.5, -16, { ry: 0.6 });
  cols.push(cylCol(19.5, -16, 3.75, 0, 8.7));

  // -- old bench along the east wall, toolbox beside it (search spot)
  spawn('table', 26.2, 8, { ry: Math.PI / 2 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) cols.push(boxCol(26.2 + sx * 2.56, 8 + sz * 8.34, 0.6, 0.6, 0, 5.0));
  cols.push(boxCol(26.2, 8, 6.6, 18, 5.0, 5.49));
  // low stretcher rails: a mouse on foot can duck under them, a mouse on a wheel cannot
  for (const sx of [-1, 1]) cols.push(boxCol(26.2 + sx * 2.56, 8, 0.5, 16.2, 1.0, 1.65, 0, { cam: false }));
  for (const sz of [-1, 1]) cols.push(boxCol(26.2, 8 + sz * 8.34, 4.7, 0.5, 1.0, 1.65, 0, { cam: false }));
  can(27.6, 3.4, 5.49);
  can(24.9, 14.2, 5.49);
  placeBox('toolbox', 20.5, 3.2, -0.5);
  can(21.0, 13.4);

  // -- south wall: ladder, cement bags, bin bags
  spawn('ladder', 10.5, 18);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) cols.push(cylCol(10.5 + sx * 4.6, 18 + sz * 2.3, 0.32, 0, 13));
  // bags lie north-south so a wheel-wide gap stays open into the south-east nook
  placeBox('cement', 19.5, 18.3, 0);
  placeBox('cement', 19.4, 18.1, 0.22, 1, 1.81);
  spawn('trash', 0.6, 19, { ry: 1 });
  cols.push(cylCol(0.6, 19, 2.4, 0, 5.6));
  spawn('trash', 3.4, 15.8, { ry: 2.5, s: 0.8 });
  cols.push(cylCol(3.4, 15.8, 1.9, 0, 4.5));

  // -- wooden cellar stairs along the south wall (you can hop all the way up)
  const stairZ = 17.7;
  for (let i = 0; i < 12; i++) {
    const tx = -5.1 - 2 * i;
    const ty = 1.7 * (i + 1);
    const tread = new THREE.Mesh(tileBox(2.2, 0.35, 7.6, 'z', 4), wood);
    tread.position.set(tx, ty - 0.175, stairZ);
    add(tread, true);
    cols.push(boxCol(tx, stairZ, 2.2, 7.6, ty - 0.35, ty));
    // closed risers: they stop a hopping mouse overshooting each tread and falling through
    const riser = new THREE.Mesh(tileBox(0.2, 1.35, 7.6, 'z', 4), wood);
    riser.position.set(tx + 1.0, ty - 1.025, stairZ);
    add(riser, true);
    cols.push(boxCol(tx + 1.0, stairZ, 0.2, 7.6, ty - 1.7, ty - 0.35, 0, { walk: false }));
  }
  const landing = new THREE.Mesh(tileBox(2.0, 0.35, 7.6, 'z', 4), wood);
  landing.position.set(-29, 22.1 - 0.175, stairZ);
  add(landing, true);
  cols.push(boxCol(-29, stairZ, 2.0, 7.6, 21.75, 22.1));
  const topRiser = new THREE.Mesh(tileBox(0.2, 1.35, 7.6, 'z', 4), wood);
  topRiser.position.set(-28.1, 21.075, stairZ);
  add(topRiser, true);
  cols.push(boxCol(-28.1, stairZ, 0.2, 7.6, 20.4, 21.75, 0, { walk: false }));
  for (const sz of [13.9, 21.5]) {
    const s = new THREE.Mesh(tileBox(33, 1.5, 0.4, 'x', 4), wood);
    s.position.set(-15.8, 10.05, sz);
    s.rotation.z = -0.704;
    add(s, true);
    const post = new THREE.Mesh(tileBox(0.6, 21.8, 0.6, 'y', 4), wood);
    post.position.set(-28.9, 10.9, sz);
    add(post, true);
    cols.push(boxCol(-28.9, sz, 0.6, 0.6, 0, 21.8));
  }
  cols.push(boxCol(-4.4, 13.9, 3.4, 0.5, 0, 1.5));
  const hatch = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 6.5), new THREE.MeshBasicMaterial({ fog: false }));
  (hatch.material as THREE.MeshBasicMaterial).color.setRGB(1.7, 1.1, 0.55);
  hatch.rotation.x = Math.PI / 2;
  hatch.position.set(-28.6, H - 0.03, stairZ);
  scene.add(hatch);
  // junk stored under the stairs
  placeBox('crate', -13.5, 17.6, 0.12);
  can(-8.6, 19.9);
  can(-10.2, 20.6);

  // -- the way out: a mouse hole in the east wall, barricaded by a pyramid of paint cans
  const exit = { x: x1, z: -4 };
  const hole = new THREE.Mesh(
    new THREE.PlaneGeometry(2.3, 2.1),
    new THREE.MeshBasicMaterial({ map: holeTexture(), transparent: true, depthWrite: false, fog: false }),
  );
  hole.rotation.y = -Math.PI / 2;
  hole.position.set(x1 - 0.04, 1.05, exit.z);
  hole.renderOrder = 2;
  scene.add(hole);
  const exitLight = new THREE.PointLight(0xffb060, 5, 9, 2);
  exitLight.position.set(x1 - 1.0, 1.0, exit.z);
  scene.add(exitLight);
  const cans: Rest[] = [];
  const bx = x1 - 1.7;
  for (const [dz, y] of [[-1.3, 0], [0, 0], [1.3, 0], [-0.65, 1.5], [0.65, 1.5], [0, 3]]) {
    const g = spawn('can', bx + (R() - 0.5) * 0.1, exit.z + dz, { y, ry: R() * 6.28 });
    cans.push({ o: g, p: g.position.clone(), q: g.quaternion.clone() });
  }
  // sealed right up to the wall so nothing can squeeze round the back
  const barricade = boxCol(x1 - 1.25, exit.z, 2.5, 4.0, 0, 4.5, 0, { tag: 'barricade', walk: false });
  cols.push(barricade);

  // -- the prize: a "RADIĆ premium cheese" box with something round inside
  const cheeseBox = spawn('cheesebox', 0, 0);
  let lid: THREE.Object3D = cheeseBox;
  cheeseBox.traverse((o) => {
    if (o.name === 'CheeseBox_01_lid') lid = o;
  });
  const lidRest: Rest = { o: lid, p: lid.position.clone(), q: lid.quaternion.clone() };
  const boxCollider = boxCol(0, 0, 2.4, 1.06, 0, 0.66, 0, { tag: 'cheesebox', cam: false });
  cols.push(boxCollider);

  const wheel = new THREE.Group();
  wheel.rotation.order = 'YXZ';
  const wheelSpin = new THREE.Group();
  const wheelMesh = new THREE.Mesh(
    cheeseGeometry(WHEEL_R, 0.34),
    new THREE.MeshStandardMaterial({ map: cheeseTexture(), roughness: 0.42, metalness: 0, emissive: 0x4a2c00, emissiveIntensity: 0.55 }),
  );
  wheelMesh.rotation.z = Math.PI / 2;
  wheelMesh.castShadow = true;
  wheelMesh.receiveShadow = true;
  wheelSpin.add(wheelMesh);
  wheel.add(wheelSpin);
  wheel.visible = false;
  scene.add(wheel);

  // ------------------------------------------------------------------ grime
  const flat = new THREE.PlaneGeometry(1, 1);
  flat.rotateX(-Math.PI / 2);
  const stainMats = [1, 2, 3].map(
    (s) => new THREE.MeshBasicMaterial({ map: stainTexture(s * 17), transparent: true, depthWrite: false, opacity: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  );
  for (let i = 0; i < 18; i++) {
    const s = 3 + R() * 8;
    const m = new THREE.Mesh(flat, stainMats[i % 3]);
    m.position.set(x0 + 3 + R() * (WX - 6), 0.012 + i * 0.0006, z0 + 3 + R() * (WZ - 6));
    m.rotation.y = R() * 6.28;
    m.scale.set(s, 1, s * (0.6 + R() * 0.6));
    scene.add(m);
  }

  // puddle under a leaking pipe joint
  const puddle = { x: 5, z: -3, r: 2.4 };
  const wet = new THREE.MeshStandardMaterial({ color: 0x07090b, roughness: 0.03, metalness: 0, transparent: true, opacity: 0.86, envMapIntensity: 3 });
  for (const [dx, dz, r, sx] of [[0, 0, 2.4, 1.25], [1.4, 0.9, 1.5, 1], [-1.6, -0.6, 1.2, 1.4]]) {
    const p = new THREE.Mesh(new THREE.CircleGeometry(r, 28), wet);
    p.rotation.x = -Math.PI / 2;
    p.position.set(puddle.x + dx, 0.02, puddle.z + dz);
    p.scale.x = sx;
    p.receiveShadow = true;
    scene.add(p);
  }
  const dripY = 20.7;
  const drop = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), new THREE.MeshBasicMaterial({ color: 0xbfd8ff }));
  drop.visible = false;
  scene.add(drop);
  const ripple = new THREE.Mesh(
    new THREE.RingGeometry(0.8, 1, 32),
    new THREE.MeshBasicMaterial({ color: 0xcfe2ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  ripple.rotation.x = -Math.PI / 2;
  ripple.position.set(puddle.x, 0.03, puddle.z);
  scene.add(ripple);

  // crumbled plaster and grit, thickest along the walls
  const pebbles = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1, 0),
    new THREE.MeshStandardMaterial({ color: 0x7d766b, roughness: 1, flatShading: true }),
    260,
  );
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 260; i++) {
    let x = x0 + 1 + R() * (WX - 2);
    let z = z0 + 1 + R() * (WZ - 2);
    if (R() < 0.6) {
      const off = 0.2 + R() * R() * 3;
      const w = Math.floor(R() * 4);
      if (w === 0) z = z0 + off;
      else if (w === 1) z = z1 - off;
      else if (w === 2) x = x0 + off;
      else x = x1 - off;
    }
    const s = 0.03 + R() * R() * 0.13;
    dummy.position.set(x, s * 0.45, z);
    dummy.rotation.set(R() * 6, R() * 6, R() * 6);
    dummy.scale.set(s, s * 0.6, s * (0.7 + R() * 0.6));
    dummy.updateMatrix();
    pebbles.setMatrixAt(i, dummy.matrix);
  }
  pebbles.receiveShadow = true;
  scene.add(pebbles);

  // cobwebs
  const web = (x: number, y: number, z: number, size: number, ry: number, flipX: boolean, seed: number) => {
    const g = new THREE.PlaneGeometry(size, size);
    const uv = g.attributes.uv;
    // texture fans out from its top-left corner; anchor that corner at the bottom of the quad
    for (let i = 0; i < uv.count; i++) uv.setXY(i, flipX ? 1 - uv.getX(i) : uv.getX(i), 1 - uv.getY(i));
    const m = new THREE.Mesh(
      g,
      new THREE.MeshLambertMaterial({ map: webTexture(seed), transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide, color: 0xd5dbe6 }),
    );
    m.position.set(x, y + size / 2, z);
    m.rotation.y = ry;
    m.renderOrder = 3;
    scene.add(m);
  };
  web(x0 + 3.2, 0, z0 + 0.12, 6.4, 0, false, 1);
  web(x1 - 0.12, 0, z0 + 3, 6, -Math.PI / 2, false, 2);
  web(x1 - 3, 0, z1 - 0.12, 6, Math.PI, false, 3);
  web(x0 + 0.12, 0, z1 - 2.6, 5.2, Math.PI / 2, false, 4);
  web(-22.3 + 2.4, 1.75, -17.1, 4.6, 0, false, 5);
  web(-9.9 - 2.2, 1.75, -17.1, 4.2, 0, true, 6);
  web(-24.5, 0, 21.2, 5, Math.PI * 0.8, true, 7);
  web(-5.3, 0, -1.9, 3.6, Math.PI / 2, false, 8);
  web(23.4 + 1.6, 0, 16.2, 3.4, 0.4, false, 9);

  // ------------------------------------------------------------------ dynamic bits
  let flick = 0;
  let nextFlick = 6 + R() * 5;
  let level = 1;

  const world: World = {
    scene, cols, start, bulbPos, bulbLevel: 1, flickered: false, fillScale: 1,
    bulbLight, moonLight, playerLight, cheeseLight, exitLight, hemi, moonPos, moonDir, firePos,
    spot: CHEESE_SPOTS[0], lid, lidRest, boxCollider, wheel, wheelSpin, cans, barricade, exit, ball, ballStart,
    puddle, drop, ripple, dripY,
    spots: [
      { id: 'boot', x: bootX, z: bootZ, r: 3.1, label: 'Search the old boot', lines: ['Phew… it smells like feet in there.', 'Nothing I could ride.'], done: false },
      { id: 'trap', x: 13.5, z: 3, r: 1.8, label: 'Inspect the bait', lines: ['Mouldy cheese on a spring-loaded plank…', 'Nice try. I’m not falling for that again.'], done: false },
      { id: 'toolbox', x: 20.5, z: 3.2, r: 3.3, label: 'Search the toolbox', lines: ['Bolts, washers, a rusty nut…', 'All far too small to ride.'], done: false },
      { id: 'duck', x: 10.6, z: -8.2, r: 2.0, label: 'Try the rubber duck', lines: ['SQUEAK! …It floats. It does not roll.'], done: false },
    ],
    placeCheese(i: number) {
      const s = CHEESE_SPOTS[i % CHEESE_SPOTS.length];
      world.spot = s;
      cheeseBox.position.set(s.x, 0, s.z);
      cheeseBox.rotation.y = s.yaw;
      boxCollider.x = s.x;
      boxCollider.z = s.z;
      boxCollider.c = Math.cos(s.yaw);
      boxCollider.s = Math.sin(s.yaw);
      cheeseLight.position.set(s.x, 1.5, s.z);
    },
    resetProps() {
      lid.position.copy(lidRest.p);
      lid.quaternion.copy(lidRest.q);
      for (const c of cans) {
        c.o.position.copy(c.p);
        c.o.quaternion.copy(c.q);
      }
      barricade.on = true;
      for (const s of world.spots) s.done = false;
      wheel.visible = false;
      ball.position.copy(ballStart);
      cheeseLight.intensity = 0;
      exitLight.intensity = 5;
    },
    update(dt: number, t: number) {
      nextFlick -= dt;
      if (nextFlick <= 0) {
        flick = 0.3 + Math.random() * 0.45;
        nextFlick = 8 + Math.random() * 13;
        world.flickered = true;
      }
      let target = 1 + Math.sin(t * 37) * 0.015 + Math.sin(t * 5.3) * 0.02;
      if (flick > 0) {
        flick -= dt;
        target = Math.random() > 0.5 ? 0.15 + Math.random() * 0.3 : 1.05;
      }
      level += (target - level) * Math.min(1, dt * 30);
      world.bulbLevel = level;
      bulbLight.intensity = BULB_I * level;
      fill.intensity = FILL_I * level * world.fillScale;
      bulbGlow.material.opacity = 0.8 * level;
      for (const m of bulbMats) m.emissiveIntensity = 3 * level;
      const f = 0.82 + 0.18 * Math.sin(t * 9.1) * Math.sin(t * 3.7 + 1) + 0.1 * Math.sin(t * 23);
      fire.intensity = FIRE_I * f;
      shaftMat.opacity = 0.16 + 0.03 * Math.sin(t * 0.4);
    },
  };
  world.placeCheese(spotIndex);
  return world;
}
