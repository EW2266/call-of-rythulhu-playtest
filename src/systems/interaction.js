import { distance } from "../core/collision.js";

export function findClosestInteractable(player, objects, key = "e") {
  let best = null;
  for (const o of objects) {
    if (!o || typeof o.inRangeOf !== "function") continue;
    if (o.removed) continue;
    if (typeof o.isAvailable === "function" && !o.isAvailable()) continue;
    if (o.interactionKey !== key) continue;
    if (!o.inRangeOf(player)) continue;
    const d = distance({ x: player.cx, y: player.cy }, { x: o.cx, y: o.cy });
    if (!best || d < best.dist) best = { obj: o, dist: d };
  }
  return best;
}

export function findAnyInRange(player, objects) {
  const out = [];
  for (const o of objects) {
    if (!o || typeof o.inRangeOf !== "function") continue;
    if (o.removed) continue;
    if (typeof o.isAvailable === "function" && !o.isAvailable()) continue;
    if (!o.inRangeOf(player)) continue;
    out.push(o);
  }
  return out;
}
