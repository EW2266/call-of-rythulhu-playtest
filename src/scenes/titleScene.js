// Title scene. Options: New Run / Continue / Upload Music / Settings.
// Custom music import is a top-level title action — once a track is
// loaded, it persists on sceneManager.shared.musicConfig and the run will
// play it (rhythm engine syncs to the detected BPM).

import { Scene } from "../core/scene.js";
import { rhythm } from "../core/rhythm.js";
import { ui } from "../ui/uiManager.js";
import { hasSave, deleteSave } from "../core/save.js";
import { showSettingsMenu } from "../ui/settingsMenu.js";
import { analyzePlaylist, pickAudioFiles } from "../core/musicAnalysis.js";
import { t, onLocaleChange } from "../core/i18n.js";
import { drawButton, drawTitleLogo, INK, INK_SEL } from "../ui/uiKit.js";
import { getSprite } from "../core/sprite.js";
import { sceneMusic } from "../core/sceneMusic.js";
import { loadSample } from "../core/audio.js";
import { tryPlayIntro } from "../ui/cutscene.js";
import { showMuseum } from "../ui/museumUI.js";
import { enterRun } from "../ui/runGate.js";
import { getMouseScreen } from "../core/input.js";

export class TitleScene extends Scene {
  constructor() {
    super();
    this.menuCursor = true;   // cardboard arrow cursor (menu scene)
    this.options = [];
    this.selected = 0;
    this._uiInteractor = null;
    this._status = null;       // analyzer progress / result text
    this._analyzing = false;
  }

  enter(sm) {
    this.sceneManager = sm;
    this._rebuildMenu();
    // 60 BPM (D49): the intro's tempo, so its music box carries on under the
    // title (was 55). The run restarts the clock with its own seed-free grid,
    // so this never reaches run RNG.
    if (!rhythm.running) rhythm.start({ bpm: 60 });
    this._uiInteractor = new TitleInteractor(this);
    ui.push(this._uiInteractor);
    // The intro's music, then the title's (Unity TitleScreen.Start), and the
    // intro itself over the title once per page load, cut on that music's grid.
    const music = sceneMusic.play("intro", { takeGrid: true });
    tryPlayIntro({ waitFor: music });
    loadSample("scene_select");   // character select's piece, ready for New Run
    // Rebuild the menu when the player switches language from inside
    // Settings so the new labels show immediately.
    this._unsubLocale = onLocaleChange(() => this._rebuildMenu());
  }

  exit() {
    if (this._uiInteractor) this._uiInteractor.finished = true;
    if (this._unsubLocale) this._unsubLocale();
  }

  _rebuildMenu() {
    const mc = this.sceneManager?.shared?.musicConfig;
    const trackCount = mc?.tracks?.length ?? 0;
    let musicLabel;
    if (trackCount === 0) musicLabel = t("title.uploadMusic");
    else if (trackCount === 1) musicLabel = t("title.musicLoaded", {
      name: truncate(mc.tracks[0].name, 18),
      bpm: mc.tracks[0].bpm,
    });
    else {
      const bpms = mc.tracks.map(x => x.bpm);
      const lo = Math.min(...bpms), hi = Math.max(...bpms);
      musicLabel = t("title.playlistLoaded", { count: trackCount, lo, hi });
    }
    this.options = [
      { label: t("title.newRun"), action: () => this._newRun() },
      ...(hasSave() ? [{ label: t("title.continue"), action: () => this._continue() }] : []),
      { label: musicLabel, action: () => trackCount > 0 ? this._removeMusic() : this._uploadMusic() },
      { label: t("title.museum"), action: () => showMuseum() },
      { label: t("title.settings"), action: () => showSettingsMenu() },
    ];
  }

  async _uploadMusic() {
    if (this._analyzing) return;
    const files = await pickAudioFiles();
    if (!files || files.length === 0) return;
    this._analyzing = true;
    this._status = t("title.status.loading");
    try {
      const tracks = await analyzePlaylist(files, (msg) => { this._status = msg; });
      if (tracks.length === 0) {
        this._status = t("title.status.none");
      } else {
        this.sceneManager.shared.musicConfig = { tracks };
        const bpms = tracks.map(t => t.bpm);
        const lo = Math.min(...bpms), hi = Math.max(...bpms);
        this._status = tracks.length === 1
          ? t("title.status.loadedOne", { name: tracks[0].name, bpm: tracks[0].bpm })
          : t("title.status.loadedMany", { count: tracks.length, lo, hi });
      }
    } catch (err) {
      console.warn("Music analysis failed:", err);
      this._status = "Could not load that file.";
    } finally {
      this._analyzing = false;
      this._rebuildMenu();
    }
  }

