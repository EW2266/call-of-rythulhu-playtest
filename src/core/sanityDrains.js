import { sightSan } from "./madness.js";

function lose(s, amount) {
  if (amount <= 0) return 0;
  const before = s.sanity;
  s.sanity = Math.max(0, s.sanity - amount);
  return before - s.sanity;
}
function gain(s, amount) {
  const before = s.sanity;
  s.sanity = Math.min(s.maxSanity, s.sanity + amount);
  return s.sanity - before;
}

export function hit(s, d, bossOnStage) {
  return lose(s, bossOnStage ? d.bossHitSan : d.hitSan);
}

export function sight(s, d, enemyId, boss) {
  if (!enemyId) return 0;
  if (!Array.isArray(s.seenEnemies)) s.seenEnemies = [];
  if (s.seenEnemies.includes(enemyId)) return 0;
  s.seenEnemies.push(enemyId);
  return lose(s, sightSan(d, enemyId, boss));
}

export function stageEntered(s, d, index) {
  const a = d.stageEntrySan;
  return a && index >= 0 && index < a.length ? lose(s, a[index]) : 0;
}

export function bar(s, d) {
  if (s.sync < d.restoreSync || d.restorePerBar <= 0) { s.grooveBars = 0; return 0; }
  s.grooveBars = (s.grooveBars ?? 0) + 1;
  if (s.grooveBars < Math.max(1, d.restoreEveryBars)) return 0;
  s.grooveBars = 0;
  return gain(s, d.restorePerBar);
}

export function killDropsSan(s, d) {
  s.kills = (s.kills ?? 0) + 1;
  return d.sanDropEvery > 0 && d.sanDropAmount > 0 && s.kills % d.sanDropEvery === 0;
}

export function roomCleared(s, d) {
  if (d.roomClearSan <= 0) return 0;
  return gain(s, d.roomClearSan);
}

export function healShare(d, healed) {
  const share = d.healSanShare;
  if (healed <= 0 || !(share > 0)) return 0;
  return Math.max(1, Math.round(healed * share));
}
