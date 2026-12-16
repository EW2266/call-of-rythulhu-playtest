import { getSprite, spriteCount } from "../core/sprite.js";
import { RoomKind } from "./room.js";
import { STAGE_LOOK } from "../data/stageLook.js";
import { softwareRaster } from "../core/postFx.js";
import { getStageArt, DEFAULT_STAGE_ART } from "./runStages.js";
import { roomBorder, paintTornEdge, pieceBox, drawPiece, borderArtState } from "./border.js";

export const VIEW_W = 960;
export const VIEW_H = 540;

export const ROOM_W = 800;
export const ROOM_H = 420;

export const RIM = 30;

export const USE_PROSCENIUM = false;

const DOOR_STYLE = {
  [RoomKind.Plaza]:    { paper: "#e7d6a6", edge: "#7a5c2c", glow: "150, 116, 54",
                         posts: "scallop", emblem: "house" },
  [RoomKind.Treasure]: { paper: "#dfb03a", edge: "#7e560e", glow: "150, 104, 20",
                         posts: "step",    emblem: "chest" },
  [RoomKind.Boss]:     { paper: "#8d2a24", edge: "#340c0a", glow: "128, 20, 16",
                         posts: "torn",    emblem: "eye" },

  [RoomKind.Shop]:     { paper: "#a9cf8e", edge: "#34521f", glow: "70, 120, 40",
                         posts: "scallop", emblem: "coin" },
  [RoomKind.Altar]:    { paper: "#b9a6e2", edge: "#3b2c6a", glow: "90, 60, 150",
                         posts: "step",    emblem: "diamond" },

  [RoomKind.Combat]:   { paper: null,      edge: "#4a3620", glow: null,
                         posts: "flat",    emblem: null },
};

const FLOOR_TINT = {
  [RoomKind.Plaza]:    "#a9b2dc",
  [RoomKind.Combat]:   "#b4b6c6",
  [RoomKind.Treasure]: "#c8bfa2",
  [RoomKind.Boss]:     "#bd7a80",
  [RoomKind.Shop]:     "#b3c8a2",
  [RoomKind.Altar]:    "#b2a9cf",
};

export function playRect(room) {
  return {
    x: Math.round((VIEW_W - room.w) / 2),
    y: Math.round((VIEW_H - room.h) / 2),
    w: room.w,
    h: room.h,
  };
}

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function tilePaper(g, w, h, key) {
  const paper = getSprite(key) ?? getSprite(DEFAULT_STAGE_ART.floorPaper);
  if (!paper) { g.fillStyle = "#161e34"; g.fillRect(0, 0, w, h); return; }
  const t = 256;
  for (let y = 0; y < h; y += t) {
    for (let x = 0; x < w; x += t) {

      const fx = (x / t) % 2 ? -1 : 1;
      const fy = (y / t) % 2 ? -1 : 1;
      g.save();
      g.translate(x + (fx < 0 ? t : 0), y + (fy < 0 ? t : 0));
      g.scale(fx, fy);
      g.drawImage(paper, 0, 0, t, t);
      g.restore();
    }
  }
}

function drawSlabs(g, w, h, rnd) {
  g.strokeStyle = "rgba(214, 222, 238, 0.19)";
  g.lineWidth = 3;

  g.lineJoin = "miter";
  g.miterLimit = 4;
  const cw = 168, ch = 148;
  for (let row = -1; row * ch < h + ch; row++) {
    const off = (row % 2 ? cw * 0.5 : 0);
    for (let col = -1; col * cw < w + cw; col++) {
      const x = col * cw + off + (rnd() - 0.5) * 12;
      const y = row * ch + (rnd() - 0.5) * 12;
      const q = [[x + 7, y + 7], [x + cw - 7, y + 7], [x + cw - 7, y + ch - 7], [x + 7, y + ch - 7]];
      g.beginPath();
      q.forEach(([px, py], i) => {
        const jx = px + (rnd() - 0.5) * 14, jy = py + (rnd() - 0.5) * 14;
        if (i === 0) g.moveTo(jx, jy); else g.lineTo(jx, jy);
      });
      g.closePath();
      g.stroke();
    }
  }

  g.strokeStyle = "rgba(214, 222, 238, 0.13)";
  g.lineWidth = 2;
  for (let i = 0; i < 6; i++) {
    let px = 40 + rnd() * (w - 80), py = 40 + rnd() * (h - 80);
    g.beginPath();
    g.moveTo(px, py);
    for (let s = 0; s < 4; s++) {
      px += (rnd() - 0.5) * 92;
      py += (rnd() - 0.5) * 60;
      g.lineTo(px, py);
    }
    g.stroke();
  }
}

