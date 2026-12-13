// 复现打包产物的真实输入链路：触摸事件 → 对局场景 → 链锤规则层，并打印每秒的状态。
// 用来排查「为什么打不中」这类输入与手感问题。
// 用法：node tools/swingprobe.mjs

import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const grad = { addColorStop() {} };
const makeCtx = () => new Proxy({}, {
  get(t, k) {
    if (k in t) return t[k];
    if (k === 'measureText') return () => ({ width: 10 });
    if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => grad;
    if (k === 'canvas') return null;
    return () => {};
  },
  set(t, k, v) { t[k] = v; return true; },
});
const canvas = { width: 0, height: 0, getContext: makeCtx };
const store = {}, touch = {}, W = 390, H = 844;
const wx = {
  createCanvas: () => canvas,
  getWindowInfo: () => ({ windowWidth: W, windowHeight: H, pixelRatio: 2, safeArea: { top: 44, bottom: H - 34, left: 0, right: W } }),
  getMenuButtonBoundingClientRect: () => ({ top: 48, bottom: 80, left: W - 109, right: W - 22, width: 87, height: 32 }),
  getStorageSync: k => (k in store ? JSON.parse(store[k]) : ''),
  setStorageSync: (k, v) => { store[k] = JSON.stringify(v); },
  onTouchStart: f => { touch.start = f; }, onTouchMove: f => { touch.move = f; }, onTouchEnd: f => { touch.end = f; }, onTouchCancel: f => { touch.cancel = f; },
  onHide() {}, onShow() {}, onWindowResize() {}, vibrateShort() {}, vibrateLong() {}, showToast() {}, showShareMenu() {}, onShareAppMessage() {},
  shareAppMessage() {}, setUserCloudStorage() {}, getOpenDataContext: () => ({ postMessage() {} }), getSharedCanvas: () => canvas,
  getLaunchOptionsSync: () => ({ query: {} }), createWebAudioContext: () => null,
};
const sandbox = { wx, console, setTimeout, clearTimeout, Date, Math, JSON, requestAnimationFrame: () => 1 };
sandbox.GameGlobal = sandbox;
sandbox.globalThis = sandbox;
runInNewContext(readFileSync('minigame/game.js', 'utf8'), sandbox, { filename: 'game.js' });

const app = sandbox.__game;
const step = n => { for (let i = 0; i < n; i++) app.step(1 / 60); };
const tap = (x, y) => {
  touch.start({ touches: [{ clientX: x, clientY: y }] });
  touch.end({ changedTouches: [{ clientX: x, clientY: y }] });
  step(3);
};
const report = (label, p, g) => console.log(label
  + ' | 手指' + (p.touch ? '按住' : '松开')
  + ' | 支点 ' + g.pivot.x.toFixed(0) + ',' + g.pivot.y.toFixed(0)
  + ' | 链锤 ' + g.core.x.toFixed(0) + ',' + g.core.y.toFixed(0)
  + ' | 速度 ' + (g.coreSpeed || 0).toFixed(0)
  + ' | 命中 ' + g.stats.bounces
  + ' | 僵尸 ' + g.shots.length
  + ' | 状态 ' + g.state + '/' + p.overlay);

step(5);
const st = app.current.layout().start;
tap(st.x + st.w / 2, st.y + st.h / 2);
const p = app.current;
const g = p.game;
const cx = (g.field.left + g.field.right) / 2;
const cy = g.field.top + (g.field.bottom - g.field.top) * 0.52;

// 第一段：在发射区下方按下，画圈 150 帧，然后松手
touch.start({ touches: [{ clientX: cx, clientY: g.field.bottom + 60 }] });
for (let i = 0; i < 150; i++) {
  const t = i * 0.34;
  touch.move({ touches: [{ clientX: cx + Math.cos(t) * 54, clientY: cy + Math.sin(t) * 54 }] });
  app.step(1 / 60);
}
touch.end({ changedTouches: [{ clientX: cx, clientY: cy }] });
step(3);
report('松手后', p, g);

// 第二段：重新按下并持续画圈
touch.start({ touches: [{ clientX: cx, clientY: cy }] });
for (let i = 0; i < 60 * 8; i++) {
  const t = i * 0.34;
  touch.move({ touches: [{ clientX: cx + Math.cos(t) * 54, clientY: cy + Math.sin(t) * 54 }] });
  app.step(1 / 60);
  if (i % 60 === 59) report('重新按下 ' + ((i + 1) / 60) + ' 秒', p, g);
}
