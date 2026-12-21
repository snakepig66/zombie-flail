// 网页版实机验证：用手机尺寸的浏览器打开 dist/index.html，用真实的触摸事件走一遍。
// 与 playthrough.mjs（调试页、鼠标）的区别：这里验证的是真正发布出去的那个页面——
// 铺满窗口的画布、触摸操作、窗口尺寸变化（手机地址栏收起）、存档、挑战链接、浏览器里的分享。
// 用法：node scripts/webcheck.mjs [宽=390] [高=844] [touch|mouse]
//   touch 触屏设备（手机、平板）：竖屏铺满窗口，横屏收窄成 9:16 并提示竖过来
//   mouse 电脑浏览器：窗口比 9:16 宽时画布保持 9:16、居中、整体放大
//   不写第三个参数时：竖屏窗口按 touch，横屏窗口按 mouse
// 需要先把本地服务器跑起来：node scripts/serve.mjs 5178

import { mkdirSync } from 'node:fs';

const pwCandidates = [
  process.env.PLAYWRIGHT_CORE,
  process.env.APPDATA ? process.env.APPDATA.replace(/\\/g, '/') + '/npm/node_modules/zcode-app-cli/node_modules/playwright-core/index.mjs' : '',
  'playwright-core',
].filter(Boolean);
let chromium;
for (const cand of pwCandidates) {
  try { ({ chromium } = await import(cand.startsWith('C:') ? 'file:///' + cand : cand)); break; } catch (e) { /* try next */ }
}
if (!chromium) { console.log('playwright-core not found; set PLAYWRIGHT_CORE'); process.exit(3); }

const W = Number(process.argv[2] || 390);
const H = Number(process.argv[3] || 844);
// 输入方式：竖屏窗口默认用触屏，横屏窗口默认用鼠标；第三个参数 touch / mouse 可以强制指定。
// 鼠标窗口里画布保持手机比例、居中并被 CSS 放大：游戏坐标和窗口坐标要换算
const mode = process.argv[4] || (W / H <= 1 ? 'touch' : 'mouse');
const desktop = mode === 'mouse';
const BASE = process.env.WEBCHECK_URL || 'http://127.0.0.1:5178/dist/index.html';
const outDir = process.env.WEBCHECK_OUT || '';
let failed = 0;
const ok = msg => console.log('ok   ' + msg);
const fail = msg => { console.log('FAIL ' + msg); failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  args: ['--disable-gpu-sandbox'],
});
// 大窗口用 1 倍像素比：没有显卡的无头浏览器按 3 倍渲染 1920×1080 的画布只有十几帧，测不准
const pixelRatio = Math.max(1, Math.min(3, Math.floor(4000000 / (W * H))));
const context = await browser.newContext({
  viewport: { width: W, height: H },
  deviceScaleFactor: pixelRatio,
  hasTouch: !desktop,
  isMobile: !desktop,
  permissions: ['clipboard-read', 'clipboard-write'],
});
const page = await context.newPage();
const errors = [];
const failedRequests = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
page.on('requestfailed', r => {
  const url = r.url();
  const err = r.failure() ? r.failure().errorText : '';
  // 云存档会在页面刷新 / 跳转 / 关闭时被浏览器中止（keepalive 也保不住已经开始的请求），属于预期，不算加载失败
  if (url.includes('/api/') && /ERR_ABORTED|ERR_CANCELED/.test(err)) return;
  failedRequests.push(url + ' ' + err);
});
page.on('response', r => { if (r.status() >= 400) failedRequests.push(r.status() + ' ' + r.url()); });

