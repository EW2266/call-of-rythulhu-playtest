import * as Ink from "../core/ink.js";
import { outlinePx } from "../core/ink.js";

const GOLD = { r: 1, g: 0.8, b: 0.3, a: 1 };
const RED = { r: 0.8, g: 0.14, b: 0.16, a: 1 };
const _pts = [];

export function inDiveRing(px, py, cx, cy, r) {
  const rx = r, ry = rx * 0.6;
  const dx = px - cx, dy = py - cy;
  return dx * dx / (rx * rx) + dy * dy / (ry * ry) <= 1;
}

export class DiveMarker {
  constructor({ x = 0, y = 0, radiusPx = 90 } = {}) {
    this.x = x; this.y = y;
    this.radiusPx = radiusPx;
    this.locked = false;
    this.lockProgress = 0;
    this.seed = Ink.nextSeed();
    this.removed = false;
  }

  get radius() { return this.radiusPx * (this.locked ? 1 - 0.15 * this.lockProgress : 1); }

  contains(px, py) { return inDiveRing(px, py, this.x, this.y, this.radius); }

  update() {   }

  render() {   }

  renderFloor(ctx) {
    ctx.save();
    const step = Ink.inkNow();
    const r = this.radius, L = this.locked, k = this.lockProgress;

    const shade = L ? 0.3 + 0.3 * k : 0.22;
    const s = L ? 0.55 + 0.35 * k : 0.5;
    ctx.fillStyle = `rgba(0, 0, 0, ${shade.toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(this.x, this.y, r * s, r * 0.6 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    Ink.circle(_pts, 0, 0, r, 26, 0.03, this.seed, step);
    const n = _pts.length >> 1;
    ctx.beginPath();
    for (let i = 0; i < n; i += 2) {
      const j = (i + 1) % n;
      ctx.moveTo(this.x + _pts[i * 2], this.y + _pts[i * 2 + 1] * 0.6);
      ctx.lineTo(this.x + _pts[j * 2], this.y + _pts[j * 2 + 1] * 0.6);
    }
    const w = L ? 3.2 : 2.4, o = outlinePx();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = Ink.css(Ink.BLACK);
    ctx.lineWidth = w + o * 1.6;
    ctx.stroke();
    ctx.strokeStyle = Ink.css(L ? RED : GOLD);
    ctx.lineWidth = Math.max(o * 0.4, w);
    ctx.stroke();
    if (L) {

      const x = r * 0.18;
      Ink.line(ctx, this.x - x, this.y - x * 0.6, this.x + x, this.y + x * 0.6, 2.5, RED);
      Ink.line(ctx, this.x - x, this.y + x * 0.6, this.x + x, this.y - x * 0.6, 2.5, RED);
    }
    ctx.restore();
  }
}
