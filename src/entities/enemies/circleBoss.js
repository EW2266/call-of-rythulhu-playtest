import { Boss } from "../boss.js";
import { insideRoom, summonSpot, minionContactDamage } from "../enemy.js";
import { RingCultist } from "./ringCultist.js";
import { Projectile } from "../projectile.js";
import { emit } from "../../core/particles.js";
import * as StageFx from "../../core/stageFx.js";
import * as Ink from "../../core/ink.js";
import { danceSample } from "../../core/beatDance.js";
import { mod4 } from "../../core/rhythm.js";
import { ENEMY_DEFS } from "../../data/enemies.js";
import { baseStats, scaledStats } from "../../rooms/runStages.js";
import { makeEnemy } from "../../rooms/enemyFactory.js";

const RING_SHOT_COLOR = "rgb(191, 51, 140)";
const CHALK_COLD = { r: 0.85, g: 0.82, b: 0.9, a: 1 };
const CHALK_HOT = { r: 0.95, g: 0.3, b: 0.6, a: 1 };
const FLAT = 0.62;

export function ringAngle(i, n) { return Math.PI / 2 + i * Math.PI * 2 / n; }

export function clockHandIndex(beat, alive) {
  const n = alive.length;
  for (let k = 0; k < n; k++) {
    const i = (((beat + k) % n) + n) % n;
    if (alive[i]) return i;
  }
  return -1;
}

export function ringGapAt(beat, shots) { return ((Math.trunc(beat / 4) % shots) + shots) % shots; }

export function ringShotIndices(beat, d) {
  const gapAt = ringGapAt(beat, d.ringShots), out = [];
  for (let i = 0; i < d.ringShots; i++) {
    if ((((i - gapAt) % d.ringShots) + d.ringShots) % d.ringShots < d.ringGap) continue;
    out.push(i);
  }
  return out;
}

export function circleBeat(beat, d) {
  return { hand: true, ring: mod4(beat) === 0, summon: beat > 0 && beat % d.summonEveryBeats === 0 };
}

export function circleSpeedMul(fallen, d) { return 1 + fallen * d.speedUpPerFallen; }

export function risenStats(nextDef, d) {
  const s = baseStats(nextDef);
  s.maxHp = Math.round(s.maxHp * d.nextHpScale);
  return s;
}

export class CircleBoss extends Boss {

  constructor({ x = 0, y = 0, def = ENEMY_DEFS.boss_circle, stats = null, room = null } = {}) {
    super({ x, y, def, stats: stats ?? baseStats(def) });
    const pup = this.puppet;
    pup.bodyVisible = false;
    pup.stickVisible = false;
    pup.shadowVisible = false;
    this.ring = [];
    this.extra = [];
    this.risen = null;
    this._risen = false;
    this._age = 0;
    this._chalkSeed = Ink.nextSeed();
    this._bake = new Ink.InkBake();
    this._riseStep = 0;
    this._roomBounds = room ? { x: 0, y: 0, w: room.w, h: room.h } : null;

    const rd = ENEMY_DEFS[def.ringCultist];
    let total = 0;
    if (rd) {
      const st = baseStats(rd);
      for (let i = 0; i < def.ringCount; i++) {
        const a = ringAngle(i, def.ringCount);
        const f = insideRoom(this.feetX + Math.cos(a) * def.ringRadiusPx,
          this.feetY - Math.sin(a) * FLAT * def.ringRadiusPx, rd.sizePx, this._roomBounds);
        const rc = new RingCultist({ x: f.x - rd.sizePx / 2, y: f.y - rd.sizePx, def: rd, stats: { ...st } });
        rc.circle = this;
        rc.angle = a;
        rc.defId = rd.id;
        this.ring.push(rc);
        total += rc.maxHp;
      }
    }
    this.maxHp = Math.max(1, total);
    this.hp = this.maxHp;
  }

  get parts() { return this.ring; }

  get untargetable() { return true; }
  get endsStage() { return false; }
  get dropsIn() { return false; }
  get showAura() { return false; }

  get feetX() { return this.x + this.w / 2; }
  get feetY() { return this.y + this.h; }
  get alive() { let n = 0; for (const r of this.ring) if (!r.removed) n++; return n; }
  get fallen() { return this.def.ringCount - this.alive; }
  get speedMul() { return circleSpeedMul(this.fallen, this.def); }
  get extraAlive() { this.extra = this.extra.filter(e => !e.removed); return this.extra.length; }
  get barHp() { return this._ringHp(); }

  _ringHp() {
    let hp = 0;
    for (const r of this.ring) if (!r.removed) hp += Math.max(0, r.hp);
    return hp;
  }

  takeDamage(amount) {

    if (amount < 9999) return;
    for (const r of this.ring) if (!r.removed) r.takeDamage(amount);
  }

  update(dt, ctx) {
    this._age += dt;
    if (!this._risen) this.hp = this._ringHp();
    super.update(dt, ctx);
  }

  summonNow(ctx) { this._summon(ctx); }

  _onBeat(beat, ctx) {
    if (this._risen || this.alive === 0) return;
    const d = this.def, what = circleBeat(beat, d);

    const i = clockHandIndex(beat, this.ring.map(r => !r.removed));
    if (i >= 0) {
      const rc = this.ring[i];
      const ox = rc.cx - this.cx, oy = rc.cy - this.cy, l = Math.hypot(ox, oy) || 1;
      rc.fire(ox / l, oy / l, this.speedMul, ctx);
    }
    if (what.ring) this._ringVolley(beat, ctx);
    if (what.summon) this._summon(ctx);
  }

