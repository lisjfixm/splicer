import * as THREE from 'three';
import {buildAlleyScene, buildInteractivePropModel, buildStageDecor, type AlleySceneHandle} from './alleyScene';
import {buildCloneActor, buildDummy, buildLunchboxModel, buildPipModel, buildPlayer, type ActorHandle} from './actors';
import {disposeSceneRoot} from './disposeUtils';
import {createPlayerMoveState, InputController, stepPlayerMove, type PlayerMoveState} from './input';
import {matPBR} from './venueKit';
import {FxPool} from './fx';
import {audio} from './audio';
import type {
  CloneState,
  EnemyKind,
  EnemyState,
  GameState,
  LunchboxDrop,
  OrbDrop,
  PipSlot,
  ProjectileState,
  StagePropKind,
  StagePropState,
} from '../game/types';
import {MELEE, PLAYER, STANCE_DEFS} from '../game/constants';

/** 檢測當前瀏覽器是否能建立 WebGL 2 / 1 上下文。 */
export function webglAvailable(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return !!(
      canvas.getContext('webgl2') ||
      canvas.getContext('webgl') ||
      canvas.getContext('experimental-webgl')
    );
  } catch {
    return false;
  }
}

const ORB_COLORS: Record<string, number> = {
  shotgun: 0xffb020,
  brake: 0x6ec6ff,
  glass: 0xbfefff,
  laugh: 0xff8ad1,
  nuke: 0xff5533,
  mute: 0x9aa0a6,
  thunder: 0x38bdf8,
  rewind: 0xc084fc,
  spotlight_beam: 0xfef08a,
  vinyl_scratch: 0xf472b6,
  imax_flare: 0x22d3ee,
  cut_reel: 0xfb7185,
  atmos_bass: 0xa855f7,
  color_grade: 0x67e8f9,
};

function orbColor(orbId: string): number {
  return ORB_COLORS[orbId] ?? 0x34d399;
}

interface EnemyView {
  id: string;
  kind: EnemyKind;
  handle: ActorHandle;
  x: number;
  z: number;
  prevX: number;
  prevZ: number;
  hp: number;
  maxHp: number;
  stagger: number;
  staggered: number;
  targetAlive: boolean;
  death: number;
  flash: number;
  mats: THREE.MeshStandardMaterial[];
  baseEmissive: number[];
  baseEmissiveIntensity: number[];
  frozen: number;
  fragile: number;
  silenced: number;
  windup: number;
}

interface OrbView {
  id: string;
  orbId: string;
  group: THREE.Group;
  core: THREE.Mesh;
  ringA: THREE.Mesh;
  ringB: THREE.Mesh;
  x: number;
  z: number;
  ttl: number;
  phase: number;
  mat: THREE.MeshStandardMaterial;
  birth: number;
}

interface CloneView {
  id: string;
  group: THREE.Group;
  mat: THREE.MeshStandardMaterial;
  update: (elapsed: number, delta: number) => void;
  x: number;
  z: number;
  facing: number;
  phase: number;
}

interface PipView {
  id: string;
  group: THREE.Group;
  x: number;
  z: number;
  phase: number;
  prefabId: string;
}

interface ProjectileView {
  id: string;
  kind: ProjectileState['kind'];
  mesh: THREE.Mesh;
  x: number;
  z: number;
  vx: number;
  vz: number;
}

interface PropView {
  id: string;
  kind: StagePropKind;
  group: THREE.Group;
  ring: THREE.Mesh;
  x: number;
  z: number;
  used: boolean;
  update?: (elapsed: number, delta: number) => void;
}

function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * Math.min(1, lambda * dt);
}

function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * Math.min(1, lambda * dt);
}

function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

/**
 * 舞台控制器（v0.2.0）：
 * 支援暫停鎖定、主選單動態環繞鏡頭、鏡頭震動、打擊頓幀、輔助鎖敵、
 * 3D 遠程彈道、片場互動道具、全息影分身、高精細畫中畫模型與頭頂 3D 血條。
 */
export class Stage {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private alley: AlleySceneHandle | null = null;
  private player: ActorHandle | null = null;
  private enemies = new Map<string, EnemyView>();
  private orbs = new Map<string, OrbView>();
  private clones = new Map<string, CloneView>();
  private pips = new Map<string, PipView>();
  private projectiles = new Map<string, ProjectileView>();
  private props = new Map<string, PropView>();
  private lunchboxes = new Map<string, {group: THREE.Group; x: number; z: number; phase: number}>();
  private timer = new THREE.Timer();
  private raf = 0;
  private container: HTMLElement;
  private disposed = false;
  private envTexture: THREE.Texture | null = null;

  private input = new InputController();
  private move: PlayerMoveState = createPlayerMoveState();
  private fx: FxPool | null = null;
  private decor: THREE.Group | null = null;
  public lastAttackAt = 0;

  private lastCombo = 0;
  private bossPhase = 0;
  private slowmoOn = false;
  private speedScale = 1;
  private paused = false;
  private demoOrbit = false;
  private autoAim = true;
  private cameraSensitivity = 1;
  private shakeIntensity = 0;
  private hitstopTimer = 0;
  private prevPlayerPos = {x: 0, z: 4};

  public onAttack: ((sequence: 0 | 1 | 2) => void) | null = null;
  public onDash: (() => void) | null = null;

  private dragging = false;
  private lastPointer = {x: 0, y: 0};
  private pinchDist = 0;

