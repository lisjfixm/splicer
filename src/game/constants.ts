/**
 * SPLICER 全域數值常數。
 * 數值來源：《神剪手》GDD v3.0（§2.4 全域常數、§4 戰鬥、§5 音效球、§6.3 熱度、§9 第一幕）。
 * 標註【行動端】者為手機版數值；本工程先以行動端預設為主，PC 倍率保留在對照欄。
 */

/** §2.4 全域常數（行動端預設） */
export const GLOBAL = {
  DAMAGE_SCALE: 1.0,
  SPEED_SCALE: 1.0,
  MAX_ENTITY_COUNT: 48, // 行動端 48 / PC 64
  MAX_PARTICLE_COUNT: 256, // 行動端 256 / PC 512
  TICK_RATE: 30, // 行動端 30 / PC 60
  RING_BUFFER_HZ: 20, // 行動端 20 / PC 30
  RING_BUFFER_SECONDS: 2.5, // 行動端 2.5 / PC 3.0
  MAX_CLONE_COUNT: 4, // 行動端 4 / PC 6
  MAX_PIP_SLOTS: 2, // 行動端 2 / PC 3
  MAX_ORB_HELD: 2, // 行動端 2 / PC 3
} as const;

/** §4.1 玩家基礎屬性（行動端） */
export const PLAYER = {
  MAX_HP: 100,
  MAX_REEL: 120,
  START_REEL: 120,
  ATTACK_DAMAGE: [10, 10, 15] as const, // 三段普攻
  ATTACK_REEL_REGEN: 8, // 每擊回復 Reel
  ATTACK_INTERVAL: 1.2, // 攻速 次/秒
  MOVE_SPEED: 6.0,
  DASH_SPEED: 12.0,
  DASH_DURATION: 0.25,
  DASH_INVULN: 0.25, // 閃避無敵幀（行動端）
  HIT_STUN: 0.3,
  REVIVE_INVULN: 2.0,
  HIT_INVULN: 0.8, // 受擊後短暫無敵（秒）
} as const;

/** §4.3 普攻手感與命中判定常數（行動端） */
export const MELEE = {
  RANGE: 2.3, // 近身命中半徑（m）
  CONE_HALF: Math.PI / 3.6, // 命中錐半角（35°）
  COMBO_WINDOW: 3.0, // 連擊保留秒數，期間內再命中續層
  PICKUP_RADIUS: 1.4, // 音效球吸附半徑（m）
  ORB_TTL: 8.0, // 音效球生成後可抓取秒數（§5.2）
} as const;

/** §4.2 剪輯能力消耗與冷卻（行動端） */
export const ABILITIES = {
  JUMP_CUT: {reelCost: 15, cooldown: 0.5, deleteMin: 0.5, deleteMax: 1.5},
  CLONE: {reelCost: 20, cooldown: 1.0, cloneLife: 4.0, cloneDamageScale: 0.8, cloneHp: 1},
  PIP: {reelCost: 30, cooldown: 2.0, objectLife: 5.0, crossActExtraCost: 10},
  ORB_GRAB: {reelCost: 8, cooldown: 0.3, holdLife: 5.0},
  FRAME_SLOW: {reelPerSec: 5, minScale: 0.1, maxScale: 1.0},
  FRAME_FAST: {reelPerSec: 8, maxScale: 3.0},
} as const;

/** §4.5 連擊評級區間 */
export const COMBO_TIERS = [
  {min: 0, max: 4, grade: 'D', damageBonus: 0, reelBonus: 0},
  {min: 5, max: 9, grade: 'C', damageBonus: 0.05, reelBonus: 0.1},
  {min: 10, max: 19, grade: 'B', damageBonus: 0.1, reelBonus: 0.2},
  {min: 20, max: 34, grade: 'A', damageBonus: 0.2, reelBonus: 0.3},
  {min: 35, max: 49, grade: 'S', damageBonus: 0.35, reelBonus: 0.5},
  {min: 50, max: 99, grade: 'S++', damageBonus: 0.5, reelBonus: 0.8},
] as const;

/** §5.1 六大基礎音效球 */
export interface OrbDef {
  id: string;
  label: string;
  damage: number;
  /** 半徑 / 範圍描述 */
  range: string;
  /** 數值半徑（m）；0 表示單體 */
  radius: number;
  /** 是否為面前扇形（否則為自身為中心的圓範圍） */
  cone: boolean;
  duration: number;
  tags: string[];
  cooldown: number;
  dropRate: number;
}

