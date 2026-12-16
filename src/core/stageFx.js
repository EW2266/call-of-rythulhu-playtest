import { STAGE_LOOK as D } from "../data/stageLook.js";
import { freeze } from "./stageLook.js";
import { BurstKind } from "./comicBursts.js";
import { WordKind } from "./comicWords.js";
import { emit } from "./particles.js";
import { madness } from "./madness.js";

let stage = null;

export function setStage(s) { stage = s; }

export function clearStage(s) { if (!s || stage === s) stage = null; }

export function currentStage() { return stage; }

export function blood() { return stage?.blood?.() ?? null; }

export function hero() { return stage?.hero?.() ?? null; }

function burst(x, y, kind) { stage?.bursts?.spawn(x, y, kind); }

function word(x, y, kind) { stage?.words?.spawn(x, y, kind); }

export function onBeatHit(x, y) { burst(x, y, BurstKind.Hit); }

export function heavyAttack() { stage?.rig.addPunch(D.punchDashOnBeat); }

export function heavyHit(x, y) { burst(x, y, BurstKind.Explosion); }

export function dash(onBeat) { stage?.rig.addPunch(onBeat ? D.punchDashOnBeat : D.punchDash); }

export function playerHurt(x, y) {
  if (!stage) return;
  burst(x, y, BurstKind.Hurt);
  word(x, y, WordKind.Hurt);
  stage.rig.addTrauma(D.traumaHurt);
  stage.rig.addPunch(D.punchHurt);
}

export function kill(boss, x, y) {
  if (!stage) return;
  burst(x, y, boss ? BurstKind.BossPhase : BurstKind.Kill);
  word(x, y, boss ? WordKind.BossPhase : WordKind.Kill);
  stage.rig.addTrauma(boss ? D.traumaBossKill : D.traumaKill);
  stage.rig.addPunch(boss ? D.punchBossKill : D.punchKill);
  freeze(boss ? D.freezeBossKill : D.freezeKill);
}

export function explosion(x, y) {
  if (!stage) return;
  burst(x, y, BurstKind.Explosion);
  word(x, y, WordKind.Explosion);
  stage.rig.addTrauma(D.traumaExplosion);
}

export function boarHitWall(x, y) {
  if (!stage) return;
  word(x, y - 60, WordKind.BossLanded);
  stage.rig.addTrauma(D.traumaCannon);
}

export function bossCannon() { stage?.rig.addTrauma(D.traumaCannon); }

export function itemGet(x, y) {
  if (!stage) return;
  word(x, y, WordKind.ItemGet);
  stage.rig.addPunch(D.punchDash);
}

export function bossLanded(x, feetY) {
  if (!stage) return;
  emit({ x, y: feetY, count: 26, speed: 220, color: "#c9a46a", size: 4, life: 0.6,
    spread: Math.PI, angle: -Math.PI / 2 });
  word(x, feetY - 120, WordKind.BossLanded);
  stage.rig.addTrauma(D.traumaBossPhase);
  stage.rig.addPunch(D.punchBossPhase * 0.6);
}

export function bossPhase(x, y) {
  if (!stage) return;
  burst(x, y, BurstKind.BossPhase);
  word(x, y, WordKind.BossPhase);
  stage.rig.addTrauma(D.traumaBossPhase);
  stage.rig.addPunch(D.punchBossPhase);
  freeze(D.freezeBossPhase);
}

export function playerDied() {
  if (!stage) return;
  stage.rig.addTrauma(D.traumaDeath);
  freeze(D.freezeDeath);
}

export function shatter(puppet, cx, feetY, pieces, speedPx, forceBody = false) {
  if (!stage?.shatter || !puppet) return;
  const vis = puppet.bodyVisible;
  if (forceBody) puppet.bodyVisible = true;

  const wet = !!puppet.madness && madness.tier >= 2;
  stage.shatter.spawn(puppet.bodyPose(cx, feetY), pieces, speedPx, wet);
  puppet.bodyVisible = vis;
  stage.shatter.spawn(puppet.stickPose(cx, feetY), 1, speedPx * 0.35, wet);
}

export function shatterPose(pose, pieces, speedPx) { stage?.shatter?.spawn(pose, pieces, speedPx); }

export function roomEntered(dx, dy) { stage?.rig.enter(dx, dy); }
