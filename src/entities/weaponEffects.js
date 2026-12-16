import * as StageFx from "../core/stageFx.js";
import { emit } from "../core/particles.js";
import * as Ink from "../core/ink.js";
import { stageHash } from "../core/stageLook.js";
import { starCorners } from "../core/comicBursts.js";

const _A = [], _B = [];
const SPIKE_WARN = "#c0303f";
const frac = (x) => x - Math.floor(x);

export const HEAVY_RED = Ink.color("#c8202a");

export function bandTouches(radius, thickness, distPx, bodyPx) {
  return distPx - bodyPx <= radius && distPx + bodyPx >= radius - thickness;
}

function deltaAngle(a, b) {
  let d = (b - a) % 360;
  if (d > 180) d -= 360;
  else if (d < -180) d += 360;
  return d;
}

export function scytheReaches(fx, fy, aim, tx, ty, bodyPx, rangePx, halfArcDeg) {
  const dx = tx - fx, dy = ty - fy;
  const dist = Math.hypot(dx, dy);
  if (dist - bodyPx > rangePx) return false;
  if (dist <= bodyPx) return true;
  const spread = Math.asin(bodyPx / dist) * 180 / Math.PI;
  const diff = deltaAngle(aim * 180 / Math.PI, Math.atan2(dy, dx) * 180 / Math.PI);
  return Math.abs(diff) < halfArcDeg + spread;
}

export class Shockwave {
  constructor({ x, y, maxRadius, damage, expandSpeed = 380, color = "#aaffaa", thickness = 16, ownerId = "player",
    radius = 0, heavy = false } = {}) {
    this.x = x; this.y = y;
    this.radius = radius;
    this.heavy = heavy;
    this.maxRadius = maxRadius;
    this.damage = damage;
    this.expandSpeed = expandSpeed;
    this.color = color;
    this.thickness = thickness;
    this.ownerId = ownerId;
    this._hit = new Set();
    this.seed = Ink.nextSeed();
    this.removed = false;
    this.cy = y;
  }
  update(dt, ctx) {
    this.radius += this.expandSpeed * dt;
    if (this.ownerId === "player" && this.damage > 0) {
      for (const e of (ctx.enemies ?? [])) {
        if (e.removed || e.untargetable || this._hit.has(e)) continue;
        const d = Math.hypot(e.cx - this.x, e.cy - this.y);
        if (bandTouches(this.radius, this.thickness, d, e.radius ?? 0)) {
          e.takeDamage(this.damage);
          this._hit.add(e);
        }
      }
    }
    if (this.radius >= this.maxRadius) this.removed = true;
  }

  render(ctx) {
    const step = Ink.inkNow();
    if (step !== this._step) { this._step = step; this._shown = this.radius; }
    const a = Math.min(1, Math.max(0, 1 - this._shown / this.maxRadius));
    const r = this._shown;
    if (!(r > 0)) return;
    Ink.circle(_A, this.x, this.y, r, 28, 0.035, this.seed, step);
    Ink.strip(ctx, _A, Math.max(2, this.thickness * (0.25 + a * 0.45)), this.heavy ? HEAVY_RED : Ink.tint(this.color), true);
    const strokes = this.heavy ? 14 : 7;
    ctx.beginPath();
    for (let i = 0; i < strokes; i++) {
      const ang = (i + 0.5 * stageHash(this.seed, step, 30 + i)) * Math.PI * 2 / strokes;
      const dx = Math.cos(ang), dy = Math.sin(ang);
      const r0 = r + 6, r1 = r0 + 10 + 8 * a;
      ctx.moveTo(this.x + dx * r0, this.y + dy * r0);
      ctx.lineTo(this.x + dx * r1, this.y + dy * r1);
    }
    ctx.strokeStyle = Ink.css(Ink.BLACK);
    ctx.lineWidth = Ink.outlinePx();
    ctx.lineCap = "butt";
    ctx.stroke();
  }
}

