import {useCallback, useEffect, useRef, useState} from 'react';
import {Stage, webglAvailable} from './three/stage';
import {audio} from './three/audio';
import {
  activateFrameSlow,
  aliveCount,
  createInitialGameState,
  getOrbDef,
  normalizeSave,
  pickPlugin,
  performBasicAttack,
  stepGameState,
  summarizeRun,
  tryClone,
  tryJumpCut,
  tryPickupOrb,
  tryPip,
  useOrb,
  useOrbDesync,
} from './game/simulation';
import {stageAt} from './game/stages';
import {pluginDef, resolveModifiers} from './game/plugins';
import {ABILITIES, PLUGIN_RARITY} from './game/constants';
import type {GameState} from './game/types';
import {Hud} from './components/Hud';
import {Joystick} from './components/Joystick';

/** 遊戲邏輯 tick（§2.4 行動端 30Hz）。 */
const TICK = 1 / 30;
const SAVE_KEY = 'splicer-save-v1';

interface FloatText {
  id: number;
  text: string;
  kind: 'hit' | 'crit' | 'hurt' | 'info';
}

function loadInitial(): GameState {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) {
      const parsed = normalizeSave(JSON.parse(raw));
      if (parsed) return parsed;
    }
  } catch {
    // 存檔毀損時退回新局
  }
  return createInitialGameState(1);
}

