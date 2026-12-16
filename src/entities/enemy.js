import { rhythm } from "../core/rhythm.js";
import { distance, moveAndCollide } from "../core/collision.js";
import { emit } from "../core/particles.js";
import { USE_CHARACTER_SPRITES, STICK_SPRITE_KEYS } from "../core/sprite.js";
import { Puppet } from "../core/puppet.js";
import { POSE_SETS } from "../data/poses.js";
import { tierArtFor } from "../core/tierArt.js";
import { getGameTime, stageHash } from "../core/stageLook.js";
import { WoundRing, nextWoundSeed, radiusFor, toUv } from "./wounds.js";
import * as StageFx from "../core/stageFx.js";

export function beatPos() {
  return rhythm.running ? rhythm.getBeatPos() : getGameTime() * 2;
}

export function clockNow() {
  return rhythm.running ? rhythm.startTime + rhythm.getBeatPos() * rhythm.beatDuration : getGameTime();
}

export function beatSeconds() { return rhythm.running ? rhythm.beatDuration : 0.5; }

export function defOpts(def, stats) {
  return {
    w: def.sizePx, h: def.sizePx,
    maxHp: stats.maxHp, speed: stats.speed, contactDamage: stats.contactDamage,
    color: stats.color, goldDrop: stats.goldDrop, expDrop: stats.expDrop,
    spriteKey: def.sprite, poses: def.poses ?? null, drawScale: def.drawScale,
    drawnFacingLeft: !!def.drawnFacingLeft,
  };
}

export const EnemyType = Object.freeze({
  Melee: "Melee",
  Ranged: "Ranged",
  Bomber: "Bomber",
  Boss: "Boss",
});

export class Enemy {
  constructor({ x = 0, y = 0, type = EnemyType.Melee, gameState, opts = {} } = {}) {
    this.x = x; this.y = y;

    this.w = opts.w ?? (USE_CHARACTER_SPRITES ? 80 : 26);
    this.h = opts.h ?? (USE_CHARACTER_SPRITES ? 80 : 26);
    this.type = type;
    this.gameState = gameState;
    this.maxHp = opts.maxHp ?? 20;
    this.hp = this.maxHp;
    this.speed = opts.speed ?? 90;
    this.contactDamage = opts.contactDamage ?? 5;
    this.attackCooldown = 0;
    this.color = opts.color ?? "#ff6644";
    this.outline = opts.outline ?? "#000";
    this.flashTime = 0;
    this.removed = false;
    this.beatPhase = Math.random();
    this.solid = true;
    this.goldDrop = opts.goldDrop ?? 1;
    this.expDrop = opts.expDrop ?? 5;
    this.dropTable = opts.dropTable ?? null;

    this.spriteKey = opts.spriteKey ?? null;

    this.puppet = new Puppet({
      sizePx: this.w, drawScale: opts.drawScale ?? 1.1, shadowAlpha: 0.4, flashAlpha: 0.6, edgeFade: false,
      fallbackColor: this.color,
      walkPhase: Math.random() * Math.PI * 2,
      facing: Math.random() < 0.5 ? -1 : 1,
      stickVariant: USE_CHARACTER_SPRITES ? Math.floor(Math.random() * STICK_SPRITE_KEYS.length) : -1,

      poses: opts.poses === undefined ? (POSE_SETS[this.spriteKey] ?? null) : (POSE_SETS[opts.poses] ?? null),
    });

    this.puppet.drawnFacingLeft = !!opts.drawnFacingLeft;
    this.flip = this.puppet.flip;

    this.puppet.madness = true;
    this.puppet.wounds = new WoundRing();
    this.nextHitPoint = null;
    this._wounds = 0;
    this._woundSeed = nextWoundSeed();
  }

  get bobOffset() { return this.puppet.bobPx; }
  get rockAngle() { return this.puppet.rockAngle; }

  get cx() { return this.x + this.w / 2; }
  get cy() { return this.y + this.h / 2; }
  get rect() { return { x: this.x, y: this.y, w: this.w, h: this.h }; }
  get radius() { return Math.max(this.w, this.h) / 2; }

  get feet() {
    if (!USE_CHARACTER_SPRITES) return null;
    const fw = this.w * 0.6, fh = this.h * 0.35;
    return { ox: (this.w - fw) / 2, oy: this.h - fh, w: fw, h: fh };
  }
  get feetCx() { return this.cx; }
  get feetCy() { const f = this.feet; return f ? this.y + f.oy + f.h / 2 : this.cy; }
  get feetRadius() { const f = this.feet; return f ? Math.max(f.w, f.h) / 2 : this.radius; }

