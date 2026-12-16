import { Scene } from "../core/scene.js";
import { Camera } from "../core/camera.js";
import { rhythm, mod4 } from "../core/rhythm.js";
import { events } from "../core/events.js";
import { Player } from "../entities/player.js";
import { drawHud, tickHudFade, resetHudFade } from "../ui/hud.js";
import { ui } from "../ui/uiManager.js";
import { resetBeatFeedback } from "../core/beatFeedback.js";
import { renderParticles } from "../core/particles.js";
import { renderProjectiles } from "../entities/projectile.js";
import { setMouseWorld, wasPressed } from "../core/input.js";
import { createInitialState, recomputeDerived, changeSync } from "../core/gameState.js";
import { createWeapon } from "../weapons/weapon.js";
import { findAnyInRange } from "../systems/interaction.js";
import { toggleInventory } from "../ui/inventoryUI.js";
import { toggleStatMenu } from "../ui/statMenuUI.js";
import { distance } from "../core/collision.js";
import { RunMap } from "../rooms/generator.js";
import { aabbOverlap, inDoorway } from "../core/collision.js";
import { RoomKind } from "../rooms/room.js";
import { Pickup, PickupKind } from "../entities/pickup.js";
import { togglePause } from "../ui/pauseMenu.js";
import { tickWeapon } from "../weapons/weapon.js";
import { getMouseWorld, isMouseDown, wasMousePressed } from "../core/input.js";
import { events as eventBus } from "../core/events.js";
import { now as audioNow, playMusic, stopMusic, loadSample } from "../core/audio.js";
import { sceneMusic } from "../core/sceneMusic.js";
import { madness, MadnessMeter, tierLine } from "../core/madness.js";
import { madnessScreen } from "../core/madnessScreen.js";
import { MadnessLies, madnessLies } from "../core/madnessLies.js";
import { BloodInk } from "../core/bloodInk.js";
import * as SanityDrains from "../core/sanityDrains.js";
import { sanityScore, preloadScore } from "../core/sanityScore.js";
import { runPassiveOnBeat } from "../systems/passives.js";
import { getSprite } from "../core/sprite.js";
import { drawStageBackdrop, USE_PROSCENIUM, drawBorderFront, drawBorderInner, pushBorderLive } from "../rooms/stage.js";
import { borderKeys, warmBorderSprite } from "../rooms/border.js";
import { warmObstacleTint } from "../entities/obstacle.js";
import { EchoBolt, Shockwave } from "../entities/weaponEffects.js";
import { applySettings, loadSettings, madnessScreenMode, reduceFlashing } from "../ui/settingsMenu.js";
import * as StageFx from "../core/stageFx.js";
import { setStageFilter, setMadnessSource, getGradeMode } from "../core/postFx.js";
import { ComicBursts } from "../core/comicBursts.js";
import { StageAmbience } from "../core/ambience.js";
import { ComicWords } from "../core/comicWords.js";
import { CardboardShatter } from "../core/shatter.js";
import { clearFreeze } from "../core/stageLook.js";
import { STAGE_LOOK } from "../data/stageLook.js";
import { renderHeldWeapon } from "../weapons/weapon.js";
import { t } from "../core/i18n.js";
import { CHARACTER_DEFS } from "../data/characters.js";
import { WEAPON_CATALOG } from "../data/weapons.js";
import { drawDoorFronts } from "../rooms/stage.js";
import { preloadLockSfx } from "../ui/chestMinigameUI.js";
import { loadSpriteGroup, warmSprite, hasSprite } from "../core/sprite.js";
import { resolveTierArt } from "../core/tierArt.js";
import { POSE_SETS } from "../data/poses.js";
import { clearParticles } from "../core/particles.js";
import { PlayerStatus } from "../core/playerStatus.js";
import { StageExit } from "../entities/stageExit.js";
import { BossChest } from "../entities/chest.js";
import { showStageTitle } from "../ui/stageTitle.js";
import { playCutscene, cutsceneFlags } from "../ui/cutscene.js";
import { castRoom } from "../rooms/stageCast.js";
import { tryPlayMeeting, playRising, abortMeeting, meetingHiding, applyMeetingGrade, preloadMeeting } from "../ui/bossMeeting.js";
import {
  STAGES, clampStage, stageAt, stageSeed, isFinalStage, stageArtOf, setStageArt, getStageArt, stageSpriteGroup,
} from "../rooms/runStages.js";

let _debugStageUsed = false;
const DEBUG = (() => { try { return new URLSearchParams(globalThis.location?.search ?? "").has("debug"); } catch { return false; } })();

export class RunScene extends Scene {
  constructor() {
    super();
    this.player = null;
    this.camera = null;
    this.map = null;
    this.room = null;
    this.projectiles = [];
    this._unsub = null;
    this._busyInteracting = false;
    this._syncDecayClock = 0;
    this._transitionLock = 0;

    this._interactList = [];
    this._selectedInteractable = null;

    this._playlist = null;
    this._trackIndex = 0;
    this._trackStartAt = 0;
    this._trackEndAt = 0;
  }

