import * as Ink from "../core/ink.js";
import { rhythm } from "../core/rhythm.js";
import { STAGE_LOOK } from "../data/stageLook.js";

export const EXIT_RADIUS = 40;
export const EXIT_OPEN_SECONDS = 0.5;

export const EXIT_X = 620, EXIT_Y = 300;

const _pts = [];

export function exitContains(cx, cy, age, px, py) {
  if (age < EXIT_OPEN_SECONDS) return false;
  const dx = px - cx, dy = py - cy, rx = EXIT_RADIUS, ry = rx * 0.55;
  return dx * dx / (rx * rx) + dy * dy / (ry * ry) <= 1;
}

export class StageExit {
  constructor({ x = EXIT_X, y = EXIT_Y } = {}) {
    this.x = x; this.y = y;
    this.age = 0;
    this.seed = Ink.nextSeed();
    this._bake = null;
  }

  get open() { return this.age >= EXIT_OPEN_SECONDS; }

  contains(px, py) { return exitContains(this.x, this.y, this.age, px, py); }

  update(dt) { this.age += dt; }

  render(ctx) {
    const d = STAGE_LOOK;
    let open = Math.min(1, this.age / EXIT_OPEN_SECONDS);
    open = Math.floor(open * 6) / 6;
    const r = EXIT_RADIUS * open;
    if (r <= 0) return;
    const step = Ink.inkNow();
    const beat = rhythm.running ? 1 - rhythm.getBeatProgress() : 0;

    const qb = open >= 1 ? Math.round(beat * 12) / 12 : 0;
    const bake = this._bake ?? (this._bake = new Ink.InkBake());
    bake.draw(ctx, this.x, this.y, `${step}|${open}|${qb}`, EXIT_RADIUS * 1.75 + 6, (g) => {

      Ink.circle(_pts, 0, 0, r * 1.18, 18, 0.12, this.seed, step);
      squash(_pts);
      Ink.cutout(g, _pts, Ink.tint(d.exitRim), { shadow: false });
      Ink.circle(_pts, 0, 0, r, 16, 0.1, this.seed + 7, step);
      squash(_pts);
      Ink.cutout(g, _pts, d.exitMouth, { shadow: false });
      if (open >= 1) {
        Ink.dashedRing(g, 0, 0, r * (1.45 + 0.12 * qb), d.exitRingWidthPx, Math.max(1, d.exitRingDashes),
          d.exitRing, this.seed, step);
      }
    });
  }
}

function squash(pts) { for (let i = 1; i < pts.length; i += 2) pts[i] *= 0.55; }
