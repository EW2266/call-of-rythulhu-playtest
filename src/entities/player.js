import { rhythm } from "../core/rhythm.js";
import { getMoveAxis, wasPressed, getMouseWorld } from "../core/input.js";
import { moveAndCollide } from "../core/collision.js";
import { renderWeaponOverlay, renderHeldWeapon } from "../weapons/weapon.js";
import { damageHp, changeSync } from "../core/gameState.js";
import { reportBeat } from "../core/beatFeedback.js";
import { emit } from "../core/particles.js";
import { dashLingerBonus, onBeatSpeedBonus } from "../systems/passives.js";
import { hasSprite, getSilhouette, drawSprite, USE_CHARACTER_SPRITES, STICK_SPRITE_KEYS } from "../core/sprite.js";
import * as Ink from "../core/ink.js";
import { stageHash } from "../core/stageLook.js";
import { Puppet } from "../core/puppet.js";
import { POSE_SETS } from "../data/poses.js";
import { CHARACTER_DEFS } from "../data/characters.js";
import * as StageFx from "../core/stageFx.js";
import { PlayerStatus } from "../core/playerStatus.js";
import { clockNow } from "./enemy.js";

const POISON_FLASH = 0.22;
const POISON_GREEN = "rgb(140, 255, 115)";
const POISONED_TINT = "rgb(219, 255, 209)";
const WEB_INK = { r: 0.86, g: 0.88, b: 0.92, a: 1 };

const DASH_DURATION = 0.18;
const DASH_SPEED = 620;
const DASH_COOLDOWN = 0.45;
const DASH_TRAIL_INTERVAL = 0.04;
const DASH_LINGER_ONBEAT = 0.35;
const TRAIL_LIFE = 0.4;
const DEG = Math.PI / 180;
const HELD_UP_PX = 30;

const GHOST_PAPER_CSS = Ink.css(Ink.tint("#7ad7ff"));
const GHOST_INK_CSS = Ink.css(Ink.BLACK);
const LINGER_PAPER = Ink.tint("#ffd166");
const _inkPts = [];

export const HAND_REACH = 0.35;

export class Player {
  constructor({ x = 0, y = 0, gameState, status = null } = {}) {
    this.x = x; this.y = y;

    this.w = USE_CHARACTER_SPRITES ? 80 : 26;
    this.h = this.w;
    this.color = "#7ad7ff";
    this.gameState = gameState;
    this.aimAngle = 0;
    this.facing = 0;
    this.flashTime = 0;
    this.invulnTime = 0;
    this.movingOnBeat = false;
    this.solids = [];

    this.puppet = new Puppet({
      sizePx: this.w, drawScale: 1.1, shadowAlpha: 0.45, flashAlpha: 0.5, edgeFade: true,
      fallbackColor: this.color, facing: 1,
      stickVariant: USE_CHARACTER_SPRITES ? Math.floor(Math.random() * STICK_SPRITE_KEYS.length) : -1,
    });
    this.flip = this.puppet.flip;

    this.torn = false;
    this.inkSeed = Ink.nextSeed();

    this.status = status ?? new PlayerStatus();
    this._poisonFlash = 0;
    this.status.onPoisonTick = (dmg) => {
      this._poisonFlash = POISON_FLASH;
      if (dmg > 0) emit({ x: this.cx, y: this.cy, count: 5, color: "#8fdc6a", speed: 90, life: 0.4 });
    };

    this.dash = {
      active: false,
      timeLeft: 0,
      vx: 0, vy: 0,
      cooldown: 0,
      onBeatDash: false,
      trail: [],
    };
  }

  get cx() { return this.x + this.w / 2; }
  get cy() { return this.y + this.h / 2; }
  get rect() { return { x: this.x, y: this.y, w: this.w, h: this.h }; }
  get radius() { return this.w / 2; }

  get feet() {
    if (!USE_CHARACTER_SPRITES) return null;
    const fw = this.w * 0.6, fh = this.h * 0.35;
    return { ox: (this.w - fw) / 2, oy: this.h - fh, w: fw, h: fh };
  }
  get feetCx() { return this.cx; }
  get feetCy() { const f = this.feet; return f ? this.y + f.oy + f.h / 2 : this.cy; }
  get feetRadius() { const f = this.feet; return f ? Math.max(f.w, f.h) / 2 : this.radius; }

