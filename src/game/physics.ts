/**
 * Tiny purpose-built collision system for a mouse-sized character.
 * Colliders are vertical prisms (rotated boxes or cylinders) with a walkable top,
 * which gives us platforms, ramps and "crawl under it" spaces for free.
 */
export interface Collider {
  kind: 0 | 1; // 0 = box, 1 = cylinder
  x: number;
  z: number;
  hx: number; // half width (box) / radius (cylinder)
  hz: number;
  c: number; // cos(yaw)
  s: number; // sin(yaw)
  y0: number; // bottom
  y1: number; // top (at local -z end for ramps)
  y1b: number; // top at local +z end (== y1 when flat)
  walk: boolean;
  solid: boolean;
  cam: boolean;
  on: boolean;
  tag: string;
}
export interface ColOpts {
  walk?: boolean;
  solid?: boolean;
  cam?: boolean;
  tag?: string;
}
export interface Body {
  x: number;
  y: number;
  z: number;
  r: number;
  h: number;
}
export interface Hit {
  nx: number;
  nz: number;
  col: Collider | null;
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

export function boxCol(x: number, z: number, w: number, d: number, y0: number, y1: number, yaw = 0, o: ColOpts = {}): Collider {
  return {
    kind: 0, x, z, hx: w / 2, hz: d / 2, c: Math.cos(yaw), s: Math.sin(yaw), y0, y1, y1b: y1,
    walk: o.walk ?? true, solid: o.solid ?? true, cam: o.cam ?? true, on: true, tag: o.tag ?? '',
  };
}

export function cylCol(x: number, z: number, r: number, y0: number, y1: number, o: ColOpts = {}): Collider {
  return {
    kind: 1, x, z, hx: r, hz: r, c: 1, s: 0, y0, y1, y1b: y1,
    walk: o.walk ?? true, solid: o.solid ?? true, cam: o.cam ?? true, on: true, tag: o.tag ?? '',
  };
}

/** A wedge whose top rises from yA (local -z end) to yB (local +z end). */
export function rampCol(x: number, z: number, w: number, d: number, yA: number, yB: number, yaw = 0, o: ColOpts = {}): Collider {
  const c = boxCol(x, z, w, d, 0, yA, yaw, { cam: false, ...o });
  c.y1b = yB;
  return c;
}

/** Height of the collider's top surface at a point, or -Infinity when outside its footprint. */
export function topAt(c: Collider, px: number, pz: number, pad = 0): number {
  const dx = px - c.x;
  const dz = pz - c.z;
  if (c.kind === 1) {
    const r = c.hx + pad;
    return dx * dx + dz * dz <= r * r ? c.y1 : -Infinity;
  }
  const lx = dx * c.c - dz * c.s;
  const lz = dx * c.s + dz * c.c;
  if (Math.abs(lx) > c.hx + pad || Math.abs(lz) > c.hz + pad) return -Infinity;
  if (c.y1b === c.y1) return c.y1;
  const t = clamp((lz + c.hz) / (2 * c.hz), 0, 1);
  return c.y1 + (c.y1b - c.y1) * t;
}

/** Push the body out of anything it cannot step onto or crawl under. */
export function collide(b: Body, cols: Collider[], step: number, hit: Hit): boolean {
  let any = false;
  for (let iter = 0; iter < 3; iter++) {
    let moved = false;
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (!c.on || !c.solid) continue;
      if (c.y0 >= b.y + b.h) continue;
      const dx = b.x - c.x;
      const dz = b.z - c.z;
      if (c.kind === 1) {
        const rr = c.hx + b.r;
        const d2 = dx * dx + dz * dz;
        if (d2 >= rr * rr) continue;
        if (c.y1 <= b.y + step) continue;
        const d = Math.sqrt(d2) || 1e-4;
        const nx = dx / d;
        const nz = dz / d;
        b.x = c.x + nx * rr;
        b.z = c.z + nz * rr;
        hit.nx = nx;
        hit.nz = nz;
        hit.col = c;
        moved = any = true;
        continue;
      }
      const lx = dx * c.c - dz * c.s;
      const lz = dx * c.s + dz * c.c;
      const cx = clamp(lx, -c.hx, c.hx);
      const cz = clamp(lz, -c.hz, c.hz);
      const ox = lx - cx;
      const oz = lz - cz;
      const d2 = ox * ox + oz * oz;
      if (d2 >= b.r * b.r) continue;
      let top = c.y1;
      if (c.y1b !== c.y1) top = c.y1 + (c.y1b - c.y1) * ((cz + c.hz) / (2 * c.hz));
      if (top <= b.y + step) continue;
      let nlx: number;
      let nlz: number;
      let push: number;
      if (d2 > 1e-10) {
        const d = Math.sqrt(d2);
        nlx = ox / d;
        nlz = oz / d;
        push = b.r - d;
      } else {
        const px = c.hx - Math.abs(lx);
        const pz = c.hz - Math.abs(lz);
        if (px < pz) {
          nlx = lx < 0 ? -1 : 1;
          nlz = 0;
          push = px + b.r;
        } else {
          nlx = 0;
          nlz = lz < 0 ? -1 : 1;
          push = pz + b.r;
        }
      }
      const wx = nlx * c.c + nlz * c.s;
      const wz = -nlx * c.s + nlz * c.c;
      b.x += wx * push;
      b.z += wz * push;
      hit.nx = wx;
      hit.nz = wz;
      hit.col = c;
      moved = any = true;
    }
    if (!moved) break;
  }
  return any;
}

