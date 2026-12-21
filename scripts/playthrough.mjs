// 浏览器实机验证：用真实的鼠标事件在调试页里完整打一局，最后回到主页。
// 与单元测试的区别是：这里跑的是真正的动画帧循环、真实的指针事件、真实的画布绘制，
// 只是把「人眼找按钮」换成了读游戏内部坐标。
// 用法：node scripts/playthrough.mjs [宽=390] [高=844] [超时秒=600]
// 需要先把本地服务器跑起来：node scripts/serve.mjs 5178
// 一局认真打要三五分钟；时间用到四分之三还没结束就松手，让僵尸把这一局打完，免得超时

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
const timeout = Number(process.argv[4] || 600) * 1000;

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  args: ['--disable-gpu-sandbox'],
});
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
await page.goto('http://127.0.0.1:5178/web/index.html?w=' + W + '&h=' + H, { waitUntil: 'load' });
await page.waitForFunction('window.__ready === true', null, { timeout: 15000 });

// 页面里的逻辑坐标要换算成视口坐标：调试页会把画布按窗口大小等比缩放
const toClient = async (x, y) => page.evaluate(([x, y]) => {
  const c = document.getElementById('game');
  const r = c.getBoundingClientRect();
  return [r.left + (x / window.__game.w) * r.width, r.top + (y / window.__game.h) * r.height];
}, [x, y]);
const clickAt = async (x, y) => {
  const [cx, cy] = await toClient(x, y);
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.waitForTimeout(40);
  await page.mouse.up();
};

// 读一份当前状态：场景、弹层、战斗状态，以及机器人的下一个动作
const probe = () => page.evaluate(() => {
  const a = window.__game, p = a.current;
  const out = { scene: a.currentName, overlay: null, state: null, wave: 0, kills: 0, coins: a.save.data.coins };
  if (a.currentName !== 'play' || !p || !p.game) return out;
  const b = p.game;
  out.overlay = p.overlay;
  out.state = b.state;
  out.wave = b.wave;
  out.kills = b.stats.kills;
  out.combo = b.maxCombo;
  out.hits = b.stats.bounces;
  out.lives = b.lives;
  out.speed = Math.round(b.coreSpeed || 0);
  out.holding = !!p.touch;
  out.field = b.field;
  if (p.overlay === 'result' || p.overlay === 'revive' || p.overlay === 'pause') {
    const R = p.rects();
    out.buttons = {};
    for (const k of ['again', 'double', 'home', 'revive', 'giveup', 'share', 'resume']) if (R[k]) out.buttons[k] = [R[k].x + R[k].w / 2, R[k].y + R[k].h / 2];
  } else if (b.state === 'levelup' || b.state === 'bossChoice') {
    out.cards = p.choiceBoxes().map(r => [r.x + r.w / 2, r.y + r.h / 2]);
  }
  if (b.state === 'aim' && !p.overlay) {
    // 抡链锤的圆心：场地中央偏上一点
    out.whirl = [(b.field.left + b.field.right) / 2, b.field.top + (b.field.bottom - b.field.top) * 0.52];
  }
  return out;
});

const started = Date.now();
let whirls = 0, picks = 0, lastLog = 0, pressedAt = 0, gaveUp = false;
// 手指按真实时间转圈，每秒 3.25 圈（和数值模拟里的机器人一样快），不受每次移动的进程往返耗时影响。
// 锤子每转一圈才把每个方向扫一遍，转得慢僵尸就会从轨道另一头穿过去
const OMEGA = 0.34 * 60;
const seen = new Set();
let st = await probe();
console.log('起始场景：' + st.scene);

// 主页：按钮位置只有主页自己知道，用同样的换算点它
const homeStart = await page.evaluate(() => {
  const r = window.__game.current.layout().start;
  return [r.x + r.w / 2, r.y + r.h / 2];
});
await clickAt(homeStart[0], homeStart[1]);
await page.waitForTimeout(200);
st = await probe();
if (st.scene !== 'play') { console.log('FAIL 点开始游戏后没有进入对局，实际是 ' + st.scene); process.exitCode = 1; }

