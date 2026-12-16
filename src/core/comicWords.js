import { STAGE_LOOK } from "../data/stageLook.js";
import { stageHash, realNow } from "./stageLook.js";
import { blitCache } from "./postFx.js";
import { scaleAt } from "./comicBursts.js";
import * as Ink from "./ink.js";
import { tOr } from "./i18n.js";

export const WordKind = Object.freeze({
  Kill: 0, Explosion: 1, Hurt: 2, BossPhase: 3, BossLanded: 4, ItemGet: 5, Whisper: 6,
});

const DEG = Math.PI / 180;
const FONT = "'COR Marker', monospace";

export function wordKey(k) {
  switch (k) {
    case WordKind.Kill: return "sfx.kill";
    case WordKind.Explosion: return "sfx.explosion";
    case WordKind.Hurt: return "sfx.hurt";
    case WordKind.BossPhase: return "sfx.bossPhase";
    case WordKind.ItemGet: return "sfx.itemGet";
    case WordKind.Whisper: return "madness.whisper";
    default: return "sfx.bossLanded";
  }
}

function fallbackWord(k) {
  return k === WordKind.Kill ? "BAM!" : k === WordKind.Hurt ? "OUCH!" : k === WordKind.ItemGet ? "WOW!"
    : k === WordKind.Whisper ? "come down..." : "BOOM!";
}

export function pickWord(k, seed, lookup = tOr) {
  const words = String(lookup(wordKey(k), fallbackWord(k))).split("|");
  const i = Math.trunc(Math.fround(Math.fround(stageHash(seed, 0, 11) * 0.5) + 0.5) * words.length);
  return words[Math.max(0, Math.min(words.length - 1, i))];
}

export function isMinor(k) { return k === WordKind.Kill || k === WordKind.Hurt || k === WordKind.Whisper; }

export function wordSize(k, d = STAGE_LOOK) {
  switch (k) {
    case WordKind.Kill: return d.wordSizePx;
    case WordKind.Hurt: return d.wordSizePx * 0.9;
    case WordKind.Explosion: return d.wordSizePx * 1.35;
    case WordKind.ItemGet: return d.wordSizePx * 1.2;
    case WordKind.Whisper: return d.wordSizePx * 0.8;
    default: return d.wordSizePx * 1.7;
  }
}

function paperOf(k, d) {
  switch (k) {
    case WordKind.Hurt: return d.wordPaperHurt;
    case WordKind.Explosion: return d.wordPaperExplosion;
    case WordKind.ItemGet: return d.wordPaperItemGet;
    case WordKind.Whisper: return d.wordPaperWhisper;
    case WordKind.BossPhase: case WordKind.BossLanded: return d.wordPaperBoss;
    default: return Ink.PAPER;
  }
}

let _measure = null;
function textWidth(text, size) {
  if (typeof document === "undefined") return text.length * size * 0.62;
  const g = _measure ?? (_measure = document.createElement("canvas").getContext("2d"));
  g.font = `bold ${size}px ${FONT}`;
  return g.measureText(text).width;
}

const _corners = [], _wob = [];

export class ComicWords {
  constructor() {
    this.live = [];
    this.seeds = 0;
    this.lastReal = -1e9;
  }

  static now() { return Ink.inkNow(); }

  get liveCount() { return this.live.length; }

  clear() { this.live.length = 0; }

  countNear(x, y, radius) {
    let n = 0;
    for (const w of this.live) if ((w.x - x) ** 2 + (w.y - y) ** 2 <= radius * radius) n++;
    return n;
  }

  spawn(x, y, kind) {
    const d = STAGE_LOOK;
    if (!d.comicWords) return null;
    const real = realNow();
    if (isMinor(kind) && real - this.lastReal < d.wordGap * 1000) return null;
    if (this.live.length >= d.wordMax) {
      if (isMinor(kind)) return null;
      this.live.shift();
    }
    const size = wordSize(kind, d);
    const lift = size * 1.2;

    const near = d.wordSizePx * 4;
    for (let i = this.live.length - 1; i >= 0; i--) {
      const w = this.live[i];
      if ((w.x - x) ** 2 + (w.y - (y - d.wordSizePx * 1.2)) ** 2 < near * near) this.live.splice(i, 1);
    }
    this.lastReal = real;
    const seed = ++this.seeds;
    const text = pickWord(kind, seed);
    const tw = textWidth(text, size), th = size * 0.75;
    const w = {
      x, y: y - lift, kind, text, size, seed, born: ComicWords.now(),
      tilt: stageHash(seed, 0, 12) * d.wordTiltDeg * DEG,
      halfW: tw / 2 + size * 0.35, halfH: th / 2 + size * 0.25,
      canvas: null, shown: null,
    };
    this.live.push(w);
    return w;
  }

