import {
  ABILITIES,
  BOSS_PHASES,
  COMBO_TIERS,
  DIFFICULTY,
  GLOBAL,
  HEAT_EVENTS,
  HEAT_TIERS,
  MATERIAL_MATRIX,
  MELEE,
  ORB_CATALOG,
  PLAYER,
  SLOWMO,
} from './constants';
import type {DifficultyId} from './constants';
import {ENEMY_CATALOG} from './catalog';
import {STAGE_CATALOG, stageAt} from './stages';
import {applyPlugin, pluginDef, resolveModifiers, rollPluginChoices} from './plugins';
import type {
  AbilityId,
  EnemyKind,
  EnemyState,
  GameState,
  MaterialKind,
  OrbDrop,
  PipSlot,
} from './types';

/** 合法材質清單（對照 types.ts MaterialKind），存讀檔守門用。 */
const VALID_MATERIALS: ReadonlySet<MaterialKind> = new Set([
  '血肉',
  '金屬',
  '玻璃',
  '木頭',
  '布料',
  '能量護盾',
]);

/** 合法難度 id 清單（對照 constants.ts DIFFICULTY）。 */
const VALID_DIFFICULTIES: ReadonlySet<DifficultyId> = new Set(
  Object.keys(DIFFICULTY) as DifficultyId[],
);

/** 判斷是否為目錄內合法敵人種類。 */
function isValidEnemyKind(kind: unknown): kind is EnemyKind {
  return typeof kind === 'string' && Object.prototype.hasOwnProperty.call(ENEMY_CATALOG, kind);
}

/** 收斂非法材質為合法預設（布料）。 */
function normalizeMaterial(value: unknown): MaterialKind {
  return typeof value === 'string' && VALID_MATERIALS.has(value as MaterialKind)
    ? (value as MaterialKind)
    : '布料';
}

/** 收斂非法難度為預設 editor。 */
function normalizeDifficulty(value: unknown): DifficultyId {
  return typeof value === 'string' && VALID_DIFFICULTIES.has(value as DifficultyId)
    ? (value as DifficultyId)
    : 'editor';
}

/** 簡易可複種子隨機（mulberry32），確定性方便測試與重來。 */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let enemySeq = 0;
function nextEnemyId(): string {
  enemySeq += 1;
  return `enemy_${enemySeq}`;
}

let orbSeq = 0;
function nextOrbId(): string {
  orbSeq += 1;
  return `orb_${orbSeq}`;
}

let cloneSeq = 0;
function nextCloneId(): string {
  cloneSeq += 1;
  return `clone_${cloneSeq}`;
}

/** 能力冷卻剩餘秒數預設值（初始就緒；冷卻秒數定義於 constants ABILITIES）。 */
function defaultCooldowns(): Record<AbilityId, number> {
  return {jumpCut: 0, clone: 0, pip: 0, desync: 0, frameSlow: 0};
}

/** 依難度倍率生成敵人（§4.7 hp 倍率；傷害倍率於受擊計算時套用）。 */
export function spawnEnemy(kind: EnemyKind, difficulty: keyof typeof DIFFICULTY, x: number, z: number): EnemyState {
  const def = ENEMY_CATALOG[kind];
  const diff = DIFFICULTY[difficulty];
  const maxHp = Math.round(def.baseHp * diff.hp);
  return {
    id: nextEnemyId(),
    kind,
    hp: maxHp,
    maxHp,
    material: def.material,
    frozen: 0,
    fragile: 0,
    silenced: 0,
    attackCooldown: 0,
    windup: 0,
    x,
    z,
    alive: true,
  };
}

/** 初始玩家狀態（§4.1）。 */
function initialPlayer(seed: number) {
  const rand = seededRandom(seed);
  return {
    hp: PLAYER.MAX_HP,
    reel: PLAYER.START_REEL,
    combo: 0,
    comboTimer: 0,
    heat: 0,
    dashCooldown: 0,
    invuln: 0,
    x: 0,
    z: 0,
    facing: rand() * Math.PI * 2,
    slowmo: 0,
    abilityCooldowns: defaultCooldowns(),
  };
}

/** 載入指定節點波次敵人到狀態。 */
function spawnWave(state: GameState, stageIndex: number, wave: number): void {
  const stage = stageAt(stageIndex);
  const spawns = stage.waves[wave] ?? [];
  for (const s of spawns) {
    state.enemies.push(spawnEnemy(s.kind, state.difficulty, s.x, s.z));
  }
}

/** 建立單局初始狀態（第一幕節點 1-1 後巷配置，§9.2.3）。 */
export function createInitialGameState(seed: number, difficulty: keyof typeof DIFFICULTY = 'editor'): GameState {
  const state: GameState = {
    version: 1,
    difficulty,
    stageId: stageAt(0).id,
    stageIndex: 0,
    stageWave: 0,
    player: initialPlayer(seed),
    enemies: [],
    orbs: [],
    heldOrbs: [],
    clones: [],
    pips: [],
    plugins: [],
    pendingChoices: [],
    result: 'playing',
    kills: 0,
    timeElapsed: 0,
    heatTier: 'C',
    bossPhase: 0,
    boxOffice: 0,
    stats: {critHits: 0, maxCombo: 0, perfectDodges: 0, orbsCast: 0, clonesSummoned: 0},
    seed,
  };
  spawnWave(state, 0, 0);
  return state;
}

