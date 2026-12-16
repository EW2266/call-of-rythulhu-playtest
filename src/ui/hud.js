import { weaponHudHint, weaponName } from "../weapons/weapon.js";
import { STAGE_LOOK } from "../data/stageLook.js";
import * as Ink from "../core/ink.js";
import { drawBeatMeter } from "./beatMeter.js";
import { getMouseScreen } from "../core/input.js";
import { expForNextLevel } from "../core/gameState.js";
import { t } from "../core/i18n.js";
import { drawGauge, drawTapeLabel, INK, INK_SEL } from "./uiKit.js";
import { drawMinimap } from "./minimap.js";
import { rhythm } from "../core/rhythm.js";
import { clockNow } from "../entities/enemy.js";
import { madness, tierLine } from "../core/madness.js";
import { madnessLies } from "../core/madnessLies.js";
import { scrambleDigits } from "../core/lieDice.js";

export const VITALS_RECT = { x: 0, y: 0, w: 232, h: 108 };
export const MAP_RECT = { x: 728, y: 0, w: 232, h: 116 };

export const hudFade = { vitals: STAGE_LOOK.hudAlpha, map: STAGE_LOOK.hudAlpha };

export function resetHudFade() { hudFade.vitals = hudFade.map = STAGE_LOOK.hudAlpha; }

export function behindRect(r, px, py, margin) {
  return px >= r.x - margin && px <= r.x + r.w + margin && py >= r.y - margin && py <= r.y + r.h + margin;
}

const moveTowards = (a, b, step) => (Math.abs(b - a) <= step ? b : a + Math.sign(b - a) * step);

export function tickHudFade(dt, points) {
  const d = STAGE_LOOK, m = d.hudBehindMarginPx;
  let bv = false, bm = false;
  for (let i = 0; i + 1 < points.length; i += 2) {
    bv ||= behindRect(VITALS_RECT, points[i], points[i + 1], m);
    bm ||= behindRect(MAP_RECT, points[i], points[i + 1], m);
  }
  const step = d.hudFadeSpeed * dt;
  hudFade.vitals = moveTowards(hudFade.vitals, bv ? d.hudBehindAlpha : d.hudAlpha, step);
  hudFade.map = moveTowards(hudFade.map, bm ? d.hudBehindAlpha : d.hudAlpha, step);
}

export function syncColor(ratio) {
  const d = STAGE_LOOK;
  return ratio >= 0.66 ? d.hudSyncHigh : ratio >= 0.4 ? d.hudSyncGood : ratio >= 0.2 ? d.hudSyncLow : d.hudSyncDead;
}

export function drawHud(ctx, state, runCtx = {}) {
  if (!state) return;
  const look = STAGE_LOOK;
  ctx.save();
  ctx.globalAlpha *= hudFade.vitals;

  const W = 210;

  const lies = madnessLies.hud;
  const L = lies && lies.scramble ? (s) => scrambleDigits(s, lies.seed) : (s) => s;
  const shownSan = Math.max(0, Math.min(state.maxSanity, state.sanity + (lies ? lies.sanLie : 0)));
  drawBar(ctx, 8, 6,  W, 18, state.hp / state.maxHp,           Ink.css(look.hudHpColor),  L(t("hud.hp",  { cur: state.hp,     max: state.maxHp })));
  drawBar(ctx, 8, 26, W, 18, shownSan / state.maxSanity,       Ink.css(look.hudSanColor), L(t("hud.san", { cur: shownSan, max: state.maxSanity })),
          sanNotches);
  drawSyncBar(ctx, 8, 46, W, 16, state.sync, state.maxSync, L);

  const lv = state.level ?? 1;
  const exp = state.exp ?? 0;
  const needed = expForNextLevel(lv);
  drawBar(ctx, 8, 64, W, 16, Math.max(0, Math.min(1, exp / needed)), Ink.css(look.hudExpColor),
          t("hud.level", { lv, exp, needed }));

  drawTapeLabel(ctx, 8 + W / 2, 92, W, 22);
  ctx.fillStyle = INK;
  ctx.font = "bold 12px 'COR Marker', monospace";
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(t("hud.gold", { amount: state.gold }), 18, 96);
  if ((state.statPoints ?? 0) > 0) {
    ctx.fillStyle = INK_SEL;
    ctx.font = "bold 11px 'COR Marker', monospace";
    ctx.textAlign = "right";
    ctx.fillText(t("hud.pointsNudge", { n: state.statPoints }), 8 + W - 10, 96);
  }
  ctx.restore();

  if (runCtx.status) drawStatus(ctx, runCtx.status);

  if (runCtx.map) {
    ctx.save();
    ctx.globalAlpha *= hudFade.map;
    drawMinimap(ctx, runCtx.map, state, runCtx.roomId, 736, 6, 210, 104, runCtx.roomLabel);
    ctx.restore();
  }

  const weapon = state.weapon;
  if (weapon) {

    drawTapeLabel(ctx, 118, 521, 224, 26);
    const cd = weapon.state?.cooldown ?? weapon.cooldown ?? 0;
    if (cd > 0 && weapon.def.fireRate > 0) {
      ctx.fillStyle = "rgba(255, 170, 60, 0.35)";
      ctx.fillRect(10, 511, 216 * (cd / weapon.def.fireRate), 20);
    }
    ctx.fillStyle = INK;
    ctx.font = "bold 12px 'COR Marker', monospace";
    ctx.textAlign = "left";
    ctx.fillText(weaponName(weapon.id), 20, 526);
    const hint = weaponHudHint(weapon);
    if (hint) {
      ctx.fillStyle = "#8a2818";
      ctx.font = "bold 11px 'COR Marker', monospace";
      ctx.textAlign = "right";
      ctx.fillText(hint, 218, 526);
    }
  }

  if (!runCtx.menuUp) {
    const m = getMouseScreen();
    drawBeatMeter(ctx, m.x, m.y);
  }
}

