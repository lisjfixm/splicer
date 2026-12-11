import {describe, it} from 'node:test';
import assert from 'node:assert/strict';
import {ACHIEVEMENTS, evaluateNewAchievements} from './achievements';
import {ENEMY_CATALOG, STAGE_PROPS_BY_STAGE} from './catalog';
import {
  APP_VERSION,
  DIRECTOR_ORDERS,
  ORB_CATALOG,
  RELIC_CATALOG,
  SYNERGY_DEFS,
} from './constants';
import {PLUGIN_POOL, resolveCombatModifiers, resolveSynergies} from './plugins';
import {
  continueEndlessMode,
  createInitialGameState,
  interactNearestProp,
  maxReel,
  normalizeSave,
  rollDirectorOrder,
  spawnEnemy,
  stepGameState,
  syncDirectorOrderProgress,
  triggerDash,
  triggerDirectorCut,
  tryJumpCutDetailed,
  useOrb,
} from './simulation';

describe('SPLICER v0.5.0 IMAX 寬銀幕導演版全系統測試', () => {
  it('版本號與目錄規模升級至 v0.5.0（14敵/12球/6道具/8遺物/74外掛/12流派/56成就）', () => {
    assert.match(APP_VERSION, /^0\.[5-9]\.\d+$/);
    assert.ok(Object.keys(ENEMY_CATALOG).length >= 14);
    assert.ok(ORB_CATALOG.length >= 12);
    assert.ok(Object.keys(RELIC_CATALOG).length >= 8);
    assert.ok(PLUGIN_POOL.length >= 74);
    assert.ok(Object.keys(SYNERGY_DEFS).length >= 12);
    assert.ok(ACHIEVEMENTS.length >= 56);
    assert.equal(DIRECTOR_ORDERS.length, 6);
    assert.equal(STAGE_PROPS_BY_STAGE['act1-1'].some((p) => p.kind === 'imax_projector'), true);
    assert.equal(STAGE_PROPS_BY_STAGE['act1-6'].some((p) => p.kind === 'imax_projector'), true);
  });

  it('修復回歸：normalizeSave 完整還原 relics、ultimateGauge、shield、v4Stats、v5Stats、directorOrder 與 150 Reel 上限', () => {
    const s = createInitialGameState(501, 'golden', {stance: 'longTake', mutators: ['glassStar']});
    s.relics = ['silver_reel', 'imax_prism', 'wire_harness'];
    s.player.reel = 148;
    s.player.ultimateGauge = 85;
    s.player.shield = 40;
    s.player.sinceDamageSec = 9.5;
    s.v4Stats.ultimatesCast = 2;
    s.v4Stats.shieldBlocked = 35;
    s.v5Stats.ordersCompleted = 3;
    s.v5Stats.projectorsTriggered = 2;

    const restored = normalizeSave(JSON.parse(JSON.stringify(s)), 501);
    assert.ok(restored);
    assert.deepEqual(restored.relics, ['silver_reel', 'imax_prism', 'wire_harness']);
    assert.equal(maxReel(restored), 150);
    assert.equal(restored.player.reel, 148);
    assert.equal(restored.player.ultimateGauge, 85);
    assert.equal(restored.player.shield, 40);
    assert.equal(restored.player.sinceDamageSec, 9.5);
    assert.equal(restored.v4Stats.ultimatesCast, 2);
    assert.equal(restored.v4Stats.shieldBlocked, 35);
    assert.equal(restored.v5Stats.ordersCompleted, 3);
    assert.equal(restored.v5Stats.projectorsTriggered, 2);
    assert.ok(restored.directorOrder);
  });

  it('修復回歸：continueEndlessMode 乾淨清空 pips、lunchboxes、orbs 與 shopPurchased 並指派新導演指令', () => {
    const s = createInitialGameState(502, 'editor');
    s.result = 'cleared';
    s.pips.push({id: 'p1', slot: 0, prefabId: 'bus', label: '雙層巴士', life: 3, x: 0, z: 0});
    s.lunchboxes.push({id: 'l1', x: 1, z: 1, ttl: 10, hpHeal: 25, reelHeal: 20});
    s.orbs.push({id: 'o1', orbId: 'nuke', x: 1, z: 1, ttl: 6});
    s.shopPurchased.push('lunchbox', 'sharpen');

    const ok = continueEndlessMode(s, () => 0.4);
    assert.equal(ok, true);
    assert.equal(s.endlessLoop, 1);
    assert.equal(s.pips.length, 0);
    assert.equal(s.lunchboxes.length, 0);
    assert.equal(s.orbs.length, 0);
    assert.equal(s.shopPurchased.length, 0);
    assert.ok(s.directorOrder);
    assert.equal(s.directorOrder.completed, false);
  });

  it('片場即時導演指令（Live Director Order）達成後即時發放熱度、終極槽、護盾與 Reel 獎勵', () => {
    const s = createInitialGameState(503, 'editor');
    s.directorOrder = {
      kind: 'kills_3',
      label: '速戰速決：擊敗 3 名對手',
      target: 3,
      baseline: 0,
      progress: 0,
      completed: false,
    };
    const heatBefore = s.player.heat;
    const shieldBefore = s.player.shield;
    const ultBefore = s.player.ultimateGauge;
    s.kills = 3;
    const completedNow = syncDirectorOrderProgress(s);
    assert.equal(completedNow, true);
    assert.equal(s.directorOrder.completed, true);
    assert.equal(s.v5Stats.ordersCompleted, 1);
    assert.ok(s.player.heat >= heatBefore + 450);
    assert.equal(s.player.shield, shieldBefore + 15);
    assert.ok(s.player.ultimateGauge >= ultBefore + 22);
    assert.equal(syncDirectorOrderProgress(s), false);
  });

  it('rollDirectorOrder 自動輪換不重複指令', () => {
    const s = createInitialGameState(504, 'editor');
    const firstKind = s.directorOrder?.kind;
    const next = rollDirectorOrder(s, () => 0.0);
    assert.notEqual(next.kind, firstKind);
    assert.equal(next.completed, false);
  });

  it('新敵人 camera_mech（IMAX 攝影機甲）可於射程內發射雙束 imaxBeam 彈道', () => {
    const s = createInitialGameState(505, 'editor');
    const mech = spawnEnemy('camera_mech', 'editor', 0, -5.0);
    mech.attackCooldown = 0;
    mech.windup = 0.05;
    s.enemies = [mech];
    s.projectiles = [];
    stepGameState(s, 0.1);
    const beams = s.projectiles.filter((p) => p.kind === 'imaxBeam');
    assert.equal(beams.length, 2);
    assert.equal(mech.material, '金屬');
  });

  it('新敵人 wire_assassin（威亞特技殺手）具備高速機動追擊與血肉材質', () => {
    const s = createInitialGameState(506, 'editor');
    const wire = spawnEnemy('wire_assassin', 'editor', 0, -6.0);
    s.enemies = [wire];
    const zBefore = wire.z;
    stepGameState(s, 0.25);
    assert.ok(wire.z > zBefore + 1.0);
    assert.equal(wire.material, '血肉');
  });

  it('新音效球 imax_flare（IMAX 耀斑衝擊）可範圍電擊破盾、靜音並附加易碎', () => {
    const s = createInitialGameState(507, 'editor');
    const target = spawnEnemy('sound_engineer', 'editor', 0, -3.5);
    s.enemies = [target];
    s.heldOrbs = ['imax_flare'];
    const hpBefore = target.hp;
    const affected = useOrb(s, 0, true);
    assert.equal(affected, 1);
    assert.ok(target.hp < hpBefore);
    assert.ok(target.silenced > 0);
    assert.ok(target.fragile > 0);
    assert.equal(s.v5Stats.imaxFlaresCast, 1);
  });

  it('新音效球 cut_reel（剪片室回刃）造成切割傷害並回血、疊盾、充能終極槽', () => {
    const s = createInitialGameState(508, 'editor');
    s.player.hp = 70;
    s.player.shield = 0;
    s.player.ultimateGauge = 10;
    const target = spawnEnemy('patrol', 'editor', 0, -2.5);
    s.enemies = [target];
    s.heldOrbs = ['cut_reel'];
    const affected = useOrb(s, 0, true);
    assert.equal(affected, 1);
    assert.equal(s.player.hp, 80);
    assert.equal(s.player.shield, 18);
    assert.ok(s.player.ultimateGauge >= 25);
    assert.equal(s.v5Stats.cutReelsCast, 1);
  });

  it('第 6 種片場道具 imax_projector（IMAX 70mm 放映機）橫掃定身、疊盾、充能並累計 Boss 破防', () => {
    const s = createInitialGameState(509, 'editor');
    const boss = spawnEnemy('boss', 'editor', 0, -3.5);
    s.enemies = [boss];
    s.stageProps = [{id: 'proj1', kind: 'imax_projector', label: 'IMAX 70mm 放映機', x: 0.5, z: 0.5, used: false, cooldown: 0}];
    s.player.x = 0;
    s.player.z = 0;
    const res = interactNearestProp(s);
    assert.equal(res.triggered, true);
    assert.equal(res.affected, 1);
    assert.ok(boss.frozen > 0);
    assert.ok((boss.stagger ?? 0) >= 30);
    assert.equal(s.player.shield, 15);
    assert.ok(s.player.ultimateGauge >= 20);
    assert.equal(s.v5Stats.projectorsTriggered, 1);
  });

  it('新流派 imax（IMAX 巨幕流）與 wire（威亞空戰流）3 件協同正確生效', () => {
    const s = createInitialGameState(510, 'editor');
    s.plugins = ['79', '80', '81', '84', '85', '86'];
    const syns = resolveSynergies(s);
    assert.equal(syns.find((x) => x.id === 'imax')?.tier, 3);
    assert.equal(syns.find((x) => x.id === 'wire')?.tier, 3);
    const mod = resolveCombatModifiers(s);
    assert.ok(mod.ultChargeBonus > 0.5);
    assert.ok(mod.moveSpeedBonus > 0.3);
  });

  it('新遺物 wire_harness 觸發完美閃避與跳剪刪彈時自動疊盾並充能終極槽', () => {
    const s = createInitialGameState(511, 'editor');
    s.relics = ['wire_harness'];
    s.player.shield = 0;
    s.player.ultimateGauge = 0;
    s.projectiles.push({id: 'b1', kind: 'imaxBeam', x: 1.2, z: 0, vx: -5, vz: 0, damage: 15, radius: 0.35, life: 2, sourceId: 'm1'});
    const dashRes = triggerDash(s);
    assert.equal(dashRes.perfectDodge, true);
    assert.equal(s.player.shield, 10);
    assert.ok(s.player.ultimateGauge >= 20);

    const jcRes = tryJumpCutDetailed(s);
    assert.equal(jcRes.ok, true);
    assert.equal(jcRes.bulletsCut, 1);
    assert.equal(s.player.shield, 20);
  });

  it('新遺物 imax_prism 與 imax 3 件套大幅增幅導演終極一刀威力與範圍', () => {
    const s = createInitialGameState(512, 'editor');
    s.plugins = ['79', '80', '81'];
    s.relics = ['imax_prism'];
    s.player.ultimateGauge = 100;
    const boss = spawnEnemy('boss', 'editor', 0, -9.8);
    s.enemies = [boss];
    const res = triggerDirectorCut(s);
    assert.equal(res.ok, true);
    assert.equal(res.affected, 1);
    assert.ok(boss.fragile >= 5.5);
  });

  it('v0.5.0 新增 8 項導演成就均可正確觸發解鎖', () => {
    const s = createInitialGameState(513, 'editor');
    s.v5Stats.ordersCompleted = 3;
    s.v5Stats.imaxFlaresCast = 1;
    s.v5Stats.cutReelsCast = 1;
    s.v5Stats.projectorsTriggered = 2;
    s.relics = ['golden_clapper', 'silver_reel', 'stunt_vest', 'anamorphic_lens', 'imax_prism'];
    s.plugins = ['79', '80'];
    const unlocked = evaluateNewAchievements(s, new Set()).map((a) => a.id);
    assert.ok(unlocked.includes('order_first'));
    assert.ok(unlocked.includes('order_3'));
    assert.ok(unlocked.includes('imax_flare_cast'));
    assert.ok(unlocked.includes('cut_reel_cast'));
    assert.ok(unlocked.includes('projector_first'));
    assert.ok(unlocked.includes('projector_master'));
    assert.ok(unlocked.includes('relic_5'));
    assert.ok(unlocked.includes('imax_wire_syn'));
  });
});
