import { ui } from "./uiManager.js";
import { healHp, healSanity, recomputeDerived } from "../core/gameState.js";
import { t } from "../core/i18n.js";
import { drawSprite, hasSprite } from "../core/sprite.js";
import { drawPanel, hoverSelect, INK, INK_SOFT, INK_SEL } from "./uiKit.js";
import { itemName, itemDesc } from "../core/names.js";

const ITEM_SPRITE_KEY = {
  blood_vial:  "item_blood_vial",
  eyeball:     "item_eyeball",
  rotten_meat: "item_rotten_meat",
  brain:       "item_brain",
  heart:       "item_heart",
  toes:        "item_toes",
  witchs_heart:    "passive_witchs_heart",
  sanity_sigil:    "passive_sanity_sigil",
  cthonic_bell:    "passive_cthonic_bell",
  whispering_bone: "passive_whispering_bone",
  veil_of_rlyeh:   "passive_veil_of_rlyeh",
  phylactery:      "passive_phylactery",
  scholars_lens:   "passive_scholars_lens",
  pulse_pendant:   "passive_pulse_pendant",
};

export function toggleInventory(state) {
  const top = ui.top();
  if (top instanceof InventoryOverlay) { top.finished = true; return; }
  ui.push(new InventoryOverlay(state));
}

export function consumeItem(state, item) {
  switch (item.id) {
    case "blood_vial":  healHp(state, 15); break;
    case "eyeball":     healSanity(state, 15); break;
    default: return false;
  }
  item.quantity -= 1;
  if (item.quantity <= 0) {
    const idx = state.items.indexOf(item);
    if (idx >= 0) state.items.splice(idx, 1);
  }
  recomputeDerived(state);
  return true;
}

class InventoryOverlay {
  constructor(state) {
    this.state = state;
    this.captureInput = true;
    this.finished = false;
    this.selected = 0;
    this.boxW = 480;
    this.boxH = 360;
    this.boxX = (960 - this.boxW) / 2;
    this.boxY = (540 - this.boxH) / 2;
    this._rowRects = [];
  }

  onKey(key) {
    if (key === "i" || key === "escape") { this.finished = true; return true; }
    const items = this.state.items;
    if (!items.length) return true;
    if (key === "arrowup" || key === "up" || key === "w")
      this.selected = (this.selected - 1 + items.length) % items.length;
    else if (key === "arrowdown" || key === "down" || key === "s")
      this.selected = (this.selected + 1) % items.length;
    else if (key === "enter" || key === "space" || key === "e") this._use(this.selected);
    return true;
  }

  update( ) { hoverSelect(this); }

  onClick(x, y) {
    for (let i = 0; i < this._rowRects.length; i++) {
      const r = this._rowRects[i];
      if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
        this.selected = i;
        this._use(i);
        return true;
      }
    }
    return true;
  }

  _use(idx) {
    const item = this.state.items[idx];
    if (!item) return;
    if (item.type === "consumable") {
      consumeItem(this.state, item);
      if (this.selected >= this.state.items.length) {
        this.selected = Math.max(0, this.state.items.length - 1);
      }
    }

  }

  render(ctx) {
    ctx.fillStyle = "rgba(0,0,0,0.72)";
    ctx.fillRect(0, 0, 960, 540);

    drawPanel(ctx, this.boxX, this.boxY, this.boxW, this.boxH, "paper");

    ctx.fillStyle = INK_SEL;
    ctx.font = "bold 18px 'COR Marker', monospace";
    ctx.textAlign = "center";
    ctx.fillText(t("inv.title"), 480, this.boxY + 28);

    const a = this.state.attributes;
    ctx.fillStyle = INK_SOFT;
    ctx.font = "bold 12px 'COR Marker', monospace";
    ctx.fillText(`STR ${a.STR}  INT ${a.INT}  COR ${a.COR}  DEX ${a.DEX}`, 480, this.boxY + 50);

    this._rowRects = [];
    let y = this.boxY + 80;
    if (!this.state.items.length) {
      ctx.fillStyle = INK_SOFT;
      ctx.font = "13px 'COR Marker', monospace";
      ctx.fillText(t("inv.empty"), 480, y + 16);
    } else {
      for (let i = 0; i < this.state.items.length; i++) {
        const it = this.state.items[i];
        const r = { x: this.boxX + 16, y, w: this.boxW - 32, h: 28 };
        this._rowRects.push(r);
        const sel = i === this.selected;
        if (sel) {
          ctx.fillStyle = "rgba(255, 190, 70, 0.30)";
          ctx.fillRect(r.x, r.y, r.w, r.h);
        }

        const spriteKey = ITEM_SPRITE_KEY[it.id];
        const textOffset = (spriteKey && hasSprite(spriteKey)) ? 30 : 0;
        if (textOffset) {
          drawSprite(ctx, spriteKey, r.x + 18, y + 14, 24);
        }
        ctx.fillStyle = sel ? INK_SEL : INK;
        ctx.font = sel ? "bold 13px 'COR Marker', monospace" : "13px 'COR Marker', monospace";
        ctx.textAlign = "left";
        ctx.fillText(`${itemName(it)}  ×${it.quantity}`, r.x + 8 + textOffset, y + 14);

        if (it.type === "passive") {
          ctx.fillStyle = "#1d5a8a";
          ctx.font = "bold 10px 'COR Marker', monospace";
          ctx.textAlign = "right";
          ctx.fillText(t("inv.equipped"), r.x + r.w - 10, y + 14);
        } else if (it.type === "consumable") {
          ctx.fillStyle = INK_SOFT;
          ctx.font = "10px 'COR Marker', monospace";
          ctx.textAlign = "right";
          ctx.fillText(t("inv.use"), r.x + r.w - 10, y + 14);
        }
        ctx.font = "11px 'COR Marker', monospace";
        ctx.fillStyle = INK_SOFT;
        ctx.textAlign = "left";
        ctx.fillText(itemDesc(it), r.x + 8 + textOffset, y + 26);
        y += 32;
      }
    }

    ctx.fillStyle = INK_SOFT;
    ctx.font = "11px 'COR Marker', monospace";
    ctx.textAlign = "center";
    ctx.fillText(t("inv.help"), 480, this.boxY + this.boxH - 14);
  }
}
