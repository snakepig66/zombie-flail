// 本地静态服务器：浏览器不允许从 file:// 加载 ES Module，需要一个 HTTP 服务。
// 用法：node scripts/serve.mjs [端口=5178]

import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, normalize, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const port = Number(process.argv[2] || 5178);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png' };

createServer(async (req, res) => {
  try {
    const url = decodeURIComponent((req.url || '/').split('?')[0]);
    let file = normalize(join(root, url === '/' ? 'web/index.html' : url));
    // 只允许访问项目目录内的文件
    if (!file.startsWith(root)) { res.writeHead(403); res.end(); return; }
    const s = await stat(file).catch(() => null);
    if (!s || !s.isFile()) { res.writeHead(404); res.end('not found'); return; }
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(body);
  } catch (e) {
    res.writeHead(500);
    res.end(String(e && e.message));
  }
}).listen(port, '127.0.0.1', () => {
  console.log('serving ' + root.replace(/\\/g, '/') + ' at http://127.0.0.1:' + port + '/');
});
