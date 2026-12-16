let world = null;
let worldCtx = null;

export function beginWorld(screen) {
  const w = screen.canvas.width, h = screen.canvas.height;
  if (!world || world.width !== w || world.height !== h) {
    world = document.createElement("canvas");
    world.width = w;
    world.height = h;
    worldCtx = world.getContext("2d");
  }
  worldCtx.setTransform(1, 0, 0, 1, 0, 0);
  worldCtx.globalAlpha = 1;
  worldCtx.globalCompositeOperation = "source-over";
  worldCtx.filter = "none";
  worldCtx.clearRect(0, 0, w, h);
  return worldCtx;
}

import { STAGE_VOLUME } from "../data/stageVolume.js";
import { getStep, stageHash } from "./stageLook.js";
import { FrameWatch } from "./frameWatch.js";

const BLOOD = { r: 0.32, g: 0.01, b: 0.02 };

const GRAIN_TILES = 4;
const GRAIN_SIZE = 256;
const MEDIUM_LUMA = 0.25;

let gradeMode = null;
let grainEnabled = () => true;
let mulCanvas = null, mulKey = "";
let grainTiles = null;
let heavyGrainTiles = null;
let svgReady = false;

let gradeAuto = false;

export const gradeWatch = new FrameWatch();

export function setGradeMode(mode, auto = false) { gradeMode = mode; gradeAuto = !!(mode && auto); }

export function noteFrame(ms, scene) {
  const watched = gradeAuto && gradeMode === "full" && typeof scene?.renderWorld === "function";
  if (gradeWatch.note(ms, watched) && gradeAuto && gradeMode === "full") {
    gradeMode = "lite";
    console.info(`grade: frames slow (median over ${gradeWatch.threshold().toFixed(1)} ms), using the lite grade`);
  }
}

export function getGradeMode() { return gradeMode; }

export function setGrainSource(fn) { grainEnabled = fn; }

function debugGrade() {
  try {
    const q = new URLSearchParams(globalThis.location?.search ?? "");
    return q.has("debug") ? q.get("grade") : null;
  } catch { return null; }
}

let _soft = null;
export function softwareRaster() {
  if (_soft === null) _soft = detectSoftware();
  return _soft;
}

export function blitCache(ctx, c, sw, sh, dx, dy, k) {
  if (k === 1) {
    ctx.drawImage(c, 0, 0, sw, sh, Math.round(dx), Math.round(dy), sw, sh);
  } else if (softwareRaster()) {
    const smooth = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = false;
    const x0 = Math.round(dx), y0 = Math.round(dy);
    ctx.drawImage(c, 0, 0, sw, sh, x0, y0, Math.round(dx + sw * k) - x0, Math.round(dy + sh * k) - y0);
    ctx.imageSmoothingEnabled = smooth;
  } else {
    ctx.drawImage(c, 0, 0, sw, sh, dx, dy, sw * k, sh * k);
  }
}

function detectSoftware() {
  try {
    const c = document.createElement("canvas");
    const gl = c.getContext("webgl") || c.getContext("experimental-webgl");
    if (!gl) return true;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const r = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(r);
  } catch { return true; }
}

function resolveMode(screen) {
  const forced = debugGrade();
  gradeAuto = false;
  if (forced === "full" || forced === "lite" || forced === "off") return forced;
  if (!("filter" in screen) || softwareRaster()) return "lite";
  gradeAuto = true;
  return (svgReady = installSvgGrade(screen)) ? "full" : "lite";
}