  setSolids(s) { this.solids = s; }

  _startDash(axis, mouseWorld) {

    let dx = axis.x, dy = axis.y;
    if (dx === 0 && dy === 0) {
      dx = Math.cos(this.aimAngle);
      dy = Math.sin(this.aimAngle);
    }
    const len = Math.hypot(dx, dy) || 1;
    this.dash.vx = (dx / len) * DASH_SPEED;
    this.dash.vy = (dy / len) * DASH_SPEED;
    this.dash.active = true;
    this.dash.timeLeft = DASH_DURATION;
    this.dash.trailClock = DASH_TRAIL_INTERVAL;
    this.dash.cooldown = DASH_COOLDOWN;

    const onBeat = rhythm.running && rhythm.isOnBeat(150);
    this.dash.onBeatDash = onBeat;

    const lingerExtra = onBeat ? dashLingerBonus(this.gameState) : 0;
    const invul = DASH_DURATION + (onBeat ? DASH_LINGER_ONBEAT : 0) + lingerExtra;
    this.invulnTime = Math.max(this.invulnTime, invul);

    if (onBeat) changeSync(this.gameState, 3);
    else changeSync(this.gameState, -1);
    reportBeat(onBeat);
    StageFx.dash(onBeat);

    emit({
      x: this.cx, y: this.cy,
      count: onBeat ? 16 : 8,
      color: onBeat ? "#ffffaa" : "#7ad7ff",
      speed: 220, life: 0.3,
    });
  }

  baseSpeed() {
    const dex = this.gameState?.attributes?.DEX ?? 5;
    return 150 + dex * 8;
  }

  takeDamage(amount, source) {
    if (this.invulnTime > 0 || this.torn) return;
    if (!this.gameState) return;
    if (!(amount > 0)) return;
    damageHp(this.gameState, amount);
    this.onDamaged?.(amount);
    this.invulnTime = 0.6;
    this.flashTime = 0.2;
    StageFx.playerHurt(this.cx, this.cy);
    emit({ x: this.cx, y: this.cy, count: 12, color: "#ff7060", speed: 160, life: 0.4 });
  }

  update(dt, ctx) {

    const mw = getMouseWorld();
    const ax = mw.x - this.cx, ay = mw.y - this.cy;
    const reach = this.w * HAND_REACH;
    if (ax * ax + ay * ay > reach * reach) this.aimAngle = Math.atan2(ay, ax);

    const axis = getMoveAxis();
    const moving = axis.x !== 0 || axis.y !== 0;

    if (this.dash.cooldown > 0) this.dash.cooldown = Math.max(0, this.dash.cooldown - dt);

    if (!this.dash.active && this.dash.cooldown === 0 && wasPressed("space")) {
      this._startDash(axis, mw);
    }

    if (this.dash.active) {

      this.dash.timeLeft -= dt;
      moveAndCollide(this, this.dash.vx * dt, this.dash.vy * dt, this.solids);

      this.dash.trailClock = (this.dash.trailClock ?? 0) + dt;
      if (this.dash.trailClock >= DASH_TRAIL_INTERVAL) {
        this.dash.trailClock %= DASH_TRAIL_INTERVAL;

        const pose = this.puppet.bodyPose(this.cx, this.y + this.h, true);
        this.dash.trail.push({
          x: pose ? pose.x : this.cx, y: pose ? pose.y : this.cy, age: 0,
          sx: pose ? pose.sx : this.flip.getScaleX(), sy: pose ? pose.sy : 1,
          rot: pose ? pose.rot : 0, key: pose ? pose.key : null,
          w: pose ? pose.w : this.w, h: pose ? pose.h : this.h,
          seed: Ink.nextSeed(),
        });
      }
      if (this.dash.timeLeft <= 0) {
        this.dash.active = false;
      }
      this.movingOnBeat = false;
    } else if (moving) {
      this.facing = Math.atan2(axis.y, axis.x);
      const onBeat = rhythm.running && rhythm.isOnBeat(150);
      this.movingOnBeat = onBeat;

      const onBeatMul = 1.35 + (onBeat ? onBeatSpeedBonus(this.gameState) : 0);

      const speed = this.baseSpeed() * (onBeat ? onBeatMul : 1) * this.status.speedMultiplier(clockNow());
      const dx = axis.x * speed * dt;
      const dy = axis.y * speed * dt;
      moveAndCollide(this, dx, dy, this.solids);
    } else {
      this.movingOnBeat = false;
    }

    for (const t of this.dash.trail) t.age += dt;
    this.dash.trail = this.dash.trail.filter(t => t.age < TRAIL_LIFE);

    const dx = mw.x - this.cx;
    if (dx < -20) this.flip.setTarget(-1);
    else if (dx > 20) this.flip.setTarget(1);

    this.puppet.tickWalk(dt, moving || this.dash.active);

    if (this.invulnTime > 0) this.invulnTime = Math.max(0, this.invulnTime - dt);
    if (this.flashTime > 0) this.flashTime = Math.max(0, this.flashTime - dt);
    if (this._poisonFlash > 0) this._poisonFlash = Math.max(0, this._poisonFlash - dt);

    if (rhythm.running && !this.torn) this.status.tick(this.gameState, rhythm.getCurrentBeat());

    this.puppet.tickBob(rhythm.running ? rhythm.getBeatProgress() : 0);
  }