  enter(sm) {
    this.sceneManager = sm;
    resetHudFade();
    resetBeatFeedback();
    if (!sm.shared.gameState) {
      sm.shared.gameState = createInitialState();
      recomputeDerived(sm.shared.gameState);
      sm.shared.gameState.weapon = createWeapon("shotgun");
      sm.shared.gameState.gold = 250;
      sm.shared.gameState.exp = 20;
    }
    this.gameState = sm.shared.gameState;

    if (this.gameState.runSeed == null) this.gameState.runSeed = debugParam("seed", Number) ?? Date.now();
    if (!Array.isArray(this.gameState.visitedRooms)) this.gameState.visitedRooms = [];

    const dbgStage = debugParam("stage", Number);
    if (Number.isInteger(dbgStage) && dbgStage >= 1 && !_debugStageUsed) {
      _debugStageUsed = true;
      this.gameState.stage = dbgStage - 1;
    }
    this.gameState.stage = clampStage(this.gameState.stage);

    this.status = new PlayerStatus();
    if (!Array.isArray(this.gameState.seenEnemies)) this.gameState.seenEnemies = [];

    this.madness = new MadnessMeter(madness.def);
    this.madness.reset(this._sanShare());
    this.madness.onTierChanged = (from, to) => events.emit("tierChanged", { from, to });
    madness.meter = this.madness;
    const dbgTier = debugParam("madness", Number);
    if (Number.isInteger(dbgTier) && dbgTier >= 0) madness.force = Math.min(dbgTier, madness.tiers - 1);

    madnessScreen.reset(this.gameState.runSeed);
    madnessScreen.settings = () => { const st = loadSettings(); return { mode: madnessScreenMode(st), reduceFlashing: reduceFlashing(st) }; };
    madnessScreen.beatPos = () => rhythm.getBeatPos();
    setMadnessSource(() => madnessScreen.state);

    this.lies = new MadnessLies(this.gameState.runSeed);
    madnessLies.runner = this.lies;
    this._buildStage();

    this.camera = new Camera(960, 540);

    this.camera.viewScale = STAGE_LOOK.viewScale;
    this.camera.viewLiftPx = STAGE_LOOK.viewLiftPx;
    this.bursts = new ComicBursts();
    this.words = new ComicWords();
    this.shatter = new CardboardShatter();

    this.ambience = new StageAmbience();
    this._stage = {
      rig: this.camera.rig, bursts: this.bursts, words: this.words, shatter: this.shatter,

      blood: () => (this.room ? (this.room._blood ??= new BloodInk()) : null),
      hero: () => this.player,
    };
    StageFx.setStage(this._stage);
    this._deathShown = false;
    this._deathLinger = 0;

    const startRoom = this._debugStartRoom() ?? "plaza";
    this._enterRoom(startRoom, null);

    if (startRoom === "plaza") this._showStageTitle();

    sceneMusic.stop();
    loadSample("scene_death");
    preloadMeeting();
    loadSample("scene_dead");
    preloadScore();
    this._startRhythmAndMusic(sm);

    this._unsub = events.on("beat", (info) => this._onBeat(info));
    preloadLockSfx();
  }

  _startRhythmAndMusic(sm) {
    const mc = sm.shared.musicConfig;

    rhythm.stop();

    sanityScore.init(this.gameState);
    if (mc?.tracks?.length) {

      this._playlist = mc.tracks;
      this._trackIndex = 0;
      rhythm.setBeepEnabled(false);
      this._startTrack(0);
    } else {
      this._playlist = null;
      this._trackIndex = 0;

      applySettings();
      sanityScore.startLoop().then((ok) => {
        if (!ok && !rhythm.running && this.sceneManager?.current === this) rhythm.start({ bpm: 60 });
      });
    }
  }

  _startTrack(index) {
    const track = this._playlist[index];
    if (!track?.audioBuffer) return;
    const startAt = audioNow() + 0.08;
    playMusic(track.audioBuffer, startAt, sanityScore.externalInput());
    this._trackStartAt = startAt;
    this._trackEndAt = startAt + track.duration;
    const beat0 = startAt + (track.firstBeatOffset ?? 0);
    if (rhythm.running) {
      rhythm.rebase({ bpm: track.bpm, startTime: beat0 });
    } else {
      rhythm.start({ bpm: track.bpm, startTime: beat0 });
    }
  }

  _tickPlaylist() {
    if (!this._playlist || this._playlist.length === 0) return;
    if (audioNow() < (this._trackEndAt ?? Infinity)) return;

    this._trackIndex = (this._trackIndex + 1) % this._playlist.length;
    this._startTrack(this._trackIndex);
  }

  get stage() { return stageAt(this.gameState.stage); }

  _buildStage() {
    const st = this.stage, i = clampStage(this.gameState.stage);
    this.map = new RunMap(stageSeed(this.gameState.runSeed, i));

    if (st.startWeapons) {
      const startWeapon = CHARACTER_DEFS[this.gameState.characterId]?.startWeaponId
        ?? this.gameState.weapon?.id ?? null;
      this.map.startWeapons = this.map.pickStartWeapons(WEAPON_CATALOG.weapons, startWeapon);
    }
    setStageArt(stageArtOf(st));
    setStageFilter(stageArtOf(st).lightFilter);

    const map = this.map;
    this.stageArtReady = loadSpriteGroup(stageSpriteGroup(i)).then(() => {
      for (const r of map.rooms.values()) r._floorCanvas = undefined;
    });
  }

  _getRoom(id) {
    const fresh = !this.map.rooms.has(id);
    const room = this.map.getRoom(id);
    if (fresh && room) castRoom(room, this.map.getDescriptor(id), this.stage);
    return room;
  }

  _showStageTitle() {
    showStageTitle(clampStage(this.gameState.stage), this.stage.nameKey);
  }

