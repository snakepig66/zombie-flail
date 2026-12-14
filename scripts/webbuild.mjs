// 网页版打包：把游戏发布成一个可以直接放到任何静态服务器上的目录 dist/。
// 用法：node scripts/webbuild.mjs [输出目录=dist]
//   先跑 node scripts/build.mjs（npm test 也会跑）：网页版和微信版用的是同一份 minigame/game.js 与同一批素材。
//   网页版多出来的只有三样：index.html（手机浏览器页面）、图标、manifest.json（可装到桌面）。
//   浏览器里没有 wx，游戏自动走平台层的浏览器分支：存档在 localStorage，没有广告和好友排行榜。

import { mkdir, readFile, writeFile, rm, readdir, stat, copyFile } from 'node:fs/promises';
import { join, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const outDir = resolve(root, process.argv[2] || 'dist');
const bundle = join(root, 'minigame', 'game.js');
const assetDir = join(root, 'minigame', 'assets');

// 1. 打包产物与素材必须齐全
for (const f of [bundle, assetDir]) {
  if (!(await stat(f).catch(() => null))) throw new Error('缺少 ' + relative(root, f) + '：先运行 node scripts/build.mjs');
}

await rm(outDir, { recursive: true, force: true });
await mkdir(join(outDir, 'assets'), { recursive: true });
await copyFile(bundle, join(outDir, 'game.js'));
let assetBytes = 0, assetCount = 0;
for (const name of (await readdir(assetDir)).sort()) {
  const s = await stat(join(assetDir, name));
  if (!s.isFile() || !/\.(png|jpg)$/.test(name)) continue;
  await copyFile(join(assetDir, name), join(outDir, 'assets', name));
  assetBytes += s.size;
  assetCount++;
}

// 2. 图标：网页图标、苹果主屏图标、安装到桌面时用的图标，都取自小游戏头像 art/app_icon.png
//    （512×512 的 png 有 442 KB，手机上加载偏慢；浏览器支持 svg 图标，这里用同一张图缩到 192×192 做三份）
async function resizeIcon(size) {
  const pw = [
    process.env.PLAYWRIGHT_CORE,
    process.env.APPDATA ? process.env.APPDATA.replace(/\\/g, '/') + '/npm/node_modules/zcode-app-cli/node_modules/playwright-core/index.mjs' : '',
    'playwright-core',
  ].filter(Boolean);
  let chromium = null;
  for (const cand of pw) {
    try { ({ chromium } = await import(cand.startsWith('C:') ? 'file:///' + cand : cand)); break; } catch (e) { /* 换下一个 */ }
  }
  if (!chromium) throw new Error('找不到 playwright-core，无法缩放图标；设置 PLAYWRIGHT_CORE 后重试');
  const src = 'data:image/png;base64,' + (await readFile(join(root, 'art', 'app_icon.png'))).toString('base64');
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    args: ['--disable-gpu-sandbox'],
  });
  try {
    const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
    await page.setContent('<!DOCTYPE html><html><body style="margin:0;overflow:hidden;background:transparent">'
      + '<img src="' + src + '" style="display:block;width:' + size + 'px;height:' + size + 'px"></body></html>');
    await page.waitForTimeout(200);
    return Buffer.from((await page.screenshot({ omitBackground: true })).toString('base64'), 'base64');
  } finally {
    await browser.close();
  }
}
const icon192 = await resizeIcon(192);
const icon512 = await resizeIcon(512);
await writeFile(join(outDir, 'icon-192.png'), icon192);
await writeFile(join(outDir, 'icon-512.png'), icon512);
await writeFile(join(outDir, 'apple-touch-icon.png'), icon192);

