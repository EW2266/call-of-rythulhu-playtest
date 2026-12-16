import { getAudioContext, scheduleBeep, now } from "./audio.js";
import { events } from "./events.js";

const SCHEDULE_INTERVAL_MS = 25;
const LOOKAHEAD_S = 0.1;

export class RhythmManager {
  constructor() {
    this.bpm = 60;
    this.running = false;
    this.startTime = 0;
    this.nextBeatIndex = 0;
    this.scheduledBeats = [];
    this._timerId = null;
    this._beepEnabled = true;

    this._quiet = new Set();

    this._onScheduled = new Set();
    this._onUnscheduled = new Set();
  }

  onScheduled(fn) { this._onScheduled.add(fn); return () => this._onScheduled.delete(fn); }

  onUnscheduled(fn) { this._onUnscheduled.add(fn); return () => this._onUnscheduled.delete(fn); }

  _notifyUnscheduled(after) {
    for (const fn of this._onUnscheduled) {
      try { fn(after); } catch (e) { console.error(e); }
    }
  }

  get beatDuration() {
    return 60 / this.bpm;
  }

  start({ bpm = 60, startTime = null } = {}) {
    if (this.running) return;
    this.bpm = bpm;
    this.startTime = startTime ?? now() + 0.1;

    this.nextBeatIndex = 0;
    const t = now();
    if (this.startTime < t) {
      this.nextBeatIndex = Math.ceil((t - this.startTime) / this.beatDuration);
    }
    this.scheduledBeats = [];
    this.running = true;
    this._timerId = setInterval(() => this._scheduleAhead(), SCHEDULE_INTERVAL_MS);
    this._scheduleAhead();
  }

  stop() {
    if (!this.running) return;
    this.running = false;
    if (this._timerId !== null) {
      clearInterval(this._timerId);
      this._timerId = null;
    }
    this.scheduledBeats = [];
    this._notifyUnscheduled(-Infinity);
  }

  setBpm(bpm) {

    if (!this.running) {
      this.bpm = bpm;
      return;
    }
    const t = now();
    const elapsedBeats = (t - this.startTime) / this.beatDuration;
    this.bpm = bpm;
    this.startTime = t - elapsedBeats * this.beatDuration;

    this.scheduledBeats = this.scheduledBeats.filter(b => b.time <= t);
    this.nextBeatIndex = Math.ceil(elapsedBeats);
    this._notifyUnscheduled(t);
  }

  rebase({ bpm, startTime }) {
    if (!this.running) {
      this.start({ bpm, startTime });
      return;
    }
    this.bpm = bpm;
    this.startTime = startTime;

    const t = now();
    this.scheduledBeats = this.scheduledBeats.filter(b => b.time <= t);
    this._notifyUnscheduled(t);

    this.nextBeatIndex = 0;
    if (this.startTime < t) {
      this.nextBeatIndex = Math.ceil((t - this.startTime) / this.beatDuration);
    }
    this._scheduleAhead();
  }

  setBeepEnabled(enabled) {
    this._beepEnabled = enabled;
  }

  setBeepQuiet(reason, on) {
    if (on) this._quiet.add(reason); else this._quiet.delete(reason);
  }

  get beepsAudible() { return this._beepEnabled && this._quiet.size === 0; }

  _beatTime(index) {
    return this.startTime + index * this.beatDuration;
  }

  _scheduleAhead() {
    if (!this.running) return;
    const horizon = now() + LOOKAHEAD_S;
    while (this._beatTime(this.nextBeatIndex) < horizon) {
      const time = this._beatTime(this.nextBeatIndex);
      const index = this.nextBeatIndex;
      if (this.beepsAudible) {

        const isDownbeat = index % 4 === 0;
        scheduleBeep(time, {
          freq: isDownbeat ? 1320 : 880,
          gain: isDownbeat ? 0.7 : 0.5,
          duration: 0.05,
        });
      }
      this.scheduledBeats.push({ index, time });
      this.nextBeatIndex++;
      if (this._onScheduled.size) {
        const info = { index, time, bpm: this.bpm };
        for (const fn of this._onScheduled) {
          try { fn(info); } catch (e) { console.error(e); }
        }
      }
    }
  }

  update() {
    if (!this.running) return;
    const t = now();
    while (this.scheduledBeats.length && this.scheduledBeats[0].time <= t) {
      const beat = this.scheduledBeats.shift();
      events.emit("beat", { index: beat.index, time: beat.time, bpm: this.bpm });
    }
  }

  getBeatProgress() {
    if (!this.running) return 0;
    const t = now() - this.startTime;
    const phase = (t / this.beatDuration) % 1;
    return phase < 0 ? phase + 1 : phase;
  }

  getBeatPos() {
    if (!this.running) return NaN;
    return (now() - this.startTime) / this.beatDuration;
  }

  getCurrentBeat() {
    if (!this.running) return 0;
    return Math.floor((now() - this.startTime) / this.beatDuration);
  }

  getNearestBeat() {
    if (!this.running) return 0;
    const x = (now() - this.startTime) / this.beatDuration;
    return Math.sign(x) * Math.round(Math.abs(x));
  }

  isOnBeat(windowMs = 100) {
    if (!this.running) return false;
    const phase = this.getBeatProgress();
    const distance = Math.min(phase, 1 - phase) * this.beatDuration * 1000;
    return distance <= windowMs;
  }
}

export const rhythm = new RhythmManager();

export function mod4(i) {
  return ((i % 4) + 4) % 4;
}
