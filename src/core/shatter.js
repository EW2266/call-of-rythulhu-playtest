import { STAGE_LOOK } from "../data/stageLook.js";
import { getStep, stageHash } from "./stageLook.js";
import { blitCache } from "./postFx.js";

const TEAR_SEGMENTS = 5;

function exitPoint(cx, cy, dx, dy, hx, hy) {
  let t = Infinity;
  if (dx > 1e-6) t = Math.min(t, (hx - cx) / dx);
  if (dx < -1e-6) t = Math.min(t, (-hx - cx) / dx);
  if (dy > 1e-6) t = Math.min(t, (hy - cy) / dy);
  if (dy < -1e-6) t = Math.min(t, (-hy - cy) / dy);
  return [cx + dx * t, cy + dy * t];
}

export function cut(hx, hy, pieces, seed) {
  pieces = Math.max(2, pieces);
  const H = (ch) => stageHash(seed, 0, ch);
  const c = [hx * 0.22 * H(1), hy * 0.22 * H(2)];
  const rot = H(3) * Math.PI;
  const step = Math.PI * 2 / pieces;
  const angles = [];
  for (let i = 0; i < pieces; i++) angles.push(rot + i * step + H(10 + i) * step * 0.3);
  const tears = [];
  for (let i = 0; i < pieces; i++) {
    const dx = Math.cos(angles[i]), dy = Math.sin(angles[i]);
    const exit = exitPoint(c[0], c[1], dx, dy, hx, hy);
    const sx = -dy, sy = dx;
    const len = Math.hypot(exit[0] - c[0], exit[1] - c[1]);
    const line = [[c[0], c[1]]];
    for (let k = 1; k < TEAR_SEGMENTS; k++) {
      const t = k / TEAR_SEGMENTS, off = len * 0.07 * H(100 + i * 10 + k);
      line.push([c[0] + (exit[0] - c[0]) * t + sx * off, c[1] + (exit[1] - c[1]) * t + sy * off]);
    }
    line.push(exit);
    tears.push(line);
  }
  const corners = [[hx, hy], [-hx, hy], [-hx, -hy], [hx, -hy]];
  const out = [];
  for (let i = 0; i < pieces; i++) {
    const a = tears[i], b = tears[(i + 1) % pieces];
    const a0 = angles[i];
    let a1 = angles[(i + 1) % pieces];
    if (a1 <= a0) a1 += Math.PI * 2;
    const outline = a.map(p => [p[0], p[1]]);
    const between = [];
    for (const corner of corners) {
      let ang = Math.atan2(corner[1] - c[1], corner[0] - c[0]);
      while (ang <= a0) ang += Math.PI * 2;
      if (ang < a1) between.push([ang, corner]);
    }
    between.sort((x, y) => x[0] - y[0]);
    for (const [, pt] of between) outline.push([pt[0], pt[1]]);
    for (let k = b.length - 1; k >= 1; k--) outline.push([b[k][0], b[k][1]]);
    out.push({ outline, tears: [a, b] });
  }
  return out;
}

export function signedArea(poly) {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}

export function centroid(poly) {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    const cr = p[0] * q[1] - q[0] * p[1];
    a += cr; cx += (p[0] + q[0]) * cr; cy += (p[1] + q[1]) * cr;
  }
  return Math.abs(a) < 1e-9 ? [poly[0][0], poly[0][1]] : [cx / (3 * a), cy / (3 * a)];
}

const css = (c) => `rgb(${Math.round(c.r * 255)}, ${Math.round(c.g * 255)}, ${Math.round(c.b * 255)})`;
const PAD = 3;

function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
}

export class CardboardShatter {
  constructor() {
    this.events = [];
    this.seeds = 0;
  }

  get liveEvents() { return this.events.length; }
  get livePieces() { let n = 0; for (const e of this.events) n += e.shards.length; return n; }

  clear() { this.events.length = 0; }

