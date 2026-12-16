import { ui } from "./uiManager.js";
import { rhythm } from "../core/rhythm.js";
import { getAudioContext, now as audioNow } from "../core/audio.js";
import { getSprite, loadSpriteGroup, isSpriteGroupLoaded } from "../core/sprite.js";
import { t as tr, tOr } from "../core/i18n.js";
import { drawTitleLogo } from "./uiKit.js";
import { CUTSCENES } from "../data/cutscenes.js";
import { CHARACTER_DEFS } from "../data/characters.js";
import { ENEMY_DEFS } from "../data/enemies.js";
import { POSE_SETS } from "../data/poses.js";

export const W = 960, H = 540;
const FADE_SECONDS = 0.6;
const STEP_HZ = 12;
const MAX_WAIT = 3;
const SEPIA = [1, 0.93, 0.8], MONO = [0.85, 0.85, 0.85];

export const HeroMotion = Object.freeze({ None: 0, RiseOneByOne: 1, RiseTogether: 2, Sink: 3, Fall: 4 });
export const Effect = Object.freeze({ None: 0, Flicker: 1, Pulse: 2, BeatGlow: 3 });

export const POSE_FIELDS = ["idle", "walkA", "walkB", "attack", "hurt", "turn", "pickup"];

export const cutsceneFlags = { introPlayed: false, autoPlay: defaultAutoPlay() };

function defaultAutoPlay() {
  try {
    const q = new URLSearchParams(globalThis.location?.search ?? "");
    return !q.has("debug") || q.has("cutscenes");
  } catch { return true; }
}

let _clockOverride = null;

export function setCutsceneClock(fn) { _clockOverride = fn ?? null; }

export function heroesFor(def, characterId) {
  const all = (def.heroes ?? []).filter(Boolean);
  if (!def.chosenHero) return all;
  const mine = all.find(h => h === characterId) ?? all[0];
  return mine ? [mine] : [];
}

export function advance(def, shot, shotStart, beatPos) {
  const shots = def.shots;
  while (beatPos - shotStart >= shots[shot].beats) {
    if (shot + 1 >= shots.length) return { shot, shotStart, done: true };
    shotStart += shots[shot].beats;
    shot++;
  }
  return { shot, shotStart, done: false };
}

export function currentLine(shot, t) {
  let key = null;
  for (const l of shot.lines ?? []) if (t >= l.atBeat) key = l.key;
  return key;
}

export function joltAt(shot, t, beatSec) {
  let x = 0, y = 0;
  for (const j of shot.jolts ?? []) {
    const k = t - j;
    if (k < 0 || k > 0.35) continue;
    const step = Math.floor(k * beatSec * STEP_HZ);
    const amp = 7 * (1 - k / 0.35);
    x = (step % 2 === 0 ? 1 : -1) * amp;
    y = (step % 3 - 1) * amp * 0.6;
  }
  return { x, y };
}

export function hopAt(shot, t) {
  return shot.hop > 0 && t - Math.floor(t) < 0.18 ? shot.hop : 0;
}

export function heroPoseAt(shot, t) {
  return shot.heroPoseAt >= 0 && t >= shot.heroPoseAt ? shot.heroPoseLater : shot.heroPose;
}

export function heroPlacement(shot, i, t, h, beatSec) {
  const spot = shot.heroSpots[i];
  const m = shot.heroMotion;
  if (m === HeroMotion.Fall) {
    const beats = Math.max(0.1, shot.motionBeats);
    let k = (t - shot.motionAt) / beats;
    if (k < 0 || k >= 1) return null;
    const steps = shot.motionBeats * beatSec * STEP_HZ;
    k = Math.floor(k * steps) / steps;
    return { top: -h + k * k * (H + h * 1.2), clip: false };
  }
  let lift = 0;
  if (m === HeroMotion.Sink) {

    let k = (t - shot.motionAt) / 0.5;
    if (k >= 1) return null;
    if (k > 0) {
      const steps = 0.5 * beatSec * STEP_HZ;
      k = Math.floor(k * steps) / steps;
      lift = k * k * h * 1.05;
    }
  } else if (m !== HeroMotion.None) {
    const start = m === HeroMotion.RiseOneByOne ? i : 0;
    let k = (t - start) / 0.4;
    if (k < 0) return null;
    const steps = 0.4 * beatSec * STEP_HZ;
    k = Math.floor(clamp01(k) * steps) / steps;
    const e = 1 - (1 - k) * (1 - k);
    lift = (1 - e) * h * 0.95;
    if (k >= 1 && t - start < 0.6) lift = -h * 0.03;
  }
  return { top: spot.feetY - h + lift, clip: true };
}