function installSvgGrade(screen) {
  try {
    if (!document.getElementById("cor-stage-grade")) {
      const ca = STAGE_VOLUME.ColorAdjustments;
      const k = 1 + ca.contrast.value / 100;
      const amp = Math.pow(0.18, 1 - k);
      const sat = 1 + ca.saturation.value / 100;
      const NS = "http://www.w3.org/2000/svg";
      const svg = document.createElementNS(NS, "svg");
      svg.setAttribute("width", "0");
      svg.setAttribute("height", "0");
      svg.setAttribute("aria-hidden", "true");
      svg.style.position = "absolute";
      svg.innerHTML = `<filter id="cor-stage-grade" color-interpolation-filters="sRGB">`
        + `<feComponentTransfer>`
        + ["R", "G", "B"].map(ch => `<feFunc${ch} type="gamma" amplitude="${amp}" exponent="${k}" offset="0"/>`).join("")
        + `</feComponentTransfer><feColorMatrix type="saturate" values="${sat}"/></filter>`;
      document.body.appendChild(svg);
    }
    screen.filter = "url(#cor-stage-grade)";
    const ok = screen.filter !== "none";
    screen.filter = "none";
    return ok;
  } catch { return false; }
}

export function vignetteAt(u, v, intensity, smoothness) {
  const dx = Math.abs(u - 0.5) * intensity * 3, dy = Math.abs(v - 0.5) * intensity * 3;
  return Math.pow(Math.max(0, Math.min(1, 1 - (dx * dx + dy * dy))), smoothness * 5);
}

function multiplyCanvas(w, h, filter) {
  const vg = STAGE_VOLUME.Vignette;
  const vc = vg.color.value, vi = vg.intensity.value, vs = vg.smoothness.value;
  const key = `${w}x${h}|${filter.r},${filter.g},${filter.b}|${vc.r},${vc.g},${vc.b}|${vi}|${vs}`;
  if (mulCanvas && mulKey === key) return mulCanvas;
  const c = mulCanvas ?? document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d");
  const id = g.createImageData(w, h);
  const d = id.data;
  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h;
    for (let x = 0; x < w; x++) {
      const f = vignetteAt((x + 0.5) / w, v, vi, vs);
      const i = (y * w + x) * 4;
      d[i] = 255 * filter.r * (vc.r + (1 - vc.r) * f);
      d[i + 1] = 255 * filter.g * (vc.g + (1 - vc.g) * f);
      d[i + 2] = 255 * filter.b * (vc.b + (1 - vc.b) * f);
      d[i + 3] = 255;
    }
  }
  g.putImageData(id, 0, 0);
  mulCanvas = c;
  mulKey = key;
  return c;
}

function makeGrain(intensity = STAGE_VOLUME.FilmGrain.intensity.value) {
  const fg = STAGE_VOLUME.FilmGrain;

  const k = intensity * (1 + (1 - Math.sqrt(MEDIUM_LUMA) - 1) * fg.response.value);
  let s = 0x9e3779b9;
  const rnd = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
  const gauss = () => (rnd() + rnd() + rnd() - 1.5) / 1.5;
  const pats = [];
  for (let t = 0; t < GRAIN_TILES; t++) {
    const c = document.createElement("canvas");
    c.width = c.height = GRAIN_SIZE;
    const g = c.getContext("2d");
    const id = g.createImageData(GRAIN_SIZE, GRAIN_SIZE);
    const d = id.data;
    const cells = new Float32Array((GRAIN_SIZE / 2) ** 2);
    for (let i = 0; i < cells.length; i++) cells[i] = gauss();
    for (let y = 0; y < GRAIN_SIZE; y++) {
      for (let x = 0; x < GRAIN_SIZE; x++) {
        const n = 0.6 * cells[(y >> 1) * (GRAIN_SIZE / 2) + (x >> 1)] + 0.4 * gauss();
        const i = (y * GRAIN_SIZE + x) * 4;

        const a = n < 0 ? -n * k : n * k * 0.5;
        const v = n < 0 ? 0 : 255;
        d[i] = d[i + 1] = d[i + 2] = v;
        d[i + 3] = Math.min(255, Math.round(a * 255));
      }
    }
    g.putImageData(id, 0, 0);
    pats.push(c);
  }
  return pats;
}

