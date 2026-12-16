import { STAGE_DEFS, STAGE_ART } from "../data/stages.js";
import { ENEMY_DEFS } from "../data/enemies.js";

export const STAGE_ORDER = ["Wild", "Village"];
export const STAGES = STAGE_ORDER.map(n => STAGE_DEFS[n]);

export function fnv1a(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export function stageSeed(runSeed, index) {
  return index <= 0 ? runSeed : fnv1a(`${runSeed}:stage${index + 1}`);
}

export function clampStage(index) {
  const i = Number.isInteger(index) ? index : 0;
  return Math.max(0, Math.min(STAGES.length - 1, i));
}

export function stageAt(index) { return STAGES[clampStage(index)]; }

export function isFinalStage(index) { return clampStage(index) >= STAGES.length - 1; }

export function stageSpriteGroup(index) { return `stage${clampStage(index) + 1}`; }

export function stageArtOf(stage) { return (stage && STAGE_ART[stage.art]) || STAGE_ART.StageArt; }

export function rosterEnemy(stage, arch) {
  for (const r of stage?.roster ?? []) if (r && r.arch === arch) return r.enemy;
  return null;
}

let _art = STAGE_ART.StageArt;

export function setStageArt(art) { _art = art ?? STAGE_ART.StageArt; }
export function getStageArt() { return _art; }

export const DEFAULT_STAGE_ART = STAGE_ART.StageArt;

const at = (at0, own) => (at0 < 0 ? own : at0);
const css = (c) => "#" + [c.r, c.g, c.b].map(v => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, "0")).join("");

export function scalesPerRoom(def) { return !/^(BossDef|BigBugDef|CircleDef|RingCultistDef)$/.test(def?._class ?? ""); }

export function baseStats(def) {
  return {
    maxHp: def.maxHp, speed: def.speed, contactDamage: def.contactDamage,
    goldDrop: def.goldDrop, expDrop: def.expDrop, color: css(def.color),
  };
}

export function scaledStats(def, diff) {
  const s = baseStats(def);
  if (!scalesPerRoom(def)) return s;
  s.maxHp = at(def.hpAt0, def.maxHp) + diff * def.hpPerDiff;
  s.speed = at(def.speedAt0, def.speed) + diff * def.speedPerDiff;
  s.contactDamage = at(def.damageAt0, def.contactDamage) + diff * def.damagePerDiff;
  s.goldDrop = at(def.goldAt0, def.goldDrop) + diff * def.goldPerDiff;
  s.expDrop = at(def.expAt0, def.expDrop) + diff * def.expPerDiff;
  if (diff >= 2 && def._class === "EnemyDef") s.color = "#a01a1a";
  if (def._class === "BroodEnemyDef") {
    s.broodlingHp = at(def.broodlingHpAt0, def.broodlingHp) + diff * def.broodlingHpPerDiff;
    s.broodlingDamage = at(def.broodlingDamageAt0, def.broodlingDamage) + diff * def.broodlingDamagePerDiff;
    s.broodlingExp = at(def.broodlingExpAt0, def.broodlingExp) + diff * def.broodlingExpPerDiff;
  }
  if (def._class === "BrineEnemyDef") {
    s.puddleRadius = at(def.puddleRadiusAt0, def.puddleRadius) + diff * def.puddleRadiusPerDiff;
    s.puddleDamage = at(def.puddleDamageAt0, def.puddleDamage) + diff * def.puddleDamagePerDiff;
    s.puddleLife = at(def.puddleLifeAt0, def.puddleLife) + diff * def.puddleLifePerDiff;
  }
  return s;
}

export function enemyDef(id) { return ENEMY_DEFS[id] ?? null; }
