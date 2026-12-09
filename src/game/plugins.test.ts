import test from 'node:test';
import assert from 'node:assert/strict';
import {createInitialGameState} from './simulation';
import {
  PLUGIN_POOL,
  PLUGIN_REPEAT_PENALTY_CAP,
  PLUGIN_REPEAT_REEL_COMPENSATION,
  CRIT_CHANCE_CAP,
  acquisitionHeatReward,
  applyPlugin,
  countPlugin,
  pluginDef,
  repeatPenalty,
  resolveModifiers,
  rollPluginChoices,
} from './plugins';
import type {GameState} from './types';
import type {PluginDef, Rarity} from './plugins';

/** 固定種子偽亂數（mulberry32），分布測試可重現。 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 既有 14 個插件（向後相容快照：id／名稱／稀有度不可改）。 */
const LEGACY_PLUGINS: Array<[string, string, Rarity]> = [
  ['01', '強制插幀', 'free'],
  ['02', '倒帶重擊', 'free'],
  ['07', '覆蓋寫入', 'free'],
  ['08', '反向播放', 'free'],
  ['13', '罐頭笑聲', 'free'],
  ['14', '降噪耳機', 'free'],
  ['19', '縮圖預覽', 'free'],
  ['25', '馬賽克打碼', 'free'],
  ['09', '藍幕摳像', 'pro'],
  ['10', '鬼影疊加', 'pro'],
  ['21', '4K 超清畫質', 'pro'],
  ['11', '無限套娃', 'legend'],
  ['12', '自動存檔備份', 'legend'],
  ['30', '硬核字幕機', 'legend'],
];

function freshState(): GameState {
  return createInitialGameState(1);
}

test('插件池：每個插件欄位齊全、稀有度合法、權重為正、名稱與描述非空', () => {
  const seen = new Set<string>();
  for (const p of PLUGIN_POOL) {
    assert.ok(p.id.length > 0, 'id 不可為空');
    assert.ok(!seen.has(p.id), `id 重複：${p.id}`);
    seen.add(p.id);
    assert.ok(p.name.length > 0, '名稱不可為空');
    assert.ok(p.desc.length > 0, '描述不可為空');
    assert.ok(p.weight > 0, '權重必須為正');
    assert.ok(['free', 'pro', 'legend'].includes(p.rarity), `稀有度合法：${p.rarity}`);
    assert.ok(pluginDef(p.id), 'pluginDef 可查回自身');
  }
});

test('既有 14 個插件向後相容：id／名稱／稀有度與快照一致', () => {
  for (const [id, name, rarity] of LEGACY_PLUGINS) {
    const def = pluginDef(id);
    assert.ok(def, `既有插件存在：${id}`);
    assert.equal(def!.name, name);
    assert.equal(def!.rarity, rarity);
  }
  assert.ok(PLUGIN_POOL.length >= LEGACY_PLUGINS.length);
});

test('三選一：候選不重複、皆在池內、數量為 3', () => {
  const rng = mulberry32(7);
  for (let i = 0; i < 200; i++) {
    const choices = rollPluginChoices(rng);
    assert.equal(choices.length, 3);
    assert.equal(new Set(choices).size, 3);
    for (const id of choices) assert.ok(pluginDef(id), `候選在池內：${id}`);
  }
});

test('三選一：可排除指定插件；候選仍不重複且皆在池內', () => {
  const rng = mulberry32(11);
  const exclude = new Set(['01', '10', '11']);
  for (let i = 0; i < 100; i++) {
    const choices = rollPluginChoices(rng, exclude);
    assert.equal(new Set(choices).size, choices.length);
    for (const id of choices) {
      assert.ok(pluginDef(id));
      assert.ok(!exclude.has(id));
    }
  }
});