/** 玩家上限 HP（基礎 + 插件加成）。 */
export function maxHp(state: GameState): number {
  return PLAYER.MAX_HP + resolveModifiers(state).maxHpBonus;
}

/** 場上活著敵人數。 */
export function aliveCount(state: GameState): number {
  return state.enemies.filter((e) => e.alive).length;
}

/** §4.4 傷害公式：基礎 × 攻擊倍率 × 暴擊 × 材質 × 難度 × 全域。 */
export function computeDamage(
  base: number,
  opts: {
    attackBonus?: number;
    crit?: boolean;
    critMultiplier?: number;
    material: MaterialKind;
    tag?: string;
    difficulty: keyof typeof DIFFICULTY;
  },
): {damage: number; crit: boolean; materialMultiplier: number} {
  const crit = opts.crit ?? false;
  const critMult = crit ? (opts.critMultiplier ?? 1.5) : 1;
  const attackBonus = opts.attackBonus ?? 1;
  const diff = DIFFICULTY[opts.difficulty].damage;

  const matrix = MATERIAL_MATRIX[opts.tag ?? ''];
  const materialMultiplier = matrix ? matrix[opts.material] ?? 1 : 1;

  const raw = base * attackBonus * critMult * materialMultiplier * diff * GLOBAL.DAMAGE_SCALE;
  return {damage: Math.max(0, Math.round(raw)), crit, materialMultiplier};
}

/** 取得連擊評級（§4.5）。 */
export function comboTier(combo: number) {
  const c = Math.max(0, Math.min(99, combo));
  return COMBO_TIERS.find((t) => c >= t.min && c <= t.max) ?? COMBO_TIERS[0];
}

/** 票房熱度等級（§6.3）。 */
export function heatTier(heat: number) {
  return HEAT_TIERS.find((t) => heat >= t.min && heat <= t.max) ?? HEAT_TIERS[0];
}

/** 熱度增減，夾在 [0, Infinity]。 */
export function applyHeat(state: GameState, delta: number): number {
  state.player.heat = Math.max(0, state.player.heat + delta);
  state.heatTier = heatTier(state.player.heat).id;
  return state.player.heat;
}

/** 普攻三段傷害取整，附帶回復 Reel（§4.3）。 */
export function attackDamage(sequence: 0 | 1 | 2): number {
  return PLAYER.ATTACK_DAMAGE[sequence];
}

/** 音效球目錄查詢。 */
export function getOrbDef(orbId: string) {
  return ORB_CATALOG.find((o) => o.id === orbId);
}

/** 消耗 Reel；不足回傳 false 且不扣。 */
export function spendReel(state: GameState, cost: number): boolean {
  if (state.player.reel < cost) return false;
  state.player.reel -= cost;
  return true;
}

/** 收回 Reel，夾在上限。 */
export function gainReel(state: GameState, amount: number): void {
  state.player.reel = Math.min(PLAYER.MAX_REEL, state.player.reel + amount);
}

/** 冷卻剩餘秒數（外部查詢按鈕可用性）。 */
export function abilityCooldown(state: GameState, id: AbilityId): number {
  return state.player.abilityCooldowns[id] ?? 0;
}

/** 設定能力冷卻。 */
function setCooldown(state: GameState, id: AbilityId, seconds: number): void {
  state.player.abilityCooldowns[id] = Math.max(0, seconds);
}

/**
 * 跳剪（§3.1.1 / §4.2）：消耗 Reel、進入冷卻，附帶短暫無敵幀
 * （對應「刪掉開槍的一秒／穿過第三擊」的迴避用途）。回傳是否成功。
 */
export function tryJumpCut(state: GameState): boolean {
  if (state.player.abilityCooldowns.jumpCut > 0) return false;
  if (!spendReel(state, ABILITIES.JUMP_CUT.reelCost)) return false;
  setCooldown(state, 'jumpCut', ABILITIES.JUMP_CUT.cooldown);
  state.player.invuln = Math.max(state.player.invuln, 0.35);
  state.stats.perfectDodges += 1;
  applyHeat(state, HEAT_EVENTS.PERFECT_DODGE);
  return true;
}

/** 嘗試抓取一顆場上音效球至持有欄（§5.2 持有上限）。 */
export function grabOrb(state: GameState, dropId: string): boolean {
  const drop = state.orbs.find((o) => o.id === dropId);
  if (!drop || drop.ttl <= 0) return false;
  const slotCap = GLOBAL.MAX_ORB_HELD + resolveModifiers(state).orbSlotBonus;
  if (state.heldOrbs.length >= slotCap) return false;
  if (!spendReel(state, ABILITIES.ORB_GRAB.reelCost)) return false;
  state.heldOrbs.push(drop.orbId);
  state.orbs = state.orbs.filter((o) => o.id !== dropId);
  return true;
}

