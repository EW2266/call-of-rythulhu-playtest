import { MADNESS } from "../data/madness.js";
import { getStep } from "./stageLook.js";
import { getSprite, spriteInfo } from "./sprite.js";
import { hash2, noise2 } from "./madnessScreen.js";

export const ATLAS_KEY = "madness_wound_atlas";
const frac = (v) => v - Math.floor(v);
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

export function madStep(step, seed) { return (((step + seed * 131) % 997) + 997) % 997; }

export function shiverAmp(S) { return (hash2(S, 3.1) - 0.5) * 0.03; }

export function shiverAt(S, v) { return Math.sin((1 - v) * 9 + S * 1.7) * shiverAmp(S); }

export function rimFor(tier, d = MADNESS) {
  const r = d.rimByTier;
  return r && tier >= 0 && tier < r.length ? r[tier] : 0;
}

export function woundRagged(a, seed) { return 1 + (noise2(-a * 2.2 + seed * 40, seed * 9) - 0.5) * 0.45; }

export function woundOutline(into, cx, cy, R, seed, k = 1, n = 28) {
  into.length = n * 2;
  for (let i = 0; i < n; i++) {
    const a = -Math.PI + (i + 0.5) * Math.PI * 2 / n;
    const r = R * k * woundRagged(a, seed);
    into[i * 2] = cx + Math.cos(a) * r;
    into[i * 2 + 1] = cy + Math.sin(a) * r;
  }
  return into;
}

export function woundIsEye(seed) { return frac(seed * 7.3) < 0.6; }

function hasEye(wounds) {
  for (let i = 0; i < (wounds?.count ?? 0); i++) if (woundIsEye(wounds.at(i).seed)) return true;
  return false;
}

export function eyeLook(S, seed, k = 0.08, out = { x: 0, y: 0 }) {
  out.x = Math.sin(S * 0.9 + seed * 11) * k;
  out.y = -Math.cos(S * 0.7 + seed * 5) * k;
  return out;
}

const mk = (w, h) => { const c = document.createElement("canvas"); c.width = Math.max(1, w); c.height = Math.max(1, h); return c; };

const TILE_CELLS = 16, CELL_PX = 8;
let _tiles = null;
function periodicNoise(x, y, p) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const m = (v) => ((v % p) + p) % p;
  const a = hash2(m(ix), m(iy)), b = hash2(m(ix + 1), m(iy)), c = hash2(m(ix), m(iy + 1)), d = hash2(m(ix + 1), m(iy + 1));
  const ab = a + (b - a) * ux, cd = c + (d - c) * ux;
  return ab + (cd - ab) * uy;
}

function periodicFbm(x, y) {
  let v = 0, a = 0.5, f = 1;
  for (let k = 0; k < 4; k++) { v += a * periodicNoise(x * f + 17 * k, y * f + 17 * k, TILE_CELLS * f); f *= 2; a *= 0.5; }
  return v;
}
function tiles() {
  if (_tiles) return _tiles;
  const n = TILE_CELLS * CELL_PX;
  const grime = mk(n, n), vein = mk(n, n);
  const gg = grime.getContext("2d"), gv = vein.getContext("2d");
  const ig = gg.createImageData(n, n), iv = gv.createImageData(n, n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const px = x / CELL_PX, py = y / CELL_PX, i = (y * n + x) * 4;

      const f = Math.min(1, 0.2 + 0.8 * (0.62 + 0.5 * periodicFbm(px, py)));
      ig.data[i] = ig.data[i + 1] = ig.data[i + 2] = Math.round(f * 255); ig.data[i + 3] = 255;

      const ridge = Math.pow(clamp01(1 - Math.abs(periodicFbm(px * 2 + 4, py * 2 + 4) * 2 - 1)), 10);
      iv.data[i] = 77; iv.data[i + 1] = 10; iv.data[i + 2] = 13; iv.data[i + 3] = Math.round(ridge * 0.55 * 255);
    }
  }
  gg.putImageData(ig, 0, 0);
  gv.putImageData(iv, 0, 0);
  _tiles = { grime, vein, gp: null, vp: null };
  return _tiles;
}

