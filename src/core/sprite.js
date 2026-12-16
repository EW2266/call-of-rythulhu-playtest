import { SPRITE_ASSETS } from "../data/assets.js";
import { STAGE_LOOK } from "../data/stageLook.js";

const S = "assets/sprites";
const WEB_ONLY = {

  env_stage_plaza:    `${S}/env/env_stage_plaza.png`,
  env_stage_combat:   `${S}/env/env_stage_combat.png`,
  env_stage_treasure: `${S}/env/env_stage_treasure.png`,
  env_stage_boss:     `${S}/env/env_stage_boss.png`,

};

const SPRITES = { ...SPRITE_ASSETS };
for (const [key, url] of Object.entries(WEB_ONLY)) SPRITES[key] = { url, group: "core" };

export const SPRITE_GROUPS = ["core", "stage1", "stage2", "tier2", "tier3", "cutscenes"];

export function spriteInfo(key) { return SPRITES[key] ?? null; }

export const USE_CHARACTER_SPRITES = true;

export const STICK_FOLLOWS_ROCK = true;

const cache = new Map();

export const STICK_SPRITE_KEYS = ["stick_plain", "stick_grain", "stick_taped", "stick_worn"];

export function drawPuppetStick(ctx, cx, bodyBottomY, length, width = 5, variant = -1) {

  const overlap = length * 0.65;
  const top = bodyBottomY - overlap;
  const bottom = bodyBottomY + length;
  const h = bottom - top;

  if (variant >= 0) {
    const img = cache.get(STICK_SPRITE_KEYS[variant % STICK_SPRITE_KEYS.length]);
    if (img) {
      const w = Math.min(width * 2.4, h * (img.width / img.height));
      ctx.drawImage(img, cx - w / 2, top, w, h);
      return;
    }
  }

  const x = cx - width / 2;

  ctx.fillStyle = "#c9a25e";
  ctx.fillRect(x, top, width, h);
  ctx.fillStyle = "rgba(80, 50, 20, 0.35)";
  ctx.fillRect(x + width - 1, top, 1, h);

  ctx.strokeStyle = "rgba(60, 40, 20, 0.55)";
  ctx.lineWidth = 1;
  ctx.strokeRect(x, top, width, h);
}

const WHITE_CUT = 230;
const WHITE_FADE = 20;
function trimWhiteBackground(img) {
  const w = img.width, h = img.height;
  if (!w || !h) return img;
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const cc = c.getContext("2d");
  if (!cc) return img;
  cc.drawImage(img, 0, 0);
  let id;
  try {
    id = cc.getImageData(0, 0, w, h);

    const dd = id.data;
    for (let i = 3; i < dd.length; i += 4) {
      if (dd[i] < 250) return img;
    }
  } catch (e) {
    console.warn("white-trim skipped (canvas tainted):", e);
    return img;
  }
  const d = id.data;
  const fadeStart = WHITE_CUT - WHITE_FADE;
  for (let i = 0; i < d.length; i += 4) {
    const lightness = Math.min(d[i], d[i + 1], d[i + 2]);
    if (lightness >= WHITE_CUT) {
      d[i + 3] = 0;
    } else if (lightness > fadeStart) {

      const k = (WHITE_CUT - lightness) / WHITE_FADE;
      d[i + 3] = Math.round(d[i + 3] * k);
    }
  }
  cc.putImageData(id, 0, 0);
  return c;
}

const groupLoads = new Map();
const groupsDone = new Set();

function loadOne(key, entry) {
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {

      cache.set(key, entry.pre || entry.opaque ? img : trimWhiteBackground(img));
      resolve(true);
    };
    img.onerror = () => { console.warn(`sprite missing: ${entry.url}`); resolve(false); };
    img.src = entry.url;
  });
}

export function loadSpriteGroup(group) {
  if (!groupLoads.has(group)) {
    const jobs = Object.entries(SPRITES)
      .filter(([, e]) => e.group === group)
      .map(([key, e]) => loadOne(key, e));
    groupLoads.set(group, Promise.all(jobs).then((r) => { groupsDone.add(group); return r; }));
  }
  return groupLoads.get(group);
}

export function isSpriteGroupLoaded(group) {
  return groupsDone.has(group);
}

export function loadSprites() {
  return loadSpriteGroup("core");
}

export function hasSprite(key) { return cache.has(key); }

export function spriteCount() { return cache.size; }
export function getSprite(key) { return cache.get(key) ?? null; }

