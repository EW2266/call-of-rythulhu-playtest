import { createWeapon } from "../weapons/weapon.js";

const SAVE_KEY = "cor_save_v1";

export function hasSave() {
  return !!localStorage.getItem(SAVE_KEY);
}

export function saveGame(state, currentScene) {
  const blob = {
    version: 1,
    savedAt: new Date().toISOString(),
    currentScene,
    state: serializeState(state),
  };
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(blob));
    return true;
  } catch (err) {
    console.warn("Save failed:", err);
    return false;
  }
}

export function loadGame() {
  const raw = localStorage.getItem(SAVE_KEY);
  if (!raw) return null;
  try {
    const blob = JSON.parse(raw);
    return {
      currentScene: blob.currentScene,
      state: deserializeState(blob.state),
      savedAt: blob.savedAt,
    };
  } catch (err) {
    console.warn("Load failed:", err);
    return null;
  }
}

export function deleteSave() {
  localStorage.removeItem(SAVE_KEY);
}

function serializeState(s) {

  const weapon = s.weapon ? { id: s.weapon.id } : null;
  return { ...s, weapon };
}

export function deserializeState(s) {
  let weapon = null;
  if (s.weapon?.id) {
    try { weapon = createWeapon(s.weapon.id); } catch { weapon = null; }
  }

  const stage = Number.isInteger(s.stage) && s.stage >= 0 ? s.stage : 0;

  const seenEnemies = Array.isArray(s.seenEnemies) ? s.seenEnemies.filter(x => typeof x === "string") : [];
  const kills = Number.isInteger(s.kills) && s.kills >= 0 ? s.kills : 0;
  const grooveBars = Number.isInteger(s.grooveBars) && s.grooveBars >= 0 ? s.grooveBars : 0;
  return { ...s, weapon, stage, bossMet: !!s.bossMet, seenEnemies, kills, grooveBars };
}