  _ringVolley(beat, ctx) {
    const d = this.def, sp = d.ringShotSpeedPx * this.speedMul;
    for (const i of ringShotIndices(beat, d)) {
      const a = i * Math.PI * 2 / d.ringShots;
      ctx.projectiles?.push(new Projectile({
        x: this.cx, y: this.cy, vx: Math.cos(a) * sp, vy: -Math.sin(a) * sp,
        damage: d.ringShotDamage, range: 800, color: RING_SHOT_COLOR, radius: d.ringShotRadiusPx, ownerId: "enemy",
      }));
    }
    emit({ x: this.cx, y: this.cy, count: 10, color: "#c04090", speed: 120, life: 0.35 });
  }

  _summon(ctx) {
    const d = this.def, ids = d.summonDefs ?? [];
    if (!ids.length) return;
    const room = d.maxExtra - this.extraAlive;
    for (let i = 0; i < Math.min(room, d.summonCount); i++) {
      const id = ids[Math.floor(this.rand() * ids.length) % ids.length];
      const sd = ENEMY_DEFS[id];
      if (!sd) continue;
      const a = this.rand() * Math.PI * 2;
      const fx = this.feetX + Math.cos(a) * d.ringRadiusPx * 1.25;
      const fy = this.feetY - Math.sin(a) * FLAT * d.ringRadiusPx * 1.25;
      const st = scaledStats(sd, 3);
      st.contactDamage = minionContactDamage(st.contactDamage, d.minionDamageMul ?? 1);
      const tl = summonSpot(fx, fy, sd.sizePx, ctx.player, this._roomBounds);
      const e = makeEnemy(id, tl.x + sd.sizePx / 2, tl.y + sd.sizePx, st);
      if (!e) continue;
      e._isBossMinion = true;
      e.puppet.popUp(i * 0.08, 0.35);
      this.extra.push(e);
      ctx.enemies?.push(e);
      emit({ x: fx, y: fy, count: 8, color: "#c04090", speed: 100, life: 0.4 });
    }
  }

  _act(_dt, _ctx) {
    if (this._risen) return;
    this.hp = this._ringHp();
    if (this.alive === 0) this._rise(_ctx);
  }

  _rise(ctx) {
    this._risen = true;
    this._riseStep = Ink.inkNow();
    StageFx.bossPhase(this.cx, this.cy);
    emit({ x: this.cx, y: this.cy, count: 40, color: "#c04090", speed: 260, size: 4, life: 0.8 });
    const nd = ENEMY_DEFS[this.def.next];
    if (nd) {
      const s = nd.sizePx;
      const risen = new Boss({ x: this.feetX - s / 2, y: this.feetY - s, def: nd, stats: risenStats(nd, this.def) });
      risen.defId = nd.id;
      risen.arch = "boss";
      risen._roomBounds = this._roomBounds;
      this.risen = risen;
      ctx.enemies?.push(risen);

      if (ctx.scene?.bossRisen) ctx.scene.bossRisen(risen, this);
      else risen.puppet.popUp(0.15);
    }

    this._creditedDeath = true;
    this.removed = true;
  }

  render(_ctx) {}

  renderFloor(ctx) {
    const d = this.def, r = d.ringRadiusPx;
    const reveal = Math.max(0, Math.min(1, this._age / 2));
    let heat;
    if (this._risen) heat = 0.2;
    else {

      const o = this._ds ?? (this._ds = { phase: 0.5, downbeat: false });
      const pulse = danceSample(o) ? 1 - o.phase : 0;
      heat = 0.35 + this.fallen / Math.max(1, d.ringCount) * 0.5 + pulse * 0.25;
    }
    const step = this._risen ? this._riseStep : Ink.inkNow();
    const hq = Math.round(Math.max(0, Math.min(1, heat)) * 32), rq = Math.round(reveal * 60);
    const key = `${step}|${hq}|${rq}`;
    this._bake.draw(ctx, this.feetX, this.feetY, key, r * 1.2 + 8, (g) => this._paintChalk(g, step, hq / 32, reveal));
  }

  _paintChalk(g, step, heat, reveal) {
    const d = this.def, r = d.ringRadiusPx, seed = this._chalkSeed;
    const chalk = Ink.lerpColor(CHALK_COLD, CHALK_HOT, heat);
    const pts = this._pts ?? (this._pts = []);
    const part = this._part ?? (this._part = []);
    const ring = (scale, sd, from, to, width) => {
      if (reveal <= from) return;
      const k = Math.max(0, Math.min(1, (reveal - from) / (to - from)));
      Ink.circle(pts, 0, 0, r * scale, 36, 0.02, sd, step);
      const n = pts.length >> 1;
      const count = Math.max(2, Math.round(n * k));
      part.length = count * 2;
      for (let i = 0; i < count; i++) { part[i * 2] = pts[i * 2]; part[i * 2 + 1] = -pts[i * 2 + 1] * FLAT; }
      Ink.strip(g, part, width, chalk, k >= 1);
    };
    ring(1.2, seed, 0, 0.35, 3);
    ring(0.85, seed + 1, 0.3, 0.6, 2);

    if (reveal > 0.55) {
      const k = Math.max(0, Math.min(1, (reveal - 0.55) / 0.45));
      const lines = Math.ceil(k * 5);
      for (let i = 0; i < lines; i++) {
        const a1 = Math.PI / 2 + i * 2 * Math.PI * 2 / 5, a2 = Math.PI / 2 + (i + 1) * 2 * Math.PI * 2 / 5;
        Ink.scribble(pts, Math.cos(a1) * r * 0.85, -Math.sin(a1) * FLAT * r * 0.85,
          Math.cos(a2) * r * 0.85, -Math.sin(a2) * FLAT * r * 0.85, 4, 1.5, seed, step, i);
        Ink.strip(g, pts, 2, chalk);
      }
    }
  }
}
