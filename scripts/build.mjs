// 把 ES Module 源码打包成微信小游戏可直接运行的单个 game.js。
// 不依赖第三方打包工具：按 import 顺序把各模块拼起来，模块名映射到内部函数表。
// 用法：node scripts/build.mjs

import { readFile, writeFile, mkdir, readdir, stat, copyFile, rm } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const entry = join(root, 'src', 'main.js');
const outDir = join(root, 'minigame');

// ---- 素材 ----
// assets/ 顶层的每个 png / jpg 是一张素材，文件名（不含扩展名）就是游戏里用的键名。
// 生成清单 src/core/assets.manifest.js，并复制到 minigame/assets/。必须在打包之前做：
// 打包会读清单，清单要反映这一次的 assets/。
const assetDir = join(root, 'assets');
const assetOut = join(outDir, 'assets');
const assetFiles = {};
await rm(assetOut, { recursive: true, force: true });
for (const name of (await readdir(assetDir).catch(() => [])).sort()) {
  const m = /^(.+)\.(png|jpg)$/.exec(name);
  if (!m) continue;
  const s = await stat(join(assetDir, name)).catch(() => null);
  if (!s || !s.isFile()) continue;
  assetFiles[m[1]] = name;
  await mkdir(assetOut, { recursive: true });
  await copyFile(join(assetDir, name), join(assetOut, name));
}
// 清单内容没变就不重写：巡检靠 src 的修改时间判断主对话是否还在工作，
// 每次打包都刷新这个生成文件，会让上一次巡检跑过的 npm test 看起来像主对话刚改过源码
const manifestFile = join(root, 'src', 'core', 'assets.manifest.js');
const manifestText = '// 由 scripts/build.mjs 自动生成，不要手改：assets/ 里有哪些图，键名 -> 文件名。\nexport const ASSET_FILES = ' + JSON.stringify(assetFiles, null, 2) + ';\n';
if (await readFile(manifestFile, 'utf8').catch(() => '') !== manifestText) await writeFile(manifestFile, manifestText, 'utf8');

const modules = new Map();      // 绝对路径 -> { src, deps }
const order = [];

async function load(file) {
  if (modules.has(file)) return;
  const src = await readFile(file, 'utf8');
  // 先登记再处理依赖：两个文件互相引用时，才不会无限递归
  const record = { src, deps: [] };
  modules.set(file, record);
  order.push(file);
  // 只处理静态 import：import ... from '...' 与 import '...'
  const importRe = /import\s+(?:[^'";]*?\s+from\s+)?['"]([^'"]+)['"]\s*;?/g;
  let m;
  while ((m = importRe.exec(src))) {
    const spec = m[1];
    if (!spec.startsWith('.')) throw new Error('只支持相对路径的 import：' + spec + '（' + file + '）');
    const target = resolve(dirname(file), spec);
    record.deps.push(target);
    await load(target);
  }
}

await load(entry);
// 平台层由入口外部创建（浏览器调试页或打包入口），不在入口的引用链上，需要显式加载
await load(join(root, 'src', 'core', 'platform.js'));

const ids = new Map(order.map((f, i) => [f, i]));

function transform(file) {
  const { src } = modules.get(file);
  let code = src;
  // import { a, b as c } from './x.js'  ->  const { a, b: c } = __require(id)
  code = code.replace(/import\s*\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]\s*;?/g, (all, names, spec) => {
    const target = resolve(dirname(file), spec);
    const list = names.split(',').map(s => s.trim()).filter(Boolean)
      .map(s => { const [orig, alias] = s.split(/\s+as\s+/).map(x => x.trim()); return alias ? orig + ': ' + alias : orig; });
    return 'const { ' + list.join(', ') + ' } = __require(' + ids.get(target) + ');';
  });
  // 纯副作用的导入：import './x.js';  ->  __require(id);
  code = code.replace(/^import\s*['"]([^'"]+)['"]\s*;?/gm, (all, spec) => '__require(' + ids.get(resolve(dirname(file), spec)) + ');');
  // export function name / export class Name / export const name = ...
  const exported = [];
  code = code.replace(/^export\s+(async\s+)?function\s+([A-Za-z0-9_$]+)/gm, (all, asyncKw, name) => { exported.push(name); return (asyncKw || '') + 'function ' + name; });
  code = code.replace(/^export\s+class\s+([A-Za-z0-9_$]+)/gm, (all, name) => { exported.push(name); return 'class ' + name; });
  code = code.replace(/^export\s+(const|let|var)\s+([A-Za-z0-9_$]+)/gm, (all, kw, name) => { exported.push(name); return kw + ' ' + name; });
  // export { a, b as c };
  code = code.replace(/^export\s*\{([^}]*)\}\s*;?/gm, (all, names) => {
    names.split(',').map(s => s.trim()).filter(Boolean).forEach(s => { const [orig, alias] = s.split(/\s+as\s+/).map(x => x.trim()); exported.push((alias || orig) + ': ' + orig); });
    return '';
  });
  if (/^\s*export\s/m.test(code)) throw new Error('有未处理的 export 语法：' + file);
  return { code, exported };
}

