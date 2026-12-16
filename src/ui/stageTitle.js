import { ui } from "./uiManager.js";
import { t, tOr } from "../core/i18n.js";
import { drawOutlined } from "./cutscene.js";

export const TITLE_HOLD = 2.2, TITLE_FADE = 0.5;

export class StageTitleOverlay {
  constructor(stageIndex, nameKey) {
    this.captureInput = false;
    this.finished = false;
    this.t = 0;
    this.number = t("stage.number", { n: stageIndex + 1 });
    this.name = tOr(nameKey, nameKey);
  }

  get alpha() { return this.t < TITLE_HOLD ? 1 : 1 - Math.min(1, (this.t - TITLE_HOLD) / TITLE_FADE); }

  update(dt) {
    this.t += dt;
    if (this.t >= TITLE_HOLD + TITLE_FADE) this.finished = true;
  }

  render(ctx) {
    const a = this.alpha;
    if (a <= 0) return;
    ctx.save();
    ctx.fillStyle = `rgba(20, 15, 13, ${0.72 * a})`;
    ctx.fillRect(0, 196, 960, 124);
    ctx.restore();
    drawOutlined(ctx, this.number, 480, 240, 20, 2, a);
    drawOutlined(ctx, this.name, 480, 290, 44, 3, a);
  }
}

export function showStageTitle(index, nameKey) {
  for (const o of ui.stack) if (o instanceof StageTitleOverlay) o.finished = true;
  const o = new StageTitleOverlay(index, nameKey);
  ui.push(o);
  return o;
}