/** 對敵人造成傷害並處理死亡；回傳是否擊殺。 */
export function damageEnemy(
  state: GameState,
  enemyId: string,
  base: number,
  opts: {tag?: string; crit?: boolean; attackBonus?: number; critMultiplier?: number; difficulty: keyof typeof DIFFICULTY},
): {killed: boolean; damage: number; crit: boolean} {
  const enemy = state.enemies.find((e) => e.id === enemyId);
  if (!enemy || !enemy.alive) return {killed: false, damage: 0, crit: false};

  // 鐵盾正面減傷（§9.3.3 盾 90% 正面減傷，框架簡化為 40%）；易碎狀態穿透減免。
  let defenseCut = 0;
  if (enemy.kind === 'shield' && enemy.fragile <= 0) defenseCut = 0.4;

  const {damage, crit} = computeDamage(base, {
    material: enemy.material,
    tag: opts.tag,
    crit: opts.crit,
    attackBonus: opts.attackBonus,
    critMultiplier: opts.critMultiplier,
    difficulty: opts.difficulty,
  });
  const finalDamage = Math.max(1, Math.round(damage * (1 - defenseCut) * (enemy.fragile > 0 ? 1.5 : 1)));
  enemy.hp = Math.max(0, enemy.hp - finalDamage);
  if (enemy.hp <= 0) {
    enemy.alive = false;
    state.kills += 1;
    applyHeat(
      state,
      enemy.kind === 'boss'
        ? HEAT_EVENTS.KILL_BOSS
        : enemy.kind === 'heavy' || enemy.kind === 'sheriff'
          ? HEAT_EVENTS.KILL_ELITE
          : HEAT_EVENTS.KILL_NORMAL,
    );
    gainReel(state, ENEMY_CATALOG[enemy.kind].reelDrop);
    rollOrbDrop(state, enemy, Math.random);
    return {killed: true, damage: finalDamage, crit};
  }
  return {killed: false, damage: finalDamage, crit};
}

/** 角度差歸一化到 [-π, π]（純函式，供命中錐判定與測試）。 */
export function angleDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** 擊殺後依目錄機率掉落音效球（§5.2）。 */
export function rollOrbDrop(state: GameState, enemy: EnemyState, rng: () => number): void {
  const def = ENEMY_CATALOG[enemy.kind].orbDrop;
  if (!def) return;
  if (rng() >= def.chance) return;
  if (state.orbs.length >= GLOBAL.MAX_ENTITY_COUNT) return;
  state.orbs.push({id: nextOrbId(), orbId: def.orbId, x: enemy.x, z: enemy.z, ttl: MELEE.ORB_TTL});
}

/** 以玩家為中心判斷敵人是否在音效球生效範圍內。 */
function orbCovers(
  state: GameState,
  enemy: EnemyState,
  def: {radius: number; cone: boolean},
  autoTarget = false,
): boolean {
  const dx = enemy.x - state.player.x;
  const dz = enemy.z - state.player.z;
  const dist = Math.hypot(dx, dz);
  if (def.radius === 0) return dist <= 8; // 單體索敵上限 8m
  if (def.cone) {
    if (dist > def.radius) return false;
    if (autoTarget) return dist <= 8; // 音畫不同步：自動索敵，忽略朝向
    const ang = Math.atan2(dx, dz);
    return Math.abs(angleDiff(ang, state.player.facing)) <= MELEE.CONE_HALF;
  }
  return dist <= def.radius;
}

/** 普攻命中結果（供 three 層播放揮砍／命中閃光回饋）。 */
export interface AttackResult {
  hit: boolean;
  enemyId: string | null;
  damage: number;
  killed: boolean;
  crit: boolean;
  combo: number;
  targets: number;
}

/**
 * 普攻三段判定：取面前命中錐內最近的活敵人，套用連擊加成、插件修正與材質反應。
 * 命中後續層連擊、回復 Reel、累加熱度；擊殺則依機率掉音效球。
 */
export function performBasicAttack(
  state: GameState,
  sequence: 0 | 1 | 2,
  rng: () => number = Math.random,
): AttackResult {
  const mod = resolveModifiers(state);
  const candidates = state.enemies
    .filter((e) => e.alive)
    .map((e) => ({e, dist: Math.hypot(e.x - state.player.x, e.z - state.player.z)}))
    .filter(({e, dist}) => {
      if (dist > MELEE.RANGE) return false;
      const ang = Math.atan2(e.x - state.player.x, e.z - state.player.z);
      return Math.abs(angleDiff(ang, state.player.facing)) <= MELEE.CONE_HALF;
    })
    .sort((a, b) => a.dist - b.dist);

  if (candidates.length === 0) {
    return {hit: false, enemyId: null, damage: 0, killed: false, crit: false, combo: state.player.combo, targets: 0};
  }

  const target = candidates[0].e;
  const tier = comboTier(state.player.combo);
  const crit = rng() < mod.critChance;
  const res = damageEnemy(state, target.id, attackDamage(sequence), {
    tag: '切割',
    crit,
    attackBonus: mod.attackBonus * (1 + tier.damageBonus),
    critMultiplier: mod.critMultiplier,
    difficulty: state.difficulty,
  });

  if (res.damage > 0) {
    state.player.combo = Math.min(99, state.player.combo + 1);
    state.player.comboTimer = MELEE.COMBO_WINDOW;
    state.stats.maxCombo = Math.max(state.stats.maxCombo, state.player.combo);
    gainReel(state, Math.round(PLAYER.ATTACK_REEL_REGEN * (1 + tier.reelBonus) + mod.reelRegen));
    applyHeat(state, HEAT_EVENTS.HIT_LANDED);
    if (res.crit) {
      applyHeat(state, HEAT_EVENTS.CRIT);
      state.stats.critHits += 1;
    }
  }

  return {
    hit: res.damage > 0,
    enemyId: target.id,
    damage: res.damage,
    killed: res.killed,
    crit: res.crit,
    combo: state.player.combo,
    targets: candidates.length,
  };
}

