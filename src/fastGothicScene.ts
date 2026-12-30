import * as THREE from 'three';

export type FastLocationId =
  | 'cathedral'
  | 'moon'
  | 'battlefield'
  | 'ocean'
  | 'desert'
  | 'other_realm';

export interface FastWorldController {
  root: THREE.Group;
  setLocation: (id: FastLocationId) => void;
  getLocation: () => FastLocationId;
  update: (time: number, dt: number, flameAccent?: THREE.Color) => void;
  applyTheme: (colors: {
    trimMetal: THREE.Color;
    flameAccent: THREE.Color;
    ambientTint: THREE.Color;
    fogColor: THREE.Color;
  }) => void;
  dispose: () => void;
  triangleEstimate: () => number;
}

// =========================================================================
// Deterministic PRNG & Multi-Octave Value Noise
// =========================================================================
function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function hash2D(ix: number, iy: number, seed: number): number {
  let h = (ix * 374761393 + iy * 668265263 + seed * 1442695041) | 0;
  h = ((h ^ (h >> 13)) * 1274126177) | 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

function tileableNoise(x: number, y: number, period: number, seed: number): number {
  const gx = x * period;
  const gy = y * period;
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);
  const fx = gx - ix;
  const fy = gy - iy;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const x0 = ((ix % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y0 = ((iy % period) + period) % period;
  const y1 = (y0 + 1) % period;
  const a = hash2D(x0, y0, seed);
  const b = hash2D(x1, y0, seed);
  const c = hash2D(x0, y1, seed);
  const d = hash2D(x1, y1, seed);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

function fbmTileable(u: number, v: number, basePeriod: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let p = basePeriod;
  for (let i = 0; i < octaves; i++) {
    sum += tileableNoise(u, v, p, seed + i * 31) * amp;
    norm += amp;
    amp *= 0.5;
    p *= 2;
  }
  return sum / norm;
}

// =========================================================================
// Full 4-Channel Cathedral-Grade PBR Texture Stack Generator
// (Replicates option8_cathedral.glb: baseColor + tangent normal + rough + emissive)
// =========================================================================
interface PBRTextureStack {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  emissiveMap?: THREE.CanvasTexture;
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return [c, c.getContext('2d')!];
}

function finishTexture(
  canvas: HTMLCanvasElement,
  repeat: number,
  isColor: boolean
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = 4;
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a real RGB tangent-space normal map via Sobel filtering on a heightfield.
 * This is the #1 reason Cathedral stone/obsidian catches warm & cool rim light convincingly.
 */
function buildNormalFromHeight(
  height: Float32Array,
  size: number,
  strength: number,
  repeat: number
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(size);
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const sample = (x: number, y: number) =>
    height[((y + size) % size) * size + ((x + size) % size)];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);
      const idx = (y * size + x) * 4;
      d[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return finishTexture(c, repeat, false);
}

function createWeatheredStonePBR(
  baseRGB: [number, number, number],
  creviceRGB: [number, number, number],
  repeat: number,
  seed: number,
  opts: { blocks?: boolean; roughMin?: number; roughMax?: number; normalStr?: number; emissiveRGB?: [number, number, number] } = {}
): PBRTextureStack {
  const size = 256;
  const height = new Float32Array(size * size);
  const [albedoC, aCtx] = makeCanvas(size);
  const [roughC, rCtx] = makeCanvas(size);
  const aImg = aCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const rMin = opts.roughMin ?? 0.55;
  const rMax = opts.roughMax ?? 0.94;

  let eC: HTMLCanvasElement | null = null;
  let eCtx: CanvasRenderingContext2D | null = null;
  let eImg: ImageData | null = null;
  if (opts.emissiveRGB) {
    [eC, eCtx] = makeCanvas(size);
    eImg = eCtx.createImageData(size, size);
  }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      let h = fbmTileable(u, v, 4, 4, seed);
      const micro = fbmTileable(u, v, 16, 2, seed + 17);
      h = h * 0.72 + micro * 0.28;

      let mortar = 1;
      if (opts.blocks) {
        const rows = 4;
        const cols = 4;
        const row = Math.floor(v * rows);
        const offset = (row % 2) * 0.5;
        const bx = (u * cols + offset) % 1;
        const by = (v * rows) % 1;
        const edge = Math.min(bx, 1 - bx, by, 1 - by);
        mortar = Math.min(1, edge / 0.065);
        h = h * (0.28 + 0.72 * mortar) + (mortar < 1 ? 0 : 0.14 * (hash2D(Math.floor(u * cols + offset), row, seed) - 0.5));
      }

      height[y * size + x] = h;
      const blend = Math.max(0, Math.min(1, h * 0.85 * mortar + 0.12));
      const idx = (y * size + x) * 4;
      aImg.data[idx] = Math.round(creviceRGB[0] + (baseRGB[0] - creviceRGB[0]) * blend);
      aImg.data[idx + 1] = Math.round(creviceRGB[1] + (baseRGB[1] - creviceRGB[1]) * blend);
      aImg.data[idx + 2] = Math.round(creviceRGB[2] + (baseRGB[2] - creviceRGB[2]) * blend);
      aImg.data[idx + 3] = 255;

      const rv = Math.round((rMax - (rMax - rMin) * blend) * 255);
      rImg.data[idx] = rv;
      rImg.data[idx + 1] = rv;
      rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;

      if (eImg && opts.emissiveRGB) {
        // Subtle vein emission inside deep cracks (Cathedral rune-vein trick!)
        const vein = Math.max(0, 1 - mortar * 2.2) * (0.4 + 0.6 * micro);
        eImg.data[idx] = Math.round(opts.emissiveRGB[0] * vein);
        eImg.data[idx + 1] = Math.round(opts.emissiveRGB[1] * vein);
        eImg.data[idx + 2] = Math.round(opts.emissiveRGB[2] * vein);
        eImg.data[idx + 3] = 255;
      }
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  const stack: PBRTextureStack = {
    map: finishTexture(albedoC, repeat, true),
    normalMap: buildNormalFromHeight(height, size, opts.normalStr ?? 3.2, repeat),
    roughnessMap: finishTexture(roughC, repeat, false),
  };
  if (eC && eCtx && eImg) {
    eCtx.putImageData(eImg, 0, 0);
    stack.emissiveMap = finishTexture(eC, repeat, true);
  }
  return stack;
}

function createLunarRegolithPBR(repeat: number): PBRTextureStack {
  const size = 256;
  const height = new Float32Array(size * size);
  const [albedoC, aCtx] = makeCanvas(size);
  const [roughC, rCtx] = makeCanvas(size);
  const aImg = aCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const rand = seededRand(404);

  // Pre-stamp craters with raised bright ejecta rims and shadowed bowls
  const craters: { cx: number; cy: number; r: number; depth: number }[] = [];
  for (let i = 0; i < 36; i++) {
    craters.push({ cx: rand(), cy: rand(), r: 0.025 + rand() * 0.09, depth: 0.25 + rand() * 0.55 });
  }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      let h = fbmTileable(u, v, 5, 4, 401) * 0.55 + fbmTileable(u, v, 18, 2, 419) * 0.15;
      for (const cr of craters) {
        let dx = u - cr.cx;
        let dy = v - cr.cy;
        if (dx > 0.5) dx -= 1; if (dx < -0.5) dx += 1;
        if (dy > 0.5) dy -= 1; if (dy < -0.5) dy += 1;
        const d = Math.hypot(dx, dy) / cr.r;
        if (d < 1.35) {
          if (d < 0.82) h -= (1 - (d / 0.82) ** 2) * cr.depth * 0.65;
          else {
            const rim = Math.sin(((d - 0.82) / 0.53) * Math.PI);
            h += rim * cr.depth * 0.36;
          }
        }
      }
      height[y * size + x] = h;
      const t = Math.max(0, Math.min(1, h + 0.12));
      const base = Math.round(78 + t * 116);
      const idx = (y * size + x) * 4;
      aImg.data[idx] = base;
      aImg.data[idx + 1] = base + 3;
      aImg.data[idx + 2] = Math.min(255, base + 10);
      aImg.data[idx + 3] = 255;

      const rv = Math.round((0.97 - t * 0.18) * 255);
      rImg.data[idx] = rv;
      rImg.data[idx + 1] = rv;
      rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;
    }
  }
  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  return {
    map: finishTexture(albedoC, repeat, true),
    normalMap: buildNormalFromHeight(height, size, 4.4, repeat),
    roughnessMap: finishTexture(roughC, repeat, false),
  };
}

function createDesertSandPBR(repeat: number): PBRTextureStack {
  const size = 256;
  const height = new Float32Array(size * size);
  const [albedoC, aCtx] = makeCanvas(size);
  const [roughC, rCtx] = makeCanvas(size);
  const aImg = aCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const warp = fbmTileable(u, v, 3, 3, 521) * 0.16;
      const ripple = Math.sin((v * 22 + warp * 14) * Math.PI * 2) * 0.5 + 0.5;
      const grain = fbmTileable(u, v, 16, 2, 541);
      const h = ripple * 0.62 + grain * 0.38;
      height[y * size + x] = h;
      const idx = (y * size + x) * 4;
      aImg.data[idx] = Math.round(166 + h * 74);
      aImg.data[idx + 1] = Math.round(112 + h * 68);
      aImg.data[idx + 2] = Math.round(58 + h * 46);
      aImg.data[idx + 3] = 255;
      // Sun-baked quartz glints in ripple crests
      const rv = Math.round((0.94 - ripple * 0.28) * 255);
      rImg.data[idx] = rv;
      rImg.data[idx + 1] = rv;
      rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;
    }
  }
  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  return {
    map: finishTexture(albedoC, repeat, true),
    normalMap: buildNormalFromHeight(height, size, 3.6, repeat),
    roughnessMap: finishTexture(roughC, repeat, false),
  };
}

