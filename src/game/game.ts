import * as THREE from 'three';
import { loadAssets } from './assets';
import { buildWorld, CHEESE_SPOTS, ROOM, WHEEL_R, type Spot, type World } from './world';
import { buildKitchen, KROOM, type Kitchen } from './kitchen';
import { GINTRO_LEN, GardenGame } from './chapter3';
import { GROOM } from './garden';
import { buildHouse, HROOM, type House } from './house';
import { HouseGame } from './housegame';
import { Mouse } from './mouse';
import { Input, type Action } from './input';
import { Sfx } from './audio';
import { Dust, Puffs, cheeseGeometry, cheeseTexture, glowTexture } from './fx';
import { ceilingAt, collide, groundAt, ledgeProbe, rayHit, type Body, type Collider, type Hit, type Ledge } from './physics';

export type Quality = 'low' | 'med' | 'high';
export type Phase = 'loading' | 'title' | 'intro' | 'play' | 'end' | 'error';
export interface Hud {
  phase: Phase;
  progress: number;
  objective: string;
  subtitle: string;
  prompt: string;
  tip: string;
  riding: boolean;
  sniffCd: number;
  touch: boolean;
  paused: boolean;
  time: number;
  bars: boolean;
  fade: number;
  /** lower-third caption during an ending cinematic */
  cine: string;
  /** 0..1 black veil used for cinematic cuts */
  veil: number;
  quality: Quality;
  muted: boolean;
  error: string;
  chapter: number;
  crumbs: number;
  crumbsTotal: number;
  blink: number;
  card: string;
  hp: number;
  maxHp: number;
  boss: string;
  bossHp: number;
  banner: string;
  acorns: number;
  affection: number;
  crowns: number;
  rulersTotal: number;
  districts: string[];
  mission: string;
  promptKind: string;
  fat: number;
  endings: string[];
  journal: string[];
  humanAlert: number;
  mapOpen: boolean;
  selected: string | null;
  ending: string;
  affectionGoal: number;
  choice: ChoiceOption[];
  choiceTitle: string;
  defeated: string[];
}
export interface ChoiceOption {
  id: string;
  label: string;
  note?: string;
}
export const INITIAL_HUD: Hud = {
  phase: 'loading', progress: 0, objective: '', subtitle: '', prompt: '', tip: '', riding: false, sniffCd: 0,
  touch: false, paused: false, time: 0, bars: false, fade: 0, cine: '', veil: 0, quality: 'high', muted: false, error: '',
  chapter: 1, crumbs: 0, crumbsTotal: 0, blink: 0, card: '', hp: 5, maxHp: 5, boss: '', bossHp: 0, banner: '', acorns: 0,
  affection: 0, crowns: 0, rulersTotal: 6, districts: [], mission: '', promptKind: '', fat: 0, endings: [], journal: [], humanAlert: 0,
  mapOpen: false, selected: null, ending: '', affectionGoal: 12,
  choice: [], choiceTitle: '', defeated: [],
};

type State = 'boot' | 'title' | 'intro' | 'foot' | 'opening' | 'ride' | 'ending' | 'end' | 'kintro' | 'kending' | 'gintro' | 'gend' | 'hintro' | 'hend';
const KINTRO_LEN = 9.2;
const MANTLE_T = 0.24;

const GRAV = 45;
const JUMP_V = 13.2;
const RIDE_JUMP_V = 9.2;
const WALK = 7.6;
const RIDE = 13.5;
const STEP = 0.26;
const SNIFF_CD = 3.5;
const INTRO_LEN = 9.2;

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
const turnTo = (cur: number, want: number, max: number) => cur + clamp(angDiff(want, cur), -max, max);

interface Debris {
  o: THREE.Object3D;
  v: THREE.Vector3;
  axis: THREE.Vector3;
  spin: number;
  rest: boolean;
}

export class Game {
  renderer!: THREE.WebGLRenderer;
  camera = new THREE.PerspectiveCamera(55, 1, 0.08, 150);
  world!: World;
  mouse!: Mouse;
  input: Input;
  sfx = new Sfx();
  dust!: Dust;
  scent!: Puffs;
  sparks!: Puffs;
  blob!: THREE.Mesh;
  ro?: ResizeObserver;

  raf = 0;
  last = 0;
  t = 0;
  disposed = false;
  ready = false;
  paused = false;
  state: State = 'boot';
  stateT = 0;
  timeScale = 1;
  slowT = 0;
  playTime = 0;
  /** which chapter (if any) handed over to this one, for story callbacks */
  entryFrom: 'menu' | 'basement' | 'kitchen' | 'garden' = 'menu';
  /** endings discovered in earlier sessions, so the gallery stays complete */
  journeyEndings: string[] = [];
  prevY = 0;

  body: Body = { x: 0, y: 0, z: 0, r: 0.3, h: 0.4 };
  vx = 0;
  vy = 0;
  vz = 0;
  heading = 0;
  lastHeading = 0;
  turnS = 0;
  grounded = true;
  coyote = 0;
  jumpBuf = 0;
  lock = 0;
  hit: Hit = { nx: 0, nz: 0, col: null };
  lean = 0;

  camYaw = 0;
  camPitch = 0.32;
  camDist = 2.2;
  camTarget = new THREE.Vector3();
  zoom = 1;
  shake = 0;
  sens = 0.0052;
  freeCam: { p: THREE.Vector3; l: THREE.Vector3 } | null = null;

  quality: Quality = 'high';
  resScale = 1;
  resPrev = 1;
  resProbe = 0;
  resLocked = false;
  fixedRes = false;
  pendingQuality: Quality | null = null;
  fpsAcc = 0;
  fpsN = 0;
  shadowDirty = 3;

  hud: Hud = { ...INITIAL_HUD };
  lines: Array<{ text: string; dur: number }> = [];
  lineT = 0;
  tipT = 0;
  searching: { spot: Spot; t: number } | null = null;
  digS = 0;
  sniffT = 0;
  sniffCd = 0;
  scentT = 0;
  scentAcc = 0;
  opened = false;
  smashed = false;
  warned = 0;
  ballSaid = false;
  barrSaid = false;
  stairsSaid = false;
  nagT = 0;
  lastStep = 0;
  dripT = 2;
  dropV = 0;
  rippleT = 9;
  ballV = new THREE.Vector3();
  ballBody: Body = { x: 0, y: 0, z: 0, r: 0.37, h: 0.74 };
  debris: Debris[] = [];
  mountFrom = new THREE.Vector3();
  lidSign = 1;
  introCam = { a: 0 };

  v1 = new THREE.Vector3();
  v2 = new THREE.Vector3();

  // chapter 2
  kit!: Kitchen;
  g3!: GardenGame;
  house!: House;
  c4!: HouseGame;
  chapter = 1;
  dustK!: Dust;
  backWheel = new THREE.Group();
  wallT = 0;
  wallNx = 0;
  wallNz = 0;
  kicked = false;
  airCtl = 0;
  airAcc = 2;
  mantleT = 0;
  mantleFrom = new THREE.Vector3();
  mantleTo = new THREE.Vector3();
  ledge: Ledge = { x: 0, y: 0, z: 0 };
  probe: Body = { x: 0, y: 0, z: 0, r: 0.3, h: 0.4 };
  airPeak = 0;
  cp = -1;
  respawnT = 0;
  respawnDone = false;
  crumbN = 0;
  toastT = 0;
  toastCool = 0;
  toastSaid = false;
  bowlSaid = false;
  plateSaid = false;
  catSaid = false;

  constructor(private container: HTMLElement, layer: HTMLElement, private onHud: (p: Partial<Hud>) => void) {
    this.input = new Input(layer);
    this.input.onTouchMode = (t) => this.set({ touch: t });
    const q = new URLSearchParams(location.search);
    this.fixedRes = q.has('fixed');
    (window as unknown as { __game: Game }).__game = this;
  }

  // ------------------------------------------------------------------ boot
  async init() {
    try {
      const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
      this.quality = coarse ? 'med' : 'high';
      const renderer = new THREE.WebGLRenderer({ antialias: !coarse, powerPreference: 'high-performance', alpha: false, stencil: false });
      this.renderer = renderer;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.15;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      const el = renderer.domElement;
      el.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;';
      el.addEventListener('webglcontextlost', (e) => e.preventDefault());
      this.container.appendChild(el);
      this.set({ touch: this.input.touch, quality: this.quality });

      const assets = await loadAssets(renderer.capabilities.getMaxAnisotropy(), (f) => this.set({ progress: f }));
      if (this.disposed) return;

      const world = (this.world = buildWorld(assets, renderer, Math.floor(Math.random() * CHEESE_SPOTS.length)));
      this.mouse = new Mouse(assets.models.rat);
      world.scene.add(this.mouse.group);
      const kit = (this.kit = buildKitchen(assets, renderer));
      this.dustK = new Dust(coarse ? 400 : 700, kit.sunPos, kit.sunDir, new THREE.Vector3(0, -200, 0), { col: [1.0, 0.86, 0.62], start: 30, r: 5.2 });
      kit.scene.add(this.dustK.points);
      this.g3 = new GardenGame(this, assets, renderer, coarse);
      this.house = buildHouse(assets, renderer);
      this.c4 = new HouseGame(this, this.house);
      // in the kitchen the mouse carries its wheel on its back
      const bw = new THREE.Mesh(cheeseGeometry(WHEEL_R, 0.34), new THREE.MeshStandardMaterial({ map: cheeseTexture(), roughness: 0.42 }));
      bw.castShadow = true;
      this.backWheel.add(bw);
      this.backWheel.scale.setScalar(0.36);
      this.backWheel.position.set(0, 0.2, -0.11);
      this.backWheel.rotation.x = 0.1;
      this.backWheel.visible = false;
      this.mouse.attachBack(this.backWheel);

      this.dust = new Dust(coarse ? 500 : 900, world.moonPos, world.moonDir, world.bulbPos);
      world.scene.add(this.dust.points);
      this.scent = new Puffs(70, glowTexture(255, 214, 110), 0.55, -0.25, 0.9);
      this.sparks = new Puffs(90, glowTexture(255, 236, 190, 0.12), 0.28, 2.5, 1.4);
      world.scene.add(this.scent.points, this.sparks.points);

      const blob = (this.blob = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({ map: glowTexture(0, 0, 0, 0.4), transparent: true, depthWrite: false, opacity: 0.6, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
      ));
      blob.rotation.x = -Math.PI / 2;
      blob.renderOrder = 1;
      world.scene.add(blob);

      this.applyQuality(this.quality);
      this.ro = new ResizeObserver(() => this.applySize());
      this.ro.observe(this.container);
      this.applySize();
      document.addEventListener('visibilitychange', this.onVis);

      this.resetRun();
      this.state = 'title';
      this.ready = true;
      // Pre-compile every shader while the loading screen is still up, so the first frames don't hitch.
      renderer.compile(world.scene, this.camera);
      renderer.compile(kit.scene, this.camera);
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.frame);
      if (this.pendingQuality) this.applyQuality(this.pendingQuality);
      this.set({ phase: 'title', progress: 1 });
      this.renderOnce();
    } catch (e) {
      console.error(e);
      this.set({ phase: 'error', error: e instanceof Error ? e.message : String(e) });
    }
  }

