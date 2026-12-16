import { rhythm } from "../core/rhythm.js";
import { clockNow } from "../entities/enemy.js";
import { sceneMusic } from "../core/sceneMusic.js";
import { duckMusic, loadSample } from "../core/audio.js";
import { setInputBlocked } from "../core/input.js";
import { t } from "../core/i18n.js";
import { ui } from "./uiManager.js";
import { cutsceneFlags, drawOutlined, drawSubtitle, W, H } from "./cutscene.js";
import { meetingGrade } from "../core/postFx.js";

export const Step = Object.freeze({ LightsDown: 0, Drum: 1, Drop: 2, Taunt: 3, Reply: 4, Fight: 5 });

const STEP_HZ = 12;
const DROP_HEIGHT_PX = 560, DROP_SECONDS = 0.55;
const TAUNT_MIN = 2.8, REPLY_MIN = 1.8;
const TAUNT_ZOOM = 0.34, REPLY_ZOOM = 0.28, HIT_TRAUMA = 0.42;

export const DRUM_HITS = [0, 2, 2.5, 3];

export function meetingStart(now, grid) {
  if (!grid?.running) return now;
  const b = grid.beatDuration;
  return grid.startTime + Math.ceil((now - grid.startTime) / b) * b;
}

export function meetingEnds(b) {
  const taunt = Math.max(3 * b, TAUNT_MIN), reply = Math.max(2 * b, REPLY_MIN);
  return [b, 5 * b, 7 * b, 7 * b + taunt, 7 * b + taunt + reply, 9 * b + taunt + reply];
}

export function meetingStepAt(t, ends) {
  let s = Step.LightsDown;
  while (s < Step.Fight && t >= ends[s]) s++;
  return s;
}

export function drumHitTimes(ends, b) { return DRUM_HITS.map(h => ends[0] + h * b); }

export function meetingDark(now, created, t0, ends, b, step) {
  let dark;
  if (step < Step.Fight) {
    const lead = t0 + ends[0] - created;
    dark = Math.max(0, Math.min(1, (now - created) / Math.max(0.05, lead)));
  } else {
    dark = 1 - Math.max(0, Math.min(1, ((now - t0) - ends[Step.Reply]) / b));
  }
  return Math.floor(dark * STEP_HZ) / STEP_HZ;
}

let _clockOverride = null;

export function setMeetingClock(fn) { _clockOverride = fn ?? null; }
function now() { return _clockOverride ? _clockOverride() : clockNow(); }

let _current = null;

export function activeMeeting() { return _current; }

export function meetingHiding() { return !!_current && _current.step < Step.Fight; }

export function meetingMono() { return !!_current && _current.step === Step.Taunt; }

export function applyMeetingGrade(screen) { if (meetingMono()) meetingGrade(screen); }

export function preloadMeeting() { loadSample("scene_boss"); }

export class BossMeetingOverlay {

  constructor(scene, boss, hero, popUp = false) {
    this.captureInput = false;
    this.finished = false;
    this.scene = scene;
    this.boss = boss;
    this.hero = hero;
    this.popUp = popUp;
    this.timed = false;
    this.step = Step.LightsDown;
    this.hitsDone = 0;
    this._dropped = false;
    this._replied = false;
    this._fought = false;

    setInputBlocked(true);
    boss.held = true;
    this._park();
    _current = this;
  }

  _time() {
    if (this.timed) return;
    this.timed = true;
    this.beat = rhythm.running ? rhythm.beatDuration : 0.6;
    this.created = now();

    this.t0 = meetingStart(this.created, rhythm.running ? rhythm : null);
    this.ends = meetingEnds(this.beat);

    sceneMusic.play("boss", { at: rhythm.running ? this.t0 + this.beat : null });
    duckMusic(sceneMusic.bossDuck);
  }

  get elapsed() { return now() - this.t0; }
  get beats() { return this.elapsed / this.beat; }
  get camera() { return this.scene?.camera ?? null; }

  _park() {
    const pup = this.boss.puppet;
    if (this.popUp) pup.popUp(9999);
    else pup.dropIn(9999, DROP_HEIGHT_PX, DROP_SECONDS);
  }

  update() {
    const boss = this.boss;
    if (!boss || boss.removed) { this.finished = true; return; }
    this._time();
    const tt = this.elapsed;
    while (this.step < Step.Fight && tt >= this.ends[this.step]) this._enter(this.step + 1);
    if (tt >= this.ends[Step.Fight]) { this.finished = true; return; }

    if (this.step >= Step.Drum) {
      const rig = this.camera?.rig;
      while (this.hitsDone < DRUM_HITS.length && tt >= this.ends[0] + DRUM_HITS[this.hitsDone] * this.beat) {
        this.hitsDone++;
        rig?.addTrauma(HIT_TRAUMA);
        rig?.addPunch(0.02);
      }
    }
  }

