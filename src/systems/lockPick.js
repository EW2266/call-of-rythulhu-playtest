export const LOCK_DIFFICULTY = Object.freeze({
  easy: Object.freeze({ pins: 3, minHits: 2, minGap: 2, greatMs: 70, goodMs: 140, label: "lock.easy.label" }),
  hard: Object.freeze({ pins: 5, minHits: 4, minGap: 1, greatMs: 45, goodMs: 95, label: "lock.hard.label" }),
});

export const BEATS_PER_TURN = 8;

export const LEAD_IN = 0.45;

export const LINGER = 0.35;

export function pickPins(cfg, rand) {
  for (let attempt = 0; attempt < 200; attempt++) {
    const pool = [];
    for (let b = 1; b < BEATS_PER_TURN; b++) pool.push(b);
    const picked = [];
    while (picked.length < cfg.pins && pool.length > 0) {
      const b = pool[Math.floor(rand() * pool.length)];
      picked.push(b);
      for (let i = pool.length - 1; i >= 0; i--) if (Math.abs(pool[i] - b) < cfg.minGap) pool.splice(i, 1);
    }
    if (picked.length === cfg.pins) return picked.sort((a, b) => a - b);
  }

  return Array.from({ length: cfg.pins }, (_, i) => 1 + Math.floor(i * (BEATS_PER_TURN - 1) / cfg.pins));
}

export function turnTiming(now, grid) {
  const beat = grid?.running ? grid.beatDuration : 0.5;
  const t = now + LEAD_IN;
  const start = grid?.running
    ? grid.startTime + Math.ceil((t - grid.startTime) / beat) * beat
    : t;
  return { start, beat };
}

export class LockTurn {
  constructor({ mode = "easy", start, beat, pins }) {
    this.mode = mode;
    this.cfg = LOCK_DIFFICULTY[mode] ?? LOCK_DIFFICULTY.easy;
    this.start = start;
    this.beat = beat;
    this.pins = pins;
    this.results = pins.map(() => null);
    this.finished = false;
    this.hits = 0;
    this.greats = 0;
    this.success = false;
  }

  get total() { return this.cfg.pins; }
  get turnSeconds() { return this.beat * BEATS_PER_TURN; }

  pinTime(i) { return this.start + this.pins[i] * this.beat; }

  nextPending() { return this.results.findIndex(r => r === null); }

  update(t) {
    const out = [];
    for (let i = 0; i < this.pins.length; i++) {
      if (this.results[i] === null && t > this.pinTime(i) + this.cfg.goodMs / 1000) out.push(this._record(i, "miss"));
    }
    if (t >= this.start + this.turnSeconds + LINGER) this.finish();
    return out;
  }

  press(t) {
    if (this.finished) return null;
    if (t < this.start - this.cfg.goodMs / 1000) return null;
    let best = -1, bestOff = Infinity;
    for (let i = 0; i < this.pins.length; i++) {
      if (this.results[i] !== null) continue;
      const off = Math.abs(t - this.pinTime(i)) * 1000;
      if (off <= this.cfg.goodMs && off < bestOff) { best = i; bestOff = off; }
    }
    if (best >= 0) return this._record(best, bestOff <= this.cfg.greatMs ? "great" : "good");
    let broken = this.nextPending();
    if (broken < 0) {
      for (let i = this.results.length - 1; i >= 0; i--) {
        if (this.results[i] === "great" || this.results[i] === "good") { broken = i; break; }
      }
    }
    return broken >= 0 ? this._record(broken, "miss") : null;
  }

  _record(i, r) {
    this.results[i] = r;
    this.last = r;
    return r;
  }

  finish() {
    if (this.finished) return;
    this.finished = true;
    this.hits = this.results.filter(r => r === "great" || r === "good").length;
    this.greats = this.results.filter(r => r === "great").length;
    this.success = this.hits >= this.cfg.minHits;
  }
}
