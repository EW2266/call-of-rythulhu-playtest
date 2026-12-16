import { rhythm } from "../core/rhythm.js";
import { healHp, healSanity, recomputeDerived, awardExp } from "../core/gameState.js";
import { emit } from "../core/particles.js";
import { drawSprite, hasSprite, USE_CHARACTER_SPRITES } from "../core/sprite.js";
import { getItem, itemIconKey } from "../data/items.js";

const MAGNET_RADIUS = USE_CHARACTER_SPRITES ? 110 : 55;
const MAGNET_SPEED = 300;
const COLLECT_DIST = USE_CHARACTER_SPRITES ? 38 : 18;
const PRIZE_SIZE = 60;

export const PickupKind = Object.freeze({
  Gold: "Gold",
  Exp: "Exp",
  Hp: "Hp",
  San: "San",
  Item: "Item",
  Weapon: "Weapon",
  Stat: "Stat",
});

export class Pickup {

  constructor({ x, y, kind, amount = 1, item = null, weapon = null, attribute = null, prize = null } = {}) {
    this.prize = prize;
    const size = prize ? PRIZE_SIZE : 14;
    this.x = prize ? x - size / 2 : x; this.y = prize ? y - size / 2 : y;
    this.w = size; this.h = size;
    this.kind = kind;
    this.amount = amount;
    this.item = item;
    this.weapon = weapon;
    this.attribute = attribute;
    this.removed = false;
    this.bobOffset = 0;
    this.beatPhase = Math.random();
    this.fake = false;
  }

  get cx() { return this.x + this.w / 2; }
  get cy() { return this.y + this.h / 2; }
  get rect() { return { x: this.x, y: this.y, w: this.w, h: this.h }; }
  get radius() { return this.w / 2; }

  update(dt, player = null) {
    const phase = (rhythm.running ? rhythm.getBeatProgress() : 0) + this.beatPhase;
    this.bobOffset = Math.sin(phase * Math.PI * 2) * 3;

    if (player) {
      const tx = player.feetCx ?? player.cx;
      const ty = player.feetCy ?? player.cy;
      const dx = tx - this.cx, dy = ty - this.cy;
      const d = Math.hypot(dx, dy);
      if (d > 1 && d < MAGNET_RADIUS) {
        const pull = MAGNET_SPEED * (1 - d / MAGNET_RADIUS);
        this.x += (dx / d) * pull * dt;
        this.y += (dy / d) * pull * dt;
      }
    }
  }

  tryCollect(player, gameState) {
    const dx = (player.feetCx ?? player.cx) - this.cx;
    const dy = (player.feetCy ?? player.cy) - this.cy;
    if (dx * dx + dy * dy > COLLECT_DIST * COLLECT_DIST) return false;
    if (this.fake) {

      this.removed = true;
      emit({ x: this.cx, y: this.cy, count: 10, color: "#1a1410", speed: 60, life: 0.45 });
      return false;
    }
    this._apply(gameState);
    this.removed = true;

    if ((this.kind === PickupKind.Item || this.kind === PickupKind.Stat) && typeof player.celebrateItem === "function") {
      const info = getItem(this.prize ?? this.item?.id);
      player.celebrateItem(info ? itemIconKey(info) : null);
    }
    emit({ x: this.cx, y: this.cy, count: 8, color: this._color(), speed: 80, life: 0.3 });
    return true;
  }

  _apply(state) {
    switch (this.kind) {
      case PickupKind.Gold: state.gold += this.amount; break;
      case PickupKind.Exp:  awardExp(state, this.amount); break;
      case PickupKind.Hp:   healHp(state, this.amount); break;
      case PickupKind.San:  healSanity(state, this.amount); break;
      case PickupKind.Item:
        if (this.item) {
          const inv = state.items.find(i => i.id === this.item.id);
          if (inv) inv.quantity += this.item.quantity ?? 1;
          else state.items.push({ ...this.item, quantity: this.item.quantity ?? 1 });
        }
        break;
      case PickupKind.Stat:
        if (this.attribute) {
          state.attributes[this.attribute] = (state.attributes[this.attribute] ?? 0) + this.amount;
          recomputeDerived(state);
        }
        break;
    }
  }

