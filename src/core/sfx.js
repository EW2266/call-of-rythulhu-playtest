import { getAudioContext, getMasterGain } from "./audio.js";

let sfxGain = null;
let noiseBuffer = null;
let droneSource = null;

function ensureSfx() {
  const ctx = getAudioContext();
  if (!sfxGain) {
    sfxGain = ctx.createGain();
    sfxGain.gain.value = 0.45;
    sfxGain.connect(getMasterGain());
  }
  return { ctx, bus: sfxGain };
}

function getNoise(ctx) {
  if (!noiseBuffer) {
    const len = Math.floor(ctx.sampleRate * 1.0);
    noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  }
  return noiseBuffer;
}

function adsr(gainNode, when, peak, attack, decay) {
  const g = gainNode.gain;
  g.cancelScheduledValues(when);
  g.setValueAtTime(0.0001, when);
  g.exponentialRampToValueAtTime(Math.max(0.001, peak), when + Math.max(0.001, attack));
  g.exponentialRampToValueAtTime(0.0001, when + Math.max(attack + 0.01, attack + decay));
}

function playShotgun({ onBeat } = {}) {
  const { ctx, bus } = ensureSfx();
  const when = ctx.currentTime;
  const peak = onBeat ? 0.55 : 0.4;

  const noise = ctx.createBufferSource();
  noise.buffer = getNoise(ctx);
  const bp = ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = onBeat ? 950 : 700;
  bp.Q.value = 1.0;
  const ng = ctx.createGain();
  adsr(ng, when, peak, 0.002, 0.09);
  noise.connect(bp).connect(ng).connect(bus);
  noise.start(when); noise.stop(when + 0.15);

  const osc = ctx.createOscillator();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(130, when);
  osc.frequency.exponentialRampToValueAtTime(45, when + 0.09);
  const og = ctx.createGain();
  adsr(og, when, peak * 0.6, 0.002, 0.12);
  osc.connect(og).connect(bus);
  osc.start(when); osc.stop(when + 0.15);
}

function playFireball({ onBeat } = {}) {
  const { ctx, bus } = ensureSfx();
  const when = ctx.currentTime;
  const dur = onBeat ? 0.38 : 0.28;

  const noise = ctx.createBufferSource();
  noise.buffer = getNoise(ctx);
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.setValueAtTime(onBeat ? 2600 : 1700, when);
  lp.frequency.exponentialRampToValueAtTime(280, when + dur);
  lp.Q.value = 2;
  const ng = ctx.createGain();
  adsr(ng, when, 0.45, 0.01, dur);
  noise.connect(lp).connect(ng).connect(bus);
  noise.start(when); noise.stop(when + dur + 0.05);

  const osc = ctx.createOscillator();
  osc.type = "sawtooth";
  osc.frequency.setValueAtTime(85, when);
  osc.frequency.exponentialRampToValueAtTime(38, when + dur * 0.8);
  const og = ctx.createGain();
  adsr(og, when, 0.32, 0.005, dur);
  osc.connect(og).connect(bus);
  osc.start(when); osc.stop(when + dur + 0.05);
}

function playPulseDrum({ onBeat } = {}) {
  const { ctx, bus } = ensureSfx();
  const when = ctx.currentTime;
  const peak = onBeat ? 0.55 : 0.35;

  const osc = ctx.createOscillator();
  osc.type = "sine";
  osc.frequency.setValueAtTime(onBeat ? 220 : 160, when);
  osc.frequency.exponentialRampToValueAtTime(55, when + 0.16);
  const og = ctx.createGain();
  adsr(og, when, peak, 0.002, 0.20);
  osc.connect(og).connect(bus);
  osc.start(when); osc.stop(when + 0.25);

  const click = ctx.createBufferSource();
  click.buffer = getNoise(ctx);
  const cg = ctx.createGain();
  adsr(cg, when, 0.3, 0.001, 0.02);
  click.connect(cg).connect(bus);
  click.start(when); click.stop(when + 0.04);
}

function playHeartPistol({ onBeat, crit } = {}) {
  const { ctx, bus } = ensureSfx();
  const when = ctx.currentTime;

  const osc = ctx.createOscillator();
  osc.type = "square";
  osc.frequency.setValueAtTime(crit ? 1600 : (onBeat ? 1100 : 800), when);
  osc.frequency.exponentialRampToValueAtTime(crit ? 600 : 200, when + 0.06);
  const og = ctx.createGain();
  adsr(og, when, crit ? 0.55 : 0.35, 0.001, 0.06);
  osc.connect(og).connect(bus);
  osc.start(when); osc.stop(when + 0.08);

  if (crit) {
    const bell = ctx.createOscillator();
    bell.type = "triangle";
    bell.frequency.setValueAtTime(1760, when);
    const bg = ctx.createGain();
    adsr(bg, when, 0.45, 0.002, 0.25);
    bell.connect(bg).connect(bus);
    bell.start(when); bell.stop(when + 0.3);
  }
}

