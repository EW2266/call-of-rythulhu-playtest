import { rhythm, mod4 } from "../core/rhythm.js";
import { BeatFeedback } from "../core/beatFeedback.js";
import { realNow } from "../core/stageLook.js";
import { STAGE_LOOK } from "../data/stageLook.js";
import { ON_BEAT_WINDOW_MS } from "../weapons/weapon.js";
import * as Ink from "../core/ink.js";
import { INK } from "./uiKit.js";

export const METER_SWING = 0.95;
const UP = -Math.PI / 2;
const FAN = "rgba(216, 195, 154, 0.85)";
const BULB_IDLE = "#8a7a5a";

export function needleAngle(t) {
  return Math.sin(Math.PI * (t % 2)) * METER_SWING;
}

export function zoneHalf(beatDuration, windowMs = ON_BEAT_WINDOW_MS) {
  const w = windowMs / 1000 / beatDuration;
  return Math.sin(Math.PI * Math.min(0.5, w)) * METER_SWING;
}

function band(ctx, cx, cy, r0, r1, a0, a1, fill) {
  ctx.beginPath();
  ctx.arc(cx, cy, r1, a0, a1);
  if (r0 > 0) ctx.arc(cx, cy, r0, a1, a0, true);
  else ctx.lineTo(cx, cy);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

export function drawBeatMeter(ctx, mx, my) {
  if (!rhythm.running) return;
  const d = STAGE_LOOK;
  const needle = d.meterNeedlePx, hitFxS = Math.max(1e-3, d.meterHitFx), missFxS = Math.max(1e-3, d.meterMissFx);
  const t = rhythm.getCurrentBeat() + rhythm.getBeatProgress();
  let angle = needleAngle(t);
  const downbeat = mod4(rhythm.getNearestBeat()) === 0;
  const zh = zoneHalf(rhythm.beatDuration);
  const inZone = rhythm.isOnBeat(ON_BEAT_WINDOW_MS);
  const zone = downbeat ? d.meterDownbeat : d.meterBeat, miss = d.meterMiss;

  const age = (realNow() - BeatFeedback.lastAt) / 1000;
  const hitFx = BeatFeedback.lastOnBeat && age < hitFxS ? 1 - age / hitFxS : 0;
  const missFx = !BeatFeedback.lastOnBeat && age < missFxS ? 1 - age / missFxS : 0;
  if (missFx > 0) angle += Math.sin(age * 90) * 0.18 * missFx;

  const px = mx, py = Math.min(my + d.meterDropPx, 536), r = needle + 4;
  ctx.save();

  const a0 = UP - METER_SWING - 0.08, a1 = UP + METER_SWING + 0.08;
  band(ctx, px, py, 0, r, a0, a1, FAN);
  band(ctx, px, py, r - 1, r + 1, a0, a1, INK);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.lineCap = "butt";
  ctx.beginPath();
  ctx.moveTo(px, py); ctx.lineTo(px + Math.cos(a0) * r, py + Math.sin(a0) * r);
  ctx.moveTo(px, py); ctx.lineTo(px + Math.cos(a1) * r, py + Math.sin(a1) * r);
  ctx.stroke();

  band(ctx, px, py, 0, r - 2, UP - zh, UP + zh, Ink.css(zone, inZone ? 0.95 : 0.6));
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (const a of [UP - METER_SWING, UP + METER_SWING]) {
    ctx.moveTo(px + Math.cos(a) * (r - 6), py + Math.sin(a) * (r - 6));
    ctx.lineTo(px + Math.cos(a) * r, py + Math.sin(a) * r);
  }
  ctx.stroke();

  const na = UP + angle;
  ctx.strokeStyle = missFx > 0 ? Ink.css(miss) : INK;
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(px, py); ctx.lineTo(px + Math.cos(na) * needle, py + Math.sin(na) * needle);
  ctx.stroke();

  const bulb = missFx > 0 ? Ink.css(miss) : inZone || hitFx > 0 ? Ink.css(zone) : BULB_IDLE;
  const br = 5 + hitFx * 3;
  ctx.fillStyle = INK;
  ctx.beginPath(); ctx.arc(px, py, br + 1.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = bulb;
  ctx.beginPath(); ctx.arc(px, py, br, 0, Math.PI * 2); ctx.fill();
  if (hitFx > 0) {
    const rr = r + (1 - hitFx) * 14;
    band(ctx, px, py, rr - 1, rr + 1, UP - METER_SWING, UP + METER_SWING, Ink.css(zone, hitFx));
  }
  ctx.restore();
}
