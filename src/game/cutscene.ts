import * as THREE from 'three';
import type { Host } from './chapter3';
import type { House } from './house';

/**
 * One cinematic per ending. Each is staged at a fixed spot in the house, so the
 * camera can be authored frame by frame instead of chasing the player, and each
 * ends with a fade to black before the ending card appears.
 */

type Vec3 = [number, number, number];

interface CamKey {
  t: number;
  p: Vec3;
  l: Vec3;
}

interface Spec {
  dur: number;
  /** where the hero is planted for the scene */
  stage: Vec3;
  heading: number;
  keys: CamKey[];
  cues: Array<{ t: number; text: string }>;
  /** a short walk the hero takes mid-scene */
  walk?: { t0: number; t1: number; to: Vec3 };
}

const smooth = (x: number) => {
  const t = THREE.MathUtils.clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
};
const lerp = THREE.MathUtils.lerp;

const SPECS: Record<string, Spec> = {
  // ---------------------------------------------------------------- king of the house
  king: {
    dur: 11,
    stage: [55, 6.72, -110],
    heading: 0,
    keys: [
      { t: 0, p: [55, 8.6, -102.2], l: [55, 4.6, -110] },
      { t: 3.2, p: [54.2, 7.7, -106.4], l: [55, 6.68, -110] },
      { t: 6.4, p: [55.3, 7.1, -107.3], l: [55, 6.86, -110] },
      { t: 11, p: [55, 8.9, -105.6], l: [55, 6.5, -110] },
    ],
    cues: [
      { t: 1.0, text: 'The attic holds its breath.' },
      { t: 4.3, text: 'The old acorn crown turns in the beam of light.' },
      { t: 6.8, text: 'It settles on a head far smaller than the one it was made for.' },
      { t: 9.1, text: 'Every mouse in the skirting boards knows your name now.' },
    ],
  },
  // ---------------------------------------------------------------- the colony, warm again
  colony: {
    dur: 10.5,
    stage: [-24, 1.22, 12.0],
    heading: 0,
    keys: [
      { t: 0, p: [-19.0, 3.1, 5.8], l: [-24, 1.8, 13.4] },
      { t: 3.4, p: [-21.6, 2.4, 9.0], l: [-24.4, 1.7, 13.4] },
      { t: 6.8, p: [-23.3, 2.0, 10.5], l: [-24.7, 1.6, 13.4] },
      { t: 10.5, p: [-22.3, 3.4, 9.8], l: [-24, 1.6, 13.6] },
    ],
    cues: [
      { t: 0.9, text: 'Behind the boiler, every lantern is lit.' },
      { t: 3.1, text: 'Pip sets the cheese down where everyone can reach it.' },
      { t: 5.9, text: 'Bramble squeaks your name. Then Tansy does. Then all of them.' },
      { t: 8.3, text: 'There is a place by the fire, and it has been waiting for you.' },
    ],
  },
  // ---------------------------------------------------------------- kept
  pet: {
    dur: 11,
    stage: [0.6, 0, -58.6],
    heading: Math.PI / 2,
    walk: { t0: 1.9, t1: 4.1, to: [2.2, 0, -58.4] },
    keys: [
      { t: 0, p: [-7.2, 2.3, -51.4], l: [1.6, 3.4, -58.4] },
      { t: 3.8, p: [-2.4, 1.35, -54.6], l: [2.4, 2.1, -58.4] },
      { t: 6.8, p: [0.7, 1.2, -56.6], l: [2.55, 1.55, -58.35] },
      { t: 11, p: [0.5, 1.95, -56.2], l: [2.55, 1.9, -58.35] },
    ],
    cues: [
      { t: 0.8, text: 'She sits down on the rug, slowly, the way you would for a shy animal.' },
      { t: 3.7, text: 'Her hand opens against the floor. There is a crumb of cheese in it.' },
      { t: 6.3, text: 'The floor tilts away underneath you.' },
      { t: 8.7, text: 'She is warm. She is careful. She is enormous.' },
    ],
  },
  // ---------------------------------------------------------------- the cat
  cat: {
    dur: 9.5,
    stage: [-8, 0, -89.4],
    heading: Math.PI,
    keys: [
      { t: 0, p: [-8.6, 0.6, -84.9], l: [-8, 0.85, -95.2] },
      { t: 2.2, p: [-8.2, 0.52, -86.9], l: [-8, 1.1, -95.1] },
      { t: 4.6, p: [-8.0, 0.44, -88.5], l: [-8, 1.95, -94.3] },
      { t: 6.9, p: [-8.0, 1.15, -91.3], l: [-8, 2.25, -95.2] },
      { t: 9.5, p: [-8.0, 1.85, -92.4], l: [-8, 2.45, -95.6] },
    ],
    cues: [
      { t: 0.7, text: 'The cushion is warm. Something is breathing on it.' },
      { t: 2.9, text: 'Two green lamps open in the dark.' },
      { t: 5.5, text: 'The floor leaves. So does the room.' },
      { t: 7.5, text: 'She was only ever waiting for you to get slow.' },
    ],
  },
  // ---------------------------------------------------------------- seen
  human: {
    dur: 9.5,
    stage: [0, 0, -66],
    heading: 0,
    keys: [
      { t: 0, p: [0, 0.45, -70.6], l: [0, 3.4, -60.6] },
      { t: 2.6, p: [0.4, 0.55, -68.9], l: [0, 5.0, -60.7] },
      { t: 5.2, p: [0, 0.9, -67.6], l: [0, 6.6, -60.8] },
      { t: 7.6, p: [0, 1.7, -67.0], l: [0, 8.0, -60.4] },
      { t: 9.5, p: [0, 2.4, -66.7], l: [0, 8.6, -60.4] },
    ],
    cues: [
      { t: 0.7, text: 'The living-room lamp snaps on.' },
      { t: 2.8, text: 'She is not afraid of you. That is the worst part.' },
      { t: 5.3, text: 'A shadow the size of a door reaches down.' },
      { t: 7.7, text: 'She cups her hands. She is being gentle. She is taking you anyway.' },
    ],
  },
};

