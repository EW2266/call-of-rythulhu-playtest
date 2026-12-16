import { STAGE_LOOK } from "../data/stageLook.js";

const PERM = new Uint8Array(512);
{

  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  let s = 1013904223;
  for (let i = 255; i > 0; i--) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const j = s % (i + 1);
    const t = p[i]; p[i] = p[j]; p[j] = t;
  }
  for (let i = 0; i < 512; i++) PERM[i] = p[i & 255];
}
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
function grad(h, x, y) {
  switch (h & 7) {
    case 0: return x + y; case 1: return -x + y; case 2: return x - y; case 3: return -x - y;
    case 4: return x; case 5: return -x; case 6: return y; default: return -y;
  }
}

export function perlin(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const X = xi & 255, Y = yi & 255;
  const u = fade(xf), v = fade(yf);
  const aa = PERM[PERM[X] + Y], ab = PERM[PERM[X] + Y + 1];
  const ba = PERM[PERM[X + 1] + Y], bb = PERM[PERM[X + 1] + Y + 1];
  const x1 = grad(aa, xf, yf) + (grad(ba, xf - 1, yf) - grad(aa, xf, yf)) * u;
  const x2 = grad(ab, xf, yf - 1) + (grad(bb, xf - 1, yf - 1) - grad(ab, xf, yf - 1)) * u;
  const n = x1 + (x2 - x1) * v;
  return Math.max(0, Math.min(1, n * 0.5 + 0.5));
}

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const easeOutCubic = (t) => { t = 1 - clamp01(t); return 1 - t * t * t; };

export class CameraRig {
  constructor(def = STAGE_LOOK, seed = 0) {
    this.d = def;
    this.seed = seed;
    this.trauma = 0;
    this.punch = 0;
    this.pulse = 0;
    this.shakeEnabled = true;

    this.handheld = true;
    this.time = 0;
    this.enterT = Infinity;
    this.enterX = 0; this.enterY = 0;
    this.focusX = 0; this.focusY = 0; this.focusZoom = 0; this.focusK = 0; this.focusGoal = 0;
  }

  addTrauma(t) { if (this.shakeEnabled) this.trauma = clamp01(this.trauma + t); }
  addPunch(z) { this.punch = Math.max(this.punch, z); }
  downbeatPulse() { this.pulse = Math.max(this.pulse, this.d.downbeatPulse); }

  enter(dx = 0, dy = 0) { this.enterT = 0; this.enterX = dx; this.enterY = dy; }

  focus(ox, oy, zoom) { this.focusX = ox; this.focusY = oy; this.focusZoom = zoom; this.focusGoal = 1; }
  releaseFocus() { this.focusGoal = 0; }
  get focusAmount() { return this.focusK; }

  tick(dt) {
    const d = this.d;
    this.time += dt;
    this.trauma = Math.max(0, this.trauma - d.traumaDecay * dt);
    this.punch *= Math.exp(-d.punchRecover * dt);
    this.pulse *= Math.exp(-d.pulseRecover * dt);
    if (this.punch < 1e-4) this.punch = 0;
    if (this.pulse < 1e-4) this.pulse = 0;
    if (this.enterT < Infinity) this.enterT += dt;
    this.focusK += (this.focusGoal - this.focusK) * (1 - Math.exp(-d.focusRate * dt));
    if (Math.abs(this.focusGoal - this.focusK) < 1e-3) this.focusK = this.focusGoal;
  }

  get enterRemaining() {
    const d = this.d;
    return this.enterT >= d.enterDuration ? 0 : 1 - easeOutCubic(this.enterT / d.enterDuration);
  }

  get zoom() {
    const d = this.d;
    return d.restPunch + this.punch + this.pulse + d.enterZoom * this.enterRemaining + this.focusZoom * this.focusK;
  }

  offset(halfH, aspect, out = { x: 0, y: 0 }) {
    const d = this.d;
    const er = this.enterRemaining;
    let ox = this.enterX * d.enterSlidePx * er + this.focusX * this.focusK;
    let oy = this.enterY * d.enterSlidePx * er + this.focusY * this.focusK;
    const s = this.trauma * this.trauma;
    if (s > 0) {
      const t = this.time * d.shakeFrequency;
      ox += (perlin(this.seed + 11.3, t) * 2 - 1) * d.maxShakePx * s;
      oy -= (perlin(this.seed + 47.9, t) * 2 - 1) * d.maxShakePx * s;
    }
    if (this.handheld && this.shakeEnabled && d.handheldPx > 0) {
      const h = this.time * d.handheldHz;
      ox += (perlin(this.seed + 3.1, h) * 2 - 1) * d.handheldPx;
      oy -= (perlin(this.seed + 71.7, h) * 2 - 1) * d.handheldPx;
    }
    return CameraRig.clamp(ox, oy, halfH, aspect, this.zoom, out);
  }

