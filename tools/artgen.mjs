// 批量生图：按 tools/artlist.mjs 的清单调用 OpenDesign Cloud API，把原图存到 assets/<目录>/。
//
// 用法：
//   OPENDESIGN_API_KEY=你的密钥 node tools/artgen.mjs                 生成清单里还没有原图的项
//   OPENDESIGN_API_KEY=你的密钥 node tools/artgen.mjs zombie_basic    只生成指定的几项（逗号分隔）
//   OPENDESIGN_API_KEY=你的密钥 node tools/artgen.mjs --force         已有的也重新生成
//   OPENDESIGN_API_KEY=你的密钥 node tools/artgen.mjs --tag v2        换一个标记（写进幂等键，不覆盖旧图时用 --force）
//   OPENDESIGN_API_KEY=你的密钥 node tools/artgen.mjs --model nano-banana-3 --dir try_nb3   换模型、换输出目录
//   OPENDESIGN_API_KEY=你的密钥 node tools/artgen.mjs --par 6         同时提交几项（默认 4）
//   OPENDESIGN_API_KEY=你的密钥 node tools/artgen.mjs --cat icon      只生成某一类：hero 僵尸与物体 / hit 受击 / fx 特效 / skin 链锤皮肤 / icon 技能图标 / bg 关卡背景 / art 主视觉
//   ART_SUBJECTS=提示词.json node tools/artgen.mjs home_poster         临时换掉某几项「要画什么」：{"键名": "新的描述"}
//   ART_REFS=参考图.json node tools/artgen.mjs --dir try_ref          以已有的图为参考图来画（编辑接口）：
//                                                                   {"键名": ["assets/raw/zombie_basic.png", ...]}
//                                                                   清单里标了 ref 的项默认就用 assets/raw/<键名>.png 作参考
//
// 密钥只从环境变量读，不写进任何文件。每次提交都用新的幂等键；重试同一次提交时沿用原来的键。
// 接口是异步的：提交后拿到任务号，轮询到 succeeded 再下载。每一项都是一次真实的计费请求。

import { mkdirSync, existsSync, writeFileSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { ITEMS, requestBody } from './artlist.mjs';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const BASE = process.env.OPENDESIGN_API_KEY_BASE || 'https://amr-link.open-design.ai/api/v1';
const KEY = process.env.OPENDESIGN_API_KEY || '';
const POLL_MS = 3000;
const POLL_MAX = 200;   // 最多轮询 10 分钟

const args = process.argv.slice(2);
const force = args.includes('--force');
function opt(name, fallback) {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
}
const tag = opt('--tag', 'v1');
const model = opt('--model', 'seedream-5.5');
const dirName = opt('--dir', 'raw');
const par = Math.max(1, parseInt(opt('--par', '4'), 10) || 4);
const cat = opt('--cat', '');
const outDir = join(root, 'assets', dirName);
const valueIdx = new Set();
for (const name of ['--tag', '--model', '--dir', '--par', '--cat']) { const i = args.indexOf(name); if (i >= 0) valueIdx.add(i + 1); }
const only = args.filter((a, i) => !a.startsWith('--') && !valueIdx.has(i));
const wanted = only.length ? only.join(',').split(',').map(s => s.trim()).filter(Boolean) : null;
// 临时替换「要画什么」：ART_SUBJECTS 指向一个 { 键名: 描述 } 的 json 文件，画风那一段不变
const subjects = process.env.ART_SUBJECTS ? JSON.parse(readFileSync(process.env.ART_SUBJECTS, 'utf8')) : {};
// 参考图：ART_REFS 指向一个 { 键名: [相对项目根目录的图片路径, ...] } 的 json 文件
const refMap = process.env.ART_REFS ? JSON.parse(readFileSync(process.env.ART_REFS, 'utf8')) : {};

function authHeaders(extra) {
  return Object.assign({ Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' }, extra || {});
}

// 网络抖动（fetch failed）时重试几次；单次请求超过 timeoutMs 就掐掉重来（卡住的连接不会自己恢复）。
// 提交用同一个幂等键重试，不会因此多生成一张。
async function fetchRetry(url, init, tries, timeoutMs) {
  let last = null;
  for (let i = 0; i < tries; i++) {
    try { return await fetch(url, Object.assign({}, init, { signal: AbortSignal.timeout(timeoutMs || 45000) })); } catch (e) { last = e; await new Promise(r => setTimeout(r, 1500 * (i + 1))); }
  }
  throw last;
}

// 上传一张参考图：申请上传地址 → PUT 文件 → 提交。返回素材 ID
const uploaded = new Map();
async function upload(file) {
  if (uploaded.has(file)) return uploaded.get(file);
  const buf = readFileSync(join(root, file));
  const mime = /\.jpe?g$/i.test(file) ? 'image/jpeg' : 'image/png';
  const r1 = await fetchRetry(BASE + '/media/uploads', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ mime_type: mime, size_bytes: buf.length }) }, 3, 60000);
  const t1 = await r1.text();
  if (!r1.ok) throw new Error('申请上传失败 HTTP ' + r1.status + '：' + t1.slice(0, 200));
  const d = JSON.parse(t1);
  const id = d.asset_id || d.id;
  if (!id || !d.upload_url) throw new Error('申请上传的返回里没有 asset_id 或 upload_url：' + t1.slice(0, 200));
  // 上传和下载走的是海外的对象存储，1 MB 的图要一两分钟，超时给足 15 分钟
  const r2 = await fetchRetry(d.upload_url, { method: 'PUT', headers: { 'Content-Type': mime }, body: buf }, 3, 900000);
  if (!r2.ok) throw new Error('上传文件失败 HTTP ' + r2.status);
  const r3 = await fetchRetry(BASE + '/media/uploads/' + encodeURIComponent(id) + '/commit', { method: 'POST', headers: authHeaders(), body: '{}' }, 3, 60000);
  if (!r3.ok) throw new Error('提交上传失败 HTTP ' + r3.status + '：' + (await r3.text()).slice(0, 200));
  uploaded.set(file, id);
  return id;
}

