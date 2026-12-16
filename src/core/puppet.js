import { FlipState } from "./flipState.js";
import { getStep, stageHash } from "./stageLook.js";
import { STAGE_LOOK } from "../data/stageLook.js";
import { getSprite, getSilhouette, getTinted, fitSize, drawPuppetStick, spriteInfo, STICK_SPRITE_KEYS } from "./sprite.js";
import { rhythm } from "./rhythm.js";
import { now } from "./audio.js";
import { danceNow, REST as DANCE_REST } from "./beatDance.js";
import { emit } from "./particles.js";
import { blitCache } from "./postFx.js";
import { madness } from "./madness.js";
import { resolveTierArt } from "./tierArt.js";
import { POSE_SETS } from "../data/poses.js";
import * as Ink from "./ink.js";
import { madBody } from "./puppetMadness.js";

const DEG = Math.PI / 180;

export const FLASH_BORDER_PX = 4;

let _seeds = 0;

export function resetPuppetSeeds() { _seeds = 0; }

const _fit = { w: 0, h: 0 };
const _tr = { tier: 0, body: null, poses: null };
const _blotPts = [];

const BLOT_REACH = 0.84;
const hasSpriteLoaded = (key) => getSprite(key) !== null;

export const PoseKind = Object.freeze({
  Idle: "idle", WalkA: "walkA", WalkB: "walkB", Attack: "attack", Hurt: "hurt", Turn: "turn", Pickup: "pickup",
});

export const AttackHold = 0.25, HurtHold = 0.3, TurnHold = 0.3, PickupHold = 0.8;

const _long = (key) => { const i = key && spriteInfo(key); return i && i.sw > 0 ? Math.max(i.sw, i.sh) : 0; };

export function poseLongRatio(set, key) {
  const li = set ? _long(set.idle) : 0, lp = _long(key);
  return li > 0 && lp > 0 ? lp / li : 1;
}

export function poseHeightDelta(set, key) {
  const li = set ? _long(set.idle) : 0, ip = key && spriteInfo(key), ii = set && spriteInfo(set.idle);
  return li > 0 && ip && ip.sh > 0 ? (ip.sh - ii.sh) / li : 0;
}

export function walkFrame(set, beats, swayOnly) {
  const phase = ((Math.floor(beats * (swayOnly ? 2 : 4)) % 4) + 4) % 4;
  if (phase === 0) return PoseKind.WalkA;
  if (phase === 2) return set.walkB ? PoseKind.WalkB : PoseKind.WalkA;
  return PoseKind.Idle;
}

export function choosePoseKind(set, t, moving, idleSway, beats) {
  if (!set) return PoseKind.Idle;
  if (t.hurt > 0 && set.hurt) return PoseKind.Hurt;
  if (t.pickup > 0 && set.pickup) return PoseKind.Pickup;
  if (t.attack > 0 && set.attack) return PoseKind.Attack;
  if (t.turn > 0 && set.turn) return PoseKind.Turn;
  if ((moving || idleSway) && set.walkA) return walkFrame(set, beats, idleSway && !moving);
  return PoseKind.Idle;
}

export const LandHold = 0.14;

export function entranceAt(dropT, dur, heightPx, popUp, landT, stepHz, out) {
  out.waiting = !Number.isNaN(dropT) && dropT < 0;
  out.entering = !Number.isNaN(dropT) && dropT < dur;
  out.lift = 0; out.shadowK = 1; out.sx = 1; out.sy = 1; out.posed = false;
  if (landT >= 0 && landT < LandHold) { out.sx = 1.22; out.sy = 0.8; out.posed = true; return out; }
  if (!out.entering) return out;

  const t0 = Math.max(0, dropT);
  const t = stepHz > 0 ? Math.floor(t0 * stepHz) / stepHz : t0;
  const f = Math.min(1, Math.max(0, t / dur));
  out.posed = true;
  if (popUp) {
    out.shadowK = f;
    out.sy = Math.max(0.04, f * (2 - f));
    return out;
  }
  out.lift = heightPx * (1 - f * f);
  out.shadowK = 0.35 + 0.65 * f;
  out.sx = 0.9; out.sy = 1.12;
  return out;
}

