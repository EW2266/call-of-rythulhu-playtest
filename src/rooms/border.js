import { BORDER_PIECES, BORDER_SPRITE_BOUNDS } from "../data/border.js";
import { STAGE_LOOK } from "../data/stageLook.js";
import { fnv1a } from "./runStages.js";
import { getSprite } from "../core/sprite.js";
import { blitCache } from "../core/postFx.js";
import { danceSample } from "../core/beatDance.js";
import { stageHash } from "../core/stageLook.js";
import * as Ink from "../core/ink.js";

export const Role = { Tall: 0, Short: 1, Low: 2, Light: 3 };
export const SIDES = ["north", "south", "east", "west"];

const W = 800, H = 420, DOOR_GAP = 120;

export const CAST_MIN_Y = 35;
export const CAST_MAX_Y = H - 16;

export const CAST_REACH = { x0: -40, x1: W + 40 };

export function hasBorder(art) { return !!(art && art.borderTall && art.borderTall.length > 0); }

export function borderHash(roomId) { return fnv1a(roomId ?? "") % 997; }

export function borderSet(art, role) {
  if (!art) return null;
  const set = role === Role.Short ? art.borderShort : role === Role.Low ? art.borderLow
    : role === Role.Light ? art.borderLight : art.borderTall;
  return set && set.length > 0 ? set : art.borderTall;
}

export function pieceLook(p, art, hash, doorSides, index = 0) {
  const door = doorSides.has(SIDES[p.side]);
  if (!hasBorder(art) || (p.inDoorway && door) || p.active === false) return null;
  const set = borderSet(art, p.role);
  const pick = Math.abs(p.variant + hash);
  const key = set && set.length > 0 ? set[pick % set.length] : null;

  const size = p.sizePx * (1 + ((Math.abs(hash * 31 + p.variant * 17) % 21) - 10) / 100);
  const flip = Math.trunc(pick / 3) % 2 === 1;
  return { key, size, flip, x: p.x, y: p.y, role: p.role, variant: p.variant, index };
}

export function pieceBox(l) {
  const b = (l.key && BORDER_SPRITE_BOUNDS[l.key]) || [0, 0, 1, 1];
  const x0 = l.flip ? 1 - b[2] : b[0], x1 = l.flip ? 1 - b[0] : b[2];
  return { x0: l.x - l.size / 2 + x0 * l.size, x1: l.x - l.size / 2 + x1 * l.size,
           y0: l.y - l.size + b[1] * l.size, y1: l.y - l.size + b[3] * l.size };
}

export function glowBox(l) {
  const r = l.size * STAGE_LOOK.lanternGlowSize * 1.14, cx = l.x + l.size * 0.12, cy = l.y - 6;
  return { x0: cx - r, x1: cx + r, y0: cy - r * 0.55, y1: cy + r * 0.55 };
}

const overlaps = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