  onVis = () => {
    if (document.visibilityState !== 'visible' && (this.state === 'foot' || this.state === 'ride')) this.setPaused(true);
  };

  set(p: Partial<Hud>) {
    let changed = false;
    for (const k in p) {
      const key = k as keyof Hud;
      if (this.hud[key] !== p[key]) {
        (this.hud as unknown as Record<string, unknown>)[key] = p[key];
        changed = true;
      }
    }
    if (changed) this.onHud(p);
  }

  resetRun() {
    const W = this.world;
    const s = W.start;
    W.resetProps();
    const b = this.body;
    b.x = s.x;
    b.y = 0.05;
    b.z = s.z;
    b.r = 0.3;
    b.h = 0.4;
    this.vx = this.vy = this.vz = 0;
    this.heading = this.lastHeading = s.heading;
    this.grounded = true;
    this.opened = this.smashed = this.ballSaid = this.barrSaid = this.stairsSaid = false;
    this.searching = null;
    this.lines = [];
    this.lineT = 0;
    this.debris = [];
    this.playTime = 0;
    this.nagT = 0;
    this.sniffCd = 0;
    this.ballV.set(0, 0, 0);
    this.prevY = 0;
    this.lean = 0;
    this.turnS = 0;
    const m = this.mouse;
    m.curl = 1;
    m.eyes = 0;
    m.ride = 0;
    m.dig = m.sniff = m.stretch = m.shake = 0;
    m.speed = 0;
    m.group.scale.setScalar(1);
    W.wheel.scale.setScalar(1);
    W.playerLight.color.set(0xaab8d0);
    this.shadowDirty = 3;
    this.set({ objective: '', subtitle: '', prompt: '', tip: '', riding: false, bars: false, fade: 0, time: 0, sniffCd: 0 });
  }

  // ------------------------------------------------------------------ public API (HUD)
  start(chapter = 1) {
    if (this.state !== 'title') return;
    this.sfx.start();
    if (chapter === 2) {
      this.beginKitchen('menu');
      return;
    }
    if (chapter === 3) {
      this.beginGarden('menu');
      return;
    }
    if (chapter === 4) {
      this.beginHouse('menu');
      return;
    }
    this.beginBasement();
  }

  /** Endings remembered from earlier sessions (keeps the house gallery whole). */
  setJourney(j: { endings?: string[] }): void {
    if (j.endings) this.journeyEndings = [...new Set(j.endings)];
    if (this.chapter === 4) this.c4.seedEndings(this.journeyEndings);
  }

  private beginBasement() {
    this.entryFrom = 'menu';
    this.state = 'intro';
    this.stateT = 0;
    this.introCam.a = this.t * 0.07 + 0.6;
    this.set({ phase: 'intro', bars: true, card: 'basement', fade: 0 });
  }
  /** Skip the ending cinematic that is currently playing. */
  skipCutscene() {
    this.c4.skipCutscene();
  }

