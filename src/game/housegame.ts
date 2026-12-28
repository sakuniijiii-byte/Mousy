import * as THREE from 'three';
import type { Host } from './chapter3';
import type { House, Interact, RulerBody } from './house';
import { AFFECTION_STEPS, COLONY, CRUMBS_FOR_PIP, DISTRICTS, ENDINGS, FINALE_AFFECTION, FINALE_CROWNS, MISSIONS } from './story';
import { WHEEL_R } from './world';
import { collide, type Body, type Hit } from './physics';
import { HouseCinematic } from './cutscene';

const HINT_LEN = 5.9;
const clamp = THREE.MathUtils.clamp;
const ease = (x: number) => {
  const t = clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
};
const HINT_MOUNT = 'Hop on the wheel';
const HINT_DISMOUNT = 'Hop off the wheel';
const WARM_LIGHT = new THREE.Color(0xfff0d8);

/** Puzzle solution rules. Every one is readable in the world rather than arbitrary. */
const SOLVE: Record<string, { target: number[]; steps: number; order?: boolean; text: string }> = {
  // each wheel has four positions; the red markers must read up / down / up
  valves: { target: [0, 2, 0], steps: 4, text: 'The three valve wheels click into place. Warm light floods the colony nook.' },
  // each jar belongs on the ring printed in its own colour
  jars: { target: [0, 1, 2], steps: 3, text: 'The jars settle on their matching rings. A hidden pantry latch snaps open!' },
  // the wall clock above the mantel reads 2 : 0 : 2
  dials: { target: [2, 0, 2], steps: 4, text: 'The clock chimes softly. Behind the mantel, a tiny brass key glints.' },
  // cookbooks, then poetry, then letters — the book titles on the desk are the clue
  candles: { target: [1, 2, 0], steps: 3, order: true, text: 'The last candle flares gold. Quill’s notes finally make sense.' },
  // the buttons are numbered under the bed: left, right, middle
  buttons: { target: [0, 2, 1], steps: 3, order: true, text: 'Three soft clicks. A secret drawer slides open without waking the cat.' },
  // smallest gear to largest, whatever order they sit in
  gears: { target: [1, 0, 2], steps: 3, order: true, text: 'The gears mesh. The old clockwork chest ticks back to life.' },
};

/** Safe place to stand when the mouse runs out of hearts. */
const SAFE: Record<string, [number, number]> = {
  cellar: [-12, 6], kitchen: [40, -4], living: [-12, -52], study: [40, -46], bedroom: [-16, -108], attic: [40, -104],
};

export class HouseGame {
  private affection = 0;
  private crowns = 0;
  private crumbs = 0;
  private eaten = 0;
  private selected: string | null = null;
  private inv = 0;
  private hitCd = 0;
  private lastRam = 0;
  private ramPeak = 0;
  private ramFresh = 0;
  private fat = 0;
  private visited = new Set<string>(['cellar']);
  private missions: Record<string, boolean> = {};
  private solved = new Set<string>();
  private endings = new Set<string>();
  private journal: string[] = [];
  private affectionShown = 0;
  private humanAlert = 0;
  private humanOn = false;
  private humanCD = 16;
  private humanSaid = false;
  private cut: HouseCinematic | null = null;
  private catLinked = false;
  private cineReplay = false;
  private blinkT = 0;
  private huntCd = 0;
  private catWake = 0;
  private catCD = 12;
  private finaleSaid = false;
  private roundedSaid = false;
  private scoldedT = 0;
  private heroBody: Body = { x: 0, y: 0, z: 0, r: 1.1, h: 1.4 };
  private heroHit: Hit = { nx: 0, nz: 0, col: null };
  private wheelAt = new THREE.Vector3();
  private wheelHint = false;
  private bannerT = 0;

  constructor(private g: Host, private house: House) {}

  /** Remember endings found in earlier sessions so the gallery stays whole. */
  seedEndings(ids: string[]): void {
    for (const id of ids) if (ENDINGS[id]) this.endings.add(id);
    this.g.set({ endings: [...this.endings] });
  }

  // ------------------------------------------------------------------ setup
  begin(): void {
    const g = this.g;
    const H = this.house;
    H.resetProps();
    this.cut = null;
    this.cineReplay = false;
    this.unstage();
    this.visited = new Set(['cellar']);
    this.solved.clear();
    this.missions = {};
    this.letterRead = false;
    this.journal = [];
    this.wheelHint = false;
    this.finaleSaid = false;
    this.roundedSaid = false;
    this.scoldedT = 0;
    this.rulersDefeated.length = 0;
    this.affection = this.crowns = this.crumbs = this.fat = this.eaten = 0;
    this.affectionShown = 0;
    this.humanAlert = 0;
    this.humanOn = false;
    this.humanSaid = false;
    this.humanCD = 16;
    this.catWake = 0;
    this.catCD = 12;
    this.catLinked = false;
    this.huntCd = 0;
    this.inv = 0;
    this.hitCd = 0;
    this.lastRam = 0;
    this.ramPeak = 0;
    this.ramFresh = 0;
    this.bannerT = 0;
    this.blinkT = 0;
    this.damage = 5;
    this.shots.forEach((s) => {
      s.life = 0;
      s.m.visible = false;
    });
    g.enterChapter(4);
    g.playTime = 0;
    const b = g.body;
    b.x = -14;
    b.y = 0;
    b.z = -3;
    b.r = 0.45;
    b.h = 1.3;
    g.vx = g.vy = g.vz = 0;
    g.heading = g.lastHeading = 0;
    g.grounded = true;
    g.lean = 0;
    g.turnS = 0;
    g.camYaw = Math.PI;
    g.camPitch = 0.5;
    g.camDist = 3.7;
    g.camTarget.set(b.x, 1.4, b.z);
    g.prevY = b.y;
    this.wheelAt.set(b.x, b.y, b.z);
    const m = g.mouse;
    m.ride = 1;
    m.curl = 0;
    m.eyes = 1;
    m.dig = m.sniff = m.stretch = m.shake = m.lookYaw = 0;
    m.group.scale.setScalar(1);
    H.wheel.visible = true;
    // every footfall of the woman who lives here is felt before it is heard
    H.human.onStep = (x, z) => {
      const d = Math.hypot(x - g.body.x, z - g.body.z);
      if (d > 34) return;
      g.sfx.thud(d < 12 ? 1 : 0.45);
      if (d < 9) g.shake = Math.max(g.shake, 0.3);
      if (d < 5.5) g.haptic(7);
    };
    g.state = 'hintro';
    g.stateT = 0;
    g.set({
      phase: 'intro', bars: true, card: 'house', paused: false, fade: 0, blink: 0, mapOpen: false, selected: null,
      districts: ['cellar'], ending: '', choice: [], choiceTitle: '', defeated: [],
      objective: 'Follow Tansy to the colony', subtitle: '', tip: '', prompt: '', promptKind: '', banner: '', boss: '', bossHp: 0,
      affection: 0, crowns: 0, hp: 5, maxHp: 5, mission: 'Find the Colony', riding: true,
      fat: 0, endings: [...this.endings], journal: [], humanAlert: 0, time: 0, crumbs: 0, crumbsTotal: H.crumbs.length,
      cine: '', veil: 0,
    });
  }

