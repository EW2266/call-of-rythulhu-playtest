export const CAPACITY = 8;
export const MERGE_SECONDS = 0.2, MIN_RADIUS = 0.09, MAX_RADIUS = 0.2, MERGE_GROWTH = 0.01;

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

export function radiusFor(damage, maxHp) {
  return clamp(MIN_RADIUS + 0.3 * damage / Math.max(1, maxHp), MIN_RADIUS, MAX_RADIUS);
}

export function toUv(fu, fv, pull = 0.6, out = { u: 0, v: 0 }) {
  out.u = clamp(0.5 + (fu - 0.5) * pull, 0.1, 0.9);
  out.v = clamp(0.5 + (fv - 0.5) * pull, 0.1, 0.9);
  return out;
}

export class WoundRing {
  constructor() {
    this._w = [];
    for (let i = 0; i < CAPACITY; i++) this._w.push({ u: 0, v: 0, r: 0, seed: 0 });
    this.count = 0;
    this._next = 0;
    this._lastT = -Infinity;
    this.version = 0;
  }

  at(i) { return this._w[(((this._next - this.count + i) % CAPACITY) + CAPACITY) % CAPACITY]; }

  add(u, v, r, seed, time) {
    if (this.count > 0 && time - this._lastT < MERGE_SECONDS) {
      const last = this._w[(this._next - 1 + CAPACITY) % CAPACITY];
      const nr = Math.min(MAX_RADIUS, Math.max(last.r, r) + MERGE_GROWTH);
      if (nr !== last.r) { last.r = nr; this.version++; }
      return;
    }
    this.version++;
    const w = this._w[this._next];
    w.u = u; w.v = v; w.r = clamp(r, MIN_RADIUS, MAX_RADIUS); w.seed = seed;
    this._next = (this._next + 1) % CAPACITY;
    this.count = Math.min(this.count + 1, CAPACITY);
    this._lastT = time;
  }
}

let _seeds = 0;
export function nextWoundSeed() { return ++_seeds; }

export function resetWoundSeeds() { _seeds = 0; }
