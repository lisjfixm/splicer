import test from 'node:test';
import assert from 'node:assert/strict';
import {clampDistance, clampPolar, createPlayerMoveState, InputController, stepPlayerMove, type PlayerMoveState} from './input';

/** 不依賴 DOM 的輸入替身：暴露與 InputController 相同的消費方法。 */
class FakeInput {
  private vec = {x: 0, z: 0};
  private dash = false;
  private attack = false;
  camera = {azimuth: 0, polar: Math.PI / 3.2, distance: 8.5};

  rotateCamera(_dAzimuth: number, _dPolar: number): void {}
  zoomCamera(_distance: number): void {}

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
  return stepPlayerMove(state, input as unknown as InputController, delta);
}

test('斜向輸入歸一化，不會比直行更快', () => {
  const state = createPlayerMoveState();
  const input = new FakeInput();
  const start = {x: state.x, z: state.z};
  input.setMove(1, 1);
  step(state, input, 1 / 60);
  const dist = Math.hypot(state.x - start.x, state.z - start.z);
  assert.ok(Math.abs(dist - 6.0 * (1 / 60)) < 1e-6);
});

test('衝刺只在冷卻結束後可再次觸發', () => {
  const state = createPlayerMoveState();
  const input = new FakeInput();
  input.setMove(1, 0);
  input.queueDash();
  step(state, input, 0.01);
  assert.ok(state.dashTimer > 0);
  input.queueDash();
  step(state, input, 0.01);
  assert.ok(state.dashCooldown > 0);
});

test('普攻連段循環 0→1→2→0', () => {
  const state = createPlayerMoveState();
  const input = new FakeInput();
  input.queueAttack();
  step(state, input, 0.01);
  assert.equal(state.attackStage, 1);
  step(state, input, 1 / 1.2);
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

test('鏡頭方位旋轉會把移動向量對應到正確世界方向', () => {
  const state = createPlayerMoveState();
  const input = new FakeInput();
  // 鏡頭轉 90°（azimuth=π/2）：輸入向前(0,-1) 應對到世界 +X
  input.camera.azimuth = Math.PI / 2;
  input.setMove(0, -1);
  step(state, input, 0.1);
  assert.ok(state.x > 0.5);
  assert.ok(Math.abs(state.z - 4) < 1e-6);
});

test('鏡頭俯角與視距被限制在合法區間', () => {
  assert.ok(clampPolar(10) <= Math.PI / 2.05 + 1e-6);
  assert.equal(clampDistance(999), 13);
  assert.equal(clampDistance(-999), 3.5);
});