  /** Opening: the scout meets the mouse and leads the way to the colony. */
  tickIntro(dt: number): void {
    const g = this.g;
    const T = g.stateT;
    const b = g.body;
    const fromGarden = g.entryFrom === 'garden';
    const CARD = 2.4;
    if (T >= CARD && T - dt < CARD) g.set({ card: '' });
    const say = (at: number, text: string) => {
      if (T >= at && T - dt < at) g.say(text);
    };
    const u = ease(clamp((T - CARD) / 2.2, 0, 1));
    b.x = -14 - 9.5 * u;
    b.z = -3 + 13.5 * u;
    b.y = 0;
    g.heading = Math.atan2(-9.5, 13.5);
    g.mouse.speed = u > 0 && u < 1 ? 5.5 : 0;
    g.mouse.gait += g.mouse.speed * dt * 8;
    this.wheelAt.set(b.x, b.y, b.z);
    this.placeMouse();
    this.house.wheelSpin.rotation.x += (g.mouse.speed * dt) / WHEEL_R;
    if (fromGarden) {
      // arriving from the garden gate: the story names the rooms the player already knows
      say(2.7, 'Back inside — through the kitchen door this time, not the window.');
      say(4.1, 'The same lino, the same crumbs. And under it, the same dark I woke up in.');
      say(5.2, 'But this is the whole house now. Six rooms. Six rulers.');
    } else {
      say(2.7, 'Someone is tapping in the skirting board…');
      say(4.1, 'A mouse! “Follow me,” she squeaks. “The colony is just behind the boiler.”');
    }
    g.camera.position.set(b.x + 2.5, 1.5, b.z - 4.2);
    g.camera.lookAt(b.x, 0.8, b.z + 1.5);
    if (T >= HINT_LEN) {
      // stop just short of the colony step, within speaking distance of Elder Pip
      b.x = -23;
      b.z = 9.4;
      b.y = 0;
      g.vy = 0;
      g.grounded = true;
      this.wheelAt.set(b.x, b.y, b.z);
      g.state = 'ride';
      g.camYaw = Math.PI;
      g.camPitch = 0.5;
      g.camTarget.set(b.x, 1.4, b.z);
      g.set({ phase: 'play', bars: false, card: '', prompt: '', riding: true });
      this.completeMission('colony', false);
      this.updateObjective();
      g.say(COLONY[0].line);
      if (fromGarden) g.say('Back through the kitchen door, then. You’ve seen the garden — good. The attic is worse.');
      g.say(g.input.touch ? 'Thumb to roll · drag to look · the paw button interacts · the wheel button hops on and off' : 'WASD to roll · E to interact · F to throw · E again to hop off the wheel · M for the map');
      g.set({ tip: g.input.touch ? 'Tap MAP for the house · hop off the wheel to climb furniture' : 'M · house map & fast travel · E · hop on / off the wheel · F · throw cheese' });
      this.setTipT(8);
    }
  }

  private tipT = 0;
  private setTipT(t: number) {
    this.tipT = t;
  }

  // ------------------------------------------------------------------ cut-scenes
  /** Put every staged prop (human, cat, crown, colony mood) back the way it was. */
  private unstage(): void {
    const H = this.house;
    H.human.hide();
    H.human.cinematic('none', 0);
    H.cat.setPosition(-8, 1.0, -96);
    H.cat.group.rotation.set(0, 0.7, 0);
    H.catAwake = 0;
    H.crown.position.set(55, 7.1, -110);
    H.crown.scale.setScalar(1);
    H.cheer = 0;
    H.lampBoost = 0;
  }

  /** Skip whatever ending cinematic is playing. */
  skipCutscene(): void {
    if (this.g.state !== 'hend' || !this.cut) return;
    this.cut.finish();
  }

  /** One cinematic per ending: staged camera moves, timed captions, scripted actors. */
  tickEnding(dt: number): void {
    const g = this.g;
    const id = g.hud.ending || 'pet';
    if (!this.cut) {
      this.cut = new HouseCinematic(id, g, this.house);
      g.sfx.found();
    }
    const done = this.cut.update(dt);
    if (!done) return;
    const replay = this.cineReplay;
    this.cineReplay = false;
    this.cut = null;
    g.state = 'end';
    g.set({
      phase: 'end', bars: false, card: '', banner: '', prompt: '', subtitle: '', boss: '', bossHp: 0,
      ending: id, time: g.playTime, cine: '', veil: 0,
    });
    if (!replay) g.sfx.win();
  }

  // ------------------------------------------------------------------ playing
  tick(dt: number): void {
    const g = this.g;
    const b = g.body;
    const riding = g.state === 'ride';

    if (this.blinkT > 0) {
      this.blinkT -= dt;
      if (this.blinkT <= 0) g.set({ blink: 0 });
    }
    if (this.tipT > 0) {
      this.tipT -= dt;
      if (this.tipT <= 0) g.set({ tip: '' });
    }
    if (this.bannerT > 0) {
      this.bannerT -= dt;
      if (this.bannerT <= 0) g.set({ banner: '' });
    }

    if (g.hud.choice.length || g.hud.mapOpen) {
      g.vx = g.vz = 0;
      g.mouse.speed = 0;
      this.placeMouse();
      return;
    }
    if (g.input.consume('pause')) {
      g.setPaused(true);
      return;
    }

    this.inv = Math.max(0, this.inv - dt);
    this.hitCd = Math.max(0, this.hitCd - dt);
    this.huntCd = Math.max(0, this.huntCd - dt);
    this.scoldedT = Math.max(0, this.scoldedT - dt);

    // collect crumbs — these are carried back to the colony, not eaten
    for (let i = 0; i < this.house.crumbs.length; i++) {
      const c = this.house.crumbs[i];
      if (c.got || Math.abs(c.y - (b.y + 0.3)) > 1.15 || Math.hypot(c.x - b.x, c.z - b.z) > 0.9) continue;
      this.house.crumbs[i].got = true;
      this.crumbs++;
      g.sfx.crumb(this.crumbs);
      g.haptic(10);
      g.set({ crumbs: this.crumbs });
      if (this.crumbs === CRUMBS_FOR_PIP && !this.missions.crumbs) g.say('Six crumbs — enough for the colony. Elder Pip will want them.');
      if (this.crumbs === this.house.crumbs.length && !this.missions.crumbs) g.say('That’s every crumb in the house. Pip will be pleased.');
    }
    if (riding) this.wheelAt.set(b.x, b.y, b.z);

    // district discovery (map fog of war)
    const d = DISTRICTS.find((z) => b.x >= z.x0 && b.x <= z.x1 && b.z >= z.z0 && b.z <= z.z1);
    if (d && !this.visited.has(d.id)) {
      if (d.id !== 'cellar') for (const r of this.house.rulers) if (r.def.district === d.id) r.aggro = true;
      this.visited.add(d.id);
      this.journal.push('Discovered ' + d.name + ' — ' + d.ruler + ' rules here.');
      g.sfx.checkpoint();
      g.set({ districts: [...this.visited], journal: [...this.journal], banner: d.name.toUpperCase() });
      this.bannerT = 2.6;
      g.say([d.sub, d.hint]);
      this.updateObjective();
    }

    const acted = this.tickInteract(dt);
    this.tickRulers(dt, riding);
    this.tickHuman(dt);
    this.tickCat(dt);
    this.tickCombat(dt, riding);
    this.tickProgress(dt);

    // the wheel is waiting where you left it
    this.wheelHint = !riding && Math.hypot(b.x - this.wheelAt.x, b.z - this.wheelAt.z) < 2.4 && Math.abs(b.y - this.wheelAt.y) < 2.4;
    const prompt = this.nearestInteract()?.label ?? (riding ? HINT_DISMOUNT : this.wheelHint ? HINT_MOUNT : '');
    if (prompt !== g.hud.prompt) g.set({ prompt, promptKind: prompt ? 'act' : '' });

    if (!acted && g.input.consume('act') && g.grounded) this.toggleMount();

    // danger from the human
    if (this.humanAlert >= 4) this.triggerEnding('human');
    if (this.fat >= 1 && this.huntCd <= 0 && g.state === 'ride') {
      this.huntCd = 20;
      this.catWake = 1;
      g.say('The cat wakes. Your little legs can’t carry you away…');
      g.sfx.croak();
      this.triggerEnding('cat');
    }

    this.placeMouse();
    if (riding && g.grounded) this.house.wheelSpin.rotation.x += (Math.hypot(g.vx, g.vz) * dt) / WHEEL_R;
  }

