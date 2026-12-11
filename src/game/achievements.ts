import {resolveSynergies} from './plugins';
import type {GameState} from './types';

/**
 * SPLICER v0.6.0 導演成就系統（64 項里程碑，涵蓋戰鬥、剪輯、構築、Boss、票房、道具、終極一刀與 IMAX 導演指令）。
 */
export type AchievementCategory = 'combat' | 'editing' | 'build' | 'boss' | 'boxOffice' | 'props';

export interface AchievementDef {
  id: string;
  title: string;
  desc: string;
  category: AchievementCategory;
  check: (state: GameState) => boolean;
}

export const ACHIEVEMENT_CATEGORIES: Record<AchievementCategory, string> = {
  combat: '片場動作',
  editing: '剪輯神技',
  build: '濾鏡構築',
  boss: '武指對決',
  boxOffice: '票房神話',
  props: '片場機關',
};

export const ACHIEVEMENTS: AchievementDef[] = [
  // 戰鬥（10）
  {id: 'first_blood', title: '開鏡第一卡', desc: '擊敗第 1 名片場對手。', category: 'combat', check: (s) => s.kills >= 1},
  {id: 'combo_15', title: '一氣呵成', desc: '單局最高連擊達到 15 層（B 級以上）。', category: 'combat', check: (s) => s.stats.maxCombo >= 15},
  {id: 'combo_35', title: '長鏡頭之神', desc: '單局最高連擊達到 35 層（S 級）。', category: 'combat', check: (s) => s.stats.maxCombo >= 35},
  {id: 'crit_20', title: '刀刀入肉', desc: '單局累計打出 20 次暴擊。', category: 'combat', check: (s) => s.stats.critHits >= 20},
  {id: 'kills_25', title: '清場專家', desc: '單局累計擊敗 25 名片場對手。', category: 'combat', check: (s) => s.kills >= 25},
  {id: 'stance_longtake', title: '三分鐘不切鏡', desc: '以「長鏡頭連斬」架式達到 25 層以上連擊。', category: 'combat', check: (s) => s.stance === 'longTake' && s.stats.maxCombo >= 25},
  {id: 'ultimate_first', title: '導演終極一刀', desc: '蓄滿終極槽並施放 1 次「導演終極一刀」。', category: 'combat', check: (s) => s.v4Stats.ultimatesCast >= 1},
  {id: 'ultimate_3', title: '金剪降世', desc: '單局施放 3 次以上「導演終極一刀」。', category: 'combat', check: (s) => s.v4Stats.ultimatesCast >= 3},
  {id: 'order_first', title: '完美執行指令', desc: '單局完成 1 項「片場即時導演指令」。', category: 'combat', check: (s) => s.v5Stats.ordersCompleted >= 1},
  {id: 'order_3', title: '首席執行副導', desc: '單局累計完成 3 項「片場即時導演指令」。', category: 'combat', check: (s) => s.v5Stats.ordersCompleted >= 3},

  // 剪輯神技（12）
  {id: 'cut_first_bullet', title: '刪掉這一幀', desc: '使用跳剪成功剪除 1 顆敵方子彈。', category: 'editing', check: (s) => s.v2Stats.bulletsCut >= 1},
  {id: 'cut_10_bullets', title: '子彈時間終結者', desc: '單局以跳剪累計剪除 10 顆敵方子彈。', category: 'editing', check: (s) => s.v2Stats.bulletsCut >= 10},
  {id: 'perfect_dodge_5', title: '極限走位', desc: '單局觸發 5 次跳剪或完美閃避。', category: 'editing', check: (s) => s.stats.perfectDodges >= 5},
  {id: 'clone_squad', title: '複製貼上軍團', desc: '單局累計召喚 6 名影分身。', category: 'editing', check: (s) => s.stats.clonesSummoned >= 6},
  {id: 'orb_master', title: '金牌混音師', desc: '單局累計投放 8 顆音效球。', category: 'editing', check: (s) => s.stats.orbsCast >= 8},
  {id: 'thunder_chain', title: '片場引雷師', desc: '施放雷鳴球觸發連鎖電擊命中。', category: 'editing', check: (s) => s.v3Stats.thunderChains >= 1},
  {id: 'rewind_save', title: '倒帶救場', desc: '施放倒帶球聚怪並回溯生命值。', category: 'editing', check: (s) => s.v3Stats.rewindsCast >= 1},
  {id: 'laser_pierce', title: '焦點破盾', desc: '施放「鎂光焦點雷射」命中敵人。', category: 'editing', check: (s) => s.v4Stats.lasersFired >= 1},
  {id: 'vinyl_reflect', title: '黑膠反彈大師', desc: '透過「黑膠刮盤震波」成功反彈敵方彈道。', category: 'editing', check: (s) => s.v4Stats.bulletsReflected >= 1},
  {id: 'vinyl_reflect_6', title: '混音台回力鏢', desc: '單局累計反彈 6 顆以上敵方彈道。', category: 'editing', check: (s) => s.v4Stats.bulletsReflected >= 6},
  {id: 'imax_flare_cast', title: '寬銀幕耀斑', desc: '施放「IMAX 耀斑衝擊」靜音並破防敵人。', category: 'editing', check: (s) => s.v5Stats.imaxFlaresCast >= 1},
  {id: 'cut_reel_cast', title: '剪片室雙刃', desc: '施放「剪片室回刃」同時回血與疊加特技護盾。', category: 'editing', check: (s) => s.v5Stats.cutReelsCast >= 1},

  // 濾鏡構築（11）
  {id: 'plugin_3', title: '剪輯台擴充', desc: '單局收集至少 3 個濾鏡插件。', category: 'build', check: (s) => s.plugins.length >= 3},
  {id: 'plugin_6', title: '滿載後製台', desc: '單局收集至少 6 個濾鏡插件。', category: 'build', check: (s) => s.plugins.length >= 6},
  {id: 'synergy_2', title: '流派成型', desc: '激活任意 1 組二件流派協同效果。', category: 'build', check: (s) => resolveSynergies(s).some((x) => x.tier >= 2)},
  {id: 'synergy_3', title: '大師剪輯流派', desc: '激活任意 1 組三件終極流派協同。', category: 'build', check: (s) => resolveSynergies(s).some((x) => x.tier >= 3)},
  {id: 'dual_synergy', title: '跨風格混剪', desc: '同時激活 2 組不同的流派協同。', category: 'build', check: (s) => resolveSynergies(s).filter((x) => x.tier >= 2).length >= 2},
  {id: 'shop_regular', title: '片場老主顧', desc: '單局在片場補給站消費 2 次以上。', category: 'build', check: (s) => s.v3Stats.shopPurchases >= 2},
  {id: 'relic_first', title: '金像獎珍藏', desc: '獲得第 1 件金像獎膠片遺物。', category: 'build', check: (s) => s.relics.length >= 1},
  {id: 'relic_3', title: '典藏片庫管理員', desc: '單局持有至少 3 件金像獎膠片遺物。', category: 'build', check: (s) => s.relics.length >= 3},
  {id: 'relic_5', title: '國家電影資料館', desc: '單局持有至少 5 件金像獎膠片遺物。', category: 'build', check: (s) => s.relics.length >= 5},
  {id: 'golden_cinema_syn', title: '巨幕金獎得主', desc: '激活「金像獎流」或「寬銀幕流」協同。', category: 'build', check: (s) => resolveSynergies(s).some((x) => (x.id === 'golden' || x.id === 'cinema') && x.tier >= 2)},
  {id: 'imax_wire_syn', title: 'IMAX 威亞制空權', desc: '激活「IMAX 巨幕流」或「威亞空戰流」協同。', category: 'build', check: (s) => resolveSynergies(s).some((x) => (x.id === 'imax' || x.id === 'wire') && x.tier >= 2)},

  // 武指對決（7）
  {id: 'reach_boss', title: '假牆攝影棚', desc: '推進至 1-6 攝影棚直面武指大師・龍哥。', category: 'boss', check: (s) => s.stageId === 'act1-6' || s.result === 'cleared'},
  {id: 'boss_break', title: '喊卡！NG 破防', desc: '擊破龍哥的 NG 破防槽。', category: 'boss', check: (s) => s.v2Stats.bossBreaks >= 1},
  {id: 'act1_clear', title: '第一幕殺青', desc: '擊敗武指大師・龍哥，完成第一幕《九龍火線》。', category: 'boss', check: (s) => s.result === 'cleared' || s.endlessLoop >= 1},
  {id: 'endless_loop', title: '導演剪輯版', desc: '進入無盡導演剪輯模式並完成至少 1 輪循環。', category: 'boss', check: (s) => s.v2Stats.endlessLoops >= 1},
  {id: 'boss_rush_clear', title: '武指連戰制霸', desc: '在「武指連戰 Boss Rush」模式擊敗龍哥。', category: 'boss', check: (s) => s.v3Stats.bossRushClears >= 1},
  {id: 'pyro_stance_clear', title: '特效組王牌', desc: '使用「爆破特效剪」架式擊敗龍哥。', category: 'boss', check: (s) => s.stance === 'pyroCut' && (s.result === 'cleared' || s.endlessLoop >= 1)},
  {id: 'shield_absorb', title: '特技護甲發威', desc: '利用特技護盾成功格擋累計 25 點以上傷害。', category: 'boss', check: (s) => s.v4Stats.shieldBlocked >= 25},

  // 票房神話（7）
  {id: 'heat_a', title: '口碑炸裂', desc: '局內票房熱度突破 3,000（A 級）。', category: 'boxOffice', check: (s) => s.player.heat >= 3000},
  {id: 'heat_s', title: '午夜場爆滿', desc: '局內票房熱度突破 6,000（S 級）。', category: 'boxOffice', check: (s) => s.player.heat >= 6000},
  {id: 'heat_spp', title: '影史神作', desc: '局內票房熱度突破 10,000（S++ 級）。', category: 'boxOffice', check: (s) => s.player.heat >= 10000},
  {id: 'director_clear', title: '瘋狂導演的認可', desc: '在「金像獎」或「瘋狂導演」難度下擊敗龍哥。', category: 'boxOffice', check: (s) => (s.result === 'cleared' || s.endlessLoop >= 1) && (s.difficulty === 'golden' || s.difficulty === 'director')},
  {id: 'mutator_clear', title: '簽署賣身契', desc: '啟用至少 2 項片場契約詞綴並完成通關。', category: 'boxOffice', check: (s) => s.mutators.length >= 2 && (s.result === 'cleared' || s.endlessLoop >= 1)},
  {id: 'glass_star_hero', title: '一鏡極限特技', desc: '啟用「脆皮大明星」契約並擊敗至少 10 名敵人。', category: 'boxOffice', check: (s) => s.mutators.includes('glassStar') && s.kills >= 10},
  {id: 'relic_hoarder_clear', title: '滿貫金獎導演', desc: '持有至少 2 件遺物並通關第一幕。', category: 'boxOffice', check: (s) => s.relics.length >= 2 && (s.result === 'cleared' || s.endlessLoop >= 1)},

  // 片場機關（9）
  {id: 'prop_first', title: '就地取材', desc: '使用任意 1 次片場互動道具（乳豬／油桶／聚光燈／吊桿／搖臂／放映機）。', category: 'props', check: (s) => s.v2Stats.propsUsed >= 1},
  {id: 'prop_3', title: '片場破壞王', desc: '單局觸發 3 次片場互動道具。', category: 'props', check: (s) => s.v2Stats.propsUsed >= 3},
  {id: 'chain_boom', title: '麥可貝附體', desc: '觸發 2 次以上畫中畫或核爆連鎖引爆。', category: 'props', check: (s) => s.v2Stats.chainReactions >= 2},
  {id: 'lunchbox_yummy', title: '開飯啦！', desc: '在戰場拾取 1 份港式片場盒飯回復體力。', category: 'props', check: (s) => s.v3Stats.lunchboxesPicked >= 1},
  {id: 'no_damage_stage', title: '零 NG 完美鏡頭', desc: '在毫髮無傷的狀態下推進到 1-2 或更後節點。', category: 'props', check: (s) => s.stageIndex >= 1 && s.v2Stats.damageTakenCount === 0},
  {id: 'crane_sweep', title: '搖臂橫掃千軍', desc: '觸發片場搖臂攝影機（film_crane）橫掃對手。', category: 'props', check: (s) => s.v4Stats.cranesTriggered >= 1},
  {id: 'crane_master', title: '攝影機即武器', desc: '單局累計觸發 2 次以上片場搖臂攝影機。', category: 'props', check: (s) => s.v4Stats.cranesTriggered >= 2},
  {id: 'projector_first', title: '70mm 首映開機', desc: '觸發 1 次「IMAX 70mm 放映機」光束橫掃。', category: 'props', check: (s) => s.v5Stats.projectorsTriggered >= 1},
  {id: 'projector_master', title: '首席放映師', desc: '單局累計觸發 2 次以上「IMAX 70mm 放映機」。', category: 'props', check: (s) => s.v5Stats.projectorsTriggered >= 2},
  // v0.6.0 新增 8 項杜比全景聲母帶成就（總計 64 項）
  {id: 'atmos_surge_first', title: '杜比母帶共鳴', desc: '在 20 連擊以上施放音效球或機關觸發母帶共鳴。', category: 'combat', check: (s) => s.v6Stats.atmosSurges >= 1},
  {id: 'atmos_surge_3', title: '全景聲主宰', desc: '單局累計觸發 3 次以上杜比母帶共鳴。', category: 'combat', check: (s) => s.v6Stats.atmosSurges >= 3},
  {id: 'atmos_bass_cast', title: '重低音清場', desc: '施放「杜比低音砲震波」擊退並清彈。', category: 'editing', check: (s) => s.v6Stats.atmosBassCast >= 1},
  {id: 'color_grade_cast', title: '達文西時間凝結', desc: '施放「調色台時間凝結」進入慢動作易碎連擊。', category: 'editing', check: (s) => s.v6Stats.colorGradesCast >= 1},
  {id: 'atmos_stance_clear', title: '全景聲剪刀手', desc: '以「杜比聲場共鳴」架式通關第一幕。', category: 'boss', check: (s) => s.stance === 'atmosSync' && (s.result === 'cleared' || s.endlessLoop >= 1)},
  {id: 'atmos_colorist_syn', title: '杜比調色大師', desc: '激活「杜比全景流」或「大師調色流」協同。', category: 'build', check: (s) => resolveSynergies(s).some((x) => (x.id === 'atmos' || x.id === 'colorist') && x.tier >= 2)},
  {id: 'console_first', title: '全景聲終混開機', desc: '觸發 1 次「杜比全景聲混音台」音浪脈衝。', category: 'props', check: (s) => s.v6Stats.consolesTriggered >= 1},
  {id: 'relic_7', title: '影史典藏巨匠', desc: '單局持有至少 7 件金像獎膠片遺物。', category: 'build', check: (s) => s.relics.length >= 7},
];

/** 評估當前局內狀態下新解鎖的成就清單。 */
export function evaluateNewAchievements(state: GameState, unlocked: ReadonlySet<string>): AchievementDef[] {
  const newly: AchievementDef[] = [];
  for (const ach of ACHIEVEMENTS) {
    if (!unlocked.has(ach.id) && ach.check(state)) {
      newly.push(ach);
    }
  }
  return newly;
}
