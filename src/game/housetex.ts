import * as THREE from 'three';
import { rng } from './fx';

function canvasTex(w: number, h: number, draw: (x: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d')!;
  draw(x);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** Vertical striped wallpaper with a subtle damask dot lattice. */
export function wallpaperTexture(base: string, stripe: string, motif: string, seed = 1): THREE.CanvasTexture {
  const r = rng(seed);
  return canvasTex(256, 256, (x) => {
    x.fillStyle = base;
    x.fillRect(0, 0, 256, 256);
    x.fillStyle = stripe;
    for (let i = 0; i < 256; i += 32) x.fillRect(i, 0, 14, 256);
    // damask-ish dots
    x.fillStyle = motif;
    for (let ry = 0; ry < 4; ry++) {
      for (let rx = 0; rx < 8; rx++) {
        const px = rx * 32 + 23 + (ry % 2 ? 8 : 0);
        const py = ry * 64 + 32;
        x.save();
        x.translate(px % 256, py);
        x.rotate(Math.PI / 4);
        x.fillRect(-4, -4, 8, 8);
        x.restore();
        x.beginPath();
        x.arc(px % 256, py, 2.2, 0, 6.3);
        x.fill();
      }
    }
    // grime
    for (let i = 0; i < 40; i++) {
      x.fillStyle = `rgba(20,12,6,${0.03 + r() * 0.05})`;
      x.fillRect(r() * 256, r() * 256, 8 + r() * 30, 4 + r() * 10);
    }
  });
}

/** Wood plank floor running along Y. */
export function woodFloorTexture(base: string, gap: string, seed = 1): THREE.CanvasTexture {
  const r = rng(seed);
  return canvasTex(256, 256, (x) => {
    x.fillStyle = base;
    x.fillRect(0, 0, 256, 256);
    const pw = 32;
    for (let p = 0; p < 256; p += pw) {
      const shade = 0.9 + r() * 0.2;
      x.fillStyle = `rgba(0,0,0,${(1 - shade) * 0.35})`;
      x.fillRect(p, 0, pw, 256);
      // grain
      x.strokeStyle = 'rgba(40,22,10,0.25)';
      x.lineWidth = 1;
      for (let gLine = 0; gLine < 5; gLine++) {
        const gx = p + 4 + r() * (pw - 8);
        x.beginPath();
        x.moveTo(gx, 0);
        x.bezierCurveTo(gx + 3, 80, gx - 3, 170, gx + 2, 256);
        x.stroke();
      }
      // butt joints
      const jy = r() * 256;
      x.fillStyle = gap;
      x.fillRect(p, jy, pw, 2);
      // plank gap
      x.fillStyle = gap;
      x.fillRect(p, 0, 2, 256);
    }
    // knots
    for (let i = 0; i < 6; i++) {
      const kx = r() * 256;
      const ky = r() * 256;
      const gr = x.createRadialGradient(kx, ky, 0, kx, ky, 7);
      gr.addColorStop(0, 'rgba(35,18,8,0.7)');
      gr.addColorStop(1, 'rgba(35,18,8,0)');
      x.fillStyle = gr;
      x.beginPath();
      x.arc(kx, ky, 7, 0, 6.3);
      x.fill();
    }
  });
}

/** Stylised Persian rug: border bands + centre medallion. */
export function rugTexture(edge: string, field: string, motif: string): THREE.CanvasTexture {
  return canvasTex(512, 384, (x) => {
    x.fillStyle = field;
    x.fillRect(0, 0, 512, 384);
    // border bands
    const bands: Array<[number, string]> = [[0, edge], [14, motif], [26, edge], [40, field]];
    for (const [o, col] of bands) {
      x.strokeStyle = col;
      x.lineWidth = o === 40 ? 4 : 12;
      x.strokeRect(o + 6, o + 6, 512 - o * 2 - 12, 384 - o * 2 - 12);
    }
    // border diamonds
    x.fillStyle = motif;
    for (let i = 0; i < 24; i++) {
      const px = 34 + i * 19;
      for (const py of [20, 364]) {
        x.save();
        x.translate(px, py);
        x.rotate(Math.PI / 4);
        x.fillRect(-5, -5, 10, 10);
        x.restore();
      }
    }
    for (let i = 0; i < 16; i++) {
      const py = 34 + i * 19.5;
      for (const px of [20, 492]) {
        x.save();
        x.translate(px, py);
        x.rotate(Math.PI / 4);
        x.fillRect(-5, -5, 10, 10);
        x.restore();
      }
    }
    // centre medallion
    x.save();
    x.translate(256, 192);
    for (const [rx, ry, col] of [[150, 100, edge], [120, 78, motif], [88, 56, edge], [52, 32, field]] as const) {
      x.fillStyle = col;
      x.beginPath();
      x.ellipse(0, 0, rx, ry, 0, 0, 6.3);
      x.fill();
    }
    x.fillStyle = motif;
    x.beginPath();
    x.ellipse(0, 0, 20, 13, 0, 0, 6.3);
    x.fill();
    x.restore();
    // corner flourishes
    x.strokeStyle = motif;
    x.lineWidth = 5;
    for (const [cx, cy, sx, sy] of [[70, 66, 1, 1], [442, 66, -1, 1], [70, 318, 1, -1], [442, 318, -1, -1]] as const) {
      x.beginPath();
      x.arc(cx, cy, 34, 0, 6.3);
      x.stroke();
      x.beginPath();
      x.moveTo(cx, cy);
      x.lineTo(cx + sx * 44, cy + sy * 30);
      x.stroke();
    }
    // weave noise
    x.fillStyle = 'rgba(0,0,0,0.05)';
    for (let i = 0; i < 512; i += 3) x.fillRect(i, 0, 1, 384);
  });
}

/** Round braided rug: concentric rings. */
export function rugRoundTexture(cols: string[]): THREE.CanvasTexture {
  return canvasTex(256, 256, (x) => {
    for (let i = cols.length - 1; i >= 0; i--) {
      x.fillStyle = cols[i % cols.length];
      x.beginPath();
      x.arc(128, 128, 14 + i * (114 / cols.length), 0, 6.3);
      x.fill();
    }
    x.strokeStyle = 'rgba(0,0,0,0.12)';
    x.lineWidth = 2;
    for (let a = 0; a < 48; a++) {
      x.beginPath();
      x.moveTo(128 + Math.cos((a / 48) * 6.28) * 14, 128 + Math.sin((a / 48) * 6.28) * 14);
      x.lineTo(128 + Math.cos((a / 48) * 6.28) * 128, 128 + Math.sin((a / 48) * 6.28) * 128);
      x.stroke();
    }
  });
}

/** Heavy curtain folds. */
export function curtainTexture(base: string, dark: string, light: string): THREE.CanvasTexture {
  return canvasTex(256, 256, (x) => {
    for (let i = 0; i < 256; i++) {
      const f = Math.sin((i / 256) * Math.PI * 8);
      x.fillStyle = f > 0.25 ? light : f < -0.25 ? dark : base;
      x.globalAlpha = 0.85;
      x.fillRect(i, 0, 1, 256);
    }
    x.globalAlpha = 1;
    const gr = x.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, 'rgba(0,0,0,0.25)');
    gr.addColorStop(0.25, 'rgba(0,0,0,0)');
    gr.addColorStop(1, 'rgba(0,0,0,0.35)');
    x.fillStyle = gr;
    x.fillRect(0, 0, 256, 256);
  });
}

/** Cosy plaid blanket. */
export function blanketTexture(c1: string, c2: string, c3: string): THREE.CanvasTexture {
  return canvasTex(256, 256, (x) => {
    x.fillStyle = c1;
    x.fillRect(0, 0, 256, 256);
    x.globalAlpha = 0.55;
    x.fillStyle = c2;
    for (let i = 0; i < 256; i += 42) {
      x.fillRect(i, 0, 18, 256);
      x.fillRect(0, i, 256, 18);
    }
    x.globalAlpha = 0.4;
    x.fillStyle = c3;
    for (let i = 21; i < 256; i += 42) {
      x.fillRect(i, 0, 3, 256);
      x.fillRect(0, i, 256, 3);
    }
    x.globalAlpha = 1;
  });
}

/** Clock face with roman numerals. */
export function clockFaceTexture(): THREE.CanvasTexture {
  return canvasTex(256, 256, (x) => {
    x.fillStyle = '#efe3c8';
    x.beginPath();
    x.arc(128, 128, 124, 0, 6.3);
    x.fill();
    x.strokeStyle = '#5a3c1e';
    x.lineWidth = 10;
    x.beginPath();
    x.arc(128, 128, 118, 0, 6.3);
    x.stroke();
    x.fillStyle = '#3a2a18';
    x.font = 'bold 26px Georgia, serif';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    const numerals = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
    numerals.forEach((n, i) => {
      const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
      x.fillText(n, 128 + Math.cos(a) * 92, 128 + Math.sin(a) * 92);
    });
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * Math.PI * 2;
      const big = i % 5 === 0;
      x.strokeStyle = '#3a2a18';
      x.lineWidth = big ? 4 : 1.5;
      x.beginPath();
      x.moveTo(128 + Math.cos(a) * (big ? 104 : 110), 128 + Math.sin(a) * (big ? 104 : 110));
      x.lineTo(128 + Math.cos(a) * 114, 128 + Math.sin(a) * 114);
      x.stroke();
    }
    x.fillStyle = '#8a6a2a';
    x.beginPath();
    x.arc(128, 128, 9, 0, 6.3);
    x.fill();
  });
}