  render(ctx) {
    if (!this.live.length) return;
    const d = STAGE_LOOK;
    const now = ComicWords.now();
    for (let i = this.live.length - 1; i >= 0; i--) {
      const age = now - this.live[i].born;
      if (age >= d.wordSteps || age < 0) this.live.splice(i, 1);
    }
    if (!this.live.length) return;
    const m = ctx.getTransform ? ctx.getTransform() : null;
    const direct = !m || typeof document === "undefined" || m.b !== 0 || m.c !== 0 || m.a <= 0 || m.a !== m.d;
    if (direct) {
      for (const w of this.live) this._paint(ctx, w, now, w.x, w.y);
      return;
    }
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (const w of this.live) {
      const c = w.canvas;
      if (w.shown !== now || !c || Math.abs(c._scale / m.a - 1) >= 0.05) this._bake(w, now, m.a);
      const cc = w.canvas, k = m.a / cc._scale;
      const dx = m.a * (w.x + cc._x) + m.e, dy = m.d * (w.y + cc._y) + m.f;
      blitCache(ctx, cc, cc.width, cc.height, dx, dy, k);
    }
    ctx.restore();
  }

  _bake(w, now, scale) {
    const d = STAGE_LOOK;
    const r = Math.hypot(w.halfW, w.halfH) * 1.25 * 1.2 + d.inkOutlinePx + 2;
    const x0 = -r, y0 = -r;
    const ext = r + Math.max(Math.abs(d.castOffsetPx.x), Math.abs(d.castOffsetPx.y));
    const size = Math.ceil((ext + r) * scale);
    const c = w.canvas ?? (w.canvas = document.createElement("canvas"));
    if (c.width !== size || c.height !== size) { c.width = size; c.height = size; }
    const g = c.getContext("2d");
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, size, size);
    g.setTransform(scale, 0, 0, scale, -x0 * scale, -y0 * scale);
    this._paint(g, w, now, 0, 0, scale);
    c._x = x0; c._y = y0; c._scale = scale;
    w.shown = now;
  }

  _textImage(w, res) {
    const map = w.texts ?? (w.texts = new Map());
    let c = map.get(res);
    if (c) return c;
    c = document.createElement("canvas");
    const tw = textWidth(w.text, w.size);
    c.width = Math.ceil((tw + w.size) * res);
    c.height = Math.ceil(w.size * 2 * res);
    const g = c.getContext("2d");
    g.setTransform(res, 0, 0, res, c.width / 2, c.height / 2);
    g.fillStyle = Ink.css(Ink.BLACK);
    g.font = `bold ${w.size}px ${FONT}`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(w.text, 0, w.size * 0.06);
    c._res = res;
    map.set(res, c);
    return c;
  }

  _paint(ctx, w, now, x, y, scale = 0) {
    const d = STAGE_LOOK;
    const k = scaleAt(now - w.born, d.wordSteps);
    const tilt = w.tilt + stageHash(w.seed, now, 13) * 3 * DEG;
    const ax = Math.cos(tilt), ay = Math.sin(tilt);
    const hw = w.halfW * k, hh = w.halfH * k;
    _corners.length = 8;
    for (let c = 0; c < 4; c++) {
      const sxs = c === 0 || c === 3 ? -1 : 1, sys = c < 2 ? -1 : 1;
      const jx = 1 + 0.08 * stageHash(w.seed, now, 20 + c), jy = 1 + 0.12 * stageHash(w.seed, now, 30 + c);
      const u = hw * sxs * jx, v = hh * sys * jy;
      _corners[c * 2] = ax * u - ay * v;
      _corners[c * 2 + 1] = ay * u + ax * v;
    }
    Ink.wobble(_wob, _corners, hh * 0.12, w.seed, now);
    for (let i = 0; i < _wob.length; i += 2) { _wob[i] += x; _wob[i + 1] = y - _wob[i + 1]; }
    Ink.cutout(ctx, _wob, paperOf(w.kind, d));
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-tilt);
    ctx.scale(k, k);
    if (scale > 0) {

      const t = this._textImage(w, Math.round(scale * k * 64) / 64), r = t._res;
      ctx.drawImage(t, -t.width / 2 / r, -t.height / 2 / r, t.width / r, t.height / r);
    } else {
      ctx.fillStyle = Ink.css(Ink.BLACK);
      ctx.font = `bold ${w.size}px ${FONT}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(w.text, 0, w.size * 0.06);
    }
    ctx.restore();
  }
}
