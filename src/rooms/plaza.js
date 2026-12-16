import { Room, RoomKind } from "./room.js";
import { ROOM_W, ROOM_H } from "./stage.js";
import { Chest } from "../entities/chest.js";
import { DroppedWeapon } from "../entities/droppedWeapon.js";
import { inventoryEntry } from "../data/items.js";

export const START_WEAPON_SPOTS = Object.freeze([[220, 105], [400, 105], [580, 105]]);

export function createPlaza({ id = "plaza", startWeapons = [] } = {}) {

  const room = new Room({ id, kind: RoomKind.Plaza, w: ROOM_W, h: ROOM_H });
  room.cleared = true;

  room.objects.push(new Chest({
    x: 384, y: 246,
    intThreshold: 5,
    gold: 30,
    item: inventoryEntry("blood_vial", 2),
  }));

  for (let i = 0; i < startWeapons.length && i < START_WEAPON_SPOTS.length; i++) {
    const [x, y] = START_WEAPON_SPOTS[i];
    room.objects.push(new DroppedWeapon({ x, y, weaponId: startWeapons[i] }));
  }

  room.spawnPoint = { x: 400, y: 344 };
  return room;
}