function drawBossRing(g, w, h, rnd) {
  g.lineJoin = "miter";
  g.miterLimit = 4;
  for (const [radius, alpha, width] of [[0.44, 0.22, 5], [0.30, 0.15, 3], [0.16, 0.11, 3]]) {
    g.strokeStyle = `rgba(238, 214, 214, ${alpha})`;
    g.lineWidth = width;
    g.beginPath();
    const steps = 44;
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const r = Math.min(w, h) * radius + (rnd() - 0.5) * 9;
      const px = w / 2 + Math.cos(a) * r * 1.3;
      const py = h / 2 + Math.sin(a) * r;
      if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
    }
    g.closePath();
    g.stroke();
  }

  g.strokeStyle = "rgba(238, 214, 214, 0.14)";
  g.lineWidth = 3;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    g.beginPath();
    g.moveTo(w / 2 + Math.cos(a) * Math.min(w, h) * 0.17 * 1.3,
             h / 2 + Math.sin(a) * Math.min(w, h) * 0.17);
    g.lineTo(w / 2 + Math.cos(a) * Math.min(w, h) * 0.44 * 1.3,
             h / 2 + Math.sin(a) * Math.min(w, h) * 0.44);
    g.stroke();
  }
}

function buildFloor(room) {
  const c = document.createElement("canvas");
  c.width = room.w;
  c.height = room.h;
  const g = c.getContext("2d");
  if (!g) return null;

  const art = getStageArt();
  tilePaper(g, room.w, room.h, art.floorPaper);

  g.globalCompositeOperation = "multiply";
  g.fillStyle = FLOOR_TINT[room.kind] ?? FLOOR_TINT[RoomKind.Combat];
  g.fillRect(0, 0, room.w, room.h);
  const ft = art.floorTint;
  if (ft && (ft.r < 1 || ft.g < 1 || ft.b < 1)) {
    g.fillStyle = `rgb(${Math.round(ft.r * 255)}, ${Math.round(ft.g * 255)}, ${Math.round(ft.b * 255)})`;
    g.fillRect(0, 0, room.w, room.h);
  }
  g.globalCompositeOperation = "source-over";

  const fw = art.floorWash;
  if (fw && fw.a > 0) {
    g.fillStyle = `rgba(${Math.round(fw.r * 255)}, ${Math.round(fw.g * 255)}, ${Math.round(fw.b * 255)}, ${fw.a})`;
    g.fillRect(0, 0, room.w, room.h);
  }

  const rnd = mulberry32(hashStr(`${room.id}:${room.kind}`));
  if (room.kind === RoomKind.Boss) drawBossRing(g, room.w, room.h, rnd);
  else drawSlabs(g, room.w, room.h, rnd);

  drawWallShadow(g, room);

  return c;
}

export function drawFloor(ctx, room) {
  if (room._floorCanvas === undefined) room._floorCanvas = buildFloor(room);
  if (room._floorCanvas) {
    ctx.drawImage(room._floorCanvas, 0, 0);
  } else {
    ctx.fillStyle = "#161e34";
    ctx.fillRect(0, 0, room.w, room.h);
    drawWallShadow(ctx, room);
  }
}

