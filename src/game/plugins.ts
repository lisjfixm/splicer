import {HEAT_EVENTS, PLAYER, PLUGIN_RARITY} from './constants';
import type {GameState} from './types';

/**
 * 肉鴿插件（濾鏡）構築框架（§7）。
 * 插件目錄對照 GDD §7.3–7.6；效果先以可掛載的數值模擬簡化，
 * 後續可在 three／UI 層接對應演出。
 *
 * 分層紀律：本檔只做 game 純邏輯，不 import three／react。
 */
export type Rarity = keyof typeof PLUGIN_RARITY;

export interface PluginDef {
  id: string;
  name: string;
  rarity: Rarity;
  /** 稀有度內權重（§7.8.2 第一幕掉落權重） */
  weight: number;
  desc: string;
  attackBonus?: number; // 攻擊力乘算加成
  critChance?: number; // 暴擊機率 0..1
  critMultiplier?: number; // 暴擊倍率
  reelRegen?: number; // 每次命中額外回復 Reel
  moveSpeedBonus?: number; // 移速加成
  maxHpBonus?: number; // 上線 HP 加成
  damageTaken?: number; // 受傷減免 0..1
  cloneDamageScale?: number; // 分身傷害加成
  cloneLifeBonus?: number; // 分身存活秒數加成
  freezeBonus?: number; // 定身延長秒數
  orbSlotBonus?: number; // 持有音效球槽位加成
}

/** 暴擊率封頂（§4.1 暴擊上限 0.6）。 */
export const CRIT_CHANCE_CAP = 0.6;

/**
 * 重複取得同一插件的規則參數（§7.8）。
 * repeat 為本次取得前已持有次數：
 *  - 第 2～3 次持有（repeat 1～2）：依次數遞增扣熱度；
 *  - 達到上限（repeat >= PLUGIN_REPEAT_PENALTY_CAP）：不再加重熱度懲罰，
 *    改為每次少量補償 Reel，避免後期重複抽取純虧。
 */
export const PLUGIN_REPEAT_PENALTY_CAP = 3;
export const PLUGIN_REPEAT_REEL_COMPENSATION = 4;

/** 首次取得插件依稀有度給的熱度回饋（§6.3 熱度獎勵）。重複取得不給。 */
export const RARITY_HEAT_REWARD: Record<Rarity, number> = {
  free: 15,
  pro: 35,
  legend: 70,
};

