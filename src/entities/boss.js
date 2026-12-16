import { Enemy, EnemyType, MeleeEnemy, summonSpot, minionContactDamage } from "./enemy.js";
import { ENEMY_DEFS } from "../data/enemies.js";
import { Projectile } from "./projectile.js";
import { GroundSpike } from "./weaponEffects.js";
import { rhythm } from "../core/rhythm.js";
import { emit } from "../core/particles.js";
import { hasSprite, USE_CHARACTER_SPRITES } from "../core/sprite.js";
import * as StageFx from "../core/stageFx.js";
import { POSE_SETS } from "../data/poses.js";
import { t, tOr } from "../core/i18n.js";
import * as Ink from "../core/ink.js";
import { stageHash } from "../core/stageLook.js";

export function css(c) {
  if (typeof c === "string") return c;
  return "#" + [c.r, c.g, c.b].map(v => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, "0")).join("");
}

const _auraPts = [];
const AURA_PAPER = Ink.tint("rgb(220, 30, 30)");

const MAX_MINIONS = 4;

export class Boss extends Enemy {

  constructor(opts = {}) {
    const def = opts.def ?? ENEMY_DEFS[opts.bossId ?? "boss_velgrim"];
    const st = opts.stats;
    const size = USE_CHARACTER_SPRITES ? def.sizePx : 56;
    super({
      ...opts,
      type: EnemyType.Boss,
      opts: {
        w: size, h: size,
        maxHp: st?.maxHp ?? def.maxHp, speed: 0, contactDamage: st?.contactDamage ?? def.contactDamage,
        color: st?.color ?? css(def.color), goldDrop: st?.goldDrop ?? def.goldDrop, expDrop: st?.expDrop ?? def.expDrop,
        ...(opts.opts ?? {}),
      },
    });
    this.def = def;

    this.isBoss = true;

    this.bossId = def.id;
    this.inkSeed = Ink.nextSeed();
    this._name = opts.name ?? def.displayName;
    this._title = opts.title ?? def.title;
    this._lastBeatCounted = undefined;
    this._beatCount = 0;
    this._activeMinions = [];
    this._roomBounds = null;
    this._shownPhase = 1;

    this.held = false;

    this.grounded = true;

    this._randSeed = (Math.round(this.x) * 7919 + Math.round(this.y) * 31 + 0x5b055) | 0;
    this._randBeat = 0;
    this._randN = 0;
    this.rand = () => (stageHash(this._randSeed, this._randBeat, this._randN++) + 1) / 2 * 0.999999;

    const pup = this.puppet;
    pup.drawScale = def.drawScale ?? 1.3;
    pup.shadowAlpha = 0.6;
    pup.shadowOffsetPx = 4;
    pup.shadowRyPx = 6;
    pup.stickMinWidthPx = 8;
    pup.stickWidthDivisor = 16;
    pup.flip.facing = pup.flip.target = 1;
    pup.flip.flipping = false;

    pup.idleSway = true;
    pup.setPoses(POSE_SETS[def.poses] ?? null);
    pup.invalidate();
  }

  get endsStage() { return true; }

  get dropsIn() { return true; }

  get entrance() { return "drop"; }

  get showAura() { return true; }

  get phase() { return this._phase(); }

  get barHp() { return this.hp; }
  get barMaxHp() { return this.maxHp; }

  get name() { return tOr(`boss.${this.bossId}.name`, this._name); }
  get title() { return tOr(`boss.${this.bossId}.title`, this._title); }

  update(dt, ctx) {
    super.update(dt, ctx);

    const f = this.puppet.flip;
    if (f.target !== 1 || f.facing !== 1) { f.facing = f.target = 1; f.flipping = false; }
  }

  onFrozen() {
    this._lastBeatCounted = undefined;
  }

  _phase() {
    const ratio = this.hp / this.maxHp;
    if (ratio < 0.5) return 3;
    if (ratio < 0.75) return 2;
    return 1;
  }

  _behavior(dt, ctx) {

    this._roomBounds = ctx.roomBounds ?? this._roomBounds;

    const phase = this._phase();
    if (phase !== this._shownPhase) {
      this._shownPhase = phase;
      StageFx.bossPhase(this.cx, this.cy);
    }

    if (this.puppet.entering || this.held) {
      if (rhythm.running) this._lastBeatCounted = rhythm.getCurrentBeat();
      return;
    }
    this._stepBeats(ctx);
    this._act(dt, ctx);
  }

  _act(_dt, ctx) {
    this._contactAttack(ctx.player);
  }

