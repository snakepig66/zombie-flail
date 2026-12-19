// 程序化音效：用 WebAudio 实时合成，不打包任何音频文件。
// 微信小游戏提供 wx.createWebAudioContext()，接口与浏览器 WebAudio 一致。

const NOTE = (semi, base) => base * Math.pow(2, semi / 12);

export class Sound {
  constructor(platform) {
    this.platform = platform;
    this.ctx = null;
    this.master = null;
    this.enabled = true;
    this.volume = 0.8;
    this.ready = false;
    this.lastPlay = {};
  }

  // 音频必须由用户的第一次触摸来解锁
  unlock() {
    if (this.ready) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = this.platform.audioContext();
    if (!AC) return;
    this.ctx = AC;
    this.master = AC.createGain();
    this.master.gain.value = this.volume * 0.5;
    this.master.connect(AC.destination);
    this.ready = true;
  }

  setVolume(v) {
    this.volume = v;
    if (this.master) this.master.gain.value = v * 0.5;
  }

  _now() { return this.ctx.currentTime; }

  // 通用发声：振荡器 + 音量包络 + 可选滑音
  tone(opts) {
    if (!this.ready || !this.enabled) return;
    const c = this.ctx;
    const t = this._now() + (opts.delay || 0);
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = opts.type || 'sine';
    osc.frequency.setValueAtTime(opts.freq || 440, t);
    if (opts.slide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.slide), t + (opts.dur || 0.15));
    const peak = Math.max(0.0001, opts.gain == null ? 0.25 : opts.gain);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + (opts.attack || 0.005));
    g.gain.exponentialRampToValueAtTime(0.0001, t + (opts.dur || 0.15));
    osc.connect(g);
    if (opts.filter) {
      const f = c.createBiquadFilter();
      f.type = opts.filter;
      f.frequency.value = opts.filterFreq || 1200;
      g.connect(f);
      f.connect(this.master);
    } else {
      g.connect(this.master);
    }
    osc.start(t);
    osc.stop(t + (opts.dur || 0.15) + 0.05);
  }

  // 噪声：打击、爆炸、撞击时用
  noise(opts) {
    if (!this.ready || !this.enabled) return;
    const c = this.ctx;
    const o = opts || {};
    const t = this._now() + (o.delay || 0);
    const dur = o.dur || 0.2;
    const buf = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource();
    src.buffer = buf;
    const g = c.createGain();
    g.gain.setValueAtTime(o.gain == null ? 0.3 : o.gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const f = c.createBiquadFilter();
    f.type = o.filter || 'lowpass';
    f.frequency.setValueAtTime(o.freq || 900, t);
    if (o.sweep) f.frequency.exponentialRampToValueAtTime(Math.max(60, o.sweep), t + dur);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  // 同一个音效在极短时间内只播一次，避免密集碰撞时声音糊成一团
  _gate(name, gapMs) {
    const now = Date.now();
    if (this.lastPlay[name] && now - this.lastPlay[name] < (gapMs || 40)) return false;
    this.lastPlay[name] = now;
    return true;
  }

  // ---- 游戏用到的音效 ----

  bounce(strength) {
    if (!this._gate('bounce', 30)) return;
    const s = Math.min(1, strength || 0.5);
    this.tone({ type: 'triangle', freq: 520 + s * 260, slide: 300 + s * 120, dur: 0.07, gain: 0.12 + s * 0.1 });
  }

  hit() {
    if (!this._gate('hit', 35)) return;
    this.noise({ dur: 0.08, gain: 0.18, freq: 1800, sweep: 500 });
    this.tone({ type: 'square', freq: 180, slide: 90, dur: 0.08, gain: 0.08 });
  }

  crit() {
    if (!this._gate('crit', 60)) return;
    this.noise({ dur: 0.14, gain: 0.28, freq: 3200, sweep: 400 });
    this.tone({ type: 'sawtooth', freq: 880, slide: 220, dur: 0.16, gain: 0.14 });
  }

  // 链锤敲在铁锅上：清脆的金属声。击碎时更亮
  clank(broken) {
    if (!this._gate('clank', 40)) return;
    this.tone({ type: 'square', freq: broken ? 1480 : 1040, slide: 620, dur: 0.09, gain: 0.09 });
    this.noise({ dur: 0.07, gain: 0.12, freq: 3600, sweep: 1800 });
    if (broken) this.tone({ type: 'triangle', freq: 1975, dur: 0.1, gain: 0.07, delay: 0.03 });
  }

  coin() {
    if (!this._gate('coin', 50)) return;
    this.tone({ type: 'square', freq: 1318, dur: 0.06, gain: 0.08 });
    this.tone({ type: 'square', freq: 1760, dur: 0.12, gain: 0.08, delay: 0.06 });
  }

  uiTap() {
    this.tone({ type: 'sine', freq: 660, slide: 520, dur: 0.06, gain: 0.1 });
  }

  uiBack() {
    this.tone({ type: 'sine', freq: 440, slide: 330, dur: 0.08, gain: 0.1 });
  }

  levelUp() {
    [523, 659, 784, 1046].forEach((f, i) => this.tone({ type: 'triangle', freq: f, dur: 0.18, gain: 0.14, delay: i * 0.07 }));
  }

  pick() {
    [784, 988, 1175].forEach((f, i) => this.tone({ type: 'triangle', freq: f, dur: 0.12, gain: 0.12, delay: i * 0.05 }));
  }

  bossWarn() {
    this.tone({ type: 'sawtooth', freq: 110, slide: 220, dur: 0.5, gain: 0.12, filter: 'lowpass', filterFreq: 600 });
    this.tone({ type: 'sawtooth', freq: 165, slide: 330, dur: 0.5, gain: 0.08, filter: 'lowpass', filterFreq: 600, delay: 0.1 });
  }

  // 僵尸王出现：一声低沉拖长的呻吟
  groan() {
    if (!this._gate('groan', 300)) return;
    this.tone({ type: 'sawtooth', freq: 95, slide: 70, dur: 0.9, gain: 0.12, filter: 'lowpass', filterFreq: 420 });
    this.tone({ type: 'square', freq: 142, slide: 100, dur: 0.7, gain: 0.05, filter: 'lowpass', filterFreq: 500, delay: 0.15 });
  }

  explode() {
    this.noise({ dur: 0.45, gain: 0.35, freq: 1400, sweep: 80 });
    this.tone({ type: 'sine', freq: 120, slide: 40, dur: 0.4, gain: 0.3 });
  }

  // 链锤扫中僵尸后的爆炸。连击越高音调越高，像一路往上爬的音阶。
  boom(combo) {
    if (!this._gate('boom', 30)) return;
    const step = Math.min(18, combo || 1);
    const freq = 330 * Math.pow(2, step / 12);
    this.noise({ dur: 0.16, gain: 0.16, freq: 1800, sweep: 200 });
    this.tone({ type: 'triangle', freq, slide: freq * 0.5, dur: 0.18, gain: 0.12 });
    if (step >= 10) this.tone({ type: 'sine', freq: freq * 1.5, dur: 0.12, gain: 0.05 });
  }

  // 机架被晃坏：金属摩擦的刺耳声，接着是断电一样的下坠
  tilt() {
    this.noise({ dur: 0.5, gain: 0.28, freq: 2600, sweep: 300 });
    this.tone({ type: 'sawtooth', freq: 880, slide: 70, dur: 0.6, gain: 0.2, filter: 'lowpass', filterFreq: 900 });
    this.tone({ type: 'square', freq: 98, slide: 40, dur: 0.5, gain: 0.16, delay: 0.12 });
  }

  lose() {
    [392, 349, 311, 262].forEach((f, i) => this.tone({ type: 'triangle', freq: f, dur: 0.25, gain: 0.12, delay: i * 0.16 }));
  }

  win() {
    [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone({ type: 'triangle', freq: f, dur: 0.22, gain: 0.13, delay: i * 0.09 }));
  }

  // 钱袋僵尸出现：两声清脆的铃
  goldSpawn() {
    this.tone({ type: 'triangle', freq: 1568, dur: 0.12, gain: 0.08 });
    this.tone({ type: 'triangle', freq: 2093, dur: 0.2, gain: 0.08, delay: 0.09 });
  }

  // 狂奔僵尸蓄力：一声由低到高的呼啸
  dashWarn() {
    if (!this._gate('dashWarn', 120)) return;
    this.tone({ type: 'sawtooth', freq: 220, slide: 880, dur: 0.5, gain: 0.07, filter: 'lowpass', filterFreq: 1400 });
  }

  // 狂奔僵尸冲出去：短促的破风声
  dash() {
    if (!this._gate('dash', 80)) return;
    this.noise({ dur: 0.18, gain: 0.14, freq: 2600, sweep: 700 });
  }

  // 寄生僵尸裂开
  split() {
    if (!this._gate('split', 50)) return;
    this.tone({ type: 'square', freq: 660, slide: 220, dur: 0.1, gain: 0.08 });
  }

  // 僵尸王召唤小僵尸
  summon() {
    if (!this._gate('summon', 200)) return;
    this.tone({ type: 'sawtooth', freq: 140, slide: 90, dur: 0.3, gain: 0.1, filter: 'lowpass', filterFreq: 500 });
  }

  // 暴走：一串上行的音阶，加一阵上扬的噪声
  overdrive() {
    [392, 523, 659, 784, 1046, 1318].forEach((f, i) => this.tone({ type: 'square', freq: f, dur: 0.14, gain: 0.07, delay: i * 0.05 }));
    this.noise({ dur: 0.6, gain: 0.18, freq: 400, sweep: 3200 });
  }

  // 全垒打：全场冲击波
  nova() {
    this.noise({ dur: 0.7, gain: 0.32, freq: 2600, sweep: 120 });
    this.tone({ type: 'sine', freq: 90, slide: 45, dur: 0.6, gain: 0.3 });
    this.tone({ type: 'triangle', freq: 1046, slide: 523, dur: 0.4, gain: 0.1 });
  }

  shoot() {
    if (!this._gate('shoot', 50)) return;
    this.tone({ type: 'sine', freq: 740, slide: 1180, dur: 0.08, gain: 0.06 });
  }

  // ---- 新玩法音效 ----

  // 甩鞭蓄势与命中
  whoosh(speed) {
    if (!this._gate('whoosh', 240)) return;
    const k = Math.min(1, Math.max(0.2, ((speed || 1800) - 1600) / 1400));
    this.noise({ dur: 0.12, gain: 0.045 * k, filter: 'bandpass', freq: 650 + k * 700, sweep: 320 });
  }

  whip(primed) {
    if (!this._gate('whip', primed ? 180 : 60)) return;
    if (primed) {
      this.tone({ type: 'sine', freq: 620, slide: 1180, dur: 0.11, gain: 0.07 });
      return;
    }
    this.noise({ dur: 0.16, gain: 0.28, filter: 'bandpass', freq: 2800, sweep: 520 });
    this.tone({ type: 'sawtooth', freq: 1100, slide: 210, dur: 0.13, gain: 0.13 });
  }

  // 保龄球互撞 / 撞墙
  knock() {
    if (!this._gate('knock', 45)) return;
    this.tone({ type: 'triangle', freq: 290, slide: 120, dur: 0.09, gain: 0.13 });
    this.noise({ dur: 0.06, gain: 0.09, freq: 1100, sweep: 360 });
  }

  wallSlam() {
    if (!this._gate('wallSlam', 55)) return;
    this.noise({ dur: 0.14, gain: 0.22, freq: 950, sweep: 140 });
    this.tone({ type: 'square', freq: 150, slide: 55, dur: 0.14, gain: 0.13 });
  }

  // 反弹酸液弹
  deflectShot() {
    if (!this._gate('deflectShot', 50)) return;
    this.tone({ type: 'triangle', freq: 580, slide: 1460, dur: 0.13, gain: 0.14 });
    this.tone({ type: 'sine', freq: 1160, slide: 1840, dur: 0.09, gain: 0.08, delay: 0.03 });
  }

  // 炸药桶 / 炸弹尸大爆
  barrelBoom() {
    if (!this._gate('barrelBoom', 60)) return;
    this.noise({ dur: 0.55, gain: 0.36, freq: 1500, sweep: 65 });
    this.tone({ type: 'sine', freq: 110, slide: 34, dur: 0.48, gain: 0.32 });
    this.tone({ type: 'sawtooth', freq: 220, slide: 55, dur: 0.24, gain: 0.10, filter: 'lowpass', filterFreq: 700 });
  }

  // 道具拾取 / 回血 / 护盾破裂
  pickup() {
    if (!this._gate('pickup', 40)) return;
    [660, 880, 1175].forEach((f, i) => this.tone({ type: 'triangle', freq: f, dur: 0.11, gain: 0.10, delay: i * 0.04 }));
  }

  heal() {
    if (!this._gate('heal', 80)) return;
    [523, 659, 784, 1046].forEach((f, i) => this.tone({ type: 'sine', freq: f, dur: 0.16, gain: 0.11, delay: i * 0.05 }));
  }

  shieldBreak() {
    this.noise({ dur: 0.22, gain: 0.22, filter: 'highpass', freq: 1600, sweep: 600 });
    this.tone({ type: 'triangle', freq: 1320, slide: 420, dur: 0.22, gain: 0.14 });
  }

  // 元素特效：雷弧 / 霜冻 / 灼烧融合
  zap() {
    if (!this._gate('zap', 70)) return;
    this.tone({ type: 'sawtooth', freq: 1480, slide: 420, dur: 0.09, gain: 0.08, filter: 'bandpass', filterFreq: 2000 });
    this.noise({ dur: 0.06, gain: 0.09, filter: 'highpass', freq: 2400, sweep: 1100 });
  }

  freeze() {
    if (!this._gate('freeze', 90)) return;
    this.tone({ type: 'sine', freq: 1760, slide: 1240, dur: 0.12, gain: 0.06 });
  }

  burn() {
    if (!this._gate('burn', 90)) return;
    this.noise({ dur: 0.12, gain: 0.08, filter: 'bandpass', freq: 1400, sweep: 600 });
  }

  // 刷新强化 / 流派共鸣 / 完美波次 / 点金震荡
  reroll() {
    [520, 680, 920].forEach((f, i) => this.tone({ type: 'sine', freq: f, dur: 0.08, gain: 0.09, delay: i * 0.035 }));
  }

  synergy() {
    [523, 659, 784, 988, 1318, 1568].forEach((f, i) => this.tone({ type: 'triangle', freq: f, dur: 0.22, gain: 0.12, delay: i * 0.06 }));
  }

  perfectWave() {
    [587, 740, 880, 1175].forEach((f, i) => this.tone({ type: 'triangle', freq: f, dur: 0.18, gain: 0.12, delay: i * 0.065 }));
  }

  goldWave() {
    [988, 1318, 1568, 2093].forEach((f, i) => this.tone({ type: 'square', freq: f, dur: 0.11, gain: 0.06, delay: i * 0.04 }));
  }

  // ---- 英雄进化 / 新僵尸 / Boss 音效 ----
  evolve() {
    [392, 523, 659, 784, 1046, 1318].forEach((f, i) => this.tone({ type: 'triangle', freq: f, dur: 0.24, gain: 0.14, delay: i * 0.055 }));
    this.noise({ dur: 0.45, gain: 0.16, filter: 'highpass', freq: 900, sweep: 2400 });
  }

  shieldBlock() {
    if (!this._gate('shieldBlock', 50)) return;
    this.tone({ type: 'square', freq: 240, slide: 110, dur: 0.08, gain: 0.11 });
    this.noise({ dur: 0.06, gain: 0.11, filter: 'bandpass', freq: 1400, sweep: 600 });
  }

  bossEnrage() {
    this.tone({ type: 'sawtooth', freq: 88, slide: 185, dur: 0.7, gain: 0.16, filter: 'lowpass', filterFreq: 520 });
    this.tone({ type: 'sawtooth', freq: 132, slide: 277, dur: 0.65, gain: 0.12, filter: 'lowpass', filterFreq: 680, delay: 0.08 });
    this.noise({ dur: 0.42, gain: 0.18, freq: 1200, sweep: 220 });
  }

  bossSkill() {
    if (!this._gate('bossSkill', 140)) return;
    this.tone({ type: 'sawtooth', freq: 160, slide: 420, dur: 0.28, gain: 0.09, filter: 'lowpass', filterFreq: 1100 });
  }

  healerPulse() {
    if (!this._gate('healerPulse', 200)) return;
    this.tone({ type: 'sine', freq: 620, slide: 940, dur: 0.16, gain: 0.06 });
  }
}
