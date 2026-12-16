import { STAGE_LOOK } from "../data/stageLook.js";
import { getStep, getGameTime, stageHash } from "./stageLook.js";
import { blitCache } from "./postFx.js";

let _seeds = 0;

export function nextSeed() { return ++_seeds; }

export function resetInkSeeds() { _seeds = 0; }

export function inkNow() {
  return STAGE_LOOK.stepHz > 0 ? getStep() : Math.trunc(getGameTime() * 12);
}

export function outlinePx() { return STAGE_LOOK.inkOutlinePx; }

export const BLACK = STAGE_LOOK.inkBlack;
export const PAPER = STAGE_LOOK.inkPaper;
export const CARD = STAGE_LOOK.inkCard;

const _parsed = new Map();

export function color(s) {
  if (typeof s !== "string") return s;
  let c = _parsed.get(s);
  if (c) return c;
  c = { r: 1, g: 1, b: 1, a: 1 };
  const t = s.trim();
  if (t[0] === "#") {
    let h = t.slice(1);
    if (h.length === 3 || h.length === 4) h = [...h].map(ch => ch + ch).join("");
    c.r = parseInt(h.slice(0, 2), 16) / 255;
    c.g = parseInt(h.slice(2, 4), 16) / 255;
    c.b = parseInt(h.slice(4, 6), 16) / 255;
    if (h.length >= 8) c.a = parseInt(h.slice(6, 8), 16) / 255;
  } else {
    const m = t.match(/rgba?\(([^)]*)\)/i);
    if (m) {
      const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
      c.r = (p[0] ?? 255) / 255; c.g = (p[1] ?? 255) / 255; c.b = (p[2] ?? 255) / 255;
      if (p.length > 3) c.a = p[3];
    }
  }
  _parsed.set(s, c);
  return c;
}

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

export function css(c, alpha = 1) {
  return `rgba(${Math.round(clamp01(c.r) * 255)}, ${Math.round(clamp01(c.g) * 255)}, ${Math.round(clamp01(c.b) * 255)}, ${+clamp01(c.a * alpha).toFixed(3)})`;
}

export function rgbToHsv(c) {
  const r = c.r, g = c.g, b = c.b;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d > 0) {
    if (max === r) h = ((g - b) / d) / 6;
    else if (max === g) h = (2 + (b - r) / d) / 6;
    else h = (4 + (r - g) / d) / 6;
    if (h < 0) h += 1;
  }
  return [h, max > 0 ? d / max : 0, max];
}

export function hsvToRgb(h, s, v, a = 1) {
  const i = Math.floor(h * 6), f = h * 6 - i;
  const p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s);
  switch (((i % 6) + 6) % 6) {
    case 0: return { r: v, g: t, b: p, a };
    case 1: return { r: q, g: v, b: p, a };
    case 2: return { r: p, g: v, b: t, a };
    case 3: return { r: p, g: q, b: v, a };
    case 4: return { r: t, g: p, b: v, a };
    default: return { r: v, g: p, b: q, a };
  }
}

const _tints = new Map();

export function tint(c) {
  const key = typeof c === "string" ? c : null;
  if (key) { const hit = _tints.get(key); if (hit) return hit; }
  const col = color(c);
  const d = STAGE_LOOK;
  const [h, s, v] = rgbToHsv(col);
  const t = hsvToRgb(h, s * d.inkTintSaturation, Math.min(v, d.inkTintMaxValue), col.a);
  if (key) _tints.set(key, t);
  return t;
}

export function shade(c, k = 0.72) { c = color(c); return { r: c.r * k, g: c.g * k, b: c.b * k, a: c.a }; }

export function marker(c) { return shade(tint(c), 0.62); }

export function lerpColor(a, b, t) {
  a = color(a); b = color(b); t = clamp01(t);
  return { r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t, a: a.a + (b.a - a.a) * t };
}

export function withAlpha(c, a) { c = color(c); return { r: c.r, g: c.g, b: c.b, a: clamp01(a) }; }

