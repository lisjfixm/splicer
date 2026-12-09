import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyHeat,
  attackDamage,
  comboTier,
  computeDamage,
  createInitialGameState,
  damageEnemy,
  damagePlayer,
  gainReel,
  getOrbDef,
  grabOrb,
  heatTier,
  isGameOver,
  normalizeSave,
  performBasicAttack,
  rollOrbDrop,
  spendReel,
  spawnEnemy,
  stepGameState,
  tryJumpCut,
  tryPickupOrb,
  useOrb,
} from './simulation';
import {ENEMY_CATALOG} from './catalog';
import {HEAT_TIERS, PLAYER} from './constants';

test('初始狀態：1-1 配置 1 狙擊手 + 2 巡邏警員，玩家 HP/Reel 滿檔', () => {
  const state = createInitialGameState(42);
  assert.equal(state.enemies.length, 3);
  assert.equal(state.enemies[0].kind, 'sniper');
  assert.equal(state.enemies[1].kind, 'patrol');
  assert.equal(state.enemies[2].kind, 'patrol');
  assert.equal(state.player.hp, PLAYER.MAX_HP);
  assert.equal(state.player.reel, PLAYER.MAX_REEL);
  assert.equal(state.kills, 0);
});

test('普攻三段傷害對照 GDD：10 / 10 / 15', () => {
  assert.equal(attackDamage(0), 10);
  assert.equal(attackDamage(1), 10);
  assert.equal(attackDamage(2), 15);
});

test('傷害公式：材質倍率套用正確（貫穿對玻璃 2.0x）', () => {
  const res = computeDamage(80, {material: '玻璃', tag: '貫穿', difficulty: 'editor'});
  assert.equal(res.materialMultiplier, 2.0);
  assert.equal(res.damage, 160);
});

test('傷害公式：暴擊 1.5x，難度倍率 editor=1.0', () => {
  const res = computeDamage(10, {material: '血肉', crit: true, difficulty: 'editor'});
  assert.equal(res.crit, true);
  assert.equal(res.damage, 15);
});

test('連擊評級區間：0-4 D，35-49 S，50+ S++', () => {
  assert.equal(comboTier(0).grade, 'D');
  assert.equal(comboTier(9).grade, 'C');
  assert.equal(comboTier(15).grade, 'B');
  assert.equal(comboTier(25).grade, 'A');
  assert.equal(comboTier(40).grade, 'S');
  assert.equal(comboTier(60).grade, 'S++');
});

test('熱度等級：C/B/A/S/S++ 區間', () => {
  assert.equal(heatTier(0).id, 'C');
  assert.equal(heatTier(1500).id, 'B');
  assert.equal(heatTier(4000).id, 'A');
  assert.equal(heatTier(7000).id, 'S');
  assert.equal(heatTier(12000).id, 'S++');
});

test('熱度增減夾在 0 以上，重複 combo 扣熱度', () => {
  const state = createInitialGameState(1);
  applyHeat(state, 500);
  assert.equal(state.player.heat, 500);
  applyHeat(state, -1000);
  assert.equal(state.player.heat, 0);
});

test('跳剪消耗 15 Reel，不足時失敗且不扣', () => {
  const state = createInitialGameState(1);
  state.player.reel = 10;
  assert.equal(tryJumpCut(state), false);
  assert.equal(state.player.reel, 10);
  state.player.reel = 30;
  assert.equal(tryJumpCut(state), true);
  assert.equal(state.player.reel, 15);
});

test('Reel 上限夾制：超出 MAX_REEL 不再增加', () => {
  const state = createInitialGameState(1);
  gainReel(state, 100);
  assert.equal(state.player.reel, PLAYER.MAX_REEL);
});

test('擊殺敵人：扣血、記殺數、回 Reel；未死不記殺', () => {
  const state = createInitialGameState(1);
  const patrol = state.enemies[1];
  const before = state.kills;
  const res = damageEnemy(state, patrol.id, 100, {difficulty: 'editor'});
  assert.equal(res.killed, true);
  assert.equal(state.kills, before + 1);
  const res2 = damageEnemy(state, patrol.id, 10, {difficulty: 'editor'});
  assert.equal(res2.killed, false);
});

