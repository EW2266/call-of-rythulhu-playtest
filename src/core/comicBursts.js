import { STAGE_LOOK } from "../data/stageLook.js";
import { getStep, stageHash } from "./stageLook.js";
import { blitCache } from "./postFx.js";

export const BurstKind = Object.freeze({ Hit: 0, Kill: 1, Hurt: 2, Explosion: 3, BossPhase: 4 });

const css = (c, a = c.a) =>
  `rgba(${Math.round(c.r * 255)}, ${Math.round(c.g * 255)}, ${Math.round(c.b * 255)}, ${a})`;

export function scaleAt(age, life) {
  if (age <= 0) return 0.65;
  if (age === 1) return 1.12;
  if (age < life - 1) return 1;
  return 0.7;
}

export function radiusOf(kind, d = STAGE_LOOK) {
  switch (kind) {
    case BurstKind.Hit: return d.burstHitPx;
    case BurstKind.Kill: return d.burstKillPx;
    case BurstKind.Hurt: return d.burstHurtPx;
    case BurstKind.Explosion: return d.burstExplosionPx;
    default: return d.burstBossPhasePx;
  }
}

export function starCorners(into, radius, spikes, seed, step) {
  const rot = stageHash(seed, step, 90) * Math.PI;
  const n = spikes * 2;
  for (let i = 0; i < n; i++) {
    const outer = i % 2 === 0;
    const a = rot + i * Math.PI / spikes + stageHash(seed, step, 100 + i) * (Math.PI / spikes) * 0.35;
    const r = outer ? radius * (1 + 0.18 * stageHash(seed, step, 200 + i))
                    : radius * (0.45 + 0.08 * stageHash(seed, step, 300 + i));
    into[i * 2] = Math.cos(a) * r;
    into[i * 2 + 1] = Math.sin(a) * r;
  }
  return n;
}

export function handDrawn(into, corners, n, radius, seed, step) {
  let o = 0;
  for (let i = 0; i < n; i++) {
    const ax = corners[i * 2], ay = corners[i * 2 + 1];
    const j = (i + 1) % n;
    const dx = corners[j * 2] - ax, dy = corners[j * 2 + 1] - ay;
    const len = Math.hypot(dx, dy) || 1;
    const sx = -dy / len, sy = dx / len;
    into[o++] = ax; into[o++] = ay;
    for (let k = 1; k <= 2; k++) {
      const off = radius * 0.06 * stageHash(seed, step, 800 + i * 2 + k);
      into[o++] = ax + dx * (k / 3) + sx * off;
      into[o++] = ay + dy * (k / 3) + sy * off;
    }
  }
  return n * 3;
}

const MAX_SPIKES = 32;

export class ComicBursts {
  constructor() {
    this.live = [];
    this.seeds = 0;
    this._corners = new Float64Array(MAX_SPIKES * 4);
    const d = STAGE_LOOK;
    this._ink = css(d.inkBlack);
    this._paper = css(d.inkPaper);
    this._shade = `rgba(0, 0, 0, ${d.castAlpha})`;
    this._fills = {
      [BurstKind.Hit]: css(d.burstFillPlain), [BurstKind.Kill]: css(d.burstFillPlain),
      [BurstKind.Hurt]: css(d.burstFillHurt), [BurstKind.Explosion]: css(d.burstFillExplosion),
      [BurstKind.BossPhase]: css(d.burstFillBossPhase),
    };
  }

  static now() { return getStep(); }

  get liveCount() { return this.live.length; }

  clear() { this.live.length = 0; }

  spawn(x, y, kind) {
    const d = STAGE_LOOK;
    if (!d.bursts) return;
    const now = ComicBursts.now();
    const merge = d.burstMergePx;
    for (const b of this.live) {
      if (b.kind === kind && now - b.born <= 1 && (b.x - x) ** 2 + (b.y - y) ** 2 < merge * merge) return;
    }
    if (this.live.length >= d.burstMax) this.live.shift();
    this.live.push({
      x, y, kind, radius: radiusOf(kind, d), born: now, seed: ++this.seeds,
      shown: null, pts: new Float64Array(MAX_SPIKES * 6), n: 0,
      strokes: new Float64Array(16 * 9), ns: 0, outline: 0,
    });
  }

  _pose(b, now) {
    const d = STAGE_LOOK;
    const age = now - b.born;
    const r = b.radius * scaleAt(age, d.burstSteps);
    const spikes = Math.max(3, Math.min(MAX_SPIKES / 2,
      b.kind === BurstKind.Hit ? d.burstSpikesHit : b.kind === BurstKind.BossPhase ? d.burstSpikesBoss : d.burstSpikes));
    const nc = starCorners(this._corners, r, spikes, b.seed, now);
    b.n = handDrawn(b.pts, this._corners, nc, r, b.seed, now);
    for (let i = 1; i < b.n * 2; i += 2) b.pts[i] = -b.pts[i];
    const outline = d.burstOutlinePx;
    b.outline = outline * (1 + 0.25 * stageHash(b.seed, now, 700));
    b.ns = 0;
    if (b.kind !== BurstKind.Hit) {
      const strokes = b.kind === BurstKind.BossPhase ? d.burstStrokesBoss : d.burstStrokes;
      for (let s = 0; s < strokes && s < 16; s++) {
        const a = (s + 0.5) * Math.PI * 2 / strokes + stageHash(b.seed, now, 400 + s) * 0.4;
        const dx = Math.cos(a), dy = -Math.sin(a);
        const r0 = r * (1.2 + 0.15 * stageHash(b.seed, now, 500 + s));
        const r1 = r0 + r * (0.35 + 0.2 * stageHash(b.seed, now, 600 + s));
        const o = b.ns * 4;
        b.strokes[o] = dx; b.strokes[o + 1] = dy; b.strokes[o + 2] = r0; b.strokes[o + 3] = r1;
        b.ns++;
      }
    }
    b.shown = now;
  }