export function guestLift(shot, t, h, beatSec) {
  if (!(shot.guestSinkAt >= 0) || t <= shot.guestSinkAt) return 0;
  const beats = Math.max(0.1, shot.guestSinkBeats), steps = beats * beatSec * STEP_HZ;
  const k = Math.floor(clamp01((t - shot.guestSinkAt) / beats) * steps) / steps;
  return k * k * h * 1.05;
}

export function lightFills(shot, t) {
  const out = [];
  const hits = shot.hits ?? [];
  switch (shot.effect) {
    case Effect.Flicker:
      for (const h of hits) if (t >= h && t < h + 0.14) out.push([0, 0, 0, 0.5]);
      break;
    case Effect.Pulse:
      for (const h of hits) {
        const k = t - h;
        if (k >= 0 && k < 0.45) out.push([0.1, 0, 0, 0.5 * (1 - k / 0.45)]);
      }
      break;
    case Effect.BeatGlow:
      if (hits.length === 0) { out.push([1, 0.8, 0.5, 0.16 * (1 - (t - Math.floor(t)))]); break; }
      for (let i = 0; i < hits.length; i++) {
        const k = t - hits[i];
        if (k < 0 || k >= 0.8) continue;
        const strength = 0.22 * (1 - i / hits.length);
        out.push([1, 0.8, 0.5, strength * (1 - k / 0.8)]);
      }
      break;
  }
  return out;
}

export function ringSet(t) {
  const beat = Math.floor(t);
  const into = t - beat;
  const odd = ((beat % 2) + 2) % 2;
  return { radii: [0, 1, 2].map(r => 22 + r * 26 + odd * 10), alpha: 0.75 * (1 - into * 0.6) };
}

export function fadeToBlackAlpha(shot, t) {
  if (!shot.fadeToBlack) return 0;
  const u = clamp01(t / Math.max(0.01, shot.beats));
  return clamp01(u * 2 - 1);
}

function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }

