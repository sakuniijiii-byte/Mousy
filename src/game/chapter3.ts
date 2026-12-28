import * as THREE from 'three';
import type { Assets } from './assets';
import { buildGarden, GROOM, POND, type Arena, type Garden } from './garden';
import { Beetle, Toad, Wasp, type Foe, type FoeWorld } from './foes';
import { Dust, Puffs, glowTexture } from './fx';
import { WHEEL_R } from './world';
import type { Body, Hit } from './physics';
import type { Mouse } from './mouse';
import type { Input } from './input';
import type { Sfx } from './audio';
import type { Hud, Quality } from './game';

/** The slice of the Game that chapter 3 drives. */
export interface Host {
  body: Body;
  vx: number;
  vy: number;
  vz: number;
  heading: number;
  lastHeading: number;
  turnS: number;
  grounded: boolean;
  coyote: number;
  jumpBuf: number;
  airCtl: number;
  airAcc: number;
  lock: number;
  lean: number;
  hit: Hit;
  camYaw: number;
  camPitch: number;
  camDist: number;
  camTarget: THREE.Vector3;
  zoom: number;
  shake: number;
  sens: number;
  mouse: Mouse;
  input: Input;
  sfx: Sfx;
  sparks: Puffs;
  camera: THREE.PerspectiveCamera;
  quality: Quality;
  timeScale: number;
  slowT: number;
  shadowDirty: number;
  hud: Hud;
  playTime: number;
  t: number;
  state: string;
  stateT: number;
  prevY: number;
  renderer: THREE.WebGLRenderer;
  /** How the current chapter was entered — used for story callbacks. */
  entryFrom?: 'menu' | 'basement' | 'kitchen' | 'garden';
  enterChapter(n: number): void;
  setPaused(p: boolean): void;
  set(p: Partial<Hud>): void;
  say(text: string | string[]): void;
  haptic(p: number | number[]): void;
  updateCamera(dt: number, dist?: number, tx?: number, tz?: number): void;
}

export const GINTRO_LEN = 7.4;
const clamp = THREE.MathUtils.clamp;
const ease = (x: number) => {
  const t = clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
};
const angDiff = (a: number, b: number) => {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};

const WAVES: Record<string, Array<['beetle' | 'wasp', number]>> = {
  lawn: [['beetle', 3], ['beetle', 4], ['beetle', 3], ['wasp', 2]],
  hive: [['wasp', 3], ['wasp', 4]],
  pond: [['wasp', 3]],
};
const TOAD_HOME = { x: 57, z: 40 };

export class GardenGame {
  readonly garden: Garden;
  readonly dust: Dust;
  hp = 5;
  readonly maxHp = 5;
  private inv = 0;
  private foes: Foe[] = [];
  private toad!: Toad;
  private shots: Array<{ m: THREE.Mesh; v: THREE.Vector3; life: number }> = [];
  private shotCd = 0;
  private acorns = 0;
  private battle: { arena: Arena; wave: number; wait: number; away: number } | null = null;
  private cleared = new Set<string>();
  private cp = { x: -10, z: -50, yaw: Math.PI };
  private respawnT = 0;
  private respawnDone = false;
  private prevY = 0;
  private wasGrounded = true;
  private bossOn = false;
  private said = new Set<string>();
  private sprayCd = 0;
  private hurtShake = 0;
  private bannerT = 0;
  private wheelAt = new THREE.Vector3();
  private v2 = new THREE.Vector3();
  private v3 = new THREE.Vector3();
  private world: FoeWorld;

  constructor(private g: Host, assets: Assets, renderer: THREE.WebGLRenderer, coarse: boolean) {
    const garden = (this.garden = buildGarden(assets, renderer));
    const sun = garden.sun.position.clone().sub(garden.sun.target.position).normalize();
    this.dust = new Dust(coarse ? 350 : 600, garden.sun.target.position, sun.clone().negate(), new THREE.Vector3(0, 2, 0), { col: [1.0, 0.95, 0.7], start: 9999, r: 1 });
    garden.scene.add(this.dust.points);
    garden.water = new Puffs(260, glowTexture(200, 230, 255, 0.3), 0.42, 13, 0.2);
    garden.scene.add((garden.water as Puffs).points);
    const wedge = new THREE.CylinderGeometry(0.3, 0.3, 0.22, 3);
    const wedgeMat = new THREE.MeshStandardMaterial({ color: 0xffc83a, roughness: 0.45, emissive: 0x8a5200, emissiveIntensity: 0.6 });
    for (let i = 0; i < 12; i++) {
      const m = new THREE.Mesh(wedge, wedgeMat);
      m.visible = false;
      m.castShadow = true;
      garden.scene.add(m);
      this.shots.push({ m, v: new THREE.Vector3(), life: 0 });
    }
    this.world = {
      px: 0, py: 0, pz: 0, pr: 0.45, pspeed: 0, riding: true, cols: garden.cols, bounds: GROOM,
      hurt: (d, fx, fz) => this.hurt(d, fx, fz),
      fx: (x, y, z, n, r, gg, b) => {
        for (let i = 0; i < n; i++) {
          const a = Math.random() * 6.28;
          const s = 1.5 + Math.random() * 3.5;
          g.sparks.emit(x, y, z, Math.cos(a) * s, 1.5 + Math.random() * 3.5, Math.sin(a) * s, 0.5, r, gg, b);
        }
      },
      sfx: (name) => {
        const s = g.sfx;
        if (name === 'hit') s.stomp();
        else if (name === 'squish') s.squash();
        else if (name === 'buzz') s.buzzUp();
        else if (name === 'croak') s.croak();
        else if (name === 'thud') s.thud(6);
        else s.pop();
      },
    };
    this.reset();
  }

