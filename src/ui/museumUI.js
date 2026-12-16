import { ui } from "./uiManager.js";
import { t, tOr } from "../core/i18n.js";
import { listWeaponIds, getWeaponDef, createWeapon, renderHeldWeapon, weaponName } from "../weapons/weapon.js";
import { PASSIVE_DEFS } from "../systems/passives.js";
import { MuseumDemo, PASSIVES_WITH_DEMO } from "./museumDemo.js";
import { drawSprite, hasSprite, loadSpriteGroup } from "../core/sprite.js";
import { STAGES, rosterEnemy, enemyDef } from "../rooms/runStages.js";
import { drawPanel as kitPanel, drawButton as kitButton, drawPaperSwatch, SWATCH_COLORS, INK, INK_SOFT, INK_SEL } from "./uiKit.js";
import { OVERLAY_BOARDS, MUSEUM_TITLE_X, MUSEUM_HELP_BASELINE } from "./overlayBoards.js";
import { wrapLines, wrapClamp } from "./textWrap.js";

const ITEM_SPRITE_KEY = {
  blood_vial:   "item_blood_vial",
  eyeball:      "item_eyeball",
  rotten_meat:  "item_rotten_meat",
  brain:        "item_brain",
  heart:        "item_heart",
  toes:         "item_toes",
  witchs_heart:    "passive_witchs_heart",
  sanity_sigil:    "passive_sanity_sigil",
  cthonic_bell:    "passive_cthonic_bell",
  whispering_bone: "passive_whispering_bone",
  veil_of_rlyeh:   "passive_veil_of_rlyeh",
  phylactery:      "passive_phylactery",
  scholars_lens:   "passive_scholars_lens",
  pulse_pendant:   "passive_pulse_pendant",
};

const CONSUMABLES = [
  { id: "blood_vial", name: "Blood Vial",  description: "Restores 15 HP. The colour is wrong.", icon: { color: "#ff4455", letter: "❤" } },
  { id: "eyeball",    name: "Eyeball",     description: "Restores 15 Sanity. Don't ask whose.",  icon: { color: "#a26cf2", letter: "◉" } },
];

const STAT_BOOSTERS = [
  { id: "rotten_meat", name: "Rotten Meat", description: "Permanent +1 Strength. Eat it raw.",     icon: { color: "#7a3a3a", letter: "▢" } },
  { id: "brain",       name: "Brain",       description: "Permanent +1 Intelligence. Still warm.", icon: { color: "#c885aa", letter: "◍" } },
  { id: "heart",       name: "Heart",       description: "Permanent +1 Courage. Beats once.",      icon: { color: "#ff5577", letter: "♡" } },
  { id: "toes",        name: "Toes",        description: "Permanent +1 Dexterity. Ten of them.",   icon: { color: "#daa055", letter: "⌘" } },
];

const TABS = ["weapons", "passives", "consumables", "stat", "bestiary"];

export const PROTOTYPES = ["melee", "bomber", "brinekin"];
const BOSS_CLASSES = /^(BossDef|BigBugDef|CircleDef)$/;

export function enemyName(d) {
  if (!d) return "";
  return BOSS_CLASSES.test(d._class) ? tOr(`boss.${d.id}.name`, d.displayName) : tOr(`enemy.${d.id}.name`, d.displayName);
}

export function bestiaryItems() {
  const list = [], seen = new Set();
  const add = (id, shelf) => {
    const d = enemyDef(id);
    if (!d || seen.has(id)) return;
    seen.add(id);
    list.push({ id, kind: "enemy", name: enemyName(d), desc: tOr(`museum.enemy.${id}`, ""), enemy: d, shelf });
    if (d._class === "CircleDef" && d.next) add(d.next, shelf);
  };
  for (const st of STAGES) {
    const shelf = tOr(st.nameKey, st.id).toUpperCase();
    for (const r of st.roster) if (r.arch !== "boss") add(r.enemy, shelf);
    add(rosterEnemy(st, "boss"), shelf);
  }
  for (const id of PROTOTYPES) add(id, t("museum.shelf.prototypes"));
  return list;
}

export function enemySpriteKey(d) {
  if (!d) return null;
  if (d.sprite) return d.sprite;
  return d._class === "CircleDef" ? enemyDef(d.ringCultist)?.sprite ?? null : null;
}

