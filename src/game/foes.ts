import * as THREE from 'three';
import { collide, type Body, type Collider, type Hit } from './physics';

/** What a foe needs to know about the world and the mouse. */
export interface FoeWorld {
  px: number;
  py: number;
  pz: number;
  pr: number;
  pspeed: number;
  riding: boolean;
  cols: Collider[];
  bounds: { x0: number; x1: number; z0: number; z1: number };
  hurt(dmg: number, fromX: number, fromZ: number): void;
  fx(x: number, y: number, z: number, n: number, r: number, g: number, b: number): void;
  sfx(name: 'hit' | 'squish' | 'buzz' | 'croak' | 'thud' | 'pop'): void;
}

const angDiff = (a: number, b: number) => {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};
const clamp = THREE.MathUtils.clamp;

export abstract class Foe {
  readonly group = new THREE.Group();
  x = 0;
  y = 0;
  z = 0;
  yaw = 0;
  r = 1;
  h = 1;
  hp = 1;
  alive = true;
  gone = false;
  /** True while touching it hurts. */
  hostile = false;
  protected dying = 0;
  protected flash = 0;
  protected kx = 0;
  protected kz = 0;
  protected mats: THREE.MeshStandardMaterial[] = [];
  protected body: Body = { x: 0, y: 0, z: 0, r: 1, h: 1 };
  protected hit: Hit = { nx: 0, nz: 0, col: null };

  constructor(protected w: FoeWorld) {}

  get top(): number {
    return this.y + this.h;
  }

  damage(n: number, fromX: number, fromZ: number, knock = 6, _shot = false): boolean {
    if (!this.alive) return false;
    this.hp -= n;
    this.flash = 0.14;
    const dx = this.x - fromX;
    const dz = this.z - fromZ;
    const d = Math.hypot(dx, dz) || 1;
    this.kx = (dx / d) * knock;
    this.kz = (dz / d) * knock;
    if (this.hp <= 0) {
      this.alive = false;
      this.dying = 0.42;
      this.w.sfx('squish');
      this.w.fx(this.x, this.y + this.h * 0.5, this.z, 12, 0.9, 0.8, 0.3);
    } else this.w.sfx('hit');
    return !this.alive;
  }

  protected base(dt: number): void {
    this.flash = Math.max(0, this.flash - dt);
    for (const m of this.mats) m.emissiveIntensity = this.flash > 0 ? 1.5 : ((m.userData.glow as number) ?? 0);
    if (!this.alive) {
      this.dying -= dt;
      const s = clamp(this.dying / 0.42, 0.01, 1);
      this.group.scale.setScalar(s * (1 + (1 - s) * 0.7));
      this.group.rotation.y += dt * 16;
      if (this.dying <= 0) {
        this.gone = true;
        this.group.visible = false;
      }
    }
  }

  /** Returns true if it bounced off a wall. */
  protected move(dt: number, r: number, h: number, wallBounce: boolean): boolean {
    const b = this.body;
    b.x = this.x + this.kx * dt;
    b.z = this.z + this.kz * dt;
    b.y = this.y;
    b.r = r;
    b.h = h;
    const k = Math.exp(-6 * dt);
    this.kx *= k;
    this.kz *= k;
    const hitWall = collide(b, this.w.cols, 0.05, this.hit);
    const bd = this.w.bounds;
    if (b.x < bd.x0 + r) { b.x = bd.x0 + r; this.hit.nx = 1; this.hit.nz = 0; }
    if (b.x > bd.x1 - r) { b.x = bd.x1 - r; this.hit.nx = -1; this.hit.nz = 0; }
    if (b.z < bd.z0 + r) { b.z = bd.z0 + r; this.hit.nx = 0; this.hit.nz = 1; }
    if (b.z > bd.z1 - r) { b.z = bd.z1 - r; this.hit.nx = 0; this.hit.nz = -1; }
    this.x = b.x;
    this.z = b.z;
    if (hitWall && wallBounce) {
      const vn = this.kx * this.hit.nx + this.kz * this.hit.nz;
      if (vn < 0) {
        this.kx -= 2 * vn * this.hit.nx;
        this.kz -= 2 * vn * this.hit.nz;
      }
    }
    return hitWall;
  }