export class Sigil {
  constructor({ x, y, fuse, radius, damage, color = "#dd66ff", chainBonus = 0, ownerId = "player", heavy = false } = {}) {
    this.x = x; this.y = y;
    this.cy = y;
    this.heavy = heavy;
    this.fuse = fuse;
    this.radius = radius;
    this.damage = damage;
    this.color = color;
    this.chainBonus = chainBonus;
    this.ownerId = ownerId;
    this.timer = 0;
    this.detonated = false;
    this._afterglow = 0;
    this.seed = Ink.nextSeed();
    this.removed = false;
  }
  update(dt, ctx) {
    if (!this.detonated) {
      this.timer += dt;
      if (this.timer >= this.fuse) this._detonate(ctx);
    } else {
      this._afterglow -= dt;
      if (this._afterglow <= 0) this.removed = true;
    }
  }
  _detonate(ctx) {
    this.detonated = true;
    this._afterglow = 0.4;
    if (this.ownerId === "player") {
      for (const e of (ctx.enemies ?? [])) {
        if (e.removed || e.untargetable) continue;
        const d = Math.hypot(e.cx - this.x, e.cy - this.y);
        if (d <= this.radius) e.takeDamage(this.damage);
      }
    }
    emit({ x: this.x, y: this.y, count: 22, color: this.color, speed: 220, life: 0.55 });
    if (this.heavy) StageFx.explosion(this.x, this.y);
  }

  render(ctx) {
    const step = Ink.inkNow();
    if (this.detonated) {
      const t = Math.max(0, this._afterglow / 0.4);
      const rr = this.radius * (t > 0.75 ? 1.1 : 0.55 + 0.45 * t);
      _B.length = 64;
      const n = starCorners(_B, rr, 9, this.seed, step);
      _B.length = n * 2;
      Ink.offset(_B, this.x, this.y);
      Ink.cutout(ctx, _B, this.heavy ? HEAVY_RED : Ink.tint(this.color));
      return;
    }
    const fuse = Math.min(1, this.timer / this.fuse);

    const chalk = Ink.lerpColor(this.heavy ? HEAVY_RED : Ink.tint(this.color), Ink.PAPER, this.heavy ? 0.1 : 0.25);
    const w = this.heavy ? 2.8 : 1.8;

    const circle = Math.min(1, Math.max(0, fuse / 0.4));
    Ink.circle(_B, this.x, this.y, this.radius * 0.95, 30, 0.03, this.seed, step, -Math.PI / 2);
    const count = _B.length >> 1;
    const shown = Math.min(count, Math.ceil(count * circle)) + 1;
    _A.length = 0;
    for (let i = 0; i < shown; i++) { const k = (i % count) * 2; _A.push(_B[k], _B[k + 1]); }
    if (_A.length >= 4) Ink.strip(ctx, _A, w, chalk);

    const r = this.radius * 0.6;
    const strokes = Math.min(1, Math.max(0, (fuse - 0.4) / 0.6)) * 5;
    for (let i = 0; i < 5 && i < strokes; i++) {
      const a0 = -Math.PI / 2 + i * (Math.PI * 4 / 5), a1 = -Math.PI / 2 + (i + 1) * (Math.PI * 4 / 5);
      const ax = this.x + Math.cos(a0) * r, ay = this.y + Math.sin(a0) * r;
      const bx = this.x + Math.cos(a1) * r, by = this.y + Math.sin(a1) * r;
      const part = Math.min(1, strokes - i);
      Ink.scribble(_A, ax, ay, ax + (bx - ax) * part, ay + (by - ay) * part, 4, 1.5, this.seed, step, i);
      Ink.strip(ctx, _A, w, chalk);
    }

    if (this.chainBonus > 0) {
      ctx.fillStyle = "#ffd166";
      ctx.font = "bold 11px 'COR Marker', monospace";
      ctx.textAlign = "center";
      ctx.fillText(`x${this.chainBonus + 1}`, this.x, this.y + 4);
    }
  }
}