export function enemyStatLines(d) {
  const lines = [`${t("museum.detail.hp")}: ${Math.round(d.maxHp)}`];
  if (d.speed > 0) lines.push(`${t("museum.detail.speed")}: ${Math.round(d.speed)}`);
  if (d.contactDamage > 0) lines.push(`${t("museum.detail.contact")}: ${d.contactDamage}`);
  if (BOSS_CLASSES.test(d._class) && d.title) lines.unshift(tOr(`boss.${d.id}.title`, d.title));
  return lines;
}

function labelOf(item) { return item.shelf ?? t(`museum.kind.${item.kind}`); }

export function showMuseum() {
  ui.push(new MuseumOverlay());
}

class MuseumOverlay {
  constructor() {
    this.captureInput = true;
    this.finished = false;
    this.tab = "weapons";
    this.scroll = 0;

    this.selected = -1;
    this._cards = [];
    this._tabRects = [];
    this._closeBtn = null;

    this.boxW = 880;
    this.boxH = 500;
    this.boxX = (960 - this.boxW) / 2;
    this.boxY = (540 - this.boxH) / 2;
    this.gridX = this.boxX + 24;
    this.gridY = this.boxY + 88;
    this.gridW = this.boxW - 48 - 14;
    this.gridH = this.boxH - 88 - 36;
    this.cols = 3;
    this.cardW = Math.floor((this.gridW - (this.cols - 1) * 14) / this.cols);
    this.cardH = 92;
    this.rowGap = 14;
  }

  _items() {
    if (this.tab === "weapons") {
      return listWeaponIds().map(id => ({
        id, kind: "weapon",
        name: weaponName(id),
        def: getWeaponDef(id),
      }));
    }
    if (this.tab === "passives") {
      return Object.entries(PASSIVE_DEFS).map(([id, def]) => ({
        id, kind: "passive", name: def.name, def,
      }));
    }
    if (this.tab === "consumables") {
      return CONSUMABLES.map(c => ({ id: c.id, kind: "consumable", name: tOr(`item.${c.id}.name`, c.name), desc: tOr(`museum.blurb.${c.id}`, c.description), def: c }));
    }
    if (this.tab === "bestiary") {

      if (!this._bestiaryArt) { this._bestiaryArt = true; loadSpriteGroup("stage1"); loadSpriteGroup("stage2"); }
      return this._bestiary ?? (this._bestiary = bestiaryItems());
    }
    return STAT_BOOSTERS.map(s => ({ id: s.id, kind: "stat", name: tOr(`item.${s.id}.name`, s.name), desc: tOr(`museum.blurb.${s.id}`, s.description), def: s }));
  }

  _maxScroll() {
    const items = this._items();
    const rows = Math.ceil(items.length / this.cols);
    const totalH = rows * (this.cardH + this.rowGap) - this.rowGap;
    return Math.max(0, totalH - this.gridH);
  }

  onKey(key) {
    if (key === "escape") { this.finished = true; return true; }
    if (key === "arrowleft" || key === "left" || key === "a") this._switchTab(-1);
    else if (key === "arrowright" || key === "right" || key === "d") this._switchTab(1);

    else if (key === "arrowdown" || key === "down" || key === "s") this._select(this.selected < 0 ? 0 : this.selected + 1);
    else if (key === "arrowup" || key === "up" || key === "w") this._select(this.selected < 0 ? 0 : this.selected - 1);
    else if ((key === "enter" || key === "space") && this.selected >= 0) {
      const item = this._items()[this.selected];
      if (item) showDetail(item);
    }
    else if (key === "pagedown") this.scroll = Math.min(this._maxScroll(), this.scroll + this.gridH);
    else if (key === "pageup")   this.scroll = Math.max(0, this.scroll - this.gridH);
    else if (key === "home")     this.scroll = 0;
    else if (key === "end")      this.scroll = this._maxScroll();
    return true;
  }

  onClick(x, y) {

    if (this._closeBtn && pointInside(x, y, this._closeBtn)) { this.finished = true; return true; }

    for (let i = 0; i < this._tabRects.length; i++) {
      if (pointInside(x, y, this._tabRects[i])) {
        this.tab = TABS[i];
        this.scroll = 0;
        this.selected = -1;
        return true;
      }
    }

    if (y >= this.gridY && y <= this.gridY + this.gridH) {
      for (const c of this._cards) {
        if (pointInside(x, y, c.rect)) {
          this.selected = this._items().findIndex(it => it.id === c.item.id);
          showDetail(c.item);
          return true;
        }
      }
    }
    return true;
  }