const _perImg = new WeakMap();
function perImg(img) {
  let m = _perImg.get(img);
  if (!m) _perImg.set(img, m = new Map());
  return m;
}
function cap(m) { if (m.size > 12) m.delete(m.keys().next().value); }

function greyOf(img, W, H) {
  const m = perImg(img), k = `g${W}x${H}`;
  let c = m.get(k);
  if (c) return c;
  c = mk(W, H);
  const g = c.getContext("2d", { willReadFrequently: true });
  g.drawImage(img, 0, 0, W, H);
  const id = g.getImageData(0, 0, W, H), d = id.data;
  for (let i = 0; i < d.length; i += 4) {
    const lum = 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2];
    d[i] = lum * 0.95; d[i + 1] = lum * 0.97; d[i + 2] = lum * 0.9;
  }
  g.putImageData(id, 0, 0);
  cap(m); m.set(k, c);
  return c;
}

const DIRS = [];
for (let k = 0; k < 8; k++) DIRS.push([Math.cos(k * Math.PI / 4), Math.sin(k * Math.PI / 4)]);

function rimOf(img, W, H, t) {
  const m = perImg(img), k = `r${W}x${H}@${t.toFixed(2)}`;
  let r = m.get(k);
  if (r) return r;
  const q = Math.ceil(t) + 1, cw = W + 2 * q, ch = H + 2 * q;
  const col = MADNESS.rimColor, css = `rgb(${Math.round(col.r * 255)}, ${Math.round(col.g * 255)}, ${Math.round(col.b * 255)})`;
  const halo = mk(cw, ch), hg = halo.getContext("2d");
  for (const [dx, dy] of DIRS) hg.drawImage(img, q + dx * t, q + dy * t, W, H);
  hg.globalCompositeOperation = "source-in";
  hg.fillStyle = css; hg.fillRect(0, 0, cw, ch);
  const er = mk(cw, ch), eg = er.getContext("2d");
  eg.drawImage(img, q, q, W, H);
  eg.globalCompositeOperation = "destination-in";
  for (const [dx, dy] of DIRS) eg.drawImage(img, q + dx * t, q + dy * t, W, H);
  const edge = mk(cw, ch), dg = edge.getContext("2d");
  dg.drawImage(img, q, q, W, H);
  dg.globalCompositeOperation = "source-in";
  dg.fillStyle = css; dg.fillRect(0, 0, cw, ch);
  dg.globalCompositeOperation = "destination-out";
  dg.drawImage(er, 0, 0);
  r = { halo, edge, q };
  cap(m); m.set(k, r);
  return r;
}

const _out = [], _in = [], _look = { x: 0, y: 0 };
const CARD = "rgb(194, 161, 112)";
const FLESH = "rgb(115, 18, 19)";

function trace(g, pts) {
  g.beginPath();
  g.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
  g.closePath();
}

function drawCell(g, atlas, cell, cu, cv, half, cx, cy, R) {
  const cs = atlas.width / 2, ox = (cell & 1) * cs, oy = (cell >> 1) * (atlas.height / 2), csh = atlas.height / 2;
  const k = 1.25;
  const u0 = Math.max(0.02, cu - half * k), u1 = Math.min(0.98, cu + half * k);
  const v0 = Math.max(0.02, cv - half * k), v1 = Math.min(0.98, cv + half * k);
  if (!(u1 > u0) || !(v1 > v0)) return;
  const toX = (u) => cx + (u - cu) / half * R, toY = (v) => cy + (v - cv) / half * R;

  g.drawImage(atlas, ox + u0 * cs, oy + v0 * csh, (u1 - u0) * cs, (v1 - v0) * csh, toX(u0), toY(v0), toX(u1) - toX(u0), toY(v1) - toY(v0));
}

