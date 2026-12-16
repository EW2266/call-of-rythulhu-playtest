import { emit } from "../core/particles.js";
import { getSprite } from "../core/sprite.js";
import * as Ink from "../core/ink.js";
import { stageHash } from "../core/stageLook.js";
import { STAGE_LOOK } from "../data/stageLook.js";

const HEAVY_RED = Ink.color("#c8202a");

export class Projectile {
  constructor({
    x, y, vx, vy,
    damage = 1,
    range = 400,
    color = "#fff",
    radius = 4,
    aoe = 0,
    penetrate = 0,
    ownerId = "player",
    onBeat = false,
    heavy = false,
    flame = false,
    spriteKey = null,
  } = {}) {
    this.x = x; this.y = y;
    this.vx = vx; this.vy = vy;
    this.damage = damage;
    this.range = range;
    this.color = color;
    this.radius = radius;
    this.aoe = aoe;
    this.penetrate = penetrate;
    this._hitsRemaining = penetrate;
    this._hitTargets = new Set();
    this.ownerId = ownerId;
    this.onBeat = onBeat;

    this.heavy = heavy;
    this.flame = flame;

    this.spriteKey = spriteKey ?? (ownerId === "player" ? "bullet" : null);
    this.travelled = 0;
    this.removed = false;

    this.fxSeed = Ink.nextSeed();
  }

  update(dt) {
    const dx = this.vx * dt, dy = this.vy * dt;
    this.x += dx; this.y += dy;
    this.travelled += Math.hypot(dx, dy);
    if (this.travelled >= this.range) this.removed = true;
  }

  canHit(entity) {
    if (this._hitTargets.has(entity)) return false;
    const r = this.radius + (entity.radius ?? Math.max(entity.w, entity.h) / 2);
    const dx = entity.cx - this.x, dy = entity.cy - this.y;
    return dx * dx + dy * dy <= r * r;
  }

  hits(entity) { return this.canHit(entity); }

  onHit(entity) {
    if (entity) this._hitTargets.add(entity);
    if (this._hitsRemaining > 0) {
      this._hitsRemaining -= 1;

      emit({ x: this.x, y: this.y, count: 4, color: this.color, speed: 80, life: 0.2 });
      return;
    }
    this.removed = true;
    emit({
      x: this.x, y: this.y,
      count: this.aoe > 0 ? 24 : 8,
      color: this.color,
      speed: this.aoe > 0 ? 240 : 120,
      life: 0.4,
    });
  }

  hitsRect(rect) {
    return this.x >= rect.x && this.x <= rect.x + rect.w &&
           this.y >= rect.y && this.y <= rect.y + rect.h;
  }

  onWallHit() {
    this.removed = true;
    emit({
      x: this.x, y: this.y,
      count: this.aoe > 0 ? 18 : 5,
      color: this.color,
      speed: 100,
      life: 0.3,
    });
  }

  render(ctx) { renderProjectiles(ctx, [this]); }
}

const SCRAP = "#f2b456";
const _a = [], _g = [];

function ring(ctx, c, hw) {
  Ink.tracePath(ctx, Ink.radial(_g, c.pts, c.x, c.y, hw), true);
  const p = Ink.radial(_g, c.pts, c.x, c.y, -hw), n = p.length >> 1;
  ctx.moveTo(p[(n - 1) * 2], p[(n - 1) * 2 + 1]);
  for (let i = n - 2; i >= 0; i--) ctx.lineTo(p[i * 2], p[i * 2 + 1]);
  ctx.closePath();
}
const _collars = [], _heavyCollars = [], _scraps = [], _balls = new Map(), _creases = [], _flames = [];
const _poolA = [];

export function bulletFlipY(vx) { return vx < 0 ? -1 : 1; }