// 3. 页面
const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">
<meta name="theme-color" content="#1a0f08">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="向僵尸抡锤">
<meta name="description" content="手指是支点，一把链锤拴在手指上。别让僵尸碰到你的脑子。">
<title>向僵尸抡锤</title>
<link rel="icon" type="image/png" sizes="192x192" href="icon-192.png">
<link rel="apple-touch-icon" href="apple-touch-icon.png">
<link rel="manifest" href="manifest.json">
<style>
  html, body { margin: 0; padding: 0; width: 100%; height: 100%; background: #1a0f08; overflow: hidden; overscroll-behavior: none; }
  /* 画布是一块竖屏的手机画面：窗口是竖屏时铺满；窗口比 9:16 宽时（电脑浏览器、平板竖屏、手机横屏）保持 9:16、
     按窗口高度定尺寸、居中显示，两边留深色底。尺寸由页面脚本按窗口大小计算后写进 CSS 变量。
     刘海和底部横条的距离通过自定义属性交给游戏，游戏据此安排顶部状态栏和底部按钮 */
  #game {
    --safe-top: env(safe-area-inset-top, 0px);
    --safe-bottom: env(safe-area-inset-bottom, 0px);
    position: fixed; left: var(--game-left, 0px); top: var(--game-top, 0px); width: var(--game-w, 100%); height: var(--game-h, 100%);
    display: block; touch-action: none; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent;
    background: #2b1a10;
  }
  /* 手机横着拿时游戏画面只有窄窄一条：提示竖过来。电脑（鼠标）横屏不受影响 */
  #rotate { display: none; position: fixed; left: 0; right: 0; bottom: 22px; text-align: center; color: #f3cf6d; font: 600 15px/1.4 "PingFang SC", "Microsoft YaHei", sans-serif; pointer-events: none; }
  @media (orientation: landscape) and (pointer: coarse) { #rotate { display: block; } }
  #boot { position: fixed; inset: 0; display: flex; align-items: center; justify-content: center; color: #f3cf6d; font: 600 16px/1.6 "PingFang SC", "Microsoft YaHei", sans-serif; text-align: center; padding: 24px; }
</style>
</head>
<body>
<canvas id="game"></canvas>
<div id="rotate">请把手机竖过来玩</div>
<div id="boot">正在加载…</div>
<script>
  // 画布尺寸：竖屏窗口里铺满；宽窗口里保持手机竖屏比例（最窄 3:4，最宽 9:19.5）并居中。
  // 游戏按画布的 CSS 像素排版，逻辑坐标和窗口坐标只在缩放后有差别，点击由浏览器自动换算。
  (function () {
    var c = document.getElementById('game');
    // 触屏设备（手机、平板）竖着拿时铺满窗口；鼠标设备（电脑浏览器）只要窗口比 9:16 宽就收窄成 9:16；横着拿的手机也收窄成 9:16。
    var touch = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    function fit() {
      var ww = window.innerWidth, wh = window.innerHeight;
      var limit = touch ? 1 : 0.6;
      var w = ww, h = wh;
      if (w / h > limit) w = h * 9 / 16;
      // 逻辑尺寸：游戏按手机宽度排版（320~430），画布按这个尺寸绘制后整体放大（或缩小）到显示尺寸。
      // 铺满窗口时逻辑尺寸就是窗口尺寸；收窄时取整（差不到 1 像素，肉眼看不出）
      var lw = Math.max(320, Math.min(w, 430));
      var lh = lw === w ? h : Math.round(h * lw / w);
      c.dataset.logicalW = lw; c.dataset.logicalH = lh;
      c.style.setProperty('--game-w', w + 'px');
      c.style.setProperty('--game-h', h + 'px');
      c.style.setProperty('--game-left', Math.round((ww - w) / 2) + 'px');
      c.style.setProperty('--game-top', Math.round((wh - h) / 2) + 'px');
    }
    fit();
    window.addEventListener('resize', fit);
    window.addEventListener('orientationchange', fit);
  })();
</script>
<script src="game.js"></script>
<script>
  // 游戏入口在 game.js 里启动后挂在 window.__game 上；加载失败时把原因显示出来，而不是留一块黑屏
  (function () {
    var boot = document.getElementById('boot');
    var tries = 0;
    (function wait() {
      if (window.__game) { boot.remove(); return; }
      if (++tries > 200) { boot.textContent = '加载失败，请刷新页面重试'; return; }
      setTimeout(wait, 50);
    })();
    window.addEventListener('error', function (e) { if (!window.__game) boot.textContent = '加载失败：' + (e.message || '未知错误'); });
  })();
</script>
</body>
</html>
`;
await writeFile(join(outDir, 'index.html'), html, 'utf8');

// 4. 安装到桌面（PWA）：只声明图标和显示方式，不注册 Service Worker（离线缓存对一个小游戏没有必要）
await writeFile(join(outDir, 'manifest.json'), JSON.stringify({
  name: '向僵尸抡锤',
  short_name: '向僵尸抡锤',
  description: '手指是支点，一把链锤拴在手指上。别让僵尸碰到你的脑子。',
  start_url: './',
  display: 'fullscreen',
  orientation: 'portrait',
  background_color: '#1a0f08',
  theme_color: '#1a0f08',
  icons: [
    { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
  ],
}, null, 2) + '\n', 'utf8');

// 5. 部署说明放在包外：这个文件不随游戏发布
await mkdir(join(root, 'deploy'), { recursive: true });
await writeFile(join(root, 'deploy', 'README.md'), `# 网页版部署

\`dist/\` 是纯静态文件，放到任何 HTTP 服务器的任意目录下即可，没有后端、没有数据库。

## 本机预览

\`\`\`bash
node scripts/webbuild.mjs
node scripts/serve.mjs 5178
# 浏览器打开 http://127.0.0.1:5178/dist/index.html
\`\`\`

## 发布到服务器

\`\`\`bash
node scripts/webbuild.mjs
scp -r dist/* 用户@服务器:/var/www/xiangjiangshi/
\`\`\`

nginx 配置见 \`deploy/xiangjiangshi.nginx.conf\`：一个只监听该站点的 server 块，80 端口把 http 跳到 https，443 用 certbot 签发的证书。

## 网页版与微信版的差别

- 存档在浏览器的 localStorage 里（按域名隔离），换浏览器或清除网站数据后进度会丢。
- 没有广告：复活、金币翻倍、每日免费金币的入口自动隐藏。
- 没有好友排行榜（那是微信开放数据域的能力）：排行榜页会提示「在微信里打开，可以查看好友排行」。
- 分享：结算页的分享按钮把「挑战链接」复制到剪贴板，好友打开网址就是同一局僵尸。
- 震动：安卓 Chrome 支持，iPhone 的 Safari 不支持。
`, 'utf8');

let total = 0;
for (const name of await readdir(outDir)) {
  const s = await stat(join(outDir, name));
  if (s.isFile()) total += s.size;
  else for (const n of await readdir(join(outDir, name))) total += (await stat(join(outDir, name, n))).size;
}
console.log('已生成 ' + relative(root, outDir).replace(/\\/g, '/') + '/：game.js + index.html + manifest.json + 3 张图标 + 素材 ' + assetCount + ' 张');
console.log('目录大小：' + (total / 1024).toFixed(1) + ' KB（其中素材 ' + (assetBytes / 1024).toFixed(1) + ' KB）');
