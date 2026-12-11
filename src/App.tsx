import {useCallback, useEffect, useRef, useState} from 'react';
import {Stage, webglAvailable} from './three/stage';
import {audio, type AudioSettings} from './three/audio';
import {
  activateFrameSlow,
  aliveCount,
  buyShopItem,
  chooseOnePlugin,
  continueEndlessMode,
  createInitialGameState,
  findNearestProp,
  getOrbDef,
  interactNearestProp,
  normalizeSave,
  performBasicAttack,
  rerollChoices,
  stepGameState,
  summarizeRun,
  triggerDash,
  triggerDirectorCut,
  tryClone,
  tryJumpCutDetailed,
  tryPickupLunchbox,
  tryPickupOrb,
  tryPip,
  useOrb,
  useOrbDesync,
} from './game/simulation';
import {stageAt} from './game/stages';
import {pluginDef, resolveCombatModifiers, resolveSynergies} from './game/plugins';
import {ACHIEVEMENTS, evaluateNewAchievements, type AchievementDef} from './game/achievements';
import {
  ABILITIES,
  APP_VERSION,
  DIFFICULTY_META,
  MUTATOR_DEFS,
  PLUGIN_RARITY,
  RELIC_CATALOG,
  SHOP_ITEMS,
  STANCE_DEFS,
  SYNERGY_DEFS,
  type DifficultyId,
} from './game/constants';
import type {GameState, MutatorId, ScissorsStance, ShopItemId} from './game/types';
import {Hud} from './components/Hud';
import {Joystick} from './components/Joystick';
import {EditorDrawer, type DrawerTab} from './components/EditorDrawer';
import {TacticalRadar} from './components/TacticalRadar';
import {Icon, SvgDefs} from './components/Icons';

/** 遊戲邏輯 tick（30Hz 穩定時序）。 */
const TICK = 1 / 30;
const SAVE_KEY = 'splicer-save-v6';
const LEGACY_SAVE_KEYS = ['splicer-save-v5', 'splicer-save-v4', 'splicer-save-v3', 'splicer-save-v2', 'splicer-save-v1'];
const META_KEY = 'splicer-meta-v2';

interface FloatText {
  id: number;
  text: string;
  kind: 'hit' | 'crit' | 'hurt' | 'info' | 'gold' | 'heal';
}

interface MetaStore {
  bestBoxOffice: number;
  unlockedAchievements: string[];
  autoAim: boolean;
  showRadar: boolean;
  camSens: number;
}

function loadMeta(): MetaStore {
  try {
    const raw = localStorage.getItem(META_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<MetaStore>;
      return {
        bestBoxOffice: typeof p.bestBoxOffice === 'number' && Number.isFinite(p.bestBoxOffice) ? p.bestBoxOffice : 0,
        unlockedAchievements: Array.isArray(p.unlockedAchievements) ? p.unlockedAchievements.filter((x) => typeof x === 'string') : [],
        autoAim: typeof p.autoAim === 'boolean' ? p.autoAim : true,
        showRadar: typeof p.showRadar === 'boolean' ? p.showRadar : true,
        camSens: typeof p.camSens === 'number' && Number.isFinite(p.camSens) ? p.camSens : 1,
      };
    }
  } catch {
    // 忽略毀損設定
  }
  return {bestBoxOffice: 0, unlockedAchievements: [], autoAim: true, showRadar: true, camSens: 1};
}

function loadSavedRun(): GameState | null {
  try {
    const keys = [SAVE_KEY, ...LEGACY_SAVE_KEYS];
    for (const k of keys) {
      const raw = localStorage.getItem(k);
      if (raw) {
        const parsed = normalizeSave(JSON.parse(raw));
        if (parsed && parsed.result === 'playing' && (parsed.timeElapsed > 0.5 || parsed.kills > 0 || parsed.plugins.length > 0)) {
          return parsed;
        }
      }
    }
  } catch {
    // 存檔毀損時忽略
  }
  return null;
}

const DIFFICULTY_LIST: DifficultyId[] = ['assistant', 'editor', 'director', 'golden'];
const STANCE_LIST: ScissorsStance[] = ['montage', 'longTake', 'pyroCut', 'atmosSync'];
const MUTATOR_LIST: MutatorId[] = ['oneTake', 'bulletHell', 'tightReel', 'glassStar'];

