import { Enemy, EnemyType, defOpts, beatPos } from "../enemy.js";
import { moveAndCollide } from "../../core/collision.js";
import { mod4 } from "../../core/rhythm.js";
import { emit } from "../../core/particles.js";
import { stageHash } from "../../core/stageLook.js";
import { spawnRand } from "./boar.js";

export const DogState = Object.freeze({ Circle: "Circle", Rush: "Rush", Retreat: "Retreat" });

export function orbitVel(nx, ny, dist, side, speed, d) {

  const k = Math.max(-speed, Math.min(speed, (dist - d.circleRangePx) * 2));
  return { x: ny * side * d.circleSpeedPx + nx * k, y: -nx * side * d.circleSpeedPx + ny * k };
}

export function rushesOn(beat, newBeat, dist, d) {
  return newBeat && mod4(beat) === 0 && dist <= d.rushRangePx;
}

export class Dog extends Enemy {
  constructor({ x = 0, y = 0, def, stats }) {
    super({ x, y, type: EnemyType.Melee, opts: defOpts(def, stats) });
    this.def = def;
    this.state = DogState.Circle;
    this._lastBeat = null;
    this._until = 0;
    this._dirX = 1; this._dirY = 0;
    this._seed = (Math.round(x) * 7919 + Math.round(y)) | 0;
    this._side = spawnRand(x, y, 5) < 0.5 ? 1 : -1;
    this.bites = 0;
    this.rushBeat = NaN;
  }

  _behavior(dt, ctx) {
    const d = this.def, target = ctx.player, walls = ctx.walls ?? [];
    const tx = target.cx - this.cx, ty = target.cy - this.cy;
    const dist = Math.hypot(tx, ty);
    const nx = dist > 1 ? tx / dist : 1, ny = dist > 1 ? ty / dist : 0;
    const bp = beatPos();
    const beat = Math.floor(bp);
    const newBeat = beat !== this._lastBeat && this._lastBeat !== null;
    this._lastBeat = beat;
    switch (this.state) {
      case DogState.Circle: {
        const v = orbitVel(nx, ny, dist, this._side, this.speed, d);
        moveAndCollide(this, v.x * dt, v.y * dt, walls);
        if (rushesOn(beat, newBeat, dist, d)) {
          this.state = DogState.Rush;
          this.rushBeat = beat;
          this._until = beat + d.rushBeats;
          this._dirX = nx; this._dirY = ny;
          this.puppet.triggerAttack(0.3);
        }
        break;
      }
      case DogState.Rush:
        this.puppet.triggerAttack(0.1);
        moveAndCollide(this, this._dirX * d.rushSpeedPx * dt, this._dirY * d.rushSpeedPx * dt, walls);
        if (this.touches(target, 6)) {
          this._bite(target);
          this._retreat(bp);
        } else if (bp >= this._until) this._retreat(bp);
        break;
      case DogState.Retreat:
        moveAndCollide(this, -nx * this.speed * dt, -ny * this.speed * dt, walls);
        if (bp >= this._until) {
          this.state = DogState.Circle;
          if ((stageHash(this._seed, beat, 71) + 1) / 2 < 0.4) this._side = -this._side;
        }
        break;
    }
  }

  _bite(target) {
    this.bites++;
    target.takeDamage(this.contactDamage, this);
    target.status?.poison(this.def.poisonBeats);
    emit({ x: target.cx, y: target.cy, count: 6, color: "#8fdc6a", speed: 110, life: 0.4 });
  }

  _retreat(bp) {
    this.state = DogState.Retreat;
    this._until = bp + this.def.retreatBeats;
  }
}
