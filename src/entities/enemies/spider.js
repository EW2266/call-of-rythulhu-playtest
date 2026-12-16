import { Enemy, EnemyType, defOpts, beatPos, beatSeconds } from "../enemy.js";
import { moveAndCollide } from "../../core/collision.js";
import { stageHash } from "../../core/stageLook.js";
import { WebPatch } from "../webPatch.js";
import { spawnRand } from "./boar.js";

export function skitterDir(nx, ny, d, preferRangePx, sideSign) {
  const g = d > preferRangePx + 40 ? 1 : d < preferRangePx - 40 ? -1 : 0;

  const x = g * nx + ny * sideSign * 0.7, y = g * ny - nx * sideSign * 0.7;
  const l = Math.hypot(x, y);
  return l > 1e-9 ? { x: x / l, y: y / l } : { x: 0, y: 0 };
}

export class Spider extends Enemy {
  constructor({ x = 0, y = 0, def, stats }) {
    super({ x, y, type: EnemyType.Bomber, opts: defOpts(def, stats) });
    this.def = def;
    this._lastBeat = null;
    this._skitterUntil = -Infinity;
    this._sx = 0; this._sy = 0;
    this.webs = [];
    this._seed = (Math.round(x) * 7919 + Math.round(y)) | 0;
    this._sideSign = spawnRand(x, y, 3) < 0.5 ? 1 : -1;
    this.spits = 0;
  }

  _behavior(dt, ctx) {
    const d = this.def, target = ctx.player;
    const tx = target.cx - this.cx, ty = target.cy - this.cy;
    const dist = Math.hypot(tx, ty);
    const bp = beatPos();
    const beat = Math.floor(bp);
    if (beat !== this._lastBeat) {
      const fresh = this._lastBeat !== null;
      this._lastBeat = beat;
      if (fresh) {
        const nx = dist > 1 ? tx / dist : 1, ny = dist > 1 ? ty / dist : 0;
        const s = skitterDir(nx, ny, dist, d.preferRangePx, this._sideSign);
        this._sx = s.x; this._sy = s.y;
        if ((stageHash(this._seed, beat, 61) + 1) / 2 < 0.25) this._sideSign = -this._sideSign;
        this._skitterUntil = bp + d.skitterBeats;
        if (beat % d.spitEveryBeats === 0) this._spit(target, ctx);
      }
    }
    if (bp < this._skitterUntil) {
      moveAndCollide(this, this._sx * d.skitterSpeedPx * dt, this._sy * d.skitterSpeedPx * dt, ctx.walls ?? []);
    }
    if (this.touches(target) && this.attackCooldown === 0 && this.contactDamage > 0) {
      this.puppet.triggerAttack();
      target.takeDamage(this.contactDamage, this);
      this.attackCooldown = 0.6;
    }
    this.webs = this.webs.filter(w => !w.removed);
  }

  _spit(target, ctx) {
    const d = this.def;
    if (this.webs.length >= d.maxWebs || !ctx.effects) return;
    this.spits++;
    this.puppet.triggerAttack(0.3);
    const web = new WebPatch({
      fromX: this.cx, fromY: this.cy, x: target.feetCx ?? target.cx, y: target.feetCy ?? target.cy,
      radius: d.webRadiusPx, slow: d.webSlow,
      flightSeconds: d.spitFlightBeats * beatSeconds(), life: d.webLifeBeats * beatSeconds(),
    });
    this.webs.push(web);
    ctx.effects.push(web);
  }
}
