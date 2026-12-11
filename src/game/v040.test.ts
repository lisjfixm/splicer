import {describe, it} from 'node:test';
import assert from 'node:assert/strict';
import {
  addUltimateCharge,
  buyShopItem,
  createInitialGameState,
  grantRandomRelic,
  interactNearestProp,
  maxReel,
  normalizeSave,
  stepGameState,
  triggerDirectorCut,
  useOrb,
} from './simulation';
import {applyPlugin, PLUGIN_POOL, resolveCombatModifiers, resolveSynergies} from './plugins';
import {ACHIEVEMENTS, evaluateNewAchievements} from './achievements';
import {ENEMY_CATALOG, STAGE_PROPS_BY_STAGE} from './catalog';
import {
  APP_VERSION,
  MATERIAL_MATRIX,
  ORB_CATALOG,
  RELIC_CATALOG,
  SHOP_ITEMS,
  SYNERGY_DEFS,
  ULTIMATE,
} from './constants';

describe('SPLICER v0.4.0 金像獎特別剪輯版全面測試', () => {
  it('版本號與 v0.4.0 擴充內容總量正確', () => {
    assert.match(APP_VERSION, /^0\.[4-9]\.\d+$/);
    assert.ok(PLUGIN_POOL.length >= 62);
    assert.ok(Object.keys(SYNERGY_DEFS).length >= 10);
    assert.ok(ACHIEVEMENTS.length >= 48);
    assert.ok(Object.keys(ENEMY_CATALOG).length >= 12);
    assert.ok(ORB_CATALOG.length >= 10);
    assert.ok(Object.keys(RELIC_CATALOG).length >= 6);
    assert.ok(SHOP_ITEMS.length >= 6);
  });

  it('新敵人 stunt_car 與 sound_engineer 材質、數值與 sonicWave 抽 Reel 機制', () => {
    assert.equal(ENEMY_CATALOG.stunt_car.material, '金屬');
    assert.equal(ENEMY_CATALOG.sound_engineer.material, '能量護盾');
    assert.equal(MATERIAL_MATRIX['貫穿']['能量護盾'], 1.5);

    const state = createInitialGameState(401, 'editor');
    state.enemies = [
      {
        id: 'se_1',
        kind: 'sound_engineer',
        material: '能量護盾',
        hp: 120,
        maxHp: 120,
        x: 0,
        z: 5.0,
        alive: true,
        frozen: 0,
        fragile: 0,
        silenced: 0,
        attackCooldown: 0,
        windup: 0.05,
      },
    ];
    stepGameState(state, 0.1);
    assert.ok(state.projectiles.some((p) => p.kind === 'sonicWave'));

    // 驗證 sonicWave 命中玩家時扣除 Reel
    state.player.reel = 80;
    state.player.invuln = 0;
    state.projectiles = [
      {
        id: 'sw_hit',
        kind: 'sonicWave',
        x: state.player.x,
        z: state.player.z,
        vx: 0,
        vz: 0,
        damage: 10,
        radius: 0.4, life: 3, sourceId: 'test',
      },
    ];
    stepGameState(state, 0.05);
    assert.ok(state.player.reel < 80);
  });

  it('必殺技《導演終剪》未滿 100% 不可施放，滿格施放全屏刪彈、範圍重創、回血與無敵', () => {
    const state = createInitialGameState(402, 'editor');
    state.player.ultimateGauge = 99;
    assert.equal(triggerDirectorCut(state).ok, false);

    state.player.ultimateGauge = ULTIMATE.MAX_GAUGE;
    state.player.hp = 60;
    state.projectiles = [
      {id: 'p1', kind: 'pellet', x: 1, z: 1, vx: 0, vz: 0, damage: 10, radius: 0.4, life: 2, sourceId: 'test'},
      {id: 'p2', kind: 'sniper', x: -2, z: 2, vx: 0, vz: 0, damage: 15, radius: 0.4, life: 2, sourceId: 'test'},
    ];
    state.enemies = [
      {
        id: 'e1',
        kind: 'boss',
        material: '金屬',
        hp: 1000,
        maxHp: 1000,
        x: state.player.x + 2,
        z: state.player.z,
        alive: true,
        frozen: 0,
        fragile: 0,
        silenced: 0,
        attackCooldown: 5,
        windup: 0,
        stagger: 0,
        staggered: 0,
      },
    ];
    const res = triggerDirectorCut(state);
    assert.equal(res.ok, true);
    assert.equal(res.bulletsCut, 2);
    assert.equal(res.affected, 1);
    assert.equal(state.player.ultimateGauge, 0);
    assert.equal(state.projectiles.length, 0);
    assert.equal(state.player.hp, 75);
    assert.ok(state.player.invuln >= 1.4);
    assert.ok(state.enemies[0].frozen > 0);
    assert.ok(state.enemies[0].fragile > 0);
    assert.ok((state.enemies[0].stagger ?? 0) >= 45);
    assert.equal(state.v4Stats.ultimatesCast, 1);
  });

  it('能量護盾優先吸收傷害並累計 shieldBlocked 統計', () => {
    const state = createInitialGameState(403, 'editor');
    state.player.hp = 100;
    state.player.shield = 20;
    state.player.invuln = 0;
    state.projectiles = [
      {id: 'hit1', kind: 'pellet', x: state.player.x, z: state.player.z, vx: 0, vz: 0, damage: 12, radius: 0.4, life: 2, sourceId: 'test'},
    ];
    stepGameState(state, 0.05);
    assert.equal(state.player.hp, 100);
    assert.equal(state.player.shield, 8);
    assert.ok(state.v4Stats.shieldBlocked >= 12);
  });

  it('新音效球 spotlight_beam（鎂光焦點雷射）貫穿能量護盾造成高額傷害', () => {
    const state = createInitialGameState(404, 'editor');
    state.heldOrbs = ['spotlight_beam'];
    state.player.facing = 0;
    state.enemies = [
      {
        id: 'se_laser',
        kind: 'sound_engineer',
        material: '能量護盾',
        hp: 300,
        maxHp: 300,
        x: state.player.x,
        z: state.player.z + 3,
        alive: true,
        frozen: 0,
        fragile: 0,
        silenced: 0,
        attackCooldown: 5,
        windup: 0,
      },
    ];
    const affected = useOrb(state, 0, false);
    assert.equal(affected, 1);
    assert.ok(state.enemies[0].hp < 180);
    assert.equal(state.v4Stats.lasersFired, 1);
  });

  it('新音效球 vinyl_scratch（黑膠刮盤震波）反彈周圍子彈並附加反傷', () => {
    const state = createInitialGameState(405, 'editor');
    state.heldOrbs = ['vinyl_scratch'];
    state.projectiles = [
      {id: 'r1', kind: 'pellet', x: state.player.x + 1.5, z: state.player.z, vx: 0, vz: 0, damage: 10, radius: 0.4, life: 2, sourceId: 'test'},
      {id: 'r2', kind: 'pellet', x: state.player.x - 1.5, z: state.player.z, vx: 0, vz: 0, damage: 10, radius: 0.4, life: 2, sourceId: 'test'},
    ];
    state.enemies = [
      {
        id: 'e_v',
        kind: 'patrol',
        material: '血肉',
        hp: 200,
        maxHp: 200,
        x: state.player.x + 2,
        z: state.player.z,
        alive: true,
        frozen: 0,
        fragile: 0,
        silenced: 0,
        attackCooldown: 5,
        windup: 0,
      },
    ];
    const affected = useOrb(state, 0, false);
    assert.equal(affected, 1);
    assert.equal(state.projectiles.length, 0);
    assert.equal(state.v4Stats.bulletsReflected, 2);
    assert.ok(state.enemies[0].hp < 110);
  });

  it('第五道具 film_crane（片場搖臂攝影機）於四大關卡配置且橫掃破防回 Reel', () => {
    for (const stageId of ['act1-1', 'act1-2', 'act1-3', 'act1-6']) {
      assert.ok(STAGE_PROPS_BY_STAGE[stageId].some((p) => p.kind === 'film_crane'));
    }
    const state = createInitialGameState(406, 'editor');
    state.player.reel = 40;
    state.stageProps = [
      {id: 'crane_1', kind: 'film_crane', label: '片場搖臂攝影機', x: state.player.x + 0.5, z: state.player.z, used: false, cooldown: 0},
    ];
    state.enemies = [
      {
        id: 'boss_c',
        kind: 'boss',
        material: '金屬',
        hp: 1000,
        maxHp: 1000,
        x: state.player.x + 4,
        z: state.player.z,
        alive: true,
        frozen: 0,
        fragile: 0,
        silenced: 0,
        attackCooldown: 5,
        windup: 0,
        stagger: 0,
        staggered: 0,
      },
    ];
    const res = interactNearestProp(state);
    assert.equal(res.triggered, true);
    assert.equal(res.affected, 1);
    assert.ok(state.player.reel >= 58);
    assert.ok(state.enemies[0].fragile > 0);
    assert.ok((state.enemies[0].stagger ?? 0) >= 26);
    assert.equal(state.v4Stats.cranesTriggered, 1);
  });

  it('金像獎聖物系統：silver_reel 提升 Reel 上限至 150，director_chair 脫戰回血', () => {
    const state = createInitialGameState(407, 'editor');
    assert.equal(maxReel(state), 120);
    state.relics.push('silver_reel');
    assert.equal(maxReel(state), 150);

    state.relics.push('director_chair');
    state.player.hp = 60;
    state.player.sinceDamageSec = 5;
    state.enemies = [];
    stepGameState(state, 1.0);
    assert.ok(state.player.hp > 60);
  });

  it('新流派 golden（金像獎流）與 cinema（寬銀幕流）3 件終極協同激活與加成', () => {
    const state = createInitialGameState(408, 'editor');
    const goldenIds = PLUGIN_POOL.filter((p) => p.synergy === 'golden').slice(0, 3).map((p) => p.id);
    const cinemaIds = PLUGIN_POOL.filter((p) => p.synergy === 'cinema').slice(0, 3).map((p) => p.id);
    for (const id of [...goldenIds, ...cinemaIds]) {
      assert.equal(applyPlugin(state, id), true);
    }
    const syns = resolveSynergies(state);
    assert.equal(syns.find((s) => s.id === 'golden')?.tier, 3);
    assert.equal(syns.find((s) => s.id === 'cinema')?.tier, 3);
    const mods = resolveCombatModifiers(state);
    assert.ok(mods.ultChargeBonus > 0);
    assert.ok(mods.aoeScaleBonus > 0);

    // golden 3件套施放終剪重置技能冷卻並回復 +40 Reel
    state.player.ultimateGauge = 100;
    state.player.reel = 30;
    state.player.abilityCooldowns.jumpCut = 5;
    triggerDirectorCut(state);
    assert.equal(state.player.abilityCooldowns.jumpCut, 0);
    assert.ok(state.player.reel >= 70);
  });

  it('片場補給站新商品 ultBattery 與 relicBox 正常購買與生效', () => {
    const state = createInitialGameState(409, 'editor');
    state.player.heat = 2000;
    state.player.ultimateGauge = 20;

    const r1 = buyShopItem(state, 'ultBattery');
    assert.equal(r1.ok, true);
    assert.equal(state.player.ultimateGauge, 80);

    const r2 = buyShopItem(state, 'relicBox');
    assert.equal(r2.ok, true);
    assert.equal(state.relics.length, 1);
    assert.equal(state.v4Stats.relicsCollected, 1);
  });

  it('grantRandomRelic 不重複發放，集齊 6 件後回傳 null', () => {
    const state = createInitialGameState(410, 'editor');
    const seen = new Set<string>();
    const totalRelics = Object.keys(RELIC_CATALOG).length;
    for (let i = 0; i < totalRelics; i++) {
      const id = grantRandomRelic(state);
      assert.ok(id);
      assert.equal(seen.has(id), false);
      seen.add(id);
    }
    assert.equal(state.relics.length, totalRelics);
    assert.equal(grantRandomRelic(state), null);
  });

  it('addUltimateCharge 套用金像獎充能加成並正確封頂於 100', () => {
    const state = createInitialGameState(411, 'editor');
    state.player.ultimateGauge = 80;
    addUltimateCharge(state, 50);
    assert.equal(state.player.ultimateGauge, 100);
  });

  it('48 項導演成就包含 v0.4.0 新增 12 項里程碑', () => {
    const state = createInitialGameState(412, 'editor');
    state.v4Stats.ultimatesCast = 3;
    state.v4Stats.bulletsReflected = 5;
    state.v4Stats.lasersFired = 2;
    state.v4Stats.cranesTriggered = 2;
    state.v4Stats.shieldBlocked = 80;
    state.v4Stats.relicsCollected = 3;
    state.relics = ['golden_clapper', 'silver_reel', 'stunt_vest'];
    const newly = evaluateNewAchievements(state, new Set());
    const ids = new Set(newly.map((a) => a.id));
    assert.ok(ids.has('ultimate_first'));
    assert.ok(ids.has('ultimate_3'));
    assert.ok(ids.has('vinyl_reflect'));
    assert.ok(ids.has('laser_pierce'));
    assert.ok(ids.has('crane_sweep'));
    assert.ok(ids.has('relic_3'));
    assert.ok(ids.has('shield_absorb'));
    assert.ok(ids.has('crane_master'));
  });

  it('v3 存檔無縫升級至 v4 結構', () => {
    const v3Like = createInitialGameState(413, 'editor') as unknown as Record<string, unknown>;
    v3Like.version = 3;
    delete v3Like.relics;
    delete v3Like.v4Stats;
    const playerObj = v3Like.player as Record<string, unknown>;
    delete playerObj.ultimateGauge;
    delete playerObj.shield;
    delete playerObj.sinceDamageSec;

    const normalized = normalizeSave(v3Like);
    assert.ok(normalized);
    assert.ok(normalized.version >= 4);
    assert.deepEqual(normalized.relics, []);
    assert.equal(normalized.player.ultimateGauge, 0);
    assert.equal(normalized.player.shield, 0);
    assert.equal(normalized.v4Stats.ultimatesCast, 0);
  });
});
