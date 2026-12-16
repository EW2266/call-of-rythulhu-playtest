import { MADNESS } from "../data/madness.js";

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

export function tierLine(def, i) {
  const l = def?.tierLines;
  return l && i >= 0 && i < l.length ? l[i] : 0;
}

export function tierCount(def) { return (def?.tierLines?.length ?? 0) + 1; }

export function sightSan(def, enemyId, boss) {
  for (const c of def.sightCosts ?? []) if (c.enemyId === enemyId) return c.san;
  return boss ? def.bossSightSan : def.firstSightSan;
}

export function tierMiddle(def, tier) {
  const upper = tier <= 0 ? 1 : tierLine(def, tier - 1);
  const lower = tier >= tierCount(def) - 1 ? 0 : tierLine(def, tier);
  return (upper + lower) / 2;
}

export class MadnessMeter {
  constructor(def = MADNESS) {
    this.def = def;

    this.felt = 1;

    this.tier = 0;

    this.pending = 0;

    this.onTierChanged = null;
  }

  reset(share) {
    const d = this.def;
    this.felt = clamp01(share);
    let t = 0;
    while (t < tierCount(d) - 1 && this.felt < tierLine(d, t)) t++;
    this.tier = this.pending = t;
  }

  tick(share, dt) {
    const d = this.def;
    share = clamp01(share);
    if (dt > 0) {
      const tau = share < this.felt ? d.fallSeconds : d.riseSeconds;
      this.felt = tau <= 0 ? share : this.felt + (share - this.felt) * (1 - Math.exp(-dt / tau));
      if (Math.abs(share - this.felt) < 1e-4) this.felt = share;
    }
    this.pending = this.tierFrom(this.tier, this.felt);
  }

  beat() {
    if (this.pending === this.tier) return false;
    const from = this.tier;
    this.tier = this.pending;
    this.onTierChanged?.(from, this.tier);
    return true;
  }

  tierFrom(current, felt) {
    const d = this.def, last = tierCount(d) - 1;
    let t = Math.max(0, Math.min(last, current));
    while (t < last && felt < tierLine(d, t)) t++;
    while (t > 0 && felt >= tierLine(d, t - 1) + d.hysteresis) t--;
    return t;
  }

  get blend() {
    const d = this.def;
    const upper = this.tier === 0 ? 1 : tierLine(d, this.tier - 1);
    const lower = this.tier >= tierCount(d) - 1 ? 0 : tierLine(d, this.tier);
    return upper <= lower ? 1 : clamp01((upper - this.felt) / (upper - lower));
  }
}

export const madness = {
  def: MADNESS,

  enabled: true,

  force: -1,

  meter: null,
  get tiers() { return tierCount(this.def); },

  get tier() {
    if (this.force >= 0) return Math.min(this.force, this.tiers - 1);
    return this.enabled && this.meter ? this.meter.tier : 0;
  },

  get blend() {
    if (this.force >= 0) return 0;
    return this.enabled && this.meter ? this.meter.blend : 0;
  },

  get felt() { return this.meter ? this.meter.felt : 1; },
  get forced() { return this.force >= 0; },

  cycleForce() {
    this.force = this.force >= this.tiers - 1 ? -1 : this.force + 1;
    return this.force;
  },
};

export function neutralGrade() {
  return {
    saturation: 0, contrast: 0, hueShift: 0, filter: { r: 1, g: 1, b: 1, a: 1 },
    vignette: 0, vignetteRed: 0, grain: 0, aberration: 0, lensBreath: 0, pulse: 0, veins: 0,
  };
}

const lerp = (a, b, t) => a + (b - a) * t;

export function lerpGrade(a, b, t) {
  const o = {};
  for (const k of ["saturation", "contrast", "hueShift", "vignette", "vignetteRed", "grain", "aberration", "lensBreath", "pulse", "veins"]) {
    o[k] = lerp(a[k], b[k], t);
  }
  o.filter = { r: lerp(a.filter.r, b.filter.r, t), g: lerp(a.filter.g, b.filter.g, t), b: lerp(a.filter.b, b.filter.b, t), a: lerp(a.filter.a, b.filter.a, t) };
  return o;
}

export function screenGrade(def, tier, blend, mode) {
  const screen = def?.screen;
  if (mode >= 2 || !screen || screen.length === 0) return neutralGrade();
  const last = screen.length - 1;
  tier = Math.max(0, Math.min(last, tier));
  const g = tier === 0 ? lerpGrade(screen[0], screen[0], 0)
    : tier < last ? lerpGrade(screen[tier], screen[tier + 1], clamp01(blend) * def.screenLead) : lerpGrade(screen[tier], screen[tier], 0);
  if (tier < last) g.veins = 0;
  return mode === 1 ? lerpGrade(neutralGrade(), g, 0.5) : g;
}

export function heart(phase) {
  phase -= Math.floor(phase);
  const lub = Math.exp(-phase * 14);
  const dub = phase >= 0.2 ? 0.7 * Math.exp(-(phase - 0.2) * 14) : 0;
  return lub + dub;
}
