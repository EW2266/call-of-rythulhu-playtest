import { distance } from "../core/collision.js";
import { rhythm } from "../core/rhythm.js";
import { emit } from "../core/particles.js";
import { rollIntCheck } from "../ui/diceRollUI.js";
import { runChestMinigame } from "../ui/chestMinigameUI.js";
import { ui } from "../ui/uiManager.js";
import { showMessage } from "../ui/messageDialog.js";
import { chestIntThresholdReduction } from "../systems/passives.js";
import { drawSprite, drawCastShadow, hasSprite, fitSize } from "../core/sprite.js";
import { danceNow, danceLift } from "../core/beatDance.js";
import { STAGE_LOOK } from "../data/stageLook.js";
import * as Ink from "../core/ink.js";
import { starCorners } from "../core/comicBursts.js";
import { t } from "../core/i18n.js";
import { itemName } from "../core/names.js";
import { inventoryEntry } from "../data/items.js";

const _fit = { w: 0, h: 0 };
const _rays = new Float64Array(48);
const _rayPts = [];
const RAY_PAPER = Ink.tint("rgb(255, 215, 100)");

export class Chest {

  get promptText() { return t("prompt.chest"); }

  constructor({ x, y, gold = 10, item = null, intThreshold = 13 } = {}) {
    this.x = x; this.y = y;
    this.w = 40; this.h = 28;
    this.solid = true;
    this.removed = false;
    this.opened = false;
    this.interactionKey = "e";
    this.interactionRange = 80;
    this.gold = gold;
    this.item = item;
    this.intThreshold = intThreshold;
    this._minigameDifficulty = null;

    this.beatPulse = 0;
  }

  get cx() { return this.x + this.w / 2; }
  get cy() { return this.y + this.h / 2; }
  get rect() { return { x: this.x, y: this.y, w: this.w, h: this.h }; }

  get solidRect() {
    const h = this.h * 0.5;
    return { x: this.x, y: this.y + this.h - h, w: this.w, h };
  }
  get radius() { return Math.max(this.w, this.h) / 2; }

  isAvailable() { return !this.opened; }
  inRangeOf(player) {
    return distance({ x: player.cx, y: player.cy }, { x: this.cx, y: this.cy }) <= this.interactionRange;
  }

  async interact(player, gameState) {
    if (this.opened) return { ok: false };

    if (this._minigameDifficulty === null) {
      const effectiveDc = Math.max(1, this.intThreshold - chestIntThresholdReduction(gameState));
      const result = await rollIntCheck({
        gameState,
        threshold: effectiveDc,
        label: t("chest.lock", { dc: effectiveDc }),
      });
      this._minigameDifficulty = result.success ? "easy" : "hard";
    }

    const mg = await runChestMinigame({ difficulty: this._minigameDifficulty });
    if (!mg.success) {
      await showMessage({
        title: t("lock.holds.title"),
        body: t("lock.holds.body", { hits: mg.hits, total: mg.total }),
      });
      return { ok: false, minigameFailed: true };
    }

    this.opened = true;
    if (this.gold > 0) gameState.gold += this.gold;
    if (this.item) {
      const inv = gameState.items.find(i => i.id === this.item.id);
      if (inv) inv.quantity += this.item.quantity ?? 1;
      else gameState.items.push({ ...this.item, quantity: this.item.quantity ?? 1 });
    }
    emit({ x: this.cx, y: this.cy, count: 22, color: "#ffd166", speed: 130, life: 0.65 });
    await showMessage({
      title: t("chest.opened.title"),
      body: t("chest.opened.body", { hits: mg.hits, total: mg.total, gold: this.gold })
        + (this.item ? `\n+${this.item.quantity ?? 1} ${itemName(this.item)}` : ""),
    });
    return { ok: true };
  }

  update(dt) {
    const phase = rhythm.getBeatProgress();
    this.beatPulse = 1 - phase;
  }

  get pulseAmount() { return 0.04; }

  _dance(key, size, fallbackH) {
    const d = STAGE_LOOK;
    const pose = danceNow(d.danceProps * this.pulseAmount / 0.04);
    const h = hasSprite(key) ? fitSize(key, size, _fit).h : fallbackH;
    return { pose, lift: danceLift(pose, h, d.danceHopPx) };
  }

