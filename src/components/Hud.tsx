import type {ReactElement} from 'react';
import {BOSS_COMBAT, MELEE} from '../game/constants';
import {comboTier, heatTier, maxHp, maxReel} from '../game/simulation';
import {stageAt} from '../game/stages';
import {resolveSynergies} from '../game/plugins';
import type {GameState} from '../game/types';
import {Icon} from './Icons';

/**
 * SPLICER v0.2.0 極簡無混亂戰鬥 HUD：
 * - 頂部三欄緊湊佈局（左：HP/Reel/折疊插件膠囊；中：關卡進度與 Boss 條；右：熱度/連擊/快捷圖示）
 * - 已裝備插件與協同預設折疊為單一精緻膠囊，點擊或按 Tab 展開剪輯室，絕不遮擋 3D 戰場。
 */
interface HudProps {
  state: GameState;
  aliveCount: number;
  muted: boolean;
  onToggleMute: () => void;
  onOpenDrawer: (tab?: 'build' | 'codex' | 'achievements' | 'settings') => void;
  onTogglePause: () => void;
}

function heatColor(tier: string): string {
  switch (tier) {
    case 'S++': return '#f5d0fe';
    case 'S': return '#fbbf24';
    case 'A': return '#4ade80';
    case 'B': return '#7dd3fc';
    default: return '#94a3b8';
  }
}

