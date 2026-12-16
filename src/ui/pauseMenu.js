import { ui } from "./uiManager.js";
import { sceneManager } from "../core/scene.js";
import { saveGame } from "../core/save.js";
import { showSettingsMenu } from "./settingsMenu.js";
import { t } from "../core/i18n.js";
import { getMouseScreen } from "../core/input.js";
import { drawPanel, drawButton, INK, INK_SOFT, INK_SEL } from "./uiKit.js";

export function togglePause(currentSceneName) {
  const top = ui.top();
  if (top instanceof PauseOverlay) { top.finished = true; return; }
  ui.push(new PauseOverlay(currentSceneName));
}

class PauseOverlay {
  constructor(currentSceneName) {
    this.captureInput = true;
    this.finished = false;
    this.sceneName = currentSceneName ?? "run";
    this.options = [
      { label: t("pause.resume"),   action: () => { this.finished = true; } },
      { label: t("pause.save"),     action: () => this._save() },
      { label: t("pause.settings"), action: () => showSettingsMenu() },
      { label: t("pause.quit"),     action: () => this._quit() },
    ];
    this.selected = 0;
    this.toast = "";
    this.toastTime = 0;
    this._optionRects = [];
    this._lastMouseX = -1;
    this._lastMouseY = -1;
  }

  _save() {
    const ok = saveGame(sceneManager.shared.gameState, this.sceneName);
    this.toast = ok ? t("pause.saved") : t("pause.saveFailed");
    this.toastTime = 1.5;
  }

  async _quit() {
    this.finished = true;
    const { TitleScene } = await import("../scenes/titleScene.js");
    sceneManager.switch(new TitleScene());
  }

  update(dt) {
    if (this.toastTime > 0) this.toastTime = Math.max(0, this.toastTime - dt);

    const m = getMouseScreen();
    if (m.x !== this._lastMouseX || m.y !== this._lastMouseY) {
      this._lastMouseX = m.x;
      this._lastMouseY = m.y;
      for (const r of this._optionRects) {
        if (m.x >= r.x && m.x <= r.x + r.w && m.y >= r.y && m.y <= r.y + r.h) {
          this.selected = r.index;
          break;
        }
      }
    }
  }

  onKey(key) {
    if (key === "escape") { this.finished = true; return true; }
    if (key === "arrowup" || key === "up" || key === "w")
      this.selected = (this.selected - 1 + this.options.length) % this.options.length;
    else if (key === "arrowdown" || key === "down" || key === "s")
      this.selected = (this.selected + 1) % this.options.length;
    else if (key === "enter" || key === "space" || key === "e") this.options[this.selected].action();
    return true;
  }

  onClick(x, y) {
    for (const r of this._optionRects) {
      if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
        this.selected = r.index;
        this.options[r.index]?.action();
        return true;
      }
    }

    return true;
  }

  render(ctx) {
    ctx.fillStyle = "rgba(0,0,0,0.72)";
    ctx.fillRect(0, 0, 960, 540);

    drawPanel(ctx, 300, 128, 360, 306, "card");

    ctx.fillStyle = INK_SEL;
    ctx.font = "bold 26px 'COR Marker', monospace";
    ctx.textAlign = "center";
    ctx.fillText(t("pause.title"), 480, 188);

    this._optionRects = [];
    let y = 220;
    for (let i = 0; i < this.options.length; i++) {
      const sel = i === this.selected;
      this._optionRects.push({ x: 350, y, w: 260, h: 36, index: i });
      drawButton(ctx, 350, y, 260, 36, sel);
      ctx.fillStyle = sel ? INK_SEL : INK;
      ctx.font = sel ? "bold 16px 'COR Marker', monospace" : "15px 'COR Marker', monospace";
      ctx.fillText(this.options[i].label, 480, y + 24);
      y += 44;
    }

    if (this.toastTime > 0) {
      ctx.fillStyle = INK;
      ctx.font = "bold 12px 'COR Marker', monospace";
      ctx.fillText(this.toast, 480, 402);
    } else {
      ctx.fillStyle = INK_SOFT;
      ctx.font = "11px 'COR Marker', monospace";
      ctx.fillText(t("pause.help"), 480, 402);
    }
  }
}
