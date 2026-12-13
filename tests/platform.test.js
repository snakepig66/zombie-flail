// 平台适配层的测试：浏览器与微信两种环境下的存储、输入、广告、分享。
// 微信环境用一个假的 wx 对象来模拟。

import { test } from 'node:test';
import assert from 'node:assert/strict';

const { createPlatform } = await import('../src/core/platform.js');

// 安装一个假的浏览器环境
function browser() {
  const store = {};
  const listeners = {};
  const canvas = {
    width: 0, height: 0,
    getContext: () => null,
    addEventListener: (name, fn) => { listeners[name] = fn; },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 375, height: 667 }),
  };
  delete globalThis.wx;
  const docListeners = {};
  globalThis.document = {
    getElementById: () => canvas,
    addEventListener: (name, fn) => { (docListeners[name] = docListeners[name] || []).push(fn); },
    dispatchEvent: ev => { for (const fn of docListeners[ev.type] || []) fn(ev); return true; },
  };
  globalThis.window = { devicePixelRatio: 2, addEventListener: () => {} };
  globalThis.location = { search: '?from=test' };
  globalThis.localStorage = {
    getItem: k => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: k => { delete store[k]; },
  };
  return { platform: createPlatform(), store, listeners, canvas };
}

// 安装一个假的微信环境
function wechat(opts) {
  const o = opts || {};
  const store = {};
  const touch = {};
  let adCallback = null;
  let adShows = 0;
  for (const k of ['document', 'window', 'location', 'localStorage']) delete globalThis[k];
  globalThis.wx = {
    createCanvas: () => ({ width: 0, height: 0, getContext: () => null }),
    getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, pixelRatio: 3, safeArea: { top: 47, bottom: 810, left: 0, right: 390 } }),
    getMenuButtonBoundingClientRect: () => ({ top: 48, bottom: 80, left: 281, right: 368, width: 87, height: 32 }),
    getStorageSync: k => (k in store ? store[k] : ''),
    setStorageSync: (k, v) => { store[k] = v; },
    removeStorageSync: k => { delete store[k]; },
    onTouchStart: fn => { touch.start = fn; },
    onTouchMove: fn => { touch.move = fn; },
    onTouchEnd: fn => { touch.end = fn; },
    onTouchCancel: fn => { touch.cancel = fn; },
    onHide: fn => { touch.hide = fn; },
    onShow: fn => { touch.show = fn; },
    onShareAppMessage: fn => { touch.share = fn; },
    showShareMenu: () => {},
    // 与真实接口一致：卡片内容和回调在同一个对象里
    shareAppMessage: opts => { touch.shared = { title: opts.title, imageUrl: opts.imageUrl, query: opts.query }; if (opts.success) opts.success({}); },
    setUserCloudStorage: o => { touch.cloud = o; },
    getLaunchOptionsSync: () => ({ query: { from: 'friend' } }),
    vibrateShort: () => { touch.vibrated = (touch.vibrated || 0) + 1; },
    vibrateLong: () => { touch.vibratedLong = (touch.vibratedLong || 0) + 1; },
    showToast: o => { touch.toast = o; },
    showModal: opts => { touch.modal = opts; if (opts.success) setTimeout(() => opts.success({ confirm: true }), 0); },
  };
  if (o.interstitial) {
    wx.createInterstitialAd = () => ({
      onClose: fn => { touch.interClose = fn; },
      onError: fn => { touch.interError = fn; },
      show: () => Promise.resolve(),
    });
  }
  if (o.adUnit) {
    wx.createRewardedVideoAd = () => ({
      onClose: fn => { adCallback = fn; },
      onError: fn => { touch.adError = fn; },
      show: () => { adShows++; return Promise.resolve(); },
      load: () => Promise.resolve(),
    });
  }
  const platform = createPlatform();
  return { platform, store, touch, finishAd: ended => adCallback && adCallback({ isEnded: ended }), adShows: () => adShows };
}

test('浏览器：识别为非微信环境，读启动参数', () => {
  const { platform } = browser();
  assert.equal(platform.isWechat, false);
  assert.deepEqual(platform.launchQuery(), { from: 'test' });
});

test('浏览器：存储的写入、读取、删除与默认值', () => {
  const { platform } = browser();
  assert.equal(platform.read('nothing', 'fallback'), 'fallback');
  platform.write('key', { a: 1 });
  assert.deepEqual(platform.read('key', null), { a: 1 });
  platform.remove('key');
  assert.equal(platform.read('key', 'gone'), 'gone');
});

test('浏览器：损坏的存储数据不会让游戏崩溃', () => {
  const { platform, store } = browser();
  store.key = '{not valid json';
  assert.equal(platform.read('key', 'safe'), 'safe');
});

