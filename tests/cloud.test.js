// 云存档引导脚本的单元测试：在 vm 里模拟浏览器，不启动真实服务。
// 重点验证三件事：拉取完成前不加载 game.js、云端/本地以 lastSeen 较新的为准、写存档后能防抖推回云端。

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const code = readFileSync(new URL('../web/cloud.js', import.meta.url), 'utf8');
const KEY = 'marble_realm_save_v1';
const PID = 'zf_player_id';
const REMOTE_PLAYER = 'a'.repeat(32);

function makeEnv(opts = {}) {
  const entries = opts.local || {};
  const store = new Map(Object.entries(entries).map(([k, v]) => [k, String(v)]));
  const appended = [];
  const windowListeners = {};
  const documentListeners = {};
  const timers = [];
  const calls = [];

  const boot = { textContent: '' };
  const scriptEl = {
    getAttribute(name) {
      if (name === 'data-game') return 'game.js';
      if (name === 'data-api') return '/api';
      return null;
    },
  };
  const document = {
    currentScript: scriptEl,
    hidden: false,
    getElementById(id) { return id === 'boot' ? boot : null; },
    createElement(tag) {
      const el = { tag, src: '', onerror: null, appended: false };
      appended.push(el);
      return el;
    },
    body: {
      appendChild(el) { el.appended = true; },
    },
    addEventListener(type, fn) { (documentListeners[type] || (documentListeners[type] = [])).push(fn); },
  };
  const window = {
    crypto: {
      getRandomValues(arr) {
        for (let i = 0; i < arr.length; i++) arr[i] = (i * 17 + 3) & 255;
        return arr;
      },
    },
    addEventListener(type, fn) { (windowListeners[type] || (windowListeners[type] = [])).push(fn); },
  };
  const localStorage = {
    getItem(k) { return store.has(k) ? store.get(k) : null; },
    setItem(k, v) { store.set(k, String(v)); },
    removeItem(k) { store.delete(k); },
  };

  const fetch = (url, reqOpts = {}) => {
    calls.push({ url, opts: reqOpts });
    if (opts.fail) return Promise.reject(new Error('offline'));
    const method = reqOpts.method || 'GET';
    if (method === 'GET') {
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({
          ok: true,
          player: REMOTE_PLAYER,
          save: opts.remote === undefined ? null : opts.remote,
          updatedAt: opts.updatedAt || 0,
        }),
      });
    }
    return Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true }) });
  };
  fetch.calls = calls;

  const setTimeout = (fn, ms) => {
    const t = { fn, ms, cleared: false };
    timers.push(t);
    return t;
  };
  const clearTimeout = t => { if (t) t.cleared = true; };

  const context = {
    window, document, localStorage, fetch, setTimeout, clearTimeout,
    AbortController: undefined, // 走不依赖 AbortController 的兜底分支
    Date, JSON, Math, Number, Uint8Array, RegExp, String, console,
  };
  runInNewContext(code, context, { filename: 'cloud.js' });
  return { window, document, store, calls, timers, appended, boot, windowListeners, documentListeners };
}

async function settle() {
  for (let i = 0; i < 8; i++) await Promise.resolve();
}

test('云存档：先拉取，云端更新时覆盖本地，然后才加载 game.js', async () => {
  const env = makeEnv({
    local: { [KEY]: JSON.stringify({ version: 5, lastSeen: 100, coins: 1 }) },
    remote: { version: 5, lastSeen: 300, coins: 777 },
  });
  await settle();
  const local = JSON.parse(env.store.get(KEY));
  assert.equal(local.coins, 777, '云端较新时应当覆盖本地');
  assert.equal(env.store.get(PID), REMOTE_PLAYER, '服务端返回的玩家 id 应当记到本地');
  const game = env.appended.find(el => el.src === 'game.js');
  assert.ok(game && game.appended, '拉取完成后应当动态加载 game.js');
  assert.equal(env.boot.textContent, '正在同步存档…', '同步期间显示同步提示');
  const get = env.calls.find(c => (c.opts.method || 'GET') === 'GET');
  assert.match(get.opts.headers['X-Player'], /^[a-f0-9]{32}$/, '请求头里应当带 32 位十六进制玩家 id');
});

test('云存档：本地比云端新时保留本地，不拿旧存档覆盖玩家进度', async () => {
  const env = makeEnv({
    local: { [KEY]: JSON.stringify({ version: 5, lastSeen: 500, coins: 999 }) },
    remote: { version: 5, lastSeen: 300, coins: 777 },
  });
  await settle();
  assert.equal(JSON.parse(env.store.get(KEY)).coins, 999);
  assert.ok(env.appended.some(el => el.src === 'game.js'));
});

test('云存档：云端没有存档时保留本地，离线/失败也照常进入游戏', async () => {
  const env = makeEnv({
    local: { [KEY]: JSON.stringify({ version: 5, lastSeen: 500, coins: 5 }) },
    remote: null,
  });
  await settle();
  assert.equal(JSON.parse(env.store.get(KEY)).coins, 5);
  assert.ok(env.appended.some(el => el.src === 'game.js'));

  const offline = makeEnv({ fail: true, local: { [KEY]: JSON.stringify({ version: 5, lastSeen: 1, coins: 2 }) } });
  await settle();
  assert.ok(offline.appended.some(el => el.src === 'game.js'), '网络失败也要加载游戏');
  assert.equal(JSON.parse(offline.store.get(KEY)).coins, 2);
});

