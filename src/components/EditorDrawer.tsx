import type {ReactElement} from 'react';
import {ACHIEVEMENT_CATEGORIES, ACHIEVEMENTS} from '../game/achievements';
import {ENEMY_CATALOG} from '../game/catalog';
import {
  MATERIAL_MATRIX,
  MUTATOR_DEFS,
  ORB_CATALOG,
  PLUGIN_RARITY,
  RELIC_CATALOG,
  STANCE_DEFS,
  SYNERGY_DEFS,
} from '../game/constants';
import {countPlugin, pluginDef, resolveCombatModifiers, resolveSynergies} from '../game/plugins';
import type {GameState} from '../game/types';
import type {AudioSettings} from '../three/audio';
import {Icon, type IconName} from './Icons';

export type DrawerTab = 'build' | 'codex' | 'achievements' | 'gallery' | 'settings';

interface EditorDrawerProps {
  open: boolean;
  tab: DrawerTab;
  onChangeTab: (tab: DrawerTab) => void;
  onClose: () => void;
  state: GameState;
  unlockedAchievements: ReadonlySet<string>;
  audioSettings: AudioSettings;
  onUpdateAudio: (patch: Partial<AudioSettings>) => void;
  autoAim: boolean;
  onToggleAutoAim: () => void;
  showRadar: boolean;
  onToggleRadar: () => void;
  camSens: number;
  onChangeCamSens: (v: number) => void;
  onResetCamera: () => void;
  onRestart: () => void;
  onBackToTitle: () => void;
}

const PROP_GALLERY = [
  {name: '發泡膠乳豬', tag: '鈍擊 + 範圍擊退', desc: '全場片場拜神道具，近距離按 F 砸飛周圍敵人並造成 38 傷害與短暫硬直。'},
  {name: '石油氣罐', tag: '爆炸 + 連鎖反應', desc: '高溫火海引爆造成 62 爆炸傷害，亦可被核爆球連鎖引爆。'},
  {name: '片場聚光燈', tag: '易碎 + 致盲凍結', desc: '高強度鎂光燈照暈 5m 內所有敵人，強制附加 4 秒易碎。'},
  {name: '收音吊桿 (v0.3.0)', tag: '牽引 + 靜默破防', desc: '碳纖三腳架收音麥克風，釋放聲波脈衝將 5.5m 內敵人拉近並靜默 3 秒，對 Boss 造成 +22 破防。'},
  {name: '片場搖臂攝影機 (v0.4.0)', tag: '鈍擊 + 易碎 + 破防', desc: '大型三輪桁架搖臂橫掃 6.5m 內所有敵人，造成 45 鈍擊傷害、附加易碎、回復 +18 Reel 並對 Boss 造成 +26 破防。'},
  {name: 'IMAX 70mm 放映機 (v0.5.0)', tag: '電擊 + 定身 + 護盾', desc: '重型三腳架雙片盤 70mm 放映機釋放 7.5m 寬銀幕光束，造成 55 電擊傷害、3s 定身、+15 護盾、+20% 終極充能並對 Boss 造成 +30 破防。'},
  {name: '杜比全景聲混音台 (v0.6.0)', tag: '清彈 + 靜音 + 母帶共鳴', desc: '廣播級傾斜混音控台與即時跳動 VU 燈柱，觸發 8.0m 全景脈衝清除敵彈、造成 60 鈍擊傷與 4s 靜音、回復 +22 Reel（杜比徽章 +32）、+24% 終極充能並計入母帶共鳴。'},
];

