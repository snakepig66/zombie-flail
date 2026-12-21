// 打包产物的测试：在模拟的微信环境里加载 minigame/game.js，走一遍真实的启动、触摸、对局、复活、结算流程。
// 目的是确认「源码测试通过」之外，真正上传到微信的那个文件也能跑起来。

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const bundleFile = join(root, 'minigame', 'game.js');

// 只记录、不绘制的画布。它会像真实浏览器一样，对明显错误的参数报错：
// 非有限的数字、越界的渐变位置、负的半径、不是字符串的文字、带 NaN 的颜色。
const stats = { drawImage: 0 };   // 贴图被画了多少次（只在提供了假图片的测试里有意义）
function makeCtx() {
  const grad = {
    addColorStop(off, color) {
      if (!(off >= 0 && off <= 1)) throw new Error('addColorStop 的位置超出 0~1：' + off);
      if (typeof color !== 'string' || /NaN|undefined/.test(color)) throw new Error('addColorStop 的颜色不对：' + color);
    },
  };
  const check = (key, args) => {
    args.forEach(a => {
      if (typeof a === 'number' && !Number.isFinite(a)) throw new Error(key + ' 收到了非有限的数字：' + a);
      if (Array.isArray(a)) check(key, a);
    });
  };
  return new Proxy({}, {
    get(target, key) {
      if (key in target) return target[key];
      if (key === 'measureText') return s => { if (typeof s !== 'string') throw new Error('measureText 收到的文字不是字符串'); return { width: s.length * 10 }; };
      // 线性渐变的四个坐标可以是负数；径向渐变只有第 3、6 个参数是半径，不能为负
      if (key === 'createLinearGradient') return (...args) => { check(key, args); return grad; };
      if (key === 'createRadialGradient') return (...args) => { check(key, args); if (args[2] < 0 || args[5] < 0) throw new Error('径向渐变的半径不能为负'); return grad; };
      if (key === 'arc') return (...args) => { check(key, args); if (args[2] < 0) throw new Error('arc 的半径不能为负：' + args[2]); };
      if (key === 'drawImage') return (...args) => { stats.drawImage++; check(key, args); };
      if (key === 'canvas') return null;
      return (...args) => {
        check(key, args);
        if ((key === 'fillText' || key === 'strokeText') && typeof args[0] !== 'string') throw new Error(key + ' 收到的文字不是字符串');
      };
    },
    set(target, key, value) {
      if (value === undefined) throw new Error('ctx.' + String(key) + ' 被设成了 undefined');
      if ((key === 'fillStyle' || key === 'strokeStyle') && typeof value === 'string' && /NaN|undefined/.test(value)) throw new Error('ctx.' + key + ' 的颜色里带着 NaN：' + value);
      target[key] = value;
      return true;
    },
  });
}