test('resolveModifiers：攻擊加成疊加；分身傷害倍率疊加', () => {
  const state = freshState();
  state.plugins = ['01', '38']; // 攻擊 +0.10 / +0.06
  const mod = resolveModifiers(state);
  assert.ok(Math.abs(mod.attackBonus - 1.16) < 1e-9, `attackBonus=${mod.attackBonus}`);
  state.plugins = ['07', '36']; // 分身 +0.40 / +0.25，基礎 1
  const mod2 = resolveModifiers(state);
  assert.ok(Math.abs(mod2.cloneDamageScale - 1.65) < 1e-9, `cloneDamageScale=${mod2.cloneDamageScale}`);
});

test('resolveModifiers：暴擊倍率取最大值，不疊乘', () => {
  const state = freshState();
  state.plugins = ['10', '41', '02']; // 倍率 1.8 / 1.6 / 1.1
  const mod = resolveModifiers(state);
  assert.equal(mod.critMultiplier, 1.8);
});

test('resolveModifiers：減傷相乘疊加，不直接相加', () => {
  const state = freshState();
  state.plugins = ['14', '25']; // 減傷 0.15 / 0.10
  const mod = resolveModifiers(state);
  const expected = 1 - (1 - 0.15) * (1 - 0.1);
  assert.ok(Math.abs(mod.damageTaken - expected) < 1e-9, `damageTaken=${mod.damageTaken}`);
  assert.ok(mod.damageTaken < 0.25, '相乘疊加小於直接相加 0.25');
});

test('resolveModifiers：暴擊率疊加後封頂 0.6', () => {
  const state = freshState();
  // 多份高暴擊插件堆疊，超過封頂值
  state.plugins = ['10', '10', '10', '30', '01', '39', '41'];
  const mod = resolveModifiers(state);
  assert.equal(mod.critChance, CRIT_CHANCE_CAP);
  const low = freshState();
  low.plugins = ['01'];
  assert.ok(resolveModifiers(low).critChance < CRIT_CHANCE_CAP);
});

test('resolveModifiers：Reel／移速／HP／定身／球槽加成分別疊加', () => {
  const state = freshState();
  state.plugins = ['19', '33']; // reelRegen 2 / 1
  const mod = resolveModifiers(state);
  assert.equal(mod.reelRegen, 3);

  const speed = freshState();
  speed.plugins = ['31', '38']; // 移速 0.10 / 0.08
  assert.ok(Math.abs(resolveModifiers(speed).moveSpeedBonus - 0.18) < 1e-9);

  const hp = freshState();
  hp.plugins = ['32', '40']; // HP +12 / +15
  assert.equal(resolveModifiers(hp).maxHpBonus, 27);

  const freeze = freshState();
  freeze.plugins = ['13', '34']; // 定身 0.6 / 0.4
  assert.ok(Math.abs(resolveModifiers(freeze).freezeBonus - 1.0) < 1e-9);

  const orb = freshState();
  orb.plugins = ['19', '35']; // 球槽 +1 / +1
  assert.equal(resolveModifiers(orb).orbSlotBonus, 2);
});

test('repeatPenalty：首次無處罰；重複扣熱度隨次數遞增；達上限後轉 Reel 補償', () => {
  assert.deepEqual(repeatPenalty(0), {heatDelta: 0, reelComp: 0});
  const p1 = repeatPenalty(1);
  assert.equal(p1.heatDelta, -80);
  assert.equal(p1.reelComp, 0);
  const p2 = repeatPenalty(2);
  assert.equal(p2.heatDelta, -160);
  assert.equal(p2.reelComp, 0);
  // 達到懲罰上限後不再扣熱度，改補償 Reel
  const cap = repeatPenalty(PLUGIN_REPEAT_PENALTY_CAP);
  assert.equal(cap.heatDelta, 0);
  assert.equal(cap.reelComp, PLUGIN_REPEAT_REEL_COMPENSATION);
  const after = repeatPenalty(PLUGIN_REPEAT_PENALTY_CAP + 1);
  assert.equal(after.heatDelta, 0);
  assert.equal(after.reelComp, PLUGIN_REPEAT_REEL_COMPENSATION);
});

