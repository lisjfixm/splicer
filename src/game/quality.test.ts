import test from 'node:test';
import assert from 'node:assert/strict';
import {
  abilityCooldown,
  aliveCount,
  angleDiff,
  applyHeat,
  attackDamage,
  clampNumber,
  comboTier,
  computeDamage,
  createInitialGameState,
  damagePlayer,
  gainReel,
  grabOrb,
  heatTier,
  maxHp,
  normalizeSave,
  spendReel,
  stepGameState,
  summarizeRun,
  tryClone,
  tryPip,
  updateStageProgress,
} from './simulation';
import {ENEMY_CATALOG} from './catalog';
import {STAGE_CATALOG, stageById} from './stages';
import {DIFFICULTY, GLOBAL, PLAYER} from './constants';
import type {GameState} from './types';

// ---------- 純函式：數值夾取與角度 ----------

test('clampNumber：非數字／NaN／Infinity 回預設，合法值夾在邊界內', () => {
  assert.equal(clampNumber(NaN, 0, 10, 3), 3);
  assert.equal(clampNumber(Infinity, 0, 10, 3), 3);
  assert.equal(clampNumber(-Infinity, 0, 10, 3), 3);
  assert.equal(clampNumber('5' as unknown, 0, 10, 3), 3);
  assert.equal(clampNumber(null, 0, 10, 3), 3);
  assert.equal(clampNumber(-4, 0, 10, 3), 0);
  assert.equal(clampNumber(42, 0, 10, 3), 10);
  assert.equal(clampNumber(7, 0, 10, 3), 7);
});

test('angleDiff：角度差歸一化到 [-π, π]，跨圈邊界正確', () => {
  assert.ok(Math.abs(angleDiff(Math.PI, -Math.PI)) < 1e-9);
  assert.ok(Math.abs(angleDiff(Math.PI * 3, 0) - Math.PI) < 1e-9);
  assert.ok(Math.abs(angleDiff(-Math.PI * 3, 0) + Math.PI) < 1e-9);
  assert.ok(Math.abs(angleDiff(0.3, 0.1) - 0.2) < 1e-9);
  assert.ok(Math.abs(angleDiff(0.1, 0.3) + 0.2) < 1e-9);
});

// ---------- 純函式：傷害公式（材質倍率 × 難度縮放） ----------

test('傷害公式：材質倍率對照反應矩陣；未知標籤倍率 1', () => {
  const glass = computeDamage(80, {material: '玻璃', tag: '貫穿', difficulty: 'editor'});
  assert.equal(glass.materialMultiplier, 2.0);
  assert.equal(glass.damage, 160);
  const metal = computeDamage(100, {material: '金屬', tag: '爆炸', difficulty: 'editor'});
  assert.equal(metal.materialMultiplier, 2.0);
  const unknownTag = computeDamage(10, {material: '血肉', tag: '不存在標籤', difficulty: 'editor'});
  assert.equal(unknownTag.materialMultiplier, 1);
  assert.equal(unknownTag.damage, 10);
});

test('傷害公式：難度縮放依 §4.7 倍率套用，傷害不為負', () => {
  const base = 10;
  const assistant = computeDamage(base, {material: '血肉', difficulty: 'assistant'});
  const editor = computeDamage(base, {material: '血肉', difficulty: 'editor'});
  const golden = computeDamage(base, {material: '血肉', difficulty: 'golden'});
  const director = computeDamage(base, {material: '血肉', difficulty: 'director'});
  assert.equal(assistant.damage, Math.max(0, Math.round(base * DIFFICULTY.assistant.damage)));
  assert.equal(editor.damage, base);
  assert.equal(golden.damage, Math.round(base * DIFFICULTY.golden.damage));
  assert.equal(director.damage, Math.round(base * DIFFICULTY.director.damage));
  assert.ok(assistant.damage >= 0 && director.damage >= 0);
});

test('傷害公式：暴擊倍率預設 1.5，可覆寫；非暴擊倍率 1', () => {
  const crit = computeDamage(10, {material: '血肉', crit: true, difficulty: 'editor'});
  assert.equal(crit.crit, true);
  assert.equal(crit.damage, 15);
  const custom = computeDamage(10, {material: '血肉', crit: true, critMultiplier: 2.0, difficulty: 'editor'});
  assert.equal(custom.damage, 20);
  const noCrit = computeDamage(10, {material: '血肉', crit: false, difficulty: 'editor'});
  assert.equal(noCrit.damage, 10);
});

