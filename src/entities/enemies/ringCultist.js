import { Enemy, EnemyType, defOpts } from "../enemy.js";
import { Projectile } from "../projectile.js";
import { css } from "../boss.js";

export function fanAngles(a0, d) {
  const out = [];
  for (let i = 0; i < d.fanShots; i++) {
    out.push(a0 + (d.fanShots === 1 ? 0 : (i / (d.fanShots - 1) - 0.5) * d.fanSpread * 2));
  }
  return out;
}

export class RingCultist extends Enemy {
  constructor({ x = 0, y = 0, def, stats }) {
    super({ x, y, type: EnemyType.Ranged, opts: { ...defOpts(def, stats), speed: 0 } });
    this.def = def;
    this.circle = null;
    this.angle = 0;
    this.volleys = 0;

    this.noEntrance = true;
  }

  _behavior(_dt, ctx) {
    if (this.circle?.held) return;

    const target = ctx.player;
    if (this.contactDamage <= 0 || this.attackCooldown > 0 || !this.touches(target)) return;
    this.puppet.triggerAttack();
    target.takeDamage(this.contactDamage, this);
    this.attackCooldown = 0.6;
  }

  fire(ox, oy, speedMul, ctx) {
    if (this.removed) return;
    this.volleys++;
    this.puppet.triggerAttack(0.3);
    const d = this.def, color = css(d.shotColor), sp = d.shotSpeedPx * speedMul;
    for (const a of fanAngles(Math.atan2(oy, ox), d)) {
      ctx.projectiles?.push(new Projectile({
        x: this.cx, y: this.cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        damage: d.shotDamage, range: 700, color, radius: d.shotRadiusPx, ownerId: "enemy",
      }));
    }
  }
}