export class ScytheSwing {
  constructor({ player, side, damage, range = 90, color = "#cccccc", halfArcDeg = 60, heavy = false } = {}) {
    this.halfArcDeg = halfArcDeg;
    this.heavy = heavy;
    this._banged = false;
    this.player = player;
    this.side = side;
    this.damage = damage;
    this.range = range;
    this.color = color;
    this.timer = 0;
    this.duration = 0.18;
    this._hit = new Set();
    this.seed = Ink.nextSeed();
    this.removed = false;
  }
  get cy() { return this.player.cy; }
  update(dt, ctx) {
    this.timer += dt;
    if (this.timer >= this.duration) { this.removed = true; return; }

    const p = this.player;
    for (const e of (ctx.enemies ?? [])) {
      if (e.removed || e.untargetable || this._hit.has(e)) continue;
      if (!scytheReaches(p.cx, p.cy, p.aimAngle, e.cx, e.cy, e.radius ?? 0, this.range, this.halfArcDeg)) continue;
      e.takeDamage(this.damage);
      this._hit.add(e);

      if (this.damage <= 0) continue;
      if (this.heavy && !this._banged) { StageFx.explosion(e.cx, e.cy); this._banged = true; }
      else StageFx.onBeatHit(e.cx, e.cy);
    }
  }

  render(ctx) {

    const sweep = this.heavy ? Math.max(Math.PI / 1.6, 2 * this.halfArcDeg * Math.PI / 180) : Math.PI / 1.6;
    const t = this.timer / this.duration, half = sweep / 2;

    const lead = this.player.aimAngle + this.side * (-half + sweep * t);
    const wedge = sweep * 0.32;
    let a0, a1;
    if (this.side > 0) { a0 = lead - wedge; a1 = lead; } else { a0 = lead; a1 = lead + wedge; }
    const alpha = Math.max(0, 1 - t * 0.85);
    const cx = this.player.cx, cy = this.player.cy;
    const outer = this.range, inner = this.range - (this.heavy ? 30 : 14);
    const step = Ink.inkNow();

    const trail = sweep * (this.heavy ? 0.45 : 0.3), lines = this.heavy ? 5 : 3;
    ctx.beginPath();
    for (let i = 0; i < lines; i++) {
      const rr = inner + (outer - inner) * ((i + 0.5) / lines) + 2 * stageHash(this.seed, step, 20 + i);
      const len = trail * (0.6 + 0.2 * i);
      const t0 = this.side > 0 ? a0 - len : a1 + len, t1 = this.side > 0 ? a0 : a1;
      for (let k = 0; k <= 6; k++) {
        const ang = t0 + (t1 - t0) * (k / 6);
        const x = cx + Math.cos(ang) * rr, y = cy + Math.sin(ang) * rr;
        if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
    }
    ctx.strokeStyle = Ink.css(Ink.BLACK, alpha * 0.8);
    ctx.lineWidth = 1.6;
    ctx.lineJoin = "miter";
    ctx.lineCap = "butt";
    ctx.stroke();

    const N = 8;
    _B.length = 0;
    for (let k = 0; k <= N; k++) {
      const ang = a0 + (a1 - a0) * (k / N);
      _B.push(cx + Math.cos(ang) * outer, cy + Math.sin(ang) * outer);
    }
    for (let k = N; k >= 0; k--) {
      const f = k / N, toTip = this.side > 0 ? f : 1 - f;
      const ang = a0 + (a1 - a0) * f, rr = inner + (outer - inner) * toTip * 0.8;
      _B.push(cx + Math.cos(ang) * rr, cy + Math.sin(ang) * rr);
    }
    Ink.fill(ctx, _B, this.heavy ? HEAVY_RED : Ink.lerpColor(Ink.CARD, Ink.tint(this.color), 0.45), alpha);
    Ink.wobble(_A, _B, 1.2, this.seed, step);
    Ink.polyline(ctx, _A, Ink.outlinePx() * (this.heavy ? 1.5 : 1), Ink.BLACK, true, alpha);
  }
}

export class Beam {
  constructor({ player, mouseTarget, damagePulse, color = "#ff66dd", maxLength = 480, ownerId = "player",
    heaviness = () => 0 } = {}) {
    this.player = player;

    this.heaviness = heaviness;
    this.mouseTarget = mouseTarget;
    this.damagePulse = damagePulse;
    this.color = color;
    this.maxLength = maxLength;
    this.seed = Ink.nextSeed();
    this.removed = false;
    this.alive = true;
    this.ownerId = ownerId;
  }
  get cy() { return this.player.cy; }
  end() { this.alive = false; this.removed = true; }
  update(dt, ctx) {
    if (!this.alive) { this.removed = true; return; }

    const pulse = this.damagePulse();
    if (pulse > 0) {
      const damage = pulse * 60 * dt;
      const px = this.player.cx, py = this.player.cy;
      const tx = this.mouseTarget.x, ty = this.mouseTarget.y;
      const dx = tx - px, dy = ty - py;
      const total = Math.min(this.maxLength, Math.hypot(dx, dy));

      const lineHitRadius = 14;
      for (const e of (ctx.enemies ?? [])) {
        if (e.removed || e.untargetable) continue;
        const ex = e.cx - px, ey = e.cy - py;
        const len = Math.max(1, Math.hypot(dx, dy));
        const t = (ex * dx + ey * dy) / (len * len);
        if (t < 0 || t > 1) continue;
        if (t * len > total) continue;
        const closestX = px + dx * t, closestY = py + dy * t;
        const dist = Math.hypot(e.cx - closestX, e.cy - closestY);
        if (dist <= e.radius + lineHitRadius) {
          e.takeDamage(damage);
        }
      }
    }
  }

