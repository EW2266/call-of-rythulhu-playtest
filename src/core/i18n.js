import { I18N_EXTRA } from "../data/i18n_extra.js";

const LOCALES = {

  en: {

    "settings.title":         "Settings",
    "settings.masterVolume":  "Master Volume",
    "settings.beatBeeps":     "Beat Beeps",
    "settings.language":      "Language",
    "settings.close":         "←/→ adjust   Esc to close",

    "title.tagline":          "a rhythm-action descent",
    "title.newRun":           "New Run",
    "title.continue":         "Continue",
    "title.settings":         "Settings",
    "title.museum":           "Museum",
    "title.uploadMusic":      "Upload Music / Playlist",
    "title.musicLoaded":      "Music: {name} ({bpm} BPM) ×",
    "title.playlistLoaded":   "Playlist: {count} tracks ({lo}–{hi} BPM) ×",
    "title.help":             "↑/↓ select • Enter to confirm",

    "museum.title":           "Museum",
    "museum.tab.weapons":     "Weapons",
    "museum.tab.passives":    "Passives",
    "museum.tab.consumables": "Consumables",
    "museum.tab.stat":        "Stat Boosters",
    "museum.help":            "Click a card to inspect • Scroll to browse • Esc to close",
    "museum.detail.close":    "Close",
    "museum.detail.stats":    "Stats",
    "museum.detail.damage":   "Damage",
    "museum.detail.fireRate": "Fire Rate (s)",
    "museum.detail.range":    "Range",
    "museum.detail.sanCost":  "SAN per shot",
    "museum.detail.aoe":      "AOE",
    "museum.detail.onBeat":   "On-beat behavior",
    "museum.detail.effect":   "Effect",
    "museum.demo.onBeat":     "ON BEAT",
    "museum.demo.offBeat":    "OFF BEAT",

    "charSelect.title":       "Choose Your Investigator",
    "charSelect.start":       "START",
    "charSelect.help":        "←/→ or click a card • Enter / click START to begin • Esc to back out",

    "shop.title":             "{name}'s Wares",
    "shop.gold":              "Gold: {amount}",
    "shop.buyBtnAfford":      "Buy — {price} gp",
    "shop.buyBtnNeed":        "Need {amount} more gp",
    "shop.selectItem":        "Select an item",
    "shop.help":              "Click to select • Enter or click Buy • Esc to leave",

    "altar.title":            "Altar of the Old Ones",
    "altar.points":           "★ Stat Points: {n}    Cost: 1 per upgrade",
    "altar.prayBtn":          "Pray — +1 {attr} (1 pt)",
    "altar.noPoints":         "Level up to earn points",
    "altar.help":             "Click to select • Enter or click Pray • Esc to leave",

    "stat.levelLabel":        "Level {n}",
    "stat.expLabel":          "EXP {cur} / {needed}",
    "stat.points":            "★ Stat Points: {n}",
    "stat.help":              "W/S select • Enter or [+] spends a point • C / Esc close",

    "inv.title":              "Inventory",
    "inv.empty":              "(no items)",
    "inv.equipped":           "[EQUIPPED]",
    "inv.use":                "[USE]",
    "inv.help":               "Enter to use a consumable • Passives equip automatically • I/Esc to close",

    "pause.title":            "Paused",
    "pause.resume":           "Resume",
    "pause.save":             "Save Game",
    "pause.settings":         "Settings",
    "pause.quit":             "Quit to Title",
    "pause.help":             "Esc to close",

    "end.victory":            "VICTORY",
    "end.death":              "YOU DIED",
    "end.newRun":             "New Run",
    "end.toTitle":            "Back to Title",

    "hud.hp":                 "HP {cur}/{max}",
    "hud.san":                "SAN {cur}/{max}",
    "hud.sync":               "SYNC {n}",
    "hud.gold":               "Gold {amount}",
    "hud.level":              "Lv {lv}  {exp}/{needed}",
    "hud.pointsNudge":        "★ {n} pts — press C",

    "attr.STR":               "Strength",
    "attr.INT":               "Intelligence",
    "attr.COR":               "Courage",
    "attr.DEX":               "Dexterity",
    "attr.STR.desc":          "(+max HP)",
    "attr.INT.desc":          "(+SAN regen, treasures)",
    "attr.COR.desc":          "(+weapon damage)",
    "attr.DEX.desc":          "(+move speed)",

    "common.on":              "On",
    "common.off":             "Off",
  },

  zh: {

    "settings.title":         "设置",
    "settings.masterVolume":  "主音量",
    "settings.beatBeeps":     "节拍提示音",
    "settings.language":      "语言",
    "settings.close":         "←/→ 调整   Esc 关闭",

    "title.tagline":          "节奏动作 · 深渊下行",
    "title.newRun":           "开始新游戏",
    "title.continue":         "继续",
    "title.settings":         "设置",
    "title.museum":           "图鉴",
    "title.uploadMusic":      "上传音乐 / 播放列表",
    "title.musicLoaded":      "音乐: {name} ({bpm} BPM) ×",
    "title.playlistLoaded":   "播放列表: {count} 首曲目 ({lo}–{hi} BPM) ×",
    "title.help":             "↑/↓ 选择 • Enter 确认",

    "museum.title":           "图鉴",
    "museum.tab.weapons":     "武器",
    "museum.tab.passives":    "被动物品",
    "museum.tab.consumables": "消耗品",
    "museum.tab.stat":        "属性强化",
    "museum.help":            "点击卡片查看详情 • 滚动浏览 • Esc 关闭",
    "museum.detail.close":    "关闭",
    "museum.detail.stats":    "属性",
    "museum.detail.damage":   "伤害",
    "museum.detail.fireRate": "射击间隔 (秒)",
    "museum.detail.range":    "射程",
    "museum.detail.sanCost":  "理智消耗",
    "museum.detail.aoe":      "范围伤害",
    "museum.detail.onBeat":   "节拍上效果",
    "museum.detail.effect":   "效果",
    "museum.demo.onBeat":     "节拍上",
    "museum.demo.offBeat":    "节拍外",

    "charSelect.title":       "选择你的调查员",
    "charSelect.start":       "开始",
    "charSelect.help":        "←/→ 或点击卡片 • Enter / 点击「开始」开局 • Esc 返回",

    "shop.title":             "{name} 的商品",
    "shop.gold":              "金币: {amount}",
    "shop.buyBtnAfford":      "购买 — {price} 金币",
    "shop.buyBtnNeed":        "还差 {amount} 金币",
    "shop.selectItem":        "选择物品",
    "shop.help":              "点击选择 • Enter 或点击购买 • Esc 离开",

    "altar.title":            "古神祭坛",
    "altar.points":           "★ 属性点: {n}    每次升级消耗 1 点",
    "altar.prayBtn":          "祈祷 — +1 {attr} (1 点)",
    "altar.noPoints":         "升级以获得属性点",
    "altar.help":             "点击选择 • Enter 或点击祈祷 • Esc 离开",

    "stat.levelLabel":        "等级 {n}",
    "stat.expLabel":          "经验 {cur} / {needed}",
    "stat.points":            "★ 属性点: {n}",
    "stat.help":              "W/S 选择 • Enter 或 [+] 加点 • C / Esc 关闭",

    "inv.title":              "物品栏",
    "inv.empty":              "(没有物品)",
    "inv.equipped":           "[已装备]",
    "inv.use":                "[可使用]",
    "inv.help":               "Enter 使用消耗品 • 被动物品自动装备 • I/Esc 关闭",

    "pause.title":            "暂停",
    "pause.resume":           "继续",
    "pause.save":             "保存游戏",
    "pause.settings":         "设置",
    "pause.quit":             "返回标题",
    "pause.help":             "Esc 关闭",

    "end.victory":            "胜利",
    "end.death":              "你死了",
    "end.newRun":             "开始新游戏",
    "end.toTitle":            "返回标题",

    "hud.hp":                 "生命 {cur}/{max}",
    "hud.san":                "理智 {cur}/{max}",
    "hud.sync":               "同调 {n}",
    "hud.gold":               "金币 {amount}",
    "hud.level":              "等级 {lv}  {exp}/{needed}",
    "hud.pointsNudge":        "★ {n} 点 — 按 C",

    "attr.STR":               "力量",
    "attr.INT":               "智力",
    "attr.COR":               "勇气",
    "attr.DEX":               "敏捷",
    "attr.STR.desc":          "(+最大生命)",
    "attr.INT.desc":          "(+理智恢复, 解锁宝箱)",
    "attr.COR.desc":          "(+武器伤害)",
    "attr.DEX.desc":          "(+移动速度)",

    "common.on":              "开",
    "common.off":             "关",
  },
};