  _renderPrize(ctx) {
    const cx = this.cx, cy = this.cy + this.bobOffset;
    ctx.fillStyle = "rgba(0,0,0,0.4)";
    ctx.beginPath();
    ctx.ellipse(cx, this.y + this.h + 1, 26, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
    const info = getItem(this.prize);
    const key = info ? itemIconKey(info) : null;
    if (key && hasSprite(key)) {
      ctx.fillStyle = "rgba(255, 215, 100, 0.9)";
      ctx.beginPath();
      ctx.arc(cx, cy, 34, 0, Math.PI * 2);
      ctx.fill();
      drawSprite(ctx, key, cx, cy, PRIZE_SIZE);
      return;
    }
    ctx.fillStyle = this._color();
    ctx.beginPath();
    ctx.arc(cx, cy, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#000";
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = "#000";
    ctx.font = "bold 8px 'COR Marker', monospace";
    ctx.textAlign = "center";
    ctx.fillText(this.kind === PickupKind.Stat ? this.attribute?.[0] ?? "*" : "?", cx, cy + 3);
  }

  _color() {
    return {
      Gold: "#ffd166",
      Exp: "#7df0ff",
      Hp: "#ff6677",
      San: "#a26cf2",
      Item: "#ddd",
      Stat: "#7af07a",
      Weapon: "#ffa055",
    }[this.kind] ?? "#fff";
  }

  render(ctx) {
    if (this.prize) { this._renderPrize(ctx); return; }
    const cy = this.cy + this.bobOffset;
    ctx.fillStyle = "rgba(0,0,0,0.4)";
    ctx.beginPath();
    ctx.ellipse(this.cx, this.cy + this.h / 2 + 1, this.w / 2, 2, 0, 0, Math.PI * 2);
    ctx.fill();

    if (this.kind === PickupKind.Gold && hasSprite("prop_pickup_gold")) {
      drawSprite(ctx, "prop_pickup_gold", this.cx, cy, 16);
      return;
    }

    if (this.kind === PickupKind.Exp && hasSprite("prop_pickup_exp")) {
      ctx.fillStyle = "rgba(125, 240, 255, 0.28)";
      ctx.beginPath();
      ctx.arc(this.cx, cy, 9, 0, Math.PI * 2);
      ctx.fill();
      drawSprite(ctx, "prop_pickup_exp", this.cx, cy, 15);
      return;
    }

    if (this.kind === PickupKind.Hp && hasSprite("prop_pickup_hp")) {
      ctx.fillStyle = "rgba(255, 90, 90, 0.25)";
      ctx.beginPath();
      ctx.arc(this.cx, cy, 9, 0, Math.PI * 2);
      ctx.fill();
      drawSprite(ctx, "prop_pickup_hp", this.cx, cy, 15);
      return;
    }
    if (this.kind === PickupKind.San && hasSprite("prop_pickup_san")) {
      ctx.fillStyle = "rgba(185, 130, 255, 0.28)";
      ctx.beginPath();
      ctx.arc(this.cx, cy, 9, 0, Math.PI * 2);
      ctx.fill();
      drawSprite(ctx, "prop_pickup_san", this.cx, cy, 15);
      return;
    }

    const color = this._color();
    ctx.fillStyle = color;
    if (this.kind === PickupKind.Exp) {

      ctx.beginPath();
      ctx.moveTo(this.cx, cy - 7);
      ctx.lineTo(this.cx + 7, cy);
      ctx.lineTo(this.cx, cy + 7);
      ctx.lineTo(this.cx - 7, cy);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(this.cx, cy, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = "#000";
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = "#000";
    ctx.font = "bold 8px 'COR Marker', monospace";
    ctx.textAlign = "center";
    const ch = this.kind === PickupKind.Gold ? "$"
      : this.kind === PickupKind.Exp ? "E"
      : this.kind === PickupKind.Hp ? "+"
      : this.kind === PickupKind.San ? "S"
      : this.kind === PickupKind.Stat ? this.attribute?.[0] ?? "*"
      : "?";
    ctx.fillText(ch, this.cx, cy + 3);
  }
}
