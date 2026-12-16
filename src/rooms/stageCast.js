import { MeleeEnemy } from "../entities/enemy.js";
import { RangedEnemy } from "../entities/rangedEnemy.js";
import { BomberEnemy } from "../entities/bomberEnemy.js";
import { BrineEnemy } from "../entities/brineEnemy.js";
import { Brood } from "../entities/broodEnemy.js";
import { Boss } from "../entities/boss.js";
import { CircleBoss } from "../entities/enemies/circleBoss.js";
import { RoomKind } from "./room.js";
import { rosterEnemy, enemyDef, scaledStats } from "./runStages.js";
import { DEF_CLASSES, nativeEnemy } from "./enemyFactory.js";

export const ENEMY_CLASSES = { ...DEF_CLASSES, boss_circle: CircleBoss };

export const NATIVE_DEF = {
  melee: "melee", ranged: "ranged", bomber: "bomber", brine: "brinekin", brood: "brood", boss: "boss_velgrim",
};

export function archetypeOf(e) {
  if (e instanceof Boss) return "boss";
  if (e instanceof Brood) return "brood";
  if (e instanceof BrineEnemy) return "brine";
  if (e instanceof BomberEnemy) return "bomber";
  if (e instanceof RangedEnemy) return "ranged";
  if (e instanceof MeleeEnemy) return "melee";
  return null;
}

export function castEnemy(e, arch, diff, stage, room = null) {
  const offset = stage?.difficultyOffset ?? 0;
  const id = rosterEnemy(stage, arch) ?? NATIVE_DEF[arch];
  const fx = e.x + e.w / 2, fy = e.y + e.h;
  const Cls = ENEMY_CLASSES[id];
  const def = enemyDef(id);
  if (Cls && def) {
    const stats = scaledStats(def, arch === "boss" ? 0 : diff + offset);
    const n = new Cls({ x: fx - def.sizePx / 2, y: fy - def.sizePx, def, stats, room });
    return { enemy: n, defId: id };
  }

  if (arch === "boss" || offset === 0 || !def) return { enemy: e, defId: id };
  const n = nativeEnemy(arch, 0, 0, scaledStats(def, diff + offset));
  n.x = fx - n.w / 2; n.y = fy - n.h;
  return { enemy: n, defId: id };
}

export function castRoom(room, desc, stage) {
  if (!room || room._cast || !stage) return room;
  room._cast = stage.id;
  if (room.kind !== RoomKind.Combat && room.kind !== RoomKind.Boss) return room;
  const diff = desc?.params?.difficulty > 0 ? desc.params.difficulty : 1;
  const cast = [];
  for (const e of room.enemies) {
    const arch = archetypeOf(e);
    if (!arch) { cast.push(e); continue; }
    const c = castEnemy(e, arch, diff, stage, room);
    c.enemy.arch = arch;
    c.enemy.defId = c.defId;
    cast.push(c.enemy);
    for (const p of c.enemy.parts ?? []) cast.push(p);
  }
  room.enemies = cast;
  return room;
}