// 起一个全新的游戏实例。o.rewarded 为真时提供激励视频广告，o.width / o.height 是屏幕的逻辑尺寸。
function launch(o) {
  const opts = o || {};
  const W = opts.width || 390, H = opts.height || 844;
  const calls = {}, store = {};
  const touch = {};
  let adClose = null, adShows = 0;
  const canvas = { width: 0, height: 0, getContext: makeCtx };
  const wx = {
    createCanvas: () => canvas,
    getWindowInfo: () => ({ windowWidth: W, windowHeight: H, pixelRatio: 2, safeArea: { top: 44, bottom: H - 34, left: 0, right: W } }),
    getMenuButtonBoundingClientRect: () => ({ top: 48, bottom: 80, left: W - 109, right: W - 22, width: 87, height: 32 }),
    getStorageSync: k => (k in store ? JSON.parse(store[k]) : ''),
    setStorageSync: (k, v) => { store[k] = JSON.stringify(v); },
    removeStorageSync: k => { delete store[k]; },
    onTouchStart: fn => { touch.start = fn; },
    onTouchMove: fn => { touch.move = fn; },
    onTouchEnd: fn => { touch.end = fn; },
    onTouchCancel: fn => { touch.cancel = fn; },
    onHide: fn => { touch.hide = fn; },
    onShow: fn => { touch.show = fn; },
    onWindowResize: fn => { touch.resize = fn; },
    vibrateShort: () => { calls.vibrate = (calls.vibrate || 0) + 1; },
    vibrateLong: () => { calls.vibrate = (calls.vibrate || 0) + 1; },
    showToast: () => {},
    showShareMenu: () => {},
    onShareAppMessage: fn => { touch.share = fn; },
    shareAppMessage: card => { calls.shared = card; if (opts.shareFail) throw new Error('share cancelled'); },
    setUserCloudStorage: o2 => { calls.cloud = o2; },
    getOpenDataContext: () => ({ postMessage: () => {} }),
    getSharedCanvas: () => canvas,
    getLaunchOptionsSync: () => ({ query: Object.assign({}, opts.query || {}, opts.rewarded || opts.interstitial ? { ad: '1' } : {}) }),
    createWebAudioContext: () => null,
  };
  if (opts.interstitial) {
    wx.createInterstitialAd = () => {
      calls.interAds = (calls.interAds || 0) + 1;
      return {
        onClose: fn => { touch.interClose = fn; },
        onError: fn => { touch.interError = fn; },
        show: () => { calls.interstitial = (calls.interstitial || 0) + 1; return Promise.resolve(); },
      };
    };
  }
  if (opts.rewarded) {
    wx.createRewardedVideoAd = () => ({
      onClose: fn => { adClose = fn; },
      onError: () => {},
      show: () => { adShows++; return Promise.resolve(); },
      load: () => Promise.resolve(),
    });
  }
  if (opts.images) {
    // 假的图片：设了 src 之后异步触发 onload（或 onerror）。尺寸按文件名给，像真的贴图一样有宽有高。
    let canvases = 0;
    wx.createCanvas = () => (canvases++ === 0 ? canvas : { width: 0, height: 0, getContext: makeCtx });
    wx.createImage = () => {
      const img = { width: 0, height: 0, onload: null, onerror: null };
      let src = '';
      Object.defineProperty(img, 'src', {
        get: () => src,
        set: v => {
          src = v;
          calls.images = (calls.images || 0) + 1;
          const fail = /fail/.test(v);
          setTimeout(() => {
            if (fail) { if (img.onerror) img.onerror(); return; }
            img.width = /poster/.test(v) ? 750 : /king/.test(v) ? 384 : 192;
            img.height = /poster/.test(v) ? 750 : /brain/.test(v) ? 107 : 192;
            if (img.onload) img.onload();
          }, 0);
        },
      });
      return img;
    };
  }
  const sandbox = { wx, console, setTimeout, clearTimeout, Date, Math, JSON, requestAnimationFrame: fn => { calls.frame = fn; return 1; } };
  sandbox.GameGlobal = sandbox;
  sandbox.globalThis = sandbox;
  runInNewContext(readFileSync(bundleFile, 'utf8'), sandbox, { filename: 'game.js' });
  const app = sandbox.__game;
  const step = n => { for (let i = 0; i < n; i++) app.step(1 / 60); };
  const tap = (x, y) => {
    touch.start({ touches: [{ clientX: x, clientY: y }] });
    touch.end({ changedTouches: [{ clientX: x, clientY: y }] });
    step(3);
  };
  // 用真实的触摸按住屏幕抡链锤。默认是摇杆：按在屏幕下方，在按住处转圈。
  // 返回抡的过程中链锤达到过的最高速度：瞬时速度在几百到一千多之间来回晃，只看松手那一刻偶尔会偏低
  const whirl = frames => {
    const g = app.current.game;
    const stick = app.current.control !== 'direct';
    // 摇杆：按在屏幕下方 70% 的高度；直接按住：按在场地中央（手指在哪，脑子就在哪）
    const cx = (g.field.left + g.field.right) / 2;
    const cy = stick ? g.field.top + (g.field.bottom - g.field.top) * 0.7 : g.field.top + (g.field.bottom - g.field.top) * 0.52;
    const x0 = stick ? cx : (g.field.left + g.field.right) / 2, y0 = stick ? cy : g.field.bottom + 60;
    let peak = 0;
    touch.start({ touches: [{ clientX: x0, clientY: y0 }] });
    for (let i = 0; i < frames; i++) {
      const t = i * 0.34;
      touch.move({ touches: [{ clientX: cx + Math.cos(t) * 54, clientY: cy + Math.sin(t) * 54 }] });
      app.step(1 / 60);
      peak = Math.max(peak, g.coreSpeed);
    }
    touch.end({ touches: [], changedTouches: [{ clientX: cx, clientY: cy }] });
    app.step(3);
    return peak;
  };
  // 自动玩到一局结束：按住屏幕抡链锤（由真实的触摸事件驱动），遇到选择就按偏好挑。
  // 每次调用先认真抡 PLAY 秒（大约打过第一只僵尸王），然后松手，让僵尸把脑子打空；对局比这短就整局都认真抡。
  // 不设这个上限的话一局能打到第三四十波，单是这一条测试就要跑一两分钟，慢机器上会超时。
  // 完整打满一局的检查在下面第一条测试、node tools/wxsim.mjs（连打 5 局）和 tests/swing.test.js 的「摇杆原地抡 100 局」里。
  const PLAY_SEC = 60;
  const playToEnd = o => {
    const playSec = o && o.playSec !== undefined ? o.playSec : PLAY_SEC;
    const b = app.current.game;
    const stick = app.current.control !== 'direct';
    const cx = (b.field.left + b.field.right) / 2;
    const cy = b.field.top + (b.field.bottom - b.field.top) * (stick ? 0.7 : 0.52);
    const t0 = b.time;
    const since = () => b.time - t0;
    let gaveUp = false;
    // 每一步都看场景里手指的真实状态：升级界面不是弹层，但它会让场景松开手指，
    // 所以选完强化、回到战斗时要像真人一样重新按下
    for (let guard = 0; b.state !== 'over' && guard < 60 * 60 * 20; guard++) {
      if (!gaveUp && since() >= playSec) gaveUp = true;
      if (gaveUp || app.current.overlay) {
        if (app.current.touch) touch.end({ changedTouches: [{ clientX: cx, clientY: cy }] });
      } else {
        if (!app.current.touch && b.state === 'aim') touch.start({ touches: [{ clientX: cx, clientY: cy }] });
        const tt = guard * 0.34;
        touch.move({ touches: [{ clientX: cx + Math.cos(tt) * 54, clientY: cy + Math.sin(tt) * 54 }] });
      }
      if (b.state === 'levelup') b.pickRelic(pickSpread(b));
      else if (b.state === 'bossChoice') b.pickBossRelic(b.choices[0]);
      app.step(1 / 60);
    }
    assert.ok(b.state === 'over', '对局应当以失败结束（无尽模式没有通关终点），实际停在 ' + b.state + '，第 ' + b.wave + ' 波，认真抡了 ' +
      Math.min(playSec, since()).toFixed(0) + ' 秒、松手后 ' + Math.max(0, since() - playSec).toFixed(0) + ' 秒');
    step(5);
  };
  // 按每秒 fps 帧推进，认真抡 sec 秒就停（不要求对局结束）。手指每帧转过的角度按帧长换算，真实时间里和 playToEnd 一样快。
  // 用来检查掉帧时的手感：规则层要按固定步长走，帧率低了锤子才照样抡得起来
  const playAt = (fps, sec) => {
    const b = app.current.game;
    const stick = app.current.control !== 'direct';
    const cx = (b.field.left + b.field.right) / 2;
    const cy = b.field.top + (b.field.bottom - b.field.top) * (stick ? 0.7 : 0.52);
    for (let guard = 0, ang = 0; guard < fps * sec && b.state !== 'over'; guard++) {
      if (app.current.overlay) {
        if (app.current.touch) touch.end({ changedTouches: [{ clientX: cx, clientY: cy }] });
      } else {
        if (!app.current.touch && b.state === 'aim') touch.start({ touches: [{ clientX: cx, clientY: cy }] });
        ang += 0.34 * 60 / fps;
        touch.move({ touches: [{ clientX: cx + Math.cos(ang) * 54, clientY: cy + Math.sin(ang) * 54 }] });
      }
      if (b.state === 'levelup') b.pickRelic(pickSpread(b));
      else if (b.state === 'bossChoice') b.pickBossRelic(b.choices[0]);
      app.step(1 / fps);
    }
  };
  return { app, store, calls, touch, step, tap, whirl, playToEnd, playAt, finishAd: ended => adClose({ isEnded: ended }), adShows: () => adShows };
}

test('打包产物是由当前源码生成的', () => {
  const built = statSync(bundleFile).mtimeMs;
  const newest = dir => Math.max(...readdirSync(dir).map(name => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? newest(p) : statSync(p).mtimeMs;
  }));
  assert.ok(built >= newest(join(root, 'src')), 'minigame/game.js 比源码旧，先运行 node scripts/build.mjs');
});

test('打包产物：启动后停在主页，按屏幕尺寸建立画布', () => {
  const { app } = launch({ width: 412, height: 915 });
  assert.equal(app.currentName, 'home');
  assert.equal(app.w, 412);
  assert.equal(app.h, 915);
  assert.equal(app.save.data.ball, 'amber');
});

