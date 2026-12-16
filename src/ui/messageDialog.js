import { ui } from "./uiManager.js";
import { drawPanel, drawButton, INK, INK_SEL } from "./uiKit.js";
import { t } from "../core/i18n.js";
import { wrapLines } from "./textWrap.js";

export function showMessage({ title = "", body = "", onClose } = {}) {
  return new Promise((resolve) => {
    const overlay = new MessageOverlay({
      title,
      body,
      onClose: () => {
        if (onClose) onClose();
        resolve();
      },
    });
    ui.push(overlay);
  });
}

class MessageOverlay {
  constructor({ title, body, onClose }) {
    this.title = title;
    this.body = body;
    this.onClose = onClose;
    this.captureInput = true;
    this.finished = false;

    this.boxW = 480;
    this.boxH = 220;
    this.boxX = (960 - this.boxW) / 2;
    this.boxY = (540 - this.boxH) / 2;
    this._closeBtn = null;
  }

  onKey(key) {
    if (key === "enter" || key === "space" || key === "escape" || key === "e") this._close();
    return true;
  }

  onClick(x, y) {
    if (this._closeBtn && pointInside(x, y, this._closeBtn)) this._close();
    return true;
  }

  _close() {
    this.finished = true;
    if (this.onClose) this.onClose();
  }

  render(ctx) {
    ctx.fillStyle = "rgba(0,0,0,0.6)";
    ctx.fillRect(0, 0, 960, 540);

    drawPanel(ctx, this.boxX, this.boxY, this.boxW, this.boxH, "paper");

    ctx.fillStyle = INK_SEL;
    ctx.font = "bold 18px 'COR Marker', monospace";
    ctx.textAlign = "center";
    ctx.fillText(this.title, 480, this.boxY + 32);

    ctx.fillStyle = INK;
    ctx.font = "13px 'COR Marker', monospace";
    ctx.textAlign = "left";
    wrapText(ctx, this.body, this.boxX + 24, this.boxY + 64, this.boxW - 48, 18);

    this._closeBtn = { x: this.boxX + (this.boxW - 140) / 2, y: this.boxY + this.boxH - 40, w: 140, h: 28 };
    drawButton(ctx, this._closeBtn.x, this._closeBtn.y, this._closeBtn.w, this._closeBtn.h, true);
    ctx.fillStyle = INK;
    ctx.font = "bold 13px 'COR Marker', monospace";
    ctx.textAlign = "center";
    ctx.fillText(t("message.close"), this._closeBtn.x + this._closeBtn.w / 2, this._closeBtn.y + this._closeBtn.h - 9);
  }
}

function pointInside(px, py, r) { return r && px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h; }

function wrapText(ctx, text, x, y, maxW, lineH) {
  let cy = y;
  for (const ln of wrapLines((s) => ctx.measureText(s).width, text ?? "", maxW)) {
    if (!ln) continue;
    ctx.fillText(ln, x, cy);
    cy += lineH;
  }
}
