import { Enemy, EnemyType, defOpts, beatPos } from "../enemy.js";
import { moveAndCollide } from "../../core/collision.js";
import { emit } from "../../core/particles.js";
import { stageHash } from "../../core/stageLook.js";
import * as StageFx from "../../core/stageFx.js";

export const BoarState = Object.freeze({ Trot: "Trot", Paw: "Paw", Charge: "Charge", Stunned: "Stunned" });

export function spawnRand(x, y, channel) {
  return (stageHash((Math.round(x) * 7919 + Math.round(y)) | 0, 0, channel) + 1) / 2 * 0.999999;
}

export class Boar extends Enemy {
  constructor({ x = 0, y = 0, def, stats }) {
    super({ x, y, type: EnemyType.Melee, opts: defOpts(def, stats) });
    this.def = def;
    this.state = BoarState.Trot;
    this._untilBeat = 0;
    this._dirX = 1; this._dirY = 0;
    this._cooldown = 0.6 + spawnRand(x, y, 1) * def.cooldownSeconds;
    this._chargeT = 0;
    this._dust = 0;
    this._hitThisCharge = false;
  }

  get chargeBeat() { return this.state === BoarState.Paw ? this._untilBeat : NaN; }

  _behavior(dt, ctx) {
    const d = this.def, target = ctx.player;
    const tx = target.cx - this.cx, ty = target.cy - this.cy;
    const dist = Math.hypot(tx, ty);
    const walls = ctx.walls ?? [];
    switch (this.state) {
      case BoarState.Trot: {
        if (dist > 1) moveAndCollide(this, tx / dist * this.speed * dt, ty / dist * this.speed * dt, walls);
        this._contact(target);
        this._cooldown -= dt;
        if (this._cooldown <= 0 && dist <= d.chargeRangePx && dist >= d.minChargePx) {
          this.state = BoarState.Paw;
          this._dirX = tx / dist; this._dirY = ty / dist;

          this._untilBeat = Math.floor(beatPos()) + 1 + d.windupBeats;
        }
        break;
      }
      case BoarState.Paw: {
        this.puppet.triggerTurn(0.1);

        const bp = beatPos();
        if (bp < this._untilBeat - 0.5 && dist > 1) { this._dirX = tx / dist; this._dirY = ty / dist; }
        this.flip.setTarget(this._dirX >= 0 ? 1 : -1);
        if ((this._dust -= dt) <= 0) {
          this._dust = 0.12;
          emit({ x: this.cx - this._dirX * this.w * 0.35, y: this.y + this.h, count: 2, color: "#b89a6a", speed: 70, life: 0.35 });
        }
        if (bp >= this._untilBeat) {
          this.state = BoarState.Charge;
          this._chargeT = 0;
          this._hitThisCharge = false;
          emit({ x: this.cx, y: this.y + this.h, count: 10, color: "#c9a46a", speed: 140, life: 0.4 });
        }
        break;
      }
      case BoarState.Charge: {
        this._chargeT += dt;
        this.puppet.triggerAttack(0.1);
        const bx = this.x, by = this.y;
        const want = d.chargeSpeedPx * dt;
        moveAndCollide(this, this._dirX * want, this._dirY * want, walls);
        const got = (this.x - bx) * this._dirX + (this.y - by) * this._dirY;
        if (!this._hitThisCharge && this.touches(target, 8)) {
          this._hitThisCharge = true;
          target.takeDamage(Math.round(this.contactDamage * d.chargeDamageMul), this);
        }
        if (this._chargeT > 0.05 && got < want * 0.35) {

          this.state = BoarState.Stunned;
          this._untilBeat = Math.floor(beatPos()) + 1 + d.stunBeats;
          const hx = this.cx + this._dirX * this.w * 0.45, hy = this.y + this.h + this._dirY * this.w * 0.45;
          emit({ x: hx, y: hy, count: 14, color: "#c9a46a", speed: 180, life: 0.45 });
          StageFx.boarHitWall(hx, hy);
        } else if (this._chargeT >= d.maxChargeSeconds) {
          this.state = BoarState.Trot;
          this._cooldown = d.cooldownSeconds;
        }
        break;
      }
      case BoarState.Stunned: {
        this.puppet.triggerHurt(0.1);
        if (beatPos() >= this._untilBeat) {
          this.state = BoarState.Trot;
          this._cooldown = d.cooldownSeconds;
        }
        break;
      }
    }
  }

  _contact(target) {
    if (this.contactDamage <= 0 || this.attackCooldown > 0 || !this.touches(target)) return;
    this.puppet.triggerAttack();
    target.takeDamage(this.contactDamage, this);
    this.attackCooldown = 0.6;
  }
}