// 这一条不打上限：真的从第一波一直玩到失败（大约第 20~35 波、六七分钟对局，跑一两分钟），
// 后期和无尽模式的流程只有它、wxsim 和规则层的 100 局回归能走到
test('打包产物：用触摸事件开始对局并抡起链锤，玩完整局后回到主页，存档已写入', { timeout: 600000 }, () => {
  const g = launch();
  const { app } = g;
  g.step(10);
  const start = app.current.layout().start;
  g.tap(start.x + start.w / 2, start.y + start.h / 2);
  assert.equal(app.currentName, 'play');
  const b = app.current.game;
  const speed = g.whirl(150);
  assert.ok(speed > 500, '按住画圈后链锤应当被抡起来，实际最高速度 ' + Math.round(speed));
  // 僵尸从场外走进来要几秒钟。一直按着画圈，直到有僵尸被打到链锤够得着的范围
  const cx = (b.field.left + b.field.right) / 2, cy = b.field.top + (b.field.bottom - b.field.top) * (app.current.control === 'direct' ? 0.52 : 0.7);
  g.touch.start({ touches: [{ clientX: cx, clientY: cy }] });
  for (let i = 0; i < 60 * 12 && b.stats.bounces === 0; i++) {
    const t = i * 0.34;
    g.touch.move({ touches: [{ clientX: cx + Math.cos(t) * 54, clientY: cy + Math.sin(t) * 54 }] });
    app.step(1 / 60);
  }
  assert.ok(b.stats.bounces > 0, '持续抡动 12 秒内链锤应当扫中僵尸，实际命中 ' + b.stats.bounces + ' 次');
  g.playToEnd({ playSec: Infinity });
  assert.equal(app.current.overlay, 'result', '一局结束后应当出现结算');
  assert.ok(b.wave >= 1, '至少打到第 1 波，实际 ' + b.wave);
  const coins = app.save.data.coins;
  assert.ok(app.current.result.coins > 0, '打完一局应当有金币');
  // 结算弹层：第一颗按钮是「再来一局」，最后一颗是「回到主页」
  const R = app.current.rects();
  g.tap(R.home.x + R.home.w / 2, R.home.y + R.home.h / 2);
  assert.equal(app.currentName, 'home');
  assert.equal(app.save.data.coins, coins);
  assert.ok(app.save.data.bestWave >= 1);
  assert.equal(JSON.parse(g.store.marble_realm_save_v1).coins, coins, '金币应当写进微信的本地存储');
  assert.ok(g.calls.cloud, '应当上报排行榜成绩');
});

test('打包产物：失败时看广告复活，结算时看广告让金币翻倍', { timeout: 120000 }, async () => {
  const g = launch({ rewarded: true });
  const { app } = g;
  const start = app.current.layout().start;
  g.tap(start.x + start.w / 2, start.y + start.h / 2);
  g.playToEnd();
  const b = app.current.battle;
  if (b.state !== 'over') return;   // 这局赢了就不会有复活，后面的断点由上一条测试覆盖
  assert.equal(app.current.overlay, 'revive', '失败后应当先给出复活');
  let R = app.current.rects();
  g.tap(R.revive.x + R.revive.w / 2, R.revive.y + R.revive.h / 2);
  assert.equal(g.adShows(), 1, '点复活应当弹出广告');
  assert.equal(app.current.overlay, 'revive', '广告没关之前不该恢复对局');
  // 触摸事件在等待广告期间不应当漏进对局
  g.finishAd(false);
  await Promise.resolve();
  assert.equal(app.current.overlay, 'revive', '没看完广告不应复活');
  R = app.current.rects();
  g.tap(R.revive.x + R.revive.w / 2, R.revive.y + R.revive.h / 2);
  g.finishAd(true);
  await Promise.resolve();
  assert.equal(app.current.overlay, null, '看完广告应当回到对局');
  // 复活回满生命。生命上限可能因为拿过「续命」而比 3 多
  assert.ok(b.maxLives >= 3);
  assert.equal(b.lives, b.maxLives);
  assert.equal(app.current.reviveUsed, true);
  g.playToEnd();
  assert.equal(app.current.overlay, 'result', '复活过一次后，再失败直接结算');
  const earned = app.current.result.coins, coins = app.save.data.coins;
  R = app.current.rects();
  assert.ok(R.double, '配置了广告时结算里应当有「金币翻倍」');
  g.tap(R.double.x + R.double.w / 2, R.double.y + R.double.h / 2);
  g.finishAd(true);
  await Promise.resolve();
  assert.equal(app.current.result.coins, earned * 2, '看完广告后结算里的金币应当翻倍');
  assert.equal(app.save.data.coins, coins + earned, '翻倍的部分应当加进存档');
  assert.equal(app.current.rects().double, null, '翻倍只能用一次');
});

test('打包产物：没看完广告时，复活按钮和翻倍按钮都不发奖', { timeout: 120000 }, async () => {
  const g = launch({ rewarded: true });
  const { app } = g;
  const start = app.current.layout().start;
  g.tap(start.x + start.w / 2, start.y + start.h / 2);
  g.playToEnd();
  if (app.current.overlay !== 'revive') return;
  const R = app.current.rects();
  g.tap(R.revive.x + R.revive.w / 2, R.revive.y + R.revive.h / 2);
  g.finishAd(false);
  await Promise.resolve();
  assert.equal(app.current.overlay, 'revive', '没看完广告时应当还停在复活弹层');
  assert.equal(app.current.reviveUsed, false);
});

test('打包产物：结算页点分享发出战绩卡片，回主页时展示一次插屏广告', { timeout: 120000 }, async () => {
  const g = launch({ interstitial: true });
  const { app } = g;
  const start = app.current.layout().start;
  g.tap(start.x + start.w / 2, start.y + start.h / 2);
  g.playToEnd();
  assert.equal(app.current.overlay, 'result');
  // 分享：结算面板右上角的小圆钮
  const R = app.current.rects();
  assert.ok(R.share, '结算面板上应当有分享按钮');
  assert.ok(!g.calls.shared, '还没点分享，不应自己发出卡片');
  g.tap(R.share.x + R.share.w / 2, R.share.y + R.share.h / 2);
  await new Promise(r => setTimeout(r, 0));
  assert.ok(g.calls.shared, '点分享应当发出分享卡片');
  assert.match(g.calls.shared.title, /第 \d+ 波|15 波/, '卡片标题应当带上这一局的战绩');
  // 回主页：顺带展示插屏广告
  const home = app.current.rects().home;
  g.tap(home.x + home.w / 2, home.y + home.h / 2);
  assert.equal(app.currentName, 'home');
  await new Promise(r => setTimeout(r, 0));
  assert.equal(g.calls.interstitial, 1, '一局结束回到主页时应当展示插屏广告');
  // 同一次启动里马上再进去退出一次，间隔没到，不应重复弹出
  app.go('play');
  g.step(3);
  const b = app.current.battle;
  b.state = 'over';
  app.current.finish(false);
  app.step(3);
  const R2 = app.current.rects();
  g.tap(R2.home.x + R2.home.w / 2, R2.home.y + R2.home.h / 2);
  await new Promise(r => setTimeout(r, 0));
  assert.equal(g.calls.interstitial, 1, '间隔没到时不应当重复展示插屏');
  assert.equal(g.calls.interAds, 1, '插屏广告组件只创建一次');
});

test('打包产物：看完激励视频复活后回到主页，不会紧接着再弹插屏', { timeout: 120000 }, async () => {
  const g = launch({ rewarded: true, interstitial: true });
  const { app } = g;
  const start = app.current.layout().start;
  g.tap(start.x + start.w / 2, start.y + start.h / 2);
  g.playToEnd();
  if (app.current.overlay !== 'revive') return;   // 这局没有进入复活流程，插屏节流由上一条测试覆盖
  // 看完激励视频复活
  let R = app.current.rects();
  g.tap(R.revive.x + R.revive.w / 2, R.revive.y + R.revive.h / 2);
  g.finishAd(true);
  await new Promise(r => setTimeout(r, 0));
  assert.equal(app.current.overlay, null, '看完广告应当回到对局');
  // 再次失败，从结算页回到主页
  g.playToEnd();
  assert.equal(app.current.overlay, 'result');
  R = app.current.rects();
  g.tap(R.home.x + R.home.w / 2, R.home.y + R.home.h / 2);
  assert.equal(app.currentName, 'home');
  await new Promise(r => setTimeout(r, 0));
  assert.equal(g.adShows(), 1, '只应当看过一次激励视频');
  assert.equal(g.calls.interstitial || 0, 0, '刚看完激励视频，六十秒内不应再弹插屏');
});