test('云存档：坏掉的本地 JSON 不阻塞启动，云端有存档就换掉它', async () => {
  const env = makeEnv({
    local: { [KEY]: '{oops' },
    remote: { version: 5, lastSeen: 400, coins: 12 },
  });
  await settle();
  assert.equal(JSON.parse(env.store.get(KEY)).coins, 12);
  assert.ok(env.appended.some(el => el.src === 'game.js'));
});

test('云存档：写存档后防抖推送，POST 带上存档内容和玩家 id', async () => {
  const save = { version: 5, lastSeen: 600, coins: 42 };
  const env = makeEnv({ local: { [KEY]: JSON.stringify(save) }, remote: null });
  await settle();

  env.window.__zfCloudPush();
  env.window.__zfCloudPush();   // 连续两次写存档，只应留下一个待触发的防抖定时器
  const pending = env.timers.filter(t => !t.cleared && t.ms === 1200);
  assert.equal(pending.length, 1, '防抖应当只保留最后一个定时器');
  pending[0].fn();
  await settle();

  const post = env.calls.find(c => c.opts.method === 'POST');
  assert.ok(post, '应当向 /api/save 推送存档');
  assert.equal(post.url, '/api/save');
  assert.equal(post.opts.headers['X-Player'], REMOTE_PLAYER);
  assert.deepEqual(JSON.parse(post.opts.body), { save });
  assert.equal(post.opts.keepalive, false);
});

test('云存档：页面已经在后台时写存档，立刻推送不等防抖', async () => {
  const save = { version: 5, lastSeen: 800, coins: 9 };
  const env = makeEnv({ local: { [KEY]: JSON.stringify(save) }, remote: null });
  await settle();
  env.document.hidden = true;
  env.window.__zfCloudPush();
  await settle();
  const post = env.calls.find(c => c.opts.method === 'POST');
  assert.ok(post, '后台写存档应当立刻推送');
  assert.equal(post.opts.keepalive, true);
  assert.equal(env.timers.filter(t => !t.cleared && t.ms === 1200).length, 0, '后台不应再留防抖定时器');
});

test('云存档：关页面时立刻推送，并带 keepalive', async () => {
  const save = { version: 5, lastSeen: 700, coins: 8 };
  const env = makeEnv({ local: { [KEY]: JSON.stringify(save) }, remote: null });
  await settle();
  env.windowListeners.pagehide[0]();
  await settle();
  const post = env.calls.find(c => c.opts.method === 'POST');
  assert.ok(post, '页面关闭时应当立刻推送');
  assert.equal(post.opts.keepalive, true);
  assert.deepEqual(JSON.parse(post.opts.body).save, save);
});

test('云存档：拉取失败时不盲目在启动后补推空存档或旧存档', async () => {
  const env = makeEnv({ fail: true, local: { [KEY]: JSON.stringify({ version: 5, lastSeen: 100, coins: 0 }) } });
  await settle();
  const fallback = env.timers.find(t => !t.cleared && t.ms === 2500);
  assert.ok(fallback, '启动后仍有兜底检查定时器');
  fallback.fn();
  await settle();
  assert.equal(env.calls.filter(c => c.opts.method === 'POST').length, 0, '拉取失败时绝不能盲推覆盖云端');
});

test('云存档：云端已不旧于本地时跳过启动补推；本地更新时才补推', async () => {
  const same = makeEnv({
    local: { [KEY]: JSON.stringify({ version: 5, lastSeen: 300, coins: 10 }) },
    remote: { version: 5, lastSeen: 300, coins: 10 },
  });
  await settle();
  const sameTimer = same.timers.find(t => !t.cleared && t.ms === 2500);
  assert.ok(sameTimer, '应当注册启动补推检查定时器');
  sameTimer.fn();
  await settle();
  assert.equal(same.calls.filter(c => c.opts.method === 'POST').length, 0, '云端与本地同新时不应多余 POST');

  const newer = makeEnv({
    local: { [KEY]: JSON.stringify({ version: 5, lastSeen: 900, coins: 55 }) },
    remote: { version: 5, lastSeen: 300, coins: 10 },
  });
  await settle();
  const newerTimer = newer.timers.find(t => !t.cleared && t.ms === 2500);
  assert.ok(newerTimer, '应当注册启动补推检查定时器');
  newerTimer.fn();
  await settle();
  const posts = newer.calls.filter(c => c.opts.method === 'POST');
  assert.equal(posts.length, 1, '本地确实比云端新时应当补推');
  assert.equal(JSON.parse(posts[0].opts.body).save.coins, 55);
});

test('云存档：force 重置立即推送并携带 force 标记，成功后自动复位', async () => {
  const resetSave = { version: 5, lastSeen: 100, coins: 0 };
  const env = makeEnv({ local: { [KEY]: JSON.stringify(resetSave) }, remote: { version: 5, lastSeen: 999, coins: 500 } });
  await settle();
  env.store.set(KEY, JSON.stringify(resetSave));
  env.window.__zfCloudPush({ force: true });
  await settle();
  const posts = env.calls.filter(c => c.opts.method === 'POST');
  assert.equal(posts.length, 1, '强制重置应立即推送不等防抖');
  assert.deepEqual(JSON.parse(posts[0].opts.body), { save: resetSave, force: true });

  env.window.__zfCloudPush();
  env.timers.filter(t => !t.cleared && t.ms === 1200)[0].fn();
  await settle();
  const post2 = env.calls.filter(c => c.opts.method === 'POST')[1];
  assert.equal(JSON.parse(post2.opts.body).force, undefined, '强制推送成功后下一笔应恢复普通推送');
});
