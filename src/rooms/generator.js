import { Room, RoomKind } from "./room.js";
import { createPlaza } from "./plaza.js";
import { ROOM_W, ROOM_H } from "./stage.js";
import { MeleeEnemy } from "../entities/enemy.js";
import { RangedEnemy } from "../entities/rangedEnemy.js";
import { BomberEnemy } from "../entities/bomberEnemy.js";
import { BrineEnemy } from "../entities/brineEnemy.js";
import { Brood } from "../entities/broodEnemy.js";
import { Boss } from "../entities/boss.js";
import { Chest } from "../entities/chest.js";
import { Altar } from "../entities/altar.js";
import { ShopKeeper } from "../entities/shopkeeper.js";
import { DroppedWeapon } from "../entities/droppedWeapon.js";
import { Pickup, PickupKind } from "../entities/pickup.js";
import { getItem, inventoryEntry, TREASURE_ITEM_POOL } from "../data/items.js";
import { Obstacle, WallObstacle, OBSTACLE_SIZE } from "../entities/obstacle.js";
import { pickLayout, GRID_COLS, GRID_ROWS } from "./layouts.js";
import { aabbOverlap } from "../core/collision.js";

const DIRS = Object.freeze({
  east:  [1, 0],
  west:  [-1, 0],
  north: [0, -1],
  south: [0, 1],
});
const OPPOSITE = Object.freeze({ east: "west", west: "east", north: "south", south: "north" });
const SIDES = Object.freeze(["north", "south", "east", "west"]);

export const ALTAR_CHANCE = 0.5;

const ITEM_SPOTS = Object.freeze([
  [400, 120], [400, 305], [270, 210], [530, 210], [240, 120], [560, 120], [240, 305], [560, 305],
]);

const MAX_DRIFT = 1;