  setQuality(q: Quality): void {
    const sun = this.garden.sun;
    const n = q === 'high' ? 2048 : q === 'med' ? 1024 : 512;
    if (sun.shadow.mapSize.x !== n) {
      sun.shadow.mapSize.set(n, n);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    }
    sun.castShadow = q !== 'low';
  }

  private reset(): void {
    const G = this.garden;
    const g = this.g;
    for (const f of this.foes) {
      f.group.removeFromParent();
      if (f instanceof Toad) f.meshes.forEach((m) => m.removeFromParent());
    }
    this.foes = [];
    G.resetProps();
    this.toad = new Toad(this.world, TOAD_HOME.x, TOAD_HOME.z);
    this.toad.onSummon = () => {
      for (const sx of [-1, 1]) this.spawn('beetle', TOAD_HOME.x + sx * 10, TOAD_HOME.z - 8);
      g.say('It called for help!');
    };
    G.scene.add(this.toad.group, ...this.toad.meshes);
    this.foes.push(this.toad);
    this.hp = this.maxHp;
    this.inv = 0;
    this.acorns = 0;
    this.battle = null;
    this.cleared.clear();
    this.said.clear();
    this.bossOn = false;
    this.respawnT = 0;
    this.cp = { x: -10, z: -50, yaw: Math.PI };
    for (const s of this.shots) {
      s.life = 0;
      s.m.visible = false;
    }
  }

  begin(): void {
    const G = this.garden;
    const g = this.g;
    this.reset();
    const b = g.body;
    b.x = -10;
    b.y = 13;
    b.z = -59.2;
    b.r = 0.45;
    b.h = 1.3;
    g.vx = g.vy = g.vz = 0;
    g.heading = g.lastHeading = 0;
    g.grounded = true;
    g.lean = 0;
    g.turnS = 0;
    g.playTime = 0;
    g.state = 'gintro';
    G.wheel.visible = true;
    g.mouse.ride = 1;
    g.mouse.curl = 0;
    g.mouse.eyes = 1;
    g.mouse.dig = g.mouse.sniff = g.mouse.stretch = g.mouse.shake = g.mouse.lookYaw = 0;
    g.mouse.group.scale.setScalar(1);
    g.camYaw = Math.PI;
    g.camPitch = 0.5;
    g.camDist = 5;
    this.wheelAt.set(b.x, 0, b.z);
    g.set({
      objective: '', subtitle: '', prompt: '', tip: '', banner: '', boss: '', bossHp: 0, hp: this.hp, maxHp: this.maxHp,
      acorns: 0, crumbs: 0, crumbsTotal: G.crumbs.length, riding: true, bars: true, fade: 0, blink: 0, time: 0, card: 'garden',
    });
  }