  onWheel(deltaY) {
    this.scroll = Math.max(0, Math.min(this._maxScroll(), this.scroll + deltaY * 0.6));
    return true;
  }

  _switchTab(dir) {
    const i = TABS.indexOf(this.tab);
    this.tab = TABS[(i + dir + TABS.length) % TABS.length];
    this.scroll = 0;
    this.selected = -1;
  }

  _select(i) {
    const n = this._items().length;
    if (!n) return;
    this.selected = Math.max(0, Math.min(n - 1, i));

    const top = Math.floor(this.selected / this.cols) * (this.cardH + this.rowGap);
    const bottom = top + this.cardH;
    if (top < this.scroll) this.scroll = top;
    else if (bottom > this.scroll + this.gridH) this.scroll = bottom - this.gridH;
    this.scroll = Math.max(0, Math.min(this._maxScroll(), this.scroll));
  }

  update( ) {}

  render(ctx) {

    ctx.fillStyle = "rgba(0,0,0,0.78)";
    ctx.fillRect(0, 0, 960, 540);

    const B = OVERLAY_BOARDS.museum;
    kitPanel(ctx, B.x, B.y, B.w, B.h, "card", B.seed);

    ctx.fillStyle = INK_SEL;
    ctx.font = "bold 20px 'COR Marker', monospace";
    ctx.textAlign = "left";
    ctx.fillText(t("museum.title"), MUSEUM_TITLE_X, this.boxY + 30);

    this._closeBtn = { x: this.boxX + this.boxW - 80, y: this.boxY + 14, w: 64, h: 24 };
    drawButton(ctx, this._closeBtn, t("museum.detail.close"));

    this._tabRects = [];
    const tabY = this.boxY + 52;
    let tabX = this.boxX + 20;
    for (let i = 0; i < TABS.length; i++) {
      const tabId = TABS[i];
      const label = t(`museum.tab.${tabId}`);
      ctx.font = "13px 'COR Marker', monospace";
      const w = Math.max(70, ctx.measureText(label).width + 20);
      const r = { x: tabX, y: tabY, w, h: 26 };
      this._tabRects.push(r);
      const active = tabId === this.tab;
      kitButton(ctx, r.x, r.y, r.w, r.h, active);
      ctx.fillStyle = active ? INK_SEL : INK;
      ctx.font = active ? "bold 13px 'COR Marker', monospace" : "13px 'COR Marker', monospace";
      ctx.textAlign = "center";
      ctx.fillText(label, r.x + r.w / 2, r.y + 17);
      tabX += r.w + 8;
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(this.gridX, this.gridY, this.gridW, this.gridH);
    ctx.clip();

    const items = this._items();
    this._cards = [];
    for (let i = 0; i < items.length; i++) {
      const col = i % this.cols;
      const row = Math.floor(i / this.cols);
      const cardX = this.gridX + col * (this.cardW + 14);
      const cardY = this.gridY + row * (this.cardH + this.rowGap) - this.scroll;
      if (cardY + this.cardH < this.gridY || cardY > this.gridY + this.gridH) continue;
      const rect = { x: cardX, y: cardY, w: this.cardW, h: this.cardH };
      this._cards.push({ rect, item: items[i] });
      drawCard(ctx, rect, items[i]);
      if (i === this.selected) {

        ctx.fillStyle = "rgba(255, 209, 102, 0.22)";
        ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
        ctx.strokeStyle = INK_SEL;
        ctx.lineWidth = 2;
        ctx.strokeRect(rect.x + 1, rect.y + 1, rect.w - 2, rect.h - 2);
      }
    }
    ctx.restore();

    const ms = this._maxScroll();
    if (ms > 0) {
      const trackX = this.boxX + this.boxW - 24;
      const trackY = this.gridY;
      const trackH = this.gridH;
      ctx.fillStyle = "rgba(0,0,0,0.12)";
      ctx.fillRect(trackX, trackY, 6, trackH);
      const thumbH = Math.max(20, trackH * (this.gridH / (this.gridH + ms)));
      const thumbY = trackY + (trackH - thumbH) * (this.scroll / ms);
      ctx.fillStyle = "rgba(36, 21, 5, 0.55)";
      ctx.fillRect(trackX, thumbY, 6, thumbH);
    }

    ctx.fillStyle = INK_SOFT;
    ctx.font = "11px 'COR Marker', monospace";
    ctx.textAlign = "center";
    ctx.fillText(t("museum.help"), 480, MUSEUM_HELP_BASELINE);
  }
}

function drawCard(ctx, r, item) {

  kitPanel(ctx, r.x, r.y, r.w, r.h, "paper");

  const iconCx = r.x + 34;
  const iconCy = r.y + r.h / 2;
  const [fill, edge] = SWATCH_COLORS[item.kind] ?? SWATCH_COLORS.default;
  let seed = 0;
  for (let i = 0; i < item.id.length; i++) seed = (seed * 31 + item.id.charCodeAt(i)) % 977;
  drawPaperSwatch(ctx, iconCx, iconCy, 52, 50, fill, edge, seed + 1);
  drawItemIcon(ctx, item, iconCx, iconCy);

  ctx.fillStyle = INK;
  ctx.font = "bold 13px 'COR Marker', monospace";
  ctx.textAlign = "left";
  ctx.fillText(item.name, r.x + 70, r.y + 26);

  ctx.fillStyle = INK_SOFT;
  ctx.font = "bold 10px 'COR Marker', monospace";
  ctx.fillText(labelOf(item), r.x + 70, r.y + 42);

  if (item.desc ?? item.def?.description) {
    ctx.fillStyle = INK_SOFT;
    ctx.font = "11px 'COR Marker', monospace";
    truncateText(ctx, item.desc ?? item.def.description, r.x + 70, r.y + 62, r.w - 80, 13, 2);
  }
}

function drawItemIcon(ctx, item, cx, cy, size = 36) {

  const spriteKey = item.kind === "weapon" ? `weapon_${item.id}`
    : item.kind === "enemy" ? enemySpriteKey(item.enemy) : ITEM_SPRITE_KEY[item.id];
  if (spriteKey && hasSprite(spriteKey)) {
    drawSprite(ctx, spriteKey, cx, cy, size);
    return;
  }
  if (item.kind === "weapon") {
    try {
      const w = createWeapon(item.id);
      ctx.save();
      ctx.scale(0.85, 0.85);
      renderHeldWeapon(ctx, w, { cx: cx / 0.85, cy: cy / 0.85, w: 0, aimAngle: -Math.PI / 8 });
      ctx.restore();
      return;
    } catch {   }
  }

  const icon = item.def?.icon ?? { color: pickColorForId(item.id), letter: item.name?.[0] ?? "?" };
  ctx.fillStyle = icon.color;
  ctx.beginPath();
  ctx.arc(cx, cy, 18, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#000";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = "#fff";
  ctx.font = "bold 18px 'COR Marker', monospace";
  ctx.textAlign = "center";
  ctx.fillText(icon.letter ?? "?", cx, cy + 6);
}

function pickColorForId(id) {

  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  const hue = ((h % 360) + 360) % 360;
  return `hsl(${hue}, 55%, 55%)`;
}

function truncateText(ctx, text, x, y, maxW, lineH, maxLines) {
  const lines = wrapClamp((t) => ctx.measureText(t).width, text ?? "", maxW, maxLines);
  lines.forEach((ln, i) => ctx.fillText(ln, x, y + i * lineH));
}

function pointInside(px, py, r) {
  return r && px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
}

function drawButton(ctx, r, label) {
  kitButton(ctx, r.x, r.y, r.w, r.h, false);
  ctx.fillStyle = INK;
  ctx.font = "bold 12px 'COR Marker', monospace";
  ctx.textAlign = "center";
  ctx.fillText(label, r.x + r.w / 2, r.y + r.h / 2 + 4);
}

function showDetail(item) {
  ui.push(new MuseumDetailOverlay(item));
}

class MuseumDetailOverlay {
  constructor(item) {
    this.item = item;
    this.captureInput = true;
    this.finished = false;

    this.boxW = 660;
    this.boxH = 460;
    this.boxX = (960 - this.boxW) / 2;
    this.boxY = (540 - this.boxH) / 2;
    this._closeBtn = null;

    const demoArea = { x: this.boxX + 20, y: this.boxY + 64, w: 320, h: 240 };
    this.demoArea = demoArea;
    this.demo = null;
    if (item.kind === "weapon") {
      this.demo = new MuseumDemo({ weaponId: item.id, area: demoArea });
    } else if (item.kind === "passive" && PASSIVES_WITH_DEMO.has(item.id)) {
      this.demo = new MuseumDemo({ weaponId: "shotgun", passiveIds: [item.id], area: demoArea });
    }
  }

  onKey(key) {
    if (key === "escape" || key === "enter" || key === "space") this.finished = true;
    return true;
  }

  onClick(x, y) {
    if (this._closeBtn && pointInside(x, y, this._closeBtn)) this.finished = true;
    return true;
  }

  update(dt) {
    if (this.demo) this.demo.update(dt);
  }

  render(ctx) {

    ctx.fillStyle = "rgba(0,0,0,0.65)";
    ctx.fillRect(0, 0, 960, 540);
    kitPanel(ctx, this.boxX, this.boxY, this.boxW, this.boxH, "card");

    ctx.fillStyle = INK_SEL;
    ctx.font = "bold 20px 'COR Marker', monospace";
    ctx.textAlign = "left";
    ctx.fillText(this.item.name, this.boxX + 20, this.boxY + 34);
    ctx.fillStyle = INK_SOFT;
    ctx.font = "bold 11px 'COR Marker', monospace";
    ctx.fillText(labelOf(this.item), this.boxX + 20, this.boxY + 52);

    if (this.demo) {
      this.demo.render(ctx);

      ctx.fillStyle = INK_SOFT;
      ctx.font = "bold 10px 'COR Marker', monospace";
      ctx.textAlign = "left";
      ctx.fillText(t("museum.liveDemo"), this.demoArea.x + 4, this.demoArea.y + this.demoArea.h + 12);
    } else {

      const a = this.demoArea;
      ctx.strokeStyle = "rgba(36,21,5,0.3)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(a.x, a.y, a.w, a.h);
      drawItemIcon(ctx, this.item, a.x + a.w / 2, a.y + a.h / 2, Math.min(a.w, a.h) * 0.75);
    }

    const textX = this.boxX + 360;
    const textW = this.boxW - 360 - 20;
    let y = this.boxY + 80;

    ctx.fillStyle = INK;
    ctx.font = "12px 'COR Marker', monospace";
    if (this.item.desc ?? this.item.def?.description) {
      y = wrapText(ctx, this.item.desc ?? this.item.def.description, textX, y, textW, 16);
      y += 10;
    }

    if (this.item.kind === "weapon" && this.item.def) {
      ctx.fillStyle = INK_SEL;
      ctx.font = "bold 12px 'COR Marker', monospace";
      ctx.fillText(t("museum.detail.stats"), textX, y);
      y += 18;
      const d = this.item.def;
      const lines = [];
      if (d.damage !== undefined) lines.push(`${t("museum.detail.damage")}: ${d.damage}`);
      if (d.fireRate !== undefined && d.fireRate > 0) lines.push(`${t("museum.detail.fireRate")}: ${d.fireRate.toFixed(2)}`);
      if (d.range !== undefined) lines.push(`${t("museum.detail.range")}: ${d.range}`);
      if (d.sanCost !== undefined && d.sanCost > 0) lines.push(`${t("museum.detail.sanCost")}: ${d.sanCost}`);
      if (d.aoe !== undefined && d.aoe > 0) lines.push(`${t("museum.detail.aoe")}: ${d.aoe}`);
      ctx.fillStyle = INK_SOFT;
      ctx.font = "12px 'COR Marker', monospace";
      for (const ln of lines) {
        ctx.fillText(ln, textX, y);
        y += 16;
      }
    }

    if (this.item.kind === "enemy" && this.item.enemy) {
      ctx.fillStyle = INK_SEL;
      ctx.font = "bold 12px 'COR Marker', monospace";
      ctx.fillText(t("museum.detail.stats"), textX, y);
      y += 18;
      ctx.fillStyle = INK_SOFT;
      ctx.font = "12px 'COR Marker', monospace";
      for (const ln of enemyStatLines(this.item.enemy)) { ctx.fillText(ln, textX, y); y += 16; }
    }

    this._closeBtn = { x: (960 - 160) / 2, y: this.boxY + this.boxH - 40, w: 160, h: 28 };
    drawButton(ctx, this._closeBtn, t("museum.detail.close"));
  }
}

function wrapText(ctx, text, x, y, maxW, lineH) {
  let cy = y;
  for (const ln of wrapLines((t) => ctx.measureText(t).width, text ?? "", maxW)) {
    if (!ln) continue;
    ctx.fillText(ln, x, cy);
    cy += lineH;
  }
  return cy;
}