  enterStage(index) {
    const gs = this.gameState;
    this._leaving = false;
    this.projectiles = [];
    for (const fx of this.effects ?? []) fx.removed = true;
    this.effects = [];
    this.shatter.clear();
    this.bursts.clear();
    this.words.clear();
    clearParticles();
    this.ambience = new StageAmbience();
    this._toast = null;
    this.status.clear();
    gs.stage = clampStage(index);
    gs.visitedRooms = [];
    gs.currentRoomId = null;
    gs.bossMet = false;
    gs.runVictory = false;
    this._buildStage();
    this._enterRoom("plaza", null);
    this._showStageTitle();
    SanityDrains.stageEntered(gs, madness.def, gs.stage);
  }

  _leaveStage() {
    if (this._leaving) return;
    this._leaving = true;
    const next = clampStage(this.gameState.stage) + 1;
    const cut = this.stage.nextCutscene;
    const o = cut && cutsceneFlags.autoPlay
      ? playCutscene(cut, { characterId: this.gameState.characterId, onDone: () => this.enterStage(next) })
      : null;
    if (!o) this.enterStage(next);
  }

  killRoom() {
    for (const e of this.room?.enemies ?? []) if (!e.removed) e.takeDamage(99999);
  }

  bossRisen(risen, circle) {
    risen.puppet.onLanded = () => StageFx.bossLanded(risen.cx, risen.y + risen.h);
    if (circle && this.room) (this.room.floorMarks ??= []).push(circle);

    this._sighted(risen);
    if (!playRising(this, risen, this.player)) risen.puppet.popUp(0.15);
  }

  toast(text, seconds = 3) { this._toast = { text, t: seconds }; }

  exit() {
    abortMeeting();
    sanityScore.stop();
    if (madness.meter === this.madness) madness.meter = null;
    if (madnessLies.runner === this.lies) madnessLies.runner = null;
    setMadnessSource(null);
    madnessScreen.state = null;
    setStageArt(null);
    setStageFilter(null);
    if (this._unsub) this._unsub();
    StageFx.clearStage(this._stage);
    clearFreeze();

    stopMusic();
  }

  _debugStartRoom() {
    const want = debugParam("room");
    if (!want) return null;
    const d = this.map.getDescriptor(want) ?? this.map.descriptors.find(x => x.kind === want);
    return d?.id ?? null;
  }

  _enterRoom(roomId, fromSide) {

    for (const fx of this.effects ?? []) fx.removed = true;
    this.lies?.burstPhantoms();
    this.room = this._getRoom(roomId);
    this.gameState.currentRoomId = roomId;
    this.map.currentId = roomId;
    if (!this.gameState.visitedRooms.includes(roomId)) this.gameState.visitedRooms.push(roomId);
    this.projectiles = [];
    this.effects = [];
    this.pickups = this.room.pickups;

    const sideOpposites = { north: "south", south: "north", east: "west", west: "east" };
    let spawn = this.room.spawnPoint;
    if (fromSide) {
      const door = this.room.doors.find(d => d.side === sideOpposites[fromSide]);
      if (door?.spawnAt) spawn = door.spawnAt;
    }

    this.player = new Player({ x: spawn.x, y: spawn.y, gameState: this.gameState, status: this.status });
    this.player.onDamaged = () => this._heroDamaged();
    this.player.x -= this.player.w / 2;
    this.player.y -= this.player.h / 2;

    this.camera.follow(this.player);
    this.camera.setBounds({ x: 0, y: 0, w: this.room.w, h: this.room.h });
    this.camera.update(0);

    this.bursts.clear();
    this.words.clear();
    this.shatter.clear();
    this._stageEntrances(this.room);
    this._sightPass();

    const arrive = fromSide ? sideOpposites[fromSide] : null;
    StageFx.roomEntered(arrive === "east" ? 1 : arrive === "west" ? -1 : 0,
      arrive === "south" ? 1 : arrive === "north" ? -1 : 0);

    if (this.room.kind === RoomKind.Boss) {
      tryPlayMeeting(this, this.room.enemies.find(e => e.isBoss && !e.removed), this.player, this.gameState);
    }

    this._transitionLock = 0.4;
  }

  _stageEntrances(room) {
    if (room._entrancesStaged) return;
    room._entrancesStaged = true;
    room.enemies.forEach((e, i) => {
      const pup = e.puppet;
      if (!pup) return;
      if (e.noEntrance || (e.isBoss && e.dropsIn === false)) {   }
      else if (e.isBoss) {
        pup.dropIn(0.35, 560, 0.55);
        pup.onLanded = () => StageFx.bossLanded(e.cx, e.y + e.h);
      } else pup.dropIn(0.12 + i * 0.09);
    });
  }

  _onBeat(info) {
    this._beatJustHappened = true;

    if (info && info.index % 4 === 0) this.camera?.rig.downbeatPulse();

    if (this.gameState) runPassiveOnBeat(this.gameState, this, info ?? { index: 0 });

    this.madness?.beat();
    madnessScreen.onBeat();
    const gs = this.gameState;

    if (this.lies && !ui.isCapturingInput()) this.lies.onBeat(!!info && mod4(info.index) === 0);
    if (gs && info && mod4(info.index) === 0 && !ui.isCapturingInput() && !gs.dead) SanityDrains.bar(gs, madness.def);
  }