export function circle(into, cx, cy, r, n, jag, seed, step, rot = 0) {
  into.length = n * 2;
  for (let i = 0; i < n; i++) {
    const a = rot + (i + 0.3 * stageHash(seed, step, 40 + i)) * Math.PI * 2 / n;
    const k = 1 + jag * stageHash(seed, step, 140 + i);
    into[i * 2] = cx + Math.cos(a) * r * k;
    into[i * 2 + 1] = cy + Math.sin(a) * r * k;
  }
  return into;
}

export function wobble(into, corners, amp, seed, step, closed = true) {
  const n = corners.length >> 1;
  const edges = closed ? n : n - 1;
  into.length = 0;
  for (let i = 0; i < edges; i++) {
    const ax = corners[i * 2], ay = corners[i * 2 + 1];
    const j = (i + 1) % n;
    const dx = corners[j * 2] - ax, dy = corners[j * 2 + 1] - ay;
    const len = Math.hypot(dx, dy);
    const sx = len > 1e-6 ? -dy / len : 0, sy = len > 1e-6 ? dx / len : 0;
    into.push(ax, ay);
    for (let k = 1; k <= 2; k++) {
      const off = amp * stageHash(seed, step, 800 + i * 2 + k);
      into.push(ax + dx * (k / 3) + sx * off, ay + dy * (k / 3) + sy * off);
    }
  }
  if (!closed && n > 0) into.push(corners[(n - 1) * 2], corners[(n - 1) * 2 + 1]);
  return into;
}

export function scribble(into, ax, ay, bx, by, segments, amp, seed, step, channel = 0) {
  const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy);
  const sx = len > 1e-6 ? -dy / len : 0, sy = len > 1e-6 ? dx / len : 0;
  into.length = (segments + 1) * 2;
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const off = i === 0 || i === segments ? 0 : amp * stageHash(seed, step, 1000 + channel * 64 + i);
    into[i * 2] = ax + dx * t + sx * off;
    into[i * 2 + 1] = ay + dy * t + sy * off;
  }
  return into;
}

export function radial(into, pts, cx, cy, d) {
  into.length = pts.length;
  for (let i = 0; i < pts.length; i += 2) {
    const dx = pts[i] - cx, dy = pts[i + 1] - cy, l = Math.hypot(dx, dy);
    const k = l > 1e-6 ? Math.max(0, 1 + d / l) : 1;
    into[i] = cx + dx * k;
    into[i + 1] = cy + dy * k;
  }
  return into;
}

export function offset(pts, dx, dy) {
  for (let i = 0; i < pts.length; i += 2) { pts[i] += dx; pts[i + 1] += dy; }
  return pts;
}

export function tracePath(ctx, pts, closed = true, ox = 0, oy = 0) {
  const n = pts.length >> 1;
  if (n < 2) return;
  ctx.moveTo(pts[0] + ox, pts[1] + oy);
  for (let i = 1; i < n; i++) ctx.lineTo(pts[i * 2] + ox, pts[i * 2 + 1] + oy);
  if (closed) ctx.closePath();
}

function strokeStyle(ctx, width, col, alpha) {
  ctx.lineWidth = width;
  ctx.lineJoin = "miter";
  ctx.miterLimit = 4;
  ctx.lineCap = "butt";
  ctx.strokeStyle = typeof col === "string" ? col : css(col, alpha);
}

export function polyline(ctx, pts, width, col, closed = false, alpha = 1) {
  if ((pts.length >> 1) < 2) return;
  strokeStyle(ctx, width, col, alpha);
  ctx.beginPath();
  tracePath(ctx, pts, closed);
  ctx.stroke();
}

export function line(ctx, ax, ay, bx, by, width, col, alpha = 1) {
  strokeStyle(ctx, width, col, alpha);
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.lineTo(bx, by);
  ctx.stroke();
}

export function arc(ctx, cx, cy, r, a0, a1, width, col, alpha = 1) {
  if (!(r > 0)) return;
  strokeStyle(ctx, width, col, alpha);
  ctx.beginPath();
  if (a1 >= a0) ctx.arc(cx, cy, r, a0, a1);
  else ctx.arc(cx, cy, r, a1, a0);
  ctx.stroke();
}

