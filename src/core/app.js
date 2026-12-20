// 应用外壳：画布、帧循环、场景切换、输入分发。
// 所有界面（场景）实现同一组方法：enter / exit / update / draw / onPress / onMove / onRelease。

import { Tweens } from './tweens.js';
import { clamp } from './math.js';

export class App {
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
