import { Enemy, EnemyType, MeleeEnemy, summonSpot } from "./enemy.js";
import { moveAndCollide } from "../core/collision.js";
import { rhythm } from "../core/rhythm.js";
import { emit } from "../core/particles.js";
import { hasSprite, USE_CHARACTER_SPRITES } from "../core/sprite.js";

export class Brood extends Enemy {
  constructor(opts = {}) {
    super({
      ...opts,
      type: EnemyType.Melee,
      opts: {
        w: USE_CHARACTER_SPRITES ? 110 : 40, h: USE_CHARACTER_SPRITES ? 110 : 34,
        maxHp: 45, speed: 58, contactDamage: 5,
        color: "#5a7a3a",
        goldDrop: 3, expDrop: 14,
        spriteKey: "enemy_brood",
        ...(opts.opts ?? {}),
      },
    });

    this.broodlingCount = opts.broodlingCount ?? 3;
    this.broodlingHp = opts.broodlingHp ?? 8;
    this.broodlingSpeed = opts.broodlingSpeed ?? 115;
    this.broodlingDamage = opts.broodlingDamage ?? 3;
    this.broodlingExp = opts.broodlingExp ?? 3;
    this.broodlingGold = opts.broodlingGold ?? 0;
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
  }

  onDeathSpawnEnemies(enemies, player = null, room = null) {

    const bSize = USE_CHARACTER_SPRITES ? 56 : 18;
    const half = bSize / 2;
    const radius = this.w * (USE_CHARACTER_SPRITES ? 0.85 : 0.65);
    for (let i = 0; i < this.broodlingCount; i++) {
      const a = (i / this.broodlingCount) * Math.PI * 2 + Math.random() * 0.4;
      const ox = Math.cos(a) * radius;
      const oy = Math.sin(a) * radius;
      const at = summonSpot(this.cx + ox, this.cy + oy + half, bSize, player, room);
      const m = new MeleeEnemy({
        x: at.x,
        y: at.y,
        opts: {
          w: bSize, h: bSize,
          maxHp: this.broodlingHp,
          speed: this.broodlingSpeed,
          contactDamage: this.broodlingDamage,
          color: "#7aa050",
          goldDrop: this.broodlingGold,
          expDrop: this.broodlingExp,
          spriteKey: "enemy_broodling",
        },
      });
      m._isBroodling = true;
      m.defId = "broodling";
      m.puppet.dropIn(0, 70, 0.22);
      enemies.push(m);
      emit({
        x: m.cx, y: m.cy,
        count: 8, color: "#9acc70", speed: 140, life: 0.4,
      });
    }

    emit({
      x: this.cx, y: this.cy,
      count: 22, color: "#5a7a3a", speed: 180, life: 0.55,
    });
  }

  render(ctx) {

    if (USE_CHARACTER_SPRITES && this.spriteKey && hasSprite(this.spriteKey)) {
      super.render(ctx);
      return;
    }

    const cy = this.cy + this.bobOffset;
    const beatPhase = rhythm.running ? rhythm.getBeatProgress() : 0;
    const breathe = 1 + (1 - beatPhase) * 0.04;

    ctx.fillStyle = "rgba(0,0,0,0.5)";
    ctx.beginPath();
    ctx.ellipse(this.cx, this.cy + this.h / 2 + 3, this.w / 2 + 2, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    const w = this.w * breathe, h = this.h * breathe;
    ctx.fillStyle = this.flashTime > 0 ? "#fff" : this.color;
    ctx.fillRect(this.cx - w / 2, cy - h / 2, w, h);
    ctx.strokeStyle = "#000";
    ctx.lineWidth = 2;
    ctx.strokeRect(this.cx - w / 2, cy - h / 2, w, h);

    ctx.strokeStyle = "rgba(0,0,0,0.5)";
    ctx.lineWidth = 1.2;
    for (const dy of [-h * 0.2, 0, h * 0.2]) {
      ctx.beginPath();
      ctx.moveTo(this.cx - w / 2 + 4, cy + dy);
      ctx.lineTo(this.cx + w / 2 - 4, cy + dy);
      ctx.stroke();
    }

    const eggPulse = 1 + (1 - beatPhase) * 0.18;
    const eggs = [
      [-w * 0.30, -h * 0.45],
      [ 0,        -h * 0.50],
      [ w * 0.30, -h * 0.45],
    ];
    for (const [dx, dy] of eggs) {
      const r = 4 * eggPulse;
      ctx.fillStyle = "#9acc70";
      ctx.beginPath();
      ctx.ellipse(this.cx + dx, cy + dy, r, r * 1.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#000";
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    ctx.fillStyle = "#ffd166";
    for (const [dx, dy] of [[-6, 2], [6, 2]]) {
      ctx.beginPath();
      ctx.arc(this.cx + dx, cy + dy, 2, 0, Math.PI * 2);
      ctx.fill();
    }

    if (this.hp < this.maxHp) {
      const bw = this.w + 6;
      const bh = 3;
      const bx = this.cx - bw / 2;
      const by = cy - this.h / 2 - 10;
      ctx.fillStyle = "#222";
      ctx.fillRect(bx, by, bw, bh);
      ctx.fillStyle = "#9acc70";
      const ratio = Math.max(0, Math.min(1, this.hp / this.maxHp));
      ctx.fillRect(bx, by, bw * ratio, bh);
    }
  }
}
