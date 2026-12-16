import { STAGE_LOOK } from "../data/stageLook.js";
import { stageHash, getStep } from "./stageLook.js";
import { madness } from "./madness.js";
import { blitCache } from "./postFx.js";
import * as Ink from "./ink.js";

export function maxSplats() { return Math.max(1, STAGE_LOOK.bloodMaxSplats | 0); }

const _pts = [];

export class BloodInk {
  constructor() {
    this.splats = [];
    this._dirty = true;
    this._fresh = 0;
    this._c = null;
    this._bakeStep = null;
    this.bakes = 0;
  }

  get count() { return this.splats.length; }

  get visible() { return madness.tier >= 2 && this.splats.length > 0; }

  spatter(x, y, dx, dy, sizePx, seed) {
    const len = Math.hypot(dx, dy);
    if (len > 1e-4) { dx /= len; dy /= len; } else { dx = 0; dy = 1; }
    const n = 3 + Math.trunc(Math.fround(stageHash(seed, 0, 60) * 1.5) + 1.5);
    for (let i = 0; i < n; i++) {
      const along = sizePx * (0.4 + 1.6 * Math.abs(stageHash(seed, i, 61)));
      const side = sizePx * 0.6 * stageHash(seed, i, 62);

      const r = sizePx * (0.18 + 0.3 * Math.abs(stageHash(seed, i, 63))) * (i === 0 ? 1.8 : 1);
      this._add(x + dx * along + dy * side, y + dy * along - dx * side, r, (Math.imul(seed, 31) + i) | 0, false);
    }
  }

  pool(x, y, sizePx, seed) {
    this._add(x, y, sizePx, seed, true);
    this.spatter(x, y, stageHash(seed, 1, 64), -stageHash(seed, 1, 65), sizePx * 0.8, (seed + 7) | 0);
  }

  _add(x, y, r, seed, pool) {
    this.splats.push({ x, y, r, seed, pool });
    this._fresh++;
    const max = maxSplats();
    if (this.splats.length > max) {
      while (this.splats.length > max) this.splats.shift();
      this._dirty = true;
    }
  }

  render(ctx) {
    if (!this.visible) return;
    const m = ctx.getTransform();
    if (typeof document === "undefined" || m.b !== 0 || m.c !== 0 || !(m.a > 0) || m.a !== m.d) { this._draw(ctx); return; }

    const step = getStep();
    let bake = !this._c || Math.abs(this._c._scale / m.a - 1) >= 0.05 || (this._dirty && this._bakeStep !== step);
    if (!bake && !this._addFresh()) bake = this._bakeStep !== step;
    if (bake) this._bake(m.a, step);
    const c = this._c;
    if (!(c._w > 0)) return;
    const k = m.a / c._scale;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    blitCache(ctx, c, c._w, c._h, m.a * c._x + m.e, m.a * c._y + m.f, k);
    ctx.restore();
  }

  _addFresh() {
    const n = Math.min(this._fresh, this.splats.length);
    if (n === 0) return true;
    const c = this._c, sp = this.splats;
    for (let i = sp.length - n; i < sp.length; i++) {
      const s = sp[i], e = s.r * 1.45 + 2;
      if (s.x - e < c._x || s.y - e < c._y || (s.x + e - c._x) * c._scale > c._w || (s.y + e - c._y) * c._scale > c._h) return false;
    }
    const g = c.getContext("2d");
    g.setTransform(c._scale, 0, 0, c._scale, -c._x * c._scale, -c._y * c._scale);
    this._draw(g, sp.length - n);
    this._fresh = 0;
    return true;
  }

  _bake(scale, step = null) {
    this._dirty = false;
    this._fresh = 0;
    this._bakeStep = step;
    this.bakes++;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const s of this.splats) {
      const e = s.r * 1.45 + 48;
      if (s.x - e < x0) x0 = s.x - e; if (s.y - e < y0) y0 = s.y - e;
      if (s.x + e > x1) x1 = s.x + e; if (s.y + e > y1) y1 = s.y + e;
    }
    x0 = Math.floor(x0 * scale) / scale; y0 = Math.floor(y0 * scale) / scale;
    const cw = Math.max(1, Math.ceil((x1 - x0) * scale)), ch = Math.max(1, Math.ceil((y1 - y0) * scale));
    let c = this._c;
    if (!c) c = this._c = document.createElement("canvas");
    if (c.width < cw || c.height < ch || c.width > cw + 64 || c.height > ch + 64) { c.width = cw + 32; c.height = ch + 32; }
    c._x = x0; c._y = y0; c._w = cw; c._h = ch; c._scale = scale;
    const g = c.getContext("2d");
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, c.width, c.height);
    g.setTransform(scale, 0, 0, scale, -x0 * scale, -y0 * scale);
    this._draw(g);
  }

  _draw(g, from = 0) {
    const d = STAGE_LOOK;
    for (let i = from; i < this.splats.length; i++) {
      const s = this.splats[i];

      Ink.circle(_pts, s.x, s.y, s.r, s.pool ? 14 : 8, s.pool ? 0.28 : 0.4, s.seed, 0);
      Ink.fill(g, _pts, s.pool ? d.bloodDry : d.bloodWet);
      if (s.pool) Ink.disc(g, s.x - s.r * 0.25, s.y - s.r * 0.2, s.r * 0.18, d.bloodSheen);
    }
  }
}
