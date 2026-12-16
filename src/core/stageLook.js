import { rhythm } from "./rhythm.js";
import { now } from "./audio.js";
import { STAGE_LOOK } from "../data/stageLook.js";

export function roundHalfEven(x) {
  const f = Math.floor(x);
  const d = x - f;
  if (d > 0.5) return f + 1;
  if (d < 0.5) return f;
  return f % 2 === 0 ? f : f + 1;
}

export function stepsPerBeat(beatDuration, stepHz) {

  return Math.max(1, roundHalfEven(Math.fround(Math.fround(stepHz) * beatDuration)));
}

export function stepAt(beatsElapsed, spb) {
  return Math.floor(beatsElapsed * spb);
}

let _step = 0;
let _gameTime = 0;
let _override = null;

export function setStepOverride(step) { _override = step; }

export function tickStep(dt) {
  if (!(dt > 0)) return _step;
  _gameTime += dt;
  const hz = STAGE_LOOK.stepHz;
  if (rhythm.running) {
    const bd = rhythm.beatDuration;
    _step = stepAt((now() - rhythm.startTime) / bd, stepsPerBeat(bd, hz));
  } else {
    _step = Math.trunc(Math.fround(_gameTime * hz));
  }
  return _step;
}

export function getGameTime() { return _gameTime; }

export function getStep() {
  return _override ?? _step;
}

const FNV_OFFSET = 2166136261;
const FNV_PRIME = 16777619;
const TWO32 = 4294967296;

export function stageHash(seed, step, channel) {
  const lo = step >>> 0;
  const hi = Math.floor(step / TWO32) >>> 0;
  let h = FNV_OFFSET;
  h = Math.imul((h ^ (seed >>> 0)) >>> 0, FNV_PRIME) >>> 0;
  h = Math.imul((h ^ lo) >>> 0, FNV_PRIME) >>> 0;
  h = Math.imul((h ^ hi) >>> 0, FNV_PRIME) >>> 0;
  h = Math.imul((h ^ (channel >>> 0)) >>> 0, FNV_PRIME) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0;
  h = Math.imul(h, 0x2c1b3c6d) >>> 0;
  h = (h ^ (h >>> 12)) >>> 0;

  const q = Math.fround((h & 0xFFFFFF) / 0xFFFFFF);
  return Math.fround(Math.fround(q * 2) - 1);
}

let _freezeUntil = 0;
let _realNow = () => (globalThis.performance ? performance.now() : Date.now());

export function setRealClock(fn) { _realNow = fn ?? (() => (globalThis.performance ? performance.now() : Date.now())); }

export function realNow() { return _realNow(); }

export function freeze(seconds) {
  if (!(seconds > 0)) return;
  _freezeUntil = Math.max(_freezeUntil, _realNow() + seconds * 1000);
}

export function isFreezing() { return _realNow() < _freezeUntil; }

export function clearFreeze() { _freezeUntil = 0; }

export function timeScale(paused) { return paused || isFreezing() ? 0 : 1; }