const MODEL_SHOWCASE = [
  {title: '神剪手主角 v0.6.0', desc: '新增背部「杜比全景聲雙聲波翼（Atmos Rear Acoustic Fins）」，搭配寬銀幕發光護目鏡、特技護盾雙層六角光環與連擊評級光環。'},
  {title: '杜比收音履帶砲車 (Boom Tank)', desc: 'v0.6.0 全新非人型履帶聲波裝甲車：雙驅動履帶、雙脈衝霓虹紫超低音單體、車頂關節化收音吊桿與 Zeppelin 防風罩麥克風。'},
  {title: '懸浮三聯燈架陣列 (Lighting Rig)', desc: 'v0.6.0 全新懸浮三角桁架燈光機：三聯菲涅爾聚光燈艙與體積光錐、中心旋轉稜鏡核心，發射三聯頻閃光束。'},
  {title: '動態 3D 片場道具系統 (v0.6.0)', desc: '70mm IMAX 放映機雙膠片盤即時旋轉、杜比混音台 6 軌 VU 燈柱即時跳動、片場搖臂紅光錄影燈實時閃爍擺動。'},
  {title: 'IMAX 攝影機甲 (Camera Mech)', desc: 'v0.5.0 全新雙足非人型重裝機甲：可動液壓雙腿、雙 IMAX 70mm 巨型鏡頭、雙肩旋轉膠捲鼓、紅光 REC 燈與雙束青金雷射砲。'},
  {title: '威亞特技殺手 (Wire Assassin)', desc: 'v0.5.0 高空雙鋼絲威亞吊索替身，配備背部快扣馬具、雙持彎刃與高速側翼突刺動作。'},
  {title: '特技飛車手 (Stunt Car)', desc: 'v0.4.0 全新非人型特技重機：雙旋轉輪胎、猩紅流線整流罩、琥珀頭燈光錐、跳動雙排氣管尾焰與俯身賽車手。'},
  {title: '音效干擾師 (Sound Engineer)', desc: '頭戴大型錄音室監聽耳機、背掛旋轉拋物面集音天線與紫青色半透明能量護盾球罩，發射吸取 Reel 的擴散音浪環。'},
  {title: '武指大師・龍哥 v0.4.0', desc: '升級金色龍角護肩飾翼與頭頂浮空旋轉金冠，搭配雙層武指法陣氣場與三段狂暴變化。'},
  {title: '空拍機鏡頭 (Director Drone)', desc: '四軸碳纖旋翼跟拍機，具備高速旋轉槳葉、下掛電影雲台鏡頭與閃爍紅光 REC 錄影燈。'},
  {title: '片場搖臂攝影機 (Film Crane)', desc: '三輪桁架長臂搭配黃銅配重塊與紅光錄影機頭，觸發後可大範圍橫掃敵群並重創 Boss 破防槽。'},
];

