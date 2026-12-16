import { STAGE_LOOK } from "../data/stageLook.js";
import { stageHash } from "./stageLook.js";
import { nextSeed, inkNow, outlinePx, tint, css, radial, BLACK } from "./ink.js";

const particles = [];

function cut(seed) {
  const n = 4 + (seed & 1);
  const a = new Float64Array(n), k = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    a[i] = (i + 0.3 * stageHash(seed, 0, 40 + i)) * Math.PI * 2 / n;
    k[i] = 1 + 0.35 * stageHash(seed, 0, 140 + i);
  }
  return { n, a, k };
}

const _paperCss = new Map();
function paperCss(colorStr) {
  let s = _paperCss.get(colorStr);
  if (!s) { s = css(tint(colorStr)); _paperCss.set(colorStr, s); }
  return s;
}

export function emit(opts = {}) {
  const {
    x = 0, y = 0,
    count = 12,
    speed = 80,
    color = "#ffd166",
    size = 3,
    life = 0.6,
    spread = Math.PI * 2,
    angle = 0,
    gravity = 0,
    fade = true,
  } = opts;
  const paper = paperCss(color);
  for (let i = 0; i < count; i++) {
    const a = angle - spread / 2 + Math.random() * spread;
    const s = speed * (0.6 + Math.random() * 0.6);
    const seed = nextSeed();
    particles.push({
      x, y,
      vx: Math.cos(a) * s,
      vy: Math.sin(a) * s,
      color, paper, size: size * (0.7 + Math.random() * 0.6),
      life, age: 0, gravity, fade,
      seed, shape: cut(seed),
      rot: stageHash(seed, 0, 1) * Math.PI,
      spin: stageHash(seed, 0, 2) * 9,
    });
  }
}

export function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.age += dt;
    if (p.age >= p.life) { particles.splice(i, 1); continue; }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += p.gravity * dt;
    p.rot += p.spin * dt;
  }
}

export function liveParticles() { return particles; }

export function scrapCorners(p, step, into, d = STAGE_LOOK) {
  const t = p.age / p.life;
  const tail = Math.max(1e-3, d.scrapShrinkTail);

  const k = p.fade ? Math.min(1, Math.max(0, (1 - t) / tail)) : 1;
  const r = p.size * d.scrapScale * 0.5 * k;
  if (!(r > 0)) return 0;

  const vl = Math.hypot(p.vx, p.vy);
  const sx = vl > 1e-4 ? -p.vy / vl : 1, sy = vl > 1e-4 ? p.vx / vl : 0;
  const f = r * 0.8 * Math.sin(p.age * 14 + p.seed);
  const ax = p.x + sx * f, ay = p.y + sy * f;
  const rot = p.rot + 0.4 * stageHash(p.seed, step, 3);
  const { n, a, k: kk } = p.shape;
  into.length = n * 2;
  for (let i = 0; i < n; i++) {
    const ang = rot + a[i];
    into[i * 2] = ax + Math.cos(ang) * r * kk[i];
    into[i * 2 + 1] = ay + Math.sin(ang) * r * kk[i];
  }
  return r;
}

const _pool = [];
const _byPaper = new Map();
const _inkPts = [];

export function renderParticles(ctx) {
  if (!particles.length) return;
  const d = STAGE_LOOK;
  const step = inkNow();
  const outline = outlinePx() * d.scrapOutline;
  for (const list of _byPaper.values()) list.length = 0;
  ctx.save();
  ctx.fillStyle = css(BLACK);
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    const pts = _pool[i] ?? (_pool[i] = []);
    const r = scrapCorners(p, step, pts, d);
    if (!r) continue;
    const half = Math.min(outline, r * 0.5) / 2;
    const n = p.shape.n;

    let cx = 0, cy = 0;
    for (let k = 0; k < n; k++) { cx += pts[k * 2]; cy += pts[k * 2 + 1]; }
    cx /= n; cy /= n;
    ctx.beginPath();
    tracePoly(ctx, radial(_inkPts, pts, cx, cy, half));
    ctx.fill();
    radial(pts, pts, cx, cy, -half);
    let list = _byPaper.get(p.paper);
    if (!list) { list = []; _byPaper.set(p.paper, list); }
    list.push(pts);
  }
  for (const [paper, list] of _byPaper) {
    if (!list.length) continue;
    ctx.fillStyle = paper;
    for (const pts of list) {
      ctx.beginPath();
      tracePoly(ctx, pts);
      ctx.fill();
    }
  }
  ctx.restore();
}

function tracePoly(ctx, pts) {
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.closePath();
}

export function clearParticles() { particles.length = 0; }
