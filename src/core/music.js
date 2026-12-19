// 背景音乐：用 WebAudio 实时合成的简短循环，不打包音频文件。
// 两首曲子：界面用舒缓的，对局用节奏紧的。

const BEAT = 0.5;   // 每拍秒数

// 音名到半音数
const N = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function hz(name) {
  const m = /^([A-G])(#?)(\d)$/.exec(name);
  const semi = N[m[1]] + (m[2] ? 1 : 0) + (Number(m[3]) + 1) * 12;
  return 440 * Math.pow(2, (semi - 69) / 12);
}

// 界面曲：C 大调琶音，慢速
const MENU = ['C4', 'E4', 'G4', 'B4', 'C5', 'B4', 'G4', 'E4', 'A3', 'C4', 'E4', 'G4', 'A4', 'G4', 'E4', 'C4',
  'F3', 'A3', 'C4', 'E4', 'F4', 'E4', 'C4', 'A3', 'G3', 'B3', 'D4', 'F4', 'G4', 'F4', 'D4', 'B3'];
// 对局曲：小调，节奏更密
const BATTLE = ['A3', 'A4', 'E4', 'A4', 'C5', 'A4', 'E4', 'A4', 'G3', 'G4', 'D4', 'G4', 'B4', 'G4', 'D4', 'G4',
  'F3', 'F4', 'C4', 'F4', 'A4', 'F4', 'C4', 'F4', 'E3', 'E4', 'B3', 'E4', 'G4', 'E4', 'B3', 'E4'];

export class Music {
  constructor(platform) {
    this.platform = platform;
    this.ctx = null;
    this.master = null;
    this.enabled = true;
    this.current = '';
    this.timer = null;
    this.step = 0;
    this.ready = false;
    this.intensity = 'normal'; // normal / boss / overdrive
  }

  unlock() {
    if (this.ready) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = this.platform.audioContext();
    if (!AC) return;
    this.ctx = AC;
    this.master = AC.createGain();
    this.master.gain.value = 0.16;
    this.master.connect(AC.destination);
    this.ready = true;
    if (this.current) this._start(this.current);
  }

  play(name) {
    if (this.current === name) return;
    this.current = name;
    if (this.ready) this._start(name);
  }

  setIntensity(level) {
    if (level !== 'normal' && level !== 'boss' && level !== 'overdrive') return;
    this.intensity = level;
  }

  _start(name) {
    this._stopTimer();
    this.step = 0;
    this.melody = name === 'battle' ? BATTLE : MENU;
    const baseBeat = name === 'battle' ? 0.36 : BEAT;
    const tick = () => {
      if (!this.enabled) return;
      const inten = name === 'battle' ? this.intensity : 'normal';
      const beat = inten === 'overdrive' ? baseBeat * 0.78 : inten === 'boss' ? baseBeat * 0.88 : baseBeat;
      const i = this.step % this.melody.length;
      const f = hz(this.melody[i]);
      this._note(f, beat * 0.9, inten === 'overdrive' ? 'sawtooth' : 'triangle', inten === 'overdrive' ? 0.34 : 0.5);
      // 每 4 拍加一个低音
      if (i % 4 === 0) this._note(f / 2, beat * 3.0, inten === 'boss' ? 'sawtooth' : 'sine', inten === 'normal' ? 0.6 : 0.42);
      // 对局曲加节奏脉冲（Boss / 暴走时更紧）
      if (this.melody === BATTLE && i % 2 === 1) this._note(inten === 'overdrive' ? 146 : 110, 0.055, 'square', inten === 'overdrive' ? 0.17 : 0.12);
      if (this.melody === BATTLE && inten === 'overdrive' && i % 4 === 2) this._note(f * 2, beat * 0.4, 'triangle', 0.14);
      this.step++;
      this.timer = setTimeout(tick, beat * 1000);
    };
    tick();
  }

  _note(freq, dur, type, gain) {
    const c = this.ctx;
    const t = c.currentTime;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  _stopTimer() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  setEnabled(on) {
    this.enabled = on;
    if (!on) this._stopTimer();
    else if (this.current && this.ready) this._start(this.current);
  }

  // 切到后台时暂停
  pause() { this._stopTimer(); }
  resume() { if (this.current && this.ready && this.enabled) this._start(this.current); }
}
