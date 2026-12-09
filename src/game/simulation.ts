import {
  ABILITIES,
  COMBO_TIERS,
  DIFFICULTY,
  GLOBAL,
  HEAT_EVENTS,
  HEAT_TIERS,
  MATERIAL_MATRIX,
  ORB_CATALOG,
  PLAYER,
} from './constants';
import {ENEMY_CATALOG} from './catalog';
import type {EnemyKind, EnemyState, GameState, MaterialKind} from './types';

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
  opts: {tag?: string; crit?: boolean; difficulty: keyof typeof DIFFICULTY},
): {killed: boolean; damage: number; crit: boolean} {
  const enemy = state.enemies.find((e) => e.id === enemyId);
  if (!enemy || !enemy.alive) return {killed: false, damage: 0, crit: false};

  const {damage, crit} = computeDamage(base, {
    material: enemy.material,
    tag: opts.tag,
    crit: opts.crit,
    difficulty: opts.difficulty,
  });
  enemy.hp = Math.max(0, enemy.hp - damage);
  if (enemy.hp <= 0) {
    enemy.alive = false;
    state.kills += 1;
    applyHeat(state, enemy.kind === 'boss' ? HEAT_EVENTS.KILL_BOSS : enemy.kind === 'heavy' || enemy.kind === 'sheriff' ? HEAT_EVENTS.KILL_ELITE : HEAT_EVENTS.KILL_NORMAL);
    gainReel(state, ENEMY_CATALOG[enemy.kind].reelDrop);
    return {killed: true, damage, crit};
  }
  return {killed: false, damage, crit};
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
  const base = createInitialGameState(seed ?? Number(input.seed ?? 1), input.difficulty ?? 'editor');

  const player = input.player;
  if (player && typeof player === 'object') {
    base.player.hp = clampNumber(player.hp, 0, PLAYER.MAX_HP, base.player.hp);
    base.player.reel = clampNumber(player.reel, 0, PLAYER.MAX_REEL, base.player.reel);
    base.player.combo = clampNumber(player.combo, 0, 99, 0);
    base.player.heat = Math.max(0, clampNumber(player.heat, 0, Infinity, 0));
    base.player.x = clampNumber(player.x, -999, 999, 0);
    base.player.z = clampNumber(player.z, -999, 999, 0);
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
        x: clampNumber(e.x, -999, 999, 0),
        z: clampNumber(e.z, -999, 999, 0),
        alive: e.alive !== false,
      }));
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