export function partition(looks) {
  const n = looks.length;
  const box = looks.map(pieceBox);
  const meets = box.map(b => b.x1 > CAST_REACH.x0 && b.x0 < CAST_REACH.x1 && b.y0 < CAST_MAX_Y);
  const inCast = (i) => looks[i].y >= CAST_MIN_Y && looks[i].y <= CAST_MAX_Y;
  const live = looks.map((l, i) => (inCast(i) && meets[i]) || l.role === Role.Light);
  for (let i = 0; i < n; i++) {
    if (looks[i].role !== Role.Light) continue;
    const g = glowBox(looks[i]);
    for (let j = 0; j < n; j++) {
      if (!live[j] && looks[j].y > looks[i].y && looks[j].y <= CAST_MAX_Y && overlaps(box[j], g)) live[j] = true;
    }
  }

  const after = (i, j) => looks[j].y > looks[i].y || (looks[j].y === looks[i].y && j > i);
  const over = looks.map((_, i) => {
    const out = [];
    for (let j = 0; j < n; j++) if (j !== i && after(i, j) && overlaps(box[i], box[j])) out.push(j);
    return out;
  });
  const under = looks.map(() => []);
  for (let i = 0; i < n; i++) for (const j of over[i]) under[j].push(i);
  const reach = (edges) => {
    const seen = new Array(n).fill(false), stack = [];
    for (let i = 0; i < n; i++) if (live[i]) stack.push(i);
    while (stack.length) for (const j of edges[stack.pop()]) if (!seen[j] && !live[j]) { seen[j] = true; stack.push(j); }
    return seen;
  };
  let desc, anc;
  for (let changed = true; changed;) {
    changed = false;
    desc = reach(over); anc = reach(under);
    for (let i = 0; i < n; i++) {
      if (live[i]) continue;
      const mustLive = (desc[i] && anc[i])
        || (desc[i] && meets[i] && looks[i].y < CAST_MIN_Y)
        || (anc[i] && meets[i] && looks[i].y > CAST_MAX_Y);
      if (mustLive) live[i] = changed = true;
    }
  }
  const back = [], mid = [], front = [];
  for (let i = 0; i < n; i++) {
    if (live[i]) mid.push(looks[i]);
    else if (desc[i] || (!anc[i] && looks[i].y > CAST_MAX_Y)) front.push(looks[i]);
    else back.push(looks[i]);
  }

  const inner = new Set();
  const bi = new Map(looks.map((l, i) => [l, box[i]]));
  for (const l of back) { const b = bi.get(l); if (b.y1 > 0 && b.y0 < H && b.x1 > 0 && b.x0 < W) inner.add(l); }
  for (let changed = inner.size > 0; changed;) {
    changed = false;
    for (const l of back) {
      if (inner.has(l)) continue;
      for (const p of inner) if (l.y > p.y && overlaps(bi.get(l), bi.get(p))) { inner.add(l); changed = true; break; }
    }
  }
  const backOnly = back.filter(l => !inner.has(l)), innerList = back.filter(l => inner.has(l));
  const byY = (a, b) => a.y - b.y || a.index - b.index;
  backOnly.sort(byY); innerList.sort(byY); mid.sort(byY); front.sort(byY);
  return { back: backOnly, inner: innerList, live: mid, front };
}

export class DotNetRandom {
  constructor(seed) {
    const MBIG = 2147483647, MSEED = 161803398;
    const a = this._a = new Array(56).fill(0);
    const sub = seed === -2147483648 ? MBIG : Math.abs(seed);
    let mj = MSEED - sub;
    a[55] = mj;
    let mk = 1;
    for (let i = 1; i < 55; i++) {
      const ii = (21 * i) % 55;
      a[ii] = mk;
      mk = mj - mk;
      if (mk < 0) mk += MBIG;
      mj = a[ii];
    }
    for (let k = 1; k < 5; k++) {
      for (let i = 1; i < 56; i++) {
        a[i] = (a[i] - a[1 + (i + 30) % 55]) | 0;
        if (a[i] < 0) a[i] += MBIG;
      }
    }
    this._inext = 0;
    this._inextp = 21;
  }

  _sample() {
    const MBIG = 2147483647, a = this._a;
    if (++this._inext >= 56) this._inext = 1;
    if (++this._inextp >= 56) this._inextp = 1;
    let r = a[this._inext] - a[this._inextp];
    if (r === MBIG) r--;
    if (r < 0) r += MBIG;
    a[this._inext] = r;
    return r;
  }

  next() { return this._sample(); }

  nextDouble() { return this._sample() * (1 / 2147483647); }
}

