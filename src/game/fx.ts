import * as THREE from 'three';

/** Small deterministic PRNG so the basement looks the same on every load. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function tex(c: HTMLCanvasElement, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Soft radial blob: used for glows, sparkles, scent wisps and the contact shadow. */
export function glowTexture(r = 255, g = 255, b = 255, core = 0.25): THREE.CanvasTexture {
  const [c, x] = canvas(128, 128);
  const gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, `rgba(${r},${g},${b},1)`);
  gr.addColorStop(core, `rgba(${r},${g},${b},0.45)`);
  gr.addColorStop(0.6, `rgba(${r},${g},${b},0.1)`);
  gr.addColorStop(1, `rgba(${r},${g},${b},0)`);
  x.fillStyle = gr;
  x.fillRect(0, 0, 128, 128);
  return tex(c);
}

/** Moonlight "cookie": a grimy 3-pane cellar window projected by the spot light. */
export function cookieTexture(): THREE.CanvasTexture {
  const [c, x] = canvas(256, 256);
  const r = rng(7);
  x.fillStyle = '#000';
  x.fillRect(0, 0, 256, 256);
  const w = 206;
  const h = 103;
  const x0 = (256 - w) / 2;
  const y0 = (256 - h) / 2;
  const gr = x.createLinearGradient(0, y0, 0, y0 + h);
  gr.addColorStop(0, '#ffffff');
  gr.addColorStop(1, '#b9c4d6');
  x.fillStyle = gr;
  x.fillRect(x0, y0, w, h);
  // dirt
  for (let i = 0; i < 90; i++) {
    const px = x0 + r() * w;
    const py = y0 + r() * h;
    const rad = 4 + r() * 22;
    const g2 = x.createRadialGradient(px, py, 0, px, py, rad);
    g2.addColorStop(0, `rgba(0,0,0,${0.12 + r() * 0.3})`);
    g2.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g2;
    x.fillRect(px - rad, py - rad, rad * 2, rad * 2);
  }
  // mullions
  x.fillStyle = '#000';
  x.fillRect(x0 + w / 3 - 4, y0, 8, h);
  x.fillRect(x0 + (2 * w) / 3 - 4, y0, 8, h);
  // black frame so nothing leaks around the edges
  x.lineWidth = 6;
  x.strokeStyle = '#000';
  x.strokeRect(x0 - 3, y0 - 3, w + 6, h + 6);
  return tex(c);
}

/** Dirty moonlit glass for the window itself. */
export function glassTexture(): THREE.CanvasTexture {
  const [c, x] = canvas(256, 128);
  const r = rng(11);
  const gr = x.createLinearGradient(0, 0, 0, 128);
  gr.addColorStop(0, '#cfe0ff');
  gr.addColorStop(1, '#6d86b8');
  x.fillStyle = gr;
  x.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 160; i++) {
    const px = r() * 256;
    const py = r() * 128;
    const rad = 3 + r() * 26;
    const g2 = x.createRadialGradient(px, py, 0, px, py, rad);
    g2.addColorStop(0, `rgba(20,24,30,${0.1 + r() * 0.32})`);
    g2.addColorStop(1, 'rgba(20,24,30,0)');
    x.fillStyle = g2;
    x.fillRect(px - rad, py - rad, rad * 2, rad * 2);
  }
  const edge = x.createLinearGradient(0, 0, 0, 128);
  edge.addColorStop(0, 'rgba(10,12,16,0.1)');
  edge.addColorStop(0.75, 'rgba(10,12,16,0.25)');
  edge.addColorStop(1, 'rgba(10,12,16,0.8)');
  x.fillStyle = edge;
  x.fillRect(0, 0, 256, 128);
  return tex(c);
}

