import { characterName } from "../core/names.js";
import { ui } from "./uiManager.js";
import { spendStatPoint, recomputeDerived, expForNextLevel } from "../core/gameState.js";
import { t } from "../core/i18n.js";
import { drawPanel, drawButton, drawGauge, drawArrowCursor, hoverSelect, anchorHover, INK, INK_SOFT, INK_SEL } from "./uiKit.js";

export function toggleStatMenu(state) {
  const top = ui.top();
  if (top instanceof StatMenuOverlay) { top.finished = true; return; }
  ui.push(new StatMenuOverlay(state));
}

const ATTRS = ["STR", "INT", "COR", "DEX"];

class StatMenuOverlay {
  constructor(state) {
    this.state = state;
    this.captureInput = true;
    this.finished = false;
    this.selected = 0;
    this.boxW = 540;
    this.boxH = 420;
    this.boxX = (960 - this.boxW) / 2;
    this.boxY = (540 - this.boxH) / 2;
    this._rowRects = [];
    this._plusBtns = [];
    this.toast = "";
    this.toastTime = 0;
  }

  update(dt) {
    if (this.toastTime > 0) this.toastTime = Math.max(0, this.toastTime - dt);
    hoverSelect(this);
  }
  _setToast(t) { this.toast = t; this.toastTime = 1.5; }

  onKey(key) {
    if (key === "c" || key === "escape") { this.finished = true; return true; }
    if (key === "arrowup" || key === "up" || key === "w") this.selected = (this.selected + 3) % 4;
    else if (key === "arrowdown" || key === "down" || key === "s") this.selected = (this.selected + 1) % 4;
    else if (key === "enter" || key === "space") { this._upgrade(ATTRS[this.selected]); return true; }

    anchorHover(this);
    return true;
  }

  onClick(x, y) {
    for (let i = 0; i < this._plusBtns.length; i++) {
      if (pointInside(x, y, this._plusBtns[i])) {
        this.selected = i;
        this._upgrade(ATTRS[i]);
        return true;
      }
    }
    for (let i = 0; i < this._rowRects.length; i++) {
      if (pointInside(x, y, this._rowRects[i])) {
        this.selected = i;
        return true;
      }
    }
    return true;
  }

  _upgrade(attr) {
    if ((this.state.statPoints ?? 0) <= 0) {
      this._setToast(t("stat.noPointsToast"));
      return;
    }
    if (spendStatPoint(this.state, attr)) {
      recomputeDerived(this.state);
      this._setToast(t("stat.raised", { attr, n: this.state.attributes[attr] }));
    }
  }

  render(ctx) {
    ctx.fillStyle = "rgba(0,0,0,0.7)";
    ctx.fillRect(0, 0, 960, 540);

    drawPanel(ctx, this.boxX, this.boxY, this.boxW, this.boxH, "paper");

    ctx.fillStyle = INK;
    ctx.font = "bold 18px 'COR Marker', monospace";
    ctx.textAlign = "left";

    ctx.fillText(characterName(this.state.characterId, this.state.characterName || "Character"), this.boxX + 20, this.boxY + 30);
    ctx.fillStyle = INK_SEL;
    ctx.font = "bold 16px 'COR Marker', monospace";
    ctx.textAlign = "right";
    ctx.fillText(t("stat.levelLabel", { n: this.state.level ?? 1 }), this.boxX + this.boxW - 20, this.boxY + 30);

    const needed = expForNextLevel(this.state.level ?? 1);
    const cur = this.state.exp ?? 0;
    const ratio = Math.max(0, Math.min(1, cur / needed));
    const barX = this.boxX + 20, barY = this.boxY + 40, barW = this.boxW - 40, barH = 16;
    const pos = drawGauge(ctx, barX, barY, barW, barH, ratio, "#7db8e8");
    ctx.fillStyle = INK;
    ctx.font = "bold 11px 'COR Marker', monospace";
    ctx.textAlign = "center";
    ctx.fillText(t("stat.expLabel", { cur, needed }), barX + barW / 2, pos.textY);

    const pts = this.state.statPoints ?? 0;
    ctx.fillStyle = pts > 0 ? INK_SEL : INK_SOFT;
    ctx.font = "bold 13px 'COR Marker', monospace";
    ctx.textAlign = "left";
    ctx.fillText(t("stat.points", { n: pts }), this.boxX + 20, this.boxY + 78);

    this._rowRects = [];
    this._plusBtns = [];
    const canSpend = pts > 0;
    let y = this.boxY + 96;
    for (let i = 0; i < ATTRS.length; i++) {
      const a = ATTRS[i];
      const r = { x: this.boxX + 20, y, w: this.boxW - 40, h: 34 };
      this._rowRects.push(r);
      const sel = i === this.selected;
      if (sel) {
        ctx.fillStyle = "rgba(255, 190, 70, 0.30)";
        ctx.fillRect(r.x, r.y, r.w, r.h);
        drawArrowCursor(ctx, r.x - 2, y + 17, 15);
      }
      const ty = y + 22;
      ctx.fillStyle = sel ? INK_SEL : INK;
      ctx.font = sel ? "bold 14px 'COR Marker', monospace" : "14px 'COR Marker', monospace";
      ctx.textAlign = "left";
      ctx.fillText(t(`attr.${a}`), r.x + 10, ty);
      ctx.textAlign = "right";
      ctx.fillText(String(this.state.attributes[a]), r.x + 210, ty);
      ctx.font = "12px 'COR Marker', monospace";
      ctx.fillStyle = INK_SOFT;
      ctx.textAlign = "left";
      ctx.fillText(t(`attr.${a}.desc`), r.x + 232, ty);
      if (canSpend) {
        const b = { x: r.x + r.w - 34, y: y + 4, w: 27, h: 26 };
        this._plusBtns.push(b);

        drawButton(ctx, b.x, b.y, b.w, b.h, false);
        if (sel) {
          ctx.fillStyle = "rgba(255, 190, 70, 0.30)";
          ctx.fillRect(b.x + 2, b.y + 2, b.w - 4, b.h - 4);
        }
        ctx.fillStyle = "#1d6a20";
        ctx.font = "bold 18px 'COR Marker', monospace";
        ctx.textAlign = "center";
        ctx.fillText("+", b.x + b.w / 2, b.y + b.h / 2 + 6);
      }
      y += 40;
    }

    const dy = y + 10;
    ctx.fillStyle = INK_SOFT;
    ctx.font = "12px 'COR Marker', monospace";
    ctx.textAlign = "left";
    ctx.fillText(
      t("stat.derived", {
        hp: this.state.hp, maxHp: this.state.maxHp, san: this.state.sanity, maxSan: this.state.maxSanity,
        move: Math.round((this.state.attributes.DEX - 5) * 8),
        dmg: (1 + (this.state.attributes.COR - 5) * 0.05).toFixed(2),
      }),
      this.boxX + 20, dy
    );

    if (this.toastTime > 0) {
      ctx.fillStyle = INK;
      ctx.font = "bold 12px 'COR Marker', monospace";
      ctx.textAlign = "center";
      ctx.fillText(this.toast, 480, this.boxY + this.boxH - 40);
    }

    ctx.fillStyle = INK_SOFT;
    ctx.font = "11px 'COR Marker', monospace";
    ctx.textAlign = "center";
    ctx.fillText(t("stat.help"), 480, this.boxY + this.boxH - 14);
  }
}

function pointInside(px, py, r) {
  return r && px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
}
