/**
 * 程序化 Web Audio 引擎（v0.2.0）：
 * - 完整擬音：三段揮砍、命中/重甲/Boss、跳剪刪子彈、完美閃避、Boss NG 破防、片場道具、成就解鎖、流派協同。
 * - 動態配樂：依關卡節點切換和弦氛圍，慢動作自動切入低通濾波器，支援主音量/音效/配樂與靜音持久化。
 */

type OscType = OscillatorType;

const STAGE_BASS: Record<string, number[]> = {
  'act1-1': [55, 55, 65.4, 55, 82.4, 55, 49, 82.4],
  'act1-2': [65.4, 65.4, 73.4, 65.4, 98.0, 65.4, 55, 73.4],
  'act1-3': [49, 49, 58.3, 49, 73.4, 49, 43.7, 65.4],
  'act1-6': [55, 65.4, 73.4, 82.4, 55, 82.4, 98.0, 73.4],
};
const PAD_CHORD = [110, 130.8, 164.8]; // Am
const BPM = 98;
const STEP_SEC = 60 / BPM / 4;
const AUDIO_PREF_KEY = 'splicer-audio-v2';

export interface AudioSettings {
  muted: boolean;
  master: number;
  sfx: number;
  bgm: number;
}

function loadAudioSettings(): AudioSettings {
  try {
    const raw = localStorage.getItem(AUDIO_PREF_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<AudioSettings>;
      return {
        muted: Boolean(p.muted),
        master: typeof p.master === 'number' ? Math.max(0, Math.min(1, p.master)) : 0.8,
        sfx: typeof p.sfx === 'number' ? Math.max(0, Math.min(1, p.sfx)) : 0.9,
        bgm: typeof p.bgm === 'number' ? Math.max(0, Math.min(1, p.bgm)) : 0.45,
      };
    }
  } catch {
    // 忽略儲存限制
  }
  return {muted: false, master: 0.8, sfx: 0.9, bgm: 0.45};
}