export default function App() {
  const containerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Stage | null>(null);

  const [savedRun] = useState<GameState | null>(() => loadSavedRun());
  const [screen, setScreen] = useState<'title' | 'playing'>('title');
  const [titleTab, setTitleTab] = useState<'main' | 'loadout'>('main');
  const [selectedDiff, setSelectedDiff] = useState<DifficultyId>('editor');
  const [selectedStance, setSelectedStance] = useState<ScissorsStance>('montage');
  const [selectedMutators, setSelectedMutators] = useState<MutatorId[]>([]);
  const [bossRushMode, setBossRushMode] = useState(false);

  const [state, setState] = useState<GameState>(() => savedRun ?? createInitialGameState(1, 'editor'));
  const [choiceTab, setChoiceTab] = useState<'plugins' | 'shop'>('plugins');

  const [meta, setMeta] = useState<MetaStore>(loadMeta);
  const [audioSettings, setAudioSettings] = useState<AudioSettings>(() => audio.getSettings());
  const [paused, setPaused] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>('build');

  const [glError, setGlError] = useState<string | null>(null);
  const [floats, setFloats] = useState<FloatText[]>([]);
  const [banner, setBanner] = useState<{label: string; intro: string} | null>(null);
  const [hurtFlash, setHurtFlash] = useState(false);
  const [achToast, setAchToast] = useState<AchievementDef | null>(null);

  const stateRef = useRef(state);
  stateRef.current = state;
  const metaRef = useRef(meta);
  metaRef.current = meta;
  const screenRef = useRef(screen);
  screenRef.current = screen;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const drawerOpenRef = useRef(drawerOpen);
  drawerOpenRef.current = drawerOpen;

  const floatSeq = useRef(0);
  const bannerTimer = useRef<number | null>(null);
  const hurtTimer = useRef<number | null>(null);
  const toastTimer = useRef<number | null>(null);
  const prevBossPhase = useRef(0);

  const unlockedSet = new Set(meta.unlockedAchievements);

  const pushFloat = useCallback((text: string, kind: FloatText['kind']) => {
    const id = ++floatSeq.current;
    setFloats((f) => [...f.slice(-5), {id, text, kind}]);
    window.setTimeout(() => setFloats((f) => f.filter((x) => x.id !== id)), 950);
  }, []);

  const triggerHurtFeedback = useCallback((amount: number) => {
    audio.hurt();
    stageRef.current?.cueHurt();
    pushFloat(`-${amount} HP`, 'hurt');
    setHurtFlash(true);
    if (hurtTimer.current) window.clearTimeout(hurtTimer.current);
    hurtTimer.current = window.setTimeout(() => setHurtFlash(false), 380);
  }, [pushFloat]);

  const checkAchievementsAndMeta = useCallback((s: GameState) => {
    const cur = metaRef.current;
    const unlocked = new Set(cur.unlockedAchievements);
    const newly = evaluateNewAchievements(s, unlocked);
    const boxOffice = summarizeRun(s).boxOffice;
    const newBest = Math.max(cur.bestBoxOffice, boxOffice);

    if (newly.length > 0 || newBest > cur.bestBoxOffice) {
      const merged = [...cur.unlockedAchievements, ...newly.map((a) => a.id)];
      const nextMeta: MetaStore = {...cur, bestBoxOffice: newBest, unlockedAchievements: merged};
      setMeta(nextMeta);
      try {
        localStorage.setItem(META_KEY, JSON.stringify(nextMeta));
      } catch {
        // 忽略
      }
      if (newly.length > 0) {
        audio.achievement();
        setAchToast(newly[0]);
        if (toastTimer.current) window.clearTimeout(toastTimer.current);
        toastTimer.current = window.setTimeout(() => setAchToast(null), 3200);
      }
    }
  }, []);

  const syncStage = useCallback((s: GameState) => {
    stageRef.current?.syncFromState(s);
    const hex = parseInt(STANCE_DEFS[s.stance].color.replace('#', ''), 16);
    if (Number.isFinite(hex)) stageRef.current?.setStanceColor(hex);
  }, []);

  // 持久化存檔
  useEffect(() => {
    if (screen !== 'playing') return;
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(state));
    } catch {
      // 忽略
    }
  }, [state, screen]);

  // 同步設定到 Stage 與 Meta
  useEffect(() => {
    stageRef.current?.setAutoAim(meta.autoAim);
    stageRef.current?.setCameraSensitivity(meta.camSens);
    try {
      localStorage.setItem(META_KEY, JSON.stringify(meta));
    } catch {
      // 忽略
    }
  }, [meta]);

  // 彈窗開啟時自動切回插件頁籤
  useEffect(() => {
    if (state.pendingChoices.length > 0) {
      setChoiceTab('plugins');
    }
  }, [state.pendingChoices.length]);

  // 暫停、抽屜、彈窗、結算與主選單同步鎖定
  const isModalFrozen =
    screen === 'title' ||
    paused ||
    drawerOpen ||
    state.pendingChoices.length > 0 ||
    state.result !== 'playing';

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    if (screen === 'title') {
      stage.setDemoOrbit(true);
      stage.setPaused(false);
      audio.setPaused(true);
    } else {
      stage.setDemoOrbit(false);
      stage.setPaused(isModalFrozen);
      audio.setPaused(isModalFrozen);
    }
  }, [screen, isModalFrozen]);

  // 初始化 Three.js Stage 與遊戲邏輯主迴圈
  useEffect(() => {
    if (!containerRef.current) return;

    if (!webglAvailable()) {
      setGlError('目前瀏覽器未開啟 WebGL，無法載入 3D 片場。請改用支援硬體加速的瀏覽器（Chrome / Edge / Safari），並確認已開啟硬體加速。');
      return;
    }

    let stage: Stage | null = null;
    try {
      stage = new Stage(containerRef.current);
      stageRef.current = stage;
      stage.setAutoAim(metaRef.current.autoAim);
      stage.setCameraSensitivity(metaRef.current.camSens);
      stage.setDemoOrbit(screenRef.current === 'title');
    } catch (err) {
      console.error('Stage 初始化失敗：', err);
      setGlError('3D 渲染初始化失敗。你的裝置或瀏覽器可能不支援 WebGL，或硬體加速已關閉。');
      return;
    }

    // 普攻回調
    stage.onAttack = (sequence) => {
      const cur = stateRef.current;
      if (
        screenRef.current !== 'playing' ||
        pausedRef.current ||
        drawerOpenRef.current ||
        cur.pendingChoices.length > 0 ||
        cur.result !== 'playing'
      ) {
        return;
      }
      const next = structuredClone(cur);
      const pNow = stageRef.current?.readPlayer();
      if (pNow) {
        next.player.x = pNow.x;
        next.player.z = pNow.z;
        next.player.facing = pNow.facing;
      }
      const res = performBasicAttack(next, sequence);
      if (res.enemyId) {
        stageRef.current?.flashEnemy(res.enemyId, res.crit);
        const target = next.enemies.find((e) => e.id === res.enemyId);
        if (target?.kind === 'boss') audio.bossHit();
        else if (target?.kind === 'heavy' || target?.kind === 'sheriff' || target?.kind === 'pyro') audio.hitHeavy();
        else audio.hit(res.crit);

        if (res.bossBroken) {
          audio.bossBreak();
          stageRef.current?.cueBossBreak();
          pushFloat('NG 破防！×1.8 傷害', 'gold');
        } else {
          pushFloat(res.crit ? `暴擊 ${res.damage}` : `${res.damage}`, res.crit ? 'crit' : 'hit');
        }
      }
      stateRef.current = next;
      setState(next);
      syncStage(next);
      checkAchievementsAndMeta(next);
    };

    // 衝刺回調（接線無敵幀與完美閃避）
    stage.onDash = () => {
      const cur = stateRef.current;
      if (
        screenRef.current !== 'playing' ||
        pausedRef.current ||
        drawerOpenRef.current ||
        cur.pendingChoices.length > 0 ||
        cur.result !== 'playing'
      ) {
        return;
      }
      const next = structuredClone(cur);
      const pNow = stageRef.current?.readPlayer();
      if (pNow) {
        next.player.x = pNow.x;
        next.player.z = pNow.z;
        next.player.facing = pNow.facing;
      }
      const res = triggerDash(next);
      if (res.perfectDodge) {
        audio.perfectDodge();
        stageRef.current?.cuePerfectDodge();
        stageRef.current?.shake(0.14);
        pushFloat('完美閃避 +12 Reel', 'gold');
      }
      stateRef.current = next;
      setState(next);
      syncStage(next);
      checkAchievementsAndMeta(next);
    };

    syncStage(stateRef.current);

    const timer = window.setInterval(() => {
      const cur = stateRef.current;
      if (
        screenRef.current !== 'playing' ||
        pausedRef.current ||
        drawerOpenRef.current ||
        cur.pendingChoices.length > 0 ||
        cur.result !== 'playing'
      ) {
        return;
      }

      const next = structuredClone(cur);
      const prevHp = next.player.hp;
      const prevHeld = next.heldOrbs.length;
      const prevShieldBlocked = next.v4Stats?.shieldBlocked ?? 0;
      const prevRelicCount = next.relics?.length ?? 0;
      const prevOrdersCompleted = next.v5Stats?.ordersCompleted ?? 0;

      const p = stageRef.current?.readPlayer();
      if (p) {
        next.player.x = p.x;
        next.player.z = p.z;
        next.player.facing = p.facing;
      }

      stepGameState(next, TICK);
      const pickedOrb = tryPickupOrb(next);
      const pickedLunchbox = tryPickupLunchbox(next);

      if (next.player.hp < prevHp) {
        triggerHurtFeedback(prevHp - next.player.hp);
      } else if ((next.v4Stats?.shieldBlocked ?? 0) > prevShieldBlocked) {
        audio.shieldBlock();
        stageRef.current?.cueShieldBlock();
        pushFloat('護盾格擋！', 'info');
      }
      if ((next.v5Stats?.ordersCompleted ?? 0) > prevOrdersCompleted) {
        audio.orderComplete();
        stageRef.current?.cueOrderComplete();
        pushFloat('導演指令達成！+450 熱度 / +15 護盾', 'gold');
      }
      if ((next.relics?.length ?? 0) > prevRelicCount) {
        const newestRelic = next.relics[next.relics.length - 1];
        audio.relicGet();
        stageRef.current?.cueRelic();
        pushFloat(`獲得金像獎聖物「${RELIC_CATALOG[newestRelic]?.label ?? newestRelic}」`, 'gold');
      }
      if (pickedOrb && next.heldOrbs.length > prevHeld) {
        const newestOrb = next.heldOrbs[next.heldOrbs.length - 1];
        audio.pickup();
        pushFloat(`拾取「${getOrbDef(newestOrb)?.label ?? newestOrb}」`, 'info');
      }
      if (pickedLunchbox) {
        audio.heal();
        stageRef.current?.cueHeal();
        pushFloat('劇組飯盒 +25 HP · +20 Reel', 'heal');
      }

      stateRef.current = next;
      setState(next);
      syncStage(next);
      checkAchievementsAndMeta(next);

      const mods = resolveCombatModifiers(next);
      stageRef.current?.setSpeedScale(1 + mods.moveSpeedBonus);
      audio.setSlowmo(next.player.slowmo > 0);
      audio.setStage(next.stageId);

      if (next.bossPhase > prevBossPhase.current) {
        audio.bossRoar();
        stageRef.current?.shake(0.32);
        pushFloat(`龍哥進入第 ${next.bossPhase} 階段！`, 'gold');
      }
      prevBossPhase.current = next.bossPhase;

      const mod = Math.min(1, next.player.heat / 6000 + next.player.combo / 50);
      audio.setIntensity(mod);
    }, TICK * 1000);

    return () => {
      window.clearInterval(timer);
      if (bannerTimer.current) window.clearTimeout(bannerTimer.current);
      if (hurtTimer.current) window.clearTimeout(hurtTimer.current);
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
      stage?.dispose();
      stageRef.current = null;
    };
  }, [syncStage, pushFloat, triggerHurtFeedback, checkAchievementsAndMeta]);

  // 節點切換橫幅
  useEffect(() => {
    if (screen !== 'playing') return;
    const stage = stageAt(state.stageIndex);
    setBanner({
      label: `${stage.label} · ${stage.subtitle}${state.bossRush ? ' · 武指連戰' : ''}${state.endlessLoop > 0 ? ` · 無盡 #${state.endlessLoop}` : ''}`,
      intro: stage.intro,
    });
    if (bannerTimer.current) window.clearTimeout(bannerTimer.current);
    bannerTimer.current = window.setTimeout(() => setBanner(null), 2600);
    return () => {
      if (bannerTimer.current) window.clearTimeout(bannerTimer.current);
    };
  }, [state.stageIndex, state.stageId, state.endlessLoop, state.bossRush, screen]);

  const ensureAudio = useCallback(() => audio.ensure(), []);

  const castOrb = useCallback((slot: number, desync = false) => {
    const next = structuredClone(stateRef.current);
    const orbId = next.heldOrbs[slot];
    const affected = desync ? useOrbDesync(next, slot) : useOrb(next, slot);
    if (affected > 0 || orbId === 'rewind') {
      if (orbId === 'thunder') {
        audio.thunder();
        stageRef.current?.cueThunder();
      } else if (orbId === 'rewind') {
        audio.rewind();
        stageRef.current?.cueRewind();
      } else if (orbId === 'spotlight_beam') {
        audio.laser();
        stageRef.current?.cueLaser();
      } else if (orbId === 'vinyl_scratch') {
        audio.vinylScratch();
        stageRef.current?.cueVinylScratch();
      } else if (orbId === 'imax_flare') {
        audio.imaxFlare();
        stageRef.current?.cueImaxFlare();
      } else if (orbId === 'cut_reel') {
        audio.cutReel();
        stageRef.current?.cueCutReel();
      } else if (orbId === 'atmos_bass') {
        audio.atmosBass();
        stageRef.current?.cueAtmosBass();
      } else if (orbId === 'color_grade') {
        audio.colorGrade();
        stageRef.current?.cueColorGrade();
      } else {
        audio.cast(orbId ?? 'orb');
      }
      if (desync) stageRef.current?.cueDesync();
      stageRef.current?.shake(orbId === 'nuke' ? 0.35 : orbId === 'thunder' ? 0.24 : 0.16);
      pushFloat(
        orbId === 'rewind'
          ? `磁帶倒帶 +15 HP（凍結 ${affected} 人）`
          : desync
            ? `脫拍命中 ${affected} 人`
            : `投放命中 ${affected} 人`,
        orbId === 'rewind' ? 'heal' : 'info',
      );
    }
    setState(next);
    syncStage(next);
    checkAchievementsAndMeta(next);
  }, [syncStage, pushFloat, checkAchievementsAndMeta]);

  const jumpCut = useCallback(() => {
    const next = structuredClone(stateRef.current);
    const res = tryJumpCutDetailed(next);
    if (res.ok) {
      stageRef.current?.cueJumpCut(res.cutPositions);
      if (res.bulletsCut > 0) {
        audio.bulletCut();
        pushFloat(`跳剪刪彈 ×${res.bulletsCut} (+${res.bulletsCut * ABILITIES.JUMP_CUT.bulletReelRefund} Reel)`, 'gold');
      } else {
        audio.ui();
        pushFloat('跳剪閃避', 'info');
      }
      stateRef.current = next;
      setState(next);
      syncStage(next);
      checkAchievementsAndMeta(next);
    }
  }, [syncStage, pushFloat, checkAchievementsAndMeta]);

  const clone = useCallback(() => {
    const next = structuredClone(stateRef.current);
    if (tryClone(next)) {
      audio.ui();
      pushFloat('影分身貼出', 'info');
      stateRef.current = next;
      setState(next);
      syncStage(next);
      checkAchievementsAndMeta(next);
    }
  }, [syncStage, pushFloat, checkAchievementsAndMeta]);

  const pip = useCallback(() => {
    const next = structuredClone(stateRef.current);
    if (tryPip(next)) {
      audio.ui();
      const last = next.pips[next.pips.length - 1];
      pushFloat(`畫中畫・${last?.label ?? '跨場道具'}`, 'info');
      stateRef.current = next;
      setState(next);
      syncStage(next);
      checkAchievementsAndMeta(next);
    }
  }, [syncStage, pushFloat, checkAchievementsAndMeta]);

  const slowmo = useCallback(() => {
    const next = structuredClone(stateRef.current);
    if (activateFrameSlow(next)) {
      audio.ui();
      pushFloat('抽格慢動作', 'info');
      stateRef.current = next;
      setState(next);
      syncStage(next);
    }
  }, [syncStage, pushFloat]);

  const triggerUltimate = useCallback(() => {
    const next = structuredClone(stateRef.current);
    const res = triggerDirectorCut(next);
    if (res.ok) {
      audio.ultimate();
      stageRef.current?.cueUltimate();
      pushFloat(
        `導演終剪！命中 ${res.affected} 敵${res.bulletsCut > 0 ? ` · 刪彈 ×${res.bulletsCut}` : ''}`,
        'gold',
      );
      stateRef.current = next;
      setState(next);
      syncStage(next);
      checkAchievementsAndMeta(next);
    }
  }, [syncStage, pushFloat, checkAchievementsAndMeta]);

  const triggerProp = useCallback(() => {
    const next = structuredClone(stateRef.current);
    const pNow = stageRef.current?.readPlayer();
    if (pNow) {
      next.player.x = pNow.x;
      next.player.z = pNow.z;
      next.player.facing = pNow.facing;
    }
    const res = interactNearestProp(next);
    if (res.triggered && res.prop) {
      stageRef.current?.cueProp(res.prop.kind, res.prop.x, res.prop.z);
      if (res.prop.kind === 'boom_mic') audio.boomMic();
      else if (res.prop.kind === 'imax_projector') audio.projectorBeam();
      else if (res.prop.kind === 'dolby_console') audio.consolePulse();
      else if (res.prop.kind === 'film_crane') audio.craneSweep();
      else audio.cast(res.prop.kind === 'barrel' ? 'nuke' : 'shotgun');
      pushFloat(`${res.prop.label}觸發（命中 ${res.affected}）`, 'gold');
      stateRef.current = next;
      setState(next);
      syncStage(next);
      checkAchievementsAndMeta(next);
    }
  }, [syncStage, pushFloat, checkAchievementsAndMeta]);

  const toggleMutator = useCallback((id: MutatorId) => {
    setSelectedMutators((prev) => (prev.includes(id) ? prev.filter((m) => m !== id) : [...prev, id]));
  }, []);

  const startNewRun = useCallback((
    diff: DifficultyId,
    opts?: {stance?: ScissorsStance; mutators?: MutatorId[]; bossRush?: boolean},
  ) => {
    ensureAudio();
    const stance = opts?.stance ?? selectedStance;
    const mutators = opts?.mutators ?? selectedMutators;
    const bossRush = opts?.bossRush ?? bossRushMode;
    const fresh = createInitialGameState((Date.now() % 100000) + 1, diff, {
      stance,
      mutators,
      bossRush,
    });
    fresh.player.invuln = 1.2;
    stateRef.current = fresh;
    screenRef.current = 'playing';
    pausedRef.current = false;
    drawerOpenRef.current = false;
    setSelectedDiff(diff);
    setState(fresh);
    setScreen('playing');
    setPaused(false);
    setDrawerOpen(false);
    prevBossPhase.current = 0;
    stageRef.current?.setPlayerPosition(0, 4);
    stageRef.current?.resetCamera();
    syncStage(fresh);
    audio.ui();
  }, [ensureAudio, syncStage, selectedStance, selectedMutators, bossRushMode]);

  const resumeSavedRun = useCallback(() => {
    ensureAudio();
    if (savedRun) {
      setState(savedRun);
      stageRef.current?.setPlayerPosition(savedRun.player.x, savedRun.player.z);
      syncStage(savedRun);
    }
    setScreen('playing');
    setPaused(false);
    audio.ui();
  }, [ensureAudio, savedRun, syncStage]);

  const restart = useCallback(() => {
    const cur = stateRef.current;
    startNewRun(cur.difficulty, {
      stance: cur.stance,
      mutators: [...cur.mutators],
      bossRush: cur.bossRush,
    });
  }, [startNewRun]);

  const enterEndless = useCallback(() => {
    const next = structuredClone(stateRef.current);
    if (continueEndlessMode(next)) {
      prevBossPhase.current = 0;
      stageRef.current?.setPlayerPosition(0, 4);
      stateRef.current = next;
      setState(next);
      syncStage(next);
      audio.bossRoar();
      pushFloat(`無盡導演剪輯版 #${next.endlessLoop} 開鏡！`, 'gold');
      checkAchievementsAndMeta(next);
    }
  }, [syncStage, pushFloat, checkAchievementsAndMeta]);

  const choosePlugin = useCallback((id: string) => {
    const next = structuredClone(stateRef.current);
    if (chooseOnePlugin(next, id)) {
      audio.pickup();
      pushFloat(`裝備「${pluginDef(id)?.name ?? id}」`, 'gold');
      stateRef.current = next;
      setState(next);
      syncStage(next);
      checkAchievementsAndMeta(next);
    }
  }, [syncStage, pushFloat, checkAchievementsAndMeta]);

  const handleBuyShop = useCallback((itemId: ShopItemId) => {
    const next = structuredClone(stateRef.current);
    const res = buyShopItem(next, itemId);
    if (res.ok) {
      audio.shopBuy();
      if (itemId === 'lunchbox') stageRef.current?.cueHeal();
      if (itemId === 'relicBox') { audio.relicGet(); stageRef.current?.cueRelic(); }
      pushFloat(res.message, 'gold');
      stateRef.current = next;
      setState(next);
      syncStage(next);
      checkAchievementsAndMeta(next);
    } else {
      pushFloat(res.message, 'hurt');
    }
  }, [syncStage, pushFloat, checkAchievementsAndMeta]);

  const handleReroll = useCallback(() => {
    const next = structuredClone(stateRef.current);
    if (rerollChoices(next)) {
      audio.ui();
      pushFloat('已重骰濾鏡清單', 'info');
      stateRef.current = next;
      setState(next);
    }
  }, [pushFloat]);

  const updateAudio = useCallback((patch: Partial<AudioSettings>) => {
    if (patch.muted !== undefined) audio.setMuted(patch.muted);
    audio.setVolumes(patch);
    setAudioSettings(audio.getSettings());
  }, []);

  const handleResetCamera = useCallback(() => {
    stageRef.current?.resetCamera();
    audio.ui();
    pushFloat('鏡頭已回正', 'info');
  }, [pushFloat]);

  const handleToggleRadar = useCallback(() => {
    setMeta((m) => ({...m, showRadar: !m.showRadar}));
  }, []);

  // 全域鍵盤快捷鍵
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (screenRef.current !== 'playing') return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) return;

      const key = e.key.toLowerCase();
      if (key === 'tab') {
        e.preventDefault();
        setDrawerOpen((v) => !v);
        setPaused(false);
        return;
      }
      if (key === 'escape') {
        e.preventDefault();
        if (drawerOpenRef.current) {
          setDrawerOpen(false);
        } else if (stateRef.current.pendingChoices.length === 0 && stateRef.current.result === 'playing') {
          setPaused((v) => !v);
        }
        return;
      }

      if (pausedRef.current || drawerOpenRef.current || stateRef.current.pendingChoices.length > 0 || stateRef.current.result !== 'playing') {
        return;
      }

      if (key === '1' || key === 'u') jumpCut();
      else if (key === '2' || key === 'i') clone();
      else if (key === '3' || key === 'o') pip();
      else if (key === '4' || key === 'l') slowmo();
      else if (key === '5' || key === 'v') triggerUltimate();
      else if (key === 'r' && stateRef.current.heldOrbs.length > 0) castOrb(0, false);
      else if (key === 'g' && stateRef.current.heldOrbs.length > 0) castOrb(0, true);
      else if (key === 'f') triggerProp();
      else if (key === 'c') handleResetCamera();
      else if (key === 'm') handleToggleRadar();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [jumpCut, clone, pip, slowmo, triggerUltimate, castOrb, triggerProp, handleResetCamera, handleToggleRadar]);

  if (glError) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#07090f] p-8">
        <SvgDefs />
        <div className="max-w-md rounded-2xl border border-[#2c423b] bg-[#101816] p-6 text-center">
          <p className="text-lg font-semibold text-[#eef5f2]">無法啟動 3D 片場</p>
          <p className="mt-2 text-sm leading-relaxed text-[#8ba59b]">{glError}</p>
        </div>
      </div>
    );
  }

  const gameOver = state.result !== 'playing';
  const summary = summarizeRun(state);
  const cd = state.player.abilityCooldowns;
  const nearProp = screen === 'playing' && !isModalFrozen ? findNearestProp(state) : null;
  const currentSynergies = resolveSynergies(state);
  const mutatorBoxBonus = selectedMutators.reduce((sum, id) => sum + MUTATOR_DEFS[id].boxBonus, 0);
  const totalBoxMult = DIFFICULTY_META[selectedDiff].boxMult + mutatorBoxBonus + (bossRushMode ? 0.5 : 0);

  return (
    <div
      className="relative h-full w-full overflow-hidden"
      onPointerDown={ensureAudio}
      onKeyDown={ensureAudio}
    >
      <SvgDefs />
      <div ref={containerRef} className="absolute inset-0" />

      {/* 受擊紅光邊緣 */}
      {hurtFlash && (
        <div
          className="pointer-events-none absolute inset-0 z-30"
          style={{
            boxShadow: 'inset 0 0 90px 18px rgba(239, 68, 68, 0.55)',
            animation: 'hurtFlash 380ms ease-out forwards',
          }}
        />
      )}

      {/* 抽格慢動作：膠片齒孔邊框 */}
      {screen === 'playing' && state.player.slowmo > 0 && (
        <div className="film-sprocket-border pointer-events-none absolute inset-0 z-10 border-4 border-dashed border-[#fbbf24]/55" />
      )}

      {/* 成就解鎖提示條 */}
      {achToast && (
        <div className="pointer-events-none absolute left-1/2 top-20 z-50 flex -translate-x-1/2 items-center gap-2.5 rounded-xl border border-[#fbbf24]/50 bg-[#1a160c]/92 px-4 py-2.5 shadow-xl backdrop-blur-md">
          <Icon name="trophy" className="h-4 w-4 text-[#fbbf24]" />
          <div>
            <p className="text-[10px] font-semibold tracking-widest text-[#fbbf24]">成就解鎖</p>
            <p className="text-xs font-bold text-[#fef3c7]">{achToast.title} — {achToast.desc}</p>
          </div>
        </div>
      )}

      {/* 開鏡主選單（兩分頁俐落佈局，零混亂） */}
      {screen === 'title' && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-gradient-to-t from-[#05080d]/92 via-[#070b12]/62 to-[#05080d]/78 p-4">
          <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[#243734] bg-[#0a1216]/92 p-5 shadow-2xl backdrop-blur-md md:p-6">
            {/* 標題列 */}
            <div className="flex items-center justify-between border-b border-[#1c2c2a] pb-3.5">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#34d399]/50 bg-[#122b25] text-[#34d399]">
                  <Icon name="scissors" className="h-6 w-6" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h1 className="text-xl font-bold tracking-[0.14em] text-[#eef5f2] md:text-2xl">神剪手 SPLICER</h1>
                    <span className="rounded bg-[#34d399]/15 px-1.5 py-0.5 font-mono-nums text-[10px] font-semibold text-[#34d399]">
                      v{APP_VERSION}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-[#8ba59b]">即時剪輯動作肉鴿 · 第一幕《九龍火線》杜比全景聲母帶典藏版</p>
                </div>
              </div>
              <div className="hidden text-right font-mono-nums text-[11px] text-[#7c948c] sm:block">
                <p>最高票房 <span className="font-bold text-[#fbbf24]">{meta.bestBoxOffice}</span></p>
                <p>成就 <span className="font-bold text-[#34d399]">{meta.unlockedAchievements.length}/{ACHIEVEMENTS.length}</span></p>
              </div>
            </div>

            {/* 主選單雙分頁切換 */}
            <div className="mt-3.5 flex gap-1.5 rounded-xl bg-[#070d10] p-1">
              <button
                type="button"
                onClick={() => setTitleTab('main')}
                className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition ${
                  titleTab === 'main'
                    ? 'border border-[#34d399]/40 bg-[#152d28] text-[#34d399]'
                    : 'text-[#7c948c] hover:text-[#cbd5e1]'
                }`}
              >
                <Icon name="film" className="h-3.5 w-3.5" />
                <span>標準開鏡</span>
              </button>
              <button
                type="button"
                onClick={() => setTitleTab('loadout')}
                className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition ${
                  titleTab === 'loadout'
                    ? 'border border-[#34d399]/40 bg-[#152d28] text-[#34d399]'
                    : 'text-[#7c948c] hover:text-[#cbd5e1]'
                }`}
              >
                <Icon name="contract" className="h-3.5 w-3.5" />
                <span>
                  架式與契約{selectedMutators.length > 0 ? ` (${selectedMutators.length})` : ''}
                </span>
              </button>
            </div>

            {titleTab === 'main' ? (
              <div className="mt-3.5">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-widest text-[#7c948c]">選擇執導難度</p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {DIFFICULTY_LIST.map((id) => {
                    const info = DIFFICULTY_META[id];
                    const active = selectedDiff === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setSelectedDiff(id)}
                        className={`rounded-xl border p-2.5 text-left transition ${
                          active
                            ? 'border-[#34d399] bg-[#132b26] shadow-inner'
                            : 'border-[#1f302e] bg-[#0e181b] hover:border-[#34544c]'
                        }`}
                      >
                        <p className={`text-xs font-bold ${active ? 'text-[#34d399]' : 'text-[#eef5f2]'}`}>{info.label}</p>
                        <p className="mt-0.5 text-[10px] text-[#7c948c]">{info.tag}</p>
                        <p className="mt-1 font-mono-nums text-[10px] text-[#fbbf24]">票房 ×{info.boxMult.toFixed(1)}</p>
                      </button>
                    );
                  })}
                </div>
                <p className="mt-2 text-xs text-[#9bb3aa]">{DIFFICULTY_META[selectedDiff].desc}</p>

                {/* 武指連戰模式切換 */}
                <button
                  type="button"
                  onClick={() => setBossRushMode((v) => !v)}
                  className={`mt-3 flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left transition ${
                    bossRushMode
                      ? 'border-[#fbbf24]/60 bg-[#221a0d] text-[#fde68a]'
                      : 'border-[#1f302e] bg-[#0d1619] text-[#9bb3aa] hover:border-[#34544c]'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <Icon name="crown" className={`h-4 w-4 ${bossRushMode ? 'text-[#fbbf24]' : 'text-[#6d857d]'}`} />
                    <div>
                      <p className="text-xs font-bold">武指連戰 Boss Rush</p>
                      <p className="text-[10px] opacity-80">直入九龍冰室直面龍哥與特技精英聯軍，開局即贈 400 熱度（票房 +0.5x）</p>
                    </div>
                  </div>
                  <span className={`rounded px-2 py-0.5 text-[10px] font-bold ${bossRushMode ? 'bg-[#fbbf24]/25 text-[#fde68a]' : 'bg-[#172422] text-[#7c948c]'}`}>
                    {bossRushMode ? '已啟用' : '關閉'}
                  </span>
                </button>
              </div>
            ) : (
              <div className="mt-3.5 flex flex-col gap-3">
                {/* 剪刀三架式 */}
                <div>
                  <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-widest text-[#7c948c]">剪刀初始架式</p>
                  <div className="grid grid-cols-2 gap-2">
                    {STANCE_LIST.map((id) => {
                      const def = STANCE_DEFS[id];
                      const active = selectedStance === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setSelectedStance(id)}
                          className={`rounded-xl border p-2.5 text-left transition ${
                            active ? 'bg-[#122623]' : 'border-[#1f302e] bg-[#0d1619] hover:border-[#34544c]'
                          }`}
                          style={active ? {borderColor: def.color} : undefined}
                        >
                          <div className="flex items-center gap-1.5">
                            <span className="h-2 w-2 rounded-full" style={{backgroundColor: def.color}} />
                            <span className="text-xs font-bold text-[#eef5f2]">{def.label}</span>
                          </div>
                          <p className="mt-0.5 text-[10px] text-[#7c948c]">{def.tag}</p>
                          <p className="mt-1 text-[10px] leading-snug text-[#9bb3aa]">{def.desc}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 導演高風險契約 */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <p className="text-[11px] font-semibold uppercase tracking-widest text-[#7c948c]">導演契約（可複選疊加票房）</p>
                    <span className="font-mono-nums text-[11px] font-bold text-[#fbbf24]">
                      總票房倍率 ×{totalBoxMult.toFixed(1)}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {MUTATOR_LIST.map((id) => {
                      const def = MUTATOR_DEFS[id];
                      const active = selectedMutators.includes(id);
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => toggleMutator(id)}
                          className={`rounded-xl border px-2.5 py-2 text-left transition ${
                            active
                              ? 'border-[#fbbf24]/60 bg-[#231b0e]'
                              : 'border-[#1f302e] bg-[#0d1619] hover:border-[#34544c]'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className={`text-xs font-bold ${active ? 'text-[#fde68a]' : 'text-[#eef5f2]'}`}>{def.label}</span>
                            <span className="font-mono-nums text-[10px] text-[#fbbf24]">+{def.boxBonus.toFixed(1)}x</span>
                          </div>
                          <p className="mt-0.5 text-[10px] text-[#8ba59b]">{def.desc}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* 行動按鈕 */}
            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => startNewRun(selectedDiff)}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-[#34d399]/70 bg-[#173a31] px-5 py-3 text-sm font-bold text-[#eef5f2] transition hover:bg-[#1e4d41] active:scale-[0.99]"
              >
                <Icon name={bossRushMode ? 'crown' : 'film'} className="h-4 w-4 text-[#34d399]" />
                <span>
                  {bossRushMode ? '武指連戰開鏡' : '開鏡拍攝'} · {STANCE_DEFS[selectedStance].label} (×{totalBoxMult.toFixed(1)})
                </span>
              </button>
              {savedRun && (
                <button
                  type="button"
                  onClick={resumeSavedRun}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#7dd3fc]/50 bg-[#112430] px-4 py-3 text-xs font-semibold text-[#bae6fd] transition hover:bg-[#183344]"
                >
                  <Icon name="play" className="h-3.5 w-3.5" />
                  <span>繼續（{stageAt(savedRun.stageIndex).label}）</span>
                </button>
              )}
            </div>

            {/* 精簡操控提示 */}
            <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#1c2c2a] pt-2.5 text-[11px] text-[#7c948c]">
              <span>WASD 移動 · J/K 普攻 · Space 衝刺 · 1-4 剪輯技 · V 終剪必殺 · F 道具 · C 鏡頭回正 · M 雷達</span>
              <span className="text-[#34d399]">Tab 剪輯室</span>
            </div>
          </div>
        </div>
      )}

      {/* 戰鬥 UI（僅在 playing 畫面顯示，保持精簡無混亂） */}
      {screen === 'playing' && (
        <>
          <Hud
            state={state}
            aliveCount={aliveCount(state)}
            muted={audioSettings.muted}
            onToggleMute={() => updateAudio({muted: !audioSettings.muted})}
            onOpenDrawer={(tab) => {
              if (tab) setDrawerTab(tab);
              setDrawerOpen(true);
              setPaused(false);
            }}
            onTogglePause={() => {
              if (state.pendingChoices.length === 0 && !gameOver) {
                setPaused((v) => !v);
              }
            }}
          />

          {/* 浮字回饋 */}
          <div className="pointer-events-none absolute left-1/2 top-24 z-20 flex -translate-x-1/2 flex-col items-center gap-1">
            {floats.map((f) => (
              <span
                key={f.id}
                style={{animation: 'floatUpFade 950ms ease-out forwards'}}
                className={`font-mono-nums text-sm font-bold drop-shadow ${
                  f.kind === 'crit'
                    ? 'text-[#fbbf24]'
                    : f.kind === 'gold'
                      ? 'text-[#fde68a]'
                      : f.kind === 'heal'
                        ? 'text-[#34d399]'
                        : f.kind === 'hurt'
                          ? 'text-[#f87171]'
                          : f.kind === 'info'
                            ? 'text-[#7dd3fc]'
                            : 'text-[#eef5f2]'
                }`}
              >
                {f.text}
              </span>
            ))}
          </div>

          {/* 節點過場橫幅 */}
          {banner && !gameOver && !paused && !drawerOpen && (
            <div className="pointer-events-none absolute inset-x-0 top-1/3 z-20 flex flex-col items-center gap-1.5 text-center">
              <span className="rounded-full border border-[#2c423b]/80 bg-[#091115]/80 px-4 py-1 text-lg font-bold tracking-[0.2em] text-[#eef5f2] backdrop-blur-sm">
                {banner.label}
              </span>
              <span className="max-w-md rounded-lg bg-[#070b10]/65 px-3 py-1 text-xs text-[#9bb3aa]">
                {banner.intro}
              </span>
            </div>
          )}



          {/* 左下極簡戰術雷達（可按 M 鍵隱藏）與觸控搖桿 */}
          <div className="absolute bottom-5 left-4 z-20 flex flex-col items-start gap-2.5 md:bottom-7 md:left-7">
            {meta.showRadar ? (
              <TacticalRadar state={state} onToggle={handleToggleRadar} />
            ) : (
              <button
                type="button"
                onClick={handleToggleRadar}
                title="按 M 開啟戰術雷達"
                className="inline-flex items-center gap-1 rounded-full border border-[#243734] bg-[#0a1317]/75 px-2.5 py-1 text-[10px] font-semibold text-[#7c948c] backdrop-blur-md hover:border-[#34d399] hover:text-[#34d399]"
              >
                <Icon name="radar" className="h-3 w-3" />
                <span>雷達 M</span>
              </button>
            )}
            <Joystick onChange={(x, z) => stageRef.current?.setTouchMove(x, z)} />
          </div>

          {/* 底部中央：片場道具提示 + 持有音效球 + 剪輯時間軸能力列（自動堆疊零重疊） */}
          <div className="pointer-events-auto absolute bottom-4 left-1/2 z-20 flex -translate-x-1/2 flex-col items-center gap-1.5 md:bottom-6">
            {nearProp && (
              <button
                type="button"
                onClick={triggerProp}
                className="flex items-center gap-2 rounded-full border border-[#fbbf24]/60 bg-[#1e180b]/92 px-4 py-1.5 text-xs font-semibold text-[#fde68a] shadow-lg backdrop-blur-md transition hover:bg-[#2c2310]"
              >
                <Icon
                  name={
                    nearProp.kind === 'dolby_console'
                      ? 'console'
                      : nearProp.kind === 'imax_projector'
                        ? 'projector'
                        : nearProp.kind === 'boom_mic'
                          ? 'mic'
                          : nearProp.kind === 'film_crane'
                            ? 'crane'
                            : 'sparkles'
                  }
                  className="h-3.5 w-3.5 text-[#fbbf24]"
                />
                <span>按 F 觸發「{nearProp.label}」</span>
              </button>
            )}
            {/* 持有音效球（僅持有時浮現） */}
            {state.heldOrbs.length > 0 && (
              <div className="flex items-center gap-1.5">
                {state.heldOrbs.map((orbId, i) => (
                  <div key={`${orbId}-${i}`} className="flex items-center gap-1 rounded-full border border-[#2c423b] bg-[#0b1518]/88 p-1 backdrop-blur-md">
                    <button
                      type="button"
                      onClick={() => castOrb(i, false)}
                      className="touch-none select-none rounded-full bg-[#162925] px-2.5 py-1 text-[11px] font-semibold text-[#eef5f2] hover:bg-[#1f3b35]"
                    >
                      {i === 0 ? 'R ' : ''}{getOrbDef(orbId)?.label ?? orbId}
                    </button>
                    <button
                      type="button"
                      onClick={() => castOrb(i, true)}
                      disabled={cd.desync > 0}
                      className="touch-none select-none rounded-full border border-[#7dd3fc]/40 bg-[#0e202c] px-2 py-1 text-[10px] font-semibold text-[#7dd3fc] hover:bg-[#163042] disabled:opacity-40"
                    >
                      {i === 0 ? 'G ' : ''}脫拍{cd.desync > 0 ? ` ${cd.desync.toFixed(1)}` : ''}
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* 四大剪輯技 */}
            <div className="flex items-center gap-1.5 rounded-2xl border border-[#243734]/85 bg-[#090f14]/82 p-1.5 backdrop-blur-md">
              <DockAbility
                hotkey="1"
                icon="scissors"
                label="跳剪"
                cost={ABILITIES.JUMP_CUT.reelCost}
                cooldown={cd.jumpCut}
                disabled={state.player.reel < ABILITIES.JUMP_CUT.reelCost || cd.jumpCut > 0}
                onClick={jumpCut}
              />
              <DockAbility
                hotkey="2"
                icon="copy"
                label="影分身"
                cost={ABILITIES.CLONE.reelCost}
                cooldown={cd.clone}
                disabled={state.player.reel < ABILITIES.CLONE.reelCost || cd.clone > 0}
                onClick={clone}
              />
              <DockAbility
                hotkey="3"
                icon="layers"
                label="畫中畫"
                cost={ABILITIES.PIP.reelCost}
                cooldown={cd.pip}
                disabled={state.player.reel < ABILITIES.PIP.reelCost || cd.pip > 0}
                onClick={pip}
              />
              <DockAbility
                hotkey="4"
                icon="clock"
                label="慢動作"
                cost={10}
                cooldown={cd.frameSlow}
                disabled={state.player.reel < 10 || cd.frameSlow > 0}
                onClick={slowmo}
              />
              <button
                type="button"
                onClick={triggerUltimate}
                disabled={(state.player.ultimateGauge ?? 0) < 100}
                className={`touch-none select-none relative flex flex-col items-center rounded-xl border px-2.5 py-1.5 transition sm:px-3.5 ${
                  (state.player.ultimateGauge ?? 0) >= 100
                    ? 'border-[#fbbf24] bg-[#2a1f0a] text-[#fef08a] shadow-[0_0_16px_rgba(251,191,36,0.45)] animate-pulse hover:bg-[#3a2b0e]'
                    : 'border-[#243734] bg-[#101c1b] text-[#7c948c] opacity-65'
                }`}
              >
                <span className="absolute left-1.5 top-1 font-mono-nums text-[9px] opacity-75">V</span>
                <Icon name="star" className={`h-4 w-4 ${(state.player.ultimateGauge ?? 0) >= 100 ? 'text-[#fbbf24]' : 'text-[#6d857d]'}`} />
                <span className="mt-0.5 text-[11px] font-semibold">終剪</span>
                <span className="font-mono-nums text-[9px]">
                  {(state.player.ultimateGauge ?? 0) >= 100 ? '就緒' : `${Math.floor(state.player.ultimateGauge ?? 0)}%`}
                </span>
              </button>
            </div>
          </div>

          {/* 右下戰鬥動作鈕 */}
          <div className="absolute bottom-5 right-4 z-20 flex flex-col items-end gap-2.5 md:bottom-7 md:right-7">
            <button
              type="button"
              className="touch-none select-none inline-flex items-center gap-1.5 rounded-full border border-[#2c423b] bg-[#101c1a]/86 px-4 py-2.5 text-xs font-semibold text-[#eef5f2] backdrop-blur-md active:bg-[#1d332c]"
              onPointerDown={() => stageRef.current?.queueDash()}
            >
              <Icon name="zap" className="h-3.5 w-3.5 text-[#7dd3fc]" />
              <span>衝刺</span>
            </button>
            <button
              type="button"
              className="touch-none select-none inline-flex items-center gap-1.5 rounded-full border border-[#34d399]/60 bg-[#173a31]/85 px-5 py-3.5 text-sm font-bold text-[#eef5f2] shadow-lg backdrop-blur-md active:bg-[#23574a]"
              onPointerDown={() => stageRef.current?.queueAttack()}
            >
              <Icon name="scissors" className="h-4 w-4 text-[#34d399]" />
              <span>普攻</span>
            </button>
          </div>
        </>
      )}

      {/* 暫停遮罩 */}
      {screen === 'playing' && paused && !drawerOpen && state.pendingChoices.length === 0 && !gameOver && (
        <div
          className="absolute inset-0 z-40 flex items-center justify-center bg-[#05080d]/78 p-6 backdrop-blur-sm"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="w-full max-w-sm rounded-2xl border border-[#243734] bg-[#0b1216]/95 p-6 text-center shadow-2xl">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-[#fbbf24]/40 bg-[#1e1a0e] text-[#fbbf24]">
              <Icon name="pause" className="h-5 w-5" />
            </div>
            <h2 className="mt-3 text-lg font-bold tracking-wider text-[#eef5f2]">片場暫停中</h2>
            <p className="mt-1 text-xs text-[#8ba59b]">敵人、彈道與時間碼皆已凍結</p>
            <div className="mt-5 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => setPaused(false)}
                className="rounded-xl border border-[#34d399]/60 bg-[#173a31] py-2.5 text-sm font-bold text-[#eef5f2] hover:bg-[#1f4d41]"
              >
                繼續拍攝 (Esc)
              </button>
              <button
                type="button"
                onClick={() => {
                  setPaused(false);
                  setDrawerTab('build');
                  setDrawerOpen(true);
                }}
                className="rounded-xl border border-[#2c423b] bg-[#101c1a] py-2.5 text-xs font-semibold text-[#cbd5e1] hover:border-[#7dd3fc]"
              >
                開啟剪輯室面板（構築 / 圖鑑 / 百科 / 設定）
              </button>
              <button
                type="button"
                onClick={restart}
                className="rounded-xl border border-[#2c423b] bg-[#101c1a] py-2.5 text-xs font-semibold text-[#cbd5e1] hover:border-[#fbbf24]"
              >
                重新開鏡本局
              </button>
              <button
                type="button"
                onClick={() => {
                  setPaused(false);
                  setScreen('title');
                }}
                className="rounded-xl border border-[#1f2e2c] bg-[#0c1417] py-2 text-xs text-[#8ba59b] hover:text-[#eef5f2]"
              >
                返回開鏡主選單
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 剪輯室五分頁抽屜 */}
      <EditorDrawer
        open={screen === 'playing' && drawerOpen}
        tab={drawerTab}
        onChangeTab={setDrawerTab}
        onClose={() => setDrawerOpen(false)}
        state={state}
        unlockedAchievements={unlockedSet}
        audioSettings={audioSettings}
        onUpdateAudio={updateAudio}
        autoAim={meta.autoAim}
        onToggleAutoAim={() => setMeta((m) => ({...m, autoAim: !m.autoAim}))}
        showRadar={meta.showRadar}
        onToggleRadar={handleToggleRadar}
        camSens={meta.camSens}
        onChangeCamSens={(v) => setMeta((m) => ({...m, camSens: v}))}
        onResetCamera={handleResetCamera}
        onRestart={restart}
        onBackToTitle={() => {
          setDrawerOpen(false);
          setScreen('title');
        }}
      />

      {/* 升級版插件三選一 ＋ 片場補給站合體彈窗（零額外彈窗打斷節奏） */}
      {screen === 'playing' && state.pendingChoices.length > 0 && !gameOver && (
        <div
          className="absolute inset-0 z-40 flex items-center justify-center bg-[#05080d]/82 p-4 backdrop-blur-sm"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="w-full max-w-lg rounded-2xl border border-[#243734] bg-[#0b1216]/96 p-5 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <div className="flex gap-1.5 rounded-xl bg-[#070d10] p-1">
                <button
                  type="button"
                  onClick={() => setChoiceTab('plugins')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    choiceTab === 'plugins'
                      ? 'border border-[#34d399]/40 bg-[#152d28] text-[#34d399]'
                      : 'text-[#7c948c] hover:text-[#cbd5e1]'
                  }`}
                >
                  <Icon name="layers" className="h-3.5 w-3.5" />
                  <span>濾鏡三選一</span>
                </button>
                <button
                  type="button"
                  onClick={() => setChoiceTab('shop')}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    choiceTab === 'shop'
                      ? 'border border-[#fbbf24]/45 bg-[#231b0e] text-[#fde68a]'
                      : 'text-[#7c948c] hover:text-[#cbd5e1]'
                  }`}
                >
                  <Icon name="shop" className="h-3.5 w-3.5" />
                  <span>片場補給站</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <span className="rounded-lg border border-[#243734] bg-[#0e171a] px-2.5 py-1 font-mono-nums text-[11px] font-bold text-[#fbbf24]">
                  熱度 {state.player.heat}
                </span>
                {choiceTab === 'plugins' && (
                  <button
                    type="button"
                    onClick={handleReroll}
                    disabled={state.rerollsLeft <= 0 || state.player.heat < ABILITIES.REROLL_HEAT_COST}
                    className="inline-flex items-center gap-1 rounded-xl border border-[#fbbf24]/45 bg-[#1f1a0d] px-2.5 py-1.5 text-[11px] font-semibold text-[#fde68a] transition hover:bg-[#2d2612] disabled:opacity-40"
                  >
                    <Icon name="refresh" className="h-3 w-3" />
                    <span>重骰 ({state.rerollsLeft})</span>
                  </button>
                )}
              </div>
            </div>

            {choiceTab === 'plugins' ? (
              <>
                <p className="mt-2.5 text-xs text-[#8ba59b]">選擇 1 個濾鏡裝載至膠片剪刀，同流派滿 2/3 件激活協同（選完前可先去補給站消費熱度）</p>
                <div className="mt-3 flex flex-col gap-2.5">
                  {state.pendingChoices.map((id) => {
                    const def = pluginDef(id);
                    if (!def) return null;
                    const rarity = PLUGIN_RARITY[def.rarity];
                    const synDef = def.synergy ? SYNERGY_DEFS[def.synergy] : null;
                    const curSynCount = def.synergy ? (currentSynergies.find((x) => x.id === def.synergy)?.count ?? 0) : 0;
                    const alreadyOwned = state.plugins.includes(id);
                    const nextCount = alreadyOwned ? curSynCount : curSynCount + 1;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => choosePlugin(id)}
                        className="rounded-xl border border-[#223432] bg-[#101c1f] p-3.5 text-left transition hover:border-[#34d399]/70 hover:bg-[#152629]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold" style={{color: rarity.color}}>{def.name}</span>
                          <div className="flex items-center gap-1.5">
                            {synDef && (
                              <span
                                className="rounded px-1.5 py-0.5 text-[10px] font-semibold"
                                style={{color: synDef.color, background: `${synDef.color}1c`}}
                              >
                                {synDef.name} {nextCount}/3{nextCount === 2 ? ' · 激活' : nextCount === 3 ? ' · 終極' : ''}
                              </span>
                            )}
                            <span className="rounded bg-[#182524] px-1.5 py-0.5 text-[10px]" style={{color: rarity.color}}>
                              {rarity.label}
                            </span>
                          </div>
                        </div>
                        <p className="mt-1.5 text-xs text-[#9bb3aa]">{def.desc}</p>
                      </button>
                    );
                  })}
                </div>
              </>
            ) : (
              <>
                <p className="mt-2.5 text-xs text-[#8ba59b]">消耗熱度購買即時補給或永久強化，每階段每項限購一次。買完切回「濾鏡三選一」繼續開鏡。</p>
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {SHOP_ITEMS.map((item) => {
                    const bought = state.shopPurchased.includes(item.id);
                    const cantAfford = state.player.heat < item.cost;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        disabled={bought || cantAfford}
                        onClick={() => handleBuyShop(item.id)}
                        className="flex flex-col justify-between rounded-xl border border-[#223432] bg-[#101c1f] p-3 text-left transition hover:border-[#fbbf24]/60 hover:bg-[#1a221b] disabled:opacity-45"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-[#eef5f2]">{item.label}</span>
                            <span className="font-mono-nums text-[11px] font-bold text-[#fbbf24]">
                              {bought ? '已售罄' : `${item.cost} 熱度`}
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] text-[#8ba59b]">{item.desc}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* 場記板結算畫面（支援無盡導演剪輯版） */}
      {screen === 'playing' && gameOver && (
        <div
          className="absolute inset-0 z-40 flex items-center justify-center bg-[#05080d]/86 p-4 backdrop-blur-sm"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="w-full max-w-md rounded-2xl border border-[#243734] bg-[#0b1216]/96 p-6 text-center shadow-2xl">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-[#34d399]/45 bg-[#122924] text-[#34d399]">
              <Icon name={state.bossRush ? 'crown' : 'film'} className="h-6 w-6" />
            </div>
            <p className="mt-3 text-xl font-bold text-[#eef5f2]">
              {summary.result === 'cleared' ? '殺青！本幕順利拍完' : '鏡頭停機 · 導演喊卡'}
            </p>
            <p className="mt-1 text-xs text-[#8ba59b]">
              {summary.result === 'cleared'
                ? '龍哥倒地，九龍片場掌聲雷動。可進入無盡導演剪輯版挑戰更高倍率！'
                : '場上失控，膠片燒斷。調整架式與構築策略再次開鏡。'}
            </p>

            <div className="mt-4 grid grid-cols-2 gap-2 text-left text-xs">
              <SummaryRow label="票房總分" value={`${summary.boxOffice}`} />
              <SummaryRow label="累計熱度" value={`${summary.heat}`} />
              <SummaryRow label="擊殺對手" value={`${summary.kills}`} />
              <SummaryRow label="最高連擊" value={`${summary.maxCombo} HIT`} />
              <SummaryRow label="刪彈／反彈" value={`${state.v2Stats.bulletsCut} / ${state.v4Stats?.bulletsReflected ?? 0}`} />
              <SummaryRow label="必殺／聖物" value={`${state.v4Stats?.ultimatesCast ?? 0} / ${state.relics?.length ?? 0}`} />
              <SummaryRow label="導演指令／放映機" value={`${state.v5Stats?.ordersCompleted ?? 0} / ${state.v5Stats?.projectorsTriggered ?? 0}`} />
              <SummaryRow label="母帶共鳴／混音台" value={`${state.v6Stats?.atmosSurges ?? 0} / ${state.v6Stats?.consolesTriggered ?? 0}`} />
            </div>

            <p className="mt-3 font-mono-nums text-[11px] text-[#6d857d]">
              {STANCE_DEFS[state.stance].label} · {DIFFICULTY_META[state.difficulty].label}
              {state.mutators.length > 0 ? ` · 契約×${state.mutators.length}` : ''}
              {state.bossRush ? ' · 武指連戰' : ''} · {summary.timeElapsed.toFixed(1)}s
            </p>

            <div className="mt-5 flex flex-col gap-2">
              {summary.result === 'cleared' && (
                <button
                  type="button"
                  onClick={enterEndless}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#f5d0fe]/60 bg-[#2c1532] px-5 py-3 text-sm font-bold text-[#f5d0fe] hover:bg-[#3a1c42]"
                >
                  <Icon name="sparkles" className="h-4 w-4" />
                  <span>進入無盡導演剪輯版 #{state.endlessLoop + 1}</span>
                </button>
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={restart}
                  className="flex-1 rounded-xl border border-[#34d399]/60 bg-[#173a31] px-4 py-2.5 text-xs font-bold text-[#eef5f2] hover:bg-[#1f4d41]"
                >
                  重新開鏡
                </button>
                <button
                  type="button"
                  onClick={() => setScreen('title')}
                  className="flex-1 rounded-xl border border-[#2c423b] bg-[#101c1a] px-4 py-2.5 text-xs font-semibold text-[#cbd5e1] hover:border-[#7dd3fc]"
                >
                  返回主選單
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function DockAbility({
  hotkey,
  icon,
  label,
  cost,
  cooldown,
  disabled,
  onClick,
}: {
  hotkey: string;
  icon: 'scissors' | 'copy' | 'layers' | 'clock';
  label: string;
  cost: number;
  cooldown: number;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="touch-none select-none relative flex flex-col items-center rounded-xl border border-[#243734] bg-[#101c1b] px-2.5 py-1.5 text-[#eef5f2] transition hover:border-[#34d399]/70 active:bg-[#19302c] disabled:opacity-40 sm:px-3.5"
    >
      <span className="absolute left-1.5 top-1 font-mono-nums text-[9px] text-[#6d857d]">{hotkey}</span>
      <Icon name={icon} className="h-4 w-4 text-[#34d399]" />
      <span className="mt-0.5 text-[11px] font-semibold">{label}</span>
      <span className="font-mono-nums text-[9px] text-[#8ba59b]">
        {cooldown > 0 ? `${cooldown.toFixed(1)}s` : `${cost} R`}
      </span>
    </button>
  );
}

function SummaryRow({label, value}: {label: string; value: string}) {
  return (
    <div className="flex items-center justify-between rounded-lg border border-[#1a2927] bg-[#0f191c] px-3 py-2">
      <span className="text-[#8ba59b]">{label}</span>
      <span className="font-mono-nums font-semibold text-[#eef5f2]">{value}</span>
    </div>
  );
}
