import {PLAYER} from '../game/constants';

/** 鏡頭俯角合法區間（弧度）。 */
export const CAMERA_POLAR = {min: 0.25, max: Math.PI / 2.05} as const;
/** 鏡頭視距合法區間（公尺）。 */
export const CAMERA_DISTANCE = {min: 3.5, max: 13} as const;

/** 限制俯角到合法區間（純函式，方便測試）。 */
export function clampPolar(polar: number): number {
  return Math.max(CAMERA_POLAR.min, Math.min(CAMERA_POLAR.max, polar));
}

/** 限制視距到合法區間（純函式，方便測試）。 */
export function clampDistance(distance: number): number {
  return Math.max(CAMERA_DISTANCE.min, Math.min(CAMERA_DISTANCE.max, distance));
}

/**
 * 輸入控制器：鍵盤 + 行動端觸控搖桿 + 鏡頭環視狀態。
 * 座標約定：世界向前 = -Z，向右 = +X；鏡頭方位角 azimuth 繞 Y 軸。
 */
export class InputController {
  private keys = new Set<string>();
  /** 觸控虛擬搖桿向量（-1..1），由行動端 UI 寫入。 */
  public touchMove = {x: 0, z: 0};
  /** 本幀觸發的衝刺／普攻，由消費方讀取後清掉。 */
  private dashQueued = false;
  private attackQueued = false;

  /** 鏡頭狀態：方位角（環繞玩家）與俯角、視距。 */
  public camera = {
    azimuth: 0, // 0 = 玩家正後方
    polar: Math.PI / 3.2, // 俯角，越大越平
    distance: 8.5,
  };

  constructor() {
    if (typeof window === 'undefined') return;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    const k = e.key.toLowerCase();
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'j', 'k', 'q', 'e'].includes(k)) {
      e.preventDefault();
    }
    this.keys.add(k);
    if (k === ' ') this.dashQueued = true;
    if (k === 'j' || k === 'k') this.attackQueued = true;
    // 鍵盤環視：Q / E 轉鏡頭
    if (k === 'q') this.camera.azimuth -= 0.12;
    if (k === 'e') this.camera.azimuth += 0.12;
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.key.toLowerCase());
  };

  private onBlur = (): void => {
    this.keys.clear();
  };

  /** 行動端 UI 寫入搖桿向量。 */
  setTouchMove(x: number, z: number): void {
    this.touchMove.x = x;
    this.touchMove.z = z;
  }

  /** 觸控觸發衝刺。 */
  queueDash(): void {
    this.dashQueued = true;
  }

  /** 觸控觸發普攻。 */
  queueAttack(): void {
    this.attackQueued = true;
  }

  /** 鏡頭環視增量（拖曳用）。 */
  rotateCamera(dAzimuth: number, dPolar: number): void {
    this.camera.azimuth += dAzimuth;
    this.camera.polar = clampPolar(this.camera.polar + dPolar);
  }

  /** 鏡頭視距縮放（滾輪／捏合）。 */
  zoomCamera(distance: number): void {
    this.camera.distance = clampDistance(distance);
  }

  /** 移動輸入向量（消費端再歸一化）。 */
  moveVector(): {x: number; z: number} {
    let x = 0;
    let z = 0;
    if (this.keys.has('w') || this.keys.has('arrowup')) z -= 1;
    if (this.keys.has('s') || this.keys.has('arrowdown')) z += 1;
    if (this.keys.has('a') || this.keys.has('arrowleft')) x -= 1;
    if (this.keys.has('d') || this.keys.has('arrowright')) x += 1;

    x += this.touchMove.x;
    z += this.touchMove.z;
    return {x, z};
  }

  /** 有無移動輸入。 */
  hasMove(): boolean {
    const v = this.moveVector();
    return Math.hypot(v.x, v.z) > 0.001;
  }

  consumeDash(): boolean {
    const v = this.dashQueued;
    this.dashQueued = false;
    return v;
  }

  consumeAttack(): boolean {
    const v = this.attackQueued;
    this.attackQueued = false;
    return v;
  }

  dispose(): void {
    if (typeof window === 'undefined') return;
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
  }
}

/** 玩家即時移動狀態（衝刺計時、普攻連段節奏）。 */
export interface PlayerMoveState {
  x: number;
  z: number;
  facing: number;
  dashTimer: number;
  dashCooldown: number;
  attackTimer: number;
  attackStage: 0 | 1 | 2;
  moving: boolean;
}

export function createPlayerMoveState(): PlayerMoveState {
  return {
    x: 0,
    z: 4,
    facing: 0,
    dashTimer: 0,
    dashCooldown: 0,
    attackTimer: 0,
    attackStage: 0,
    moving: false,
  };
}

const BOUND_X = 6.4;
const BOUND_Z_MIN = -8.4;
const BOUND_Z_MAX = 8.4;

/**
 * 依輸入與物理常數更新玩家位置／朝向／衝刺／普攻節奏。
 * 移動向量依鏡頭方位旋轉，使「向前」永遠對準鏡頭前方。
 */
export function stepPlayerMove(
  state: PlayerMoveState,
  input: InputController,
  delta: number,
  speedScale = 1,
): {attacked: boolean; dashed: boolean} {
  const raw = input.moveVector();
  const rawLen = Math.hypot(raw.x, raw.z);
  const move = rawLen > 0 ? {x: raw.x / rawLen, z: raw.z / rawLen} : {x: 0, z: 0};
  const hasMove = rawLen > 0.001;
  state.moving = hasMove;

  // 冷卻與計時
  state.dashCooldown = Math.max(0, state.dashCooldown - delta);
  state.dashTimer = Math.max(0, state.dashTimer - delta);
  state.attackTimer = Math.max(0, state.attackTimer - delta);

  // 觸發衝刺
  let dashed = false;
  if (input.consumeDash() && state.dashCooldown <= 0 && hasMove) {
    state.dashTimer = PLAYER.DASH_DURATION;
    state.dashCooldown = PLAYER.DASH_DURATION + 0.4;
    dashed = true;
  }

  const speed = state.dashTimer > 0 ? PLAYER.DASH_SPEED : PLAYER.MOVE_SPEED * Math.max(0.5, speedScale);
  if (hasMove) {
    // 把輸入向量旋轉到鏡頭座標系
    const a = input.camera.azimuth;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    const worldX = move.x * cos - move.z * sin;
    const worldZ = move.x * sin + move.z * cos;
    state.x += worldX * speed * delta;
    state.z += worldZ * speed * delta;
    const target = Math.atan2(worldX, worldZ);
    state.facing = dampAngle(state.facing, target, 12, delta);
  }

  // 場景邊界
  state.x = Math.max(-BOUND_X, Math.min(BOUND_X, state.x));
  state.z = Math.max(BOUND_Z_MIN, Math.min(BOUND_Z_MAX, state.z));

  // 普攻觸發
  let attacked = false;
  if (input.consumeAttack() && state.attackTimer <= 0) {
    attacked = true;
    state.attackTimer = 1 / PLAYER.ATTACK_INTERVAL;
    state.attackStage = ((state.attackStage + 1) % 3) as 0 | 1 | 2;
  }

  return {attacked, dashed};
}

function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * Math.min(1, lambda * dt);
}