export const PLUGIN_POOL: PluginDef[] = [
  // —— 既有 14 個（向後相容，id／名稱／稀有度／數值不可改）——
  {id: '01', name: '強制插幀', rarity: 'free', weight: 5, desc: '攻擊力 +10%，暴擊率 +5%。', attackBonus: 0.1, critChance: 0.05},
  {id: '02', name: '倒帶重擊', rarity: 'free', weight: 4, desc: '攻擊力 +8%，暴擊倍率 +10%。', attackBonus: 0.08, critMultiplier: 1.1},
  {id: '07', name: '覆蓋寫入', rarity: 'free', weight: 4, desc: '影分身傷害 +40%。', cloneDamageScale: 0.4},
  {id: '08', name: '反向播放', rarity: 'free', weight: 3, desc: '影分身存活 +1 秒。', cloneLifeBonus: 1.0},
  {id: '13', name: '罐頭笑聲', rarity: 'free', weight: 3, desc: '定身效果延長 0.6 秒。', freezeBonus: 0.6},
  {id: '14', name: '降噪耳機', rarity: 'free', weight: 3, desc: '受到傷害減免 15%。', damageTaken: 0.15},
  {id: '19', name: '縮圖預覽', rarity: 'free', weight: 2, desc: '命中額外回復 2 Reel，音效球槽 +1。', reelRegen: 2, orbSlotBonus: 1},
  {id: '25', name: '馬賽克打碼', rarity: 'free', weight: 2, desc: '受到傷害減免 10%。', damageTaken: 0.1},
  {id: '09', name: '藍幕摳像', rarity: 'pro', weight: 3, desc: '影分身存活 +1.5 秒，攻擊力 +5%。', cloneLifeBonus: 1.5, attackBonus: 0.05},
  {id: '10', name: '鬼影疊加', rarity: 'pro', weight: 3, desc: '暴擊率 +10%，暴擊倍率 1.8x。', critChance: 0.1, critMultiplier: 1.8},
  {id: '21', name: '4K 超清畫質', rarity: 'pro', weight: 2, desc: '攻擊力 +15%，命中額外回復 1 Reel。', attackBonus: 0.15, reelRegen: 1},
  {id: '11', name: '無限套娃', rarity: 'legend', weight: 1, desc: '分身傷害 +60%、存活 +1 秒，上限 HP +20。', cloneDamageScale: 0.6, cloneLifeBonus: 1.0, maxHpBonus: 20},
  {id: '12', name: '自動存檔備份', rarity: 'legend', weight: 1, desc: '上限 HP +25，受傷減免 10%。', maxHpBonus: 25, damageTaken: 0.1},
  {id: '30', name: '硬核字幕機', rarity: 'legend', weight: 1, desc: '攻擊力 +20%，暴擊率 +8%。', attackBonus: 0.2, critChance: 0.08},

  // —— 本次擴充：攻擊／暴擊／回復 Reel／移速／上限 HP／減傷／分身／定身／球槽 ——
  {id: '31', name: '快轉拉桿', rarity: 'free', weight: 3, desc: '移動速度 +10%。', moveSpeedBonus: 0.1},
  {id: '32', name: '留白呼吸', rarity: 'free', weight: 3, desc: '上限 HP +12。', maxHpBonus: 12},
  {id: '33', name: '素材回帶', rarity: 'free', weight: 3, desc: '命中額外回復 1 Reel。', reelRegen: 1},
  {id: '34', name: '草稿定幀', rarity: 'free', weight: 2, desc: '定身效果延長 0.4 秒。', freezeBonus: 0.4},
  {id: '35', name: '雙軌預覽', rarity: 'free', weight: 2, desc: '音效球槽 +1。', orbSlotBonus: 1},
  {id: '36', name: '快門殘影', rarity: 'free', weight: 2, desc: '影分身傷害 +25%。', cloneDamageScale: 0.25},
  {id: '37', name: '柔光濾鏡', rarity: 'free', weight: 2, desc: '受到傷害減免 8%。', damageTaken: 0.08},
  {id: '38', name: '倍速播放', rarity: 'pro', weight: 2, desc: '移動速度 +8%，攻擊力 +6%。', moveSpeedBonus: 0.08, attackBonus: 0.06},
  {id: '39', name: '雙重曝光', rarity: 'pro', weight: 2, desc: '暴擊率 +6%，影分身存活 +0.8 秒。', critChance: 0.06, cloneLifeBonus: 0.8},
  {id: '40', name: '分鏡腳本', rarity: 'pro', weight: 2, desc: '上限 HP +15，受到傷害減免 8%。', maxHpBonus: 15, damageTaken: 0.08},
  {id: '41', name: '母帶燒錄', rarity: 'legend', weight: 1, desc: '攻擊力 +15%，暴擊率 +5%，暴擊倍率 1.6x。', attackBonus: 0.15, critChance: 0.05, critMultiplier: 1.6},
  {id: '42', name: '全片一次過', rarity: 'legend', weight: 1, desc: '分身傷害 +50%，存活 +1.2 秒，移速 +5%。', cloneDamageScale: 0.5, cloneLifeBonus: 1.2, moveSpeedBonus: 0.05},
];

export function pluginDef(id: string): PluginDef | undefined {
  return PLUGIN_POOL.find((p) => p.id === id);
}

/** 統計某插件已取得次數（重複規則用）。 */
export function countPlugin(state: GameState, id: string): number {
  return state.plugins.filter((p) => p === id).length;
}

/**
 * 重複取得處罰／補償純函式（§7.8）。
 * @param repeat 本次取得前已持有次數；0 表示首次取得。
 * @returns heatDelta 為負數熱度變化（扣熱度），reelComp 為補償 Reel。
 */
export function repeatPenalty(repeat: number): {heatDelta: number; reelComp: number} {
  if (repeat <= 0) return {heatDelta: 0, reelComp: 0};
  if (repeat < PLUGIN_REPEAT_PENALTY_CAP) {
    return {heatDelta: HEAT_EVENTS.PLUGIN_REPEAT * repeat, reelComp: 0};
  }
  return {heatDelta: 0, reelComp: PLUGIN_REPEAT_REEL_COMPENSATION};
}

/** 首次取得的熱度回饋；重複取得回傳 0。 */
export function acquisitionHeatReward(def: PluginDef, repeat: number): number {
  return repeat <= 0 ? RARITY_HEAT_REWARD[def.rarity] : 0;
}

/** 依稀有度 × 插件權重抽樣一個插件 id。 */
function rollOne(rng: () => number, exclude: ReadonlySet<string>): string {
  const rarityKeys = Object.keys(PLUGIN_RARITY) as Rarity[];
  const rarityTotal = rarityKeys.reduce((sum, r) => sum + PLUGIN_RARITY[r].weight, 0);
  let roll = rng() * rarityTotal;
  let chosenRarity: Rarity = 'free';
  for (const r of rarityKeys) {
    roll -= PLUGIN_RARITY[r].weight;
    if (roll <= 0) {
      chosenRarity = r;
      break;
    }
  }
  const pool = PLUGIN_POOL.filter((p) => p.rarity === chosenRarity && !exclude.has(p.id));
  const source = pool.length > 0 ? pool : PLUGIN_POOL.filter((p) => !exclude.has(p.id));
  const total = source.reduce((sum, p) => sum + p.weight, 0);
  let w = rng() * total;
  for (const p of source) {
    w -= p.weight;
    if (w <= 0) return p.id;
  }
  return source[source.length - 1].id;
}