function createBattlefieldMudPBR(repeat: number): PBRTextureStack {
  const size = 256;
  const height = new Float32Array(size * size);
  const [albedoC, aCtx] = makeCanvas(size);
  const [roughC, rCtx] = makeCanvas(size);
  const [emC, eCtx] = makeCanvas(size);
  const aImg = aCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const eImg = eCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const h = fbmTileable(u, v, 4, 4, 613) * 0.78 + fbmTileable(u, v, 16, 2, 619) * 0.22;
      height[y * size + x] = h;
      const isPuddle = h < 0.36;
      const emberCracks = h > 0.78 ? (h - 0.78) * 4.2 : 0;
      const idx = (y * size + x) * 4;
      aImg.data[idx] = Math.round(isPuddle ? 24 : 42 + h * 58);
      aImg.data[idx + 1] = Math.round(isPuddle ? 20 : 30 + h * 38);
      aImg.data[idx + 2] = Math.round(isPuddle ? 19 : 22 + h * 26);
      aImg.data[idx + 3] = 255;

      // Wet reflective rainwater puddles vs matte scorched ash!
      const rv = Math.round((isPuddle ? 0.14 : 0.88 - h * 0.18) * 255);
      rImg.data[idx] = rv;
      rImg.data[idx + 1] = rv;
      rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;

      eImg.data[idx] = Math.round(Math.min(1, emberCracks) * 215);
      eImg.data[idx + 1] = Math.round(Math.min(1, emberCracks) * 65);
      eImg.data[idx + 2] = Math.round(Math.min(1, emberCracks) * 14);
      eImg.data[idx + 3] = 255;
    }
  }
  aCtx.putImageData(aImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  eCtx.putImageData(eImg, 0, 0);
  return {
    map: finishTexture(albedoC, repeat, true),
    normalMap: buildNormalFromHeight(height, size, 4.1, repeat),
    roughnessMap: finishTexture(roughC, repeat, false),
    emissiveMap: finishTexture(emC, repeat, true),
  };
}

