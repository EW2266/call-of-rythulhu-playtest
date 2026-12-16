import { Enemy, EnemyType, defOpts, beatPos } from "../enemy.js";
import { moveAndCollide } from "../../core/collision.js";

export const BladeState = Object.freeze({ Walk: "Walk", Lunge: "Lunge", Recover: "Recover" });

export function bladeStep(s, bp, dist, d) {
  const beat = Math.floor(bp);
  const newBeat = beat !== s.lastBeat && s.lastBeat !== null;
  s.lastBeat = beat;
  switch (s.state) {
    case BladeState.Walk:
      if (newBeat && dist <= d.lungeRangePx) {
        s.state = BladeState.Lunge;
        s.lungeBeat = beat;
        s.until = beat + d.lungeBeats;
        return "lunge";
      }
      return null;
    case BladeState.Lunge:
      if (bp >= s.until) { s.state = BladeState.Recover; s.until = bp + d.recoverBeats; return "recover"; }
      return null;
    case BladeState.Recover:
      if (bp >= s.until) { s.state = BladeState.Walk; return "walk"; }
      return null;
  }
  return null;
}

export class CultistBlade extends Enemy {
  constructor({ x = 0, y = 0, def, stats }) {
    super({ x, y, type: EnemyType.Melee, opts: defOpts(def, stats) });
    this.def = def;
    this._s = { state: BladeState.Walk, lastBeat: null, until: 0, lungeBeat: NaN };
    this._dirX = 1; this._dirY = 0;
    this._hit = false;
  }

  get state() { return this._s.state; }

  get lungeBeat() { return this._s.lungeBeat; }

  _behavior(dt, ctx) {
    const d = this.def, target = ctx.player, walls = ctx.walls ?? [];
    const tx = target.cx - this.cx, ty = target.cy - this.cy;
    const dist = Math.hypot(tx, ty);
    const before = this._s.state;
    const ev = bladeStep(this._s, beatPos(), dist, d);
    switch (before) {
      case BladeState.Walk:
        if (dist > 1) moveAndCollide(this, tx / dist * this.speed * dt, ty / dist * this.speed * dt, walls);
        this._contact(target);
        if (ev === "lunge") {
          if (dist > 1) { this._dirX = tx / dist; this._dirY = ty / dist; } else { this._dirX = 1; this._dirY = 0; }
          this._hit = false;
        }
        break;
      case BladeState.Lunge:
        this.puppet.triggerAttack(0.12);
        moveAndCollide(this, this._dirX * d.lungeSpeedPx * dt, this._dirY * d.lungeSpeedPx * dt, walls);
        if (!this._hit && this.touches(target, 10)) {
          this._hit = true;
          target.takeDamage(Math.round(this.contactDamage * d.slashDamageMul), this);
        }
        break;
      case BladeState.Recover:
        break;
    }
  }

  _contact(target) {
    if (this.contactDamage <= 0 || this.attackCooldown > 0 || !this.touches(target)) return;
    this.puppet.triggerAttack();
    target.takeDamage(this.contactDamage, this);
    this.attackCooldown = 0.6;
  }
}