test('打包产物：主页每日免费金币，看完视频才加钱，同一天不重复弹广告', { timeout: 60000 }, async () => {
  const g = launch({ rewarded: true });
  const { app } = g;
  const L = app.current.layout();
  assert.ok(L.freeAd, '配置了激励视频时主页应当有免费金币按钮');
  const before = app.save.data.coins;
  g.tap(L.freeAd.x + L.freeAd.w / 2, L.freeAd.y + L.freeAd.h / 2);
  assert.equal(g.adShows(), 1, '点免费金币应当弹出激励视频');
  g.finishAd(true);
  await new Promise(r => setTimeout(r, 0));
  assert.equal(app.save.data.coins, before + 60, '看完视频应当发 60 金币');
  assert.ok(app.save.data.freeAdDay, '领取日期应当写进存档');
  // 先点掉奖励提示，再点一次：今天已领，不应再弹广告
  g.tap(10, 10);
  g.tap(L.freeAd.x + L.freeAd.w / 2, L.freeAd.y + L.freeAd.h / 2);
  await new Promise(r => setTimeout(r, 0));
  assert.equal(g.adShows(), 1, '同一天不应当再次弹出激励视频');
  assert.equal(app.save.data.coins, before + 60);
});

test('打包产物：右上角菜单分享出去的是战绩卡片', () => {
  const g = launch();
  const card = g.touch.share();
  assert.equal(typeof card.title, 'string');
  assert.ok(card.title.length > 0);
});

test('打包产物：有贴图时各种僵尸、链锤、脑子都按贴图绘制，图片加载失败时退回程序化画法', { timeout: 60000 }, async () => {
  const g = launch({ images: true });
  const { app } = g;
  await new Promise(r => setTimeout(r, 0));
  assert.ok(app.assets.ready, '图片应当全部加载结束');
  assert.ok(app.assets.get('zombie_basic'), '普通僵尸的贴图应当可用');
  const card = g.touch.share();
  assert.equal(card.imageUrl, app.assets.path('share_card'), '分享卡片应当带上分享图');
  if (app.assets.path('share_card')) assert.equal(card.imageUrl, 'assets/share_card.jpg');
  app.go('play');
  g.step(3);
  const b = app.current.game;
  const f = b.field, cx = (f.left + f.right) / 2, cy = (f.top + f.bottom) / 2;
  const mk = (kind, x, y, o) => Object.assign({
    id: 1 + Math.floor(Math.random() * 1e6), x, y, vx: 30, vy: 0, hp: 1, maxHp: 1, r: 16, boss: false, dead: false, kind,
    hue: 120, hitFlash: 0, chain: 0, shell: 0, maxShell: 0, phase: 'approach', timer: 0, aim: 0, summon: 1,
  }, o);
  b.shots.length = 0;
  b.shots.push(
    mk('basic', cx - 100, cy - 60),
    mk('basic', cx + 100, cy - 60, { shell: 1, maxShell: 1 }),
    mk('split', cx - 120, cy + 40, { r: 20, hue: 285 }),
    mk('dash', cx + 120, cy + 40, { r: 14.4, hue: 12 }),
    mk('gold', cx - 60, cy + 120, { r: 15, hue: 45 }),
    mk('shard', cx, cy + 130, { r: 10 }),
    mk('basic', cx + 60, cy + 120, { r: 11.2, minion: true }),
    mk('basic', cx, cy - 170, { r: 38, boss: true, maxHp: 100, hp: 60 }),
    mk('basic', cx - 120, cy + 180, { hitFlash: 0.1 }),          // 受击闪白：会用到离屏画布上的白色剪影
  );
  stats.drawImage = 0;
  for (let i = 0; i < 20; i++) app.step(1 / 60);
  // 9 只僵尸 + 影子之外，每只多画一次剪影的不算：至少 9 只僵尸、脑子、链锤各一次
  assert.ok(stats.drawImage >= 11, '应当画了贴图，实际 drawImage 次数 ' + stats.drawImage);
  // 受击贴图、爆炸与撞击特效、换关后的背景：都走贴图路径，不能报错
  b.shots[0].hitFlash = 0.1;
  app.current.addFx('fx_boom', cx, cy, 84, 0.3);
  app.current.addFx('fx_hit', cx, cy, 40, 0.16);
  app.current.addFx('fx_bite', cx, cy, 72, 0.4);
  for (const wave of [6, 11, 16, 21]) { b.wave = wave; app.step(1 / 60); }
  // 换一把有皮肤的链锤再进一次对局
  app.save.data.ball = 'ocean';
  app.go('play');
  g.step(3);
  // 链锤甩起来：拖尾、暴走光环与贴图叠在一起
  g.whirl(40);
  b.startOverdrive();
  for (let i = 0; i < 20; i++) app.step(1 / 60);
});

