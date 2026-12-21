// 本地静态服务器：浏览器不允许从 file:// 加载 ES Module，需要一个 HTTP 服务。
// 用法：node scripts/serve.mjs [端口=5178]

import { createServer, request as proxyRequest } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, normalize, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const port = Number(process.argv[2] || 5178);
const apiOrigin = process.env.ZF_API_ORIGIN || 'http://127.0.0.1:8787';
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png' };

// 本地开发时把 /api/ 转发给存档服务（生产环境由 nginx 做同样的事）。
// 服务没起时返回 502，网页的云存档引导会超时/失败后照常加载游戏。
function proxyApi(req, res) {
  let target;
  try { target = new URL(req.url || '/', apiOrigin); } catch (e) {
    res.writeHead(400); res.end('bad url'); return;
  }
  const up = proxyRequest({
    hostname: target.hostname,
    port: target.port || 80,
    path: target.pathname + target.search,
    method: req.method,
    headers: Object.assign({}, req.headers, {
      host: target.host,
      'x-real-ip': req.socket.remoteAddress || '',
      'x-forwarded-for': req.socket.remoteAddress || '',
      'x-forwarded-proto': 'http',
    }),
  }, upRes => {
    res.writeHead(upRes.statusCode || 502, upRes.headers);
    upRes.pipe(res);
  });
  up.on('error', () => {
    if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end('{"ok":false,"error":"api_unreachable"}');
  });
  req.on('aborted', () => up.destroy());
  req.pipe(up);
}

createServer(async (req, res) => {
  const pathOnly = (req.url || '/').split('?')[0];
  if (pathOnly === '/api' || pathOnly.startsWith('/api/')) { proxyApi(req, res); return; }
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
