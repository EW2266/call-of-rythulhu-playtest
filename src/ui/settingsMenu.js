import { ui } from "./uiManager.js";
import { setMasterVolume } from "../core/audio.js";
import { rhythm } from "../core/rhythm.js";
import { t, getLocale, setLocale, availableLocales, localeLabel } from "../core/i18n.js";
import { drawPanel, drawArrowCursor, drawArrowIcon, INK, INK_SOFT, INK_SEL } from "./uiKit.js";
import { getMouseScreen } from "../core/input.js";

const SETTINGS_KEY = "rhythm_rpg_settings_v1";

let cachedSettings = null;

export function settingsDefaults() {
  return { masterVolume: 0.4, beepEnabled: true, cameraShake: true, filmGrain: true, madnessScreen: 0, reduceFlashing: false };
}

export function loadSettings() {
  if (cachedSettings) return cachedSettings;
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);

    const saved = raw ? JSON.parse(raw) : null;
    cachedSettings = { ...settingsDefaults(), ...(saved && typeof saved === "object" ? saved : {}) };
  } catch {
    cachedSettings = settingsDefaults();
  }
  return cachedSettings;
}

export function saveSettings(s) {
  cachedSettings = s;
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch {}
}

export function madnessScreenMode(s = loadSettings()) {
  const m = s?.madnessScreen;
  return m === 1 || m === 2 ? m : 0;
}

export function reduceFlashing(s = loadSettings()) { return s?.reduceFlashing === true; }

export function applySettings(s = loadSettings()) {
  setMasterVolume(s.masterVolume ?? 0.4);
  rhythm.setBeepEnabled(s.beepEnabled !== false);
}

export function showSettingsMenu() {
  ui.push(new SettingsOverlay());
}

class SettingsOverlay {
  constructor() {
    this.captureInput = true;
    this.finished = false;
    this.settings = { ...loadSettings() };
    this.selected = 0;
    this.boxW = 460;
    this.boxH = 336;
    this.boxX = (960 - this.boxW) / 2;
    this.boxY = (540 - this.boxH) / 2;
    this._rowRects = [];
    this._arrowRects = [];
    this._lastMouseX = -1;
    this._lastMouseY = -1;
  }

  get rowCount() { return 7; }

  _commit() {
    saveSettings(this.settings);
    applySettings(this.settings);
  }

  _cycleLocale(dir) {
    const all = availableLocales();
    const i = all.indexOf(getLocale());
    const next = all[(i + (dir > 0 ? 1 : -1) + all.length) % all.length];
    setLocale(next);
  }

  onKey(key) {
    if (key === "escape" || key === "i") { this._commit(); this.finished = true; return true; }
    if (key === "arrowup" || key === "up" || key === "w") {
      this.selected = (this.selected - 1 + this.rowCount) % this.rowCount;
      return true;
    }
    if (key === "arrowdown" || key === "down" || key === "s") {
      this.selected = (this.selected + 1) % this.rowCount;
      return true;
    }
    if (key === "arrowleft" || key === "left" || key === "a") { this._adjust(this.selected, -1); return true; }
    if (key === "arrowright" || key === "right" || key === "d") { this._adjust(this.selected, 1); return true; }
    if (key === "enter" || key === "space") {
      if (this.selected > 0) this._adjust(this.selected, 1);
      return true;
    }
    return true;
  }

  _adjust(row, dir) {
    if (row === 0) {
      const v = this.settings.masterVolume + dir * 0.05;
      this.settings.masterVolume = Math.max(0, Math.min(1, +v.toFixed(2)));
    } else if (row === 1) this.settings.beepEnabled = !this.settings.beepEnabled;
    else if (row === 2) this._cycleLocale(dir);
    else if (row === 3) this.settings.cameraShake = this.settings.cameraShake === false;
    else if (row === 4) this.settings.filmGrain = this.settings.filmGrain === false;
    else if (row === 5) this.settings.madnessScreen = (madnessScreenMode(this.settings) + (dir > 0 ? 1 : 2)) % 3;
    else if (row === 6) this.settings.reduceFlashing = !reduceFlashing(this.settings);
    this._commit();
  }