export function hitPoseAt(t, side, d, out) {
  out.on = t >= 0 && t < d.hitReactTime;
  out.phase = 0; out.sx = 1; out.sy = 1; out.tiltDeg = 0;
  if (!out.on) return out;
  const f = t / d.hitReactTime, a = d.hitSquash;
  if (f < 0.45) { out.phase = 1; out.sx = 1 + a; out.sy = 1 - a; out.tiltDeg = side * d.hitTiltDeg; }
  else { out.phase = 2; out.sx = 1 - a * 0.4; out.sy = 1 + a * 0.5; out.tiltDeg = side * d.hitTiltDeg * 0.4; }
  return out;
}

let _beatsOverride = null;

export function setPoseBeatsOverride(b) { _beatsOverride = b; }

export class Puppet {
  constructor(o = {}) {

    this.sizePx = o.sizePx ?? 80;
    this.drawScale = o.drawScale ?? 1.1;
    this.bobAmpPx = o.bobAmpPx ?? 2;
    this.shadowAlpha = o.shadowAlpha ?? 0.45;
    this.shadowOffsetPx = o.shadowOffsetPx ?? 2;
    this.shadowRyPx = o.shadowRyPx ?? 4;
    this.stickMinWidthPx = o.stickMinWidthPx ?? 4;
    this.stickWidthDivisor = o.stickWidthDivisor ?? 14;
    this.flashAlpha = o.flashAlpha ?? 0.5;
    this.edgeFade = o.edgeFade ?? true;
    this.fallbackColor = o.fallbackColor ?? "#7ad7ff";
    this.spriteKey = o.spriteKey ?? null;
    this.stickVariant = o.stickVariant ?? -1;
    this.drawnFacingLeft = false;

    this.flip = new FlipState({ initialFacing: o.facing ?? 1, duration: 0.18 });
    this.bodyAlpha = 1;
    this.bodyVisible = true;
    this.flashing = false;
    this.stickVisible = true;
    this.shadowVisible = true;
    this.hoverPx = 0;
    this.bodyFilter = "none";
    this.bodyTint = null;

    this.poses = o.poses ?? null;

    this.madness = false;
    this.horror = null;
    this.horrorPhase = 1;
    this.drawnTier = 0;
    this._tierBody = null;
    this._tierPoses = null;
    this._tierArtSeen = undefined;
    this._blotStep = null;
    this.wounds = null;
    this._wvShown = 0;
    this.repaints = 0;
    this.idleSway = false;
    this._t = { attack: 0, hurt: 0, turn: 0, pickup: 0 };
    this._moving = false;
    this._lastFlipTarget = 0;
    this._wasFlashing = false;
    this._clock = 0;
    this.shownPose = PoseKind.Idle;
    this._poseKey = null;

    this.walkPhase = o.walkPhase ?? 0;
    this.walkAmp = 0;
    this.rockAngle = 0;
    this.rawBobPx = 0;

    this.seed = ++_seeds;
    this._heldStep = null;
    this._rock = 0; this._bob = 0; this._scaleX = this.flip.getScaleX(); this._edge = 0;
    this._jx = 0; this._jy = 0; this._jdeg = 0; this._jscale = 0;
    this._dance = DANCE_REST;

    this._dropT = NaN; this._dropDur = 0; this._dropHeightPx = 0; this._popUp = false; this._landT = -1;
    this._en = { waiting: false, entering: false, lift: 0, shadowK: 1, sx: 1, sy: 1, posed: false };
    this.onLanded = null;
    this._at = null;

    this._hitT = -1; this._hits = 0; this._hitSide = 1;
    this._hp = { on: false, phase: 0, sx: 1, sy: 1, tiltDeg: 0 };
  }