let stageFilter = { r: 1, g: 1, b: 1 };
const _gradeFilter = { r: 1, g: 1, b: 1 };

export function setStageFilter(c) { stageFilter = c ? { r: c.r, g: c.g, b: c.b } : { r: 1, g: 1, b: 1 }; }
export function getStageFilter() { return stageFilter; }

export function gradeFilter(base = STAGE_VOLUME.ColorAdjustments.colorFilter.value, stage = stageFilter, out = _gradeFilter) {
  out.r = base.r * stage.r; out.g = base.g * stage.g; out.b = base.b * stage.b;
  return out;
}

export function present(screen, filter = gradeFilter(), mad = null) {
  if (!world) return;
  if (gradeMode === null) gradeMode = resolveMode(screen);
  screen.save();
  screen.setTransform(1, 0, 0, 1, 0, 0);
  screen.globalAlpha = 1;
  screen.globalCompositeOperation = "source-over";

  if (gradeMode === "full" && !svgReady) svgReady = installSvgGrade(screen);
  const full = gradeMode === "full";
  let src = world;
  if (mad) {

    if (full && mad.g.aberration > 0) aberrate(world, mad.g.aberration);
    if (madWarps(mad)) src = warpInto(scratchCanvas(world.width, world.height), world, mad);
  }
  if (full) screen.filter = mad ? madnessFilter(screen, mad.g) : "url(#cor-stage-grade)";
  screen.drawImage(src, 0, 0);
  if (full) screen.filter = "none";
  screen.restore();
  if (gradeMode !== "off") gradeInPlace(screen, filter, mad);
}

export function gradeInPlace(screen, filter = gradeFilter(), mad = null) {
  const w = screen.canvas.width, h = screen.canvas.height;
  screen.save();
  screen.setTransform(1, 0, 0, 1, 0, 0);
  screen.globalAlpha = 1;
  if (mad) { madGradeInPlace(screen, w, h, filter, mad); screen.restore(); return; }

  screen.globalCompositeOperation = "multiply";
  screen.drawImage(multiplyCanvas(w, h, filter), 0, 0);
  screen.globalCompositeOperation = "source-over";

  if (grainEnabled()) {
    if (!grainTiles) grainTiles = makeGrain();
    drawGrain(screen, grainTiles, w, h, getStep());
  }
  screen.restore();
}

function drawGrain(screen, tiles, w, h, step) {
  const tile = tiles[((step % GRAIN_TILES) + GRAIN_TILES) % GRAIN_TILES];

  const ox = ((step * 97) % GRAIN_SIZE + GRAIN_SIZE) % GRAIN_SIZE;
  const oy = ((step * 61) % GRAIN_SIZE + GRAIN_SIZE) % GRAIN_SIZE;
  for (let y = -oy; y < h; y += GRAIN_SIZE) {
    for (let x = -ox; x < w; x += GRAIN_SIZE) screen.drawImage(tile, x, y);
  }
}

export function meetingGrade(screen) {
  const w = screen.canvas.width, h = screen.canvas.height;
  screen.save();
  screen.setTransform(1, 0, 0, 1, 0, 0);
  screen.globalAlpha = 1;
  screen.globalCompositeOperation = "saturation";
  screen.fillStyle = "#808080";
  screen.fillRect(0, 0, w, h);
  screen.globalCompositeOperation = "overlay";
  screen.globalAlpha = 0.28;
  screen.drawImage(screen.canvas, 0, 0);
  screen.globalAlpha = 1;
  screen.globalCompositeOperation = "source-over";
  if (!heavyGrainTiles) heavyGrainTiles = makeGrain(0.85);
  drawGrain(screen, heavyGrainTiles, w, h, getStep() + 1);
  screen.restore();
}

let madnessSource = null;

export function setMadnessSource(fn) { madnessSource = fn; }

