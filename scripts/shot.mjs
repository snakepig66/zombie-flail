// 截图工具：用本机 Chrome 打开调试页，把游戏调到指定状态后截图，并收集页面报错。
// 用法：node scripts/shot.mjs <out.png> [width] [height] [--eval <js>] [--touch <json>] [--query <str>] [--wait <ms>]
//   --eval   在页面里执行一段脚本，把游戏调到要截图的状态（调试入口是 window.__game）
//   --touch  模拟真实触摸：[x, y] 按下，[x, y, 'move'] 移动，['up'] 抬起，['wait', ms] 等待
//   --query  追加到调试页地址后的查询参数
//   --page   要打开的页面路径（默认 web/index.html），例如 tools/sprites.html
// 使用本机已安装的 playwright-core 与 Chrome，不是项目的依赖。

import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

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

const args = process.argv.slice(2);
const out = resolve(args[0] || 'shot.png');
const width = Number(args[1] || 390);
const height = Number(args[2] || 844);
const flag = (name, def) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : def; };
const evalCode = flag('eval', null);
const touch = JSON.parse(flag('touch', 'null'));
const query = flag('query', '');
const waitMs = Number(flag('wait', 700));
const pagePath = flag('page', 'web/index.html');

mkdirSync(dirname(out), { recursive: true });

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  args: ['--disable-gpu-sandbox', '--allow-file-access-from-files'],
});
const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
const errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
await page.goto('http://127.0.0.1:5178/' + pagePath + '?w=' + width + '&h=' + height + (query ? '&' + query : ''), { waitUntil: 'load' });
await page.waitForFunction('window.__ready === true', null, { timeout: 15000 }).catch(() => errors.push('页面没有在 15 秒内完成启动'));
await page.waitForTimeout(waitMs);

if (evalCode) await page.evaluate(evalCode);
if (touch && touch.length) {
  for (const step of touch) {
    if (step[0] === 'wait') { await page.waitForTimeout(step[1]); continue; }
    if (step[0] === 'up') { await page.mouse.up(); continue; }
    const [x, y, kind] = step;
    if (kind === 'move') await page.mouse.move(x, y, { steps: 3 });
    else { await page.mouse.move(x, y); await page.mouse.down(); }
  }
  await page.waitForTimeout(350);
}

await page.screenshot({ path: out, clip: { x: 0, y: 0, width, height } });
await browser.close();
if (errors.length) { console.log('ERRORS:\n' + errors.join('\n')); process.exit(2); }
console.log('saved ' + out);