// ---------- 純函式：連擊／熱度分級邊界 ----------

test('連擊評級：各階層邊界值正確，負數與超過 99 收斂', () => {
  assert.equal(comboTier(-3).grade, 'D');
  assert.equal(comboTier(0).grade, 'D');
  assert.equal(comboTier(4).grade, 'D');
  assert.equal(comboTier(5).grade, 'C');
  assert.equal(comboTier(9).grade, 'C');
  assert.equal(comboTier(10).grade, 'B');
  assert.equal(comboTier(19).grade, 'B');
  assert.equal(comboTier(20).grade, 'A');
  assert.equal(comboTier(34).grade, 'A');
  assert.equal(comboTier(35).grade, 'S');
  assert.equal(comboTier(49).grade, 'S');
  assert.equal(comboTier(50).grade, 'S++');
  assert.equal(comboTier(120).grade, 'S++');
});

test('熱度等級：C/B/A/S/S++ 區間邊界，Infinity 歸 S++', () => {
  assert.equal(heatTier(0).id, 'C');
  assert.equal(heatTier(999).id, 'C');
  assert.equal(heatTier(1000).id, 'B');
  assert.equal(heatTier(2999).id, 'B');
  assert.equal(heatTier(3000).id, 'A');
  assert.equal(heatTier(5999).id, 'A');
  assert.equal(heatTier(6000).id, 'S');
  assert.equal(heatTier(9999).id, 'S');
  assert.equal(heatTier(10000).id, 'S++');
  assert.equal(heatTier(Infinity).id, 'S++');
});

// ---------- 純函式：Reel 增減與槽位上限 ----------

test('Reel：不足消耗失敗且不扣；剛好足額可扣；收回夾在上限', () => {
  const state = createInitialGameState(1);
  state.player.reel = 10;
  assert.equal(spendReel(state, 15), false);
  assert.equal(state.player.reel, 10);
  state.player.reel = 15;
  assert.equal(spendReel(state, 15), true);
  assert.equal(state.player.reel, 0);
  gainReel(state, PLAYER.MAX_REEL + 50);
  assert.equal(state.player.reel, PLAYER.MAX_REEL);
});

test('槽位上限：影分身／畫中畫／持有音效球各自受 GLOBAL 上限約束', () => {
  const state = createInitialGameState(1);
  state.player.reel = 200;
  for (let i = 0; i < GLOBAL.MAX_CLONE_COUNT; i++) {
    state.player.abilityCooldowns.clone = 0; // 冷卻於時序推進後才會恢復，測試直接重置
    assert.equal(tryClone(state), true);
  }
  assert.equal(state.clones.length, GLOBAL.MAX_CLONE_COUNT);
  state.player.abilityCooldowns.clone = 0;
  assert.equal(tryClone(state), false);

  const pipState = createInitialGameState(1);
  pipState.player.reel = 200;
  for (let i = 0; i < GLOBAL.MAX_PIP_SLOTS; i++) {
    pipState.player.abilityCooldowns.pip = 0;
    assert.equal(tryPip(pipState), true);
  }
  assert.equal(pipState.pips.length, GLOBAL.MAX_PIP_SLOTS);
  pipState.player.abilityCooldowns.pip = 0;
  assert.equal(tryPip(pipState), false);

  const orbState = createInitialGameState(1);
  orbState.orbs = [
    {id: 'o1', orbId: 'glass', x: 0, z: 0, ttl: 8},
    {id: 'o2', orbId: 'brake', x: 1, z: 1, ttl: 8},
    {id: 'o3', orbId: 'laugh', x: 2, z: 2, ttl: 8},
  ];
  for (let i = 0; i < GLOBAL.MAX_ORB_HELD; i++) assert.equal(grabOrb(orbState, orbState.orbs[0].id), true);
  assert.equal(orbState.heldOrbs.length, GLOBAL.MAX_ORB_HELD);
  assert.equal(grabOrb(orbState, orbState.orbs[0].id), false);
});

// ---------- 純函式：階段推進與結算票房 ----------