/**
 * 滾出三選一候選（不重複、皆在池內）。
 * @param exclude 可選排除集合（例如已持有插件）；簽名向後相容，預設空。
 */
export function rollPluginChoices(rng: () => number, exclude?: ReadonlySet<string>): string[] {
  const picked = new Set<string>(exclude ?? []);
  const choices: string[] = [];
  const count = Math.min(3, PLUGIN_POOL.length);
  while (choices.length < count) {
    const id = rollOne(rng, picked);
    if (picked.has(id)) continue;
    picked.add(id);
    choices.push(id);
  }
  return choices;
}

/**
 * 取得插件：寫入清單；重複取得依 §7.8 規則扣熱度，達上限後改補 Reel。
 * 上限 HP 加成立即折算到当前 HP。
 */
export function applyPlugin(state: GameState, id: string): boolean {
  const def = pluginDef(id);
  if (!def) return false;
  const repeat = countPlugin(state, id);
  state.plugins.push(id);

  const {heatDelta, reelComp} = repeatPenalty(repeat);
  if (heatDelta !== 0) {
    state.player.heat = Math.max(0, state.player.heat + heatDelta);
  } else if (reelComp > 0) {
    state.player.reel = Math.min(PLAYER.MAX_REEL, state.player.reel + reelComp);
  }
  state.player.heat = Math.max(0, state.player.heat + acquisitionHeatReward(def, repeat));

  if (def.maxHpBonus) {
    state.player.hp = Math.min(PLAYER_MAX_HP(state) + def.maxHpBonus, state.player.hp + def.maxHpBonus);
  }
  return true;
}

/** 彙總後的戰鬥修正（攻擊／暴擊／分身／減傷等）。 */
export interface ResolvedModifiers {
  attackBonus: number;
  critChance: number;
  critMultiplier: number;
  reelRegen: number;
  moveSpeedBonus: number;
  maxHpBonus: number;
  damageTaken: number;
  cloneDamageScale: number;
  cloneLifeBonus: number;
  freezeBonus: number;
  orbSlotBonus: number;
}

function PLAYER_MAX_HP(state: GameState): number {
  return PLAYER.MAX_HP + state.plugins.reduce((sum, id) => pluginDef(id)?.maxHpBonus ?? 0, 0);
}

/**
 * 依目前插件清單彙總修正值（純函式彙總，不改狀態）。
 * 規則：
 *  - attackBonus／reelRegen／moveSpeedBonus／maxHpBonus／cloneLifeBonus／freezeBonus／orbSlotBonus：加成疊加；
 *  - cloneDamageScale：加成疊加（基礎倍率 1）；
 *  - critMultiplier：取最大值（不疊乘）；
 *  - damageTaken：減傷相乘疊加（1-(1-a)(1-b)）；
 *  - critChance：疊加後封頂 CRIT_CHANCE_CAP。
 */
export function resolveModifiers(state: GameState): ResolvedModifiers {
  const mod: ResolvedModifiers = {
    attackBonus: 1,
    critChance: 0.1,
    critMultiplier: 1.5,
    reelRegen: 0,
    moveSpeedBonus: 0,
    maxHpBonus: 0,
    damageTaken: 0,
    cloneDamageScale: 1,
    cloneLifeBonus: 0,
    freezeBonus: 0,
    orbSlotBonus: 0,
  };
  for (const id of state.plugins) {
    const def = pluginDef(id);
    if (!def) continue;
    mod.attackBonus += def.attackBonus ?? 0;
    mod.critChance += def.critChance ?? 0;
    mod.critMultiplier = Math.max(mod.critMultiplier, def.critMultiplier ?? mod.critMultiplier);
    mod.reelRegen += def.reelRegen ?? 0;
    mod.moveSpeedBonus += def.moveSpeedBonus ?? 0;
    mod.maxHpBonus += def.maxHpBonus ?? 0;
    mod.damageTaken = 1 - (1 - mod.damageTaken) * (1 - (def.damageTaken ?? 0));
    mod.cloneDamageScale += def.cloneDamageScale ?? 0;
    mod.cloneLifeBonus += def.cloneLifeBonus ?? 0;
    mod.freezeBonus += def.freezeBonus ?? 0;
    mod.orbSlotBonus += def.orbSlotBonus ?? 0;
  }
  mod.critChance = Math.min(CRIT_CHANCE_CAP, mod.critChance);
  return mod;
}
