import {HEAT_EVENTS, PLUGIN_RARITY} from './constants';
import type {GameState} from './types';

/**
 * 肉鴿插件（濾鏡）構築框架（§7）。
 * 插件目錄對照 GDD §7.3–7.6；效果先以可掛載的數值模擬簡化，
 * 後續可在 three／UI 層接對應演出。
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

export const PLUGIN_POOL: PluginDef[] = [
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
];

export function pluginDef(id: string): PluginDef | undefined {
  return PLUGIN_POOL.find((p) => p.id === id);
}

/** 統計某插件已取得次數（重複規則用）。 */
export function countPlugin(state: GameState, id: string): number {
  return state.plugins.filter((p) => p === id).length;
}

/** 依稀有度 × 插件權重抽樣一個插件 id。 */
function rollOne(rng: () => number, exclude: Set<string>): string {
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

/** 滾出三選一候選（不重複）。 */
export function rollPluginChoices(rng: () => number): string[] {
  const picked = new Set<string>();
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
 * 取得插件：寫入清單；重複取得依 §7.8 規則扣熱度。
 * 上限 HP 加成立即折算到当前 HP。
 */
export function applyPlugin(state: GameState, id: string): boolean {
  const def = pluginDef(id);
  if (!def) return false;
  const repeat = countPlugin(state, id);
  state.plugins.push(id);
  if (repeat > 0) {
    // 同一插件重複取得：熱度懲罰（§6.3.1 PLUGIN_REPEAT）
    state.player.heat = Math.max(0, state.player.heat + HEAT_EVENTS.PLUGIN_REPEAT * repeat);
  }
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
  return 100 + state.plugins.reduce((sum, id) => pluginDef(id)?.maxHpBonus ?? 0, 0);
}

/** 依目前插件清單彙總修正值（純函式彙總，不改狀態）。 */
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
  mod.critChance = Math.min(0.6, mod.critChance);
  return mod;
}
