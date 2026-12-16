import { MeleeEnemy } from "../entities/enemy.js";
import { RangedEnemy } from "../entities/rangedEnemy.js";
import { BomberEnemy } from "../entities/bomberEnemy.js";
import { BrineEnemy } from "../entities/brineEnemy.js";
import { Brood } from "../entities/broodEnemy.js";
import { Boar } from "../entities/enemies/boar.js";
import { Wasp } from "../entities/enemies/wasp.js";
import { Spider } from "../entities/enemies/spider.js";
import { CultistBlade } from "../entities/enemies/cultistBlade.js";
import { Dog } from "../entities/enemies/dog.js";
import { BigBug } from "../entities/enemies/bigBug.js";
import { enemyDef } from "./runStages.js";

export const DEF_CLASSES = {
  boar: Boar, wasp: Wasp, spider: Spider, cultist_blade: CultistBlade, dog: Dog, boss_bigbug: BigBug,
};

export const NATIVE_ARCH = { melee: "melee", ranged: "ranged", bomber: "bomber", brinekin: "brine", brood: "brood" };

export function nativeEnemy(arch, x, y, s) {
  const base = { maxHp: s.maxHp, speed: s.speed, contactDamage: s.contactDamage, color: s.color, goldDrop: s.goldDrop, expDrop: s.expDrop };
  switch (arch) {
    case "ranged": return new RangedEnemy({ x, y, opts: base });
    case "bomber": return new BomberEnemy({ x, y, opts: base });
    case "brine": return new BrineEnemy({ x, y, opts: base, puddleRadius: s.puddleRadius, puddleDamage: s.puddleDamage, puddleLife: s.puddleLife });
    case "brood": return new Brood({ x, y, opts: base, broodlingCount: 3, broodlingHp: s.broodlingHp, broodlingDamage: s.broodlingDamage, broodlingExp: s.broodlingExp });
    default: return new MeleeEnemy({ x, y, opts: base });
  }
}

export function makeEnemy(id, fx, fy, stats, classes = DEF_CLASSES) {
  const def = enemyDef(id);
  if (!def) return null;
  const Cls = classes[id];
  let e;
  if (Cls) e = new Cls({ x: fx - def.sizePx / 2, y: fy - def.sizePx, def, stats });
  else if (NATIVE_ARCH[id]) {
    e = nativeEnemy(NATIVE_ARCH[id], 0, 0, stats);
    e.x = fx - e.w / 2; e.y = fy - e.h;
  } else return null;
  e.defId = id;
  return e;
}
