import { getAudioContext, getMasterGain, getMusicBus, loadSample, sampleIfLoaded, musicDuckTarget } from "./audio.js";
import { rhythm, mod4 } from "./rhythm.js";
import { madness, tierMiddle } from "./madness.js";
import { SANITY_SCORE } from "../data/sanityScore.js";
import { AUDIO_ASSETS } from "../data/assets.js";

export const KNOCK_VARIANTS = 3, RATTLE_VARIANTS = 3, WHISPER_VARIANTS = 3, SCREAM_VARIANTS = 4;
export const ScoreSound = Object.freeze({ Pulse: "Pulse", Heart: "Heart", Knock: "Knock", Rattle: "Rattle", Whisper: "Whisper", Scream: "Scream" });

const CLEAR_CUTOFF = 22000;
const LEAD = 0.08;
const BEAT_VOICES = 20, LONG_VOICES = 4;
const GLIDE = 0.03;

export function insanityOf(sanity, maxSanity) {
  return maxSanity <= 0 ? 0 : 1 - Math.max(0, Math.min(1, sanity / maxSanity));
}

export function smoothstep(from, to, x) {
  if (to <= from) return x >= to ? 1 : 0;
  const t = Math.max(0, Math.min(1, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

export function weight(layer, insanity) { return smoothstep(layer.from, layer.to, insanity); }

export function dropEnvelope(elapsed, length) {
  if (length <= 0 || elapsed < 0 || elapsed >= length) return 0;
  return 1 - smoothstep(0.75, 1, elapsed / length);
}

export function hash01(beat, slot) {
  const lo = beat >>> 0;
  const hi = Math.floor(beat / 4294967296) >>> 0;
  let h = 2166136261;
  h = Math.imul(h ^ lo, 16777619) >>> 0;
  h = Math.imul(h ^ hi, 16777619) >>> 0;
  h = Math.imul(h ^ (slot >>> 0), 16777619) >>> 0;
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d) >>> 0;
  h ^= h >>> 12; h = Math.imul(h, 0x297a2d39) >>> 0;
  h ^= h >>> 15; h >>>= 0;
  return (h >>> 8) / 16777216;
}

const variant = (beat, slot, count) => Math.floor(hash01(beat, slot) * count) % count;
const panOf = (d, beat, slot) => (hash01(beat, slot) * 2 - 1) * d.voicePan;
const hitOf = (sound, v, offset, gain, pan = 0) => ({ sound, variant: v, offset, gain, pan });

export function plan(d, beat, insanity, st, into) {
  const downbeat = mod4(beat) === 0;
  const min = d.minGain;

  let w = weight(d.pulse, insanity);
  if (w * d.pulse.gain > min) into.push(hitOf(ScoreSound.Pulse, 0, 0, w * d.pulse.gain));

  let heartGain = weight(d.heartEveryBeat, insanity) * d.heartEveryBeat.gain;
  if (downbeat) heartGain = Math.max(heartGain, weight(d.heartDownbeat, insanity) * d.heartDownbeat.gain);
  if (heartGain > min) into.push(hitOf(ScoreSound.Heart, 0, 0, heartGain));

  w = weight(d.knocks, insanity);
  if (w * d.knocks.gain > min) {
    if (hash01(beat, 1) < w) into.push(hitOf(ScoreSound.Knock, variant(beat, 2, KNOCK_VARIANTS), 0.5, w * d.knocks.gain));
    if (hash01(beat, 3) < w * w) into.push(hitOf(ScoreSound.Knock, variant(beat, 4, KNOCK_VARIANTS), 0.75, w * d.knocks.gain * 0.7));
  }

  w = weight(d.rattles, insanity);
  if (w * d.rattles.gain > min) {
    for (let s = 1; s <= 3; s++) {
      if (hash01(beat, 10 + s) < w * (s === 2 ? 0.6 : 1)) {
        into.push(hitOf(ScoreSound.Rattle, variant(beat, 20 + s, RATTLE_VARIANTS), s * 0.25,
          w * d.rattles.gain * (0.7 + 0.3 * hash01(beat, 30 + s))));
      }
    }
  }

  w = weight(d.whispers, insanity);
  if (downbeat && w * d.whispers.gain > min && hash01(beat, 40) < w * d.whisperChance) {
    into.push(hitOf(ScoreSound.Whisper, variant(beat, 41, WHISPER_VARIANTS), hash01(beat, 42) * 0.9,
      w * d.whispers.gain, panOf(d, beat, 43)));
  }

  w = weight(d.screams, insanity);
  if (w * d.screams.gain > min && beat - st.lastScream >= d.screamGapBeats && hash01(beat, 50) < w * d.screamChance) {
    st.lastScream = beat;
    into.push(hitOf(ScoreSound.Scream, variant(beat, 51, SCREAM_VARIANTS), 0.1 + hash01(beat, 52) * 0.8,
      w * d.screams.gain * (0.6 + 0.4 * hash01(beat, 53)), panOf(d, beat, 54)));
  }
  return into;
}

export function mixLevels(d, insanity, drop) {
  const warp = weight(d.warp, insanity) * d.warp.gain;
  const muffle = weight(d.muffle, insanity);
  const dip = (1 - muffle * d.muffle.gain) * (1 - drop * d.tierDropDuck);
  let cutoff = CLEAR_CUTOFF * Math.pow(d.muffleCutoff / CLEAR_CUTOFF, muffle);
  cutoff = cutoff + (Math.min(cutoff, d.tierDropCutoff) - cutoff) * drop;
  return {
    theme: (1 - warp) * dip,
    warped: warp * (1 - drop * d.tierDropDuck),
    external: dip,
    cutoff,
  };
}

export function targetInsanity(state, m = madness) {
  if (m.force >= 0) return 1 - tierMiddle(m.def, m.tier);
  if (!m.enabled) return 0;
  if (m.meter) return 1 - m.meter.felt;
  return state ? insanityOf(state.sanity, state.maxSanity) : 0;
}

const ONE_SHOTS = [
  "score_pulse", "score_heartbeat",
  ...[0, 1, 2].map(i => "score_knock_" + i), ...[0, 1, 2].map(i => "score_rattle_" + i),
  ...[0, 1, 2].map(i => "score_whisper_" + i), ...[0, 1, 2, 3].map(i => "score_scream_" + i),
];

export function preloadScore() {
  sampleIfLoaded("score_theme");
  sampleIfLoaded("score_theme_warped");
  for (const k of ONE_SHOTS) sampleIfLoaded(k);
}

function clipKey(h) {
  switch (h.sound) {
    case ScoreSound.Pulse: return "score_pulse";
    case ScoreSound.Heart: return "score_heartbeat";
    case ScoreSound.Knock: return "score_knock_" + (h.variant % KNOCK_VARIANTS);
    case ScoreSound.Rattle: return "score_rattle_" + (h.variant % RATTLE_VARIANTS);
    case ScoreSound.Whisper: return "score_whisper_" + (h.variant % WHISPER_VARIANTS);
    case ScoreSound.Scream: return "score_scream_" + (h.variant % SCREAM_VARIANTS);
    default: return null;
  }
}

function setParam(p, v, t) {
  if (!p) return;
  if (Math.abs(p.value - v) < 1e-4) return;
  p.setTargetAtTime(v, t, GLIDE);
}

function stopSrc(src, when) {
  try { src.stop(when); } catch {   }
}

class SanityScorePlayer {
  constructor() { this._reset(); }

  _reset() {
    this.state = null;
    this.def = SANITY_SCORE;
    this.insanity = 0;
    this.drop = 0;
    this.cutoff = CLEAR_CUTOFF;
    this.hitsScheduled = 0;
    this._plan = { lastScream: -1000 };
    this._lastTier = -1;
    this._dropAt = -Infinity;
    this._gen = 0;
    this._loop = null;
    this._ext = null;
    this._beatVoices = new Array(BEAT_VOICES).fill(null);
    this._longVoices = new Array(LONG_VOICES).fill(null);
    this._nextBeat = 0;
    this._nextLong = 0;
    this._unsubs = [];
    this._levels = mixLevels(SANITY_SCORE, 0, 0);
    this.active = false;
  }

  init(state) {
    this.stop();
    this.state = state;
    this.active = true;
    this.insanity = targetInsanity(state);
    this._levels = mixLevels(this.def, this.insanity, 0);
    this._unsubs.push(rhythm.onScheduled((b) => this._onScheduled(b)));
    this._unsubs.push(rhythm.onUnscheduled((after) => this._onUnscheduled(after)));
    for (const k of ONE_SHOTS) loadSample(k);
  }

  get loopPlaying() { return !!this._loop; }

  get duck() { return musicDuckTarget(); }

  get loopStartAt() { return this._loop ? this._loop.startAt - this._loop.offset : 0; }

  get nodes() {
    return {
      themeCutoff: this._loop?.lp.frequency.value ?? null, themeGain: this._loop?.themeGain.gain.value ?? null,
      warpedGain: this._loop?.warpedGain?.gain.value ?? null,
      extCutoff: this._ext?.lp.frequency.value ?? null, extGain: this._ext?.gain.gain.value ?? null,
    };
  }

  startLoop() {
    const gen = ++this._gen;
    const d = this.def;
    const theme = sampleIfLoaded("score_theme"), warped = sampleIfLoaded("score_theme_warped");
    if (theme && warped) {
      const c = getAudioContext();
      const startAt = c.currentTime + LEAD;
      if (rhythm.running) rhythm.rebase({ bpm: d.loopBpm, startTime: startAt });
      else rhythm.start({ bpm: d.loopBpm, startTime: startAt });
      this._startSources(theme, warped, startAt);
      return Promise.resolve(true);
    }

    if (!rhythm.running) rhythm.start({ bpm: d.loopBpm });
    return Promise.all([loadSample("score_theme"), loadSample("score_theme_warped")]).then(([tb, wb]) => {
      if (gen !== this._gen || !this.active) return false;
      if (!tb) return false;
      const c = getAudioContext();
      const startAt = c.currentTime + LEAD;
      let offset = 0;
      if (rhythm.running && Math.abs(rhythm.bpm - d.loopBpm) < 0.01) {

        const len = this._loopLen("score_theme", tb);
        offset = (((startAt - rhythm.startTime) % len) + len) % len;
      } else if (rhythm.running) rhythm.rebase({ bpm: d.loopBpm, startTime: startAt });
      else rhythm.start({ bpm: d.loopBpm, startTime: startAt });
      this._startSources(tb, wb, startAt, offset);
      return true;
    });
  }

  _loopLen(key, buf) {
    const e = AUDIO_ASSETS[key];
    return Math.min(buf.duration, e?.frames && e?.rate ? e.frames / e.rate : buf.duration);
  }

  _startSources(theme, warped, startAt, offset = 0) {
    rhythm.setBeepQuiet("score", true);
    const c = getAudioContext(), bus = getMusicBus();
    const loopEnd = (key, buf) => this._loopLen(key, buf);
    const lp = c.createBiquadFilter();
    lp.type = "lowpass";
    lp.Q.value = 0;
    lp.frequency.value = Math.min(this._levels.cutoff, c.sampleRate / 2);
    const themeGain = c.createGain();
    themeGain.gain.value = this._levels.theme;
    const src = c.createBufferSource();
    src.buffer = theme;
    src.loop = true;
    src.loopStart = 0;
    src.loopEnd = loopEnd("score_theme", theme);
    src.connect(lp); lp.connect(themeGain); themeGain.connect(bus);
    src.start(startAt, offset);
    let wsrc = null, warpedGain = null;
    if (warped) {
      warpedGain = c.createGain();
      warpedGain.gain.value = this._levels.warped;
      wsrc = c.createBufferSource();
      wsrc.buffer = warped;
      wsrc.loop = true;
      wsrc.loopStart = 0;
      wsrc.loopEnd = loopEnd("score_theme_warped", warped);
      wsrc.connect(warpedGain); warpedGain.connect(bus);
      wsrc.start(startAt, Math.min(offset, wsrc.loopEnd));
    }
    this._loop = { theme: src, warped: wsrc, lp, themeGain, warpedGain, startAt, offset };
  }

  externalInput() {
    if (this._ext) return this._ext.lp;
    const c = getAudioContext();
    const lp = c.createBiquadFilter();
    lp.type = "lowpass";
    lp.Q.value = 0;
    lp.frequency.value = Math.min(this._levels.cutoff, c.sampleRate / 2);
    const gain = c.createGain();
    gain.gain.value = this._levels.external;
    lp.connect(gain); gain.connect(getMusicBus());
    this._ext = { lp, gain };
    return lp;
  }

  update(dt) {
    if (!this.active) return;
    const d = this.def;
    const target = targetInsanity(this.state);
    const followsMeter = madness.force >= 0 || !madness.enabled || madness.meter;
    if (followsMeter) this.insanity = target;
    else this.insanity += (target - this.insanity) * (1 - Math.exp(-dt / Math.max(0.01, d.smoothing)));

    let c = null;
    try { c = getAudioContext(); } catch {   }
    const now = c ? c.currentTime : 0;
    const tier = madness.tier;
    if (this._lastTier >= 0 && tier > this._lastTier) this._dropAt = now;
    this._lastTier = tier;
    const bar = 4 * (rhythm.running ? rhythm.beatDuration : 60 / Math.max(1, d.loopBpm));
    this.drop = dropEnvelope(now - this._dropAt, bar * d.tierDropBars);
    const lv = this._levels = mixLevels(d, this.insanity, this.drop);
    this.cutoff = lv.cutoff;
    if (!c) return;
    const cut = Math.min(lv.cutoff, c.sampleRate / 2);
    if (this._loop) {
      setParam(this._loop.themeGain.gain, lv.theme, now);
      setParam(this._loop.warpedGain?.gain, lv.warped, now);
      setParam(this._loop.lp.frequency, cut, now);
    }
    if (this._ext) {
      setParam(this._ext.gain.gain, lv.external, now);
      setParam(this._ext.lp.frequency, cut, now);
    }
  }

  _onScheduled(b) {
    if (!this.active) return;
    const hits = plan(this.def, b.index, this.insanity, this._plan, []);
    if (!hits.length) return;
    const beatLen = 60 / b.bpm;
    let c;
    try { c = getAudioContext(); } catch { return; }
    for (const h of hits) {
      const buf = sampleIfLoaded(clipKey(h));
      if (!buf) continue;
      const long = h.sound === ScoreSound.Whisper || h.sound === ScoreSound.Scream;
      const voices = long ? this._longVoices : this._beatVoices;
      const i = long ? this._nextLong : this._nextBeat;
      if (long) this._nextLong = (i + 1) % LONG_VOICES; else this._nextBeat = (i + 1) % BEAT_VOICES;
      const at = Math.max(c.currentTime, b.time + h.offset * beatLen);

      if (voices[i]) stopSrc(voices[i].src, at);
      const src = c.createBufferSource();
      src.buffer = buf;
      const g = c.createGain();
      g.gain.value = h.gain;
      let node = src;
      if (h.pan && typeof c.createStereoPanner === "function") {
        const p = c.createStereoPanner();
        p.pan.value = h.pan;
        src.connect(p);
        node = p;
      }
      node.connect(g);
      g.connect(getMasterGain());
      src.start(at);
      const v = { src, at };
      voices[i] = v;
      src.addEventListener("ended", () => {
        if (voices[i] === v) voices[i] = null;
        try { src.disconnect(); g.disconnect(); } catch {   }
      });
      this.hitsScheduled++;
    }
  }

  _onUnscheduled(after) {
    for (const voices of [this._beatVoices, this._longVoices]) {
      for (let i = 0; i < voices.length; i++) {
        const v = voices[i];
        if (v && v.at > after) { stopSrc(v.src); voices[i] = null; }
      }
    }
  }

  stop() {
    this._gen++;
    for (const u of this._unsubs) u();
    this._unsubs = [];
    this._onUnscheduled(-Infinity);
    if (this._loop) {
      const l = this._loop;
      for (const s of [l.theme, l.warped]) if (s) { stopSrc(s); try { s.disconnect(); } catch {   } }
      try { l.lp.disconnect(); l.themeGain.disconnect(); l.warpedGain?.disconnect(); } catch {   }
    }
    if (this._ext) { try { this._ext.lp.disconnect(); this._ext.gain.disconnect(); } catch {   } }
    rhythm.setBeepQuiet("score", false);
    const keepHits = this.hitsScheduled;
    this._reset();
    this.hitsScheduled = keepHits;
  }
}

export const sanityScore = new SanityScorePlayer();