const LENS_ZOOM = 0.04;
const STRIP_H = 24;
let scratch = null, abCanvas = null;
let madMul = null, madMulKey = "";
let madPulse = null, madPulseKey = "";
let strongGrain = null;
let r2Table = null;
const POW_LUT = new Float32Array(2049);

function scratchCanvas(w, h) {
  if (!scratch || scratch.width !== w || scratch.height !== h) {
    scratch = document.createElement("canvas");
    scratch.width = w; scratch.height = h;
  }
  return scratch;
}

function madWarps(mad) { return gradeMode === "full" && (mad.g.lensBreath > 0 || mad.warp > 0); }

export function madZoom(mad, w) {
  const lens = mad.g.lensBreath > 0 ? LENS_ZOOM * (mad.g.lensBreath + mad.lens) : 0;
  const breath = mad.warp > 0 ? mad.warp * (1 + mad.breath) : 0;
  return 1 + lens + breath + (mad.warp > 0 ? 2 * stripAmp(mad, w) / w : 0);
}

function stripAmp(mad, w) { return mad.warp * 0.6 * 0.35 * w; }

function warpInto(dst, src, mad) {
  const g = dst.getContext("2d");
  const w = src.width, h = src.height;
  const z = madZoom(mad, w);
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
  g.globalCompositeOperation = "source-over";
  g.filter = "none";
  const cx = w / 2, cy = h / 2;
  if (!(mad.warp > 0)) {
    g.drawImage(src, cx - cx / z, cy - cy / z, w / z, h / z, 0, 0, w, h);
  } else {
    const amp = stripAmp(mad, w);
    const ph = (stageHash(913, mad.step, 0) + 1) * Math.PI, f = 0.55 + 0.25 * stageHash(913, mad.step, 1);
    for (let y0 = 0; y0 < h; y0 += STRIP_H) {
      const sh = Math.min(STRIP_H, h - y0);
      const off = Math.round(amp * Math.sin(y0 / STRIP_H * f + ph));
      g.drawImage(src, cx - (cx + off) / z, cy + (y0 - cy) / z, w / z, sh / z, 0, y0, w, sh);
    }
  }
  g.restore();
  return dst;
}

function aberrate(wc, amount) {
  const w = wc.width, h = wc.height, k = 1 + 0.03 * amount;
  if (!abCanvas || abCanvas.width !== w || abCanvas.height !== h) {
    abCanvas = document.createElement("canvas");
    abCanvas.width = w; abCanvas.height = h;
  }
  const t = abCanvas.getContext("2d");
  const sx = w / 2 - w / (2 * k), sy = h / 2 - h / (2 * k);
  t.globalCompositeOperation = "copy";
  t.drawImage(wc, sx, sy, w / k, h / k, 0, 0, w, h);
  t.globalCompositeOperation = "multiply";
  t.fillStyle = "#0000ff";
  t.fillRect(0, 0, w, h);

  t.globalCompositeOperation = "source-over";
  const g = wc.getContext("2d");
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
  g.globalCompositeOperation = "multiply";
  g.fillStyle = "#ffff00";
  g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = "lighter";
  g.drawImage(abCanvas, 0, 0);
  g.restore();
}