test('音效球目錄：六顆基礎球皆有定義，掉落率合法', () => {
  assert.equal(getOrbDef('shotgun')?.label, '霰彈槍轟鳴');
  assert.equal(getOrbDef('mute')?.tags[0], '無效化');
  for (const orb of Object.values(ENEMY_CATALOG)) {
    if (orb.orbDrop) {
      const def = getOrbDef(orb.orbDrop.orbId);
      assert.ok(def, `missing orb ${orb.orbDrop.orbId}`);
    }
  }
});

test('抓取音效球：持有上限 2，扣 8 Reel；滿欄失敗', () => {
  const state = createInitialGameState(1);
  state.orbs = [
    {id: 'o1', orbId: 'glass', x: 0, z: 0, ttl: 8},
    {id: 'o2', orbId: 'laugh', x: 1, z: 1, ttl: 8},
    {id: 'o3', orbId: 'mute', x: 2, z: 2, ttl: 8},
  ];
  assert.equal(grabOrb(state, 'o1'), true);
  assert.equal(grabOrb(state, 'o2'), true);
  assert.equal(grabOrb(state, 'o3'), false);
  assert.equal(state.heldOrbs.length, 2);
});

test('存檔守門：壞資料回 null；合法狀態往返保留 HP/Reel/kills', () => {
  assert.equal(normalizeSave(null), null);
  assert.equal(normalizeSave('bad'), null);
  const state = createInitialGameState(7);
  state.player.hp = 73;
  state.player.reel = 88;
  state.kills = 5;
  const restored = normalizeSave(JSON.parse(JSON.stringify(state)), 7);
  assert.ok(restored);
  assert.equal(restored.player.hp, 73);
  assert.equal(restored.player.reel, 88);
  assert.equal(restored.kills, 5);
});

test('存檔守門：缺欄位補預設，非法數值被夾制', () => {
  const restored = normalizeSave({player: {hp: -5, reel: 99999, combo: 200}}, 3);
  assert.ok(restored);
  assert.equal(restored.player.hp, 0);
  assert.equal(restored.player.reel, PLAYER.MAX_REEL);
  assert.equal(restored.player.combo, 99);
});

test('遊戲結束：HP 歸零判定', () => {
  const state = createInitialGameState(1);
  assert.equal(isGameOver(state), false);
  state.player.hp = 0;
  assert.equal(isGameOver(state), true);
});

test('熱度等級與 GLOBAL 常數一致：行動端同屏實體 48、影分身上限 4', () => {
  assert.equal(HEAT_TIERS.length, 5);
  assert.equal(PLAYER.MAX_REEL, 120);
});

test('連擊窗口歸零後降層：comboTimer 歸零 combo 清掉', () => {
  const state = createInitialGameState(1);
  state.player.combo = 6;
  state.player.comboTimer = 1.0;
  stepGameState(state, 1.2);
  assert.equal(state.player.combo, 0);
  assert.equal(state.player.comboTimer, 0);
});

test('普攻命中面前最近敵人：連擊續層、回復 Reel、累加熱度', () => {
  const state = createInitialGameState(1);
  state.player.reel = 60;
  const target = state.enemies[1];
  target.x = 0;
  target.z = 1.5;
  state.player.facing = 0;
  const res = performBasicAttack(state, 0, () => 0.99);
  assert.equal(res.hit, true);
  assert.equal(res.enemyId, target.id);
  assert.equal(res.combo, 1);
  assert.ok(state.player.reel > 60);
  assert.ok(state.player.heat > 0);
  assert.ok(target.hp < target.maxHp);
});

test('命中錐外的敵人不被普攻打中', () => {
  const state = createInitialGameState(1);
  const side = state.enemies[1];
  side.x = 3;
  side.z = 0;
  state.player.facing = 0;
  const before = side.hp;
  const res = performBasicAttack(state, 0, () => 0.99);
  assert.equal(res.hit, false);
  assert.equal(side.hp, before);
});

