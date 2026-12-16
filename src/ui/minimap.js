import { madnessLies } from "../core/madnessLies.js";
import { drawPanel, drawTapeLabel, INK, INK_SOFT, INK_SEL } from "./uiKit.js";
import { RoomKind } from "../rooms/room.js";
import * as Ink from "../core/ink.js";
import { STAGE_LOOK } from "../data/stageLook.js";

const GAP = 4;
const MIN_CELL = 9;
const MAX_CELL = 20;

export function drawMinimap(ctx, map, state, currentId, x, y, w, h, title) {
  if (!map?.descriptors?.length) return;

  const visited = new Set(state?.visitedRooms ?? []);
  visited.add(currentId);

  const byId = new Map(map.descriptors.map(d => [d.id, d]));
  const known = new Set(visited);
  for (const id of visited) {
    const d = byId.get(id);
    if (!d) continue;
    for (const nid of Object.values(d.neighbors)) known.add(nid);
  }

  drawPanel(ctx, x, y, w, h, "card", 4242);

  if (title) {
    drawTapeLabel(ctx, x + w / 2, y + 15, w - 22, 18);
    ctx.fillStyle = INK;
    ctx.font = "bold 11px 'COR Marker', monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(title, x + w / 2, y + 16);
  }

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const d of map.descriptors) {
    minX = Math.min(minX, d.gx); maxX = Math.max(maxX, d.gx);
    minY = Math.min(minY, d.gy); maxY = Math.max(maxY, d.gy);
  }
  const cols = maxX - minX + 1, rows = maxY - minY + 1;

  const padX = 10;
  const top = y + (title ? 28 : 10);
  const areaW = w - padX * 2;
  const areaH = y + h - 8 - top;
  const cell = Math.max(MIN_CELL, Math.min(
    MAX_CELL,
    Math.floor((areaW - GAP * (cols - 1)) / cols),
    Math.floor((areaH - GAP * (rows - 1)) / rows),
  ));
  const gridW = cols * cell + (cols - 1) * GAP;
  const gridH = rows * cell + (rows - 1) * GAP;
  const ox = x + padX + Math.max(0, (areaW - gridW) / 2);
  const oy = top + Math.max(0, (areaH - gridH) / 2);
  const cx = (d) => ox + (d.gx - minX) * (cell + GAP) + cell / 2;
  const cy = (d) => oy + (d.gy - minY) * (cell + GAP) + cell / 2;

  ctx.strokeStyle = INK_SOFT;
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  for (const d of map.descriptors) {
    if (!known.has(d.id)) continue;
    for (const nid of Object.values(d.neighbors)) {
      const n = byId.get(nid);
      if (!n || !known.has(nid)) continue;
      if (n.gx < d.gx || (n.gx === d.gx && n.gy < d.gy)) continue;
      ctx.beginPath();
      ctx.moveTo(cx(d), cy(d));
      ctx.lineTo(cx(n), cy(n));
      ctx.stroke();
    }
  }

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const d of map.descriptors) {
    if (!known.has(d.id)) continue;
    const px = cx(d), py = cy(d), r = cell / 2;
    const seen = visited.has(d.id);
    if (seen) {
      ctx.fillStyle = Ink.css(d.kind === RoomKind.Boss ? STAGE_LOOK.mapVisitedBoss : STAGE_LOOK.mapVisited);
      ctx.fillRect(px - r, py - r, cell, cell);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(px - r, py - r, cell, cell);
      drawKindGlyph(ctx, d.kind, px, py, cell);
    } else {

      ctx.strokeStyle = INK_SOFT;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 3]);
      ctx.strokeRect(px - r, py - r, cell, cell);
      ctx.setLineDash([]);
      ctx.save();
      ctx.globalAlpha = 0.45;
      drawKindGlyph(ctx, d.kind, px, py, cell);
      ctx.restore();
    }
    if (d.id === currentId) {
      ctx.strokeStyle = INK_SEL;
      ctx.lineWidth = 2.5;
      ctx.strokeRect(px - r - 2.5, py - r - 2.5, cell + 5, cell + 5);
    }
  }

  const lies = madnessLies.hud;
  const here = lies && lies.ghost ? byId.get(currentId) : null;
  if (here) {
    const gx = here.gx + lies.ghostDx, gy = here.gy + lies.ghostDy;
    const taken = map.descriptors.some(d => d.gx === gx && d.gy === gy);
    if (!taken && gx >= minX && gx <= maxX && gy >= minY && gy <= maxY) {
      const px = ox + (gx - minX) * (cell + GAP) + cell / 2, py = oy + (gy - minY) * (cell + GAP) + cell / 2, r = cell / 2;
      ctx.strokeStyle = INK_SOFT;
      ctx.lineWidth = 2;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(cx(here), cy(here));
      ctx.lineTo(px, py);
      ctx.stroke();
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 3]);
      ctx.strokeRect(px - r, py - r, cell, cell);
      ctx.setLineDash([]);
      ghostShown.n++;
    }
  }
}

export const ghostShown = { n: 0 };

function drawKindGlyph(ctx, kind, px, py, cell) {
  const s = cell * 0.3;
  ctx.strokeStyle = INK;
  ctx.fillStyle = INK;
  ctx.lineWidth = 1.5;
  if (kind === RoomKind.Plaza) {

    ctx.beginPath();
    ctx.moveTo(px - s, py + s * 0.2);
    ctx.lineTo(px, py - s);
    ctx.lineTo(px + s, py + s * 0.2);
    ctx.stroke();
    ctx.strokeRect(px - s * 0.7, py + s * 0.2, s * 1.4, s * 0.8);
  } else if (kind === RoomKind.Treasure) {

    ctx.strokeRect(px - s, py - s * 0.7, s * 2, s * 1.4);
    ctx.beginPath();
    ctx.moveTo(px - s, py - s * 0.1);
    ctx.lineTo(px + s, py - s * 0.1);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(px, py + s * 0.4, Math.max(1, s * 0.22), 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === RoomKind.Boss) {

    ctx.beginPath();
    ctx.ellipse(px, py, s * 1.15, s * 0.75, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(px, py, Math.max(1.2, s * 0.34), 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === RoomKind.Shop) {

    ctx.beginPath();
    ctx.arc(px, py, s, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(px, py - s * 0.6);
    ctx.lineTo(px, py + s * 0.6);
    ctx.stroke();
  } else if (kind === RoomKind.Altar) {

    ctx.beginPath();
    ctx.moveTo(px, py - s);
    ctx.lineTo(px + s * 0.7, py);
    ctx.lineTo(px, py + s);
    ctx.lineTo(px - s * 0.7, py);
    ctx.closePath();
    ctx.stroke();
  }
}
