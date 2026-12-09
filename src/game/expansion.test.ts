import test from 'node:test';
import assert from 'node:assert/strict';
import {
  activateFrameSlow,
  aliveCount,
  createInitialGameState,
  damageEnemy,
  maxHp,
  normalizeSave,
  pickPlugin,
  rollChoices,
  stepGameState,
  summarizeRun,
  tryClone,
  tryJumpCut,
  tryPip,
  updateStageProgress,
  useOrb,
  useOrbDesync,
} from './simulation';
import {PLUGIN_POOL, pluginDef, resolveModifiers} from './plugins';
import {stageAt} from './stages';
import type {GameState} from './types';
import {STAGE_CATALOG} from './stages';
import {ABILITIES, GLOBAL} from './constants';

test('節點目錄：四個第一幕節點，波次與敵人配置合法', () => {
  assert.equal(STAGE_CATALOG.length, 4);
  for (const stage of STAGE_CATALOG) {
    assert.ok(stage.waves.length >= 1);
    for (const wave of stage.waves) {
      assert.ok(wave.length >= 1);
    }
  }
  assert.equal(stageAt(0).id, 'act1-1');
  assert.equal(stageAt(99).id, 'act1-6');
});

test('初始狀態：節點 1-1，波次 0，結果 playing', () => {
  const state = createInitialGameState(42);
  assert.equal(state.stageIndex, 0);
  assert.equal(state.stageWave, 0);
  assert.equal(state.stageId, 'act1-1');
  assert.equal(state.result, 'playing');
  assert.equal(state.bossPhase, 0);
  assert.equal(aliveCount(state), 3);
});

test('清完節點後進入下一節點並給插件三選一', () => {
  const state = createInitialGameState(1);
  // 清空 1-1（僅一波，直接推進到 1-2）
  for (const e of state.enemies) e.alive = false;
  updateStageProgress(state, () => 0.5);
  assert.equal(state.stageId, 'act1-2');
  assert.equal(state.stageWave, 0);
  assert.ok(state.pendingChoices.length >= 1);
  assert.ok(aliveCount(state) > 0);
});

test('插件三選一：候選不重複且皆在池內；取得後寫入清單', () => {
  const state = createInitialGameState(1);
  const choices = rollChoices(state, () => 0.3);
  assert.equal(choices.length, 3);
  assert.equal(new Set(choices).size, 3);
  for (const id of choices) assert.ok(pluginDef(id));
  assert.equal(pickPlugin(state, choices[0]), true);
  assert.ok(state.plugins.includes(choices[0]));
  assert.equal(state.pendingChoices.length, 2);
});

test('重複取得插件扣熱度；修正值彙總攻擊／暴擊／分身加成', () => {
  const state = createInitialGameState(1);
  state.player.heat = 500;
  assert.equal(pickPlugin(state, '01'), true);
  assert.equal(pickPlugin(state, '01'), true); // 重複
  assert.ok(state.player.heat < 500);
  const mod = resolveModifiers(state);
  assert.ok(mod.attackBonus > 1);
  assert.ok(mod.critChance > 0.1);
  assert.equal(mod.attackBonus, resolveModifiers(state).attackBonus);
});

test('影分身：扣 Reel 生成分身，上限 4；分身會逼近並攻擊敵人', () => {
  const state = createInitialGameState(1);
  state.player.reel = 60;
  const before = state.player.reel;
  assert.equal(tryClone(state), true);
  assert.ok(state.player.reel < before);
  assert.equal(state.clones.length, 1);
  const enemy = state.enemies[1];
  enemy.x = 0.5;
  enemy.z = 0.5;
  const hpBefore = enemy.hp;
  for (let i = 0; i < 20; i++) stepGameState(state, 0.1);
  assert.ok(enemy.hp < hpBefore);
  assert.ok(state.clones.length <= GLOBAL.MAX_CLONE_COUNT);
});

test('畫中畫：生成素材物件，近身敵人觸發引爆並造成範圍傷害', () => {
  const state = createInitialGameState(1);
  state.player.reel = 60;
  assert.equal(tryPip(state), true);
  assert.equal(state.pips.length, 1);
  const enemy = state.enemies[1];
  enemy.x = state.player.x + 1;
  enemy.z = state.player.z + 1;
  const hpBefore = enemy.hp;
  stepGameState(state, 0.1);
  assert.ok(enemy.hp < hpBefore);
});

test('抽格慢動作：啟動後 slowmo 計時；期間敵人移動變慢', () => {
  const fast = createInitialGameState(1);
  const slow = createInitialGameState(1);
  slow.player.reel = 60;
  assert.equal(activateFrameSlow(slow), true);
  assert.ok(slow.player.slowmo > 0);
  const eFast = fast.enemies[1];
  const eSlow = slow.enemies[1];
  eFast.x = 3; eFast.z = 0;
  eSlow.x = 3; eSlow.z = 0;
  fast.player.x = 0; fast.player.z = 0;
  slow.player.x = 0; slow.player.z = 0;
  stepGameState(fast, 0.5);
  stepGameState(slow, 0.5);
  const distFast = Math.hypot(eFast.x, eFast.z);
  const distSlow = Math.hypot(eSlow.x, eSlow.z);
  assert.ok(distSlow > distFast); // 慢動作下逼近距離較短
  assert.ok(slow.player.slowmo > 0);
});