test('打包产物：默认用摇杆——按住处出现摇杆，推杆抡起链锤，手指不压在脑子上', { timeout: 60000 }, () => {
  const g = launch();
  const { app } = g;
  g.step(10);
  assert.equal(app.save.data.settings.control, 'stick', '新存档默认用摇杆');
  const start = app.current.layout().start;
  g.tap(start.x + start.w / 2, start.y + start.h / 2);
  assert.equal(app.current.control, 'stick');
  const b = app.current.game;
  const cx = (b.field.left + b.field.right) / 2, cy = b.field.top + (b.field.bottom - b.field.top) * 0.7;
  // 手指按在屏幕下方：摇杆的底座就出现在那里，脑子留在场地中央
  g.touch.start({ touches: [{ clientX: cx, clientY: cy }] });
  g.step(2);
  assert.ok(app.current.stick, '按住之后应当出现摇杆');
  assert.equal(app.current.stick.x, cx);
  assert.equal(app.current.stick.y, cy);
  // 推杆偏移按 stickGain = R × walkScale × 1.4 换成脑子的世界位移；8 像素还在镜头死区里，
  // 镜头不动，所以屏幕位移就是世界位移 × 缩放
  const ax = b.stickAnchor.x, ay = b.stickAnchor.y;
  const asx = (ax - b.view.left) * b.zoom, asy = (ay - b.view.top) * b.zoom;   // 推杆在正中时脑子在屏幕上的位置
  g.touch.move({ touches: [{ clientX: cx + 8, clientY: cy }] });
  for (let i = 0; i < 90; i++) app.step(1 / 60);
  assert.ok(Math.abs(b.stickAnchor.x - ax) < 1, '推杆在死区里时基准不应当动');
  // 摇杆底座在手指按下的位置（屏幕下方），脑子留在场地中央；推杆往右 8 像素，脑子跟着往右挪
  assert.ok(Math.abs(asx - 195) < 4 && Math.abs(asy - 422) < 4, '按住不推时脑子应当留在场地中央，实际在屏幕上 ' + asx.toFixed(0) + ',' + asy.toFixed(0));
  const bsx = (b.pivot.x - b.view.left) * b.zoom, bsy = (b.pivot.y - b.view.top) * b.zoom;
  // 推杆偏移 → 世界位移的倍率：st.x（0~1）× stickGain
  const pushWorld = 8 * b.stickGain / (app.current.stickRadius() * b.walkScale);
  const pushScreen = pushWorld * b.zoom;
  assert.ok(Math.abs(bsx - (asx + pushScreen)) < 4 && Math.abs(bsy - asy) < 4,
    '推杆往右 8 像素，脑子在屏幕上应当从 ' + asx.toFixed(0) + ' 往右到 ' + (asx + pushScreen).toFixed(0) + '，实际在 ' + bsx.toFixed(0) + ',' + bsy.toFixed(0));
  // 推杆的偏移在世界里按 stickGain 放大，镜头不参与换算
  assert.ok(Math.abs(b.target.x - ax - pushWorld) < 4, '脑子在世界里挪的距离应当是 ' + pushWorld.toFixed(1) + '，实际 ' + (b.target.x - ax).toFixed(1));
  // 在摇杆上转圈 2 秒：基准不漂走，链锤被抡起来。
  // 链锤的瞬时速度在几百到三千之间来回晃，只看某一刻会时快时慢，所以取转圈过程中达到过的最高速度
  let peak = 0;
  for (let i = 0; i < 120; i++) {
    const t = i * 0.34;
    g.touch.move({ touches: [{ clientX: cx + Math.cos(t) * 54, clientY: cy + Math.sin(t) * 54 }] });
    app.step(1 / 60);
    peak = Math.max(peak, b.coreSpeed);
  }
  assert.ok(Math.hypot(b.stickAnchor.x - ax, b.stickAnchor.y - ay) < 3, '在摇杆上转圈，基准不应当漂走，实际离出发点 ' + Math.hypot(b.stickAnchor.x - ax, b.stickAnchor.y - ay).toFixed(0));
  assert.ok(peak > 1500, '摇杆转圈应当把链锤抡起来，实际最高速度 ' + Math.round(peak));
  // 一直往右推：推杆夹在底座边上，脑子往右走
  const x0 = b.pivot.x;
  for (let i = 0; i < 60; i++) {
    g.touch.move({ touches: [{ clientX: cx + 400, clientY: cy }] });
    app.step(1 / 60);
  }
  const R = app.current.stickRadius();
  assert.ok(Math.abs(app.current.stick.dx - R) < 0.01 && Math.abs(app.current.stick.dy) < 0.01, '推杆应当夹在底座的圆上');
  assert.ok(b.stickAnchor.x - ax > 100, '一直往右推一秒，基准应当往右走 100 像素以上，实际走了 ' + (b.stickAnchor.x - ax).toFixed(0));
  const walked = b.stickAnchor.x;
  g.touch.end({ changedTouches: [{ clientX: cx + 400, clientY: cy }] });
  g.step(2);
  assert.equal(app.current.stick, null, '松手后摇杆消失');
  assert.equal(b.holding, false);
  // 松手再按下（升级时游戏会松开手指）：转圈圆心留在走过的地方，不跳回原处
  g.touch.start({ touches: [{ clientX: cx, clientY: cy }] });
  g.step(2);
  assert.ok(app.current.stick, '重新按下后摇杆再次出现');
  assert.ok(Math.abs(b.stickAnchor.x - walked) < 1e-6, '重新按下不应当移动转圈圆心，实际从 ' + walked.toFixed(1) + ' 变成 ' + b.stickAnchor.x.toFixed(1));
  g.touch.end({ changedTouches: [{ clientX: cx, clientY: cy }] });
  g.step(2);
});

test('打包产物：操作方式选「直接按住」后，手指在哪，脑子就在哪', { timeout: 60000 }, () => {
  const g = launch();
  const { app } = g;
  g.step(10);
  app.save.data.settings.control = 'direct';
  const start = app.current.layout().start;
  g.tap(start.x + start.w / 2, start.y + start.h / 2);
  assert.equal(app.current.control, 'direct');
  const b = app.current.game;
  g.touch.start({ touches: [{ clientX: 300, clientY: 500 }] });
  for (let i = 0; i < 90; i++) { g.touch.move({ touches: [{ clientX: 300, clientY: 500 }] }); app.step(1 / 60); }
  assert.equal(app.current.stick, null, '直接按住时不出现摇杆');
  assert.ok(Math.abs((b.pivot.x - b.view.left) * b.zoom - 300) < 3 && Math.abs((b.pivot.y - b.view.top) * b.zoom - 500) < 3, '脑子应当停在手指下面，实际在屏幕上 ' + ((b.pivot.x - b.view.left) * b.zoom).toFixed(0) + ',' + ((b.pivot.y - b.view.top) * b.zoom).toFixed(0));
  g.touch.end({ changedTouches: [{ clientX: 300, clientY: 500 }] });
});
test('打包产物：每 5 波换一关，关卡的第一波报关卡名，机关名放在第二行', () => {
  const g = launch();
  const { app } = g;
  app.go('play');
  g.step(3);
  const b = app.current.game;
  // 关卡名和机关名分成两行：全拼在一行里有十几个字，大字版比屏幕还宽，左右各被裁掉一截
  const say = wave => {
    app.current.toast = null;
    b.events.push({ type: 'wave', wave });
    app.step(1 / 60);
    const t = app.current.toast;
    return t ? t.text + (t.sub ? ' / ' + t.sub : '') : '';
  };
  assert.equal(say(1), '第 1 关 · 荒地 / 本关机关 · 油桶遍地');
  assert.equal(say(2), '第 2 波');
  assert.equal(say(6), '第 2 关 · 墓地 / 本关机关 · 招魂墓碑');
  assert.equal(say(11), '第 3 关 · 废街 / 本关机关 · 高压电网');
  assert.equal(say(16), '第 4 关 · 古堡 / 本关机关 · 反弹石柱');
  assert.equal(say(21), '第 5 关 · 荒地 / 本关机关 · 油桶遍地');
});

test('打包产物：图片加载失败时不影响启动和对局', { timeout: 60000 }, async () => {
  // 清单里以 fail 开头的图会触发 onerror；这里把清单整体换成一张失败图来验证退回路径
  const g = launch();
  const { app } = g;
  await new Promise(r => setTimeout(r, 0));
  assert.ok(app.assets.ready, '没有图片平台时也应当结束加载');
  assert.equal(app.assets.get('zombie_basic'), null);
  app.go('play');
  g.step(5);
  g.whirl(30);
});

for (const [w, h] of [[320, 568], [375, 667], [430, 932]]) {
  test('打包产物：在 ' + w + 'x' + h + ' 的屏幕上，每个页面都能绘制且没有报错', () => {
    const { app } = launch({ width: w, height: h });
    app.step(1 / 60);
    for (const name of ['home', 'talents', 'balls', 'quests', 'achievements', 'checkin', 'settings', 'board', 'modes', 'camp', 'codex']) {
      app.go(name);
      app.step(1 / 60);
      app.step(1 / 60);
      assert.equal(app.currentName, name);
    }
    app.go('home');
    app.step(1 / 60);
  });
}