export class HouseCinematic {
  private readonly spec: Spec;
  private t = 0;
  private fired = new Set<string>();
  private veilOn = false;
  private veilOff = false;
  private walked = false;
  private startY = 0;

  constructor(readonly id: string, private readonly g: Host, private readonly h: House) {
    this.spec = SPECS[id] ?? SPECS.pet;
    const b = this.g.body;
    const [x, y, z] = this.spec.stage;
    this.startY = y;
    b.x = x;
    b.y = y;
    b.z = z;
    const g0 = this.g;
    g0.vx = 0;
    g0.vy = 0;
    g0.vz = 0;
    g0.grounded = true;
    g0.lean = 0;
    g0.heading = this.spec.heading;
    g0.mouse.ride = 0;
    g0.mouse.speed = 0;
    g0.mouse.curl = 0;
    g0.mouse.eyes = 1;
    g0.mouse.roll = 0;
    g0.mouse.lookPitch = 0;
    g0.mouse.group.visible = true;
    g0.mouse.group.position.set(x, y, z);
    g0.mouse.group.rotation.y = this.spec.heading;
    this.h.wheel.visible = false;
    g0.camTarget.set(x, y + 1.2, z);
    g0.set({ cine: '', veil: 1, boss: '', bossHp: 0, prompt: '', promptKind: '' });
  }

  /** Cut straight to the end card. */
  finish(): void {
    this.t = this.spec.dur;
  }

  /** True once the scene has played out. */
  update(dt: number): boolean {
    const g = this.g;
    this.t += dt;
    const T = this.t;

    // a stray jump press as the scene starts must not skip it
    if (this.t > 1.2 && (g.input.consume('act') || g.input.consume('jump'))) this.t = Math.max(this.t, this.spec.dur);

    this.camera(T);
    for (const c of this.spec.cues) {
      if (T >= c.t && !this.fired.has('cue' + c.t)) {
        this.fired.add('cue' + c.t);
        g.set({ cine: c.text });
      }
    }

    const spec = this.spec;
    const stage = spec.stage;
    const walk = spec.walk;
    if (walk && T > walk.t0 && T < walk.t1) {
      const u = smooth((T - walk.t0) / (walk.t1 - walk.t0));
      const x = lerp(stage[0], walk.to[0], u);
      const z = lerp(stage[2], walk.to[2], u);
      g.mouse.group.position.set(x, stage[1], z);
      g.body.x = x;
      g.body.z = z;
      g.mouse.speed = 3.2;
      g.mouse.gait += dt * 16;
      g.mouse.group.rotation.y = spec.heading;
      if (T > walk.t1 - 0.05) this.walked = true;
    } else if (T >= (walk?.t1 ?? 0)) {
      g.mouse.speed = 0;
      if (!this.walked) this.walked = true;
    }

    if (this.id === 'pet') this.petBeats(T);
    else if (this.id === 'king') this.kingBeats(T);
    else if (this.id === 'colony') this.colonyBeats(T);
    else if (this.id === 'cat') this.catBeats(T);
    else this.humanBeats(T);

    if (T < 0.4 && !this.veilOn) {
      this.veilOn = true;
      g.set({ veil: 1 });
    } else if (T > 0.4 && T < 0.95 && !this.veilOff) {
      this.veilOff = true;
      g.set({ veil: 0 });
    }
    if (T > spec.dur - 0.85) g.set({ veil: 1 });
    return T >= spec.dur;
  }