export function EditorDrawer({
  open,
  tab,
  onChangeTab,
  onClose,
  state,
  unlockedAchievements,
  audioSettings,
  onUpdateAudio,
  autoAim,
  onToggleAutoAim,
  showRadar,
  onToggleRadar,
  camSens,
  onChangeCamSens,
  onResetCamera,
  onRestart,
  onBackToTitle,
}: EditorDrawerProps): ReactElement | null {
  if (!open) return null;

  const mods = resolveCombatModifiers(state);
  const synergies = resolveSynergies(state);
  const uniquePlugins = [...new Set(state.plugins)];
  const stanceInfo = STANCE_DEFS[state.stance];

  const tabs: Array<{id: DrawerTab; label: string; icon: IconName}> = [
    {id: 'build', label: '構築協同', icon: 'layers'},
    {id: 'codex', label: '敵人圖鑑', icon: 'book'},
    {id: 'achievements', label: `成就 ${unlockedAchievements.size}/${ACHIEVEMENTS.length}`, icon: 'trophy'},
    {id: 'gallery', label: '片場百科', icon: 'cube'},
    {id: 'settings', label: '片場設定', icon: 'sliders'},
  ];

  return (
    <div
      className="absolute inset-0 z-40 flex items-center justify-center bg-[#05080d]/80 p-3 backdrop-blur-sm md:p-6"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#243734] bg-[#0b1216]/96 shadow-2xl">
        {/* 頂欄 */}
        <div className="flex items-center justify-between border-b border-[#1c2c2a] px-4 py-3">
          <div className="flex items-center gap-2">
            <Icon name="scissors" className="h-4 w-4 text-[#34d399]" />
            <h2 className="text-sm font-bold tracking-wider text-[#eef5f2]">剪輯室面板 · 遊戲已暫停</h2>
            {state.bossRush && (
              <span className="rounded bg-[#fbbf24]/20 px-1.5 py-0.5 text-[10px] font-semibold text-[#fbbf24]">
                武指連戰
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#243734] text-[#8ba59b] transition hover:border-[#34d399] hover:text-[#eef5f2]"
          >
            <Icon name="close" className="h-4 w-4" />
          </button>
        </div>

        {/* 五分頁籤列 */}
        <div className="flex gap-1 overflow-x-auto border-b border-[#1c2c2a] bg-[#080d10] px-3 py-2">
          {tabs.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onChangeTab(t.id)}
                className={`inline-flex shrink-0 flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold transition ${
                  active
                    ? 'border border-[#34d399]/40 bg-[#17302a] text-[#34d399]'
                    : 'text-[#7c948c] hover:bg-[#101c1a] hover:text-[#cbd5e1]'
                }`}
              >
                <Icon name={t.icon} className="h-3.5 w-3.5" />
                <span className="truncate">{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* 內容捲動區 */}
        <div className="flex-1 overflow-y-auto p-4 text-xs">
          {tab === 'build' && (
            <div className="flex flex-col gap-4">
              {/* 本局架式與導演契約 */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#1f302e] bg-[#0e171a] px-3 py-2.5">
                <div className="flex items-center gap-2">
                  <span className="inline-block h-2.5 w-2.5 rounded-full" style={{backgroundColor: stanceInfo.color}} />
                  <span className="font-bold text-[#eef5f2]">{stanceInfo.label}</span>
                  <span className="text-[11px] text-[#7c948c]">· {stanceInfo.tag}</span>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  {state.mutators.length === 0 ? (
                    <span className="text-[10px] text-[#647b74]">無附加契約</span>
                  ) : (
                    state.mutators.map((m) => (
                      <span
                        key={m}
                        className="rounded border border-[#fbbf24]/35 bg-[#231b0e] px-1.5 py-0.5 text-[10px] font-semibold text-[#fde68a]"
                      >
                        {MUTATOR_DEFS[m].label}
                      </span>
                    ))
                  )}
                </div>
              </div>

              {/* 屬性總覽 */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <StatCard label="攻擊倍率" value={`${Math.round(mods.attackBonus * 100)}%`} />
                <StatCard label="暴擊率 / 倍率" value={`${Math.round(mods.critChance * 100)}% · ${mods.critMultiplier.toFixed(1)}x`} />
                <StatCard label="受傷減免" value={`${Math.round(mods.damageTaken * 100)}%`} />
                <StatCard label="移速加成" value={`+${Math.round(mods.moveSpeedBonus * 100)}%`} />
                <StatCard label="命中額外 Reel" value={`+${mods.reelRegen}`} />
                <StatCard label="分身傷害倍率" value={`${Math.round(mods.cloneDamageScale * 100)}%`} />
                <StatCard label="畫中畫增傷" value={`+${Math.round(mods.pipDamageBonus * 100)}%`} />
                <StatCard label="擊殺回血" value={`+${mods.lifestealOnKill} HP`} />
              </div>

              {/* v0.4.0 金像獎聖物 */}
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-widest text-[#fbbf24]">
                  金像獎聖物（{state.relics?.length ?? 0}/{Object.keys(RELIC_CATALOG).length}）
                </p>
                {!state.relics || state.relics.length === 0 ? (
                  <p className="rounded-xl border border-[#1d2c2a] bg-[#0d1619] p-2.5 text-[#6c827a]">
                    尚未獲得聖物。首次擊破龍哥 NG 破防槽、進入無盡輪迴或在片場補給站開啟「金像獎神秘聖物盒」即可獲得永久被動聖物！
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {state.relics.map((rid) => {
                      const def = RELIC_CATALOG[rid];
                      if (!def) return null;
                      return (
                        <div key={rid} className="rounded-xl border border-[#fbbf24]/40 bg-[#1c170c] p-2.5">
                          <div className="flex items-center justify-between">
                            <span className="inline-flex items-center gap-1.5 font-bold text-[#fde68a]">
                              <Icon name="award" className="h-3.5 w-3.5 text-[#fbbf24]" />
                              {def.label}
                            </span>
                            <span className="text-[10px] text-[#fbbf24]">永久生效</span>
                          </div>
                          <p className="mt-1 text-[11px] text-[#d6c9a5]">{def.desc}</p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 十大流派協同 */}
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-widest text-[#7c948c]">
                  十四大流派協同（集滿 2 / 3 件不同插件激活）
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {Object.values(SYNERGY_DEFS).map((def) => {
                    const syn = synergies.find((x) => x.id === def.id);
                    const count = syn?.count ?? 0;
                    const tier = syn?.tier ?? 0;
                    return (
                      <div
                        key={def.id}
                        className={`rounded-xl border p-2.5 transition ${
                          tier >= 2 ? 'border-[#34d399]/50 bg-[#112320]' : 'border-[#1d2c2a] bg-[#0d1619]'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold" style={{color: def.color}}>{def.name}</span>
                          <span className="font-mono-nums text-[11px] text-[#9bb3aa]">
                            {count}/3 {tier >= 3 ? '· 終極激活' : tier >= 2 ? '· 已激活' : ''}
                          </span>
                        </div>
                        <p className={`mt-1 text-[11px] ${tier >= 2 ? 'text-[#d1fae5]' : 'text-[#6c827a]'}`}>{def.tier2Desc}</p>
                        <p className={`mt-0.5 text-[11px] ${tier >= 3 ? 'text-[#fde68a]' : 'text-[#546861]'}`}>{def.tier3Desc}</p>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 已持有插件 */}
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-widest text-[#7c948c]">
                  已裝備濾鏡插件（{state.plugins.length}）
                </p>
                {uniquePlugins.length === 0 ? (
                  <p className="rounded-xl border border-[#1d2c2a] bg-[#0d1619] p-3 text-[#6c827a]">
                    尚未裝備任何插件。清空當前節點波次即可進入剪輯室三選一或片場補給站！
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {uniquePlugins.map((id) => {
                      const def = pluginDef(id);
                      if (!def) return null;
                      const copies = countPlugin(state, id);
                      const rarity = PLUGIN_RARITY[def.rarity];
                      const syn = def.synergy ? SYNERGY_DEFS[def.synergy] : null;
                      return (
                        <div key={id} className="rounded-xl border border-[#223432] bg-[#0f1a1d] p-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold" style={{color: rarity.color}}>
                              {def.name}{copies > 1 ? ` ×${copies}` : ''}
                            </span>
                            <div className="flex items-center gap-1">
                              {syn && (
                                <span className="rounded px-1.5 py-0.5 text-[10px]" style={{color: syn.color, background: `${syn.color}18`}}>
                                  {syn.name}
                                </span>
                              )}
                              <span className="text-[10px]" style={{color: rarity.color}}>{rarity.label}</span>
                            </div>
                          </div>
                          <p className="mt-1 text-[11px] text-[#8ba59b]">{def.desc}</p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'codex' && (
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {Object.values(ENEMY_CATALOG).map((e) => (
                  <div key={e.kind} className="rounded-xl border border-[#1f302e] bg-[#0e171a] p-3">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#eef5f2]">{e.label}</span>
                      <span className="rounded bg-[#1a2b28] px-1.5 py-0.5 text-[10px] text-[#7dd3fc]">{e.material}</span>
                    </div>
                    <div className="mt-1 flex gap-3 font-mono-nums text-[10px] text-[#7c948c]">
                      <span>HP {e.baseHp}</span>
                      <span>傷害 {e.damage}</span>
                      <span>掉 Reel +{e.reelDrop}</span>
                    </div>
                    <p className="mt-1.5 text-[11px] text-[#9bb3aa]">{e.desc}</p>
                    <p className="mt-1 text-[11px] text-[#34d399]">對策：{e.tactic}</p>
                  </div>
                ))}
              </div>

              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-widest text-[#7c948c]">材質相剋速查表</p>
                <div className="overflow-x-auto rounded-xl border border-[#1f302e]">
                  <table className="w-full text-left font-mono-nums text-[11px]">
                    <thead className="bg-[#0e191c] text-[#8ba59b]">
                      <tr>
                        <th className="px-2 py-1.5">標籤</th>
                        <th className="px-2 py-1.5">血肉</th>
                        <th className="px-2 py-1.5">金屬</th>
                        <th className="px-2 py-1.5">玻璃</th>
                        <th className="px-2 py-1.5">布料</th>
                        <th className="px-2 py-1.5">能量護盾</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#182524]">
                      {['切割', '貫穿', '爆炸', '鈍擊', '易碎'].map((tag) => (
                        <tr key={tag} className="bg-[#0b1316]">
                          <td className="px-2 py-1.5 font-semibold text-[#eef5f2]">{tag}</td>
                          {(['血肉', '金屬', '玻璃', '布料', '能量護盾'] as const).map((mat) => {
                            const val = MATERIAL_MATRIX[tag]?.[mat] ?? 1;
                            const cls = val >= 2 ? 'text-[#fbbf24] font-bold' : val > 1 ? 'text-[#34d399]' : val < 1 ? 'text-[#64748b]' : 'text-[#94a3b8]';
                            return <td key={mat} className={`px-2 py-1.5 ${cls}`}>{val.toFixed(1)}x</td>;
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {tab === 'achievements' && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between rounded-xl border border-[#1f302e] bg-[#0e171a] px-3 py-2">
                <span className="font-semibold text-[#eef5f2]">導演里程碑總進度</span>
                <span className="font-mono-nums font-bold text-[#fbbf24]">
                  {unlockedAchievements.size} / {ACHIEVEMENTS.length}
                </span>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {ACHIEVEMENTS.map((ach) => {
                  const done = unlockedAchievements.has(ach.id);
                  return (
                    <div
                      key={ach.id}
                      className={`rounded-xl border p-2.5 ${
                        done ? 'border-[#fbbf24]/45 bg-[#1b1810]' : 'border-[#1a2726] bg-[#0c1417] opacity-75'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={`font-semibold ${done ? 'text-[#fde68a]' : 'text-[#9bb3aa]'}`}>{ach.title}</span>
                        <span className="rounded bg-[#162220] px-1.5 py-0.5 text-[10px] text-[#7c948c]">
                          {ACHIEVEMENT_CATEGORIES[ach.category]}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-[#8ba59b]">{ach.desc}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'gallery' && (
            <div className="flex flex-col gap-4">
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-widest text-[#7c948c]">3D 模型工藝升級（v0.6.0）</p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {MODEL_SHOWCASE.map((item) => (
                    <div key={item.title} className="rounded-xl border border-[#1f302e] bg-[#0e171a] p-3">
                      <p className="font-bold text-[#34d399]">{item.title}</p>
                      <p className="mt-1 text-[11px] leading-relaxed text-[#9bb3aa]">{item.desc}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-widest text-[#7c948c]">十款音效球速查</p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {ORB_CATALOG.map((orb) => (
                    <div key={orb.id} className="rounded-xl border border-[#1f302e] bg-[#0d1619] p-2.5">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[#eef5f2]">{orb.label}</span>
                        <span className="font-mono-nums text-[10px] text-[#7dd3fc]">
                          {orb.tags.join('/')} · 威力 {orb.damage}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-[#8ba59b]">範圍：{orb.range} · 冷卻 {orb.cooldown.toFixed(1)}s</p>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-widest text-[#7c948c]">五大片場互動道具</p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {PROP_GALLERY.map((prop) => (
                    <div key={prop.name} className="rounded-xl border border-[#1f302e] bg-[#0d1619] p-2.5">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-[#fde68a]">{prop.name}</span>
                        <span className="text-[10px] text-[#7c948c]">{prop.tag}</span>
                      </div>
                      <p className="mt-1 text-[11px] text-[#8ba59b]">{prop.desc}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'settings' && (
            <div className="flex flex-col gap-4">
              {/* 音訊控制 */}
              <div className="rounded-xl border border-[#1f302e] bg-[#0e171a] p-3">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#eef5f2]">音訊設定</span>
                  <button
                    type="button"
                    onClick={() => onUpdateAudio({muted: !audioSettings.muted})}
                    className="rounded-lg border border-[#2c423b] bg-[#13221f] px-2.5 py-1 text-[11px] font-semibold text-[#eef5f2]"
                  >
                    {audioSettings.muted ? '已靜音（點擊恢復）' : '音效開啟中'}
                  </button>
                </div>
                <div className="mt-3 flex flex-col gap-2.5">
                  <SliderRow label="主音量" value={audioSettings.master} onChange={(v) => onUpdateAudio({master: v})} />
                  <SliderRow label="戰鬥擬音 SFX" value={audioSettings.sfx} onChange={(v) => onUpdateAudio({sfx: v})} />
                  <SliderRow label="動態配樂 BGM" value={audioSettings.bgm} onChange={(v) => onUpdateAudio({bgm: v})} />
                </div>
              </div>

              {/* 操控與輔助 */}
              <div className="flex flex-col gap-3 rounded-xl border border-[#1f302e] bg-[#0e171a] p-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-semibold text-[#eef5f2]">普攻輔助鎖敵</p>
                    <p className="text-[11px] text-[#7c948c]">揮砍時自動微調朝向射程內最近目標</p>
                  </div>
                  <button
                    type="button"
                    onClick={onToggleAutoAim}
                    className={`rounded-lg border px-3 py-1 text-[11px] font-semibold ${
                      autoAim ? 'border-[#34d399]/60 bg-[#143028] text-[#34d399]' : 'border-[#2c423b] bg-[#111c1a] text-[#8ba59b]'
                    }`}
                  >
                    {autoAim ? '已開啟' : '已關閉'}
                  </button>
                </div>

                <div className="flex items-center justify-between border-t border-[#182725] pt-2.5">
                  <div>
                    <p className="font-semibold text-[#eef5f2]">戰術雷達（快捷鍵 M）</p>
                    <p className="text-[11px] text-[#7c948c]">顯示周圍敵人、彈道、道具與飯盒方位</p>
                  </div>
                  <button
                    type="button"
                    onClick={onToggleRadar}
                    className={`rounded-lg border px-3 py-1 text-[11px] font-semibold ${
                      showRadar ? 'border-[#34d399]/60 bg-[#143028] text-[#34d399]' : 'border-[#2c423b] bg-[#111c1a] text-[#8ba59b]'
                    }`}
                  >
                    {showRadar ? '顯示中' : '已隱藏'}
                  </button>
                </div>

                <div className="border-t border-[#182725] pt-2.5">
                  <SliderRow
                    label="鏡頭拖曳靈敏度"
                    value={(camSens - 0.4) / 1.8}
                    display={`${camSens.toFixed(1)}x`}
                    onChange={(v) => onChangeCamSens(0.4 + v * 1.8)}
                  />
                </div>

                <div className="flex justify-end border-t border-[#182725] pt-2">
                  <button
                    type="button"
                    onClick={onResetCamera}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#2c423b] bg-[#101c1a] px-3 py-1.5 text-[11px] font-semibold text-[#cbd5e1] hover:border-[#34d399]"
                  >
                    <Icon name="compass" className="h-3.5 w-3.5 text-[#34d399]" />
                    <span>重置鏡頭視角 (C)</span>
                  </button>
                </div>
              </div>

              {/* 鍵盤快捷鍵對照 */}
              <div className="rounded-xl border border-[#1f302e] bg-[#0e171a] p-3">
                <p className="mb-2 font-semibold text-[#eef5f2]">鍵盤完整快捷鍵</p>
                <div className="grid grid-cols-2 gap-1.5 text-[11px] text-[#9bb3aa]">
                  <span><kbd className="kbd">WASD</kbd> 移動 · <kbd className="kbd">Q/E</kbd> 轉鏡頭</span>
                  <span><kbd className="kbd">J / K</kbd> 三段普攻 · <kbd className="kbd">Space</kbd> 衝刺</span>
                  <span><kbd className="kbd">1 / U</kbd> 跳剪（刪子彈）</span>
                  <span><kbd className="kbd">2 / I</kbd> 影分身複製貼上</span>
                  <span><kbd className="kbd">3 / O</kbd> 畫中畫跨場借物</span>
                  <span><kbd className="kbd">4 / L</kbd> 抽格慢動作 · <kbd className="kbd">V / 5</kbd> 導演終剪</span>
                  <span><kbd className="kbd">R</kbd> 投放音效球 · <kbd className="kbd">G</kbd> 脫拍索敵</span>
                  <span><kbd className="kbd">F</kbd> 互動道具 · <kbd className="kbd">C</kbd> 鏡頭回正</span>
                  <span><kbd className="kbd">M</kbd> 切換雷達 · <kbd className="kbd">Tab</kbd> 剪輯室</span>
                  <span><kbd className="kbd">Esc</kbd> 暫停片場</span>
                </div>
              </div>

              {/* 局內控制 */}
              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onBackToTitle();
                  }}
                  className="rounded-lg border border-[#2c423b] bg-[#101c1a] px-3.5 py-2 text-xs font-semibold text-[#cbd5e1] hover:border-[#7dd3fc]"
                >
                  返回開鏡主選單
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onRestart();
                  }}
                  className="rounded-lg border border-[#ef4444]/50 bg-[#2a1215] px-3.5 py-2 text-xs font-semibold text-[#fca5a5] hover:bg-[#3a181d]"
                >
                  重新開鏡本局
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function StatCard({label, value}: {label: string; value: string}): ReactElement {
  return (
    <div className="rounded-xl border border-[#1d2c2a] bg-[#0e171a] px-2.5 py-2">
      <p className="text-[10px] text-[#7c948c]">{label}</p>
      <p className="mt-0.5 font-mono-nums text-sm font-bold text-[#eef5f2]">{value}</p>
    </div>
  );
}

function SliderRow({
  label,
  value,
  display,
  onChange,
}: {
  label: string;
  value: number;
  display?: string;
  onChange: (v: number) => void;
}): ReactElement {
  return (
    <div className="flex items-center gap-3">
      <span className="w-28 shrink-0 text-[11px] text-[#9bb3aa]">{label}</span>
      <input
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={Math.max(0, Math.min(1, value))}
        onChange={(e) => onChange(Number(e.target.value))}
        className="flex-1 accent-[#34d399]"
      />
      <span className="w-10 text-right font-mono-nums text-[11px] text-[#cbd5e1]">
        {display ?? `${Math.round(value * 100)}%`}
      </span>
    </div>
  );
}