export function drawWallShadow(ctx, room) {
  const dx = 40, dy = 34;

  const edges = [
    [[0, 0], [0, dy], [0, 0, room.w, dy]],
    [[0, room.h], [0, room.h - dy], [0, room.h - dy, room.w, dy]],
    [[0, 0], [dx, 0], [0, 0, dx, room.h]],
    [[room.w, 0], [room.w - dx, 0], [room.w - dx, 0, dx, room.h]],
  ];
  ctx.save();
  for (const [[sx, sy], [ex, ey], [rx, ry, rw, rh]] of edges) {
    const grad = ctx.createLinearGradient(sx, sy, ex, ey);
    grad.addColorStop(0, "rgba(0, 0, 0, 0.55)");
    grad.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(rx, ry, rw, rh);
  }
  ctx.restore();
}

export function drawDoorGlow(ctx, room) {
  if (!room.cleared) return;
  const REACH = 130;
  ctx.save();

  ctx.globalCompositeOperation = "lighter";
  for (const d of room.doors) {
    const style = DOOR_STYLE[d.toKind];
    if (!style?.glow) continue;
    const cx = d.side === "west" ? 0 : d.side === "east" ? room.w : d.x + d.w / 2;
    const cy = d.side === "north" ? 0 : d.side === "south" ? room.h : d.y + d.h / 2;
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, REACH);
    grad.addColorStop(0, `rgb(${style.glow})`);
    grad.addColorStop(0.4, `rgba(${style.glow}, 0.5)`);
    grad.addColorStop(1, `rgba(${style.glow}, 0)`);
    ctx.fillStyle = grad;
    ctx.fillRect(cx - REACH, cy - REACH, REACH * 2, REACH * 2);
  }
  ctx.restore();

  for (const d of room.doors) {
    if (d.toKind === RoomKind.Plaza) drawWelcomeMat(ctx, room, d);
  }
}

function drawWelcomeMat(ctx, room, d) {
  const LONG = 78, SHORT = 44, INSET = 16;
  const vertical = d.side === "east" || d.side === "west";
  const cx = vertical
    ? (d.side === "west" ? INSET + SHORT / 2 : room.w - INSET - SHORT / 2)
    : d.x + d.w / 2;
  const cy = vertical
    ? d.y + d.h / 2
    : (d.side === "north" ? INSET + SHORT / 2 : room.h - INSET - SHORT / 2);
  const w = vertical ? SHORT : LONG;
  const h = vertical ? LONG : SHORT;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(0.03);
  ctx.fillStyle = "rgba(196, 154, 92, 0.85)";
  ctx.fillRect(-w / 2, -h / 2, w, h);
  ctx.strokeStyle = "rgba(60, 40, 20, 0.7)";
  ctx.lineWidth = 2;
  ctx.strokeRect(-w / 2, -h / 2, w, h);

  ctx.strokeStyle = "rgba(80, 56, 30, 0.5)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let i = -w / 2 + 8; i < w / 2 - 4; i += 9) {
    ctx.moveTo(i, -h / 2 + 6);
    ctx.lineTo(i, h / 2 - 6);
  }
  ctx.stroke();
  ctx.restore();
}

let _pat = null;

function tinted(img, size, tint, rotate = false) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  if (!g) return null;
  if (rotate) {
    g.translate(size / 2, size / 2);
    g.rotate(Math.PI / 2);
    g.translate(-size / 2, -size / 2);
  }
  g.drawImage(img, 0, 0, size, size);
  g.globalCompositeOperation = "multiply";
  g.fillStyle = tint;
  g.fillRect(0, 0, size, size);
  return c;
}