/** 玩家受擊：無敵幀內免傷，累加受擊熱度懲罰；扣完血進入敗北結算。 */
export function damagePlayer(state: GameState, raw: number): {damaged: boolean; hp: number} {
  if (state.player.invuln > 0 || isGameOver(state)) return {damaged: false, hp: state.player.hp};
  const mod = resolveModifiers(state);
  const final = Math.max(0, Math.round(raw * (1 - mod.damageTaken)));
  state.player.hp = Math.max(0, state.player.hp - final);
  state.player.invuln = PLAYER.HIT_INVULN;
  applyHeat(state, HEAT_EVENTS.TAKE_DAMAGE);
  if (state.player.hp <= 0) {
    state.result = 'defeated';
    evaluateRun(state);
  }
  return {damaged: true, hp: state.player.hp};
}

/** 撿起身邊最近的音效球（吸附半徑內，受持有上限與 Reel 成本約束）。 */
export function tryPickupOrb(state: GameState, radius: number = MELEE.PICKUP_RADIUS): boolean {
  let nearest: OrbDrop | null = null;
  let nearestDist = radius;
  for (const orb of state.orbs) {
    const dist = Math.hypot(orb.x - state.player.x, orb.z - state.player.z);
    if (dist <= nearestDist) {
      nearest = orb;
      nearestDist = dist;
    }
  }
  if (!nearest) return false;
  return grabOrb(state, nearest.id);
}

/**
 * 投放持有音效球（§5.1）：依球種對範圍內敵人造成傷害／定身／易碎／靜音，
 * 成功生效後消耗該槽位。回傳受影響敵人數。
 */
export function useOrb(state: GameState, slot: number, autoTarget = false): number {
  const orbId = state.heldOrbs[slot];
  const def = getOrbDef(orbId);
  if (!def) return 0;

  const mod = resolveModifiers(state);
  let affected = 0;
  for (const enemy of state.enemies) {
    if (!enemy.alive || !orbCovers(state, enemy, def, autoTarget)) continue;
    switch (def.id) {
      case 'brake':
        enemy.frozen = Math.max(enemy.frozen, def.duration + mod.freezeBonus);
        affected += 1;
        break;
      case 'glass':
        enemy.fragile = Math.max(enemy.fragile, def.duration || 6);
        affected += 1;
        break;
      case 'laugh':
        enemy.frozen = Math.max(enemy.frozen, def.duration + mod.freezeBonus);
        enemy.fragile = Math.max(enemy.fragile, def.duration);
        affected += 1;
        break;
      case 'mute':
        enemy.silenced = Math.max(enemy.silenced, def.duration);
        affected += 1;
        break;
      case 'shotgun':
      case 'nuke': {
        const tag = def.id === 'nuke' ? '爆炸' : '貫穿';
        const res = damageEnemy(state, enemy.id, def.damage, {tag, difficulty: state.difficulty});
        if (res.damage > 0) {
          affected += 1;
          applyHeat(state, HEAT_EVENTS.ORB_HIT);
        }
        break;
      }
      default:
        break;
    }
  }

  if (affected > 0) {
    state.heldOrbs.splice(slot, 1);
    state.stats.orbsCast += 1;
  }
  return affected;
}

/**
 * 音畫不同步（§3.1.4）：音效球脫離節拍自動索敵最近目標，
 * 忽略朝向與扇形限制；成功生效後進入冷卻。
 */
export function useOrbDesync(state: GameState, slot: number): number {
  if (state.player.abilityCooldowns.desync > 0) return 0;
  const affected = useOrb(state, slot, true);
  if (affected > 0) setCooldown(state, 'desync', ABILITIES.ORB_GRAB.cooldown);
  return affected;
}

/** 影分身貼出（§3.1.2 複製貼上）：檢查 Reel／冷卻／上限，在玩家身邊生成分身。 */
export function tryClone(state: GameState): boolean {
  const mod = resolveModifiers(state);
  if (state.player.abilityCooldowns.clone > 0) return false;
  if (state.clones.length >= GLOBAL.MAX_CLONE_COUNT) return false;
  if (!spendReel(state, ABILITIES.CLONE.reelCost)) return false;
  setCooldown(state, 'clone', ABILITIES.CLONE.cooldown);
  state.clones.push({
    id: nextCloneId(),
    life: ABILITIES.CLONE.cloneLife + mod.cloneLifeBonus,
    hp: ABILITIES.CLONE.cloneHp,
    x: state.player.x,
    z: state.player.z,
    facing: state.player.facing,
    attackTimer: 0.3,
    damageScale: ABILITIES.CLONE.cloneDamageScale * mod.cloneDamageScale,
  });
  state.stats.clonesSummoned += 1;
  return true;
}