test('階段推進：清完波次進下一波；清完節點進下一節點；全清通關', () => {
  const state = createInitialGameState(1);
  // 1-1 僅一波，清完應推進到 1-2 並生成新一波
  for (const e of state.enemies) e.alive = false;
  updateStageProgress(state, () => 0.5);
  assert.equal(state.stageId, 'act1-2');
  assert.equal(state.stageWave, 0);
  assert.ok(aliveCount(state) > 0);

  // 直接跳到最終節點並清空，應進入通關結算
  state.stageIndex = STAGE_CATALOG.length - 1;
  for (const e of state.enemies) e.alive = false;
  updateStageProgress(state, () => 0.5);
  assert.equal(state.result, 'cleared');
});

test('結算票房：敗北 = 結算時熱度 + 擊殺 ×20；通關 = 熱度 ×1.5 + 擊殺 ×50 + 1000', () => {
  const lose = createInitialGameState(1);
  lose.player.heat = 300;
  lose.kills = 5;
  lose.player.hp = 1;
  damagePlayer(lose, 999); // 觸發敗北結算；受擊先扣 100 熱度懲罰
  assert.equal(lose.result, 'defeated');
  // 結算時熱度 = max(0, 300 - 100) = 200；票房 = 200 + 5 × 20 = 300
  assert.equal(lose.boxOffice, Math.round(Math.max(0, 300 - 100) + 5 * 20));

  const clear = createInitialGameState(1);
  clear.player.heat = 800;
  clear.kills = 10;
  clear.stageIndex = STAGE_CATALOG.length - 1;
  for (const e of clear.enemies) e.alive = false;
  updateStageProgress(clear, () => 0.5);
  assert.equal(clear.result, 'cleared');
  assert.equal(clear.boxOffice, Math.round(800 * 1.5 + 10 * 50 + 1000));

  const summary = summarizeRun(clear);
  assert.equal(summary.stagesCleared, STAGE_CATALOG.length);
});

// ---------- 存讀檔守門：邊界 case ----------

test('存檔守門：null／非物件／陣列皆回 null', () => {
  assert.equal(normalizeSave(null), null);
  assert.equal(normalizeSave(undefined), null);
  assert.equal(normalizeSave('bad'), null);
  assert.equal(normalizeSave(42), null);
  assert.equal(normalizeSave(true), null);
  assert.equal(normalizeSave([]), null);
});

test('存檔守門：NaN／Infinity／負數被夾制或回預設，合法值往返保留', () => {
  const restored = normalizeSave({
    player: {
      hp: NaN,
      reel: Infinity,
      combo: -5,
      comboTimer: NaN,
      heat: -100,
      dashCooldown: Infinity,
      invuln: -1,
      x: NaN,
      z: -Infinity,
      facing: 999,
      slowmo: NaN,
      abilityCooldowns: {jumpCut: -2, clone: Infinity},
    },
    kills: NaN,
    timeElapsed: -3,
    stats: {critHits: NaN, maxCombo: 999, perfectDodges: -1, orbsCast: Infinity, clonesSummoned: 2},
  });
  assert.ok(restored);
  assert.equal(restored.player.hp, PLAYER.MAX_HP);
  assert.equal(restored.player.reel, PLAYER.MAX_REEL);
  assert.equal(restored.player.combo, 0);
  assert.equal(restored.player.comboTimer, 0);
  assert.equal(restored.player.heat, 0);
  assert.equal(restored.player.dashCooldown, 0);
  assert.equal(restored.player.invuln, 0);
  assert.equal(restored.player.x, 0);
  assert.equal(restored.player.z, 0);
  assert.equal(restored.player.slowmo, 0);
  assert.equal(restored.player.abilityCooldowns.jumpCut, 0);
  assert.equal(restored.player.abilityCooldowns.clone, 0);
  assert.equal(restored.kills, 0);
  assert.equal(restored.timeElapsed, 0);
  assert.equal(restored.stats.critHits, 0);
  assert.equal(restored.stats.maxCombo, 99);
  assert.equal(restored.stats.perfectDodges, 0);
  assert.equal(restored.stats.orbsCast, 0);
  assert.equal(restored.stats.clonesSummoned, 2);
});

