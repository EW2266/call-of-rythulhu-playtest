export const SCENE_MUSIC = {
  _class: "SceneMusicDef",
  cues: [
    { id: "intro", bpm: 60, loop: true, gain: 0.7 },
    { id: "select", bpm: 55, loop: true, gain: 0.7 },
    { id: "boss", bpm: 60, loop: true, gain: 0.8 },
    { id: "death", bpm: 60, loop: false, gain: 0.75 },
    { id: "dead", bpm: 90, loop: true, gain: 0.7 },
  ],
  fadeOutSeconds: 1.2,
  fadeInSeconds: 0.25,
  bossDuck: 0.25,
};
