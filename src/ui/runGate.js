// The one way into a run: wait for the run's code and art before the switch.
//
// On a slow host (the public playtest build on GitHub Pages) the core and stage
// sprites can take a minute to arrive. The intro cutscene used to hide that
// wait; skipping it dropped the player into a run drawn with the procedural
// fallbacks. New Run and Continue both come through here: a modal "Loading..."
// board with a count stays up until the run scene's module, the core group and
// the stage's group have settled (a missing file settles as a miss, so a 404
// never blocks). There is no "start anyway" timeout on purpose: it would bring
// the bare run back for exactly the players on slow connections.

import { loadSpriteGroup, spriteGroupProgress } from "../core/sprite.js";
import { stageSpriteGroup } from "../rooms/runStages.js";
import { ui } from "./uiManager.js";
import { t } from "../core/i18n.js";
import { drawPanel, INK, INK_SOFT } from "./uiKit.js";

let _starting = false;

/** The groups a run in `stage` needs before its first frame. */
export function runArtGroups(stage = 0) {
  return ["core", stageSpriteGroup(stage ?? 0)];
}

/** Start the art and code downloads early (no wait): menus call this so the gate rarely shows. */
export function preloadRun(stage = 0) {
  for (const g of runArtGroups(stage)) loadSpriteGroup(g);
  import("../scenes/runScene.js").catch(() => {});
}

class LoadingOverlay {
  constructor(groups) {
    this.groups = groups;
    this.captureInput = true;
    this.finished = false;
    this.time = 0;
  }
  update(dt) { this.time += dt; }
  onKey() { return true; }     // swallow input: no second run while this one loads
  onClick() { return true; }
  render(ctx) {
    // Quick loads never flash a board.
    if (this.time < 0.15) return;
    let done = 0, total = 0;
    for (const g of this.groups) { const p = spriteGroupProgress(g); done += p.done; total += p.total; }
    ctx.save();
    ctx.fillStyle = "rgba(10, 6, 4, 0.55)";
    ctx.fillRect(0, 0, 960, 540);
    drawPanel(ctx, 330, 222, 300, 96, "card", 7);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = INK;
    ctx.font = "bold 22px 'COR Marker', monospace";
    ctx.fillText(t("title.status.loading"), 480, 256);
    ctx.fillStyle = INK_SOFT;
    ctx.font = "15px 'COR Marker', monospace";
    if (total > 0) ctx.fillText(`${done} / ${total}`, 480, 290);
    ctx.restore();
  }
}

/**
 * Switch to a new RunScene once its code and the run's art are in. The game
 * state must already be in sceneManager.shared.gameState. Repeat calls while
 * one is loading are ignored.
 */
export async function enterRun(sceneManager) {
  if (_starting) return;
  _starting = true;
  const stage = sceneManager.shared?.gameState?.stage ?? 0;
  const groups = runArtGroups(stage);
  const overlay = new LoadingOverlay(groups);
  ui.push(overlay);
  try {
    const [{ RunScene }] = await Promise.all([
      import("../scenes/runScene.js"),
      ...groups.map(g => loadSpriteGroup(g)),
    ]);
    overlay.finished = true;
    sceneManager.switch(new RunScene());
  } finally {
    overlay.finished = true;
    _starting = false;
  }
}