  _hittables() {
    const ph = this.lies?.live;
    return ph && ph.length ? this.room.enemies.concat(ph) : this.room.enemies;
  }

  _sanShare() {
    const gs = this.gameState;
    return !gs || gs.maxSanity <= 0 ? 1 : gs.sanity / gs.maxSanity;
  }

  _heroDamaged() {
    const boss = (this.room?.enemies ?? []).some(e => e.isBoss && !e.removed);
    SanityDrains.hit(this.gameState, madness.def, boss);
  }

  _sighted(e) {
    if (!e || e._sighted) return;
    e._sighted = true;
    if (e.defId) SanityDrains.sight(this.gameState, madness.def, e.defId, !!e.isBoss);
  }

  _sightPass() {
    for (const e of this.room?.enemies ?? []) if (!e._sighted && !e.removed) this._sighted(e);
  }

  tickUnscaled(dt) {
    if (!this.camera) return;
    this.camera.rig.shakeEnabled = loadSettings().cameraShake !== false;
    this.camera.tickRig(Math.min(0.05, dt));
    setMouseWorld(this.camera);

    const pts = this._fadePts ?? (this._fadePts = []);
    pts.length = 0;
    const add = (x, y) => { const p = this.camera.worldToScreen(x, y); pts.push(p.x, p.y); };
    if (this.player && !this.player.torn) add(this.player.cx, this.player.cy);
    for (const e of this.room?.enemies ?? []) if (!e.removed) add(e.cx, e.cy);
    for (const e of this.lies?.live ?? []) if (!e.removed) add(e.cx, e.cy);
    tickHudFade(Math.min(0.05, dt), pts);
    sanityScore.update(Math.min(0.05, dt));

    madnessScreen.tick(Math.min(0.05, dt));
    this._loadTierArt();
    this._warmTierArt();

    this._warmStageArt();
  }

  _loadTierArt() {
    const t = madness.tier, felt = madness.forced ? 1 : madness.felt, d = madness.def;
    if (t >= 1 || felt < tierLine(d, 0) + 0.1) loadSpriteGroup("tier2");
    if (t >= 2 || felt < tierLine(d, 1) + 0.1) loadSpriteGroup("tier3");
  }

  _warmStageArt() {
    const art = getStageArt();
    if (this._warmArt !== art) {
      this._warmArt = art;
      this._warmJobs = [
        ...borderKeys(art).map(k => () => hasSprite(k) && (warmBorderSprite(k), true)),
        ...[...(art.rocks ?? []), ...(art.wallRocks ?? [])].map(k => () => hasSprite(k) && (warmObstacleTint(k), true)),
      ];
    }

    const jobs = this._warmJobs;
    for (let i = 0; i < jobs.length; i++) if (jobs[i]()) { jobs.splice(i, 1); break; }
  }

  _warmTierArt() {
    const d = madness.def, t = madness.tier, felt = madness.forced ? 1 : madness.felt;
    const target = t >= 2 ? 3 : felt < tierLine(d, 1) + 0.1 ? 2 : 0;
    const enemies = this.room?.enemies;
    if (!target || !enemies) return;
    const w = this._warm ?? (this._warm = { target: 0, room: null, n: -1, ph: -1, keys: [], i: 0 });
    let ph = 0;
    for (const e of enemies) ph += e.puppet?.horrorPhase ?? 0;
    if (w.target !== target || w.room !== this.room || w.n !== enemies.length || w.ph !== ph) {
      w.target = target; w.room = this.room; w.n = enemies.length; w.ph = ph; w.i = 0;
      const bodies = [], poses = [], r = { tier: 0, body: null, poses: null };
      for (let tt = 2; tt <= target; tt++) {
        for (const e of enemies) {
          const p = e.puppet;
          if (!p?.madness || !p.horror) continue;
          resolveTierArt(p.horror, tt, p.horrorPhase, (k) => !!k, r);
          if (r.body) bodies.push(r.body);
          const set = r.poses ? POSE_SETS[r.poses] : null;
          if (set) for (const k of ["walkA", "walkB", "idle", "attack", "hurt", "turn", "pickup"]) if (set[k]) poses.push(set[k]);
        }
      }

      if (target === 3) { bodies.reverse(); poses.reverse(); }
      w.keys = [...new Set(bodies.concat(poses))];
    }

    const n = w.keys.length;
    for (let k = 0; k < n; k++) {
      const key = w.keys[(w.i + k) % n];
      if (warmSprite(key)) { w.i = (w.i + k + 1) % n; break; }
    }
  }