  // ------------------------------------------------------------------ cut-scenes
  tickIntro(dt: number): void {
    const G = this.garden;
    const g = this.g;
    const b = g.body;
    const R = WHEEL_R;
    const tt = g.stateT;
    const T2 = tt - 1.2;
    if (T2 >= 0 && T2 - dt < 0) g.set({ card: '' });
    const say = (at: number, text: string) => {
      if (T2 >= at && T2 - dt < at) g.say(text);
    };
    // drop from the window sill, bounce, roll out onto the patio
    let y = 13;
    let v = 0;
    if (T2 > 0.15) {
      const fall = clamp((T2 - 0.15) / 0.75, 0, 1);
      y = 13 - fall * fall * 13;
      if (fall >= 1) {
        const bn = clamp((T2 - 0.9) / 0.6, 0, 1);
        y = Math.sin(bn * Math.PI) * 2.4;
        if (bn === 0 || bn < 1) v = 5;
      }
    }
    const z = -59.2 + ease(clamp((T2 - 0.6) / 3.4, 0, 1)) * 9.5;
    b.x = -10;
    b.y = y;
    b.z = z;
    g.heading = 0;
    G.wheelSpin.rotation.x += (v * dt) / R;
    g.mouse.speed = v;
    g.mouse.gait += v * dt * 8;
    g.mouse.grounded = true;
    this.placeMouse();
    if (T2 > 0.9 && T2 - dt < 0.9) {
      g.sfx.thud(4);
      g.sfx.land(8);
      g.shake = 0.2;
    }
    say(2.2, 'The garden! It’s HUGE!');
    say(4.6, 'The gate is right at the far end. I just have to get there…');
    // camera: watch the drop from the patio, swing round behind the mouse to reveal the garden, then settle
    const cam = g.camera;
    const look = this.v2;
    const k = ease(clamp((T2 - 1.3) / 1.8, 0, 1));
    cam.position.set(-3.5 + (b.x + 3.5) * k, 5.5 - 1.5 * k, -46.5 + (Math.max(-59.3, b.z - 5.2) + 46.5) * k);
    look.set(b.x, (b.y + 0.8) * (1 - k) + 1.0 * k, b.z + 12 * k);
    const w = ease(clamp((T2 - 5.0) / (GINTRO_LEN - 1.2 - 5.0), 0, 1));
    if (w > 0) {
      this.v3.set(b.x, 3.77, b.z - 4.39);
      cam.position.lerp(this.v3, w);
      this.v3.set(b.x, 1.52, b.z);
      look.lerp(this.v3, w);
    }
    cam.lookAt(look);
    if (tt >= GINTRO_LEN) {
      b.x = -10;
      b.y = 0;
      b.z = -49.7;
      g.vx = g.vz = 0;
      g.state = 'ride';
      this.wheelAt.set(b.x, 0, b.z);
      g.camYaw = Math.PI;
      g.camPitch = 0.5;
      g.camTarget.set(b.x, 1.4, b.z);
      g.set({
        phase: 'play', bars: false, card: '', objective: 'Win the three battles to win the golden acorns',
        tip: g.input.touch ? 'Ram at speed · stomp from above · throw cheese · tap the wheel button to hop off' : 'Ram at speed · stomp from above · click to throw cheese · E to hop on/off the wheel',
      });
      g.say('A golden acorn each. Three battles. How hard can it be?');
    }
  }

  tickEnding(dt: number): void {
    const g = this.g;
    const b = g.body;
    const tt = g.stateT;
    b.x += (this.garden.gate.x - b.x) * Math.min(1, dt * 3);
    b.z += dt * 10;
    g.heading = 0;
    this.wheelAt.set(b.x, 0, b.z);
    this.garden.wheelSpin.rotation.x += (10 * dt) / WHEEL_R;
    g.mouse.speed = 10;
    g.mouse.gait += dt * 70;
    this.placeMouse();
    g.updateCamera(dt);
    if (tt > 1.0 && tt - dt < 1.0) g.set({ fade: 1 });
    if (tt > 2.8) {
      g.state = 'end';
      g.set({ phase: 'end', time: g.playTime, bars: false, banner: '', boss: '' });
    }
  }