const parts = [];
for (const file of order) {
  const id = ids.get(file);
  const { code, exported } = transform(file);
  const rel = relative(root, file).replace(/\\/g, '/');
  // 模块函数把导出项挂到传入的 exports 对象上，而不是返回一个新对象。
  // exported 里的每一项形如 "name" 或 "alias: name"。
  const assigns = exported.map(pair => {
    const eq = pair.indexOf(':');
    const name = eq < 0 ? pair.trim() : pair.slice(0, eq).trim();
    const value = eq < 0 ? pair.trim() : pair.slice(eq + 1).trim();
    return 'exports.' + name + ' = ' + value + ';';
  }).join('\n');
  parts.push('// ---- ' + rel + ' ----\n__modules[' + id + '] = function(exports) {\n' + code + '\n' + assigns + '\n};');
}

const platformFile = order.find(f => relative(root, f).replace(/\\/g, '/') === 'src/core/platform.js');
const platformId = ids.get(platformFile);

const bundle = `// 向僵尸抡锤 - 微信小游戏入口。由 scripts/build.mjs 自动生成，不要手改。
(function() {
  var __modules = {};
  var __cache = {};
  // 模块可以互相引用：模块函数一开头就登记导出对象，所以循环引用的另一方拿到的
  // 是同一个对象；等两个模块都执行完，对象里的内容就齐了。
  // 这要求模块只在函数内部（而不是模块顶层）使用别的模块导出的东西。
  function __require(id) {
    if (__cache[id]) return __cache[id];
    var exports = {};
    __cache[id] = exports;
    __modules[id](exports);
    return exports;
  }
${parts.join('\n\n')}

  var __platform = __require(${platformId}).createPlatform();
  var __app = __require(${ids.get(entry)}).boot(__platform, {});
  // 调试入口：真机调试与自动化测试通过它读取当前场景。GameGlobal 是微信小游戏的宿主全局对象。
  (typeof GameGlobal !== 'undefined' ? GameGlobal : typeof globalThis !== 'undefined' ? globalThis : this).__game = __app;
})();
`;

await mkdir(outDir, { recursive: true });
await writeFile(join(outDir, 'game.js'), bundle, 'utf8');

// 校验微信项目目录的必备文件：这些文件手写维护，缺失或格式错误时构建直接失败
const required = ['game.json', 'project.config.json', 'openData/index.js'];
for (const name of required) {
  const p = join(outDir, name);
  let text;
  try { text = await readFile(p, 'utf8'); } catch { throw new Error('缺少微信项目文件：minigame/' + name); }
  if (name.endsWith('.json')) { try { JSON.parse(text); } catch (e) { throw new Error('minigame/' + name + ' 不是合法的 JSON：' + e.message); } }
}
const gameJson = JSON.parse(await readFile(join(outDir, 'game.json'), 'utf8'));
if (gameJson.deviceOrientation !== 'portrait') throw new Error('game.json 的 deviceOrientation 忉须是 portrait，本游戏按竖屏设计');

// 统计包体
let total = 0;
const walk = async dir => { for (const name of await readdir(dir)) { const p = join(dir, name); const s = await stat(p); if (s.isDirectory()) await walk(p); else total += s.size; } };
await walk(outDir);
console.log('已生成 ' + relative(root, join(outDir, 'game.js')).replace(/\\/g, '/') + '，共 ' + order.length + ' 个模块，素材 ' + Object.keys(assetFiles).length + ' 张');
console.log('minigame/ 目录大小：' + (total / 1024).toFixed(1) + ' KB（主包上限 4096 KB）');