  get reacting() { return this._hitT >= 0 && this._hitT < STAGE_LOOK.hitReactTime; }

  _startHitReaction() {
    const d = STAGE_LOOK;
    if (!(d.hitReactTime > 0)) return;
    this._hitT = 0;
    this._hits++;
    this._hitSide = stageHash(this.seed, this._hits, 40) > 0 ? 1 : -1;
    if (d.hitScraps > 0 && this.bodyVisible && this._at) {
      emit({ x: this._at.x, y: this._at.y - this.sizePx * 0.6, count: d.hitScraps, speed: 120, color: "#d8b98a",
        size: 3.2, life: 0.6, spread: Math.PI * 0.9, angle: -Math.PI / 2, gravity: 420 });
    }
  }

  _hit() {
    hitPoseAt(this._hitT, this._hitSide, STAGE_LOOK, this._hp);
    if (this._hp.on && this.entering) { this._hp.on = false; this._hp.phase = 0; this._hp.tiltDeg = 0; }
    return this._hp;
  }

  _rot() {
    const hp = this._hit();
    return this._rock + (this._jdeg - (hp.on ? hp.tiltDeg : 0)) * DEG;
  }

  dropIn(delay, heightPx = 260, duration = 0.36) {
    this._dropT = -Math.max(0, delay);
    this._dropDur = Math.max(0.05, duration);
    this._dropHeightPx = heightPx;
    this._landT = -1;
    this._popUp = false;
  }

  popUp(delay, duration = 0.6) {
    this.dropIn(delay, 0, duration);
    this._popUp = true;
  }

  get entering() { return !Number.isNaN(this._dropT) && this._dropT < this._dropDur; }

  get liftPx() { return this._entrance().lift; }

  get waitingToEnter() { return !Number.isNaN(this._dropT) && this._dropT < 0; }

  tickEntrance(dt) {
    if (this._hitT >= 0) this._hitT += dt;
    if (this._landT >= 0) { if (this._landT < LandHold) this._landT += dt; return; }
    if (Number.isNaN(this._dropT)) return;
    this._dropT += dt;
    if (this._dropT < this._dropDur) return;
    this._landT = 0;
    if (this._at) {
      emit({ x: this._at.x, y: this._at.y, count: 7 + Math.trunc(this.sizePx / 20), speed: 110,
        color: "#c9a46a", size: 3, life: 0.4, spread: Math.PI, angle: -Math.PI / 2 });
    }
    this.onLanded?.(this);
  }

  _entrance() {
    return entranceAt(this._dropT, this._dropDur, this._dropHeightPx, this._popUp, this._landT,
      STAGE_LOOK.stepHz, this._en);
  }

  _squash() {
    const en = this._en;
    const hp = this._hit();
    if (hp.on) return hp;
    return en.posed ? en : this._dance;
  }

  triggerAttack(seconds = AttackHold) { this._t.attack = Math.max(this._t.attack, seconds); }

  triggerPickup(seconds = PickupHold) { this._t.pickup = Math.max(this._t.pickup, seconds); }

  get showingPickup() { return this._t.pickup > 0; }

  triggerTurn(seconds = TurnHold) { this._t.turn = Math.max(this._t.turn, seconds); }

  triggerHurt(seconds = HurtHold) { this._t.hurt = Math.max(this._t.hurt, seconds); }

  setPoses(set) {
    if (set === this.poses) return;
    this.poses = set ?? null;
    this._heldStep = null;
  }

  tickWalk(dt, moving) {
    this._moving = moving;
    const t = this._t;
    t.attack = Math.max(0, t.attack - dt);
    t.hurt = Math.max(0, t.hurt - dt);
    t.turn = Math.max(0, t.turn - dt);
    t.pickup = Math.max(0, t.pickup - dt);
    this._clock += dt;

    if (this.flip.target !== this._lastFlipTarget) {
      if (this._lastFlipTarget !== 0) t.turn = TurnHold;
      this._lastFlipTarget = this.flip.target;
    }
    if (moving) this.walkPhase += dt * 9;
    this.walkAmp += ((moving ? 1 : 0) - this.walkAmp) * Math.min(1, dt * 10);
    this.rockAngle = Math.sin(this.walkPhase) * 0.12 * this.walkAmp;
    this.flip.update(dt);
    this.tickEntrance(dt);
  }

