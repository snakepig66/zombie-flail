// 截图局部放大：把一张 png 的一块区域裁出来、按倍数放大存成另一张，方便看细节。
// 用法：node tools/crop.mjs <原图> <输出.png> <x> <y> <宽> <高> [倍数=2]
// 使用本机已安装的 playwright-core 与 Chrome，不是项目的依赖。

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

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

const [src, out, x, y, w, h, k] = process.argv.slice(2);
if (!src || !out) { console.log('用法：node tools/crop.mjs <原图> <输出.png> <x> <y> <宽> <高> [倍数]'); process.exit(2); }
const X = Number(x || 0), Y = Number(y || 0), W = Number(w || 200), H = Number(h || 200), K = Number(k || 2);
const data = 'data:image/png;base64,' + readFileSync(resolve(src)).toString('base64');

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  args: ['--disable-gpu-sandbox'],
});
const page = await browser.newPage({ viewport: { width: Math.round(W * K), height: Math.round(H * K) }, deviceScaleFactor: 1 });
await page.setContent('<!DOCTYPE html><html><body style="margin:0;overflow:hidden;background:#000">'
  + '<img src="' + data + '" style="position:absolute;left:' + (-X * K) + 'px;top:' + (-Y * K) + 'px;transform-origin:0 0;transform:scale(' + K + ');image-rendering:auto"></body></html>');
await page.waitForTimeout(150);
await page.screenshot({ path: resolve(out) });
await browser.close();
console.log('saved ' + resolve(out));
