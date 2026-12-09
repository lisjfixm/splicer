/**
 * 程序化 Web Audio 引擎：擬音與簡易動態配樂，無外部音檔。
 * 擬音：揮砍／命中／暴擊／衝刺／拾取／投放／爆炸／受擊／跳剪／分身／畫中畫。
 * 配樂：低音脈衝 + 和音墊 +  hi-hat 噪聲，強度隨票房熱度／連擊拉升。
 */

type OscType = OscillatorType;

const BASS_PATTERN = [55, 55, 65.4, 55, 82.4, 55, 49, 82.4]; // A1 A1 C2 A1 E2 A1 G1 E2
const PAD_CHORD = [110, 130.8, 164.8]; // A2 C3 E3 Am
const BPM = 96;
const STEP_SEC = 60 / BPM / 4; // 16 分音符

class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private intensity = 0;
  private step = 0;
  private nextNoteTime = 0;
  private timer: number | null = null;
  private disposed = false;

  /** 必須在使用者手勢後呼叫；重複呼叫安全。 */
  ensure(): void {
    if (this.disposed) return;
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as {webkitAudioContext?: typeof AudioContext}).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.8;
      this.master.connect(this.ctx.destination);

      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = 0.9;
      this.sfxBus.connect(this.master);

      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = 0.5;
      this.musicBus.connect(this.master);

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
    if (!this.ctx) return;
    while (this.nextNoteTime < this.ctx.currentTime + 0.35) {
      this.scheduleStep(this.step, this.nextNoteTime);
      this.nextNoteTime += STEP_SEC;
      this.step = (this.step + 1) % 16;
    }
  }

  private scheduleStep(step: number, t: number): void {
    if (!this.ctx || !this.musicBus) return;
    const bar = Math.floor(step / 8);
    const bassFreq = BASS_PATTERN[step % 8];
    // 低音脈衝
    this.tone(bassFreq, t, STEP_SEC * 1.8, 'sawtooth', 0.16 + this.intensity * 0.1, this.musicBus, 0.5);
    // 每小節開頭鋪和音墊
    if (step % 8 === 0) {
      for (const f of PAD_CHORD) {
        this.tone(f, t, STEP_SEC * 8, 'triangle', 0.05 + this.intensity * 0.03, this.musicBus, 0);
      }
    }
    // 強度越高 hi-hat 越密
    if (this.intensity > 0.25 && step % 2 === 1) {
      this.noise(t, 0.03, 0.04 + this.intensity * 0.05, 6000, this.musicBus);
    }
    if (this.intensity > 0.6 && step % 4 === 2) {
      this.noise(t, 0.08, 0.08, 3000, this.musicBus);
    }
    void bar;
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
    if (!this.ctx || !bus) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo > 0) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(bus);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private noise(t: number, dur: number, gain: number, filterFreq: number, bus: GainNode | null): void {
    if (!this.ctx || !bus) return;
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

  // ---------- 擬音 ----------

  /** 揮砍：金屬破風滑音（三段編號變體，尾段更沉更亮）。 */
  swing(): void {
    this.swingStage(0);
  }

  /** 三段揮砍變體：第 1 段偏輕、第 2 段拉寬、第 3 段加重尾音。 */
  swingStage(seq: 0 | 1 | 2): void {
    if (!this.ctx) return;
    const base = seq === 2 ? 260 : seq === 1 ? 300 : 320;
    const dur = seq === 2 ? 0.16 : 0.12;
    this.tone(base, this.now(), dur, 'sawtooth', seq === 2 ? 0.15 : 0.12, this.sfxBus, 120);
    if (seq === 2) this.noise(this.now(), 0.1, 0.08, 1200, this.sfxBus);
  }

  /** 命中：鈍擊；暴擊加強低頻與碎裂噪聲。 */
  hit(crit: boolean): void {
    if (!this.ctx) return;
    const t = this.now();
    this.tone(crit ? 160 : 200, t, 0.1, 'square', crit ? 0.22 : 0.14, this.sfxBus, 60);
    this.noise(t, crit ? 0.16 : 0.08, crit ? 0.18 : 0.1, 1800, this.sfxBus);
  }

  /** 重甲／金屬命中：更沉的鈍擊與低頻碎裂。 */
  hitHeavy(): void {
    if (!this.ctx) return;
    const t = this.now();
    this.tone(120, t, 0.14, 'square', 0.22, this.sfxBus, 50);
    this.noise(t, 0.14, 0.16, 900, this.sfxBus);
  }

  /** Boss 受擊：加強低頻，區分一般小兵。 */
  bossHit(): void {
    if (!this.ctx) return;
    const t = this.now();
    this.tone(140, t, 0.14, 'square', 0.24, this.sfxBus, 55);
    this.tone(90, t, 0.18, 'sawtooth', 0.16, this.sfxBus, 40);
    this.noise(t, 0.18, 0.18, 1200, this.sfxBus);
  }

  /** Boss 咆哮／階段切換：低頻掃鳴 + 長噪。 */
  bossRoar(): void {
    if (!this.ctx) return;
    const t = this.now();
    this.tone(110, t, 0.5, 'sawtooth', 0.24, this.sfxBus, 55);
    this.tone(70, t, 0.5, 'square', 0.18, this.sfxBus, 45);
    this.noise(t, 0.45, 0.16, 500, this.sfxBus);
  }

  /** 脫拍出手：數位 glitch 雙音切片。 */
  desync(): void {
    if (!this.ctx) return;
    const t = this.now();
    this.tone(520, t, 0.05, 'square', 0.12, this.sfxBus, 260);
    this.tone(390, t + 0.06, 0.05, 'square', 0.12, this.sfxBus, 620);
    this.noise(t, 0.06, 0.1, 3600, this.sfxBus);
  }

  /** 衝刺：風聲掃過。 */
  dash(): void {
    if (!this.ctx) return;
    this.noise(this.now(), 0.22, 0.14, 900, this.sfxBus);
    this.tone(240, this.now(), 0.18, 'sine', 0.1, this.sfxBus, 480);
  }

  /** 拾取音效球：清脆上揚雙音。 */
  pickup(): void {
    if (!this.ctx) return;
    const t = this.now();
    this.tone(660, t, 0.08, 'sine', 0.14, this.sfxBus);
    this.tone(880, t + 0.07, 0.1, 'sine', 0.14, this.sfxBus);
  }

  /** 稀有／高分拾取：更高更亮的三音琶音。 */
  pickupHigh(): void {
    if (!this.ctx) return;
    const t = this.now();
    this.tone(660, t, 0.07, 'sine', 0.13, this.sfxBus);
    this.tone(880, t + 0.06, 0.07, 'sine', 0.13, this.sfxBus);
    this.tone(1174, t + 0.12, 0.1, 'sine', 0.12, this.sfxBus);
  }

  /** 投放音效球：依球種粗分，這裡用拋擲滑音 + 著地噪聲。 */
  cast(orbId: string): void {
    if (!this.ctx) return;
    const t = this.now();
    const low = orbId === 'nuke' || orbId === 'shotgun';
    this.tone(low ? 180 : 420, t, 0.18, 'square', 0.14, this.sfxBus, low ? 60 : 720);
    this.noise(t + 0.12, 0.1, 0.1, low ? 500 : 2400, this.sfxBus);
  }

  /** 爆炸／核爆：低頻轟鳴 + 長噪。 */
  explosion(): void {
    if (!this.ctx) return;
    const t = this.now();
    this.tone(90, t, 0.5, 'sine', 0.3, this.sfxBus, 40);
    this.noise(t, 0.5, 0.25, 300, this.sfxBus);
  }

  /** 玩家受擊：沉悶低鳴。 */
  hurt(): void {
    if (!this.ctx) return;
    this.tone(140, this.now(), 0.18, 'sawtooth', 0.18, this.sfxBus, 70);
  }

  /** 跳剪：數位切片啪聲。 */
  jumpCut(): void {
    if (!this.ctx) return;
    const t = this.now();
    this.noise(t, 0.05, 0.16, 4000, this.sfxBus);
    this.tone(520, t + 0.04, 0.08, 'square', 0.12, this.sfxBus, 180);
  }

  /** 影分身：迴聲般雙音疊加。 */
  clone(): void {
    if (!this.ctx) return;
    const t = this.now();
    this.tone(330, t, 0.16, 'triangle', 0.14, this.sfxBus);
    this.tone(330, t + 0.09, 0.16, 'triangle', 0.1, this.sfxBus);
    this.tone(495, t + 0.05, 0.14, 'sine', 0.1, this.sfxBus);
  }

  /** 畫中畫：視窗彈出音。 */
  pip(): void {
    if (!this.ctx) return;
    const t = this.now();
    this.tone(440, t, 0.08, 'square', 0.12, this.sfxBus, 660);
    this.tone(660, t + 0.08, 0.1, 'square', 0.1, this.sfxBus);
  }

  /** 介面點擊。 */
  ui(): void {
    if (!this.ctx) return;
    this.tone(700, this.now(), 0.05, 'sine', 0.1, this.sfxBus);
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