  _path(ctx, b, ox, oy) {
    const p = b.pts;
    ctx.beginPath();
    ctx.moveTo(b.x + p[0] + ox, b.y + p[1] + oy);
    for (let i = 1; i < b.n; i++) ctx.lineTo(b.x + p[i * 2] + ox, b.y + p[i * 2 + 1] + oy);
    ctx.closePath();
  }

  render(ctx) {
    if (!this.live.length) return;
    const d = STAGE_LOOK;
    const now = ComicBursts.now();
    for (let i = this.live.length - 1; i >= 0; i--) {
      const age = now - this.live[i].born;
      if (age >= d.burstSteps || age < 0) this.live.splice(i, 1);
    }
    if (!this.live.length) return;
    const m = ctx.getTransform();
    const direct = typeof document === "undefined" || m.b !== 0 || m.c !== 0 || m.a <= 0 || m.a !== m.d;
    if (direct) {
      for (const b of this.live) {
        if (b.shown !== now) this._pose(b, now);
        this._paint(ctx, b, b.x, b.y);
      }
      return;
    }
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (const b of this.live) {
      if (b.shown !== now) { this._pose(b, now); b.dirty = true; }
      const c = b.canvas;
      if (b.dirty || !c || Math.abs(c._scale / m.a - 1) >= 0.05) this._bake(b, m.a);
      const k = m.a / b.canvas._scale, cc = b.canvas;
      const dx = m.a * (b.x + cc._x) + m.e, dy = m.d * (b.y + cc._y) + m.f;
      blitCache(ctx, cc, cc.width, cc.height, dx, dy, k);
    }
    ctx.restore();
  }

  _bake(b, scale) {
    const d = STAGE_LOOK;
    let x0 = 0, y0 = 0, x1 = 0, y1 = 0;
    for (let i = 0; i < b.n; i++) {
      const x = b.pts[i * 2], y = b.pts[i * 2 + 1];
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    for (let s = 0; s < b.ns; s++) {
      const o = s * 4, x = b.strokes[o] * b.strokes[o + 3], y = b.strokes[o + 1] * b.strokes[o + 3];
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    const pad = Math.max(b.outline, d.burstOutlinePx * 1.9) + 2;
    if (d.castShadows) { x1 = Math.max(x1, x1 + d.castOffsetPx.x); y1 = Math.max(y1, y1 + d.castOffsetPx.y); }
    x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
    const w = Math.ceil((x1 - x0) * scale), h = Math.ceil((y1 - y0) * scale);
    const c = b.canvas ?? (b.canvas = document.createElement("canvas"));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } else c.getContext("2d").clearRect(0, 0, w, h);
    const g = c.getContext("2d");
    g.setTransform(scale, 0, 0, scale, -x0 * scale, -y0 * scale);
    this._paint(g, b, 0, 0);
    c._x = x0; c._y = y0; c._scale = scale;
    b.dirty = false;
  }

  _paint(ctx, b, x, y) {
    const d = STAGE_LOOK;
    const outline = d.burstOutlinePx;
    const bx = b.x, by = b.y;
    b.x = x; b.y = y;
    ctx.save();
    ctx.lineJoin = "round";
    ctx.lineCap = "butt";

    if (d.castShadows) {
      ctx.fillStyle = this._shade;
      this._path(ctx, b, d.castOffsetPx.x, d.castOffsetPx.y);
      ctx.fill();
    }

    if (b.ns) {
      ctx.strokeStyle = this._ink;
      ctx.lineWidth = outline * 1.9;
      ctx.beginPath();
      for (let s = 0; s < b.ns; s++) {
        const o = s * 4, dx = b.strokes[o], dy = b.strokes[o + 1], r0 = b.strokes[o + 2], r1 = b.strokes[o + 3];
        ctx.moveTo(x + dx * r0, y + dy * r0);
        ctx.lineTo(x + dx * r1, y + dy * r1);
      }
      ctx.stroke();
      ctx.strokeStyle = this._paper;
      ctx.lineWidth = outline * 0.8;
      ctx.beginPath();
      const inset = outline * 0.4;
      for (let s = 0; s < b.ns; s++) {
        const o = s * 4, dx = b.strokes[o], dy = b.strokes[o + 1], r0 = b.strokes[o + 2] + inset, r1 = b.strokes[o + 3] - inset;
        ctx.moveTo(x + dx * r0, y + dy * r0);
        ctx.lineTo(x + dx * r1, y + dy * r1);
      }
      ctx.stroke();
    }

    ctx.fillStyle = this._fills[b.kind];
    this._path(ctx, b, 0, 0);
    ctx.fill();
    ctx.strokeStyle = this._ink;
    ctx.lineWidth = b.outline;
    ctx.stroke();
    ctx.restore();
    b.x = bx; b.y = by;
  }
}
