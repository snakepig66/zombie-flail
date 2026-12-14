// 模拟微信环境运行打包产物：提供假的 wx 对象与 GameGlobal，加载 minigame/game.js，
// 确认它能启动、能进入对局、能抡起链锤并完整玩完一局。
// 用法：node tools/wxsim.mjs

import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const calls = {};           // 记录调用过哪些 wx 接口
const store = {};           // 假的本地存储
let touch = null;           // 触摸事件的回调
const log = [];

// 最小的画布：只记录调用，不真正绘制
function makeCtx() {
  const grad = { addColorStop() {} };
  const handler = {
    get(target, key) {
      if (key in target) return target[key];
      if (key === 'measureText') return () => ({ width: 10 });
      if (key === 'createLinearGradient' || key === 'createRadialGradient') return () => grad;
      if (key === 'canvas') return null;
      // 其余方法（fillRect、beginPath 等）都是空函数；属性赋值直接保存
      return (...args) => { if (key === 'fillText' || key === 'strokeText') { if (typeof args[0] !== 'string') throw new Error(key + ' 收到的文字不是字符串：' + args[0]); } };
    },
    set(target, key, value) { target[key] = value; return true; },
  };
  return new Proxy({}, handler);
}

const canvas = { width: 0, height: 0, getContext: makeCtx };
const W = 390, H = 844;
const wx = {
  createCanvas: () => canvas,
  getWindowInfo: () => ({ windowWidth: W, windowHeight: H, pixelRatio: 2, safeArea: { top: 44, bottom: 810, left: 0, right: W } }),
  getMenuButtonBoundingClientRect: () => ({ top: 48, bottom: 80, left: 281, right: 368, width: 87, height: 32 }),
  getStorageSync: k => (k in store ? JSON.parse(store[k]) : ''),
  setStorageSync: (k, v) => { store[k] = JSON.stringify(v); },
  removeStorageSync: k => { delete store[k]; },
  onTouchStart: fn => { touch = touch || {}; touch.start = fn; },
  onTouchMove: fn => { touch = touch || {}; touch.move = fn; },
  onTouchEnd: fn => { touch = touch || {}; touch.end = fn; },
  onTouchCancel: fn => { touch = touch || {}; touch.cancel = fn; },
  onHide: fn => { calls.hide = fn; },
  onShow: fn => { calls.show = fn; },
  onWindowResize: fn => { calls.resize = fn; },
  vibrateShort: () => { calls.vibrateShort = (calls.vibrateShort || 0) + 1; },
  vibrateLong: () => { calls.vibrateLong = (calls.vibrateLong || 0) + 1; },
  showToast: () => { calls.toast = (calls.toast || 0) + 1; },
  showShareMenu: () => { calls.shareMenu = true; },
  onShareAppMessage: fn => { calls.share = fn; },
  shareAppMessage: o => { calls.shared = o; },
  setUserCloudStorage: o => { calls.cloud = o; },
  getOpenDataContext: () => ({ postMessage: () => { calls.openData = true; } }),
  getSharedCanvas: () => canvas,
  getLaunchOptionsSync: () => ({ query: {} }),
  createRewardedVideoAd: null,     // 默认不配置广告；需要时由测试打开
  createWebAudioContext: () => null,
};
const sandbox = {
  wx, GameGlobal: {}, console, setTimeout, clearTimeout, Date, Math, JSON,
  requestAnimationFrame: fn => { calls.raf = fn; return 1; },
};
sandbox.GameGlobal = sandbox;
sandbox.globalThis = sandbox;
runInNewContext(readFileSync('minigame/game.js', 'utf8'), sandbox, { filename: 'game.js' });
const app = sandbox.__game;
const fail = msg => { console.log('FAIL ' + msg); process.exitCode = 1; };

// 1. 启动
if (!app) { fail('打包产物没有把游戏入口挂到 __game 上'); process.exit(1); }
if (app.currentName !== 'home') fail('启动后应当停在主页，实际是 ' + app.currentName);
else console.log('ok   启动后停在主页，画布 ' + canvas.width + 'x' + canvas.height + '，安全区上 ' + app.safeTop + ' 下 ' + app.safeBottom + '，胶囊避让 ' + app.capsuleRight);

