import { STAGE_LOOK } from "../data/stageLook.js";
import { getStep, stageHash } from "./stageLook.js";
import { perlin } from "./camera.js";
import * as Ink from "./ink.js";

export const AMBIENCE_SEED = 90210;
const SEED = AMBIENCE_SEED;
const ALPHA_BANDS = 4;

const frac = (x) => x - Math.floor(x);
const h01 = (seed, step, ch) => stageHash(seed, step, ch) * 0.5 + 0.5;

export function draftScrap(d, n, view) {
  const fromLeft = stageHash(SEED, n, 2) > 0;
  const y = view.y1 - (view.y1 - view.y0) * (0.2 + 0.6 * h01(SEED, n, 3));
  const speed = d.draftSpeedPx + 25 * stageHash(SEED, n, 4);
  const width = view.x1 - view.x0;
  return {
    x: fromLeft ? view.x0 - 20 : view.x1 + 20, y,
    vx: fromLeft ? speed : -speed,
    vy: -6 * stageHash(SEED, n, 5),
    rot: stageHash(SEED, n, 6) * Math.PI,
    spin: 3 * stageHash(SEED, n, 7),
    sizePx: 9 + 4 * stageHash(SEED, n, 8),
    age: 0,
    life: (width + 60) / (speed * 0.8),
    seed: SEED + n * 31,
    bake: null,
  };
}

export function draftGap(d, n) {
  return d.draftEvery * (0.7 + 0.6 * h01(SEED, n, 1));
}

export function dustMote(d, i, held, step, w, h, out) {
  const t = held * 0.03;
  const u = frac(h01(SEED, i, 10) + t * (0.3 + 0.2 * stageHash(SEED, i, 11)));
  const v = frac(h01(SEED, i, 12) + Math.sin(held * 0.2 + i) * 0.02 - t * 0.15);

  const glint = stageHash(SEED + i, step, 13);
  out.show = !(glint < -0.35);
  out.x = u * w;
  out.y = (1 - v) * h;
  out.r = d.dustSizePx + d.dustSizeRangePx * h01(SEED, i, 14);
  out.a = d.dustAlpha + d.dustAlphaGlint * (glint * 0.5 + 0.5);
  return out;
}

export class StageAmbience {
  constructor(def = STAGE_LOOK) {
    this.d = def;
    this.scraps = [];
    this.time = 0;
    this.nextDraft = 0.6;
    this.drafts = 0;
    this._dustKey = null;
    this._dust = null;
    this._mote = { show: false, x: 0, y: 0, r: 0, a: 0 };
    this._pts = [];
    this._wob = [];
  }

  get scrapCount() { return this.scraps.length; }

  update(dt, view) {
    const d = this.d;
    if (!d.ambience || !(dt > 0)) return;
    this.time += dt;

    if (this.time >= this.nextDraft) {
      this.drafts++;
      this.nextDraft = this.time + draftGap(d, this.drafts);
      if (this.scraps.length < d.draftMaxScraps && view) this.scraps.push(draftScrap(d, this.drafts, view));
    }
    for (let i = this.scraps.length - 1; i >= 0; i--) {
      const s = this.scraps[i];
      s.age += dt;
      if (s.age >= s.life) { this.scraps.splice(i, 1); continue; }

      const gust = 0.6 + 0.5 * perlin(s.seed * 0.13, s.age * 0.8);
      s.x += s.vx * gust * dt;
      s.y += (s.vy - Math.sin(s.age * 2.3 + s.seed) * 10) * dt;
      s.rot += s.spin * gust * dt;
    }
  }

  renderFloor(ctx, clip) {
    const d = this.d;
    if (!d.ambience || this.scraps.length === 0) return;
    const step = Ink.inkNow();
    ctx.save();
    if (clip) { ctx.beginPath(); ctx.rect(clip.x, clip.y, clip.w, clip.h); ctx.clip(); }
    for (const s of this.scraps) {

      const hop = Math.max(0, Math.sin(s.age * 5 + s.seed)) * 4;
      const bake = s.bake ?? (s.bake = new Ink.InkBake());

      bake.draw(ctx, s.x, s.y - hop, step, s.sizePx * 1.4 + 8, (g) => this._paintScrap(g, s, step));
    }
    ctx.restore();
  }

  _paintScrap(g, s, step) {

    const rot = s.rot + 0.3 * stageHash(s.seed, step, 1);
    Ink.circle(this._pts, 0, 0, s.sizePx, 5, 0.35, s.seed, 0, -rot);
    Ink.wobble(this._wob, this._pts, 0.6, s.seed, step);
    const paper = (s.seed & 1) === 0 ? Ink.PAPER : Ink.lerpColor(Ink.CARD, Ink.PAPER, 0.3);
    Ink.cutout(g, this._wob, paper, { outlineScale: 0.7 });
  }

  renderDust(ctx, w, h, k = 1) {
    const d = this.d;
    if (!d.ambience || !(d.dustCount > 0)) return;
    const step = getStep();
    const held = d.stepHz > 0 ? Math.floor(this.time * d.stepHz) / d.stepHz : this.time;
    const key = `${held}|${step}|${w}|${h}|${k}`;
    if (key !== this._dustKey || !this._dust) {
      this._dustKey = key;
      this._buildDust(held, step, w, h, k);
    }
    if (!this._dust) return;
    const c = d.dustColor;
    const a0 = ctx.globalAlpha;
    for (const band of this._dust) {
      if (!band.n) continue;
      ctx.globalAlpha = a0 * band.a;
      ctx.fillStyle = band.css ?? (band.css = Ink.css({ r: c.r, g: c.g, b: c.b, a: 1 }));
      ctx.fill(band.path);
    }
    ctx.globalAlpha = a0;
  }

  _buildDust(held, step, w, h, k) {
    const d = this.d;
    if (typeof Path2D === "undefined") { this._dust = null; return; }

    const lo = d.dustAlpha + d.dustAlphaGlint * 0.325, span = Math.max(1e-6, d.dustAlphaGlint * 0.675);
    const bands = this._dust ?? (this._dust = Array.from({ length: ALPHA_BANDS }, () => ({ path: null, a: 0, n: 0 })));
    for (let b = 0; b < ALPHA_BANDS; b++) {
      bands[b].path = new Path2D();
      bands[b].n = 0;
      bands[b].a = lo + span * (b + 0.5) / ALPHA_BANDS;
    }
    const m = this._mote;
    for (let i = 0; i < d.dustCount; i++) {
      dustMote(d, i, held, step, w, h, m);
      if (!m.show) continue;
      const b = Math.max(0, Math.min(ALPHA_BANDS - 1, Math.floor((m.a - lo) / span * ALPHA_BANDS)));
      const r = m.r * k, p = bands[b].path;

      p.moveTo(m.x, m.y - r); p.lineTo(m.x + r, m.y); p.lineTo(m.x, m.y + r); p.lineTo(m.x - r, m.y); p.closePath();
      bands[b].n++;
    }
  }
}
