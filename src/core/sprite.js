// Sprite registry + drawer. Real art shipped under assets/ — the `core`
// group loads at start-up, the rest (stage casts, madness tiers, cutscene
// panels) lazily via loadSpriteGroup(). `drawSprite()` renders a loaded image
// centered, rotated, and sized to fit a target box preserving its aspect.
//
// All sprite renderers in the project (player, weapons, items, projectiles)
// call this and gracefully fall back to their old procedural shapes if the
// sprite is missing or not loaded yet — so the game keeps working regardless.

// Registry. Two sources:
//  * src/data/assets.js (SPRITE_ASSETS) — the Unity port's art, written by
//    tests/unity/assets.py: converted (WebP, downscaled to what the game
//    draws), grouped for lazy loading, and flagged `pre` (pre-trimmed RGBA:
//    skip the white-trim) or `opaque` (photos/textures: never white-trim).
//    Where Unity has newer art for a key, it replaces web's own file.
//  * WEB_ONLY below — art Unity does not have (proscenium frames, the unwired
//    door sprites): photographed cutouts on white, white-trimmed at load.
// Every key is a { url, group, pre?, opaque?, sw?, sh? } entry.
import { SPRITE_ASSETS } from "../data/assets.js";
import { STAGE_LOOK } from "../data/stageLook.js";

const S = "assets/sprites";
const WEB_ONLY = {
  // Screen-space proscenium frames per room kind (front-view toy theater
  // photos; runScene draws only their border bands, behind USE_PROSCENIUM).
  env_stage_plaza:    `${S}/env/env_stage_plaza.png`,
  env_stage_combat:   `${S}/env/env_stage_combat.png`,
  env_stage_treasure: `${S}/env/env_stage_treasure.png`,
  env_stage_boss:     `${S}/env/env_stage_boss.png`,
  // prop_door_* exist on disk but stay unregistered until door rendering
  // supports them.
};

const SPRITES = { ...SPRITE_ASSETS };
for (const [key, url] of Object.entries(WEB_ONLY)) SPRITES[key] = { url, group: "core" };

/** Lazy-load groups: core (boot), stage1 (the Wild), stage2 (the Village), tier2, tier3, cutscenes. */
export const SPRITE_GROUPS = ["core", "stage1", "stage2", "tier2", "tier3", "cutscenes"];

/** Registry entry for a key (url, group, source size sw/sh), or null. */
export function spriteInfo(key) { return SPRITES[key] ?? null; }

// ── Master toggle for the "puppet" art experiment ───────────────────────────
// When ON: characters are large (80×80+), draw photographed-cardboard sprites
// (char_*, boss_velgrim), and sit on popsicle sticks — with the room geometry
// (door width, spawn insets) widened to fit them.
// When OFF (the stable, playable baseline): characters revert to the original
// small procedural placeholder shapes with no sticks and the original tight
// room geometry.
//
// Flip this to `true` once you have properly-sized SQUARE sprites ready (see
// SPRITE_PROMPTS.md). Everything keys off this one constant.
export const USE_CHARACTER_SPRITES = true;

// Walk-rock stick behavior: when ON, the popsicle stick rotates rigidly with
// the body's walk-rock (whole marionette leans side to side); when OFF, the
// stick stays planted in world space and the body wobbles ON it (hand-held
// paper puppet). Toggle to taste — both read well.
export const STICK_FOLLOWS_ROCK = true;

const cache = new Map();

// Draws the wooden popsicle stick that "holds" a paper-puppet character
// (matches the Bilibili 生姜蛋包饭 reference style). Callers wrap the call
// in the body's transform (walk-rock + facing flip) so body and stick move
// as one rigid puppet.
//
//   cx           — horizontal centre of the character
//   bodyBottomY  — Y where the bottom of the cardboard sits
//   length       — how far below bodyBottomY the stick should extend
//   width        — stick thickness; scale this with the character width
//   variant      — index into STICK_SPRITE_KEYS (each entity rolls its own)

// Stick variant sprite keys, indexable by an entity's `stickVariant`.
export const STICK_SPRITE_KEYS = ["stick_plain", "stick_grain", "stick_taped", "stick_worn"];