// 2. 主页绘制若干帧
const step = n => { for (let i = 0; i < n; i++) app.step(1 / 60); };
step(10);

// 3. 真实触摸：点「开始游戏」进入对局
const start = app.current.layout().start;
touch.start({ touches: [{ clientX: start.x + start.w / 2, clientY: start.y + start.h / 2 }] });
touch.end({ changedTouches: [{ clientX: start.x + start.w / 2, clientY: start.y + start.h / 2 }] });
step(5);
if (app.currentName !== 'play') fail('点击开始游戏后应当进入对局，实际是 ' + app.currentName);
else console.log('ok   通过触摸事件进入对局');

// 4. 在对局里按住并画圈，把链锤抡起来
const b = app.current.game;
const cx = (b.field.left + b.field.right) / 2, cy = b.field.top + (b.field.bottom - b.field.top) * 0.52;
// 瞬时速度在几百到三千之间来回晃，只看最后一刻会时快时慢，所以取抡的过程中达到过的最高速度
let peakSpeed = 0;
touch.start({ touches: [{ clientX: cx, clientY: cy }] });
for (let i = 0; i < 180; i++) {
  const t = i * 0.34;
  touch.move({ touches: [{ clientX: cx + Math.cos(t) * 54, clientY: cy + Math.sin(t) * 54 }] });
  app.step(1 / 60);
  peakSpeed = Math.max(peakSpeed, b.coreSpeed || 0);
}
if (!(peakSpeed > 500)) fail('按住画圈后链锤没有被抡起来，最高速度 ' + Math.round(peakSpeed));
else console.log('ok   按住画圈后链锤被抡起来，最高速度 ' + Math.round(peakSpeed));