/** Vertical flame gradient sprite (white core → transparent). */
export function flameTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const x = c.getContext('2d')!;
  const gr = x.createRadialGradient(32, 84, 4, 32, 70, 52);
  gr.addColorStop(0, 'rgba(255,246,220,1)');
  gr.addColorStop(0.25, 'rgba(255,205,110,0.95)');
  gr.addColorStop(0.55, 'rgba(255,130,40,0.6)');
  gr.addColorStop(0.85, 'rgba(180,50,10,0.15)');
  gr.addColorStop(1, 'rgba(120,20,0,0)');
  x.fillStyle = gr;
  // teardrop shape via ellipse mask
  x.save();
  x.beginPath();
  x.ellipse(32, 70, 26, 52, 0, 0, 6.3);
  x.clip();
  x.fillRect(0, 0, 64, 128);
  x.restore();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Warm volumetric shaft (tinted). v=0 top (bright) → v=1 floor. */
export function shaftTintTexture(r: number, g: number, b: number, seed = 5): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const x = c.getContext('2d')!;
  const rand = rng(seed);
  const img = x.createImageData(128, 256);
  const streak: number[] = [];
  for (let i = 0; i < 128; i++) streak.push(0.55 + 0.45 * Math.sin(i * 0.21 + rand() * 0.8) * Math.sin(i * 0.063 + 1.3));
  for (let y = 0; y < 256; y++) {
    const v = y / 255;
    const fall = Math.pow(1 - v, 1.25) * (0.35 + 0.65 * Math.min(1, v * 6));
    for (let i = 0; i < 128; i++) {
      const u = i / 127;
      const side = Math.pow(Math.sin(u * Math.PI), 1.4);
      const a = Math.max(0, fall * side * streak[i]);
      const o = (y * 128 + i) * 4;
      img.data[o] = r;
      img.data[o + 1] = g;
      img.data[o + 2] = b;
      img.data[o + 3] = Math.round(a * 255);
    }
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Small heraldic banner for a ruler's throne. */
export function bannerTexture(bg: string, trim: string, glyph: string): THREE.CanvasTexture {
  return canvasTex(128, 192, (x) => {
    x.fillStyle = bg;
    x.fillRect(0, 0, 128, 192);
    x.fillStyle = trim;
    x.fillRect(0, 0, 128, 10);
    x.fillRect(0, 0, 10, 192);
    x.fillRect(118, 0, 10, 192);
    x.beginPath();
    x.moveTo(0, 192);
    x.lineTo(64, 150);
    x.lineTo(128, 192);
    x.closePath();
    x.fillStyle = '#00000000';
    x.fill();
    x.globalCompositeOperation = 'destination-out';
    x.beginPath();
    x.moveTo(44, 192);
    x.lineTo(64, 168);
    x.lineTo(84, 192);
    x.closePath();
    x.fill();
    x.globalCompositeOperation = 'source-over';
    x.fillStyle = trim;
    x.font = 'bold 64px Georgia, serif';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText(glyph, 64, 84);
  });
}

/** Book pages texture for open books / scattered paper. */
export function pageTexture(): THREE.CanvasTexture {
  const r = rng(21);
  return canvasTex(128, 160, (x) => {
    x.fillStyle = '#f2ead6';
    x.fillRect(0, 0, 128, 160);
    x.fillStyle = 'rgba(90,70,45,0.75)';
    for (let y = 22; y < 145; y += 11) {
      const w = 84 + r() * 24;
      x.fillRect(12, y, w, 3);
    }
    x.fillStyle = '#7a2a1a';
    x.font = 'bold 15px Georgia, serif';
    x.fillText('Chapter IV', 12, 16);
  });
}

/** Starry night sky seen through bedroom windows. */
export function nightSkyTexture(): THREE.CanvasTexture {
  const r = rng(77);
  return canvasTex(256, 160, (x) => {
    const gr = x.createLinearGradient(0, 0, 0, 160);
    gr.addColorStop(0, '#060a1c');
    gr.addColorStop(0.7, '#101c44');
    gr.addColorStop(1, '#24355e');
    x.fillStyle = gr;
    x.fillRect(0, 0, 256, 160);
    for (let i = 0; i < 130; i++) {
      x.fillStyle = `rgba(255,255,255,${0.3 + r() * 0.7})`;
      const s = r() > 0.92 ? 2.4 : 1.2;
      x.fillRect(r() * 256, r() * 150, s, s);
    }
    // moon
    x.fillStyle = '#f4ecd4';
    x.beginPath();
    x.arc(205, 42, 20, 0, 6.3);
    x.fill();
    x.fillStyle = 'rgba(200,205,220,0.5)';
    x.beginPath();
    x.arc(199, 38, 5, 0, 6.3);
    x.arc(211, 48, 3.5, 0, 6.3);
    x.fill();
  });
}

/** Patchwork quilt: warm squares and stars, inspired by the bedroom reference. */
export function patchworkTexture(): THREE.CanvasTexture {
  const r = rng(64);
  const cols = ['#b8645e', '#c99a5a', '#7a94b8', '#8aa87a', '#d8c8a8', '#a87a94', '#c8694a', '#6a8a9a'];
  return canvasTex(384, 384, (x) => {
    const n = 6;
    const s = 384 / n;
    for (let iy = 0; iy < n; iy++) {
      for (let ix = 0; ix < n; ix++) {
        x.fillStyle = cols[Math.floor(r() * cols.length)];
        x.fillRect(ix * s, iy * s, s, s);
        // stitched cross / star in half the squares
        if ((ix + iy) % 2 === 0) {
          x.strokeStyle = 'rgba(255,248,232,0.6)';
          x.lineWidth = 3;
          x.beginPath();
          x.moveTo(ix * s + s * 0.5, iy * s + s * 0.2);
          x.lineTo(ix * s + s * 0.5, iy * s + s * 0.8);
          x.moveTo(ix * s + s * 0.2, iy * s + s * 0.5);
          x.lineTo(ix * s + s * 0.8, iy * s + s * 0.5);
          x.stroke();
        } else {
          x.fillStyle = 'rgba(255,248,232,0.22)';
          x.beginPath();
          x.arc(ix * s + s / 2, iy * s + s / 2, s * 0.22, 0, 6.3);
          x.fill();
        }
        x.strokeStyle = 'rgba(60,40,30,0.24)';
        x.lineWidth = 2;
        x.strokeRect(ix * s, iy * s, s, s);
      }
    }
    // soft fabric wear
    for (let i = 0; i < 500; i++) {
      x.fillStyle = `rgba(255,255,255,${0.02 + r() * 0.04})`;
      x.fillRect(r() * 384, r() * 384, 2, 1);
    }
  });
}

/** A stormy landscape painting for above the mantel (living-room reference). */
export function paintingTexture(): THREE.CanvasTexture {
  const r = rng(31);
  return canvasTex(256, 192, (x) => {
    const sky = x.createLinearGradient(0, 0, 0, 192);
    sky.addColorStop(0, '#d8d2c4');
    sky.addColorStop(0.45, '#a8a89e');
    sky.addColorStop(1, '#5a5a52');
    x.fillStyle = sky;
    x.fillRect(0, 0, 256, 192);
    // bank of cloud
    x.fillStyle = 'rgba(70,70,64,0.35)';
    for (let i = 0; i < 12; i++) {
      x.beginPath();
      x.ellipse(42 + i * 16, 58 + Math.sin(i) * 12, 34, 15, 0, 0, 6.3);
      x.fill();
    }
    // dark horizon
    x.fillStyle = '#4a4a44';
    x.fillRect(0, 116, 256, 20);
    x.fillStyle = '#3a3a34';
    for (let i = 0; i < 255; i += 3) {
      const h = 12 + Math.sin(i * 0.08) * 6 + r() * 6;
      x.fillRect(i, 132 - h, 3, h);
    }
    x.fillStyle = '#26261f';
    x.fillRect(0, 148, 256, 44);
    x.fillStyle = 'rgba(255,240,210,0.25)';
    x.beginPath();
    x.ellipse(190, 96, 10, 6, 0, 0, 6.3);
    x.fill();
  });
}

/** Mantel dial face: the digits 0–3 at N, E, S, W; a red hand turns to select one. */
export function dialFaceTexture(): THREE.CanvasTexture {
  return canvasTex(128, 128, (x) => {
    x.fillStyle = '#efe3c8';
    x.beginPath();
    x.arc(64, 64, 62, 0, 6.3);
    x.fill();
    x.strokeStyle = '#6a4a24';
    x.lineWidth = 5;
    x.stroke();
    x.fillStyle = '#3a2a18';
    x.font = 'bold 26px Georgia, serif';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    const nums = ['0', '1', '2', '3'];
    nums.forEach((n, i) => {
      const a = (i / 4) * Math.PI * 2 - Math.PI / 2;
      x.fillText(n, 64 + Math.cos(a) * 38, 64 + Math.sin(a) * 38);
    });
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      x.strokeStyle = '#6a4a24';
      x.lineWidth = 1.4;
      x.beginPath();
      x.moveTo(64 + Math.cos(a) * 55, 64 + Math.sin(a) * 55);
      x.lineTo(64 + Math.cos(a) * 60, 64 + Math.sin(a) * 60);
      x.stroke();
    }
  });
}