function patterns(ctx) {
  if (_pat) return _pat;
  const card = getSprite("env_wall_cardboard");
  const box = getSprite("env_box");
  if (!card || !box) return null;

  const flap = document.createElement("canvas");
  flap.width = flap.height = 200;
  const fg = flap.getContext("2d");
  if (!fg) return null;

  fg.drawImage(box, 0, 560, 160, 320, 0, 0, 200, 200);
  fg.globalCompositeOperation = "multiply";
  fg.fillStyle = "#efeade";
  fg.fillRect(0, 0, 200, 200);

  const rimH = tinted(card, 92, "#786552", false);
  const rimV = tinted(card, 92, "#6e5c4a", true);
  if (!rimH || !rimV) return null;

  _pat = {
    flap: ctx.createPattern(flap, "repeat"),
    rimH: ctx.createPattern(rimH, "repeat"),
    rimV: ctx.createPattern(rimV, "repeat"),
  };
  return _pat;
}

export function drawBoxFrame(ctx, room) {
  paintBoxFrame(ctx, room);
}

let _bd = null;
let _bdKey = "";

const BD_MARGIN = 16;

function restFrame(g, camera, sx, sy) {
  const W = camera.viewW, H = camera.viewH, k0 = camera.restK, lift = camera.viewLiftPx ?? 0;
  g.translate(-sx, -sy);
  if (k0 !== 1 || lift) { g.translate(W / 2, H / 2); g.scale(k0, k0); g.translate(-W / 2, -H / 2 + lift); }
}

function blitRest(ctx, camera, c, sx, sy, bg = null) {
  const W = camera.viewW, H = camera.viewH, k0 = camera.restK, lift = camera.viewLiftPx ?? 0;
  const ox = camera.ox, oy = camera.oy + lift;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (camera.atRestScale) {

    ctx.drawImage(c, sx - Math.round(camera.k * ox), sy - Math.round(camera.k * oy));
  } else {
    const r = camera.k / k0, cx = W / 2, cy = H / 2;
    if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H); }
    ctx.translate(cx - camera.k * ox, cy - camera.k * oy);
    ctx.scale(r, r);
    ctx.translate(-cx, -cy);

    if (softwareRaster()) ctx.imageSmoothingEnabled = false;
    ctx.drawImage(c, sx, sy);
  }
  ctx.restore();
}

const cssRgb = (c) => `rgb(${Math.round(c.r * 255)}, ${Math.round(c.g * 255)}, ${Math.round(c.b * 255)})`;

export function drawStageBackdrop(ctx, room, camera, extra = null) {
  if (typeof document === "undefined") return;
  const W = camera.viewW, H = camera.viewH, M = BD_MARGIN;
  const k0 = camera.restK, lift = camera.viewLiftPx ?? 0;
  const rx = Math.round(camera.x), ry = Math.round(camera.y);
  const art = getStageArt();
  const border = roomBorder(room, art);
  const bg = border ? cssRgb(border.ground) : "#0a0814";
  const key = `${room.id}|${room.cleared ? 1 : 0}|${room.cleared ? (room._doorOpen ?? 1) : 0}|${rx},${ry}|${k0}|${lift}|${spriteCount()}|${_pat ? 1 : 0}|${room._floorCanvas ? 1 : 0}|${border ? art.borderTall[0] : "-"}`;
  if (!_bd) { _bd = document.createElement("canvas"); _bd.width = W + 2 * M; _bd.height = H + 2 * M; }
  if (_bdKey !== key || _bd._room !== room) {
    const g = _bd.getContext("2d");
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = bg;
    g.fillRect(0, 0, W + 2 * M, H + 2 * M);
    g.save();
    restFrame(g, camera, -M, -M);
    g.save();
    g.translate(-rx, -ry);
    drawFloor(g, room);
    drawDoorGlow(g, room);
    if (border) {

      g.fillStyle = bg;
      g.beginPath();
      g.rect(-400, -400, room.w + 800, room.h + 800);
      g.rect(0, 0, room.w, room.h);
      g.fill("evenodd");
      g.drawImage(tornLayer(room, border), -TORN_PAD, -TORN_PAD);
    }
    g.restore();
    if (border) drawDoors(g, room, playRect(room), "back");
    else drawBoxFrame(g, room);
    if (extra) extra(g);
    g.restore();
    if (border) {
      const back = borderLayer(_back, room, border, border.back, camera, "back");
      if (back.canvas) g.drawImage(back.canvas, back.sx + M, back.sy + M);
    }
    _bdKey = key;
    _bd._room = room;
  }
  blitRest(ctx, camera, _bd, -M, -M, bg);
}

