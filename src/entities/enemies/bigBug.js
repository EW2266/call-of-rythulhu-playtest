import { MeleeEnemy, summonSpot, minionContactDamage, defOpts, beatPos, insideRoom } from "../enemy.js";
import { Boss, css } from "../boss.js";
import { Projectile } from "../projectile.js";
import { DiveMarker } from "../diveMarker.js";
import { emit } from "../../core/particles.js";
import * as StageFx from "../../core/stageFx.js";
import { ENEMY_DEFS } from "../../data/enemies.js";
import { baseStats } from "../../rooms/runStages.js";

export const DiveState = Object.freeze({
  None: "None", Rising: "Rising", Tracking: "Tracking", Locked: "Locked", Falling: "Falling", Dazed: "Dazed",
});

const SKY_PX = 720;

export function bigBugBeat(beat, phase, d, lastDiveBeat = -Infinity, diveNext = false) {
  const every = phase >= 3 ? d.diveEveryBeatsPhase3 : d.diveEveryBeats;
  if (diveNext || (beat > 0 && beat % every === 0 && beat !== lastDiveBeat)) return "dive";
  return { spit: beat % d.spitEveryBeats === 0, brood: phase >= 2 && beat % d.broodEveryBeats === 0 };
}

export function diveTimes(beat, d) {
  const trackEnd = beat + d.riseBeats + d.trackBeats;
  return { riseStart: beat, trackEnd, landBeat: Math.ceil((trackEnd + 1) / 4) * 4 };
}

export function spitAngles(a0, phase, d) {
  const shots = phase >= 2 ? d.fanLater : d.fanPhase1;
  const out = [];
  for (let i = 0; i < shots; i++) out.push(a0 + (shots === 1 ? 0 : (i / (shots - 1) - 0.5) * d.fanSpread * 2));
  return out;
}

export class BigBug extends Boss {
  constructor({ x = 0, y = 0, def = ENEMY_DEFS.boss_bigbug, stats = null } = {}) {
    super({ x, y, def, stats: stats ?? baseStats(def) });
    this.dive = DiveState.None;
    this.landBeat = NaN;
    this._marker = null;
    this._riseStart = 0; this._trackEnd = 0; this._stunEnd = 0;
    this._lastDiveBeat = -Infinity;
    this._diveNext = false;
    this._brood = [];
    this.puppet.hoverPx = 0;
  }

  get airborne() {
    const s = this.dive;
    return s === DiveState.Rising || s === DiveState.Tracking || s === DiveState.Locked || s === DiveState.Falling;
  }
  get showAura() { return !this.airborne; }

  get diveTarget() { return this._marker ? { x: this._marker.x, y: this._marker.y } : { x: this.cx, y: this.y + this.h }; }
  get marker() { return this._marker; }
  get broodAlive() { this._brood = this._brood.filter(e => !e.removed); return this._brood.length; }

  takeDamage(amount) {
    if (this.airborne && amount < 9999) return;
    super.takeDamage(amount);
  }

  _die() {
    if (this._marker) this._marker.removed = true;
    this._marker = null;
    super._die();
  }

  diveOnNextBeat() { this._diveNext = true; }

  broodNow(ctx) { this._broodBurst(ctx); }

  _onBeat(beat, ctx) {
    if (this.dive !== DiveState.None) return;
    const phase = this._phase();
    const r = bigBugBeat(beat, phase, this.def, this._lastDiveBeat, this._diveNext);
    if (r === "dive") { this._startDive(beat, ctx); return; }
    if (r.spit) this._spit(ctx, phase);
    if (r.brood) this._broodBurst(ctx);
  }

  _spit(ctx, phase) {
    const target = ctx.player;
    if (!target) return;
    const d = this.def, color = css(d.cannonColor);
    const a0 = Math.atan2(target.cy - this.cy, target.cx - this.cx);
    StageFx.bossCannon();
    this.puppet.triggerAttack(0.35);
    for (const a of spitAngles(a0, phase, d)) {
      ctx.projectiles?.push(new Projectile({
        x: this.cx, y: this.cy,
        vx: Math.cos(a) * d.cannonSpeed, vy: Math.sin(a) * d.cannonSpeed,
        damage: d.cannonDamage, range: d.cannonRange, color, radius: d.cannonRadius, ownerId: "enemy",
      }));
    }
    emit({ x: this.cx, y: this.cy, count: 8, color, speed: 100, life: 0.3 });
  }

