import {
  ABILITIES,
  BOSS_COMBAT,
  BOSS_PHASES,
  COMBO_TIERS,
  DIFFICULTY,
  DIFFICULTY_META,
  DIRECTOR_ORDERS,
  GLOBAL,
  HEAT_EVENTS,
  HEAT_TIERS,
  MATERIAL_MATRIX,
  MUTATOR_DEFS,
  SHOP_ITEMS,
  MELEE,
  ORB_CATALOG,
  PLAYER,
  RELIC_CATALOG,
  ULTIMATE,
  SLOWMO,
} from './constants';
import type {DifficultyId} from './constants';
import {ENEMY_CATALOG, STAGE_PROPS_BY_STAGE} from './catalog';
import {STAGE_CATALOG, stageAt} from './stages';
import {applyPlugin, pluginDef, resolveCombatModifiers, resolveSynergies, resolveModifiers, rollPluginChoices} from './plugins';
import type {
  AbilityId,
  DirectorOrderKind,
  DirectorOrderState,
  EnemyKind,
  EnemyState,
  GameState,
  MaterialKind,
  LunchboxDrop,
  MutatorId,
  OrbDrop,
  PlayerState,
  PipSlot,
  ProjectileKind,
  ProjectileState,
  RelicId,
  RunStatsV4,
  RunStatsV5,
  RunStatsV6,
  ScissorsStance,
  ShopItemId,
  StagePropKind,
  StagePropState,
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

const VALID_PROP_KINDS: ReadonlySet<StagePropKind> = new Set(['foam_pig', 'barrel', 'spotlight', 'boom_mic', 'film_crane', 'imax_projector', 'dolby_console']);
const VALID_PROJ_KINDS: ReadonlySet<ProjectileKind> = new Set(['sniper', 'pellet', 'bossBlade', 'fireball', 'dronePulse', 'sonicWave', 'imaxBeam', 'subwooferRing', 'strobeBolt']);
const VALID_STANCES: ReadonlySet<ScissorsStance> = new Set(['montage', 'longTake', 'pyroCut', 'atmosSync']);
const VALID_MUTATORS: ReadonlySet<MutatorId> = new Set(['oneTake', 'bulletHell', 'tightReel', 'glassStar']);
const VALID_SHOP_ITEMS: ReadonlySet<ShopItemId> = new Set(['lunchbox', 'rareOrb', 'sharpen', 'rerollPack', 'ultBattery', 'relicBox', 'atmosTuning']);
const VALID_RELICS: ReadonlySet<RelicId> = new Set(['golden_clapper', 'silver_reel', 'stunt_vest', 'anamorphic_lens', 'vintage_mic', 'director_chair', 'imax_prism', 'wire_harness', 'dolby_badge', 'color_wheel']);
const VALID_ORDER_KINDS: ReadonlySet<DirectorOrderKind> = new Set(['combo_12', 'cut_bullets_2', 'use_prop_1', 'cast_orbs_2', 'kills_3', 'perfect_dodge_2']);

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

let pipSeq = 0;
function nextPipId(): string {
  pipSeq += 1;
  return `pip_${pipSeq}`;
}

let projSeq = 0;
function nextProjectileId(): string {
  projSeq += 1;
  return `proj_${projSeq}`;
}

let propSeq = 0;
function nextPropId(): string {
  propSeq += 1;
  return `prop_${propSeq}`;
}

let lunchSeq = 0;
function nextLunchboxId(): string {
  lunchSeq += 1;
  return `lunch_${lunchSeq}`;
}

/** 能力冷卻剩餘秒數預設值（初始就緒；冷卻秒數定義於 constants ABILITIES）。 */
function defaultCooldowns(): Record<AbilityId, number> {
  return {jumpCut: 0, clone: 0, pip: 0, desync: 0, frameSlow: 0};
}

function defaultStats() {
  return {
    critHits: 0,
    maxCombo: 0,
    perfectDodges: 0,
    orbsCast: 0,
    clonesSummoned: 0,
  };
}

function defaultV2Stats() {
  return {
    bulletsCut: 0,
    chainReactions: 0,
    propsUsed: 0,
    bossBreaks: 0,
    endlessLoops: 0,
    damageTakenCount: 0,
  };
}

function defaultV4Stats(): RunStatsV4 {
  return {
    ultimatesCast: 0,
    bulletsReflected: 0,
    lasersFired: 0,
    cranesTriggered: 0,
    shieldBlocked: 0,
    relicsCollected: 0,
  };
}

function defaultV5Stats(): RunStatsV5 {
  return {
    ordersCompleted: 0,
    imaxFlaresCast: 0,
    cutReelsCast: 0,
    projectorsTriggered: 0,
  };
}

function defaultV6Stats(): RunStatsV6 {
  return {
    atmosSurges: 0,
    atmosBassCast: 0,
    colorGradesCast: 0,
    consolesTriggered: 0,
  };
}

function orderMetricValue(state: GameState, kind: DirectorOrderKind): number {
  switch (kind) {
    case 'combo_12':
      return state.player.combo;
    case 'cut_bullets_2':
      return state.v2Stats.bulletsCut;
    case 'use_prop_1':
      return state.v2Stats.propsUsed;
    case 'cast_orbs_2':
      return state.stats.orbsCast;
    case 'kills_3':
      return state.kills;
    case 'perfect_dodge_2':
      return state.stats.perfectDodges;
  }
}

/** v0.5.0 指派一道新的片場即時導演指令。 */
export function rollDirectorOrder(state: GameState, rng: () => number = Math.random): DirectorOrderState {
  const prevKind = state.directorOrder?.kind;
  const pool = DIRECTOR_ORDERS.filter((o) => o.kind !== prevKind);
  const chosen = pool[Math.floor(rng() * pool.length) % pool.length] ?? DIRECTOR_ORDERS[0];
  const baseline = chosen.kind === 'combo_12' ? 0 : orderMetricValue(state, chosen.kind);
  const order: DirectorOrderState = {
    kind: chosen.kind,
    label: chosen.label,
    target: chosen.target,
    baseline,
    progress: chosen.kind === 'combo_12' ? Math.min(chosen.target, state.player.combo) : 0,
    completed: false,
  };
  state.directorOrder = order;
  return order;
}

/** v0.5.0 同步即時導演指令進度；達成瞬間發放獎勵並回傳 true。 */
export function syncDirectorOrderProgress(state: GameState): boolean {
  const order = state.directorOrder;
  if (!order || order.completed || state.result !== 'playing') return false;
  const current = orderMetricValue(state, order.kind);
  const delta = order.kind === 'combo_12' ? current : Math.max(0, current - order.baseline);
  order.progress = Math.min(order.target, Math.max(order.progress, delta));
  if (order.progress >= order.target) {
    order.completed = true;
    state.v5Stats.ordersCompleted += 1;
    applyHeat(state, HEAT_EVENTS.ORDER_COMPLETE);
    addUltimateCharge(state, 22);
    state.player.shield = Math.min(80, state.player.shield + 15);
    gainReel(state, 20);
    return true;
  }
  return false;
}

function defaultV3Stats() {
  return {
    lunchboxesPicked: 0,
    shopPurchases: 0,
    thunderChains: 0,
    rewindsCast: 0,
    bossRushClears: 0,
  };
}

/** 依難度與無盡輪次倍率生成敵人（§4.7 hp 倍率；傷害倍率於受擊計算時套用）。 */
export function spawnEnemy(
  kind: EnemyKind,
  difficulty: keyof typeof DIFFICULTY,
  x: number,
  z: number,
  endlessLoop = 0,
  hpMult = 1,
): EnemyState {
  const def = ENEMY_CATALOG[kind];
  const diff = DIFFICULTY[difficulty];
  const loopScale = 1 + Math.max(0, endlessLoop) * 0.35;
  const maxHp = Math.round(def.baseHp * diff.hp * loopScale * hpMult);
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
    stagger: kind === 'boss' ? 0 : undefined,
    staggered: kind === 'boss' ? 0 : undefined,
    summonedPhase: kind === 'boss' ? 1 : undefined,
  };
}

/** 生成指定節點的片場互動道具。 */
function spawnPropsForStage(stageId: string): StagePropState[] {
  const list = STAGE_PROPS_BY_STAGE[stageId] ?? STAGE_PROPS_BY_STAGE['act1-1'] ?? [];
  return list.map((p) => ({
    id: nextPropId(),
    kind: p.kind,
    label: p.label,
    x: p.x,
    z: p.z,
    used: false,
    cooldown: 0,
  }));
}

/** 初始玩家狀態（§4.1）。 */
function initialPlayer(seed: number): PlayerState {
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
    ultimateGauge: 0,
    shield: 0,
    sinceDamageSec: 0,
  };
}

/** 載入指定節點波次敵人到狀態。 */
function spawnWave(state: GameState, stageIndex: number, wave: number): void {
  const stage = stageAt(stageIndex);
  const spawns = stage.waves[wave] ?? [];
  const hpMult = state.mutators?.includes('oneTake') ? 1.35 : 1;
  for (const s of spawns) {
    state.enemies.push(spawnEnemy(s.kind, state.difficulty, s.x, s.z, state.endlessLoop, hpMult));
  }
}

export interface RunInitOptions {
  stance?: ScissorsStance;
  mutators?: MutatorId[];
  bossRush?: boolean;
}

