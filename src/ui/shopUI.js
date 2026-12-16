import { createWeapon } from "../weapons/weapon.js";
import { spawnDroppedWeapon } from "../entities/droppedWeapon.js";
import { t } from "../core/i18n.js";
import { drawPanel, drawButton, drawPaperSwatch, SWATCH_COLORS, INK, INK_SOFT, INK_SEL } from "./uiKit.js";
import { OVERLAY_BOARDS } from "./overlayBoards.js";
import { drawSprite, hasSprite } from "../core/sprite.js";
import { itemName, itemDesc } from "../core/names.js";
import { shopStock, itemIconKey, restores, useNow, inventoryEntry } from "../data/items.js";
import { healHp, healSanity } from "../core/gameState.js";

const spriteKeyFor = itemIconKey;

export function defaultStock() { return shopStock(); }

export class ShopOverlay {
  constructor({ gameState, stock, onClose, room = null, player = null }) {
    this.gameState = gameState;
    this.stock = stock;
    this.onClose = onClose;
    this.room = room;
    this.player = player;
    this.captureInput = true;
    this.finished = false;
    this.selected = 0;
    this._rowRects = [];
    this.boxW = 560;
    this.boxH = 420;
    this.boxX = (960 - this.boxW) / 2;
    this.boxY = (540 - this.boxH) / 2;
    this.toast = "";
    this.toastTime = 0;

    this.rowH = 44;
    this.listY = this.boxY + 60;
    this.listH = this.boxH - 60 - 60;
    this.scrollOffset = 0;
  }

  _maxScroll() {
    const totalH = this.stock.length * this.rowH;
    return Math.max(0, totalH - this.listH);
  }

  _ensureSelectedVisible() {
    const top = this.selected * this.rowH;
    const bottom = top + this.rowH;
    if (top < this.scrollOffset) this.scrollOffset = top;
    else if (bottom > this.scrollOffset + this.listH) this.scrollOffset = bottom - this.listH;
    this.scrollOffset = Math.max(0, Math.min(this._maxScroll(), this.scrollOffset));
  }

  onKey(key) {
    if (key === "escape" || key === "e") return this._close();
    if (key === "arrowup" || key === "up" || key === "w") {
      this.selected = (this.selected - 1 + this.stock.length) % this.stock.length;
      this._ensureSelectedVisible();
    } else if (key === "arrowdown" || key === "down" || key === "s") {
      this.selected = (this.selected + 1) % this.stock.length;
      this._ensureSelectedVisible();
    } else if (key === "pageup") {
      this.scrollOffset = Math.max(0, this.scrollOffset - this.listH);
    } else if (key === "pagedown") {
      this.scrollOffset = Math.min(this._maxScroll(), this.scrollOffset + this.listH);
    } else if (key === "home") {
      this.selected = 0; this._ensureSelectedVisible();
    } else if (key === "end") {
      this.selected = this.stock.length - 1; this._ensureSelectedVisible();
    } else if (key === "enter" || key === "space") this._buy(this.selected);
    return true;
  }

