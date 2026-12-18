// Entry. Mouse + keyboard input, scene mgr, UI overlay, game loop.

import { initInput, endFrame } from "./core/input.js";
import { sceneManager } from "./core/scene.js";
import { rhythm } from "./core/rhythm.js";
import { resumeAudio, loadSample } from "./core/audio.js";
import { ui } from "./ui/uiManager.js";
import { applySettings, loadSettings } from "./ui/settingsMenu.js";
import { updateParticles } from "./core/particles.js";
import { loadSprites, loadSpriteGroup } from "./core/sprite.js";
import { cutsceneFlags } from "./ui/cutscene.js";
import { tickStep, timeScale } from "./core/stageLook.js";
import { renderScene, setGrainSource, noteFrame } from "./core/postFx.js";
import { TitleScene } from "./scenes/titleScene.js";
import { madness } from "./core/madness.js";
import { madnessScreen } from "./core/madnessScreen.js";
import { madnessLies } from "./core/madnessLies.js";
import { sanityScore } from "./core/sanityScore.js";

const canvas = document.getElementById("game-canvas");
const ctx = canvas.getContext("2d");
const overlay = document.getElementById("start-overlay");

initInput(canvas);
// Start the art downloading now, not on the first click: on a slow host (the
// GitHub Pages playtest) the time spent on the start overlay counts. The
// intro's panels go first; New Run waits for the rest (ui/runGate.js).
if (cutsceneFlags.autoPlay) loadSpriteGroup("cutscenes");
loadSprites();
// Settings "Film Grain" (Phase 6.4) switches the stage grade's grain.
setGrainSource(() => loadSettings().filmGrain !== false);

let started = false;
let lastFrame = 0;

async function start() {
  if (started) return;
  started = true;
  overlay.classList.add("hidden");
  // This click/key is the user gesture that unlocks audio. Some keys (Esc)
  // don't count as one, and resume() then never settles: don't wait on it
  // for long. The intro still plays (it runs on frame time while the
  // AudioContext is locked) and the next click/key unlocks the sound.
  const unlock = resumeAudio().catch(() => {});
  // The intro's music and panels, while the font loads.
  if (cutsceneFlags.autoPlay) { loadSample("scene_intro"); loadSpriteGroup("cutscenes"); }
  await Promise.race([unlock, new Promise(r => setTimeout(r, 400))]);
  applySettings();
  // Canvas fillText silently falls back if the face isn't loaded yet, so
  // block on the marker font (it's small and local) before the first frame.
  try { await document.fonts.load("16px 'COR Marker'"); } catch { /* fallback: monospace */ }
  // Kick off sprite preload but don't block the title screen — it'll render
  // procedurally for the first frame and swap to sprites as they arrive.
  loadSprites();
  sceneManager.switch(new TitleScene());
  lastFrame = performance.now();
  requestAnimationFrame(loop);
}

overlay.addEventListener("click", start);
window.addEventListener("keydown", start);
// Any later gesture retries the unlock (a no-op once audio runs).
for (const ev of ["pointerdown", "keydown"]) {
  window.addEventListener(ev, () => { if (started) resumeAudio().catch(() => {}); });
}

window.addEventListener("keydown", (e) => {
  if (!started) return;
  let key = (e.key || "").toLowerCase();
  if (key === " ") key = "space";
  if (key === "esc") key = "escape";
  ui.onKey(key);
});

canvas.addEventListener("click", (e) => {
  if (!started) return;
  const rect = canvas.getBoundingClientRect();
  const x = (e.clientX - rect.left) * (canvas.width / rect.width);
  const y = (e.clientY - rect.top) * (canvas.height / rect.height);
  ui.onClick(x, y);
});

canvas.addEventListener("wheel", (e) => {
  if (!started) return;
  const rect = canvas.getBoundingClientRect();
  const x = (e.clientX - rect.left) * (canvas.width / rect.width);
  const y = (e.clientY - rect.top) * (canvas.height / rect.height);
  // UI overlays consume scroll first (e.g. shop list). Otherwise the active
  // scene gets a chance — RunScene uses this to cycle the interaction
  // selector when multiple things are in range.
  if (ui.onWheel(e.deltaY, x, y)) { e.preventDefault(); return; }
  const scene = sceneManager.current;
  if (scene && typeof scene.onWheel === "function") {
    if (scene.onWheel(e.deltaY, x, y)) e.preventDefault();
  }
}, { passive: false });

// Frame-time probe (tests/perf.smoke.mjs reads it): JS time spent in each
// frame's update + render. A running sum, no allocation.
const perf = { frames: 0, ms: 0, reset() { this.frames = 0; this.ms = 0; } };

// Tests: `hold(true)` parks the rAF loop (it keeps scheduling but runs no
// frames) so a test can pump frames itself with a deterministic clock.
let held = false;
function hold(on) { held = !!on; }

window.__game = { sceneManager, rhythm, ui, perf, frame, hold, madness, madnessScreen, sanityScore, madnessLies };

/** One frame of the game loop (rAF calls it; tests may pump it directly). */
function frame(dt) {
  const t0 = performance.now();
  rhythm.update();
  const paused = ui.isCapturingInput();
  // Cardboard arrow in menus (overlays or menu scenes), doodle crosshair
  // for gameplay aiming.
  canvas.classList.toggle("menu-cursor", paused || !!sceneManager.current?.menuCursor);
  // Game time (Unity GameTime.Dt): 0 under a modal overlay or a freeze
  // frame (stageLook.timeScale). Under a freeze the scene still runs, at
  // dt 0, so input is read and nothing is lost; under an overlay it is
  // skipped (web's pause), and beat-counters resync via onFrozen.
  const gameDt = dt * timeScale(paused);
  // Stop-motion step: latched once per frame, held while game time stands.
  tickStep(gameDt);
  if (!paused) {
    sceneManager.update(gameDt);
    updateParticles(gameDt);
  } else {
    sceneManager.current?.onFrozen?.();
  }
  // Presentation on real (unscaled) time: the stage camera keeps easing
  // through freezes and pause (Unity StageCamera.LateUpdate, UnscaledDt).
  sceneManager.current?.tickUnscaled?.(dt);
  ui.update(dt);

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  // World layer -> post (grade) -> HUD, then the overlay stack on top.
  renderScene(sceneManager.current, ctx);
  ui.render(ctx);

  endFrame();
  perf.frames++;
  perf.ms += performance.now() - t0;
}

function loop(t) {
  const dt = Math.min(0.05, (t - lastFrame) / 1000);
  // The real pace: an automatic "full" grade drops to "lite" if the run's frames stay slow.
  if (!held) noteFrame(t - lastFrame, sceneManager.current);
  lastFrame = t;
  if (!held) frame(dt);
  requestAnimationFrame(loop);
}
