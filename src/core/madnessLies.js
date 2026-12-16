import { madness } from "./madness.js";
import { mulberry32 } from "./madnessScreen.js";
import { fnv1a } from "../rooms/runStages.js";
import { LieDice } from "./lieDice.js";
import { ENEMY_DEFS } from "../data/enemies.js";
import { Phantom } from "../entities/phantom.js";
import { Pickup, PickupKind } from "../entities/pickup.js";
import { WordKind } from "./comicWords.js";

const ROOM_INSET = 70;

export class MadnessLies {
  constructor(runSeed) {
    this.dice = new LieDice(runSeed);
    this._rng = mulberry32(fnv1a(`${runSeed ?? 0}:lies:world`));

    this.delayScale = 1;
    this.phantoms = [];
    const d = madness.def;
    this._phantomIn = this._roll(d.phantomMinSeconds, d.phantomMaxSeconds);
    this._pickupIn = this._roll(d.falsePickupMinSeconds, d.falsePickupMaxSeconds);
    this._whisperIn = this._roll(d.whisperMinSeconds, d.whisperMaxSeconds);
  }

  _roll(min, max) { return min + (max - min) * this._rng(); }

  onBeat(downbeat) {
    this.dice.beat(madness.def, madness.tier, downbeat);
    for (const p of this.phantoms) p.onBeat();
    this._prune();
  }

  burstPhantoms() {
    for (const p of this.phantoms) p.burst();
    this._prune();
  }

  _prune() { if (this.phantoms.some(p => p.removed)) this.phantoms = this.phantoms.filter(p => !p.removed); }

  get live() { return this.phantoms; }

  update(dt, scene) {
    const room = scene.room;
    for (const p of this.phantoms) p.update(dt, scene.player);
    this._prune();
    if (!room || scene.gameState?.dead) return;
    if ((room.cleared || room.isCleared?.()) && this.phantoms.length) this.burstPhantoms();
    if (madness.tier < 3) return;
    const step = dt / Math.max(0.001, this.delayScale);
    const d = madness.def;
    if ((this._phantomIn -= step) <= 0) { this._phantomIn = this._roll(d.phantomMinSeconds, d.phantomMaxSeconds); this._trySpawnPhantom(d, scene); }
    if ((this._pickupIn -= step) <= 0) { this._pickupIn = this._roll(d.falsePickupMinSeconds, d.falsePickupMaxSeconds); this._spawnFalsePickup(scene); }
    if ((this._whisperIn -= step) <= 0) { this._whisperIn = this._roll(d.whisperMinSeconds, d.whisperMaxSeconds); this._whisper(scene); }
  }

  _trySpawnPhantom(d, scene) {
    const room = scene.room;
    if (this.phantoms.length >= d.phantomMax || room.cleared || room.isCleared?.()) return;
    const cast = room.enemies.filter(e => !e.removed && !e.isBoss && e.defId && ENEMY_DEFS[e.defId]);
    if (cast.length === 0) return;
    const src = cast[Math.trunc(this._rng() * cast.length) % cast.length];
    const a = this._rng() * Math.PI * 2;

    const f = this._inside(room, src.cx + Math.cos(a) * 140, src.y + src.h - Math.sin(a) * 140);
    this.phantoms.push(new Phantom(ENEMY_DEFS[src.defId], f.x, f.y, d.phantomLifeBeats));
  }

  _spawnFalsePickup(scene) {
    const p = scene.player;
    if (!p) return;
    const a = this._rng() * Math.PI * 2;
    const at = this._inside(scene.room, (p.feetCx ?? p.cx) + Math.cos(a) * 220, (p.feetCy ?? p.cy) - Math.sin(a) * 220);
    const san = this._rng() < 0.5;
    const pk = new Pickup({ x: at.x - 7, y: at.y - 7, kind: san ? PickupKind.San : PickupKind.Gold, amount: san ? 8 : 10 });
    pk.fake = true;
    scene.room.pickups.push(pk);
  }

  _whisper(scene) {
    const cam = scene.camera, words = scene.words;
    if (!cam || !words) return;
    const a = cam.screenToWorld(0, 0, { x: 0, y: 0 }), b = cam.screenToWorld(cam.viewW, cam.viewH, { x: 0, y: 0 });
    const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2, w = (b.x - a.x) / 2, h = (b.y - a.y) / 2;
    const side = Math.trunc(this._rng() * 4);
    const t = this._rng() * 1.2 - 0.6;

    let x, y;
    if (side === 0) { x = cx + t * 0.5 * w; y = cy - h * 0.66; }
    else if (side === 1) { x = cx + t * w; y = cy + h * 0.72; }
    else if (side === 2) { x = cx - w * 0.62; y = cy - (t * 0.5 - 0.15) * h; }
    else { x = cx + w * 0.62; y = cy - (t * 0.5 - 0.15) * h; }
    words.spawn(x, y, WordKind.Whisper);
  }

  _inside(room, x, y) {
    const W = room?.w ?? 800, H = room?.h ?? 420;
    return { x: Math.max(ROOM_INSET, Math.min(W - ROOM_INSET, x)), y: Math.max(ROOM_INSET, Math.min(H - ROOM_INSET, y)) };
  }
}

export const madnessLies = {
  runner: null,

  get hud() { return this.runner ? this.runner.dice : null; },
};