  // ------------------------------------------------------------------ playing
  /** Called by the Game after its own movement code, once per frame. */
  tick(dt: number): void {
    const g = this.g;
    const G = this.garden;
    const b = g.body;
    const riding = g.state === 'ride';
    const speed = Math.hypot(g.vx, g.vz);
    this.inv = Math.max(0, this.inv - dt);
    this.shotCd -= dt;
    this.sprayCd -= dt;
    this.hurtShake = Math.max(0, this.hurtShake - dt * 2.5);
    g.mouse.shake = this.hurtShake;
    if (this.bannerT > 0) {
      this.bannerT -= dt;
      if (this.bannerT <= 0) g.set({ banner: '' });
    }

    if (this.respawnT > 0) {
      this.tickRespawn(dt);
      return;
    }

    G.player.x = b.x;
    G.player.y = b.y;
    G.player.z = b.z;

    // hop on / off the wheel
    if (g.input.consume('act') && g.grounded) {
      if (riding) {
        g.state = 'foot';
        b.r = 0.3;
        b.h = 0.4;
        b.y += 2 * WHEEL_R - 0.05;
        g.vy = 6;
        g.grounded = false;
        g.mouse.ride = 0;
        this.wheelAt.set(b.x, 0, b.z);
        g.sfx.squeak(1.1);
      } else if (Math.hypot(b.x - this.wheelAt.x, b.z - this.wheelAt.z) < 3.2 && b.y < 1) {
        g.state = 'ride';
        b.r = 0.45;
        b.h = 1.3;
        b.x = this.wheelAt.x;
        b.z = this.wheelAt.z;
        b.y = this.wheelAt.y;
        g.vx = g.vz = 0;
        g.mouse.ride = 1;
        g.sfx.squeak(1.3);
      }
      g.set({ riding: g.state === 'ride', prompt: '' });
    }
    const prompt = !riding && Math.hypot(b.x - this.wheelAt.x, b.z - this.wheelAt.z) < 3.2 && b.y < 1 ? 'Hop on the wheel' : '';
    if (prompt !== g.hud.prompt) g.set({ prompt });

    // ---- collectibles
    for (let i = 0; i < G.crumbs.length; i++) {
      const c = G.crumbs[i];
      if (c.got || Math.abs(c.y - (b.y + 0.3)) > 1.1 || Math.hypot(c.x - b.x, c.z - b.z) > 0.85) continue;
      G.collect(i);
      g.sfx.crumb(g.hud.crumbs + 1);
      g.haptic(10);
      g.set({ crumbs: g.hud.crumbs + 1 });
      for (let k = 0; k < 8; k++) {
        const a = Math.random() * 6.28;
        g.sparks.emit(c.x, c.y, c.z, Math.cos(a) * 1.5, 1.2 + Math.random() * 1.5, Math.sin(a) * 1.5, 0.5, 1, 0.78, 0.3);
      }
    }
    for (const a of G.apples) {
      if (a.got || Math.hypot(a.x - b.x, a.z - b.z) > 1.5 || b.y > 1.6) continue;
      if (this.hp >= this.maxHp) continue;
      a.got = true;
      a.mesh.visible = false;
      this.hp = Math.min(this.maxHp, this.hp + 2);
      g.sfx.found();
      g.haptic(20);
      g.set({ hp: this.hp });
      this.once('apple', 'An apple! Sweet and crunchy.');
    }
    for (let i = 0; i < G.acorns.length; i++) {
      const a = G.acorns[i];
      if (!a.visible || Math.hypot(a.position.x - b.x, a.position.z - b.z) > 1.8 || Math.abs(a.position.y - b.y) > 4) continue;
      a.visible = false;
      this.acorns++;
      g.sfx.found();
      g.haptic([20, 40, 20, 40, 60]);
      g.set({ acorns: this.acorns, objective: this.acorns >= 3 ? 'Bring the acorns to the garden gate' : 'Win the three battles to win the golden acorns' });
      this.world.fx(a.position.x, a.position.y, a.position.z, 20, 1, 0.85, 0.35);
      g.say(this.acorns >= 3 ? 'That’s all three! Now for the gate.' : 'A golden acorn! Only ' + (3 - this.acorns) + ' to go.');
    }

    // ---- mushrooms: bounce pads
    if (g.grounded && !this.wasGrounded) {
      for (const s of G.shrooms) {
        if (Math.abs(b.y - s.top) < 0.12 && Math.hypot(b.x - s.x, b.z - s.z) < s.r * 0.95) {
          g.vy = 22;
          g.grounded = false;
          g.coyote = 0;
          g.airCtl = 0.5;
          g.airAcc = 0;
          s.squash = 1;
          g.sfx.boing();
          g.haptic(15);
          this.once('shroom', 'Boing! Mushrooms make excellent trampolines.');
        }
      }
    }
    this.wasGrounded = g.grounded;

    // ---- the pond: lily pads are the only dry way across
    const pe = ((b.x - POND.x) / POND.rx) ** 2 + ((b.z - POND.z) / POND.rz) ** 2;
    if (pe < 1.25 && pe > 0.75 && b.y < 1) this.once('pond', 'Water… I’d better stick to the lily pads.');
    if (pe < 0.93 && b.y < 0.1) {
      g.sfx.splash();
      this.world.fx(b.x, 0.2, b.z, 14, 0.6, 0.8, 1);
      this.once('splash', 'SPLASH! …I can’t swim with a wheel.');
      this.teleportToShore();
      return;
    }

    // ---- the sprinkler shoves you along
    const sp = G.sprinkler;
    if (this.sprayCd <= 0 && b.y < 2.5) {
      const dx = b.x - sp.x;
      const dz = b.z - sp.z;
      const d = Math.hypot(dx, dz);
      if (d > 2 && d < 15) {
        const pa = Math.atan2(dz, dx);
        for (const side of [0, Math.PI]) {
          if (Math.abs(angDiff(sp.a + side, pa)) > 0.1) continue;
          const nx = dx / d;
          const nz = dz / d;
          g.vx += -nz * 10 + nx * 3;
          g.vz += nx * 10 + nz * 3;
          g.vy = 5.5;
          g.grounded = false;
          g.coyote = 0;
          this.sprayCd = 0.6;
          g.sfx.splash();
          this.world.fx(b.x, 0.6, b.z, 10, 0.7, 0.85, 1);
          this.once('spray', 'Whoa! The sprinkler is trying to give me a bath!');
        }
      }
    }

    this.tickCombat(dt, riding, speed);
    this.tickBattles(dt);
    this.tickBoss(dt);

    // ---- the way out
    const gate = G.gate;
    if (gate.open > 0.5 && b.z > GROOM.z1 - 2.2 && Math.abs(b.x - gate.x) < 6) {
      if (g.state !== 'ride') {
        g.state = 'ride';
        b.r = 0.45;
        b.h = 1.3;
        b.y = 0;
        g.mouse.ride = 1;
      }
      g.state = 'gend';
      g.stateT = 0;
      g.sfx.win();
      g.set({ bars: true, tip: '', prompt: '', subtitle: '' });
      g.say('Freedom! Hold on, wheel!');
      return;
    }
    this.prevY = b.y;
    this.placeMouse();
  }

