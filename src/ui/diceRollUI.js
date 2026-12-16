import { ui } from "./uiManager.js";
import { drawPanel, drawButton, INK, INK_SOFT, INK_SEL } from "./uiKit.js";
import { OVERLAY_BOARDS } from "./overlayBoards.js";
import { t } from "../core/i18n.js";

export function rollIntCheck({ gameState, threshold, label = "Intelligence Check" }) {
  return new Promise((resolve) => {
    const intMod = gameState.attributes.INT;
    const roll = 1 + Math.floor(Math.random() * 20);
    const total = roll + intMod;
    const success = total >= threshold;
    ui.push(new DiceRollOverlay({
      label, intMod, roll, threshold, total, success,
      onClose: () => resolve({ roll, intMod, total, threshold, success }),
    }));
  });
}

class DiceRollOverlay {
  constructor({ label, intMod, roll, threshold, total, success, onClose }) {
    this.label = label;
    this.intMod = intMod;
    this.finalRoll = roll;
    this.threshold = threshold;
    this.total = total;
    this.success = success;
    this.onClose = onClose;
    this.captureInput = true;
    this.finished = false;

    this.phase = "rolling";
    this.timer = 0;
    this.rollDuration = 1.1;
    this.displayedRoll = 1;

    this.boxW = 460;
    this.boxH = 260;
    this.boxX = (960 - this.boxW) / 2;
    this.boxY = (540 - this.boxH) / 2;
    this._closeRect = null;
  }

  update(dt) {
    this.timer += dt;
    if (this.phase === "rolling") {
      if (this.timer < this.rollDuration) {

        this.displayedRoll = 1 + Math.floor(Math.random() * 20);
      } else {
        this.displayedRoll = this.finalRoll;
        this.phase = "result";
        this.timer = 0;
      }
    }
  }

  onKey(key) {
    if (this.phase === "result" && (key === "enter" || key === "space" || key === "escape" || key === "e")) {
      this._close();
    }
    return true;
  }

  onClick(x, y) {
    if (this.phase === "result" && this._closeRect && pointInside(x, y, this._closeRect)) this._close();
    return true;
  }

  _close() {
    this.finished = true;
    if (this.onClose) this.onClose();
  }

  render(ctx) {
    ctx.fillStyle = "rgba(0,0,0,0.65)";
    ctx.fillRect(0, 0, 960, 540);

    const B = OVERLAY_BOARDS.dice;
    drawPanel(ctx, B.x, B.y, B.w, B.h, "card", B.seed);

    ctx.fillStyle = INK_SEL;
    ctx.font = "bold 18px 'COR Marker', monospace";
    ctx.textAlign = "center";
    ctx.fillText(this.label, 480, this.boxY + 30);

    ctx.fillStyle = INK_SOFT;
    ctx.font = "bold 12px 'COR Marker', monospace";
    ctx.fillText(t("dice.check", { int: this.intMod, dc: this.threshold }), 480, this.boxY + 52);

    const dieY = this.boxY + 110;
    ctx.font = "bold 56px 'COR Marker', monospace";
    let dieColor = INK;
    if (this.phase === "result") dieColor = this.finalRoll === 20 ? "#1d5a8a"
      : this.finalRoll === 1 ? INK_SEL
      : this.success ? "#1d6a20" : INK_SEL;
    ctx.fillStyle = dieColor;
    ctx.fillText(String(this.displayedRoll).padStart(2, "0"), 480, dieY);

    if (this.phase === "result") {
      ctx.fillStyle = INK;
      ctx.font = "bold 14px 'COR Marker', monospace";
      ctx.fillText(t("dice.sum", { roll: this.finalRoll, int: this.intMod, total: this.total, dc: this.threshold }), 480, dieY + 32);

      ctx.fillStyle = this.success ? "#1d6a20" : INK_SEL;
      ctx.font = "bold 16px 'COR Marker', monospace";
      ctx.fillText(this.success ? t("dice.success") : t("dice.failure"), 480, dieY + 56);

      this._closeRect = { x: this.boxX + (this.boxW - 160) / 2, y: this.boxY + this.boxH - 40, w: 160, h: 28 };
      drawButton(ctx, this._closeRect.x, this._closeRect.y, this._closeRect.w, this._closeRect.h, true);
      ctx.fillStyle = INK;
      ctx.font = "bold 13px 'COR Marker', monospace";
      ctx.fillText(t("dice.continue"), this._closeRect.x + this._closeRect.w / 2, this._closeRect.y + 19);
    } else {
      ctx.fillStyle = INK_SOFT;
      ctx.font = "12px 'COR Marker', monospace";
      ctx.fillText(t("dice.rolling"), 480, dieY + 32);
    }
  }
}

function pointInside(px, py, r) { return r && px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h; }
