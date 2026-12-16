import { rhythm } from "../core/rhythm.js";
import { renderProjectiles } from "../entities/projectile.js";
import { setStepOverride, stepAt, stepsPerBeat } from "../core/stageLook.js";
import { now as audioNow } from "../core/audio.js";
import { STAGE_LOOK } from "../data/stageLook.js";
import { tickWeapon, createWeapon, renderHeldWeapon } from "../weapons/weapon.js";
import { runPassiveOnBeat } from "../systems/passives.js";
import { createInitialState, recomputeDerived } from "../core/gameState.js";
import { t } from "../core/i18n.js";
import { drawSprite, hasSprite } from "../core/sprite.js";
import { EchoBolt } from "../entities/weaponEffects.js";

const FIRE_WINDOW_HALF = 0.18;

const MODE_DURATION_BEATS = 4;

export class MuseumDemo {

  constructor({ weaponId = "shotgun", passiveIds = [], area }) {
    this.area = area;

    this.gameState = createInitialState();
    recomputeDerived(this.gameState);
    this.gameState.weapon = createWeapon(weaponId);
    for (const id of passiveIds) {
      this.gameState.items.push({ id, name: id, quantity: 1, type: "passive" });
    }

    this.player = {
      cx: area.x + 60,
      cy: area.y + area.h / 2,
      w: 24, h: 24,
      aimAngle: 0,
      radius: 12,

      get rect() { return { x: this.cx - this.w / 2, y: this.cy - this.h / 2, w: this.w, h: this.h }; },
      setSolids() {},
      takeDamage() {},
      _isDemo: true,
    };

    const r = area;
    this.dummies = [
      makeDummy(r.x + r.w - 65, r.y + r.h * 0.5),
    ];

    this.projectiles = [];
    this.effects = [];
    this._lastBeatCount = rhythm.running ? rhythm.getCurrentBeat() : -1;
    this._beatTick = false;

    this.firingMode = this._modeForBeat(this._lastBeatCount);
    this._inFireWindow = false;
  }

  _modeForBeat(beat) {
    return Math.floor(Math.max(0, beat) / MODE_DURATION_BEATS) % 2 === 0 ? "off" : "on";
  }

  update(dt) {
    this._inkClock = (this._inkClock ?? 0) + dt;
    const beat = rhythm.running ? rhythm.getCurrentBeat() : 0;
    const phase = rhythm.running ? rhythm.getBeatProgress() : 0;

    if (beat > this._lastBeatCount) {
      this._lastBeatCount = beat;
      this._beatTick = true;
      runPassiveOnBeat(
        this.gameState,
        { player: this.player, room: { enemies: this.dummies } },
        { index: beat },
      );

      this.firingMode = this._modeForBeat(beat);
    }

    const target = this.dummies.find(d => !d.removed) ?? this.dummies[0];
    this.player.aimAngle = Math.atan2(target.cy - this.player.cy, target.cx - this.player.cx);

    let inFireWindow;
    if (this.firingMode === "on") {
      inFireWindow = phase < FIRE_WINDOW_HALF || phase > 1 - FIRE_WINDOW_HALF;
    } else {
      inFireWindow = Math.abs(phase - 0.5) < FIRE_WINDOW_HALF;
    }
    const enteredWindow = inFireWindow && !this._inFireWindow;
    this._inFireWindow = inFireWindow;

    this.gameState.sanity = this.gameState.maxSanity;

    if (this.gameState.weapon) {
      tickWeapon(this.gameState.weapon, dt, {
        player: this.player,
        mouseWorld: { x: target.cx, y: target.cy },
        mouseDown: inFireWindow,
        mousePressed: enteredWindow,
        projectiles: this.projectiles,
        effects: this.effects,
        enemies: this.dummies,
        gameState: this.gameState,
        beatJustHappened: this._beatTick,
      });
    }

    for (const p of this.projectiles) {
      p.update(dt);
      for (const e of this.dummies) {
        if (e.removed) continue;
        if (!p.canHit(e)) continue;
        e.takeDamage(p.damage);
        p.onHit(e);
        if (p.removed) break;
      }
    }
    this.projectiles = this.projectiles.filter(p => !p.removed && !this._outOfBounds(p));

    const fxCtx = {
      player: this.player,
      enemies: this.dummies,
      effects: this.effects,
      beatJustHappened: this._beatTick,

      echoCount: this.effects.filter(fx => fx instanceof EchoBolt && !fx.removed).length,
    };
    for (const fx of this.effects) fx.update(dt, fxCtx);
    this.effects = this.effects.filter(fx => !fx.removed);

    for (const d of this.dummies) d.update(dt);

    this._beatTick = false;
  }