export function sanNotchShares(def = madness.def) {
  const out = [];
  for (let i = 0; i < madness.tiers - 1; i++) out.push(tierLine(def, i));
  return out;
}

function sanNotches(ctx, win) {
  ctx.fillStyle = Ink.css(Ink.BLACK, STAGE_LOOK.hudNotchAlpha);
  for (const s of sanNotchShares()) ctx.fillRect(win.x + win.w * s - 1, win.y, 2, win.h);
}

function drawBar(ctx, x, y, w, h, fill, color, label, marks = null) {
  const pos = drawGauge(ctx, x, y, w, h, fill, color);
  if (marks) marks(ctx, pos.win);
  ctx.fillStyle = INK;
  ctx.font = "bold 11px 'COR Marker', monospace";
  ctx.textAlign = "left";
  ctx.fillText(label, pos.textX, pos.textY);
}

function drawSyncBar(ctx, x, y, w, h, sync, maxSync, L = (s) => s) {
  const ratio = sync / maxSync;
  const pos = drawGauge(ctx, x, y, w, h, ratio, Ink.css(syncColor(ratio)));

  const win = pos.win;
  ctx.fillStyle = Ink.css(Ink.BLACK, STAGE_LOOK.hudNotchAlpha);
  ctx.fillRect(win.x + win.w * 0.5 - 1, win.y, 2, win.h);
  ctx.fillStyle = INK;
  ctx.font = "bold 10px 'COR Marker', monospace";
  ctx.textAlign = "left";
  ctx.fillText(L(t("hud.sync", { n: Math.round(sync) })), pos.textX, pos.textY);
}

let _edge = null;

function poisonEdge() {
  if (_edge || typeof document === "undefined") return _edge;
  const c = document.createElement("canvas");
  c.width = 960; c.height = 540;
  const g = c.getContext("2d");
  const gr = g.createRadialGradient(480, 270, 360, 480, 270, 640);
  gr.addColorStop(0, "rgba(89, 191, 51, 0)");
  gr.addColorStop(1, "rgba(89, 191, 51, 1)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 960, 540);
  return (_edge = c);
}

function drawChip(ctx, x, y, w, h, fill, stripe, ink, text) {
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = stripe;
  ctx.fillRect(x, y, 4, h);
  ctx.fillStyle = ink;
  ctx.font = "bold 11px 'COR Marker', monospace";
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(text, x + 10, y + 13);
}

export function drawStatus(ctx, st) {
  const now = clockNow();
  const poisoned = st.poisoned, slowed = rhythm.running && st.slowed(now);
  if (!poisoned && !slowed) return;
  ctx.save();
  if (poisoned) {
    const beatIn = rhythm.running ? 1 - rhythm.getBeatProgress() : 0;
    const edge = poisonEdge();
    if (edge) {
      ctx.globalAlpha = 0.22 + 0.12 * beatIn;
      ctx.drawImage(edge, 0, 0);
      ctx.globalAlpha = 1;
    }
    drawChip(ctx, 8, 108, 104, 18, "#8fdc6a", "#3f6b2e", "#1f3d12", t("status.poison", { n: st.poisonBeats }));
  }
  if (slowed) drawChip(ctx, poisoned ? 8 + 104 + 6 : 8, 108, 86, 18, "#dfe2ea", "#6b7080", "#2a2f3a", t("status.slowed"));
  ctx.restore();
}