  _enter(step) {
    this.step = step;
    const boss = this.boss, cam = this.camera;
    switch (step) {
      case Step.Drop:
        this._land();
        break;
      case Step.Taunt:

        cam?.focusOn(boss.cx, boss.y + boss.h - boss.h * 0.5, TAUNT_ZOOM);
        boss.puppet.triggerAttack(0.35);
        break;
      case Step.Reply:
        cam?.focusOn(this.hero.cx, this.hero.cy, REPLY_ZOOM);
        this.hero.puppet?.triggerAttack(1.2);
        this._replied = true;
        break;
      case Step.Fight:
        cam?.releaseFocus();
        boss.puppet.triggerAttack(1.0);
        cam?.rig.addPunch(0.05);
        this._fought = true;
        break;
    }
  }

  _land() {
    if (this._dropped || !this.boss || this.boss.removed) return;
    this._dropped = true;
    const pup = this.boss.puppet;
    if (this.popUp) pup.popUp(0);
    else pup.dropIn(0, DROP_HEIGHT_PX, DROP_SECONDS);
  }

  onKey(key) {
    if (key === "escape" || key === "space" || key === "enter") { this.finished = true; return true; }
    return false;
  }

  onClick() { this.finished = true; return true; }

  onPop() {
    if (this._popped) return;
    this._popped = true;
    if (this.boss && !this.boss.removed) {
      this._land();
      this.boss.held = false;
    }
    setInputBlocked(false);
    if (this.timed) sceneMusic.stop();
    duckMusic(1);
    this.camera?.releaseFocus();
    if (_current === this) _current = null;
  }

  render(ctx) {
    const boss = this.boss;
    if (!boss || boss.removed) return;
    this._time();
    const n = now();
    const dark = meetingDark(n, this.created, this.t0, this.ends, this.beat, this.step);
    if (dark > 0) this._drawPool(ctx, dark);

    switch (this.step) {
      case Step.Drum:
      case Step.Drop:
        if (this.beats >= 1) drawSubtitle(ctx, t(boss.def.meetingSoundKey));
        break;
      case Step.Taunt:

        drawOutlined(ctx, t(boss.def.meetingTauntKey), W / 2, H - 70, 32, 3);
        break;
      case Step.Reply:
        if (this._replied) drawSubtitle(ctx, t(boss.def.meetingReplyKey));
        break;
    }
    if (!this._fought) {
      ctx.save();
      ctx.font = "10px 'COR Marker', sans-serif";
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "rgba(255, 255, 255, 0.45)";
      ctx.fillText(t("cutscene.skipHint"), W - 14, 20);
      ctx.restore();
    }
  }

  _drawPool(ctx, k) {
    const cam = this.camera;
    if (!cam) return;
    const b = this.boss, h = this.hero;
    const bs = cam.worldToScreen(b.cx, b.y + b.h - b.h * 0.4);
    const hs = cam.worldToScreen(h.cx, h.cy);
    const mx = (bs.x + hs.x) / 2, my = (bs.y + hs.y) / 2;
    const r = Math.hypot(bs.x - hs.x, bs.y - hs.y) / 2 + 110;
    const g = ctx.createRadialGradient(mx, my, 0, mx, my, r + 90);
    g.addColorStop(0, `rgba(255, 191, 102, ${(0.08 * k).toFixed(3)})`);
    g.addColorStop(r / (r + 90), "rgba(5, 4, 3, 0)");
    g.addColorStop(1, `rgba(5, 4, 3, ${(0.9 * k).toFixed(3)})`);
    ctx.save();
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }
}

export function tryPlayMeeting(scene, boss, hero, state) {
  if (!cutsceneFlags.autoPlay || !boss || boss.removed || !hero || !state || state.bossMet) return null;
  state.bossMet = true;
  const o = new BossMeetingOverlay(scene, boss, hero, false);
  ui.push(o);
  return o;
}

export function playRising(scene, boss, hero) {
  if (!cutsceneFlags.autoPlay || !boss || boss.removed || !hero) return null;
  const o = new BossMeetingOverlay(scene, boss, hero, true);
  ui.push(o);
  return o;
}

export function abortMeeting() {
  const o = _current;
  if (!o) return;
  const i = ui.stack.indexOf(o);
  if (i >= 0) ui.stack.splice(i, 1);
  o.onPop();
}
