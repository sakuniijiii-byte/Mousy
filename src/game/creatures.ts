import * as THREE from 'three';
import { rng } from './fx';
import { Mouse } from './mouse';

/**
 * Chapter 4 living things. Built in code from photo references:
 *  - the cat: curled tabby-and-white donut, tail wrapped to its nose
 *  - the human: cardigan, white top, jeans and sneakers, long dark hair
 *  - ruler regalia worn by the photoscanned mice
 */

function ctex(w: number, h: number, draw: (x: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Tube with a radius that changes along the curve. UVs: u along, v around. */
function loftGeometry(curve: THREE.Curve<THREE.Vector3>, radiusAt: (u: number) => number, tubular = 110, radial = 16): THREE.BufferGeometry {
  const frames = curve.computeFrenetFrames(tubular, false);
  const pos: number[] = [];
  const norm: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const P = new THREE.Vector3();
  for (let i = 0; i <= tubular; i++) {
    const u = i / tubular;
    curve.getPointAt(u, P);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    const r = radiusAt(u);
    for (let j = 0; j <= radial; j++) {
      const v = j / radial;
      const a = v * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const nx = c * N.x + s * B.x;
      const ny = c * N.y + s * B.y;
      const nz = c * N.z + s * B.z;
      pos.push(P.x + nx * r, P.y + ny * r, P.z + nz * r);
      norm.push(nx, ny, nz);
      uv.push(u, v);
    }
  }
  for (let i = 0; i < tubular; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * (radial + 1) + j;
      const b = a + radial + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// =====================================================================================================
// CAT — a tabby-and-white cat curled asleep, tail wrapped to its nose (see reference photos)
// =====================================================================================================
function catFurTexture(): THREE.CanvasTexture {
  // grey-brown agouti with classic tabby bands; u wraps around the body, so stripes read as rings over the back
  const r = rng(88);
  return ctex(512, 256, (x) => {
    x.fillStyle = "#9a8a6a";
    x.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 6000; i++) {
      x.fillStyle = r() > 0.5 ? "rgba(58,48,34,0.25)" : "rgba(196,176,136,0.18)";
      x.fillRect(r() * 512, r() * 256, 2, 1 + r() * 2);
    }
    // dark tabby bands following the latitude (horizontal bands = rings around the loaf)
    for (let vb = 34; vb < 250; vb += 38 + r() * 8) {
      const h = 9 + r() * 6;
      for (let xx = 0; xx < 512; xx++) {
        const wob = Math.sin(xx * 0.045) * 7;
        x.fillStyle = "rgba(58,45,30,0.42);"
        x.fillRect(xx, vb + wob, 1, h * (0.55 + 0.5 * Math.abs(Math.sin(xx * 0.03 + vb))));
      }
    }
    // white belly / chest zone on the lower v (bottom of the sphere)
    const belly = x.createLinearGradient(0, 170, 0, 256);
    belly.addColorStop(0, "rgba(240,232,216,0)");
    belly.addColorStop(0.5, "rgba(240,232,216,0.75)");
    belly.addColorStop(1, "rgba(240,232,216,0.95)");
    x.fillStyle = belly;
    x.fillRect(0, 170, 512, 86);
  });
}

function catTailTexture(): THREE.CanvasTexture {
  // ringed tail: u runs along the tail, so vertical bands make darks rings, dark tip at u=1
  const r = rng(33);
  return ctex(256, 64, (x) => {
    x.fillStyle = "#9a8a6a";
    x.fillRect(0, 0, 256, 64);
    for (let i = 0; i < 900; i++) {
      x.fillStyle = r() > 0.5 ? "rgba(58,48,34,0.25)" : "rgba(196,176,136,0.18)";
      x.fillRect(r() * 256, r() * 64, 2, 1 + r() * 2);
    }
    for (let u = 18; u < 222; u += 26) {
      x.fillStyle = "rgba(42,33,24,0.8)";
      x.fillRect(u, 0, 12 + r() * 4, 64);
    }
    x.fillStyle = "rgba(40,32,24,0.9)";
    x.fillRect(226, 0, 30, 64);
  });
}

export class HouseCat {
  readonly group = new THREE.Group();
  readonly pos = new THREE.Vector3();
  private body: THREE.Group;
  private head: THREE.Group;
  private earL: THREE.Group;
  private earR: THREE.Group;
  private eyesOpen: THREE.Group;
  private eyesClosed: THREE.Group;
  private tailPivot: THREE.Group;
  private awake = 0;
  private twitch = 0;
  private nextTwitch = 3;

  constructor() {
    const furMat = new THREE.MeshStandardMaterial({ map: catFurTexture(), roughness: 0.94, metalness: 0 });
    const tailMat = new THREE.MeshStandardMaterial({ map: catTailTexture(), roughness: 0.94, metalness: 0 });
    const darkFur = new THREE.MeshStandardMaterial({ color: 0x40342a, roughness: 0.95 });
    const cream = new THREE.MeshStandardMaterial({ color: 0xefe8d8, roughness: 0.96 });
    const pink = new THREE.MeshStandardMaterial({ color: 0xd99a94, roughness: 0.7 });
    const whiskerM = new THREE.MeshStandardMaterial({ color: 0xf2eadc, roughness: 0.5 });
    const collarM = new THREE.MeshStandardMaterial({ color: 0xa02a2a, roughness: 0.6 });
    const bellM = new THREE.MeshStandardMaterial({ color: 0xe0b04a, metalness: 0.9, roughness: 0.25, emissive: 0x4a3000, emissiveIntensity: 0.3 });

    // ---------- body: a big tabby loaf, curled tight
    const body = (this.body = new THREE.Group());
    const loaf = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), furMat);
    loaf.scale.set(2.28, 1.26, 2.42);
    loaf.position.set(0.12, 1.26, -0.06);
    loaf.castShadow = loaf.receiveShadow = true;
    loaf.rotation.y = 0.5;
    body.add(loaf);
    // haunch rising at the back (the classic curled-cat dome)
    const haunch = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 18), furMat);
    haunch.scale.set(1.72, 1.36, 1.7);
    haunch.position.set(0.75, 1.42, -1.0);
    haunch.rotation.y = 0.9;
    haunch.castShadow = haunch.receiveShadow = true;
    body.add(haunch);
    // white chest bib spilling out at the front under the chin
    const bib = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 16), cream);
    bib.scale.set(1.28, 1.02, 1.05);
    bib.position.set(-0.55, 0.86, 1.42);
    bib.castShadow = bib.receiveShadow = true;
    body.add(bib);
    const paws = new THREE.Group();
    for (const [px, pz, ry] of [[-1.02, 1.98, 0.4], [-0.2, 2.08, -0.1]] as const) {
      const paw = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.62, 6, 12), cream);
      paw.rotation.set(Math.PI / 2, ry, 0);
      paw.position.set(px, 0.26, pz);
      paw.castShadow = true;
      paws.add(paw);
    }
    body.add(paws);

    // ---------- tail: wraps from the back, round the right flank, to the nose
    const tailCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(1.75, 0.98, -1.9),
      new THREE.Vector3(2.12, 0.82, -0.75),
      new THREE.Vector3(1.92, 0.6, 0.62),
      new THREE.Vector3(1.05, 0.48, 1.78),
      new THREE.Vector3(-0.12, 0.44, 2.28),
      new THREE.Vector3(-1.2, 0.42, 2.02),
      new THREE.Vector3(-1.68, 0.44, 1.52),
    ], false, 'catmullrom', 0.5);
    const tailGeo = loftGeometry(tailCurve, (u) => 0.5 - u * 0.24 - Math.pow(u, 4) * 0.02, 60, 14);
    const tail = new THREE.Mesh(tailGeo, tailMat);
    tail.castShadow = tail.receiveShadow = true;
    const tailPivot = (this.tailPivot = new THREE.Group());
    tailPivot.add(tail);
    const tailEnd = new THREE.Object3D();
    tailEnd.position.copy(tailCurve.getPointAt(1));
    tailPivot.add(tailEnd);
    body.add(tailPivot);
    // rounded tail tip
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.27, 14, 10), darkFur);
    tip.position.copy(tailCurve.getPointAt(1));
    body.add(tip);

    // ---------- head tucked against the chest, facing out and a little down
    const head = (this.head = new THREE.Group());
    const skull = new THREE.Mesh(new THREE.SphereGeometry(1, 26, 20), furMat);
    skull.scale.set(0.98, 0.9, 1.0);
    skull.position.y = 0.06;
    skull.castShadow = skull.receiveShadow = true;
    const cheeks = new THREE.Mesh(new THREE.SphereGeometry(0.78, 18, 14), furMat);
    cheeks.scale.set(1.14, 0.78, 0.92);
    cheeks.position.set(0, -0.16, 0.26);
    const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 12), cream);
    muzzle.scale.set(1.06, 0.7, 0.9);
    muzzle.position.set(0, -0.28, 0.72);
    const chin = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 10), cream);
    chin.position.set(0, -0.5, 0.62);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.115, 0.13, 10), pink);
    nose.rotation.x = Math.PI;
    nose.position.set(0, -0.15, 1.06);
    head.add(skull, cheeks, muzzle, chin, nose);
    // dark tabby M on the brow
    for (const [bx, rot] of [[-0.2, 0.34], [0, 0], [0.2, -0.34]] as const) {
      const stripe = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.42, 4, 6), darkFur);
      stripe.position.set(bx, 0.52, 0.72);
      stripe.rotation.set(-0.5, 0, rot);
      head.add(stripe);
    }
    // cheek stripes
    for (const sx of [-1, 1]) {
      for (let k = 0; k < 2; k++) {
        const cs = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 0.3, 4, 6), darkFur);
        cs.position.set(sx * 0.84, -0.06 - k * 0.26, 0.36);
        cs.rotation.set(0, 0, sx * (0.9 + k * 0.25));
        head.add(cs);
      }
    }
    // closed eyes: two contented arcs
    const closed = (this.eyesClosed = new THREE.Group());
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.036, 6, 16, Math.PI), darkFur);
      eye.position.set(sx * 0.4, 0.12, 0.88);
      eye.rotation.set(0.12, sx * -0.34, Math.PI + 0.12);
      closed.add(eye);
    }
    head.add(closed);
    // open eyes: green almonds for waking
    const open = (this.eyesOpen = new THREE.Group());
    const irisM = new THREE.MeshStandardMaterial({ color: 0x9fd44a, emissive: 0x5a8a14, emissiveIntensity: 0.8, roughness: 0.25 });
    const pupilM = new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.2 });
    for (const sx of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 10), irisM);
      w.scale.set(1, 0.82, 0.5);
      w.position.set(sx * 0.4, 0.12, 0.87);
      const p = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), pupilM);
      p.scale.set(0.42, 1, 0.55);
      p.position.set(sx * 0.4, 0.12, 0.99);
      open.add(w, p);
    }
    open.visible = false;
    head.add(open);
    // ears with pink inner
    const mkEar = (sx: number) => {
      const g = new THREE.Group();
      const outer = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.74, 12), furMat);
      outer.scale.set(1, 1, 0.55);
      const inner = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.56, 10), pink);
      inner.scale.set(1, 1, 0.4);
      inner.position.set(0, -0.03, 0.13);
      g.add(outer, inner);
      g.position.set(sx * 0.56, 0.8, 0.12);
      g.rotation.set(0.22, 0, sx * -0.42);
      return g;
    };
    this.earL = mkEar(-1);
    this.earR = mkEar(1);
    head.add(this.earL, this.earR);
    // whiskers
    for (const sx of [-1, 1]) {
      for (let k = 0; k < 3; k++) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.008, 1.5, 4), whiskerM);
        w.position.set(sx * 0.78, -0.24 - k * 0.1, 0.86);
        w.rotation.set(0, sx * -0.4, sx * (Math.PI / 2 - 0.3 - k * 0.17));
        head.add(w);
      }
    }
    head.position.set(-1.42, 1.3, 1.62);
    head.rotation.set(0.34, 0.36, 0.1);
    head.scale.setScalar(1.02);
    head.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = true;
    });
    body.add(head);

    // collar with a little bell
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.075, 8, 22), collarM);
    collar.position.set(-1.02, 0.86, 1.52);
    collar.rotation.set(1.35, 0.55, 0.1);
    const bell = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10), bellM);
    bell.position.set(-1.1, 0.42, 1.92);
    body.add(collar, bell);

    this.group.add(body);
    // sit so y=0 is the floor under the loaf
    this.group.position.y = 0.0;
    this.group.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = true;
    });
  }

  setAwake(a: number): void { this.awake = THREE.MathUtils.clamp(a, 0, 1.6); }
  setPosition(x: number, y: number, z: number): void {
    this.pos.set(x, y, z);
    this.group.position.set(x, y, z);
  }

  update(dt: number, t: number): void {
    const a = Math.min(1, this.awake);
    const k = Math.min(1, dt * 6);
    // breathing: slow when asleep, faster when roused
    const br = Math.sin(t * (1.5 + a * 3.5));
    this.body.scale.set(1 + br * 0.012 * (1 + a), 1 + br * 0.02 * (1 + a * 0.6), 1 + br * 0.012 * (1 + a));
    // head lifts when waking
    const target = 0.34 - a * 0.3;
    this.head.rotation.x += (target + Math.sin(t * 0.8) * 0.02 - this.head.rotation.x) * k;
    this.head.rotation.y += (Math.sin(t * 0.5) * 0.06 + a * 0.3 - this.head.rotation.y + 0.36 * 0 - 0) * 0.0;
    this.head.position.y += (1.3 + a * 0.42 - this.head.position.y) * k;
    this.eyesOpen.visible = a > 0.45;
    this.eyesClosed.visible = a <= 0.45;
    // ear twitches
    this.nextTwitch -= dt;
    if (this.nextTwitch <= 0) {
      this.nextTwitch = (a > 0.5 ? 0.5 : 3.2) + Math.random() * 4;
      this.twitch = 0.4;
    }
    if (this.twitch > 0) this.twitch -= dt;
    const tw = this.twitch > 0 ? Math.sin(this.twitch * 40) * 0.3 : 0;
    const back = a * 0.5;
    this.earL.rotation.z += (-0.42 - back + tw - this.earL.rotation.z) * Math.min(1, dt * 14);
    this.earR.rotation.z += (0.42 + back - tw * 0.6 - this.earR.rotation.z) * Math.min(1, dt * 14);
    // tail tip swish (the wrapped tail slides a little along the floor)
    this.tailPivot.rotation.y = Math.sin(t * (0.7 + a * 4.5)) * 0.035 * (0.5 + a);
  }
}