  abstract tick(dt: number, t: number): void;
}

// ---------------------------------------------------------------------------------------------- beetle
/** Patrols, spots the mouse, winds up with a shake, then charges in a straight line. */
export class Beetle extends Foe {
  state: 'roam' | 'chase' | 'wind' | 'charge' | 'stun' = 'roam';
  private st = 0;
  private dirX = 0;
  private dirZ = 1;
  private roamA = Math.random() * 6;
  private legs: THREE.Object3D[] = [];
  private homeX: number;
  private homeZ: number;
  private gait = Math.random() * 6;

  constructor(w: FoeWorld, x: number, z: number, homeX = x, homeZ = z) {
    super(w);
    this.x = this.homeX = homeX;
    this.z = this.homeZ = homeZ;
    this.r = 1.05;
    this.h = 0.95;
    this.hp = 2;
    this.yaw = Math.random() * 6.28;
    const shell = new THREE.MeshStandardMaterial({ color: 0x1c6e48, metalness: 0.75, roughness: 0.2, emissive: 0xffffff, emissiveIntensity: 0 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x15171a, metalness: 0.4, roughness: 0.4, emissive: 0xffffff, emissiveIntensity: 0 });
    const eye = new THREE.MeshStandardMaterial({ color: 0x400000, emissive: 0xff2a10, emissiveIntensity: 1.4 });
    eye.userData.glow = 1.4;
    this.mats.push(shell, dark);
    const body = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), shell);
    body.scale.set(0.95, 0.62, 1.3);
    body.position.y = 0.58;
    const seam = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.1, 2.3), dark);
    seam.position.set(0, 1.17, -0.1);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.45, 12, 10), dark);
    head.position.set(0, 0.45, 1.25);
    this.group.add(body, seam, head);
    for (const sx of [-1, 1]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.7, 6), dark);
      horn.rotation.x = Math.PI / 2;
      horn.rotation.z = sx * 0.35;
      horn.position.set(sx * 0.24, 0.38, 1.72);
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), eye);
      e.position.set(sx * 0.27, 0.66, 1.47);
      this.group.add(horn, e);
      for (let i = 0; i < 3; i++) {
        const leg = new THREE.Group();
        leg.position.set(sx * 0.75, 0.5, 0.8 - i * 0.8);
        const seg = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.1, 0.12), dark);
        seg.position.set(sx * 0.42, -0.16, 0);
        seg.rotation.z = -sx * 0.45;
        leg.add(seg);
        leg.userData.side = sx;
        leg.userData.phase = i * 2.1 + (sx > 0 ? Math.PI : 0);
        this.group.add(leg);
        this.legs.push(leg);
      }
    }
    this.group.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = true;
    });
    this.group.position.set(x, 0, z);
  }

  tick(dt: number, t: number): void {
    this.base(dt);
    if (this.gone) return;
    const w = this.w;
    this.st -= dt;
    const dx = w.px - this.x;
    const dz = w.pz - this.z;
    const d = Math.hypot(dx, dz) || 1;
    const near = w.py < this.y + 3.5;
    let speed = 0;
    let tx = 0;
    let tz = 0;
    switch (this.state) {
      case 'roam': {
        this.roamA += dt * 0.45;
        tx = this.homeX + Math.sin(this.roamA) * 4;
        tz = this.homeZ + Math.cos(this.roamA * 0.7) * 4;
        speed = 1.6;
        if (d < 13 && near) this.state = 'chase';
        break;
      }
      case 'chase':
        tx = w.px;
        tz = w.pz;
        speed = 4.8;
        if (d < 7.5 && near) {
          this.state = 'wind';
          this.st = 0.62;
          w.sfx('buzz');
        } else if (d > 20 || !near) this.state = 'roam';
        break;
      case 'wind':
        this.yaw += angDiff(Math.atan2(dx, dz), this.yaw) * Math.min(1, dt * 10);
        if (this.st <= 0) {
          this.state = 'charge';
          this.st = 1.0;
          this.dirX = dx / d;
          this.dirZ = dz / d;
        }
        break;
      case 'charge':
        tx = this.x + this.dirX * 5;
        tz = this.z + this.dirZ * 5;
        speed = 15;
        break;
      case 'stun':
        if (this.st <= 0) this.state = 'chase';
        break;
    }
    if (this.state !== 'wind' && this.state !== 'stun' && (tx || tz)) {
      const want = Math.atan2(tx - this.x, tz - this.z);
      this.yaw += angDiff(want, this.yaw) * Math.min(1, dt * (this.state === 'charge' ? 0 : 6));
      const step = speed * dt;
      this.kx += Math.sin(this.yaw) * step * 6;
      this.kz += Math.cos(this.yaw) * step * 6;
    }
    const hitWall = this.move(dt, this.r, this.h, true);
    if (this.state === 'charge' && (this.st <= 0 || hitWall)) {
      this.state = 'stun';
      this.st = 1.25;
      if (hitWall) {
        w.sfx('thud');
        w.fx(this.x, 0.6, this.z, 6, 0.7, 0.7, 0.6);
      }
    }
    this.hostile = this.state === 'charge';
    this.gait += dt * (this.state === 'charge' ? 34 : speed * 3.2);
    for (const leg of this.legs) leg.rotation.y = Math.sin(this.gait + (leg.userData.phase as number)) * 0.5;
    const shake = this.state === 'wind' ? Math.sin(t * 60) * 0.07 : 0;
    const stun = this.state === 'stun' ? Math.sin(t * 9) * 0.25 : 0;
    this.group.position.set(this.x + shake, this.y + (this.state === 'charge' ? Math.abs(Math.sin(this.gait)) * 0.06 : 0), this.z);
    this.group.rotation.set(this.state === 'charge' ? 0.12 : 0, this.yaw + stun, this.state === 'stun' ? Math.sin(t * 7) * 0.2 : 0);
  }
}

