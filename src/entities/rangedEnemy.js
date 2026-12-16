import { Enemy, EnemyType } from "./enemy.js";
import { distance, moveAndCollide } from "../core/collision.js";
import { Projectile } from "./projectile.js";
import { rhythm } from "../core/rhythm.js";

export class RangedEnemy extends Enemy {
  constructor(opts = {}) {
    super({
      ...opts,
      type: EnemyType.Ranged,
      opts: {
        maxHp: 14, speed: 70, contactDamage: 3,
        color: "#7a3a8a", goldDrop: 2, expDrop: 10,
        spriteKey: "enemy_ranged",
        ...(opts.opts ?? {}),
      },
    });
    this.idealRange = 220;
    this.minRange = 140;
    this.fireCooldown = 1.6;
    this._fireTimer = Math.random() * this.fireCooldown;
  }

  _behavior(dt, ctx) {
    const target = ctx.player;
    const dx = target.cx - this.cx;
    const dy = target.cy - this.cy;
    const d = Math.hypot(dx, dy);
    if (d < 1) return;
    const nx = dx / d, ny = dy / d;

    let mvx = 0, mvy = 0;
    if (d < this.minRange) { mvx = -nx; mvy = -ny; }
    else if (d > this.idealRange + 40) { mvx = nx; mvy = ny; }
    if (mvx !== 0 || mvy !== 0) {
      moveAndCollide(this, mvx * this.speed * dt, mvy * this.speed * dt, ctx.walls ?? []);
    }

    this._fireTimer -= dt;
    if (this._fireTimer <= 0 && d <= this.idealRange + 80) {
      this._fireTimer = this.fireCooldown;
      this.puppet.triggerAttack(0.3);
      const speed = 280;
      ctx.projectiles?.push(new Projectile({
        x: this.cx, y: this.cy,
        vx: nx * speed, vy: ny * speed,
        damage: 4,
        range: this.idealRange + 60,
        color: "#9a6acc",
        radius: 5,
        ownerId: "enemy",
      }));
    }

    if (this.touches(target) && this.attackCooldown === 0) {
      this.puppet.triggerAttack();
      target.takeDamage(this.contactDamage, this);
      this.attackCooldown = 0.6;
    }
  }
}
