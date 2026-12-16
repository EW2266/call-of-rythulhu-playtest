export const GRID_COLS = 12;
export const GRID_ROWS = 6;

export const LAYOUTS = [

  {
    id: "open-field", kind: "Combat",
    obstacles: [],
    spawns: [
      { u: 0.72, v: 0.25 }, { u: 0.78, v: 0.70 }, { u: 0.45, v: 0.20 },
      { u: 0.40, v: 0.78 }, { u: 0.62, v: 0.50 },
    ],
  },
  {
    id: "twin-pillars", kind: "Combat",
    obstacles: [
      { u: 0.35, v: 0.50 }, { u: 0.65, v: 0.50 },
    ],
    spawns: [
      { u: 0.50, v: 0.18 }, { u: 0.50, v: 0.82 }, { u: 0.82, v: 0.30 },
      { u: 0.82, v: 0.70 }, { u: 0.50, v: 0.50 },
    ],
  },

  {

    id: "twin-ramparts", kind: "Combat",
    walls: [
      "",
      "..###...###",
      "",
      "",
      "..###...###",
    ],
    spawns: [
      { u: 0.50, v: 0.50 }, { u: 0.30, v: 0.50, arch: "ranged" },
      { u: 0.72, v: 0.50 }, { u: 0.85, v: 0.18 }, { u: 0.85, v: 0.82 },
    ],
  },
  {

    id: "cross-fort", kind: "Combat",
    walls: [
      "",
      ".....##",
      "...######",
      ".....##",
    ],
    spawns: [
      { u: 0.20, v: 0.22 }, { u: 0.80, v: 0.22, arch: "ranged" },
      { u: 0.20, v: 0.78, arch: "ranged" }, { u: 0.80, v: 0.78 },
      { u: 0.50, v: 0.10 },
    ],
  },
  {

    id: "corner-hooks", kind: "Combat",
    walls: [
      "",
      ".##.......",
      ".#.......#",
      ".#.......#",
      ".......##.",
    ],
    spawns: [
      { u: 0.30, v: 0.30 }, { u: 0.70, v: 0.70 },
      { u: 0.85, v: 0.30, arch: "bomber" }, { u: 0.15, v: 0.70, arch: "bomber" },
      { u: 0.50, v: 0.50 },
    ],
  },
  {

    id: "slalom", kind: "Combat", minDifficulty: 2,
    walls: [
      "",
      "...#....#",
      "...#....#.",
      ".#...#...#",
      ".#...#...#",
    ],
    spawns: [
      { u: 0.30, v: 0.20, arch: "ranged" }, { u: 0.62, v: 0.80 },
      { u: 0.85, v: 0.50 }, { u: 0.46, v: 0.50, arch: "melee" },
      { u: 0.72, v: 0.20, arch: "melee" },
    ],
  },
  {

    id: "broken-keep", kind: "Combat", minDifficulty: 2,
    walls: [
      "",
      "...##.##",
      "...#....#",
      "...#....#",
      "...##.##",
    ],
    spawns: [
      { u: 0.50, v: 0.50, arch: "brood" }, { u: 0.15, v: 0.25 },
      { u: 0.15, v: 0.75 }, { u: 0.88, v: 0.50, arch: "ranged" },
    ],
  },
  {
    id: "diamond-cross", kind: "Combat",
    obstacles: [
      { u: 0.50, v: 0.26 }, { u: 0.50, v: 0.74 },
      { u: 0.28, v: 0.50 }, { u: 0.72, v: 0.50 },
    ],
    spawns: [
      { u: 0.50, v: 0.50 }, { u: 0.22, v: 0.22 }, { u: 0.78, v: 0.22 },
      { u: 0.22, v: 0.78 }, { u: 0.78, v: 0.78 },
    ],
  },
  {
    id: "mid-corridor", kind: "Combat",
    obstacles: [
      { u: 0.38, v: 0.30 }, { u: 0.55, v: 0.30 },
      { u: 0.38, v: 0.70 }, { u: 0.55, v: 0.70 },
    ],
    spawns: [
      { u: 0.80, v: 0.50, arch: "ranged" }, { u: 0.75, v: 0.20 },
      { u: 0.75, v: 0.80 }, { u: 0.46, v: 0.50 },
    ],
  },
  {
    id: "corner-bunkers", kind: "Combat",
    obstacles: [
      { u: 0.22, v: 0.24 }, { u: 0.78, v: 0.24 },
      { u: 0.22, v: 0.76 }, { u: 0.78, v: 0.76 },
    ],
    spawns: [
      { u: 0.30, v: 0.32, arch: "ranged" }, { u: 0.70, v: 0.68, arch: "ranged" },
      { u: 0.50, v: 0.35 }, { u: 0.50, v: 0.65 }, { u: 0.70, v: 0.32 },
    ],
  },
  {
    id: "center-wall", kind: "Combat", minDifficulty: 2,
    obstacles: [
      { u: 0.50, v: 0.30 }, { u: 0.50, v: 0.48 },
      { u: 0.50, v: 0.66 },
    ],
    spawns: [
      { u: 0.72, v: 0.28, arch: "bomber" }, { u: 0.72, v: 0.72, arch: "bomber" },
      { u: 0.85, v: 0.50, arch: "ranged" }, { u: 0.62, v: 0.50 },
    ],
  },
  {
    id: "east-ambush", kind: "Combat", minDifficulty: 2,
    obstacles: [
      { u: 0.62, v: 0.26 }, { u: 0.62, v: 0.74 },
      { u: 0.80, v: 0.50 },
    ],
    spawns: [
      { u: 0.70, v: 0.26, arch: "ranged" }, { u: 0.70, v: 0.74, arch: "ranged" },
      { u: 0.88, v: 0.32 }, { u: 0.88, v: 0.68 }, { u: 0.55, v: 0.50, arch: "bomber" },
    ],
  },
  {
    id: "brood-nest", kind: "Combat", minDifficulty: 2,
    obstacles: [
      { u: 0.62, v: 0.38 }, { u: 0.62, v: 0.62 },
      { u: 0.75, v: 0.50 },
    ],
    spawns: [
      { u: 0.70, v: 0.50, arch: "brood" }, { u: 0.35, v: 0.25 },
      { u: 0.35, v: 0.75 }, { u: 0.85, v: 0.25, arch: "brine" },
    ],
  },
  {
    id: "scatter-yard", kind: "Combat",
    obstacles: [
      { u: 0.30, v: 0.32 }, { u: 0.58, v: 0.22 },
      { u: 0.44, v: 0.62 }, { u: 0.74, v: 0.66 },
      { u: 0.80, v: 0.30 },
    ],
    spawns: [
      { u: 0.66, v: 0.44 }, { u: 0.30, v: 0.72 }, { u: 0.88, v: 0.50 },
      { u: 0.52, v: 0.32 },
    ],
  },
  {
    id: "zigzag-gauntlet", kind: "Combat", minDifficulty: 2,
    obstacles: [
      { u: 0.32, v: 0.30 }, { u: 0.48, v: 0.62 },
      { u: 0.64, v: 0.30 }, { u: 0.80, v: 0.62 },
    ],
    spawns: [
      { u: 0.40, v: 0.75, arch: "melee" }, { u: 0.56, v: 0.22, arch: "melee" },
      { u: 0.72, v: 0.75, arch: "melee" }, { u: 0.88, v: 0.28, arch: "ranged" },
    ],
  },

  {
    id: "arena-flanks", kind: "Boss",
    obstacles: [
      { u: 0.28, v: 0.30 }, { u: 0.28, v: 0.70 },
    ],
    spawns: [],
  },
  {
    id: "arena-tombyard", kind: "Boss",
    obstacles: [
      { u: 0.25, v: 0.28 }, { u: 0.25, v: 0.72 },
      { u: 0.42, v: 0.50 },
    ],
    spawns: [],
  },

  {
    id: "vault-plain", kind: "Treasure",
    obstacles: [],
    spawns: [],
  },
  {
    id: "vault-guarded", kind: "Treasure",
    obstacles: [
      { u: 0.38, v: 0.36 }, { u: 0.62, v: 0.36 },
    ],
    spawns: [],
  },
  {

    id: "vault-pocket", kind: "Treasure",
    walls: [
      "",
      "....####",
      "....#..#",
      "....#..#",
    ],
    spawns: [],
  },
];

export function pickLayout(kind, difficulty = 1, rand = Math.random) {
  const pool = LAYOUTS.filter(l => l.kind === kind && difficulty >= (l.minDifficulty ?? 0));
  if (!pool.length) return null;
  return pool[Math.floor(rand() * pool.length)];
}
