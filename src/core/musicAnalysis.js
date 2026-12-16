import { getAudioContext } from "./audio.js";
import { t } from "./i18n.js";

const WINDOW = 1024;
const ANALYZE_SECONDS = 75;
const BPM_MIN = 60;
const BPM_MAX = 200;

export async function analyzeAudioFile(file, onProgress) {
  const arrayBuffer = await file.arrayBuffer();
  const ctx = getAudioContext();
  onProgress?.(t("music.decoding"));
  const audioBuffer = await ctx.decodeAudioData(arrayBuffer);

  const chanData = [];
  for (let ch = 0; ch < audioBuffer.numberOfChannels; ch++) chanData.push(audioBuffer.getChannelData(ch));
  const r = analyzeSamples(chanData, audioBuffer.sampleRate, onProgress);

  return {
    audioBuffer,
    bpm: r.bpm,
    firstBeatOffset: r.firstBeatOffset,
    duration: audioBuffer.duration,
  };
}

export function analyzeSamples(chanData, sampleRate, onProgress) {
  const channels = chanData.length;
  const totalLen = chanData[0].length;
  const analyzeLen = Math.min(totalLen, Math.floor(ANALYZE_SECONDS * sampleRate));

  onProgress?.(t("music.envelope"));

  const numFrames = Math.floor(analyzeLen / WINDOW);
  const energy = new Float32Array(numFrames);
  const invChan = 1 / channels;
  for (let f = 0; f < numFrames; f++) {
    let sum = 0;
    const start = f * WINDOW;
    for (let i = 0; i < WINDOW; i++) {
      let s = 0;
      for (let ch = 0; ch < channels; ch++) s += chanData[ch][start + i];
      s *= invChan;
      sum += s * s;
    }
    energy[f] = sum / WINDOW;
  }

  onProgress?.(t("music.detecting"));
  return detectTempo(energy, sampleRate / WINDOW);
}

export function detectTempo(energy, fps) {
  const numFrames = energy.length;

  const onset = new Float32Array(numFrames);
  for (let f = 1; f < numFrames; f++) {
    onset[f] = Math.max(0, energy[f] - energy[f - 1]);
  }

  let bestBpm = 120;
  let bestPhaseFrames = 0;
  let bestScore = -Infinity;
  for (let bpm = BPM_MIN; bpm <= BPM_MAX; bpm++) {
    const pf = (60 / bpm) * fps;
    const phaseSteps = Math.max(1, Math.round(pf));
    for (let phase = 0; phase < phaseSteps; phase++) {
      const s = comb(onset, phase, pf);
      if (s > bestScore) {
        bestScore = s;
        bestBpm = bpm;
        bestPhaseFrames = phase;
      }
    }
  }

  const firstBeatOffset = bestPhaseFrames / fps;

  return { bpm: refineDoubling(bestBpm, onset, fps), firstBeatOffset };
}

function comb(onset, phase, pf) {
  let s = 0;
  let count = 0;
  for (let k = 0; ; k++) {
    const f = Math.round(phase + k * pf);
    if (f >= onset.length) break;
    s += onset[f] + (f + 1 < onset.length ? onset[f + 1] : 0);
    count++;
  }
  return count > 0 ? s / Math.sqrt(count) : 0;
}

function refineDoubling(initialBpm, onset, fps) {
  const score = (bpm) => {
    const pf = (60 / bpm) * fps;
    let best = 0;
    const phases = Math.max(1, Math.round(pf));
    for (let phase = 0; phase < phases; phase++) best = Math.max(best, comb(onset, phase, pf));
    return best;
  };
  const base = score(initialBpm);

  if (initialBpm * 2 <= BPM_MAX && score(initialBpm * 2) > base * 1.10) return initialBpm * 2;

  if (initialBpm / 2 >= BPM_MIN && score(initialBpm / 2) > base * 1.25) return Math.round(initialBpm / 2);
  return initialBpm;
}

export function pickAudioFile() {
  return _pick(false).then(arr => arr[0] ?? null);
}

export function pickAudioFiles() {
  return _pick(true);
}

function _pick(multiple) {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "audio/*";
    if (multiple) input.multiple = true;
    input.onchange = () => resolve(Array.from(input.files ?? []));
    input.oncancel = () => resolve([]);
    input.click();
  });
}

export const MAX_TRACKS = 12;

export async function analyzePlaylist(files, onProgress) {
  const tracks = [];
  const n = Math.min(files.length, MAX_TRACKS);
  for (let i = 0; i < n; i++) {
    const f = files[i];
    const stamp = (msg) => onProgress?.(t("music.track", { i: i + 1, n, msg }));
    stamp(f.name);
    try {
      const r = await analyzeAudioFile(f, stamp);
      tracks.push({
        name: f.name,
        bpm: r.bpm,
        firstBeatOffset: r.firstBeatOffset,
        duration: r.duration,
        audioBuffer: r.audioBuffer,
      });
    } catch (err) {
      console.warn(`Failed to analyze ${f.name}:`, err);
    }
  }
  return tracks;
}
