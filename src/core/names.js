import { tOr } from "./i18n.js";

export function itemName(it) {
  if (!it) return "";
  const kind = it.type === "weapon" ? "weapon" : it.type === "passive" ? "passive" : "item";
  return tOr(`${kind}.${it.id}.name`, it.name ?? it.id);
}

export function itemDesc(it) {
  if (!it) return "";
  return tOr(`item.${it.id}.desc`, it.description ?? "");
}

export function characterName(id, fallback) { return tOr(`char.${id}.name`, fallback); }
export function characterBlurb(id, fallback) { return tOr(`char.${id}.blurb`, fallback); }