function drawInside(g, tier, w, cx, cy, R, S, atlas) {
  const box = () => g.fillRect(cx - R * 1.3, cy - R * 1.3, R * 2.6, R * 2.6);
  if (atlas) {
    if (tier < 3) {

      g.fillStyle = FLESH; box();
      drawCell(g, atlas, 1, 0.5 + w.seed * 0.15, 0.5 - frac(w.seed * 3.7) * 0.15, 0.4, cx, cy, R);
      g.fillStyle = "rgba(0,0,0,0.15)"; box();
    } else {
      const eye = woundIsEye(w.seed);
      const look = eye ? eyeLook(S, w.seed, 0.08, _look) : (_look.x = 0, _look.y = 0, _look);
      g.fillStyle = FLESH; box();
      drawCell(g, atlas, eye ? 2 : 3, 0.5 - look.x * 0.5, 0.5 - look.y * 0.5, 0.45, cx, cy, R);
      g.fillStyle = "rgba(0,0,0,0.1)"; box();
    }
    return;
  }

  g.fillStyle = FLESH; box();
  g.fillStyle = "rgba(255,255,255,0.18)";
  g.beginPath(); g.arc(cx - R * 0.25, cy - R * 0.3, R * 0.22, 0, Math.PI * 2); g.fill();
  if (tier < 3) return;
  if (woundIsEye(w.seed)) {
    const look = eyeLook(S, w.seed, 0.12, _look);
    const disc = (x, y, r, c) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
    disc(cx, cy, R * 0.585, "rgb(235, 219, 184)");
    disc(cx + look.x * R, cy + look.y * R, R * 0.275, "rgb(140, 115, 20)");
    disc(cx + look.x * R, cy + look.y * R, R * 0.11, "rgb(5, 3, 3)");
  } else {

    g.fillStyle = "rgba(0,0,0,0.65)"; box();
    g.fillStyle = "rgb(230, 219, 189)";
    const n = 15;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2 + w.seed * 3, a1 = a0 + Math.PI / n;
      g.beginPath();
      g.arc(cx, cy, R * 0.8, a0, a1);
      g.lineTo(cx + Math.cos((a0 + a1) / 2) * R * 0.55, cy + Math.sin((a0 + a1) / 2) * R * 0.55);
      g.closePath();
      g.fill();
    }
  }
}

function drawWounds(g, wounds, tier, P, W, H, S, atlas) {
  for (let i = 0; i < wounds.count; i++) {
    const w = wounds.at(i);
    const cx = P + w.u * W, cy = P + w.v * H, R = w.r * H;
    woundOutline(_out, cx, cy, R, w.seed, 1);
    woundOutline(_in, cx, cy, R, w.seed, 0.84);

    g.save();
    trace(g, _out); g.clip();
    g.globalCompositeOperation = "source-atop";
    if (atlas) { g.fillStyle = CARD; g.fillRect(cx - R * 1.3, cy - R * 1.3, R * 2.6, R * 2.6); drawCell(g, atlas, 0, 0.5, 0.5, 0.25, cx, cy, R); }
    else { g.fillStyle = CARD; g.fillRect(cx - R * 1.3, cy - R * 1.3, R * 2.6, R * 2.6); }
    g.restore();

    g.save();
    if (tier < 2) {
      g.globalCompositeOperation = "destination-out";
      g.fillStyle = "#000";
      trace(g, _in); g.fill();
    } else {
      trace(g, _in); g.clip();
      g.globalCompositeOperation = "source-atop";
      drawInside(g, tier, w, cx, cy, R, S, atlas);
    }
    g.restore();
  }
}

