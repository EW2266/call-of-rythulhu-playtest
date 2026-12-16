export class FlipState {
  constructor({ initialFacing = 1, duration = 0.18 } = {}) {
    this.facing = initialFacing;
    this.target = initialFacing;
    this.duration = duration;
    this.progress = 0;
    this.flipping = false;
  }

  setTarget(t) {
    if (t === 0 || t === this.target) return;
    if (this.flipping) {

      this.progress = 1 - this.progress;
      const tmp = this.facing;
      this.facing = this.target;
      this.target = tmp;

      if (t !== this.target) {

        this.facing = this.facing;
        this.target = t;
        this.progress = 0;
      }
      return;
    }
    this.target = t;
    this.progress = 0;
    this.flipping = true;
  }

  update(dt) {
    if (!this.flipping) return;
    this.progress += dt / this.duration;
    if (this.progress >= 1) {
      this.facing = this.target;
      this.progress = 0;
      this.flipping = false;
    }
  }

  getScaleX() {
    if (!this.flipping) return this.facing;
    return (1 - this.progress) * this.facing + this.progress * this.target;
  }

  getEdgeOnness() {
    if (!this.flipping) return 0;
    return 1 - Math.abs(this.getScaleX());
  }
}