  private once(key: string, text: string): void {
    if (this.said.has(key)) return;
    this.said.add(key);
    this.g.say(text);
  }

  private spawn(type: 'beetle' | 'wasp', x: number, z: number, homeX?: number, homeZ?: number): void {
    const f = type === 'beetle' ? new Beetle(this.world, x, z, homeX ?? x, homeZ ?? z) : new Wasp(this.world, x, z);
    this.garden.scene.add(f.group);
    this.foes.push(f);
    this.world.fx(x, type === 'wasp' ? 3.6 : 0.5, z, 8, 0.9, 0.9, 0.5);
  }

  private tickCombat(dt: number, riding: boolean, speed: number): void {
    const g = this.g;
    const b = g.body;
    const w = this.world;
    w.px = b.x;
    w.py = b.y;
    w.pz = b.z;
    w.pr = b.r;
    w.pspeed = speed;
    w.riding = riding;

    // ---- cheese shots (they nudge towards the nearest foe in front of the mouse)
    if (g.input.consume('attack') && this.shotCd <= 0) {
      this.shotCd = 0.28;
      const s = this.shots.find((q) => q.life <= 0);
      if (s) {
        const m = g.mouse.group.position;
        let ax = Math.sin(g.heading);
        let az = Math.cos(g.heading);
        if (speed < 1.5) {
          ax = -Math.sin(g.camYaw);
          az = -Math.cos(g.camYaw);
        }
        let best = 20;
        let tx = m.x + ax * 10;
        let ty = m.y + 0.5;
        let tz = m.z + az * 10;
        for (const f of this.foes) {
          if (!f.alive || f instanceof Toad && f.state === 'sleep') continue;
          const dx = f.x - m.x;
          const dz = f.z - m.z;
          const d = Math.hypot(dx, dz);
          if (d > 20 || d < 0.01) continue;
          const dot = (dx * ax + dz * az) / d;
          if (dot < 0.55) continue;
          const score = d * (1.5 - dot);
          if (score < best) {
            best = score;
            tx = f.x;
            ty = f.y + f.h * 0.55;
            tz = f.z;
          }
        }
        s.m.position.set(m.x + ax * 0.5, m.y + 0.55, m.z + az * 0.5);
        const d = Math.hypot(tx - s.m.position.x, ty - s.m.position.y, tz - s.m.position.z) || 1;
        const v = 28;
        const tFly = d / v;
        s.v.set(((tx - s.m.position.x) / d) * v, ((ty - s.m.position.y) / d) * v + 0.5 * 6 * tFly, ((tz - s.m.position.z) / d) * v);
        s.life = 1.1;
        s.m.visible = true;
        g.sfx.shoot();
      }
    }
    for (const s of this.shots) {
      if (s.life <= 0) continue;
      s.life -= dt;
      s.v.y -= 6 * dt;
      s.m.position.addScaledVector(s.v, dt);
      s.m.rotation.x += dt * 14;
      s.m.rotation.z += dt * 9;
      let dead = s.life <= 0 || s.m.position.y < 0.05;
      for (const f of this.foes) {
        if (!f.alive) continue;
        const p = s.m.position;
        if (Math.hypot(p.x - f.x, p.z - f.z) < f.r + 0.35 && p.y > f.y - 0.2 && p.y < f.top + 0.4) {
          f.damage(1, p.x - s.v.x, p.z - s.v.z, 5, true);
          g.haptic(10);
          dead = true;
          break;
        }
      }
      if (dead) {
        s.life = 0;
        s.m.visible = false;
      }
    }

    // ---- foes
    const t = g.t;
    for (const f of this.foes) f.tick(dt, t);
    for (let i = this.foes.length - 1; i >= 0; i--) if (this.foes[i].gone) this.foes.splice(i, 1);
    if (this.inv > 0) return;

    for (const f of this.foes) {
      if (!f.alive) continue;
      const dx = f.x - b.x;
      const dz = f.z - b.z;
      const d = Math.hypot(dx, dz) || 0.001;
      const reach = f.r + b.r;
      // stomp: coming down on its back
      if (g.vy < -1 && d < reach * 0.95 && this.prevY >= f.top - 0.55 && b.y <= f.top + 0.08 && b.y > f.y - 0.3) {
        const killed = f.damage(2, b.x, b.z, 9);
        g.vy = 12.5;
        g.grounded = false;
        g.coyote = 0;
        g.slowT = 0.05;
        g.sfx.stomp();
        g.haptic(25);
        this.world.fx(f.x, f.top, f.z, 8, 1, 0.9, 0.5);
        if (killed) this.once('stomp', 'Gotcha! Stomped from above.');
        continue;
      }
      if (d >= reach || b.y > f.top || b.y + b.h < f.y) continue;
      const toad = f instanceof Toad;
      // a toad in mid-leap can't be touched, but don't stand where it is about to land
      if (toad && f.state === 'hop' && f.y > 1.5) continue;
      if (toad && f.state === 'sleep') continue;
      const nx = dx / d;
      const nz = dz / d;
      if (riding && speed > 6.5) {
        // ram: the faster the wheel, the harder the hit
        const killed = f.damage(speed > 10.5 ? 2 : 1, b.x, b.z, toad ? 0 : 9);
        g.vx *= toad ? -0.55 : 0.5;
        g.vz *= toad ? -0.55 : 0.5;
        g.shake = 0.25;
        g.sfx.thud(5);
        g.haptic(30);
        this.world.fx(f.x - nx * f.r, f.y + f.h * 0.5, f.z - nz * f.r, 10, 1, 0.85, 0.4);
        if (killed) this.once('ram', 'BAM! That’s how a cheese wheel says hello.');
        else if (f instanceof Toad && f.deflected) this.once('tough', 'Too tough! I have to wait until it’s dizzy after a missed hop.');
      } else if (f.hostile || (toad && !f.vulnerable)) {
        this.hurt(1, f.x, f.z);
      } else {
        // soft shove so nobody overlaps
        b.x = f.x - nx * reach;
        b.z = f.z - nz * reach;
      }
    }
  }