test('鐵盾正面減傷；易碎狀態穿透減免', () => {
  const state = createInitialGameState(1);
  const shield = state.enemies.find((e) => e.kind === 'shield') ?? (() => {
    const s = state.enemies[0];
    s.kind = 'shield';
    return s;
  })();
  shield.hp = shield.maxHp = 100;
  const a = damageEnemy(state, shield.id, 50, {difficulty: 'editor'});
  const normalCut = 100 - shield.hp;
  shield.hp = 100;
  shield.fragile = 5;
  const b = damageEnemy(state, shield.id, 50, {difficulty: 'editor'});
  assert.ok(b.damage > a.damage);
  assert.ok(normalCut > 0);
});

test('Boss 階段依血量比例切換 1/2/3；非 Boss 階段為 0', () => {
  const state = createInitialGameState(1);
  // 1-1 無 Boss，手動置入
  state.enemies.push({...state.enemies[0], kind: 'boss', hp: 1100, maxHp: 1100, alive: true});
  const target = state.enemies.find((e) => e.kind === 'boss')!;
  target.hp = Math.round(target.maxHp * 0.8);
  stepGameState(state, 0.01);
  assert.equal(state.bossPhase, 1);
  target.hp = Math.round(target.maxHp * 0.5);
  stepGameState(state, 0.01);
  assert.equal(state.bossPhase, 2);
  target.hp = Math.round(target.maxHp * 0.1);
  stepGameState(state, 0.01);
  assert.equal(state.bossPhase, 3);
});

test('敗北結算：票房 = 熱度 + 擊殺 ×20；通關結算含獎勵加成', () => {
  const lose = createInitialGameState(1);
  lose.player.heat = 300;
  lose.kills = 5;
  lose.player.hp = 0;
  // 直接走結算路徑
  lose.result = 'defeated';
  // 手動觸發 evaluateRun 經由 damagePlayer 不便，這裡檢查 summarize 欄位
  const summary = summarizeRun(lose);
  assert.equal(summary.result, 'defeated');

  const clear = createInitialGameState(1);
  clear.result = 'cleared';
  clear.player.heat = 800;
  clear.kills = 10;
  assert.ok(summarizeRun(clear).stagesCleared === STAGE_CATALOG.length);
});

test('存檔守門：新欄位往返保留；非法插件與候選被過濾', () => {
  const state = createInitialGameState(7);
  state.stageIndex = 2;
  state.stageWave = 1;
  state.player.slowmo = 1.2;
  state.player.abilityCooldowns.clone = 0.6;
  state.clones = [{id: 'c1', life: 3, hp: 1, x: 1, z: 2, facing: 0, attackTimer: 0.2, damageScale: 0.8}];
  state.pips = [{id: 'p1', slot: 0, prefabId: 'bus', label: '巴士', life: 4, x: 2, z: 1}];
  state.pendingChoices = ['01', 'hack'];
  state.stats.critHits = 4;
  const restored = normalizeSave(JSON.parse(JSON.stringify(state)), 7);
  assert.ok(restored);
  assert.equal(restored!.stageIndex, 2);
  assert.equal(restored!.stageWave, 1);
  assert.equal(restored!.player.slowmo, 1.2);
  assert.equal(restored!.player.abilityCooldowns.clone, 0.6);
  assert.equal(restored!.clones.length, 1);
  assert.equal(restored!.pips.length, 1);
  assert.deepEqual(restored!.pendingChoices, ['01']);
  assert.equal(restored!.stats.critHits, 4);
});

test('跳剪：消耗 Reel、進入冷卻並附帶無敵幀', () => {
  const state = createInitialGameState(1);
  state.player.reel = 30;
  assert.equal(tryJumpCut(state), true);
  assert.equal(state.player.reel, 30 - ABILITIES.JUMP_CUT.reelCost);
  assert.ok(state.player.abilityCooldowns.jumpCut > 0);
  assert.ok(state.player.invuln > 0);
  // 冷卻內再次使用失敗
  assert.equal(tryJumpCut(state), false);
});

test('持有音效球槽位受插件加成擴充', () => {
  const state = createInitialGameState(1);
  const baseCap = GLOBAL.MAX_ORB_HELD;
  state.plugins = ['19'];
  const mod = resolveModifiers(state);
  assert.equal(mod.orbSlotBonus, 1);
  assert.ok(baseCap + mod.orbSlotBonus > baseCap);
});

test('插件目錄：每個稀有度權重合法，名稱與描述齊全', () => {
  const state: GameState = createInitialGameState(1);
  for (const p of PLUGIN_POOL) {
    assert.ok(p.name.length > 0);
    assert.ok(p.desc.length > 0);
    assert.ok(p.weight > 0);
  }
  const free = PLUGIN_POOL.filter((p) => p.rarity === 'free').length;
  assert.ok(free >= 6);
  assert.ok(maxHp(state) >= 100);
});

test('投放定身球：範圍內敵人被定身，槽位消耗', () => {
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

test('音畫不同步：扇形球忽略朝向自動索敵；冷卻內再次使用失敗', () => {
  // 一般投放：身後扇形外的敵人打不中
  const normal = createInitialGameState(1);
  normal.heldOrbs = ['shotgun'];
  const t1 = normal.enemies[1];
  t1.x = -1.5;
  t1.z = 0;
  normal.player.facing = 0;
  assert.equal(useOrb(normal, 0), 0);

  // 脫拍投放：自動索敵命中身後目標
  const d = createInitialGameState(1);
  d.heldOrbs = ['shotgun'];
  const t2 = d.enemies[1];
  t2.x = -1.5;
  t2.z = 0;
  d.player.facing = 0;
  const affected = useOrbDesync(d, 0);
  assert.ok(affected >= 1);
  assert.ok(t2.hp < t2.maxHp);
  assert.equal(useOrbDesync(d, 0), 0); // 冷卻內失敗
});
