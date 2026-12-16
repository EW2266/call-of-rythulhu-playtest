import { getSprite } from "../core/sprite.js";
import { getMouseScreen } from "../core/input.js";
import * as Ink from "../core/ink.js";
import { stageHash } from "../core/stageLook.js";
import { UI_SPRITE_BORDERS } from "../data/uiBorders.js";

export function hoverSelect(overlay) {
  const m = getMouseScreen();
  const lx = overlay._lastMouseX, ly = overlay._lastMouseY;
  if (lx !== undefined && Math.hypot(m.x - lx, m.y - ly) < 4) return;
  overlay._lastMouseX = m.x;
  overlay._lastMouseY = m.y;
  const rects = overlay._rowRects ?? [];
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i];
    if (m.x >= r.x && m.x <= r.x + r.w && m.y >= r.y && m.y <= r.y + r.h) {
      overlay.selected = r.index ?? i;
      return;
    }
  }
}

export function anchorHover(overlay) {
  const m = getMouseScreen();
  overlay._lastMouseX = m.x;
  overlay._lastMouseY = m.y;
}

export const INK = "#241505";
export const INK_SOFT = "#5a4630";
export const INK_SEL = "#a82818";

const innerBoxCache = new Map();
function opaqueInnerBox(key, img) {
  let b = innerBoxCache.get(key);
  if (b) return b;

  const sc = Math.max(1, Math.floor(Math.max(img.width, img.height) / 200));
  const W = Math.max(1, Math.floor(img.width / sc));
  const H = Math.max(1, Math.floor(img.height / sc));
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const cx = c.getContext("2d", { willReadFrequently: true });
  cx.drawImage(img, 0, 0, W, H);
  const d = cx.getImageData(0, 0, W, H).data;

  const heights = new Int32Array(W);
  let best = { area: 0, x: 0, y: 0, w: W, h: H };
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++)
      heights[x] = d[(y * W + x) * 4 + 3] > 100 ? heights[x] + 1 : 0;

    const stack = [];
    for (let x = 0; x <= W; x++) {
      const hh = x < W ? heights[x] : 0;
      let start = x;
      while (stack.length && stack[stack.length - 1][1] > hh) {
        const [sx, sh] = stack.pop();
        const area = sh * (x - sx);
        if (area > best.area) best = { area, x: sx, y: y - sh + 1, w: x - sx, h: sh };
        start = sx;
      }
      stack.push([start, hh]);
    }
  }
  b = best.area > 0
    ? { x: best.x * sc, y: best.y * sc, w: best.w * sc, h: best.h * sc }
    : { x: 0, y: 0, w: img.width, h: img.height };
  innerBoxCache.set(key, b);
  return b;
}

function drawStretched(ctx, key, x, y, w, h) {
  const img = getSprite(key);
  if (!img) return false;
  const b = opaqueInnerBox(key, img);

  const sx = w / b.w, sy = h / b.h;
  ctx.drawImage(img, x - b.x * sx, y - b.y * sy, img.width * sx, img.height * sy);
  return true;
}

const CARD_KEYS = ["ui_panel_card", "ui_panel_card_2", "ui_panel_card_3"];

export function drawPanel(ctx, x, y, w, h, style = "card", seed) {
  let key;
  let flip = false;
  if (style === "paper") {
    key = "ui_panel_paper";
  } else {
    const s = Math.abs(Math.floor(seed ?? (w * 7 + h * 13)));
    key = CARD_KEYS[s % CARD_KEYS.length];
    if (!getSprite(key)) key = CARD_KEYS[0];

    flip = s % 2 === 1;
  }
  if (flip) {
    ctx.save();
    ctx.translate(x + w / 2, 0);
    ctx.scale(-1, 1);
    ctx.translate(-(x + w / 2), 0);
  }
  const ok = drawStretched(ctx, key, x, y, w, h);
  if (flip) ctx.restore();
  if (!ok) {
    ctx.fillStyle = "rgba(24, 20, 32, 0.95)";
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = "#555";
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);
  }
}

export function drawTapeLabel(ctx, cx, cy, w, h = 24) {
  if (!drawStretched(ctx, "ui_tape_label", cx - w / 2, cy - h / 2, w, h)) {
    ctx.fillStyle = "rgba(222, 210, 180, 0.9)";
    ctx.fillRect(cx - w / 2, cy - h / 2, w, h);
  }
}

export function gaugeWindow(sh, b, x, y, w, h) {
  const m = sh / Math.max(1, h);
  return { x: x + b.left / m, y: y + b.top / m, w: Math.max(0, w - (b.left + b.right) / m), h: Math.max(0, h - (b.bottom + b.top) / m) };
}