export function renderProjectiles(ctx, list) {
  if (!list.length) return;
  const step = Ink.inkNow();
  _collars.length = 0; _heavyCollars.length = 0; _scraps.length = 0; _creases.length = 0; _flames.length = 0;
  for (const v of _balls.values()) v.length = 0;
  let ia = 0;
  const take = () => (_poolA[ia] ?? (_poolA[ia] = []), _poolA[ia++]);
  const sprites = [];
  for (const p of list) {
    if (p.flame) { _flames.push(p); continue; }
    if (p.onBeat) {
      _collars.push({ x: p.x, y: p.y, pts: Ink.circle(take(), p.x, p.y, p.radius + 6, 10, 0.08, p.fxSeed, step) });
    }
    if (p.heavy) {
      _heavyCollars.push({ x: p.x, y: p.y, pts: Ink.circle(take(), p.x, p.y, p.radius + 11, 12, 0.18, p.fxSeed + 3, step) });
    }
    if (p.penetrate > 0) {
      const ax = p.x - p.vx * 0.03, ay = p.y - p.vy * 0.03;
      _scraps.push({ x: ax, y: ay, pts: Ink.circle(take(), ax, ay, p.radius * 0.8, 4, 0.35, p.fxSeed + 1, step, step * 0.7) });
    }
    const img = p.spriteKey ? getSprite(p.spriteKey) : null;
    if (img) { sprites.push(p, img); continue; }

    const rad = p.radius * 1.15;
    Ink.circle(_a, p.x, p.y, rad, 7, 0.18, p.fxSeed, step, step * 0.9);
    const ball = Ink.wobble(take(), _a, rad * 0.08, p.fxSeed, step);
    const paper = Ink.css(Ink.tint(p.color));
    let bl = _balls.get(paper);
    if (!bl) { bl = []; _balls.set(paper, bl); }
    bl.push({ x: p.x, y: p.y, pts: ball });
    const a = stageHash(p.fxSeed, step, 3) * Math.PI;
    const dx = Math.cos(a) * rad * 0.55, dy = Math.sin(a) * rad * 0.55;
    _creases.push(p.x - dx, p.y - dy, p.x + dx * 0.6, p.y + dy * 0.6);
  }
  const o = Ink.outlinePx();
  const black = Ink.css(Ink.BLACK);

  ctx.save();

  if (_collars.length) {
    const W = 1.6 + o * 1.6, w = Math.max(o * 0.4, 1.6);
    ctx.fillStyle = black;
    for (const c of _collars) { ctx.beginPath(); ring(ctx, c, W / 2); ctx.fill(); }
    ctx.fillStyle = Ink.css(Ink.PAPER);
    for (const c of _collars) { ctx.beginPath(); ring(ctx, c, w / 2); ctx.fill(); }
  }
  if (_heavyCollars.length) {
    const W = 2.2 + o * 1.6, w = Math.max(o * 0.4, 2.2);
    ctx.fillStyle = black;
    for (const c of _heavyCollars) { ctx.beginPath(); ring(ctx, c, W / 2); ctx.fill(); }
    ctx.fillStyle = Ink.css(HEAVY_RED);
    for (const c of _heavyCollars) { ctx.beginPath(); ring(ctx, c, w / 2); ctx.fill(); }
  }

  if (_scraps.length) {
    const h = o * 0.7 / 2;
    ctx.fillStyle = black;
    for (const c of _scraps) { ctx.beginPath(); Ink.tracePath(ctx, Ink.radial(_g, c.pts, c.x, c.y, h), true); ctx.fill(); }
    ctx.fillStyle = Ink.css(Ink.color(SCRAP));
    for (const c of _scraps) { ctx.beginPath(); Ink.tracePath(ctx, Ink.radial(_g, c.pts, c.x, c.y, -h), true); ctx.fill(); }
  }

  let any = false;
  for (const v of _balls.values()) if (v.length) { any = true; break; }
  if (any) {
    const d = STAGE_LOOK, h = o * 0.8 / 2;
    if (d.castShadows) {

      ctx.beginPath();
      for (const v of _balls.values()) for (const c of v) Ink.tracePath(ctx, c.pts, true, d.castOffsetPx.x, d.castOffsetPx.y);
      ctx.fillStyle = `rgba(0, 0, 0, ${d.castAlpha})`; ctx.fill();
    }
    ctx.fillStyle = black;
    for (const v of _balls.values()) for (const c of v) { ctx.beginPath(); Ink.tracePath(ctx, Ink.radial(_g, c.pts, c.x, c.y, h), true); ctx.fill(); }
    for (const [paper, v] of _balls) {
      if (!v.length) continue;
      ctx.fillStyle = paper;
      for (const c of v) { ctx.beginPath(); Ink.tracePath(ctx, Ink.radial(_g, c.pts, c.x, c.y, -h), true); ctx.fill(); }
    }
    ctx.beginPath();
    for (let i = 0; i < _creases.length; i += 4) { ctx.moveTo(_creases[i], _creases[i + 1]); ctx.lineTo(_creases[i + 2], _creases[i + 3]); }
    ctx.strokeStyle = black; ctx.lineWidth = 1; ctx.lineCap = "butt"; ctx.stroke();
  }
  ctx.restore();

  for (const p of _flames) {
    const head = p.radius * 1.6, tail = head * (p.heavy ? 2.8 : 2.3);
    (p._flameBake ?? (p._flameBake = new Ink.InkBake()))
      .draw(ctx, p.x, p.y, step, head + tail * 1.15 + 8, (g) => paintFlame(g, p, step));
  }

  for (let i = 0; i < sprites.length; i += 2) {
    const p = sprites[i], img = sprites[i + 1];
    const size = p.radius * 4.5;
    const aspect = img.width / img.height;
    const w = aspect >= 1 ? size : size * aspect, h = aspect >= 1 ? size / aspect : size;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(Math.atan2(p.vy, p.vx));
    if (p.vx < 0) ctx.scale(1, -1);
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    ctx.restore();
  }
}

