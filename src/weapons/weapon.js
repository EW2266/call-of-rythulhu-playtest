import { Projectile } from "../entities/projectile.js";
import { rhythm, mod4 } from "../core/rhythm.js";
import { changeSync, damageSanity } from "../core/gameState.js";
import { reportBeat } from "../core/beatFeedback.js";
import * as StageFx from "../core/stageFx.js";
import {
  Shockwave, Sigil, ScytheSwing, Beam, Spirit, EchoBolt,
} from "../entities/weaponEffects.js";
import { playWeaponSfx } from "../core/sfx.js";
import { drawSprite, hasSprite } from "../core/sprite.js";
import { WEAPON_DEFS } from "../data/weapons.js";
import { t, tOr } from "../core/i18n.js";
import * as Ink from "../core/ink.js";

const FIREBALL_RING = { r: 0.85, g: 0.42, b: 0.2, a: 1 };
const FIREBALL_DOWN = { r: 0.95, g: 0.18, b: 0.1, a: 1 };
const SCYTHE_INK = { r: 0.36, g: 0.27, b: 0.16, a: 1 };
const SCYTHE_HEAVY = { r: 0.78, g: 0.12, b: 0.12, a: 1 };

export const ON_BEAT_WINDOW_MS = 150;

export const BeatQuality = Object.freeze({ Off: 0, On: 1, Heavy: 2 });

export function beatQuality(clock = rhythm) {
  if (!clock.running || !clock.isOnBeat(ON_BEAT_WINDOW_MS)) return BeatQuality.Off;
  return mod4(clock.getNearestBeat()) === 0 ? BeatQuality.Heavy : BeatQuality.On;
}

export function canPaySan(ws, gs, cost) {
  return cost <= 0 || gs.sanity >= Math.max(1, Math.trunc((ws.sanDue ?? 0) + cost + 1e-4));
}

export function paySan(ws, gs, cost) {
  if (cost <= 0) return;
  ws.sanDue = (ws.sanDue ?? 0) + cost;
  const whole = Math.trunc(ws.sanDue + 1e-4);
  if (whole <= 0) return;
  damageSanity(gs, whole);
  ws.sanDue -= whole;
}

export function beatProximity() {
  if (!rhythm.running) return 0;
  const phase = rhythm.getBeatProgress();
  const dist = Math.min(phase, 1 - phase);
  return Math.max(0, 1 - dist * 2);
}

export function downbeatProximity() {
  if (!rhythm.running) return 0;

  const measurePhase = mod4(rhythm.getCurrentBeat()) + rhythm.getBeatProgress();
  const dist = Math.min(measurePhase, 4 - measurePhase);
  return Math.max(0, 1 - dist * 2);
}

const OFFBEAT_FLOOR = 0.5;
export function shotgunTightness() {
  if (!rhythm.running) return 0;
  const beat = beatProximity();
  const down = downbeatProximity();
  return beat * (OFFBEAT_FLOOR + (1 - OFFBEAT_FLOOR) * down);
}

function isOnBeat(windowMs = ON_BEAT_WINDOW_MS) {
  return rhythm.running && rhythm.isOnBeat(windowMs);
}

function syncTick(state, onBeat) {
  if (onBeat) changeSync(state, 4);
  else changeSync(state, -2);
  reportBeat(onBeat);
}

function courageMul(state) {
  return 1 + (state.attributes.COR - 5) * 0.05;
}

function unityDef(id, name, color) {
  const out = { name, color };
  for (const [k, v] of Object.entries(WEAPON_DEFS[id])) if (typeof v === "number") out[k] = v;
  return out;
}

export const SCYTHE_HALF_ARC_DEG = 60;