  _contactAttack(target) {
    if (target && this.attackCooldown === 0) {
      const dx = target.cx - this.cx, dy = target.cy - this.cy;
      if (this.touches(target, 0)) {
        this.puppet.triggerAttack();
        target.takeDamage(this.contactDamage, this);
        this.attackCooldown = 0.6;
      }
    }
  }

  _stepBeats(ctx) {
    if (!rhythm.running) return;
    const cur = rhythm.getCurrentBeat();
    if (this._lastBeatCounted === undefined) this._lastBeatCounted = cur;
    while (this._lastBeatCounted < cur) {
      this._lastBeatCounted++;
      this._beatCount = this._lastBeatCounted;
      this._randBeat = this._beatCount;
      this._randN = 0;
      this._onBeat(this._beatCount, ctx);
    }
  }

  _onBeat(_beat, ctx) {
    const phase = this._phase();

    if (this._beatCount % 2 === 0) this._fireCannon(ctx);

    if (phase >= 2 && this._beatCount % 6 === 0) this._summonMinions(ctx);

    if (phase >= 3 && this._beatCount % 2 === 0) this._summonSpikes(ctx);
  }

  _fireCannon(ctx) {
    const target = ctx.player;
    if (!target) return;
    const dx = target.cx - this.cx, dy = target.cy - this.cy;
    const d = Math.max(1, Math.hypot(dx, dy));
    const b = this.def, speed = b.cannonSpeed, color = css(b.cannonColor);
    ctx.projectiles?.push(new Projectile({
      x: this.cx, y: this.cy,
      vx: (dx / d) * speed, vy: (dy / d) * speed,
      damage: b.cannonDamage,
      range: b.cannonRange,
      color,
      radius: b.cannonRadius,
      ownerId: "enemy",
    }));
    emit({ x: this.cx, y: this.cy, count: 8, color, speed: 100, life: 0.3 });
    StageFx.bossCannon();
    this.puppet.triggerAttack(0.35);
  }

  _summonMinions(ctx) {

    this._activeMinions = this._activeMinions.filter(m => !m.removed);
    const max = this.def.maxMinions ?? MAX_MINIONS;
    if (this._activeMinions.length >= max) return;
    const slots = Math.max(1, max - this._activeMinions.length);
    const want = 1 + Math.floor(this.rand() * 2);
    const count = Math.min(want, slots);
    const size = USE_CHARACTER_SPRITES ? 80 : 26;
    const room = this._roomBounds;
    for (let i = 0; i < count; i++) {
      const a = this.rand() * Math.PI * 2;
      const r = this.w * 0.9 + 6;

      const at = summonSpot(
        this.cx + Math.cos(a) * r, this.cy + Math.sin(a) * r + size / 2,
        size, ctx.player, room,
      );
      const m = new MeleeEnemy({
        x: at.x,
        y: at.y,
        opts: {

          maxHp: 8, speed: 110,
          contactDamage: minionContactDamage(ENEMY_DEFS.boss_minion.contactDamage, this.def.minionDamageMul ?? 1),
          color: "#cc6644", goldDrop: 0, expDrop: 4,

          spriteKey: "enemy_melee",
          poses: null,
        },
      });

      m._isBossMinion = true;
      m.defId = "boss_minion";
      m.puppet.dropIn(i * 0.06, 200, 0.3);
      this._activeMinions.push(m);
      ctx.enemies?.push(m);
      emit({ x: m.cx, y: m.cy, count: 8, color: "#cc6644", speed: 110, life: 0.35 });
    }
  }

  _summonSpikes(ctx) {
    const bounds = this._roomBounds;
    if (!bounds) return;
    const count = 1 + Math.floor(this.rand() * 3);
    const margin = 40;
    for (let i = 0; i < count; i++) {
      let x, y, ok = false;
      for (let attempt = 0; attempt < 12; attempt++) {
        x = bounds.x + margin + this.rand() * (bounds.w - margin * 2);
        y = bounds.y + margin + this.rand() * (bounds.h - margin * 2);

        const dx = x - this.cx, dy = y - this.cy;
        if (dx * dx + dy * dy >= (this.w * 1.4) ** 2) { ok = true; break; }
      }
      if (!ok) continue;
      ctx.effects?.push(new GroundSpike({
        x, y,
        telegraphTime: rhythm.beatDuration * 0.95,
        strikeRadius: this.def.spikeRadius,
        damage: this.def.spikeDamage,
      }));
    }
  }

