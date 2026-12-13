// 素材对照图：把若干张图拼到一张 png 里，方便一眼比较（透明底用棋盘格衬出来，另附一行游戏里的大小）。
// 用法：node tools/artreview.mjs <out.png> [--title <文字>] [--bg game|checker] <图1> <图2> ...
// 使用本机已安装的 playwright-core 与 Chrome，不是项目的依赖。

import { readFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve, basename } from 'node:path';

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
const out = resolve(args[0] || 'review.png');
const flag = (name, def) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : def; };
const title = flag('title', '');
const bg = flag('bg', 'checker');
const skip = new Set([0]);
for (const name of ['title', 'bg']) { const i = args.indexOf('--' + name); if (i >= 0) { skip.add(i); skip.add(i + 1); } }
const files = args.filter((a, i) => !skip.has(i) && !a.startsWith('--')).map(f => resolve(f));
if (!files.length) { console.log('没有要拼的图'); process.exit(2); }

const cellBg = bg === 'game' ? '#1d3b35' : 'repeating-conic-gradient(#5a6270 0% 25%, #3b4250 0% 50%) 0 0 / 24px 24px';
const cells = files.map(f => {
  const ext = f.toLowerCase().endsWith('.jpg') ? 'jpeg' : 'png';
  const data = 'data:image/' + ext + ';base64,' + readFileSync(f).toString('base64');
  const label = basename(f) + (f.replace(/\\/g, '/').includes('/assets/') ? '  ·  ' + f.replace(/\\/g, '/').split('/assets/')[1] : '');
  return `<figure><div class="big" style="background:${cellBg}"><img src="${data}"></div>
    <div class="small"><img src="${data}"></div><figcaption>${label}</figcaption></figure>`;
}).join('\n');

const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
  body { margin: 0; padding: 18px; background: #10131c; color: #e8e6f0; font: 14px/1.4 "Microsoft YaHei", sans-serif; }
  h1 { margin: 0 0 14px; font-size: 18px; }
  .grid { display: flex; flex-wrap: wrap; gap: 14px; }
  figure { margin: 0; width: 300px; }
  .big { height: 300px; border-radius: 10px; display: flex; align-items: center; justify-content: center; overflow: hidden; }
  .big img { max-width: 100%; max-height: 100%; }
  .small { margin-top: 8px; height: 64px; border-radius: 8px; background: #1d3b35; display: flex; align-items: center; justify-content: center; gap: 10px; overflow: hidden; }
  .small img { height: 44px; }
  figcaption { margin-top: 6px; font-size: 12px; color: #a9a6bd; word-break: break-all; }
</style></head><body>${title ? '<h1>' + title + '</h1>' : ''}<div class="grid">${cells}</div></body></html>`;

mkdirSync(dirname(out), { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  args: ['--disable-gpu-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 1000, height: 800 }, deviceScaleFactor: 1 });
await page.setContent(html, { waitUntil: 'load' });
await page.waitForTimeout(200);
await page.screenshot({ path: out, fullPage: true });
await browser.close();
console.log('saved ' + out);