  tickBob(beatPhase) {
    this.rawBobPx = Math.sin(beatPhase * Math.PI * 2) * this.bobAmpPx;
  }

  get shownPoses() { return this._tierBody ? this._tierPoses : this.poses; }

  get blotting() { const k = this._blotStep === null ? -1 : getStep() - this._blotStep; return k >= 0 && k <= 1; }

  _resolveTier() {
    const art = this.madness ? this.horror : null;
    const r = resolveTierArt(art, madness.tier, this.horrorPhase, hasSpriteLoaded, _tr);
    this.drawnTier = r.tier;
    const set = r.poses ? POSE_SETS[r.poses] ?? null : null;
    const first = this._tierArtSeen !== art;
    this._tierArtSeen = art;
    if (r.body === this._tierBody && set === this._tierPoses) return;
    this._tierBody = r.body;
    this._tierPoses = set;
    this._heldStep = null;
    if (!first) this._blotStep = getStep();
  }

  sample() {
    const d = STAGE_LOOK;
    this._resolveTier();

    if (this.flashing && !this._wasFlashing) { this._t.hurt = HurtHold; this._startHitReaction(); }
    this._wasFlashing = this.flashing;
    if (!(d.stepHz > 0)) {
      this._rock = this.rockAngle; this._bob = this.rawBobPx;
      this._scaleX = this.flip.getScaleX(); this._edge = this.flip.getEdgeOnness();
      this._jx = this._jy = this._jdeg = this._jscale = 0;
      this._dance = danceNow(d.dancePuppets);
      this._choosePose();
      this._wvShown = this.wounds ? this.wounds.version : 0;
      return;
    }
    const step = getStep();
    if (step === this._heldStep) return;
    this._heldStep = step;
    this._rock = this.rockAngle;
    this._bob = this.rawBobPx;
    this._scaleX = this.flip.getScaleX();
    this._edge = this.flip.getEdgeOnness();
    this._dance = danceNow(d.dancePuppets);
    this._choosePose();
    this._wvShown = this.wounds ? this.wounds.version : 0;
    const k = this.sizePx / 80;
    this._jx = stageHash(this.seed, step, 0) * d.jitterPx * k;
    this._jy = -stageHash(this.seed, step, 1) * d.jitterPx * k;
    this._jdeg = -stageHash(this.seed, step, 2) * d.jitterDeg;
    this._jscale = stageHash(this.seed, step, 3) * d.jitterScale;
  }

  _choosePose() {
    const set = this.shownPoses;
    let beats = _beatsOverride;
    if (beats === null) {
      beats = rhythm.running ? (now() - rhythm.startTime) / rhythm.beatDuration : this._clock;
    }
    const kind = choosePoseKind(set, this._t, this._moving, this.idleSway, beats);
    this.shownPose = kind;
    this._poseKey = set ? (set[kind] ?? null) : null;
  }

  _body() {
    const b = this._bd ?? (this._bd = { img: null, key: null, w: 0, h: 0, oy: 0 });

    const baseKey = this.spriteKey && this._tierBody && getSprite(this.spriteKey) ? this._tierBody : this.spriteKey;
    const base = baseKey ? getSprite(baseKey) : null;
    b.img = base; b.key = baseKey; b.oy = 0;
    if (!base) { b.w = b.h = 0; return b; }
    const size = this.sizePx * this.drawScale;
    const pk = this._poseKey, pimg = pk ? getSprite(pk) : null;
    if (pimg) {
      const set = this.shownPoses;
      fitSize(pk, size * poseLongRatio(set, pk), _fit);
      b.img = pimg; b.key = pk;
      b.oy = -size * poseHeightDelta(set, pk) / 2;
    } else fitSize(baseKey, size, _fit);
    b.w = _fit.w; b.h = _fit.h;
    return b;
  }

