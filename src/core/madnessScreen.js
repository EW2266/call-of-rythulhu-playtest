import { MADNESS } from "../data/madness.js";
import { madness, screenGrade, heart, neutralGrade, tierCount } from "./madness.js";
import { fnv1a } from "../rooms/runStages.js";
import { getStep, stageHash } from "./stageLook.js";
import { getSprite } from "./sprite.js";

export const VEIN_RED = { r: 0.42, g: 0.03, b: 0.04 };

export const BLEND_STEPS = 20;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a, b, t) => a + (b - a) * t;

export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function madnessRng(runSeed) { return mulberry32(fnv1a(`${runSeed ?? 0}:madness`)); }

export function flashDelay(def, rng, scale = 1) {
  return lerp(def.flashMinSeconds, def.flashMaxSeconds, rng()) * scale;
}

export function veinReach(def, blend) {
  const steps = Math.max(1, def.veinSteps);
  const grown = Math.floor(clamp01(blend) * steps) / steps;
  return lerp(def.veinReachMin, def.veinReachMax, grown);
}

export function frameGrade(def, tier, blend, mode, reduceFlash, beatPos) {
  const q = Math.round(clamp01(blend) * BLEND_STEPS) / BLEND_STEPS;
  const g = screenGrade(def, tier, q, mode);
  const running = Number.isFinite(beatPos);
  const whole = running ? Math.floor(beatPos) : 0;
  const beat = running ? beatPos - whole : 0;
  const bar = running ? ((((whole % 4) + 4) % 4) + beat) / 4 : 0;
  const pulseMax = g.pulse * (reduceFlash ? def.reducedPulse : 1);
  const pulse = pulseMax * heart(beat);
  g.vignette += pulse;
  const breath = Math.sin(bar * Math.PI * 2);
  return { g, pulse, pulseMax, lens: g.lensBreath * breath, breath };
}

export function isNeutral(g) {
  return g.saturation === 0 && g.contrast === 0 && g.hueShift === 0 && g.vignette === 0 && g.vignetteRed === 0
    && g.grain === 0 && g.aberration === 0 && g.lensBreath === 0 && g.veins === 0
    && g.filter.r === 1 && g.filter.g === 1 && g.filter.b === 1;
}

const frac = (v) => v - Math.floor(v);
export function hash2(x, y) {
  let px = frac(x * 123.34), py = frac(y * 456.21);
  const d = px * (px + 45.32) + py * (py + 45.32);
  px += d; py += d;
  return frac(px * py);
}
export function noise2(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy), b = hash2(ix + 1, iy), c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
}

export function fbm(x, y) {
  let v = 0, a = 0.5;
  for (let k = 0; k < 4; k++) { v += a * noise2(x, y); x = x * 2.03 + 17.1; y = y * 2.03 + 17.1; a *= 0.5; }
  return v;
}

export function veinCover(vein, qx, qy, aspect, reach, wob) {
  const edge = Math.min(0.5 * aspect - Math.abs(qx), 0.5 - Math.abs(qy));
  const r = reach * (0.75 + 0.5 * wob);
  let mask = clamp01(1 - edge / Math.max(r, 1e-3));
  mask *= mask;
  return clamp01(clamp01(vein * 1.3) * 2.6 * mask + mask * mask * 0.6);
}

const VEIN_MARGIN = 6;
const VEIN_KEY = "madness_screen_veins";
const VEIN_BUDGET_MS = 1.5;
const VEIN_KEEP = 3;

export class MadnessScreen {
  constructor(def = MADNESS) {
    this.def = def;

    this.flashDelayScale = 1;

    this.settings = () => ({ mode: 0, reduceFlashing: false });

    this.beatPos = () => NaN;
    this.reset(0);
    this._veins = new Map();
    this._prep = null;
    this._veinWanted = [];
    this._view = null;
    this.veinBakes = 0;
    this.veinSyncBakes = 0;
  }

  reset(runSeed) {
    this._rng = madnessRng(runSeed);
    this._flashIn = flashDelay(this.def, this._rng, this.flashDelayScale);
    this._armed = false;
    this._flashLeft = 0;
    this.flashing = false;
    this.flashes = 0;

    this.state = null;
  }

  onBeat() {
    if (!this._armed) return;
    this._armed = false;

    this._flashLeft = Math.max(1, this.def.flashFrames) / 60;
    this._flashIn = flashDelay(this.def, this._rng, this.flashDelayScale);
    this.flashes++;
  }