// =====================================================================================================
// HUMAN — the woman who lives here: cream cardigan, white top, jeans, white sneakers, long dark hair
// =====================================================================================================
function capsule(r: number, len: number, mat: THREE.Material, radial = 12): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 6, radial), mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

export class Human {
  readonly group = new THREE.Group();
  readonly light: THREE.PointLight;
  mode: 'hidden' | 'idle' | 'patrol' | 'treat' | 'kneel' | 'sit' = 'hidden';
  /** Called on every footfall, with the world position of the foot. */
  onStep: ((x: number, z: number) => void) | null = null;
  private hips: THREE.Group;
  private torso: THREE.Group;
  private legL: THREE.Group;
  private legR: THREE.Group;
  private armL: THREE.Group;
  private armR: THREE.Group;
  private foreL: THREE.Group;
  private foreR: THREE.Group;
  private head: THREE.Group;
  private cardiganBack: THREE.Mesh;
  private hairLocks: THREE.Mesh[] = [];
  private hairFall!: THREE.Mesh;
  private lids: THREE.Mesh[] = [];
  private irises: THREE.Mesh[] = [];
  private fingers: THREE.Mesh[] = [];
  private palm = new THREE.Object3D();
  private chest!: THREE.Mesh;
  private phase = 0;
  private timer = 0;
  private reach = 0;
  private kneel = 0;
  private sitK = 0;
  private wp: THREE.Vector3[] = [];
  private wpI = 0;
  private yaw = 0;
  private treat: THREE.Mesh;
  private treatT = 0;
  private blinkT = 2.4;
  private blink = 0;
  private look = new THREE.Vector3();
  private lookW = 0;
  private headYaw = 0;
  private headPitch = 0;
  private alert = 0;
  private chase: { x: number; z: number } | null = null;
  private cine: 'none' | 'pet' | 'reach' = 'none';
  private cineK = 0;
  private lastS = 0;
  private sfxT = 0;