const TORN_PAD = 4;
let _torn = null;
function tornLayer(room, border) {
  if (_torn && _torn._room === room && _torn._border === border) return _torn;
  const c = _torn ?? document.createElement("canvas");
  c.width = room.w + 2 * TORN_PAD; c.height = room.h + 2 * TORN_PAD;
  const g = c.getContext("2d");
  if (g) {
    g.setTransform(1, 0, 0, 1, TORN_PAD, TORN_PAD);
    paintTornEdge(g, border.torn, border.ground);
  }
  c._room = room; c._border = border;
  return (_torn = c);
}

const _back = { key: "", canvas: null, sx: 0, sy: 0 };
const _front = [];
const _inner = [];
function borderLayer(L, room, border, looks, camera, name) {
  const k0 = camera.restK, lift = camera.viewLiftPx ?? 0;
  const rx = Math.round(camera.x), ry = Math.round(camera.y);
  const key = `${name}|${room.id}|${rx},${ry}|${k0}|${lift}|${borderArtState(border.art)}|${border.art.borderTall[0]}`;
  if (L.key === key && L._border === border) return L;
  L.key = key; L._border = border;
  if (!looks.length) { L.canvas = null; return L; }

  const W = camera.viewW, H = camera.viewH, cx = W / 2, cy = H / 2;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const l of looks) {
    const b = pieceBox(l);
    x0 = Math.min(x0, b.x0); y0 = Math.min(y0, b.y0); x1 = Math.max(x1, b.x1); y1 = Math.max(y1, b.y1);
  }
  const toS = (x, y) => [cx + k0 * (x - rx - cx), cy + k0 * (y - ry - cy + lift)];
  const [a0, b0] = toS(x0, y0), [a1, b1] = toS(x1, y1);

  const sx = Math.max(-BD_MARGIN, Math.floor(a0) - 1), sy = Math.max(-BD_MARGIN, Math.floor(b0) - 1);
  const ex = Math.min(W + BD_MARGIN, Math.ceil(a1) + 1), ey = Math.min(H + BD_MARGIN, Math.ceil(b1) + 1);
  if (ex <= sx || ey <= sy) { L.canvas = null; return L; }
  const c = L.canvas ?? document.createElement("canvas");
  c.width = ex - sx; c.height = ey - sy;
  const g = c.getContext("2d");
  if (!g) { L.canvas = null; return L; }
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, c.width, c.height);
  restFrame(g, camera, sx, sy);
  g.translate(-rx, -ry);
  for (const l of looks) drawPiece(g, l);
  L.canvas = c; L.sx = sx; L.sy = sy;
  return L;
}

export function drawBorderFront(ctx, room, camera) {
  drawGroups(ctx, room, camera, "front", _front);
}

const _layers = (n) => Array.from({ length: n }, () => ({ key: "", canvas: null, sx: 0, sy: 0 }));
function drawGroups(ctx, room, camera, name, pool) {
  if (typeof document === "undefined") return;
  const border = roomBorder(room, getStageArt());
  const groups = border?.[name + "Groups"];
  if (!groups) return;
  while (pool.length < groups.length) pool.push(..._layers(1));
  for (let i = 0; i < groups.length; i++) {
    const L = borderLayer(pool[i], room, border, groups[i], camera, name + i);
    if (L.canvas) blitRest(ctx, camera, L.canvas, L.sx, L.sy);
  }
}

export function drawBorderInner(ctx, room, camera) {
  drawGroups(ctx, room, camera, "inner", _inner);
}

