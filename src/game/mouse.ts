import * as THREE from 'three';

/**
 * The hero: Poly Haven's photoscanned "street_rat" (a static mesh) rigged at runtime.
 * We build a 14-bone skeleton to match the scan's anatomy, compute skin weights
 * procedurally, and drive everything with layered procedural animation.
 * Model space: nose towards +Z, tail towards -Z, units = 10 cm.
 */
const NAMES = ['root', 'spine', 'hips', 'chest', 'head', 't1', 't2', 't3', 't4', 't5', 'fl', 'fr', 'bl', 'br'] as const;
type BoneName = (typeof NAMES)[number];
const IDX = Object.fromEntries(NAMES.map((n, i) => [n, i])) as Record<BoneName, number>;

const REST: Record<BoneName, [number, number, number]> = {
  root: [0, 0, 0],
  spine: [0, 0.17, -0.11],
  hips: [0, 0.17, -0.2],
  chest: [0, 0.16, -0.02],
  head: [0, 0.16, 0.17],
  t1: [0, 0.085, -0.47],
  t2: [0, 0.05, -0.59],
  t3: [0, 0.035, -0.71],
  t4: [0, 0.02, -0.83],
  t5: [0, 0.012, -0.95],
  fl: [-0.07, 0.11, 0.13],
  fr: [0.07, 0.11, 0.13],
  bl: [-0.085, 0.12, -0.18],
  br: [0.085, 0.12, -0.18],
};
const PARENT: Record<BoneName, BoneName | null> = {
  root: null, spine: 'root', hips: 'spine', chest: 'spine', head: 'chest',
  t1: 'hips', t2: 't1', t3: 't2', t4: 't3', t5: 't4', fl: 'chest', fr: 'chest', bl: 'hips', br: 'hips',
};
/** Body-axis bones and the z of each one's centre of influence (tail tip -> nose). */
const CHAIN: Array<[BoneName, number]> = [
  ['t5', -1.01], ['t4', -0.89], ['t3', -0.77], ['t2', -0.65], ['t1', -0.53],
  ['hips', -0.33], ['spine', -0.11], ['chest', 0.05], ['head', 0.21],
];

const sstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const clamp = THREE.MathUtils.clamp;

function skin(geo: THREE.BufferGeometry) {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const n = pos.count;
  const si = new Uint16Array(n * 4);
  const sw = new Float32Array(n * 4);
  const last = CHAIN.length - 1;
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    let a = 0;
    let t = 0;
    if (z >= CHAIN[last][1]) {
      a = last - 1;
      t = 1;
    } else if (z > CHAIN[0][1]) {
      while (z > CHAIN[a + 1][1]) a++;
      t = sstep(CHAIN[a][1], CHAIN[a + 1][1], z);
    }
    const iA = IDX[CHAIN[a][0]];
    const iB = IDX[CHAIN[a + 1][0]];
    let wB = t;
    // ears and skull stay rigid with the head
    if (iB === IDX.head && y > 0.24 && z > 0.13) wB = Math.max(wB, sstep(0.13, 0.17, z));
    let wA = 1 - wB;
    // feet: low, off-centre vertices under the body
    const side = sstep(0.02, 0.045, Math.abs(x)) * (1 - sstep(0.035, 0.075, y));
    const hind = side * sstep(-0.31, -0.27, z) * (1 - sstep(-0.08, -0.04, z));
    const front = side * sstep(0.0, 0.04, z) * (1 - sstep(0.23, 0.27, z));
    let wL = 0;
    let iL = 0;
    if (hind > front) {
      wL = hind;
      iL = x < 0 ? IDX.bl : IDX.br;
    } else if (front > 0) {
      wL = front;
      iL = x < 0 ? IDX.fl : IDX.fr;
    }
    wA *= 1 - wL;
    wB *= 1 - wL;
    const o = i * 4;
    si[o] = iA;
    si[o + 1] = iB;
    si[o + 2] = iL;
    sw[o] = wA;
    sw[o + 1] = wB;
    sw[o + 2] = wL;
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
}

export class Mouse {
  /** World transform: position + heading (rotation.y). */
  readonly group = new THREE.Group();
  /** Pitch / roll container, pivoting around the body centre. */
  readonly tilt = new THREE.Group();
  readonly mesh: THREE.SkinnedMesh;

  // ---- animation inputs, written by the game every frame ----
  speed = 0;
  gait = 0;
  turn = 0;
  vy = 0;
  grounded = true;
  curl = 0; // 1 = curled up asleep
  eyes = 1; // 1 = open
  sniff = 0;
  dig = 0;
  ride = 0;
  stretch = 0;
  shake = 0;
  lookYaw = 0;
  lookPitch = 0;
  pitch = 0;
  roll = 0;
  climb = 0; // 1 = hauling itself up a ledge