  /** Timers, roundness and the finale hints. */
  private tickProgress(dt: number): void {
    const g = this.g;
    const sp = Math.hypot(g.vx, g.vz);
    if (this.fat > 0) {
      const nx = Math.max(0, this.fat - dt * (0.0025 + (sp > 2 ? 0.0045 : 0)));
      if (nx < this.fat - 0.0015) {
        this.fat = nx;
        g.set({ fat: this.fat });
      }
    }
    if (this.fat > 0.8 && !this.roundedSaid) {
      this.roundedSaid = true;
      g.say('I feel… rather round. Another cake and the cat will notice.');
    }
    if (this.fat > 0.55 && this.scoldedT <= 0 && g.hud.humanAlert < 0.2) {
      this.scoldedT = 30;
      g.say('That was a lot of cake. Maybe roll a little further today.');
    }
    if (this.crowns >= FINALE_CROWNS && !this.finaleSaid) {
      this.finaleSaid = true;
      g.say(['Six crowns. Six districts.', 'The Acorn Crown is mine to take — or to leave. The choice is at the top of the house.']);
      this.updateObjective();
      g.sfx.win();
    }
  }

  private toggleMount(): void {
    const g = this.g;
    const b = g.body;
    const riding = g.state === 'ride';
    if (riding) {
      this.wheelAt.set(b.x, b.y, b.z);
      g.state = 'foot';
      b.r = 0.3;
      b.h = 0.4;
      b.y = this.wheelAt.y + 2 * WHEEL_R - 0.05;
      g.vy = 6;
      g.grounded = false;
      g.mouse.ride = 0;
      g.set({ riding: false, prompt: '', promptKind: '' });
      g.sfx.squeak(1.1);
      g.haptic(12);
      g.say('Off the wheel. Time to climb.');
    } else if (this.wheelHint) {
      g.state = 'ride';
      b.r = 0.45;
      b.h = 1.3;
      b.x = this.wheelAt.x;
      b.z = this.wheelAt.z;
      b.y = this.wheelAt.y;
      g.vx = g.vz = 0;
      g.grounded = true;
      g.mouse.ride = 1;
      g.set({ riding: true, prompt: '', promptKind: '' });
      g.sfx.squeak(1.3);
      g.say('Back on the wheel. Now I can ram.');
    }
  }

  private banner(text: string, dur = 2): void {
    this.bannerT = dur;
    this.g.set({ banner: text });
  }

  private addAffection(n: number, reason: string): void {
    const g = this.g;
    this.affection += n;
    const step = [...AFFECTION_STEPS].reverse().find((s) => s.at <= this.affection);
    if (step && this.affectionShown < step.at) {
      this.affectionShown = step.at;
      g.say(step.text);
      g.sfx.found();
    }
    g.set({ affection: this.affection });
    this.journal.push(reason + (n ? ' (+' + n + ' affection)' : ''));
    g.set({ journal: [...this.journal] });
    if (n > 0 && this.house.human.mode === 'hidden') {
      const p = g.body;
      this.house.treatAt(p.x, p.z);
      g.sfx.buzzUp();
    }
    if (this.affection >= FINALE_AFFECTION && this.affection - n < FINALE_AFFECTION) {
      g.say(['She left the light on for me.', 'If I wanted, I could let her pick me up.']);
      this.updateObjective();
    }
  }

  private completeMission(id: string, sayIt: boolean): void {
    if (this.missions[id]) return;
    const m = MISSIONS.find((q) => q.id === id);
    if (!m) return;
    this.missions[id] = true;
    if (m.rewardAffection) this.addAffection(m.rewardAffection, 'Mission: ' + m.title);
    if (m.rewardCheese) {
      // rewards are handed over as cheese, but the counter never passes the house total
      this.crumbs = Math.min(this.house.crumbs.length, this.crumbs + m.rewardCheese);
      this.g.set({ crumbs: this.crumbs });
    }
    this.journal.push('Mission complete: ' + m.title);
    this.g.set({ journal: [...this.journal] });
    if (sayIt) this.g.say('Mission complete: ' + m.title);
    this.g.sfx.checkpoint();
    this.updateObjective();
    this.checkFinal();
  }

  private missionDone(id: string): boolean {
    return !!this.missions[id];
  }

  /** Keep the HUD pointed at the next thing worth doing. */
  private updateObjective(): void {
    const g = this.g;
    const next = MISSIONS.find((m) => !this.missionDone(m.id));
    if (next) {
      g.set({ objective: next.title, mission: next.title });
      return;
    }
    if (this.crowns < FINALE_CROWNS) {
      g.set({ objective: 'Six crowns · challenge the rulers', mission: 'Take the house' });
      return;
    }
    g.set({ objective: 'Choose what you will become · the Acorn Crown', mission: 'The Choosing' });
  }

  private checkFinal(): void {
    if (this.crowns >= FINALE_CROWNS && !this.finaleSaid) {
      this.finaleSaid = true;
      this.g.say(['Six crowns.', 'The Acorn Crown is mine to take — or to leave.']);
      this.updateObjective();
    }
  }