const _gaugeCache = new Map();
const _hatchLevels = [[], [], [], []];

export function drawGauge(ctx, x, y, w, h, ratio, color) {
  const r = Math.max(0, Math.min(1, ratio));
  const img = getSprite("ui_bar_frame");
  if (img) {
    const b = UI_SPRITE_BORDERS.ui_bar_frame;
    const win = gaugeWindow(img.height, b, x, y, w, h);
    const step = Ink.inkNow();
    const seed = Math.trunc(x * 31 + y);
    const col = Ink.css(Ink.color(color));
    const key = `${w}|${h}|${r.toFixed(4)}|${col}|${r > 0 ? step : 0}`;
    const slot = `${x}|${y}`;
    let c = _gaugeCache.get(slot);
    const M = 3;
    if (!c || c.key !== key) {
      const cv = c?.canvas ?? document.createElement("canvas");
      cv.width = Math.ceil(w + M * 2); cv.height = Math.ceil(h + M * 2);
      const g = cv.getContext("2d");
      g.clearRect(0, 0, cv.width, cv.height);
      drawNineSlice(g, img, b, M, M, w, h);
      gaugeFill(g, { x: win.x - x + M, y: win.y - y + M, w: win.w, h: win.h }, r, color, seed, step);
      c = { canvas: cv, key };
      _gaugeCache.set(slot, c);
    }
    ctx.drawImage(c.canvas, x - M, y - M);
    return { textX: win.x + 4, textY: win.y + win.h - 1, win };
  }

  ctx.fillStyle = "rgba(0,0,0,0.55)";
  ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
  ctx.fillStyle = "#222";
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w * r, h);
  return { textX: x + 4, textY: y + h - 3, win: { x, y, w, h } };
}

function drawNineSlice(g, img, b, x, y, w, h) {
  const k = h / img.height;
  const L = b.left, R = b.right, T = b.top, B = b.bottom;
  const iw = img.width, ih = img.height;
  const dl = L * k, dr = R * k, dt = T * k, db = B * k;
  const cw = Math.max(0, w - dl - dr), ch = Math.max(0, h - dt - db);
  const sx = [0, L, iw - R], sw = [L, iw - L - R, R];
  const sy = [0, T, ih - B], shh = [T, ih - T - B, B];
  const dx = [x, x + dl, x + dl + cw], dw = [dl, cw, dr];
  const dy = [y, y + dt, y + dt + ch], dh = [dt, ch, db];
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      if (sw[col] <= 0 || shh[row] <= 0 || dw[col] <= 0 || dh[row] <= 0) continue;
      g.drawImage(img, sx[col], sy[row], sw[col], shh[row], dx[col], dy[row], dw[col], dh[row]);
    }
  }
}

function gaugeFill(g, win, ratio, color, seed, step) {
  const fw = win.w * ratio;
  if (fw < 0.5 || win.h <= 0) return;
  const paper = Ink.tint(color);
  const shade = Ink.shade(paper, 0.8);
  const hatch = Ink.shade(paper, 0.6);
  const x0 = win.x, y0 = win.y, h = win.h, x1 = x0 + fw;
  const full = ratio >= 0.999;
  const tear = full ? 0 : Math.min(2.5, fw * 0.5);

  g.beginPath();
  g.moveTo(x0, y0);
  const TEETH = 4;
  for (let i = 0; i <= TEETH; i++) {
    const t = i / TEETH;
    const jag = full ? 0 : (0.5 + 0.5 * stageHash(seed, step, 200 + i)) * tear;
    g.lineTo(x1 - jag, y0 + h * t);
  }
  g.lineTo(x0, y0 + h);
  g.closePath();
  g.fillStyle = Ink.css(paper);
  g.fill();
  const inner = x1 - tear;
  g.fillStyle = Ink.css(shade);
  g.fillRect(x0, y0 + h * 0.62, Math.max(0, inner - x0), h * 0.38);
  g.fillStyle = "rgba(255, 255, 255, 0.22)";
  g.fillRect(x0, y0 + 0.5, Math.max(0, inner - x0), 1);

  const slant = h * 0.7;
  g.lineWidth = 1;
  g.lineCap = "butt";
  const levels = _hatchLevels;
  for (const l of levels) l.length = 0;
  let k = 0;
  for (let hx = x0 - slant; hx < inner; hx += 5 + 1.2 * stageHash(seed, step, 300 + k++)) {
    const a = 0.3 + 0.15 * stageHash(seed, step, 400 + k);
    let ax = hx, ay = y0 + h, bx = hx + slant, by = y0;
    if (bx <= x0) continue;
    if (ax < x0) { ay = y0 + h - (x0 - ax) / slant * h; ax = x0; }
    if (bx > inner) { by = y0 + h - (inner - hx) / slant * h; bx = inner; }
    levels[Math.min(3, Math.max(0, Math.floor((a - 0.15) / 0.3 * 4)))].push(ax, ay, bx, by);
  }
  for (let i = 0; i < 4; i++) {
    const l = levels[i];
    if (!l.length) continue;
    g.strokeStyle = Ink.css(hatch, 0.15 + (i + 0.5) * 0.075);
    g.beginPath();
    for (let j = 0; j < l.length; j += 4) { g.moveTo(l[j], l[j + 1]); g.lineTo(l[j + 2], l[j + 3]); }
    g.stroke();
  }
  if (!full) {
    const nx = x1 - tear * 0.5;
    g.strokeStyle = Ink.css(Ink.BLACK, 0.7);
    g.lineWidth = 1.3;
    g.beginPath(); g.moveTo(nx, y0 - 0.5); g.lineTo(nx, y0 + h + 0.5); g.stroke();
  }
}