export function pushBorderLive(list, room, camera) {
  const border = roomBorder(room, getStageArt());
  if (border) border.live.push(list, list.length, camera.k > 0 ? camera.restK / camera.k : 1, borderArtState(border.art));
}

const FLAP_OUT = 200;

function paintBoxFrame(ctx, room) {
  const r = playRect(room);
  const p = patterns(ctx);

  ctx.save();

  ctx.beginPath();

  ctx.rect(-FLAP_OUT, -FLAP_OUT, VIEW_W + 2 * FLAP_OUT, VIEW_H + 2 * FLAP_OUT);
  ctx.rect(r.x, r.y, r.w, r.h);
  ctx.clip("evenodd");
  ctx.fillStyle = p ? p.flap : "#c2a882";
  ctx.fillRect(-FLAP_OUT, -FLAP_OUT, VIEW_W + 2 * FLAP_OUT, VIEW_H + 2 * FLAP_OUT);

  ctx.strokeStyle = "rgba(126, 100, 68, 0.45)";
  ctx.lineWidth = 3;
  const corners = [
    [r.x - RIM, r.y - RIM, 0, 0],
    [r.x + r.w + RIM, r.y - RIM, VIEW_W, 0],
    [r.x - RIM, r.y + r.h + RIM, 0, VIEW_H],
    [r.x + r.w + RIM, r.y + r.h + RIM, VIEW_W, VIEW_H],
  ];
  for (const [x0, y0, x1, y1] of corners) {
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0 + (x1 - x0) * 3, y0 + (y1 - y0) * 3); ctx.stroke();
  }
  ctx.restore();

  ctx.save();
  ctx.fillStyle = p ? p.rimH : "#8a7048";
  ctx.fillRect(r.x - RIM, r.y - RIM, r.w + RIM * 2, RIM);
  ctx.fillRect(r.x - RIM, r.y + r.h, r.w + RIM * 2, RIM);
  ctx.fillStyle = p ? p.rimV : "#7d6540";
  ctx.fillRect(r.x - RIM, r.y, RIM, r.h);
  ctx.fillRect(r.x + r.w, r.y, RIM, r.h);
  ctx.restore();

  drawDoors(ctx, room, r, "back");

  ctx.strokeStyle = "rgba(46, 34, 22, 0.85)";
  ctx.lineWidth = 3;
  ctx.strokeRect(r.x - 1.5, r.y - 1.5, r.w + 3, r.h + 3);
  ctx.strokeStyle = "rgba(238, 226, 204, 0.35)";
  ctx.lineWidth = 2;
  ctx.strokeRect(r.x - RIM, r.y - RIM, r.w + RIM * 2, r.h + RIM * 2);
}

const POST_T = 14;
const LINTEL = 13;
const SILL = 7;
const DOOR_OUT = 12;

function drawDoors(ctx, room, r, layer) {

  const openT = room.cleared ? (room._doorOpen ?? 1) : 0;

  for (const d of room.doors) {
    const L = d.side === "north" || d.side === "south" ? d.w : d.h;

    const D = RIM + DOOR_OUT;
    let ox, oy, angle;
    if (d.side === "north")      { ox = r.x + d.x + d.w / 2; oy = r.y - RIM - DOOR_OUT;       angle = 0; }
    else if (d.side === "south") { ox = r.x + d.x + d.w / 2; oy = r.y + r.h + RIM + DOOR_OUT; angle = Math.PI; }
    else if (d.side === "west")  { ox = r.x - RIM - DOOR_OUT;       oy = r.y + d.y + d.h / 2; angle = -Math.PI / 2; }
    else                         { ox = r.x + r.w + RIM + DOOR_OUT; oy = r.y + d.y + d.h / 2; angle = Math.PI / 2; }

    const style = DOOR_STYLE[d.toKind] ?? DOOR_STYLE[RoomKind.Combat];
    ctx.save();
    ctx.translate(ox, oy);
    ctx.rotate(angle);
    drawDoorway(ctx, L, D, style, openT, d.side, layer);
    ctx.restore();
  }
}