  render(ctx) {
    if (!this.alive) return;
    const px = this.player.cx, py = this.player.cy;
    const dx = this.mouseTarget.x - px, dy = this.mouseTarget.y - py;
    const dl = Math.hypot(dx, dy);
    const len = Math.min(this.maxLength, dl);
    const tx = px + (dl > 0 ? dx / dl : 1) * len, ty = py + (dl > 0 ? dy / dl : 0) * len;
    const intensity = Math.max(0.25, Math.min(1, this.damagePulse() / 4));
    const step = Ink.inkNow();
    const segs = Math.min(24, Math.max(2, Math.ceil(len / 26)));
    const heavy = this.heaviness();
    Ink.scribble(_A, px, py, tx, ty, segs, 3 + 4 * intensity + 4 * heavy, this.seed, step);
    Ink.strip(ctx, _A, 3 + 4 * intensity + 4 * heavy, Ink.lerpColor(Ink.tint(this.color), HEAVY_RED, heavy));
    _B.length = 32;
    const n = starCorners(_B, 7 + 5 * intensity + 6 * heavy, 6, this.seed, step);
    _B.length = n * 2;
    Ink.offset(_B, tx, ty);
    Ink.cutout(ctx, _B, Ink.lerpColor(Ink.PAPER, HEAVY_RED, heavy * 0.6), { shadow: false });
  }
}

export class Spirit {
  constructor({ x, y, damage = 8, color = "#aaccff", ownerId = "player", delay = 0.4, heavy = false } = {}) {
    this.x = x; this.y = y;
    this.heavy = heavy;
    this.damage = damage;
    this.color = color;
    this.ownerId = ownerId;
    this.delay = delay;
    this.life = 0;
    this.maxLife = 4.5;
    this.activated = false;
    this.speed = 260;
    this.radius = 7;
    this.seed = Ink.nextSeed();
    this.removed = false;
  }
  get cx() { return this.x; }
  get cy() { return this.y; }
  update(dt, ctx) {
    this.life += dt;
    if (this.life >= this.maxLife) { this.removed = true; return; }
    if (!this.activated) {
      if (this.life >= this.delay) this.activated = true;
      return;
    }

    let target = null, best = Infinity;
    for (const e of (ctx.enemies ?? [])) {
      if (e.removed || e.untargetable) continue;
      const d = Math.hypot(e.cx - this.x, e.cy - this.y);
      if (d < best) { best = d; target = e; }
    }
    if (!target) return;
    const dx = target.cx - this.x, dy = target.cy - this.y;
    const d = Math.max(1, Math.hypot(dx, dy));
    this.x += (dx / d) * this.speed * dt;
    this.y += (dy / d) * this.speed * dt;
    if (d <= target.radius + this.radius) {
      target.takeDamage(this.damage);
      this.removed = true;
      emit({ x: this.x, y: this.y, count: 8, color: this.color, speed: 120, life: 0.35 });
    }
  }

