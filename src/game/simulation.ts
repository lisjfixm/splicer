import {
  ABILITIES,
  COMBO_TIERS,
  DIFFICULTY,
  GLOBAL,
  HEAT_EVENTS,
  HEAT_TIERS,
  MATERIAL_MATRIX,
  MELEE,
  ORB_CATALOG,
  PLAYER,
} from './constants';
import {ENEMY_CATALOG} from './catalog';
import type {EnemyKind, EnemyState, GameState, MaterialKind, OrbDrop} from './types';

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
  };
}

/** 建立單局初始狀態（第一幕 1-1 後巷配置：1 狙擊手 + 2 巡邏警員，§9.2.3）。 */
export function createInitialGameState(seed: number, difficulty: keyof typeof DIFFICULTY = 'editor'): GameState {
  const enemies: EnemyState[] = [
    spawnEnemy('sniper', difficulty, 6, -8),
    spawnEnemy('patrol', difficulty, -3, -3),
    spawnEnemy('patrol', difficulty, 3, -4),
  ];
  return {
    version: 1,
    difficulty,
    stageId: 'act1-1',
    player: initialPlayer(seed),
    enemies,
    orbs: [],
    heldOrbs: [],
    clones: [],
    pips: [],
    plugins: [],
    kills: 0,
    timeElapsed: 0,
    heatTier: 'C',
    seed,
  };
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

/**
 * 試圖使用跳剪（§3.1.1 / §4.2）：檢查 Reel 與冷卻由 UI 層配合，
 * 這裡只做邏輯判定與資源消耗。回傳是否成功。
 */
export function tryJumpCut(state: GameState): boolean {
  if (!spendReel(state, ABILITIES.JUMP_CUT.reelCost)) return false;
  return true;
}

/** 嘗試抓取一顆場上音效球至持有欄（§5.2 持有上限）。 */
export function grabOrb(state: GameState, dropId: string): boolean {
  const drop = state.orbs.find((o) => o.id === dropId);
  if (!drop || drop.ttl <= 0) return false;
  if (state.heldOrbs.length >= GLOBAL.MAX_ORB_HELD) return false;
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
  opts: {tag?: string; crit?: boolean; attackBonus?: number; difficulty: keyof typeof DIFFICULTY},
): {killed: boolean; damage: number; crit: boolean} {
  const enemy = state.enemies.find((e) => e.id === enemyId);
  if (!enemy || !enemy.alive) return {killed: false, damage: 0, crit: false};

  const {damage, crit} = computeDamage(base, {
    material: enemy.material,
    tag: opts.tag,
    crit: opts.crit,
    attackBonus: opts.attackBonus,
    difficulty: opts.difficulty,
  });
  enemy.hp = Math.max(0, enemy.hp - damage);
  if (enemy.hp <= 0) {
    enemy.alive = false;
    state.kills += 1;
    applyHeat(state, enemy.kind === 'boss' ? HEAT_EVENTS.KILL_BOSS : enemy.kind === 'heavy' || enemy.kind === 'sheriff' ? HEAT_EVENTS.KILL_ELITE : HEAT_EVENTS.KILL_NORMAL);
    gainReel(state, ENEMY_CATALOG[enemy.kind].reelDrop);
    rollOrbDrop(state, enemy, Math.random);
    return {killed: true, damage, crit};
  }
  return {killed: false, damage, crit};
}

/** 角度差歸一化到 [-π, π]。 */
function angleDiff(a: number, b: number): number {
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
): boolean {
  const dx = enemy.x - state.player.x;
  const dz = enemy.z - state.player.z;
  const dist = Math.hypot(dx, dz);
  if (def.radius === 0) return dist <= 8; // 單體索敵上限 8m
  if (def.cone) {
    if (dist > def.radius) return false;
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
 * 普攻三段判定：取面前命中錐內最近的活敵人，套用連擊加成與材質反應。
 * 命中後續層連擊、回復 Reel、累加熱度；擊殺則依機率掉音效球。
 */
export function performBasicAttack(
  state: GameState,
  sequence: 0 | 1 | 2,
  rng: () => number = Math.random,
): AttackResult {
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
  const crit = rng() < 0.1;
  const res = damageEnemy(state, target.id, attackDamage(sequence), {
    tag: '切割',
    crit,
    attackBonus: 1 + tier.damageBonus,
    difficulty: state.difficulty,
  });

  if (res.damage > 0) {
    state.player.combo = Math.min(99, state.player.combo + 1);
    state.player.comboTimer = MELEE.COMBO_WINDOW;
    gainReel(state, Math.round(PLAYER.ATTACK_REEL_REGEN * (1 + tier.reelBonus)));
    applyHeat(state, HEAT_EVENTS.HIT_LANDED);
    if (res.crit) applyHeat(state, HEAT_EVENTS.CRIT);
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

/** 玩家受擊：無敵幀內免傷，累加受擊熱度懲罰。 */
export function damagePlayer(state: GameState, raw: number): {damaged: boolean; hp: number} {
  if (state.player.invuln > 0 || isGameOver(state)) return {damaged: false, hp: state.player.hp};
  state.player.hp = Math.max(0, state.player.hp - Math.max(0, Math.round(raw)));
  state.player.invuln = PLAYER.HIT_INVULN;
  applyHeat(state, HEAT_EVENTS.TAKE_DAMAGE);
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
export function useOrb(state: GameState, slot: number): number {
  const orbId = state.heldOrbs[slot];
  const def = getOrbDef(orbId);
  if (!def) return 0;

  let affected = 0;
  for (const enemy of state.enemies) {
    if (!enemy.alive || !orbCovers(state, enemy, def)) continue;
    switch (def.id) {
      case 'brake':
        enemy.frozen = Math.max(enemy.frozen, def.duration);
        affected += 1;
        break;
      case 'glass':
        enemy.fragile = Math.max(enemy.fragile, def.duration || 6);
        affected += 1;
        break;
      case 'laugh':
        enemy.frozen = Math.max(enemy.frozen, def.duration);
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
  }
  return affected;
}

/** 敵人近身接觸索敵距離（m）。 */
const ENEMY_STOP_DIST = 1.6;
/** 場景邊界（與 three 層輸入邊界一致）。 */
const BOUND_X = 6.4;
const BOUND_Z_MIN = -8.4;
const BOUND_Z_MAX = 8.4;

/** 單局時序推進：連擊窗口、無敵／冷卻計時、音效球 TTL、敵人近身 AI、局內時間。 */
export function stepGameState(state: GameState, delta: number): void {
  const dt = Math.max(0, delta);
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
  state.timeElapsed += dt;

  // 音效球過期消失
  if (state.orbs.length > 0) {
    for (const orb of state.orbs) orb.ttl = Math.max(0, orb.ttl - dt);
    state.orbs = state.orbs.filter((o) => o.ttl > 0);
  }

  // 敵人狀態衰減 + 近身逼近／接觸攻擊
  const diff = DIFFICULTY[state.difficulty];
  for (const e of state.enemies) {
    if (!e.alive) continue;
    e.attackCooldown = Math.max(0, e.attackCooldown - dt);
    e.fragile = Math.max(0, e.fragile - dt);
    if (e.frozen > 0) {
      e.frozen = Math.max(0, e.frozen - dt);
      continue; // 定身無法移動與出手
    }
    if (e.silenced > 0) e.silenced = Math.max(0, e.silenced - dt);

    const def = ENEMY_CATALOG[e.kind];
    const dx = state.player.x - e.x;
    const dz = state.player.z - e.z;
    const dist = Math.hypot(dx, dz);
    if (dist > ENEMY_STOP_DIST) {
      const spd = def.moveSpeed * diff.moveSpeed;
      e.x += (dx / dist) * spd * dt;
      e.z += (dz / dist) * spd * dt;
      e.x = Math.max(-BOUND_X, Math.min(BOUND_X, e.x));
      e.z = Math.max(BOUND_Z_MIN, Math.min(BOUND_Z_MAX, e.z));
    } else if (e.attackCooldown <= 0 && e.silenced <= 0) {
      damagePlayer(state, def.damage * diff.damage);
      e.attackCooldown = def.attackInterval;
    }
  }
}

/** 遊戲結束判定：玩家 HP 歸零。 */
export function isGameOver(state: GameState): boolean {
  return state.player.hp <= 0;
}

/**
 * 存讀檔守門：把外部傳入的物件收斂回合法 GameState，非法欄位省略或回預設。
 * 舊存檔缺欄位時以初始值補齊（§4.1 數值不回退）。
 */
export function normalizeSave(raw: unknown, seed?: number): GameState | null {
  if (raw === null || typeof raw !== 'object') return null;
  const input = raw as Partial<GameState>;
  const difficulty = input.difficulty ?? 'editor';
  const base = createInitialGameState(seed ?? Number(input.seed ?? 1), difficulty);

  if (typeof input.stageId === 'string' && input.stageId.trim()) base.stageId = input.stageId;
  base.seed = Number.isFinite(Number(input.seed)) ? Number(input.seed) : base.seed;

  const player = input.player;
  if (player && typeof player === 'object') {
    base.player.hp = clampNumber(player.hp, 0, PLAYER.MAX_HP, base.player.hp);
    base.player.reel = clampNumber(player.reel, 0, PLAYER.MAX_REEL, base.player.reel);
    base.player.combo = clampNumber(player.combo, 0, 99, 0);
    base.player.comboTimer = Math.max(0, clampNumber(player.comboTimer, 0, MELEE.COMBO_WINDOW, 0));
    base.player.heat = Math.max(0, clampNumber(player.heat, 0, Infinity, 0));
    base.player.dashCooldown = Math.max(0, clampNumber(player.dashCooldown, 0, 99, 0));
    base.player.invuln = Math.max(0, clampNumber(player.invuln, 0, 99, 0));
    base.player.x = clampNumber(player.x, -999, 999, 0);
    base.player.z = clampNumber(player.z, -999, 999, 0);
    base.player.facing = clampNumber(player.facing, -Math.PI * 2, Math.PI * 2, base.player.facing);
  }

  if (Array.isArray(input.enemies)) {
    base.enemies = input.enemies
      .filter((e): e is EnemyState => !!e && typeof e === 'object' && typeof (e as EnemyState).kind === 'string')
      .map((e) => ({
        id: String(e.id),
        kind: e.kind as EnemyKind,
        hp: clampNumber(e.hp, 0, e.maxHp || 1, 0),
        maxHp: Math.max(1, clampNumber(e.maxHp, 1, 99999, 1)),
        material: e.material as MaterialKind,
        frozen: Math.max(0, clampNumber(e.frozen, 0, 99, 0)),
        fragile: Math.max(0, clampNumber(e.fragile, 0, 99, 0)),
        silenced: Math.max(0, clampNumber(e.silenced, 0, 99, 0)),
        attackCooldown: Math.max(0, clampNumber(e.attackCooldown, 0, 99, 0)),
        x: clampNumber(e.x, -999, 999, 0),
        z: clampNumber(e.z, -999, 999, 0),
        alive: e.alive !== false,
      }));
  }

  if (Array.isArray(input.heldOrbs)) {
    base.heldOrbs = input.heldOrbs
      .filter((o): o is string => typeof o === 'string' && !!getOrbDef(o))
      .slice(0, GLOBAL.MAX_ORB_HELD);
  }

  if (Array.isArray(input.orbs)) {
    base.orbs = input.orbs
      .filter((o): o is OrbDrop => !!o && typeof o === 'object' && typeof (o as OrbDrop).orbId === 'string' && !!getOrbDef((o as OrbDrop).orbId))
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
      }));
  }

  if (Array.isArray(input.pips)) {
    base.pips = input.pips
      .filter((p): p is NonNullable<GameState['pips'][number]> => !!p && typeof p === 'object')
      .slice(0, GLOBAL.MAX_PIP_SLOTS)
      .map((p) => ({slot: clampNumber(p.slot, 0, GLOBAL.MAX_PIP_SLOTS - 1, 0), prefabId: String(p.prefabId), label: String(p.label)}));
  }

  base.plugins = Array.isArray(input.plugins) ? input.plugins.filter((p): p is string => typeof p === 'string').slice(0, 30) : [];
  base.kills = Math.max(0, clampNumber(input.kills, 0, 99999, 0));
  base.timeElapsed = Math.max(0, clampNumber(input.timeElapsed, 0, 99999, 0));
  return base;
}

function clampNumber(v: unknown, min: number, max: number, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.min(max, Math.max(min, v));
}