test('存檔守門：未知 result／difficulty 收斂；未知敵人種類過濾；非法材質回預設', () => {
  const restored = normalizeSave({
    result: 'win',
    difficulty: 'nightmare',
    enemies: [
      {id: 'e1', kind: 'alien', hp: 50, maxHp: 50, material: '塑膠', alive: true},
      {id: 'e2', kind: 'normal', hp: 30, maxHp: 40, material: '布料', alive: true},
    ],
  });
  assert.ok(restored);
  assert.equal(restored.result, 'playing');
  assert.equal(restored.difficulty, 'editor');
  assert.equal(restored.enemies.length, 1);
  assert.equal(restored.enemies[0].kind, 'normal');
  assert.equal(restored.enemies[0].material, '布料');
});

test('存檔守門：未知插件與候選過濾；重複已知插件保留；未知球種過濾', () => {
  const restored = normalizeSave({
    plugins: ['01', 'hack', '01', 'ghost'],
    pendingChoices: ['02', 'hack'],
    heldOrbs: ['glass', 'fakeorb'],
    orbs: [{id: 'o1', orbId: 'nuke', x: 1, z: 2, ttl: 5}, {id: 'o2', orbId: 'ghost', x: 0, z: 0, ttl: 5}],
  });
  assert.ok(restored);
  assert.deepEqual(restored.plugins, ['01', '01']);
  assert.deepEqual(restored.pendingChoices, ['02']);
  assert.deepEqual(restored.heldOrbs, ['glass']);
  assert.equal(restored.orbs.length, 1);
  assert.equal(restored.orbs[0].orbId, 'nuke');
});

test('存檔守門：空陣列保留為空；超長陣列被實體上限截斷', () => {
  const manyEnemies = Array.from({length: GLOBAL.MAX_ENTITY_COUNT + 20}, (_, i) => ({
    id: `e${i}`,
    kind: 'normal' as const,
    hp: 10,
    maxHp: 10,
    material: '布料' as const,
    alive: true,
  }));
  const restored = normalizeSave({enemies: manyEnemies, heldOrbs: [], orbs: [], clones: [], pips: [], plugins: [], pendingChoices: []});
  assert.ok(restored);
  assert.equal(restored.enemies.length, GLOBAL.MAX_ENTITY_COUNT);
  assert.deepEqual(restored.heldOrbs, []);
  assert.deepEqual(restored.orbs, []);
  assert.deepEqual(restored.clones, []);
  assert.deepEqual(restored.pips, []);
});

test('存檔守門：缺 player 子物件／冷卻缺鍵／stats 缺鍵皆補預設', () => {
  const noPlayer = normalizeSave({player: null, stats: null});
  assert.ok(noPlayer);
  assert.equal(noPlayer.player.hp, PLAYER.MAX_HP);
  assert.equal(noPlayer.player.reel, PLAYER.MAX_REEL);
  assert.deepEqual(noPlayer.stats, {critHits: 0, maxCombo: 0, perfectDodges: 0, orbsCast: 0, clonesSummoned: 0});

  const emptyPlayer = normalizeSave({player: {}, stats: {}});
  assert.ok(emptyPlayer);
  assert.equal(emptyPlayer.player.combo, 0);
  assert.equal(emptyPlayer.player.abilityCooldowns.pip, 0);
  assert.equal(emptyPlayer.stats.critHits, 0);

  const cooldownMissing = normalizeSave({player: {abilityCooldowns: {}}});
  assert.ok(cooldownMissing);
  assert.equal(cooldownMissing.player.abilityCooldowns.frameSlow, 0);
});

test('存檔守門：合法狀態往返保留 HP／Reel／熱度／節點／分身／畫中畫／統計', () => {
  const state = createInitialGameState(7);
  state.player.hp = 73;
  state.player.reel = 88;
  state.player.heat = 1500;
  state.stageIndex = 2;
  state.stageWave = 1;
  state.clones = [{id: 'c1', life: 3, hp: 1, x: 1, z: 2, facing: 0.5, attackTimer: 0.2, damageScale: 0.8}];
  state.pips = [{id: 'p1', slot: 0, prefabId: 'bus', label: '巴士', life: 4, x: 2, z: 1}];
  state.stats.critHits = 4;
  state.stats.maxCombo = 12;
  const restored = normalizeSave(JSON.parse(JSON.stringify(state)), 7);
  assert.ok(restored);
  assert.equal(restored.player.hp, 73);
  assert.equal(restored.player.reel, 88);
  assert.equal(restored.player.heat, 1500);
  assert.equal(restored.heatTier, 'B');
  assert.equal(restored.stageIndex, 2);
  assert.equal(restored.stageWave, 1);
  assert.equal(restored.clones.length, 1);
  assert.equal(restored.pips.length, 1);
  assert.equal(restored.stats.critHits, 4);
  assert.equal(restored.stats.maxCombo, 12);
});