  // ------------------------------------------------------------------ interaction
  private tickInteract(dt: number): boolean {
    const g = this.g;
    const b = g.body;
    const H = this.house;
    // the human is a living interact that only appears once she trusts you
    const hi = H.interacts.find((q) => q.id === 'human');
    if (hi) {
      hi.x = H.human.pos.x;
      hi.z = H.human.pos.z;
      hi.y = 0;
    }
    const nearest = this.nearestInteract();
    if (!nearest) return false;
    g.mouse.lookYaw += (clamp(Math.atan2(nearest.x - b.x, nearest.z - b.z) - g.heading, -0.8, 0.8) - g.mouse.lookYaw) * (1 - Math.exp(-dt * 6));
    if (!g.input.consume('act')) return false;
    switch (nearest.kind) {
      case 'npc': {
        const npc = COLONY.find((c) => c.id === nearest.id);
        if (npc) {
          g.say([npc.name + ' — ' + npc.role, npc.line]);
          if (npc.id === 'pip') this.pipTalk();
          if (npc.id === 'pip') this.completeMission('colony', true);
        }
        g.sfx.squeak(1.05);
        break;
      }
      case 'note': {
        if (nearest.id === 'letter') {
          this.letterRead = true;
          if (!nearest.used) {
            this.addAffection(1, 'Read the human’s letter');
            g.say(['"You are not a pest to me."', '…She knows I’m here. The mantel clock is set to 2 · 0 · 2.']);
            if (g.entryFrom === 'garden') g.say('E. — the same person whose kitchen I crossed to reach the garden. She has been writing to me.');
            nearest.used = true;
          } else g.say('"To whoever lives in the walls: you are not a pest to me." — E.');
          if (this.solved.has('dials')) this.completeMission('clock', true);
          else g.say('The mantel clock on the far wall has three dials, set to 2 · 0 · 2.');
        } else if (nearest.id === 'crown') {
          if (this.crowns >= FINALE_CROWNS) {
            g.say('The Acorn Crown. Old King Nutmeg’s. It would fit me.');
            this.openChoice('The Acorn Crown', [
              { id: 'king', label: 'Take the crown', note: 'Rule the house as the smallest king' },
              { id: 'colony', label: 'Leave it for the colony', note: 'Go home to the warm pipes' },
              ...(this.affection >= FINALE_AFFECTION ? [{ id: 'pet', label: 'Go back to her', note: 'Let the human keep you' }] : []),
              { id: 'none', label: 'Not yet', note: 'There is still time' },
            ]);
          } else {
            g.say(['The Acorn Crown. Old King Nutmeg’s.', 'Six rulers, six districts, one house.', this.crowns + ' crowns so far.']);
          }
        }
        break;
      }
      case 'kindness': {
        nearest.used = true;
        this.completeMission('heart', true);
        g.say('A shiny button on her desk, right where she’ll find it in the morning.');
        g.sfx.found();
        break;
      }
      case 'food': {
        nearest.used = true;
        this.eatTreat(nearest);
        break;
      }
      case 'human': {
        g.say(this.affection >= FINALE_AFFECTION ? 'She holds out her hand. I could climb into it…' : 'She is close. Her hand smells of bread.');
        if (this.affection >= FINALE_AFFECTION) {
          this.openChoice('Her Hand', [
            { id: 'pet', label: 'Climb into her hand', note: 'The good ending' },
            { id: 'none', label: 'Stay a wild mouse', note: 'Not yet' },
          ]);
        }
        break;
      }
      case 'puzzle': {
        this.advancePuzzle(nearest);
        break;
      }
    }
    return true;
  }

  private nearestInteract(): Interact | null {
    const g = this.g;
    const b = g.body;
    let nearest: Interact | null = null;
    let best = Infinity;
    for (const i of this.house.interacts) {
      if (i.kind === 'human' && (this.affection < FINALE_AFFECTION || this.house.human.mode === 'hidden')) continue;
      if (i.used && i.kind !== 'npc' && i.kind !== 'note') continue;
      if (i.kind === 'puzzle' && this.solved.has(i.id)) continue;
      const d = Math.hypot(i.x - b.x, i.z - b.z);
      if (d < i.r && Math.abs(i.y - b.y) < 3.2 && d < best) {
        best = d;
        nearest = i;
      }
    }
    return nearest;
  }

  private pipTalk(): void {
    const g = this.g;
    if (this.crowns >= FINALE_CROWNS) {
      g.say('All six crowns. The colony would follow you, you know.');
      this.openChoice('Elder Pip', [
        { id: 'colony', label: 'Stay with the colony', note: 'The quiet ending' },
        { id: 'king', label: 'Rule the house', note: 'The conquest ending' },
        { id: 'none', label: 'Not yet', note: 'There is still time' },
      ]);
      return;
    }
    if (this.crumbs >= CRUMBS_FOR_PIP && !this.missionDone('crumbs')) {
      this.completeMission('crumbs', false);
      g.say(['Crumbs! Enough for a feast.', 'Mission complete: A Meal for the Colony']);
      g.sfx.win();
      return;
    }
    if (this.crumbs < CRUMBS_FOR_PIP) g.say('Bring me six crumbs and the colony eats tonight. The pantry is full of them.');
    else g.say('The larder is full, thanks to you. The rulers won’t like it.');
  }

  private eatTreat(t: Interact): void {
    const g = this.g;
    this.eaten++;
    const before = this.fat;
    this.fat = Math.min(1.1, this.fat + 0.36);
    g.set({ fat: this.fat });
    g.sfx.crumb(this.crumbs + 1);
    g.haptic(20);
    for (let k = 0; k < 10; k++) {
      const a = Math.random() * 6.28;
      g.sparks.emit(t.x, t.y + 0.3, t.z, Math.cos(a) * 1.8, 1.2 + Math.random() * 1.6, Math.sin(a) * 1.8, 0.45, 1, 0.78, 0.3);
    }
    if (before < 0.36) g.say(t.hint || 'Oh. That was worth the climb.');
    else if (this.fat < 0.72) g.say('I should stop. The cat can hear a full stomach from across the room.');
    else g.say('One more and I won’t fit through the mouse hole.');
    if (this.fat >= 1) {
      this.catWake = 1;
      g.sfx.croak();
    }
  }