  private bones = {} as Record<BoneName, THREE.Bone>;
  private restLocal = {} as Record<BoneName, THREE.Vector3>;
  private tail: THREE.Bone[] = [];
  private lids: THREE.Mesh[] = [];
  private lidY = 0;
  private blinkT = 3;
  private blink = 0;
  private airS = 0;

  constructor(template: THREE.Group) {
    let src: THREE.Mesh | null = null;
    template.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && !src) src = o as THREE.Mesh;
    });
    if (!src) throw new Error('rat mesh missing');
    template.updateMatrixWorld(true);
    const source = src as THREE.Mesh;
    const geo = source.geometry.clone();
    geo.applyMatrix4(source.matrixWorld); // bake metres -> world units
    skin(geo);
    const mat = (source.material as THREE.MeshStandardMaterial).clone();
    mat.envMapIntensity = 0.8;
    mat.color.setScalar(1.7); // lift the dark fur so the hero reads in a dim cellar

    const list: THREE.Bone[] = [];
    for (const n of NAMES) {
      const b = new THREE.Bone();
      b.name = n;
      this.bones[n] = b;
      list.push(b);
    }
    for (const n of NAMES) {
      const p = PARENT[n];
      const r = REST[n];
      const pr = p ? REST[p] : [0, 0, 0];
      const b = this.bones[n];
      b.position.set(r[0] - pr[0], r[1] - pr[1], r[2] - pr[2]);
      this.restLocal[n] = b.position.clone();
      if (p) this.bones[p].add(b);
    }
    this.tail = [this.bones.t1, this.bones.t2, this.bones.t3, this.bones.t4, this.bones.t5];

    const mesh = new THREE.SkinnedMesh(geo, mat);
    mesh.add(this.bones.root);
    mesh.bind(new THREE.Skeleton(list));
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.mesh = mesh;

    // Eyelids (the scan's eyes are open): tiny fur-coloured caps on the head bone.
    const lidMat = new THREE.MeshStandardMaterial({ color: 0x2b2420, roughness: 0.95 });
    const lidGeo = new THREE.SphereGeometry(0.027, 10, 8);
    this.lidY = 0.176 - REST.head[1];
    for (const sx of [-1, 1]) {
      const lid = new THREE.Mesh(lidGeo, lidMat);
      lid.position.set(sx * 0.046, this.lidY, 0.297 - REST.head[2]);
      lid.visible = false;
      this.bones.head.add(lid);
      this.lids.push(lid);
    }

    // pivot the tilt around the body centre and centre the collider on the torso
    this.tilt.position.y = 0.16;
    mesh.position.set(0, -0.16, 0.04);
    this.tilt.add(mesh);
    this.group.add(this.tilt);
  }

  /** Strap something to the mouse's back (it follows the spine bone). */
  attachBack(o: THREE.Object3D) {
    this.bones.spine.add(o);
  }

  /** Put something on the mouse's head (a crown, usually). */
  attachHead(o: THREE.Object3D) {
    this.bones.head.add(o);
  }

  /** Give the mouse a different coat colour (tint multiplies the scanned texture). */
  setCoat(r: number, g: number, b: number) {
    (this.mesh.material as THREE.MeshStandardMaterial).color.setRGB(r, g, b);
  }

  update(dt: number, t: number) {
    const B = this.bones;
    for (const n of NAMES) {
      const b = B[n];
      b.position.copy(this.restLocal[n]);
      b.rotation.set(0, 0, 0);
      b.scale.set(1, 1, 1);
    }
    const k = 1 - Math.exp(-dt * 10);
    this.airS += ((this.grounded ? 0 : 1) - this.airS) * k;
    const air = this.airS;
    const ride = this.ride;
    const curl = this.curl;
    const awake = 1 - curl;
    const dig = this.dig;
    const sp = Math.min(1, this.speed / 7.5);
    const mv = Math.min(1, this.speed / 0.8) * (1 - air) * awake * (1 - ride);
    const act = Math.max(mv, ride * Math.min(1, this.speed / 1.2));
    const ph = this.gait;
    const turn = clamp(this.turn, -8, 8);
    const sh = this.shake;
    const shW = Math.sin(t * 40);

    // breathing
    const br = Math.sin(t * (2.8 - curl * 1.5));
    B.chest.scale.set(1 + br * 0.02, 1 + br * (0.025 + curl * 0.02), 1);
    B.hips.scale.set(1 + br * 0.012, 1 + br * 0.015, 1);

    // torso
    B.spine.position.y += Math.sin(ph * 2) * act * (0.01 + 0.018 * sp) - curl * 0.02;
    B.spine.rotation.z = Math.sin(ph) * 0.05 * act + sh * 0.3 * shW;
    B.spine.rotation.x = Math.sin(ph * 2 + 0.6) * 0.07 * sp * sp * mv + this.stretch * 0.2 + dig * 0.16 + ride * 0.05;
    B.hips.rotation.y = Math.sin(ph + 0.5) * 0.15 * act - turn * 0.02 - curl * 0.5;
    B.chest.rotation.y = -Math.sin(ph) * 0.1 * act + turn * 0.025 + curl * 0.45;
    B.chest.rotation.x = -this.sniff * 0.12 + dig * 0.2;
    B.chest.position.y -= this.stretch * 0.035;

    // head: looks around when idle, leads into turns, sniffs, digs
    const idle = (1 - Math.min(1, this.speed / 0.8)) * awake * (1 - dig) * (1 - ride) * (1 - air);
    const lookA = idle * (Math.sin(t * 0.47) * 0.28 + Math.sin(t * 1.31 + 1.7) * 0.12);
    B.head.rotation.y =
      clamp(this.lookYaw + lookA + turn * 0.05 + Math.sin(ph) * 0.05 * act, -1, 1) + curl * 0.55 + sh * 0.4 * Math.sin(t * 40 + 1);
    B.head.rotation.x =
      this.lookPitch +
      curl * 0.28 -
      this.stretch * 0.45 -
      this.sniff * (0.32 - 0.07 * Math.sin(t * 30)) +
      dig * (0.45 + 0.08 * Math.sin(t * 22)) +
      idle * 0.015 * Math.sin(t * 11) -
      Math.sin(ph * 2) * 0.03 * act;
    B.head.rotation.z = sh * 0.35 * Math.sin(t * 40 + 0.5);

    // feet: diagonal trot, each foot traces a little ellipse
    const strideF = act * (0.05 + 0.05 * sp);
    const strideH = act * (0.06 + 0.06 * sp);
    const lift = act * (0.03 + 0.03 * sp);
    const foot = (b: THREE.Bone, p: number, stride: number) => {
      b.position.z -= Math.cos(p) * stride;
      b.position.y += Math.max(0, Math.sin(p)) * lift;
    };
    foot(B.fl, ph, strideF);
    foot(B.br, ph + 0.4, strideH);
    foot(B.fr, ph + Math.PI, strideF);
    foot(B.bl, ph + Math.PI + 0.4, strideH);
    const digW = Math.sin(t * 30);
    const reach = air * 0.07 + this.stretch * 0.08 + this.climb * 0.09;
    B.fl.position.z += reach + dig * 0.06 * digW;
    B.fr.position.z += reach - dig * 0.06 * digW;
    B.fl.position.y += air * 0.025 + dig * 0.02 * Math.max(0, digW);
    B.fr.position.y += air * 0.025 + dig * 0.02 * Math.max(0, -digW);
    B.bl.position.z -= air * 0.08;
    B.br.position.z -= air * 0.08;
    B.bl.position.y += air * 0.015;
    B.br.position.y += air * 0.015;

    // tail: lifts with speed, sways as a travelling wave, drags behind turns, wraps around when asleep
    const raise = 0.1 * mv + 0.22 * sp * mv + 0.5 * air + 0.55 * ride + 0.45 * this.stretch + 0.3 * dig;
    const swayA = 0.05 * idle + act * (0.1 + 0.08 * sp);
    const drag = clamp(-turn * 0.06, -0.4, 0.4);
    for (let i = 0; i < 5; i++) {
      const tb = this.tail[i];
      const w = Math.sin(t * 1.1 - i * 0.7) * (1 - act) + Math.sin(ph - i * 0.9) * act;
      tb.rotation.y =
        w * swayA + drag * (0.5 + i * 0.25) - curl * 0.62 + ride * 0.12 * Math.sin(t * 3.3 - i * 0.6) + sh * 0.2 * Math.sin(t * 40 - i);
      tb.rotation.x = i === 0 ? raise : -raise * 0.12;
    }

    // eyelids + blinking
    this.blinkT -= dt;
    if (this.blinkT < 0) {
      this.blinkT = 2 + Math.random() * 4;
      this.blink = 0.11;
    }
    if (this.blink > 0) this.blink -= dt;
    const open = this.blink > 0 ? 0 : this.eyes;
    for (const lid of this.lids) {
      lid.visible = open < 0.97;
      lid.scale.set(1, Math.max(0.05, 1 - open), 1);
      lid.position.y = this.lidY + 0.02 * open;
    }

    // whole-body pitch (jump arcs, ramps) and roll (leaning into turns)
    const pitchT = (this.grounded ? this.pitch : clamp(-this.vy * 0.045, -0.55, 0.5)) - this.climb * 0.85;
    this.tilt.rotation.x += (pitchT - this.tilt.rotation.x) * k;
    this.tilt.rotation.z += (this.roll - this.tilt.rotation.z) * k;
  }
}