  update(dt) {

    if (this.madness) {
      this.madness.tick(this._sanShare(), dt);
      if (!rhythm.running) this.madness.beat();
    }

    if (DEBUG && wasPressed("m")) {
      const f = madness.cycleForce();
      this.toast(f < 0 ? "madness follows SAN" : `madness forced to tier ${f}`, 2);
    }

    this.shatter.update(dt);
    if (this.camera) {
      const c = this.camera, v = this._ambView ?? (this._ambView = { x0: 0, y0: 0, x1: 0, y1: 0 });
      const a = c.screenToWorld(0, 0, this._ambA ?? (this._ambA = { x: 0, y: 0 }));
      const b = c.screenToWorld(c.viewW, c.viewH, this._ambB ?? (this._ambB = { x: 0, y: 0 }));
      v.x0 = a.x; v.y0 = a.y; v.x1 = b.x; v.y1 = b.y;
      this.ambience.update(dt, v);
    }
    const dead = !!this.gameState.dead;
    if (dead) {

      if (!this._deathShown) {
        this._deathShown = true;
        this._tearHero();
        return;
      }
      this._deathLinger += dt;
      if (this._deathLinger >= STAGE_LOOK.deathLinger) { this._goToEnd(false); return; }
    }
    if (!dead && this.gameState.runVictoryClaimed) {

      this._victoryEndTimer = (this._victoryEndTimer ?? 0) + dt;
      if (this._victoryEndTimer >= 0.6) { this._goToEnd(true); return; }
    }

    if (this._transitionLock > 0) this._transitionLock = Math.max(0, this._transitionLock - dt);
    if (this._toast && (this._toast.t -= dt) <= 0) this._toast = null;

    this._tickPlaylist();

    if (dead) { this._tickWorld(dt, false); return; }

    if (wasPressed("escape")) { togglePause("run"); return; }
    if (wasPressed("i")) toggleInventory(this.gameState);
    if (wasPressed("c")) toggleStatMenu(this.gameState);

    this._refreshInteractList();

    for (let k = 1; k <= Math.min(9, this._interactList.length); k++) {
      if (wasPressed(String(k))) {
        this._selectedInteractable = this._interactList[k - 1];
        break;
      }
    }

    if (wasPressed("e") && !this._busyInteracting) this._tryInteract();

    this._syncDecayClock += dt;
    if (this._syncDecayClock >= 1) {
      this._syncDecayClock = 0;
      const diff = 50 - this.gameState.sync;
      if (Math.abs(diff) > 1) changeSync(this.gameState, Math.sign(diff) * 1);
    }

    this._tickWorld(dt, true);
  }

  _tickWorld(dt, heroActive) {
    const walls = this._currentWalls();
    this.player.setSolids(walls);
    if (heroActive) {
      this.player.update(dt, {
        activeWeapon: this.gameState.weapon,
        projectiles: this.projectiles,
      });
    }

    const beatTick = this._beatJustHappened;
    this._beatJustHappened = false;

    const activeWeapon = heroActive ? this.gameState.weapon : null;
    if (activeWeapon) {
      const cooldown = activeWeapon.state?.cooldown ?? 0;
      const pressed = wasMousePressed(0);
      tickWeapon(activeWeapon, dt, {
        player: this.player,
        mouseWorld: getMouseWorld(),
        mouseDown: isMouseDown(0),
        mousePressed: wasMousePressed(0),
        projectiles: this.projectiles,
        effects: this.effects,
        enemies: this._hittables(),
        gameState: this.gameState,
        beatJustHappened: beatTick,
      });

      if ((activeWeapon.state?.cooldown ?? 0) > cooldown || (pressed && !(activeWeapon.def?.fireRate > 0))) {
        this.player.puppet.triggerAttack();
      }
    }

    const aiCtx = {
      player: this.player,
      walls,
      enemies: this.room.enemies,
      projectiles: this.projectiles,
      effects: this.effects,
      roomBounds: { x: 0, y: 0, w: this.room.w, h: this.room.h },
      hittables: this._hittables(),
      scene: this,
    };

    const enemyCount = this.room.enemies.length;
    for (let i = 0; i < enemyCount; i++) {
      this.room.enemies[i].update(dt, aiCtx);
    }

    for (const e of this.room.enemies) {
      if (e.removed && !e._creditedDeath) {
        e._creditedDeath = true;
        this._dropPickupsForKill(e);
      }
    }
    this.room.enemies = this.room.enemies.filter(e => !e.removed);
    this._sightPass();

    for (const o of this.room.objects) o.update?.(dt);
    this.room.stageExit?.update(dt);

    this.room.objects = this.room.objects.filter(o => !o.removed);

    for (const pk of this.room.pickups) {
      pk.update(dt, this.player);
      pk.tryCollect(this.player, this.gameState);
    }
    this.room.pickups = this.room.pickups.filter(pk => !pk.removed);

    const bulletBlockers = this.room.objects
      .filter(o => o.blocksBullets && !o.removed)
      .map(o => o.bulletRect);
    const CULL = 48;
    for (const p of this.projectiles) {
      p.update(dt);
      if (p.x < -CULL || p.x > this.room.w + CULL || p.y < -CULL || p.y > this.room.h + CULL) {
        p.removed = true;
        continue;
      }
      for (const w of bulletBlockers) {
        if (p.hitsRect(w)) { p.onWallHit(); break; }
      }
      if (p.removed) continue;
      if (p.ownerId === "player") {
        const targets = this._hittables();
        for (const e of targets) {
          if (e.removed || e.untargetable) continue;
          if (!p.canHit(e)) continue;

          if (p.heavy && p.aoe > 0) StageFx.explosion(p.x, p.y);
          else if (p.heavy) StageFx.heavyHit(p.x, p.y);
          else if (p.onBeat) StageFx.onBeatHit(p.x, p.y);
          e.nextHitPoint = { x: p.x, y: p.y };
          e.takeDamage(p.damage);
          if (p.aoe > 0) {

            this.effects.push(new Shockwave({
              x: p.x, y: p.y, radius: p.aoe * 0.3, maxRadius: p.aoe, expandSpeed: p.aoe * 5,
              thickness: p.heavy ? 14 : 8, damage: 0, color: p.color, heavy: p.heavy,
            }));
            for (const e2 of targets) {
              if (e2 === e || e2.removed || e2.untargetable) continue;
              const dx = e2.cx - p.x, dy = e2.cy - p.y;
              if (dx * dx + dy * dy <= p.aoe * p.aoe) e2.takeDamage(Math.round(p.damage * 0.6));
            }
          }
          if (e.removed && !e._creditedDeath) {
            e._creditedDeath = true;
            this._dropPickupsForKill(e);
          }
          p.onHit(e);
          if (p.removed) break;

        }
      } else {
        if (p.hits(this.player)) {
          this.player.takeDamage(p.damage);
          p.onHit();
        }
      }
    }
    this.projectiles = this.projectiles.filter(p => !p.removed);

    const fxCtx = {
      player: this.player,
      enemies: this._hittables(),
      effects: this.effects,
      beatJustHappened: beatTick,

      echoCount: this.effects.filter(fx => fx instanceof EchoBolt && !fx.removed).length,
    };
    for (const fx of this.effects) fx.update(dt, fxCtx);

    for (const e of this.room.enemies) {
      if (e.removed && !e._creditedDeath) {
        e._creditedDeath = true;
        this._dropPickupsForKill(e);
      }
    }
    this.effects = this.effects.filter(fx => !fx.removed);

    this.lies?.update(dt, this);

    this.camera.update(dt);
    setMouseWorld(this.camera);
    if (!heroActive) return;

    if (!this.room.cleared && this.room.isCleared()) {
      this.room.onCleared(this.gameState);
      this.gameState.runDepth += 1;
      if (this.room.kind === RoomKind.Combat) SanityDrains.roomCleared(this.gameState, madness.def);
      this.room._doorOpen = 0;
    }

    if (this.room.cleared) {
      this.room._doorOpen = Math.min(1, (this.room._doorOpen ?? 1) + dt / 0.5);
    }

    if (this._transitionLock === 0 && this.room.cleared) {
      const fx = this.player.feetCx, fy = this.player.feetCy;
      for (const d of this.room.doors) {
        if (inDoorway(d, fx, fy)) {
          this._enterRoom(d.toRoomId, d.side);
          break;
        }
      }
    }

    const hole = this.room.stageExit;
    if (hole && !this._leaving && this._transitionLock === 0 && hole.contains(this.player.feetCx, this.player.feetCy)) {
      this._leaveStage();
    }
  }