/** 畫中畫預設物件（§3.1.3 跨場借物）。 */
export const PIP_PREFABS = [
  {id: 'bus', label: '紅白雙層巴士', radius: 4, damage: 100, tag: '衝擊'},
  {id: 'stool', label: '港式摺凳', radius: 1.5, damage: 30, tag: '鈍擊'},
  {id: 'barrel', label: '石油氣罐', radius: 3, damage: 60, tag: '爆炸'},
] as const;

/** 畫中畫：把前序素材拖入本場，生成衝出物件（近距離引爆／碰撞傷害）。 */
export function tryPip(state: GameState): boolean {
  if (state.player.abilityCooldowns.pip > 0) return false;
  if (state.pips.length >= GLOBAL.MAX_PIP_SLOTS) return false;
  if (!spendReel(state, ABILITIES.PIP.reelCost)) return false;
  setCooldown(state, 'pip', ABILITIES.PIP.cooldown);
  const prefab = PIP_PREFABS[state.pips.length % PIP_PREFABS.length];
  const fx = state.player.x + Math.sin(state.player.facing) * 1.6;
  const fz = state.player.z + Math.cos(state.player.facing) * 1.6;
  const pip: PipSlot = {
    id: `pip_${state.pips.length}_${Math.round(state.timeElapsed * 1000)}`,
    slot: state.pips.length,
    prefabId: prefab.id,
    label: prefab.label,
    life: ABILITIES.PIP.objectLife,
    x: fx,
    z: fz,
  };
  state.pips.push(pip);
  return true;
}

/** 啟動抽格慢動作（§3.1.5）：消耗 Reel，期間敵人流速降低。 */
export function activateFrameSlow(state: GameState): boolean {
  if (state.player.abilityCooldowns.frameSlow > 0) return false;
  if (state.player.reel < 10) return false;
  state.player.reel -= 10;
  state.player.slowmo = SLOWMO.DURATION;
  setCooldown(state, 'frameSlow', 1.0);
  return true;
}

/** 取得插件三選一候選（節點獎勵／結算彈窗）。 */
export function rollChoices(state: GameState, rng: () => number = Math.random): string[] {
  state.pendingChoices = rollPluginChoices(rng, new Set(state.plugins));
  return state.pendingChoices;
}

/** 確認取得候選清單中的插件；重複規則由 applyPlugin 處理。 */
export function pickPlugin(state: GameState, pluginId: string): boolean {
  const ok = applyPlugin(state, pluginId);
  if (!ok) return false;
  state.pendingChoices = state.pendingChoices.filter((p) => p !== pluginId);
  return true;
}

/** 依 Boss 血量比例更新階段（§9.7.2）。 */
function recomputeBossPhase(state: GameState): void {
  const boss = state.enemies.find((e) => e.alive && e.kind === 'boss');
  if (!boss) {
    state.bossPhase = 0;
    return;
  }
  const fraction = boss.hp / boss.maxHp;
  const phase = BOSS_PHASES.find((p) => fraction > p.above)?.phase ?? 3;
  state.bossPhase = phase;
}

/** 遠程索敵距離（m）。 */
const RANGED_RANGE: Partial<Record<EnemyKind, number>> = {sniper: 12, sheriff: 6};
/** 敵人近身接觸索敵距離（m）。 */
const ENEMY_STOP_DIST = 1.6;
/** 場景邊界（與 three 層輸入邊界一致）。 */
const BOUND_X = 6.4;
const BOUND_Z_MIN = -8.4;
const BOUND_Z_MAX = 8.4;

/** 畫中畫物件引爆：對半徑內敵人造成傷害。 */
function detonatePip(state: GameState, pip: PipSlot): void {
  const prefab = PIP_PREFABS.find((p) => p.id === pip.prefabId);
  if (!prefab) return;
  for (const enemy of state.enemies) {
    if (!enemy.alive) continue;
    const dist = Math.hypot(enemy.x - pip.x, enemy.z - pip.z);
    if (dist <= prefab.radius) {
      damageEnemy(state, enemy.id, prefab.damage, {tag: prefab.tag, difficulty: state.difficulty});
    }
  }
  applyHeat(state, HEAT_EVENTS.CHAIN_REACTION);
}