  skipIntro() {
    if (this.state === 'intro') this.stateT = INTRO_LEN;
    if (this.state === 'kintro') this.stateT = KINTRO_LEN;
    if (this.state === 'gintro') this.stateT = GINTRO_LEN;
    if (this.state === 'hintro') this.stateT = 6.0;
  }
  /** Move the story forward: basement → kitchen → garden → house. */
  nextChapter() {
    if (this.chapter === 1) this.beginKitchen('basement');
    else if (this.chapter === 2) this.beginGarden('kitchen');
    else if (this.chapter === 3) this.beginHouse('garden');
    else this.beginKitchen('basement');
  }
  playChapter(n: number) {
    if (n === 4) {
      this.beginHouse('menu');
      return;
    }
    if (n === 3) {
      this.beginGarden('menu');
      return;
    }
    if (n === 2) {
      this.beginKitchen('menu');
      return;
    }
    this.enterChapter(1);
    this.restart();
  }
  press(a: Action) {
    this.input.press(a);
  }
  release(a: Action) {
    this.input.release(a);
  }
  setPaused(p: boolean) {
    if (this.paused === p) return;
    this.paused = p;
    this.sfx.suspend(p);
    this.input.clearQueue();
    this.last = performance.now();
    this.set({ paused: p });
  }
  setMuted(m: boolean) {
    this.sfx.setMuted(m);
    this.set({ muted: m });
  }
  setSensitivity(v: number) {
    this.sens = 0.0052 * v;
  }
  setQuality(q: Quality) {
    // a saved preference can arrive before the world exists; it is applied at the end of init
    if (!this.ready) {
      this.pendingQuality = q;
      return;
    }
    this.applyQuality(q);
    this.renderOnce();
  }
  restart() {
    this.entryFrom = 'menu';
    if (this.chapter >= 2) {
      if (this.chapter === 2) this.beginKitchen('menu');
      else if (this.chapter === 3) this.beginGarden('menu');
      else this.beginHouse('menu');
      return;
    }
    this.world.placeCheese(Math.floor(Math.random() * CHEESE_SPOTS.length));
    this.enterChapter(1);
    this.resetRun();
    this.paused = false;
    this.sfx.suspend(false);
    this.state = 'intro';
    this.stateT = 0;
    this.introCam.a = 0.6;
    this.set({ phase: 'intro', bars: true, paused: false, card: 'basement', fade: 0 });
  }
  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    document.removeEventListener('visibilitychange', this.onVis);
    this.ro?.disconnect();
    this.input.dispose();
    this.sfx.suspend(true);
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.domElement.remove();
    }
  }

  // ------------------------------------------------------------------ quality / sizing
  applyQuality(q: Quality) {
    this.quality = q;
    const W = this.world;
    const hi = q === 'high';
    const setMap = (l: THREE.SpotLight, n: number) => {
      if (l.shadow.mapSize.x !== n) {
        l.shadow.mapSize.set(n, n);
        l.shadow.map?.dispose();
        l.shadow.map = null;
      }
      l.shadow.autoUpdate = hi;
      l.shadow.needsUpdate = true;
    };
    setMap(W.bulbLight, hi ? 2048 : 1024);
    setMap(W.moonLight, hi ? 1024 : 512);
    setMap(this.kit.sun, hi ? 2048 : 1024);
    this.kit.fill.intensity = q === 'low' ? 0 : 330;
    this.kit.hemi.intensity = q === 'low' ? 1.35 : 1.05;
    this.backWheel.children[0].castShadow = hi;
    this.g3.setQuality(q);
    this.house.setQuality(q);
    this.house.sun.shadow.mapSize.set(q === 'high' ? 2048 : 1024, q === 'high' ? 2048 : 1024);
    this.house.sun.shadow.map?.dispose();
    this.house.sun.shadow.map = null;
    // On phones the shadow maps are baked once; the mouse gets a soft contact shadow instead.
    this.mouse.mesh.castShadow = hi;
    W.wheel.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = hi;
    });
    W.fillScale = q === 'low' ? 0 : 1;
    this.dust.points.visible = true;
    this.resScale = 1;
    this.resProbe = 0;
    this.resLocked = false;
    this.shadowDirty = 3;
    this.applySize();
    this.set({ quality: q });
  }

  applySize() {
    if (!this.renderer) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    const cap = this.quality === 'high' ? 2 : this.quality === 'med' ? 1.5 : 1;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, cap) * this.resScale);
    this.renderer.setSize(w, h, false);
    const aspect = w / h;
    this.camera.aspect = aspect;
    // keep a usable horizontal view in portrait
    this.camera.fov = aspect >= 1.2 ? 55 : Math.min(78, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(27.5)) * (1.2 / aspect))));
    this.camera.updateProjectionMatrix();
    if (this.paused) this.renderOnce();
  }

  renderOnce() {
    if (this.ready) this.renderer.render(this.scene, this.camera);
  }

  /** Dynamic resolution: trade pixels for frame-rate on slower phones. */
  perf(dt: number) {
    this.fpsAcc += dt;
    this.fpsN++;
    if (this.fpsAcc < 1.5) return;
    const fps = this.fpsN / this.fpsAcc;
    this.fpsAcc = 0;
    this.fpsN = 0;
    if (this.fixedRes || this.paused || document.visibilityState !== 'visible') return;
    if (this.resLocked) return;
    let s = this.resScale;
    if (this.resProbe > 0) {
      // We lowered the resolution last time. If that didn't help, the device is frame-capped
      // (e.g. a phone in low-power mode), so restore the sharper image and stop adjusting.
      if (fps < this.resProbe * 1.08) {
        this.resLocked = true;
        this.resScale = this.resPrev;
        this.applySize();
        return;
      }
      this.resProbe = 0;
    }
    if (fps < 42) {
      this.resPrev = s;
      this.resProbe = fps;
      s = Math.max(0.55, s * (fps < 28 ? 0.8 : 0.9));
    } else if (fps > 56 && s < 1) s = Math.min(1, s * 1.07);
    if (Math.abs(s - this.resScale) > 0.02) {
      this.resScale = s;
      this.applySize();
    } else this.resProbe = 0;
  }

  // ------------------------------------------------------------------ main loop
  frame = (now: number) => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.frame);
    const raw = Math.min(0.05, Math.max(0.001, (now - this.last) / 1000));
    this.last = now;
    if (!this.ready || this.paused) return;
    this.perf(raw);
    if (this.sim(raw)) this.renderer.render(this.scene, this.camera);
  };

  /** One simulation tick (no rendering). Automated tests also use it to fast-forward. */
  sim(raw: number): boolean {
    if (this.slowT > 0) {
      this.slowT -= raw;
      this.timeScale = 0.3;
    } else this.timeScale += (1 - this.timeScale) * Math.min(1, raw * 6);
    const dt = raw * this.timeScale;
    this.t += dt;
    this.stateT += dt;
    this.input.update(this.t);
    if (this.input.consume('pause') && (this.state === 'foot' || this.state === 'ride')) {
      this.setPaused(true);
      return false;
    }
    switch (this.state) {
      case 'title': this.tickTitle(); break;
      case 'intro': this.tickIntro(dt); break;
      case 'foot':
      case 'ride': this.tickPlay(dt); break;
      case 'opening': this.tickOpening(dt); break;
      case 'ending': this.tickEnding(dt); break;
      case 'kintro': this.tickKIntro(dt); break;
      case 'kending': this.tickKEnding(dt); break;
      case 'gintro': this.g3.tickIntro(dt); break;
      case 'gend': this.g3.tickEnding(dt); break;
      case 'hintro': this.c4.tickIntro(dt); break;
      case 'hend': this.c4.tickEnding(dt); break;
      default: break;
    }
    this.tickCommon(dt);
    if (this.freeCam) {
      this.camera.position.copy(this.freeCam.p);
      this.camera.lookAt(this.freeCam.l);
    }
    this.input.endFrame();
    return true;
  }
  dbgStep(n: number) {
    for (let i = 0; i < n && !this.paused; i++) this.sim(0.05);
  }

  // ------------------------------------------------------------------ title + intro
  orbitCam(a: number, dist: number, height: number) {
    const s = this.world.start;
    this.camera.position.set(s.x + Math.sin(a) * dist, height, s.z + Math.cos(a) * dist);
    this.camera.lookAt(s.x, 0.22, s.z);
  }

  tickTitle() {
    this.orbitCam(this.t * 0.07 + 0.6, 2.1, 0.7 + Math.sin(this.t * 0.2) * 0.08);
    this.placeMouse();
  }

  tickIntro(dt: number) {
    const T = this.stateT;
    const m = this.mouse;
    const say = (at: number, text: string) => {
      if (T >= at && T - dt < at) this.say(text);
    };
    // the chapter card holds over the first moments, like every other chapter
    if (T >= 2.6 && T - dt < 2.6) this.set({ card: '' });
    // a drip stirs the sleeper
    if (T >= 0.9 && T - dt < 0.9) this.sfx.drip();
    m.shake = T > 1.0 && T < 1.25 ? 0.25 : T > 6.0 && T < 6.7 ? 1 - Math.abs((T - 6.35) / 0.35) : 0;
    // eyes flutter open
    m.eyes = T < 1.8 ? 0 : T < 2.3 ? ease((T - 1.8) / 0.5) * 0.6 : T < 2.6 ? 0.1 : ease((T - 2.6) / 0.6);
    m.curl = 1 - ease((T - 2.9) / 1.6);
    m.stretch = T > 4.5 && T < 6.0 ? Math.sin(((T - 4.5) / 1.5) * Math.PI) : 0;
    if (T >= 4.9 && T - dt < 4.9) this.sfx.squeak(0.9);
    m.lookYaw = T > 6.7 && T < 9 ? Math.sin(((T - 6.7) / 2.3) * Math.PI * 2) * 0.75 * (1 - ease((T - 8.4) / 0.6)) : 0;
    say(3.0, '…Mmh? Where… where am I?');
    say(6.9, 'My wheel… it’s gone.');

    // camera: slow orbit, then swing round behind the mouse into the gameplay position
    const a = this.introCam.a + T * 0.09;
    this.orbitCam(a, 2.1 - ease(T / 3) * 0.3, 0.7);
    const u = ease((T - 6.3) / (INTRO_LEN - 6.3));
    if (u > 0) {
      this.camYaw = this.heading + Math.PI;
      this.camPitch = 0.32;
      this.camDist = 2.2;
      this.camTarget.set(this.body.x, this.body.y + 0.45, this.body.z);
      const cp = Math.cos(this.camPitch);
      this.v1.set(
        this.camTarget.x + Math.sin(this.camYaw) * cp * this.camDist,
        this.camTarget.y + Math.sin(this.camPitch) * this.camDist,
        this.camTarget.z + Math.cos(this.camYaw) * cp * this.camDist,
      );
      this.camera.position.lerp(this.v1, u);
      this.v2.set(this.world.start.x, 0.22, this.world.start.z).lerp(this.v1.copy(this.camTarget).setY(this.camTarget.y + 0.15), u);
      this.camera.lookAt(this.v2);
    }
    this.placeMouse();

    if (T >= INTRO_LEN) {
      m.curl = 0;
      m.eyes = 1;
      m.stretch = m.shake = 0;
      m.lookYaw = 0;
      this.state = 'foot';
      this.stateT = 0;
      this.set({
        phase: 'play', bars: false, card: '', objective: 'Find something to ride on',
        tip: this.input.touch ? 'Left thumb to move · drag right side to look' : 'WASD to move · drag to look · Space to jump · E to interact · Q to sniff',
      });
      this.tipT = 7;
      this.say('I need something to ride. Something round…');
    }
  }

  // ------------------------------------------------------------------ gameplay
  tickPlay(dt: number) {
    const inp = this.input;
    const b = this.body;
    const W = this.world;
    const riding = this.state === 'ride';
    this.playTime += dt;
    this.airCtl -= dt;
    if (this.respawnT > 0) {
      this.tickRespawn(dt);
      return;
    }
    if (this.mantleT > 0) {
      this.tickMantle(dt);
      return;
    }

    // camera look + zoom
    this.camYaw -= inp.lookDX * this.sens;
    this.camPitch = clamp(this.camPitch + inp.lookDY * this.sens, -0.1, 1.3);
    if (inp.zoom) this.zoom = clamp(this.zoom + inp.zoom * 0.12, 0.6, 1.8);

    let ix = inp.moveX;
    let iy = inp.moveY;
    if (this.lock > 0) {
      this.lock -= dt;
      ix = iy = 0;
    }
    const mag = Math.min(1, Math.hypot(ix, iy));
    // one-thumb friendly: strafing gently swings the camera round to follow
    if (mag > 0.1 && this.t - inp.lastLook > 0.8) this.camYaw -= ix * dt * (riding ? 1.5 : 1.15);
    const sy = Math.sin(this.camYaw);
    const cy = Math.cos(this.camYaw);
    const wx = -sy * iy + cy * ix;
    const wz = -cy * iy - sy * ix;
    // in the house a very round mouse rolls noticeably slower (and the cat can tell)
    const heavy = this.chapter === 4 && riding ? 1 - 0.45 * Math.min(1, Math.max(0, this.hud.fat || 0)) : 1;
    const max = (riding ? RIDE : WALK) * heavy;
    const acc = riding ? (mag > 0.05 ? 2.0 : 0.7) : this.grounded ? 13 : this.airCtl > 0 ? (this.airAcc > 0 ? this.airAcc : mag * 5) : 9;
    const k = 1 - Math.exp(-acc * dt);
    this.vx += (wx * max - this.vx) * k;
    this.vz += (wz * max - this.vz) * k;

    // jump (buffered, with coyote time and variable height)
    if (inp.consume('jump')) this.jumpBuf = 0.14;
    else this.jumpBuf -= dt;
    this.coyote = this.grounded ? 0.1 : this.coyote - dt;
    if (this.jumpBuf > 0 && this.coyote > 0 && this.lock <= 0) {
      this.vy = riding ? RIDE_JUMP_V : JUMP_V;
      this.grounded = false;
      this.coyote = 0;
      this.jumpBuf = 0;
      this.sfx.jump();
    } else if (
      this.jumpBuf > 0 && this.chapter >= 2 && !this.grounded && this.wallT > 0 && this.lock <= 0 && !this.kicked
    ) {
      // wall kick: push off the wall we are touching. One per jump, so corners can't be climbed forever.
      this.vy = JUMP_V * 0.97;
      this.vx = this.wallNx * 6.8 + this.vx * 0.4;
      this.vz = this.wallNz * 6.8 + this.vz * 0.4;
      this.kicked = true;
      this.wallT = 0;
      this.jumpBuf = 0;
      this.airCtl = 0.24;
      this.airAcc = 2;
      this.sfx.kick();
      for (let i = 0; i < 5; i++) this.sparks.emit(b.x - this.wallNx * 0.3, b.y + 0.2, b.z - this.wallNz * 0.3, (Math.random() - 0.5) * 2, 0.5 + Math.random() * 1.5, (Math.random() - 0.5) * 2, 0.35, 0.5, 0.45, 0.35);
    }
    // variable jump height; in the kitchen even the quickest thumb-tap still gives a useful hop
    if (!inp.jumpHeld && this.vy > (this.chapter === 2 ? 7 : 4) && !this.grounded && this.airCtl <= 0) this.vy -= (this.chapter === 2 ? 40 : 60) * dt;
    this.vy -= GRAV * dt;

    // horizontal move, sub-stepped so thin posts can't be tunnelled through at wheel speed
    const sp0 = Math.hypot(this.vx, this.vz);
    const n = clamp(Math.ceil((sp0 * dt) / 0.08), 1, 12);
    const h = this.hit;
    let bumped = false;
    for (let i = 0; i < n; i++) {
      b.x += (this.vx * dt) / n;
      b.z += (this.vz * dt) / n;
      if (collide(b, this.cols, STEP, h)) bumped = true;
      if (b.x < this.room.x0 + b.r) { b.x = this.room.x0 + b.r; h.nx = 1; h.nz = 0; h.col = null; bumped = true; }
      if (b.x > this.room.x1 - b.r) { b.x = this.room.x1 - b.r; h.nx = -1; h.nz = 0; h.col = null; bumped = true; }
      if (b.z < this.room.z0 + b.r) { b.z = this.room.z0 + b.r; h.nx = 0; h.nz = 1; h.col = null; bumped = true; }
      if (b.z > this.room.z1 - b.r) { b.z = this.room.z1 - b.r; h.nx = 0; h.nz = -1; h.col = null; bumped = true; }
    }
    this.wallT -= dt;
    if (bumped && !this.grounded && this.chapter >= 2) {
      this.wallT = 0.2;
      this.wallNx = h.nx;
      this.wallNz = h.nz;
      // cling: sliding down a wall you are pressing against is slow, which leaves time for a kick
      if (wx * h.nx + wz * h.nz < -0.2 && this.vy < -3.5) this.vy = -3.5;
    }
    if (bumped) {
      const vn = this.vx * h.nx + this.vz * h.nz;
      if (vn < 0) {
        const tag = h.col?.tag;
        if (riding && tag === 'barricade' && -vn > 9.2) {
          this.smash();
        } else {
          const rest = riding ? 1.35 : 1;
          this.vx -= rest * vn * h.nx;
          this.vz -= rest * vn * h.nz;
          if (riding && -vn > 3) {
            this.sfx.thud(-vn);
            this.haptic(16);
            this.shake = Math.min(0.5, -vn * 0.03);
            if (tag === 'barricade' && this.t - this.warned > 4) {
              this.warned = this.t;
              this.say('Not fast enough! I need a longer run-up.');
            }
          }
          if (!riding && tag === 'barricade' && !this.barrSaid) {
            this.barrSaid = true;
            this.say(['Stacked cans… and a draft from behind them.', 'Far too heavy to budge on foot.']);
          }
        }
      }
    }

    // vertical
    const yPrev = b.y;
    // exact integration under constant gravity, so jump height never depends on frame-rate
    b.y += this.vy * dt + 0.5 * GRAV * dt * dt;
    const ceil = ceilingAt(b, this.cols);
    if (b.y + b.h > ceil) {
      b.y = Math.max(yPrev, ceil - b.h);
      if (this.vy > 0) this.vy = 0;
    }
    if (b.y + b.h > this.room.h - 0.1) {
      b.y = this.room.h - 0.1 - b.h;
      if (this.vy > 0) this.vy = 0;
    }
    const g = groundAt(b, this.cols, this.grounded ? STEP : Math.max(0.02, yPrev - b.y + 0.02));
    if (b.y <= g) {
      if (!this.grounded && this.chapter === 2 && this.cp >= 0 && this.airPeak - g > 5.2) this.startRespawn('fall');
      if (!this.grounded && this.vy < -5) {
        this.sfx.land(-this.vy);
        if (riding) this.shake = Math.max(this.shake, 0.12);
      }
      b.y = g;
      this.vy = 0;
      this.grounded = true;
    } else if (this.grounded && this.vy <= 0 && b.y - g < STEP + 0.06) {
      b.y = g;
      this.vy = 0;
    } else this.grounded = false;

    if (this.grounded) {
      this.airPeak = b.y;
      this.kicked = false;
    } else {
      this.airPeak = Math.max(this.airPeak, b.y);
      // ledge grab: jump towards an edge that is just out of reach and the mouse hauls itself up
      if (this.chapter >= 2 && this.vy < 4.5 && this.lock <= 0 && this.respawnT <= 0) {
        let dx = wx;
        let dz = wz;
        let dl = Math.hypot(dx, dz);
        if (dl < 0.2) {
          dx = this.vx;
          dz = this.vz;
          dl = Math.hypot(dx, dz) > 1.5 ? Math.hypot(dx, dz) : 0;
        }
        if (dl > 0 && ledgeProbe(b, this.cols, dx / dl, dz / dl, STEP, 1.15, this.ledge)) {
          const p = this.probe;
          p.x = this.ledge.x;
          p.y = this.ledge.y;
          p.z = this.ledge.z;
          if (ceilingAt(p, this.cols) > this.ledge.y + b.h + 0.05) this.startMantle();
        }
      }
    }

    // heading + animation inputs
    const sp = Math.hypot(this.vx, this.vz);
    if ((sp > 0.4 && mag > 0.05) || (riding && sp > 0.9)) this.heading = turnTo(this.heading, Math.atan2(this.vx, this.vz), dt * (riding ? 7 : 13));
    const m = this.mouse;
    m.speed = sp;
    m.grounded = this.grounded;
    m.vy = this.vy;
    if (riding) {
      m.gait += (sp * dt * Math.PI * 2) / 0.6;
      W.wheelSpin.rotation.x += (sp * dt) / WHEEL_R;
      this.lean += (clamp(-this.turnS * sp * 0.014, -0.42, 0.42) - this.lean) * (1 - Math.exp(-dt * 8));
    } else {
      m.gait += (sp * dt * Math.PI * 2) / (0.45 + 0.5 * Math.min(1, sp / WALK));
    }
    const stepIdx = Math.floor(m.gait / Math.PI);
    if (stepIdx !== this.lastStep) {
      this.lastStep = stepIdx;
      if (this.grounded && sp > 0.8) {
        this.sfx.step(sp / max);
        const pd = W.puddle;
        if (this.chapter === 1 && Math.hypot(b.x - pd.x, b.z - pd.z) < pd.r && b.y < 0.1) {
          this.sfx.splash();
          for (let i = 0; i < 3; i++) this.sparks.emit(b.x, 0.1, b.z, (Math.random() - 0.5) * 2, 1.5 + Math.random(), (Math.random() - 0.5) * 2, 0.4, 0.3, 0.4, 0.55);
        }
      }
    }

    if (this.chapter === 2) this.tickKitchen(dt);
    else if (this.chapter === 3) this.g3.tick(dt);
    else if (this.chapter === 4) this.c4.tick(dt);
    else if (!riding) this.tickInteract(dt);
    else this.tickRideGoals();

    // sniffing: scent wisps drift towards the cheese (or, later, the draft from the way out)
    this.sniffCd = Math.max(0, this.sniffCd - dt);
    if (inp.consume('sniff') && this.sniffCd <= 0 && this.lock <= 0) this.doSniff();
    inp.consume('act');
    if (this.chapter < 3) inp.consume('attack');
    if (this.chapter !== 4) inp.consume('act');
    if (this.chapter === 4 && this.dbgInvuln) this.c4.dbgInvuln();

    // gentle nudge if the player is lost
    this.nagT += dt;
    if (this.chapter === 1 && !riding && this.nagT > 50) {
      this.nagT = 0;
      this.say(this.input.touch ? 'Maybe my nose can help… (tap the nose button)' : 'Maybe my nose can help… (press Q to sniff)');
    }
    if (this.chapter === 1 && !this.stairsSaid && b.y > 19) {
      this.stairsSaid = true;
      this.say(['The cellar door. Shut tight.', 'No mouse is getting through that.']);
    }
    this.placeMouse();
    this.updateCamera(dt);
  }

  tickInteract(dt: number) {
    const b = this.body;
    const W = this.world;
    const m = this.mouse;
    if (this.searching) {
      const s = this.searching;
      s.t -= dt;
      this.heading = turnTo(this.heading, Math.atan2(s.spot.x - b.x, s.spot.z - b.z), dt * 8);
      if (s.t <= 0) {
        s.spot.done = true;
        this.say(s.spot.lines);
        if (s.spot.id === 'duck') this.sfx.squeak(1.6);
        this.searching = null;
      }
      this.set({ prompt: '' });
      return;
    }
    let prompt = '';
    let target: Spot | null = null;
    let lookAt: { x: number; z: number } | null = null;
    const cs = W.spot;
    const dBox = Math.hypot(cs.x - b.x, cs.z - b.z);
    if (!this.opened && dBox < 2.5 && b.y < 1.2) {
      prompt = 'Open the cheese box';
      lookAt = cs;
    } else {
      for (const s of W.spots) {
        const d = Math.hypot(s.x - b.x, s.z - b.z);
        if (d < 6 && !s.done) lookAt = s;
        if (!s.done && d < s.r && b.y < 1.9) {
          target = s;
          prompt = s.label;
        }
      }
      if (!this.opened && dBox < 7) lookAt = cs;
    }
    // the mouse glances at whatever is interesting nearby
    const want = lookAt ? clamp(angDiff(Math.atan2(lookAt.x - b.x, lookAt.z - b.z), this.heading), -0.85, 0.85) : 0;
    m.lookYaw += (want - m.lookYaw) * (1 - Math.exp(-dt * 6));
    this.set({ prompt });
    if (prompt && this.input.consume('act') && this.grounded && this.lock <= 0) {
      this.nagT = 0;
      if (target) {
        this.searching = { spot: target, t: 1.25 };
        this.lock = 1.3;
        this.vx = this.vz = 0;
        this.sfx.rummage();
      } else this.startOpening();
    }
  }

  tickRideGoals() {
    const b = this.body;
    const W = this.world;
    W.exitLight.intensity = 9 + Math.sin(this.t * 3) * 4;
    if (this.smashed && b.x > this.room.x1 - 1.15 && Math.abs(b.z - W.exit.z) < 1.2) {
      this.state = 'ending';
      this.stateT = 0;
      this.sfx.win();
      this.set({ fade: 1, prompt: '', tip: '', subtitle: '' });
      this.lines = [];
    }
  }

  doSniff() {
    const b = this.body;
    const W = this.world;
    this.sniffCd = SNIFF_CD;
    this.sniffT = 1.3;
    this.scentT = 2.6;
    this.nagT = 0;
    this.sfx.sniff();
    if (this.chapter === 4) {
      this.c4.sniff();
      return;
    }
    if (this.chapter === 3) {
      this.g3.sniff();
      return;
    }
    if (this.chapter === 2) {
      const next = this.kit.cps[this.cp + 1];
      this.say(next ? (this.cp < 0 ? 'Crumbs! They lead up… towards ' + next.name + '.' : 'The breeze comes from ' + next.name + '.') : 'Fresh air! The open window is right there.');
      return;
    }
    const riding = this.state === 'ride';
    const tx = riding ? W.exit.x : W.spot.x;
    const tz = riding ? W.exit.z : W.spot.z;
    const d = Math.hypot(tx - b.x, tz - b.z);
    if (riding) this.say(d < 14 ? 'Fresh air! It’s coming through those cans.' : 'A draft of fresh air… from that way.');
    else if (d > 30) this.say('A faint whiff of cheese… somewhere over there.');
    else if (d > 12) this.say('Cheese! The smell is getting stronger.');
    else this.say('It’s close. Really close!');
  }

  // ------------------------------------------------------------------ finding the wheel
  startOpening() {
    const W = this.world;
    const s = W.spot;
    this.opened = true;
    this.state = 'opening';
    this.stateT = 0;
    this.vx = this.vy = this.vz = 0;
    this.searching = null;
    // slide the lid away from where the wheel will land
    const zx = Math.sin(s.yaw);
    const zz = Math.cos(s.yaw);
    this.lidSign = (s.ox - s.x) * zx + (s.oz - s.z) * zz < 0 ? 1 : -1;
    this.sfx.lid();
    this.set({ prompt: '', bars: true, tip: '' });
  }

  tickOpening(dt: number) {
    const T = this.stateT;
    const W = this.world;
    const s = W.spot;
    const b = this.body;
    const m = this.mouse;
    const R = WHEEL_R;
    this.heading = turnTo(this.heading, Math.atan2(s.x - b.x, s.z - b.z), dt * 8);

    // 1) shove the lid off (lid node lives in the model's metre space)
    const u = ease(T / 0.9);
    const lid = W.lid;
    lid.position.copy(W.lidRest.p);
    lid.position.z += this.lidSign * 0.118 * u;
    lid.position.y -= 0.05 * u * u;
    lid.quaternion.copy(W.lidRest.q);
    lid.rotateX(this.lidSign * 0.38 * u);
    if (T < 1.2) this.shadowDirty = 2;

    // 2) the wheel floats out, tips upright and drops beside the box
    const wheel = W.wheel;
    if (T >= 0.9) {
      if (!wheel.visible) {
        wheel.visible = true;
        wheel.rotation.set(0, s.yaw, Math.PI / 2);
        this.sfx.found();
        this.haptic([20, 40, 20, 40, 60]);
        this.say(['A whole wheel of cheese!', '…And it ROLLS.']);
      }
      const u2 = ease((T - 0.9) / 1.5);
      wheel.position.set(
        s.x + (s.ox - s.x) * u2,
        0.36 + (R - 0.36) * u2 + Math.sin(Math.min(1, (T - 0.9) / 1.5) * Math.PI) * 1.7,
        s.z + (s.oz - s.z) * u2,
      );
      wheel.rotation.z = (Math.PI / 2) * (1 - u2);
      wheel.rotation.y = s.yaw + u2 * Math.PI * 2 + this.heading * u2;
      W.cheeseLight.position.copy(wheel.position).y += 0.9;
      W.cheeseLight.intensity = T < 3.2 ? 16 * ease((T - 0.9) / 0.5) : 16 * (1 - ease((T - 3.2) / 1.0));
      if (T < 2.6 && Math.random() < dt * 40) {
        const a = Math.random() * 6.28;
        this.sparks.emit(wheel.position.x + Math.cos(a) * 0.5, wheel.position.y + (Math.random() - 0.5) * 0.6, wheel.position.z + Math.sin(a) * 0.5, Math.cos(a) * 0.8, 1.6 + Math.random(), Math.sin(a) * 0.8, 0.7, 1, 0.8, 0.35);
      }
      if (T >= 2.4 && T - dt < 2.4) {
        this.sfx.thud(4);
        this.shake = 0.1;
        this.mountFrom.set(b.x, b.y, b.z);
        this.sfx.squeak(1.25);
      }
    }
    m.dig += ((T < 0.9 ? 1 : 0) - m.dig) * (1 - Math.exp(-dt * 12));
    this.digS = m.dig;

    // 3) hop on
    if (T >= 2.4) {
      const u3 = ease((T - 2.4) / 1.0);
      b.x = this.mountFrom.x + (s.ox - this.mountFrom.x) * u3;
      b.z = this.mountFrom.z + (s.oz - this.mountFrom.z) * u3;
      m.ride = u3;
      m.grounded = u3 > 0.95;
      m.vy = (0.5 - u3) * 10;
      m.group.position.set(b.x, this.mountFrom.y + (2 * R - 0.03 - this.mountFrom.y) * u3 + Math.sin(u3 * Math.PI) * 1.0, b.z);
      m.group.rotation.y = this.heading;
    } else this.placeMouse();

    // camera: frame mouse + box, drifting slowly
    this.camYaw += dt * 0.22;
    this.camPitch += (0.55 - this.camPitch) * (1 - Math.exp(-dt * 3));
    this.updateCamera(dt, 3.5, (b.x + s.x) / 2, (b.z + s.z) / 2);

    if (T >= 3.5) {
      b.x = s.ox;
      b.z = s.oz;
      b.y = 0;
      b.r = 0.45;
      b.h = 1.3;
      this.vx = this.vz = this.vy = 0;
      this.grounded = true;
      this.heading = wheel.rotation.y = this.heading;
      wheel.rotation.z = 0;
      m.ride = 1;
      m.dig = 0;
      this.state = 'ride';
      this.stateT = 0;
      this.nagT = 0;
      W.playerLight.color.set(0xffdfae);
      this.set({ bars: false, riding: true, objective: 'Ride! Find a way out of the basement' });
      this.say(['Whoa— steady… steady!', 'Now, how do I get out of here?']);
    }
  }

  smash() {
    const W = this.world;
    this.smashed = true;
    W.barricade.on = false;
    this.sfx.smash();
    this.haptic([40, 30, 90]);
    this.shake = 0.6;
    this.slowT = 0.35;
    const b = this.body;
    for (const c of W.cans) {
      const o = c.o;
      const dx = o.position.x - b.x + (Math.random() - 0.5);
      const dz = o.position.z - b.z + (Math.random() - 0.5) * 2;
      const d = Math.hypot(dx, dz) || 1;
      const pow = 5 + Math.random() * 6;
      this.debris.push({
        o, rest: false, spin: 6 + Math.random() * 10,
        v: new THREE.Vector3((dx / d) * pow * 0.4 - 2 - Math.random() * 3, 4 + Math.random() * 6 + o.position.y, (dz / d) * pow),
        axis: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(),
      });
    }
    for (let i = 0; i < 26; i++) {
      this.sparks.emit(this.room.x1 - 1.6, 0.4 + Math.random() * 3, W.exit.z + (Math.random() - 0.5) * 3, -2 - Math.random() * 5, 2 + Math.random() * 5, (Math.random() - 0.5) * 7, 0.9, 0.9, 0.75, 0.5);
    }
    this.vx *= 0.65;
    this.vz *= 0.65;
    this.set({ objective: 'Through the hole!' });
    this.say('SMASH! The way is open!');
  }

  tickEnding(dt: number) {
    const b = this.body;
    const W = this.world;
    b.x += dt * 3.5;
    b.z += (W.exit.z - b.z) * Math.min(1, dt * 6);
    this.heading = turnTo(this.heading, Math.PI / 2, dt * 6);
    this.mouse.speed = 6;
    this.mouse.gait += dt * 60;
    W.wheelSpin.rotation.x += (dt * 6) / WHEEL_R;
    const sc = Math.max(0.2, 1 - this.stateT * 0.5);
    this.mouse.group.scale.setScalar(sc);
    W.wheel.scale.setScalar(sc);
    this.placeMouse();
    this.updateCamera(dt);
    if (this.stateT > 1.7) {
      this.state = 'end';
      this.set({ phase: 'end', time: this.playTime });
    }
  }

  // ------------------------------------------------------------------ shared per-frame
  placeMouse() {
    if (this.chapter === 4) {
      this.c4.placeMouse();
      return;
    }
    if (this.chapter === 3) {
      this.g3.placeMouse();
      return;
    }
    const b = this.body;
    const W = this.world;
    const mg = this.mouse.group;
    mg.rotation.y = this.heading;
    if (this.state === 'ride' || this.state === 'ending') {
      const R = WHEEL_R;
      const sl = Math.sin(this.lean);
      const cl = Math.cos(this.lean);
      const ch = Math.cos(this.heading);
      const sh = Math.sin(this.heading);
      W.wheel.position.set(b.x, b.y + R, b.z);
      W.wheel.rotation.set(0, this.heading, this.lean);
      mg.position.set(b.x - sl * ch * R, b.y + R + cl * R - 0.03, b.z + sl * sh * R);
      this.mouse.roll = this.lean;
    } else {
      mg.position.set(b.x, b.y, b.z);
      this.mouse.roll = 0;
    }
  }

  /** Haptic feedback on phones that support it. */
  haptic(p: number | number[]) {
    if (!this.input.touch || typeof navigator === 'undefined' || !navigator.vibrate) return;
    try {
      navigator.vibrate(p);
    } catch {
      /* unsupported */
    }
  }

  say(text: string | string[]) {
    const arr = Array.isArray(text) ? text : [text];
    for (const t of arr) this.lines.push({ text: t, dur: Math.max(2.4, t.length * 0.07) });
    if (this.lines.length > 4) this.lines.splice(0, this.lines.length - 4);
  }

  tickCommon(dt: number) {
    const W = this.world;
    const b = this.body;
    const m = this.mouse;
    if (this.chapter === 1) {
      W.update(dt, this.t);
      if (W.flickered) {
        W.flickered = false;
        this.sfx.buzz();
      }
    } else if (this.chapter === 2) this.kit.update(dt, this.t);
    else if (this.chapter === 3) this.g3.tickCommon(dt);
    else this.c4.tickCommon(dt);

    // subtitles
    this.lineT -= dt;
    if (this.lineT <= 0) {
      const next = this.lines.shift();
      if (next) {
        this.lineT = next.dur;
        this.set({ subtitle: next.text });
        if (this.state !== 'intro') this.sfx.squeak(0.95 + Math.random() * 0.25);
      } else if (this.hud.subtitle) this.set({ subtitle: '' });
    }
    if (this.tipT > 0) {
      this.tipT -= dt;
      if (this.tipT <= 0) this.set({ tip: '' });
    }
    this.set({ sniffCd: Math.round((this.sniffCd / SNIFF_CD) * 10) / 10 });

    // smoothed animation channels
    const turn = angDiff(this.heading, this.lastHeading) / Math.max(dt, 0.001);
    this.lastHeading = this.heading;
    this.turnS += (turn - this.turnS) * (1 - Math.exp(-dt * 8));
    m.turn = this.turnS;
    if (this.state !== 'opening') {
      this.digS += ((this.searching ? 1 : 0) - this.digS) * (1 - Math.exp(-dt * 12));
      m.dig = this.digS;
    }
    this.sniffT = Math.max(0, this.sniffT - dt);
    m.sniff += ((this.sniffT > 0 ? 1 : 0) - m.sniff) * (1 - Math.exp(-dt * 10));
    m.update(dt, this.t);

    // scent wisps
    if (this.scentT > 0) {
      this.scentT -= dt;
      this.scentAcc += dt;
      const tg = this.scentTarget();
      const tx = tg.x;
      const tz = tg.z;
      const dx = tx - b.x;
      const dz = tz - b.z;
      const d = Math.hypot(dx, dz) || 1;
      while (this.scentAcc > 0.045) {
        this.scentAcc -= 0.045;
        const sp = 2.6 + Math.random() * 2.2;
        const j = 0.9;
        const y = m.group.position.y + 0.3;
        this.scent.emit(
          b.x + Math.sin(this.heading) * 0.45, y, b.z + Math.cos(this.heading) * 0.45,
          (dx / d) * sp + (Math.random() - 0.5) * j, 0.15 + Math.random() * 0.5 + clamp((tg.y - y) / d, -0.5, 1.6) * sp * 0.7, (dz / d) * sp + (Math.random() - 0.5) * j,
          1.5 + Math.random() * 0.6, 0.55, 0.42, 0.14,
        );
      }
    }
    this.scent.update(dt);
    this.sparks.update(dt);

    if (this.chapter === 1) {
      this.tickBall(dt);
      this.tickDebris(dt);
      this.tickDrip(dt);
    }

    // contact shadow + personal "night vision" light
    const gy = this.state === 'ride' || this.state === 'ending' ? b.y : groundAt(b, this.cols, 0.02);
    const hAbove = Math.max(0, m.group.position.y - gy - (this.state === 'ride' ? 2 * WHEEL_R : 0));
    const riding = this.state === 'ride' || this.state === 'ending';
    const bs = (riding ? 1.5 : 1.15) * (1 + hAbove * 0.25) * m.group.scale.x;
    this.blob.position.set(b.x, gy + 0.025, b.z);
    this.blob.scale.set(bs * 0.9, bs * 1.5, 1);
    this.blob.rotation.z = this.heading;
    (this.blob.material as THREE.MeshBasicMaterial).opacity = (this.quality === 'high' ? 0.4 : 0.62) * clamp(1 - hAbove / 3, 0.15, 1);
    this.pLight.position.set(b.x, m.group.position.y + 1.4, b.z);

    // static shadow maps get refreshed only when something actually moved
    if (this.shadowDirty > 0) {
      this.shadowDirty--;
      W.bulbLight.shadow.needsUpdate = true;
      W.moonLight.shadow.needsUpdate = true;
      this.kit.sun.shadow.needsUpdate = true;
    }

    this.shake = Math.max(0, this.shake - dt * 1.6);
    if (this.shake > 0 && !this.freeCam) {
      this.camera.position.x += (Math.random() - 0.5) * this.shake * 0.5;
      this.camera.position.y += (Math.random() - 0.5) * this.shake * 0.5;
    }
    if (this.chapter <= 2) (this.chapter === 1 ? this.dust : this.dustK).update(this.t, this.camera.position, this.chapter === 1 ? W.bulbLevel : 0, this.renderer.getPixelRatio());
    const fd = Math.hypot(b.x - W.firePos.x, b.z - W.firePos.z);
    const rollSp = this.state === 'ride' && this.grounded ? Math.hypot(this.vx, this.vz) : 0;
    this.sfx.update(dt, rollSp, this.chapter === 1 ? clamp(1 - fd / 16, 0, 1) : 0, this.state !== 'title');
  }

  /** A baseball you can nose around the room — round, but hopeless as a ride. */
  tickBall(dt: number) {
    const W = this.world;
    const bb = this.ballBody;
    const o = W.ball;
    const v = this.ballV;
    bb.x = o.position.x;
    bb.y = o.position.y - bb.r;
    bb.z = o.position.z;
    const b = this.body;
    const dx = bb.x - b.x;
    const dz = bb.z - b.z;
    const d = Math.hypot(dx, dz);
    const playing = this.state === 'foot' || this.state === 'ride';
    if (playing && d < bb.r + b.r && b.y < bb.y + 0.74 && b.y + b.h > bb.y) {
      const nx = dx / (d || 1);
      const nz = dz / (d || 1);
      const push = Math.max(0, this.vx * nx + this.vz * nz) * 1.25 + 1.2;
      v.x = nx * push;
      v.z = nz * push;
      bb.x = b.x + nx * (bb.r + b.r);
      bb.z = b.z + nz * (bb.r + b.r);
      if (!this.ballSaid && this.state === 'foot') {
        this.ballSaid = true;
        this.say('A ball! …It rolls away before I can hop on.');
      }
    }
    const sp = Math.hypot(v.x, v.z);
    if (sp < 0.02 && Math.abs(v.y) < 0.02 && o.position.y - bb.r <= groundAt(bb, this.cols, 0.02) + 0.001) return;
    v.y -= GRAV * dt;
    bb.x += v.x * dt;
    bb.z += v.z * dt;
    const h: Hit = { nx: 0, nz: 0, col: null };
    let hitWall = collide(bb, this.cols, 0.05, h);
    if (bb.x < this.room.x0 + bb.r) { bb.x = this.room.x0 + bb.r; h.nx = 1; h.nz = 0; hitWall = true; }
    if (bb.x > this.room.x1 - bb.r) { bb.x = this.room.x1 - bb.r; h.nx = -1; h.nz = 0; hitWall = true; }
    if (bb.z < this.room.z0 + bb.r) { bb.z = this.room.z0 + bb.r; h.nx = 0; h.nz = 1; hitWall = true; }
    if (bb.z > this.room.z1 - bb.r) { bb.z = this.room.z1 - bb.r; h.nx = 0; h.nz = -1; hitWall = true; }
    if (hitWall) {
      const vn = v.x * h.nx + v.z * h.nz;
      if (vn < 0) {
        v.x -= 1.5 * vn * h.nx;
        v.z -= 1.5 * vn * h.nz;
      }
    }
    const yPrev = bb.y;
    bb.y += v.y * dt;
    const g = groundAt(bb, this.cols, Math.max(0.02, yPrev - bb.y + 0.02));
    if (bb.y <= g) {
      bb.y = g;
      if (v.y < -3) this.sfx.land(-v.y * 0.5);
      v.y = v.y < -2 ? -v.y * 0.4 : 0;
      const fr = Math.exp(-0.9 * dt);
      v.x *= fr;
      v.z *= fr;
    }
    if (sp > 0.05) {
      this.v1.set(v.z, 0, -v.x).normalize();
      o.rotateOnWorldAxis(this.v1, (sp * dt) / bb.r);
    }
    o.position.set(bb.x, bb.y + bb.r, bb.z);
    if (this.quality === 'high' || sp > 0.3) this.shadowDirty = Math.max(this.shadowDirty, 1);
  }

  tickDebris(dt: number) {
    if (!this.debris.length) return;
    let moving = false;
    for (const d of this.debris) {
      if (d.rest) continue;
      moving = true;
      d.v.y -= GRAV * dt;
      const p = d.o.position;
      p.addScaledVector(d.v, dt);
      d.o.rotateOnWorldAxis(d.axis, d.spin * dt);
      if (p.y < 0.62) {
        p.y = 0.62;
        if (d.v.y < -3) this.sfx.clank();
        d.v.y = d.v.y < -2.5 ? -d.v.y * 0.35 : 0;
        d.v.x *= 0.8;
        d.v.z *= 0.8;
        d.spin *= 0.7;
        if (d.v.lengthSq() < 0.3) {
          d.rest = true;
          // come to rest lying on its side
          d.o.rotation.set(Math.PI / 2, Math.random() * 6.28, 0);
        }
      }
      if (p.x > this.room.x1 - 0.8) { p.x = this.room.x1 - 0.8; d.v.x = -Math.abs(d.v.x) * 0.5; }
      if (p.x < this.room.x0 + 0.8) { p.x = this.room.x0 + 0.8; d.v.x = Math.abs(d.v.x) * 0.5; }
      if (p.z > this.room.z1 - 0.8) { p.z = this.room.z1 - 0.8; d.v.z = -Math.abs(d.v.z) * 0.5; }
      if (p.z < this.room.z0 + 0.8) { p.z = this.room.z0 + 0.8; d.v.z = Math.abs(d.v.z) * 0.5; }
    }
    if (moving) this.shadowDirty = Math.max(this.shadowDirty, 2);
  }

  tickDrip(dt: number) {
    const W = this.world;
    const drop = W.drop;
    if (drop.visible) {
      this.dropV += GRAV * dt;
      drop.position.y -= this.dropV * dt;
      if (drop.position.y <= 0.05) {
        drop.visible = false;
        this.rippleT = 0;
        const d = Math.hypot(this.body.x - W.puddle.x, this.body.z - W.puddle.z);
        if (d < 26 && this.state !== 'title') this.sfx.drip();
        for (let i = 0; i < 4; i++) this.sparks.emit(W.puddle.x, 0.08, W.puddle.z, (Math.random() - 0.5) * 1.6, 1.4 + Math.random(), (Math.random() - 0.5) * 1.6, 0.35, 0.25, 0.32, 0.45);
      }
    } else {
      this.dripT -= dt;
      if (this.dripT <= 0) {
        this.dripT = 2.2 + Math.random() * 3.5;
        drop.visible = true;
        drop.position.set(W.puddle.x, W.dripY, W.puddle.z);
        this.dropV = 0;
      }
    }
    if (this.rippleT < 1.2) {
      this.rippleT += dt;
      const u = this.rippleT / 1.2;
      W.ripple.scale.setScalar(0.2 + u * 1.9);
      (W.ripple.material as THREE.MeshBasicMaterial).opacity = 0.35 * (1 - u);
    }
  }

  updateCamera(dt: number, distOverride?: number, tx?: number, tz?: number) {
    const b = this.body;
    const riding = this.state === 'ride' || this.state === 'ending';
    const ty = this.mouse.group.position.y + (riding ? 0.5 : 0.45);
    const k = 1 - Math.exp(-dt * 12);
    this.camTarget.x += ((tx ?? b.x) - this.camTarget.x) * (tx === undefined ? 1 : k);
    this.camTarget.z += ((tz ?? b.z) - this.camTarget.z) * (tz === undefined ? 1 : k);
    this.camTarget.y += (ty - this.camTarget.y) * k;
    const want = (distOverride ?? (riding ? (this.chapter === 3 ? 5 : 3.7) : this.chapter === 2 ? 2.7 : this.chapter === 3 ? 3 : 2.2)) * this.zoom;
    const cp = Math.cos(this.camPitch);
    const dx = Math.sin(this.camYaw) * cp;
    const dy = Math.sin(this.camPitch);
    const dz = Math.cos(this.camYaw) * cp;
    const t = this.camTarget;
    const free = rayHit(t.x, t.y, t.z, dx, dy, dz, want + 0.4, this.cols) - 0.35;
    const d = clamp(free, 0.6, want);
    this.camDist = d < this.camDist ? d : this.camDist + (d - this.camDist) * (1 - Math.exp(-dt * 4));
    const c = this.camera.position;
    c.set(t.x + dx * this.camDist, t.y + dy * this.camDist, t.z + dz * this.camDist);
    c.x = clamp(c.x, this.room.x0 + 0.35, this.room.x1 - 0.35);
    c.z = clamp(c.z, this.room.z0 + 0.35, this.room.z1 - 0.35);
    c.y = clamp(c.y, 0.22, this.room.h - 2.6);
    this.v1.copy(t).y += 0.15;
    this.camera.lookAt(this.v1);
  }

  // ================================================================== chapter 2: the kitchen
  get cols(): Collider[] {
    return this.chapter === 1 ? this.world.cols : this.chapter === 2 ? this.kit.cols : this.chapter === 3 ? this.g3.garden.cols : this.house.cols;
  }
  get room() {
    return this.chapter === 1 ? ROOM : this.chapter === 2 ? KROOM : this.chapter === 3 ? GROOM : HROOM;
  }
  get scene(): THREE.Scene {
    return this.chapter === 1 ? this.world.scene : this.chapter === 2 ? this.kit.scene : this.chapter === 3 ? this.g3.garden.scene : this.house.scene;
  }
  get pLight(): THREE.PointLight {
    return this.chapter === 1 ? this.world.playerLight : this.chapter === 2 ? this.kit.playerLight : this.chapter === 3 ? this.g3.garden.playerLight : this.house.playerLight;
  }

  enterChapter(n: number) {
    this.chapter = n;
    this.scene.add(this.mouse.group, this.scent.points, this.sparks.points, this.blob);
    this.sfx.setMode(n === 3 ? 2 : n === 4 ? 3 : n - 1);
    this.camera.far = n === 3 ? 420 : n === 4 ? 220 : 150;
    this.camera.updateProjectionMatrix();
    this.backWheel.visible = false;
    this.mouse.climb = 0;
    this.mantleT = this.respawnT = 0;
    this.shadowDirty = 3;
    this.set({ chapter: n, blink: 0, card: '' });
  }

  scentTarget(): { x: number; y: number; z: number } {
    if (this.chapter === 1) {
      const W = this.world;
      const t = this.state === 'ride' ? W.exit : W.spot;
      return { x: t.x, y: this.mouse.group.position.y + 0.3, z: t.z };
    }
    if (this.chapter === 4) return this.c4.scentTarget();
    if (this.chapter === 3) return this.g3.scentTarget();
    if (this.chapter === 4) return this.c4.scentTarget();
    const K = this.kit;
    return K.cps[this.cp + 1] ?? { x: (K.goal.x0 + K.goal.x1) / 2, y: K.goal.y, z: K.goal.z - 0.4 };
  }

  beginGarden(from: 'menu' | 'kitchen' = 'menu') {
    this.entryFrom = from;
    this.enterChapter(3);
    this.g3.begin();
    this.paused = false;
    this.sfx.start();
    this.sfx.suspend(false);
    this.set({ phase: 'intro', paused: false });
  }

  /** Chapter four: the whole house. Stage the gallery first, then hand over. */
  beginHouse(from: 'menu' | 'garden' = 'menu') {
    this.entryFrom = from;
    this.c4.seedEndings(this.journeyEndings);
    this.c4.begin();
    this.paused = false;
    this.sfx.start();
    this.sfx.suspend(false);
  }

  beginKitchen(from: 'menu' | 'basement' = 'menu') {
    const K = this.kit;
    this.entryFrom = from;
    this.enterChapter(2);
    K.resetProps();
    const b = this.body;
    b.x = K.hole.x - 1.4;
    b.y = 0;
    b.z = K.hole.z;
    b.r = 0.3;
    b.h = 0.4;
    this.vx = this.vy = this.vz = 0;
    this.heading = this.lastHeading = Math.PI / 2;
    this.grounded = true;
    this.cp = -1;
    this.crumbN = 0;
    this.toastT = this.toastCool = 0;
    this.toastSaid = this.bowlSaid = this.plateSaid = this.catSaid = false;
    this.searching = null;
    this.lines = [];
    this.lineT = 0;
    this.playTime = this.nagT = this.sniffCd = this.lean = this.turnS = this.airPeak = this.airCtl = this.lock = 0;
    const m = this.mouse;
    m.curl = 0;
    m.eyes = 1;
    m.ride = 1;
    m.dig = m.sniff = m.stretch = m.shake = m.lookYaw = 0;
    m.group.scale.setScalar(1);
    K.wheel.visible = true;
    this.paused = false;
    this.sfx.start();
    this.sfx.suspend(false);
    this.state = 'kintro';
    this.stateT = 0;
    this.camYaw = -Math.PI / 2;
    this.camPitch = 0.52;
    this.camDist = 2.7;
    this.set({
      phase: 'intro', bars: true, paused: false, fade: 0, objective: '', subtitle: '', prompt: '', tip: '', riding: false,
      time: 0, sniffCd: 0, crumbs: 0, crumbsTotal: K.crumbs.length, card: 'kitchen',
    });
  }

  /** Cut-scene: bursting out of the skirting board into the morning light. */
  tickKIntro(dt: number) {
    const T = this.stateT - 1.3; // the chapter card covers the first moments
    const K = this.kit;
    const b = this.body;
    const m = this.mouse;
    const R = WHEEL_R;
    const say = (at: number, text: string) => {
      if (T >= at && T - dt < at) this.say(text);
    };
    if (T >= 0.1 && T - dt < 0.1) this.set({ card: '' });
    const tr = clamp(T / 2.4, 0, 1);
    const x = K.hole.x - 1.4 + ease(tr) * 5;
    const sp = T < 2.4 ? (5 * 6 * tr * (1 - tr)) / 2.4 : 0;
    K.wheelSpin.rotation.x += (sp * dt) / R;
    m.speed = sp;
    m.gait += sp * dt * 9;
    say(1.3, '…Sunlight!');
    say(3.2, 'A kitchen! And that window up there is open.');
    say(6.0, 'The wheel can’t climb. I’ll carry it.');
    const off = ease((T - 5.9) / 0.7);
    b.x = x + off * 1.1;
    b.y = 0;
    b.z = K.hole.z;
    this.heading = Math.PI / 2;
    K.wheel.position.set(x, R, K.hole.z);
    K.wheel.rotation.set(0, Math.PI / 2, 0);
    m.ride = 1 - off;
    m.grounded = off <= 0 || off >= 1;
    m.vy = off > 0 && off < 1 ? (0.5 - off) * 8 : 0;
    m.group.position.set(b.x, (2 * R - 0.03) * (1 - off) + Math.sin(off * Math.PI) * 0.7, b.z);
    m.group.rotation.y = this.heading;
    if (T >= 6.8 && K.wheel.visible) this.strapWheel();

    // three shots: the hole, the window, then down behind the mouse
    const cam = this.camera;
    const look = this.v2;
    if (T < 2.7) {
      cam.position.set(-12.6 - T * 0.25, 1.0, 13.4);
      look.set(-17.6 + T * 0.3, 0.75, 10);
    } else {
      const v = ease((T - 2.7) / 2.6);
      cam.position.set(-19, 1.6 + v * 1.5, 12.9);
      look.set(-16.4, 0.9, 10).lerp(this.v1.set(9, 15.5, -15), v);
      const w = ease((T - 5.9) / (KINTRO_LEN - 1.3 - 5.9));
      if (w > 0) {
        this.camTarget.set(b.x, 0.45, b.z);
        const cp = Math.cos(this.camPitch);
        this.v1.set(b.x + Math.sin(this.camYaw) * cp * this.camDist, 0.45 + Math.sin(this.camPitch) * this.camDist, b.z + Math.cos(this.camYaw) * cp * this.camDist);
        cam.position.lerp(this.v1, w);
        look.lerp(this.v1.set(b.x, 0.6, b.z), w);
      }
    }
    cam.lookAt(look);

    if (this.stateT >= KINTRO_LEN) {
      if (K.wheel.visible) this.strapWheel();
      b.x = K.hole.x + 4.7;
      m.ride = 0;
      m.grounded = true;
      this.state = 'foot';
      this.stateT = 0;
      this.set({
        phase: 'play', bars: false, card: '', objective: 'Climb up to the open window',
        tip: this.input.touch ? 'Jump at a ledge to grab it · jump again against a wall to kick off' : 'Jump at a ledge to grab it · Space again against a wall to kick off · Q to sniff out the route',
      });
      this.tipT = 9;
    }
  }

  strapWheel() {
    const K = this.kit;
    K.wheel.visible = false;
    this.backWheel.visible = true;
    this.sfx.squeak(1.3);
    this.shadowDirty = 2;
    const p = this.mouse.group.position;
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * 6.28;
      this.sparks.emit(p.x + Math.cos(a) * 0.3, p.y + 0.4, p.z + Math.sin(a) * 0.3, Math.cos(a), 1 + Math.random(), Math.sin(a), 0.5, 1, 0.8, 0.35);
    }
  }

  /** Per-frame kitchen rules: crumbs, checkpoints, the toaster, hot plates and the way out. */
  tickKitchen(dt: number) {
    const K = this.kit;
    const b = this.body;
    this.toastCool -= dt;
    if (this.hud.prompt) this.set({ prompt: '' });

    for (let i = 0; i < K.crumbs.length; i++) {
      const c = K.crumbs[i];
      if (c.got) continue;
      const dy = c.y - (b.y + 0.3);
      if (Math.abs(dy) > 0.95 || Math.hypot(c.x - b.x, c.z - b.z) > 0.72) continue;
      K.collect(i);
      this.crumbN++;
      this.sfx.crumb(this.crumbN);
      this.haptic(12);
      this.set({ crumbs: this.crumbN });
      for (let k = 0; k < 8; k++) {
        const a = Math.random() * 6.28;
        this.sparks.emit(c.x, c.y, c.z, Math.cos(a) * 1.5, 1.2 + Math.random() * 1.5, Math.sin(a) * 1.5, 0.5, 1, 0.78, 0.3);
      }
      if (this.crumbN === K.crumbs.length) this.say('Every last crumb. Delicious!');
    }

    if (!this.grounded) {
      this.toastT = 0;
      return;
    }
    for (let i = this.cp + 1; i < K.cps.length; i++) {
      const c = K.cps[i];
      if (Math.abs(b.y - c.y) > 0.5 || Math.hypot(b.x - c.x, b.z - c.z) > c.r) continue;
      this.cp = i;
      this.sfx.checkpoint();
      this.haptic(20);
      this.set({ tip: 'Checkpoint · ' + c.name });
      this.tipT = 2.6;
      if (i === 0) this.say('Made it! Now… across to the worktop.');
      if (i === 3) this.say('A toaster. I wonder what happens if I stand on it…');
      if (i === 4) this.say(['What a view! Along the shelves to the window.', 'And a crumb up on the fridge… a kick off the wall might reach it.']);
    }

    // hot plates
    for (const p of K.plates) {
      const d = Math.hypot(b.x - p.x, b.z - p.z);
      if (!this.plateSaid && d < 4.2 && Math.abs(b.y - p.y) < 0.5) {
        this.plateSaid = true;
        this.say(['Hot plates! They glow, then go dark…', 'Cross when they’re dark, or tiptoe along the edge.']);
      }
      if (p.hot && d < p.r + 0.2 && Math.abs(b.y - p.y) < 0.3) {
        this.startRespawn('burn');
        return;
      }
    }

    // the toaster launches whoever stands on it
    const t = K.toaster;
    if (Math.abs(b.y - t.y) < 0.12 && Math.abs(b.x - t.x) < t.hw && Math.abs(b.z - t.z) < t.hd) {
      this.toastT += dt;
      if (this.toastT > 0.45 && this.toastCool <= 0) {
        const flight = 0.8;
        this.vy = 23;
        this.vx = (clamp(b.x, t.x - 1.9, t.x + 2.6) - b.x) / flight;
        this.vz = (t.z - 2.0 - b.z) / flight;
        this.grounded = false;
        this.coyote = 0;
        this.airCtl = flight;
        this.airAcc = 0;
        this.toastCool = 1.4;
        this.toastT = 0;
        this.shake = 0.15;
        K.pop();
        this.sfx.pop();
        this.haptic([30, 20, 60]);
        for (let k = 0; k < 10; k++) this.sparks.emit(b.x + (Math.random() - 0.5), b.y, b.z + (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 2, 2 + Math.random() * 3, (Math.random() - 0.5) * 2, 0.6, 0.9, 0.7, 0.4);
        if (!this.toastSaid) {
          this.toastSaid = true;
          this.say('WHEEEEEE!');
        }
      }
    } else this.toastT = 0;

    if (!this.bowlSaid && Math.hypot(b.x - K.bowl.x, b.z - K.bowl.z) < 3.4 && b.y < 1) {
      this.bowlSaid = true;
      this.say(['A cat’s bowl…', 'Let’s not hang about down here.']);
    }
    if (!this.catSaid && this.cp >= 4 && b.x < -11.5) {
      this.catSaid = true;
      this.say('EEK— oh. It’s only a statue. …Isn’t it?');
    }

    const g = K.goal;
    if (b.y > g.y - 0.2 && b.x > g.x0 && b.x < g.x1 && b.z < g.z) {
      this.state = 'kending';
      this.stateT = 0;
      this.vx = this.vy = this.vz = 0;
      this.lines = [];
      this.sfx.win();
      this.haptic([20, 40, 20, 40, 80]);
      this.set({ tip: '', bars: true, subtitle: '' });
      this.say('Fresh air! Hold on tight, wheel!');
    }
  }

  startMantle() {
    const b = this.body;
    this.mantleT = MANTLE_T;
    this.mantleFrom.set(b.x, b.y, b.z);
    this.mantleTo.set(this.ledge.x, this.ledge.y, this.ledge.z);
    this.heading = Math.atan2(this.ledge.x - b.x, this.ledge.z - b.z);
    this.vx = this.vy = this.vz = 0;
    this.sfx.mantle();
  }

  tickMantle(dt: number) {
    const b = this.body;
    const m = this.mouse;
    const inp = this.input;
    this.camYaw -= inp.lookDX * this.sens;
    this.camPitch = clamp(this.camPitch + inp.lookDY * this.sens, -0.1, 1.3);
    this.mantleT -= dt;
    const u = clamp(1 - this.mantleT / MANTLE_T, 0, 1);
    const f = this.mantleFrom;
    const to = this.mantleTo;
    const uy = ease(Math.min(1, u * 1.5));
    const uh = ease(Math.max(0, (u - 0.3) / 0.7));
    b.x = f.x + (to.x - f.x) * uh;
    b.z = f.z + (to.z - f.z) * uh;
    b.y = f.y + (to.y - f.y) * uy;
    m.climb = Math.sin(u * Math.PI);
    m.grounded = true;
    m.speed = 3;
    m.gait += dt * 30;
    if (this.mantleT <= 0) {
      b.x = to.x;
      b.y = to.y;
      b.z = to.z;
      m.climb = 0;
      this.grounded = true;
      this.airPeak = b.y;
      this.coyote = 0.1;
      this.vx = Math.sin(this.heading) * 2.5;
      this.vz = Math.cos(this.heading) * 2.5;
    }
    this.placeMouse();
    this.updateCamera(dt);
  }

  startRespawn(kind: 'fall' | 'burn') {
    if (this.respawnT > 0 || this.cp < 0) return;
    this.respawnT = 0.8;
    this.respawnDone = false;
    this.lines = [];
    if (kind === 'burn') {
      this.sfx.sizzle();
      this.say('YEOWCH! Hot, hot, hot!');
      this.shake = 0.3;
    } else {
      this.sfx.thud(3);
      this.say('Oof… Let me try that again.');
      this.shake = 0.2;
    }
    this.haptic(60);
    this.mouse.shake = 1;
    this.set({ blink: 1 });
  }

  tickRespawn(dt: number) {
    const b = this.body;
    this.respawnT -= dt;
    this.vx = this.vy = this.vz = 0;
    if (!this.respawnDone && this.respawnT < 0.45) {
      const c = this.kit.cps[this.cp];
      this.respawnDone = true;
      b.x = c.x;
      b.y = c.y;
      b.z = c.z;
      this.grounded = true;
      this.airPeak = b.y;
      this.camYaw = c.yaw;
      this.camPitch = 0.52;
      this.heading = this.lastHeading = c.yaw + Math.PI;
      this.camTarget.set(b.x, b.y + 0.45, b.z);
      this.mouse.shake = 0;
      this.mouse.speed = 0;
      this.set({ blink: 0 });
    }
    if (this.respawnT <= 0) this.mouse.shake = 0;
    this.placeMouse();
    this.updateCamera(dt);
  }

  /** Cut-scene: back on the wheel and out through the open window. */
  tickKEnding(dt: number) {
    const T = this.stateT;
    const K = this.kit;
    const b = this.body;
    const m = this.mouse;
    const R = WHEEL_R;
    const on = ease(T / 0.7);
    this.heading = turnTo(this.heading, Math.PI, dt * 7);
    b.x += ((K.goal.x0 + K.goal.x1) / 2 - b.x) * Math.min(1, dt * 4);
    if (T > 0.9) {
      const v = Math.min(5, (T - 0.9) * 6);
      b.z -= v * dt;
      K.wheelSpin.rotation.x += (v * dt) / R;
      m.speed = v;
      m.gait += dt * v * 8;
    } else m.speed = 0;
    K.wheel.visible = true;
    this.backWheel.visible = false;
    K.wheel.position.set(b.x, b.y + R, b.z);
    K.wheel.rotation.set(0, this.heading, 0);
    m.ride = on;
    m.grounded = true;
    m.group.position.set(b.x, b.y + (2 * R - 0.03) * on + Math.sin(on * Math.PI) * 0.5, b.z);
    m.group.rotation.y = this.heading;
    this.updateCamera(dt);
    if (T >= 1.2 && T - dt < 1.2) this.set({ fade: 1 });
    if (T > 3) {
      this.state = 'end';
      this.set({ phase: 'end', time: this.playTime, bars: false });
    }
  }

  // ------------------------------------------------------------------ debug hooks (used for automated screenshots)
  dbgCam(p: [number, number, number] | null, l?: [number, number, number]) {
    this.freeCam = p && l ? { p: new THREE.Vector3(...p), l: new THREE.Vector3(...l) } : null;
  }
  dbgAmbient(v: number) {
    (this.chapter === 1 ? this.world.hemi : this.kit.hemi).intensity = v;
  }
  dbgKitchen() {
    this.beginKitchen();
    this.stateT = KINTRO_LEN;
  }
  dbgGarden() {
    this.beginGarden();
    this.stateT = GINTRO_LEN;
  }
  dbgAffection(n: number) { this.c4.dbgAffection(n); }
  dbgFat(n: number) { this.c4.dbgFat(n); }
  dbgCrowns(n: number) { this.c4.dbgCrowns(n); }
  dbgEnd(id: string) { this.c4.dbgEnd(id); }
  dbgDefeat(id: string) { this.c4.dbgDefeat(id); }
  dbgMission(id: string) { this.c4.dbgMission(id); }
  dbgSolve(id: string) { this.c4.dbgSolve(id); }
  dbgMap(open: boolean) { this.c4.toggleMap(open); }
  chooseEnding(id: string) { this.c4.chooseEnding(id as 'pet' | 'human' | 'king' | 'colony'); }
  pickChoice(id: string) { this.c4.pickChoice(id); }
  toggleMap() { this.c4.toggleMap(); }
  selectDistrict(id: string | null) { this.c4.selectDistrict(id); }
  mapClick(u: number, v: number) { this.c4.mapClick(u, v); }
  dbgInvuln = false;
  dbgHuman(z: number) { this.c4.dbgHuman(z); }
  dbgCat(n: number) { this.c4.dbgCat(n); }
  dbgEnding(id: string) { this.c4.dbgEnding(id); }
  dbgRevealAll() { this.c4.dbgRevealAll(); }
  dbgHouse() {
    this.beginHouse('menu');
    this.stateT = 6.4;
  }
  dbgTeleport(x: number, z: number, y = 0, heading?: number, camYaw?: number, camPitch?: number) {
    this.body.x = x;
    this.body.z = z;
    this.body.y = y;
    this.vx = this.vy = this.vz = 0;
    if (heading !== undefined) this.heading = this.lastHeading = heading;
    if (camYaw !== undefined) this.camYaw = camYaw;
    if (camPitch !== undefined) this.camPitch = camPitch;
  }
  dbgSpot(i: number) {
    this.world.placeCheese(i);
    this.shadowDirty = 3;
  }
  dbgOpen() {
    const s = this.world.spot;
    this.dbgTeleport(s.ox, s.oz, 0);
    this.startOpening();
  }
  dbgPose(o: Record<string, number>) {
    Object.assign(this.mouse, o);
  }
  dbgInfo() {
    const b = this.body;
    return { state: this.state, x: b.x, y: b.y, z: b.z, heading: this.heading, sp: Math.hypot(this.vx, this.vz), res: this.resScale, spot: this.world.spot, smashed: this.smashed, chapter: this.chapter, cp: this.cp, crumbs: this.crumbN, grounded: this.grounded, vy: this.vy };
  }
}
