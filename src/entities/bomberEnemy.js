import { Enemy, EnemyType } from "./enemy.js";
import { moveAndCollide } from "../core/collision.js";
import { emit } from "../core/particles.js";
import * as StageFx from "../core/stageFx.js";
import * as Ink from "../core/ink.js";

const _A = [], _B = [];
const SCORCH = { r: 60 / 255, g: 34 / 255, b: 22 / 255, a: 1 };
const EMBER = { r: 0.95, g: 0.55, b: 0.25, a: 1 };
const HATCH = { r: 0.78, g: 0.19, b: 0.2, a: 1 };
const FUSE_RED = { r: 0.85, g: 0.25, b: 0.2, a: 1 };

const DEATH_FUSE = 0.55;
const AFTERGLOW = 0.45;

export class BomberEnemy extends Enemy {
  constructor(opts = {}) {
    super({
      ...opts,
      type: EnemyType.Bomber,
      opts: {
        maxHp: 12, speed: 140, contactDamage: 0,
        color: "#ff8030", goldDrop: 2, expDrop: 9,
        spriteKey: "enemy_bomber",
        ...(opts.opts ?? {}),
      },
    });
    this.inkSeed = Ink.nextSeed();
    this.dying = false;
    this.deathFuse = 0;
    this.exploded = false;
    this.afterglow = 0;
    this.explosionRadius = 60;
    this.explosionDamage = 12;
    this.fuse = 0;
    this.fuseTime = 0.5;
  }

  takeDamage(amount) {

    if (this.dying || this.exploded) return;
    super.takeDamage(amount);

  }

  _die() {

    this.dying = true;
    this.deathFuse = DEATH_FUSE;

  }

  _behavior(dt, ctx) {

    if (this.exploded) {
      this.afterglow -= dt;
      if (this.afterglow <= 0) this.removed = true;
      return;
    }

    if (this.dying) {
      this.puppet.triggerAttack(0.1);
      this.deathFuse -= dt;
      if (this.deathFuse <= 0) this._detonate(ctx);
      return;
    }

    const target = ctx.player;
    if (!target) return;
    const dx = target.cx - this.cx, dy = target.cy - this.cy;
    const d = Math.hypot(dx, dy);

    if (d >= 1) {
      const nx = dx / d, ny = dy / d;
      moveAndCollide(this, nx * this.speed * dt, ny * this.speed * dt, ctx.walls ?? []);
    }
    if (this.touches(target, 18)) {
      this.fuse += dt;
      if (this.fuse >= this.fuseTime) this._detonate(ctx);
    } else if (this.fuse > 0) {

      this.fuse = Math.max(0, this.fuse - dt * 0.6);
    }
  }

  _detonate(ctx) {
    if (this.exploded) return;
    this.dying = false;
    this.exploded = true;
    this.afterglow = AFTERGLOW;

    this.puppet.bodyVisible = this.puppet.stickVisible = this.puppet.shadowVisible = false;
    emit({ x: this.cx, y: this.cy, count: 28, color: "#ff8030", speed: 280, life: 0.55 });
    StageFx.explosion(this.cx, this.cy);
    if (!ctx) return;
    const player = ctx.player;
    if (player) {
      const dx = player.cx - this.cx, dy = player.cy - this.cy;
      if (dx * dx + dy * dy <= this.explosionRadius * this.explosionRadius) {
        player.takeDamage(this.explosionDamage, this);
      }
    }

    for (const other of (ctx.hittables ?? ctx.enemies ?? [])) {
      if (other === this || other.removed) continue;
      const dx = other.cx - this.cx, dy = other.cy - this.cy;
      if (dx * dx + dy * dy <= this.explosionRadius * this.explosionRadius) {
        other.takeDamage(Math.round(this.explosionDamage * 0.7));
      }
    }
  }

  render(ctx) {
    const step = Ink.inkNow();
    const cx = this.cx, cy = this.cy;
    if (this.exploded) {

      const t = Math.max(0, this.afterglow / AFTERGLOW);
      const r = this.explosionRadius * 0.7 * (0.8 + 0.2 * t);
      Ink.circle(_B, cx, cy, r, 16, 0.22, this.inkSeed, 0);
      Ink.wobble(_A, _B, r * 0.04, this.inkSeed, step);
      Ink.cutout(ctx, _A, SCORCH, { shadow: false, alpha: Math.min(1, t * 2) * 0.85 });
      Ink.circle(_B, cx, cy, r * 0.5, 10, 0.3, this.inkSeed + 1, 0);
      Ink.fill(ctx, _B, EMBER, Math.min(1, t * 2) * 0.7);
      return;
    }

    if (this.dying) {
      const t = 1 - Math.max(0, this.deathFuse / DEATH_FUSE);
      const r = this.explosionRadius;
      const fillR = r * (0.5 + t * 0.5);
      const K = Math.SQRT1_2;
      for (let i = -4; i <= 4; i++) {
        const o = i / 4.5 * fillR, half = Math.sqrt(Math.max(0, fillR * fillR - o * o));

        const bx = cx + K * o, by = cy - K * o;
        Ink.scribble(_A, bx - K * half, by - K * half, bx + K * half, by + K * half, 3, 1.2, this.inkSeed, step, 10 + i);
        Ink.polyline(ctx, _A, 1.4, HATCH, false, 0.35 + 0.3 * t);
      }
      Ink.dashedRing(ctx, cx, cy, r, 2 + t * 2, 14, HATCH, this.inkSeed, step);
      const x = 7;
      Ink.scribble(_A, cx - x, cy - x, cx + x, cy + x, 2, 1, this.inkSeed, step, 1);
      Ink.polyline(ctx, _A, 2 + t * 2, HATCH);
      Ink.scribble(_A, cx - x, cy + x, cx + x, cy - x, 2, 1, this.inkSeed, step, 2);
      Ink.polyline(ctx, _A, 2 + t * 2, HATCH);
    }

    super.render(ctx);

    if (!this.dying && this.fuse > 0 && !this.puppet.waitingToEnter) {
      const t = this.fuse / this.fuseTime;
      Ink.dashedRing(ctx, cx, cy + this.bobOffset, this.w * 0.7 + t * 6, 2, 8, FUSE_RED, this.inkSeed, step, 0.6, 0.5 + t * 0.5);
    }
  }
}
