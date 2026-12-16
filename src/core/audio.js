let ctx = null;
let masterGain = null;
let musicGain = null;
let musicDuck = null;
let activeMusicSource = null;

export function getAudioContext() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC();
    masterGain = ctx.createGain();
    masterGain.gain.value = 0.4;
    masterGain.connect(ctx.destination);
    musicGain = ctx.createGain();
    musicGain.gain.value = 0.7;
    musicDuck = ctx.createGain();
    musicDuck.gain.value = 1;
    musicGain.connect(musicDuck);
    musicDuck.connect(masterGain);
  }
  return ctx;
}

export async function resumeAudio() {
  const c = getAudioContext();
  if (c.state === "suspended") await c.resume();
  return c;
}

export function now() {
  return getAudioContext().currentTime;
}

export function scheduleBeep(when, { freq = 880, duration = 0.05, gain = 0.6, type = "square" } = {}) {
  const c = getAudioContext();
  const osc = c.createOscillator();
  const env = c.createGain();
  osc.type = type;
  osc.frequency.value = freq;

  env.gain.setValueAtTime(0, when);
  env.gain.linearRampToValueAtTime(gain, when + 0.005);
  env.gain.exponentialRampToValueAtTime(0.0001, when + duration);

  osc.connect(env);
  env.connect(masterGain);

  osc.start(when);
  osc.stop(when + duration + 0.02);
}

export function setMasterVolume(v) {
  if (masterGain) masterGain.gain.value = Math.max(0, Math.min(1, v));
}

export function getMasterGain() {
  getAudioContext();
  return masterGain;
}

let _duckTarget = 1;
export function duckMusic(share) {
  const target = Math.max(0, Math.min(1, share));
  _duckTarget = target;
  if (!musicDuck) return;
  const g = musicDuck.gain, t = ctx.currentTime;
  const from = g.value;
  if (typeof g.cancelAndHoldAtTime === "function") g.cancelAndHoldAtTime(t);
  else { g.cancelScheduledValues(t); g.setValueAtTime(from, t); }
  g.linearRampToValueAtTime(target, t + Math.max(0.01, Math.abs(target - from) * 0.6));
}

export function musicDuckTarget() { return _duckTarget; }

export function setMusicVolume(v) {
  if (musicGain) musicGain.gain.value = Math.max(0, Math.min(1, v));
}

export function getMusicBus() {
  getAudioContext();
  return musicGain;
}

export function playMusic(audioBuffer, startAt = null, dest = null) {
  const c = getAudioContext();
  stopMusic();
  const src = c.createBufferSource();
  src.buffer = audioBuffer;
  src.connect(dest ?? musicGain);
  const when = startAt ?? c.currentTime + 0.05;
  src.start(when);
  activeMusicSource = src;
  return { source: src, startTime: when };
}

export function stopMusic() {
  if (!activeMusicSource) return;
  try { activeMusicSource.stop(); } catch {   }
  try { activeMusicSource.disconnect(); } catch {   }
  activeMusicSource = null;
}

const _samples = new Map();

export function loadSample(key) {
  if (_samples.has(key)) return _samples.get(key);
  const p = (async () => {
    const { AUDIO_ASSETS } = await import("../data/assets.js");
    const entry = AUDIO_ASSETS[key];
    if (!entry) return null;
    const probe = typeof document !== "undefined" ? document.createElement("audio") : null;
    const urls = entry.urls.filter(u => {
      if (!probe) return true;
      const type = u.endsWith(".ogg") ? "audio/ogg" : u.endsWith(".m4a") ? "audio/mp4" : "";
      return !type || probe.canPlayType(type) !== "";
    });
    for (const url of urls) {
      try {
        const res = await fetch(url);
        if (!res.ok) continue;
        return await getAudioContext().decodeAudioData(await res.arrayBuffer());
      } catch {   }
    }
    return null;
  })();

  p.then(b => { p._buffer = b; });
  _samples.set(key, p);
  return p;
}

export function sampleIfLoaded(key) {
  const p = loadSample(key);
  return p._buffer !== undefined ? p._buffer : (p.then(b => { p._buffer = b; }), null);
}

export function playSample(key, { gain = 1, when = null } = {}) {
  const buf = sampleIfLoaded(key);
  if (!buf) return false;
  const c = getAudioContext();
  const src = c.createBufferSource();
  src.buffer = buf;
  const g = c.createGain();
  g.gain.value = gain;
  src.connect(g);
  g.connect(masterGain);
  src.start(when ?? c.currentTime);
  return true;
}