  invalidate() { this._heldStep = null; }

  get bobPx() { this.sample(); return this._bob; }

  get jitterX() { this.sample(); return this._jx; }
  get jitterY() { this.sample(); return this._jy; }

  get shownScaleX() { this.sample(); return this._scaleX; }

  _img() { return this._body().img; }

  render(ctx, cx, feetY, fallback = null) {

    const at = this._at ?? (this._at = { x: 0, y: 0 });
    at.x = cx; at.y = feetY;
    this.sample();

    if (this._entrance().waiting) return;

    const img = this._img();
    if (!img || typeof document === "undefined" || !STAGE_LOOK.puppetCache) {
      this._paint(ctx, cx, feetY, fallback, img);
      return;
    }

    const m = ctx.getTransform();
    if (m.b !== 0 || m.c !== 0 || m.a <= 0 || m.a !== m.d) { this._paint(ctx, cx, feetY, fallback, img); return; }

    if (this._cacheStale(img) || Math.abs(this._ck.scale / m.a - 1) >= 0.05) {
      this._ck.scale = m.a;
      this._repaint(img, m.a);
    }
    const sc = this._ck.scale;
    const c = this._cache;
    if (!c || !(c._w > 0)) return;
    const r = m.a / sc;
    const dx = m.a * (cx + c._x) + m.e, dy = m.a * (feetY + c._y) + m.f;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    blitCache(ctx, c, c._w, c._h, dx, dy, r);
    ctx.restore();
  }

  _cacheStale(img) {
    const k = this._ck ?? (this._ck = { scale: 1 });
    const d = STAGE_LOOK;
    if (k.step === this._heldStep && k.img === img && k.bv === this.bodyVisible && k.sv === this.stickVisible
      && k.shv === this.shadowVisible && k.fl === this.flashing && k.a === this.bodyAlpha && k.f === this.bodyFilter && k.bt === this.bodyTint
      && k.hv === this.hoverPx && k.dl === this.drawnFacingLeft && k.cs === d.castShadows && k.var === this.stickVariant
      && k.stk === (this.stickVariant >= 0 ? getSprite(STICK_SPRITE_KEYS[this.stickVariant % STICK_SPRITE_KEYS.length]) : null)
      && k.stepHz === d.stepHz && k.esx === this._en.sx && k.esy === this._en.sy && k.el === this._en.lift
      && k.ek === this._en.shadowK && k.ep === this._en.posed && k.blot === this.blotting && k.mt === this._madTier() && k.wv === this._woundsVersion() && k.hph === this._hit().phase && k.hsd === this._hitSide && (d.stepHz > 0 || (k.rock === this.rockAngle && k.bob === this.rawBobPx && k.sx === this.flip.getScaleX() && k.dn === this._dance))) return false;
    k.step = this._heldStep; k.img = img; k.bv = this.bodyVisible; k.sv = this.stickVisible; k.shv = this.shadowVisible;
    k.fl = this.flashing; k.a = this.bodyAlpha; k.f = this.bodyFilter; k.bt = this.bodyTint; k.hv = this.hoverPx; k.dl = this.drawnFacingLeft;
    k.cs = d.castShadows; k.var = this.stickVariant; k.stepHz = d.stepHz;
    k.stk = this.stickVariant >= 0 ? getSprite(STICK_SPRITE_KEYS[this.stickVariant % STICK_SPRITE_KEYS.length]) : null;
    k.rock = this.rockAngle; k.bob = this.rawBobPx; k.sx = this.flip.getScaleX();
    k.dn = this._dance;
    k.hph = this._hit().phase; k.hsd = this._hitSide; k.blot = this.blotting;
    k.mt = this._madTier(); k.wv = this._woundsVersion();
    k.esx = this._en.sx; k.esy = this._en.sy; k.el = this._en.lift; k.ek = this._en.shadowK; k.ep = this._en.posed;
    return true;
  }