async function submit(item) {
  const refs = refMap[item.key] || (item.ref ? ['assets/raw/' + item.ref + '.png'] : []);
  const body = requestBody(item, model, subjects[item.key]);
  let path = '/media/images/generations';
  if (refs.length) {
    const ids = [];
    for (const f of refs) ids.push(await upload(f));
    body.images = ids;
    path = '/media/images/edits';
  }
  const res = await fetchRetry(BASE + path, {
    method: 'POST',
    headers: authHeaders({ 'Idempotency-Key': item.key + '-' + tag + '-' + randomUUID() }),
    body: JSON.stringify(body),
  }, 3, 90000);
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch (e) { /* 不是 JSON */ }
  if (res.status !== 202 && res.status !== 200) {
    throw new Error('提交失败 HTTP ' + res.status + '：' + text.slice(0, 300));
  }
  const id = data && (data.task_id || data.id || (data.task && data.task.id));
  if (!id) throw new Error('提交成功但没有任务号：' + text.slice(0, 300));
  return id;
}

async function waitFor(id) {
  for (let i = 0; i < POLL_MAX; i++) {
    await new Promise(r => setTimeout(r, POLL_MS));
    const res = await fetchRetry(BASE + '/media/images/tasks/' + encodeURIComponent(id), { headers: authHeaders() }, 4);
    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch (e) { /* 不是 JSON */ }
    if (!res.ok) throw new Error('查询失败 HTTP ' + res.status + '：' + text.slice(0, 300));
    const status = data && data.status;
    if (status === 'succeeded') {
      const url = data.assets && data.assets[0] && data.assets[0].url;
      if (!url) throw new Error('任务成功但没有图片链接：' + text.slice(0, 300));
      return url;
    }
    if (status === 'failed' || status === 'cancelled') {
      throw new Error('任务 ' + status + '：' + text.slice(0, 400));
    }
  }
  throw new Error('轮询超时（10 分钟），任务号 ' + id);
}

async function download(url, file) {
  const res = await fetchRetry(url, undefined, 3, 900000);
  if (!res.ok) throw new Error('下载失败 HTTP ' + res.status);
  writeFileSync(file, Buffer.from(await res.arrayBuffer()));
}

async function main() {
  if (!KEY) { console.log('缺少环境变量 OPENDESIGN_API_KEY'); process.exit(2); }
  mkdirSync(outDir, { recursive: true });
  const items = ITEMS.filter(it => (!wanted || wanted.includes(it.key)) && (!cat || it.cat === cat));
  if (!items.length) { console.log('没有匹配的项：' + wanted.join(',')); process.exit(2); }
  console.log('模型 ' + model + '，输出到 assets/' + dirName + '/，同时提交 ' + par + ' 项');
  let made = 0, skipped = 0, failed = 0;
  const queue = [];
  for (const item of items) {
    const ext = item.kind === 'art' && item.format === 'jpg' ? 'jpg' : 'png';
    const file = join(outDir, item.key + '.' + ext);
    if (existsSync(file) && !force) { console.log('跳过（已有）：' + item.key); skipped++; continue; }
    queue.push({ item, file, ext });
  }
  let next = 0;
  // 已经提交、还没下载下来的任务记在这里：下载失败后重跑时接着取，不会再提交一次（那会多计一次费）
  const journalFile = join(outDir, '.pending.json');
  let journal = {};
  try { journal = JSON.parse(readFileSync(journalFile, 'utf8')); } catch (e) { /* 没有记录 */ }
  const saveJournal = () => writeFileSync(journalFile, JSON.stringify(journal, null, 1));
  async function worker() {
    while (next < queue.length) {
      const job = queue[next++];
      const { item, file, ext } = job;
      const t0 = Date.now();
      try {
        const stage = async (name, fn) => { try { return await fn(); } catch (e) { throw new Error(name + '：' + (e && e.message) + (e && e.cause ? '（' + (e.cause.code || e.cause.message) + '）' : '')); } };
        const id = !force && journal[item.key] ? journal[item.key] : await stage('提交', () => submit(item));
        journal[item.key] = id;
        saveJournal();
        const url = await stage('轮询', () => waitFor(id));
        await stage('下载', () => download(url, file));
        delete journal[item.key];
        saveJournal();
        console.log('完成：' + item.key + '（' + ((Date.now() - t0) / 1000).toFixed(0) + ' 秒）→ assets/' + dirName + '/' + item.key + '.' + ext);
        made++;
      } catch (e) {
        console.log('失败：' + item.key + ' —— ' + (e && e.message));
        failed++;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(par, queue.length) }, worker));
  console.log('\n生成 ' + made + ' 项，跳过 ' + skipped + ' 项，失败 ' + failed + ' 项');
  if (failed) process.exitCode = 1;
}

main().catch(e => { console.log('出错：' + (e && e.message)); process.exit(1); });