class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private slowFilter: BiquadFilterNode | null = null;
  private intensity = 0;
  private stageId = 'act1-1';
  private paused = false;
  private slowmo = false;
  private step = 0;
  private nextNoteTime = 0;
  private timer: number | null = null;
  private disposed = false;
  private settings: AudioSettings = loadAudioSettings();

  getSettings(): AudioSettings {
    return {...this.settings};
  }

  private persist(): void {
    try {
      localStorage.setItem(AUDIO_PREF_KEY, JSON.stringify(this.settings));
    } catch {
      // 忽略
    }
  }

  private applyGains(): void {
    if (!this.ctx || !this.master || !this.sfxBus || !this.musicBus) return;
    const t = this.ctx.currentTime;
    const m = this.settings.muted ? 0 : this.settings.master;
    this.master.gain.setTargetAtTime(m, t, 0.03);
    this.sfxBus.gain.setTargetAtTime(this.settings.sfx, t, 0.03);
    this.musicBus.gain.setTargetAtTime(this.paused ? this.settings.bgm * 0.15 : this.settings.bgm, t, 0.08);
  }

  setMuted(muted: boolean): void {
    this.settings.muted = muted;
    this.persist();
    this.applyGains();
  }

  setVolumes(partial: Partial<Pick<AudioSettings, 'master' | 'sfx' | 'bgm'>>): void {
    if (partial.master !== undefined) this.settings.master = Math.max(0, Math.min(1, partial.master));
    if (partial.sfx !== undefined) this.settings.sfx = Math.max(0, Math.min(1, partial.sfx));
    if (partial.bgm !== undefined) this.settings.bgm = Math.max(0, Math.min(1, partial.bgm));
    this.persist();
    this.applyGains();
  }

  setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    this.applyGains();
  }

  setStage(stageId: string): void {
    this.stageId = stageId;
  }

  setSlowmo(on: boolean): void {
    if (this.slowmo === on) return;
    this.slowmo = on;
    if (this.ctx && this.slowFilter) {
      this.slowFilter.frequency.setTargetAtTime(on ? 520 : 18000, this.ctx.currentTime, 0.06);
    }
  }

  /** 必須在使用者手勢後呼叫；重複呼叫安全。 */
  ensure(): void {
    if (this.disposed) return;
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as {webkitAudioContext?: typeof AudioContext}).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.connect(this.ctx.destination);

      this.slowFilter = this.ctx.createBiquadFilter();
      this.slowFilter.type = 'lowpass';
      this.slowFilter.frequency.value = 18000;
      this.slowFilter.connect(this.master);

      this.sfxBus = this.ctx.createGain();
      this.sfxBus.connect(this.master);

      this.musicBus = this.ctx.createGain();
      this.musicBus.connect(this.slowFilter);

      this.applyGains();
      this.nextNoteTime = this.ctx.currentTime + 0.1;
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    this.startMusic();
  }

  /** 配樂強度 0..1（由熱度／連擊驅動）。 */
  setIntensity(v: number): void {
    this.intensity = Math.max(0, Math.min(1, v));
  }

  private startMusic(): void {
    if (this.timer !== null || !this.ctx) return;
    this.nextNoteTime = this.ctx.currentTime + 0.1;
    this.timer = window.setInterval(() => this.schedule(), 120);
  }

  private schedule(): void {
    if (!this.ctx || this.paused) return;
    if (this.nextNoteTime < this.ctx.currentTime - 0.5) {
      this.nextNoteTime = this.ctx.currentTime + 0.05;
    }
    while (this.nextNoteTime < this.ctx.currentTime + 0.35) {
      this.scheduleStep(this.step, this.nextNoteTime);
      this.nextNoteTime += STEP_SEC;
      this.step = (this.step + 1) % 16;
    }
  }

  private scheduleStep(step: number, t: number): void {
    if (!this.ctx || !this.musicBus) return;
    const pattern = STAGE_BASS[this.stageId] ?? STAGE_BASS['act1-1'];
    const bassFreq = pattern[step % 8];
    this.tone(bassFreq, t, STEP_SEC * 1.8, 'sawtooth', 0.14 + this.intensity * 0.09, this.musicBus, 0.5);
    if (step % 8 === 0) {
      for (const f of PAD_CHORD) {
        this.tone(f, t, STEP_SEC * 8, 'triangle', 0.045 + this.intensity * 0.03, this.musicBus, 0);
      }
    }
    if (this.intensity > 0.25 && step % 2 === 1) {
      this.noise(t, 0.03, 0.035 + this.intensity * 0.045, 6000, this.musicBus);
    }
    if (this.intensity > 0.55 && step % 4 === 2) {
      this.noise(t, 0.075, 0.07, 3000, this.musicBus);
    }
  }

  private tone(
    freq: number,
    t: number,
    dur: number,
    type: OscType,
    gain: number,
    bus: GainNode | null,
    slideTo = 0,
  ): void {
    if (!this.ctx || !bus || this.settings.muted) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), t);
    if (slideTo > 0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(bus);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private noise(t: number, dur: number, gain: number, filterFreq: number, bus: GainNode | null): void {
    if (!this.ctx || !bus || this.settings.muted) return;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = filterFreq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(bus);
    src.start(t);
  }

  private now(): number {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  swing(): void {
    this.swingStage(0);
  }

  swingStage(seq: 0 | 1 | 2): void {
    if (!this.ctx) return;
    const base = seq === 2 ? 260 : seq === 1 ? 300 : 320;
    const dur = seq === 2 ? 0.16 : 0.12;
    this.tone(base, this.now(), dur, 'sawtooth', seq === 2 ? 0.15 : 0.12, this.sfxBus, 120);
    if (seq === 2) this.noise(this.now(), 0.1, 0.08, 1200, this.sfxBus);
  }

  hit(crit: boolean): void {
    if (!this.ctx) return;
    const t = this.now();
    this.tone(crit ? 160 : 200, t, 0.1, 'square', crit ? 0.22 : 0.14, this.sfxBus, 60);
    this.noise(t, crit ? 0.16 : 0.08, crit ? 0.18 : 0.1, 1800, this.sfxBus);
  }

  hitHeavy(): void {
    if (!this.ctx) return;
    const t = this.now();
    this.tone(120, t, 0.14, 'square', 0.22, this.sfxBus, 50);
    this.noise(t, 0.14, 0.16, 900, this.sfxBus);
  }

  bossHit(): void {
    if (!this.ctx) return;
    const t = this.now();
    this.tone(140, t, 0.14, 'square', 0.24, this.sfxBus, 55);
    this.tone(90, t, 0.18, 'sawtooth', 0.16, this.sfxBus, 40);
    this.noise(t, 0.18, 0.18, 1200, this.sfxBus);
  }

  bossRoar(): void {
    if (!this.ctx) return;
    const t = this.now();
    this.tone(110, t, 0.5, 'sawtooth', 0.24, this.sfxBus, 55);
    this.tone(70, t, 0.5, 'square', 0.18, this.sfxBus, 45);
    this.noise(t, 0.45, 0.16, 500, this.sfxBus);
  }

  /** v0.2.0 Boss NG 破防震撼音。 */
  bossBreak(): void {
    if (!this.ctx) return;
    const t = this.now();
    this.tone(95, t, 0.55, 'sawtooth', 0.26, this.sfxBus, 42);
    this.tone(440, t + 0.04, 0.28, 'triangle', 0.18, this.sfxBus, 880);
    this.noise(t, 0.3, 0.2, 2200, this.sfxBus);
  }

  /** v0.2.0 跳剪刪子彈：磁帶倒轉切片清脆合音。 */
  bulletCut(): void {
    if (!this.ctx) return;
    const t = this.now();
    this.noise(t, 0.07, 0.18, 4200, this.sfxBus);
    this.tone(760, t, 0.09, 'square', 0.15, this.sfxBus, 320);
    this.tone(980, t + 0.07, 0.12, 'sine', 0.16, this.sfxBus, 1480);
  }

  /** v0.2.0 完美閃避金屬共鳴音。 */
  perfectDodge(): void {
    if (!this.ctx) return;
    const t = this.now();
    this.tone(587, t, 0.14, 'sine', 0.16, this.sfxBus, 1174);
    this.tone(880, t + 0.05, 0.16, 'triangle', 0.12, this.sfxBus, 1318);
  }

  /** v0.2.0 成就解鎖／流派協同電影感上行和弦。 */
  achievement(): void {
    if (!this.ctx) return;
    const t = this.now();
    [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
      this.tone(f, t + idx * 0.07, 0.22, 'triangle', 0.13, this.sfxBus);
    });
  }

  desync(): void {
    if (!this.ctx) return;
    const t = this.now();
    this.tone(520, t, 0.05, 'square', 0.12, this.sfxBus, 260);
    this.tone(390, t + 0.06, 0.05, 'square', 0.12, this.sfxBus, 620);
    this.noise(t, 0.06, 0.1, 3600, this.sfxBus);
  }

  dash(): void {
    if (!this.ctx) return;
    this.noise(this.now(), 0.22, 0.14, 900, this.sfxBus);
    this.tone(240, this.now(), 0.18, 'sine', 0.1, this.sfxBus, 480);
  }

  pickup(): void {
    if (!this.ctx) return;
    const t = this.now();
    this.tone(660, t, 0.08, 'sine', 0.14, this.sfxBus);
    this.tone(880, t + 0.07, 0.1, 'sine', 0.14, this.sfxBus);
  }

  pickupHigh(): void {
    if (!this.ctx) return;
    const t = this.now();
    this.tone(660, t, 0.07, 'sine', 0.13, this.sfxBus);
    this.tone(880, t + 0.06, 0.07, 'sine', 0.13, this.sfxBus);
    this.tone(1174, t + 0.12, 0.1, 'sine', 0.12, this.sfxBus);
  }

  cast(orbId: string): void {
    if (!this.ctx) return;
    const t = this.now();
    const low = orbId === 'nuke' || orbId === 'shotgun';
    this.tone(low ? 180 : 420, t, 0.18, 'square', 0.14, this.sfxBus, low ? 60 : 720);
    this.noise(t + 0.12, 0.1, 0.1, low ? 500 : 2400, this.sfxBus);
  }

  explosion(): void {
    if (!this.ctx) return;
    const t = this.now();
    this.tone(90, t, 0.5, 'sine', 0.3, this.sfxBus, 40);
    this.noise(t, 0.5, 0.25, 300, this.sfxBus);
  }

  hurt(): void {
    if (!this.ctx) return;
    const t = this.now();
    this.tone(150, t, 0.2, 'sawtooth', 0.22, this.sfxBus, 65);
    this.noise(t, 0.12, 0.14, 700, this.sfxBus);
  }

  jumpCut(): void {
    if (!this.ctx) return;
    const t = this.now();
    this.noise(t, 0.05, 0.16, 4000, this.sfxBus);
    this.tone(520, t + 0.04, 0.08, 'square', 0.12, this.sfxBus, 180);
  }

  clone(): void {
    if (!this.ctx) return;
    const t = this.now();
    this.tone(330, t, 0.16, 'triangle', 0.14, this.sfxBus);
    this.tone(330, t + 0.09, 0.16, 'triangle', 0.1, this.sfxBus);
    this.tone(495, t + 0.05, 0.14, 'sine', 0.1, this.sfxBus);
  }

  pip(): void {
    if (!this.ctx) return;
    const t = this.now();
    this.tone(440, t, 0.08, 'square', 0.12, this.sfxBus, 660);
    this.tone(660, t + 0.08, 0.1, 'square', 0.1, this.sfxBus);
  }

  ui(): void {
    if (!this.ctx) return;
    this.tone(700, this.now(), 0.05, 'sine', 0.1, this.sfxBus);
  }


  /** v0.3.0 雷鳴球電擊劈啪聲 */
  thunder(): void {
    this.ensure();
    if (!this.ctx || !this.sfxBus) return;
    const t = this.now();
    this.noise(t, 0.22, 0.3, 2200, this.sfxBus);
    this.tone(620, t, 0.16, 'sawtooth', 0.22, this.sfxBus, 140);
    this.tone(980, t + 0.06, 0.14, 'square', 0.18, this.sfxBus, 260);
  }

  /** v0.3.0 倒帶球磁帶倒轉滑音 */
  rewind(): void {
    this.ensure();
    if (!this.ctx || !this.sfxBus) return;
    const t = this.now();
    this.tone(260, t, 0.26, 'triangle', 0.24, this.sfxBus, 1120);
    this.tone(380, t + 0.08, 0.22, 'sine', 0.18, this.sfxBus, 1480);
  }

  /** v0.3.0 盒飯拾取回血清脆和弦 */
  heal(): void {
    this.ensure();
    if (!this.ctx || !this.sfxBus) return;
    const t = this.now();
    this.tone(523, t, 0.12, 'sine', 0.2, this.sfxBus);
    this.tone(659, t + 0.07, 0.14, 'sine', 0.2, this.sfxBus);
    this.tone(784, t + 0.14, 0.18, 'triangle', 0.22, this.sfxBus, 880);
  }

  /** v0.3.0 收音吊桿高頻回授聲波 */
  boomMic(): void {
    this.ensure();
    if (!this.ctx || !this.sfxBus) return;
    const t = this.now();
    this.tone(1680, t, 0.32, 'sine', 0.22, this.sfxBus, 420);
    this.noise(t, 0.18, 0.2, 1600, this.sfxBus);
  }

  /** v0.3.0 片場補給站成交清脆擬音 */
  shopBuy(): void {
    this.ensure();
    if (!this.ctx || !this.sfxBus) return;
    const t = this.now();
    this.tone(740, t, 0.08, 'triangle', 0.2, this.sfxBus);
    this.tone(1108, t + 0.07, 0.16, 'triangle', 0.22, this.sfxBus, 1174);
  }

  /** v0.4.0 必殺技《導演終剪》金像獎交響號角與底片切斷重低音 */
  ultimate(): void {
    this.ensure();
    if (!this.ctx || !this.sfxBus) return;
    const t = this.now();
    this.tone(110, t, 0.55, 'sawtooth', 0.28, this.sfxBus, 45);
    this.noise(t, 0.12, 0.26, 3600, this.sfxBus);
    [440, 554.37, 659.25, 880].forEach((f, idx) => {
      this.tone(f, t + 0.06 + idx * 0.06, 0.34, 'triangle', 0.2, this.sfxBus);
    });
  }

  /** v0.4.0 鎂光焦點雷射貫穿音效 */
  laser(): void {
    this.ensure();
    if (!this.ctx || !this.sfxBus) return;
    const t = this.now();
    this.tone(1320, t, 0.28, 'sawtooth', 0.2, this.sfxBus, 320);
    this.tone(880, t + 0.03, 0.25, 'sine', 0.16, this.sfxBus, 1760);
    this.noise(t, 0.18, 0.14, 2800, this.sfxBus);
  }

  /** v0.4.0 黑膠刮盤反彈震波音效 */
  vinylScratch(): void {
    this.ensure();
    if (!this.ctx || !this.sfxBus) return;
    const t = this.now();
    this.tone(240, t, 0.08, 'sawtooth', 0.22, this.sfxBus, 920);
    this.tone(920, t + 0.08, 0.1, 'sawtooth', 0.22, this.sfxBus, 180);
    this.tone(180, t + 0.18, 0.12, 'square', 0.18, this.sfxBus, 640);
    this.noise(t, 0.14, 0.18, 1800, this.sfxBus);
  }

  /** v0.4.0 能量護盾格擋清脆金屬共鳴 */
  shieldBlock(): void {
    this.ensure();
    if (!this.ctx || !this.sfxBus) return;
    const t = this.now();
    this.tone(720, t, 0.12, 'triangle', 0.2, this.sfxBus, 1080);
    this.tone(1240, t + 0.03, 0.15, 'sine', 0.16, this.sfxBus, 840);
  }

  /** v0.4.0 獲得金像獎聖物華麗琶音 */
  relicGet(): void {
    this.ensure();
    if (!this.ctx || !this.sfxBus) return;
    const t = this.now();
    [587.33, 739.99, 880, 1174.66].forEach((f, idx) => {
      this.tone(f, t + idx * 0.065, 0.26, 'triangle', 0.18, this.sfxBus);
    });
  }

  /** v0.4.0 片場搖臂橫掃撞擊重音 */
  craneSweep(): void {
    this.ensure();
    if (!this.ctx || !this.sfxBus) return;
    const t = this.now();
    this.tone(140, t, 0.34, 'sawtooth', 0.24, this.sfxBus, 52);
    this.noise(t, 0.28, 0.22, 650, this.sfxBus);
  }

  /** v0.5.0 IMAX 耀斑寬銀幕低音＋高頻晶體泛音 */
  imaxFlare(): void {
    this.ensure();
    if (!this.ctx || !this.sfxBus) return;
    const t = this.now();
    this.tone(86, t, 0.42, 'sine', 0.26, this.sfxBus, 40);
    this.tone(1180, t + 0.03, 0.26, 'triangle', 0.16, this.sfxBus, 640);
    this.noise(t, 0.18, 0.14, 2400, this.sfxBus);
  }

  /** v0.5.0 剪片室回刃雙弧金屬滑切 */
  cutReel(): void {
    this.ensure();
    if (!this.ctx || !this.sfxBus) return;
    const t = this.now();
    this.tone(620, t, 0.12, 'sawtooth', 0.16, this.sfxBus, 1420);
    this.tone(1320, t + 0.09, 0.16, 'triangle', 0.16, this.sfxBus, 540);
  }

  /** v0.5.0 IMAX 70mm 放映機快門橫掃 */
  projectorBeam(): void {
    this.ensure();
    if (!this.ctx || !this.sfxBus) return;
    const t = this.now();
    [320, 480, 640].forEach((f, idx) => {
      this.tone(f, t + idx * 0.055, 0.22, 'sawtooth', 0.15, this.sfxBus, f * 1.35);
    });
    this.noise(t, 0.24, 0.16, 1200, this.sfxBus);
  }

  /** v0.6.0 杜比超低音震波 SFX */
  atmosBass(): void {
    this.ensure();
    if (!this.ctx || !this.sfxBus) return;
    const t = this.now();
    this.tone(72, t, 0.52, 'sine', 0.32, this.sfxBus, 32);
    this.tone(144, t + 0.02, 0.34, 'triangle', 0.18, this.sfxBus, 58);
    this.noise(t, 0.26, 0.16, 480, this.sfxBus);
  }

  /** v0.6.0 調色分鏡脈衝 SFX */
  colorGrade(): void {
    this.ensure();
    if (!this.ctx || !this.sfxBus) return;
    const t = this.now();
    [587, 880, 1174, 1568].forEach((f, idx) => {
      this.tone(f, t + idx * 0.04, 0.24, 'sine', 0.14, this.sfxBus);
    });
  }

  /** v0.6.0 杜比混音台脈衝 SFX */
  consolePulse(): void {
    this.ensure();
    if (!this.ctx || !this.sfxBus) return;
    const t = this.now();
    this.tone(110, t, 0.38, 'sawtooth', 0.22, this.sfxBus, 44);
    this.tone(440, t + 0.05, 0.22, 'triangle', 0.18, this.sfxBus, 880);
    this.tone(880, t + 0.14, 0.2, 'sine', 0.14, this.sfxBus, 1320);
  }

  /** v0.5.0 片場即時導演指令完成場記板和弦 */
  orderComplete(): void {
    this.ensure();
    if (!this.ctx || !this.sfxBus) return;
    const t = this.now();
    this.noise(t, 0.05, 0.24, 3200, this.sfxBus);
    [587.3, 739.9, 880, 1174.6].forEach((f, idx) => {
      this.tone(f, t + 0.04 + idx * 0.05, 0.22, 'triangle', 0.15, this.sfxBus);
    });
  }

  dispose(): void {
    this.disposed = true;
    if (this.timer !== null) window.clearInterval(this.timer);
    if (this.ctx) void this.ctx.close();
    this.ctx = null;
  }
}

/** 全域單例。 */
export const audio = new AudioEngine();