  _repaint(img, scale) {
    this.repaints++;
    const d = STAGE_LOOK;
    const w = this.sizePx, h = this.sizePx;
    const bd = this._body();
    const js = 1 + this._jscale;
    const sq = this._squash();
    const px = this._jx, py = this._bob + this._jy - this.hoverPx - this._en.lift;
    const rot = this._rot();
    const cos = Math.cos(rot), sin = Math.sin(rot);
    let x0 = -w / 2 - 1, x1 = w / 2 + 1, y0 = 0, y1 = this.shadowOffsetPx + this.shadowRyPx + 1;
    const co = d.castShadows ? d.castOffsetPx : null;
    const add = (lx, ly) => {
      const x = px + lx * cos - ly * sin, y = py + lx * sin + ly * cos;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (co) {
        if (x + co.x < x0) x0 = x + co.x; if (x + co.x > x1) x1 = x + co.x;
        if (y + co.y < y0) y0 = y + co.y; if (y + co.y > y1) y1 = y + co.y;
      }
    };

    const fb = Math.max(this.flashing ? FLASH_BORDER_PX + 1 : 0, this._madTier() > 0 ? 5 : 0);
    const hx = Math.max(bd.w / 2 * js * sq.sx + fb, w / 2 * sq.sx + 2);
    const bhs = bd.h * js * sq.sy;
    const cyb = -h / 2 + bd.oy * js - (sq.sy - 1) * bd.h * js / 2;
    const top = Math.min(cyb - bhs / 2 - fb, -h * sq.sy - 2), bot = Math.max(cyb + bhs / 2 + fb, 2);
    add(-hx, top); add(hx, top); add(-hx, bot); add(hx, bot);
    if (this.blotting && this.bodyVisible) {
      const br = BLOT_REACH * this.sizePx;
      add(-br, cyb - br); add(br, cyb - br); add(-br, cyb + br); add(br, cyb + br);
    }
    if (this.stickVisible) {
      const L = h * 0.55, sw = Math.max(this.stickMinWidthPx, w / this.stickWidthDivisor) * 1.2 + 1;
      add(-sw, -this._bob - L * 0.65); add(sw, -this._bob - L * 0.65); add(-sw, -this._bob + L); add(sw, -this._bob + L);
    }
    if (this.shadowVisible) {
      const fx = w / 2 * this._en.shadowK + 1, fy = this.shadowOffsetPx + this.shadowRyPx * this._en.shadowK + 1;
      if (-fx < x0) x0 = -fx; if (fx > x1) x1 = fx; if (fy > y1) y1 = fy;
    }
    const pad = 2;
    x0 = Math.floor((x0 - pad) * scale) / scale; y0 = Math.floor((y0 - pad) * scale) / scale;
    const cw = Math.ceil((x1 + pad - x0) * scale), ch = Math.ceil((y1 + pad - y0) * scale);
    let c = this._cache;
    if (!c) c = this._cache = document.createElement("canvas");

    if (c.width < cw || c.height < ch || c.width > cw + 24 || c.height > ch + 24) { c.width = cw + 12; c.height = ch + 12; }
    c._x = x0; c._y = y0; c._w = cw; c._h = ch;
    const g = c.getContext("2d");
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.clearRect(0, 0, cw, ch);
    g.setTransform(scale, 0, 0, scale, -x0 * scale, -y0 * scale);
    this._paint(g, 0, 0, null, img);
  }

  _madTier() { return this.madness ? madness.tier : 0; }

  _woundsVersion() { return this._madTier() > 0 ? this._wvShown : 0; }