export function madBody(pup, img, key, bw, bh, res, tier) {
  if (typeof document === "undefined" || !img || !(bw > 0) || !(bh > 0) || tier < 1) return null;
  const stain = pup.drawnTier < 2;
  const wounds = pup.wounds, wn = wounds ? wounds.count : 0;
  const rim = rimFor(tier);
  if (!stain && wn === 0 && !(rim > 0)) return null;
  const W = Math.max(4, Math.round(bw * res)), H = Math.max(4, Math.round(bh * res));
  const S = madStep(getStep(), pup.seed);
  const atlas = wn > 0 && tier >= 1 ? getSprite(ATLAS_KEY) : null;
  const st = pup._mad ?? (pup._mad = { a: null, o: null, out: { c: null, pad: 0 } });

  const sKey = stain || (tier >= 3 && hasEye(wounds)) ? S : -1;
  const wv = pup._wvShown ?? (wounds ? wounds.version : 0);
  if (st.img === img && st.W === W && st.H === H && st.tier === tier && st.stain === stain && st.wv === wv
    && st.s === sKey && st.atlas === atlas && st.res === res) return st.out;
  st.builds = (st.builds ?? 0) + 1;
  st.img = img; st.W = W; st.H = H; st.tier = tier; st.stain = stain; st.wv = wv; st.s = sKey; st.atlas = atlas; st.res = res;

  const info = spriteInfo(key);
  const rimPx = rim > 0 ? Math.max(1, MADNESS.rimTexels * W / (info?.sw || img.width || W)) : 0;
  const shiver = stain ? shiverAmp(S) * W : 0;
  const P = Math.ceil(rimPx + Math.abs(shiver)) + 2;
  const cw = W + 2 * P, ch = H + 2 * P;
  const fit = (c) => { if (!c) c = mk(cw + 8, ch + 8); else if (c.width < cw || c.height < ch || c.width > cw + 24 || c.height > ch + 24) { c.width = cw + 8; c.height = ch + 8; } return c; };

  const A = st.a = fit(st.a);
  const ga = A.getContext("2d");
  ga.setTransform(1, 0, 0, 1, 0, 0);
  ga.globalAlpha = 1;
  ga.globalCompositeOperation = "source-over";
  ga.clearRect(0, 0, A.width, A.height);
  ga.drawImage(img, P, P, W, H);
  if (stain) {
    ga.globalCompositeOperation = "source-atop";
    ga.globalAlpha = 0.45;
    ga.drawImage(greyOf(img, W, H), P, P);
    ga.globalAlpha = 1;
    const t = tiles();
    t.gp ??= ga.createPattern(t.grime, "repeat");
    t.vp ??= ga.createPattern(t.vein, "repeat");
    const off = S * 0.013 * CELL_PX;
    const sx = W / (7 * CELL_PX), sy = H / (7 * CELL_PX);
    const mtx = new DOMMatrix([sx, 0, 0, sy, P - off * sx, P - off * sy]);
    t.gp.setTransform(mtx); t.vp.setTransform(mtx);
    ga.globalCompositeOperation = "multiply";
    ga.fillStyle = t.gp; ga.fillRect(0, 0, cw, ch);
    ga.globalCompositeOperation = "destination-in";
    ga.drawImage(img, P, P, W, H);
    ga.globalCompositeOperation = "source-atop";
    ga.fillStyle = t.vp; ga.fillRect(0, 0, cw, ch);
    ga.globalCompositeOperation = "source-over";
  }
  if (wn > 0) drawWounds(ga, wounds, tier, P, W, H, S, atlas);
  ga.globalCompositeOperation = "source-over";

  const O = st.o = fit(st.o);
  const go = O.getContext("2d");
  go.setTransform(1, 0, 0, 1, 0, 0);
  go.globalAlpha = 1;
  go.globalCompositeOperation = "source-over";
  go.clearRect(0, 0, O.width, O.height);
  const rl = rim > 0 ? rimOf(img, W, H, rimPx) : null;
  if (rl) { go.globalAlpha = clamp01(rim); go.drawImage(rl.halo, P - rl.q, P - rl.q); go.globalAlpha = 1; }
  if (shiver !== 0) {
    const n = 10;
    for (let j = 0; j < n; j++) {
      const y0 = Math.round(j * ch / n), y1 = Math.round((j + 1) * ch / n);
      if (y1 <= y0) continue;
      const v = ((y0 + y1) / 2 - P) / H;
      const dx = Math.round(Math.sin((1 - v) * 9 + S * 1.7) * shiver * 4) / 4;
      go.drawImage(A, 0, y0, cw, y1 - y0, dx, y0, cw, y1 - y0);
    }
  } else go.drawImage(A, 0, 0, cw, ch, 0, 0, cw, ch);
  if (rl) { go.globalAlpha = clamp01(rim * 0.35); go.drawImage(rl.edge, P - rl.q, P - rl.q); go.globalAlpha = 1; }

  st.out.c = O; st.out.pad = P / res; st.out.cw = cw; st.out.ch = ch;
  return st.out;
}