  private hurt(dmg: number, fx: number, fz: number): void {
    const g = this.g;
    if (this.inv > 0 || this.respawnT > 0 || g.state === 'gintro' || g.state === 'gend' || g.state === 'end') return;
    this.hp -= dmg;
    this.inv = 1.3;
    this.hurtShake = 1;
    const b = g.body;
    const dx = b.x - fx;
    const dz = b.z - fz;
    const d = Math.hypot(dx, dz) || 1;
    g.vx = (dx / d) * 9;
    g.vz = (dz / d) * 9;
    g.vy = 7;
    g.grounded = false;
    g.coyote = 0;
    g.sfx.ouch();
    g.haptic(70);
    g.set({ hp: Math.max(0, this.hp) });
    this.world.fx(b.x, b.y + 0.6, b.z, 8, 1, 0.4, 0.3);
    if (this.hp <= 0) {
      this.respawnT = 0.9;
      this.respawnDone = false;
      this.battle = null;
      g.say('Oof… I need a breather.');
      g.set({ blink: 1 });
    }
  }

  private tickRespawn(dt: number): void {
    const g = this.g;
    const b = g.body;
    this.respawnT -= dt;
    g.vx = g.vy = g.vz = 0;
    if (!this.respawnDone && this.respawnT < 0.45) {
      this.respawnDone = true;
      this.hp = this.maxHp;
      b.x = this.cp.x;
      b.y = 0;
      b.z = this.cp.z;
      b.r = 0.45;
      b.h = 1.3;
      g.state = 'ride';
      g.mouse.ride = 1;
      g.grounded = true;
      this.wheelAt.set(b.x, 0, b.z);
      g.camYaw = this.cp.yaw;
      g.camPitch = 0.5;
      g.heading = g.lastHeading = this.cp.yaw + Math.PI;
      g.camTarget.set(b.x, 1.4, b.z);
      g.set({ hp: this.hp, blink: 0, riding: true, prompt: '' });
      // the battle starts over, but acorns already won are kept
      if (this.bossOn && this.toad.alive) {
        for (const f of this.foes) if (f !== this.toad) f.hp = 0, f.alive = false, f.gone = true, f.group.visible = false;
        this.foes = [this.toad];
        this.toad.hp = Math.max(this.toad.hp, 7);
        this.toad.state = 'idle';
      }
    }
    if (this.respawnT <= 0) this.hurtShake = 0;
    this.placeMouse();
    g.updateCamera(dt);
  }

