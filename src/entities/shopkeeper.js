import { distance } from "../core/collision.js";
import { ui } from "../ui/uiManager.js";
import { ShopOverlay, defaultStock } from "../ui/shopUI.js";
import { drawSprite, drawCastShadow, hasSprite, fitSize, USE_CHARACTER_SPRITES } from "../core/sprite.js";
import { danceNow, danceLift } from "../core/beatDance.js";
import { STAGE_LOOK } from "../data/stageLook.js";

const _fit = { w: 0, h: 0 };
import { t } from "../core/i18n.js";

export class ShopKeeper {

  get promptText() { return t("prompt.shop"); }

  constructor({ x, y } = {}) {
    this.x = x; this.y = y;

    this.w = USE_CHARACTER_SPRITES ? 80 : 26;
    this.h = USE_CHARACTER_SPRITES ? 80 : 26;
    this.solid = true;
    this.removed = false;

    this.blocksBullets = true;
    this.interactionKey = "e";

    this.interactionRange = USE_CHARACTER_SPRITES ? 96 : 64;
    this.bobOffset = 0;
    this.stock = defaultStock();
  }

  get cx() { return this.x + this.w / 2; }
  get cy() { return this.y + this.h / 2; }
  get rect() { return { x: this.x, y: this.y, w: this.w, h: this.h }; }

  get solidRect() {
    const h = this.h * 0.4;
    return { x: this.x, y: this.y + this.h - h, w: this.w, h };
  }
  get bulletRect() { return this.rect; }
  get radius() { return Math.max(this.w, this.h) / 2; }

  isAvailable() { return true; }
  inRangeOf(player) {
    return distance({ x: player.cx, y: player.cy }, { x: this.cx, y: this.cy }) <= this.interactionRange;
  }

  async interact(player, gameState, _choiceFn, _skillFn, ctx) {
    return new Promise((resolve) => {
      ui.push(new ShopOverlay({
        gameState,
        stock: this.stock,
        room: ctx?.room ?? null,
        player,
        onClose: () => resolve({ ok: true, path: "shop" }),
      }));
    });
  }

  update(dt) {}

  render(ctx) {

    const d = STAGE_LOOK;
    const pose = danceNow(d.danceProps);
    const art = USE_CHARACTER_SPRITES && hasSprite("npc_shopkeeper");
    const size = this.w * 1.1;
    const lift = danceLift(pose, art ? fitSize("npc_shopkeeper", size, _fit).h : this.h, d.danceHopPx);
    const cy = this.cy - lift;
    const sq = { sx: pose.sx, sy: pose.sy };

    if (art) drawCastShadow(ctx, "npc_shopkeeper", this.cx, cy, size, 0, sq);

    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.beginPath();
    ctx.ellipse(this.cx, this.cy + this.h / 2 + 2, this.w / 2, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    if (art) {
      drawSprite(ctx, "npc_shopkeeper", this.cx, cy, size, 0, sq);
    } else {

      const bw = this.w * pose.sx, bh = this.h * pose.sy;
      ctx.fillStyle = "#daa055";
      ctx.fillRect(this.cx - bw / 2, cy - bh / 2, bw, bh);
      ctx.strokeStyle = "#000";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(this.cx - bw / 2, cy - bh / 2, bw, bh);

      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(this.cx - 4, cy - 2, 2, 0, Math.PI * 2);
      ctx.arc(this.cx + 4, cy - 2, 2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = "#dac24a";
    ctx.beginPath();
    const coinY = this.cy - lift * 2 - this.h / 2 - 12;
    ctx.arc(this.cx, coinY, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#000";
    ctx.font = "bold 9px 'COR Marker', monospace";
    ctx.textAlign = "center";
    ctx.fillText("$", this.cx, coinY + 3);
  }

  renderPrompt(ctx) {
    const text = t("prompt.trade");
    const y = this.y - 8;
    ctx.font = "12px 'COR Marker', monospace";
    ctx.textAlign = "center";
    const w = ctx.measureText(text).width + 12;
    ctx.fillStyle = "rgba(0,0,0,0.7)";
    ctx.fillRect(this.cx - w / 2, y - 14, w, 18);
    ctx.fillStyle = "#dac24a";
    ctx.fillText(text, this.cx, y);
  }
}
