import { Scene } from "../core/scene.js";
import { rhythm } from "../core/rhythm.js";
import { sceneMusic } from "../core/sceneMusic.js";
import { preloadScore } from "../core/sanityScore.js";
import { ui } from "../ui/uiManager.js";
import { createInitialState, recomputeDerived } from "../core/gameState.js";
import { createWeapon } from "../weapons/weapon.js";
import { t } from "../core/i18n.js";
import { getMouseScreen } from "../core/input.js";
import { drawSprite, hasSprite, getSprite } from "../core/sprite.js";
import { drawPanel, drawButton, drawArrowCursor, drawPaperSwatch, INK, INK_SOFT, INK_SEL } from "../ui/uiKit.js";
import { characterName, characterBlurb } from "../core/names.js";
import { wrapLines } from "../ui/textWrap.js";

const CHARACTERS = [
  {
    id: "investigator", name: "Investigator", color: "#7ad7ff",
    paper: { fill: "#4f9a8c", edge: "#2c645a" },
    attributes: { STR: 5, INT: 7, COR: 5, DEX: 5 },
    blurb: "Balanced — extra Intelligence for treasure work.",
    weapon: "shotgun",
    gold: 250,
  },
  {
    id: "soldier", name: "Soldier", color: "#a8c878",
    paper: { fill: "#d9553f", edge: "#963022" },
    attributes: { STR: 7, INT: 4, COR: 7, DEX: 4 },
    blurb: "Strong + brave. Tough hits, less forgiving on agility.",
    weapon: "shotgun",
    gold: 250,
  },
  {
    id: "scout", name: "Scout", color: "#ffd166",
    paper: { fill: "#e6c84f", edge: "#aa8c28" },
    attributes: { STR: 4, INT: 5, COR: 5, DEX: 8 },
    blurb: "Fast on the feet. On-beat speed boost is most felt here.",
    weapon: "shotgun",
    gold: 250,
  },
];

export class CharacterSelectScene extends Scene {
  constructor() {
    super();
    this.menuCursor = true;
    this.selected = 0;
    this._interactor = null;
    this._cardRects = [];
    this._startRect = null;
    this._lastMouseX = -1;
    this._lastMouseY = -1;
  }

  enter(sm) {
    this.sceneManager = sm;
    if (!rhythm.running) rhythm.start({ bpm: 55 });
    sceneMusic.play("select", { takeGrid: true });
    preloadScore();
    this._interactor = new SelectInteractor(this);
    ui.push(this._interactor);
  }

  exit() { if (this._interactor) this._interactor.finished = true; }

  async _confirm() {
    const c = CHARACTERS[this.selected];
    const state = createInitialState();
    state.characterId = c.id;
    state.characterName = c.name;
    state.attributes = { ...c.attributes };
    state.gold = c.gold;
    recomputeDerived(state);
    state.hp = state.maxHp;
    state.sanity = state.maxSanity;
    state.weapon = createWeapon(c.weapon);
    this.sceneManager.shared.gameState = state;
    const { RunScene } = await import("./runScene.js");
    this.sceneManager.switch(new RunScene());
  }

  update( ) {

    const m = getMouseScreen();
    if (m.x === this._lastMouseX && m.y === this._lastMouseY) return;
    this._lastMouseX = m.x;
    this._lastMouseY = m.y;
    for (const r of this._cardRects) {
      if (m.x >= r.x && m.x <= r.x + r.w && m.y >= r.y && m.y <= r.y + r.h) {
        this.selected = r.index;
        return;
      }
    }
  }