  get celebrating() { return !this.torn && this.puppet.showingPickup; }

  celebrateItem(iconKey) {
    this.puppet.triggerPickup();
    this._heldUp = iconKey ?? null;
    StageFx.itemGet(this.cx, this.cy - this.w * 1.15);
  }

  get bobOffset() { return this.puppet.bobPx; }
  get rockAngle() { return this.puppet.rockAngle; }

  render(ctx) {
    if (this.torn) return;
    const pup = this.puppet;

    const step = Ink.inkNow();
    if (this.dash.trail.length) {
      const m = ctx.getTransform();
      const baked = typeof document !== "undefined" && m.b === 0 && m.c === 0 && m.a > 0 && m.a === m.d;
      if (baked) this._claimGhostCanvases();
      for (const t of this.dash.trail) {
        if (baked && t.key) this._blitGhost(ctx, m, t, step);
        else this._drawGhost(ctx, t, step);
      }
    }

    let drawBody = true;
    if (!this.dash.active && this.invulnTime > 0) {
      const blinkFreq = this.dash.onBeatDash ? 12 : 20;
      drawBody = Math.floor(this.invulnTime * blinkFreq) % 2 !== 0;
    }

    const charId = this.gameState?.characterId;
    const charSpriteKey = charId ? `char_${charId}` : null;
    pup.spriteKey = !USE_CHARACTER_SPRITES ? null
      : (charSpriteKey && hasSprite(charSpriteKey)) ? charSpriteKey
      : (hasSprite("player") ? "player" : null);

    pup.setPoses(pup.spriteKey === charSpriteKey ? (POSE_SETS[CHARACTER_DEFS[charId]?.poses] ?? null) : null);
    pup.bodyAlpha = 1;
    pup.bodyVisible = drawBody;
    pup.flashing = this.flashTime > 0;

    pup.bodyTint = this._poisonFlash > 0 ? POISON_GREEN : this.status.poisoned ? POISONED_TINT : null;

    pup.stickVisible = USE_CHARACTER_SPRITES && !this.dash.active;
    pup.shadowVisible = !this.dash.active;

    const cx = this.cx + pup.jitterX;
    const cy = this.cy + pup.bobPx + pup.jitterY;

    const bx = this.cx, by = this.cy + pup.bobPx;
    if (this.dash.active) this._drawSpeedLines(ctx, bx, by, step);

    if (rhythm.running && this.status.slowed(clockNow())) this._drawWebStrands(ctx, step);

    if (!this.dash.active && this.dash.onBeatDash && this.invulnTime > 0) {

      const a = Math.min(1, this.invulnTime / DASH_LINGER_ONBEAT);
      const r = this.w * (0.5 + 0.14 * a);
      const bake = this._lingerBake ?? (this._lingerBake = new Ink.InkBake());
      bake.draw(ctx, bx, by, step, r * 1.06 + 6, (g) => {
        Ink.circle(_inkPts, 0, 0, r, 26, 0.04, this.inkSeed, step);
        Ink.strip(g, _inkPts, 1.5 + 4 * a, LINGER_PAPER, true);
      });
    }

    if (this.movingOnBeat) {
      const r = this.w * 0.72;
      const bake = this._beatBake ?? (this._beatBake = new Ink.InkBake());
      bake.draw(ctx, bx, by, step, r * 1.03 + 6, (g) => {
        Ink.dashedRing(g, 0, 0, r, Ink.outlinePx() * 1.6 + 3, 12, Ink.BLACK, this.inkSeed, step);
        Ink.dashedRing(g, 0, 0, r, 3, 12, LINGER_PAPER, this.inkSeed, step);
      });
    }

    pup.render(ctx, this.cx, this.y + this.h, drawPlayerFallback.bind(this));

    const celebrating = this.celebrating;
    if (celebrating && this._heldUp && hasSprite(this._heldUp)) this._drawHeldUp(ctx);

    const weapon = this.gameState?.weapon;
    const playerView = { cx, cy, w: this.w, aimAngle: this.aimAngle };
    if (weapon && !celebrating) {
      renderWeaponOverlay(ctx, weapon, playerView);
      renderHeldWeapon(ctx, weapon, playerView);
    }
  }