export default function App() {
  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Stage | null>(null);
  const [state, setState] = useState<GameState>(loadInitial);
  const [glError, setGlError] = useState<string | null>(null);
  const [floats, setFloats] = useState<FloatText[]>([]);
  const [banner, setBanner] = useState<{label: string; intro: string} | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const floatSeq = useRef(0);
  const bannerTimer = useRef<number | null>(null);
  const prevBossPhase = useRef(0);

  const pushFloat = useCallback((text: string, kind: FloatText['kind']) => {
    const id = ++floatSeq.current;
    setFloats((f) => [...f.slice(-5), {id, text, kind}]);
    window.setTimeout(() => setFloats((f) => f.filter((x) => x.id !== id)), 900);
  }, []);

  const syncStage = useCallback((s: GameState) => {
    stageRef.current?.syncFromState(s);
  }, []);

  // 持久化存檔（守門於 normalizeSave）
  useEffect(() => {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(state));
    } catch {
      // 儲存空間不足時忽略
    }
  }, [state]);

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
      console.error('Stage 初始化失敗：', err);
      setGlError('3D 渲染初始化失敗。你的裝置或瀏覽器可能不支援 WebGL，或硬體加速已關閉。');
      return;
    }

    // 普攻接線：三段編號回 game 層做命中判定、連擊與熱度回饋。
    stage.onAttack = (sequence) => {
      const next = structuredClone(stateRef.current);
      const res = performBasicAttack(next, sequence);
      if (res.enemyId) {
        stageRef.current?.flashEnemy(res.enemyId, res.crit);
        const target = next.enemies.find((e) => e.id === res.enemyId);
        if (target?.kind === 'boss') audio.bossHit();
        else if (target?.kind === 'heavy' || target?.kind === 'sheriff') audio.hitHeavy();
        else audio.hit(res.crit);
        pushFloat(res.crit ? `暴擊 ${res.damage}` : `${res.damage}`, res.crit ? 'crit' : 'hit');
      }
      setState(next);
      stageRef.current && syncStage(next);
    };

    syncStage(stateRef.current);

    const timer = window.setInterval(() => {
      const next = structuredClone(stateRef.current);
      const p = stageRef.current?.readPlayer();
      if (p) {
        next.player.x = p.x;
        next.player.z = p.z;
        next.player.facing = p.facing;
      }
      stepGameState(next, TICK);
      tryPickupOrb(next); // 身邊音效球自動吸附
      setState(next);
      stageRef.current && syncStage(next);

      // 插件移速修正接線；Boss 進階段咆哮
      const mods = resolveModifiers(next);
      stageRef.current?.setSpeedScale(1 + mods.moveSpeedBonus);
      if (next.bossPhase > prevBossPhase.current) audio.bossRoar();
      prevBossPhase.current = next.bossPhase;

      // 動態配樂強度：熱度 + 連擊驅動
      const mod = Math.min(1, next.player.heat / 6000 + next.player.combo / 50);
      audio.setIntensity(mod);
    }, TICK * 1000);

    return () => {
      window.clearInterval(timer);
      stage?.dispose();
      stageRef.current = null;
    };
  }, [syncStage, pushFloat]);

  // 節點切換橫幅
  useEffect(() => {
    const stage = stageAt(state.stageIndex);
    setBanner({label: `${stage.label} · ${stage.subtitle}`, intro: stage.intro});
    if (bannerTimer.current) window.clearTimeout(bannerTimer.current);
    bannerTimer.current = window.setTimeout(() => setBanner(null), 2600);
    return () => {
      if (bannerTimer.current) window.clearTimeout(bannerTimer.current);
    };
  }, [state.stageIndex, state.stageId]);

  const ensureAudio = useCallback(() => audio.ensure(), []);

  const castOrb = useCallback((slot: number, desync = false) => {
    const next = structuredClone(stateRef.current);
    const orbId = next.heldOrbs[slot];
    const affected = desync ? useOrbDesync(next, slot) : useOrb(next, slot);
    if (affected > 0) {
      audio.cast(orbId ?? 'orb');
      if (desync) stageRef.current?.cueDesync();
      pushFloat(desync ? `脫拍命中 ${affected} 人` : `命中 ${affected} 人`, 'info');
    }
    setState(next);
    stageRef.current && syncStage(next);
  }, [syncStage, pushFloat]);

  const runAbility = useCallback((fn: (s: GameState) => boolean, okLabel: string) => {
    const next = structuredClone(stateRef.current);
    const ok = fn(next);
    if (ok) {
      audio.ui();
      pushFloat(okLabel, 'info');
    }
    setState(next);
    stageRef.current && syncStage(next);
  }, [syncStage, pushFloat]);

  const jumpCut = useCallback(() => runAbility(tryJumpCut, '跳剪'), [runAbility]);
  const clone = useCallback(() => runAbility(tryClone, '影分身貼出'), [runAbility]);
  const pip = useCallback(() => runAbility(tryPip, '畫中畫素材衝出'), [runAbility]);
  const slowmo = useCallback(() => runAbility(activateFrameSlow, '抽格慢動作'), [runAbility]);

  const restart = useCallback(() => {
    const fresh = createInitialGameState((Date.now() % 100000) + 1);
    setState(fresh);
    prevBossPhase.current = 0;
    stageRef.current?.setPlayerPosition(0, 4);
    syncStage(fresh);
    audio.ui();
  }, [syncStage]);

  const choosePlugin = useCallback((id: string) => {
    const next = structuredClone(stateRef.current);
    if (pickPlugin(next, id)) {
      audio.pickup();
      pushFloat(`取得插件「${pluginDef(id)?.name ?? id}」`, 'info');
    }
    setState(next);
    stageRef.current && syncStage(next);
  }, [syncStage, pushFloat]);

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

  const gameOver = state.result !== 'playing';
  const summary = summarizeRun(state);
  const stage = stageAt(state.stageIndex);
  const cd = state.player.abilityCooldowns;

  return (
    <div
      className="relative h-full w-full"
      onPointerDown={ensureAudio}
      onKeyDown={ensureAudio}
    >
      <div ref={containerRef} className="absolute inset-0" />
      <Hud state={state} aliveCount={aliveCount(state)} />

      {/* 浮字回饋 */}
      <div className="pointer-events-none absolute left-1/2 top-24 flex -translate-x-1/2 flex-col items-center gap-1">
        {floats.map((f) => (
          <span
            key={f.id}
            className={`font-mono-nums text-sm font-bold ${
              f.kind === 'crit' ? 'text-[#fbbf24]' : f.kind === 'hurt' ? 'text-[#f87171]' : f.kind === 'info' ? 'text-[#7dd3fc]' : 'text-[#eef5f2]'
            }`}
          >
            {f.text}
          </span>
        ))}
      </div>

      {/* 抽格慢動作：膠片齒孔邊框 */}
      {state.player.slowmo > 0 && (
        <div className="pointer-events-none absolute inset-0 border-4 border-dashed border-[#fbbf24]/50" />
      )}

      {/* 節點過場橫幅 */}
      {banner && !gameOver && (
        <div className="pointer-events-none absolute inset-x-0 top-1/3 flex flex-col items-center gap-2 text-center">
          <span className="text-xl font-bold tracking-[0.2em] text-[#eef5f2]">{banner.label}</span>
          <span className="max-w-sm text-sm text-[#8ba59b]">{banner.intro}</span>
        </div>
      )}

      {/* 行動端／觸控：左搖桿，右戰鬥按鈕 */}
      <div className="absolute bottom-6 left-5 md:bottom-8 md:left-8">
        <Joystick onChange={(x, z) => stageRef.current?.setTouchMove(x, z)} />
      </div>

      {/* 剪輯能力列 */}
      <div className="absolute bottom-28 right-5 flex flex-col items-end gap-2 md:bottom-32 md:right-8">
        <AbilityButton
          label={`跳剪 · ${ABILITIES.JUMP_CUT.reelCost}`}
          disabled={state.player.reel < ABILITIES.JUMP_CUT.reelCost || cd.jumpCut > 0}
          hint={cd.jumpCut > 0 ? `${cd.jumpCut.toFixed(1)}s` : undefined}
          onClick={jumpCut}
        />
        <AbilityButton
          label={`影分身 · ${ABILITIES.CLONE.reelCost}`}
          disabled={state.player.reel < ABILITIES.CLONE.reelCost || cd.clone > 0}
          hint={cd.clone > 0 ? `${cd.clone.toFixed(1)}s` : undefined}
          onClick={clone}
        />
        <AbilityButton
          label={`畫中畫 · ${ABILITIES.PIP.reelCost}`}
          disabled={state.player.reel < ABILITIES.PIP.reelCost || cd.pip > 0}
          hint={cd.pip > 0 ? `${cd.pip.toFixed(1)}s` : undefined}
          onClick={pip}
        />
        <AbilityButton
          label="慢動作 · 10"
          disabled={state.player.reel < 10 || cd.frameSlow > 0}
          hint={cd.frameSlow > 0 ? `${cd.frameSlow.toFixed(1)}s` : undefined}
          onClick={slowmo}
        />
        {state.heldOrbs.map((orbId, i) => (
          <div key={`${orbId}-${i}`} className="flex items-center gap-1.5">
            <button
              onClick={() => castOrb(i)}
              className="touch-none select-none rounded-full border border-[#2c423b] bg-[#13201d]/80 px-4 py-2 text-xs font-semibold text-[#eef5f2] active:bg-[#1d332c]"
            >
              投放・{getOrbDef(orbId)?.label ?? orbId}
            </button>
            <button
              onClick={() => castOrb(i, true)}
              disabled={cd.desync > 0}
              className="touch-none select-none rounded-full border border-[#7dd3fc]/40 bg-[#10202a]/80 px-2.5 py-2 text-[10px] font-semibold text-[#7dd3fc] active:bg-[#16303d] disabled:opacity-40"
            >
              脫拍{cd.desync > 0 ? ` ${cd.desync.toFixed(1)}` : ''}
            </button>
          </div>
        ))}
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

      {/* 插件三選一彈窗 */}
      {state.pendingChoices.length > 0 && !gameOver && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#07090f]/80 p-6">
          <div className="w-full max-w-md rounded-xl border border-[#2c423b] bg-[#101816] p-5">
            <p className="text-center text-lg font-bold text-[#eef5f2]">剪輯室 · 插件三選一</p>
            <p className="mt-1 text-center text-xs text-[#8ba59b]">選取一個濾鏡插件裝上你的膠片剪刀</p>
            <div className="mt-4 flex flex-col gap-3">
              {state.pendingChoices.map((id) => {
                const def = pluginDef(id);
                if (!def) return null;
                const rarity = PLUGIN_RARITY[def.rarity];
                return (
                  <button
                    key={id}
                    onClick={() => choosePlugin(id)}
                    className="rounded-lg border border-[#2c423b] bg-[#13201d] p-3 text-left active:bg-[#1d332c]"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold" style={{color: rarity.color}}>{def.name}</span>
                      <span className="text-[10px]" style={{color: rarity.color}}>{rarity.label}</span>
                    </div>
                    <p className="mt-1 text-xs text-[#8ba59b]">{def.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 結算畫面 */}
      {gameOver && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#07090f]/85 p-8">
          <div className="max-w-md rounded-xl border border-[#2c423b] bg-[#101816] p-6 text-center">
            <p className="text-xl font-bold text-[#eef5f2]">
              {summary.result === 'cleared' ? '殺青！本節順利拍完' : '鏡頭停機'}
            </p>
            <p className="mt-2 text-sm text-[#8ba59b]">
              {summary.result === 'cleared' ? '龍哥倒地，掌聲響起。' : '場上失控，導演喊卡重拍。'}
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2 text-left text-sm">
              <SummaryRow label="票房熱度" value={`${summary.boxOffice}`} />
              <SummaryRow label="累計熱度" value={`${summary.heat}`} />
              <SummaryRow label="擊殺對手" value={`${summary.kills}`} />
              <SummaryRow label="最高連擊" value={`${summary.maxCombo}`} />
              <SummaryRow label="暴擊次數" value={`${summary.critHits}`} />
              <SummaryRow label="投放音效球" value={`${summary.orbsCast}`} />
            </div>
            <p className="mt-3 text-xs text-[#5e746c]">通關節點 {summary.stagesCleared} / 4 · 用時 {summary.timeElapsed.toFixed(1)}s</p>
            <button
              onClick={restart}
              className="mt-5 rounded-full border border-[#3f6b5c] bg-[#34d399]/20 px-6 py-3 text-sm font-semibold text-[#eef5f2] active:bg-[#34d399]/40"
            >
              重新開鏡
            </button>
          </div>
        </div>
      )}

      <div className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 text-center">
        <span className="text-[11px] tracking-[0.3em] text-[#5e746c]">SPLICER · 第一幕《九龍火線》· {stage.label}</span>
      </div>
    </div>
  );
}

function AbilityButton({label, disabled, hint, onClick}: {
  label: string;
  disabled: boolean;
  hint?: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="touch-none select-none rounded-full border border-[#3f6b5c] bg-[#1d332c]/80 px-4 py-2 text-xs font-semibold text-[#eef5f2] active:bg-[#2a4a3f] disabled:opacity-40"
    >
      {label}{hint ? ` · ${hint}` : ''}
    </button>
  );
}

function SummaryRow({label, value}: {label: string; value: string}) {
  return (
    <div className="flex items-center justify-between rounded bg-[#13201d] px-3 py-2">
      <span className="text-[#8ba59b]">{label}</span>
      <span className="font-mono-nums font-semibold text-[#eef5f2]">{value}</span>
    </div>
  );
}