const FLAME_RED = Ink.color("#e2401f"), FLAME_ORANGE = Ink.color("#ff8a2a"), FLAME_YELLOW = Ink.color("#ffd84a"),
  FLAME_CRIMSON = Ink.color("#a3121e"), FLAME_WHITE = Ink.color("#fff6d8");
const _f = [];

export function flameShape(into, cx, cy, dx, dy, head, tail, tongues, seed, step) {
  const sx = -dy, sy = dx;
  into.length = 0;
  for (let k = 0; k <= 8; k++) {
    const a = -Math.PI / 2 + Math.PI * k / 8;
    const r = head * (1 + 0.05 * stageHash(seed, step, 200 + k));
    into.push(cx + (dx * Math.cos(a) + sx * Math.sin(a)) * r, cy + (dy * Math.cos(a) + sy * Math.sin(a)) * r);
  }
  tongues = Math.max(1, tongues);
  const n = 2 * tongues;
  for (let j = 1; j < n; j++) {
    const y = 1 - 2 * (j / n);
    if (j % 2 === 1) {
      const len = tail * (1 - 0.4 * Math.abs(y)) * (0.75 + 0.25 * stageHash(seed, step, 220 + j));
      const sway = head * 0.25 * stageHash(seed, step, 240 + j);
      const o = y * head * 0.9 + sway;
      into.push(cx - dx * len + sx * o, cy - dy * len + sy * o);
    } else {
      const o = y * head * 0.75;
      into.push(cx - dx * head * 0.45 + sx * o, cy - dy * head * 0.45 + sy * o);
    }
  }
  return into;
}

function paintFlame(g, p, step) {
  const sp = Math.hypot(p.vx, p.vy);
  const dx = sp > 1e-4 ? p.vx / sp : 1, dy = sp > 1e-4 ? p.vy / sp : 0, sx = -dy, sy = dx;
  const head = p.radius * 1.6, tail = head * (p.heavy ? 2.8 : 2.3);
  const tongues = p.heavy ? 5 : p.onBeat ? 4 : 3;
  const seed = p.fxSeed;
  if (p.heavy) {

    for (let k = 0; k < 4; k++) {
      const back = head + tail * (0.5 + 0.6 * (0.5 + 0.5 * stageHash(seed, step, 300 + k)));
      const off = head * 1.1 * stageHash(seed, step, 310 + k);
      const ax = -dx * back + sx * off, ay = -dy * back + sy * off;
      Ink.circle(_f, ax, ay, 2.5 + 1.5 * (0.5 + 0.5 * stageHash(seed, step, 320 + k)), 4, 0.3, seed + k, step, step * 0.9 + k);
      Ink.cutout(g, _f, k % 2 === 0 ? FLAME_YELLOW : FLAME_ORANGE, { shadow: false, outlineScale: 0.5 });
    }
  }
  flameShape(_f, 0, 0, dx, dy, head, tail, tongues, seed, step);
  Ink.cutout(g, _f, p.heavy ? FLAME_CRIMSON : FLAME_RED, { outlineScale: p.heavy ? 1.3 : 1 });
  flameShape(_f, dx * head * 0.12, dy * head * 0.12, dx, dy, head * 0.72, tail * 0.62, tongues - 1, seed + 7, step);
  Ink.cutout(g, _f, FLAME_ORANGE, { shadow: false, outlineScale: 0.45 });
  flameShape(_f, dx * head * 0.22, dy * head * 0.22, dx, dy, head * 0.46, tail * 0.34, 2, seed + 13, step);
  Ink.cutout(g, _f, FLAME_YELLOW, { shadow: false, outlineScale: 0.35 });
  if (p.heavy) {
    Ink.circle(_f, dx * head * 0.3, dy * head * 0.3, head * 0.24, 7, 0.15, seed + 19, step);
    Ink.cutout(g, _f, FLAME_WHITE, { shadow: false, outlineScale: 0.3 });
  }
}