  onFrozen() {
    for (const e of this.room?.enemies ?? []) e.onFrozen?.();
  }

  _goToEnd(victory) {
    if (this._endScheduled) return;
    this._endScheduled = true;
    import("./endScene.js").then(({ EndScene }) => {
      this.sceneManager.switch(new EndScene({ victory }));
    });
  }

  _tearHero() {
    const p = this.player;
    const look = STAGE_LOOK;
    StageFx.playerDied();
    p.puppet.flashing = false;
    StageFx.shatter(p.puppet, p.cx, p.y + p.h, look.shatterPiecesPlayer, look.shatterSpeedPx, true);
    const w = this.gameState.weapon;
    if (w && StageFx.currentStage()) {

      const S = 200;
      const c = document.createElement("canvas");
      c.width = c.height = S;
      const g = c.getContext("2d");
      const cx = p.cx + p.puppet.jitterX, cy = p.cy + p.puppet.bobPx + p.puppet.jitterY;
      const reach = p.w * 0.35;
      const hx = cx + Math.cos(p.aimAngle) * reach, hy = cy + Math.sin(p.aimAngle) * reach;
      g.translate(S / 2 - hx, S / 2 - hy);
      renderHeldWeapon(g, w, { cx, cy, w: p.w, aimAngle: p.aimAngle }, { noShadow: true });
      StageFx.shatterPose({ img: c, w: S, h: S, x: hx, y: hy, rot: 0, sx: 1, sy: 1, alpha: 1 },
        1, look.shatterSpeedPx * 0.5);
    }
    p.torn = true;
  }

  _dropPickupsForKill(enemy) {
    const ex = enemy.cx, ey = enemy.cy;

    StageFx.kill(!!enemy.isBoss, ex, ey);
    enemy.bleedOut?.();
    if (enemy.puppet) {
      const look = STAGE_LOOK;
      StageFx.shatter(enemy.puppet, enemy.cx, enemy.y + enemy.h,
        enemy.isBoss ? look.shatterPiecesBoss : look.shatterPiecesEnemy,
        enemy.isBoss ? look.shatterSpeedBossPx : look.shatterSpeedPx);
    }

    if (typeof enemy.onDeathSpawnEffects === "function") {
      enemy.onDeathSpawnEffects(this.effects);
    }

    if (typeof enemy.onDeathSpawnEnemies === "function") {
      enemy.onDeathSpawnEnemies(this.room.enemies, this.player, this.room);
    }
    if (enemy.expDrop > 0) {
      const orbs = Math.max(1, Math.round(enemy.expDrop / 5));
      for (let i = 0; i < orbs; i++) {
        const a = Math.random() * Math.PI * 2;
        const r = 8 + Math.random() * 18;
        this.room.pickups.push(new Pickup({
          x: ex + Math.cos(a) * r, y: ey + Math.sin(a) * r,
          kind: PickupKind.Exp,
          amount: Math.round(enemy.expDrop / orbs),
        }));
      }
    }
    if (enemy.goldDrop > 0) {
      this.room.pickups.push(new Pickup({
        x: ex, y: ey, kind: PickupKind.Gold, amount: enemy.goldDrop,
      }));
    }

    if (SanityDrains.killDropsSan(this.gameState, madness.def)) {
      this.room.pickups.push(new Pickup({
        x: ex, y: ey - 10, kind: PickupKind.San, amount: madness.def.sanDropAmount,
      }));
    }

    if (enemy.isBoss && enemy.endsStage !== false) {
      const final = isFinalStage(this.gameState.stage);
      const room = this.room;
      room.objects.push(new BossChest({
        x: ex - 28, y: ey - 20,
        gold: final ? 300 : 80,
        final,
        onClaim: final ? () => { this.gameState.runVictoryClaimed = true; } : null,
      }));
      if (!final) {
        room.stageExit = new StageExit();
        this.toast(t("stage.exitOpens"), 3);
      }
      this.gameState.runVictory = true;
    }
  }