  _removeMusic() {
    this.sceneManager.shared.musicConfig = null;
    this._status = t("title.status.removed");
    this._rebuildMenu();
  }

  async _newRun() {
    deleteSave();
    this.sceneManager.shared.gameState = null;
    const { CharacterSelectScene } = await import("./characterSelectScene.js");
    this.sceneManager.switch(new CharacterSelectScene());
  }

  async _continue() {
    const { loadGame } = await import("../core/save.js");
    const blob = loadGame();
    if (!blob) return this._newRun();
    this.sceneManager.shared.gameState = blob.state;
    await enterRun(this.sceneManager);   // waits for the run's code and art (runGate.js)
  }

  update(/* dt */) {
    // Mouse hover updates the selected index — gives the same visual
    // feedback as keyboard navigation (the highlighted row colour).
    // Only retrigger on mouse movement so keyboard navigation still works
    // when the mouse is idle.
    const m = getMouseScreen();
    if (m.x !== this._lastMouseX || m.y !== this._lastMouseY) {
      this._lastMouseX = m.x;
      this._lastMouseY = m.y;
      for (const r of this._optionRects ?? []) {
        if (m.x >= r.x && m.x <= r.x + r.w && m.y >= r.y && m.y <= r.y + r.h) {
          this.selected = r.index;
          break;
        }
      }
    }
  }

  render(ctx) {
    const phase = rhythm.getBeatProgress();
    // Cardboard table-top backdrop; a dark wash breathes with the beat and
    // keeps the kraft UI pieces readable on the kraft background.
    const bd = getSprite("ui_backdrop");
    if (bd) {
      ctx.drawImage(bd, 0, 0, 960, 540);
      ctx.fillStyle = `rgba(24, 14, 8, ${0.34 - (1 - phase) * 0.05})`;
      ctx.fillRect(0, 0, 960, 540);
    } else {
      const tint = Math.floor(8 + (1 - phase) * 8);
      ctx.fillStyle = `rgb(${tint + 8}, ${tint}, ${tint + 4})`;
      ctx.fillRect(0, 0, 960, 540);
    }

    // Paper-collage logo (built by tools/font_pipeline/build_logo.py)
    // bumping with the beat. Its tentacles are allowed to dangle behind
    // the menu chips, which draw after — that's part of the joke.
    const pulse = 1 + (1 - phase) * 0.04;
    drawTitleLogo(ctx, pulse);
    ctx.textAlign = "center";

    ctx.fillStyle = "#3a2a18";
    ctx.font = "bold 13px 'COR Marker', monospace";
    ctx.fillText(t("title.tagline"), 480, 464);

    // Build hit rects for each menu option as we render them. Rows are
    // cardboard button chips with the cardboard arrow as the cursor.
    this._optionRects = [];
    let y = 252;
    for (let i = 0; i < this.options.length; i++) {
      const sel = i === this.selected;
      this._optionRects.push({ x: 310, y, w: 340, h: 38, index: i });
      drawButton(ctx, 310, y, 340, 38, sel);
      ctx.fillStyle = sel ? INK_SEL : INK;
      ctx.font = sel ? "bold 19px 'COR Marker', monospace" : "17px 'COR Marker', monospace";
      ctx.fillText(this.options[i].label, 480, y + 26);
      y += 46;
    }

    // Music status / analyzer progress line.
    if (this._status) {
      ctx.fillStyle = this._analyzing ? "#ffd166" : "#a8e6ff";
      ctx.font = "13px 'COR Marker', monospace";
      ctx.fillText(this._status, 480, 487);
    }

    ctx.fillStyle = "#8a7154";
    ctx.font = "12px 'COR Marker', monospace";
    ctx.fillText(t("title.help"), 480, 510);
  }
}

function truncate(s, max) {
  if (!s) return "";
  return s.length > max ? s.slice(0, max - 1) + "…" : s;
}

class TitleInteractor {
  constructor(scene) { this.scene = scene; this.captureInput = false; this.finished = false; }
  onKey(key) {
    const s = this.scene;
    if (key === "arrowup" || key === "up" || key === "w") {
      s.selected = (s.selected - 1 + s.options.length) % s.options.length; return true;
    }
    if (key === "arrowdown" || key === "down" || key === "s") {
      s.selected = (s.selected + 1) % s.options.length; return true;
    }
    if (key === "enter" || key === "space" || key === "e") {
      s.options[s.selected]?.action(); return true;
    }
    return false;
  }
  // Mouse click: select the row under the cursor and trigger its action.
  onClick(x, y) {
    const s = this.scene;
    const rects = s._optionRects ?? [];
    for (const r of rects) {
      if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
        s.selected = r.index;
        s.options[r.index]?.action();
        return true;
      }
    }
    return false;
  }
  render() {} update() {}
}