  update( ) {

    const m = getMouseScreen();
    if (m.x === this._lastMouseX && m.y === this._lastMouseY) return;
    this._lastMouseX = m.x;
    this._lastMouseY = m.y;
    for (const r of this._rowRects) {
      if (m.x >= r.x && m.x <= r.x + r.w && m.y >= r.y && m.y <= r.y + r.h) {
        this.selected = r.index;
        return;
      }
    }
  }

  onClick(x, y) {
    for (const a of this._arrowRects) {
      if (x >= a.x && x <= a.x + a.w && y >= a.y && y <= a.y + a.h) {
        this.selected = a.row;
        this._adjust(a.row, a.dir);
        return true;
      }
    }
    for (const r of this._rowRects) {
      if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {

        if (this.selected === r.index && r.index > 0) this._adjust(r.index, 1);
        this.selected = r.index;
        return true;
      }
    }
    return true;
  }

  render(ctx) {
    ctx.fillStyle = "rgba(0,0,0,0.7)";
    ctx.fillRect(0, 0, 960, 540);
    drawPanel(ctx, this.boxX, this.boxY, this.boxW, this.boxH, "card");

    ctx.fillStyle = INK_SEL;
    ctx.font = "bold 18px 'COR Marker', monospace";
    ctx.textAlign = "center";
    ctx.fillText(t("settings.title"), 480, this.boxY + 32);

    const items = [
      { label: t("settings.masterVolume"), value: `${Math.round(this.settings.masterVolume * 100)}%` },
      { label: t("settings.beatBeeps"),    value: this.settings.beepEnabled ? t("common.on") : t("common.off") },
      { label: t("settings.language"),     value: localeLabel(getLocale()) },
      { label: t("settings.cameraShake"),  value: this.settings.cameraShake !== false ? t("common.on") : t("common.off") },
      { label: t("settings.filmGrain"),    value: this.settings.filmGrain !== false ? t("common.on") : t("common.off") },
      { label: t("settings.madnessScreen"), value: t(["settings.madness.full", "settings.madness.reduced", "settings.madness.off"][madnessScreenMode(this.settings)]) },
      { label: t("settings.reduceFlashing"), value: reduceFlashing(this.settings) ? t("common.on") : t("common.off") },
    ];
    this._rowRects = [];
    this._arrowRects = [];

    const vx = this.boxX + this.boxW - 122;
    let y = this.boxY + 80;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const sel = i === this.selected;
      this._rowRects.push({ x: this.boxX + 30, y: y - 16, w: this.boxW - 60, h: 26, index: i });
      if (sel) drawArrowCursor(ctx, this.boxX + 20, y - 5, 15);
      ctx.fillStyle = sel ? INK_SEL : INK;
      ctx.font = sel ? "bold 14px 'COR Marker', monospace" : "14px 'COR Marker', monospace";
      ctx.textAlign = "left";
      ctx.fillText(it.label, this.boxX + 34, y);
      ctx.textAlign = "center";
      ctx.fillText(it.value, vx, y);
      drawArrowIcon(ctx, vx - 62, y - 5, 14, -1);
      drawArrowIcon(ctx, vx + 62, y - 5, 14, 1);
      this._arrowRects.push({ x: vx - 76, y: y - 18, w: 28, h: 26, row: i, dir: -1 });
      this._arrowRects.push({ x: vx + 48, y: y - 18, w: 28, h: 26, row: i, dir: 1 });
      y += 28;
    }

    ctx.fillStyle = INK_SOFT;
    ctx.font = "12px 'COR Marker', monospace";
    ctx.textAlign = "center";
    ctx.fillText(t("settings.close"), 480, this.boxY + this.boxH - 34);
  }
}