/** Vertical god-ray gradient with soft sides and streaks. */
export function shaftTexture(): THREE.CanvasTexture {
  const [c, x] = canvas(128, 256);
  const r = rng(3);
  const img = x.createImageData(128, 256);
  const streak: number[] = [];
  for (let i = 0; i < 128; i++) streak.push(0.55 + 0.45 * Math.sin(i * 0.21 + r() * 0.8) * Math.sin(i * 0.063 + 1.3));
  for (let y = 0; y < 256; y++) {
    const v = y / 255; // 0 = top (window), 1 = floor
    const fall = Math.pow(1 - v, 1.25) * (0.35 + 0.65 * Math.min(1, v * 6));
    for (let i = 0; i < 128; i++) {
      const u = i / 127;
      const side = Math.pow(Math.sin(u * Math.PI), 1.4);
      const a = Math.max(0, fall * side * streak[i]);
      const o = (y * 128 + i) * 4;
      img.data[o] = 190;
      img.data[o + 1] = 212;
      img.data[o + 2] = 255;
      img.data[o + 3] = Math.round(a * 255);
    }
  }
  x.putImageData(img, 0, 0);
  return tex(c);
}

/** Corner cobweb. */
export function webTexture(seed: number): THREE.CanvasTexture {
  const [c, x] = canvas(256, 256);
  const r = rng(seed);
  x.strokeStyle = 'rgba(225,230,240,0.55)';
  x.lineWidth = 1;
  const rays = 9;
  const ang: number[] = [];
  for (let i = 0; i <= rays; i++) ang.push((i / rays) * (Math.PI / 2) + (r() - 0.5) * 0.06);
  for (const a of ang) {
    x.beginPath();
    x.moveTo(0, 0);
    x.lineTo(Math.cos(a) * 300, Math.sin(a) * 300);
    x.stroke();
  }
  for (let ring = 1; ring <= 11; ring++) {
    const rad = ring * 21 + r() * 6;
    x.beginPath();
    for (let i = 0; i < rays; i++) {
      const a0 = ang[i];
      const a1 = ang[i + 1];
      const sag = 0.9 - r() * 0.05;
      const mx = Math.cos((a0 + a1) / 2) * rad * sag;
      const my = Math.sin((a0 + a1) / 2) * rad * sag;
      if (i === 0) x.moveTo(Math.cos(a0) * rad, Math.sin(a0) * rad);
      x.quadraticCurveTo(mx, my, Math.cos(a1) * rad, Math.sin(a1) * rad);
    }
    x.stroke();
  }
  // dusty clumps
  for (let i = 0; i < 40; i++) {
    const a = r() * (Math.PI / 2);
    const d = r() * 230;
    const rad = 2 + r() * 9;
    const g2 = x.createRadialGradient(Math.cos(a) * d, Math.sin(a) * d, 0, Math.cos(a) * d, Math.sin(a) * d, rad);
    g2.addColorStop(0, 'rgba(210,215,225,0.28)');
    g2.addColorStop(1, 'rgba(210,215,225,0)');
    x.fillStyle = g2;
    x.fillRect(Math.cos(a) * d - rad, Math.sin(a) * d - rad, rad * 2, rad * 2);
  }
  // fade towards the outer edge
  x.globalCompositeOperation = 'destination-in';
  const fade = x.createRadialGradient(0, 0, 60, 0, 0, 256);
  fade.addColorStop(0, 'rgba(0,0,0,1)');
  fade.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = fade;
  x.fillRect(0, 0, 256, 256);
  return tex(c);
}

/** Paper page with handwritten-looking notes (a clue or letter). */
export function noteTexture(lines: string[]): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 320;
  const x = c.getContext('2d')!;
  x.fillStyle = '#efe6cf';
  x.fillRect(0, 0, 256, 320);
  x.fillStyle = 'rgba(120,90,50,0.12)';
  for (let i = 0; i < 30; i++) x.fillRect(Math.random() * 256, Math.random() * 320, 20 + Math.random() * 60, 2);
  x.fillStyle = '#3b2c1d';
  x.font = 'italic 20px Georgia, serif';
  lines.forEach((l, i) => x.fillText(l, 18, 56 + i * 34));
  const t = tex(c);
  return t;
}

