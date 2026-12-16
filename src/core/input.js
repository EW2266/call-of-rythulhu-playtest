const held = new Set();
const pressedThisFrame = new Set();
const mouse = { x: 0, y: 0, world: { x: 0, y: 0 } };
const mouseHeld = new Set();
const mousePressedThisFrame = new Set();

const KEY_ALIASES = {
  arrowup: "up", arrowdown: "down", arrowleft: "left", arrowright: "right",
  w: "up", s: "down", a: "left", d: "right",
  " ": "space",
};

function normalize(key) {
  const k = key.toLowerCase();
  return KEY_ALIASES[k] ?? k;
}

export function initInput(canvas) {
  window.addEventListener("keydown", (e) => {
    if (e.repeat) return;
    const key = normalize(e.key);
    held.add(key);
    pressedThisFrame.add(key);
  });
  window.addEventListener("keyup", (e) => {
    held.delete(normalize(e.key));
  });
  window.addEventListener("blur", () => held.clear());

  canvas.addEventListener("mousemove", (e) => {
    const rect = canvas.getBoundingClientRect();
    mouse.x = (e.clientX - rect.left) * (canvas.width / rect.width);
    mouse.y = (e.clientY - rect.top) * (canvas.height / rect.height);
  });
  canvas.addEventListener("mousedown", (e) => {
    mouseHeld.add(e.button);
    mousePressedThisFrame.add(e.button);
  });
  canvas.addEventListener("mouseup", (e) => {
    mouseHeld.delete(e.button);
  });
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
}

let blocked = false;
let unblockAtFrameEnd = false;
export function setInputBlocked(on) {
  if (on) { blocked = true; unblockAtFrameEnd = false; }
  else if (blocked) unblockAtFrameEnd = true;
}
export function isInputBlocked() { return blocked; }

export function isDown(key) { return !blocked && held.has(normalize(key)); }
export function wasPressed(key) { return !blocked && pressedThisFrame.has(normalize(key)); }

export function getMoveAxis() {
  let x = 0, y = 0;
  if (blocked) return { x, y };
  if (held.has("left")) x -= 1;
  if (held.has("right")) x += 1;
  if (held.has("up")) y -= 1;
  if (held.has("down")) y += 1;
  if (x !== 0 && y !== 0) {
    const inv = 1 / Math.sqrt(2);
    x *= inv; y *= inv;
  }
  return { x, y };
}

export function getMouseScreen() { return { x: mouse.x, y: mouse.y }; }
export function getMouseWorld() { return { x: mouse.world.x, y: mouse.world.y }; }

export function setMouseWorld(camera) {
  if (typeof camera.screenToWorld === "function") {
    camera.screenToWorld(mouse.x, mouse.y, mouse.world);
    return;
  }
  mouse.world.x = mouse.x + camera.x;
  mouse.world.y = mouse.y + camera.y;
}

export function isMouseDown(button = 0) { return !blocked && mouseHeld.has(button); }
export function wasMousePressed(button = 0) { return !blocked && mousePressedThisFrame.has(button); }

export function endFrame() {
  if (unblockAtFrameEnd) { blocked = false; unblockAtFrameEnd = false; }
  pressedThisFrame.clear();
  mousePressedThisFrame.clear();
}