test('浏览器：指针事件被换算成画布坐标后交给游戏', () => {
  const { platform, listeners } = browser();
  platform.createCanvas();
  const got = [];
  platform.onPointer({ down: (x, y) => got.push('down ' + x + ',' + y), move: () => got.push('move'), up: () => got.push('up'), cancel: () => got.push('cancel') });
  listeners.pointerdown({ preventDefault() {}, clientX: 10, clientY: 20, pointerId: 1 });
  listeners.pointermove({ clientX: 11, clientY: 21 });
  listeners.pointerup({ clientX: 11, clientY: 21 });
  listeners.pointercancel({});
  assert.deepEqual(got, ['down 10,20', 'move', 'up', 'cancel']);
});

test('浏览器：没有广告，分享直接视为成功', async () => {
  const { platform } = browser();
  platform.configAds({ rewarded: 'some-id' });
  assert.equal(platform.hasRewardedAd(), false);
  assert.equal(await platform.showRewardedAd(), false);
  assert.equal(await platform.share({ title: 'x' }), true);
  assert.equal(await platform.confirm('标题', '内容'), false);
});

test('微信：识别为微信环境，安全区避开胶囊按钮', () => {
  const { platform } = wechat();
  const size = platform.getSize();
  assert.equal(platform.isWechat, true);
  assert.equal(size.width, 390);
  // 安全区顶部是 47，但胶囊按钮的底部在 80，所以取较大的 80 + 8
  assert.equal(size.safeTop, 88);
  assert.equal(size.safeBottom, 34);
  assert.equal(size.capsuleRight, 390 - 281 + 8);
});

test('微信：像素比再高也只按 3 倍渲染', () => {
  const { platform } = wechat();
  assert.equal(platform.getSize().dpr, 3);
});

test('微信：存储直接存对象，空字符串视为没有存档', () => {
  const { platform } = wechat();
  assert.equal(platform.read('none', 'fallback'), 'fallback');
  platform.write('save', { coins: 5 });
  assert.deepEqual(platform.read('save', null), { coins: 5 });
  platform.remove('save');
  assert.equal(platform.read('save', 'fallback'), 'fallback');
});

test('微信：触摸事件交给游戏', () => {
  const { platform, touch } = wechat();
  const got = [];
  platform.onPointer({ down: (x, y) => got.push('down ' + x + ',' + y), move: () => got.push('move'), up: () => got.push('up'), cancel: () => got.push('cancel') });
  touch.start({ touches: [{ clientX: 5, clientY: 6 }] });
  touch.move({ touches: [{ clientX: 7, clientY: 8 }] });
  touch.end({ changedTouches: [{ clientX: 7, clientY: 8 }] });
  touch.cancel({});
  assert.deepEqual(got, ['down 5,6', 'move', 'up', 'cancel']);
});

test('微信：没有配置广告位时，入口隐藏且不会发起广告', async () => {
  const { platform, adShows } = wechat({ adUnit: true });
  platform.configAds({});
  assert.equal(platform.hasRewardedAd(), false);
  assert.equal(await platform.showRewardedAd(), false);
  assert.equal(adShows(), 0);
});

test('微信：配置了广告位后，看完视频才发奖', async () => {
  const { platform, finishAd, adShows } = wechat({ adUnit: true });
  platform.configAds({ rewarded: 'ad-123' });
  assert.equal(platform.hasRewardedAd(), true);
  const pending = platform.showRewardedAd();
  assert.equal(adShows(), 1);
  finishAd(true);
  assert.equal(await pending, true, '完整看完应当发奖');
});

test('微信：中途关闭视频不发奖', async () => {
  const { platform, finishAd } = wechat({ adUnit: true });
  platform.configAds({ rewarded: 'ad-123' });
  const pending = platform.showRewardedAd();
  finishAd(false);
  assert.equal(await pending, false, '没看完不应发奖');
});

test('微信：广告加载失败时不发奖，也不会一直等着', async () => {
  const { platform, touch } = wechat({ adUnit: true });
  platform.configAds({ rewarded: 'ad-123' });
  const pending = platform.showRewardedAd();
  touch.adError(new Error('no fill'));
  assert.equal(await pending, false);
});

test('微信：一次广告还没结束就再次触发，不会重复弹出', async () => {
  const { platform, finishAd, adShows } = wechat({ adUnit: true });
  platform.configAds({ rewarded: 'ad-123' });
  const first = platform.showRewardedAd();
  const second = await platform.showRewardedAd();
  assert.equal(second, false, '第二次应当直接判为未完成');
  assert.equal(adShows(), 1, '不应当弹出第二个广告');
  finishAd(true);
  assert.equal(await first, true);
});

