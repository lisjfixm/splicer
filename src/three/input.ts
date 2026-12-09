import {PLAYER} from '../game/constants';

/**
 * 鍵盤輸入狀態與行動端觸控位預留。
 * 座標約定：向前 = -Z，向右 = +X；鏡頭固定在玩家後方偏上。
 */
export class InputController {
  private keys = new Set<string>();
  /** 觸控虛擬搖桿向量（-1..1），行動端後續接 UI 時寫入。 */
  public touchMove = {x: 0, z: 0};
  /** 本幀觸發的衝刺／普攻，由消費方讀取後清掉。 */
  private dashQueued = false;
  private attackQueued = false;

  constructor() {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    const k = e.key.toLowerCase();
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'j', 'k'].includes(k)) {
      e.preventDefault();
    }
    this.keys.add(k);
    if (k === ' ') this.dashQueued = true;
    if (k === 'j' || k === 'k') this.attackQueued = true;
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.key.toLowerCase());
  };

  private onBlur = (): void => {
    this.keys.clear();
  };

  /** 移動輸入向量（已歸一化，避免斜向加速）。 */
  moveVector(): {x: number; z: number} {
    let x = 0;
    let z = 0;
    if (this.keys.has('w') || this.keys.has('arrowup')) z -= 1;
    if (this.keys.has('s') || this.keys.has('arrowdown')) z += 1;
    if (this.keys.has('a') || this.keys.has('arrowleft')) x -= 1;
    if (this.keys.has('d') || this.keys.has('arrowright')) x += 1;

    x += this.touchMove.x;
    z += this.touchMove.z;

    const len = Math.hypot(x, z);
    if (len > 0) {
      x /= len;
      z /= len;
    }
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
  dashTimer: number; // 剩餘衝刺秒數
  dashCooldown: number;
  attackTimer: number; // 普攻連段冷卻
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
 * 回傳本幀是否打出普攻（供 game 層／特效接線）。
 */
export function stepPlayerMove(
  state: PlayerMoveState,
  input: InputController,
  delta: number,
): {attacked: boolean} {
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
  if (input.consumeDash() && state.dashCooldown <= 0 && hasMove) {
    state.dashTimer = PLAYER.DASH_DURATION;
    state.dashCooldown = PLAYER.DASH_DURATION + 0.4;
  }

  const speed = state.dashTimer > 0 ? PLAYER.DASH_SPEED : PLAYER.MOVE_SPEED;
  if (hasMove) {
    state.x += move.x * speed * delta;
    state.z += move.z * speed * delta;
    // 朝向平滑轉向移動方向
    const target = Math.atan2(move.x, move.z);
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

  return {attacked};
}

function dampAngle(current: number, target: number, lambda: number, dt: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * Math.min(1, lambda * dt);
}