export function drawPuppetStick(ctx, cx, bodyBottomY, length, width = 5, variant = -1) {
  // Deep overlap: the stick runs well up behind the torso, so it stays
  // visibly attached even through the transparent gap between a cutout's
  // legs (0.25 barely reached the shoes and looked detached).
  const overlap = length * 0.65;
  const top = bodyBottomY - overlap;
  const bottom = bodyBottomY + length;
  const h = bottom - top;

  // Photographed wooden stick sprite when a variant is assigned and loaded.
  // Tight-cropped assets: draw at natural aspect, scaled to the stick height
  // (clamped so a wonky generation can't produce a plank).
  if (variant >= 0) {
    const img = cache.get(STICK_SPRITE_KEYS[variant % STICK_SPRITE_KEYS.length]);
    if (img) {
      const w = Math.min(width * 2.4, h * (img.width / img.height));
      ctx.drawImage(img, cx - w / 2, top, w, h);
      return;
    }
  }

  const x = cx - width / 2;
  // Light wooden tan with a darker bottom-right edge for depth.
  ctx.fillStyle = "#c9a25e";
  ctx.fillRect(x, top, width, h);
  ctx.fillStyle = "rgba(80, 50, 20, 0.35)";
  ctx.fillRect(x + width - 1, top, 1, h);  // shadow side
  // Subtle outline so it reads against bright backgrounds too.
  ctx.strokeStyle = "rgba(60, 40, 20, 0.55)";
  ctx.lineWidth = 1;
  ctx.strokeRect(x, top, width, h);
}

// Strips the white photo-backdrop from a sprite. Pipeline
// generations come back as a cardboard cutout on plain white — for in-game
// use we want the white gone but the cardboard, ink lines, and the natural
// drop shadow preserved. A pixel is considered "background" if its darkest
// channel is brighter than WHITE_CUT (so the kraft brown ~rgb(176,136,98)
// is safely below the cut). A narrow fade band (WHITE_FADE) gives the
// silhouette a soft anti-aliased edge instead of a hard pixel jag.
const WHITE_CUT = 230;     // ≥ this on min(R,G,B) → fully transparent
const WHITE_FADE = 20;     // soft transition over [WHITE_CUT-FADE, WHITE_CUT]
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
    // Alpha assets (notebook-paper sprites cut out offline by
    // normalize.py --alpha) must NOT be white-trimmed — their near-white
    // paper would be eaten. Any transparent pixel marks them as pre-cut.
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
      // Linear fade across the band so anti-aliased silhouette edges
      // don't read as pixel jaggies.
      const k = (WHITE_CUT - lightness) / WHITE_FADE;
      d[i + 3] = Math.round(d[i + 3] * k);
    }
  }
  cc.putImageData(id, 0, 0);
  return c;
}

const groupLoads = new Map();     // group -> Promise (idempotent)
const groupsDone = new Set();

function loadOne(key, entry) {
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      // Unity art is pre-trimmed (or a fully opaque photo/texture): use it
      // as is. Web-only art is a cutout on white: knock the backdrop out.
      cache.set(key, entry.pre || entry.opaque ? img : trimWhiteBackground(img));
      resolve(true);
    };
    img.onerror = () => { console.warn(`sprite missing: ${entry.url}`); resolve(false); };
    img.src = entry.url;
  });
}

/**
 * Load one group's sprites (idempotent: a second call returns the same
 * promise). Renderers keep drawing their procedural fallback (hasSprite) until
 * a sprite arrives, so callers can fire-and-forget.
 */
export function loadSpriteGroup(group) {
  if (!groupLoads.has(group)) {
    const entries = Object.entries(SPRITES).filter(([, e]) => e.group === group);
    const prog = { done: 0, total: entries.length };
    groupProgress.set(group, prog);
    const jobs = entries.map(([key, e]) => loadOne(key, e).finally(() => { prog.done++; }));
    groupLoads.set(group, Promise.all(jobs).then((r) => { groupsDone.add(group); return r; }));
  }
  return groupLoads.get(group);
}

const groupProgress = new Map();  // group -> { done, total } (settled loads, hits or misses)

/** How far a group's load has got: { done, total } (0/0 before it starts). */
export function spriteGroupProgress(group) {
  const p = groupProgress.get(group);
  return p ? { done: p.done, total: p.total } : { done: 0, total: 0 };
}

/** True once a group's load has finished (successfully or with misses). */
export function isSpriteGroupLoaded(group) {
  return groupsDone.has(group);
}

/** Boot: the core group (everything the current build draws). */
export function loadSprites() {
  return loadSpriteGroup("core");
}