// 游戏逻辑坐标 → 窗口坐标（手机竖屏时画布铺满窗口，两者一致）
const toClient = async (x, y) => page.evaluate(([x, y]) => {
  const r = document.getElementById('game').getBoundingClientRect();
  const g = window.__game;
  return [r.left + (x / g.w) * r.width, r.top + (y / g.h) * r.height];
}, [x, y]);
const tap = async (x, y) => {
  const [cx, cy] = await toClient(x, y);
  if (desktop) { await page.mouse.click(cx, cy); await sleep(120); return; }
  await page.touchscreen.tap(cx, cy);
  await sleep(120);
};
const state = () => page.evaluate(() => {
  const a = window.__game, p = a.current;
  const out = { scene: a.currentName, w: a.w, h: a.h, overlay: null, state: null, wave: 0, kills: 0, coins: a.save.data.coins, assets: Object.keys(a.assets.images).length };
  if (a.currentName !== 'play' || !p || !p.game) return out;
  const b = p.game;
  out.overlay = p.overlay;
  out.state = b.state;
  out.wave = b.wave;
  out.kills = b.stats.kills;
  out.speed = Math.round(b.coreSpeed || 0);
  out.holding = !!p.touch;
  out.field = [b.field.left, b.field.right, b.field.top, b.field.bottom];
  if (p.overlay === 'result' || p.overlay === 'revive' || p.overlay === 'pause') {
    const R = p.rects();
    out.buttons = {};
    for (const k of ['again', 'double', 'home', 'revive', 'giveup', 'share', 'resume']) if (R[k]) out.buttons[k] = [R[k].x + R[k].w / 2, R[k].y + R[k].h / 2];
  } else if (b.state === 'levelup' || b.state === 'bossChoice') {
    out.cards = p.choiceBoxes().map(r => [r.x + r.w / 2, r.y + r.h / 2]);
  }
  return out;
});

// ---- 1. 启动 ----
await page.goto(BASE, { waitUntil: 'load' });
await page.waitForFunction('window.__game !== undefined', null, { timeout: 15000 });
await sleep(1500);
let st = await state();
if (st.scene !== 'home') fail('启动后应当在主页，实际是 ' + st.scene); else ok('网页版启动，停在主页');
const box = await page.evaluate(() => { const r = document.getElementById('game').getBoundingClientRect(); return { left: r.left, top: r.top, w: r.width, h: r.height, ratio: r.width / r.height }; });
// 页面按输入方式决定画布形状：触屏竖屏铺满，其余情况窗口比 9:16（或 1:1）宽就收窄成 9:16
const fills = desktop ? W / H <= 0.6 : W / H <= 1;
const aspectOk = () => st.w >= 320 && st.w <= 430 && Math.abs(st.w / st.h - box.ratio) < 0.005;
if (fills) {
  if (Math.abs(box.w - W) < 1 && Math.abs(box.h - H) < 1 && box.left < 1 && box.top < 1) ok('画布铺满窗口 ' + W + '×' + H);
  else fail('画布应当铺满窗口，实际是 ' + JSON.stringify(box));
  if (W <= 430 ? (st.w === W && st.h === H) : aspectOk()) ok('游戏按窗口尺寸排版：逻辑尺寸 ' + st.w + '×' + st.h);
  else fail('逻辑尺寸是 ' + st.w + '×' + st.h + '，窗口是 ' + W + '×' + H);
} else {
  if (Math.abs(box.ratio - 9 / 16) < 0.01 && Math.abs(box.h - H) < 1 && Math.abs(box.left + box.w / 2 - W / 2) < 1) ok('宽窗口 ' + W + '×' + H + '：画布保持 9:16 居中，显示 ' + Math.round(box.w) + '×' + Math.round(box.h));
  else fail('宽窗口里画布是 ' + JSON.stringify(box));
  if (aspectOk()) ok('游戏按手机宽度排版：逻辑尺寸 ' + st.w + '×' + st.h);
  else fail('逻辑尺寸是 ' + st.w + '×' + st.h + '，应当在 320~430 宽、宽高比与显示一致');
}
// 手机横着拿时提示竖过来；其余情况不显示
const rotateShown = await page.evaluate(() => { const el = document.getElementById('rotate'); return !!el && getComputedStyle(el).display !== 'none'; });
const wantRotate = !desktop && W / H > 1;
if (rotateShown === wantRotate) ok(wantRotate ? '手机横着拿时显示「请把手机竖过来玩」' : '竖屏与电脑窗口不显示横屏提示');
else fail('横屏提示的显示状态是 ' + rotateShown + '，应当是 ' + wantRotate);
if (st.assets >= 40) ok('素材加载完成 ' + st.assets + ' 张');
else fail('素材只加载了 ' + st.assets + ' 张');
const bootGone = await page.evaluate(() => !document.getElementById('boot'));
if (bootGone) ok('加载提示已撤掉'); else fail('加载提示没有撤掉');
if (outDir) await page.screenshot({ path: outDir + '/web_home.png' });