export function drawDoorFronts(ctx, room) {
  drawDoors(ctx, room, playRect(room), "front");
}

const FLAP_AVERAGE = [0x93, 0x76, 0x5c];
const rgba = (c) => `rgba(${Math.round(c.r * 255)}, ${Math.round(c.g * 255)}, ${Math.round(c.b * 255)}, ${c.a})`;
const _paperCache = new Map();
function doorPaper(style) {
  const key = style.paper ?? "kraft";
  let out = _paperCache.get(key);
  if (out) return out;
  if (!style.paper) out = `rgb(${FLAP_AVERAGE.join(", ")})`;
  else {
    const mix = STAGE_LOOK.doorKraftMix;
    const hex = style.paper;
    const ch = (i) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
    const m = (i) => Math.round(ch(i) * (1 + (FLAP_AVERAGE[i] / 255 - 1) * mix));
    out = `rgb(${m(0)}, ${m(1)}, ${m(2)})`;
  }
  _paperCache.set(key, out);
  return out;
}

function drawDoorway(ctx, L, D, style, openT, side, layer) {
  const half = L / 2;
  const paper = doorPaper(style);
  const back = layer !== "front";
  const look = STAGE_LOOK;
  const piece = (x, y, w, h) => {
    ctx.fillStyle = paper;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = style.edge;
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);
  };

  if (back) {

    ctx.fillStyle = `rgba(0, 0, 0, ${look.doorFrameShadowAlpha})`;
    ctx.fillRect(-half - POST_T + 3, -LINTEL + 4, L + POST_T * 2, D + LINTEL);

    ctx.fillStyle = "#0c0a09";
    ctx.fillRect(-half, 0, L, D);
    const void_ = ctx.createLinearGradient(0, 0, 0, D);
    void_.addColorStop(0, "rgba(0, 0, 0, 0.92)");
    void_.addColorStop(1, "rgba(60, 48, 36, 0.22)");
    ctx.fillStyle = void_;
    ctx.fillRect(-half, 0, L, D);

    const leaf = half * (1 - openT);
    if (leaf > 0.5) {
      for (const dir of [-1, 1]) {
        const x = dir < 0 ? -half : half - leaf;
        piece(x, 0, leaf, D);

        if (!style.emblem) {
          ctx.strokeStyle = rgba(look.doorHatch);
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          for (let i = x + 8; i < x + leaf - 3; i += 13) { ctx.moveTo(i, 3); ctx.lineTo(i, D - 3); }
          ctx.stroke();
        }
      }

      if (style.emblem) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - openT * 2.2);
        drawEmblem(ctx, style.emblem, 0, D * 0.5, look.doorEmblemPx, rgba(look.doorEmblemInk));
        ctx.restore();
      }

      ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
      ctx.fillRect(-half, D - 4, L, 4);
    }
  }

  for (const dir of [-1, 1]) {
    const behind = (side === "west" && dir > 0) || (side === "east" && dir < 0);
    if (behind !== back) continue;
    const x = dir < 0 ? -half - POST_T : half;
    piece(x, -LINTEL, POST_T, D + LINTEL);
    ctx.fillStyle = paper;
    drawPostSilhouette(ctx, style.posts, dir < 0 ? x : x + POST_T, -LINTEL, D + LINTEL, dir, style.edge);
  }

  if (!back) piece(-half - POST_T, -LINTEL, L + POST_T * 2, LINTEL);

  if ((side === "south") !== back) piece(-half - POST_T, D - SILL, L + POST_T * 2, SILL);

  if (!back) {
    for (const dir of [-1, 1]) {
      ctx.save();
      ctx.translate(dir * (half + POST_T / 2), -LINTEL + 2);
      ctx.rotate(dir * 0.5);
      ctx.fillStyle = "rgba(222, 206, 168, 0.9)";
      ctx.fillRect(-13, -5, 26, 10);
      ctx.strokeStyle = "rgba(160, 142, 108, 0.8)";
      ctx.lineWidth = 1;
      ctx.strokeRect(-13, -5, 26, 10);
      ctx.restore();
    }
  }
}