const DEFS = {

  shotgun: {
    def: unityDef("shotgun", "Shotgun", "#ffe066"),
    initState: () => ({ cooldown: 0 }),
    tick(weapon, dt, c) {
      const d = weapon.def;
      weapon.state.cooldown = Math.max(0, weapon.state.cooldown - dt);
      if (!c.mouseDown || weapon.state.cooldown > 0) return;
      const q = beatQuality(), onBeat = q !== BeatQuality.Off, heavy = q === BeatQuality.Heavy;
      syncTick(c.gameState, onBeat);
      weapon.state.cooldown = d.fireRate;
      const spread = getEffectiveSpread(weapon);

      const ang = c.player.aimAngle;
      const beatMul = heavy ? d.heavyDamageMul : onBeat ? 1.4 : 1;
      const damage = Math.round(d.damage * courageMul(c.gameState) * beatMul);
      for (let i = 0; i < d.projectileCount; i++) {
        const t = (i / (d.projectileCount - 1) - 0.5);
        const a = ang + t * spread;
        c.projectiles.push(new Projectile({
          x: c.player.cx, y: c.player.cy,
          vx: Math.cos(a) * d.speed, vy: Math.sin(a) * d.speed,
          damage, range: d.range, color: d.color, radius: d.radius,
          ownerId: "player", onBeat, heavy, spriteKey: "bullet",
        }));
      }
      if (heavy) StageFx.heavyAttack();
      playWeaponSfx("shotgun", { onBeat });
    },
    uiOverlay(ctx, weapon, player) {
      const def = weapon.def;

      const prox = shotgunTightness();
      const half = (def.maxSpread - (def.maxSpread - def.minSpread) * prox) / 2;
      const r1 = 32, r2 = 110;

      ctx.beginPath();
      for (let side = -1; side <= 1; side += 2) {
        const dx = Math.cos(player.aimAngle + side * half), dy = Math.sin(player.aimAngle + side * half);
        for (let k = 0; k < 5; k++) {
          const t0 = k / 5, t1 = t0 + 0.12;
          const ra = r1 + (r2 - r1) * t0, rb = r1 + (r2 - r1) * t1;
          ctx.moveTo(player.cx + dx * ra, player.cy + dy * ra);
          ctx.lineTo(player.cx + dx * rb, player.cy + dy * rb);
        }
      }
      ctx.strokeStyle = `rgba(217, ${Math.round(120 + prox * 60)}, 50, ${(0.25 + prox * 0.5).toFixed(3)})`;
      ctx.lineWidth = 1.8;
      ctx.lineCap = "butt";
      ctx.stroke();
    },
  },

  fireball: {
    def: unityDef("fireball", "Fireball Gun", "#ff7733"),
    initState: () => ({ cooldown: 0, sanDue: 0 }),
    tick(weapon, dt, c) {
      const d = weapon.def, s = weapon.state;
      s.cooldown = Math.max(0, s.cooldown - dt);
      if (!c.mouseDown || s.cooldown > 0) return;
      if (!canPaySan(s, c.gameState, d.sanCost)) return;
      const q = beatQuality(), onBeat = q !== BeatQuality.Off, heavy = q === BeatQuality.Heavy;
      syncTick(c.gameState, onBeat);
      s.cooldown = d.fireRate;
      paySan(s, c.gameState, d.sanCost);

      const ang = c.player.aimAngle;
      const damage = Math.round(d.damage * courageMul(c.gameState) * (heavy ? d.heavyDamageMul : onBeat ? 1.8 : 1));
      c.projectiles.push(new Projectile({
        x: c.player.cx, y: c.player.cy,
        vx: Math.cos(ang) * d.speed, vy: Math.sin(ang) * d.speed,
        damage, range: d.range, color: d.color,
        radius: heavy ? d.heavyRadius : onBeat ? d.onBeatRadius : d.radius,
        aoe: heavy ? d.heavyAoe : onBeat ? d.onBeatAoe : d.aoe,
        penetrate: heavy ? d.heavyPenetrate : onBeat ? d.onBeatPenetrate : 0,
        ownerId: "player", onBeat, heavy, flame: true, spriteKey: "bullet_fireball",
      }));
      playWeaponSfx("fireball", { onBeat });
    },
    uiOverlay(ctx, weapon, player) {

      const prox = beatProximity();
      const step = Ink.inkNow();
      Ink.dashedRing(ctx, player.cx, player.cy, player.w * 0.9 + prox * 8, 1.5 + prox * 2, 12,
        FIREBALL_RING, 31, step, 0.6, 0.3 + prox * 0.6);
      const down = downbeatProximity();
      if (down > 0.05) {
        Ink.dashedRing(ctx, player.cx, player.cy, player.w * 0.9 + 8 + (1 - down) * 40, 1.5 + down * 2.5, 8,
          FIREBALL_DOWN, 37, step, 0.4, down * 0.85);
      }
    },
  },

  pulse_drum: {
    def: unityDef("pulse_drum", "Pulse Drum", "#aaffaa"),
    initState: () => ({ combo: 0, lastBeatTriggered: -1, decayTimer: 0 }),
    tick(weapon, dt, c) {
      const s = weapon.state;
      const d = weapon.def;
      const cur = rhythm.running ? rhythm.getCurrentBeat() : 0;

      if (rhythm.running && cur > s.lastBeatTriggered) {
        s.lastBeatTriggered = cur;
        const boom = mod4(cur) === 0;
        c.effects.push(new Shockwave({
          x: c.player.cx, y: c.player.cy,
          maxRadius: drumAutoRadius(d, s.combo, boom),
          damage: Math.round(d.autoDamage * courageMul(c.gameState) * (boom ? d.heavyAutoDamageMul : 1)),
          color: d.color, expandSpeed: boom ? 420 : 360, thickness: boom ? 22 : 16, heavy: boom,
        }));
        playWeaponSfx("pulse_drum", { onBeat: false });

        s.decayTimer += 1;
        if (s.decayTimer >= 2) { s.combo = Math.max(0, s.combo - 1); s.decayTimer = 0; }
      }

      if (c.mousePressed) {
        const q = beatQuality(), onBeat = q !== BeatQuality.Off, heavy = q === BeatQuality.Heavy;
        syncTick(c.gameState, onBeat);
        if (onBeat) {
          s.combo = Math.min(d.comboCap, s.combo + (heavy ? d.heavyComboGain : 1));
          s.decayTimer = 0;
          c.effects.push(new Shockwave({
            x: c.player.cx, y: c.player.cy,
            maxRadius: drumClickRadius(d, s.combo, heavy),
            damage: Math.round(d.clickDamage * courageMul(c.gameState) * (1 + s.combo * 0.15) * (heavy ? d.heavyClickDamageMul : 1)),
            color: "#88ffaa", expandSpeed: 460, thickness: heavy ? 30 : 22, heavy,
          }));
          if (heavy) StageFx.heavyAttack();
          playWeaponSfx("pulse_drum", { onBeat: true });
        } else {
          s.combo = 0;
        }
      }
    },
    hudHint(weapon) { return t("hint.combo", { n: weapon.state.combo }); },
  },

  heart_pistol: {
    def: unityDef("heart_pistol", "Heart-Tap Pistol", "#ff5577"),
    initState: () => ({ cooldown: 0, streak: 0, primedCrit: false }),
    tick(weapon, dt, c) {
      const s = weapon.state, d = weapon.def;
      s.cooldown = Math.max(0, s.cooldown - dt);
      if (!c.mousePressed || s.cooldown > 0) return;
      const q = beatQuality(), onBeat = q !== BeatQuality.Off, heavy = q === BeatQuality.Heavy;
      syncTick(c.gameState, onBeat);
      s.cooldown = d.fireRate;

      const ang = c.player.aimAngle;
      let damage, radius, penetrate, color, didCrit = false;
      if (s.primedCrit) {
        damage = Math.round(d.critDamage * courageMul(c.gameState) * (heavy ? d.heavyCritMul : 1));
        radius = d.critRadius;
        penetrate = d.critPenetrate;
        color = "#ffd0e0";
        s.primedCrit = false;
        s.streak = 0;
        didCrit = true;
      } else {
        damage = Math.round(d.damage * courageMul(c.gameState) * (heavy ? d.heavyDamageMul : 1));
        radius = heavy ? d.heavyRadius : d.radius;
        penetrate = heavy ? d.heavyPenetrate : 0;
        color = d.color;
        if (onBeat) {
          s.streak = Math.min(4, s.streak + (heavy ? 2 : 1));
          if (s.streak >= 4) s.primedCrit = true;
        } else {
          s.streak = 0;
        }
      }
      c.projectiles.push(new Projectile({
        x: c.player.cx, y: c.player.cy,
        vx: Math.cos(ang) * d.speed, vy: Math.sin(ang) * d.speed,
        damage, range: d.range, color, radius, penetrate,
        ownerId: "player", onBeat, heavy, spriteKey: "bullet_heart",
      }));
      if (heavy) StageFx.heavyAttack();
      playWeaponSfx("heart_pistol", { onBeat, crit: didCrit });
    },
    hudHint(weapon) {
      if (weapon.state.primedCrit) return t("hint.critPrimed");
      return t("hint.streak4", { n: weapon.state.streak });
    },
  },

  tome_echoes: {
    def: unityDef("tome_echoes", "Tome of Echoes", "#7df0ff"),
    initState: () => ({ cooldown: 0, sanDue: 0 }),
    tick(weapon, dt, c) {
      const s = weapon.state, d = weapon.def;
      s.cooldown = Math.max(0, s.cooldown - dt);
      if (!c.mousePressed || s.cooldown > 0) return;
      if (!canPaySan(s, c.gameState, d.sanCost)) return;
      const q = beatQuality(), onBeat = q !== BeatQuality.Off, heavy = q === BeatQuality.Heavy;
      syncTick(c.gameState, onBeat);
      s.cooldown = d.fireRate;
      paySan(s, c.gameState, d.sanCost);

      const ang = c.player.aimAngle;
      if (onBeat) {
        c.effects.push(new EchoBolt({
          x: c.player.cx, y: c.player.cy,
          vx: Math.cos(ang) * d.speed, vy: Math.sin(ang) * d.speed,
          damage: Math.round(d.damage * courageMul(c.gameState) * (heavy ? d.heavyDamageMul : 1)),
          color: d.color, heavy,
        }));
      } else {

        c.projectiles.push(new Projectile({
          x: c.player.cx, y: c.player.cy,
          vx: Math.cos(ang) * d.speed * 1.4, vy: Math.sin(ang) * d.speed * 1.4,
          damage: Math.round(d.dudDamage * courageMul(c.gameState)),
          range: 280, color: "#446666", radius: 3,
          ownerId: "player", onBeat: false, spriteKey: "bullet_echo",
        }));
      }
      playWeaponSfx("tome_echoes", { onBeat });
    },
  },

  sigil_trap: {
    def: unityDef("sigil_trap", "Sigil Trap", "#dd66ff"),
    initState: () => ({ cooldown: 0, lastPlaceBeat: -10, chainCount: 0 }),
    tick(weapon, dt, c) {
      const s = weapon.state, d = weapon.def;
      s.cooldown = Math.max(0, s.cooldown - dt);
      if (!c.mousePressed || s.cooldown > 0) return;
      const q = beatQuality(), onBeat = q !== BeatQuality.Off, heavy = q === BeatQuality.Heavy;
      syncTick(c.gameState, onBeat);
      s.cooldown = d.fireRate;
      const cur = rhythm.getCurrentBeat();

      if (onBeat && cur - s.lastPlaceBeat <= 1) s.chainCount += 1;
      else s.chainCount = onBeat ? 0 : s.chainCount;
      if (onBeat) s.lastPlaceBeat = cur;
      const radius = (onBeat ? d.beatRadius : d.baseRadius) * (heavy ? d.heavyRadiusMul : 1);
      const baseDmg = onBeat ? d.beatDamage : d.baseDamage;
      const damage = Math.round((baseDmg + s.chainCount * d.chainBonus * 4) * courageMul(c.gameState) * (heavy ? d.heavyDamageMul : 1));
      c.effects.push(new Sigil({
        x: c.mouseWorld.x, y: c.mouseWorld.y,
        fuse: rhythm.beatDuration,
        radius, damage,
        color: d.color, chainBonus: s.chainCount, heavy,
      }));
      playWeaponSfx("sigil_trap", { onBeat });
    },
    hudHint(weapon) { return weapon.state.chainCount > 0 ? t("hint.chain", { n: weapon.state.chainCount }) : ""; },
  },

  drone_beam: {
    def: unityDef("drone_beam", "Drone Beam", "#ff66dd"),
    initState: () => ({ activeBeam: null, sanAccum: 0 }),
    tick(weapon, dt, c) {
      const s = weapon.state, d = weapon.def;
      const want = c.mouseDown;
      if (want && !s.activeBeam) {

        const beam = new Beam({
          player: c.player,
          mouseTarget: c.mouseWorld,

          damagePulse: () => {
            const prox = beatProximity();
            const peak = d.peakDamage + (d.heavyPeakDamage - d.peakDamage) * downbeatProximity();
            return d.valleyDamage + (peak - d.valleyDamage) * prox;
          },

          heaviness: () => downbeatProximity() * beatProximity(),
          color: d.color,
          maxLength: d.maxLength,
        });
        s.activeBeam = beam;
        c.effects.push(beam);
        playWeaponSfx("drone_beam", { onBeat: isOnBeat() });
      }
      if (!want && s.activeBeam) {
        s.activeBeam.end();
        s.activeBeam = null;
      }
      if (s.activeBeam) {

        s.activeBeam.mouseTarget.x = c.mouseWorld.x;
        s.activeBeam.mouseTarget.y = c.mouseWorld.y;

        s.sanAccum += d.sanPerSec * dt;

        if (isOnBeat(80)) s.sanAccum -= d.sanPerSec * dt * 0.6;
        while (s.sanAccum >= 1) {
          damageSanity(c.gameState, 1);
          s.sanAccum -= 1;
        }
        if (c.gameState.sanity <= 0) {
          s.activeBeam.end();
          s.activeBeam = null;
        }
      }
    },
  },

  bone_flute: {
    def: unityDef("bone_flute", "Bone Flute", "#aaccff"),
    initState: () => ({ cooldown: 0, sanDue: 0 }),
    tick(weapon, dt, c) {
      const s = weapon.state, d = weapon.def;
      s.cooldown = Math.max(0, s.cooldown - dt);
      if (!c.mousePressed || s.cooldown > 0) return;
      if (!canPaySan(s, c.gameState, d.sanCost)) return;
      const q = beatQuality(), onBeat = q !== BeatQuality.Off, heavy = q === BeatQuality.Heavy;
      syncTick(c.gameState, onBeat);
      s.cooldown = d.fireRate;
      paySan(s, c.gameState, d.sanCost);
      const delay = rhythm.beatDuration * 0.5;
      const cm = courageMul(c.gameState);
      if (onBeat) {
        const n = heavy ? d.heavySummonCount : d.summonCount, ring = heavy ? 24 : 18;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + Math.random() * 0.4;
          c.effects.push(new Spirit({
            x: c.player.cx + Math.cos(a) * ring,
            y: c.player.cy + Math.sin(a) * ring,
            damage: Math.round(d.summonDamage * cm * (heavy ? d.heavyDamageMul : 1)),
            color: d.color, delay, heavy,
          }));
        }
      } else {
        c.effects.push(new Spirit({
          x: c.player.cx + (Math.random() - 0.5) * 16,
          y: c.player.cy + (Math.random() - 0.5) * 16,
          damage: Math.round(d.weakDamage * cm),
          color: "#5577aa", delay,
        }));
      }
      playWeaponSfx("bone_flute", { onBeat });
    },
  },

  pendulum_scythe: {
    def: unityDef("pendulum_scythe", "Pendulum Scythe", "#ddccaa"),
    initState: () => ({ cooldown: 0, lastBeat: -1, side: 1, streak: 0 }),
    tick(weapon, dt, c) {
      const s = weapon.state, d = weapon.def;
      s.cooldown = Math.max(0, s.cooldown - dt);

      const cur = rhythm.running ? rhythm.getCurrentBeat() : 0;
      if (cur !== s.lastBeat) {
        s.lastBeat = cur;
        s.side = (cur % 2 === 0) ? 1 : -1;
      }
      if (!c.mousePressed || s.cooldown > 0) return;
      s.cooldown = d.fireRate;
      const q = beatQuality(), onBeat = q !== BeatQuality.Off, heavy = q === BeatQuality.Heavy;
      syncTick(c.gameState, onBeat);
      if (!onBeat) {

        s.streak = 0;
        c.effects.push(new ScytheSwing({
          player: c.player, side: s.side, damage: 0, range: d.range, color: "#777",
        }));
        playWeaponSfx("pendulum_scythe", { onBeat: false });
        return;
      }
      s.streak = Math.min(8, s.streak + 1);
      const dmg = Math.round(d.damage * courageMul(c.gameState) * (1 + s.streak * 0.08) * (heavy ? d.heavyDamageMul : 1));
      c.effects.push(new ScytheSwing({
        player: c.player, side: s.side, damage: dmg, color: d.color, heavy,
        range: heavy ? d.range * d.heavyRangeMul : d.range,
        halfArcDeg: heavy ? d.heavyHalfArcDeg : SCYTHE_HALF_ARC_DEG,
      }));
      if (heavy) StageFx.heavyAttack();
      playWeaponSfx("pendulum_scythe", { onBeat: true });
    },
    hudHint(weapon) {
      const arrow = weapon.state.side > 0 ? "▶" : "◀";
      return `${arrow} ${t("hint.streak", { n: weapon.state.streak })}`;
    },
    uiOverlay(ctx, weapon, player) {

      const side = weapon.state.side;
      const aim = player.aimAngle;
      const halfSweep = Math.PI / 3.2;
      const startAngle = aim - side * halfSweep;
      const d = weapon.def;

      const down = downbeatProximity();
      if (down > 0.05) {
        const hr = d.range * (1 + (d.heavyRangeMul - 1) * down), half = d.heavyHalfArcDeg * Math.PI / 180;
        ctx.beginPath();
        for (let k = 0; k < 9; k++) {
          const a0 = aim - half + (2 * half) * (k / 9);
          ctx.moveTo(player.cx + Math.cos(a0) * hr, player.cy + Math.sin(a0) * hr);
          ctx.arc(player.cx, player.cy, hr, a0, a0 + half * 2 / 9 * 0.55);
        }
        ctx.strokeStyle = Ink.css(SCYTHE_HEAVY, down * 0.8);
        ctx.lineWidth = 1.5 + down * 2;
        ctx.lineCap = "butt";
        ctx.stroke();
      }

      const r = d.range;
      Ink.arc(ctx, player.cx, player.cy, r, startAngle - 0.18, startAngle + 0.18, 2.4, SCYTHE_INK, 0.8);
      ctx.beginPath();
      for (let k = 0; k < 7; k++) {
        const a0 = aim - halfSweep + (2 * halfSweep) * (k / 7);
        const a1 = a0 + halfSweep * 2 / 7 * 0.45;
        ctx.moveTo(player.cx + Math.cos(a0) * r, player.cy + Math.sin(a0) * r);
        ctx.arc(player.cx, player.cy, r, a0, a1);
      }
      ctx.strokeStyle = Ink.css(SCYTHE_INK, 0.35);
      ctx.lineWidth = 1.5;
      ctx.lineCap = "butt";
      ctx.stroke();
    },
  },
};

