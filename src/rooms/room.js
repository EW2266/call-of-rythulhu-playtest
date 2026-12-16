import { USE_CHARACTER_SPRITES } from "../core/sprite.js";

export const RoomKind = Object.freeze({
  Plaza: "Plaza",
  Combat: "Combat",
  Treasure: "Treasure",
  Puzzle: "Puzzle",
  Boss: "Boss",

  Shop: "Shop",
  Altar: "Altar",
});

export class Room {
  constructor({ id, kind = RoomKind.Combat, w = 800, h = 600 } = {}) {
    this.id = id;
    this.kind = kind;
    this.w = w;
    this.h = h;
    this.walls = [];
    this.enemies = [];
    this.pickups = [];
    this.objects = [];
    this.doors = [];
    this.cleared = kind === RoomKind.Plaza || kind === RoomKind.Treasure
      || kind === RoomKind.Shop || kind === RoomKind.Altar;
    this.spawnPoint = { x: w / 2, y: h / 2 };

    this._buildBoundary();
  }

  _buildBoundary() {
    const t = 16;
    this.walls.push({ x: 0, y: 0, w: this.w, h: t });
    this.walls.push({ x: 0, y: this.h - t, w: this.w, h: t });
    this.walls.push({ x: 0, y: 0, w: t, h: this.h });
    this.walls.push({ x: this.w - t, y: 0, w: t, h: this.h });
  }

  addDoor(side, toRoomId) {

    const gap = USE_CHARACTER_SPRITES ? 120 : 64;
    const t = 16;
    let door, gapRect;

    const inset = USE_CHARACTER_SPRITES ? 56 : 32;
    if (side === "north") {
      const x = this.w / 2 - gap / 2;
      gapRect = { x, y: 0, w: gap, h: t };
      door = { x, y: 0, w: gap, h: t, toRoomId, side, spawnAt: { x: this.w / 2, y: t + inset } };
    } else if (side === "south") {
      const x = this.w / 2 - gap / 2;
      gapRect = { x, y: this.h - t, w: gap, h: t };
      door = { x, y: this.h - t, w: gap, h: t, toRoomId, side, spawnAt: { x: this.w / 2, y: this.h - t - inset } };
    } else if (side === "east") {
      const y = this.h / 2 - gap / 2;
      gapRect = { x: this.w - t, y, w: t, h: gap };
      door = { x: this.w - t, y, w: t, h: gap, toRoomId, side, spawnAt: { x: this.w - t - inset, y: this.h / 2 } };
    } else {
      const y = this.h / 2 - gap / 2;
      gapRect = { x: 0, y, w: t, h: gap };
      door = { x: 0, y, w: t, h: gap, toRoomId, side, spawnAt: { x: t + inset, y: this.h / 2 } };
    }
    this._punchHole(gapRect);
    this.doors.push(door);
    return door;
  }

  _punchHole(hole) {

    const out = [];
    for (const w of this.walls) {
      if (!rectsOverlap(w, hole)) { out.push(w); continue; }

      if (hole.y <= w.y && hole.y + hole.h >= w.y + w.h) {

        if (hole.x > w.x) out.push({ x: w.x, y: w.y, w: hole.x - w.x, h: w.h });
        if (hole.x + hole.w < w.x + w.w) out.push({ x: hole.x + hole.w, y: w.y, w: (w.x + w.w) - (hole.x + hole.w), h: w.h });
      } else {

        if (hole.y > w.y) out.push({ x: w.x, y: w.y, w: w.w, h: hole.y - w.y });
        if (hole.y + hole.h < w.y + w.h) out.push({ x: w.x, y: hole.y + hole.h, w: w.w, h: (w.y + w.h) - (hole.y + hole.h) });
      }
    }
    this.walls = out;
  }

  isCleared() {
    return this.cleared || this.enemies.every(e => e.removed);
  }

  onCleared( ) {
    this.cleared = true;
  }
}

function rectsOverlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}
