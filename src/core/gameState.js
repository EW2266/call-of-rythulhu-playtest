import { syncMultiplier, tryDeathSave } from "../systems/passives.js";
import { healShare } from "./sanityDrains.js";
import { MADNESS } from "../data/madness.js";

export const Attribute = Object.freeze({
  STR: "STR",
  INT: "INT",
  COR: "COR",
  DEX: "DEX",
});

export function createInitialState() {
  return {

    characterId: "investigator",
    characterName: "Investigator",

    attributes: { STR: 5, INT: 5, COR: 5, DEX: 5 },

    maxHp: 50,
    hp: 50,
    maxSanity: 50,
    sanity: 50,

    sync: 50,
    maxSync: 100,

    gold: 0,
    exp: 0,
    level: 1,
    statPoints: 0,

    weapon: null,
    items: [],

    runDepth: 0,
    currentRoomId: null,

    runSeed: null,
    visitedRooms: [],

    stage: 0,
    bossMet: false,

    seenEnemies: [],
    kills: 0,
    grooveBars: 0,

    dead: false,
  };
}

export function recomputeDerived(state) {
  const { STR, INT, COR, DEX } = state.attributes;
  state.maxHp = 30 + STR * 4;
  state.maxSanity = 30 + INT * 4;
  state.hp = Math.min(state.hp, state.maxHp);
  state.sanity = Math.min(state.sanity, state.maxSanity);
}

export function damageHp(state, amount) {
  state.hp = Math.max(0, state.hp - amount);
  if (state.hp <= 0) {

    if (tryDeathSave(state)) return;
    state.dead = true;
  }
}

export function healHp(state, amount) {
  const before = state.hp;
  state.hp = Math.min(state.maxHp, state.hp + amount);
  const san = healShare(MADNESS, state.hp - before);
  if (san > 0) healSanity(state, san);
}
export function damageSanity(state, amount) {
  state.sanity = Math.max(0, state.sanity - amount);
}
export function healSanity(state, amount) {
  state.sanity = Math.min(state.maxSanity, state.sanity + amount);
}
export function changeSync(state, amount) {

  const mult = syncMultiplier(state);
  state.sync = Math.max(0, Math.min(state.maxSync, state.sync + amount * mult));
}

export function expForNextLevel(level) {
  return 10 * Math.pow(2, level - 1);
}

export function awardExp(state, amount) {
  if (amount <= 0) return 0;
  state.exp += amount;
  let levelsGained = 0;
  let needed = expForNextLevel(state.level);
  while (state.exp >= needed) {
    state.exp -= needed;
    state.level += 1;
    state.statPoints = (state.statPoints ?? 0) + 1;
    levelsGained += 1;
    needed = expForNextLevel(state.level);
  }
  return levelsGained;
}

export function spendStatPoint(state, attr) {
  if ((state.statPoints ?? 0) <= 0) return false;
  if (!(attr in state.attributes)) return false;
  state.statPoints -= 1;
  state.attributes[attr] += 1;
  return true;
}