  touches(target, pad = 2) {
    const dx = (target.feetCx ?? target.cx) - this.feetCx;
    const dy = (target.feetCy ?? target.cy) - this.feetCy;
    const reach = this.feetRadius + (target.feetRadius ?? target.radius) + pad;
    return dx * dx + dy * dy <= reach * reach;
  }

  takeDamage(amount) {
    if (!this.removed) this._recordWound(amount);
    this.hp -= amount;

    if (!(this._feedbackTime > 0)) {
      this._feedbackTime = 1 / 60;
      this.flashTime = 0.1;
      emit({ x: this.cx, y: this.cy, count: 5, color: "#ffaaaa", speed: 80, life: 0.3 });
    }
    if (this.hp <= 0) this._die();
  }

  _recordWound(amount) {
    const point = this.nextHitPoint;
    this.nextHitPoint = null;
    const pup = this.puppet;
    if (!pup?.madness || !pup.wounds || !(amount > 0)) return;
    const feetY = this.y + this.h;
    const pose = pup.bodyPose(this.cx, feetY, true, false);
    if (!pose || !(pose.w > 0) || !(pose.h > 0)) return;
    const hero = point ? null : StageFx.hero();
    const sx = point ? point.x : hero ? hero.cx : this.cx, sy = point ? point.y : hero ? hero.cy : this.cy - 1;
    let dx = sx - this.cx, dy = sy - this.cy;
    const len = Math.hypot(dx, dy);
    if (len > 1e-4) { dx /= len; dy /= len; } else { dx = 0; dy = -1; }
    const n = ++this._wounds, seed = this._woundSeed;

    const turn = stageHash(seed, n, 50) * 0.9;
    const depth = 0.35 + 0.25 * (stageHash(seed, n, 51) + 1);
    const c = Math.cos(turn), s = Math.sin(turn);
    const rx = dx * c + dy * s, ry = -dx * s + dy * c;
    dx = rx; dy = ry;
    const radius = this.w / 2;
    const wx = this.cx + dx * radius * depth, wy = this.cy + dy * radius * depth;

    const ox = wx - pose.x, oy = wy - pose.y;
    const cr = Math.cos(pose.rot), sr = Math.sin(pose.rot);
    const lx = (ox * cr + oy * sr) / (pose.sx || 1), ly = (-ox * sr + oy * cr) / (pose.sy || 1);
    const uv = toUv(0.5 + lx / pose.w, 0.5 + ly / pose.h);
    pup.wounds.add(uv.u, uv.v, radiusFor(amount, this.maxHp), (stageHash(seed, n, 52) + 1) / 2, getGameTime());
    const blood = StageFx.blood();
    if (blood) {
      const size = Math.min(22, Math.max(8, 8 + 30 * amount / Math.max(1, this.maxHp))) * this.w / 80;
      blood.spatter(this.cx, feetY - this.w * 0.12, -dx, -dy, size, (Math.imul(seed, 97) + n) | 0);
    }
  }

  bleedOut() {
    StageFx.blood()?.pool(this.cx, this.y + this.h, this.w * 0.42, Math.imul(this._woundSeed ?? 0, 131) | 0);
  }

  _die() {
    this.removed = true;
    emit({ x: this.cx, y: this.cy, count: 16, color: this.color, speed: 200, life: 0.6 });
  }

  update(dt, ctx) {
    if (this.flashTime > 0) this.flashTime = Math.max(0, this.flashTime - dt);
    if (this._feedbackTime > 0) this._feedbackTime -= dt;
    if (this.attackCooldown > 0) this.attackCooldown = Math.max(0, this.attackCooldown - dt);

    if (!ctx?.player) return;
    const px = this.x, py = this.y;
    this._behavior(dt, ctx);

    const mdx = this.x - px;
    if (mdx > dt * 5) this.flip.setTarget(1);
    else if (mdx < -dt * 5) this.flip.setTarget(-1);

    this.puppet.tickWalk(dt, Math.hypot(this.x - px, this.y - py) > dt * 10);

    this.puppet.tickBob((rhythm.running ? rhythm.getBeatProgress() : 0) + this.beatPhase);
  }

