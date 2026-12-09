import {useCallback, useEffect, useRef, useState} from 'react';
import {Stage, webglAvailable} from './three/stage';
import {createInitialGameState} from './game/simulation';
import type {GameState} from './game/types';
import {Hud} from './components/Hud';
import {Joystick} from './components/Joystick';

export default function App() {
  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Stage | null>(null);
  const [state, setState] = useState<GameState>(() => createInitialGameState(1));
  const [glError, setGlError] = useState<string | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    if (!webglAvailable()) {
      setGlError('目前瀏覽器未開啟 WebGL，無法載入 3D 片場。請改用支援硬體加速的桌面瀏覽器（Chrome / Edge / Safari），並確認已開啟硬體加速。');
      return;
    }

    let stage: Stage | null = null;
    try {
      stage = new Stage(containerRef.current);
      stageRef.current = stage;
    } catch (err) {
      // WebGL 上下文建立失敗時兜底，避免整頁白掉。
      console.error('Stage 初始化失敗：', err);
      setGlError('3D 渲染初始化失敗。你的裝置或瀏覽器可能不支援 WebGL，或硬體加速已關閉。');
      return;
    }

    return () => {
      stage?.dispose();
      stageRef.current = null;
    };
  }, []);

  const handleJoystick = useCallback((x: number, z: number) => {
    stageRef.current?.setTouchMove(x, z);
  }, []);

  if (glError) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#07090f] p-8">
        <div className="max-w-md rounded-xl border border-[#2c423b] bg-[#101816] p-6 text-center">
          <p className="text-lg font-semibold text-[#eef5f2]">無法啟動 3D 片場</p>
          <p className="mt-2 text-sm leading-relaxed text-[#8ba59b]">{glError}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full">
      <div ref={containerRef} className="absolute inset-0" />
      <Hud state={state} />

      {/* 行動端／觸控：左搖桿，右戰鬥按鈕 */}
      <div className="absolute bottom-6 left-5 md:bottom-8 md:left-8">
        <Joystick onChange={handleJoystick} />
      </div>
      <div className="absolute bottom-8 right-5 flex flex-col items-end gap-3 md:bottom-10 md:right-8">
        <button
          className="touch-none select-none rounded-full border border-[#2c423b] bg-[#13201d]/80 px-5 py-3 text-sm font-semibold text-[#eef5f2] active:bg-[#1d332c]"
          onPointerDown={() => stageRef.current?.queueDash()}
        >
          衝刺
        </button>
        <button
          className="touch-none select-none rounded-full border border-[#3f6b5c] bg-[#34d399]/20 px-6 py-4 text-base font-bold text-[#eef5f2] active:bg-[#34d399]/40"
          onPointerDown={() => stageRef.current?.queueAttack()}
        >
          普攻
        </button>
      </div>

      <div className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 text-center">
        <span className="text-[11px] tracking-[0.3em] text-[#5e746c]">SPLICER · 第一幕《九龍火線》· 1-1 後巷</span>
      </div>
    </div>
  );
}