  _outOfBounds(p) {
    return p.x < this.area.x - 40 || p.x > this.area.x + this.area.w + 40 ||
           p.y < this.area.y - 40 || p.y > this.area.y + this.area.h + 40;
  }

  render(ctx) {

    const bd = rhythm.running ? rhythm.beatDuration : 0;
    setStepOverride(bd > 0
      ? stepAt((audioNow() - rhythm.startTime) / bd, stepsPerBeat(bd, STAGE_LOOK.stepHz))
      : Math.trunc((this._inkClock ?? 0) * STAGE_LOOK.stepHz));
    try { this._render(ctx); } finally { setStepOverride(null); }
  }

  _render(ctx) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(this.area.x, this.area.y, this.area.w, this.area.h);
    ctx.clip();

    ctx.fillStyle = "#0e0a16";
    ctx.fillRect(this.area.x, this.area.y, this.area.w, this.area.h);
    ctx.strokeStyle = "rgba(255,255,255,0.04)";
    ctx.lineWidth = 1;
    for (let x = this.area.x + 16; x < this.area.x + this.area.w; x += 28) {
      ctx.beginPath();
      ctx.moveTo(x, this.area.y);
      ctx.lineTo(x, this.area.y + this.area.h);
      ctx.stroke();
    }
    for (let y = this.area.y + 16; y < this.area.y + this.area.h; y += 28) {
      ctx.beginPath();
      ctx.moveTo(this.area.x, y);
      ctx.lineTo(this.area.x + this.area.w, y);
      ctx.stroke();
    }

    if (rhythm.running) {
      const phase = rhythm.getBeatProgress();
      const pulse = 1 - phase;
      ctx.fillStyle = pulse > 0.5 ? "#ffd166" : "rgba(255,209,102,0.4)";
      ctx.beginPath();
      ctx.arc(this.area.x + this.area.w - 12, this.area.y + 12, 4 + pulse * 3, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const d of this.dummies) d.render(ctx);

    drawDemoPlayer(ctx, this.player);
    if (this.gameState.weapon) {
      renderHeldWeapon(ctx, this.gameState.weapon, this.player);
    }

    for (const fx of this.effects) fx.render(ctx);

    renderProjectiles(ctx, this.projectiles);

    ctx.restore();

    ctx.strokeStyle = "#444";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(this.area.x, this.area.y, this.area.w, this.area.h);

    const onBeat = this.firingMode === "on";
    const bannerH = 22;
    ctx.fillStyle = onBeat ? "rgba(122, 240, 122, 0.85)" : "rgba(255, 136, 102, 0.85)";
    ctx.fillRect(this.area.x, this.area.y, this.area.w, bannerH);
    ctx.fillStyle = "#000";
    ctx.font = "bold 12px 'COR Marker', monospace";
    ctx.textAlign = "center";
    ctx.fillText(
      onBeat ? t("museum.demo.onBeat") : t("museum.demo.offBeat"),
      this.area.x + this.area.w / 2,
      this.area.y + 15,
    );

    const phase = rhythm.running ? rhythm.getBeatProgress() : 0;
    const lineY = this.area.y + bannerH + 1;
    ctx.fillStyle = "rgba(0,0,0,0.4)";
    ctx.fillRect(this.area.x, lineY, this.area.w, 3);

    const winX1 = onBeat ? this.area.x : this.area.x + (0.5 - FIRE_WINDOW_HALF) * this.area.w;
    const winX2 = onBeat ? this.area.x + FIRE_WINDOW_HALF * this.area.w : this.area.x + (0.5 + FIRE_WINDOW_HALF) * this.area.w;
    ctx.fillStyle = onBeat ? "#7af07a" : "#ff8866";
    ctx.fillRect(winX1, lineY, winX2 - winX1, 3);
    if (onBeat) {

      const wrapX1 = this.area.x + (1 - FIRE_WINDOW_HALF) * this.area.w;
      ctx.fillRect(wrapX1, lineY, this.area.x + this.area.w - wrapX1, 3);
    }

    ctx.fillStyle = "#fff";
    const cursorX = this.area.x + phase * this.area.w;
    ctx.fillRect(cursorX - 1, lineY - 1, 2, 5);
  }
}