  render(ctx) {

    const bd = getSprite("ui_backdrop");
    if (bd) {
      ctx.drawImage(bd, 0, 0, 960, 540);
      ctx.fillStyle = "rgba(24, 14, 8, 0.42)";
      ctx.fillRect(0, 0, 960, 540);
    } else {
      ctx.fillStyle = "#0a0814";
      ctx.fillRect(0, 0, 960, 540);
    }

    ctx.fillStyle = "#ff6644";
    ctx.font = "bold 28px 'COR Marker', monospace";
    ctx.textAlign = "center";
    ctx.fillText(t("charSelect.title"), 480, 70);

    const cardW = 220, cardH = 280, gap = 80;
    const jitterY = [0, -10, 8];
    const jitterH = [0, 12, -6];
    const totalW = 3 * cardW + 2 * gap;
    const startX = (960 - totalW) / 2;
    this._cardRects = [];
    for (let i = 0; i < CHARACTERS.length; i++) {
      const c = CHARACTERS[i];
      const x = startX + i * (cardW + gap);
      const y = 110 + jitterY[i];
      const cardHi = cardH + jitterH[i];
      const sel = i === this.selected;
      this._cardRects.push({ x, y, w: cardW, h: cardHi, index: i });

      const lift = sel ? -6 : 0;

      drawPanel(ctx, x, y + lift, cardW, cardHi, "card", i);
      if (sel) {
        ctx.fillStyle = "rgba(255, 190, 70, 0.16)";
        ctx.fillRect(x + 10, y + lift + 10, cardW - 20, cardHi - 20);
        drawArrowCursor(ctx, x + 16, y + lift + 24, 18);
      }

      drawPaperSwatch(ctx, x + cardW / 2, y + lift + 68, 116, 96,
                      c.paper.fill, c.paper.edge, i + 1);
      const charKey = `char_${c.id}`;
      if (hasSprite(charKey)) {
        drawSprite(ctx, charKey, x + cardW / 2, y + lift + 69, 84);
      } else {
        ctx.fillStyle = c.color;
        ctx.fillRect(x + cardW / 2 - 24, y + lift + 30, 48, 48);
        ctx.strokeStyle = "#000";
        ctx.lineWidth = 2;
        ctx.strokeRect(x + cardW / 2 - 24, y + lift + 30, 48, 48);
      }

      ctx.fillStyle = sel ? INK_SEL : INK;
      ctx.font = "bold 18px 'COR Marker', monospace";
      ctx.textAlign = "center";
      ctx.fillText(characterName(c.id, c.name), x + cardW / 2, y + lift + 138);

      ctx.fillStyle = INK;
      ctx.font = "bold 12px 'COR Marker', monospace";
      let sy = y + lift + 162;
      for (const k of ["STR", "INT", "COR", "DEX"]) {
        ctx.fillText(`${k}  ${c.attributes[k]}`, x + cardW / 2, sy);
        sy += 16;
      }

      ctx.fillStyle = INK_SOFT;
      ctx.font = "10px 'COR Marker', monospace";
      wrap(ctx, characterBlurb(c.id, c.blurb), x + 20, y + lift + 230, cardW - 40, 13);
    }

    const m = getMouseScreen();
    const bw = 180, bh = 40;
    const bx = (960 - bw) / 2, by = 420;
    this._startRect = { x: bx, y: by, w: bw, h: bh };
    const hover = m.x >= bx && m.x <= bx + bw && m.y >= by && m.y <= by + bh;
    drawButton(ctx, bx, by, bw, bh, hover);
    ctx.fillStyle = hover ? INK_SEL : INK;
    ctx.font = "bold 16px 'COR Marker', monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(t("charSelect.start") ?? "START", bx + bw / 2, by + bh / 2);
    ctx.textBaseline = "alphabetic";

    ctx.fillStyle = "#8a7154";
    ctx.font = "12px 'COR Marker', monospace";
    ctx.fillText(t("charSelect.help"), 480, 480);
  }
}

class SelectInteractor {
  constructor(scene) { this.scene = scene; this.captureInput = false; this.finished = false; }
  onKey(key) {
    const s = this.scene;
    if (key === "arrowleft" || key === "left" || key === "a")
      s.selected = (s.selected - 1 + 3) % 3;
    else if (key === "arrowright" || key === "right" || key === "d")
      s.selected = (s.selected + 1) % 3;
    else if (key === "enter" || key === "space" || key === "e")
      s._confirm();
    else if (key === "escape") {
      import("./titleScene.js").then(({ TitleScene }) => s.sceneManager.switch(new TitleScene()));
    } else return false;
    return true;
  }

  onClick(x, y) {
    const s = this.scene;
    if (s._startRect) {
      const r = s._startRect;
      if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
        s._confirm();
        return true;
      }
    }
    for (const r of s._cardRects) {
      if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
        if (s.selected === r.index) s._confirm();
        else s.selected = r.index;
        return true;
      }
    }
    return false;
  }
  render() {} update() {}
}

function wrap(ctx, text, x, y, maxW, lineH) {
  let cy = y;
  for (const ln of wrapLines((s) => ctx.measureText(s).width, text ?? "", maxW)) {
    if (!ln) continue;
    ctx.fillText(ln, x + maxW / 2, cy); cy += lineH;
  }
}