// ---- 2. 用触摸开始一局并抡起链锤 ----
const start = await page.evaluate(() => { const r = window.__game.current.layout().start; return [r.x + r.w / 2, r.y + r.h / 2]; });
await tap(start[0], start[1]);
st = await state();
if (st.scene === 'play') ok('点「开始游戏」进入对局'); else fail('点「开始游戏」后没有进入对局，实际是 ' + st.scene);

// 用 CDP 发真实的触摸序列（按下、移动、抬起），比 touchscreen.tap 更接近手指
const cdp = await context.newCDPSession(page);
// 手机：真实的触摸序列；电脑：真实的鼠标按住移动
let mouseDown = false;
const touch = async (type, x, y) => {
  const [cx, cy] = await toClient(x, y);
  if (desktop) {
    if (type === 'touchStart') { await page.mouse.move(cx, cy); await page.mouse.down(); mouseDown = true; }
    else if (type === 'touchMove') await page.mouse.move(cx, cy);
    else if (mouseDown) { await page.mouse.up(); mouseDown = false; }
    return;
  }
  await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: cx, y: cy, id: 1 }] });
};
// 手指按真实时间转圈，每秒 3.25 圈（和数值模拟里的机器人一样快：每 1/60 秒转 0.34 弧度），不受机器快慢、
// 每次移动的进程往返耗时影响。锤子每转一圈才把每个方向扫一遍，转得慢僵尸就会从轨道另一头穿过去：
// 以前每移动一次转 0.34 弧度，每秒只有 2.3 圈左右，机器人第 4~5 波就败，后面的流程虽然照常验证，对局却没打起来
const OMEGA = 0.34 * 60;
let pressedAt = 0;   // 这一次按下手指的时刻，角度从它算起
const fingerAngle = () => (Date.now() - pressedAt) / 1000 * OMEGA;
const whirl = async (cx, cy, frames) => {
  // 先按在圆心再转圈，和真人用摇杆一样。以前按在圆周上：摇杆的底座落在圆周上，推杆整体一直偏向一侧，
  // 脑子被推着一路走到场地边缘，场外进来的僵尸锤子够不着，机器人第 2 波就败了
  await touch('touchStart', cx, cy);
  pressedAt = Date.now();
  for (let i = 0; i < frames; i++) {
    const a = fingerAngle();
    await touch('touchMove', cx + Math.cos(a) * 54, cy + Math.sin(a) * 54);
    await sleep(16);
  }
};
let peak = 0;
// 转圈的圆心：游戏逻辑坐标（场地中央）。宽窗口里逻辑坐标和窗口坐标不一样，由 toClient 换算
const dims = await page.evaluate(() => [window.__game.w, window.__game.h]);
const cx = dims[0] / 2, cy = dims[1] * 0.52;
const whirlBegan = Date.now();
while (Date.now() - whirlBegan < 20000) {
  await whirl(cx, cy, 30);
  st = await state();
  peak = Math.max(peak, st.speed || 0);
  if (st.cards && st.cards.length) await tap(st.cards[0][0], st.cards[0][1]);
  if (st.kills > 0) break;     // 僵尸从场外走进来要几秒：抡到打爆第一只为止，最多 20 秒
}
const whirlSecs = (Date.now() - whirlBegan) / 1000;
await touch('touchEnd', 0, 0);
if (peak > 500) ok('用触摸按住画圈，链锤被抡起来，峰值速度 ' + peak);
else fail('用触摸画圈后链锤速度只有 ' + peak);
if (st.kills > 0) ok('抡了 ' + whirlSecs.toFixed(1) + ' 秒打爆了僵尸：' + st.kills + ' 只');
else fail('抡了 20 秒一只僵尸都没打爆');
if (outDir) await page.screenshot({ path: outDir + '/web_play.png' });