/** 建立單局初始狀態（預設 1-1 後巷，v0.3.0 支援三大架式、拍攝契約與武指連戰 Boss Rush）。 */
export function createInitialGameState(
  seed: number,
  difficulty: keyof typeof DIFFICULTY = 'editor',
  opts?: RunInitOptions,
): GameState {
  const stance: ScissorsStance = opts?.stance && VALID_STANCES.has(opts.stance) ? opts.stance : 'montage';
  const mutators: MutatorId[] = Array.isArray(opts?.mutators)
    ? [...new Set(opts.mutators.filter((m) => VALID_MUTATORS.has(m)))]
    : [];
  const bossRush = Boolean(opts?.bossRush);
  const startStageIndex = bossRush ? STAGE_CATALOG.length - 1 : 0;
  const firstStage = stageAt(startStageIndex);
  const player = initialPlayer(seed);
  if (mutators.includes('tightReel')) {
    player.reel = Math.round(PLAYER.START_REEL * 0.5);
  }
  const state: GameState = {
    version: 6,
    difficulty,
    stance,
    mutators,
    bossRush,
    stageId: firstStage.id,
    stageIndex: startStageIndex,
    stageWave: 0,
    player,
    enemies: [],
    projectiles: [],
    stageProps: spawnPropsForStage(firstStage.id),
    lunchboxes: [],
    orbs: [],
    heldOrbs: stance === 'pyroCut' ? ['thunder'] : stance === 'atmosSync' ? ['atmos_bass'] : [],
    clones: [],
    pips: [],
    plugins: [],
    relics: [],
    directorOrder: null,
    pendingChoices: [],
    rerollsLeft: ABILITIES.REROLL_MAX_PER_CHOICE,
    shopPurchased: [],
    permanentAtkBonus: 0,
    endlessLoop: 0,
    result: 'playing',
    kills: 0,
    timeElapsed: 0,
    heatTier: 'C',
    bossPhase: bossRush ? 1 : 0,
    boxOffice: 0,
    stats: defaultStats(),
    v2Stats: defaultV2Stats(),
    v3Stats: defaultV3Stats(),
    v4Stats: defaultV4Stats(),
    v5Stats: defaultV5Stats(),
    v6Stats: defaultV6Stats(),
    seed,
  };
  if (mutators.includes('glassStar')) {
    state.player.hp = maxHp(state);
  }
  if (bossRush) {
    const hpMult = mutators.includes('oneTake') ? 1.35 : 1;
    state.enemies.push(
      spawnEnemy('boss', difficulty, 0, -6.2, 0, hpMult),
      spawnEnemy('pyro', difficulty, -4.0, -4.5, 0, hpMult),
      spawnEnemy('director_drone', difficulty, 4.0, -4.5, 0, hpMult),
      spawnEnemy('sheriff', difficulty, 0, -3.6, 0, hpMult),
    );
    state.player.heat = 400;
  } else {
    spawnWave(state, startStageIndex, 0);
  }
  rollDirectorOrder(state, seededRandom(seed ^ 0x5f3759df));
  return state;
}

/** 玩家上限 HP（基礎 + 插件加成，脆皮大明星契約套用 0.75x）。 */
export function maxHp(state: GameState): number {
  const raw = PLAYER.MAX_HP + resolveCombatModifiers(state).maxHpBonus;
  return state.mutators?.includes('glassStar') ? Math.max(40, Math.round(raw * 0.75)) : raw;
}

