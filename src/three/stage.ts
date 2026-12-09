import * as THREE from 'three';
import {buildAlleyScene, type AlleySceneHandle} from './alleyScene';
import {buildDummy, buildPlayer, type ActorHandle} from './actors';
import {disposeSceneRoot} from './disposeUtils';
import {createPlayerMoveState, InputController, stepPlayerMove, type PlayerMoveState} from './input';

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

/**
 * 舞台控制器：場景渲染、相機、光影、角色掛載與玩家操作迴圈。
 * 鏡頭為第三人稱環繞跟隨：方位角/俯角/視距可由鍵盤、滑鼠滾輪或觸拖調整。
 */
export class Stage {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private alley: AlleySceneHandle | null = null;
  private player: ActorHandle | null = null;
  private dummies: ActorHandle[] = [];
  private timer = new THREE.Timer();
  private raf = 0;
  private container: HTMLElement;
  private disposed = false;

  private input = new InputController();
  private move: PlayerMoveState = createPlayerMoveState();
  /** 最近一次普攻事件時間戳（供 HUD／game 層訂閱）。 */
  public lastAttackAt = 0;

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
    pmrem.dispose();
  }

  private mount(): void {
    this.alley = buildAlleyScene(this.scene);

    this.player = buildPlayer();
    this.player.group.position.set(this.move.x, 0, this.move.z);
    this.scene.add(this.player.group);

    // 場景占位：1 狙擊手（遠端高台）＋2 巡邏警員（後巷）
    const sniper = buildDummy('sniper');
    sniper.group.position.set(6, 0, -8);
    this.scene.add(sniper.group);
    this.dummies.push(sniper);

    const patrolA = buildDummy('cop');
    patrolA.group.position.set(-3, 0, -3);
    this.scene.add(patrolA.group);
    this.dummies.push(patrolA);

    const patrolB = buildDummy('cop');
    patrolB.group.position.set(3, 0, -4);
    this.scene.add(patrolB.group);
    this.dummies.push(patrolB);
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
    const {attacked} = stepPlayerMove(this.move, this.input, delta);
    if (attacked) this.lastAttackAt = elapsed;

    // 同步到場景角色
    if (this.player) {
      const g = this.player.group;
      g.position.x = this.move.x;
      g.position.z = this.move.z;
      g.rotation.y = this.move.facing;
    }

    this.alley?.update(elapsed, delta);
    this.player?.update(elapsed);
    for (const d of this.dummies) d.update(elapsed);

    this.updateCamera();
    this.renderer.render(this.scene, this.camera);
  };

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
    if (this.alley) {
      disposeSceneRoot(this.alley.root, this.scene);
      this.alley = null;
    }
    for (const d of this.dummies) disposeSceneRoot(d.group, this.scene);
    this.dummies = [];
    if (this.player) disposeSceneRoot(this.player.group, this.scene);
    this.player = null;
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
