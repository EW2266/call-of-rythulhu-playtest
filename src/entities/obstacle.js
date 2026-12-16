import { danceNow, danceLift } from "../core/beatDance.js";
import { STAGE_LOOK } from "../data/stageLook.js";
import { drawSprite, drawCastShadow, hasSprite, fitSize, getTinted } from "../core/sprite.js";
import { getStageArt } from "../rooms/runStages.js";
import { danceSample } from "../core/beatDance.js";
import { stageHash } from "../core/stageLook.js";
import * as Ink from "../core/ink.js";

const CANDLE_KEY = "prop_village_candles";
const CANDLE_AMBER = { r: 1, g: 0.84, b: 0.46, a: 1 };
const CANDLE_POINTS = 18;

export function candlePool(into, cx, cy, r, step) {
  into.length = CANDLE_POINTS * 2;
  for (let i = 0; i < CANDLE_POINTS; i++) {
    const a = (i + stageHash(i, step, 1) * 0.3) / CANDLE_POINTS * Math.PI * 2;
    const rr = r * (1 + stageHash(i, step, 2) * 0.09);
    into[i * 2] = cx + Math.cos(a) * rr;
    into[i * 2 + 1] = cy + Math.sin(a) * rr * 0.45;
  }
  return into;
}

function stageKey(list, fallback, i) {
  const k = list?.length ? list[i % list.length] : null;
  return k && hasSprite(k) ? k : fallback[i % fallback.length];
}

export const OBSTACLE_KEYS = ["prop_rock_1", "prop_rock_2", "prop_rock_3", "prop_rock_4"];
export const WALL_ROCK_KEYS = ["prop_wall_rock_1", "prop_wall_rock_2", "prop_wall_rock_3"];
export const OBSTACLE_SIZE = 64;

const _fit = { w: 0, h: 0 };

const mulHex = (hex, c) => "#" + [1, 3, 5].map((i, k) => Math.round(parseInt(hex.slice(i, i + 2), 16) * [c.r, c.g, c.b][k])
  .toString(16).padStart(2, "0")).join("");
const T = STAGE_LOOK.obstacleTint;
export const OBSTACLE_TINT = `rgb(${Math.round(T.r * 255)}, ${Math.round(T.g * 255)}, ${Math.round(T.b * 255)})`;

export function warmObstacleTint(key) {
  if (!hasSprite(key) || _warmTint.has(key)) return false;
  _warmTint.add(key);
  getTinted(key, OBSTACLE_TINT);
  return true;
}
const _warmTint = new Set();
const ROCK_FILL = mulHex("#8a6a42", T);
const WALL_FILL = mulHex("#a9895c", T);
const WALL_LIP = mulHex("#6d5433", T);

export class Obstacle {
  constructor({ x, y, variant = -1 } = {}) {
    this.x = x; this.y = y;
    this.w = OBSTACLE_SIZE; this.h = OBSTACLE_SIZE;
    this.solid = true;
    this.removed = false;
    this.blocksBullets = true;
    this.variant = (variant >= 0 ? variant : Math.floor(Math.random() * OBSTACLE_KEYS.length)) % OBSTACLE_KEYS.length;
    this.bobOffset = 0;
  }

  get spriteKey() { return stageKey(getStageArt().rocks, OBSTACLE_KEYS, this.variant); }

  get cx() { return this.x + this.w / 2; }
  get cy() { return this.y + this.h / 2; }
  get rect() { return { x: this.x, y: this.y, w: this.w, h: this.h }; }
  get radius() { return Math.max(this.w, this.h) / 2; }

  get solidRect() {
    const h = this.h * 0.45;
    return { x: this.x + this.w * 0.1, y: this.y + this.h - h, w: this.w * 0.8, h };
  }
  get bulletRect() { return this.rect; }

  update(dt) {}

  renderFloor(ctx) {
    if (this.spriteKey !== CANDLE_KEY || !hasSprite(CANDLE_KEY)) return;
    const o = this._ds ?? (this._ds = { phase: 0.5, downbeat: false });
    const progress = danceSample(o) ? o.phase : 0;
    const r = this.w * 0.6 * (1 + (1 - progress) * 0.12);
    const step = Ink.inkNow();

    const cx = this.cx, cy = this.y + this.h - 6;
    const bake = this._lightBake ?? (this._lightBake = new Ink.InkBake());
    bake.draw(ctx, cx, cy, `${step}|${Math.round(r * 4)}`, r * 1.2, (g) => {
      const pts = candlePool(this._lightPts ?? (this._lightPts = []), 0, 0, r, step);
      Ink.cutout(g, pts, CANDLE_AMBER, { shadow: false, outlineScale: 0.35, alpha: 0.55 });
    });
  }

