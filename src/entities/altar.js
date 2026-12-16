import { rhythm } from "../core/rhythm.js";
import { distance } from "../core/collision.js";
import { recomputeDerived } from "../core/gameState.js";
import { ui } from "../ui/uiManager.js";
import { AltarOverlay } from "../ui/altarUI.js";
import { drawSprite, drawCastShadow, hasSprite, fitSize } from "../core/sprite.js";
import { danceNow, danceLift } from "../core/beatDance.js";
import { STAGE_LOOK } from "../data/stageLook.js";
import { t } from "../core/i18n.js";
import * as Ink from "../core/ink.js";

const _fit = { w: 0, h: 0 };
const _rune = [], _runeWob = [];
const RUNE_PAPER = Ink.tint("rgb(125, 240, 255)");

export class Altar {

  get promptText() { return t("prompt.altar"); }

  constructor({ x, y } = {}) {
    this.x = x; this.y = y;
    this.w = 56; this.h = 56;
    this.solid = true;
    this.removed = false;

    this.blocksBullets = true;
    this.interactionKey = "e";
    this.interactionRange = 96;
    this.beatPulse = 0;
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

  async interact(player, gameState) {
    return new Promise((resolve) => {
      ui.push(new AltarOverlay({
        gameState,
        onClose: () => {
          recomputeDerived(gameState);
          resolve({ ok: true, path: "altar" });
        },
      }));
    });
  }

  update(dt) {
    const phase = rhythm.getBeatProgress();
    this.beatPulse = 1 - phase;
  }

  render(ctx) {

    const d = STAGE_LOOK;
    const pose = danceNow(d.danceProps);
    const art = hasSprite("npc_altar");
    const size = this.w * 1.3;
    const lift = danceLift(pose, art ? fitSize("npc_altar", size, _fit).h : this.h, d.danceHopPx);
    const by = this.cy - lift;
    const sq = { sx: pose.sx, sy: pose.sy };

    if (art) drawCastShadow(ctx, "npc_altar", this.cx, by, size, 0, sq);

    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.beginPath();
    ctx.ellipse(this.cx, this.cy + this.h / 2 + 4, this.w / 2, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    if (art) {
      drawSprite(ctx, "npc_altar", this.cx, by, size, 0, sq);
    } else {
      ctx.save();
      ctx.translate(this.cx, this.cy + this.h / 2);
      ctx.scale(pose.sx, pose.sy);
      ctx.translate(-this.cx, -this.cy - this.h / 2 - d.danceHopPx * pose.hop / pose.sy);

      ctx.fillStyle = "#3a2a4a";
      ctx.fillRect(this.x, this.y + this.h * 0.5, this.w, this.h * 0.5);
      ctx.strokeStyle = "#000";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(this.x, this.y + this.h * 0.5, this.w, this.h * 0.5);

      const tw = this.w * 0.7;
      const th = this.h * 0.5;
      ctx.fillStyle = "#5a4a6a";
      ctx.fillRect(this.cx - tw / 2, this.cy - th / 2, tw, th);
      ctx.strokeRect(this.cx - tw / 2, this.cy - th / 2, tw, th);
      ctx.restore();
    }

    const rr = 7 + this.beatPulse * 3;
    _rune.length = 8;
    for (let i = 0; i < 4; i++) {
      const k = rr * (i % 2 === 0 ? 0.75 : 1.1);
      _rune[i * 2] = this.cx + Math.cos(i * Math.PI / 2) * k;
      _rune[i * 2 + 1] = this.cy - Math.sin(i * Math.PI / 2) * k;
    }
    Ink.wobble(_runeWob, _rune, rr * 0.08, 17, Ink.inkNow());
    Ink.cutout(ctx, _runeWob, RUNE_PAPER, { shadow: false, outlineScale: 0.8 });
  }

  renderPrompt(ctx) {
    const text = t("prompt.pray");
    const y = this.y - 8;
    ctx.font = "12px 'COR Marker', monospace";
    ctx.textAlign = "center";
    const w = ctx.measureText(text).width + 12;
    ctx.fillStyle = "rgba(0,0,0,0.7)";
    ctx.fillRect(this.cx - w / 2, y - 14, w, 18);
    ctx.fillStyle = "#7df0ff";
    ctx.fillText(text, this.cx, y);
  }
}
