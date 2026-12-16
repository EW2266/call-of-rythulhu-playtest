export const ITEMS = Object.freeze([
  { id: "blood_vial", name: "Blood Vial", price: 8, type: "consumable", description: "Heals 15 HP." },
  { id: "eyeball", name: "Eyeball", price: 8, type: "consumable", description: "Heals 15 SAN." },
  { id: "rotten_meat", name: "Rotten Meat", price: 14, type: "stat", raises: "STR", description: "Permanent +1 STR." },
  { id: "brain", name: "Brain", price: 14, type: "stat", raises: "INT", description: "Permanent +1 INT." },
  { id: "heart", name: "Heart", price: 14, type: "stat", raises: "COR", description: "Permanent +1 Courage." },
  { id: "toes", name: "Toes", price: 14, type: "stat", raises: "DEX", description: "Permanent +1 DEX." },
  { id: "witchs_heart", name: "Witch's Heart", price: 50, type: "passive", description: "Heals 1 HP on every downbeat." },
  { id: "sanity_sigil", name: "Sanity Sigil", price: 50, type: "passive", description: "Heals 1 SAN on every downbeat." },
  { id: "cthonic_bell", name: "Cthonic Bell", price: 60, type: "passive", description: "Pulses 1 damage to nearby enemies every beat." },
  { id: "whispering_bone", name: "Whispering Bone", price: 45, type: "passive", description: "All Sync gains and losses are 1.5×." },
  { id: "veil_of_rlyeh", name: "Veil of R'lyeh", price: 55, type: "passive", description: "On-beat dash invulnerability lingers +0.2s." },
  { id: "pulse_pendant", name: "Pulse Pendant", price: 50, type: "passive", description: "On-beat movement is +20% faster." },
  { id: "scholars_lens", name: "Scholar's Lens", price: 55, type: "passive", description: "Chest INT-check DCs are -3." },
  { id: "phylactery", name: "Phylactery", price: 110, type: "passive", description: "Once: lethal damage restores 30% HP, consumed." },
  { id: "fireball", name: "Fireball Gun", price: 30, type: "weapon", description: "Slow AOE. On-beat: bigger, harder, pierces 4." },
  { id: "pulse_drum", name: "Pulse Drum", price: 32, type: "weapon", description: "Auto-pulses each beat. Click on-beat to extend ring + build combo." },
  { id: "heart_pistol", name: "Heart-Tap Pistol", price: 28, type: "weapon", description: "Single shot. 4 on-beat hits in a row primes a piercing crit." },
  { id: "tome_echoes", name: "Tome of Echoes", price: 36, type: "weapon", description: "Slow homing bolt that clones each beat. Off-beat = dud." },
  { id: "sigil_trap", name: "Sigil Trap", price: 34, type: "weapon", description: "Place sigils. Detonate next beat. Chain consecutive on-beats for bonus." },
  { id: "drone_beam", name: "Drone Beam", price: 40, type: "weapon", description: "Hold trigger. Damage pulses with the beat. Drains SAN." },
  { id: "bone_flute", name: "Bone Flute", price: 30, type: "weapon", description: "Summons homing spirits. On-beat = 3, off-beat = 1 weak." },
  { id: "pendulum_scythe", name: "Pendulum Scythe", price: 32, type: "weapon", description: "Melee arc. Side flips each beat. Mistime = whiff." },
].map(Object.freeze));

const BY_ID = new Map(ITEMS.map(i => [i.id, i]));

export function getItem(id) { return (id != null && BY_ID.get(id)) || null; }

export function itemIconKey(item) {
  if (item.type === "weapon") return `weapon_${item.id}`;
  if (item.type === "passive") return `passive_${item.id}`;
  return `item_${item.id}`;
}

export function shopStock() { return ITEMS.map(i => ({ ...i })); }

export function inventoryEntry(id, quantity = 1) {
  const i = getItem(id);
  return { id, name: i?.name ?? id, quantity, type: i?.type ?? "consumable", description: i?.description ?? "" };
}

export function restores(id) {
  if (id === "blood_vial") return { amount: 15, sanity: false };
  if (id === "eyeball") return { amount: 15, sanity: true };
  return null;
}

export function useNow(state, id, heal) {
  const r = restores(id);
  if (!r) return 0;
  const before = r.sanity ? state.sanity : state.hp;
  if (r.sanity) heal.san(state, r.amount); else heal.hp(state, r.amount);
  return (r.sanity ? state.sanity : state.hp) - before;
}

export const TREASURE_ITEM_POOL = Object.freeze(
  ITEMS.filter(i => i.type === "stat" || i.type === "passive").map(i => i.id));
