// 向僵尸抡锤 - 微信小游戏入口。由 scripts/build.mjs 自动生成，不要手改。
(function() {
  var __modules = {};
  var __cache = {};
  // 模块可以互相引用：模块函数一开头就登记导出对象，所以循环引用的另一方拿到的
  // 是同一个对象；等两个模块都执行完，对象里的内容就齐了。
  // 这要求模块只在函数内部（而不是模块顶层）使用别的模块导出的东西。
  function __require(id) {
    if (__cache[id]) return __cache[id];
    var exports = {};
    __cache[id] = exports;
    __modules[id](exports);
    return exports;
  }
// ---- src/main.js ----
__modules[0] = function(exports) {
// 游戏入口：组装平台、存档、音效、场景，并启动主循环。
// 微信小游戏的打包产物和浏览器调试页都调用同一个 boot()。

const { App } = __require(1);
const { Sound } = __require(4);
const { Music } = __require(5);
const { Save } = __require(6);
const { ADS } = __require(8);
const { Assets } = __require(9);
const { Meta } = __require(11);
__require(13);
const { parseChallenge, buildChallengeQuery, acceptChallenge, challengeTitle } = __require(14);
const { Home } = __require(15);
const { SwingScene } = __require(30);
const { Talents } = __require(32);
const { Balls } = __require(34);
const { Quests } = __require(35);
const { Achievements } = __require(36);
const { Checkin } = __require(37);
const { Settings } = __require(38);
const { Board } = __require(39);
const { Daily } = __require(40);
const { Modes } = __require(41);
const { Camp } = __require(42);
const { Codex } = __require(43);
const { setIconAssets } = __require(20);

function boot(platform, opts) {
  const o = opts || {};
  const save = new Save(platform);
  const sound = new Sound(platform);
  sound.enabled = save.data.settings.sfx;
  const music = new Music(platform);
  music.enabled = save.data.settings.music;
  const meta = new Meta(save);
  const app = new App(platform, { sound, music, save });
  app.meta = meta;
  // 图片素材：后台加载，不等它。加载好之前画面用程序化画法，加载好之后自动换成贴图
  const assets = new Assets(platform, o.assetBase);
  app.assets = assets;
  assets.load();
  setIconAssets(assets);
  // 广告位：优先用启动时传入的配置，否则用 ads.config.js 里的默认值。
  // 启动参数里带 ad=1 时启用测试广告位，方便在开发工具和真机上调试复活与翻倍的流程。
  const q = platform.launchQuery() || {};
  const testAds = q.ad === '1' || o.testAds === true ? { rewarded: 'test-rewarded', interstitial: 'test-interstitial' } : {};
  app.ads = Object.assign({}, ADS, testAds, o.ads || {});
  app.register('home', new Home());
  // 对局场景：名字沿用 play，主页、排行榜与测试都通过这个名字进入对局
  app.register('play', new SwingScene());
  app.register('talents', new Talents());
  app.register('balls', new Balls());
  app.register('quests', new Quests());
  app.register('achievements', new Achievements());
  app.register('checkin', new Checkin());
  app.register('settings', new Settings());
  app.register('board', new Board());
  app.register('daily', new Daily());
  app.register('modes', new Modes());
  app.register('camp', new Camp());
  app.register('codex', new Codex());
  platform.configAds(app.ads);
  // 好友挑战：从分享卡片点进来时，启动参数里带着对方的波次和那一局的种子。
  // 记进存档，主页会弹出挑战横幅；接受后用同一个种子打一局，超过对方的波次就算赢。
  const takeChallenge = query => {
    const ch = parseChallenge(query);
    if (!ch) return false;
    if (acceptChallenge(save, ch, Date.now())) save.save();
    return true;
  };
  takeChallenge(q);
  // 被动分享（右上角菜单）：带上自己的最高纪录，以及打出它的那一局的种子
  platform.setupShare(() => {
    const d = save.data;
    const card = d.bestWave > 0 && d.bestSeed
      ? { title: challengeTitle(d.bestWave), query: buildChallengeQuery(d.bestWave, d.bestSeed) }
      : meta.shareCard();
    card.imageUrl = assets.path('share_card');
    return card;
  });
  // 切到后台时停掉背景音乐，并把还没落盘的存档写掉（lastSeen 也顺带更新，离线奖励按真实离开时间算）
  platform.onHide(() => {
    music.pause();
    save.save();
  });
  platform.onShow(res => {
    music.resume();
    // 游戏在后台时又从分享卡片点进来：同样接收挑战，并让主页重新弹出横幅
    if (res && takeChallenge(res.query) && app.currentName === 'home') app.go('home');
  });
  app.start('home');
  return app;
}

exports.boot = boot;
};

// ---- src/core/app.js ----
__modules[1] = function(exports) {
// 应用外壳：画布、帧循环、场景切换、输入分发。
// 所有界面（场景）实现同一组方法：enter / exit / update / draw / onPress / onMove / onRelease。

const { Tweens } = __require(2);
const { clamp } = __require(3);

class App {
  constructor(platform, opts) {
    this.platform = platform;
    this.canvas = platform.createCanvas();
    this.ctx = this.canvas.getContext('2d');
    this.sound = opts.sound;
    this.music = opts.music || null;
    this.save = opts.save;
    this.scenes = {};
    this.current = null;
    this.currentName = '';
    this.stack = [];
    this.tweens = new Tweens();
    this.time = 0;
    this.last = 0;
    this.w = 375;
    this.h = 667;
    this.dpr = 1;
    this.safeTop = 0;
    this.safeBottom = 0;
    this.capsuleRight = 0;
    // 渲染像素比的上限：帧率不够时逐级下调（3 → 2 → 1.5 → 1），只降不升
    this.dprCap = 3;
    this.slow = { time: 0, frames: 0 };
    this.trial = null;
    this.adaptDone = false;
    this.pressed = false;
    this.pointer = { x: 0, y: 0 };
    // 点击音效与按压缩放由场景里的按钮自己处理，这里只记录按下时的位置
    this.pressAt = { x: 0, y: 0 };
    this.resize();
    platform.onResize(() => this.resize());
    platform.onPointer({
      down: (x, y) => this.press(x, y),
      move: (x, y) => this.move(x, y),
      up: (x, y) => this.release(x, y),
      cancel: () => { this.pressed = false; if (this.current && this.current.onRelease) this.current.onRelease(-1, -1); },
      wheel: dy => this.wheel(dy),
    });
  }

  resize() {
    const size = this.platform.getSize();
    this.w = size.width;
    this.h = size.height;
    this.dpr = Math.min(size.dpr, this.dprCap);
    this.safeTop = size.safeTop;
    this.safeBottom = size.safeBottom;
    this.capsuleRight = size.capsuleRight || 0;
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (this.current && this.current.onResize) this.current.onResize(this.w, this.h);
  }

  register(name, scene) {
    scene.app = this;
    this.scenes[name] = scene;
  }

  go(name, params) {
    if (this.current && this.current.exit) this.current.exit();
    this.current = this.scenes[name];
    this.currentName = name;
    if (this.music) this.music.play(name === 'play' ? 'battle' : 'menu');
    this.tweens.list.length = 0;
    this.pressed = false;
    if (this.current.enter) this.current.enter(params || {});
  }

  // 叠一层界面（例如暂停），关闭后回到原来的界面。
  push(name, params) {
    if (this.current) this.stack.push(this.currentName);
    this.go(name, params);
  }

  pop(params) {
    const name = this.stack.pop() || this.currentName;
    this.go(name, params);
  }

  start(name) {
    this.go(name);
    this.last = Date.now();
    const frame = now => {
      // requestAnimationFrame 会传入时间戳（毫秒）；没有传入时才读系统时钟
      const t = typeof now === 'number' && now > 0 ? now : Date.now();
      const dt = clamp((t - this.last) / 1000, 0, 0.05);
      this.last = t;
      this.step(dt);
      this.platform.requestFrame(frame);
    };
    this.platform.requestFrame(frame);
  }

  // 推进一帧并绘制。测试里可以直接调用，不必等待真实的帧回调。
  step(dt) {
    this.time += dt;
    this.watchFrameTime(dt);
    if (!this.current) return;
    if (this.current.update) this.current.update(dt);
    this.tweens.update(dt);
    this.ctx.save();
    if (this.current.draw) this.current.draw(this.ctx);
    this.ctx.restore();
  }

  // 低端机保护：连续 120 帧的平均帧时间超过 24 毫秒，就把渲染像素比降一级。
  // 降完观察 120 帧：帧时间没有明显变好，说明瓶颈不在分辨率（例如设备锁了 30 帧），
  // 恢复原样并不再调整；变好了就继续盯着，还慢就再降一级。
  watchFrameTime(dt) {
    if (this.adaptDone) return;
    const w = this.slow;
    w.time += dt; w.frames++;
    if (w.frames < 120) return;
    const avg = w.time / w.frames;
    w.time = 0; w.frames = 0;
    if (this.trial) {
      if (avg > this.trial.avg * 0.9) { this.dprCap = this.trial.cap; this.resize(); this.adaptDone = true; }
      this.trial = null;
      return;
    }
    if (avg > 0.024 && this.dprCap > 1) {
      this.trial = { avg, cap: this.dprCap };
      this.dprCap = Math.max(1, this.dprCap - 0.5);
      this.resize();
    }
  }

  press(x, y) {
    this.pressed = true;
    this.pointer.x = x; this.pointer.y = y;
    this.pressAt.x = x; this.pressAt.y = y;
    if (this.sound) {
      this.sound.unlock();
      if (this.music) this.music.unlock();
    }
    if (this.current && this.current.onPress) this.current.onPress(x, y);
  }

  move(x, y) {
    this.pointer.x = x; this.pointer.y = y;
    if (this.current && this.current.onMove) this.current.onMove(x, y);
  }

  release(x, y) {
    this.pressed = false;
    if (this.current && this.current.onRelease) this.current.onRelease(x, y);
  }

  // 鼠标滚轮滚动支持（网页桌面端）：场景可自定义 onWheel，否则自动驱动 PageFrame 列表滚动
  wheel(dy) {
    const cur = this.current;
    if (!cur || !Number.isFinite(dy)) return;
    if (typeof cur.onWheel === 'function') { cur.onWheel(dy); return; }
    if (cur.frame && typeof cur.frame.scroll === 'number') {
      const max = Math.max(0, cur.frame.maxScroll || 0);
      cur.frame.scroll = Math.max(0, Math.min(max, cur.frame.scroll + dy * 0.65));
    }
  }

  vibrate(kind) {
    if (!this.save || !this.save.data.settings.vibrate) return;
    this.platform.vibrate(kind);
  }
}

exports.App = App;
};

// ---- src/core/tweens.js ----
__modules[2] = function(exports) {
// 补间：对任意对象的数值属性做时间插值。每帧 update 一次。
const { Ease } = __require(3);

class Tweens {
  constructor() { this.list = []; }

  // target 上的 props 会被插值到指定值。opts: duration(秒), ease, delay, onDone, onUpdate
  to(target, props, opts) {
    const o = opts || {};
    const from = {};
    for (const k in props) from[k] = target[k];
    const tw = {
      target, from, to: props,
      t: -(o.delay || 0),
      duration: o.duration == null ? 0.3 : o.duration,
      ease: o.ease || Ease.outCubic,
      onDone: o.onDone, onUpdate: o.onUpdate,
      dead: false,
    };
    this.list.push(tw);
    return tw;
  }

  // 延迟若干秒后执行回调
  delay(seconds, fn) {
    return this.to({}, {}, { duration: 0.0001, delay: seconds, onDone: fn });
  }

  killOf(target) {
    for (const tw of this.list) if (tw.target === target) tw.dead = true;
    this.list = this.list.filter(tw => !tw.dead);
  }

  update(dt) {
    if (!this.list.length) return;
    const keep = [];
    for (const tw of this.list) {
      if (tw.dead) continue;
      tw.t += dt;
      if (tw.t < 0) { keep.push(tw); continue; }
      const p = tw.duration <= 0 ? 1 : Math.min(1, tw.t / tw.duration);
      const e = tw.ease(p);
      for (const k in tw.to) tw.target[k] = tw.from[k] + (tw.to[k] - tw.from[k]) * e;
      if (tw.onUpdate) tw.onUpdate(tw.target, e);
      if (p < 1) keep.push(tw);
      else if (tw.onDone) tw.onDone(tw.target);
    }
    this.list = keep;
  }
}

exports.Tweens = Tweens;
};

// ---- src/core/math.js ----
__modules[3] = function(exports) {
// 数学工具：向量运算、缓动函数、夹取与插值。

const TAU = Math.PI * 2;

function clamp(v, min, max) { return v < min ? min : v > max ? max : v; }
function lerp(a, b, t) { return a + (b - a) * t; }
function invLerp(a, b, v) { return b === a ? 0 : (v - a) / (b - a); }
function sign(v) { return v < 0 ? -1 : v > 0 ? 1 : 0; }
// 映射到 [0, 1]：v <= 0 取 0，v >= 1 取 1，中间平滑过渡
function smooth(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
function dist(ax, ay, bx, by) { return Math.hypot(bx - ax, by - ay); }
function dist2(ax, ay, bx, by) { const dx = bx - ax, dy = by - ay; return dx * dx + dy * dy; }

const Ease = {
  linear: t => t,
  inQuad: t => t * t,
  outQuad: t => 1 - (1 - t) * (1 - t),
  inOutQuad: t => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  inCubic: t => t * t * t,
  outCubic: t => 1 - Math.pow(1 - t, 3),
  inOutCubic: t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  outQuart: t => 1 - Math.pow(1 - t, 4),
  outBack: t => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
  outElastic: t => (t === 0 || t === 1 ? t : -Math.pow(2, 10 * t - 10) * Math.sin((t * 10 - 0.75) * (TAU / 3)) + 1),
  outBounce: t => {
    const n1 = 7.5625;
    const d1 = 2.75;
    if (t < 1 / d1) return n1 * t * t;
    if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
    if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
    return n1 * (t -= 2.625 / d1) * t + 0.984375;
  },
};

exports.clamp = clamp;
exports.lerp = lerp;
exports.invLerp = invLerp;
exports.sign = sign;
exports.smooth = smooth;
exports.dist = dist;
exports.dist2 = dist2;
exports.TAU = TAU;
exports.Ease = Ease;
};

// ---- src/core/sound.js ----
__modules[4] = function(exports) {
// 程序化音效：用 WebAudio 实时合成，不打包任何音频文件。
// 微信小游戏提供 wx.createWebAudioContext()，接口与浏览器 WebAudio 一致。

const NOTE = (semi, base) => base * Math.pow(2, semi / 12);

class Sound {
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

exports.Sound = Sound;
};

// ---- src/core/music.js ----
__modules[5] = function(exports) {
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

class Music {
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

exports.Music = Music;
};

// ---- src/core/save.js ----
__modules[6] = function(exports) {
// 本地存档：记录玩家的长期进度。带版本号与字段补全，旧存档在新增字段后也能正常读取。

const { BALLS, BALL_BY_ID, BALL_MAX_LEVEL, DIFFICULTY_BY_ID, HERO_SKIN_BY_ID } = __require(7);

const KEY = 'marble_realm_save_v1';
const SAVE_VERSION = 5;
const FIRST_BALL = 'amber';

function defaultSave() {
  return {
    version: SAVE_VERSION,
    createdAt: Date.now(),
    // 货币
    coins: 0,
    gems: 0,
    ore: 0,             // 锻造矿石（由营地补给箱、快速巡逻、空投与活跃宝箱产出）
    // 成长
    level: 1,           // 玩家等级，靠局内获得的经验提升
    xp: 0,
    bestWave: 0,        // 历史最高波次
    bestSeed: 0,        // 打出历史最高波次那一局的种子（分享战绩时带上它）
    bestScore: 0,
    totalKills: 0,
    totalRuns: 0,
    totalPlaySeconds: 0,
    // 天赋：每项的等级与突破阶数（0~3）
    talents: {},
    talentTiers: {},
    // 主线三难度：已通关难度列表 & 当前选中难度
    clearedDiffs: [],
    selectedDiff: 'normal',
    // 特色模式每日次数与纪录（首领讨伐 / 淘金狂潮）
    modes: { day: '', bossrushTries: 0, goldrushTries: 0, bossrushBonus: 0, goldrushBonus: 0, bossrushBest: 0, goldrushBest: 0, bossrushCleared: false },
    // 营地巡逻挂机进度、建筑等级与荒原空投冷却
    camp: { lastClaim: Date.now(), tower: 0, forge: 0, depot: 0, quickDay: '', quickUsed: 0, quickAdUsed: 0, lastAirdrop: 0 },
    // 已解锁的武器、当前装备、强化等级（1~20）与锻造星级（0~5）
    balls: [FIRST_BALL],
    ball: FIRST_BALL,
    ballLevels: {},
    ballStars: {},
    // 可选主角形象（默认脑核进化；圣辉女武神免费开放）
    heroSkins: ['classic', 'valkyrie'],
    heroSkin: 'classic',
    // 末日图鉴：已遇见的强化/僵尸/首领与已领钻条目
    relicsSeen: [],
    zombiesSeen: [],
    bossesSeen: [],
    codexClaimed: [],
    // 每日活跃度与宝箱领取记录
    activity: { day: '', pts: 0, claimed: [] },
    // 每日
    lastDailyDay: '',   // 上次领取每日奖励的日期（YYYY-MM-DD）
    dailyStreak: 0,
    dailyClaimed: false,
    freeAdDay: '',      // 主页「看视频领金币」上次领取的日期
    checkinDays: [],    // 本月已签到的日期
    checkinMonth: '',
    // 任务：id -> 进度
    quests: {},
    questsDay: '',
    questsClaimed: [],
    // 成就：已完成的 id
    achievements: [],
    // 统计，供成就系统使用
    stats: { crits: 0, bounces: 0, bosses: 0, revives: 0, maxCombo: 0, wavesCleared: 0, coinsEarned: 0, pickups: 0, ballsFired: 0, damageDealt: 0, runsWon: 0, tripleSame: 0, shells: 0, synergies: 0, contracts: 0, airdrops: 0, specialRuns: 0 },
    // 设置
    // control：操作方式，'stick' 摇杆（默认）或 'direct' 直接按住
    // overdriveMode：暴走释放方式，'auto' 自动（默认）或 'manual' 手动
    settings: { music: true, sfx: true, vibrate: true, quality: 'high', control: 'stick', overdriveMode: 'auto' },
    // 新手引导
    tutorialDone: false,
    tiltLearned: false,     // 玩家是否已经用过晃台，用过之后就不再提示
    // 离线奖励的时间戳
    lastSeen: Date.now(),
  };
}

// 把旧存档升级到当前版本，并补上缺失的字段
function migrate(raw) {
  const base = defaultSave();
  if (!raw || typeof raw !== 'object') return base;
  const out = Object.assign({}, base, raw);
  out.settings = Object.assign({}, base.settings, raw.settings || {});
  // 操作方式只认摇杆和直接按住两种：老存档没有这个字段、或者写进了别的值，一律按默认的摇杆
  if (out.settings.control !== 'stick' && out.settings.control !== 'direct') out.settings.control = base.settings.control;
  if (out.settings.overdriveMode !== 'auto' && out.settings.overdriveMode !== 'manual') out.settings.overdriveMode = 'auto';
  out.stats = Object.assign({}, base.stats, raw.stats || {});
  out.talents = Object.assign({}, raw.talents || {});
  out.talentTiers = raw.talentTiers && typeof raw.talentTiers === 'object' ? Object.assign({}, raw.talentTiers) : {};
  out.clearedDiffs = Array.isArray(raw.clearedDiffs) ? raw.clearedDiffs.filter(id => DIFFICULTY_BY_ID[id]) : [];
  // 兼容旧存档：历史最高达到 15 波的老玩家自动解锁困难难度
  if (out.bestWave >= 15 && out.clearedDiffs.indexOf('normal') < 0) out.clearedDiffs.push('normal');
  out.selectedDiff = DIFFICULTY_BY_ID[raw.selectedDiff] ? raw.selectedDiff : 'normal';
  out.modes = Object.assign({}, base.modes, raw.modes && typeof raw.modes === 'object' ? raw.modes : {});
  out.camp = Object.assign({}, base.camp, raw.camp && typeof raw.camp === 'object' ? raw.camp : { lastClaim: raw.lastSeen || Date.now() });
  if (typeof out.camp.lastAirdrop !== 'number' || !Number.isFinite(out.camp.lastAirdrop) || out.camp.lastAirdrop < 0) out.camp.lastAirdrop = 0;
  // 弹珠的 id 以弹珠表为准：无效的条目一律丢弃，保证至少拥有初始弹珠
  if (!Array.isArray(out.balls)) out.balls = [];
  out.balls = out.balls.filter(id => BALL_BY_ID[id]);
  if (!out.balls.length) out.balls = [BALLS[0].id];
  if (out.balls.indexOf(out.ball) < 0) out.ball = out.balls[0];
  out.ballStars = {};
  if (raw.ballStars && typeof raw.ballStars === 'object') {
    for (const id of Object.keys(raw.ballStars)) {
      if (!BALL_BY_ID[id]) continue;
      const v = Math.floor(raw.ballStars[id]);
      if (Number.isFinite(v) && v > 0) out.ballStars[id] = Math.min(5, v);
    }
  }
  out.ballLevels = {};
  if (raw.ballLevels && typeof raw.ballLevels === 'object') {
    for (const id of Object.keys(raw.ballLevels)) {
      if (!BALL_BY_ID[id]) continue;
      const v = Math.floor(raw.ballLevels[id]);
      if (Number.isFinite(v) && v > 1) out.ballLevels[id] = Math.min(BALL_MAX_LEVEL, v);
    }
  }
  out.heroSkins = Array.isArray(raw.heroSkins) ? raw.heroSkins.filter(id => HERO_SKIN_BY_ID[id]) : [];
  if (out.heroSkins.indexOf('classic') < 0) out.heroSkins.unshift('classic');
  if (out.heroSkins.indexOf('valkyrie') < 0) out.heroSkins.push('valkyrie');
  out.heroSkin = out.heroSkins.indexOf(raw.heroSkin) >= 0 ? raw.heroSkin : 'classic';
  if (!Array.isArray(out.relicsSeen)) out.relicsSeen = [];
  if (!Array.isArray(out.zombiesSeen)) out.zombiesSeen = [];
  if (!Array.isArray(out.bossesSeen)) out.bossesSeen = [];
  if (!Array.isArray(out.codexClaimed)) out.codexClaimed = [];
  out.activity = Object.assign({}, base.activity, raw.activity && typeof raw.activity === 'object' ? raw.activity : {});
  if (!Array.isArray(out.activity.claimed)) out.activity.claimed = [];
  if (typeof out.activity.pts !== 'number' || !Number.isFinite(out.activity.pts) || out.activity.pts < 0) out.activity.pts = 0;
  if (!Array.isArray(out.achievements)) out.achievements = [];
  if (!Array.isArray(out.checkinDays)) out.checkinDays = [];
  if (!Array.isArray(out.questsClaimed)) out.questsClaimed = [];
  out.version = SAVE_VERSION;
  // 负数或非数值的货币一律归零
  for (const k of ['coins', 'gems', 'ore', 'xp', 'level', 'bestWave', 'bestScore']) {
    if (typeof out[k] !== 'number' || !Number.isFinite(out[k]) || out[k] < 0) out[k] = base[k];
  }
  return out;
}

class Save {
  constructor(platform) {
    this.platform = platform;
    this.data = migrate(platform.read(KEY, null));
    this.dirty = false;
  }

  // 标记为待写入。真正的写入延迟到 save()，避免一帧内多次写盘。
  mark() { this.dirty = true; }

  save(opts) {
    this.dirty = false;
    const now = Date.now();
    const prev = (this.data && typeof this.data.lastSeen === 'number' && Number.isFinite(this.data.lastSeen)) ? this.data.lastSeen : 0;
    this.data.lastSeen = opts && opts.force ? Math.max(now, prev) : now;
    this.platform.write(KEY, this.data, opts);
  }

  reset() {
    const prev = (this.data && typeof this.data.lastSeen === 'number' && Number.isFinite(this.data.lastSeen)) ? this.data.lastSeen : 0;
    this.data = defaultSave();
    this.data.lastSeen = Math.max(Date.now(), prev + 1);
    this.save({ force: true });
  }

  addCoins(n) {
    this.data.coins = Math.max(0, Math.round(this.data.coins + n));
    if (n > 0) this.data.stats.coinsEarned += n;
    this.mark();
  }

  addGems(n) {
    this.data.gems = Math.max(0, Math.round(this.data.gems + n));
    this.mark();
  }

  addOre(n) {
    this.data.ore = Math.max(0, Math.round((this.data.ore || 0) + n));
    this.mark();
  }

  // 本地日期，格式 YYYY-MM-DD。按设备的本地时区计算。
  static dayKey(ts) {
    const d = new Date(ts == null ? Date.now() : ts);
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return d.getFullYear() + '-' + m + '-' + day;
  }

  static monthKey(ts) {
    const d = new Date(ts == null ? Date.now() : ts);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  }

  // 跨天判断：上次登录与今天不是同一天
  static isNewDay(prevDay, ts) {
    return prevDay !== Save.dayKey(ts);
  }

  // 连续登录是否中断：上次登录早于昨天
  static isStreakBroken(prevDay, ts) {
    if (!prevDay) return true;
    const now = new Date(ts == null ? Date.now() : ts);
    now.setHours(0, 0, 0, 0);
    const prev = new Date(prevDay + 'T00:00:00');
    const diff = Math.round((now - prev) / 86400000);
    return diff > 1 || diff < 0;
  }

  // 离开多久（秒）。上限 12 小时，离线奖励按这个时长结算。
  static awaySeconds(lastSeen, ts) {
    if (!lastSeen) return 0;
    return Math.max(0, Math.min(12 * 3600, ((ts == null ? Date.now() : ts) - lastSeen) / 1000));
  }
}

exports.defaultSave = defaultSave;
exports.migrate = migrate;
exports.Save = Save;
exports.SAVE_VERSION = SAVE_VERSION;
};

// ---- src/game/data.js ----
__modules[7] = function(exports) {
// 游戏配置数据：强化、天赋、链锤、每日任务、成就、签到，以及对局数值。
// 数值依据 docs/design.md。

// 稀有度：出现概率与数值倍率
const RARITY = {
  common: { name: '普通', odds: 55, mult: 1 },
  rare: { name: '稀有', odds: 27, mult: 2 },
  epic: { name: '史诗', odds: 13, mult: 3.5 },
  legendary: { name: '传奇', odds: 5, mult: 6 },
};
const RARITY_KEYS = ['common', 'rare', 'epic', 'legendary'];

// 天赋分类页签（20 项天赋分为 4 类，每类 5 项）
const TALENT_TABS = [
  { id: 'atk', name: '进攻', color: '#ff7a5e' },
  { id: 'surv', name: '生存', color: '#6fd66b' },
  { id: 'ctrl', name: '操控', color: '#68d4ff' },
  { id: 'econ', name: '财运', color: '#ffe27a' },
];

// 天赋分类共鸣里程碑：同页签累计等级达到 15 / 30 / 45 级激活永久加成
const TALENT_RESONANCE = {
  atk: { name: '锋芒共鸣', thresholds: [15, 30, 45], bonuses: [0.06, 0.12, 0.20], fmt: v => '最终伤害 +' + Math.round(v * 100) + '%' },
  surv: { name: '不屈共鸣', thresholds: [15, 30, 45], bonuses: [0.6, 1.2, 2.0], fmt: v => '暴走时长 +' + v.toFixed(1) + 's' },
  ctrl: { name: '大师共鸣', thresholds: [15, 30, 45], bonuses: [0.08, 0.15, 0.22], fmt: v => '命中门槛 -' + Math.round(v * 100) + '%' },
  econ: { name: '聚宝共鸣', thresholds: [15, 30, 45], bonuses: [0.10, 0.22, 0.38], fmt: v => '最终金币 +' + Math.round(v * 100) + '%' },
};

// 满 10 级天赋可用钻石+金币进行突破升阶（最高 ★3，每阶让该天赋属性倍率 +25%）
const TALENT_MAX_TIER = 3;
const TALENT_BREAK_COSTS = [
  { gems: 15, coins: 2000 },
  { gems: 35, coins: 6000 },
  { gems: 70, coins: 15000 },
];

// 天赋：金币升级，共 20 项（4 大类 × 5 项），各 10 级，满级可突破 ★1~★3
const TALENTS = [
  // ---- 进攻 ----
  { id: 'sharp', cat: 'atk', name: '重磅', desc: '链锤伤害 +{v}%', per: 8, max: 10, base: 35, grow: 1.56 },
  { id: 'crit', cat: 'atk', name: '鹰眼', desc: '暴击率 +{v}%，暴伤 +{v2}%', per: 1.5, max: 10, base: 100, grow: 1.56 },
  { id: 'blast', cat: 'atk', name: '爆破', desc: '爆炸波及范围 +{v}%', per: 3, max: 10, base: 110, grow: 1.56 },
  { id: 'break', cat: 'atk', name: '破甲', desc: '破壳增伤 +{v}%，每 5 级砸锅 +1', per: 5, max: 10, base: 130, grow: 1.58 },
  { id: 'bossbane', cat: 'atk', name: '屠王', desc: '对 Boss/精英伤害 +{v}%', per: 6, max: 10, base: 150, grow: 1.6 },
  // ---- 生存 ----
  { id: 'life', cat: 'surv', name: '续命', desc: '每 5 级起始生命 +1，突破每阶 +1', per: 0, max: 10, base: 160, grow: 1.6 },
  { id: 'evolve', cat: 'surv', name: '血脉', desc: '进化属性 +{v}%，每 3 级提前进化', per: 6, max: 10, base: 140, grow: 1.6 },
  { id: 'aegis', cat: 'surv', name: '圣盾', desc: '开局保护 +{v}%，每 5 级开局护盾 +1', per: 6, max: 10, base: 130, grow: 1.58 },
  { id: 'revive_hp', cat: 'surv', name: '坚韧', desc: '受击震退 +{v}%，无敌 +{v}%', per: 8, max: 10, base: 120, grow: 1.55 },
  { id: 'leech', cat: 'surv', name: '嗜血', desc: '每 10% 嗜血进度累计击杀回血', per: 10, max: 10, base: 170, grow: 1.6 },
  // ---- 操控 ----
  { id: 'balls', cat: 'ctrl', name: '大锤', desc: '锤头变大 +{v}%', per: 2, max: 10, base: 160, grow: 1.6 },
  { id: 'bounce', cat: 'ctrl', name: '麒麟臂', desc: '手臂发力 +{v}%', per: 4, max: 10, base: 130, grow: 1.56 },
  { id: 'whip', cat: 'ctrl', name: '鞭艺', desc: '甩鞭伤害 +{v}%，窗口延长', per: 6, max: 10, base: 120, grow: 1.56 },
  { id: 'knock', cat: 'ctrl', name: '重击', desc: '撞击与撞墙伤害 +{v}%', per: 8, max: 10, base: 110, grow: 1.55 },
  { id: 'fury', cat: 'ctrl', name: '战意', desc: '暴走充能 +{v}%，每 5 级刷新 +1', per: 5, max: 10, base: 120, grow: 1.58 },
  // ---- 财运 ----
  { id: 'gold', cat: 'econ', name: '拾荒', desc: '金币获取 +{v}%', per: 10, max: 10, base: 80, grow: 1.55 },
  { id: 'luck', cat: 'econ', name: '好运', desc: '稀有以上的强化概率 +{v}%', per: 2, max: 10, base: 120, grow: 1.6 },
  { id: 'xp', cat: 'econ', name: '悟性', desc: '经验获取 +{v}%（升级更快进化）', per: 5, max: 10, base: 120, grow: 1.56 },
  { id: 'magnet', cat: 'econ', name: '磁心', desc: '吸附范围与道具时长 +{v}%', per: 8, max: 10, base: 100, grow: 1.55 },
  { id: 'discount', cat: 'econ', name: '财源', desc: '过波奖金与离线收益 +{v}%', per: 10, max: 10, base: 140, grow: 1.58 },
];
const TALENT_BY_ID = {};
for (const t of TALENTS) TALENT_BY_ID[t.id] = t;

// 主线三难度（通关上一难度第 15 波解锁，高难度高倍金币与首通钻石）
const DIFFICULTIES = [
  { id: 'normal', name: '普通', color: '#a8f0a4', hpMult: 1.0, spdMult: 1.0, cntMult: 1.0, coinMult: 1.0, firstClearGems: 0, unlockReq: null },
  { id: 'hard', name: '困难', color: '#ffae52', hpMult: 2.1, spdMult: 1.12, cntMult: 1.18, coinMult: 1.8, firstClearGems: 30, unlockReq: 'normal' },
  { id: 'hell', name: '炼狱', color: '#ff5a6e', hpMult: 3.6, spdMult: 1.24, cntMult: 1.32, coinMult: 3.0, firstClearGems: 80, unlockReq: 'hard' },
];
const DIFFICULTY_BY_ID = {};
for (const d of DIFFICULTIES) DIFFICULTY_BY_ID[d.id] = d;

// 特色玩法模式配置（首领讨伐 / 淘金狂潮）
const SPECIAL_MODES = {
  bossrush: {
    id: 'bossrush',
    name: '首领讨伐',
    desc: '连战六大关底首领，开局赠构筑，通关赢大量钻石',
    color: '#ff6b5e',
    freeTries: 2,
    extraGemCost: 15,
    bossCoins: 80,
    bossGems: 3,
    clearCoins: 200,
    clearGems: 15,
  },
  goldrush: {
    id: 'goldrush',
    name: '淘金狂潮',
    desc: '60 秒限时狂捞钱袋僵尸，不扣血纯爽暴富',
    color: '#ffe27a',
    freeTries: 2,
    extraGemCost: 15,
    duration: 60,
    maxBaseCoins: 900,
  },
};

// 脑核 -> 英雄人物 5 阶进化形态（局内按等级进化，局外「血脉」天赋可提前起始形态并放大加成）
const HERO_FORMS = [
  { stage: 0, minLevel: 1, name: '觉醒脑核', color: '#ff9fbc', atk: 0, hand: 0, crit: 0, blast: 0 },
  { stage: 1, minLevel: 4, name: '萌芽实验体', color: '#78e6b4', atk: 0.08, hand: 0.08, crit: 0, blast: 0 },
  { stage: 2, minLevel: 7, name: '废土猎手', color: '#68d4ff', atk: 0.16, hand: 0.14, crit: 0.05, blast: 0 },
  { stage: 3, minLevel: 11, name: '重装狂战士', color: '#ff9e4a', atk: 0.26, hand: 0.20, crit: 0.10, blast: 0.15 },
  { stage: 4, minLevel: 15, name: '链锤战神', color: '#ffe27a', atk: 0.38, hand: 0.28, crit: 0.15, blast: 0.25 },
];

// 可选主角形象（默认「脑核进化」支持 5 阶变身；另含 3 位独立女性主角，圣辉女武神免费开放）
const HERO_SKINS = [
  { id: 'classic', name: '脑核进化', tag: '经典', color: '#ff9fbc', cost: 0, costGems: 0, passive: '按局内等级 5 阶进化变身', mods: {} },
  { id: 'valkyrie', name: '圣辉女武神', tag: '女主', color: '#78d8ff', cost: 0, costGems: 0, passive: '伤害 +5% · 无敌/护盾时长 +10%', mods: { atk: 0.05 }, shieldBonus: 0.10 },
  { id: 'witch', name: '星穹魔女', tag: '女主', color: '#c89bff', cost: 8000, costGems: 20, passive: '爆炸 +10% · 经验 +10%', mods: { chain: 0.10 }, xpBonus: 0.10 },
  { id: 'cyber', name: '霓虹特工', tag: '女主', color: '#ff6eb4', cost: 18000, costGems: 35, passive: '暴击 +6% · 发力 +8%', mods: { crit: 0.06, hand: 0.08 } },
];
const HERO_SKIN_BY_ID = {};
for (const h of HERO_SKINS) HERO_SKIN_BY_ID[h.id] = h;

// 六大关底专属主题 Boss（每 5 波按关卡循环登场，半血进入二阶段狂暴）
const BOSS_DEFS = [
  { id: 'tyrant', name: '荒原暴君', sub: '蛮牛重踏冲锋', color: '#ff7a45', hpMult: 1.0, speedMult: 1.0, skillGap: 4.4 },
  { id: 'lich', name: '死灵尸王', sub: '冥骨护盾与魂火', color: '#c47bff', hpMult: 1.08, speedMult: 0.95, skillGap: 5.0 },
  { id: 'matriarch', name: '毒液母体', sub: '扇形酸液弹幕', color: '#8dff5e', hpMult: 1.15, speedMult: 0.92, skillGap: 3.9 },
  { id: 'lord', name: '猩红领主', sub: '暗影闪现与血月斩', color: '#ff4d6d', hpMult: 1.22, speedMult: 1.05, skillGap: 4.5 },
  { id: 'frost', name: '冰霜泰坦', sub: '极寒冰环与冰晶弹幕', color: '#68d4ff', hpMult: 1.28, speedMult: 0.90, skillGap: 4.3 },
  { id: 'mecha', name: '废土机甲魔', sub: '重装冲撞与熔岩爆弹', color: '#ff9e4a', hpMult: 1.35, speedMult: 0.96, skillGap: 4.0 },
];

// 普通波中期穿插的精英小头目（第 3、8、13... 波登场，必掉补给）
const ELITE_DEFS = [
  { id: 'e_shield', kind: 'shielder', name: '狂暴盾卫', color: '#68d4ff' },
  { id: 'e_healer', kind: 'healer', name: '瘟疫巫医', color: '#6eff9a' },
  { id: 'e_bomber', kind: 'bomber', name: '爆裂督军', color: '#ff9e4a' },
];

// 武器类型元数据：决定战斗操控方式与新手引导文案
const WEAPON_TYPES = {
  flail: { tag: '链锤', color: '#ffb03a', guide1: '按住屏幕，推摇杆抡起链锤', guide2: '转圈是原地抡，一直往一边推会带着脑子走', guide3: '甩得越快越痛，别让僵尸碰到脑子' },
  sword: { tag: '飞剑', color: '#68f2e8', guide1: '点按任意处射出「绝杀飞剑」，落点触发十字斩', guide2: '点按享 1.85x 伤害与暴击+30%，长按仅发普通剑', guide3: '拖动走位不自动追踪，未出鞘剑圈贴身自保' },
  boomerang: { tag: '回旋', color: '#ffd966', guide1: '点按屏幕任意位置，掷出回旋战刃', guide2: '抵达终点悬停绞杀，回归途中顺带聚金', guide3: '按住拖动可走位躲避并自动连掷' },
  orbit: { tag: '星环', color: '#78b8ff', guide1: '走位用环绕光刃持续割草', guide2: '点按任意位置瞬间扩环爆刺释放雷弧', guide3: '按住拖动可维持广域雷暴剑圈' },
  beam: { tag: '雷杖', color: '#64d8ff', guide1: '点按任意位置瞬发穿透雷光束', guide2: '无延迟直击沿途全尸潮并连锁跳电', guide3: '按住拖动可边走位边持续扫射激光' },
  drone: { tag: '浮游', color: '#7ce8ff', guide1: '浮游炮自动索敌高频点射寒霜弹', guide2: '点按任意位置放置集火信标大幅提速', guide3: '按住拖动可走位风筝尸潮' },
  mine: { tag: '雷阵', color: '#ff8a4c', guide1: '点按空投感应地雷，踩雷连环爆', guide2: '拖动走位可沿途连续铺设地雷阵', guide3: '满雷或点按自身触发主动震荡引爆' },
};

// 七大流派满屏清怪大招（支持局内充能或观看激励视频解锁 1 次；每局广告最多解锁 2 次）
const ULTIMATES = {
  flail: { id: 'flail', name: '天崩陨锤', short: '陨锤', sub: '炽焰天降 · 震碎全场', color: '#ff9e4a', glow: '#ffe27a', dur: 2.0, desc: '12 道巨锤虚影与终极陨锤砸爆全场' },
  sword: { id: 'sword', name: '万剑归宗', short: '万剑', sub: '剑气纵横 · 满屏贯杀', color: '#68f2e8', glow: '#e2ffff', dur: 2.1, desc: '巨剑镇场与 64 柄灵剑覆盖斩尽尸潮' },
  boomerang: { id: 'boomerang', name: '八荒飓风刃', short: '飓风', sub: '风暴席卷 · 聚怪吸金', color: '#ffd966', glow: '#fff4c2', dur: 2.3, desc: '12 道金刃卷起满屏龙卷风聚杀吸金' },
  orbit: { id: 'orbit', name: '星河陨落阵', short: '星阵', sub: '万象星环 · 雷霆绞杀', color: '#78b8ff', glow: '#e2f2ff', dur: 2.1, desc: '三层逆旋星环剑阵连爆全屏雷霆' },
  beam: { id: 'beam', name: '九天神雷劫', short: '雷劫', sub: '雷霆万钧 · 贯日灭世', color: '#64d8ff', glow: '#ecfbff', dur: 2.1, desc: '24 道天罚巨雷与 12 道交叉光束清屏' },
  drone: { id: 'drone', name: '极寒歼灭阵', short: '歼灭', sub: '冰封锁定 · 齐射湮灭', color: '#7ce8ff', glow: '#f0fcff', dur: 2.0, desc: '全屏锁定 36 枚冰爆导弹齐射冰封' },
  mine: { id: 'mine', name: '末日核爆', short: '核爆', sub: '地毯轰炸 · 终末焦土', color: '#ff8a4c', glow: '#ffe59c', dur: 2.0, desc: '14 枚重型爆弹与终极核爆波横扫全场' },
};
const ULT_CONFIG = {
  chargePerKill: 2.2,    // 每击杀 1 只普通僵尸积攒的大招能量（约 46 杀自然满格）
  chargePerBoss: 55,     // 击杀首领奖励大招能量
  maxCharges: 2,         // 同时最多储存的大招次数
  adMaxPerRun: 2,        // 每局最多通过激励视频解锁的大招次数
};

// 武器表（保留导出名 BALLS 兼容存档与测试）：前 8 把为链锤（flail），后 6 把为全新操作武器
const BALL_MAX_LEVEL = 20;
const BALL_LEVEL_MILESTONES = [
  { lv: 5, label: '暴击 +3%', key: 'crit', val: 0.03 },
  { lv: 10, label: '大招充能 +20%', key: 'ultCharge', val: 0.20 },
  { lv: 15, label: '暴伤 +25%', key: 'critMult', val: 0.25 },
  { lv: 20, label: '大招威力 +35%', key: 'ultDmg', val: 0.35 },
];
function ballLevelCost(lv) {
  const cur = Math.max(1, Math.floor(lv || 1));
  if (cur >= BALL_MAX_LEVEL) return null;
  return Math.round(60 * Math.pow(1.36, cur - 1));
}
const BALL_MAX_STAR = 5;
const BALL_STAR_COSTS = [
  { coins: 600, ore: 5 },
  { coins: 1500, ore: 12 },
  { coins: 3200, ore: 24 },
  { coins: 6500, ore: 42 },
  { coins: 12000, ore: 70 },
];
const BALLS = [
  { id: 'amber', weaponType: 'flail', name: '生锈铁锤', cost: 0, core: '#ffb03a', effect: 'none', passive: '扎实沉重，击飞与甩鞭稳定', star3Desc: '★3觉醒：甩鞭额外伤害 +15%', mods: {} },
  { id: 'jade', weaponType: 'flail', name: '青铜锤', cost: 800, core: '#58d68d', effect: 'shock', passive: '伤害 +10% · 雷霆连锁闪电', star3Desc: '★3觉醒：闪电链额外多跳 1 只', mods: { atk: 0.10 } },
  { id: 'ocean', weaponType: 'flail', name: '寒冰锤', cost: 3000, core: '#4fb3ff', effect: 'frost', passive: '爆炸 +12% · 霜冻减速打断', star3Desc: '★3觉醒：18% 概率冻结目标 0.9s', mods: { chain: 0.12 } },
  { id: 'crimson', weaponType: 'flail', name: '赤焰锤', cost: 8000, core: '#ff5a4e', effect: 'burn', passive: '暴击 +8% · 烈焰灼烧引爆', star3Desc: '★3觉醒：灼烧死亡触发范围火环', mods: { crit: 0.08 } },
  { id: 'stardust', weaponType: 'flail', name: '轻羽锤', cost: 20000, core: '#e6d6ff', effect: 'gale', passive: '发力 +20% · 疾风强甩击飞', star3Desc: '★3觉醒：击飞初速度 +25%', mods: { hand: 0.2 } },
  { id: 'sol', weaponType: 'flail', name: '黄金锤', cost: 50000, core: '#ffe27a', effect: 'gold', passive: '金币 +25% · 点金震荡收割', star3Desc: '★3觉醒：触发点金额外掉 2 金币', mods: { gold: 0.25, atk: 0.06 } },
  { id: 'void', weaponType: 'flail', name: '黑洞锤', cost: 28000, costGems: 40, core: '#a06eff', effect: 'void', passive: '伤害 +12% · 黑洞引力聚怪', star3Desc: '★3觉醒：引力范围 +40% 且持续灼伤', mods: { atk: 0.12 } },
  { id: 'reaper', weaponType: 'flail', name: '血月镰锤', cost: 60000, costGems: 80, core: '#ff4d6d', effect: 'reaper', passive: '暴击 +12% · 血月斩击穿透', star3Desc: '★3觉醒：暴击触发猩红冲击波并无视盾牌', mods: { crit: 0.12 } },
  // ---- 新武器流派（全新点按/投掷/环绕操作） ----
  { id: 'sword', weaponType: 'sword', name: '青霄飞剑', cost: 0, core: '#68f2e8', effect: 'sword', passive: '点按御剑穿透 · 飞回二次斩击', star3Desc: '★3觉醒：额外 +1 把飞剑并加速归鞘', mods: {} },
  { id: 'glaive', weaponType: 'boomerang', name: '回旋战刃', cost: 3600, core: '#ffd966', effect: 'gale', passive: '点按掷出回旋 · 终点悬停绞杀吸金', star3Desc: '★3觉醒：终点生成风暴漩涡卷拢尸潮', mods: { hand: 0.12 } },
  { id: 'mine', weaponType: 'mine', name: '爆裂震雷器', cost: 5200, costGems: 8, core: '#ff8a4c', effect: 'burn', passive: '点按布设感应雷 · 连环爆裂震荡波', star3Desc: '★3觉醒：爆炸范围 +35% 并留灼烧焦土', mods: { crit: 0.06 } },
  { id: 'staff', weaponType: 'beam', name: '苍穹雷杖', cost: 6800, costGems: 10, core: '#64d8ff', effect: 'shock', passive: '瞬发穿透雷光束 · 按住持续扫射', star3Desc: '★3觉醒：光束命中额外劈下 2 道天罚落雷', mods: { atk: 0.06 } },
  { id: 'drone', weaponType: 'drone', name: '哨卫浮游炮', cost: 9600, costGems: 12, core: '#7ce8ff', effect: 'frost', passive: '自动索敌寒霜弹 · 点按标记全炮集火', star3Desc: '★3觉醒：每 5 发齐射 1 枚追踪冰爆导弹', mods: { atk: 0.05 } },
  { id: 'orbit', weaponType: 'orbit', name: '星环圣刃', cost: 12000, costGems: 15, core: '#78b8ff', effect: 'shock', passive: '光刃常驻护体 · 点按扩环雷霆突刺', star3Desc: '★3觉醒：扩环留下 1s 雷暴残环麻痹敌人', mods: { atk: 0.08 } },
];
const BALL_BY_ID = {};
for (const b of BALLS) BALL_BY_ID[b.id] = b;

// 武器元素标签与拖尾色
const BALL_EFFECT_INFO = {
  none: { tag: '重锤', color: '#ffb03a' },
  shock: { tag: '雷霆', color: '#6effb8' },
  frost: { tag: '霜冻', color: '#68d4ff' },
  burn: { tag: '烈焰', color: '#ff6e42' },
  gale: { tag: '疾风', color: '#d8bfff' },
  gold: { tag: '点金', color: '#ffe27a' },
  void: { tag: '引力', color: '#b488ff' },
  reaper: { tag: '血月', color: '#ff5277' },
  sword: { tag: '御剑', color: '#68f2e8' },
};

// 每日活跃度宝箱
const ACTIVITY_CHESTS = [
  { pts: 30, coins: 150, ore: 3 },
  { pts: 60, coins: 300, gems: 8, ore: 6 },
  { pts: 100, coins: 600, gems: 15, ore: 12, tickets: 1 },
];

// 每日任务：id、名称、统计字段、目标数量、奖励金币
const DAILY_QUESTS = [
  { id: 'q_kill', name: '打爆 {n} 只僵尸', stat: 'kills', target: 80, reward: 120 },
  { id: 'q_boss', name: '打倒 {n} 只僵尸王', stat: 'bosses', target: 2, reward: 150 },
  { id: 'q_wave', name: '单局撑到第 {n} 波', stat: 'bestWaveRun', target: 6, reward: 100 },
  { id: 'q_crit', name: '打出 {n} 次爆头', stat: 'crits', target: 30, reward: 100 },
  { id: 'q_coin', name: '收集 {n} 枚金币', stat: 'pickups', target: 25, reward: 90 },
  { id: 'q_relic', name: '选择 {n} 次链锤强化', stat: 'relics', target: 8, reward: 110 },
  { id: 'q_run', name: '完成 {n} 局游戏', stat: 'runs', target: 3, reward: 80 },
  { id: 'q_combo', name: '单局打出 {n} 连击', stat: 'bestCombo', target: 12, reward: 130 },
  { id: 'q_syn', name: '觉醒 {n} 次流派共鸣', stat: 'synergies', target: 1, reward: 140 },
  { id: 'q_airdrop', name: '领取 {n} 次营地空投', stat: 'airdrops', target: 1, reward: 100 },
  { id: 'q_special', name: '参与 {n} 次特色模式', stat: 'specialRuns', target: 1, reward: 120 },
];
const QUEST_BY_ID = {};
for (const q of DAILY_QUESTS) QUEST_BY_ID[q.id] = q;

// 成就：id、名称、说明、统计字段、目标、奖励（金币或钻石）
const ACHIEVEMENTS = [
  { id: 'a_kill1', name: '初次挥锤', desc: '累计打爆 50 只僵尸', stat: 'totalKills', target: 50, coins: 100 },
  { id: 'a_kill2', name: '横扫千军', desc: '累计打爆 500 只僵尸', stat: 'totalKills', target: 500, coins: 300 },
  { id: 'a_kill3', name: '僵尸粉碎机', desc: '累计打爆 3000 只僵尸', stat: 'totalKills', target: 3000, coins: 1000 },
  { id: 'a_kill4', name: '末世传说', desc: '累计打爆 10000 只僵尸', stat: 'totalKills', target: 10000, gems: 20 },
  { id: 'a_wave1', name: '站稳脚跟', desc: '撑到第 5 波', stat: 'bestWave', target: 5, coins: 150 },
  { id: 'a_wave2', name: '中流砥柱', desc: '撑到第 10 波', stat: 'bestWave', target: 10, coins: 400 },
  { id: 'a_wave3', name: '营地守望者', desc: '通关第 15 波', stat: 'bestWave', target: 15, gems: 30 },
  { id: 'a_wave4', name: '无尽旅人', desc: '无尽模式中撑到第 20 波', stat: 'bestWave', target: 20, gems: 40 },
  { id: 'a_wave5', name: '无尽行者', desc: '无尽模式中撑到第 30 波', stat: 'bestWave', target: 30, gems: 80 },
  { id: 'a_shell1', name: '砸锅高手', desc: '累计砸碎 100 口铁锅', stat: 'shells', target: 100, coins: 250 },
  { id: 'a_shell2', name: '铁锅克星', desc: '累计砸碎 1000 口铁锅', stat: 'shells', target: 1000, gems: 30 },
  { id: 'a_run1', name: '再来一局', desc: '完成 5 局游戏', stat: 'totalRuns', target: 5, coins: 120 },
  { id: 'a_run2', name: '抡锤常客', desc: '完成 50 局游戏', stat: 'totalRuns', target: 50, coins: 500 },
  { id: 'a_run3', name: '千锤百炼', desc: '完成 200 局游戏', stat: 'totalRuns', target: 200, gems: 30 },
  { id: 'a_crit1', name: '要害打击', desc: '累计打出 100 次爆头', stat: 'crits', target: 100, coins: 120 },
  { id: 'a_crit2', name: '爆头大师', desc: '累计打出 1000 次爆头', stat: 'crits', target: 1000, coins: 400 },
  { id: 'a_crit3', name: '致命一击', desc: '累计打出 5000 次爆头', stat: 'crits', target: 5000, gems: 25 },
  { id: 'a_bounce1', name: '锤无虚发', desc: '链锤累计命中 500 次', stat: 'bounces', target: 500, coins: 100 },
  { id: 'a_bounce2', name: '势不可挡', desc: '链锤累计命中 5000 次', stat: 'bounces', target: 5000, coins: 350 },
  { id: 'a_boss1', name: '僵尸王终结者', desc: '打倒 1 只僵尸王', stat: 'bosses', target: 1, coins: 200 },
  { id: 'a_boss2', name: '僵尸王克星', desc: '累计打倒 20 只僵尸王', stat: 'bosses', target: 20, coins: 600 },
  { id: 'a_boss3', name: '尸潮清扫者', desc: '累计打倒 60 只僵尸王', stat: 'bosses', target: 60, gems: 40 },
  { id: 'a_combo', name: '连锁反应', desc: '单局打出 20 连击', stat: 'maxCombo', target: 20, coins: 200 },
  { id: 'a_ball1', name: '军火库', desc: '解锁 3 种链锤', stat: 'ballCount', target: 3, coins: 300 },
  { id: 'a_ball2', name: '链锤大全', desc: '收集 6 种链锤', stat: 'ballCount', target: 6, gems: 50 },
  { id: 'a_ball3', name: '神兵阁主', desc: '解锁 8 把武器', stat: 'ballCount', target: 8, gems: 80 },
  { id: 'a_coin', name: '小有积蓄', desc: '累计获得 10000 金币', stat: 'coinsEarned', target: 10000, coins: 500 },
  { id: 'a_talent', name: '精益求精', desc: '任意天赋升到 10 级', stat: 'maxTalent', target: 10, coins: 400 },
  { id: 'a_win', name: '通关！', desc: '撑过全部 15 波', stat: 'runsWon', target: 1, gems: 60 },
  { id: 'a_codex1', name: '图鉴新手', desc: '末日图鉴收录 12 项', stat: 'codexSeen', target: 12, gems: 15 },
  { id: 'a_codex2', name: '博物大师', desc: '末日图鉴收录 30 项', stat: 'codexSeen', target: 30, gems: 40 },
  { id: 'a_star1', name: '锻造名匠', desc: '任意链锤锻造至 ★3', stat: 'maxBallStar', target: 3, coins: 600 },
  { id: 'a_syn1', name: '流派觉醒', desc: '累计觉醒 5 次流派共鸣', stat: 'synergies', target: 5, gems: 20 },
  { id: 'a_contract1', name: '黑市赌徒', desc: '累计签下 3 次黑市契约', stat: 'contracts', target: 3, coins: 350 },
  { id: 'a_airdrop1', name: '空投猎人', desc: '累计领取 5 次荒原空投', stat: 'airdrops', target: 5, gems: 15 },
];
const ACHIEVEMENT_BY_ID = {};
for (const a of ACHIEVEMENTS) ACHIEVEMENT_BY_ID[a.id] = a;

// 签到：7 天一轮循环
const CHECKIN = [
  { day: 1, coins: 100 },
  { day: 2, coins: 150 },
  { day: 3, coins: 200, gems: 5 },
  { day: 4, coins: 250 },
  { day: 5, coins: 300 },
  { day: 6, coins: 350, gems: 5 },
  { day: 7, coins: 800, gems: 20 },
];

// 主页每天一次「看视频领金币」的金额
const FREE_AD_COINS = 60;

// 《向僵尸抡锤》的强化：手指是支点，链锤被链子拴在支点上，甩动它去扫飞僵尸。
// line: 臂 / 锤 / 力 / 尸 / 元
const SWING_RELICS = [
  { id: 'wind', name: '麒麟臂', line: '臂', desc: '手臂发力 +{v}%，链锤更容易甩到高速', per: 12, max: 5, icon: 'wind' },
  { id: 'giant', name: '大锤', line: '锤', desc: '锤头变大 {v}%，更容易扫中僵尸', per: 14, max: 5, icon: 'giant' },
  { id: 'sharp', name: '重磅', line: '力', desc: '链锤伤害 +{v}%', per: 15, max: 9, icon: 'sharp' },
  { id: 'scope', name: '破绽', line: '力', desc: '暴击率 +{v}%', per: 6, max: 8, icon: 'scope' },
  { id: 'heavy', name: '爆头', line: '力', desc: '暴击伤害 +{v}%', per: 30, max: 5, icon: 'heavy' },
  { id: 'break', name: '砸锅', line: '力', desc: '每次撞击多砸碎 {v} 口铁锅', per: 1, max: 3, icon: 'break' },
  { id: 'chain', name: '炸飞', line: '尸', desc: '爆炸范围 +{v}%，一次扫飞更多僵尸', per: 25, max: 5, icon: 'chain' },
  { id: 'magnet', name: '拾荒', line: '尸', desc: '金币与吸附范围 +{v}%', per: 20, max: 3, icon: 'magnet' },
  { id: 'arc', name: '雷弧', line: '元', desc: '命中触发连锁闪电（跳击 {v} 只）', per: 1, max: 5, icon: 'arc' },
  { id: 'frost', name: '冰环', line: '元', desc: '命中与爆炸冰霜减速（{v}%）', per: 8, max: 4, icon: 'frost' },
  { id: 'fire', name: '爆燃', line: '元', desc: '点燃僵尸持续灼烧（{v}% 攻击/秒）', per: 18, max: 5, icon: 'fire' },
  { id: 'leech', name: '狂怒', line: '元', desc: '暴走充能 +{v}%，攒满击杀还可回血', per: 12, max: 3, icon: 'leech' },
];
const SWING_RELIC_BY_ID = {};
for (const r of SWING_RELICS) SWING_RELIC_BY_ID[r.id] = r;

// 流派组合共鸣（超武）：拿齐指定强化后自动觉醒，改变战斗体验
const SYNERGIES = [
  { id: 'thunder_twin', name: '雷霆双锤', desc: '双锤同时释放强化雷弧，闪电伤害 +40%', color: '#6effb8', need: g => g.twin && g.lv('arc') >= 2 },
  { id: 'melt', name: '冰火两重天', desc: '冰霜与灼烧叠加引发融化，伤害 +50%', color: '#ff8a5a', need: g => g.lv('frost') >= 2 && g.lv('fire') >= 2 },
  { id: 'blast_master', name: '爆破狂徒', desc: '炸药桶与炸弹尸范围 +25%，并直接震碎铁锅', color: '#ffe27a', need: g => g.lv('chain') >= 2 && g.lv('break') >= 1 },
  { id: 'mag_storm', name: '磁暴收割', desc: '吸附范围 +60%，雷弧击杀额外掉落金币', color: '#78e8ff', need: g => g.lv('magnet') >= 2 && g.lv('arc') >= 2 },
  { id: 'shatter', name: '寒冰碎甲', desc: '对减速目标暴击率 +20%，并额外破壳 1 层', color: '#8fd8ff', need: g => g.lv('frost') >= 2 && g.lv('break') >= 1 },
  { id: 'bowling_fury', name: '保龄风暴', desc: '击飞保龄球与撞墙伤害 +55%', color: '#d8bfff', need: g => g.lv('giant') >= 2 && g.lv('wind') >= 2 },
  { id: 'blood_god', name: '血怒战神', desc: '暴走击杀延长时间(上限+3s)，暴走伤害 +20%', color: '#ff6b7a', need: g => g.lv('leech') >= 2 && g.lv('sharp') >= 3 },
  { id: 'crit_inferno', name: '爆炎裁决', desc: '暴击引爆周围灼烧僵尸，造成 180% 爆燃', color: '#ff9e4a', need: g => g.lv('scope') >= 2 && g.lv('fire') >= 2 },
];

// 检查若再拿 1 级 relicId（或双锤），是否立刻解锁新的流派共鸣；用于升级选卡「⚡觉醒」提示
function synergyHint(game, relicId) {
  if (!game || !relicId) return null;
  const active = game.synergies || {};
  const fake = {
    twin: !!game.twin || relicId === 'twin',
    lv: id => (game.lv ? game.lv(id) : ((game.relics && game.relics[id]) || 0)) + (id === relicId ? 1 : 0),
  };
  for (const sy of SYNERGIES) {
    if (active[sy.id]) continue;
    if (sy.need(fake)) return sy;
  }
  return null;
}

// 局内黑市契约（高风险高回报赌局，每次随机抽 2 项作为非阻塞限时横幅）
const CONTRACTS = [
  { id: 'greed', name: '贪婪血约', desc: '金币 +60% · 僵尸移速 +15%', color: '#ffe27a', coinMult: 1.6, spdMult: 1.15 },
  { id: 'berserk', name: '狂战契约', desc: '伤害 +35% · 护盾/无敌减半', color: '#ff6b5e', atkMult: 1.35, shieldPenalty: true },
  { id: 'glass', name: '玻璃战神', desc: '暴击+18% 暴伤+40% · 生命上限-1', color: '#c47bff', crit: 0.18, critMult: 0.4, lifeDelta: -1 },
  { id: 'frenzy', name: '尸潮悬赏', desc: '经验+45% 金币+35% · 僵尸血量+22%', color: '#68d4ff', xpMult: 1.45, coinMult: 1.35, hpMult: 1.22 },
];
const CONTRACT_BY_ID = {};
for (const c of CONTRACTS) CONTRACT_BY_ID[c.id] = c;

// 僵尸王强化：每打完第 5 的倍数波，从还没拿满的里面抽两项二选一。
// max 是同一局里最多能拿几层；超过一层时效果递减（见 swing.js 的 bossCount 用法）。
const SWING_BOSS_RELICS = [
  { id: 'boss_power', name: '天生神力', desc: '链锤伤害 +60%', max: 3 },
  { id: 'boss_reach', name: '巨型锤头', desc: '锤头变大 45%', max: 3 },
  { id: 'boss_swift', name: '抡圆了', desc: '手臂发力 +40%，更容易甩到高速', max: 2 },
  { id: 'boss_nova', name: '全垒打', desc: '每 25 连击抡出一记冲击波：震碎全场铁锅，重创所有僵尸', max: 1 },
  { id: 'boss_vital', name: '续命', desc: '生命上限 +1，并立刻回满', max: 2 },
  { id: 'boss_magnet', name: '搜刮', desc: '金币获取 +80%', max: 2 },
];

// 双锤：升到一定等级后出现在升级列表里的特殊选项，只能拿一次。
// 第二个锤头拴在第一个锤头后面（像一根两节的链子），由第一个锤头甩着走
const SWING_TWIN = { id: 'twin', name: '双锤', desc: '再拴上一把链锤：两个锤头一起抡', max: 1 };

// 《向僵尸抡锤》的基础数值
const SWING = {
  damage: 9,            // 链锤基础伤害（再乘以甩动速度）
  coreSize: 15,         // 锤头半径
  chainLen: 120,        // 链条长度
  lives: 3,             // 生命：漏掉一只僵尸扣 1 点
  critChance: 0.08,
  critMult: 2,
  gravity: 900,         // 链锤受到的重力（会让它自然垂在支点下方）
  airDrag: 0.985,       // 空气阻力，每帧保留的速度比例
  minHitSpeed: 440,     // 低于这个速度扫到僵尸不算命中（适度下调避免轻划与换向变成哑锤）
  launchRef: 2400,      // 伤害的参考速度：达到它时伤害为 1 倍
  sparkSpeed: 1800,     // 超过这个速度开始甩出火星
  powerMax: 4,           // 甩得飞快时伤害最多到这个倍数
  chainRadius: 120,     // 爆炸波及半径：够大才能一次炸飞一整片
  chainDepth: 2,        // 连锁层数
  chainDamage: 6,       // 连锁伤害是链锤伤害的倍数
  comboWindow: 1.1,     // 连击的时间窗口（秒）
  xpPerLevel: 10,
  xpGrow: 4,
  waves: 15,            // 撑过这么多波算通关，之后进入无尽模式，一直打到失败为止
  endlessHp: 0.22,      // 通关之后每再打一波，僵尸生命额外增长的比例
  endlessSpeed: 0.065,  // 通关之后每再打一波，僵尸速度额外增长的比例
  armorWave: 3,         // 从这一波开始出现铁锅僵尸
  armorHp: 0.6,         // 铁锅僵尸去掉铁锅之后的生命，是普通僵尸的多少倍
  armorShareMax: 0.5,   // 铁锅僵尸最多占一半
  shellMax: 3,          // 铁锅最多有几口（无尽模式里才会出现三口）
  pierceCrit: 1,        // 爆头时额外砸碎的铁锅层数
  overload: 0.04,       // 强化全部拿满后，每次升级链锤伤害提升的比例
  perWave: 4,           // 每波基础僵尸数
  perWaveGrow: 0.65,    // 每多一波多几只
  perWaveLate: 0.36,    // 第 10 波之后每波额外多几只（按「超出第 10 波几波」的平方累加）
  perWaveEndless: 2.4,  // 无尽模式里每再打一波多几只
  spawnGap: 1.95,       // 两只僵尸的间隔（秒），随波次缩短
  minSpawnGap: 0.32,    // 间隔的下限
  // 僵尸从场地外多远处出现。必须小于「飞出场地多远就消散」的 160，否则僵尸一出生就被清掉
  spawnMargin: 110,
  spawnMinDist: 220,    // 出现位置离支点至少多远：太近的僵尸一出生就贴脸，玩家来不及反应
  shotSpeed: 104,       // 僵尸飞行速度
  shotSize: 16,
  shotHp: 9,
  bossHp: 130,
  bossSize: 38,
  bossSpeed: 0.42,       // 僵尸王的飞行速度是普通僵尸的多少倍（匀速，不加速）
  // 第 n 波普通僵尸的生命 = shotHp × waveHpMult(n)，见 swing.js 的 waveHpMult：
  // 线性增长（hpGrow）再乘中后期的平方加压（hpMidWave / hpMidGrow、hpLateWave / hpLateGrow，现在是 0，等于不加压）。
  // 这条曲线决定「一只僵尸要挨几锤才爆」，是这个游戏手感的根：僵尸要脆，一抡一片；难度靠出怪密、跑得快，
  // 不靠把僵尸做肉。中间有一版调成了 0.42 × (1 + 0.025·(n−6)² + 0.032·(n−10)²)，第 15 波的僵尸是第 1 波的 26 倍，
  // 模拟里第 13~15 波一只僵尸从挨第一锤到被打爆要 0.28 秒（这版 0.03 秒），僵尸王每局只打掉 0.9 颗、漏掉 1.6 颗（这版打掉 6.2 颗、漏掉 2.5 颗）。
  // 改这几个数之前先跑 node tools/swingsim.mjs 200 0 spread world mid stick normal：
  // 这版的机器人平均 29.6 波、每局 6.4 分钟、通关率 89%，最初那一版是 19.7 波、5.3 分钟、56%
  hpGrow: 0.30,         // 每多一波，僵尸生命线性增长的比例
  hpMidWave: 6,         // 第 6 波之后开始第一段平方加压
  hpMidGrow: 0,         // 第一段加压的强度：倍率里加上 hpMidGrow × (超出的波数)²
  hpLateWave: 10,       // 第 10 波之后开始第二段平方加压
  hpLateGrow: 0,        // 第二段加压的强度
  relicMax: 9,
  choices: 4,           // 每次升级列几项强化（从没拿满的里面随机抽）
  twinLevel: 8,         // 从这一级开始，升级列表里会出现「双锤」，直到被拿走
  chain2Len: 70,        // 第二个锤头的链长
  twinDamage: 0.7,      // 第二个锤头的伤害是第一个的多少倍
  twinHand: 0.6,        // 手指拖拽力作用在第二个锤头上的比例
  // ---- 场地与镜头 ----
  // 对局的场地是一个比屏幕大的不规则椭圆（世界）。镜头是带死区的跟随镜头：脑子在屏幕中间一小块区域里活动时镜头完全不动，
  // 走出这块区域镜头才滑过去把它带回来。没有传 world 的对局（主页的展示对局、只传 field 的测试）场地就是那个矩形，镜头不动。
  worldW: 430,           // 场地半宽（屏幕宽 390 时约 2.2 倍）
  worldH: 700,           // 场地半高
  worldWob2: 0.05,       // 边界的两瓣起伏
  worldWob3: 0.035,      // 边界的三瓣起伏
  camZoom: 0.88,         // 镜头拉远：视野是屏幕的 1/0.88 ≈ 1.14 倍，场上看得更全，镜头移动在屏幕上也没那么晃
  camK: 0.56,            // 镜头跟着脑子的比例：镜头滑到脑子位置的这个比例处（输入换算也用它，见 stickGain）
  camDeadX: 110,         // 镜头死区的一半宽度（屏幕像素）：脑子在这个范围里动，镜头不动
  camDeadY: 85,          // 镜头死区的一半高度
  camLag: 0.45,          // 镜头真要移动时的时间常数（秒）：滑过去，不瞬移
  camMargin: 72,         // 硬约束：不管镜头怎么动，脑子离屏幕边缘至少这么远（屏幕像素）
  shakeScale: 0.3,       // 震屏幅度系数：以前的幅度是按 1 调的，太晃
  farLimit: 1200,        // 僵尸离脑子这么远就消散（世界比屏幕大，旧的「飞出场地 160」会把刚出生的僵尸清掉）
  pivotSpring: 640,     // 支点追手指的弹簧强度
  pivotDamp: 0.80,      // 支点的阻尼（每帧保留的速度比例）
  pivotMaxSpeed: 960,   // 支点追手指的最高速度：手指甩得比它快，链锤才会被甩出去
  handPower: 10.8,      // 手指拖拽力直接作用在链锤上的强度
  // 规则层每一步走多久（秒）。抡锤的手感是按「一步 1/60 秒」调出来的：链子每一步才把锤头拉回链长一次，
  // 步长一变，同样一圈里拉的次数就变了，锤子就不是同一把锤子。
  // 实测同样的画圈：显示帧率掉到 30 时锤速只剩四成、机器人第 2 波就败（60 帧能到 30 波），20 帧第 1 波都过不去；
  // 帧率高于 60 也不对——180 帧时锤子多半拖着跟在脑子后面、不绕整圈，三局里两局第 9~10 波就败（90 / 120 / 144 帧的手机正是这种情况）。
  // 手指采样稀到 20 帧、规则层仍按 60 帧走，则完全没有影响。
  // 所以对局场景按固定步长推进（见 scenes/swing.js 的 update），帧率低了拆成几步，帧率高了重复画面，规则层始终是这个步长
  step: 1 / 60,
  // ---- 摇杆操作 ----
  stickRadius: 60,      // 摇杆推到头的距离（屏幕像素，按 375 宽的手机换算）
  stickWalk: 280,       // 推满时脑子的行走速度（世界像素/秒，按 375 宽换算）
  stickDead: 0.15,      // 推杆没有超过这个比例（0~1）时不行走，只是原地抡锤
  stickDrift: 34,       // 推杆朝向的平均值超过这个百分比（0~100）才算在往一边走
  // 推杆推到头的偏移换算成脑子在世界里的位移（再乘一个手感系数）。镜头有死区，正常抡锤时镜头不动，
  // 所以屏幕上脑子扫过的幅度约等于推杆幅度 × stickGain × camZoom（约 1.23 倍）；走远了镜头再按比例跟。
  // 1.4 是折中：锤子能抡起来，脑子又不会比手指快太多
  stickGain: 1.4,
  chainBounce: 0.35,    // 链子绷直时保留的弹性
  guardRadius: 30,      // 脑子周围的保护圈：僵尸闯进来就算被击中
  openGrace: 4,          // 开局保护（秒）：这段时间僵尸碰到脑子不扣生命
  hitShield: 1.2,        // 被击中后的无敌时间（秒）
  hitGap: 0.05,          // 同一只僵尸两次砸碎铁锅之间的最短间隔（秒）
  shotTurn: 1.6,         // 僵尸转向脑子的速度（弧度/秒）
  shotAccel: 0.12,       // 僵尸越走越快的加速度（每秒）
  shotLifetime: 9,        // 僵尸在场上最多待这么久，之后直线冲向脑子
  // ---- 僵尸种类 ----
  // 钱袋僵尸：每波一只，横穿场地，不伤人；打中就掉一大把金币。场上没有别的僵尸时它会加速离开
  goldWave: 2,           // 从这一波开始出现
  goldSpeed: 62,
  goldSize: 15,
  goldCoins: 10,         // 基础掉落，再加「波次 / 2」
  goldXp: 3,
  // 寄生僵尸：被打爆后裂成两只小僵尸，小僵尸飞出去再绕回来
  splitWave: 4,          // 从这一波开始出现
  splitShare: 0.08,      // 第 4 波时占这一波僵尸的比例，每波 +0.02
  splitShareMax: 0.18,
  splitHp: 1.4,          // 寄生僵尸的生命是普通僵尸的多少倍
  splitCount: 2,         // 裂成几只小僵尸
  shardHp: 0.35,         // 小僵尸生命是普通僵尸的多少倍
  shardSpeed: 1.5,       // 小僵尸飞出去的速度是普通僵尸的多少倍
  freshTime: 0.35,       // 小僵尸刚裂出来的这段时间里不会被链锤打中、不会被爆炸波及、也不会伤人
  // 狂奔僵尸：靠近脑子后停下来瞄准，然后沿直线冲过去；方向在冲出去的那一刻定死，可以躲
  dashWave: 6,
  dashShare: 0.06,       // 第 6 波时占这一波僵尸的比例，每波 +0.02
  dashShareMax: 0.16,
  dashHp: 0.7,
  dashRange: 170,        // 离脑子多近时开始蓄力
  dashWindup: 0.55,      // 蓄力（瞄准）多久
  dashTime: 0.8,         // 冲刺多久
  dashSpeed: 5.8,        // 冲刺速度是普通僵尸的多少倍
  dashCooldown: 3,       // 两次冲刺之间至少隔多久
  // 僵尸王：每过几秒在身边放出几只小僵尸
  bossSummonGap: 5,
  bossMinions: 4,
  bossMinionMax: 10,     // 场上同时最多有几只小僵尸
  minionHp: 0.6,
  // ---- 暴走 ----
  // 连击攒满暴走槽后进入暴走：锤头变大、伤害更高、爆炸更远、慢速也能打爆僵尸
  chargeKill: 1,         // 每打爆一只僵尸攒多少
  chargeCombo: 0.04,     // 连击每高 1 点额外攒多少（最多按 25 连击算）
  overdriveTime: 6,
  overdriveAtk: 1.5,
  overdriveSize: 1.25,
  overdriveChain: 1.4,
  // ---- 全垒打（僵尸王强化） ----
  novaCombo: 25,         // 每多少连击触发一次
  novaDamage: 1.5,       // 冲击波伤害是连锁伤害的多少倍
  // ---- 甩鞭暴击 & 击飞保龄球 ----
  whipMinSpeed: 1050,   // 触发甩鞭蓄势所需的最低锤速
  whipWindow: 0.52,     // 甩鞭蓄势持续时间（秒）
  whipCd: 0.58,         // 甩鞭蓄势冷却
  whipMult: 1.55,        // 甩鞭命中伤害倍率
  knockBase: 340,        // 非致死命中的基础击飞速度
  knockMax: 700,         // 击飞速度上限
  knockDecay: 2.8,       // 击飞滑行阻力
  knockMinHit: 180,      // 高于这个速度才会撞伤其他僵尸
  knockCd: 0.5,          // 同一只僵尸两次被锤子击飞之间的最短间隔（秒）。0 表示每一下非致死命中都击飞。
                         // 记在僵尸的 pushCd 上；保龄球撞击另有自己的受击冷却 knockCd，两者互不相干
  bowlingMult: 0.9,      // 保龄球撞击伤害倍率（× 链锤基础伤害）
  wallSlamMult: 1.35,    // 撞墙伤害倍率（× 链锤基础伤害）
  // ---- 炸弹僵尸（第 4 波起，打飞后变身流动炸弹） ----
  bomberWave: 4,
  bomberShare: 0.07,
  bomberShareMax: 0.13,
  bomberHp: 1.8,
  bomberFuse: 0.68,
  bomberRadius: 145,
  bomberDmg: 4.0,
  // ---- 酸液僵尸（第 7 波起，远程吐酸液，可用链锤抽飞反杀） ----
  spitterWave: 7,
  spitterShare: 0.07,
  spitterShareMax: 0.14,
  spitterHp: 1.0,
  spitterRange: 270,
  spitterWindup: 0.8,
  spitterCd: 2.8,
  acidSpeed: 265,
  acidSize: 10,
  acidDeflectSpeed: 560,
  acidDeflectDmg: 2.8,
  // ---- 场地交互：炸药桶 & 道具 & 磁吸金币 ----
  barrelMax: 1,
  barrelGap: 24,
  barrelRadius: 145,
  barrelDmg: 4.2,
  barrelSize: 20,
  pickupLife: 11,
  magnetTime: 6.0,
  coinMagnetR: 120,
  coinAutoTime: 3.8,
  coinDrag: 3.2,
  // ---- 升级刷新 & 回血 ----
  rerolls: 2,
  adRerolls: 2,          // 每局升级界面看广告额外刷新次数上限
  leechGoal: 160,
  goldWaveKills: 15,
  // ---- 新僵尸：盾牌 / 巫医 / 跳跳 / 幽灵 & 精英 & 战神震波 ----
  shielderWave: 5,
  shielderHp: 1.45,
  healerWave: 6,
  healerHp: 1.15,
  healerGap: 2.6,
  healerRadius: 160,
  jumperWave: 8,
  jumperHp: 0.95,
  jumperRange: 230,
  jumperWindup: 0.48,
  jumperTime: 0.52,
  jumperCooldown: 3.6,
  ghostWave: 9,
  ghostHp: 0.9,
  ghostPeriod: 3.8,
  ghostPhaseDur: 1.1,
  eliteHpMult: 5.5,
  godPulseGap: 10,
};

exports.ballLevelCost = ballLevelCost;
exports.synergyHint = synergyHint;
exports.RARITY = RARITY;
exports.RARITY_KEYS = RARITY_KEYS;
exports.TALENT_TABS = TALENT_TABS;
exports.TALENT_RESONANCE = TALENT_RESONANCE;
exports.TALENT_MAX_TIER = TALENT_MAX_TIER;
exports.TALENT_BREAK_COSTS = TALENT_BREAK_COSTS;
exports.TALENTS = TALENTS;
exports.TALENT_BY_ID = TALENT_BY_ID;
exports.DIFFICULTIES = DIFFICULTIES;
exports.DIFFICULTY_BY_ID = DIFFICULTY_BY_ID;
exports.SPECIAL_MODES = SPECIAL_MODES;
exports.HERO_FORMS = HERO_FORMS;
exports.HERO_SKINS = HERO_SKINS;
exports.HERO_SKIN_BY_ID = HERO_SKIN_BY_ID;
exports.BOSS_DEFS = BOSS_DEFS;
exports.ELITE_DEFS = ELITE_DEFS;
exports.WEAPON_TYPES = WEAPON_TYPES;
exports.ULTIMATES = ULTIMATES;
exports.ULT_CONFIG = ULT_CONFIG;
exports.BALL_MAX_LEVEL = BALL_MAX_LEVEL;
exports.BALL_LEVEL_MILESTONES = BALL_LEVEL_MILESTONES;
exports.BALL_MAX_STAR = BALL_MAX_STAR;
exports.BALL_STAR_COSTS = BALL_STAR_COSTS;
exports.BALLS = BALLS;
exports.BALL_BY_ID = BALL_BY_ID;
exports.BALL_EFFECT_INFO = BALL_EFFECT_INFO;
exports.ACTIVITY_CHESTS = ACTIVITY_CHESTS;
exports.DAILY_QUESTS = DAILY_QUESTS;
exports.QUEST_BY_ID = QUEST_BY_ID;
exports.ACHIEVEMENTS = ACHIEVEMENTS;
exports.ACHIEVEMENT_BY_ID = ACHIEVEMENT_BY_ID;
exports.CHECKIN = CHECKIN;
exports.FREE_AD_COINS = FREE_AD_COINS;
exports.SWING_RELICS = SWING_RELICS;
exports.SWING_RELIC_BY_ID = SWING_RELIC_BY_ID;
exports.SYNERGIES = SYNERGIES;
exports.CONTRACTS = CONTRACTS;
exports.CONTRACT_BY_ID = CONTRACT_BY_ID;
exports.SWING_BOSS_RELICS = SWING_BOSS_RELICS;
exports.SWING_TWIN = SWING_TWIN;
exports.SWING = SWING;
};

// ---- src/core/ads.config.js ----
__modules[8] = function(exports) {
// 广告位配置。上线前把下面的字符串换成微信公众平台里创建的广告位 ID。
// 留空时，对应的入口会自动隐藏，不会报错。
const ADS = {
  rewarded: '',        // 激励视频：复活、结算金币翻倍
  interstitial: '',    // 插屏广告：一局结束回到主页时间隔展示
};

exports.ADS = ADS;
};

// ---- src/core/assets.js ----
__modules[9] = function(exports) {
// 图片素材：按清单加载 assets/ 里的图。
// 加载失败、平台不支持、清单为空时一律当作没有这张图，画面退回程序化画法，
// 所以这里任何一步都不能抛错。

const { ASSET_FILES } = __require(10);

class Assets {
  constructor(platform, base) {
    this.platform = platform;
    this.base = base || platform.assetBase();
    this.images = {};
    this.ready = false;   // 全部加载结束（成功或失败都算）
  }

  // 返回的 Promise 总是会完成，不会因为某张图失败而拒绝。
  load() {
    const keys = Object.keys(ASSET_FILES);
    if (!keys.length) { this.ready = true; return Promise.resolve(this); }
    return new Promise(resolve => {
      let left = keys.length;
      const done = () => { if (--left <= 0) { this.ready = true; resolve(this); } };
      for (const key of keys) {
        let img = null;
        try { img = this.platform.createImage(); } catch (e) { img = null; }
        if (!img) { done(); continue; }
        let settled = false;
        const finish = () => { if (!settled) { settled = true; done(); } };
        img.onload = () => { this.images[key] = img; finish(); };
        img.onerror = finish;
        try { img.src = this.base + ASSET_FILES[key]; } catch (e) { finish(); }
      }
    });
  }

  // 拿到加载好的图；没加载好或加载失败时返回 null
  get(key) {
    const img = this.images[key];
    return img && img.width > 0 ? img : null;
  }

  // 清单里这张图对应的本地路径（分享卡片图用）；没有这张图时返回空串
  path(key) {
    return ASSET_FILES[key] ? this.base + ASSET_FILES[key] : '';
  }
}

exports.Assets = Assets;
};

// ---- src/core/assets.manifest.js ----
__modules[10] = function(exports) {
// 由 scripts/build.mjs 自动生成，不要手改：assets/ 里有哪些图，键名 -> 文件名。
const ASSET_FILES = {
  "bg_castle": "bg_castle.jpg",
  "bg_graveyard": "bg_graveyard.jpg",
  "bg_menu": "bg_menu.jpg",
  "bg_street": "bg_street.jpg",
  "bg_wasteland": "bg_wasteland.jpg",
  "boss_frost": "boss_frost.png",
  "boss_lich": "boss_lich.png",
  "boss_lord": "boss_lord.png",
  "boss_matriarch": "boss_matriarch.png",
  "boss_mecha": "boss_mecha.png",
  "brain": "brain.png",
  "hammer": "hammer.png",
  "hammer_amber": "hammer_amber.png",
  "hammer_crimson": "hammer_crimson.png",
  "hammer_jade": "hammer_jade.png",
  "hammer_ocean": "hammer_ocean.png",
  "hammer_reaper": "hammer_reaper.png",
  "hammer_sol": "hammer_sol.png",
  "hammer_stardust": "hammer_stardust.png",
  "hammer_void": "hammer_void.png",
  "hero_1": "hero_1.png",
  "hero_2": "hero_2.png",
  "hero_3": "hero_3.png",
  "hero_4": "hero_4.png",
  "hero_cyber": "hero_cyber.png",
  "hero_valkyrie": "hero_valkyrie.png",
  "hero_witch": "hero_witch.png",
  "home_poster": "home_poster.jpg",
  "icon_boss_magnet": "icon_boss_magnet.png",
  "icon_boss_nova": "icon_boss_nova.png",
  "icon_boss_power": "icon_boss_power.png",
  "icon_boss_reach": "icon_boss_reach.png",
  "icon_boss_swift": "icon_boss_swift.png",
  "icon_boss_vital": "icon_boss_vital.png",
  "icon_break": "icon_break.png",
  "icon_chain": "icon_chain.png",
  "icon_giant": "icon_giant.png",
  "icon_heavy": "icon_heavy.png",
  "icon_magnet": "icon_magnet.png",
  "icon_scope": "icon_scope.png",
  "icon_sharp": "icon_sharp.png",
  "icon_twin": "icon_twin.png",
  "icon_wind": "icon_wind.png",
  "share_card": "share_card.jpg",
  "vfx_ult_cyclone": "vfx_ult_cyclone.png",
  "vfx_ult_frost": "vfx_ult_frost.png",
  "vfx_ult_galaxy": "vfx_ult_galaxy.png",
  "vfx_ult_lightning": "vfx_ult_lightning.png",
  "vfx_ult_meteor": "vfx_ult_meteor.png",
  "vfx_ult_nuke": "vfx_ult_nuke.png",
  "vfx_ult_slash": "vfx_ult_slash.png",
  "vfx_ult_sword": "vfx_ult_sword.png",
  "weapon_drone": "weapon_drone.png",
  "weapon_glaive": "weapon_glaive.png",
  "weapon_mine": "weapon_mine.png",
  "weapon_orbit": "weapon_orbit.png",
  "weapon_staff": "weapon_staff.png",
  "weapon_sword": "weapon_sword.png",
  "zombie_bag": "zombie_bag.png",
  "zombie_basic": "zombie_basic.png",
  "zombie_bomber": "zombie_bomber.png",
  "zombie_ghost": "zombie_ghost.png",
  "zombie_healer": "zombie_healer.png",
  "zombie_jumper": "zombie_jumper.png",
  "zombie_king": "zombie_king.png",
  "zombie_pot": "zombie_pot.png",
  "zombie_runner": "zombie_runner.png",
  "zombie_shielder": "zombie_shielder.png",
  "zombie_small": "zombie_small.png",
  "zombie_spitter": "zombie_spitter.png",
  "zombie_twin": "zombie_twin.png"
};

exports.ASSET_FILES = ASSET_FILES;
};

// ---- src/game/meta.js ----
__modules[11] = function(exports) {
// 局外逻辑（一）：天赋购买、弹珠解锁与装备、每日刷新、离线奖励。
// 只操作存档，不涉及绘制。

const { Save } = __require(6);
const { TALENT_BY_ID, BALL_BY_ID, DAILY_QUESTS, TALENT_MAX_TIER, TALENT_BREAK_COSTS, DIFFICULTY_BY_ID, SPECIAL_MODES, BALL_MAX_LEVEL, BALL_MAX_STAR, BALL_STAR_COSTS, ballLevelCost, HERO_SKIN_BY_ID } = __require(7);
const { talentCost, talentPower } = __require(12);

class Meta {
  constructor(save) {
    this.save = save;
    this.ensureDay();
  }

  get data() { return this.save.data; }

  // ---- 每日刷新 ----
  // 跨天时重新抽取每日任务。返回是否发生了跨天。
  ensureDay() {
    const d = this.data;
    const today = Save.dayKey();
    if (d.questsDay === today) return false;
    d.questsDay = today;
    d.questsClaimed = [];
    d.quests = {};
    // 从任务池里随机抽 3 个
    const pool = DAILY_QUESTS.slice();
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
    }
    d.questsOrder = pool.slice(0, 3).map(q => q.id);
    d.activity = { day: today, pts: 0, claimed: [] };
    this.save.mark();
    return true;
  }

  // 进入主页时结算离线奖励。返回要显示给玩家的提示。
  offlineReward(now) {
    const d = this.data;
    const away = Save.awaySeconds(d.lastSeen, now);
    if (away < 300) return null;
    const rate = 1 + 0.10 * talentPower(d.talents, d.talentTiers, 'gold') + 0.10 * talentPower(d.talents, d.talentTiers, 'discount');
    const coins = Math.floor(away / 60 * rate);
    if (coins <= 0) return null;
    this.save.addCoins(coins);
    this.save.save();
    return { seconds: away, coins };
  }

  // ---- 天赋 & 突破升阶 ----
  talentLevel(id) { return this.data.talents[id] || 0; }

  talentTier(id) { return (this.data.talentTiers && this.data.talentTiers[id]) || 0; }

  talentCost(id) { return talentCost(id, this.talentLevel(id)); }

  breakthroughCost(id) {
    const tier = this.talentTier(id);
    return tier >= TALENT_MAX_TIER ? null : TALENT_BREAK_COSTS[tier];
  }

  buyTalent(id) {
    const t = TALENT_BY_ID[id];
    if (!t) return { ok: false, reason: 'no-talent' };
    const lv = this.talentLevel(id);
    if (lv >= t.max) return { ok: false, reason: 'maxed' };
    const cost = talentCost(id, lv);
    if (this.data.coins < cost) return { ok: false, reason: 'poor', cost };
    this.save.addCoins(-cost);
    this.data.talents[id] = lv + 1;
    this.save.mark();
    this.save.save();
    return { ok: true, level: lv + 1 };
  }

  breakthroughTalent(id) {
    const t = TALENT_BY_ID[id];
    if (!t) return { ok: false, reason: 'no-talent' };
    if (this.talentLevel(id) < t.max) return { ok: false, reason: 'not-maxed' };
    const tier = this.talentTier(id);
    if (tier >= TALENT_MAX_TIER) return { ok: false, reason: 'max-tier' };
    const cost = TALENT_BREAK_COSTS[tier];
    if (this.data.gems < cost.gems) return { ok: false, reason: 'no-gems', cost };
    if (this.data.coins < cost.coins) return { ok: false, reason: 'poor', cost };
    this.save.addGems(-cost.gems);
    this.save.addCoins(-cost.coins);
    if (!this.data.talentTiers) this.data.talentTiers = {};
    this.data.talentTiers[id] = tier + 1;
    this.save.mark();
    this.save.save();
    return { ok: true, tier: tier + 1 };
  }

  // ---- 主线难度 ----
  isDiffUnlocked(diffId) {
    const def = DIFFICULTY_BY_ID[diffId];
    if (!def) return false;
    if (!def.unlockReq) return true;
    const cleared = this.data.clearedDiffs || [];
    return cleared.indexOf(def.unlockReq) >= 0;
  }

  selectDiff(diffId) {
    if (!this.isDiffUnlocked(diffId)) return false;
    this.data.selectedDiff = diffId;
    this.save.mark();
    this.save.save();
    return true;
  }

  // ---- 特色玩法模式（首领讨伐 / 淘金狂潮） ----
  modeState(now) {
    const today = Save.dayKey(now);
    const d = this.data;
    if (!d.modes || typeof d.modes !== 'object') {
      d.modes = { day: today, bossrushTries: 0, goldrushTries: 0, bossrushBonus: 0, goldrushBonus: 0, bossrushBest: 0, goldrushBest: 0, bossrushCleared: false };
    }
    if (d.modes.day !== today) {
      d.modes.day = today;
      d.modes.bossrushTries = 0;
      d.modes.goldrushTries = 0;
      d.modes.bossrushBonus = 0;
      d.modes.goldrushBonus = 0;
      this.save.mark();
    }
    return d.modes;
  }

  modeTriesLeft(modeId, now) {
    const def = SPECIAL_MODES[modeId];
    if (!def) return 0;
    const st = this.modeState(now);
    const used = st[modeId + 'Tries'] || 0;
    const bonus = st[modeId + 'Bonus'] || 0;
    return Math.max(0, def.freeTries + bonus - used);
  }

  startSpecialMode(modeId, now) {
    const def = SPECIAL_MODES[modeId];
    if (!def) return { ok: false, reason: 'bad-mode' };
    const st = this.modeState(now);
    if (this.modeTriesLeft(modeId, now) <= 0) return { ok: false, reason: 'no-tries' };
    st[modeId + 'Tries'] = (st[modeId + 'Tries'] || 0) + 1;
    this.save.mark();
    this.save.save();
    return { ok: true, left: this.modeTriesLeft(modeId, now) };
  }

  buyModeTryWithGems(modeId, now) {
    const def = SPECIAL_MODES[modeId];
    if (!def) return { ok: false, reason: 'bad-mode' };
    if (this.data.gems < def.extraGemCost) return { ok: false, reason: 'no-gems', cost: def.extraGemCost };
    const st = this.modeState(now);
    this.save.addGems(-def.extraGemCost);
    st[modeId + 'Bonus'] = (st[modeId + 'Bonus'] || 0) + 1;
    this.save.mark();
    this.save.save();
    return { ok: true, left: this.modeTriesLeft(modeId, now) };
  }

  grantModeTryByAd(modeId, now) {
    const def = SPECIAL_MODES[modeId];
    if (!def) return { ok: false, reason: 'bad-mode' };
    const st = this.modeState(now);
    st[modeId + 'Bonus'] = (st[modeId + 'Bonus'] || 0) + 1;
    this.save.mark();
    this.save.save();
    return { ok: true, left: this.modeTriesLeft(modeId, now) };
  }

  // ---- 弹珠 ----
  ownBall(id) { return this.data.balls.indexOf(id) >= 0; }

  equipBall(id) {
    if (!this.ownBall(id)) return false;
    this.data.ball = id;
    this.save.mark();
    this.save.save();
    return true;
  }

  buyBall(id) {
    const b = BALL_BY_ID[id];
    if (!b) return { ok: false, reason: 'no-ball' };
    if (this.ownBall(id)) return { ok: false, reason: 'owned' };
    if (b.costGems && this.data.gems < b.costGems) return { ok: false, reason: 'no-gems', costGems: b.costGems };
    if (this.data.coins < b.cost) return { ok: false, reason: 'poor', cost: b.cost };
    if (b.costGems) this.save.addGems(-b.costGems);
    this.save.addCoins(-b.cost);
    this.data.balls.push(id);
    this.save.mark();
    this.save.save();
    return { ok: true };
  }

  ballStar(id) {
    const v = (this.data.ballStars && this.data.ballStars[id]) || 0;
    return Math.max(0, Math.min(BALL_MAX_STAR, Math.floor(v)));
  }

  ballStarLevel() { return this.ballStar(this.data.ball); }

  ballStarCost(id) {
    const star = this.ballStar(id);
    return star >= BALL_MAX_STAR ? null : BALL_STAR_COSTS[star];
  }

  upgradeBallStar(id) {
    if (!BALL_BY_ID[id]) return { ok: false, reason: 'no-ball' };
    if (!this.ownBall(id)) return { ok: false, reason: 'locked' };
    const star = this.ballStar(id);
    if (star >= BALL_MAX_STAR) return { ok: false, reason: 'maxed' };
    const cost = BALL_STAR_COSTS[star];
    if ((this.data.ore || 0) < cost.ore) return { ok: false, reason: 'no-ore', cost };
    if (this.data.coins < cost.coins) return { ok: false, reason: 'poor', cost };
    this.save.addCoins(-cost.coins);
    this.save.addOre(-cost.ore);
    if (!this.data.ballStars) this.data.ballStars = {};
    this.data.ballStars[id] = star + 1;
    this.save.mark();
    this.save.save();
    return { ok: true, star: star + 1 };
  }

  ballLevel(id) {
    const v = (this.data.ballLevels && this.data.ballLevels[id]) || 1;
    return Math.max(1, Math.min(BALL_MAX_LEVEL, Math.floor(v)));
  }

  ballLevelCost(id) {
    return ballLevelCost(this.ballLevel(id));
  }

  upgradeBallLevel(id, steps) {
    if (!BALL_BY_ID[id]) return { ok: false, reason: 'no-ball' };
    if (!this.ownBall(id)) return { ok: false, reason: 'locked' };
    const want = Math.max(1, Math.floor(steps || 1));
    let lv = this.ballLevel(id);
    if (lv >= BALL_MAX_LEVEL) return { ok: false, reason: 'maxed', level: lv };
    let gained = 0, spent = 0, lastCost = null;
    while (gained < want && lv < BALL_MAX_LEVEL) {
      const c = ballLevelCost(lv);
      if (this.data.coins < c) { lastCost = c; break; }
      this.save.addCoins(-c);
      spent += c;
      lv += 1;
      gained += 1;
    }
    if (gained === 0) return { ok: false, reason: 'poor', cost: lastCost || ballLevelCost(lv), level: lv };
    if (!this.data.ballLevels) this.data.ballLevels = {};
    this.data.ballLevels[id] = lv;
    this.save.mark();
    this.save.save();
    return { ok: true, level: lv, gained, spent };
  }

  ballUpgradeStats(id, lvOpt, starOpt) {
    const level = Math.max(1, Math.min(BALL_MAX_LEVEL, Math.floor(lvOpt != null ? lvOpt : this.ballLevel(id))));
    const star = Math.max(0, Math.min(BALL_MAX_STAR, Math.floor(starOpt != null ? starOpt : this.ballStar(id))));
    const lvGain = level - 1;
    return {
      level,
      star,
      passiveMult: 1 + 0.15 * star,
      atk: 0.05 * lvGain + 0.06 * star,
      hand: 0.015 * lvGain,
      crit: level >= 5 ? 0.03 : 0,
      critMult: level >= 15 ? 0.25 : 0,
      ultCharge: level >= 10 ? 0.20 : 0,
      ultDmg: (level >= 20 ? 0.35 : 0) + (star >= 5 ? 0.25 : 0),
    };
  }

  // 开局时使用的武器加成：Lv.1 且 0 星直接返回原对象（兼容单测）；强化/升星后合并成长与里程碑
  ballMods() {
    const b = BALL_BY_ID[this.data.ball] || BALL_BY_ID.amber;
    const lv = this.ballLevel(b.id);
    const star = this.ballStar(b.id);
    if (lv <= 1 && star <= 0) return b.mods;
    const st = this.ballUpgradeStats(b.id, lv, star);
    const out = {};
    for (const k of Object.keys(b.mods || {})) out[k] = b.mods[k] * st.passiveMult;
    out.atk = (out.atk || 0) + st.atk;
    if (st.hand > 0) out.hand = (out.hand || 0) + st.hand;
    if (st.crit > 0) out.crit = (out.crit || 0) + st.crit;
    if (st.critMult > 0) out.critMult = (out.critMult || 0) + st.critMult;
    if (st.ultCharge > 0) out.ultCharge = (out.ultCharge || 0) + st.ultCharge;
    if (st.ultDmg > 0) out.ultDmg = (out.ultDmg || 0) + st.ultDmg;
    return out;
  }

  // 开局时使用的链锤元素特效
  ballEffect() {
    const b = BALL_BY_ID[this.data.ball] || BALL_BY_ID.amber;
    return b.effect || 'none';
  }

  // 开局时使用的武器类型（flail / sword / boomerang / orbit）
  weaponType() {
    const b = BALL_BY_ID[this.data.ball] || BALL_BY_ID.amber;
    return b.weaponType || 'flail';
  }

  // ---- 主角形象（脑核进化 / 女性主角皮肤） ----
  ownHero(id) {
    if (!HERO_SKIN_BY_ID[id]) return false;
    return Array.isArray(this.data.heroSkins) && this.data.heroSkins.indexOf(id) >= 0;
  }

  equipHero(id) {
    if (!this.ownHero(id)) return false;
    this.data.heroSkin = id;
    this.save.mark();
    this.save.save();
    return true;
  }

  buyHero(id) {
    const h = HERO_SKIN_BY_ID[id];
    if (!h) return { ok: false, reason: 'no-hero' };
    if (this.ownHero(id)) return { ok: false, reason: 'owned' };
    if (h.costGems && this.data.gems < h.costGems) return { ok: false, reason: 'no-gems', costGems: h.costGems };
    if (this.data.coins < h.cost) return { ok: false, reason: 'poor', cost: h.cost };
    if (h.costGems) this.save.addGems(-h.costGems);
    this.save.addCoins(-h.cost);
    if (!Array.isArray(this.data.heroSkins)) this.data.heroSkins = ['classic', 'valkyrie'];
    this.data.heroSkins.push(id);
    this.save.mark();
    this.save.save();
    return { ok: true };
  }

  heroMods() {
    const h = HERO_SKIN_BY_ID[this.data.heroSkin] || HERO_SKIN_BY_ID.classic;
    return h.mods || {};
  }

  heroBonus() {
    const h = HERO_SKIN_BY_ID[this.data.heroSkin] || HERO_SKIN_BY_ID.classic;
    return { shieldBonus: h.shieldBonus || 0, xpBonus: h.xpBonus || 0 };
  }
}

exports.Meta = Meta;
};

// ---- src/game/metaValues.js ----
__modules[12] = function(exports) {
// 局外数值：天赋花费与成就统计的取值。都是纯函数，不依赖存档对象。

const { TALENTS, TALENT_BY_ID, TALENT_RESONANCE, TALENT_MAX_TIER } = __require(7);

// 天赋从 level 级升到下一级要花的金币
function talentCost(talentId, level) {
  const t = TALENT_BY_ID[talentId];
  return Math.round(t.base * Math.pow(t.grow, level));
}

// 某项天赋的生效等效等级：满 10 级后每突破 1 阶（★1~★3）额外放大 25%
function talentPower(talents, tiers, id) {
  const lv = (talents && talents[id]) || 0;
  if (lv <= 0) return 0;
  const tier = Math.max(0, Math.min(TALENT_MAX_TIER, Math.floor((tiers && tiers[id]) || 0)));
  return lv * (1 + 0.25 * tier);
}

// 某一分类下全部天赋的原始等级之和（用于分类共鸣里程碑）
function talentCatSum(talents, cat) {
  let sum = 0;
  for (const t of TALENTS) {
    if (t.cat === cat) sum += Math.max(0, Math.floor((talents && talents[t.id]) || 0));
  }
  return sum;
}

// 某一分类当前生效的共鸣档位与加成
function talentResonance(talents, cat) {
  const def = TALENT_RESONANCE[cat];
  const total = talentCatSum(talents, cat);
  if (!def) return { total, stage: 0, bonus: 0, next: null };
  let stage = 0, bonus = 0, next = def.thresholds[0];
  for (let i = 0; i < def.thresholds.length; i++) {
    if (total >= def.thresholds[i]) { stage = i + 1; bonus = def.bonuses[i]; next = def.thresholds[i + 1] || null; }
  }
  return { total, stage, bonus, next, def };
}

// 某一项成就统计在存档里的当前值
function statValue(data, stat) {
  switch (stat) {
    case 'totalKills': return data.totalKills;
    case 'bestWave': return data.bestWave;
    case 'crits': return data.stats.crits;
    case 'bounces': return data.stats.bounces;
    case 'bosses': return data.stats.bosses;
    case 'shells': return data.stats.shells || 0;
    case 'maxCombo': return data.stats.maxCombo;
    case 'ballCount': return data.balls.length;
    case 'coinsEarned': return data.stats.coinsEarned;
    case 'maxTalent': return Math.max(0, ...Object.values(data.talents));
    case 'maxBallStar': return Math.max(0, ...Object.values(data.ballStars || {}));
    case 'codexSeen': {
      const z = Array.isArray(data.zombiesSeen) ? data.zombiesSeen.length : 0;
      const b = Array.isArray(data.bossesSeen) ? data.bossesSeen.length : 0;
      const r = Array.isArray(data.relicsSeen) ? data.relicsSeen.length : 0;
      return z + b + r;
    }
    case 'synergies': return (data.stats && data.stats.synergies) || 0;
    case 'contracts': return (data.stats && data.stats.contracts) || 0;
    case 'airdrops': return (data.stats && data.stats.airdrops) || 0;
    case 'specialRuns': return (data.stats && data.stats.specialRuns) || 0;
    case 'runsWon': return data.stats.runsWon;
    case 'totalRuns': return data.totalRuns;
    default: return 0;
  }
}

exports.talentCost = talentCost;
exports.talentPower = talentPower;
exports.talentCatSum = talentCatSum;
exports.talentResonance = talentResonance;
exports.statValue = statValue;
};

// ---- src/game/metaDaily.js ----
__modules[13] = function(exports) {
// 局外逻辑（二）：每日任务、成就、签到、一局结束后的结算。
// 这些方法挂到 Meta 的原型上，和 meta.js 里的基础方法合起来使用。

const { Meta } = __require(11);
const { Save } = __require(6);
const { QUEST_BY_ID, ACHIEVEMENTS, CHECKIN, FREE_AD_COINS, DIFFICULTY_BY_ID, ACTIVITY_CHESTS } = __require(7);
const { statValue, talentPower, talentResonance } = __require(12);

const DAILY_GEMS_COST = 10;   // 补签一次要花的钻石

// ---- 每日任务 ----

Meta.prototype.todayQuests = function () {
  const d = this.data;
  return (d.questsOrder || []).map(id => QUEST_BY_ID[id]).filter(Boolean).map(q => {
    const prog = Math.min(q.target, d.quests[q.id] || 0);
    return { ...q, progress: prog, done: prog >= q.target, claimed: d.questsClaimed.indexOf(q.id) >= 0 };
  });
};

// 一局结束时更新任务进度。runQuests 是这一局里各统计项的增量或最佳值。
Meta.prototype.reportRun = function (runQuests) {
  const d = this.data;
  for (const id of d.questsOrder || []) {
    const q = QUEST_BY_ID[id];
    if (!q || d.questsClaimed.indexOf(id) >= 0) continue;
    const add = runQuests[q.stat];
    // bestWaveRun 与 bestCombo 取较大值，其余累加
    d.quests[id] = q.stat === 'bestWaveRun' || q.stat === 'bestCombo'
      ? Math.max(d.quests[id] || 0, add || 0)
      : (d.quests[id] || 0) + (add || 0);
  }
  this.save.mark();
};

// ---- 每日活跃度宝箱 ----

Meta.prototype.activityState = function (now) {
  const d = this.data;
  const today = Save.dayKey(now);
  if (!d.activity || typeof d.activity !== 'object') d.activity = { day: today, pts: 0, claimed: [] };
  if (d.activity.day !== today) {
    d.activity.day = today;
    d.activity.pts = 0;
    d.activity.claimed = [];
    this.save.mark();
  }
  if (!Array.isArray(d.activity.claimed)) d.activity.claimed = [];
  return {
    pts: Math.max(0, d.activity.pts || 0),
    claimed: d.activity.claimed.slice(),
    chests: ACTIVITY_CHESTS.map((c, i) => ({
      ...c, index: i,
      ready: (d.activity.pts || 0) >= c.pts && d.activity.claimed.indexOf(i) < 0,
      done: d.activity.claimed.indexOf(i) >= 0,
    })),
  };
};

Meta.prototype.addActivity = function (pts, now) {
  if (!pts || pts <= 0) return;
  const d = this.data;
  this.activityState(now);
  d.activity.pts = Math.min(100, (d.activity.pts || 0) + Math.round(pts));
  this.save.mark();
};

Meta.prototype.claimActivityChest = function (idx, now) {
  const def = ACTIVITY_CHESTS[idx];
  if (!def) return { ok: false, reason: 'bad-chest' };
  const st = this.activityState(now);
  if (st.claimed.indexOf(idx) >= 0) return { ok: false, reason: 'claimed' };
  if (st.pts < def.pts) return { ok: false, reason: 'not-ready' };
  this.data.activity.claimed.push(idx);
  if (def.coins) this.save.addCoins(def.coins);
  if (def.gems) this.save.addGems(def.gems);
  if (def.ore) this.save.addOre(def.ore);
  if (def.tickets) {
    const m = this.modeState(now);
    m.bossrushBonus = (m.bossrushBonus || 0) + def.tickets;
  }
  this.save.mark();
  this.save.save();
  return { ok: true, reward: def };
};

Meta.prototype.claimQuest = function (id) {
  const d = this.data;
  const q = QUEST_BY_ID[id];
  if (!q || (d.questsOrder || []).indexOf(id) < 0) return { ok: false, reason: 'not-today' };
  if (d.questsClaimed.indexOf(id) >= 0) return { ok: false, reason: 'claimed' };
  if ((d.quests[id] || 0) < q.target) return { ok: false, reason: 'not-done' };
  d.questsClaimed.push(id);
  this.save.addCoins(q.reward);
  this.addActivity(25);
  this.save.save();
  return { ok: true, coins: q.reward };
};

// ---- 成就 ----

// 返回全部成就及当前状态
Meta.prototype.achievementList = function () {
  const d = this.data;
  return ACHIEVEMENTS.map(a => {
    const idx = d.achievements.indexOf(a.id);
    const value = statValue(d, a.stat);
    return { ...a, value, done: idx >= 0, reached: value >= a.target };
  });
};

// 检查并发放已达成的成就。返回本次新发放的成就列表。
Meta.prototype.claimAchievements = function () {
  const d = this.data;
  const got = [];
  for (const a of ACHIEVEMENTS) {
    if (d.achievements.indexOf(a.id) >= 0) continue;
    if (statValue(d, a.stat) < a.target) continue;
    d.achievements.push(a.id);
    if (a.coins) this.save.addCoins(a.coins);
    if (a.gems) this.save.addGems(a.gems);
    got.push(a);
  }
  if (got.length) this.save.save();
  return got;
};

// ---- 签到 ----

// 本轮签到的进度。每 7 天为一轮。
Meta.prototype.checkinState = function (now) {
  const d = this.data;
  const ts = now == null ? Date.now() : now;
  const month = Save.monthKey(ts);
  const today = Save.dayKey(ts);
  let days = d.checkinDays;
  // 换月或签满 7 天后新的一天重新开始一轮
  if (d.checkinMonth !== month || (days.length >= 7 && days.indexOf(today) < 0)) {
    d.checkinMonth = month;
    d.checkinDays = [];
    days = d.checkinDays;
    this.save.mark();
  }
  const claimed = days.length;
  const todayDone = days.indexOf(today) >= 0;
  const nextIndex = Math.min(6, claimed);
  // 计算本轮漏签天数：从本轮第一次签到到今天经过的天数 - 已签天数
  const dated = days.filter(k => /^\d{4}-\d{2}-\d{2}$/.test(k)).sort();
  let missed = 0;
  if (dated.length) {
    const first = new Date(dated[0] + 'T00:00:00');
    const cur = new Date(ts); cur.setHours(0, 0, 0, 0);
    const elapsed = Math.max(1, Math.round((cur - first) / 86400000) + 1);
    missed = Math.max(0, Math.min(7, elapsed) - days.length);
  }
  return { claimed, todayDone, nextIndex, missed, rewards: CHECKIN };
};

Meta.prototype.checkin = function (now) {
  const d = this.data;
  const st = this.checkinState(now);
  if (st.todayDone) return { ok: false, reason: 'done' };
  d.checkinDays.push(Save.dayKey(now));
  const r = CHECKIN[Math.min(6, st.claimed)];
  if (r.coins) this.save.addCoins(r.coins);
  if (r.gems) this.save.addGems(r.gems);
  this.save.save();
  return { ok: true, reward: r };
};

// ---- 每日免费金币（激励视频） ----
// 每天一次。看没看完由调用方判断，这里只负责「今天还能不能领」和发钱。

Meta.prototype.freeAdReady = function (now) {
  return this.data.freeAdDay !== Save.dayKey(now);
};

Meta.prototype.claimFreeAd = function (now) {
  if (!this.freeAdReady(now)) return 0;
  this.data.freeAdDay = Save.dayKey(now);
  this.save.addCoins(FREE_AD_COINS);
  this.save.save();
  return FREE_AD_COINS;
};

// 补签：花钻石把本轮里漏掉的天数补上。只补到昨天为止。
Meta.prototype.makeupCheckin = function (now) {
  const d = this.data;
  const ts = now == null ? Date.now() : now;
  const st = this.checkinState(ts);
  if (st.missed <= 0) return { ok: false, reason: 'none' };
  if (this.data.gems < DAILY_GEMS_COST) return { ok: false, reason: 'poor', cost: DAILY_GEMS_COST };
  this.save.addGems(-DAILY_GEMS_COST);
  // 补签不发奖励，只推进进度
  d.checkinDays.push('makeup-' + ts);
  this.save.save();
  return { ok: true };
};

// ---- 一局结束 ----

// 把这一局的结果写进存档：纪录、累计统计、任务进度。返回本次新达成的成就。
// result.fair 为 true 表示这是挑战模式（每日挑战 / 好友挑战）：不用天赋与链锤，
// 成绩不计入个人最高纪录，也不参与历史最高榜。
Meta.prototype.finishRun = function (result) {
  const d = this.data;
  d.totalRuns++;
  d.totalKills += result.kills || 0;
  d.stats.crits += result.crits || 0;
  d.stats.bounces += result.bounces || 0;
  d.stats.bosses += result.bosses || 0;
  // 砸碎铁锅的累计口数（旧存档里没有这一项）
  d.stats.shells = (d.stats.shells || 0) + (result.shells || 0);
  d.stats.synergies = (d.stats.synergies || 0) + (result.synergies || 0);
  d.stats.contracts = (d.stats.contracts || 0) + (result.contracts || 0);
  d.stats.specialRuns = (d.stats.specialRuns || 0) + (result.specialRuns || 0);
  d.stats.maxCombo = Math.max(d.stats.maxCombo, result.maxCombo || 0);
  if (result.won) d.stats.runsWon++;
  let firstClearGems = 0;
  if (!result.fair && result.wave > d.bestWave) {
    d.bestWave = result.wave;
    // 记下打出最高纪录那一局的种子：分享战绩时带上它，好友就能打完全相同的一局
    if (result.seed) d.bestSeed = result.seed;
  }
  if (!result.fair && result.won) {
    const diffId = result.difficulty && DIFFICULTY_BY_ID[result.difficulty] ? result.difficulty : 'normal';
    if (!Array.isArray(d.clearedDiffs)) d.clearedDiffs = [];
    if (d.clearedDiffs.indexOf(diffId) < 0) {
      d.clearedDiffs.push(diffId);
      const diffDef = DIFFICULTY_BY_ID[diffId];
      if (diffDef && diffDef.firstClearGems > 0) {
        firstClearGems = diffDef.firstClearGems;
        this.save.addGems(firstClearGems);
      }
    }
  }
  const goldMult = (1 + 0.10 * talentPower(d.talents, d.talentTiers, 'gold')) * (1 + talentResonance(d.talents, 'econ').bonus);
  const diffCoinMult = !result.fair && result.difficulty && DIFFICULTY_BY_ID[result.difficulty] ? DIFFICULTY_BY_ID[result.difficulty].coinMult : 1;
  const coins = Math.round((result.coins || 0) * goldMult * diffCoinMult);
  this.save.addCoins(coins);
  this.reportRun({
    kills: result.kills || 0, bosses: result.bosses || 0, crits: result.crits || 0,
    bestWaveRun: result.wave || 0, bestCombo: result.maxCombo || 0,
    pickups: result.pickups || 0, relics: result.relics || 0, runs: 1,
    synergies: result.synergies || 0, specialRuns: result.specialRuns || 0,
  });
  this.addActivity(result.fair ? 20 : 15);
  // 记录末日图鉴已遇见条目
  const mergeUnique = (arrName, items) => {
    if (!Array.isArray(items) || !items.length) return;
    if (!Array.isArray(d[arrName])) d[arrName] = [];
    for (const id of items) {
      if (id && d[arrName].indexOf(id) < 0) d[arrName].push(id);
    }
  };
  mergeUnique('relicsSeen', result.relicsSeen);
  mergeUnique('zombiesSeen', result.zombiesSeen);
  mergeUnique('bossesSeen', result.bossesSeen);
  this.save.save();
  return { coins, firstClearGems, achievements: this.claimAchievements() };
};

// 分享卡片上的文字
Meta.prototype.shareCard = function () {
  const d = this.data;
  return {
    title: d.bestWave > 0 ? '我在《向僵尸抡锤》撑到了第 ' + d.bestWave + ' 波，你能超过我吗？' : '一起来抡锤打僵尸，别让僵尸碰到脑子！',
    query: '',
  };
};


};

// ---- src/game/challenge.js ----
__modules[14] = function(exports) {
// 好友挑战：分享链接的 query 里带上「我撑到了第几波」和「这一局的种子」，好友点开后用同一个种子打一局。
// 同一个种子产生完全相同的一局（见 swing.js），所以双方的僵尸顺序完全一样，比的就是谁撑得远。
// 平台禁止诱导分享：挑战只是比拼，不发任何奖励。

// 波次、种子、昵称的取值范围
const MIN_WAVE = 1;
const MAX_WAVE = 999;
const MIN_SEED = 1;
const MAX_SEED = 2147483646;
const MAX_NAME = 12;

// 是不是 [min, max] 范围内的整数。只认真正的数字，字符串一律不算。
function isInt(v, min, max) {
  return typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
}

// 把启动参数或分享参数里的值解析成 [min, max] 范围内的整数，不合法返回 null。
// 字符串只认纯数字（'18abc'、'1.5'、'' 都不行），数字不能带小数。
function toInt(v, min, max) {
  if (typeof v === 'string') {
    if (!/^[0-9]+$/.test(v)) return null;
    v = Number(v);
  }
  return isInt(v, min, max) ? v : null;
}

// 好友昵称：去掉首尾空白，最多保留 12 个字符，再去掉控制字符。不是字符串时按没有昵称处理。
function cleanName(v) {
  if (typeof v !== 'string') return '';
  const kept = Array.from(v.trim()).slice(0, MAX_NAME).join('');
  return kept.replace(/[\u0000-\u001F\u007F-\u009F]/g, '');
}

// 存档里的挑战记录：必须是 { wave: 整数, seed: 整数, name: 字符串, beaten: 布尔 } 的形状，
// 任何一项不对都按「没有有效挑战」处理。at 只是记录时间，不参与校验。
function readRecord(save) {
  const raw = save && save.data ? save.data.challenge : null;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (!isInt(raw.wave, MIN_WAVE, MAX_WAVE) || !isInt(raw.seed, MIN_SEED, MAX_SEED)) return null;
  if (typeof raw.name !== 'string' || typeof raw.beaten !== 'boolean') return null;
  return raw;
}

// 从启动参数里解析挑战。query 形如 { c: '18', seed: '123456', n: '小明' }，
// 合法时返回 { wave: 18, seed: 123456, name: '小明' }（没有昵称时 name 为 ''），不合法返回 null。
function parseChallenge(query) {
  if (!query || typeof query !== 'object' || Array.isArray(query)) return null;
  try {
    const wave = toInt(query.c, MIN_WAVE, MAX_WAVE);
    const seed = toInt(query.seed, MIN_SEED, MAX_SEED);
    if (wave === null || seed === null) return null;
    return { wave, seed, name: cleanName(query.n) };
  } catch (e) {
    // 启动参数来自外部：读取属性时万一抛错，也按「没有挑战」处理
    return null;
  }
}

// 生成放进分享链接的 query 字符串，例如 'c=18&seed=123456'。参数不合法时返回 ''。
function buildChallengeQuery(wave, seed) {
  const w = toInt(wave, MIN_WAVE, MAX_WAVE);
  const s = toInt(seed, MIN_SEED, MAX_SEED);
  if (w === null || s === null) return '';
  return 'c=' + w + '&seed=' + s;
}

// 把挑战记进存档：save.data.challenge = { wave, seed, name, at, beaten: false }。
// 收到同一个挑战（wave 与 seed 都相同）时不覆盖，保留已有的 beaten 状态；换了新挑战就覆盖。
// 返回是否发生了变化。是否 save() 由调用方决定，这里只 mark()。
function acceptChallenge(save, ch, now) {
  if (!save || !save.data || !ch || typeof ch !== 'object' || Array.isArray(ch)) return false;
  const wave = toInt(ch.wave, MIN_WAVE, MAX_WAVE);
  const seed = toInt(ch.seed, MIN_SEED, MAX_SEED);
  if (wave === null || seed === null) return false;
  const cur = readRecord(save);
  if (cur && cur.wave === wave && cur.seed === seed) return false;   // 同一个挑战：什么都不改
  save.data.challenge = {
    wave,
    seed,
    name: cleanName(ch.name),
    at: Number.isFinite(now) ? now : Date.now(),
    beaten: false,
  };
  save.mark();
  return true;
}

// 存档里还没完成的挑战；没有、字段损坏或已经超过（beaten）时返回 null。
function pendingChallenge(save) {
  const rec = readRecord(save);
  return rec && !rec.beaten ? rec : null;
}

// 一局打到 wave 波之后调用：严格超过好友的波次（wave > 挑战的 wave）就算挑战成功。
// 成功时把存档里的 beaten 置为 true 并 mark()，返回 true；平手不算，已经成功过的再调用返回 false。
function settleChallenge(save, wave) {
  const rec = pendingChallenge(save);
  if (!rec) return false;
  if (!Number.isInteger(wave) || wave <= rec.wave) return false;
  rec.beaten = true;
  save.mark();
  return true;
}

// 分享卡片的标题（微信分享卡片上的一句话，不超过 30 个汉字）
function challengeTitle(wave) {
  return wave >= 1
    ? '我在《向僵尸抡锤》撑到了第 ' + wave + ' 波，同一局僵尸，来超过我'
    : '一起来抡锤打僵尸，别让僵尸碰到脑子！';
}

exports.parseChallenge = parseChallenge;
exports.buildChallengeQuery = buildChallengeQuery;
exports.acceptChallenge = acceptChallenge;
exports.pendingChallenge = pendingChallenge;
exports.settleChallenge = settleChallenge;
exports.challengeTitle = challengeTitle;
};

// ---- src/scenes/home.js ----
__modules[15] = function(exports) {
// 主页：玩家进入游戏看到的第一个画面。
// 布局自上而下：货币栏、正在自动打一局的标题区、开始按钮、四个功能入口、成就与排行榜。
// 标题区里的微缩对局用的是真实的规则层（Swing），只是手指由一段周期动作代替，让人一眼看懂玩法。

const { C, font, scaleOf, contentBox } = __require(16);
const { nightSky } = __require(17);
const { woodPanel, brassButton, woodButton, glassButton, arcText, chip, medallion, titleText, roundRect, fitText } = __require(19);
const { drawIcon, drawCustomHammerIcon } = __require(20);
const { drawSprite, drawBackdrop } = __require(21);
const { Particles } = __require(22);
const { BALL_BY_ID, BALL_EFFECT_INFO, FREE_AD_COINS, HERO_FORMS, HERO_SKINS, HERO_SKIN_BY_ID, DIFFICULTIES, DIFFICULTY_BY_ID, BALLS } = __require(7);
const { campPending, claimCamp } = __require(23);
const { codexUnclaimedCount } = __require(24);
const { Swing } = __require(25);
const { pendingChallenge } = __require(14);
const { dailyLeft } = __require(27);
const { drawSwing } = __require(28);

class Home {
  enter() {
    this.t = 0;
    this.press = null;
    this.note = null;
    this.particles = new Particles();
    this.trail = [];
    this.startDemo();
    const app = this.app;
    // 统一离线回流战报：按营地独立挂机时长判断（不受签到/买天赋刷新 lastSeen 影响）
    const campInfo = campPending(app.save, Date.now());
    const away = campInfo.seconds;
    if (away >= 1800 && campInfo.coins > 0) {
      this.note = {
        kind: 'camp', title: '营地巡逻战报',
        text: '你离开了 ' + Math.round(away / 60) + ' 分钟，营地攒下了补给',
        hint: '金币 +' + campInfo.coins + (campInfo.gems > 0 ? ' · 钻石 +' + campInfo.gems : '') + (campInfo.chests > 0 ? ' · 宝箱 ' + campInfo.chests : ''),
        t: 0,
      };
    }
    // 好友挑战：存档里有还没赢过的挑战时，弹一张横幅；之后标题区里留一行入口
    this.challenge = pendingChallenge(app.save);
    if (!this.note && this.challenge && !this.challenge.dismissed) this.note = this.challengeNote();
  }

  challengeNote() {
    const ch = this.challenge;
    return {
      kind: 'challenge', title: '好友向你发起挑战',
      text: (ch.name ? ch.name : '你的好友') + ' 撑到了第 ' + ch.wave + ' 波',
      hint: '同一局僵尸。挑战模式不用天赋和链锤', t: 0,
    };
  }

  // 接受挑战：用好友那一局的种子开局，超过他的波次就算赢
  startChallenge() {
    const app = this.app;
    const ch = this.challenge || pendingChallenge(app.save);
    if (!ch) return;
    app.sound.uiTap();
    app.vibrate('light');
    app.go('play', { mode: 'challenge', seed: ch.seed, target: ch.wave });
  }

  exit() { this.note = null; this.demo = null; }

  // 屏幕尺寸变了：标题区的大小跟着变，微缩对局按新的尺寸重开一局
  onResize() { this.startDemo(); }

  layout() {
    const w = this.app.w, h = this.app.h;
    const s = scaleOf(w, h);
    const top = this.app.safeTop;
    const bottom = h - this.app.safeBottom;
    const cap = this.app.capsuleRight;
    const { side, cw } = contentBox(w, s);
    // 底部区域自下而上排列：底栏、五个入口、开始按钮、特色模式条、难度切换条
    const rowH = 44 * s;
    const rowY = bottom - rowH - 12 * s;
    const eH = 62 * s;
    const eY = rowY - eH - 12 * s;
    const startH = 56 * s;
    const startY = eY - startH - 16 * s;
    // 特色模式快捷条（首领讨伐 / 淘金狂潮）与主线难度切换条（普通 / 困难 / 炼狱）
    const modeH = 30 * s;
    const modeY = startY - modeH - 8 * s;
    const diffH = 28 * s;
    const diffY = modeY - diffH - 7 * s;
    // 配置了激励视频时，开始按钮右侧留一颗「看视频领金币」的小按钮
    const adShown = this.app.platform.hasRewardedAd();
    const adW = 78 * s;
    const btnW = adShown ? cw - adW - 10 * s : cw * 0.56;
    const startX = adShown ? side : (w - btnW) / 2;
    const mGap = 6 * s, mW = (cw - mGap * 2) / 3;
    const modePills = [
      { id: 'bossrush', label: '首领讨伐', color: '#ff6b5e', x: side, y: modeY, w: mW, h: modeH },
      { id: 'goldrush', label: '淘金狂潮', color: '#ffe27a', x: side + mW + mGap, y: modeY, w: mW, h: modeH },
      { id: 'camp', label: '营地挂机', color: '#6fd66b', x: side + (mW + mGap) * 2, y: modeY, w: mW, h: modeH },
    ];
    const dGap = 6 * s, dW = (cw - dGap * 2) / 3;
    const diffPills = DIFFICULTIES.map((df, i) => ({
      ...df, x: side + i * (dW + dGap), y: diffY, w: dW, h: diffH,
    }));
    const entries = [
      { id: 'talents', label: '天赋', icon: 'up' },
      { id: 'balls', label: '武器', icon: 'ball' },
      { id: 'quests', label: '任务', icon: 'scroll' },
      { id: 'checkin', label: '签到', icon: 'calendar' },
      { id: 'daily', label: '每日挑战', icon: 'bolt' },
    ];
    const eGap = 8 * s;
    const eW = (cw - eGap * 4) / 5;
    const rect = entries.map((e, i) => ({ ...e, x: side + i * (eW + eGap), y: eY, w: eW, h: eH }));
    // 标题区填满顶栏与难度条之间的空间
    const heroY = top + 52 * s + 8;
    const heroH = Math.max(180 * s, diffY - heroY - 10 * s);
    return {
      s, side, cw, top, bottom, cap, heroY, heroH, startH, startY, btnW,
      start: { x: startX, y: startY, w: btnW, h: startH },
      freeAd: adShown ? { x: startX + btnW + 10 * s, y: startY, w: adW, h: startH } : null,
      modePills,
      diffPills,
      entries: rect,
      // 标题区里「好友挑战」那一行的可点范围（只在有未完成的挑战时用）
      challenge: { x: side + cw * 0.18, y: heroY + heroH * 0.2 + 38 * s, w: cw * 0.64, h: 28 * s },
      achievements: { x: side, y: rowY, w: (cw - 16 * s) / 3, h: rowH },
      codex: { x: side + (cw - 16 * s) / 3 + 8 * s, y: rowY, w: (cw - 16 * s) / 3, h: rowH },
      board: { x: side + ((cw - 16 * s) / 3 + 8 * s) * 2, y: rowY, w: (cw - 16 * s) / 3, h: rowH },
      settings: { x: cap > 0 ? w - cap - 44 * s : side + cw - 40 * s, y: top + 8, w: 40 * s, h: 40 * s },
    };
  }

  update(dt) {
    this.t += dt;
    if (this.note) this.note.t += dt;
    // 标题区铺着主视觉插画时，底下的那局演示不用再跑
    if (!(this.app.assets && this.app.assets.get('home_poster'))) this.updateDemo(dt);
  }

  // 标题区里的微缩对局：用真实的规则层打一局，不写入存档，也不出声
  startDemo() {
    const L = this.layout();
    const m = 8 * L.s;
    this.demo = {
      field: { left: L.side + m, right: this.app.w - L.side - m, top: L.heroY + m, bottom: L.heroY + L.heroH - m },
      t: 0,
    };
    this.demo.game = new Swing({ seed: 7, field: this.demo.field, talents: {}, mods: { atk: 0.6, crit: 0.3 }, demo: true });
    this.particles.clear();
    this.trail.length = 0;
  }

  // 手指沿一个压扁的圆不停转圈，链锤就一直绕着支点甩
  updateDemo(dt) {
    const d = this.demo;
    if (!d) return;
    const g = d.game;
    d.t += dt;
    // 升级与僵尸王选择：直接点掉，保证它一直打下去
    if (g.state === 'levelup') { g.pickRelic(g.choices[0].id); g.events.length = 0; }
    if (g.state === 'bossChoice') { g.pickBossRelic(g.choices[0]); g.events.length = 0; }
    if (g.state === 'over') { this.startDemo(); return; }
    const f = d.field;
    // 标题区顶部的 40% 留给标题文字，底部的 56 像素留给当前链锤：对局只在中间这一段里活动
    const room = this.demoRoom();
    const a = d.t * 9.6;
    g.holding = true;
    g.target.x = room.cx + Math.cos(a) * room.rx;
    g.target.y = room.cy + Math.sin(a) * room.ry;
    g.update(dt);
    // 规则层的事件在这里只用来出粒子
    for (const e of g.events) {
      if (e.type === 'boom') {
        const col = 'hsl(' + e.hue + ',90%,66%)';
        this.particles.ring(e.x, e.y, col, 34, 0.3);
        this.particles.burst(e.x, e.y, { count: 7, colors: [col, '#ffffff', '#ffd27a'], speed: 150, size: 3, life: 0.4, gravity: 120 });
      }
    }
    g.events.length = 0;
    this.particles.update(dt);
    this.trail.push({ x: g.core.x, y: g.core.y });
    if (this.trail.length > 14) this.trail.shift();
  }

  // 微缩对局可以活动的范围（手指转圈的椭圆）
  demoRoom() {
    const d = this.demo;
    const s = this.layout().s;
    const f = d.field;
    const top = f.top + (f.bottom - f.top) * 0.4;
    const bottom = f.bottom - 60 * s;
    return { cx: (f.left + f.right) / 2, cy: (top + bottom) / 2, rx: (f.right - f.left) * 0.3, ry: Math.max(10, (bottom - top) / 2) };
  }

  hit(r, x, y) { return r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h; }

  // 好友挑战横幅上的两颗按钮
  noteButtons() {
    const L = this.layout();
    const s = L.s;
    const bw = L.cw * 0.82 - 40 * s, bx = (this.app.w - bw) / 2;
    const by = (this.app.h - 252 * s) / 2;
    return {
      accept: { x: bx, y: by + 132 * s, w: bw, h: 46 * s },
      later: { x: bx, y: by + 188 * s, w: bw, h: 38 * s },
    };
  }

  onPress(x, y) {
    const L = this.layout();
    this.press = null;
    this.notePress = null;
    if (this.note) {
      if (this.note.kind === 'challenge' || this.note.kind === 'camp') {
        const b = this.noteButtons();
        if (this.hit(b.accept, x, y)) this.notePress = 'accept';
        else if (this.hit(b.later, x, y)) this.notePress = 'later';
      }
      return;
    }
    if (this.hit(L.start, x, y)) this.press = 'start';
    else if (this.hit(L.freeAd, x, y)) this.press = 'freead';
    else if (this.hit(L.settings, x, y)) this.press = 'settings';
    else if (this.hit(L.achievements, x, y)) this.press = 'achievements';
    else if (this.hit(L.codex, x, y)) this.press = 'codex';
    else if (this.hit(L.board, x, y)) this.press = 'board';
    else if (this.challenge && this.hit(L.challenge, x, y)) this.press = 'challenge';
    else {
      for (const d of L.diffPills) if (this.hit(d, x, y)) { this.press = 'diff:' + d.id; return; }
      for (const m of L.modePills) if (this.hit(m, x, y)) { this.press = 'mode:' + m.id; return; }
      for (const e of L.entries) if (this.hit(e, x, y)) this.press = e.id;
    }
  }

  onRelease(x, y) {
    const L = this.layout();
    const p = this.press;
    this.press = null;
    if (this.note) {
      const np = this.notePress;
      this.notePress = null;
      const app = this.app;
      if (this.note.kind === 'camp') {
        const b = this.noteButtons();
        if (np === 'accept' && this.hit(b.accept, x, y)) {
          this.note = null;
          app.sound.uiTap();
          app.go('camp');
        } else if (np === 'later' && this.hit(b.later, x, y)) {
          claimCamp(app.save, Date.now(), 1);
          app.sound.coin();
          this.note = this.challenge && !this.challenge.dismissed ? this.challengeNote() : null;
        }
      } else if (this.note.kind === 'challenge') {
        const b = this.noteButtons();
        if (np === 'accept' && this.hit(b.accept, x, y)) { this.note = null; this.startChallenge(); }
        else if (np === 'later' && this.hit(b.later, x, y)) {
          // 以后再说：横幅不再弹，但标题区里留着入口
          if (this.challenge) { this.challenge.dismissed = true; app.save.mark(); app.save.save(); }
          app.sound.uiBack();
          this.note = null;
        }
      } else {
        // 普通提示点一下就关；关掉之后如果还有好友挑战，接着弹
        this.note = this.challenge && !this.challenge.dismissed ? this.challengeNote() : null;
      }
      return;
    }
    if (!p) return;
    let target = null;
    if (p === 'settings') target = L.settings;
    else if (p === 'start') target = L.start;
    else if (p === 'freead') target = L.freeAd;
    else if (p === 'achievements') target = L.achievements;
    else if (p === 'codex') target = L.codex;
    else if (p === 'board') target = L.board;
    else if (p === 'challenge') target = L.challenge;
    else if (p.indexOf('diff:') === 0) target = L.diffPills.find(o => o.id === p.slice(5));
    else if (p.indexOf('mode:') === 0) target = L.modePills.find(o => o.id === p.slice(5));
    else target = L.entries.find(e => e.id === p);
    if (!this.hit(target, x, y)) return;
    const app = this.app;
    if (p.indexOf('diff:') === 0) {
      const id = p.slice(5);
      if (app.meta.isDiffUnlocked(id)) {
        app.sound.uiTap();
        app.meta.selectDiff(id);
      } else {
        app.sound.uiBack();
        const req = DIFFICULTY_BY_ID[id].unlockReq;
        const reqName = req ? DIFFICULTY_BY_ID[req].name : '';
        this.note = { kind: 'info', title: '难度未解锁', text: '通关「' + reqName + '」第 15 波后解锁「' + DIFFICULTY_BY_ID[id].name + '」', amount: null, t: 0 };
      }
      return;
    }
    if (p.indexOf('mode:') === 0) {
      app.sound.uiTap();
      app.vibrate('light');
      app.go(p === 'mode:camp' ? 'camp' : 'modes');
      return;
    }
    app.sound.uiTap();
    app.vibrate('light');
    if (p === 'start') {
      const diff = app.save.data.selectedDiff && app.meta.isDiffUnlocked(app.save.data.selectedDiff) ? app.save.data.selectedDiff : 'normal';
      app.go('play', { mode: 'normal', difficulty: diff });
    }
    else if (p === 'freead') this.claimFreeAd();
    else if (p === 'challenge') this.startChallenge();
    else app.go(p);
  }

  // 每日免费金币：看完激励视频才发奖，一天一次
  claimFreeAd() {
    const app = this.app;
    if (!app.platform.hasRewardedAd()) return;
    if (!app.meta.freeAdReady()) {
      this.note = { kind: 'freead', title: '今天已经领过了', text: '明天再来，链锤每天都能搜刮一次金币', amount: null, t: 0 };
      app.sound.uiBack();
      return;
    }
    app.sound.uiTap();
    app.platform.showRewardedAd().then(ok => {
      // 等广告期间玩家可能已经离开主页
      if (this.app.currentName !== 'home') return;
      if (!ok) {
        this.note = { kind: 'freead', title: '视频没有看完', text: '看完整段视频才能领取 ' + FREE_AD_COINS + ' 金币', amount: null, t: 0 };
        return;
      }
      const got = app.meta.claimFreeAd();
      app.sound.coin();
      this.note = { kind: 'freead', title: '免费金币', text: '看完了视频，搜刮到', amount: got, t: 0 };
    });
  }

  draw(ctx) {
    const app = this.app;
    const L = this.layout();
    const { s, side } = L;
    const w = app.w, h = app.h;
    // 背景：主页背景图（压暗一层，界面才看得清）；没有图时和对局是同一片夜空
    if (!drawBackdrop(ctx, app.assets, 'bg_menu', w, h, 'rgba(8,10,30,0.5)')) nightSky(ctx, w, h, this.t);

    // ---- 顶栏：货币 ----
    const d = app.save.data;
    const barY = L.top + 10 * s;
    const barH = 34 * s;
    const coinW = chip(ctx, side, barY, barH, 'coin', this.chipLabel(d.coins), s);
    // 宝石栏紧跟在金币后面，按文字自然宽度收缩；空间不够时再压缩，并给设置按钮让位
    const gemX = side + coinW + 8 * s;
    ctx.font = font(15 * s, 800);
    const gemNatural = barH + 8 * s + ctx.measureText(this.chipLabel(d.gems)).width;
    const gemMax = Math.max(62 * s, L.settings.x - 8 * s - gemX);
    chip(ctx, gemX, barY, barH, 'gem', this.chipLabel(d.gems), s, Math.min(gemNatural, gemMax));

    // ---- 标题区：一小局正在进行的对局 ----
    this.hero(ctx, L);

    // ---- 难度切换条 & 特色模式快捷条 ----
    const selDiff = app.save.data.selectedDiff && app.meta.isDiffUnlocked(app.save.data.selectedDiff) ? app.save.data.selectedDiff : 'normal';
    for (const df of L.diffPills) {
      const unlocked = app.meta.isDiffUnlocked(df.id);
      const active = selDiff === df.id;
      ctx.save();
      ctx.fillStyle = active ? df.color + '30' : 'rgba(10,14,40,0.72)';
      roundRect(ctx, df.x, df.y, df.w, df.h, 8 * s); ctx.fill();
      ctx.strokeStyle = active ? df.color : unlocked ? 'rgba(201,150,46,0.35)' : 'rgba(140,145,175,0.28)';
      ctx.lineWidth = active ? 1.8 : 1;
      roundRect(ctx, df.x, df.y, df.w, df.h, 8 * s); ctx.stroke();
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = active ? df.color : unlocked ? C.creamDim : 'rgba(170,175,200,0.55)';
      ctx.font = font(11.5 * s, active ? 900 : 700);
      const label = unlocked ? (df.name + (df.coinMult > 1 ? ' ×' + df.coinMult : '')) : df.name;
      if (unlocked) {
        ctx.fillText(label, df.x + df.w / 2, df.y + df.h / 2 + 0.5);
      } else {
        ctx.fillText(label, df.x + df.w / 2 - 7 * s, df.y + df.h / 2 + 0.5);
        drawIcon(ctx, 'lock', df.x + df.w / 2 + ctx.measureText(label).width / 2 + 4 * s, df.y + df.h / 2, 6 * s, 'rgba(170,175,200,0.65)');
      }
      ctx.restore();
    }
    const campInfo = campPending(app.save, Date.now());
    for (const mp of L.modePills) {
      const isCamp = mp.id === 'camp';
      const left = isCamp ? (campInfo.chests > 0 ? campInfo.chests : campInfo.coins) : app.meta.modeTriesLeft(mp.id, Date.now());
      const badgeHot = isCamp ? campInfo.ready : left > 0;
      const badgeTxt = isCamp
        ? (campInfo.chests > 0 ? campInfo.chests + '箱' : campInfo.coins > 0 ? '+' + (campInfo.coins >= 1000 ? (campInfo.coins / 1000).toFixed(1) + 'k' : campInfo.coins) : '挂机')
        : (left + '次');
      ctx.save();
      ctx.fillStyle = this.press === 'mode:' + mp.id ? 'rgba(30,36,82,0.92)' : 'rgba(14,18,52,0.84)';
      roundRect(ctx, mp.x, mp.y, mp.w, mp.h, 9 * s); ctx.fill();
      ctx.strokeStyle = mp.color + (badgeHot ? 'cc' : '77'); ctx.lineWidth = badgeHot ? 1.4 : 1.0;
      roundRect(ctx, mp.x, mp.y, mp.w, mp.h, 9 * s); ctx.stroke();
      drawIcon(ctx, isCamp ? 'camp' : mp.id === 'bossrush' ? 'trophy' : 'coin', mp.x + 12 * s, mp.y + mp.h / 2, 6 * s, mp.color);
      ctx.font = font(9.5 * s, 800);
      const badgeW = ctx.measureText(badgeTxt).width;
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fff5dc';
      ctx.font = font(fitText(ctx, mp.label, Math.max(24 * s, mp.w - 30 * s - badgeW), 10.5, 800, s), 800, s);
      ctx.fillText(mp.label, mp.x + 21 * s, mp.y + mp.h / 2 + 0.5);
      ctx.textAlign = 'right';
      ctx.fillStyle = badgeHot ? '#6fd66b' : C.creamDim;
      ctx.font = font(9.5 * s, 800);
      ctx.fillText(badgeTxt, mp.x + mp.w - 6 * s, mp.y + mp.h / 2 + 0.5);
      if (badgeHot) {
        const k = 0.55 + Math.sin(this.t * 5) * 0.45;
        ctx.fillStyle = 'rgba(255,90,78,' + (0.5 + k * 0.5).toFixed(2) + ')';
        ctx.beginPath(); ctx.arc(mp.x + mp.w - 4 * s, mp.y + 4 * s, 3.2 * s, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }

    // ---- 开始按钮 ----
    brassButton(ctx, L.start.x, L.start.y, L.start.w, L.start.h, '开始游戏', this.press === 'start' ? 1 : 0, { size: 24 * s });
    if (L.freeAd) this.freeAdButton(ctx, L.freeAd);

    // ---- 四个入口 ----
    for (const e of L.entries) this.entry(ctx, e, this.press === e.id);

    // ---- 底部一行：成就 / 末日图鉴 / 排行榜 ----
    if (L.achievements.h > 30) {
      const drawFoot = (rect, id, icon, label, badge, countTxt) => {
        ctx.save();
        ctx.globalAlpha = this.press === id ? 0.7 : 1;
        woodPanel(ctx, rect.x, rect.y, rect.w, rect.h, { radius: 12 * s, shadow: false });
        medallion(ctx, rect.x + 19 * s, rect.y + rect.h / 2, 12 * s, 'rgba(201,150,46,0.7)');
        drawIcon(ctx, icon, rect.x + 19 * s, rect.y + rect.h / 2, 7.2 * s, C.brassLight);
        ctx.fillStyle = C.cream;
        ctx.font = font(fitText(ctx, label, rect.w - (countTxt ? 58 : 38) * s, 13, 800, s), 800, s);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, rect.x + 35 * s, rect.y + rect.h / 2 + 0.5);
        if (countTxt) {
          ctx.fillStyle = C.creamDim;
          ctx.font = font(10 * s, 600);
          ctx.textAlign = 'right';
          ctx.fillText(countTxt, rect.x + rect.w - 8 * s, rect.y + rect.h / 2 + 0.5);
        }
        if (badge) {
          const k = 0.55 + Math.sin(this.t * 5) * 0.45;
          ctx.fillStyle = 'rgba(255,90,78,' + (0.5 + k * 0.5).toFixed(2) + ')';
          ctx.beginPath(); ctx.arc(rect.x + rect.w - 7 * s, rect.y + 7 * s, 3.6 * s, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
      };
      const list = app.meta.achievementList();
      drawFoot(L.achievements, 'achievements', 'trophy', '成就', false, list.filter(x => x.done).length + '/' + list.length);
      const codexReady = codexUnclaimedCount(app.save.data);
      drawFoot(L.codex, 'codex', 'book', '图鉴', codexReady > 0, codexReady > 0 ? '+' + codexReady : '');
      drawFoot(L.board, 'board', 'star', '排行', false, '');
    }

    // ---- 设置按钮 ----
    const g = L.settings;
    glassButton(ctx, g.x, g.y, g.w, g.h, this.press === 'settings', 'gear', C.brassLight, s);

    // ---- 离线奖励弹层 ----
    if (this.note) this.noteBox(ctx, L);
  }

  // 货币数字太长时用「万」缩写
  chipLabel(value) {
    return value >= 100000 ? (value / 10000).toFixed(1) + '万' : String(value);
  }

  // 开始按钮旁边的「看视频领金币」小按钮
  freeAdButton(ctx, r) {
    const s = scaleOf(this.app.w, this.app.h);
    const ready = this.app.meta.freeAdReady();
    woodButton(ctx, r.x, r.y, r.w, r.h, '', this.press === 'freead' ? 1 : 0);
    ctx.save();
    if (!ready) ctx.globalAlpha = 0.4;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    drawIcon(ctx, 'play', r.x + 16 * s, r.y + 21 * s, 6 * s, C.brassLight);
    ctx.fillStyle = C.brassLight;
    ctx.font = font(16 * s, 900);
    ctx.fillText('+' + FREE_AD_COINS, r.x + 27 * s, r.y + 22 * s);
    ctx.fillStyle = 'rgba(217,195,155,0.85)';
    ctx.font = font(10 * s, 700);
    ctx.fillText('看视频', r.x + 15 * s, r.y + 41 * s);
    ctx.restore();
    // 今天还没领：角上一个呼吸的小红点
    if (ready) {
      const k = 0.55 + Math.sin(this.t * 5) * 0.45;
      ctx.fillStyle = 'rgba(255,90,78,' + (0.5 + k * 0.5).toFixed(2) + ')';
      ctx.beginPath(); ctx.arc(r.x + r.w - 7 * s, r.y + 8 * s, 4 * s, 0, Math.PI * 2); ctx.fill();
    }
  }

  hasEntryBadge(id) {
    if (id === 'daily') return dailyLeft(this.app.save, Date.now()) > 0;
    if (id === 'checkin') return !this.app.meta.checkinState().todayDone;
    if (id === 'quests') {
      return this.app.meta.todayQuests().some(q => q.done && !q.claimed)
        || this.app.meta.activityState(Date.now()).chests.some(c => c.ready);
    }
    if (id === 'balls') {
      const d = this.app.save.data;
      const canBuy = BALLS.some(b => !this.app.meta.ownBall(b.id) && d.coins >= b.cost && (!b.costGems || d.gems >= b.costGems));
      const canStar = d.balls.some(bid => {
        const c = this.app.meta.ballStarCost && this.app.meta.ballStarCost(bid);
        return c && d.coins >= c.coins && (d.ore || 0) >= c.ore;
      });
      const canLv = this.app.meta.ballLevelCost && (() => {
        const c = this.app.meta.ballLevelCost(d.ball);
        return c != null && d.coins >= c;
      })();
      const canHero = HERO_SKINS.some(h => this.app.meta.ownHero && !this.app.meta.ownHero(h.id) && d.coins >= h.cost && (!h.costGems || d.gems >= h.costGems));
      return canBuy || canLv || canStar || canHero;
    }
    return false;
  }

  entry(ctx, e, pressed) {
    const s = scaleOf(this.app.w, this.app.h);
    const oy = pressed ? 2 : 0;
    woodPanel(ctx, e.x, e.y + oy, e.w, e.h, { radius: 14 * s, shadow: false, top: pressed ? '#1c2256' : '#2f3878', bottom: pressed ? '#0f1334' : '#161b48' });
    // 图标坐在黄铜圈里
    medallion(ctx, e.x + e.w / 2, e.y + oy + 23 * s, 15 * s, 'rgba(201,150,46,0.75)');
    drawIcon(ctx, e.icon, e.x + e.w / 2, e.y + oy + 23 * s, 10 * s, e.icon === 'ball' ? BALL_BY_ID[this.app.save.data.ball].core : C.brassLight);
    ctx.fillStyle = C.cream;
    // 五个入口并排时「每日挑战」四个字在小屏上放不下：按宽度缩小字号
    ctx.font = font(fitText(ctx, e.label, e.w - 8 * s, 13, 700, s), 700, s);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(e.label, e.x + e.w / 2, e.y + oy + 49 * s);
    // 有可领奖励或剩余挑战次数：角上一个呼吸的小红点
    if (this.hasEntryBadge(e.id)) {
      const k = 0.55 + Math.sin(this.t * 5) * 0.45;
      ctx.fillStyle = 'rgba(255,90,78,' + (0.5 + k * 0.5).toFixed(2) + ')';
      ctx.beginPath(); ctx.arc(e.x + e.w - 9 * s, e.y + oy + 9 * s, 4 * s, 0, Math.PI * 2); ctx.fill();
    }
  }

  // 标题区：一小局真实的对局。链锤一直绕着支点甩，僵尸从四周涌来，被扫爆后炸成金币
  hero(ctx, L) {
    const poster = this.app.assets ? this.app.assets.get('home_poster') : null;
    if (poster) this.posterBackdrop(ctx, L, poster);
    else if (this.demo) this.demoBackdrop(ctx, L);
    else return;
    this.heroText(ctx, L);
  }

  // 标题区的底：主视觉插画铺满整块（等比放大到填满，多的部分裁掉），再压一层暗角，文字才看得清。
  // 画面缓慢推近，像在呼吸
  posterBackdrop(ctx, L, img) {
    const { heroY: y, heroH: hh, side: x, cw: w, s } = L;
    ctx.save();
    roundRect(ctx, x, y, w, hh, 22 * s);
    ctx.clip();
    const k = Math.max(w / img.width, hh / img.height) * (1.04 + Math.sin(this.t * 0.6) * 0.02);
    const dw = img.width * k, dh = img.height * k;
    ctx.drawImage(img, x + (w - dw) / 2, y + (hh - dh) / 2, dw, dh);
    const veil = (y0, y1, c0, c1) => {
      const g = ctx.createLinearGradient(0, y0, 0, y1);
      g.addColorStop(0, c0); g.addColorStop(1, c1);
      ctx.fillStyle = g;
      ctx.fillRect(x, y0, w, y1 - y0);
    };
    veil(y, y + hh * 0.46, 'rgba(10,13,40,0.9)', 'rgba(10,13,40,0)');
    veil(y + hh - 100 * s, y + hh, 'rgba(8,10,32,0)', 'rgba(8,10,32,0.95)');
    ctx.restore();
    // 黄铜边框
    ctx.strokeStyle = C.brass;
    ctx.lineWidth = 3;
    roundRect(ctx, x, y, w, hh, 22 * s);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,240,200,0.25)';
    ctx.lineWidth = 1;
    roundRect(ctx, x + 4 * s, y + 4 * s, w - 8 * s, hh - 8 * s, 18 * s);
    ctx.stroke();
  }

  // 标题区的底：一小局真实的对局。链锤一直绕着支点甩，僵尸从四周涌来，被扫爆后炸成金币。
  // 主视觉插画还没加载好（或没有）时用它
  demoBackdrop(ctx, L) {
    const d = this.demo;
    const { heroY: y, heroH: hh, side: x, cw: w, s } = L;
    // 底板：一块悬浮在夜空里的深蓝玻璃
    woodPanel(ctx, x, y, w, hh, { radius: 22 * s, top: '#1a2050', bottom: '#0d1130' });
    // 借用对局的绘制：拖尾、僵尸、链条、链锤、爆炸。只画在这一块里
    // 对局只画在标题下方这一段里，再向下渐隐：链锤和爆炸不会压到标题文字
    const playTop = y + hh * 0.33;
    const fadeH = 34 * s;
    ctx.save();
    roundRect(ctx, x, y, w, hh, 22 * s);
    ctx.clip();
    const view = { app: this.app, game: d.game, t: this.t, shake: 0, trail: this.trail, particles: this.particles, clearBg: true, noHud: true };
    drawSwing(ctx, view);
    ctx.restore();
    const veil = (y0, y1, c0, c1) => {
      const g = ctx.createLinearGradient(0, y0, 0, y1);
      g.addColorStop(0, c0); g.addColorStop(1, c1);
      ctx.fillStyle = g;
      ctx.fillRect(x, y0, w, y1 - y0);
    };
    veil(y, playTop, 'rgba(18,24,66,1)', 'rgba(18,24,66,1)');
    veil(playTop, playTop + fadeH, 'rgba(18,24,66,1)', 'rgba(18,24,66,0)');
    veil(y + hh - 72 * s, y + hh, 'rgba(13,17,48,0)', 'rgba(13,17,48,0.96)');
  }

  // 标题区上的文字：标题、副标题、纪录或好友挑战、当前装备的链锤
  heroText(ctx, L) {
    const { heroY: y, heroH: hh, side: x, cw: w, s } = L;
    // 标题
    const ty = y + hh * 0.2;
    arcText(ctx, '向僵尸抡锤', x + w / 2, ty, 38 * s);
    // 副标题
    ctx.fillStyle = C.creamDim;
    ctx.font = font(13 * s, 500);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('抡起链锤，把涌来的僵尸扫成金币雨', x + w / 2, ty + 30 * s);
    // 这一行：有还没赢过的好友挑战时显示挑战入口，否则显示最高纪录
    if (this.challenge) {
      ctx.fillStyle = 'rgba(255,154,138,' + (0.85 + Math.sin(this.t * 3) * 0.15).toFixed(2) + ')';
      ctx.font = font(14 * s, 800);
      ctx.fillText('好友挑战：超过第 ' + this.challenge.wave + ' 波 ›', x + w / 2, ty + 52 * s);
    } else {
      const best = this.app.save.data.bestWave;
      ctx.fillStyle = 'rgba(255,243,214,' + (0.8 + Math.sin(this.t * 2) * 0.12).toFixed(2) + ')';
      ctx.font = font(14 * s, 700);
      ctx.fillText(best > 0 ? '最高纪录 第 ' + best + ' 波' : '第一局，看看你能撑到第几波', x + w / 2, ty + 52 * s);
    }
    // 当前主角角色 / 起始进化形态（受局外「血脉」天赋影响）
    const hSkin = this.app.save.data.heroSkin && this.app.save.data.heroSkin !== 'classic' ? HERO_SKIN_BY_ID[this.app.save.data.heroSkin] : null;
    const evolveLv = (this.app.save.data.talents && this.app.save.data.talents.evolve) || 0;
    const startStage = Math.min(HERO_FORMS.length - 1, Math.floor(evolveLv / 3));
    const form = HERO_FORMS[startStage] || HERO_FORMS[0];
    const fLabel = hSkin ? ('当前角色：' + hSkin.name + '（' + hSkin.tag + '）') : ('起始形态：' + form.name + (startStage > 0 ? ' (★' + startStage + ')' : ''));
    const fCol = hSkin ? hSkin.color : form.color;
    ctx.font = font(10.5 * s, 800);
    const ftw = ctx.measureText(fLabel).width + 18 * s;
    const ftx = x + (w - ftw) / 2, fty = ty + 73 * s;
    ctx.fillStyle = 'rgba(8,10,32,0.72)';
    roundRect(ctx, ftx, fty - 10 * s, ftw, 20 * s, 10 * s); ctx.fill();
    ctx.strokeStyle = fCol + 'bb'; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = fCol;
    ctx.textAlign = 'center';
    ctx.fillText(fLabel, x + w / 2, fty + 0.5);
    // 底部：当前装备的链锤和它的被动
    const ball = BALL_BY_ID[this.app.save.data.ball] || BALL_BY_ID.amber;
    const by = y + hh - 22 * s;
    const boxW = Math.min(w - 32 * s, 250 * s), boxH = 34 * s;
    const bx = x + w / 2 - boxW / 2;
    ctx.fillStyle = 'rgba(8,10,32,0.78)';
    roundRect(ctx, bx, by - boxH / 2, boxW, boxH, boxH / 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(243,207,109,0.45)';
    ctx.lineWidth = 1;
    ctx.stroke();
    const iconKey = ball.weaponType && ball.weaponType !== 'flail' ? ('weapon_' + ball.id) : ('hammer_' + ball.id);
    if (!drawSprite(ctx, this.app.assets, iconKey, bx + 20 * s, by, 26 * s)) {
      if (!drawCustomHammerIcon(ctx, ball, bx + 20 * s, by, 10.5 * s, this.t)) {
        drawIcon(ctx, 'ball', bx + 20 * s, by, 12 * s, ball.core);
      }
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = C.cream;
    ctx.font = font(13 * s, 800);
    ctx.fillText(ball.name, bx + 38 * s, by + 1);
    const eff = BALL_EFFECT_INFO[ball.effect || 'none'];
    const nameW = ctx.measureText(ball.name).width;
    let rightStart = bx + 38 * s + nameW + 6 * s;
    if (eff) {
      ctx.font = font(9.5 * s, 800);
      const tw = ctx.measureText(eff.tag).width + 10 * s;
      ctx.fillStyle = eff.color + '26';
      roundRect(ctx, rightStart, by - 7.5 * s, tw, 15 * s, 7.5 * s); ctx.fill();
      ctx.strokeStyle = eff.color; ctx.lineWidth = 0.9; ctx.stroke();
      ctx.fillStyle = eff.color; ctx.textAlign = 'center';
      ctx.fillText(eff.tag, rightStart + tw / 2, by + 0.5);
      rightStart += tw + 6 * s;
    }
    // 被动说明太长时缩小字号，保证完整显示
    ctx.fillStyle = C.creamDim;
    const maxW = Math.max(40 * s, (bx + boxW - 14 * s) - rightStart - 4 * s);
    let size = 10.5 * s;
    ctx.font = font(size, 400);
    while (ctx.measureText(ball.passive).width > maxW && size > 8 * s) { size -= 0.5 * s; ctx.font = font(size, 400); }
    ctx.textAlign = 'right';
    ctx.fillText(ball.passive, bx + boxW - 14 * s, by + 1);
  }

  // 离线奖励提示 / 好友挑战横幅
  noteBox(ctx, L) {
    const w = this.app.w, h = this.app.h, s = L.s;
    const isCh = this.note.kind === 'challenge';
    const isCamp = this.note.kind === 'camp';
    const twoBtn = isCh || isCamp;
    ctx.fillStyle = 'rgba(2,3,12,0.66)';
    ctx.fillRect(0, 0, w, h);
    const bw = L.cw * 0.82, bh = (twoBtn ? 252 : 176) * s;
    const bx = (w - bw) / 2, by = (h - bh) / 2;
    woodPanel(ctx, bx, by, bw, bh, { rivets: true });
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    titleText(ctx, this.note.title, w / 2, by + 36 * s, 22 * s);
    ctx.fillStyle = C.cream;
    // 文字太长时缩小字号，保证完整显示
    ctx.font = font(fitText(ctx, this.note.text, bw - 28 * s, 15, 400, s), 400, s);
    ctx.fillText(this.note.text, w / 2, by + (twoBtn ? 80 : 76) * s);
    if (twoBtn) {
      ctx.fillStyle = isCamp ? '#ffe27a' : C.creamDim;
      ctx.font = font(fitText(ctx, this.note.hint, bw - 28 * s, 13, isCamp ? 800 : 400, s), isCamp ? 800 : 400, s);
      ctx.fillText(this.note.hint, w / 2, by + 106 * s);
      const b = this.noteButtons();
      brassButton(ctx, b.accept.x, b.accept.y, b.accept.w, b.accept.h, isCamp ? '前往双倍领取' : '接受挑战', this.notePress === 'accept' ? 1 : 0, { size: 17 * s });
      woodButton(ctx, b.later.x, b.later.y, b.later.w, b.later.h, isCamp ? '直接领取' : '以后再说', this.notePress === 'later' ? 1 : 0, { size: 14 * s });
      return;
    }
    if (this.note.amount != null) {
      drawIcon(ctx, 'coin', w / 2 - 28 * s, by + 112 * s, 13 * s);
      ctx.fillStyle = C.brassLight;
      ctx.font = font(28 * s, 900);
      ctx.textAlign = 'left';
      ctx.fillText('+' + this.note.amount, w / 2 - 6 * s, by + 112 * s);
    }
    ctx.fillStyle = C.creamDim;
    ctx.font = font(13 * s, 400);
    ctx.textAlign = 'center';
    ctx.fillText(this.note.amount != null ? '点击任意位置收下' : '点击任意位置关闭', w / 2, by + bh - 24 * s);
  }
}

exports.Home = Home;
};

// ---- src/ui/theme.js ----
__modules[16] = function(exports) {
// 设计令牌：所有颜色、字号、圆角都从这里取。依据 _research/ui-design.md。

const C = {
  // 夜空：主页、列表页和对局共用。菜单页原来的深棕色木板是早期弹珠玩法留下的，已经不用了
  skyTop: '#0b1026',
  skyMid: '#151a3a',
  skyBottom: '#2a1c30',
  panel: '#252d66',
  panelDark: '#12173c',
  panelDeep: '#0b0f2a',
  panelEdge: '#3d4a9c',
  woodDark: '#2b1a10',
  wood: '#4a2c18',
  woodLight: '#7a4a26',
  brass: '#c9962e',
  brassLight: '#f3cf6d',
  brassDark: '#7a5512',
  cream: '#fff3d6',
  creamDim: '#d9c39b',
  felt: '#14202a',
  glass: '#1d3340',
  ink: '#120c08',
  hpGreen: '#6fd66b',
  critRed: '#ff5a4e',
  healRed: '#ff6b6b',
  gemBlue: '#5cc8ff',
  xpTeal: '#3fd0c9',
  rarity: { common: '#b9b3a6', rare: '#58b7ff', epic: '#c47bff', legendary: '#ffb03a' },
  rarityName: { common: '普通', rare: '稀有', epic: '史诗', legendary: '传奇' },
};

const FONT = '"PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';

// 以 375 宽为基准的缩放系数：字号与间距随屏宽等比变化；传入屏高时同时受限于高度，避免宽屏或矮屏裁切
function scaleOf(w, h) {
  const sw = Math.max(0.85, Math.min(1.25, w / 375));
  return typeof h === 'number' && h > 0 ? Math.min(sw, Math.max(0.65, h / 660)) : sw;
}

// 菜单页水平排版区域：手机端按屏宽留边距，宽屏桌面端限制最大宽度并居中
function contentBox(w, s) {
  const minSide = Math.max(12, w * 0.04);
  const maxW = 520 * (s || 1);
  if (w - minSide * 2 <= maxW) return { side: minSide, cw: w - minSide * 2 };
  return { side: (w - maxW) / 2, cw: maxW };
}
const font = (px, weight, s) => (weight || 400) + ' ' + Math.round(px * (s == null ? 1 : s)) + 'px ' + FONT;

const RADIUS = { button: 10, panel: 16, full: 999 };

const EASE_MS = { press: 80, release: 200, panelIn: 300 };

exports.scaleOf = scaleOf;
exports.contentBox = contentBox;
exports.C = C;
exports.FONT = FONT;
exports.font = font;
exports.RADIUS = RADIUS;
exports.EASE_MS = EASE_MS;
};

// ---- src/ui/backdrop.js ----
__modules[17] = function(exports) {
// 夜空背景：主页、各个列表页和对局共用同一片天，保证整个游戏看起来是一个整体。
// 渐变 + 星云 + 会闪烁的星点 + 四周压暗。星点的位置固定（按屏幕尺寸缓存），每帧只改变亮度。

const { C } = __require(16);
const { Rng } = __require(18);
const { TAU } = __require(3);

const fields = new Map();

// 某个屏幕尺寸下的星点。位置、亮度、闪烁节奏都由固定种子生成，刷新页面也不会变
function starField(w, h) {
  const key = Math.round(w) + 'x' + Math.round(h);
  if (fields.has(key)) return fields.get(key);
  const rng = new Rng(20240917);
  const n = Math.max(40, Math.min(170, Math.round(w * h / 3600)));
  const stars = [];
  for (let i = 0; i < n; i++) {
    const r = 0.6 + Math.pow(rng.next(), 2.4) * 1.6;
    const tint = rng.next();
    stars.push({
      x: rng.next(), y: rng.next() * 0.94,
      r,
      a: 0.3 + rng.next() * 0.6,
      sp: 0.5 + rng.next() * 2.4,
      ph: rng.next() * TAU,
      color: tint < 0.16 ? '#ffe6ad' : tint < 0.5 ? '#cfe2ff' : '#ffffff',
      big: r > 1.55,
    });
  }
  if (fields.size > 12) fields.clear();
  fields.set(key, stars);
  return stars;
}

// opts.nebula / opts.vignette 设为 false 可以关掉星云或四周压暗
function nightSky(ctx, w, h, t, opts) {
  const o = opts || {};
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, C.skyTop);
  g.addColorStop(0.55, C.skyMid);
  g.addColorStop(1, C.skyBottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  if (o.nebula !== false) {
    const nebula = (x, y, r, color) => {
      const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, color);
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rg;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    };
    nebula(w * 0.16, h * 0.2, h * 0.4, 'rgba(104,74,196,0.24)');
    nebula(w * 0.88, h * 0.48, h * 0.36, 'rgba(38,128,172,0.17)');
    nebula(w * 0.42, h * 0.88, h * 0.42, 'rgba(176,72,134,0.17)');
  }

  const stars = starField(w, h);
  for (const s of stars) {
    const tw = 0.62 + Math.sin(t * s.sp + s.ph) * 0.38;
    ctx.globalAlpha = s.a * tw;
    ctx.fillStyle = s.color;
    const x = s.x * w, y = s.y * h;
    if (s.big) {
      // 亮星画成带星芒的十字
      ctx.beginPath(); ctx.arc(x, y, s.r * 0.75, 0, TAU); ctx.fill();
      ctx.fillRect(x - s.r * 2.4, y - 0.4, s.r * 4.8, 0.8);
      ctx.fillRect(x - 0.4, y - s.r * 2.4, 0.8, s.r * 4.8);
    } else {
      ctx.fillRect(x - s.r / 2, y - s.r / 2, s.r, s.r);
    }
  }
  ctx.globalAlpha = 1;

  if (o.vignette !== false) {
    const v = ctx.createRadialGradient(w / 2, h * 0.45, Math.min(w, h) * 0.36, w / 2, h * 0.5, Math.max(w, h) * 0.78);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(2,3,12,0.58)');
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, w, h);
  }
}

exports.nightSky = nightSky;
};

// ---- src/core/rng.js ----
__modules[18] = function(exports) {
// 可复现的伪随机数（mulberry32）。种下同一个种子，就能重放同一局，测试与回放都依赖这一点。
class Rng {
  constructor(seed) {
    this.seed = (seed >>> 0) || 1;
    this.state = this.seed;
  }

  next() {
    let t = (this.state = (this.state + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  // [min, max) 的浮点数
  range(min, max) { return min + (max - min) * this.next(); }

  // [min, max] 的整数
  int(min, max) { return Math.floor(this.range(min, max + 1)); }

  chance(p) { return this.next() < p; }

  pick(list) { return list[Math.floor(this.next() * list.length)]; }

  // 按权重取一项：items 为 [{ weight, ... }] 或任意对象数组，weight 为取权重函数
  weighted(items, weightOf) {
    let total = 0;
    const get = weightOf || (it => it.weight || 1);
    for (const it of items) total += get(it);
    if (total <= 0) return items[0];
    let r = this.next() * total;
    for (const it of items) {
      r -= get(it);
      if (r <= 0) return it;
    }
    return items[items.length - 1];
  }

  shuffle(list) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      const tmp = list[i]; list[i] = list[j]; list[j] = tmp;
    }
    return list;
  }
}

exports.Rng = Rng;
};

// ---- src/ui/widgets.js ----
__modules[19] = function(exports) {
// 通用绘制组件：深蓝玻璃面板、黄铜按钮、玻璃弹珠、带描边的文字、货币栏、进度条。
// 全部用 Canvas 2D 代码绘制，不依赖任何图片素材。
//
// 整体风格是「深夜星空 + 黄铜」：面板是深蓝色的玻璃，描边和主按钮是黄铜色，
// 与对局里的夜空是同一套颜色。

const { C, font, RADIUS } = __require(16);
const { TAU, clamp, Ease } = __require(3);

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

// 圆角矩形裁剪
function clipRound(ctx, x, y, w, h, r) {
  roundRect(ctx, x, y, w, h, r);
  ctx.clip();
}

// 面板：深蓝玻璃 + 黄铜描边。
// 函数名还叫 woodPanel（早期是木纹面板），调用方不用改。
// opts: radius 圆角；shadow=false 不画投影；top / bottom 渐变色；stroke 指定纯色描边；
//       rim / rimBottom 描边渐变；rimWidth 描边粗细；rivets=true 四角加铆钉
function woodPanel(ctx, x, y, w, h, opts) {
  const o = opts || {};
  const r = o.radius == null ? RADIUS.panel : o.radius;
  ctx.save();
  if (o.shadow !== false) {
    ctx.shadowColor = 'rgba(2,4,16,0.62)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 6;
    ctx.fillStyle = 'rgba(2,4,16,0.6)';
    roundRect(ctx, x, y, w, h, r);
    ctx.fill();
    ctx.shadowColor = 'rgba(0,0,0,0)';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
  }
  // 玻璃底
  const g = ctx.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, o.top || C.panel);
  g.addColorStop(1, o.bottom || C.panelDark);
  ctx.fillStyle = g;
  roundRect(ctx, x, y, w, h, r);
  ctx.fill();
  ctx.save();
  clipRound(ctx, x, y, w, h, r);
  // 顶部柔光
  const sheenH = Math.min(h, 84);
  const sheen = ctx.createLinearGradient(x, y, x, y + sheenH);
  sheen.addColorStop(0, 'rgba(255,255,255,0.12)');
  sheen.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(x, y, w, sheenH);
  // 底部压暗
  const footH = Math.min(h, 26);
  const foot = ctx.createLinearGradient(x, y + h - footH, x, y + h);
  foot.addColorStop(0, 'rgba(4,6,22,0)');
  foot.addColorStop(1, 'rgba(4,6,22,0.38)');
  ctx.fillStyle = foot;
  ctx.fillRect(x, y + h - footH, w, footH);
  ctx.restore();
  // 描边：上亮下暗的黄铜
  if (o.stroke) {
    ctx.strokeStyle = o.stroke;
  } else {
    const rim = ctx.createLinearGradient(x, y, x, y + h);
    rim.addColorStop(0, o.rim || 'rgba(243,207,109,0.9)');
    rim.addColorStop(1, o.rimBottom || 'rgba(150,108,34,0.55)');
    ctx.strokeStyle = rim;
  }
  ctx.lineWidth = o.rimWidth || 1.5;
  roundRect(ctx, x + 0.75, y + 0.75, w - 1.5, h - 1.5, r);
  ctx.stroke();
  if (o.rivets) rivets(ctx, x, y, w, h, r);
  ctx.restore();
}

// 四角铆钉：黄铜钉头坐在一个深色底座上
function rivets(ctx, x, y, w, h, r) {
  const d = 13;
  const pts = [[x + d, y + d], [x + w - d, y + d], [x + d, y + h - d], [x + w - d, y + h - d]];
  for (const [px, py] of pts) {
    ctx.fillStyle = 'rgba(6,8,26,0.7)';
    ctx.beginPath(); ctx.arc(px, py, 5.5, 0, TAU); ctx.fill();
    const g = ctx.createRadialGradient(px - 1.5, py - 1.5, 0.5, px, py, 4.5);
    g.addColorStop(0, '#fff0b8');
    g.addColorStop(0.55, C.brassLight);
    g.addColorStop(1, C.brassDark);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(px, py, 3.8, 0, TAU); ctx.fill();
  }
}

// 黄铜主按钮。state: 0 松开，1 按下。
function brassButton(ctx, x, y, w, h, label, state, opts) {
  const o = opts || {};
  const s = o.scale || 1;
  const pressed = state === 1;
  const depth = pressed ? 1 : 4;
  const oy = pressed ? 3 : 0;
  const radius = o.radius == null ? RADIUS.button * s : o.radius;
  ctx.save();
  // 松开时在按钮下面画一层投影
  if (!pressed) {
    ctx.fillStyle = 'rgba(2,4,16,0.42)';
    roundRect(ctx, x + 1, y + depth + 3, w, h, radius);
    ctx.fill();
  }
  // 厚边
  ctx.fillStyle = o.side || '#8a5c12';
  roundRect(ctx, x, y + depth, w, h, radius);
  ctx.fill();
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 2;
  ctx.stroke();
  // 按钮面：三段渐变，顶部最亮
  const g = ctx.createLinearGradient(x, y + oy, x, y + oy + h);
  g.addColorStop(0, o.top || '#fff0b0');
  g.addColorStop(0.45, o.top ? shade(o.top, -0.14) : '#f6c44c');
  g.addColorStop(1, o.bottom || '#d1931f');
  ctx.fillStyle = g;
  roundRect(ctx, x, y + oy, w, h, radius);
  ctx.fill();
  ctx.save();
  clipRound(ctx, x, y + oy, w, h, radius);
  // 上半部分的高光
  const gl = ctx.createLinearGradient(x, y + oy, x, y + oy + h * 0.55);
  gl.addColorStop(0, 'rgba(255,255,255,0.5)');
  gl.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gl;
  ctx.fillRect(x, y + oy, w, h * 0.55);
  ctx.restore();
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 2;
  roundRect(ctx, x, y + oy, w, h, radius);
  ctx.stroke();
  // 内侧一圈亮线，让按钮面看起来有厚度
  ctx.strokeStyle = 'rgba(255,255,255,0.38)';
  ctx.lineWidth = 1;
  roundRect(ctx, x + 3, y + oy + 3, w - 6, h - 6, Math.max(2, radius - 3));
  ctx.stroke();
  if (label) {
    ctx.fillStyle = o.textColor || C.ink;
    ctx.font = font(o.size || 18, 900, s);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + w / 2, y + oy + h / 2 + 1);
  }
  ctx.restore();
}

// 次级按钮：深蓝玻璃面 + 黄铜描边。函数名沿用旧名。
function woodButton(ctx, x, y, w, h, label, state, opts) {
  const o = opts || {};
  const pressed = state === 1;
  const oy = pressed ? 2 : 0;
  const radius = o.radius == null ? RADIUS.button : o.radius;
  ctx.save();
  if (!pressed) {
    ctx.fillStyle = 'rgba(2,4,16,0.4)';
    roundRect(ctx, x + 1, y + 4, w, h, radius);
    ctx.fill();
  }
  const g = ctx.createLinearGradient(x, y + oy, x, y + oy + h);
  g.addColorStop(0, pressed ? '#1c2256' : '#36408c');
  g.addColorStop(1, pressed ? '#10143a' : '#1a2052');
  ctx.fillStyle = g;
  roundRect(ctx, x, y + oy, w, h, radius);
  ctx.fill();
  ctx.save();
  clipRound(ctx, x, y + oy, w, h, radius);
  ctx.fillStyle = 'rgba(255,255,255,0.09)';
  ctx.fillRect(x, y + oy, w, h * 0.45);
  ctx.restore();
  ctx.strokeStyle = o.stroke || C.brass;
  ctx.lineWidth = 1.5;
  roundRect(ctx, x + 0.75, y + oy + 0.75, w - 1.5, h - 1.5, radius);
  ctx.stroke();
  if (label) {
    ctx.fillStyle = C.cream;
    ctx.font = font(o.size || 16, 700);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + w / 2, y + oy + h / 2 + 1);
  }
  ctx.restore();
}

// 圆角的玻璃小按钮：返回、设置、关闭这一类图标按钮。icon 画在正中间
function glassButton(ctx, x, y, w, h, pressed, icon, iconColor, s) {
  const k = s || 1;
  const oy = pressed ? 2 : 0;
  const r = Math.min(w, h) * 0.3;
  const g = ctx.createLinearGradient(0, y + oy, 0, y + oy + h);
  g.addColorStop(0, pressed ? '#4a56b0' : '#36408c');
  g.addColorStop(1, pressed ? '#252d66' : '#1a2052');
  ctx.fillStyle = g;
  roundRect(ctx, x, y + oy, w, h, r);
  ctx.fill();
  ctx.strokeStyle = C.brass;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1;
  roundRect(ctx, x + 3 * k, y + oy + 3 * k, w - 6 * k, h - 6 * k, Math.max(2, r - 3 * k));
  ctx.stroke();
  if (icon) drawChipIcon(ctx, icon, x + w / 2, y + oy + h / 2, iconColor ? 11 * k : 0, iconColor);
  return oy;
}

// 带描边与错位阴影的文字
function outlinedText(ctx, text, x, y, size, color, opts) {
  const o = opts || {};
  ctx.save();
  ctx.font = font(size, o.weight || 800, o.scale);
  ctx.textAlign = o.align || 'center';
  ctx.textBaseline = o.baseline || 'middle';
  const line = o.line == null ? Math.max(2, size * 0.1) : o.line;
  if (o.shadow !== false) {
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillText(text, x, y + Math.max(1, size * 0.07));
  }
  if (line > 0) {
    ctx.lineJoin = 'round';
    ctx.lineWidth = line;
    ctx.strokeStyle = o.stroke || C.ink;
    ctx.strokeText(text, x, y);
  }
  ctx.fillStyle = color || C.cream;
  ctx.fillText(text, x, y);
  ctx.restore();
}

// 标题：黄铜渐变的字面 + 深色描边 + 向下的投影。各个页面的标题都用它，保证风格一致
function titleText(ctx, text, x, y, size) {
  ctx.save();
  ctx.font = font(size, 900);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.fillStyle = 'rgba(2,4,16,0.7)';
  ctx.fillText(text, x, y + Math.max(2, size * 0.09));
  ctx.lineWidth = Math.max(4, size * 0.2);
  ctx.strokeStyle = '#0a0c22';
  ctx.strokeText(text, x, y);
  const g = ctx.createLinearGradient(0, y - size * 0.5, 0, y + size * 0.5);
  g.addColorStop(0, '#fff6cf');
  g.addColorStop(0.5, C.brassLight);
  g.addColorStop(1, '#c98a1e');
  ctx.fillStyle = g;
  ctx.fillText(text, x, y);
  ctx.restore();
}

// 货币栏：一颗玻璃胶囊，左边是图标，右边是数字。返回它的宽度
function chip(ctx, x, y, h, icon, text, s, fixedW) {
  ctx.save();
  ctx.font = font(15 * s, 800);
  const w = fixedW || (30 * s + ctx.measureText(text).width + 16 * s);
  const g = ctx.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, 'rgba(40,48,110,0.92)');
  g.addColorStop(1, 'rgba(14,18,50,0.92)');
  ctx.fillStyle = g;
  roundRect(ctx, x, y, w, h, h / 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(243,207,109,0.6)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  // 图标坐在一个更深的圆底上
  ctx.fillStyle = 'rgba(6,8,26,0.6)';
  ctx.beginPath(); ctx.arc(x + h / 2, y + h / 2, h * 0.38, 0, TAU); ctx.fill();
  drawChipIcon(ctx, icon, x + h / 2, y + h / 2, h * 0.26);
  ctx.fillStyle = icon === 'coin' ? C.brassLight : C.gemBlue;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + h + 4 * s, y + h / 2 + 1);
  ctx.restore();
  return w;
}

// 图标由 widgets 调用会形成循环依赖，所以这里放一个最小的转发：真正的图标在 icons.js 里。
// chip() 接受一个已经画好的图标函数由调用方传入时更灵活，这里用延迟绑定避免循环引用。
let iconDrawer = null;
function bindChipIcon(fn) { iconDrawer = fn; }
function drawChipIcon(ctx, icon, x, y, s, color) {
  if (iconDrawer && s > 0) iconDrawer(ctx, icon, x, y, s, color);
}

// 图标底座：一个深色圆盘加一圈彩色描边，图标画在它上面
function medallion(ctx, x, y, r, color, glow) {
  ctx.save();
  if (glow) {
    const gl = ctx.createRadialGradient(x, y, r * 0.4, x, y, r * 1.9);
    gl.addColorStop(0, glow);
    gl.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gl;
    ctx.fillRect(x - r * 1.9, y - r * 1.9, r * 3.8, r * 3.8);
  }
  const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.4, r * 0.1, x, y, r);
  g.addColorStop(0, 'rgba(58,70,150,0.95)');
  g.addColorStop(1, 'rgba(8,10,32,0.95)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  ctx.strokeStyle = color || C.brass;
  ctx.lineWidth = Math.max(1.2, r * 0.09);
  ctx.stroke();
  ctx.restore();
}

// 分隔线：两头渐隐的黄铜细线，中间一颗菱形
function divider(ctx, x, y, w, s) {
  ctx.save();
  const g = ctx.createLinearGradient(x, y, x + w, y);
  g.addColorStop(0, 'rgba(243,207,109,0)');
  g.addColorStop(0.5, 'rgba(243,207,109,0.7)');
  g.addColorStop(1, 'rgba(243,207,109,0)');
  ctx.fillStyle = g;
  ctx.fillRect(x, y - 0.5, w, 1);
  const d = 4 * s;
  ctx.fillStyle = C.brassLight;
  ctx.beginPath();
  ctx.moveTo(x + w / 2, y - d); ctx.lineTo(x + w / 2 + d, y); ctx.lineTo(x + w / 2, y + d); ctx.lineTo(x + w / 2 - d, y);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

// 玻璃弹珠。core 是内芯色。
function marble(ctx, x, y, r, core) {
  ctx.save();
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.35, core);
  g.addColorStop(1, shade(core, -0.45));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
  // 玻璃内的彩色纹路
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = shade(core, -0.2);
  ctx.beginPath();
  ctx.ellipse(x + r * 0.15, y + r * 0.2, r * 0.45, r * 0.28, -0.6, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = 'rgba(6,8,26,0.6)';
  ctx.lineWidth = Math.max(1, r * 0.12);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.beginPath();
  ctx.ellipse(x - r * 0.38, y - r * 0.42, r * 0.22, r * 0.13, -0.7, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.beginPath();
  ctx.arc(x + r * 0.35, y + r * 0.4, r * 0.1, 0, TAU);
  ctx.fill();
  ctx.restore();
}

// 颜色明暗调整：amount 为正变亮，为负变暗
function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  if (amount >= 0) {
    r += (255 - r) * amount; g += (255 - g) * amount; b += (255 - b) * amount;
  } else {
    r *= 1 + amount; g *= 1 + amount; b *= 1 + amount;
  }
  return 'rgb(' + Math.round(clamp(r, 0, 255)) + ',' + Math.round(clamp(g, 0, 255)) + ',' + Math.round(clamp(b, 0, 255)) + ')';
}

// 游戏标题：四个字排成一道浅拱，字面是黄铜渐变，带深色描边和投影
function arcText(ctx, text, cx, y, size, color) {
  ctx.save();
  ctx.font = font(size, 900);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  const chars = Array.from(text);
  const step = size * 1.1;
  const x0 = cx - step * (chars.length - 1) / 2;
  chars.forEach((ch, i) => {
    const k = i - (chars.length - 1) / 2;
    ctx.save();
    ctx.translate(x0 + i * step, y - Math.cos(k * 0.75) * size * 0.34);
    ctx.rotate(k * 0.1);
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillText(ch, 0, size * 0.11);
    ctx.lineWidth = size * 0.17;
    ctx.strokeStyle = '#0a0c22';
    ctx.strokeText(ch, 0, 0);
    if (color) {
      ctx.fillStyle = color;
    } else {
      const g = ctx.createLinearGradient(0, -size * 0.5, 0, size * 0.5);
      g.addColorStop(0, '#fff8d8');
      g.addColorStop(0.5, C.brassLight);
      g.addColorStop(1, '#c98a1e');
      ctx.fillStyle = g;
    }
    ctx.fillText(ch, 0, 0);
    ctx.restore();
  });
  ctx.restore();
}

// 进度条：深色凹槽 + 带高光的填充
function progressBar(ctx, x, y, w, h, ratio, fillColor, opts) {
  const o = opts || {};
  const k = clamp(ratio, 0, 1);
  ctx.fillStyle = 'rgba(6,8,28,0.78)';
  roundRect(ctx, x, y, w, h, h / 2);
  ctx.fill();
  if (k > 0) {
    ctx.save();
    clipRound(ctx, x, y, w, h, h / 2);
    const fw = Math.max(h, w * k);
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, shade(fillColor, 0.45));
    g.addColorStop(1, fillColor);
    ctx.fillStyle = g;
    ctx.fillRect(x, y, fw, h);
    ctx.fillStyle = 'rgba(255,255,255,0.34)';
    ctx.fillRect(x, y, fw, h * 0.42);
    ctx.restore();
  }
  if (o.frame !== false) {
    ctx.strokeStyle = o.frameColor || 'rgba(201,150,46,0.7)';
    ctx.lineWidth = 1.2;
    roundRect(ctx, x + 0.6, y + 0.6, w - 1.2, h - 1.2, h / 2);
    ctx.stroke();
  }
}

// 统计文字宽度
function textWidth(ctx, text, size, weight, scale) {
  ctx.font = font(size, weight, scale);
  return ctx.measureText(String(text)).width;
}

// 文字超宽时自动缩小
function fitText(ctx, text, maxWidth, size, weight, scale) {
  let s = size;
  while (s > 9 && textWidth(ctx, text, s, weight, scale) > maxWidth) s -= 1;
  return s;
}

// 入场动效的缩放与透明度：t 从 0 到 1
function popIn(t) {
  return { scale: 0.9 + 0.1 * Ease.outBack(clamp(t, 0, 1)), alpha: clamp(t * 2.5, 0, 1) };
}

// 按宽度把文字拆成多行。中文按字断开，英文和数字尽量不拆开。
// 返回每行的文字。maxLines 给定时，超出的部分以省略号结尾。
function wrapText(ctx, text, maxWidth, maxLines) {
  const lines = [];
  let line = '';
  const tokens = String(text).match(/[A-Za-z0-9%.]+|[\s]|./gu) || [];
  for (const tok of tokens) {
    const next = line + tok;
    if (line && ctx.measureText(next).width > maxWidth) {
      lines.push(line);
      line = tok.trimStart();
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  if (maxLines && lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    let last = kept[maxLines - 1];
    while (last.length > 1 && ctx.measureText(last + '…').width > maxWidth) last = last.slice(0, -1);
    kept[maxLines - 1] = last + '…';
    return kept;
  }
  return lines;
}

// 绘制多行文字，返回用掉的宽度与高度
function drawLines(ctx, lines, x, y, lineHeight, align) {
  const w = Math.max(0, ...lines.map(l => ctx.measureText(l).width));
  ctx.textAlign = align || 'left';
  ctx.textBaseline = 'middle';
  lines.forEach((l, i) => ctx.fillText(l, x, y + lineHeight * (i + 0.5)));
  return { w, h: lineHeight * lines.length };
}

exports.roundRect = roundRect;
exports.clipRound = clipRound;
exports.woodPanel = woodPanel;
exports.rivets = rivets;
exports.brassButton = brassButton;
exports.woodButton = woodButton;
exports.glassButton = glassButton;
exports.outlinedText = outlinedText;
exports.titleText = titleText;
exports.chip = chip;
exports.bindChipIcon = bindChipIcon;
exports.medallion = medallion;
exports.divider = divider;
exports.marble = marble;
exports.shade = shade;
exports.arcText = arcText;
exports.progressBar = progressBar;
exports.textWidth = textWidth;
exports.fitText = fitText;
exports.popIn = popIn;
exports.wrapText = wrapText;
exports.drawLines = drawLines;
};

// ---- src/ui/icons.js ----
__modules[20] = function(exports) {
// 图标：默认全部用 Canvas 路径绘制；技能图标有贴图（assets/icon_*.png）时改画贴图。
// draw(ctx, name, x, y, size, color)
const { TAU } = __require(3);
const { C } = __require(16);
const { shade, roundRect, bindChipIcon } = __require(19);

// ---- 贴图 ----
// 技能图标除了程序化画法，还有生图模型画的贴图，键名是 'icon_' + 图标名。
// 贴图还没加载好、加载失败或者压根没有时，一律退回下面的程序化画法，所以这里任何一步都不能抛错。
let iconAssets = null;

// 把图片素材（app.assets）交给图标模块；之后 drawIcon / drawRelicIcon 有对应贴图就画贴图
function setIconAssets(assets) {
  iconAssets = assets || null;
}

// 这个图标有没有加载好的贴图（调用方想自己决定画贴图还是画别的图标时用）
function hasIconTexture(name) {
  return !!iconTexture(name);
}

// 取一张加载好的贴图；尺寸不是正数的图当作没有
function iconTexture(name) {
  const assets = iconAssets;
  if (!assets || typeof assets.get !== 'function') return null;
  let img = null;
  try { img = assets.get('icon_' + name); } catch (e) { img = null; }
  if (!img) return null;
  const w = img.width, h = img.height;
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return null;
  return img;
}

// 画贴图：图片中心对准 (x, y)，等比缩放，最长边约为 2.4 × s，和程序化图标的视觉大小差不多。
// 贴图自带颜色，不跟 color / rarityColor 走。画了返回 true，没贴图返回 false。
// 坐标按调用方当前的变换算（这里不 translate），外层的平移、缩放、透明度照旧生效
function drawTexture(ctx, name, x, y, s) {
  const img = iconTexture(name);
  if (!img) return false;
  const k = (2.4 * s) / Math.max(img.width, img.height);
  const w = img.width * k, h = img.height * k;
  // 算不出有限的正数（比如 s 是 NaN）就不画贴图，交给程序化画法
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return false;
  ctx.drawImage(img, x - w / 2, y - h / 2, w, h);
  return true;
}

function path(ctx, pts, close) {
  ctx.beginPath();
  pts.forEach((p, i) => { if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]); });
  if (close !== false) ctx.closePath();
}

// shade() 只认 #rrggbb 六位十六进制颜色。别的写法一律退回默认色，
// 免得颜色里混进 NaN 把画布搞崩
function safeColor(c, fallback) {
  return typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c : fallback;
}

// 链锤的锤头：一颗带短刺和铆钉的铁球，右上角一道高光。颜色跟着传进来的色走
function hammerHead(ctx, x, y, r, col) {
  const base = safeColor(col, '#ffb03a');
  const rr = Math.max(0.5, r);
  // 短刺：先画，锤头盖住它们的根部
  ctx.fillStyle = shade(base, -0.3);
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = Math.max(0.6, rr * 0.09);
  const n = 8;
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + 0.39 + i * TAU / n;
    const c = Math.cos(a), sn = Math.sin(a), w = rr * 0.24;
    ctx.beginPath();
    ctx.moveTo(x + c * rr * 0.82 - sn * w, y + sn * rr * 0.82 + c * w);
    ctx.lineTo(x + c * rr * 1.3, y + sn * rr * 1.3);
    ctx.lineTo(x + c * rr * 0.82 + sn * w, y + sn * rr * 0.82 - c * w);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  const g = ctx.createRadialGradient(x - rr * 0.3, y - rr * 0.35, rr * 0.1, x, y, rr);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.3, shade(base, 0.2));
  g.addColorStop(1, shade(base, -0.5));
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, rr, 0, TAU); ctx.fill();
  ctx.strokeStyle = C.ink; ctx.lineWidth = Math.max(0.8, rr * 0.13); ctx.stroke();
  // 铆钉：太小的时候不画，免得糊成一团
  if (rr >= 5) {
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    for (const p of [[0.4, 0.32], [-0.12, 0.5], [0.46, -0.14]]) {
      ctx.beginPath(); ctx.arc(x + p[0] * rr, y + p[1] * rr, Math.max(0.7, rr * 0.09), 0, TAU); ctx.fill();
    }
  }
  // 右上角的一道高光
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = Math.max(0.7, rr * 0.13);
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(x, y, rr * 0.6, -1.2, -0.45); ctx.stroke();
}

// 一把锤子：木柄加铁锤头。rot 是整把锤子的朝向，锤头在柄的顶端
function hammerTool(ctx, x, y, s, col, rot) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  // 柄
  ctx.fillStyle = C.woodLight;
  roundRect(ctx, -s * 0.13, -s * 0.25, s * 0.26, s * 1.2, s * 0.1); ctx.fill();
  ctx.strokeStyle = C.ink; ctx.lineWidth = s * 0.1; ctx.stroke();
  // 锤头
  ctx.fillStyle = col;
  roundRect(ctx, -s * 0.7, -s * 0.85, s * 1.4, s * 0.62, s * 0.14); ctx.fill();
  ctx.strokeStyle = C.ink; ctx.lineWidth = s * 0.1; ctx.stroke();
  // 锤头上的一道高光
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  roundRect(ctx, -s * 0.56, -s * 0.76, s * 1.12, s * 0.15, s * 0.07); ctx.fill();
  ctx.restore();
}

// 以 (x, y) 为中心、s 为半径画图标
function drawIcon(ctx, name, x, y, s, color) {
  // 有贴图就画贴图，后面的程序化画法一行都不走
  if (drawTexture(ctx, name, x, y, s)) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const ink = C.ink;
  switch (name) {
    case 'coin': {
      const g = ctx.createLinearGradient(0, -s, 0, s);
      g.addColorStop(0, '#ffe98a'); g.addColorStop(1, '#d99a1e');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0, 0, s, 0, TAU); ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = s * 0.16; ctx.stroke();
      ctx.strokeStyle = '#a86f10'; ctx.lineWidth = s * 0.12;
      ctx.beginPath(); ctx.arc(0, 0, s * 0.62, 0, TAU); ctx.stroke();
      // 中间一道高光
      ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = s * 0.12;
      ctx.beginPath(); ctx.arc(0, 0, s * 0.8, -2.3, -1.5); ctx.stroke();
      break;
    }
    case 'gem': {
      const g = ctx.createLinearGradient(0, -s, 0, s);
      g.addColorStop(0, '#b8ecff'); g.addColorStop(1, '#2a8fd6');
      ctx.fillStyle = g;
      path(ctx, [[0, -s], [s * 0.85, -s * 0.25], [0, s], [-s * 0.85, -s * 0.25]]);
      ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = s * 0.14; ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = s * 0.1;
      path(ctx, [[-s * 0.4, -s * 0.3], [0, -s * 0.6], [s * 0.4, -s * 0.3]], false); ctx.stroke();
      break;
    }
    case 'heart': {
      ctx.fillStyle = color || C.healRed;
      ctx.beginPath();
      ctx.moveTo(0, s * 0.85);
      ctx.bezierCurveTo(-s * 1.25, -s * 0.1, -s * 0.55, -s * 1.05, 0, -s * 0.35);
      ctx.bezierCurveTo(s * 0.55, -s * 1.05, s * 1.25, -s * 0.1, 0, s * 0.85);
      ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = s * 0.14; ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath(); ctx.ellipse(-s * 0.38, -s * 0.32, s * 0.2, s * 0.13, -0.6, 0, TAU); ctx.fill();
      break;
    }
    case 'pause': {
      ctx.fillStyle = C.cream;
      roundRect(ctx, -s * 0.62, -s * 0.8, s * 0.42, s * 1.6, s * 0.14); ctx.fill();
      roundRect(ctx, s * 0.2, -s * 0.8, s * 0.42, s * 1.6, s * 0.14); ctx.fill();
      break;
    }
    case 'play': {
      ctx.fillStyle = color || C.cream;
      path(ctx, [[-s * 0.55, -s * 0.8], [s * 0.8, 0], [-s * 0.55, s * 0.8]]);
      ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = s * 0.12; ctx.stroke();
      break;
    }
    case 'back': {
      ctx.strokeStyle = color || C.cream; ctx.lineWidth = s * 0.26;
      path(ctx, [[s * 0.35, -s * 0.7], [-s * 0.45, 0], [s * 0.35, s * 0.7]], false); ctx.stroke();
      break;
    }
    case 'close': {
      ctx.strokeStyle = color || C.cream; ctx.lineWidth = s * 0.24;
      path(ctx, [[-s * 0.6, -s * 0.6], [s * 0.6, s * 0.6]], false); ctx.stroke();
      path(ctx, [[s * 0.6, -s * 0.6], [-s * 0.6, s * 0.6]], false); ctx.stroke();
      break;
    }
    case 'gear': {
      ctx.fillStyle = color || C.brass;
      for (let i = 0; i < 8; i++) {
        ctx.save(); ctx.rotate(i * TAU / 8);
        roundRect(ctx, -s * 0.24, -s * 1.0, s * 0.48, s * 0.55, s * 0.07); ctx.fill();
        ctx.restore();
      }
      ctx.beginPath(); ctx.arc(0, 0, s * 0.7, 0, TAU); ctx.fill();
      // 中心挖一个通孔，看上去才是齿轮而不是太阳
      ctx.fillStyle = C.panelDeep;
      ctx.beginPath(); ctx.arc(0, 0, s * 0.36, 0, TAU); ctx.fill();
      ctx.strokeStyle = shade(safeColor(color, C.brass), -0.45); ctx.lineWidth = s * 0.08; ctx.stroke();
      break;
    }
    case 'trophy': {
      ctx.fillStyle = color || C.brassLight;
      path(ctx, [[-s * 0.6, -s * 0.9], [s * 0.6, -s * 0.9], [s * 0.45, s * 0.1], [0, s * 0.45], [-s * 0.45, s * 0.1]]);
      ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = s * 0.12; ctx.stroke();
      ctx.fillStyle = C.brassDark;
      roundRect(ctx, -s * 0.4, s * 0.5, s * 0.8, s * 0.22, s * 0.06); ctx.fill();
      roundRect(ctx, -s * 0.62, s * 0.76, s * 1.24, s * 0.24, s * 0.08); ctx.fill();
      // 两侧的把手
      ctx.strokeStyle = C.brass; ctx.lineWidth = s * 0.14;
      ctx.beginPath(); ctx.arc(-s * 0.72, -s * 0.35, s * 0.3, Math.PI * 0.5, Math.PI * 1.5); ctx.stroke();
      ctx.beginPath(); ctx.arc(s * 0.72, -s * 0.35, s * 0.3, -Math.PI * 0.5, Math.PI * 0.5); ctx.stroke();
      break;
    }
    case 'calendar': {
      ctx.fillStyle = C.cream;
      roundRect(ctx, -s * 0.9, -s * 0.75, s * 1.8, s * 1.6, s * 0.18); ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = s * 0.12; ctx.stroke();
      ctx.fillStyle = C.critRed;
      roundRect(ctx, -s * 0.9, -s * 0.75, s * 1.8, s * 0.5, s * 0.18); ctx.fill();
      ctx.fillRect(-s * 0.9, -s * 0.45, s * 1.8, s * 0.2);
      ctx.fillStyle = ink;
      roundRect(ctx, -s * 0.5, -s * 1.0, s * 0.16, s * 0.4, s * 0.06); ctx.fill();
      roundRect(ctx, s * 0.34, -s * 1.0, s * 0.16, s * 0.4, s * 0.06); ctx.fill();
      ctx.fillStyle = C.wood;
      for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) ctx.fillRect(-s * 0.55 + c * s * 0.42, s * 0.0 + r * s * 0.36, s * 0.22, s * 0.2);
      break;
    }
    case 'scroll': {
      ctx.fillStyle = color || '#f6e7c0';
      roundRect(ctx, -s * 0.7, -s * 0.9, s * 1.4, s * 1.8, s * 0.12); ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = s * 0.12; ctx.stroke();
      ctx.fillStyle = C.brass;
      roundRect(ctx, -s * 0.9, -s * 1.02, s * 1.8, s * 0.26, s * 0.1); ctx.fill();
      roundRect(ctx, -s * 0.9, s * 0.76, s * 1.8, s * 0.26, s * 0.1); ctx.fill();
      ctx.strokeStyle = '#a98a5c'; ctx.lineWidth = s * 0.1;
      for (let i = 0; i < 3; i++) { path(ctx, [[-s * 0.4, -s * 0.35 + i * s * 0.36], [s * 0.4, -s * 0.35 + i * s * 0.36]], false); ctx.stroke(); }
      break;
    }
    case 'ball': {
      // 链锤的锤头：调用方会传当前链锤的颜色
      hammerHead(ctx, 0, 0, s * 0.95, color);
      break;
    }
    case 'up': {
      ctx.fillStyle = color || C.hpGreen;
      path(ctx, [[0, -s * 0.8], [s * 0.75, s * 0.2], [s * 0.28, s * 0.2], [s * 0.28, s * 0.85], [-s * 0.28, s * 0.85], [-s * 0.28, s * 0.2], [-s * 0.75, s * 0.2]]);
      ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = s * 0.1; ctx.stroke();
      break;
    }
    case 'check': {
      ctx.strokeStyle = color || C.hpGreen; ctx.lineWidth = s * 0.28;
      path(ctx, [[-s * 0.7, s * 0.05], [-s * 0.2, s * 0.6], [s * 0.75, -s * 0.6]], false); ctx.stroke();
      break;
    }
    case 'lock': {
      ctx.fillStyle = C.brass;
      roundRect(ctx, -s * 0.75, -s * 0.1, s * 1.5, s * 1.1, s * 0.18); ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = s * 0.12; ctx.stroke();
      ctx.strokeStyle = '#dcd3c0'; ctx.lineWidth = s * 0.22;
      ctx.beginPath(); ctx.arc(0, -s * 0.2, s * 0.5, Math.PI, 0); ctx.stroke();
      ctx.fillStyle = ink;
      ctx.beginPath(); ctx.arc(0, s * 0.4, s * 0.15, 0, TAU); ctx.fill();
      ctx.fillRect(-s * 0.07, s * 0.4, s * 0.14, s * 0.3);
      break;
    }
    case 'share': {
      // 三个圆点用两条短线连起来
      const dot = (dx, dy) => { ctx.beginPath(); ctx.arc(dx, dy, s * 0.26, 0, TAU); ctx.fill(); };
      ctx.fillStyle = color || C.cream;
      ctx.strokeStyle = color || C.cream; ctx.lineWidth = s * 0.16;
      path(ctx, [[s * 0.45, -s * 0.55], [-s * 0.5, 0]], false); ctx.stroke();
      path(ctx, [[-s * 0.5, 0], [s * 0.45, s * 0.55]], false); ctx.stroke();
      dot(s * 0.5, -s * 0.6); dot(-s * 0.6, 0); dot(s * 0.5, s * 0.6);
      break;
    }
    case 'bolt': {
      ctx.fillStyle = color || '#ffe27a';
      path(ctx, [[s * 0.2, -s], [-s * 0.55, s * 0.1], [-s * 0.05, s * 0.1], [-s * 0.2, s], [s * 0.55, -s * 0.15], [s * 0.05, -s * 0.15]]);
      ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = s * 0.1; ctx.stroke();
      break;
    }
    case 'star': {
      ctx.fillStyle = color || C.brassLight;
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + i * Math.PI / 5;
        const rr = i % 2 === 0 ? s : s * 0.46;
        if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = s * 0.1; ctx.stroke();
      break;
    }
    case 'ore': {
      // 锻造矿石：紫金晶簇
      const g = ctx.createLinearGradient(-s, -s, s, s);
      g.addColorStop(0, '#e8c4ff'); g.addColorStop(0.55, '#a86eff'); g.addColorStop(1, '#5828a8');
      ctx.fillStyle = g;
      path(ctx, [[-s * 0.2, -s * 0.96], [s * 0.45, -s * 0.4], [s * 0.72, s * 0.52], [0, s * 0.88], [-s * 0.72, s * 0.52], [-s * 0.56, -s * 0.28]]);
      ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = s * 0.12; ctx.stroke();
      ctx.strokeStyle = 'rgba(255,248,255,0.72)'; ctx.lineWidth = s * 0.09;
      path(ctx, [[-s * 0.2, -s * 0.82], [-s * 0.02, -s * 0.05], [-s * 0.45, s * 0.35]], false); ctx.stroke();
      break;
    }
    case 'book': {
      // 末日图鉴：深色硬皮书卷 + 金边书脊
      ctx.fillStyle = color || '#ffe27a';
      roundRect(ctx, -s * 0.76, -s * 0.88, s * 1.52, s * 1.76, s * 0.18); ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = s * 0.13; ctx.stroke();
      ctx.fillStyle = '#2d3670';
      roundRect(ctx, -s * 0.52, -s * 0.78, s * 1.18, s * 1.56, s * 0.1); ctx.fill();
      ctx.strokeStyle = color || '#ffe27a'; ctx.lineWidth = s * 0.1;
      path(ctx, [[-s * 0.22, -s * 0.28], [s * 0.38, -s * 0.28]], false); ctx.stroke();
      path(ctx, [[-s * 0.22, s * 0.12], [s * 0.26, s * 0.12]], false); ctx.stroke();
      break;
    }
    case 'camp': {
      // 营地篝火：交叉柴火 + 两层暖色火焰
      ctx.strokeStyle = '#8b5a2b'; ctx.lineWidth = s * 0.24;
      path(ctx, [[-s * 0.72, s * 0.78], [s * 0.72, s * 0.42]], false); ctx.stroke();
      path(ctx, [[-s * 0.72, s * 0.42], [s * 0.72, s * 0.78]], false); ctx.stroke();
      ctx.fillStyle = color || '#ff8a4c';
      ctx.beginPath();
      ctx.moveTo(0, s * 0.56);
      ctx.bezierCurveTo(-s * 0.78, s * 0.24, -s * 0.48, -s * 0.42, 0, -s * 0.96);
      ctx.bezierCurveTo(s * 0.48, -s * 0.42, s * 0.78, s * 0.24, 0, s * 0.56);
      ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = s * 0.1; ctx.stroke();
      ctx.fillStyle = '#fff0a8';
      ctx.beginPath();
      ctx.moveTo(0, s * 0.44);
      ctx.bezierCurveTo(-s * 0.36, s * 0.22, -s * 0.2, -s * 0.2, 0, -s * 0.52);
      ctx.bezierCurveTo(s * 0.2, -s * 0.2, s * 0.36, s * 0.22, 0, s * 0.44);
      ctx.fill();
      break;
    }
    case 'hero': {
      // 战神头盔徽章：圆盔 + 护面 + 羽冠
      const hc = color || C.brassLight;
      ctx.fillStyle = shade(safeColor(hc, C.brassLight), -0.2);
      path(ctx, [[-s * 0.25, -s * 0.62], [0, -s * 1.0], [s * 0.28, -s * 0.62]]);
      ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = s * 0.1; ctx.stroke();
      ctx.fillStyle = hc;
      ctx.beginPath(); ctx.arc(0, -s * 0.05, s * 0.72, Math.PI, 0);
      ctx.lineTo(s * 0.68, s * 0.56); ctx.lineTo(0, s * 0.88); ctx.lineTo(-s * 0.68, s * 0.56);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = s * 0.12; ctx.stroke();
      ctx.fillStyle = ink;
      path(ctx, [[-s * 0.44, s * 0.02], [s * 0.44, s * 0.02], [s * 0.34, s * 0.22], [s * 0.08, s * 0.22], [s * 0.08, s * 0.54], [-s * 0.08, s * 0.54], [-s * 0.08, s * 0.22], [-s * 0.34, s * 0.22]]);
      ctx.fill();
      break;
    }
    default: {
      // 未知图标：画一个带问号的圆，方便在截图里发现遗漏
      ctx.fillStyle = '#ff00ff';
      ctx.beginPath(); ctx.arc(0, 0, s, 0, TAU); ctx.fill();
    }
  }
  ctx.restore();
}

// 遗物图标：按遗物 id 绘制，颜色跟随稀有度
function drawRelicIcon(ctx, relicId, x, y, s, rarityColor) {
  // 有贴图就画贴图：贴图自带颜色，rarityColor 不参与
  if (drawTexture(ctx, relicId, x, y, s)) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const col = safeColor(rarityColor, C.brassLight);
  const ink = C.ink;
  const lw = s * 0.12;
  switch (relicId) {
    case 'plus': drawIcon(ctx, 'ball', 0, s * 0.1, s * 0.6, col); drawIcon(ctx, 'up', s * 0.45, -s * 0.5, s * 0.34, C.cream); break;
    case 'split': drawIcon(ctx, 'ball', -s * 0.45, s * 0.35, s * 0.42, col); drawIcon(ctx, 'ball', s * 0.45, s * 0.35, s * 0.42, col); drawIcon(ctx, 'ball', 0, -s * 0.45, s * 0.36, shade(col, 0.3)); break;
    case 'volley': drawIcon(ctx, 'ball', -s * 0.6, s * 0.3, s * 0.32, col); drawIcon(ctx, 'ball', 0, s * 0.3, s * 0.32, col); drawIcon(ctx, 'ball', s * 0.6, s * 0.3, s * 0.32, col); ctx.strokeStyle = col; ctx.lineWidth = lw; path(ctx, [[-s * 0.6, -s * 0.1], [-s * 0.6, -s * 0.75]], false); ctx.stroke(); path(ctx, [[0, -s * 0.1], [0, -s * 0.75]], false); ctx.stroke(); path(ctx, [[s * 0.6, -s * 0.1], [s * 0.6, -s * 0.75]], false); ctx.stroke(); break;
    case 'bounce': ctx.strokeStyle = col; ctx.lineWidth = lw * 1.3; path(ctx, [[-s * 0.85, s * 0.7], [-s * 0.4, -s * 0.6], [s * 0.1, s * 0.7], [s * 0.55, -s * 0.6], [s * 0.9, s * 0.2]], false); ctx.stroke(); break;
    case 'giant': {
      // 大锤：一颗大锤头，左下角拖着一小段铁链
      ctx.strokeStyle = '#6a7078'; ctx.lineWidth = lw * 1.3;
      ctx.beginPath(); ctx.ellipse(-s * 0.66, s * 0.66, s * 0.2, s * 0.11, 0.78, 0, TAU); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(-s * 0.38, s * 0.4, s * 0.2, s * 0.11, 0.78, 0, TAU); ctx.stroke();
      hammerHead(ctx, s * 0.1, -s * 0.1, s * 0.7, col);
      break;
    }
    case 'pierce': drawIcon(ctx, 'ball', -s * 0.6, 0, s * 0.38, col); ctx.strokeStyle = col; ctx.lineWidth = lw * 1.4; path(ctx, [[-s * 0.2, 0], [s * 0.95, 0]], false); ctx.stroke(); path(ctx, [[s * 0.5, -s * 0.35], [s * 0.95, 0], [s * 0.5, s * 0.35]], false); ctx.stroke(); break;
    case 'rubber': ctx.strokeStyle = col; ctx.lineWidth = lw * 1.3; ctx.beginPath(); ctx.ellipse(0, 0, s * 0.85, s * 0.5, 0.5, 0, TAU); ctx.stroke(); break;
    case 'feather': ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(-s * 0.7, s * 0.8); ctx.quadraticCurveTo(-s * 0.2, -s * 0.9, s * 0.8, -s * 0.7); ctx.quadraticCurveTo(s * 0.1, -s * 0.1, -s * 0.7, s * 0.8); ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = lw * 0.8; ctx.stroke(); break;
    case 'sharp': {
      // 重磅：一把锤子砸下来，锤头旁边几道冲击线
      hammerTool(ctx, s * 0.12, s * 0.06, s * 0.86, col, -0.5);
      ctx.strokeStyle = col; ctx.lineWidth = lw * 1.3;
      path(ctx, [[-s * 0.98, -s * 0.5], [-s * 0.62, -s * 0.42]], false); ctx.stroke();
      path(ctx, [[-s * 0.95, -s * 0.12], [-s * 0.6, -s * 0.12]], false); ctx.stroke();
      path(ctx, [[-s * 0.78, s * 0.26], [-s * 0.5, s * 0.16]], false); ctx.stroke();
      break;
    }
    case 'scope': {
      // 破绽：准星。中间一个点，四面四道刻度
      ctx.strokeStyle = col; ctx.lineWidth = lw * 1.3;
      ctx.beginPath(); ctx.arc(0, 0, s * 0.6, 0, TAU); ctx.stroke();
      for (let i = 0; i < 4; i++) {
        ctx.save(); ctx.rotate(i * Math.PI / 2);
        path(ctx, [[0, -s * 1.0], [0, -s * 0.28]], false); ctx.stroke();
        ctx.restore();
      }
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(0, 0, s * 0.14, 0, TAU); ctx.fill();
      break;
    }
    case 'heavy': {
      // 爆头：一颗炸开的骷髅头，四周是迸出去的碎屑线
      ctx.strokeStyle = col; ctx.lineWidth = lw * 1.2;
      for (let i = 0; i < 8; i++) {
        const a = i * TAU / 8 + 0.39;
        path(ctx, [[Math.cos(a) * s * 0.74, Math.sin(a) * s * 0.74], [Math.cos(a) * s * 1.0, Math.sin(a) * s * 1.0]], false); ctx.stroke();
      }
      ctx.fillStyle = C.cream;
      ctx.beginPath(); ctx.arc(0, -s * 0.12, s * 0.52, 0, TAU); ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = lw; ctx.stroke();
      roundRect(ctx, -s * 0.28, s * 0.24, s * 0.56, s * 0.32, s * 0.08); ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = lw; ctx.stroke();
      ctx.fillStyle = ink;
      ctx.beginPath(); ctx.arc(-s * 0.2, -s * 0.12, s * 0.14, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(s * 0.2, -s * 0.12, s * 0.14, 0, TAU); ctx.fill();
      break;
    }
    case 'fire': ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, s); ctx.bezierCurveTo(-s * 1.1, s * 0.1, -s * 0.35, -s * 0.3, -s * 0.15, -s); ctx.bezierCurveTo(s * 0.3, -s * 0.4, s * 0.95, -s * 0.05, 0, s); ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = lw; ctx.stroke(); ctx.fillStyle = '#fff3a8'; ctx.beginPath(); ctx.moveTo(0, s * 0.7); ctx.bezierCurveTo(-s * 0.4, s * 0.2, 0, -s * 0.1, s * 0.12, -s * 0.4); ctx.bezierCurveTo(s * 0.4, 0, s * 0.35, s * 0.3, 0, s * 0.7); ctx.fill(); break;
    case 'frost': ctx.strokeStyle = col; ctx.lineWidth = lw; for (let i = 0; i < 6; i++) { ctx.save(); ctx.rotate(i * Math.PI / 3); path(ctx, [[0, 0], [0, -s * 0.95]], false); ctx.stroke(); path(ctx, [[0, -s * 0.55], [-s * 0.25, -s * 0.75]], false); ctx.stroke(); path(ctx, [[0, -s * 0.55], [s * 0.25, -s * 0.75]], false); ctx.stroke(); ctx.restore(); } break;
    case 'arc': drawIcon(ctx, 'bolt', 0, 0, s * 0.9, col); break;
    case 'combo': ctx.strokeStyle = col; ctx.lineWidth = lw * 1.3; path(ctx, [[-s * 0.85, s * 0.6], [-s * 0.35, -s * 0.1], [s * 0.15, s * 0.35], [s * 0.8, -s * 0.7]], false); ctx.stroke(); path(ctx, [[s * 0.3, -s * 0.7], [s * 0.85, -s * 0.72], [s * 0.8, -s * 0.15]], false); ctx.stroke(); break;
    case 'leech': drawIcon(ctx, 'heart', 0, 0, s * 0.8, col); break;
    case 'magnet': {
      // 拾荒：磁铁把两枚金币吸过来
      ctx.strokeStyle = col; ctx.lineWidth = lw * 2.2;
      ctx.beginPath(); ctx.arc(0, s * 0.2, s * 0.48, 0, Math.PI); ctx.stroke();
      ctx.strokeStyle = '#dcd3c0'; ctx.lineWidth = lw * 2.2;
      path(ctx, [[-s * 0.48, s * 0.2], [-s * 0.48, -s * 0.22]], false); ctx.stroke();
      path(ctx, [[s * 0.48, s * 0.2], [s * 0.48, -s * 0.22]], false); ctx.stroke();
      drawIcon(ctx, 'coin', -s * 0.44, -s * 0.66, s * 0.26);
      drawIcon(ctx, 'coin', s * 0.44, -s * 0.66, s * 0.26);
      ctx.strokeStyle = col; ctx.lineWidth = lw * 0.9;
      path(ctx, [[-s * 0.18, -s * 0.5], [-s * 0.1, -s * 0.22]], false); ctx.stroke();
      path(ctx, [[s * 0.18, -s * 0.5], [s * 0.1, -s * 0.22]], false); ctx.stroke();
      break;
    }
    case 'slam': ctx.strokeStyle = col; ctx.lineWidth = lw * 1.3; path(ctx, [[0, -s * 0.9], [0, s * 0.2]], false); ctx.stroke(); path(ctx, [[-s * 0.35, -s * 0.1], [0, s * 0.25], [s * 0.35, -s * 0.1]], false); ctx.stroke(); path(ctx, [[-s * 0.9, s * 0.65], [-s * 0.5, s * 0.5]], false); ctx.stroke(); path(ctx, [[s * 0.9, s * 0.65], [s * 0.5, s * 0.5]], false); ctx.stroke(); path(ctx, [[-s * 0.6, s * 0.9], [-s * 0.35, s * 0.8]], false); ctx.stroke(); path(ctx, [[s * 0.6, s * 0.9], [s * 0.35, s * 0.8]], false); ctx.stroke(); break;
    case 'homing': ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.beginPath(); ctx.arc(0, 0, s * 0.85, 0.3, Math.PI * 1.7); ctx.stroke(); drawIcon(ctx, 'ball', s * 0.05, 0, s * 0.3, col); break;
    case 'echo': ctx.strokeStyle = col; ctx.lineWidth = lw * 1.4; ctx.beginPath(); ctx.arc(0, 0, s * 0.3, 0, TAU); ctx.stroke(); ctx.globalAlpha = 0.6; ctx.beginPath(); ctx.arc(0, 0, s * 0.6, 0, TAU); ctx.stroke(); ctx.globalAlpha = 0.3; ctx.beginPath(); ctx.arc(0, 0, s * 0.9, 0, TAU); ctx.stroke(); break;
    case 'break': {
      // 砸锅：一口裂开的铁锅，锅沿、把手都在
      ctx.fillStyle = '#5d646d';
      ctx.beginPath();
      ctx.moveTo(-s * 0.74, -s * 0.3);
      ctx.lineTo(s * 0.74, -s * 0.3);
      ctx.quadraticCurveTo(s * 0.7, s * 0.78, s * 0.3, s * 0.84);
      ctx.lineTo(-s * 0.3, s * 0.84);
      ctx.quadraticCurveTo(-s * 0.7, s * 0.78, -s * 0.74, -s * 0.3);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = lw; ctx.stroke();
      // 锅沿
      ctx.fillStyle = '#98a1ac';
      roundRect(ctx, -s * 0.88, -s * 0.56, s * 1.76, s * 0.26, s * 0.1); ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = lw; ctx.stroke();
      // 侧面的把手
      ctx.strokeStyle = '#98a1ac'; ctx.lineWidth = lw * 1.5;
      ctx.beginPath(); ctx.arc(s * 0.74, s * 0.12, s * 0.2, -1.2, 1.2); ctx.stroke();
      // 裂缝
      ctx.strokeStyle = C.cream; ctx.lineWidth = lw * 1.1;
      path(ctx, [[-s * 0.14, -s * 0.52], [s * 0.16, -s * 0.12], [-s * 0.14, s * 0.22], [s * 0.12, s * 0.8]], false); ctx.stroke();
      break;
    }
    case 'wind': {
      // 麒麟臂：一条绷紧的肌肉手臂——上臂横着，二头肌鼓起来，前臂竖起来，拳头举在上头
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      const arm = [[-s * 0.78, s * 0.3], [s * 0.28, s * 0.62], [s * 0.46, -s * 0.3]];
      ctx.strokeStyle = ink; ctx.lineWidth = s * 0.6;
      path(ctx, arm, false); ctx.stroke();
      ctx.strokeStyle = col; ctx.lineWidth = s * 0.42;
      path(ctx, arm, false); ctx.stroke();
      // 二头肌
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.ellipse(-s * 0.22, s * 0.26, s * 0.46, s * 0.36, 0.3, 0, TAU); ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = lw; ctx.stroke();
      // 拳头
      ctx.beginPath(); ctx.arc(s * 0.5, -s * 0.6, s * 0.34, 0, TAU); ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = lw; ctx.stroke();
      // 二头肌上的一道弧线
      ctx.strokeStyle = ink; ctx.lineWidth = lw * 0.8;
      ctx.beginPath(); ctx.arc(-s * 0.22, s * 0.26, s * 0.22, -2.6, -0.8); ctx.stroke();
      break;
    }
    case 'reach': drawIcon(ctx, 'ball', 0, s * 0.55, s * 0.4, col); ctx.strokeStyle = col; ctx.lineWidth = lw * 1.6; path(ctx, [[0, -s * 0.9], [0, s * 0.2]], false); ctx.stroke(); for (const yy of [-s * 0.6, -s * 0.2]) { ctx.beginPath(); ctx.arc(0, yy, s * 0.13, 0, TAU); ctx.stroke(); } break;
    case 'chain': {
      // 炸飞：一颗炸开的星形，中间一圈亮
      ctx.fillStyle = col;
      ctx.beginPath();
      for (let i = 0; i < 16; i++) {
        const a = -Math.PI / 2 + i * TAU / 16;
        const rr = i % 2 === 0 ? (i % 4 === 0 ? s * 1.0 : s * 0.72) : s * 0.34;
        if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = lw; ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.beginPath(); ctx.arc(0, 0, s * 0.2, 0, TAU); ctx.fill();
      break;
    }
    case 'twin': {
      // 双锤：两颗带刺铁球由一小段铁链连着，一颗在左下、一颗在右上。
      // 铁链先画，锤头盖住它的两头；中间那节侧着看过去，只剩一个小环
      ctx.strokeStyle = '#6a7078'; ctx.lineWidth = lw;
      for (const k of [-0.16, 0, 0.16]) {
        ctx.beginPath();
        ctx.ellipse(k * s * 0.8, -k * s * 0.6, s * (k === 0 ? 0.1 : 0.17), s * 0.11, -0.64, 0, TAU);
        ctx.stroke();
      }
      hammerHead(ctx, -s * 0.58, s * 0.44, s * 0.38, col);
      hammerHead(ctx, s * 0.58, -s * 0.44, s * 0.38, shade(col, 0.3));
      break;
    }
    case 'boss_reach': {
      // 巨型锤头：一颗特大锤头，四面是向外的箭头
      hammerHead(ctx, 0, 0, s * 0.48, col);
      ctx.strokeStyle = col; ctx.lineWidth = lw * 1.3;
      for (let i = 0; i < 4; i++) { ctx.save(); ctx.rotate(Math.PI / 4 + i * Math.PI / 2); path(ctx, [[-s * 0.2, -s * 0.76], [0, -s * 1.0], [s * 0.2, -s * 0.76]], false); ctx.stroke(); ctx.restore(); }
      break;
    }
    case 'boss_swift': {
      // 抡圆了：一把锤子拖着三道速度线
      hammerTool(ctx, s * 0.32, s * 0.04, s * 0.8, col, 0.5);
      ctx.strokeStyle = col; ctx.lineWidth = lw * 1.3;
      for (const yy of [-s * 0.42, 0, s * 0.42]) { path(ctx, [[-s * 0.95, yy], [-s * 0.28 - (yy === 0 ? 0 : s * 0.14), yy]], false); ctx.stroke(); }
      break;
    }
    case 'boss_nova': {
      // 全垒打：一圈圈往外推的冲击波
      ctx.strokeStyle = col;
      ctx.lineWidth = lw * 1.5;
      ctx.beginPath(); ctx.arc(0, 0, s * 0.94, 0, TAU); ctx.stroke();
      ctx.lineWidth = lw;
      ctx.globalAlpha = 0.75; ctx.beginPath(); ctx.arc(0, 0, s * 0.62, 0, TAU); ctx.stroke();
      ctx.globalAlpha = 0.5; ctx.beginPath(); ctx.arc(0, 0, s * 0.32, 0, TAU); ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(0, 0, s * 0.13, 0, TAU); ctx.fill();
      break;
    }
    case 'boss_vital': {
      // 续命：红心加一个加号
      drawIcon(ctx, 'heart', 0, s * 0.12, s * 0.82, C.healRed);
      ctx.strokeStyle = C.cream; ctx.lineWidth = lw * 1.6;
      path(ctx, [[0, -s * 0.32], [0, s * 0.24]], false); ctx.stroke();
      path(ctx, [[-s * 0.28, -s * 0.04], [s * 0.28, -s * 0.04]], false); ctx.stroke();
      break;
    }
    case 'boss_magnet': {
      // 搜刮：磁铁加金币
      ctx.strokeStyle = col; ctx.lineWidth = lw * 2.2;
      ctx.beginPath(); ctx.arc(0, s * 0.14, s * 0.5, 0, Math.PI); ctx.stroke();
      ctx.strokeStyle = '#dcd3c0'; ctx.lineWidth = lw * 2.2;
      path(ctx, [[-s * 0.5, s * 0.14], [-s * 0.5, -s * 0.38]], false); ctx.stroke();
      path(ctx, [[s * 0.5, s * 0.14], [s * 0.5, -s * 0.38]], false); ctx.stroke();
      drawIcon(ctx, 'coin', 0, -s * 0.56, s * 0.34);
      break;
    }
    case 'boss_combo': ctx.strokeStyle = col; ctx.lineWidth = lw * 1.3; for (const o of [0, -s * 0.5]) { ctx.beginPath(); ctx.moveTo(-s * 0.9 + o, s * 0.75); ctx.lineTo(-s * 0.4 + o, 0); ctx.lineTo(s * 0.05 + o, s * 0.4); ctx.lineTo(s * 0.6 + o, -s * 0.75); ctx.stroke(); } ctx.beginPath(); ctx.arc(s * 0.72, -s * 0.78, s * 0.1, 0, TAU); ctx.fillStyle = col; ctx.fill(); break;
    case 'boss_pierce': drawIcon(ctx, 'ball', -s * 0.7, 0, s * 0.36, col); ctx.strokeStyle = col; ctx.lineWidth = lw * 1.6; path(ctx, [[-s * 0.3, 0], [s * 0.95, 0]], false); ctx.stroke(); for (const yy of [-s * 0.5, s * 0.5]) { path(ctx, [[-s * 0.05, yy - s * 0.18], [-s * 0.05, yy + s * 0.18], [s * 0.55, yy + s * 0.18], [s * 0.55, yy - s * 0.18]]); ctx.stroke(); } break;
    case 'boss_plus': drawIcon(ctx, 'ball', 0, s * 0.15, s * 0.5, col); drawIcon(ctx, 'ball', -s * 0.62, -s * 0.35, s * 0.3, shade(col, 0.3)); drawIcon(ctx, 'ball', s * 0.62, -s * 0.35, s * 0.3, shade(col, 0.3)); break;
    case 'boss_power': {
      // 天生神力：举起的锤子，旁边一道闪电
      hammerTool(ctx, -s * 0.28, s * 0.12, s * 0.8, col, -0.22);
      drawIcon(ctx, 'bolt', s * 0.56, -s * 0.18, s * 0.5, '#ffe27a');
      break;
    }
    default: drawIcon(ctx, 'star', 0, 0, s * 0.8, col);
  }
  ctx.restore();
}

// 专属无贴图/兜底链锤图标（黑洞锤漩涡 / 血月镰锤双月刃），供链锤页与主页装备栏共用
function drawCustomHammerIcon(ctx, ballOrEffect, x, y, r, t) {
  const eff = typeof ballOrEffect === 'string' ? ballOrEffect : (ballOrEffect && ballOrEffect.effect) || 'none';
  const wType = typeof ballOrEffect === 'object' && ballOrEffect ? (ballOrEffect.weaponType || '') : '';
  const tt = typeof t === 'number' && Number.isFinite(t) ? t : 0;
  if (eff === 'void') {
    ctx.save(); ctx.translate(x, y);
    ctx.strokeStyle = 'rgba(180,136,255,0.85)'; ctx.lineWidth = Math.max(1.2, r * 0.12);
    for (let i = 0; i < 2; i++) {
      const a0 = tt * 3.6 + i * Math.PI;
      ctx.beginPath(); ctx.arc(0, 0, r * 1.18, a0, a0 + 1.8); ctx.stroke();
    }
    const vg = ctx.createRadialGradient(-r * 0.2, -r * 0.2, r * 0.1, 0, 0, r * 0.9);
    vg.addColorStop(0, '#140826'); vg.addColorStop(0.7, '#4d2298'); vg.addColorStop(1, '#c89bff');
    ctx.fillStyle = vg; ctx.beginPath(); ctx.arc(0, 0, r * 0.9, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#efe2ff'; ctx.lineWidth = Math.max(1, r * 0.08); ctx.stroke();
    ctx.restore();
    return true;
  }
  if (eff === 'reaper') {
    ctx.save(); ctx.translate(x, y); ctx.rotate(tt * 1.8);
    ctx.strokeStyle = '#ff4d6d'; ctx.lineWidth = Math.max(1.8, r * 0.19); ctx.lineCap = 'round';
    for (let i = 0; i < 2; i++) {
      const a0 = i * Math.PI;
      ctx.beginPath(); ctx.arc(0, 0, r * 1.12, a0, a0 + 1.55); ctx.stroke();
    }
    const rg = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r * 0.85);
    rg.addColorStop(0, '#ffd8de'); rg.addColorStop(0.45, '#ff3a5e'); rg.addColorStop(1, '#4a0818');
    ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(0, 0, r * 0.85, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#20040c'; ctx.lineWidth = Math.max(1, r * 0.09); ctx.stroke();
    ctx.restore();
    return true;
  }
  if (wType === 'sword' || eff === 'sword') {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.65 + Math.sin(tt * 3) * 0.08);
    ctx.fillStyle = '#68f2e8'; ctx.strokeStyle = '#0d1b28'; ctx.lineWidth = Math.max(1, r * 0.09);
    ctx.beginPath();
    ctx.moveTo(r * 1.15, 0); ctx.lineTo(-r * 0.25, -r * 0.28); ctx.lineTo(-r * 0.45, 0); ctx.lineTo(-r * 0.25, r * 0.28); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = Math.max(1, r * 0.08);
    ctx.beginPath(); ctx.moveTo(-r * 0.25, 0); ctx.lineTo(r * 0.9, 0); ctx.stroke();
    ctx.fillStyle = '#ffe27a';
    ctx.fillRect(-r * 0.45, -r * 0.36, r * 0.16, r * 0.72);
    ctx.strokeStyle = '#4f300a'; ctx.lineWidth = Math.max(1.5, r * 0.14); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-r * 0.46, 0); ctx.lineTo(-r * 0.88, 0); ctx.stroke();
    ctx.restore();
    return true;
  }
  if (wType === 'boomerang') {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tt * 1.8);
    for (let i = 0; i < 3; i++) {
      ctx.save(); ctx.rotate(i * (Math.PI * 2 / 3));
      ctx.fillStyle = '#ffd966'; ctx.strokeStyle = '#2e1a08'; ctx.lineWidth = Math.max(1, r * 0.08);
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.24);
      ctx.quadraticCurveTo(r * 0.9, -r * 0.7, r * 1.05, r * 0.28);
      ctx.quadraticCurveTo(r * 0.48, -r * 0.06, 0, r * 0.18);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(0, 0, r * 0.26, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    return true;
  }
  if (wType === 'orbit') {
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = '#78b8ff'; ctx.lineWidth = Math.max(1.2, r * 0.12);
    ctx.beginPath(); ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2); ctx.stroke();
    for (let i = 0; i < 3; i++) {
      const a = tt * 1.8 + i * (Math.PI * 2 / 3);
      const bx = Math.cos(a) * r * 0.78, by = Math.sin(a) * r * 0.78;
      ctx.save(); ctx.translate(bx, by); ctx.rotate(a + Math.PI / 2);
      ctx.fillStyle = '#a8f0ff'; ctx.beginPath();
      ctx.moveTo(r * 0.36, 0); ctx.lineTo(-r * 0.18, -r * 0.14); ctx.lineTo(-r * 0.18, r * 0.14); ctx.closePath();
      ctx.fill(); ctx.restore();
    }
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(0, 0, r * 0.18, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    return true;
  }
  if (wType === 'beam') {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.6);
    ctx.strokeStyle = '#9c6626'; ctx.lineWidth = Math.max(2, r * 0.2); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-r * 0.9, 0); ctx.lineTo(r * 0.45, 0); ctx.stroke();
    ctx.fillStyle = '#ffe27a';
    ctx.beginPath(); ctx.moveTo(r * 0.35, -r * 0.34); ctx.lineTo(r * 0.72, 0); ctx.lineTo(r * 0.35, r * 0.34); ctx.lineTo(r * 0.48, 0); ctx.closePath(); ctx.fill();
    const og = ctx.createRadialGradient(r * 0.68, -r * 0.08, 1, r * 0.68, 0, r * 0.38);
    og.addColorStop(0, '#ffffff'); og.addColorStop(0.5, '#64d8ff'); og.addColorStop(1, '#1a68c8');
    ctx.fillStyle = og; ctx.beginPath(); ctx.arc(r * 0.68, 0, r * 0.36, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#0e1b30'; ctx.lineWidth = Math.max(1, r * 0.08); ctx.stroke();
    ctx.restore();
    return true;
  }
  if (wType === 'drone') {
    ctx.save(); ctx.translate(x, y); ctx.rotate(-0.2 + Math.sin(tt * 3) * 0.08);
    ctx.fillStyle = '#7ce8ff'; ctx.strokeStyle = '#101b30'; ctx.lineWidth = Math.max(1, r * 0.1);
    ctx.beginPath();
    ctx.moveTo(r * 0.95, 0); ctx.lineTo(-r * 0.65, -r * 0.72); ctx.lineTo(-r * 0.25, 0); ctx.lineTo(-r * 0.65, r * 0.72); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(r * 0.15, 0, r * 0.26, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    return true;
  }
  if (wType === 'mine') {
    ctx.save(); ctx.translate(x, y);
    ctx.fillStyle = '#483a42'; ctx.strokeStyle = '#1b1014'; ctx.lineWidth = Math.max(1.2, r * 0.11);
    ctx.beginPath(); ctx.arc(0, 0, r * 0.8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3;
      ctx.fillStyle = '#ff8a4c';
      ctx.beginPath(); ctx.arc(Math.cos(a) * r * 0.78, Math.sin(a) * r * 0.78, r * 0.18, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#ffe27a'; ctx.beginPath(); ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    return true;
  }
  return false;
}

// widgets 不能直接引用这里的图标（会形成循环依赖），所以在加载时把图标函数交过去
bindChipIcon(drawIcon);

exports.setIconAssets = setIconAssets;
exports.hasIconTexture = hasIconTexture;
exports.drawIcon = drawIcon;
exports.drawRelicIcon = drawRelicIcon;
exports.drawCustomHammerIcon = drawCustomHammerIcon;
};

// ---- src/ui/sprites.js ----
__modules[21] = function(exports) {
// 在界面上画一张贴图：图片中心对准 (x, y)，最长边等于 size，保持宽高比。
// 没有这张图（没加载好或加载失败）时什么都不画并返回 false，调用方退回程序化画法。

function drawSprite(ctx, assets, key, x, y, size) {
  const img = assets ? assets.get(key) : null;
  if (!img) return false;
  const k = size / Math.max(img.width, img.height);
  const w = img.width * k, h = img.height * k;
  ctx.drawImage(img, x - w / 2, y - h / 2, w, h);
  return true;
}

// 铺一张背景图：等比放大到铺满 w×h（多的部分裁掉），再压一层半透明的深色 veil。
// focusY 是画面在高度上的对齐位置（0 顶、0.5 居中、1 底），默认居中。没有这张图时返回 false。
function drawBackdrop(ctx, assets, key, w, h, veil, focusY) {
  const img = assets ? assets.get(key) : null;
  if (!img) return false;
  const k = Math.max(w / img.width, h / img.height);
  const dw = img.width * k, dh = img.height * k;
  ctx.drawImage(img, (w - dw) / 2, (h - dh) * (typeof focusY === 'number' ? focusY : 0.5), dw, dh);
  if (veil) { ctx.fillStyle = veil; ctx.fillRect(0, 0, w, h); }
  return true;
}

exports.drawSprite = drawSprite;
exports.drawBackdrop = drawBackdrop;
};

// ---- src/core/particles.js ----
__modules[22] = function(exports) {
// 粒子系统：对象池 + 多种形状的粒子 + 文字飘字。
const { TAU, clamp } = __require(3);

const MAX_PARTICLES = 600;
const MAX_FLOATERS = 60;

function star(ctx, r) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 === 0 ? r : r * 0.45;
    if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
    else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
}

class Particles {
  constructor() {
    this.items = [];
    this.floaters = [];
    this.pool = [];
    this.floaterPool = [];
  }

  _get() {
    return this.pool.pop() || {
      x: 0, y: 0, vx: 0, vy: 0, size: 4, life: 0, maxLife: 1, color: '#fff',
      gravity: 0, drag: 0, shape: 0, rot: 0, spin: 0, grow: 0, alpha: 1,
    };
  }

  // 发射一圈粒子
  burst(x, y, opts) {
    const o = opts || {};
    const count = o.count == null ? 10 : o.count;
    const colorList = Array.isArray(o.colors) ? o.colors : [o.color || '#fff'];
    for (let i = 0; i < count; i++) {
      const a = o.angle == null ? Math.random() * TAU : o.angle + (Math.random() - 0.5) * (o.spread == null ? TAU : o.spread);
      const sp = (o.speed == null ? 120 : o.speed) * (0.4 + Math.random() * 0.8);
      this.spawn({
        x: x + (Math.random() - 0.5) * (o.jitter || 0),
        y: y + (Math.random() - 0.5) * (o.jitter || 0),
        vx: Math.cos(a) * sp + (o.vx || 0),
        vy: Math.sin(a) * sp + (o.vy || 0),
        size: (o.size == null ? 4 : o.size) * (0.6 + Math.random() * 0.8),
        life: (o.life == null ? 0.5 : o.life) * (0.7 + Math.random() * 0.6),
        color: colorList[(Math.random() * colorList.length) | 0],
        gravity: o.gravity || 0,
        drag: o.drag == null ? 2 : o.drag,
        shape: o.shape || 0,
        spin: (Math.random() - 0.5) * 12,
        grow: o.grow || 0,
      });
    }
  }

  spawn(o) {
    if (this.items.length >= MAX_PARTICLES) this.items.shift();
    const p = this._get();
    p.x = o.x; p.y = o.y;
    p.vx = o.vx || 0; p.vy = o.vy || 0;
    p.size = o.size || 4;
    p.life = p.maxLife = o.life || 0.5;
    p.color = o.color || '#fff';
    p.gravity = o.gravity || 0;
    p.drag = o.drag || 0;
    p.shape = o.shape || 0;   // 0 圆点  1 方块  2 线条  3 星形  4 圆环  5 菱形
    p.rot = o.rot || 0;
    p.spin = o.spin || 0;
    p.grow = o.grow || 0;
    p.alpha = o.alpha == null ? 1 : o.alpha;
    this.items.push(p);
    return p;
  }

  // 飘字：用于伤害数字与提示。返回飘字对象，可继续修改。
  text(x, y, str, opts) {
    const o = opts || {};
    if (this.floaters.length >= MAX_FLOATERS) this.floaters.shift();
    const f = this.floaterPool.pop() || { x: 0, y: 0, vy: 0, life: 0, maxLife: 1, text: '', color: '#fff', size: 16, weight: 700, scale: 1, stroke: null, drift: 0 };
    f.x = x + (o.dx || 0);
    f.y = y;
    f.vy = o.vy == null ? -70 : o.vy;
    f.life = f.maxLife = o.life == null ? 0.8 : o.life;
    f.text = str;
    f.color = o.color || '#fff';
    f.size = o.size || 16;
    f.weight = o.weight || 700;
    f.scale = o.scale || 1;
    f.stroke = o.stroke === undefined ? 'rgba(0,0,0,0.55)' : o.stroke;
    f.drift = (Math.random() - 0.5) * 30;
    this.floaters.push(f);
    return f;
  }

  // 冲击波圆环：击杀与暴击时用
  ring(x, y, color, radius, life) {
    this.spawn({ x, y, size: 6, life: life || 0.3, color, shape: 4, grow: (radius || 50) / (life || 0.3) });
  }

  clear() {
    for (const p of this.items) this.pool.push(p);
    for (const f of this.floaters) this.floaterPool.push(f);
    this.items.length = 0;
    this.floaters.length = 0;
  }

  update(dt) {
    const keep = [];
    for (const p of this.items) {
      p.life -= dt;
      if (p.life <= 0) { this.pool.push(p); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vy += p.gravity * dt;
      if (p.drag) { const f = Math.max(0, 1 - p.drag * dt); p.vx *= f; p.vy *= f; }
      p.rot += p.spin * dt;
      if (p.grow) p.size += p.grow * dt;
      keep.push(p);
    }
    this.items = keep;

    const keepF = [];
    for (const f of this.floaters) {
      f.life -= dt;
      if (f.life <= 0) { this.floaterPool.push(f); continue; }
      f.y += f.vy * dt;
      f.x += f.drift * dt;
      f.vy *= Math.max(0, 1 - 2.5 * dt);
      keepF.push(f);
    }
    this.floaters = keepF;
  }

  draw(ctx) {
    for (const p of this.items) {
      const k = p.life / p.maxLife;
      ctx.globalAlpha = clamp(k * 1.6, 0, 1) * p.alpha;
      ctx.fillStyle = p.color;
      ctx.save();
      ctx.translate(p.x, p.y);
      if (p.rot) ctx.rotate(p.rot);
      const s = Math.max(0.1, p.size * (p.shape === 4 ? 1 : 0.3 + k * 0.7));
      switch (p.shape) {
        case 1:
          ctx.fillRect(-s, -s, s * 2, s * 2);
          break;
        case 2: {
          // 线条：沿速度方向拉长
          const len = Math.hypot(p.vx, p.vy) * 0.035 + s;
          ctx.rotate(Math.atan2(p.vy, p.vx));
          ctx.fillRect(-len, -s * 0.35, len * 2, s * 0.7);
          break;
        }
        case 3:
          star(ctx, s);
          ctx.fill();
          break;
        case 4:
          ctx.lineWidth = Math.max(1, s * 0.25 * k);
          ctx.strokeStyle = p.color;
          ctx.beginPath();
          ctx.arc(0, 0, p.size, 0, TAU);
          ctx.stroke();
          break;
        case 5:
          ctx.beginPath();
          ctx.moveTo(0, -s * 1.4); ctx.lineTo(s, 0); ctx.lineTo(0, s * 1.4); ctx.lineTo(-s, 0);
          ctx.closePath();
          ctx.fill();
          break;
        default:
          ctx.beginPath();
          ctx.arc(0, 0, s, 0, TAU);
          ctx.fill();
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  // 飘字单独绘制，保证它在粒子和单位之上
  drawText(ctx) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const f of this.floaters) {
      const k = f.life / f.maxLife;
      const age = 1 - k;
      // 出现时弹性放大，之后随时间淡出并略微缩小
      const pop = age < 0.18 ? 0.6 + (age / 0.18) * 0.55 : 1.15 - Math.min(0.15, (age - 0.18) * 0.5);
      const scale = pop * f.scale;
      ctx.globalAlpha = clamp(k * 2.2, 0, 1);
      ctx.font = f.weight + ' ' + Math.round(f.size * scale) + 'px ' + (f.family || 'sans-serif');
      if (f.stroke) {
        ctx.lineWidth = Math.max(2, f.size * 0.16);
        ctx.strokeStyle = f.stroke;
        ctx.lineJoin = 'round';
        ctx.strokeText(f.text, f.x, f.y);
      }
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;
  }
}

exports.Particles = Particles;
};

// ---- src/game/idle.js ----
__modules[23] = function(exports) {
// 营地巡逻（挂机收益系统）：离线下自动累积金币、保底钻石与荒原补给箱，
// 搭配 3 项可升级营地建筑（哨塔 / 炼金炉 / 补给站）与每日快速巡逻，形成「主线 ↔ 挂机」回流闭环。

const { Save } = __require(6);
const { talentPower } = __require(12);

const CAMP_BUILDINGS = [
  { id: 'tower', name: '哨塔', desc: '挂机金币产出 +{v}%', per: 20, max: 10, base: 120, grow: 1.65, color: '#ffe27a', icon: 'trophy' },
  { id: 'forge', name: '炼金炉', desc: '挂机上限 +1h · 钻石提速 +{v}%', per: 12, max: 10, base: 160, grow: 1.70, color: '#68d4ff', icon: 'gem' },
  { id: 'depot', name: '补给站', desc: '宝箱加速 +10% · 开箱收益 +{v}%', per: 15, max: 10, base: 180, grow: 1.72, color: '#6fd66b', icon: 'scroll' },
];
const CAMP_BUILDING_BY_ID = {};
for (const b of CAMP_BUILDINGS) CAMP_BUILDING_BY_ID[b.id] = b;

const CAMP_BASE_HOURS = 12;
const CAMP_GEM_BASE_MIN = 120;      // 基础每 2 小时产出 1 颗钻石
const CAMP_CHEST_BASE_MIN = 240;    // 基础每 4 小时掉落 1 个荒原补给箱
const CAMP_MAX_CHESTS = 3;
const CAMP_QUICK_HOURS = 2;
const CAMP_QUICK_GEM_COST = 15;
const CAMP_QUICK_AD_LIMIT = 2;
const CAMP_AIRDROP_CD = 7200;       // 每 2 小时刷新一次荒原空投/哥布林小偷

function campCost(id, level) {
  const b = CAMP_BUILDING_BY_ID[id];
  if (!b) return 999999;
  return Math.round(b.base * Math.pow(b.grow, level || 0));
}

function ensureCamp(save, now) {
  const ts = typeof now === 'number' && Number.isFinite(now) ? now : Date.now();
  const today = Save.dayKey(ts);
  const d = save.data;
  if (!d.camp || typeof d.camp !== 'object') {
    d.camp = { lastClaim: d.lastSeen || ts, tower: 0, forge: 0, depot: 0, quickDay: today, quickUsed: 0, quickAdUsed: 0 };
  }
  const c = d.camp;
  if (typeof c.lastClaim !== 'number' || !Number.isFinite(c.lastClaim) || c.lastClaim <= 0) c.lastClaim = ts;
  if (c.lastClaim > ts) c.lastClaim = ts;
  for (const b of CAMP_BUILDINGS) {
    if (typeof c[b.id] !== 'number' || !Number.isFinite(c[b.id]) || c[b.id] < 0) c[b.id] = 0;
  }
  if (typeof c.lastAirdrop !== 'number' || !Number.isFinite(c.lastAirdrop) || c.lastAirdrop < 0) c.lastAirdrop = 0;
  if (c.quickDay !== today) {
    c.quickDay = today;
    c.quickUsed = 0;
    c.quickAdUsed = 0;
  }
  return c;
}

function campStats(data) {
  const c = (data && data.camp) || {};
  const tower = c.tower || 0;
  const forge = c.forge || 0;
  const depot = c.depot || 0;
  const bestW = Math.max(1, (data && data.bestWave) || 1);
  const goldTp = talentPower(data && data.talents, data && data.talentTiers, 'gold');
  const discTp = talentPower(data && data.talents, data && data.talentTiers, 'discount');
  const ownedBalls = Array.isArray(data && data.balls) ? data.balls.length : 1;
  let totalStars = 0;
  if (data && data.ballStars && typeof data.ballStars === 'object' && Array.isArray(data.balls)) {
    for (const id of data.balls) totalStars += Math.max(0, Math.min(5, Math.floor(data.ballStars[id] || 0)));
  }
  const garrisonMult = 1 + 0.06 * Math.max(0, ownedBalls - 1) + 0.03 * totalStars;
  // 基础金币/分钟：保底 2 + 历史波次 * 0.45，乘以哨塔、驻守加成与财运天赋
  const coinsPerMin = (2 + Math.min(35, bestW) * 0.45) * (1 + 0.20 * tower) * garrisonMult * (1 + 0.08 * goldTp + 0.10 * discTp);
  const maxHours = CAMP_BASE_HOURS + forge;
  const gemMinutes = CAMP_GEM_BASE_MIN / (1 + 0.12 * forge);
  const chestMinutes = CAMP_CHEST_BASE_MIN / (1 + 0.10 * depot);
  const chestMult = 1 + 0.15 * depot;
  return {
    tower, forge, depot,
    ownedBalls,
    totalStars,
    garrisonMult,
    garrisonBonusPct: Math.round((garrisonMult - 1) * 100),
    coinsPerMin,
    coinsPerHour: Math.round(coinsPerMin * 60),
    maxHours,
    maxSeconds: maxHours * 3600,
    gemMinutes,
    chestMinutes,
    chestMult,
    totalLv: tower + forge + depot,
  };
}

function campPending(save, now) {
  const ts = typeof now === 'number' && Number.isFinite(now) ? now : Date.now();
  const c = ensureCamp(save, ts);
  const st = campStats(save.data);
  const rawSec = Math.max(0, (ts - c.lastClaim) / 1000);
  const sec = Math.min(st.maxSeconds, rawSec);
  const mins = sec / 60;
  const coins = Math.floor(mins * st.coinsPerMin);
  const gems = Math.floor(mins / st.gemMinutes);
  const chests = Math.min(CAMP_MAX_CHESTS, Math.floor(mins / st.chestMinutes));
  const nextGemIn = Math.max(0, Math.round((st.gemMinutes - (mins % st.gemMinutes)) * 60));
  const nextChestIn = chests >= CAMP_MAX_CHESTS ? 0 : Math.max(0, Math.round((st.chestMinutes - (mins % st.chestMinutes)) * 60));
  const bestW = Math.max(1, (save.data && save.data.bestWave) || 1);
  const estOre = chests > 0 ? chests * Math.round((4 + Math.floor(bestW / 5)) * st.chestMult * st.garrisonMult) : 0;
  const airdrop = campAirdropState(save, ts);
  return {
    seconds: sec,
    maxSeconds: st.maxSeconds,
    full: sec >= st.maxSeconds - 1,
    coins,
    gems,
    chests,
    estOre,
    nextGemIn,
    nextChestIn,
    ready: sec >= 300 || gems > 0 || chests > 0 || airdrop.ready,
    airdropReady: airdrop.ready,
    stats: st,
    quickFreeLeft: Math.max(0, 1 - (c.quickUsed || 0)),
    quickAdLeft: Math.max(0, CAMP_QUICK_AD_LIMIT - (c.quickAdUsed || 0)),
  };
}

// 荒原空投/哥布林小偷状态：每 2 小时刷新一次（首次可立刻领取）
function campAirdropState(save, now) {
  const ts = typeof now === 'number' && Number.isFinite(now) ? now : Date.now();
  const c = ensureCamp(save, ts);
  const last = c.lastAirdrop || 0;
  const leftSec = last <= 0 ? 0 : Math.max(0, Math.ceil(CAMP_AIRDROP_CD - (ts - last) / 1000));
  return { ready: leftSec <= 0, leftSec };
}

function addCampActivity(save, pts, now) {
  const d = save.data;
  const today = Save.dayKey(now);
  if (!d.activity || typeof d.activity !== 'object') d.activity = { day: today, pts: 0, claimed: [] };
  if (d.activity.day !== today) { d.activity.day = today; d.activity.pts = 0; d.activity.claimed = []; }
  d.activity.pts = Math.min(100, (d.activity.pts || 0) + pts);
}

function claimCampAirdrop(save, now, mult) {
  const ts = typeof now === 'number' && Number.isFinite(now) ? now : Date.now();
  const st = campAirdropState(save, ts);
  if (!st.ready) return { ok: false, reason: 'cooldown', leftSec: st.leftSec };
  const cs = campStats(save.data);
  const k = mult && mult > 1 ? mult : 1;
  const bestW = Math.max(1, save.data.bestWave || 1);
  const coins = Math.round((80 + Math.min(25, bestW) * 12) * cs.garrisonMult * k);
  const ore = Math.max(3, Math.round((3 + Math.floor(bestW / 6)) * cs.garrisonMult * k));
  save.addCoins(coins);
  if (save.addOre) save.addOre(ore);
  else save.data.ore = (save.data.ore || 0) + ore;
  save.data.camp.lastAirdrop = ts;
  if (!save.data.stats) save.data.stats = {};
  save.data.stats.airdrops = (save.data.stats.airdrops || 0) + 1;
  if (save.data.questsOrder && save.data.questsOrder.indexOf('q_airdrop') >= 0 && (!save.data.questsClaimed || save.data.questsClaimed.indexOf('q_airdrop') < 0)) {
    if (!save.data.quests) save.data.quests = {};
    save.data.quests.q_airdrop = (save.data.quests.q_airdrop || 0) + 1;
  }
  addCampActivity(save, 10, ts);
  save.mark();
  save.save();
  return { ok: true, coins, ore, doubled: k > 1 };
}

// 开宝箱：固定给大量金币 + 钻石 + 锻造矿石，并送「首领讨伐」挑战券
function openChests(save, count, chestMult, bestWave, garrisonMult) {
  let coins = 0, gems = 0, ore = 0, tickets = 0;
  const gm = garrisonMult || 1;
  for (let i = 0; i < count; i++) {
    coins += Math.round((90 + Math.min(30, bestWave) * 14) * chestMult);
    gems += Math.round((3 + Math.floor(bestWave / 8)) * (chestMult >= 1.6 ? 1.4 : 1));
    ore += Math.round((4 + Math.floor(bestWave / 5)) * chestMult * gm);
    if (i === 0 || (i % 2 === 1)) tickets += 1;
  }
  if (tickets > 0) {
    const d = save.data;
    if (!d.modes || typeof d.modes !== 'object') {
      d.modes = { day: Save.dayKey(), bossrushTries: 0, goldrushTries: 0, bossrushBonus: 0, goldrushBonus: 0, bossrushBest: 0, goldrushBest: 0, bossrushCleared: false };
    }
    d.modes.bossrushBonus = (d.modes.bossrushBonus || 0) + tickets;
  }
  return { coins, gems, ore, tickets };
}

function claimCamp(save, now, mult) {
  const ts = typeof now === 'number' && Number.isFinite(now) ? now : Date.now();
  const p = campPending(save, ts);
  if (p.coins <= 0 && p.gems <= 0 && p.chests <= 0) return { ok: false, reason: 'empty' };
  const k = mult && mult > 1 ? mult : 1;
  const chestBonus = p.chests > 0 ? openChests(save, p.chests, p.stats.chestMult, save.data.bestWave || 1, p.stats.garrisonMult) : { coins: 0, gems: 0, ore: 0, tickets: 0 };
  const coins = Math.round(p.coins * k) + chestBonus.coins;
  const gems = p.gems + chestBonus.gems;
  const ore = chestBonus.ore;
  if (coins > 0) save.addCoins(coins);
  if (gems > 0) save.addGems(gems);
  if (ore > 0) {
    if (save.addOre) save.addOre(ore);
    else save.data.ore = (save.data.ore || 0) + ore;
  }
  save.data.camp.lastClaim = ts;
  addCampActivity(save, 15, ts);
  save.mark();
  save.save();
  return { ok: true, coins, gems, ore, chests: p.chests, tickets: chestBonus.tickets, doubled: k > 1 };
}

// 快速巡逻：立刻获得 2 小时挂机收益与锻造矿石（每天 1 次免费，之后可用广告或 15 钻）
function quickPatrol(save, source, now) {
  const ts = typeof now === 'number' && Number.isFinite(now) ? now : Date.now();
  const c = ensureCamp(save, ts);
  const st = campStats(save.data);
  if (source === 'free') {
    if ((c.quickUsed || 0) >= 1) return { ok: false, reason: 'no-free' };
    c.quickUsed = (c.quickUsed || 0) + 1;
  } else if (source === 'ad') {
    if ((c.quickAdUsed || 0) >= CAMP_QUICK_AD_LIMIT) return { ok: false, reason: 'no-ad' };
    c.quickAdUsed = (c.quickAdUsed || 0) + 1;
  } else if (source === 'gem') {
    if (save.data.gems < CAMP_QUICK_GEM_COST) return { ok: false, reason: 'no-gems', cost: CAMP_QUICK_GEM_COST };
    save.addGems(-CAMP_QUICK_GEM_COST);
  } else {
    return { ok: false, reason: 'bad-source' };
  }
  const mins = CAMP_QUICK_HOURS * 60;
  const coins = Math.round(mins * st.coinsPerMin);
  const gems = Math.floor(mins / st.gemMinutes + 1e-9);
  const ore = Math.max(2, Math.round(2 * st.garrisonMult));
  if (coins > 0) save.addCoins(coins);
  if (gems > 0) save.addGems(gems);
  if (save.addOre) save.addOre(ore);
  else save.data.ore = (save.data.ore || 0) + ore;
  save.mark();
  save.save();
  return { ok: true, coins, gems, ore };
}

function upgradeCamp(save, id, now) {
  const b = CAMP_BUILDING_BY_ID[id];
  if (!b) return { ok: false, reason: 'no-building' };
  const c = ensureCamp(save, now);
  const lv = c[id] || 0;
  if (lv >= b.max) return { ok: false, reason: 'maxed' };
  const cost = campCost(id, lv);
  if (save.data.coins < cost) return { ok: false, reason: 'poor', cost };
  save.addCoins(-cost);
  c[id] = lv + 1;
  save.mark();
  save.save();
  return { ok: true, level: c[id] };
}

exports.campCost = campCost;
exports.ensureCamp = ensureCamp;
exports.campStats = campStats;
exports.campPending = campPending;
exports.campAirdropState = campAirdropState;
exports.claimCampAirdrop = claimCampAirdrop;
exports.claimCamp = claimCamp;
exports.quickPatrol = quickPatrol;
exports.upgradeCamp = upgradeCamp;
exports.CAMP_BUILDINGS = CAMP_BUILDINGS;
exports.CAMP_BUILDING_BY_ID = CAMP_BUILDING_BY_ID;
exports.CAMP_BASE_HOURS = CAMP_BASE_HOURS;
exports.CAMP_GEM_BASE_MIN = CAMP_GEM_BASE_MIN;
exports.CAMP_CHEST_BASE_MIN = CAMP_CHEST_BASE_MIN;
exports.CAMP_MAX_CHESTS = CAMP_MAX_CHESTS;
exports.CAMP_QUICK_HOURS = CAMP_QUICK_HOURS;
exports.CAMP_QUICK_GEM_COST = CAMP_QUICK_GEM_COST;
exports.CAMP_QUICK_AD_LIMIT = CAMP_QUICK_AD_LIMIT;
exports.CAMP_AIRDROP_CD = CAMP_AIRDROP_CD;
};

// ---- src/game/codex.js ----
__modules[24] = function(exports) {
// 末日图鉴：记录遭遇过的僵尸/首领与局内强化，首次收录可领取钻石奖励。

const { BOSS_DEFS, ELITE_DEFS, SWING_RELICS, SWING_BOSS_RELICS, SWING_TWIN } = __require(7);

const CODEX_REWARD_GEMS = 5;

const CODEX_TABS = [
  { id: 'zombies', name: '僵尸', color: '#8dff5e' },
  { id: 'bosses', name: '首领', color: '#ff6b5e' },
  { id: 'relics', name: '强化', color: '#ffe27a' },
];

const ZOMBIE_ENTRIES = [
  { id: 'basic', name: '普通僵尸', desc: '一瘸一拐逼近脑子，最容易连环炸', color: '#9ab88a' },
  { id: 'pot', name: '铁锅僵尸', desc: '头扣铁锅抵挡撞击，爆炸可震碎', color: '#9aa3ae' },
  { id: 'gold', name: '钱袋僵尸', desc: '横穿场地不伤人，打爆狂掉金币', color: '#ffe27a' },
  { id: 'split', name: '寄生僵尸', desc: '被打爆后分裂成 2 只小僵尸', color: '#c47bff' },
  { id: 'bomber', name: '炸弹僵尸', desc: '打飞点燃引信，连环炸裂震锅', color: '#ff7a45' },
  { id: 'shielder', name: '盾牌僵尸', desc: '正面防暴盾减伤，绕后或甩鞭破盾', color: '#68d4ff' },
  { id: 'dash', name: '狂奔僵尸', desc: '蓄力瞄准直线冲刺，移动即可躲开', color: '#ff5a4e' },
  { id: 'healer', name: '巫医僵尸', desc: '周期释放翠绿治疗环并加速友军', color: '#6eff9a' },
  { id: 'spitter', name: '酸液僵尸', desc: '远程吐酸液弹，挥锤可反弹反杀', color: '#8dff5e' },
  { id: 'jumper', name: '跳跳僵尸', desc: '抛物线跃进，滞空期间免撞脑子', color: '#ffae52' },
  { id: 'ghost', name: '幽灵僵尸', desc: '周期虚化免物理撞击，元素可命中', color: '#7ce8ff' },
  ...ELITE_DEFS.map(e => ({ id: e.id, name: '★' + e.name, desc: '波中精英小头目，击杀必掉战术补给', color: e.color })),
];

const CODEX_ENTRIES = [
  ...ZOMBIE_ENTRIES.map(z => ({ key: 'z:' + z.id, id: z.id, tab: 'zombies', seenField: 'zombiesSeen', name: z.name, desc: z.desc, color: z.color })),
  ...BOSS_DEFS.map(b => ({ key: 'b:' + b.id, id: b.id, tab: 'bosses', seenField: 'bossesSeen', name: b.name, desc: b.sub + '（半血二阶段狂暴）', color: b.color })),
  ...SWING_RELICS.map(r => ({ key: 'r:' + r.id, id: r.id, tab: 'relics', seenField: 'relicsSeen', name: r.name, desc: r.desc.replace('{v}', String(r.per)), color: '#f3cf6d' })),
  ...SWING_BOSS_RELICS.map(r => ({ key: 'r:' + r.id, id: r.id, tab: 'relics', seenField: 'relicsSeen', name: '★' + r.name, desc: r.desc, color: '#c47bff' })),
  { key: 'r:' + SWING_TWIN.id, id: SWING_TWIN.id, tab: 'relics', seenField: 'relicsSeen', name: SWING_TWIN.name, desc: SWING_TWIN.desc, color: '#ffe27a' },
];

const CODEX_BY_KEY = {};
for (const e of CODEX_ENTRIES) CODEX_BY_KEY[e.key] = e;

function isSeen(data, e) {
  const arr = data && data[e.seenField];
  return Array.isArray(arr) && arr.indexOf(e.id) >= 0;
}

function codexList(data, tab) {
  const claimed = (data && Array.isArray(data.codexClaimed)) ? data.codexClaimed : [];
  return CODEX_ENTRIES
    .filter(e => !tab || e.tab === tab)
    .map(e => {
      const seen = isSeen(data, e);
      const got = claimed.indexOf(e.key) >= 0;
      return { ...e, seen, claimed: got, ready: seen && !got };
    });
}

function codexSummary(data) {
  const all = codexList(data);
  return {
    total: all.length,
    seen: all.filter(x => x.seen).length,
    unclaimed: all.filter(x => x.ready).length,
  };
}

function codexUnclaimedCount(data) {
  return codexSummary(data).unclaimed;
}

function claimCodex(save, key) {
  const e = CODEX_BY_KEY[key];
  if (!e) return { ok: false, reason: 'no-entry' };
  const d = save.data;
  if (!Array.isArray(d.codexClaimed)) d.codexClaimed = [];
  if (!isSeen(d, e)) return { ok: false, reason: 'locked' };
  if (d.codexClaimed.indexOf(key) >= 0) return { ok: false, reason: 'claimed' };
  d.codexClaimed.push(key);
  save.addGems(CODEX_REWARD_GEMS);
  save.mark();
  save.save();
  return { ok: true, gems: CODEX_REWARD_GEMS };
}

function claimAllCodex(save) {
  const ready = codexList(save.data).filter(x => x.ready);
  if (!ready.length) return { ok: false, reason: 'empty', count: 0, gems: 0 };
  const d = save.data;
  if (!Array.isArray(d.codexClaimed)) d.codexClaimed = [];
  let gems = 0;
  for (const e of ready) {
    d.codexClaimed.push(e.key);
    gems += CODEX_REWARD_GEMS;
  }
  save.addGems(gems);
  save.mark();
  save.save();
  return { ok: true, count: ready.length, gems };
}

exports.codexList = codexList;
exports.codexSummary = codexSummary;
exports.codexUnclaimedCount = codexUnclaimedCount;
exports.claimCodex = claimCodex;
exports.claimAllCodex = claimAllCodex;
exports.CODEX_REWARD_GEMS = CODEX_REWARD_GEMS;
exports.CODEX_TABS = CODEX_TABS;
exports.CODEX_ENTRIES = CODEX_ENTRIES;
exports.CODEX_BY_KEY = CODEX_BY_KEY;
};

// ---- src/game/swing.js ----
__modules[25] = function(exports) {
// 「链锤摇摆」的规则层：不涉及任何绘制。
//
// 玩法一句话：手指是支点，一颗沉重的链锤被链子拴在支点上；甩动手指，链锤靠惯性飞出去，
// 把涌来的僵尸扫飞。扫中的僵尸引爆并连锁，爆掉的僵尸变成金币落下。
//
// 与「瞄准发射」「自动攻击」都不同：这里没有按钮、没有冷却，武器的轨迹完全由玩家的手决定。

const { Rng } = __require(18);
const { clamp } = __require(3);
const { SWING, SWING_RELICS, SWING_RELIC_BY_ID, SWING_BOSS_RELICS, SWING_TWIN, RARITY, RARITY_KEYS, SYNERGIES, HERO_FORMS, BOSS_DEFS, ELITE_DEFS, DIFFICULTY_BY_ID, SPECIAL_MODES, CONTRACTS, CONTRACT_BY_ID, ULTIMATES, ULT_CONFIG } = __require(7);
const { talentPower, talentResonance } = __require(12);
const { stageOf } = __require(26);

// 升到下一级需要的经验
function xpNeed(level) { return SWING.xpPerLevel + (level - 1) * SWING.xpGrow; }

// 第 n 波里每颗僵尸的生命倍率：线性增长 × 中后期（第 hpMidWave / hpLateWave 波之后）的平方加压。
// 三个系数都在 SWING 里：这条曲线决定「几锤能敲死一只」，是手感的第一道闸门，调之前先跑数值模拟。
function waveHpMult(n) {
  const base = 1 + SWING.hpGrow * (n - 1);
  const mid = Math.max(0, n - SWING.hpMidWave);
  const late = Math.max(0, n - SWING.hpLateWave);
  return base * (1 + SWING.hpMidGrow * mid * mid + SWING.hpLateGrow * late * late);
}

class Swing {
  constructor(opts) {
    const o = opts || {};
    this.rng = new Rng(o.seed || 1);
    this.field = o.field;                 // { left, right, top, bottom }
    // 场地：没有 world 时就是上面的矩形（主页的展示对局、只传 field 的测试与模拟）。
    // 有 world 时是一个比屏幕大的不规则椭圆，中心在世界原点；field 只用来说明屏幕有多大，镜头视野永远和屏幕一样大
    const w = o.world;
    this.world = w ? {
      wx: w.wx || SWING.worldW, wy: w.wy || SWING.worldH,
      wob2: SWING.worldWob2, wob3: SWING.worldWob3,
      ph2: (w.seed || 0) * 1.7, ph3: (w.seed || 0) * 2.3 + 1,   // 每一关的边界形状略有不同
      k: w.k || SWING.camK,
    } : null;
    // 镜头缩放：小于 1 是拉远，视野比屏幕大，场上看得更全。主页的展示对局（没有 world）保持 1:1
    this.zoom = w ? (w.zoom || SWING.camZoom) : 1;
    this.cam = { x: 0, y: 0 };            // 镜头中心（世界坐标）
    this.camLP = { x: 0, y: 0 };          // 脑子的低通位置：镜头跟它走，抡锤的小幅晃动不会带着画面抖
    // 初始视野：世界场地以原点为中心，镜头也从原点开始
    const vhw = (this.field.right - this.field.left) / 2 / this.zoom;
    const vhh = (this.field.bottom - this.field.top) / 2 / this.zoom;
    this.view = w
      ? { left: -vhw, right: vhw, top: -vhh, bottom: vhh }
      : { left: this.field.left, right: this.field.right, top: this.field.top, bottom: this.field.bottom };
    this.talents = o.talents || {};
    this.talentTiers = o.talentTiers || {};
    this.mode = o.mode || 'normal';
    this.difficulty = DIFFICULTY_BY_ID[o.difficulty] ? o.difficulty : 'normal';
    this.diffDef = DIFFICULTY_BY_ID[this.difficulty];
    this.mods = o.mods || {};
    this.effect = o.effect || 'none';     // 装备链锤的元素特效（每日/好友挑战为 'none'）
    this.weaponType = o.weaponType || 'flail'; // 武器操控流派：flail / sword / boomerang / orbit
    this.projectiles = [];                // 飞剑 / 回旋战刃飞行弹体
    this.orbitAngle = 0;                  // 悬浮剑阵 / 星环公转相位
    this.orbitBlades = [];                // 星环圣刃实时位置表
    this.orbitExpand = 0;                 // 星环点按扩环脉冲（1 -> 0）
    this.orbitBurstCd = 0;
    this.orbitRings = [];                 // 星环 ★3 觉醒滞留雷暴残环
    this.orbitHitMap = new Map();         // 星环/护体飞剑按目标 id 节流冷却
    this.beams = [];                      // 雷电法杖/激光束瞬发光束与余辉
    this.skyStrikes = [];                 // 雷杖 ★3 觉醒天罚落雷特效
    this.drones = [];                     // 哨卫浮游炮无人机实例
    this.droneShots = [];                 // 浮游炮发射的子弹/追踪冰爆弹
    this.focusMark = null;                // 浮游炮点按集火信标 { x, y, timer }
    this.mines = [];                      // 地雷阵已部署感应雷
    this.mineFires = [];                  // 地雷 ★3 觉醒灼烧焦土区
    this.shockwaves = [];                 // 主动引爆震荡波特效
    this.altMove = { x: 0, y: 0 };        // 非链锤模式下拖动摇杆的移动方向
    this.altHoldTimer = 0;                // 非链锤模式按住连发计时
    this.swordSeq = 0;                    // 飞剑连发扇形偏移计数
    this.swordSeqAt = -10;
    this.tapMarks = [];                   // 手动精准点按锁敌准星特效（强化「点哪打哪」反馈）
    this.heroSkin = o.heroSkin || 'classic';
    this.heroShieldBonus = (o.heroBonus && o.heroBonus.shieldBonus) || 0;
    this.heroXpBonus = (o.heroBonus && o.heroBonus.xpBonus) || 0;
    this.ballStar = Math.max(0, Math.min(5, Math.floor(o.ballStar || 0)));
    this.overdriveMode = o.overdriveMode === 'manual' ? 'manual' : 'auto';
    this.overdriveReadySent = false;
    this.overdriveExtend = 0;
    // 满屏清怪大招状态（万剑归宗等 7 大流派专属大招，可自然充能或看激励视频解锁）
    this.ultCharges = 0;
    this.ultCharge = 0;
    this.ultAdLeft = ULT_CONFIG.adMaxPerRun;
    this.ultActive = null;                // { id, name, color, glow, t, dur, nextTick, step, totalSteps }
    this.ultFx = [];                      // 满屏大招视觉实体（飞剑/陨锤/飓风刃/核弹/雷柱）
    this.level = 1;
    this.xp = 0;
    this.pending = 0;                     // 待领取的升级次数
    this.rerolls = SWING.rerolls + Math.floor((this.talents.fury || 0) / 5); // 升级界面刷新次数（战意每 5 级 +1，击杀僵尸王 +1）
    this.adRerollsLeft = SWING.adRerolls; // 每局升级界面看广告额外刷新次数
    // 起始生命：天赋每 5 级加 1 点生命，满级突破每阶额外 +1 点，每日词条可以增减，但至少留 1 点
    const lifeLv = this.talents.life || 0;
    const lifeTier = lifeLv >= 10 ? ((this.talentTiers && this.talentTiers.life) || 0) : 0;
    this.lives = Math.max(1, SWING.lives + Math.floor(lifeLv / 5) + lifeTier + (this.mods.life || 0));
    this.maxLives = this.lives;
    this.relics = {};
    this.bossRelics = [];
    this.synergies = {};                  // 已觉醒的流派组合共鸣
    this.overloads = 0;                   // 强化全部拿满后折算成伤害的升级次数
    this.cleared = false;                 // 是否已经撑过 SWING.waves 波，之后进入无尽模式
    this.wave = 0;
    this.round = 0;
    this.state = 'aim';                   // aim / levelup / bossChoice / over / won
    this.choices = [];
    this.coinCount = 0;
    this.revived = false;
    this.time = 0;
    this.grace = SWING.openGrace * (1 + 0.06 * this.tp('aegis'));      // 开局保护：这段时间里僵尸碰到支点不扣生命
    this.shield = 0;                      // 被击中后的短暂无敌
    this.shieldCount = Math.floor((this.talents.aegis || 0) / 5); // 圣盾天赋每 5 级开局自带 1 层护盾
    this.magnetTimer = 0;                 // 拾取大磁铁后全图吸金币
    this.leechMeter = 0;                  // 狂怒强化累计回血槽
    this.goldKillCount = 0;               // 黄金锤点金震荡计数
    this.whipTimer = 0;                   // 甩鞭蓄势窗口
    this.whipCd = 0;                      // 甩鞭触发冷却
    this.prevCoreDir = null;
    this.prevCoreSpeed = 0;
    this.waveDamaged = false;             // 本波是否受过伤（用于无伤奖励）
    this.waveEvent = '';                  // 本波特殊事件：barrels / doubleGold / swarm
    this.extraGoldAt = -1;
    this.swarmBonus = 0;
    this.combo = 0;                       // 当前连击（短时间内连续引爆）
    this.comboTimer = 0;
    this.maxCombo = 0;
    this.bestSwing = 0;                   // 单次挥击最多扫中的僵尸数
    this.charge = 0;                      // 暴走槽：0~100，连击攒满后进入暴走
    this.overdrive = 0;                   // 暴走还剩多少秒
    this.overdrives = 0;                  // 这一局进入过几次暴走
    this.goldAt = -1;                     // 这一波放到第几颗时出现钱袋僵尸；-1 表示这一波没有
    // 支点：手指的目标位置（target）与实际位置（pivot）分开。
    // 支点用弹簧追随手指，所以手指一甩，支点就获得速度，再通过链子把力传给链锤。
    const px0 = this.world ? 0 : (this.field.left + this.field.right) / 2;
    const py0 = this.world ? 0 : this.field.bottom - SWING.chainLen - 40;
    this.target = { x: px0, y: py0 };
    this.pivot = { x: px0, y: py0, vx: 0, vy: 0 };
    // 摇杆操作：stick 是推杆的偏移（-1~1 的两个分量，推满为 1），stickAnchor 是转圈圆心。
    this.stick = null;
    this.stickAnchor = { x: px0, y: py0 };
    this.stickMean = { x: 0, y: 0 };
    this.walkScale = 1;
    // 链锤：被链子拴住的重锤
    // 链锤自然垂在支点下方：这是甩链锤的起手姿势，也是稳定平衡点
    this.core = { x: this.pivot.x, y: this.pivot.y + SWING.chainLen, vx: 0, vy: 0 };
    // 双锤：第二个锤头，拴在第一个锤头后面。拿到「双锤」之前是 null
    this.twin = false;
    this.core2 = null;
    this.core2Speed = 0;
    this.holding = false;
    this.events = [];
    this.shots = [];                      // 场上的僵尸
    this.coins = [];
    this.bolts = [];                      // 甩动时飞出的火星
    this.barrels = [];                    // 场上的炸药桶
    this.stageObjs = [];                  // 关卡专属机关（墓碑 / 电网 / 石柱）
    this.stageObjTimer = 4.0;
    this.contracts = {};                  // 本局已签的黑市契约
    this.contractOffer = null;            // 非阻塞黑市契约限时横幅
    this.contractsOffered = 0;
    this.seenZombies = {};
    this.seenBosses = {};
    this.seenRelics = {};
    this.pickups = [];                    // 场上的战术补给道具
    this.enemyShots = [];                 // 酸液僵尸吐出的弹丸（可被链锤反杀）
    this.barrelTimer = SWING.barrelGap * 0.55;
    this.spawnTimer = 0;
    this.waveTimer = 0;
    this.stats = {
      kills: 0, bosses: 0, bossLeaks: 0, crits: 0, bounces: 0, maxCombo: 0, coins: 0,
      relics: 0, pickups: 0, damage: 0, shells: 0, maxHit: 0, chainKills: 0,
      whips: 0, knockKills: 0, wallSlams: 0, deflects: 0, barrels: 0, perfectWaves: 0, pickupsGot: 0,
      synergies: 0, contracts: 0, ults: 0,
    };
    // demo：主页标题区里的展示对局。僵尸更密，也不会失败
    this.demo = !!o.demo;
    // 脑核 -> 英雄进化形态（局外「血脉」天赋可提前起始形态）
    this.heroStage = this.calcHeroStage();
    this.godPulseTimer = SWING.godPulseGap;
    this.elitePending = false;
    // 特色模式状态（首领讨伐 / 淘金狂潮）
    this.bossRushIdx = 0;
    this.bossRushTotal = BOSS_DEFS.length;
    this.bossRushWon = false;
    this.bossChoiceQueued = false;
    this.rushTimer = this.mode === 'goldrush' ? SPECIAL_MODES.goldrush.duration : 0;
    this.rushSpawnCd = 0.25;
    if (this.mode === 'bossrush' && !this.demo) this.initBossRush();
    else if (this.mode === 'goldrush' && !this.demo) this.initGoldRush();
    else this.startWave(1);
  }

  get brainShield() { return this.shieldCount > 0; }
  set brainShield(v) { this.shieldCount = v ? Math.max(1, this.shieldCount || 1) : 0; }
  tp(id) { return talentPower(this.talents, this.talentTiers, id); }
  get resAtk() { return talentResonance(this.talents, 'atk').bonus; }
  get resSurv() { return talentResonance(this.talents, 'surv').bonus; }
  get resCtrl() { return talentResonance(this.talents, 'ctrl').bonus; }
  get resEcon() { return talentResonance(this.talents, 'econ').bonus; }
  get overdriveDur() { return SWING.overdriveTime + this.resSurv; }
  get xpMult() { return (1 + 0.05 * this.tp('xp') + this.heroXpBonus) * this.contractMult('xpMult', 1); }
  get whipMult() { return SWING.whipMult * (1 + 0.06 * this.tp('whip')) * (this.effect === 'none' && this.ballStar >= 3 ? 1.15 : 1); }
  get whipWin() { return SWING.whipWindow * (1 + 0.04 * this.tp('whip')); }
  get knockDmgMult() { return (1 + 0.08 * this.tp('knock')) * (this.hasSynergy('bowling_fury') ? 1.55 : 1); }
  get bossDmgMult() { return 1 + 0.06 * this.tp('bossbane'); }
  get breakDmgMult() { return 1 + 0.05 * this.tp('break'); }
  get extraBreak() { return Math.floor((this.talents.break || 0) / 5); }
  get hitShieldDur() { return SWING.hitShield * (1 + 0.08 * this.tp('revive_hp') + this.heroShieldBonus) * (this.contracts && this.contracts.berserk ? 0.5 : 1); }
  get pickupLifeDur() { return SWING.pickupLife * (1 + 0.08 * this.tp('magnet')); }
  get discountMult() { return 1 + 0.10 * this.tp('discount'); }
  contractMult(key, def) {
    let m = def == null ? 1 : def;
    if (!this.contracts) return m;
    for (const id of Object.keys(this.contracts)) {
      const c = CONTRACT_BY_ID[id];
      if (c && typeof c[key] === 'number') m *= c[key];
    }
    return m;
  }
  contractAdd(key) {
    let sum = 0;
    if (!this.contracts) return sum;
    for (const id of Object.keys(this.contracts)) {
      const c = CONTRACT_BY_ID[id];
      if (c && typeof c[key] === 'number') sum += c[key];
    }
    return sum;
  }
  addCharge(n) {
    if (this.overdrive > 0 || !n || n <= 0) return;
    this.charge = Math.min(100, this.charge + n);
    if (this.charge >= 100) {
      if (this.overdriveMode === 'manual') {
        if (!this.overdriveReadySent) {
          this.overdriveReadySent = true;
          this.events.push({ type: 'overdriveReady' });
        }
      } else {
        this.startOverdrive();
      }
    }
  }
  triggerOverdrive() {
    if (this.overdrive > 0 || this.charge < 100) return false;
    this.startOverdrive();
    return true;
  }
  get ultDef() { return ULTIMATES[this.weaponType] || ULTIMATES.flail; }
  addUltCharge(n) {
    if (this.demo || !n || n <= 0) return;
    if (this.ultCharges >= ULT_CONFIG.maxCharges) { this.ultCharge = 0; return; }
    this.ultCharge += n * (1 + (this.mods.ultCharge || 0));
    while (this.ultCharge >= 100 && this.ultCharges < ULT_CONFIG.maxCharges) {
      this.ultCharge -= 100;
      this.ultCharges += 1;
      this.events.push({ type: 'ultReady', name: this.ultDef.name, color: this.ultDef.color, charges: this.ultCharges });
    }
    if (this.ultCharges >= ULT_CONFIG.maxCharges) this.ultCharge = 0;
  }
  grantUltAd() {
    if (this.ultAdLeft <= 0 || this.ultCharges >= ULT_CONFIG.maxCharges) return false;
    this.ultAdLeft -= 1;
    this.ultCharges += 1;
    this.events.push({ type: 'ultReady', name: this.ultDef.name, color: this.ultDef.color, charges: this.ultCharges, ad: true });
    return true;
  }
  castUltimate() {
    if (this.state !== 'aim' || this.ultCharges <= 0 || this.ultActive) return false;
    const def = this.ultDef;
    this.ultCharges -= 1;
    this.stats.ults = (this.stats.ults || 0) + 1;
    this.ultActive = { id: def.id, name: def.name, sub: def.sub || '', color: def.color, glow: def.glow, t: 0, dur: def.dur, nextTick: 0.14, step: 0, flash: 1, megaDone: false };
    this.ultFx = [];
    // 施放期间免疫贴脸伤并清掉敌方弹幕，保证大招释放永远爽快不暴毙
    this.shield = Math.max(this.shield, def.dur + 0.3);
    this.enemyShots = this.enemyShots.filter(e => e.deflected);
    // 瞬时清屏震波：破除全场铁锅/骨盾/前盾，让随后弹雨直接秒杀
    for (const o of this.shots) {
      if (o.dead || o.fresh > 0) continue;
      if (o.shell > 0) {
        this.stats.shells += o.shell;
        this.events.push({ type: 'crack', x: o.x, y: o.y, left: 0, n: o.shell, byChain: true });
        o.shell = 0;
      }
      if (o.boneShield > 0) {
        this.events.push({ type: 'crack', x: o.x, y: o.y, left: 0, n: o.boneShield, byChain: true });
        o.boneShield = 0;
      }
      if (o.frontShield) o.frontShield = false;
    }
    this.events.push({ type: 'ultCast', id: def.id, name: def.name, color: def.color, x: this.pivot.x, y: this.pivot.y });
    return true;
  }
  _ultStrikeArea(cx, cy, r, dmgMul, slowAmt) {
    const dmg = this.atk * dmgMul * (1 + (this.mods.ultDmg || 0));
    for (const o of this.shots) {
      if (o.dead || o.fresh > 0) continue;
      const d = Math.hypot(o.x - cx, o.y - cy);
      if (d <= r + o.r) {
        if (o.shell > 0) { this.stats.shells += o.shell; o.shell = 0; }
        if (o.boneShield > 0) o.boneShield = 0;
        if (o.frontShield) o.frontShield = false;
        const vsBoss = o.boss || o.elite ? this.bossDmgMult * 0.72 : 1;
        const hitD = dmg * vsBoss;
        o.hp -= hitD; o.hitFlash = 0.14; this.stats.damage += hitD;
        if (hitD > (this.stats.maxHit || 0)) this.stats.maxHit = Math.round(hitD);
        if (slowAmt) { o.slowTimer = Math.max(o.slowTimer || 0, 1.0); o.slowAmt = Math.max(o.slowAmt || 0, slowAmt); }
        if (o.hp <= 0) this.explode(o, 1, true);
      }
    }
    for (const b of this.barrels) {
      if (!b.dead && Math.hypot(b.x - cx, b.y - cy) <= r + b.r) this.detonateBarrel(b, 0);
    }
    for (const e of this.enemyShots) {
      if (!e.dead && !e.deflected && Math.hypot(e.x - cx, e.y - cy) <= r + e.r) e.dead = true;
    }
  }
  _pickUltPos(margin) {
    const live = this.shots.filter(o => !o.dead && !(o.fresh > 0));
    if (live.length > 0 && this.rng.chance(0.75)) {
      const z = live[Math.floor(this.rng.next() * live.length)];
      return { x: z.x + this.rng.range(-24, 24), y: z.y + this.rng.range(-24, 24) };
    }
    const v = this.view || this.field;
    const m = margin || 40;
    return {
      x: this.rng.range(v.left + m, Math.max(v.left + m + 1, v.right - m)),
      y: this.rng.range(v.top + m + 40, Math.max(v.top + m + 41, v.bottom - m)),
    };
  }
  updateUlt(dt) {
    // 手动精准点按准星淡出
    if (this.tapMarks && this.tapMarks.length) {
      for (let i = this.tapMarks.length - 1; i >= 0; i--) {
        this.tapMarks[i].t += dt;
        if (this.tapMarks[i].t >= this.tapMarks[i].dur) this.tapMarks.splice(i, 1);
      }
    }
    // 推进大招视觉实体生命周期
    for (let i = this.ultFx.length - 1; i >= 0; i--) {
      const f = this.ultFx[i];
      f.t += dt;
      if (f.kind === 'sword' || f.kind === 'missile') {
        const k = Math.min(1, f.t / Math.max(0.01, f.dur));
        f.x = f.sx + (f.tx - f.sx) * k;
        f.y = f.sy + (f.ty - f.sy) * k;
        if (!f.hit && k >= 0.82) {
          f.hit = true;
          this._ultStrikeArea(f.tx, f.ty, f.r, f.dmgMul, f.kind === 'missile' ? 0.55 : 0);
          if (f.ultId === 'sword' && this.rng.chance(0.45)) {
            this.ultFx.push({
              kind: 'slash', ultId: 'sword', x: f.tx, y: f.ty, ang: f.ang, len: 130 * this.walkScale,
              t: 0, dur: 0.24, color: f.color,
            });
          }
          if (f.big || this.rng.chance(0.35)) {
            this.events.push({ type: 'ultImpact', id: f.ultId, x: f.tx, y: f.ty, color: f.color, r: f.r, big: !!f.big });
          }
        }
      } else if (f.kind === 'giantSword') {
        const k = Math.min(1, f.t / Math.max(0.01, f.dur));
        const slam = Math.min(1, k / 0.42);
        const ease = slam * slam;
        f.y = f.sy + (f.ty - f.sy) * ease;
        if (!f.hit && slam >= 1) {
          f.hit = true;
          this._ultStrikeArea(f.tx, f.ty, 360 * this.walkScale, 5.2, 0.35);
          this.ultFx.push({ kind: 'ring', ultId: 'sword', x: f.tx, y: f.ty, r: 460 * this.walkScale, t: 0, dur: 0.58, color: '#68f2e8' });
          this.events.push({ type: 'ultImpact', id: 'sword', x: f.tx, y: f.ty, color: '#e2ffff', r: 280 * this.walkScale, big: true });
        }
      } else if (f.kind === 'glaive') {
        f.ang += dt * (f.spd || 5.2);
        const k = Math.min(1, f.t / Math.max(0.01, f.dur));
        const rad = (0.28 + 0.72 * Math.sin(k * Math.PI)) * f.orbitR;
        f.x = this.pivot.x + Math.cos(f.ang) * rad;
        f.y = this.pivot.y + Math.sin(f.ang) * rad;
        f.spin += dt * 32;
      }
      if (f.t >= f.dur) this.ultFx.splice(i, 1);
    }
    const u = this.ultActive;
    if (!u) return;
    u.t += dt;
    if (u.flash > 0) u.flash = Math.max(0, u.flash - dt * 3.8);
    // 清空敌方未反弹弹幕
    this.enemyShots = this.enemyShots.filter(e => e.deflected);
    const v = this.view || this.field;
    const vcx = (v.left + v.right) / 2, vcy = (v.top + v.bottom) / 2;
    const vw = Math.max(320, v.right - v.left), vh = Math.max(500, v.bottom - v.top);
    if (u.id === 'sword') {
      // 万剑归宗：巨型天剑镇场 + 64 柄灵剑分波斜雨齐坠 + 满屏纵横剑痕
      if (!u.megaDone) {
        u.megaDone = true;
        this.ultFx.push({
          kind: 'giantSword', ultId: 'sword', x: vcx, sx: vcx, tx: vcx,
          sy: vcy - vh * 0.62, y: vcy - vh * 0.62, ty: vcy + 20 * this.walkScale,
          ang: Math.PI / 2, r: 360 * this.walkScale, t: 0, dur: 1.05, color: u.color, hit: false,
        });
        // 首波 6 道全屏贯杀剑痕
        for (let k = 0; k < 6; k++) {
          this.ultFx.push({
            kind: 'slash', ultId: 'sword',
            x: vcx + this.rng.range(-vw * 0.3, vw * 0.3),
            y: vcy + this.rng.range(-vh * 0.3, vh * 0.3),
            ang: this.rng.range(-0.9, 0.9),
            len: Math.max(vw, vh) * 1.15,
            t: 0, dur: 0.42, color: u.color,
          });
        }
      }
      while (u.step < 64 && u.t >= u.nextTick) {
        u.nextTick += 0.055;
        // 每波齐发 4 柄高速飞剑形成密不透风的剑雨幕墙
        for (let b = 0; b < 4 && u.step < 64; b++) {
          u.step += 1;
          const tgt = this._pickUltPos(20);
          const diag = u.step % 3 === 0 ? Math.PI * 0.5 + this.rng.range(-0.35, 0.35)
            : u.step % 3 === 1 ? Math.PI * 0.32 + this.rng.range(-0.22, 0.22)
              : Math.PI * 0.68 + this.rng.range(-0.22, 0.22);
          const dist = Math.max(vw, vh) * 0.72;
          const sx = tgt.x - Math.cos(diag) * dist, sy = tgt.y - Math.sin(diag) * dist;
          this.ultFx.push({
            kind: 'sword', ultId: 'sword', sx, sy, x: sx, y: sy, tx: tgt.x, ty: tgt.y,
            ang: diag, r: 96 * this.walkScale, dmgMul: 1.9,
            t: 0, dur: 0.28 + this.rng.range(0, 0.12), color: u.color, hit: false,
          });
        }
        if (u.step % 16 === 0) {
          this.ultFx.push({ kind: 'ring', ultId: 'sword', x: vcx, y: vcy, r: vw * 1.05, t: 0, dur: 0.52, color: u.color });
          this.events.push({ type: 'swordFire', x: vcx, y: vcy });
        }
      }
      if (u.step >= 64 && u.t >= u.dur - 0.35 && u.step < 65) {
        u.step = 65;
        this._ultStrikeArea(vcx, vcy, Math.max(vw, vh) * 0.75, 2.8, 0.2);
        this.ultFx.push({ kind: 'ring', ultId: 'sword', x: vcx, y: vcy, r: Math.max(vw, vh) * 0.75, t: 0, dur: 0.48, color: '#ffffff' });
        this.events.push({ type: 'ultImpact', id: 'sword', x: vcx, y: vcy, color: u.color, r: 260, big: true });
      }
    } else if (u.id === 'flail') {
      // 天崩陨锤：12 道巨型金焰锤影依次重砸全场 + 终极中央灭世陨锤
      while (u.step < 12 && u.t >= u.nextTick) {
        u.nextTick += 0.11;
        u.step += 1;
        const tgt = this._pickUltPos(38);
        this.ultFx.push({ kind: 'meteor', ultId: 'flail', x: tgt.x, y: tgt.y, r: 165 * this.walkScale, t: 0, dur: 0.52, color: u.color });
        this._ultStrikeArea(tgt.x, tgt.y, 165 * this.walkScale, 3.8, 0.3);
        this.events.push({ type: 'ultImpact', id: 'flail', x: tgt.x, y: tgt.y, color: u.color, r: 165 * this.walkScale, big: true });
      }
      if (!u.megaDone && u.t >= u.dur - 0.55) {
        u.megaDone = true;
        this.ultFx.push({ kind: 'meteor', ultId: 'flail', x: vcx, y: vcy, r: 340 * this.walkScale, t: 0, dur: 0.65, color: '#ffe27a', mega: true });
        this._ultStrikeArea(vcx, vcy, 360 * this.walkScale, 5.5, 0.4);
        this.events.push({ type: 'ultImpact', id: 'flail', x: vcx, y: vcy, color: '#ffe27a', r: 340 * this.walkScale, big: true });
      }
    } else if (u.id === 'boomerang') {
      // 八荒飓风刃：12 道巨型金刃卷起满屏双层龙卷风聚怪吸金绞杀
      if (u.step === 0) {
        u.step = 1;
        for (let i = 0; i < 12; i++) {
          this.ultFx.push({
            kind: 'glaive', ultId: 'boomerang', ang: i * (Math.PI * 2 / 12),
            orbitR: (i % 2 === 0 ? 290 : 185) * this.walkScale, spd: i % 2 === 0 ? 5.2 : -6.6,
            x: this.pivot.x, y: this.pivot.y, spin: 0, t: 0, dur: u.dur, color: u.color,
          });
        }
        for (const c of this.coins) c.pull = true;
        for (const pk of this.pickups) if (!pk.done) this.collectPickup(pk);
      }
      if (u.t >= u.nextTick) {
        u.nextTick += 0.16;
        for (const o of this.shots) {
          if (o.dead || o.fresh > 0 || o.boss || o.kind === 'gold') continue;
          const dx = this.pivot.x - o.x, dy = this.pivot.y - o.y;
          const d = Math.hypot(dx, dy) || 1;
          o.x += (dx / d) * 44; o.y += (dy / d) * 44;
        }
        this.ultFx.push({ kind: 'ring', ultId: 'boomerang', x: this.pivot.x, y: this.pivot.y, r: 340 * this.walkScale, t: 0, dur: 0.36, color: u.color });
        this._ultStrikeArea(this.pivot.x, this.pivot.y, 380 * this.walkScale, 1.85, 0.28);
        this.events.push({ type: 'ultImpact', id: 'boomerang', x: this.pivot.x, y: this.pivot.y, color: u.color, r: 280 * this.walkScale });
      }
    } else if (u.id === 'orbit') {
      // 星河陨落阵：三层逆旋星环连爆 12 道全屏雷霆震波
      if (!u.megaDone) {
        u.megaDone = true;
        for (let i = 0; i < 18; i++) {
          this.ultFx.push({
            kind: 'glaive', ultId: 'orbit', ang: i * (Math.PI * 2 / 18),
            orbitR: (140 + (i % 3) * 95) * this.walkScale, spd: i % 2 === 0 ? 4.8 : -5.6,
            x: this.pivot.x, y: this.pivot.y, spin: 0, t: 0, dur: u.dur, color: u.color,
          });
        }
      }
      while (u.step < 12 && u.t >= u.nextTick) {
        u.nextTick += 0.13;
        u.step += 1;
        const rad = (140 + (u.step % 4) * 92) * this.walkScale;
        this.ultFx.push({ kind: 'ring', ultId: 'orbit', x: this.pivot.x, y: this.pivot.y, r: rad, t: 0, dur: 0.52, color: u.color });
        this._ultStrikeArea(this.pivot.x, this.pivot.y, rad, 2.35, 0.4);
        this.events.push({ type: 'ultImpact', id: 'orbit', x: this.pivot.x, y: this.pivot.y, color: u.color, r: rad, big: u.step % 4 === 0 });
      }
    } else if (u.id === 'beam') {
      // 九天神雷劫：24 道天罚巨雷柱 + 12 道贯通全场高能蓝白雷光束
      while (u.step < 24 && u.t >= u.nextTick) {
        u.nextTick += 0.08;
        for (let b = 0; b < 2 && u.step < 24; b++) {
          u.step += 1;
          const tgt = this._pickUltPos(24);
          this.skyStrikes.push({ x: tgt.x, y: tgt.y, life: 0.44, maxLife: 0.44, big: true, seed: u.step * 17 });
          this._ultStrikeArea(tgt.x, tgt.y, 128 * this.walkScale, 2.9, 0.48);
          if (u.step % 2 === 0) {
            const ba = (u.step / 24) * Math.PI * 2;
            const rng = Math.max(vw, vh) * 0.95;
            const bx = this.pivot.x + Math.cos(ba) * rng, by = this.pivot.y + Math.sin(ba) * rng;
            this.beams.push({ x1: this.pivot.x, y1: this.pivot.y, x2: bx, y2: by, w: 38 * this.walkScale, life: 0.34, maxLife: 0.34, od: false });
            this.strikeCircle(this.pivot.x, this.pivot.y, bx, by, 32 * this.walkScale, Math.cos(ba), Math.sin(ba), 2.5 * (1 + (this.mods.ultDmg || 0)), { noKnock: true, hitSet: new Set() });
          }
          if (u.step % 4 === 0) this.events.push({ type: 'ultImpact', id: 'beam', x: tgt.x, y: tgt.y, color: u.color, r: 128 * this.walkScale, big: true });
        }
      }
    } else if (u.id === 'drone') {
      // 极寒歼灭阵：36 枚追踪冰爆导弹从四方齐射冰封全场
      while (u.step < 36 && u.t >= u.nextTick) {
        u.nextTick += 0.068;
        for (let b = 0; b < 3 && u.step < 36; b++) {
          u.step += 1;
          const tgt = this._pickUltPos(24);
          const sa = (u.step / 36) * Math.PI * 2;
          const sx = this.pivot.x + Math.cos(sa) * 90 * this.walkScale;
          const sy = this.pivot.y + Math.sin(sa) * 90 * this.walkScale;
          this.ultFx.push({
            kind: 'missile', ultId: 'drone', sx, sy, x: sx, y: sy, tx: tgt.x, ty: tgt.y,
            ang: Math.atan2(tgt.y - sy, tgt.x - sx), r: 132 * this.walkScale, dmgMul: 2.35,
            t: 0, dur: 0.34 + this.rng.range(0, 0.1), color: u.color, hit: false,
          });
        }
      }
      if (!u.megaDone && u.t >= u.dur - 0.5) {
        u.megaDone = true;
        this.ultFx.push({ kind: 'ring', ultId: 'drone', x: vcx, y: vcy, r: Math.max(vw, vh) * 0.72, t: 0, dur: 0.55, color: '#a8f2ff' });
        this._ultStrikeArea(vcx, vcy, Math.max(vw, vh) * 0.72, 2.8, 0.75);
        this.events.push({ type: 'ultImpact', id: 'drone', x: vcx, y: vcy, color: u.color, r: 260, big: true });
      }
    } else if (u.id === 'mine') {
      // 末日核爆：14 枚重型爆弹覆盖轰炸 + 终极全屏核爆波
      while (u.step < 14 && u.t >= u.nextTick) {
        u.nextTick += 0.088;
        u.step += 1;
        const tgt = this._pickUltPos(36);
        const br = 178 * this.walkScale;
        this.ultFx.push({ kind: 'nuke', ultId: 'mine', x: tgt.x, y: tgt.y, r: br, t: 0, dur: 0.58, color: u.color });
        this.mineFires.push({ x: tgt.x, y: tgt.y, r: br * 0.65, life: 1.8, maxLife: 1.8, tick: 0 });
        if (this.mineFires.length > 10) this.mineFires.shift();
        this._ultStrikeArea(tgt.x, tgt.y, br, 3.6, 0);
        this.events.push({ type: 'ultImpact', id: 'mine', x: tgt.x, y: tgt.y, color: u.color, r: br, big: true });
      }
      if (!u.megaDone && u.t >= u.dur - 0.55) {
        u.megaDone = true;
        const bigR = Math.max(vw, vh) * 0.85;
        u.flash = 0.85;
        this.ultFx.push({ kind: 'nuke', ultId: 'mine', x: vcx, y: vcy, r: bigR, t: 0, dur: 0.72, color: '#fff2b0', mega: true });
        this._ultStrikeArea(vcx, vcy, bigR, 4.8, 0);
        this.events.push({ type: 'ultImpact', id: 'mine', x: vcx, y: vcy, color: '#ffe59c', r: bigR, big: true });
      }
    }
    if (u.t >= u.dur) this.ultActive = null;
  }
  acceptContract(id) {
    const def = CONTRACT_BY_ID[id];
    if (!def || !this.contractOffer || this.contractOffer.choices.indexOf(id) < 0) return false;
    this.contracts[id] = true;
    this.stats.contracts = (this.stats.contracts || 0) + 1;
    this.contractOffer = null;
    if (def.lifeDelta) {
      this.maxLives = Math.max(1, this.maxLives + def.lifeDelta);
      if (this.lives > this.maxLives) this.lives = this.maxLives;
    }
    this.events.push({ type: 'contract', id: def.id, name: def.name, desc: def.desc, color: def.color });
    return true;
  }
  dismissContract() { this.contractOffer = null; }

  // ---- 由强化、天赋、链锤被动推导出的数值 ----
  lv(id) { return this.relics[id] || 0; }
  hasBoss(id) { return this.bossRelics.indexOf(id) >= 0; }
  // 僵尸王强化可以叠层：第一层是牌面上写的效果，之后每层递减（见 SWING_BOSS_RELICS 的 max）
  bossCount(id) { let n = 0; for (const b of this.bossRelics) if (b === id) n++; return n; }
  // 第一层给足，之后每层只给一部分：n 层时的倍率 = 1 + 满额 + 递减 × (n − 1)
  stack(id, full, extra) { const n = this.bossCount(id); return n <= 0 ? 1 : 1 + full + extra * (n - 1); }
  // 脑核 -> 英雄人物进化属性（局外「血脉」天赋每级放大 6%，突破阶数再放大，每 3 级提前一阶）
  get evolveShift() { return Math.floor((this.talents.evolve || 0) / 3); }
  get evolveScale() { return 1 + 0.06 * this.tp('evolve'); }
  calcHeroStage() {
    const shift = this.evolveShift;
    let st = 0;
    for (let i = 0; i < HERO_FORMS.length; i++) {
      if (this.level >= HERO_FORMS[i].minLevel) st = i;
    }
    return Math.min(HERO_FORMS.length - 1, st + shift);
  }
  get heroForm() { return HERO_FORMS[this.heroStage] || HERO_FORMS[0]; }
  checkHeroEvolution() {
    const next = this.calcHeroStage();
    if (next <= this.heroStage) return;
    this.heroStage = next;
    const form = this.heroForm;
    if (next === 2 && this.overdrive <= 0) {
      this.addCharge(25);
    } else if (next === 3) {
      this.brainShield = true;
    } else if (next >= 4) {
      this.brainShield = true;
      if (this.overdrive <= 0) this.addCharge(50);
      for (const o of this.shots) {
        if (!o.dead && o.shell > 0 && Math.hypot(o.x - this.pivot.x, o.y - this.pivot.y) < 260) {
          this.stats.shells += o.shell;
          this.events.push({ type: 'crack', x: o.x, y: o.y, left: 0, n: o.shell, byChain: true });
          o.shell = 0;
        }
      }
    }
    // 进化爆气：震退周围僵尸
    for (const o of this.shots) {
      if (o.dead || o.fresh > 0 || o.kind === 'gold') continue;
      const dx = o.x - this.pivot.x, dy = o.y - this.pivot.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d < 240 && !o.boss) this.applyKnock(o, dx / d, dy / d, 1900, true);
    }
    this.events.push({ type: 'heroEvolve', stage: next, name: form.name, color: form.color, x: this.pivot.x, y: this.pivot.y });
  }
  get atk() {
    return SWING.damage * (1 + 0.15 * this.lv('sharp')) * (1 + (this.mods.atk || 0)) * (1 + 0.08 * this.tp('sharp'))
      * (1 + this.resAtk)
      * (1 + this.heroForm.atk * this.evolveScale)
      * this.stack('boss_power', 0.6, 0.35) * this.overload
      * (this.overdrive > 0 ? SWING.overdriveAtk * (this.hasSynergy('blood_god') ? 1.2 : 1) : 1)
      * this.contractMult('atkMult', 1);
  }
  // 链条长度：只有每日词条能改。僵尸王强化里曾经有「链条加长」，实测对匀速画圈的打法是陷阱
  // （链子越长链锤越甩不快，伤害越低），已经换成只放大链锤
  get chainLen() { return SWING.chainLen * (this.mods.reach || 1); }
  // 第二个锤头的链长：同样跟着每日词条伸缩
  get chain2Len() { return SWING.chain2Len * (this.mods.reach || 1); }
  // 麒麟臂：手臂的拖拽更有力，链锤更容易被甩到高速（高速才有高伤害）。
  // 麒麟臂天赋每级 +4%，与局内强化、进化加成相加后最多 3.8 倍
  get handBoost() {
    return Math.min(3.8, 1 + 0.12 * this.lv('wind') + 0.04 * this.tp('bounce') + this.heroForm.hand * this.evolveScale + (this.stack('boss_swift', 0.4, 0.2) - 1));
  }
  get coreSize() {
    return SWING.coreSize * (1 + 0.14 * this.lv('giant')) * (1 + 0.02 * this.tp('balls'))
      * this.stack('boss_reach', 0.45, 0.2) * (this.mods.size || 1) * (this.overdrive > 0 ? SWING.overdriveSize : 1);
  }
  get critChance() {
    return Math.min(0.85, SWING.critChance + 0.06 * this.lv('scope') + 0.015 * this.tp('crit') + this.heroForm.crit * this.evolveScale + (this.mods.crit || 0) + this.contractAdd('crit'));
  }
  get critMult() { return SWING.critMult + 0.30 * this.lv('heavy') + 0.06 * this.tp('crit') + (this.mods.critMult || 0) + this.contractAdd('critMult'); }
  get luck() { return 0.02 * this.tp('luck') + (this.mods.luck || 0); }
  // 局内金币倍率：拾荒天赋与财运共鸣统一在结算 finishRun() 中乘算，避免双重平方膨胀
  get goldMult() { return (1 + 0.20 * this.lv('magnet') + (this.mods.gold || 0) + 0.8 * this.bossCount('boss_magnet')) * this.contractMult('coinMult', 1); }
  // 爆炸波及半径：连锁强化、爆破天赋、进化加成、每日词条、暴走都会放大它
  get blastRadius() {
    return SWING.chainRadius * (1 + 0.25 * this.lv('chain') + 0.03 * this.tp('blast') + this.heroForm.blast * this.evolveScale + (this.mods.chain || 0)) * (this.overdrive > 0 ? SWING.overdriveChain : 1);
  }
  // 暴走时慢速也能打爆僵尸；操控共鸣进一步降低命中速度门槛
  get hitSpeed() { return (this.overdrive > 0 ? SWING.minHitSpeed * 0.5 : SWING.minHitSpeed) * (1 - this.resCtrl); }
  // 僵尸的基准速度：每日词条、主线难度与黑市契约共同调整
  get shotSpeedBase() { return SWING.shotSpeed * (1 + (this.mods.shotSpeed || 0)) * this.diffDef.spdMult * this.contractMult('spdMult', 1); }
  // 僵尸的生命倍率：每日词条、主线难度与黑市契约共同调整
  get shotHpBase() { return (1 + (this.mods.shotHp || 0)) * this.diffDef.hpMult * this.contractMult('hpMult', 1); }
  // 强化全部拿满之后，多出来的升级折算成伤害：无尽模式里玩家还在成长
  get overload() { return 1 + SWING.overload * (this.overloads || 0); }
  // 元素与流派衍生数值
  get arcTargets() { return (this.effect === 'shock' ? 2 + (this.ballStar >= 3 ? 1 : 0) : 0) + this.lv('arc'); }
  get frostRatio() { return Math.min(0.45, (this.effect === 'frost' ? 0.28 : 0) + this.lv('frost') * 0.08); }
  get burnRate() { return (this.effect === 'burn' ? 0.22 : 0) + this.lv('fire') * 0.18; }
  get chargeMult() { return 1 + this.lv('leech') * 0.12 + 0.05 * this.tp('fury'); }
  get blastBonus() { return this.hasSynergy('blast_master') ? 1.25 : 1; }
  get coinMagnetR() {
    return ((SWING.coinMagnetR + this.lv('magnet') * 45) * (this.effect === 'gale' ? 1.35 : 1) + this.bossCount('boss_magnet') * 70) * (1 + 0.08 * this.tp('magnet')) * (this.hasSynergy('mag_storm') ? 1.6 : 1);
  }
  hasSynergy(id) { return !!(this.synergies && this.synergies[id]); }
  checkSynergies() {
    for (const syn of SYNERGIES) {
      if (this.synergies[syn.id]) continue;
      if (syn.need(this)) {
        this.synergies[syn.id] = true;
        this.stats.synergies = (this.stats.synergies || 0) + 1;
        this.events.push({ type: 'synergy', id: syn.id, name: syn.name, desc: syn.desc, color: syn.color });
      }
    }
  }

  // ---- 输入 ----
  // 手指按下或移动：记下手指想去的位置。支点会在下一帧朝它加速。
  setPivot(x, y) {
    this.holding = true;
    this.target.x = x; this.target.y = y;
    this.clampPoint(this.target, this.world ? SWING.guardRadius : 0);
  }
  // 手指在屏幕上的位置：按当前镜头换算成世界坐标。镜头有死区，手指小幅移动时镜头不动，换算不会漂；
  // 手指拖出死区后镜头按比例跟过去一部分，脑子仍停在手指下面，同时把更远的世界带进屏幕，边界够得着
  setPointer(sx, sy) { this.setPivot(this.view.left + sx / this.zoom, this.view.top + sy / this.zoom); }
  release() { this.holding = false; this.stick = null; }

  setStick(dx, dy) {
    if (!this.holding || !this.stick) {
      this.stickMean.x = 0; this.stickMean.y = 0;
      this.stick = { x: 0, y: 0 };
    }
    this.holding = true;
    const r = SWING.stickRadius * this.walkScale || 1;
    let x = dx / r, y = dy / r;
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    this.stick.x = x; this.stick.y = y;
    this.placeStick();
  }
  get stickGain() { return SWING.stickRadius * this.walkScale * SWING.stickGain; }
  placeStick() {
    const k = this.stickGain, st = this.stick, a = this.stickAnchor;
    this.target.x = a.x + st.x * k; this.target.y = a.y + st.y * k;
    this.clampPoint(this.target, this.world ? SWING.guardRadius : 0);
  }

  // ---- 场地 ----
  // 世界场地在角度 a 处的半径：椭圆，再叠两瓣起伏，边界就不是规整的圆或方框
  worldR(a) {
    const w = this.world;
    const c = Math.cos(a), s = Math.sin(a);
    const base = (w.wx * w.wy) / Math.sqrt((w.wy * c) * (w.wy * c) + (w.wx * s) * (w.wx * s));
    return base * (1 + w.wob2 * Math.sin(2 * a + w.ph2) + w.wob3 * Math.sin(3 * a + w.ph3));
  }

  // 世界场地在角度 a 处的朝外法线（边界有起伏，法线不是径向）
  worldNormal(a) {
    const e = 0.002;
    const dR = (this.worldR(a + e) - this.worldR(a - e)) / (2 * e);
    const R = this.worldR(a);
    const nx = R * Math.cos(a) + dR * Math.sin(a), ny = R * Math.sin(a) - dR * Math.cos(a);
    const len = Math.hypot(nx, ny) || 1;
    return { x: nx / len, y: ny / len };
  }

  // 把一个点拉回场地内（pad 是离边界至少多远）。被拉回来了就返回边界在那一处的朝外法线，否则返回 null
  clampPoint(p, pad) {
    if (!this.world) {
      const f = this.field;
      let n = null;
      if (p.x < f.left + pad) { p.x = f.left + pad; n = { x: -1, y: 0 }; }
      else if (p.x > f.right - pad) { p.x = f.right - pad; n = { x: 1, y: 0 }; }
      if (p.y < f.top + pad) { p.y = f.top + pad; if (!n) n = { x: 0, y: -1 }; }
      else if (p.y > f.bottom - pad) { p.y = f.bottom - pad; if (!n) n = { x: 0, y: 1 }; }
      return n;
    }
    const d = Math.hypot(p.x, p.y);
    const a = Math.atan2(p.y, p.x);
    const lim = Math.max(1, this.worldR(a) - pad);
    if (d <= lim) return null;
    p.x = Math.cos(a) * lim; p.y = Math.sin(a) * lim;
    return this.worldNormal(a);
  }

  // 链锤撞到场地边界：拉回场内并反弹，溅出火花。返回有没有撞到
  bounceCore(c, R) {
    const f = this.field, pad = 6;
    if (!this.world) {
      let hit = false;
      if (c.x - R < f.left + pad) { c.x = f.left + pad + R; c.vx = Math.abs(c.vx) * 0.7; this.events.push({ type: 'wall', x: f.left + pad, y: c.y }); hit = true; }
      else if (c.x + R > f.right - pad) { c.x = f.right - pad - R; c.vx = -Math.abs(c.vx) * 0.7; this.events.push({ type: 'wall', x: f.right - pad, y: c.y }); hit = true; }
      if (c.y - R < f.top + pad) { c.y = f.top + pad + R; c.vy = Math.abs(c.vy) * 0.7; this.events.push({ type: 'wall', x: c.x, y: f.top + pad }); hit = true; }
      else if (c.y + R > f.bottom - pad) { c.y = f.bottom - pad - R; c.vy = -Math.abs(c.vy) * 0.7; this.events.push({ type: 'wall', x: c.x, y: f.bottom - pad }); hit = true; }
      return hit;
    }
    const n = this.clampPoint(c, R + pad);
    if (!n) return false;
    const vn = c.vx * n.x + c.vy * n.y;
    if (vn > 0) { c.vx -= 1.7 * vn * n.x; c.vy -= 1.7 * vn * n.y; }
    this.events.push({ type: 'wall', x: c.x + n.x * R, y: c.y + n.y * R });
    return true;
  }

  // 僵尸离场地太远：矩形场地看四条边；世界场地看离脑子多远（僵尸从屏幕外走进来，离脑子最远也不到 900）
  tooFar(s) {
    if (!this.world) {
      const f = this.field, m = 160;
      return s.x < f.left - m || s.x > f.right + m || s.y < f.top - m || s.y > f.bottom + m;
    }
    const dx = s.x - this.pivot.x, dy = s.y - this.pivot.y;
    return dx * dx + dy * dy > SWING.farLimit * SWING.farLimit;
  }

  // 金币落到多低就收进袋里：矩形场地是场地底边，世界场地是视野底边
  floorY() { return this.world ? this.view.bottom : this.field.bottom; }

  // 镜头：旧版按比例跟着脑子的低通位置走（镜头 = camLP × camK），但加了一道死区：
  // 脑子在屏幕上离镜头中心没超过 camDeadX / camDeadY 时镜头完全不动，抡锤转圈不会带着画面抖；
  // 走出死区镜头才滑过去。跟的是按比例的位置，所以手指/摇杆到脑子的换算关系不变：
  // 屏幕上脑子的位移仍约等于手指位移，世界边界也够得着（见 stickGain 和 setPointer）。
  // 视野比屏幕大（zoom < 1），拉远之后场上看得更全，镜头移动折算到屏幕上也没那么明显。
  // 最后还有一道硬约束：不管镜头多滞后，脑子都留在屏幕里。
  updateCamera(dt) {
    if (!this.world) return;
    const p = this.pivot, f = this.field;
    const z = this.zoom;
    const hw = (f.right - f.left) / 2 / z;       // 视野半宽（世界坐标）
    const hh = (f.bottom - f.top) / 2 / z;
    const a = 1 - Math.exp(-dt / SWING.camLag);
    // 低通：抡锤时脑子的高频小晃动被滤掉，镜头只跟稳定的位移
    const lp = this.camLP;
    lp.x += (p.x - lp.x) * a;
    lp.y += (p.y - lp.y) * a;
    // 按比例跟随：镜头滑到脑子低通位置的这个比例处（不是 1:1，屏幕上脑子会比手指走得少一点）
    const tx = lp.x * this.world.k, ty = lp.y * this.world.k;
    // 死区：脑子离镜头中心没超过阈值就不动手机器；屏幕上极窄的对局也至少留出余量
    const deadX = Math.min(SWING.camDeadX / z, hw * 0.55);
    const deadY = Math.min(SWING.camDeadY / z, hh * 0.5);
    const dx = p.x - this.cam.x, dy = p.y - this.cam.y;
    if (dx > deadX || dx < -deadX || dy > deadY || dy < -deadY) {
      this.cam.x += (tx - this.cam.x) * a;
      this.cam.y += (ty - this.cam.y) * a;
    }
    // 硬约束：脑子离屏幕边缘至少 camMargin 像素
    const mx = Math.max(40 / z, hw - SWING.camMargin / z);
    const my = Math.max(60 / z, hh - SWING.camMargin / z);
    if (p.x - this.cam.x > mx) this.cam.x = p.x - mx;
    else if (p.x - this.cam.x < -mx) this.cam.x = p.x + mx;
    if (p.y - this.cam.y > my) this.cam.y = p.y - my;
    else if (p.y - this.cam.y < -my) this.cam.y = p.y + my;
    const v = this.view;
    v.left = this.cam.x - hw; v.right = this.cam.x + hw;
    v.top = this.cam.y - hh; v.bottom = this.cam.y + hh;
  }

  // 屏幕尺寸变了（网页版里窗口大小、手机地址栏收起都会变）：field 只用来说明屏幕有多大，
  // 视野每帧由镜头重新算出，所以这里只改四个数，脑子和链锤的世界坐标不动
  resize(field) {
    const f = this.field, n = field || {};
    for (const k of ['left', 'right', 'top', 'bottom']) if (Number.isFinite(n[k])) f[k] = n[k];
  }

  // 拿到「双锤」：第二个锤头出现在第一个锤头下方，初始速度跟着第一个锤头
  addTwin() {
    this.twin = true;
    const c = this.core, f = this.field, R = this.coreSize;
    this.core2 = {
      x: c.x,
      y: Math.min(f.bottom - 6 - R, c.y + this.chain2Len),
      vx: c.vx * 0.5, vy: c.vy * 0.5,
    };
    this.core2Speed = 0;
    this.events.push({ type: 'twin' });
    this.checkSynergies();
  }

  // 升级列表里现在会不会出现「双锤」
  twinOffered() { return !this.twin && this.level >= SWING.twinLevel; }

  // ---- 波次 ----
  startWave(n) {
    this.wave = n;
    this.waveTimer = 0;
    this.spawnTimer = 0.2;
    // 前 10 波平缓加压，最后 5 波明显变密：通关要靠真本事
    const late = Math.max(0, n - 10);
    const beyond = Math.max(0, n - SWING.waves);          // 无尽模式：通关之后又打了几波
    // 无尽模式每波只多几颗：加压靠僵尸更硬、更快、铁锅更厚，而不是把一局拖得越来越长
    this.toSpawn = Math.round((SWING.perWave + n * SWING.perWaveGrow + Math.min(late, 5) * Math.min(late, 5) * SWING.perWaveLate + beyond * SWING.perWaveEndless) * (this.mods.count || 1) * this.diffDef.cntMult);
    this.spawnGap = Math.max(SWING.minSpawnGap, SWING.spawnGap * Math.pow(0.93, n - 1) * Math.pow(0.9, late) * Math.pow(1 - SWING.endlessSpeed, beyond));
    // 每一波里铁锅僵尸的名额：最多占一半，僵尸王波少一些
    this.armorBudget = n < SWING.armorWave ? 0 : Math.floor(this.toSpawn * Math.min(SWING.armorShareMax, 0.1 + n * 0.04));
    // 钱袋僵尸：这一波放到一半左右时出现一颗；前两波没有
    this.goldAt = n >= SWING.goldWave ? Math.floor(this.toSpawn * 0.5) : -1;
    // 这一波的僵尸王有没有被打掉：决定波次结束时有没有僵尸王强化
    this.bossDown = false;
    this.waveDamaged = false;
    this.waveEvent = '';
    this.extraGoldAt = -1;
    this.swarmBonus = 0;
    this.elitePending = !!(this.world && !this.demo && n >= 3 && n % 5 === 3);
    // Boss 波自动收起未选的黑市契约横幅，避免与顶部 Boss 血条重叠
    if (n % 5 === 0) this.contractOffer = null;
    // 关卡专属机关（仅大场地正式对局生成，不影响矩形测试）
    if (this.world && !this.demo) this.setupStageObjs(n);
    // 非阻塞黑市契约（第 4 / 9 / 12 波弹出，每局最多 2 次，不影响自动模拟/测试）
    if (this.world && !this.demo && this.mode === 'normal' && this.contractsOffered < 2 && (n === 4 || n === 9 || n === 12)) {
      const pool = CONTRACTS.filter(c => !this.contracts[c.id]);
      if (pool.length >= 2) {
        this.rng.shuffle(pool);
        this.contractOffer = { choices: [pool[0].id, pool[1].id], timer: 12, maxTimer: 12 };
        this.contractsOffered++;
        this.events.push({ type: 'contractOffer', choices: this.contractOffer.choices.slice() });
      }
    }
    // 世界场地里的特殊波次事件（保持矩形测试模式的波次单调性不受影响）
    if (this.world && !this.demo && n >= 4 && (n % 5 === 4 || (n > 5 && this.rng.chance(0.28)))) {
      const r = this.rng.next();
      if (r < 0.34) {
        this.waveEvent = 'barrels';
        this.spawnBarrel();
        this.spawnBarrel();
      } else if (r < 0.67) {
        this.waveEvent = 'doubleGold';
        this.extraGoldAt = Math.max(1, Math.floor(this.toSpawn * 0.25));
      } else {
        this.waveEvent = 'swarm';
        this.swarmBonus = Math.max(2, Math.round(this.toSpawn * 0.25));
      }
    }
    this.state = 'aim';
    this.events.push({ type: 'wave', wave: n, waveEvent: this.waveEvent });
    if (n % 5 === 0) this.events.push({ type: 'bossWave', name: '僵尸王' });
    // 展示对局：僵尸密集一些，画面上才一直有东西可打
    if (this.demo) { this.toSpawn = 40; this.spawnGap = 0.22; this.armorBudget = 8; this.goldAt = 14; }
  }

  // ---- 特色模式初始化与首领召唤 ----
  initBossRush() {
    this.level = 6;
    this.heroStage = this.calcHeroStage();
    this.bossRushIdx = 0;
    this.bossRushTotal = BOSS_DEFS.length;
    this.bossRushWon = false;
    this.wave = 5;
    this.toSpawn = 0;
    this.armorBudget = 0;
    this.goldAt = -1;
    this.bossDown = false;
    this.shots = [];
    this.spawnRushBoss(0);
    this.pending = 2;
    this.bossChoiceQueued = true;
    this.openLevelUp();
  }

  spawnRushBoss(idx) {
    const def = BOSS_DEFS[idx % BOSS_DEFS.length];
    this.wave = (idx + 1) * 5;
    this.toSpawn = 0;
    this.bossDown = false;
    const savedWave = this.wave;
    const boss = this.spawnShot(null);
    // 强制应用指定索引的主题 Boss（保证 4 大首领按顺序逐个挑战）
    boss.bossId = def.id;
    this.seenBosses[def.id] = true;
    boss.bossName = def.name;
    boss.bossSub = def.sub;
    boss.bossColor = def.color;
    boss.skillGap = def.skillGap;
    boss.skillCd = def.skillGap * 0.7;
    boss.skillPhase = 'idle';
    boss.skillTimer = 0;
    boss.enraged = false;
    boss.boneShield = def.id === 'lich' ? 1 : 0;
    // 首领讨伐曲线：逐只提升，鼓励玩家配出爆发共鸣
    const mult = 0.85 + idx * 0.22;
    boss.hp = Math.max(220, waveHpMult(savedWave) * SWING.bossHp * def.hpMult * mult * 0.72);
    boss.maxHp = boss.hp;
    boss.baseSpeed = this.shotSpeedBase * SWING.bossSpeed * def.speedMult * (1 + idx * 0.04);
    this.events.push({ type: 'bossWave', name: def.name });
    this.events.push({ type: 'bossSpawn', bossId: def.id, name: def.name, sub: def.sub, color: def.color });
    return boss;
  }

  initGoldRush() {
    this.wave = 1;
    this.toSpawn = 0;
    this.armorBudget = 0;
    this.goldAt = -1;
    this.rushTimer = SPECIAL_MODES.goldrush.duration;
    this.rushSpawnCd = 0.2;
    this.shots = [];
    this.barrels = [];
    this.spawnBarrel();
    this.spawnBarrel();
    this.spawnGold();
    this.spawnGold();
    this.events.push({ type: 'wave', wave: 1, waveEvent: 'doubleGold' });
  }

  // 僵尸出现的位置：沿角度 a 从支点射出去，落在「场地向外扩 m 像素」的矩形边上。
  // 早期版本是「以支点为圆心、固定半径的圆」上取点。场地比那个圆小得多：实测支点在中心时
  // 只有 62% 的僵尸能活下来，靠边时只有 42%，其余一出生就被「飞出场地太远」的规则清掉——
  // 僵尸王经常因此直接消失。现在每颗僵尸都从场外不远处出现，一个都不会被白白清掉。
  spawnPoint(a, m) {
    const f = this.view, p = this.pivot;
    const dx = Math.cos(a), dy = Math.sin(a);
    let t = Infinity;
    if (dx > 1e-6) t = Math.min(t, (f.right + m - p.x) / dx);
    else if (dx < -1e-6) t = Math.min(t, (f.left - m - p.x) / dx);
    if (dy > 1e-6) t = Math.min(t, (f.bottom + m - p.y) / dy);
    else if (dy < -1e-6) t = Math.min(t, (f.top - m - p.y) / dy);
    if (!Number.isFinite(t) || t < 0) t = 0;
    return { x: p.x + dx * t, y: p.y + dy * t, dist: t };
  }

  // 随机挑一个出现位置。离支点太近的位置（支点贴着场地边、角度又朝外）会让僵尸一出生就贴脸，
  // 所以太近时换一个角度重挑；实在挑不到，就朝场地中心的方向出现。
  pickSpawn(m, minDist) {
    const f = this.view, p = this.pivot;
    for (let i = 0; i < 8; i++) {
      const a = this.rng.range(0, Math.PI * 2);
      const pt = this.spawnPoint(a, m);
      if (pt.dist >= minDist) return pt;
    }
    return this.spawnPoint(Math.atan2((f.top + f.bottom) / 2 - p.y, (f.left + f.right) / 2 - p.x), m);
  }

  // 僵尸王的出现位置：场地外沿上离支点最远的方向。它飞得慢，要给玩家足够的时间把它打掉
  farSpawn(m) {
    const f = this.view, p = this.pivot;
    const mid = Math.atan2((f.top + f.bottom) / 2 - p.y, (f.left + f.right) / 2 - p.x);
    let best = null;
    for (let i = 0; i < 24; i++) {
      const pt = this.spawnPoint(mid + (i / 24) * Math.PI * 2, m);
      if (!best || pt.dist > best.dist) best = pt;
    }
    // 稍微偏一点，不是每次都从同一个角落出来
    return this.spawnPoint(Math.atan2(best.y - p.y, best.x - p.x) + this.rng.range(-0.25, 0.25), m);
  }

  // 生成一颗僵尸。forceKind 省略时按波次随机决定种类（普通 / 寄生 / 狂奔 / 炸弹 / 酸液）。
  // angleOpt 与 distOpt 用来成群刷怪时让几只僵尸从同一方向紧挨着冲出来
  spawnShot(forceKind, angleOpt) {
    const f = this.field;
    // 僵尸王：每 5 波的最后一只。它永远不会带铁锅
    const boss = !forceKind && this.wave % 5 === 0 && this.toSpawn === 0;
    // 从场外出现，朝支点飞过来。目标会自己送上门，玩家只需要挥出去扫。
    // 展示对局的场地很小：僵尸从紧贴场地边缘的一圈出现
    const pt = boss && !this.demo
      ? this.farSpawn(SWING.spawnMargin)
      : angleOpt != null
        ? this.spawnPoint(angleOpt, this.demo ? 14 : SWING.spawnMargin)
        : this.pickSpawn(this.demo ? 14 : SWING.spawnMargin, this.demo ? 0 : SWING.spawnMinDist);
    const x = pt.x, y = pt.y;
    const aim = Math.atan2(this.pivot.y - y, this.pivot.x - x) + this.rng.range(-0.12, 0.12);
    const roll = this.rng.next();
    const hue = this.rng.int(0, 359);
    // 种类：普通 / 寄生 / 狂奔 / 炸弹 / 酸液 / 盾牌 / 巫医 / 跳跳 / 幽灵。展示对局里只有普通僵尸
    let kind = forceKind || 'basic';
    if (!forceKind && !boss && !this.demo) {
      if (this.world) {
        const splitShare = this.wave >= SWING.splitWave ? Math.min(0.10, SWING.splitShare + (this.wave - SWING.splitWave) * 0.01) : 0;
        const dashShare = this.wave >= SWING.dashWave ? Math.min(0.08, SWING.dashShare + (this.wave - SWING.dashWave) * 0.01) : 0;
        const bomberShare = this.wave >= SWING.bomberWave ? Math.min(0.07, 0.04 + (this.wave - SWING.bomberWave) * 0.008) : 0;
        const spitterShare = this.wave >= SWING.spitterWave ? Math.min(0.05, 0.03 + (this.wave - SWING.spitterWave) * 0.006) : 0;
        const shielderShare = this.wave >= SWING.shielderWave ? Math.min(0.05, 0.03 + (this.wave - SWING.shielderWave) * 0.006) : 0;
        const healerShare = this.wave >= SWING.healerWave ? Math.min(0.04, 0.025 + (this.wave - SWING.healerWave) * 0.005) : 0;
        const jumperShare = this.wave >= SWING.jumperWave ? Math.min(0.04, 0.025 + (this.wave - SWING.jumperWave) * 0.005) : 0;
        const ghostShare = this.wave >= SWING.ghostWave ? Math.min(0.04, 0.025 + (this.wave - SWING.ghostWave) * 0.005) : 0;
        let acc = splitShare;
        if (roll < acc) kind = 'split';
        else if (roll < (acc += dashShare)) kind = 'dash';
        else if (roll < (acc += bomberShare)) kind = 'bomber';
        else if (roll < (acc += spitterShare)) kind = 'spitter';
        else if (roll < (acc += shielderShare)) kind = 'shielder';
        else if (roll < (acc += healerShare)) kind = 'healer';
        else if (roll < (acc += jumperShare)) kind = 'jumper';
        else if (roll < (acc += ghostShare)) kind = 'ghost';
      } else {
        const splitShare = this.wave >= SWING.splitWave ? Math.min(0.14, SWING.splitShare + (this.wave - SWING.splitWave) * 0.015) : 0;
        const dashShare = this.wave >= SWING.dashWave ? Math.min(0.12, SWING.dashShare + (this.wave - SWING.dashWave) * 0.015) : 0;
        let acc = splitShare;
        if (roll < acc) kind = 'split';
        else if (roll < (acc += dashShare)) kind = 'dash';
      }
    }
    const bdef = boss ? BOSS_DEFS[(stageOf(this.wave).no - 1) % BOSS_DEFS.length] : null;
    // 铁锅僵尸：外面包着几层钢板，必须撞碎壳才能打爆本体。只有普通僵尸会带铁锅
    const armored = !boss && kind === 'basic' && this.wave >= SWING.armorWave && this.armorBudget > 0;
    if (armored) this.armorBudget--;
    const beyond = Math.max(0, this.wave - SWING.waves);
    const kindSpd = boss ? SWING.bossSpeed * bdef.speedMult
      : kind === 'bomber' ? 0.78
        : kind === 'spitter' ? 0.92
          : kind === 'shielder' ? 0.76
            : kind === 'healer' ? 0.74
              : kind === 'jumper' ? 0.96
                : kind === 'ghost' ? 0.95
                  : 1;
    const sp = this.shotSpeedBase * (1 + 0.025 * (this.wave - 1)) * Math.pow(1 + SWING.endlessSpeed, beyond) * kindSpd;
    const hp = waveHpMult(this.wave) * (1 + SWING.endlessHp * beyond) * this.shotHpBase
      * (boss ? SWING.bossHp * bdef.hpMult : SWING.shotHp) * (armored ? SWING.armorHp : 1)
      * (kind === 'split' ? SWING.splitHp : 1)
      * (kind === 'dash' ? SWING.dashHp : 1)
      * (kind === 'bomber' ? SWING.bomberHp : 1)
      * (kind === 'spitter' ? SWING.spitterHp : 1)
      * (kind === 'shielder' ? SWING.shielderHp : 1)
      * (kind === 'healer' ? SWING.healerHp : 1)
      * (kind === 'jumper' ? SWING.jumperHp : 1)
      * (kind === 'ghost' ? SWING.ghostHp : 1);
    const r = (boss ? SWING.bossSize : SWING.shotSize) * this.rng.range(0.85, 1.15)
      * (kind === 'split' ? 1.25 : kind === 'dash' ? 0.9 : kind === 'bomber' ? 1.22 : kind === 'shielder' ? 1.18 : kind === 'healer' ? 1.08 : kind === 'jumper' ? 0.94 : kind === 'ghost' ? 1.05 : 1);
    const shot = {
      id: this.rng.int(1, 1e9), x, y, vx: Math.cos(aim) * sp, vy: Math.sin(aim) * sp, hp, maxHp: hp,
      r, boss, dead: false, kind,
      hue: kind === 'split' ? 285 : kind === 'dash' ? 12 : kind === 'bomber' ? 36 : kind === 'spitter' ? 105
        : kind === 'shielder' ? 205 : kind === 'healer' ? 140 : kind === 'jumper' ? 54 : kind === 'ghost' ? 188 : hue,
      hitFlash: 0, chain: 0, born: this.time,
      baseSpeed: sp,
      noAccel: boss,
      shell: armored ? (this.wave <= SWING.waves ? 1 : Math.min(SWING.shellMax, 2 + Math.floor((this.wave - SWING.waves - 1) / 5))) : 0,
      phase: 'approach', timer: 0, dashCd: 0, spitCd: SWING.spitterCd * 0.55, aim: aim,
      armed: false, fuse: 0,
      // 新僵尸状态字段
      frontShield: kind === 'shielder', facing: aim,
      healCd: SWING.healerGap * 0.85, hasteTimer: 0,
      jumpCd: 1.6, jumpZ: 0, jumpTx: 0, jumpTy: 0,
      ghostClock: this.rng.range(0, 1.2), phased: false,
      // 击飞保龄球物理 & 元素状态
      knockVx: 0, knockVy: 0, knockTimer: 0, knockCd: 0, pushCd: 0,
      slowTimer: 0, slowAmt: 0, burnTimer: 0, burnDps: 0,
      // 僵尸王的召唤计时与主题 Boss 技能状态
      summon: SWING.bossSummonGap * 0.7,
    };
    shot.maxShell = shot.shell;
    if (bdef) {
      shot.bossId = bdef.id;
      this.seenBosses[bdef.id] = true;
      shot.bossName = bdef.name;
      shot.bossSub = bdef.sub;
      shot.bossColor = bdef.color;
      shot.skillCd = bdef.skillGap * 0.75;
      shot.skillGap = bdef.skillGap;
      shot.skillPhase = 'idle';
      shot.skillTimer = 0;
      shot.enraged = false;
      shot.boneShield = bdef.id === 'lich' ? 1 : 0;
      this.events.push({ type: 'bossSpawn', bossId: bdef.id, name: bdef.name, sub: bdef.sub, color: bdef.color });
    }
    this.shots.push(shot);
    if (!boss && !this.demo) {
      if (armored) this.seenZombies.pot = true;
      else this.seenZombies[kind] = true;
    }
    if (armored) this.events.push({ type: 'spawn', x, y, boss: false, armored: true });
    return shot;
  }

  // 生成精英小头目（普通波中期穿插登场，必掉补给）
  spawnElite(forceDefId) {
    const def = (forceDefId && ELITE_DEFS.find(e => e.id === forceDefId))
      || ELITE_DEFS[this.rng.int(0, ELITE_DEFS.length - 1)];
    const s = this.spawnShot(def.kind);
    s.elite = true;
    s.eliteId = def.id;
    s.eliteName = def.name;
    s.eliteColor = def.color;
    s.r *= 1.55;
    s.hp *= SWING.eliteHpMult;
    s.maxHp = s.hp;
    s.shell = 0;
    s.maxShell = 0;
    this.seenZombies[def.id] = true;
    this.events.push({ type: 'eliteSpawn', id: def.id, name: def.name, color: def.color, x: s.x, y: s.y });
    return s;
  }

  // 钱袋僵尸：从视野的一条边外飞进来，横穿场地，从另一边飞出去。
  // 不会伤人，打中就掉一大把金币；飞出场地就消散。
  spawnGold() {
    const f = this.view;
    const horizontal = this.rng.next() < 0.5;
    const fromStart = this.rng.next() < 0.5;
    const m = 30;
    const drift = this.rng.range(-14, 14);
    let x, y, vx, vy;
    if (horizontal) {
      y = this.rng.range(f.top + m, f.bottom - m);
      x = fromStart ? f.left - 40 : f.right + 40;
      vx = (fromStart ? 1 : -1) * SWING.goldSpeed; vy = drift;
    } else {
      x = this.rng.range(f.left + m, f.right - m);
      y = fromStart ? f.top - 40 : f.bottom + 40;
      vx = drift; vy = (fromStart ? 1 : -1) * SWING.goldSpeed;
    }
    this.shots.push({
      id: this.rng.int(1, 1e9), x, y, vx, vy, hp: 1, maxHp: 1, r: SWING.goldSize, boss: false, dead: false,
      kind: 'gold', hue: 45, hitFlash: 0, chain: 0, born: this.time, baseSpeed: SWING.goldSpeed, shell: 0, maxShell: 0,
      phase: 'approach', timer: 0, dashCd: 0, aim: 0, summon: 0,
    });
    if (!this.demo) this.seenZombies.gold = true;
    this.events.push({ type: 'goldSpawn', x, y });
  }

  // 寄生僵尸被打爆后裂成的小僵尸：背离支点飞出去，再像普通僵尸一样绕回来
  spawnShards(s) {
    const base = Math.atan2(s.y - this.pivot.y, s.x - this.pivot.x);
    const sp = this.shotSpeedBase * SWING.shardSpeed;
    const beyond = Math.max(0, this.wave - SWING.waves);
    const hp = waveHpMult(this.wave) * (1 + SWING.endlessHp * beyond) * this.shotHpBase * SWING.shotHp * SWING.shardHp;
    for (let i = 0; i < SWING.splitCount; i++) {
      const a = base + (i % 2 === 0 ? -1 : 1) * (0.6 + 0.3 * Math.floor(i / 2));
      this.shots.push({
        id: this.rng.int(1, 1e9), x: s.x + Math.cos(a) * s.r * 0.5, y: s.y + Math.sin(a) * s.r * 0.5,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, hp, maxHp: hp, r: SWING.shotSize * 0.62, boss: false, dead: false,
        kind: 'shard', hue: s.hue, hitFlash: 0, chain: 0, born: this.time, baseSpeed: this.shotSpeedBase, shell: 0, maxShell: 0,
        phase: 'approach', timer: 0, dashCd: 0, aim: a, summon: 0,
        // 刚裂出来的这一小段时间里：链锤打不到它、爆炸波及不到它、它也伤不了人。
        // 否则在支点身边打爆寄生僵尸，小僵尸会在同一帧里直接撞上支点
        fresh: SWING.freshTime,
      });
    }
    this.events.push({ type: 'split', x: s.x, y: s.y });
  }

  // 僵尸王在身边放出几只小僵尸。小僵尸不会再次召唤，场上同时最多 bossMinionMax 只
  summonMinions(boss) {
    let alive = 0;
    for (const o of this.shots) if (o.minion && !o.dead) alive++;
    const n = Math.min(SWING.bossMinions, SWING.bossMinionMax - alive);
    if (n <= 0) return;
    const sp = this.shotSpeedBase * 1.1;
    const hp = waveHpMult(this.wave) * this.shotHpBase * SWING.shotHp * SWING.minionHp;
    for (let i = 0; i < n; i++) {
      const a = this.rng.range(0, Math.PI * 2);
      this.shots.push({
        id: this.rng.int(1, 1e9), x: boss.x + Math.cos(a) * boss.r, y: boss.y + Math.sin(a) * boss.r,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, hp, maxHp: hp, r: SWING.shotSize * 0.7, boss: false, dead: false,
        kind: 'basic', minion: true, hue: this.rng.int(0, 359), hitFlash: 0, chain: 0, born: this.time, baseSpeed: this.shotSpeedBase,
        shell: 0, maxShell: 0, phase: 'approach', timer: 0, dashCd: 0, aim: a, summon: 0,
        // 刚从僵尸王身上出来的一瞬间不伤人、也不吃爆炸
        fresh: SWING.freshTime,
      });
    }
    this.events.push({ type: 'summon', x: boss.x, y: boss.y, n });
  }

  // 普通僵尸：朝支点飞，并缓慢转向。狂奔僵尸靠近支点后会停下来蓄力
  moveHoming(s, dt, canDash) {
    // 没有这一步的话，玩家把支点挪开之后，僵尸会从原来的位置擦过去继续往前飞，再也碰不到任何东西，整局就卡在这一波。
    // 硬保险：僵尸在场上待得太久，就直线冲向支点，保证每一颗都一定会了结
    const late = this.time - (s.born || 0) > SWING.shotLifetime;
    const slow = s.slowTimer > 0 ? (1 - (s.slowAmt || 0)) : 1;
    const haste = s.hasteTimer > 0 ? 1.25 : 1;
    const sp = Math.hypot(s.vx, s.vy) || 1;
    const want = Math.atan2(this.pivot.y - s.y, this.pivot.x - s.x);
    let cur = Math.atan2(s.vy, s.vx);
    if (late || sp < 1) cur = want;
    let diff = want - cur;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const turn = late ? 0 : clamp(diff, -1, 1) * SWING.shotTurn * dt;
    const ns = Math.max(sp, s.baseSpeed || this.shotSpeedBase) * (1 + (s.noAccel ? 0 : SWING.shotAccel * dt));
    s.vx = Math.cos(cur + turn) * ns; s.vy = Math.sin(cur + turn) * ns;
    s.facing = cur + turn;
    s.x += s.vx * slow * haste * dt; s.y += s.vy * slow * haste * dt;
    if (canDash && !late) {
      s.dashCd = (s.dashCd || 0) - dt * slow;
      if (s.dashCd <= 0 && Math.hypot(this.pivot.x - s.x, this.pivot.y - s.y) < SWING.dashRange) {
        s.phase = 'windup';
        s.timer = SWING.dashWindup * (s.slowTimer > 0 ? 1.45 : 1);
        s.vx = 0; s.vy = 0;
        s.aim = want;
        this.events.push({ type: 'dashWarn', x: s.x, y: s.y });
      }
    }
  }

  // 酸液僵尸：停在射程处蓄力，吐出可被链锤抽飞反杀的酸液弹
  moveSpitter(s, dt) {
    const slow = s.slowTimer > 0 ? (1 - (s.slowAmt || 0)) : 1;
    const dx = this.pivot.x - s.x, dy = this.pivot.y - s.y;
    const dist = Math.hypot(dx, dy) || 1;
    const want = Math.atan2(dy, dx);
    if (s.phase === 'spitWindup') {
      s.aim = want;
      s.timer -= dt * slow;
      if (s.timer <= 0) {
        s.phase = 'approach';
        s.spitCd = SWING.spitterCd;
        const spd = SWING.acidSpeed * (1 + 0.015 * Math.min(20, this.wave));
        this.enemyShots.push({
          x: s.x + Math.cos(want) * (s.r + 6),
          y: s.y + Math.sin(want) * (s.r + 6),
          vx: Math.cos(want) * spd,
          vy: Math.sin(want) * spd,
          px: s.x, py: s.y,
          r: SWING.acidSize,
          deflected: false,
          life: 4.5,
          dead: false,
        });
        this.events.push({ type: 'spit', x: s.x, y: s.y });
      }
      return;
    }
    const late = this.time - (s.born || 0) > SWING.shotLifetime * 1.6;
    if (dist > SWING.spitterRange || late) {
      const sp = s.baseSpeed || this.shotSpeedBase;
      s.vx = Math.cos(want) * sp; s.vy = Math.sin(want) * sp;
      s.x += s.vx * slow * dt; s.y += s.vy * slow * dt;
    } else {
      s.vx = 0; s.vy = 0;
    }
    s.spitCd = (s.spitCd || 0) - dt * slow;
    if (!late && dist <= SWING.spitterRange + 85 && s.spitCd <= 0) {
      s.phase = 'spitWindup';
      s.timer = SWING.spitterWindup * (s.slowTimer > 0 ? 1.35 : 1);
      s.aim = want;
      this.events.push({ type: 'spitWarn', x: s.x, y: s.y });
    }
  }

  // 狂奔僵尸的蓄力与冲刺：蓄力时停在原地瞄准，冲刺时沿直线飞、不转向
  moveDash(s, dt) {
    const slow = s.slowTimer > 0 ? (1 - (s.slowAmt || 0) * 0.6) : 1;
    s.timer -= dt;
    if (s.phase === 'windup') {
      s.vx = 0; s.vy = 0;
      s.aim = Math.atan2(this.pivot.y - s.y, this.pivot.x - s.x);
      if (s.timer <= 0) {
        s.phase = 'dash';
        s.timer = SWING.dashTime;
        const sp = this.shotSpeedBase * SWING.dashSpeed;
        s.vx = Math.cos(s.aim) * sp; s.vy = Math.sin(s.aim) * sp;
        this.events.push({ type: 'dash', x: s.x, y: s.y });
      }
      return;
    }
    s.x += s.vx * slow * dt; s.y += s.vy * slow * dt;
    if (s.timer <= 0) {
      // 冲完了：回到普通追踪，速度降回正常水平
      s.phase = 'approach';
      s.dashCd = SWING.dashCooldown;
      const sp = (s.baseSpeed || this.shotSpeedBase) * 1.3;
      s.vx = Math.cos(s.aim) * sp; s.vy = Math.sin(s.aim) * sp;
    }
  }

  // 跳跳僵尸：蓄力锁定落点后抛物线跃起（半空不撞伤脑子，落地短暂停顿）
  moveJumper(s, dt) {
    const slow = s.slowTimer > 0 ? (1 - (s.slowAmt || 0) * 0.5) : 1;
    if (s.phase === 'jumpWindup') {
      s.timer -= dt * slow;
      s.vx = 0; s.vy = 0; s.jumpZ = 0;
      if (s.timer <= 0) {
        s.phase = 'jumping';
        s.timer = SWING.jumperTime;
        const a = Math.atan2(s.jumpTy - s.y, s.jumpTx - s.x);
        const dist = Math.hypot(s.jumpTx - s.x, s.jumpTy - s.y);
        const sp = Math.max(180, dist / SWING.jumperTime);
        s.vx = Math.cos(a) * sp; s.vy = Math.sin(a) * sp;
      }
      return;
    }
    if (s.phase === 'jumping') {
      s.timer -= dt;
      const prog = clamp(1 - Math.max(0, s.timer) / SWING.jumperTime, 0, 1);
      s.jumpZ = Math.sin(prog * Math.PI);
      s.x += s.vx * dt; s.y += s.vy * dt;
      if (s.timer <= 0) {
        s.phase = 'jumpRecover';
        s.timer = 0.38;
        s.jumpZ = 0;
        s.vx = 0; s.vy = 0;
      }
      return;
    }
    if (s.phase === 'jumpRecover') {
      s.timer -= dt;
      if (s.timer <= 0) {
        s.phase = 'approach';
        s.jumpCd = SWING.jumperCooldown;
        const a = Math.atan2(this.pivot.y - s.y, this.pivot.x - s.x);
        const sp = s.baseSpeed || this.shotSpeedBase;
        s.vx = Math.cos(a) * sp; s.vy = Math.sin(a) * sp;
      }
      return;
    }
    s.jumpZ = 0;
    s.jumpCd = (s.jumpCd || 0) - dt * slow;
    const late = this.time - (s.born || 0) > SWING.shotLifetime;
    const d = Math.hypot(this.pivot.x - s.x, this.pivot.y - s.y);
    if (!late && s.jumpCd <= 0 && d < SWING.jumperRange && d > 75) {
      s.phase = 'jumpWindup';
      s.timer = SWING.jumperWindup;
      const a = Math.atan2(this.pivot.y - s.y, this.pivot.x - s.x);
      const landD = Math.max(40, d - 58);
      s.jumpTx = s.x + Math.cos(a) * landD;
      s.jumpTy = s.y + Math.sin(a) * landD;
      s.vx = 0; s.vy = 0;
      return;
    }
    this.moveHoming(s, dt, false);
  }

  // 巫医僵尸：周期性释放绿色治疗环，回复附近僵尸生命并短暂加速
  updateHealer(s, dt) {
    s.healCd = (s.healCd == null ? SWING.healerGap : s.healCd) - dt;
    if (s.healCd > 0) return;
    s.healCd = SWING.healerGap;
    let healed = 0;
    for (const o of this.shots) {
      if (o.dead || o === s || o.kind === 'gold') continue;
      if (Math.hypot(o.x - s.x, o.y - s.y) <= SWING.healerRadius + o.r) {
        if (o.maxHp > 0 && o.hp < o.maxHp) o.hp = Math.min(o.maxHp, o.hp + o.maxHp * 0.22);
        o.hasteTimer = 1.5;
        healed++;
      }
    }
    if (healed > 0) this.events.push({ type: 'zombieHeal', x: s.x, y: s.y, radius: SWING.healerRadius });
  }

  // 幽灵僵尸：周期性虚化；靠近脑子或超时时强制显形，确保绝不卡波
  updateGhost(s, dt) {
    s.ghostClock = (s.ghostClock || 0) + dt;
    const near = Math.hypot(this.pivot.x - s.x, this.pivot.y - s.y) < 85;
    const late = this.time - (s.born || 0) > SWING.shotLifetime;
    const cyc = s.ghostClock % SWING.ghostPeriod;
    s.phased = !near && !late && cyc >= (SWING.ghostPeriod - SWING.ghostPhaseDur);
  }

  // 闪现辅助：把 Boss 传送到离脑子足够远且在场地内的安全角度
  blinkBoss(s, targetDist) {
    const baseA = this.rng.range(0, Math.PI * 2);
    for (const off of [0, Math.PI, Math.PI / 2, -Math.PI / 2]) {
      const a = baseA + off;
      let nx = this.pivot.x + Math.cos(a) * targetDist;
      let ny = this.pivot.y + Math.sin(a) * targetDist;
      if (this.world) {
        const pt = { x: nx, y: ny };
        this.clampPoint(pt, s.r + 20);
        nx = pt.x; ny = pt.y;
      }
      if (Math.hypot(nx - this.pivot.x, ny - this.pivot.y) >= 220) {
        const ox = s.x, oy = s.y;
        s.x = nx; s.y = ny;
        this.events.push({ type: 'bossBlink', ox, oy, x: nx, y: ny, color: s.bossColor });
        return;
      }
    }
  }

  // 四大主题 Boss 专属技能与半血二阶段狂暴
  updateBossSkill(s, dt) {
    if (!s.bossId) return;
    // 半血狂暴触发一次
    if (!s.enraged && s.hp > 0 && s.hp <= s.maxHp * 0.5) {
      s.enraged = true;
      this.events.push({ type: 'bossEnrage', x: s.x, y: s.y, bossId: s.bossId, name: s.bossName, color: s.bossColor });
      if (s.bossId === 'lich') {
        s.boneShield = Math.min(3, (s.boneShield || 0) + 1);
        this.blinkBoss(s, 270);
      } else if (s.bossId === 'matriarch' || s.bossId === 'mecha') {
        const a = Math.atan2(this.pivot.y - s.y, this.pivot.x - s.x) + 0.6;
        const b = this.spawnShot('bomber', a);
        b.x = s.x + Math.cos(a) * 52; b.y = s.y + Math.sin(a) * 52;
        if (this.world) this.clampPoint(b, b.r + 16);
        b.fresh = 0.45;
      } else if (s.bossId === 'frost') {
        // 冰霜泰坦半血狂暴：爆发极寒冰晶弹环
        const cnt = 8, spd = SWING.acidSpeed * 0.92;
        for (let i = 0; i < cnt; i++) {
          const ea = i * (Math.PI * 2 / cnt);
          this.enemyShots.push({ x: s.x + Math.cos(ea) * s.r, y: s.y + Math.sin(ea) * s.r, px: s.x, py: s.y, vx: Math.cos(ea) * spd, vy: Math.sin(ea) * spd, r: 11, kind: 'ice', deflected: false, life: 4.5, dead: false });
        }
        this.events.push({ type: 'spit', x: s.x, y: s.y });
      }
    }
    const aim = Math.atan2(this.pivot.y - s.y, this.pivot.x - s.x);
    // 技能蓄力/执行中
    if (s.skillPhase === 'chargeWindup') {
      s.aim = aim; s.vx = 0; s.vy = 0;
      s.skillTimer -= dt;
      if (s.skillTimer <= 0) {
        s.skillPhase = 'bossCharge';
        s.skillTimer = 0.65;
        const sp = this.shotSpeedBase * 4.4;
        s.vx = Math.cos(s.aim) * sp; s.vy = Math.sin(s.aim) * sp;
        this.events.push({ type: 'bossCharge', x: s.x, y: s.y, aim: s.aim, color: s.bossColor });
      }
      return;
    }
    if (s.skillPhase === 'bossCharge') {
      s.x += s.vx * dt; s.y += s.vy * dt;
      s.skillTimer -= dt;
      if (s.skillTimer <= 0) {
        s.skillPhase = 'idle';
        s.skillCd = s.skillGap * (s.enraged ? 0.8 : 1);
        const sp = s.baseSpeed || this.shotSpeedBase * SWING.bossSpeed;
        s.vx = Math.cos(aim) * sp; s.vy = Math.sin(aim) * sp;
        if (s.enraged) {
          for (const off of [-0.32, 0.32]) {
            const ea = aim + off, spd = SWING.acidSpeed * 1.1;
            this.enemyShots.push({ x: s.x, y: s.y, px: s.x, py: s.y, vx: Math.cos(ea) * spd, vy: Math.sin(ea) * spd, r: 12, kind: 'rock', deflected: false, life: 4.5, dead: false });
          }
        }
      }
      return;
    }
    if (s.skillPhase === 'matriarchWindup') {
      s.aim = aim; s.vx = 0; s.vy = 0;
      s.skillTimer -= dt;
      if (s.skillTimer <= 0) {
        s.skillPhase = 'idle';
        s.skillCd = s.skillGap * (s.enraged ? 0.82 : 1);
        const cnt = s.enraged ? 5 : 3;
        const spd = SWING.acidSpeed * 1.05;
        for (let i = 0; i < cnt; i++) {
          const ea = aim + (i - (cnt - 1) / 2) * 0.24;
          this.enemyShots.push({ x: s.x + Math.cos(ea) * s.r, y: s.y + Math.sin(ea) * s.r, px: s.x, py: s.y, vx: Math.cos(ea) * spd, vy: Math.sin(ea) * spd, r: SWING.acidSize, kind: 'acid', deflected: false, life: 4.5, dead: false });
        }
        this.events.push({ type: 'spit', x: s.x, y: s.y });
      }
      return;
    }
    s.skillCd = (s.skillCd == null ? s.skillGap : s.skillCd) - dt;
    if (s.skillCd > 0) return;
    if (s.bossId === 'tyrant') {
      s.skillPhase = 'chargeWindup';
      s.skillTimer = 0.85;
      s.aim = aim; s.vx = 0; s.vy = 0;
      this.events.push({ type: 'dashWarn', x: s.x, y: s.y });
    } else if (s.bossId === 'lich') {
      s.skillCd = s.skillGap * (s.enraged ? 0.82 : 1);
      s.boneShield = Math.min(3, (s.boneShield || 0) + (s.enraged ? 2 : 1));
      const cnt = s.enraged ? 3 : 1;
      const spd = SWING.acidSpeed * 0.95;
      for (let i = 0; i < cnt; i++) {
        const ea = aim + (i - (cnt - 1) / 2) * 0.34;
        this.enemyShots.push({ x: s.x + Math.cos(ea) * s.r, y: s.y + Math.sin(ea) * s.r, px: s.x, py: s.y, vx: Math.cos(ea) * spd, vy: Math.sin(ea) * spd, r: 12, kind: 'orb', deflected: false, life: 4.8, dead: false });
      }
      this.events.push({ type: 'summon', x: s.x, y: s.y, n: cnt });
    } else if (s.bossId === 'matriarch') {
      s.skillPhase = 'matriarchWindup';
      s.skillTimer = 0.75;
      s.aim = aim; s.vx = 0; s.vy = 0;
      this.events.push({ type: 'spitWarn', x: s.x, y: s.y });
    } else if (s.bossId === 'lord') {
      s.skillCd = s.skillGap * (s.enraged ? 0.8 : 1);
      this.blinkBoss(s, 265);
      const nAim = Math.atan2(this.pivot.y - s.y, this.pivot.x - s.x);
      const cnt = s.enraged ? 4 : 3;
      const spd = SWING.acidSpeed * 1.25;
      for (let i = 0; i < cnt; i++) {
        const ea = nAim + (i - (cnt - 1) / 2) * 0.22;
        this.enemyShots.push({ x: s.x + Math.cos(ea) * s.r, y: s.y + Math.sin(ea) * s.r, px: s.x, py: s.y, vx: Math.cos(ea) * spd, vy: Math.sin(ea) * spd, r: 11, kind: 'crescent', deflected: false, life: 4.4, dead: false });
      }
      this.events.push({ type: 'spit', x: s.x, y: s.y });
    } else if (s.bossId === 'frost') {
      // 冰霜泰坦：释放环形极寒冰晶弹
      s.skillCd = s.skillGap * (s.enraged ? 0.8 : 1);
      const cnt = s.enraged ? 7 : 5;
      const spd = SWING.acidSpeed * 0.95;
      for (let i = 0; i < cnt; i++) {
        const ea = aim + (i - (cnt - 1) / 2) * 0.42;
        this.enemyShots.push({ x: s.x + Math.cos(ea) * s.r, y: s.y + Math.sin(ea) * s.r, px: s.x, py: s.y, vx: Math.cos(ea) * spd, vy: Math.sin(ea) * spd, r: 11, kind: 'ice', deflected: false, life: 4.6, dead: false });
      }
      this.events.push({ type: 'spit', x: s.x, y: s.y });
    } else if (s.bossId === 'mecha') {
      // 废土机甲魔：交替触发重装冲撞与熔岩爆弹齐射
      s.mechaStep = ((s.mechaStep || 0) + 1) % 2;
      if (s.mechaStep === 1) {
        s.skillPhase = 'chargeWindup';
        s.skillTimer = 0.78;
        s.aim = aim; s.vx = 0; s.vy = 0;
        this.events.push({ type: 'dashWarn', x: s.x, y: s.y });
      } else {
        s.skillCd = s.skillGap * (s.enraged ? 0.78 : 1);
        const cnt = s.enraged ? 5 : 3;
        const spd = SWING.acidSpeed * 1.15;
        for (let i = 0; i < cnt; i++) {
          const ea = aim + (i - (cnt - 1) / 2) * 0.25;
          this.enemyShots.push({ x: s.x + Math.cos(ea) * s.r, y: s.y + Math.sin(ea) * s.r, px: s.x, py: s.y, vx: Math.cos(ea) * spd, vy: Math.sin(ea) * spd, r: 12, kind: 'rock', deflected: false, life: 4.6, dead: false });
        }
        this.events.push({ type: 'spit', x: s.x, y: s.y });
      }
    }
  }

  // 钱袋僵尸：不追支点，沿直线横穿场地。场上没有别的僵尸时加速离开，不让玩家干等
  moveGold(s, dt) {
    let k = 1;
    if (this.toSpawn <= 0) {
      k = 6;
      for (const o of this.shots) if (!o.dead && o.kind !== 'gold') { k = 1; break; }
    }
    s.x += s.vx * k * dt; s.y += s.vy * k * dt;
  }

  // 统一经验入账与升级/进化检查（击杀僵尸与砸碎招魂墓碑共用）
  gainXp(raw) {
    if (!raw || raw <= 0) return;
    this.xp += raw * this.xpMult;
    let leveled = false;
    while (this.xp >= xpNeed(this.level)) { this.xp -= xpNeed(this.level); this.level++; this.pending++; leveled = true; }
    if (leveled) this.checkHeroEvolution();
    if (this.pending > 0) this.openLevelUp();
  }

  // ---- 场地交互：关卡专属机关 / 炸药桶 / 补给道具 / 点金震荡 / 甩鞭 / 保龄球 / 元素 ----
  setupStageObjs(wave) {
    const st = stageOf(wave);
    this.stageObjs = [];
    this.stageObjTimer = 4.5;
    if (st.key === 'bg_wasteland') {
      // 荒地：油桶遍地
      this.spawnBarrel();
    } else if (st.key === 'bg_graveyard') {
      // 墓地：开波后由 updateStageObjs 定期升起招魂墓碑
      this.stageObjTimer = 4.0;
    } else if (st.key === 'bg_street') {
      // 废街：生成 2 处高压电网区，把僵尸撞进去触发雷击麻痹
      for (let i = 0; i < 2; i++) {
        const a = this.rng.range(0, Math.PI * 2);
        const dist = this.rng.range(135, 250);
        const obj = { kind: 'tesla', x: this.pivot.x + Math.cos(a) * dist, y: this.pivot.y + Math.sin(a) * dist, r: 42, cd: 0, dead: false };
        this.clampPoint(obj, 65);
        this.stageObjs.push(obj);
      }
    } else if (st.key === 'bg_castle') {
      // 古堡：生成 2 根反弹石柱，链锤与击飞僵尸撞柱弹射
      for (let i = 0; i < 2; i++) {
        const a = i * Math.PI + this.rng.range(-0.5, 0.5);
        const dist = this.rng.range(155, 230);
        const obj = { kind: 'pillar', x: this.pivot.x + Math.cos(a) * dist, y: this.pivot.y + Math.sin(a) * dist, r: 20, hitFlash: 0, dead: false };
        this.clampPoint(obj, 70);
        this.stageObjs.push(obj);
      }
    }
  }

  spawnTomb() {
    if (!this.world || this.demo) return;
    if (this.stageObjs.some(o => !o.dead && o.kind === 'tomb')) return;
    const a = this.rng.range(0, Math.PI * 2);
    const dist = this.rng.range(185, 300);
    const hp = Math.max(25, waveHpMult(this.wave) * SWING.shotHp * 3.5);
    const obj = { kind: 'tomb', x: this.pivot.x + Math.cos(a) * dist, y: this.pivot.y + Math.sin(a) * dist, r: 22, hp, maxHp: hp, summonCd: 4.5, hitFlash: 0, dead: false };
    this.clampPoint(obj, 60);
    this.stageObjs.push(obj);
  }

  updateStageObjs(dt) {
    if (!this.world || this.demo) return;
    const st = stageOf(this.wave);
    if (st.key === 'bg_graveyard' && this.toSpawn > 0) {
      this.stageObjTimer -= dt;
      if (this.stageObjTimer <= 0) {
        this.stageObjTimer = 14;
        this.spawnTomb();
      }
    }
    for (const o of this.stageObjs) {
      if (o.dead) continue;
      if (o.hitFlash > 0) o.hitFlash -= dt;
      if (o.hitCd > 0) o.hitCd -= dt;
      if (o.kind === 'tomb') {
        o.summonCd -= dt;
        if (o.summonCd <= 0) {
          o.summonCd = 4.5;
          if (this.shots.filter(s => !s.dead && s.kind === 'shard').length < 8) {
            const a = this.rng.range(0, Math.PI * 2);
            const sp = this.shotSpeedBase * 1.1;
            const hp = waveHpMult(this.wave) * SWING.shotHp * 0.45 * this.shotHpBase;
            this.shots.push({
              id: this.rng.int(1, 1e9), x: o.x + Math.cos(a) * 24, y: o.y + Math.sin(a) * 24,
              vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, hp, maxHp: hp, r: 12, boss: false, dead: false,
              kind: 'shard', hue: 155, hitFlash: 0, chain: 0, born: this.time, baseSpeed: sp, shell: 0, maxShell: 0,
              fresh: SWING.freshTime, phase: 'approach', timer: 0, dashCd: 0, aim: a, summon: 0,
              knockVx: 0, knockVy: 0, knockTimer: 0, knockCd: 0, pushCd: 0, slowTimer: 0, slowAmt: 0, burnTimer: 0, burnDps: 0,
            });
            this.events.push({ type: 'summon', x: o.x, y: o.y });
          }
        }
      } else if (o.kind === 'tesla') {
        o.cd -= dt;
        if (o.cd <= 0) {
          o.cd = 0.7;
          const pts = [];
          const dmg = this.atk * 1.4;
          for (const s of this.shots) {
            if (s.dead || s.fresh > 0 || s.kind === 'gold') continue;
            if (Math.hypot(s.x - o.x, s.y - o.y) <= o.r + s.r) {
              s.hp -= dmg; s.hitFlash = 0.1; s.slowTimer = Math.max(s.slowTimer || 0, 0.6); s.slowAmt = Math.max(s.slowAmt || 0, 0.75);
              this.stats.damage += dmg;
              pts.push({ x: s.x, y: s.y });
              if (s.hp <= 0) this.explode(s, 1, false);
            }
          }
          if (pts.length) this.events.push({ type: 'arc', points: [{ x: o.x, y: o.y }, ...pts] });
        }
      }
    }
    this.stageObjs = this.stageObjs.filter(o => !o.dead);
  }

  spawnBarrel() {
    if (!this.world || this.demo) return;
    const isWaste = stageOf(this.wave).key === 'bg_wasteland';
    const cap = SWING.barrelMax + (this.waveEvent === 'barrels' ? 1 : 0) + (isWaste ? 1 : 0);
    if (this.barrels.length >= cap) return;
    for (let i = 0; i < 10; i++) {
      const a = this.rng.range(0, Math.PI * 2);
      const dist = this.rng.range(115, 330);
      let x = this.pivot.x + Math.cos(a) * dist;
      let y = this.pivot.y + Math.sin(a) * dist;
      const wa = Math.atan2(y, x);
      const maxR = Math.max(40, this.worldR(wa) - 65);
      const wd = Math.hypot(x, y);
      if (wd > maxR) { x = Math.cos(wa) * maxR; y = Math.sin(wa) * maxR; }
      if (Math.hypot(x - this.pivot.x, y - this.pivot.y) < 95) continue;
      if (this.barrels.some(b => !b.dead && Math.hypot(b.x - x, b.y - y) < 85)) continue;
      this.barrels.push({ x, y, r: SWING.barrelSize, dead: false, born: this.time });
      this.events.push({ type: 'barrelSpawn', x, y });
      return;
    }
  }

  detonateBarrel(b, depth) {
    if (!b || b.dead) return;
    b.dead = true;
    const d0 = depth || 0;
    const radius = SWING.barrelRadius * this.blastBonus;
    const dmg = SWING.barrelDmg * this.atk;
    this.stats.barrels++;
    this.events.push({ type: 'barrelBoom', x: b.x, y: b.y, radius });
    for (const o of this.shots) {
      if (o.dead || o.fresh > 0) continue;
      const dx = o.x - b.x, dy = o.y - b.y;
      const dist = Math.hypot(dx, dy);
      if (dist < radius + o.r) {
        if (o.shell > 0) {
          this.stats.shells += o.shell;
          this.events.push({ type: 'crack', x: o.x, y: o.y, left: 0, n: o.shell, byChain: true });
          o.shell = 0;
        }
        if (o.boneShield > 0) {
          this.events.push({ type: 'crack', x: o.x, y: o.y, left: 0, n: o.boneShield, byChain: true });
          o.boneShield = 0;
        }
        if (o.frontShield) o.frontShield = false;
        o.hp -= dmg;
        o.hitFlash = 0.14;
        if (o.hp <= 0) this.explode(o, Math.min(SWING.chainDepth, d0 + 1), false);
        else if (!o.boss && o.kind !== 'gold') {
          const nd = dist || 1;
          this.applyKnock(o, dx / nd, dy / nd, 1500, false);
        }
      }
    }
    if (d0 < 3) {
      for (const other of this.barrels) {
        if (!other.dead && Math.hypot(other.x - b.x, other.y - b.y) < radius + other.r) {
          this.detonateBarrel(other, d0 + 1);
        }
      }
    }
  }

  spawnPickup(x, y, forceKind) {
    if (!this.world || this.demo) return;
    if (this.pickups.length >= 4) return;
    let kind = forceKind;
    if (!kind) {
      const r = this.rng.next();
      const hurt = this.lives < this.maxLives;
      if (r < (hurt ? 0.28 : 0.12)) kind = 'heal';
      else if (r < (hurt ? 0.56 : 0.45)) kind = 'charge';
      else if (r < (hurt ? 0.80 : 0.75)) kind = 'magnet';
      else kind = 'shield';
    }
    const life = this.pickupLifeDur;
    const p = { x, y, r: 16, kind, life, maxLife: life, done: false };
    this.clampPoint(p, 48);
    this.pickups.push(p);
    this.events.push({ type: 'pickupSpawn', x: p.x, y: p.y, kind });
  }

  collectPickup(p) {
    if (!p || p.done) return;
    p.done = true;
    this.stats.pickupsGot++;
    if (p.kind === 'heal') {
      if (this.lives < this.maxLives) this.lives++;
      else {
        const bonus = 30;
        this.coinCount += bonus; this.stats.coins += bonus;
        if (this.overdrive <= 0) this.addCharge(20);
      }
    } else if (p.kind === 'charge') {
      if (this.overdrive <= 0) {
        this.addCharge(28);
      } else {
        this.overdrive = Math.min(this.overdriveDur + 1.5, this.overdrive + 1.2);
      }
    } else if (p.kind === 'magnet') {
      this.magnetTimer = SWING.magnetTime;
    } else if (p.kind === 'shield') {
      this.brainShield = true;
    }
    this.events.push({ type: 'pickup', kind: p.kind, x: p.x, y: p.y });
  }

  goldWave() {
    this.events.push({ type: 'goldWave', x: this.pivot.x, y: this.pivot.y });
    for (const c of this.coins) {
      if (!c.done) { c.done = true; this.collect(c.value); }
    }
    for (const s of this.shots) {
      if (s.dead || s.fresh > 0 || s.kind === 'gold') continue;
      const dx = s.x - this.pivot.x, dy = s.y - this.pivot.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d < 290 && !s.boss) this.applyKnock(s, dx / d, dy / d, 1400, false);
    }
  }

  explodeBomber(s, depth) {
    if (s.exploded) return;
    s.exploded = true;
    const radius = SWING.bomberRadius * this.blastBonus;
    const dmg = SWING.bomberDmg * this.atk;
    this.events.push({ type: 'bomberBoom', x: s.x, y: s.y, radius });
    for (const o of this.shots) {
      if (o.dead || o === s || o.fresh > 0) continue;
      const dx = o.x - s.x, dy = o.y - s.y;
      const dist = Math.hypot(dx, dy);
      if (dist < radius + o.r) {
        if (o.shell > 0) {
          this.stats.shells += o.shell;
          this.events.push({ type: 'crack', x: o.x, y: o.y, left: 0, n: o.shell, byChain: true });
          o.shell = 0;
        }
        if (o.boneShield > 0) {
          this.events.push({ type: 'crack', x: o.x, y: o.y, left: 0, n: o.boneShield, byChain: true });
          o.boneShield = 0;
        }
        if (o.frontShield) o.frontShield = false;
        o.hp -= dmg;
        o.hitFlash = 0.14;
        if (o.hp <= 0) this.explode(o, Math.min(SWING.chainDepth, (depth || 0) + 1), false);
        else if (!o.boss && o.kind !== 'gold') {
          const nd = dist || 1;
          this.applyKnock(o, dx / nd, dy / nd, 1300, false);
        }
      }
    }
    for (const b of this.barrels) {
      if (!b.dead && Math.hypot(b.x - s.x, b.y - s.y) < radius + b.r) {
        this.detonateBarrel(b, (depth || 0) + 1);
      }
    }
  }

  rerollChoices() {
    if (this.state !== 'levelup' || this.rerolls <= 0) return false;
    this.rerolls--;
    this.choices = this.rollChoices();
    this.events.push({ type: 'reroll', left: this.rerolls });
    return true;
  }

  grantAdRerollAndRoll() {
    if (this.state !== 'levelup' || this.adRerollsLeft <= 0) return false;
    this.adRerollsLeft--;
    this.choices = this.rollChoices();
    this.events.push({ type: 'reroll', left: this.rerolls, ad: true });
    return true;
  }

  updateWhip(dt) {
    if (this.whipTimer > 0) this.whipTimer -= dt;
    if (this.whipCd > 0) this.whipCd -= dt;
    const c = this.core;
    const sp = this.coreSpeed || 0;
    const minSp = SWING.whipMinSpeed * (this.effect === 'gale' ? 0.85 : 1);
    if (sp > 200) {
      const dirX = c.vx / sp, dirY = c.vy / sp;
      if (this.holding && this.whipCd <= 0 && sp >= minSp) {
        const dot = this.prevCoreDir ? (dirX * this.prevCoreDir.x + dirY * this.prevCoreDir.y) : 1;
        // 转向的快慢和提速的快慢都按「每秒」算（60 帧下一帧转 44° 就是 46 弧度/秒、一帧提 360 就是 21600 像素/秒²）。
        // 以前按「一帧」算：帧率一低，同一套动作一帧里转过的角度变大，匀速画圈也会不停触发甩鞭
        const step = Math.max(dt, 1e-4);
        const turnRate = this.prevCoreDir ? Math.acos(Math.max(-1, Math.min(1, dot))) / step : 0;
        const accel = (sp - this.prevCoreSpeed) / step;
        const sharpTurn = turnRate > 32 && this.prevCoreSpeed > 680;
        const surge = accel > 13500;
        if (sharpTurn || surge) {
          this.whipTimer = this.whipWin;
          this.whipCd = SWING.whipCd;
          this.events.push({ type: 'whipPrime', x: c.x, y: c.y });
        }
      }
      this.prevCoreDir = { x: dirX, y: dirY };
    } else {
      this.prevCoreDir = null;
    }
    this.prevCoreSpeed = sp;
  }

  applyElementalHit(s, isSecondary) {
    const fr = this.frostRatio;
    const br = this.burnRate;
    const hadSlow = s.slowTimer > 0;
    const hadBurn = s.burnTimer > 0;
    if (fr > 0) {
      s.slowTimer = Math.max(s.slowTimer || 0, 2.4);
      s.slowAmt = Math.max(s.slowAmt || 0, fr);
      if (this.effect === 'frost' && this.ballStar >= 3 && !isSecondary && this.rng.chance(0.18)) {
        s.slowTimer = Math.max(s.slowTimer, 0.9);
        s.slowAmt = Math.max(s.slowAmt, 0.92);
      }
    }
    if (br > 0) {
      s.burnTimer = Math.max(s.burnTimer || 0, 3.0);
      s.burnDps = Math.max(s.burnDps || 0, this.atk * br);
    }
    if (this.hasSynergy('melt') && !isSecondary && ((hadSlow && br > 0) || (hadBurn && fr > 0))) {
      const meltDmg = this.atk * 0.5;
      s.hp -= meltDmg;
      this.stats.damage += meltDmg;
      this.events.push({ type: 'melt', x: s.x, y: s.y });
    }
    const jumps = this.arcTargets;
    if (jumps > 0 && !isSecondary) {
      const seen = new Set([s]);
      const points = [{ x: s.x, y: s.y }];
      let cur = s;
      const arcDmg = this.atk * 0.38 * (this.hasSynergy('thunder_twin') ? 1.4 : 1);
      for (let j = 0; j < jumps; j++) {
        let best = null, bestD = 165;
        for (const o of this.shots) {
          if (o.dead || o.fresh > 0 || seen.has(o)) continue;
          const d = Math.hypot(o.x - cur.x, o.y - cur.y);
          if (d < bestD) { bestD = d; best = o; }
        }
        if (!best) break;
        seen.add(best);
        points.push({ x: best.x, y: best.y });
        if (best.shell > 0) {
          best.shell--;
          this.stats.shells++;
          this.events.push({ type: 'crack', x: best.x, y: best.y, left: best.shell, n: 1, byChain: true });
        } else {
          best.hp -= arcDmg;
          best.hitFlash = 0.08;
          this.stats.damage += arcDmg;
          if (fr > 0) { best.slowTimer = Math.max(best.slowTimer || 0, 1.8); best.slowAmt = Math.max(best.slowAmt || 0, fr * 0.8); }
          if (best.hp <= 0) {
            if (this.hasSynergy('mag_storm')) this.dropCoins(best.x, best.y, 1);
            this.explode(best, 1, false);
          }
        }
        cur = best;
      }
      if (points.length > 1) this.events.push({ type: 'arc', points });
    }
  }

  applyKnock(s, ux, uy, sp, isWhip) {
    if (!s || s.dead || s.kind === 'gold') return;
    if (s.kind === 'bomber' && !s.armed) {
      s.armed = true;
      s.fuse = SWING.bomberFuse;
      this.events.push({ type: 'bomberArm', x: s.x, y: s.y });
    }
    // 刚被锤子击飞过的僵尸在 knockCd 秒内不再被锤子击飞：这段时间里锤子打上去只掉血、不往外推，
    // 僵尸留在锤子的轨道里挨下一下，而不是每挨一下就被推出轨道、要追着打。
    // 记在 pushCd 上，不借用 knockCd：那是保龄球撞击自己的受击冷却（见 updateKnock），两者不能互相屏蔽
    if (SWING.knockCd > 0 && s.pushCd > 0) return;
    const mult = (isWhip ? 1.35 : 1) * (this.effect === 'gale' ? (this.ballStar >= 3 ? 1.62 : 1.3) : 1) * (s.boss ? 0.14 : 1);
    const kSp = clamp(SWING.knockBase * (0.65 + sp / 2400) * mult, 0, SWING.knockMax);
    s.knockVx = ux * kSp;
    s.knockVy = uy * kSp;
    s.knockTimer = s.boss ? 0.14 : 0.42;
    if (SWING.knockCd > 0) s.pushCd = Math.max(s.pushCd || 0, SWING.knockCd);
  }

  updateKnock(s, dt) {
    if (s.knockTimer <= 0) return;
    s.knockTimer -= dt;
    s.x += s.knockVx * dt;
    s.y += s.knockVy * dt;
    const damp = Math.exp(-SWING.knockDecay * dt);
    s.knockVx *= damp;
    s.knockVy *= damp;
    const kSp = Math.hypot(s.knockVx, s.knockVy);
    if (this.world) {
      const n = this.clampPoint(s, s.r + 4);
      if (n && kSp >= SWING.knockMinHit) {
        const dmg = this.atk * SWING.wallSlamMult * this.knockDmgMult;
        if (s.shell > 0) {
          s.shell--; this.stats.shells++;
          this.events.push({ type: 'crack', x: s.x, y: s.y, left: s.shell, n: 1 });
        }
        s.hp -= dmg; s.hitFlash = 0.14;
        this.stats.damage += dmg;
        this.stats.wallSlams++;
        s.knockVx = -s.knockVx * 0.35; s.knockVy = -s.knockVy * 0.35; s.knockTimer = 0;
        this.events.push({ type: 'wallSlam', x: s.x, y: s.y, dmg });
        if (s.kind === 'bomber' && s.armed && s.hp > 0) s.fuse = Math.min(s.fuse, 0.01);
        if (s.hp <= 0) { this.stats.knockKills++; this.explode(s, 0, false); }
        return;
      }
      // 古堡反弹石柱：被击飞的僵尸撞柱触发额外撞墙伤害并反弹
      if (kSp >= SWING.knockMinHit && this.stageObjs && this.stageObjs.length) {
        for (const obj of this.stageObjs) {
          if (obj.dead || obj.kind !== 'pillar') continue;
          const pdx = s.x - obj.x, pdy = s.y - obj.y;
          const pd = Math.hypot(pdx, pdy) || 1;
          if (pd < obj.r + s.r) {
            const pnx = pdx / pd, pny = pdy / pd;
            s.x = obj.x + pnx * (obj.r + s.r + 1);
            s.y = obj.y + pny * (obj.r + s.r + 1);
            const vn = s.knockVx * pnx + s.knockVy * pny;
            if (vn < 0) { s.knockVx -= 1.8 * vn * pnx; s.knockVy -= 1.8 * vn * pny; }
            const pDmg = this.atk * SWING.wallSlamMult * this.knockDmgMult;
            s.hp -= pDmg; s.hitFlash = 0.14; obj.hitFlash = 0.15;
            this.stats.damage += pDmg; this.stats.wallSlams++;
            this.events.push({ type: 'wallSlam', x: s.x, y: s.y, dmg: pDmg });
            if (s.hp <= 0) { this.stats.knockKills++; this.explode(s, 0, false); return; }
          }
        }
      }
    }
    if (kSp >= SWING.knockMinHit && !s.dead) {
      for (const o of this.shots) {
        if (o === s || o.dead || o.fresh > 0 || o.knockCd > 0) continue;
        const dx = o.x - s.x, dy = o.y - s.y;
        const rr = s.r + o.r;
        if (dx * dx + dy * dy <= rr * rr) {
          o.knockCd = 0.25;
          const dmg = this.atk * SWING.bowlingMult * this.knockDmgMult;
          if (o.shell > 0) {
            o.shell--; this.stats.shells++;
            this.events.push({ type: 'crack', x: o.x, y: o.y, left: o.shell, n: 1, byChain: true });
          } else {
            o.hp -= dmg; o.hitFlash = 0.12;
            this.stats.damage += dmg;
          }
          const d = Math.hypot(dx, dy) || 1;
          o.knockVx = (dx / d) * kSp * 0.72;
          o.knockVy = (dy / d) * kSp * 0.72;
          o.knockTimer = o.boss ? 0.12 : 0.45;
          s.knockVx *= 0.65; s.knockVy *= 0.65;
          this.events.push({ type: 'knock', x: o.x, y: o.y, dmg });
          if (s.kind === 'bomber' && s.armed) s.fuse = Math.min(s.fuse, 0.01);
          if (o.hp <= 0 && !o.dead) { this.stats.knockKills++; this.explode(o, 1, false); }
        }
      }
    }
    if (s.knockTimer <= 0 || kSp < 45) { s.knockTimer = 0; s.knockVx = 0; s.knockVy = 0; }
  }

  // 暴走槽攒满：进入暴走
  startOverdrive() {
    this.charge = 0;
    this.overdriveReadySent = false;
    this.overdriveExtend = 0;
    this.overdrive = this.overdriveDur;
    this.overdrives++;
    // 清空敌方未反弹弹丸并震开贴脸尸群
    this.enemyShots = this.enemyShots.filter(e => e.deflected);
    for (const s of this.shots) {
      if (s.dead || s.fresh > 0 || s.kind === 'gold') continue;
      const dx = s.x - this.pivot.x, dy = s.y - this.pivot.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d < 210 && !s.boss) this.applyKnock(s, dx / d, dy / d, 1800, true);
    }
    this.events.push({ type: 'overdrive' });
  }

  // 全垒打（僵尸王强化）：每 25 连击一次的冲击波，震碎全场铁锅并重创所有僵尸
  nova(x, y) {
    this.events.push({ type: 'nova', x, y });
    for (const o of this.shots) {
      if (o.dead || o.fresh > 0) continue;
      if (o.shell > 0) {
        this.stats.shells += o.shell;
        this.events.push({ type: 'crack', x: o.x, y: o.y, left: 0, n: o.shell, byChain: true });
        o.shell = 0;
        continue;
      }
      o.hp -= this.atk * SWING.chainDamage * SWING.novaDamage;
      if (o.hp <= 0) this.explode(o, SWING.chainDepth, true);
    }
  }

  // 僵尸王强化：把还没拿满的洗一遍，取前两项
  rollBossChoices() {
    const avail = SWING_BOSS_RELICS.filter(r => this.bossCount(r.id) < (r.max || 1));
    this.rng.shuffle(avail);
    return avail.slice(0, 2).map(r => r.id);
  }

  update(dt) {
    // 升级选择、僵尸王选择期间整个战场暂停
    if (this.state !== 'aim') return;
    this.time += dt;
    if (this.grace > 0) this.grace -= dt;
    if (this.shield > 0) this.shield -= dt;
    if (this.magnetTimer > 0) this.magnetTimer -= dt;
    if (this.overdrive > 0) {
      this.overdrive -= dt;
      if (this.overdrive <= 0) { this.overdrive = 0; this.events.push({ type: 'overdriveEnd' }); }
    }
    // 连击有时间窗口，超时清零
    if (this.comboTimer > 0) { this.comboTimer -= dt; if (this.comboTimer <= 0) this.combo = 0; }
    if (this.contractOffer) {
      this.contractOffer.timer -= dt;
      if (this.contractOffer.timer <= 0) this.contractOffer = null;
    }
    this.updateCamera(dt);
    this.updatePivot(dt);
    this.updateCore(dt);
    this.updateUlt(dt);
    this.updateStageObjs(dt);
    // 周期刷新炸药桶（荒地油桶遍地加快刷新）
    if (this.world && !this.demo && this.wave >= 2) {
      this.barrelTimer -= dt;
      if (this.barrelTimer <= 0) {
        const isWaste = stageOf(this.wave).key === 'bg_wasteland';
        this.barrelTimer = SWING.barrelGap * (isWaste ? 0.65 : 1);
        this.spawnBarrel();
      }
    }
    // 本波僵尸还没放完（第 3 波起偶发小群齐冲，增强割草爽感；淘金狂潮改为限时刷钱袋）
    if (this.mode === 'goldrush' && !this.demo) {
      this.rushTimer -= dt;
      this.wave = Math.min(4, 1 + Math.floor((SPECIAL_MODES.goldrush.duration - Math.max(0, this.rushTimer)) / 15));
      this.rushSpawnCd -= dt;
      if (this.rushSpawnCd <= 0) {
        this.rushSpawnCd = Math.max(0.55, 1.35 - this.wave * 0.16);
        const liveGold = this.shots.filter(o => !o.dead && o.kind === 'gold').length;
        if (liveGold < 10) this.spawnGold();
        if (this.shots.length < 16 && this.rng.chance(0.45)) this.spawnShot('basic');
      }
      if (this.rushTimer <= 0) {
        this.rushTimer = 0;
        this.cleared = true;
        this.state = 'won';
        this.events.push({ type: 'clear', wave: this.wave });
        return;
      }
    } else if (this.toSpawn > 0 || this.swarmBonus > 0) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnTimer += this.spawnGap;
        if (this.toSpawn > 0) {
          if (this.world && !this.demo && this.wave >= 3 && this.toSpawn >= 3 && this.wave % 5 !== 0 && this.rng.chance(0.26)) {
            const clumpA = this.rng.range(0, Math.PI * 2);
            const n = Math.min(3, this.toSpawn);
            for (let k = 0; k < n; k++) {
              this.toSpawn--;
              this.spawnShot(null, clumpA + (k - 1) * 0.14);
            }
          } else {
            this.toSpawn--;
            this.spawnShot();
          }
        } else if (this.swarmBonus > 0) {
          this.swarmBonus--;
          this.spawnShot();
        }
      }
    }
    // 战神形态（4 阶）：每 10 秒释放一次金光战神震波
    if (this.heroStage >= 4 && !this.demo) {
      this.godPulseTimer -= dt;
      if (this.godPulseTimer <= 0) {
        this.godPulseTimer = SWING.godPulseGap;
        this.events.push({ type: 'godPulse', x: this.pivot.x, y: this.pivot.y });
        for (const o of this.shots) {
          if (o.dead || o.fresh > 0 || o.kind === 'gold') continue;
          const dx = o.x - this.pivot.x, dy = o.y - this.pivot.y;
          const d = Math.hypot(dx, dy) || 1;
          if (d < 220 + o.r) {
            const pDmg = this.atk * 1.6 * (o.boss || o.elite ? this.bossDmgMult : 1);
            o.hp -= pDmg; o.hitFlash = 0.12; this.stats.damage += pDmg;
            if (o.hp <= 0) this.explode(o, 1, false);
            else if (!o.boss) this.applyKnock(o, dx / d, dy / d, 1400, false);
          }
        }
      }
    }
    // 钱袋僵尸：这一波放到一半时出现一颗（doubleGold 事件再加一颗）
    if (this.goldAt >= 0 && this.toSpawn <= this.goldAt) { this.goldAt = -1; this.spawnGold(); }
    if (this.extraGoldAt >= 0 && this.toSpawn <= this.extraGoldAt) { this.extraGoldAt = -1; this.spawnGold(); }
    if (this.elitePending && this.toSpawn <= 2) { this.elitePending = false; this.spawnElite(); }
    for (const s of this.shots) {
      if (s.dead) continue;
      if (s.hitFlash > 0) s.hitFlash -= dt;
      if (s.hitCd > 0) s.hitCd -= dt;
      if (s.fresh > 0) s.fresh -= dt;
      if (s.knockCd > 0) s.knockCd -= dt;
      if (s.pushCd > 0) s.pushCd -= dt;
      if (s.hasteTimer > 0) s.hasteTimer -= dt;
      if (s.slowTimer > 0) { s.slowTimer -= dt; if (s.slowTimer <= 0) s.slowAmt = 0; }
      if (s.burnTimer > 0) {
        s.burnTimer -= dt;
        const bDmg = (s.burnDps || 0) * dt;
        s.hp -= bDmg;
        this.stats.damage += bDmg;
        if (s.hp <= 0) { this.explode(s, 0, false); continue; }
      }
      if (s.armed && s.kind === 'bomber') {
        s.fuse -= dt;
        if (s.fuse <= 0) { this.explode(s, 0, false); continue; }
      }
      if (s.knockTimer > 0) {
        this.updateKnock(s, dt);
        if (s.dead) continue;
      }
      const kind = s.kind || 'basic';
      if (kind === 'healer') this.updateHealer(s, dt);
      if (kind === 'ghost') this.updateGhost(s, dt);
      if (s.boss && this.world && !this.demo) this.updateBossSkill(s, dt);
      if (kind === 'gold') this.moveGold(s, dt);
      else if (kind === 'spitter') this.moveSpitter(s, dt);
      else if (kind === 'jumper') this.moveJumper(s, dt);
      else if (s.boss && (s.skillPhase === 'chargeWindup' || s.skillPhase === 'bossCharge' || s.skillPhase === 'matriarchWindup')) { /* Boss 技能接管移动 */ }
      else if (s.phase === 'windup' || s.phase === 'dash') this.moveDash(s, dt);
      else this.moveHoming(s, dt, kind === 'dash');
      // 飞出场地太远就消散，绝不让任何僵尸永远留在场上
      if (this.tooFar(s)) s.dead = true;
    }
    // 僵尸王：每过几秒在身边放出几只小僵尸（放在移动之后，新出现的小僵尸下一帧再移动）
    if (!this.demo) {
      for (const s of this.shots) {
        if (s.dead || !s.boss) continue;
        s.summon -= dt;
        if (s.summon <= 0) { s.summon = SWING.bossSummonGap; this.summonMinions(s); }
      }
    }
    this.collide();
    // 酸液弹更新：未反弹命中脑子，已反弹击中僵尸或引爆炸药桶
    for (const e of this.enemyShots) {
      if (e.dead) continue;
      e.px = e.x; e.py = e.y;
      e.x += e.vx * dt; e.y += e.vy * dt;
      e.life -= dt;
      if (e.life <= 0) { e.dead = true; continue; }
      if (!e.deflected) {
        const rr = e.r + SWING.guardRadius;
        const dx = e.x - this.pivot.x, dy = e.y - this.pivot.y;
        if (dx * dx + dy * dy < rr * rr) {
          e.dead = true;
          if (this.grace > 0 || this.shield > 0 || this.demo) {
            this.events.push({ type: 'deflect', x: e.x, y: e.y });
          } else {
            this.breach(e);
          }
        }
      } else {
        for (const s of this.shots) {
          if (s.dead || s.fresh > 0) continue;
          const rr = e.r + s.r;
          if ((s.x - e.x) * (s.x - e.x) + (s.y - e.y) * (s.y - e.y) <= rr * rr) {
            e.dead = true;
            if (s.shell > 0) {
              this.stats.shells += s.shell;
              this.events.push({ type: 'crack', x: s.x, y: s.y, left: 0, n: s.shell, byChain: true });
              s.shell = 0;
            }
            const dmg = SWING.acidDeflectDmg * this.atk;
            s.hp -= dmg; s.hitFlash = 0.14; this.stats.damage += dmg;
            this.events.push({ type: 'deflectHit', x: s.x, y: s.y, dmg });
            if (s.hp <= 0) this.explode(s, 0, false);
            else this.applyKnock(s, e.vx / (Math.hypot(e.vx, e.vy) || 1), e.vy / (Math.hypot(e.vx, e.vy) || 1), 1600, true);
            break;
          }
        }
        if (!e.dead) {
          for (const b of this.barrels) {
            if (!b.dead && Math.hypot(b.x - e.x, b.y - e.y) <= b.r + e.r) {
              e.dead = true;
              this.detonateBarrel(b, 0);
              break;
            }
          }
        }
      }
    }
    this.enemyShots = this.enemyShots.filter(e => !e.dead);
    // 补给道具更新：支点或任意锤头擦过即拾取
    for (const p of this.pickups) {
      if (p.done) continue;
      p.life -= dt;
      if (p.life <= 0) { p.done = true; continue; }
      const rp = p.r + SWING.guardRadius;
      const rc = p.r + this.coreSize + 6;
      const nearPivot = (p.x - this.pivot.x) ** 2 + (p.y - this.pivot.y) ** 2 <= rp * rp;
      const nearCore = (p.x - this.core.x) ** 2 + (p.y - this.core.y) ** 2 <= rc * rc;
      const nearCore2 = this.core2 && ((p.x - this.core2.x) ** 2 + (p.y - this.core2.y) ** 2 <= rc * rc);
      if (nearPivot || nearCore || nearCore2) this.collectPickup(p);
    }
    this.pickups = this.pickups.filter(p => !p.done);
    this.barrels = this.barrels.filter(b => !b.dead);
    // 僵尸冲到支点身边还没被打掉，就算被击中：扣一点生命
    for (const s of this.shots) {
      if (s.dead) continue;
      // 钱袋僵尸不伤人；刚裂出来的小僵尸和刚被召唤出来的小僵尸有一小段保护期；半空的跳跳僵尸不撞脑子
      if (s.kind === 'gold' || s.fresh > 0 || (s.phase === 'jumping' && s.jumpZ > 0.25)) continue;
      const dx = s.x - this.pivot.x, dy = s.y - this.pivot.y;
      const rr = s.r + SWING.guardRadius;
      if (dx * dx + dy * dy < rr * rr) {
        s.dead = true;
        // 开局保护或刚被击中过：僵尸被弹开，但不扣生命
        // 展示对局永远不会失败：漏掉的僵尸只是被弹开
        if (this.grace > 0 || this.shield > 0 || this.demo) { this.events.push({ type: 'deflect', x: s.x, y: s.y }); continue; }
        if (s.boss) { this.stats.bossLeaks++; this.events.push({ type: 'bossLeak', x: s.x, y: s.y }); }
        this.breach(s);
      }
    }
    this.shots = this.shots.filter(s => !s.dead);
    // 金币：矩形测试模式保留重力落地；世界场地改成四散 + 磁力吸回脑子
    if (!this.world) {
      for (const c of this.coins) {
        c.vy += 900 * dt; c.x += c.vx * dt; c.y += c.vy * dt;
        if (c.y >= this.floorY() - 20 && !c.done) { c.done = true; this.collect(c.value); }
      }
    } else {
      const magR = this.coinMagnetR;
      for (const c of this.coins) {
        if (c.done) continue;
        c.age = (c.age || 0) + dt;
        const dx = this.pivot.x - c.x, dy = this.pivot.y - c.y;
        const d = Math.hypot(dx, dy) || 1;
        const nearCore = Math.hypot(this.core.x - c.x, this.core.y - c.y) < 95
          || (this.core2 && Math.hypot(this.core2.x - c.x, this.core2.y - c.y) < 95);
        if (this.magnetTimer > 0 || c.age >= SWING.coinAutoTime || d <= magR || nearCore) {
          c.pull = true;
        }
        if (c.pull) {
          const pullSp = this.magnetTimer > 0 ? 780 : 620;
          c.vx += ((dx / d) * pullSp - c.vx) * Math.min(1, dt * 10);
          c.vy += ((dy / d) * pullSp - c.vy) * Math.min(1, dt * 10);
        } else {
          const drag = Math.exp(-SWING.coinDrag * dt);
          c.vx *= drag; c.vy *= drag;
        }
        c.x += c.vx * dt; c.y += c.vy * dt;
        if (d <= 26 || c.age > 6.5) { c.done = true; this.collect(c.value); }
      }
    }
    this.coins = this.coins.filter(c => !c.done);
    this.bolts = this.bolts.filter(b => (b.life -= dt) > 0);
    // 本波清空了（淘金狂潮靠 60 秒倒计时结算，不走 endWave）
    if (this.mode !== 'goldrush' && this.toSpawn <= 0 && this.swarmBonus <= 0 && this.shots.length === 0 && this.state === 'aim') this.endWave();
  }

  updatePivot(dt) {
    if (this.holding && this.stick) {
      const sx = this.stick.x, sy = this.stick.y;
      const len = Math.hypot(sx, sy);
      if (len > SWING.stickDead) {
        const a = this.stickAnchor;
        const m = this.stickMean;
        const ease = 1 - Math.exp(-dt / 0.25);
        m.x += (sx - m.x) * ease; m.y += (sy - m.y) * ease;
        const ml = Math.hypot(m.x, m.y);
        if (ml > SWING.stickDrift / 100) {
          const step = SWING.stickWalk * this.walkScale * dt * Math.min(1, (ml - SWING.stickDrift / 100) / (1 - SWING.stickDrift / 100));
          a.x += m.x / ml * step; a.y += m.y / ml * step;
          this.clampPoint(a, this.world ? SWING.guardRadius : 0);
          this.placeStick();
        }
      }
    }
    if (this.weaponType !== 'flail') {
      const mx = this.altMove.x, my = this.altMove.y;
      const mlen = Math.hypot(mx, my);
      if (mlen > 0.08) {
        const spd = SWING.stickWalk * this.walkScale * 1.05 * Math.min(1, mlen);
        this.pivot.vx = (mx / mlen) * spd;
        this.pivot.vy = (my / mlen) * spd;
        this.pivot.x += this.pivot.vx * dt;
        this.pivot.y += this.pivot.vy * dt;
        this.target.x = this.pivot.x; this.target.y = this.pivot.y;
      } else {
        const damp = Math.pow(0.75, dt * 60);
        this.pivot.vx *= damp; this.pivot.vy *= damp;
        this.pivot.x += this.pivot.vx * dt; this.pivot.y += this.pivot.vy * dt;
      }
      if (this.world) {
        const n = this.clampPoint(this.pivot, SWING.guardRadius + 4);
        if (n) {
          const vn = this.pivot.vx * n.x + this.pivot.vy * n.y;
          if (vn > 0) { this.pivot.vx -= vn * n.x; this.pivot.vy -= vn * n.y; }
        }
      }
      return;
    }
    // 支点像被一根硬弹簧拉着追手指：加速度正比于差距，再用阻尼收敛。
    // 这样手指突然一甩，支点会先冲过头再弹回来，把动量传给链锤。
    const p = this.pivot, t = this.target;
    p.vx += (t.x - p.x) * SWING.pivotSpring * dt;
    p.vy += (t.y - p.y) * SWING.pivotSpring * dt;
    const damp = Math.pow(SWING.pivotDamp, dt * 60);
    p.vx *= damp; p.vy *= damp;
    // 支点追手指有速度上限。手指甩得比它快时支点追不上，链条才会绷直，链锤才会被甩出去。
    // 没有这个上限的话，支点会跟着手指原地打转，链锤只是挂在下面跟着走，永远打不到东西。
    const pv = Math.hypot(p.vx, p.vy);
    if (pv > SWING.pivotMaxSpeed) { p.vx *= SWING.pivotMaxSpeed / pv; p.vy *= SWING.pivotMaxSpeed / pv; }
    p.x += p.vx * dt; p.y += p.vy * dt;
    // 世界场地：脑子不会滑出边界；贴边时去掉向外的速度
    if (this.world) {
      const n = this.clampPoint(p, SWING.guardRadius + 4);
      if (n) {
        const vn = p.vx * n.x + p.vy * n.y;
        if (vn > 0) { p.vx -= vn * n.x; p.vy -= vn * n.y; }
      }
    }
    // 按住时，手臂的拖拽力直接作用在链锤上：这是「抡」的发力来源。
    // 「手臂发力」类强化（麒麟臂天赋、麒麟臂强化）加的是这股力，而不是让支点追得更快：
    // 支点追得太快就永远落后于手指，铁链反而绷不直（实测会让成绩越点越差）
    if (this.holding) {
      const power = SWING.handPower * this.handBoost * (1 + (this.mods.hand || 0));
      this.core.vx += p.vx * power * dt;
      this.core.vy += p.vy * power * dt;
      // 第二个锤头也吃一部分拖拽力，不然它只是被动地挂在后面，甩不起来
      if (this.core2) {
        this.core2.vx += p.vx * power * SWING.twinHand * dt;
        this.core2.vy += p.vy * power * SWING.twinHand * dt;
      }
    }
  }

  // 链锤：被链子拴在支点上。链子只能拉、不能推，所以链锤可以自由飘动，直到链子绷直。
  updateCore(dt) {
    if (this.weaponType !== 'flail') {
      this.updateAltWeapons(dt);
      return;
    }
    const c = this.core;
    const p = this.pivot;
    const len = this.chainLen;
    // 记下这一帧开始时的位置：高速挥击时链锤一帧能飞出几十像素，
    // 只看它当前的位置会直接穿过僵尸，所以碰撞要按它扫过的整条线段来算
    c.px = c.x; c.py = c.y;
    c.vy += SWING.gravity * dt * 0.35;
    c.vx *= Math.pow(SWING.airDrag, dt * 60);
    c.vy *= Math.pow(SWING.airDrag, dt * 60);
    c.x += c.vx * dt; c.y += c.vy * dt;
    let dx = c.x - p.x, dy = c.y - p.y;
    let d = Math.hypot(dx, dy);
    if (d > len) {
      // 链子绷直：把链锤拉回链长处，并去掉沿链子方向向外的速度
      const nx = dx / d, ny = dy / d;
      c.x = p.x + nx * len; c.y = p.y + ny * len;
      // 链锤相对支点的速度才是链子关心的：支点自己移动不应该被当成链锤外飞
      const rvx = c.vx - p.vx, rvy = c.vy - p.vy;
      const radial = rvx * nx + rvy * ny;
      if (radial > 0) {
        // 绷直的绳子会反弹：把向外的分量反过来，留一点弹性
        const bounce = radial * SWING.chainBounce;
        c.vx -= (radial + bounce) * nx;
        c.vy -= (radial + bounce) * ny;
      }
    }
    // 场地边界：链锤撞到边缘就弹回来，并溅出火花，不让它飞出场外
    this.bounceCore(c, this.coreSize);
    // 古堡石柱：链锤撞柱高速弹射
    if (this.stageObjs && this.stageObjs.length) {
      for (const obj of this.stageObjs) {
        if (obj.dead || obj.kind !== 'pillar') continue;
        const pdx = c.x - obj.x, pdy = c.y - obj.y;
        const pd = Math.hypot(pdx, pdy) || 1;
        const rr = obj.r + this.coreSize;
        if (pd < rr) {
          const nx = pdx / pd, ny = pdy / pd;
          c.x = obj.x + nx * rr; c.y = obj.y + ny * rr;
          const vn = c.vx * nx + c.vy * ny;
          if (vn < 0) { c.vx -= 1.85 * vn * nx; c.vy -= 1.85 * vn * ny; }
          obj.hitFlash = 0.16;
          this.events.push({ type: 'wall', x: obj.x + nx * obj.r, y: obj.y + ny * obj.r });
        }
      }
    }
    // 甩得越快，链锤越烫：速度决定伤害
    const sp = Math.hypot(c.vx, c.vy);
    this.coreSpeed = sp;
    // 黑洞锤：挥动时把附近僵尸拉向锤头聚怪（★3 范围 +40% 且附加灼伤）
    if (this.effect === 'void' && sp > 420 && !this.demo) {
      const pullR = this.ballStar >= 3 ? 168 : 120;
      for (const s of this.shots) {
        if (s.dead || s.fresh > 0 || s.boss || s.kind === 'gold') continue;
        const sdx = c.x - s.x, sdy = c.y - s.y;
        const sd = Math.hypot(sdx, sdy) || 1;
        if (sd < pullR && sd > 18) {
          const k = (1 - sd / pullR) * 260 * dt;
          s.x += (sdx / sd) * k; s.y += (sdy / sd) * k;
          if (this.ballStar >= 3) {
            s.burnTimer = Math.max(s.burnTimer || 0, 1.0);
            s.burnDps = Math.max(s.burnDps || 0, this.atk * 0.16);
          }
        }
      }
    }
    this.updateWhip(dt);
    // 高速时甩出火星
    if (sp > SWING.sparkSpeed && this.rng.chance(dt * 30)) {
      this.bolts.push({ x: c.x, y: c.y, vx: -c.vx * 0.15 + this.rng.range(-60, 60), vy: -c.vy * 0.15 + this.rng.range(-60, 60), life: 0.3, maxLife: 0.3 });
    }
    if (this.core2) this.updateCore2(dt);
  }

  // 第二个锤头：拴在第一个锤头上的一节短链。规则和第一个锤头一样，只是支点换成了第一个锤头
  updateCore2(dt) {
    const h = this.core2;
    const c = this.core;
    const len = this.chain2Len;
    h.px = h.x; h.py = h.y;
    h.vy += SWING.gravity * dt * 0.35;
    h.vx *= Math.pow(SWING.airDrag, dt * 60);
    h.vy *= Math.pow(SWING.airDrag, dt * 60);
    h.x += h.vx * dt; h.y += h.vy * dt;
    const dx = h.x - c.x, dy = h.y - c.y;
    const d = Math.hypot(dx, dy);
    if (d > len) {
      const nx = dx / d, ny = dy / d;
      h.x = c.x + nx * len; h.y = c.y + ny * len;
      const rvx = h.vx - c.vx, rvy = h.vy - c.vy;
      const radial = rvx * nx + rvy * ny;
      if (radial > 0) {
        const bounce = radial * SWING.chainBounce;
        h.vx -= (radial + bounce) * nx;
        h.vy -= (radial + bounce) * ny;
      }
    }
    // 场地边界：和第一个锤头一样，撞到边缘弹回来
    this.bounceCore(h, this.coreSize);
    this.core2Speed = Math.hypot(h.vx, h.vy);
  }

  collide() {
    if (this.weaponType !== 'flail') return;
    this.collideHead(this.core, this.coreSpeed || 0, 1);
    if (this.core2) this.collideHead(this.core2, this.core2Speed || 0, SWING.twinDamage);
  }

  // ---- 新武器流派：点按飞剑 / 回旋战刃 / 星环圣刃 ----
  get swordMax() {
    return 3 + (this.twin ? 2 : 0) + (this.weaponType === 'sword' && this.ballStar >= 3 ? 1 : 0) + (this.overdrive > 0 ? 2 : 0);
  }
  get boomerangMax() {
    return 1 + (this.twin ? 1 : 0) + (this.overdrive > 0 ? 1 : 0);
  }
  get orbitMax() {
    return 3 + (this.twin ? 2 : 0) + Math.min(2, Math.floor(this.lv('giant') / 2)) + (this.overdrive > 0 ? 2 : 0);
  }
  get droneMax() {
    return 2 + (this.twin ? 1 : 0) + (this.overdrive > 0 ? 2 : 0);
  }
  get mineMax() {
    return 5 + (this.twin ? 3 : 0) + (this.overdrive > 0 ? 3 : 0);
  }
  get projScale() {
    return 1 + 0.14 * this.lv('giant') + 0.02 * this.tp('balls') + (this.stack('boss_reach', 0.45, 0.2) - 1) + (this.overdrive > 0 ? 0.25 : 0);
  }
  get fireRateMult() {
    return Math.min(2.8, 1 + 0.10 * this.lv('wind') + 0.04 * this.tp('bounce') + (this.stack('boss_swift', 0.4, 0.2) - 1) + (this.overdrive > 0 ? 0.4 : 0));
  }
  setAltMove(dx, dy) {
    const r = SWING.stickRadius * this.walkScale || 1;
    let x = dx / r, y = dy / r;
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    this.altMove.x = x; this.altMove.y = y;
  }
  findNearestTarget(maxDist) {
    const p = this.pivot;
    const lim = maxDist || 460 * this.walkScale;
    let best = null, bestD = lim;
    let bestGold = null, bestGoldD = lim;
    for (const s of this.shots) {
      if (s.dead || s.fresh > 0) continue;
      const d = Math.hypot(s.x - p.x, s.y - p.y);
      if (s.kind === 'gold') {
        if (d < bestGoldD) { bestGoldD = d; bestGold = s; }
      } else if (d < bestD) {
        bestD = d; best = s;
      }
    }
    return best || bestGold;
  }
  fireAuto() {
    if (this.state !== 'aim') return false;
    const p = this.pivot;
    if (this.weaponType === 'boomerang' || this.weaponType === 'beam') {
      // 飞剑彻底取消拖动自动追踪：纯靠玩家手动点按「绝杀灵剑」或走位护体剑圈；
      // 纯自动索敌追踪流派定位专属于「哨卫浮游炮」
      if (this.weaponType === 'boomerang' && this.projectiles.length >= Math.max(1, this.boomerangMax - 1) && this.boomerangMax > 1) return false;
      const range = (this.weaponType === 'boomerang' ? 235 : 250) * this.walkScale;
      const tgt = this.findNearestTarget(range);
      if (!tgt) return false;
      return this.fireAt(tgt.x, tgt.y, { auto: true });
    }
    if (this.weaponType === 'mine') {
      // 自动拖走位布雷：满雷时不再误爆自己布置的雷阵，改为朝追兵前侧补雷
      if (this.mines.length >= this.mineMax) return false;
      const tgt = this.findNearestTarget(320 * this.walkScale);
      let mx = p.x, my = p.y;
      if (tgt) {
        const dx = tgt.x - p.x, dy = tgt.y - p.y;
        const d = Math.hypot(dx, dy) || 1;
        const lead = Math.min(d * 0.55, 68 * this.walkScale);
        mx = p.x + (dx / d) * lead;
        my = p.y + (dy / d) * lead;
      } else if (Math.hypot(this.altMove.x, this.altMove.y) > 0.08) {
        mx = p.x - this.altMove.x * 26 * this.walkScale;
        my = p.y - this.altMove.y * 26 * this.walkScale;
      }
      // 与现有地雷保持间距，避免拖走位时叠在同一像素
      for (const m of this.mines) {
        if (!m.dead && Math.hypot(m.x - mx, m.y - my) < 52 * this.walkScale) return false;
      }
      return this.fireAt(mx, my, { allowDetonate: false });
    }
    return false;
  }
  fireAtScreen(sx, sy, opts) {
    if (!this.world) return this.fireAt(sx, sy, opts);
    return this.fireAt(this.view.left + sx / this.zoom, this.view.top + sy / this.zoom, opts);
  }
  fireAt(wx, wy, opts) {
    if (this.state !== 'aim') return false;
    const p = this.pivot;
    let dx = wx - p.x, dy = wy - p.y;
    let dist = Math.hypot(dx, dy);
    if (dist < 4) {
      // 点击角色正中时，朝最近的僵尸发射；场上无僵尸则向右上方发射
      const best = this.findNearestTarget(1e9);
      if (best) { dx = best.x - p.x; dy = best.y - p.y; dist = Math.hypot(dx, dy) || 1; }
      else { dx = 0; dy = -1; dist = 1; }
    }
    const nx = dx / dist, ny = dy / dist;
    const ang = Math.atan2(ny, nx);
    const isAuto = !!(opts && opts.auto);
    if (this.weaponType === 'sword') {
      if (this.projectiles.length >= this.swordMax) return false;
      // 彻底拉开「点按」与「按住」定位（拖动已完全禁止自动追踪发剑）：
      // - 新鲜点按（Tap）：严格朝指尖落点射出「绝杀灵剑」，1.85x 高伤、暴击+30%、落点十字青金剑气斩
      // - 原地长按（Hold）：仅按手指方向连射普通飞剑，0.85x 伤、无十字斩、带轻微扇角
      const isHold = !!(opts && opts.hold);
      const isEmpowered = !isAuto && !isHold;
      const offsets = [0, -0.11, 0.11, -0.20, 0.20];
      if (this.time - this.swordSeqAt > 0.55) this.swordSeq = 0;
      const spread = isHold && this.projectiles.length > 0 ? offsets[this.swordSeq % offsets.length] : 0;
      this.swordSeq += 1;
      this.swordSeqAt = this.time;
      const sa = ang + spread;
      const sx = Math.cos(sa), sy = Math.sin(sa);
      const spd = (isEmpowered ? 920 : 680) * this.fireRateMult;
      const range = (isEmpowered ? clamp(dist, 120, 500) : clamp(dist, 120, 340)) * this.walkScale;
      const r = (isEmpowered ? 16 : 11) * this.projScale;
      this.projectiles.push({
        kind: 'sword',
        x: p.x + sx * 16, y: p.y + sy * 16, px: p.x, py: p.y,
        vx: sx * spd, vy: sy * spd, ang: sa,
        spd, range, traveled: 0, state: 'out', spinTimer: 0,
        r, trail: [], hitOut: new Set(), hitBack: new Set(),
        empowered: isEmpowered, tx: wx, ty: wy,
      });
      if (isEmpowered && this.tapMarks) {
        this.tapMarks.push({ x: wx, y: wy, t: 0, dur: 0.42, color: '#68f2e8' });
        if (this.tapMarks.length > 6) this.tapMarks.shift();
      }
      this.events.push({ type: 'swordFire', x: p.x + sx * 20, y: p.y + sy * 20, a: sa, empowered: isEmpowered });
      return true;
    }
    if (this.weaponType === 'boomerang') {
      if (this.projectiles.length >= this.boomerangMax) return false;
      const spd = (isAuto ? 490 : 620) * this.fireRateMult;
      const range = (isAuto ? clamp(dist, 150, 240) : clamp(dist, 160, 410)) * this.walkScale;
      const r = (isAuto ? 18 : 25) * this.projScale;
      const curveSign = (this.projectiles.length % 2 === 0 ? 1 : -1);
      const launchAng = ang - curveSign * 0.06;
      this.projectiles.push({
        kind: 'boomerang',
        x: p.x + Math.cos(launchAng) * 18, y: p.y + Math.sin(launchAng) * 18, px: p.x, py: p.y,
        vx: Math.cos(launchAng) * spd, vy: Math.sin(launchAng) * spd, ang: launchAng, curveSign,
        spd, range, traveled: 0, state: 'out', hover: isAuto ? 0.18 : 0.40, hoverTick: 0, spin: 0,
        vortex: this.ballStar >= 3 || !isAuto, empowered: !isAuto,
        r, trail: [], hitOut: new Set(), hitBack: new Set(),
      });
      if (!isAuto && this.tapMarks) {
        this.tapMarks.push({ x: wx, y: wy, t: 0, dur: 0.5, color: '#ffd966' });
        if (this.tapMarks.length > 6) this.tapMarks.shift();
      }
      this.events.push({ type: 'glaiveThrow', x: p.x + nx * 22, y: p.y + ny * 22, a: ang });
      return true;
    }
    if (this.weaponType === 'orbit') {
      if (this.orbitBurstCd > 0) return false;
      this.orbitExpand = 1.0;
      this.orbitBurstCd = 0.42;
      // 点按爆发立刻清零冷却，让全部星环光刃同时外扩斩击一次
      this.orbitHitMap.clear();
      if (this.ballStar >= 3) {
        this.orbitRings.push({ x: p.x, y: p.y, r: 165 * this.walkScale * this.projScale, life: 1.0, maxLife: 1.0, tick: 0 });
        if (this.orbitRings.length > 3) this.orbitRings.shift();
      }
      this.events.push({ type: 'orbitBurst', x: p.x, y: p.y, a: ang });
      return true;
    }
    if (this.weaponType === 'beam') {
      const range = (isAuto ? 260 : 450) * this.walkScale * (this.overdrive > 0 ? 1.25 : 1);
      const halfW = (this.overdrive > 0 ? 30 : isAuto ? 11 : 22) * this.projScale;
      const spread = this.twin && !isAuto ? [-0.22, 0, 0.22] : [0];
      const dmgMul = (this.overdrive > 0 ? 2.05 : isAuto ? 0.72 : 1.75) * (this.twin && !isAuto ? 0.85 : 1);
      let firstHit = null;
      for (const off of spread) {
        const ba = ang + off;
        const bx = p.x + Math.cos(ba) * range, by = p.y + Math.sin(ba) * range;
        const nx = Math.cos(ba), ny = Math.sin(ba);
        const startX = p.x + nx * 20, startY = p.y + ny * 20;
        const hits = this.strikeCircle(startX, startY, bx, by, halfW, nx, ny, dmgMul, { noKnock: true, hitSet: new Set(), bonusCrit: isAuto ? 0 : 0.2 });
        this.beams.push({ x1: startX, y1: startY, x2: bx, y2: by, w: halfW * 1.45, life: 0.22, maxLife: 0.22, od: this.overdrive > 0 });
        if (hits && !firstHit) {
          firstHit = { x: bx, y: by };
        }
      }
      // 雷杖 ★3 觉醒：沿主光束附近随机落 2 道天罚雷击（优先劈活着的僵尸）
      if (this.ballStar >= 3 && !this.demo) {
        const cands = this.shots.filter(o => !o.dead && !(o.fresh > 0) && o.kind !== 'gold' && Math.hypot(o.x - p.x, o.y - p.y) <= range + 40);
        for (let k = 0; k < Math.min(2, cands.length); k++) {
          const z = cands[Math.floor(this.rng.next() * cands.length)];
          if (!z || z.dead) continue;
          const sDmg = this.atk * 1.65 * (z.boss || z.elite ? this.bossDmgMult : 1);
          z.hp -= sDmg; z.hitFlash = 0.14; z.slowTimer = Math.max(z.slowTimer || 0, 0.5); z.slowAmt = Math.max(z.slowAmt || 0, 0.4);
          this.stats.damage += sDmg;
          this.skyStrikes.push({ x: z.x, y: z.y, life: 0.26, maxLife: 0.26 });
          if (z.hp <= 0) this.explode(z, 0, false);
        }
      }
      this.events.push({ type: 'beamFire', x: p.x + nx * 24, y: p.y + ny * 24, a: ang });
      return true;
    }
    if (this.weaponType === 'drone') {
      this.focusMark = { x: wx, y: wy, timer: 4.0, r: 78 * this.walkScale };
      this.events.push({ type: 'droneMark', x: wx, y: wy });
      return true;
    }
    if (this.weaponType === 'mine') {
      // 点击自身周围或雷数已满时：主动触发震荡波并连环引爆全部已部署地雷（自动走位布雷时不误爆）
      const allowDet = !(opts && opts.allowDetonate === false);
      const nearSelf = Math.hypot(wx - p.x, wy - p.y) < 52 * this.walkScale;
      if (allowDet && this.mines.length > 0 && (nearSelf || this.mines.length >= this.mineMax)) {
        this.detonateAllMines(wx, wy);
        return true;
      }
      if (this.mines.length >= this.mineMax) return false;
      let mx = wx, my = wy;
      if (this.world) {
        const pt = { x: mx, y: my };
        this.clampPoint(pt, 24);
        mx = pt.x; my = pt.y;
      }
      this.mines.push({
        x: mx, y: my,
        r: 20 * this.projScale,
        trigR: 54 * this.projScale,
        blastR: 138 * this.projScale * (this.ballStar >= 3 ? 1.35 : 1) * (1 + 0.14 * this.lv('chain')),
        life: 16, arm: 0.2,
      });
      this.events.push({ type: 'mineDrop', x: mx, y: my });
      return true;
    }
    return false;
  }
  updateAltWeapons(dt) {
    const p = this.pivot;
    this.orbitAngle += dt * (this.weaponType === 'orbit' ? 4.8 : 2.6) * this.fireRateMult;
    if (this.orbitBurstCd > 0) this.orbitBurstCd = Math.max(0, this.orbitBurstCd - dt);
    if (this.orbitExpand > 0) this.orbitExpand = Math.max(0, this.orbitExpand - dt * 2.2);
    // 清理冷却表
    for (const [k, v] of this.orbitHitMap) {
      if (v - dt <= 0) this.orbitHitMap.delete(k);
      else this.orbitHitMap.set(k, v - dt);
    }
    // 同步 core 到主角身边，避免部分旧特效/雷达读取 NaN
    this.core.x = p.x; this.core.y = p.y; this.core.px = p.x; this.core.py = p.y;
    this.core.vx = 0; this.core.vy = 0; this.coreSpeed = 0;

    if (this.weaponType === 'sword') {
      this.updateSwords(dt);
    } else if (this.weaponType === 'boomerang') {
      this.updateBoomerangs(dt);
    } else if (this.weaponType === 'orbit') {
      this.updateOrbitBlades(dt);
    } else if (this.weaponType === 'beam') {
      this.updateBeams(dt);
    } else if (this.weaponType === 'drone') {
      this.updateDrones(dt);
    } else if (this.weaponType === 'mine') {
      this.updateMines(dt);
    }
  }
  updateDrones(dt) {
    const p = this.pivot;
    if (this.focusMark) {
      this.focusMark.timer -= dt;
      if (this.focusMark.timer <= 0) this.focusMark = null;
    }
    const want = this.droneMax;
    while (this.drones.length < want) {
      this.drones.push({ x: p.x, y: p.y, a: 0, cd: 0.12 * this.drones.length, shotsFired: 0 });
    }
    if (this.drones.length > want) this.drones.length = want;
    const rad = 60 * this.walkScale;
    const marked = !!this.focusMark;
    for (let i = 0; i < this.drones.length; i++) {
      const dr = this.drones[i];
      const ang = this.orbitAngle * 0.55 + (i / Math.max(1, want)) * Math.PI * 2;
      const tx = p.x + Math.cos(ang) * rad, ty = p.y + Math.sin(ang) * rad;
      dr.x += (tx - dr.x) * Math.min(1, dt * 8);
      dr.y += (ty - dr.y) * Math.min(1, dt * 8);
      // 选目标：优先集火信标圈内敌人，否则锁定射程内最近目标
      let best = null, bestD = 430 * this.walkScale;
      for (const s of this.shots) {
        if (s.dead || s.fresh > 0) continue;
        const dFromDr = Math.hypot(s.x - dr.x, s.y - dr.y);
        if (dFromDr > 430 * this.walkScale) continue;
        const score = marked
          ? Math.hypot(s.x - this.focusMark.x, s.y - this.focusMark.y) * 0.45 + dFromDr * 0.3
          : dFromDr;
        if (score < bestD) { bestD = score; best = s; }
      }
      if (best) dr.a = Math.atan2(best.y - dr.y, best.x - dr.x);
      else if (marked) dr.a = Math.atan2(this.focusMark.y - dr.y, this.focusMark.x - dr.x);
      else dr.a = ang + Math.PI / 2;
      dr.cd -= dt;
      if (dr.cd <= 0 && (best || marked)) {
        const fireGap = (marked ? 0.24 : 0.38) / this.fireRateMult / (this.overdrive > 0 ? 1.45 : 1);
        dr.cd = fireGap;
        dr.shotsFired += 1;
        const missile = this.ballStar >= 3 && dr.shotsFired % 5 === 0;
        const spd = (missile ? 540 : 680) * (this.overdrive > 0 ? 1.2 : 1);
        this.droneShots.push({
          x: dr.x + Math.cos(dr.a) * 14, y: dr.y + Math.sin(dr.a) * 14,
          px: dr.x, py: dr.y,
          vx: Math.cos(dr.a) * spd, vy: Math.sin(dr.a) * spd,
          r: (missile ? 11 : 7) * this.projScale,
          life: 1.2, missile,
        });
        this.events.push({ type: 'droneFire', x: dr.x, y: dr.y, missile });
      }
    }
    for (let i = this.droneShots.length - 1; i >= 0; i--) {
      const sh = this.droneShots[i];
      sh.px = sh.x; sh.py = sh.y;
      sh.life -= dt;
      if (sh.missile && this.shots.length) {
        let tgt = null, minD = 340;
        for (const o of this.shots) {
          if (o.dead || o.fresh > 0) continue;
          const d = Math.hypot(o.x - sh.x, o.y - sh.y);
          if (d < minD) { minD = d; tgt = o; }
        }
        if (tgt) {
          const sp = Math.hypot(sh.vx, sh.vy) || 540;
          const da = Math.atan2(tgt.y - sh.y, tgt.x - sh.x);
          sh.vx += (Math.cos(da) * sp - sh.vx) * Math.min(1, dt * 8);
          sh.vy += (Math.sin(da) * sp - sh.vy) * Math.min(1, dt * 8);
        }
      }
      sh.x += sh.vx * dt; sh.y += sh.vy * dt;
      const len = Math.hypot(sh.vx, sh.vy) || 1;
      const hit = this.strikeCircle(sh.px, sh.py, sh.x, sh.y, sh.r, sh.vx / len, sh.vy / len, sh.missile ? 1.7 : 0.88, { noKnock: !sh.missile, hitSet: new Set() });
      if (hit > 0) {
        if (sh.missile) {
          // 冰爆导弹范围炸裂并减速
          const br = 92 * this.projScale;
          for (const o of this.shots) {
            if (o.dead || o.fresh > 0) continue;
            if (Math.hypot(o.x - sh.x, o.y - sh.y) <= br + o.r) {
              const md = this.atk * 1.15 * (o.boss || o.elite ? this.bossDmgMult : 1);
              o.hp -= md; o.hitFlash = 0.12; o.slowTimer = Math.max(o.slowTimer || 0, 0.9); o.slowAmt = Math.max(o.slowAmt || 0, 0.45);
              this.stats.damage += md;
              if (o.hp <= 0) this.explode(o, 0, false);
            }
          }
          this.shockwaves.push({ x: sh.x, y: sh.y, r: br, color: '#68d4ff', life: 0.28, maxLife: 0.28 });
        }
        this.droneShots.splice(i, 1);
        continue;
      }
      if (sh.life <= 0) this.droneShots.splice(i, 1);
    }
  }
  detonateMine(m, depth) {
    if (m.dead) return;
    m.dead = true;
    const br = m.blastR || 138;
    const dmg = this.atk * (this.overdrive > 0 ? 3.2 : 2.5);
    this.shockwaves.push({ x: m.x, y: m.y, r: br, color: '#ff8a4c', life: 0.34, maxLife: 0.34 });
    this.events.push({ type: 'mineBoom', x: m.x, y: m.y, radius: br });
    if (this.ballStar >= 3) {
      this.mineFires.push({ x: m.x, y: m.y, r: br * 0.72, life: 1.2, maxLife: 1.2, tick: 0 });
      if (this.mineFires.length > 6) this.mineFires.shift();
    }
    for (const o of this.shots) {
      if (o.dead || o.fresh > 0) continue;
      const dx = o.x - m.x, dy = o.y - m.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d <= br + o.r) {
        if (o.shell > 0) { this.stats.shells += o.shell; o.shell = 0; }
        const vsBoss = o.boss || o.elite ? this.bossDmgMult : 1;
        const hitD = dmg * vsBoss;
        o.hp -= hitD; o.hitFlash = 0.14; this.stats.damage += hitD;
        o.burnTimer = Math.max(o.burnTimer || 0, 2.0);
        o.burnDps = Math.max(o.burnDps || 0, this.atk * 0.35);
        if (o.hp <= 0) this.explode(o, depth > 0 ? 1 : 0, false);
        else if (!o.boss) this.applyKnock(o, dx / d, dy / d, 1800, true);
      }
    }
    for (const b of this.barrels) {
      if (!b.dead && Math.hypot(b.x - m.x, b.y - m.y) <= br + b.r) this.detonateBarrel(b, 0);
    }
    for (const e of this.enemyShots) {
      if (!e.dead && !e.deflected && Math.hypot(e.x - m.x, e.y - m.y) <= br + e.r) e.dead = true;
    }
    // 连环链爆其他相邻地雷
    if (depth < 3) {
      for (const other of this.mines) {
        if (!other.dead && Math.hypot(other.x - m.x, other.y - m.y) <= br * 1.1) {
          this.detonateMine(other, depth + 1);
        }
      }
    }
  }
  detonateAllMines(wx, wy) {
    const p = this.pivot;
    this.shockwaves.push({ x: p.x, y: p.y, r: 150 * this.walkScale, color: '#ffe27a', life: 0.32, maxLife: 0.32 });
    this.events.push({ type: 'mineWave', x: wx, y: wy });
    for (const m of this.mines.slice()) this.detonateMine(m, 0);
    this.mines = this.mines.filter(m => !m.dead);
  }
  updateMines(dt) {
    for (const m of this.mines) {
      if (m.dead) continue;
      if (m.arm > 0) m.arm -= dt;
      m.life -= dt;
      if (m.life <= 0) { this.detonateMine(m, 0); continue; }
      if (m.arm <= 0) {
        for (const o of this.shots) {
          if (o.dead || o.fresh > 0 || o.kind === 'gold') continue;
          if (Math.hypot(o.x - m.x, o.y - m.y) <= m.trigR + o.r) {
            this.detonateMine(m, 0);
            break;
          }
        }
      }
    }
    this.mines = this.mines.filter(m => !m.dead);
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      this.shockwaves[i].life -= dt;
      if (this.shockwaves[i].life <= 0) this.shockwaves.splice(i, 1);
    }
    for (let i = this.mineFires.length - 1; i >= 0; i--) {
      const f = this.mineFires[i];
      f.life -= dt; f.tick -= dt;
      if (f.tick <= 0) {
        f.tick = 0.25;
        for (const o of this.shots) {
          if (o.dead || o.fresh > 0 || o.kind === 'gold') continue;
          if (Math.hypot(o.x - f.x, o.y - f.y) <= f.r + o.r) {
            const fd = this.atk * 0.55;
            o.hp -= fd; o.hitFlash = 0.08; this.stats.damage += fd;
            if (o.hp <= 0) this.explode(o, 0, false);
          }
        }
      }
      if (f.life <= 0) this.mineFires.splice(i, 1);
    }
  }
  updateBeams(dt) {
    for (let i = this.beams.length - 1; i >= 0; i--) {
      this.beams[i].life -= dt;
      if (this.beams[i].life <= 0) this.beams.splice(i, 1);
    }
    for (let i = this.skyStrikes.length - 1; i >= 0; i--) {
      this.skyStrikes[i].life -= dt;
      if (this.skyStrikes[i].life <= 0) this.skyStrikes.splice(i, 1);
    }
  }
  updateSwords(dt) {
    const p = this.pivot;
    // 护体未发射飞剑缓慢环绕，擦碰贴身僵尸造成轻斩击退
    const idleN = Math.max(0, this.swordMax - this.projectiles.length);
    const idleR = 44 * this.walkScale;
    this.orbitBlades = [];
    for (let i = 0; i < idleN; i++) {
      const a = this.orbitAngle + (i / Math.max(1, idleN)) * Math.PI * 2;
      const bx = p.x + Math.cos(a) * idleR, by = p.y + Math.sin(a) * idleR;
      this.orbitBlades.push({ x: bx, y: by, a: a + Math.PI / 2, r: 10 * this.projScale });
      this.strikeCircle(bx, by, bx, by, 11 * this.projScale, -Math.sin(a), Math.cos(a), 0.72, { map: this.orbitHitMap, cd: 0.35, noWhip: true });
    }
    // 飞行中的飞剑：射出穿透 -> 顶点瞬旋 -> 跟踪回鞘二次穿透
    const fastRet = this.ballStar >= 3 ? 1.38 : 1.15;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const s = this.projectiles[i];
      s.px = s.x; s.py = s.y;
      s.trail.push({ x: s.x, y: s.y });
      if (s.trail.length > 10) s.trail.shift();
      if (s.state === 'out') {
        s.x += s.vx * dt; s.y += s.vy * dt;
        s.traveled += s.spd * dt;
        const len = Math.hypot(s.vx, s.vy) || 1;
        this.strikeCircle(s.px, s.py, s.x, s.y, s.r, s.vx / len, s.vy / len, s.empowered ? 1.85 : 0.85, { hitSet: s.hitOut, pierceShell: false, canWhip: false, bonusCrit: s.empowered ? 0.30 : 0 });
        // 撞场地边界或飞满射程进入短暂旋斩再飞回
        let hitWall = false;
        if (this.world) {
          const d = Math.hypot(s.x, s.y);
          if (d > this.worldR(Math.atan2(s.y, s.x)) - 12) hitWall = true;
        } else {
          const f = this.field;
          if (s.x < f.left || s.x > f.right || s.y < f.top || s.y > f.bottom) hitWall = true;
        }
        if (s.traveled >= s.range || hitWall) {
          s.state = 'spin';
          s.spinTimer = s.empowered ? 0.14 : 0.08;
          // 手动精准点按绝杀剑抵达落点时触发十字剑气范围斩击
          if (s.empowered) {
            this._ultStrikeArea(s.x, s.y, 70 * this.walkScale * this.projScale, 0.95, 0);
            this.ultFx.push({ kind: 'slash', ultId: 'sword', x: s.x, y: s.y, ang: s.ang + Math.PI / 4, len: 112 * this.walkScale, t: 0, dur: 0.22, color: '#68f2e8' });
            this.ultFx.push({ kind: 'slash', ultId: 'sword', x: s.x, y: s.y, ang: s.ang - Math.PI / 4, len: 112 * this.walkScale, t: 0, dur: 0.22, color: '#ffe27a' });
          }
          this.events.push({ type: 'wall', x: s.x, y: s.y });
        }
      } else if (s.state === 'spin') {
        s.spinTimer -= dt;
        s.ang += dt * 36;
        this.strikeCircle(s.x, s.y, s.x, s.y, s.r * 1.45, Math.cos(s.ang), Math.sin(s.ang), s.empowered ? 1.1 : 0.55, { hitSet: s.hitBack });
        if (s.spinTimer <= 0) {
          s.state = 'back';
          s.hitBack.clear();
        }
      } else {
        const dx = p.x - s.x, dy = p.y - s.y;
        const d = Math.hypot(dx, dy) || 1;
        const retSpd = s.spd * fastRet;
        s.vx = (dx / d) * retSpd; s.vy = (dy / d) * retSpd;
        s.ang = Math.atan2(s.vy, s.vx);
        s.x += s.vx * dt; s.y += s.vy * dt;
        this.strikeCircle(s.px, s.py, s.x, s.y, s.r * 1.08, dx / d, dy / d, s.empowered ? 1.40 : 0.68, { hitSet: s.hitBack });
        if (d <= Math.max(24, retSpd * dt + 8)) {
          this.projectiles.splice(i, 1);
        }
      }
    }
  }
  updateBoomerangs(dt) {
    const p = this.pivot;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const b = this.projectiles[i];
      b.px = b.x; b.py = b.y;
      b.spin += dt * 22;
      b.trail.push({ x: b.x, y: b.y });
      if (b.trail.length > 12) b.trail.shift();
      if (b.state === 'out') {
        // 轻微侧向曲线，飞行轨迹像真实回旋刃，并精准扫过点击点
        const turn = b.curveSign * 0.32 * dt;
        const ca = Math.cos(turn), sa = Math.sin(turn);
        const nvx = b.vx * ca - b.vy * sa, nvy = b.vx * sa + b.vy * ca;
        b.vx = nvx; b.vy = nvy;
        b.x += b.vx * dt; b.y += b.vy * dt;
        b.traveled += b.spd * dt;
        const len = Math.hypot(b.vx, b.vy) || 1;
        this.strikeCircle(b.px, b.py, b.x, b.y, b.r, b.vx / len, b.vy / len, b.empowered ? 1.68 : 0.78, { hitSet: b.hitOut, noKnock: true, bonusCrit: b.empowered ? 0.2 : 0 });
        let hitWall = false;
        if (this.world) {
          if (Math.hypot(b.x, b.y) > this.worldR(Math.atan2(b.y, b.x)) - 16) hitWall = true;
        } else {
          const f = this.field;
          if (b.x < f.left + 8 || b.x > f.right - 8 || b.y < f.top + 8 || b.y > f.bottom - 8) hitWall = true;
        }
        if (b.traveled >= b.range || hitWall) {
          b.state = 'hover';
          b.hoverTick = 0;
        }
      } else if (b.state === 'hover') {
        b.hover -= dt;
        b.hoverTick -= dt;
        if (b.vortex) {
          for (const o of this.shots) {
            if (o.dead || o.fresh > 0 || o.boss || o.kind === 'gold') continue;
            const dx = b.x - o.x, dy = b.y - o.y;
            const d = Math.hypot(dx, dy) || 1;
            if (d < 155 && d > 16) { o.x += (dx / d) * 240 * dt; o.y += (dy / d) * 240 * dt; }
          }
        }
        if (b.hoverTick <= 0) {
          b.hoverTick = 0.095;
          this.strikeCircle(b.x, b.y, b.x, b.y, b.r * 1.45, Math.cos(b.spin), Math.sin(b.spin), 1.15, { noKnock: true });
        }
        if (b.hover <= 0) {
          b.state = 'back';
          b.hitBack.clear();
        }
      } else {
        const dx = p.x - b.x, dy = p.y - b.y;
        const d = Math.hypot(dx, dy) || 1;
        const retSpd = b.spd * 1.28;
        b.vx = (dx / d) * retSpd; b.vy = (dy / d) * retSpd;
        b.x += b.vx * dt; b.y += b.vy * dt;
        this.strikeCircle(b.px, b.py, b.x, b.y, b.r * 1.12, dx / d, dy / d, 1.45, { hitSet: b.hitBack });
        // 回归途中顺带磁吸金币
        for (const c of this.coins) {
          if (!c.done && Math.hypot(c.x - b.x, c.y - b.y) < 120) c.pull = true;
        }
        if (d <= Math.max(26, retSpd * dt + 8)) {
          this.projectiles.splice(i, 1);
        }
      }
      // 飞刃擦过补给道具也能直接拾取
      for (const pk of this.pickups) {
        if (!pk.done && Math.hypot(pk.x - b.x, pk.y - b.y) <= pk.r + b.r + 8) this.collectPickup(pk);
      }
    }
  }
  updateOrbitBlades(dt) {
    const p = this.pivot;
    const count = this.orbitMax;
    const baseR = 76 + (this.holding ? 38 : 0) + this.orbitExpand * 96;
    const rad = Math.min(230, baseR) * this.walkScale * (0.95 + this.projScale * 0.12);
    const hitR = 16 * this.projScale;
    const prev = this.orbitBlades;
    const next = [];
    for (let i = 0; i < count; i++) {
      const a = this.orbitAngle + (i / count) * Math.PI * 2;
      const bx = p.x + Math.cos(a) * rad, by = p.y + Math.sin(a) * rad;
      const old = prev[i];
      const px = old ? old.x : bx, py = old ? old.y : by;
      next.push({ x: bx, y: by, px, py, a: a + Math.PI / 2, r: hitR, rad });
      const mul = this.orbitExpand > 0.25 ? 1.55 : 1.08;
      this.strikeCircle(px, py, bx, by, hitR, -Math.sin(a), Math.cos(a), mul, { map: this.orbitHitMap, cd: this.orbitExpand > 0.25 ? 0.16 : 0.24 });
    }
    this.orbitBlades = next;
    // ★3 觉醒滞留雷暴残环
    for (let i = this.orbitRings.length - 1; i >= 0; i--) {
      const rg = this.orbitRings[i];
      rg.life -= dt;
      rg.tick -= dt;
      if (rg.tick <= 0) {
        rg.tick = 0.26;
        for (const o of this.shots) {
          if (o.dead || o.fresh > 0 || o.kind === 'gold') continue;
          const d = Math.hypot(o.x - rg.x, o.y - rg.y);
          if (Math.abs(d - rg.r) <= 46 || d < rg.r) {
            const dmg = this.atk * 0.72 * (o.boss || o.elite ? this.bossDmgMult : 1);
            o.hp -= dmg; o.hitFlash = 0.1; o.slowTimer = Math.max(o.slowTimer || 0, 0.5); o.slowAmt = Math.max(o.slowAmt || 0, 0.35);
            this.stats.damage += dmg;
            if (o.hp <= 0) this.explode(o, 0, false);
          }
        }
      }
      if (rg.life <= 0) this.orbitRings.splice(i, 1);
    }
  }
  // 飞剑/回旋刃/星环共用线段碰撞与全套元素/破盾/炸桶/反杀结算（不影响链锤原有 collideHead）
  strikeCircle(ax, ay, bx, by, R, dirX, dirY, mul, opts) {
    const o = opts || {};
    const abx = bx - ax, aby = by - ay;
    const ab2 = abx * abx + aby * aby;
    let hits = 0;
    // 1) 斩断/反弹酸液弹
    for (const e of this.enemyShots) {
      if (e.dead || e.deflected) continue;
      let t = ab2 > 0 ? ((e.x - ax) * abx + (e.y - ay) * aby) / ab2 : 0;
      t = clamp(t, 0, 1);
      const qx = ax + abx * t, qy = ay + aby * t;
      const rr = R + e.r + 6;
      if ((e.x - qx) ** 2 + (e.y - qy) ** 2 > rr * rr) continue;
      e.deflected = true; e.life = 2.6;
      let best = null, bestD = 420;
      for (const s of this.shots) {
        if (s.dead || s.fresh > 0 || s.kind === 'gold') continue;
        const d = Math.hypot(s.x - e.x, s.y - e.y);
        if (d < bestD) { bestD = d; best = s; }
      }
      const aimA = best ? Math.atan2(best.y - e.y, best.x - e.x) : Math.atan2(-e.vy, -e.vx);
      e.vx = Math.cos(aimA) * SWING.acidDeflectSpeed;
      e.vy = Math.sin(aimA) * SWING.acidDeflectSpeed;
      this.stats.deflects++;
      if (this.overdrive <= 0) this.addCharge(6 * this.chargeMult);
      this.events.push({ type: 'deflectAcid', x: e.x, y: e.y });
    }
    // 2) 引爆炸药桶与摧毁招魂墓碑
    for (const b of this.barrels) {
      if (b.dead) continue;
      let t = ab2 > 0 ? ((b.x - ax) * abx + (b.y - ay) * aby) / ab2 : 0;
      t = clamp(t, 0, 1);
      const qx = ax + abx * t, qy = ay + aby * t;
      if ((b.x - qx) ** 2 + (b.y - qy) ** 2 <= (R + b.r) ** 2) this.detonateBarrel(b, 0);
    }
    if (this.stageObjs && this.stageObjs.length) {
      for (const obj of this.stageObjs) {
        if (obj.dead || obj.kind !== 'tomb') continue;
        let t = ab2 > 0 ? ((obj.x - ax) * abx + (obj.y - ay) * aby) / ab2 : 0;
        t = clamp(t, 0, 1);
        const qx = ax + abx * t, qy = ay + aby * t;
        if ((obj.x - qx) ** 2 + (obj.y - qy) ** 2 <= (R + obj.r) ** 2 && !(obj.hitCd > 0)) {
          obj.hitCd = 0.1;
          const tDmg = this.atk * mul;
          obj.hp -= tDmg; obj.hitFlash = 0.14;
          this.events.push({ type: 'hit', x: obj.x, y: obj.y, dmg: tDmg, crit: false, whip: false });
          if (obj.hp <= 0) {
            obj.dead = true;
            this.dropCoins(obj.x, obj.y, 6);
            this.events.push({ type: 'stageObjBreak', kind: 'tomb', x: obj.x, y: obj.y });
            this.gainXp(3);
          }
        }
      }
    }
    // 3) 打击僵尸
    for (const s of this.shots) {
      if (s.dead || s.fresh > 0) continue;
      if (o.hitSet && o.hitSet.has(s.id)) continue;
      if (o.map && o.map.has(s.id)) continue;
      let t = ab2 > 0 ? ((s.x - ax) * abx + (s.y - ay) * aby) / ab2 : 0;
      t = clamp(t, 0, 1);
      const qx = ax + abx * t, qy = ay + aby * t;
      const rr = R + s.r;
      if ((s.x - qx) ** 2 + (s.y - qy) ** 2 > rr * rr) continue;
      if (o.hitSet) o.hitSet.add(s.id);
      if (o.map) o.map.set(s.id, o.cd || 0.25);
      // 幽灵虚化：飞剑/光刃带灵能穿透可命中
      if (s.boneShield > 0) {
        const n = Math.min(s.boneShield, 1 + this.extraBreak);
        s.boneShield -= n; s.hitFlash = 0.12;
        this.events.push({ type: 'crack', x: s.x, y: s.y, left: s.boneShield, n });
        hits++; continue;
      }
      const shatterOn = this.hasSynergy('shatter') && s.slowTimer > 0;
      const crit = this.rng.next() < Math.min(0.95, this.critChance + (shatterOn ? 0.20 : 0) + (o.bonusCrit || 0));
      if (s.shell > 0) {
        const n = Math.min(s.shell, 1 + this.lv('break') + this.extraBreak + (crit ? SWING.pierceCrit : 0) + (shatterOn ? 1 : 0));
        s.shell -= n; s.hitFlash = 0.12; this.stats.shells += n;
        this.events.push({ type: 'crack', x: s.x, y: s.y, left: s.shell, n, crit });
        this.applyElementalHit(s, false);
        this.applyKnock(s, dirX, dirY, 1000, false);
        hits++; continue;
      }
      // 飞剑/回旋可正面削盾（不反弹）
      let blocked = false;
      if (s.frontShield && this.weaponType !== 'sword') {
        const hitAng = Math.atan2(qy - s.y, qx - s.x);
        let diff = hitAng - (s.facing || 0);
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        if (Math.abs(diff) <= 1.1) { blocked = true; this.events.push({ type: 'shieldBlock', x: s.x, y: s.y }); }
      }
      const vsBoss = s.boss || s.elite ? this.bossDmgMult : 1;
      const vsArmor = s.frontShield || s.kind === 'shielder' ? this.breakDmgMult : 1;
      const dmg = this.atk * mul * (crit ? this.critMult : 1) * (blocked ? 0.4 : 1) * vsBoss * vsArmor;
      s.hp -= dmg; s.hitFlash = 0.12; this.stats.damage += dmg;
      if (dmg > (this.stats.maxHit || 0)) this.stats.maxHit = Math.round(dmg);
      if (crit) {
        this.stats.crits++;
        if (this.hasSynergy('crit_inferno')) {
          const anyBurn = s.burnTimer > 0 || this.shots.some(z => !z.dead && z.burnTimer > 0 && Math.hypot(z.x - s.x, z.y - s.y) <= 110);
          if (anyBurn) {
            const infDmg = this.atk * 1.8;
            for (const z of this.shots) {
              if (z === s || z.dead || z.fresh > 0) continue;
              if (Math.hypot(z.x - s.x, z.y - s.y) <= 125 + z.r) {
                z.hp -= infDmg; z.hitFlash = 0.12; this.stats.damage += infDmg;
                if (z.hp <= 0) this.explode(z, 1, false);
              }
            }
            this.events.push({ type: 'critInferno', x: s.x, y: s.y });
          }
        }
      }
      this.events.push({ type: 'hit', x: s.x, y: s.y, dmg, crit, whip: false });
      this.applyElementalHit(s, false);
      if (s.hp <= 0) this.explode(s, 0);
      else if (!o.noKnock) this.applyKnock(s, dirX, dirY, this.weaponType === 'boomerang' ? 1450 : 950, false);
      hits++;
    }
    if (hits) {
      if (hits > this.bestSwing) this.bestSwing = hits;
      this.stats.bounces += hits;
    }
    return hits;
  }

  // 一个锤头对场上僵尸、弹丸与炸药桶的碰撞。sp 是它这一帧的速度，mul 是它的伤害系数（第二个锤头低一些）
  collideHead(c, sp, mul) {
    // 只有甩得够快才能打爆僵尸。慢吞吞地挪动链锤不算攻击。暴走时门槛减半
    if (sp < this.hitSpeed) return;
    const R = this.coreSize;
    let hitThisFrame = 0;
    // 链锤这一帧扫过的线段
    const ax = c.px == null ? c.x : c.px, ay = c.py == null ? c.y : c.py;
    const bx = c.x, by = c.y;
    const abx = bx - ax, aby = by - ay;
    const ab2 = abx * abx + aby * aby;
    // 1) 反弹酸液弹：瞄准最近的僵尸或原路反抽
    for (const e of this.enemyShots) {
      if (e.dead || e.deflected) continue;
      let t = ab2 > 0 ? ((e.x - ax) * abx + (e.y - ay) * aby) / ab2 : 0;
      t = clamp(t, 0, 1);
      const qx = ax + abx * t, qy = ay + aby * t;
      const rr = R + e.r + 6;
      if ((e.x - qx) * (e.x - qx) + (e.y - qy) * (e.y - qy) > rr * rr) continue;
      e.deflected = true;
      e.life = 2.6;
      let best = null, bestD = 420;
      for (const s of this.shots) {
        if (s.dead || s.fresh > 0 || s.kind === 'gold') continue;
        const d = Math.hypot(s.x - e.x, s.y - e.y);
        if (d < bestD) { bestD = d; best = s; }
      }
      const aimA = best ? Math.atan2(best.y - e.y, best.x - e.x) : Math.atan2(-e.vy, -e.vx);
      e.vx = Math.cos(aimA) * SWING.acidDeflectSpeed;
      e.vy = Math.sin(aimA) * SWING.acidDeflectSpeed;
      this.stats.deflects++;
      if (this.overdrive <= 0) this.addCharge(6 * this.chargeMult);
      this.events.push({ type: 'deflectAcid', x: e.x, y: e.y });
    }
    // 2) 引爆炸药桶与砸碎招魂墓碑
    for (const b of this.barrels) {
      if (b.dead) continue;
      let t = ab2 > 0 ? ((b.x - ax) * abx + (b.y - ay) * aby) / ab2 : 0;
      t = clamp(t, 0, 1);
      const qx = ax + abx * t, qy = ay + aby * t;
      const rr = R + b.r;
      if ((b.x - qx) * (b.x - qx) + (b.y - qy) * (b.y - qy) <= rr * rr) {
        this.detonateBarrel(b, 0);
      }
    }
    if (this.stageObjs && this.stageObjs.length) {
      for (const obj of this.stageObjs) {
        if (obj.dead || obj.kind !== 'tomb') continue;
        let t = ab2 > 0 ? ((obj.x - ax) * abx + (obj.y - ay) * aby) / ab2 : 0;
        t = clamp(t, 0, 1);
        const qx = ax + abx * t, qy = ay + aby * t;
        const rr = R + obj.r;
        if ((obj.x - qx) * (obj.x - qx) + (obj.y - qy) * (obj.y - qy) <= rr * rr && !(obj.hitCd > 0)) {
          obj.hitCd = 0.08;
          const tDmg = this.atk * clamp(sp / SWING.launchRef, 0.4, SWING.powerMax) * mul;
          obj.hp -= tDmg; obj.hitFlash = 0.14;
          this.events.push({ type: 'hit', x: obj.x, y: obj.y, dmg: tDmg, crit: false, whip: false });
          if (obj.hp <= 0) {
            obj.dead = true;
            this.dropCoins(obj.x, obj.y, 6);
            this.events.push({ type: 'stageObjBreak', kind: 'tomb', x: obj.x, y: obj.y });
            this.gainXp(3);
          }
        }
      }
    }
    // 3) 打击僵尸
    const cLen = Math.hypot(c.vx, c.vy) || 1;
    const vxDir = c.vx / cLen, vyDir = c.vy / cLen;
    for (const s of this.shots) {
      if (s.dead) continue;
      // 刚裂出来的小僵尸和刚被召唤出来的小僵尸有一小段保护期
      if (s.fresh > 0) continue;
      // 僵尸中心到这条线段的最近距离
      let t = ab2 > 0 ? ((s.x - ax) * abx + (s.y - ay) * aby) / ab2 : 0;
      t = clamp(t, 0, 1);
      const qx = ax + abx * t, qy = ay + aby * t;
      const dx = s.x - qx, dy = s.y - qy;
      const rr = R + s.r;
      if (dx * dx + dy * dy > rr * rr) continue;
      const isWhip = this.whipTimer > 0 && c === this.core;
      // 幽灵虚化：普通物理直击穿透，元素/暴走/爆炸可命中
      if (s.phased && this.overdrive <= 0 && this.effect === 'none' && this.arcTargets <= 0 && this.frostRatio <= 0 && this.burnRate <= 0) {
        if (!(s.hitCd > 0)) { s.hitCd = 0.25; this.events.push({ type: 'ghostMiss', x: s.x, y: s.y }); }
        continue;
      }
      // 死灵尸王的冥骨护盾：像铁锅一样吸收直击（甩鞭多破 1 层，破甲天赋每 5 级多破 1 层）
      if (s.boneShield > 0) {
        if (s.hitCd > 0) continue;
        s.hitCd = SWING.hitGap;
        const n = Math.min(s.boneShield, 1 + this.extraBreak + (isWhip ? 1 : 0));
        s.boneShield -= n;
        s.hitFlash = 0.12;
        if (isWhip) { this.whipTimer = 0; this.stats.whips++; this.events.push({ type: 'whip', x: s.x, y: s.y }); }
        this.events.push({ type: 'crack', x: s.x, y: s.y, left: s.boneShield, n });
        hitThisFrame++;
        continue;
      }
      // 速度越快伤害越高：最低 0.4 倍，最高 powerMax 倍；寒冰碎甲对减速目标暴击 +20% 并多破壳 1 层
      const power = clamp(sp / SWING.launchRef, 0.4, SWING.powerMax);
      const shatterOn = this.hasSynergy('shatter') && s.slowTimer > 0;
      const crit = this.rng.next() < Math.min(0.95, this.critChance + (shatterOn ? 0.20 : 0));
      // 还有铁锅时，这一击全部用来击碎铁锅，不伤本体。
      // 每次撞击只算一次：链锤压在僵尸上连续划过好几帧，也只碎一层
      if (s.shell > 0) {
        if (s.hitCd > 0) continue;
        s.hitCd = SWING.hitGap;
        const n = Math.min(s.shell, 1 + this.lv('break') + this.extraBreak + (crit ? SWING.pierceCrit : 0) + (isWhip ? 1 : 0) + (shatterOn ? 1 : 0));
        s.shell -= n;
        s.hitFlash = 0.12;
        this.stats.shells += n;
        if (isWhip) { this.whipTimer = 0; this.stats.whips++; this.events.push({ type: 'whip', x: s.x, y: s.y }); }
        this.events.push({ type: 'crack', x: s.x, y: s.y, left: s.shell, n, crit });
        this.applyElementalHit(s, false);
        this.applyKnock(s, vxDir, vyDir, sp, isWhip);
        hitThisFrame++;
        continue;
      }
      // 盾牌僵尸正面减伤（甩鞭与 ★3 血月镰锤无视盾牌，绕后/侧面打全额伤害）
      let blocked = false;
      const ignoreShield = this.effect === 'reaper' && this.ballStar >= 3;
      if (s.frontShield && !ignoreShield) {
        const hitAng = Math.atan2(qy - s.y, qx - s.x);
        let diff = hitAng - (s.facing || 0);
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        if (Math.abs(diff) <= 1.1) {
          if (isWhip) {
            s.frontShield = false;
            this.events.push({ type: 'crack', x: s.x, y: s.y, left: 0, n: 1 });
          } else {
            blocked = true;
            this.events.push({ type: 'shieldBlock', x: s.x, y: s.y });
          }
        }
      }
      const vsBoss = s.boss || s.elite ? this.bossDmgMult : 1;
      const vsArmor = s.frontShield || s.kind === 'shielder' ? this.breakDmgMult : 1;
      let dmg = this.atk * power * mul * (crit ? this.critMult : 1) * (isWhip ? this.whipMult : 1) * (blocked ? 0.3 : 1) * vsBoss * vsArmor;
      s.hp -= dmg;
      s.hitFlash = 0.12;
      this.stats.damage += dmg;
      if (dmg > (this.stats.maxHit || 0)) this.stats.maxHit = Math.round(dmg);
      if (crit) {
        this.stats.crits++;
        if (this.effect === 'gold') this.dropCoins(s.x, s.y, this.ballStar >= 3 ? 3 : 1);
        // 血月镰锤：暴击触发猩红斩击波（★3 伤害 +40%）
        if (this.effect === 'reaper') {
          const rDmg = this.atk * (this.ballStar >= 3 ? 1.68 : 1.2);
          for (const o of this.shots) {
            if (o === s || o.dead || o.fresh > 0) continue;
            if (Math.hypot(o.x - s.x, o.y - s.y) <= 115 + o.r) {
              o.hp -= rDmg; o.hitFlash = 0.1; this.stats.damage += rDmg;
              if (o.hp <= 0) this.explode(o, 1, false);
            }
          }
          this.events.push({ type: 'whip', x: s.x, y: s.y });
        }
        // 爆炎裁决共鸣：暴击引爆周围灼烧僵尸
        if (this.hasSynergy('crit_inferno')) {
          const anyBurn = s.burnTimer > 0 || this.shots.some(o => !o.dead && o.burnTimer > 0 && Math.hypot(o.x - s.x, o.y - s.y) <= 110);
          if (anyBurn) {
            const infDmg = this.atk * 1.8;
            for (const o of this.shots) {
              if (o === s || o.dead || o.fresh > 0) continue;
              if (Math.hypot(o.x - s.x, o.y - s.y) <= 125 + o.r) {
                o.hp -= infDmg; o.hitFlash = 0.12; this.stats.damage += infDmg;
                if (o.hp <= 0) this.explode(o, 1, false);
              }
            }
            this.events.push({ type: 'critInferno', x: s.x, y: s.y });
          }
        }
      }
      if (isWhip) { this.whipTimer = 0; this.stats.whips++; this.events.push({ type: 'whip', x: s.x, y: s.y }); }
      this.events.push({ type: 'hit', x: s.x, y: s.y, dmg, crit, whip: isWhip });
      this.applyElementalHit(s, false);
      if (s.hp <= 0) this.explode(s, 0);
      else this.applyKnock(s, vxDir, vyDir, sp * (blocked ? 0.4 : 1), isWhip);
      hitThisFrame++;
    }
    if (hitThisFrame) {
      if (hitThisFrame > this.bestSwing) this.bestSwing = hitThisFrame;
      this.stats.bounces += hitThisFrame;
      this.events.push({ type: 'smash', x: c.x, y: c.y, count: hitThisFrame });
    }
  }

  // 引爆一颗僵尸。depth 用来限制连锁的层数；quiet 表示这次引爆不再触发全垒打（全垒打自己引爆的僵尸）
  explode(s, depth, quiet) {
    if (s.dead) return;
    s.dead = true;
    const kind = s.kind || 'basic';
    this.stats.kills++;
    if (depth > 0) this.stats.chainKills = (this.stats.chainKills || 0) + 1;
    if (this.overdrive > 0 && this.hasSynergy('blood_god') && this.overdriveExtend < 3) {
      this.overdrive += 0.12;
      this.overdriveExtend += 0.12;
    }
    if (s.boss) { this.stats.bosses++; this.bossDown = true; this.events.push({ type: 'bossKill', x: s.x, y: s.y }); }
    else this.events.push({ type: 'kill', x: s.x, y: s.y, hue: s.hue, kind });
    // 连击：短时间内的连续引爆会叠加
    this.combo++;
    this.comboTimer = SWING.comboWindow;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;
    if (this.combo > this.stats.maxCombo) this.stats.maxCombo = this.combo;
    // 小僵尸不给经验：否则寄生僵尸会变成刷经验的机器；悟性天赋提高经验获取；首领讨伐模式由过关统一发放构筑
    const rawXp = (this.mode === 'bossrush' && s.boss) ? 0 : s.boss ? 12 : s.elite ? 5 : kind === 'gold' ? SWING.goldXp : kind === 'shard' ? 0 : 1;
    this.gainXp(rawXp);
    // 暴走槽：连击越高攒得越快；暴走期间不再攒
    if (this.overdrive <= 0 && kind !== 'shard') {
      this.addCharge((SWING.chargeKill + Math.min(this.combo, 25) * SWING.chargeCombo) * this.chargeMult);
    }
    // 满屏大招充能（自然击杀积攒，与看广告解锁双轨并行）
    if (s.boss) this.addUltCharge(ULT_CONFIG.chargePerBoss);
    else if (kind !== 'shard') this.addUltCharge(ULT_CONFIG.chargePerKill);
    // 狂怒强化与嗜血天赋：攒满一定击杀数回血（满血则给金币和充能）
    const leechGain = this.lv('leech') + 0.1 * this.tp('leech');
    if (leechGain > 0 && kind !== 'shard') {
      this.leechMeter += leechGain;
      if (this.leechMeter >= SWING.leechGoal) {
        this.leechMeter -= SWING.leechGoal;
        if (this.lives < this.maxLives) { this.lives++; this.events.push({ type: 'pickup', kind: 'heal', x: this.pivot.x, y: this.pivot.y }); }
        else { this.coinCount += 25; this.stats.coins += 25; if (this.overdrive <= 0) this.charge = Math.min(99, this.charge + 20); }
      }
    }
    // 黄金锤：累计击杀触发点金震荡波，瞬间吸光所有金币
    if (this.effect === 'gold' && kind !== 'shard') {
      this.goldKillCount++;
      if (this.goldKillCount >= SWING.goldWaveKills) {
        this.goldKillCount = 0;
        this.goldWave();
      }
    }
    // 僵尸王掉落：刷新次数 +1，并掉落补给（血不满高概率回血，满血掉充能）；精英必掉补给
    if (s.boss) {
      this.rerolls++;
      this.spawnPickup(s.x, s.y, this.lives < this.maxLives && this.rng.chance(0.5) ? 'heal' : 'charge');
    } else if (s.elite) {
      this.spawnPickup(s.x, s.y);
    } else if (kind === 'gold') {
      if (this.rng.chance(0.25)) this.spawnPickup(s.x, s.y);
    } else if (kind === 'bomber') {
      if (this.rng.chance(0.08)) this.spawnPickup(s.x, s.y);
    } else if (kind !== 'shard' && this.world && !this.demo) {
      if (this.rng.chance(0.014)) this.spawnPickup(s.x, s.y);
    }
    // 寄生僵尸：裂成两只小僵尸
    if (kind === 'split') this.spawnShards(s);
    // 炸弹僵尸：触发大爆炸
    if (kind === 'bomber') this.explodeBomber(s, depth);
    // 赤焰锤 ★3 觉醒：灼烧目标死亡额外爆出火环
    if (this.effect === 'burn' && this.ballStar >= 3 && s.burnTimer > 0 && depth < SWING.chainDepth) {
      const fDmg = this.atk * 1.5;
      for (const o of this.shots) {
        if (o.dead || o.fresh > 0 || Math.hypot(o.x - s.x, o.y - s.y) > 115 + o.r) continue;
        o.hp -= fDmg; o.burnTimer = Math.max(o.burnTimer || 0, 2.2); o.burnDps = Math.max(o.burnDps || 0, this.atk * 0.25);
        if (o.hp <= 0) this.explode(o, depth + 1, quiet);
      }
      this.events.push({ type: 'critInferno', x: s.x, y: s.y });
    }
    // 连锁：爆炸波及附近的僵尸
    const chainR = this.blastRadius * (s.boss ? 1.8 : 1);
    const hasFrost = this.frostRatio > 0;
    const burnPop = s.burnTimer > 0 && this.burnRate > 0;
    if (depth < SWING.chainDepth) {
      for (const o of this.shots) {
        if (o.dead) continue;
        if (o.fresh > 0) continue;
        const d = Math.hypot(o.x - s.x, o.y - s.y);
        if (d < chainR + o.r) {
          if (hasFrost) { o.slowTimer = Math.max(o.slowTimer || 0, 2.0); o.slowAmt = Math.max(o.slowAmt || 0, this.frostRatio * 0.85); }
          // 爆炸会震掉铁锅僵尸的全部铁锅（打不到本体）：
          // 所以「先打爆它旁边那一颗」就是破壳的办法，砸锅不是唯一出路
          if (o.shell > 0) {
            this.stats.shells += o.shell;
            this.events.push({ type: 'crack', x: o.x, y: o.y, left: 0, n: o.shell, byChain: true });
            o.shell = 0;
            continue;
          }
          if (o.boneShield > 0) {
            this.events.push({ type: 'crack', x: o.x, y: o.y, left: 0, n: o.boneShield, byChain: true });
            o.boneShield = 0;
            continue;
          }
          if (o.frontShield) o.frontShield = false;
          o.hp -= this.atk * (SWING.chainDamage + (burnPop ? 0.9 : 0));
          if (o.hp <= 0) this.explode(o, depth + 1, quiet);
        }
      }
      // 连锁引爆附近炸药桶
      for (const b of this.barrels) {
        if (!b.dead && Math.hypot(b.x - s.x, b.y - s.y) < chainR + b.r) {
          this.detonateBarrel(b, depth + 1);
        }
      }
    }
    // 全垒打：每 25 连击一次
    if (!quiet && this.bossCount('boss_nova') > 0 && this.combo > 0 && this.combo % SWING.novaCombo === 0) this.nova(s.x, s.y);
    const coins = s.boss ? 12 : s.elite ? 7 : kind === 'gold' ? SWING.goldCoins + Math.floor(this.wave / 2) : kind === 'shard' ? 1 : (1 + Math.min(4, Math.floor(this.combo / 8)));
    this.dropCoins(s.x, s.y, coins);
    this.events.push({ type: 'boom', x: s.x, y: s.y, hue: s.hue, boss: s.boss, combo: this.combo, radius: chainR, kind });
  }

  dropCoins(x, y, n) {
    for (let i = 0; i < n; i++) {
      const a = this.world ? this.rng.range(0, Math.PI * 2) : this.rng.range(-Math.PI * 0.85, -Math.PI * 0.15);
      const sp = this.world ? this.rng.range(90, 230) : this.rng.range(120, 320);
      this.coins.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, value: 1, done: false, age: 0, pull: false });
    }
  }

  collect(value) {
    const gain = value * this.goldMult;
    if (this.mode === 'goldrush') {
      const cap = SPECIAL_MODES.goldrush.maxBaseCoins * this.goldMult;
      const added = Math.max(0, Math.min(gain, cap - this.coinCount));
      this.coinCount += added;
      this.stats.coins += added;
    } else {
      this.coinCount += gain;
      this.stats.coins += gain;
    }
    this.stats.pickups++;
    this.events.push({ type: 'coin' });
  }

  breach(s) {
    // 淘金狂潮模式不扣血，只断连击并震开周围怪，保持纯爽刷金体验
    if (this.mode === 'goldrush') {
      this.combo = 0;
      this.shield = Math.max(this.shield, 0.8);
      for (const o of this.shots) {
        if (o.dead || o.kind === 'gold') continue;
        const dx = o.x - this.pivot.x, dy = o.y - this.pivot.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d < 160) this.applyKnock(o, dx / d, dy / d, 1400, false);
      }
      this.events.push({ type: 'deflect', x: s.x, y: s.y });
      return;
    }
    if (this.shieldCount > 0) {
      this.shieldCount--;
      this.shield = this.hitShieldDur;
      this.events.push({ type: 'shieldBreak', x: this.pivot.x, y: this.pivot.y });
      return;
    }
    this.waveDamaged = true;
    this.lives--;
    // 被击中后短暂无敌，避免几颗僵尸同时闯进来瞬间扣光生命；坚韧天赋延长无敌并震开近身僵尸
    this.shield = this.hitShieldDur;
    if (this.tp('revive_hp') > 0) {
      const kr = 180 * (1 + 0.08 * this.tp('revive_hp'));
      for (const o of this.shots) {
        if (o.dead || o.boss || o.kind === 'gold') continue;
        const dx = o.x - this.pivot.x, dy = o.y - this.pivot.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d < kr) this.applyKnock(o, dx / d, dy / d, 1700, true);
      }
    }
    this.events.push({ type: 'breach', x: s.x, y: s.y });
    if (this.lives <= 0) { this.lives = 0; this.state = 'over'; this.events.push({ type: 'lose' }); }
  }

  endWave() {
    if (this.state !== 'aim') return;
    // 首领讨伐：击败第 4 只 Boss 直接胜利；否则发构筑奖励并进入下一只
    if (this.mode === 'bossrush' && !this.demo) {
      if (!this.bossDown) { this.spawnRushBoss(this.bossRushIdx); return; }
      if (this.bossRushIdx >= this.bossRushTotal - 1) {
        this.bossRushWon = true;
        this.cleared = true;
        this.state = 'won';
        this.events.push({ type: 'clear', wave: this.wave });
        return;
      }
      this.bossRushIdx++;
      if (this.lives < this.maxLives) this.lives++;
      this.spawnRushBoss(this.bossRushIdx);
      this.pending++;
      this.bossChoiceQueued = true;
      this.openLevelUp();
      return;
    }
    // 过波金币奖励 & 无伤波次奖励（受财源天赋影响）
    if (!this.demo && this.wave >= 1) {
      const base = (6 + Math.min(20, this.wave) * 1.5) * this.goldMult * this.discountMult;
      this.coinCount += base; this.stats.coins += base;
      if (!this.waveDamaged && this.wave >= 2) {
        const bonus = (10 + Math.min(20, this.wave) * 2.0) * this.goldMult * this.discountMult;
        this.coinCount += bonus; this.stats.coins += bonus;
        this.stats.perfectWaves++;
        this.events.push({ type: 'perfectWave', wave: this.wave, bonus: Math.round(bonus) });
      }
    }
    // 撑过 SWING.waves 波算通关，但不停：之后进入无尽模式，一直打到失败为止
    if (this.wave >= SWING.waves && !this.cleared) {
      this.cleared = true;
      this.events.push({ type: 'clear', wave: this.wave });
    }
    // 升级选择在击杀时就会弹出；这里是保险：万一还攒着没选的升级，波次结束时补出来
    if (this.pending > 0) { this.openLevelUp(); if (this.state === 'levelup') return; }
    if (this.wave % 5 === 0) {
      // 僵尸王强化：只有把僵尸王打掉了才有，从还没拿满的里面抽两项。
      // 僵尸王撞进了保护圈：扣了生命，这一波就没有强化；全部拿满后也不再打断玩家
      if (this.bossDown) {
        const choices = this.rollBossChoices();
        if (choices.length) { this.state = 'bossChoice'; this.choices = choices; this.events.push({ type: 'bossChoice' }); return; }
      } else {
        this.events.push({ type: 'bossEscaped' });
      }
    }
    this.startWave(this.wave + 1);
  }

  // 打开升级界面：把所有还没拿满的强化列出来，每一项带一个随机稀有度，由玩家自己挑
  openLevelUp() {
    const choices = this.rollChoices();
    if (!choices.length) { while (this.pending > 0) this.relicFull(); return; }
    this.state = 'levelup';
    this.choices = choices;
    this.events.push({ type: 'levelup', level: this.level });
  }

  // 强化全部拿满：把这一次升级折算成伤害和金币，无尽模式里玩家仍然在成长
  relicFull() {
    this.pending--;
    this.overloads++;
    const gain = 30 + this.wave * 4;
    this.coinCount += gain;
    this.stats.coins += gain;
    this.events.push({ type: 'relicFull', coins: gain });
  }

  // 每次升级列出四项：从没拿满的强化里随机抽四项，每项抽一个稀有度。
  // 稀有度越高，一次选择抵的等级越多；幸运天赋提高高稀有度的概率。
  // 「双锤」到了等级就占其中一格（排在最后），直到被拿走。
  rollChoices() {
    const avail = SWING_RELICS.filter(r => (this.relics[r.id] || 0) < r.max - 0.01);
    this.rng.shuffle(avail);
    const luck = this.luck;
    const w = [55 * (1 - luck), 27, 13 * (1 + luck), 5 * (1 + luck * 2)];
    const list = avail.slice(0, SWING.choices).map(r => {
      let roll = this.rng.next() * (w[0] + w[1] + w[2] + w[3]);
      let rarity = 'common';
      for (const k of RARITY_KEYS) { if (roll < w[RARITY_KEYS.indexOf(k)]) { rarity = k; break; } roll -= w[RARITY_KEYS.indexOf(k)]; }
      return { id: r.id, rarity };
    });
    if (this.twinOffered()) {
      if (list.length >= SWING.choices) list.pop();
      list.push({ id: SWING_TWIN.id, rarity: 'legendary' });
    }
    return list;
  }

  // 点选一项强化。还攒着升级时，换一批新的接着挑
  pickRelic(id) {
    if (this.state !== 'levelup' || !this.choices.some(c => c.id === id)) return false;
    const rarity = this.choices.find(c => c.id === id).rarity;
    if (id === SWING_TWIN.id) {
      this.addTwin();
    } else {
      const def = SWING_RELIC_BY_ID[id];
      // 稀有度让一次选择抵多级，但不会超过该强化的上限
      this.relics[id] = Math.min(def.max, (this.relics[id] || 0) + (RARITY[rarity] || { mult: 1 }).mult);
    }
    this.pending--;
    this.stats.relics++;
    this.seenRelics[id] = true;
    this.events.push({ type: 'pick', id, rarity });
    this.checkSynergies();
    if (this.pending > 0) {
      const next = this.rollChoices();
      if (next.length) { this.choices = next; return true; }
      while (this.pending > 0) this.relicFull();
    }
    if (this.bossChoiceQueued) {
      this.bossChoiceQueued = false;
      const bChoices = this.rollBossChoices();
      if (bChoices.length) {
        this.state = 'bossChoice';
        this.choices = bChoices;
        this.events.push({ type: 'bossChoice' });
        return true;
      }
    }
    // 选择期间战场是暂停的，回去继续打这一波
    this.state = 'aim';
    return true;
  }

  pickBossRelic(id) {
    if (this.state !== 'bossChoice' || this.choices.indexOf(id) < 0) return false;
    this.bossRelics.push(id);
    this.seenRelics[id] = true;
    // 续命：生命上限 +1，并立刻回满
    if (id === 'boss_vital') { this.maxLives++; this.lives = this.maxLives; }
    this.events.push({ type: 'pickBoss', id });
    this.checkSynergies();
    this.state = 'aim';
    if (this.mode === 'bossrush' && this.shots.some(s => s.boss && !s.dead)) return true;
    this.startWave(this.wave + 1);
    return true;
  }


  revive() {
    if (this.state !== 'over' || this.revived) return false;
    this.revived = true;
    this.lives = this.maxLives;
    this.grace = SWING.openGrace;
    this.shield = 0;
    this.brainShield = true;
    for (const s of this.shots) s.dead = true;
    this.shots.length = 0;
    this.enemyShots.length = 0;
    this.state = 'aim';
    this.events.push({ type: 'revive' });
    return true;
  }
}

exports.xpNeed = xpNeed;
exports.waveHpMult = waveHpMult;
exports.Swing = Swing;
};

// ---- src/game/stages.js ----
__modules[26] = function(exports) {
// 关卡：每 5 波算一关，每关换一张场地背景与专属关卡机制。
// 第 1~15 波正好三关；无尽模式从第 4 关起，四张背景轮着用。

const STAGES = [
  { key: 'bg_wasteland', name: '荒地', mechanic: 'barrels', mechanicName: '油桶遍地' },
  { key: 'bg_graveyard', name: '墓地', mechanic: 'tomb', mechanicName: '招魂墓碑' },
  { key: 'bg_street', name: '废街', mechanic: 'tesla', mechanicName: '高压电网' },
  { key: 'bg_castle', name: '古堡', mechanic: 'pillar', mechanicName: '反弹石柱' },
];

const WAVES_PER_STAGE = 5;

// 第几关、这一关的背景、是不是这一关的第一波。wave 从 1 开始；不是数字时按第 1 波算。
function stageOf(wave) {
  const w = typeof wave === 'number' && isFinite(wave) && wave >= 1 ? Math.floor(wave) : 1;
  const no = Math.floor((w - 1) / WAVES_PER_STAGE) + 1;
  const stage = STAGES[(no - 1) % STAGES.length];
  return { no, key: stage.key, name: stage.name, mechanic: stage.mechanic, mechanicName: stage.mechanicName, first: (w - 1) % WAVES_PER_STAGE === 0 };
}

exports.stageOf = stageOf;
exports.STAGES = STAGES;
exports.WAVES_PER_STAGE = WAVES_PER_STAGE;
};

// ---- src/game/daily.js ----
__modules[27] = function(exports) {
// 每日挑战的规则层：每天的种子、词条、挑战次数与奖励。只操作存档，不涉及绘制。
// 同一天所有玩家拿到同一个种子与词条，所以大家面对的是同一局僵尸。

const { Save } = __require(6);
const { Rng } = __require(18);

const DAILY_TRIES = 3;              // 每天可以挑战几次
const DAILY_REWARD_PER_WAVE = 25;   // 刷新当日最好成绩时，每多撑一波奖励的金币
const DAILY_CLEAR_BONUS = 300;      // 当天第一次通关（撑过第 15 波）的额外金币

const MAX_SEED = 2147483646;   // 种子的取值范围：1..2147483646
const MAX_WAVE = 99999;        // 波次的上限，防止被改坏的存档把数字撑爆
const DAY_MS = 86400000;

// 词条表：每一条都有得有失，难度大致持平。
// 数值是用 tools/swingsim.mjs 同一套机器人在「不用天赋」的条件下逐条实测后调出来的：
// 12 条里有 11 条把通关率落在基准（74%）附近，狂奔和铁头故意更难一些。
// 没有「链条加长」：实测它是陷阱（通关率 0%），链子越长链锤越甩不快。
// mods 的键由对局规则层解释：
//   atk / crit / chain / hand / gold 是加成（小数，0.8 = +80%）
//   life 是起始生命的增减（整数）
//   reach / size / count 是倍率（1.4 = 加长 40%）
//   shotSpeed / shotHp 是僵尸速度、僵尸生命的加成（与示例一致：0.1 = +10%）
const DAILY_MODIFIERS = [
  { id: 'glass', name: '玻璃大炮', desc: '链锤伤害 +40%，起始生命 -1', mods: { atk: 0.4, life: -1 } },
  { id: 'goldrush', name: '淘金热', desc: '金币 +100%，僵尸生命 +6%', mods: { gold: 1.0, shotHp: 0.06 } },
  { id: 'calm', name: '慢动作', desc: '僵尸慢 20%，链锤伤害 -20%', mods: { shotSpeed: -0.2, atk: -0.2 } },
  { id: 'pocket', name: '小锤', desc: '锤头变小 15%，暴击率 +30%', mods: { size: 0.85, crit: 0.3 } },
  { id: 'swarm', name: '尸潮', desc: '僵尸多 30%，爆炸范围 +30%', mods: { count: 1.3, chain: 0.3 } },
  { id: 'gale', name: '麒麟臂', desc: '手臂发力 +60%，僵尸多 15%', mods: { hand: 0.6, count: 1.15 } },
  { id: 'hammer', name: '重锤', desc: '锤头变大 35%，手臂发力 -20%', mods: { size: 1.35, hand: -0.2 } },
  { id: 'rage', name: '狂奔', desc: '僵尸速度 +10%，金币 +80%', mods: { shotSpeed: 0.1, gold: 0.8 } },
  { id: 'chainburst', name: '连环炸', desc: '爆炸范围 +50%，链锤伤害 -10%', mods: { chain: 0.5, atk: -0.1 } },
  { id: 'shortchain', name: '短柄', desc: '链条缩短 25%，链锤伤害 +40%', mods: { reach: 0.75, atk: 0.4 } },
  { id: 'ironwall', name: '铁头', desc: '多一条命，链锤伤害 -10%', mods: { life: 1, atk: -0.1 } },
  { id: 'horde', name: '蜂拥', desc: '僵尸多 40%，金币 +80%', mods: { count: 1.4, gold: 0.8 } },
  { id: 'berserk', name: '暴击狂', desc: '暴击率 +45%，僵尸生命 +18%', mods: { crit: 0.45, shotHp: 0.18 } },
  { id: 'giantwave', name: '巨锤潮', desc: '锤头变大 55%，僵尸多 35%', mods: { size: 1.55, count: 1.35 } },
  { id: 'blitz', name: '极速战', desc: '手臂发力 +80%，僵尸快 15%', mods: { hand: 0.8, shotSpeed: 0.15 } },
  { id: 'bigboom', name: '大爆破', desc: '爆炸范围 +80%，僵尸生命 +20%', mods: { chain: 0.8, shotHp: 0.2 } },
];

// ---- 种子与词条 ----

// 字符串 → 32 位无符号整数（FNV-1a 之后再来两轮混合），让相邻日期的种子散得开
function hash32(text) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

// 日期字符串 'YYYY-MM-DD' → 1..2147483646 的整数种子。纯函数：同一天永远得到同一个种子。
function dailySeed(dayKey) {
  return (hash32(String(dayKey == null ? '' : dayKey)) % MAX_SEED) + 1;
}

// 日期字符串 → 距 1970-01-01 的天数。不是 'YYYY-MM-DD' 时返回 null。
function dayOrdinal(dayKey) {
  const m = typeof dayKey === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayKey) : null;
  if (!m) return null;
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isFinite(ms) ? Math.round(ms / DAY_MS) : null;
}

// 天数 → 日期字符串
function ordinalKey(ordinal) {
  const d = new Date(ordinal * DAY_MS);
  const p = n => String(n).padStart(2, '0');
  return d.getUTCFullYear() + '-' + p(d.getUTCMonth() + 1) + '-' + p(d.getUTCDate());
}

// 一轮里词条的出场顺序：按这一轮第一天的种子洗牌。
// avoid 是上一轮最后一个词条的序号，撞上了就把前两个换位，保证相邻两天不重样。
// （换位只动前两个，不影响最后一个，所以上一轮可以按同样的办法直接取。）
function cycleOrder(startKey, avoid) {
  const n = DAILY_MODIFIERS.length;
  const order = [];
  for (let i = 0; i < n; i++) order.push(i);
  new Rng(dailySeed(startKey)).shuffle(order);
  if (order[0] === avoid) { const t = order[0]; order[0] = order[1]; order[1] = t; }
  return order;
}

// 今日词条：同一天固定，不同天不同。返回 { id, name, desc, mods }。
// 词条由种子决定：把日期按词条数量分成一轮一轮，轮内的出场顺序由这一轮第一天的种子洗牌决定，
// 再保证相邻两天不出现同一个词条。同一天所有玩家拿到的是同一个词条。
function dailyModifier(dayKey) {
  const n = DAILY_MODIFIERS.length;
  const ordinal = dayOrdinal(dayKey);
  let index;
  if (ordinal == null) {
    // 不是合法日期（正常情况下不会发生）：直接按种子取一个
    index = dailySeed(dayKey) % n;
  } else {
    const pos = ((ordinal % n) + n) % n;   // 今天是这一轮里的第几天
    const start = ordinal - pos;            // 这一轮的第一天
    const prevLast = cycleOrder(ordinalKey(start - n), -1)[n - 1];
    index = cycleOrder(ordinalKey(start), prevLast)[pos];
  }
  const def = DAILY_MODIFIERS[index];
  // 每次返回新对象，调用方改了也不会弄脏词条表
  return { id: def.id, name: def.name, desc: def.desc, mods: Object.assign({}, def.mods) };
}

// ---- 当日状态 ----

// 把一个值夹成 [min, max] 里的整数；不是有限数字时返回 fallback
function clampInt(value, min, max, fallback) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(value)));
}

// 毫秒时间戳；不是有限数字时退回当前时间
function timestamp(now) {
  return typeof now === 'number' && Number.isFinite(now) ? now : Date.now();
}

// 存档上的写盘与标记：假存档、被改坏的存档可能缺这两个方法，调用前先确认
function mark(save) { if (save && typeof save.mark === 'function') save.mark(); }
function persist(save) { if (save && typeof save.save === 'function') save.save(); }

// 让存档里的每日挑战状态保持最新：跨天时重置，字段被改坏时纠正。
// 存档字段 save.data.daily = { day, tries, best, cleared }，返回这个对象。
function dailyState(save, now) {
  const today = Save.dayKey(timestamp(now));
  const data = save && save.data && typeof save.data === 'object' ? save.data : null;
  // 没有存档可写：只返回一个干净的状态
  if (!data) return { day: today, tries: 0, best: 0, cleared: false };
  let st = data.daily;
  // 没有这个字段、不是今天、或者根本不是对象：整个重置
  if (!st || typeof st !== 'object' || st.day !== today) {
    st = { day: today, tries: 0, best: 0, cleared: false };
    data.daily = st;
    mark(save);
    return st;
  }
  // 字段被改坏：次数夹在 0..DAILY_TRIES，最好波次不小于 0，通关只认 true
  const tries = clampInt(st.tries, 0, DAILY_TRIES, 0);
  const best = clampInt(st.best, 0, MAX_WAVE, 0);
  const cleared = st.cleared === true;
  if (tries !== st.tries || best !== st.best || cleared !== st.cleared) {
    st.tries = tries;
    st.best = best;
    st.cleared = cleared;
    mark(save);
  }
  return st;
}

// 今天还剩几次
function dailyLeft(save, now) {
  return Math.max(0, DAILY_TRIES - dailyState(save, now).tries);
}

// 开始一次挑战：次数减一。只在真正开局（进入对局那一刻）时调用，调用后立刻写盘。
// 成功返回 { ok: true, day, seed, modifier }；次数用完返回 { ok: false, reason: 'no-tries' }。
function dailyStart(save, now) {
  const st = dailyState(save, now);
  if (st.tries >= DAILY_TRIES) return { ok: false, reason: 'no-tries' };
  st.tries += 1;
  persist(save);
  return { ok: true, day: st.day, seed: dailySeed(st.day), modifier: dailyModifier(st.day) };
}

// 一局结束：wave 是到达的波次（整数），cleared 表示是否撑过第 15 波。
// 刷新当日最好成绩时按「比之前多撑了几波」发奖励；当天第一次通关再额外加一笔通关奖金。
// 返回 { best, improved, reward, triesLeft }。reward 只在 improved 时大于 0。
function dailyFinish(save, wave, cleared, now) {
  const st = dailyState(save, now);
  const reached = clampInt(wave, 0, MAX_WAVE, 0);
  const before = st.best;
  const improved = reached > before;
  let reward = 0;
  if (improved) {
    reward = (reached - before) * DAILY_REWARD_PER_WAVE;
    st.best = reached;
    // 通关奖金随第一次通关一起发，只在刷新最好成绩的那一次发放
    if (cleared && !st.cleared) reward += DAILY_CLEAR_BONUS;
  }
  if (cleared) st.cleared = true;
  if (reward > 0 && save && typeof save.addCoins === 'function') save.addCoins(reward);
  persist(save);
  return { best: st.best, improved, reward, triesLeft: Math.max(0, DAILY_TRIES - st.tries) };
}

// 距离下一个零点的秒数（按设备本地时区），范围 0..86399
function dailyCountdown(now) {
  const ts = timestamp(now);
  const d = new Date(ts);
  const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
  const left = Math.round((next - ts) / 1000);
  return Number.isFinite(left) ? Math.max(0, Math.min(86399, left)) : 0;
}

exports.dailySeed = dailySeed;
exports.dailyModifier = dailyModifier;
exports.dailyState = dailyState;
exports.dailyLeft = dailyLeft;
exports.dailyStart = dailyStart;
exports.dailyFinish = dailyFinish;
exports.dailyCountdown = dailyCountdown;
exports.DAILY_TRIES = DAILY_TRIES;
exports.DAILY_REWARD_PER_WAVE = DAILY_REWARD_PER_WAVE;
exports.DAILY_CLEAR_BONUS = DAILY_CLEAR_BONUS;
exports.DAILY_MODIFIERS = DAILY_MODIFIERS;
};

// ---- src/scenes/swingDraw.js ----
__modules[28] = function(exports) {
// 《向僵尸抡锤》的对局画面：夜空里的荒地、铁链与链锤、涌来的僵尸、爆炸与金币雨。
// 入口是 drawSwing(ctx, scene)，由场景每帧调用。

const { C, font } = __require(16);
const { roundRect, outlinedText, progressBar, glassButton, woodPanel } = __require(19);
const { drawIcon } = __require(20);
const { SWING, BALL_EFFECT_INFO, CONTRACT_BY_ID, HERO_SKIN_BY_ID, BOSS_DEFS, WEAPON_TYPES, ULTIMATES } = __require(7);
const { xpNeed } = __require(25);
const { stageOf } = __require(26);
const { pauseRect, playScale, overdriveBtnRect, ultBtnRect, contractRects } = __require(29);

function hue(h, s, l, a) {
  return 'hsla(' + (h | 0) + ',' + (s == null ? 85 : s) + '%,' + (l == null ? 60 : l) + '%,' + (a == null ? 1 : a) + ')';
}

function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || '');
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [255, 176, 58];
}

// 数值兜底：测试里会手工塞只有 id/x/y/vx/vy/hp/r/boss/dead/hue/hitFlash 的弹幕，
// 别的字段（kind、phase、timer、aim、summon、shell、maxShell、fresh、maxHp）都可能没有。
// 缺什么都不能让画布收到 NaN
function num(v, d) { return typeof v === 'number' && isFinite(v) ? v : d; }

// ---- 贴图 ----
// 有贴图时，僵尸、链锤、脑子整张画成图；贴图还没加载好或加载失败时，用下面原有的程序化画法。
// 贴图里的僵尸头朝右，往左走时水平翻转。
function assetOf(scene, key) {
  const app = scene && scene.app;
  return app && app.assets ? app.assets.get(key) : null;
}

// 白色剪影：受击闪白时盖在贴图上。按图片对象缓存，每张图只生成一次；平台不支持离屏画布时返回 null
const silhouettes = new WeakMap();
function silhouetteOf(scene, img) {
  let c = silhouettes.get(img);
  if (c !== undefined) return c;
  c = null;
  const platform = scene && scene.app && scene.app.platform;
  if (platform && platform.createOffscreen) {
    const off = platform.createOffscreen(img.width, img.height);
    const octx = off ? off.getContext('2d') : null;
    if (octx) {
      octx.drawImage(img, 0, 0);
      octx.globalCompositeOperation = 'source-in';
      octx.fillStyle = '#ffffff';
      octx.fillRect(0, 0, img.width, img.height);
      c = off;
    }
  }
  silhouettes.set(img, c);
  return c;
}

// 一只贴图僵尸。画在已经平移到僵尸中心的画布上；h 是整张图的高度（由碰撞半径折算），图心对准中心。
// 去掉了带 AI 杂物的 *_hit 贴图，改为干净的弹性挤压 + 受击后坐偏移 + 纯白剪影闪白 + 柔和径向接触阴影。
function drawZombieSprite(ctx, scene, sh, img, r, ang, h) {
  const t = num(scene.t, 0);
  const ph = t * 7 + num(sh.id, 0) * 0.7;
  const flash = num(sh.hitFlash, 0);
  const w = h * img.width / img.height;
  // 朝向：方向接近上下时保持上一次朝向，免得来回闪
  const c = Math.cos(ang);
  if (c > 0.2) sh._face = 1; else if (c < -0.2) sh._face = -1;
  const face = sh._face || 1;
  const bob = Math.abs(Math.sin(ph)) * r * 0.14;
  // 柔和径向接触阴影：贴地更自然，不再是一枚生硬黑椭圆
  const shR = w * (0.36 - bob / Math.max(10, h) * 0.15);
  const sg = ctx.createRadialGradient(0, h * 0.44, shR * 0.1, 0, h * 0.44, shR);
  sg.addColorStop(0, 'rgba(6,4,12,0.46)');
  sg.addColorStop(0.65, 'rgba(6,4,12,0.18)');
  sg.addColorStop(1, 'rgba(6,4,12,0)');
  ctx.fillStyle = sg;
  ctx.beginPath(); ctx.ellipse(0, h * 0.44, shR, Math.max(2, r * 0.22), 0, 0, Math.PI * 2); ctx.fill();

  ctx.save();
  // 受击弹性后坐与挤压变形（保留原本干净可爱的角色造型）
  const recoil = flash > 0 ? (flash / 0.12) * r * 0.16 : 0;
  ctx.translate(-Math.cos(ang) * recoil, -Math.sin(ang) * recoil - bob);
  // 狂奔僵尸冲出去时身体前倾
  ctx.rotate(Math.sin(ph) * 0.08 + (sh.phase === 'dash' ? 0.26 * face : 0));
  const sq = flash > 0 ? 1 + (flash / 0.12) * 0.16 : 1 + Math.sin(ph * 2) * 0.03;
  ctx.scale(face * (flash > 0 ? 2 - sq * 0.92 : sq), flash > 0 ? sq : 2 - sq);
  ctx.drawImage(img, -w / 2, -h / 2, w, h);
  if (flash > 0) {
    const sil = silhouetteOf(scene, img);
    if (sil) {
      ctx.globalAlpha = Math.min(0.88, (flash / 0.12) * 0.85);
      ctx.drawImage(sil, -w / 2, -h / 2, w, h);
      ctx.globalAlpha = 1;
    }
  }
  ctx.restore();
}

// 全程序化发光特效：彻底替代带黑粗边/错位五官的漫画贴图（fx_hit / fx_boom / fx_bite / fx_nova）。
// 使用 lighter 叠加混合，让光效自然融入暗色场地，不再有“硬贴上去的贴纸感”。
function drawFx(ctx, scene) {
  const list = scene.fx;
  if (!list || !list.length) return;
  for (const f of list) {
    const k = Math.max(0, Math.min(1, num(f.t, 0) / Math.max(0.01, num(f.life, 0.2))));
    const ease = 1 - (1 - k) * (1 - k);
    const fade = Math.max(0, 1 - k * k);
    const sz = Math.max(4, num(f.size, 48));
    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.rotate(num(f.rot, 0));
    if (f.key === 'fx_bite') {
      // 干净利落的猩红利爪划痕（无滑稽眼睛嘴巴！）
      ctx.globalAlpha = Math.max(0, 1 - k);
      ctx.lineCap = 'round';
      for (let i = -1; i <= 1; i++) {
        const oy = i * sz * 0.17;
        const len = sz * (0.42 + ease * 0.28) * (i === 0 ? 1.15 : 0.92);
        const w = Math.max(1.5, sz * 0.08 * (1 - k * 0.65));
        ctx.strokeStyle = 'rgba(255,60,72,0.85)';
        ctx.lineWidth = w * 1.6;
        ctx.beginPath();
        ctx.moveTo(-len * 0.55, oy - sz * 0.12);
        ctx.quadraticCurveTo(0, oy - sz * 0.02, len * 0.55, oy + sz * 0.14);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,214,210,0.95)';
        ctx.lineWidth = w * 0.55;
        ctx.stroke();
      }
    } else if (f.key === 'fx_hit') {
      // 锋利的命中耀斑 + 十字星芒 + 飞散火花
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = fade;
      const r = sz * (0.4 + ease * 0.45);
      const rg = ctx.createRadialGradient(0, 0, r * 0.05, 0, 0, r);
      rg.addColorStop(0, 'rgba(255,252,230,0.95)');
      rg.addColorStop(0.45, 'rgba(255,196,86,0.62)');
      rg.addColorStop(1, 'rgba(255,120,30,0)');
      ctx.fillStyle = rg;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,248,214,0.92)';
      ctx.lineWidth = Math.max(1.2, sz * 0.045 * (1 - k));
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r * 0.18, Math.sin(a) * r * 0.18);
        ctx.lineTo(Math.cos(a) * r * (0.9 + ease * 0.4), Math.sin(a) * r * (0.9 + ease * 0.4));
        ctx.stroke();
      }
    } else if (f.key === 'fx_nova') {
      // 全垒打金色冲击波环
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.max(0, 1 - k);
      const from = Math.max(0.05, num(f.from, 0.06));
      const r = sz * 0.5 * (from + (1 - from) * ease);
      ctx.strokeStyle = 'rgba(255,230,130,0.88)';
      ctx.lineWidth = Math.max(2, 18 * (1 - k));
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.92)';
      ctx.lineWidth = Math.max(1, 5 * (1 - k));
      ctx.beginPath(); ctx.arc(0, 0, r * 0.94, 0, Math.PI * 2); ctx.stroke();
    } else {
      // 柔和的火焰/能量爆绽（fx_boom）：体积光晕 + 双层冲击波 + 余烬
      ctx.globalCompositeOperation = 'lighter';
      const r = sz * (0.34 + ease * 0.62);
      ctx.globalAlpha = Math.max(0, (1 - k) * 0.95);
      const fg = ctx.createRadialGradient(0, 0, r * 0.06, 0, 0, r);
      fg.addColorStop(0, 'rgba(255,252,226,0.95)');
      fg.addColorStop(0.32, 'rgba(255,190,74,0.82)');
      fg.addColorStop(0.68, 'rgba(255,82,34,0.38)');
      fg.addColorStop(1, 'rgba(255,40,12,0)');
      ctx.fillStyle = fg;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,228,150,' + (fade * 0.8).toFixed(2) + ')';
      ctx.lineWidth = Math.max(1.2, 4.5 * (1 - k));
      ctx.beginPath(); ctx.arc(0, 0, r * (0.85 + ease * 0.3), 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  }
}

// 地面氛围微尘/火星（按关卡色系漂浮，纯数学确定性位置，无需额外对象池）
const STAGE_ATMOSPHERE = {
  bg_wasteland: { tint: 'rgba(180,118,52,0.08)', mote: '#ffd89a', edgeGlow: 'rgba(255,176,82,0.18)' },
  bg_graveyard: { tint: 'rgba(56,168,148,0.10)', mote: '#8ef5dc', edgeGlow: 'rgba(92,224,188,0.18)' },
  bg_street: { tint: 'rgba(104,132,196,0.09)', mote: '#ffdf9e', edgeGlow: 'rgba(128,168,255,0.16)' },
  bg_castle: { tint: 'rgba(196,58,64,0.11)', mote: '#ff8a6b', edgeGlow: 'rgba(255,90,96,0.20)' },
};

function drawAmbientMotes(ctx, scene, s) {
  const g = scene.game;
  const v = g.world ? g.view : g.field;
  const w = Math.max(200, v.right - v.left);
  const h = Math.max(200, v.bottom - v.top);
  const t = num(scene.t, 0);
  const atm = STAGE_ATMOSPHERE[stageOf(g.wave).key] || STAGE_ATMOSPHERE.bg_wasteland;
  ctx.save();
  ctx.fillStyle = atm.mote;
  for (let i = 0; i < 16; i++) {
    const seed = i * 137.5;
    const x = v.left + (((seed * 7.3 + t * (12 + (i % 5) * 3)) % w) + w) % w;
    const y = v.top + (((seed * 13.7 - t * (8 + (i % 4) * 4)) % h) + h) % h;
    const a = 0.14 + 0.22 * (0.5 + 0.5 * Math.sin(t * 1.8 + i));
    ctx.globalAlpha = a;
    ctx.beginPath();
    ctx.arc(x, y, (1.2 + (i % 3) * 0.7) * s, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawDecals(ctx, list) {
  if (!list || !list.length) return;
  for (const d of list) {
    const k = Math.max(0, Math.min(1, d.life / Math.max(0.01, d.maxLife)));
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.rotate(num(d.rot, 0));
    const rg = ctx.createRadialGradient(0, 0, d.r * 0.12, 0, 0, d.r);
    rg.addColorStop(0, 'rgba(10,7,14,' + (0.48 * k).toFixed(3) + ')');
    rg.addColorStop(0.55, 'rgba(26,18,16,' + (0.28 * k).toFixed(3) + ')');
    rg.addColorStop(1, 'rgba(10,7,14,0)');
    ctx.fillStyle = rg;
    ctx.beginPath(); ctx.arc(0, 0, d.r, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

// 立体旋转金币：替代原本平扁的 drawIcon('coin')，带地面阴影与动态高光
function drawWorldCoin(ctx, c, t, s) {
  const spin = Math.cos(t * 6.5 + (c.x + c.y) * 0.04);
  const r = 6.8 * s;
  const rx = Math.max(1.8 * s, Math.abs(spin) * r);
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath(); ctx.ellipse(c.x, c.y + r * 1.1, r * 0.7, r * 0.25, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = spin >= 0 ? '#ffd966' : '#d49d2a';
  ctx.strokeStyle = '#5c3806';
  ctx.lineWidth = 1.2 * s;
  ctx.beginPath(); ctx.ellipse(c.x, c.y, rx, r, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  if (Math.abs(spin) > 0.35) {
    ctx.fillStyle = '#fff5c8';
    ctx.beginPath(); ctx.ellipse(c.x - rx * 0.25, c.y - r * 0.28, rx * 0.32, r * 0.22, -0.3, 0, Math.PI * 2); ctx.fill();
  }
}

function drawSwing(ctx, scene) {
  const app = scene.app;
  const g = scene.game;
  const w = app.w, h = app.h;
  const s = playScale(app);
  const world = g.world || null;      // 世界场地（对局）或 null（主页展示对局的矩形场地）
  const choosing = g.state === 'levelup' || g.state === 'bossChoice';
  const hasHud = !choosing && !scene.noHud;
  const hudTop = hasHud ? screenRect(scene).top : 0;

  // 背景：每关一张场地背景图，没有图时是深夜的天空渐变。
  // scene.clearBg 为 true 时不画（主页的微缩对局直接画在夜空上）
  // 顶部状态栏底下不裁画面：状态栏是一块从上往下渐隐的玻璃（见 drawSwingHud），脑子、链锤、从上面过来的僵尸
  // 在它底下还看得见。中间有一版把这里改成了不透明的横条并裁掉横条以下的画面，屏幕顶部 100 多像素成了盲区：
  // 脑子靠近顶部时锤子甩上去就不见了，上面来的僵尸要晚一秒才看得到
  ctx.save();
  if (scene.shake > 0) {
    // 震屏用两条频率不同的正弦叠加，幅度按 shakeScale 收小。以前是每帧取随机数，画面每帧都在跳，
    // 幅度又大（场上有击飞、连爆时 shake 能到十几），看起来就是「镜头一直在乱晃」
    const t = num(scene.t, 0);
    const amp = scene.shake * SWING.shakeScale;
    const sx = (Math.sin(t * 57.1) * 0.65 + Math.sin(t * 93.7 + 1.3) * 0.35) * amp;
    const sy = (Math.sin(t * 63.3 + 2.1) * 0.6 + Math.sin(t * 101.9) * 0.4) * amp;
    ctx.translate(sx, sy);
  }
  // 世界场地：下面画的全是世界坐标，镜头把它们平移到屏幕上。视野比屏幕大（zoom < 1），所以先缩小再平移
  // 大招期间叠加短暂的电影感微缩放冲击（纯粹画面变换，不改动规则坐标）
  let ultZoom = 1;
  if (g.ultActive) {
    const uk = Math.max(0, Math.min(1, g.ultActive.t / Math.max(0.01, g.ultActive.dur)));
    ultZoom = 1 + 0.065 * Math.sin(Math.min(1, uk * 2.4) * Math.PI);
  }
  if (ultZoom > 1.001) {
    ctx.translate(w / 2, h / 2);
    ctx.scale(ultZoom, ultZoom);
    ctx.translate(-w / 2, -h / 2);
  }
  if (world) {
    ctx.scale(g.zoom, g.zoom);
    ctx.translate(-g.view.left, -g.view.top);
  }
  const bgImg = scene.clearBg ? null : assetOf(scene, stageOf(g.wave).key);
  if (world) {
    drawWorldGround(ctx, g, bgImg);
  } else if (bgImg) {
    // 四周多画出去一点，震屏时不会露出边
    const bw = w + 24, bh = h + 24;
    const k = Math.max(bw / bgImg.width, bh / bgImg.height);
    ctx.drawImage(bgImg, (w - bgImg.width * k) / 2, (h - bgImg.height * k) / 2, bgImg.width * k, bgImg.height * k);
    // 压暗一层：僵尸、链锤和金币才看得清
    ctx.fillStyle = 'rgba(8,10,30,0.4)';
    ctx.fillRect(-12, -12, bw, bh);
  } else if (!scene.clearBg) {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, C.skyTop);
    bg.addColorStop(0.55, C.skyMid);
    bg.addColorStop(1, C.skyBottom);
    ctx.fillStyle = bg;
    ctx.fillRect(-12, -12, w + 24, h + 24);
  }

  if (!world) drawArena(ctx, scene, !!bgImg);

  // 地面焦痕与主角脚下环境光池
  drawDecals(ctx, scene.decals);
  const heroCol = g.overdrive > 0 ? 'rgba(255,96,48,0.22)' : 'rgba(255,190,150,0.14)';
  const hg = ctx.createRadialGradient(g.pivot.x, g.pivot.y, 6 * s, g.pivot.x, g.pivot.y, 92 * s);
  hg.addColorStop(0, heroCol);
  hg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = hg;
  ctx.beginPath(); ctx.arc(g.pivot.x, g.pivot.y, 92 * s, 0, Math.PI * 2); ctx.fill();

  // 关卡专属机关（墓碑 / 高压电网 / 古堡石柱）、炸药桶与补给道具
  drawStageObjs(ctx, scene, s);
  for (const b of (g.barrels || [])) if (!b.dead) drawBarrel(ctx, scene, b, s);
  for (const p of (g.pickups || [])) if (!p.done) drawPickup(ctx, scene, p, s);

  // 僵尸
  for (const sh of g.shots) if (!sh.dead) drawShot(ctx, scene, sh);

  // 酸液弹（可反弹）
  for (const e of (g.enemyShots || [])) if (!e.dead) drawAcidShot(ctx, e, s, num(scene.t, 0));

  // 世界场地：场地外盖一层雾，边界一圈带铆钉黄铜护栏
  if (world) drawWorldEdge(ctx, g);

  // 环境漂浮微尘/余烬
  if (!scene.clearBg) drawAmbientMotes(ctx, scene, s);

  // 脑子和它的防护圈：僵尸闯进来就会扣生命
  drawGuard(ctx, scene);

  // 连锁闪电折线
  drawLightningFx(ctx, scene.boltsFx, s);

  // 金币（立体旋转+阴影）
  const coinT = num(scene.t, 0);
  for (const c of g.coins) drawWorldCoin(ctx, c, coinT, s);

  // 飞溅的火星
  for (const b of g.bolts) {
    const k = Math.max(0, Math.min(1, num(b.maxLife, 0) > 0 ? num(b.life, 0) / b.maxLife : 0));
    ctx.globalAlpha = k;
    ctx.fillStyle = '#fff3c8';
    ctx.beginPath(); ctx.arc(b.x, b.y, 2.6 * s * k, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;

  scene.particles.draw(ctx);
  scene.particles.drawText(ctx);
  drawFx(ctx, scene);

  // 满屏大招压暗背景 + 巨型法阵底盘（让亮色剑雨/雷劫/核爆瞬间炸裂）
  if (g.ultActive) drawUltBackdrop(ctx, scene, g, s);

  // 链条与链锤 / 飞剑 / 回旋战刃 / 星环圣刃画在最上面：它们是主角武器
  if (!g.weaponType || g.weaponType === 'flail') drawChain(ctx, scene);
  else drawAltWeapon(ctx, scene);

  // 手动精准点按锁敌准星（强化「点哪打哪」手感反馈）
  if (g.tapMarks && g.tapMarks.length) drawTapMarks(ctx, g, s);

  // 满屏大招视觉实体（万剑归宗/陨锤/飓风刃/核弹/星环）
  if (g.ultFx && g.ultFx.length) drawUltFx(ctx, scene, g, s);

  ctx.restore();

  // 暴走边缘暗红金光晕 & 场外目标雷达箭头（屏幕空间，裁在 HUD 下方）
  if (hasHud && g.overdrive > 0) drawOverdriveVignette(ctx, w, h, num(scene.t, 0), g.overdrive);
  if (hasHud && world) drawOffscreenRadar(ctx, scene, hudTop, s);

  // 升级或首领选择期间不画顶部状态栏：它的波次、等级是亮黄色大字，会和弹层标题叠在一起
  if (hasHud) {
    drawSwingHud(ctx, scene);
    const liveBoss = (g.shots || []).find(sh => sh.boss && !sh.dead);
    if (liveBoss) drawBossHudBar(ctx, scene, liveBoss);
  }
}

// 场地：夜里荒地上的一块空地，黄铜边框。铺着关卡背景图时只压一层很淡的暗色，地面细节透出来
function drawArena(ctx, scene, hasBg) {
  const app = scene.app;
  const f = scene.game.field;
  const s = playScale(app);
  const x = f.left - 8, y = f.top - 8, w = f.right - f.left + 16, h = f.bottom - f.top + 16;
  const g = ctx.createRadialGradient(app.w / 2, (f.top + f.bottom) / 2 - 40, 20, app.w / 2, (f.top + f.bottom) / 2, h * 0.7);
  g.addColorStop(0, hasBg ? 'rgba(16,30,36,0.16)' : 'rgba(44,76,64,0.6)');
  g.addColorStop(1, hasBg ? 'rgba(6,12,22,0.5)' : 'rgba(10,24,22,0.8)');
  ctx.fillStyle = g;
  roundRect(ctx, x, y, w, h, 18 * s);
  ctx.fill();
  // 地面上几圈淡淡的同心弧线
  ctx.save();
  roundRect(ctx, x, y, w, h, 18 * s);
  ctx.clip();
  ctx.strokeStyle = 'rgba(255,255,255,0.045)';
  ctx.lineWidth = 1;
  const cx = app.w / 2, cy = (f.top + f.bottom) / 2;
  for (let r = 54 * s; r < h; r += 54 * s) { ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke(); }
  ctx.restore();
  ctx.strokeStyle = C.brass;
  ctx.lineWidth = 3;
  roundRect(ctx, x, y, w, h, 18 * s);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,240,200,0.25)';
  ctx.lineWidth = 1;
  roundRect(ctx, x + 4 * s, y + 4 * s, w - 8 * s, h - 8 * s, 14 * s);
  ctx.stroke();
}

// 场地边界的一圈：按角度取半径连起来。pad 为正时向内收，append 为真时接在当前路径后面（用来挖洞）
function worldPath(ctx, g, pad, append) {
  if (!append) ctx.beginPath();
  const N = 96;
  for (let i = 0; i <= N; i++) {
    const a = i / N * Math.PI * 2;
    const r = g.worldR(a) - pad;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

// 世界场地的地面：整张地面图铺在场地范围内，场地外是雾
function drawWorldGround(ctx, g, bgImg) {
  const wd = g.world, v = g.view;
  const grow = 1 + wd.wob2 + wd.wob3;
  const bx = wd.wx * grow + 6, by = wd.wy * grow + 6;      // 地面图要盖住的包围盒
  // 包围盒之外先铺一层雾色：镜头滑到场地边缘时，屏幕外侧不会露出底色
  ctx.fillStyle = '#05070f';
  ctx.fillRect(v.left - 40, v.top - 40, v.right - v.left + 80, v.bottom - v.top + 80);
  if (bgImg) {
    const k = Math.max(2 * bx / bgImg.width, 2 * by / bgImg.height);
    ctx.drawImage(bgImg, -bgImg.width * k / 2, -bgImg.height * k / 2, bgImg.width * k, bgImg.height * k);
  } else {
    ctx.fillStyle = '#1d2c28';
    ctx.fillRect(-bx, -by, 2 * bx, 2 * by);
  }
  // 场地内压一层按关卡调色的氛围光，并叠加一层细微暗角让前景角色跳出来
  ctx.save();
  worldPath(ctx, g, 0);
  ctx.clip();
  const far = Math.max(bx, by);
  const atm = STAGE_ATMOSPHERE[stageOf(g.wave).key] || STAGE_ATMOSPHERE.bg_wasteland;
  const tint = ctx.createRadialGradient(0, 0, 40, 0, 0, far);
  tint.addColorStop(0, bgImg ? atm.tint : 'rgba(44,76,64,0.6)');
  tint.addColorStop(1, bgImg ? 'rgba(6,10,20,0.48)' : 'rgba(10,24,22,0.8)');
  ctx.fillStyle = tint;
  ctx.fillRect(-bx, -by, 2 * bx, 2 * by);
  ctx.strokeStyle = 'rgba(255,255,255,0.032)';
  ctx.lineWidth = 1;
  for (let r = 80; r < far; r += 80) { ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke(); }
  ctx.restore();
}

// 世界场地的边界：场地外盖一层雾，边界是带立体倒角与铆钉的双层黄铜护栏
function drawWorldEdge(ctx, g) {
  const v = g.view, m = 60;
  // 视野矩形减去场地，剩下的一圈用奇偶规则填满
  ctx.beginPath();
  ctx.rect(v.left - m, v.top - m, v.right - v.left + 2 * m, v.bottom - v.top + 2 * m);
  worldPath(ctx, g, 0, true);
  ctx.fillStyle = 'rgba(5,7,18,0.62)';
  ctx.fill('evenodd');
  // 边界内侧柔和暗边
  worldPath(ctx, g, -28);
  ctx.strokeStyle = 'rgba(5,7,18,0.34)';
  ctx.lineWidth = 54;
  ctx.stroke();
  // 深色外框底座
  worldPath(ctx, g, 0);
  ctx.strokeStyle = '#2d2010';
  ctx.lineWidth = 8;
  ctx.stroke();
  // 黄铜主护栏
  worldPath(ctx, g, 0);
  ctx.strokeStyle = C.brass;
  ctx.lineWidth = 3.2;
  ctx.stroke();
  // 亮高光内沿
  worldPath(ctx, g, 5);
  ctx.strokeStyle = 'rgba(255,244,208,0.28)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  // 护栏铆钉装饰
  ctx.fillStyle = '#ffe59c';
  ctx.strokeStyle = '#422c0c';
  ctx.lineWidth = 1;
  for (let i = 0; i < 24; i++) {
    const a = i / 24 * Math.PI * 2;
    const r = g.worldR(a);
    const rx = Math.cos(a) * r, ry = Math.sin(a) * r;
    if (rx < v.left - 12 || rx > v.right + 12 || ry < v.top - 12 || ry > v.bottom + 12) continue;
    ctx.beginPath(); ctx.arc(rx, ry, 2.8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
}

// 贴在屏幕上的界面（状态栏、提示、横幅）按这个矩形排：对局里由场景给出；主页展示对局没有场景对象，用场地本身
function screenRect(scene) {
  return typeof scene.field === 'function' ? scene.field() : scene.game.field;
}

// 支点：要护住的那颗脑子。外面那圈旋转的虚线是防护圈——别让僵尸碰到脑子
function drawGuard(ctx, scene) {
  const app = scene.app;
  const g = scene.game;
  const p = g.pivot;
  const s = playScale(app);
  const t = num(scene.t, 0);
  const R = SWING.guardRadius;
  const pulse = 0.5 + Math.sin(t * 4) * 0.2;
  ctx.save();
  ctx.strokeStyle = 'rgba(243,207,109,' + pulse.toFixed(2) + ')';
  ctx.lineWidth = 2 * s;
  ctx.setLineDash([6 * s, 8 * s]);
  ctx.lineDashOffset = -t * 30;
  ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);
  // 大磁铁激活：金色脉动波纹
  if (g.magnetTimer > 0) {
    const mr = R + 12 * s + ((t * 95) % (75 * s));
    const ma = Math.max(0, 1 - (mr - R - 12 * s) / (75 * s)) * 0.55;
    ctx.strokeStyle = 'rgba(255,226,122,' + ma.toFixed(2) + ')';
    ctx.lineWidth = 2.2 * s;
    ctx.beginPath(); ctx.arc(p.x, p.y, mr, 0, Math.PI * 2); ctx.stroke();
  }
  // 护盾道具激活：青蓝色能量泡
  if (g.brainShield) {
    ctx.fillStyle = 'rgba(104,212,255,0.16)';
    ctx.beginPath(); ctx.arc(p.x, p.y, R + 7 * s, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(130,224,255,' + (0.65 + Math.sin(t * 7) * 0.25).toFixed(2) + ')';
    ctx.lineWidth = 2.5 * s;
    ctx.beginPath(); ctx.arc(p.x, p.y, R + 7 * s, 0, Math.PI * 2); ctx.stroke();
  }
  const stage = Math.max(0, Math.min(4, Math.floor(num(g.heroStage, 0))));
  const skinId = g.heroSkin && g.heroSkin !== 'classic' && HERO_SKIN_BY_ID[g.heroSkin] ? g.heroSkin : '';
  const skinImg = skinId ? assetOf(scene, 'hero_' + skinId) : null;
  if (skinImg && skinImg.width > 0 && skinImg.height > 0) {
    const hDef = HERO_SKIN_BY_ID[skinId];
    const vx = num(p.vx, 0), vy = num(p.vy, 0);
    const moving = Math.hypot(vx, vy) > 25;
    const faceX = vx > 20 ? 1 : vx < -20 ? -1 : (g.core ? (g.core.x >= p.x ? 1 : -1) : 1);
    const bob = moving ? Math.abs(Math.sin(t * 14)) * 2.5 * s : Math.sin(t * 3.5) * 1.6 * s;
    const breath = 1 + Math.sin(t * 4) * 0.03;
    const tilt = moving ? Math.max(-0.14, Math.min(0.14, vx / 1200)) : 0;
    const targetH = (50 + stage * 2.5) * s;
    const dw = targetH * skinImg.width / skinImg.height;
    // 脚下光环（随等级阶段升级更华丽）
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.strokeStyle = hDef.color + '88';
    ctx.lineWidth = (1.6 + stage * 0.25) * s;
    ctx.beginPath(); ctx.arc(0, 0, (19 + stage * 1.5) * s, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(0,0,0,0.36)';
    ctx.beginPath(); ctx.ellipse(0, 16 * s, 14 * s, 4.5 * s, 0, 0, Math.PI * 2); ctx.fill();
    ctx.translate(0, -bob);
    ctx.rotate(tilt);
    ctx.scale(faceX * breath, breath);
    ctx.drawImage(skinImg, -dw / 2, -targetH * 0.62, dw, targetH);
    ctx.restore();
  } else if (stage <= 0) {
    // 觉醒脑核：保留原始贴图/矢量脑子，加一圈若隐若现的精神光晕预示进化
    ctx.strokeStyle = 'rgba(255,159,188,' + (0.25 + Math.sin(t * 5) * 0.12).toFixed(2) + ')';
    ctx.lineWidth = 1.6 * s;
    ctx.beginPath(); ctx.arc(p.x, p.y, 17 * s + Math.sin(t * 4) * 1.5 * s, 0, Math.PI * 2); ctx.stroke();
    const brain = assetOf(scene, 'brain');
    if (brain) {
      const bw = 31 * s, bh = bw * brain.height / brain.width;
      const k = 1 + Math.sin(t * 4) * 0.04;
      ctx.drawImage(brain, p.x - bw * k / 2, p.y - bh * k / 2, bw * k, bh * k);
    } else {
      drawBrain(ctx, p.x, p.y, 12.5 * s, s);
    }
  } else {
    drawHeroCharacter(ctx, scene, p, s, t, stage);
  }
  ctx.restore();
}

// 进化后的人物角色（1 萌芽实验体 / 2 废土猎手 / 3 重装狂战士 / 4 链锤战神）
function drawHeroCharacter(ctx, scene, p, s, t, stage) {
  const g = scene.game;
  const vx = num(p.vx, 0), vy = num(p.vy, 0);
  const spd = Math.hypot(vx, vy);
  const moving = spd > 25;
  const step = moving ? Math.sin(t * 14) : 0;
  const bob = moving ? Math.abs(Math.sin(t * 14)) * 2.5 * s : Math.sin(t * 3.5) * 1.1 * s;
  const faceX = vx > 20 ? 1 : vx < -20 ? -1 : (g.core ? (g.core.x >= p.x ? 1 : -1) : 1);
  const aimAng = g.core ? Math.atan2(g.core.y - p.y, g.core.x - p.x) : 0;

  ctx.save();
  ctx.translate(p.x, p.y);

  // 4 阶战神：脚下旋转符文阵与四翼金光
  if (stage >= 4) {
    ctx.save();
    ctx.rotate(t * 0.9);
    ctx.strokeStyle = 'rgba(255,226,122,0.58)';
    ctx.lineWidth = 1.6 * s;
    ctx.beginPath(); ctx.arc(0, 0, 26 * s, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([4 * s, 6 * s]);
    ctx.beginPath(); ctx.arc(0, 0, 21 * s, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // 地面阴影
  ctx.fillStyle = 'rgba(0,0,0,0.36)';
  ctx.beginPath(); ctx.ellipse(0, 16 * s, (12 + stage) * s, 4.5 * s, 0, 0, Math.PI * 2); ctx.fill();

  // 优先绘制 1~4 阶主角进化高清贴图（保留地面阴影、符文阵、呼吸起伏与朝向翻转）
  const heroImg = assetOf(scene, 'hero_' + stage);
  if (heroImg && heroImg.width > 0 && heroImg.height > 0) {
    const targetH = (stage >= 4 ? 58 : 44 + stage * 3.5) * s;
    const dw = targetH * heroImg.width / heroImg.height;
    const breath = 1 + Math.sin(t * 4) * 0.03;
    const tilt = moving ? Math.max(-0.14, Math.min(0.14, vx / 1200)) : 0;
    ctx.translate(0, -bob);
    ctx.rotate(tilt);
    ctx.scale(faceX * breath, breath);
    ctx.drawImage(heroImg, -dw / 2, -targetH * 0.62, dw, targetH);
    ctx.restore();
    return;
  }

  // 披风/围巾（2 阶起随移动反方向飘动）
  if (stage >= 2) {
    const capeAng = moving ? Math.atan2(-vy, -vx) : (faceX > 0 ? Math.PI : 0);
    const capeCol = stage >= 4 ? '#fff3d1' : stage === 3 ? '#c8342e' : '#3296d8';
    const capeLen = (18 + stage * 2.5) * s;
    const flap = Math.sin(t * 10) * 3.5 * s;
    ctx.save();
    ctx.rotate(capeAng);
    ctx.fillStyle = capeCol;
    ctx.strokeStyle = '#12162e';
    ctx.lineWidth = 1.5 * s;
    ctx.beginPath();
    ctx.moveTo(0, -6 * s);
    ctx.quadraticCurveTo(capeLen * 0.55, -10 * s + flap, capeLen, -5 * s + flap);
    ctx.lineTo(capeLen - 3 * s, flap * 0.5);
    ctx.lineTo(capeLen, 6 * s + flap);
    ctx.quadraticCurveTo(capeLen * 0.55, 10 * s + flap, 0, 6 * s);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  ctx.translate(0, -bob);

  // 4 阶战神：四片光翼
  if (stage >= 4) {
    const wingFlap = Math.sin(t * 6) * 0.12;
    ctx.save();
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.scale(side, 1);
      ctx.rotate(wingFlap);
      ctx.fillStyle = 'rgba(255,226,122,0.85)';
      ctx.strokeStyle = '#c88b1e';
      ctx.lineWidth = 1.1 * s;
      // 上翼
      ctx.beginPath();
      ctx.moveTo(6 * s, -4 * s);
      ctx.quadraticCurveTo(22 * s, -22 * s, 28 * s, -12 * s);
      ctx.quadraticCurveTo(20 * s, -4 * s, 9 * s, 1 * s);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      // 下翼
      ctx.beginPath();
      ctx.moveTo(6 * s, 1 * s);
      ctx.quadraticCurveTo(19 * s, -2 * s, 23 * s, 7 * s);
      ctx.quadraticCurveTo(16 * s, 8 * s, 7 * s, 5 * s);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  // 双脚（走动时交替迈步）
  const bootCol = stage >= 4 ? '#f3cf6d' : stage === 3 ? '#5a392c' : stage === 2 ? '#233252' : '#2f4b44';
  ctx.fillStyle = bootCol;
  ctx.strokeStyle = '#0e1120';
  ctx.lineWidth = 1.4 * s;
  for (const side of [-1, 1]) {
    const oy = side * step * 3.8 * s;
    roundRect(ctx, side * 5.2 * s - 3.6 * s, 9 * s + oy, 7.2 * s, 6.2 * s, 2.5 * s);
    ctx.fill(); ctx.stroke();
  }

  // 躯干与护甲
  const torsoCol = stage >= 4 ? '#f8edd2' : stage === 3 ? '#c8682c' : stage === 2 ? '#2a5a96' : '#4fa880';
  const trimCol = stage >= 4 ? '#ffbd3a' : stage === 3 ? '#6c727e' : stage === 2 ? '#68d4ff' : '#a8f0c8';
  const tw = (15 + stage * 1.4) * s, th = 14 * s;
  roundRect(ctx, -tw / 2, -2 * s, tw, th, 4.5 * s);
  ctx.fillStyle = torsoCol; ctx.fill();
  ctx.strokeStyle = '#0e1120'; ctx.lineWidth = 1.8 * s; ctx.stroke();
  // 胸口脑核宝石徽记
  ctx.fillStyle = trimCol;
  ctx.beginPath(); ctx.arc(0, 4.5 * s, 3.2 * s, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = stage >= 4 ? '#ffffff' : '#ff9fbc';
  ctx.beginPath(); ctx.arc(0, 4.5 * s, 1.8 * s, 0, Math.PI * 2); ctx.fill();

  // 3 阶以上重型肩甲
  if (stage >= 3) {
    ctx.fillStyle = stage >= 4 ? '#ffe27a' : '#858d99';
    ctx.strokeStyle = '#101220'; ctx.lineWidth = 1.5 * s;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(side * (tw / 2 + 1.2 * s), 1 * s, 5.2 * s, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
    }
  }

  // 朝向链锤挥出的手臂
  ctx.save();
  ctx.rotate(aimAng);
  ctx.strokeStyle = '#0e1120'; ctx.lineWidth = 6 * s; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(4 * s, 0); ctx.lineTo(13 * s, 0); ctx.stroke();
  ctx.strokeStyle = trimCol; ctx.lineWidth = 3.2 * s;
  ctx.beginPath(); ctx.moveTo(4 * s, 0); ctx.lineTo(13 * s, 0); ctx.stroke();
  ctx.restore();

  // 头部（Q版比例，保留脑核粉晶元素）
  const hr = (9.6 + stage * 0.4) * s;
  const hy = -9.5 * s;
  // 脑核光环（4 阶头顶）
  if (stage >= 4) {
    ctx.strokeStyle = '#ffe27a';
    ctx.lineWidth = 2.2 * s;
    ctx.beginPath(); ctx.ellipse(0, hy - hr - 5 * s, 9 * s, 2.8 * s, 0, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.fillStyle = stage === 1 ? '#ffe3ec' : '#ffd8be';
  ctx.strokeStyle = '#101220'; ctx.lineWidth = 1.8 * s;
  ctx.beginPath(); ctx.arc(0, hy, hr, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

  if (stage === 1) {
    // 萌芽实验体：粉嫩脑核帽 + 小绿芽
    ctx.fillStyle = '#ff9fbc';
    ctx.beginPath(); ctx.arc(0, hy - 1.5 * s, hr * 0.92, Math.PI, 0); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#58d68d'; ctx.lineWidth = 2 * s; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, hy - hr); ctx.quadraticCurveTo(3 * s, hy - hr - 6 * s, 6 * s, hy - hr - 5 * s); ctx.stroke();
    ctx.fillStyle = '#78e6b4';
    ctx.beginPath(); ctx.ellipse(6.5 * s, hy - hr - 5 * s, 3.5 * s, 1.8 * s, -0.4, 0, Math.PI * 2); ctx.fill();
  } else if (stage === 2) {
    // 废土猎手：头带 + 护目镜
    ctx.fillStyle = '#26345c';
    ctx.beginPath(); ctx.arc(0, hy - 1 * s, hr * 1.02, Math.PI * 1.05, Math.PI * 1.95); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#68d4ff';
    roundRect(ctx, -hr * 0.72, hy - 3.6 * s, hr * 1.44, 5.2 * s, 2.4 * s); ctx.fill();
    ctx.strokeStyle = '#0e1120'; ctx.lineWidth = 1.2 * s; ctx.stroke();
  } else if (stage === 3) {
    // 重装狂战士：双角铁盔 + 炽热眼缝
    ctx.fillStyle = '#5f6775';
    ctx.beginPath(); ctx.arc(0, hy - 1.2 * s, hr * 1.08, Math.PI * 0.98, Math.PI * 2.02); ctx.fill(); ctx.stroke();
    // 双角
    ctx.fillStyle = '#ffe5c4';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * (hr * 0.72), hy - hr * 0.55);
      ctx.lineTo(side * (hr * 1.32), hy - hr * 1.35);
      ctx.lineTo(side * (hr * 0.42), hy - hr * 0.92);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    ctx.fillStyle = '#ff9e4a';
    roundRect(ctx, -hr * 0.62, hy - 2.6 * s, hr * 1.24, 4.2 * s, 1.5 * s); ctx.fill();
  } else {
    // 链锤战神：金冠 + 圣光双眼
    ctx.fillStyle = '#ffe27a';
    ctx.strokeStyle = '#996010'; ctx.lineWidth = 1.3 * s;
    ctx.beginPath();
    ctx.moveTo(-hr * 0.78, hy - hr * 0.55);
    ctx.lineTo(-hr * 0.88, hy - hr * 1.35);
    ctx.lineTo(-hr * 0.35, hy - hr * 0.95);
    ctx.lineTo(0, hy - hr * 1.52);
    ctx.lineTo(hr * 0.35, hy - hr * 0.95);
    ctx.lineTo(hr * 0.88, hy - hr * 1.35);
    ctx.lineTo(hr * 0.78, hy - hr * 0.55);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ff6b7d';
    ctx.beginPath(); ctx.arc(0, hy - hr * 0.9, 2.2 * s, 0, Math.PI * 2); ctx.fill();
  }

  // 眼睛（1 阶和 4 阶露出双眼）
  if (stage === 1 || stage === 4) {
    ctx.fillStyle = stage === 4 ? '#fff6c2' : '#1b1d32';
    ctx.beginPath(); ctx.arc(faceX * 1.5 * s - 3 * s, hy + 1 * s, 1.9 * s, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(faceX * 1.5 * s + 3 * s, hy + 1 * s, 1.9 * s, 0, Math.PI * 2); ctx.fill();
  }

  ctx.restore();
}

// 脑子：左右两个半球、中间一道沟、几道弯曲的脑回
function drawBrain(ctx, x, y, r, s) {
  const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.4, r * 0.1, x, y, r * 1.2);
  g.addColorStop(0, '#ffe3ec');
  g.addColorStop(0.45, '#ff9fbc');
  g.addColorStop(1, '#e0668e');
  ctx.fillStyle = g;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  // 两个半球的轮廓：顶上和底下各有一个小凹口
  ctx.beginPath();
  ctx.moveTo(x, y - r * 0.8);
  ctx.bezierCurveTo(x + r * 0.36, y - r * 1.04, x + r * 0.98, y - r * 0.74, x + r * 0.97, y - r * 0.12);
  ctx.bezierCurveTo(x + r * 1.03, y + r * 0.44, x + r * 0.62, y + r * 0.88, x + r * 0.12, y + r * 0.84);
  ctx.lineTo(x, y + r * 0.76);
  ctx.lineTo(x - r * 0.12, y + r * 0.84);
  ctx.bezierCurveTo(x - r * 0.62, y + r * 0.88, x - r * 1.03, y + r * 0.44, x - r * 0.97, y - r * 0.12);
  ctx.bezierCurveTo(x - r * 0.98, y - r * 0.74, x - r * 0.36, y - r * 1.04, x, y - r * 0.8);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = C.ink; ctx.lineWidth = Math.max(1.5, 2 * s); ctx.stroke();
  // 中间那道沟
  ctx.strokeStyle = '#b4476f'; ctx.lineWidth = Math.max(1.2, 1.7 * s);
  ctx.beginPath();
  ctx.moveTo(x, y - r * 0.78);
  ctx.quadraticCurveTo(x + r * 0.09, y, x, y + r * 0.74);
  ctx.stroke();
  // 脑回：每个半球三道弯
  ctx.lineWidth = Math.max(1, 1.3 * s);
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(x + side * r * 0.16, y - r * 0.56);
    ctx.quadraticCurveTo(x + side * r * 0.56, y - r * 0.64, x + side * r * 0.72, y - r * 0.3);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + side * r * 0.2, y - r * 0.1);
    ctx.quadraticCurveTo(x + side * r * 0.62, y - r * 0.22, x + side * r * 0.8, y + r * 0.1);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + side * r * 0.18, y + r * 0.36);
    ctx.quadraticCurveTo(x + side * r * 0.52, y + r * 0.24, x + side * r * 0.62, y + r * 0.54);
    ctx.stroke();
  }
  // 一点高光
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath(); ctx.ellipse(x - r * 0.44, y - r * 0.5, r * 0.2, r * 0.11, -0.6, 0, Math.PI * 2); ctx.fill();
}

// 各路僵尸的配色与体型。skin 皮肤、dark 描边、cloth 衣服；
// headK 头占整只的多少，headX 头朝前进方向探出多少
const Z_BASIC = { skin: '#a9c08f', dark: '#1b2615', cloth: '#57485c', headK: 0.56, headX: 0.26 };
const Z_SHARD = { skin: '#b79bd8', dark: '#221334', cloth: '#3f3452', headK: 0.66, headX: 0.14, simple: true };
const Z_MINION = { skin: '#a4aeb4', dark: '#1a2024', cloth: '#474e55', headK: 0.66, headX: 0.14, simple: true };
const Z_SPLIT = { skin: '#c79cec', dark: '#24113a', cloth: '#4c2b68', headK: 0.74, headX: 0.06, cores: true };
const Z_DASH = { skin: '#f2895b', dark: '#381206', cloth: '#6c2b1c', headK: 0.56, headX: 0.28, lean: 0.24, band: true, angry: true };
const Z_BOMBER = { skin: '#e8c45e', dark: '#382006', cloth: '#8b2f1c', headK: 0.62, headX: 0.1, angry: true, bomber: true };
const Z_SPITTER = { skin: '#91d85a', dark: '#142c0c', cloth: '#2c5a28', headK: 0.58, headX: 0.2, spitter: true };
const Z_SHIELDER = { skin: '#8db4c8', dark: '#102230', cloth: '#2f4b66', headK: 0.56, headX: 0.16, angry: true };
const Z_HEALER = { skin: '#a8e6b8', dark: '#10301c', cloth: '#1f6448', headK: 0.58, headX: 0.16 };
const Z_JUMPER = { skin: '#f2b068', dark: '#381e06', cloth: '#7c441e', headK: 0.56, headX: 0.24, lean: 0.28, angry: true };
const Z_GHOST = { skin: '#b8f2ff', dark: '#1c4c66', cloth: '#2c7ea0', headK: 0.62, headX: 0.1, simple: true };
const Z_BOSS = { skin: '#93b07e', dark: '#151f10', cloth: '#3b2a52', headK: 0.52, headX: 0.2, bodyK: 1.5, cape: true, crown: true, angry: true };

// 贴图：每种僵尸用哪一张图，以及整张图的高度是碰撞半径的多少倍
const SPRITE_H = {
  zombie_basic: 2.7, zombie_pot: 2.7, zombie_bag: 2.9, zombie_twin: 2.7,
  zombie_runner: 2.8, zombie_small: 2.6, zombie_king: 2.6, zombie_ghost: 2.7,
  zombie_bomber: 2.75, zombie_shielder: 2.8, zombie_healer: 2.9, zombie_spitter: 2.75, zombie_jumper: 2.95,
  boss_lich: 2.75, boss_matriarch: 2.7, boss_lord: 2.75, boss_frost: 2.8, boss_mecha: 2.85,
};
function zombieKey(sh, kind) {
  if (sh.boss) {
    if (sh.bossId === 'lich') return 'boss_lich';
    if (sh.bossId === 'matriarch') return 'boss_matriarch';
    if (sh.bossId === 'lord') return 'boss_lord';
    if (sh.bossId === 'frost') return 'boss_frost';
    if (sh.bossId === 'mecha') return 'boss_mecha';
    return 'zombie_king';
  }
  if (kind === 'gold') return 'zombie_bag';
  if (kind === 'split') return 'zombie_twin';
  if (kind === 'dash') return 'zombie_runner';
  if (kind === 'ghost') return 'zombie_ghost';
  if (kind === 'bomber') return 'zombie_bomber';
  if (kind === 'shielder') return 'zombie_shielder';
  if (kind === 'healer') return 'zombie_healer';
  if (kind === 'spitter') return 'zombie_spitter';
  if (kind === 'jumper') return 'zombie_jumper';
  if (kind === 'shard' || sh.minion) return 'zombie_small';
  // 铁锅僵尸：壳还在的时候戴锅，壳碎了露出本来的样子
  return num(sh.shell, 0) > 0 ? 'zombie_pot' : 'zombie_basic';
}

// 僵尸：朝前进方向伸着两只小短手。不同种类有各自的造型：钱袋僵尸抱着钱袋，
// 寄生僵尸身体里有两个核，狂奔僵尸绑着红头带、蓄力时有瞄准线，铁锅僵尸头上扣着铁锅，
// 首领是戴王冠、披披风的僵尸王
function drawShot(ctx, scene, sh) {
  const app = scene.app;
  const s = playScale(app);
  const t = num(scene.t, 0);
  const kind = sh.kind || 'basic';
  const r = Math.max(1, num(sh.r, 16));
  if (kind === 'gold') { drawGoldShot(ctx, scene, sh, s, r); return; }

  const ang = Math.atan2(num(sh.vy, 0), num(sh.vx, 0));

  // 狂奔僵尸蓄力时：一条指向支点的闪烁瞄准线，告诉玩家它马上要冲过来
  if (kind === 'dash' && sh.phase === 'windup') {
    const k = Math.max(0, Math.min(1, 1 - Math.max(0, num(sh.timer, 0)) / (SWING.dashWindup > 0 ? SWING.dashWindup : 0.55)));
    const aim = num(sh.aim, ang);
    ctx.save();
    ctx.strokeStyle = 'rgba(255,90,78,' + (0.35 + 0.5 * k).toFixed(2) + ')';
    ctx.lineWidth = (2 + 2 * k) * s;
    ctx.setLineDash([10 * s, 8 * s]);
    ctx.lineDashOffset = -t * 90;
    ctx.beginPath();
    ctx.moveTo(sh.x, sh.y);
    ctx.lineTo(sh.x + Math.cos(aim) * 420 * s, sh.y + Math.sin(aim) * 420 * s);
    ctx.stroke();
    ctx.setLineDash([]);
    // 蓄力圈：越接近冲出去收得越紧
    ctx.strokeStyle = 'rgba(255,180,120,' + (0.9 - 0.5 * k).toFixed(2) + ')';
    ctx.lineWidth = 2 * s;
    ctx.beginPath(); ctx.arc(sh.x, sh.y, r * (2.6 - 1.4 * k), 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
  // 酸液僵尸蓄力：毒绿虚线瞄准线提示玩家挥锤反杀
  if (kind === 'spitter' && sh.phase === 'spitWindup') {
    const aim = num(sh.aim, ang);
    ctx.save();
    ctx.strokeStyle = 'rgba(141,255,94,0.52)';
    ctx.lineWidth = 2 * s;
    ctx.setLineDash([6 * s, 8 * s]);
    ctx.lineDashOffset = -t * 60;
    ctx.beginPath(); ctx.moveTo(sh.x, sh.y); ctx.lineTo(sh.x + Math.cos(aim) * 260 * s, sh.y + Math.sin(aim) * 260 * s); ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }
  // 炸弹僵尸引信点燃时：急速闪烁警示圈
  if (kind === 'bomber' && sh.armed) {
    const pulse = 0.5 + Math.sin(t * 36) * 0.5;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,110,48,' + (0.45 + 0.5 * pulse).toFixed(2) + ')';
    ctx.lineWidth = 3 * s;
    ctx.beginPath(); ctx.arc(sh.x, sh.y, r * (1.3 + 0.65 * pulse), 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
  // 跳跳僵尸蓄力起跳：落点瞄准圈与跳跃弧线提示
  if (kind === 'jumper' && sh.phase === 'jumpWindup' && sh.jumpTx != null) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,180,90,0.68)';
    ctx.lineWidth = 2 * s;
    ctx.setLineDash([6 * s, 6 * s]);
    ctx.beginPath(); ctx.moveTo(sh.x, sh.y); ctx.lineTo(sh.jumpTx, sh.jumpTy); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255,120,60,0.2)';
    ctx.beginPath(); ctx.arc(sh.jumpTx, sh.jumpTy, r * 1.1, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.restore();
  }
  // 瘟疫巫医：脚下扩散的翠绿治疗光环
  if (kind === 'healer') {
    const hr = (SWING.healerRadius || 150) * (0.28 + ((t * 0.65 + num(sh.id, 0) * 0.2) % 0.72));
    const ha = Math.max(0, 1 - hr / (SWING.healerRadius || 150)) * 0.35;
    ctx.save();
    ctx.strokeStyle = 'rgba(110,255,154,' + ha.toFixed(2) + ')';
    ctx.lineWidth = 2 * s;
    ctx.beginPath(); ctx.arc(sh.x, sh.y, hr, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
  // 暴君 Boss 冲锋蓄力：红色冲锋走廊警示
  if (sh.boss && sh.bossId === 'tyrant' && sh.skillPhase === 'chargeWindup') {
    const aim = num(sh.aim, ang);
    ctx.save();
    ctx.translate(sh.x, sh.y);
    ctx.rotate(aim);
    ctx.fillStyle = 'rgba(255,80,50,0.20)';
    ctx.strokeStyle = 'rgba(255,120,80,' + (0.6 + Math.sin(t * 28) * 0.3).toFixed(2) + ')';
    ctx.lineWidth = 2.4 * s;
    ctx.fillRect(0, -r * 0.85, 340 * s, r * 1.7);
    ctx.strokeRect(0, -r * 0.85, 340 * s, r * 1.7);
    ctx.restore();
  }
  // 毒液母体蓄力：扇形毒液预警线
  if (sh.boss && sh.bossId === 'matriarch' && sh.skillPhase === 'matriarchWindup') {
    const aim = num(sh.aim, ang);
    const cnt = sh.enraged ? 5 : 3;
    ctx.save();
    ctx.strokeStyle = 'rgba(141,255,94,0.62)';
    ctx.lineWidth = 2 * s;
    ctx.setLineDash([7 * s, 7 * s]);
    for (let i = 0; i < cnt; i++) {
      const ea = aim + (i - (cnt - 1) / 2) * 0.24;
      ctx.beginPath(); ctx.moveTo(sh.x, sh.y); ctx.lineTo(sh.x + Math.cos(ea) * 300 * s, sh.y + Math.sin(ea) * 300 * s); ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.restore();
  }
  // 精英小头目脚下旋转紫金光环
  if (sh.elite && !sh.boss) {
    ctx.save();
    ctx.translate(sh.x, sh.y);
    ctx.rotate(t * 1.8);
    ctx.strokeStyle = 'rgba(255,212,110,0.85)';
    ctx.lineWidth = 2.4 * s;
    ctx.setLineDash([8 * s, 6 * s]);
    ctx.beginPath(); ctx.arc(0, 0, r * 1.38, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // 尾迹的渐变只建一次，之后每帧靠平移、旋转来画。
  // 无尽模式后期同屏几十只僵尸，每帧每只都新建渐变会明显拖慢低端机
  if (!sh._paint || sh._paintR !== r || sh._paintHue !== sh.hue || sh._paintKind !== kind) {
    const tg = ctx.createLinearGradient(0, 0, -r * 2.6, 0);
    tg.addColorStop(0, hue(sh.hue, 30, 80, 0.32));
    tg.addColorStop(1, hue(sh.hue, 30, 80, 0));
    sh._paint = { tg }; sh._paintR = r; sh._paintHue = sh.hue; sh._paintKind = kind;
  }
  // 尾迹：身后扬起的一抹尘土，冲刺时拖得更长。僵尸王有披风指路，不用再画
  if (!sh.boss) {
    ctx.save();
    ctx.translate(sh.x, sh.y);
    ctx.rotate(ang);
    ctx.scale(sh.phase === 'dash' ? 1.75 : 1, 1);
    ctx.fillStyle = sh._paint.tg;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.55);
    ctx.lineTo(-r * 2.6, 0);
    ctx.lineTo(0, r * 0.55);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // 本体：僵尸。身体和手朝前进方向，头探在最前面
  const st = sh.boss ? Z_BOSS
    : kind === 'split' ? Z_SPLIT
    : kind === 'dash' ? Z_DASH
    : kind === 'bomber' ? Z_BOMBER
    : kind === 'spitter' ? Z_SPITTER
    : kind === 'shielder' ? Z_SHIELDER
    : kind === 'healer' ? Z_HEALER
    : kind === 'jumper' ? Z_JUMPER
    : kind === 'ghost' ? Z_GHOST
    : kind === 'shard' ? Z_SHARD
    : sh.minion ? Z_MINION
    : Z_BASIC;
  const key = zombieKey(sh, kind);
  // 全部僵尸种类均优先画对应 PNG 贴图，缺图时回退程序化造型
  const img = assetOf(scene, key);
  const jumpZ = kind === 'jumper' ? Math.max(0, num(sh.jumpZ, 0)) : 0;
  ctx.save();
  ctx.translate(sh.x, sh.y);
  // 跳跳僵尸滞空时地面留影，本体抬升并放大
  if (jumpZ > 0.01) {
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.beginPath(); ctx.ellipse(0, r * 0.65, r * (0.95 - jumpZ * 0.25), r * 0.28, 0, 0, Math.PI * 2); ctx.fill();
    ctx.translate(0, -jumpZ * 38 * s);
    ctx.scale(1 + jumpZ * 0.28, 1 + jumpZ * 0.28);
  }
  // 幽灵僵尸半透明虚化效果
  if (kind === 'ghost') {
    ctx.globalAlpha = sh.phased ? (0.24 + Math.sin(t * 20) * 0.06) : 0.80;
  }
  // Boss 二阶段狂暴火焰光环
  if (sh.boss && sh.enraged) {
    const auraCol = sh.bossId === 'lord' ? 'rgba(255,60,90,0.58)' : 'rgba(255,140,40,0.5)';
    ctx.strokeStyle = auraCol;
    ctx.lineWidth = (3 + Math.sin(t * 18) * 1.4) * s;
    ctx.beginPath(); ctx.arc(0, 0, r * (1.28 + Math.sin(t * 14) * 0.08), 0, Math.PI * 2); ctx.stroke();
  }
  if (img) {
    drawZombieSprite(ctx, scene, sh, img, r, ang, r * SPRITE_H[key]);
  } else {
    // 为矢量特殊僵尸补齐与贴图僵尸统一的柔和径向接触阴影，减少同屏风格割裂感
    const sr = r * 0.95;
    const zg = ctx.createRadialGradient(0, r * 0.72, sr * 0.1, 0, r * 0.72, sr);
    zg.addColorStop(0, 'rgba(6,4,12,0.44)');
    zg.addColorStop(0.65, 'rgba(6,4,12,0.16)');
    zg.addColorStop(1, 'rgba(6,4,12,0)');
    ctx.fillStyle = zg;
    ctx.beginPath(); ctx.ellipse(0, r * 0.72, sr, Math.max(2, r * 0.28), 0, 0, Math.PI * 2); ctx.fill();
    if (kind === 'ghost') {
      // 幽灵专属造型：灵体尾摆 + 冰青发光双眼
      const wob = Math.sin(t * 9 + num(sh.id, 0)) * r * 0.14;
      ctx.fillStyle = sh.hitFlash > 0 ? '#ffffff' : (sh.phased ? '#a8f8ff' : '#58d4f0');
      ctx.strokeStyle = '#14445c'; ctx.lineWidth = Math.max(1.4, r * 0.09);
      ctx.beginPath();
      ctx.arc(0, -r * 0.14, r * 0.82, Math.PI, 0);
      ctx.lineTo(r * 0.82, r * 0.78);
      ctx.lineTo(r * 0.36 + wob, r * 0.45);
      ctx.lineTo(0, r * 0.86);
      ctx.lineTo(-r * 0.36 + wob, r * 0.45);
      ctx.lineTo(-r * 0.82, r * 0.78);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.34)';
      ctx.beginPath(); ctx.ellipse(-r * 0.28, -r * 0.48, r * 0.28, r * 0.14, -0.45, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = sh.phased ? '#ffffff' : '#082032';
      ctx.beginPath(); ctx.arc(-r * 0.28, -r * 0.16, r * 0.18, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(r * 0.28, -r * 0.16, r * 0.18, 0, Math.PI * 2); ctx.fill();
    } else {
      drawZombie(ctx, scene, sh, s, r, st, ang);
      // 柔和头顶高光弧，向贴图 Q 版插画质感靠拢
      if (!(sh.hitFlash > 0)) {
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.beginPath(); ctx.ellipse(-r * 0.14, -r * 0.42, r * 0.26, r * 0.11, -0.4, 0, Math.PI * 2); ctx.fill();
      }
      if (kind === 'bomber') {
        // 胸口红灯爆裂芯
        const blink = sh.armed ? Math.sin(t * 36) > 0 : Math.sin(t * 6 + num(sh.id, 0)) > 0.2;
        ctx.fillStyle = blink ? '#fff2a6' : '#ff4d2e';
        ctx.beginPath(); ctx.arc(0, 0, r * 0.3, 0, Math.PI * 2); ctx.fill();
      } else if (kind === 'spitter') {
        // 两侧鼓起的毒绿颊囊
        ctx.fillStyle = '#b4ff6e';
        ctx.beginPath(); ctx.arc(-r * 0.26, r * 0.2, r * 0.16, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(r * 0.26, r * 0.2, r * 0.16, 0, Math.PI * 2); ctx.fill();
      } else if (kind === 'healer') {
        // 骨质面具纹路与翠绿法杖
        ctx.strokeStyle = '#6eff9a'; ctx.lineWidth = Math.max(2, r * 0.14);
        ctx.beginPath(); ctx.moveTo(r * 0.78, r * 0.55); ctx.lineTo(r * 0.78, -r * 0.95); ctx.stroke();
        ctx.fillStyle = '#b4ffd0';
        ctx.beginPath(); ctx.arc(r * 0.78, -r * 0.95, r * 0.24, 0, Math.PI * 2); ctx.fill();
      }
    }
  }
  ctx.globalAlpha = 1;

  // 盾牌僵尸：前方厚重防暴盾弧（仅在 sh.frontShield 为真时画出）
  if (kind === 'shielder' && sh.frontShield) {
    const face = num(sh.facing, ang);
    ctx.save();
    ctx.rotate(face);
    ctx.strokeStyle = '#182438'; ctx.lineWidth = Math.max(7, r * 0.42); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(0, 0, r * 1.12, -1.0, 1.0); ctx.stroke();
    ctx.strokeStyle = '#68d4ff'; ctx.lineWidth = Math.max(3.6, r * 0.22);
    ctx.beginPath(); ctx.arc(0, 0, r * 1.12, -0.96, 0.96); ctx.stroke();
    ctx.strokeStyle = '#ffe27a'; ctx.lineWidth = Math.max(1.8, r * 0.1);
    ctx.beginPath(); ctx.arc(0, 0, r * 1.18, -0.45, 0.45); ctx.stroke();
    ctx.restore();
  }

  // 四大主题 Boss 专属视觉叠加（保留贴图的同时一眼辨认）
  if (sh.boss && sh.bossId) {
    if (sh.bossId === 'tyrant') {
      ctx.fillStyle = '#5c4b44'; ctx.strokeStyle = '#1a100c'; ctx.lineWidth = 2 * s;
      for (const side of [-1, 1]) {
        ctx.beginPath(); ctx.arc(side * r * 0.92, -r * 0.15, r * 0.36, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
    } else if (sh.bossId === 'lich') {
      // 环绕冥骨护盾骷髅球
      const bones = Math.max(0, Math.floor(num(sh.boneShield, 0)));
      for (let i = 0; i < bones; i++) {
        const a = t * 2.4 + i * (Math.PI * 2 / Math.max(1, bones));
        const bx = Math.cos(a) * r * 1.38, by = Math.sin(a) * r * 1.18;
        ctx.fillStyle = '#e8d8ff'; ctx.strokeStyle = '#4c1f88'; ctx.lineWidth = 2 * s;
        ctx.beginPath(); ctx.arc(bx, by, 7.5 * s, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#6eff9a';
        ctx.beginPath(); ctx.arc(bx - 2 * s, by - 1 * s, 1.8 * s, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(bx + 2 * s, by - 1 * s, 1.8 * s, 0, Math.PI * 2); ctx.fill();
      }
    } else if (sh.bossId === 'matriarch' && !img) {
      for (const side of [-1, 1]) {
        ctx.fillStyle = '#8dff5e'; ctx.strokeStyle = '#1f5212'; ctx.lineWidth = 2 * s;
        ctx.beginPath(); ctx.arc(side * r * 0.85, r * 0.15, r * (0.28 + Math.sin(t * 7 + side) * 0.04), 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
    } else if (sh.bossId === 'lord' && !img) {
      ctx.fillStyle = 'rgba(200,28,58,0.82)'; ctx.strokeStyle = '#24050c'; ctx.lineWidth = 2 * s;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(side * r * 0.45, -r * 0.1);
        ctx.lineTo(side * r * 1.48, -r * 0.92);
        ctx.lineTo(side * r * 1.18, r * 0.18);
        ctx.closePath(); ctx.fill(); ctx.stroke();
      }
    }
  }
  // 冰霜减速 / 烈焰灼烧状态圈
  if (sh.slowTimer > 0) {
    ctx.strokeStyle = 'rgba(104,212,255,0.8)';
    ctx.lineWidth = 2.4 * s;
    ctx.beginPath(); ctx.arc(0, 0, r * 1.15, 0, Math.PI * 2); ctx.stroke();
  }
  if (sh.burnTimer > 0) {
    for (let i = 0; i < 3; i++) {
      const a = t * 5.2 + i * 2.1;
      ctx.fillStyle = i % 2 ? '#ff6e42' : '#ffe27a';
      ctx.beginPath(); ctx.arc(Math.cos(a) * r * 0.85, Math.sin(a) * r * 0.65 - r * 0.35, 3 * s, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
  // 头顶的位置：血条和铁锅层数的小盾牌都画在它上面
  const top = (img ? sh.y - r * SPRITE_H[key] / 2 : sh.y - r) - jumpZ * 38 * s;
  // 受伤普通/特殊僵尸 & 精英小头目：头顶血条与精英星标
  if (!sh.boss && num(sh.maxHp, 0) > 0 && (sh.elite || (num(sh.hp, 0) < sh.maxHp * 0.99 && num(sh.hp, 0) > 0))) {
    const bw = r * (sh.elite ? 1.9 : 1.5);
    const ratio = Math.max(0, Math.min(1, num(sh.hp, 0) / sh.maxHp));
    ctx.fillStyle = 'rgba(10,8,20,0.72)';
    roundRect(ctx, sh.x - bw / 2, top - 9 * s, bw, (sh.elite ? 4.8 : 3.6) * s, 2 * s); ctx.fill();
    ctx.fillStyle = sh.elite ? '#ffe27a' : kind === 'bomber' ? '#ffb03a' : kind === 'spitter' ? '#8dff5e' : kind === 'shielder' ? '#68d4ff' : kind === 'healer' ? '#6eff9a' : kind === 'ghost' ? '#7ce8ff' : '#ff6b5e';
    roundRect(ctx, sh.x - bw / 2, top - 9 * s, Math.max(1.5, bw * ratio), (sh.elite ? 4.8 : 3.6) * s, 2 * s); ctx.fill();
    if (sh.elite && sh.eliteName) {
      outlinedText(ctx, '★' + sh.eliteName, sh.x, top - 19 * s, 11 * s, '#ffe27a', { line: 2.5 * s });
    }
  }

  if (sh.boss) {
    // 即将召唤小僵尸时：外面一圈收缩的粉紫光环
    if (sh.summon != null && num(sh.summon, 1) < 0.9) {
      const k = Math.max(0, num(sh.summon, 0)) / 0.9;
      ctx.strokeStyle = 'rgba(255,140,220,' + (0.8 - 0.5 * k).toFixed(2) + ')';
      ctx.lineWidth = 3 * s;
      ctx.beginPath(); ctx.arc(sh.x, sh.y, r + 12 * s + 40 * s * k, 0, Math.PI * 2); ctx.stroke();
    }
    // 生命条
    const bw = r * 2.2;
    const maxHp = num(sh.maxHp, 0) > 0 ? sh.maxHp : Math.max(1, num(sh.hp, 1));
    const ratio = Math.max(0, Math.min(1, num(sh.hp, 0) / maxHp));
    ctx.fillStyle = 'rgba(10,8,20,0.7)';
    roundRect(ctx, sh.x - bw / 2, top - 14 * s, bw, 5 * s, 2.5 * s); ctx.fill();
    ctx.fillStyle = C.critRed;
    roundRect(ctx, sh.x - bw / 2, top - 14 * s, Math.max(1, bw * ratio), 5 * s, 2.5 * s); ctx.fill();
  }
  // 带甲壳的：头顶一排小盾牌，一个是一层壳，碎掉的变暗。画在钢板外面，不要贴着钢板边缘
  else if (num(sh.shell, 0) > 0 || num(sh.maxShell, 0) > 0) {
    const n = Math.max(1, Math.floor(num(sh.maxShell, 0) || num(sh.shell, 0)));
    const left = Math.max(0, Math.floor(num(sh.shell, 0)));
    const gw = 12 * s, gh = 7 * s, gap = 3 * s;
    const x0 = sh.x - (n * gw + (n - 1) * gap) / 2;
    const y = top - 26 * s;
    for (let i = 0; i < n; i++) {
      const x = x0 + i * (gw + gap);
      ctx.beginPath();
      ctx.moveTo(x + gw / 2, y);
      ctx.lineTo(x + gw, y + gh * 0.3);
      ctx.lineTo(x + gw * 0.78, y + gh * 0.85);
      ctx.lineTo(x + gw / 2, y + gh);
      ctx.lineTo(x + gw * 0.22, y + gh * 0.85);
      ctx.lineTo(x, y + gh * 0.3);
      ctx.closePath();
      ctx.fillStyle = i < left ? '#e8ecf2' : 'rgba(232,236,242,0.16)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(14,16,26,0.8)';
      ctx.lineWidth = 1.2 * s;
      ctx.stroke();
    }
  }
}

// 一只僵尸：身体和两只小短手朝前进方向（+x），头探在最前面。
// 头始终正着画——脸、乱发、铁锅、王冠才看得清；身体和手跟着速度方向转。
// 画在已经平移到弹幕中心的画布上，ang 是速度方向
function drawZombie(ctx, scene, sh, s, r, st, ang) {
  const t = num(scene.t, 0);
  const id = num(sh.id, 0);
  const flash = sh.hitFlash > 0;
  const skin = flash ? '#ffffff' : st.skin;
  const cloth = flash ? '#ffffff' : st.cloth;
  const dark = st.dark;
  const hr = r * st.headK;
  const hx = r * st.headX;
  const lw = Math.max(1.2, r * 0.09);
  const ph = t * 7 + id * 0.7;
  const sway = Math.sin(ph) * 0.16;              // 走起来左右摇摆
  const wave = Math.sin(ph * 1.3) * r * 0.06;    // 两只手一上一下地晃
  const layers = Math.max(0, Math.floor(num(sh.shell, 0)));

  ctx.save();
  ctx.rotate(sway);

  // 身体和手：转成前进方向朝 +x，拖在头的后面
  ctx.save();
  ctx.rotate(ang);
  // 披风（僵尸王）
  if (st.cape) drawCape(ctx, r, dark, lw, flash);
  // 身体：破衣服的深色圆角块，拖在头的后面（僵尸王的身体比头宽，是一副宽肩膀）
  const bw = r * (st.bodyK ? 1.0 : 0.95), bh = r * (st.bodyK || (st.simple ? 0.9 : 1.1));
  const bx = st.bodyK ? -r * 0.3 : -r * 0.525;
  ctx.save();
  ctx.translate(bx, 0);
  if (st.lean) ctx.rotate(st.lean);   // 狂奔僵尸身体前倾
  roundRect(ctx, -bw / 2, -bh / 2, bw, bh, r * 0.4);
  ctx.fillStyle = cloth; ctx.fill();
  ctx.strokeStyle = dark; ctx.lineWidth = lw; ctx.stroke();
  ctx.restore();
  // 两只小短手：朝前进方向伸着，从头两边探出来
  if (!st.simple) {
    const ay = r * (st.bodyK ? 0.62 : 0.45);
    ctx.lineCap = 'round';
    ctx.strokeStyle = dark; ctx.lineWidth = r * 0.32;
    ctx.beginPath();
    ctx.moveTo(-r * 0.12, -ay + wave); ctx.lineTo(r * 1.0, -ay * 0.88 - wave);
    ctx.moveTo(-r * 0.12, ay - wave); ctx.lineTo(r * 1.0, ay * 0.88 + wave);
    ctx.stroke();
    ctx.strokeStyle = skin; ctx.lineWidth = r * 0.18;
    ctx.beginPath();
    ctx.moveTo(-r * 0.12, -ay + wave); ctx.lineTo(r * 1.0, -ay * 0.88 - wave);
    ctx.moveTo(-r * 0.12, ay - wave); ctx.lineTo(r * 1.0, ay * 0.88 + wave);
    ctx.stroke();
  }
  ctx.restore();

  // 头：朝前进方向探出去，但始终正着画
  ctx.save();
  ctx.translate(Math.cos(ang) * hx, Math.sin(ang) * hx);
  ctx.fillStyle = skin;
  ctx.beginPath(); ctx.arc(0, 0, hr, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = dark; ctx.lineWidth = lw; ctx.stroke();
  // 脸
  drawFace(ctx, scene, sh, hr, st, dark, layers);
  // 头顶一撮乱发（扣着铁锅的时候被锅盖住，戴王冠的僵尸王也不画）
  if (!st.simple && layers === 0 && !st.crown) {
    ctx.strokeStyle = dark; ctx.lineWidth = Math.max(1.2, r * 0.09); ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-hr * 0.3, -hr * 0.9); ctx.lineTo(-hr * 0.5, -hr * 1.3);
    ctx.moveTo(0, -hr * 0.98); ctx.lineTo(hr * 0.08, -hr * 1.44);
    ctx.moveTo(hr * 0.3, -hr * 0.9); ctx.lineTo(hr * 0.54, -hr * 1.24);
    ctx.stroke();
  }
  // 红头带（狂奔僵尸）：横跨额头的一道红带，脑后飘着两根带子
  if (st.band) {
    ctx.lineCap = 'round';
    ctx.strokeStyle = flash ? '#ffffff' : '#d92b20';
    ctx.lineWidth = Math.max(2, hr * 0.3);
    ctx.beginPath(); ctx.arc(0, 0, hr * 0.8, -2.85, -0.29); ctx.stroke();
    ctx.lineWidth = Math.max(1.5, hr * 0.2);
    ctx.beginPath();
    ctx.moveTo(-hr * 0.78, -hr * 0.36); ctx.lineTo(-hr * 1.42, -hr * 0.7);
    ctx.moveTo(-hr * 0.8, -hr * 0.22); ctx.lineTo(-hr * 1.38, -hr * 0.06);
    ctx.stroke();
  }
  // 铁锅（带甲壳的）
  if (layers > 0) drawPot(ctx, hr, layers, dark, lw, flash);
  // 王冠（僵尸王）
  if (st.crown) drawCrown(ctx, hr, dark, lw);
  ctx.restore();

  // 最外层那一圈钢板：套在整只僵尸外面
  if (layers > 0) drawPlate(ctx, scene, r, layers, dark, s, flash);

  ctx.restore();
}

// 僵尸的脸：两只大小不一的白眼睛、一颗门牙。寄生僵尸身体里是两个深色的核。画在头的位置上
function drawFace(ctx, scene, sh, hr, st, dark, layers) {
  const t = num(scene.t, 0);
  if (st.cores) {
    // 两个深色的核，像两张并排的脸：一看就知道打爆会变成两只
    const wob = Math.sin(t * 6 + num(sh.id, 0)) * hr * 0.05;
    for (const side of [-1, 1]) {
      const cx = side * (hr * 0.46 - wob), cy = side * hr * 0.04, cr = hr * 0.37;
      ctx.fillStyle = 'rgba(46,12,74,0.92)';
      ctx.beginPath(); ctx.arc(cx, cy, cr, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = Math.max(0.8, hr * 0.07);
      ctx.stroke();
      // 每个核里一张脸：一只大眼、一只小眼、一颗牙
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(cx - cr * 0.34, cy - cr * 0.16, cr * 0.28, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(cx + cr * 0.34, cy - cr * 0.1, cr * 0.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(cx - cr * 0.12, cy + cr * 0.3, cr * 0.24, cr * 0.24);
    }
    return;
  }
  // 扣着铁锅的时候眼睛往下挪一点，别被锅沿挡住
  const ey = layers > 0 ? 0.02 : -0.12;
  const big = { x: -hr * 0.22, y: hr * ey, r: hr * 0.32 };
  const small = { x: hr * 0.34, y: hr * (ey + 0.08), r: hr * 0.21 };
  // 眼白：一只大一只小
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = dark; ctx.lineWidth = Math.max(0.8, hr * 0.08);
  ctx.beginPath(); ctx.arc(big.x, big.y, big.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.arc(small.x, small.y, small.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  // 眼珠
  ctx.fillStyle = dark;
  ctx.beginPath(); ctx.arc(big.x + big.r * 0.2, big.y + big.r * 0.1, big.r * 0.42, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(small.x + small.r * 0.2, small.y + small.r * 0.1, small.r * 0.45, 0, Math.PI * 2); ctx.fill();
  // 凶相：眉毛往中间压
  if (st.angry) {
    ctx.strokeStyle = dark; ctx.lineWidth = Math.max(1, hr * 0.12); ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(big.x - big.r * 0.95, big.y - big.r * 1.25); ctx.lineTo(big.x + big.r * 0.75, big.y - big.r * 0.75);
    ctx.moveTo(small.x + small.r * 1.0, small.y - small.r * 1.5); ctx.lineTo(small.x - small.r * 0.8, small.y - small.r * 0.85);
    ctx.stroke();
  }
  // 嘴：一条短线，下面挂一颗门牙
  ctx.strokeStyle = dark; ctx.lineWidth = Math.max(1, hr * 0.1); ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-hr * 0.3, hr * 0.48); ctx.lineTo(hr * 0.3, hr * 0.48);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-hr * 0.08, hr * 0.48, hr * 0.16, hr * 0.2);
}

// 僵尸王的披风：从肩膀往后展开，后摆是波浪边。画在身体所在的（转成前进方向的）画布上
function drawCape(ctx, r, dark, lw, flash) {
  ctx.beginPath();
  ctx.moveTo(r * 0.1, -r * 0.86);
  ctx.quadraticCurveTo(-r * 0.75, -r * 1.2, -r * 1.32, -r * 0.78);
  ctx.quadraticCurveTo(-r * 1.6, -r * 0.4, -r * 1.26, -r * 0.16);
  ctx.quadraticCurveTo(-r * 1.62, r * 0.14, -r * 1.32, r * 0.5);
  ctx.quadraticCurveTo(-r * 1.5, r * 0.9, -r * 1.1, r * 0.98);
  ctx.quadraticCurveTo(-r * 0.6, r * 1.16, r * 0.1, r * 0.86);
  ctx.closePath();
  ctx.fillStyle = flash ? '#ffffff' : '#4a2a7c';
  ctx.fill();
  ctx.strokeStyle = dark; ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.stroke();
  if (!flash) {
    // 披风上的两道褶
    ctx.strokeStyle = 'rgba(18,6,38,0.55)'; ctx.lineWidth = lw; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-r * 0.1, -r * 0.5); ctx.quadraticCurveTo(-r * 0.7, -r * 0.56, -r * 1.1, -r * 0.42);
    ctx.moveTo(-r * 0.1, r * 0.5); ctx.quadraticCurveTo(-r * 0.7, r * 0.56, -r * 1.05, r * 0.6);
    ctx.stroke();
  }
}

// 铁锅僵尸头上扣的铁锅：锅底朝上，顶上一颗把手，两侧各一只锅耳。层数越多锅越厚。画在头的位置上
function drawPot(ctx, hr, layers, dark, lw, flash) {
  const pr = hr * (1.08 + 0.05 * layers);
  const rimY = -hr * 0.36;
  const th = Math.asin(Math.max(-0.9, Math.min(0, rimY / pr)));
  const half = pr * Math.cos(th);
  ctx.beginPath();
  ctx.arc(0, 0, pr, Math.PI - th, Math.PI * 2 + th);
  ctx.closePath();
  ctx.fillStyle = flash ? '#ffffff' : '#5d646d';
  ctx.fill();
  ctx.strokeStyle = dark; ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.stroke();
  // 锅沿：一道亮边，层数越多越厚
  ctx.strokeStyle = flash ? '#ffffff' : '#9aa3ae';
  ctx.lineWidth = Math.max(1.2, hr * 0.1 * (1 + 0.5 * (layers - 1)));
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-half, rimY); ctx.lineTo(half, rimY);
  ctx.stroke();
  // 两侧的锅耳
  ctx.strokeStyle = dark; ctx.lineWidth = Math.max(2, hr * 0.24);
  ctx.beginPath();
  ctx.moveTo(-half, rimY); ctx.lineTo(-half - hr * 0.2, rimY - hr * 0.12);
  ctx.moveTo(half, rimY); ctx.lineTo(half + hr * 0.2, rimY - hr * 0.12);
  ctx.stroke();
  ctx.strokeStyle = flash ? '#ffffff' : '#7c8590'; ctx.lineWidth = Math.max(1, hr * 0.12);
  ctx.beginPath();
  ctx.moveTo(-half, rimY); ctx.lineTo(-half - hr * 0.2, rimY - hr * 0.12);
  ctx.moveTo(half, rimY); ctx.lineTo(half + hr * 0.2, rimY - hr * 0.12);
  ctx.stroke();
  // 锅底的把手
  ctx.fillStyle = flash ? '#ffffff' : '#3d424a';
  ctx.beginPath(); ctx.arc(0, -pr - hr * 0.1, Math.max(1.5, hr * 0.18), 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = dark; ctx.lineWidth = lw * 0.8; ctx.stroke();
  if (!flash) {
    ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = Math.max(1, hr * 0.08);
    ctx.beginPath(); ctx.arc(0, 0, pr * 0.72, -2.3, -1.5); ctx.stroke();
  }
}

// 最外层的钢板：一圈带铆钉的铁环，跟着时间慢慢转，看上去有分量
function drawPlate(ctx, scene, r, layers, dark, s, flash) {
  const rr = r * 1.22;
  const thick = (3.2 + layers * 1.4) * s;
  ctx.save();
  ctx.rotate(num(scene.t, 0) * 0.6);
  ctx.strokeStyle = dark; ctx.lineWidth = thick + 2 * s;
  ctx.beginPath(); ctx.arc(0, 0, rr, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = flash ? '#ffffff' : '#aeb7c3';
  ctx.lineWidth = thick;
  ctx.beginPath(); ctx.arc(0, 0, rr, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = flash ? '#ffffff' : '#3d424a';
  const n = 6 + layers * 2;
  for (let i = 0; i < n; i++) {
    const a = i * Math.PI * 2 / n;
    ctx.beginPath(); ctx.arc(Math.cos(a) * rr, Math.sin(a) * rr, Math.max(1, thick * 0.28), 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

// 僵尸王的金王冠：三根尖，冠沿一道金边，中间一颗红宝石。画在头的位置上
function drawCrown(ctx, hr, dark, lw) {
  const cw = hr * 0.6, ch = hr * 0.4, cy = -hr * 0.95;
  ctx.beginPath();
  ctx.moveTo(-cw, cy + ch);
  ctx.lineTo(-cw * 0.95, cy);
  ctx.lineTo(-cw * 0.4, cy + ch * 0.55);
  ctx.lineTo(0, cy - ch * 0.2);
  ctx.lineTo(cw * 0.4, cy + ch * 0.55);
  ctx.lineTo(cw * 0.95, cy);
  ctx.lineTo(cw, cy + ch);
  ctx.closePath();
  ctx.fillStyle = C.brassLight; ctx.fill();
  ctx.strokeStyle = dark; ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.stroke();
  ctx.fillStyle = C.brass;
  ctx.fillRect(-cw, cy + ch - hr * 0.15, cw * 2, hr * 0.15);
  ctx.fillStyle = C.critRed;
  ctx.beginPath(); ctx.arc(0, cy + ch * 0.42, Math.max(1, hr * 0.09), 0, Math.PI * 2); ctx.fill();
}

// 钱袋僵尸：一只抱着鼓鼓的钱袋的僵尸，外面一圈呼吸的金色光环，四颗小星星绕着转
function drawGoldShot(ctx, scene, sh, s, r) {
  const t = num(scene.t, 0);
  const pulse = 0.5 + Math.sin(t * 7) * 0.5;
  ctx.save();
  ctx.strokeStyle = 'rgba(255,226,122,' + (0.25 + 0.45 * pulse).toFixed(2) + ')';
  ctx.lineWidth = 2 * s;
  ctx.beginPath(); ctx.arc(sh.x, sh.y, r * (1.5 + 0.3 * pulse), 0, Math.PI * 2); ctx.stroke();
  ctx.restore();

  const img = assetOf(scene, 'zombie_bag');
  if (img) {
    const ang = Math.atan2(num(sh.vy, 0), num(sh.vx, 0));
    ctx.save();
    ctx.translate(sh.x, sh.y);
    drawZombieSprite(ctx, scene, sh, img, r, ang, r * SPRITE_H.zombie_bag);
    ctx.restore();
  } else {
    drawGoldZombie(ctx, scene, sh, s, r);
  }

  for (let i = 0; i < 4; i++) {
    const a = t * 2.4 + i * Math.PI / 2;
    const k = 0.5 + 0.5 * Math.sin(t * 5 + i * 1.7);
    ctx.fillStyle = 'rgba(255,250,220,' + (0.35 + 0.6 * k).toFixed(2) + ')';
    ctx.beginPath(); ctx.arc(sh.x + Math.cos(a) * r * 1.9, sh.y + Math.sin(a) * r * 1.9, (1.2 + 1.4 * k) * s, 0, Math.PI * 2); ctx.fill();
  }
}

// 钱袋僵尸的程序化画法：站着抱一只钱袋
function drawGoldZombie(ctx, scene, sh, s, r) {
  const t = num(scene.t, 0);
  const flash = sh.hitFlash > 0;
  const skin = flash ? '#ffffff' : '#a9c08f';
  const dark = '#1b2615';
  const lw = Math.max(1.2, r * 0.09);
  const sway = Math.sin(t * 7 + num(sh.id, 0) * 0.7) * 0.14;
  const hr = r * 0.5, hy = -r * 0.42;
  ctx.save();
  ctx.translate(sh.x, sh.y);
  if (flash) ctx.scale(1.12, 1.12);
  ctx.rotate(sway);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  // 身体
  roundRect(ctx, -r * 0.56, -r * 0.16, r * 1.12, r * 0.95, r * 0.3);
  ctx.fillStyle = flash ? '#ffffff' : '#4b4356'; ctx.fill();
  ctx.strokeStyle = dark; ctx.lineWidth = lw; ctx.stroke();
  // 头
  ctx.fillStyle = skin;
  ctx.beginPath(); ctx.arc(0, hy, hr, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = dark; ctx.lineWidth = lw; ctx.stroke();
  // 脸：两只大小不一的白眼睛、一颗门牙
  ctx.fillStyle = '#ffffff'; ctx.lineWidth = Math.max(0.8, hr * 0.09);
  ctx.beginPath(); ctx.arc(-hr * 0.26, hy - hr * 0.14, hr * 0.32, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.arc(hr * 0.3, hy - hr * 0.06, hr * 0.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = dark;
  ctx.beginPath(); ctx.arc(-hr * 0.2, hy - hr * 0.12, hr * 0.13, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(hr * 0.34, hy - hr * 0.05, hr * 0.09, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = dark; ctx.lineWidth = Math.max(1, hr * 0.11);
  ctx.beginPath(); ctx.moveTo(-hr * 0.3, hy + hr * 0.42); ctx.lineTo(hr * 0.3, hy + hr * 0.42); ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-hr * 0.08, hy + hr * 0.42, hr * 0.16, hr * 0.2);
  // 钱袋
  drawMoneyBag(ctx, 0, r * 0.46, r * 0.72, dark, lw, flash);
  // 抱着钱袋的两只小短手
  ctx.strokeStyle = dark; ctx.lineWidth = r * 0.32;
  ctx.beginPath();
  ctx.moveTo(-r * 0.72, r * 0.1); ctx.lineTo(-r * 0.36, r * 0.5);
  ctx.moveTo(r * 0.72, r * 0.1); ctx.lineTo(r * 0.36, r * 0.5);
  ctx.stroke();
  ctx.strokeStyle = skin; ctx.lineWidth = r * 0.17;
  ctx.beginPath();
  ctx.moveTo(-r * 0.72, r * 0.1); ctx.lineTo(-r * 0.36, r * 0.5);
  ctx.moveTo(r * 0.72, r * 0.1); ctx.lineTo(r * 0.36, r * 0.5);
  ctx.stroke();
  ctx.restore();
}

// 钱袋：袋口扎着，下面鼓鼓的，袋子上一个「¥」
function drawMoneyBag(ctx, x, y, u, dark, lw, flash) {
  ctx.beginPath();
  ctx.moveTo(x - u * 0.3, y - u * 0.6);
  ctx.quadraticCurveTo(x - u * 1.02, y - u * 0.08, x - u * 0.66, y + u * 0.58);
  ctx.quadraticCurveTo(x, y + u * 1.0, x + u * 0.66, y + u * 0.58);
  ctx.quadraticCurveTo(x + u * 1.02, y - u * 0.08, x + u * 0.3, y - u * 0.6);
  ctx.closePath();
  ctx.fillStyle = flash ? '#ffffff' : '#e2b055';
  ctx.fill();
  ctx.strokeStyle = dark; ctx.lineWidth = lw; ctx.stroke();
  // 扎袋口的绳子
  ctx.strokeStyle = dark; ctx.lineWidth = Math.max(1, lw * 0.9); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x - u * 0.32, y - u * 0.6); ctx.lineTo(x + u * 0.32, y - u * 0.6); ctx.stroke();
  // 袋子上的「¥」：两撇一竖加两横
  const cy = y + u * 0.2, v = u * 0.52;
  ctx.strokeStyle = flash ? dark : '#5a3008';
  ctx.lineWidth = Math.max(1.2, u * 0.17);
  ctx.beginPath();
  ctx.moveTo(x - v * 0.62, cy - v * 0.85); ctx.lineTo(x, cy - v * 0.05); ctx.lineTo(x + v * 0.62, cy - v * 0.85);
  ctx.moveTo(x, cy - v * 0.05); ctx.lineTo(x, cy + v * 0.9);
  ctx.moveTo(x - v * 0.62, cy + v * 0.14); ctx.lineTo(x + v * 0.62, cy + v * 0.14);
  ctx.moveTo(x - v * 0.62, cy + v * 0.5); ctx.lineTo(x + v * 0.62, cy + v * 0.5);
  ctx.stroke();
}

// 链条与链锤：按最近十几帧的真实位置画拖尾，甩得越快拖尾越长越亮
function drawChain(ctx, scene) {
  const app = scene.app;
  const g = scene.game;
  const c = g.core;
  const p = g.pivot;
  const s = playScale(app);
  const t = num(scene.t, 0);
  const sp = g.coreSpeed || 0;
  const hot = Math.min(1, sp / SWING.launchRef);
  const od = g.overdrive > 0;

  // 拖尾：一条经过所有记录点的平滑曲线，从链锤往回越来越细、越来越透明。
  // 用中点二次贝塞尔把折线抹圆，再叠三层颜色：外层橙红光晕、中层金黄、内层白热的芯。
  // 拖尾：先画两个锤头的，再画链条和锤头
  const effInfo = BALL_EFFECT_INFO[g.effect || 'none'] || BALL_EFFECT_INFO.none;
  drawTrail(ctx, c, scene.trail, g.coreSize, od, t, effInfo.color);
  const h2 = g.core2 || null;
  if (h2) drawTrail(ctx, h2, scene.trail2, g.coreSize * 0.8, od, t, effInfo.color);

  // 链锤皮肤：装备了哪种链锤就用哪种外观，没有对应皮肤时用默认的那张（不再用带黑粗边的 fx_flame 贴图）
  const hammer = assetOf(scene, 'hammer_' + (scene.ball || 'amber')) || assetOf(scene, 'hammer');
  // 链条与锤头的地面投影（偏移到右下方，营造真实悬空重量感）
  drawChainShadow(ctx, p.x, p.y, c.x, c.y, g.coreSize, s);
  drawLinks(ctx, p.x, p.y, c.x, c.y, s, hot);
  drawHammer(ctx, c, p.x, p.y, hammer, g.coreSize, s, t, od, hot, g.whipTimer > 0, effInfo.color, g.effect);
  // 双锤：第二个锤头拴在第一个锤头后面
  if (h2) {
    drawChainShadow(ctx, c.x, c.y, h2.x, h2.y, g.coreSize * 0.9, s);
    drawLinks(ctx, c.x, c.y, h2.x, h2.y, s, Math.min(1, (g.core2Speed || 0) / SWING.launchRef));
    drawHammer(ctx, h2, c.x, c.y, hammer, g.coreSize * 0.92, s, t, od, Math.min(1, (g.core2Speed || 0) / SWING.launchRef), false, effInfo.color, g.effect);
  }
}

// 链条与锤头的柔和地面阴影：让武器明显浮在地面上方
function drawChainShadow(ctx, ax, ay, bx, by, r, s) {
  const ox = 6 * s, oy = 11 * s;
  ctx.save();
  ctx.strokeStyle = 'rgba(0,0,0,0.22)';
  ctx.lineWidth = 4.2 * s;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(ax + ox, ay + oy); ctx.lineTo(bx + ox, by + oy); ctx.stroke();
  const sg = ctx.createRadialGradient(bx + ox, by + oy, r * 0.1, bx + ox, by + oy, r * 1.15);
  sg.addColorStop(0, 'rgba(0,0,0,0.34)');
  sg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sg;
  ctx.beginPath(); ctx.ellipse(bx + ox, by + oy, r * 1.15, r * 0.72, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// 拖尾：一条经过所有记录点的平滑曲线，从链锤往回越来越细、越来越透明。
// 用中点二次贝塞尔把折线抹圆，再叠三层颜色：外层橙红光晕、中层金黄、内层白热的芯。
// head 是锤头的当前位置，trail 是它最近十几帧的位置（从旧到新）
function drawTrail(ctx, head, trail, base, od, t, effectColor) {
  if (!trail || trail.length <= 2) return;
  // 过滤静止时堆叠在原地的点，避免急停或慢速挥动时拖尾鼓成色块
  const pts = [head];
  for (let i = trail.length - 1; i >= 0; i--) {
    const prev = pts[pts.length - 1];
    if (Math.hypot(trail[i].x - prev.x, trail[i].y - prev.y) >= 1.5) pts.push(trail[i]);
  }
  if (pts.length <= 2) return;
  // 按离链锤的距离决定每一节的粗细与透明度
  const lens = [0];
  for (let i = 1; i < pts.length; i++) lens.push(lens[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  const total = lens[lens.length - 1] || 1;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // 先用不过冲的中点二次贝塞尔把折线抹圆，再用圆头渐变线分段绘制：
  // 彻底消除 180° 急转/甩鞭换向时手工四边形法线翻转产生的三角尖角与折痕
  const curve = [];
  const SUB = 4;
  const kAt = i => 1 - lens[i] / total;   // 1 在链锤处，0 在尾尖
  const push = (x, y, k) => curve.push({ x, y, k });
  push(pts[0].x, pts[0].y, kAt(0));
  for (let i = 1; i < pts.length - 1; i++) {
    const p0 = pts[i - 1], p1 = pts[i], p2 = pts[i + 1];
    const ax = (p0.x + p1.x) / 2, ay = (p0.y + p1.y) / 2, bx = (p1.x + p2.x) / 2, by = (p1.y + p2.y) / 2;
    const ka = (kAt(i - 1) + kAt(i)) / 2, kb = (kAt(i) + kAt(i + 1)) / 2;
    for (let j = 0; j < SUB; j++) {
      const tt = (j + 1) / SUB, u = 1 - tt;
      const k = ka * (1 - tt) + kb * tt;
      push(u * u * ax + 2 * u * tt * p1.x + tt * tt * bx, u * u * ay + 2 * u * tt * p1.y + tt * tt * by, k);
    }
  }
  const last = pts.length - 1;
  push(pts[last].x, pts[last].y, kAt(last));
  // 按从尾到头顺序画圆头线段：急转弯处无缝圆角衔接，不会出现接缝亮斑或三角折刺
  const ribbon = (width, color, flame) => {
    for (let i = curve.length - 1; i > 0; i--) {
      const a = curve[i], b = curve[i - 1];
      const km = (a.k + b.k) / 2;
      if (km <= 0.03) continue;
      const wob = flame ? 1 + 0.16 * Math.sin(t * 26 + i * 0.9) : 1;
      const w = Math.max(1, width * km * wob);
      ctx.strokeStyle = color(km);
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  };
  // 轻微降低圆头分段叠加的不透明度，保证尾迹柔顺且不发灰过曝
  if (od) {
    // 暴走时整条拖尾变成鲜红的火焰：外层深红、中层橙红、内层亮黄
    ribbon(base * 3.5, k => 'rgba(186,24,14,' + (0.28 * k * k).toFixed(3) + ')', true);
    ribbon(base * 2.1, k => 'rgba(255,82,24,' + (0.48 * k * k).toFixed(3) + ')', true);
    ribbon(base * 1.0, k => 'rgba(255,236,130,' + (0.72 * k * k * k).toFixed(3) + ')', true);
  } else {
    const rgb = hexToRgb(effectColor);
    ribbon(base * 3.2, k => 'rgba(' + Math.round(rgb[0] * 0.72) + ',' + Math.round(rgb[1] * 0.55) + ',' + Math.round(rgb[2] * 0.55) + ',' + (0.18 * k * k).toFixed(3) + ')');
    ribbon(base * 2.0, k => 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + (0.40 * k * k).toFixed(3) + ')');
    ribbon(base * 0.95, k => 'rgba(255,248,226,' + (0.68 * k * k * k).toFixed(3) + ')');
  }
  ctx.restore();
}

// 一段链条：带金属高光与高速反光
function drawLinks(ctx, ax, ay, bx, by, s, hot) {
  const dx = bx - ax, dy = by - ay;
  const d = Math.hypot(dx, dy) || 1;
  const links = Math.max(4, Math.round(d / (12 * s)));
  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(Math.atan2(dy, dx));
  for (let i = 1; i < links; i++) {
    const x = d * i / links;
    ctx.beginPath();
    if (i % 2) ctx.ellipse(x, 0, 6.6 * s, 3.5 * s, 0, 0, Math.PI * 2);
    else ctx.ellipse(x, 0, 3.5 * s, 6.6 * s, 0, 0, Math.PI * 2);
    ctx.strokeStyle = '#0d1016'; ctx.lineWidth = 3.8 * s; ctx.stroke();
    ctx.strokeStyle = (hot || 0) > 0.65 ? '#8f98a6' : '#646d7a'; ctx.lineWidth = 2.0 * s; ctx.stroke();
    ctx.strokeStyle = 'rgba(235,242,255,0.45)'; ctx.lineWidth = 0.8 * s; ctx.stroke();
  }
  ctx.restore();
}

// 一个锤头。(fromX, fromY) 是这条链的另一端：贴图跟着链条的方向转，锤头朝着链条绷出去的方向。
// 元素链锤在高速时叠加元素色的辉光，暴走时是程序化画的等离子火弧
function drawHammer(ctx, c, fromX, fromY, hammer, r, s, t, od, hot, whip, effColor, effect) {
  ctx.save();
  const plain = !effect || effect === 'none';
  if (plain) {
    // 最初的那把锤：甩得快时外层发一圈柔光。光晕跟着速度淡入淡出，锤头的轮廓始终清楚
    if (hot > 0.15) {
      ctx.globalAlpha = hot * 0.55;
      const gr = r * (2.2 + hot);
      const glow = ctx.createRadialGradient(c.x, c.y, r * 0.6, c.x, c.y, gr);
      glow.addColorStop(0, od ? 'rgba(255,214,180,0.9)' : 'rgba(255,240,180,0.9)');
      glow.addColorStop(1, od ? 'rgba(255,50,20,0)' : 'rgba(255,140,60,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(c.x, c.y, gr, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
  } else if (hot > 0.12 || od || effect === 'void' || effect === 'reaper') {
    // 元素链锤：融入元素色的辉光
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const rgb = hexToRgb(od ? '#ff5a2e' : (effColor || '#ffb03a'));
    const gr = r * (2.2 + hot * 1.1 + (od ? 0.5 : 0));
    const glow = ctx.createRadialGradient(c.x, c.y, r * 0.4, c.x, c.y, gr);
    glow.addColorStop(0, 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + (0.48 + (od ? 0.2 : hot * 0.2)).toFixed(2) + ')');
    glow.addColorStop(1, 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(c.x, c.y, gr, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  if (hammer) {
    // 若为黑洞锤/血月镰锤，在贴图外围叠一圈动态引力/血月光弧
    if (effect === 'void') {
      ctx.save(); ctx.translate(c.x, c.y);
      ctx.strokeStyle = 'rgba(180,136,255,0.75)'; ctx.lineWidth = 2.2 * s;
      for (let i = 0; i < 2; i++) { const a0 = t * 4.5 + i * Math.PI; ctx.beginPath(); ctx.arc(0, 0, r * 1.46, a0, a0 + 1.65); ctx.stroke(); }
      ctx.restore();
    } else if (effect === 'reaper') {
      ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(t * 2.2);
      ctx.strokeStyle = 'rgba(255,77,109,0.78)'; ctx.lineWidth = 3.0 * s; ctx.lineCap = 'round';
      for (let i = 0; i < 2; i++) { const a0 = i * Math.PI; ctx.beginPath(); ctx.arc(0, 0, r * 1.5, a0, a0 + 1.35); ctx.stroke(); }
      ctx.restore();
    }
    const maxD = effect === 'reaper' ? r * 3.1 : r * 2.7;
    const hw = hammer.width || 1, hh = hammer.height || 1;
    const k = maxD / Math.max(hw, hh);
    const dw = hw * k, dh = hh * k;
    // 贴图跟着链条的方向转（从支点指向锤头）。这是「锤子拴在链子上甩」的全部视觉依据：
    // 手指一带、链条一甩，锤头的朝向立刻跟着变，链子绷没绷、往哪边绷一眼就能看出来。
    // 中间有一版把它改成了「脸始终朝上，只随横向速度倾斜」：物理一点没动，
    // 但锤头看上去只是一张贴着拖尾平移的图，玩起来就是「没有弹簧感了」。
    // 血月镰锤是横着的双月刃：长轴横在链条上（像链子末端横着一把镰），其余锤头的长轴顺着链条
    const along = effect === 'reaper' ? Math.PI / 2 : 0;
    // 甩得越快，顺着链条方向拉得越长一点（最多 8%）：像被离心力往外拽
    const stretch = 1 + hot * 0.08;
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(Math.atan2(c.y - fromY, c.x - fromX) + along);
    if (along) ctx.scale(1 / Math.sqrt(stretch), stretch); else ctx.scale(stretch, 1 / Math.sqrt(stretch));
    ctx.drawImage(hammer, -dw / 2, -dh / 2, dw, dh);
    ctx.restore();
  } else if (effect === 'void') {
    // 黑洞锤兜底漩涡球芯 + 吸积光环
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.strokeStyle = 'rgba(180,136,255,0.75)'; ctx.lineWidth = 2.4 * s;
    for (let i = 0; i < 2; i++) {
      const a0 = t * 4.5 + i * Math.PI;
      ctx.beginPath(); ctx.arc(0, 0, r * 1.38, a0, a0 + 1.8); ctx.stroke();
    }
    const vg = ctx.createRadialGradient(-r * 0.2, -r * 0.2, r * 0.1, 0, 0, r * 1.05);
    vg.addColorStop(0, '#140826'); vg.addColorStop(0.7, '#4d2298'); vg.addColorStop(1, '#c89bff');
    ctx.fillStyle = vg;
    ctx.beginPath(); ctx.arc(0, 0, r * 1.05, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#efe2ff'; ctx.lineWidth = 1.6 * s; ctx.stroke();
    ctx.restore();
  } else if (effect === 'reaper') {
    // 血月镰锤兜底猩红双弯刃刺球
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(t * 2.2);
    ctx.strokeStyle = '#ff4d6d'; ctx.lineWidth = 4.2 * s; ctx.lineCap = 'round';
    for (let i = 0; i < 2; i++) {
      const a0 = i * Math.PI;
      ctx.beginPath(); ctx.arc(0, 0, r * 1.28, a0, a0 + 1.55); ctx.stroke();
    }
    const rg = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r);
    rg.addColorStop(0, '#ffd8de'); rg.addColorStop(0.45, '#ff3a5e'); rg.addColorStop(1, '#4a0818');
    ctx.fillStyle = rg;
    ctx.beginPath(); ctx.arc(0, 0, r * 0.98, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#20040c'; ctx.lineWidth = 2 * s; ctx.stroke();
    ctx.restore();
  } else {
    drawHammerBall(ctx, c, r);
  }
  // 暴走：旋转的三弧等离子烈焰环（lighter 叠加，无黑边贴图感）
  if (od) {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const a0 = t * 5.2 + i * (Math.PI * 2 / 3);
      ctx.strokeStyle = i % 2 ? 'rgba(255,220,100,0.82)' : 'rgba(255,78,34,0.86)';
      ctx.lineWidth = (4.2 - i * 0.6) * s;
      ctx.beginPath(); ctx.arc(0, 0, r * (1.42 + Math.sin(t * 16 + i) * 0.12), a0, a0 + 1.35); ctx.stroke();
    }
    ctx.restore();
  }
  // 甩鞭蓄势：锐利白金脉冲环
  if (whip) {
    const wk = 0.5 + Math.sin(t * 28) * 0.5;
    ctx.strokeStyle = 'rgba(255,248,180,' + (0.65 + 0.35 * wk).toFixed(2) + ')';
    ctx.lineWidth = 2.6 * s;
    ctx.beginPath(); ctx.arc(c.x, c.y, r * (1.42 + 0.24 * wk), 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
}

// ---- 新武器绘制：青霄飞剑 / 回旋战刃 / 星环圣刃 ----
function drawAltWeapon(ctx, scene) {
  const g = scene.game;
  const s = playScale(scene.app);
  const t = num(scene.t, 0);
  const od = g.overdrive > 0;
  if (g.weaponType === 'sword') drawSwordWeapon(ctx, scene, g, s, t, od);
  else if (g.weaponType === 'boomerang') drawBoomerangWeapon(ctx, scene, g, s, t, od);
  else if (g.weaponType === 'orbit') drawOrbitWeapon(ctx, scene, g, s, t, od);
  else if (g.weaponType === 'beam') drawBeamWeapon(ctx, scene, g, s, t, od);
  else if (g.weaponType === 'drone') drawDroneWeapon(ctx, scene, g, s, t, od);
  else if (g.weaponType === 'mine') drawMineWeapon(ctx, scene, g, s, t, od);
}

function drawSpriteWeapon(ctx, img, x, y, ang, size, spinOffset) {
  const hw = img.width || 1, hh = img.height || 1;
  const k = size / Math.max(hw, hh);
  const dw = hw * k, dh = hh * k;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang + (spinOffset || 0));
  ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
  ctx.restore();
}

function drawSwordBlade(ctx, x, y, ang, len, col, glow, od) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  // 灵气发光晕
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const rg = ctx.createRadialGradient(len * 0.1, 0, len * 0.08, len * 0.1, 0, len * 0.9);
  rg.addColorStop(0, od ? 'rgba(255,220,110,0.85)' : glow);
  rg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = rg;
  ctx.beginPath(); ctx.arc(len * 0.1, 0, len * 0.9, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  // 剑身（修长双刃晶体飞剑）
  const bladeCol = od ? '#ff7c3a' : col;
  ctx.fillStyle = bladeCol;
  ctx.strokeStyle = '#0e192a';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(len * 0.85, 0);
  ctx.lineTo(-len * 0.18, -len * 0.19);
  ctx.lineTo(-len * 0.34, 0);
  ctx.lineTo(-len * 0.18, len * 0.19);
  ctx.closePath();
  ctx.fill(); ctx.stroke();
  // 白亮剑脊高光
  ctx.strokeStyle = '#f8ffff';
  ctx.lineWidth = Math.max(1.2, len * 0.07);
  ctx.beginPath(); ctx.moveTo(-len * 0.24, 0); ctx.lineTo(len * 0.72, 0); ctx.stroke();
  // 金色护手与剑柄
  ctx.fillStyle = '#ffe27a';
  roundRect(ctx, -len * 0.32, -len * 0.26, len * 0.12, len * 0.52, 2); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = '#40260a'; ctx.lineWidth = Math.max(2, len * 0.11); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-len * 0.33, 0); ctx.lineTo(-len * 0.62, 0); ctx.stroke();
  ctx.fillStyle = '#68f2e8';
  ctx.beginPath(); ctx.arc(-len * 0.66, 0, Math.max(2, len * 0.09), 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawSwordWeapon(ctx, scene, g, s, t, od) {
  const img = assetOf(scene, 'weapon_sword');
  // 环绕待命飞剑
  for (let i = 0; i < (g.orbitBlades || []).length; i++) {
    const b = g.orbitBlades[i];
    const bob = Math.sin(t * 5 + i * 1.4) * 2.5 * s;
    const len = 26 * s * Math.min(1.5, g.projScale || 1);
    if (img) drawSpriteWeapon(ctx, img, b.x, b.y + bob, b.a, len * 1.15, Math.PI / 4);
    else drawSwordBlade(ctx, b.x, b.y + bob, b.a, 18 * s * Math.min(1.5, g.projScale || 1), '#7ef9f0', 'rgba(88,242,230,0.45)', od);
  }
  // 飞射中的飞剑与剑气拖尾（手动绝杀剑更大更亮带金青双重辉光）
  for (const p of (g.projectiles || [])) {
    if (p.trail && p.trail.length > 2) {
      drawTrail(ctx, p, p.trail, (p.r || 13) * (p.empowered ? 0.72 : 0.45), od, t, p.empowered ? '#8efff6' : '#58a8c0');
    }
    const len = (p.empowered ? 31 : 21) * s * Math.min(1.6, g.projScale || 1);
    if (p.state === 'spin') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = od ? 'rgba(255,214,96,0.85)' : p.empowered ? 'rgba(255,226,122,0.92)' : 'rgba(104,242,232,0.6)';
      ctx.lineWidth = (p.empowered ? 4 : 2.2) * s;
      ctx.beginPath(); ctx.arc(p.x, p.y, len * 0.96, p.ang, p.ang + Math.PI * 1.45); ctx.stroke();
      ctx.restore();
    }
    if (img) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const rg = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, len * (p.empowered ? 1.15 : 0.75));
      rg.addColorStop(0, od || p.empowered ? 'rgba(255,228,136,0.62)' : 'rgba(104,242,232,0.28)');
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rg;
      ctx.beginPath(); ctx.arc(p.x, p.y, len * (p.empowered ? 1.15 : 0.75), 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      drawSpriteWeapon(ctx, img, p.x, p.y, p.ang, len * 1.72, Math.PI / 4);
    } else {
      drawSwordBlade(ctx, p.x, p.y, p.ang, len, p.empowered ? '#a8fff8' : '#78b8c8', p.empowered ? 'rgba(104,242,232,0.78)' : 'rgba(104,242,232,0.3)', od);
    }
  }
}

function drawGlaiveBlade(ctx, x, y, spin, r, od) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(spin);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const rg = ctx.createRadialGradient(0, 0, r * 0.15, 0, 0, r * 1.45);
  rg.addColorStop(0, od ? 'rgba(255,96,38,0.65)' : 'rgba(255,217,102,0.52)');
  rg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = rg;
  ctx.beginPath(); ctx.arc(0, 0, r * 1.45, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  // 三弧弯月回旋战刃
  for (let i = 0; i < 3; i++) {
    ctx.save();
    ctx.rotate(i * (Math.PI * 2 / 3));
    ctx.fillStyle = od ? '#ff7c3a' : '#ffe27a';
    ctx.strokeStyle = '#2c1808'; ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.25);
    ctx.quadraticCurveTo(r * 0.92, -r * 0.72, r * 1.08, r * 0.28);
    ctx.quadraticCurveTo(r * 0.52, -r * 0.08, 0, r * 0.18);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(0, 0, r * 0.28, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#4f2c08'; ctx.lineWidth = 1.8; ctx.stroke();
  ctx.restore();
}

function drawBoomerangWeapon(ctx, scene, g, s, t, od) {
  const img = assetOf(scene, 'weapon_glaive');
  const ready = Math.max(0, (g.boomerangMax || 1) - (g.projectiles || []).length);
  if (ready > 0) {
    const a = t * 2.2;
    for (let i = 0; i < ready; i++) {
      const ang = a + i * (Math.PI * 2 / ready);
      const rx = g.pivot.x + Math.cos(ang) * 32 * s, ry = g.pivot.y + Math.sin(ang) * 32 * s;
      if (img) drawSpriteWeapon(ctx, img, rx, ry, t * 8, 28 * s, 0);
      else drawGlaiveBlade(ctx, rx, ry, t * 8, 12 * s, od);
    }
  }
  for (const b of (g.projectiles || [])) {
    if (b.trail && b.trail.length > 2) {
      drawTrail(ctx, b, b.trail, (b.r || 22) * 0.65, od, t, '#ffd966');
    }
    if (b.state === 'hover' && b.vortex) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = 'rgba(216,191,255,0.68)';
      ctx.lineWidth = 2.6 * s;
      for (let k = 0; k < 3; k++) {
        const a0 = t * 9 + k * (Math.PI * 2 / 3);
        ctx.beginPath(); ctx.arc(b.x, b.y, (36 + k * 20) * s, a0, a0 + 1.5); ctx.stroke();
      }
      ctx.restore();
    }
    if (img) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const rg = ctx.createRadialGradient(b.x, b.y, 2, b.x, b.y, b.r * 1.45);
      rg.addColorStop(0, od ? 'rgba(255,96,38,0.5)' : 'rgba(255,217,102,0.42)');
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rg;
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r * 1.45, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      drawSpriteWeapon(ctx, img, b.x, b.y, b.spin, b.r * 2.55, 0);
    } else {
      drawGlaiveBlade(ctx, b.x, b.y, b.spin, b.r * 0.96, od);
    }
  }
}

function drawOrbitWeapon(ctx, scene, g, s, t, od) {
  const img = assetOf(scene, 'weapon_orbit');
  const blades = g.orbitBlades || [];
  // ★3 觉醒滞留雷暴残环
  for (const rg of (g.orbitRings || [])) {
    const a = Math.max(0, rg.life / Math.max(0.01, rg.maxLife));
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = a * 0.85;
    ctx.strokeStyle = '#68d4ff';
    ctx.lineWidth = 4 * s;
    ctx.beginPath(); ctx.arc(rg.x, rg.y, rg.r, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.6 * s;
    ctx.setLineDash([10 * s, 8 * s]); ctx.lineDashOffset = -t * 80;
    ctx.beginPath(); ctx.arc(rg.x, rg.y, rg.r * 0.96, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
  if (blades.length) {
    ctx.save();
    ctx.strokeStyle = od ? 'rgba(255,140,60,0.45)' : 'rgba(120,216,255,0.34)';
    ctx.lineWidth = (g.orbitExpand > 0.2 ? 3.5 : 1.5) * s;
    ctx.setLineDash([8 * s, 6 * s]); ctx.lineDashOffset = -t * 40;
    ctx.beginPath(); ctx.arc(g.pivot.x, g.pivot.y, blades[0].rad || 80 * s, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
    for (const b of blades) {
      if (img) drawSpriteWeapon(ctx, img, b.x, b.y, b.a, b.r * 2.5, 0);
      else drawSwordBlade(ctx, b.x, b.y, b.a, b.r * 1.45, '#8ee8ff', 'rgba(110,200,255,0.58)', od);
    }
  }
}

function drawBeamWeapon(ctx, scene, g, s, t, od) {
  const img = assetOf(scene, 'weapon_staff');
  const p = g.pivot;
  const aim = scene.altTouch
    ? Math.atan2((g.view.top + scene.altTouch.y / g.zoom) - p.y, (g.view.left + scene.altTouch.x / g.zoom) - p.x)
    : (g.beams && g.beams.length ? Math.atan2(g.beams[0].y2 - g.beams[0].y1, g.beams[0].x2 - g.beams[0].x1) : -Math.PI / 2);
  // 浮在主角侧前方的苍穹雷杖
  const sx = p.x + Math.cos(aim) * 26 * s, sy = p.y + Math.sin(aim) * 26 * s;
  if (img) {
    drawSpriteWeapon(ctx, img, sx, sy, aim, 38 * s, Math.PI / 4);
  } else {
    ctx.save(); ctx.translate(sx, sy); ctx.rotate(aim);
    ctx.strokeStyle = '#9c6626'; ctx.lineWidth = 4 * s; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-14 * s, 0); ctx.lineTo(10 * s, 0); ctx.stroke();
    ctx.fillStyle = od ? '#ff9e4a' : '#64d8ff';
    ctx.beginPath(); ctx.arc(12 * s, 0, 6.5 * s, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  // 高压穿透雷光束（三层叠加 + 电弧锯齿）
  for (const bm of (g.beams || [])) {
    const k = Math.max(0, bm.life / Math.max(0.01, bm.maxLife));
    const colOuter = bm.od ? 'rgba(255,96,38,' : 'rgba(56,168,255,';
    const colMid = bm.od ? 'rgba(255,220,100,' : 'rgba(130,240,255,';
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.strokeStyle = colOuter + (0.55 * k).toFixed(2) + ')';
    ctx.lineWidth = bm.w * (0.9 + (1 - k) * 0.45);
    ctx.beginPath(); ctx.moveTo(bm.x1, bm.y1); ctx.lineTo(bm.x2, bm.y2); ctx.stroke();
    ctx.strokeStyle = colMid + (0.85 * k).toFixed(2) + ')';
    ctx.lineWidth = bm.w * 0.52 * k;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,' + (0.95 * k).toFixed(2) + ')';
    ctx.lineWidth = Math.max(2, bm.w * 0.22 * k);
    ctx.stroke();
    // 缠绕电弧折线
    const segs = 10;
    ctx.strokeStyle = colMid + (0.9 * k).toFixed(2) + ')';
    ctx.lineWidth = 2.2 * s;
    ctx.beginPath();
    ctx.moveTo(bm.x1, bm.y1);
    const nx = -(bm.y2 - bm.y1) / (Math.hypot(bm.x2 - bm.x1, bm.y2 - bm.y1) || 1);
    const ny = (bm.x2 - bm.x1) / (Math.hypot(bm.x2 - bm.x1, bm.y2 - bm.y1) || 1);
    for (let i = 1; i < segs; i++) {
      const f = i / segs;
      const jit = Math.sin(t * 90 + i * 7.3) * bm.w * 0.42;
      ctx.lineTo(bm.x1 + (bm.x2 - bm.x1) * f + nx * jit, bm.y1 + (bm.y2 - bm.y1) * f + ny * jit);
    }
    ctx.lineTo(bm.x2, bm.y2);
    ctx.stroke();
    ctx.restore();
  }
  // 天罚落雷：优先叠加 Gemini 手绘雷霆柱贴图，缺图回退程序化折线
  const boltImg = assetOf(scene, 'vfx_ult_lightning');
  for (const st of (g.skyStrikes || [])) {
    const k = Math.max(0, st.life / Math.max(0.01, st.maxLife));
    const seed = num(st.seed, st.x * 0.13);
    const h = (st.big ? 540 : 320) * s;
    if (boltImg && boltImg.width > 0) {
      const flip = (Math.floor(Math.abs(seed)) % 2 === 0) ? 1 : -1;
      const bw = h * (boltImg.width / boltImg.height) * (st.big ? 0.88 : 0.72);
      const scaleX = 0.85 + (1 - k) * 0.32;
      ctx.save();
      ctx.translate(st.x, st.y);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.min(0.68, k * 0.78);
      ctx.scale(flip * scaleX, 1);
      ctx.drawImage(boltImg, -bw / 2, -h * 0.92, bw, h);
      ctx.restore();
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const rg = ctx.createRadialGradient(st.x, st.y, 4 * s, st.x, st.y, (st.big ? 78 : 50) * s);
      rg.addColorStop(0, 'rgba(200,245,255,' + (0.36 * k).toFixed(2) + ')');
      rg.addColorStop(0.5, 'rgba(62,172,255,' + (0.20 * k).toFixed(2) + ')');
      rg.addColorStop(1, 'rgba(30,90,220,0)');
      ctx.fillStyle = rg;
      ctx.beginPath(); ctx.arc(st.x, st.y, (st.big ? 78 : 50) * s, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(130,226,255,' + (0.42 * k).toFixed(2) + ')';
      ctx.lineWidth = (st.big ? 2.2 : 1.6) * s;
      ctx.beginPath(); ctx.arc(st.x, st.y, ((st.big ? 30 : 20) + (1 - k) * (st.big ? 58 : 32)) * s, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    } else {
      const pts = [];
      const segs = st.big ? 11 : 7;
      for (let i = 0; i <= segs; i++) {
        const f = i / segs;
        const jit = i === 0 || i === segs ? 0 : Math.sin(seed * 3.1 + i * 5.7 + t * 28) * (st.big ? 28 : 16) * s;
        pts.push({ x: st.x + jit, y: st.y - h * (1 - f) });
      }
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.beginPath();
      pts.forEach((pt, idx) => idx === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y));
      ctx.strokeStyle = 'rgba(72,186,255,' + (0.62 * k).toFixed(2) + ')';
      ctx.lineWidth = (st.big ? 20 : 12) * s * k;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(155,240,255,' + (0.9 * k).toFixed(2) + ')';
      ctx.lineWidth = (st.big ? 8 : 5) * s * k;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,' + k.toFixed(2) + ')';
      ctx.lineWidth = (st.big ? 3.5 : 2.2) * s * k;
      ctx.stroke();
      ctx.restore();
    }
  }
}

function drawDroneWeapon(ctx, scene, g, s, t, od) {
  const img = assetOf(scene, 'weapon_drone');
  // 战术集火信标圈
  if (g.focusMark) {
    const fm = g.focusMark;
    const pulse = 0.5 + Math.sin(t * 10) * 0.5;
    ctx.save();
    ctx.strokeStyle = 'rgba(124,232,255,' + (0.5 + pulse * 0.45).toFixed(2) + ')';
    ctx.lineWidth = 2.2 * s;
    ctx.setLineDash([7 * s, 6 * s]); ctx.lineDashOffset = -t * 45;
    ctx.beginPath(); ctx.arc(fm.x, fm.y, fm.r, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(fm.x - 10 * s, fm.y); ctx.lineTo(fm.x + 10 * s, fm.y);
    ctx.moveTo(fm.x, fm.y - 10 * s); ctx.lineTo(fm.x, fm.y + 10 * s);
    ctx.stroke();
    ctx.restore();
  }
  // 追踪冰爆导弹爆炸环
  for (const sw of (g.shockwaves || [])) {
    const k = Math.max(0, sw.life / Math.max(0.01, sw.maxLife));
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = sw.color || '#68d4ff';
    ctx.globalAlpha = k * 0.9;
    ctx.lineWidth = (5 + (1 - k) * 5) * s;
    ctx.beginPath(); ctx.arc(sw.x, sw.y, sw.r * (0.4 + (1 - k) * 0.6), 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
  // 子弹与冰爆导弹
  for (const sh of (g.droneShots || [])) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = sh.missile ? 'rgba(160,242,255,0.95)' : 'rgba(104,212,255,0.85)';
    ctx.lineWidth = (sh.missile ? 5 : 3.2) * s; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(sh.px, sh.py); ctx.lineTo(sh.x, sh.y); ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(sh.x, sh.y, sh.r * (sh.missile ? 0.85 : 0.72), 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  // 浮游炮机身
  for (const dr of (g.drones || [])) {
    const bob = Math.sin(t * 6 + dr.a) * 2.5 * s;
    if (img) {
      drawSpriteWeapon(ctx, img, dr.x, dr.y + bob, dr.a, 34 * s, 0);
    } else {
      ctx.save();
      ctx.translate(dr.x, dr.y + bob); ctx.rotate(dr.a);
      ctx.fillStyle = od ? '#ff9e4a' : '#7ce8ff';
      ctx.strokeStyle = '#101b30'; ctx.lineWidth = 1.8 * s;
      ctx.beginPath();
      ctx.moveTo(12 * s, 0); ctx.lineTo(-8 * s, -9 * s); ctx.lineTo(-4 * s, 0); ctx.lineTo(-8 * s, 9 * s); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(2 * s, 0, 3 * s, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }
}

function drawMineWeapon(ctx, scene, g, s, t, od) {
  const img = assetOf(scene, 'weapon_mine');
  // ★3 燃烧焦土区
  for (const f of (g.mineFires || [])) {
    const k = Math.max(0, f.life / Math.max(0.01, f.maxLife));
    const fg = ctx.createRadialGradient(f.x, f.y, f.r * 0.1, f.x, f.y, f.r);
    fg.addColorStop(0, 'rgba(255,160,56,' + (0.45 * k).toFixed(2) + ')');
    fg.addColorStop(0.65, 'rgba(255,70,24,' + (0.28 * k).toFixed(2) + ')');
    fg.addColorStop(1, 'rgba(255,40,12,0)');
    ctx.fillStyle = fg;
    ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.fill();
  }
  // 震荡波扩散环
  for (const sw of (g.shockwaves || [])) {
    const k = Math.max(0, sw.life / Math.max(0.01, sw.maxLife));
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = sw.color || '#ff8a4c';
    ctx.globalAlpha = k * 0.92;
    ctx.lineWidth = (6 + (1 - k) * 4) * s;
    ctx.beginPath(); ctx.arc(sw.x, sw.y, sw.r * (0.25 + (1 - k) * 0.8), 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
  // 已部署感应地雷
  for (const m of (g.mines || [])) {
    const armed = !(m.arm > 0);
    const pulse = 0.5 + Math.sin(t * (armed ? 10 : 4) + m.x) * 0.5;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,120,64,' + (0.24 + pulse * 0.3).toFixed(2) + ')';
    ctx.lineWidth = 1.4 * s;
    ctx.setLineDash([5 * s, 5 * s]);
    ctx.beginPath(); ctx.arc(m.x, m.y, m.trigR, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
    if (img) {
      drawSpriteWeapon(ctx, img, m.x, m.y, 0, 34 * s * Math.min(1.5, g.projScale || 1), 0);
    } else {
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.fillStyle = od ? '#ffb03a' : '#42363c';
      ctx.strokeStyle = '#181014'; ctx.lineWidth = 2 * s;
      ctx.beginPath(); ctx.arc(0, 0, m.r * 0.85, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = pulse > 0.5 ? '#ff5a36' : '#ffe27a';
      ctx.beginPath(); ctx.arc(0, 0, m.r * 0.38, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }
}

// 链锤的程序化画法：短刺先画，铁球盖住它们的根部；铁球上几颗铆钉，右上角一道高光
function drawHammerBall(ctx, c, r) {
  ctx.fillStyle = '#3b4048';
  ctx.strokeStyle = C.ink; ctx.lineWidth = Math.max(1, r * 0.08);
  ctx.lineJoin = 'round';
  const spikes = 6;
  for (let i = 0; i < spikes; i++) {
    const a = -Math.PI / 2 + 0.52 + i * Math.PI * 2 / spikes;
    const cs = Math.cos(a), sn = Math.sin(a), w = r * 0.2;
    ctx.beginPath();
    ctx.moveTo(c.x + cs * r * 0.85 - sn * w, c.y + sn * r * 0.85 + cs * w);
    ctx.lineTo(c.x + cs * r * 1.3, c.y + sn * r * 1.3);
    ctx.lineTo(c.x + cs * r * 0.85 + sn * w, c.y + sn * r * 0.85 - cs * w);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
  }
  const cg = ctx.createRadialGradient(c.x - r * 0.3, c.y - r * 0.35, r * 0.1, c.x, c.y, r);
  cg.addColorStop(0, '#bcc5cf');
  cg.addColorStop(0.45, '#6a727d');
  cg.addColorStop(1, '#2c3037');
  ctx.fillStyle = cg;
  ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = C.ink; ctx.lineWidth = Math.max(2, r * 0.13); ctx.stroke();
  // 铆钉
  ctx.fillStyle = 'rgba(232,238,246,0.95)';
  for (const q of [[0.38, 0.34], [-0.14, 0.5], [0.5, -0.1], [-0.45, 0.12]]) {
    ctx.beginPath(); ctx.arc(c.x + q[0] * r, c.y + q[1] * r, Math.max(1.2, r * 0.1), 0, Math.PI * 2); ctx.fill();
  }
  // 右上角的一道高光
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.lineWidth = Math.max(1.2, r * 0.13);
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(c.x, c.y, r * 0.62, -1.25, -0.5); ctx.stroke();
}

// 顶部状态栏：波次、生命、金币、等级与经验条、暂停按钮
function drawSwingHud(ctx, scene) {
  const app = scene.app;
  const g = scene.game;
  const s = playScale(app);
  const w = app.w;
  const hud = screenRect(scene);
  const topH = hud.top;
  const t = num(scene.t, 0);
  // 状态栏：一块从上往下渐隐的深色玻璃。上面一截要挡住状态栏和胶囊按钮，所以几乎不透明；
  // 往下逐渐变透，下沿留一层薄纱让字读得清——脑子、链锤、从上面过来的僵尸在底下都还看得见。
  // 前提是 drawSwing 不再把状态栏底下的画面裁掉
  const grad = ctx.createLinearGradient(0, 0, 0, topH);
  grad.addColorStop(0, 'rgba(8,11,32,0.96)');
  grad.addColorStop(0.6, 'rgba(11,15,42,0.84)');
  grad.addColorStop(1, 'rgba(11,15,42,0.58)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, topH);
  const drop = ctx.createLinearGradient(0, topH, 0, topH + 10 * s);
  drop.addColorStop(0, 'rgba(4,6,18,0.24)');
  drop.addColorStop(1, 'rgba(4,6,18,0)');
  ctx.fillStyle = drop;
  ctx.fillRect(0, topH, w, 10 * s);
  const line = ctx.createLinearGradient(0, 0, w, 0);
  line.addColorStop(0, 'rgba(201,150,46,0)');
  line.addColorStop(0.5, 'rgba(201,150,46,0.85)');
  line.addColorStop(1, 'rgba(201,150,46,0)');
  ctx.fillStyle = line;
  ctx.fillRect(0, topH - 1.5, w, 1.5);

  const side = Math.max(12, w * 0.04);
  const p = pauseRect(scene);
  const rightLimit = p.x - 10 * s;
  const y1 = app.safeTop + 12 * s;
  const y2 = y1 + 32 * s;
  ctx.textBaseline = 'middle';
  // 第一行：波次 / 首领讨伐进度 / 淘金狂潮倒计时
  ctx.textAlign = 'left';
  ctx.fillStyle = g.mode === 'goldrush' ? '#ffe27a' : C.cream;
  ctx.font = font(20 * s, 900);
  const waveText = g.mode === 'goldrush'
    ? ('剩 ' + Math.max(0, num(g.rushTimer, 0)).toFixed(1) + 's')
    : g.mode === 'bossrush'
      ? ('首领 ' + Math.min(g.bossRushTotal || BOSS_DEFS.length, (g.bossRushIdx || 0) + 1) + '/' + (g.bossRushTotal || BOSS_DEFS.length))
      : ('第 ' + g.wave + ' 波');
  ctx.fillText(waveText, side, y1 + 10 * s);
  const waveRight = side + ctx.measureText(waveText).width;
  let ex = waveRight + 12 * s;
  ctx.font = font(12 * s, 400);
  const suffix = g.mode === 'goldrush' ? '淘金' : g.mode === 'bossrush' ? '讨伐' : (g.cleared ? '无尽' : '/ ' + SWING.waves);
  const suffixW = ctx.measureText(suffix).width;
  if (rightLimit - waveRight - 40 * s > suffixW + 70 * s) {
    ctx.fillStyle = g.cleared ? C.hpGreen : C.creamDim;
    ctx.fillText(suffix, waveRight + 5 * s, y1 + 12 * s);
    ex = waveRight + 5 * s + suffixW + 12 * s;
  }
  const ew = Math.max(36 * s, rightLimit - ex - 34 * s);
  const prog = g.xp / xpNeed(g.level);
  progressBar(ctx, ex, y1 + 5 * s, ew, 10 * s, prog, C.xpTeal);
  ctx.fillStyle = C.brassLight;
  ctx.font = font(13 * s, 800);
  ctx.textAlign = 'right';
  ctx.fillText('Lv.' + g.level, rightLimit, y1 + 10 * s + 1);
  // 第二行：金币
  ctx.textAlign = 'left';
  drawIcon(ctx, 'coin', side + 8 * s, y2, 8 * s);
  ctx.fillStyle = C.brassLight;
  ctx.font = font(14 * s, 800);
  const coinText = String(Math.floor(g.coinCount));
  ctx.fillText(coinText, side + 20 * s, y2 + 1);
  // 第二行：金币后面跟着当前关卡名
  const st = stageOf(g.wave);
  ctx.fillStyle = C.creamDim;
  ctx.font = font(11 * s, 500);
  ctx.fillText('第 ' + st.no + ' 关 · ' + st.name, side + 28 * s + ctx.measureText(coinText).width, y2 + 1);
  // 第二行：生命，从右边往左排
  let hx = rightLimit;
  const total = Math.max(g.maxLives, g.lives);
  for (let i = 0; i < total; i++) {
    hx -= 22 * s;
    drawIcon(ctx, 'heart', hx + 9 * s, y2, 9 * s, i < g.lives ? C.healRed : '#4a2a28');
  }
  // 暂停按钮
  const oy = glassButton(ctx, p.x, p.y, p.w, p.h, scene.press === 'pause', null, null, s);
  drawIcon(ctx, 'pause', p.x + p.w / 2, p.y + oy + p.h / 2, 10 * s, C.brassLight);

  // 暴走槽：压在状态栏下沿的一道细条。攒满后变成鲜红色的倒计时
  const ow = Math.min(w * 0.42, 170 * s), ox = (w - ow) / 2, oyBar = topH - 13 * s;
  const od = g.overdrive > 0;
  const odMax = Math.max(SWING.overdriveTime, g.overdriveDur || SWING.overdriveTime);
  const ratio = Math.max(0, Math.min(1, od ? g.overdrive / odMax : (g.charge || 0) / 100));
  ctx.fillStyle = 'rgba(8,11,32,0.78)';
  roundRect(ctx, ox, oyBar, ow, 6 * s, 3 * s); ctx.fill();
  if (ratio > 0.01) {
    ctx.fillStyle = od ? (Math.sin(t * 20) > 0 ? '#ffffff' : C.critRed) : C.brassLight;
    roundRect(ctx, ox, oyBar, Math.max(6 * s, ow * ratio), 6 * s, 3 * s); ctx.fill();
  }
  ctx.strokeStyle = 'rgba(243,207,109,0.5)';
  ctx.lineWidth = 1;
  roundRect(ctx, ox, oyBar, ow, 6 * s, 3 * s); ctx.stroke();
  ctx.fillStyle = od ? '#ffb0a0' : C.creamDim;
  ctx.font = font(10 * s, 700);
  ctx.textAlign = 'right';
  ctx.fillText(od ? '暴走中' : '暴走', ox - 6 * s, oyBar + 3 * s + 1);
  ctx.textAlign = 'left';
  ctx.fillText(String(g.overdrives || 0), ox + ow + 6 * s, oyBar + 3 * s + 1);

  // 每日挑战 / 好友挑战：场地左上角的一枚小标签；好友挑战在右上角显示要超过的波次；有 Boss 时下移避开血条
  const hasBossBar = (g.shots || []).some(sh => sh.boss && !sh.dead);
  const pillY = hud.top + (hasBossBar ? 46 : 10) * s;
  if (scene.modeLabel) {
    ctx.font = font(11 * s, 800);
    const tw = ctx.measureText(scene.modeLabel).width + 18 * s;
    const tx = hud.left + 6 * s;
    ctx.fillStyle = 'rgba(8,11,32,0.78)';
    roundRect(ctx, tx, pillY, tw, 22 * s, 11 * s); ctx.fill();
    ctx.strokeStyle = 'rgba(243,207,109,0.55)'; ctx.lineWidth = 1;
    roundRect(ctx, tx, pillY, tw, 22 * s, 11 * s); ctx.stroke();
    ctx.fillStyle = C.brassLight;
    ctx.textAlign = 'left';
    ctx.fillText(scene.modeLabel, tx + 9 * s, pillY + 11 * s + 1);
  }
  if (scene.target > 0) {
    const txt = scene.targetPassed ? '已超过好友' : '目标 第 ' + scene.target + ' 波';
    ctx.font = font(11 * s, 800);
    const tw = ctx.measureText(txt).width + 18 * s;
    const tx = hud.right - 6 * s - tw;
    ctx.fillStyle = 'rgba(8,11,32,0.78)';
    roundRect(ctx, tx, pillY, tw, 22 * s, 11 * s); ctx.fill();
    ctx.strokeStyle = scene.targetPassed ? 'rgba(111,214,107,0.8)' : 'rgba(255,107,94,0.7)'; ctx.lineWidth = 1;
    roundRect(ctx, tx, pillY, tw, 22 * s, 11 * s); ctx.stroke();
    ctx.fillStyle = scene.targetPassed ? C.hpGreen : '#ff9a8a';
    ctx.textAlign = 'left';
    ctx.fillText(txt, tx + 9 * s, pillY + 11 * s + 1);
  }
}

// Boss 顶部大血条（位于 HUD 下沿，含名字、狂暴徽章、半血刻度与冥骨护盾豆）
function drawBossHudBar(ctx, scene, boss) {
  const app = scene.app;
  const s = playScale(app);
  const hud = screenRect(scene);
  const bw = Math.min(app.w - 40 * s, 286 * s);
  const bx = (app.w - bw) / 2;
  const by = hud.top + 8 * s;
  const bh = 32 * s;
  const maxHp = num(boss.maxHp, 0) > 0 ? boss.maxHp : Math.max(1, num(boss.hp, 1));
  const ratio = Math.max(0, Math.min(1, num(boss.hp, 0) / maxHp));
  const col = boss.bossColor || '#ff5a4e';
  ctx.save();
  ctx.fillStyle = 'rgba(10,12,32,0.88)';
  roundRect(ctx, bx, by, bw, bh, 9 * s); ctx.fill();
  ctx.strokeStyle = boss.enraged ? '#ff4d6d' : col;
  ctx.lineWidth = 1.6;
  roundRect(ctx, bx, by, bw, bh, 9 * s); ctx.stroke();
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#fff5e0';
  ctx.font = font(11.5 * s, 900);
  const title = (boss.bossName || '僵尸王') + (boss.enraged ? ' · 狂暴' : '');
  ctx.fillText(title, bx + 10 * s, by + 11 * s);
  // 冥骨护盾点数
  const bones = Math.max(0, Math.floor(num(boss.boneShield, 0)));
  if (bones > 0) {
    for (let i = 0; i < bones; i++) {
      ctx.fillStyle = '#d4a6ff';
      ctx.beginPath(); ctx.arc(bx + bw - 14 * s - i * 11 * s, by + 11 * s, 3.8 * s, 0, Math.PI * 2); ctx.fill();
    }
  } else {
    ctx.textAlign = 'right';
    ctx.fillStyle = C.creamDim;
    ctx.font = font(10 * s, 700);
    ctx.fillText(Math.ceil(Math.max(0, num(boss.hp, 0))) + '/' + Math.ceil(maxHp), bx + bw - 10 * s, by + 11 * s);
  }
  const barX = bx + 10 * s, barY = by + 20 * s, barW = bw - 20 * s, barH = 7 * s;
  ctx.fillStyle = 'rgba(4,5,16,0.9)';
  roundRect(ctx, barX, barY, barW, barH, 3.5 * s); ctx.fill();
  if (ratio > 0.005) {
    ctx.fillStyle = boss.enraged ? '#ff4d6d' : col;
    roundRect(ctx, barX, barY, Math.max(5 * s, barW * ratio), barH, 3.5 * s); ctx.fill();
  }
  // 50% 狂暴刻度线
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.fillRect(barX + barW * 0.5 - 0.8, barY - 1, 1.6, barH + 2);
  ctx.restore();
}

// 连击数字：甩出一片的时候跳出来，越大越亮，附带段位徽章
function drawCombo(ctx, scene) {
  const app = scene.app;
  const g = scene.game;
  if (!g || g.combo < 3 || g.comboTimer <= 0) return;
  const s = playScale(app);
  const left = g.comboTimer / SWING.comboWindow;
  const pop = Math.min(1, (1 - left) * 6 + 0.25);
  const size = (30 + Math.min(22, g.combo * 1.4)) * s * (0.7 + pop * 0.3);
  const rank = g.combo >= 55 ? ['SS 毁灭', '#ff6b5e'] : g.combo >= 35 ? ['S 战神', '#ffe27a'] : g.combo >= 22 ? ['A 无双', '#c47bff'] : g.combo >= 12 ? ['B 狂抡', '#68d4ff'] : g.combo >= 5 ? ['C 好手', '#a8f0a4'] : null;
  const hasBoss = (g.shots || []).some(sh => sh.boss && !sh.dead);
  ctx.save();
  ctx.globalAlpha = Math.min(1, left * 3);
  ctx.translate(app.w / 2, screenRect(scene).top + (hasBoss ? 90 : 56) * s);
  ctx.rotate(-0.06);
  outlinedText(ctx, g.combo + ' 连击', 0, 0, size, g.combo >= 10 ? '#ffb03a' : C.cream, { line: size * 0.16 });
  if (rank) outlinedText(ctx, rank[0], 0, size * 0.78, 13 * s, rank[1], { line: 3 * s });
  ctx.restore();
}

// ---- 新交互元素绘制：炸药桶 / 补给道具 / 酸液弹 / 闪电 / 暴走暗角 / 场外雷达 ----
function drawBarrel(ctx, scene, b, s) {
  const t = num(scene.t, 0);
  const r = num(b.r, 20);
  ctx.save();
  ctx.translate(b.x, b.y);
  // 地面柔和接触阴影、微光光晕与警戒圈
  const bsg = ctx.createRadialGradient(0, r * 0.85, r * 0.1, 0, r * 0.85, r * 1.15);
  bsg.addColorStop(0, 'rgba(0,0,0,0.44)');
  bsg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = bsg;
  ctx.beginPath(); ctx.ellipse(0, r * 0.85, r * 1.15, r * 0.34, 0, 0, Math.PI * 2); ctx.fill();
  const pulse = 0.5 + Math.sin(t * 5) * 0.5;
  ctx.strokeStyle = 'rgba(255,110,48,' + (0.28 + 0.32 * pulse).toFixed(2) + ')';
  ctx.lineWidth = 1.5 * s;
  ctx.beginPath(); ctx.arc(0, 0, r * (1.2 + 0.15 * pulse), 0, Math.PI * 2); ctx.stroke();
  // 红色铁桶（立体圆柱渐变）
  const bg = ctx.createLinearGradient(-r * 0.74, 0, r * 0.74, 0);
  bg.addColorStop(0, '#8f1e14');
  bg.addColorStop(0.35, '#e0422e');
  bg.addColorStop(0.7, '#b5281c');
  bg.addColorStop(1, '#68120c');
  roundRect(ctx, -r * 0.74, -r * 0.86, r * 1.48, r * 1.72, 5 * s);
  ctx.fillStyle = bg; ctx.fill();
  ctx.strokeStyle = '#1b0d0b'; ctx.lineWidth = 2 * s; ctx.stroke();
  // 两道金属箍
  ctx.fillStyle = '#4f5660';
  ctx.fillRect(-r * 0.76, -r * 0.44, r * 1.52, r * 0.2);
  ctx.fillRect(-r * 0.76, r * 0.26, r * 1.52, r * 0.2);
  // 黄色警示三角
  ctx.fillStyle = '#ffe27a';
  ctx.beginPath(); ctx.moveTo(0, -r * 0.2); ctx.lineTo(r * 0.32, r * 0.24); ctx.lineTo(-r * 0.32, r * 0.24); ctx.closePath(); ctx.fill();
  // 顶部引信火花
  ctx.strokeStyle = '#e8d8b0'; ctx.lineWidth = 2 * s;
  ctx.beginPath(); ctx.moveTo(0, -r * 0.86); ctx.quadraticCurveTo(4 * s, -r * 1.18, 9 * s, -r * 1.08); ctx.stroke();
  ctx.fillStyle = Math.sin(t * 24) > 0 ? '#ffffff' : '#ffe27a';
  ctx.beginPath(); ctx.arc(9 * s, -r * 1.08, 3.6 * s, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawPickup(ctx, scene, p, s) {
  const t = num(scene.t, 0);
  if (p.life < 3 && Math.sin(t * 20) < -0.1) return;
  const r = num(p.r, 16);
  const bob = Math.sin(t * 4.5 + p.x * 0.05) * 4 * s;
  const meta = {
    heal: { col: '#ff6b7d', icon: 'heart' },
    charge: { col: '#8fe3ff', icon: 'bolt' },
    magnet: { col: '#ffe27a', icon: 'magnet' },
    shield: { col: '#68d4ff', icon: 'star' },
  }[p.kind] || { col: '#ffe27a', icon: 'star' };
  ctx.save();
  ctx.translate(p.x, p.y + bob);
  ctx.strokeStyle = meta.col;
  ctx.lineWidth = 2 * s;
  ctx.fillStyle = 'rgba(12,16,44,0.84)';
  ctx.beginPath(); ctx.arc(0, 0, r * 1.08, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  drawIcon(ctx, meta.icon, 0, 0, r * 0.62, meta.col);
  ctx.restore();
}

function drawAcidShot(ctx, e, s, t) {
  const r = num(e.r, 10);
  const kind = e.kind || 'acid';
  const defCol = kind === 'orb' ? '#c47bff' : kind === 'crescent' ? '#ff4d6d' : kind === 'rock' ? '#ff9644' : kind === 'ice' ? '#68d4ff' : '#8dff5e';
  const defRim = kind === 'orb' ? '#4a1b88' : kind === 'crescent' ? '#66081d' : kind === 'rock' ? '#5e2408' : kind === 'ice' ? '#0c4a78' : '#246c18';
  const col = e.deflected ? '#ffe27a' : defCol;
  const rim = e.deflected ? '#ff8a2a' : defRim;
  ctx.save();
  // 拖尾
  ctx.strokeStyle = e.deflected ? 'rgba(255,226,122,0.72)' : (col + '77');
  ctx.lineWidth = r * (e.deflected ? 1.5 : 1.0);
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(e.px == null ? e.x : e.px, e.py == null ? e.y : e.py); ctx.lineTo(e.x, e.y); ctx.stroke();
  if (kind === 'crescent') {
    const ang = Math.atan2(num(e.vy, 0), num(e.vx, 1));
    ctx.translate(e.x, e.y);
    ctx.rotate(ang);
    ctx.fillStyle = col;
    ctx.strokeStyle = rim;
    ctx.lineWidth = 2 * s;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.15, -1.15, 1.15);
    ctx.quadraticCurveTo(r * 0.2, 0, r * 1.15 * Math.cos(-1.15), r * 1.15 * Math.sin(-1.15));
    ctx.closePath(); ctx.fill(); ctx.stroke();
  } else if (kind === 'ice') {
    const ang = Math.atan2(num(e.vy, 0), num(e.vx, 1));
    ctx.translate(e.x, e.y);
    ctx.rotate(ang);
    ctx.fillStyle = col; ctx.strokeStyle = rim; ctx.lineWidth = 2 * s;
    ctx.beginPath();
    ctx.moveTo(r * 1.45, 0);
    ctx.lineTo(0, r * 0.72);
    ctx.lineTo(-r * 1.25, 0);
    ctx.lineTo(0, -r * 0.72);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.beginPath(); ctx.moveTo(r * 0.9, 0); ctx.lineTo(0, -r * 0.35); ctx.lineTo(-r * 0.35, 0); ctx.closePath(); ctx.fill();
  } else if (kind === 'rock') {
    ctx.translate(e.x, e.y);
    ctx.rotate(t * 7);
    ctx.fillStyle = col; ctx.strokeStyle = rim; ctx.lineWidth = 2 * s;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3;
      const rr = r * (i % 2 ? 0.85 : 1.18);
      if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
      else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();
  } else {
    ctx.fillStyle = col;
    ctx.strokeStyle = rim;
    ctx.lineWidth = 2 * s;
    ctx.beginPath(); ctx.arc(e.x, e.y, r * (1 + Math.sin(t * 18) * 0.1), 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath(); ctx.arc(e.x - r * 0.3, e.y - r * 0.3, r * 0.25, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawLightningFx(ctx, list, s) {
  if (!list || !list.length) return;
  ctx.save();
  for (const fx of list) {
    const a = Math.max(0, fx.life / Math.max(0.01, fx.maxLife));
    ctx.globalAlpha = a;
    ctx.strokeStyle = '#6effb8';
    ctx.lineWidth = 4 * s;
    ctx.beginPath();
    const pts = fx.points;
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      const mx = (pts[i - 1].x + pts[i].x) / 2 + (Math.sin(i * 17 + fx.life * 90) * 14 * s);
      const my = (pts[i - 1].y + pts[i].y) / 2 + (Math.cos(i * 13 + fx.life * 90) * 14 * s);
      ctx.lineTo(mx, my);
      ctx.lineTo(pts[i].x, pts[i].y);
    }
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6 * s;
    ctx.stroke();
  }
  ctx.restore();
}

function drawOverdriveVignette(ctx, w, h, t, left) {
  const pulse = 0.22 + Math.sin(t * 14) * 0.08;
  const alpha = pulse * Math.min(1, left / 0.8);
  const rg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.72);
  rg.addColorStop(0, 'rgba(255,60,30,0)');
  rg.addColorStop(1, 'rgba(255,70,24,' + alpha.toFixed(3) + ')');
  ctx.fillStyle = rg;
  ctx.fillRect(0, 0, w, h);
}

function drawOffscreenRadar(ctx, scene, hudTop, s) {
  const g = scene.game;
  const v = g.view;
  const w = scene.app.w, h = scene.app.h;
  const pad = 18 * s;
  const cx = w / 2, cy = (hudTop + h) / 2;
  const targets = [];
  for (const sh of g.shots) {
    if (sh.dead) continue;
    if (sh.boss) targets.push({ x: sh.x, y: sh.y, col: '#ff5a4e', sz: 9 * s });
    else if (sh.elite) targets.push({ x: sh.x, y: sh.y, col: '#c47bff', sz: 8 * s });
    else if (sh.kind === 'gold') targets.push({ x: sh.x, y: sh.y, col: '#ffe27a', sz: 7.5 * s });
  }
  for (const p of (g.pickups || [])) {
    if (!p.done && p.kind === 'heal') targets.push({ x: p.x, y: p.y, col: '#ff7c8a', sz: 6.5 * s });
  }
  for (const b of (g.barrels || [])) {
    if (!b.dead) targets.push({ x: b.x, y: b.y, col: '#ff8f44', sz: 6.5 * s });
  }
  ctx.save();
  ctx.beginPath(); ctx.rect(0, hudTop, w, h - hudTop); ctx.clip();
  for (const tg of targets) {
    const sx = (tg.x - v.left) * g.zoom, sy = (tg.y - v.top) * g.zoom;
    if (sx >= 14 && sx <= w - 14 && sy >= hudTop + 14 && sy <= h - 14) continue;
    const dx = sx - cx, dy = sy - cy;
    const a = Math.atan2(dy, dx);
    const ix = Math.max(pad, Math.min(w - pad, sx));
    const iy = Math.max(hudTop + pad, Math.min(h - pad, sy));
    ctx.save();
    ctx.translate(ix, iy);
    ctx.rotate(a);
    ctx.fillStyle = tg.col;
    ctx.strokeStyle = '#0e1018';
    ctx.lineWidth = 1.6 * s;
    ctx.beginPath();
    ctx.moveTo(tg.sz, 0);
    ctx.lineTo(-tg.sz * 0.7, -tg.sz * 0.68);
    ctx.lineTo(-tg.sz * 0.4, 0);
    ctx.lineTo(-tg.sz * 0.7, tg.sz * 0.68);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

// 升级界面关闭后手指是松开的：提醒玩家重新按住，才接着抡链锤。一按下去就不再显示
function drawResumeHint(ctx, scene) {
  const app = scene.app;
  const g = scene.game;
  if (scene.touch || scene.overlay || g.ultActive || g.state !== 'aim' || !(scene.resumeHint > 0)) return;
  const s = playScale(app);
  const alpha = Math.min(1, scene.resumeHint / 0.4) * (0.75 + Math.sin(num(scene.t, 0) * 5) * 0.25);
  ctx.save();
  ctx.globalAlpha = alpha;
  const hintTxt = g.weaponType === 'sword' ? '点按屏幕，发射飞剑'
    : g.weaponType === 'boomerang' ? '点按屏幕，掷出战刃'
      : g.weaponType === 'orbit' ? '走位割草，点按扩环雷暴'
        : g.weaponType === 'beam' ? '点按发射雷光束，按住扫射'
          : g.weaponType === 'drone' ? '点按标记集火，拖动走位'
            : g.weaponType === 'mine' ? '点按布雷，点自身震荡引爆'
              : '按住屏幕，继续抡链锤';
  outlinedText(ctx, hintTxt, app.w / 2, screenRect(scene).bottom - 54 * s, 17 * s, C.brassLight, { line: 4 * s });
  ctx.restore();
}

// 通关横幅：撑过全部波次时出现，告诉玩家已经进入无尽模式
function drawClearBanner(ctx, scene) {
  if (!(scene.clearBanner > 0)) return;
  const app = scene.app;
  const s = playScale(app);
  const total = 4;
  const t = scene.clearBanner;
  // 前 0.3 秒从上滑入，最后 0.6 秒淡出
  const slide = Math.min(1, (total - t) / 0.3);
  const alpha = Math.min(1, t / 0.6);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(0, (1 - slide) * -60 * s);
  const bw = app.w * 0.82, bh = 92 * s;
  const bx = (app.w - bw) / 2, by = screenRect(scene).top + 30 * s;
  ctx.fillStyle = 'rgba(12,30,18,0.9)';
  roundRect(ctx, bx, by, bw, bh, 16 * s);
  ctx.fill();
  ctx.strokeStyle = 'rgba(111,214,107,0.7)';
  ctx.lineWidth = 2 * s;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  outlinedText(ctx, '通关！', app.w / 2, by + 32 * s, 28 * s, C.hpGreen);
  ctx.fillStyle = C.cream;
  ctx.font = font(14 * s, 700);
  ctx.fillText('已进入无尽模式，看你能撑到第几波', app.w / 2, by + 64 * s);
  ctx.restore();
}

// 摇杆的外观。透明度是「看得清摇杆」和「不挡战场」之间的取舍：
// 摇杆全程被手指压着，指尖周围只要能看出中心和推了多远就行，底下的僵尸必须透得出来。
// 各档透明度的实测（对比度、遮挡）见 PROGRESS.md 的「摇杆透明度」一节。
const STICK_LOOK = {
  fade: 0.16,                    // 按下后从全透明淡入的秒数
  base: [255, 243, 214, 0.03],   // 底座圆盘：轻薄不遮挡战场
  ring: [243, 207, 109, 0.50],   // 底座外圈：轻量化避免抢镜
  inner: [255, 243, 214, 0.07],  // 内圈：死区的范围
  limit: [255, 243, 214, 0.55],  // 推杆到头时的高亮弧
  knob: [243, 207, 109, 0.42],   // 推杆
  edge: [60, 36, 6, 0.30],       // 推杆描边
  shine: [255, 250, 232, 0.28],  // 推杆高光
};
const stickColor = c => 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + c[3] + ')';

// 摇杆：底座在手指按下的位置，推杆跟着手指走（夹在底座的圆里）。半透明，画在手指下面，不挡战场
function drawStick(ctx, scene) {
  const st = scene.stick;
  const alt = scene.altTouch;
  if (alt && !scene.overlay && scene.game && scene.game.weaponType !== 'flail') {
    const s = playScale(scene.app);
    const col = scene.game.weaponType === 'sword' ? 'rgba(104,242,232,0.75)' : scene.game.weaponType === 'boomerang' ? 'rgba(255,217,102,0.75)' : scene.game.weaponType === 'beam' ? 'rgba(100,216,255,0.8)' : scene.game.weaponType === 'drone' ? 'rgba(124,232,255,0.8)' : scene.game.weaponType === 'mine' ? 'rgba(255,138,76,0.82)' : 'rgba(120,184,255,0.75)';
    ctx.save();
    if (alt.dragged && scene.control !== 'direct') {
      const R = SWING.stickRadius * s;
      const dx = alt.x - alt.sx, dy = alt.y - alt.sy;
      const len = Math.hypot(dx, dy) || 1;
      const kx = alt.sx + (len > R ? dx / len * R : dx);
      const ky = alt.sy + (len > R ? dy / len * R : dy);
      ctx.globalAlpha = 0.55;
      ctx.strokeStyle = col; ctx.lineWidth = 1.8 * s;
      ctx.beginPath(); ctx.arc(alt.sx, alt.sy, R, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(kx, ky, 10 * s, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.globalAlpha = alt.dragged ? 0.55 : 0.85;
      ctx.strokeStyle = col; ctx.lineWidth = 1.8 * s;
      ctx.beginPath(); ctx.arc(alt.x, alt.y, 11 * s, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(alt.x, alt.y, 2.8 * s, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    return;
  }
  if (!st || scene.overlay) return;
  const s = playScale(scene.app);
  const R = SWING.stickRadius * s;
  const kx = st.x + st.dx, ky = st.y + st.dy;
  const appear = Math.min(1, num(st.t, 0) / STICK_LOOK.fade);     // 刚按下时淡入
  ctx.save();
  ctx.globalAlpha = appear;
  // 底座：深色圆盘加一圈黄铜边
  ctx.fillStyle = stickColor(STICK_LOOK.base);
  ctx.beginPath(); ctx.arc(st.x, st.y, R, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = stickColor(STICK_LOOK.ring);
  ctx.lineWidth = 2.5 * s;
  ctx.stroke();
  ctx.strokeStyle = stickColor(STICK_LOOK.inner);
  ctx.lineWidth = 1.5 * s;
  ctx.beginPath(); ctx.arc(st.x, st.y, R * 0.45, 0, Math.PI * 2); ctx.stroke();
  // 推杆到头：描一道高亮的弧，提示「再往外推也不会更远了」
  const len = Math.hypot(st.dx, st.dy);
  if (len > R * 0.92) {
    const a = Math.atan2(st.dy, st.dx);
    ctx.strokeStyle = stickColor(STICK_LOOK.limit);
    ctx.lineWidth = 4 * s;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(st.x, st.y, R, a - 0.5, a + 0.5); ctx.stroke();
  }
  // 推杆
  ctx.fillStyle = stickColor(STICK_LOOK.knob);
  ctx.beginPath(); ctx.arc(kx, ky, 21 * s, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = stickColor(STICK_LOOK.edge);
  ctx.lineWidth = 2.5 * s;
  ctx.stroke();
  ctx.fillStyle = stickColor(STICK_LOOK.shine);
  ctx.beginPath(); ctx.arc(kx - 5 * s, ky - 6 * s, 6 * s, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// 新手引导：告诉玩家怎么甩
function drawSwingGuide(ctx, scene) {
  const app = scene.app;
  const g = scene.game;
  if (g && g.ultActive) return;
  const s = playScale(app);
  const bw = app.w * 0.8, bh = 96 * s;
  // 放在场地上方：那里是空的，不会挡住链锤、链条和脑子
  const bx = (app.w - bw) / 2, by = screenRect(scene).top + 26 * s;
  woodPanel(ctx, bx, by, bw, bh, { radius: 14 * s, top: '#2f3878', bottom: '#161c4e' });
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = C.brassLight;
  ctx.font = font(17 * s, 900);
  const wInfo = WEAPON_TYPES[g.weaponType || 'flail'] || WEAPON_TYPES.flail;
  const stick = scene.control === 'stick';
  const isAlt = g.weaponType && g.weaponType !== 'flail';
  ctx.fillText(isAlt ? wInfo.guide1 : (stick ? wInfo.guide1 : '按住屏幕画圈，把链锤抡起来'), app.w / 2, by + 30 * s);
  ctx.fillStyle = C.cream;
  ctx.font = font(13 * s, 400);
  ctx.fillText(isAlt ? wInfo.guide2 : (stick ? wInfo.guide2 : '甩得越快越痛。别让僵尸碰到中间的脑子'), app.w / 2, by + 58 * s);
  ctx.fillStyle = C.creamDim;
  ctx.font = font(12 * s, 400);
  ctx.fillText(isAlt ? wInfo.guide3 : (stick ? wInfo.guide3 : '一只被打爆会炸飞旁边的，连得越多金币越多'), app.w / 2, by + 79 * s);
}

// 新手引导：一只半透明的手指沿圆圈移动，告诉玩家「按住画圈」。打爆 3 只僵尸后淡出
function drawFingerHint(ctx, scene) {
  const g = scene.game;
  if (!scene.finger || scene.overlay || g.state !== 'aim') return;
  const fade = Math.max(0, 1 - g.stats.kills / 3);
  if (fade <= 0) return;
  const app = scene.app;
  const s = playScale(app);
  const stick = scene.control === 'stick';
  const isTapWeapon = g.weaponType === 'sword' || g.weaponType === 'boomerang' || g.weaponType === 'beam' || g.weaponType === 'drone' || g.weaponType === 'mine';
  if (isTapWeapon) {
    if (scene.altTouch) return;
    const tx = app.w * 0.68, ty = app.h * 0.42;
    const pulse = (num(scene.t, 0) * 1.4) % 1;
    ctx.save();
    ctx.globalAlpha = fade * (1 - pulse);
    ctx.strokeStyle = g.weaponType === 'sword' ? '#68f2e8' : '#ffd966';
    ctx.lineWidth = 3 * s;
    ctx.beginPath(); ctx.arc(tx, ty, (10 + pulse * 32) * s, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = fade * 0.85;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(tx, ty, 7 * s, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    return;
  }
  if (stick && scene.stick) return;
  const cx = stick ? app.w / 2 : (g.pivot.x - (g.world ? g.view.left : 0)) * (g.world ? g.zoom : 1);
  const cy = stick ? app.h - app.safeBottom - 150 * s : (g.pivot.y - (g.world ? g.view.top : 0)) * (g.world ? g.zoom : 1);
  const r = (stick ? SWING.stickRadius : 54) * s;
  const a = num(scene.t, 0) * 3.4;
  ctx.save();
  const hudTop = screenRect(scene).top;
  if (hudTop > 0 && hudTop < scene.app.h) {
    ctx.beginPath();
    ctx.rect(0, hudTop, scene.app.w, scene.app.h - hudTop);
    ctx.clip();
  }
  ctx.globalAlpha = fade;
  // 要画的圆
  ctx.strokeStyle = 'rgba(255,243,214,0.22)';
  ctx.lineWidth = 2 * s;
  ctx.setLineDash([4 * s, 7 * s]);
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);
  // 手指刚划过的一段弧线
  ctx.strokeStyle = 'rgba(255,243,214,0.7)';
  ctx.lineWidth = 4 * s;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(cx, cy, r, a - 1.1, a); ctx.stroke();
  // 手指：一个带描边的半透明圆点
  const fx = cx + Math.cos(a) * r, fy = cy + Math.sin(a) * r;
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath(); ctx.arc(fx, fy, 11 * s, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(18,12,8,0.7)';
  ctx.lineWidth = 2 * s;
  ctx.stroke();
  ctx.restore();
}

// 波次与首领出现的提示文字
function drawPlayToast(ctx, scene) {
  const app = scene.app;
  const t = scene.toast;
  if (!t) return;
  const s = playScale(app);
  const dur = t.big ? 2.6 : 2.0;
  const a = t.t < 0.2 ? t.t / 0.2 : t.t > dur - 0.5 ? Math.max(0, (dur - t.t) / 0.5) : 1;
  const rise = Math.min(1, t.t / 0.3);
  ctx.save();
  ctx.globalAlpha = a;
  // big：通关这类重大提示用更大的字
  let size = (t.big ? 46 : 24) * s;
  ctx.font = font(size, 900);
  // 文字比屏幕还宽时按比例缩小字号。关卡名加上机关名（「第 2 关 · 墓地（招魂墓碑）」）有十几个字，
  // 以前大字版直接画出屏幕，左右各被裁掉一截
  const maxW = app.w - 32 * s;
  const tw = ctx.measureText(t.text).width;
  if (tw > maxW && tw > 0) { size *= maxW / tw; ctx.font = font(size, 900); }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  const y = scene.overlay
    ? (app.h - app.safeBottom - 54 * s)
    : (screenRect(scene).top + (t.big ? 130 : 70) * s + (1 - rise) * 14 * s);
  ctx.lineWidth = (t.big ? 10 : 6) * s;
  ctx.strokeStyle = C.ink;
  ctx.strokeText(t.text, app.w / 2, y);
  ctx.fillStyle = t.color;
  ctx.fillText(t.text, app.w / 2, y);
  // 第二行：关卡机关、波次事件这类说明，用小一号的字放在主提示下面
  if (t.sub) {
    let subSize = Math.max(15 * s, size * 0.46);
    ctx.font = font(subSize, 800);
    const subW = ctx.measureText(t.sub).width;
    if (subW > maxW && subW > 0) { subSize *= maxW / subW; ctx.font = font(subSize, 800); }
    const sy = y + size * 0.52 + subSize * 0.75;
    ctx.lineWidth = Math.max(4, subSize * 0.26);
    ctx.strokeText(t.sub, app.w / 2, sy);
    ctx.fillStyle = '#fff3d6';
    ctx.fillText(t.sub, app.w / 2, sy);
  }
  ctx.restore();
}

// 关卡专属场地机关绘制（墓地招魂墓碑 / 废街高压电网 / 古堡反弹石柱）
function drawStageObjs(ctx, scene, s) {
  const list = scene.game && scene.game.stageObjs;
  if (!list || !list.length) return;
  const t = num(scene.t, 0);
  for (const o of list) {
    if (o.dead) continue;
    ctx.save();
    ctx.translate(o.x, o.y);
    if (o.kind === 'tesla') {
      const pulse = 0.55 + Math.sin(t * 7 + o.x) * 0.25;
      const g = ctx.createRadialGradient(0, 0, o.r * 0.1, 0, 0, o.r);
      g.addColorStop(0, 'rgba(110,232,255,' + (0.28 * pulse).toFixed(2) + ')');
      g.addColorStop(0.8, 'rgba(56,168,255,' + (0.14 * pulse).toFixed(2) + ')');
      g.addColorStop(1, 'rgba(56,168,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0, 0, o.r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(130,238,255,' + (0.55 * pulse).toFixed(2) + ')';
      ctx.lineWidth = 1.6 * s;
      ctx.setLineDash([6 * s, 5 * s]);
      ctx.lineDashOffset = -t * 28;
      ctx.beginPath(); ctx.arc(0, 0, o.r, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      drawIcon(ctx, 'bolt', 0, 0, 9 * s, '#9cf4ff');
    } else if (o.kind === 'pillar') {
      ctx.fillStyle = 'rgba(0,0,0,0.34)';
      ctx.beginPath(); ctx.ellipse(3 * s, o.r * 0.72, o.r * 1.1, o.r * 0.55, 0, 0, Math.PI * 2); ctx.fill();
      const pg = ctx.createRadialGradient(-o.r * 0.25, -o.r * 0.3, o.r * 0.15, 0, 0, o.r);
      pg.addColorStop(0, o.hitFlash > 0 ? '#fff6d8' : '#b8b2a6');
      pg.addColorStop(0.65, '#68646e');
      pg.addColorStop(1, '#302c3a');
      ctx.fillStyle = pg;
      ctx.beginPath(); ctx.arc(0, 0, o.r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = o.hitFlash > 0 ? '#ffe27a' : '#c9962e';
      ctx.lineWidth = 2.4 * s; ctx.stroke();
      ctx.fillStyle = 'rgba(255,244,208,0.28)';
      ctx.beginPath(); ctx.arc(0, 0, o.r * 0.45, 0, Math.PI * 2); ctx.fill();
    } else if (o.kind === 'tomb') {
      ctx.fillStyle = 'rgba(0,0,0,0.38)';
      ctx.beginPath(); ctx.ellipse(0, o.r * 0.78, o.r * 0.95, o.r * 0.35, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = o.hitFlash > 0 ? '#ffffff' : '#585c6e';
      ctx.strokeStyle = '#1c1828'; ctx.lineWidth = 2 * s;
      roundRect(ctx, -o.r * 0.72, -o.r * 0.85, o.r * 1.44, o.r * 1.65, o.r * 0.55); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#6eff9a'; ctx.lineWidth = 1.6 * s;
      ctx.beginPath(); ctx.moveTo(-o.r * 0.32, -o.r * 0.18); ctx.lineTo(o.r * 0.32, -o.r * 0.18); ctx.moveTo(0, -o.r * 0.48); ctx.lineTo(0, o.r * 0.32); ctx.stroke();
      if (num(o.maxHp, 0) > 0) {
        const bw = o.r * 2.1;
        progressBar(ctx, -bw / 2, -o.r * 1.32, bw, 4 * s, Math.max(0, o.hp / o.maxHp), '#c47bff');
      }
    }
    ctx.restore();
  }
}

// 手动暴走大招按钮（仅手动模式且满能量时高亮呼吸显示）
function drawOverdriveBtn(ctx, scene) {
  const g = scene.game;
  if (!g || g.overdriveMode !== 'manual' || g.overdrive > 0) return;
  const r = overdriveBtnRect(scene);
  const s = playScale(scene.app);
  const ready = g.charge >= 100;
  if (!ready && g.charge < 15) return;
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  const pulse = ready ? (0.5 + Math.sin(num(scene.t, 0) * 8) * 0.5) : 0;
  ctx.save();
  if (ready) {
    ctx.fillStyle = 'rgba(110,224,255,' + (0.2 + pulse * 0.25).toFixed(2) + ')';
    ctx.beginPath(); ctx.arc(cx, cy, r.r + 6 * s + pulse * 4 * s, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = ready ? '#1e4e7c' : 'rgba(14,18,46,0.72)';
  ctx.strokeStyle = ready ? '#8fe3ff' : 'rgba(201,150,46,0.45)';
  ctx.lineWidth = ready ? 2.4 * s : 1.5 * s;
  ctx.beginPath(); ctx.arc(cx, cy, r.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  if (!ready) {
    ctx.strokeStyle = '#ffe27a'; ctx.lineWidth = 3 * s;
    ctx.beginPath(); ctx.arc(cx, cy, r.r - 3 * s, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (g.charge / 100)); ctx.stroke();
  }
  ctx.fillStyle = ready ? '#fff5dc' : C.creamDim;
  ctx.font = font((ready ? 13 : 11) * s, 900);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(ready ? '暴走!' : Math.floor(g.charge) + '%', cx, cy + 0.5);
  ctx.restore();
}

// 手动点按落点精准锁敌准星（强化「点哪打哪」视觉回报）
function drawTapMarks(ctx, g, s) {
  for (const m of g.tapMarks) {
    const k = Math.max(0, Math.min(1, m.t / Math.max(0.01, m.dur)));
    const alpha = 1 - k;
    const rad = (24 - k * 10) * s;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = alpha * 0.95;
    ctx.strokeStyle = m.color || '#68f2e8';
    ctx.lineWidth = 2.2 * s;
    ctx.beginPath(); ctx.arc(m.x, m.y, Math.max(4, rad), 0, Math.PI * 2); ctx.stroke();
    const len = 10 * s;
    ctx.beginPath();
    ctx.moveTo(m.x - rad - 3 * s, m.y); ctx.lineTo(m.x - rad + len * 0.5, m.y);
    ctx.moveTo(m.x + rad - len * 0.5, m.y); ctx.lineTo(m.x + rad + 3 * s, m.y);
    ctx.moveTo(m.x, m.y - rad - 3 * s); ctx.lineTo(m.x, m.y - rad + len * 0.5);
    ctx.moveTo(m.x, m.y + rad - len * 0.5); ctx.lineTo(m.x, m.y + rad + 3 * s);
    ctx.stroke();
    ctx.restore();
  }
}

// 大招专属艺术氛围层：融合 Gemini 手绘高光 VFX 法阵/星河/风暴/冰霜 + 动态光影粒子
function drawUltBackdrop(ctx, scene, g, s) {
  const u = g.ultActive;
  const k = Math.max(0, Math.min(1, u.t / Math.max(0.01, u.dur)));
  const fade = k < 0.14 ? k / 0.14 : k > 0.78 ? (1 - k) / 0.22 : 1;
  const t = num(scene.t, 0);
  const v = g.view || g.field;
  const vw = v.right - v.left, vh = v.bottom - v.top;
  const vcx = (v.left + v.right) / 2, vcy = (v.top + v.bottom) / 2;
  const cx = g.pivot.x, cy = g.pivot.y;

  ctx.save();
  ctx.setLineDash([]);

  const moodMap = {
    sword: ['rgba(4,16,24,', 'rgba(16,66,74,'],
    flail: ['rgba(18,5,4,', 'rgba(84,22,8,'],
    boomerang: ['rgba(16,12,4,', 'rgba(78,52,10,'],
    orbit: ['rgba(4,8,24,', 'rgba(38,24,90,'],
    beam: ['rgba(3,9,22,', 'rgba(14,46,92,'],
    drone: ['rgba(4,14,24,', 'rgba(12,60,86,'],
    mine: ['rgba(20,5,4,', 'rgba(92,24,10,'],
  };
  const mood = moodMap[u.id] || moodMap.sword;
  const bg = ctx.createRadialGradient(cx, cy, 24 * s, vcx, vcy, Math.max(vw, vh) * 0.78);
  bg.addColorStop(0, mood[1] + (0.48 * fade).toFixed(2) + ')');
  bg.addColorStop(0.58, mood[0] + (0.76 * fade).toFixed(2) + ')');
  bg.addColorStop(1, mood[0] + (0.88 * fade).toFixed(2) + ')');
  ctx.fillStyle = bg;
  ctx.fillRect(v.left - 80, v.top - 80, vw + 160, vh + 160);

  ctx.globalCompositeOperation = 'lighter';

  if (u.id === 'sword') {
    const gImg = assetOf(scene, 'vfx_ult_galaxy');
    if (gImg && gImg.width > 0) {
      const sz = 430 * s;
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(t * 0.35);
      ctx.globalAlpha = fade * 0.24;
      ctx.drawImage(gImg, -sz / 2, -sz / 2, sz, sz);
      ctx.restore();
    }
    for (let i = 0; i < 3; i++) {
      const ph = (t * 0.55 + i / 3) % 1;
      const R = (68 + ph * 310) * s;
      ctx.strokeStyle = 'rgba(104,242,232,' + ((1 - ph) * 0.22 * fade).toFixed(3) + ')';
      ctx.lineWidth = (2.2 - ph * 1.4) * s;
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
    }
    for (let i = 0; i < 28; i++) {
      const sd = i * 47.3;
      const px = v.left + (((sd * 9.1 - t * (120 + (i % 5) * 35)) % vw) + vw) % vw;
      const py = v.top + (((sd * 13.7 + t * (180 + (i % 4) * 40)) % vh) + vh) % vh;
      ctx.save(); ctx.translate(px, py); ctx.rotate(0.75 + Math.sin(t * 3 + i) * 0.3);
      ctx.fillStyle = i % 4 === 0 ? 'rgba(255,232,140,' + (0.62 * fade).toFixed(2) + ')' : 'rgba(140,255,248,' + (0.52 * fade).toFixed(2) + ')';
      ctx.beginPath(); ctx.ellipse(0, 0, 6.5 * s, 1.4 * s, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  } else if (u.id === 'flail' || u.id === 'mine') {
    const heat = ctx.createLinearGradient(0, v.bottom, 0, v.top);
    heat.addColorStop(0, 'rgba(255,92,22,' + (0.40 * fade).toFixed(2) + ')');
    heat.addColorStop(0.45, 'rgba(180,38,14,' + (0.14 * fade).toFixed(2) + ')');
    heat.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = heat;
    ctx.fillRect(v.left - 40, v.top - 40, vw + 80, vh + 80);
    for (let i = 0; i < 40; i++) {
      const sd = i * 53.7;
      const px = v.left + (((sd * 7.3 + Math.sin(t * 2 + i) * 28) % vw) + vw) % vw;
      const py = v.bottom - (((sd * 11.9 + t * (95 + (i % 6) * 30)) % vh) + vh) % vh;
      const a = (0.35 + 0.52 * (0.5 + 0.5 * Math.sin(t * 9 + i))) * fade;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(255,238,140,' + a.toFixed(2) + ')' : 'rgba(255,110,36,' + a.toFixed(2) + ')';
      ctx.beginPath(); ctx.arc(px, py, (1.4 + (i % 3) * 1.15) * s, 0, Math.PI * 2); ctx.fill();
    }
  } else if (u.id === 'boomerang') {
    // 八荒飓风刃：Gemini 双层逆旋金色剑刃龙卷风
    const cycImg = assetOf(scene, 'vfx_ult_cyclone');
    if (cycImg && cycImg.width > 0) {
      const grow = Math.min(1, k * 4.2);
      const outerSz = (520 + Math.sin(t * 5) * 16) * s * (0.65 + 0.35 * grow);
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(-t * 2.5);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = fade * 0.86;
      ctx.drawImage(cycImg, -outerSz / 2, -outerSz / 2, outerSz, outerSz);
      ctx.restore();
      const innerSz = (290 + Math.cos(t * 7) * 12) * s * (0.7 + 0.3 * grow);
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(t * 3.8);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = fade * 0.24;
      ctx.drawImage(cycImg, -innerSz / 2, -innerSz / 2, innerSz, innerSz);
      ctx.restore();
    } else {
      ctx.save(); ctx.translate(cx, cy);
      for (let i = 0; i < 18; i++) {
        const layer = i / 18;
        ctx.strokeStyle = 'rgba(255,212,96,' + (0.28 * fade).toFixed(2) + ')';
        ctx.lineWidth = (2 + (1 - layer) * 4) * s;
        ctx.beginPath(); ctx.arc(0, 0, (48 + layer * 265) * s, -t * 3 + i, -t * 3 + i + 0.9); ctx.stroke();
      }
      ctx.restore();
    }
    for (let i = 0; i < 24; i++) {
      const a = t * 4.2 + i * 0.52;
      const rad = (90 + (i % 6) * 46) * s;
      ctx.fillStyle = 'rgba(255,244,178,' + (0.65 * fade).toFixed(2) + ')';
      ctx.beginPath(); ctx.arc(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad, (1.6 + (i % 2) * 1.2) * s, 0, Math.PI * 2); ctx.fill();
    }
  } else if (u.id === 'orbit') {
    // 星河陨落阵：Gemini 紫蓝星云圣剑星盘 + 漫天星辉
    const neb1 = ctx.createRadialGradient(cx, cy, 20 * s, cx, cy, 310 * s);
    neb1.addColorStop(0, 'rgba(130,90,255,' + (0.36 * fade).toFixed(2) + ')');
    neb1.addColorStop(0.55, 'rgba(68,146,255,' + (0.18 * fade).toFixed(2) + ')');
    neb1.addColorStop(1, 'rgba(20,20,80,0)');
    ctx.fillStyle = neb1; ctx.beginPath(); ctx.arc(cx, cy, 310 * s, 0, Math.PI * 2); ctx.fill();
    const gImg = assetOf(scene, 'vfx_ult_galaxy');
    if (gImg && gImg.width > 0) {
      const grow = Math.min(1, k * 4.0);
      const sz = (545 + Math.sin(t * 3.5) * 14) * s * (0.68 + 0.32 * grow);
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(t * 0.65);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = fade * 0.88;
      ctx.drawImage(gImg, -sz / 2, -sz / 2, sz, sz);
      ctx.restore();
      const sz2 = 285 * s * (0.72 + 0.28 * grow);
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(-t * 1.15);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = fade * 0.24;
      ctx.drawImage(gImg, -sz2 / 2, -sz2 / 2, sz2, sz2);
      ctx.restore();
    }
    for (let i = 0; i < 46; i++) {
      const sd = i * 71.3;
      const sx = v.left + (((sd * 13.1) % vw) + vw) % vw;
      const sy = v.top + (((sd * 19.7) % vh) + vh) % vh;
      const tw = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(t * 5 + i * 1.7));
      ctx.fillStyle = i % 3 === 0 ? 'rgba(185,220,255,' + (tw * 0.78 * fade).toFixed(2) + ')' : 'rgba(204,162,255,' + (tw * 0.65 * fade).toFixed(2) + ')';
      ctx.beginPath(); ctx.arc(sx, sy, (1.0 + (i % 3) * 0.9) * s, 0, Math.PI * 2); ctx.fill();
    }
  } else if (u.id === 'beam') {
    const pulse = 0.5 + 0.5 * Math.sin(t * 22);
    const sky = ctx.createLinearGradient(0, v.top - 40, 0, v.top + vh * 0.46);
    sky.addColorStop(0, 'rgba(92,196,255,' + ((0.24 + pulse * 0.22) * fade).toFixed(2) + ')');
    sky.addColorStop(1, 'rgba(12,32,68,0)');
    ctx.fillStyle = sky;
    ctx.fillRect(v.left - 40, v.top - 40, vw + 80, vh * 0.54);
    for (let i = 0; i < 5; i++) {
      const rx = v.left + (i / 4) * vw + Math.sin(t * 0.8 + i) * 18 * s;
      const ry = v.top + 38 * s + (i % 2) * 28 * s;
      const cg = ctx.createRadialGradient(rx, ry, 10 * s, rx, ry, 145 * s);
      cg.addColorStop(0, 'rgba(150,236,255,' + ((0.18 + pulse * 0.1) * fade).toFixed(2) + ')');
      cg.addColorStop(1, 'rgba(20,52,110,0)');
      ctx.fillStyle = cg;
      ctx.beginPath(); ctx.arc(rx, ry, 145 * s, 0, Math.PI * 2); ctx.fill();
    }
  } else if (u.id === 'drone') {
    // 极寒歼灭阵：Gemini 巨大旋转冰晶雪花阵 + 四角战术锁定角标
    const fImg = assetOf(scene, 'vfx_ult_frost');
    if (fImg && fImg.width > 0) {
      const sz = (500 + Math.sin(t * 3) * 14) * s * (0.68 + 0.32 * Math.min(1, k * 4));
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(t * 0.48);
      ctx.globalAlpha = fade * 0.44;
      ctx.drawImage(fImg, -sz / 2, -sz / 2, sz, sz);
      ctx.restore();
    }
    ctx.strokeStyle = 'rgba(124,232,255,' + (0.58 * fade).toFixed(2) + ')';
    ctx.lineWidth = 2.2 * s;
    const m = 28 * s, L = 34 * s;
    const corners = [
      [v.left + m, v.top + m + 75 * s, 1, 1],
      [v.right - m, v.top + m + 75 * s, -1, 1],
      [v.left + m, v.bottom - m - 35 * s, 1, -1],
      [v.right - m, v.bottom - m - 35 * s, -1, -1],
    ];
    for (const [bx, by, dx, dy] of corners) {
      ctx.beginPath();
      ctx.moveTo(bx, by + dy * L); ctx.lineTo(bx, by); ctx.lineTo(bx + dx * L, by);
      ctx.stroke();
    }
    for (let i = 0; i < 24; i++) {
      const sd = i * 61.7;
      const fx = v.left + (((sd * 9.3 + t * 24) % vw) + vw) % vw;
      const fy = v.top + (((sd * 14.1 + t * (40 + (i % 4) * 18)) % vh) + vh) % vh;
      ctx.fillStyle = 'rgba(195,248,255,' + (0.48 * fade).toFixed(2) + ')';
      ctx.beginPath(); ctx.arc(fx, fy, (1.6 + (i % 3) * 1.1) * s, 0, Math.PI * 2); ctx.fill();
    }
  }

  // 外缘极细速度线
  ctx.save();
  ctx.translate(vcx, vcy);
  const maxR = Math.max(vw, vh) * 0.8;
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2 + Math.sin(t * 9 + i) * 0.02;
    const len = (66 + ((i * 37) % 64)) * s;
    const r0 = maxR - len;
    ctx.strokeStyle = i % 2 === 0 ? (u.glow || '#ffffff') : (u.color || '#68f2e8');
    ctx.globalAlpha = fade * (0.12 + (i % 3) * 0.06);
    ctx.lineWidth = (1.0 + (i % 2) * 1.0) * s;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
    ctx.lineTo(Math.cos(a) * (maxR + 30 * s), Math.sin(a) * (maxR + 30 * s));
    ctx.stroke();
  }
  ctx.restore();
  ctx.restore();
}

// 满屏大招世界空间特效：全面接入 8 张 Gemini 手绘 AAA 特效贴图（lighter 叠加，零接缝零白边）
function drawUltFx(ctx, scene, g, s) {
  const swordImg = assetOf(scene, 'vfx_ult_sword');
  const slashImg = assetOf(scene, 'vfx_ult_slash');
  const meteorImg = assetOf(scene, 'vfx_ult_meteor');
  const frostImg = assetOf(scene, 'vfx_ult_frost');
  const nukeImg = assetOf(scene, 'vfx_ult_nuke');
  const glaiveImg = assetOf(scene, 'weapon_glaive');
  const orbitImg = assetOf(scene, 'weapon_orbit');

  for (const f of g.ultFx) {
    const k = Math.max(0, Math.min(1, f.t / Math.max(0.01, f.dur)));
    const alpha = Math.max(0, 1 - k * k);

    if (f.kind === 'slash') {
      if (slashImg && slashImg.width > 0) {
        const len = (f.len || 160 * s) * (0.85 + k * 0.35);
        const h = len * (slashImg.height / slashImg.width);
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate(f.ang + (k - 0.5) * 0.14);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = Math.max(0, 1 - k * 1.05);
        ctx.drawImage(slashImg, -len / 2, -h / 2, len, h);
        ctx.restore();
      } else {
        ctx.save();
        ctx.translate(f.x, f.y); ctx.rotate(f.ang);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = Math.max(0, 1 - k);
        ctx.fillStyle = f.color || '#68f2e8';
        const half = (f.len || 160 * s) * 0.5;
        ctx.beginPath(); ctx.moveTo(-half, 0); ctx.quadraticCurveTo(0, -6 * s, half, 0); ctx.quadraticCurveTo(0, 6 * s, -half, 0); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
    } else if (f.kind === 'giantSword') {
      const glowA = k < 0.72 ? 1 : (1 - k) / 0.28;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const pw = 80 * s * glowA;
      const pg = ctx.createLinearGradient(f.x - pw, 0, f.x + pw, 0);
      pg.addColorStop(0, 'rgba(80,235,230,0)');
      pg.addColorStop(0.42, 'rgba(90,235,230,' + (0.14 * glowA).toFixed(2) + ')');
      pg.addColorStop(0.5, 'rgba(210,255,252,' + (0.24 * glowA).toFixed(2) + ')');
      pg.addColorStop(0.58, 'rgba(90,235,230,' + (0.14 * glowA).toFixed(2) + ')');
      pg.addColorStop(1, 'rgba(80,235,230,0)');
      ctx.fillStyle = pg;
      ctx.fillRect(f.x - pw, f.y - 540 * s, pw * 2, 580 * s);
      const gg = ctx.createRadialGradient(f.x, f.y + 40 * s, 10 * s, f.x, f.y + 40 * s, 175 * s);
      gg.addColorStop(0, 'rgba(130,248,242,' + (0.24 * glowA).toFixed(2) + ')');
      gg.addColorStop(0.5, 'rgba(56,204,200,' + (0.12 * glowA).toFixed(2) + ')');
      gg.addColorStop(1, 'rgba(56,204,200,0)');
      ctx.fillStyle = gg;
      ctx.beginPath(); ctx.arc(f.x, f.y + 40 * s, 175 * s, 0, Math.PI * 2); ctx.fill();
      if (swordImg && swordImg.width > 0) {
        const sh = 420 * s;
        const sw = sh * (swordImg.width / swordImg.height);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = glowA * 0.96;
        ctx.drawImage(swordImg, f.x - sw / 2, f.y - sh * 0.56, sw, sh);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = glowA * 0.16;
        ctx.drawImage(swordImg, f.x - sw * 0.54, f.y - sh * 0.58, sw * 1.08, sh * 1.04);
      }
      ctx.restore();
    } else if (f.kind === 'sword') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.translate(f.x, f.y); ctx.rotate(f.ang);
      const tLen = 148 * s;
      const tg = ctx.createLinearGradient(-tLen, 0, 12 * s, 0);
      tg.addColorStop(0, 'rgba(80,238,232,0)');
      tg.addColorStop(0.62, 'rgba(104,242,232,' + (0.52 * (1 - k * 0.3)).toFixed(2) + ')');
      tg.addColorStop(1, 'rgba(240,255,255,' + (0.85 * (1 - k * 0.2)).toFixed(2) + ')');
      ctx.fillStyle = tg;
      ctx.beginPath();
      ctx.moveTo(-tLen, 0); ctx.lineTo(0, -3.2 * s); ctx.lineTo(14 * s, 0); ctx.lineTo(0, 3.2 * s);
      ctx.closePath(); ctx.fill();
      if (swordImg && swordImg.width > 0) {
        ctx.rotate(-Math.PI / 2);
        const sh = 86 * s;
        const sw = sh * (swordImg.width / swordImg.height);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 0.94 * (1 - k * 0.15);
        ctx.drawImage(swordImg, -sw / 2, -sh * 0.55, sw, sh);
      }
      ctx.restore();
    } else if (f.kind === 'meteor') {
      const drop = Math.max(0, 1 - k * 2.8);
      if (k < 0.55) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const bp = 1 - k / 0.55;
        const pw = f.r * 0.44;
        const pg = ctx.createLinearGradient(f.x - pw, 0, f.x + pw, 0);
        pg.addColorStop(0, 'rgba(255,100,20,0)');
        pg.addColorStop(0.42, 'rgba(255,156,48,' + (0.36 * bp).toFixed(2) + ')');
        pg.addColorStop(0.5, 'rgba(255,248,200,' + (0.62 * bp).toFixed(2) + ')');
        pg.addColorStop(0.58, 'rgba(255,156,48,' + (0.36 * bp).toFixed(2) + ')');
        pg.addColorStop(1, 'rgba(255,100,20,0)');
        ctx.fillStyle = pg;
        ctx.fillRect(f.x - pw, f.y - 460 * s, pw * 2, 460 * s);
        ctx.restore();
      }
      if (meteorImg && meteorImg.width > 0) {
        const size = f.r * (f.mega ? 2.15 : 2.0) * (0.45 + Math.min(1, k * 2.2) * 0.62);
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate((f.x * 0.01) + k * 0.25);
        ctx.globalAlpha = Math.min(1, (1 - k * 0.88) * 1.15);
        // source-over 保留暗黑熔岩陨石的立体厚重感，再用 lighter 叠加烈焰冲击波
        ctx.drawImage(meteorImg, -size / 2, -size / 2, size, size);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = alpha * 0.52;
        ctx.drawImage(meteorImg, -size * 0.56, -size * 0.56, size * 1.12, size * 1.12);
        ctx.restore();
      } else {
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        const rad = f.r * (0.32 + k * 0.72);
        const mg = ctx.createRadialGradient(f.x, f.y, rad * 0.06, f.x, f.y, rad);
        mg.addColorStop(0, 'rgba(255,252,220,' + (0.9 * alpha).toFixed(2) + ')');
        mg.addColorStop(0.45, 'rgba(255,120,30,' + (0.55 * alpha).toFixed(2) + ')');
        mg.addColorStop(1, 'rgba(180,20,8,0)');
        ctx.fillStyle = mg; ctx.beginPath(); ctx.arc(f.x, f.y, rad, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
      if (drop > 0.01) {
        const my = f.y - drop * 280 * s;
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        const cr = (f.mega ? 54 : 30) * s;
        const cg = ctx.createRadialGradient(f.x, my, cr * 0.1, f.x, my, cr * 2.0);
        cg.addColorStop(0, 'rgba(255,255,242,1)');
        cg.addColorStop(0.45, 'rgba(255,168,52,0.88)');
        cg.addColorStop(1, 'rgba(255,60,16,0)');
        ctx.fillStyle = cg; ctx.beginPath(); ctx.arc(f.x, my, cr * 2.0, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
    } else if (f.kind === 'glaive') {
      const isOrbit = f.ultId === 'orbit';
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = isOrbit ? 'rgba(140,204,255,0.46)' : 'rgba(255,222,110,0.46)';
      ctx.lineWidth = 3.0 * s; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(g.pivot.x, g.pivot.y, Math.hypot(f.x - g.pivot.x, f.y - g.pivot.y), f.ang - 0.85, f.ang); ctx.stroke();
      ctx.restore();
      const bImg = isOrbit ? orbitImg : glaiveImg;
      if (bImg && bImg.width > 0) {
        const sz = (isOrbit ? 44 : 52) * s;
        ctx.save();
        ctx.translate(f.x, f.y); ctx.rotate(f.spin);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.35;
        ctx.drawImage(bImg, -sz * 0.62, -sz * 0.62, sz * 1.24, sz * 1.24);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 0.94;
        ctx.drawImage(bImg, -sz / 2, -sz / 2, sz, sz);
        ctx.restore();
      }
    } else if (f.kind === 'ring') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const rr = f.r * (0.38 + k * 0.65);
      ctx.strokeStyle = f.color || '#78b8ff';
      ctx.globalAlpha = alpha * 0.42;
      ctx.lineWidth = (5.0 - k * 3.5) * s;
      ctx.beginPath(); ctx.arc(f.x, f.y, rr, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.globalAlpha = alpha * 0.40;
      ctx.lineWidth = 1.2 * s;
      ctx.beginPath(); ctx.arc(f.x, f.y, rr * 0.97, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    } else if (f.kind === 'missile') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.translate(f.x, f.y); ctx.rotate(f.ang);
      const tLen = 96 * s;
      const mg = ctx.createLinearGradient(-tLen, 0, 12 * s, 0);
      mg.addColorStop(0, 'rgba(104,212,255,0)');
      mg.addColorStop(0.55, 'rgba(110,224,255,0.62)');
      mg.addColorStop(1, 'rgba(240,255,255,0.96)');
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.moveTo(-tLen, 0); ctx.lineTo(-4 * s, -3.6 * s); ctx.lineTo(14 * s, 0); ctx.lineTo(-4 * s, 3.6 * s);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(15 * s, 0); ctx.lineTo(2 * s, -4.2 * s); ctx.lineTo(-3 * s, 0); ctx.lineTo(2 * s, 4.2 * s);
      ctx.closePath(); ctx.fill();
      ctx.restore();
      if (k > 0.45 && frostImg && frostImg.width > 0) {
        const bk = (k - 0.45) / 0.55;
        const sz = (56 + bk * 124) * s;
        ctx.save();
        ctx.translate(f.tx, f.ty); ctx.rotate(bk * 0.5 + f.tx * 0.01);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = Math.sin(bk * Math.PI) * 0.96;
        ctx.drawImage(frostImg, -sz / 2, -sz / 2, sz, sz);
        ctx.restore();
      }
    } else if (f.kind === 'nuke') {
      if (nukeImg && nukeImg.width > 0) {
        const sz = f.r * (f.mega ? 2.45 : 2.1) * (0.42 + k * 0.72);
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate((f.x * 0.02) + k * 0.45);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = Math.min(1, alpha * 0.92);
        ctx.drawImage(nukeImg, -sz / 2, -sz / 2, sz, sz);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = alpha * (f.mega ? 0.42 : 0.20);
        ctx.drawImage(nukeImg, -sz * 0.58, -sz * 0.58, sz * 1.16, sz * 1.16);
        ctx.restore();
      } else {
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        const rr = f.r * (0.35 + k * 0.72);
        const ng = ctx.createRadialGradient(f.x, f.y, rr * 0.05, f.x, f.y, rr);
        ng.addColorStop(0, 'rgba(255,252,226,' + (0.85 * alpha).toFixed(2) + ')');
        ng.addColorStop(0.5, 'rgba(255,142,36,' + (0.5 * alpha).toFixed(2) + ')');
        ng.addColorStop(1, 'rgba(120,16,8,0)');
        ctx.fillStyle = ng; ctx.beginPath(); ctx.arc(f.x, f.y, rr, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = 'rgba(255,196,96,' + (alpha * 0.26).toFixed(2) + ')';
      ctx.lineWidth = (f.mega ? 9 : 5) * s;
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (0.42 + k * 0.74), 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
  }
}

// 大招释放时的极简通透水墨流光横幅（无廉价黑底霓虹框）
function drawUltBanner(ctx, scene) {
  const g = scene.game;
  const u = g && g.ultActive;
  if (!u || scene.overlay) return;
  const app = scene.app;
  const s = playScale(app);
  const k = Math.max(0, Math.min(1, u.t / Math.max(0.01, u.dur)));
  const fade = k < 0.12 ? k / 0.12 : k > 0.78 ? (1 - k) / 0.22 : 1;
  ctx.save();
  if (u.flash > 0.01) {
    ctx.fillStyle = u.glow || '#ffffff';
    ctx.globalAlpha = Math.min(0.55, u.flash * 0.55);
    ctx.fillRect(0, 0, app.w, app.h);
  }
  ctx.globalAlpha = fade * 0.26;
  const vg = ctx.createRadialGradient(app.w / 2, app.h / 2, app.w * 0.24, app.w / 2, app.h / 2, app.h * 0.72);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, u.color || '#ffe27a');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, app.w, app.h);
  if (k < 0.62) {
    const ba = k < 0.1 ? k / 0.1 : Math.max(0, 1 - Math.max(0, k - 0.30) / 0.32);
    const drift = k < 0.12 ? (1 - k / 0.12) * -32 * s : 0;
    const by = app.safeTop + 128 * s;
    ctx.globalAlpha = ba;
    const hg = ctx.createLinearGradient(0, by, app.w, by);
    hg.addColorStop(0, 'rgba(0,0,0,0)');
    hg.addColorStop(0.5, 'rgba(6,10,22,0.58)');
    hg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = hg;
    ctx.fillRect(0, by - 30 * s, app.w, 60 * s);
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const lg = ctx.createLinearGradient(app.w * 0.1, by, app.w * 0.9, by);
    lg.addColorStop(0, 'rgba(255,255,255,0)');
    lg.addColorStop(0.5, u.color || '#ffe27a');
    lg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = lg;
    ctx.fillRect(app.w * 0.08 + drift, by - 1 * s, app.w * 0.84, 2.2 * s);
    ctx.restore();
    const spaced = (u.name || '').split('').join('  ');
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = font(31 * s, 900);
    ctx.fillStyle = u.color || '#68f2e8';
    ctx.globalAlpha = ba * 0.44;
    ctx.fillText(spaced, app.w / 2 + drift, by - 6 * s + 2 * s);
    ctx.globalAlpha = ba;
    ctx.fillStyle = '#fffef8';
    ctx.fillText(spaced, app.w / 2 + drift, by - 6 * s);
    if (u.sub) {
      ctx.fillStyle = u.glow || '#e8faff';
      ctx.font = font(11.5 * s, 700);
      ctx.globalAlpha = ba * 0.9;
      ctx.fillText(u.sub.split('').join(' '), app.w / 2 + drift, by + 20 * s);
    }
  }
  ctx.restore();
}

// 左下角满屏大招按钮：就绪时发光直放；空槽且允许看广告时提示「看广告解锁」
function drawUltBtn(ctx, scene) {
  const g = scene.game;
  if (!g || scene.overlay || g.state !== 'aim') return;
  const def = g.ultDef || ULTIMATES.flail;
  const r = ultBtnRect(scene);
  const s = playScale(scene.app);
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  const fairMode = scene.mode === 'daily' || scene.mode === 'challenge';
  const ready = g.ultCharges > 0;
  const canAd = !fairMode && !ready && g.ultAdLeft > 0 && scene.app.platform.hasRewardedAd();
  const pct = Math.max(0, Math.min(1, (g.ultCharge || 0) / 100));
  const active = !!g.ultActive;
  const pulse = (ready || canAd) ? (0.5 + Math.sin(num(scene.t, 0) * (ready ? 8.5 : 4.2)) * 0.5) : 0;
  ctx.save();
  if (ready || active) {
    ctx.fillStyle = def.color + '44';
    ctx.beginPath(); ctx.arc(cx, cy, r.r + (6 + pulse * 5) * s, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = active ? 'rgba(40,48,80,0.5)' : ready ? '#1e2c52' : canAd ? '#2b1e48' : 'rgba(14,18,44,0.72)';
  ctx.strokeStyle = ready ? def.color : canAd ? '#ffe27a' : 'rgba(201,150,46,0.38)';
  ctx.lineWidth = (ready ? 2.6 : canAd ? 2.0 : 1.4) * s;
  ctx.beginPath(); ctx.arc(cx, cy, r.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  if (!ready && pct > 0.01) {
    ctx.strokeStyle = def.color;
    ctx.lineWidth = 3 * s;
    ctx.beginPath(); ctx.arc(cx, cy, r.r - 3.2 * s, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct); ctx.stroke();
  }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (active) {
    ctx.fillStyle = def.glow || '#fff8e8';
    ctx.font = font(11.5 * s, 900);
    ctx.fillText(def.short, cx, cy - 6 * s);
    ctx.fillStyle = def.color;
    ctx.font = font(8.8 * s, 800);
    ctx.fillText('释放中', cx, cy + 10 * s);
  } else if (ready) {
    ctx.fillStyle = def.glow || '#fff8e8';
    ctx.font = font(12.5 * s, 900);
    ctx.fillText(def.short, cx, cy - 6 * s);
    ctx.fillStyle = '#ffe27a';
    ctx.font = font(9.5 * s, 800);
    ctx.fillText(g.ultCharges > 1 ? '×' + g.ultCharges + ' 释放' : '大招!', cx, cy + 10 * s);
  } else if (canAd) {
    ctx.fillStyle = '#ffe27a';
    ctx.font = font(11 * s, 900);
    ctx.fillText(def.short, cx, cy - 8 * s);
    ctx.fillStyle = '#fff5dc';
    ctx.font = font(8.6 * s, 700);
    ctx.fillText('▶ 看广告', cx, cy + 8 * s);
  } else {
    ctx.fillStyle = C.creamDim;
    ctx.font = font(10.5 * s, 800);
    ctx.fillText(def.short, cx, cy - 6 * s);
    ctx.font = font(9.2 * s, 700);
    ctx.fillText(Math.floor(pct * 100) + '%', cx, cy + 9 * s);
  }
  ctx.restore();
}

// 非阻塞黑市契约限时双选项横幅
function drawContractBanner(ctx, scene) {
  const g = scene.game;
  const cr = contractRects(scene);
  if (!cr || !g || !g.contractOffer) return;
  const s = playScale(scene.app);
  const p = cr.panel;
  ctx.save();
  woodPanel(ctx, p.x, p.y, p.w, p.h, { radius: 12, top: '#312056', bottom: '#17102e', rim: '#c47bff' });
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#e5beff'; ctx.font = font(11 * s, 900);
  ctx.fillText('黑市契约 · 限时 ' + Math.max(0, Math.ceil(g.contractOffer.timer)) + 's', p.x + 12 * s, p.y + 14 * s);
  ctx.textAlign = 'center'; ctx.fillStyle = C.creamDim; ctx.font = font(12 * s, 800);
  ctx.fillText('×', cr.close.x + cr.close.w / 2, cr.close.y + cr.close.h / 2 + 0.5);
  for (const c of cr.cards) {
    const def = CONTRACT_BY_ID[c.id];
    if (!def) continue;
    ctx.fillStyle = 'rgba(10,12,34,0.82)';
    roundRect(ctx, c.x, c.y, c.w, c.h, 8 * s); ctx.fill();
    ctx.strokeStyle = def.color + 'cc'; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = def.color; ctx.font = font(11.5 * s, 900);
    ctx.fillText(def.name, c.x + c.w / 2, c.y + 16 * s);
    ctx.fillStyle = C.creamDim; ctx.font = font(9.2 * s, 600);
    ctx.fillText(def.desc, c.x + c.w / 2, c.y + 34 * s);
  }
  ctx.restore();
}

exports.drawSwing = drawSwing;
exports.drawCombo = drawCombo;
exports.drawResumeHint = drawResumeHint;
exports.drawClearBanner = drawClearBanner;
exports.drawStick = drawStick;
exports.drawSwingGuide = drawSwingGuide;
exports.drawFingerHint = drawFingerHint;
exports.drawPlayToast = drawPlayToast;
exports.drawOverdriveBtn = drawOverdriveBtn;
exports.drawUltBanner = drawUltBanner;
exports.drawUltBtn = drawUltBtn;
exports.drawContractBanner = drawContractBanner;
exports.STICK_LOOK = STICK_LOOK;
};

// ---- src/scenes/playLayout.js ----
__modules[29] = function(exports) {
// 对局画面的布局：按钮和选项的位置，以及点击判定。
// 单独放在一个文件里，是因为 swing.js、swingDraw.js、playOverlays.js 都要用到这些位置，
// 而它们之间不应该互相引用。

// 屏幕缩放系数：竖屏手机按屏宽比例，宽屏或矮屏同时受限于屏高，避免弹层和 HUD 溢出
function playScale(app) {
  const sw = app.w / 375;
  const sh = app.h > 0 ? app.h / 660 : sw;
  return Math.min(sw, sh, 1.35);
}

// 点是否落在矩形范围内
function inside(r, x, y) {
  return !!r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

// 暂停按钮的位置：避开右上角的胶囊按钮
function pauseRect(scene) {
  const app = scene.app;
  const s = playScale(app);
  const size = 40 * s;
  return { x: app.w - app.capsuleRight - size - 12 * s, y: app.safeTop + 10 * s, w: size, h: size };
}

// 升级界面里属性卡片的排列：两列，高度固定。
// 每次最多四项，排成两行两列；卡片比原来高，图标、名称、说明各自占一行，四项在小屏上也放得下。
// 一屏放得下时整体居中；放不下（以后选项变多时）就排成可以上下滑动的长列表。
// scene.attrScroll 是已经向上滑过的像素数。
const ATTR_CARD_H = 190;

function attrRects(scene, ids) {
  const app = scene.app;
  const s = playScale(app);
  const top = app.safeTop + 58 * s;
  const bottom = app.h - app.safeBottom - 46 * s;
  const n = Math.max(1, ids.length);
  const rows = Math.ceil(n / 2);
  const gap = 10 * s;
  const w = Math.min(app.w * 0.92, 350 * s);
  const cw = (w - gap) / 2;
  const ch = ATTR_CARD_H * s;
  const x0 = (app.w - w) / 2;
  const totalH = rows * ch + gap * (rows - 1);
  const room = bottom - top;
  // 可滚动的距离：内容比可用高度多出来的部分
  const maxScroll = Math.max(0, totalH - room);
  const scroll = Math.max(0, Math.min(maxScroll, scene.attrScroll || 0));
  const y0 = totalH > room ? top - scroll : (top + bottom) / 2 - totalH / 2;
  return ids.map((id, i) => ({ id, x: x0 + (i % 2) * (cw + gap), y: y0 + Math.floor(i / 2) * (ch + gap), w: cw, h: ch }));
}

// 升级界面里卡片可以占用的区域：标题下方到底部提示上方
function attrBand(scene) {
  const app = scene.app;
  const s = playScale(app);
  return { top: app.safeTop + 58 * s, bottom: app.h - app.safeBottom - 46 * s };
}

// 升级界面还能向上滑动多少像素。
// 固定按「还没滚动」的状态来量：卡片位置本身会随滚动上移，如果带着当前滚动值去量，
// 量出来的剩余距离会越滑越小，刚设好的滚动值又被它夹回去，列表就永远滑不动
function attrMaxScroll(scene) {
  const saved = scene.attrScroll;
  scene.attrScroll = 0;
  let value;
  try {
    const rects = attrRects(scene, scene.battle.choices.map(c => c.id));
    value = Math.max(0, Math.max(...rects.map(r => r.y + r.h)) - attrBand(scene).bottom);
  } finally {
    scene.attrScroll = saved;
  }
  return value;
}

function attrLayout(scene) {
  const rects = attrRects(scene, scene.battle.choices.map(c => c.id));
  return { rects, rows: Math.ceil(rects.length / 2), gap: rects.length > 1 ? rects[1].x - rects[0].x - rects[0].w : 0 };
}

// 三选一与僵尸王二选一里，每个选项的位置
function choiceRects(scene) {
  const app = scene.app;
  const s = playScale(app);
  const b = scene.battle;
  if (b.state === 'bossChoice') {
    const gap = 12 * s;
    const w = (Math.min(app.w * 0.92, 350 * s) - gap) / 2;
    const h = 210 * s;
    const x0 = (app.w - (w * 2 + gap)) / 2;
    const y = (app.h - h) / 2 - 16 * s;
    return b.choices.map((id, i) => ({ id, x: x0 + i * (w + gap), y, w, h }));
  }
  if (scene.game) return attrRects(scene, b.choices.map(c => c.id));
  const w = Math.min(app.w * 0.92, 350 * s);
  const h = 104 * s, gap = 12 * s;
  const x = (app.w - w) / 2;
  const y0 = (app.h - (h * 3 + gap * 2)) / 2 - 20 * s;
  return b.choices.map((c, i) => ({ id: c.id, x, y: y0 + i * (h + gap), w, h }));
}

// 点中了哪个选项；没点中时返回 null。
// 升级界面的列表可以滚动：卡片被标题或底部提示遮住的那一部分露不出来，点在那里不算点中卡片
function hitChoice(scene, x, y) {
  const scrolling = !!scene.game && scene.battle.state === 'levelup';
  const band = scrolling ? attrBand(scene) : null;
  for (const r of choiceRects(scene)) {
    if (!inside(r, x, y)) continue;
    if (band && (y < band.top || y > band.bottom)) continue;
    return r.id;
  }
  return null;
}

// 结算面板上「分享战绩」按钮的位置：做成标题右侧的一枚圆形小按钮，不占内容区
function shareRect(scene, panelTop, sOpt) {
  const app = scene.app;
  const s = sOpt || playScale(app);
  const w = Math.min(app.w * 0.86, 340 * s);
  const size = 38 * s;
  return { x: (app.w - w) / 2 + w - 16 * s - size, y: panelTop + 21 * s, w: size, h: size };
}

// 升级界面底部「刷新强化」按钮的位置：坐在卡片区下沿与安全区之间，不压住任何卡片
function rerollRect(scene) {
  const app = scene.app;
  const s = playScale(app);
  const w = Math.min(app.w * 0.48, 168 * s);
  const h = 34 * s;
  const clipBottom = app.h - app.safeBottom - 46 * s;
  return { x: (app.w - w) / 2, y: clipBottom + 7 * s, w, h };
}

// 手动暴走按钮：右下角圆形大招键（仅手动模式且能量攒满时亮起可点）
function overdriveBtnRect(scene) {
  const app = scene.app;
  const s = playScale(app);
  const r = 30 * s;
  return { x: app.w - Math.max(14, app.w * 0.04) - r * 2, y: app.h - app.safeBottom - r * 2 - 22 * s, w: r * 2, h: r * 2, r };
}

// 满屏大招按钮：左下角圆形技能键（与右下角手动暴走对称，留出足够中心操作空间）
function ultBtnRect(scene) {
  const app = scene.app;
  const s = playScale(app);
  const r = 30 * s;
  return { x: Math.max(14, app.w * 0.04), y: app.h - app.safeBottom - r * 2 - 22 * s, w: r * 2, h: r * 2, r };
}

// 非阻塞黑市契约横幅与两个选项卡片位置（贴在顶部 HUD 下方，不影响摇杆操作）
function contractRects(scene) {
  const app = scene.app;
  const s = playScale(app);
  const g = scene.game;
  const offer = g && g.contractOffer;
  if (!offer || !offer.choices || !offer.choices.length) return null;
  if (g.shots && g.shots.some(sh => sh.boss && !sh.dead)) return null;
  const w = Math.min(app.w - 24 * s, 350 * s);
  const h = 84 * s;
  const x = (app.w - w) / 2;
  const hasPill = !!scene.modeLabel || scene.target > 0;
  const y = app.safeTop + (hasPill ? 120 : 92) * s;
  const gap = 8 * s;
  const cw = (w - 24 * s - gap) / 2;
  return {
    panel: { x, y, w, h },
    close: { x: x + w - 26 * s, y: y + 4 * s, w: 22 * s, h: 20 * s },
    cards: offer.choices.map((id, i) => ({ id, x: x + 12 * s + i * (cw + gap), y: y + 26 * s, w: cw, h: 48 * s })),
  };
}

// 暂停面板内暴走模式切换胶囊位置
function pauseOverdriveRect(scene) {
  const R = overlayRects(scene);
  const s = R.s;
  const w = 132 * s, h = 24 * s;
  return { x: (scene.app.w - w) / 2, y: R.panel.y + 198 * s, w, h };
}

// 弹层上的按钮位置
function overlayRects(scene) {
  const app = scene.app;
  const canDouble = scene.overlay === 'result' && !scene.doubled && app.platform.hasRewardedAd();
  const rows = scene.overlay === 'result' ? 2 + (canDouble ? 1 : 0) : 2;
  let baseH;
  if (scene.overlay === 'result') {
    // 面板高度按内容撑开：金币行下面可能有战报亮点条、成就、每日挑战、好友挑战几行，按钮数量也随广告入口变化。
    const res = scene.result;
    const nLines = res && res.lines ? res.lines.length : 0;
    const baseEnd = nLines ? 294 + nLines * 32 : 284;
    baseH = baseEnd + 20 + rows * 52 + (rows - 1) * 12 + 24;
  } else if (scene.overlay === 'pause') {
    baseH = scene.game && scene.game.stats ? 386 : 230;
  } else {
    baseH = scene.overlay === 'revive' ? 360 : 230;
  }
  const availH = Math.max(180, app.h - app.safeTop - app.safeBottom - 16);
  const s = Math.min(playScale(app), availH / baseH);
  const w = Math.min(app.w * 0.86, 340 * s);
  const bw = w - 48 * s, bh = 52 * s;
  const bx = (app.w - bw) / 2;
  const ph = baseH * s;
  const minY = app.safeTop + 8;
  const maxY = Math.max(minY, app.h - app.safeBottom - ph - 8);
  const py = Math.max(minY, Math.min(maxY, (app.h - ph) / 2));
  // 按钮从面板底部往上排
  const y0 = py + ph - 24 * s - rows * bh - (rows - 1) * 12 * s;
  const row = i => ({ x: bx, y: y0 + i * (bh + 12 * s), w: bw, h: bh });
  if (scene.overlay === 'pause') return { s, panel: { x: (app.w - w) / 2, y: py, w, h: ph }, resume: row(0), home: row(1) };
  if (scene.overlay === 'revive') return { s, panel: { x: (app.w - w) / 2, y: py, w, h: ph }, revive: row(0), giveup: row(1) };
  return { s, panel: { x: (app.w - w) / 2, y: py, w, h: ph }, again: row(0), double: canDouble ? row(1) : null, home: row(rows - 1), share: shareRect(scene, py, s) };
}

// 点中了弹层上的哪个按钮
function hitOverlay(scene, x, y) {
  const R = overlayRects(scene);
  for (const k of ['resume', 'again', 'double', 'home', 'share', 'revive', 'giveup']) if (R[k] && inside(R[k], x, y)) return k;
  return null;
}

exports.playScale = playScale;
exports.inside = inside;
exports.pauseRect = pauseRect;
exports.attrRects = attrRects;
exports.attrBand = attrBand;
exports.attrMaxScroll = attrMaxScroll;
exports.attrLayout = attrLayout;
exports.choiceRects = choiceRects;
exports.hitChoice = hitChoice;
exports.shareRect = shareRect;
exports.rerollRect = rerollRect;
exports.overdriveBtnRect = overdriveBtnRect;
exports.ultBtnRect = ultBtnRect;
exports.contractRects = contractRects;
exports.pauseOverdriveRect = pauseOverdriveRect;
exports.overlayRects = overlayRects;
exports.hitOverlay = hitOverlay;
exports.ATTR_CARD_H = ATTR_CARD_H;
};

// ---- src/scenes/swing.js ----
__modules[30] = function(exports) {
// 《向僵尸抡锤》的对局场景：状态、输入与事件处理。绘制在 swingDraw.js，弹层沿用 playOverlays.js。
// 一次对局从 enter() 开始，到结算弹层里的「再来一局」或「回到主页」结束。

const { Swing } = __require(25);
const { inside, pauseRect, hitChoice, hitOverlay, overlayRects, choiceRects, attrMaxScroll, attrBand, playScale, rerollRect, overdriveBtnRect, ultBtnRect, contractRects, pauseOverdriveRect } = __require(29);
const { Particles } = __require(22);
const { Save } = __require(6);
const { SWING, DIFFICULTY_BY_ID, SPECIAL_MODES } = __require(7);
const { dailyFinish } = __require(27);
const { stageOf } = __require(26);
const { settleChallenge, challengeTitle, buildChallengeQuery } = __require(14);

let seedSerial = 0;
// 普通对局的种子按时间取；串一个序号，保证同一毫秒里连开的两局也不一样
function freshSeed() {
  seedSerial += 1;
  return ((Date.now() + seedSerial * 7919) % 2147483647) || 1;
}

class SwingScene {
  // params：mode = 'normal' 普通对局 | 'daily' 每日挑战 | 'challenge' 好友挑战；
  // seed 是这一局的种子；mods 是每日词条；label 是词条名；target 是好友撑到的波次。
  enter(params) {
    const app = this.app;
    const d = app.save.data;
    const p = params || {};
    this.mode = p.mode || 'normal';
    this.difficulty = this.mode === 'normal' && p.difficulty && DIFFICULTY_BY_ID[p.difficulty] ? p.difficulty : 'normal';
    const diffDef = DIFFICULTY_BY_ID[this.difficulty];
    this.modeLabel = this.mode === 'daily' ? '每日挑战' + (p.label ? ' · ' + p.label : '')
      : this.mode === 'challenge' ? '好友挑战'
        : this.mode === 'bossrush' ? '首领讨伐'
          : this.mode === 'goldrush' ? '淘金狂潮'
            : this.difficulty !== 'normal' ? diffDef.name + ' · 金币×' + diffDef.coinMult : '';
    this.target = this.mode === 'challenge' ? (p.target || 0) : 0;
    this.targetPassed = false;
    // 普通对局每局换一个随机种子；挑战模式用传进来的种子（好友的种子或当天的种子）
    this.seed = p.seed || freshSeed();
    // 「再来一局」用这组参数重开：普通对局不带上种子（换一局新的），好友挑战带着种子（还是好友那一局）
    this.runParams = this.mode === 'normal' ? { mode: 'normal', difficulty: this.difficulty } : { mode: this.mode, seed: this.seed, mods: p.mods || {}, label: p.label || '', target: this.target };
    this.t = 0;
    this.press = null;
    this.particles = new Particles();
    this.shake = 0;
    this.hitStop = 0;
    this.hitStopAt = -1;     // 上一次顿帧的时刻，用来保证两次顿帧之间至少隔 0.25 秒
    this.stepAcc = 0;        // 攒下的时间：够一步（SWING.step）就让规则层走一步
    this.slowmo = 0;
    this.clearBanner = 0;   // 通关横幅还显示多少秒
    this.resumeHint = d.tutorialDone ? 3 : 0;   // 「按住屏幕继续」的提示还显示多少秒
    this.overlay = null;     // 'pause' | 'result' | 'revive' | null
    this.toast = null;
    this.result = null;
    this.reviveUsed = false;
    this.doubled = false;
    this.adWaiting = false;
    this.trail = [];         // 链锤最近十几帧的位置，用来画拖尾
    this.trail2 = [];        // 第二个锤头（双锤）的拖尾
    this.fx = [];            // 正在播放的特效（已改为全程序化发光渲染）
    this.decals = [];        // 地面焦痕与冲击弹坑，随时间淡出
    this.boltsFx = [];       // 连锁闪电折线特效
    // 装备的链锤决定锤头用哪张皮肤；每日挑战和好友挑战不用链锤，一律用最初的那把
    const useMeta = this.mode === 'normal' || this.mode === 'bossrush' || this.mode === 'goldrush';
    this.ball = useMeta ? d.ball : 'amber';
    this.weaponType = useMeta && app.meta.weaponType ? app.meta.weaponType() : 'flail';
    this.heroSkin = useMeta ? (d.heroSkin || 'classic') : 'classic';
    const bMods = useMeta ? app.meta.ballMods() : (p.mods || {});
    const hMods = useMeta && app.meta.heroMods ? app.meta.heroMods() : {};
    const mergedMods = Object.assign({}, bMods);
    for (const k of Object.keys(hMods)) mergedMods[k] = (mergedMods[k] || 0) + hMods[k];
    this.touch = null;       // 手指按住时的位置；没按住时为 null
    this.altTouch = null;    // 非链锤模式：点按发射坐标与拖拽走位状态
    this.altFireCd = 0;
    this.control = d.settings && d.settings.control === 'direct' ? 'direct' : 'stick';
    this.stick = null;
    this.started = false;    // 玩家首次按下屏幕后再开始刷怪，避免看新手引导时被贴脸
    this.guide = d.tutorialDone ? 2 : 1;
    this.finger = !d.tutorialDone;   // 第一次玩：画一只手指示范「按住画圈」，打爆 3 颗后淡出
    const s = playScale(app);
    // 对局用世界场地：比屏幕大的不规则椭圆，镜头跟着脑子走。规则层只需要知道屏幕有多大
    this.game = new Swing({
      seed: this.seed,
      field: { left: 0, right: app.w, top: 0, bottom: app.h },
      world: { wx: SWING.worldW * s, wy: SWING.worldH * s, seed: 1 + (this.seed % 4) },
      mode: this.mode,
      difficulty: this.difficulty,
      // 每日挑战和好友挑战不用天赋、不用链锤：所有人面对的是同一局僵尸
      talents: useMeta ? d.talents : {},
      talentTiers: useMeta ? (d.talentTiers || {}) : {},
      mods: mergedMods,
      effect: useMeta && app.meta.ballEffect ? app.meta.ballEffect() : 'none',
      weaponType: this.weaponType,
      heroSkin: this.heroSkin,
      heroBonus: useMeta && app.meta.heroBonus ? app.meta.heroBonus() : null,
      ballStar: useMeta && app.meta.ballStarLevel ? app.meta.ballStarLevel() : 0,
      overdriveMode: (d.settings && d.settings.overdriveMode) || 'auto',
    });
    this.game.walkScale = s;
    this.game.events.length = 0;
  }

  exit() { this.particles.clear(); }

  // 网页版里窗口大小会变（手机地址栏收起、浏览器窗口缩放）：告诉规则层屏幕现在多大
  onResize(w, h) {
    if (this.game) { this.game.resize({ left: 0, right: w, top: 0, bottom: h }); this.game.walkScale = playScale(this.app); }
  }

  stickRadius() { return SWING.stickRadius * playScale(this.app); }

  drive() { this.game.setStick(this.stick.dx, this.stick.dy); }

  // 状态栏、提示文字这些贴在屏幕上的东西，按这个矩形排：对局里场地是世界坐标，这一段仍然是屏幕坐标
  field() {
    const app = this.app;
    const w = app.w, h = app.h;
    const s = playScale(app);
    const side = Math.max(12, w * 0.04);
    return { left: side + 8, right: w - side - 8, top: app.safeTop + 84 * s, bottom: h - app.safeBottom - 36 * s };
  }

  // 限制手指支点不进入顶部状态栏，避免脑子走到 HUD 后方
  clampTouchY(y) {
    return Math.max(this.field().top + SWING.guardRadius + 6, y);
  }

  // 弹层与布局代码通过 scene.battle 读取对局状态；这里指向同一份规则实例
  get battle() { return this.game; }

  update(dt) {
    const app = this.app;
    const g = this.game;
    this.t += dt;
    if (this.toast) { this.toast.t += dt; if (this.toast.t > (this.toast.big ? 2.6 : 2)) this.toast = null; }
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 22);
    if (this.overlay || this.adWaiting) { this.particles.update(dt); this.updateFx(dt); return; }
    // 通关横幅的倒计时不受暂停与慢动作影响
    if (this.clearBanner > 0) this.clearBanner -= dt;
    if (this.hitStop > 0) { this.hitStop -= dt; return; }
    let gdt = dt;
    if (this.slowmo > 0) { this.slowmo -= dt; gdt = dt * 0.35; }
    // 按住时支点跟着手指走。每帧都重新设置，手指不动时支点也知道该停在哪。
    // 升级界面打开时战场暂停，手指不再发力
    if (this.touch && g.state === 'aim') {
      if (this.weaponType !== 'flail') {
        g.holding = true;
        if (this.altFireCd > 0) this.altFireCd -= dt;
        if (this.altFireCd <= 0 && (this.weaponType === 'sword' || this.weaponType === 'boomerang' || this.weaponType === 'beam' || this.weaponType === 'mine')) {
          const isDrag = !!(this.altTouch && this.altTouch.dragged);
          const fired = isDrag
            ? g.fireAuto()
            : g.fireAtScreen(this.touch.x, this.clampTouchY(this.touch.y), { hold: true });
          const gap = isDrag
            ? (this.weaponType === 'beam' ? 0.46 : this.weaponType === 'mine' ? 0.44 : 0.58)
            : (this.weaponType === 'sword' ? 0.28 : this.weaponType === 'beam' ? (g.overdrive > 0 ? 0.12 : 0.20) : this.weaponType === 'mine' ? 0.42 : 0.28);
          this.altFireCd = fired ? gap / g.fireRateMult : 0.08;
        }
      } else if (this.stick) {
        this.drive();
      } else {
        g.setPointer(this.touch.x, this.clampTouchY(this.touch.y));
      }
    }
    if (this.stick) this.stick.t += dt;
    // 玩家第一次触碰屏幕前暂缓刷怪并保持开局保护，避免还没看清引导就先掉血
    if (!this.started && g.wave === 1 && g.shots.length === 0 && !(g.coreSpeed > 100) && !(g.projectiles && g.projectiles.length) && !(g.beams && g.beams.length) && !(g.mines && g.mines.length)) {
      g.spawnTimer = Math.max(g.spawnTimer, 0.35);
      g.grace = SWING.openGrace;
      if (app.save.data.tutorialDone) this.resumeHint = Math.max(this.resumeHint, 0.8);
    }
    // 规则层严格按 SWING.step（1/60 秒）一步推进，和显示帧率脱钩（原因见 SWING.step）：
    // 帧率低于 60 时一帧走几步；高于 60 时有的帧一步都不走，画面重复一帧，看起来就是 60 帧的动画。
    // 攒下的时间四舍五入到整步、零头抹掉：不抹的话 60 帧的屏幕上帧时间稍一抖动，就会出现「这帧不动、下帧跳两步」。
    // 最多攒 4 步：卡了一下之后不追帧（主循环已经把一帧限制在 0.05 秒以内，这里只是兜底）
    this.stepAcc = Math.min(this.stepAcc + gdt, SWING.step * 4);
    const steps = Math.min(4, Math.max(0, Math.round(this.stepAcc / SWING.step)));
    this.stepAcc -= steps * SWING.step;
    for (let i = 0; i < steps; i++) g.update(SWING.step);
    // 动态配乐强度 & 高速破风声
    if (app.music && app.music.setIntensity) {
      app.music.setIntensity(g.overdrive > 0 ? 'overdrive' : g.shots.some(x => x.boss && !x.dead) ? 'boss' : 'normal');
    }
    if (g.state === 'aim' && g.holding && g.coreSpeed > 1800 && app.sound.whoosh) {
      app.sound.whoosh(g.coreSpeed);
    }
    // 击杀触发了升级：链锤松开手，等玩家选完再继续
    if (g.state === 'levelup' && this.touch) { this.touch = null; this.press = null; this.stick = null; g.release(); }
    // 从升级或僵尸王选择回到战斗、而手指没有按着：提醒玩家重新按住（最多提示 4 秒）
    const choosing = g.state === 'levelup' || g.state === 'bossChoice';
    if (this.wasChoosing && !choosing && !this.touch) this.resumeHint = 4;
    this.wasChoosing = choosing;
    if (this.resumeHint > 0) this.resumeHint -= dt;
    this.handleEvents();
    this.particles.update(gdt);
    this.updateFx(gdt);
    // 拖尾：记录链锤的位置
    this.trail.push({ x: g.core.x, y: g.core.y });
    if (this.trail.length > 14) this.trail.shift();
    if (g.core2) {
      this.trail2.push({ x: g.core2.x, y: g.core2.y });
      if (this.trail2.length > 10) this.trail2.shift();
    }
    // 好友挑战：撑过了好友的波次就报个喜
    if (this.target > 0 && !this.targetPassed && g.wave > this.target && g.state !== 'over') {
      this.targetPassed = true;
      this.showToast('超过了好友！', '#6fd66b', true);
      app.sound.win();
      app.vibrate('medium');
    }
    if (g.state === 'won') this.finish();
    else if (g.state === 'over') this.finish();
  }

  // 顿帧：整个战场定住 sec 秒。它会让一次重击显得「有分量」，但定住的时候手指的输入也进不了规则层
  // （update 开头直接返回），锤子和脑子跟着定住。所以只留给少见的大事：暴击、全垒打、进化。
  // 两次顿帧之间至少隔 0.25 秒：暴击率后期有五六成，连着定就成了卡顿。实测改之前一局累计定住 5 秒多。
  freeze(sec) {
    if (this.t - this.hitStopAt < 0.25) return;
    this.hitStopAt = this.t;
    this.hitStop = Math.max(this.hitStop, sec);
  }

  // 把规则层的事件转成声音、粒子、震屏
  handleEvents() {
    const app = this.app;
    const P = this.particles;
    const g = this.game;
    for (const e of g.events) {
      switch (e.type) {
        case 'hit': {
          const big = e.crit || e.whip;
          P.burst(e.x, e.y, { count: big ? 10 : 5, colors: e.whip ? ['#fff9d6', '#ffe27a', '#8fe3ff'] : big ? ['#ffd27a', '#ff5a4e', '#ffffff'] : ['#ffe9b0', '#ffffff'], speed: big ? 260 : 150, size: big ? 4 : 3, life: 0.3 });
          P.text(e.x, e.y - 14, String(Math.round(e.dmg)), { size: big ? 24 : 15, color: e.whip ? '#ffe27a' : e.crit ? '#ff6b5e' : '#ffffff' });
          this.addFx('fx_hit', e.x, e.y, (big ? 64 : 40) * playScale(app), big ? 0.22 : 0.16);
          if (e.crit) { app.sound.crit(); this.shake = Math.max(this.shake, 4); this.freeze(0.03); app.vibrate('light'); }
          else if (!e.whip) app.sound.hit();
          break;
        }
        case 'boom': {
          // 爆炸：一圈冲击波把附近的都点亮，颜色沿用僵尸自己的色相
          const col = 'hsl(' + e.hue + ',90%,66%)';
          const n = e.boss ? 44 : 16;
          P.burst(e.x, e.y, { count: n, colors: [col, '#ffffff', '#ffd27a'], speed: e.boss ? 360 : 230, size: e.boss ? 6 : 5, life: e.boss ? 0.9 : 0.5, gravity: 160, shape: 3 });
          P.ring(e.x, e.y, col, e.boss ? 150 : 70, e.boss ? 0.5 : 0.3);
          P.ring(e.x, e.y, '#ffffff', e.boss ? 90 : 44, 0.22);
          this.addFx('fx_boom', e.x, e.y, (e.boss ? 210 : 84) * playScale(app), e.boss ? 0.5 : 0.28);
          this.addDecal(e.x, e.y, (e.boss ? 58 : 24) * playScale(app), e.boss ? 12 : 7);
          if (e.boss) { this.shake = 12; this.slowmo = 0.6; app.sound.explode(); app.vibrate('heavy'); }
          else { this.shake = Math.max(this.shake, 3 + Math.min(6, e.combo * 0.5)); app.sound.boom(e.combo); }
          // 钱袋僵尸被打爆：一场更大的金币雨
          if (e.kind === 'gold') {
            P.burst(e.x, e.y, { count: 30, colors: ['#ffe27a', '#ffb03a', '#ffffff'], speed: 320, size: 6, life: 0.8, gravity: 260, shape: 3 });
            P.ring(e.x, e.y, '#ffe27a', 130, 0.45);
            P.text(e.x, e.y - 20, '钱袋！', { size: 26, color: '#ffe27a' });
            app.sound.goldSpawn();
            app.vibrate('medium');
          }
          break;
        }
        case 'breach':
          P.burst(e.x, e.y, { count: 14, colors: ['#ff5a4e', '#ff9a8a'], speed: 220, size: 4, life: 0.5, gravity: 300 });
          this.addFx('fx_bite', e.x, e.y, 72 * playScale(app), 0.4);
          this.shake = Math.max(this.shake, 8);
          app.sound.lose(); app.vibrate('heavy');
          break;
        case 'crack': {
          // 砸碎铁锅：铁锅碎片往外飞
          P.burst(e.x, e.y, { count: 6 + (e.crit ? 6 : 0), colors: ['#dcd3c0', '#9aa3b2', '#fff3c8'], speed: 240, size: 4, life: 0.45, gravity: 420, shape: 1 });
          P.text(e.x, e.y - 14, '砸锅', { size: 14, color: '#dcd3c0' });
          if (e.crit) { this.shake = Math.max(this.shake, 3); app.sound.clank(true); }
          else app.sound.clank(false);
          break;
        }
        case 'clear':
          this.showToast('通关！进入无尽模式', '#6fd66b', true);
          app.sound.win();
          this.clearBanner = 4;
          break;
        case 'wall':
          P.burst(e.x, e.y, { count: 8, colors: ['#ffd27a', '#fff3c8'], speed: 200, size: 3, life: 0.3, gravity: 200 });
          break;
        case 'deflect':
          P.burst(e.x, e.y, { count: 8, colors: ['#f3cf6d', '#fff3c8'], speed: 180, size: 3, life: 0.3 });
          break;
        case 'coin': app.sound.coin(); break;
        case 'wave': {
          // 每 5 波换一关：关卡的第一波报一次关卡名，其余只报波次
          const st = stageOf(e.wave);
          const evMap = { barrels: ' · 油桶补给', doubleGold: ' · 双倍钱袋', swarm: ' · 尸潮狂欢' };
          const evTxt = evMap[e.waveEvent] || '';
          if (st.first) {
            // 关卡名做大提示，机关名和这一波的事件放到第二行：全拼在一行里比屏幕还宽
            const sub = [st.mechanicName ? '本关机关 · ' + st.mechanicName : '', e.waveEvent ? evTxt.replace(/^ · /, '') : ''].filter(Boolean).join('　');
            this.showToast('第 ' + st.no + ' 关 · ' + st.name, '#f3cf6d', true, sub);
          } else this.showToast('第 ' + e.wave + ' 波' + evTxt, e.waveEvent === 'doubleGold' ? '#ffe27a' : e.waveEvent === 'swarm' ? '#ff9a8a' : '#fff3d6');
          break;
        }
        case 'bossWave': this.showToast('僵尸王出现了', '#ff6b5e'); app.sound.bossWarn(); app.sound.groan(); this.shake = 6; break;
        case 'levelup': app.sound.levelUp(); app.vibrate('medium'); this.attrScroll = 0; break;
        case 'pick': app.sound.pick(); break;
        case 'relicFull': this.showToast('强化已全部拿满，这次升级换成 ' + e.coins + ' 金币', '#f3cf6d'); app.sound.coin(); break;
        case 'bossChoice': app.sound.levelUp(); break;
        case 'bossKill':
          P.burst(e.x, e.y, { count: 44, colors: ['#ffd27a', '#ff8a5a', '#ffffff', '#c47bff'], speed: 360, size: 6, life: 0.9, gravity: 200, shape: 3 });
          break;
        // ---- 新僵尸种类与暴走 ----
        case 'goldSpawn':
          // 钱袋僵尸飞进场：在入口处飘出名字和一圈金光
          P.text(e.x, e.y, '钱袋僵尸', { size: 15, color: '#ffe27a', life: 1.1 });
          P.ring(e.x, e.y, '#ffe27a', 46, 0.4);
          app.sound.goldSpawn();
          break;
        case 'split':
          P.burst(e.x, e.y, { count: 12, colors: ['#d9a8ff', '#c47bff', '#ffffff'], speed: 260, size: 4, life: 0.4, shape: 5 });
          app.sound.split();
          break;
        case 'dashWarn': app.sound.dashWarn(); break;
        case 'dash': app.sound.dash(); break;
        case 'summon':
          P.ring(e.x, e.y, '#ff8cdc', 110, 0.45);
          app.sound.summon();
          break;
        case 'overdrive':
          this.showToast('暴走！', '#8fe3ff', true);
          P.ring(g.core.x, g.core.y, '#bff0ff', 260, 0.5);
          P.burst(g.core.x, g.core.y, { count: 26, colors: ['#bff0ff', '#ffffff', '#8fe3ff'], speed: 380, size: 5, life: 0.6, shape: 3 });
          this.shake = Math.max(this.shake, 9);
          app.sound.overdrive();
          app.vibrate('heavy');
          break;
        case 'twin':
          this.showToast('双锤！两个锤头一起抡', '#ffe27a', true);
          P.ring(g.core.x, g.core.y, '#ffe27a', 200, 0.5);
          P.burst(g.core.x, g.core.y, { count: 22, colors: ['#ffe27a', '#ffffff', '#ffb03a'], speed: 340, size: 5, life: 0.6, shape: 3 });
          app.sound.levelUp();
          app.vibrate('medium');
          break;
        case 'nova':
          // 全垒打：从触发点扩散到全场的冲击波
          P.ring(e.x, e.y, '#ffe27a', 900, 0.7);
          P.ring(e.x, e.y, '#ffffff', 620, 0.5);
          this.addFx('fx_nova', e.x, e.y, Math.max(app.w, app.h) * 1.7, 0.7, 0.06);
          this.shake = Math.max(this.shake, 14);
          this.freeze(0.05);
          app.sound.nova();
          app.vibrate('heavy');
          break;
        case 'bossEscaped':
          this.showToast('僵尸王摸到了脑子，这一波没有强化', '#ff9a8a');
          break;
        // ---- 新战斗反馈 ----
        case 'whipPrime':
          if (app.sound.whip) app.sound.whip(true);
          break;
        case 'whip':
          P.text(e.x, e.y - 34, '甩鞭!', { size: 19, color: '#fff2a6', life: 0.7 });
          P.ring(e.x, e.y, '#fff2a6', 54, 0.22);
          // 甩鞭、爆桶、反杀只震屏不顿帧：顿帧期间手指的输入进不了规则层，锤子会定住两三帧。
          // 这些事件一局里出现几十上百次，每次都定一下，抡起来就是一顿一顿的（见 freeze 的说明）
          this.shake = Math.max(this.shake, 5.5);
          if (app.sound.whip) app.sound.whip(false);
          app.vibrate('light');
          break;
        case 'knock':
          P.text(e.x, e.y - 18, '保龄撞!', { size: 14, color: '#ffd996', life: 0.55 });
          P.burst(e.x, e.y, { count: 5, colors: ['#ffe2a8', '#ffffff'], speed: 150, size: 3, life: 0.25 });
          if (app.sound.knock) app.sound.knock();
          break;
        case 'wallSlam':
          P.text(e.x, e.y - 20, '撞墙!', { size: 17, color: '#ffae70', life: 0.65 });
          P.ring(e.x, e.y, '#ffae70', 60, 0.26);
          P.burst(e.x, e.y, { count: 10, colors: ['#ffae70', '#ffffff', '#dcd3c0'], speed: 240, size: 4, life: 0.35 });
          this.shake = Math.max(this.shake, 6);
          if (app.sound.wallSlam) app.sound.wallSlam();
          app.vibrate('light');
          break;
        case 'bomberArm':
          P.text(e.x, e.y - 22, '点燃!', { size: 14, color: '#ffb03a', life: 0.55 });
          if (app.sound.burn) app.sound.burn();
          break;
        case 'bomberBoom':
        case 'barrelBoom':
          P.ring(e.x, e.y, e.type === 'barrelBoom' ? '#ff6e3a' : '#ffb03a', e.radius || 175, 0.42);
          P.ring(e.x, e.y, '#fff2b0', (e.radius || 175) * 0.65, 0.28);
          P.burst(e.x, e.y, { count: 32, colors: ['#ff5a36', '#ffb03a', '#fff2b0', '#555555'], speed: 340, size: 5.5, life: 0.65, gravity: 180, shape: 3 });
          P.text(e.x, e.y - 28, e.type === 'barrelBoom' ? '爆桶!' : '连环爆!', { size: 22, color: '#ffe27a', life: 0.85 });
          this.addFx('fx_boom', e.x, e.y, (e.radius || 175) * 1.4, 0.42);
          this.shake = Math.max(this.shake, 7);
          if (app.sound.barrelBoom) app.sound.barrelBoom();
          app.vibrate('medium');
          break;
        case 'spitWarn':
          P.ring(e.x, e.y, '#8dff5e', 30, 0.35);
          break;
        case 'deflectAcid':
          P.text(e.x, e.y - 22, '反杀!', { size: 20, color: '#8dff5e', life: 0.75 });
          P.ring(e.x, e.y, '#8dff5e', 56, 0.28);
          P.burst(e.x, e.y, { count: 12, colors: ['#8dff5e', '#ffe27a', '#ffffff'], speed: 240, size: 3.5, life: 0.35 });
          this.shake = Math.max(this.shake, 5);
          if (app.sound.deflectShot) app.sound.deflectShot();
          app.vibrate('light');
          break;
        case 'deflectHit':
          P.burst(e.x, e.y, { count: 14, colors: ['#8dff5e', '#fff2a6'], speed: 260, size: 4, life: 0.4 });
          P.text(e.x, e.y - 16, '-' + Math.round(e.dmg), { size: 19, color: '#8dff5e', life: 0.65 });
          break;
        case 'pickup': {
          const map = { heal: ['+1 生命', '#ff7c8a'], charge: ['暴走 +28', '#8fe3ff'], magnet: ['全图磁铁!', '#ffe27a'], shield: ['护盾已就绪', '#68d4ff'] };
          const info = map[e.kind] || ['补给!', '#ffe27a'];
          P.text(e.x, e.y - 20, info[0], { size: 18, color: info[1], life: 0.9 });
          P.ring(e.x, e.y, info[1], 56, 0.35);
          if (e.kind === 'heal' && app.sound.heal) app.sound.heal();
          else if (app.sound.pickup) app.sound.pickup();
          app.vibrate('light');
          break;
        }
        case 'shieldBreak':
          P.text(e.x, e.y - 26, '护盾挡伤!', { size: 20, color: '#68d4ff', life: 0.9 });
          P.ring(e.x, e.y, '#68d4ff', 100, 0.4);
          P.burst(e.x, e.y, { count: 20, colors: ['#68d4ff', '#ffffff', '#bceeff'], speed: 260, size: 4, life: 0.45 });
          this.shake = Math.max(this.shake, 7);
          if (app.sound.shieldBreak) app.sound.shieldBreak();
          app.vibrate('medium');
          break;
        case 'arc':
          if (e.points && e.points.length > 1) {
            this.boltsFx.push({ points: e.points, life: 0.22, maxLife: 0.22 });
            if (app.sound.zap) app.sound.zap();
          }
          break;
        case 'melt':
          P.text(e.x, e.y - 28, '融化!', { size: 18, color: '#ff8a5a', life: 0.7 });
          P.burst(e.x, e.y, { count: 10, colors: ['#68d4ff', '#ff6e42', '#ffffff'], speed: 220, size: 3.5, life: 0.35 });
          if (app.sound.burn) app.sound.burn();
          break;
        case 'goldWave':
          P.ring(e.x, e.y, '#ffe27a', 320, 0.55);
          P.text(e.x, e.y - 28, '点金震荡!', { size: 22, color: '#ffe27a', life: 0.95 });
          if (app.sound.goldWave) app.sound.goldWave();
          break;
        case 'synergy':
          this.showToast('共鸣觉醒 · ' + e.name, e.color || '#ffe27a', true);
          P.ring(g.pivot.x, g.pivot.y, e.color || '#ffe27a', 260, 0.55);
          if (app.sound.synergy) app.sound.synergy();
          app.vibrate('medium');
          break;
        case 'perfectWave':
          this.showToast('无伤通关！+' + e.bonus + ' 金币', '#6fd66b');
          if (app.sound.perfectWave) app.sound.perfectWave();
          break;
        case 'reroll':
          if (app.sound.reroll) app.sound.reroll();
          break;
        // ---- 英雄进化 / 新僵尸 / Boss 事件 ----
        case 'heroEvolve':
          this.showToast('形态进化 · ' + e.name + '！', e.color || '#ffe27a', true);
          P.ring(e.x, e.y, e.color || '#ffe27a', 260, 0.6);
          P.ring(e.x, e.y, '#ffffff', 160, 0.35);
          P.burst(e.x, e.y, { count: 32, colors: [e.color || '#ffe27a', '#ffffff', '#ffd27a'], speed: 340, size: 5.5, life: 0.75, shape: 3 });
          this.shake = Math.max(this.shake, 9);
          this.freeze(0.03);
          if (app.sound.evolve) app.sound.evolve();
          app.vibrate('heavy');
          break;
        case 'godPulse':
          P.ring(e.x, e.y, '#ffe27a', 230, 0.45);
          P.ring(e.x, e.y, '#ffffff', 150, 0.28);
          this.shake = Math.max(this.shake, 5);
          if (app.sound.nova) app.sound.nova();
          break;
        case 'shieldBlock':
          P.text(e.x, e.y - 18, '格挡!', { size: 13, color: '#9ed8ff', life: 0.45 });
          P.burst(e.x, e.y, { count: 5, colors: ['#9ed8ff', '#dcd3c0'], speed: 160, size: 3, life: 0.22 });
          if (app.sound.shieldBlock) app.sound.shieldBlock();
          break;
        case 'zombieHeal':
          P.ring(e.x, e.y, '#6eff9a', e.radius || 160, 0.45);
          if (app.sound.healerPulse) app.sound.healerPulse();
          break;
        case 'ghostMiss':
          P.text(e.x, e.y - 16, '穿透', { size: 12, color: '#98f0ff', life: 0.4 });
          break;
        case 'eliteSpawn':
          this.showToast('精英来袭 · ' + e.name, e.color || '#ffe27a');
          P.ring(e.x, e.y, e.color || '#ffe27a', 95, 0.48);
          if (app.sound.bossSkill) app.sound.bossSkill();
          break;
        case 'bossSpawn':
          this.showToast('首领降临 · ' + e.name, e.color || '#ff6b5e', true);
          this.shake = Math.max(this.shake, 8);
          break;
        case 'critInferno':
          P.ring(e.x, e.y, '#ff6e3a', 120, 0.35);
          P.burst(e.x, e.y, { count: 14, colors: ['#ff5a36', '#ffe27a', '#ffffff'], speed: 240, size: 4, life: 0.42 });
          if (app.sound.burn) app.sound.burn();
          break;
        case 'stageObjBreak':
          P.ring(e.x, e.y, '#c47bff', 95, 0.4);
          P.burst(e.x, e.y, { count: 18, colors: ['#dcd3c0', '#c47bff', '#ffe27a'], speed: 260, size: 4.5, life: 0.55 });
          this.showToast('墓碑已摧毁！+6 金币', '#ffe27a');
          app.sound.clank(true);
          app.vibrate('light');
          break;
        case 'contractOffer':
          // 黑市契约不是首领来袭：以前这里放的是僵尸王出现的警报声，第 4 / 9 / 12 波听着像出了 Boss
          if (app.sound.uiTap) app.sound.uiTap();
          break;
        case 'contract':
          this.showToast('签下契约 · ' + e.name, e.color || '#c47bff', true);
          app.sound.levelUp();
          app.vibrate('medium');
          break;
        case 'overdriveReady':
          this.showToast('暴走就绪！点右下角释放', '#8fe3ff');
          app.sound.pickup && app.sound.pickup();
          break;
        case 'bossEnrage':
          this.showToast(e.name + ' 狂暴！', '#ff5a4e', true);
          P.ring(e.x, e.y, '#ff4d4d', 220, 0.55);
          P.burst(e.x, e.y, { count: 28, colors: ['#ff4d4d', '#ffb03a', '#ffffff'], speed: 320, size: 5.5, life: 0.6 });
          this.shake = Math.max(this.shake, 11);
          if (app.sound.bossEnrage) app.sound.bossEnrage();
          app.vibrate('heavy');
          break;
        case 'bossCharge':
          P.burst(e.x, e.y, { count: 16, colors: [e.color || '#ff7a45', '#ffe27a'], speed: 240, size: 4.5, life: 0.4 });
          this.shake = Math.max(this.shake, 6);
          if (app.sound.bossSkill) app.sound.bossSkill();
          break;
        case 'bossBlink':
          P.ring(e.ox, e.oy, e.color || '#c47bff', 70, 0.35);
          P.ring(e.x, e.y, e.color || '#c47bff', 90, 0.4);
          if (app.sound.bossSkill) app.sound.bossSkill();
          break;
        case 'swordFire':
          P.ring(e.x, e.y, '#68f2e8', 32, 0.2);
          P.burst(e.x, e.y, { count: 4, colors: ['#68f2e8', '#ffffff'], speed: 120, size: 2.5, life: 0.2 });
          if (app.sound.shoot) app.sound.shoot();
          break;
        case 'glaiveThrow':
          P.ring(e.x, e.y, '#ffd966', 44, 0.26);
          if (app.sound.whoosh) app.sound.whoosh(2400);
          break;
        case 'orbitBurst':
          P.ring(e.x, e.y, '#78d8ff', 175 * playScale(app), 0.38);
          P.ring(e.x, e.y, '#ffffff', 120 * playScale(app), 0.22);
          this.shake = Math.max(this.shake, 4.5);
          if (app.sound.zap) app.sound.zap();
          app.vibrate('light');
          break;
        case 'beamFire':
          P.ring(e.x, e.y, '#64d8ff', 28, 0.18);
          this.shake = Math.max(this.shake, 2.2);
          if (app.sound.zap) app.sound.zap();
          break;
        case 'droneMark':
          P.ring(e.x, e.y, '#7ce8ff', 68, 0.3);
          if (app.sound.pickup) app.sound.pickup();
          break;
        case 'droneFire':
          if (app.sound.shoot && Math.random() < 0.45) app.sound.shoot();
          break;
        case 'mineDrop':
          P.ring(e.x, e.y, '#ff8a4c', 36, 0.25);
          if (app.sound.uiTap) app.sound.uiTap();
          break;
        case 'mineBoom':
          P.ring(e.x, e.y, '#ff6e3a', e.radius || 138, 0.36);
          P.burst(e.x, e.y, { count: 22, colors: ['#ff6e3a', '#ffe27a', '#ffffff'], speed: 290, size: 5, life: 0.52, gravity: 140 });
          this.addDecal(e.x, e.y, 34 * playScale(app), 7);
          this.shake = Math.max(this.shake, 6.5);
          if (app.sound.barrelBoom) app.sound.barrelBoom();
          app.vibrate('medium');
          break;
        case 'mineWave':
          P.ring(g.pivot.x, g.pivot.y, '#ffe27a', 150, 0.32);
          if (app.sound.nova) app.sound.nova();
          break;
        case 'ultReady':
          this.showToast((e.ad ? '广告解锁成功！' : '大招充能已满！') + e.name, e.color || '#ffe27a', true);
          if (app.sound.levelUp) app.sound.levelUp();
          app.vibrate('medium');
          break;
        case 'ultCast':
          P.ring(e.x, e.y, e.color || '#ffe27a', 480, 0.72);
          P.ring(e.x, e.y, '#ffffff', 300, 0.45);
          P.burst(e.x, e.y, { count: 48, colors: [e.color || '#ffe27a', '#ffffff', '#ffd27a'], speed: 490, size: 6.2, life: 0.78, shape: 3 });
          this.shake = Math.max(this.shake, 16);
          this.freeze(0.06);
          if (app.sound.nova) app.sound.nova();
          if (app.sound.overdrive) app.sound.overdrive();
          app.vibrate('heavy');
          break;
        case 'ultImpact':
          P.ring(e.x, e.y, e.color || '#ffe27a', Math.min(180, (e.r || 90) * 0.9), e.big ? 0.38 : 0.24);
          P.burst(e.x, e.y, { count: e.big ? 16 : 6, colors: [e.color || '#ffe27a', '#ffffff'], speed: e.big ? 300 : 180, size: e.big ? 4.5 : 3, life: e.big ? 0.45 : 0.24 });
          if (e.big) {
            this.shake = Math.max(this.shake, 7.5);
            this.addDecal(e.x, e.y, 32 * playScale(app), 7);
            if (app.sound.barrelBoom) app.sound.barrelBoom();
          } else if (e.id === 'beam' && app.sound.zap) app.sound.zap();
          break;
      }
    }
    g.events.length = 0;
  }

  showToast(text, color, big, sub) { this.toast = { text, color: color || '#fff3d6', t: 0, big: !!big, sub: sub || '' }; }

  // 播一张特效贴图。贴图缺失时 drawSwing 会跳过它，粒子效果不受影响。
  // from 是刚出现时的大小比例（默认 0.4），全垒打那种要从很小扩到全场的用更小的值
  addFx(key, x, y, size, life, from) {
    if (this.fx.length > 40) this.fx.shift();
    this.fx.push({ key, x, y, size, life, t: 0, rot: Math.random() * Math.PI * 2, from: from || 0.4 });
  }

  addDecal(x, y, r, life) {
    if (this.decals.length > 26) this.decals.shift();
    this.decals.push({ x, y, r: r || 26, life: life || 8, maxLife: life || 8, rot: Math.random() * Math.PI * 2 });
  }

  updateFx(dt) {
    const list = this.fx;
    for (let i = list.length - 1; i >= 0; i--) {
      list[i].t += dt;
      if (list[i].t >= list[i].life) list.splice(i, 1);
    }
    if (this.decals) {
      for (let i = this.decals.length - 1; i >= 0; i--) {
        this.decals[i].life -= dt;
        if (this.decals[i].life <= 0) this.decals.splice(i, 1);
      }
    }
    if (this.boltsFx) {
      for (let i = this.boltsFx.length - 1; i >= 0; i--) {
        this.boltsFx[i].life -= dt;
        if (this.boltsFx[i].life <= 0) this.boltsFx.splice(i, 1);
      }
    }
  }

  // 一局结束：还能看视频复活时只弹复活面板；这一局真正结束时才记账并弹出结算。
  // 复活后对局会继续，所以不能在这里就写存档，否则同一局会被记两次。
  finish() {
    if (this.overlay) return;
    const app = this.app;
    const g = this.game;
    if (g.state === 'won') {
      app.sound.win();
      this.settle();
      return;
    }
    app.sound.lose();
    if (this.mode !== 'goldrush' && !this.reviveUsed && app.platform.hasRewardedAd()) {
      this.result = { won: g.cleared, wave: g.wave, kills: g.stats.kills, level: g.level, coins: Math.round(g.coinCount), maxCombo: g.maxCombo, achievements: [], mode: this.mode };
      this.overlay = 'revive';
      return;
    }
    this.settle();
  }

  // 真正结束这一局：写入存档、上报排行榜、弹出结算
  settle() {
    const app = this.app;
    const g = this.game;
    const prevBest = app.save.data.bestWave || 0;
    let extraCoins = 0, extraGems = 0;
    const lines = [];
    if (this.mode === 'bossrush') {
      const def = SPECIAL_MODES.bossrush;
      const slain = g.bossRushWon ? g.bossRushTotal : g.bossRushIdx;
      extraCoins = slain * def.bossCoins + (g.bossRushWon ? def.clearCoins : 0);
      extraGems = slain * def.bossGems + (g.bossRushWon ? def.clearGems : 0);
      const st = app.meta.modeState(Date.now());
      if (slain > (st.bossrushBest || 0)) st.bossrushBest = slain;
      if (g.bossRushWon) st.bossrushCleared = true;
      if (extraGems > 0) app.save.addGems(extraGems);
      lines.push({ icon: 'trophy', color: g.bossRushWon ? '#6fd66b' : '#ffe27a', text: (g.bossRushWon ? '首领讨伐全通！' : '击败 ' + slain + '/' + g.bossRushTotal + ' 首领') + ' · 奖励 +' + extraGems + ' 钻' });
    }
    const res = app.meta.finishRun({
      wave: g.wave, kills: g.stats.kills, crits: g.stats.crits, bounces: g.stats.bounces,
      bosses: g.stats.bosses, maxCombo: g.maxCombo, coins: g.coinCount + extraCoins, won: g.cleared,
      relics: g.stats.relics, pickups: g.stats.pickups, shells: g.stats.shells,
      synergies: g.stats.synergies || 0, contracts: g.stats.contracts || 0,
      specialRuns: (this.mode === 'bossrush' || this.mode === 'goldrush') ? 1 : 0,
      seed: this.seed, fair: this.mode !== 'normal', difficulty: this.difficulty,
      relicsSeen: Object.keys(g.seenRelics || {}),
      zombiesSeen: Object.keys(g.seenZombies || {}),
      bossesSeen: Object.keys(g.seenBosses || {}),
    });
    if (this.mode === 'goldrush') {
      const st = app.meta.modeState(Date.now());
      const hauled = Math.round(res.coins);
      if (hauled > (st.goldrushBest || 0)) { st.goldrushBest = hauled; app.save.mark(); app.save.save(); }
      lines.push({ icon: 'coin', color: '#ffe27a', text: '淘金狂潮结束 · 累计搜刮 ' + hauled + ' 金币' });
    }
    this.particles.clear();
    const isNewBest = this.mode === 'normal' && g.wave > prevBest && g.wave >= 2;
    this.result = {
      won: g.cleared, wave: g.wave, kills: g.stats.kills, level: g.level,
      coins: res.coins, maxCombo: g.maxCombo, achievements: res.achievements,
      mode: this.mode, difficulty: this.difficulty, seed: this.seed, isNewBest,
      maxHit: g.stats.maxHit || 0,
      chainKills: g.stats.chainKills || 0,
      heroFormName: (g.heroForm && g.heroForm.name) || '觉醒脑核',
      bossRushSlain: g.bossRushWon ? g.bossRushTotal : g.bossRushIdx,
      bossRushTotal: g.bossRushTotal,
      bossRushWon: !!g.bossRushWon,
    };
    if (isNewBest) {
      lines.push({ icon: 'star', color: '#ffe27a', text: '历史新纪录！第 ' + g.wave + ' 波' });
    }
    if (res.firstClearGems > 0) {
      lines.push({ icon: 'gem', color: '#68d4ff', text: '首通「' + DIFFICULTY_BY_ID[this.difficulty].name + '」奖励 +' + res.firstClearGems + ' 钻石！' });
    }
    const hl = [];
    if (g.stats.whips > 0) hl.push('甩鞭' + g.stats.whips);
    if (g.stats.deflects > 0) hl.push('反杀' + g.stats.deflects);
    if (g.stats.barrels > 0) hl.push('爆桶' + g.stats.barrels);
    if (g.stats.ults > 0) hl.push('大招' + g.stats.ults);
    if (g.stats.perfectWaves > 0) hl.push('无伤' + g.stats.perfectWaves + '波');
    if (hl.length) {
      lines.push({ icon: 'bolt', color: '#ffe27a', text: hl.join(' · ') });
    }
    if (res.achievements && res.achievements.length) {
      const a = res.achievements[0];
      lines.push({ icon: 'trophy', color: '#6fd66b', text: '新成就：' + a.name + (res.achievements.length > 1 ? ' 等 ' + res.achievements.length + ' 项' : '') });
    }
    // 每日挑战：更新今天的最好成绩，刷新时发奖励
    if (this.mode === 'daily') {
      const daily = dailyFinish(app.save, g.wave, g.cleared, Date.now());
      this.result.daily = daily;
      app.platform.setLeaderboardScore('daily_' + Save.dayKey(), daily.best);
      lines.push({ icon: 'star', color: '#ffe27a', text: daily.improved ? '今日最好 第 ' + daily.best + ' 波 · 奖励 +' + daily.reward : '今日最好 第 ' + daily.best + ' 波' });
    }
    // 好友挑战：超过好友的波次就算挑战成功
    if (this.mode === 'challenge' && this.target > 0) {
      const passed = settleChallenge(app.save, g.wave);
      this.result.challenge = { target: this.target, passed };
      app.save.save();
      lines.push(passed
        ? { icon: 'trophy', color: '#6fd66b', text: '挑战成功！超过了好友的第 ' + this.target + ' 波' }
        : { icon: 'bolt', color: '#ff9a8a', text: '还差 ' + (this.target - g.wave + 1) + ' 波超过好友' });
    }
    this.result.lines = lines;
    // 只有普通对局的成绩进历史最高榜
    if (this.mode === 'normal') app.platform.setLeaderboardScore('best_wave', app.save.data.bestWave);
    this.overlay = 'result';
  }

  revive() {
    const app = this.app;
    app.platform.showRewardedAd().then(ok => {
      if (this.app.currentName !== 'play' || this.overlay !== 'revive') return;
      if (!ok) { this.showToast('视频没有看完，无法复活'); return; }
      this.reviveUsed = true;
      this.game.revive();
      this.overlay = null;
      this.showToast('复活了，继续战斗', '#6fd66b');
      app.sound.levelUp();
    });
  }

  doubleCoins() {
    const app = this.app;
    app.platform.showRewardedAd().then(ok => {
      if (this.app.currentName !== 'play' || this.overlay !== 'result' || !this.result) return;
      if (!ok) { this.showToast('视频没有看完，金币没有翻倍'); return; }
      app.save.addCoins(this.result.coins);
      app.save.save();
      this.result.coins *= 2;
      this.doubled = true;
      app.sound.coin();
    });
  }

  shareResult() {
    const app = this.app;
    const res = this.result;
    const card = app.meta.shareCard();
    if (res) {
      card.title = challengeTitle(res.wave);
      // 分享链接里带上这一局的种子：好友点开就能打完全相同的一局僵尸。
      // 每日挑战的种子只对当天的挑战有效，链接里不带，免得好友用天赋去打「同一局」
      card.query = this.mode === 'daily' ? '' : buildChallengeQuery(res.wave, this.seed);
    }
    app.platform.share(card).then(ok => {
      if (this.app.currentName !== 'play' || this.overlay !== 'result') return;
      // ok 为 null 表示微信没有回调，不知道有没有真的分享出去：提示里只说链接已经带上
      this.showToast(ok === false ? '分享没有完成' : '已带上挑战链接，好友点开就能打同一局', ok === false ? '#ff9a8a' : '#6fd66b');
    });
  }

  watchAdForUlt() {
    const app = this.app;
    const g = this.game;
    if (this.adWaiting || !g) return;
    this.adWaiting = true;
    this.touch = null; this.stick = null; this.altTouch = null;
    if (g.setAltMove) g.setAltMove(0, 0);
    g.release();
    app.platform.showRewardedAd().then(ok => {
      this.adWaiting = false;
      if (this.app.currentName !== 'play' || this.game !== g || g.state !== 'aim') return;
      if (!ok) { this.showToast('视频没有看完，未解锁大招'); return; }
      if (g.grantUltAd()) this.handleEvents();
    });
  }

  leaveAfterRun() {
    const app = this.app;
    app.go('home');
    app.platform.showInterstitial(120000);
  }

  saveTutorial() {
    const app = this.app;
    if (app.save.data.tutorialDone) return;
    app.save.data.tutorialDone = true;
    app.save.save();
  }

  // 弹层上各个按钮此刻的位置，供自动化测试与绘制使用
  rects() { return overlayRects(this); }
  choiceBoxes() { return choiceRects(this); }
  choiceMaxScroll() { return attrMaxScroll(this); }
  choiceBand() { return attrBand(this); }

  // ---- 输入 ----
  onPress(x, y) {
    const app = this.app;
    const g = this.game;
    this.press = null;
    // 升级界面里的列表：记下按下时的位置，用来区分「滑动列表」和「点选卡片」
    this.drag = null;
    if (this.overlay) {
      if (this.overlay === 'pause' && g && g.stats && inside(pauseOverdriveRect(this), x, y)) { this.press = 'toggleOd'; return; }
      this.press = hitOverlay(this, x, y);
      return;
    }
    if (g.state === 'levelup' || g.state === 'bossChoice') {
      const canAdReroll = g.state === 'levelup' && g.rerolls === 0 && g.adRerollsLeft > 0 && app.platform.hasRewardedAd();
      if (g.state === 'levelup' && (g.rerolls > 0 || canAdReroll) && inside(rerollRect(this), x, y)) {
        this.press = g.rerolls > 0 ? 'reroll' : 'adReroll';
        return;
      }
      this.press = hitChoice(this, x, y);
      // 只有没点在卡片上时才可能是滑动列表；点在卡片上时按下即选中项，小幅抖动不算滑动
      this.drag = { x, y, scroll: this.attrScroll || 0, moved: false };
      return;
    }
    const pause = pauseRect(this);
    if (inside(pause, x, y)) { this.press = 'pause'; return; }
    // 手动暴走按钮
    if (g.overdriveMode === 'manual' && g.overdrive <= 0 && g.charge >= 100 && inside(overdriveBtnRect(this), x, y)) {
      this.press = 'overdrive';
      return;
    }
    // 满屏大招按钮（有次数可释放；无次数且支持激励视频的非公平模式可看广告解锁 1 次）
    const fairMode = this.mode === 'daily' || this.mode === 'challenge';
    const canUltAd = !fairMode && g.ultCharges <= 0 && g.ultAdLeft > 0 && app.platform.hasRewardedAd();
    if (!g.ultActive && (g.ultCharges > 0 || canUltAd) && inside(ultBtnRect(this), x, y)) {
      this.press = 'ult';
      return;
    }
    // 非阻塞黑市契约横幅点击判定
    const cr = contractRects(this);
    if (cr) {
      if (inside(cr.close, x, y)) { this.press = 'contractClose'; return; }
      for (const card of cr.cards) {
        if (inside(card, x, y)) { this.press = 'contract:' + card.id; return; }
      }
    }
    // 其余任何位置：链锤按住握住支点；飞剑/回旋/星环立刻触发点按技，拖动超过阈值再切走位
    this.started = true;
    this.touch = { x, y };
    if (this.weaponType !== 'flail') {
      this.stick = null;
      this.altTouch = { sx: x, sy: y, x, y, dragged: false };
      g.holding = true;
      g.fireAtScreen(x, this.clampTouchY(y));
      const gap = this.weaponType === 'sword' ? 0.16 : this.weaponType === 'beam' ? (g.overdrive > 0 ? 0.12 : 0.20) : this.weaponType === 'mine' ? 0.42 : 0.28;
      this.altFireCd = gap / g.fireRateMult;
      this.handleEvents();
    } else if (this.control === 'stick') {
      this.stick = { x, y, dx: 0, dy: 0, t: 0 };
      g.setStick(0, 0);
    } else {
      this.stick = null;
      g.setPointer(x, this.clampTouchY(y));
    }
    if (this.guide === 1) this.guide = 2;
  }

  onWheel(dy) {
    if (!this.game || this.game.state !== 'levelup' || this.overlay) return;
    const max = attrMaxScroll(this);
    if (max <= 0) return;
    this.attrScroll = Math.max(0, Math.min(max, (this.attrScroll || 0) + dy * 0.65));
  }

  onMove(x, y) {
    // 升级界面里上下拖动：滚动属性列表
    if (this.drag && this.game.state === 'levelup') {
      const dy = y - this.drag.y;
      if (Math.abs(dy) > 8) this.drag.moved = true;
      this.attrScroll = this.drag.scroll - dy;
      const max = attrMaxScroll(this);
      if (this.attrScroll < 0) this.attrScroll = 0;
      if (this.attrScroll > max) this.attrScroll = max;
      if (this.drag.moved) this.press = null;
      return;
    }
    // 只有按住时移动才算拖动支点 / 非链锤走位
    if (!this.touch) return;
    this.touch.x = x; this.touch.y = y;
    if (this.weaponType !== 'flail' && this.altTouch) {
      this.altTouch.x = x; this.altTouch.y = y;
      const dx = x - this.altTouch.sx, dy = y - this.altTouch.sy;
      if (Math.hypot(dx, dy) >= 12) {
        this.altTouch.dragged = true;
        this.game.setAltMove(dx, dy);
      }
      return;
    }
    if (this.stick) {
      const st = this.stick;
      const R = this.stickRadius();
      let dx = x - st.x, dy = y - st.y;
      const len = Math.hypot(dx, dy);
      if (len > R) { dx *= R / len; dy *= R / len; }
      st.dx = dx; st.dy = dy;
    }
  }

  onRelease(x, y) {
    const app = this.app;
    const g = this.game;
    const p = this.press;
    this.press = null;
    this.drag = null;
    this.touch = null;
    this.stick = null;
    this.altTouch = null;
    if (g.setAltMove) g.setAltMove(0, 0);
    g.release();

    if (this.overlay) {
      if (p === 'toggleOd' && this.overlay === 'pause' && inside(pauseOverdriveRect(this), x, y)) {
        const next = g.overdriveMode === 'manual' ? 'auto' : 'manual';
        g.overdriveMode = next;
        app.save.data.settings.overdriveMode = next;
        app.save.mark(); app.save.save();
        app.sound.uiTap();
        this.showToast(next === 'manual' ? '暴走已切换为手动释放' : '暴走已切换为自动释放', '#8fe3ff');
        return;
      }
      if (p && hitOverlay(this, x, y) === p) {
        app.sound.uiTap();
        if (p === 'resume') { this.overlay = null; app.sound.uiBack(); }
        else if (p === 'again') {
          this.saveTutorial();
          // 每日挑战和特色模式有每日次数限制：回到对应入口页
          if (this.mode === 'daily') app.go('daily');
          else if (this.mode === 'bossrush' || this.mode === 'goldrush') app.go('modes');
          else this.enter(this.runParams);
        }
        else if (p === 'home') {
          if (this.overlay === 'result') this.leaveAfterRun();
          else { this.saveTutorial(); app.go('home'); }
        }
        else if (p === 'double') this.doubleCoins();
        else if (p === 'share') this.shareResult();
        else if (p === 'revive') this.revive();
        else if (p === 'giveup') { this.settle(); app.sound.uiBack(); }
      }
      return;
    }
    if (p === 'pause') { if (inside(pauseRect(this), x, y)) { app.sound.uiTap(); this.overlay = 'pause'; } return; }
    if (p === 'overdrive') {
      if (inside(overdriveBtnRect(this), x, y) && g.triggerOverdrive()) this.handleEvents();
      return;
    }
    if (p === 'ult') {
      if (!inside(ultBtnRect(this), x, y) || g.ultActive) return;
      if (g.ultCharges > 0) {
        if (g.castUltimate()) this.handleEvents();
        return;
      }
      const fairMode = this.mode === 'daily' || this.mode === 'challenge';
      if (!fairMode && g.ultAdLeft > 0 && app.platform.hasRewardedAd()) {
        this.watchAdForUlt();
      }
      return;
    }
    if (p === 'contractClose') { g.dismissContract(); app.sound.uiBack(); return; }
    if (p && p.indexOf('contract:') === 0) {
      const cid = p.slice(9);
      if (g.acceptContract(cid)) this.handleEvents();
      return;
    }
    // 升级界面是在击杀时突然弹出的，这时手指往往还按在屏幕上。
    // 这一下松手只是因为弹出了界面，不算点击，更不能当成选中了手指底下那张卡片
    if (p === 'reroll' && g.state === 'levelup') {
      if (inside(rerollRect(this), x, y) && g.rerollChoices()) {
        app.vibrate('light');
        this.handleEvents();
      }
      return;
    }
    if (p === 'adReroll' && g.state === 'levelup') {
      if (inside(rerollRect(this), x, y)) {
        app.sound.uiTap();
        app.platform.showRewardedAd().then(ok => {
          if (this.app.currentName !== 'play' || this.game.state !== 'levelup') return;
          if (!ok) { this.showToast('视频没有看完，未刷新强化'); return; }
          if (this.game.grantAdRerollAndRoll()) {
            app.vibrate('medium');
            this.handleEvents();
            this.showToast('已刷新强化选项！', '#ffe27a');
          }
        });
      }
      return;
    }
    if (p && (g.state === 'levelup' || g.state === 'bossChoice')) {
      if (hitChoice(this, x, y) === p) {
        app.sound.uiTap();
        if (g.state === 'levelup') g.pickRelic(p);
        else g.pickBossRelic(p);
      }
    }
  }
}

// ---- 绘制 ----
const { drawSwing, drawCombo, drawSwingGuide, drawFingerHint, drawClearBanner, drawResumeHint, drawPlayToast, drawStick, drawOverdriveBtn, drawUltBtn, drawUltBanner, drawContractBanner } = __require(28);
const { drawChoices, drawBossChoice, drawPause, drawResult, drawRevive } = __require(31);

SwingScene.prototype.draw = function (ctx) {
  const g = this.game;
  drawSwing(ctx, this);
  if (!this.overlay && g.state !== 'levelup' && g.state !== 'bossChoice') {
    drawCombo(ctx, this);
    // 通关横幅和新手引导在同一位置：横幅出现的那几秒先不画引导
    if (this.guide === 1 && !(this.clearBanner > 0)) drawSwingGuide(ctx, this);
    drawFingerHint(ctx, this);
    drawClearBanner(ctx, this);
    drawResumeHint(ctx, this);
    drawStick(ctx, this);
    drawUltBanner(ctx, this);
    drawUltBtn(ctx, this);
    drawOverdriveBtn(ctx, this);
    drawContractBanner(ctx, this);
  }
  if (g.state === 'levelup') drawChoices(ctx, this);
  else if (g.state === 'bossChoice') drawBossChoice(ctx, this);
  if (this.overlay === 'pause') drawPause(ctx, this);
  else if (this.overlay === 'result') drawResult(ctx, this);
  else if (this.overlay === 'revive') drawRevive(ctx, this);
  // 提示文字画在最上层
  drawPlayToast(ctx, this);
};

exports.SwingScene = SwingScene;
};

// ---- src/scenes/playOverlays.js ----
__modules[31] = function(exports) {
// 对局画面（三）：盖在对局上方的弹层。
// 包括升级自选、僵尸王被打倒后的二选一、暂停、结算、复活。

const { TAU } = __require(3);
const { C, font } = __require(16);
const { woodPanel, brassButton, woodButton, roundRect, clipRound, outlinedText, fitText, wrapText, drawLines, medallion, titleText, shade } = __require(19);
const { drawIcon, drawRelicIcon } = __require(20);
const { SWING_RELIC_BY_ID, SWING_BOSS_RELICS, SWING_TWIN, RARITY, SYNERGIES, BALL_EFFECT_INFO, CONTRACT_BY_ID, BOSS_DEFS, synergyHint } = __require(7);
const { choiceRects, overlayRects, attrMaxScroll, playScale, rerollRect, pauseOverdriveRect } = __require(29);
// 把面板后面的对局压暗
function dim(ctx, scene, alpha) {
  const app = scene.app;
  ctx.fillStyle = 'rgba(3,5,18,' + alpha + ')';
  ctx.fillRect(0, 0, app.w, app.h);
}

// 带标题的玻璃面板
function panel(ctx, scene, title, rect, s) {
  woodPanel(ctx, rect.x, rect.y, rect.w, rect.h, { radius: 20, rivets: true });
  if (title) titleText(ctx, title, scene.app.w / 2, rect.y + 36 * s, 26 * s);
}

// 弹层里的一颗按钮。kind 决定样式：brass 是主按钮，wood 是次按钮，danger 是提醒用的红色按钮
function button(ctx, scene, rect, label, kind, pressed, s) {
  if (kind === 'brass') brassButton(ctx, rect.x, rect.y, rect.w, rect.h, label, pressed ? 1 : 0, { size: 18 * s });
  else if (kind === 'danger') brassButton(ctx, rect.x, rect.y, rect.w, rect.h, label, pressed ? 1 : 0, { size: 16 * s, top: '#ffb0a0', bottom: '#d9604e', side: '#7a2a1e' });
  else woodButton(ctx, rect.x, rect.y, rect.w, rect.h, label, pressed ? 1 : 0, { size: 17 * s });
}

// 一行图标加文字，整体居中
function iconLine(ctx, scene, icon, color, text, cx, y, s, size) {
  ctx.font = font((size || 18) * s, 900);
  const tw = ctx.measureText(text).width;
  const total = 22 * s + tw;
  drawIcon(ctx, icon, cx - total / 2 + 9 * s, y, 10 * s, color);
  ctx.fillStyle = color;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, cx - total / 2 + 22 * s, y + 1);
}

// ---- 升级：每次给最多四项强化，玩家自己挑一项 ----
function drawChoices(ctx, scene) {
  drawAttrs(ctx, scene);
}

// 升级卡片的圆角
const CARD_RADIUS = 16;

// 四档稀有度的卡片外观，四档一眼能分开：
//   普通：素色深蓝玻璃、灰色细边、小号灰标签，不发光；
//   稀有：偏蓝的渐变底、蓝色描边带一圈柔光、蓝色小药丸；
//   史诗：偏紫的渐变底、更粗的紫色描边、一道缓慢扫过的高光、图标底盘外的小星点、紫色小药丸；
//   传奇：偏金的渐变底、双层金色描边、持续呼吸的外发光、图标底盘后缓慢旋转的放射光、
//         两侧边缘上升的小光点、金色小药丸，并整体略微放大上浮。
// lift / grow 只是画的时候的视觉偏移，点击区域仍然以 playLayout 给出的矩形为准。
const CARD_LOOK = {
  common: { top: '#262e6a', bottom: '#131840', rim: 'rgba(185,179,166,0.62)', rimBottom: 'rgba(120,116,108,0.45)', rimW: 1.2, bar: 2.5, pill: false, halo: 'rgba(2,4,16,0.7)', blur: 14, lift: 0, grow: 0 },
  rare: { top: '#1c3f86', bottom: '#0f1a4a', rim: '#58b7ff', rimBottom: '#2a6fb8', rimW: 1.8, bar: 3, pill: true, halo: 'rgba(88,183,255,0.85)', blur: 16, lift: 0, grow: 0 },
  epic: { top: '#43298a', bottom: '#1a1146', rim: '#c47bff', rimBottom: '#7a3fc0', rimW: 2.4, bar: 3.5, pill: true, halo: 'rgba(196,123,255,0.9)', blur: 18, lift: 0, grow: 0 },
  legendary: { top: '#6e4d1c', bottom: '#2a1a0c', rim: '#ffb03a', rimBottom: '#b8761a', rimW: 2.6, bar: 4, pill: true, halo: 'rgba(255,176,58,0.95)', blur: 22, lift: 4, grow: 0.03 },
};

// 链锤对局的升级界面：每次最多四项强化，排成两列两行，每项带一个稀有度，由玩家自己挑
function drawAttrs(ctx, scene) {
  const app = scene.app;
  const s = playScale(app);
  const b = scene.battle;
  // 压暗得比别的弹层更狠一些，让底下的对局状态栏（波次、生命）不再和标题抢注意力
  dim(ctx, scene, 0.9);
  const rects = choiceRects(scene);
  // 标题固定在顶部，不跟着列表滚动
  const titleY = app.safeTop + 22 * s;
  outlinedText(ctx, '升级！选一项强化', app.w / 2, titleY, 24 * s, C.brassLight);
  outlinedText(ctx, '等级 ' + b.level + (b.pending > 1 ? ' · 还可再选 ' + (b.pending - 1) + ' 次' : ''), app.w / 2, titleY + 24 * s, 13 * s, C.creamDim, { line: 0 });
  // 卡片只画在标题下面、提示上面这段区域里：滑出去的卡片不会盖住标题
  const clipTop = app.safeTop + 58 * s;
  const clipBottom = app.h - app.safeBottom - 46 * s;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, clipTop, app.w, clipBottom - clipTop);
  ctx.clip();
  // 先把所有卡片背后的光晕画完，再画卡片本体：后面那张卡的光不会盖住前面那张卡的描边
  b.choices.forEach((c, i) => { if (rects[i]) drawChoiceHalo(ctx, scene, rects[i], c, s); });
  b.choices.forEach((c, i) => { if (rects[i]) drawChoiceCard(ctx, scene, rects[i], c, s, i); });
  ctx.restore();
  // 卡片上方或下方空隙充足时，展示一行紧凑「已选构筑栏」
  if (attrMaxScroll(scene) === 0 && b.relics) {
    const owned = Object.keys(b.relics).filter(id => b.relics[id] > 0 && SWING_RELIC_BY_ID[id]);
    if (b.twin) owned.unshift('twin');
    if (owned.length) {
      const lowest = Math.max(...rects.map(r => r.y + r.h));
      if (clipBottom - lowest >= 34 * s) {
        const sy = lowest + (clipBottom - lowest) / 2;
        const maxShow = Math.min(owned.length, 8);
        const step = 30 * s;
        const x0 = app.w / 2 - ((maxShow - 1) * step) / 2;
        for (let k = 0; k < maxShow; k++) {
          const rid = owned[k];
          const px = x0 + k * step;
          ctx.fillStyle = 'rgba(10,14,42,0.85)';
          ctx.beginPath(); ctx.arc(px, sy, 12 * s, 0, TAU); ctx.fill();
          ctx.strokeStyle = rid === 'twin' ? '#ffe27a' : 'rgba(243,207,109,0.55)';
          ctx.lineWidth = 1;
          ctx.stroke();
          drawRelicIcon(ctx, rid, px, sy, 7 * s, '#ffe27a');
          if (rid !== 'twin') {
            ctx.fillStyle = '#ffe27a';
            ctx.font = font(8 * s, 900);
            ctx.textAlign = 'right';
            ctx.textBaseline = 'bottom';
            ctx.fillText(String(b.relics[rid]), px + 11 * s, sy + 12 * s);
          }
        }
      }
    }
  }
  // 内容比一屏长时，在底部提示可以滑动；否则若还有刷新次数，显示刷新强化按钮
  if (attrMaxScroll(scene) > 0) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = C.creamDim;
    ctx.font = font(12 * s, 400);
    ctx.fillText('上下滑动查看更多', app.w / 2, clipBottom + 24 * s);
  } else if (b.rerolls > 0) {
    const rr = rerollRect(scene);
    woodButton(ctx, rr.x, rr.y, rr.w, rr.h, '刷新强化 (' + b.rerolls + ')', scene.press === 'reroll' ? 1 : 0, { size: 13 * s });
  } else if (b.adRerollsLeft > 0 && app.platform.hasRewardedAd && app.platform.hasRewardedAd()) {
    const rr = rerollRect(scene);
    brassButton(ctx, rr.x, rr.y, rr.w, rr.h, '看视频刷新 (' + b.adRerollsLeft + ')', scene.press === 'adReroll' ? 1 : 0, { size: 12.5 * s });
  }
}

// 卡片的位置变换：传奇卡整体略微放大并上浮，按下时往下压一点。
// 光晕和卡片本体用的是同一套变换，所以两张卡之间的间隙不会因为放大而错位
function cardTransform(ctx, r, look, pressed, s) {
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  ctx.translate(cx, cy + (pressed ? 2 : -look.lift * s));
  const k = 1 + look.grow;
  ctx.scale(k, k);
  ctx.translate(-cx, -cy);
}

// 卡片背后的一圈光：整块圆角矩形当光源描一遍阴影，卡片本体随后会把它整个盖住，只留下外面那一圈。
// 光源不能只描边：细线模糊之后淡得几乎看不见。阴影的模糊和偏移按设备像素算，不跟着画布的缩放走，所以要乘上 dpr
function drawChoiceHalo(ctx, scene, r, c, s) {
  const look = CARD_LOOK[c.rarity] || CARD_LOOK.common;
  if (!choiceDef(c)) return;
  const dpr = scene.app.dpr || 1;
  let color = look.halo, blur = look.blur;
  if (c.rarity === 'legendary') {
    // 传奇的外发光一直在呼吸：亮的时候更亮、晕得也更开
    const k = 0.5 + 0.5 * Math.sin((scene.t || 0) * 2.4);
    color = 'rgba(255,176,58,' + (0.55 + 0.45 * k).toFixed(3) + ')';
    blur = 16 + 12 * k;
  }
  ctx.save();
  cardTransform(ctx, r, look, scene.press === c.id, s);
  ctx.shadowColor = color;
  ctx.shadowBlur = blur * dpr;
  ctx.shadowOffsetY = (c.rarity === 'common' ? 5 : 2) * dpr;
  ctx.fillStyle = color;
  roundRect(ctx, r.x, r.y, r.w, r.h, CARD_RADIUS);
  ctx.fill();
  ctx.restore();
}

// 史诗卡上一道缓慢扫过的高光：一条斜着的亮带从左滑到右，滑出去之后隔一会儿再来
function drawSweep(ctx, r, s, t) {
  const k = (t % 3.6) / 1.6;
  if (k > 1) return;
  const band = 22 * s;
  ctx.save();
  clipRound(ctx, r.x, r.y, r.w, r.h, CARD_RADIUS);
  ctx.translate(r.x - band * 2 + (r.w + band * 4) * k, r.y + r.h / 2);
  ctx.rotate(0.32);
  const g = ctx.createLinearGradient(-band, 0, band, 0);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.28)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(-band, -r.h, band * 2, r.h * 2);
  ctx.restore();
}

// 史诗卡图标底盘外的几颗小星点，一闪一闪的
function drawStars(ctx, cx, cy, r, s, t) {
  // [相对底盘中心的横向位置, 纵向位置, 闪烁相位]，都以底盘半径为单位
  const spots = [[-1.28, -0.5, 0], [1.22, -0.72, 1.3], [1.48, 0.3, 2.6], [-1.46, 0.46, 3.9], [0.22, -1.32, 5.2]];
  ctx.save();
  ctx.fillStyle = '#ffffff';
  for (const [dx, dy, ph] of spots) {
    const x = cx + dx * r, y = cy + dy * r, size = 3.4 * s;
    ctx.globalAlpha = 0.35 + 0.65 * Math.abs(Math.sin(t * 1.8 + ph));
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4, rr = i % 2 === 0 ? size : size * 0.32;
      if (i === 0) ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      else ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

// 传奇卡图标底盘后面缓慢旋转的放射光
function drawRays(ctx, cx, cy, r, t) {
  const n = 10;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(t * 0.4);
  // 径向渐变绕着圆心转起来不变样，所以一张渐变够所有光柱用
  const g = ctx.createRadialGradient(0, 0, r * 0.55, 0, 0, r * 1.75);
  g.addColorStop(0, 'rgba(255,216,120,0.78)');
  g.addColorStop(1, 'rgba(255,216,120,0)');
  ctx.fillStyle = g;
  for (let i = 0; i < n; i++) {
    ctx.rotate(TAU / n);
    ctx.beginPath();
    ctx.moveTo(-r * 0.2, 0);
    ctx.lineTo(0, -r * 1.75);
    ctx.lineTo(r * 0.2, 0);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

// 传奇卡两侧边缘上升的小光点：一边四颗，各自淡入、上升、淡出
function drawSparks(ctx, r, s, t) {
  ctx.save();
  ctx.fillStyle = '#fff2c4';
  for (let i = 0; i < 8; i++) {
    const life = (t * 0.42 + i * 0.37) % 1;
    const inset = (4 + 4 * ((i * 0.618) % 1)) * s;
    const x = (i % 2 === 0 ? r.x + inset : r.x + r.w - inset) + Math.sin(t * 2 + i) * 1.5 * s;
    const y = r.y + r.h - 8 * s - (r.h - 20 * s) * life;
    ctx.globalAlpha = 0.95 * Math.sin(life * Math.PI);
    ctx.beginPath();
    ctx.arc(x, y, (1.2 + 1.2 * ((i * 0.77) % 1)) * s, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

// 稀有度标签：稀有以上做成一颗小药丸，普通只是一行小号灰字
function rarityTag(ctx, label, cx, cy, col, s, pill) {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = font(11 * s, 800);
  if (!pill) {
    ctx.fillStyle = col;
    ctx.fillText(label, cx, cy);
    return;
  }
  const w = ctx.measureText(label).width + 20 * s;
  const h = 17 * s;
  ctx.fillStyle = shade(col, -0.62);
  roundRect(ctx, cx - w / 2, cy - h / 2, w, h, h / 2);
  ctx.fill();
  ctx.strokeStyle = col;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.fillStyle = shade(col, 0.45);
  ctx.fillText(label, cx, cy + 0.5);
}

// 这张卡片用哪份定义：「双锤」是特殊选项，不在普通强化表里，名称、说明取它自己的定义。
// 认不出来的 id 返回 undefined，画卡片的两步都直接跳过，免得界面崩掉
function choiceDef(c) {
  return c.id === SWING_TWIN.id ? SWING_TWIN : SWING_RELIC_BY_ID[c.id];
}

// 画一张升级卡片：底板、稀有度装饰、图标、名称、稀有度标签、等级和说明
function drawChoiceCard(ctx, scene, r, c, s, i) {
  const b = scene.battle;
  const t = scene.t || 0;
  const look = CARD_LOOK[c.rarity] || CARD_LOOK.common;
  const col = C.rarity[c.rarity] || C.rarity.common;
  const twin = c.id === SWING_TWIN.id;
  const def = choiceDef(c);
  if (!def) return;
  const lv = twin ? 0 : b.lv(c.id);
  // 这次选择会让这项强化到达的等级
  const next = twin ? 1 : Math.min(def.max, lv + (RARITY[c.rarity] || { mult: 1 }).mult);
  const cx = r.x + r.w / 2;
  const iconY = r.y + 52 * s;
  const discR = 28 * s;

  ctx.save();
  cardTransform(ctx, r, look, scene.press === c.id, s);
  // 底板：普通是素色深蓝玻璃，越往上底色越偏稀有度色，描边也越粗
  woodPanel(ctx, r.x, r.y, r.w, r.h, {
    radius: CARD_RADIUS, shadow: false,
    top: look.top, bottom: look.bottom, rim: look.rim, rimBottom: look.rimBottom, rimWidth: look.rimW,
  });
  // 顶部的稀有度色条：稀有度越高越粗
  ctx.fillStyle = col;
  roundRect(ctx, r.x + 12 * s, r.y + 8 * s, r.w - 24 * s, look.bar * s, look.bar * s / 2);
  ctx.fill();
  if (c.rarity === 'legendary') {
    // 双层金边：外面一圈亮金，里面再套一圈细的
    ctx.strokeStyle = 'rgba(255,232,170,0.72)';
    ctx.lineWidth = 1.2 * s;
    roundRect(ctx, r.x + 5 * s, r.y + 5 * s, r.w - 10 * s, r.h - 10 * s, CARD_RADIUS - 4 * s);
    ctx.stroke();
  }
  if (c.rarity === 'epic') drawSweep(ctx, r, s, t + i * 0.9);
  // 图标底盘和它后面的装饰
  if (c.rarity === 'legendary') drawRays(ctx, cx, iconY, discR, t);
  else if (c.rarity === 'epic') drawStars(ctx, cx, iconY, discR, s, t);
  medallion(ctx, cx, iconY, discR, shade(col, -0.2), c.rarity === 'rare' ? 'rgba(88,183,255,0.32)' : c.rarity === 'epic' ? 'rgba(196,123,255,0.36)' : null);
  drawRelicIcon(ctx, c.id, cx, iconY, 19 * s, col);
  // 流派标签（左上角一枚小圆标：臂 / 锤 / 力 / 尸 / 元 / 双）
  const lineTag = twin ? '双' : (def.line || '');
  if (lineTag) {
    const tagCol = { 臂: '#8fe3ff', 锤: '#ffd27a', 力: '#ff8a6b', 尸: '#b4ff6e', 元: '#c49bff', 双: '#ffe27a' }[lineTag] || C.creamDim;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = shade(tagCol, -0.62);
    roundRect(ctx, r.x + 10 * s, r.y + 14 * s, 20 * s, 16 * s, 8 * s);
    ctx.fill();
    ctx.strokeStyle = tagCol;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = tagCol;
    ctx.font = font(10 * s, 800);
    ctx.fillText(lineTag, r.x + 20 * s, r.y + 22.5 * s);
  }
  // 流派共鸣提示：若再拿这一张就能立刻觉醒超武共鸣，在卡片内顶部打上醒目金色标记
  const syn = synergyHint(scene.battle, c.id);
  if (syn) {
    const pulse = 0.72 + Math.sin(t * 7) * 0.28;
    ctx.save();
    ctx.globalAlpha = pulse;
    ctx.fillStyle = '#ffe27a';
    roundRect(ctx, r.x + 33 * s, r.y + 14 * s, 44 * s, 15 * s, 7.5 * s);
    ctx.fill();
    ctx.fillStyle = '#1d1204';
    ctx.font = font(8.5 * s, 900);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('⚡觉醒', r.x + 55 * s, r.y + 22 * s);
    ctx.restore();
  }
  // 等级：这次选择会到达的等级。高稀有度可能一次就把它点满，这时明确写出「已满级」；双锤没有等级
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = !twin && next >= def.max ? C.rarity.legendary : C.brassLight;
  ctx.font = font(12 * s, 800);
  ctx.fillText(twin ? '新武器' : next >= def.max ? '满级 Lv.' + next : (lv > 0 ? lv + ' → ' + next : 'Lv.' + next), r.x + r.w - 12 * s, r.y + 22 * s);
  // 名称
  ctx.textAlign = 'center';
  ctx.fillStyle = C.cream;
  ctx.font = font(18 * s, 900);
  ctx.fillText(def.name, cx, r.y + 102 * s);
  // 稀有度
  rarityTag(ctx, C.rarityName[c.rarity] || '', cx, r.y + 124 * s, col, s, look.pill);
  // 效果说明，最多三行，在标签下面整体居中
  ctx.fillStyle = C.creamDim;
  ctx.font = font(12 * s, 400);
  const text = def.desc.indexOf('{v}') >= 0 ? def.desc.replace('{v}', def.per * next) : def.desc;
  const lines = wrapText(ctx, text, r.w - 22 * s, 3);
  drawLines(ctx, lines, cx, r.y + 140 * s + (3 - lines.length) * 7.5 * s, 15 * s, 'center');
  if (c.rarity === 'legendary') drawSparks(ctx, r, s, t);
  ctx.restore();
}

// ---- 僵尸王被打倒后的二选一 ----
function drawBossChoice(ctx, scene) {
  const app = scene.app;
  const s = playScale(app);
  dim(ctx, scene, 0.8);
  const rects = choiceRects(scene);
  titleText(ctx, '僵尸王被打倒了', app.w / 2, rects[0].y - 46 * s, 26 * s);
  outlinedText(ctx, '选择一项强化', app.w / 2, rects[0].y - 18 * s, 14 * s, C.creamDim, { line: 0 });
  scene.battle.choices.forEach((id, i) => {
    const r = rects[i];
    const def = SWING_BOSS_RELICS.find(x => x.id === id);
    const pressed = scene.press === id;
    ctx.save();
    if (pressed) ctx.translate(0, 2);
    woodPanel(ctx, r.x, r.y, r.w, r.h, { radius: 18, top: '#3a3480', bottom: '#1a1a50', rim: 'rgba(196,123,255,0.85)' });
    medallion(ctx, r.x + r.w / 2, r.y + 62 * s, 38 * s, 'rgba(196,123,255,0.9)', 'rgba(196,123,255,0.3)');
    drawRelicIcon(ctx, id, r.x + r.w / 2, r.y + 62 * s, 28 * s, C.rarity.legendary);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const size = fitText(ctx, def.name, r.w - 20 * s, 20 * s, 900, s);
    outlinedText(ctx, def.name, r.x + r.w / 2, r.y + 120 * s, size, C.rarity.legendary);
    ctx.fillStyle = C.cream;
    ctx.font = font(14 * s, 400);
    const lines = wrapText(ctx, def.desc, r.w - 28 * s, 2);
    drawLines(ctx, lines, r.x + r.w / 2, r.y + 144 * s, 20 * s, 'center');
    // 已经拿过几层：叠层时效果递减，标出来免得玩家以为是新的
    const owned = scene.battle.bossCount(id);
    if (owned > 0) {
      ctx.fillStyle = C.creamDim;
      ctx.font = font(12 * s, 700);
      ctx.fillText('已有 ' + owned + ' 层', r.x + r.w / 2, r.y + 190 * s);
    }
    ctx.restore();
  });
}

// ---- 暂停 ----
function drawPause(ctx, scene) {
  dim(ctx, scene, 0.62);
  const R = overlayRects(scene);
  const s = R.s;
  panel(ctx, scene, '暂停', R.panel, s);
  const g = scene.game;
  if (g && g.stats) {
    const cx = scene.app.w / 2;
    const x0 = R.panel.x + 20 * s;
    const boxW = R.panel.w - 40 * s;
    const y0 = R.panel.y + 62 * s;
    const eff = BALL_EFFECT_INFO[g.effect || 'none'] || BALL_EFFECT_INFO.none;
    ctx.fillStyle = 'rgba(8,10,32,0.55)';
    roundRect(ctx, x0, y0, boxW, 130 * s, 12 * s);
    ctx.fill();
    ctx.strokeStyle = 'rgba(201,150,46,0.3)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = C.brassLight;
    ctx.font = font(12 * s, 800);
    const formName = g.heroForm && g.heroForm.name ? g.heroForm.name : '觉醒脑核';
    ctx.fillText('本局构筑 · ' + formName, x0 + 10 * s, y0 + 17 * s);
    ctx.textAlign = 'right';
    ctx.fillStyle = eff.color;
    ctx.font = font(11 * s, 800);
    ctx.fillText('链锤：' + eff.tag + (g.twin ? ' · 双锤' : ''), x0 + boxW - 10 * s, y0 + 17 * s);

    // 已激活共鸣 & 强化清单
    const synNames = SYNERGIES.filter(sy => g.synergies && g.synergies[sy.id]).map(sy => sy.name);
    const contractNames = Object.keys(g.contracts || {}).map(id => CONTRACT_BY_ID[id] && CONTRACT_BY_ID[id].name).filter(Boolean);
    const relics = [];
    for (const id of Object.keys(g.relics || {})) {
      const def = SWING_RELIC_BY_ID[id];
      if (def && g.relics[id] > 0) relics.push(def.name + 'Lv.' + g.relics[id]);
    }
    for (const b of SWING_BOSS_RELICS) {
      const cnt = g.bossCount ? g.bossCount(b.id) : 0;
      if (cnt > 0) relics.push('★' + b.name + (cnt > 1 ? '×' + cnt : ''));
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = synNames.length ? '#ffe27a' : C.creamDim;
    const synTxt = '共鸣(' + synNames.length + '/' + SYNERGIES.length + ')：' + (synNames.length ? synNames.join(' · ') : '双锤+雷弧 / 冰环+爆燃 / 拾荒+雷弧等');
    ctx.font = font(fitText(ctx, synTxt, boxW - 20 * s, 11, 600, s), 600, s);
    ctx.fillText(synTxt, x0 + 10 * s, y0 + 40 * s);

    ctx.fillStyle = C.cream;
    const rTxt = relics.length ? relics.join('  ') : '暂未获得强化';
    const rLines = wrapText(ctx, rTxt, boxW - 20 * s, 2);
    drawLines(ctx, rLines, x0 + 10 * s, y0 + 62 * s, 16 * s, 'left');

    if (contractNames.length) {
      ctx.fillStyle = '#c47bff';
      ctx.font = font(fitText(ctx, '契约：' + contractNames.join(' · '), boxW - 20 * s, 10.5, 700, s), 700, s);
      ctx.fillText('契约：' + contractNames.join(' · '), x0 + 10 * s, y0 + 95 * s);
    }

    // 实战统计
    const st = g.stats;
    ctx.textAlign = 'center';
    ctx.fillStyle = C.creamDim;
    const statTxt = '击杀 ' + (st.kills || 0) + ' · 甩鞭 ' + (st.whips || 0) + ' · 反杀 ' + (st.deflects || 0) + ' · 爆桶 ' + (st.barrels || 0);
    ctx.font = font(fitText(ctx, statTxt, boxW - 16 * s, 11, 700, s), 700, s);
    ctx.fillText(statTxt, cx, y0 + 116 * s);

    // 暴走释放方式切换胶囊（自动 / 手动）
    const odr = pauseOverdriveRect(scene);
    const manual = g.overdriveMode === 'manual';
    ctx.fillStyle = manual ? 'rgba(104,212,255,0.22)' : 'rgba(243,207,109,0.16)';
    roundRect(ctx, odr.x, odr.y, odr.w, odr.h, 12 * s); ctx.fill();
    ctx.strokeStyle = manual ? '#68d4ff' : 'rgba(243,207,109,0.6)'; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.fillStyle = manual ? '#8fe3ff' : C.brassLight;
    ctx.font = font(11 * s, 800);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('暴走：' + (manual ? '手动释放' : '自动释放'), odr.x + odr.w / 2, odr.y + odr.h / 2 + 0.5);
  }
  button(ctx, scene, R.resume, '继续游戏', 'brass', scene.press === 'resume', s);
  button(ctx, scene, R.home, '回到主页', 'wood', scene.press === 'home', s);
}

// ---- 结算 ----
function drawResult(ctx, scene) {
  const app = scene.app;
  const res = scene.result;
  dim(ctx, scene, 0.74);
  const R = overlayRects(scene);
  const s = R.s;
  woodPanel(ctx, R.panel.x, R.panel.y, R.panel.w, R.panel.h, { radius: 20, rivets: true });
  const cx = app.w / 2;
  const top = R.panel.y;
  // 标题：通关和失败用不同的文案与颜色
  // 标题：通关后进入无尽模式，所以「已通关」和「差一点」要分开
  const isRush = res.mode === 'bossrush' || res.mode === 'goldrush';
  const brTotal = res.bossRushTotal || BOSS_DEFS.length;
  const title = res.mode === 'bossrush'
    ? (res.bossRushWon ? '首领讨伐通关！' : '击败 ' + (res.bossRushSlain || 0) + '/' + brTotal + ' 首领')
    : res.mode === 'goldrush'
      ? '淘金狂潮结束'
      : res.won ? '已通关 · 无尽第 ' + res.wave + ' 波' : (res.wave >= 15 ? '差一点！' : '本局结束');
  outlinedText(ctx, title, cx, top + 40 * s, (res.won || isRush) ? 23 * s : 30 * s, (res.won || isRush) ? C.brassLight : C.cream);
  // 到达的波次
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = C.creamDim;
  ctx.font = font(14 * s, 400);
  ctx.fillText(res.mode === 'bossrush' ? '首领进度' : res.mode === 'goldrush' ? '狂潮时长' : '到达', cx, top + 76 * s);
  outlinedText(ctx, res.mode === 'bossrush' ? ((res.bossRushSlain || 0) + ' / ' + brTotal) : res.mode === 'goldrush' ? '60 秒' : ('第 ' + res.wave + ' 波'), cx, top + 106 * s, 32 * s, C.brassLight);
  // 三项数据
  const stats = [['打爆', res.kills], ['等级', res.level], ['最高连击', res.maxCombo]];
  stats.forEach(([label, value], i) => {
    const x = cx + (i - 1) * 104 * s;
    ctx.fillStyle = C.cream;
    ctx.font = font(20 * s, 900);
    ctx.fillText(String(value), x, top + 152 * s);
    ctx.fillStyle = C.creamDim;
    ctx.font = font(12 * s, 400);
    ctx.fillText(label, x, top + 174 * s);
  });
  // 分隔线
  ctx.fillStyle = 'rgba(201,150,46,0.35)';
  ctx.fillRect(R.panel.x + 28 * s, top + 198 * s, R.panel.w - 56 * s, 1);
  // 金币
  ctx.fillStyle = C.creamDim;
  ctx.font = font(13 * s, 400);
  ctx.fillText(scene.doubled ? '获得金币（已翻倍）' : '获得金币', cx, top + 218 * s);
  iconLine(ctx, scene, 'coin', C.brassLight, '+' + res.coins, cx, top + 244 * s, s, 24);
  // 战报亮点条（最高单锤 / 连锁炸飞 / 到达形态）
  const hlTxt = '单锤最高 ' + (res.maxHit || 0) + ' · 连锁炸飞 ' + (res.chainKills || 0) + ' · ' + (res.heroFormName || '觉醒脑核');
  ctx.fillStyle = 'rgba(243,207,109,0.10)';
  roundRect(ctx, R.panel.x + 24 * s, top + 262 * s, R.panel.w - 48 * s, 22 * s, 7 * s); ctx.fill();
  ctx.fillStyle = C.creamDim;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = font(fitText(ctx, hlTxt, R.panel.w - 60 * s, 10.5, 700, s), 700, s);
  ctx.fillText(hlTxt, cx, top + 273 * s + 0.5);
  // 金币下面的一行行结果：成就、每日挑战成绩、好友挑战结果。文字太长时缩小字号，保证不被面板边缘截掉
  const lines = res.lines || [];
  const stripW = R.panel.w - 56 * s;
  lines.forEach((ln, i) => {
    const y = top + 294 * s + i * 32 * s;
    ctx.fillStyle = ln.color === '#6fd66b' ? 'rgba(111,214,107,0.14)' : 'rgba(243,207,109,0.12)';
    roundRect(ctx, R.panel.x + 28 * s, y, stripW, 30 * s, 8 * s);
    ctx.fill();
    ctx.font = font(fitText(ctx, ln.text, stripW - 48 * s, 13, 700, s), 700, s);
    const tw = ctx.measureText(ln.text).width;
    const x0 = cx - (tw + 20 * s) / 2;
    drawIcon(ctx, ln.icon, x0 + 7 * s, y + 15 * s, 8 * s, C.brassLight);
    ctx.fillStyle = ln.color;
    ctx.textAlign = 'left';
    ctx.fillText(ln.text, x0 + 20 * s, y + 15 * s + 1);
  });
  // 右上角的分享按钮：把这一局的战绩发给好友
  const sr = R.share;
  const sp = scene.press === 'share';
  brassButton(ctx, sr.x, sr.y, sr.w, sr.h, '', sp ? 1 : 0, { radius: sr.h / 2 });
  drawIcon(ctx, 'share', sr.x + sr.w / 2, sr.y + (sp ? 3 : 0) + sr.h / 2, 8.5 * s, C.ink);
  // 按钮
  button(ctx, scene, R.again, '再来一局', 'brass', scene.press === 'again', s);
  if (R.double) button(ctx, scene, R.double, '看视频，金币翻倍', 'wood', scene.press === 'double', s);
  button(ctx, scene, R.home, '回到主页', 'wood', scene.press === 'home', s);
}

// ---- 复活 ----
function drawRevive(ctx, scene) {
  const app = scene.app;
  dim(ctx, scene, 0.74);
  const R = overlayRects(scene);
  const s = R.s;
  woodPanel(ctx, R.panel.x, R.panel.y, R.panel.w, R.panel.h, { radius: 20, rivets: true });
  const cx = app.w / 2;
  const top = R.panel.y;
  outlinedText(ctx, '别放弃', cx, top + 42 * s, 30 * s, C.brassLight);
  drawIcon(ctx, 'heart', cx, top + 96 * s, 26 * s, C.healRed);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = C.cream;
  ctx.font = font(16 * s, 700);
  ctx.fillText('你已经打到第 ' + scene.result.wave + ' 波', cx, top + 146 * s);
  ctx.fillStyle = C.creamDim;
  ctx.font = font(14 * s, 400);
  ctx.fillText('复活后恢复全部生命，并清掉逼近的僵尸', cx, top + 172 * s);
  button(ctx, scene, R.revive, '看视频，原地复活', 'brass', scene.press === 'revive', s);
  button(ctx, scene, R.giveup, '就这样结束', 'wood', scene.press === 'giveup', s);
}

exports.drawChoices = drawChoices;
exports.drawBossChoice = drawBossChoice;
exports.drawPause = drawPause;
exports.drawResult = drawResult;
exports.drawRevive = drawRevive;
};

// ---- src/scenes/talents.js ----
__modules[32] = function(exports) {
// 天赋页：20 项永久天赋分为 4 大页签（进攻 / 生存 / 操控 / 财运），支持分类共鸣与满级钻石突破（★1~★3）。

const { C, font, scaleOf } = __require(16);
const { woodPanel, brassButton, roundRect, progressBar, wrapText, drawLines, medallion, fitText } = __require(19);
const { drawIcon, drawRelicIcon, hasIconTexture } = __require(20);
const { PageFrame } = __require(33);
const { TALENTS, TALENT_TABS, TALENT_MAX_TIER } = __require(7);
const { talentPower, talentResonance } = __require(12);

const ICONS = {
  life: 'heart', gold: 'coin', luck: 'star', evolve: 'hero',
  aegis: 'star', revive_hp: 'heart', bossbane: 'trophy', xp: 'bolt', discount: 'gem',
};
const RELIC_ICONS = {
  sharp: 'sharp', balls: 'volley', bounce: 'bounce', crit: 'scope', blast: 'chain', fury: 'fire',
  break: 'break', leech: 'leech', whip: 'wind', knock: 'slam', magnet: 'magnet',
};
const SKILL_ICONS = {
  sharp: 'sharp', balls: 'giant', life: 'boss_vital', gold: 'magnet', bounce: 'wind',
  crit: 'scope', blast: 'chain', fury: 'fire', break: 'break', leech: 'leech', magnet: 'magnet',
};
const CAT_COLOR = { atk: '#ff7a5e', surv: '#6fd66b', ctrl: '#68d4ff', econ: '#ffe27a' };
const DISABLED = 'rgba(6,8,26,0.55)';

function coinOnBrass(ctx, cx, cy, r, dim) {
  medallion(ctx, cx, cy, r, dim ? 'rgba(150,158,205,0.45)' : 'rgba(201,150,46,0.85)');
  drawIcon(ctx, 'coin', cx, cy, r * 0.62);
}

function fmtPct(v) {
  const r = Math.round(v * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

class Talents {
  constructor() {
    this.frame = new PageFrame('天赋');
    this.tab = 'atk';
    this.press = null;
    this.pulse = {};
    this.t = 0;
    this.toast = null;
  }

  enter() {
    this.press = null;
    this.toast = null;
    this.t = 0;
    if (!TALENT_TABS.some(x => x.id === this.tab)) this.tab = 'atk';
  }

  activeTalents() { return TALENTS.filter(t => t.cat === this.tab); }

  // 顶部页签 + 共鸣条 + 列表可视区域
  layout(app) {
    const b = this.frame.body(app);
    const s = scaleOf(app.w, app.h);
    const tabGap = 6 * s;
    const tabW = (b.w - tabGap * 3) / 4;
    const tabH = 34 * s;
    const tabs = TALENT_TABS.map((tb, i) => ({
      ...tb, x: b.x + i * (tabW + tabGap), y: b.y, w: tabW, h: tabH,
    }));
    const resBar = { x: b.x, y: b.y + tabH + 8 * s, w: b.w, h: 30 * s };
    const listTop = resBar.y + resBar.h + 8 * s;
    const listH = Math.max(120 * s, b.y + b.h - listTop);
    const rowH = 104 * s, rowGap = 10 * s;
    return { b, s, tabs, resBar, listTop, listH, rowH, rowGap };
  }

  rows(app) {
    const L = this.layout(app);
    const list = this.activeTalents();
    return list.map((t, i) => ({
      t, x: L.b.x, y: L.listTop + i * (L.rowH + L.rowGap) - this.frame.scroll, w: L.b.w, h: L.rowH,
    }));
  }

  update(dt) {
    this.t += dt;
    if (this.toast) { this.toast.t += dt; if (this.toast.t > 1.8) this.toast = null; }
    for (const k in this.pulse) { this.pulse[k] += dt * 3; if (this.pulse[k] >= 1) delete this.pulse[k]; }
  }

  btnRect(r, s) {
    return { x: r.x + r.w - 112 * s, y: r.y + r.h - 50 * s, w: 100 * s, h: 39 * s };
  }

  onPress(x, y) {
    const app = this.app;
    if (this.frame.onDown(app, x, y)) { this.press = 'back'; return; }
    this.press = null;
    const L = this.layout(app);
    for (const tb of L.tabs) {
      if (x >= tb.x && x <= tb.x + tb.w && y >= tb.y && y <= tb.y + tb.h) {
        this.press = 'tab:' + tb.id;
        return;
      }
    }
    if (y < L.listTop || y > L.listTop + L.listH) return;
    for (const r of this.rows(app)) {
      const btn = this.btnRect(r, L.s);
      if (x >= btn.x && x <= btn.x + btn.w && y >= btn.y && y <= btn.y + btn.h) {
        this.press = r.t.id;
        return;
      }
    }
  }

  onMove(x, y) { this.frame.onMove(this.app, x, y); }

  onRelease(x, y) {
    const app = this.app;
    const p = this.press;
    this.press = null;
    if (this.frame.onUp() && p === 'back') { app.sound.uiBack(); app.go('home'); return; }
    if (!p || this.frame.moved) return;
    const L = this.layout(app);
    if (p.indexOf('tab:') === 0) {
      const next = p.slice(4);
      const tb = L.tabs.find(o => o.id === next);
      if (tb && x >= tb.x && x <= tb.x + tb.w && y >= tb.y && y <= tb.y + tb.h) {
        app.sound.uiTap();
        this.tab = next;
        this.frame.scroll = 0;
      }
      return;
    }
    if (y < L.listTop || y > L.listTop + L.listH) return;
    const r = this.rows(app).find(row => row.t.id === p);
    if (!r) return;
    const btn = this.btnRect(r, L.s);
    if (x < btn.x || x > btn.x + btn.w || y < btn.y || y > btn.y + btn.h) return;
    const lv = app.meta.talentLevel(p);
    if (lv >= r.t.max) {
      const br = app.meta.breakthroughTalent(p);
      if (br.ok) {
        app.sound.levelUp(); app.vibrate('heavy'); this.pulse[p] = 0;
        this.toast = { text: p === 'life' ? r.t.name + ' 突破至 ★' + br.tier + '（起始生命额外 +1）' : r.t.name + ' 突破至 ★' + br.tier + '（效果再提升 25%）', t: 0 };
      }
      else if (br.reason === 'no-gems') { app.sound.uiBack(); this.toast = { text: '钻石不够，需要 ' + br.cost.gems + ' 钻石', t: 0 }; }
      else if (br.reason === 'poor') { app.sound.uiBack(); this.toast = { text: '金币不够，需要 ' + br.cost.coins + ' 金币', t: 0 }; }
      else if (br.reason === 'max-tier') { app.sound.uiBack(); this.toast = { text: '这项天赋已经满破 ★3', t: 0 }; }
      return;
    }
    const res = app.meta.buyTalent(p);
    if (res.ok) { app.sound.levelUp(); app.vibrate('medium'); this.pulse[p] = 0; }
    else if (res.reason === 'poor') { app.sound.uiBack(); this.toast = { text: '金币不够，还差 ' + (res.cost - app.save.data.coins), t: 0 }; }
  }

  draw(ctx) {
    const app = this.app;
    const L = this.layout(app);
    const { s } = L;
    const d = app.save.data;
    this.frame.drawTop(ctx, app);

    // 4 大分类页签
    for (const tb of L.tabs) {
      const active = tb.id === this.tab;
      const sum = talentResonance(d.talents, tb.id).total;
      ctx.save();
      ctx.fillStyle = active ? tb.color + '33' : 'rgba(12,16,44,0.78)';
      roundRect(ctx, tb.x, tb.y, tb.w, tb.h, 10 * s); ctx.fill();
      ctx.strokeStyle = active ? tb.color : 'rgba(201,150,46,0.35)';
      ctx.lineWidth = active ? 2 : 1;
      roundRect(ctx, tb.x, tb.y, tb.w, tb.h, 10 * s); ctx.stroke();
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = active ? '#fff8e8' : C.creamDim;
      ctx.font = font(13 * s, active ? 900 : 700);
      ctx.fillText(tb.name + ' ' + sum, tb.x + tb.w / 2, tb.y + tb.h / 2 + 0.5);
      ctx.restore();
    }

    // 分类共鸣里程碑条（15 / 30 / 45 级激活）
    const res = talentResonance(d.talents, this.tab);
    const col = CAT_COLOR[this.tab] || C.brassLight;
    ctx.save();
    ctx.fillStyle = 'rgba(8,11,34,0.82)';
    roundRect(ctx, L.resBar.x, L.resBar.y, L.resBar.w, L.resBar.h, 9 * s); ctx.fill();
    ctx.strokeStyle = res.stage > 0 ? col : 'rgba(201,150,46,0.3)';
    ctx.lineWidth = 1;
    roundRect(ctx, L.resBar.x, L.resBar.y, L.resBar.w, L.resBar.h, 9 * s); ctx.stroke();
    const curTxt = res.stage > 0 ? res.def.name + ' Lv.' + res.stage + '：' + res.def.fmt(res.bonus) : res.def.name + '：' + res.total + '/15 解锁 ' + res.def.fmt(res.def.bonuses[0]);
    const nextTxt = res.stage > 0 && res.next ? '（下一档 ' + res.total + '/' + res.next + '）' : '';
    const lineTxt = curTxt + nextTxt;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = res.stage > 0 ? col : C.creamDim;
    ctx.font = font(fitText(ctx, lineTxt, L.resBar.w - 18 * s, 11.5, 700, s), 700, s);
    ctx.fillText(lineTxt, L.resBar.x + L.resBar.w / 2, L.resBar.y + L.resBar.h / 2 - 1 * s);
    const pct = res.next ? Math.min(1, res.total / res.next) : 1;
    progressBar(ctx, L.resBar.x + 12 * s, L.resBar.y + L.resBar.h - 5 * s, L.resBar.w - 24 * s, 3 * s, pct, col);
    ctx.restore();

    // 可滚动的 5 项天赋卡片
    const list = this.activeTalents();
    const total = list.length * (L.rowH + L.rowGap);
    this.frame.maxScroll = Math.max(0, total - L.listH);
    this.frame.scroll = Math.min(this.frame.scroll, this.frame.maxScroll);

    ctx.save();
    ctx.beginPath();
    ctx.rect(L.b.x - 4, L.listTop - 2, L.b.w + 8, L.listH + 4);
    ctx.clip();
    ctx.translate(0, -this.frame.scroll);
    for (let i = 0; i < list.length; i++) this.row(ctx, list[i], i, app, L);
    ctx.restore();

    if (this.toast) this.drawToast(ctx, app, s);
  }

  row(ctx, t, i, app, L) {
    const { s } = L;
    const x = L.b.x, y = L.listTop + i * (L.rowH + L.rowGap), w = L.b.w, h = L.rowH;
    const lv = app.meta.talentLevel(t.id);
    const tier = app.meta.talentTier(t.id);
    const maxed = lv >= t.max;
    const maxBreak = maxed && tier >= TALENT_MAX_TIER;
    const cost = app.meta.talentCost(t.id);
    const bCost = app.meta.breakthroughCost(t.id);
    const k = this.pulse[t.id] == null ? 1 : 1 + 0.08 * Math.sin(this.pulse[t.id] * Math.PI);
    const accent = CAT_COLOR[t.cat] || C.brassLight;

    woodPanel(ctx, x, y, w, h, { radius: 13, shadow: false });
    ctx.save();
    ctx.translate(x + 38 * s, y + 40 * s);
    ctx.scale(k, k);
    medallion(ctx, 0, 0, 24 * s, tier > 0 ? '#ffe27a' : accent, (tier > 0 ? '#ffe27a' : accent) + '40');
    if (SKILL_ICONS[t.id] && hasIconTexture(SKILL_ICONS[t.id])) drawRelicIcon(ctx, SKILL_ICONS[t.id], 0, 0, 14 * s, C.brassLight);
    else if (RELIC_ICONS[t.id]) drawRelicIcon(ctx, RELIC_ICONS[t.id], 0, 0, 14 * s, accent);
    else drawIcon(ctx, ICONS[t.id] || 'star', 0, 0, 14 * s, accent);
    ctx.restore();

    // 名称与突破星标
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = C.cream;
    ctx.font = font(17 * s, 900);
    const starTxt = tier > 0 ? ' ' + '★'.repeat(tier) : '';
    ctx.fillText(t.name, x + 72 * s, y + 21 * s);
    if (starTxt) {
      const nw = ctx.measureText(t.name).width;
      ctx.fillStyle = '#ffe27a';
      ctx.font = font(12 * s, 900);
      ctx.fillText(starTxt, x + 72 * s + nw, y + 21 * s);
    }

    ctx.fillStyle = maxBreak ? '#ffe27a' : maxed ? '#c47bff' : C.brassLight;
    ctx.font = font(12 * s, 700);
    ctx.textAlign = 'right';
    ctx.fillText(maxBreak ? '已满破 ★3' : maxed ? '满级可突破' : '等级 ' + lv + ' / ' + t.max, x + w - 14 * s, y + 21 * s);

    // 效果说明
    const text = this.describe(t, lv, tier);
    ctx.fillStyle = C.creamDim;
    ctx.font = font(12 * s, 400);
    const lines = wrapText(ctx, text, w - 72 * s - 118 * s, 2);
    drawLines(ctx, lines, x + 72 * s, y + 36 * s, 16 * s);

    // 等级条
    progressBar(ctx, x + 16 * s, y + h - 24 * s, w - 146 * s, 7 * s, lv / t.max, maxed ? '#ffe27a' : C.xpTeal, { frame: true });

    // 右侧按钮：升级 / 钻石突破 / 已满破
    const btn = this.btnRect({ x, y, w, h }, s);
    const pressed = this.press === t.id;
    if (maxBreak) {
      ctx.fillStyle = DISABLED;
      roundRect(ctx, btn.x, btn.y, btn.w, btn.h, 10 * s); ctx.fill();
      ctx.strokeStyle = 'rgba(255,226,122,0.5)'; ctx.lineWidth = 1.2;
      roundRect(ctx, btn.x + 0.6, btn.y + 0.6, btn.w - 1.2, btn.h - 1.2, 10 * s); ctx.stroke();
      ctx.fillStyle = '#ffe27a'; ctx.font = font(13 * s, 800); ctx.textAlign = 'center';
      ctx.fillText('已满破', btn.x + btn.w / 2, btn.y + btn.h / 2 + 1);
    } else if (maxed && bCost) {
      const canBreak = app.save.data.gems >= bCost.gems && app.save.data.coins >= bCost.coins;
      const btnOpts = canBreak
        ? { top: '#d4a2ff', bottom: '#7a3fc0', side: '#3d1968', textColor: '#ffffff' }
        : { top: '#3c4370', bottom: '#222748', side: '#13162e' };
      const oy = pressed ? 3 : 0;
      brassButton(ctx, btn.x, btn.y, btn.w, btn.h, null, pressed ? 1 : 0, btnOpts);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = canBreak ? '#fff8ff' : 'rgba(217,195,155,0.68)';
      ctx.font = font(11 * s, 900);
      ctx.fillText('突破 ★' + (tier + 1), btn.x + btn.w / 2, btn.y + 12 * s - oy);
      const cTxt = bCost.coins >= 1000 ? (bCost.coins / 1000) + 'k' : String(bCost.coins);
      const costLine = bCost.gems + '钻 ' + cTxt + '金';
      ctx.font = font(fitText(ctx, costLine, btn.w - 10 * s, 10, 800, s), 800, s);
      ctx.fillText(costLine, btn.x + btn.w / 2, btn.y + 27 * s - oy);
    } else {
      const afford = app.save.data.coins >= cost;
      const oy = pressed ? 3 : 0;
      const btnOpts = afford ? { textColor: C.ink } : { top: '#3c4370', bottom: '#222748', side: '#13162e' };
      brassButton(ctx, btn.x, btn.y, btn.w, btn.h, null, pressed ? 1 : 0, btnOpts);
      coinOnBrass(ctx, btn.x + 20 * s, btn.y + btn.h / 2 - oy, 8.5 * s, !afford);
      ctx.fillStyle = afford ? C.ink : 'rgba(217,195,155,0.62)';
      ctx.font = font(12.5 * s, 900); ctx.textAlign = 'left';
      ctx.fillText(cost >= 10000 ? (cost / 1000).toFixed(1) + 'k' : String(cost), btn.x + 32 * s, btn.y + btn.h / 2 + 1 - oy);
    }
  }

  static lineText(label, per, effLv, max, rawLv) {
    if (rawLv === 0) return label + ' +' + fmtPct(per) + '% / 级';
    return label + ' +' + fmtPct(per * effLv) + '%' + (rawLv >= max ? '（已满）' : '，每级 +' + fmtPct(per) + '%');
  }

  static tierText(label, every, gain, unit, lv, max) {
    const cur = Math.floor(lv / every) * gain;
    const need = every - lv % every;
    const curText = label + ' +' + cur + unit;
    if (lv >= max) return curText;
    const prog = lv % every > 0 ? '（' + (lv % every) + '/' + every + '）' : '';
    return cur === 0 ? '再升 ' + need + ' 级' + label + ' +' + gain + unit + prog : curText + '，再升 ' + need + ' 级+' + gain + unit + prog;
  }

  describe(t, lv, tier) {
    const eff = talentPower({ [t.id]: lv }, { [t.id]: tier || 0 }, t.id);
    switch (t.id) {
      case 'sharp': return Talents.lineText('链锤伤害', 8, eff, t.max, lv);
      case 'balls': return Talents.lineText('锤头变大', 2, eff, t.max, lv);
      case 'life': {
        const base = Talents.tierText('起始生命', 5, 1, ' 点', lv, t.max);
        return tier > 0 ? base + '（突破额外 +' + tier + ' 点）' : (lv >= t.max ? base + '（突破每阶额外 +1 点）' : base);
      }
      case 'gold': return Talents.lineText('金币获取', 10, eff, t.max, lv);
      case 'bounce': return Talents.lineText('手臂发力', 4, eff, t.max, lv);
      case 'luck': return Talents.lineText('高稀有概率', 2, eff, t.max, lv);
      case 'crit': return lv === 0 ? '暴击率 +1.5%、暴伤 +6% / 级' : '暴击率 +' + fmtPct(eff * 1.5) + '%，暴伤 +' + fmtPct(eff * 6) + '%';
      case 'blast': return Talents.lineText('爆炸范围', 3, eff, t.max, lv);
      case 'fury': return '暴走充能 +' + fmtPct(eff * 5) + '% · ' + Talents.tierText('刷新', 5, 1, ' 次', lv, t.max);
      case 'evolve': return '进化属性 +' + fmtPct(eff * 6) + '% · ' + Talents.tierText('起始阶数', 3, 1, ' 阶', lv, t.max);
      case 'break': return '破盾增伤 +' + fmtPct(eff * 5) + '% · ' + Talents.tierText('砸锅', 5, 1, ' 口', lv, t.max);
      case 'bossbane': return Talents.lineText('对Boss/精英伤害', 6, eff, t.max, lv);
      case 'aegis': return '开局保护 +' + fmtPct(eff * 6) + '% · ' + Talents.tierText('开局护盾', 5, 1, ' 层', lv, t.max);
      case 'revive_hp': return Talents.lineText('受击无敌/震退', 8, eff, t.max, lv);
      case 'leech': return lv === 0 ? '击杀累计回血，每级加速 10%' : '嗜血回血效率 +' + fmtPct(eff * 10) + '%';
      case 'whip': return lv === 0 ? '甩鞭伤害 +6%、窗口 +4% / 级' : '甩鞭伤害 +' + fmtPct(eff * 6) + '%，窗口 +' + fmtPct(eff * 4) + '%';
      case 'knock': return Talents.lineText('击飞/撞墙伤害', 8, eff, t.max, lv);
      case 'xp': return Talents.lineText('经验获取', 5, eff, t.max, lv);
      case 'magnet': return Talents.lineText('吸附与道具时长', 8, eff, t.max, lv);
      case 'discount': return Talents.lineText('过波奖金与离线', 10, eff, t.max, lv);
      default: return t.desc;
    }
  }

  drawToast(ctx, app, s) {
    const t = this.toast.t;
    const a = t < 0.15 ? t / 0.15 : t > 1.4 ? Math.max(0, (1.8 - t) / 0.4) : 1;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = font(13 * s, 700);
    const tw = Math.min(app.w - 32 * s, ctx.measureText(this.toast.text).width + 32 * s);
    const x = (app.w - tw) / 2, y = app.h - app.safeBottom - 54 * s;
    ctx.fillStyle = 'rgba(8,10,32,0.92)';
    roundRect(ctx, x, y, tw, 36 * s, 18 * s); ctx.fill();
    ctx.fillStyle = C.cream; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(this.toast.text, app.w / 2, y + 18 * s + 1);
    ctx.restore();
  }
}

exports.Talents = Talents;
};

// ---- src/scenes/pageFrame.js ----
__modules[33] = function(exports) {
// 列表页的公共框架：背景、顶栏（返回按钮、标题、货币）、可滚动的内容区。
// 天赋、链锤、任务、成就、签到这些页面都用它，避免每个页面各写一遍。

const { C, font, scaleOf, contentBox } = __require(16);
const { chip, titleText, glassButton, roundRect } = __require(19);
const { nightSky } = __require(17);
const { drawIcon } = __require(20);
const { drawBackdrop } = __require(21);

class PageFrame {
  constructor(title) {
    this.title = title;
    this.scroll = 0;
    this.maxScroll = 0;
    this.dragY = null;
    this.pressBack = false;
  }

  // 顶栏高度
  topH(app) { return app.safeTop + 96 * scaleOf(app.w, app.h); }

  backRect(app) {
    const s = scaleOf(app.w, app.h);
    const { side } = contentBox(app.w, s);
    return { x: side, y: app.safeTop + 52 * s, w: 40 * s, h: 40 * s };
  }

  // 内容区的范围
  body(app) {
    const s = scaleOf(app.w, app.h);
    const { side, cw } = contentBox(app.w, s);
    return { x: side, y: this.topH(app) + 8 * s, w: cw, h: app.h - app.safeBottom - this.topH(app) - 16 * s };
  }

  // 由页面设置内容总高度，用来限制滚动范围
  setContentHeight(h, app) {
    const b = this.body(app);
    this.maxScroll = Math.max(0, h - b.h);
    this.scroll = Math.min(this.scroll, this.maxScroll);
  }

  // 返回 true 表示这次触摸落在了返回按钮上
  onDown(app, x, y) {
    const r = this.backRect(app);
    this.pressBack = x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
    if (this.pressBack) return true;
    this.dragY = y;
    this.dragStartScroll = this.scroll;
    this.moved = false;
    return false;
  }

  // 返回 true 表示这次移动只是在滚动页面
  onMove(app, x, y) {
    if (this.dragY == null) return false;
    const dy = y - this.dragY;
    if (Math.abs(dy) > 8) this.moved = true;
    if (this.moved) {
      this.scroll = Math.max(0, Math.min(this.maxScroll, this.dragStartScroll - dy));
      return true;
    }
    return false;
  }

  onUp() {
    this.dragY = null;
    const wasBack = this.pressBack;
    this.pressBack = false;
    return wasBack;
  }

  // 把内容区限制在可见范围内，调用方绘制完内容后要调用 endClip
  beginClip(ctx, app) {
    const b = this.body(app);
    ctx.save();
    ctx.beginPath();
    ctx.rect(b.x - 4, b.y - 2, b.w + 8, b.h + 4);
    ctx.clip();
  }

  endClip(ctx) { ctx.restore(); }

  drawTop(ctx, app) {
    const w = app.w;
    const s = scaleOf(w, app.h);
    const top = app.safeTop;
    // 背景：主页背景图（压暗一层，界面才看得清）；没有图时和对局是同一片夜空
    if (!drawBackdrop(ctx, app.assets, 'bg_menu', w, app.h, 'rgba(8,10,30,0.55)')) nightSky(ctx, w, app.h, app.time);
    // 货币
    const d = app.save.data;
    const { side } = contentBox(w, s);
    this.chip(ctx, side, top + 10 * s, 34 * s, 'coin', d.coins, s);
    this.chip(ctx, side + 118 * s, top + 10 * s, 34 * s, 'gem', d.gems, s);
    // 返回按钮：深蓝玻璃的圆角方块，按住时下压并变亮
    const r = this.backRect(app);
    glassButton(ctx, r.x, r.y, r.w, r.h, this.pressBack, 'back', C.brassLight, s);
    // 标题
    titleText(ctx, this.title, w / 2, r.y + r.h / 2, 28 * s);
  }

  // 货币数字太长时用「万」缩写
  chipLabel(value) {
    return value >= 100000 ? (value / 10000).toFixed(1) + '万' : String(value);
  }

  chip(ctx, x, y, h, icon, value, s) {
    chip(ctx, x, y, h, icon, this.chipLabel(value), s);
  }
}

// 底部提示气泡：页面调用 showToast(scene, text) 后，在 update 里推进 t，在 draw 末尾调用 drawToast。
function showToast(scene, text) {
  scene.toast = { text, t: 0 };
}

function updateToast(scene, dt) {
  if (!scene.toast) return;
  scene.toast.t += dt;
  if (scene.toast.t > 1.6) scene.toast = null;
}

function drawToast(ctx, app, scene) {
  if (!scene.toast) return;
  const s = scaleOf(app.w, app.h);
  const t = scene.toast.t;
  const a = t < 0.15 ? t / 0.15 : t > 1.2 ? Math.max(0, (1.6 - t) / 0.4) : 1;
  ctx.save();
  ctx.globalAlpha = a;
  ctx.font = font(14 * s, 700);
  const tw = ctx.measureText(scene.toast.text).width + 32 * s;
  const x = (app.w - tw) / 2, y = app.h - app.safeBottom - 54 * s;
  const bg = ctx.createLinearGradient(0, y, 0, y + 36 * s);
  bg.addColorStop(0, '#36408c');
  bg.addColorStop(1, '#161c4c');
  ctx.fillStyle = bg;
  roundRect(ctx, x, y, tw, 36 * s, 18 * s);
  ctx.fill();
  ctx.strokeStyle = 'rgba(243,207,109,0.7)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.fillStyle = C.cream;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(scene.toast.text, app.w / 2, y + 18 * s + 1);
  ctx.restore();
}

exports.showToast = showToast;
exports.updateToast = updateToast;
exports.drawToast = drawToast;
exports.PageFrame = PageFrame;
};

// ---- src/scenes/balls.js ----
__modules[34] = function(exports) {
// 链锤与角色页：双页签切换「链锤」（8 把链锤解锁、装备与 1~5 星锻造）与「角色」（脑核进化 + 3 位女性主角皮肤）。

const { C, font, scaleOf } = __require(16);
const { woodPanel, brassButton, woodButton, roundRect, fitText, medallion } = __require(19);
const { drawIcon, drawCustomHammerIcon } = __require(20);
const { drawSprite } = __require(21);
const { PageFrame } = __require(33);
const { BALLS, BALL_EFFECT_INFO, BALL_MAX_LEVEL, BALL_MAX_STAR, BALL_LEVEL_MILESTONES, HERO_SKINS, WEAPON_TYPES, ULTIMATES } = __require(7);

const ROW_H = 158;
const HERO_ROW_H = 112;
const GAP = 11;
const SLOT = 'rgba(6,8,26,0.6)';

function coinOnBrass(ctx, cx, cy, r, dim) {
  medallion(ctx, cx, cy, r, dim ? 'rgba(150,158,205,0.45)' : 'rgba(201,150,46,0.85)');
  drawIcon(ctx, 'coin', cx, cy, r * 0.62);
}

class Balls {
  constructor() {
    this.frame = new PageFrame('武器');
    this.tab = 'balls';
    this.press = null;
    this.detailId = null;
    this.t = 0;
    this.toast = null;
  }

  enter(params) {
    this.press = null;
    this.detailId = null;
    this.toast = null;
    this.t = 0;
    this.tab = params && params.tab === 'heroes' ? 'heroes' : 'balls';
    this.frame.title = this.tab === 'heroes' ? '主角角色' : '武器';
    this.frame.scroll = 0;
  }

  layout(app) {
    const b = this.frame.body(app);
    const s = scaleOf(app.w, app.h);
    const tGap = 8 * s, tW = (b.w - tGap) / 2, tH = 34 * s;
    const tabs = [
      { id: 'balls', name: '武器 (' + BALLS.length + ')', color: '#ffe27a', x: b.x, y: b.y, w: tW, h: tH },
      { id: 'heroes', name: '角色 (' + HERO_SKINS.length + ')', color: '#ff8ec8', x: b.x + tW + tGap, y: b.y, w: tW, h: tH },
    ];
    const listTop = b.y + tH + 8 * s;
    const listH = Math.max(120 * s, b.y + b.h - listTop);
    return { b, s, tabs, listTop, listH };
  }

  rows(app) {
    const L = this.layout(app);
    const { b, s } = L;
    const h = ROW_H * s;
    const y0 = L.listTop + 30 * s;
    return BALLS.map((ball, i) => {
      const y = y0 + i * (h + GAP * s);
      const bx = b.x + 12 * s;
      const bw = b.w - 24 * s;
      const gap = 6 * s;
      const eqW = 86 * s;
      const stW = 94 * s;
      const lvW = Math.max(82 * s, bw - eqW - stW - gap * 2);
      const by = y + h - 48 * s;
      const bh = 36 * s;
      return {
        ball, x: b.x, y, w: b.w, h,
        lvBtn: { x: bx, y: by, w: lvW, h: bh },
        starBtn: { x: bx + lvW + gap, y: by, w: stW, h: bh },
        btn: { x: bx + lvW + stW + gap * 2, y: by, w: eqW, h: bh },
      };
    });
  }

  detailLayout(app) {
    const s = scaleOf(app.w, app.h);
    const pw = Math.min(app.w - 24 * s, 360 * s);
    const maxH = Math.max(360, app.h - app.safeTop - app.safeBottom - 28 * s);
    const ph = Math.min(maxH, 504 * s);
    const px = (app.w - pw) / 2;
    const py = app.safeTop + (app.h - app.safeTop - app.safeBottom - ph) / 2;
    const gap = 8 * s;
    const half = (pw - 32 * s - gap) / 2;
    const r2y = py + ph - 52 * s;
    const r1y = r2y - 46 * s;
    return {
      s,
      panel: { x: px, y: py, w: pw, h: ph },
      close: { x: px + pw - 40 * s, y: py + 10 * s, w: 30 * s, h: 30 * s },
      lv1: { x: px + 16 * s, y: r1y, w: half, h: 38 * s },
      lv5: { x: px + 16 * s + half + gap, y: r1y, w: half, h: 38 * s },
      star: { x: px + 16 * s, y: r2y, w: half, h: 38 * s },
      equip: { x: px + 16 * s + half + gap, y: r2y, w: half, h: 38 * s },
    };
  }

  heroRows(app) {
    const L = this.layout(app);
    const { b, s } = L;
    const h = HERO_ROW_H * s;
    return HERO_SKINS.map((hero, i) => {
      const y = L.listTop + i * (h + GAP * s);
      return {
        hero, x: b.x, y, w: b.w, h,
        btn: { x: b.x + b.w - 116 * s, y: y + h - 48 * s, w: 104 * s, h: 38 * s },
      };
    });
  }

  hit(r, x, y) { return r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h; }

  update(dt) {
    this.t += dt;
    if (this.toast) { this.toast.t += dt; if (this.toast.t > 1.8) this.toast = null; }
  }

  onPress(x, y) {
    const app = this.app;
    if (this.detailId) {
      const D = this.detailLayout(app);
      if (this.hit(D.close, x, y) || !this.hit(D.panel, x, y)) { this.press = 'dclose'; return; }
      if (this.hit(D.lv1, x, y)) { this.press = 'dlv1'; return; }
      if (this.hit(D.lv5, x, y)) { this.press = 'dlv5'; return; }
      if (this.hit(D.star, x, y)) { this.press = 'dstar'; return; }
      if (this.hit(D.equip, x, y)) { this.press = 'dequip'; return; }
      this.press = 'dinside';
      return;
    }
    if (this.frame.onDown(app, x, y)) { this.press = 'back'; return; }
    this.press = null;
    const L = this.layout(app);
    for (const tb of L.tabs) {
      if (this.hit(tb, x, y)) { this.press = 'tab:' + tb.id; return; }
    }
    if (y < L.listTop || y > L.listTop + L.listH) return;
    const dy = this.frame.scroll;
    if (this.tab === 'heroes') {
      for (const r of this.heroRows(app)) {
        const by = r.btn.y - dy;
        if (x >= r.btn.x && x <= r.btn.x + r.btn.w && y >= by && y <= by + r.btn.h) {
          this.press = 'hero:' + r.hero.id; return;
        }
      }
      return;
    }
    for (const r of this.rows(app)) {
      const by = r.btn.y - dy;
      if (x >= r.btn.x && x <= r.btn.x + r.btn.w && y >= by && y <= by + r.btn.h) { this.press = r.ball.id; return; }
      if (app.meta.ownBall(r.ball.id)) {
        const ly = r.lvBtn.y - dy;
        if (x >= r.lvBtn.x && x <= r.lvBtn.x + r.lvBtn.w && y >= ly && y <= ly + r.lvBtn.h) {
          this.press = 'lv:' + r.ball.id; return;
        }
        const sy = r.starBtn.y - dy;
        if (x >= r.starBtn.x && x <= r.starBtn.x + r.starBtn.w && y >= sy && y <= sy + r.starBtn.h) {
          this.press = 'star:' + r.ball.id; return;
        }
        const cy = r.y - dy;
        if (x >= r.x && x <= r.x + r.w && y >= cy && y <= cy + r.h) {
          this.press = 'detail:' + r.ball.id; return;
        }
      }
    }
  }

  onMove(x, y) {
    if (this.detailId) return;
    this.frame.onMove(this.app, x, y);
  }

  doUpgradeLevel(id, steps) {
    const app = this.app;
    const ball = BALLS.find(b => b.id === id);
    if (!ball) return;
    const res = app.meta.upgradeBallLevel(id, steps);
    if (res.ok) {
      app.sound.levelUp(); app.vibrate(res.gained > 1 ? 'medium' : 'light');
      this.toast = { text: ball.name + ' 强化至 Lv.' + res.level + (res.gained > 1 ? ' (+' + res.gained + ')' : '') + '！', t: 0 };
    } else if (res.reason === 'poor') {
      app.sound.uiBack();
      this.toast = { text: '金币不够，需要 ' + res.cost + ' 金币', t: 0 };
    } else if (res.reason === 'maxed') {
      app.sound.uiBack();
      this.toast = { text: '已满 Lv.' + BALL_MAX_LEVEL + ' 级', t: 0 };
    }
  }

  doUpgradeStar(id) {
    const app = this.app;
    const ball = BALLS.find(b => b.id === id);
    if (!ball) return;
    const res = app.meta.upgradeBallStar(id);
    if (res.ok) { app.sound.levelUp(); app.vibrate('medium'); this.toast = { text: ball.name + ' 锻造升至 ★' + res.star + '！', t: 0 }; }
    else if (res.reason === 'no-ore') { app.sound.uiBack(); this.toast = { text: '矿石不足，需要 ' + res.cost.ore + ' 矿石（营地/宝箱获取）', t: 0 }; }
    else if (res.reason === 'poor') { app.sound.uiBack(); this.toast = { text: '金币不够，还差 ' + (res.cost.coins - app.save.data.coins), t: 0 }; }
    else if (res.reason === 'maxed') { app.sound.uiBack(); this.toast = { text: '已满 ★' + BALL_MAX_STAR + ' 星', t: 0 }; }
  }

  onRelease(x, y) {
    const app = this.app;
    const p = this.press;
    this.press = null;
    if (this.detailId) {
      const id = this.detailId;
      const D = this.detailLayout(app);
      if (p === 'dclose' && (this.hit(D.close, x, y) || !this.hit(D.panel, x, y))) { app.sound.uiBack(); this.detailId = null; }
      else if (p === 'dlv1' && this.hit(D.lv1, x, y)) this.doUpgradeLevel(id, 1);
      else if (p === 'dlv5' && this.hit(D.lv5, x, y)) this.doUpgradeLevel(id, 5);
      else if (p === 'dstar' && this.hit(D.star, x, y)) this.doUpgradeStar(id);
      else if (p === 'dequip' && this.hit(D.equip, x, y)) {
        const ball = BALLS.find(b => b.id === id);
        if (ball && app.meta.equipBall(id)) { app.sound.pick(); app.vibrate('light'); this.toast = { text: '已装备「' + ball.name + '」', t: 0 }; }
      }
      return;
    }
    const back = this.frame.onUp();
    if (back && p === 'back') { app.sound.uiBack(); app.go('home'); return; }
    if (!p || this.frame.moved) return;
    const L = this.layout(app);
    if (p.indexOf('tab:') === 0) {
      const next = p.slice(4);
      const tb = L.tabs.find(o => o.id === next);
      if (tb && this.hit(tb, x, y)) {
        app.sound.uiTap();
        this.tab = next;
        this.detailId = null;
        this.frame.title = next === 'heroes' ? '主角角色' : '武器';
        this.frame.scroll = 0;
      }
      return;
    }
    if (y < L.listTop || y > L.listTop + L.listH) return;
    if (p.indexOf('hero:') === 0) {
      const id = p.slice(5);
      const r = this.heroRows(app).find(row => row.hero.id === id);
      if (!r) return;
      const by = r.btn.y - this.frame.scroll;
      if (x < r.btn.x || x > r.btn.x + r.btn.w || y < by || y > by + r.btn.h) return;
      if (app.meta.ownHero(id)) {
        if (app.meta.equipHero(id)) { app.sound.pick(); app.vibrate('light'); this.toast = { text: '已切换角色「' + r.hero.name + '」', t: 0 }; }
      } else {
        const res = app.meta.buyHero(id);
        if (res.ok) { app.sound.levelUp(); app.vibrate('medium'); app.meta.equipHero(id); this.toast = { text: '解锁并切换「' + r.hero.name + '」！', t: 0 }; }
        else if (res.reason === 'no-gems') { app.sound.uiBack(); this.toast = { text: '钻石不够，需要 ' + res.costGems + ' 钻石', t: 0 }; }
        else if (res.reason === 'poor') { app.sound.uiBack(); this.toast = { text: '金币不够，还差 ' + (res.cost - app.save.data.coins), t: 0 }; }
      }
      return;
    }
    if (p.indexOf('detail:') === 0) {
      const id = p.slice(7);
      if (app.meta.ownBall(id)) { app.sound.uiTap(); this.detailId = id; }
      return;
    }
    if (p.indexOf('lv:') === 0) {
      const id = p.slice(3);
      const r = this.rows(app).find(row => row.ball.id === id);
      if (!r) return;
      const ly = r.lvBtn.y - this.frame.scroll;
      if (x < r.lvBtn.x || x > r.lvBtn.x + r.lvBtn.w || y < ly || y > ly + r.lvBtn.h) return;
      this.doUpgradeLevel(id, 1);
      return;
    }
    if (p.indexOf('star:') === 0) {
      const id = p.slice(5);
      const r = this.rows(app).find(row => row.ball.id === id);
      if (!r) return;
      const sy = r.starBtn.y - this.frame.scroll;
      if (x < r.starBtn.x || x > r.starBtn.x + r.starBtn.w || y < sy || y > sy + r.starBtn.h) return;
      this.doUpgradeStar(id);
      return;
    }
    const r = this.rows(app).find(row => row.ball.id === p);
    if (!r) return;
    const by = r.btn.y - this.frame.scroll;
    if (x < r.btn.x || x > r.btn.x + r.btn.w || y < by || y > by + r.btn.h) return;
    const owned = app.meta.ownBall(p);
    if (owned) {
      if (app.meta.equipBall(p)) { app.sound.pick(); app.vibrate('light'); this.toast = { text: '已装备「' + r.ball.name + '」', t: 0 }; }
    } else {
      const res = app.meta.buyBall(p);
      if (res.ok) { app.sound.levelUp(); app.vibrate('medium'); app.meta.equipBall(p); this.toast = { text: '解锁了「' + r.ball.name + '」', t: 0 }; }
      else if (res.reason === 'no-gems') { app.sound.uiBack(); this.toast = { text: '钻石不够，需要 ' + res.costGems + ' 钻石', t: 0 }; }
      else if (res.reason === 'poor') { app.sound.uiBack(); this.toast = { text: '金币不够，还差 ' + (res.cost - app.save.data.coins), t: 0 }; }
    }
  }

  draw(ctx) {
    const app = this.app;
    const L = this.layout(app);
    const { s, b, tabs, listTop, listH } = L;
    this.frame.drawTop(ctx, app);

    // 双页签：链锤 / 角色
    for (const tb of tabs) {
      const active = tb.id === this.tab;
      ctx.save();
      ctx.fillStyle = active ? tb.color + '30' : 'rgba(12,16,44,0.78)';
      roundRect(ctx, tb.x, tb.y, tb.w, tb.h, 10 * s); ctx.fill();
      ctx.strokeStyle = active ? tb.color : 'rgba(201,150,46,0.35)';
      ctx.lineWidth = active ? 2 : 1;
      roundRect(ctx, tb.x, tb.y, tb.w, tb.h, 10 * s); ctx.stroke();
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = active ? '#fff8e8' : C.creamDim;
      ctx.font = font(13.5 * s, active ? 900 : 700);
      ctx.fillText(tb.name, tb.x + tb.w / 2, tb.y + tb.h / 2 + 0.5);
      ctx.restore();
    }

    const total = this.tab === 'heroes'
      ? HERO_SKINS.length * (HERO_ROW_H * s + GAP * s) + 12 * s
      : 30 * s + BALLS.length * (ROW_H * s + GAP * s) + 8 * s;
    this.frame.maxScroll = Math.max(0, total - listH);
    this.frame.scroll = Math.min(this.frame.scroll, this.frame.maxScroll);

    ctx.save();
    ctx.beginPath(); ctx.rect(b.x - 4, listTop - 2, b.w + 8, listH + 4); ctx.clip();
    ctx.translate(0, -this.frame.scroll);
    if (this.tab === 'heroes') {
      for (const r of this.heroRows(app)) this.drawHeroRow(ctx, r, app, s);
    } else {
      // 矿石资源条
      ctx.fillStyle = 'rgba(14,12,42,0.78)';
      roundRect(ctx, b.x, listTop, b.w, 24 * s, 8 * s); ctx.fill();
      ctx.strokeStyle = 'rgba(168,110,255,0.45)'; ctx.lineWidth = 1; ctx.stroke();
      drawIcon(ctx, 'ore', b.x + 15 * s, listTop + 12 * s, 7 * s, '#c89bff');
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#e5beff'; ctx.font = font(11.5 * s, 800);
      ctx.fillText('锻造矿石：' + (app.save.data.ore || 0), b.x + 26 * s, listTop + 12.5 * s);
      ctx.textAlign = 'right'; ctx.fillStyle = C.creamDim; ctx.font = font(10 * s, 500);
      ctx.fillText('营地补给箱 / 空投 / 活跃宝箱获取', b.x + b.w - 10 * s, listTop + 12.5 * s);
      for (const r of this.rows(app)) this.row(ctx, r, app, s);
    }
    ctx.restore();
    if (this.detailId) this.drawDetail(ctx, app);
    if (this.toast) this.drawToast(ctx, app, s);
  }

  drawHeroRow(ctx, r, app, s) {
    const { hero, x, y, w, h, btn } = r;
    const owned = app.meta.ownHero(hero.id);
    const equipped = (app.save.data.heroSkin || 'classic') === hero.id;
    woodPanel(ctx, x, y, w, h, { radius: 14, shadow: false, top: equipped ? '#3a2b5c' : undefined, bottom: equipped ? '#1a1438' : undefined });
    const bob = equipped ? Math.sin(this.t * 3) * 2.5 * s : 0;
    const ix = x + 48 * s, iy = y + h / 2;
    medallion(ctx, ix, iy, 32 * s, owned ? hero.color : C.panelEdge, owned ? hero.color + '44' : null);
    const spriteKey = hero.id === 'classic' ? 'hero_4' : ('hero_' + hero.id);
    if (!drawSprite(ctx, app.assets, spriteKey, ix, iy + bob, 56 * s)) {
      drawIcon(ctx, 'hero', ix, iy + bob, 22 * s, hero.color);
    }
    if (!owned) {
      ctx.fillStyle = 'rgba(6,8,26,0.58)';
      ctx.beginPath(); ctx.arc(ix, iy, 30 * s, 0, Math.PI * 2); ctx.fill();
      drawIcon(ctx, 'lock', ix, iy, 12 * s);
    }
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    if (equipped) {
      ctx.fillStyle = C.brassLight; ctx.font = font(10 * s, 800);
      ctx.fillText('出战中', x + 90 * s, y + 18 * s);
    }
    ctx.fillStyle = owned ? C.cream : C.creamDim;
    ctx.font = font(17 * s, 900);
    ctx.fillText(hero.name, x + 90 * s, y + 36 * s);
    const nw = ctx.measureText(hero.name).width;
    ctx.font = font(9.5 * s, 800);
    const tw = ctx.measureText(hero.tag).width + 10 * s;
    ctx.fillStyle = 'rgba(8,10,32,0.75)';
    roundRect(ctx, x + 96 * s + nw, y + 28 * s, tw, 16 * s, 8 * s); ctx.fill();
    ctx.strokeStyle = hero.color; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = hero.color; ctx.textAlign = 'center';
    ctx.fillText(hero.tag, x + 96 * s + nw + tw / 2, y + 36.5 * s);
    ctx.textAlign = 'left';
    ctx.fillStyle = owned ? C.creamDim : '#8f8ab0';
    ctx.font = font(fitText(ctx, hero.passive, w - 106 * s, 11.5, 400, s), 400, s);
    ctx.fillText(hero.passive, x + 90 * s, y + 58 * s);

    const pressed = this.press === 'hero:' + hero.id ? 1 : 0;
    if (equipped) {
      ctx.fillStyle = SLOT;
      roundRect(ctx, btn.x, btn.y, btn.w, btn.h, 10 * s); ctx.fill();
      ctx.strokeStyle = 'rgba(201,150,46,0.55)'; ctx.lineWidth = 1.2;
      roundRect(ctx, btn.x + 0.6, btn.y + 0.6, btn.w - 1.2, btn.h - 1.2, 10 * s); ctx.stroke();
      ctx.fillStyle = C.brassLight; ctx.font = font(13 * s, 800); ctx.textAlign = 'center';
      ctx.fillText('出战中', btn.x + btn.w / 2, btn.y + btn.h / 2 + 1);
    } else if (owned) {
      woodButton(ctx, btn.x, btn.y, btn.w, btn.h, '切换', pressed, { size: 14 * s });
    } else {
      const oy = pressed ? 3 : 0;
      const afford = app.save.data.coins >= hero.cost && (!hero.costGems || app.save.data.gems >= hero.costGems);
      const btnOpts = afford ? { textColor: C.ink } : { top: '#3c4370', bottom: '#222748', side: '#13162e' };
      brassButton(ctx, btn.x, btn.y, btn.w, btn.h, null, pressed, btnOpts);
      const txt = hero.costGems ? (hero.cost + '金+' + hero.costGems + '钻') : String(hero.cost);
      ctx.fillStyle = afford ? C.ink : 'rgba(217,195,155,0.62)';
      ctx.font = font(fitText(ctx, txt, btn.w - 10 * s, 11, 900, s), 900, s);
      ctx.textAlign = 'center';
      ctx.fillText(txt, btn.x + btn.w / 2, btn.y + btn.h / 2 + 1 - oy);
    }
  }

  row(ctx, r, app, s) {
    const { ball, x, y, w, h, btn, lvBtn, starBtn } = r;
    const owned = app.meta.ownBall(ball.id);
    const equipped = app.save.data.ball === ball.id;
    const lv = app.meta.ballLevel ? app.meta.ballLevel(ball.id) : 1;
    const star = app.meta.ballStar ? app.meta.ballStar(ball.id) : 0;
    const accent = equipped ? '#3a4590' : undefined;
    woodPanel(ctx, x, y, w, h, { radius: 14, shadow: false, top: accent, bottom: equipped ? '#1c2258' : undefined });
    const bob = equipped ? Math.sin(this.t * 3) * 3 * s : 0;
    medallion(ctx, x + 46 * s, y + 46 * s, 28 * s, owned ? ball.core : C.panelEdge, owned ? ball.core + '4d' : null);
    const iconKey = ball.weaponType && ball.weaponType !== 'flail' ? ('weapon_' + ball.id) : ('hammer_' + ball.id);
    if (!drawSprite(ctx, app.assets, iconKey, x + 46 * s, y + 46 * s + bob, 46 * s)) {
      if (!drawCustomHammerIcon(ctx, ball, x + 46 * s, y + 46 * s + bob, 19 * s, this.t)) {
        drawIcon(ctx, 'ball', x + 46 * s, y + 46 * s + bob, (owned ? 23 : 20) * s, ball.core);
      }
    }
    if (!owned) {
      ctx.fillStyle = 'rgba(6,8,26,0.62)';
      ctx.beginPath(); ctx.arc(x + 46 * s, y + 46 * s, 25 * s, 0, Math.PI * 2); ctx.fill();
      drawIcon(ctx, 'lock', x + 46 * s, y + 46 * s, 12 * s);
    }
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    if (equipped) {
      ctx.fillStyle = C.brassLight; ctx.font = font(10 * s, 800);
      ctx.fillText('使用中', x + 84 * s, y + 14 * s);
    }
    ctx.fillStyle = owned ? C.cream : C.creamDim;
    ctx.font = font(18 * s, 900);
    ctx.fillText(ball.name, x + 84 * s, y + 32 * s);
    const nameW = ctx.measureText(ball.name).width;
    const wType = WEAPON_TYPES[ball.weaponType || 'flail'];
    const eff = BALL_EFFECT_INFO[ball.effect || 'none'];
    let tagEnd = x + 84 * s + nameW + 6 * s;
    if (wType && ball.weaponType && ball.weaponType !== 'flail') {
      ctx.font = font(9.5 * s, 800);
      const wtw = ctx.measureText(wType.tag).width + 10 * s;
      ctx.fillStyle = wType.color + '28';
      roundRect(ctx, tagEnd, y + 24 * s, wtw, 16 * s, 8 * s); ctx.fill();
      ctx.strokeStyle = wType.color; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = wType.color; ctx.textAlign = 'center';
      ctx.fillText(wType.tag, tagEnd + wtw / 2, y + 32.5 * s);
      ctx.textAlign = 'left';
      tagEnd += wtw + 5 * s;
    }
    if (eff && (!ball.weaponType || ball.weaponType === 'flail' || eff.tag !== '御剑')) {
      ctx.font = font(9.5 * s, 800);
      const tw = ctx.measureText(eff.tag).width + 10 * s;
      ctx.fillStyle = 'rgba(8,10,32,0.75)';
      roundRect(ctx, tagEnd, y + 24 * s, tw, 16 * s, 8 * s); ctx.fill();
      ctx.strokeStyle = eff.color; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = eff.color; ctx.textAlign = 'center';
      ctx.fillText(eff.tag, tagEnd + tw / 2, y + 32.5 * s);
      ctx.textAlign = 'left';
      tagEnd += tw + 8 * s;
    }
    if (owned) {
      const lvCol = lv >= BALL_MAX_LEVEL ? '#ffe27a' : '#68f2e8';
      ctx.fillStyle = 'rgba(8,10,32,0.82)';
      const lvTxt = 'Lv.' + lv;
      ctx.font = font(9.5 * s, 900);
      const lw = ctx.measureText(lvTxt).width + 10 * s;
      roundRect(ctx, tagEnd, y + 24 * s, lw, 16 * s, 8 * s); ctx.fill();
      ctx.strokeStyle = lvCol; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = lvCol; ctx.textAlign = 'center';
      ctx.fillText(lvTxt, tagEnd + lw / 2, y + 32.5 * s);
      ctx.textAlign = 'left';
      tagEnd += lw + 5 * s;
      if (star > 0) {
        ctx.fillStyle = '#ffe27a'; ctx.font = font(10.5 * s, 900);
        ctx.fillText('★'.repeat(star), tagEnd, y + 32.5 * s);
      }
      ctx.textAlign = 'right';
      ctx.fillStyle = 'rgba(255,240,200,0.45)';
      ctx.font = font(9.2 * s, 600);
      ctx.fillText('点卡片详看 ›', x + w - 12 * s, y + 14 * s);
      ctx.textAlign = 'left';
    }
    ctx.fillStyle = owned ? C.creamDim : '#8f8ab0';
    ctx.font = font(fitText(ctx, ball.passive, w - 98 * s, 12, 400, s), 400, s);
    ctx.fillText(ball.passive, x + 84 * s, y + 54 * s);
    if (ball.star3Desc) {
      ctx.fillStyle = star >= 3 ? '#ffe27a' : 'rgba(196,155,255,0.85)';
      ctx.font = font(fitText(ctx, ball.star3Desc, w - 98 * s, 10.5, 600, s), 600, s);
      ctx.fillText(ball.star3Desc, x + 84 * s, y + 72 * s);
    }
    const ult = ULTIMATES[ball.weaponType || 'flail'];
    if (ult) {
      const ultLine = '大招「' + ult.name + '」· ' + ult.desc;
      ctx.fillStyle = ult.color;
      ctx.font = font(fitText(ctx, ultLine, w - 98 * s, 10.2, 700, s), 700, s);
      ctx.fillText(ultLine, x + 84 * s, y + 89 * s);
    }

    // 左侧金币强化等级按钮 + 中间锻造升星按钮（已拥有才显示）
    if (owned) {
      const lvCost = app.meta.ballLevelCost ? app.meta.ballLevelCost(ball.id) : null;
      if (lvCost == null) {
        ctx.fillStyle = SLOT;
        roundRect(ctx, lvBtn.x, lvBtn.y, lvBtn.w, lvBtn.h, 9 * s); ctx.fill();
        ctx.fillStyle = '#ffe27a'; ctx.font = font(11 * s, 800); ctx.textAlign = 'center';
        ctx.fillText('已满 Lv.' + BALL_MAX_LEVEL, lvBtn.x + lvBtn.w / 2, lvBtn.y + lvBtn.h / 2 + 1);
      } else {
        const ok = app.save.data.coins >= lvCost;
        const btnOpts = ok ? { textColor: C.ink, top: '#68f2e8', bottom: '#239ca8', side: '#114d58' } : { top: '#3c4370', bottom: '#222748', side: '#13162e' };
        brassButton(ctx, lvBtn.x, lvBtn.y, lvBtn.w, lvBtn.h, null, this.press === 'lv:' + ball.id ? 1 : 0, btnOpts);
        const label = '强化 ' + lvCost + '金';
        ctx.fillStyle = ok ? '#091b22' : 'rgba(217,195,155,0.58)';
        ctx.font = font(fitText(ctx, label, lvBtn.w - 10 * s, 11.2, 900, s), 900, s);
        ctx.textAlign = 'center';
        ctx.fillText(label, lvBtn.x + lvBtn.w / 2, lvBtn.y + lvBtn.h / 2 + 1 - (this.press === 'lv:' + ball.id ? 2 : 0));
      }

      const sCost = app.meta.ballStarCost(ball.id);
      if (!sCost) {
        ctx.fillStyle = SLOT;
        roundRect(ctx, starBtn.x, starBtn.y, starBtn.w, starBtn.h, 9 * s); ctx.fill();
        ctx.fillStyle = '#ffe27a'; ctx.font = font(11 * s, 800); ctx.textAlign = 'center';
        ctx.fillText('满 ★' + BALL_MAX_STAR, starBtn.x + starBtn.w / 2, starBtn.y + starBtn.h / 2 + 1);
      } else {
        const ok = app.save.data.coins >= sCost.coins && (app.save.data.ore || 0) >= sCost.ore;
        woodButton(ctx, starBtn.x, starBtn.y, starBtn.w, starBtn.h, null, this.press === 'star:' + ball.id ? 1 : 0, {});
        const label = '升★' + (star + 1) + ' ' + sCost.ore + '矿';
        ctx.fillStyle = ok ? '#e5beff' : 'rgba(217,195,155,0.58)';
        ctx.font = font(fitText(ctx, label, starBtn.w - 10 * s, 10.8, 800, s), 800, s);
        ctx.textAlign = 'center';
        ctx.fillText(label, starBtn.x + starBtn.w / 2, starBtn.y + starBtn.h / 2 + 1);
      }
    }

    // 右侧装备/购买按钮
    const pressed = this.press === ball.id ? 1 : 0;
    if (equipped) {
      ctx.fillStyle = SLOT;
      roundRect(ctx, btn.x, btn.y, btn.w, btn.h, 10 * s); ctx.fill();
      ctx.strokeStyle = 'rgba(201,150,46,0.55)'; ctx.lineWidth = 1.2;
      roundRect(ctx, btn.x + 0.6, btn.y + 0.6, btn.w - 1.2, btn.h - 1.2, 10 * s); ctx.stroke();
      ctx.fillStyle = C.brassLight; ctx.font = font(13.5 * s, 800); ctx.textAlign = 'center';
      ctx.fillText('已装备', btn.x + btn.w / 2, btn.y + btn.h / 2 + 1);
    } else if (owned) {
      woodButton(ctx, btn.x, btn.y, btn.w, btn.h, '装备', pressed, { size: 14 * s });
    } else {
      const oy = pressed ? 3 : 0;
      const afford = app.save.data.coins >= ball.cost && (!ball.costGems || app.save.data.gems >= ball.costGems);
      const btnOpts = afford ? { textColor: C.ink } : { top: '#3c4370', bottom: '#222748', side: '#13162e' };
      brassButton(ctx, btn.x, btn.y, btn.w, btn.h, null, pressed, btnOpts);
      if (ball.costGems) {
        const txt = ball.cost + '金+' + ball.costGems + '钻';
        ctx.fillStyle = afford ? C.ink : 'rgba(217,195,155,0.62)';
        ctx.font = font(fitText(ctx, txt, btn.w - 10 * s, 11, 900, s), 900, s);
        ctx.textAlign = 'center';
        ctx.fillText(txt, btn.x + btn.w / 2, btn.y + btn.h / 2 + 1 - oy);
      } else if (ball.cost === 0) {
        ctx.fillStyle = C.ink;
        ctx.font = font(13 * s, 900); ctx.textAlign = 'center';
        ctx.fillText('免费领取', btn.x + btn.w / 2, btn.y + btn.h / 2 + 1 - oy);
      } else {
        coinOnBrass(ctx, btn.x + 21 * s, btn.y + btn.h / 2 - oy, 9 * s, !afford);
        ctx.fillStyle = afford ? C.ink : 'rgba(217,195,155,0.62)';
        ctx.font = font(13.5 * s, 900); ctx.textAlign = 'left';
        ctx.fillText(String(ball.cost), btn.x + 34 * s, btn.y + btn.h / 2 + 1 - oy);
      }
    }
  }

  drawDetail(ctx, app) {
    const ball = BALLS.find(b => b.id === this.detailId);
    if (!ball) { this.detailId = null; return; }
    const D = this.detailLayout(app);
    const { s, panel, close, lv1, lv5, star: starBtn, equip } = D;
    const lv = app.meta.ballLevel(ball.id);
    const st = app.meta.ballStar(ball.id);
    const cur = app.meta.ballUpgradeStats(ball.id, lv, st);
    const nxt = lv < BALL_MAX_LEVEL ? app.meta.ballUpgradeStats(ball.id, lv + 1, st) : cur;
    const lvCost = app.meta.ballLevelCost(ball.id);
    const sCost = app.meta.ballStarCost(ball.id);
    const equipped = app.save.data.ball === ball.id;
    const ult = ULTIMATES[ball.weaponType || 'flail'];

    ctx.save();
    ctx.fillStyle = 'rgba(4,6,18,0.72)';
    ctx.fillRect(0, 0, app.w, app.h);
    woodPanel(ctx, panel.x, panel.y, panel.w, panel.h, { radius: 18, top: '#2b326c', bottom: '#111536', rim: ball.core });

    // 关闭按钮
    ctx.fillStyle = 'rgba(10,12,34,0.75)';
    roundRect(ctx, close.x, close.y, close.w, close.h, 15 * s); ctx.fill();
    ctx.strokeStyle = 'rgba(255,240,200,0.35)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = C.cream; ctx.font = font(18 * s, 700);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('×', close.x + close.w / 2, close.y + close.h / 2 + 1);

    // 武器头像 + 标题 + 等级进度条
    const ix = panel.x + 56 * s, iy = panel.y + 56 * s;
    medallion(ctx, ix, iy, 36 * s, ball.core, ball.core + '44');
    const iconKey = ball.weaponType && ball.weaponType !== 'flail' ? ('weapon_' + ball.id) : ('hammer_' + ball.id);
    if (!drawSprite(ctx, app.assets, iconKey, ix, iy + Math.sin(this.t * 3) * 2.5 * s, 56 * s)) {
      drawCustomHammerIcon(ctx, ball, ix, iy, 22 * s, this.t);
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = C.cream; ctx.font = font(20 * s, 900);
    ctx.fillText(ball.name, panel.x + 104 * s, panel.y + 34 * s);
    ctx.fillStyle = '#ffe27a'; ctx.font = font(12 * s, 800);
    ctx.fillText('Lv.' + lv + ' / ' + BALL_MAX_LEVEL + '   ' + (st > 0 ? '★'.repeat(st) : '☆') + ' (' + st + '/' + BALL_MAX_STAR + ')', panel.x + 104 * s, panel.y + 56 * s);
    const barX = panel.x + 104 * s, barY = panel.y + 70 * s, barW = panel.w - 124 * s, barH = 10 * s;
    ctx.fillStyle = 'rgba(6,8,26,0.8)';
    roundRect(ctx, barX, barY, barW, barH, 5 * s); ctx.fill();
    ctx.fillStyle = lv >= BALL_MAX_LEVEL ? '#ffe27a' : '#68f2e8';
    roundRect(ctx, barX, barY, Math.max(8 * s, barW * (lv / BALL_MAX_LEVEL)), barH, 5 * s); ctx.fill();

    // 属性对比框（当前 → 下一级）
    const sx = panel.x + 16 * s, sy = panel.y + 106 * s, sw = panel.w - 32 * s, sh = 112 * s;
    ctx.fillStyle = 'rgba(8,10,30,0.72)';
    roundRect(ctx, sx, sy, sw, sh, 12 * s); ctx.fill();
    ctx.strokeStyle = 'rgba(201,150,46,0.35)'; ctx.lineWidth = 1; ctx.stroke();
    const statRows = [
      ['伤害加成', '+' + Math.round(cur.atk * 100) + '%', lv < BALL_MAX_LEVEL ? '+' + Math.round(nxt.atk * 100) + '%' : 'MAX'],
      ['发力 / 攻速', '+' + (cur.hand * 100).toFixed(1) + '%', lv < BALL_MAX_LEVEL ? '+' + (nxt.hand * 100).toFixed(1) + '%' : 'MAX'],
      ['暴击 / 暴伤', '+' + Math.round(cur.crit * 100) + '% / +' + Math.round(cur.critMult * 100) + '%', lv < 5 ? 'Lv.5 解锁' : lv < 15 ? 'Lv.15 解锁' : '已满'],
      ['大招充能 / 威力', '+' + Math.round(cur.ultCharge * 100) + '% / +' + Math.round(cur.ultDmg * 100) + '%', lv < 10 ? 'Lv.10 解锁' : lv < 20 ? 'Lv.20 解锁' : st < 5 ? '★5 +25%' : 'MAX'],
    ];
    for (let i = 0; i < statRows.length; i++) {
      const ry = sy + 20 * s + i * 24 * s;
      ctx.textAlign = 'left'; ctx.fillStyle = C.creamDim; ctx.font = font(11.5 * s, 600);
      ctx.fillText(statRows[i][0], sx + 12 * s, ry);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#fff5dc'; ctx.font = font(11 * s, 800);
      ctx.fillText(statRows[i][1], sx + sw - 98 * s, ry);
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255,226,122,0.75)';
      ctx.fillText('→', sx + sw - 84 * s, ry);
      ctx.textAlign = 'right';
      ctx.fillStyle = statRows[i][2] === 'MAX' || statRows[i][2] === '已满' ? '#ffe27a' : '#68f2e8';
      ctx.fillText(statRows[i][2], sx + sw - 12 * s, ry);
    }

    // 4 个等级里程碑徽章
    const my = sy + sh + 12 * s, mgap = 6 * s, mw = (sw - mgap * 3) / 4;
    for (let i = 0; i < BALL_LEVEL_MILESTONES.length; i++) {
      const m = BALL_LEVEL_MILESTONES[i];
      const hit = lv >= m.lv;
      const mx = sx + i * (mw + mgap);
      ctx.fillStyle = hit ? 'rgba(255,214,96,0.18)' : 'rgba(8,10,30,0.68)';
      roundRect(ctx, mx, my, mw, 48 * s, 9 * s); ctx.fill();
      ctx.strokeStyle = hit ? '#ffe27a' : 'rgba(255,255,255,0.16)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillStyle = hit ? '#ffe27a' : C.creamDim; ctx.font = font(10.5 * s, 900);
      ctx.fillText('Lv.' + m.lv, mx + mw / 2, my + 16 * s);
      ctx.fillStyle = hit ? '#fff6dc' : '#8f8ab0';
      ctx.font = font(fitText(ctx, m.label, mw - 12 * s, 8.6, 700, s), 700, s);
      ctx.fillText(m.label, mx + mw / 2, my + 34 * s);
    }

    // 觉醒与大招说明框
    const ay = my + 60 * s, ah = Math.max(60 * s, lv1.y - ay - 12 * s);
    ctx.fillStyle = 'rgba(8,10,30,0.62)';
    roundRect(ctx, sx, ay, sw, ah, 12 * s); ctx.fill();
    ctx.textAlign = 'left';
    ctx.fillStyle = st >= 3 ? '#ffe27a' : '#d2a8ff';
    ctx.font = font(fitText(ctx, ball.star3Desc || '★3 觉醒解锁专属质变', sw - 20 * s, 10.8, 700, s), 700, s);
    ctx.fillText(ball.star3Desc || '★3 觉醒解锁专属质变', sx + 12 * s, ay + 18 * s);
    ctx.fillStyle = st >= 5 ? '#ffe27a' : C.creamDim;
    ctx.font = font(10.5 * s, 600);
    ctx.fillText('★5精通：被动放大 +75% · 大招威力额外 +25%', sx + 12 * s, ay + 38 * s);
    if (ult) {
      ctx.fillStyle = ult.color;
      ctx.font = font(fitText(ctx, '大招「' + ult.name + '」· ' + ult.desc, sw - 20 * s, 10.6, 700, s), 700, s);
      ctx.fillText('大招「' + ult.name + '」· ' + ult.desc, sx + 12 * s, ay + 58 * s);
    }

    // 强化 +1 / 连升 +5
    if (lvCost == null) {
      ctx.fillStyle = SLOT;
      roundRect(ctx, lv1.x, lv1.y, lv1.w, lv1.h, 10 * s); ctx.fill();
      roundRect(ctx, lv5.x, lv5.y, lv5.w, lv5.h, 10 * s); ctx.fill();
      ctx.textAlign = 'center'; ctx.fillStyle = '#ffe27a'; ctx.font = font(12 * s, 800);
      ctx.fillText('已满级', lv1.x + lv1.w / 2, lv1.y + lv1.h / 2 + 1);
      ctx.fillText('Lv.' + BALL_MAX_LEVEL, lv5.x + lv5.w / 2, lv5.y + lv5.h / 2 + 1);
    } else {
      const ok1 = app.save.data.coins >= lvCost;
      brassButton(ctx, lv1.x, lv1.y, lv1.w, lv1.h, '强化+1  ' + lvCost + '金', this.press === 'dlv1' ? 1 : 0, ok1 ? { textColor: '#091b22', top: '#68f2e8', bottom: '#239ca8', side: '#114d58', size: 11.5 * s } : { top: '#3c4370', bottom: '#222748', side: '#13162e', size: 11.5 * s });
      woodButton(ctx, lv5.x, lv5.y, lv5.w, lv5.h, '连升 +5', this.press === 'dlv5' ? 1 : 0, { size: 12.5 * s });
    }
    // 升星锻造 / 装备
    if (!sCost) {
      ctx.fillStyle = SLOT;
      roundRect(ctx, starBtn.x, starBtn.y, starBtn.w, starBtn.h, 10 * s); ctx.fill();
      ctx.textAlign = 'center'; ctx.fillStyle = '#ffe27a'; ctx.font = font(12 * s, 800);
      ctx.fillText('已满 ★' + BALL_MAX_STAR, starBtn.x + starBtn.w / 2, starBtn.y + starBtn.h / 2 + 1);
    } else {
      const okS = app.save.data.coins >= sCost.coins && (app.save.data.ore || 0) >= sCost.ore;
      woodButton(ctx, starBtn.x, starBtn.y, starBtn.w, starBtn.h, '升★' + (st + 1) + ' ' + sCost.coins + '金' + sCost.ore + '矿', this.press === 'dstar' ? 1 : 0, { size: 10.2 * s, textColor: okS ? '#e5beff' : undefined });
    }
    if (equipped) {
      ctx.fillStyle = SLOT;
      roundRect(ctx, equip.x, equip.y, equip.w, equip.h, 10 * s); ctx.fill();
      ctx.strokeStyle = 'rgba(201,150,46,0.55)'; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.textAlign = 'center'; ctx.fillStyle = C.brassLight; ctx.font = font(12.5 * s, 800);
      ctx.fillText('已装备', equip.x + equip.w / 2, equip.y + equip.h / 2 + 1);
    } else {
      brassButton(ctx, equip.x, equip.y, equip.w, equip.h, '装备出战', this.press === 'dequip' ? 1 : 0, { textColor: C.ink, size: 12.5 * s });
    }
    ctx.restore();
  }

  drawToast(ctx, app, s) {
    const t = this.toast.t;
    const a = t < 0.15 ? t / 0.15 : t > 1.3 ? Math.max(0, (1.8 - t) / 0.5) : 1;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = font(13 * s, 700);
    const tw = Math.min(app.w - 28 * s, ctx.measureText(this.toast.text).width + 32 * s);
    const x = (app.w - tw) / 2, y = app.h - app.safeBottom - 54 * s;
    ctx.fillStyle = 'rgba(8,10,32,0.92)';
    roundRect(ctx, x, y, tw, 36 * s, 18 * s); ctx.fill();
    ctx.fillStyle = C.cream; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(this.toast.text, app.w / 2, y + 18 * s + 1);
    ctx.restore();
  }
}

exports.Balls = Balls;
};

// ---- src/scenes/quests.js ----
__modules[35] = function(exports) {
// 任务页：每天随机 3 个任务，完成后领取金币。

const { C, font, scaleOf } = __require(16);
const { woodPanel, brassButton, woodButton, roundRect, progressBar, medallion } = __require(19);
const { drawIcon } = __require(20);
const { PageFrame, showToast, updateToast, drawToast } = __require(33);

const ROW_H = 104;
const GAP = 10;
const ACT_H = 66;
const SLOT = 'rgba(6,8,26,0.6)';           // 深色底槽
const DISABLED = 'rgba(6,8,26,0.55)';      // 不可点的小按钮底色
const ACCENT = { top: '#3a4590', bottom: '#1c2258' };   // 已完成的卡片

class Quests {
  constructor() {
    this.frame = new PageFrame('任务');
    this.press = null;
    this.toast = null;
    this.claimed = {};     // 刚领取的任务做一次闪烁
  }

  enter() { this.press = null; this.toast = null; this.claimed = {}; }

  actBoxes(app) {
    const b = this.frame.body(app);
    const s = scaleOf(app.w, app.h);
    const st = app.meta.activityState(Date.now());
    const px = b.x + 14 * s, pw = b.w - 28 * s, py = b.y + 38 * s;
    return st.chests.map((c) => {
      const cx = Math.min(px + pw - 10 * s, px + (c.pts / 100) * pw);
      return {
        chest: c,
        x: cx - 18 * s,
        y: py - 14 * s,
        w: 36 * s,
        h: 32 * s,
      };
    });
  }

  // 把任务进度填成不同状态，方便截图检查
  rows(app) {
    const b = this.frame.body(app);
    const s = scaleOf(app.w, app.h);
    const h = ROW_H * s;
    const yStart = b.y + ACT_H * s + 26 * s;
    return app.meta.todayQuests().map((q, i) => {
      const y = yStart + i * (h + GAP * s);
      return { q, x: b.x, y, w: b.w, h, btn: { x: b.x + b.w - 118 * s, y: y + h - 50 * s, w: 104 * s, h: 40 * s } };
    });
  }

  update(dt) {
    updateToast(this, dt);
    for (const k in this.claimed) { this.claimed[k] += dt; if (this.claimed[k] > 0.5) delete this.claimed[k]; }
  }

  onPress(x, y) {
    const app = this.app;
    if (this.frame.onDown(app, x, y)) { this.press = 'back'; return; }
    this.press = null;
    for (const box of this.actBoxes(app)) {
      const by = box.y - this.frame.scroll;
      if (x >= box.x && x <= box.x + box.w && y >= by && y <= by + box.h) { this.press = 'act:' + box.chest.index; return; }
    }
    for (const r of this.rows(app)) {
      const by = r.btn.y - this.frame.scroll;
      if (x >= r.btn.x && x <= r.btn.x + r.btn.w && y >= by && y <= by + r.btn.h) { this.press = r.q.id; return; }
    }
  }

  onMove(x, y) { this.frame.onMove(this.app, x, y); }

  onRelease(x, y) {
    const app = this.app;
    const p = this.press;
    this.press = null;
    const back = this.frame.onUp();
    if (back && p === 'back') { app.sound.uiBack(); app.go('home'); return; }
    if (!p || this.frame.moved) return;
    if (p.indexOf('act:') === 0) {
      const idx = Number(p.slice(4));
      const res = app.meta.claimActivityChest(idx, Date.now());
      if (res.ok) {
        app.sound.levelUp(); app.vibrate('medium');
        const rw = res.reward;
        showToast(this, '活跃宝箱：+' + rw.coins + '金' + (rw.gems ? ' +' + rw.gems + '钻' : '') + (rw.ore ? ' +' + rw.ore + '矿' : '') + (rw.tickets ? ' +' + rw.tickets + '券' : ''));
      } else if (res.reason === 'claimed') {
        app.sound.uiBack(); showToast(this, '该宝箱已领取');
      } else {
        app.sound.uiBack(); showToast(this, '完成任务/对局/挂机提升活跃度');
      }
      return;
    }
    const r = this.rows(app).find(row => row.q.id === p);
    if (!r) return;
    const by = r.btn.y - this.frame.scroll;
    if (x < r.btn.x || x > r.btn.x + r.btn.w || y < by || y > by + r.btn.h) return;
    const res = app.meta.claimQuest(p);
    if (res.ok) { app.sound.coin(); app.vibrate('light'); this.claimed[p] = 0; showToast(this, '领取了 ' + res.coins + ' 金币'); }
    else { app.sound.uiBack(); showToast(this, '还没有完成'); }
  }

  draw(ctx) {
    const app = this.app;
    const s = scaleOf(app.w, app.h);
    this.frame.drawTop(ctx, app);
    const rows = this.rows(app);
    this.frame.setContentHeight(rows.length * (ROW_H * s + GAP * s), app);
    this.frame.beginClip(ctx, app);
    ctx.save();
    ctx.translate(0, -this.frame.scroll);
    const b = this.frame.body(app);
    // 今日活跃度宝箱条
    const act = app.meta.activityState(Date.now());
    woodPanel(ctx, b.x, b.y, b.w, ACT_H * s, { radius: 12, shadow: false });
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = C.brassLight; ctx.font = font(12.5 * s, 900);
    ctx.fillText('今日活跃 ' + act.pts + '/100', b.x + 14 * s, b.y + 15 * s);
    ctx.textAlign = 'right'; ctx.fillStyle = C.creamDim; ctx.font = font(10 * s, 600);
    ctx.fillText('领任务+25 · 对局+15 · 领营地+15', b.x + b.w - 14 * s, b.y + 15 * s);
    progressBar(ctx, b.x + 14 * s, b.y + 38 * s, b.w - 28 * s, 7 * s, act.pts / 100, '#ffe27a', { frame: true });
    for (const box of this.actBoxes(app)) {
      const c = box.chest;
      const cx = box.x + box.w / 2, cy = box.y + 12 * s;
      ctx.fillStyle = c.done ? 'rgba(111,214,107,0.22)' : c.ready ? '#ffe27a' : 'rgba(14,18,52,0.9)';
      ctx.beginPath(); ctx.arc(cx, cy, 11 * s, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = c.done ? C.hpGreen : c.ready ? '#fff5c8' : 'rgba(201,150,46,0.55)';
      ctx.lineWidth = 1.4; ctx.stroke();
      drawIcon(ctx, c.done ? 'check' : 'trophy', cx, cy, 6.5 * s, c.done ? C.hpGreen : c.ready ? '#3a2204' : '#ffe27a');
      ctx.fillStyle = c.ready ? '#ffe27a' : C.creamDim;
      ctx.font = font(9.5 * s, 800); ctx.textAlign = 'center';
      ctx.fillText(String(c.pts), cx, cy + 17 * s);
    }
    // 顶部提示：任务每天刷新
    ctx.fillStyle = C.creamDim;
    ctx.font = font(11.5 * s, 400);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('每天 0 点刷新，完成后记得领取', app.w / 2, b.y + ACT_H * s + 13 * s);
    for (const r of rows) this.row(ctx, r, app, s);
    // 下方：最接近完成的 3 个成就
    const achY = b.y + ACT_H * s + 26 * s + rows.length * (ROW_H * s + GAP * s) + 8 * s;
    ctx.fillStyle = C.brassLight;
    ctx.font = font(16 * s, 900);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('即将达成', b.x, achY + 10 * s);
    ctx.fillStyle = C.creamDim;
    ctx.font = font(12 * s, 400);
    ctx.textAlign = 'right';
    ctx.fillText('全部成就在主页查看', b.x + b.w, achY + 10 * s);
    const near = app.meta.achievementList().filter(a => !a.done).sort((a, b) => b.value / b.target - a.value / a.target).slice(0, 3);
    near.forEach((a, i) => {
      const ax = b.x, ay = achY + 28 * s + i * 46 * s, aw = b.w, ah = 38 * s;
      ctx.fillStyle = SLOT;
      roundRect(ctx, ax, ay, aw, ah, 10 * s); ctx.fill();
      ctx.strokeStyle = 'rgba(201,150,46,0.4)'; ctx.lineWidth = 1;
      roundRect(ctx, ax + 0.5, ay + 0.5, aw - 1, ah - 1, 10 * s); ctx.stroke();
      drawIcon(ctx, 'trophy', ax + 22 * s, ay + ah / 2, 11 * s, C.brassLight);
      ctx.fillStyle = C.cream;
      ctx.font = font(14 * s, 700);
      ctx.textAlign = 'left';
      ctx.fillText(a.name, ax + 40 * s, ay + ah / 2 + 1);
      ctx.fillStyle = C.creamDim;
      ctx.font = font(12 * s, 400);
      ctx.textAlign = 'right';
      ctx.fillText(Math.min(a.value, a.target) + ' / ' + a.target, ax + aw - 14 * s, ay + ah / 2 + 1);
      progressBar(ctx, ax + 40 * s + ctx.measureText(a.name).width + 14 * s, ay + ah / 2 - 3 * s, aw - 54 * s - ctx.measureText(a.name).width - 90 * s, 6 * s, a.value / a.target, C.xpTeal, { frame: true });
    });
    this.frame.setContentHeight(ACT_H * s + 26 * s + rows.length * (ROW_H * s + GAP * s) + 34 * s + 3 * 46 * s, app);
    ctx.restore();
    this.frame.endClip(ctx);
    drawToast(ctx, app, this);
  }

  row(ctx, r, app, s) {
    const { q, x, y, w, h, btn } = r;
    const claimed = q.claimed;
    // 完成待领取的卡片用亮一档的底色
    woodPanel(ctx, x, y, w, h, { radius: 14, shadow: false, top: q.done && !claimed ? ACCENT.top : undefined, bottom: q.done && !claimed ? ACCENT.bottom : undefined });
    if (claimed) { ctx.save(); ctx.globalAlpha = 0.7; }
    // 图标
    medallion(ctx, x + 46 * s, y + h / 2, 26 * s, claimed ? C.panelEdge : q.done ? C.hpGreen : C.brass, q.done && !claimed ? 'rgba(111,214,107,0.35)' : null);
    drawIcon(ctx, claimed ? 'check' : 'scroll', x + 46 * s, y + h / 2, 13 * s, claimed ? C.hpGreen : C.brassLight);
    // 任务名称
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = claimed ? C.creamDim : C.cream;
    ctx.font = font(17 * s, 800);
    ctx.fillText(q.name.replace('{n}', q.target), x + 82 * s, y + 26 * s);
    // 进度
    ctx.fillStyle = C.creamDim;
    ctx.font = font(13 * s, 400);
    ctx.fillText(q.progress + ' / ' + q.target, x + 82 * s, y + 50 * s);
    progressBar(ctx, x + 82 * s, y + 64 * s, Math.max(40 * s, w - 82 * s - 130 * s), 7 * s, q.progress / q.target, q.done ? C.hpGreen : C.xpTeal, { frame: true });
    if (claimed) ctx.restore();
    // 奖励与按钮
    const pressed = this.press === q.id ? 1 : 0;
    if (claimed) {
      ctx.fillStyle = DISABLED;
      roundRect(ctx, btn.x, btn.y, btn.w, btn.h, 10 * s); ctx.fill();
      ctx.strokeStyle = 'rgba(201,150,46,0.45)'; ctx.lineWidth = 1.2;
      roundRect(ctx, btn.x + 0.6, btn.y + 0.6, btn.w - 1.2, btn.h - 1.2, 10 * s); ctx.stroke();
      ctx.fillStyle = C.creamDim; ctx.font = font(14 * s, 800); ctx.textAlign = 'center';
      ctx.fillText('已领取', btn.x + btn.w / 2, btn.y + btn.h / 2 + 1);
    } else if (q.done) {
      brassButton(ctx, btn.x, btn.y, btn.w, btn.h, '领取', pressed, { size: 16 * s });
    } else {
      woodButton(ctx, btn.x, btn.y, btn.w, btn.h, null, pressed, {});
      // 未完成：上半行是状态，下半行是奖励。两行都以按钮中心对齐
      const oy = pressed ? 2 : 0;
      const cx = btn.x + btn.w / 2;
      const mid = btn.y + btn.h / 2 + oy;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = C.creamDim; ctx.font = font(10.5 * s, 400);
      ctx.fillText('未完成', cx, mid - 11 * s + 1);
      ctx.fillStyle = SLOT;
      ctx.fillRect(btn.x + 12 * s, mid, btn.w - 24 * s, 1);
      ctx.fillStyle = C.cream; ctx.font = font(14 * s, 800);
      const tw = ctx.measureText(String(q.reward)).width;
      const iw = 9 * s, gap = 5 * s, total = iw + gap + tw;
      drawIcon(ctx, 'coin', cx - total / 2 + iw / 2, mid + 11 * s, 8 * s);
      ctx.textAlign = 'left';
      ctx.fillText(String(q.reward), cx - total / 2 + iw + gap, mid + 11 * s + 1);
    }
  }
}

exports.Quests = Quests;
};

// ---- src/scenes/achievements.js ----
__modules[36] = function(exports) {
// 成就页：所有成就的完整列表。已达成的排在前面，并标出奖励。

const { C, font, scaleOf } = __require(16);
const { woodPanel, roundRect, progressBar, shade, medallion } = __require(19);
const { drawIcon } = __require(20);
const { PageFrame } = __require(33);

const ROW_H = 76;
const GAP = 10;

class Achievements {
  constructor() {
    this.frame = new PageFrame('成就');
  }

  enter() { this.frame.scroll = 0; }

  // 已达成的排在前面，其余按完成度从高到低
  list(app) {
    return app.meta.achievementList().slice().sort((a, b) => {
      if (a.done !== b.done) return a.done ? -1 : 1;
      return b.value / b.target - a.value / a.target;
    });
  }

  onPress(x, y) { this.frame.onDown(this.app, x, y); }
  onMove(x, y) { this.frame.onMove(this.app, x, y); }

  onRelease() {
    if (this.frame.onUp()) { this.app.sound.uiBack(); this.app.go('home'); }
  }

  draw(ctx) {
    const app = this.app;
    const s = scaleOf(app.w, app.h);
    this.frame.drawTop(ctx, app);
    const b = this.frame.body(app);
    const list = this.list(app);
    const done = list.filter(a => a.done).length;
    // 顶部：总进度
    ctx.fillStyle = C.cream;
    ctx.font = font(15 * s, 700);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('已达成 ' + done + ' / ' + list.length, app.w / 2, b.y + 8 * s);
    progressBar(ctx, b.x + 30 * s, b.y + 24 * s, b.w - 60 * s, 9 * s, done / list.length, C.brassLight);
    const top = b.y + 46 * s;
    this.frame.setContentHeight(46 * s + list.length * (ROW_H * s + GAP * s), app);
    this.frame.beginClip(ctx, app);
    ctx.save();
    ctx.translate(0, -this.frame.scroll);
    list.forEach((a, i) => this.row(ctx, a, b.x, top + i * (ROW_H * s + GAP * s), b.w, ROW_H * s, s));
    ctx.restore();
    this.frame.endClip(ctx);
  }

  row(ctx, a, x, y, w, h, s) {
    const done = a.done;
    woodPanel(ctx, x, y, w, h, done
      ? { radius: 12, shadow: false, top: '#3a4590', bottom: '#1c2258' }
      : { radius: 12, shadow: false, top: '#1a2050', bottom: '#0d1130', rim: 'rgba(120,128,190,0.5)', rimBottom: 'rgba(120,128,190,0.3)' });
    // 奖章：已达成的黄铜描边加外发光，未达成的暗色描边
    const mx = x + 36 * s, my = y + h / 2;
    medallion(ctx, mx, my, 20 * s, done ? C.brassLight : 'rgba(120,128,190,0.5)', done ? 'rgba(243,207,109,0.35)' : null);
    drawIcon(ctx, done ? 'check' : 'star', mx, my, 10 * s, done ? C.hpGreen : '#8f98c8');
    // 名称与说明
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = done ? C.cream : C.creamDim;
    ctx.font = font(16 * s, 800);
    ctx.fillText(a.name, x + 68 * s, y + 22 * s);
    ctx.fillStyle = C.creamDim;
    ctx.font = font(12 * s, 400);
    ctx.fillText(a.desc, x + 68 * s, y + 44 * s);
    // 进度
    progressBar(ctx, x + 68 * s, y + h - 16 * s, w - 68 * s - 108 * s, 6 * s, Math.min(1, a.value / a.target), done ? C.hpGreen : C.xpTeal, { frame: true });
    // 奖励
    ctx.font = font(13 * s, 800);
    ctx.textAlign = 'right';
    const label = done ? '已领取' : (a.coins ? a.coins + '' : (a.gems + ' 钻'));
    ctx.globalAlpha = done ? 1 : (a.value > 0 ? 1 : 0.55);
    if (done) {
      ctx.fillStyle = C.hpGreen;
      ctx.fillText('已达成', x + w - 14 * s, y + 22 * s);
    } else {
      const isGem = !a.coins;
      drawIcon(ctx, isGem ? 'gem' : 'coin', x + w - 16 * s - ctx.measureText(label).width - 6 * s, y + h - 13 * s, 7 * s);
      ctx.fillStyle = isGem ? C.gemBlue : C.brassLight;
      ctx.fillText(label, x + w - 14 * s, y + h - 13 * s + 1);
    }
    ctx.globalAlpha = 1;
  }
}

exports.Achievements = Achievements;
};

// ---- src/scenes/checkin.js ----
__modules[37] = function(exports) {
// 签到页：7 天一轮的签到奖励，第 7 天是大奖。漏签可以用钻石补签。

const { C, font, scaleOf } = __require(16);
const { woodPanel, brassButton, woodButton, roundRect, shade, medallion } = __require(19);
const { drawIcon } = __require(20);
const { PageFrame, showToast, updateToast, drawToast } = __require(33);
const { CHECKIN } = __require(7);

class Checkin {
  constructor() {
    this.frame = new PageFrame('签到');
    this.press = null;
    this.t = 0;
    this.burst = 0;       // 签到成功时的放大动效
  }

  enter() { this.press = null; this.toast = null; this.t = 0; this.burst = 0; this.frame.scroll = 0; }

  update(dt) {
    this.t += dt;
    updateToast(this, dt);
    if (this.burst > 0) this.burst = Math.max(0, this.burst - dt * 2);
  }

  // 7 个日子的格子，排成两行：前 4 个一行，后 3 个一行
  cells(app) {
    const b = this.frame.body(app);
    const s = scaleOf(app.w, app.h);
    const st = app.meta.checkinState();
    const gap = 10 * s;
    const cw = (b.w - gap * 3) / 4;
    const ch = 110 * s;
    const y0 = b.y + 22 * s;
    const out = [];
    for (let i = 0; i < 7; i++) {
      const row = i < 4 ? 0 : 1;
      // 第二行的 3 个格子居中
      const col = i < 4 ? i : i - 4 + 0.5;
      out.push({ i, x: b.x + col * (cw + gap), y: y0 + row * (ch + gap), w: cw, h: ch, claimed: i < st.claimed, isNext: i === st.claimed && !st.todayDone, reward: CHECKIN[i] });
    }
    return out;
  }

  mainBtn(app) {
    const b = this.frame.body(app);
    const s = scaleOf(app.w, app.h);
    const w = b.w - 40 * s, h = 54 * s;
    return { x: b.x + 20 * s, y: b.y + 22 * s + 2 * (110 * s + 10 * s) + 30 * s, w, h };
  }

  makeupBtn(app) {
    const m = this.mainBtn(app);
    const s = scaleOf(app.w, app.h);
    return { x: m.x, y: m.y + m.h + 12 * s, w: m.w, h: 44 * s };
  }

  onPress(x, y) {
    const app = this.app;
    if (this.frame.onDown(app, x, y)) { this.press = 'back'; return; }
    this.press = null;
    const st = app.meta.checkinState();
    const dy = this.frame.scroll;
    const m = this.mainBtn(app);
    if (x >= m.x && x <= m.x + m.w && y >= m.y - dy && y <= m.y - dy + m.h) { this.press = 'main'; return; }
    if (st.todayDone && st.missed > 0) {
      const mk = this.makeupBtn(app);
      if (x >= mk.x && x <= mk.x + mk.w && y >= mk.y - dy && y <= mk.y - dy + mk.h) this.press = 'makeup';
    }
  }

  onMove(x, y) { this.frame.onMove(this.app, x, y); }

  onRelease(x, y) {
    const app = this.app;
    const p = this.press;
    this.press = null;
    const back = this.frame.onUp();
    if (back && p === 'back') { app.sound.uiBack(); app.go('home'); return; }
    if (!p || this.frame.moved) return;
    const dy = this.frame.scroll;
    const inside = (r) => x >= r.x && x <= r.x + r.w && y >= r.y - dy && y <= r.y - dy + r.h;
    if (p === 'main' && inside(this.mainBtn(app))) {
      const res = app.meta.checkin();
      if (res.ok) { app.sound.win(); app.vibrate('medium'); this.burst = 1; showToast(this, '签到成功！获得 ' + res.reward.coins + ' 金币' + (res.reward.gems ? ' 和 ' + res.reward.gems + ' 钻石' : '')); }
      else { app.sound.uiBack(); showToast(this, '今天已经签过了'); }
    } else if (p === 'makeup' && inside(this.makeupBtn(app))) {
      const res = app.meta.makeupCheckin();
      if (res.ok) { app.sound.pick(); showToast(this, '补签成功'); }
      else if (res.reason === 'poor') { app.sound.uiBack(); showToast(this, '钻石不够，补签需要 ' + res.cost + ' 钻石'); }
      else { app.sound.uiBack(); showToast(this, '没有需要补签的日子'); }
    }
  }

  draw(ctx) {
    const app = this.app;
    const s = scaleOf(app.w, app.h);
    this.frame.drawTop(ctx, app);
    const st = app.meta.checkinState();
    const b = this.frame.body(app);
    const showMakeup = st.todayDone && st.missed > 0;
    const m = this.mainBtn(app);
    const lastBtn = showMakeup ? this.makeupBtn(app) : m;
    const tipY = lastBtn.y + lastBtn.h + 28 * s;
    this.frame.setContentHeight((tipY + 64 * s) - b.y, app);
    this.frame.beginClip(ctx, app);
    ctx.save();
    ctx.translate(0, -this.frame.scroll);
    // 标题下的说明
    ctx.fillStyle = C.creamDim;
    ctx.font = font(13 * s, 400);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('每 7 天一轮，第 7 天有大奖', app.w / 2, b.y + 6 * s);
    for (const c of this.cells(app)) this.cell(ctx, c, s);
    // 主按钮
    const pressed = this.press === 'main' ? 1 : 0;
    const k = 1 + 0.05 * Math.sin(this.burst * Math.PI);
    ctx.save();
    ctx.translate(m.x + m.w / 2, m.y + m.h / 2);
    ctx.scale(k, k);
    ctx.translate(-(m.x + m.w / 2), -(m.y + m.h / 2));
    if (st.todayDone) woodButton(ctx, m.x, m.y, m.w, m.h, '今天已签到', pressed, { size: 17 * s });
    else brassButton(ctx, m.x, m.y, m.w, m.h, '签到', pressed, { size: 20 * s });
    ctx.restore();
    // 补签按钮：只在今天已签并且真正有漏签时出现
    if (showMakeup) {
      const mk = this.makeupBtn(app);
      const mkPressed = this.press === 'makeup' ? 1 : 0;
      woodButton(ctx, mk.x, mk.y, mk.w, mk.h, null, mkPressed, {});
      const oy = mkPressed ? 2 : 0;
      drawIcon(ctx, 'gem', mk.x + mk.w / 2 - 52 * s, mk.y + mk.h / 2 - oy, 8 * s);
      ctx.fillStyle = C.creamDim;
      ctx.font = font(14 * s, 700);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('补签漏掉的日子（10 钻石）', mk.x + mk.w / 2 - 40 * s, mk.y + mk.h / 2 + 1 - oy);
    }
    // 底部：规则说明与鼓励
    const tip = st.claimed >= 6 ? '下一次签到就能领到 800 金币和 20 钻石' : '已经签到 ' + st.claimed + ' 天，再签 ' + (7 - st.claimed) + ' 天可以领到大奖';
    ctx.fillStyle = C.brassLight;
    ctx.font = font(15 * s, 700);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(tip, app.w / 2, tipY);
    ctx.fillStyle = C.creamDim;
    ctx.font = font(13 * s, 400);
    ctx.fillText('漏签的日子可以用钻石补上', app.w / 2, tipY + 26 * s);
    ctx.fillText('签满 7 天后，从第 1 天重新开始一轮', app.w / 2, tipY + 48 * s);
    ctx.restore();
    this.frame.endClip(ctx);
    drawToast(ctx, app, this);
  }

  cell(ctx, c, s) {
    const r = c.reward;
    const hi = c.claimed || c.isNext;
    woodPanel(ctx, c.x, c.y, c.w, c.h, hi
      ? { radius: 12, shadow: false, top: '#3a4590', bottom: '#1c2258' }
      : { radius: 12, shadow: false, top: '#1a2050', bottom: '#0d1130', rim: 'rgba(120,128,190,0.5)', rimBottom: 'rgba(120,128,190,0.3)' });
    // 第 7 天的格子加一圈黄铜描边，突出大奖
    if (c.i === 6) { ctx.strokeStyle = C.brassLight; ctx.lineWidth = 2.5 * s; roundRect(ctx, c.x + 1.5 * s, c.y + 1.5 * s, c.w - 3 * s, c.h - 3 * s, 11 * s); ctx.stroke(); }
    // 第几天
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = c.claimed ? C.creamDim : (c.isNext ? C.brassLight : C.creamDim);
    ctx.font = font(13 * s, 800);
    ctx.fillText(c.isNext ? '今天' : '第 ' + r.day + ' 天', c.x + c.w / 2, c.y + 16 * s);
    // 奖励：图标加数字，整体在格子里水平居中
    ctx.font = font(14 * s, 800);
    const coinsText = String(r.coins);
    const half = (13 * s + 3 * s + ctx.measureText(coinsText).width) / 2;
    drawIcon(ctx, 'coin', c.x + c.w / 2 - half + 6 * s, c.y + 52 * s, 11 * s);
    ctx.fillStyle = hi ? C.brassLight : C.creamDim;
    ctx.textAlign = 'left';
    ctx.fillText(coinsText, c.x + c.w / 2 - half + 19 * s, c.y + 52 * s + 1);
    if (r.gems) {
      const gemsText = String(r.gems);
      const ghalf = (10 * s + 3 * s + ctx.measureText(gemsText).width) / 2;
      drawIcon(ctx, 'gem', c.x + c.w / 2 - ghalf + 5 * s, c.y + 80 * s, 9 * s);
      ctx.fillStyle = C.gemBlue;
      ctx.fillText(gemsText, c.x + c.w / 2 - ghalf + 17 * s, c.y + 80 * s + 1);
    }
    // 已签到的格子盖上一个勾
    if (c.claimed) {
      ctx.save();
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = 'rgba(6,8,26,0.5)';
      roundRect(ctx, c.x, c.y, c.w, c.h, 12 * s); ctx.fill();
      medallion(ctx, c.x + c.w - 15 * s, c.y + c.h - 15 * s, 9 * s, C.hpGreen);
      drawIcon(ctx, 'check', c.x + c.w - 15 * s, c.y + c.h - 15 * s, 5.5 * s, C.hpGreen);
      ctx.restore();
    }
  }
}

exports.Checkin = Checkin;
};

// ---- src/scenes/settings.js ----
__modules[38] = function(exports) {
// 设置页：音乐、音效、震动的开关，操作方式的两段式选择，以及重新开始（清空存档）。

const { C, font, scaleOf } = __require(16);
const { woodPanel, brassButton, woodButton, roundRect, fitText } = __require(19);
const { PageFrame, showToast, updateToast, drawToast } = __require(33);

// 前三行是开关，第四行是操作方式
const TOGGLES = ['music', 'sfx', 'vibrate'];
const ROW_KEYS = ['music', 'sfx', 'vibrate', 'control'];
// 操作方式的两段。w 是 375 宽基准下各自的宽度，实际宽度再乘以缩放系数
const SEGMENTS = [
  { key: 'stick', label: '摇杆', w: 58 },
  { key: 'direct', label: '直接按住', w: 84 },
];
const CONTROL_TITLE = '操作方式';
const CONTROL_NOTE = '摇杆：手指不挡画面；直接按住：手指在哪，脑子就在哪';

class Settings {
  constructor() {
    this.frame = new PageFrame('设置');
    this.press = null;
    this.confirming = false;    // 是否正在确认清空存档
  }

  enter() { this.press = null; this.toast = null; this.confirming = false; }

  // 四行的位置：前三行开关的位置和大小与原来一模一样；第四行「操作方式」高一行（84 而不是 72），
  // 因为说明文字要占满整行宽度，两段式选择只能放在标题那一行的右侧
  rows(app) {
    const b = this.frame.body(app);
    const s = scaleOf(app.w, app.h);
    return ROW_KEYS.map((key, i) => ({ key, x: b.x, y: b.y + i * 84 * s, w: b.w, h: (key === 'control' ? 84 : 72) * s }));
  }

  // 「操作方式」那一行里两段的位置：右对齐，离右边缘和开关一样是 18
  segments(app) {
    const r = this.rows(app)[TOGGLES.length];
    const s = scaleOf(app.w, app.h);
    const total = SEGMENTS.reduce((n, g) => n + g.w, 0) * s;
    let x = r.x + r.w - 18 * s - total;
    return SEGMENTS.map(g => {
      const seg = { key: g.key, label: g.label, x, y: r.y + 9 * s, w: g.w * s, h: 34 * s };
      x += g.w * s;
      return seg;
    });
  }

  // 暴走释放方式行（不改变 rows() 以保持原有单测断言兼容）
  overdriveRow(app) {
    const b = this.frame.body(app);
    const s = scaleOf(app.w, app.h);
    return { x: b.x, y: b.y + 344 * s, w: b.w, h: 44 * s };
  }

  // 「重新开始」按钮：排在暴走方式行下面（320x568 下仍完整留在版本信息上方）
  resetBtn(app) {
    const b = this.frame.body(app);
    const s = scaleOf(app.w, app.h);
    return { x: b.x + 20 * s, y: b.y + 398 * s, w: b.w - 40 * s, h: 44 * s };
  }

  update(dt) { updateToast(this, dt); }

  onPress(x, y) {
    const app = this.app;
    if (this.frame.onDown(app, x, y)) { this.press = 'back'; return; }
    this.press = null;
    const hit = (r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
    // 先认两段式选择：点的是哪一段就记哪一段
    for (const g of this.segments(app)) if (hit(g)) { this.press = 'seg:' + g.key; return; }
    for (const r of this.rows(app)) if (hit(r)) { this.press = r.key === 'control' ? null : r.key; return; }
    if (hit(this.overdriveRow(app))) { this.press = 'overdriveMode'; return; }
    if (hit(this.resetBtn(app))) this.press = 'reset';
  }

  onMove(x, y) { this.frame.onMove(this.app, x, y); }

  onRelease(x, y) {
    const app = this.app;
    const p = this.press;
    this.press = null;
    const back = this.frame.onUp();
    if (back && p === 'back') { app.sound.uiBack(); app.go('home'); return; }
    if (!p || this.frame.moved) return;
    const hit = (r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
    const st = app.save.data.settings;
    const rows = this.rows(app);
    const seg = p.indexOf('seg:') === 0 ? this.segments(app).find(g => g.key === p.slice(4)) : null;
    if (p === 'music' && hit(rows[0])) {
      st.music = !st.music;
      app.music.setEnabled(st.music);
      app.sound.uiTap();
    } else if (p === 'sfx' && hit(rows[1])) {
      st.sfx = !st.sfx;
      app.sound.enabled = true;
      app.sound.uiTap();
      app.sound.enabled = st.sfx;
    } else if (p === 'vibrate' && hit(rows[2])) {
      st.vibrate = !st.vibrate;
      app.sound.uiTap();
      app.vibrate('medium');
    } else if (seg && hit(seg)) {
      // 操作方式：点哪一段就设成哪个值
      st.control = seg.key;
      app.sound.uiTap();
    } else if (p === 'overdriveMode' && hit(this.overdriveRow(app))) {
      st.overdriveMode = st.overdriveMode === 'manual' ? 'auto' : 'manual';
      app.sound.uiTap();
      showToast(this, st.overdriveMode === 'manual' ? '暴走已设为手动释放' : '暴走已设为自动释放');
    } else if (p === 'reset' && hit(this.resetBtn(app))) {
      if (this.confirming) {
        app.save.reset();
        app.meta.ensureDay();
        app.music.setEnabled(app.save.data.settings.music);
        app.sound.enabled = app.save.data.settings.sfx;
        this.confirming = false;
        showToast(this, '已经重新开始');
        app.sound.uiBack();
      } else {
        this.confirming = true;
        app.sound.uiTap();
      }
    }
    app.save.mark();
    app.save.save();
  }

  draw(ctx) {
    const app = this.app;
    const s = scaleOf(app.w, app.h);
    this.frame.drawTop(ctx, app);
    const st = app.save.data.settings;
    const labels = { music: '背景音乐', sfx: '游戏音效', vibrate: '震动反馈' };
    const notes = { music: '界面和对局各有不同的曲子', sfx: '链锤命中、暴击和升级的声音', vibrate: '暴击、升级和打倒僵尸王时震动' };
    const rows = this.rows(app);
    for (const r of rows.slice(0, TOGGLES.length)) this.row(ctx, r, labels[r.key], notes[r.key], st[r.key], s);
    this.controlRow(ctx, rows[TOGGLES.length], st.control, s);
    // 暴走释放方式切换行
    const od = this.overdriveRow(app);
    const manual = st.overdriveMode === 'manual';
    woodPanel(ctx, od.x, od.y, od.w, od.h, { radius: 12, shadow: false, top: manual ? '#28446c' : undefined, bottom: manual ? '#152244' : undefined });
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = C.cream; ctx.font = font(14 * s, 800);
    ctx.fillText('暴走释放', od.x + 18 * s, od.y + od.h / 2 + 0.5);
    ctx.textAlign = 'right';
    ctx.fillStyle = manual ? '#8fe3ff' : C.brassLight; ctx.font = font(12.5 * s, 800);
    ctx.fillText(manual ? '手动（右下角按钮）' : '自动（满槽立即触发）', od.x + od.w - 18 * s, od.y + od.h / 2 + 0.5);
    // 清空存档
    const rb = this.resetBtn(app);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (this.confirming) {
      brassButton(ctx, rb.x, rb.y, rb.w, rb.h, '再点一次，确认清空全部进度', this.press === 'reset' ? 1 : 0, { size: 15 * s, top: '#ffb0a0', bottom: '#d9604e', side: '#7a2a1e' });
    } else {
      woodButton(ctx, rb.x, rb.y, rb.w, rb.h, '重新开始', this.press === 'reset' ? 1 : 0, { size: 15 * s });
    }
    ctx.fillStyle = C.creamDim;
    ctx.font = font(12 * s, 400);
    const hasCloud = typeof window !== 'undefined' && typeof window.__zfCloudPush === 'function';
    ctx.fillText(hasCloud ? '进度保存在本机与云端（匿名同步）' : '进度只保存在这台设备上', app.w / 2, rb.y + rb.h + 24 * s);
    // 底部：版本信息
    ctx.fillStyle = C.brass;
    ctx.font = font(13 * s, 700);
    ctx.fillText('向僵尸抡锤', app.w / 2, app.h - app.safeBottom - 54 * s);
    ctx.fillStyle = 'rgba(217,195,155,0.6)';
    ctx.font = font(12 * s, 400);
    ctx.fillText('版本 1.0.0', app.w / 2, app.h - app.safeBottom - 32 * s);
    drawToast(ctx, app, this);
  }

  row(ctx, r, label, note, on, s) {
    const pressed = this.press === r.key;
    woodPanel(ctx, r.x, r.y, r.w, r.h, { radius: 14, shadow: false, top: on ? '#3a4590' : undefined, bottom: on ? '#1c2258' : undefined });
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = C.cream;
    ctx.font = font(17 * s, 800);
    ctx.fillText(label, r.x + 20 * s, r.y + 26 * s);
    ctx.fillStyle = C.creamDim;
    ctx.font = font(12 * s, 400);
    ctx.fillText(note, r.x + 20 * s, r.y + 48 * s);
    // 玻璃胶囊开关：开是黄铜轨道加奶白滑块，关是深蓝轨道加灰蓝滑块
    const tw = 54 * s, th = 30 * s;
    const tx = r.x + r.w - tw - 18 * s, ty = r.y + (r.h - th) / 2 + (pressed ? 2 : 0);
    const kr = th / 2 - 3 * s;
    const tg = ctx.createLinearGradient(0, ty, 0, ty + th);
    if (on) { tg.addColorStop(0, '#f3cf6d'); tg.addColorStop(1, '#b07a1c'); }
    else { tg.addColorStop(0, '#2a3370'); tg.addColorStop(1, '#141a44'); }
    ctx.fillStyle = tg;
    roundRect(ctx, tx, ty, tw, th, th / 2); ctx.fill();
    // 内侧凹槽
    ctx.strokeStyle = 'rgba(6,8,26,0.55)';
    ctx.lineWidth = 1.5 * s;
    roundRect(ctx, tx + 2 * s, ty + 2 * s, tw - 4 * s, th - 4 * s, th / 2 - 2 * s); ctx.stroke();
    ctx.strokeStyle = on ? C.brassLight : 'rgba(120,128,190,0.5)';
    ctx.lineWidth = 2;
    roundRect(ctx, tx, ty, tw, th, th / 2); ctx.stroke();
    // 开关滑块
    const kx = on ? tx + tw - th / 2 : tx + th / 2;
    const kg = ctx.createRadialGradient(kx - 3 * s, ty + th / 2 - 3 * s, 1, kx, ty + th / 2, kr);
    kg.addColorStop(0, '#ffffff');
    kg.addColorStop(1, on ? '#fff3d6' : '#9aa4d6');
    ctx.fillStyle = kg;
    ctx.beginPath(); ctx.arc(kx, ty + th / 2, kr, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = on ? '#8a5c12' : '#2a3370';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  // 「操作方式」行：左边标题加一行说明，右边是两段式选择。
  // 选中的那段是黄铜色，没选中的那段是深蓝色，按住时往下压一点
  controlRow(ctx, r, value, s) {
    woodPanel(ctx, r.x, r.y, r.w, r.h, { radius: 14, shadow: false });
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = C.cream;
    ctx.font = font(17 * s, 800);
    ctx.fillText(CONTROL_TITLE, r.x + 20 * s, r.y + 26 * s);
    // 说明文字占满整行宽度（两段式选择只占右上方），太宽时自动缩小字号
    ctx.fillStyle = C.creamDim;
    ctx.font = font(fitText(ctx, CONTROL_NOTE, r.w - 40 * s, 12, 400, s), 400, s);
    ctx.fillText(CONTROL_NOTE, r.x + 20 * s, r.y + 58 * s);
    const segs = this.segments(this.app);
    for (const g of segs) {
      const on = value === g.key;
      const pressed = this.press === 'seg:' + g.key;
      const oy = pressed ? 2 * s : 0;
      const bg = ctx.createLinearGradient(0, g.y + oy, 0, g.y + oy + g.h);
      if (on) { bg.addColorStop(0, '#f3cf6d'); bg.addColorStop(1, '#b07a1c'); }
      else { bg.addColorStop(0, '#2a3370'); bg.addColorStop(1, '#141a44'); }
      ctx.fillStyle = bg;
      roundRect(ctx, g.x, g.y + oy, g.w, g.h, 10 * s); ctx.fill();
      ctx.strokeStyle = on ? C.brassLight : 'rgba(120,128,190,0.5)';
      ctx.lineWidth = on ? 2 : 1.5;
      roundRect(ctx, g.x, g.y + oy, g.w, g.h, 10 * s); ctx.stroke();
      ctx.fillStyle = on ? C.ink : C.cream;
      ctx.font = font(fitText(ctx, g.label, g.w - 8 * s, 13, 800, s), 800, s);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(g.label, g.x + g.w / 2, g.y + oy + g.h / 2 + 1);
    }
  }
}

exports.Settings = Settings;
};

// ---- src/scenes/board.js ----
__modules[39] = function(exports) {
// 排行榜：好友的最高波数排行。
// 微信只允许在开放数据域里读取好友数据，并且只能画到共享画布上，主域拿不到好友名单。
// 所以这里的做法是：通知开放数据域绘制排行榜，再把共享画布贴到页面上。
// 不在微信环境里（网页版）时，展示本机最高纪录、战绩统计与好友挑战链接复制入口。

const { C, font, scaleOf } = __require(16);
const { woodPanel, woodButton, medallion, fitText, roundRect } = __require(19);
const { drawIcon } = __require(20);
const { PageFrame, showToast, updateToast, drawToast } = __require(33);
const { BALL_BY_ID, ACHIEVEMENTS } = __require(7);
const { challengeTitle, buildChallengeQuery } = __require(14);

class Board {
  constructor() {
    this.frame = new PageFrame('排行榜');
    this.shared = null;
    this.press = null;
    this.toast = null;
  }

  enter() {
    const app = this.app;
    this.shared = null;
    this.press = null;
    this.toast = null;
    this.frame.scroll = 0;
    // 先把自己的最高波数上报，再请开放数据域绘制
    app.platform.setLeaderboardScore('best_wave', app.save.data.bestWave);
    app.platform.getFriendScores('best_wave', app.save.data.bestWave, canvas => { this.shared = canvas; });
  }

  exit() { this.shared = null; }

  update(dt) { updateToast(this, dt); }

  shareBtn(app) {
    const b = this.frame.body(app);
    const s = scaleOf(app.w, app.h);
    const myH = 92 * s;
    return { x: b.x + b.w - 102 * s, y: b.y + (myH - 36 * s) / 2, w: 88 * s, h: 36 * s };
  }

  onPress(x, y) {
    const app = this.app;
    if (this.frame.onDown(app, x, y)) { this.press = 'back'; return; }
    this.press = null;
    if (!app.platform.hasLeaderboard() && app.save.data.bestWave > 0) {
      const r = this.shareBtn(app);
      const sy = r.y - this.frame.scroll;
      if (x >= r.x && x <= r.x + r.w && y >= sy && y <= sy + r.h) this.press = 'share';
    }
  }

  onMove(x, y) { this.frame.onMove(this.app, x, y); }

  onRelease(x, y) {
    const app = this.app;
    const p = this.press;
    this.press = null;
    const back = this.frame.onUp();
    if (back && p === 'back') { app.sound.uiBack(); app.go('home'); return; }
    if (p === 'share' && !this.frame.moved && !app.platform.hasLeaderboard() && app.save.data.bestWave > 0) {
      const r = this.shareBtn(app);
      const sy = r.y - this.frame.scroll;
      if (x >= r.x && x <= r.x + r.w && y >= sy && y <= sy + r.h) {
        app.sound.uiTap();
        const d = app.save.data;
        app.platform.share({
          title: challengeTitle(d.bestWave),
          query: buildChallengeQuery(d.bestWave, d.bestSeed || 1),
        }).then(() => {
          if (this.app.currentName === 'board') showToast(this, '已复制挑战链接，发给好友比拼同一局');
        });
      }
    }
  }

  draw(ctx) {
    const app = this.app;
    const s = scaleOf(app.w, app.h);
    this.frame.drawTop(ctx, app);
    const b = this.frame.body(app);
    const d = app.save.data;
    const myH = 92 * s;
    const hasBoard = app.platform.hasLeaderboard();
    const statH = 224 * s;
    if (!hasBoard) this.frame.setContentHeight(myH + 16 * s + statH + 40 * s, app);
    else this.frame.setContentHeight(0, app);

    this.frame.beginClip(ctx, app);
    ctx.save();
    ctx.translate(0, -this.frame.scroll);

    // 自己的纪录
    woodPanel(ctx, b.x, b.y, b.w, myH, { radius: 14, shadow: false, top: '#3a4590', bottom: '#1c2258' });
    medallion(ctx, b.x + 44 * s, b.y + myH / 2, 24 * s, C.brassLight, 'rgba(243,207,109,0.35)');
    drawIcon(ctx, 'ball', b.x + 44 * s, b.y + myH / 2, 20 * s, (BALL_BY_ID[d.ball] || BALL_BY_ID.amber).core);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = C.cream;
    ctx.font = font(17 * s, 800);
    ctx.fillText('我的最高纪录', b.x + 78 * s, b.y + 32 * s);
    ctx.fillStyle = C.brassLight;
    ctx.font = font(24 * s, 900);
    ctx.fillText(d.bestWave > 0 ? '第 ' + d.bestWave + ' 波' : '还没有纪录', b.x + 78 * s, b.y + 62 * s);
    if (!hasBoard && d.bestWave > 0) {
      const sb = this.shareBtn(app);
      woodButton(ctx, sb.x, sb.y, sb.w, sb.h, '复制挑战', this.press === 'share' ? 1 : 0, { size: 13 * s });
    }

    // 好友排行榜（微信）或本机战绩统计（网页版）
    const fy = b.y + myH + 16 * s;
    const fh = b.y + b.h - fy;
    if (!hasBoard) {
      this.drawLocalStats(ctx, app, d, b.x, fy, b.w, statH, s);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = C.creamDim;
      const tip = '在微信小游戏内打开，可查看微信好友排行';
      ctx.font = font(fitText(ctx, tip, b.w - 16 * s, 12, 400, s), 400, s);
      ctx.fillText(tip, app.w / 2, fy + statH + 22 * s);
    } else {
      ctx.fillStyle = C.creamDim;
      ctx.font = font(14 * s, 700);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const sh = this.shared;
      // 共享画布要等开放数据域异步读取、绘制完成之后才有尺寸
      if (!sh || !sh.width || !sh.height) {
        ctx.fillText('正在读取好友排行…', app.w / 2, fy + 60 * s);
      } else {
        // 共享画布是整块窗口大小、按像素比放大的位图，这里等比贴到页面里并裁掉超出部分
        const scale = app.w / sh.width;
        const srcH = Math.min(sh.height, fh / scale);
        ctx.drawImage(sh, 0, 0, sh.width, srcH, b.x, fy, b.w, srcH * scale);
      }
    }

    ctx.restore();
    this.frame.endClip(ctx);
    drawToast(ctx, app, this);
  }

  drawLocalStats(ctx, app, d, x, y, w, h, s) {
    woodPanel(ctx, x, y, w, h, { radius: 14, shadow: false });
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = C.brassLight;
    ctx.font = font(15 * s, 900);
    ctx.fillText('本机战绩统计', x + 16 * s, y + 24 * s);
    ctx.fillStyle = 'rgba(243,207,109,0.22)';
    ctx.fillRect(x + 16 * s, y + 42 * s, w - 32 * s, 1);

    const st = d.stats || {};
    const items = [
      ['累计打爆', String(d.totalKills || 0)],
      ['最高连击', String(st.maxCombo || 0)],
      ['击败僵尸王', String(st.bosses || 0)],
      ['砸碎铁锅', String(st.shells || 0)],
      ['完成对局', String(d.totalRuns || 0)],
      ['已获成就', (d.achievements ? d.achievements.length : 0) + ' / ' + ACHIEVEMENTS.length],
    ];
    const pad = 14 * s;
    const gap = 8 * s;
    const cw = (w - pad * 2 - gap * 2) / 3;
    const ch = 74 * s;
    const y0 = y + 54 * s;
    items.forEach(([label, val], idx) => {
      const col = idx % 3, row = Math.floor(idx / 3);
      const cx = x + pad + col * (cw + gap);
      const cy = y0 + row * (ch + gap);
      ctx.fillStyle = 'rgba(6,8,26,0.55)';
      roundRect(ctx, cx, cy, cw, ch, 10 * s); ctx.fill();
      ctx.strokeStyle = 'rgba(201,150,46,0.28)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = C.cream;
      ctx.font = font(fitText(ctx, val, cw - 12 * s, 20, 900, s), 900, s);
      ctx.fillText(val, cx + cw / 2, cy + 28 * s);
      ctx.fillStyle = C.creamDim;
      ctx.font = font(fitText(ctx, label, cw - 10 * s, 11, 400, s), 400, s);
      ctx.fillText(label, cx + cw / 2, cy + 54 * s);
    });
  }
}

exports.Board = Board;
};

// ---- src/scenes/daily.js ----
__modules[40] = function(exports) {
// 每日挑战页：今天的词条、我的成绩、剩余次数，以及今日好友排行。
// 规则都在 game/daily.js 里，这里只负责画和点。

const { C, font, scaleOf } = __require(16);
const { woodPanel, brassButton, woodButton, titleText, medallion, fitText, shade } = __require(19);
const { drawIcon } = __require(20);
const { PageFrame, showToast, updateToast, drawToast } = __require(33);
const { DAILY_REWARD_PER_WAVE, DAILY_CLEAR_BONUS, dailyState, dailyLeft, dailyStart, dailyModifier, dailyCountdown } = __require(27);

// 秒数 → HH:MM:SS
function clockText(seconds) {
  const t = Math.max(0, Math.floor(seconds));
  const p = n => String(n).padStart(2, '0');
  return p(Math.floor(t / 3600)) + ':' + p(Math.floor(t / 60) % 60) + ':' + p(t % 60);
}

class Daily {
  constructor() {
    this.frame = new PageFrame('每日挑战');
    this.press = null;
    this.toast = null;
    this.shared = null;    // 开放数据域画好的好友排行
  }

  enter() {
    const app = this.app;
    this.press = null;
    this.toast = null;
    this.shared = null;
    this.frame.scroll = 0;
    const st = dailyState(app.save, Date.now());
    // 先把今日最好波次上报，再请开放数据域把好友排行画到共享画布上
    app.platform.setLeaderboardScore('daily_' + st.day, st.best);
    app.platform.getFriendScores('daily_' + st.day, st.best, canvas => { this.shared = canvas; });
  }

  exit() { this.shared = null; }

  update(dt) { updateToast(this, dt); }

  // 页面各部分的矩形（还没滚动时的位置）。绘制和点击都从这里取，两边对得上。
  layout(app) {
    const b = this.frame.body(app);
    const s = scaleOf(app.w, app.h);
    const gap = 12 * s;
    const head = { y: b.y, h: 46 * s };                                        // 顶部说明
    const mod = { x: b.x, y: head.y + head.h, w: b.w, h: 104 * s };            // 今日词条
    const score = { x: b.x, y: mod.y + mod.h + gap, w: b.w, h: 88 * s };       // 我的成绩
    const btn = { x: b.x + 20 * s, y: score.y + score.h + gap + 4 * s, w: b.w - 40 * s, h: 54 * s };   // 主按钮
    const note = { y: btn.y + btn.h + 20 * s };                                // 按钮下面的一行：奖励提示或倒计时
    const rank = { x: b.x, y: btn.y + btn.h + 44 * s, w: b.w };                // 「今日排行」标题
    const list = { x: b.x, y: rank.y + 26 * s, w: b.w, h: Math.max(230 * s, b.y + b.h - (rank.y + 26 * s)) };
    this.frame.setContentHeight(list.y + list.h - b.y, app);
    return { b, s, head, mod, score, btn, note, rank, list };
  }

  // 主按钮在屏幕上的位置（扣掉滚动）
  mainBtn(app) {
    const m = this.layout(app).btn;
    return { x: m.x, y: m.y - this.frame.scroll, w: m.w, h: m.h };
  }

  onPress(x, y) {
    const app = this.app;
    if (this.frame.onDown(app, x, y)) { this.press = 'back'; return; }
    this.press = null;
    const m = this.mainBtn(app);
    if (x >= m.x && x <= m.x + m.w && y >= m.y && y <= m.y + m.h) this.press = 'main';
  }

  onMove(x, y) { this.frame.onMove(this.app, x, y); }

  onRelease(x, y) {
    const app = this.app;
    const p = this.press;
    this.press = null;
    const back = this.frame.onUp();
    if (back && p === 'back') { app.sound.uiBack(); app.go('home'); return; }
    if (!p || this.frame.moved) return;
    const m = this.mainBtn(app);
    if (p !== 'main' || x < m.x || x > m.x + m.w || y < m.y || y > m.y + m.h) return;
    // 真正开局的那一刻才扣次数
    const st = dailyStart(app.save, Date.now());
    if (st.ok) {
      app.sound.uiTap();
      app.vibrate('light');
      app.go('play', { mode: 'daily', seed: st.seed, mods: st.modifier.mods, label: st.modifier.name });
    } else {
      app.sound.uiBack();
      showToast(this, '今天的挑战次数已经用完');
    }
  }

  draw(ctx) {
    const app = this.app;
    const L = this.layout(app);
    const { b, s } = L;
    this.frame.drawTop(ctx, app);
    this.frame.beginClip(ctx, app);
    ctx.save();
    ctx.translate(0, -this.frame.scroll);

    const now = Date.now();
    const st = dailyState(app.save, now);
    const mod = dailyModifier(st.day);
    const left = dailyLeft(app.save, now);

    // 顶部说明：今天的日期，以及「同一波僵尸」
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = font(14 * s, 700);
    const dateW = ctx.measureText(st.day).width;
    drawIcon(ctx, 'calendar', app.w / 2 - dateW / 2 - 13 * s, L.head.y + 12 * s, 8 * s);
    ctx.fillStyle = C.brassLight;
    ctx.fillText(st.day, app.w / 2, L.head.y + 12 * s);
    ctx.fillStyle = C.creamDim;
    ctx.font = font(13 * s, 400);
    ctx.fillText('今天所有人面对的是同一波僵尸', app.w / 2, L.head.y + 34 * s);

    // 今日词条：名字用黄铜色大字，下面是一句说明
    const m = L.mod;
    woodPanel(ctx, m.x, m.y, m.w, m.h, { radius: 14, shadow: false, top: shade(C.panel, 0.16), bottom: C.panelDark });
    ctx.textAlign = 'center';
    ctx.fillStyle = C.creamDim;
    ctx.font = font(13 * s, 700);
    ctx.fillText('今日词条', app.w / 2, m.y + 20 * s);
    titleText(ctx, mod.name, app.w / 2, m.y + 52 * s, 28 * s);
    ctx.fillStyle = C.cream;
    ctx.font = font(fitText(ctx, mod.desc, m.w - 28 * s, 14, 400, s), 400, s);
    ctx.fillText(mod.desc, app.w / 2, m.y + 84 * s);

    // 我的成绩
    const sc = L.score;
    woodPanel(ctx, sc.x, sc.y, sc.w, sc.h, { radius: 14, shadow: false });
    medallion(ctx, sc.x + 44 * s, sc.y + sc.h / 2, 24 * s, C.brassLight);
    drawIcon(ctx, 'trophy', sc.x + 44 * s, sc.y + sc.h / 2, 13 * s);
    ctx.textAlign = 'left';
    ctx.fillStyle = C.cream;
    ctx.font = font(15 * s, 800);
    ctx.fillText('我的成绩', sc.x + 78 * s, sc.y + 28 * s);
    const bestText = st.best > 0 ? '第 ' + st.best + ' 波' : '今天还没挑战';
    const bestSize = fitText(ctx, bestText, sc.w - 78 * s - 100 * s, st.best > 0 ? 24 : 17, 800, s);
    ctx.fillStyle = st.best > 0 ? C.brassLight : C.creamDim;
    ctx.font = font(bestSize, 800, s);
    ctx.fillText(bestText, sc.x + 78 * s, sc.y + 58 * s);
    // 右侧：还剩几次，以及今天是否已经通关
    ctx.textAlign = 'right';
    ctx.fillStyle = left > 0 ? C.cream : C.creamDim;
    ctx.font = font(13 * s, 700);
    ctx.fillText('还剩 ' + left + ' 次', sc.x + sc.w - 16 * s, sc.y + 28 * s);
    if (st.cleared) {
      ctx.fillStyle = C.hpGreen;
      ctx.font = font(14 * s, 800);
      const doneW = ctx.measureText('已通关').width;
      ctx.fillText('已通关', sc.x + sc.w - 16 * s, sc.y + 58 * s);
      drawIcon(ctx, 'check', sc.x + sc.w - 16 * s - doneW - 12 * s, sc.y + 58 * s, 7 * s, C.hpGreen);
    }

    // 主按钮：还能挑战时是黄铜按钮，次数用完时是木按钮
    const bt = L.btn;
    const pressed = this.press === 'main' ? 1 : 0;
    if (left > 0) brassButton(ctx, bt.x, bt.y, bt.w, bt.h, '开始挑战', pressed, { size: 20 * s });
    else woodButton(ctx, bt.x, bt.y, bt.w, bt.h, '今天次数已用完', pressed, { size: 17 * s });
    if (left > 0) {
      // 奖励规则
      const tip = '每多撑一波 +' + DAILY_REWARD_PER_WAVE + ' 金币，首次通关 +' + DAILY_CLEAR_BONUS;
      ctx.textAlign = 'center';
      ctx.fillStyle = C.creamDim;
      ctx.font = font(fitText(ctx, tip, b.w - 16 * s, 13, 400, s), 400, s);
      ctx.fillText(tip, app.w / 2, L.note.y);
    } else {
      // 次数用完：距离零点的倒计时。每次绘制都按当前时间算，秒数一变显示就跟着变
      const label = '距离零点 ';
      const clock = clockText(dailyCountdown(now));
      ctx.font = font(13 * s, 400);
      const labelW = ctx.measureText(label).width;
      ctx.font = font(15 * s, 800);
      const clockW = ctx.measureText(clock).width;
      const x0 = app.w / 2 - (labelW + clockW) / 2;
      ctx.textAlign = 'left';
      ctx.fillStyle = C.creamDim;
      ctx.font = font(13 * s, 400);
      ctx.fillText(label, x0, L.note.y);
      ctx.fillStyle = C.brassLight;
      ctx.font = font(15 * s, 800);
      ctx.fillText(clock, x0 + labelW, L.note.y);
    }

    // 今日排行
    const rk = L.rank;
    ctx.textAlign = 'left';
    ctx.fillStyle = C.brassLight;
    ctx.font = font(16 * s, 900);
    ctx.fillText('今日排行', rk.x, rk.y + 12 * s);
    ctx.textAlign = 'right';
    ctx.fillStyle = C.creamDim;
    ctx.font = font(12 * s, 400);
    ctx.fillText('按今天最好波次', rk.x + rk.w, rk.y + 12 * s);
    const ls = L.list;
    if (!app.platform.hasLeaderboard()) {
      // 不在微信里：没有好友数据可读
      woodPanel(ctx, ls.x, ls.y, ls.w, 150 * s, { radius: 14, shadow: false, top: C.panelDark, bottom: C.panelDeep, rim: C.panelEdge, rimBottom: C.panelEdge });
      medallion(ctx, app.w / 2, ls.y + 52 * s, 28 * s, C.brass);
      drawIcon(ctx, 'trophy', app.w / 2, ls.y + 52 * s, 14 * s);
      ctx.textAlign = 'center';
      ctx.fillStyle = C.cream;
      const tip = '在微信里打开，可以查看今日好友排行';
      ctx.font = font(fitText(ctx, tip, ls.w - 30 * s, 15, 700, s), 700, s);
      ctx.fillText(tip, app.w / 2, ls.y + 98 * s);
      ctx.fillStyle = C.creamDim;
      ctx.font = font(12 * s, 400);
      ctx.fillText('成绩越好，名次越高', app.w / 2, ls.y + 124 * s);
    } else {
      const sh = this.shared;
      // 共享画布要等开放数据域异步读取、绘制完成之后才有尺寸
      if (!sh || !sh.width || !sh.height) {
        ctx.textAlign = 'center';
        ctx.fillStyle = C.creamDim;
        ctx.font = font(14 * s, 700);
        ctx.fillText('正在读取好友排行…', app.w / 2, ls.y + 60 * s);
      } else {
        // 共享画布是整块窗口大小、按像素比放大的位图：等比贴到排行区域里，超出的部分裁掉
        const k = app.w / sh.width;
        const srcH = Math.min(sh.height, ls.h / k);
        ctx.drawImage(sh, 0, 0, sh.width, srcH, ls.x, ls.y, ls.w, srcH * k);
      }
    }

    ctx.restore();
    this.frame.endClip(ctx);
    drawToast(ctx, app, this);
  }
}

exports.Daily = Daily;
};

// ---- src/scenes/modes.js ----
__modules[41] = function(exports) {
// 特色玩法页：首领讨伐（Boss Rush）与淘金狂潮（限时刷金）。

const { C, font, scaleOf } = __require(16);
const { woodPanel, brassButton, woodButton, roundRect, medallion, wrapText, drawLines, fitText } = __require(19);
const { drawIcon } = __require(20);
const { PageFrame, showToast, updateToast, drawToast } = __require(33);
const { SPECIAL_MODES, BOSS_DEFS } = __require(7);

const MODE_LIST = ['bossrush', 'goldrush'];

class Modes {
  constructor() {
    this.frame = new PageFrame('特色玩法');
    this.press = null;
    this.toast = null;
    this.t = 0;
  }

  enter() {
    this.press = null;
    this.toast = null;
    this.t = 0;
    this.frame.scroll = 0;
  }

  update(dt) {
    this.t += dt;
    updateToast(this, dt);
  }

  layout(app) {
    const b = this.frame.body(app);
    const s = scaleOf(app.w, app.h);
    const cardH = 224 * s, gap = 16 * s;
    const cards = MODE_LIST.map((id, i) => {
      const def = SPECIAL_MODES[id];
      const y = b.y + i * (cardH + gap) - this.frame.scroll;
      const bw = b.w - 36 * s, bh = 46 * s;
      const hasAd = app.platform.hasRewardedAd();
      const left = app.meta.modeTriesLeft(id, Date.now());
      let startBtn = null, gemBtn = null, adBtn = null;
      if (left > 0) {
        startBtn = { x: b.x + 18 * s, y: y + cardH - 60 * s, w: bw, h: bh };
      } else if (hasAd) {
        const hw = (bw - 10 * s) / 2;
        gemBtn = { x: b.x + 18 * s, y: y + cardH - 60 * s, w: hw, h: bh };
        adBtn = { x: b.x + 18 * s + hw + 10 * s, y: y + cardH - 60 * s, w: hw, h: bh };
      } else {
        gemBtn = { x: b.x + 18 * s, y: y + cardH - 60 * s, w: bw, h: bh };
      }
      return { id, def, x: b.x, y, w: b.w, h: cardH, startBtn, gemBtn, adBtn };
    });
    return { b, s, cards, total: MODE_LIST.length * (cardH + gap) };
  }

  hit(r, x, y) { return r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h; }

  onPress(x, y) {
    const app = this.app;
    if (this.frame.onDown(app, x, y)) { this.press = 'back'; return; }
    this.press = null;
    const L = this.layout(app);
    for (const c of L.cards) {
      if (this.hit(c.startBtn, x, y)) { this.press = 'start:' + c.id; return; }
      if (this.hit(c.gemBtn, x, y)) { this.press = 'gem:' + c.id; return; }
      if (this.hit(c.adBtn, x, y)) { this.press = 'ad:' + c.id; return; }
    }
  }

  onMove(x, y) { this.frame.onMove(this.app, x, y); }

  onRelease(x, y) {
    const app = this.app;
    const p = this.press;
    this.press = null;
    if (this.frame.onUp() && p === 'back') { app.sound.uiBack(); app.go('home'); return; }
    if (!p || this.frame.moved) return;
    const [act, id] = p.split(':');
    const c = this.layout(app).cards.find(o => o.id === id);
    if (!c) return;
    if (act === 'start' && this.hit(c.startBtn, x, y)) {
      const res = app.meta.startSpecialMode(id, Date.now());
      if (res.ok) {
        app.sound.uiTap();
        app.vibrate('light');
        app.go('play', { mode: id });
      } else {
        app.sound.uiBack();
        showToast(this, '今日免费次数已用完');
      }
    } else if (act === 'gem' && this.hit(c.gemBtn, x, y)) {
      const res = app.meta.buyModeTryWithGems(id, Date.now());
      if (res.ok) { app.sound.coin(); showToast(this, '已购买 +1 挑战次数'); }
      else { app.sound.uiBack(); showToast(this, '钻石不够，需要 ' + c.def.extraGemCost + ' 钻石'); }
    } else if (act === 'ad' && this.hit(c.adBtn, x, y)) {
      app.sound.uiTap();
      app.platform.showRewardedAd().then(ok => {
        if (this.app.currentName !== 'modes') return;
        if (!ok) { showToast(this, '视频未看完，未获次数'); return; }
        app.meta.grantModeTryByAd(id, Date.now());
        app.sound.levelUp();
        showToast(this, '已获得 +1 挑战次数');
      });
    }
  }

  draw(ctx) {
    const app = this.app;
    const L = this.layout(app);
    const { s } = L;
    this.frame.drawTop(ctx, app);
    this.frame.setContentHeight(L.total, app);
    this.frame.beginClip(ctx, app);
    for (const c of L.cards) this.drawCard(ctx, c, app, s);
    this.frame.endClip(ctx);
    drawToast(ctx, app, this);
  }

  drawCard(ctx, c, app, s) {
    const { def, x, y, w, h } = c;
    const st = app.meta.modeState(Date.now());
    const left = app.meta.modeTriesLeft(c.id, Date.now());
    woodPanel(ctx, x, y, w, h, { radius: 16, rivets: true });

    medallion(ctx, x + 42 * s, y + 46 * s, 26 * s, def.color, def.color + '40');
    drawIcon(ctx, c.id === 'bossrush' ? 'trophy' : 'coin', x + 42 * s, y + 46 * s, 15 * s, def.color);

    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = def.color;
    ctx.font = font(21 * s, 900);
    ctx.fillText(def.name, x + 80 * s, y + 34 * s);

    ctx.fillStyle = left > 0 ? '#6fd66b' : '#ff9a8a';
    ctx.font = font(12 * s, 800);
    ctx.textAlign = 'right';
    ctx.fillText('今日次数 ' + left + '/' + (def.freeTries + (st[c.id + 'Bonus'] || 0)), x + w - 18 * s, y + 34 * s);

    ctx.textAlign = 'left';
    ctx.fillStyle = C.creamDim;
    ctx.font = font(12.5 * s, 400);
    const lines = wrapText(ctx, def.desc, w - 98 * s, 2);
    drawLines(ctx, lines, x + 80 * s, y + 54 * s, 17 * s);

    // 纪录与奖励条
    ctx.fillStyle = 'rgba(8,10,32,0.58)';
    roundRect(ctx, x + 18 * s, y + 96 * s, w - 36 * s, 50 * s, 10 * s); ctx.fill();
    ctx.strokeStyle = def.color + '55'; ctx.lineWidth = 1; ctx.stroke();

    const totalB = BOSS_DEFS.length;
    const bestTxt = c.id === 'bossrush'
      ? (st.bossrushCleared ? '最高纪录：已全通 ' + totalB + '/' + totalB + ' 首领' : '最高纪录：击败 ' + (st.bossrushBest || 0) + '/' + totalB + ' 首领')
      : '最高纪录：单局 +' + (st.goldrushBest || 0) + ' 金币';
    const rewardTxt = c.id === 'bossrush'
      ? '奖励：每首领 +' + def.bossCoins + '金 +' + def.bossGems + '钻 · 全通 +' + def.clearCoins + '金 +' + def.clearGems + '钻'
      : '规则：不扣血纯刷金 · 单局金币与天赋加成叠加';
    ctx.fillStyle = C.cream;
    ctx.font = font(fitText(ctx, bestTxt, w - 54 * s, 12.5, 800, s), 800, s);
    ctx.fillText(bestTxt, x + 28 * s, y + 112 * s);
    ctx.fillStyle = '#ffe27a';
    ctx.font = font(fitText(ctx, rewardTxt, w - 54 * s, 11, 600, s), 600, s);
    ctx.fillText(rewardTxt, x + 28 * s, y + 132 * s);

    if (c.startBtn) {
      brassButton(ctx, c.startBtn.x, c.startBtn.y, c.startBtn.w, c.startBtn.h, '开始' + def.name, this.press === 'start:' + c.id ? 1 : 0, { size: 17 * s });
    }
    if (c.gemBtn) {
      woodButton(ctx, c.gemBtn.x, c.gemBtn.y, c.gemBtn.w, c.gemBtn.h, def.extraGemCost + '钻 +1次', this.press === 'gem:' + c.id ? 1 : 0, { size: 14 * s });
    }
    if (c.adBtn) {
      brassButton(ctx, c.adBtn.x, c.adBtn.y, c.adBtn.w, c.adBtn.h, '看视频 +1次', this.press === 'ad:' + c.id ? 1 : 0, { size: 14 * s });
    }
  }
}

exports.Modes = Modes;
};

// ---- src/scenes/camp.js ----
__modules[42] = function(exports) {
// 营地巡逻页：实时演示自动巡逻的挂机小剧场 + 待领金币/钻石/荒原补给箱 + 快速巡逻 + 3 项营地建筑升级。

const { C, font, scaleOf } = __require(16);
const { woodPanel, brassButton, woodButton, roundRect, progressBar, medallion, fitText } = __require(19);
const { drawIcon, drawCustomHammerIcon } = __require(20);
const { PageFrame, showToast, updateToast, drawToast } = __require(33);
const { BALL_BY_ID } = __require(7);
const { CAMP_BUILDINGS, CAMP_MAX_CHESTS, CAMP_QUICK_GEM_COST, campCost, campPending, claimCamp, claimCampAirdrop, quickPatrol, upgradeCamp } = __require(23);

function fmtDur(sec) {
  const t = Math.max(0, Math.floor(sec));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  const p = n => String(n).padStart(2, '0');
  return h > 0 ? (h + 'h ' + p(m) + 'm') : (p(m) + ':' + p(s));
}

class Camp {
  constructor() {
    this.frame = new PageFrame('营地巡逻');
    this.press = null;
    this.toast = null;
    this.t = 0;
    this.simCoins = [];
    this.simSparks = [];
    this.simZombie = { a: 0, hp: 1, flash: 0 };
    this.pulse = {};
  }

  enter() {
    this.press = null;
    this.toast = null;
    this.t = 0;
    this.frame.scroll = 0;
    this.simCoins = [];
    this.simSparks = [];
  }

  update(dt) {
    this.t += dt;
    updateToast(this, dt);
    for (const k in this.pulse) { this.pulse[k] += dt * 3; if (this.pulse[k] >= 1) delete this.pulse[k]; }
    // 微型挂机演出：链锤自动旋转，周期性敲飞僵尸并弹出金币飞向宝箱
    const prevHit = Math.floor((this.t - dt) / 1.15);
    const curHit = Math.floor(this.t / 1.15);
    if (curHit > prevHit) {
      this.simZombie.flash = 0.22;
      this.simZombie.a = (curHit * 2.1) % (Math.PI * 2);
      if (this.simCoins.length < 8) {
        this.simCoins.push({ t: 0, x0: (Math.cos(this.simZombie.a) * 0.6), y0: (Math.sin(this.simZombie.a) * 0.5) });
      }
      for (let i = 0; i < 6; i++) {
        this.simSparks.push({ t: 0, a: i * 1.04 + this.t, rx: Math.cos(this.simZombie.a) * 0.6, ry: Math.sin(this.simZombie.a) * 0.5 });
      }
    }
    if (this.simZombie.flash > 0) this.simZombie.flash = Math.max(0, this.simZombie.flash - dt);
    for (let i = this.simCoins.length - 1; i >= 0; i--) {
      this.simCoins[i].t += dt;
      if (this.simCoins[i].t > 1.0) this.simCoins.splice(i, 1);
    }
    for (let i = this.simSparks.length - 1; i >= 0; i--) {
      this.simSparks[i].t += dt;
      if (this.simSparks[i].t > 0.45) this.simSparks.splice(i, 1);
    }
  }

  layout(app) {
    const b = this.frame.body(app);
    const s = scaleOf(app.w, app.h);
    const preview = { x: b.x, y: b.y - this.frame.scroll, w: b.w, h: 118 * s };
    const reward = { x: b.x, y: preview.y + preview.h + 8 * s, w: b.w, h: 168 * s };
    const hasAd = app.platform.hasRewardedAd();
    const pend = campPending(app.save, Date.now());
    const innerW = b.w - 28 * s;
    const bx = b.x + 14 * s;
    const row1Y = reward.y + 84 * s, rowH = 36 * s;
    let claimBtn, doubleBtn = null;
    if (hasAd && pend.coins > 0) {
      const hw = (innerW - 8 * s) / 2;
      claimBtn = { x: bx, y: row1Y, w: hw, h: rowH };
      doubleBtn = { x: bx + hw + 8 * s, y: row1Y, w: hw, h: rowH };
    } else {
      claimBtn = { x: bx, y: row1Y, w: innerW, h: rowH };
    }
    const row2Y = row1Y + rowH + 7 * s, row2H = 32 * s;
    const quickBtn = { x: bx, y: row2Y, w: innerW, h: row2H };

    const cardH = 74 * s, cardGap = 8 * s;
    const cardsY = reward.y + reward.h + 10 * s;
    const cards = CAMP_BUILDINGS.map((def, i) => {
      const y = cardsY + i * (cardH + cardGap);
      return { def, x: b.x, y, w: b.w, h: cardH, btn: { x: b.x + b.w - 102 * s, y: y + 17 * s, w: 90 * s, h: 40 * s } };
    });
    const airdropBtn = { x: preview.x + preview.w - 80 * s, y: preview.y + preview.h - 30 * s, w: 68 * s, h: 24 * s };
    const airdropAdBtn = hasAd ? { x: airdropBtn.x - 74 * s, y: airdropBtn.y, w: 68 * s, h: 24 * s } : null;
    const total = (cardsY + CAMP_BUILDINGS.length * (cardH + cardGap)) - (b.y - this.frame.scroll) + 8 * s;
    return { b, s, preview, reward, claimBtn, doubleBtn, quickBtn, airdropBtn, airdropAdBtn, cards, total, pend };
  }

  hit(r, x, y) { return r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h; }

  onPress(x, y) {
    const app = this.app;
    if (this.frame.onDown(app, x, y)) { this.press = 'back'; return; }
    this.press = null;
    const L = this.layout(app);
    if (y < L.b.y || y > L.b.y + L.b.h) return;
    if (this.hit(L.claimBtn, x, y)) { this.press = 'claim'; return; }
    if (this.hit(L.doubleBtn, x, y)) { this.press = 'double'; return; }
    if (this.hit(L.quickBtn, x, y)) { this.press = 'quick'; return; }
    if (L.pend.airdropReady && this.hit(L.airdropAdBtn, x, y)) { this.press = 'airdropAd'; return; }
    if (L.pend.airdropReady && this.hit(L.airdropBtn, x, y)) { this.press = 'airdrop'; return; }
    for (const c of L.cards) {
      if (this.hit(c.btn, x, y)) { this.press = 'up:' + c.def.id; return; }
    }
  }

  onMove(x, y) { this.frame.onMove(this.app, x, y); }

  onRelease(x, y) {
    const app = this.app;
    const p = this.press;
    this.press = null;
    if (this.frame.onUp() && p === 'back') { app.sound.uiBack(); app.go('home'); return; }
    if (!p || this.frame.moved) return;
    const L = this.layout(app);
    if (p === 'airdropAd' && this.hit(L.airdropAdBtn, x, y)) {
      app.sound.uiTap();
      app.platform.showRewardedAd().then(ok => {
        if (this.app.currentName !== 'camp') return;
        if (!ok) { showToast(this, '视频未看完，未翻倍'); return; }
        const res = claimCampAirdrop(app.save, Date.now(), 2);
        if (res.ok) {
          app.sound.levelUp(); app.vibrate('heavy');
          showToast(this, '双倍空投！+' + res.coins + '金 +' + res.ore + '矿石');
        }
      });
      return;
    }
    if (p === 'airdrop' && this.hit(L.airdropBtn, x, y)) {
      const res = claimCampAirdrop(app.save, Date.now(), 1);
      if (res.ok) {
        app.sound.levelUp(); app.vibrate('medium');
        showToast(this, '领取荒原空投：+' + res.coins + '金 +' + res.ore + '矿石');
      } else {
        app.sound.uiBack(); showToast(this, '空投冷却中');
      }
      return;
    }
    if (p === 'claim' && this.hit(L.claimBtn, x, y)) {
      const res = claimCamp(app.save, Date.now(), 1);
      if (res.ok) {
        app.sound.coin(); app.vibrate('medium');
        showToast(this, '领取 +' + res.coins + '金' + (res.gems > 0 ? ' +' + res.gems + '钻' : '') + (res.ore > 0 ? ' +' + res.ore + '矿' : '') + (res.tickets > 0 ? ' +' + res.tickets + '券' : ''));
      } else { app.sound.uiBack(); showToast(this, '刚刚收过啦，再挂一会儿吧'); }
      return;
    }
    if (p === 'double' && this.hit(L.doubleBtn, x, y)) {
      app.sound.uiTap();
      app.platform.showRewardedAd().then(ok => {
        if (this.app.currentName !== 'camp') return;
        if (!ok) { showToast(this, '视频未看完，未翻倍'); return; }
        const res = claimCamp(app.save, Date.now(), 2);
        if (res.ok) {
          app.sound.levelUp(); app.vibrate('heavy');
          showToast(this, '双倍领取！+' + res.coins + '金' + (res.gems > 0 ? ' +' + res.gems + '钻' : ''));
        }
      });
      return;
    }
    if (p === 'quick' && this.hit(L.quickBtn, x, y)) {
      const pend = L.pend;
      if (pend.quickFreeLeft > 0) {
        const res = quickPatrol(app.save, 'free', Date.now());
        if (res.ok) { app.sound.coin(); showToast(this, '快速巡逻 +2h：+' + res.coins + '金' + (res.gems > 0 ? ' +' + res.gems + '钻' : '') + (res.ore > 0 ? ' +' + res.ore + '矿' : '')); }
      } else if (pend.quickAdLeft > 0 && app.platform.hasRewardedAd()) {
        app.sound.uiTap();
        app.platform.showRewardedAd().then(ok => {
          if (this.app.currentName !== 'camp') return;
          if (!ok) { showToast(this, '视频未看完，未获得收益'); return; }
          const res = quickPatrol(app.save, 'ad', Date.now());
          if (res.ok) { app.sound.levelUp(); showToast(this, '快速巡逻 +2h：+' + res.coins + '金' + (res.gems > 0 ? ' +' + res.gems + '钻' : '') + (res.ore > 0 ? ' +' + res.ore + '矿' : '')); }
        });
      } else {
        const res = quickPatrol(app.save, 'gem', Date.now());
        if (res.ok) { app.sound.coin(); showToast(this, '快速巡逻 +2h：+' + res.coins + '金' + (res.gems > 0 ? ' +' + res.gems + '钻' : '') + (res.ore > 0 ? ' +' + res.ore + '矿' : '')); }
        else { app.sound.uiBack(); showToast(this, '钻石不够，需要 ' + CAMP_QUICK_GEM_COST + ' 钻石'); }
      }
      return;
    }
    if (p.indexOf('up:') === 0) {
      const id = p.slice(3);
      const card = L.cards.find(o => o.def.id === id);
      if (!card || !this.hit(card.btn, x, y)) return;
      const res = upgradeCamp(app.save, id, Date.now());
      if (res.ok) { app.sound.levelUp(); app.vibrate('medium'); this.pulse[id] = 0; showToast(this, card.def.name + ' 升至 Lv.' + res.level + '！'); }
      else if (res.reason === 'poor') { app.sound.uiBack(); showToast(this, '金币不够，还差 ' + (res.cost - app.save.data.coins)); }
      else if (res.reason === 'maxed') { app.sound.uiBack(); showToast(this, card.def.name + ' 已满级'); }
    }
  }

  draw(ctx) {
    const app = this.app;
    const L = this.layout(app);
    this.frame.drawTop(ctx, app);
    this.frame.setContentHeight(L.total, app);
    this.frame.beginClip(ctx, app);
    this.drawPreview(ctx, L, app);
    this.drawRewardCard(ctx, L, app);
    for (const c of L.cards) this.drawBuilding(ctx, c, app, L.s);
    this.frame.endClip(ctx);
    drawToast(ctx, app, this);
  }

  drawPreview(ctx, L, app) {
    const { x, y, w, h } = L.preview;
    const s = L.s;
    const cx = x + w * 0.33, cy = y + 72 * s;
    woodPanel(ctx, x, y, w, h, { radius: 14, top: '#242038', bottom: '#121022' });
    ctx.save();
    roundRect(ctx, x + 2, y + 2, w - 4, h - 4, 12);
    ctx.clip();
    // 营地暖色篝火地光
    const glow = ctx.createRadialGradient(cx, cy, 8 * s, cx, cy, 120 * s);
    glow.addColorStop(0, 'rgba(255,176,82,0.22)');
    glow.addColorStop(0.55, 'rgba(120,76,48,0.10)');
    glow.addColorStop(1, 'rgba(10,12,24,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x, y, w, h);

    // 顶部营地标题与产出速率
    ctx.fillStyle = 'rgba(255,240,200,0.85)';
    ctx.font = font(11 * s, 800);
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText('自动巡逻中 · ' + L.pend.stats.coinsPerHour + ' 金币/时', x + 14 * s, y + 16 * s);
    const gPct = L.pend.stats.garrisonBonusPct || 0;
    ctx.textAlign = 'right';
    ctx.fillStyle = gPct > 0 ? '#ffe27a' : C.creamDim;
    ctx.fillText('驻守 +' + gPct + '% · 矿石 ' + (app.save.data.ore || 0), x + w - 14 * s, y + 16 * s);

    // 自动挥舞链锤（绕脑核旋转）
    const a = this.t * 3.8;
    const r = 32 * s;
    const hx = cx + Math.cos(a) * r, hy = cy + Math.sin(a) * r * 0.58;
    ctx.strokeStyle = 'rgba(255,204,102,0.34)';
    ctx.lineWidth = 6 * s;
    ctx.beginPath(); ctx.ellipse(cx, cy, r, r * 0.58, 0, a - 1.2, a); ctx.stroke();
    ctx.strokeStyle = '#757d8a'; ctx.lineWidth = 2.5 * s;
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(hx, hy); ctx.stroke();

    // 脑核/英雄进化/女性主角贴图
    const skinId = app.save.data.heroSkin && app.save.data.heroSkin !== 'classic' ? app.save.data.heroSkin : '';
    const evolveLv = (app.save.data.talents && app.save.data.talents.evolve) || 0;
    const startStage = Math.min(4, Math.floor(evolveLv / 3));
    const heroImg = app.assets && (skinId ? app.assets.get('hero_' + skinId) : (startStage > 0 ? app.assets.get('hero_' + startStage) : null));
    const brain = heroImg || (app.assets && app.assets.get('brain'));
    if (brain) {
      const maxH = heroImg ? 38 * s : 24 * s;
      const k = maxH / Math.max(brain.width, brain.height);
      const bw = brain.width * k, bh = brain.height * k;
      ctx.drawImage(brain, cx - bw / 2, cy - bh / 2, bw, bh);
    } else {
      ctx.fillStyle = '#ff8fb1';
      ctx.beginPath(); ctx.arc(cx, cy, 11 * s, 0, Math.PI * 2); ctx.fill();
    }
    // 当前装备武器图标（支持飞剑/回旋/星环与链锤贴图）
    const curBall = BALL_BY_ID[app.save.data.ball] || BALL_BY_ID.amber;
    const iconKey = curBall.weaponType && curBall.weaponType !== 'flail' ? ('weapon_' + curBall.id) : ('hammer_' + curBall.id);
    const hImg = app.assets && app.assets.get(iconKey);
    if (hImg) {
      const hs = 20 * s;
      ctx.drawImage(hImg, hx - hs / 2, hy - hs / 2, hs, hs);
    } else if (!drawCustomHammerIcon(ctx, curBall, hx, hy, 10 * s, this.t)) {
      ctx.fillStyle = curBall.core || '#ffb03a';
      ctx.beginPath(); ctx.arc(hx, hy, 7.5 * s, 0, Math.PI * 2); ctx.fill();
    }

    // 周期靠近的僵尸（限制在左侧巡逻区，避免遮挡顶部文字与右侧空投按钮）
    const zx = cx + Math.cos(this.simZombie.a) * 44 * s;
    const zy = cy + Math.sin(this.simZombie.a) * 19 * s;
    const zImg = app.assets && app.assets.get('zombie_basic');
    if (zImg) {
      ctx.save();
      ctx.translate(zx, zy);
      if (this.simZombie.flash > 0) { ctx.scale(1.15, 0.88); }
      const zw = 24 * s, zh = zw * zImg.height / zImg.width;
      ctx.drawImage(zImg, -zw / 2, -zh / 2, zw, zh);
      ctx.restore();
    }

    // 右侧营地宝箱与定时空投按钮（垂直上下分离，避免奖杯与按钮重叠）
    const chestX = L.airdropAdBtn ? (L.airdropAdBtn.x + L.airdropBtn.x + L.airdropBtn.w) / 2 : (L.airdropBtn.x + L.airdropBtn.w / 2);
    const chestY = y + 54 * s;
    ctx.fillStyle = 'rgba(255,214,102,0.18)';
    ctx.beginPath(); ctx.arc(chestX, chestY, 18 * s + Math.sin(this.t * 4) * 2 * s, 0, Math.PI * 2); ctx.fill();
    drawIcon(ctx, 'trophy', chestX, chestY, 12 * s, '#ffe27a');
    if (L.pend.airdropReady) {
      const ab = L.airdropBtn;
      const pulse = Math.sin(this.t * 6) * 1.2 * s;
      brassButton(ctx, ab.x, ab.y + pulse, ab.w, ab.h, '领取空投', this.press === 'airdrop' ? 1 : 0, { size: 10.5 * s, radius: 12 * s });
      if (L.airdropAdBtn) {
        const ad = L.airdropAdBtn;
        brassButton(ctx, ad.x, ad.y + pulse, ad.w, ad.h, '双倍空投', this.press === 'airdropAd' ? 1 : 0, { size: 10 * s, radius: 12 * s, top: '#d4a2ff', bottom: '#7a3fc0', side: '#3d1968', textColor: '#fff' });
      }
    }

    // 飞入宝箱的金币与打击火花
    for (const c of this.simCoins) {
      const k = Math.min(1, c.t);
      const sx = cx + c.x0 * 50 * s, sy = cy + c.y0 * 30 * s;
      const px = sx + (chestX - sx) * k;
      const py = sy + (chestY - sy) * k - Math.sin(k * Math.PI) * 20 * s;
      drawIcon(ctx, 'coin', px, py, 6 * s);
    }
    ctx.fillStyle = '#fff5b8';
    for (const sp of this.simSparks) {
      const k = sp.t / 0.45;
      ctx.globalAlpha = Math.max(0, 1 - k);
      ctx.beginPath();
      ctx.arc(cx + sp.rx * 50 * s + Math.cos(sp.a) * 18 * s * k, cy + sp.ry * 30 * s + Math.sin(sp.a) * 18 * s * k, 2.5 * s * (1 - k), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  drawRewardCard(ctx, L, app) {
    const { x, y, w, h } = L.reward;
    const s = L.s, p = L.pend;
    woodPanel(ctx, x, y, w, h, { radius: 14, rivets: false });

    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = C.brassLight;
    ctx.font = font(13 * s, 900);
    ctx.fillText('当前挂机收益', x + 16 * s, y + 18 * s);
    ctx.textAlign = 'right';
    ctx.fillStyle = p.full ? '#ff9a8a' : C.creamDim;
    ctx.font = font(11 * s, 700);
    ctx.fillText((p.full ? '已满 ' : '') + fmtDur(p.seconds) + ' / ' + p.stats.maxHours + 'h', x + w - 16 * s, y + 18 * s);

    // 三项收益：金币 / 钻石 / 荒原补给箱
    const cols = [
      { icon: 'coin', col: '#ffe27a', val: '+' + p.coins, sub: p.stats.coinsPerHour + '/时' },
      { icon: 'gem', col: '#68d4ff', val: '+' + p.gems, sub: '下次 ' + fmtDur(p.nextGemIn) },
      { icon: 'trophy', col: p.chests > 0 ? '#6fd66b' : '#d0c4ff', val: p.chests + '/' + CAMP_MAX_CHESTS, sub: p.estOre > 0 ? ('含 ~' + p.estOre + ' 矿石') : (p.chests >= CAMP_MAX_CHESTS ? '已满速领' : '下箱 ' + fmtDur(p.nextChestIn)) },
    ];
    cols.forEach((it, i) => {
      const cw = (w - 28 * s) / 3;
      const cx = x + 14 * s + cw * i + cw / 2;
      ctx.fillStyle = 'rgba(8,10,32,0.52)';
      roundRect(ctx, x + 14 * s + cw * i + 3 * s, y + 32 * s, cw - 6 * s, 44 * s, 9 * s); ctx.fill();
      drawIcon(ctx, it.icon, cx - 22 * s, y + 48 * s, 7 * s, it.col);
      ctx.textAlign = 'left';
      ctx.fillStyle = it.col;
      ctx.font = font(fitText(ctx, it.val, cw / 2 + 8 * s, 14, 900, s), 900, s);
      ctx.fillText(it.val, cx - 8 * s, y + 48 * s);
      ctx.textAlign = 'center';
      ctx.fillStyle = C.creamDim;
      ctx.font = font(9.5 * s, 600);
      ctx.fillText(it.sub, cx, y + 66 * s);
    });

    // 领取 / 双倍领取
    brassButton(ctx, L.claimBtn.x, L.claimBtn.y, L.claimBtn.w, L.claimBtn.h, '一键领取', this.press === 'claim' ? 1 : 0, { size: 14.5 * s });
    if (L.doubleBtn) {
      brassButton(ctx, L.doubleBtn.x, L.doubleBtn.y, L.doubleBtn.w, L.doubleBtn.h, '看视频双倍', this.press === 'double' ? 1 : 0, { size: 14 * s, top: '#d4a2ff', bottom: '#7a3fc0', side: '#3d1968', textColor: '#fff' });
    }
    // 快速巡逻 +2h
    const qLabel = p.quickFreeLeft > 0
      ? '快速巡逻 +2h（今日免费 1 次）'
      : (p.quickAdLeft > 0 && app.platform.hasRewardedAd())
        ? '看视频 · 快速巡逻 +2h（剩 ' + p.quickAdLeft + ' 次）'
        : CAMP_QUICK_GEM_COST + ' 钻石 · 快速巡逻 +2h';
    woodButton(ctx, L.quickBtn.x, L.quickBtn.y, L.quickBtn.w, L.quickBtn.h, qLabel, this.press === 'quick' ? 1 : 0, { size: 12.5 * s });
  }

  drawBuilding(ctx, c, app, s) {
    const { def, x, y, w, h, btn } = c;
    const lv = (app.save.data.camp && app.save.data.camp[def.id]) || 0;
    const maxed = lv >= def.max;
    const cost = campCost(def.id, lv);
    const afford = app.save.data.coins >= cost;
    const k = this.pulse[def.id] == null ? 1 : 1 + 0.08 * Math.sin(this.pulse[def.id] * Math.PI);

    woodPanel(ctx, x, y, w, h, { radius: 12, shadow: false });
    ctx.save();
    ctx.translate(x + 34 * s, y + h / 2);
    ctx.scale(k, k);
    medallion(ctx, 0, 0, 21 * s, def.color, def.color + '40');
    drawIcon(ctx, def.icon, 0, 0, 12 * s, def.color);
    ctx.restore();

    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = C.cream;
    ctx.font = font(15 * s, 900);
    ctx.fillText(def.name + '  Lv.' + lv + '/' + def.max, x + 64 * s, y + 23 * s);

    const n = lv || 1;
    const desc = (lv === 0 ? '每级：' : '当前：') + (
      def.id === 'forge' ? ('上限 +' + n + 'h · 钻石提速 +' + (def.per * n) + '%')
      : def.id === 'depot' ? ('宝箱加速 +' + (10 * n) + '% · 开箱收益 +' + (def.per * n) + '%')
      : def.desc.replace('{v}', String(def.per * n))
    );
    ctx.fillStyle = C.creamDim;
    ctx.font = font(fitText(ctx, desc, w - 178 * s, 11, 500, s), 500, s);
    ctx.fillText(desc, x + 64 * s, y + 43 * s);
    progressBar(ctx, x + 64 * s, y + h - 14 * s, w - 178 * s, 5 * s, lv / def.max, def.color);

    if (maxed) {
      ctx.fillStyle = 'rgba(6,8,26,0.55)';
      roundRect(ctx, btn.x, btn.y, btn.w, btn.h, 9 * s); ctx.fill();
      ctx.fillStyle = '#ffe27a'; ctx.font = font(12.5 * s, 800); ctx.textAlign = 'center';
      ctx.fillText('已满级', btn.x + btn.w / 2, btn.y + btn.h / 2 + 1);
    } else {
      const btnOpts = afford ? { textColor: C.ink } : { top: '#3c4370', bottom: '#222748', side: '#13162e' };
      brassButton(ctx, btn.x, btn.y, btn.w, btn.h, null, this.press === 'up:' + def.id ? 1 : 0, btnOpts);
      drawIcon(ctx, 'coin', btn.x + 19 * s, btn.y + btn.h / 2 - (this.press === 'up:' + def.id ? 2 : 0), 7 * s);
      ctx.fillStyle = afford ? C.ink : 'rgba(217,195,155,0.62)';
      ctx.font = font(12 * s, 900); ctx.textAlign = 'left';
      ctx.fillText(cost >= 10000 ? (cost / 1000).toFixed(1) + 'k' : String(cost), btn.x + 30 * s, btn.y + btn.h / 2 + 1 - (this.press === 'up:' + def.id ? 2 : 0));
    }
  }
}

exports.Camp = Camp;
};

// ---- src/scenes/codex.js ----
__modules[43] = function(exports) {
// 末日图鉴页：展示已遭遇的僵尸 / 首领 / 强化，首次收录可领取 +5 钻石。

const { C, font, scaleOf } = __require(16);
const { woodPanel, brassButton, roundRect, fitText, wrapText, drawLines } = __require(19);
const { drawIcon, drawRelicIcon } = __require(20);
const { drawSprite } = __require(21);
const { PageFrame, showToast, updateToast, drawToast } = __require(33);
const { CODEX_TABS, CODEX_REWARD_GEMS, codexList, codexSummary, claimCodex, claimAllCodex } = __require(24);

class Codex {
  constructor() {
    this.frame = new PageFrame('末日图鉴');
    this.tab = 'zombies';
    this.press = null;
    this.toast = null;
  }

  enter() {
    this.press = null;
    this.toast = null;
    this.frame.scroll = 0;
  }

  update(dt) { updateToast(this, dt); }

  layout(app) {
    const b = this.frame.body(app);
    const s = scaleOf(app.w, app.h);
    const head = { x: b.x, y: b.y, w: b.w, h: 40 * s };
    const claimAllBtn = { x: b.x + b.w - 104 * s, y: b.y + 6 * s, w: 94 * s, h: 28 * s };
    const tGap = 6 * s, tW = (b.w - tGap * 2) / 3;
    const tabs = CODEX_TABS.map((t, i) => ({ ...t, x: b.x + i * (tW + tGap), y: b.y + 46 * s, w: tW, h: 30 * s }));
    const listY = b.y + 84 * s;
    const items = codexList(app.save.data, this.tab);
    const gap = 8 * s, cw = (b.w - gap) / 2, ch = 78 * s;
    const cards = items.map((e, i) => ({
      entry: e,
      x: b.x + (i % 2) * (cw + gap),
      y: listY + Math.floor(i / 2) * (ch + gap) - this.frame.scroll,
      w: cw, h: ch,
    }));
    const rows = Math.ceil(items.length / 2);
    const total = rows * (ch + gap) + 12 * s;
    return { b, s, head, claimAllBtn, tabs, listY, cards, total };
  }

  hit(r, x, y) { return r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h; }

  onPress(x, y) {
    const app = this.app;
    if (this.frame.onDown(app, x, y)) { this.press = 'back'; return; }
    this.press = null;
    const L = this.layout(app);
    if (this.hit(L.claimAllBtn, x, y)) { this.press = 'claimAll'; return; }
    for (const t of L.tabs) if (this.hit(t, x, y)) { this.press = 'tab:' + t.id; return; }
    if (y >= L.listY && y <= L.b.y + L.b.h) {
      for (const c of L.cards) if (this.hit(c, x, y)) { this.press = 'card:' + c.entry.key; return; }
    }
  }

  onMove(x, y) { this.frame.onMove(this.app, x, y); }

  onRelease(x, y) {
    const app = this.app;
    const p = this.press;
    this.press = null;
    if (this.frame.onUp() && p === 'back') { app.sound.uiBack(); app.go('home'); return; }
    if (!p || this.frame.moved) return;
    const L = this.layout(app);
    if (p === 'claimAll' && this.hit(L.claimAllBtn, x, y)) {
      const res = claimAllCodex(app.save);
      if (res.ok) { app.sound.levelUp(); app.vibrate('medium'); showToast(this, '领取 ' + res.count + ' 项图鉴，+' + res.gems + ' 钻石！'); }
      else { app.sound.uiBack(); showToast(this, '暂无可领取的图鉴奖励'); }
      return;
    }
    if (p.indexOf('tab:') === 0) {
      const id = p.slice(4);
      const t = L.tabs.find(o => o.id === id);
      if (t && this.hit(t, x, y)) { this.tab = id; this.frame.scroll = 0; app.sound.uiTap(); }
      return;
    }
    if (p.indexOf('card:') === 0) {
      const key = p.slice(5);
      const c = L.cards.find(o => o.entry.key === key);
      if (!c || !this.hit(c, x, y)) return;
      const res = claimCodex(app.save, key);
      if (res.ok) { app.sound.coin(); app.vibrate('light'); showToast(this, '收录「' + c.entry.name + '」+' + res.gems + ' 钻！'); }
      else if (res.reason === 'locked') { app.sound.uiBack(); showToast(this, '在对局中遭遇或选择后解锁'); }
      else { app.sound.uiBack(); showToast(this, '已领取奖励'); }
    }
  }

  draw(ctx) {
    const app = this.app;
    const L = this.layout(app);
    const { s } = L;
    const sum = codexSummary(app.save.data);
    this.frame.drawTop(ctx, app);
    // 顶部汇总条
    woodPanel(ctx, L.head.x, L.head.y, L.head.w, L.head.h, { radius: 11, shadow: false });
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = C.brassLight; ctx.font = font(12.5 * s, 900);
    ctx.fillText('已收录 ' + sum.seen + ' / ' + sum.total, L.head.x + 14 * s, L.head.y + 14 * s);
    ctx.fillStyle = C.creamDim; ctx.font = font(10 * s, 500);
    ctx.fillText('每项首次解锁领 +' + CODEX_REWARD_GEMS + ' 钻石', L.head.x + 14 * s, L.head.y + 29 * s);
    if (sum.unclaimed > 0) {
      brassButton(ctx, L.claimAllBtn.x, L.claimAllBtn.y, L.claimAllBtn.w, L.claimAllBtn.h, '一键领(' + sum.unclaimed + ')', this.press === 'claimAll' ? 1 : 0, { size: 11 * s, radius: 14 * s });
    } else {
      ctx.fillStyle = 'rgba(8,10,32,0.55)';
      roundRect(ctx, L.claimAllBtn.x, L.claimAllBtn.y, L.claimAllBtn.w, L.claimAllBtn.h, 14 * s); ctx.fill();
      ctx.fillStyle = C.creamDim; ctx.font = font(11 * s, 700); ctx.textAlign = 'center';
      ctx.fillText('暂无待领', L.claimAllBtn.x + L.claimAllBtn.w / 2, L.claimAllBtn.y + L.claimAllBtn.h / 2 + 0.5);
    }

    // 页签
    for (const t of L.tabs) {
      const active = this.tab === t.id;
      ctx.fillStyle = active ? t.color + '2e' : 'rgba(10,14,40,0.75)';
      roundRect(ctx, t.x, t.y, t.w, t.h, 9 * s); ctx.fill();
      ctx.strokeStyle = active ? t.color : 'rgba(201,150,46,0.35)'; ctx.lineWidth = active ? 1.6 : 1; ctx.stroke();
      ctx.fillStyle = active ? t.color : C.creamDim;
      ctx.font = font(12.5 * s, active ? 900 : 700);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(t.name, t.x + t.w / 2, t.y + t.h / 2 + 0.5);
    }

    // 列表裁切区（保留顶部与页签固定）
    const listH = Math.max(80, L.b.y + L.b.h - L.listY);
    this.frame.maxScroll = Math.max(0, L.total - listH);
    this.frame.scroll = Math.min(this.frame.scroll, this.frame.maxScroll);
    ctx.save();
    ctx.beginPath(); ctx.rect(L.b.x - 4, L.listY - 2, L.b.w + 8, listH + 4); ctx.clip();
    for (const c of L.cards) this.drawCard(ctx, c, s);
    ctx.restore();
    drawToast(ctx, app, this);
  }

  drawCard(ctx, c, s) {
    const app = this.app;
    const { entry: e, x, y, w, h } = c;
    woodPanel(ctx, x, y, w, h, {
      radius: 12, shadow: false,
      top: e.ready ? '#4a3d1c' : e.seen ? '#262d68' : '#141734',
      bottom: e.ready ? '#261e0c' : '#0f1330',
      rim: e.ready ? '#ffe27a' : e.seen ? e.color + '88' : 'rgba(120,125,160,0.28)',
    });
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    if (!e.seen) {
      drawIcon(ctx, 'lock', x + 22 * s, y + h / 2, 10 * s, 'rgba(170,175,200,0.55)');
      ctx.fillStyle = 'rgba(170,175,200,0.58)'; ctx.font = font(13 * s, 800);
      ctx.fillText('???', x + 40 * s, y + h / 2 - 6 * s);
      ctx.font = font(10 * s, 500);
      ctx.fillText('未遭遇', x + 40 * s, y + h / 2 + 12 * s);
      return;
    }
    // 左侧缩略图 / 图标槽
    const ix = x + 25 * s, iy = y + h / 2;
    ctx.fillStyle = 'rgba(8,10,32,0.72)';
    ctx.beginPath(); ctx.arc(ix, iy, 17 * s, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = e.color + '99'; ctx.lineWidth = 1.2; ctx.stroke();
    if (e.tab === 'relics') {
      drawRelicIcon(ctx, e.id, ix, iy, 10.5 * s, e.color);
    } else if (e.tab === 'bosses') {
      const bMap = { tyrant: 'zombie_king', lich: 'boss_lich', matriarch: 'boss_matriarch', lord: 'boss_lord', frost: 'boss_frost', mecha: 'boss_mecha' };
      const bk = bMap[e.id] || 'zombie_king';
      if (!drawSprite(ctx, app.assets, bk, ix, iy, 29 * s)) drawIcon(ctx, 'trophy', ix, iy, 10 * s, e.color);
    } else {
      const zMap = {
        basic: 'zombie_basic', pot: 'zombie_pot', gold: 'zombie_bag', split: 'zombie_twin', dash: 'zombie_runner',
        bomber: 'zombie_bomber', shielder: 'zombie_shielder', healer: 'zombie_healer', spitter: 'zombie_spitter',
        jumper: 'zombie_jumper', ghost: 'zombie_ghost',
        e_shield: 'zombie_shielder', e_healer: 'zombie_healer', e_bomber: 'zombie_bomber',
      };
      const sk = zMap[e.id];
      if (!sk || !drawSprite(ctx, app.assets, sk, ix, iy, 28 * s)) {
        const ico = e.id === 'bomber' ? 'bolt' : e.id === 'healer' ? 'heart' : e.id.indexOf('e_') === 0 ? 'trophy' : 'star';
        drawIcon(ctx, ico, ix, iy, 9.5 * s, e.color);
      }
    }
    const tx = x + 49 * s;
    const textW = Math.max(40 * s, w - 58 * s);
    ctx.fillStyle = e.color; ctx.font = font(fitText(ctx, e.name, w - (e.ready ? 96 : 72) * s, 12.5, 900, s), 900, s);
    ctx.fillText(e.name, tx, y + 20 * s);
    ctx.fillStyle = C.creamDim; ctx.font = font(9.5 * s, 400);
    const lines = wrapText(ctx, e.desc, textW, 2);
    drawLines(ctx, lines, tx, y + 40 * s, 13 * s, 'left');
    if (e.ready) {
      ctx.fillStyle = '#ffe27a';
      roundRect(ctx, x + w - 42 * s, y + 9 * s, 35 * s, 17 * s, 8.5 * s); ctx.fill();
      ctx.fillStyle = '#2a1804'; ctx.font = font(9 * s, 900); ctx.textAlign = 'center';
      ctx.fillText('+' + CODEX_REWARD_GEMS + '钻', x + w - 24.5 * s, y + 18 * s);
    } else {
      drawIcon(ctx, 'check', x + w - 16 * s, y + 18 * s, 6.5 * s, C.hpGreen);
    }
  }
}

exports.Codex = Codex;
};

// ---- src/core/platform.js ----
__modules[44] = function(exports) {
// 平台适配层：微信小游戏与浏览器共用同一套游戏代码。
// 只暴露游戏用得到的能力；任何一项在缺失时都必须安全降级，不能抛错。

const CLOUD_SAVE_KEY = 'marble_realm_save_v1';

function createPlatform() {
  const isWechat = typeof wx !== 'undefined' && typeof wx.createCanvas === 'function';
  let canvas = null;
  let pointerHandlers = null;
  const hiddenHandlers = [];
  const shownHandlers = [];
  let hideBound = false;
  let showBound = false;
  let rewardedAd = null;
  let rewardedAdUnit = '';
  let rewardedPending = null;
  let interstitial = null;
  let interstitialUnit = '';
  let interstitialUnitOf = '';
  let interstitialPending = null;
  let interstitialReadyAt = 0;
  let lastRewardedAt = 0;   // 最近一次看完激励视频的时间，用来避免紧接着再弹插屏

  function safe(fn, fallback) {
    try { return fn(); } catch (e) { return fallback; }
  }

  // 结算当前这次激励视频。关闭事件与出错事件可能先后到达，只认第一个。
  function finishAd(ok) {
    const done = rewardedPending;
    rewardedPending = null;
    // 记录看完的时间：插屏广告据此避免紧跟在激励视频后面
    if (ok) lastRewardedAt = Date.now();
    if (done) done(ok);
  }

  // 网页版画布的逻辑尺寸（游戏排版用的坐标）：页面脚本写在 data-logical-w / data-logical-h 上；
  // 页面没有给（调试页）就等于显示尺寸。宽窗口里画布保持手机比例并被 CSS 放大，所以显示尺寸和逻辑尺寸不一样。
  function logicalSize(rect) {
    const r = rect || canvas.getBoundingClientRect();
    const w = parseFloat(canvas.dataset ? canvas.dataset.logicalW : '') || r.width;
    const h = parseFloat(canvas.dataset ? canvas.dataset.logicalH : '') || r.height;
    return { w, h };
  }

  // 指针事件的位置换算成逻辑坐标：画布被放大或缩小后，浏览器给的还是显示坐标
  function browserPoint(e) {
    const rect = canvas.getBoundingClientRect();
    const l = logicalSize(rect);
    const kx = rect.width > 0 ? l.w / rect.width : 1, ky = rect.height > 0 ? l.h / rect.height : 1;
    return { x: (e.clientX - rect.left) * kx, y: (e.clientY - rect.top) * ky };
  }

  function mountPointer() {
    if (isWechat) {
      wx.onTouchStart(e => { const p = e.touches[0]; if (p) pointerHandlers.down(p.clientX, p.clientY); });
      wx.onTouchMove(e => { const p = e.touches[0]; if (p) pointerHandlers.move(p.clientX, p.clientY); });
      wx.onTouchEnd(e => { const p = e.changedTouches[0]; if (p) pointerHandlers.up(p.clientX, p.clientY); });
      wx.onTouchCancel(() => pointerHandlers.cancel());
      return;
    }
    canvas.addEventListener('pointerdown', e => {
      e.preventDefault();
      try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* 部分浏览器不支持 */ }
      const r = browserPoint(e);
      pointerHandlers.down(r.x, r.y);
    });
    canvas.addEventListener('pointermove', e => {
      const r = browserPoint(e);
      pointerHandlers.move(r.x, r.y);
    });
    const finish = e => { const r = browserPoint(e); pointerHandlers.up(r.x, r.y); };
    canvas.addEventListener('pointerup', finish);
    canvas.addEventListener('pointercancel', () => pointerHandlers.cancel());
    canvas.addEventListener('wheel', e => {
      if (!pointerHandlers || typeof pointerHandlers.wheel !== 'function') return;
      e.preventDefault();
      pointerHandlers.wheel(e.deltaY || 0);
    }, { passive: false });
  }

  function parseQuery(search) {
    const out = {};
    String(search || '').replace(/^\?/, '').split('&').forEach(pair => {
      if (!pair) return;
      const i = pair.indexOf('=');
      const k = i < 0 ? pair : pair.slice(0, i);
      const v = i < 0 ? '' : pair.slice(i + 1);
      out[decodeURIComponent(k)] = decodeURIComponent(v);
    });
    return out;
  }

  return {
    isWechat,
    createCanvas() {
      canvas = isWechat ? wx.createCanvas() : document.getElementById('game');
      return canvas;
    },
    getCanvas() { return canvas; },
    getSize() {
      if (isWechat) {
        const info = typeof wx.getWindowInfo === 'function' ? wx.getWindowInfo() : wx.getSystemInfoSync();
        let safeTop = info.safeArea ? info.safeArea.top : 0;
        let safeBottom = info.safeArea ? Math.max(0, info.windowHeight - info.safeArea.bottom) : 0;
        let capsuleRight = 0;
        safe(() => {
          const c = wx.getMenuButtonBoundingClientRect();
          if (c && c.bottom > 0) safeTop = Math.max(safeTop, c.bottom + 8);
          if (c && c.width > 0) capsuleRight = info.windowWidth - c.left + 8;
        });
        return { width: info.windowWidth, height: info.windowHeight, dpr: Math.min(info.pixelRatio || 1, 3), safeTop, safeBottom, capsuleRight };
      }
      // 网页版：画布显示出来的 CSS 尺寸（宽窗口里画布保持手机比例、居中）；逻辑尺寸由页面脚本写在 data-logical-w / data-logical-h 上。
      // 页面没有给出逻辑尺寸时（调试页），就按显示尺寸算。安全区取自页面的 env(safe-area-inset-*)（刘海、底部横条）
      const rect = canvas.getBoundingClientRect();
      const l = logicalSize(rect);
      const logicalW = l.w, logicalH = l.h;
      const css = (name, fallback) => {
        try {
          const v = parseFloat(getComputedStyle(canvas).getPropertyValue(name));
          return Number.isFinite(v) ? v : fallback;
        } catch (e) { return fallback; }
      };
      return {
        width: logicalW, height: logicalH,
        // 逻辑尺寸比显示尺寸小多少倍，像素比就补多少倍：宽窗口里画布被 CSS 放大 2 倍，位图也按 2 倍渲染，文字不糊。
        // 位图尺寸取整，所以画布比逻辑尺寸大出不到 1 像素；ctx 多缩放一点点把这部分裁掉，布局不会被撑开
        dpr: Math.min((window.devicePixelRatio || 1) * (rect.width > 0 ? rect.width / logicalW : 1), 3),
        safeTop: css('--safe-top', 0), safeBottom: css('--safe-bottom', 0), capsuleRight: 0,
      };
    },
    // 加载图片素材用。浏览器里是 Image，微信里是 wx.createImage()；都没有时返回 null，画面退回程序化画法。
    createImage() {
      if (isWechat) return safe(() => (typeof wx.createImage === 'function' ? wx.createImage() : null), null);
      return typeof Image === 'function' ? new Image() : null;
    },
    // 另开一块画布（给贴图做缓存用），不占用主画布；不支持时返回 null
    createOffscreen(width, height) {
      const make = () => {
        const c = isWechat ? wx.createCanvas() : document.createElement('canvas');
        c.width = width; c.height = height;
        return c;
      };
      return safe(make, null);
    },
    // 素材目录相对页面的位置：微信里相对小游戏根目录，浏览器调试页在 web/ 下面
    assetBase() {
      if (isWechat) return 'assets/';
      return typeof location !== 'undefined' && /\/web\//.test(location.pathname) ? '../assets/' : 'assets/';
    },
    audioContext() {
      if (isWechat) {
        return safe(() => (typeof wx.createWebAudioContext === 'function' ? wx.createWebAudioContext() : null), null);
      }
      const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
      return AC ? new AC() : null;
      // 注意：浏览器在用户手势之前创建的 AudioContext 处于 suspended，unlock() 会负责 resume
    },
    read(key, fallback) {
      return safe(() => {
        if (isWechat) {
          const v = wx.getStorageSync(key);
          return v === '' || v === undefined || v === null ? fallback : v;
        }
        const raw = localStorage.getItem(key);
        return raw === null ? fallback : JSON.parse(raw);
      }, fallback);
    },
    write(key, value, opts) {
      safe(() => {
        if (isWechat) wx.setStorageSync(key, value);
        else localStorage.setItem(key, JSON.stringify(value));
      });
      // 网页版：存档写进 localStorage 后通知云存档引导脚本（web/cloud.js）防抖推送。
      // 微信里没有这个全局函数，开发页里也没有定义，判断一下就好。
      if (!isWechat && key === CLOUD_SAVE_KEY && typeof window !== 'undefined' && typeof window.__zfCloudPush === 'function') {
        safe(() => window.__zfCloudPush(opts));
      }
    },
    remove(key) {
      safe(() => {
        if (isWechat) wx.removeStorageSync(key);
        else localStorage.removeItem(key);
      });
    },
    requestFrame(cb) {
      if (typeof requestAnimationFrame === 'function') return requestAnimationFrame(cb);
      return setTimeout(() => cb(Date.now()), 16);
    },
    onPointer(handlers) {
      pointerHandlers = handlers;
      mountPointer();
    },
    // 系统的切后台 / 回前台事件只挂一次监听，之后只增删处理函数。返回取消函数。
    onHide(fn) {
      hiddenHandlers.push(fn);
      if (isWechat) {
        if (!hideBound) { hideBound = true; wx.onHide(() => hiddenHandlers.slice().forEach(h => h())); }
      } else if (!hideBound) {
        hideBound = true;
        document.addEventListener('visibilitychange', () => { if (document.hidden) hiddenHandlers.slice().forEach(h => h()); });
      }
      return () => { const i = hiddenHandlers.indexOf(fn); if (i >= 0) hiddenHandlers.splice(i, 1); };
    },
    onShow(fn) {
      shownHandlers.push(fn);
      if (isWechat) {
        // 微信回到前台时会带上这次的启动参数（从分享卡片点进来时里面有分享者的 query）
        if (!showBound) { showBound = true; wx.onShow(res => shownHandlers.slice().forEach(h => h(res))); }
      } else if (!showBound) {
        showBound = true;
        document.addEventListener('visibilitychange', () => { if (!document.hidden) shownHandlers.slice().forEach(h => h(null)); });
      }
      return () => { const i = shownHandlers.indexOf(fn); if (i >= 0) shownHandlers.splice(i, 1); };
    },
    onResize(fn) {
      if (isWechat) safe(() => wx.onWindowResize && wx.onWindowResize(fn));
      else window.addEventListener('resize', fn);
    },
    now() { return Date.now(); },
    vibrate(strength) {
      if (!isWechat) {
        // 网页版：安卓 Chrome 支持 navigator.vibrate；iPhone 的 Safari 不支持，点了只是没反应
        safe(() => {
          if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(strength === 'heavy' ? 60 : 20);
        });
        return;
      }
      safe(() => {
        if (strength === 'heavy' && wx.vibrateLong) wx.vibrateLong();
        else if (wx.vibrateShort) wx.vibrateShort({ type: strength === 'light' ? 'light' : 'medium' });
      });
    },
    toast(msg, duration) {
      if (!isWechat) return;
      safe(() => wx.showToast({ title: String(msg), icon: 'none', duration: duration || 1500 }));
    },
    confirm(title, content) {
      if (!isWechat) return Promise.resolve(false);
      if (typeof wx.showModal !== 'function') return Promise.resolve(false);
      return new Promise(resolve => safe(() => wx.showModal({
        title, content,
        success: r => resolve(!!r.confirm),
        fail: () => resolve(false),
      }), () => resolve(false)));
    },
    // 被动分享：点右上角菜单时触发。朋友圈的分享只有标题和图片，没有回调。
    setupShare(getCard) {
      if (!isWechat) return;
      safe(() => {
        wx.showShareMenu({ withShareTicket: true, menus: ['shareAppMessage', 'shareTimeline'] });
        wx.onShareAppMessage(() => {
          const card = getCard();
          return { title: card.title, imageUrl: card.imageUrl || '', query: card.query || '' };
        });
        if (typeof wx.onShareTimeline === 'function') {
          wx.onShareTimeline(() => {
            const card = getCard();
            return { title: card.title, imageUrl: card.imageUrl || '', query: card.query || '' };
          });
        }
      });
    },
    // 主动分享：必须由用户点击触发。
    // 网页版：把卡片里的 query 拼到当前网址后面，复制到剪贴板（剪贴板不可用时用系统的复制对话框兜底）。
    // 微信早已不再保证 shareAppMessage 的 success / fail 会回调，所以不能干等它们：
    // 3 秒内没有任何回调就按「不知道有没有分享出去」结算（返回 null），界面照常给提示。
    share(card) {
      if (!isWechat) {
        return new Promise(resolve => {
          try {
            const url = location.origin + location.pathname + (card.query ? '?' + card.query : '');
            const fallback = () => { try { window.prompt('复制这个链接发给好友', url); } catch (e) { /* 没有弹窗的环境 */ } resolve(true); };
            if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
              navigator.clipboard.writeText(url).then(() => resolve(true), fallback);
            } else fallback();
          } catch (e) { resolve(true); }
        });
      }
      return new Promise(resolve => {
        let done = false;
        let timer = null;
        const finish = ok => {
          if (done) return;
          done = true;
          if (timer != null) safe(() => clearTimeout(timer));
          resolve(ok);
        };
        timer = setTimeout(() => finish(null), 3000);
        // 测试进程里不要因为这个定时器多等 3 秒
        if (timer && typeof timer.unref === 'function') timer.unref();
        safe(() => wx.shareAppMessage({
          title: card.title,
          imageUrl: card.imageUrl || '',
          query: card.query || '',
          success: () => finish(true),
          fail: () => finish(false),
        }), () => finish(false));
      });
    },
    // 广告位 ID 由配置传入；未配置或加载失败时一律回调 false。
    configAds(opts) {
      rewardedAdUnit = (opts && opts.rewarded) || '';
      interstitialUnit = (opts && opts.interstitial) || '';
    },
    hasRewardedAd() {
      return isWechat && !!rewardedAdUnit && typeof wx.createRewardedVideoAd === 'function';
    },
    showRewardedAd() {
      if (!this.hasRewardedAd()) return Promise.resolve(false);
      return new Promise(resolve => safe(() => {
        // 一段视频还没播完又被触发（例如连点）：不重复发起，直接判为未完成
        if (rewardedPending) { resolve(false); return; }
        if (!rewardedAd) {
          rewardedAd = wx.createRewardedVideoAd({ adUnitId: rewardedAdUnit });
          // 同一次展示只结算一次：关闭与出错都可能触发，以 pending 是否还在为准。
          rewardedAd.onClose(res => finishAd(!!(res && res.isEnded)));
          rewardedAd.onError(() => finishAd(false));
        }
        rewardedPending = resolve;
        // 首次 show 会自动拉取；失败时显式 load 后再试一次。
        rewardedAd.show().catch(() => rewardedAd.load().then(() => rewardedAd.show())).catch(() => finishAd(false));
      }, () => resolve(false)));
    },
    // 插屏广告：同一个广告位只创建一个实例反复使用，两次之间至少间隔 minGapMs。
    showInterstitial(minGapMs) {
      const gap = minGapMs == null ? 60000 : minGapMs;
      if (!isWechat || !interstitialUnit || typeof wx.createInterstitialAd !== 'function') return Promise.resolve(false);
      // 刚看完激励视频就弹插屏属于广告叠广告，体验很差：60 秒内一律不弹
      if (Date.now() - lastRewardedAt < 60000) return Promise.resolve(false);
      // 上一条还在展示，或者间隔还没到：不弹
      if (interstitialPending || Date.now() < interstitialReadyAt) return Promise.resolve(false);
      return new Promise(resolve => safe(() => {
        // 关闭与出错都可能触发，这里只结算一次
        const finish = ok => {
          interstitialReadyAt = Date.now() + gap;
          const done = interstitialPending;
          interstitialPending = null;
          if (done) done(ok);
        };
        if (!interstitial || interstitialUnitOf !== interstitialUnit) {
          interstitial = wx.createInterstitialAd({ adUnitId: interstitialUnit });
          interstitialUnitOf = interstitialUnit;
          interstitial.onClose(() => finish(true));
          interstitial.onError(() => finish(false));
        }
        interstitialPending = resolve;
        interstitial.show().catch(() => finish(false));
      }, () => resolve(false)));
    },
    // 开放数据域：好友排行榜。
    hasLeaderboard() {
      return isWechat && typeof wx.getOpenDataContext === 'function';
    },
    setLeaderboardScore(key, score) {
      if (!isWechat || typeof wx.setUserCloudStorage !== 'function') return;
      safe(() => wx.setUserCloudStorage({
        KVDataList: [{ key, value: JSON.stringify({ wxgame: { score, update_time: Date.now() } }) }],
      }));
    },
    // 微信只允许开放数据域读好友数据，且只能把结果画到共享画布上。
    // 这里通知开放数据域绘制（并告诉它主域自己的分数，用来标出「我」那一行），回调共享画布供界面贴图；不支持时回调 null。
    // selfScore 可以省略：省略时按两参数调用处理。
    getFriendScores(key, selfScore, callback) {
      if (typeof selfScore === 'function') { callback = selfScore; selfScore = null; }
      if (!this.hasLeaderboard()) { callback(null); return; }
      safe(() => {
        const open = wx.getOpenDataContext();
        open.postMessage({ type: 'friendScores', key, selfScore });
        callback(wx.getSharedCanvas ? wx.getSharedCanvas() : null);
      }, () => callback(null));
    },
    launchQuery() {
      return safe(() => (isWechat ? wx.getLaunchOptionsSync().query : parseQuery(location.search)), {});
    },
  };
}

exports.createPlatform = createPlatform;
};

  var __platform = __require(44).createPlatform();
  var __app = __require(0).boot(__platform, {});
  // 调试入口：真机调试与自动化测试通过它读取当前场景。GameGlobal 是微信小游戏的宿主全局对象。
  (typeof GameGlobal !== 'undefined' ? GameGlobal : typeof globalThis !== 'undefined' ? globalThis : this).__game = __app;
})();
