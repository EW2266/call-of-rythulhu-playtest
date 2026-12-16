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

setGrainSource(() => loadSettings().filmGrain !== false);

let started = false;
let lastFrame = 0;

async function start() {
  if (started) return;
  started = true;
  overlay.classList.add("hidden");

  const unlock = resumeAudio().catch(() => {});

  if (cutsceneFlags.autoPlay) { loadSample("scene_intro"); loadSpriteGroup("cutscenes"); }
  await Promise.race([unlock, new Promise(r => setTimeout(r, 400))]);
  applySettings();

  try { await document.fonts.load("16px 'COR Marker'"); } catch {   }

  loadSprites();
  sceneManager.switch(new TitleScene());
  lastFrame = performance.now();
  requestAnimationFrame(loop);
}

overlay.addEventListener("click", start);
window.addEventListener("keydown", start);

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

  if (ui.onWheel(e.deltaY, x, y)) { e.preventDefault(); return; }
  const scene = sceneManager.current;
  if (scene && typeof scene.onWheel === "function") {
    if (scene.onWheel(e.deltaY, x, y)) e.preventDefault();
  }
}, { passive: false });

const perf = { frames: 0, ms: 0, reset() { this.frames = 0; this.ms = 0; } };

let held = false;
function hold(on) { held = !!on; }

window.__game = { sceneManager, rhythm, ui, perf, frame, hold, madness, madnessScreen, sanityScore, madnessLies };

function frame(dt) {
  const t0 = performance.now();
  rhythm.update();
  const paused = ui.isCapturingInput();

  canvas.classList.toggle("menu-cursor", paused || !!sceneManager.current?.menuCursor);

  const gameDt = dt * timeScale(paused);

  tickStep(gameDt);
  if (!paused) {
    sceneManager.update(gameDt);
    updateParticles(gameDt);
  } else {
    sceneManager.current?.onFrozen?.();
  }

  sceneManager.current?.tickUnscaled?.(dt);
  ui.update(dt);

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  renderScene(sceneManager.current, ctx);
  ui.render(ctx);

  endFrame();
  perf.frames++;
  perf.ms += performance.now() - t0;
}

function loop(t) {
  const dt = Math.min(0.05, (t - lastFrame) / 1000);

  if (!held) noteFrame(t - lastFrame, sceneManager.current);
  lastFrame = t;
  if (!held) frame(dt);
  requestAnimationFrame(loop);
}