/** 連擊保留窗口（長鏡頭連斬架式延長 +1.2s）。 */
export function comboWindow(state: GameState): number {
  return MELEE.COMBO_WINDOW + (state.stance === 'longTake' ? 1.2 : 0);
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
/** 玩家最大 Reel 上限（純銀片盤遺物 +30）。 */
export function maxReel(state: GameState): number {
  return PLAYER.MAX_REEL + (state.relics?.includes('silver_reel') ? 30 : 0);
}

export function gainReel(state: GameState, amount: number): void {
  state.player.reel = Math.min(maxReel(state), Math.max(0, state.player.reel + amount));
}

/** v0.4.0 增加「導演終極一刀」充能值（套用金像獎流與插件充能倍率）。 */
export function addUltimateCharge(state: GameState, baseAmount: number): void {
  if (baseAmount <= 0) return;
  const mods = resolveCombatModifiers(state);
  const gain = baseAmount * (1 + mods.ultChargeBonus);
  state.player.ultimateGauge = Math.min(ULTIMATE.MAX_GAUGE, state.player.ultimateGauge + gain);
}

/** v0.4.0 頒發 1 件未持有的金像獎膠片遺物（若已全收集則改贈 +400 熱度與回滿血）。 */
export function grantRandomRelic(state: GameState, rng: () => number = Math.random): RelicId | null {
  const allIds = Object.keys(RELIC_CATALOG) as RelicId[];
  const unowned = allIds.filter((id) => !state.relics.includes(id));
  if (unowned.length === 0) {
    applyHeat(state, 400);
    state.player.hp = maxHp(state);
    return null;
  }
  const picked = unowned[Math.floor(rng() * unowned.length) % unowned.length];
  state.relics.push(picked);
  state.v4Stats.relicsCollected += 1;
  if (picked === 'golden_clapper') {
    applyHeat(state, 250);
  } else if (picked === 'silver_reel') {
    gainReel(state, 30);
  } else if (picked === 'stunt_vest') {
    state.player.shield += 25;
  }
  return picked;
}

export interface UltimateResult {
  ok: boolean;
  affected: number;
  bulletsCut: number;
  bossBroken: boolean;
}

/** v0.4.0 施放「導演終極一刀」：全屏刪彈 + 8.5m 範圍重創 + 凍結 + 易碎 + Boss 破防 + 回血 + 1.5s 無敵。 */
export function triggerDirectorCut(state: GameState): UltimateResult {
  if (state.player.ultimateGauge < ULTIMATE.MAX_GAUGE || isGameOver(state)) {
    return {ok: false, affected: 0, bulletsCut: 0, bossBroken: false};
  }
  state.player.ultimateGauge = 0;
  state.player.invuln = Math.max(state.player.invuln, ULTIMATE.INVULN);
  state.player.hp = Math.min(maxHp(state), state.player.hp + ULTIMATE.HEAL);
  state.v4Stats.ultimatesCast += 1;

  const bulletsCut = state.projectiles.length;
  if (bulletsCut > 0) {
    state.projectiles = [];
    state.v2Stats.bulletsCut += bulletsCut;
    gainReel(state, bulletsCut * ULTIMATE.BULLET_REEL_REFUND);
  }

  const mods = resolveCombatModifiers(state);
  const syns = resolveSynergies(state);
  const imaxTier = syns.find((s) => s.id === 'imax')?.tier ?? 0;
  const coloristTier = syns.find((s) => s.id === 'colorist')?.tier ?? 0;
  const hasPrism = state.relics?.includes('imax_prism') ?? false;
  const hasColorWheel = state.relics?.includes('color_wheel') ?? false;
  const radius = ULTIMATE.RADIUS * (1 + mods.aoeScaleBonus) + (imaxTier >= 3 ? 2.0 : 0);
  const ultMult = (imaxTier >= 3 ? 1.45 : 1) * (hasPrism ? 1.25 : 1) * (coloristTier >= 3 ? 1.25 : 1) * (hasColorWheel ? 1.15 : 1);
  const baseDmg = Math.round(ULTIMATE.DAMAGE * mods.attackBonus * ultMult);
  let affected = 0;
  let bossBroken = false;

  for (const e of state.enemies) {
    if (!e.alive) continue;
    const dist = Math.hypot(e.x - state.player.x, e.z - state.player.z);
    if (dist <= radius) {
      e.frozen = Math.max(e.frozen, ULTIMATE.FREEZE + mods.freezeBonus);
      e.fragile = Math.max(e.fragile, ULTIMATE.FRAGILE + (hasPrism ? 1.5 : 0));
      if (e.kind === 'boss') {
        e.stagger = (e.stagger ?? 0) + ULTIMATE.BOSS_STAGGER;
      }
      const res = damageEnemy(state, e.id, baseDmg, {tag: '切割', crit: true, critMultiplier: mods.critMultiplier, difficulty: state.difficulty});
      if (res.bossBroken) bossBroken = true;
      affected += 1;
    }
  }

  const goldenTier = resolveSynergies(state).find((s) => s.id === 'golden')?.tier ?? 0;
  if (goldenTier >= 3) {
    state.player.abilityCooldowns.jumpCut = 0;
    state.player.abilityCooldowns.clone = 0;
    state.player.abilityCooldowns.pip = 0;
    state.player.abilityCooldowns.desync = 0;
    state.player.abilityCooldowns.frameSlow = 0;
    gainReel(state, 40);
  }

  applyHeat(state, HEAT_EVENTS.ULTIMATE_CAST);
  return {ok: true, affected, bulletsCut, bossBroken};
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
 * 跳剪（§3.1.1 / §4.2，v0.2.0 強化「跳剪刪子彈」）：
 * 消耗 Reel、進入冷卻（受插件減冷卻修正）、附帶無敵幀，
 * 並剪除半徑內所有敵方遠程彈道，每顆返還 Reel 與 +100 熱度！
 */
export interface JumpCutResult {
  ok: boolean;
  bulletsCut: number;
  cutPositions: Array<{x: number; z: number}>;
}

export function tryJumpCutDetailed(state: GameState): JumpCutResult {
  if (state.player.abilityCooldowns.jumpCut > 0) return {ok: false, bulletsCut: 0, cutPositions: []};
  if (!spendReel(state, ABILITIES.JUMP_CUT.reelCost)) return {ok: false, bulletsCut: 0, cutPositions: []};
  const mod = resolveCombatModifiers(state);
  const cd = Math.max(0.15, ABILITIES.JUMP_CUT.cooldown * (1 - mod.jumpCutCdCut));
  setCooldown(state, 'jumpCut', cd);
  state.player.invuln = Math.max(state.player.invuln, 0.35);
  state.stats.perfectDodges += 1;
  applyHeat(state, HEAT_EVENTS.PERFECT_DODGE);

  // 跳剪刪子彈：清除半徑內敵方彈道
  const cutPositions: Array<{x: number; z: number}> = [];
  const kept: ProjectileState[] = [];
  for (const p of state.projectiles) {
    const dist = Math.hypot(p.x - state.player.x, p.z - state.player.z);
    if (dist <= ABILITIES.JUMP_CUT.bulletClearRadius) {
      cutPositions.push({x: p.x, z: p.z});
    } else {
      kept.push(p);
    }
  }
  state.projectiles = kept;

  const bulletsCut = cutPositions.length;
  if (bulletsCut > 0) {
    state.v2Stats.bulletsCut += bulletsCut;
    gainReel(state, bulletsCut * ABILITIES.JUMP_CUT.bulletReelRefund);
    addUltimateCharge(state, bulletsCut * ULTIMATE.CHARGE_BULLET_CUT);
    applyHeat(state, bulletsCut * HEAT_EVENTS.JUMP_CUT_BULLET);
    // 剪掉 Boss 的飛刃時額外累積 Boss NG 破防值
    const boss = state.enemies.find((e) => e.alive && e.kind === 'boss');
    if (boss && (boss.staggered ?? 0) <= 0) {
      addBossStagger(state, boss, bulletsCut * 18);
    }
    if (state.relics?.includes('wire_harness')) {
      state.player.shield = Math.min(80, state.player.shield + 10);
      addUltimateCharge(state, 8);
    }
    const wireTier = resolveSynergies(state).find((syn) => syn.id === 'wire')?.tier ?? 0;
    if (wireTier >= 3) {
      state.player.shield = Math.min(80, state.player.shield + 15);
    }
  }
  return {ok: true, bulletsCut, cutPositions};
}

/** 保持向後相容的布林版本跳剪函式。 */
export function tryJumpCut(state: GameState): boolean {
  return tryJumpCutDetailed(state).ok;
}

/**
 * v0.2.0 衝刺接線：給予 PLAYER.DASH_INVULN 無敵幀，若貼身閃過子彈或前搖攻擊則觸發「完美閃避」。
 */
export function triggerDash(state: GameState): {perfectDodge: boolean} {
  state.player.invuln = Math.max(state.player.invuln, PLAYER.DASH_INVULN);
  const wireTierForCd = resolveSynergies(state).find((syn) => syn.id === 'wire')?.tier ?? 0;
  const cdScale = (wireTierForCd >= 2 ? 0.75 : 1) * (state.stance === 'montage' ? 0.85 : 1);
  state.player.dashCooldown = Number(((PLAYER.DASH_DURATION + 0.4) * cdScale).toFixed(3));

  const nearBullet = state.projectiles.some(
    (p) => Math.hypot(p.x - state.player.x, p.z - state.player.z) <= 2.8,
  );
  const nearThreat = state.enemies.some(
    (e) =>
      e.alive &&
      Math.hypot(e.x - state.player.x, e.z - state.player.z) <= 2.8 &&
      (e.windup > 0 || e.attackCooldown <= 0.25),
  );
  if (nearBullet || nearThreat) {
    state.stats.perfectDodges += 1;
    applyHeat(state, HEAT_EVENTS.PERFECT_DODGE);
    gainReel(state, 12);
    addUltimateCharge(state, ULTIMATE.CHARGE_DODGE);
    if (state.relics?.includes('wire_harness')) {
      state.player.shield = Math.min(80, state.player.shield + 10);
      addUltimateCharge(state, 8);
    }
    const wireTier = resolveSynergies(state).find((syn) => syn.id === 'wire')?.tier ?? 0;
    if (wireTier >= 3) {
      state.player.shield = Math.min(80, state.player.shield + 15);
    }
    return {perfectDodge: true};
  }
  return {perfectDodge: false};
}

/** 嘗試抓取一顆場上音效球至持有欄（§5.2 持有上限）。 */
export function grabOrb(state: GameState, dropId: string): boolean {
  const drop = state.orbs.find((o) => o.id === dropId);
  if (!drop || drop.ttl <= 0) return false;
  const slotCap = GLOBAL.MAX_ORB_HELD + resolveCombatModifiers(state).orbSlotBonus;
  if (state.heldOrbs.length >= slotCap) return false;
  if (!spendReel(state, ABILITIES.ORB_GRAB.reelCost)) return false;
  state.heldOrbs.push(drop.orbId);
  state.orbs = state.orbs.filter((o) => o.id !== dropId);
  return true;
}

/** 累積 Boss NG 破防槽；滿值時進入 NG 破防狀態。 */
function addBossStagger(state: GameState, boss: EnemyState, amount: number): boolean {
  if (boss.kind !== 'boss' || !boss.alive || (boss.staggered ?? 0) > 0) return false;
  const next = (boss.stagger ?? 0) + amount;
  if (next >= BOSS_COMBAT.STAGGER_MAX) {
    boss.stagger = 0;
    boss.staggered = BOSS_COMBAT.STAGGER_DURATION;
    boss.windup = 0;
    state.v2Stats.bossBreaks += 1;
    applyHeat(state, HEAT_EVENTS.BOSS_BREAK);
    return true;
  }
  boss.stagger = next;
  return false;
}

/** 對敵人造成傷害並處理死亡；回傳是否擊殺。 */
export function damageEnemy(
  state: GameState,
  enemyId: string,
  base: number,
  opts: {tag?: string; crit?: boolean; attackBonus?: number; critMultiplier?: number; difficulty: keyof typeof DIFFICULTY},
): {killed: boolean; damage: number; crit: boolean; bossBroken?: boolean} {
  const enemy = state.enemies.find((e) => e.id === enemyId);
  if (!enemy || !enemy.alive) return {killed: false, damage: 0, crit: false};

  // 鐵盾正面減傷（40%）；易碎狀態穿透減免。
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

  const fragileMult = enemy.fragile > 0 ? 1.5 : 1;
  const staggerMult = enemy.kind === 'boss' && (enemy.staggered ?? 0) > 0 ? BOSS_COMBAT.STAGGER_DAMAGE_MULT : 1;
  const finalDamage = Math.max(1, Math.round(damage * (1 - defenseCut) * fragileMult * staggerMult));
  enemy.hp = Math.max(0, enemy.hp - finalDamage);

  let bossBroken = false;
  if (enemy.kind === 'boss' && enemy.hp > 0) {
    const staggerGain = (crit ? 10 : 5) + (opts.tag === '爆炸' || opts.tag === '衝擊' ? 14 : 0);
    bossBroken = addBossStagger(state, enemy, staggerGain);
  }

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
    // 擊殺吸血插件
    const mod = resolveCombatModifiers(state);
    if (mod.lifestealOnKill > 0) {
      state.player.hp = Math.min(maxHp(state), state.player.hp + mod.lifestealOnKill);
    }
    rollOrbDrop(state, enemy, Math.random);
    addUltimateCharge(state, ULTIMATE.CHARGE_KILL);
    if ((enemy.kind === 'heavy' || enemy.kind === 'sheriff' || enemy.kind === 'pyro' || enemy.kind === 'director_drone' || enemy.kind === 'stunt_car' || enemy.kind === 'sound_engineer' || enemy.kind === 'boss') && Math.random() < 0.35 && state.lunchboxes.length < 4) {
      state.lunchboxes.push({id: nextLunchboxId(), x: enemy.x, z: enemy.z, ttl: MELEE.LUNCHBOX_TTL, hpHeal: 25, reelHeal: 20});
    }
    return {killed: true, damage: finalDamage, crit, bossBroken};
  }
  return {killed: false, damage: finalDamage, crit, bossBroken};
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
  bossBroken?: boolean;
  combo: number;
  targets: number;
}

/**
 * 普攻三段判定：取面前命中錐內最近的活敵人，套用連擊加成、插件修正與材質反應。
 */
export function performBasicAttack(
  state: GameState,
  sequence: 0 | 1 | 2,
  rng: () => number = Math.random,
): AttackResult {
  const mod = resolveCombatModifiers(state);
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
  const lowHpMult = state.player.hp <= maxHp(state) * 0.4 ? 1 + mod.lowHpAttackBonus : 1;
  const res = damageEnemy(state, target.id, attackDamage(sequence), {
    tag: '切割',
    crit,
    attackBonus: mod.attackBonus * lowHpMult * (1 + tier.damageBonus),
    critMultiplier: mod.critMultiplier,
    difficulty: state.difficulty,
  });

  if (res.damage > 0) {
    state.player.combo = Math.min(99, state.player.combo + 1);
    state.player.comboTimer = comboWindow(state);
    state.stats.maxCombo = Math.max(state.stats.maxCombo, state.player.combo);
    const reelMult = state.mutators?.includes('tightReel') ? 2 : 1;
    gainReel(state, Math.round((PLAYER.ATTACK_REEL_REGEN * (1 + tier.reelBonus) + mod.reelRegen) * reelMult));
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
    bossBroken: res.bossBroken,
    combo: state.player.combo,
    targets: candidates.length,
  };
}

/** 玩家受擊：無敵幀內免傷，累加受擊熱度懲罰；扣完血進入敗北結算。 */
export function damagePlayer(state: GameState, raw: number): {damaged: boolean; hp: number; amount: number; shieldAbsorbed?: number} {
  if (state.player.invuln > 0 || isGameOver(state)) return {damaged: false, hp: state.player.hp, amount: 0, shieldAbsorbed: 0};
  const mod = resolveCombatModifiers(state);
  let final = Math.max(1, Math.round(raw * (1 - mod.damageTaken)));
  let shieldAbsorbed = 0;
  if (state.player.shield > 0) {
    shieldAbsorbed = Math.min(state.player.shield, final);
    state.player.shield -= shieldAbsorbed;
    final -= shieldAbsorbed;
    state.v4Stats.shieldBlocked += shieldAbsorbed;
  }
  state.player.sinceDamageSec = 0;
  state.player.invuln = PLAYER.HIT_INVULN;
  if (final > 0) {
    state.player.hp = Math.max(0, state.player.hp - final);
    state.v2Stats.damageTakenCount += 1;
    applyHeat(state, HEAT_EVENTS.TAKE_DAMAGE);
    if (state.player.hp <= 0) {
      state.result = 'defeated';
      evaluateRun(state);
    }
  }
  return {damaged: final > 0, hp: state.player.hp, amount: final, shieldAbsorbed};
}

/** 撿起身邊最近的音效球（吸附半徑內，受持有上限與 Reel 成本約束）。 */
export function tryPickupOrb(state: GameState, radius: number = MELEE.PICKUP_RADIUS): boolean {
  const slotCap = GLOBAL.MAX_ORB_HELD + resolveCombatModifiers(state).orbSlotBonus;
  if (state.heldOrbs.length >= slotCap) return false;
  if (state.player.reel < ABILITIES.ORB_GRAB.reelCost) return false;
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

/** v0.3.0 自動拾取身邊的港式片場盒飯（回復 HP 與 Reel）。 */
export function tryPickupLunchbox(state: GameState, radius: number = MELEE.PICKUP_RADIUS): LunchboxDrop | null {
  for (let i = 0; i < state.lunchboxes.length; i++) {
    const box = state.lunchboxes[i];
    if (Math.hypot(box.x - state.player.x, box.z - state.player.z) <= radius) {
      state.lunchboxes.splice(i, 1);
      state.player.hp = Math.min(maxHp(state), state.player.hp + box.hpHeal);
      gainReel(state, box.reelHeal);
      state.v3Stats.lunchboxesPicked += 1;
      return box;
    }
  }
  return null;
}

/**
 * 投放持有音效球（§5.1，v0.2.0 新增核爆球對金屬與油桶連鎖引爆）：
 * 成功生效後消耗該槽位。回傳受影響敵人數。
 */
export function useOrb(state: GameState, slot: number, autoTarget = false): number {
  const orbId = state.heldOrbs[slot];
  const def = getOrbDef(orbId);
  if (!def) return 0;

  const mod = resolveCombatModifiers(state);
  let affected = 0;
  let chainTriggered = false;

  for (const enemy of state.enemies) {
    if (!enemy.alive || !orbCovers(state, enemy, def, autoTarget)) continue;
    switch (def.id) {
      case 'brake':
        enemy.frozen = Math.max(enemy.frozen, def.duration + mod.freezeBonus);
        if (enemy.kind === 'boss') addBossStagger(state, enemy, 18);
        affected += 1;
        break;
      case 'glass':
        enemy.fragile = Math.max(enemy.fragile, def.duration || 6);
        if (enemy.kind === 'boss') addBossStagger(state, enemy, 15);
        affected += 1;
        break;
      case 'laugh':
        enemy.frozen = Math.max(enemy.frozen, def.duration + mod.freezeBonus);
        enemy.fragile = Math.max(enemy.fragile, def.duration);
        affected += 1;
        break;
      case 'mute':
        enemy.silenced = Math.max(enemy.silenced, def.duration);
        if (enemy.kind === 'boss') addBossStagger(state, enemy, 20);
        affected += 1;
        break;
      case 'shotgun':
      case 'nuke':
      case 'thunder': {
        if (def.id === 'thunder' && affected >= 4) break;
        const tag = def.id === 'nuke' ? '爆炸' : def.id === 'thunder' ? '電擊' : '貫穿';
        const res = damageEnemy(state, enemy.id, def.damage, {
          tag,
          attackBonus: 1 + mod.pipDamageBonus * 0.5,
          difficulty: state.difficulty,
        });
        if (res.damage > 0) {
          affected += 1;
          applyHeat(state, HEAT_EVENTS.ORB_HIT);
          if (def.id === 'nuke' && enemy.material === '金屬') {
            chainTriggered = true;
          }
          if (def.id === 'thunder') {
            chainTriggered = true;
          }
        }
        break;
      }
      case 'spotlight_beam': {
        enemy.fragile = Math.max(enemy.fragile, def.duration);
        const res = damageEnemy(state, enemy.id, def.damage, {
          tag: '電擊',
          attackBonus: 1 + mod.pipDamageBonus * 0.5,
          difficulty: state.difficulty,
        });
        if (res.damage > 0) {
          affected += 1;
          applyHeat(state, HEAT_EVENTS.ORB_HIT);
        }
        break;
      }
      case 'vinyl_scratch': {
        enemy.silenced = Math.max(enemy.silenced, def.duration);
        const res = damageEnemy(state, enemy.id, def.damage, {
          tag: '爆炸',
          attackBonus: 1 + mod.pipDamageBonus * 0.5,
          difficulty: state.difficulty,
        });
        if (res.damage > 0) affected += 1;
        break;
      }
      case 'rewind': {
        // 磁帶倒帶：拉近目標、定身並造成輕微傷害
        enemy.x = enemy.x * 0.55 + state.player.x * 0.45;
        enemy.z = enemy.z * 0.55 + state.player.z * 0.45;
        enemy.frozen = Math.max(enemy.frozen, def.duration + mod.freezeBonus);
        damageEnemy(state, enemy.id, def.damage, {tag: '鈍擊', attackBonus: 1 + mod.pipDamageBonus * 0.4, difficulty: state.difficulty});
        if (enemy.kind === 'boss') addBossStagger(state, enemy, 20);
        affected += 1;
        break;
      }
      case 'imax_flare': {
        enemy.silenced = Math.max(enemy.silenced, def.duration);
        enemy.fragile = Math.max(enemy.fragile, 3.0 + (state.relics?.includes('imax_prism') ? 1.5 : 0));
        if (enemy.kind === 'boss') addBossStagger(state, enemy, 22);
        const res = damageEnemy(state, enemy.id, def.damage, {
          tag: '電擊',
          attackBonus: 1 + mod.pipDamageBonus * 0.5,
          difficulty: state.difficulty,
        });
        if (res.damage > 0) {
          affected += 1;
          applyHeat(state, HEAT_EVENTS.ORB_HIT);
        }
        break;
      }
      case 'cut_reel': {
        if (state.relics?.includes('imax_prism')) enemy.fragile = Math.max(enemy.fragile, 1.5);
        const res = damageEnemy(state, enemy.id, def.damage, {
          tag: '切割',
          attackBonus: 1 + mod.pipDamageBonus * 0.5,
          difficulty: state.difficulty,
        });
        if (res.damage > 0) {
          affected += 1;
          applyHeat(state, HEAT_EVENTS.ORB_HIT);
        }
        break;
      }
      case 'atmos_bass': {
        const dx = enemy.x - state.player.x;
        const dz = enemy.z - state.player.z;
        const d = Math.hypot(dx, dz) || 1;
        enemy.x = Math.max(-BOUND_X, Math.min(BOUND_X, enemy.x + (dx / d) * 2.2));
        enemy.z = Math.max(BOUND_Z_MIN, Math.min(BOUND_Z_MAX, enemy.z + (dz / d) * 2.2));
        enemy.silenced = Math.max(enemy.silenced, def.duration);
        enemy.frozen = Math.max(enemy.frozen, 1.4 + mod.freezeBonus * 0.5);
        if (enemy.kind === 'boss') addBossStagger(state, enemy, 28);
        const res = damageEnemy(state, enemy.id, def.damage, {
          tag: '鈍擊',
          attackBonus: 1 + mod.pipDamageBonus * 0.5,
          difficulty: state.difficulty,
        });
        if (res.damage > 0) {
          affected += 1;
          applyHeat(state, HEAT_EVENTS.ORB_HIT);
        }
        break;
      }
      case 'color_grade': {
        enemy.frozen = Math.max(enemy.frozen, 2.0 + mod.freezeBonus);
        enemy.fragile = Math.max(enemy.fragile, def.duration + (state.relics?.includes('color_wheel') ? 1.5 : 0));
        if (enemy.kind === 'boss') addBossStagger(state, enemy, 22);
        const res = damageEnemy(state, enemy.id, def.damage, {
          tag: '電擊',
          crit: true,
          critMultiplier: mod.critMultiplier,
          attackBonus: 1 + mod.pipDamageBonus * 0.5,
          difficulty: state.difficulty,
        });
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

  // v0.4.0 鎂光焦點雷射與黑膠刮盤反彈統計與反彈爆發
  // v0.6.0 杜比母帶共鳴（Atmos Surge）：連擊 >= 20 或全景同步姿態／atmos 3 件觸發
  const atmosTier = resolveSynergies(state).find((s) => s.id === 'atmos')?.tier ?? 0;
  if (state.player.combo >= 20 || state.stance === 'atmosSync' || atmosTier >= 3) {
    state.v6Stats.atmosSurges += 1;
    gainReel(state, (state.stance === 'atmosSync' ? 12 : 8) + (state.relics?.includes('dolby_badge') ? 4 : 0));
    addUltimateCharge(state, 10);
    if (atmosTier >= 3) {
      state.player.shield = Math.min(80, state.player.shield + 12);
    }
  }
  if (def.id === 'atmos_bass') {
    state.v6Stats.atmosBassCast += 1;
    const rad = def.radius * (1 + mod.aoeScaleBonus);
    const before = state.projectiles.length;
    state.projectiles = state.projectiles.filter((p) => Math.hypot(p.x - state.player.x, p.z - state.player.z) > rad);
    const cleared = before - state.projectiles.length;
    if (cleared > 0) {
      state.v2Stats.bulletsCut += cleared;
      gainReel(state, cleared * 4);
      affected = Math.max(affected, 1);
    }
  } else if (def.id === 'color_grade') {
    state.v6Stats.colorGradesCast += 1;
    state.player.slowmo = Math.max(state.player.slowmo, 1.4);
    addUltimateCharge(state, 12);
    if (affected === 0) affected = 1;
  } else if (def.id === 'imax_flare') {
    state.v5Stats.imaxFlaresCast += 1;
  } else if (def.id === 'cut_reel') {
    state.v5Stats.cutReelsCast += 1;
    state.player.hp = Math.min(maxHp(state), state.player.hp + 10);
    state.player.shield = Math.min(80, state.player.shield + 18);
    addUltimateCharge(state, 15);
  } else if (def.id === 'spotlight_beam') {
    state.v4Stats.lasersFired += 1;
  } else if (def.id === 'vinyl_scratch') {
    const rad = def.radius * (1 + mod.aoeScaleBonus);
    const kept: typeof state.projectiles = [];
    let reflected = 0;
    for (const proj of state.projectiles) {
      if (Math.hypot(proj.x - state.player.x, proj.z - state.player.z) <= rad) {
        reflected += 1;
      } else {
        kept.push(proj);
      }
    }
    state.projectiles = kept;
    if (reflected > 0) {
      state.v4Stats.bulletsReflected += reflected;
      gainReel(state, reflected * 6);
      const bonusDmg = reflected * 35;
      for (const e of state.enemies) {
        if (!e.alive) continue;
        if (Math.hypot(e.x - state.player.x, e.z - state.player.z) <= rad) {
          damageEnemy(state, e.id, bonusDmg, {tag: '爆炸', attackBonus: 1 + mod.pipDamageBonus * 0.5, difficulty: state.difficulty});
          affected = Math.max(affected, 1);
        }
      }
    }
  }

  // 核爆球連鎖引爆場上油桶與金屬目標
  if (def.id === 'nuke') {
    for (const prop of state.stageProps) {
      if (!prop.used && prop.kind === 'barrel' && Math.hypot(prop.x - state.player.x, prop.z - state.player.z) <= def.radius) {
        prop.used = true;
        chainTriggered = true;
        for (const e of state.enemies) {
          if (!e.alive) continue;
          if (Math.hypot(e.x - prop.x, e.z - prop.z) <= 4.5) {
            damageEnemy(state, e.id, 75, {tag: '爆炸', difficulty: state.difficulty});
            affected += 1;
          }
        }
      }
    }
    if (chainTriggered) {
      state.v2Stats.chainReactions += 1;
      applyHeat(state, HEAT_EVENTS.CHAIN_REACTION);
    }
  }

  if (def.id === 'thunder' && affected > 0) {
    state.v3Stats.thunderChains += 1;
  }
  if (def.id === 'rewind') {
    state.player.hp = Math.min(maxHp(state), state.player.hp + 15);
    state.v3Stats.rewindsCast += 1;
    if (affected === 0) affected = 1; // 即使周圍無敵人也可施放倒帶回血
  }
  if (affected > 0) {
    state.heldOrbs.splice(slot, 1);
    state.stats.orbsCast += 1;
  }
  return affected;
}

/**
 * 音畫不同步（§3.1.4）：音效球脫離節拍自動索敵最近目標，忽略朝向與扇形限制。
 */
export function useOrbDesync(state: GameState, slot: number): number {
  if (state.player.abilityCooldowns.desync > 0) return 0;
  const affected = useOrb(state, slot, true);
  if (affected > 0) setCooldown(state, 'desync', ABILITIES.ORB_GRAB.cooldown);
  return affected;
}

/** 影分身貼出（§3.1.2 複製貼上）：檢查 Reel／冷卻／上限，在玩家身邊生成分身。 */
export function tryClone(state: GameState): boolean {
  const mod = resolveCombatModifiers(state);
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

let pipPrefabCycle = 0;

/** 畫中畫：把前序素材拖入本場，生成衝出物件（近距離引爆／碰撞傷害）。 */
export function tryPip(state: GameState): boolean {
  if (state.player.abilityCooldowns.pip > 0) return false;
  if (state.pips.length >= GLOBAL.MAX_PIP_SLOTS) return false;
  if (!spendReel(state, ABILITIES.PIP.reelCost)) return false;
  setCooldown(state, 'pip', ABILITIES.PIP.cooldown);
  const prefab = PIP_PREFABS[pipPrefabCycle % PIP_PREFABS.length];
  pipPrefabCycle += 1;
  const fx = clampNumber(state.player.x + Math.sin(state.player.facing) * 1.6, -BOUND_X, BOUND_X, 0);
  const fz = clampNumber(state.player.z + Math.cos(state.player.facing) * 1.6, BOUND_Z_MIN, BOUND_Z_MAX, 0);
  const pip: PipSlot = {
    id: nextPipId(),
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
  const coloristTier = resolveSynergies(state).find((s) => s.id === 'colorist')?.tier ?? 0;
  const extraSlow = (state.relics?.includes('color_wheel') ? 1.0 : 0) + (coloristTier >= 2 ? 0.8 : 0);
  state.player.slowmo = Math.max(state.player.slowmo, SLOWMO.DURATION + extraSlow);
  if (state.relics?.includes('color_wheel') || coloristTier >= 2) {
    for (const e of state.enemies) {
      if (e.alive) e.fragile = Math.max(e.fragile, 2.5);
    }
  }
  setCooldown(state, 'frameSlow', 1.0);
  return true;
}

/** v0.2.0 尋找玩家附近可互動的片場道具。 */
export function findNearestProp(state: GameState, radius: number = MELEE.PROP_RADIUS): StagePropState | null {
  let nearest: StagePropState | null = null;
  let best = radius;
  for (const prop of state.stageProps) {
    if (prop.used || prop.cooldown > 0) continue;
    const d = Math.hypot(prop.x - state.player.x, prop.z - state.player.z);
    if (d <= best) {
      best = d;
      nearest = prop;
    }
  }
  return nearest;
}

/**
 * v0.2.0 觸發最近的片場互動道具：
 * - foam_pig（乳豬）：投向最近敵人，半徑 3.8m 暈眩 2.5s + 35 鈍擊傷
 * - barrel（油桶/氣罐）：半徑 4.5m 火焰爆炸 85 爆炸傷
 * - spotlight（聚光燈）：半徑 5.5m 強光致盲（靜音 3s + 易碎 4s）
 */
export function interactNearestProp(state: GameState): {
  triggered: boolean;
  prop: StagePropState | null;
  affected: number;
} {
  const prop = findNearestProp(state);
  if (!prop) return {triggered: false, prop: null, affected: 0};

  prop.used = true;
  state.v2Stats.propsUsed += 1;
  applyHeat(state, HEAT_EVENTS.PROP_TRIGGER);
  addUltimateCharge(state, ULTIMATE.CHARGE_PROP);

  let affected = 0;
  if (prop.kind === 'foam_pig') {
    for (const e of state.enemies) {
      if (!e.alive) continue;
      if (Math.hypot(e.x - prop.x, e.z - prop.z) <= 5.0) {
        e.frozen = Math.max(e.frozen, 2.5);
        damageEnemy(state, e.id, 35, {tag: '鈍擊', difficulty: state.difficulty});
        affected += 1;
      }
    }
  } else if (prop.kind === 'barrel') {
    state.v2Stats.chainReactions += 1;
    for (const e of state.enemies) {
      if (!e.alive) continue;
      if (Math.hypot(e.x - prop.x, e.z - prop.z) <= 4.8) {
        damageEnemy(state, e.id, 85, {tag: '爆炸', difficulty: state.difficulty});
        affected += 1;
      }
    }
  } else if (prop.kind === 'spotlight') {
    for (const e of state.enemies) {
      if (!e.alive) continue;
      if (Math.hypot(e.x - prop.x, e.z - prop.z) <= 6.2) {
        e.silenced = Math.max(e.silenced, 3.0);
        e.fragile = Math.max(e.fragile, 4.0);
        if (e.kind === 'boss') addBossStagger(state, e, 22);
        affected += 1;
      }
    }
  } else if (prop.kind === 'film_crane') {
    const mod = resolveCombatModifiers(state);
    const rad = 6.5 * (1 + mod.aoeScaleBonus);
    for (const e of state.enemies) {
      if (!e.alive) continue;
      if (Math.hypot(e.x - prop.x, e.z - prop.z) <= rad) {
        e.fragile = Math.max(e.fragile, 3.0);
        if (e.kind === 'boss') addBossStagger(state, e, 26);
        damageEnemy(state, e.id, 45, {tag: '鈍擊', attackBonus: 1 + mod.pipDamageBonus, difficulty: state.difficulty});
        affected += 1;
      }
    }
    gainReel(state, 18);
    state.v4Stats.cranesTriggered += 1;
  } else if (prop.kind === 'imax_projector') {
    const mod = resolveCombatModifiers(state);
    const rad = 7.5 * (1 + mod.aoeScaleBonus);
    for (const e of state.enemies) {
      if (!e.alive) continue;
      if (Math.hypot(e.x - prop.x, e.z - prop.z) <= rad) {
        e.frozen = Math.max(e.frozen, 3.0 + mod.freezeBonus);
        e.fragile = Math.max(e.fragile, 3.5);
        if (e.kind === 'boss') addBossStagger(state, e, 30);
        damageEnemy(state, e.id, 55, {tag: '電擊', attackBonus: 1 + mod.pipDamageBonus, difficulty: state.difficulty});
        affected += 1;
      }
    }
    state.player.shield = Math.min(80, state.player.shield + 15);
    addUltimateCharge(state, 20);
    state.v5Stats.projectorsTriggered += 1;
  } else if (prop.kind === 'dolby_console') {
    const mod = resolveCombatModifiers(state);
    const rad = 8.0 * (1 + mod.aoeScaleBonus);
    for (const e of state.enemies) {
      if (!e.alive) continue;
      if (Math.hypot(e.x - prop.x, e.z - prop.z) <= rad) {
        e.silenced = Math.max(e.silenced, 4.0);
        e.fragile = Math.max(e.fragile, 3.5);
        if (e.kind === 'boss') addBossStagger(state, e, 32);
        damageEnemy(state, e.id, 60, {tag: '鈍擊', attackBonus: 1 + mod.pipDamageBonus, difficulty: state.difficulty});
        affected += 1;
      }
    }
    const before = state.projectiles.length;
    state.projectiles = state.projectiles.filter((p) => Math.hypot(p.x - prop.x, p.z - prop.z) > rad);
    const cleared = before - state.projectiles.length;
    if (cleared > 0) state.v2Stats.bulletsCut += cleared;
    gainReel(state, state.relics?.includes('dolby_badge') ? 32 : 22);
    addUltimateCharge(state, 24);
    state.v6Stats.consolesTriggered += 1;
    state.v6Stats.atmosSurges += 1;
  } else if (prop.kind === 'boom_mic') {
    const mod = resolveCombatModifiers(state);
    for (const e of state.enemies) {
      if (!e.alive) continue;
      if (Math.hypot(e.x - prop.x, e.z - prop.z) <= 6.5) {
        e.x = e.x * 0.5 + prop.x * 0.5;
        e.z = e.z * 0.5 + prop.z * 0.5;
        e.silenced = Math.max(e.silenced, 3.5);
        damageEnemy(state, e.id, 30, {tag: '鈍擊', attackBonus: 1 + mod.pipDamageBonus, difficulty: state.difficulty});
        if (e.kind === 'boss') addBossStagger(state, e, 24);
        affected += 1;
      }
    }
  }

  return {triggered: true, prop, affected};
}

/** 取得插件三選一候選（節點獎勵／結算彈窗）。 */
export function rollChoices(state: GameState, rng: () => number = Math.random): string[] {
  state.pendingChoices = rollPluginChoices(rng, new Set(state.plugins));
  state.rerollsLeft = ABILITIES.REROLL_MAX_PER_CHOICE;
  return state.pendingChoices;
}

/** v0.2.0 重骰插件三選一（消耗 150 熱度）。 */
export function rerollChoices(state: GameState, rng: () => number = Math.random): boolean {
  if (state.pendingChoices.length === 0) return false;
  if (state.rerollsLeft <= 0) return false;
  if (state.player.heat < ABILITIES.REROLL_HEAT_COST) return false;
  applyHeat(state, -ABILITIES.REROLL_HEAT_COST);
  state.rerollsLeft -= 1;
  const exclude = new Set([...state.plugins, ...state.pendingChoices]);
  state.pendingChoices = rollPluginChoices(rng, exclude);
  return true;
}

/** 確認取得候選清單中的插件；重複規則由 applyPlugin 處理（保持既有測試相容）。 */
export function pickPlugin(state: GameState, pluginId: string): boolean {
  const ok = applyPlugin(state, pluginId);
  if (!ok) return false;
  state.pendingChoices = state.pendingChoices.filter((p) => p !== pluginId);
  return true;
}

/** UI 專用三選一：選取一個插件並關閉該次剩餘候選。 */
export function chooseOnePlugin(state: GameState, pluginId: string): boolean {
  const ok = pickPlugin(state, pluginId);
  if (!ok) return false;
  state.pendingChoices = [];
  return true;
}

/** v0.3.0 片場補給站購買：消耗熱度換取盒飯、稀有音效球、磨刃加攻或重骰券。 */
export function buyShopItem(state: GameState, itemId: ShopItemId, rng: () => number = Math.random): {ok: boolean; message: string} {
  const def = SHOP_ITEMS.find((x) => x.id === itemId);
  if (!def) return {ok: false, message: '無效商品'};
  if (state.shopPurchased.includes(itemId)) return {ok: false, message: '本輪已購買過'};
  if (state.player.heat < def.cost) return {ok: false, message: '熱度不足'};

  if (itemId === 'rareOrb') {
    const slotCap = GLOBAL.MAX_ORB_HELD + resolveCombatModifiers(state).orbSlotBonus;
    if (state.heldOrbs.length >= slotCap) return {ok: false, message: '音效球槽位已滿'};
    const pool = ['thunder', 'rewind', 'nuke', 'spotlight_beam', 'vinyl_scratch', 'imax_flare', 'cut_reel', 'atmos_bass', 'color_grade'];
    const orb = pool[Math.floor(rng() * pool.length) % pool.length];
    state.heldOrbs.push(orb);
  } else if (itemId === 'lunchbox') {
    state.player.hp = Math.min(maxHp(state), state.player.hp + 35);
    gainReel(state, 30);
  } else if (itemId === 'sharpen') {
    state.permanentAtkBonus = Number((state.permanentAtkBonus + 0.1).toFixed(2));
  } else if (itemId === 'rerollPack') {
    state.rerollsLeft += 2;
  } else if (itemId === 'ultBattery') {
    state.player.ultimateGauge = Math.min(ULTIMATE.MAX_GAUGE, state.player.ultimateGauge + 60);
  } else if (itemId === 'atmosTuning') {
    state.player.shield = Math.min(80, state.player.shield + 30);
    gainReel(state, 40);
    addUltimateCharge(state, 35);
    const slotCap = GLOBAL.MAX_ORB_HELD + resolveCombatModifiers(state).orbSlotBonus;
    if (state.heldOrbs.length < slotCap) {
      state.heldOrbs.push(rng() < 0.5 ? 'atmos_bass' : 'color_grade');
    }
  } else if (itemId === 'relicBox') {
    const relic = grantRandomRelic(state, rng);
    applyHeat(state, -def.cost);
    state.shopPurchased.push(itemId);
    state.v3Stats.shopPurchases += 1;
    return {ok: true, message: relic ? `獲得遺物「${RELIC_CATALOG[relic].label}」` : '遺物全滿！改贈 +400 熱度與回滿血'};
  }

  applyHeat(state, -def.cost);
  state.shopPurchased.push(itemId);
  state.v3Stats.shopPurchases += 1;
  return {ok: true, message: `已購入「${def.label}」`};
}

/** v0.2.0 通關後繼續無盡導演剪輯模式。 */
export function continueEndlessMode(state: GameState, rng: () => number = Math.random): boolean {
  if (state.result !== 'cleared') return false;
  state.endlessLoop += 1;
  state.v2Stats.endlessLoops = Math.max(state.v2Stats.endlessLoops, state.endlessLoop);
  state.result = 'playing';
  state.stageIndex = 0;
  state.stageWave = 0;
  state.stageId = stageAt(0).id;
  state.enemies = [];
  state.projectiles = [];
  state.pips = [];
  state.lunchboxes = [];
  state.orbs = [];
  state.shopPurchased = [];
  state.stageProps = spawnPropsForStage(state.stageId);
  state.player.hp = maxHp(state);
  state.player.reel = maxReel(state);
  state.player.invuln = 1.5;
  grantRandomRelic(state, rng);
  const imaxTier = resolveSynergies(state).find((syn) => syn.id === 'imax')?.tier ?? 0;
  if (state.relics.includes('stunt_vest') || imaxTier >= 3) {
    state.player.shield = Math.max(state.player.shield, 25);
  }
  spawnWave(state, 0, 0);
  rollDirectorOrder(state, rng);
  rollChoices(state, rng);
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
const RANGED_RANGE: Partial<Record<EnemyKind, number>> = {sniper: 12, sheriff: 6.5, pyro: 8.2, director_drone: 9.0, sound_engineer: 7.8, camera_mech: 8.8, boom_operator: 8.4, lighting_rig: 9.5};
/** 敵人近身接觸索敵距離（m）。 */
const ENEMY_STOP_DIST = 1.6;
/** 場景邊界（與 three 層輸入邊界一致）。 */
const BOUND_X = 6.4;
const BOUND_Z_MIN = -8.4;
const BOUND_Z_MAX = 8.4;

/** 生成敵方彈道。 */
function spawnProjectile(
  state: GameState,
  source: EnemyState,
  kind: ProjectileKind,
  angle: number,
  speed: number,
  damage: number,
  radius = 0.42,
): void {
  if (state.projectiles.length >= GLOBAL.MAX_PROJECTILE_COUNT) return;
  state.projectiles.push({
    id: nextProjectileId(),
    kind,
    x: source.x,
    z: source.z,
    vx: Math.sin(angle) * speed,
    vz: Math.cos(angle) * speed,
    damage,
    radius,
    life: 2.6,
    sourceId: source.id,
  });
}

/** 畫中畫物件引爆：對半徑內敵人造成傷害（套用插件 pipDamageBonus）。 */
function detonatePip(state: GameState, pip: PipSlot): void {
  const prefab = PIP_PREFABS.find((p) => p.id === pip.prefabId);
  if (!prefab) return;
  const mod = resolveCombatModifiers(state);
  for (const enemy of state.enemies) {
    if (!enemy.alive) continue;
    const dist = Math.hypot(enemy.x - pip.x, enemy.z - pip.z);
    if (dist <= prefab.radius) {
      damageEnemy(state, enemy.id, prefab.damage, {
        tag: prefab.tag,
        attackBonus: 1 + mod.pipDamageBonus,
        difficulty: state.difficulty,
      });
    }
  }
  state.v2Stats.chainReactions += 1;
  applyHeat(state, HEAT_EVENTS.CHAIN_REACTION);
}

/** 單局時序推進：連擊窗口、無敵／冷卻計時、音效球 TTL、分身／畫中畫、彈道、敵人 AI、局內時間。 */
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
  state.player.sinceDamageSec += dt;
  if (state.relics?.includes('director_chair') && state.player.sinceDamageSec >= 6 && state.player.hp < maxHp(state)) {
    state.player.hp = Math.min(maxHp(state), state.player.hp + dt);
  }

  // 慢動作期間敵人與彈道時間流速縮減
  const enemyDt = state.player.slowmo > 0 ? dt * SLOWMO.TIME_SCALE : dt;

  // 音效球與盒飯過期消失
  if (state.orbs.length > 0) {
    for (const orb of state.orbs) orb.ttl = Math.max(0, orb.ttl - dt);
    state.orbs = state.orbs.filter((o) => o.ttl > 0);
  }
  if (state.lunchboxes.length > 0) {
    for (const box of state.lunchboxes) box.ttl = Math.max(0, box.ttl - dt);
    state.lunchboxes = state.lunchboxes.filter((b) => b.ttl > 0);
  }

  // 彈道推進與玩家碰撞判定
  if (state.projectiles.length > 0) {
    const aliveProjectiles: ProjectileState[] = [];
    for (const p of state.projectiles) {
      p.life -= enemyDt;
      p.x += p.vx * enemyDt;
      p.z += p.vz * enemyDt;
      if (p.life <= 0 || Math.abs(p.x) > BOUND_X + 1.5 || p.z < BOUND_Z_MIN - 1.5 || p.z > BOUND_Z_MAX + 1.5) {
        continue;
      }
      const dist = Math.hypot(p.x - state.player.x, p.z - state.player.z);
      if (dist <= p.radius + 0.35) {
        if (p.kind === 'sonicWave' && state.player.invuln <= 0) {
          state.player.reel = Math.max(0, state.player.reel - 6);
        }
        damagePlayer(state, p.damage);
        continue;
      }
      aliveProjectiles.push(p);
    }
    state.projectiles = aliveProjectiles;
  }

  // 影分身：逼近最近敵人並定時出手
  for (const clone of state.clones) {
    clone.life -= dt;
    clone.attackTimer -= dt;
    let nearest: EnemyState | null = null;
    let nearestDist = 4.2;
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
      if (nearestDist > 0.6) {
        clone.x += ((nearest.x - clone.x) / nearestDist) * 2.6 * dt;
        clone.z += ((nearest.z - clone.z) / nearestDist) * 2.6 * dt;
      }
      if (clone.attackTimer <= 0) {
        damageEnemy(state, nearest.id, Math.round(attackDamage(0) * clone.damageScale), {
          tag: '切割',
          difficulty: state.difficulty,
        });
        clone.attackTimer = 0.75;
      }
    }
  }
  state.clones = state.clones.filter((c) => c.life > 0);

  // 畫中畫物件：修復 v0.1.0 引爆擊殺敵人後未移除導致無限重複引爆的 Bug！
  const remainingPips: PipSlot[] = [];
  for (const pip of state.pips) {
    pip.life -= dt;
    const prefab = PIP_PREFABS.find((p) => p.id === pip.prefabId);
    const radius = prefab?.radius ?? 1.5;
    const triggered = state.enemies.some(
      (e) => e.alive && Math.hypot(e.x - pip.x, e.z - pip.z) <= radius,
    );
    if (triggered || pip.life <= 0) {
      detonatePip(state, pip);
    } else {
      remainingPips.push(pip);
    }
  }
  state.pips = remainingPips;

  // 敵人狀態衰減 + 近身／遠程／Boss AI
  const diff = DIFFICULTY[state.difficulty];
  const loopDmgScale = 1 + state.endlessLoop * 0.25;
  const boss = state.enemies.find((e) => e.alive && e.kind === 'boss');
  const bossPhase = boss ? state.bossPhase : 0;
  const bossDamageScale = bossPhase === 2 ? 1.2 : bossPhase === 3 ? 1.4 : 1;
  const bossSpeedScale = bossPhase === 2 ? 1.15 : bossPhase === 3 ? 1.3 : 1;

  for (const e of state.enemies) {
    if (!e.alive) continue;
    e.attackCooldown = Math.max(0, e.attackCooldown - enemyDt);
    e.fragile = Math.max(0, e.fragile - enemyDt);
    if (e.staggered && e.staggered > 0) {
      e.staggered = Math.max(0, e.staggered - enemyDt);
      continue; // Boss NG 破防僵直中，無法移動與出手
    }
    if (e.frozen > 0) {
      e.frozen = Math.max(0, e.frozen - enemyDt);
      continue; // 定身無法移動與出手
    }
    if (e.silenced > 0) e.silenced = Math.max(0, e.silenced - enemyDt);

    const def = ENEMY_CATALOG[e.kind];
    const dx = state.player.x - e.x;
    const dz = state.player.z - e.z;
    const dist = Math.hypot(dx, dz);
    const aimAngle = Math.atan2(dx, dz);
    const range = RANGED_RANGE[e.kind];
    const isBoss = e.kind === 'boss';

    // Boss 龍哥三階段專屬 AI：階段轉場召喚排練替身 + 膠片飛刃彈道 + 近身重踢
    if (isBoss) {
      if (bossPhase >= 2 && (e.summonedPhase ?? 1) < bossPhase && state.enemies.filter((x) => x.alive).length < 6) {
        e.summonedPhase = bossPhase;
        const hpMult = state.mutators?.includes('oneTake') ? 1.35 : 1;
        const safePos = (tx: number, tz: number) => {
          let sx = Math.max(-BOUND_X + 0.5, Math.min(BOUND_X - 0.5, tx));
          let sz = Math.max(BOUND_Z_MIN + 0.5, Math.min(BOUND_Z_MAX - 0.5, tz));
          if (Math.hypot(sx - state.player.x, sz - state.player.z) < 2.6) {
            sz = Math.max(BOUND_Z_MIN + 0.5, Math.min(BOUND_Z_MAX - 0.5, sz - 2.8));
          }
          return {sx, sz};
        };
        const p1 = safePos(e.x - 2.6, e.z);
        const p2 = safePos(e.x + 2.6, e.z);
        state.enemies.push(spawnEnemy('rehearsal', state.difficulty, p1.sx, p1.sz, state.endlessLoop, hpMult));
        state.enemies.push(spawnEnemy(bossPhase >= 3 ? 'director_drone' : 'rehearsal', state.difficulty, p2.sx, p2.sz, state.endlessLoop, hpMult));
      }
      if (e.windup > 0) {
        e.windup -= enemyDt;
        if (e.windup <= 0) {
          const dmg = def.damage * diff.damage * bossDamageScale * loopDmgScale;
          if (dist <= 2.4) {
            damagePlayer(state, dmg * 1.15);
          } else {
            const fanCount = bossPhase >= 3 ? 5 : bossPhase === 2 ? 3 : 1;
            const spread = 0.22;
            const half = (fanCount - 1) / 2;
            for (let i = 0; i < fanCount; i++) {
              spawnProjectile(state, e, 'bossBlade', aimAngle + (i - half) * spread, BOSS_COMBAT.BLADE_SPEED, dmg * 0.85, 0.45);
            }
          }
          e.attackCooldown = Math.max(1.1, def.attackInterval / (bossPhase === 3 ? 1.35 : bossPhase === 2 ? 1.15 : 1));
        }
        continue;
      }
      if (dist <= BOSS_COMBAT.RANGED_RANGE && e.attackCooldown <= 0 && e.silenced <= 0) {
        e.windup = Math.max(0.55, def.windup / (bossPhase === 3 ? 1.25 : 1));
        continue;
      }
    }

    // 一般遠程敵人（狙擊手／霰彈槍警長）：前搖 → 發射真實 3D 彈道
    if (range !== undefined && dist <= range) {
      if (e.windup > 0) {
        e.windup -= enemyDt;
        if (e.windup <= 0) {
          const dmg = def.damage * diff.damage * loopDmgScale;
          const bhMult = state.mutators?.includes('bulletHell') ? 1.35 : 1;
          if (e.kind === 'sniper') {
            spawnProjectile(state, e, 'sniper', aimAngle, 13.5 * bhMult, dmg, 0.38);
          } else if (e.kind === 'sheriff') {
            for (const offset of [-0.24, 0, 0.24]) {
              spawnProjectile(state, e, 'pellet', aimAngle + offset, 9.5 * bhMult, dmg * 0.85, 0.34);
            }
          } else if (e.kind === 'pyro') {
            spawnProjectile(state, e, 'fireball', aimAngle, 6.8 * bhMult, dmg * 1.1, 0.62);
          } else if (e.kind === 'director_drone') {
            for (const offset of [-0.12, 0.12]) {
              spawnProjectile(state, e, 'dronePulse', aimAngle + offset, 11.5 * bhMult, dmg * 0.9, 0.34);
            }
          } else if (e.kind === 'sound_engineer') {
            spawnProjectile(state, e, 'sonicWave', aimAngle, 9.0 * bhMult, dmg, 0.5);
          } else if (e.kind === 'camera_mech') {
            for (const offset of [-0.14, 0.14]) {
              spawnProjectile(state, e, 'imaxBeam', aimAngle + offset, 12.2 * bhMult, dmg * 0.85, 0.36);
            }
          } else if (e.kind === 'boom_operator') {
            spawnProjectile(state, e, 'subwooferRing', aimAngle, 8.6 * bhMult, dmg, 0.56);
          } else if (e.kind === 'lighting_rig') {
            for (const offset of [-0.22, 0, 0.22]) {
              spawnProjectile(state, e, 'strobeBolt', aimAngle + offset, 11.6 * bhMult, dmg * 0.72, 0.32);
            }
          } else {
            damagePlayer(state, dmg);
          }
          e.attackCooldown = def.attackInterval / (diff.attackSpeed * bhMult);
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
      damagePlayer(state, def.damage * diff.damage * (isBoss ? bossDamageScale : 1) * loopDmgScale);
      e.attackCooldown = def.attackInterval / diff.attackSpeed;
    }
  }

  syncDirectorOrderProgress(state);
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
    state.projectiles = [];
    state.pips = [];
    state.lunchboxes = [];
    state.shopPurchased = [];
    state.player.invuln = Math.max(state.player.invuln, 1.0);
    state.stageProps = spawnPropsForStage(state.stageId);
    spawnWave(state, state.stageIndex, 0);
    rollChoices(state, rng);
    gainReel(state, 30);
    state.player.hp = Math.min(maxHp(state), state.player.hp + 20);
    if (state.relics.includes('golden_clapper')) applyHeat(state, 250);
    const imaxTier = resolveSynergies(state).find((syn) => syn.id === 'imax')?.tier ?? 0;
    if (state.relics.includes('stunt_vest') || imaxTier >= 3) {
      state.player.shield = Math.max(state.player.shield, 25);
    }
    rollDirectorOrder(state, rng);
    return;
  }

  state.result = 'cleared';
  if (state.bossRush) state.v3Stats.bossRushClears += 1;
  evaluateRun(state);
}

/** 結算：依熱度、擊殺、勝負計算票房（§6.3 獎勵倍率，保持既有公式測試相容）。 */
export function evaluateRun(state: GameState): void {
  const heat = state.player.heat;
  const diffMult = DIFFICULTY_META[state.difficulty]?.boxMult ?? 1;
  const mutMult = 1 + (state.mutators ?? []).reduce((acc, id) => acc + (MUTATOR_DEFS[id]?.boxBonus ?? 0), 0);
  const totalMult = diffMult * mutMult;
  const endlessBonus = state.endlessLoop * 800;
  if (state.result === 'defeated') {
    state.boxOffice = Math.round((heat + state.kills * 20) * totalMult + endlessBonus);
  } else if (state.result === 'cleared') {
    state.boxOffice = Math.round((heat * 1.5 + state.kills * 50 + 1000) * totalMult + endlessBonus);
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
  bulletsCut: number;
  perfectDodges: number;
  chainReactions: number;
  bossBreaks: number;
  endlessLoop: number;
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
    bulletsCut: state.v2Stats.bulletsCut,
    perfectDodges: state.stats.perfectDodges,
    chainReactions: state.v2Stats.chainReactions,
    bossBreaks: state.v2Stats.bossBreaks,
    endlessLoop: state.endlessLoop,
    stagesCleared: state.result === 'cleared' ? STAGE_CATALOG.length : state.stageIndex,
  };
}

/**
 * 存讀檔守門：把外部傳入的物件收斂回合法 GameState，非法欄位省略或回預設。
 * 支援 v1 舊存檔無縫升級至 v2。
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
  base.endlessLoop = Math.floor(Math.max(0, clampNumber(input.endlessLoop, 0, 999, 0)));
  base.rerollsLeft = Math.floor(clampNumber(input.rerollsLeft, 0, ABILITIES.REROLL_MAX_PER_CHOICE, ABILITIES.REROLL_MAX_PER_CHOICE));

  // 先還原架式、契約、遺物與插件，後續 maxHp／maxReel／comboWindow／音效球槽位才能套用正確修正值。
  if (input.stance && VALID_STANCES.has(input.stance)) base.stance = input.stance;
  if (Array.isArray(input.mutators)) {
    base.mutators = [...new Set(input.mutators.filter((m): m is MutatorId => VALID_MUTATORS.has(m)))];
  }
  base.bossRush = Boolean(input.bossRush);
  base.permanentAtkBonus = clampNumber(input.permanentAtkBonus, 0, 5, 0);
  if (Array.isArray(input.relics)) {
    base.relics = [...new Set(input.relics.filter((r): r is RelicId => VALID_RELICS.has(r)))];
  }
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
    base.player.reel = clampNumber(player.reel, 0, maxReel(base), base.player.reel);
    base.player.combo = clampNumber(player.combo, 0, 99, 0);
    base.player.comboTimer = Math.max(0, clampNumber(player.comboTimer, 0, comboWindow(base), 0));
    base.player.heat = Math.max(0, clampNumber(player.heat, 0, Infinity, 0));
    base.player.dashCooldown = Math.max(0, clampNumber(player.dashCooldown, 0, 99, 0));
    base.player.invuln = Math.max(0, clampNumber(player.invuln, 0, 99, 0));
    base.player.x = clampNumber(player.x, -999, 999, 0);
    base.player.z = clampNumber(player.z, -999, 999, 0);
    base.player.facing = clampNumber(player.facing, -Math.PI * 2, Math.PI * 2, base.player.facing);
    base.player.slowmo = Math.max(0, clampNumber(player.slowmo, 0, 99, 0));
    base.player.ultimateGauge = clampNumber(player.ultimateGauge, 0, ULTIMATE.MAX_GAUGE, 0);
    base.player.shield = clampNumber(player.shield, 0, 80, 0);
    base.player.sinceDamageSec = clampNumber(player.sinceDamageSec, 0, 9999, 0);
    if (player.abilityCooldowns && typeof player.abilityCooldowns === 'object' && !Array.isArray(player.abilityCooldowns)) {
      for (const key of Object.keys(base.player.abilityCooldowns) as AbilityId[]) {
        base.player.abilityCooldowns[key] = Math.max(
          0,
          clampNumber(player.abilityCooldowns[key], 0, 99, 0),
        );
      }
    }
  }
  base.heatTier = heatTier(base.player.heat).id;

  if (Array.isArray(input.enemies)) {
    base.enemies = input.enemies
      .filter(
        (e): e is EnemyState =>
          !!e && typeof e === 'object' && !Array.isArray(e) && isValidEnemyKind(e.kind),
      )
      .slice(0, GLOBAL.MAX_ENTITY_COUNT)
      .map((e) => {
        const mHp = Math.max(1, clampNumber(e.maxHp, 1, 99999, 1));
        return {
          id: String(e.id),
          kind: e.kind,
          hp: clampNumber(e.hp, 0, mHp, 0),
          maxHp: mHp,
          material: normalizeMaterial(e.material),
          frozen: Math.max(0, clampNumber(e.frozen, 0, 99, 0)),
          fragile: Math.max(0, clampNumber(e.fragile, 0, 99, 0)),
          silenced: Math.max(0, clampNumber(e.silenced, 0, 99, 0)),
          attackCooldown: Math.max(0, clampNumber(e.attackCooldown, 0, 99, 0)),
          windup: Math.max(0, clampNumber(e.windup, 0, 99, 0)),
          x: clampNumber(e.x, -999, 999, 0),
          z: clampNumber(e.z, -999, 999, 0),
          alive: e.alive !== false,
          stagger: e.kind === 'boss' ? clampNumber(e.stagger, 0, BOSS_COMBAT.STAGGER_MAX, 0) : undefined,
          staggered: e.kind === 'boss' ? clampNumber(e.staggered, 0, 20, 0) : undefined,
          summonedPhase: e.kind === 'boss' ? clampNumber(e.summonedPhase, 1, 3, 1) : undefined,
        };
      });
  }

  if (Array.isArray(input.projectiles)) {
    base.projectiles = input.projectiles
      .filter((p): p is ProjectileState => !!p && typeof p === 'object' && VALID_PROJ_KINDS.has((p as ProjectileState).kind))
      .slice(0, GLOBAL.MAX_PROJECTILE_COUNT)
      .map((p) => ({
        id: String(p.id),
        kind: p.kind,
        x: clampNumber(p.x, -999, 999, 0),
        z: clampNumber(p.z, -999, 999, 0),
        vx: clampNumber(p.vx, -99, 99, 0),
        vz: clampNumber(p.vz, -99, 99, 0),
        damage: clampNumber(p.damage, 0, 999, 10),
        radius: clampNumber(p.radius, 0.1, 3, 0.4),
        life: clampNumber(p.life, 0, 10, 1),
        sourceId: String(p.sourceId ?? ''),
      }));
  }

  if (Array.isArray(input.stageProps)) {
    base.stageProps = input.stageProps
      .filter((p): p is StagePropState => !!p && typeof p === 'object' && VALID_PROP_KINDS.has((p as StagePropState).kind))
      .slice(0, 12)
      .map((p) => ({
        id: String(p.id),
        kind: p.kind,
        label: String(p.label ?? '片場道具'),
        x: clampNumber(p.x, -999, 999, 0),
        z: clampNumber(p.z, -999, 999, 0),
        used: Boolean(p.used),
        cooldown: clampNumber(p.cooldown, 0, 99, 0),
      }));
  } else {
    base.stageProps = spawnPropsForStage(base.stageId);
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
  if (input.stance && VALID_STANCES.has(input.stance)) base.stance = input.stance;
  if (Array.isArray(input.mutators)) {
    base.mutators = [...new Set(input.mutators.filter((m): m is MutatorId => VALID_MUTATORS.has(m)))];
  }
  base.bossRush = Boolean(input.bossRush);
  base.permanentAtkBonus = clampNumber(input.permanentAtkBonus, 0, 5, 0);
  if (Array.isArray(input.shopPurchased)) {
    base.shopPurchased = [...new Set(input.shopPurchased.filter((s): s is ShopItemId => VALID_SHOP_ITEMS.has(s)))];
  }
  if (Array.isArray(input.lunchboxes)) {
    base.lunchboxes = input.lunchboxes
      .filter((b): b is LunchboxDrop => !!b && typeof b === 'object')
      .slice(0, 8)
      .map((b) => ({
        id: String(b.id),
        x: clampNumber(b.x, -999, 999, 0),
        z: clampNumber(b.z, -999, 999, 0),
        ttl: clampNumber(b.ttl, 0, MELEE.LUNCHBOX_TTL, MELEE.LUNCHBOX_TTL),
        hpHeal: clampNumber(b.hpHeal, 1, 100, 25),
        reelHeal: clampNumber(b.reelHeal, 0, 120, 20),
      }));
  }
  if (input.v2Stats && typeof input.v2Stats === 'object' && !Array.isArray(input.v2Stats)) {
    base.v2Stats = {
      bulletsCut: Math.max(0, clampNumber(input.v2Stats.bulletsCut, 0, 99999, 0)),
      chainReactions: Math.max(0, clampNumber(input.v2Stats.chainReactions, 0, 99999, 0)),
      propsUsed: Math.max(0, clampNumber(input.v2Stats.propsUsed, 0, 99999, 0)),
      bossBreaks: Math.max(0, clampNumber(input.v2Stats.bossBreaks, 0, 99999, 0)),
      endlessLoops: Math.max(0, clampNumber(input.v2Stats.endlessLoops, 0, 999, 0)),
      damageTakenCount: Math.max(0, clampNumber(input.v2Stats.damageTakenCount, 0, 99999, 0)),
    };
  }
  if (input.v3Stats && typeof input.v3Stats === 'object' && !Array.isArray(input.v3Stats)) {
    base.v3Stats = {
      lunchboxesPicked: Math.max(0, clampNumber(input.v3Stats.lunchboxesPicked, 0, 99999, 0)),
      shopPurchases: Math.max(0, clampNumber(input.v3Stats.shopPurchases, 0, 99999, 0)),
      thunderChains: Math.max(0, clampNumber(input.v3Stats.thunderChains, 0, 99999, 0)),
      rewindsCast: Math.max(0, clampNumber(input.v3Stats.rewindsCast, 0, 99999, 0)),
      bossRushClears: Math.max(0, clampNumber(input.v3Stats.bossRushClears, 0, 99999, 0)),
    };
  }
  if (input.v4Stats && typeof input.v4Stats === 'object' && !Array.isArray(input.v4Stats)) {
    base.v4Stats = {
      ultimatesCast: Math.max(0, clampNumber(input.v4Stats.ultimatesCast, 0, 99999, 0)),
      bulletsReflected: Math.max(0, clampNumber(input.v4Stats.bulletsReflected, 0, 99999, 0)),
      lasersFired: Math.max(0, clampNumber(input.v4Stats.lasersFired, 0, 99999, 0)),
      cranesTriggered: Math.max(0, clampNumber(input.v4Stats.cranesTriggered, 0, 99999, 0)),
      shieldBlocked: Math.max(0, clampNumber(input.v4Stats.shieldBlocked, 0, 99999, 0)),
      relicsCollected: Math.max(0, clampNumber(input.v4Stats.relicsCollected, 0, 99999, 0)),
    };
  }
  if (input.v5Stats && typeof input.v5Stats === 'object' && !Array.isArray(input.v5Stats)) {
    base.v5Stats = {
      ordersCompleted: Math.max(0, clampNumber(input.v5Stats.ordersCompleted, 0, 99999, 0)),
      imaxFlaresCast: Math.max(0, clampNumber(input.v5Stats.imaxFlaresCast, 0, 99999, 0)),
      cutReelsCast: Math.max(0, clampNumber(input.v5Stats.cutReelsCast, 0, 99999, 0)),
      projectorsTriggered: Math.max(0, clampNumber(input.v5Stats.projectorsTriggered, 0, 99999, 0)),
    };
  }
  if (input.v6Stats && typeof input.v6Stats === 'object' && !Array.isArray(input.v6Stats)) {
    base.v6Stats = {
      atmosSurges: Math.max(0, clampNumber(input.v6Stats.atmosSurges, 0, 99999, 0)),
      atmosBassCast: Math.max(0, clampNumber(input.v6Stats.atmosBassCast, 0, 99999, 0)),
      colorGradesCast: Math.max(0, clampNumber(input.v6Stats.colorGradesCast, 0, 99999, 0)),
      consolesTriggered: Math.max(0, clampNumber(input.v6Stats.consolesTriggered, 0, 99999, 0)),
    };
  }
  if (input.directorOrder && typeof input.directorOrder === 'object' && !Array.isArray(input.directorOrder)) {
    const ord = input.directorOrder;
    if (VALID_ORDER_KINDS.has(ord.kind)) {
      const def = DIRECTOR_ORDERS.find((d) => d.kind === ord.kind);
      const target = def?.target ?? clampNumber(ord.target, 1, 99, 2);
      base.directorOrder = {
        kind: ord.kind,
        label: def?.label ?? String(ord.label ?? '導演指令'),
        target,
        baseline: Math.max(0, clampNumber(ord.baseline, 0, 99999, 0)),
        progress: clampNumber(ord.progress, 0, target, 0),
        completed: Boolean(ord.completed),
      };
    }
  }
  return base;
}

/**
 * 數值夾取守門：非數字、NaN、Infinity 一律回預設；合法值夾在 [min, max]。
 */
export function clampNumber(v: unknown, min: number, max: number, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.min(max, Math.max(min, v));
}