/** 單局時序推進：連擊窗口、無敵／冷卻計時、音效球 TTL、分身／畫中畫、敵人 AI、局內時間。 */
export function stepGameState(state: GameState, delta: number): void {
  const dt = Math.max(0, delta);
  if (state.result !== 'playing') return;

  // 連擊窗口歸零降層
  if (state.player.comboTimer > 0) {
    state.player.comboTimer -= dt;
    if (state.player.comboTimer <= 0) {
      state.player.comboTimer = 0;
      state.player.combo = 0;
    }
  }
  state.player.dashCooldown = Math.max(0, state.player.dashCooldown - dt);
  state.player.invuln = Math.max(0, state.player.invuln - dt);
  state.player.slowmo = Math.max(0, state.player.slowmo - dt);
  for (const key of Object.keys(state.player.abilityCooldowns) as AbilityId[]) {
    state.player.abilityCooldowns[key] = Math.max(0, state.player.abilityCooldowns[key] - dt);
  }
  state.timeElapsed += dt;

  // 慢動作期間敵人時間流速縮減
  const enemyDt = state.player.slowmo > 0 ? dt * SLOWMO.TIME_SCALE : dt;

  // 音效球過期消失
  if (state.orbs.length > 0) {
    for (const orb of state.orbs) orb.ttl = Math.max(0, orb.ttl - dt);
    state.orbs = state.orbs.filter((o) => o.ttl > 0);
  }

  // 影分身：逼近最近敵人並定時出手
  for (const clone of state.clones) {
    clone.life -= dt;
    clone.attackTimer -= dt;
    let nearest: EnemyState | null = null;
    let nearestDist = 3.2;
    for (const e of state.enemies) {
      if (!e.alive) continue;
      const d = Math.hypot(e.x - clone.x, e.z - clone.z);
      if (d <= nearestDist) {
        nearest = e;
        nearestDist = d;
      }
    }
    if (nearest) {
      clone.facing = Math.atan2(nearest.x - clone.x, nearest.z - clone.z);
      clone.x += ((nearest.x - clone.x) / nearestDist) * 2.2 * dt;
      clone.z += ((nearest.z - clone.z) / nearestDist) * 2.2 * dt;
      if (clone.attackTimer <= 0) {
        damageEnemy(state, nearest.id, Math.round(attackDamage(0) * clone.damageScale), {
          tag: '切割',
          difficulty: state.difficulty,
        });
        clone.attackTimer = 0.8;
      }
    }
  }
  state.clones = state.clones.filter((c) => c.life > 0);

  // 畫中畫物件：近身敵人觸發引爆，否則到期消散
  for (const pip of state.pips) {
    pip.life -= dt;
    const triggered = state.enemies.some((e) => {
      if (!e.alive) return false;
      const prefab = PIP_PREFABS.find((p) => p.id === pip.prefabId);
      return prefab && Math.hypot(e.x - pip.x, e.z - pip.z) <= prefab.radius;
    });
    if (triggered || pip.life <= 0) detonatePip(state, pip);
  }
  state.pips = state.pips.filter((p) => p.life > 0 && !state.enemies.some((e) => e.alive && Math.hypot(e.x - p.x, e.z - p.z) <= (PIP_PREFABS.find((x) => x.id === p.prefabId)?.radius ?? 1)));

  // 敵人狀態衰減 + 近身／遠程 AI
  const diff = DIFFICULTY[state.difficulty];
  const boss = state.enemies.find((e) => e.alive && e.kind === 'boss');
  const bossPhase = boss ? state.bossPhase : 0;
  const bossDamageScale = bossPhase === 2 ? 1.2 : bossPhase === 3 ? 1.4 : 1;
  const bossSpeedScale = bossPhase === 2 ? 1.15 : bossPhase === 3 ? 1.3 : 1;

  for (const e of state.enemies) {
    if (!e.alive) continue;
    e.attackCooldown = Math.max(0, e.attackCooldown - enemyDt);
    e.fragile = Math.max(0, e.fragile - enemyDt);
    if (e.frozen > 0) {
      e.frozen = Math.max(0, e.frozen - enemyDt);
      continue; // 定身無法移動與出手
    }
    if (e.silenced > 0) e.silenced = Math.max(0, e.silenced - enemyDt);

    const def = ENEMY_CATALOG[e.kind];
    const dx = state.player.x - e.x;
    const dz = state.player.z - e.z;
    const dist = Math.hypot(dx, dz);
    const range = RANGED_RANGE[e.kind];
    const isBoss = e.kind === 'boss';

    if (range !== undefined && dist <= range) {
      // 遠程：前搖 → 開火
      if (e.windup > 0) {
        e.windup -= enemyDt;
        if (e.windup <= 0) {
          damagePlayer(state, def.damage * diff.damage * bossDamageScale);
          e.attackCooldown = def.attackInterval;
        }
      } else if (e.attackCooldown <= 0 && e.silenced <= 0) {
        e.windup = def.windup;
      }
      continue;
    }

    const spd = def.moveSpeed * diff.moveSpeed * (isBoss ? bossSpeedScale : 1);
    if (dist > ENEMY_STOP_DIST) {
      e.x += (dx / dist) * spd * enemyDt;
      e.z += (dz / dist) * spd * enemyDt;
      e.x = Math.max(-BOUND_X, Math.min(BOUND_X, e.x));
      e.z = Math.max(BOUND_Z_MIN, Math.min(BOUND_Z_MAX, e.z));
    } else if (e.attackCooldown <= 0 && e.silenced <= 0) {
      damagePlayer(state, def.damage * diff.damage * bossDamageScale);
      e.attackCooldown = def.attackInterval;
    }
  }

  recomputeBossPhase(state);
  updateStageProgress(state, Math.random);
}

/** 清完目前波次後推進節點／波次；全清則進入通關結算。 */
export function updateStageProgress(state: GameState, rng: () => number = Math.random): void {
  if (state.result !== 'playing') return;
  if (state.enemies.some((e) => e.alive)) return;

  const stage = stageAt(state.stageIndex);
  if (state.stageWave < stage.waves.length - 1) {
    state.stageWave += 1;
    spawnWave(state, state.stageIndex, state.stageWave);
    return;
  }

  if (state.stageIndex < STAGE_CATALOG.length - 1) {
    state.stageIndex += 1;
    state.stageWave = 0;
    state.stageId = stageAt(state.stageIndex).id;
    spawnWave(state, state.stageIndex, 0);
    state.pendingChoices = rollPluginChoices(rng, new Set(state.plugins));
    gainReel(state, 30);
    state.player.hp = Math.min(maxHp(state), state.player.hp + 20);
    return;
  }

  state.result = 'cleared';
  evaluateRun(state);
}

