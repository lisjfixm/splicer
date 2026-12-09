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
 * 目前載入第一幕 1-1 後巷；後續切場景時沿用此控制器更換 root。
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

    this.camera = new THREE.PerspectiveCamera(50, container.clientWidth / container.clientHeight, 0.1, 100);
    this.camera.position.set(0, 3.4, 8.5);
    this.camera.lookAt(0, 1.2, -2);

    this.mount();
    window.addEventListener('resize', this.onResize);
    this.loop();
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

  /** 第三人稱微跟隨鏡頭：固定後仰角，平滑貼著玩家。 */
  private updateCamera(): void {
    const target = new THREE.Vector3(this.move.x, 1.2, this.move.z);
    const camPos = new THREE.Vector3(this.move.x, 3.4, this.move.z + 8.5);
    this.camera.position.lerp(camPos, 1 - Math.pow(0.001, 1 / 60));
    this.camera.lookAt(target);
  }

  private onResize = (): void => {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  /** 玩家站位（後續接 game 層狀態同步時更新）。 */
  setPlayerPosition(x: number, z: number): void {
    this.move.x = x;
    this.move.z = z;
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.onResize);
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
