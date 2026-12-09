import {PLAYER, HEAT_TIERS} from '../game/constants';
import {comboTier, heatTier} from '../game/simulation';
import type {GameState} from '../game/types';

/**
 * 戰鬥 HUD：HP / Reel / 票房熱度 / 連擊評級。
 * 對照 GDD §12.1 行動端佈局：頂部溫度計，下方 HP 條，底部剪輯滾輪與素材槽。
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

export function Hud({state}: HudProps) {
  const {player} = state;
  const tier = heatTier(player.heat);
  const combo = comboTier(player.combo);
  const hpPct = Math.max(0, Math.min(100, (player.hp / PLAYER.MAX_HP) * 100));
  const reelPct = Math.max(0, Math.min(100, (player.reel / PLAYER.MAX_REEL) * 100));
  const heatPct = Math.max(0, Math.min(100, (player.heat / HEAT_TIERS[3].max) * 100));

  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-4">
      {/* 頂部：票房熱度 */}
      <div className="flex items-center gap-3">
        <span className="text-xs tracking-widest text-[#8ba59b]">票房</span>
        <div className="h-2 flex-1 max-w-md overflow-hidden rounded bg-[#13201d]">
          <div
            className="h-full rounded transition-all"
            style={{width: `${heatPct}%`, background: heatColor(tier.id)}}
          />
        </div>
        <span className="font-mono-nums text-sm font-semibold" style={{color: heatColor(tier.id)}}>
          {tier.id}
        </span>
        <span className="font-mono-nums text-xs text-[#7f988f]">{player.heat}</span>
      </div>

      {/* 中部資訊列 */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="text-xs text-[#8ba59b]">HP</span>
          <div className="h-2.5 w-36 overflow-hidden rounded bg-[#13201d]">
            <div className="h-full rounded bg-[#ef4444]" style={{width: `${hpPct}%`}} />
          </div>
          <span className="font-mono-nums text-sm">{player.hp}</span>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-[#8ba59b]">Reel</span>
          <div className="h-2.5 w-36 overflow-hidden rounded bg-[#13201d]">
            <div className="h-full rounded bg-[#34d399]" style={{width: `${reelPct}%`}} />
          </div>
          <span className="font-mono-nums text-sm">{player.reel}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-[#8ba59b]">連擊</span>
          <span className="font-mono-nums text-sm font-semibold text-[#fbbf24]">{player.combo}</span>
          <span className="rounded bg-[#1a1811] px-1.5 py-0.5 text-xs text-[#fbbf24]">{combo.grade}</span>
        </div>
      </div>

      {/* 底部：操作說明 + 剪輯滾輪占位 + 素材槽 */}
      <div className="flex items-end justify-between">
        <div className="flex gap-2">
          {state.heldOrbs.length === 0 && (
            <span className="text-xs text-[#5e746c]">音效球槽（空）</span>
          )}
          {state.heldOrbs.map((orbId, i) => (
            <div key={`${orbId}-${i}`} className="flex h-11 w-11 items-center justify-center rounded-md border border-[#2c423b] bg-[#13201d] text-xs">
              {orbId.slice(0, 3)}
            </div>
          ))}
        </div>
        <div className="pointer-events-auto flex flex-col items-end gap-2">
          <div className="flex gap-2">
            <button className="hud-btn-press rounded-md border border-[#2c423b] bg-[#13201d] px-4 py-2 text-sm">
              跳剪
            </button>
            <button className="hud-btn-press rounded-md border border-[#2c423b] bg-[#13201d] px-4 py-2 text-sm">
              影分身
            </button>
          </div>
          <span className="text-[11px] text-[#5e746c]">
            鍵盤 WASD 移動 · 空白衝刺 · J/K 普攻 · Q/E 環視　｜　觸控：左搖桿移動 · 拖曳畫面轉鏡頭
          </span>
        </div>
      </div>
    </div>
  );
}