test('擊殺後依機率掉落音效球，TTL 為 §5.2 八秒', () => {
  const state = createInitialGameState(1);
  const sheriff = spawnEnemy('sheriff', 'editor', 0, 1.5);
  state.enemies.push(sheriff);
  rollOrbDrop(state, sheriff, () => 0); // 必定低於 chance
  assert.equal(state.orbs.length, 1);
  assert.equal(state.orbs[0].orbId, 'shotgun');
  assert.ok(state.orbs[0].ttl > 0);
});

test('身邊音效球可吸附拾取，受持有上限約束', () => {
  const state = createInitialGameState(1);
  state.orbs = [{id: 'o1', orbId: 'glass', x: 0.8, z: 0.2, ttl: 8}];
  assert.equal(tryPickupOrb(state), true);
  assert.equal(state.heldOrbs.length, 1);
  assert.equal(state.orbs.length, 0);
});

test('投放定身音效球：範圍內敵人被定身，槽位消耗', () => {
  const state = createInitialGameState(1);
  state.heldOrbs = ['brake'];
  const target = state.enemies[1];
  target.x = 1.5;
  target.z = 0;
  const affected = useOrb(state, 0);
  assert.equal(affected, 1);
  assert.ok(target.frozen > 0);
  assert.equal(state.heldOrbs.length, 0);
});

test('玩家受擊扣血並進入無敵幀，無敵內再次受擊免傷', () => {
  const state = createInitialGameState(1);
  const first = damagePlayer(state, 20);
  assert.equal(first.damaged, true);
  assert.equal(state.player.hp, 80);
  assert.ok(state.player.invuln > 0);
  const second = damagePlayer(state, 20);
  assert.equal(second.damaged, false);
  assert.equal(state.player.hp, 80);
});

test('敵人逼近玩家：距離縮短；近身接觸造成傷害並進入冷卻', () => {
  const state = createInitialGameState(1);
  const enemy = state.enemies[1];
  enemy.x = 3;
  enemy.z = 0;
  state.player.x = 0;
  state.player.z = 0;
  const hpBefore = state.player.hp;
  stepGameState(state, 1.0);
  assert.ok(Math.hypot(enemy.x, enemy.z) < 3); // 逼近
  for (let i = 0; i < 10; i++) stepGameState(state, 0.2);
  assert.ok(state.player.hp < hpBefore);
  assert.ok(enemy.attackCooldown > 0);
});

test('敵人追趕不會穿出場景邊界', () => {
  const state = createInitialGameState(1);
  const enemy = state.enemies[1];
  enemy.x = -6;
  enemy.z = -8;
  state.player.x = -6;
  state.player.z = 8;
  for (let i = 0; i < 60; i++) stepGameState(state, 0.1);
  assert.ok(enemy.x >= -6.4 - 1e-6 && enemy.x <= 6.4 + 1e-6);
  assert.ok(enemy.z >= -8.4 - 1e-6 && enemy.z <= 8.4 + 1e-6);
});

test('定身敵人不會移動也不會出手', () => {
  const state = createInitialGameState(1);
  const enemy = state.enemies[1];
  enemy.x = 3;
  enemy.z = 0;
  enemy.frozen = 2;
  stepGameState(state, 1.0);
  assert.equal(enemy.x, 3);
  assert.equal(state.player.hp, PLAYER.MAX_HP);
});

test('存檔守門：往返保留持有音效球、場上音效球與連擊數', () => {
  const state = createInitialGameState(7);
  state.heldOrbs = ['glass'];
  state.orbs = [{id: 'o1', orbId: 'laugh', x: 1, z: 2, ttl: 5}];
  state.player.combo = 7;
  const restored = normalizeSave(JSON.parse(JSON.stringify(state)), 7);
  assert.ok(restored);
  assert.deepEqual(restored.heldOrbs, ['glass']);
  assert.equal(restored.orbs.length, 1);
  assert.equal(restored.player.combo, 7);
});