// ---------------------------------------------------------------------------------------------- wasp
/** Circles overhead, then dives. Dies to a single shot or a stomp. */
export class Wasp extends Foe {
  state: 'hover' | 'aim' | 'dive' | 'rise' = 'hover';
  private st = 1.5 + Math.random() * 2;
  private orbit = Math.random() * 6.28;
  private dir = new THREE.Vector3();
  private wings: THREE.Object3D[] = [];

  constructor(w: FoeWorld, x: number, z: number) {
    super(w);
    this.x = x;
    this.z = z;
    this.y = 3.6;
    this.r = 0.75;
    this.h = 0.75;
    this.hp = 1;
    const stripe = (() => {
      const c = document.createElement('canvas');
      c.width = 16;
      c.height = 64;
      const g = c.getContext('2d')!;
      for (let i = 0; i < 8; i++) {
        g.fillStyle = i % 2 ? '#17130a' : '#ffc81e';
        g.fillRect(0, i * 8, 16, 8);
      }
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    })();
    const yellow = new THREE.MeshStandardMaterial({ color: 0xffc81e, roughness: 0.5, emissive: 0xffffff, emissiveIntensity: 0 });
    const black = new THREE.MeshStandardMaterial({ color: 0x17130a, roughness: 0.45, emissive: 0xffffff, emissiveIntensity: 0 });
    const striped = new THREE.MeshStandardMaterial({ map: stripe, roughness: 0.45, emissive: 0xffffff, emissiveIntensity: 0 });
    this.mats.push(yellow, black, striped);
    const abdomen = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10), striped);
    abdomen.scale.set(0.85, 0.85, 1.5);
    abdomen.position.set(0, 0.4, -0.65);
    const sting = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.5, 6), black);
    sting.rotation.x = -Math.PI / 2;
    sting.position.set(0, 0.4, -1.55);
    const thorax = new THREE.Mesh(new THREE.SphereGeometry(0.4, 12, 10), black);
    thorax.position.set(0, 0.45, 0.15);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), yellow);
    head.position.set(0, 0.45, 0.68);
    this.group.add(abdomen, sting, thorax, head);
    const wingMat = new THREE.MeshBasicMaterial({ color: 0xe8f6ff, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false });
    for (const sx of [-1, 1]) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), black);
      e.position.set(sx * 0.2, 0.55, 0.88);
      const wing = new THREE.Group();
      wing.position.set(sx * 0.2, 0.78, 0.1);
      const wm = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.5), wingMat);
      wm.rotation.x = Math.PI / 2;
      wm.position.x = sx * 0.65;
      wing.add(wm);
      wing.userData.side = sx;
      this.group.add(e, wing);
      this.wings.push(wing);
    }
    this.group.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && (o as THREE.Mesh).material !== wingMat) o.castShadow = true;
    });
    this.group.position.set(x, this.y, z);
  }

  tick(dt: number, t: number): void {
    this.base(dt);
    if (this.gone) return;
    const w = this.w;
    this.st -= dt;
    let tx = this.x;
    let ty = this.y;
    let tz = this.z;
    switch (this.state) {
      case 'hover':
        this.orbit += dt * 0.9;
        tx = w.px + Math.cos(this.orbit) * 5.5;
        tz = w.pz + Math.sin(this.orbit) * 5.5;
        ty = 3.6 + Math.sin(t * 2 + this.orbit) * 0.4;
        if (this.st <= 0 && Math.hypot(w.px - this.x, w.pz - this.z) < 12) {
          this.state = 'aim';
          this.st = 0.75;
          w.sfx('buzz');
        }
        break;
      case 'aim':
        this.yaw += angDiff(Math.atan2(w.px - this.x, w.pz - this.z), this.yaw) * Math.min(1, dt * 10);
        if (this.st <= 0) {
          this.state = 'dive';
          this.st = 1.25;
          this.dir.set(w.px - this.x, w.py + 0.5 - this.y, w.pz - this.z).normalize();
        }
        break;
      case 'dive':
        tx = this.x + this.dir.x * 6;
        ty = this.y + this.dir.y * 6;
        tz = this.z + this.dir.z * 6;
        if (this.st <= 0 || this.y < 0.25) {
          this.state = 'rise';
          this.st = 1.1;
        }
        break;
      case 'rise':
        ty = 3.8;
        if (this.st <= 0) {
          this.state = 'hover';
          this.st = 1.8 + Math.random() * 2.2;
        }
        break;
    }
    if (this.state !== 'aim') {
      if (this.state === 'dive') {
        this.x += this.dir.x * 14 * dt;
        this.y += this.dir.y * 14 * dt;
        this.z += this.dir.z * 14 * dt;
        this.yaw = Math.atan2(this.dir.x, this.dir.z);
      } else {
        const f = 1 - Math.exp(-dt * 2.6);
        this.x += (tx - this.x) * f;
        this.y += (ty - this.y) * f;
        this.z += (tz - this.z) * f;
        this.yaw += angDiff(Math.atan2(w.px - this.x, w.pz - this.z), this.yaw) * Math.min(1, dt * 4);
      }
    }
    this.x += this.kx * dt;
    this.z += this.kz * dt;
    this.kx *= Math.exp(-6 * dt);
    this.kz *= Math.exp(-6 * dt);
    const bd = w.bounds;
    this.x = clamp(this.x, bd.x0 + 1, bd.x1 - 1);
    this.z = clamp(this.z, bd.z0 + 1, bd.z1 - 1);
    this.y = Math.max(0.25, this.y);
    this.hostile = this.state === 'dive';
    const flap = Math.sin(t * (this.state === 'aim' ? 95 : 70)) * 0.75;
    for (const wg of this.wings) wg.rotation.z = (wg.userData.side as number) * (0.25 + flap);
    const jitter = this.state === 'aim' ? Math.sin(t * 70) * 0.08 : 0;
    this.group.position.set(this.x + jitter, this.y, this.z);
    this.group.rotation.set(this.state === 'dive' ? 0.7 : 0, this.yaw, 0);
  }
}