const madFilters = new Map();
function madnessFilter(screen, g) {
  const ca = STAGE_VOLUME.ColorAdjustments;
  const sat = Math.round(ca.saturation.value + g.saturation), con = Math.round(ca.contrast.value + g.contrast);
  const hue = Math.round(ca.hueShift.value + g.hueShift);
  const id = `cor-mad-${sat}_${con}_${hue}`.replace(/-(?=\d)/g, "m");
  if (!madFilters.has(id)) {
    try {
      const host = document.getElementById("cor-stage-grade")?.parentNode;
      if (!host) return "url(#cor-stage-grade)";
      const NS = "http://www.w3.org/2000/svg";
      const f = document.createElementNS(NS, "filter");
      f.setAttribute("id", id);
      f.setAttribute("color-interpolation-filters", "sRGB");
      const k = 1 + con / 100, amp = Math.pow(0.18, 1 - k);
      f.innerHTML = `<feComponentTransfer>`
        + ["R", "G", "B"].map(ch => `<feFunc${ch} type="gamma" amplitude="${amp}" exponent="${k}" offset="0"/>`).join("")
        + `</feComponentTransfer>`
        + (hue ? `<feColorMatrix type="hueRotate" values="${hue}"/>` : "")
        + `<feColorMatrix type="saturate" values="${Math.max(0, 1 + sat / 100)}"/>`;
      host.appendChild(f);
      madFilters.set(id, f);
      if (madFilters.size > 48) {
        const [old, el] = madFilters.entries().next().value;
        el.remove();
        madFilters.delete(old);
      }
    } catch { return "url(#cor-stage-grade)"; }
  }
  return `url(#${id})`;
}

function madGradeInPlace(screen, w, h, filter, mad) {
  const g = mad.g;
  const vg = STAGE_VOLUME.Vignette;
  const v0 = vg.color.value, red = g.vignetteRed;
  const col = { r: v0.r + (BLOOD.r - v0.r) * red, g: v0.g + (BLOOD.g - v0.g) * red, b: v0.b + (BLOOD.b - v0.b) * red };
  const f = { r: filter.r * g.filter.r, g: filter.g * g.filter.g, b: filter.b * g.filter.b };
  const rest = Math.min(1, vg.intensity.value + g.vignette - mad.pulse);
  screen.globalCompositeOperation = "multiply";
  screen.drawImage(madMultiply(w, h, f, rest, col, vg.smoothness.value), 0, 0);
  if (mad.pulse > 0.002 && mad.pulseMax > 0) {
    const top = Math.min(1, rest + mad.pulseMax);
    if (top > rest) {
      screen.globalAlpha = Math.min(1, mad.pulse / mad.pulseMax);
      screen.drawImage(madPulseLayer(w, h, rest, top, col, vg.smoothness.value), 0, 0);
      screen.globalAlpha = 1;
    }
  }
  screen.globalCompositeOperation = "source-over";
  if (grainEnabled()) {
    const gi = Math.min(1, STAGE_VOLUME.FilmGrain.intensity.value + g.grain);
    if (!strongGrain) strongGrain = makeGrain(1);
    screen.globalAlpha = gi;
    drawGrain(screen, strongGrain, w, h, getStep());
    screen.globalAlpha = 1;
  }
}

function eachVignette(w, h, intensity, smoothness, out) {
  if (!r2Table || r2Table.w !== w || r2Table.h !== h) {
    const t = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      const dy = Math.abs((y + 0.5) / h - 0.5);
      for (let x = 0; x < w; x++) { const dx = Math.abs((x + 0.5) / w - 0.5); t[y * w + x] = dx * dx + dy * dy; }
    }
    r2Table = { w, h, t };
  }
  if (POW_LUT.p !== smoothness * 5) {
    for (let i = 0; i < POW_LUT.length; i++) POW_LUT[i] = Math.pow(i / (POW_LUT.length - 1), smoothness * 5);
    POW_LUT.p = smoothness * 5;
  }
  const k = 9 * intensity * intensity, t = r2Table.t, n = POW_LUT.length - 1;
  for (let i = 0; i < t.length; i++) {
    const a = 1 - t[i] * k;
    out(i, a <= 0 ? 0 : a >= 1 ? 1 : POW_LUT[(a * n + 0.5) | 0]);
  }
}

