// 网页版实机验证：用手机尺寸的浏览器打开 dist/index.html，用真实的触摸事件走一遍。
// 与 playthrough.mjs（调试页、鼠标）的区别：这里验证的是真正发布出去的那个页面——
// 铺满窗口的画布、触摸操作、窗口尺寸变化（手机地址栏收起）、存档、挑战链接、浏览器里的分享。
// 用法：node scripts/webcheck.mjs [宽=390] [高=844]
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
const context = await browser.newContext({
  viewport: { width: W, height: H },
  deviceScaleFactor: 3,
  hasTouch: true,
  isMobile: true,
  permissions: ['clipboard-read', 'clipboard-write'],
});
const page = await context.newPage();
const errors = [];
const failedRequests = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
page.on('requestfailed', r => failedRequests.push(r.url() + ' ' + (r.failure() ? r.failure().errorText : '')));
page.on('response', r => { if (r.status() >= 400) failedRequests.push(r.status() + ' ' + r.url()); });

// 画布铺满窗口，游戏逻辑坐标和视口坐标一致
const tap = async (x, y) => {
  await page.touchscreen.tap(x, y);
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
if (st.w === W && st.h === H) ok('画布铺满窗口 ' + W + '×' + H + '，游戏按窗口尺寸排版');
else fail('画布尺寸是 ' + st.w + '×' + st.h + '，应当是 ' + W + '×' + H);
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
const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
const whirl = async (cx, cy, frames, startAngle) => {
  let a = startAngle || 0;
  await touch('touchStart', cx + Math.cos(a) * 54, cy + Math.sin(a) * 54);
  for (let i = 0; i < frames; i++) {
    a += 0.34;
    await touch('touchMove', cx + Math.cos(a) * 54, cy + Math.sin(a) * 54);
    await sleep(16);
  }
  return a;
};
let angle = 0;
let peak = 0;
const cx = W / 2, cy = H * 0.52;
for (let i = 0; i < 6; i++) {
  angle = await whirl(cx, cy, 30, angle);
  st = await state();
  peak = Math.max(peak, st.speed || 0);
  if (st.cards && st.cards.length) await tap(st.cards[0][0], st.cards[0][1]);
}
await touch('touchEnd', 0, 0);
if (peak > 500) ok('用触摸按住画圈，链锤被抡起来，峰值速度 ' + peak);
else fail('用触摸画圈后链锤速度只有 ' + peak);
if (st.kills > 0) ok('链锤打爆了僵尸：' + st.kills + ' 只');
else fail('抡了 3 秒一只僵尸都没打爆');
if (outDir) await page.screenshot({ path: outDir + '/web_play.png' });

// ---- 3. 窗口尺寸变化（手机地址栏收起、横竖屏）----
await page.setViewportSize({ width: W, height: H - 90 });
await sleep(400);
st = await state();
if (st.h === H - 90 && st.field && st.field[3] === H - 90) ok('窗口变矮到 ' + (H - 90) + '，对局场地跟着变');
else fail('窗口变矮后游戏高度是 ' + st.h + '，场地是 ' + JSON.stringify(st.field));
const afterResize = await page.evaluate(() => {
  const g = window.__game.current.game;
  return { ok: Number.isFinite(g.pivot.x) && Number.isFinite(g.core.x) && g.view.bottom - g.view.top === window.__game.h };
});
if (afterResize.ok) ok('尺寸变化后视野与屏幕等高，位置都是有限数'); else fail('尺寸变化后状态不对：' + JSON.stringify(afterResize));
if (outDir) await page.screenshot({ path: outDir + '/web_play_short.png' });
await page.setViewportSize({ width: W, height: H });
await sleep(300);

// ---- 4. 打到结束，结算页的分享复制挑战链接 ----
const began = Date.now();
let lastLog = 0;
let angle2 = 0;
let pressed = false;
while (Date.now() - began < 240000) {
  st = await state();
  if (st.scene !== 'play' || st.overlay === 'result' || st.overlay === 'revive') break;
  if (st.cards && st.cards.length) { if (pressed) { await touch('touchEnd', 0, 0); pressed = false; } await tap(st.cards[0][0], st.cards[0][1]); continue; }
  if (st.state === 'aim' && !st.holding && !pressed) { angle2 = await whirl(cx, cy, 1, angle2); pressed = true; continue; }
  if (pressed) { angle2 += 0.34; await touch('touchMove', cx + Math.cos(angle2) * 54, cy + Math.sin(angle2) * 54); await sleep(16); }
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
  await page2.touchscreen.tap(note.accept[0], note.accept[1]);
  await sleep(400);
  const p = await page2.evaluate(() => { const s = window.__game.current; return { scene: window.__game.currentName, mode: s.mode, seed: s.seed, target: s.target, ruleSeed: s.game && s.game.rng.seed }; });
  if (p.scene === 'play' && p.mode === 'challenge' && p.seed === seed && p.ruleSeed === seed && p.target === wave) ok('接受挑战后用同一个种子开局（种子 ' + seed + '，目标第 ' + wave + ' 波）');
  else fail('接受挑战后的状态不对：' + JSON.stringify(p));
}
await page2.close();

if (failedRequests.length) fail('有请求失败：' + failedRequests.slice(0, 5).join('；'));
else ok('没有加载失败的请求');
if (errors.length) fail('页面报错：' + errors.slice(0, 5).join('；'));
else ok('页面没有报错');

await browser.close();
if (outDir) mkdirSync(outDir, { recursive: true });
console.log(failed ? '\n网页版实机验证失败（' + failed + ' 项）' : '\n网页版实机验证通过');
process.exitCode = failed ? 1 : 0;