// ---------------------------------------------------------------------------------------------- toad (boss)
/**
 * The boss. Hops onto the mouse (dodge the red ring, jump the shockwave), lashes its tongue,
 * and is only truly vulnerable while dizzy after a missed hop.
 */
export class Toad extends Foe {
  state: 'sleep' | 'idle' | 'wind' | 'hop' | 'dizzy' | 'tongueWind' | 'tongue' = 'sleep';
  hp = 20;
  private st = 0;
  private from = new THREE.Vector3();
  private to = new THREE.Vector3();
  private hops = 0;
  private summoned = false;
  private ring: THREE.Mesh;
  private ringR = 0;
  private ringHit = false;
  private marker: THREE.Mesh;
  private tongue: THREE.Mesh;
  private tDir = new THREE.Vector3();
  private tLen = 0;
  private tHit = false;
  private throat: THREE.Mesh;
  private ax = 0;
  private az = 0;
  private ar = 19;
  /** Set when something bounced off its skin; the game turns that into a hint. */
  deflected = false;

  constructor(w: FoeWorld, x: number, z: number) {
    super(w);
    this.x = x;
    this.z = z;
    this.r = 4.4;
    this.h = 3.9;
    this.yaw = 0;
    const skinTex = (() => {
      const c = document.createElement('canvas');
      c.width = c.height = 256;
      const g = c.getContext('2d')!;
      g.fillStyle = '#5d7a34';
      g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 160; i++) {
        const px = Math.random() * 256;
        const py = Math.random() * 256;
        const rad = 3 + Math.random() * 11;
        g.fillStyle = Math.random() < 0.5 ? 'rgba(40,58,20,0.55)' : 'rgba(140,160,70,0.4)';
        g.beginPath();
        g.ellipse(px, py, rad, rad * 0.8, Math.random() * 3, 0, 6.3);
        g.fill();
      }
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    })();
    const skin = new THREE.MeshStandardMaterial({ map: skinTex, roughness: 0.55, emissive: 0xffffff, emissiveIntensity: 0 });
    const belly = new THREE.MeshStandardMaterial({ color: 0xd9d29a, roughness: 0.6, emissive: 0xffffff, emissiveIntensity: 0 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x1b2410, roughness: 0.5, emissive: 0xffffff, emissiveIntensity: 0 });
    const iris = new THREE.MeshStandardMaterial({ color: 0xf2c230, roughness: 0.3, emissive: 0x6a4a00, emissiveIntensity: 0.5 });
    iris.userData.glow = 0.5;
    this.mats.push(skin, belly, dark);
    const body = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 18), skin);
    body.scale.set(4.2, 3.0, 4.6);
    body.position.set(0, 2.7, -0.4);
    const under = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), belly);
    under.scale.set(3.6, 2.3, 3.8);
    under.position.set(0, 1.9, 0.5);
    const head = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), skin);
    head.scale.set(3.5, 2.0, 2.9);
    head.position.set(0, 3.9, 3.0);
    const mouth = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 8), dark);
    mouth.scale.set(3.1, 0.14, 0.7);
    mouth.position.set(0, 3.25, 5.25);
    this.throat = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), belly);
    this.throat.position.set(0, 2.3, 3.8);
    this.throat.scale.setScalar(1.5);
    this.group.add(body, under, head, mouth, this.throat);
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.95, 16, 12), iris);
      eye.position.set(sx * 1.75, 5.35, 3.4);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 10), dark);
      pupil.position.set(sx * 1.9, 5.45, 4.1);
      const hind = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), skin);
      hind.scale.set(1.7, 1.25, 2.7);
      hind.position.set(sx * 3.5, 1.15, -1.9);
      const fore = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10), skin);
      fore.scale.set(0.95, 1.7, 0.95);
      fore.position.set(sx * 3.0, 1.5, 2.7);
      this.group.add(eye, pupil, hind, fore);
    }
    const tg = new THREE.CylinderGeometry(0.3, 0.3, 1, 10).rotateX(Math.PI / 2).translate(0, 0, 0.5);
    this.tongue = new THREE.Mesh(tg, new THREE.MeshStandardMaterial({ color: 0xe2607a, roughness: 0.35 }));
    this.tongue.position.set(0, 3.25, 5.3);
    this.tongue.visible = false;
    this.group.add(this.tongue);
    this.group.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = true;
    });
    this.group.position.set(x, 0, z);
    // these two live in the world, not on the toad
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 56), new THREE.MeshBasicMaterial({ color: 0xfff0b0, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.visible = false;
    this.marker = new THREE.Mesh(new THREE.RingGeometry(3.3, 4.4, 40), new THREE.MeshBasicMaterial({ color: 0xff3a20, transparent: true, opacity: 0.75, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    this.marker.rotation.x = -Math.PI / 2;
    this.marker.visible = false;
  }

  get meshes(): THREE.Object3D[] {
    return [this.ring, this.marker];
  }
  get vulnerable(): boolean {
    return this.state === 'dizzy';
  }
  wake(): void {
    if (this.state !== 'sleep' || !this.alive) return;
    this.state = 'idle';
    this.st = 1.4;
    this.w.sfx('croak');
  }

  /**
   * Thick skin: nothing hurts it until it is dizzy after a missed hop. Then rams and stomps count
   * double and cheese shots chip away for one.
   */
  damage(_n: number, fromX: number, fromZ: number, _knock?: number, shot = false): boolean {
    if (this.state === 'sleep' || !this.alive) return false;
    if (this.state !== 'dizzy') {
      this.w.fx(fromX + (this.x - fromX) * 0.4, this.y + 2, fromZ + (this.z - fromZ) * 0.4, 5, 0.9, 0.9, 0.8);
      this.w.sfx('hit');
      this.deflected = true;
      return false;
    }
    return super.damage(shot ? 1 : 2, fromX, fromZ, 0);
  }

  tick(dt: number, t: number): void {
    this.base(dt);
    const w = this.w;
    if (!this.alive) {
      this.ring.visible = this.marker.visible = this.tongue.visible = false;
      this.group.position.y = this.y;
      return;
    }
    this.st -= dt;
    const dx = w.px - this.x;
    const dz = w.pz - this.z;
    const phase2 = this.hp <= 7;
    const pulse = 1.5 + Math.sin(t * (this.state === 'sleep' ? 1.6 : 5)) * 0.12;
    this.throat.scale.setScalar(pulse);
    switch (this.state) {
      case 'sleep':
        break;
      case 'idle':
        this.yaw += angDiff(Math.atan2(dx, dz), this.yaw) * Math.min(1, dt * 2.5);
        if (this.st <= 0) {
          if (phase2 && !this.summoned) {
            this.summoned = true;
            this.w.sfx('croak');
            this.st = 1.0;
            this.w.fx(this.x, 2, this.z, 10, 0.6, 0.9, 0.3);
            this.onSummon?.();
          } else if (this.hops <= 0) {
            this.state = 'tongueWind';
            this.st = 0.7;
            this.w.sfx('croak');
          } else {
            this.state = 'wind';
            this.st = phase2 ? 0.5 : 0.7;
            this.from.set(this.x, 0, this.z);
            this.to.set(clamp(w.px, this.ax - this.ar, this.ax + this.ar), 0, clamp(w.pz, this.az - this.ar, this.az + this.ar));
            this.marker.position.set(this.to.x, 0.12, this.to.z);
            this.marker.visible = true;
          }
        }
        break;
      case 'wind':
        this.yaw += angDiff(Math.atan2(this.to.x - this.x, this.to.z - this.z), this.yaw) * Math.min(1, dt * 8);
        this.marker.scale.setScalar(1 + Math.sin(t * 30) * 0.06);
        if (this.st <= 0) {
          this.state = 'hop';
          this.st = 0.85;
          this.w.sfx('pop');
        }
        break;
      case 'hop': {
        const u = clamp(1 - this.st / 0.85, 0, 1);
        this.x = this.from.x + (this.to.x - this.from.x) * u;
        this.z = this.from.z + (this.to.z - this.from.z) * u;
        this.y = Math.sin(u * Math.PI) * 10;
        if (this.st <= 0) {
          this.y = 0;
          this.marker.visible = false;
          this.state = 'dizzy';
          this.st = 1.6;
          this.hops--;
          this.ringR = this.r;
          this.ringHit = false;
          this.ring.visible = true;
          w.sfx('thud');
          w.fx(this.x, 0.4, this.z, 16, 0.8, 0.75, 0.5);
        }
        break;
      }
      case 'dizzy':
        if (this.st <= 0) {
          this.state = 'idle';
          this.st = 0.35;
          if (this.hops <= 0) this.hops = phase2 ? 4 : 3;
        }
        break;
      case 'tongueWind':
        this.yaw += angDiff(Math.atan2(dx, dz), this.yaw) * Math.min(1, dt * 9);
        if (this.st <= 0) {
          this.state = 'tongue';
          this.st = 0.95;
          this.tLen = 0;
          this.tHit = false;
          this.tDir.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
          this.tongue.visible = true;
          w.sfx('pop');
        }
        break;
      case 'tongue': {
        const u = 1 - this.st / 0.95;
        this.tLen = u < 0.3 ? (u / 0.3) * 18 : u < 0.6 ? 18 : 18 * (1 - (u - 0.6) / 0.4);
        this.tongue.scale.set(1, 1, Math.max(0.01, this.tLen));
        if (!this.tHit && u < 0.6 && w.py < 3) {
          // distance from the mouse to the tongue's line
          const ox = w.px - this.x;
          const oz = w.pz - this.z;
          const along = ox * this.tDir.x + oz * this.tDir.z;
          const off = Math.abs(ox * this.tDir.z - oz * this.tDir.x);
          if (along > 3 && along < this.tLen + 5 && off < w.pr + 0.6) {
            this.tHit = true;
            w.hurt(1, this.x, this.z);
          }
        }
        if (this.st <= 0) {
          this.tongue.visible = false;
          this.state = 'idle';
          this.st = 0.6;
          this.hops = phase2 ? 4 : 3;
        }
        break;
      }
    }
    // shockwave: jump it or be off the ground when it passes
    if (this.ring.visible) {
      this.ringR += dt * 13;
      this.ring.position.set(this.x, 0.14, this.z);
      this.ring.scale.setScalar(this.ringR);
      (this.ring.material as THREE.MeshBasicMaterial).opacity = clamp(1.2 - this.ringR / 20, 0, 0.9);
      if (!this.ringHit && Math.abs(Math.hypot(w.px - this.x, w.pz - this.z) - this.ringR) < 0.9 && w.py < 0.75) {
        this.ringHit = true;
        w.hurt(1, this.x, this.z);
      }
      if (this.ringR > 20) this.ring.visible = false;
    }
    this.hostile = false;
    const wob = this.state === 'dizzy' ? Math.sin(t * 9) * 0.12 : 0;
    const squash = this.state === 'wind' ? 0.82 : this.state === 'dizzy' ? 0.88 : 1;
    this.group.position.set(this.x, this.y, this.z);
    this.group.rotation.set(this.state === 'hop' ? -0.25 : 0, this.yaw, wob);
    this.group.scale.set(1 + (1 - squash) * 0.5, squash, 1 + (1 - squash) * 0.5);
  }

  /** Lets the game add minions. */
  onSummon: (() => void) | null = null;
}
