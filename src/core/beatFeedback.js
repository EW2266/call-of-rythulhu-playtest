import { realNow } from "./stageLook.js";

export const BeatFeedback = {

  lastOnBeat: false,

  lastAt: -Infinity,
};

export function reportBeat(onBeat) {
  BeatFeedback.lastOnBeat = !!onBeat;
  BeatFeedback.lastAt = realNow();
}

export function resetBeatFeedback() {
  BeatFeedback.lastOnBeat = false;
  BeatFeedback.lastAt = -Infinity;
}