export function tornEdge(hash, doorSides) {
  const rnd = new DotNetRandom(hash * 7919 + 13);
  const step = 18, out = [];
  for (const side of SIDES) {
    const door = doorSides.has(side);
    const vertical = side === "west" || side === "east";
    const len = vertical ? H : W, gap = DOOR_GAP / 2 + 14, mid = len / 2;
    const edge = (t, inset, into) => {
      if (side === "north") into.push(t, inset);
      else if (side === "south") into.push(t, H - inset);
      else if (side === "west") into.push(inset, t);
      else into.push(W - inset, t);
    };
    const o = [], i = [], s = [];
    for (let t = -step; t <= len + step; t += step) {
      let d = 8 + rnd.nextDouble() * 26;
      if (door && Math.abs(t - mid) < gap) d = 0;
      else if (door && Math.abs(t - mid) < gap + 30) d *= 0.4;
      edge(t, -2, o); edge(t, d, i); edge(t, d + 10, s);
    }
    out.push({ side, outer: o, inner: i, shade: s });
  }
  return out;
}

const css = (c, a = c.a) => `rgba(${Math.round(c.r * 255)}, ${Math.round(c.g * 255)}, ${Math.round(c.b * 255)}, ${a})`;

function band(g, a, b) {
  g.beginPath();
  g.moveTo(a[0], a[1]);
  for (let k = 2; k < a.length; k += 2) g.lineTo(a[k], a[k + 1]);
  for (let k = b.length - 2; k >= 0; k -= 2) g.lineTo(b[k], b[k + 1]);
  g.closePath();
  g.fill();
}

export function paintTornEdge(g, edges, ground) {
  g.save();
  for (const e of edges) {
    g.fillStyle = css(ground, 0.35);
    band(g, e.inner, e.shade);
    band(g, e.inner, e.shade);
    g.fillStyle = css(ground, 1);
    band(g, e.outer, e.inner);
  }
  g.restore();
}

const SMALL_PX = 256;
const _small = new Map();

export function warmBorderSprite(key) {
  if (_small.has(key) || typeof document === "undefined") return false;
  const img = getSprite(key);
  if (!img || !img.width) return false;
  const c = document.createElement("canvas");
  c.width = c.height = SMALL_PX;
  const g = c.getContext("2d");
  if (!g) return false;
  g.drawImage(img, 0, 0, SMALL_PX, SMALL_PX);
  _small.set(key, c);
  return true;
}