/** Blotchy alpha stain for floor grime decals. */
export function stainTexture(seed: number): THREE.CanvasTexture {
  const [c, x] = canvas(128, 128);
  const r = rng(seed);
  for (let i = 0; i < 26; i++) {
    const a = r() * Math.PI * 2;
    const d = r() * 34;
    const px = 64 + Math.cos(a) * d;
    const py = 64 + Math.sin(a) * d;
    const rad = 10 + r() * 22;
    const g2 = x.createRadialGradient(px, py, 0, px, py, rad);
    g2.addColorStop(0, `rgba(0,0,0,${0.16 + r() * 0.2})`);
    g2.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g2;
    x.fillRect(px - rad, py - rad, rad * 2, rad * 2);
  }
  return tex(c);
}

/** The mouse hole: a dark arch with warm light at the end of the tunnel. */
export function holeTexture(): THREE.CanvasTexture {
  const [c, x] = canvas(128, 128);
  x.clearRect(0, 0, 128, 128);
  x.beginPath();
  x.moveTo(14, 128);
  x.lineTo(14, 62);
  x.bezierCurveTo(14, 4, 114, 4, 114, 62);
  x.lineTo(114, 128);
  x.closePath();
  x.fillStyle = '#020202';
  x.fill();
  x.save();
  x.clip();
  const g2 = x.createRadialGradient(64, 104, 2, 64, 96, 60);
  g2.addColorStop(0, 'rgba(255,214,140,1)');
  g2.addColorStop(0.35, 'rgba(255,160,70,0.55)');
  g2.addColorStop(1, 'rgba(255,140,50,0)');
  x.fillStyle = g2;
  x.fillRect(0, 0, 128, 128);
  x.restore();
  return tex(c);
}

