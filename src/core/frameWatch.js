export const WATCH = { windowMs: 1500, minFrames: 30, windows: 2, slowMs: 1000 / 40, factor: 1.4, gapMs: 250, assumeBestMs: 1000 / 60 };

export class FrameWatch {
  constructor(o = WATCH) {
    this.o = o;
    this.best = Infinity;
    this._buf = [];
    this._sum = 0;
    this._watched = 0;
    this._slow = 0;
    this.tripped = false;
  }

  threshold() {
    const best = Number.isFinite(this.best) ? this.best : this.o.assumeBestMs;
    return Math.max(this.o.slowMs, best * this.o.factor);
  }

  note(ms, watched) {
    if (this.tripped || !(ms > 0) || ms > this.o.gapMs) return false;
    this._buf.push(ms);
    this._sum += ms;
    if (watched) this._watched++;
    if (this._sum < this.o.windowMs || this._buf.length < this.o.minFrames) return false;
    const a = this._buf.sort((x, y) => x - y);
    const med = a[a.length >> 1];
    const watchedN = this._watched, len = a.length;
    this._buf.length = 0;
    this._sum = 0;
    this._watched = 0;

    if (watchedN === 0) { if (med < this.best) this.best = med; this._slow = 0; return false; }
    if (watchedN === len && med > this.threshold()) {
      if (++this._slow >= this.o.windows) return (this.tripped = true);
    } else this._slow = 0;
    return false;
  }
}