/** 結算：依熱度、擊殺、勝負計算票房（§6.3 獎勵倍率）。 */
export function evaluateRun(state: GameState): void {
  const heat = state.player.heat;
  if (state.result === 'defeated') {
    state.boxOffice = Math.round(heat + state.kills * 20);
  } else if (state.result === 'cleared') {
    state.boxOffice = Math.round(heat * 1.5 + state.kills * 50 + 1000);
  }
}

/** 遊戲結束判定：玩家 HP 歸零。 */
export function isGameOver(state: GameState): boolean {
  return state.player.hp <= 0;
}

/** 結算摘要（UI 層展示用）。 */
export interface RunSummary {
  result: GameState['result'];
  boxOffice: number;
  heat: number;
  kills: number;
  timeElapsed: number;
  maxCombo: number;
  critHits: number;
  orbsCast: number;
  stagesCleared: number;
}

export function summarizeRun(state: GameState): RunSummary {
  return {
    result: state.result,
    boxOffice: state.boxOffice,
    heat: Math.round(state.player.heat),
    kills: state.kills,
    timeElapsed: state.timeElapsed,
    maxCombo: state.stats.maxCombo,
    critHits: state.stats.critHits,
    orbsCast: state.stats.orbsCast,
    stagesCleared: state.result === 'cleared' ? STAGE_CATALOG.length : state.stageIndex,
  };
}

/**
 * 存讀檔守門：把外部傳入的物件收斂回合法 GameState，非法欄位省略或回預設。
 * 舊存檔缺欄位時以初始值補齊（§4.1 數值不回退）。
 */
