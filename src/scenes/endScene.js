import { characterName } from "../core/names.js";
import { Scene } from "../core/scene.js";
import { ui } from "../ui/uiManager.js";
import { rhythm } from "../core/rhythm.js";
import { deleteSave } from "../core/save.js";
import { t } from "../core/i18n.js";
import { getMouseScreen } from "../core/input.js";
import { drawPanel, drawButton, INK, INK_SOFT, INK_SEL } from "../ui/uiKit.js";
import { sceneMusic } from "../core/sceneMusic.js";
import { tryPlayDeath, tryPlayVictory, activeCutscene } from "../ui/cutscene.js";

export class EndScene extends Scene {
  constructor({ victory = false } = {}) {
    super();
    this.menuCursor = true;
    this.victory = victory;
    this.options = [
      { label: t("end.newRun"),  action: () => this._newRun() },
      { label: t("end.toTitle"), action: () => this._title() },
    ];
    this.selected = 0;
    this._interactor = null;
    this.summary = null;
    this._optionRects = [];
    this._lastMouseX = -1;
    this._lastMouseY = -1;
  }

  update( ) {

    if (!this.victory && sceneMusic.current !== "dead" && !activeCutscene())
      sceneMusic.play("dead", { takeGrid: true });

    const m = getMouseScreen();
    if (m.x === this._lastMouseX && m.y === this._lastMouseY) return;
    this._lastMouseX = m.x;
    this._lastMouseY = m.y;
    for (const r of this._optionRects) {
      if (m.x >= r.x && m.x <= r.x + r.w && m.y >= r.y && m.y <= r.y + r.h) {
        this.selected = r.index;
        return;
      }
    }
  }

  enter(sm) {
    this.sceneManager = sm;
    this.summary = sm.shared.gameState;
    deleteSave();
    if (!rhythm.running) rhythm.start({ bpm: 90 });
    this._interactor = new EndInteractor(this);
    ui.push(this._interactor);

    const characterId = this.summary?.characterId ?? null;
    if (this.victory) {
      tryPlayVictory({ characterId });
      sceneMusic.stop();
    } else if (tryPlayDeath({ characterId })) sceneMusic.play("death");
    else sceneMusic.play("dead", { takeGrid: true });
  }

  exit() { if (this._interactor) this._interactor.finished = true; }

  async _newRun() {
    this.sceneManager.shared.gameState = null;
    const { CharacterSelectScene } = await import("./characterSelectScene.js");
    this.sceneManager.switch(new CharacterSelectScene());
  }

  async _title() {
    this.sceneManager.shared.gameState = null;
    const { TitleScene } = await import("./titleScene.js");
    this.sceneManager.switch(new TitleScene());
  }

  render(ctx) {
    ctx.fillStyle = "#08060c";
    ctx.fillRect(0, 0, 960, 540);

    drawPanel(ctx, 270, 96, 420, 350, "card");
    drawPanel(ctx, 296, 176, 368, 120, "paper");

    ctx.fillStyle = this.victory ? "#1d5a8a" : INK_SEL;
    ctx.font = "bold 42px 'COR Marker', monospace";
    ctx.textAlign = "center";
    ctx.fillText(this.victory ? t("end.victory") : t("end.death"), 480, 158);

    if (this.summary) {
      ctx.fillStyle = INK;
      ctx.font = "bold 13px 'COR Marker', monospace";
      const lines = [
        t("end.summaryName", { name: characterName(this.summary.characterId, this.summary.characterName), depth: this.summary.runDepth }),
        t("end.summaryGold", { gold: this.summary.gold, exp: this.summary.exp }),
        `STR ${this.summary.attributes.STR}  INT ${this.summary.attributes.INT}  COR ${this.summary.attributes.COR}  DEX ${this.summary.attributes.DEX}`,
      ];
      for (let i = 0; i < lines.length; i++) ctx.fillText(lines[i], 480, 212 + i * 24);
    }

    this._optionRects = [];
    let y = 320;
    for (let i = 0; i < this.options.length; i++) {
      const sel = i === this.selected;
      this._optionRects.push({ x: 350, y, w: 260, h: 34, index: i });
      drawButton(ctx, 350, y, 260, 34, sel);
      ctx.fillStyle = sel ? INK_SEL : INK;
      ctx.font = sel ? "bold 16px 'COR Marker', monospace" : "15px 'COR Marker', monospace";
      ctx.fillText(this.options[i].label, 480, y + 23);
      y += 44;
    }
  }
}

class EndInteractor {
  constructor(scene) { this.scene = scene; this.captureInput = false; this.finished = false; }
  onKey(key) {
    const s = this.scene;
    if (key === "arrowup" || key === "up" || key === "w")
      s.selected = (s.selected - 1 + s.options.length) % s.options.length;
    else if (key === "arrowdown" || key === "down" || key === "s")
      s.selected = (s.selected + 1) % s.options.length;
    else if (key === "enter" || key === "space" || key === "e")
      s.options[s.selected].action();
    else return false;
    return true;
  }

  onClick(x, y) {
    const s = this.scene;
    for (const r of s._optionRects) {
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
