import { mulberry32 } from "./madnessScreen.js";
import { fnv1a } from "../rooms/runStages.js";
import { stageHash } from "./stageLook.js";

const INT_MAX = 2147483647;

export class LieDice {
  constructor(runSeed) {
    this._rng = mulberry32(fnv1a(`${runSeed ?? 0}:lies`));

    this.scramble = false;

    this.sanLie = 0;

    this.ghostDx = 0;
    this.ghostDy = 0;

    this.seed = 0;
  }

  get ghost() { return this.ghostDx !== 0 || this.ghostDy !== 0; }

  beat(d, tier, downbeat) {
    const rng = this._rng;
    this.seed = Math.trunc(rng() * INT_MAX);
    if (tier < 2) { this.scramble = false; this.sanLie = 0; this.ghostDx = this.ghostDy = 0; return; }
    this.scramble = rng() < d.hudScrambleChance;
    if (!downbeat) return;
    this.sanLie = 0;
    if (rng() < d.sanLieChance) {
      const n = 1 + Math.trunc(rng() * d.sanLieMax);
      this.sanLie = rng() < 0.5 ? -n : n;
    }
    this.ghostDx = this.ghostDy = 0;
    if (rng() < d.ghostRoomChance) {
      const side = Math.trunc(rng() * 4);
      this.ghostDx = side === 0 ? 1 : side === 1 ? -1 : 0;

      this.ghostDy = side === 2 ? 1 : side === 3 ? -1 : 0;
    }
  }
}

export function scrambleDigits(text, seed) {
  if (!text) return text;
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    if (ch >= 48 && ch <= 57) {
      const h = Math.trunc(Math.fround(Math.fround(Math.fround(stageHash(seed, i, 90) * 0.5) + 0.5) * 10));
      let d = Math.max(0, Math.min(9, h));
      if (d === ch - 48) d = (d + 7) % 10;
      out += String.fromCharCode(48 + d);
    } else out += text[i];
  }
  return out;
}
