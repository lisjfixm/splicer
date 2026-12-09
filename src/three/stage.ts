import * as THREE from 'three';
import {buildAlleyScene, type AlleySceneHandle} from './alleyScene';
import {buildDummy, buildPlayer, type ActorHandle} from './actors';
import {disposeSceneRoot} from './disposeUtils';
import {createPlayerMoveState, InputController, stepPlayerMove, type PlayerMoveState} from './input';
import {matPBR, neonSignTex} from './venueKit';
import {FxPool} from './fx';
import {audio} from './audio';
import type {CloneState, EnemyState, EnemyKind, GameState, OrbDrop, PipSlot} from '../game/types';
import {MELEE} from '../game/constants';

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

/** 音效球配色（依 §5.1 球種）。 */
const ORB_COLORS: Record<string, number> = {
  shotgun: 0xffb020,
  brake: 0x6ec6ff,
  glass: 0xbfefff,
  laugh: 0xff8ad1,
  nuke: 0xff5533,
  mute: 0x9aa0a6,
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
  targetAlive: boolean;
  death: number; // 0 站立 → 1 倒地
  flash: number; // 命中閃光計時
  mats: THREE.MeshStandardMaterial[];
  baseEmissive: number[];
  frozen: number;
  fragile: number;
  silenced: number;
  windup: number;
}

interface OrbView {
  id: string;
  orbId: string;
  mesh: THREE.Mesh;
  x: number;
  z: number;
  ttl: number;
  phase: number;
  mat: THREE.MeshStandardMaterial;
  /** 出生彈跳進度 0 → 1 */
  birth: number;
}

interface CloneView {
  id: string;
  group: THREE.Group;
  mat: THREE.MeshStandardMaterial;
  x: number;
  z: number;
  phase: number;
}

interface PipView {
  id: string;
  mesh: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
  x: number;
  z: number;
  phase: number;
  prefabId: string;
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

/** 出生彈跳曲線：0 → 1 的回彈 easeOutBack。 */
function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

/**
 * 舞台控制器：場景渲染、相機、光影、角色掛載與玩家操作迴圈。
 * 鏡頭為第三人稱環繞跟隨：方位角/俯角/視距可由鍵盤、滑鼠滾輪或觸拖調整。
 * 敵人與音效球占位由 game 層狀態透過 syncEnemies / syncOrbs 同步進來。
 */
export class Stage {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private alley: AlleySceneHandle | null = null;
  private player: ActorHandle | null = null;
  private enemies = new Map<string, EnemyView>();
  private orbs = new Map<string, OrbView>();
  private timer = new THREE.Timer();
  private raf = 0;
  private container: HTMLElement;
  private disposed = false;
  private envTexture: THREE.Texture | null = null;

  private input = new InputController();
  private move: PlayerMoveState = createPlayerMoveState();
  private fx: FxPool | null = null;
  private clones = new Map<string, CloneView>();
  private pips = new Map<string, PipView>();
  private decor: THREE.Group | null = null;
  /** 最近一次普攻事件時間戳（供 HUD／game 層訂閱）。 */
  public lastAttackAt = 0;

  // 由 game 層狀態快取的視覺驅動值（規則判定仍在 game 層）
  private lastCombo = 0;
  private bossPhase = 0;
  private slowmoOn = false;
  /** 玩家移速倍率（來自插件修正值，預設 1）。 */
  private speedScale = 1;

  /** 戰鬥回呼：普攻（含三段編號）／衝刺，由 React 層接線 game 邏輯。 */
  public onAttack: ((sequence: 0 | 1 | 2) => void) | null = null;
  public onDash: (() => void) | null = null;

  // 觸拖環視狀態
  private dragging = false;
  private lastPointer = {x: 0, y: 0};
  private pinchDist = 0;

  constructor(container: HTMLElement) {
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({antialias: true, powerPreference: 'high-performance'});
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x07090f);
    this.scene.fog = new THREE.Fog(0x0a0e18, 12, 30);
    this.applyEnvironment();

