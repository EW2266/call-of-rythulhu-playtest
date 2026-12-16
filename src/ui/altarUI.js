import { spendStatPoint, recomputeDerived } from "../core/gameState.js";
import { t } from "../core/i18n.js";
import { drawPanel, drawButton, drawArrowCursor, hoverSelect, INK, INK_SOFT, INK_SEL } from "./uiKit.js";
import { OVERLAY_BOARDS } from "./overlayBoards.js";

export class AltarOverlay {
  constructor({ gameState, onClose }) {
    this.gameState = gameState;
    this.onClose = onClose;
    this.captureInput = true;
    this.finished = false;
    this.selected = 0;
    this.attrs = ["STR", "INT", "COR", "DEX"];
    this.boxW = 440;
    this.boxH = 320;
    this.boxX = (960 - this.boxW) / 2;
    this.boxY = (540 - this.boxH) / 2;
    this._rowRects = [];
    this._prayBtn = null;
    this.toast = "";
    this.toastTime = 0;
  }

  update(dt) {
    if (this.toastTime > 0) this.toastTime = Math.max(0, this.toastTime - dt);
    hoverSelect(this);
  }
  _setToast(t) { this.toast = t; this.toastTime = 1.6; }

  onKey(key) {
    if (key === "escape") return this._close();
    if (key === "arrowup" || key === "up" || key === "w") this.selected = (this.selected + 3) % 4;
    else if (key === "arrowdown" || key === "down" || key === "s") this.selected = (this.selected + 1) % 4;
    else if (key === "enter" || key === "space") this._buy(this.attrs[this.selected]);
    else {

      const idx = this.attrs.indexOf(key.toUpperCase());
      if (idx >= 0) this.selected = idx;
    }
    return true;
  }

  onClick(x, y) {
    if (this._prayBtn && pointInside(x, y, this._prayBtn)) {
      this._buy(this.attrs[this.selected]);
      return true;
    }
    for (let i = 0; i < this._rowRects.length; i++) {
      const r = this._rowRects[i];
      if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
        this.selected = i;
        return true;
      }
    }
    return true;
  }

  _buy(attr) {
    if ((this.gameState.statPoints ?? 0) <= 0) {
      this._setToast(t("altar.noPointsToast"));
      return;
    }
    if (spendStatPoint(this.gameState, attr)) {
      recomputeDerived(this.gameState);
      this._setToast(`+1 ${attr} (now ${this.gameState.attributes[attr]}).`);
    }
  }

  _close() {
    this.finished = true;
    if (this.onClose) this.onClose();
    return true;
  }

  render(ctx) {
    ctx.fillStyle = "rgba(0,0,0,0.7)";
    ctx.fillRect(0, 0, 960, 540);

    const B = OVERLAY_BOARDS.altar;
    drawPanel(ctx, B.x, B.y, B.w, B.h, "card", B.seed);

    ctx.fillStyle = "#1d5a8a";
    ctx.font = "bold 18px 'COR Marker', monospace";
    ctx.textAlign = "center";
    ctx.fillText(t("altar.title"), 480, this.boxY + 28);

    ctx.fillStyle = INK_SOFT;
    ctx.font = "bold 12px 'COR Marker', monospace";
    ctx.fillText(t("altar.points", { n: this.gameState.statPoints ?? 0 }), 480, this.boxY + 50);

    const labels = {
      STR: "Strength    (+max HP)",
      INT: "Intelligence (+SAN regen, treasures)",
      COR: "Courage     (+weapon damage)",
      DEX: "Dexterity   (+move speed)",
    };

    this._rowRects = [];
    let y = this.boxY + 80;
    for (let i = 0; i < this.attrs.length; i++) {
      const a = this.attrs[i];
      const r = { x: this.boxX + 20, y, w: this.boxW - 40, h: 32 };
      this._rowRects.push(r);
      const sel = i === this.selected;
      if (sel) {
        ctx.fillStyle = "rgba(255, 190, 70, 0.30)";
        ctx.fillRect(r.x, r.y, r.w, r.h);
        drawArrowCursor(ctx, r.x - 2, y + 16, 15);
      }
      ctx.fillStyle = sel ? INK_SEL : INK;
      ctx.font = sel ? "bold 14px 'COR Marker', monospace" : "14px 'COR Marker', monospace";
      ctx.textAlign = "left";
      ctx.fillText(`${a}  ${this.gameState.attributes[a]}`, r.x + 10, y + 20);
      ctx.font = "12px 'COR Marker', monospace";
      ctx.fillStyle = INK_SOFT;
      ctx.fillText(labels[a], r.x + 80, y + 20);
      y += 36;
    }

    const canAfford = (this.gameState.statPoints ?? 0) > 0;
    this._prayBtn = { x: 480 - 90, y: this.boxY + this.boxH - 60, w: 180, h: 28 };
    const btn = this._prayBtn;
    drawButton(ctx, btn.x, btn.y, btn.w, btn.h, canAfford);
    ctx.fillStyle = canAfford ? "#1d5a8a" : INK_SOFT;
    ctx.font = "bold 13px 'COR Marker', monospace";
    ctx.textAlign = "center";
    const sel = this.attrs[this.selected];
    const label = canAfford
      ? t("altar.prayBtn", { attr: t(`attr.${sel}`) })
      : t("altar.noPoints");
    ctx.fillText(label, btn.x + btn.w / 2, btn.y + btn.h / 2 + 4);

    if (this.toastTime > 0) {
      ctx.fillStyle = INK;
      ctx.font = "bold 12px 'COR Marker', monospace";
      ctx.textAlign = "center";
      ctx.fillText(this.toast, 480, btn.y - 8);
    }

    ctx.fillStyle = INK_SOFT;
    ctx.font = "11px 'COR Marker', monospace";
    ctx.textAlign = "center";
    ctx.fillText(t("altar.help"), 480, this.boxY + this.boxH - 14);
  }
}

function pointInside(px, py, r) {
  return r && px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
}
