import { Enemy, EnemyType } from "./enemy.js";
import { moveAndCollide } from "../core/collision.js";
import { rhythm } from "../core/rhythm.js";
import { emit } from "../core/particles.js";
import { BrinePuddle } from "./weaponEffects.js";
import { hasSprite, USE_CHARACTER_SPRITES } from "../core/sprite.js";

export class BrineEnemy extends Enemy {
  constructor(opts = {}) {
    super({
      ...opts,
      type: EnemyType.Melee,
      opts: {
        w: USE_CHARACTER_SPRITES ? 80 : 30, h: USE_CHARACTER_SPRITES ? 80 : 24,
        maxHp: 18, speed: 78, contactDamage: 4,
        color: "#5a8acc",
        goldDrop: 2, expDrop: 8,
        spriteKey: "enemy_brinekin",
        ...(opts.opts ?? {}),
      },
    });

    this.puddleRadius = opts.puddleRadius ?? 52;
    this.puddleDamage = opts.puddleDamage ?? 3;
    this.puddleLife = opts.puddleLife ?? 5.5;
    this.puddleTick = opts.puddleTick ?? 0.5;

    this._dripTimer = 0;
  }

  _behavior(dt, ctx) {
    const target = ctx.player;
    if (!target) return;
    const dx = target.cx - this.cx;
    const dy = target.cy - this.cy;
    const d = Math.hypot(dx, dy);
    if (d > 1) {
      const nx = dx / d, ny = dy / d;
      moveAndCollide(this, nx * this.speed * dt, ny * this.speed * dt, ctx.walls ?? []);
    }
    if (this.touches(target) && this.attackCooldown === 0) {
      this.puppet.triggerAttack();
      target.takeDamage(this.contactDamage, this);
      this.attackCooldown = 0.6;
    }

    this._dripTimer -= dt;
    if (this._dripTimer <= 0) {
      this._dripTimer = 0.4 + Math.random() * 0.5;
      emit({
        x: this.cx + (Math.random() - 0.5) * this.w * 0.6,
        y: this.cy + this.h / 2,
        count: 1, color: "#a8d4f0", speed: 30, life: 0.45,
      });
    }
  }

  onDeathSpawnEffects(effects) {
    effects.push(new BrinePuddle({
      x: this.cx, y: this.cy,
      radius: this.puddleRadius,
      damage: this.puddleDamage,
      life: this.puddleLife,
      tickInterval: this.puddleTick,
      color: "#5a8acc",
    }));
  }

  render(ctx) {

    if (USE_CHARACTER_SPRITES && this.spriteKey && hasSprite(this.spriteKey)) {
      super.render(ctx);
      return;
    }

    const cy = this.cy + this.bobOffset;

    ctx.fillStyle = "rgba(20, 50, 100, 0.45)";
    ctx.beginPath();
    ctx.ellipse(this.cx, this.cy + this.h / 2 + 2, this.w / 2 + 4, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    const beatPhase = rhythm.running ? rhythm.getBeatProgress() : 0;
    const slosh = Math.sin(beatPhase * Math.PI * 2) * 0.06;
    const bodyW = this.w / 2 * (1 + slosh);
    const bodyH = this.h / 2 * (1 - slosh * 0.5);
    ctx.fillStyle = this.flashTime > 0 ? "#fff" : this.color;
    ctx.beginPath();
    ctx.ellipse(this.cx, cy + 2, bodyW, bodyH, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#000";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = "rgba(168, 212, 240, 0.5)";
    ctx.beginPath();
    ctx.ellipse(this.cx - bodyW * 0.25, cy - 2, bodyW * 0.45, bodyH * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();

    const eyeR = 3 + (1 - beatPhase) * 1.2;
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(this.cx, cy - 4, eyeR, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#000";
    ctx.beginPath();
    ctx.arc(this.cx, cy - 4, eyeR * 0.55, 0, Math.PI * 2);
    ctx.fill();

    if (this.hp < this.maxHp) {
      const bw = this.w + 6;
      const bh = 3;
      const bx = this.cx - bw / 2;
      const by = cy - this.h / 2 - 8;
      ctx.fillStyle = "#222";
      ctx.fillRect(bx, by, bw, bh);
      ctx.fillStyle = "#5a8acc";
      const ratio = Math.max(0, Math.min(1, this.hp / this.maxHp));
      ctx.fillRect(bx, by, bw * ratio, bh);
    }
  }
}