  static clamp(ox, oy, halfH, aspect, zoom, out = { x: 0, y: 0 }) {
    const my = halfH * Math.max(0, zoom), mx = my * aspect;
    out.x = Math.max(-mx, Math.min(mx, ox));
    out.y = Math.max(-my, Math.min(my, oy));
    return out;
  }
}

export class Camera {
  constructor(viewW = 960, viewH = 540) {
    this.x = 0;
    this.y = 0;
    this.viewW = viewW;
    this.viewH = viewH;
    this.target = null;
    this.lerp = 0.12;
    this.bounds = null;

    this.rig = new CameraRig();
    this.stage = true;

    this.viewScale = 1;
    this.viewLiftPx = 0;

    this.k = 1;
    this.ox = 0;
    this.oy = 0;
    this._o = { x: 0, y: 0 };
  }

  follow(target) { this.target = target; }

  setBounds(b) { this.bounds = b; }

  update(dt) {
    if (this.target) {
      const tx = this.target.x - this.viewW / 2;
      const ty = this.target.y - this.viewH / 2;

      const k = 1 - Math.pow(1 - this.lerp, dt * 60);
      this.x += (tx - this.x) * k;
      this.y += (ty - this.y) * k;
    }
    if (this.bounds) {
      const b = this.bounds;

      this.x = b.w <= this.viewW
        ? b.x + (b.w - this.viewW) / 2
        : Math.max(b.x, Math.min(b.x + b.w - this.viewW, this.x));
      this.y = b.h <= this.viewH
        ? b.y + (b.h - this.viewH) / 2
        : Math.max(b.y, Math.min(b.y + b.h - this.viewH, this.y));
    }
  }

  focusOn(wx, wy, zoom) {
    this.rig.focus(wx - (Math.round(this.x) + this.viewW / 2), wy - (Math.round(this.y) + this.viewH / 2), zoom);
  }

  releaseFocus() { this.rig.releaseFocus(); }

  tickRig(unscaledDt) {
    if (!this.stage) { this.k = 1; this.ox = this.oy = 0; return; }
    this.rig.tick(unscaledDt);
    const halfH = this.viewH / 2 * Math.max(1, this.viewScale);
    const o = this.rig.offset(halfH, this.viewW / this.viewH, this._o);
    this.k = 1 / (Math.max(1, this.viewScale) * (1 - this.rig.zoom));
    this.ox = o.x;
    this.oy = o.y - this.viewLiftPx;

    const k0 = this.restK;
    if (Math.abs(this.k - k0) < 4e-4) {
      this.k = k0;

      this.ox = Math.trunc(this.ox * k0) / k0;
      this.oy = Math.trunc((this.oy + this.viewLiftPx) * k0) / k0 - this.viewLiftPx;
    }
  }

  get restK() {
    return this.stage ? 1 / (Math.max(1, this.viewScale) * (1 - this.rig.d.restPunch)) : 1;
  }

  get atRest() { return this.k === this.restK && this.ox === 0 && this.oy === -this.viewLiftPx; }

  get atRestScale() { return this.k === this.restK; }

  get settled() { return this.k === this.restK && this.rig.trauma === 0; }

  applyStage(ctx) {
    ctx.save();
    if (this.k === 1 && this.ox === 0 && this.oy === 0) return;
    const cx = this.viewW / 2, cy = this.viewH / 2;
    ctx.translate(cx, cy);
    ctx.scale(this.k, this.k);
    ctx.translate(-cx - this.ox, -cy - this.oy);
  }

  resetStage(ctx) { ctx.restore(); }

  apply(ctx) {
    ctx.save();
    ctx.translate(-Math.round(this.x), -Math.round(this.y));
  }

  reset(ctx) {
    ctx.restore();
  }

  worldToScreen(wx, wy) {
    const cx = this.viewW / 2, cy = this.viewH / 2;
    const vx = wx - Math.round(this.x), vy = wy - Math.round(this.y);
    return { x: (vx - cx - this.ox) * this.k + cx, y: (vy - cy - this.oy) * this.k + cy };
  }

  screenToWorld(sx, sy, out = { x: 0, y: 0 }) {
    const cx = this.viewW / 2, cy = this.viewH / 2;
    out.x = (sx - cx) / this.k + cx + this.ox + Math.round(this.x);
    out.y = (sy - cy) / this.k + cy + this.oy + Math.round(this.y);
    return out;
  }
}