// ---- 3. 窗口尺寸变化（手机地址栏收起、横竖屏）----
await page.setViewportSize({ width: W, height: H - 90 });
await sleep(400);
st = await state();
const shortBox = await page.evaluate(() => { const r = document.getElementById('game').getBoundingClientRect(); return { left: r.left, top: r.top, w: r.width, h: r.height, ratio: r.width / r.height }; });
// 窗口变矮之后画布与逻辑尺寸的规则不变：铺满的仍然铺满，收窄的仍然保持 9:16
const shortFills = desktop ? W / (H - 90) <= 0.6 : W / (H - 90) <= 1;
if (shortFills) {
  if (Math.abs(shortBox.w - W) < 1 && Math.abs(shortBox.h - (H - 90)) < 1 && st.field && st.field[3] === st.h) ok('窗口变矮到 ' + (H - 90) + '，对局场地跟着变');
  else fail('窗口变矮后：画布 ' + JSON.stringify(shortBox) + '，逻辑高度 ' + st.h + '，场地 ' + JSON.stringify(st.field));
} else {
  if (Math.abs(shortBox.ratio - 9 / 16) < 0.01 && Math.abs(shortBox.h - (H - 90)) < 1 && Math.abs(st.w / st.h - shortBox.ratio) < 0.005 && st.field && st.field[3] === st.h) ok('窗口变矮到 ' + (H - 90) + '：画布保持 9:16（' + Math.round(shortBox.w) + '×' + Math.round(shortBox.h) + '），逻辑尺寸 ' + st.w + '×' + st.h);
  else fail('宽窗口变矮后：画布 ' + JSON.stringify(shortBox) + '，逻辑尺寸 ' + st.w + '×' + st.h + '，场地 ' + JSON.stringify(st.field));
}

const afterResize = await page.evaluate(() => {
  const g = window.__game.current.game;
  return { ok: Number.isFinite(g.pivot.x) && Number.isFinite(g.core.x) && Math.abs((g.view.bottom - g.view.top) * g.zoom - window.__game.h) < 1 };
});
if (afterResize.ok) ok('尺寸变化后视野与屏幕等高，位置都是有限数'); else fail('尺寸变化后状态不对：' + JSON.stringify(afterResize));
if (outDir) await page.screenshot({ path: outDir + '/web_play_short.png' });
await page.setViewportSize({ width: W, height: H });
await sleep(300);