  render(ctx) {
    const step = Ink.inkNow();
    const w = Math.sin(this.life * 12) * 2;
    const cx = this.x + w, cy = this.y - w;
    const r = this.radius * (this.heavy ? 1.8 : 1.35);
    _B.length = 0;
    for (let i = 0; i <= 8; i++) {
      const a = i / 8 * Math.PI;
      _B.push(cx + Math.cos(a) * r, cy - Math.sin(a) * r);
    }
    for (let i = 0; i <= 4; i++) {
      const x = -1 + 2 * (i / 4);
      const y = r * (i % 2 === 0 ? 1.25 : 0.8) + r * 0.15 * stageHash(this.seed, step, 10 + i);
      _B.push(cx + x * r, cy + y);
    }
    Ink.wobble(_A, _B, 0.8, this.seed, step);
    Ink.cutout(ctx, _A, Ink.lerpColor(Ink.PAPER, this.heavy ? HEAVY_RED : Ink.tint(this.color), this.heavy ? 0.75 : 0.55),
      { alpha: this.activated ? 1 : 0.8 });
    ctx.fillStyle = Ink.css(Ink.BLACK);
    ctx.beginPath();
    ctx.arc(cx - r * 0.35, cy - r * 0.15, 1.6, 0, Math.PI * 2);
    ctx.moveTo(cx + r * 0.35 + 1.6, cy - r * 0.15);
    ctx.arc(cx + r * 0.35, cy - r * 0.15, 1.6, 0, Math.PI * 2);
    ctx.fill();
    if (!this.activated) {
      const t = this.life / Math.max(0.001, this.delay);
      Ink.dashedRing(ctx, cx, cy, r + 5 + (1 - t) * 8, Ink.outlinePx(), 6, Ink.marker(this.color), this.seed, step);
    }
  }
}

export const ECHO_MAX_LIVE = 6;

export class EchoBolt {
  constructor({ x, y, vx, vy, damage = 10, color = "#7df0ff", ownerId = "player", isClone = false, heavy = false } = {}) {
    this.x = x; this.y = y;
    this.vx = vx; this.vy = vy;
    this.damage = damage;
    this.color = color;
    this.ownerId = ownerId;
    this.isClone = isClone;

    this.heavy = heavy;
    this.radius = isClone ? 5 : heavy ? 11 : 8;
    this.life = 0;
    this.maxLife = 3.2;
    this.lastBeatIndex = null;
    this.seed = Ink.nextSeed();
    this.removed = false;
  }
  get cx() { return this.x; }
  get cy() { return this.y; }
  update(dt, ctx) {
    this.life += dt;
    if (this.life >= this.maxLife) { this.removed = true; return; }

    let target = null, best = 240 * 240;
    for (const e of (ctx.enemies ?? [])) {
      if (e.removed || e.untargetable) continue;
      const dd = (e.cx - this.x) ** 2 + (e.cy - this.y) ** 2;
      if (dd < best) { best = dd; target = e; }
    }
    if (target) {
      const dx = target.cx - this.x, dy = target.cy - this.y;
      const d = Math.max(1, Math.hypot(dx, dy));

      const homeStrength = 1 - Math.pow(0.92, dt * 60);
      this.vx = this.vx * (1 - homeStrength) + (dx / d) * 280 * homeStrength;
      this.vy = this.vy * (1 - homeStrength) + (dy / d) * 280 * homeStrength;
    }
    this.x += this.vx * dt;
    this.y += this.vy * dt;

    for (const e of (ctx.enemies ?? [])) {
      if (e.removed || e.untargetable) continue;
      const r = e.radius + this.radius;
      const dx = e.cx - this.x, dy = e.cy - this.y;
      if (dx * dx + dy * dy <= r * r) {
        e.takeDamage(this.damage);
        this.removed = true;
        emit({ x: this.x, y: this.y, count: 8, color: this.color, speed: 120, life: 0.35 });
        return;
      }
    }

    if (!this.isClone && ctx.beatJustHappened && (ctx.echoCount ?? 0) < ECHO_MAX_LIVE) {
      const a = Math.atan2(this.vy, this.vx) + (Math.random() - 0.5) * 0.4;
      const speed = Math.hypot(this.vx, this.vy);
      ctx.effects.push(new EchoBolt({
        x: this.x, y: this.y,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        damage: Math.round(this.damage * 0.55),
        color: this.color,
        isClone: true,
        heavy: this.heavy,
      }));
      ctx.echoCount = (ctx.echoCount ?? 0) + 1;
    }
  }