  _paint(ctx, cx, feetY, fallback, img) {
    const d = STAGE_LOOK;
    const madTier = img ? this._madTier() : 0;
    let res = 1;
    if (madTier > 0) { const m = ctx.getTransform(); res = Math.min(2, Math.max(1, Math.round(Math.hypot(m.a, m.b) * 4) / 4)); }
    const w = this.sizePx, h = this.sizePx;
    const sx = this._scaleX * (this.drawnFacingLeft ? -1 : 1);
    const en = this._en;
    const px = cx + this._jx;
    const py = feetY + this._bob + this._jy - this.hoverPx - en.lift;
    const rot = this._rot();
    const edgeAlpha = this.edgeFade ? 1 - this._edge * 0.4 : 1;
    const alpha = this.bodyAlpha * edgeAlpha;
    const js = 1 + this._jscale;

    const sq = this._squash(), dsx = sq.sx, dsy = sq.sy;
    let bw = 0, bh = 0, oy = 0, key = this.spriteKey;
    if (img) { const bd = this._body(); bw = bd.w; bh = bd.h; oy = bd.oy * js - (dsy - 1) * bh * js / 2; key = bd.key; }

    if (img && d.castShadows && this.bodyVisible && alpha > 0.01) {
      const sil = getSilhouette(key);
      if (sil) {
        const a0 = ctx.globalAlpha;
        ctx.save();
        ctx.globalAlpha = a0 * d.castAlpha * alpha;
        ctx.translate(px + d.castOffsetPx.x, py + d.castOffsetPx.y);
        if (rot) ctx.rotate(rot);
        ctx.translate(0, -h / 2 + oy);
        ctx.scale(sx * js * dsx, js * dsy);
        ctx.drawImage(sil, -bw / 2, -bh / 2, bw, bh);
        ctx.restore();
      }
    }

    if (this.stickVisible) {
      ctx.save();
      ctx.translate(px, py);
      if (rot) ctx.rotate(rot);
      ctx.scale(sx, 1);
      drawPuppetStick(ctx, 0, -this._bob, h * 0.55,
        Math.max(this.stickMinWidthPx, w / this.stickWidthDivisor), this.stickVariant);
      ctx.restore();
    }

    if (this.shadowVisible) {
      const k = en.shadowK;
      ctx.fillStyle = `rgba(0,0,0,${this.shadowAlpha})`;
      ctx.beginPath();
      ctx.ellipse(cx, feetY + this.shadowOffsetPx, Math.max(0.01, w / 2 * k), Math.max(0.01, this.shadowRyPx * k), 0, 0, Math.PI * 2);
      ctx.fill();
    }

    if (!this.bodyVisible) return;

    const a0 = ctx.globalAlpha;
    ctx.save();
    ctx.translate(px, py);
    if (rot) ctx.rotate(rot);
    ctx.translate(0, -h / 2);
    if (img) {
      ctx.translate(0, oy);
      ctx.scale(sx * js * dsx, js * dsy);
      if (this.flashing) {

        const sil = getSilhouette(key, "#fff");
        if (sil) {
          const grow = 1 + FLASH_BORDER_PX * 2 / Math.max(0.01, Math.max(bw, bh));
          ctx.globalAlpha = a0 * Math.max(this.flashAlpha, 0.85) * this.bodyAlpha;
          ctx.drawImage(sil, -bw * grow / 2, -bh * grow / 2, bw * grow, bh * grow);
        } else {
          ctx.globalAlpha = a0 * this.flashAlpha * this.bodyAlpha;
          ctx.fillStyle = "#fff";
          ctx.fillRect(-w / 2 - 2, -h / 2 - 2 - oy, w + 4, h + 4);
        }
      }
      ctx.globalAlpha = a0 * alpha;
      if (this.bodyFilter !== "none") ctx.filter = this.bodyFilter;
      const shown = this.bodyTint ? (getTinted(key, this.bodyTint) ?? img) : img;
      const mad = madTier > 0 ? madBody(this, shown, key, bw, bh, res, madTier) : null;
      if (mad) {
        const p = mad.pad;
        ctx.drawImage(mad.c, 0, 0, mad.cw, mad.ch, -bw / 2 - p, -bh / 2 - p, bw + 2 * p, bh + 2 * p);
      } else ctx.drawImage(shown, -bw / 2, -bh / 2, bw, bh);
      if (this.bodyFilter !== "none") ctx.filter = "none";
    } else {
      ctx.globalAlpha = a0 * this.bodyAlpha;
      ctx.translate(0, -(dsy - 1) * h / 2);
      ctx.scale(sx * dsx, dsy);
      if (fallback) fallback(ctx, w, h, this.flashing, edgeAlpha);
      else {
        ctx.fillStyle = this.flashing ? "#fff" : this.fallbackColor;
        ctx.fillRect(-w / 2, -h / 2, w, h);
        ctx.strokeStyle = "#000";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(-w / 2, -h / 2, w, h);
      }
    }
    ctx.restore();

    if (img && this.blotting) {
      ctx.save();
      ctx.translate(px, py);
      if (rot) ctx.rotate(rot);
      ctx.translate(0, -h / 2 + oy);
      this._drawBlot(ctx);
      ctx.restore();
    }
  }