  tick(dt) {
    const d = this.def;
    const s = this.settings();
    const tier = madness.tier, blend = madness.blend;
    const fg = frameGrade(d, tier, blend, s.mode, s.reduceFlashing, this.beatPos());
    const g = fg.g;

    const mayFlash = tier >= 3 && s.mode === 0 && !s.reduceFlashing;
    if (mayFlash && !this._armed) {
      this._flashIn = Math.min(this._flashIn, d.flashMaxSeconds * this.flashDelayScale) - dt;
      if (this._flashIn <= 0) this._armed = true;
    }
    if (!mayFlash) { this._armed = false; this._flashLeft = 0; }
    this.flashing = this._flashLeft > 1e-4;
    if (this._flashLeft > 0) this._flashLeft -= dt;
    this._veinsAhead(tier, blend, s.mode);
    if (isNeutral(g) && !this.flashing) { this.state = null; return; }
    const st = this.state ?? (this._st ?? (this._st = {}));
    st.g = g;
    st.tier = tier;
    st.pulse = fg.pulse;
    st.pulseMax = fg.pulseMax;
    st.lens = fg.lens;
    st.breath = fg.breath;
    st.veins = g.veins > 0.001 ? g.veins : 0;
    st.reach = veinReach(d, blend);
    st.warp = d.warp * st.veins;
    st.flashing = this.flashing;
    st.step = getStep();
    this.state = st;
  }

  drawOverlay(screen) {
    const w = screen.canvas.width, h = screen.canvas.height;
    if (!this._view || this._view.w !== w || this._view.h !== h) this._view = { w, h };
    const st = this.state;
    if (!st) return;
    screen.save();
    screen.setTransform(1, 0, 0, 1, 0, 0);
    screen.filter = "none";
    if (st.veins > 0) {
      const layer = this._veinLayer(w, h, st.reach);
      if (layer) {

        const ox = Math.round(stageHash(911, st.step, 0) * 3), oy = Math.round(stageHash(911, st.step, 1) * 2);
        screen.globalAlpha = st.veins;
        screen.globalCompositeOperation = "source-over";
        screen.drawImage(layer, ox - VEIN_MARGIN, oy - VEIN_MARGIN);
      }
    }
    if (st.flashing) {

      screen.globalAlpha = 1;
      screen.globalCompositeOperation = "difference";
      screen.fillStyle = "#fff";
      screen.fillRect(0, 0, w, h);
      screen.globalCompositeOperation = "multiply";
      screen.fillStyle = "rgb(255, 64, 64)";
      screen.fillRect(0, 0, w, h);
    }
    screen.restore();
  }

  _veinsAhead(tier, blend, mode) {
    const d = this.def, want = this._veinWanted;
    want.length = 0;
    const last = tierCount(d) - 1;
    if (mode !== 2 && last >= 1) {
      if (tier >= last) {
        const steps = Math.max(1, d.veinSteps), b = clamp01(blend);
        want.push(veinReach(d, b));
        for (const nb of [b + 1 / steps, b - 1 / steps]) {
          if (nb < -1e-9 || nb > 1 + 1e-9) continue;
          const r = veinReach(d, nb);
          if (!want.some(q => Math.abs(q - r) < 1e-6)) want.push(r);
        }
      } else if (tier === last - 1) {
        want.push(veinReach(d, 0));
      }
    }
    const v = this._view;
    if (!v || !want.length || typeof document === "undefined") return;
    for (const reach of want) {
      const e = this._veinEntry(v.w, v.h, reach);
      if (!e) return;
      if (e.canvas) continue;
      this._veinWork(e, VEIN_BUDGET_MS);
      return;
    }
  }

  _veinEntry(fw, fh, reach) {
    const key = `${fw}x${fh}|${reach.toFixed(4)}`;
    let e = this._veins.get(key);
    if (e) return e;
    const img = getSprite(VEIN_KEY);
    if (!img || typeof document === "undefined") return null;
    e = { key, reach, fw, fh, canvas: null, job: null };
    this._veins.set(key, e);

    for (const [k, o] of this._veins) {
      if (this._veins.size <= VEIN_KEEP) break;
      if (o === e || (o.fw === fw && o.fh === fh && this._veinWanted.some(r => Math.abs(r - o.reach) < 1e-6))) continue;
      this._veins.delete(k);
    }
    return e;
  }