  _drawWebStrands(ctx, step) {
    const r = this.w * 0.42;
    const bake = this._webBake ?? (this._webBake = new Ink.InkBake());
    bake.draw(ctx, this.cx, this.y + this.h, step, r * 1.2 + 4, (g) => {
      for (let ring = 0; ring < 2; ring++) {
        Ink.circle(_inkPts, 0, 0, r * (0.7 + 0.3 * ring), 14, 0.18, this.inkSeed + 31 * ring, step);
        for (let i = 1; i < _inkPts.length; i += 2) _inkPts[i] *= 0.4;
        Ink.strip(g, _inkPts, 1.4, WEB_INK, true);
      }
      for (let i = 0; i < 6; i++) {
        const a = i * Math.PI / 3 + 0.3, dx = Math.cos(a), dy = Math.sin(a) * 0.4;
        _inkPts.length = 4;
        _inkPts[0] = dx * r * 0.2; _inkPts[1] = dy * r * 0.2;
        _inkPts[2] = dx * r * 1.05; _inkPts[3] = dy * r * 1.05;
        Ink.strip(g, _inkPts, 1.1, WEB_INK, false);
      }
    });
  }

  _drawHeldUp(ctx) {
    const bp = this.puppet.bodyPose(this.cx, this.y + this.h);
    let x = this.cx, top = this.cy - this.h / 2;
    if (bp) {
      const hw = Math.abs(bp.w * bp.sx) / 2, hh = Math.abs(bp.h * bp.sy) / 2;
      const c = Math.abs(Math.cos(bp.rot)), sn = Math.abs(Math.sin(bp.rot));
      x = bp.x;
      top = bp.y - (sn * hw + c * hh);
    }
    drawSprite(ctx, this._heldUp, x, top - HELD_UP_PX / 2 - 4, HELD_UP_PX);
  }

  _drawSpeedLines(ctx, bx, by, step) {
    const vx = this.dash.vx, vy = this.dash.vy;
    const bake = this._speedBake ?? (this._speedBake = new Ink.InkBake());
    if (bake._vx !== vx || bake._vy !== vy) { bake.key = undefined; bake._vx = vx; bake._vy = vy; }
    bake.draw(ctx, bx, by, step, 150, (g) => {
      const l = Math.hypot(vx, vy) || 1;
      const dx = vx / l, dy = vy / l, sx = -dy, sy = dx;
      for (let i = 0; i < 3; i++) {
        const lateral = (i - 1) * 18;
        const len = (i === 1 ? 78 : 56) * (1 + 0.18 * stageHash(this.inkSeed, step, 300 + i));
        const back = 30 + 6 * Math.abs(i - 1);
        const ax = -dx * back + sx * lateral, ay = -dy * back + sy * lateral;
        Ink.scribble(_inkPts, ax, ay, ax - dx * len, ay - dy * len, 4, 2.5, this.inkSeed, step, i);
        Ink.strip(g, _inkPts, 2.5, Ink.PAPER);
      }
    });
  }

  _claimGhostCanvases() {
    const pool = this._ghostPool ?? (this._ghostPool = []);
    const stamp = (this._ghostStamp = (this._ghostStamp ?? 0) + 1);
    for (const t of this.dash.trail) if (t.canvas) t.canvas._stamp = stamp;
    for (const t of this.dash.trail) {
      if (t.canvas || !t.key) continue;
      let c = pool.find(p => p._stamp !== stamp);
      if (!c) { c = document.createElement("canvas"); pool.push(c); }
      c._stamp = stamp; c._step = null;
      t.canvas = c;
    }
  }