while (Date.now() - started < timeout) {
  st = await probe();
  if (st.scene !== 'play') break;
  seen.add(st.state + '/' + st.overlay);
  if (st.overlay === 'result' || st.overlay === 'revive') break;
  if (!gaveUp && Date.now() - started > timeout * 0.75) {
    gaveUp = true;
    await page.mouse.up();
    console.log('…认真打了 ' + Math.round((Date.now() - started) / 1000) + ' 秒（第 ' + st.wave + ' 波），松手让僵尸把这一局打完');
    continue;
  }
  if (st.cards && st.cards.length) {
    await clickAt(st.cards[0][0], st.cards[0][1]);
    picks++;
    await page.waitForTimeout(160);
    continue;
  }
  if (st.whirl && !st.holding && !gaveUp) {
    // 用真实的鼠标按住，然后沿圆周移动，把链锤抡起来
    const [wx, wy] = st.whirl;
    const [cx, cy] = await toClient(wx, wy);
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    pressedAt = Date.now();
    whirls++;
    await page.waitForTimeout(60);
    continue;
  }
  if (st.holding && st.whirl) {
    const [wx, wy] = st.whirl;
    const r = 54;
    const a = (Date.now() - pressedAt) / 1000 * OMEGA;
    const [cx, cy] = await toClient(wx + Math.cos(a) * r, wy + Math.sin(a) * r);
    await page.mouse.move(cx, cy);
    await page.waitForTimeout(16);
    if (whirls > 0 && Date.now() - lastLog > 15000) {
      lastLog = Date.now();
      console.log('…进行中：第 ' + st.wave + ' 波，打爆 ' + st.kills + '，最高连击 ' + st.combo + '，链锤速度 ' + st.speed);
    }
    continue;
  }
  await page.waitForTimeout(120);
  if (Date.now() - lastLog > 15000) { lastLog = Date.now(); console.log('…进行中：' + st.state + '，第 ' + st.wave + ' 波'); }
}

st = await probe();
console.log('对局结束：波次 ' + st.wave + '，打爆 ' + st.kills + '，最高连击 ' + st.combo + '，命中 ' + st.hits + ' 次，弹层 ' + st.overlay + '，按住 ' + whirls + ' 次，选择 ' + picks + ' 次');
console.log('经历过的状态：' + [...seen].filter(s => s !== 'null/null').join(' '));

if (st.overlay !== 'result') {
  console.log('FAIL 没有走到结算弹层（可能是超时或卡住）');
  process.exitCode = 1;
} else {
  // 结算页：先试试分享按钮，再回主页
  if (st.buttons && st.buttons.share) {
    await clickAt(st.buttons.share[0], st.buttons.share[1]);
    await page.waitForTimeout(120);
    console.log('ok   结算页分享按钮可点击');
  }
  const home = st.buttons.home;
  await clickAt(home[0], home[1]);
  await page.waitForTimeout(300);
  const after = await probe();
  if (after.scene !== 'home') { console.log('FAIL 点回到主页后没有回主页，实际是 ' + after.scene); process.exitCode = 1; }
  else console.log('ok   结算后回到主页，金币 ' + after.coins);
}

const save = await page.evaluate(() => {
  const raw = localStorage.getItem(Object.keys(localStorage).find(k => /save/i.test(k)) || '');
  return raw ? raw.length : 0;
});
console.log(save ? 'ok   存档已写入 localStorage（' + save + ' 字节）' : 'warn 没有在 localStorage 里找到存档');

await browser.close();
if (errors.length) { console.log('ERRORS:\n' + errors.join('\n')); process.exitCode = 1; }
console.log(process.exitCode ? '\n浏览器实机验证失败' : '\n浏览器实机验证通过');