  private teleportToShore(): void {
    const g = this.g;
    const b = g.body;
    const a = Math.atan2((b.z - POND.z) / POND.rz, (b.x - POND.x) / POND.rx);
    b.x = POND.x + Math.cos(a) * (POND.rx + 2.5);
    b.z = POND.z + Math.sin(a) * (POND.rz + 2.5);
    b.y = 0.5;
    g.vx = g.vz = 0;
    g.grounded = false;
    if (g.state === 'ride') this.wheelAt.set(b.x, 0, b.z);
    g.set({ blink: 1 });
    this.inv = 0.6;
    this.splashT = 0.22;
  }
  private splashT = 0;

  private tickBattles(dt: number): void {
    const g = this.g;
    const b = g.body;
    const G = this.garden;
    const bt = this.battle;
    if (!bt) {
      if (this.bossOn) return;
      for (let i = 0; i < G.arenas.length; i++) {
        const a = G.arenas[i];
        if (this.cleared.has(a.id)) continue;
        const d = Math.hypot(b.x - a.x, b.z - a.z);
        const inside = a.id === 'pond' ? d < 5.2 && b.y > 0.5 : d < a.r * 0.72 && b.y < 1;
        if (!inside) continue;
        this.battle = { arena: a, wave: 0, wait: 0.9, away: 0 };
        a.ring.visible = true;
        this.banner('BATTLE!', 2.2);
        g.say(a.id === 'lawn' ? ['Beetles! And they look hungry.', 'Hit them fast, or stomp them from above!'] : a.id === 'hive' ? 'Wasps! They dive — stomp them or shoot them down.' : 'Ambush on the island!');
        this.spawnWave();
        break;
      }
      return;
    }
    // wander off for a while and the fight is abandoned; it can be started again
    if (Math.hypot(b.x - bt.arena.x, b.z - bt.arena.z) > bt.arena.r * 1.5) {
      bt.away += dt;
      if (bt.away > 5) {
        for (const f of this.foes) {
          if (f instanceof Toad) continue;
          f.alive = false;
          f.gone = true;
          f.group.visible = false;
        }
        this.foes = this.foes.filter((f) => f instanceof Toad);
        bt.arena.ring.visible = false;
        this.battle = null;
        g.say('The battle is over… for now.');
      }
      return;
    }
    bt.away = 0;
    const alive = this.foes.filter((f) => f.alive && !(f instanceof Toad)).length;
    if (alive > 0) return;
    bt.wait -= dt;
    if (bt.wait > 0) return;
    const waves = WAVES[bt.arena.id];
    if (bt.wave + 1 < waves.length) {
      bt.wave++;
      bt.wait = 1.0;
      this.banner('WAVE ' + (bt.wave + 1) + ' / ' + waves.length, 1.8);
      this.spawnWave();
      return;
    }
    // victory
    const a = bt.arena;
    this.battle = null;
    this.cleared.add(a.id);
    a.ring.visible = false;
    this.banner('VICTORY!', 2.6);
    g.sfx.checkpoint();
    g.haptic([20, 30, 20, 30, 60]);
    const ac = G.acorns[G.arenas.indexOf(a)];
    ac.visible = true;
    this.cp = { x: a.x, z: a.z + (a.id === 'pond' ? 0 : 3), yaw: Math.PI };
    this.hp = Math.min(this.maxHp, this.hp + 1);
    g.set({ hp: this.hp });
    g.say('The golden acorn is mine!');
  }