export function disc(ctx, cx, cy, r, col, alpha = 1) {
  ctx.fillStyle = typeof col === "string" ? col : css(col, alpha);
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
}

export function fill(ctx, pts, col, alpha = 1) {
  ctx.fillStyle = typeof col === "string" ? col : css(col, alpha);
  ctx.beginPath();
  tracePath(ctx, pts, true);
  ctx.fill();
}

export function shadow(ctx, pts, alpha = 1) {
  const d = STAGE_LOOK;
  if (!d.castShadows) return;
  ctx.fillStyle = `rgba(0, 0, 0, ${+(d.castAlpha * clamp01(alpha)).toFixed(3)})`;
  ctx.beginPath();
  tracePath(ctx, pts, true, d.castOffsetPx.x, d.castOffsetPx.y);
  ctx.fill();
}

export function cutout(ctx, pts, fillCol, { shadow: withShadow = true, outlineScale = 1, alpha = 1 } = {}) {
  if (withShadow) shadow(ctx, pts, alpha);
  fill(ctx, pts, fillCol, alpha);
  strokeStyle(ctx, outlinePx() * outlineScale, BLACK, alpha);
  ctx.stroke();
}

export function strip(ctx, pts, width, paper, closed = false, alpha = 1) {
  if ((pts.length >> 1) < 2) return;
  const o = outlinePx();
  ctx.beginPath();
  tracePath(ctx, pts, closed);
  strokeStyle(ctx, width + o * 1.6, BLACK, alpha);
  ctx.stroke();
  strokeStyle(ctx, Math.max(o * 0.4, width), paper, alpha);
  ctx.stroke();
}

export function dashedRing(ctx, cx, cy, r, width, dashes, col, seed, step, fillFrac = 0.6, alpha = 1) {
  if (!(r > 0)) return;
  const rot = step * 0.09 + stageHash(seed, 0, 7);
  const span = Math.PI * 2 / dashes;
  strokeStyle(ctx, width, col, alpha);
  ctx.beginPath();
  for (let i = 0; i < dashes; i++) {
    const a0 = rot + i * span, a1 = a0 + span * fillFrac;
    const rr = r * (1 + 0.03 * stageHash(seed, step, 60 + i));
    ctx.moveTo(cx + Math.cos(a0) * rr, cy + Math.sin(a0) * rr);
    ctx.arc(cx, cy, rr, a0, a1);
  }
  ctx.stroke();
}

export class InkBake {
  constructor() { this.canvas = null; this.key = undefined; this.scale = 0; this.extent = 0; }

  draw(ctx, ax, ay, key, extent, paint) {
    const m = ctx.getTransform ? ctx.getTransform() : null;
    if (!m || typeof document === "undefined" || m.b !== 0 || m.c !== 0 || m.a <= 0 || m.a !== m.d) {
      ctx.save();
      ctx.translate(ax, ay);
      paint(ctx);
      ctx.restore();
      return;
    }
    const ext = Math.ceil(extent + 2);
    if (key !== this.key || !this.canvas || Math.abs(this.scale / m.a - 1) >= 0.05 || ext > this.extent) {
      const size = Math.ceil(ext * 2 * m.a);
      const c = this.canvas ?? (this.canvas = document.createElement("canvas"));
      if (c.width < size || c.height < size || c.width > size + 32) { c.width = size; c.height = size; }
      const g = c.getContext("2d");
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalAlpha = 1;
      g.clearRect(0, 0, c.width, c.height);
      g.setTransform(m.a, 0, 0, m.a, ext * m.a, ext * m.a);
      paint(g);
      this.key = key; this.scale = m.a; this.extent = ext; this._size = size;
    }
    const k = m.a / this.scale, s = this._size;
    const dx = m.a * (ax - this.extent) + m.e, dy = m.d * (ay - this.extent) + m.f;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    blitCache(ctx, this.canvas, s, s, dx, dy, k);
    ctx.restore();
  }
}