  spawn(pose, pieces, speedPx, wet = false) {
    const d = STAGE_LOOK;
    if (!d.shatter || !pose || !pose.img || typeof document === "undefined") return;
    while (this.events.length >= d.shatterMaxEvents) this.events.shift();
    const seed = Math.imul(++this.seeds, 7919);
    const hw = pose.w / 2, hh = pose.h / 2;
    const cuts = pieces <= 1
      ? [{ outline: [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]], tears: [] }]
      : cut(hw, hh, pieces, seed);
    const cos = Math.cos(pose.rot), sin = Math.sin(pose.rot);

    const toWorld = (lx, ly) => {
      const x = lx * pose.sx, y = ly * pose.sy;
      return [pose.x + x * cos - y * sin, pose.y + x * sin + y * cos];
    };
    const fibre = css(wet ? d.shatterFlesh : d.shatterFibre);
    const ev = { shards: [], age: 0, shownStep: null, wet };
    let h = 0;
    for (const piece of cuts) {

      const outline = piece.outline.map(p => [p[0], -p[1]]);
      const tears = piece.tears.map(t => t.map(p => [p[0], -p[1]]));
      const cl = centroid(outline);
      const cw = toWorld(cl[0], cl[1]);

      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const [x, y] of outline) { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); }
      const img = makeCanvas(maxX - minX + PAD * 2, maxY - minY + PAD * 2);
      const g = img.getContext("2d");
      g.translate(PAD - minX, PAD - minY);
      g.beginPath();
      g.moveTo(outline[0][0], outline[0][1]);
      for (let i = 1; i < outline.length; i++) g.lineTo(outline[i][0], outline[i][1]);
      g.closePath();
      g.save();
      g.clip();
      if (pose.filter && pose.filter !== "none") g.filter = pose.filter;
      g.drawImage(pose.img, -hw, -hh, pose.w, pose.h);
      g.filter = "none";

      if (tears.length && d.shatterFibrePx > 0) {
        g.globalCompositeOperation = "source-atop";
        g.strokeStyle = fibre;
        g.lineWidth = d.shatterFibrePx * 2;
        g.lineJoin = "round";
        g.beginPath();
        for (const t of tears) {
          g.moveTo(t[0][0], t[0][1]);
          for (let i = 1; i < t.length; i++) g.lineTo(t[i][0], t[i][1]);
        }
        g.stroke();
      }
      g.restore();

      const sh = makeCanvas(img.width, img.height);
      const sg = sh.getContext("2d");
      sg.drawImage(img, 0, 0);
      sg.globalCompositeOperation = "source-in";
      sg.fillStyle = "#000";
      sg.fillRect(0, 0, sh.width, sh.height);

      let dx = cw[0] - pose.x, dy = cw[1] - pose.y;
      let dl = Math.hypot(dx, dy);
      if (dl <= 1e-4) { dx = stageHash(seed, h, 1); dy = -stageHash(seed, h, 2); dl = Math.hypot(dx, dy) || 1; }
      dx /= dl; dy /= dl;
      const sp = speedPx * (0.55 + 0.45 * Math.abs(stageHash(seed, h, 3)));
      let vx = dx + 0.25 * stageHash(seed, h, 4), vy = dy - 0.25 * stageHash(seed, h, 5);
      const vl = Math.hypot(vx, vy) || 1;
      vx = vx / vl * sp; vy = vy / vl * sp;
      const one = pieces <= 1;
      const spin = (one ? 3 : 5 + 7 * Math.abs(stageHash(seed, h, 7))) * Math.sign(stageHash(seed, h, 8) + 0.01);

      let rad = 0;
      for (const [x, y] of outline) rad = Math.max(rad, Math.hypot(x - cl[0], y - cl[1]));
      ev.shards.push({
        rad: rad * Math.max(Math.abs(pose.sx), Math.abs(pose.sy)),
        img, shadow: sh,
        ox: minX - PAD - cl[0], oy: minY - PAD - cl[1],
        rot0: pose.rot, sx: pose.sx, sy: pose.sy, alpha: pose.alpha ?? 1,
        x: cw[0], y: cw[1], vx, vy,
        ang: 0, angVel: -spin,
        hgt: 0, vh: one ? 90 : 200 + 150 * Math.abs(stageHash(seed, h, 6)),
        landed: false,

        shX: cw[0], shY: cw[1], shAng: 0, shH: 0,
      });
      h++;
    }
    ev.flying = true;
    this.events.push(ev);
    this._show(ev, getStep());
  }

  update(dt) {
    if (!(dt > 0) || !this.events.length) return;
    const d = STAGE_LOOK;
    const g = d.shatterGravityPx, life = d.shatterLife;
    for (let i = this.events.length - 1; i >= 0; i--) {
      const e = this.events[i];
      e.age += dt;
      if (e.age >= life) { this.events.splice(i, 1); continue; }
      let flying = false;
      for (const s of e.shards) {
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.ang += s.angVel * dt;
        if (!s.landed) {
          flying = true;
          s.vh -= g * dt;
          s.hgt += s.vh * dt;
          if (s.hgt <= 0) {
            s.hgt = 0;
            if (-s.vh > 90) s.vh = -s.vh * 0.3;
            else { s.vh = 0; s.landed = true; }
            s.vx *= 0.6; s.vy *= 0.6;
            s.angVel *= 0.5;
          }
        } else {
          const k = Math.exp(-7 * dt);
          s.vx *= k; s.vy *= k;
          s.angVel *= Math.exp(-6 * dt);

          if (s.vx * s.vx + s.vy * s.vy < 1 && Math.abs(s.angVel) < 0.02) { s.vx = s.vy = 0; s.angVel = 0; }
        }
      }
      e.flying = flying;
      if (!flying && !e.still) {
        let still = true;
        for (const s of e.shards) if (s.vx !== 0 || s.vy !== 0 || s.angVel !== 0) { still = false; break; }
        e.still = still;
      }
    }
  }

  _blitStill(ctx, m, e) {
    const d = STAGE_LOOK;
    const scale = m.a;
    let c = e.baked;
    if (!c || Math.abs(c._scale / scale - 1) >= 0.05) {

      this._show(e, getStep());
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      const parts = [];
      for (const s of e.shards) {
        const r = s.rc && this._fresh(s.rc, s, 2, scale) && s.rc._scale === scale ? s.rc : (s.rc = this._rotated(s, d.castShadows ? 2 : 0, scale, s.rc));
        const x = s.shX * scale - r._cx, y = s.shY * scale - r._cy;
        parts.push([r, x, y]);
        x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + r._w); y1 = Math.max(y1, y + r._h);
      }
      x0 = Math.floor(x0); y0 = Math.floor(y0);
      c = e.baked ?? (e.baked = document.createElement("canvas"));
      c.width = Math.ceil(x1) - x0; c.height = Math.ceil(y1) - y0;
      const g = c.getContext("2d");

      for (const [r, x, y] of parts) g.drawImage(r, 0, 0, r._w, r._h, Math.round(x - x0), Math.round(y - y0), r._w, r._h);
      c._x = x0 / scale; c._y = y0 / scale; c._scale = scale;
    }
    const k = scale / c._scale;
    const dx = m.a * c._x + m.e, dy = m.d * c._y + m.f;
    blitCache(ctx, c, c.width, c.height, dx, dy, k);
  }

  _show(e, step) {
    e.shownStep = step;
    for (const s of e.shards) { s.shX = s.x; s.shY = s.y; s.shAng = s.ang; s.shH = s.hgt; }
  }

  render(ctx, flying) {
    if (!this.events.length) return;
    const d = STAGE_LOOK;
    const step = getStep();
    const ox = d.castOffsetPx.x, oy = d.castOffsetPx.y;
    const m = ctx.getTransform();
    const direct = m.b !== 0 || m.c !== 0 || m.a <= 0 || m.a !== m.d;
    const a0 = ctx.globalAlpha;
    if (!direct) { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); }
    for (const e of this.events) {
      if (e.flying !== flying) continue;
      if (e.shownStep !== step) this._show(e, step);
      const fade = Math.max(0, Math.min(1, (d.shatterLife - e.age) / Math.max(1e-3, d.shatterFadeTime)));

      if (!direct && !flying && e.still) {
        ctx.globalAlpha = a0 * fade;
        this._blitStill(ctx, m, e);
        continue;
      }
      if (direct) {
        if (d.castShadows) {
          ctx.globalAlpha = a0 * d.castAlpha * fade;
          for (const s of e.shards) this._draw(ctx, s, s.shadow, s.shX + ox, s.shY + oy);
        }
        for (const s of e.shards) {
          ctx.globalAlpha = a0 * fade * s.alpha;
          this._draw(ctx, s, s.img, s.shX, s.shY - s.shH);
        }
        continue;
      }

      for (const s of e.shards) {
        ctx.globalAlpha = a0 * fade * (d.castShadows ? 1 : s.alpha);
        this._blit(ctx, m, s, d.castShadows ? 2 : 0, s.shX, s.shY - s.shH);
      }
    }
    if (!direct) ctx.restore();
    ctx.globalAlpha = a0;
  }

  _draw(ctx, s, img, x, y) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(s.shAng + s.rot0);
    ctx.scale(s.sx, s.sy);
    ctx.drawImage(img, s.ox, s.oy);
    ctx.restore();
  }

  _blit(ctx, m, s, kind, x, y) {
    const scale = m.a;
    const slot = kind === 0 ? "ri" : kind === 1 ? "rs" : "rc";
    let r = s[slot];
    if (!r || !this._fresh(r, s, kind, scale) || Math.abs(r._scale / scale - 1) >= 0.05) {
      r = s[slot] = this._rotated(s, kind, scale, r);
    }
    const k = scale / r._scale;
    const dx = m.a * x + m.e - r._cx * k, dy = m.d * y + m.f - r._cy * k;
    blitCache(ctx, r, r._w, r._h, dx, dy, k);
  }

  _fresh(r, s, kind, scale) {
    if (kind === 2 && r._hgt !== s.shH) return false;
    return r._ang === s.shAng || Math.abs(r._ang - s.shAng) * s.rad * scale < 0.5;
  }

  _rotated(s, kind, scale, r) {
    if (!r) r = document.createElement("canvas");
    const d = STAGE_LOOK;
    const co = kind === 2 ? { x: d.castOffsetPx.x, y: d.castOffsetPx.y + s.shH } : null;

    const ang = s.shAng + s.rot0, cos = Math.cos(ang), sin = Math.sin(ang);
    const src = kind === 1 ? s.shadow : s.img;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [u, v] of [[s.ox, s.oy], [s.ox + src.width, s.oy], [s.ox, s.oy + src.height], [s.ox + src.width, s.oy + src.height]]) {
      const lx = u * s.sx, ly = v * s.sy;
      const x = (lx * cos - ly * sin) * scale, y = (lx * sin + ly * cos) * scale;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (co) {
        const sx2 = x + co.x * scale, sy2 = y + co.y * scale;
        if (sx2 < x0) x0 = sx2; if (sx2 > x1) x1 = sx2; if (sy2 < y0) y0 = sy2; if (sy2 > y1) y1 = sy2;
      }
    }
    x0 = Math.floor(x0) - 1; y0 = Math.floor(y0) - 1;
    const w = Math.ceil(x1) + 1 - x0, h = Math.ceil(y1) + 1 - y0;

    if (r.width !== w || r.height !== h) { r.width = w; r.height = h; }
    const g = r.getContext("2d");
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.clearRect(0, 0, w, h);
    const put = (img, offX, offY, alpha) => {
      g.setTransform(1, 0, 0, 1, -x0 + offX * scale, -y0 + offY * scale);
      g.scale(scale, scale);
      g.rotate(ang);
      g.scale(s.sx, s.sy);
      g.globalAlpha = alpha;
      g.drawImage(img, s.ox, s.oy);
    };
    if (kind === 2) { put(s.shadow, co.x, co.y, d.castAlpha); put(s.img, 0, 0, s.alpha); }
    else put(src, 0, 0, 1);
    r._w = w; r._h = h; r._cx = -x0; r._cy = -y0; r._ang = s.shAng; r._scale = scale; r._hgt = s.shH;
    return r;
  }
}