export function drawPiece(g, l) {
  const img = l.key ? (_small.get(l.key) ?? getSprite(l.key)) : null;
  const s = l.size;
  g.save();
  g.translate(l.x, l.y);
  if (l.flip) g.scale(-1, 1);
  if (img) g.drawImage(img, -s / 2, -s, s, s);
  else {

    g.fillStyle = "rgb(31, 41, 26)";
    g.beginPath();
    g.ellipse(0, -s * 0.5, s * 0.28, s * 0.5, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

let _glow = null;
const GLOW_PX = 128;
function glowSprite() {
  if (_glow || typeof document === "undefined") return _glow;
  const c = document.createElement("canvas");
  c.width = c.height = GLOW_PX;
  const g = c.getContext("2d");
  if (!g) return null;
  const w = STAGE_LOOK.lanternGlow, r = GLOW_PX / 2;
  const grad = g.createRadialGradient(r, r, 0, r, r, r);
  grad.addColorStop(0, css(w));
  grad.addColorStop(1, css(w, 0));
  g.fillStyle = grad;
  g.fillRect(0, 0, GLOW_PX, GLOW_PX);
  return (_glow = c);
}

const _beat = { phase: 0.5, downbeat: false };

export function drawGlow(g, l) {
  const img = glowSprite();
  if (!img) return;
  const beat = danceSample(_beat) ? 1 - _beat.phase : 0;
  const flicker = stageHash((l.variant ?? 0) * 131 + Math.round(l.x), Ink.inkNow(), 3) * 0.08;
  const r = l.size * STAGE_LOOK.lanternGlowSize * (1 + beat * 0.06 + flicker);
  const cx = l.x + l.size * 0.12, cy = l.y - 6;
  const op = g.globalCompositeOperation;
  g.globalCompositeOperation = "lighter";
  g.drawImage(img, cx - r, cy - r * 0.55, r * 2, r * 1.1);
  g.globalCompositeOperation = op;
}

const CHUNK_CACHE = 48;
let _activeLive = null;

function castBox(e, out) {
  const x = e.x ?? (e.cx ?? 0), y = e.y ?? (e.cy ?? 0), w = e.w ?? 0, h = e.h ?? 0;
  out.x0 = x - w * 0.45 - 24; out.x1 = x + w * 1.45 + 24;
  out.y0 = y - h * 0.7 - 24; out.y1 = y + h + 12;
  return out;
}

export function clusters(live) {
  const n = live.length, box = live.map(pieceBox), parent = live.map((_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const ext = live.map((l, i) => {
    if (l.role !== Role.Light) return box[i];
    const g = glowBox(l), b = box[i];
    return { x0: Math.min(b.x0, g.x0), x1: Math.max(b.x1, g.x1), y0: Math.min(b.y0, g.y0), y1: Math.max(b.y1, g.y1) };
  });
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (overlaps(ext[i], ext[j])) parent[find(i)] = find(j);
  const groups = new Map();
  for (let i = 0; i < n; i++) { const r = find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(live[i]); }
  return [...groups.values()].map((pieces) => {
    pieces.sort((a, b) => a.y - b.y || a.index - b.index);
    const bs = pieces.map(pieceBox);
    return {
      pieces, boxes: bs,
      box: { x0: Math.min(...bs.map(b => b.x0)), x1: Math.max(...bs.map(b => b.x1)),
             y0: Math.min(...bs.map(b => b.y0)), y1: Math.max(...bs.map(b => b.y1)) },
    };
  });
}

class Chunk {
  constructor(set, c, i, j) { this.set = set; this.c = c; this.i = i; this.j = j; this.sortY = 0; }
  render(ctx) { this.set._drawChunk(ctx, this.c, this.i, this.j); }
}

class Glow {
  constructor(look) { this.look = look; this.sortY = look.y; }
  render(ctx) { drawGlow(ctx, this.look); }
}

export class LivePieces {
  constructor(live) {
    this.clusters = clusters(live);
    this._cache = new Map();
    this._scale = 0;
    this._sprites = -1;
    this._pool = [];
    this._glows = [];
    this.bakes = 0;
    this.clusters.forEach((c, ci) => {
      c.index = ci;
      c.lights = [];
      c.pieces.forEach((l, k) => { if (l.role === Role.Light) { c.lights.push(k); this._glows[k + ci * 1000] = new Glow(l); } });
    });
  }

  push(list, castCount, restRatio = 1, artState = 0) {
    this._artState = artState;

    this._restRatio = restRatio;
    let used = 0;
    const cb = this._cb ?? (this._cb = { x0: 0, x1: 0, y0: 0, y1: 0 });
    const cuts = this._cuts ?? (this._cuts = []);
    for (const c of this.clusters) {
      cuts.length = 0;
      const n = c.pieces.length;
      for (let e = 0; e < castCount; e++) {
        const m = list[e], y = sortYOf(m);
        if (y <= c.pieces[0].y || y >= c.pieces[n - 1].y) continue;
        castBox(m, cb);
        if (!overlaps(cb, c.box)) continue;

        let hit = false;
        for (let k = 0; k < n && !hit; k++) hit = overlaps(cb, c.boxes[k]);
        if (!hit) continue;
        let k = 0;
        while (k < n && (c.pieces[k].y < y)) k++;
        cuts.push(k);
      }
      for (const k of c.lights) cuts.push(k);
      cuts.push(0, n);
      cuts.sort((a, b) => a - b);

      for (const k of c.lights) list.push(this._glows[k + c.index * 1000]);
      for (let q = 0; q < cuts.length - 1; q++) {
        const i = cuts[q], j = cuts[q + 1];
        if (j <= i) continue;
        const ch = this._pool[used] ?? (this._pool[used] = new Chunk(this, null, 0, 0));
        used++;
        ch.c = c; ch.i = i; ch.j = j; ch.sortY = c.pieces[i].y;
        list.push(ch);
      }
    }
  }

  _drawChunk(ctx, c, i, j) {
    const m = ctx.getTransform();
    if (typeof document === "undefined" || m.b !== 0 || m.c !== 0 || m.a <= 0 || m.a !== m.d) {
      for (let k = i; k < j; k++) drawPiece(ctx, c.pieces[k]);
      return;
    }

    if (_activeLive !== this) { _activeLive?._cache.clear(); _activeLive = this; }
    const sprites = this._artState ?? 0, scale = m.a * (this._restRatio ?? 1);
    if (Math.abs(this._scale / scale - 1) > 1e-6 || sprites !== this._sprites) {
      this._cache.clear();
      this._scale = scale;
      this._sprites = sprites;
    }
    const key = c.index * 1e6 + i * 1000 + j;
    let bmp = this._cache.get(key);
    if (bmp) { this._cache.delete(key); this._cache.set(key, bmp); }
    else {
      bmp = this._bake(c, i, j, this._scale);
      this._cache.set(key, bmp);
      if (this._cache.size > CHUNK_CACHE) this._cache.delete(this._cache.keys().next().value);
    }
    if (!bmp.canvas) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    blitCache(ctx, bmp.canvas, bmp.canvas.width, bmp.canvas.height, m.a * bmp.x0 + m.e, m.a * bmp.y0 + m.f, m.a / this._scale);
    ctx.restore();
  }

  _bake(c, i, j, scale) {
    this.bakes++;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let k = i; k < j; k++) {
      const b = c.boxes[k];
      x0 = Math.min(x0, b.x0); y0 = Math.min(y0, b.y0); x1 = Math.max(x1, b.x1); y1 = Math.max(y1, b.y1);
    }
    x0 = Math.floor(x0) - 1; y0 = Math.floor(y0) - 1;
    const w = Math.ceil((Math.ceil(x1) + 1 - x0) * scale), h = Math.ceil((Math.ceil(y1) + 1 - y0) * scale);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, w); canvas.height = Math.max(1, h);
    const g = canvas.getContext("2d");
    if (!g) return { canvas: null, x0, y0 };
    g.setTransform(scale, 0, 0, scale, -x0 * scale, -y0 * scale);
    for (let k = i; k < j; k++) drawPiece(g, c.pieces[k]);
    return { canvas, x0, y0 };
  }
}

function sortYOf(e) {
  return e.sortY ?? ((e.y != null && e.h != null) ? e.y + e.h : (e.cy ?? e.y ?? 0));
}

export function roomBorder(room, art) {
  if (!hasBorder(art)) return null;
  const b = room._border;
  if (b && b.art === art) return b;
  const hash = borderHash(room.id);
  const doors = new Set((room.doors ?? []).map(d => d.side));
  const looks = [];
  BORDER_PIECES.forEach((p, i) => { const l = pieceLook(p, art, hash, doors, i); if (l) looks.push(l); });
  const parts = partition(looks);
  return (room._border = {
    art, hash, looks,
    back: parts.back, inner: parts.inner, front: parts.front,

    innerGroups: clusters(parts.inner).map(c => c.pieces),
    frontGroups: clusters(parts.front).map(c => c.pieces),
    live: new LivePieces(parts.live),
    torn: tornEdge(hash, doors),
    ground: art.borderGround ?? { r: 0.06, g: 0.07, b: 0.05, a: 1 },
  });
}

export function borderArtState(art) {
  let n = 0;
  for (const k of borderKeys(art)) n += (getSprite(k) ? 1 : 0) + (_small.has(k) ? 100 : 0);
  return n;
}

const _keys = new WeakMap();
export function borderKeys(art) {
  if (!hasBorder(art)) return [];
  let k = _keys.get(art);
  if (!k) _keys.set(art, (k = [...new Set([...art.borderTall, ...(art.borderShort ?? []), ...(art.borderLow ?? []), ...(art.borderLight ?? [])])]));
  return k;
}
