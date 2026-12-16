import { distance } from "../core/collision.js";
import { rhythm } from "../core/rhythm.js";
import { createWeapon, weaponName, drawHeldShape } from "../weapons/weapon.js";
import { WEAPON_DEFS } from "../data/weapons.js";
import { drawSprite, hasSprite } from "../core/sprite.js";
import { emit } from "../core/particles.js";
import { t } from "../core/i18n.js";
import * as Ink from "../core/ink.js";

const RING_GOLD = { r: 0.85, g: 0.62, b: 0.2, a: 1 };

const PICKUP_COOLDOWN = 0.45;

export const FLOOR_SCALE = 80 / 24;
const SIZE = 28 * FLOOR_SCALE;
const INTERACTION_RANGE = 60;
export const DROP_SPACING = 80;

export class DroppedWeapon {

  get promptText() { return t("prompt.swapLabel"); }

  constructor({ x, y, weaponId, angle = null } = {}) {
    this.x = x; this.y = y;

    this.w = SIZE; this.h = SIZE;
    this.weaponId = weaponId;
    this.solid = false;
    this.removed = false;
    this.interactionKey = "e";
    this.interactionRange = INTERACTION_RANGE;
    this._cooldown = PICKUP_COOLDOWN;

    this.angle = angle !== null ? angle : (Math.random() - 0.5) * 0.9;
    this.bobOffset = 0;
    this.beatPhase = Math.random();
    this.inkSeed = Ink.nextSeed();
  }

  get cx() { return this.x; }
  get cy() { return this.y; }
  get rect() { return { x: this.x - this.w / 2, y: this.y - this.h / 2, w: this.w, h: this.h }; }

  get sortY() { return this.y + this.h / 2; }
  get radius() { return this.w / 2; }

  isAvailable() { return !this.removed && this._cooldown <= 0; }
  inRangeOf(player) {
    return distance({ x: player.cx, y: player.cy }, { x: this.cx, y: this.cy }) <= this.interactionRange;
  }

  update(dt  ) {
    if (this._cooldown > 0) this._cooldown = Math.max(0, this._cooldown - dt);
    const phase = (rhythm.running ? rhythm.getBeatProgress() : 0) + this.beatPhase;
    this.bobOffset = Math.sin(phase * Math.PI * 2) * 1.5;
  }

  async interact(player, gameState, _choiceFn, _skillFn, ctx) {
    if (!this.isAvailable()) return { ok: false };
    const room = ctx?.room;
    const previous = gameState.weapon;

    gameState.weapon = createWeapon(this.weaponId);
    this.removed = true;
    emit({ x: this.cx, y: this.cy, count: 8, color: "#fff", speed: 100, life: 0.3 });

    if (previous && room) {
      spawnDroppedWeapon(room, previous.id, player.cx, player.cy);
    }
    return { ok: true, equipped: this.weaponId };
  }

  render(ctx) {
    const S = FLOOR_SCALE;
    const alpha = this._cooldown > 0 ? 0.55 : 1;

    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.beginPath();
    ctx.ellipse(this.cx, this.cy + 6 * S, 14 * S, 3 * S, 0, 0, Math.PI * 2);
    ctx.fill();

    const hy = this.cy + this.bobOffset - 2;
    ctx.fillStyle = `rgba(0,0,0,${0.25 * alpha})`;
    ctx.beginPath();
    ctx.ellipse(this.cx, hy + 6 * S, 14 * S, 3 * S, 0, 0, Math.PI * 2);
    ctx.fill();
    const def = WEAPON_DEFS[this.weaponId];
    const key = def?.heldSprite;
    ctx.save();
    ctx.globalAlpha *= alpha;
    if (key && hasSprite(key)) {
      drawSprite(ctx, key, this.cx, hy, (def.heldSizePx ?? 28) * S, this.angle);
    } else {

      ctx.translate(this.cx, hy);
      ctx.rotate(this.angle);
      ctx.scale(S, S);
      ctx.translate(-(def?.heldOffsetPx ?? 0), 0);
      drawHeldShape(ctx, createWeapon(this.weaponId));
    }
    ctx.restore();

    if (this._cooldown <= 0) {
      const phase = rhythm.running ? rhythm.getBeatProgress() : 0;
      Ink.dashedRing(ctx, this.cx, this.cy + this.bobOffset, 52 + 4 * (1 - phase), 2.4, 7,
        RING_GOLD, this.inkSeed, Ink.inkNow(), 0.6, 0.75);
    }
  }

  renderPrompt(ctx) {
    if (!this.isAvailable()) return;

    const text = t("prompt.swap", { name: weaponName(this.weaponId) });
    const y = this.y - 52;
    ctx.font = "12px 'COR Marker', monospace";
    ctx.textAlign = "center";
    const w = ctx.measureText(text).width + 12;
    ctx.fillStyle = "rgba(0,0,0,0.7)";
    ctx.fillRect(this.cx - w / 2, y - 14, w, 18);
    ctx.fillStyle = "#ffd166";
    ctx.fillText(text, this.cx, y);
  }
}

export function spawnDroppedWeapon(room, weaponId, x, y, minDist = DROP_SPACING) {
  const found = findFreeSpotNear(room, x, y, minDist);
  const drop = new DroppedWeapon({ x: found.x, y: found.y, weaponId });
  room.objects.push(drop);
  return drop;
}

function findFreeSpotNear(room, x, y, minDist) {
  const margin = 24;
  const clamp = (px, py) => ({
    x: Math.max(margin, Math.min(room.w - margin, px)),
    y: Math.max(margin, Math.min(room.h - margin, py)),
  });
  const occupied = (px, py) => {
    for (const o of room.objects) {
      if (!(o instanceof DroppedWeapon)) continue;
      const dx = o.cx - px, dy = o.cy - py;
      if (dx * dx + dy * dy < minDist * minDist) return true;
    }
    return false;
  };
  let p = clamp(x, y);
  if (!occupied(p.x, p.y)) return p;

  for (let r = minDist; r <= 280; r += 14) {
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const candidate = clamp(x + Math.cos(a) * r, y + Math.sin(a) * r);
      if (!occupied(candidate.x, candidate.y)) return candidate;
    }
  }
  return p;
}