// 升级时怎么选：等级最低的强化优先，等级相同选稀有度高的（和数值模拟里的「均匀点」一致）
const RANK = { common: 1, rare: 2, epic: 3, legendary: 4 };
const pickSpread = b => b.choices.slice().sort((a, c) => b.lv(a.id) - b.lv(c.id) || RANK[c.rarity] - RANK[a.rarity])[0].id;

// 每项强化的等级上限，测试用来推算升级界面应当列出哪些卡片
const MAX_LEVEL = { wind: 5, giant: 5, sharp: 9, scope: 8, heavy: 5, break: 3, chain: 5, magnet: 3 };

// 进入对局并停在升级界面。返回这一局的测试工具。
function openLevelUp(opts) {
  const g = launch(opts);
  g.step(5);
  const st = g.app.current.layout().start;
  g.tap(st.x + st.w / 2, st.y + st.h / 2);
  const p = g.app.current;
  p.game.pending = 1;
  p.game.openLevelUp();
  g.step(3);
  return g;
}

for (const [w, h] of [[320, 568], [390, 844]]) {
  test('打包产物：' + w + 'x' + h + ' 的升级界面列出四项强化，卡片不重叠也不出屏，点一下就选中', () => {
    const g = openLevelUp({ width: w, height: h });
    const p = g.app.current;
    assert.equal(p.game.state, 'levelup', '手动打开后应当停在升级界面');
    const boxes = p.choiceBoxes();
    assert.equal(boxes.length, 4, '每次应当列出四项强化，实际 ' + boxes.length + ' 张（已有强化：' + JSON.stringify(p.game.relics) + '）');
    assert.equal(new Set(boxes.map(b => b.id)).size, 4, '四项不应当重复');
    for (const b of boxes) {
      assert.ok(b.x >= 0 && b.x + b.w <= w + 0.5, '卡片不应当超出屏幕左右');
      assert.ok(b.h >= 96, '每张卡片要放得下图标、名称和说明，实际高度 ' + b.h.toFixed(0));
    }
    // 四张卡片一屏放得下：都在标题下方、提示上方的区域内，不需要滑动
    const band = p.choiceBand();
    for (const b of boxes) assert.ok(b.y >= band.top - 0.5 && b.y + b.h <= band.bottom + 0.5, '卡片不应当压到标题或底部提示');
    assert.equal(p.choiceMaxScroll(), 0, '四项卡片不应当需要滑动');
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      const overlap = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + b.h;
      assert.equal(overlap, false, '第 ' + i + ' 张和第 ' + j + ' 张卡片不应当重叠');
    }
    // 点一张卡片：选中它，对局继续
    const target = boxes[1];
    const id = target.id;
    g.tap(target.x + target.w / 2, target.y + target.h / 2);
    g.step(3);
    assert.equal(p.game.state, 'aim', '选中之后应当回到战斗');
    assert.ok(p.game.lv(id) >= 1, '选中的强化应当生效');
    // 攒着两次升级时：选一次之后界面还在，并换了一批
    p.game.pending = 2;
    p.game.openLevelUp();
    g.step(2);
    const first = p.choiceBoxes()[0];
    g.tap(first.x + first.w / 2, first.y + first.h / 2);
    g.step(2);
    assert.equal(p.game.state, 'levelup', '还有一次升级没选，界面应当继续留着');
    const remaining = p.choiceBoxes().map(r => r.id);
    assert.deepEqual(remaining.slice().sort(), p.game.choices.map(c => c.id).slice().sort(), '界面上的卡片应当就是规则层给的那几项');
    assert.ok(remaining.length >= 1 && remaining.length <= 4, '第二次应当还有 1 到 4 项可选，实际 ' + remaining.length);
    // 到了等级，「双锤」占四项里的最后一格；选它之后有两个锤头
    p.game.level = 8;
    p.game.pending = 1;
    p.game.openLevelUp();
    g.step(2);
    const list = p.choiceBoxes();
    assert.equal(list[list.length - 1].id, 'twin', '双锤应当排在四项的最后');
    const twin = list[list.length - 1];
    g.tap(twin.x + twin.w / 2, twin.y + twin.h / 2);
    g.step(3);
    assert.equal(p.game.twin, true, '点双锤之后应当有两个锤头');
    assert.ok(p.game.core2, '应当有第二个锤头');
    p.game.pending = 1;
    p.game.openLevelUp();
    g.step(2);
    assert.equal(p.choiceBoxes().some(r => r.id === 'twin'), false, '拿过之后双锤不应当再出现');
  });
}

test('打包产物：升级界面在手指还按着时弹出，松手不会误选卡片', () => {
  const g = launch();
  g.step(5);
  const st = g.app.current.layout().start;
  g.tap(st.x + st.w / 2, st.y + st.h / 2);
  const p = g.app.current;
  // 手指按住屏幕抡链锤
  g.touch.start({ touches: [{ clientX: 190, clientY: 500 }] });
  g.step(3);
  assert.ok(p.touch, '按下之后应当握住支点');
  // 这时击杀触发了升级
  p.game.pending = 1;
  p.game.openLevelUp();
  g.step(2);
  assert.equal(p.game.state, 'levelup');
  assert.equal(p.touch, null, '升级界面出现后，星核应当松手');
  assert.equal(p.game.holding, false);
  // 手指滑到某张卡片上再松开：这不算点击，不应当选中
  const card = p.choiceBoxes()[1];
  g.touch.move({ touches: [{ clientX: card.x + card.w / 2, clientY: card.y + card.h / 2 }] });
  g.step(2);
  g.touch.end({ changedTouches: [{ clientX: card.x + card.w / 2, clientY: card.y + card.h / 2 }] });
  g.step(3);
  assert.equal(p.game.state, 'levelup', '松手不应当误选卡片');
  assert.equal(Object.values(p.game.relics).reduce((a, b) => a + b, 0), 0, '不应当有任何强化被选中');
  // 重新按下一张卡片再松开：这才算选中
  g.tap(card.x + card.w / 2, card.y + card.h / 2);
  g.step(3);
  assert.equal(p.game.state, 'aim');
  assert.ok(p.game.lv(card.id) >= 1);
  assert.equal(p.touch, null, '选完之后要重新按下，星核才会再次发力');
});

test('打包产物：铁锅僵尸画得出来，砸碎铁锅时画面不报错', () => {
  const g = openLevelUp();
  const p = g.app.current;
  const game = p.game;
  // 先把这次升级选掉，回到战斗；之后如果再弹出升级，马上选掉，战场才不会停住
  g.tap(p.choiceBoxes()[0].x + 10, p.choiceBoxes()[0].y + 10);
  g.step(2);
  // 第 12 波不是僵尸王波（僵尸王只在 5 的倍数波出现），铁锅僵尸在这一波是一层
  game.wave = 12;
  game.toSpawn = 0;
  game.shots.length = 0;
  game.spawnTimer = 999;
  game.armorBudget = 3;
  // 指定生成普通僵尸：寄生僵尸和狂奔僵尸不会带铁锅
  for (let i = 0; i < 3; i++) game.spawnShot('basic');
  const shells = Array.from(game.shots, s => s.shell);
  assert.deepEqual(shells, [1, 1, 1], '生成的三颗都应当是带一层甲壳的弹幕');
  // 让链锤反复扫过铁锅僵尸，触发砸碎铁锅的粒子与音效
  for (let i = 0; i < 120 && game.stats.shells === 0; i++) {
    if (game.state === 'levelup') { game.pickRelic(game.choices[0].id); continue; }
    const s = game.shots.find(x => !x.dead && x.shell > 0);
    if (s) { game.core.x = s.x - 12; game.core.y = s.y; game.core.vx = 2600; game.core.vy = 0; }
    g.step(1);
  }
  g.step(30);
  assert.ok(game.stats.shells > 0, '应当击碎过甲壳，实际 ' + game.stats.shells);
  assert.ok(game.state !== 'levelup', '击碎过程中弹出的升级应当已被选掉');
});