export function hasSprite(key) { return cache.has(key); }
/** How many sprites have loaded (a cheap version stamp for caches that bake sprites in). */
export function spriteCount() { return cache.size; }
export function getSprite(key) { return cache.get(key) ?? null; }

// Returns the natural { w, h } of a sprite, or null if not loaded.
export function spriteSize(key) {
  const img = cache.get(key);
  return img ? { w: img.width, h: img.height } : null;
}

// Draws sprite centered at (cx, cy) at `size` pixels along its longer axis.
// Optionally rotated by `angle` radians. Returns true if drawn, false if the
// sprite hasn't loaded so the caller can fall back to procedural art.
export function drawSprite(ctx, key, cx, cy, size, angle = 0, opts = {}) {
  let img = cache.get(key);
  if (!img) return false;
  // A colour multiplied over the drawing, alpha kept (Unity SpriteRenderer.color): cached per (key, colour).
  if (opts.tint) img = getTinted(key, opts.tint) ?? img;
  const aspect = img.width / img.height;
  let w, h;
  if (aspect >= 1) { w = size; h = size / aspect; }
  else { h = size; w = size * aspect; }
  ctx.save();
  ctx.translate(cx, cy);
  if (angle) ctx.rotate(angle);
  if (opts.flipX) ctx.scale(-1, 1);
  if (opts.sx !== undefined) ctx.scale(opts.sx, opts.sy ?? 1);   // a squash (8b beat dance)
  if (opts.alpha !== undefined) ctx.globalAlpha = ctx.globalAlpha * opts.alpha;
  ctx.drawImage(img, -w / 2, -h / 2, w, h);
  ctx.restore();
  return true;
}

// Draws sprite stretched into a specific rectangle (width × height). Used
// where the layout dictates exact dimensions (item icons in the museum etc.).
export function drawSpriteInRect(ctx, key, x, y, w, h, opts = {}) {
  const img = cache.get(key);
  if (!img) return false;
  // Preserve aspect: fit inside the rect.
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

// ── silhouettes (Phase 6.3 cast shadows; later the 8.6 hit-flash border) ────
// The sprite's alpha in one flat colour (black by default), made once per
// (key, colour) on first use and kept (Unity SpriteSilhouette.shader: alpha ×
// one colour): cast shadows, the 8.6 hit-flash border, 8.7 dash copies. Downscaled to at most
// SILHOUETTE_MAX px on its long side: a soft cast shadow needs no more, and a
// small source is cheaper to draw every frame. Callers tint it with
// globalAlpha. Missing sprite → null (procedural shapes cast nothing).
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

// Warm a sprite before it is first drawn (web perf pass after Phase 10): a
// canvas decodes an image on its first draw (~6–10 ms for a horror drawing on
// a software raster, more than a whole frame's work), and the cast shadow
// bakes its silhouette then too. Making the silhouette now does both: its
// drawing is queued, and Chrome decodes the image between frames (a first
// draw after that measured ~0.3 ms) — so a tier swap (core/puppet.js) can be
// warmed ahead a sprite a frame (runScene._warmTierArt). Returns true when it
// did work (once per key).
const warmed = new Set();
export function warmSprite(key) {
  if (warmed.has(key) || !cache.has(key)) return false;
  warmed.add(key);
  getSilhouette(key);
  return true;
}
/** Tests: has `key` been warmed. */
export function isSpriteWarm(key) { return warmed.has(key); }

// A sprite multiplied by one colour, alpha kept (Unity SpriteRenderer.color /
// PuppetView.BodyTint): the poisoned hero's green cast (9b.2). Baked once per
// (key, colour) at full size. Missing sprite → null.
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

/** The draw size of a sprite fitted to `size` on its long side (drawSprite's rule), into `out`. */
export function fitSize(key, size, out = { w: size, h: size }) {
  const img = cache.get(key);
  if (!img) { out.w = out.h = size; return out; }
  const aspect = img.width / img.height;
  if (aspect >= 1) { out.w = size; out.h = size / aspect; }
  else { out.h = size; out.w = size * aspect; }
  return out;
}

/**
 * Stage look (Phase 6.3; Unity CastShadow): a cutout's soft cast shadow on
 * the floor, as if a warm key light stood at the upper left — the sprite's
 * silhouette in black at castAlpha, offset castOffsetPx (right / down) in
 * world space. Same placement arguments as drawSprite; draw it FIRST, under
 * everything else of its owner. No sprite → nothing (procedural shapes cast
 * nothing). Returns true if drawn.
 */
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