  private spawnWave(): void {
    const bt = this.battle;
    if (!bt) return;
    const a = bt.arena;
    const [, n] = WAVES[a.id][bt.wave];
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2 + bt.wave * 0.7;
      const r = a.id === 'pond' ? 5 : a.r * 0.62;
      this.spawn(WAVES[a.id][bt.wave][0], a.x + Math.cos(ang) * r, a.z + Math.sin(ang) * r, a.x, a.z);
    }
    this.g.sfx.buzzUp();
  }

  private banner(text: string, dur: number): void {
    this.bannerT = dur;
    this.g.set({ banner: text });
  }

  private tickBoss(dt: number): void {
    const g = this.g;
    const b = g.body;
    const G = this.garden;
    const toad = this.toad;
    const d = Math.hypot(b.x - toad.x, b.z - toad.z);
    if (!this.bossOn) {
      if (d < 27 && this.acorns >= 3 && toad.alive) {
        this.bossOn = true;
        toad.wake();
        this.banner('BOSS', 2.4);
        g.set({ boss: 'The Toad', bossHp: 1, objective: 'Defeat the toad' });
        g.say(['CROOOAK!', 'It wants my acorns. It’s not getting them!']);
        g.sfx.croak();
      } else if (d < 20 && this.acorns < 3 && b.y < 1) {
        this.once('toad', 'A giant toad, asleep in front of the gate… I’ll leave it be until I have all three acorns.');
      }
      return;
    }
    if (toad.alive) {
      if (toad.deflected) {
        toad.deflected = false;
        this.once('tough', 'Too tough! I have to wait until it’s dizzy after a missed hop.');
      }
      g.set({ bossHp: clamp(toad.hp / 20, 0, 1) });
      if (this.splashT > 0) this.splashT -= dt;
      return;
    }
    if (G.gate.col.on) {
      G.gate.col.on = false;
      G.gate.open = 0.01;
      g.slowT = 0.5;
      g.shake = 0.4;
      g.sfx.win();
      g.haptic([40, 30, 40, 30, 120]);
      g.set({ boss: '', bossHp: 0, objective: 'Ride out through the gate!' });
      this.cp = { x: 57, z: 26, yaw: Math.PI };
      g.say(['The toad is defeated!', 'The gate is open — roll for it!']);
    }
  }

  sniff(): void {
    const g = this.g;
    const G = this.garden;
    g.sfx.sniff();
    if (this.bossOn) g.say(this.toad.alive ? 'The toad… and the gate behind it.' : 'The gate! Straight ahead.');
    else if (this.battle) g.say('Bugs. Lots of bugs.');
    else {
      const next = G.arenas.find((a) => !this.cleared.has(a.id));
      g.say(next ? 'I smell a battle at ' + next.name + '.' : 'The gate… and something big in front of it.');
    }
  }

  scentTarget(): { x: number; y: number; z: number } {
    const G = this.garden;
    if (this.bossOn) return { x: this.toad.x, y: 1, z: this.toad.z };
    const next = G.arenas.find((a) => !this.cleared.has(a.id));
    if (next) return { x: next.x, y: 1, z: next.z };
    return { x: G.gate.x, y: 1, z: G.gate.z - 4 };
  }

  placeMouse(): void {
    const g = this.g;
    const b = g.body;
    const G = this.garden;
    const m = g.mouse.group;
    m.rotation.y = g.heading;
    if (g.state === 'ride' || g.state === 'gintro' || g.state === 'gend' || g.state === 'end') {
      const R = WHEEL_R;
      if (g.state !== 'gintro') this.wheelAt.set(b.x, b.y, b.z);
      const sl = Math.sin(g.lean);
      const cl = Math.cos(g.lean);
      const ch = Math.cos(g.heading);
      const sh = Math.sin(g.heading);
      const ground = g.state === 'gintro' ? b.y : this.wheelAt.y;
      G.wheel.position.set(b.x, ground + R, b.z);
      G.wheel.rotation.set(0, g.heading, g.lean);
      m.position.set(b.x - sl * ch * R, ground + R + cl * R - 0.03, b.z + sl * sh * R);
      g.mouse.roll = g.lean;
      G.wheel.visible = true;
    } else {
      m.position.set(b.x, b.y, b.z);
      g.mouse.roll = 0;
      G.wheel.position.set(this.wheelAt.x, this.wheelAt.y + WHEEL_R, this.wheelAt.z);
      G.wheel.rotation.set(0, G.wheel.rotation.y, 0);
    }
  }

  tickCommon(dt: number): void {
    const g = this.g;
    const b = g.body;
    const G = this.garden;
    if (this.splashT > 0) {
      this.splashT -= dt;
      if (this.splashT <= 0) g.set({ blink: 0 });
    }
    G.update(dt, g.t);
    if (g.state === 'ride' && g.grounded) G.wheelSpin.rotation.x += (Math.hypot(g.vx, g.vz) * dt) / WHEEL_R;
    G.setSunTarget(b.x, b.y, b.z);
    G.playerLight.position.set(b.x, b.y + 2, b.z);
    this.dust.setBulb(g.camera.position);
    this.dust.update(g.t, g.camera.position, 0.5, g.renderer.getPixelRatio());
  }
}
