import {useEffect, useRef, useState} from 'react';
import {Stage} from './three/stage';
import {createInitialGameState} from './game/simulation';
import type {GameState} from './game/types';
import {Hud} from './components/Hud';

export default function App() {
  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Stage | null>(null);
  const [state, setState] = useState<GameState>(() => createInitialGameState(1));

  useEffect(() => {
    if (!containerRef.current) return;
    const stage = new Stage(containerRef.current);
    stageRef.current = stage;
    return () => {
      stage.dispose();
      stageRef.current = null;
    };
  }, []);

  return (
    <div className="relative h-full w-full">
      <div ref={containerRef} className="absolute inset-0" />
      <Hud state={state} />
      <div className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 text-center">
        <span className="text-[11px] tracking-[0.3em] text-[#5e746c]">SPLICER · 第一幕《九龍火線》· 1-1 後巷</span>
      </div>
    </div>
  );
}
