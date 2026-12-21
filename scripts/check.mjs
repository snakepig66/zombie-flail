// 自检：src 真正加载一次，确认语法与模块引用没问题；tests、scripts、server、web 只查语法。
// 用法：node scripts/check.mjs
// 说明：node --check 对 ES 模块检查不彻底，所以 src 用动态 import 实际加载；
// tests 一 import 就会开始跑测试，scripts 一执行就会打包/起服务器/开浏览器，所以它们只做语法检查。

import { readdir, readFile, stat } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
const root = resolve(fileURLToPath(new URL('..', import.meta.url)));

async function collect(dir) {
  const out = [];
  for (const name of await readdir(dir)) {
    const p = join(dir, name);
    if (name === 'node_modules' || name === 'openData') continue;
    if ((await stat(p).catch(() => null))?.isDirectory()) { out.push(...await collect(p)); continue; }
    if (/\.(js|mjs)$/.test(name)) out.push(p);
  }
  return out;
}

// 写入被截断时留下的痕迹：替换字符、NUL、超长行
function junkReasons(text) {
  const bad = [];
  if (text.includes('\uFFFD')) bad.push('含有替换字符 U+FFFD');
  if (text.includes('\0')) bad.push('含有 NUL 字节');
  const overlong = text.split('\n').findIndex(l => l.length > 4000);
  if (overlong >= 0) bad.push('第 ' + (overlong + 1) + ' 行超过 4000 字符，疑似乱码');
  return bad;
}

const srcFiles = await collect(join(root, 'src'));
const testFiles = await collect(join(root, 'tests'));
const scriptFiles = await collect(join(root, 'scripts'));
const serverFiles = await collect(join(root, 'server'));
const webFiles = await collect(join(root, 'web'));

let failed = 0;
const report = (rel, bad) => {
  if (bad.length) { failed++; console.log('FAIL ' + rel + '\n     ' + bad.join('\n     ')); }
  else console.log('ok   ' + rel);
};

// src：真正加载一次
for (const file of srcFiles) {
  const rel = relative(root, file).replace(/\\/g, '/');
  const bad = junkReasons(await readFile(file, 'utf8'));
  try {
    await import(pathToFileURL(file).href);
  } catch (e) {
    bad.push('加载失败：' + String(e && e.message).split('\n')[0]);
  }
  report(rel, bad);
}

// tests、scripts、server、web：只做语法检查，不执行
for (const file of [...testFiles, ...scriptFiles, ...serverFiles, ...webFiles]) {
  const rel = relative(root, file).replace(/\\/g, '/');
  const bad = junkReasons(await readFile(file, 'utf8'));
  try {
    await run(process.execPath, ['--check', file], { timeout: 20000 });
  } catch (e) {
    bad.push('语法错误：' + String((e && (e.stderr || e.message)) || e).split('\n')[0]);
  }
  report(rel, bad);
}

const all = srcFiles.length + testFiles.length + scriptFiles.length + serverFiles.length + webFiles.length;
console.log('\n' + (all - failed) + '/' + all + ' 个文件通过自检' + (failed ? '，' + failed + ' 个失败' : ''));
process.exit(failed ? 1 : 0);