  _currentWalls() {

    const objs = this.room.objects.filter(o => o.solid).map(o => o.solidRect ?? o.rect);

    const shutDoors = this.room.cleared
      ? []
      : this.room.doors.map(d => ({ x: d.x, y: d.y, w: d.w, h: d.h }));
    return [...this.room.walls, ...shutDoors, ...objs];
  }

  _refreshInteractList() {
    const list = findAnyInRange(this.player, this.room.objects)
      .filter(o => o.interactionKey === "e" || o.interactionKey === undefined)
      .sort((a, b) =>
        distance({ x: a.cx, y: a.cy }, { x: this.player.cx, y: this.player.cy }) -
        distance({ x: b.cx, y: b.cy }, { x: this.player.cx, y: this.player.cy })
      );
    this._interactList = list;

    const idx = list.indexOf(this._selectedInteractable);
    if (idx < 0) this._selectedInteractable = list[0] ?? null;
  }

  onWheel(deltaY) {
    if (this._interactList.length < 2) return false;
    const idx = this._interactList.indexOf(this._selectedInteractable);
    const current = idx >= 0 ? idx : 0;
    const next = (current + (deltaY > 0 ? 1 : -1) + this._interactList.length) % this._interactList.length;
    this._selectedInteractable = this._interactList[next];
    return true;
  }

  async _tryInteract() {
    const target = this._selectedInteractable ?? this._interactList[0];
    if (!target) return;
    this._busyInteracting = true;
    try {
      await target.interact(this.player, this.gameState, null, null, { room: this.room, scene: this });
    } finally {
      this._busyInteracting = false;
    }
  }

  _drawTheaterFrame(ctx) {
    const keyByKind = {
      [RoomKind.Plaza]: "env_stage_plaza",
      [RoomKind.Combat]: "env_stage_combat",
      [RoomKind.Treasure]: "env_stage_treasure",
      [RoomKind.Boss]: "env_stage_boss",
    };

    const openings = {
      env_stage_plaza:    { u0: 0.035, v0: 0.154, u1: 0.952, v1: 0.952 },
      env_stage_combat:   { u0: 0.134, v0: 0.183, u1: 0.859, v1: 0.936 },
      env_stage_treasure: { u0: 0.053, v0: 0.145, u1: 0.907, v1: 0.912 },
      env_stage_boss:     { u0: 0.017, v0: 0.023, u1: 0.920, v1: 0.992 },
    };
    const key = keyByKind[this.room.kind] ?? "env_stage_plaza";
    const img = getSprite(key);
    const F = openings[key];
    if (!img || !F) return;

    const M = { left: 44, top: 50, right: 44, bottom: 34 };
    const vw = 960, vh = 540;
    const sx = (vw - M.left - M.right) / ((F.u1 - F.u0) * img.width);
    const sy = (vh - M.top - M.bottom) / ((F.v1 - F.v0) * img.height);
    ctx.drawImage(img, M.left - F.u0 * img.width * sx, M.top - F.v0 * img.height * sy,
                  img.width * sx, img.height * sy);
  }

  render(ctx) {
    this.renderWorld(ctx);
    this.renderHud(ctx);
  }

  renderWorld(ctx) {

    drawStageBackdrop(ctx, this.room, this.camera,
      USE_PROSCENIUM ? (g) => this._drawTheaterFrame(g) : null);

    this.camera.applyStage(ctx);
    this.camera.apply(ctx);

    this.shatter.render(ctx, false);

    this.room._blood?.render(ctx);

    const clip = this._ambClip ?? (this._ambClip = { x: 0, y: 0, w: 0, h: 0 });
    clip.w = this.room.w; clip.h = this.room.h;
    this.ambience.renderFloor(ctx, clip);

    this.room.stageExit?.render(ctx);
    for (const fx of this.effects) fx.renderFloor?.(ctx);

    for (const d of this.room.floorMarks ?? []) d.renderFloor(ctx);
    for (const e of this.room.enemies) e.renderFloor?.(ctx);
    for (const o of this.room.objects) o.renderFloor?.(ctx);

    drawBorderInner(ctx, this.room, this.camera);

    const renderable = this._renderList ?? (this._renderList = []);
    renderable.length = 0;
    for (const e of this.room.pickups) renderable.push(e);
    for (const e of this.room.objects) renderable.push(e);
    for (const e of this.room.enemies) renderable.push(e);
    for (const e of this.lies?.live ?? []) renderable.push(e);
    renderable.push(this.player);

    pushBorderLive(renderable, this.room, this.camera);
    renderable.sort(byBottom);
    for (const r of renderable) r.render(ctx);

    drawBorderFront(ctx, this.room, this.camera);

    this.shatter.render(ctx, true);

    for (const fx of this.effects) fx.render(ctx);

    renderProjectiles(ctx, this.projectiles);

    this.bursts.render(ctx);
    this.words.render(ctx);

    this.camera.reset(ctx);
    this.camera.resetStage(ctx);
    this.ambience.renderDust(ctx, this.camera.viewW, this.camera.viewH, this.camera.k);
    this.camera.applyStage(ctx);
    this.camera.apply(ctx);

    renderParticles(ctx);

    this.camera.reset(ctx);
    drawDoorFronts(ctx, this.room);
    this.camera.apply(ctx);

    if (this._interactList.length <= 1) {
      const inRange = findAnyInRange(this.player, this.room.objects);
      for (const o of inRange) {
        if (typeof o.renderPrompt === "function") o.renderPrompt(ctx);
      }
    } else {

      const sel = this._selectedInteractable;
      if (sel) drawSelectionMarker(ctx, sel);
    }

    this.camera.reset(ctx);
    this.camera.resetStage(ctx);
  }

