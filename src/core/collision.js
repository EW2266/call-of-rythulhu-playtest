export function rectFromCenter(cx, cy, w, h) {
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}

export function aabbOverlap(a, b) {
  return (
    a.x < b.x + b.w &&
    a.x + a.w > b.x &&
    a.y < b.y + b.h &&
    a.y + a.h > b.y
  );
}

export function pointInRect(px, py, r) {
  return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
}

export function distance(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

const MOVE_EPS = 0.01;

export function moveAndCollide(mover, dx, dy, solids) {
  const f = mover.feet;
  const box = f
    ? { x: mover.x + f.ox, y: mover.y + f.oy, w: f.w, h: f.h }
    : mover;
  let collided = _sweepAxis(box, dx, solids, true);
  if (_sweepAxis(box, dy, solids, false)) collided = true;
  if (f) {
    mover.x = box.x - f.ox;
    mover.y = box.y - f.oy;
  }
  return collided;
}

function _sweepAxis(box, d, solids, isX) {
  if (d === 0) return false;
  let hit = false;
  const lo = isX ? box.x : box.y;
  const hi = isX ? box.x + box.w : box.y + box.h;

  let move = d;
  for (const s of solids) {

    const cross = isX
      ? box.y < s.y + s.h - MOVE_EPS && box.y + box.h > s.y + MOVE_EPS
      : box.x < s.x + s.w - MOVE_EPS && box.x + box.w > s.x + MOVE_EPS;
    if (!cross) continue;
    const sLo = isX ? s.x : s.y;
    const sHi = isX ? s.x + s.w : s.y + s.h;
    if (d > 0 && sLo >= hi - MOVE_EPS && sLo < hi + move) { move = sLo - hi; hit = true; }
    if (d < 0 && sHi <= lo + MOVE_EPS && sHi > lo + move) { move = sHi - lo; hit = true; }
  }
  if (isX) box.x += move; else box.y += move;

  for (const s of solids) {
    if (!(box.x < s.x + s.w - MOVE_EPS && box.x + box.w > s.x + MOVE_EPS &&
          box.y < s.y + s.h - MOVE_EPS && box.y + box.h > s.y + MOVE_EPS)) continue;
    hit = true;
    if (isX) box.x = d > 0 ? s.x - box.w : s.x + s.w;
    else box.y = d > 0 ? s.y - box.h : s.y + s.h;
  }
  return hit;
}

export function inDoorway(d, fx, fy) {
  if (d.side === "north") return fx >= d.x && fx <= d.x + d.w && fy <= d.y + d.h;
  if (d.side === "south") return fx >= d.x && fx <= d.x + d.w && fy >= d.y;
  if (d.side === "east")  return fy >= d.y && fy <= d.y + d.h && fx >= d.x;
  return fy >= d.y && fy <= d.y + d.h && fx <= d.x + d.w;
}

export function pointInCone(origin, facing, halfAngle, range, target) {
  const dx = target.x - origin.x;
  const dy = target.y - origin.y;
  const dist = Math.hypot(dx, dy);
  if (dist > range || dist === 0) return false;
  const angleTo = Math.atan2(dy, dx);
  let diff = angleTo - facing;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return Math.abs(diff) <= halfAngle;
}

export function segmentIntersectsRect(ax, ay, bx, by, r) {
  const dx = bx - ax;
  const dy = by - ay;
  let tmin = 0, tmax = 1;
  for (const [p, q, rmin, rmax] of [
    [-dx, ax - r.x, 0, 0],
    [dx, r.x + r.w - ax, 0, 0],
    [-dy, ay - r.y, 0, 0],
    [dy, r.y + r.h - ay, 0, 0],
  ]) {
    if (Math.abs(p) < 1e-9) {
      if (q < 0) return false;
    } else {
      const t = q / p;
      if (p < 0) { if (t > tmax) return false; if (t > tmin) tmin = t; }
      else { if (t < tmin) return false; if (t < tmax) tmax = t; }
    }
  }
  return tmin <= tmax;
}

export function lineOfSight(ax, ay, bx, by, blockers) {
  for (const r of blockers) {
    if (segmentIntersectsRect(ax, ay, bx, by, r)) return false;
  }
  return true;
}
