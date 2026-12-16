import { getAudioContext, getMasterGain, loadSample } from "./audio.js";
import { rhythm } from "./rhythm.js";
import { SCENE_MUSIC } from "../data/sceneMusic.js";
import { AUDIO_ASSETS } from "../data/assets.js";

const LEAD = 0.08;

export const SCENE = Object.freeze({ INTRO: "intro", SELECT: "select", BOSS: "boss", DEATH: "death", DEAD: "dead" });

export function cueOf(id) { return SCENE_MUSIC.cues.find(c => c.id === id) ?? null; }

export function nextBeat(t, start, beat) {
  if (beat <= 0 || t <= start) return start > t ? start : t;
  return start + Math.ceil((t - start) / beat - 1e-9) * beat;
}

export function planStart(nowT, grid, cue, { takeGrid = false, at = null } = {}) {
  const t = nowT + LEAD;
  let startAt = t, rebase = false;
  if (grid.running && Math.abs(grid.bpm - cue.bpm) < 0.01) startAt = nextBeat(t, grid.startTime, grid.beatDuration);
  else if (takeGrid) rebase = true;
  if (at != null && at > t) startAt = at;
  return { startAt, rebase };
}

let _current = null;
let _gen = 0;
let _pending = null;
let _voice = null;
const _fading = [];
let _startAt = 0;

function quiet(on) { rhythm.setBeepQuiet("sceneMusic", on); }

function fadeOutCurrent() {
  const c = getAudioContext();
  const t = c.currentTime;

  while (_fading.length) killVoice(_fading.pop());
  if (!_voice) return;
  const v = _voice;
  _voice = null;
  if (v.startAt > t + 0.005) { killVoice(v); return; }
  const g = v.gain.gain;
  const from = g.value;
  if (typeof g.cancelAndHoldAtTime === "function") g.cancelAndHoldAtTime(t);
  else { g.cancelScheduledValues(t); g.setValueAtTime(from, t); }
  g.linearRampToValueAtTime(0, t + Math.max(0.01, SCENE_MUSIC.fadeOutSeconds));
  try { v.src.stop(t + Math.max(0.01, SCENE_MUSIC.fadeOutSeconds) + 0.02); } catch {   }
  _fading.push(v);
  v.src.addEventListener("ended", () => {
    const i = _fading.indexOf(v);
    if (i >= 0) _fading.splice(i, 1);
  });
}

function killVoice(v) {
  try { v.src.stop(); } catch {   }
  try { v.src.disconnect(); v.gain.disconnect(); } catch {   }
}

function play(id, { takeGrid = false, at = null } = {}) {
  if (_current === id && _pending) return _pending;
  const cue = cueOf(id);
  const key = "scene_" + id;
  const entry = AUDIO_ASSETS[key];
  if (!cue || !entry) return Promise.resolve(false);
  fadeOutCurrent();
  _current = id;
  const gen = ++_gen;
  quiet(true);
  _pending = loadSample(key).then((buf) => {
    if (gen !== _gen) return false;
    if (!buf) { _current = null; _pending = null; quiet(false); return false; }
    const c = getAudioContext();
    const grid = { running: rhythm.running, bpm: rhythm.bpm, startTime: rhythm.startTime, beatDuration: rhythm.beatDuration };
    const { startAt, rebase } = planStart(c.currentTime, grid, cue, { takeGrid, at });
    if (rebase) {
      if (rhythm.running) rhythm.rebase({ bpm: cue.bpm, startTime: startAt });
      else rhythm.start({ bpm: cue.bpm, startTime: startAt });
    }
    const src = c.createBufferSource();
    src.buffer = buf;
    src.loop = !!cue.loop;
    if (src.loop) {

      src.loopStart = 0;
      src.loopEnd = Math.min(buf.duration, entry.frames && entry.rate ? entry.frames / entry.rate : buf.duration);
    }
    const gain = c.createGain();
    gain.gain.setValueAtTime(0, Math.max(c.currentTime, startAt - 0.001));
    gain.gain.linearRampToValueAtTime(cue.gain, startAt + Math.max(0.01, SCENE_MUSIC.fadeInSeconds));
    src.connect(gain);
    gain.connect(getMasterGain());
    const v = { src, gain, startAt };
    src.addEventListener("ended", () => {

      if (_voice === v) {
        _voice = null;
        if (gen === _gen) { _current = null; _pending = null; quiet(false); }
      }
      try { src.disconnect(); gain.disconnect(); } catch {   }
    });
    src.start(startAt);
    _voice = v;
    _startAt = startAt;
    return true;
  });
  return _pending;
}

function stop() {
  _gen++;
  fadeOutCurrent();
  _current = null;
  _pending = null;
  quiet(false);
}

export const sceneMusic = {
  play,
  stop,

  get current() { return _current; },

  get playing() { return _current != null; },

  get startAt() { return _voice ? _startAt : 0; },

  get bossDuck() { return SCENE_MUSIC.bossDuck; },
};