for (const [loc, table] of Object.entries(I18N_EXTRA)) {
  LOCALES[loc] = { ...(LOCALES[loc] ?? {}), ...table };
}

const LOCALE_LABELS = { en: "English", zh: "中文" };

const STORAGE_KEY = "cor_locale";
let current = "en";
const listeners = new Set();

try {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved && LOCALES[saved]) current = saved;
} catch {   }

export function getLocale() { return current; }

export function setLocale(loc) {
  if (!LOCALES[loc] || loc === current) return;
  current = loc;
  try { localStorage.setItem(STORAGE_KEY, loc); } catch {}
  for (const fn of listeners) {
    try { fn(loc); } catch (err) { console.warn("locale listener:", err); }
  }
}

export function availableLocales() { return Object.keys(LOCALES); }
export function localeLabel(loc) { return LOCALE_LABELS[loc] ?? loc; }

export function onLocaleChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function t(key, params) {
  const dict = LOCALES[current] ?? LOCALES.en;
  let s = dict[key];
  if (s === undefined) s = LOCALES.en[key];
  if (s === undefined) return key;
  if (params) {
    s = s.replace(/\{(\w+)\}/g, (_, k) => (params[k] !== undefined ? String(params[k]) : `{${k}}`));
  }
  return s;
}

export function has(key) {
  return (LOCALES[current] && key in LOCALES[current]) || key in LOCALES.en;
}

export function tOr(key, fallback, params) {
  return has(key) ? t(key, params) : fallback;
}