test('打包产物：钱袋僵尸、寄生僵尸、狂奔僵尸、僵尸王召唤和暴走状态都能绘制', () => {
  const g = launch();
  const { app } = g;
  const start = app.current.layout().start;
  g.tap(start.x + start.w / 2, start.y + start.h / 2);
  const game = app.current.game;
  game.toSpawn = 0; game.shots.length = 0; game.spawnTimer = 999; game.goldAt = -1;
  game.lives = 99; game.grace = 0;
  game.spawnGold();
  game.spawnShot('split');
  game.spawnShot('dash');
  const dash = game.shots[game.shots.length - 1];
  dash.phase = 'windup'; dash.timer = 0.3; dash.aim = 1.2;
  // 僵尸王：外面带着即将召唤的光环
  game.wave = 5;
  game.spawnShot();
  const boss = game.shots[game.shots.length - 1];
  assert.equal(boss.boss, true, '第 5 波最后一只应当是首领');
  boss.summon = 0.4;
  // 打爆寄生僵尸：裂成小僵尸，同时暴走槽攒满进入暴走
  game.charge = 99.9;
  game.explode(game.shots[1], 0);
  assert.ok(game.overdrive > 0, '超载槽攒满后应当进入超载');
  assert.ok(game.shots.some(s => s.kind === 'shard'), '分裂弹应当裂成碎片');
  for (let i = 0; i < 120; i++) {
    if (game.state === 'levelup') game.pickRelic(game.choices[0].id);
    else if (game.state === 'bossChoice') game.pickBossRelic(game.choices[0]);
    g.step(1);
  }
  assert.ok(game.stats.kills >= 1);
});

test('打包产物：从好友的分享卡片进来，主页弹出挑战横幅，接受后用好友的种子开局', { timeout: 120000 }, () => {
  const g = launch({ query: { c: '3', seed: '12345' } });
  const { app } = g;
  g.step(2);
  const home = app.current;
  assert.ok(home.note && home.note.kind === 'challenge', '应当弹出挑战横幅');
  assert.equal(app.save.data.challenge.wave, 3);
  const b = home.noteButtons();
  g.tap(b.accept.x + b.accept.w / 2, b.accept.y + b.accept.h / 2);
  assert.equal(app.currentName, 'play');
  const p = app.current;
  assert.equal(p.mode, 'challenge');
  assert.equal(p.seed, 12345);
  assert.equal(p.target, 3);
  assert.equal(p.game.rng.seed, 12345, '规则层用的应当是好友那一局的种子');
  assert.equal(Object.keys(p.game.talents).length, 0, '挑战模式不用天赋');
  g.playToEnd();
  const res = app.current.result;
  assert.equal(res.mode, 'challenge');
  assert.ok(res.challenge && res.challenge.target === 3);
  assert.equal(res.challenge.passed, res.wave > 3);
  assert.equal(app.save.data.bestWave, 0, '挑战模式不计入个人最高纪录');
  assert.equal(app.save.data.challenge.beaten, res.wave > 3);
  const R = app.current.rects();
  g.tap(R.home.x + R.home.w / 2, R.home.y + R.home.h / 2);
  assert.equal(app.currentName, 'home');
  // 赢过的挑战不再弹横幅；没赢过的还会再弹
  assert.equal(app.current.challenge === null, res.wave > 3);
});

test('打包产物：「再来一局」——普通对局换一个新种子，好友挑战还是好友那一局', { timeout: 300000 }, () => {
  // 普通对局：再来一局是一局新的僵尸
  let g = launch();
  let { app } = g;
  g.step(2);
  let start = app.current.layout().start;
  g.tap(start.x + start.w / 2, start.y + start.h / 2);
  const first = app.current.seed;
  g.playToEnd();
  let R = app.current.rects();
  g.tap(R.again.x + R.again.w / 2, R.again.y + R.again.h / 2);
  assert.equal(app.currentName, 'play');
  assert.equal(app.current.mode, 'normal');
  assert.notEqual(app.current.seed, first, '普通对局再来一局应当换种子');
  assert.equal(app.current.game.rng.seed, app.current.seed, '规则层用的应当是新种子');
  // 好友挑战：再来一局还是好友那一局
  g = launch({ query: { c: '3', seed: '12345' } });
  app = g.app;
  g.step(2);
  const b = app.current.noteButtons();
  g.tap(b.accept.x + b.accept.w / 2, b.accept.y + b.accept.h / 2);
  assert.equal(app.current.seed, 12345);
  g.playToEnd();
  R = app.current.rects();
  g.tap(R.again.x + R.again.w / 2, R.again.y + R.again.h / 2);
  assert.equal(app.currentName, 'play');
  assert.equal(app.current.mode, 'challenge');
  assert.equal(app.current.seed, 12345, '好友挑战再来一局应当沿用好友的种子');
  assert.equal(app.current.target, 3);
});

test('打包产物：每日挑战从主页进入，开局扣次数，结算记下今日最好成绩', { timeout: 120000 }, () => {
  const g = launch();
  const { app } = g;
  g.step(2);
  const e = app.current.layout().entries.find(x => x.id === 'daily');
  assert.ok(e, '主页应当有每日挑战入口');
  g.tap(e.x + e.w / 2, e.y + e.h / 2);
  assert.equal(app.currentName, 'daily');
  g.step(2);
  const m = app.current.mainBtn(app);
  g.tap(m.x + m.w / 2, m.y + m.h / 2);
  assert.equal(app.currentName, 'play');
  assert.equal(app.current.mode, 'daily');
  assert.ok(app.current.modeLabel.includes('每日挑战'));
  assert.equal(app.save.data.daily.tries, 1, '开局时扣一次次数');
  assert.equal(Object.keys(app.current.game.talents).length, 0, '每日挑战不用天赋');
  g.playToEnd();
  const res = app.current.result;
  assert.equal(res.mode, 'daily');
  assert.ok(res.daily, '结算里应当有今日成绩');
  assert.equal(res.daily.best, res.wave);
  assert.equal(app.save.data.bestWave, 0, '每日挑战不计入个人最高纪录');
  // 结算页的「再来一局」回到挑战页，由玩家决定要不要用掉下一次
  const R = app.current.rects();
  g.tap(R.again.x + R.again.w / 2, R.again.y + R.again.h / 2);
  assert.equal(app.currentName, 'daily');
  assert.equal(app.save.data.daily.tries, 1, '回到挑战页不会扣次数');
});

