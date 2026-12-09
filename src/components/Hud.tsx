import type {ReactElement} from 'react';
import {PLAYER, HEAT_TIERS} from '../game/constants';
import {comboTier, heatTier} from '../game/simulation';
import type {GameState} from '../game/types';

/**
 * 戰鬥 HUD：HP / Reel / 票房熱度 / 連擊評級，固定貼在畫面最頂部。
 * 對照 GDD §12.1 行動端佈局：頂部溫度計與血條，底部剪輯滾輪與素材槽。
 */
interface HudProps {
  state: GameState;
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

export function Hud({state}: HudProps) {
  const {player} = state;
  const tier = heatTier(player.heat);
  const combo = comboTier(player.combo);
  const hpPct = Math.max(0, Math.min(100, (player.hp / PLAYER.MAX_HP) * 100));
  const reelPct = Math.max(0, Math.min(100, (player.reel / PLAYER.MAX_REEL) * 100));
  const heatPct = Math.max(0, Math.min(100, (player.heat / HEAT_TIERS[3].max) * 100));

  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-col gap-2 p-3 pt-3 md:p-4 md:pt-4">
      {/* 第一列：HP / Reel（貼頂） */}
      <div className="flex items-center gap-3">
        <span className="w-8 shrink-0 text-xs text-[#8ba59b]">HP</span>
        <Bar pct={hpPct} color="#ef4444" track="bg-[#13201d]" />
        <span className="w-10 shrink-0 text-right font-mono-nums text-sm">{player.hp}</span>
        <span className="w-12 shrink-0 text-xs text-[#8ba59b]">Reel</span>
        <Bar pct={reelPct} color="#34d399" track="bg-[#13201d]" />
        <span className="w-10 shrink-0 text-right font-mono-nums text-sm">{player.reel}</span>
      </div>

      {/* 第二列：票房熱度 + 連擊 */}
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
      </div>

      {/* 音效球槽 */}
      <div className="flex gap-2">
        {state.heldOrbs.length === 0 ? (
          <span className="text-xs text-[#5e746c]">音效球槽（空）</span>
        ) : (
          state.heldOrbs.map((orbId, i) => (
            <div key={`${orbId}-${i}`} className="flex h-10 w-10 items-center justify-center rounded-md border border-[#2c423b] bg-[#13201d] text-xs">
              {orbId.slice(0, 3)}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
