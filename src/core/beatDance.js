import { rhythm } from "./rhythm.js";
import { now } from "./audio.js";
import { stepsPerBeat, getStep } from "./stageLook.js";
import { STAGE_LOOK } from "../data/stageLook.js";

export const REST = Object.freeze({ sx: 1, sy: 1, hop: 0 });

export function danceAt(phase, amount) {
  if (!(amount > 0)) return REST;
  if (phase < 0.12) return { sx: 1 + amount * 0.7, sy: 1 - amount, hop: 0 };
  if (phase < 0.3) return { sx: 1 - amount * 0.4, sy: 1 + amount * 0.7, hop: 1 };
  if (phase < 0.5) return { sx: 1 - amount * 0.15, sy: 1 + amount * 0.25, hop: 0.45 };
  return REST;
}

export function phaseAt(beats, beatDuration, stepHz, out = { phase: 0.5, downbeat: false }) {
  const whole = Math.floor(beats);
  let f = beats - whole;
  if (stepHz > 0) {
    const spb = stepsPerBeat(beatDuration, stepHz);
    f = Math.floor(f * spb) / spb;
  }
  out.phase = f;
  out.downbeat = ((whole % 4) + 4) % 4 === 0;
  return out;
}

const _s = { phase: 0.5, downbeat: false };
let _beatsOverride = null;

export function setDanceBeatsOverride(b) { _beatsOverride = b; }

export function danceSample(out = _s) {
  let beats = _beatsOverride;
  const hz = STAGE_LOOK.stepHz;
  if (beats === null) {
    if (!rhythm.running) return false;
    if (hz > 0) {

      const spb = stepsPerBeat(rhythm.beatDuration, hz), step = getStep();
      const whole = Math.floor(step / spb);
      out.phase = (step - whole * spb) / spb;
      out.downbeat = ((whole % 4) + 4) % 4 === 0;
      return true;
    }
    beats = (now() - rhythm.startTime) / rhythm.beatDuration;
  }
  phaseAt(beats, rhythm.beatDuration, hz, out);
  return true;
}

export function danceNow(amount) {
  const d = STAGE_LOOK;
  if (!d.beatDance || !danceSample(_s)) return REST;
  const a = amount * (_s.downbeat ? d.danceDownbeat : 1);

  let m = _memo.get(amount);
  if (!m) _memo.set(amount, m = { phase: NaN, a: NaN, pose: REST });
  if (m.phase !== _s.phase || m.a !== a) { m.phase = _s.phase; m.a = a; m.pose = danceAt(_s.phase, a); }
  return m.pose;
}
const _memo = new Map();

export function danceLift(pose, h, hopPx) {
  return (pose.sy - 1) * h / 2 + hopPx * pose.hop;
}