test('applyPlugin：重複取得先遞增扣熱度，上限後補 Reel 且熱度不再下降', () => {
  const state = freshState();
  state.player.heat = 500;
  state.player.reel = 100;

  assert.equal(applyPlugin(state, '32'), true); // 首次
  assert.equal(countPlugin(state, '32'), 1);
  assert.equal(state.player.heat, 515); // free 首次熱度回饋 +15
  assert.equal(state.player.reel, 100);

  applyPlugin(state, '32'); // repeat 1：-80
  assert.equal(state.player.heat, 435);
  applyPlugin(state, '32'); // repeat 2：-160
  assert.equal(state.player.heat, 275);
  applyPlugin(state, '32'); // repeat 3：達上限，補 Reel 4
  assert.equal(state.player.heat, 275);
  assert.equal(state.player.reel, 104);
  applyPlugin(state, '32'); // repeat 4：再補 4
  assert.equal(state.player.heat, 275);
  assert.equal(state.player.reel, 108);

  // 未知 id 回傳 false，不寫入清單
  const before = state.plugins.length;
  assert.equal(applyPlugin(state, 'hack'), false);
  assert.equal(state.plugins.length, before);
});

test('acquisitionHeatReward：依稀有度給首次熱度；重複取得回傳 0', () => {
  const free = pluginDef('31')!;
  const pro = pluginDef('38')!;
  const legend = pluginDef('41')!;
  assert.equal(acquisitionHeatReward(free, 0), 15);
  assert.equal(acquisitionHeatReward(pro, 0), 35);
  assert.equal(acquisitionHeatReward(legend, 0), 70);
  assert.equal(acquisitionHeatReward(free, 1), 0);
  assert.equal(acquisitionHeatReward(pro, 2), 0);
});

test('稀有度分布抽樣：free 最多、legend 最少（固定種子，不寫死絕對值）', () => {
  const rng = mulberry32(20261209);
  const counts: Record<Rarity, number> = {free: 0, pro: 0, legend: 0};
  const total = 2000;
  for (let i = 0; i < total; i++) {
    for (const id of rollPluginChoices(rng)) {
      const def = pluginDef(id)!;
      counts[def.rarity] += 1;
    }
  }
  assert.ok(counts.free > counts.pro, `free=${counts.free} pro=${counts.pro}`);
  assert.ok(counts.pro > counts.legend, `pro=${counts.pro} legend=${counts.legend}`);
  const legendShare = counts.legend / (total * 3);
  assert.ok(legendShare > 0.03 && legendShare < 0.20, `legend 占比=${legendShare}`);
});

test('新增插件覆蓋攻擊／暴擊／回復／移速／HP／減傷／分身／定身／球槽方向', () => {
  const newIds = PLUGIN_POOL.map((p) => p.id).filter((id) => !LEGACY_PLUGINS.some(([l]) => l === id));
  const defs = newIds.map((id) => pluginDef(id)!);
  const has = (pred: (d: PluginDef) => boolean) => defs.some(pred);
  assert.ok(has((d) => (d.attackBonus ?? 0) > 0), '含攻擊方向');
  assert.ok(has((d) => (d.critChance ?? 0) > 0 || (d.critMultiplier ?? 0) > 0), '含暴擊方向');
  assert.ok(has((d) => (d.reelRegen ?? 0) > 0), '含回復 Reel 方向');
  assert.ok(has((d) => (d.moveSpeedBonus ?? 0) > 0), '含移速方向');
  assert.ok(has((d) => (d.maxHpBonus ?? 0) > 0), '含上限 HP 方向');
  assert.ok(has((d) => (d.damageTaken ?? 0) > 0), '含減傷方向');
  assert.ok(has((d) => (d.cloneDamageScale ?? 0) > 0), '含分身傷害方向');
  assert.ok(has((d) => (d.cloneLifeBonus ?? 0) > 0), '含分身存活方向');
  assert.ok(has((d) => (d.freezeBonus ?? 0) > 0), '含定身方向');
  assert.ok(has((d) => (d.orbSlotBonus ?? 0) > 0), '含音效球槽方向');
});