export function drawButton(ctx, x, y, w, h, selected = false) {
  if (drawStretched(ctx, "ui_button", x, y, w, h)) {
    if (selected) {
      ctx.fillStyle = "rgba(255, 190, 70, 0.22)";
      ctx.fillRect(x + w * 0.03, y + h * 0.10, w * 0.94, h * 0.80);
    }
  } else {
    ctx.fillStyle = selected ? "#4a3826" : "#332619";
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = "#000";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x, y, w, h);
  }
  if (selected) drawArrowCursor(ctx, x - 10, y + h / 2, h * 0.7);
}

export function drawPaperSwatch(ctx, cx, cy, w, h, fill, edge, seed) {
  const jit = (i) => {
    const v = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453;
    return (v - Math.floor(v)) * 10 - 5;
  };
  const hw = w / 2, hh = h / 2;
  const corners = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
  const trace = (dx, dy) => {
    ctx.beginPath();
    for (let s = 0; s < 4; s++) {
      const [x0, y0] = corners[s], [x1, y1] = corners[(s + 1) % 4];
      for (let k = 0; k < 4; k++) {
        const t = k / 4, i = s * 4 + k;
        const px = x0 + (x1 - x0) * t + jit(i) + dx;
        const py = y0 + (y1 - y0) * t + jit(i + 40) + dy;
        if (s === 0 && k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
    }
    ctx.closePath();
  };
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(((seed * 7919) % 7 - 3) * 0.015);
  ctx.fillStyle = "rgba(20, 12, 8, 0.28)";
  trace(4, 5); ctx.fill();
  ctx.fillStyle = fill;
  ctx.strokeStyle = edge;
  ctx.lineWidth = 3;
  trace(0, 0); ctx.fill(); ctx.stroke();
  ctx.restore();
}

export const SWATCH_COLORS = {
  consumable: ["#4f9a8c", "#2c645a"],
  stat:       ["#d977a0", "#9e4a6e"],
  passive:    ["#8a63a8", "#5c3c76"],
  weapon:     ["#d9553f", "#963022"],
  enemy:      ["#b85a4a", "#6a2a22"],
  default:    ["#e6c84f", "#aa8c28"],
};

export function drawArrowCursor(ctx, cx, cy, size = 18) {
  drawArrowIcon(ctx, cx, cy, size, 1);
}

export function drawArrowIcon(ctx, cx, cy, size = 18, dir = 1) {
  const img = getSprite("ui_arrow");
  ctx.save();
  ctx.translate(cx, cy);
  if (dir < 0) ctx.scale(-1, 1);
  if (img) {
    const w = size * (img.width / img.height);
    ctx.drawImage(img, -w / 2, -size / 2, w, size);
  } else {
    ctx.fillStyle = INK_SEL;
    ctx.beginPath();
    ctx.moveTo(-size / 3, -size / 2);
    ctx.lineTo(size / 2, 0);
    ctx.lineTo(-size / 3, size / 2);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

export function drawTitleLogo(ctx, pulse = 1) {
  const logo = getSprite("ui_logo_title");
  if (logo) {
    const lw = 520 * pulse;
    const lh = lw * (logo.height / logo.width);
    ctx.drawImage(logo, 480 - lw / 2, 142 - lh / 2, lw, lh);
  } else {
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = INK_SEL;
    ctx.font = `bold ${Math.floor(44 * pulse)}px 'COR Marker', monospace`;
    ctx.fillText("CALL OF RYTHULHU", 480, 160);
    ctx.restore();
  }
}