const BAKE_DIV = 4;
let bakeSmall = null;
function bakeInto(prev, w, h, fill) {
  const sw = Math.ceil(w / BAKE_DIV), sh = Math.ceil(h / BAKE_DIV);
  if (!bakeSmall || bakeSmall.width !== sw || bakeSmall.height !== sh) {
    bakeSmall = document.createElement("canvas");
    bakeSmall.width = sw; bakeSmall.height = sh;
  }
  const sg = bakeSmall.getContext("2d");
  const id = sg.createImageData(sw, sh);
  fill(id.data, sw, sh);
  sg.putImageData(id, 0, 0);
  const c = prev ?? document.createElement("canvas");
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const g = c.getContext("2d");
  g.globalCompositeOperation = "copy";
  g.imageSmoothingEnabled = true;
  g.drawImage(bakeSmall, 0, 0, sw, sh, 0, 0, w, h);
  g.globalCompositeOperation = "source-over";
  return c;
}

function madMultiply(w, h, f, intensity, col, sm) {
  const key = `${w}x${h}|${f.r.toFixed(4)},${f.g.toFixed(4)},${f.b.toFixed(4)}|${intensity.toFixed(4)}|${col.r.toFixed(4)},${col.g.toFixed(4)},${col.b.toFixed(4)}`;
  if (madMul && madMulKey === key) return madMul;
  madMul = bakeInto(madMul, w, h, (d, sw, sh) => {
    const fr = 255 * f.r, fg = 255 * f.g, fb = 255 * f.b;
    eachVignette(sw, sh, intensity, sm, (i, v) => {
      const o = i * 4;
      d[o] = fr * (col.r + (1 - col.r) * v); d[o + 1] = fg * (col.g + (1 - col.g) * v); d[o + 2] = fb * (col.b + (1 - col.b) * v); d[o + 3] = 255;
    });
  });
  madMulKey = key;
  return madMul;
}

function madPulseLayer(w, h, rest, top, col, sm) {
  const key = `${w}x${h}|${rest.toFixed(4)}|${top.toFixed(4)}|${col.r.toFixed(4)},${col.g.toFixed(4)},${col.b.toFixed(4)}`;
  if (madPulse && madPulseKey === key) return madPulse;
  madPulse = bakeInto(madPulse, w, h, (d, sw, sh) => {
    const lo = new Float32Array(sw * sh);
    eachVignette(sw, sh, rest, sm, (i, v) => { lo[i] = v; });
    eachVignette(sw, sh, top, sm, (i, v) => {
      const a = lo[i], o = i * 4;
      const r = (col.r + (1 - col.r) * v) / (col.r + (1 - col.r) * a);
      const gg = (col.g + (1 - col.g) * v) / (col.g + (1 - col.g) * a);
      const b = (col.b + (1 - col.b) * v) / (col.b + (1 - col.b) * a);
      d[o] = 255 * r; d[o + 1] = 255 * gg; d[o + 2] = 255 * b; d[o + 3] = 255;
    });
  });
  madPulseKey = key;
  return madPulse;
}

export function renderScene(scene, screen) {
  if (!scene) return;
  if (typeof scene.renderWorld === "function") {
    if (gradeMode === null) gradeMode = resolveMode(screen);

    const mad = gradeMode !== "off" && madnessSource ? madnessSource() : null;
    if (gradeMode === "full" || (mad && madWarps(mad))) {

      scene.renderWorld(beginWorld(screen));
      present(screen, gradeFilter(), mad);
    } else if (mad) {
      screen.save();
      screen.setTransform(1, 0, 0, 1, 0, 0);
      screen.globalAlpha = 1;
      screen.globalCompositeOperation = "source-over";
      scene.renderWorld(screen);
      screen.restore();
      gradeInPlace(screen, gradeFilter(), mad);
    } else {

      screen.save();
      screen.setTransform(1, 0, 0, 1, 0, 0);
      screen.globalAlpha = 1;
      screen.globalCompositeOperation = "source-over";
      scene.renderWorld(screen);
      screen.restore();
      if (gradeMode === "lite") gradeInPlace(screen);
    }
    if (typeof scene.renderHud === "function") scene.renderHud(screen);
  } else if (typeof scene.render === "function") {
    scene.render(screen);
  }
}

export function worldCanvas() { return world; }
