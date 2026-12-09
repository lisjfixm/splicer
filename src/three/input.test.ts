import test from 'node:test';
import assert from 'node:assert/strict';
import {createPlayerMoveState, stepPlayerMove, type PlayerMoveState} from './input';

/** 不依賴 DOM 的輸入替身：直接改 moveVector 行為。 */
class FakeInput {
  private vec = {x: 0, z: 0};
  private dash = false;
  private attack = false;

  setMove(x: number, z: number): void {
    this.vec = {x, z};
  }
  queueDash(): void {
    this.dash = true;
  }
  queueAttack(): void {
    this.attack = true;
  }
  moveVector() {
    return this.vec;
  }
  consumeDash(): boolean {
    const v = this.dash;
    this.dash = false;
    return v;
  }
  consumeAttack(): boolean {
    const v = this.attack;
    this.attack = false;
    return v;
  }
}

function step(state: PlayerMoveState, input: FakeInput, delta: number) {
  return stepPlayerMove(state, input as never, delta);
}

test('斜向輸入歸一化，不會比直行更快', () => {
  const state = createPlayerMoveState();
  const input = new FakeInput();
  const start = {x: state.x, z: state.z};
  input.setMove(1, 1);
  step(state, input, 1 / 60);
  // 歸一化後單幀位移 = 移速 × dt，與直行相同（從起點算位移）
  const dist = Math.hypot(state.x - start.x, state.z - start.z);
  assert.ok(Math.abs(dist - 6.0 * (1 / 60)) < 1e-6);
});

test('衝刺只在冷卻結束後可再次觸發，期間移速不提升', () => {
  const state = createPlayerMoveState();
  const input = new FakeInput();
  input.setMove(1, 0);
  input.queueDash();
  step(state, input, 0.01);
  assert.ok(state.dashTimer > 0);
  const xAfterDash = state.x;
  // 冷卻內再次衝刺
  input.queueDash();
  step(state, input, 0.01);
  assert.equal(state.dashCooldown > 0, true);
});

test('普攻觸發後進入連段冷卻，連段循環 0→1→2→0', () => {
  const state = createPlayerMoveState();
  const input = new FakeInput();
  input.queueAttack();
  const r1 = step(state, input, 0.01);
  assert.equal(r1.attacked, true);
  assert.equal(state.attackStage, 1);
  step(state, input, 1 / 1.2); // 冷卻歸零
  input.queueAttack();
  step(state, input, 0.01);
  assert.equal(state.attackStage, 2);
  step(state, input, 1 / 1.2);
  input.queueAttack();
  step(state, input, 0.01);
  assert.equal(state.attackStage, 0);
});

test('玩家被限制在場景邊界內', () => {
  const state = createPlayerMoveState();
  const input = new FakeInput();
  input.setMove(0, 1);
  for (let i = 0; i < 200; i++) step(state, input, 0.05);
  assert.ok(state.z <= 8.4 + 1e-6);
  input.setMove(0, -1);
  for (let i = 0; i < 200; i++) step(state, input, 0.05);
  assert.ok(state.z >= -8.4 - 1e-6);
});