  _blitGhost(ctx, m, t, step) {
    const k = 1 - t.age / TRAIL_LIFE;
    if (!(k > 0)) return;
    const c = t.canvas;
    if (c._step !== step || c._owner !== t || Math.abs(c._scale / m.a - 1) >= 0.05) {
      const paper = getSilhouette(t.key, GHOST_PAPER_CSS), ink = getSilhouette(t.key, GHOST_INK_CSS);
      if (!paper || !ink) { this._drawGhost(ctx, t, step); return; }
      const tilt = t.rot - 5 * DEG * stageHash(t.seed, step, 1);
      const w = t.w * k, h = t.h * k;
      const grow = 1 + Ink.outlinePx() * 2 / Math.max(0.01, h);
      const half = Math.ceil(Math.hypot(w * grow * Math.abs(t.sx), h * grow * Math.abs(t.sy)) / 2 * m.a) + 2;
      if (c.width !== half * 2 || c.height !== half * 2) { c.width = half * 2; c.height = half * 2; }
      const g = c.getContext("2d");
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, c.width, c.height);
      g.translate(half, half);
      g.scale(m.a, m.a);
      if (tilt) g.rotate(tilt);
      g.scale(t.sx, t.sy);
      g.drawImage(ink, -w * grow / 2, -h * grow / 2, w * grow, h * grow);
      g.drawImage(paper, -w / 2, -h / 2, w, h);
      c._step = step; c._owner = t; c._scale = m.a; c._k = k; c._half = half;
    }

    const r = (k / c._k) * (m.a / c._scale);
    const cx = m.a * t.x + m.e, cy = m.d * t.y + m.f;
    const s = c._half * 2 * r;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(c, cx - s / 2, cy - s / 2, s, s);
    ctx.restore();
  }

  _drawGhost(ctx, t, step) {
    const k = 1 - t.age / TRAIL_LIFE;
    if (!(k > 0)) return;
    const tilt = t.rot - 5 * DEG * stageHash(t.seed, step, 1);
    const w = t.w * k, h = t.h * k;
    const paper = t.key ? getSilhouette(t.key, GHOST_PAPER_CSS) : null;
    const ink = t.key ? getSilhouette(t.key, GHOST_INK_CSS) : null;
    ctx.save();
    ctx.translate(t.x, t.y);
    if (tilt) ctx.rotate(tilt);
    ctx.scale(t.sx, t.sy);
    if (paper && ink) {
      const grow = 1 + Ink.outlinePx() * 2 / Math.max(0.01, h);
      ctx.drawImage(ink, -w * grow / 2, -h * grow / 2, w * grow, h * grow);
      ctx.drawImage(paper, -w / 2, -h / 2, w, h);
    } else {
      ctx.fillStyle = GHOST_PAPER_CSS;
      ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.strokeStyle = GHOST_INK_CSS;
      ctx.lineWidth = Ink.outlinePx();
      ctx.strokeRect(-w / 2, -h / 2, w, h);
    }
    ctx.restore();
  }
}

function drawPlayerFallback(ctx, w, h, flashing, darken) {
  const baseColor = flashing ? "#ffffff" : this.color;
  ctx.fillStyle = mixWithBlack(baseColor, 1 - darken);
  ctx.fillRect(-w / 2, -h / 2, w, h);
  ctx.strokeStyle = "#000";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(-w / 2, -h / 2, w, h);
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.arc(w * 0.15, -h * 0.15, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = this.color;
  ctx.fillRect(w * 0.45, -2, 6, 6);
  ctx.strokeStyle = "#000";
  ctx.lineWidth = 1;
  ctx.strokeRect(w * 0.45, -2, 6, 6);
}

function mixWithBlack(hex, t) {
  if (t <= 0) return hex;
  const r = parseInt(hex.substring(1, 3), 16);
  const g = parseInt(hex.substring(3, 5), 16);
  const b = parseInt(hex.substring(5, 7), 16);
  const k = 1 - t;
  const rr = Math.round(r * k);
  const gg = Math.round(g * k);
  const bb = Math.round(b * k);
  return `rgb(${rr}, ${gg}, ${bb})`;
}