  onClick(x, y) {

    if (this._buyBtn && pointInside(x, y, this._buyBtn)) {
      this._buy(this.selected);
      return true;
    }

    if (y < this.listY || y > this.listY + this.listH) return true;
    for (const r of this._rowRects) {
      if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
        this.selected = r._index;
        return true;
      }
    }
    return true;
  }

  onWheel(deltaY  ) {
    this.scrollOffset = Math.max(0, Math.min(this._maxScroll(), this.scrollOffset + deltaY * 0.6));
    return true;
  }

  update(dt) { if (this.toastTime > 0) this.toastTime = Math.max(0, this.toastTime - dt); }

  _setToast(t) { this.toast = t; this.toastTime = 2; }

  _buy(idx) {
    const item = this.stock[idx];
    if (!item) return;
    const gs = this.gameState;
    if (gs.gold < item.price) { this._setToast(t("shop.noGold")); return; }

    const heals = item.type === "consumable" ? restores(item.id) : null;
    if (heals) {
      if (heals.sanity ? gs.sanity >= gs.maxSanity : gs.hp >= gs.maxHp) {
        this._setToast(t(heals.sanity ? "shop.fullSan" : "shop.fullHp"));
        return;
      }
      gs.gold -= item.price;
      const n = useNow(gs, item.id, { hp: healHp, san: healSanity });
      this._setToast(t(heals.sanity ? "shop.healedSan" : "shop.healedHp", { name: itemName(item), n }));
      return;
    }
    gs.gold -= item.price;
    if (item.type === "stat") {
      if (item.raises) gs.attributes[item.raises] += 1;
    } else if (item.type === "weapon") {

      if (gs.weapon?.id === item.id) {
        gs.gold += item.price;
        this._setToast(t("shop.refund"));
        return;
      }

      const previous = gs.weapon;
      if (previous && this.room && this.player) {
        spawnDroppedWeapon(this.room, previous.id, this.player.cx, this.player.cy);
      }
      gs.weapon = createWeapon(item.id);
      this._setToast(t(previous ? "shop.equippedDropped" : "shop.equipped", { name: itemName(item) }));
      return;
    } else {
      const inv = gs.items.find(i => i.id === item.id);
      if (inv) inv.quantity += 1;
      else gs.items.push(inventoryEntry(item.id, 1));
    }
    this._setToast(t("shop.bought", { name: itemName(item) }));
  }

  _close() {
    this.finished = true;
    if (this.onClose) this.onClose();
    return true;
  }

  render(ctx) {
    ctx.fillStyle = "rgba(0,0,0,0.7)";
    ctx.fillRect(0, 0, 960, 540);

    const B = OVERLAY_BOARDS.shop;
    drawPanel(ctx, B.x, B.y, B.w, B.h, "card", B.seed);

    ctx.fillStyle = INK_SEL;
    ctx.font = "bold 18px 'COR Marker', monospace";
    ctx.textAlign = "center";
    ctx.fillText(t("shop.title", { name: "Brennick" }), 480, this.boxY + 28);

    ctx.fillStyle = INK;
    ctx.font = "bold 13px 'COR Marker', monospace";
    ctx.textAlign = "right";

    ctx.fillText(t("shop.gold", { amount: this.gameState.gold }), this.boxX + this.boxW - 52, this.boxY + 28);

    this._rowRects = [];
    const listX = this.boxX + 28;
    const listW = this.boxW - 56 - 14;
    ctx.save();
    ctx.beginPath();
    ctx.rect(listX, this.listY, listW, this.listH);
    ctx.clip();

    const firstVisible = Math.max(0, Math.floor(this.scrollOffset / this.rowH) - 1);
    const lastVisible = Math.min(
      this.stock.length - 1,
      Math.ceil((this.scrollOffset + this.listH) / this.rowH) + 1,
    );
    for (let i = firstVisible; i <= lastVisible; i++) {
      const it = this.stock[i];
      const y = this.listY + i * this.rowH - this.scrollOffset;
      const r = { x: listX + 4, y, w: listW - 8, h: this.rowH - 4, _index: i };
      this._rowRects.push(r);
      const sel = i === this.selected;
      if (sel) {
        ctx.fillStyle = "rgba(255, 190, 70, 0.30)";
        ctx.fillRect(r.x, r.y, r.w, r.h);
      }

      const [fill, edge] = SWATCH_COLORS[it.type] ?? SWATCH_COLORS.default;
      drawPaperSwatch(ctx, r.x + 22, y + this.rowH / 2 - 2, 36, 34, fill, edge, i + 3);
      const sk = spriteKeyFor(it);
      if (hasSprite(sk)) drawSprite(ctx, sk, r.x + 22, y + this.rowH / 2 - 2, 30);
      ctx.fillStyle = sel ? INK_SEL : INK;
      ctx.font = sel ? "bold 13px 'COR Marker', monospace" : "13px 'COR Marker', monospace";
      ctx.textAlign = "left";
      ctx.fillText(itemName(it), r.x + 46, y + 17);
      ctx.font = "11px 'COR Marker', monospace";
      ctx.fillStyle = INK_SOFT;
      ctx.fillText(itemDesc(it), r.x + 46, y + 31);
      ctx.font = "bold 13px 'COR Marker', monospace";
      ctx.fillStyle = "#7a5a10";
      ctx.textAlign = "right";
      ctx.fillText(t("shop.price", { price: it.price }), r.x + r.w - 6, y + 22);
    }
    ctx.restore();

    const maxScroll = this._maxScroll();
    if (maxScroll > 0) {
      const trackX = this.boxX + this.boxW - 38;
      const trackY = this.listY;
      const trackH = this.listH;
      ctx.fillStyle = "rgba(0,0,0,0.12)";
      ctx.fillRect(trackX, trackY, 6, trackH);
      const thumbH = Math.max(20, trackH * (this.listH / (this.stock.length * this.rowH)));
      const thumbY = trackY + (trackH - thumbH) * (this.scrollOffset / maxScroll);
      ctx.fillStyle = "rgba(36, 21, 5, 0.55)";
      ctx.fillRect(trackX, thumbY, 6, thumbH);
    }

    const sel = this.stock[this.selected];
    const canAfford = sel ? this.gameState.gold >= sel.price : false;
    this._buyBtn = {
      x: 480 - 90, y: this.boxY + this.boxH - 44, w: 180, h: 28,
    };
    const btn = this._buyBtn;
    drawButton(ctx, btn.x, btn.y, btn.w, btn.h, canAfford);
    ctx.fillStyle = canAfford ? "#1d6a20" : INK_SOFT;
    ctx.font = "bold 13px 'COR Marker', monospace";
    ctx.textAlign = "center";
    const label = sel
      ? (canAfford
          ? t("shop.buyBtnAfford", { price: sel.price })
          : t("shop.buyBtnNeed", { amount: sel.price - this.gameState.gold }))
      : t("shop.selectItem");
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
    ctx.fillText(t("shop.help"), 480, this.boxY + this.boxH - 12);
  }
}

function pointInside(px, py, r) {
  return r && px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
}
