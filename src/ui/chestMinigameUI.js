import { ui } from "./uiManager.js";
import { rhythm } from "../core/rhythm.js";
import { now as audioNow, scheduleBeep, playSample, loadSample } from "../core/audio.js";
import { t } from "../core/i18n.js";
import { LockTurn, pickPins, turnTiming, LOCK_DIFFICULTY, BEATS_PER_TURN } from "../systems/lockPick.js";

const CX = 480;
const CY = 280;
const RADIUS = 110;
const RING = 16;
const POINTER_START = -Math.PI / 2;
const LABEL_R = 125;

export function preloadLockSfx() {
  for (const k of ["sfx_lock_great", "sfx_lock_good", "sfx_lock_miss"]) loadSample(k).catch(() => {});
}

export function runChestMinigame({ difficulty = "easy" } = {}) {
  return new Promise((resolve) => {
    ui.push(new ChestMinigameOverlay({
      difficulty,
      onClose: (result) => resolve(result),
    }));
  });
}

export class ChestMinigameOverlay {
  constructor({ difficulty, onClose, now = audioNow, rand = Math.random }) {
    this.difficulty = LOCK_DIFFICULTY[difficulty] ? difficulty : "easy";
    this.onClose = onClose;
    this.captureInput = true;
    this.finished = false;
    this._now = now;
    preloadLockSfx();
    const { start, beat } = turnTiming(now(), rhythm);

    const cfg = LOCK_DIFFICULTY[this.difficulty];
    this.turn = new LockTurn({ mode: this.difficulty, start, beat, pins: pickPins(cfg, rand) });
    this.lastResult = null;
    this.lastResultTimer = 0;
  }

  get cfg() { return this.turn.cfg; }

  update(dt) {
    if (this.lastResultTimer > 0) this.lastResultTimer -= dt;
    for (const r of this.turn.update(this._now())) this._feedback(r);
    if (this.turn.finished) this._finish();
  }

  onKey(key) {
    if (key === "escape") { this._finish(); return true; }
    if (key === "space" || key === "enter") this._tryHit();
    return true;
  }

  onClick( ) {
    this._tryHit();
    return true;
  }

  _tryHit() {
    if (this.finished) return;
    const r = this.turn.press(this._now());
    if (r) this._feedback(r);
  }

  _feedback(result) {
    this.lastResult = result;
    this.lastResultTimer = 0.45;
    const key = result === "great" ? "sfx_lock_great" : result === "good" ? "sfx_lock_good" : "sfx_lock_miss";
    if (playSample(key)) return;

    if (result === "great") scheduleBeep(audioNow(), { freq: 1760, duration: 0.08, gain: 0.6, type: "triangle" });
    else if (result === "good") scheduleBeep(audioNow(), { freq: 1320, duration: 0.07, gain: 0.5, type: "triangle" });
    else scheduleBeep(audioNow(), { freq: 180, duration: 0.18, gain: 0.55, type: "sawtooth" });
  }

  _finish() {
    if (this.finished) return;
    this.finished = true;
    this.turn.finish();
    if (this.onClose) this.onClose({
      success: this.turn.success,
      hits: this.turn.hits,
      greats: this.turn.greats,
      total: this.turn.total,
      difficulty: this.difficulty,
    });
  }

  _pointerAngle(tm) {
    const { start, turnSeconds } = this.turn;
    if (tm < start) return POINTER_START;
    return POINTER_START + Math.min(1, (tm - start) / turnSeconds) * Math.PI * 2;
  }

