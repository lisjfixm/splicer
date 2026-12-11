import {describe, it} from 'node:test';
import assert from 'node:assert/strict';
import {
  chooseOnePlugin,
  continueEndlessMode,
  createInitialGameState,
  damageEnemy,
  findNearestProp,
  interactNearestProp,
  maxHp,
  normalizeSave,
  performBasicAttack,
  rerollChoices,
  rollChoices,
  stepGameState,
  triggerDash,
  tryJumpCutDetailed,
  tryPip,
  useOrb,
} from './simulation';
import {
  applyPlugin,
  PLUGIN_POOL,
  resolveCombatModifiers,
  resolveModifiers,
  resolveSynergies,
} from './plugins';
import {ACHIEVEMENTS, evaluateNewAchievements} from './achievements';
import {ENEMY_CATALOG, STAGE_PROPS_BY_STAGE} from './catalog';
import {ABILITIES, APP_VERSION, BOSS_COMBAT, DIFFICULTY_META, SYNERGY_DEFS} from './constants';

describe('SPLICER v0.2.0 升級核心回歸與新功能測試', () => {
  it('版本號與難度定義完整', () => {
    assert.ok(/^0\.[2-9]\.\d+$/.test(APP_VERSION));
    assert.equal(Object.keys(DIFFICULTY_META).length, 4);
    assert.ok(Object.keys(SYNERGY_DEFS).length >= 6);
  });

  it('Boss 龍哥資料修復：具備真實傷害、前搖與核爆球掉落', () => {
    const bossDef = ENEMY_CATALOG.boss;
    assert.ok(bossDef.damage >= 20);
    assert.ok(bossDef.attackInterval > 0);
    assert.ok(bossDef.windup > 0);
    assert.equal(bossDef.orbDrop?.orbId, 'nuke');
    for (const def of Object.values(ENEMY_CATALOG)) {
      assert.ok(def.desc.length > 0);
      assert.ok(def.tactic.length > 0);
    }
  });

  it('跳剪刪子彈：清除半徑內敵方彈道並返還 Reel 與累計統計', () => {
    const state = createInitialGameState(42);
    state.player.reel = 50;
    state.projectiles.push(
      {id: 'p1', kind: 'sniper', x: state.player.x + 1, z: state.player.z, vx: 0, vz: 5, damage: 15, radius: 0.4, life: 2, sourceId: 'e1'},
      {id: 'p2', kind: 'pellet', x: state.player.x - 1.5, z: state.player.z, vx: 0, vz: 5, damage: 10, radius: 0.4, life: 2, sourceId: 'e2'},
      {id: 'p3', kind: 'sniper', x: state.player.x + 9, z: state.player.z, vx: 0, vz: 5, damage: 15, radius: 0.4, life: 2, sourceId: 'e3'},
    );
    const res = tryJumpCutDetailed(state);
    assert.equal(res.ok, true);
    assert.equal(res.bulletsCut, 2);
    assert.equal(state.projectiles.length, 1);
    assert.equal(state.projectiles[0].id, 'p3');
    assert.equal(state.v2Stats.bulletsCut, 2);
    assert.equal(state.player.reel, 50 - ABILITIES.JUMP_CUT.reelCost + 2 * ABILITIES.JUMP_CUT.bulletReelRefund);
  });

  it('衝刺無敵幀與貼身完美閃避接線', () => {
    const state = createInitialGameState(7);
    state.player.reel = 20;
    state.projectiles.push({
      id: 'p_near',
      kind: 'sniper',
      x: state.player.x + 1.2,
      z: state.player.z,
      vx: -5,
      vz: 0,
      damage: 18,
      radius: 0.4,
      life: 2,
      sourceId: 'e1',
    });
    const res = triggerDash(state);
    assert.equal(res.perfectDodge, true);
    assert.ok(state.player.invuln > 0);
    assert.equal(state.stats.perfectDodges, 1);
    assert.equal(state.player.reel, 32);
  });

  it('畫中畫修復：僅引爆一次即消耗，不會每 tick 重複爆炸', () => {
    const state = createInitialGameState(99);
    state.player.reel = 100;
    state.enemies = [
      {
        id: 'e_pip',
        kind: 'heavy',
        material: '金屬',
        hp: 500,
        maxHp: 500,
        x: state.player.x + Math.sin(state.player.facing) * 1.6,
        z: state.player.z + Math.cos(state.player.facing) * 1.6,
        alive: true,
        frozen: 0,
        fragile: 0,
        silenced: 0,
        attackCooldown: 10,
        windup: 0,
      },
    ];
    assert.equal(tryPip(state), true);
    assert.equal(state.pips.length, 1);
    stepGameState(state, 0.05);
    const hpAfterFirst = state.enemies[0].hp;
    assert.ok(hpAfterFirst < 500);
    assert.equal(state.pips.length, 0);
    stepGameState(state, 0.05);
    assert.equal(state.enemies[0].hp, hpAfterFirst);
  });

  it('Boss NG 破防槽滿值觸發 NG 破防並套用 1.8x 易傷', () => {
    const state = createInitialGameState(12);
    state.enemies = [
      {
        id: 'boss_1',
        kind: 'boss',
        material: '金屬',
        hp: 1000,
        maxHp: 1000,
        x: 0,
        z: 3,
        alive: true,
        frozen: 0,
        fragile: 0,
        silenced: 0,
        attackCooldown: 5,
        windup: 0,
        stagger: BOSS_COMBAT.STAGGER_MAX - 5,
        staggered: 0,
      },
    ];
    const res1 = damageEnemy(state, 'boss_1', 20, {tag: '切割', difficulty: 'editor'});
    assert.equal(res1.bossBroken, true);
    assert.ok((state.enemies[0].staggered ?? 0) > 0);
    assert.equal(state.v2Stats.bossBreaks, 1);

    const res2 = damageEnemy(state, 'boss_1', 20, {tag: '切割', difficulty: 'editor'});
    assert.ok(res2.damage > res1.damage);
  });

  it('38 款插件與 6 大流派協同、以及 applyPlugin 血量不重複累加修復', () => {
    assert.ok(PLUGIN_POOL.length >= 38);
    const state = createInitialGameState(3);
    const baseHp = maxHp(state);
    // 裝載 3 件流派插件並檢查協同啟動
    const targetSyn = PLUGIN_POOL.find((p) => p.synergy)!.synergy!;
    const tempoIds = PLUGIN_POOL.filter((p) => p.synergy === targetSyn).slice(0, 3).map((p) => p.id);
    for (const id of tempoIds) {
      assert.equal(applyPlugin(state, id), true);
    }
    const synergies = resolveSynergies(state);
    const tempo = synergies.find((s) => s.id === targetSyn);
    assert.equal(tempo?.count, 3);
    assert.equal(tempo?.tier, 3);

    const pureMods = resolveModifiers(state);
    const combatMods = resolveCombatModifiers(state);
    assert.ok(combatMods.attackBonus > pureMods.attackBonus);

    // 裝載帶 maxHpBonus 的插件兩次，血量不超過 maxHp(state)
    const hpPlugin = PLUGIN_POOL.find((p) => p.maxHpBonus && p.maxHpBonus > 0)!;
    applyPlugin(state, hpPlugin.id);
    assert.equal(maxHp(state), baseHp + (hpPlugin.maxHpBonus ?? 0));
    assert.ok(state.player.hp <= maxHp(state));
  });

  it('片場互動道具（發泡膠乳豬 / 油桶 / 聚光燈）觸發與統計', () => {
    assert.ok(STAGE_PROPS_BY_STAGE['act1-1'].length >= 2);
    const state = createInitialGameState(5);
    assert.ok(state.stageProps.length >= 2);
    const prop = state.stageProps[0];
    state.player.x = prop.x;
    state.player.z = prop.z;
    state.enemies[0].x = prop.x + 1;
    state.enemies[0].z = prop.z;
    assert.equal(findNearestProp(state)?.id, prop.id);
    const res = interactNearestProp(state);
    assert.equal(res.triggered, true);
    assert.equal(prop.used, true);
    assert.equal(state.v2Stats.propsUsed, 1);
    assert.ok(res.affected >= 1);
  });

  it('插件三選一：chooseOnePlugin 清空候選、rerollChoices 扣熱度重骰', () => {
    const state = createInitialGameState(18);
    state.player.heat = 500;
    const first = [...rollChoices(state)];
    assert.equal(first.length, 3);
    assert.equal(rerollChoices(state), true);
    assert.equal(state.player.heat, 500 - ABILITIES.REROLL_HEAT_COST);
    assert.equal(state.rerollsLeft, ABILITIES.REROLL_MAX_PER_CHOICE - 1);
    const picked = state.pendingChoices[0];
    assert.equal(chooseOnePlugin(state, picked), true);
    assert.equal(state.pendingChoices.length, 0);
    assert.ok(state.plugins.includes(picked));
  });

  it('核爆球連鎖引爆場上油桶並計入 chainReactions', () => {
    const state = createInitialGameState(21);
    state.heldOrbs = ['nuke'];
    state.stageProps = [{id: 'b1', kind: 'barrel', label: '石油氣罐', x: state.player.x + 1.5, z: state.player.z, used: false, cooldown: 0}];
    state.enemies[0].x = state.player.x + 2;
    state.enemies[0].z = state.player.z;
    const affected = useOrb(state, 0, false);
    assert.ok(affected >= 1);
    assert.equal(state.stageProps[0].used, true);
    assert.ok(state.v2Stats.chainReactions >= 1);
  });

  it('24 項導演成就評估與無盡導演剪輯版切換', () => {
    assert.ok(ACHIEVEMENTS.length >= 24);
    const state = createInitialGameState(30);
    state.kills = 1;
    state.result = 'cleared';
    const unlocked = new Set<string>();
    const newly = evaluateNewAchievements(state, unlocked);
    assert.ok(newly.some((a) => a.id === 'first_blood'));
    assert.ok(newly.some((a) => a.id === 'act1_clear'));

    assert.equal(continueEndlessMode(state), true);
    assert.equal(state.endlessLoop, 1);
    assert.equal(state.result, 'playing');
    assert.equal(state.stageIndex, 0);
    assert.equal(state.pendingChoices.length, 3);
  });

  it('v1 存檔遷移至 v2：補齊 projectiles、stageProps、v2Stats 與 rerollsLeft', () => {
    const v1Like = createInitialGameState(11) as unknown as Record<string, unknown>;
    delete v1Like.projectiles;
    delete v1Like.stageProps;
    delete v1Like.v2Stats;
    delete v1Like.rerollsLeft;
    delete v1Like.endlessLoop;
    const normalized = normalizeSave(v1Like);
    assert.ok(normalized);
    assert.ok(Array.isArray(normalized.projectiles));
    assert.ok(Array.isArray(normalized.stageProps));
    assert.equal(normalized.v2Stats.bulletsCut, 0);
    assert.equal(normalized.endlessLoop, 0);
  });

  it('普攻結合低血量與吸血插件正確運作', () => {
    const state = createInitialGameState(66);
    const vamp = PLUGIN_POOL.find((p) => (p.lifestealOnKill ?? 0) > 0)!;
    applyPlugin(state, vamp.id);
    state.player.hp = 50;
    state.enemies[0].x = state.player.x;
    state.enemies[0].z = state.player.z + 1;
    state.player.facing = 0;
    state.enemies[0].hp = 5;
    const res = performBasicAttack(state, 2);
    assert.equal(res.killed, true);
    assert.ok(state.player.hp > 50);
  });
});