// ---- 4. 打到结束，结算页的分享复制挑战链接 ----
// 认真抡 PLAY 毫秒（已经打过第一只僵尸王）之后松手，让僵尸把这一局打完：一局认真打要三五分钟，不能让验证脚本超时
const PLAY = 120000;
const began = Date.now();
let lastLog = 0;
let pressed = false;
let gaveUp = false;
while (Date.now() - began < 240000) {
  st = await state();
  if (st.scene !== 'play' || st.overlay === 'result' || st.overlay === 'revive') break;
  if (!gaveUp && Date.now() - began > PLAY) {
    gaveUp = true;
    if (pressed) { await touch('touchEnd', 0, 0); pressed = false; }
    console.log('…认真抡了 ' + Math.round(PLAY / 1000) + ' 秒（第 ' + st.wave + ' 波），松手让僵尸把这一局打完');
    continue;
  }
  if (st.cards && st.cards.length) { if (pressed) { await touch('touchEnd', 0, 0); pressed = false; } await tap(st.cards[0][0], st.cards[0][1]); continue; }
  if (!gaveUp && st.state === 'aim' && !st.holding && !pressed) { await whirl(cx, cy, 1); pressed = true; continue; }
  if (pressed) { const a = fingerAngle(); await touch('touchMove', cx + Math.cos(a) * 54, cy + Math.sin(a) * 54); await sleep(16); }
  else await sleep(100);
  if (Date.now() - lastLog > 15000) { lastLog = Date.now(); console.log('…进行中：第 ' + st.wave + ' 波，打爆 ' + st.kills + '，链锤速度 ' + st.speed); }
}
if (pressed) await touch('touchEnd', 0, 0);
st = await state();
if (st.overlay === 'result') ok('对局结束，停在结算页：第 ' + st.wave + ' 波，打爆 ' + st.kills);
else fail('没有走到结算页：' + st.scene + '/' + st.overlay + '/' + st.state);
// 结算后要回主页，这一局的种子先记下来（挑战链接的验证要用）
const runSeed = await page.evaluate(() => window.__game.current.seed);
const resultWave = st.wave;   // 这一局撑到的波次：回到主页后状态里就不再有了
if (outDir) await page.screenshot({ path: outDir + '/web_result.png' });

if (st.buttons && st.buttons.share) {
  await tap(st.buttons.share[0], st.buttons.share[1]);
  await sleep(500);
  const clip = await page.evaluate(() => navigator.clipboard.readText().catch(() => ''));
  const seed = await page.evaluate(() => window.__game.current.seed);
  const want = new URL(BASE).origin + new URL(BASE).pathname + '?c=' + resultWave + '&seed=' + seed;
  if (clip === want) ok('点分享后，挑战链接复制到了剪贴板：' + clip);
  else fail('剪贴板里是「' + clip + '」，应当是「' + want + '」');
} else fail('结算页没有分享按钮');
const noAd = await page.evaluate(() => {
  const R = window.__game.current.rects();
  return { double: !!R.double, revive: !!R.revive };
});
if (!noAd.double) ok('网页版没有广告：结算页没有「金币翻倍」按钮'); else fail('网页版不该有广告按钮');

// ---- 5. 回主页，存档写入 localStorage ----
if (st.buttons && st.buttons.home) { await tap(st.buttons.home[0], st.buttons.home[1]); await sleep(400); }
st = await state();
if (st.scene === 'home') ok('结算后回到主页'); else fail('点「回到主页」后场景是 ' + st.scene);
const saved = await page.evaluate(() => {
  const raw = localStorage.getItem('marble_realm_save_v1');
  return raw ? JSON.parse(raw) : null;
});
if (saved && saved.bestWave === resultWave && saved.coins === st.coins) ok('存档写入 localStorage：最高第 ' + saved.bestWave + ' 波，金币 ' + saved.coins);
else fail('存档不对：' + JSON.stringify(saved && { bestWave: saved.bestWave, coins: saved.coins }) + '，这一局第 ' + resultWave + ' 波、金币 ' + st.coins);