  render(ctx) {
    const step = Ink.inkNow();
    const sp = Math.hypot(this.vx, this.vy);
    const heading = sp > 1e-4 ? Math.atan2(this.vy, this.vx) : 0;
    const flutter = 0.35 * stageHash(this.seed, step, 1);
    const tint = this.heavy ? HEAVY_RED : Ink.tint(this.color);
    for (let i = 1; i <= 2; i++) {
      const ax = this.x - this.vx * 0.035 * i, ay = this.y - this.vy * 0.035 * i;
      Ink.circle(_A, ax, ay, this.radius * (0.55 - 0.15 * i), 4, 0.35, this.seed + i * 7919, step, heading + i);
      Ink.cutout(ctx, _A, tint, { shadow: false, outlineScale: 0.8 });
    }
    if (this.isClone) {
      Ink.circle(_A, this.x, this.y, this.radius * 1.2, 5, 0.3, this.seed, step, heading + flutter);
      Ink.cutout(ctx, _A, Ink.lerpColor(Ink.PAPER, tint, 0.5));
      return;
    }

    const hw = this.radius * 1.25, hh = this.radius * 1.6;
    const rot = heading - Math.PI / 2 + flutter;
    const ax = Math.cos(rot), ay = Math.sin(rot);
    const bx = -ay, by = ax;
    const X = this.x, Y = this.y;
    _B.length = 0;
    _B.push(X - ax * hw - bx * hh, Y - ay * hw - by * hh);
    _B.push(X + ax * hw - bx * hh, Y + ay * hw - by * hh);
    _B.push(X + ax * hw + bx * hh * 0.55, Y + ay * hw + by * hh * 0.55);
    _B.push(X + ax * hw * 0.45 + bx * hh, Y + ay * hw * 0.45 + by * hh);
    _B.push(X - ax * hw + bx * hh, Y - ay * hw + by * hh);
    Ink.wobble(_A, _B, 0.8, this.seed, step);
    Ink.cutout(ctx, _A, Ink.lerpColor(Ink.PAPER, tint, 0.3));

    for (let i = 0; i < 3; i++) {
      const y = hh * (0.45 - i * 0.4), x1 = hw * (0.25 + 0.3 * (i % 2));
      Ink.scribble(_B, X - ax * hw * 0.6 + bx * y, Y - ay * hw * 0.6 + by * y, X + ax * x1 + bx * y, Y + ay * x1 + by * y,
        3, 0.6, this.seed, step, 5 + i);
      Ink.polyline(ctx, _B, 1, Ink.BLACK);
    }
    _B.length = 32;
    const n = starCorners(_B, hw * 0.55, 5, this.seed, 0);
    _B.length = n * 2;
    Ink.offset(_B, X - bx * hh * 0.5, Y - by * hh * 0.5);
    Ink.polyline(ctx, _B, this.heavy ? 2 : 1.3, this.heavy ? HEAVY_RED : Ink.marker(this.color), true);
  }
}

export class GroundSpike {
  constructor({ x, y, telegraphTime = 0.5, strikeRadius = 38, damage = 8, color = "#aa3344" } = {}) {
    this.x = x; this.y = y;
    this.cy = y;
    this.telegraphTime = telegraphTime;
    this.timer = 0;
    this.struck = false;
    this.afterglow = 0;
    this.strikeRadius = strikeRadius;
    this.damage = damage;
    this.color = color;
    this.seed = Ink.nextSeed();
    this.removed = false;
  }
  update(dt, ctx) {
    if (this.struck) {
      this.afterglow -= dt;
      if (this.afterglow <= 0) this.removed = true;
      return;
    }
    this.timer += dt;
    if (this.timer < this.telegraphTime) return;
    this.struck = true;
    this.afterglow = 0.4;
    if (ctx.player) {
      const dx = ctx.player.cx - this.x, dy = ctx.player.cy - this.y;
      if (dx * dx + dy * dy <= this.strikeRadius * this.strikeRadius) {
        ctx.player.takeDamage(this.damage);
      }
    }
    emit({ x: this.x, y: this.y, count: 18, color: this.color, speed: 220, life: 0.45 });
  }