export function normalizeSave(raw: unknown, seed?: number): GameState | null {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const input = raw as Partial<GameState>;
  const difficulty = normalizeDifficulty(input.difficulty);
  const base = createInitialGameState(seed ?? Number(input.seed ?? 1), difficulty);
  base.difficulty = difficulty;

  if (typeof input.stageId === 'string' && input.stageId.trim()) base.stageId = input.stageId;
  base.seed = Number.isFinite(Number(input.seed)) ? Number(input.seed) : base.seed;
  base.stageIndex = clampNumber(input.stageIndex, 0, STAGE_CATALOG.length - 1, 0);
  base.stageId = stageAt(base.stageIndex).id;
  base.stageWave = clampNumber(input.stageWave, 0, Math.max(0, stageAt(base.stageIndex).waves.length - 1), 0);
  base.result = input.result === 'defeated' || input.result === 'cleared' ? input.result : 'playing';
  base.bossPhase = clampNumber(input.bossPhase, 0, 3, 0);
  base.boxOffice = Math.max(0, clampNumber(input.boxOffice, 0, 9999999, 0));

  // 插件清單先還原，後續 HP 上限／音效球槽位才能套用正確修正值。
  base.plugins = Array.isArray(input.plugins)
    ? input.plugins.filter((p): p is string => typeof p === 'string' && !!pluginDef(p)).slice(0, 30)
    : [];
  if (Array.isArray(input.pendingChoices)) {
    base.pendingChoices = input.pendingChoices
      .filter((p): p is string => typeof p === 'string' && !!pluginDef(p))
      .slice(0, 3);
  }

  const player = input.player;
  if (player && typeof player === 'object' && !Array.isArray(player)) {
    base.player.hp = clampNumber(player.hp, 0, maxHp(base), base.player.hp);
    base.player.reel = clampNumber(player.reel, 0, PLAYER.MAX_REEL, base.player.reel);
    base.player.combo = clampNumber(player.combo, 0, 99, 0);
    base.player.comboTimer = Math.max(0, clampNumber(player.comboTimer, 0, MELEE.COMBO_WINDOW, 0));
    base.player.heat = Math.max(0, clampNumber(player.heat, 0, Infinity, 0));
    base.player.dashCooldown = Math.max(0, clampNumber(player.dashCooldown, 0, 99, 0));
    base.player.invuln = Math.max(0, clampNumber(player.invuln, 0, 99, 0));
    base.player.x = clampNumber(player.x, -999, 999, 0);
    base.player.z = clampNumber(player.z, -999, 999, 0);
    base.player.facing = clampNumber(player.facing, -Math.PI * 2, Math.PI * 2, base.player.facing);
    base.player.slowmo = Math.max(0, clampNumber(player.slowmo, 0, 99, 0));
    if (player.abilityCooldowns && typeof player.abilityCooldowns === 'object' && !Array.isArray(player.abilityCooldowns)) {
      for (const key of Object.keys(base.player.abilityCooldowns) as AbilityId[]) {
        base.player.abilityCooldowns[key] = Math.max(
          0,
          clampNumber(player.abilityCooldowns[key], 0, 99, 0),
        );
      }
    }
  }
  // 熱度等級依收斂後的熱度重算，避免舊存檔熱度與階段標記不一致。
  base.heatTier = heatTier(base.player.heat).id;

  if (Array.isArray(input.enemies)) {
    base.enemies = input.enemies
      .filter(
        (e): e is EnemyState =>
          !!e && typeof e === 'object' && !Array.isArray(e) && isValidEnemyKind(e.kind),
      )
      .slice(0, GLOBAL.MAX_ENTITY_COUNT)
      .map((e) => {
        const maxHp = Math.max(1, clampNumber(e.maxHp, 1, 99999, 1));
        return {
          id: String(e.id),
          kind: e.kind,
          hp: clampNumber(e.hp, 0, maxHp, 0),
          maxHp,
          material: normalizeMaterial(e.material),
          frozen: Math.max(0, clampNumber(e.frozen, 0, 99, 0)),
          fragile: Math.max(0, clampNumber(e.fragile, 0, 99, 0)),
          silenced: Math.max(0, clampNumber(e.silenced, 0, 99, 0)),
          attackCooldown: Math.max(0, clampNumber(e.attackCooldown, 0, 99, 0)),
          windup: Math.max(0, clampNumber(e.windup, 0, 99, 0)),
          x: clampNumber(e.x, -999, 999, 0),
          z: clampNumber(e.z, -999, 999, 0),
          alive: e.alive !== false,
        };
      });
  }

  if (Array.isArray(input.heldOrbs)) {
    const cap = GLOBAL.MAX_ORB_HELD + resolveModifiers(base).orbSlotBonus;
    base.heldOrbs = input.heldOrbs
      .filter((o): o is string => typeof o === 'string' && !!getOrbDef(o))
      .slice(0, cap);
  }

  if (Array.isArray(input.orbs)) {
    base.orbs = input.orbs
      .filter((o): o is OrbDrop => !!o && typeof o === 'object' && typeof (o as OrbDrop).orbId === 'string' && !!getOrbDef((o as OrbDrop).orbId))
      .slice(0, GLOBAL.MAX_ENTITY_COUNT)
      .map((o) => ({
        id: String(o.id),
        orbId: o.orbId,
        x: clampNumber(o.x, -999, 999, 0),
        z: clampNumber(o.z, -999, 999, 0),
        ttl: Math.max(0, clampNumber(o.ttl, 0, MELEE.ORB_TTL, MELEE.ORB_TTL)),
      }));
  }

  if (Array.isArray(input.clones)) {
    base.clones = input.clones
      .filter((c): c is NonNullable<GameState['clones'][number]> => !!c && typeof c === 'object')
      .slice(0, GLOBAL.MAX_CLONE_COUNT)
      .map((c) => ({
        id: String(c.id),
        life: Math.max(0, clampNumber(c.life, 0, 99, 0)),
        hp: Math.max(0, clampNumber(c.hp, 0, 99, 1)),
        x: clampNumber(c.x, -999, 999, 0),
        z: clampNumber(c.z, -999, 999, 0),
        facing: clampNumber(c.facing, -Math.PI * 2, Math.PI * 2, 0),
        attackTimer: Math.max(0, clampNumber(c.attackTimer, 0, 99, 0)),
        damageScale: clampNumber(c.damageScale, 0, 99, 1),
      }));
  }

  if (Array.isArray(input.pips)) {
    base.pips = input.pips
      .filter(
        (p): p is NonNullable<GameState['pips'][number]> =>
          !!p &&
          typeof p === 'object' &&
          PIP_PREFABS.some((prefab) => prefab.id === String((p as PipSlot).prefabId)),
      )
      .slice(0, GLOBAL.MAX_PIP_SLOTS)
      .map((p) => ({
        id: String(p.id ?? `pip_${p.slot}`),
        slot: clampNumber(p.slot, 0, GLOBAL.MAX_PIP_SLOTS - 1, 0),
        prefabId: String(p.prefabId),
        label: String(p.label),
        life: Math.max(0, clampNumber(p.life, 0, 99, 0)),
        x: clampNumber(p.x, -999, 999, 0),
        z: clampNumber(p.z, -999, 999, 0),
      }));
  }

  base.kills = Math.max(0, clampNumber(input.kills, 0, 99999, 0));
  base.timeElapsed = Math.max(0, clampNumber(input.timeElapsed, 0, 99999, 0));

  if (input.stats && typeof input.stats === 'object' && !Array.isArray(input.stats)) {
    base.stats = {
      critHits: Math.max(0, clampNumber(input.stats.critHits, 0, 99999, 0)),
      maxCombo: Math.max(0, clampNumber(input.stats.maxCombo, 0, 99, 0)),
      perfectDodges: Math.max(0, clampNumber(input.stats.perfectDodges, 0, 99999, 0)),
      orbsCast: Math.max(0, clampNumber(input.stats.orbsCast, 0, 99999, 0)),
      clonesSummoned: Math.max(0, clampNumber(input.stats.clonesSummoned, 0, 99999, 0)),
    };
  }
  return base;
}

/**
 * 數值夾取守門：非數字、NaN、Infinity 一律回預設；合法值夾在 [min, max]。
 * 純函式，供存讀檔收斂與測試。
 */
export function clampNumber(v: unknown, min: number, max: number, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.min(max, Math.max(min, v));
}
