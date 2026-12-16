export const DEFAULT_POISON_BEATS = 6;

export class PlayerStatus {
  constructor() {
    this.poisonBeats = 0;
    this.poisonDamage = 1;

    this.onPoisonTick = null;
    this._lastBeat = null;
    this._slowUntil = -Infinity;
    this._slowMul = 1;
  }

  get poisoned() { return this.poisonBeats > 0; }

  poison(beats = DEFAULT_POISON_BEATS, damagePerBeat = 1) {
    this.poisonBeats = Math.max(this.poisonBeats, beats);
    this.poisonDamage = Math.max(1, damagePerBeat);
  }

  slow(multiplier, now, beatSeconds) {
    if (now >= this._slowUntil) this._slowMul = 1;
    this._slowMul = Math.min(this._slowMul, multiplier);
    this._slowUntil = Math.max(this._slowUntil, now + beatSeconds);
  }

  slowed(now) { return now < this._slowUntil; }

  speedMultiplier(now) { return now < this._slowUntil ? this._slowMul : 1; }

  slowSecondsLeft(now) { return Math.max(0, this._slowUntil - now); }

  tick(state, currentBeat) {
    if (this._lastBeat === null || currentBeat < this._lastBeat) { this._lastBeat = currentBeat; return; }
    while (this._lastBeat < currentBeat) {
      this._lastBeat++;
      if (this.poisonBeats <= 0 || !state) continue;
      const dmg = Math.min(this.poisonDamage, Math.max(0, state.hp - 1));
      state.hp -= dmg;
      this.poisonBeats--;
      this.onPoisonTick?.(dmg);
    }
  }

  clear() {
    this.poisonBeats = 0;
    this._slowUntil = -Infinity;
    this._slowMul = 1;
  }
}