  private camera(T: number): void {
    const keys = this.spec.keys;
    let i = 0;
    while (i < keys.length - 2 && T > keys[i + 1].t) i++;
    const a = keys[i];
    const b = keys[Math.min(i + 1, keys.length - 1)];
    const u = smooth((T - a.t) / Math.max(0.0001, b.t - a.t));
    const cam = this.g.camera;
    cam.position.set(lerp(a.p[0], b.p[0], u), lerp(a.p[1], b.p[1], u), lerp(a.p[2], b.p[2], u));
    cam.lookAt(lerp(a.l[0], b.l[0], u), lerp(a.l[1], b.l[1], u), lerp(a.l[2], b.l[2], u));
  }

  private once(key: string, at: number, fn: () => void): void {
    if (this.t < at || this.fired.has(key)) return;
    this.fired.add(key);
    fn();
  }

  // ---------------------------------------------------------------- pet
  private petBeats(T: number): void {
    const g = this.g;
    const h = this.h;
    const [x, , z] = this.spec.stage;
    const hx = x + 2.6;
    const hz = z + 0.2;
    this.once('stance', 0.15, () => {
      h.human.startSit(hx, hz, Math.atan2(x - hx, z - hz));
      h.human.setLook(g.mouse.group.position.x, 0.35, g.mouse.group.position.z, 1);
      g.sfx.rummage();
    });
    this.once('look', 1.2, () => h.human.setLook(x, 0.4, z, 1));
    // she follows the mouse with her eyes the whole way in
    if (T > 1.2 && T < 4.6) h.human.setLook(g.mouse.group.position.x, 0.4, g.mouse.group.position.z, 1);
    this.once('crumb', 4.35, () => {
      g.sfx.crumb(2);
      g.haptic(8);
    });
    // the floor leaves: she lifts the mouse in her cupped hand
    if (T > 4.35) {
      const tip = h.human.handTip;
      const u = smooth((T - 4.35) / 1.7);
      const hop = Math.sin(Math.min(1, u * 1.5) * Math.PI) * 1.35;
      const y = lerp(this.startY, tip.y - 0.06, u) + hop;
      g.mouse.grounded = u > 0.98;
      g.mouse.vy = u > 0.98 ? 0 : 2.4;
      const walkTo = this.spec.walk?.to ?? [x, 0, z];
      const px = lerp(walkTo[0], tip.x - 0.04, smooth(u * 1.8));
      const pz = lerp(walkTo[2], tip.z + 0.04, smooth(u * 1.8));
      g.mouse.group.position.set(px, y, pz);
      g.mouse.speed = 0;
      g.body.x = px;
      g.body.y = y;
      g.body.z = pz;
      g.mouse.curl = 0.18 + 0.42 * u;
      g.mouse.eyes = 1 - 0.55 * u;
      g.mouse.lookYaw = 0;
      g.mouse.lookPitch = -0.1;
      h.human.setLook(px, y, pz, 1);
    }
    this.once('warm', 6.8, () => {
      g.sfx.squeak(0.8);
      g.haptic(6);
    });
    this.once('up', 9.2, () => {
      h.human.setLook(g.mouse.group.position.x, g.mouse.group.position.y + 0.2, g.mouse.group.position.z, 1);
    });
  }