function makeDummy(x, y) {
  return {
    _x: x - 14, _y: y - 14,
    w: 28, h: 28,
    get x() { return this._x; },
    get y() { return this._y; },
    get cx() { return this._x + this.w / 2; },
    get cy() { return this._y + this.h / 2; },
    get rect() { return { x: this._x, y: this._y, w: this.w, h: this.h }; },
    get radius() { return this.w / 2; },
    hp: 60, maxHp: 60,
    flashTime: 0,
    removed: false,
    reviveTimer: 0,
    takeDamage(amount) {
      this.hp -= amount;
      this.flashTime = 0.12;
      if (this.hp <= 0) { this.removed = true; this.reviveTimer = 0.55; }
    },
    detonateIfPending() {},
    update(dt) {
      if (this.flashTime > 0) this.flashTime = Math.max(0, this.flashTime - dt);
      if (this.removed) {
        this.reviveTimer -= dt;
        if (this.reviveTimer <= 0) {
          this.removed = false;
          this.hp = this.maxHp;
        }
      }
    },
    render(ctx) {
      if (this.removed) return;

      ctx.fillStyle = "rgba(0,0,0,0.4)";
      ctx.beginPath();
      ctx.ellipse(this.cx, this._y + this.h + 2, this.w / 2, 3, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = this.flashTime > 0 ? "#ffffff" : "#5a3a3a";
      ctx.fillRect(this._x, this._y, this.w, this.h);
      ctx.strokeStyle = "#000";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(this._x, this._y, this.w, this.h);

      ctx.fillStyle = "#ffd166";
      ctx.beginPath();
      ctx.arc(this.cx, this.cy, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#000";
      ctx.beginPath();
      ctx.arc(this.cx, this.cy, 1.6, 0, Math.PI * 2);
      ctx.fill();

      const bw = this.w;
      const bh = 2;
      const bx = this.cx - bw / 2;
      const by = this._y - 6;
      ctx.fillStyle = "#222";
      ctx.fillRect(bx, by, bw, bh);
      ctx.fillStyle = "#ff6644";
      const ratio = Math.max(0, this.hp / this.maxHp);
      ctx.fillRect(bx, by, bw * ratio, bh);
    },
  };
}

function drawDemoPlayer(ctx, player) {
  const cx = player.cx, cy = player.cy;

  ctx.fillStyle = "rgba(0,0,0,0.5)";
  ctx.beginPath();
  ctx.ellipse(cx, cy + player.h / 2 + 2, player.w / 2, 3, 0, 0, Math.PI * 2);
  ctx.fill();

  if (hasSprite("player")) {
    const flipX = Math.cos(player.aimAngle) < 0;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(flipX ? -1 : 1, 1);
    drawSprite(ctx, "player", 0, 0, player.w * 1.1);
    ctx.restore();
  } else {
    ctx.fillStyle = "#7ad7ff";
    ctx.fillRect(cx - player.w / 2, cy - player.h / 2, player.w, player.h);
    ctx.strokeStyle = "#000";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(cx - player.w / 2, cy - player.h / 2, player.w, player.h);
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(cx + Math.cos(player.aimAngle) * 4, cy + Math.sin(player.aimAngle) * 4, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
}

export const PASSIVES_WITH_DEMO = new Set([
  "cthonic_bell",
]);