  render(ctx) {
    const size = Math.max(this.w, this.h) * 1.4;
    const { pose, lift } = this._dance("prop_chest", size, this.h);
    const by = this.cy - lift;
    const sq = { sx: pose.sx, sy: pose.sy };

    if (hasSprite("prop_chest")) {
      drawCastShadow(ctx, "prop_chest", this.cx, by, size, 0,
        { alpha: this.opened ? 0.55 : 1, ...sq });
    }
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.beginPath();
    ctx.ellipse(this.cx, this.cy + this.h / 2 + 2, this.w / 2, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    const w = this.w * pose.sx, h = this.h * pose.sy;
    const x = this.cx - w / 2, y = by - h / 2;

    if (hasSprite("prop_chest")) {
      ctx.save();
      if (this.opened) ctx.globalAlpha *= 0.55;
      drawSprite(ctx, "prop_chest", this.cx, by, size, 0, sq);
      ctx.restore();
      return;
    }
    ctx.fillStyle = "#5a3a1a";
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = "#3a2410";
    ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
    ctx.strokeStyle = "#000";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x, y, w, h);
    if (this.opened) {
      ctx.strokeStyle = "#000";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + w * 0.3, y - 8);
      ctx.lineTo(x + w * 0.7, y - 8);
      ctx.lineTo(x + w, y);
      ctx.stroke();
    } else {
      ctx.strokeStyle = "#000";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y + h * 0.4);
      ctx.lineTo(x + w, y + h * 0.4);
      ctx.stroke();
      ctx.fillStyle = "#dac24a";
      ctx.fillRect(this.cx - 3, y + h * 0.4 - 3, 6, 6);
    }
  }

  renderPrompt(ctx) {
    if (this.opened) return;
    const text = t("prompt.open");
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

export class BossChest extends Chest {
  get promptText() { return t(this.final ? "prompt.bossChest" : "prompt.stageChest"); }

  constructor({ x, y, gold = 250, items = null, onClaim = null, final = true } = {}) {
    super({ x, y, gold, item: null, intThreshold: 0 });
    this.w = 56; this.h = 40;
    this.final = final;

    this.spriteKey = final ? "prop_chest_boss" : "prop_chest";
    this.name = final ? "Hoard of the Hollow King" : "Spoils";
    this._defaultItems = !items;
    this.items = items ?? (!final ? [
      { ...inventoryEntry("blood_vial", 2) },
      { ...inventoryEntry("eyeball", 1) },
    ] : [
      { id: "blood_vial",  name: "Blood Vial",  quantity: 4, type: "consumable", description: "Heals 15 HP." },
      { id: "eyeball",     name: "Eyeball",     quantity: 4, type: "consumable", description: "Heals 15 SAN." },
      { id: "rotten_meat", name: "Rotten Meat", quantity: 1, type: "stat",       description: "Permanent +1 STR." },
      { id: "heart",       name: "Heart",       quantity: 1, type: "stat",       description: "Permanent +1 Courage." },
      { id: "toes",        name: "Toes",        quantity: 1, type: "stat",       description: "Permanent +1 DEX." },
    ]);
    this.onClaim = onClaim;
    this._sparklePhase = 0;
  }

  async interact(player, gameState) {
    if (this.opened) return { ok: false };
    this.opened = true;

    if (this.gold > 0) gameState.gold += this.gold;

    for (const it of this.items) {
      if (it.type === "stat") {
        const map = { rotten_meat: "STR", brain: "INT", heart: "COR", toes: "DEX" };
        const a = map[it.id];
        if (a) gameState.attributes[a] = (gameState.attributes[a] ?? 0) + (it.quantity ?? 1);
      } else {
        const inv = gameState.items.find(i => i.id === it.id);
        if (inv) inv.quantity += it.quantity ?? 1;
        else gameState.items.push({ ...it });
      }
    }

    if (!this.final) {
      emit({ x: this.cx, y: this.cy, count: 40, color: "#ffd166", speed: 180, life: 0.8 });
      await showMessage({ title: t("stageReward.title"), body: t("stageReward.body", { gold: this.gold }) });
      return { ok: true };
    }

    emit({ x: this.cx, y: this.cy, count: 60, color: "#ffd166", speed: 220, life: 0.9 });
    emit({ x: this.cx, y: this.cy, count: 30, color: "#ffffff", speed: 140, life: 0.7 });

    const lines = [`+${this.gold} gold`];
    for (const it of this.items) {
      if (it.type === "stat") {
        const map = { rotten_meat: "STR", brain: "INT", heart: "COR", toes: "DEX" };
        const a = map[it.id] ?? "?";
        lines.push(`+${it.quantity ?? 1} ${a}`);
      } else {
        lines.push(`+${it.quantity ?? 1} ${it.name}`);
      }
    }
    await showMessage({
      title: t("hoard.title"),

      body: this._defaultItems ? t("hoard.body", { gold: this.gold }) : `Velgrim's spoils:\n\n${lines.join("\n")}`,
    });

    if (this.onClaim) this.onClaim();
    return { ok: true, claimed: true };
  }

  update(dt) {
    super.update(dt);
    this._sparklePhase += dt;

    if (!this.opened && Math.random() < 0.35) {
      const a = Math.random() * Math.PI * 2;
      const r = this.w * 0.7 * (0.6 + Math.random() * 0.4);
      emit({
        x: this.cx + Math.cos(a) * r,
        y: this.cy + Math.sin(a) * r * 0.5,
        count: 1, color: "#ffd166", speed: 30, life: 0.6,
      });
    }
  }

  get pulseAmount() { return 0.05; }

  render(ctx) {

    const step = Ink.inkNow();
    const r = this.w * 0.85 * (1 + this.beatPulse * 0.12);
    const bake = this._raysBake ?? (this._raysBake = new Ink.InkBake());
    bake.draw(ctx, this.cx, this.cy + 6, step, r * 1.2 + 4, (g) => {
      const n = starCorners(_rays, r, 12, 4242, step);
      _rayPts.length = n * 2;
      for (let k = 0; k < n; k++) { _rayPts[k * 2] = _rays[k * 2]; _rayPts[k * 2 + 1] = -_rays[k * 2 + 1] * 0.45; }
      Ink.cutout(g, _rayPts, RAY_PAPER, { shadow: false });
    });

    const size = Math.max(this.w, this.h) * 1.4;
    const { pose, lift } = this._dance(this.spriteKey, size, this.h);
    const by = this.cy - lift;
    const sq = { sx: pose.sx, sy: pose.sy };

    if (hasSprite(this.spriteKey)) {
      drawCastShadow(ctx, this.spriteKey, this.cx, by, size, 0,
        { alpha: this.opened ? 0.55 : 1, ...sq });
    }

    ctx.fillStyle = "rgba(0,0,0,0.5)";
    ctx.beginPath();
    ctx.ellipse(this.cx, this.cy + this.h / 2 + 4, this.w / 2, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    const w = this.w * pose.sx, h = this.h * pose.sy;
    const x = this.cx - w / 2, y = by - h / 2;

    if (hasSprite(this.spriteKey)) {
      ctx.save();
      if (this.opened) ctx.globalAlpha *= 0.55;
      drawSprite(ctx, this.spriteKey, this.cx, by, size, 0, sq);
      ctx.restore();
      return;
    }

    ctx.fillStyle = "#3a1a08";
    ctx.fillRect(x, y, w, h);

    ctx.strokeStyle = "#dac24a";
    ctx.lineWidth = 3;
    ctx.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);

    ctx.strokeStyle = "#000";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x, y, w, h);

    if (this.opened) {

      ctx.fillStyle = "#daa84a";
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + w * 0.18, y - 14);
      ctx.lineTo(x + w * 0.82, y - 14);
      ctx.lineTo(x + w, y);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#000";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = "rgba(255, 230, 140, 0.9)";
      ctx.fillRect(x + 4, y - 2, w - 8, 6);
    } else {

      ctx.strokeStyle = "#000";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y + h * 0.45);
      ctx.lineTo(x + w, y + h * 0.45);
      ctx.stroke();

      ctx.fillStyle = "#dac24a";
      ctx.fillRect(this.cx - 5, y + h * 0.45 - 5, 10, 10);
      ctx.fillStyle = "#000";
      ctx.font = "bold 11px 'COR Marker', monospace";
      ctx.textAlign = "center";
      ctx.fillText("✶", this.cx, y + h * 0.45 + 4);

      ctx.fillStyle = `rgba(255, 230, 140, ${0.6 + this.beatPulse * 0.4})`;
      ctx.beginPath();
      ctx.arc(this.cx, y + h * 0.22, 4 + this.beatPulse * 1.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#000";
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  renderPrompt(ctx) {
    if (this.opened) return;
    const text = t("prompt.open");
    const y = this.y - 14;
    ctx.font = "bold 13px 'COR Marker', monospace";
    ctx.textAlign = "center";
    const w = ctx.measureText(text).width + 14;
    ctx.fillStyle = "rgba(0,0,0,0.75)";
    ctx.fillRect(this.cx - w / 2, y - 16, w, 20);
    ctx.fillStyle = "#ffd166";
    ctx.fillText(text, this.cx, y);
  }
}