  private advancePuzzle(p: Interact): void {
    const g = this.g;
    const rule = SOLVE[p.id];
    if (!rule || !p.pieces?.length) return;
    const b = g.body;
    let idx = 0;
    let best = Infinity;
    p.pieces.forEach((q, i) => {
      const d = Math.hypot(q.x - b.x, q.z - b.z);
      if (d < best) {
        best = d;
        idx = i;
      }
    });
    const piece = p.pieces[idx];

    if (rule.order) {
      if (!p.order) p.order = [];
      if (piece.done) {
        g.say(p.id === 'candles' ? 'That candle is already lit.' : p.id === 'buttons' ? 'That button is already pressed.' : 'That gear is already seated.');
        return;
      }
      p.order.push(idx);
      piece.done = true;
      if (p.id === 'candles') {
        (piece.mesh.children[2] as THREE.Object3D).visible = true;
        (piece.mesh.children[3] as THREE.Object3D).visible = true;
      } else if (p.id === 'buttons') {
        piece.mesh.scale.set(0.86, 0.55, 0.86);
      } else {
        piece.mesh.rotation.y += Math.PI / 3;
        (piece.mesh.userData.socket as THREE.Object3D).visible = false;
      }
      g.sfx.click();
      const seq = p.order;
      const good = seq.every((v, i) => v === rule.target[i]);
      if (!good) {
        // only a mistake disturbs the room
        for (const q of p.pieces) {
          q.done = false;
          if (p.id === 'candles') {
            (q.mesh.children[2] as THREE.Object3D).visible = false;
            (q.mesh.children[3] as THREE.Object3D).visible = false;
          } else if (p.id === 'buttons') q.mesh.scale.setScalar(1);
          else {
            q.mesh.rotation.y = 0;
            (q.mesh.userData.socket as THREE.Object3D).visible = true;
          }
        }
        p.order = [];
        if (p.id === 'buttons') {
          this.catWake = Math.min(1.2, this.catWake + 0.5);
          g.say('A floorboard creaks. The cat’s cushion shifts — wrong order.');
          g.sfx.croak();
        } else if (p.id === 'candles') g.say('The flames gutter and go out. Try a different order.');
        else g.say('The gears jam and spring back apart. Wrong order.');
        return;
      }
      if (seq.length < rule.target.length) {
        g.say([seq.length + ' / ' + rule.target.length + ' in sequence', p.hint ?? '']);
        return;
      }
    } else {
      const steps = rule.steps;
      const next = (Math.round(piece.a) + 1) % steps;
      piece.a = next;
      piece.done = next === rule.target[idx];
      if (p.id === 'valves' || p.id === 'dials') piece.mesh.rotation.z = next * (Math.PI / 2);
      else if (p.id === 'jars') (piece.mesh.position.x = (piece.mesh.userData.slotX as number[])[next]);
      g.sfx.clank();
      if (!p.pieces.every((q) => q.done)) {
        g.say([p.pieces.filter((q) => q.done).length + ' / 3 aligned', p.hint ?? '']);
        return;
      }
    }
    this.solved.add(p.id);
    p.used = true;
    this.house.setSolved(p.id);
    this.banner('PUZZLE SOLVED!', 2.4);
    g.sfx.found();
    g.haptic([20, 30, 40]);
    g.say(rule.text);
    this.addAffection(1, 'Solved the ' + p.id + ' puzzle');
    const missionFor: Record<string, string> = { valves: 'light', jars: 'jar', candles: 'candles', buttons: 'buttons', gears: 'gears' };
    if (p.id === 'buttons') {
      this.catWake = Math.min(this.catWake, 0.15);
      g.say('The cushion settles. She never woke.');
    }
    if (p.id === 'dials') {
      if (this.letterRead) this.completeMission('clock', true);
      else g.say('The dials settle on 2 · 0 · 2. The clock’s key turns… but why those numbers?');
    }
    if (missionFor[p.id]) this.completeMission(missionFor[p.id], true);
    this.checkFinal();
  }

  // ------------------------------------------------------------------ rulers
  private tickRulers(dt: number, riding: boolean): void {
    const g = this.g;
    const b = g.body;
    const sp = Math.hypot(g.vx, g.vz);
    if (riding && sp > 6.5) {
      this.lastRam = sp;
      this.ramPeak = Math.max(this.ramPeak, sp);
      this.ramFresh = 0.4;
    } else {
      this.lastRam = Math.max(0, this.lastRam - dt * 18);
      this.ramFresh = Math.max(0, this.ramFresh - dt);
      if (this.ramFresh <= 0) this.ramPeak = 0;
    }
    let barName = '';
    let barHp = 0;
    let barD = Infinity;
    const here = DISTRICTS.find((z) => b.x >= z.x0 && b.x <= z.x1 && b.z >= z.z0 && b.z <= z.z1);
    for (const r of this.house.rulers) {
      if (!r.alive) continue;
      const d = Math.hypot(r.x - b.x, r.z - b.z);
      const sameRoom = !here || r.def.district === here.id;
      if (!r.aggro && sameRoom && d < 17 && Math.abs(r.y - b.y) < 5) r.aggro = true;
      if (r.aggro && !sameRoom && d > 26) {
        r.aggro = false;
        r.marker.visible = false;
        continue;
      }
      if (!r.aggro) continue;
      if (d < 22 && d < barD) {
        barD = d;
        barName = r.def.name + ' · ' + r.def.title;
        barHp = clamp(r.hp / r.def.hp, 0, 1);
      }
      r.cd = Math.max(0, r.cd - dt);
      r.flash = Math.max(0, r.flash - dt);

      // perched rulers defend their furniture; floor rulers roam their district
      const home = r.perch;
      const onHome = !home || Math.abs(b.y - home.y) < 2.6;
      let bx0: number, bx1: number, bz0: number, bz1: number, by: number;
      if (home) {
        bx0 = home.x0;
        bx1 = home.x1;
        bz0 = home.z0;
        bz1 = home.z1;
        by = home.y;
      } else {
        const zone = DISTRICTS.find((z) => z.id === r.def.district);
        bx0 = (zone?.x0 ?? r.x - 12) + 3;
        bx1 = (zone?.x1 ?? r.x + 12) - 3;
        bz0 = (zone?.z0 ?? r.z - 12) + 3;
        bz1 = (zone?.z1 ?? r.z + 12) - 3;
        by = 0;
      }
      const canMove = onHome && d < 22;
      if (canMove && d > 2.2) {
        const vx = (b.x - r.x) / d;
        const vz = (b.z - r.z) / d;
        const spd = (2.4 + r.def.hp * 0.08) * (home ? 0.75 : 1);
        r.kx *= Math.exp(-5 * dt);
        r.kz *= Math.exp(-5 * dt);
        const hb = this.heroBody;
        hb.x = r.x + (vx * spd + r.kx) * dt;
        hb.z = r.z + (vz * spd + r.kz) * dt;
        hb.y = r.y;
        collide(hb, this.house.cols, 0.05, this.heroHit);
        hb.x = clamp(hb.x, bx0, bx1);
        hb.z = clamp(hb.z, bz0, bz1);
        r.x = hb.x;
        r.z = hb.z;
      }
      r.y = by;

      // contact + damage. Vertical reach matters: no punching through floors.
      const near = d < 2.4 && Math.abs(r.y - b.y) < 2.6;
      if (near) {
        if (riding && this.ramPeak > 6.5 && this.ramFresh > 0 && this.hitCd <= 0) {
          this.hitCd = 0.3;
          const power = this.ramPeak;
          this.ramPeak = 0;
          this.ramFresh = 0;
          r.hp -= power > 10 ? 3 : 2;
          r.flash = 0.18;
          r.kx = ((r.x - b.x) / (d || 1)) * 8;
          r.kz = ((r.z - b.z) / (d || 1)) * 8;
          g.vx *= 0.4;
          g.vz *= 0.4;
          g.sfx.thud(6);
          g.haptic(30);
          g.shake = 0.25;
          this.burst(r.x, r.y + 1, r.z, 10, 1, 0.85, 0.4);
          this.fat = Math.max(0, this.fat - 0.01);
          g.set({ fat: this.fat });
          r.hp <= 0 ? this.defeatRuler(r) : this.hitSaid(r);
        } else if (g.vy < -1 && g.prevY >= r.y + 1.1 && b.y <= r.y + 1.3) {
          r.hp -= 2;
          r.flash = 0.18;
          g.vy = riding ? 12 : 9;
          g.grounded = false;
          g.sfx.stomp();
          this.burst(r.x, r.y + 1.2, r.z, 8, 1, 0.9, 0.5);
          this.fat = Math.max(0, this.fat - 0.015);
          g.set({ fat: this.fat });
          r.hp <= 0 ? this.defeatRuler(r) : this.hitSaid(r);
        } else if (r.cd <= 0 && this.inv <= 0 && !this.endings.has('human')) {
          r.cd = 1.3;
          g.vy = 8;
          g.vx = ((b.x - r.x) / (d || 1)) * 9;
          g.vz = ((b.z - r.z) / (d || 1)) * 9;
          g.grounded = false;
          this.hurt(1);
        }
      }
    }
    if (g.hud.boss !== barName || Math.abs(g.hud.bossHp - barHp) > 0.01) g.set({ boss: barName, bossHp: barHp });
  }

