import { TIER_ART } from "../data/poses.js";
import { ENEMY_DEFS } from "../data/enemies.js";

export function tierArtFor(id) {
  const h = id ? ENEMY_DEFS[id]?.horror : null;
  return h ? TIER_ART[h] ?? null : null;
}

export function pickPhase(bodies, phase, has) {
  if (!bodies || bodies.length === 0) return -1;
  for (let k = Math.max(0, Math.min(bodies.length - 1, phase - 1)); k >= 0; k--) {
    if (bodies[k] && has(bodies[k])) return k;
  }
  return -1;
}

export function resolveTierArt(art, tier, phase, has = () => true, out = { tier: 0, body: null, poses: null }) {
  out.tier = 0; out.body = null; out.poses = null;
  if (!art) return out;
  for (let t = Math.min(tier, 3); t >= 2; t--) {
    const bodies = t === 3 ? art.truth : art.real;
    const i = pickPhase(bodies, phase, has);
    if (i < 0) continue;
    const sets = t === 3 ? art.truthPoses : art.realPoses;
    out.tier = t;
    out.body = bodies[i];
    out.poses = sets && i < sets.length ? sets[i] ?? null : null;
    return out;
  }
  return out;
}
