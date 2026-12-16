import * as Ink from "../core/ink.js";
import { clockNow, beatSeconds } from "./enemy.js";

const STRAND = { r: 0.9, g: 0.91, b: 0.94, a: 1 };
const _pa = [], _pb = [];

export function webContains(cx, cy, radius, px, py) {
  const dx = px - cx, dy = py - cy, rx = radius, ry = rx * 0.6;
  return dx * dx / (rx * rx) + dy * dy / (ry * ry) <= 1;
}

export class WebPatch {
  constructor({ fromX, fromY, x, y, radius = 56, slow = 0.6, flightSeconds = 0.3, life = 6 }) {
    this.fromX = fromX; this.fromY = fromY;
    this.x = x; this.y = y;
    this.radius = radius; this.slow = slow;
    this.flightSeconds = flightSeconds;
    this.life = life;
    this._maxLife = life;
    this._age = 0;
    this.removed = false;
    this.seed = Ink.nextSeed();
    this._bake = null;
  }

  get landed() { return this._age >= this.flightSeconds; }

  contains(px, py) { return webContains(this.x, this.y, this.radius, px, py); }

  update(dt, fx) {
    this._age += dt;
    if (!this.landed) return;
    if ((this.life -= dt) <= 0) { this.removed = true; return; }
    const hero = fx?.player;
    if (hero?.status && !hero.torn && this.contains(hero.feetCx, hero.feetCy)) {
      hero.status.slow(this.slow, clockNow(), beatSeconds());
    }
  }

  render(ctx) {
    const step = Ink.inkNow();
    if (!this.landed) {

      const f = this._age / Math.max(0.01, this.flightSeconds);
      const ax = this.fromX + (this.x - this.fromX) * f;
      const ay = this.fromY + (this.y - this.fromY) * f - 40 * 4 * f * (1 - f);
      Ink.line(ctx, this.fromX, this.fromY, ax, ay, 1, STRAND, 0.8);
      Ink.circle(_pb, ax, ay, 7, 8, 0.2, this.seed, step);
      Ink.cutout(ctx, _pb, STRAND);
    }
  }

  renderFloor(ctx) {
    if (!this.landed) return;
    const step = Ink.inkNow();
    const left = Math.max(0, Math.min(1, this.life / this._maxLife));
    const alpha = Math.min(1, left * 3);
    const r = this.radius * (0.8 + 0.2 * Math.min(1, left * 3));

    const qa = Math.round(alpha * 20) / 20, qr = Math.round(r);
    const bake = this._bake ?? (this._bake = new Ink.InkBake());
    bake.draw(ctx, this.x, this.y, `${step}|${qa}|${qr}`, this.radius * 1.15 + 4, (g) => {
      const ink = Ink.withAlpha(STRAND, 0.85 * qa);

      for (let ring = 1; ring <= 3; ring++) {
        Ink.circle(_pb, 0, 0, qr * ring / 3, 12, 0.1, this.seed + ring, step);
        for (let i = 1; i < _pb.length; i += 2) _pb[i] *= 0.6;
        Ink.polyline(g, _pb, 1.2, ink, true);
      }

      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4 + 0.2;
        Ink.scribble(_pa, 0, 0, Math.cos(a) * qr * 1.08, Math.sin(a) * 0.6 * qr * 1.08, 3, 1.2, this.seed, step, i);
        Ink.polyline(g, _pa, 1, ink);
      }
    });
  }
}