  private hitSaid(r: RulerBody): void {
    if (r.hp > 0 && r.hp <= 2 && Math.random() < 0.4) this.g.say(r.def.name.split(' ')[0] + ' is slowing down!');
  }

  private shots: Array<{ m: THREE.Mesh; v: THREE.Vector3; life: number }> = [];
  private initShots(): void {
    const H = this.house;
    if (this.shots.length) return;
    const geo = new THREE.CylinderGeometry(0.3, 0.3, 0.22, 3);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffc83a, roughness: 0.45, emissive: 0x8a5200, emissiveIntensity: 0.6 });
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.visible = false;
      m.castShadow = true;
      H.scene.add(m);
      this.shots.push({ m, v: new THREE.Vector3(), life: 0 });
    }
  }

  private tickCombat(dt: number, riding: boolean): void {
    const g = this.g;
    this.initShots();
    if (g.input.consume('attack')) {
      const s = this.shots.find((q) => q.life <= 0);
      if (s) {
        const m = g.mouse.group.position;
        const ax = riding ? Math.sin(g.heading) : -Math.sin(g.camYaw);
        const az = riding ? Math.cos(g.heading) : -Math.cos(g.camYaw);
        s.m.position.set(m.x + ax * 0.5, m.y + (riding ? 0.4 : 0.5), m.z + az * 0.5);
        s.v.set(ax * 28, 2.2, az * 28);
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
      if (s.m.position.y < 0.06) {
        s.life = 0;
        s.m.visible = false;
        continue;
      }
      for (const r of this.house.rulers) {
        if (!r.alive) continue;
        if (Math.hypot(s.m.position.x - r.x, s.m.position.z - r.z) < 1.6 && Math.abs(s.m.position.y - (r.y + 0.9)) < 1.5) {
          s.life = 0;
          s.m.visible = false;
          r.hp -= 1;
          r.flash = 0.16;
          g.sfx.stomp();
          this.burst(r.x, r.y + 0.9, r.z, 6, 1, 0.8, 0.3);
          if (r.hp <= 0) this.defeatRuler(r);
          break;
        }
      }
      if (s.life <= 0) s.m.visible = false;
    }
  }

  private burst(x: number, y: number, z: number, n: number, r: number, g2: number, b2: number): void {
    const sp = this.g.sparks;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28;
      const v = 1.5 + Math.random() * 3.5;
      sp.emit(x, y, z, Math.cos(a) * v, 1.5 + Math.random() * 3, Math.sin(a) * v, 0.5, r, g2, b2);
    }
  }

  private hurt(n: number): void {
    const g = this.g;
    this.house.playerLight.color.set(0xff6040);
    this.inv = 1.4;
    g.sfx.ouch();
    g.haptic(50);
    g.shake = 0.3;
    this.damage = Math.max(0, this.damage - n);
    g.set({ hp: this.damage });
    if (this.damage <= 0) {
      this.damage = 5;
      this.blinkT = 0.8;
      g.set({ hp: 5, blink: 1 });
      const d = DISTRICTS.find((z) => g.body.x >= z.x0 && g.body.x <= z.x1 && g.body.z >= z.z0 && g.body.z <= z.z1);
      const [sx, sz] = SAFE[d?.id ?? 'cellar'];
      g.body.x = sx;
      g.body.z = sz;
      g.body.y = 0;
      g.vx = g.vy = g.vz = 0;
      g.grounded = true;
      this.wheelAt.set(sx, 0, sz);
      g.camTarget.set(sx, 1.4, sz);
      this.inv = 2.2;
      this.catWake = 0;
      this.humanAlert = Math.max(0, this.humanAlert - 1);
      g.say('I need to catch my breath…');
      g.sfx.squeak(0.8);
    }
  }
  damage = 5;

  private rulersDefeated: string[] = [];

  private letterRead = false;

  private defeatRuler(r: RulerBody): void {
    if (!r.alive) return;
    const g = this.g;
    r.alive = false;
    r.group.visible = false;
    r.marker.visible = false;
    r.aggro = false;
    this.crowns++;
    this.rulersDefeated.push(r.def.id);
    this.addAffection(1, 'Defeated ' + r.def.name);
    this.burst(r.x, r.y + 1, r.z, 24, 1, 0.85, 0.35);
    this.banner('RULER DEFEATED', 2.4);
    g.sfx.win();
    g.haptic([30, 30, 60]);
    const district = DISTRICTS.find((d) => d.id === r.def.district);
    g.say([r.def.defeat, 'Crown of the ' + (district?.name ?? 'house') + ': ' + r.def.crown]);
    this.journal.push('Defeated ' + r.def.name + ' — ' + r.def.crown);
    g.set({ crowns: this.crowns, journal: [...this.journal], defeated: [...this.rulersDefeated], boss: '', bossHp: 0 });
    this.checkFinal();
    this.updateObjective();
  }

  /** The human is a presence, not a cut-scene: she patrols, and spots you if you are careless. */
  private tickHuman(dt: number): void {
    const g = this.g;
    const H = this.house;
    const b = g.body;
    const hm = H.human.mode;
    if (this.humanOn && hm === 'hidden') {
      this.humanOn = false;
      this.humanSaid = false;
      this.humanCD = 14 + Math.random() * 10;
      if (this.humanAlert > 0.4) g.say('The footsteps fade. Safe… for now.');
    }
    if (hm === 'hidden') {
      this.humanCD -= dt;
      if (this.affection >= FINALE_AFFECTION && this.humanCD > 12) this.humanCD = 12;
      if (this.humanCD <= 0) this.startHumanPatrol();
      this.humanAlert = Math.max(0, this.humanAlert - dt * 0.2);
      H.human.setAlert(clamp(this.humanAlert / 4, 0, 1));
      g.set({ humanAlert: clamp(this.humanAlert / 4, 0, 1) });
      return;
    }
    if (hm === 'patrol') {
      const hp = H.human.pos;
      const d = Math.hypot(hp.x - b.x, hp.z - b.z);
      // she tracks the little shape on the floorboards with her eyes
      H.human.setLook(b.x, b.y + 0.25, b.z, d < 16 ? 1 : 0.4);
      if (this.affection >= FINALE_AFFECTION) {
        if (!this.humanSaid) {
          this.humanSaid = true;
          g.say('She steps carefully around me. I think she likes me.');
        }
        this.humanAlert = Math.max(0, this.humanAlert - dt * 1.2);
      } else {
        // she only sees a mouse near her feet, on the floor, and only while she is here
        const seen = d < 8 + this.fat * 7 && b.y < 2.4;
        if (seen) {
          this.humanAlert += dt * (1 + this.fat * 0.8);
          if (this.humanAlert > 1.2 && !this.humanSaid) {
            this.humanSaid = true;
            g.say('She’s looking this way. Move!');
            g.haptic(30);
          }
        } else this.humanAlert = Math.max(0, this.humanAlert - dt * 0.6);
      }
      H.human.setAlert(clamp(this.humanAlert / 4, 0, 1));
      g.set({ humanAlert: clamp(this.humanAlert / 4, 0, 1) });
      return;
    }
    // treat / kneel: no danger while she is being kind
    H.human.setLook(b.x, b.y + 0.2, b.z, 1);
    this.humanAlert = Math.max(0, this.humanAlert - dt * 1.5);
    H.human.setAlert(clamp(this.humanAlert / 4, 0, 1));
    g.set({ humanAlert: clamp(this.humanAlert / 4, 0, 1) });
  }

  private startHumanPatrol(): void {
    const g = this.g;
    const H = this.house;
    const b = g.body;
    const here = DISTRICTS.find((z) => b.x >= z.x0 && b.x <= z.x1 && b.z >= z.z0 && b.z <= z.z1);
    const zone = here && (this.fat > 0.7 || Math.random() < 0.65) ? here : DISTRICTS[Math.floor(Math.random() * DISTRICTS.length)];
    const m = 5;
    const pts = [
      new THREE.Vector3(zone.x0 + m, 0, zone.z0 + m + 2),
      new THREE.Vector3(zone.x1 - m, 0, zone.z0 + m + 2),
      new THREE.Vector3(zone.x1 - m, 0, zone.z1 - m),
      new THREE.Vector3(zone.x0 + m, 0, zone.z1 - m),
      new THREE.Vector3(zone.x0 + m, 0, zone.z0 + m + 2),
    ];
    H.human.startPatrol(pts, () => {
      this.humanCD = 13 + Math.random() * 9;
    });
    this.humanOn = true;
    this.humanSaid = false;
    this.humanAlert = Math.min(this.humanAlert, 0.4);
    g.sfx.buzzUp();
    g.say(g.hud.affection < 3 ? 'Heavy footsteps! The human is close — hide!' : g.hud.affection < 9 ? 'The human is walking about. Keep clear of her feet.' : 'She’s coming in… she always looks for me now.');
  }

  private debugHuman(zone: number): void {
    const z = DISTRICTS[clamp(zone, 0, DISTRICTS.length - 1)];
    const m = 5;
    this.house.human.startPatrol([
      new THREE.Vector3(z.x0 + m, 0, z.z0 + m + 2), new THREE.Vector3(z.x1 - m, 0, z.z0 + m + 2),
      new THREE.Vector3(z.x1 - m, 0, z.z1 - m), new THREE.Vector3(z.x0 + m, 0, z.z1 - m), new THREE.Vector3(z.x0 + m, 0, z.z0 + m + 2),
    ]);
    this.humanOn = true;
  }

  private tickCat(dt: number): void {
    const g = this.g;
    const b = g.body;
    const c = this.house.catPos;
    this.catCD = Math.max(0, this.catCD - dt);
    this.catWake = Math.max(0, this.catWake - dt * 0.26);
    const d = Math.hypot(c.x - b.x, c.z - b.z);
    const inBedroom = b.x < 9 && b.z < -84 && b.z > -148;
    const onCushion = d < 4.4 && b.y > 1.6 && b.y < 5.2;
    if (inBedroom && (onCushion || (this.fat > 0.7 && d < 13) || this.catWake > 0.62)) {
      this.catWake += dt * (onCushion ? 0.95 : 0.42);
      if (this.catWake > 1 && this.catCD <= 0) {
        this.catCD = 10;
        g.sfx.croak();
        g.haptic(40);
        if (!this.catLinked) {
          this.catLinked = true;
          if (g.entryFrom === 'garden') g.say('Four paws on the windowsill — the same cat from the kitchen.');
        }
        g.say(onCushion ? 'The cushion shifts under me. Her eyes open — RUN!' : 'The cat’s ears twitch. One whisker… then another.');
        if (this.fat > 0.9) this.triggerEnding('cat');
        else {
          this.hurt(1);
          this.catWake = 0.5;
          // the cat swipes the mouse off the cushion
          if (onCushion) {
            g.vy = 9;
            g.vx = (b.x - c.x) * 2.2;
            g.vz = (b.z - c.z) * 2.2;
            g.grounded = false;
          }
        }
      }
    } else this.catWake = Math.max(0, this.catWake - dt * 0.4);
    this.house.catAwake = this.catWake;
  }

  // ------------------------------------------------------------------ endings + map
  private openChoice(title: string, options: Array<{ id: string; label: string; note?: string }>): void {
    this.g.set({ choice: options, choiceTitle: title, prompt: '', promptKind: '' });
    this.g.sfx.click();
  }

  pickChoice(id: string): void {
    const g = this.g;
    g.set({ choice: [], choiceTitle: '' });
    if (id === 'none') {
      g.sfx.click();
      return;
    }
    if (id === 'pet' || id === 'human' || id === 'cat' || id === 'king' || id === 'colony') this.triggerEnding(id);
  }

  chooseEnding(id: 'pet' | 'human' | 'king' | 'colony' | 'cat'): void {
    this.triggerEnding(id);
  }

  private triggerEnding(id: string): void {
    if (!ENDINGS[id]) return;
    const g = this.g;
    if (g.state === 'hend') return;
    const replay = g.state === 'end';
    this.endings.add(id);
    this.journal.push('Ending reached: ' + ENDINGS[id].title);
    g.set({ journal: [...this.journal], endings: [...this.endings], choice: [], choiceTitle: '', banner: '', boss: '', bossHp: 0, prompt: '', subtitle: '' });
    // every ending gets its own little film, staged somewhere in the house
    this.unstage();
    g.state = 'hend';
    g.stateT = 0;
    this.cineReplay = replay;
    this.cut = null;
    g.vx = g.vy = g.vz = 0;
    g.mouse.speed = 0;
    g.set({ bars: true, card: '', ending: id, tip: '', subtitle: '', cine: '', veil: 1, phase: 'play' });
  }

  /** Maps a mouse/tap position on the map to a discovered district. */
  private mapHit(u: number, v: number): string | null {
    if (u < 0.03 || u > 0.97 || v < 0.08 || v > 0.96) return null;
    const x = -32 + u * 104;
    const z = -148 + v * 172;
    const d = DISTRICTS.find((q) => x >= q.x0 && x <= q.x1 && z >= q.z0 && z <= q.z1 && this.visited.has(q.id));
    return d ? d.id : null;
  }
  mapClick(u: number, v: number): void {
    const hit = this.mapHit(u, v);
    if (!hit) return;
    if (this.selected === hit) this.fastTravel(hit);
    else this.selectDistrict(hit);
  }

  /** GTA-style fast travel to a discovered district's safe point. */
  fastTravel(id: string): void {
    const d = DISTRICTS.find((q) => q.id === id);
    if (!d || !this.visited.has(id)) return;
    const g = this.g;
    const [x, z] = SAFE[id] ?? [-22, 10];
    g.body.x = x;
    g.body.y = 0;
    g.body.z = z;
    g.vx = g.vy = g.vz = 0;
    g.grounded = true;
    this.wheelAt.set(g.body.x, 0, g.body.z);
    g.camTarget.set(x, 1.4, z);
    g.set({ mapOpen: false, prompt: '', promptKind: '', subtitle: '', boss: '', bossHp: 0 });
    this.humanAlert = Math.min(this.humanAlert, 1);
    this.catWake = 0;
    this.blinkT = 0.5;
    g.set({ blink: 1 });
    g.sfx.whoosh();
    g.haptic(25);
    g.say('Fast travelled to ' + d.name + '.');
    this.updateObjective();
  }

  toggleMap(force?: boolean): void {
    const g = this.g;
    if (g.hud.chapter !== 4) return;
    if (g.hud.choice.length) return;
    const next = force ?? !g.hud.mapOpen;
    if (next && g.state !== 'ride' && g.state !== 'foot') return;
    g.set({ mapOpen: next });
    g.sfx.click();
    if (next) g.say('Map open. Pick a discovered district twice to fast travel.');
  }

  selectDistrict(id: string | null): void {
    this.selected = id;
    this.g.set({ selected: id });
  }

  sniff(): void {
    const g = this.g;
    const b = g.body;
    const d = DISTRICTS.find((z) => b.x >= z.x0 && b.x <= z.x1 && b.z >= z.z0 && b.z <= z.z1);
    const here = this.house.rulers.find((q) => q.def.district === d?.id && q.alive);
    if (here) {
      g.say(here.def.quote);
      return;
    }
    const next = DISTRICTS.find((z) => !this.visited.has(z.id));
    if (next) {
      const cx = (next.x0 + next.x1) / 2 - b.x;
      const cz = (next.z0 + next.z1) / 2 - b.z;
      const side = Math.abs(cx) > Math.abs(cz) ? (cx > 0 ? 'east' : 'west') : (cz > 0 ? 'south' : 'north');
      g.say(['Warm dust, old wood and a draught from the ' + side + '.', 'There’s another room that way.']);
      return;
    }
    if (this.crowns >= FINALE_CROWNS) g.say('Warm pipes below, and the attic above. The whole house smells like mine.');
    else g.say('Crumbs, warm pipes, and a faint smell of coffee. The whole house is alive.');
  }

  scentTarget(): { x: number; y: number; z: number } {
    const g = this.g;
    const b = g.body;
    const d = DISTRICTS.find((z) => b.x >= z.x0 && b.x <= z.x1 && b.z >= z.z0 && b.z <= z.z1);
    const here = this.house.rulers.find((q) => q.def.district === d?.id && q.alive);
    if (here) return { x: here.x, y: here.y + 0.6, z: here.z };
    const next = DISTRICTS.find((z) => !this.visited.has(z.id));
    if (next) return { x: (next.x0 + next.x1) / 2, y: 1, z: (next.z0 + next.z1) / 2 };
    const puzzle = this.house.interacts.find((i) => i.kind === 'puzzle' && !this.solved.has(i.id));
    if (puzzle) return { x: puzzle.x, y: puzzle.y + 0.4, z: puzzle.z };
    const crown = this.house.interacts.find((i) => i.id === 'crown');
    if (crown) return { x: crown.x, y: crown.y + 0.4, z: crown.z };
    return { x: b.x, y: b.y + 0.5, z: b.z };
  }

  placeMouse(): void {
    const g = this.g;
    const b = g.body;
    const H = this.house;
    const m = g.mouse.group;
    m.rotation.y = g.heading;
    const R = WHEEL_R;
    const onWheel = g.state === 'ride' || g.state === 'hintro' || g.state === 'hend';
    if (onWheel) {
      const sl = Math.sin(g.lean);
      const cl = Math.cos(g.lean);
      const ch = Math.cos(g.heading);
      const sh = Math.sin(g.heading);
      H.wheel.position.set(b.x, b.y + R, b.z);
      H.wheel.rotation.set(0, g.heading, g.lean);
      m.position.set(b.x - sl * ch * R, b.y + R + cl * R - 0.03, b.z + sl * sh * R);
      g.mouse.roll = g.lean;
      H.wheel.visible = true;
    } else {
      m.position.set(b.x, b.y, b.z);
      g.mouse.roll = 0;
      H.wheel.position.set(this.wheelAt.x, this.wheelAt.y + R, this.wheelAt.z);
      H.wheel.rotation.set(0, H.wheel.rotation.y, 0);
      H.wheel.visible = true;
    }
    m.scale.setScalar(1 + Math.max(0, this.fat) * 0.2);
  }

  tickCommon(dt: number): void {
    const g = this.g;
    const H = this.house;
    const b = g.body;
    H.update(dt, g.t);
    H.playerLight.position.set(b.x, b.y + (g.state === 'ride' ? 2 * WHEEL_R : 0.9), b.z);
    // the personal light cools back to its warm colour after a hit
    H.playerLight.color.lerp(WARM_LIGHT, 1 - Math.exp(-dt * 3));
    if (g.state === 'ride' && g.grounded) H.wheelSpin.rotation.x += (Math.hypot(g.vx, g.vz) * dt) / WHEEL_R;
  }

  // ------------------------------------------------------------------ debug
  dbgInvuln() {
    this.inv = 100;
  }
  dbgHuman(zone: number) {
    this.debugHuman(zone);
  }
  dbgCat(n: number) {
    this.fat = Math.max(this.fat, n);
    this.g.set({ fat: this.fat });
  }
  dbgEnding(id: string) {
    this.triggerEnding(id);
  }
  dbgRevealAll() {
    for (const d of DISTRICTS) this.visited.add(d.id);
    this.g.set({ districts: [...this.visited] });
  }
  dbgAffection(n: number) {
    this.affection = n;
    this.addAffection(0, 'test');
  }
  dbgFat(n: number) {
    this.fat = n;
    this.g.set({ fat: n });
  }
  dbgCrowns(n: number) {
    this.crowns = n;
    this.g.set({ crowns: n });
  }
  dbgEnd(id: string) {
    this.triggerEnding(id);
  }
  dbgDefeat(id: string) {
    const r = this.house.rulers.find((q) => q.def.id === id);
    if (r && r.alive) this.defeatRuler(r);
  }
  dbgMission(id: string) {
    this.completeMission(id, true);
  }
  dbgSolve(id: string) {
    const p = this.house.interacts.find((q) => q.id === id);
    if (!p || !p.pieces) return;
    for (const q of p.pieces) q.done = true;
    this.solved.add(id);
    p.used = true;
    this.house.setSolved(id);
  }
}