// High-detail painted Sky Domes with clouds, Milky Way bands, and horizon glow
function createRichSkyTexture(
  kind: Exclude<FastLocationId, 'cathedral'>
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512);
  const rand = seededRand(kind.length * 131 + 19);

  const g = ctx.createLinearGradient(0, 0, 0, 512);
  if (kind === 'moon') {
    g.addColorStop(0, '#010206');
    g.addColorStop(0.45, '#050a18');
    g.addColorStop(0.75, '#0c162c');
    g.addColorStop(1, '#101826');
  } else if (kind === 'battlefield') {
    g.addColorStop(0, '#100809');
    g.addColorStop(0.32, '#2d1110');
    g.addColorStop(0.55, '#6b2316');
    g.addColorStop(0.68, '#b8481d');
    g.addColorStop(1, '#1a0c0a');
  } else if (kind === 'ocean') {
    g.addColorStop(0, '#040e1c');
    g.addColorStop(0.35, '#09243d');
    g.addColorStop(0.56, '#184b68');
    g.addColorStop(0.70, '#2e6f8c');
    g.addColorStop(1, '#061a29');
  } else if (kind === 'desert') {
    g.addColorStop(0, '#1d142c');
    g.addColorStop(0.28, '#5e2c3e');
    g.addColorStop(0.48, '#bf5f38');
    g.addColorStop(0.62, '#f0a64b');
    g.addColorStop(0.76, '#6e3c22');
    g.addColorStop(1, '#3d2112');
  } else {
    g.addColorStop(0, '#060111');
    g.addColorStop(0.35, '#190633');
    g.addColorStop(0.6, '#391061');
    g.addColorStop(0.78, '#1b1d52');
    g.addColorStop(1, '#090314');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);

  // Milky Way / Nebula swirling wisps
  if (kind === 'moon' || kind === 'other_realm' || kind === 'ocean') {
    ctx.save();
    for (let i = 0; i < 42; i++) {
      const cx = rand() * 512;
      const cy = kind === 'moon' ? 60 + rand() * 220 : 80 + rand() * 200;
      const rx = 38 + rand() * 110;
      const ry = 14 + rand() * 38;
      const col =
        kind === 'other_realm'
          ? i % 2 === 0
            ? 'rgba(168,85,247,0.12)'
            : 'rgba(45,212,191,0.09)'
          : kind === 'moon'
            ? 'rgba(148,184,255,0.055)'
            : 'rgba(110,180,220,0.06)';
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, (rand() - 0.5) * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Painted volumetric dusk/storm cloud strata
  if (kind === 'battlefield' || kind === 'ocean' || kind === 'desert') {
    for (let i = 0; i < 64; i++) {
      const x = rand() * 512;
      const y = 140 + rand() * 175;
      const w = 48 + rand() * 120;
      const h = 10 + rand() * 26;
      const col =
        kind === 'battlefield'
          ? i % 3 === 0 ? 'rgba(255,112,48,0.14)' : 'rgba(24,10,10,0.28)'
          : kind === 'desert'
            ? i % 2 === 0 ? 'rgba(255,204,122,0.18)' : 'rgba(128,44,44,0.14)'
            : i % 2 === 0 ? 'rgba(180,228,255,0.09)' : 'rgba(10,22,38,0.24)';
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Sharp multi-magnitude starfield
  if (kind === 'moon' || kind === 'other_realm' || kind === 'ocean') {
    const count = kind === 'moon' ? 680 : kind === 'other_realm' ? 420 : 280;
    for (let i = 0; i < count; i++) {
      const x = rand() * 512;
      const y = rand() * (kind === 'moon' ? 360 : 270);
      const big = rand() > 0.94;
      const r = big ? 1.5 : 0.65 + rand() * 0.55;
      const a = 0.35 + rand() * 0.65;
      ctx.fillStyle = big && rand() > 0.5 ? `rgba(255,232,190,${a})` : `rgba(218,236,255,${a})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return finishTexture(c, 1, true);
}

function createEarthGlobeTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512);
  const rand = seededRand(888);
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, '#eef6ff');
  g.addColorStop(0.14, '#2a78cf');
  g.addColorStop(0.5, '#0e448f');
  g.addColorStop(0.86, '#14539c');
  g.addColorStop(1, '#dceeff');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);
  // Textured continents
  for (let i = 0; i < 42; i++) {
    ctx.fillStyle = i % 3 === 0 ? '#78854c' : i % 3 === 1 ? '#3c7a48' : '#b89b6a';
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.ellipse(rand() * 512, 90 + rand() * 332, 18 + rand() * 56, 12 + rand() * 34, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Swirling atmospheric cloud bands
  for (let i = 0; i < 65; i++) {
    ctx.fillStyle = `rgba(255,255,255,${0.25 + rand() * 0.42})`;
    ctx.beginPath();
    ctx.ellipse(rand() * 512, rand() * 512, 26 + rand() * 90, 5 + rand() * 14, (rand() - 0.5) * 0.35, 0, Math.PI * 2);
    ctx.fill();
  }
  return finishTexture(c, 1, true);
}

function createVortexPortalTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512);
  const cx = 256, cy = 256;
  ctx.fillStyle = '#060110';
  ctx.fillRect(0, 0, 512, 512);
  const bg = ctx.createRadialGradient(cx, cy, 8, cx, cy, 245);
  bg.addColorStop(0, '#fff2ff');
  bg.addColorStop(0.22, '#e879f9');
  bg.addColorStop(0.48, '#7e22ce');
  bg.addColorStop(0.76, '#1e3a8a');
  bg.addColorStop(1, 'rgba(8,2,18,0)');
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.arc(cx, cy, 248, 0, Math.PI * 2);
  ctx.fill();

  for (let arm = 0; arm < 6; arm++) {
    ctx.strokeStyle = arm % 2 === 0 ? 'rgba(94,234,212,0.55)' : 'rgba(245,208,254,0.5)';
    ctx.lineWidth = 10;
    ctx.beginPath();
    for (let t = 0; t < 52; t++) {
      const r = t * 4.4;
      const a = (arm / 6) * Math.PI * 2 + t * 0.14;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (t === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  return finishTexture(c, 1, true);
}

function createBannerTexture(primaryHex: string, goldHex: string): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128);
  ctx.fillStyle = primaryHex;
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = goldHex;
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 112, 112);
  ctx.fillStyle = goldHex;
  ctx.beginPath();
  ctx.moveTo(64, 24);
  ctx.lineTo(94, 64);
  ctx.lineTo(64, 104);
  ctx.lineTo(34, 64);
  ctx.closePath();
  ctx.fill();
  return finishTexture(c, 1, true);
}

// =========================================================================
// Reusable Cathedral-Style 3-Layer Volumetric Brazier Builder
// =========================================================================
interface BrazierHandles {
  group: THREE.Group;
  flames: THREE.Mesh[];
  light?: THREE.PointLight;
}

function buildDetailedBrazier(
  stoneMat: THREE.Material,
  ironMat: THREE.Material,
  coreColor: number,
  midColor: number,
  outerColor: number,
  includePointLight = false
): BrazierHandles {
  const g = new THREE.Group();
  const flames: THREE.Mesh[] = [];

  // Stepped carved plinth
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.32, 0.95), stoneMat);
  base.position.y = 0.16;
  base.receiveShadow = true;
  g.add(base);
  const sub = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.18, 0.76), stoneMat);
  sub.position.y = 0.40;
  g.add(sub);

  // Wrought-iron bowl & vertical ribs
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.25, 0.34, 10), ironMat);
  bowl.position.y = 0.72;
  g.add(bowl);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.48, 0.045), ironMat);
    rib.position.set(Math.cos(a) * 0.42, 0.88, Math.sin(a) * 0.42);
    rib.rotation.z = -Math.cos(a) * 0.14;
    rib.rotation.x = Math.sin(a) * 0.14;
    g.add(rib);
  }
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.032, 6, 16), ironMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 1.04;
  g.add(rim);

  // Glowing charred ember mound
  const embers = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.28, 1),
    new THREE.MeshStandardMaterial({ color: 0x22100c, emissive: outerColor, emissiveIntensity: 1.6, roughness: 0.9 })
  );
  embers.scale.set(1, 0.45, 1);
  embers.position.y = 0.88;
  g.add(embers);

  // 3-Layer Concentric Volumetric Flame (Core -> Mid -> Outer) just like option8_cathedral.glb!
  const outer = new THREE.Mesh(
    new THREE.ConeGeometry(0.32, 0.88, 9),
    new THREE.MeshBasicMaterial({ color: outerColor, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  outer.position.y = 1.28;
  g.add(outer);
  const mid = new THREE.Mesh(
    new THREE.ConeGeometry(0.22, 0.72, 8),
    new THREE.MeshBasicMaterial({ color: midColor, transparent: true, opacity: 0.78, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  mid.position.y = 1.24;
  g.add(mid);
  const core = new THREE.Mesh(
    new THREE.ConeGeometry(0.11, 0.50, 7),
    new THREE.MeshBasicMaterial({ color: coreColor, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  core.position.y = 1.18;
  g.add(core);
  flames.push(outer, mid, core);

  let light: THREE.PointLight | undefined;
  if (includePointLight) {
    light = new THREE.PointLight(midColor, 4.6, 12, 1.5);
    light.position.y = 1.52;
    g.add(light);
  }
  return { group: g, flames, light };
}

// =========================================================================
// Detailed Articulated Roaming Creatures for Other Realm (8 live entities!)
// =========================================================================
interface RoamingCreature {
  group: THREE.Group;
  kind: 'drake' | 'eye_sentinel' | 'shadow_hound' | 'astral_manta';
  orbitRadius: number;
  orbitSpeed: number;
  orbitPhase: number;
  baseY: number;
  leftWing?: THREE.Object3D;
  rightWing?: THREE.Object3D;
  legs?: THREE.Object3D[];
  tail?: THREE.Object3D;
  ringA?: THREE.Object3D;
  ringB?: THREE.Object3D;
  iris?: THREE.Object3D;
}

function createOtherRealmCreatures(obsMat: THREE.Material, runeMat: THREE.Material): { container: THREE.Group; list: RoamingCreature[] } {
  const container = new THREE.Group();
  const list: RoamingCreature[] = [];

  const wingMat = new THREE.MeshStandardMaterial({
    color: 0x581c87,
    emissive: 0x3b0764,
    emissiveIntensity: 0.9,
    roughness: 0.48,
    metalness: 0.15,
    side: THREE.DoubleSide,
  });
  const mantaMat = new THREE.MeshStandardMaterial({
    color: 0x0e7490,
    emissive: 0x06b6d4,
    emissiveIntensity: 0.85,
    roughness: 0.3,
    transparent: true,
    opacity: 0.86,
    side: THREE.DoubleSide,
  });
  const magentaEye = new THREE.MeshBasicMaterial({ color: 0xff5ce6 });
  const cyanEye = new THREE.MeshBasicMaterial({ color: 0x38f2ff });

  // 2 Winged Astral Drakes with spines, horns, fangs & glowing eyes
  for (let i = 0; i < 2; i++) {
    const g = new THREE.Group();
    const torso = new THREE.Mesh(new THREE.ConeGeometry(0.45, 2.5, 9), obsMat);
    torso.rotation.x = Math.PI / 2;
    g.add(torso);
    for (let s = -1; s <= 1; s++) {
      const ridge = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.42, 4), runeMat);
      ridge.position.set(0, 0.46, s * 0.45);
      g.add(ridge);
    }
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.32, 0.9, 7), obsMat);
    neck.rotation.x = Math.PI * 0.36;
    neck.position.set(0, 0.25, 1.15);
    g.add(neck);
    const skull = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.42, 0.82), obsMat);
    skull.position.set(0, 0.46, 1.55);
    g.add(skull);
    for (const sx of [-1, 1]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.72, 5), runeMat);
      horn.position.set(sx * 0.24, 0.76, 1.32);
      horn.rotation.set(-0.78, 0, sx * 0.32);
      g.add(horn);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 6), magentaEye);
      eye.position.set(sx * 0.22, 0.52, 1.88);
      g.add(eye);
    }

    const wingShape = new THREE.Shape();
    wingShape.moveTo(0, 0);
    wingShape.lineTo(2.1, 0.72);
    wingShape.lineTo(2.9, -0.18);
    wingShape.lineTo(1.75, -0.95);
    wingShape.lineTo(0.85, -0.68);
    wingShape.lineTo(0.22, -0.78);
    wingShape.closePath();
    const wGeo = new THREE.ShapeGeometry(wingShape);

    const leftWing = new THREE.Group();
    leftWing.position.set(0.32, 0.14, 0.28);
    const lw = new THREE.Mesh(wGeo, wingMat);
    lw.rotation.x = -Math.PI / 2;
    leftWing.add(lw);
    g.add(leftWing);

    const rightWing = new THREE.Group();
    rightWing.position.set(-0.32, 0.14, 0.28);
    const rw = new THREE.Mesh(wGeo, wingMat);
    rw.rotation.x = -Math.PI / 2;
    rw.scale.x = -1;
    rightWing.add(rw);
    g.add(rightWing);

    const tail = new THREE.Group();
    tail.position.set(0, 0, -1.15);
    const tCone = new THREE.Mesh(new THREE.ConeGeometry(0.24, 2.2, 6), obsMat);
    tCone.rotation.x = -Math.PI / 2;
    tCone.position.z = -1.05;
    tail.add(tCone);
    const tSpike = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), runeMat);
    tSpike.position.z = -2.1;
    tail.add(tSpike);
    g.add(tail);

    g.scale.setScalar(0.85);
    container.add(g);
    list.push({
      group: g, kind: 'drake',
      orbitRadius: 8.6 + i * 2.2, orbitSpeed: i === 0 ? 0.34 : -0.27,
      orbitPhase: i * Math.PI, baseY: 5.2 + i * 1.4,
      leftWing, rightWing, tail,
    });
  }

  // 2 Orbiting Sentinel Eye Beasts with counter-rotating golden-violet rune halos
  for (let i = 0; i < 2; i++) {
    const g = new THREE.Group();
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.58, 16, 12), obsMat);
    g.add(core);
    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.25, 12, 10), i === 0 ? cyanEye : magentaEye);
    iris.position.z = 0.48;
    iris.scale.set(1, 1, 0.42);
    g.add(iris);
    const ringA = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.045, 8, 28), runeMat);
    g.add(ringA);
    const ringB = new THREE.Mesh(new THREE.TorusGeometry(1.22, 0.032, 8, 28), runeMat);
    ringB.rotation.x = Math.PI / 2;
    g.add(ringB);
    // 4 floating tentacle spines
    for (let t = 0; t < 4; t++) {
      const a = (t / 4) * Math.PI * 2;
      const barb = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.65, 5), obsMat);
      barb.position.set(Math.cos(a) * 0.48, -0.68, Math.sin(a) * 0.48);
      barb.rotation.z = Math.cos(a) * 0.25;
      barb.rotation.x = Math.PI - Math.sin(a) * 0.25;
      g.add(barb);
    }
    container.add(g);
    list.push({
      group: g, kind: 'eye_sentinel',
      orbitRadius: 6.4 + i * 1.4, orbitSpeed: i === 0 ? -0.25 : 0.30,
      orbitPhase: i * Math.PI + 0.8, baseY: 2.3 + i * 0.9,
      ringA, ringB, iris,
    });
  }

  // 2 Prowling Horned Shadow Hounds patrolling the obsidian floor
  for (let i = 0; i < 2; i++) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.52, 1.38), obsMat);
    body.position.y = 0.72;
    g.add(body);
    for (let s = 0; s < 3; s++) {
      const sp = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.38, 4), runeMat);
      sp.position.set(0, 1.12, 0.38 - s * 0.36);
      g.add(sp);
    }
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.42, 0.62), obsMat);
    head.position.set(0, 1.02, 0.86);
    g.add(head);
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 6), magentaEye);
      eye.position.set(sx * 0.16, 1.08, 1.15);
      g.add(eye);
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.42, 5), runeMat);
      horn.position.set(sx * 0.18, 1.28, 0.72);
      horn.rotation.x = -0.7;
      g.add(horn);
    }
    const legs: THREE.Object3D[] = [];
    for (const [lx, lz] of [[-0.24, 0.48], [0.24, 0.48], [-0.24, -0.48], [0.24, -0.48]] as [number, number][]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.64, 0.18), obsMat);
      leg.position.set(lx, 0.32, lz);
      g.add(leg);
      legs.push(leg);
    }
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.85, 5), obsMat);
    tail.rotation.x = -1.15;
    tail.position.set(0, 0.9, -0.95);
    g.add(tail);
    g.scale.setScalar(0.8);
    container.add(g);
    list.push({
      group: g, kind: 'shadow_hound',
      orbitRadius: 5.9 + i * 1.6, orbitSpeed: i === 0 ? 0.38 : -0.34,
      orbitPhase: i * Math.PI + 1.4, baseY: 0.0,
      legs, tail,
    });
  }

  // 2 Luminous Astral Mantas gliding peacefully higher up
  for (let i = 0; i < 2; i++) {
    const g = new THREE.Group();
    const shape = new THREE.Shape();
    shape.moveTo(0, 0.65);
    shape.lineTo(1.15, -0.1);
    shape.lineTo(0.28, -0.55);
    shape.lineTo(0, -0.25);
    shape.lineTo(-0.28, -0.55);
    shape.lineTo(-1.15, -0.1);
    shape.closePath();
    const disc = new THREE.Mesh(new THREE.ShapeGeometry(shape), mantaMat);
    disc.rotation.x = -Math.PI / 2;
    g.add(disc);
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.005, 1.4, 5), cyanEye);
    tail.rotation.x = Math.PI / 2;
    tail.position.z = -1.15;
    g.add(tail);
    container.add(g);
    list.push({
      group: g, kind: 'astral_manta',
      orbitRadius: 7.2 + i * 3.1, orbitSpeed: i === 0 ? 0.19 : -0.16,
      orbitPhase: i * Math.PI + 0.5, baseY: 3.6 + i * 2.1,
      tail,
    });
  }

  return { container, list };
}

// =========================================================================
// True 1:1 Cathedral-Scale Multi-Location World Controller
// =========================================================================
export function createFastWorld(
  scene: THREE.Scene,
  initialLocation: FastLocationId = 'moon'
): FastWorldController {
  const root = new THREE.Group();
  scene.add(root);

  const groups: Record<Exclude<FastLocationId, 'cathedral'>, THREE.Group> = {
    moon: new THREE.Group(),
    battlefield: new THREE.Group(),
    ocean: new THREE.Group(),
    desert: new THREE.Group(),
    other_realm: new THREE.Group(),
  };
  Object.values(groups).forEach((grp) => {
    grp.visible = false;
    root.add(grp);
  });

  // High-res Atmospheric Sky Dome (backside sphere, fog-exempt)
  const skyMat = new THREE.MeshBasicMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(62, 32, 20), skyMat);
  root.add(skyDome);

  const skyTextures: Record<Exclude<FastLocationId, 'cathedral'>, THREE.CanvasTexture> = {
    moon: createRichSkyTexture('moon'),
    battlefield: createRichSkyTexture('battlefield'),
    ocean: createRichSkyTexture('ocean'),
    desert: createRichSkyTexture('desert'),
    other_realm: createRichSkyTexture('other_realm'),
  };

  // Atmospheric Particle System (embers / regolith dust / spray / sand / astral motes)
  const pCount = 220;
  const pArr = new Float32Array(pCount * 3);
  const randP = seededRand(515);
  for (let i = 0; i < pCount; i++) {
    pArr[i * 3] = (randP() - 0.5) * 26;
    pArr[i * 3 + 1] = randP() * 10;
    pArr[i * 3 + 2] = (randP() - 0.5) * 26;
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pArr, 3));
  const pMat = new THREE.PointsMaterial({
    size: 0.085,
    color: 0xffc878,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const particles = new THREE.Points(pGeo, pMat);
  root.add(particles);

  // Tracked dynamic handles
  const braziers: BrazierHandles[] = [];
  const bannerMeshes: THREE.Mesh[] = [];
  const portalRings: THREE.Mesh[] = [];
  const floatingShards: { mesh: THREE.Object3D; baseY: number; phase: number }[] = [];
  const buoys: THREE.Object3D[] = [];
  let oceanUniforms: { uTime: { value: number } } | null = null;
  let shipGroup: THREE.Group | null = null;
  let lighthouseBeam: THREE.Object3D | null = null;
  let earthMesh: THREE.Mesh | null = null;
  let radarDish: THREE.Object3D | null = null;
  let vortexDisc: THREE.Mesh | null = null;
  let creatures: RoamingCreature[] = [];

  // Shared 4-Channel PBR Material Packs (zero visual downgrade, blazing GPU speed!)
  const wroughtIronStack = createWeatheredStonePBR([54, 56, 64], [18, 19, 24], 2, 701, { roughMin: 0.35, roughMax: 0.65, normalStr: 2.5 });
  const ironMat = new THREE.MeshStandardMaterial({
    map: wroughtIronStack.map, normalMap: wroughtIronStack.normalMap, roughnessMap: wroughtIronStack.roughnessMap,
    metalness: 0.85, roughness: 0.45,
  });
  const goldTrimMat = new THREE.MeshStandardMaterial({
    color: 0xd4af37, roughness: 0.28, metalness: 0.9,
  });

  // ------------------------------------------------------------------
  // 1. MOON — Lunar Mare (Cathedral-grade crater normal maps, Lander, Earth Halo)
  // ------------------------------------------------------------------
  {
    const g = groups.moon;
    const moonStack = createLunarRegolithPBR(7);
    const moonGeo = new THREE.PlaneGeometry(66, 66, 48, 48);
    moonGeo.rotateX(-Math.PI / 2);
    const mp = moonGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < mp.count; i++) {
      const x = mp.getX(i);
      const z = mp.getZ(i);
      const d = Math.hypot(x, z);
      const flat = THREE.MathUtils.smoothstep(d, 3.6, 8.8);
      const hills = (Math.sin(x * 0.22) * Math.cos(z * 0.20) * 1.1 + Math.max(0, d - 13) * 0.22) * flat;
      mp.setY(i, hills);
    }
    moonGeo.computeVertexNormals();
    const moonGround = new THREE.Mesh(
      moonGeo,
      new THREE.MeshStandardMaterial({
        map: moonStack.map, normalMap: moonStack.normalMap, roughnessMap: moonStack.roughnessMap,
        normalScale: new THREE.Vector2(1.4, 1.4), roughness: 0.96, metalness: 0.04,
      })
    );
    moonGround.receiveShadow = true;
    g.add(moonGround);

    // 4 Flanking Lunar Perimeter Landing Beacons (replaces Cathedral braziers at ±3.9m!)
    const beaconPositions: [number, number][] = [[-3.9, 0], [3.9, 0], [-4.8, -5.2], [4.8, -5.2]];
    for (const [bx, bz] of beaconPositions) {
      const pod = new THREE.Group();
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.14, 1.25, 8), ironMat);
      post.position.y = 0.62;
      pod.add(post);
      const lamp = new THREE.Mesh(
        new THREE.SphereGeometry(0.16, 12, 10),
        new THREE.MeshBasicMaterial({ color: 0x99e0ff })
      );
      lamp.position.y = 1.32;
      pod.add(lamp);
      const pl = new THREE.PointLight(0x88ccff, 3.0, 9, 1.7);
      pl.position.y = 1.45;
      pod.add(pl);
      pod.position.set(bx, 0, bz);
      g.add(pod);
    }

    // Detailed Apollo-style Lunar Lander Module on left midground
    const lander = new THREE.Group();
    const goldFoil = new THREE.MeshStandardMaterial({ color: 0xdba52a, metalness: 0.92, roughness: 0.28, normalMap: moonStack.normalMap, normalScale: new THREE.Vector2(0.5, 0.5) });
    const descent = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.05, 0.85, 8), goldFoil);
    descent.position.y = 1.05;
    lander.add(descent);
    const ascent = new THREE.Mesh(new THREE.DodecahedronGeometry(0.72, 0), new THREE.MeshStandardMaterial({ color: 0xd2d8e4, metalness: 0.72, roughness: 0.35 }));
    ascent.position.y = 1.85;
    lander.add(ascent);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1.65, 6), ironMat);
      leg.position.set(Math.cos(a) * 1.15, 0.55, Math.sin(a) * 1.15);
      leg.rotation.z = -Math.cos(a) * 0.48;
      leg.rotation.x = Math.sin(a) * 0.48;
      lander.add(leg);
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.07, 8), goldFoil);
      pad.position.set(Math.cos(a) * 1.52, 0.04, Math.sin(a) * 1.52);
      lander.add(pad);
    }
    lander.position.set(-7.2, 0.15, -7.8);
    lander.rotation.y = 0.55;
    g.add(lander);

    // Parabolic Lunar Comms Dish on right midground (rotates slowly!)
    const dishTower = new THREE.Group();
    const dtBase = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.65, 1.8, 8), ironMat);
    dtBase.position.y = 0.9;
    dishTower.add(dtBase);
    radarDish = new THREE.Group();
    radarDish.position.y = 1.9;
    const dish = new THREE.Mesh(new THREE.SphereGeometry(1.1, 16, 12, 0, Math.PI * 2, 0, 1.15), new THREE.MeshStandardMaterial({ color: 0xe6edf5, side: THREE.DoubleSide, metalness: 0.6, roughness: 0.3 }));
    dish.rotation.x = Math.PI * 0.65;
    radarDish.add(dish);
    dishTower.add(radarDish);
    dishTower.position.set(7.4, 0.15, -7.2);
    g.add(dishTower);

    // Towering basalt crater-rim cliffs framing the horizon
    const basaltStack = createWeatheredStonePBR([76, 82, 94], [28, 30, 38], 2, 433, { roughMin: 0.78, roughMax: 0.98, normalStr: 4.5 });
    const basaltMat = new THREE.MeshStandardMaterial({ map: basaltStack.map, normalMap: basaltStack.normalMap, roughnessMap: basaltStack.roughnessMap, roughness: 0.95 });
    const randM = seededRand(444);
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const dist = 15 + randM() * 10;
      const spire = new THREE.Mesh(new THREE.ConeGeometry(1.5 + randM() * 1.8, 4.5 + randM() * 5.8, 7), basaltMat);
      spire.position.set(Math.cos(a) * dist, 1.8, Math.sin(a) * dist);
      spire.rotation.y = randM() * Math.PI;
      g.add(spire);
    }

    // Hero Focal Earth Globe + Rayleigh Atmospheric Glow Halo (replaces Rose Window!)
    const earthTex = createEarthGlobeTexture();
    earthMesh = new THREE.Mesh(
      new THREE.SphereGeometry(4.6, 32, 24),
      new THREE.MeshStandardMaterial({ map: earthTex, emissive: 0x1a54a6, emissiveIntensity: 0.62, roughness: 0.55 })
    );
    earthMesh.position.set(2.8, 8.6, -24);
    g.add(earthMesh);

    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(5.15, 28, 20),
      new THREE.MeshBasicMaterial({ color: 0x5caaff, transparent: true, opacity: 0.16, side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    halo.position.copy(earthMesh.position);
    g.add(halo);
  }

  // ------------------------------------------------------------------
  // 2. BATTLEFIELD — Siege Plateau (Wet mud puddles, Gothic gatehouse, Trebuchet, 3-layer fires)
  // ------------------------------------------------------------------
  {
    const g = groups.battlefield;
    const mudStack = createBattlefieldMudPBR(7);
    const mudFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(68, 68, 24, 24),
      new THREE.MeshStandardMaterial({
        map: mudStack.map, normalMap: mudStack.normalMap, roughnessMap: mudStack.roughnessMap,
        emissiveMap: mudStack.emissiveMap, emissive: new THREE.Color(0xff5a1f), emissiveIntensity: 0.72,
        normalScale: new THREE.Vector2(1.5, 1.5), roughness: 0.85, metalness: 0.18,
      })
    );
    mudFloor.rotation.x = -Math.PI / 2;
    mudFloor.receiveShadow = true;
    g.add(mudFloor);

    const castleStack = createWeatheredStonePBR([82, 74, 70], [26, 22, 22], 2, 631, { blocks: true, roughMin: 0.62, roughMax: 0.96, normalStr: 4.0, emissiveRGB: [220, 72, 24] });
    const castleMat = new THREE.MeshStandardMaterial({
      map: castleStack.map, normalMap: castleStack.normalMap, roughnessMap: castleStack.roughnessMap,
      emissiveMap: castleStack.emissiveMap, emissive: new THREE.Color(0xff5a22), emissiveIntensity: 0.35,
    });
    const timberMat = new THREE.MeshStandardMaterial({ color: 0x3b2416, roughness: 0.92, normalMap: wroughtIronStack.normalMap });

    // Flanking Cathedral-grade 3-Layer Wrought-Iron Siege Braziers at ±3.9m!
    for (const [bx, bz, hasLt] of [[-3.9, 0, true], [3.9, 0, true], [-5.2, -5.8, false], [5.2, -5.8, false]] as [number, number, boolean][]) {
      const br = buildDetailedBrazier(castleMat, ironMat, 0xfff3b0, 0xff7b24, 0xc81e1e, hasLt);
      br.group.position.set(bx, 0, bz);
      g.add(br.group);
      braziers.push(br);
    }

    // Hero Ruined Siege Gatehouse framed straight behind Black's rank at z = -15.5m
    const leftTower = new THREE.Mesh(new THREE.BoxGeometry(3.2, 8.6, 3.2), castleMat);
    leftTower.position.set(-4.2, 4.3, -15.5);
    g.add(leftTower);
    const rightTower = new THREE.Mesh(new THREE.BoxGeometry(3.2, 7.2, 3.2), castleMat);
    rightTower.position.set(4.2, 3.6, -15.5);
    g.add(rightTower);
    const archBridge = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.8, 2.4), castleMat);
    archBridge.position.set(0, 5.2, -15.5);
    g.add(archBridge);
    // Glowing hearth fire peeking through the gatehouse archway
    const gateGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(4.4, 4.2),
      new THREE.MeshBasicMaterial({ color: 0xff5a1a, transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    gateGlow.position.set(0, 2.2, -16.2);
    g.add(gateGlow);

    // Detailed Timber Trebuchet Siege Engine on left & right midground
    for (const side of [-1, 1]) {
      const treb = new THREE.Group();
      const frameBase = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.35, 1.6), timberMat);
      frameBase.position.y = 0.2;
      treb.add(frameBase);
      for (const sx of [-0.6, 0.6]) {
        const strut = new THREE.Mesh(new THREE.BoxGeometry(0.24, 3.4, 0.24), timberMat);
        strut.position.set(sx, 1.8, 0);
        strut.rotation.z = sx > 0 ? 0.22 : -0.22;
        treb.add(strut);
      }
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.22, 4.8, 0.22), timberMat);
      arm.position.set(0, 2.7, 0);
      arm.rotation.z = 0.62 * side;
      treb.add(arm);
      const weight = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.9), castleMat);
      weight.position.set(-1.1 * side, 1.35, 0);
      treb.add(weight);
      treb.position.set(side * 8.2, 0, -9.2);
      treb.rotation.y = side * 0.45;
      g.add(treb);
    }

    // Rippling Heraldic War Banners
    const redBanner = createBannerTexture('#7f1d1d', '#eab308');
    const blueBanner = createBannerTexture('#1e3a8a', '#cbd5e1');
    for (let i = 0; i < 6; i++) {
      const side = i < 3 ? -1 : 1;
      const z = -11 + (i % 3) * 5.2;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 4.8, 6), timberMat);
      pole.position.set(side * 6.2, 2.4, z);
      g.add(pole);
      const flag = new THREE.Mesh(
        new THREE.PlaneGeometry(1.15, 2.2, 4, 5),
        new THREE.MeshStandardMaterial({ map: side < 0 ? redBanner : blueBanner, side: THREE.DoubleSide, roughness: 0.78 })
      );
      flag.position.set(side * 6.2 + 0.58, 3.6, z);
      g.add(flag);
      bannerMeshes.push(flag);
    }

    // Angled iron-tipped defensive stakes ringing the perimeter
    const stakeGeo = new THREE.ConeGeometry(0.09, 1.45, 5);
    const stakes = new THREE.InstancedMesh(stakeGeo, timberMat, 28);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      const r = 5.4 + (i % 2) * 0.8;
      dummy.position.set(Math.cos(a) * r, 0.42, Math.sin(a) * r);
      dummy.rotation.set(Math.sin(a) * 0.48, 0, -Math.cos(a) * 0.48);
      dummy.updateMatrix();
      stakes.setMatrixAt(i, dummy.matrix);
    }
    stakes.instanceMatrix.needsUpdate = true;
    g.add(stakes);
  }

  // ------------------------------------------------------------------
  // 3. OCEAN — Sea Temple Deck (Fresnel GLSL Ocean Waves, Galleon, Lighthouse Beam)
  // ------------------------------------------------------------------
  {
    const g = groups.ocean;
    oceanUniforms = { uTime: { value: 0 } };
    const waveMat = new THREE.ShaderMaterial({
      uniforms: oceanUniforms,
      vertexShader: `
        uniform float uTime;
        varying float vWave;
        varying vec3 vNormalEst;
        varying vec3 vWorldPos;
        void main() {
          vec3 p = position;
          float sx = 0.0;
          float sz = 0.0;
          float w1 = sin(p.x * 0.28 + uTime * 1.15) * 0.34;
          sx += cos(p.x * 0.28 + uTime * 1.15) * 0.28 * 0.34;
          float w2 = cos(p.z * 0.24 - uTime * 0.94) * 0.28;
          sz -= sin(p.z * 0.24 - uTime * 0.94) * 0.24 * 0.28;
          float w3 = sin((p.x * 0.16 - p.z * 0.21) + uTime * 1.48) * 0.18;
          p.y += w1 + w2 + w3;
          vWave = (w1 + w2 + w3);
          vNormalEst = normalize(vec3(-sx * 2.2, 1.0, -sz * 2.2));
          vec4 wp = modelMatrix * vec4(p, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        varying float vWave;
        varying vec3 vNormalEst;
        varying vec3 vWorldPos;
        void main() {
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 N = normalize(vNormalEst);
          vec3 L = normalize(vec3(0.0, 0.32, -1.0));
          float fres = pow(1.0 - max(dot(N, V), 0.0), 3.4);
          vec3 abyss = vec3(0.015, 0.09, 0.17);
          vec3 scatter = vec3(0.06, 0.36, 0.48);
          vec3 skyCol = vec3(0.24, 0.56, 0.72);
          float h = clamp(vWave * 0.72 + 0.5, 0.0, 1.0);
          vec3 col = mix(abyss, scatter, h * 0.78);
          col = mix(col, skyCol, fres * 0.62);
          // Crisp moonlit specular glitter ribbon
          vec3 H = normalize(L + V);
          float spec = pow(max(dot(N, H), 0.0), 56.0);
          col += vec3(0.75, 0.92, 1.0) * spec * 1.1;
          float foam = smoothstep(0.68, 0.95, h) * 0.22;
          col += vec3(foam * 0.85, foam * 0.95, foam);
          float distFade = clamp(length(vWorldPos.xz) / 48.0, 0.0, 1.0);
          col = mix(col, vec3(0.06, 0.20, 0.30), distFade * 0.76);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const seaGeo = new THREE.PlaneGeometry(86, 86, 56, 56);
    seaGeo.rotateX(-Math.PI / 2);
    const sea = new THREE.Mesh(seaGeo, waveMat);
    sea.position.y = -0.36;
    g.add(sea);

    // Carved Wet Stone Sea-Temple Quay Deck under the Obsidian Altar
    const wetStoneStack = createWeatheredStonePBR([64, 78, 86], [20, 28, 34], 3, 733, { blocks: true, roughMin: 0.24, roughMax: 0.58, normalStr: 3.4 });
    const wetStoneMat = new THREE.MeshStandardMaterial({
      map: wetStoneStack.map, normalMap: wetStoneStack.normalMap, roughnessMap: wetStoneStack.roughnessMap,
      roughness: 0.42, metalness: 0.16,
    });
    const quay = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 5.2, 0.92, 16), wetStoneMat);
    quay.position.y = -0.45;
    quay.receiveShadow = true;
    g.add(quay);

    // 4 Brass Maritime Storm Lantern Pillars at corners
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const lx = Math.cos(a) * 4.05;
      const lz = Math.sin(a) * 4.05;
      const br = buildDetailedBrazier(wetStoneMat, goldTrimMat, 0xe8ffff, 0x5eead4, 0x0284c7, i < 2);
      br.group.position.set(lx, 0, lz);
      g.add(br.group);
      braziers.push(br);
    }

    // Detailed Multi-Masted Sailing Galleon pitching in the swell
    shipGroup = new THREE.Group();
    const hullMat = new THREE.MeshStandardMaterial({ color: 0x2a1c15, roughness: 0.85 });
    const sailMat = new THREE.MeshStandardMaterial({ color: 0xd0e2e8, roughness: 0.88, side: THREE.DoubleSide });
    const hull = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.5, 8.2), hullMat);
    hull.position.y = 0.6;
    shipGroup.add(hull);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.4, 2.2), hullMat);
    cabin.position.set(0, 1.65, -2.8);
    shipGroup.add(cabin);
    const win = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.55), new THREE.MeshBasicMaterial({ color: 0xffd275 }));
    win.position.set(0, 1.72, -1.68);
    shipGroup.add(win);
    for (const mz of [-1.2, 1.8]) {
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 7.6, 7), hullMat);
      mast.position.set(0, 4.4, mz);
      shipGroup.add(mast);
      const sail = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 3.2), sailMat);
      sail.position.set(0, 5.2, mz + 0.16);
      shipGroup.add(sail);
    }
    shipGroup.position.set(-12.5, -0.35, -13.5);
    shipGroup.rotation.y = 0.68;
    g.add(shipGroup);

    // Distant Cliffside Lighthouse with Rotating Volumetric Beam
    const rock = new THREE.Mesh(new THREE.ConeGeometry(4.2, 4.5, 9), wetStoneMat);
    rock.position.set(12.2, 0.8, -16.5);
    g.add(rock);
    const lhTower = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.95, 7.2, 12), new THREE.MeshStandardMaterial({ color: 0xdce4ea, roughness: 0.7 }));
    lhTower.position.set(12.2, 5.4, -16.5);
    g.add(lhTower);
    const lhBulb = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 8), new THREE.MeshBasicMaterial({ color: 0xfff5c0 }));
    lhBulb.position.set(12.2, 9.2, -16.5);
    g.add(lhBulb);
    lighthouseBeam = new THREE.Group();
    lighthouseBeam.position.set(12.2, 9.2, -16.5);
    const beamCone = new THREE.Mesh(
      new THREE.ConeGeometry(2.8, 16, 14, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xfff1a8, transparent: true, opacity: 0.14, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    beamCone.rotation.z = Math.PI / 2;
    beamCone.position.x = -8;
    lighthouseBeam.add(beamCone);
    g.add(lighthouseBeam);

    // Bobbing Sea Buoys
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.35;
      const b = new THREE.Group();
      b.add(new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 1.35, 8), ironMat));
      const lp = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), new THREE.MeshBasicMaterial({ color: 0x7ef2ff }));
      lp.position.y = 0.82;
      b.add(lp);
      b.position.set(Math.cos(a) * 8.2, -0.2, Math.sin(a) * 8.2);
      g.add(b);
      buoys.push(b);
    }
  }

  // ------------------------------------------------------------------
  // 4. DESERT — Sun Temple Dunes (Normal-mapped sand ripples, Colonnade, Twin Pylons, Pyramids)
  // ------------------------------------------------------------------
  {
    const g = groups.desert;
    const sandStack = createDesertSandPBR(8);
    const duneGeo = new THREE.PlaneGeometry(72, 72, 48, 48);
    duneGeo.rotateX(-Math.PI / 2);
    const dp = duneGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < dp.count; i++) {
      const x = dp.getX(i);
      const z = dp.getZ(i);
      const d = Math.hypot(x, z);
      const mask = THREE.MathUtils.smoothstep(d, 3.8, 9.2);
      const h = (Math.sin(x * 0.16 + z * 0.1) * 1.45 + Math.cos(z * 0.21 - x * 0.08) * 0.9 + Math.max(0, d - 16) * 0.16) * mask;
      dp.setY(i, h);
    }
    duneGeo.computeVertexNormals();
    const dunes = new THREE.Mesh(
      duneGeo,
      new THREE.MeshStandardMaterial({
        map: sandStack.map, normalMap: sandStack.normalMap, roughnessMap: sandStack.roughnessMap,
        normalScale: new THREE.Vector2(1.35, 1.35), roughness: 0.9, metalness: 0.05,
      })
    );
    dunes.receiveShadow = true;
    g.add(dunes);

    const sandstoneStack = createWeatheredStonePBR([196, 148, 94], [108, 68, 36], 2, 811, { blocks: true, roughMin: 0.68, roughMax: 0.94, normalStr: 3.4 });
    const sandstoneMat = new THREE.MeshStandardMaterial({
      map: sandstoneStack.map, normalMap: sandstoneStack.normalMap, roughnessMap: sandstoneStack.roughnessMap,
    });

    // Flanking Carved Fire Bowls (replaces Cathedral braziers at ±3.9m!)
    for (const [bx, bz, hasLt] of [[-3.9, 0, true], [3.9, 0, true], [-5.0, -5.8, false], [5.0, -5.8, false]] as [number, number, boolean][]) {
      const br = buildDetailedBrazier(sandstoneMat, goldTrimMat, 0xfff7c2, 0xffa630, 0xd9480f, hasLt);
      br.group.position.set(bx, 0, bz);
      g.add(br.group);
      braziers.push(br);
    }

    // Flanking Fluted Sandstone Colonnade with Gilded Capitals
    for (const side of [-1, 1]) {
      for (let row = 0; row < 4; row++) {
        const z = -12 + row * 4.4;
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.52, 5.2, 12), sandstoneMat);
        col.position.set(side * 6.8, 2.6, z);
        g.add(col);
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.44, 0.45, 10), goldTrimMat);
        cap.position.set(side * 6.8, 5.3, z);
        g.add(cap);
      }
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.6, 14.5), sandstoneMat);
      lintel.position.set(side * 6.8, 5.8, -5.4);
      g.add(lintel);
    }

    // Hero Monumental Twin-Pylon Sun Temple Portal + Gilded Obelisks at z = -16.5m
    for (const side of [-1, 1]) {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(3.8, 8.2, 1.8), sandstoneMat);
      pylon.position.set(side * 4.2, 4.1, -16.5);
      g.add(pylon);
      const obShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.56, 6.2, 4), sandstoneMat);
      obShaft.position.set(side * 4.6, 3.1, -12.6);
      obShaft.rotation.y = Math.PI / 4;
      g.add(obShaft);
      const obCap = new THREE.Mesh(new THREE.ConeGeometry(0.29, 0.9, 4), goldTrimMat);
      obCap.position.set(side * 4.6, 6.6, -12.6);
      obCap.rotation.y = Math.PI / 4;
      g.add(obCap);
    }

    // Distant Great Pyramids + Blazing Sunset Disk
    const pyrGeo = new THREE.ConeGeometry(7.2, 8.6, 4);
    const p1 = new THREE.Mesh(pyrGeo, sandstoneMat);
    p1.position.set(-14, 4.2, -32);
    p1.rotation.y = Math.PI / 4;
    g.add(p1);
    const p2 = new THREE.Mesh(pyrGeo, sandstoneMat);
    p2.scale.setScalar(0.75);
    p2.position.set(16, 3.1, -34);
    p2.rotation.y = Math.PI / 4;
    g.add(p2);

    const sunDisk = new THREE.Mesh(
      new THREE.CircleGeometry(6.8, 32),
      new THREE.MeshBasicMaterial({ color: 0xffd27a, fog: false })
    );
    sunDisk.position.set(0, 6.4, -46);
    g.add(sunDisk);
  }

  // ------------------------------------------------------------------
  // 5. OTHER REALM — Astral Sanctum (Obsidian Rune Veins, Vortex Portal, 8 Roaming Creatures!)
  // ------------------------------------------------------------------
  {
    const g = groups.other_realm;
    const obsStack = createWeatheredStonePBR([38, 22, 58], [12, 8, 22], 2, 907, {
      blocks: true, roughMin: 0.25, roughMax: 0.62, normalStr: 3.8, emissiveRGB: [192, 132, 252],
    });
    const obsMat = new THREE.MeshStandardMaterial({
      map: obsStack.map, normalMap: obsStack.normalMap, roughnessMap: obsStack.roughnessMap,
      emissiveMap: obsStack.emissiveMap, emissive: new THREE.Color(0xc084fc), emissiveIntensity: 0.85,
      metalness: 0.42, roughness: 0.36,
    });
    const runeMat = new THREE.MeshStandardMaterial({
      color: 0xe879f9, emissive: 0xa855f7, emissiveIntensity: 1.65, metalness: 0.65, roughness: 0.2,
    });

    // Floating Carved Obsidian Sanctuary Island beneath the original Altar
    const island = new THREE.Mesh(new THREE.CylinderGeometry(5.6, 2.2, 4.6, 12), obsMat);
    island.position.y = -2.3;
    island.receiveShadow = true;
    g.add(island);

    // 4 Flanking Levitating Astral Rune Braziers at ±3.9m!
    for (const [bx, bz, hasLt] of [[-3.9, 0, true], [3.9, 0, true], [-4.9, -5.2, false], [4.9, -5.2, false]] as [number, number, boolean][]) {
      const br = buildDetailedBrazier(obsMat, runeMat, 0xfff0ff, 0xc084fc, 0x06b6d4, hasLt);
      br.group.position.set(bx, 0, bz);
      g.add(br.group);
      braziers.push(br);
    }

    // Floating Amethyst Crystal Shards & Broken Gothic Ruin Arches
    const shardGeo = new THREE.OctahedronGeometry(0.95, 0);
    const randR = seededRand(991);
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const dist = 8.4 + randR() * 9.5;
      const by = 0.6 + randR() * 6.5;
      const sh = new THREE.Mesh(shardGeo, i % 3 === 0 ? runeMat : obsMat);
      sh.scale.set(0.55 + randR() * 0.6, 1.35 + randR() * 1.8, 0.55 + randR() * 0.6);
      sh.position.set(Math.cos(a) * dist, by, Math.sin(a) * dist);
      sh.rotation.set(randR() * 0.4, randR() * Math.PI, randR() * 0.4);
      g.add(sh);
      floatingShards.push({ mesh: sh, baseY: by, phase: randR() * Math.PI * 2 });
    }

    // Hero Swirling Dimensional Vortex Portal straight behind Black's rank at z = -17.5m!
    vortexDisc = new THREE.Mesh(
      new THREE.CircleGeometry(5.6, 40),
      new THREE.MeshBasicMaterial({ map: createVortexPortalTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
    );
    vortexDisc.position.set(0, 5.4, -17.5);
    g.add(vortexDisc);

    const outerRing = new THREE.Mesh(new THREE.TorusGeometry(5.85, 0.24, 10, 40), runeMat);
    outerRing.position.copy(vortexDisc.position);
    g.add(outerRing);
    portalRings.push(outerRing);

    const innerRing = new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.14, 8, 32), goldTrimMat);
    innerRing.position.copy(vortexDisc.position);
    g.add(innerRing);
    portalRings.push(innerRing);

    // 8 Articulated Roaming Monsters & Creatures!
    const creatureRig = createOtherRealmCreatures(obsMat, runeMat);
    g.add(creatureRig.container);
    creatures = creatureRig.list;
  }

  let currentLoc: FastLocationId = initialLocation;

  const setLocation = (id: FastLocationId) => {
    currentLoc = id;
    (Object.keys(groups) as Exclude<FastLocationId, 'cathedral'>[]).forEach((k) => {
      groups[k].visible = k === id;
    });
    if (id !== 'cathedral') {
      skyMat.map = skyTextures[id];
      skyMat.needsUpdate = true;
      const pCol: Record<Exclude<FastLocationId, 'cathedral'>, number> = {
        moon: 0xd0e6ff,
        battlefield: 0xff6e30,
        ocean: 0x99f6ff,
        desert: 0xf4c26b,
        other_realm: 0xd8b4fe,
      };
      pMat.color.setHex(pCol[id]);
    }
  };
  setLocation(initialLocation);

  const update = (time: number, dt: number, flameAccent?: THREE.Color) => {
    // Particles drift smoothly
    const pa = pGeo.getAttribute('position') as THREE.BufferAttribute;
    const arr = pa.array as Float32Array;
    const sy = currentLoc === 'moon' ? 0.18 : currentLoc === 'battlefield' ? 0.92 : currentLoc === 'desert' ? -0.25 : 0.35;
    const sx = currentLoc === 'desert' ? 1.85 : currentLoc === 'ocean' ? 0.55 : 0.1;
    for (let i = 0; i < pCount; i++) {
      const idx = i * 3;
      arr[idx] += sx * dt;
      arr[idx + 1] += sy * dt;
      if (arr[idx] > 13) arr[idx] = -13;
      if (arr[idx + 1] > 10) arr[idx + 1] = 0.2;
      if (arr[idx + 1] < 0.2) arr[idx + 1] = 10;
    }
    pa.needsUpdate = true;

    // Flicker all visible 3-layer braziers
    for (let i = 0; i < braziers.length; i++) {
      const b = braziers[i];
      if (!b.group.parent?.visible) continue;
      if (flameAccent && b.light) b.light.color.copy(flameAccent);
      const pulse = 0.92 + Math.sin(time * 9.8 + i * 1.9) * 0.14;
      b.flames[0].scale.set(0.95 + Math.sin(time * 6.4 + i) * 0.08, pulse, 0.95);
      b.flames[1].scale.set(0.96, pulse * 1.04, 0.96);
      b.flames[2].scale.set(1, 0.94 + Math.cos(time * 13.5 + i) * 0.12, 1);
      if (b.light) b.light.intensity = 4.2 + Math.sin(time * 11.2 + i) * 0.65;
    }

    if (currentLoc === 'moon') {
      if (earthMesh) earthMesh.rotation.y = time * 0.025;
      if (radarDish) radarDish.rotation.y = Math.sin(time * 0.35) * 0.7;
    }

    if (currentLoc === 'battlefield') {
      for (let i = 0; i < bannerMeshes.length; i++) {
        bannerMeshes[i].rotation.y = Math.sin(time * 2.8 + i * 1.1) * 0.26;
      }
    }

    if (currentLoc === 'ocean') {
      if (oceanUniforms) oceanUniforms.uTime.value = time;
      if (shipGroup) {
        shipGroup.position.y = -0.35 + Math.sin(time * 0.9) * 0.22;
        shipGroup.rotation.z = Math.sin(time * 0.75) * 0.06;
      }
      if (lighthouseBeam) lighthouseBeam.rotation.y = time * 0.45;
      for (let i = 0; i < buoys.length; i++) {
        buoys[i].position.y = -0.2 + Math.sin(time * 1.8 + i * 1.3) * 0.22;
        buoys[i].rotation.z = Math.sin(time * 1.5 + i) * 0.12;
      }
    }

    if (currentLoc === 'other_realm') {
      if (vortexDisc) vortexDisc.rotation.z = time * 0.24;
      if (portalRings[0]) portalRings[0].rotation.z = -time * 0.32;
      if (portalRings[1]) portalRings[1].rotation.z = time * 0.56;
      for (let i = 0; i < floatingShards.length; i++) {
        const s = floatingShards[i];
        s.mesh.position.y = s.baseY + Math.sin(time * 0.8 + s.phase) * 0.45;
        s.mesh.rotation.y += dt * 0.18;
      }
      for (let i = 0; i < creatures.length; i++) {
        const c = creatures[i];
        const angle = time * c.orbitSpeed + c.orbitPhase;
        const nx = Math.cos(angle) * c.orbitRadius;
        const nz = Math.sin(angle) * c.orbitRadius;
        const bob =
          c.kind === 'drake' ? Math.sin(time * 1.7 + i) * 0.75
            : c.kind === 'eye_sentinel' ? Math.sin(time * 2.1 + i * 2) * 0.5
              : c.kind === 'astral_manta' ? Math.sin(time * 1.2 + i) * 0.65
                : 0;
        c.group.position.set(nx, c.baseY + bob, nz);
        const dirSign = c.orbitSpeed >= 0 ? 1 : -1;
        c.group.rotation.y = -angle + (dirSign > 0 ? 0 : Math.PI);

        if (c.kind === 'drake') {
          const flap = Math.sin(time * 5.2 + i * 1.5) * 0.62;
          if (c.leftWing) c.leftWing.rotation.z = flap;
          if (c.rightWing) c.rightWing.rotation.z = -flap;
          if (c.tail) c.tail.rotation.y = Math.sin(time * 3.6 + i) * 0.25;
        } else if (c.kind === 'eye_sentinel') {
          if (c.ringA) { c.ringA.rotation.x = time * 1.3; c.ringA.rotation.y = time * 0.9; }
          if (c.ringB) c.ringB.rotation.z = -time * 1.1;
          if (c.iris) {
            const p = 0.88 + Math.sin(time * 4.5 + i) * 0.16;
            c.iris.scale.set(p, p, 0.42);
          }
          c.group.lookAt(0, 1.0, 0);
        } else if (c.kind === 'shadow_hound' && c.legs) {
          for (let li = 0; li < c.legs.length; li++) {
            const phase = li === 0 || li === 3 ? 0 : Math.PI;
            c.legs[li].rotation.x = Math.sin(time * 6.8 + phase) * 0.5;
          }
          if (c.tail) c.tail.rotation.z = Math.sin(time * 5.8) * 0.3;
        } else if (c.kind === 'astral_manta') {
          c.group.rotation.z = Math.sin(time * 2.2 + i) * 0.18;
        }
      }
    }
  };

  const applyTheme = (colors: {
    trimMetal: THREE.Color;
    flameAccent: THREE.Color;
    ambientTint: THREE.Color;
    fogColor: THREE.Color;
  }) => {
    goldTrimMat.color.copy(colors.trimMetal);
  };

  const dispose = () => {
    scene.remove(root);
    pGeo.dispose();
    pMat.dispose();
    skyMat.dispose();
    Object.values(skyTextures).forEach((t) => t.dispose());
  };

  return {
    root,
    setLocation,
    getLocation: () => currentLoc,
    update,
    applyTheme,
    dispose,
    triangleEstimate: () => 28000,
  };
}