function hashStr(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class RunMap {
  constructor(seed = Date.now()) {
    this.seed = seed;
    this.descriptors = [];
    this.rooms = new Map();
    this.currentId = "plaza";

    this.startWeapons = [];

    this._rand = this._rng();
    this._build();
  }

  _roomRand(id) {
    return mulberry32(hashStr(`${this.seed}:${id}`));
  }

  _rng() {

    let s = this.seed;
    return () => {
      s = (s * 1664525 + 1013904223) | 0;
      return ((s >>> 0) % 10000) / 10000;
    };
  }

  _build() {
    const rand = this._rand;
    const cells = new Map();
    const key = (gx, gy) => `${gx},${gy}`;
    const counters = { [RoomKind.Combat]: 0, [RoomKind.Treasure]: 0 };
    const place = (kind, params, gx, gy) => {
      const id = kind === RoomKind.Plaza ? "plaza"
        : kind === RoomKind.Boss ? "boss"
        : `${kind === RoomKind.Combat ? "c" : "t"}${++counters[kind]}`;
      const d = { id, kind, params, neighbors: {}, gx, gy };
      cells.set(key(gx, gy), d);
      this.descriptors.push(d);
      return d;
    };
    const connect = (a, b, side) => {
      a.neighbors[side] = b.id;
      b.neighbors[OPPOSITE[side]] = a.id;
    };

    const MAIN = [
      { kind: RoomKind.Combat,   params: { enemies: 2, difficulty: 1 } },
      { kind: RoomKind.Combat,   params: { enemies: 3, difficulty: 1 } },
      { kind: RoomKind.Treasure, params: { gold: 30 } },
      { kind: RoomKind.Combat,   params: { enemies: 3, difficulty: 2 } },
      { kind: RoomKind.Combat,   params: { enemies: 4, difficulty: 2 } },
      { kind: RoomKind.Combat,   params: { enemies: 4, difficulty: 2 } },
      { kind: RoomKind.Treasure, params: { gold: 50 } },
      { kind: RoomKind.Combat,   params: { enemies: 5, difficulty: 3 } },
      { kind: RoomKind.Combat,   params: { enemies: 5, difficulty: 3 } },
      { kind: RoomKind.Boss,     params: {} },
    ];

    const STEP_POOL = ["east", "east", "east", "north", "south"];
    const freeSide = (gx, gy) => {
      const start = Math.floor(rand() * STEP_POOL.length);
      for (let i = 0; i < STEP_POOL.length; i++) {
        const side = STEP_POOL[(start + i) % STEP_POOL.length];
        const [dx, dy] = DIRS[side];
        const ny = gy + dy;
        if (Math.abs(ny) > MAX_DRIFT) continue;
        if (cells.has(key(gx + dx, ny))) continue;
        return side;
      }
      return null;
    };

    let prev = place(RoomKind.Plaza, {}, 0, 0);
    const mainPath = [prev];

    const slots = [];
    let lastFight = { enemies: 2, difficulty: 1 };
    for (const step of MAIN) {
      const side = freeSide(prev.gx, prev.gy);
      let node;
      if (side) {
        const [dx, dy] = DIRS[side];
        node = place(step.kind, step.params, prev.gx + dx, prev.gy + dy);
        connect(prev, node, side);
      } else {

        let gx = prev.gx + 1;
        while (cells.has(key(gx, prev.gy))) gx++;
        node = place(step.kind, step.params, gx, prev.gy);
        connect(prev, node, "east");
      }
      mainPath.push(node);
      prev = node;
      if (step.kind === RoomKind.Combat) lastFight = { enemies: step.params.enemies, difficulty: step.params.difficulty };
      else if (step.kind === RoomKind.Treasure) slots.push({ d: node, ...lastFight });
    }

    const BRANCHES = [
      { kind: RoomKind.Treasure, params: { gold: 40 } },
      { kind: RoomKind.Combat,   params: { enemies: 4, difficulty: 2 } },
      { kind: RoomKind.Treasure, params: { gold: 25 } },
    ];
    const hosts = mainPath.slice(1, -1);
    const branchFight = { ...BRANCHES.find(b => b.kind === RoomKind.Combat).params };
    for (const branch of BRANCHES) {
      for (let attempt = 0; attempt < 8; attempt++) {
        const host = hosts[Math.floor(rand() * hosts.length)];
        if (!host) break;
        const side = freeSide(host.gx, host.gy);
        if (!side) continue;
        const [dx, dy] = DIRS[side];
        const node = place(branch.kind, branch.params, host.gx + dx, host.gy + dy);
        connect(host, node, side);
        if (branch.kind === RoomKind.Treasure) slots.push({ d: node, ...branchFight });
        break;
      }
    }

    this._assignSpecialRooms(slots);
  }

  _assignSpecialRooms(slots) {
    const rand = this._roomRand("rooms:kinds");
    for (let i = slots.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [slots[i], slots[j]] = [slots[j], slots[i]];
    }
    const altar = rand() < ALTAR_CHANCE;
    for (let i = 0; i < slots.length; i++) {
      const { d, enemies, difficulty } = slots[i];
      if (i === 0) continue;
      if (i === 1) { d.kind = RoomKind.Shop; d.params = {}; continue; }
      if (i === 2 && altar) { d.kind = RoomKind.Altar; d.params = {}; continue; }
      d.kind = RoomKind.Combat;
      d.params = { enemies, difficulty };
    }
  }

  pickStartWeapons(pool, exclude, count = 3) {
    const left = [...new Set(pool.filter(id => id && id !== exclude))];
    const rand = this._roomRand("plaza:weapons");
    for (let i = left.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [left[i], left[j]] = [left[j], left[i]];
    }
    return left.slice(0, count);
  }

  getDescriptor(id) {
    return this.descriptors.find(d => d.id === id);
  }

  getRoom(id) {
    if (this.rooms.has(id)) return this.rooms.get(id);
    const desc = this.getDescriptor(id);
    if (!desc) return null;
    const room = this._buildRoom(desc);
    this.rooms.set(id, room);
    return room;
  }

  _buildRoom(desc) {
    if (desc.kind === RoomKind.Plaza) {
      const r = createPlaza({ id: desc.id, startWeapons: this.startWeapons });
      this._wireDoors(r, desc);
      return r;
    }
    if (desc.kind === RoomKind.Shop || desc.kind === RoomKind.Altar) {
      const r = this._buildKeeperRoom(desc);
      this._wireDoors(r, desc);
      return r;
    }
    const r = new Room({ id: desc.id, kind: desc.kind, w: ROOM_W, h: ROOM_H });
    const rand = this._roomRand(desc.id);
    if (desc.kind === RoomKind.Combat) {
      const count = desc.params?.enemies ?? 2;
      const diff = desc.params?.difficulty ?? 1;
      const archetypes = desc.params?.archetypes ?? this._archetypesForDifficulty(diff);
      const layout = pickLayout(RoomKind.Combat, diff, rand);
      this._stampObstacles(r, layout);

      const slots = (layout?.spawns ?? []).slice(0, Math.max(1, count));
      let freeIdx = 0;
      for (const slot of slots) {
        const arch = slot.arch ?? archetypes[freeIdx++ % archetypes.length];
        const e = this._spawnEnemy(arch, { x: slot.u * r.w, y: slot.v * r.h }, diff);

        e.x -= e.w / 2;
        e.y -= e.h / 2;
        r.enemies.push(e);
      }
      r.layoutId = layout?.id ?? null;
    } else if (desc.kind === RoomKind.Treasure) {
      const layout = pickLayout(RoomKind.Treasure, desc.params?.difficulty ?? 1, rand);
      this._stampObstacles(r, layout);
      r.layoutId = layout?.id ?? null;
      r.objects.push(new Chest({
        x: r.w / 2 - 20, y: r.h / 2 - 14,
        gold: desc.params?.gold ?? 20,
        item: inventoryEntry("blood_vial", 2),
      }));
      this._addTreasureItem(r, desc.id);
    } else if (desc.kind === RoomKind.Boss) {

      const boss = new Boss({ x: r.w / 2, y: r.h / 2, name: "Velgrim", opts: { maxHp: 240 } });
      boss.x -= boss.w / 2;
      boss.y -= boss.h / 2;
      r.enemies.push(boss);
      r.spawnPoint = { x: 100, y: r.h / 2 };
      const layout = pickLayout(RoomKind.Boss, desc.params?.difficulty ?? 1, rand);
      this._stampObstacles(r, layout);
      r.layoutId = layout?.id ?? null;
    }
    this._wireDoors(r, desc);
    this._unstickEnemies(r);
    return r;
  }

  _buildKeeperRoom(desc) {
    const r = new Room({ id: desc.id, kind: desc.kind, w: ROOM_W, h: ROOM_H });
    r.cleared = true;
    r.objects.push(desc.kind === RoomKind.Shop
      ? new ShopKeeper({ x: 360, y: 100 })
      : new Altar({ x: 372, y: 112 }));
    r.objects.push(new Chest({ x: 380, y: 260, gold: 25, intThreshold: 13, item: inventoryEntry("blood_vial", 2) }));
    r.layoutId = null;
    return r;
  }

  _addTreasureItem(r, roomId) {
    const pool = TREASURE_ITEM_POOL;
    if (!pool.length) return;
    const rand = this._roomRand(`${roomId}:item`);
    const id = pool[Math.floor(rand() * pool.length)];
    const SIZE = 28, CLEAR = 18;
    for (const [x, y] of ITEM_SPOTS) {
      const spot = { x: x - SIZE / 2 - CLEAR, y: y - SIZE / 2 - CLEAR, w: SIZE + CLEAR * 2, h: SIZE + CLEAR * 2 };
      const blocked = r.objects.some(o => {
        if (o instanceof DroppedWeapon) return false;
        const box = o instanceof Obstacle ? o.solidRect : o.rect;
        return aabbOverlap(box, spot);
      });
      if (blocked) continue;
      const info = getItem(id);
      r.pickups.push(info.type === "stat"
        ? new Pickup({ x, y, kind: PickupKind.Stat, attribute: info.raises, prize: id })
        : new Pickup({ x, y, kind: PickupKind.Item, item: inventoryEntry(id, 1), prize: id }));
      return;
    }
  }

  _unstickEnemies(room) {
    const solids = room.objects
      .filter(o => o.solid)
      .map(o => (o instanceof WallObstacle ? o.rect : (o.solidRect ?? o.rect)));
    if (!solids.length) return;
    const feetOf = (e, x, y) => {
      const f = e.feet;
      return f ? { x: x + f.ox, y: y + f.oy, w: f.w, h: f.h } : { x, y, w: e.w, h: e.h };
    };
    const blocked = (e, x, y) => solids.some(s2 => aabbOverlap(feetOf(e, x, y), s2));
    for (const e of room.enemies) {
      if (!blocked(e, e.x, e.y)) continue;

      let placed = false;
      outer:
      for (let radius = 24; radius <= 320 && !placed; radius += 24) {
        for (let a = 0; a < 12; a++) {
          const ang = (a / 12) * Math.PI * 2;
          const x = Math.max(16, Math.min(room.w - e.w - 16, e.x + Math.cos(ang) * radius));
          const y = Math.max(16, Math.min(room.h - e.h - 16, e.y + Math.sin(ang) * radius));
          if (!blocked(e, x, y)) { e.x = x; e.y = y; placed = true; break outer; }
        }
      }
    }
  }

  _stampObstacles(r, layout) {
    for (const o of layout?.obstacles ?? []) {
      r.objects.push(new Obstacle({
        x: o.u * r.w - OBSTACLE_SIZE / 2,
        y: o.v * r.h - OBSTACLE_SIZE / 2,
        variant: o.variant ?? -1,
      }));
    }
    if (layout?.walls?.length) {
      const cw = r.w / GRID_COLS, ch = r.h / GRID_ROWS;
      for (let row = 0; row < Math.min(layout.walls.length, GRID_ROWS); row++) {
        const line = layout.walls[row] ?? "";
        for (let col = 0; col < Math.min(line.length, GRID_COLS); col++) {
          if (line[col] !== "#") continue;
          r.objects.push(new WallObstacle({
            x: col * cw, y: row * ch, w: cw, h: ch, col, row,
          }));
        }
      }
      this._refreshWallMasks(r);

      const ch2 = r.h / GRID_ROWS;
      const BODY = 84;
      const walls2 = r.objects.filter(o => o instanceof WallObstacle);
      const bodyBlocked = (cx, cy) => walls2.some(o => {
        const sr = o.solidRect;
        return cx - BODY / 2 < sr.x + sr.w && cx + BODY / 2 > sr.x &&
               cy - BODY / 2 < sr.y + sr.h && cy + BODY / 2 > sr.y;
      });
      if (bodyBlocked(r.spawnPoint.x, r.spawnPoint.y)) {
        for (const dy of [1, 2, -1, -2, 3, -3]) {
          const y = r.spawnPoint.y + dy * ch2;
          if (y < BODY / 2 || y > r.h - BODY / 2) continue;
          if (!bodyBlocked(r.spawnPoint.x, y)) { r.spawnPoint = { x: r.spawnPoint.x, y }; break; }
        }
      }
    }
  }

  _refreshWallMasks(room) {
    const cells = new Set();
    for (const o of room.objects) {
      if (o instanceof WallObstacle) cells.add(`${o.col},${o.row}`);
    }
    for (const o of room.objects) {
      if (!(o instanceof WallObstacle)) continue;
      o.neighbors = {
        n: cells.has(`${o.col},${o.row - 1}`),
        s: cells.has(`${o.col},${o.row + 1}`),
        e: cells.has(`${o.col + 1},${o.row}`),
        w: cells.has(`${o.col - 1},${o.row}`),
      };
    }
  }

  _archetypesForDifficulty(diff) {
    if (diff >= 2) return ["melee", "ranged", "bomber", "brine", "brood"];
    return ["melee", "brine", "ranged", "brood"];
  }

  _spawnEnemy(arch, p, diff) {
    if (arch === "ranged") {
      return new RangedEnemy({ x: p.x, y: p.y, opts: { maxHp: 12 + diff * 4 } });
    }
    if (arch === "bomber") {
      return new BomberEnemy({ x: p.x, y: p.y, opts: { maxHp: 10 + diff * 3 } });
    }
    if (arch === "brine") {
      return new BrineEnemy({
        x: p.x, y: p.y,
        opts: { maxHp: 14 + diff * 5 },
        puddleRadius: 50 + diff * 6,
        puddleDamage: 2 + diff,
        puddleLife: 5 + diff * 0.5,
      });
    }
    if (arch === "brood") {
      return new Brood({
        x: p.x, y: p.y,
        opts: { maxHp: 38 + diff * 10, contactDamage: 4 + diff, expDrop: 12 + diff * 2 },
        broodlingCount: 3,
        broodlingHp: 6 + diff * 2,
        broodlingDamage: 2 + diff,
        broodlingExp: 2 + diff,
      });
    }
    return new MeleeEnemy({
      x: p.x, y: p.y,
      opts: {
        maxHp: 16 + diff * 6,
        speed: 90 + diff * 8,
        contactDamage: 4 + diff * 2,
        color: diff >= 2 ? "#a01a1a" : "#c33",
        goldDrop: 1 + diff,
        expDrop: 6 + diff * 2,
      },
    });
  }

  _wireDoors(room, desc) {
    for (const side of SIDES) {
      const toId = desc.neighbors[side];
      if (!toId) continue;
      const door = room.addDoor(side, toId);

      door.toKind = this.getDescriptor(toId)?.kind ?? RoomKind.Combat;
    }
    this._clearDoorLanes(room);
  }

  _clearDoorLanes(room) {
    const DEPTH = 130, PAD = 12;
    const lanes = room.doors.map((d) => {
      const rect = d.side === "north" ? { x: d.x - PAD, y: 0, w: d.w + PAD * 2, h: DEPTH }
        : d.side === "south" ? { x: d.x - PAD, y: room.h - DEPTH, w: d.w + PAD * 2, h: DEPTH }
        : d.side === "west"  ? { x: 0, y: d.y - PAD, w: DEPTH, h: d.h + PAD * 2 }
        : { x: room.w - DEPTH, y: d.y - PAD, w: DEPTH, h: d.h + PAD * 2 };
      return { side: d.side, rect };
    });
    if (!lanes.length) return;

    const hit = (e) => lanes.find(l => aabbOverlap({ x: e.x, y: e.y, w: e.w, h: e.h }, l.rect));

    room.objects = room.objects.filter(o => !(o instanceof Obstacle && hit(o)));

    const shove = (e) => {
      for (let i = 0; i < 24; i++) {
        const lane = hit(e);
        if (!lane) break;
        if (lane.side === "north") e.y += 24;
        else if (lane.side === "south") e.y -= 24;
        else if (lane.side === "west") e.x += 24;
        else e.x -= 24;
        e.x = Math.max(0, Math.min(room.w - e.w, e.x));
        e.y = Math.max(0, Math.min(room.h - e.h, e.y));
      }
    };

    for (const o of room.objects) {
      if (o.w && o.h && !(o instanceof WallObstacle) && !(o instanceof DroppedWeapon)) shove(o);
    }
    for (const e of room.enemies) shove(e);
    this._refreshWallMasks(room);
  }
}