  constructor() {
    const skin = new THREE.MeshStandardMaterial({ color: 0x7a4a33, roughness: 0.72 });
    const skinDark = new THREE.MeshStandardMaterial({ color: 0x5e3724, roughness: 0.7 });
    const hairM = new THREE.MeshStandardMaterial({ color: 0x17110e, roughness: 0.55 });
    const topM = new THREE.MeshStandardMaterial({ color: 0xf2ede2, roughness: 0.9 });
    const knitM = new THREE.MeshStandardMaterial({ color: 0xe7d9bd, roughness: 1 });
    const jeansM = new THREE.MeshStandardMaterial({ color: 0x3b5a86, roughness: 0.92 });
    const shoeM = new THREE.MeshStandardMaterial({ color: 0xf3f1ea, roughness: 0.7 });
    const soleM = new THREE.MeshStandardMaterial({ color: 0xbdb9ae, roughness: 0.8 });
    const lipM = new THREE.MeshStandardMaterial({ color: 0x7c3a32, roughness: 0.6 });
    const eyeW = new THREE.MeshStandardMaterial({ color: 0xf2ece2, roughness: 0.4 });
    const eyeB = new THREE.MeshStandardMaterial({ color: 0x241812, roughness: 0.3 });

    // hips at 8.34 units above the floor (1 unit = 10 cm -> she is ~1.65 m tall)
    const hips = (this.hips = new THREE.Group());
    hips.position.y = 8.34;
    this.group.add(hips);

    // pelvis / jeans waist
    const pelvis = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), jeansM);
    pelvis.scale.set(1.72, 1.05, 1.25);
    pelvis.position.y = 0.25;
    pelvis.castShadow = pelvis.receiveShadow = true;
    hips.add(pelvis);

    // legs: hip -> knee -> ankle, so she can bend her knees and roll over her toes
    const mkLeg = (sx: number) => {
      const g = new THREE.Group();
      g.position.set(sx * 0.9, 0.05, 0);
      const thigh = capsule(0.74, 1.9, jeansM);
      thigh.position.y = -1.6;
      g.add(thigh);
      const knee = new THREE.Group();
      knee.position.y = -3.2;
      g.add(knee);
      const shin = capsule(0.6, 2.1, jeansM);
      shin.position.y = -1.6;
      knee.add(shin);
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.68, 0.5, 14), jeansM);
      cuff.position.y = -3.15;
      cuff.castShadow = true;
      const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.4, 10), topM);
      sock.position.y = -3.55;
      knee.add(cuff, sock);
      const ankle = new THREE.Group();
      ankle.position.y = -3.85;
      knee.add(ankle);
      const shoe = new THREE.Mesh(new THREE.SphereGeometry(0.62, 14, 10), shoeM);
      shoe.scale.set(1.0, 0.72, 1.75);
      shoe.position.set(0, -0.5, 0.52);
      shoe.castShadow = true;
      const sole = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.22, 2.35), soleM);
      sole.position.set(0, -1.1, 0.5);
      sole.castShadow = true;
      const heelTab = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.62, 0.24), shoeM);
      heelTab.position.set(0, -0.42, -0.62);
      const lace = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.1, 0.9), soleM);
      lace.position.set(0, -0.02, 0.7);
      ankle.add(shoe, sole, heelTab, lace);
      g.userData.knee = knee;
      g.userData.ankle = ankle;
      hips.add(g);
      return g;
    };
    this.legL = mkLeg(-1);
    this.legR = mkLeg(1);

    // torso: white ribbed top + open cream cardigan
    const torso = (this.torso = new THREE.Group());
    torso.position.y = 0.9;
    hips.add(torso);
    const waist = new THREE.Mesh(new THREE.CylinderGeometry(1.28, 1.42, 1.6, 18), topM);
    waist.position.y = 0.85;
    const chest = (this.chest = new THREE.Mesh(new THREE.SphereGeometry(1.5, 18, 14), topM));
    chest.scale.set(1.04, 1.08, 0.92);
    chest.position.y = 2.1;
    const bust = new THREE.Mesh(new THREE.SphereGeometry(1.22, 16, 12), topM);
    bust.scale.set(1.06, 0.72, 0.92);
    bust.position.set(0, 2.05, 0.52);
    const shoulders = new THREE.Mesh(new THREE.SphereGeometry(1.66, 16, 12), topM);
    shoulders.scale.set(1.0, 0.46, 0.6);
    shoulders.position.y = 2.95;
    const waistBand = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 0.3, 18), jeansM);
    waistBand.position.y = 0.02;
    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.42, 0.2), skinDark);
    belt.position.set(0.1, 0.02, 1.34);
    for (const m of [waist, chest, bust, shoulders, waistBand, belt]) {
      m.castShadow = true;
      m.receiveShadow = true;
      torso.add(m);
    }
    // cardigan: back panel, two hanging front panels, collar roll
    const cardiganBack = (this.cardiganBack = new THREE.Mesh(new THREE.BoxGeometry(2.7, 4.2, 0.52), knitM));
    cardiganBack.position.set(0, 1.5, -1.34);
    cardiganBack.castShadow = true;
    const backRound = new THREE.Mesh(new THREE.SphereGeometry(1.56, 16, 12), knitM);
    backRound.scale.set(1.0, 0.8, 0.62);
    backRound.position.set(0, 2.7, -0.92);
    torso.add(cardiganBack, backRound);
    for (const sx of [-1, 1]) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.95, 5.3, 0.42), knitM);
      panel.position.set(sx * 1.15, 1.25, 1.02);
      panel.rotation.z = sx * 0.045;
      panel.castShadow = true;
      const lapel = new THREE.Mesh(new THREE.BoxGeometry(0.34, 4.9, 0.5), knitM);
      lapel.position.set(sx * 0.78, 1.55, 1.3);
      lapel.rotation.z = sx * -0.08;
      lapel.castShadow = true;
      torso.add(panel, lapel);
      // buttons down the right lapel
      if (sx > 0) {
        for (let b = 0; b < 4; b++) {
          const btn = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), skinDark);
          btn.position.set(sx * 0.78, 3.1 - b * 0.85, 1.58);
          torso.add(btn);
        }
        // small pendant necklace
        const pend = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.035, 6, 12), new THREE.MeshStandardMaterial({ color: 0xd8b46a, metalness: 0.9, roughness: 0.3 }));
        pend.position.set(0, 3.02, 1.02);
        torso.add(pend);
      }
    }

    // arms: shoulder -> elbow -> hand, so both sides can reach and carry
    const mkArm = (sx: number) => {
      const g = new THREE.Group();
      g.position.set(sx * 1.95, 2.82, 0);
      const shoulderPuff = new THREE.Mesh(new THREE.SphereGeometry(0.78, 14, 10), knitM);
      shoulderPuff.scale.set(0.9, 0.9, 0.95);
      shoulderPuff.castShadow = true;
      const sleeve = capsule(0.6, 2.0, knitM);
      sleeve.position.y = -1.6;
      g.add(shoulderPuff, sleeve);
      const fore = new THREE.Group();
      fore.position.y = -3.15;
      g.add(fore);
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.52, 0.55, 12), knitM);
      cuff.position.y = -0.2;
      cuff.castShadow = true;
      const palm = new THREE.Mesh(new THREE.SphereGeometry(0.44, 12, 10), skin);
      palm.scale.set(0.95, 1.05, 0.62);
      palm.position.y = -0.72;
      palm.castShadow = true;
      const thumb = capsule(0.15, 0.36, skin);
      thumb.position.set(sx * -0.38, -0.68, 0.18);
      thumb.rotation.z = sx * 0.8;
      fore.add(cuff, palm, thumb);
      for (let f = 0; f < 4; f++) {
        const finger = capsule(0.085, 0.34, skin);
        finger.position.set(-0.24 + f * 0.16, -1.16, 0.02);
        fore.add(finger);
        this.fingers.push(finger);
      }
      return { g, fore };
    };
    const armLo = mkArm(-1);
    const armRo = mkArm(1);
    this.armL = armLo.g;
    this.armR = armRo.g;
    this.foreL = armLo.fore;
    this.foreR = armRo.fore;
    torso.add(this.armL, this.armR);
    this.palm.position.set(0, -0.72, 0.05);
    this.foreR.add(this.palm);

    // neck + head
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.52, 0.9, 12), skin);
    neck.position.y = 3.55;
    neck.castShadow = true;
    torso.add(neck);
    const head = (this.head = new THREE.Group());
    head.position.y = 5.25;
    torso.add(head);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(1.02, 22, 18), skin);
    skull.scale.set(0.94, 1.14, 1.0);
    const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.8, 16, 12), skin);
    jaw.scale.set(0.95, 0.82, 1.0);
    jaw.position.set(0, -0.52, 0.18);
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), skin);
    nose.scale.set(0.9, 1.0, 1.1);
    nose.position.set(0, -0.14, 0.98);
    const lips = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 8), lipM);
    lips.scale.set(1.25, 0.42, 0.62);
    lips.position.set(0, -0.44, 0.9);
    head.add(skull, jaw, nose, lips);
    for (const sx of [-1, 1]) {
      const white = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), eyeW);
      white.scale.set(1.1, 0.72, 0.5);
      white.position.set(sx * 0.36, 0.14, 0.86);
      const iris = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), eyeB);
      iris.position.set(sx * 0.36, 0.14, 0.94);
      iris.userData.baseX = sx * 0.36;
      // an eyelid that drops when she blinks
      const lid = new THREE.Mesh(new THREE.SphereGeometry(0.175, 12, 10), skin);
      lid.scale.set(1.1, 0.74, 0.58);
      lid.position.set(sx * 0.36, 0.15, 0.87);
      lid.visible = false;
      const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 0.3, 4, 6), hairM);
      brow.rotation.z = Math.PI / 2 + sx * -0.12;
      brow.position.set(sx * 0.36, 0.36, 0.9);
      brow.userData.baseY = 0.36;
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), skin);
      ear.scale.set(0.5, 1.1, 0.8);
      ear.position.set(sx * 0.95, 0.05, 0.05);
      head.add(white, iris, lid, brow, ear);
      this.irises.push(iris);
      this.lids.push(lid);
    }
    // long dark hair: crown, side curtains over the shoulders and a long back fall
    const crown = new THREE.Mesh(new THREE.SphereGeometry(1.1, 20, 16), hairM);
    crown.scale.set(1.02, 1.06, 1.08);
    crown.position.set(0, 0.26, -0.12);
    const part = new THREE.Mesh(new THREE.SphereGeometry(1.04, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.42), hairM);
    part.position.set(0, 0.34, -0.06);
    part.scale.set(1.02, 0.98, 1.06);
    const fall = new THREE.Mesh(new THREE.CapsuleGeometry(1.12, 3.0, 8, 16), hairM);
    fall.scale.set(1.06, 1, 0.62);
    fall.position.set(0, -1.55, -0.72);
    fall.rotation.x = 0.12;
    fall.castShadow = true;
    this.hairFall = fall;
    head.add(crown, part, fall);
    for (const sx of [-1, 1]) {
      const lock = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 2.5, 6, 10), hairM);
      lock.position.set(sx * 0.92, -1.15, 0.36);
      lock.rotation.z = sx * 0.12;
      lock.castShadow = true;
      head.add(lock);
      this.hairLocks.push(lock);
    }
    // soft fringe swept to one side
    const fringe = new THREE.Mesh(new THREE.SphereGeometry(0.72, 14, 10), hairM);
    fringe.scale.set(1.32, 0.5, 0.52);
    fringe.position.set(0.14, 0.78, 0.7);
    fringe.rotation.z = -0.28;
    fringe.castShadow = true;
    head.add(fringe);

    // treat held in the reaching hand (a tiny cookie / crumb), shown during 'treat' mode
    const tc = document.createElement('canvas');
    tc.width = tc.height = 64;
    const tx = tc.getContext('2d')!;
    tx.fillStyle = '#e8b25a';
    tx.fillRect(0, 0, 64, 64);
    tx.fillStyle = '#6b3a1a';
    for (let i = 0; i < 9; i++) tx.fillRect(8 + ((i * 23) % 48), 8 + ((i * 37) % 48), 7, 7);
    const treatTex = new THREE.CanvasTexture(tc);
    treatTex.colorSpace = THREE.SRGBColorSpace;
    this.treat = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.16, 16), new THREE.MeshStandardMaterial({ map: treatTex, roughness: 0.9 }));
    this.treat.position.set(0, -1.62, 0.16);
    this.treat.rotation.x = 0.4;
    this.foreR.add(this.treat);
    this.treat.visible = false;

    this.light = new THREE.PointLight(0xffd9b0, 0, 30, 2);
    this.light.position.set(0, 12, 0);
    this.group.add(this.light);

    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.castShadow = true;
    });
    this.group.visible = false;
    this.group.scale.setScalar(1.04);
  }

  /** Where her right palm is, in world space (used by the pet ending). */
  get handTip(): THREE.Vector3 {
    this.group.updateMatrixWorld(true);
    return this.palm.getWorldPosition(new THREE.Vector3());
  }
  get alertLevel(): number {
    return this.alert;
  }
  /** 0 = relaxed, 1 = she has seen something and is scanning for it. */
  setAlert(a: number): void {
    this.alert = THREE.MathUtils.clamp(a, 0, 1);
  }
  /** Make her look at a world point for a while (0..1 weight). */
  setLook(x: number, y: number, z: number, weight = 1): void {
    this.look.set(x, y, z);
    this.lookW = THREE.MathUtils.clamp(weight, 0, 1);
  }
  /** Scripted arm poses: cradle the mouse, or reach down for it. */
  cinematic(mode: 'none' | 'pet' | 'reach', k = 0): void {
    this.cine = mode;
    this.cineK = THREE.MathUtils.clamp(k, 0, 1);
    if (mode !== 'none') this.group.visible = true;
  }
  /** Stand still at a spot, facing a yaw. */
  standAt(x: number, z: number, yaw: number): void {
    this.mode = 'idle';
    this.group.visible = true;
    this.group.position.set(x, 0, z);
    this.yaw = yaw;
    this.chase = null;
  }
  /** Walk toward a live target (the mouse) — used while she is alerted. */
  chaseTo(x: number, z: number): void {
    this.chase = { x, z };
  }
  clearChase(): void {
    this.chase = null;
  }

  /** Walk a path (world coords, y ignored). */
  startPatrol(points: THREE.Vector3[], onDone?: () => void): void {
    this.wp = points;
    this.wpI = 0;
    this.mode = 'patrol';
    this.timer = 0;
    this.chase = null;
    this.done = onDone ?? null;
    this.group.visible = true;
    this.group.position.copy(points[0]);
    this.yaw = Math.atan2(points[1 % points.length].x - points[0].x, points[1 % points.length].z - points[0].z);
  }
  private done: (() => void) | null = null;

  /** Bend down and offer a treat at (x,z), then leave. */
  startTreat(x: number, z: number, yawTo: number): void {
    this.mode = 'treat';
    this.timer = 0;
    this.chase = null;
    this.group.visible = true;
    this.group.position.set(x, 0, z);
    this.yaw = yawTo;
    this.treat.visible = true;
    this.treatT = 0;
  }
  /** Kneel and hold out a hand (used by the good ending). Stays put. */
  startKneel(x: number, z: number, yawTo: number): void {
    this.mode = 'kneel';
    this.timer = 0;
    this.chase = null;
    this.group.visible = true;
    this.group.position.set(x, 0, z);
    this.yaw = yawTo;
    this.treat.visible = true;
    this.treatT = 0;
  }
  /** Sit down on the floor and rest a hand there — the ending where she keeps you. */
  startSit(x: number, z: number, yawTo: number): void {
    this.mode = 'sit';
    this.timer = 0;
    this.chase = null;
    this.group.visible = true;
    this.group.position.set(x, 0, z);
    this.yaw = yawTo;
    this.treat.visible = true;
    this.treatT = 0;
  }
  hide(): void {
    this.mode = 'hidden';
    this.group.visible = false;
    this.light.intensity = 0;
    this.treat.visible = false;
    this.chase = null;
    this.lookW = 0;
    this.alert = 0;
    this.cine = 'none';
    this.cineK = 0;
    this.sitK = 0;
    this.kneel = 0;
    this.reach = 0;
  }
  get pos(): THREE.Vector3 {
    return this.group.position;
  }

  update(dt: number, t: number): void {
    if (this.mode === 'hidden') {
      this.light.intensity = 0;
      return;
    }
    let moving = 0;
    if (this.mode === 'patrol') {
      this.timer += dt;
      const target = this.chase ?? (this.wpI < this.wp.length ? this.wp[this.wpI] : null);
      if (target) {
        const dx = target.x - this.group.position.x;
        const dz = target.z - this.group.position.z;
        const d = Math.hypot(dx, dz);
        const wantYaw = Math.atan2(dx, dz);
        let dy = wantYaw - this.yaw;
        dy = ((dy + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
        this.yaw += dy * Math.min(1, dt * (this.chase ? 6 : 4));
        const stopAt = this.chase ? 2.6 : 0.6;
        if (d < stopAt) {
          if (!this.chase) this.wpI++;
        } else {
          const sp = this.chase ? 3.6 : Math.min(4.6, 2 + d * 2);
          this.group.position.x += (dx / d) * sp * dt;
          this.group.position.z += (dz / d) * sp * dt;
          moving = 1;
          this.phase += dt * (5.2 + sp * 0.5);
        }
      } else if (this.timer > 9) {
        this.hide();
        this.done?.();
      }
      this.reach += (0 - this.reach) * Math.min(1, dt * 4);
    } else if (this.mode === 'sit') {
      this.timer += dt;
      this.reach += (0.85 - this.reach) * Math.min(1, dt * 2.4);
      this.treatT += dt;
    } else if (this.mode === 'treat' || this.mode === 'kneel') {
      this.timer += dt;
      this.reach += ((this.mode === 'kneel' ? 0.86 : 1) - this.reach) * Math.min(1, dt * 2.4);
      this.treatT += dt;
      if (this.mode === 'treat' && this.timer > 3.4) {
        this.treat.visible = false;
        this.hide();
        this.reach = 0;
      }
    } else {
      this.reach += (0 - this.reach) * Math.min(1, dt * 4);
      this.phase += dt * 0.0;
    }

    // footfalls
    if (moving) {
      const s = Math.sin(this.phase);
      if (s * this.lastS < 0) this.onStep?.(this.group.position.x, this.group.position.z);
      this.lastS = s;
    }

    this.group.rotation.y = this.yaw;

    const sitting = this.mode === 'sit';
    this.sitK += ((sitting ? 1 : 0) - this.sitK) * Math.min(1, dt * 1.7);
    const sit = this.sitK;
    const kneelWant = this.cine === 'pet' && !sitting ? 1 : 0;
    this.kneel += (kneelWant - this.kneel) * Math.min(1, dt * 2);

    // ---- look at the mouse (or drift about the room)
    let wantYawHead = Math.sin(t * 0.45) * 0.16 * (1 - this.kneel);
    let wantPitchHead = Math.sin(t * 0.7) * 0.03 - 0.06;
    if (this.lookW > 0.001) {
      const lx = this.look.x - this.group.position.x;
      const ly = this.look.y - (this.group.position.y + 13.4 - sit * 5.8 - this.kneel * 3.2);
      const lz = this.look.z - this.group.position.z;
      const flat = Math.hypot(lx, lz);
      let yawTo = Math.atan2(lx, lz) - this.yaw;
      yawTo = ((yawTo + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
      const pitchTo = -Math.atan2(ly, Math.max(0.3, flat));
      wantYawHead += (THREE.MathUtils.clamp(yawTo, -0.9, 0.9) - wantYawHead) * this.lookW;
      wantPitchHead += (THREE.MathUtils.clamp(pitchTo, -0.95, 0.5) - wantPitchHead) * this.lookW;
    }
    const hk = Math.min(1, dt * 3.4);
    this.headYaw += (wantYawHead - this.headYaw) * hk;
    this.headPitch += (wantPitchHead - this.headPitch) * hk;

    // ---- pose
    const amp = moving * 0.5 * (1 - this.kneel * 0.7);
    const kneeL = this.legL.userData.knee as THREE.Group;
    const kneeR = this.legR.userData.knee as THREE.Group;
    const ankleL = this.legL.userData.ankle as THREE.Group;
    const ankleR = this.legR.userData.ankle as THREE.Group;
    const sw = Math.sin(this.phase);
    this.legL.rotation.x = sw * amp - this.kneel * 0.16;
    this.legR.rotation.x = -sw * amp - this.kneel * 0.1;
    // knees bend on the back swing; kneeling folds the shins back under her
    kneeL.rotation.x = -Math.max(0, -sw) * amp * 1.5 + this.kneel * 1.5;
    kneeR.rotation.x = -Math.max(0, sw) * amp * 1.5 + this.kneel * 1.42;
    ankleL.rotation.x = -sw * amp * 0.55 - this.kneel * 0.26;
    ankleR.rotation.x = sw * amp * 0.55 - this.kneel * 0.2;

    // arms: walk swing, then blend the scripted reach on top
    const reachK = this.cine === 'pet' ? this.cineK : this.reach;
    const downK = this.cine === 'reach' ? this.cineK : 0;
    this.armL.rotation.x = -sw * amp * 0.6 + this.reach * 0.3;
    this.armL.rotation.z = 0.1;
    this.foreL.rotation.x = -0.18 - Math.max(0, -sw) * amp * 0.7;
    this.armR.rotation.x = sw * amp * 0.6 - reachK * (1.05 - 0.35 * this.cineK) - downK * 1.4;
    this.armR.rotation.z = -0.1 - reachK * 0.18;
    this.foreR.rotation.x = -0.18 + reachK * 0.95 + downK * 0.2;
    this.foreR.rotation.z = reachK * -0.12;
    // offering something down at the floor: keep the arm low and open
    const offer = this.mode === 'treat' || this.mode === 'kneel' ? this.reach : 0;
    if (offer > 0.001) {
      const L = THREE.MathUtils.lerp;
      this.armR.rotation.x = L(this.armR.rotation.x, -0.42, offer);
      this.foreR.rotation.x = L(this.foreR.rotation.x, 0.16, offer);
      this.foreR.rotation.z = L(this.foreR.rotation.z, -0.2, offer);
      this.armL.rotation.x = L(this.armL.rotation.x, 0.12, offer);
    }
    // a gentle cradling stroke
    const stroke = this.cine === 'pet' ? Math.sin(t * 2.4) * 0.09 * this.cineK : 0;
    this.foreR.rotation.z += stroke;
    for (let i = 0; i < this.fingers.length; i++) {
      const f = this.fingers[i];
      f.rotation.x = -0.15 - reachK * 0.55 - downK * 0.7;
    }

    // body: bob, lean with steps, breathe, kneel
    const bob = Math.abs(sw) * 0.34 * moving;
    this.hips.position.y = 8.34 + bob - this.kneel * 4.0 - sit * 5.9;
    if (sit > 0.001) {
      const L = THREE.MathUtils.lerp;
      this.legL.rotation.x = L(this.legL.rotation.x, -1.52, sit);
      this.legR.rotation.x = L(this.legR.rotation.x, -1.46, sit);
      kneeL.rotation.x = L(kneeL.rotation.x, 0.16, sit);
      kneeR.rotation.x = L(kneeR.rotation.x, 0.1, sit);
      ankleL.rotation.x = L(ankleL.rotation.x, 0.5, sit);
      ankleR.rotation.x = L(ankleR.rotation.x, 0.44, sit);
      this.armL.rotation.x = L(this.armL.rotation.x, 0.14, sit);
      this.foreL.rotation.x = L(this.foreL.rotation.x, -0.26, sit);
      this.armR.rotation.x = L(this.armR.rotation.x, -0.3, sit);
      this.armR.rotation.z = L(this.armR.rotation.z, -0.22, sit);
      this.foreR.rotation.x = L(this.foreR.rotation.x, -0.02, sit);
      this.foreR.rotation.z = L(this.foreR.rotation.z, -0.18, sit);
    }
    this.hips.rotation.z = sw * 0.035 * moving;
    this.torso.rotation.x = 0.03 + this.kneel * 0.38 * (1 - sit) + this.reach * 0.3 + downK * 0.22 + sit * 0.16 + Math.sin(this.phase * 2) * 0.012 * moving;
    this.torso.rotation.y = -sw * 0.07 * moving;
    this.torso.rotation.z = Math.sin(t * 0.9) * 0.006;
    // breathing + posture when alert
    const breath = 1 + Math.sin(t * 1.6) * 0.012;
    this.chest.scale.set(1.04 * breath, 1.08 * breath, 0.92 * breath);
    this.head.rotation.x = this.headPitch - this.kneel * 0.32 * (1 - sit) - this.alert * 0.05;
    this.head.rotation.y = this.headYaw;
    this.head.rotation.z = Math.sin(t * 0.6) * 0.02;

    // blink
    this.blinkT -= dt;
    if (this.blinkT <= 0) {
      this.blink = 1;
      this.blinkT = 2.4 + Math.random() * 3.4;
    }
    this.blink = Math.max(0, this.blink - dt * 7);
    const bl = Math.min(1, this.blink);
    for (const l of this.lids) {
      l.visible = bl > 0.04;
      l.scale.y = 0.06 + 0.62 * bl;
      l.position.y = 0.15 + 0.06 * (1 - bl);
    }
    // pupils drift with the look direction
    for (const ir of this.irises) {
      const bx = ir.userData.baseX as number;
      ir.position.x = bx + this.headYaw * 0.05;
      ir.position.y = 0.14 - this.headPitch * 0.04;
    }
    // hair sway
    const sway = Math.sin(t * 1.7) * 0.03 + sw * 0.06 * moving;
    for (const l of this.hairLocks) l.rotation.x = sway;
    this.hairFall.rotation.x = 0.12 + sway * 0.5;
    this.cardiganBack.rotation.x = 0.02 + sway * 0.6 + this.kneel * 0.1;

    // she carries her own warm light; when alerted it hardens
    this.sfxT += dt;
    this.light.position.set(0, 12.5, 2.6);
    const base = 120 + this.alert * 55 + Math.sin(t * 3.1) * 6;
    this.light.intensity = base;
    this.light.color.setHSL(0.075 - this.alert * 0.03, 0.55 + this.alert * 0.2, 0.72 - this.alert * 0.12);
  }
}

// Ruler regalia + helpers for re-using the photoscanned mouse for the colony and the six rulers
// =====================================================================================================
export interface Regalia {
  crown: THREE.Group;
  cape: THREE.Group;
  sceptre: THREE.Group;
}

export function makeRegalia(capeColour: number, gemColour = 0xd41e3c): Regalia {
  // sizes are in the scanned mouse's local units (nose-to-tail ~0.15 before group scaling)
  const gold = new THREE.MeshStandardMaterial({ color: 0xe0b23c, roughness: 0.26, metalness: 0.92, emissive: 0x4a3000, emissiveIntensity: 0.35 });
  const crown = new THREE.Group();
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.085, 0.085, 14, 1, true), gold);
  band.material.side = THREE.DoubleSide;
  crown.add(band);
  for (let k = 0; k < 8; k++) {
    const a2 = (k / 8) * Math.PI * 2;
    const p = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.08, 4), gold);
    p.position.set(Math.cos(a2) * 0.084, 0.08, Math.sin(a2) * 0.084);
    crown.add(p);
  }
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.04), new THREE.MeshStandardMaterial({ color: gemColour, emissive: gemColour, emissiveIntensity: 0.9, roughness: 0.2 }));
  gem.position.set(0, 0.0, 0.1);
  crown.add(gem);
  crown.position.set(0, 0.15, 0.07); // sits on the head bone between the ears
  crown.rotation.x = -0.16;
  crown.traverse((o) => ((o as THREE.Mesh).castShadow = true));

  const capeM = new THREE.MeshStandardMaterial({ color: capeColour, roughness: 0.9, side: THREE.DoubleSide });
  const cape = new THREE.Group();
  const cg = new THREE.PlaneGeometry(0.4, 0.52, 8, 10);
  cg.translate(0, -0.25, 0);
  const cp = cg.attributes.position;
  for (let i = 0; i < cp.count; i++) {
    const y = cp.getY(i);
    const x = cp.getX(i);
    cp.setZ(i, -Math.abs(Math.sin(y * 13 + x * 6)) * 0.055 - (y < -0.34 ? -(y + 0.34) * 0.4 : 0));
    cp.setX(i, x * (1 + (-y) * 0.55));
  }
  cg.computeVertexNormals();
  const capeMesh = new THREE.Mesh(cg, capeM);
  capeMesh.castShadow = true;
  capeMesh.position.set(0, 0.115, -0.105);
  cape.add(capeMesh);
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.028, 8, 18), new THREE.MeshStandardMaterial({ color: capeColour, roughness: 0.8 }));
  collar.rotation.x = Math.PI / 2 - 0.25;
  collar.position.set(0, 0.135, 0.02);
  cape.add(collar);

  const sceptre = new THREE.Group();
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.012, 0.5, 6), gold);
  rod.position.y = -0.1;
  const orb = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), new THREE.MeshStandardMaterial({ color: 0xffe6a0, emissive: 0xffb23c, emissiveIntensity: 1.1, roughness: 0.25 }));
  orb.position.y = 0.18;
  const claw = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.014, 0.06, 8), gold);
  claw.position.y = 0.135;
  sceptre.add(rod, claw, orb);
  sceptre.position.set(0.165, -0.03, 0.2);
  sceptre.rotation.z = -0.3;
  sceptre.traverse((o) => ((o as THREE.Mesh).castShadow = true));
  return { crown, cape, sceptre };
}

/** Create a new rigged mouse from the scanned rat template, with a fur tint and size. */
export function makeMouse(template: THREE.Object3D, tint: [number, number, number], scale: number): Mouse {
  template.updateMatrixWorld(true);
  const m = new Mouse(template as THREE.Group);
  m.group.scale.setScalar(scale);
  const mat = m.mesh.material as THREE.MeshStandardMaterial;
  mat.color.setRGB(tint[0], tint[1], tint[2]);
  return m;
}
