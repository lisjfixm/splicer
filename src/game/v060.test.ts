import {describe, it} from 'node:test';
import assert from 'node:assert/strict';
import {
  APP_VERSION,
  ORB_CATALOG,
  RELIC_CATALOG,
  SHOP_ITEMS,
  STANCE_DEFS,
  SYNERGY_DEFS,
} from './constants';
import {ENEMY_CATALOG, STAGE_PROPS_BY_STAGE} from './catalog';
import {ACHIEVEMENTS, evaluateNewAchievements} from './achievements';
import {PLUGIN_POOL, applyPlugin, resolveCombatModifiers, resolveSynergies} from './plugins';
import {
  activateFrameSlow,
  buyShopItem,
  createInitialGameState,
  interactNearestProp,
  maxHp,
  normalizeSave,
  spawnEnemy,
  stepGameState,
  triggerDash,
  triggerDirectorCut,
  useOrb,
} from './simulation';

describe('v0.6.0 杜比全景聲母帶典藏版完整驗證', () => {
  it('版號與 v0.6.0 擴充內容總量正確', () => {
    assert.equal(APP_VERSION, '0.6.0');
    assert.equal(Object.keys(ENEMY_CATALOG).length, 16);
    assert.equal(ORB_CATALOG.length, 14);
    assert.equal(Object.keys(RELIC_CATALOG).length, 10);
    assert.equal(PLUGIN_POOL.length, 86);
    assert.equal(Object.keys(SYNERGY_DEFS).length, 14);
    assert.equal(Object.keys(STANCE_DEFS).length, 4);
    assert.equal(SHOP_ITEMS.length, 7);
    assert.equal(ACHIEVEMENTS.length, 64);
    assert.equal(STAGE_PROPS_BY_STAGE['act1-1'].some((p) => p.kind === 'dolby_console'), true);
    assert.equal(STAGE_PROPS_BY_STAGE['act1-6'].some((p) => p.kind === 'dolby_console'), true);
  });

  it('存讀檔 normalizeSave 完整保留 v0.6.0 v6Stats、atmosSync、新遺物與新道具', () => {
    const s = createInitialGameState(601, 'editor', {stance: 'atmosSync'});
    assert.equal(s.version, 6);
    s.relics = ['dolby_badge', 'color_wheel'];
    s.shopPurchased = ['atmosTuning'];
    s.v6Stats = {atmosSurges: 4, atmosBassCast: 2, colorGradesCast: 3, consolesTriggered: 1};
    const restored = normalizeSave(JSON.parse(JSON.stringify(s)));
    assert.ok(restored);
    assert.equal(restored.stance, 'atmosSync');
    assert.deepEqual(restored.relics, ['dolby_badge', 'color_wheel']);
    assert.deepEqual(restored.shopPurchased, ['atmosTuning']);
    assert.deepEqual(restored.v6Stats, {atmosSurges: 4, atmosBassCast: 2, colorGradesCast: 3, consolesTriggered: 1});
  });

  it('第 4 種剪刀架式 atmosSync（全景同步剪）開局贈送 atmos_bass 並提供 +1 球槽與 +20% 範圍', () => {
    const s = createInitialGameState(602, 'editor', {stance: 'atmosSync'});
    assert.ok(s.heldOrbs.includes('atmos_bass'));
    const mod = resolveCombatModifiers(s);
    assert.ok(mod.orbSlotBonus >= 1);
    assert.ok(mod.aoeScaleBonus >= 0.19);
  });

  it('新敵人 boom_operator（杜比收音履帶砲車）於射程內發射 subwooferRing 音浪環', () => {
    const s = createInitialGameState(603, 'editor');
    const tank = spawnEnemy('boom_operator', 'editor', 0, -5.0);
    tank.attackCooldown = 0;
    tank.windup = 0.05;
    s.enemies = [tank];
    s.projectiles = [];
    stepGameState(s, 0.1);
    assert.ok(s.projectiles.some((p) => p.kind === 'subwooferRing'));
  });

  it('新敵人 lighting_rig（懸浮三聯燈架陣列）於射程內發射三聯 strobeBolt 光束', () => {
    const s = createInitialGameState(604, 'editor');
    const rig = spawnEnemy('lighting_rig', 'editor', 0, -6.0);
    rig.attackCooldown = 0;
    rig.windup = 0.05;
    s.enemies = [rig];
    s.projectiles = [];
    stepGameState(s, 0.1);
    const bolts = s.projectiles.filter((p) => p.kind === 'strobeBolt');
    assert.equal(bolts.length, 3);
  });

  it('新音效球 atmos_bass（杜比超低音震波）擊退靜音敵人、震碎敵彈並累計統計', () => {
    const s = createInitialGameState(605, 'editor');
    const e = spawnEnemy('patrol', 'editor', 0, -2.0);
    s.enemies = [e];
    s.projectiles = [{id: 'p1', kind: 'pellet', x: 0, z: -1.5, vx: 0, vz: 2, damage: 10, radius: 0.3, life: 2, sourceId: 'e1'}];
    s.heldOrbs = ['atmos_bass'];
    const affected = useOrb(s, 0);
    assert.ok(affected >= 1);
    assert.ok(e.silenced > 0);
    assert.equal(s.projectiles.length, 0);
    assert.equal(s.v6Stats.atmosBassCast, 1);
  });

  it('新音效球 color_grade（調色分鏡脈衝）凍結易碎敵人、觸發慢動作與終極充能', () => {
    const s = createInitialGameState(606, 'editor');
    const e = spawnEnemy('heavy', 'editor', 0, -2.5);
    s.enemies = [e];
    s.heldOrbs = ['color_grade'];
    const affected = useOrb(s, 0);
    assert.ok(affected >= 1);
    assert.ok(e.frozen > 0);
    assert.ok(e.fragile > 0);
    assert.ok(s.player.slowmo >= 1.4);
    assert.equal(s.v6Stats.colorGradesCast, 1);
  });

  it('杜比母帶共鳴（Atmos Surge）於 20+ 連擊或全景同步剪施放音效球時觸發並回復 Reel 與充能', () => {
    const s = createInitialGameState(607, 'editor');
    s.player.combo = 22;
    s.player.reel = 50;
    s.player.ultimateGauge = 10;
    s.heldOrbs = ['atmos_bass'];
    s.enemies = [spawnEnemy('patrol', 'editor', 0, -2.0)];
    useOrb(s, 0);
    assert.ok(s.v6Stats.atmosSurges >= 1);
    assert.ok(s.player.reel > 50);
    assert.ok(s.player.ultimateGauge > 10);
  });

  it('第 7 種片場道具 dolby_console（杜比全景聲混音台）清彈、靜音易碎敵群並計入母帶共鳴', () => {
    const s = createInitialGameState(608, 'editor');
    s.relics = ['dolby_badge'];
    s.player.reel = 40;
    const boss = spawnEnemy('boss', 'editor', 1.0, 0);
    s.enemies = [boss];
    s.projectiles = [{id: 'p2', kind: 'sniper', x: 1.5, z: 0, vx: -2, vz: 0, damage: 15, radius: 0.3, life: 2, sourceId: 'e2'}];
    s.stageProps = [{id: 'con1', kind: 'dolby_console', label: '杜比全景聲混音台', x: 0.4, z: 0.4, used: false, cooldown: 0}];
    const res = interactNearestProp(s);
    assert.equal(res.triggered, true);
    assert.equal(s.projectiles.length, 0);
    assert.ok(boss.silenced >= 4.0);
    assert.ok((boss.stagger ?? 0) >= 32);
    assert.ok(s.player.reel >= 72);
    assert.equal(s.v6Stats.consolesTriggered, 1);
    assert.equal(s.v6Stats.atmosSurges, 1);
  });

  it('新遺物 color_wheel 與 colorist 2 件套延長抽格慢動作並使敵人易碎、增幅導演終極一刀', () => {
    const s = createInitialGameState(609, 'editor');
    s.relics = ['color_wheel'];
    s.plugins = ['97', '98']; // colorist 2 件套
    s.player.reel = 80;
    const e = spawnEnemy('heavy', 'editor', 0, -3.0);
    s.enemies = [e];
    const ok = activateFrameSlow(s);
    assert.equal(ok, true);
    assert.ok(s.player.slowmo > 3.5);
    assert.ok(e.fragile >= 2.5);
    s.player.ultimateGauge = 100;
    const ult = triggerDirectorCut(s);
    assert.equal(ult.ok, true);
    assert.equal(ult.affected, 1);
  });

  it('新商店品項 atmosTuning（全景母帶調音組）正常疊盾、回 Reel、充能並贈送新音效球', () => {
    const s = createInitialGameState(610, 'editor');
    s.player.heat = 500;
    s.player.reel = 30;
    const res = buyShopItem(s, 'atmosTuning', () => 0.2);
    assert.equal(res.ok, true);
    assert.ok(s.player.shield >= 30);
    assert.ok(s.player.reel >= 70);
    assert.ok(s.heldOrbs.includes('atmos_bass'));
  });

  it('新羈絆 atmos 與 colorist 在裝備 2/3 件插件時正確啟動對應層級', () => {
    const s = createInitialGameState(611, 'editor');
    s.plugins = ['91', '92', '93', '97', '98', '99'];
    const syns = resolveSynergies(s);
    const atmos = syns.find((x) => x.id === 'atmos');
    const colorist = syns.find((x) => x.id === 'colorist');
    assert.equal(atmos?.tier, 3);
    assert.equal(colorist?.tier, 3);
  });

  it('細微 Bug 修復 #1：applyPlugin 正確套用 silver_reel 150 Reel 上限與 glassStar 血量上限', () => {
    const s = createInitialGameState(612, 'editor', {mutators: ['glassStar']});
    s.relics = ['silver_reel'];
    s.player.reel = 140;
    const capBefore = maxHp(s);
    applyPlugin(s, '91');
    applyPlugin(s, '91');
    applyPlugin(s, '91');
    applyPlugin(s, '91'); // 觸發 repeatPenalty reelComp 補償
    assert.ok(s.player.reel <= 150);
    assert.ok(s.player.hp <= Math.max(capBefore, maxHp(s)));
  });

  it('細微 Bug 修復 #2：triggerDash 冷卻時間受 montage 架式（-15%）與 wire 2 件套（-25%）縮減，且 v0.6.0 成就正確解鎖', () => {
    const base = createInitialGameState(613, 'editor', {stance: 'longTake'});
    triggerDash(base);
    const baseCd = base.player.dashCooldown;

    const fast = createInitialGameState(613, 'editor', {stance: 'montage'});
    fast.plugins = ['85', '86']; // wire 2 件套
    triggerDash(fast);
    assert.ok(fast.player.dashCooldown < baseCd * 0.7);

    fast.v6Stats = {atmosSurges: 3, atmosBassCast: 1, colorGradesCast: 1, consolesTriggered: 1};
    fast.relics = ['dolby_badge', 'color_wheel'];
    const unlocked = evaluateNewAchievements(fast, new Set()).map((a) => a.id);
    assert.ok(unlocked.includes('atmos_bass_cast'));
    assert.ok(unlocked.includes('color_grade_cast'));
    assert.ok(unlocked.includes('console_first'));
    assert.ok(unlocked.includes('atmos_surge_3'));
  });
});
