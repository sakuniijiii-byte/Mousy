/**
 * All sound is synthesised with WebAudio — no audio files to download.
 * A generated impulse response gives everything a damp-basement reverb.
 */
export class Sfx {
  ctx: AudioContext | null = null;
  muted = false;
  private master!: GainNode;
  private wet!: GainNode;
  private noiseBuf!: AudioBuffer;
  private rollGain!: GainNode;
  private rollFilter!: BiquadFilterNode;
  private fireGain!: GainNode;
  private dripT = 2.5;
  private creakT = 8;
  private crackleT = 0.5;
  private birdT = 1.5;
  private tickT = 0;
  private bed: GainNode[] = [];
  /** 0 = damp basement, 1 = sunny kitchen */
  mode = 0;

  start() {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const AC: typeof AudioContext | undefined =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    const master = (this.master = ctx.createGain());
    master.gain.value = this.muted ? 0 : 0.85;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 5;
    master.connect(comp);
    comp.connect(ctx.destination);

    const len = ctx.sampleRate * 2;
    const nb = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = nb.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = nb;

    const irLen = Math.floor(ctx.sampleRate * 2.4);
    const ir = ctx.createBuffer(2, irLen, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const c = ir.getChannelData(ch);
      for (let i = 0; i < irLen; i++) c[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / irLen, 2.8);
    }
    const conv = ctx.createConvolver();
    conv.buffer = ir;
    const wet = (this.wet = ctx.createGain());
    wet.gain.value = 0.55;
    wet.connect(conv);
    conv.connect(master);

    // Room tone: low rumble + faint air hiss + a slow detuned drone.
    const chain = (freq: number, type: BiquadFilterType, q: number, gain: number) => {
      const src = this.loopNoise();
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      const g = ctx.createGain();
      g.gain.value = gain;
      src.connect(f);
      f.connect(g);
      g.connect(master);
      return { f, g };
    };
    this.bed.push(chain(130, 'lowpass', 0.7, 0.5).g);
    chain(2600, 'bandpass', 0.4, 0.012);
    for (const [f, g] of [[49, 0.05], [73.6, 0.028], [98.4, 0.012]] as const) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      const og = ctx.createGain();
      og.gain.value = g;
      const l = ctx.createOscillator();
      l.frequency.value = 0.07 + Math.random() * 0.1;
      const lg = ctx.createGain();
      lg.gain.value = g * 0.6;
      l.connect(lg);
      lg.connect(og.gain);
      const bedG = ctx.createGain();
      this.bed.push(bedG);
      o.connect(og);
      og.connect(bedG);
      bedG.connect(master);
      o.start();
      l.start();
    }
    const roll = chain(300, 'bandpass', 1.1, 0);
    this.rollGain = roll.g;
    this.rollFilter = roll.f;
    const fire = chain(520, 'bandpass', 0.5, 0);
    this.fireGain = fire.g;
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.85, this.ctx.currentTime, 0.05);
  }

  suspend(s: boolean) {
    if (!this.ctx) return;
    if (s) void this.ctx.suspend();
    else void this.ctx.resume();
  }

  private loopNoise() {
    const ctx = this.ctx!;
    const s = ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    s.loop = true;
    s.start(0, Math.random() * 1.5);
    return s;
  }

  private out(g: GainNode, wet: number) {
    g.connect(this.master);
    if (wet > 0) {
      const w = this.ctx!.createGain();
      w.gain.value = wet;
      g.connect(w);
      w.connect(this.wet);
    }
  }

  private blip(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, wet = 0.3, delay = 0) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + Math.min(0.012, dur * 0.3));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    this.out(g, wet);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private burst(dur: number, vol: number, type: BiquadFilterType, freq: number, q = 1, wet = 0.2, delay = 0) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const s = ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + Math.min(0.008, dur * 0.3));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f);
    f.connect(g);
    this.out(g, wet);
    s.start(t, Math.random() * 1.5, dur + 0.05);
  }

  /** Swap the ambience between chapters. */
  setMode(m: number) {
    this.mode = m;
    if (!this.ctx) return;
    for (const g of this.bed) g.gain.setTargetAtTime(m === 1 ? 0.22 : 1, this.ctx.currentTime, 0.6);
  }
  crumb(n: number) {
    const f = 880 * Math.pow(1.0595, (n % 8) * 2);
    this.blip('triangle', f, f * 1.5, 0.16, 0.1, 0.4);
    this.blip('sine', f * 2, f * 3, 0.12, 0.04, 0.4, 0.04);
  }
  checkpoint() {
    [659.3, 880, 1318.5].forEach((f, i) => this.blip('triangle', f, f, 0.3, 0.09, 0.5, i * 0.09));
  }
  mantle() {
    this.burst(0.09, 0.07, 'bandpass', 1500, 2, 0.2);
    this.burst(0.07, 0.06, 'bandpass', 2100, 2, 0.2, 0.08);
  }
  kick() {
    this.burst(0.05, 0.1, 'highpass', 1500, 0.7, 0.25);
    this.blip('sine', 260, 120, 0.08, 0.1, 0.2);
  }
  pop() {
    this.blip('sine', 180, 900, 0.18, 0.3, 0.4);
    this.blip('square', 1200, 1800, 0.05, 0.06, 0.4);
    this.burst(0.12, 0.25, 'bandpass', 900, 1, 0.4);
    this.blip('triangle', 1568, 1568, 0.5, 0.08, 0.6, 0.1);
  }
  sizzle() {
    this.burst(0.5, 0.3, 'highpass', 3500, 0.7, 0.3);
    this.blip('sine', 2400, 3800, 0.2, 0.14, 0.4);
  }
  whoosh() {
    this.burst(0.35, 0.12, 'bandpass', 700, 0.8, 0.3);
  }
  private chirp(vol = 1) {
    const base = 2600 + Math.random() * 1600;
    const n = 2 + Math.floor(Math.random() * 4);
    for (let i = 0; i < n; i++) this.blip('sine', base * (1 + Math.random() * 0.15), base * (0.8 + Math.random() * 0.5), 0.07, (0.012 + Math.random() * 0.012) * vol, 0.9, i * 0.11);
  }
  shoot() {
    this.blip('square', 900, 300, 0.09, 0.05, 0.2);
    this.burst(0.05, 0.05, 'highpass', 2000, 0.7, 0.2);
  }
  boing() {
    this.blip('sine', 180, 620, 0.28, 0.22, 0.3);
    this.blip('triangle', 360, 900, 0.2, 0.06, 0.3, 0.03);
  }
  stomp() {
    this.blip('sine', 220, 70, 0.14, 0.3, 0.2);
    this.burst(0.07, 0.16, 'lowpass', 900, 0.7, 0.2);
  }
  squash() {
    this.blip('sine', 420, 90, 0.16, 0.2, 0.3);
    this.burst(0.12, 0.12, 'bandpass', 700, 1, 0.3);
  }
  croak() {
    for (let i = 0; i < 4; i++) this.blip('sawtooth', 95 - i * 4, 70, 0.11, 0.09, 0.6, i * 0.13);
  }
  ouch() {
    this.blip('sine', 1900, 700, 0.2, 0.16, 0.3);
    this.blip('square', 600, 250, 0.12, 0.05, 0.3);
  }
  buzzUp() {
    this.blip('sawtooth', 160, 260, 0.5, 0.04, 0.3);
  }
  step(v: number) {
    this.burst(0.03, 0.035 + v * 0.05, 'highpass', 2200 + Math.random() * 1200, 0.7, 0.25);
  }
  squeak(pitch = 1) {
    this.blip('sine', 2300 * pitch, 3500 * pitch, 0.07, 0.11, 0.5);
    this.blip('sine', 3400 * pitch, 2000 * pitch, 0.1, 0.09, 0.5, 0.07);
  }
  sniff() {
    for (let i = 0; i < 3; i++) this.burst(0.075, 0.07, 'bandpass', 3000 + i * 300, 1.4, 0.2, i * 0.12);
  }
  drip() {
    const f = 1300 + Math.random() * 700;
    this.blip('sine', f, f * 0.42, 0.09, 0.1, 0.9);
    this.blip('sine', f * 1.5, f * 0.8, 0.05, 0.03, 0.9, 0.05);
  }
  rummage() {
    for (let i = 0; i < 6; i++) this.burst(0.06, 0.09, 'bandpass', 1100 + Math.random() * 1600, 1.5, 0.25, i * 0.11 + Math.random() * 0.04);
  }
  jump() {
    this.burst(0.05, 0.05, 'highpass', 1800, 0.7, 0.2);
  }
  land(v: number) {
    this.blip('sine', 150, 55, 0.12, Math.min(0.3, 0.08 + v * 0.012), 0.25);
    this.burst(0.05, 0.06, 'lowpass', 700, 0.7, 0.2);
  }
  thud(v: number) {
    this.blip('sine', 170, 48, 0.2, Math.min(0.5, 0.12 + v * 0.03), 0.4);
    this.burst(0.1, Math.min(0.3, 0.06 + v * 0.02), 'lowpass', 500, 0.7, 0.3);
  }
  lid() {
    this.burst(0.55, 0.16, 'bandpass', 620, 2.2, 0.4);
    this.blip('sine', 120, 60, 0.16, 0.25, 0.4, 0.62);
    this.burst(0.08, 0.2, 'lowpass', 900, 0.7, 0.4, 0.62);
  }
  found() {
    [523.3, 659.3, 784, 1046.5, 1318.5].forEach((f, i) => {
      this.blip('triangle', f, f, 0.55, 0.13, 0.6, i * 0.11);
      this.blip('sine', f * 2, f * 2, 0.4, 0.035, 0.6, i * 0.11);
    });
  }
  win() {
    [392, 523.3, 659.3, 784, 1046.5, 1318.5, 1568].forEach((f, i) => this.blip('triangle', f, f, 0.8, 0.12, 0.7, i * 0.13));
  }
  smash() {
    this.burst(0.45, 0.5, 'highpass', 700, 0.7, 0.5);
    this.blip('sine', 160, 40, 0.3, 0.5, 0.4);
    for (let i = 0; i < 10; i++) {
      const f = 600 + Math.random() * 2200;
      this.blip('square', f, f * 0.97, 0.22, 0.05, 0.6, Math.random() * 0.7);
    }
  }
  clank() {
    const f = 700 + Math.random() * 1500;
    this.blip('square', f, f * 0.97, 0.16, 0.035, 0.6);
  }
  buzz() {
    this.blip('sawtooth', 100, 100, 0.1, 0.02, 0.2);
  }
  splash() {
    this.burst(0.18, 0.1, 'bandpass', 1800, 0.8, 0.5);
  }
  click() {
    this.blip('sine', 900, 600, 0.05, 0.07, 0);
  }

  /** Per-frame: continuous layers + random ambience. */
  update(dt: number, rollSpeed: number, fireProx: number, active: boolean) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    this.rollGain.gain.setTargetAtTime(Math.min(0.5, rollSpeed * 0.035), t, 0.08);
    this.rollFilter.frequency.setTargetAtTime(180 + rollSpeed * 55, t, 0.08);
    this.fireGain.gain.setTargetAtTime(fireProx * 0.11, t, 0.2);
    if (!active) return;
    if (this.mode === 3) {
      // inside the house: a patient clock, floorboards settling, birds muffled through the glass
      this.tickT -= dt;
      if (this.tickT <= 0) {
        this.tickT = 1;
        this.blip('square', 1500, 1250, 0.018, 0.012, 0.8);
      }
      this.creakT -= dt;
      if (this.creakT <= 0) {
        this.creakT = 13 + Math.random() * 18;
        const f = 64 + Math.random() * 46;
        this.blip('sawtooth', f, f * 1.22, 1.0, 0.014, 0.9);
        this.burst(0.35, 0.022, 'lowpass', 200, 0.7, 0.9, 0.4);
      }
      this.birdT -= dt;
      if (this.birdT <= 0) {
        this.birdT = 1.6 + Math.random() * 4.5;
        this.chirp(0.3);
      }
      this.crackleT -= dt;
      if (this.crackleT <= 0 && fireProx > 0.05) {
        this.crackleT = 0.08 + Math.random() * 0.5;
        this.burst(0.02, 0.1 * fireProx, 'highpass', 2500 + Math.random() * 2500, 0.7, 0.2);
      }
      return;
    }
    if (this.mode >= 1) {
      // birdsong through the open window (or all around, in the garden) and a wall clock
      this.birdT -= dt;
      if (this.birdT <= 0) {
        this.birdT = (this.mode === 2 ? 0.4 : 0.7) + Math.random() * 3.2;
        this.chirp();
      }
      this.tickT -= dt;
      if (this.mode === 2) return;
      if (this.tickT <= 0) {
        this.tickT = 1;
        this.blip('square', 2200, 2000, 0.012, 0.008, 0.5);
      }
      return;
    }
    this.dripT -= dt;
    if (this.dripT <= 0) {
      this.dripT = 1.6 + Math.random() * 3.2;
      this.drip();
    }
    this.creakT -= dt;
    if (this.creakT <= 0) {
      this.creakT = 14 + Math.random() * 22;
      // a distant creak from the house above
      const f = 90 + Math.random() * 60;
      this.blip('sawtooth', f, f * 1.25, 0.7, 0.012, 1);
      this.burst(0.25, 0.03, 'lowpass', 260, 0.7, 1, 0.5);
    }
    this.crackleT -= dt;
    if (this.crackleT <= 0) {
      this.crackleT = 0.08 + Math.random() * 0.5;
      if (fireProx > 0.05) this.burst(0.02, 0.1 * fireProx, 'highpass', 2500 + Math.random() * 2500, 0.7, 0.2);
    }
  }
}