/** Highest walkable surface under the body that it can stand on / step up to. */
export function groundAt(b: Body, cols: Collider[], step: number): number {
  let g = 0;
  const pad = b.r * 0.35;
  for (let i = 0; i < cols.length; i++) {
    const c = cols[i];
    if (!c.on || !c.walk) continue;
    const t = topAt(c, b.x, b.z, pad);
    if (t > g && t <= b.y + step + 1e-3) g = t;
  }
  return g;
}

/** Lowest underside above the body's head (for bumping the head when jumping under things). */
export function ceilingAt(b: Body, cols: Collider[]): number {
  let ceil = Infinity;
  const head = b.y + b.h - 0.06;
  for (let i = 0; i < cols.length; i++) {
    const c = cols[i];
    if (!c.on || !c.solid || c.y0 < head || c.y0 >= ceil) continue;
    if (topAt(c, b.x, b.z, b.r * 0.6) > -Infinity) ceil = c.y0;
  }
  return ceil;
}

/** Distance along a ray to the first camera-blocking collider (or maxT). */
export function rayHit(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxT: number, cols: Collider[]): number {
  let best = maxT;
  for (let i = 0; i < cols.length; i++) {
    const c = cols[i];
    if (!c.on || !c.cam) continue;
    const px = ox - c.x;
    const pz = oz - c.z;
    const lx = px * c.c - pz * c.s;
    const lz = px * c.s + pz * c.c;
    const ldx = dx * c.c - dz * c.s;
    const ldz = dx * c.s + dz * c.c;
    const hx = c.kind === 1 ? c.hx * 0.86 : c.hx;
    const hz = c.kind === 1 ? c.hx * 0.86 : c.hz;
    const top = Math.max(c.y1, c.y1b);
    let t0 = 0;
    let t1 = best;
    let ok = true;
    const slab = (o: number, d: number, lo: number, hi: number) => {
      if (Math.abs(d) < 1e-8) {
        if (o < lo || o > hi) ok = false;
        return;
      }
      let a = (lo - o) / d;
      let bb = (hi - o) / d;
      if (a > bb) {
        const t = a;
        a = bb;
        bb = t;
      }
      if (a > t0) t0 = a;
      if (bb < t1) t1 = bb;
      if (t0 > t1) ok = false;
    };
    slab(lx, ldx, -hx, hx);
    if (!ok) continue;
    slab(oy, dy, c.y0, top);
    if (!ok) continue;
    slab(lz, ldz, -hz, hz);
    if (!ok || t0 <= 1e-4) continue;
    if (t0 < best) best = t0;
  }
  return best;
}

export interface Ledge {
  x: number;
  y: number;
  z: number;
}

/**
 * Parkour: look for the edge of a walkable surface just above the body that it is moving towards.
 * Works for thin slabs (table tops, shelves) as well as solid blocks.
 */
export function ledgeProbe(b: Body, cols: Collider[], dx: number, dz: number, step: number, reach: number, out: Ledge): boolean {
  let best = Infinity;
  for (let i = 0; i < cols.length; i++) {
    const c = cols[i];
    if (!c.on || !c.walk || !c.solid || c.y1 !== c.y1b) continue;
    const rise = c.y1 - b.y;
    if (rise <= step || rise > reach) continue;
    const px = b.x - c.x;
    const pz = b.z - c.z;
    let ux: number;
    let uz: number;
    let d: number;
    let inset: number;
    if (c.kind === 1) {
      const d0 = Math.hypot(px, pz);
      if (d0 <= c.hx) continue;
      d = d0 - c.hx;
      ux = -px / d0;
      uz = -pz / d0;
      inset = Math.min(0.42, c.hx * 0.8);
    } else {
      const lx = px * c.c - pz * c.s;
      const lz = px * c.s + pz * c.c;
      const ox = clamp(lx, -c.hx, c.hx) - lx;
      const oz = clamp(lz, -c.hz, c.hz) - lz;
      d = Math.hypot(ox, oz);
      if (d < 1e-4) continue;
      ux = (ox * c.c + oz * c.s) / d;
      uz = (-ox * c.s + oz * c.c) / d;
      inset = Math.min(0.42, Math.min(c.hx, c.hz) * 0.8);
    }
    if (d > b.r + 0.3 || ux * dx + uz * dz < 0.25 || d >= best) continue;
    best = d;
    out.x = b.x + ux * (d + inset);
    out.z = b.z + uz * (d + inset);
    out.y = c.y1;
  }
  return best < Infinity;
}
