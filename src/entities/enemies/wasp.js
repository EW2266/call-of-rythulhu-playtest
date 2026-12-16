import { Enemy, EnemyType, defOpts, beatPos, insideRoom } from "../enemy.js";
import { Projectile } from "../projectile.js";
import { mod4 } from "../../core/rhythm.js";
import { getStep } from "../../core/stageLook.js";
import * as Ink from "../../core/ink.js";
import { spawnRand } from "./boar.js";

export function waspVolley(beat, fireEveryBeats) {
  if (mod4(beat) === 0) return "fan";
  return beat % fireEveryBeats === 0 ? "single" : null;
}

export function waspSide(beat) { return (Math.trunc(beat / 8) & 1) === 0 ? 1 : -1; }

export class Wasp extends Enemy {
  constructor({ x = 0, y = 0, def, stats }) {
    super({ x, y, type: EnemyType.Ranged, opts: defOpts(def, stats) });
    this.def = def;
    this._lastBeat = null;
    this._bobPhase = spawnRand(x, y, 2) * Math.PI * 2;
    this.hoverPx = def.hoverPx;
    this._hoverStep = null;
    this.volleys = 0;
    this.flying = true;
    this.puppet.shadowAlpha = 0.25;
    this.puppet.stickVisible = false;
  }

  _behavior(dt, ctx) {
    const d = this.def, target = ctx.player;
    this._bobPhase += dt * 5;
    this.hoverPx = d.hoverPx + Math.sin(this._bobPhase) * 5;

    const tx = target.cx - this.cx, ty = target.cy - this.cy;
    const dist = Math.hypot(tx, ty);
    if (dist < 1) return;
    const nx = tx / dist, ny = ty / dist;

    const beat = Math.floor(beatPos());
    const side = waspSide(beat);
    let mx = ny * side * d.strafeSpeedPx, my = -nx * side * d.strafeSpeedPx;
    if (dist < d.minRangePx) { mx -= nx * this.speed; my -= ny * this.speed; }
    else if (dist > d.idealRangePx + 40) { mx += nx * this.speed; my += ny * this.speed; }
    this._fly(mx * dt, my * dt, ctx.roomBounds);

    if (beat !== this._lastBeat) {
      const fresh = this._lastBeat !== null;
      this._lastBeat = beat;
      if (fresh && dist <= d.idealRangePx + 120) {
        const v = waspVolley(beat, d.fireEveryBeats);
        if (v === "fan") this._fire(nx, ny, d.fanShots, d.fanSpread, ctx);
        else if (v === "single") this._fire(nx, ny, 1, 0, ctx);
      }
    }
    if (this.touches(target) && this.attackCooldown === 0 && this.contactDamage > 0) {
      this.puppet.triggerAttack();
      target.takeDamage(this.contactDamage, this);
      this.attackCooldown = 0.6;
    }
  }

  _fly(dx, dy, room) {
    const p = insideRoom(this.cx + dx, this.y + this.h + dy, this.w, room);
    this.x = p.x - this.w / 2;
    this.y = p.y - this.h;
  }

  _fire(nx, ny, shots, spread, ctx) {
    const d = this.def;
    this.volleys++;
    this.puppet.triggerAttack(0.25);
    const a0 = Math.atan2(ny, nx);
    for (let i = 0; i < shots; i++) {

      const a = a0 + (shots === 1 ? 0 : (i / (shots - 1) - 0.5) * spread * 2);
      ctx.projectiles?.push(new Projectile({
        x: this.cx, y: this.cy - this.hoverPx,
        vx: Math.cos(a) * d.shotSpeedPx, vy: Math.sin(a) * d.shotSpeedPx,
        damage: d.shotDamage, range: d.idealRangePx + 160,
        color: Ink.css(d.shotColor), radius: d.shotRadiusPx, ownerId: "enemy",
      }));
    }
  }

  render(ctx) {

    const step = getStep();
    if (step !== this._hoverStep) { this._hoverStep = step; this.puppet.hoverPx = Math.round(this.hoverPx); }
    super.render(ctx);
  }
}