export const ORB_CATALOG: OrbDef[] = [
  {id: 'shotgun', label: '霰彈槍轟鳴', damage: 80, range: '扇形 6m / 60°', radius: 6, cone: true, duration: 0, tags: ['貫穿'], cooldown: 1.0, dropRate: 0.5},
  {id: 'brake', label: '巴士急煞尖嘯', damage: 0, range: '半徑 3m', radius: 3, cone: false, duration: 2.0, tags: ['定身'], cooldown: 2.0, dropRate: 1.0},
  {id: 'glass', label: '玻璃碎裂聲', damage: 0, range: '半徑 3m', radius: 3, cone: false, duration: 0, tags: ['易碎'], cooldown: 1.0, dropRate: 0.8},
  {id: 'laugh', label: '罐頭笑聲', damage: 0, range: '半徑 5m', radius: 5, cone: false, duration: 1.8, tags: ['僵直', '增傷+30%'], cooldown: 2.0, dropRate: 0.4},
  {id: 'nuke', label: '麥可貝核爆', damage: 130, range: '半徑 7m', radius: 7, cone: false, duration: 0, tags: ['連鎖引爆金屬'], cooldown: 5.0, dropRate: 0.3},
  {id: 'mute', label: '靜音', damage: 0, range: '單體', radius: 0, cone: false, duration: 5.0, tags: ['無效化'], cooldown: 3.0, dropRate: 0.3},
];

/** §5.3 材質反應矩陣：音效標籤 × 材質倍率 */
export const MATERIAL_MATRIX: Record<string, Record<string, number>> = {
  貫穿: {血肉: 1.0, 金屬: 1.5, 玻璃: 2.0, 木頭: 1.0, 布料: 1.0, 能量護盾: 1.5},
  鈍擊: {血肉: 1.5, 金屬: 0.8, 玻璃: 2.5, 木頭: 1.2, 布料: 0.5, 能量護盾: 0.3},
  切割: {血肉: 1.2, 金屬: 1.0, 玻璃: 1.5, 木頭: 1.5, 布料: 2.0, 能量護盾: 1.0},
  電擊: {血肉: 1.0, 金屬: 2.0, 玻璃: 0.5, 木頭: 0.8, 布料: 0.5, 能量護盾: 2.5},
  爆炸: {血肉: 1.5, 金屬: 2.0, 玻璃: 2.0, 木頭: 1.5, 布料: 1.0, 能量護盾: 1.5},
  定身: {血肉: 1.0, 金屬: 0.5, 玻璃: 1.0, 木頭: 1.0, 布料: 1.5, 能量護盾: 0.5},
  易碎: {血肉: 1.0, 金屬: 0.3, 玻璃: 3.0, 木頭: 1.0, 布料: 0.5, 能量護盾: 0.5},
};

/** §6.3 票房熱度等級 */
export const HEAT_TIERS = [
  {id: 'C', min: 0, max: 999, reward: 1.0, reel: 1.0},
  {id: 'B', min: 1000, max: 2999, reward: 1.2, reel: 1.2},
  {id: 'A', min: 3000, max: 5999, reward: 1.5, reel: 1.5},
  {id: 'S', min: 6000, max: 9999, reward: 2.0, reel: 2.0},
  {id: 'S++', min: 10000, max: Infinity, reward: 3.0, reel: 3.0},
] as const;

/** §6.3.1 熱度增減事件 */
export const HEAT_EVENTS = {
  KILL_NORMAL: 50,
  KILL_ELITE: 150,
  KILL_BOSS: 1000,
  CRIT: 30,
  PERFECT_DODGE: 80,
  JUMP_CUT_BULLET: 100,
  ORB_HIT: 60,
  HIT_LANDED: 10,
  CHAIN_REACTION: 200,
  NEW_COMBO: 150,
  REPEAT_COMBO: -50,
  TAKE_DAMAGE: -100,
  PLUGIN_REPEAT: -80,
} as const;

/** §3.1.5 抽格慢動作／加速時序 */
export const SLOWMO = {
  DURATION: 2.0, // 慢動作持續秒數
  TIME_SCALE: 0.35, // 敵人時間流速（0.35x）
  REEL_PER_SEC: 5, // 每秒消耗 Reel（§4.2）
} as const;

/** §9.7.2 龍哥 Boss 階段分界（血量比例） */
export const BOSS_PHASES = [
  {phase: 1, above: 0.667},
  {phase: 2, above: 0.333},
  {phase: 3, above: 0},
] as const;

/** 插件稀有度權重（§7.8.1 免費 60% / 專業 30% / 傳說 10%） */
export const PLUGIN_RARITY = {
  free: {weight: 60, color: '#e6ebf2', label: '免費版'},
  pro: {weight: 30, color: '#7dd3fc', label: '專業版'},
  legend: {weight: 10, color: '#f5d0fe', label: '破解傳說'},
} as const;

/** §4.7 難度縮放 */
export const DIFFICULTY = {
  assistant: {hp: 0.8, damage: 0.6, attackSpeed: 0.9, moveSpeed: 0.9, reelDrop: 1.2},
  editor: {hp: 1.0, damage: 1.0, attackSpeed: 1.0, moveSpeed: 1.0, reelDrop: 1.0},
  golden: {hp: 1.3, damage: 1.5, attackSpeed: 1.15, moveSpeed: 1.1, reelDrop: 0.9},
  director: {hp: 1.6, damage: 2.0, attackSpeed: 1.3, moveSpeed: 1.2, reelDrop: 0.8},
} as const;

export type DifficultyId = keyof typeof DIFFICULTY;