test('微信：激励视频组件只创建一次并反复使用', async () => {
  const { platform, finishAd } = wechat({ adUnit: true });
  let created = 0;
  const original = wx.createRewardedVideoAd;
  wx.createRewardedVideoAd = () => { created++; return original(); };
  platform.configAds({ rewarded: 'ad-123' });
  const a = platform.showRewardedAd(); finishAd(true); await a;
  const b = platform.showRewardedAd(); finishAd(true); await b;
  assert.equal(created, 1);
});

test('微信：插屏广告关闭后视为已展示，六十秒内不再弹出', async () => {
  const { platform, touch } = wechat({ interstitial: true });
  assert.equal(await platform.showInterstitial(), false, '没有配置广告位时不应弹出');
  platform.configAds({ interstitial: 'inter-1' });
  const first = platform.showInterstitial();
  touch.interClose();
  assert.equal(await first, true, '广告关闭后应当返回已展示');
  assert.equal(await platform.showInterstitial(), false, '间隔太短不应再次弹出');
});

test('微信：插屏广告出错时判为未展示', async () => {
  const { platform, touch } = wechat({ interstitial: true });
  platform.configAds({ interstitial: 'inter-1' });
  const pending = platform.showInterstitial();
  touch.interError(new Error('no fill'));
  assert.equal(await pending, false);
});

test('微信：主动分享与被动分享都返回分享卡片', async () => {
  const { platform, touch } = wechat();
  platform.setupShare(() => ({ title: '卡片标题', query: 'a=1' }));
  assert.equal(await platform.share({ title: '主动分享' }), true);
  assert.equal(touch.shared.title, '主动分享');
  assert.deepEqual(touch.share(), { title: '卡片标题', imageUrl: '', query: 'a=1' });
});

test('微信：上报排行榜成绩', () => {
  const { platform, touch } = wechat();
  platform.setLeaderboardScore('best_wave', 12);
  const entry = touch.cloud.KVDataList[0];
  assert.equal(entry.key, 'best_wave');
  assert.equal(JSON.parse(entry.value).wxgame.score, 12);
});

test('微信：切到后台和回到前台的事件', () => {
  const { platform, touch } = wechat();
  let hidden = 0, shown = 0;
  platform.onHide(() => hidden++);
  platform.onShow(() => shown++);
  touch.hide(); touch.show(); touch.hide();
  assert.equal(hidden, 2);
  assert.equal(shown, 1);
});

test('微信：震动、提示、确认框', async () => {
  const { platform, touch } = wechat();
  platform.vibrate('light');
  platform.vibrate('heavy');
  assert.equal(touch.vibrated, 1);
  assert.equal(touch.vibratedLong, 1);
  platform.toast('提示');
  assert.equal(touch.toast.title, '提示');
  assert.equal(await platform.confirm('标题', '内容'), true, '确认框关闭后应当返回结果');
});

test('微信：缺少某个接口时安全降级，不抛错', () => {
  const { platform } = wechat();
  delete wx.getMenuButtonBoundingClientRect;
  assert.equal(platform.getSize().safeTop, 47, '取不到胶囊位置时按安全区顶部处理');
  delete wx.vibrateShort;
  delete wx.vibrateLong;
  platform.vibrate('heavy');
  delete wx.showToast;
  platform.toast('不应崩溃');
  delete wx.createRewardedVideoAd;
  assert.equal(platform.hasRewardedAd(), false);
});

test('浏览器：切到后台和回到前台的事件', () => {
  const { platform } = browser();
  let hidden = 0, shown = 0;
  platform.onHide(() => hidden++);
  platform.onShow(() => shown++);
  document.hidden = true;
  document.dispatchEvent({ type: 'visibilitychange' });
  document.hidden = false;
  document.dispatchEvent({ type: 'visibilitychange' });
  assert.equal(hidden, 1);
  assert.equal(shown, 1);
});

test('微信：刚看完激励视频，60 秒内不弹插屏', async () => {
  const { platform, touch, finishAd } = wechat({ adUnit: true, interstitial: true });
  platform.configAds({ rewarded: 'ad-123', interstitial: 'inter-1' });
  const realNow = Date.now;
  let now = 1700000000000;
  Date.now = () => now;
  try {
    const ad = platform.showRewardedAd();
    finishAd(true);
    assert.equal(await ad, true);
    const inter = platform.showInterstitial();
    assert.equal(await inter, false, '紧接着激励视频不应弹插屏');
    now += 61000;
    const later = platform.showInterstitial();
    touch.interClose();
    assert.equal(await later, true, '过了 60 秒就可以正常展示');
  } finally {
    Date.now = realNow;
  }
});