  render(ctx) {
    const r = this.strikeRadius;
    const step = Ink.inkNow();
    const f = this.struck ? 1 : this.timer / this.telegraphTime;
    const crack = Ink.lerpColor(Ink.tint(this.color), Ink.PAPER, 0.2);
    for (let i = 0; i < 5; i++) {
      const ang = (i + 0.4 * stageHash(this.seed, 0, 50 + i)) * Math.PI * 2 / 5;
      const len = r * (0.35 + 0.65 * f) * (0.75 + 0.25 * stageHash(this.seed, 0, 60 + i));
      Ink.scribble(_A, this.x, this.y, this.x + Math.cos(ang) * len, this.y + Math.sin(ang) * len, 4, 3, this.seed, 0, 20 + i);
      Ink.strip(ctx, _A, 1.4, crack);
    }
    if (!this.struck) {
      Ink.dashedRing(ctx, this.x, this.y, r, 2 + 1.5 * f, 10, SPIKE_WARN, this.seed, step);
      return;
    }
    const t = this.afterglow / 0.4;
    const pop = t > 0.85 ? 1.2 : t > 0.2 ? 1 : t / 0.2;
    const h = r * 1.05 * pop, half = r * 0.4;
    const X = this.x, Y = this.y;
    _B.length = 0;
    _B.push(X - half, Y, X - half * 0.45, Y - h * 0.45, X - half * 0.1, Y - h, X + half * 0.5, Y - h * 0.5, X + half, Y);
    Ink.wobble(_A, _B, 1.5, this.seed, step);
    Ink.cutout(ctx, _A, Ink.lerpColor(Ink.CARD, Ink.tint(this.color), 0.4));
    Ink.line(ctx, X - half * 0.1, Y - h, X, Y, 1.2, Ink.BLACK);
  }
}

export class BrinePuddle {
  constructor({
    x, y,
    radius = 50,
    damage = 3,
    life = 5.5,
    tickInterval = 0.5,
    color = "#5a8acc",
  } = {}) {
    this.x = x; this.y = y;
    this.cy = y;
    this.radius = radius;
    this.damage = damage;
    this.life = life;
    this.maxLife = life;
    this.tickInterval = tickInterval;
    this.color = color;
    this._tickCooldown = 0.18;
    this._age = 0;
    this.seed = Ink.nextSeed();
    this.removed = false;
  }

  update(dt, ctx) {
    this._age += dt;
    this.life -= dt;
    if (this.life <= 0) { this.removed = true; return; }
    this._tickCooldown -= dt;
    if (this._tickCooldown > 0) return;
    const player = ctx.player;
    if (!player) return;
    const dx = player.cx - this.x;
    const dy = player.cy - this.y;
    if (dx * dx + dy * dy <= this.radius * this.radius) {
      player.takeDamage(this.damage, this);
      this._tickCooldown = this.tickInterval;
      emit({
        x: player.cx, y: player.cy,
        count: 5, color: this.color, speed: 90, life: 0.35,
      });
    }
  }

  render(ctx) {
    const fade = Math.max(0, this.life / this.maxLife);
    const baseR = this.radius * (0.7 + fade * 0.3);
    const step = Ink.inkNow();
    const alpha = Math.min(1, Math.max(0, fade * 3));
    Ink.circle(_B, this.x, this.y, baseR, 14, 0.12, this.seed, 0);
    Ink.wobble(_A, _B, 1.2, this.seed, step);
    const brine = Ink.lerpColor(this.color, "#7fb2ea", 0.4);
    Ink.cutout(ctx, _A, brine, { shadow: false, alpha });
    Ink.circle(_B, this.x + baseR * 0.12, this.y + baseR * 0.08, baseR * 0.55, 10, 0.18, this.seed + 1, 0);
    Ink.fill(ctx, _B, Ink.shade(brine, 0.68), alpha);
    const p1 = frac(this._age * 0.6), p2 = frac(this._age * 0.6 + 0.5);
    Ink.arc(ctx, this.x, this.y, baseR * (0.25 + 0.55 * p1), -(2.6 + p1), -(0.4 + p1), 2 * (1 - p1) + 0.6, Ink.PAPER, alpha * 0.9);
    Ink.arc(ctx, this.x, this.y, baseR * (0.2 + 0.5 * p2), -(5.4 - p2), -(3.3 - p2), 1.6 * (1 - p2) + 0.5, Ink.PAPER, alpha * 0.9);
  }
}
