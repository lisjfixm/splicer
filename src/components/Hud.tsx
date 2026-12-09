import type {ReactElement} from 'react';
import {MELEE, PLAYER} from '../game/constants';
import {comboTier, getOrbDef, heatTier, maxHp} from '../game/simulation';
import {stageAt} from '../game/stages';
import {pluginDef, countPlugin} from '../game/plugins';
import type {GameState} from '../game/types';

/**
 * 戰鬥 HUD：HP / Reel / 票房熱度 / 連擊 / 音效球槽 / Boss 條 / 插件列。
 * 對照 GDD §12.1 行動端佈局：頂部溫度計與血條，底部剪輯滾輪與素材槽。
 */
interface HudProps {
  state: GameState;
  aliveCount: number;
}

function heatColor(tier: string): string {
  switch (tier) {
    case 'S++': return '#f5d0fe';
    case 'S': return '#fbbf24';
    case 'A': return '#4ade80';
    case 'B': return '#7dd3fc';
    default: return '#8ba59b';
  }
}

function Bar({pct, color, track}: {pct: number; color: string; track: string}): ReactElement {
  return (
    <div className={`h-2.5 flex-1 overflow-hidden rounded ${track}`}>
      <div className="h-full rounded transition-all" style={{width: `${pct}%`, background: color}} />
    </div>
  );
}

export function Hud({state, aliveCount}: HudProps) {
  const {player} = state;
  const tier = heatTier(player.heat);
  const combo = comboTier(player.combo);
  const hpCap = maxHp(state);
  const hpPct = Math.max(0, Math.min(100, (player.hp / hpCap) * 100));
  const reelPct = Math.max(0, Math.min(100, (player.reel / PLAYER.MAX_REEL) * 100));
  const lowHp = player.hp <= hpCap * 0.3;

  const tierMax = tier.max === Infinity ? 10000 : tier.max;
  const heatPct = Math.max(0, Math.min(100, ((player.heat - tier.min) / Math.max(1, tierMax - tier.min)) * 100));
  const comboPct = Math.max(0, Math.min(100, (player.comboTimer / MELEE.COMBO_WINDOW) * 100));

  const stage = stageAt(state.stageIndex);
  const boss = state.enemies.find((e) => e.alive && e.kind === 'boss');

  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-col gap-2 p-3 pt-3 md:p-4 md:pt-4">
      {/* 第一列：HP / Reel（貼頂） */}
      <div className="flex items-center gap-3">
        <span className={`w-8 shrink-0 text-xs ${lowHp ? 'text-[#f87171]' : 'text-[#8ba59b]'}`}>HP</span>
        <Bar pct={hpPct} color={lowHp ? '#f87171' : '#ef4444'} track="bg-[#13201d]" />
        <span className={`w-10 shrink-0 text-right font-mono-nums text-sm ${lowHp ? 'text-[#f87171]' : ''}`}>{player.hp}</span>
        <span className="w-12 shrink-0 text-xs text-[#8ba59b]">Reel</span>
        <Bar pct={reelPct} color="#34d399" track="bg-[#13201d]" />
        <span className="w-10 shrink-0 text-right font-mono-nums text-sm">{player.reel}</span>
      </div>

      {/* 第二列：票房熱度 + 連擊 + 戰況 */}
      <div className="flex items-center gap-3">
        <span className="w-8 shrink-0 text-xs tracking-widest text-[#8ba59b]">票房</span>
        <Bar pct={heatPct} color={heatColor(tier.id)} track="bg-[#13201d]" />
        <span className="w-10 shrink-0 text-right font-mono-nums text-sm font-semibold" style={{color: heatColor(tier.id)}}>
          {tier.id}
        </span>
        <div className="flex shrink-0 items-center gap-2">
          <span className="text-xs text-[#8ba59b]">連擊</span>
          <span className="font-mono-nums text-sm font-semibold text-[#fbbf24]">{player.combo}</span>
          <span className="rounded bg-[#1a1811] px-1.5 py-0.5 text-xs text-[#fbbf24]">{combo.grade}</span>
        </div>
        <span className="shrink-0 text-right font-mono-nums text-xs text-[#5e746c]">
          擊殺 {state.kills} · 剩餘 {aliveCount}
        </span>
      </div>

      {/* Boss 條 */}
      {boss && (
        <div className="flex items-center gap-2">
          <span className="w-16 shrink-0 text-xs text-[#f5d0fe]">龍哥 · 階 {state.bossPhase}</span>
          <Bar pct={(boss.hp / boss.maxHp) * 100} color="#f5d0fe" track="bg-[#20131a]" />
          <span className="w-12 shrink-0 text-right font-mono-nums text-xs text-[#f5d0fe]">{boss.hp}</span>
        </div>
      )}

      {/* 連擊窗口條 */}
      {player.combo > 0 && (
        <div className="flex items-center gap-2">
          <span className="w-8 shrink-0 text-[10px] text-[#5e746c]">窗口</span>
          <Bar pct={comboPct} color="#fbbf24" track="bg-[#13201d]" />
        </div>
      )}

      {/* 音效球槽 */}
      <div className="flex gap-2">
        {state.heldOrbs.length === 0 ? (
          <span className="text-xs text-[#5e746c]">音效球槽（空）</span>
        ) : (
          state.heldOrbs.map((orbId, i) => {
            const def = getOrbDef(orbId);
            return (
              <div key={`${orbId}-${i}`} className="flex h-10 max-w-[7rem] items-center justify-center rounded-md border border-[#2c423b] bg-[#13201d] px-2 text-center text-[11px] leading-tight text-[#e6ebf2]">
                {def?.label ?? orbId}
              </div>
            );
          })
        )}
      </div>

      {/* 已裝備插件（重複取得合併顯示次數，稀有度配色） */}
      {state.plugins.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {[...new Map(state.plugins.map((id) => [id, id])).keys()].map((id) => {
            const def = pluginDef(id);
            if (!def) return null;
            const copies = countPlugin(state, id);
            const color = def.rarity === 'legend' ? '#f5d0fe' : def.rarity === 'pro' ? '#7dd3fc' : '#8ba59b';
            return (
              <span
                key={id}
                className="rounded border bg-[#13201d] px-1.5 py-0.5 text-[10px]"
                style={{color, borderColor: `${color}55`}}
              >
                {def.name}{copies > 1 ? ` ×${copies}` : ''}
              </span>
            );
          })}
        </div>
      )}

      <div className="text-[11px] tracking-[0.25em] text-[#5e746c]">
        {stage.label} · {stage.subtitle}
      </div>
    </div>
  );
}