    this.camera = new THREE.PerspectiveCamera(50, container.clientWidth / container.clientHeight, 0.1, 100);
    this.camera.position.set(0, 3.4, 8.5);
    this.camera.lookAt(0, 1.2, -2);

    this.bindPointer();
    this.mount();
    window.addEventListener('resize', this.onResize);
    this.loop();
  }

  /** 生成簡易室內環境反射，提升金屬與濕地反光層次。 */
  private applyEnvironment(): void {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x0d121c);
    const fill = new THREE.DirectionalLight(0x88a6d8, 1.2);
    fill.position.set(3, 6, 2);
    envScene.add(fill);
    const warm = new THREE.DirectionalLight(0xffd9a0, 0.6);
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

  /** 依 game 層敵人狀態重建／更新占位假人（新增補建、消失移除）。 */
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
          targetAlive: e.alive,
          death: e.alive ? 0 : 1,
          flash: 0,
          mats: handle.materials,
          baseEmissive: handle.materials.map((m) => m.emissive.getHex()),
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

  /** 依 game 層音效球狀態重建／更新漂浮占位球。 */
  syncOrbs(orbs: OrbDrop[]): void {
    const seen = new Set<string>();
    for (const o of orbs) {
      seen.add(o.id);
      let view = this.orbs.get(o.id);
      if (!view) {
        const mat = matPBR({
          color: orbColor(o.orbId),
          emissive: orbColor(o.orbId),
          emissiveIntensity: 0.7,
          roughness: 0.3,
          metalness: 0.1,
        });
        mat.transparent = true;
        const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 1), mat);
        mesh.position.set(o.x, 0.6, o.z);
        this.scene.add(mesh);
        view = {id: o.id, orbId: o.orbId, mesh, x: o.x, z: o.z, ttl: o.ttl, phase: Math.random() * Math.PI * 2, mat, birth: 0};
        this.orbs.set(o.id, view);
      }
      view.x = o.x;
      view.z = o.z;
      view.ttl = o.ttl;
    }
    for (const [id, view] of this.orbs) {
      if (!seen.has(id)) {
        // 拾取／消散離場：於最後位置爆出粒子與光環，再釋放占位
        if (this.fx) {
          const color = orbColor(view.orbId);
          this.fx.burst(view.x, 0.6, view.z, color, 10, 2.4);
          this.fx.burstRing(view.x, 0.5, view.z, color, 0.9);
        }
        disposeSceneRoot(view.mesh, this.scene);
        this.orbs.delete(id);
      }
    }
  }

  /** 指定敵人播放一次命中閃光；暴擊金色大團，普通命中紅／青小團，連擊層級放大粒子。 */
  flashEnemy(enemyId: string, crit = false): void {
    const view = this.enemies.get(enemyId);
    if (!view) return;
    view.flash = 1;
    if (this.fx) {
      const comboBonus = this.lastCombo >= 10 ? 4 : this.lastCombo >= 5 ? 2 : 0;
      const count = (crit ? 18 : 10) + comboBonus;
      const speed = (crit ? 4 : 2.5) + Math.min(1, this.lastCombo / 30);
      // 暴擊金團；普通命中以紅為主，高連擊疊一團青色粒子
      this.fx.burst(view.x, 1.1, view.z, crit ? 0xffd166 : 0xff5566, count, speed);
      if (!crit && this.lastCombo >= 10) {
        this.fx.burst(view.x, 1.1, view.z, 0x9be8ff, Math.ceil(count / 2), speed * 0.8);
      }
    }
  }

  /** 同步影分身占位（半透明青色複製體）。 */
  syncClones(clones: CloneState[]): void {
    const seen = new Set<string>();
    for (const c of clones) {
      seen.add(c.id);
      let view = this.clones.get(c.id);
      if (!view) {
        const mat = matPBR({color: 0x2fd6c4, roughness: 0.5, metalness: 0.1, transparent: true, opacity: 0.55});
        const group = new THREE.Group();
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.7, 0.26), mat);
        body.position.y = 1.0;
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), mat);
        head.position.y = 1.55;
        group.add(body, head);
        group.position.set(c.x, 0, c.z);
        this.scene.add(group);
        view = {id: c.id, group, mat, x: c.x, z: c.z, phase: Math.random() * Math.PI * 2};
        this.clones.set(c.id, view);
      }
      view.x = c.x;
      view.z = c.z;
    }
    for (const [id, view] of this.clones) {
      if (!seen.has(id)) {
        disposeSceneRoot(view.group, this.scene);
        this.clones.delete(id);
      }
    }
  }

  /** 同步畫中畫素材物件（巴士／摺凳／氣罐占位）。 */
  syncPips(pips: PipSlot[]): void {
    const seen = new Set<string>();
    for (const p of pips) {
      seen.add(p.id);
      let view = this.pips.get(p.id);
      if (!view) {
        const mat = matPBR({color: 0xd9a520, roughness: 0.5, metalness: 0.2, emissive: 0xd9a520, emissiveIntensity: 0.3});
        const geo = p.prefabId === 'bus'
          ? new THREE.BoxGeometry(2.6, 1.2, 1.1)
          : p.prefabId === 'barrel'
            ? new THREE.CylinderGeometry(0.3, 0.3, 0.9, 14)
            : new THREE.BoxGeometry(0.42, 0.1, 0.42);
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(p.x, 0.6, p.z);
        this.scene.add(mesh);
        view = {id: p.id, mesh, mat, x: p.x, z: p.z, phase: Math.random() * Math.PI * 2, prefabId: p.prefabId};
        this.pips.set(p.id, view);
      }
      view.x = p.x;
      view.z = p.z;
      view.prefabId = p.prefabId;
    }
    for (const [id, view] of this.pips) {
      if (!seen.has(id)) {
        disposeSceneRoot(view.mesh, this.scene);
        this.pips.delete(id);
      }
    }
  }

  /** 由 game 層狀態一次同步全部占位與場景點綴。 */
  syncFromState(state: GameState): void {
    this.lastCombo = state.player.combo;
    this.bossPhase = state.bossPhase;
    this.slowmoOn = state.player.slowmo > 0;
    this.syncEnemies(state.enemies);
    this.syncOrbs(state.orbs);
    this.syncClones(state.clones);
    this.syncPips(state.pips);
    this.syncDecor(state.stageId);
  }

  /** 依節點切換場景點綴（霓虹字牌、燈色、道具）。 */
  syncDecor(stageId: string): void {
    if (this.decor && this.decor.name === `decor-${stageId}`) return;
    if (this.decor) {
      disposeSceneRoot(this.decor, this.scene);
      this.decor = null;
    }
    const decor = new THREE.Group();
    decor.name = `decor-${stageId}`;

    const theme: Record<string, {label: string; neon: string; light: number}> = {
      'act1-1': {label: '後巷', neon: '#ff2d95', light: 0xff2d95},
      'act1-2': {label: '大排檔', neon: '#2de08a', light: 0x2de08a},
      'act1-3': {label: '鷹架', neon: '#7dd3fc', light: 0x6ec6ff},
      'act1-6': {label: '攝影棚', neon: '#f5d0fe', light: 0xff5566},
    };
    const t = theme[stageId] ?? theme['act1-1'];
    const tex = neonSignTex(t.label, t.neon);
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(1.8, 1.8),
      new THREE.MeshStandardMaterial({map: tex, emissive: new THREE.Color(t.neon), emissiveIntensity: 0.5, roughness: 0.5}),
    );
    sign.position.set(0, 2.4, -8.6);
    decor.add(sign);

    const light = new THREE.PointLight(t.light, 0.8, 10, 1.5);
    light.position.set(0, 2.6, -6);
    decor.add(light);

    // 節點專屬道具占位
    if (stageId === 'act1-2') {
      for (let i = -1; i <= 1; i++) {
        const lantern = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), matPBR({color: 0xc23b2e, emissive: 0xc23b2e, emissiveIntensity: 0.5}));
        lantern.position.set(i * 2.2, 2.2, -5);
        decor.add(lantern);
      }
    } else if (stageId === 'act1-3') {
      for (let i = -1; i <= 1; i++) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.4, 8), matPBR({color: 0x6b5a3a, roughness: 0.9}));
        pole.position.set(i * 2.4, 1.7, -5);
        decor.add(pole);
      }
    }

    this.scene.add(decor);
    this.decor = decor;
  }

  private bindPointer(): void {
    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', this.onPointerDown);
    el.addEventListener('pointermove', this.onPointerMove);
    el.addEventListener('pointerup', this.onPointerUp);
    el.addEventListener('pointercancel', this.onPointerUp);
    el.addEventListener('wheel', this.onWheel, {passive: false});
    el.addEventListener('touchstart', this.onTouchStart, {passive: false});
    el.addEventListener('touchmove', this.onTouchMove, {passive: false});
  }

  private onPointerDown = (e: PointerEvent): void => {
    this.dragging = true;
    this.lastPointer = {x: e.clientX, y: e.clientY};
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.dragging) return;
    const dx = e.clientX - this.lastPointer.x;
    const dy = e.clientY - this.lastPointer.y;
    this.lastPointer = {x: e.clientX, y: e.clientY};
    // 拖曳直觀：手指往右帶，視野跟著往右（方位角取反）
    this.input.rotateCamera(-dx * 0.008, dy * 0.005);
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
    const delta = Math.min(this.timer.getDelta(), 0.05); // 避免切換分頁後大 delta 穿透
    const elapsed = this.timer.getElapsed();

    // 玩家操作 → 邏輯狀態
    const {attacked, dashed} = stepPlayerMove(this.move, this.input, delta, this.speedScale);
    if (attacked) {
      this.lastAttackAt = elapsed;
      this.player?.swing?.();
      audio.swingStage(this.move.attackStage);
      this.fx?.spawnSlash(this.move.x, 1.2, this.move.z, this.move.facing, false, this.move.attackStage, this.lastCombo);
      this.onAttack?.(this.move.attackStage);
    }
    if (dashed) {
      audio.dash();
      this.onDash?.();
    }

    // 同步到場景角色
    if (this.player) {
      const g = this.player.group;
      g.position.x = this.move.x;
      g.position.z = this.move.z;
      g.rotation.y = this.move.facing;
    }

    this.alley?.update(elapsed, delta);
    this.player?.update(elapsed, delta);
    this.updateEnemies(elapsed, delta);
    this.updateOrbs(elapsed, delta);
    this.updateClones(elapsed, delta);
    this.updatePips(elapsed, delta);
    this.fx?.update(delta);
    this.updateAtmosphere(delta);

    this.updateCamera();
    this.renderer.render(this.scene, this.camera);
  };

  /** 敵人占位：貼合站位、面向玩家、命中閃光衰減、狀態染色、倒地動畫。 */
  private updateEnemies(elapsed: number, delta: number): void {
    for (const view of this.enemies.values()) {
      const g = view.handle.group;
      const targetDeath = view.targetAlive ? 0 : 1;
      view.death += (targetDeath - view.death) * Math.min(1, delta * 2.4);

      g.position.x = damp(g.position.x, view.x, 10, delta);
      g.position.z = damp(g.position.z, view.z, 10, delta);
      g.position.y = -view.death * 0.35;
      g.rotation.x = -view.death * 1.25;

      if (view.targetAlive) {
        const ang = Math.atan2(this.move.x - view.x, this.move.z - view.z);
        g.rotation.y = dampAngle(g.rotation.y, ang, 10, delta);
      }

      if (view.flash > 0) {
        view.flash = Math.max(0, view.flash - delta * 3.5);
        const k = view.flash;
        view.mats.forEach((m, i) => {
          if (k > 0) {
            m.emissive.setHex(0xff3344);
            m.emissiveIntensity = k * 0.9;
          } else {
            m.emissive.setHex(view.baseEmissive[i]);
            m.emissiveIntensity = 0;
          }
        });
      } else {
        this.applyEnemyStatus(view, elapsed);
      }

      view.handle.update(elapsed, delta);
    }
  }

  /** 敵人狀態染色：定身藍／易碎青脈動／靜音灰／前搖紅提示；Boss 氣場依階段切換。 */
  private applyEnemyStatus(view: EnemyView, elapsed: number): void {
    const alive = view.targetAlive;

    const telegraph = view.handle.telegraph;
    if (telegraph) telegraph.visible = alive && view.windup > 0;

    const aura = view.handle.aura;
    if (aura) {
      const show = view.kind === 'boss' && this.bossPhase > 0;
      aura.visible = show;
      if (show) {
        const phase = this.bossPhase;
        const auraMat = aura.material as THREE.MeshStandardMaterial;
        auraMat.opacity = phase === 3 ? 0.8 : phase === 2 ? 0.65 : 0.45;
        auraMat.emissive.setHex(phase === 3 ? 0xff6a3a : 0xff3344);
        aura.scale.setScalar(phase === 3 ? 1.2 : phase === 2 ? 1.1 : 1);
      }
    }

    let tint: number | null = null;
    let intensity = 0;
    if (view.frozen > 0) {
      tint = 0x3aa0ff;
      intensity = 0.55;
    } else if (view.fragile > 0) {
      tint = 0xbfefff;
      intensity = 0.35 + Math.sin(elapsed * 6) * 0.15;
    } else if (view.silenced > 0) {
      tint = 0x555a60;
      intensity = 0.15;
    } else if (view.windup > 0) {
      tint = 0xff3344;
      intensity = 0.5 + Math.sin(elapsed * 10) * 0.2;
    }

    view.mats.forEach((m, i) => {
      if (tint !== null) {
        m.emissive.setHex(tint);
        m.emissiveIntensity = Math.max(0, intensity);
      } else {
        m.emissive.setHex(view.baseEmissive[i]);
        m.emissiveIntensity = 0;
      }
    });
  }

  /** 音效球：出生彈跳、漂浮旋轉、近距脈衝加亮，過期淡出。 */
  private updateOrbs(elapsed: number, delta: number): void {
    for (const view of this.orbs.values()) {
      view.birth = Math.min(1, view.birth + delta * 4);
      view.mesh.rotation.y += delta * 2.2;
      view.mesh.position.x = damp(view.mesh.position.x, view.x, 10, delta);
      view.mesh.position.z = damp(view.mesh.position.z, view.z, 10, delta);
      view.mesh.position.y = 0.6 + Math.sin(elapsed * 2 + view.phase) * 0.1;
      const fade = view.ttl < 2 ? Math.max(0, view.ttl / 2) : 1;
      view.mat.opacity = fade;

      // 進入可拾取範圍：脈衝加亮（僅視覺，吸附規則在 game 層）
      const dist = Math.hypot(view.x - this.move.x, view.z - this.move.z);
      const near = dist < MELEE.PICKUP_RADIUS;
      const pop = easeOutBack(view.birth);
      const pulse = near ? 1 + Math.sin(elapsed * 8 + view.phase) * 0.12 : 1;
      view.mesh.scale.setScalar(pop * pulse);
      view.mat.emissiveIntensity = near ? 1.1 : 0.7;
    }
  }

  /** 影分身：貼合站位、半透明呼吸浮動。 */
  private updateClones(elapsed: number, delta: number): void {
    for (const view of this.clones.values()) {
      const g = view.group;
      g.position.x = damp(g.position.x, view.x, 10, delta);
      g.position.z = damp(g.position.z, view.z, 10, delta);
      g.position.y = Math.sin(elapsed * 2 + view.phase) * 0.05;
      view.mat.opacity = 0.45 + Math.sin(elapsed * 3 + view.phase) * 0.1;
    }
  }

  /** 畫中畫物件：漂浮旋轉，臨近引爆前加重閃光。 */
  private updatePips(elapsed: number, delta: number): void {
    for (const view of this.pips.values()) {
      view.mesh.position.x = damp(view.mesh.position.x, view.x, 10, delta);
      view.mesh.position.z = damp(view.mesh.position.z, view.z, 10, delta);
      view.mesh.rotation.y += delta * 1.5;
      view.mesh.position.y = 0.7 + Math.sin(elapsed * 2 + view.phase) * 0.12;
    }
  }

  /** 慢動作氛圍：背景／霧色偏冷藍、曝光略降，平緩過渡（僅 three 層可做到的氛圍）。 */
  private updateAtmosphere(delta: number): void {
    const bgTarget = new THREE.Color(this.slowmoOn ? 0x080d16 : 0x07090f);
    const fogTarget = new THREE.Color(this.slowmoOn ? 0x0b1424 : 0x0a0e18);
    const bg = this.scene.background as THREE.Color;
    bg.lerp(bgTarget, Math.min(1, delta * 3));
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.lerp(fogTarget, Math.min(1, delta * 3));
    }
    const expTarget = this.slowmoOn ? 0.95 : 1.05;
    this.renderer.toneMappingExposure = damp(this.renderer.toneMappingExposure, expTarget, 3, delta);
  }

  /** 脫拍出手視覺提示：青色粒子 + 光環（由 App／能力觸發時呼叫）。 */
  cueDesync(): void {
    this.fx?.burst(this.move.x, 1.2, this.move.z, 0x7dd3fc, 14, 3.2);
    this.fx?.burstRing(this.move.x, 0.5, this.move.z, 0x7dd3fc, 1.2);
    audio.desync();
  }

  /** 第三人稱環繞跟隨：依方位角/俯角/視距定位，平滑貼著玩家。 */
  private updateCamera(): void {
    const {azimuth, polar, distance} = this.input.camera;
    const target = new THREE.Vector3(this.move.x, 1.2, this.move.z);

    // 球座標 → 相機位置（azimuth=0 在玩家正後方 +Z）
    const x = target.x + distance * Math.sin(polar) * Math.sin(azimuth);
    const y = target.y + distance * Math.cos(polar);
    const z = target.z + distance * Math.sin(polar) * Math.cos(azimuth);
    const desired = new THREE.Vector3(x, y, z);

    this.camera.position.lerp(desired, 1 - Math.pow(0.002, 1 / 60));
    this.camera.lookAt(target);
  }

  private onResize = (): void => {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  /** 暴露給 React 觸控 UI：寫入搖桿向量。 */
  setTouchMove(x: number, z: number): void {
    this.input.setTouchMove(x, z);
  }

  /** 由 game 層插件修正值寫入玩家移速倍率（≥0.5）。 */
  setSpeedScale(scale: number): void {
    this.speedScale = Number.isFinite(scale) ? Math.max(0.5, scale) : 1;
  }

  /** 暴露給 React 觸控 UI：衝刺／普攻。 */
  queueDash(): void {
    this.input.queueDash();
  }

  queueAttack(): void {
    this.input.queueAttack();
  }

  /** 玩家站位（後續接 game 層狀態同步時更新）。 */
  setPlayerPosition(x: number, z: number): void {
    this.move.x = x;
    this.move.z = z;
  }

  /** 目前玩家站位與朝向（game 層回寫用）。 */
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
    el.removeEventListener('pointerup', this.onPointerUp);
    el.removeEventListener('pointercancel', this.onPointerUp);
    el.removeEventListener('wheel', this.onWheel);
    el.removeEventListener('touchstart', this.onTouchStart);
    el.removeEventListener('touchmove', this.onTouchMove);
    this.input.dispose();

    for (const view of this.enemies.values()) disposeSceneRoot(view.handle.group, this.scene);
    this.enemies.clear();
    for (const view of this.orbs.values()) disposeSceneRoot(view.mesh, this.scene);
    this.orbs.clear();
    for (const view of this.clones.values()) disposeSceneRoot(view.group, this.scene);
    this.clones.clear();
    for (const view of this.pips.values()) disposeSceneRoot(view.mesh, this.scene);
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
