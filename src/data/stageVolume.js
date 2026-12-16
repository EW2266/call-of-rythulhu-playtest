export const STAGE_VOLUME = {
  ColorAdjustments: {
    active: true,
    postExposure: { override: false, value: 0 },
    contrast: { override: true, value: 8 },
    colorFilter: {
      override: true,
      value: { r: 1, g: 0.94, b: 0.84, a: 1 },
    },
    hueShift: { override: false, value: 0 },
    saturation: { override: true, value: 6 },
  },
  Vignette: {
    active: true,
    color: {
      override: true,
      value: { r: 0.11, g: 0.06, b: 0.03, a: 1 },
    },
    center: {
      override: false,
      value: { x: 0.5, y: 0.5 },
    },
    intensity: { override: true, value: 0.36 },
    smoothness: { override: true, value: 0.5 },
    rounded: { override: true, value: 0 },
  },
  FilmGrain: {
    active: true,
    type: { override: true, value: 4 },
    intensity: { override: true, value: 0.22 },
    response: { override: true, value: 0.8 },
    texture: {
      override: false,
      value: { fileID: 0 },
    },
  },
};