/** A little book cover with its title (candle-order clue in the study). */
export function bookTitleTexture(title: string): THREE.CanvasTexture {
  return canvasTex(128, 96, (x) => {
    x.fillStyle = '#2e2a44';
    x.fillRect(0, 0, 128, 96);
    x.fillStyle = '#c9a84a';
    x.fillRect(8, 8, 112, 80);
    x.fillStyle = '#2e2a44';
    x.fillRect(13, 13, 102, 70);
    x.fillStyle = '#f2e8ce';
    x.font = 'bold 17px Georgia, serif';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText(title, 64, 48);
    x.strokeStyle = '#c9a84a';
    x.lineWidth = 2;
    x.strokeRect(19, 19, 90, 58);
  });
}

/** Warm mesh of string lights, used on the colony's little houses. */
export function fairyLightsTexture(): THREE.CanvasTexture {
  const r = rng(12);
  return canvasTex(128, 128, (x) => {
    x.fillStyle = 'rgba(0,0,0,0)';
    x.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 18; i++) {
      const px = 8 + r() * 112;
      const py = 8 + r() * 112;
      const gr = x.createRadialGradient(px, py, 0, px, py, 12);
      gr.addColorStop(0, 'rgba(255,236,170,0.95)');
      gr.addColorStop(1, 'rgba(255,180,80,0)');
      x.fillStyle = gr;
      x.fillRect(px - 12, py - 12, 24, 24);
    }
  });
}