export function drawOutlined(ctx, text, x, y, size, o, alpha = 1) {
  ctx.save();
  ctx.font = `bold ${size}px 'COR Marker', sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = `rgba(15, 10, 8, ${0.95 * alpha})`;
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    ctx.fillText(text, x + Math.cos(a) * o, y + Math.sin(a) * o);
  }
  ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
  ctx.fillText(text, x, y);
  ctx.restore();
}

export function drawSubtitle(ctx, text, alpha = 1) { drawOutlined(ctx, text, W / 2, H - 38, 21, 2, alpha); }

const TINT_MAX = 512;
const _tinted = new Map();

export function tintedCutout(key, tint, grey) {
  const img = getSprite(key);
  if (!img || !img.width || typeof document === "undefined") return null;
  const ck = `${key}|${tint.map(v => v.toFixed(3)).join(",")}|${grey ? 1 : 0}`;
  const hit = _tinted.get(ck);
  if (hit) return hit;
  const s = Math.min(1, TINT_MAX / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(img.width * s));
  c.height = Math.max(1, Math.round(img.height * s));
  const g = c.getContext("2d", { willReadFrequently: true });
  g.drawImage(img, 0, 0, c.width, c.height);
  try {
    const id = g.getImageData(0, 0, c.width, c.height);
    const d = id.data;
    for (let i = 0; i < d.length; i += 4) {
      if (grey) {
        const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        d[i] = l * tint[0]; d[i + 1] = l * tint[1]; d[i + 2] = l * tint[2];
      } else {
        d[i] *= tint[0]; d[i + 1] *= tint[1]; d[i + 2] *= tint[2];
      }
    }
    g.putImageData(id, 0, 0);
  } catch {   }
  _tinted.set(ck, c);
  return c;
}

let _vignette = null;
function vignette() {
  if (_vignette || typeof document === "undefined") return _vignette;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d");
  const grad = g.createRadialGradient(W / 2, H / 2, 330, W / 2, H / 2, 620);
  grad.addColorStop(0, "rgba(0,0,0,0)");
  grad.addColorStop(1, "rgba(0,0,0,0.55)");
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);
  _vignette = c;
  return c;
}

export function poseSprite(posesName, pose, plainKey) {
  const set = posesName ? POSE_SETS[posesName] : null;
  for (const k of [set?.[POSE_FIELDS[pose] ?? "idle"], set?.idle, plainKey]) {
    if (k && getSprite(k)) return k;
  }
  return null;
}

export class CutsceneOverlay {

  constructor(def, { name = null, characterId = null, waitFor = null, onDone = null } = {}) {
    this.def = def;
    this.name = name;
    this.heroes = heroesFor(def, characterId);
    this.captureInput = true;
    this.finished = false;
    this.shot = 0;
    this.shotStart = 0;
    this.fade = -1;
    this.alpha = 1;
    this.started = false;
    this._waited = 0;
    this._waitDone = !waitFor;
    this._dtSec = 0;
    this._useAudio = true;
    this._onDone = onDone;
    this.prevBpm = 0;
    if (waitFor) Promise.resolve(waitFor).finally(() => { this._waitDone = true; });
    loadSpriteGroup("cutscenes");
  }

  get ending() { return this.fade >= 0; }
  get beatSeconds() { return 60 / Math.max(1, this.def.bpm); }
  get currentShot() { return this.def.shots[Math.min(this.shot, this.def.shots.length - 1)]; }

  get elapsed() { return this.started ? this.beatPos() - this.shotStart : 0; }

  onPush() {
    this.prevBpm = rhythm.running ? rhythm.bpm : 0;
    if (rhythm.running) rhythm.setBpm(this.def.bpm);
    else rhythm.start({ bpm: this.def.bpm });
    this._shotChanged();
  }

  onPop() {
    if (this.prevBpm > 0 && rhythm.running) rhythm.setBpm(this.prevBpm);
    rhythm.setBeepQuiet("cutscene", false);
    const done = this._onDone;
    this._onDone = null;
    done?.(this);
  }

  beatPos() {
    if (_clockOverride) return _clockOverride();
    if (this._useAudio && rhythm.running) return (audioNow() - rhythm.startTime) / rhythm.beatDuration;
    return this._dtSec / this.beatSeconds;
  }

  _start() {
    this.started = true;
    let audioOk = true;
    try { audioOk = getAudioContext().state === "running"; } catch { audioOk = false; }
    this._useAudio = audioOk;

    this.shotStart = Math.ceil(this.beatPos() - 0.15);
  }

  _shotChanged() { rhythm.setBeepQuiet("cutscene", !!this.currentShot.silent); }

  next() {
    if (this.fade >= 0) return;
    if (this.shot + 1 >= this.def.shots.length) { this.fade = 0; return; }
    this.shot++;
    this.shotStart = this.started ? this.beatPos() : this.shotStart;
    this._shotChanged();
  }

  skip() { if (this.fade < 0) this.fade = 0; }

  update(dt) {
    if (!this.started) {
      this._waited += dt;
      const ready = this._waitDone && isSpriteGroupLoaded("cutscenes");
      if (ready || this._waited >= MAX_WAIT) this._start();
    } else {
      this._dtSec += dt;
    }
    if (this.fade >= 0) {
      this.fade += dt;
      this.alpha = 1 - clamp01(this.fade / FADE_SECONDS);
      if (this.fade >= FADE_SECONDS) this.finished = true;
      return;
    }
    if (!this.started) return;
    const r = advance(this.def, this.shot, this.shotStart, this.beatPos());
    if (r.shot !== this.shot) { this.shot = r.shot; this._shotChanged(); }
    this.shotStart = r.shotStart;
    if (r.done) this.fade = 0;
  }

  onKey(key) {
    if (key === "escape") this.skip();
    else if (key === "space" || key === "enter") this.next();
    return true;
  }

  onClick() { this.next(); return true; }

  render(ctx) {
    if (this.alpha >= 1) { this._draw(ctx); return; }

    const layer = fadeLayer();
    if (!layer) return;
    const g = layer.getContext("2d");
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, W, H);
    this._draw(g);
    ctx.save();
    ctx.globalAlpha = this.alpha;
    ctx.drawImage(layer, 0, 0);
    ctx.restore();
  }

  _draw(ctx) {
    ctx.save();
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, W, H);
    if (this.started) {
      const s = this.currentShot;
      const t = Math.max(0, this.elapsed);
      this._drawShot(ctx, s, t);

      if (s.titleLogo) {

        drawTitleLogo(ctx, 1 + (1 - (t - Math.floor(t))) * 0.04);
      } else if (s.titleKey) {
        drawOutlined(ctx, tOr(s.titleKey, "CALL OF RYTHULHU"), W / 2, 282, 58, 3);
      }
      const line = currentLine(s, t);
      if (line) drawSubtitle(ctx, tOr(line, line));
    }
    ctx.font = "10px 'COR Marker', sans-serif";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(255,255,255,0.45)";
    ctx.fillText(tr("cutscene.skipHint"), 946, 20);
    ctx.restore();
  }

  _drawShot(ctx, s, t) {
    const beatSec = this.beatSeconds;
    const u = clamp01(t / Math.max(0.01, s.beats));
    const jolt = joltAt(s, t, beatSec);
    const hop = hopAt(s, t);

    const panel = s.panel ? getSprite(s.panel) : null;
    if (panel) {
      const zoom = 1 + s.push * u;
      const pw = W * zoom, ph = W * 768 / 1344 * zoom;
      ctx.drawImage(panel, (W - pw) / 2 + jolt.x, (H - ph) / 2 + jolt.y - hop * 0.5, pw, ph);
    }
    if (s.darken > 0) fill(ctx, [0, 0, 0, s.darken]);

    this._drawRings(ctx, s, t);
    this._drawGuest(ctx, s, t, jolt);
    this._drawHeroes(ctx, s, t, { x: jolt.x, y: jolt.y - hop });
    for (const c of lightFills(s, t)) fill(ctx, c);
    const black = fadeToBlackAlpha(s, t);
    if (black > 0) fill(ctx, [0, 0, 0, black]);

    const v = vignette();
    if (v) ctx.drawImage(v, 0, 0);
  }

  _drawGuest(ctx, s, t, jolt) {
    const def = s.guest ? ENEMY_DEFS[s.guest] : null;
    const spot = s.guestSpot;
    if (!def || !spot || spot.height <= 0) return;
    let poses = def.poses, plain = def.sprite;
    if (s.guestLastPhase) {
      if (def.posesPhase3) poses = def.posesPhase3;
      if (def.spritePhase3) plain = def.spritePhase3;
    }
    const lit = 1 - s.darken;
    const tint = s.mono ? MONO.map(v => v * lit) : SEPIA.map(v => v * 0.85);
    const h = spot.height;
    const top = spot.feetY - h + guestLift(s, t, h, this.beatSeconds) + jolt.y;
    drawCutout(ctx, poseSprite(poses, s.guestPose, plain), tint, s.mono, spot.x + jolt.x, top, h, spot.feetY + jolt.y + 2);
  }

  _drawHeroes(ctx, s, t, jolt) {
    const spots = s.heroSpots ?? [];
    if (spots.length === 0) return;
    const pose = heroPoseAt(s, t);
    const lit = 1 - s.darken;
    const tint = s.mono ? MONO.map(v => v * lit) : SEPIA;
    for (let i = 0; i < spots.length && i < this.heroes.length; i++) {
      const hero = CHARACTER_DEFS[this.heroes[i]];
      if (!hero) continue;
      const spot = spots[i];
      const h = spot.height;
      const p = heroPlacement(s, i, t, h, this.beatSeconds);
      if (!p) continue;
      const key = poseSprite(hero.poses, pose, hero.sprite);
      drawCutout(ctx, key, tint, s.mono, spot.x + jolt.x, p.top + jolt.y, h, p.clip ? spot.feetY + jolt.y + 2 : null);
    }
  }

  _drawRings(ctx, s, t) {
    const rings = s.rings ?? [];
    if (rings.length === 0 && !s.ringsAtHeroes) return;
    const set = ringSet(t);
    ctx.save();
    ctx.strokeStyle = `rgba(20, 15, 13, ${set.alpha})`;
    ctx.lineWidth = 2;
    const around = (cx, cy, scale) => {
      for (const r of set.radii) {
        const rx = r * scale, ry = rx * 0.26;
        ctx.beginPath();
        for (let k = 0; k < 28; k++) {
          const a = k * Math.PI * 2 / 28;
          const x = cx + Math.cos(a) * rx, y = cy + Math.sin(a) * ry;
          if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.stroke();
      }
    };
    for (const p of rings) around(p.x, p.y, 1.6);
    if (s.ringsAtHeroes) for (const spot of s.heroSpots ?? []) around(spot.x, spot.feetY, spot.height / 140);
    ctx.restore();
  }
}

function fill(ctx, [r, g, b, a]) {
  ctx.fillStyle = `rgba(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}, ${a})`;
  ctx.fillRect(0, 0, W, H);
}

export function drawCutout(ctx, key, tint, grey, cx, top, h, clipBottom = null) {
  ctx.save();
  if (clipBottom != null) {
    ctx.beginPath();
    ctx.rect(0, 0, W, clipBottom);
    ctx.clip();
  }
  const img = key ? tintedCutout(key, tint, grey) : null;
  if (img) {
    const w = h * img.width / Math.max(1, img.height);
    ctx.drawImage(img, cx - w / 2, top, w, h);
  } else {
    const k = grey ? 0.299 * 0.55 + 0.587 * 0.42 + 0.114 * 0.28 : 0;
    const base = grey ? [k, k, k] : [0.55, 0.42, 0.28];
    ctx.fillStyle = `rgb(${base.map((v, i) => Math.round(v * tint[i] * 255)).join(",")})`;
    ctx.strokeStyle = "rgba(20,15,10,0.9)";
    ctx.lineWidth = 2;
    const w = h * 0.42;
    ctx.beginPath();
    ctx.arc(cx, top + h * 0.2, h * 0.16, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    ctx.fillRect(cx - w / 2, top + h * 0.36, w, h * 0.64);
    ctx.strokeRect(cx - w / 2, top + h * 0.36, w, h * 0.64);
  }
  ctx.restore();
}

let _fadeLayer = null;
function fadeLayer() {
  if (!_fadeLayer && typeof document !== "undefined") {
    _fadeLayer = document.createElement("canvas");
    _fadeLayer.width = W; _fadeLayer.height = H;
  }
  return _fadeLayer;
}

export function activeCutscene() {
  return ui.stack.find(o => o instanceof CutsceneOverlay) ?? null;
}

export function playCutscene(nameOrDef, opts = {}) {
  const def = typeof nameOrDef === "string" ? CUTSCENES[nameOrDef] : nameOrDef;
  if (!def || !def.shots?.length) return null;
  const o = new CutsceneOverlay(def, { name: typeof nameOrDef === "string" ? nameOrDef : null, ...opts });
  ui.push(o);
  return o;
}

export function tryPlayIntro(opts = {}) {
  if (cutsceneFlags.introPlayed || !cutsceneFlags.autoPlay) return null;
  cutsceneFlags.introPlayed = true;
  return playCutscene("Intro", opts);
}

export function tryPlayDeath(opts = {}) {
  return cutsceneFlags.autoPlay ? playCutscene("Death", opts) : null;
}

export function tryPlayVictory(opts = {}) {
  return cutsceneFlags.autoPlay ? playCutscene("Victory", opts) : null;
}