  _veinWork(e, budgetMs) {
    if (e.canvas) return true;
    const ahead = budgetMs !== Infinity;
    const t0 = ahead ? performance.now() : 0;
    const over = () => ahead && performance.now() - t0 > budgetMs;
    const w = Math.ceil(e.fw / 2), h = Math.ceil(e.fh / 2);
    let p = this._prep;
    if (!p || p.w !== w || p.h !== h) {
      let bm = null;
      if (ahead && typeof createImageBitmap === "function" && typeof fetch === "function") {

        const r = this._texResize;
        if (!r || r.w !== w || r.h !== h) {
          const o = this._texResize = { w, h, bm: null, failed: false };
          const url = getSprite(VEIN_KEY).src;
          (url ? fetch(url).then((res) => res.blob()) : Promise.reject(new Error("no url")))
            .then((b) => createImageBitmap(b, { resizeWidth: w, resizeHeight: h, resizeQuality: "high" }))
            .then((b) => { o.bm = b; }, () => { o.failed = true; });
          return false;
        }
        if (!r.bm && !r.failed) return false;
        bm = r.bm;
      }
      p = this._prep = veinPrep(w, h, bm ?? getSprite(VEIN_KEY));
      if (over()) return false;
    }

    while (p.wj < p.gh) {
      veinWobRows(p, p.wj, Math.min(p.gh, p.wj + 4));
      p.wj = Math.min(p.gh, p.wj + 4);
      if (over()) return false;
    }
    const j = e.job ?? (e.job = { y: 0, id: new ImageData(p.W, p.H) });
    while (j.y < p.H) {
      const y1 = Math.min(p.H, j.y + 8);
      veinRows(j.id.data, p, e.reach, j.y, y1);
      j.y = y1;
      if (over()) return false;
    }

    if (ahead && performance.now() - t0 > budgetMs / 3) return false;
    const small = this._veinSmall ?? (this._veinSmall = document.createElement("canvas"));
    if (small.width !== p.W || small.height !== p.H) { small.width = p.W; small.height = p.H; }
    small.getContext("2d").putImageData(j.id, 0, 0);
    const c = document.createElement("canvas");
    c.width = e.fw + 2 * VEIN_MARGIN; c.height = e.fh + 2 * VEIN_MARGIN;
    const cg = c.getContext("2d");
    cg.globalCompositeOperation = "copy";
    cg.imageSmoothingEnabled = true;
    cg.drawImage(small, 0, 0, p.W, p.H, 0, 0, p.W * 2, p.H * 2);
    cg.globalCompositeOperation = "source-over";
    e.canvas = c;
    e.job = null;
    this.veinBakes++;
    return true;
  }

  _veinLayer(fw, fh, reach) {
    const e = this._veinEntry(fw, fh, reach);
    if (!e) return null;
    if (e.canvas) return e.canvas;
    let best = null;
    for (const o of this._veins.values()) {
      if (o.canvas && o.fw === fw && o.fh === fh && (!best || Math.abs(o.reach - reach) < Math.abs(best.reach - reach))) best = o;
    }
    if (best) return best.canvas;
    this.veinSyncBakes++;
    this._veinWork(e, Infinity);
    return e.canvas;
  }
}

function veinPrep(w, h, src) {
  const t = document.createElement("canvas");
  t.width = w; t.height = h;
  const tg = t.getContext("2d", { willReadFrequently: true });
  tg.drawImage(src, 0, 0, w, h);
  const d = tg.getImageData(0, 0, w, h).data;
  const tex = new Uint8Array(w * h);
  for (let i = 0; i < tex.length; i++) tex[i] = d[i * 4];
  const M = VEIN_MARGIN / 2, W = w + 2 * M, H = h + 2 * M;

  const G = 4, gw = Math.ceil(W / G) + 2, gh = Math.ceil(H / G) + 2;
  return { w, h, tex, M, W, H, aspect: w / h, G, gw, gh, wob: new Float32Array(gw * gh), wj: 0 };
}

function veinWobRows(p, j0, j1) {
  const { w, h, M, aspect, G, gw, wob } = p;
  for (let j = j0; j < j1; j++) {
    for (let i = 0; i < gw; i++) {
      const qx = ((i * G - M + 0.5) / w - 0.5) * aspect, qy = 0.5 - (j * G - M + 0.5) / h;
      wob[j * gw + i] = fbm(qx * 2 + 3.3, qy * 2 + 3.3);
    }
  }
}

function veinRows(out, p, reach, y0, y1) {
  const { w, h, tex, M, W, aspect, G, gw, wob } = p;
  const R = Math.round(VEIN_RED.r * 255), Gc = Math.round(VEIN_RED.g * 255), B = Math.round(VEIN_RED.b * 255);
  for (let y = y0; y < y1; y++) {
    const sy = Math.min(h - 1, Math.max(0, y - M));
    const qy = 0.5 - (y - M + 0.5) / h;
    const gy = y / G, j0 = Math.floor(gy), fy = gy - j0;
    for (let x = 0; x < W; x++) {
      const sx = Math.min(w - 1, Math.max(0, x - M));
      const qx = ((x - M + 0.5) / w - 0.5) * aspect;
      const gx = x / G, i0 = Math.floor(gx), fx = gx - i0;
      const k = j0 * gw + i0;
      const n = lerp(lerp(wob[k], wob[k + 1], fx), lerp(wob[k + gw], wob[k + gw + 1], fx), fy);
      const v = veinCover(1 - tex[sy * w + sx] / 255, qx, qy, aspect, reach, n);
      const o = (y * W + x) * 4;
      out[o] = R; out[o + 1] = Gc; out[o + 2] = B; out[o + 3] = Math.round(v * 255);
    }
  }
}

export const madnessScreen = new MadnessScreen();

export { neutralGrade };
