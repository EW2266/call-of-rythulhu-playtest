import { healHp, healSanity } from "../core/gameState.js";
import { emit } from "../core/particles.js";
import { tOr } from "../core/i18n.js";

export const PASSIVE_DEFS = {

  witchs_heart: {
    name: "Witch's Heart",
    price: 50,
    description: "On every downbeat (every 4th beat) restores 1 HP. The thing still beats inside you.",
    onBeat: (state, _scene, info, count) => {
      if (info.index % 4 === 0) healHp(state, count);
    },
  },

  sanity_sigil: {
    name: "Sanity Sigil",
    price: 50,
    description: "On every downbeat, restores 1 Sanity. A scratched mark in the meat of your forearm.",
    onBeat: (state, _scene, info, count) => {
      if (info.index % 4 === 0) healSanity(state, count);
    },
  },

  cthonic_bell: {
    name: "Cthonic Bell",
    price: 60,
    description: "Each beat, an unheard chime damages enemies near you. The bell rings on the wrong side of sleep.",
    onBeat: (state, scene, _info, count) => {
      if (!scene?.room?.enemies || !scene?.player) return;
      const radius = 70;
      const damage = count;
      let hit = false;

      for (const e of (scene._hittables?.() ?? scene.room.enemies)) {
        if (e.removed || e.untargetable) continue;
        const dx = e.cx - scene.player.cx;
        const dy = e.cy - scene.player.cy;
        if (dx * dx + dy * dy <= radius * radius) {
          e.takeDamage(damage);
          hit = true;
        }
      }

      if (hit) {
        emit({
          x: scene.player.cx, y: scene.player.cy,
          count: 6, color: "#b8c4ff", speed: 80, life: 0.3,
        });
      }
    },
  },

  whispering_bone: {
    name: "Whispering Bone",
    price: 45,
    description: "A finger-bone whose voice you can almost hear. Every gain or loss of Sync is 1.5× as large.",
  },

  veil_of_rlyeh: {
    name: "Veil of R'lyeh",
    price: 55,
    description: "On-beat dashes leave you intangible for an extra 1/5 second. The drowned city dreams along.",
  },

  phylactery: {
    name: "Phylactery",
    price: 110,
    description: "When you would die, the bottle takes the wound instead. Restores 30% HP. Consumed on use.",
  },

  scholars_lens: {
    name: "Scholar's Lens",
    price: 55,
    description: "Each lens lowers every chest's INT check by 3. The print blurs less than it should.",

  },

  pulse_pendant: {
    name: "Pulse Pendant",
    price: 50,
    description: "On-beat movement is even faster. Something in the pendant matches your step.",

  },
};

for (const [id, def] of Object.entries(PASSIVE_DEFS)) {
  const name = def.name, description = def.description;
  Object.defineProperties(def, {
    name: { get: () => tOr(`passive.${id}.name`, name), enumerable: true },
    description: { get: () => tOr(`passive.${id}.desc`, description), enumerable: true },
  });
}

export function passiveCount(state, id) {
  if (!state?.items) return 0;
  const item = state.items.find(i => i.id === id);
  return item ? item.quantity : 0;
}

export function hasPassive(state, id) {
  return passiveCount(state, id) > 0;
}

export function runPassiveOnBeat(state, scene, info) {
  if (!state?.items) return;
  for (const id in PASSIVE_DEFS) {
    const c = passiveCount(state, id);
    if (c <= 0) continue;
    const def = PASSIVE_DEFS[id];
    if (def.onBeat) def.onBeat(state, scene, info, c);
  }
}

export function syncMultiplier(state) {
  let m = 1;
  if (hasPassive(state, "whispering_bone")) m *= 1.5;
  return m;
}

export function dashLingerBonus(state) {
  return hasPassive(state, "veil_of_rlyeh") ? 0.2 : 0;
}

export function onBeatSpeedBonus(state) {
  return hasPassive(state, "pulse_pendant") ? 0.20 : 0;
}

export function chestIntThresholdReduction(state) {
  return passiveCount(state, "scholars_lens") * 3;
}

export function tryDeathSave(state) {
  if (!hasPassive(state, "phylactery")) return false;
  const item = state.items.find(i => i.id === "phylactery");
  item.quantity -= 1;
  if (item.quantity <= 0) state.items.splice(state.items.indexOf(item), 1);
  state.hp = Math.max(1, Math.floor(state.maxHp * 0.3));
  return true;
}