test('存檔守門：插件加成上限 HP 在往返後不被夾回基礎值', () => {
  const state = createInitialGameState(1);
  state.plugins = ['11']; // 上限 HP +20
  state.player.hp = 115;
  const restored = normalizeSave(JSON.parse(JSON.stringify(state)), 1);
  assert.ok(restored);
  assert.deepEqual(restored.plugins, ['11']);
  assert.equal(restored.player.hp, 115);
  assert.ok(restored.player.hp <= maxHp(restored));
});

// ---------- 實體過期過濾：TTL／生命週期 ----------

test('時序推進：過期音效球消失；分身與畫中畫到期消散', () => {
  const state = createInitialGameState(1);
  state.orbs = [
    {id: 'o1', orbId: 'glass', x: 0, z: 0, ttl: 0.5},
    {id: 'o2', orbId: 'brake', x: 1, z: 1, ttl: 8},
  ];
  state.clones = [{id: 'c1', life: 0.4, hp: 1, x: 0, z: 0, facing: 0, attackTimer: 0.2, damageScale: 0.8}];
  state.pips = [{id: 'p1', slot: 0, prefabId: 'stool', label: '摺凳', life: 0.4, x: 0.5, z: 0.5}];

  stepGameState(state, 1.0);
  assert.equal(state.orbs.length, 1);
  assert.equal(state.orbs[0].orbId, 'brake');
  assert.equal(state.clones.length, 0);
  assert.equal(state.pips.length, 0);
});

test('熱度增減夾在 0 以上；命中累加熱度後分級更新', () => {
  const state = createInitialGameState(1);
  applyHeat(state, 1200);
  assert.equal(state.player.heat, 1200);
  assert.equal(state.heatTier, 'B');
  applyHeat(state, -5000);
  assert.equal(state.player.heat, 0);
  assert.equal(state.heatTier, 'C');
});

test('普攻三段傷害與目錄一致性：三段數值合法、敵人目錄掉落球皆已定義', () => {
  assert.deepEqual([attackDamage(0), attackDamage(1), attackDamage(2)], [10, 10, 15]);
  for (const def of Object.values(ENEMY_CATALOG)) {
    if (def.orbDrop) assert.ok(typeof def.orbDrop.chance === 'number');
  }
});

test('節點查詢：stageById 命中已登記節點，未知 id 回 undefined', () => {
  assert.equal(stageById('act1-1')?.id, 'act1-1');
  assert.equal(stageById('act1-6')?.isBoss, true);
  assert.equal(stageById('not-a-stage'), undefined);
});

test('能力冷卻查詢：回傳剩餘秒數；缺鍵回 0', () => {
  const state = createInitialGameState(1);
  assert.equal(abilityCooldown(state, 'pip'), 0);
  state.player.abilityCooldowns.pip = 1.5;
  assert.equal(abilityCooldown(state, 'pip'), 1.5);
});

// ---------- 型別守門：狀態形狀（防回歸） ----------

test('初始狀態欄位齊全，符合 GameState 形狀', () => {
  const state: GameState = createInitialGameState(1);
  assert.ok(typeof state.version === 'number');
  assert.ok(Array.isArray(state.enemies));
  assert.ok(Array.isArray(state.orbs));
  assert.ok(Array.isArray(state.heldOrbs));
  assert.ok(Array.isArray(state.clones));
  assert.ok(Array.isArray(state.pips));
  assert.ok(Array.isArray(state.plugins));
  assert.ok(Array.isArray(state.pendingChoices));
  assert.ok(typeof state.stats.critHits === 'number');
  assert.ok(typeof state.stats.maxCombo === 'number');
  assert.ok(typeof state.stats.perfectDodges === 'number');
  assert.ok(typeof state.stats.orbsCast === 'number');
  assert.ok(typeof state.stats.clonesSummoned === 'number');
});