  // ---------------------------------------------------------------- king
  private kingBeats(T: number): void {
    const g = this.g;
    const h = this.h;
    this.once('look', 0.4, () => {
      g.mouse.lookPitch = -0.35;
      g.mouse.lookYaw = 0;
      g.sfx.rummage();
    });
    this.once('unlock', 2.6, () => g.sfx.clank());
    if (T > 2.6) {
      const u = smooth((T - 2.6) / 2.6);
      h.crown.position.set(55, lerp(7.1, 6.95, u), -110);
      h.crown.scale.setScalar(lerp(1, 0.22, u));
      g.mouse.lookPitch = -0.35 + u * 0.2;
    }
    this.once('landed', 5.35, () => {
      g.sfx.win();
      g.haptic([18, 50, 26]);
      g.shake = 0.45;
      g.mouse.lookPitch = -0.05;
    });
    this.once('cheer', 7.4, () => {
      h.cheer = 1;
      g.sfx.squeak(1.3);
    });
    if (T > 7.4) h.cheer = Math.min(1, 0.35 + (T - 7.4) * 1.4);
  }

  // ---------------------------------------------------------------- colony
  private colonyBeats(T: number): void {
    const g = this.g;
    const h = this.h;
    this.once('settle', 0.4, () => {
      g.mouse.lookYaw = 0;
      g.mouse.sniff = 0.6;
      g.sfx.crumb(1);
    });
    if (T > 1.4) {
      h.cheer = Math.min(1, (T - 1.4) / 1.6) * (T > 8.8 ? 0.7 : 1);
      h.lampBoost = smooth((T - 1.4) / 3.6) * 120;
    }
    this.once('pip', 3.0, () => {
      g.sfx.squeak(1.15);
      g.haptic(6);
    });
    this.once('chorus', 6.0, () => {
      g.sfx.squeak(1.4);
      g.sfx.found();
    });
    this.once('home', 8.6, () => {
      g.mouse.sniff = 0.9;
      g.mouse.stretch = 0.5;
    });
  }

  // ---------------------------------------------------------------- cat
  private catBeats(T: number): void {
    const g = this.g;
    const h = this.h;
    this.once('sleep', 0.2, () => {
      h.cat.setPosition(-8, 1.0, -95.6);
      h.cat.group.rotation.y = Math.PI;
      h.catAwake = 0.1;
      g.mouse.eyes = 1;
    });
    this.once('ear', 1.5, () => {
      g.sfx.croak();
      g.haptic(10);
      g.shake = 0.15;
    });
    this.once('wake', 3.0, () => {
      h.catAwake = 1.3;
      h.cat.group.position.y = 0.62;
      g.sfx.buzzUp();
      g.haptic(20);
      g.mouse.curl = 0.15;
    });
    // the pounce
    if (T > 4.5) {
      const u = smooth(Math.min(1, (T - 4.5) / 0.55));
      h.cat.setPosition(-8, lerp(1.0, 0.7, u), lerp(-95.6, -90.4, u));
      h.catAwake = 1.5;
      if (u > 0.85) {
        h.cat.group.position.x = -8 + (Math.random() - 0.5) * 0.05;
      }
    }
    this.once('impact', 4.95, () => {
      g.shake = 1.7;
      g.haptic([45, 25, 60]);
      g.sfx.smash();
      g.mouse.curl = 0.35;
      g.mouse.eyes = 1;
    });
    this.once('sniff', 6.4, () => {
      g.sfx.sniff();
      g.shake = 0.5;
    });
  }

  // ---------------------------------------------------------------- seen
  private humanBeats(T: number): void {
    const g = this.g;
    const h = this.h;
    this.once('light', 0.15, () => {
      g.sfx.click();
      g.sfx.buzzUp();
    });
    this.once('stand', 0.35, () => {
      h.human.standAt(0, -60.6, Math.PI);
      h.human.setLook(0, 0.3, -66, 1);
      h.human.setAlert(1);
      h.human.cinematic('reach', 0);
      g.mouse.curl = 0;
      g.mouse.eyes = 1;
      g.mouse.lookPitch = 0.4;
    });
    this.once('freeze', 1.4, () => {
      g.mouse.curl = 0.25;
      g.haptic(10);
    });
    if (T > 3.0) {
      h.human.cinematic('reach', smooth((T - 3.0) / 2.4));
      h.human.setLook(0, 0.2, -66, 1);
    }
    this.once('shadow', 5.2, () => {
      g.shake = 0.5;
      g.sfx.thud(1);
    });
    this.once('grab', 7.6, () => {
      g.shake = 1.2;
      g.sfx.ouch();
      g.haptic([30, 40, 30]);
      g.mouse.curl = 0.5;
      g.mouse.eyes = 0.2;
    });
  }
}