  _broodBurst(ctx) {
    const d = this.def, md = ENEMY_DEFS[d.minion];
    if (!md) return;
    const room = d.maxMinions - this.broodAlive;
    if (room <= 0) return;
    const count = Math.min(room, d.broodMin + Math.floor(this.rand() * (d.broodMax - d.broodMin + 1)));
    const ring = this.w * 0.7;
    const st = baseStats(md);
    st.contactDamage = minionContactDamage(st.contactDamage, d.minionDamageMul ?? 1);
    const size = md.sizePx;
    for (let i = 0; i < count; i++) {
      const a = this.rand() * Math.PI * 2;
      const cx = this.cx + Math.cos(a) * ring, cy = this.cy + Math.sin(a) * ring;
      const at = summonSpot(cx, cy + size / 2, size, ctx.player, this._roomBounds);
      const m = new MeleeEnemy({ x: at.x, y: at.y, opts: defOpts(md, st) });
      m._isBossMinion = true;
      m._isBroodling = true;
      m.defId = md.id;
      m.puppet.dropIn(i * 0.06, 70, 0.22);
      this._brood.push(m);
      ctx.enemies?.push(m);
      emit({ x: cx, y: cy, count: 8, color: "#7aa050", speed: 110, life: 0.35 });
    }
  }

  _startDive(beat, ctx) {
    const d = this.def, t = diveTimes(beat, d);
    this._lastDiveBeat = beat;
    this._diveNext = false;
    this.dive = DiveState.Rising;
    this._riseStart = t.riseStart;
    this._trackEnd = t.trackEnd;
    this.landBeat = t.landBeat;
    this.puppet.triggerAttack(0.4);
    const p = ctx.player;
    this._marker = new DiveMarker({ x: p?.feetCx ?? this.cx, y: p?.feetCy ?? this.y + this.h, radiusPx: d.diveRadiusPx });
    ctx.effects?.push(this._marker);
    emit({ x: this.cx, y: this.y + this.h, count: 18, color: "#c9a46a", speed: 160, life: 0.5 });
  }

  _act(dt, ctx) {
    const d = this.def, bp = beatPos(), pup = this.puppet;
    switch (this.dive) {
      case DiveState.None:
        this._contactAttack(ctx.player);
        this.grounded = true;
        break;
      case DiveState.Rising: {
        let k = Math.max(0, Math.min(1, (bp - this._riseStart) / d.riseBeats));
        k = Math.floor(k * 8) / 8;
        pup.hoverPx = SKY_PX * k * k;
        this.grounded = false;
        this._track(ctx);
        if (bp >= this._riseStart + d.riseBeats) this.dive = DiveState.Tracking;
        break;
      }
      case DiveState.Tracking:
        pup.hoverPx = SKY_PX;
        this._track(ctx);
        if (bp >= this._trackEnd) {
          this.dive = DiveState.Locked;
          if (this._marker) this._marker.locked = true;
        }
        break;
      case DiveState.Locked: {
        const fallAt = this.landBeat - d.fallBeats;
        if (this._marker) this._marker.lockProgress = Math.max(0, Math.min(1, (bp - this._trackEnd) / Math.max(0.01, fallAt - this._trackEnd)));
        if (bp >= fallAt) {

          const m = this.diveTarget;
          const f = insideRoom(m.x, m.y + this.h * 0.175, this.w, this._roomBounds);
          this.x = f.x - this.w / 2;
          this.y = f.y - this.h;
          this.dive = DiveState.Falling;
        }
        break;
      }
      case DiveState.Falling: {
        const k = Math.max(0, Math.min(1, (bp - (this.landBeat - d.fallBeats)) / d.fallBeats));
        pup.hoverPx = SKY_PX * (1 - k * k);
        if (bp >= this.landBeat) this._land(ctx);
        break;
      }
      case DiveState.Dazed:
        pup.triggerHurt(0.1);
        this.grounded = true;
        if (bp >= this._stunEnd) this.dive = DiveState.None;
        break;
    }
  }

  _track(ctx) {
    const m = this._marker, p = ctx.player;
    if (!m || !p) return;
    const f = insideRoom(p.feetCx ?? p.cx, p.feetCy ?? p.cy, this.def.diveRadiusPx, this._roomBounds);
    m.x = f.x; m.y = f.y;
  }

  _land(ctx) {
    const d = this.def, p = ctx.player;
    this.puppet.hoverPx = 0;
    this.grounded = true;
    if (this._marker && p && this._marker.contains(p.feetCx ?? p.cx, p.feetCy ?? p.cy)) p.takeDamage(d.diveDamage, this);
    const fx = this.cx, fy = this.y + this.h;
    StageFx.bossLanded(fx, fy);
    emit({ x: fx, y: fy, count: 30, color: "#c9a46a", speed: 260, size: 4, life: 0.6 });
    if (this._marker) this._marker.removed = true;
    this._marker = null;
    this.dive = DiveState.Dazed;
    this._stunEnd = this.landBeat + d.landStunBeats;
  }
}
