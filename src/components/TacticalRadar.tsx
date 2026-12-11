import type {ReactElement} from 'react';
import type {GameState} from '../game/types';

/**
 * 極簡半透明黑曜石戰術雷達（純向量 SVG，零雜訊）。
 * 以玩家為中心繪製 16m 半徑內的敵人、Boss、空拍機、敵方彈道、未觸發道具、飯盒與音效球。
 */
const RADAR_RANGE = 16;
const SIZE = 104;
const CX = SIZE / 2;
const CY = SIZE / 2;
const R = 44;

function project(dx: number, dz: number): {x: number; y: number; clamped: boolean} {
  const dist = Math.hypot(dx, dz);
  const clamped = dist > RADAR_RANGE;
  const scale = clamped ? R / Math.max(dist, 0.001) : R / RADAR_RANGE;
  return {
    x: CX + dx * scale,
    y: CY + dz * scale,
    clamped,
  };
}

export function TacticalRadar({
  state,
  onToggle,
}: {
  state: GameState;
  onToggle: () => void;
}): ReactElement {
  const px = state.player.x;
  const pz = state.player.z;
  const facing = state.player.facing;
  const fx = Math.sin(facing);
  const fz = Math.cos(facing);
  const coneLen = 18;
  const halfSpread = 0.42;
  const lx = CX + Math.sin(facing - halfSpread) * coneLen;
  const ly = CY + Math.cos(facing - halfSpread) * coneLen;
  const rx = CX + Math.sin(facing + halfSpread) * coneLen;
  const ry = CY + Math.cos(facing + halfSpread) * coneLen;

  return (
    <button
      type="button"
      onClick={onToggle}
      title="點擊或按 M 隱藏戰術雷達"
      className="group relative flex h-[104px] w-[104px] items-center justify-center rounded-full border border-[#28423d]/80 bg-[#070e12]/72 shadow-lg backdrop-blur-md transition hover:border-[#34d399]/70"
    >
      <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} className="overflow-visible">
        {/* 同心圓與十字基準線 */}
        <circle cx={CX} cy={CY} r={R} fill="none" stroke="#1e3531" strokeWidth="1" />
        <circle cx={CX} cy={CY} r={R * 0.52} fill="none" stroke="#182a27" strokeWidth="0.8" strokeDasharray="2 3" />
        <line x1={CX - R} y1={CY} x2={CX + R} y2={CY} stroke="#162624" strokeWidth="0.7" />
        <line x1={CX} y1={CY - R} x2={CX} y2={CY + R} stroke="#162624" strokeWidth="0.7" />

        {/* 玩家朝向視野扇形 */}
        <polygon points={`${CX},${CY} ${lx},${ly} ${rx},${ry}`} fill="rgba(52, 211, 153, 0.14)" />

        {/* 未觸發片場道具（琥珀菱形） */}
        {state.stageProps.map((prop) => {
          if (prop.used) return null;
          const pt = project(prop.x - px, prop.z - pz);
          return (
            <polygon
              key={prop.id}
              points={`${pt.x},${pt.y - 3} ${pt.x + 3},${pt.y} ${pt.x},${pt.y + 3} ${pt.x - 3},${pt.y}`}
              fill={prop.kind === 'dolby_console' ? '#a855f7' : prop.kind === 'boom_mic' ? '#38bdf8' : prop.kind === 'imax_projector' ? '#22d3ee' : prop.kind === 'film_crane' ? '#34d399' : '#fbbf24'}
              opacity={pt.clamped ? 0.55 : 0.9}
            />
          );
        })}

        {/* 場上音效球（天藍圓點） */}
        {state.orbs.map((orb) => {
          const pt = project(orb.x - px, orb.z - pz);
          return <circle key={orb.id} cx={pt.x} cy={pt.y} r="2.2" fill="#38bdf8" opacity="0.9" />;
        })}

        {/* 劇組飯盒補給（翠綠方塊） */}
        {state.lunchboxes.map((box) => {
          const pt = project(box.x - px, box.z - pz);
          return (
            <rect
              key={box.id}
              x={pt.x - 2.3}
              y={pt.y - 2.3}
              width="4.6"
              height="4.6"
              rx="1"
              fill="#34d399"
            />
          );
        })}

        {/* 敵方彈道（微紅光點） */}
        {state.projectiles.map((proj) => {
          const pt = project(proj.x - px, proj.z - pz);
          if (pt.clamped) return null;
          return <circle key={proj.id} cx={pt.x} cy={pt.y} r="1.4" fill="#fb7185" opacity="0.85" />;
        })}

        {/* 場上存活敵人 */}
        {state.enemies.map((e) => {
          if (!e.alive) return null;
          const pt = project(e.x - px, e.z - pz);
          if (e.kind === 'boss') {
            return (
              <g key={e.id}>
                <circle cx={pt.x} cy={pt.y} r="4.8" fill="none" stroke="#fbbf24" strokeWidth="1.2" />
                <circle cx={pt.x} cy={pt.y} r="2.6" fill="#ef4444" />
              </g>
            );
          }
          if (e.kind === 'director_drone') {
            return (
              <polygon
                key={e.id}
                points={`${pt.x},${pt.y - 3.2} ${pt.x + 2.8},${pt.y + 2.2} ${pt.x - 2.8},${pt.y + 2.2}`}
                fill="#38bdf8"
              />
            );
          }
          if (e.kind === 'stunt_car') {
            return (
              <polygon
                key={e.id}
                points={`${pt.x},${pt.y - 3.4} ${pt.x + 3.2},${pt.y + 2.4} ${pt.x},${pt.y + 0.8} ${pt.x - 3.2},${pt.y + 2.4}`}
                fill="#f59e0b"
              />
            );
          }
          if (e.kind === 'sound_engineer') {
            return (
              <polygon
                key={e.id}
                points={`${pt.x},${pt.y - 3.2} ${pt.x + 3},${pt.y} ${pt.x},${pt.y + 3.2} ${pt.x - 3},${pt.y}`}
                fill="#c084fc"
              />
            );
          }
          if (e.kind === 'camera_mech') {
            return (
              <rect
                key={e.id}
                x={pt.x - 3.2}
                y={pt.y - 3.2}
                width={6.4}
                height={6.4}
                rx={1}
                fill="#22d3ee"
                stroke="#fbbf24"
                strokeWidth="0.9"
              />
            );
          }
          if (e.kind === 'wire_assassin') {
            return (
              <polygon
                key={e.id}
                points={`${pt.x},${pt.y - 3.4} ${pt.x + 2.8},${pt.y + 2.6} ${pt.x - 2.8},${pt.y + 2.6}`}
                fill="#fb7185"
              />
            );
          }
          if (e.kind === 'boom_operator') {
            return (
              <rect
                key={e.id}
                x={pt.x - 3.5}
                y={pt.y - 2.5}
                width={7}
                height={5}
                rx={1}
                fill="#a855f7"
                stroke="#fde047"
                strokeWidth="0.8"
              />
            );
          }
          if (e.kind === 'lighting_rig') {
            return (
              <polygon
                key={e.id}
                points={`${pt.x},${pt.y - 3.6} ${pt.x + 3.2},${pt.y} ${pt.x},${pt.y + 3.6} ${pt.x - 3.2},${pt.y}`}
                fill="#67e8f9"
                stroke="#fef08a"
                strokeWidth="0.8"
              />
            );
          }
          const color = e.kind === 'pyro' ? '#fb923c' : e.kind === 'sniper' ? '#f43f5e' : '#ef4444';
          return <circle key={e.id} cx={pt.x} cy={pt.y} r={e.kind === 'heavy' || e.kind === 'sheriff' ? 3 : 2.3} fill={color} />;
        })}

        {/* 玩家本體中心點與方向箭尖 */}
        <circle cx={CX} cy={CY} r="3" fill="#34d399" />
        <line x1={CX} y1={CY} x2={CX + fx * 7} y2={CY + fz * 7} stroke="#d1fae5" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
      <span className="pointer-events-none absolute bottom-1 right-1.5 rounded bg-[#071014]/85 px-1 font-mono-nums text-[8px] font-semibold text-[#7c948c] group-hover:text-[#34d399]">
        M
      </span>
    </button>
  );
}
