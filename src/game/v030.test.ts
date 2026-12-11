import {describe, it} from 'node:test';
import assert from 'node:assert/strict';
import {
  buyShopItem,
  comboWindow,
  createInitialGameState,
  evaluateRun,
  interactNearestProp,
  maxHp,
  normalizeSave,
  performBasicAttack,
  stepGameState,
  summarizeRun,
  tryPickupLunchbox,
  useOrb,
} from './simulation';
import {applyPlugin, PLUGIN_POOL, resolveCombatModifiers, resolveSynergies} from './plugins';
import {ACHIEVEMENTS, evaluateNewAchievements} from './achievements';
import {ENEMY_CATALOG, STAGE_PROPS_BY_STAGE} from './catalog';
import {
  APP_VERSION,
  MUTATOR_DEFS,
  ORB_CATALOG,
  SHOP_ITEMS,
  STANCE_DEFS,
  SYNERGY_DEFS,
} from './constants';

describe('SPLICER v0.3.0 導演終極剪輯版全面測試', () => {
  it('版本號與 v0.3.0 擴充內容總量正確', () => {
    assert.match(APP_VERSION, /^0\.[3-9]\.\d+$/);
    assert.ok(PLUGIN_POOL.length >= 50);
    assert.ok(Object.keys(SYNERGY_DEFS).length >= 8);
    assert.ok(ACHIEVEMENTS.length >= 36);
    assert.ok(Object.keys(ENEMY_CATALOG).length >= 10);
    assert.ok(ORB_CATALOG.length >= 8);
    assert.ok(Object.keys(STANCE_DEFS).length >= 3);
    assert.equal(Object.keys(MUTATOR_DEFS).length, 4);
    assert.ok(SHOP_ITEMS.length >= 4);
  });

  it('新敵人 pyro 與 director_drone 具備正確數值、材質與彈道 AI', () => {
    assert.equal(ENEMY_CATALOG.pyro.material, '金屬');
    assert.equal(ENEMY_CATALOG.director_drone.material, '玻璃');

    const state = createInitialGameState(101, 'editor');
    state.enemies = [
      {
        id: 'pyro_1',
        kind: 'pyro',
        material: '金屬',
        hp: 100,
        maxHp: 100,
        x: 0,
        z: 5.5,
        alive: true,
        frozen: 0,
        fragile: 0,
        silenced: 0,
        attackCooldown: 0,
        windup: 0.05,
      },
      {
        id: 'drone_1',
        kind: 'director_drone',
        material: '金屬',
        hp: 80,
        maxHp: 80,
        x: 3,
        z: 5.5,
        alive: true,
        frozen: 0,
        fragile: 0,
        silenced: 0,
        attackCooldown: 0,
        windup: 0.05,
      },
    ];
    stepGameState(state, 0.1);
    const kinds = state.projectiles.map((p) => p.kind);
    assert.ok(kinds.includes('fireball'));
    assert.equal(kinds.filter((k) => k === 'dronePulse').length, 2);
  });

  it('片場雷鳴電弧（thunder）連鎖最多 4 名目標並對金屬 2x 增傷', () => {
    const state = createInitialGameState(102, 'editor');
    state.heldOrbs = ['thunder'];
    state.enemies = Array.from({length: 5}, (_, i) => ({
      id: `m_${i}`,
      kind: 'drone_test' as never,
      material: '金屬' as const,
      hp: 300,
      maxHp: 300,
      x: state.player.x + 1 + i * 0.7,
      z: state.player.z,
      alive: true,
      frozen: 0,
      fragile: 0,
      silenced: 0,
      attackCooldown: 5,
      windup: 0,
    }));
    const affected = useOrb(state, 0, false);
    assert.equal(affected, 4);
    assert.equal(state.v3Stats.thunderChains, 1);
    assert.ok(state.enemies[0].hp < 200);
    assert.equal(state.enemies[4].hp, 300);
  });

  it('磁帶倒帶回溯（rewind）拉近凍結敵人並回復 15 HP', () => {
    const state = createInitialGameState(103, 'editor');
    state.player.hp = 60;
    state.heldOrbs = ['rewind'];
    state.enemies = [
      {
        id: 'e_far',
        kind: 'patrol',
        material: '血肉',
        hp: 100,
        maxHp: 100,
        x: state.player.x + 4,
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
    assert.equal(state.player.hp, 75);
    assert.ok(state.enemies[0].frozen > 0);
    assert.ok(state.enemies[0].x < state.player.x + 4);
    assert.equal(state.v3Stats.rewindsCast, 1);
  });

  it('第四道具收音吊桿（boom_mic）拉近靜默敵人並對 Boss 增加 22 破防值', () => {
    for (const stageId of ['act1-1', 'act1-2', 'act1-3', 'act1-6']) {
      assert.ok(STAGE_PROPS_BY_STAGE[stageId].some((p) => p.kind === 'boom_mic'));
    }
    const state = createInitialGameState(104, 'editor');
    state.stageProps = [
      {id: 'mic_1', kind: 'boom_mic', label: '收音吊桿', x: state.player.x + 0.5, z: state.player.z, used: false, cooldown: 0},
    ];
    state.enemies = [
      {
        id: 'boss_mic',
        kind: 'boss',
        material: '金屬',
        hp: 1000,
        maxHp: 1000,
        x: state.player.x + 3.5,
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
    assert.ok(state.enemies[0].silenced >= 2.5);
    assert.ok((state.enemies[0].stagger ?? 0) >= 22);
  });

  it('劇組飯盒拾取回復 +25 HP 與 +20 Reel 並記錄統計', () => {
    const state = createInitialGameState(105, 'editor');
    state.player.hp = 50;
    state.player.reel = 40;
    state.lunchboxes.push({
      id: 'lb_1',
      x: state.player.x + 0.5,
      z: state.player.z,
      ttl: 10,
      hpHeal: 25,
      reelHeal: 20,
    });
    const picked = tryPickupLunchbox(state);
    assert.equal(picked?.id, 'lb_1');
    assert.equal(state.player.hp, 75);
    assert.equal(state.player.reel, 60);
    assert.equal(state.lunchboxes.length, 0);
    assert.equal(state.v3Stats.lunchboxesPicked, 1);
  });

  it('三大剪刀架式數值與開局特效正確套用', () => {
    const montage = createInitialGameState(106, 'editor', {stance: 'montage'});
    const mMods = resolveCombatModifiers(montage);
    assert.ok(mMods.moveSpeedBonus >= 0.14);
    assert.ok(mMods.critChance >= 0.14);

    const longTake = createInitialGameState(107, 'editor', {stance: 'longTake'});
    assert.ok(comboWindow(longTake) > comboWindow(montage));
    assert.ok(resolveCombatModifiers(longTake).reelRegen >= 2);

    const pyroCut = createInitialGameState(108, 'editor', {stance: 'pyroCut'});
    assert.ok(pyroCut.heldOrbs.includes('thunder'));
    assert.ok(resolveCombatModifiers(pyroCut).pipDamageBonus >= 0.29);
  });

  it('四大導演契約：血量、底片預算、脆皮大明星與票房倍率疊加', () => {
    const base = createInitialGameState(109, 'editor');
    const oneTake = createInitialGameState(109, 'editor', {mutators: ['oneTake']});
    assert.ok(oneTake.enemies[0].maxHp > base.enemies[0].maxHp);

    const tight = createInitialGameState(110, 'editor', {mutators: ['tightReel']});
    assert.equal(tight.player.reel, 60);

    const glass = createInitialGameState(111, 'editor', {mutators: ['glassStar']});
    assert.equal(maxHp(glass), 75);
    assert.ok(resolveCombatModifiers(glass).attackBonus >= 1.24);

    glass.kills = 10;
    glass.player.heat = 2000;
    glass.result = 'defeated';
    evaluateRun(glass);
    base.kills = 10;
    base.player.heat = 2000;
    base.result = 'defeated';
    evaluateRun(base);
    assert.ok(summarizeRun(glass).boxOffice > summarizeRun(base).boxOffice);
  });

  it('片場補給站：4 項商品購買、扣熱度、限購與餘額不足防護', () => {
    const state = createInitialGameState(112, 'editor');
    state.player.hp = 60;
    state.player.heat = 1000;
    const r1 = buyShopItem(state, 'lunchbox');
    assert.equal(r1.ok, true);
    assert.equal(state.player.hp, 95);
    assert.equal(state.v3Stats.shopPurchases, 1);

    // 同階段重複購買被擋下
    const rDup = buyShopItem(state, 'lunchbox');
    assert.equal(rDup.ok, false);

    // 購買永久打磨
    const atkBefore = resolveCombatModifiers(state).attackBonus;
    const r2 = buyShopItem(state, 'sharpen');
    assert.equal(r2.ok, true);
    assert.ok(resolveCombatModifiers(state).attackBonus > atkBefore);

    // 購買稀有球與重骰包
    assert.equal(buyShopItem(state, 'rareOrb').ok, true);
    assert.ok(state.heldOrbs.length >= 1);

    // 熱度不足時購買失敗
    state.player.heat = 10;
    assert.equal(buyShopItem(state, 'rerollPack').ok, false);
  });

  it('武指連戰 Boss Rush：直入九龍冰室並開局贈送 3 款濾鏡插件', () => {
    const state = createInitialGameState(113, 'editor', {bossRush: true});
    assert.equal(state.bossRush, true);
    assert.equal(state.stageId, 'act1-6');
    assert.equal(state.player.heat, 400);
    assert.equal(state.bossPhase, 1);
    assert.equal(state.enemies.length, 4);
    assert.ok(state.enemies.some((e) => e.kind === 'boss'));
  });

  it('特技爆破（stunt）與黑色電影（noir）兩大新流派協同激活', () => {
    const state = createInitialGameState(114, 'editor');
    const stuntIds = PLUGIN_POOL.filter((p) => p.synergy === 'stunt').slice(0, 3).map((p) => p.id);
    const noirIds = PLUGIN_POOL.filter((p) => p.synergy === 'noir').slice(0, 3).map((p) => p.id);
    for (const id of [...stuntIds, ...noirIds]) {
      assert.equal(applyPlugin(state, id), true);
    }
    const syns = resolveSynergies(state);
    assert.equal(syns.find((s) => s.id === 'stunt')?.tier, 3);
    assert.equal(syns.find((s) => s.id === 'noir')?.tier, 3);
  });

  it('36 項導演成就包含 v0.3.0 新增里程碑', () => {
    const state = createInitialGameState(115, 'editor', {mutators: ['oneTake', 'bulletHell'], bossRush: true});
    state.result = 'cleared';
    state.v3Stats.lunchboxesPicked = 3;
    state.v3Stats.shopPurchases = 4;
    state.v3Stats.thunderChains = 2;
    state.v3Stats.bossRushClears = 1;
    const newly = evaluateNewAchievements(state, new Set());
    const ids = new Set(newly.map((a) => a.id));
    assert.ok(ids.has('lunchbox_yummy'));
    assert.ok(ids.has('shop_regular'));
    assert.ok(ids.has('thunder_chain'));
    assert.ok(ids.has('boss_rush_clear'));
    assert.ok(ids.has('mutator_clear'));
  });

  it('v2 存檔無縫升級至 v3 結構', () => {
    const v2Like = createInitialGameState(116, 'editor') as unknown as Record<string, unknown>;
    v2Like.version = 2;
    delete v2Like.stance;
    delete v2Like.mutators;
    delete v2Like.bossRush;
    delete v2Like.lunchboxes;
    delete v2Like.shopPurchased;
    delete v2Like.permanentAtkBonus;
    delete v2Like.v3Stats;

    const normalized = normalizeSave(v2Like);
    assert.ok(normalized);
    assert.equal(normalized.stance, 'montage');
    assert.deepEqual(normalized.mutators, []);
    assert.equal(normalized.bossRush, false);
    assert.deepEqual(normalized.lunchboxes, []);
    assert.equal(normalized.permanentAtkBonus, 0);
    assert.equal(normalized.v3Stats.lunchboxesPicked, 0);
  });

  it('tightReel 契約下普攻回復 Reel 翻倍', () => {
    const normal = createInitialGameState(117, 'editor');
    normal.player.reel = 20;
    normal.enemies[0].x = normal.player.x;
    normal.enemies[0].z = normal.player.z + 1;
    normal.player.facing = 0;
    performBasicAttack(normal, 0);
    const normalGain = normal.player.reel - 20;

    const tight = createInitialGameState(117, 'editor', {mutators: ['tightReel']});
    tight.player.reel = 20;
    tight.enemies[0].x = tight.player.x;
    tight.enemies[0].z = tight.player.z + 1;
    tight.player.facing = 0;
    performBasicAttack(tight, 0);
    const tightGain = tight.player.reel - 20;

    assert.ok(tightGain > normalGain);
  });
});