/** Wax-rind texture for the lathe-built cheese wheel (u = around, v = along the profile). */
export function cheeseTexture(): THREE.CanvasTexture {
  const W = 512;
  const H = 256;
  const [c, x] = canvas(W, H);
  const r = rng(42);
  const Y = (v: number) => (1 - v) * H; // CanvasTexture flips Y
  x.fillStyle = '#e6ad33';
  x.fillRect(0, 0, W, H);
  // faces (v 0..0.143 and 0.857..1) are paler
  for (const [v0, v1] of [[0, 0.16], [0.84, 1]]) {
    x.fillStyle = '#f3cb62';
    x.fillRect(0, Y(v1), W, Y(v0) - Y(v1));
  }
  // side band
  x.fillStyle = '#d99a26';
  x.fillRect(0, Y(0.6), W, Y(0.4) - Y(0.6));
  x.fillStyle = 'rgba(120,60,10,0.25)';
  x.fillRect(0, Y(0.515), W, 3);
  // speckle
  for (let i = 0; i < 2600; i++) {
    x.fillStyle = r() > 0.5 ? 'rgba(255,240,190,0.10)' : 'rgba(120,70,10,0.10)';
    x.fillRect(r() * W, r() * H, 1 + r() * 2, 1 + r() * 2);
  }
  // wedge score lines on both faces: makes the rolling readable
  x.strokeStyle = 'rgba(130,75,12,0.55)';
  x.lineWidth = 3;
  for (let k = 0; k < 8; k++) {
    const u = (k / 8) * W + 6;
    for (const [v0, v1] of [[0.05, 0.2], [0.8, 0.95]]) {
      x.beginPath();
      x.moveTo(u, Y(v0));
      x.lineTo(u, Y(v1));
      x.stroke();
    }
  }
  // holes
  for (let i = 0; i < 34; i++) {
    const u = r() * W;
    const onSide = r() > 0.55;
    const v = onSide ? 0.43 + r() * 0.14 : r() > 0.5 ? 0.07 + r() * 0.07 : 0.86 + r() * 0.07;
    const rad = 3 + r() * 6;
    const g2 = x.createRadialGradient(u, Y(v), 0, u, Y(v), rad);
    g2.addColorStop(0, 'rgba(110,60,8,0.75)');
    g2.addColorStop(0.7, 'rgba(150,90,14,0.5)');
    g2.addColorStop(1, 'rgba(150,90,14,0)');
    x.fillStyle = g2;
    x.beginPath();
    x.ellipse(u, Y(v), rad * 1.5, rad, 0, 0, Math.PI * 2);
    x.fill();
  }
  // red wax seal in the middle of each face, with a cream ring
  for (const [v0, v1, ring] of [[0, 0.05, 0.058], [0.95, 1, 0.942]]) {
    x.fillStyle = '#b3241c';
    x.fillRect(0, Y(v1), W, Y(v0) - Y(v1));
    x.fillStyle = '#f7e6b8';
    x.fillRect(0, Y(ring) - 1.5, W, 3);
  }
  const t = tex(c);
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** A rounded wheel of cheese. Axis is local Y; radius R, thickness T. */
export function cheeseGeometry(R: number, T: number): THREE.LatheGeometry {
  const h = T / 2;
  const pts = [
    new THREE.Vector2(0.0001, -h),
    new THREE.Vector2(R - 0.07, -h),
    new THREE.Vector2(R - 0.02, -h + 0.03),
    new THREE.Vector2(R, -h + 0.08),
    new THREE.Vector2(R, h - 0.08),
    new THREE.Vector2(R - 0.02, h - 0.03),
    new THREE.Vector2(R - 0.07, h),
    new THREE.Vector2(0.0001, h),
  ];
  return new THREE.LatheGeometry(pts, 40);
}

/**
 * Floating dust motes. They wrap around the camera so there is always dust nearby,
 * and they only light up near the bulb or inside the moonbeam.
 */
export class Dust {
  readonly points: THREE.Points;
  private mat: THREE.ShaderMaterial;

  constructor(
    count: number, moonPos: THREE.Vector3, moonDir: THREE.Vector3, bulb: THREE.Vector3,
    beam: { col: [number, number, number]; start: number; r: number } = { col: [0.55, 0.7, 1.0], start: 20, r: 3.6 },
  ) {
    const r = rng(99);
    const pos = new Float32Array(count * 3);
    const seed = new Float32Array(count * 3);
    for (let i = 0; i < count * 3; i++) {
      pos[i] = r() * 40;
      seed[i] = r();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3));
    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uCam: { value: new THREE.Vector3() },
        uBox: { value: new THREE.Vector3(26, 14, 26) },
        uBulb: { value: bulb.clone() },
        uBulbI: { value: 1 },
        uMoonP: { value: moonPos.clone() },
        uMoonD: { value: moonDir.clone() },
        uSize: { value: 30 },
        uBeamCol: { value: new THREE.Vector3(...beam.col) },
        uBeamStart: { value: beam.start },
        uBeamR: { value: beam.r },
      },
      vertexShader: /* glsl */ `
        uniform float uTime; uniform vec3 uCam; uniform vec3 uBox; uniform vec3 uBulb; uniform float uBulbI;
        uniform vec3 uMoonP; uniform vec3 uMoonD; uniform float uSize; uniform vec3 uBeamCol; uniform float uBeamStart; uniform float uBeamR;
        attribute vec3 aSeed; varying vec3 vCol;
        void main() {
          vec3 p = position + vec3(sin(uTime * 0.11 + aSeed.x * 6.28) * 0.7, uTime * 0.04 * (0.3 + aSeed.y), cos(uTime * 0.09 + aSeed.z * 6.28) * 0.7);
          p = mod(p - uCam + uBox * 0.5, uBox) - uBox * 0.5 + uCam;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float d = -mv.z;
          gl_PointSize = uSize * (0.5 + aSeed.x) / max(d, 0.3);
          vec3 tb = p - uBulb;
          float lb = uBulbI * 1.4 / (1.0 + dot(tb, tb) * 0.03);
          vec3 v = p - uMoonP; float tt = dot(v, uMoonD);
          float lm = smoothstep(uBeamR, uBeamR * 0.25, length(v - uMoonD * tt)) * step(uBeamStart, tt) * 1.6;
          float tw = 0.55 + 0.45 * sin(uTime * (0.6 + aSeed.y) + aSeed.z * 20.0);
          float fade = smoothstep(0.25, 1.4, d) * (1.0 - smoothstep(uBox.x * 0.36, uBox.x * 0.5, d));
          vCol = (vec3(1.0, 0.78, 0.5) * lb + uBeamCol * lm + vec3(0.035)) * tw * fade;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vCol;
        void main() {
          float a = smoothstep(0.5, 0.05, length(gl_PointCoord - 0.5));
          gl_FragColor = vec4(vCol * a, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  /** Move the point light that illuminates the motes (defaults to a fixed lamp). */
  setBulb(v: THREE.Vector3) {
    (this.mat.uniforms.uBulb.value as THREE.Vector3).copy(v);
  }

  update(t: number, cam: THREE.Vector3, bulbI: number, pixelRatio: number) {
    const u = this.mat.uniforms;
    u.uTime.value = t;
    (u.uCam.value as THREE.Vector3).copy(cam);
    u.uBulbI.value = bulbI;
    u.uSize.value = 30 * pixelRatio;
  }
}

/** Pooled soft additive sprites: scent wisps, sparkles, splashes, plaster dust. */
export class Puffs {
  readonly points: THREE.Points;
  private pos: Float32Array;
  private col: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private max: Float32Array;
  private tint: Float32Array;
  private next = 0;

  constructor(private n: number, map: THREE.Texture, size: number, private gravity = 0, private drag = 1.2) {
    this.pos = new Float32Array(n * 3);
    this.col = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.tint = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.max = new Float32Array(n).fill(1);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    const mat = new THREE.PointsMaterial({
      map, size, sizeAttenuation: true, vertexColors: true, transparent: true,
      depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
  }

  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, r: number, g: number, b: number) {
    const i = this.next;
    this.next = (this.next + 1) % this.n;
    const o = i * 3;
    this.pos[o] = x;
    this.pos[o + 1] = y;
    this.pos[o + 2] = z;
    this.vel[o] = vx;
    this.vel[o + 1] = vy;
    this.vel[o + 2] = vz;
    this.tint[o] = r;
    this.tint[o + 1] = g;
    this.tint[o + 2] = b;
    this.life[i] = life;
    this.max[i] = life;
  }

  update(dt: number) {
    const dk = Math.exp(-this.drag * dt);
    for (let i = 0; i < this.n; i++) {
      const o = i * 3;
      if (this.life[i] <= 0) {
        if (this.col[o] !== 0 || this.col[o + 1] !== 0 || this.col[o + 2] !== 0) this.col[o] = this.col[o + 1] = this.col[o + 2] = 0;
        continue;
      }
      this.life[i] -= dt;
      this.vel[o + 1] -= this.gravity * dt;
      this.vel[o] *= dk;
      this.vel[o + 1] *= dk;
      this.vel[o + 2] *= dk;
      this.pos[o] += this.vel[o] * dt;
      this.pos[o + 1] += this.vel[o + 1] * dt;
      this.pos[o + 2] += this.vel[o + 2] * dt;
      const f = Math.max(0, Math.sin(Math.PI * Math.min(1, Math.max(0, this.life[i] / this.max[i]))));
      this.col[o] = this.tint[o] * f;
      this.col[o + 1] = this.tint[o + 1] * f;
      this.col[o + 2] = this.tint[o + 2] * f;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }
}