function playTomeEchoes({ onBeat } = {}) {
  const { ctx, bus } = ensureSfx();
  const when = ctx.currentTime;

  const freqs = onBeat ? [523.25, 783.99, 1046.5] : [330, 220];
  for (let i = 0; i < freqs.length; i++) {
    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freqs[i], when);
    osc.detune.value = (i % 2 === 0 ? -4 : 4);
    const g = ctx.createGain();
    adsr(g, when, onBeat ? 0.32 : 0.22, 0.01, onBeat ? 0.4 : 0.18);
    osc.connect(g).connect(bus);
    osc.start(when);
    osc.stop(when + (onBeat ? 0.5 : 0.22));
  }
}

function playSigilTrap({ onBeat } = {}) {
  const { ctx, bus } = ensureSfx();
  const when = ctx.currentTime;

  const osc = ctx.createOscillator();
  osc.type = "sine";
  osc.frequency.setValueAtTime(onBeat ? 220 : 165, when);
  osc.frequency.exponentialRampToValueAtTime(onBeat ? 660 : 330, when + 0.2);
  const lfo = ctx.createOscillator();
  lfo.type = "sine";
  lfo.frequency.value = 18;
  const lfoGain = ctx.createGain();
  lfoGain.gain.value = onBeat ? 40 : 22;
  lfo.connect(lfoGain).connect(osc.frequency);
  const g = ctx.createGain();
  adsr(g, when, onBeat ? 0.4 : 0.25, 0.01, 0.25);
  osc.connect(g).connect(bus);
  osc.start(when); osc.stop(when + 0.3);
  lfo.start(when); lfo.stop(when + 0.3);
}

function playDroneBeam({ onBeat } = {}) {
  const { ctx, bus } = ensureSfx();
  const when = ctx.currentTime;
  const osc1 = ctx.createOscillator();
  const osc2 = ctx.createOscillator();
  osc1.type = "sawtooth";
  osc2.type = "sine";
  osc1.frequency.setValueAtTime(onBeat ? 220 : 160, when);
  osc1.frequency.exponentialRampToValueAtTime(onBeat ? 330 : 240, when + 0.15);
  osc2.frequency.setValueAtTime((onBeat ? 220 : 160) * 1.5, when);
  const g = ctx.createGain();
  adsr(g, when, 0.3, 0.02, 0.32);
  osc1.connect(g);
  osc2.connect(g);
  g.connect(bus);
  osc1.start(when); osc1.stop(when + 0.4);
  osc2.start(when); osc2.stop(when + 0.4);
}

function playBoneFlute({ onBeat } = {}) {
  const { ctx, bus } = ensureSfx();
  const when = ctx.currentTime;

  const root = onBeat ? 880 : 660;
  const osc = ctx.createOscillator();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(root, when);
  osc.frequency.exponentialRampToValueAtTime(root * 1.06, when + 0.06);
  osc.frequency.exponentialRampToValueAtTime(root * 0.78, when + 0.18);

  const vib = ctx.createOscillator();
  vib.frequency.value = 6;
  const vibGain = ctx.createGain();
  vibGain.gain.value = 4;
  vib.connect(vibGain).connect(osc.frequency);
  const g = ctx.createGain();
  adsr(g, when, onBeat ? 0.35 : 0.22, 0.015, 0.2);
  osc.connect(g).connect(bus);
  osc.start(when); osc.stop(when + 0.25);
  vib.start(when); vib.stop(when + 0.25);
}

function playPendulumScythe({ onBeat } = {}) {
  const { ctx, bus } = ensureSfx();
  const when = ctx.currentTime;

  const noise = ctx.createBufferSource();
  noise.buffer = getNoise(ctx);
  const bp = ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.setValueAtTime(1400, when);
  bp.frequency.exponentialRampToValueAtTime(600, when + 0.12);
  bp.Q.value = 1.5;
  const ng = ctx.createGain();
  adsr(ng, when, onBeat ? 0.4 : 0.25, 0.005, 0.14);
  noise.connect(bp).connect(ng).connect(bus);
  noise.start(when); noise.stop(when + 0.18);

  if (onBeat) {
    const ping = ctx.createOscillator();
    ping.type = "square";
    ping.frequency.setValueAtTime(1320, when + 0.04);
    const pg = ctx.createGain();
    adsr(pg, when + 0.04, 0.25, 0.001, 0.1);
    ping.connect(pg).connect(bus);
    ping.start(when + 0.04); ping.stop(when + 0.18);
  }
}

const PLAYERS = {
  shotgun:          playShotgun,
  fireball:         playFireball,
  pulse_drum:       playPulseDrum,
  heart_pistol:     playHeartPistol,
  tome_echoes:      playTomeEchoes,
  sigil_trap:       playSigilTrap,
  drone_beam:       playDroneBeam,
  bone_flute:       playBoneFlute,
  pendulum_scythe:  playPendulumScythe,
};

export function playWeaponSfx(weaponId, opts) {
  const p = PLAYERS[weaponId];
  if (!p) return;
  try { p(opts); } catch (err) {

    console.warn("sfx failed:", weaponId, err);
  }
}

export function setSfxVolume(v) {
  if (sfxGain) sfxGain.gain.value = Math.max(0, Math.min(1, v));
}