  render(ctx) {
    const turn = this.turn;
    const cfg = turn.cfg;
    const tNow = this._now();
    const easy = this.difficulty === "easy";

    const grad = ctx.createRadialGradient(CX, CY, 60, CX, CY, 480);
    grad.addColorStop(0, "rgba(20, 14, 16, 0.78)");
    grad.addColorStop(1, "rgba(0, 0, 0, 0.92)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 960, 540);

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    ctx.fillStyle = easy ? "#cccccc" : "#ff8866";
    ctx.font = "bold 18px 'COR Marker', monospace";
    ctx.fillText(t(easy ? "lock.easy.title" : "lock.hard.title"), 480, 90);
    ctx.fillStyle = "#888";
    ctx.font = "12px 'COR Marker', monospace";
    ctx.fillText(t(cfg.label), 480, 110);

    const next = turn.nextPending();
    const dotW = 22, gap = 6;
    const totalW = turn.pins.length * dotW + (turn.pins.length - 1) * gap;
    const bx = 480 - totalW / 2;
    for (let i = 0; i < turn.pins.length; i++) {
      ctx.fillStyle = resultColour(turn.results[i], i === next);
      ctx.fillRect(bx + i * (dotW + gap), 130, dotW, 8);
    }

    const beatsIn = (tNow - turn.start) / turn.beat;
    const into = beatsIn >= 0 && beatsIn < BEATS_PER_TURN ? beatsIn - Math.floor(beatsIn) : 1;
    const throb = Math.max(0, 1 - into * 3);
    ctx.fillStyle = "#0a0808";
    ctx.beginPath();
    ctx.arc(CX, CY, RADIUS + 4 * throb, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = lerpHex("#1c1418", "#3a2a2c", throb);
    ctx.lineWidth = RING;
    ctx.beginPath();
    ctx.arc(CX, CY, RADIUS, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "#3a2a2c";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(CX, CY, RADIUS - RING / 2, 0, Math.PI * 2);
    ctx.stroke();

    const perMs = (Math.PI * 2) / (turn.turnSeconds * 1000);
    const good = Math.max(cfg.goodMs * perMs, 0.15), great = Math.max(cfg.greatMs * perMs, 0.07);
    for (let i = 0; i < turn.pins.length; i++) {
      const a = beatAngle(turn.pins[i]);
      const r = turn.results[i];
      if (r === null) {
        band(ctx, a - good, a + good, "rgba(225, 225, 230, 0.35)");
        band(ctx, a - great, a + great, "rgba(255, 56, 76, 0.6)");
      } else {
        band(ctx, a - good, a + good, r === "miss" ? "rgba(255, 112, 97, 0.25)" : "rgba(122, 240, 122, 0.55)");
      }
    }

    for (let b = 0; b < BEATS_PER_TURN; b++) {
      const a = beatAngle(b);
      const r0 = RADIUS - RING - (b === 0 ? 8 : 4), r1 = RADIUS + 6;
      const lit = beatsIn >= b && beatsIn < b + 0.35;
      const k = turn.pins.indexOf(b);
      const pinHere = k >= 0 && turn.results[k] === null;
      ctx.strokeStyle = lit ? "#ffd166" : pinHere ? "rgba(255,255,255,0.8)" : "rgba(255,255,255,0.3)";
      ctx.lineWidth = lit ? 3 : 2;
      ctx.beginPath();
      ctx.moveTo(CX + Math.cos(a) * r0, CY + Math.sin(a) * r0);
      ctx.lineTo(CX + Math.cos(a) * r1, CY + Math.sin(a) * r1);
      ctx.stroke();
      ctx.fillStyle = pinHere ? "#ffd166" : "rgba(255,255,255,0.45)";
      ctx.font = `${pinHere ? "bold " : ""}13px 'COR Marker', monospace`;
      ctx.fillText(String(b + 1), CX + Math.cos(a) * LABEL_R, CY + Math.sin(a) * LABEL_R);
    }

    drawNeedle(ctx, RADIUS - 3, this._pointerAngle(tNow), tNow < turn.start);
    ctx.fillStyle = "#1a1418";
    ctx.beginPath();
    ctx.arc(CX, CY, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#3a2a2c";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = "#0a0808";
    ctx.beginPath();
    ctx.arc(CX, CY - 4, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(CX - 3, CY - 4, 6, 16);

    if (this.lastResultTimer > 0 && this.lastResult) {
      const a = this.lastResultTimer / 0.45;
      const [col, label] = this.lastResult === "great" ? ["#ff3344", t("lock.great")]
        : this.lastResult === "good" ? ["#7af07a", t("lock.hit")] : ["#ff7060", t("lock.miss")];
      ctx.font = `bold ${Math.floor(28 + (1 - a) * 6)}px 'COR Marker', monospace`;
      ctx.fillStyle = `rgba(${hexR(col)}, ${hexG(col)}, ${hexB(col)}, ${a})`;
      ctx.fillText(label, CX, 136);
    }

    const ready = tNow < turn.start;
    if (ready || next >= 0) {
      ctx.fillStyle = "#ffd166";
      ctx.font = `bold ${ready ? 24 : 18}px 'COR Marker', monospace`;
      ctx.fillText(ready ? t("lock.ready") : t("lock.onBeat", { n: turn.pins[next] + 1 }), CX, 440);
    }

    ctx.fillStyle = "#888";
    ctx.font = "12px 'COR Marker', monospace";
    ctx.fillText(t("lock.help", { need: cfg.minHits, total: cfg.pins }), 480, 480);
    ctx.fillText(t("lock.giveUp"), 480, 498);
    ctx.textBaseline = "alphabetic";
  }
}

const beatAngle = (beat) => POINTER_START + (beat / BEATS_PER_TURN) * Math.PI * 2;

function resultColour(r, next) {
  if (r === "great") return "#ff3344";
  if (r === "good") return "#7af07a";
  if (r === "miss") return "#ff7060";
  return next ? "#dddddd" : "rgba(255,255,255,0.15)";
}

function band(ctx, a0, a1, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(CX, CY, RADIUS - 1, a0, a1);
  ctx.arc(CX, CY, RADIUS - RING, a1, a0, true);
  ctx.closePath();
  ctx.fill();
}

function drawNeedle(ctx, r, angle, idle) {
  const tipX = CX + Math.cos(angle) * r;
  const tipY = CY + Math.sin(angle) * r;
  const baseLen = r - 22;
  const baseX = CX + Math.cos(angle) * baseLen;
  const baseY = CY + Math.sin(angle) * baseLen;
  const perpX = -Math.sin(angle);
  const perpY = Math.cos(angle);
  const w = 6;

  ctx.fillStyle = idle ? "#9a3a44" : "#ff3344";
  ctx.beginPath();
  ctx.moveTo(tipX, tipY);
  ctx.lineTo(baseX + perpX * w, baseY + perpY * w);
  ctx.lineTo(baseX - perpX * w, baseY - perpY * w);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#000";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = "#3a1818";
  ctx.beginPath();
  ctx.arc(CX, CY, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#7a3a3a";
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function lerpHex(a, b, k) {
  const ch = (h, i) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  const m = (i) => Math.round(ch(a, i) + (ch(b, i) - ch(a, i)) * k);
  return `rgb(${m(0)}, ${m(1)}, ${m(2)})`;
}
function hexR(c) { return parseInt(c.substring(1, 3), 16); }
function hexG(c) { return parseInt(c.substring(3, 5), 16); }
function hexB(c) { return parseInt(c.substring(5, 7), 16); }