export function spriteSize(key) {
  const img = cache.get(key);
  return img ? { w: img.width, h: img.height } : null;
}

export function drawSprite(ctx, key, cx, cy, size, angle = 0, opts = {}) {
  let img = cache.get(key);
  if (!img) return false;

  if (opts.tint) img = getTinted(key, opts.tint) ?? img;
  const aspect = img.width / img.height;
  let w, h;
  if (aspect >= 1) { w = size; h = size / aspect; }
  else { h = size; w = size * aspect; }
  ctx.save();
  ctx.translate(cx, cy);
  if (angle) ctx.rotate(angle);
  if (opts.flipX) ctx.scale(-1, 1);
  if (opts.sx !== undefined) ctx.scale(opts.sx, opts.sy ?? 1);
  if (opts.alpha !== undefined) ctx.globalAlpha = ctx.globalAlpha * opts.alpha;
  ctx.drawImage(img, -w / 2, -h / 2, w, h);
  ctx.restore();
  return true;
}

export function drawSpriteInRect(ctx, key, x, y, w, h, opts = {}) {
  const img = cache.get(key);
  if (!img) return false;

  const aspect = img.width / img.height;
  const rectAspect = w / h;
  let dw, dh;
  if (aspect > rectAspect) { dw = w; dh = w / aspect; }
  else                     { dh = h; dw = h * aspect; }
  const dx = x + (w - dw) / 2;
  const dy = y + (h - dh) / 2;
  ctx.save();
  if (opts.alpha !== undefined) ctx.globalAlpha = ctx.globalAlpha * opts.alpha;
  ctx.drawImage(img, dx, dy, dw, dh);
  ctx.restore();
  return true;
}

const SILHOUETTE_MAX = 192;
const silhouettes = new Map();

export function getSilhouette(key, colour = "#000") {
  const ck = colour === "#000" ? key : key + "|" + colour;
  const hit = silhouettes.get(ck);
  if (hit) return hit;
  const img = cache.get(key);
  if (!img || !img.width || !img.height || typeof document === "undefined") return null;
  const s = Math.min(1, SILHOUETTE_MAX / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(img.width * s));
  c.height = Math.max(1, Math.round(img.height * s));
  const g = c.getContext("2d");
  if (!g) return null;
  g.drawImage(img, 0, 0, c.width, c.height);
  g.globalCompositeOperation = "source-in";
  g.fillStyle = colour;
  g.fillRect(0, 0, c.width, c.height);
  silhouettes.set(ck, c);
  return c;
}

const warmed = new Set();
export function warmSprite(key) {
  if (warmed.has(key) || !cache.has(key)) return false;
  warmed.add(key);
  getSilhouette(key);
  return true;
}

export function isSpriteWarm(key) { return warmed.has(key); }

const tinted = new Map();
export function getTinted(key, colour) {
  const ck = key + "|" + colour;
  const hit = tinted.get(ck);
  if (hit) return hit;
  const img = cache.get(key);
  if (!img || !img.width || !img.height || typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = img.width; c.height = img.height;
  const g = c.getContext("2d");
  if (!g) return null;
  g.drawImage(img, 0, 0);
  g.globalCompositeOperation = "multiply";
  g.fillStyle = colour;
  g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = "destination-in";
  g.drawImage(img, 0, 0);
  tinted.set(ck, c);
  return c;
}

export function fitSize(key, size, out = { w: size, h: size }) {
  const img = cache.get(key);
  if (!img) { out.w = out.h = size; return out; }
  const aspect = img.width / img.height;
  if (aspect >= 1) { out.w = size; out.h = size / aspect; }
  else { out.h = size; out.w = size * aspect; }
  return out;
}

export function drawCastShadow(ctx, key, cx, cy, size, angle = 0, opts = {}) {
  const d = STAGE_LOOK;
  if (!d.castShadows) return false;
  const sil = getSilhouette(key);
  if (!sil) return false;
  const f = fitSize(key, size);
  const a0 = ctx.globalAlpha;
  ctx.save();
  ctx.globalAlpha = a0 * d.castAlpha * (opts.alpha ?? 1);
  ctx.translate(cx + d.castOffsetPx.x, cy + d.castOffsetPx.y);
  if (angle) ctx.rotate(angle);
  if (opts.flipX) ctx.scale(-1, 1);
  if (opts.sx !== undefined) ctx.scale(opts.sx, opts.sy ?? 1);
  ctx.drawImage(sil, -f.w / 2, -f.h / 2, f.w, f.h);
  ctx.restore();
  return true;
}