// ---- 6. 挑战链接：带着 c 和 seed 打开，弹出横幅，接受后用同一个种子 ----
const seed = runSeed;
const wave = resultWave;
const page2 = await context.newPage();
page2.on('pageerror', e => errors.push('pageerror(challenge): ' + e.message));
await page2.goto(BASE + '?c=' + wave + '&seed=' + seed, { waitUntil: 'load' });
await page2.waitForFunction('window.__game !== undefined', null, { timeout: 15000 });
await sleep(800);
const note = await page2.evaluate(() => {
  const a = window.__game, h = a.current;
  const ch = a.save.data.challenge;
  if (!h.note || h.note.kind !== 'challenge') return { ok: false, ch };
  const b = h.noteButtons();
  return { ok: true, ch, accept: [b.accept.x + b.accept.w / 2, b.accept.y + b.accept.h / 2] };
});
if (note.ok) ok('打开挑战链接弹出横幅：好友撑到了第 ' + note.ch.wave + ' 波');
else fail('打开挑战链接没有弹出横幅：' + JSON.stringify(note.ch));
if (outDir) await page2.screenshot({ path: outDir + '/web_challenge.png' });
if (note.ok) {
  const [ax, ay] = await page2.evaluate(([x, y]) => {
    const r = document.getElementById('game').getBoundingClientRect();
    const g = window.__game;
    return [r.left + (x / g.w) * r.width, r.top + (y / g.h) * r.height];
  }, [note.accept[0], note.accept[1]]);
  if (desktop) await page2.mouse.click(ax, ay); else await page2.touchscreen.tap(ax, ay);
  await sleep(400);
  const p = await page2.evaluate(() => { const s = window.__game.current; return { scene: window.__game.currentName, mode: s.mode, seed: s.seed, target: s.target, ruleSeed: s.game && s.game.rng.seed }; });
  if (p.scene === 'play' && p.mode === 'challenge' && p.seed === seed && p.ruleSeed === seed && p.target === wave) ok('接受挑战后用同一个种子开局（种子 ' + seed + '，目标第 ' + wave + ' 波）');
  else fail('接受挑战后的状态不对：' + JSON.stringify(p));
}
await page2.close();

// ---- 7. 云端存档：清掉 localStorage 后刷新，进度应当从 SQLite 存档服务拉回来 ----
const cloudUp = await page.evaluate(() => fetch('/api/health', { cache: 'no-store' })
  .then(r => r.json()).then(j => !!(j && j.ok)).catch(() => false));
if (!cloudUp) {
  console.log('skip 云端存档：本地没有启动存档 API（node server/save-api.mjs）');
} else {
  const stamp = 900000 + Math.floor(Math.random() * 99999);
  await page.evaluate(v => {
    const a = window.__game;
    a.save.data.coins = v;
    a.save.save();            // 写 localStorage，并触发 __zfCloudPush 防抖
    if (window.__zfCloudFlush) window.__zfCloudFlush();   // 测试里不等防抖，立刻推
  }, stamp);
  await sleep(1000);
  const uploaded = await page.evaluate(() => fetch('/api/save', { cache: 'no-store' })
    .then(r => r.json()).then(j => j && j.save ? j.save.coins : null).catch(() => null));
  if (uploaded === stamp) ok('存档推送到云端：金币 ' + stamp);
  else fail('云端没有收到刚写的存档：期望 ' + stamp + '，实际 ' + uploaded);

  // 只清 localStorage，保留 cookie：模拟清了站点数据，但匿名身份还在
  await page.evaluate(() => localStorage.clear());
  await page.goto(BASE, { waitUntil: 'load' });
  await page.waitForFunction('window.__game !== undefined', null, { timeout: 15000 });
  await sleep(800);
  const restored = await page.evaluate(() => ({
    coins: window.__game.save.data.coins,
    local: (() => { try { return JSON.parse(localStorage.getItem('marble_realm_save_v1')).coins; } catch (e) { return null; } })(),
  }));
  if (restored.coins === stamp && restored.local === stamp) ok('清掉本地存档后刷新，进度从云端恢复：金币 ' + stamp);
  else fail('云端恢复失败：游戏里 ' + restored.coins + '，localStorage 里 ' + restored.local + '，期望 ' + stamp);
}

if (failedRequests.length) fail('有请求失败：' + failedRequests.slice(0, 5).join('；'));
else ok('没有加载失败的请求');
if (errors.length) fail('页面报错：' + errors.slice(0, 5).join('；'));
else ok('页面没有报错');

await browser.close();
if (outDir) mkdirSync(outDir, { recursive: true });
console.log(failed ? '\n网页版实机验证失败（' + failed + ' 项）' : '\n网页版实机验证通过');
process.exitCode = failed ? 1 : 0;
