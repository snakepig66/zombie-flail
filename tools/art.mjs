// 素材处理：把 assets/raw/ 里的原图裁切、缩放成游戏用的尺寸。
//   角色与物体：按透明通道抠出主体范围，等比缩到清单里的边长，输出透明底 png 到 assets/<键名>.png
//   插画：居中裁成目标比例，缩到清单里的宽高，输出 jpg 到 assets/<键名>.jpg
//   小游戏头像：不进游戏包，输出到 art/app_icon.png（上传到微信后台时用）
//
// 用法：
//   node tools/art.mjs                  处理清单里的每一项（没有原图的跳过）
//   node tools/art.mjs zombie_basic     只处理指定的几项（逗号分隔）
//   node tools/art.mjs --from assets/try_nb3   换一个原图目录（比较不同模型时用）
//   node tools/art.mjs --cat icon              只处理某一类（见 tools/artlist.mjs 里的 cat）
//
// 缩放用面积平均（先乘透明度再平均，边缘不会发黑），在本机 Chrome 的画布上做，不加任何依赖。

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ITEMS } from './artlist.mjs';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const args = process.argv.slice(2);
const fromIdx = args.indexOf('--from');
const fromDir = join(root, fromIdx >= 0 ? args[fromIdx + 1] : 'assets/raw');
const catIdx = args.indexOf('--cat');
const cat = catIdx >= 0 ? args[catIdx + 1] : '';
const only = args.filter((a, i) => !a.startsWith('--') && !(fromIdx >= 0 && i === fromIdx + 1) && !(catIdx >= 0 && i === catIdx + 1))
  .join(',').split(',').map(s => s.trim()).filter(Boolean);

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

// 在页面里执行：解码图片 → 抠出主体 / 居中裁切 → 面积平均缩放 → 输出 png / jpeg
function processInPage(job) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        const sw = img.naturalWidth, sh = img.naturalHeight;
        const src = document.createElement('canvas');
        src.width = sw; src.height = sh;
        const sctx = src.getContext('2d');
        sctx.drawImage(img, 0, 0);
        const data = sctx.getImageData(0, 0, sw, sh).data;
        // 1. 取哪一块
        let x0 = 0, y0 = 0, cw = sw, ch = sh;
        if (job.trim) {
          let x1 = -1, y1 = -1;
          x0 = sw; y0 = sh;
          for (let y = 0; y < sh; y++) {
            for (let x = 0; x < sw; x++) {
              if (data[(y * sw + x) * 4 + 3] > 8) {
                if (x < x0) x0 = x; if (x > x1) x1 = x;
                if (y < y0) y0 = y; if (y > y1) y1 = y;
              }
            }
          }
          if (x1 < 0) throw new Error('整张图都是透明的');
          cw = x1 - x0 + 1; ch = y1 - y0 + 1;
        } else if (sw / sh > job.width / job.height) {
          cw = Math.round(sh * job.width / job.height); x0 = Math.round((sw - cw) / 2);
        } else {
          ch = Math.round(sw * job.height / job.width); y0 = Math.round((sh - ch) / 2);
        }
        // 2. 缩到多大
        let tw, th;
        if (job.trim) {
          const k = job.size / Math.max(cw, ch);
          tw = Math.max(1, Math.round(cw * k)); th = Math.max(1, Math.round(ch * k));
        } else { tw = job.width; th = job.height; }
        const pad = job.trim ? 2 : 0;   // 四周留一圈透明，免得贴图边缘被采样到外面
        const ow = tw + pad * 2, oh = th + pad * 2;
        const out = new Uint8ClampedArray(ow * oh * 4);
        const sx = cw / tw, sy = ch / th;
        for (let ty = 0; ty < th; ty++) {
          const fy0 = y0 + ty * sy, fy1 = fy0 + sy;
          const iy0 = Math.floor(fy0), iy1 = Math.min(sh, Math.ceil(fy1));
          for (let tx = 0; tx < tw; tx++) {
            const fx0 = x0 + tx * sx, fx1 = fx0 + sx;
            const ix0 = Math.floor(fx0), ix1 = Math.min(sw, Math.ceil(fx1));
            let r = 0, g = 0, b = 0, a = 0, wsum = 0;
            for (let y = iy0; y < iy1; y++) {
              const wy = Math.min(y + 1, fy1) - Math.max(y, fy0);
              for (let x = ix0; x < ix1; x++) {
                const w = (Math.min(x + 1, fx1) - Math.max(x, fx0)) * wy;
                const i = (y * sw + x) * 4;
                const al = data[i + 3] * w;
                r += data[i] * al; g += data[i + 1] * al; b += data[i + 2] * al; a += al; wsum += w;
              }
            }
            if (a <= 0) continue;
            const o = ((ty + pad) * ow + tx + pad) * 4;
            out[o] = r / a; out[o + 1] = g / a; out[o + 2] = b / a;
            out[o + 3] = a / wsum;
          }
        }
        const dst = document.createElement('canvas');
        dst.width = ow; dst.height = oh;
        dst.getContext('2d').putImageData(new ImageData(out, ow, oh), 0, 0);
        resolve({
          width: ow, height: oh, crop: { x: x0, y: y0, w: cw, h: ch },
          dataUrl: dst.toDataURL(job.mime, job.quality),
        });
      } catch (e) { reject(e); }
    };
    img.onerror = () => reject(new Error('浏览器解不开这张图'));
    img.src = job.dataUrl;
  });
}

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  args: ['--disable-gpu-sandbox'],
});
const page = await browser.newPage();
await page.setContent('<!DOCTYPE html><html><body></body></html>');

let made = 0, skipped = 0;
for (const item of ITEMS) {
  if (only.length && !only.includes(item.key)) continue;
  if (cat && item.cat !== cat) continue;
  const isArt = item.kind === 'art';
  const ext = isArt && item.format === 'jpg' ? 'jpg' : 'png';
  const srcFile = join(fromDir, item.key + '.' + ext);
  if (!existsSync(srcFile)) { console.log('跳过（没有原图）：' + item.key); skipped++; continue; }
  const mime = ext === 'jpg' ? 'image/jpeg' : 'image/png';
  const job = {
    dataUrl: 'data:' + mime + ';base64,' + readFileSync(srcFile).toString('base64'),
    trim: !isArt,
    size: item.size, width: item.width, height: item.height,
    mime, quality: 0.86,
  };
  try {
    const res = await page.evaluate(processInPage, job);
    const b64 = res.dataUrl.slice(res.dataUrl.indexOf(',') + 1);
    const rel = item.key === 'app_icon' ? join('art', 'app_icon.png') : join('assets', item.key + '.' + ext);
    const outFile = join(root, rel);
    mkdirSync(dirname(outFile), { recursive: true });
    writeFileSync(outFile, Buffer.from(b64, 'base64'));
    const kb = (Buffer.from(b64, 'base64').length / 1024).toFixed(0);
    console.log('完成：' + item.key + '  ' + res.width + 'x' + res.height + '  ' + kb + ' KB  → ' + rel.replace(/\\/g, '/'));
    made++;
  } catch (e) {
    console.log('失败：' + item.key + ' —— ' + (e && e.message));
    process.exitCode = 1;
  }
}
await browser.close();
console.log('\n处理 ' + made + ' 项，跳过 ' + skipped + ' 项');