  _behavior(dt, ctx) {

    const target = ctx.player;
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

  _seenThroughMadness() {
    const pup = this.puppet;
    pup.madness = true;
    if (this._horrorOf !== this.defId) { this._horrorOf = this.defId; pup.horror = tierArtFor(this.defId); }
  }

  render(ctx) {

    const pup = this.puppet;
    pup.spriteKey = USE_CHARACTER_SPRITES ? this.spriteKey : null;
    this._seenThroughMadness();
    pup.flashing = this.flashTime > 0;
    pup.stickVisible = USE_CHARACTER_SPRITES && !this.flying;
    pup.render(ctx, this.cx, this.y + this.h, drawEnemyFallback.bind(this));
    const cy = this.cy + pup.bobPx - pup.liftPx;

    if (this.hp < this.maxHp && !pup.waitingToEnter) {
      const bw = this.w + 6;
      const bh = 3;
      const bx = this.cx - bw / 2;
      const by = cy - this.h / 2 - 8;
      ctx.fillStyle = "#222";
      ctx.fillRect(bx, by, bw, bh);
      ctx.fillStyle = "#ff6644";
      const ratio = Math.max(0, Math.min(1, this.hp / this.maxHp));
      ctx.fillRect(bx, by, bw * ratio, bh);
    }
  }
}

function drawEnemyFallback(ctx, w, h, flashing) {
  ctx.fillStyle = flashing ? "#fff" : this.color;
  ctx.fillRect(-w / 2, -h / 2, w, h);
  ctx.strokeStyle = this.outline;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(-w / 2, -h / 2, w, h);

  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.arc(-4, -2, 2, 0, Math.PI * 2);
  ctx.arc(4, -2, 2, 0, Math.PI * 2);
  ctx.fill();
}

export const SPAWN_GAP = 40;
const ROOM_WALL = 16;

export function insideRoom(fx, fy, size, room) {
  if (!room) return { x: fx, y: fy };
  const halfW = size * 0.3, feetH = size * 0.35;
  return {
    x: Math.max(ROOM_WALL + halfW, Math.min(room.w - ROOM_WALL - halfW, fx)),
    y: Math.max(ROOM_WALL + feetH, Math.min(room.h - ROOM_WALL, fy)),
  };
}

export function minionContactDamage(contactDamage, minionDamageMul) {
  if (!(minionDamageMul < 1) || !(contactDamage > 0)) return contactDamage;
  return Math.max(1, Math.round(contactDamage * minionDamageMul));
}

export function summonSpot(fx, fy, size, player, room) {
  const clamp = (x, y) => insideRoom(x, y, size, room);
  let p;
  if (!player) {
    p = clamp(fx, fy);
  } else {
    const ax = player.feetCx ?? player.cx, ay = player.feetCy ?? player.cy;
    const minD = (player.feetRadius ?? player.radius) + size * 0.5 + SPAWN_GAP;
    p = clearOf(fx, fy, ax, ay, minD, clamp);
  }
  return { x: p.x - size / 2, y: p.y - size };
}

function clearOf(fx, fy, ax, ay, minD, clamp) {
  const dx = fx - ax, dy = fy - ay;
  const d2 = (x, y) => (x - ax) ** 2 + (y - ay) ** 2;
  if (dx * dx + dy * dy >= minD * minD) return clamp(fx, fy);

  const a0 = dx * dx + dy * dy > 1e-8 ? Math.atan2(dy, dx) : -Math.PI / 2;
  let best = clamp(fx, fy);
  let bestD = d2(best.x, best.y);
  for (let i = 0; i < 8; i++) {

    const k = Math.floor((i + 1) / 2) * (i % 2 === 1 ? 1 : -1);
    const a = a0 - k * Math.PI / 4;
    const p = clamp(ax + Math.cos(a) * minD, ay + Math.sin(a) * minD);
    const pd = d2(p.x, p.y);
    if (pd >= minD * minD * 0.98) return p;
    if (pd > bestD) { best = p; bestD = pd; }
  }
  return best;
}

export class MeleeEnemy extends Enemy {
  constructor(opts = {}) {
    super({
      ...opts,
      type: EnemyType.Melee,
      opts: {
        maxHp: 20, speed: 100, contactDamage: 5,
        color: "#c33", goldDrop: 2, expDrop: 8,
        spriteKey: "enemy_melee",
        ...(opts.opts ?? {}),
      },
    });
  }
}