  render(ctx) {

    const pose = danceNow(STAGE_LOOK.danceRocks);
    const art = hasSprite(this.spriteKey);
    const size = this.w * 1.05;
    const cy = this.cy - danceLift(pose, art ? fitSize(this.spriteKey, size, _fit).h : this.h, 0);
    const sq = { sx: pose.sx, sy: pose.sy, tint: OBSTACLE_TINT };

    if (art) drawCastShadow(ctx, this.spriteKey, this.cx, cy, size, 0, sq);

    ctx.fillStyle = "rgba(0,0,0,0.4)";
    ctx.beginPath();
    ctx.ellipse(this.cx, this.cy + this.h / 2 + 2, this.w * 0.45, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    if (art) {
      drawSprite(ctx, this.spriteKey, this.cx, cy, size, 0, sq);
    } else {

      const w = this.w * pose.sx, h = this.h * pose.sy;
      ctx.fillStyle = ROCK_FILL;
      ctx.fillRect(this.cx - w / 2, cy - h / 2, w, h);
      ctx.strokeStyle = "#000";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(this.cx - w / 2, cy - h / 2, w, h);
    }
  }
}

export class WallObstacle extends Obstacle {
  constructor({ x, y, w, h, col, row } = {}) {
    super({ x, y, variant: 0 });
    this.w = w; this.h = h;
    this.col = col; this.row = row;

    this.neighbors = { n: false, s: false, e: false, w: false };
    this.bobOffset = 0;
  }

  get solidRect() {
    const top = this.neighbors.n ? this.y : this.y + this.h * 0.45;
    return { x: this.x, y: top, w: this.w, h: this.y + this.h - top };
  }

  update( ) {}

  render(ctx) {
    const { n, s, e, w } = this.neighbors;

    const key = stageKey(getStageArt().wallRocks, WALL_ROCK_KEYS, this.col * 7 + this.row * 13);
    if (hasSprite(key)) {
      const size = Math.max(this.w, this.h) * 1.1;
      const flipX = (this.col + this.row) % 2 === 1;
      drawCastShadow(ctx, key, this.cx, this.cy, size, 0, { flipX });
      drawSprite(ctx, key, this.cx, this.cy, size, 0, { flipX, tint: OBSTACLE_TINT });
      return;
    }

    ctx.fillStyle = WALL_FILL;
    ctx.fillRect(this.x, this.y, this.w, this.h);

    if (!s) {
      const lip = this.h * 0.22;
      ctx.fillStyle = WALL_LIP;
      ctx.fillRect(this.x, this.y + this.h - lip, this.w, lip);
    }

    if (!n) {
      ctx.fillStyle = "rgba(238, 222, 192, 0.5)";
      ctx.fillRect(this.x, this.y, this.w, 4);
    }

    ctx.strokeStyle = "#3c2c16";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    if (!n) { ctx.moveTo(this.x, this.y); ctx.lineTo(this.x + this.w, this.y); }
    if (!s) { ctx.moveTo(this.x, this.y + this.h); ctx.lineTo(this.x + this.w, this.y + this.h); }
    if (!w) { ctx.moveTo(this.x, this.y); ctx.lineTo(this.x, this.y + this.h); }
    if (!e) { ctx.moveTo(this.x + this.w, this.y); ctx.lineTo(this.x + this.w, this.y + this.h); }
    ctx.stroke();

    ctx.strokeStyle = "rgba(60, 44, 22, 0.4)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    const horizontalRun = e || w;
    if (horizontalRun) {
      for (let i = this.x + 8; i < this.x + this.w - 4; i += 11) {
        ctx.moveTo(i, this.y + 6);
        ctx.lineTo(i, this.y + this.h * 0.7);
      }
    } else {
      for (let j = this.y + 8; j < this.y + this.h * 0.74; j += 11) {
        ctx.moveTo(this.x + 6, j);
        ctx.lineTo(this.x + this.w - 6, j);
      }
    }
    ctx.stroke();
  }
}