function drawPostSilhouette(ctx, kind, edgeX, y0, len, dir, edge) {
  if (kind === "flat") return;
  ctx.save();
  ctx.lineWidth = 2;
  ctx.strokeStyle = edge;
  if (kind === "step") {

    for (let i = 0; i < 3; i++) {
      const y = y0 + len * (0.22 + i * 0.26);
      ctx.beginPath();
      ctx.rect(dir < 0 ? edgeX - 8 : edgeX, y, 8, 13);
      ctx.fill();
      ctx.stroke();
    }
  } else if (kind === "scallop") {

    for (let i = 0; i < 4; i++) {
      const y = y0 + len * (0.16 + i * 0.22);
      ctx.beginPath();
      ctx.arc(edgeX, y, 7, dir < 0 ? Math.PI / 2 : -Math.PI / 2,
              dir < 0 ? -Math.PI / 2 : Math.PI / 2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  } else if (kind === "torn") {

    ctx.beginPath();
    ctx.moveTo(edgeX, y0);
    const teeth = 8;
    for (let i = 0; i <= teeth; i++) {
      const y = y0 + (len * i) / teeth;
      ctx.lineTo(edgeX + (i % 2 ? dir * 10 : 0), y);
    }
    ctx.lineTo(edgeX, y0 + len);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

function drawEmblem(ctx, kind, cx, cy, s, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 3;
  ctx.lineJoin = "miter";
  ctx.miterLimit = 4;
  if (kind === "house") {
    ctx.beginPath();
    ctx.moveTo(cx - s, cy + s * 0.25);
    ctx.lineTo(cx, cy - s * 0.75);
    ctx.lineTo(cx + s, cy + s * 0.25);
    ctx.stroke();
    ctx.strokeRect(cx - s * 0.66, cy + s * 0.25, s * 1.32, s * 0.7);
  } else if (kind === "chest") {
    ctx.strokeRect(cx - s, cy - s * 0.6, s * 2, s * 1.2);
    ctx.beginPath();
    ctx.moveTo(cx - s, cy - s * 0.1);
    ctx.lineTo(cx + s, cy - s * 0.1);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy + s * 0.35, s * 0.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === "coin") {

    ctx.beginPath();
    ctx.arc(cx, cy, s, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(cx + s * 0.4, cy - s * 0.45);
    ctx.lineTo(cx - s * 0.35, cy - s * 0.45);
    ctx.lineTo(cx - s * 0.35, cy);
    ctx.lineTo(cx + s * 0.35, cy);
    ctx.lineTo(cx + s * 0.35, cy + s * 0.45);
    ctx.lineTo(cx - s * 0.4, cy + s * 0.45);
    ctx.moveTo(cx, cy - s * 0.7);
    ctx.lineTo(cx, cy + s * 0.7);
    ctx.stroke();
  } else if (kind === "diamond") {

    for (const [ky, kx, w] of [[1, 0.7, 3], [0.45, 0.3, 2]]) {
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(cx, cy - s * ky);
      ctx.lineTo(cx + s * kx, cy);
      ctx.lineTo(cx, cy + s * ky);
      ctx.lineTo(cx - s * kx, cy);
      ctx.closePath();
      ctx.stroke();
    }
  } else if (kind === "eye") {

    ctx.beginPath();
    ctx.ellipse(cx, cy, s * 1.15, s * 0.72, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.32, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i <= 6; i++) {
      const x = cx - s + (s * 2 * i) / 6;
      ctx.lineTo(x, cy + s * 0.72 + (i % 2 ? 5 : 0));
    }
    ctx.stroke();
  }
  ctx.restore();
}