  renderHud(ctx) {

    applyMeetingGrade(ctx);

    if (getGradeMode() !== "off") madnessScreen.drawOverlay(ctx);

    if (!meetingHiding()) {
      for (const e of this.room.enemies) {
        if (typeof e.renderUI === "function") e.renderUI(ctx);
      }
    }

    const labelMap = {
      [RoomKind.Plaza]: t("hud.room.plaza"),
      [RoomKind.Combat]: t("hud.room.combat", { depth: this.gameState.runDepth }),
      [RoomKind.Treasure]: t("hud.room.treasure"),
      [RoomKind.Boss]: t("hud.room.boss"),
      [RoomKind.Shop]: t("hud.room.shop"),
      [RoomKind.Altar]: t("hud.room.altar"),
    };
    drawHud(ctx, this.gameState, {
      roomLabel: labelMap[this.room.kind] ?? this.room.kind,
      map: this.map,
      roomId: this.room.id,
      menuUp: ui.isCapturingInput(),
      status: this.status,
    });

    if (this._interactList.length >= 2) {
      drawInteractSelector(ctx, this._interactList, this._selectedInteractable);
    }

    if (this.room.cleared && this.room.kind === RoomKind.Combat) {

      const sides = new Set(this.room.doors.map(d => d.side));
      const textY = !sides.has("north") ? 26 : !sides.has("south") ? 512 : null;
      if (textY !== null) {
        ctx.fillStyle = "#3f6b2e";
        ctx.font = "bold 20px 'COR Marker', monospace";
        ctx.textAlign = "center";
        ctx.fillText(t("hud.cleared"), 480, textY);
      }
    }

    ctx.fillStyle = "#33240f";
    ctx.font = "12px 'COR Marker', monospace";
    ctx.textAlign = "center";
    ctx.fillText(t("hud.controls"), 480, 532);

    if (this._toast) {
      ctx.save();
      ctx.font = "bold 13px 'COR Marker', monospace";
      ctx.textAlign = "center";
      ctx.fillStyle = "rgb(245, 237, 217)";
      ctx.fillText(this._toast.text, 480, 470);
      ctx.restore();
    }
  }
}

function bottomOf(e) {
  return e.sortY ?? ((e.y != null && e.h != null) ? e.y + e.h : (e.cy ?? e.y ?? 0));
}
function byBottom(a, b) { return bottomOf(a) - bottomOf(b); }

function drawSelectionMarker(ctx, obj) {
  const cx = obj.cx ?? obj.x;
  const cy = (obj.y ?? obj.cy) - 12;
  ctx.fillStyle = "#ffd166";
  ctx.beginPath();
  ctx.moveTo(cx, cy + 6);
  ctx.lineTo(cx - 6, cy - 4);
  ctx.lineTo(cx + 6, cy - 4);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#000";
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function drawInteractSelector(ctx, list, selected) {
  const rowH = 22;
  const w = 240;
  const h = list.length * rowH + 32;
  const x = 960 - w - 16;
  const y = 540 - h - 90;

  ctx.fillStyle = "rgba(0, 0, 0, 0.78)";
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = "#444";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x, y, w, h);

  ctx.fillStyle = "#aaa";
  ctx.font = "11px 'COR Marker', monospace";
  ctx.textAlign = "left";
  ctx.fillText(t("hud.selectorHint"), x + 10, y + 16);

  for (let i = 0; i < list.length; i++) {
    const obj = list[i];
    const sel = obj === selected;
    const ry = y + 28 + i * rowH;
    if (sel) {
      ctx.fillStyle = "rgba(255, 209, 102, 0.18)";
      ctx.fillRect(x + 4, ry - 1, w - 8, rowH - 2);
    }
    ctx.fillStyle = sel ? "#ffd166" : "#ddd";
    ctx.font = sel ? "bold 12px 'COR Marker', monospace" : "12px 'COR Marker', monospace";
    ctx.textAlign = "left";
    const label = `[${i + 1}] ${obj.promptText ?? obj.name ?? "Interact"}`;
    ctx.fillText((sel ? "▸ " : "  ") + label, x + 10, ry + 14);
  }
}

function debugParam(name, cast = (v) => v) {
  try {
    const q = new URLSearchParams(globalThis.location?.search ?? "");
    if (!q.has("debug")) return null;
    const v = q.get(name);
    return v == null || v === "" ? null : cast(v);
  } catch { return null; }
}