  constructor(container: HTMLElement) {
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({antialias: true, powerPreference: 'high-performance'});
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.38;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x07090f);
    this.scene.fog = new THREE.Fog(0x0e1526, 18, 42);
    this.applyEnvironment();

    this.camera = new THREE.PerspectiveCamera(50, container.clientWidth / container.clientHeight, 0.1, 100);
    this.camera.position.set(0, 3.6, 8.8);
    this.camera.lookAt(0, 1.2, -2);

    this.bindPointer();
    this.mount();
    window.addEventListener('resize', this.onResize);
    this.loop();
  }

  private applyEnvironment(): void {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x0d121c);
    const fill = new THREE.DirectionalLight(0x88a6d8, 1.3);
    fill.position.set(3, 6, 2);
    envScene.add(fill);
    const warm = new THREE.DirectionalLight(0xffd9a0, 0.7);
    warm.position.set(-3, 4, -2);
    envScene.add(warm);
    const envTex = pmrem.fromScene(envScene, 0.04).texture;
    this.scene.environment = envTex;
    this.envTexture = envTex;
    pmrem.dispose();
  }

  private mount(): void {
    this.alley = buildAlleyScene(this.scene);
    this.player = buildPlayer();
    this.player.group.position.set(this.move.x, 0, this.move.z);
    this.scene.add(this.player.group);
    this.fx = new FxPool(this.scene);
    this.syncDecor('act1-1');
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    this.input.setDisabled(paused || this.demoOrbit);
    if (paused) this.dragging = false;
  }

  resetCamera(): void {
    this.input.resetCamera();
  }

  setStanceColor(hex: number): void {
    this.player?.setBladeColor?.(hex);
  }

  setDemoOrbit(on: boolean): void {
    this.demoOrbit = on;
    this.input.setDisabled(on || this.paused);
  }

  setAutoAim(on: boolean): void {
    this.autoAim = on;
  }

  setCameraSensitivity(v: number): void {
    this.cameraSensitivity = Math.max(0.4, Math.min(2.2, v));
  }

  shake(amount: number): void {
    this.shakeIntensity = Math.min(0.65, Math.max(this.shakeIntensity, amount));
  }

  hitstop(seconds: number): void {
    this.hitstopTimer = Math.max(this.hitstopTimer, seconds);
  }

  syncEnemies(enemies: EnemyState[]): void {
    const seen = new Set<string>();
    for (const e of enemies) {
      seen.add(e.id);
      let view = this.enemies.get(e.id);
      if (!view) {
        const handle = buildDummy(e.kind);
        handle.group.position.set(e.x, 0, e.z);
        this.scene.add(handle.group);
        view = {
          id: e.id,
          kind: e.kind,
          handle,
          x: e.x,
          z: e.z,
          prevX: e.x,
          prevZ: e.z,
          hp: e.hp,
          maxHp: e.maxHp,
          stagger: e.stagger ?? 0,
          staggered: e.staggered ?? 0,
          targetAlive: e.alive,
          death: e.alive ? 0 : 1,
          flash: 0,
          mats: handle.materials,
          baseEmissive: handle.materials.map((m) => m.emissive.getHex()),
          baseEmissiveIntensity: [...handle.baseEmissiveIntensity],
          frozen: e.frozen,
          fragile: e.fragile,
          silenced: e.silenced,
          windup: e.windup,
        };
        this.enemies.set(e.id, view);
      }
      view.kind = e.kind;
      view.x = e.x;
      view.z = e.z;
      view.hp = e.hp;
      view.maxHp = e.maxHp;
      view.stagger = e.stagger ?? 0;
      view.staggered = e.staggered ?? 0;
      view.targetAlive = e.alive;
      view.frozen = e.frozen;
      view.fragile = e.fragile;
      view.silenced = e.silenced;
      view.windup = e.windup;
    }
    for (const [id, view] of this.enemies) {
      if (!seen.has(id)) {
        disposeSceneRoot(view.handle.group, this.scene);
        this.enemies.delete(id);
      }
    }
  }

  syncOrbs(orbs: OrbDrop[]): void {
    const seen = new Set<string>();
    for (const o of orbs) {
      seen.add(o.id);
      let view = this.orbs.get(o.id);
      if (!view) {
        const col = orbColor(o.orbId);
        const mat = matPBR({
          color: col,
          emissive: col,
          emissiveIntensity: 0.85,
          roughness: 0.25,
          metalness: 0.2,
          transparent: true,
        });
        const group = new THREE.Group();
        const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.15, 1), mat);
        const ringMat = new THREE.MeshBasicMaterial({color: col, transparent: true, opacity: 0.65, side: THREE.DoubleSide});
        const ringA = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.014, 6, 20), ringMat);
        const ringB = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.014, 6, 20), ringMat);
        ringB.rotation.x = Math.PI / 2;
        group.add(core, ringA, ringB);
        group.position.set(o.x, 0.65, o.z);
        this.scene.add(group);
        view = {id: o.id, orbId: o.orbId, group, core, ringA, ringB, x: o.x, z: o.z, ttl: o.ttl, phase: Math.random() * Math.PI * 2, mat, birth: 0};
        this.orbs.set(o.id, view);
      }
      view.x = o.x;
      view.z = o.z;
      view.ttl = o.ttl;
    }
    for (const [id, view] of this.orbs) {
      if (!seen.has(id)) {
        if (this.fx) {
          const color = orbColor(view.orbId);
          this.fx.burst(view.x, 0.6, view.z, color, 12, 2.6);
          this.fx.burstRing(view.x, 0.5, view.z, color, 0.95);
        }
        disposeSceneRoot(view.group, this.scene);
        this.orbs.delete(id);
      }
    }
  }

  syncProjectiles(projectiles: ProjectileState[]): void {
    const seen = new Set<string>();
    for (const p of projectiles) {
      seen.add(p.id);
      let view = this.projectiles.get(p.id);
      if (!view) {
        const color =
          p.kind === 'sniper'
            ? 0xff2244
            : p.kind === 'bossBlade'
              ? 0xfbbf24
              : p.kind === 'imaxBeam'
                ? 0x22d3ee
                : p.kind === 'subwooferRing'
                  ? 0xa855f7
                  : p.kind === 'strobeBolt'
                    ? 0x67e8f9
                : p.kind === 'sonicWave'
                  ? 0xc084fc
                : p.kind === 'dronePulse'
                  ? 0x38bdf8
                  : p.kind === 'fireball'
                    ? 0xf97316
                    : 0xff922b;
        const geo =
          p.kind === 'sniper' || p.kind === 'dronePulse' || p.kind === 'imaxBeam' || p.kind === 'strobeBolt'
            ? new THREE.CylinderGeometry(0.04, 0.04, 0.72, 8)
            : p.kind === 'bossBlade'
              ? new THREE.TorusGeometry(0.28, 0.055, 6, 14, Math.PI * 1.3)
              : p.kind === 'sonicWave' || p.kind === 'subwooferRing'
                ? new THREE.TorusGeometry(0.34, 0.055, 8, 20)
                : new THREE.SphereGeometry(0.11, 10, 8);
        const mat = new THREE.MeshBasicMaterial({color});
        const mesh = new THREE.Mesh(geo, mat);
        if (p.kind === 'sniper' || p.kind === 'dronePulse' || p.kind === 'imaxBeam' || p.kind === 'strobeBolt') mesh.rotation.x = Math.PI / 2;
        if (p.kind === 'bossBlade' || p.kind === 'sonicWave' || p.kind === 'subwooferRing') mesh.rotation.x = Math.PI / 2;
        mesh.position.set(p.x, 1.05, p.z);
        this.scene.add(mesh);
        view = {id: p.id, kind: p.kind, mesh, x: p.x, z: p.z, vx: p.vx, vz: p.vz};
        this.projectiles.set(p.id, view);
      }
      view.x = p.x;
      view.z = p.z;
      view.vx = p.vx;
      view.vz = p.vz;
    }
    for (const [id, view] of this.projectiles) {
      if (!seen.has(id)) {
        disposeSceneRoot(view.mesh, this.scene);
        this.projectiles.delete(id);
      }
    }
  }

  syncProps(stageProps: StagePropState[]): void {
    const seen = new Set<string>();
    for (const p of stageProps) {
      if (p.used) continue;
      seen.add(p.id);
      let view = this.props.get(p.id);
      if (!view) {
        const {group, ring, update} = buildInteractivePropModel(p.kind);
        group.position.set(p.x, 0, p.z);
        this.scene.add(group);
        view = {id: p.id, kind: p.kind, group, ring, x: p.x, z: p.z, used: p.used, update};
        this.props.set(p.id, view);
      }
      view.used = p.used;
    }
    for (const [id, view] of this.props) {
      if (!seen.has(id)) {
        disposeSceneRoot(view.group, this.scene);
        this.props.delete(id);
      }
    }
  }

  flashEnemy(enemyId: string, crit = false): void {
    const view = this.enemies.get(enemyId);
    if (!view) return;
    view.flash = 1;
    if (crit) {
      this.shake(0.18);
      this.hitstop(0.035);
    }
    if (this.fx) {
      const comboBonus = this.lastCombo >= 10 ? 4 : this.lastCombo >= 5 ? 2 : 0;
      const count = (crit ? 20 : 11) + comboBonus;
      const speed = (crit ? 4.4 : 2.8) + Math.min(1.2, this.lastCombo / 25);
      this.fx.burst(view.x, 1.15, view.z, crit ? 0xffd166 : 0xff5566, count, speed);
      if (!crit && this.lastCombo >= 10) {
        this.fx.burst(view.x, 1.15, view.z, 0x9be8ff, Math.ceil(count / 2), speed * 0.85);
      }
    }
  }

  syncClones(clones: CloneState[]): void {
    const seen = new Set<string>();
    for (const c of clones) {
      seen.add(c.id);
      let view = this.clones.get(c.id);
      if (!view) {
        const built = buildCloneActor();
        built.group.position.set(c.x, 0, c.z);
        this.scene.add(built.group);
        view = {id: c.id, group: built.group, mat: built.mat, update: built.update, x: c.x, z: c.z, facing: c.facing, phase: Math.random() * Math.PI * 2};
        this.clones.set(c.id, view);
      }
      view.x = c.x;
      view.z = c.z;
      view.facing = c.facing;
    }
    for (const [id, view] of this.clones) {
      if (!seen.has(id)) {
        this.fx?.burst(view.x, 1.0, view.z, 0x2dd4bf, 12, 2.5);
        disposeSceneRoot(view.group, this.scene);
        this.clones.delete(id);
      }
    }
  }

  syncPips(pips: PipSlot[]): void {
    const seen = new Set<string>();
    for (const p of pips) {
      seen.add(p.id);
      let view = this.pips.get(p.id);
      if (!view) {
        const group = buildPipModel(p.prefabId);
        group.position.set(p.x, 0.25, p.z);
        this.scene.add(group);
        view = {id: p.id, group, x: p.x, z: p.z, phase: Math.random() * Math.PI * 2, prefabId: p.prefabId};
        this.pips.set(p.id, view);
      }
      view.x = p.x;
      view.z = p.z;
      view.prefabId = p.prefabId;
    }
    for (const [id, view] of this.pips) {
      if (!seen.has(id)) {
        this.fx?.burst(view.x, 0.8, view.z, 0xf97316, 22, 4.5);
        this.fx?.burstRing(view.x, 0.25, view.z, 0xfbbf24, 2.6);
        this.shake(0.28);
        audio.explosion();
        disposeSceneRoot(view.group, this.scene);
        this.pips.delete(id);
      }
    }
  }

  syncLunchboxes(boxes: LunchboxDrop[]): void {
    const seen = new Set<string>();
    for (const b of boxes) {
      seen.add(b.id);
      let view = this.lunchboxes.get(b.id);
      if (!view) {
        const group = buildLunchboxModel();
        group.position.set(b.x, 0.35, b.z);
        this.scene.add(group);
        view = {group, x: b.x, z: b.z, phase: Math.random() * Math.PI * 2};
        this.lunchboxes.set(b.id, view);
      }
      view.x = b.x;
      view.z = b.z;
    }
    for (const [id, view] of this.lunchboxes) {
      if (!seen.has(id)) {
        this.fx?.burst(view.x, 0.6, view.z, 0x34d399, 14, 3.0);
        this.fx?.burstRing(view.x, 0.15, view.z, 0x34d399, 1.3);
        disposeSceneRoot(view.group, this.scene);
        this.lunchboxes.delete(id);
      }
    }
  }

  syncFromState(state: GameState): void {
    this.lastCombo = state.player.combo;
    this.bossPhase = state.bossPhase;
    this.slowmoOn = state.player.slowmo > 0;
    const maxR = state.relics?.includes('silver_reel') ? 150 : PLAYER.MAX_REEL;
    this.player?.setReelRatio?.(state.player.reel / maxR);
    this.player?.setUltReady?.((state.player.ultimateGauge ?? 0) >= 100);
    this.player?.setShieldActive?.((state.player.shield ?? 0) > 0);
    const c = state.player.combo;
    const comboHex = c >= 30 ? 0xf43f5e : c >= 20 ? 0xfbbf24 : c >= 12 ? 0xc084fc : c >= 6 ? 0x38bdf8 : 0x34d399;
    this.player?.setComboRingColor?.(comboHex);
    this.syncEnemies(state.enemies);
    this.syncProjectiles(state.projectiles);
    this.syncProps(state.stageProps);
    this.syncOrbs(state.orbs);
    this.syncLunchboxes(state.lunchboxes ?? []);
    const stanceDef = STANCE_DEFS[state.stance];
    if (stanceDef) this.player?.setBladeColor?.(stanceDef.bladeHex);
    this.syncClones(state.clones);
    this.syncPips(state.pips);
    this.syncDecor(state.stageId);
  }

  syncDecor(stageId: string): void {
    if (this.decor && this.decor.name === `decor-${stageId}`) return;
    if (this.decor) {
      disposeSceneRoot(this.decor, this.scene);
      this.decor = null;
    }
    this.decor = buildStageDecor(stageId);
    this.scene.add(this.decor);
  }

  private bindPointer(): void {
    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', this.onPointerDown);
    el.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    el.addEventListener('wheel', this.onWheel, {passive: false});
    el.addEventListener('touchstart', this.onTouchStart, {passive: false});
    el.addEventListener('touchmove', this.onTouchMove, {passive: false});
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (e.target !== this.renderer.domElement) return;
    this.dragging = true;
    this.lastPointer = {x: e.clientX, y: e.clientY};
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.dragging) return;
    const dx = e.clientX - this.lastPointer.x;
    const dy = e.clientY - this.lastPointer.y;
    this.lastPointer = {x: e.clientX, y: e.clientY};
    this.input.rotateCamera(-dx * 0.008 * this.cameraSensitivity, dy * 0.005 * this.cameraSensitivity);
  };

  private onPointerUp = (): void => {
    this.dragging = false;
  };

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    this.input.zoomCamera(this.input.camera.distance + e.deltaY * 0.01);
  };

  private onTouchStart = (e: TouchEvent): void => {
    if (e.touches.length === 2) {
      this.pinchDist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY,
      );
    }
  };

  private onTouchMove = (e: TouchEvent): void => {
    if (e.touches.length === 2) {
      e.preventDefault();
      const dist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY,
      );
      const delta = this.pinchDist - dist;
      this.input.zoomCamera(this.input.camera.distance + delta * 0.02);
      this.pinchDist = dist;
    }
  };

  private loop = (): void => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const rawDelta = Math.min(this.timer.getDelta(), 0.05);
    const elapsed = this.timer.getElapsed();

    // 打擊頓幀
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - rawDelta);
      this.updateCamera(rawDelta, elapsed);
      this.renderer.render(this.scene, this.camera);
      return;
    }

    const delta = this.paused ? 0 : rawDelta;
    let moveSpeed = 0;

    if (!this.paused && !this.demoOrbit) {
      const {attacked, dashed} = stepPlayerMove(this.move, this.input, delta, this.speedScale);
      const dx = this.move.x - this.prevPlayerPos.x;
      const dz = this.move.z - this.prevPlayerPos.z;
      moveSpeed = delta > 0 ? Math.hypot(dx, dz) / delta : 0;
      this.prevPlayerPos.x = this.move.x;
      this.prevPlayerPos.z = this.move.z;

      if (attacked) {
        // 選用輔助鎖敵：朝向射程內最近活敵人微調，提升動作流暢度
        if (this.autoAim) {
          let bestDist = 3.2;
          let bestAngle: number | null = null;
          for (const view of this.enemies.values()) {
            if (!view.targetAlive) continue;
            const d = Math.hypot(view.x - this.move.x, view.z - this.move.z);
            if (d < bestDist) {
              bestDist = d;
              bestAngle = Math.atan2(view.x - this.move.x, view.z - this.move.z);
            }
          }
          if (bestAngle !== null) this.move.facing = bestAngle;
        }
        this.lastAttackAt = elapsed;
        this.player?.swing?.(this.move.attackStage);
        audio.swingStage(this.move.attackStage);
        this.fx?.spawnSlash(this.move.x, 1.15, this.move.z, this.move.facing, false, this.move.attackStage, this.lastCombo);
        this.onAttack?.(this.move.attackStage);
      }
      if (dashed) {
        audio.dash();
        this.player?.triggerDash?.();
        this.fx?.burst(this.move.x, 0.9, this.move.z, 0x34d399, 10, 2.2);
        this.fx?.burstRing(this.move.x, 0.12, this.move.z, 0x34d399, 1.1);
        this.onDash?.();
      }
    }

    if (this.player) {
      const g = this.player.group;
      g.position.x = this.move.x;
      g.position.z = this.move.z;
      g.rotation.y = this.move.facing;
    }

    // 場景雨絲／薄霧／主選單背景維持活潑流動
    this.alley?.update(elapsed, this.demoOrbit ? rawDelta : delta);
    this.player?.update(elapsed, this.demoOrbit ? rawDelta : delta, moveSpeed);
    this.updateEnemies(elapsed, delta);
    this.updateProjectiles(elapsed, delta);
    this.updateProps(elapsed, delta);
    this.updateOrbs(elapsed, delta);
    this.updateClones(elapsed, delta);
    this.updatePips(elapsed, delta);
    for (const box of this.lunchboxes.values()) {
      box.group.position.set(box.x, 0.35 + Math.sin(elapsed * 3.5 + box.phase) * 0.08, box.z);
      box.group.rotation.y += delta * 1.6;
    }
    this.fx?.update(delta);
    this.updateAtmosphere(rawDelta);

    this.updateCamera(rawDelta, elapsed);
    this.renderer.render(this.scene, this.camera);
  };

  private updateEnemies(elapsed: number, delta: number): void {
    for (const view of this.enemies.values()) {
      const g = view.handle.group;
      const targetDeath = view.targetAlive ? 0 : 1;
      view.death += (targetDeath - view.death) * Math.min(1, delta * 2.8);

      const nx = damp(g.position.x, view.x, 10, delta);
      const nz = damp(g.position.z, view.z, 10, delta);
      const moveSpd = delta > 0 ? Math.hypot(nx - g.position.x, nz - g.position.z) / delta : 0;
      g.position.x = nx;
      g.position.z = nz;
      g.position.y = -view.death * 0.38;
      g.rotation.x = -view.death * 1.3;

      if (view.targetAlive) {
        const ang = Math.atan2(this.move.x - view.x, this.move.z - view.z);
        g.rotation.y = dampAngle(g.rotation.y, ang, 10, delta);
      }

      // 更新 3D 頭頂精簡血條
      view.handle.setHpBar?.(
        view.targetAlive ? view.hp / Math.max(1, view.maxHp) : 0,
        view.stagger / 100,
        view.staggered > 0,
        this.camera.quaternion,
      );

      if (view.flash > 0) {
        view.flash = Math.max(0, view.flash - delta * 3.8);
        const k = view.flash;
        view.mats.forEach((m, i) => {
          if (k > 0) {
            m.emissive.setHex(0xff3344);
            m.emissiveIntensity = k * 0.95;
          } else {
            m.emissive.setHex(view.baseEmissive[i]);
            m.emissiveIntensity = view.baseEmissiveIntensity[i];
          }
        });
      } else {
        this.applyEnemyStatus(view, elapsed);
      }

      view.handle.update(elapsed, delta, moveSpd);
    }
  }

  private applyEnemyStatus(view: EnemyView, elapsed: number): void {
    const alive = view.targetAlive;
    const telegraph = view.handle.telegraph;
    if (telegraph) telegraph.visible = alive && view.windup > 0;

    const aura = view.handle.aura;
    if (aura) {
      const show = view.kind === 'boss' && alive && this.bossPhase > 0;
      aura.visible = show;
      if (show) {
        const phase = this.bossPhase;
        const outer = aura.children[0] as THREE.Mesh;
        const outerMat = outer.material as THREE.MeshBasicMaterial;
        outerMat.opacity = phase === 3 ? 0.85 : phase === 2 ? 0.7 : 0.5;
        outerMat.color.setHex(view.staggered > 0 ? 0x38bdf8 : phase === 3 ? 0xff6a3a : 0xff3344);
        aura.scale.setScalar(phase === 3 ? 1.25 : phase === 2 ? 1.12 : 1);
      }
    }

    const statusRing = view.handle.statusRing;
    let tint: number | null = null;
    let intensity = 0;
    if (view.staggered > 0) {
      tint = 0x38bdf8;
      intensity = 0.65 + Math.sin(elapsed * 12) * 0.2;
    } else if (view.frozen > 0) {
      tint = 0x3aa0ff;
      intensity = 0.6;
    } else if (view.fragile > 0) {
      tint = 0xbfefff;
      intensity = 0.4 + Math.sin(elapsed * 6) * 0.15;
    } else if (view.silenced > 0) {
      tint = 0x64748b;
      intensity = 0.25;
    } else if (view.windup > 0) {
      tint = 0xff3344;
      intensity = 0.5 + Math.sin(elapsed * 10) * 0.2;
    }

    if (statusRing) {
      const showRing = alive && (view.frozen > 0 || view.fragile > 0 || view.silenced > 0 || view.staggered > 0);
      statusRing.visible = showRing;
      if (showRing && tint !== null) {
        (statusRing.material as THREE.MeshBasicMaterial).color.setHex(tint);
      }
    }

    view.mats.forEach((m, i) => {
      if (tint !== null && alive) {
        m.emissive.setHex(tint);
        m.emissiveIntensity = Math.max(0, intensity);
      } else {
        m.emissive.setHex(view.baseEmissive[i]);
        m.emissiveIntensity = view.baseEmissiveIntensity[i];
      }
    });
  }

  private updateProjectiles(elapsed: number, delta: number): void {
    for (const view of this.projectiles.values()) {
      view.mesh.position.x = damp(view.mesh.position.x, view.x, 22, delta);
      view.mesh.position.z = damp(view.mesh.position.z, view.z, 22, delta);
      if (view.kind === 'bossBlade') {
        view.mesh.rotation.z = elapsed * 14;
      } else if (view.kind === 'sonicWave') {
        view.mesh.rotation.z = elapsed * 8;
        const pulse = 1 + Math.sin(elapsed * 14) * 0.22;
        view.mesh.scale.setScalar(pulse);
      } else if (view.kind === 'sniper' || view.kind === 'dronePulse') {
        view.mesh.rotation.y = Math.atan2(view.vx, view.vz);
      }
    }
  }

  private updateProps(elapsed: number, delta: number): void {
    for (const view of this.props.values()) {
      const dist = Math.hypot(view.x - this.move.x, view.z - this.move.z);
      const near = dist <= MELEE.PROP_RADIUS;
      view.ring.rotation.z = elapsed * (near ? 3.2 : 1.0);
      const scale = near ? 1.12 + Math.sin(elapsed * 8) * 0.1 : 0.92;
      view.ring.scale.setScalar(scale);
      (view.ring.material as THREE.MeshBasicMaterial).opacity = near ? 0.9 : 0.35;
      view.update?.(elapsed, delta);
    }
  }

  private updateOrbs(elapsed: number, delta: number): void {
    for (const view of this.orbs.values()) {
      view.birth = Math.min(1, view.birth + delta * 4);
      view.core.rotation.y += delta * 2.5;
      view.ringA.rotation.x += delta * 3.0;
      view.ringB.rotation.y += delta * 3.4;
      view.group.position.x = damp(view.group.position.x, view.x, 10, delta);
      view.group.position.z = damp(view.group.position.z, view.z, 10, delta);
      view.group.position.y = 0.65 + Math.sin(elapsed * 2.4 + view.phase) * 0.1;
      const fade = view.ttl < 2 ? Math.max(0, view.ttl / 2) : 1;
      view.mat.opacity = fade;

      const dist = Math.hypot(view.x - this.move.x, view.z - this.move.z);
      const near = dist < MELEE.PICKUP_RADIUS;
      const pop = easeOutBack(view.birth);
      const pulse = near ? 1 + Math.sin(elapsed * 8 + view.phase) * 0.14 : 1;
      view.group.scale.setScalar(pop * pulse);
      view.mat.emissiveIntensity = near ? 1.25 : 0.8;
    }
  }

  private updateClones(elapsed: number, delta: number): void {
    for (const view of this.clones.values()) {
      const g = view.group;
      g.position.x = damp(g.position.x, view.x, 10, delta);
      g.position.z = damp(g.position.z, view.z, 10, delta);
      g.position.y = Math.sin(elapsed * 2.4 + view.phase) * 0.04;
      g.rotation.y = dampAngle(g.rotation.y, view.facing, 12, delta);
      view.mat.opacity = 0.48 + Math.sin(elapsed * 3.5 + view.phase) * 0.1;
      view.update(elapsed, delta);
    }
  }

  private updatePips(elapsed: number, delta: number): void {
    for (const view of this.pips.values()) {
      view.group.position.x = damp(view.group.position.x, view.x, 10, delta);
      view.group.position.z = damp(view.group.position.z, view.z, 10, delta);
      if (view.prefabId === 'stool') {
        view.group.rotation.x += delta * 4.5;
        view.group.rotation.y += delta * 3.5;
        view.group.position.y = 0.65 + Math.sin(elapsed * 5 + view.phase) * 0.16;
      } else if (view.prefabId === 'bus') {
        view.group.rotation.y += delta * 0.8;
        view.group.position.y = 0.1 + Math.abs(Math.sin(elapsed * 6)) * 0.08;
      } else {
        view.group.rotation.y += delta * 2.0;
        view.group.position.y = 0.15 + Math.sin(elapsed * 3 + view.phase) * 0.08;
      }
    }
  }

  private updateAtmosphere(delta: number): void {
    const bgTarget = new THREE.Color(this.slowmoOn ? 0x080f1c : 0x07090f);
    const fogTarget = new THREE.Color(this.slowmoOn ? 0x0c192d : 0x0a0e18);
    const bg = this.scene.background as THREE.Color;
    bg.lerp(bgTarget, Math.min(1, delta * 3));
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.lerp(fogTarget, Math.min(1, delta * 3));
    }
    const expTarget = this.slowmoOn ? 0.94 : 1.08;
    this.renderer.toneMappingExposure = damp(this.renderer.toneMappingExposure, expTarget, 3, delta);
  }

  cueDesync(): void {
    this.fx?.burst(this.move.x, 1.2, this.move.z, 0x7dd3fc, 16, 3.4);
    this.fx?.burstRing(this.move.x, 0.4, this.move.z, 0x7dd3fc, 1.4);
    audio.desync();
  }

  cueJumpCut(cutPositions: Array<{x: number; z: number}>): void {
    this.fx?.burst(this.move.x, 1.1, this.move.z, 0xeef5f2, 14, 3.6);
    this.fx?.burstRing(this.move.x, 0.25, this.move.z, 0x34d399, 1.8);
    for (const pos of cutPositions) {
      this.fx?.burst(pos.x, 1.05, pos.z, 0xfef08a, 14, 3.8);
      this.fx?.burstRing(pos.x, 0.9, pos.z, 0x38bdf8, 1.1);
    }
    if (cutPositions.length > 0) {
      this.shake(0.22);
      this.hitstop(0.045);
    }
  }

  cueHurt(): void {
    this.player?.triggerHurt?.();
    this.shake(0.32);
    this.fx?.burst(this.move.x, 1.1, this.move.z, 0xf87171, 14, 3.2);
  }

  cueBossBreak(): void {
    for (const view of this.enemies.values()) {
      if (view.kind === 'boss' && view.targetAlive) {
        this.fx?.burst(view.x, 1.4, view.z, 0x38bdf8, 28, 4.8);
        this.fx?.burstRing(view.x, 0.3, view.z, 0xfbbf24, 3.0);
      }
    }
    this.shake(0.4);
    this.hitstop(0.06);
  }

  cueProp(kind: StagePropKind, x: number, z: number): void {
    const color =
      kind === 'barrel'
        ? 0xf97316
        : kind === 'spotlight'
          ? 0xfef08a
          : kind === 'boom_mic'
            ? 0x38bdf8
            : kind === 'film_crane'
              ? 0xfbbf24
              : 0xe6d4b0;
    this.fx?.burst(x, 0.9, z, color, kind === 'film_crane' ? 30 : 24, kind === 'film_crane' ? 5.4 : 4.5);
    this.fx?.burstRing(x, 0.25, z, color, kind === 'film_crane' ? 3.8 : kind === 'barrel' ? 2.8 : 2.2);
    this.shake(kind === 'film_crane' ? 0.4 : kind === 'barrel' ? 0.35 : 0.16);
  }

  cueUltimate(): void {
    this.fx?.burst(this.move.x, 1.3, this.move.z, 0xfbbf24, 42, 6.4);
    this.fx?.burst(this.move.x, 1.1, this.move.z, 0x34d399, 24, 4.8);
    this.fx?.burstRing(this.move.x, 0.3, this.move.z, 0xfbbf24, 5.2);
    this.shake(0.55);
    this.hitstop(0.08);
  }

  cueLaser(): void {
    this.fx?.burst(this.move.x, 1.15, this.move.z, 0xfef08a, 24, 5.8);
    this.fx?.burstRing(this.move.x, 0.25, this.move.z, 0xfde047, 2.6);
    this.shake(0.22);
  }

  cueVinylScratch(): void {
    this.fx?.burst(this.move.x, 1.0, this.move.z, 0xf472b6, 26, 4.6);
    this.fx?.burstRing(this.move.x, 0.25, this.move.z, 0xf472b6, 3.4);
    this.shake(0.2);
  }

  cueShieldBlock(): void {
    this.fx?.burst(this.move.x, 1.15, this.move.z, 0x38bdf8, 16, 3.4);
    this.fx?.burstRing(this.move.x, 0.3, this.move.z, 0x7dd3fc, 1.6);
  }

  cueRelic(): void {
    this.fx?.burst(this.move.x, 1.35, this.move.z, 0xfbbf24, 24, 3.8);
    this.fx?.burstRing(this.move.x, 0.2, this.move.z, 0xfbbf24, 2.2);
  }

  cueImaxFlare(): void {
    this.fx?.burst(this.move.x, 1.25, this.move.z, 0x22d3ee, 30, 6.2);
    this.fx?.burstRing(this.move.x, 0.35, this.move.z, 0x22d3ee, 4.4);
    this.shake(0.28);
  }

  cueCutReel(): void {
    this.fx?.burst(this.move.x, 1.15, this.move.z, 0xfb7185, 24, 4.6);
    this.fx?.burstRing(this.move.x, 0.25, this.move.z, 0x38bdf8, 3.2);
    this.shake(0.18);
  }

  cueProjector(x: number, z: number): void {
    this.fx?.burst(x, 1.25, z, 0x22d3ee, 34, 6.4);
    this.fx?.burstRing(x, 0.25, z, 0xfbbf24, 5.0);
    this.shake(0.32);
  }

  cueOrderComplete(): void {
    this.fx?.burst(this.move.x, 1.5, this.move.z, 0xfbbf24, 22, 3.6);
    this.fx?.burstRing(this.move.x, 0.2, this.move.z, 0x22d3ee, 2.6);
  }

  cueAtmosBass(): void {
    this.fx?.burst(this.move.x, 1.15, this.move.z, 0xa855f7, 34, 6.4);
    this.fx?.burstRing(this.move.x, 0.3, this.move.z, 0xa855f7, 4.8);
    this.shake(0.32);
  }

  cueColorGrade(): void {
    this.fx?.burst(this.move.x, 1.35, this.move.z, 0x67e8f9, 28, 5.4);
    this.fx?.burstRing(this.move.x, 0.25, this.move.z, 0xfde047, 4.0);
    this.shake(0.2);
  }

  cueConsole(x: number, z: number): void {
    this.fx?.burst(x, 1.25, z, 0xa855f7, 36, 6.6);
    this.fx?.burstRing(x, 0.25, z, 0x22d3ee, 5.2);
    this.shake(0.34);
  }


  cueThunder(): void {
    this.fx?.burst(this.move.x, 1.2, this.move.z, 0x38bdf8, 24, 5.2);
    this.fx?.burstRing(this.move.x, 0.3, this.move.z, 0x7dd3fc, 3.2);
    this.shake(0.24);
  }

  cueRewind(): void {
    this.fx?.burst(this.move.x, 1.0, this.move.z, 0xc084fc, 22, 3.6);
    this.fx?.burstRing(this.move.x, 0.25, this.move.z, 0xc084fc, 2.8);
  }

  cueHeal(): void {
    this.fx?.burst(this.move.x, 1.1, this.move.z, 0x34d399, 16, 2.8);
    this.fx?.burstRing(this.move.x, 0.2, this.move.z, 0x34d399, 1.5);
  }

  cuePerfectDodge(): void {
    this.fx?.burst(this.move.x, 1.0, this.move.z, 0x7dd3fc, 16, 3.8);
    this.fx?.burstRing(this.move.x, 0.2, this.move.z, 0x38bdf8, 1.8);
    this.hitstop(0.05);
  }

  private updateCamera(delta: number, elapsed: number): void {
    if (this.demoOrbit) {
      const a = elapsed * 0.22;
      this.camera.position.set(Math.sin(a) * 8.5, 4.0 + Math.sin(elapsed * 0.4) * 0.4, Math.cos(a) * 8.5);
      this.camera.lookAt(0, 1.4, -1.5);
      return;
    }

    const {azimuth, polar, distance} = this.input.camera;
    const target = new THREE.Vector3(this.move.x, 1.25, this.move.z);

    const x = target.x + distance * Math.sin(polar) * Math.sin(azimuth);
    const y = target.y + distance * Math.cos(polar);
    const z = target.z + distance * Math.sin(polar) * Math.cos(azimuth);
    const desired = new THREE.Vector3(x, y, z);

    this.camera.position.lerp(desired, 1 - Math.pow(0.002, 1 / 60));

    // 鏡頭震動衰減
    if (this.shakeIntensity > 0.001) {
      this.camera.position.x += (Math.random() - 0.5) * this.shakeIntensity;
      this.camera.position.y += (Math.random() - 0.5) * this.shakeIntensity * 0.7;
      this.shakeIntensity = Math.max(0, this.shakeIntensity - delta * 1.8);
    }

    this.camera.lookAt(target);
  }

  private onResize = (): void => {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w <= 0 || h <= 0) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  setTouchMove(x: number, z: number): void {
    this.input.setTouchMove(x, z);
  }

  setSpeedScale(scale: number): void {
    this.speedScale = Number.isFinite(scale) ? Math.max(0.5, scale) : 1;
  }

  queueDash(): void {
    this.input.queueDash();
  }

  queueAttack(): void {
    this.input.queueAttack();
  }

  setPlayerPosition(x: number, z: number): void {
    this.move.x = x;
    this.move.z = z;
    this.prevPlayerPos.x = x;
    this.prevPlayerPos.z = z;
  }

  readPlayer(): {x: number; z: number; facing: number} {
    return {x: this.move.x, z: this.move.z, facing: this.move.facing};
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.onResize);
    const el = this.renderer.domElement;
    el.removeEventListener('pointerdown', this.onPointerDown);
    el.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    el.removeEventListener('wheel', this.onWheel);
    el.removeEventListener('touchstart', this.onTouchStart);
    el.removeEventListener('touchmove', this.onTouchMove);
    this.input.dispose();

    for (const view of this.enemies.values()) disposeSceneRoot(view.handle.group, this.scene);
    this.enemies.clear();
    for (const view of this.orbs.values()) disposeSceneRoot(view.group, this.scene);
    this.orbs.clear();
    for (const view of this.projectiles.values()) disposeSceneRoot(view.mesh, this.scene);
    this.projectiles.clear();
    for (const view of this.props.values()) disposeSceneRoot(view.group, this.scene);
    this.props.clear();
    for (const view of this.lunchboxes.values()) disposeSceneRoot(view.group, this.scene);
    this.lunchboxes.clear();
    for (const view of this.clones.values()) disposeSceneRoot(view.group, this.scene);
    this.clones.clear();
    for (const view of this.pips.values()) disposeSceneRoot(view.group, this.scene);
    this.pips.clear();
    this.fx?.dispose();
    this.fx = null;
    if (this.decor) {
      disposeSceneRoot(this.decor, this.scene);
      this.decor = null;
    }
    if (this.alley) {
      disposeSceneRoot(this.alley.root, this.scene);
      this.alley = null;
    }
    if (this.player) disposeSceneRoot(this.player.group, this.scene);
    this.player = null;
    this.envTexture?.dispose();
    this.envTexture = null;
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