// 5. 自动玩完整局：一直按着画圈，遇到强化选择就均匀地点。
// 一局的运气差别很大，所以连打 5 局再看平均波次：它应当和数值模拟（node tools/swingsim.mjs）对得上
// 升级时怎么选：等级最低的强化优先，等级相同选稀有度高的（和数值模拟里的「均匀点」一致）
const RANK = { common: 1, rare: 2, epic: 3, legendary: 4 };
const pickSpread = b => b.choices.slice().sort((a, c) => b.lv(a.id) - b.lv(c.id) || RANK[c.rarity] - RANK[a.rarity])[0].id;
// 僵尸王强化也按数值模拟里「认真玩」的偏好挑（先伤害，再爆发和容错）。
// 以前这里取第一项，和数值模拟的打法不一致：按当时规则实测 300 局，单局均值 10.3 波，
// 「5 局平均低于 8 波」的概率约 13%，巡检会频繁误报失败。
const BOSS_ORDER = ['boss_power', 'boss_reach', 'boss_vital', 'boss_nova', 'boss_swift', 'boss_magnet'];
const pickBoss = b => BOSS_ORDER.find(id => b.choices.indexOf(id) >= 0) || b.choices[0];
// 结算面板上「再来一局」按钮的位置（面板里从上往下数第一颗按钮）
const againBtn = (() => {
  const s = W / 375, w = Math.min(W * 0.86, 340 * s), bw = w - 48 * s, bh = 52 * s;
  const rows = 2;
  const contentEnd = 258 * s;
  const ph = contentEnd + 20 * s + rows * bh + (rows - 1) * 12 * s + 24 * s;
  const py = (H - ph) / 2;
  const y0 = py + ph - 24 * s - rows * bh - (rows - 1) * 12 * s;
  return { x: (W - bw) / 2, y: y0, w: bw, h: bh };
})();
const RUNS = 5;
const waves = [];
const seeds = [];
for (let run = 1; run <= RUNS; run++) {
  const b = app.current.game;
  const cx = (b.field.left + b.field.right) / 2, cy = b.field.top + (b.field.bottom - b.field.top) * 0.52;
  // 每一步都看场景里手指的真实状态：升级界面不是弹层，但它会让场景松开手指，
  // 所以选完强化、回到战斗时要像真人一样重新按下
  let guard = 0;
  for (; b.state !== 'over' && guard < 60 * 60 * 20; guard++) {
    if (app.current.overlay) {
      if (app.current.touch) touch.end({ changedTouches: [{ clientX: cx, clientY: cy }] });
    } else {
      if (!app.current.touch && b.state === 'aim') touch.start({ touches: [{ clientX: cx, clientY: cy }] });
      const t = guard * 0.34;
      touch.move({ touches: [{ clientX: cx + Math.cos(t) * 54, clientY: cy + Math.sin(t) * 54 }] });
    }
    if (b.state === 'levelup') b.pickRelic(pickSpread(b));
    else if (b.state === 'bossChoice') b.pickBossRelic(pickBoss(b));
    app.step(1 / 60);
  }
  const overlay = app.current.overlay;
  if (overlay !== 'result') fail('第 ' + run + ' 局结束后应当出现结算，实际弹层是 ' + overlay + '，状态 ' + b.state + '，第 ' + b.wave + ' 波');
  waves.push(b.wave);
  seeds.push(app.current.seed);
  if (run < RUNS) {
    // 点「再来一局」，直接开始下一局
    touch.start({ touches: [{ clientX: againBtn.x + againBtn.w / 2, clientY: againBtn.y + againBtn.h / 2 }] });
    touch.end({ changedTouches: [{ clientX: againBtn.x + againBtn.w / 2, clientY: againBtn.y + againBtn.h / 2 }] });
    step(5);
    if (app.currentName !== 'play' || app.current.overlay) fail('点「再来一局」后应当开始新的一局，实际是 ' + app.currentName + '/' + app.current.overlay);
  }
}
// 每局都应当是一个新种子：以前「再来一局」沿用上一局的种子，5 局里后 4 局是同一局复刻，抽样就成了碰运气
if (new Set(seeds).size !== seeds.length) fail('「再来一局」没有换种子：' + seeds.join('、'));
const avgWave = waves.reduce((x, y) => x + y, 0) / waves.length;
console.log('ok   完整玩了 ' + RUNS + ' 局：各局到达 ' + waves.join('、') + ' 波，平均第 ' + avgWave.toFixed(1) + ' 波，击碎铁锅 ' + app.save.data.stats.shells + ' 层');
// 数值模拟里同样的打法零天赋平均约 20 波（node tools/swingsim.mjs 200 0 spread world mid stick）。
// 实测这个机器人（摇杆、每次升级后松手重按）单局均值 19.6 波，5 局平均低于 8 波的概率约千分之一：这里是抽样检查，
// 平均连 8 波都到不了，说明打包产物的对局流程有问题
if (avgWave < 8) fail('平均只到第 ' + avgWave.toFixed(1) + ' 波，明显低于数值模拟的 20 波左右，对局流程可能有问题');

// 6. 结算后回到主页
const R = app.current.constructor.prototype && app.current;
const homeBtn = (() => {
  // 从模块内部拿不到 overlayRects，这里按同样的规则反推「回到主页」按钮的位置
  const s = W / 375, w = Math.min(W * 0.86, 340 * s), bw = w - 48 * s, bh = 52 * s;
  const ph = 440 * s, py = (H - ph) / 2;
  const y0 = py + ph - 24 * s - 2 * bh - 12 * s;
  return { x: (W - bw) / 2, y: y0 + bh + 12 * s, w: bw, h: bh };
})();
touch.start({ touches: [{ clientX: homeBtn.x + homeBtn.w / 2, clientY: homeBtn.y + homeBtn.h / 2 }] });
touch.end({ changedTouches: [{ clientX: homeBtn.x + homeBtn.w / 2, clientY: homeBtn.y + homeBtn.h / 2 }] });
step(5);
if (app.currentName !== 'home') fail('点击回到主页后应当在主页，实际是 ' + app.currentName);
else console.log('ok   结算后回到主页，金币 ' + app.save.data.coins + '，最高纪录第 ' + app.save.data.bestWave + ' 波');

// 7. 存档确实写进了微信的存储
if (!store.marble_realm_save_v1) fail('没有把存档写入本地存储');
else console.log('ok   存档已写入本地存储（' + store.marble_realm_save_v1.length + ' 字节）');

console.log(process.exitCode ? '\n模拟微信环境测试失败' : '\n模拟微信环境测试全部通过');
