import { Puppet } from "../core/puppet.js";
import { POSE_SETS } from "../data/poses.js";
import { tierArtFor } from "../core/tierArt.js";
import { madness } from "../core/madness.js";
import { rhythm } from "../core/rhythm.js";
import { emit } from "../core/particles.js";
import { stageHash } from "../core/stageLook.js";
import { STICK_SPRITE_KEYS } from "../core/sprite.js";

export const STAND_OFF_PX = 115;

let _seeds = 0;

export class Phantom {

  constructor(def, fx, fy, lifeBeats) {
    this.def = def;
    this.defId = def.id;
    this.isPhantom = true;
    this.w = this.h = def.sizePx ?? 80;
    this.x = fx - this.w / 2;
    this.y = fy - this.h;
    this.removed = false;
    this.untargetable = false;
    this.solid = false;

    this._creditedDeath = true;
    this._sighted = true;
    this.beatsLeft = Math.max(1, lifeBeats | 0);
    const seed = ++_seeds;
    const flying = !!def.hoverPx;
    this.puppet = new Puppet({
      sizePx: this.w, drawScale: def.drawScale ?? 1.1, shadowAlpha: 0.4, flashAlpha: 0.6, edgeFade: false,
      walkPhase: (stageHash(seed, 0, 5) + 1) * Math.PI,
      facing: stageHash(seed, 0, 6) < 0 ? -1 : 1,
      stickVariant: flying ? -1 : Math.trunc((stageHash(seed, 0, 7) + 1) / 2 * STICK_SPRITE_KEYS.length) % STICK_SPRITE_KEYS.length,
      poses: def.poses ? POSE_SETS[def.poses] ?? null : null,
    });
    const pup = this.puppet;
    pup.spriteKey = def.sprite ?? null;
    pup.drawnFacingLeft = !!def.drawnFacingLeft;
    pup.madness = true;
    pup.horror = tierArtFor(def.id);
    pup.stickVisible = !flying;
    pup.hoverPx = flying ? Math.round(def.hoverPx) : 0;
    pup.popUp(0);
    this.flip = pup.flip;
  }

  get cx() { return this.x + this.w / 2; }
  get cy() { return this.y + this.h / 2; }
  get radius() { return this.w / 2; }
  get feetCx() { return this.cx; }
  get feetCy() { return this.y + this.h - this.h * 0.35 / 2; }
  get rect() { return { x: this.x, y: this.y, w: this.w, h: this.h }; }

  takeDamage() { this.burst(); }

  burst() {
    if (this.removed) return;
    this.removed = true;
    emit({ x: this.cx, y: this.cy, count: 16, color: "#1a1410", speed: 170, size: 3.4, life: 0.5, gravity: 380 });
    emit({ x: this.cx, y: this.cy, count: 6, color: "#3a0a0c", speed: 60, size: 5, life: 0.7 });
  }

  onBeat() {
    if (this.removed) return;
    if (--this.beatsLeft <= 0) this.burst();
  }

  update(dt, hero) {
    if (this.removed) return;
    if (madness.tier < 3) { this.burst(); return; }
    const pup = this.puppet;
    let moving = false;
    if (hero && !pup.entering) {
      const fx = this.cx, fy = this.y + this.h;
      const tx = (hero.feetCx ?? hero.cx) - fx, ty = (hero.feetCy ?? hero.cy) - fy;
      const d = Math.hypot(tx, ty);
      if (d > STAND_OFF_PX) {
        const speed = this.def.speed > 0 ? this.def.speed * 0.8 : 80;
        const k = Math.min(d, speed * dt) / d;
        this.x += tx * k; this.y += ty * k;
        moving = true;
      }
      if (Math.abs(tx) > 1e-3) this.flip.setTarget(tx > 0 ? 1 : -1);
    }
    pup.tickWalk(dt, moving);
    pup.tickBob(rhythm.running ? rhythm.getBeatProgress() : 0);
  }

  render(ctx) {
    if (this.removed) return;
    this.puppet.render(ctx, this.cx, this.y + this.h);
  }
}