export function drumAutoRadius(d, combo, boom) {
  return (d.autoRadius + combo * d.comboGain * 0.5) * (boom ? d.heavyAutoRadiusMul : 1);
}

export function drumClickRadius(d, combo, heavy) {
  return (d.autoRadius + combo * d.comboGain) * (heavy ? d.heavyClickRadiusMul : 1);
}

function drawShotgunHeld(ctx) {

  if (hasSprite("weapon_shotgun")) {
    drawSprite(ctx, "weapon_shotgun", 10, 0, 38);
    return;
  }

  ctx.fillStyle = "#7a4a1a";
  ctx.fillRect(-8, -3, 8, 6);
  ctx.strokeStyle = "#000";
  ctx.lineWidth = 1.2;
  ctx.strokeRect(-8, -3, 8, 6);
  ctx.fillStyle = "#ddc060";
  ctx.fillRect(0, -4, 26, 8);
  ctx.strokeRect(0, -4, 26, 8);
  ctx.fillStyle = "#000";
  ctx.fillRect(24, -2, 3, 4);
}

function drawFireballHeld(ctx) {
  if (hasSprite("weapon_fireball")) {
    drawSprite(ctx, "weapon_fireball", 10, 0, 36);
    return;
  }

  ctx.strokeStyle = "#000";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(20, 0);
  ctx.stroke();
  ctx.strokeStyle = "#5a3a1a";
  ctx.lineWidth = 1;
  ctx.stroke();

  const g = ctx.createRadialGradient(22, 0, 1, 22, 0, 8);
  g.addColorStop(0, "#ffe8b0");
  g.addColorStop(1, "#ff7733");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(22, 0, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#000";
  ctx.lineWidth = 1.2;
  ctx.stroke();
}

function drawPulseDrumHeld(ctx) {
  if (hasSprite("weapon_pulse_drum")) {
    drawSprite(ctx, "weapon_pulse_drum", 8, 0, 24);
    return;
  }

  ctx.fillStyle = "#aaffaa";
  ctx.beginPath();
  ctx.arc(8, 0, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#000";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.strokeStyle = "rgba(0,0,0,0.5)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(8, 0, 5.5, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = "#000";
  ctx.beginPath();
  ctx.arc(8, 0, 1.5, 0, Math.PI * 2);
  ctx.fill();
}

function drawHeartPistolHeld(ctx) {

  if (hasSprite("weapon_heart_pistol")) {
    drawSprite(ctx, "weapon_heart_pistol", 8, 0, 32);
    return;
  }

  ctx.fillStyle = "#3a3a3a";
  ctx.fillRect(-4, 1, 7, 9);
  ctx.strokeStyle = "#000";
  ctx.lineWidth = 1.2;
  ctx.strokeRect(-4, 1, 7, 9);
  ctx.fillStyle = "#ff5577";
  ctx.fillRect(-4, -4, 18, 6);
  ctx.strokeRect(-4, -4, 18, 6);
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.arc(-1, -1, 1.5, 0, Math.PI * 2);
  ctx.fill();
}

function drawTomeEchoesHeld(ctx) {
  if (hasSprite("weapon_tome_echoes")) {
    drawSprite(ctx, "weapon_tome_echoes", 9, 0, 26);
    return;
  }

  ctx.fillStyle = "#7df0ff";
  ctx.fillRect(2, -9, 14, 18);
  ctx.strokeStyle = "#000";
  ctx.lineWidth = 1.2;
  ctx.strokeRect(2, -9, 14, 18);

  ctx.beginPath();
  ctx.moveTo(9, -9);
  ctx.lineTo(9, 9);
  ctx.stroke();

  ctx.strokeStyle = "rgba(0,0,0,0.4)";
  ctx.lineWidth = 0.8;
  for (let y = -5; y <= 6; y += 3) {
    ctx.beginPath();
    ctx.moveTo(4, y); ctx.lineTo(8, y);
    ctx.moveTo(10, y); ctx.lineTo(14, y);
    ctx.stroke();
  }
}

function drawSigilTrapHeld(ctx) {
  if (hasSprite("weapon_sigil_trap")) {
    drawSprite(ctx, "weapon_sigil_trap", 14, 0, 26);
    return;
  }

  ctx.strokeStyle = "#5a3a1a";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(18, 0);
  ctx.stroke();
  ctx.strokeStyle = "#000";
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = "#dd66ff";
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + i * (Math.PI * 4 / 5);
    const x = 22 + Math.cos(a) * 5, y = Math.sin(a) * 5;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#000";
  ctx.lineWidth = 1;
  ctx.stroke();
}

function drawDroneBeamHeld(ctx) {
  if (hasSprite("weapon_drone_beam")) {
    drawSprite(ctx, "weapon_drone_beam", 12, 0, 32);
    return;
  }

  ctx.fillStyle = "#ff66dd";
  ctx.beginPath();
  ctx.moveTo(0, -3);
  ctx.lineTo(0, 3);
  ctx.lineTo(20, 8);
  ctx.lineTo(20, -8);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#000";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = "#3a1a3a";
  ctx.beginPath();
  ctx.ellipse(20, 0, 2, 7, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawBoneFluteHeld(ctx) {
  if (hasSprite("weapon_bone_flute")) {
    drawSprite(ctx, "weapon_bone_flute", 10, 0, 30);
    return;
  }

  ctx.fillStyle = "#eee0c2";
  ctx.fillRect(-2, -3, 24, 6);
  ctx.strokeStyle = "#000";
  ctx.lineWidth = 1.2;
  ctx.strokeRect(-2, -3, 24, 6);

  ctx.fillStyle = "#000";
  for (const x of [4, 9, 14, 19]) {
    ctx.beginPath();
    ctx.arc(x, 0, 1.3, 0, Math.PI * 2);
    ctx.fill();
  }
}

const SCYTHE_SWING_DURATION_S = 0.18;

const SCYTHE_SWING_SWEEP = Math.PI / 1.6;

function drawPendulumScytheHeld(ctx, weapon  ) {

  let swingOffset = 0;
  if (weapon && weapon.state) {
    const s = weapon.state;
    const d = weapon.def;
    const elapsed = (d.fireRate ?? 0) - (s.cooldown ?? 0);
    if (elapsed > 0 && elapsed < SCYTHE_SWING_DURATION_S) {
      const t = elapsed / SCYTHE_SWING_DURATION_S;
      const half = SCYTHE_SWING_SWEEP / 2;
      swingOffset = (s.side ?? 1) * (-half + SCYTHE_SWING_SWEEP * t);
    } else {

      const half = SCYTHE_SWING_SWEEP / 2;
      swingOffset = (s.side ?? 1) * -half;
    }
  }
  ctx.rotate(swingOffset);

  if (hasSprite("weapon_pendulum_scythe")) {
    drawSprite(ctx, "weapon_pendulum_scythe", 16, 0, 40);
    return;
  }

  ctx.strokeStyle = "#5a3a1a";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(28, 0);
  ctx.stroke();
  ctx.strokeStyle = "#000";
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.fillStyle = "#ddccaa";
  ctx.beginPath();
  ctx.moveTo(28, 0);
  ctx.quadraticCurveTo(38, -18, 14, -22);
  ctx.quadraticCurveTo(28, -10, 28, 0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#000";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.strokeStyle = "rgba(255,255,255,0.6)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(28, 0);
  ctx.quadraticCurveTo(38, -18, 14, -22);
  ctx.stroke();
}

const HELD_DRAWERS = {
  shotgun: drawShotgunHeld,
  fireball: drawFireballHeld,
  pulse_drum: drawPulseDrumHeld,
  heart_pistol: drawHeartPistolHeld,
  tome_echoes: drawTomeEchoesHeld,
  sigil_trap: drawSigilTrapHeld,
  drone_beam: drawDroneBeamHeld,
  bone_flute: drawBoneFluteHeld,
  pendulum_scythe: drawPendulumScytheHeld,
};

export function renderHeldWeapon(ctx, weapon, player, opts = {}) {
  if (!weapon) return;
  const draw = HELD_DRAWERS[weapon.id];
  if (!draw) return;

  const handOffset = (player.w ?? 24) * 0.35;
  const hx = player.cx + Math.cos(player.aimAngle) * handOffset;
  const hy = player.cy + Math.sin(player.aimAngle) * handOffset;
  ctx.save();

  if (!opts.noShadow) {
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.beginPath();
    ctx.ellipse(hx, hy + 6, 14, 3, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.translate(hx, hy);
  ctx.rotate(player.aimAngle);

  const facingLeft = Math.cos(player.aimAngle) < 0;
  if (facingLeft) ctx.scale(1, -1);

  const weaponScale = (player.w ?? 24) / 24;
  ctx.scale(weaponScale, weaponScale);

  const held = WEAPON_DEFS[weapon.id];
  if (held?.heldBarrelLift && hasSprite(held.heldSprite)) {
    ctx.translate(0, held.heldBarrelLift * held.heldSizePx);
  }

  draw(ctx, weapon, player);
  ctx.restore();
}

export function drawHeldShape(ctx, weapon) {
  const draw = HELD_DRAWERS[weapon?.id];
  if (draw) draw(ctx, weapon, null);
}

export function listWeaponIds() { return Object.keys(DEFS); }

export function getWeaponDef(id) {
  return DEFS[id]?.def;
}

export function weaponName(id) {
  return tOr(`weapon.${id}.name`, DEFS[id]?.def?.name ?? id);
}

export function createWeapon(id) {
  const entry = DEFS[id];
  if (!entry) throw new Error(`Unknown weapon: ${id}`);
  return {
    id,
    def: entry.def,
    state: entry.initState ? entry.initState() : {},
  };
}

export function tickWeapon(weapon, dt, fireCtx) {
  const entry = DEFS[weapon.id];
  if (!entry?.tick) return;
  entry.tick(weapon, dt, fireCtx);
}

export function weaponHudHint(weapon) {
  const entry = DEFS[weapon.id];
  return entry?.hudHint ? entry.hudHint(weapon) : "";
}

export function renderWeaponOverlay(ctx, weapon, player) {
  const entry = DEFS[weapon.id];
  if (entry?.uiOverlay) entry.uiOverlay(ctx, weapon, player);
}

export function getEffectiveSpread(weapon) {
  if (!weapon || weapon.id !== "shotgun") return 0;
  const def = weapon.def;

  return def.maxSpread - (def.maxSpread - def.minSpread) * shotgunTightness();
}

export function updateWeapon( ) {}
export function tryFire( ) { return false; }