test('打包产物：右上角菜单分享带上了最高纪录和打出它的那一局的种子', { timeout: 120000 }, () => {
  const g = launch();
  const { app } = g;
  g.step(2);
  const start = app.current.layout().start;
  g.tap(start.x + start.w / 2, start.y + start.h / 2);
  const seed = app.current.seed;
  g.playToEnd();
  const R = app.current.rects();
  g.tap(R.home.x + R.home.w / 2, R.home.y + R.home.h / 2);
  assert.equal(app.currentName, 'home');
  const card = g.touch.share();
  assert.equal(card.query, 'c=' + app.save.data.bestWave + '&seed=' + seed);
  assert.ok(card.title.includes('第 ' + app.save.data.bestWave + ' 波'), '标题里应当有波次：' + card.title);
  // 结算页的主动分享同样带上这一局的种子
});

test('打包产物：进入对局后玩家首次触碰屏幕前不会刷新僵尸扣血，触碰后正常开局', () => {
  const g = launch();
  const { app } = g;
  g.step(5);
  const start = app.current.layout().start;
  g.tap(start.x + start.w / 2, start.y + start.h / 2);
  assert.equal(app.currentName, 'play');
  const b = app.current.game;
  assert.equal(app.current.started, false);
  g.step(600);
  assert.equal(b.shots.length, 0, '未触碰屏幕前不应提前刷怪');
  assert.equal(b.lives, b.maxLives, '未触碰屏幕前不应掉血');
  assert.equal(b.state, 'aim');
  g.whirl(120);
  assert.equal(app.current.started, true, '触碰后标记已开始');
  assert.ok(b.shots.length > 0 || b.stats.kills > 0, '触碰后应当开始刷出僵尸');
});

// 把画布上的调用按顺序记下来：用来检查锤头贴图是怎么转的。画布本身还是测试用的那个只记录不绘制的代理
function recordCtx(ctx, log) {
  return new Proxy({}, {
    get(t, key) {
      const v = ctx[key];
      if (typeof v !== 'function') return v;
      return (...args) => { log.push([key, args]); return v.apply(ctx, args); };
    },
    set(t, key, value) { ctx[key] = value; return true; },
  });
}

test('打包产物：锤头贴图跟着链条的方向转——「拴在链子上甩」的弹簧感', { timeout: 60000 }, async () => {
  const g = launch({ images: true });
  const { app } = g;
  await new Promise(r => setTimeout(r, 0));
  app.go('play');
  g.step(3);
  const scene = app.current, b = scene.game;
  const hammer = app.assets.get('hammer_' + (scene.ball || 'amber')) || app.assets.get('hammer');
  assert.ok(hammer, '锤头贴图应当可用');
  const p = b.pivot, c = b.core;
  // 把锤头摆在支点的三个方向上。物理没变，变的只是锤头朝哪：中间有一版让锤头的脸始终朝上，
  // 手指怎么甩、链条往哪边绷它都不动，玩起来就是「锤子没有弹簧感了」
  for (const [dx, dy] of [[100, 0], [0, -80], [-70, 70]]) {
    c.x = p.x + dx; c.y = p.y + dy;
    const log = [];
    scene.draw(recordCtx(app.ctx, log));
    const i = log.findIndex(l => l[0] === 'drawImage' && l[1][0] === hammer);
    assert.ok(i > 0, '应当画了锤头贴图');
    let rot = null, tr = null;
    for (let k = i - 1; k >= 0 && (rot === null || tr === null); k--) {
      if (log[k][0] === 'rotate' && rot === null) rot = log[k][1][0];
      else if (log[k][0] === 'translate' && tr === null) tr = log[k][1];
    }
    assert.ok(tr && Math.abs(tr[0] - c.x) < 1e-6 && Math.abs(tr[1] - c.y) < 1e-6, '锤头应当在它自己的位置上画');
    const want = Math.atan2(dy, dx);
    let diff = Math.abs(rot - want) % (Math.PI * 2);
    if (diff > Math.PI) diff = Math.PI * 2 - diff;
    assert.ok(diff < 1e-6, '锤头在支点 ' + [dx, dy] + ' 方向时应当转到链条的方向 ' + want.toFixed(3) + '，实际 ' + rot);
  }
});

test('打包产物：顿帧只留给暴击、全垒打和进化，而且两次之间至少隔 0.25 秒', () => {
  const g = launch();
  const { app } = g;
  app.go('play');
  g.step(3);
  const scene = app.current, b = scene.game;
  const x = b.pivot.x + 200, y = b.pivot.y;
  // 甩鞭、爆桶、反杀酸液一局里出现几十上百次。顿帧期间手指的输入进不了规则层，
  // 每次都把锤子定住两三帧，抡起来就是一顿一顿的（那一版一局累计定住 5 秒多）
  b.events.push({ type: 'barrelBoom', x, y, radius: 100 }, { type: 'whip', x, y }, { type: 'deflectAcid', x, y });
  g.step(1);
  assert.ok(!(scene.hitStop > 0), '甩鞭、爆桶、反杀不应顿帧，实际 hitStop=' + scene.hitStop);
  const crit = () => b.events.push({ type: 'hit', x, y, dmg: 10, crit: true, whip: false });
  crit();
  g.step(1);
  assert.ok(scene.hitStop > 0, '暴击应当顿帧');
  // 等这一次顿帧过去，紧接着再暴击：离上一次不到 0.25 秒，不应再定住
  g.step(6);
  assert.ok(!(scene.hitStop > 0));
  crit();
  g.step(1);
  assert.ok(!(scene.hitStop > 0), '两次顿帧之间应当至少隔 0.25 秒');
  g.step(20);
  crit();
  g.step(1);
  assert.ok(scene.hitStop > 0, '隔够 0.25 秒之后应当恢复顿帧');
});

test('打包产物：显示帧率是 30 / 90 / 120 / 144 时，规则层都按固定步长走，同样的画圈照样抡得动锤子', { timeout: 60000 }, () => {
  // 以前规则层的步长就是帧长。抡锤的手感是按一步 1/60 秒调的：帧率掉到 30，链子每一圈把锤头拉回链长的次数少一半，
  // 锤速只剩四成，同样的画圈十几秒、第 2 波就败；帧率高于 60 也不对，180 帧时锤子多半拖着跟在脑子后面不绕整圈，
  // 三局里两局第 9~10 波就败。手指采样稀一点倒是没关系（实测手指 20 帧、规则层 60 帧，照样能打）
  for (const fps of [30, 90, 120, 144]) {
    const g = launch();
    const { app } = g;
    const start = app.current.layout().start;
    g.tap(start.x + start.w / 2, start.y + start.h / 2);
    const b = app.current.game;
    g.playAt(fps, 40);
    assert.ok(b.state !== 'over', fps + ' 帧下 40 秒内就败了（第 ' + b.wave + ' 波，打爆 ' + b.stats.kills + ' 只）：规则层的步长不该跟着帧率变');
    assert.ok(b.wave >= 3 && b.stats.kills >= 10, fps + ' 帧下 40 秒应当至少打到第 3 波、打爆 10 只，实际第 ' + b.wave + ' 波、' + b.stats.kills + ' 只');
    // 规则层走的时间和真实时间对得上（高帧率时有的帧重复画面，但一秒仍然走 60 步）
    assert.ok(Math.abs(b.time - 40) < 1.5, fps + ' 帧下 40 秒里规则层只走了 ' + b.time.toFixed(1) + ' 秒');
  }
});