function formatTimecode(sec: number): string {
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const secs = Math.floor(s % 60);
  const frames = Math.floor((s % 1) * 24);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}:${String(frames).padStart(2, '0')}`;
}

export function Hud({state, aliveCount, muted, onToggleMute, onOpenDrawer, onTogglePause}: HudProps): ReactElement {
  const {player} = state;
  const tier = heatTier(player.heat);
  const combo = comboTier(player.combo);
  const hpCap = maxHp(state);
  const hpPct = Math.max(0, Math.min(100, (player.hp / hpCap) * 100));
  const reelCap = maxReel(state);
  const reelPct = Math.max(0, Math.min(100, (player.reel / reelCap) * 100));
  const shieldPct = Math.max(0, Math.min(100, ((player.shield ?? 0) / hpCap) * 100));
  const lowHp = player.hp <= hpCap * 0.3;

  const tierMax = tier.max === Infinity ? 10000 : tier.max;
  const heatPct = Math.max(0, Math.min(100, ((player.heat - tier.min) / Math.max(1, tierMax - tier.min)) * 100));
  const comboPct = Math.max(0, Math.min(100, (player.comboTimer / MELEE.COMBO_WINDOW) * 100));

  const stage = stageAt(state.stageIndex);
  const boss = state.enemies.find((e) => e.alive && e.kind === 'boss');
  const activeSynergies = resolveSynergies(state).filter((x) => x.tier >= 2);

  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-col gap-2 p-2.5 md:p-4">
      {/* 主頂欄：三欄緊湊毛玻璃膠囊 */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        {/* 左：生命 / 膠片 / 插件折疊膠囊 */}
        <div className="pointer-events-auto flex flex-col gap-1.5 rounded-xl border border-[#243734]/80 bg-[#090f14]/78 px-3 py-2 backdrop-blur-md">
          <div className="flex items-center gap-2">
            <Icon name="heart" className={`h-3.5 w-3.5 ${lowHp ? 'text-[#f87171]' : 'text-[#ef4444]'}`} />
            <div className="relative h-2 w-24 overflow-hidden rounded-full bg-[#152220] sm:w-32">
              <div
                className="h-full rounded-full transition-all duration-150"
                style={{width: `${hpPct}%`, background: lowHp ? '#f87171' : '#ef4444'}}
              />
              {(player.shield ?? 0) > 0 && (
                <div
                  className="absolute inset-y-0 left-0 rounded-full bg-[#38bdf8]/75 transition-all duration-150"
                  style={{width: `${shieldPct}%`}}
                />
              )}
            </div>
            <span className={`w-16 text-right font-mono-nums text-xs font-semibold ${lowHp ? 'text-[#f87171]' : 'text-[#e6ebf2]'}`}>
              {player.hp}{(player.shield ?? 0) > 0 ? <span className="text-[#38bdf8]">+{player.shield}</span> : `/${hpCap}`}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <Icon name="film" className="h-3.5 w-3.5 text-[#34d399]" />
            <div className="h-2 w-24 overflow-hidden rounded-full bg-[#152220] sm:w-32">
              <div
                className="h-full rounded-full bg-[#34d399] transition-all duration-150"
                style={{width: `${reelPct}%`}}
              />
            </div>
            <span className="w-14 text-right font-mono-nums text-xs font-semibold text-[#9ef0d0]">
              {player.reel}/{reelCap}
            </span>
          </div>

          {/* 折疊式插件＆協同徽章：一鍵開啟剪輯室，畫面永不凌亂 */}
          <button
            type="button"
            onClick={() => onOpenDrawer('build')}
            className="mt-0.5 flex items-center justify-between gap-2 rounded-lg border border-[#243734] bg-[#0e1918]/90 px-2 py-1 text-[11px] text-[#9bb3aa] transition hover:border-[#34d399]/60 hover:text-[#eef5f2]"
          >
            <span className="inline-flex items-center gap-1.5">
              <Icon name="layers" className="h-3 w-3 text-[#7dd3fc]" />
              <span>插件 ×{state.plugins.length}</span>
              {(state.relics?.length ?? 0) > 0 && (
                <span className="inline-flex items-center gap-0.5 rounded bg-[#fbbf24]/15 px-1 py-0.5 text-[10px] font-semibold text-[#fbbf24]">
                  <Icon name="award" className="h-2.5 w-2.5" />
                  {state.relics.length}
                </span>
              )}
            </span>
            {activeSynergies.length > 0 ? (
              <span className="rounded bg-[#34d399]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#34d399]">
                協同 {activeSynergies.length}
              </span>
            ) : (
              <span className="font-mono-nums text-[10px] text-[#5e746c]">Tab</span>
            )}
          </button>
        </div>

        {/* 中：場記節點與時間碼 */}
        <div className="hidden flex-col items-center rounded-xl border border-[#243734]/70 bg-[#090f14]/72 px-3.5 py-1.5 backdrop-blur-md md:flex">
          <div className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.2em] text-[#cbd5e1]">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#ef4444] animate-pulse" />
            <span>{stage.label}</span>
            <span className="text-[#5e746c]">·</span>
            <span className="text-[#8ba59b]">{stage.subtitle}</span>
            {state.endlessLoop > 0 && (
              <span className="rounded bg-[#f5d0fe]/15 px-1.5 py-0.5 text-[10px] tracking-normal text-[#f5d0fe]">
                無盡 #{state.endlessLoop}
              </span>
            )}
          </div>
          <div className="mt-0.5 flex items-center gap-3 font-mono-nums text-[10px] text-[#6d857d]">
            <span>TC {formatTimecode(state.timeElapsed)}</span>
            <span>波次 {state.stageWave + 1}/{stage.waves.length}</span>
            <span>擊殺 {state.kills}</span>
            <span className="text-[#9bb3aa]">剩餘 {aliveCount}</span>
          </div>
        </div>

        {/* 右：票房熱度 + 連擊 + 精簡工具列 */}
        <div className="pointer-events-auto flex items-start gap-2">
          <div className="flex flex-col gap-1.5 rounded-xl border border-[#243734]/80 bg-[#090f14]/78 px-3 py-2 backdrop-blur-md">
            <div className="flex items-center gap-2">
              <Icon name="flame" className="h-3.5 w-3.5" />
              <div className="h-1.5 w-16 overflow-hidden rounded-full bg-[#152220] sm:w-20">
                <div className="h-full rounded-full transition-all" style={{width: `${heatPct}%`, background: heatColor(tier.id)}} />
              </div>
              <span className="w-8 text-right font-mono-nums text-xs font-bold" style={{color: heatColor(tier.id)}}>
                {tier.id}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-mono-nums text-[#8ba59b]">
                {Math.round(player.heat)} 熱度
              </span>
              {player.combo > 0 ? (
                <span className="inline-flex items-center gap-1 rounded bg-[#fbbf24]/15 px-1.5 py-0.5 font-mono-nums text-[11px] font-bold text-[#fbbf24]">
                  {player.combo} HIT · {combo.grade}
                </span>
              ) : (
                <span className="font-mono-nums text-[10px] text-[#5e746c] md:hidden">
                  剩 {aliveCount}
                </span>
              )}
            </div>
            {player.combo > 0 && (
              <div className="h-1 w-full overflow-hidden rounded-full bg-[#152220]">
                <div className="h-full bg-[#fbbf24] transition-all duration-75" style={{width: `${comboPct}%`}} />
              </div>
            )}
          </div>

          {/* 精簡三按鈕：靜音 / 剪輯室 / 暫停 */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                title={muted ? '開啟音效' : '靜音'}
                onClick={onToggleMute}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#243734] bg-[#090f14]/82 text-[#9bb3aa] backdrop-blur-md transition hover:border-[#34d399]/60 hover:text-[#eef5f2]"
              >
                <Icon name={muted ? 'volumeOff' : 'volumeOn'} className="h-4 w-4" />
              </button>
              <button
                type="button"
                title="剪輯室面板 (Tab)"
                onClick={() => onOpenDrawer('build')}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#243734] bg-[#090f14]/82 text-[#9bb3aa] backdrop-blur-md transition hover:border-[#7dd3fc]/60 hover:text-[#eef5f2]"
              >
                <Icon name="sliders" className="h-4 w-4" />
              </button>
              <button
                type="button"
                title="暫停 (Esc)"
                onClick={onTogglePause}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#243734] bg-[#090f14]/82 text-[#9bb3aa] backdrop-blur-md transition hover:border-[#fbbf24]/60 hover:text-[#eef5f2]"
              >
                <Icon name="pause" className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Boss 專屬三段血條 + NG 破防條（僅 Boss 在場時浮現） */}
      {/* v0.5.0 極簡單行片場即時導演指令膠囊 */}
      {state.directorOrder && !state.directorOrder.completed && (
        <div className="pointer-events-none mx-auto mt-1.5 flex w-fit items-center gap-2 rounded-full border border-[#22d3ee]/35 bg-[#09121a]/82 px-3 py-1 text-[11px] text-[#d8f3ff] shadow-lg backdrop-blur">
          <Icon name="clapperCheck" className="h-3.5 w-3.5 text-[#22d3ee]" />
          <span className="font-medium tracking-wide">{state.directorOrder.label}</span>
          <span className="font-mono-nums font-bold text-[#fbbf24]">
            {state.directorOrder.progress}/{state.directorOrder.target}
          </span>
        </div>
      )}

            {boss && (
        <div className="mx-auto w-full max-w-lg rounded-xl border border-[#f5d0fe]/30 bg-[#140b16]/85 px-3.5 py-2 backdrop-blur-md">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold tracking-wider text-[#f5d0fe]">
              武指大師・龍哥 · 第 {state.bossPhase} 階段
            </span>
            <span className="font-mono-nums text-[#f5d0fe]">
              {boss.staggered && boss.staggered > 0 ? (
                <span className="font-bold text-[#38bdf8]">NG 破防中 ×1.8 ({boss.staggered.toFixed(1)}s)</span>
              ) : (
                `${boss.hp} / ${boss.maxHp}`
              )}
            </span>
          </div>
          <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-[#241328]">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#f43f5e] to-[#f5d0fe] transition-all duration-150"
              style={{width: `${Math.max(0, Math.min(100, (boss.hp / boss.maxHp) * 100))}%`}}
            />
          </div>
          <div className="mt-1 flex items-center gap-2">
            <span className="text-[10px] text-[#94a3b8]">NG 破防槽</span>
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#1e1a24]">
              <div
                className="h-full rounded-full transition-all duration-100"
                style={{
                  width: `${boss.staggered && boss.staggered > 0 ? 100 : Math.min(100, ((boss.stagger ?? 0) / BOSS_COMBAT.STAGGER_MAX) * 100)}%`,
                  background: boss.staggered && boss.staggered > 0 ? '#38bdf8' : '#fbbf24',
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