  render(ctx) {
    const cy = this.cy + this.bobOffset;

    const phase = rhythm.running ? rhythm.getBeatProgress() : 0;
    const pulse = 1 - phase;
    if (pulse > 0.05 && !this.puppet.entering && this.showAura) {
      Ink.circle(_auraPts, this.cx, cy, this.w * (1 + (1 - pulse) * 0.5), 30, 0.03, this.inkSeed, Ink.inkNow());
      Ink.strip(ctx, _auraPts, 1 + 4 * pulse, AURA_PAPER, true, Math.min(1, pulse * 1.6));
    }

    const bp = this._phase();
    const pup = this.puppet, d = this.def;
    const art = (bp === 3 ? d.spritePhase3 : bp === 2 ? d.spritePhase2 : d.sprite) ?? d.sprite;
    pup.spriteKey = !USE_CHARACTER_SPRITES ? null
      : hasSprite(art) ? art : hasSprite(d.sprite) ? d.sprite : null;
    const set = bp === 3 ? POSE_SETS[d.posesPhase3] : bp === 2 ? POSE_SETS[d.posesPhase2] : null;
    pup.setPoses(set ?? POSE_SETS[d.poses] ?? null);
    this._seenThroughMadness();
    pup.horrorPhase = bp;
    pup.flashing = false;
    pup.stickVisible = USE_CHARACTER_SPRITES && this.grounded;
    pup.shadowVisible = this.grounded;
    pup.render(ctx, this.cx, this.y + this.h, drawBossFallback.bind(this));

  }

  renderUI(ctx) {
    if (this.removed) return;
    const bp = Math.max(1, Math.min(3, this.phase));
    const ratio = Math.max(0, Math.min(1, this.barHp / this.barMaxHp));

    const barW = 600, barH = 18;
    const bx = (960 - barW) / 2;
    const by = 490;

    ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
    ctx.fillRect(bx - 14, by - 26, barW + 28, barH + 38);

    ctx.fillStyle = "#fff";
    ctx.font = "bold 13px 'COR Marker', monospace";
    ctx.textAlign = "left";
    ctx.fillText(`${this.name} — ${this.title}`, bx, by - 10);
    const phaseColor = bp === 1 ? "#aa6666" : bp === 2 ? "#dc8844" : "#ff3344";
    ctx.textAlign = "right";
    ctx.fillStyle = phaseColor;
    ctx.fillText(t("boss.phase", { n: bp }), bx + barW, by - 10);

    ctx.fillStyle = "#1a0808";
    ctx.fillRect(bx, by, barW, barH);
    ctx.strokeStyle = "#000";
    ctx.lineWidth = 2;
    ctx.strokeRect(bx, by, barW, barH);

    const fillW = barW * ratio;
    const grad = ctx.createLinearGradient(bx, 0, bx + barW, 0);
    grad.addColorStop(0, "#ff3344");
    grad.addColorStop(1, bp === 1 ? "#7a1010" : bp === 2 ? "#a51616" : "#dc1c1c");
    ctx.fillStyle = grad;
    ctx.fillRect(bx, by, fillW, barH);

    ctx.fillStyle = "#ffd166";
    ctx.fillRect(bx + barW * 0.75 - 1, by - 3, 2, barH + 6);
    ctx.fillRect(bx + barW * 0.50 - 1, by - 3, 2, barH + 6);

    ctx.fillStyle = "#fff";
    ctx.font = "bold 12px 'COR Marker', monospace";
    ctx.textAlign = "center";
    ctx.fillText(`${Math.max(0, Math.ceil(this.barHp))} / ${Math.round(this.barMaxHp)}`, bx + barW / 2, by + barH - 4);
  }
}

function drawBossFallback(ctx, w, h) {
  const bp = this._phase();
  ctx.fillStyle = bp === 1 ? "#7a1010" : bp === 2 ? "#a51616" : "#dc1c1c";
  ctx.fillRect(-w / 2, -h / 2, w, h);
  ctx.fillStyle = "#3a0606";
  ctx.fillRect(-w / 2 + 4, -h / 2 + 4, w - 8, h - 8);
  ctx.strokeStyle = "#000";
  ctx.lineWidth = 2;
  ctx.strokeRect(-w / 2, -h / 2, w, h);
  ctx.fillStyle = "#ffd166";
  const eyes = bp === 1 ? [[-10, -6], [10, -6]]
              : bp === 2 ? [[-10, -6], [10, -6], [-4, 6], [4, 6]]
              : [[-12, -8], [-2, -10], [12, -8], [-8, 4], [4, 6], [12, 4]];
  for (const [dx, dy] of eyes) {
    ctx.beginPath();
    ctx.arc(dx, dy, 3, 0, Math.PI * 2);
    ctx.fill();
  }
}