  _drawBlot(ctx) {
    const r = this.sizePx * 0.62;
    const step = getStep();
    Ink.circle(_blotPts, 0, 0, r, 11, 0.32, this.seed * 17, step);
    Ink.fill(ctx, _blotPts, Ink.BLACK);
    for (let i = 0; i < 4; i++) {
      const a = (stageHash(this.seed, this._blotStep, 70 + i) + 1) * Math.PI;
      Ink.disc(ctx, Math.cos(a) * r * 1.15, -Math.sin(a) * r * 1.15, r * 0.12, Ink.BLACK);
    }
  }

  bodyPose(cx, feetY, evenHidden = false, resample = true) {
    if (resample) this.sample();
    const bd = this._body();
    const img = bd.img;
    if (!img || (!this.bodyVisible && !evenHidden) || this._entrance().waiting) return null;
    const h = this.sizePx;
    const rot = this._rot();
    const en = this._entrance(), sq = this._squash();
    const px = cx + this._jx, py = feetY + this._bob + this._jy - this.hoverPx - en.lift;
    const js = 1 + this._jscale;
    const sx = this._scaleX * (this.drawnFacingLeft ? -1 : 1);
    const ly = -h / 2 + bd.oy * js - (sq.sy - 1) * bd.h * js / 2;
    return {
      img, key: bd.key, w: bd.w, h: bd.h,
      x: px - Math.sin(rot) * ly, y: py + Math.cos(rot) * ly,
      rot, sx: sx * js * sq.sx, sy: js * sq.sy,
      alpha: this.bodyAlpha * (this.edgeFade ? 1 - this._edge * 0.4 : 1),
      filter: this.bodyFilter,
    };
  }

  stickPose(cx, feetY) {
    this.sample();
    if (!this.stickVisible || this.stickVariant < 0) return null;
    const img = getSprite(STICK_SPRITE_KEYS[this.stickVariant % STICK_SPRITE_KEYS.length]);
    if (!img) return null;
    const h = this.sizePx, len = h * 0.55, overlap = len * 0.65, stickH = overlap + len;
    const width = Math.max(this.stickMinWidthPx, this.sizePx / this.stickWidthDivisor);
    const sw = Math.min(width * 2.4, stickH * (img.width / img.height));
    const rot = this._rot();
    const px = cx + this._jx, py = feetY + this._bob + this._jy - this.hoverPx - this._entrance().lift;

    const ly = -this._bob + (len - overlap) / 2;
    return {
      img, w: sw, h: stickH,
      x: px - Math.sin(rot) * ly, y: py + Math.cos(rot) * ly,
      rot, sx: this._scaleX < 0 ? -1 : 1, sy: 1, alpha: 1, filter: "none",
    };
  }
}
