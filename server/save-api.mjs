// 存档 API 服务：用 node:http + node:sqlite 提供最小可用的玩家存档读写。
// 只依赖 Node 内置模块，Node v22+ 可直接运行。

import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';

const COOKIE_NAME = 'zf_player';
const COOKIE_MAX_AGE = 63072000; // 两年
const PLAYER_COOKIE_RE = /^[a-f0-9]{32}$/;
const PLAYER_HEADER_RE = /^[A-Za-z0-9_-]{16,64}$/;
const SAVE_MAX_CHARS = 240000;
const DEFAULT_MAX_BODY = 262144;
const RATE_WINDOW_MS = 60000;

// 取路径的父目录。这里不引入 node:path，同时兼容 Windows 的反斜杠。
function dirnameOf(file) {
  const index = Math.max(file.lastIndexOf('/'), file.lastIndexOf('\\'));
  if (index < 0) return '';
  if (index === 0) return file[0];
  if (index === 2 && /^[A-Za-z]:[\\/]/.test(file)) return file.slice(0, 3);
  return file.slice(0, index);
}

// 从 Cookie 头里取指定名字的值，找不到返回空字符串。
function readCookie(header, name) {
  if (typeof header !== 'string') return '';
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim();
  }
  return '';
}

// 解析玩家身份：合法 cookie > 合法 X-Player > 新生成的 32 位十六进制 id。
// 返回 { player, setCookie } 或 { error: 'bad_player' }。
function resolveIdentity(req) {
  const fromCookie = readCookie(req.headers.cookie, COOKIE_NAME);
  if (PLAYER_COOKIE_RE.test(fromCookie)) return { player: fromCookie, setCookie: false };

  const rawHeader = req.headers['x-player'];
  const header = Array.isArray(rawHeader) ? rawHeader.join(',') : rawHeader;
  if (typeof header === 'string') {
    const value = header.trim();
    // 明确带了非空但格式错误的 X-Player：直接报错，不悄悄换新 id。
    if (value && !PLAYER_HEADER_RE.test(value)) return { error: 'bad_player' };
    if (value) return { player: value, setCookie: true };
  }

  return { player: crypto.randomBytes(16).toString('hex'), setCookie: true };
}

// 反向代理或 TLS 直连时，Cookie 需要带上 Secure。
function isSecureRequest(req) {
  const proto = req.headers['x-forwarded-proto'];
  const first = typeof proto === 'string' ? proto.split(',')[0].trim().toLowerCase() : '';
  return first === 'https' || Boolean(req.socket && req.socket.encrypted);
}

// 只有白名单里的 Origin 才回 CORS 头。
function corsHeaders(req) {
  const configured = process.env.ZF_ALLOW_ORIGINS;
  if (!configured) return null;
  const origin = req.headers.origin;
  if (typeof origin !== 'string' || !origin) return null;
  const allowed = configured.split(',').map((item) => item.trim()).filter(Boolean);
  if (!allowed.includes(origin)) return null;
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,X-Player',
    Vary: 'Origin',
  };
}

// 统一的 JSON 响应：UTF-8、禁止缓存、禁止嗅探、始终带 Content-Length。
function sendJson(res, status, payload, extra = {}) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Length': body.length,
    ...extra,
  });
  res.end(body);
}

// 204 也要带上通用安全头与 Content-Length。
function sendNoContent(res, extra = {}) {
  res.writeHead(204, {
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Length': 0,
    ...extra,
  });
  res.end();
}

function buildCookie(player, req) {
  const secure = isSecureRequest(req) ? '; Secure' : '';
  return `${COOKIE_NAME}=${player}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${COOKIE_MAX_AGE}${secure}`;
}

// 读取请求体：超过上限立即结束，继续把剩余数据排空，避免连接卡住。
// 正常返回 { raw }，超限返回 { tooLarge: true }，中断返回 null。
function readBody(req, limit) {
  return new Promise((resolve) => {
    const chunks = [];
    let size = 0;
    let done = false;

    const finish = (value) => {
      if (done) return;
      done = true;
      req.removeListener('data', onData);
      req.removeListener('end', onEnd);
      req.removeListener('aborted', onAborted);
      req.removeListener('error', onError);
      resolve(value);
    };

    const onData = (chunk) => {
      if (done) return;
      size += chunk.length;
      if (size > limit) {
        finish({ tooLarge: true });
        req.resume(); // 丢弃剩余请求体
        return;
      }
      chunks.push(chunk);
    };
    const onEnd = () => finish({ raw: Buffer.concat(chunks).toString('utf8') });
    const onAborted = () => finish(null);
    const onError = () => finish(null);

    req.on('data', onData);
    req.on('end', onEnd);
    req.on('aborted', onAborted);
    req.on('error', onError);
  });
}

export function createSaveServer(opts = {}) {
  const dbPath = opts.dbPath || process.env.ZF_DB || 'saves.db';
  const maxBody = Number.isFinite(opts.maxBody) ? opts.maxBody : DEFAULT_MAX_BODY;
  const rateLimit = Number.isFinite(opts.rateLimit) ? opts.rateLimit : 240;
  const now = typeof opts.now === 'function' ? opts.now : Date.now;

  // 文件数据库先确保父目录存在；:memory: 不需要。
  if (dbPath !== ':memory:') {
    const dir = dirnameOf(dbPath);
    if (dir) fs.mkdirSync(dir, { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA busy_timeout = 5000');
  if (dbPath !== ':memory:') db.exec('PRAGMA journal_mode = WAL');
  db.exec(`CREATE TABLE IF NOT EXISTS saves (
    player TEXT PRIMARY KEY,
    data TEXT NOT NULL,
    version INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`);

  const stmtGet = db.prepare('SELECT data, version, updated_at FROM saves WHERE player = ?');
  const stmtCount = db.prepare('SELECT COUNT(*) AS n FROM saves');
  const stmtUpsert = db.prepare(
    'INSERT INTO saves (player, data, version, created_at, updated_at) VALUES (?, ?, ?, ?, ?) ' +
      'ON CONFLICT(player) DO UPDATE SET data=excluded.data, version=excluded.version, updated_at=excluded.updated_at'
  );

  // 统一读取当前时间，测试可以注入固定时钟。
  function currentTime() {
    const stamp = Number(now());
    return Number.isFinite(stamp) ? Math.trunc(stamp) : Date.now();
  }

  // 固定 60 秒窗口限流，避免高频写存档。
  const windows = new Map();

  function clientKey(req) {
    // nginx 用 X-Real-IP 写入它看到的真实地址；X-Forwarded-For 的最后一跳也是 nginx 追加的。
    // 不能取 X-Forwarded-For 的第一段：客户端可以自己伪造一段，nginx 只会把自己的地址追加在后面。
    const real = req.headers['x-real-ip'];
    const realIp = typeof real === 'string' ? real.trim() : '';
    if (realIp) return realIp;
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string') {
      const parts = forwarded.split(',').map((item) => item.trim()).filter(Boolean);
      if (parts.length) return parts[parts.length - 1];
    }
    return (req.socket && req.socket.remoteAddress) || 'unknown';
  }

  function checkRate(req, at) {
    if (!(rateLimit > 0)) return null;
    const key = clientKey(req);
    let entry = windows.get(key);
    if (!entry || at - entry.start >= RATE_WINDOW_MS) {
      entry = { start: at, count: 0 };
      windows.set(key, entry);
      // 偶尔清理过期窗口，防止地图无限增长。
      if (windows.size > 10000) {
        for (const [otherKey, other] of windows) {
          if (at - other.start >= RATE_WINDOW_MS) windows.delete(otherKey);
        }
      }
    }
    entry.count += 1;
    if (entry.count > rateLimit) {
      const retry = Math.max(1, Math.ceil((entry.start + RATE_WINDOW_MS - at) / 1000));
      return { retry };
    }
    return null;
  }

  // 身份解析并附加 Set-Cookie（仅对符合 cookie 格式的 32 位十六进制 id 下发，避免发回无效 cookie）。
  function identify(req) {
    const identity = resolveIdentity(req);
    const extra = {};
    if (identity.error) return { identity, extra };
    if (identity.setCookie && PLAYER_COOKIE_RE.test(identity.player)) extra['Set-Cookie'] = buildCookie(identity.player, req);
    return { identity, extra };
  }

  function saveLastSeen(obj) {
    const t = obj && Number(obj.lastSeen);
    return Number.isFinite(t) && t > 0 ? t : 0;
  }

  function handleHealth(req, res, common) {
    let players = 0;
    try {
      const row = stmtCount.get();
      players = Number(row && row.n) || 0;
    } catch (err) {
      console.error('save-api health query failed:', err);
      sendJson(res, 500, { ok: false, error: 'internal' }, common);
      return;
    }
    const uptime = Number(process.uptime().toFixed(2));
    sendJson(res, 200, { ok: true, uptime, players }, common);
  }

  function handleGetSave(req, res, common) {
    const { identity, extra } = identify(req);
    if (identity.error) {
      sendJson(res, 400, { ok: false, error: 'bad_player' }, common);
      return;
    }
    const headers = { ...common, ...extra };
    let row = null;
    try {
      row = stmtGet.get(identity.player) || null;
    } catch (err) {
      console.error('save-api get failed:', err);
      sendJson(res, 500, { ok: false, error: 'internal' }, headers);
      return;
    }

    let save = null;
    let updatedAt = 0;
    if (row) {
      updatedAt = Number(row.updated_at) || 0;
      try {
        save = JSON.parse(row.data);
      } catch {
        // 数据库里的 JSON 损坏时按无存档处理，不能让请求崩掉。
        save = null;
      }
    }
    sendJson(res, 200, { ok: true, player: identity.player, save, updatedAt }, headers);
  }

  async function handlePostSave(req, res, common) {
    const { identity, extra } = identify(req);
    if (identity.error) {
      req.resume();
      sendJson(res, 400, { ok: false, error: 'bad_player' }, common);
      return;
    }
    const headers = { ...common, ...extra };

    // Content-Length 明确超限时不必等请求体收完。
    const declared = Number(req.headers['content-length']);
    if (Number.isFinite(declared) && declared > maxBody) {
      sendJson(res, 413, { ok: false, error: 'too_large' }, headers);
      // 排空剩余请求体并安静处理客户端中断，避免连接或进程崩掉。
      req.on('error', () => {});
      req.resume();
      return;
    }

    const body = await readBody(req, maxBody);
    if (body === null) return; // 客户端提前断开，安静收场
    if (body.tooLarge) {
      sendJson(res, 413, { ok: false, error: 'too_large' }, headers);
      return;
    }

    let parsed;
    try {
      parsed = JSON.parse(body.raw);
    } catch {
      sendJson(res, 400, { ok: false, error: 'bad_json' }, headers);
      return;
    }

    const save = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed.save : undefined;
    const isPlainObject =
      save !== null &&
      typeof save === 'object' &&
      !Array.isArray(save) &&
      (Object.getPrototypeOf(save) === Object.prototype || Object.getPrototypeOf(save) === null);
    if (!isPlainObject || typeof save.version !== 'number' || !Number.isFinite(save.version)) {
      sendJson(res, 400, { ok: false, error: 'bad_save' }, headers);
      return;
    }

    let text;
    try {
      text = JSON.stringify(save);
    } catch {
      sendJson(res, 400, { ok: false, error: 'bad_save' }, headers);
      return;
    }
    if (typeof text !== 'string' || text.length > SAVE_MAX_CHARS) {
      sendJson(res, 400, { ok: false, error: 'bad_save' }, headers);
      return;
    }

    const force = parsed.force === true;
    const updatedAt = currentTime();
    try {
      // 防止多标签页/乱序请求/网络抖动用旧 lastSeen 静默覆盖新进度；主动重置时带 force: true 放行。
      if (!force) {
        const existing = stmtGet.get(identity.player) || null;
        if (existing) {
          let existingSave = null;
          try { existingSave = JSON.parse(existing.data); } catch { existingSave = null; }
          const existingTs = saveLastSeen(existingSave);
          const incomingTs = saveLastSeen(save);
          if (existingTs > 0 && incomingTs > 0 && incomingTs < existingTs) {
            sendJson(res, 409, {
              ok: false,
              error: 'stale_save',
              updatedAt: Number(existing.updated_at) || 0,
              serverLastSeen: existingTs,
            }, headers);
            return;
          }
        }
      }
      stmtUpsert.run(identity.player, text, save.version, updatedAt, updatedAt);
    } catch (err) {
      console.error('save-api upsert failed:', err);
      sendJson(res, 500, { ok: false, error: 'internal' }, headers);
      return;
    }
    sendJson(res, 200, { ok: true, player: identity.player, updatedAt }, headers);
  }

  const server = http.createServer((req, res) => {
    // 客户端中断请求时安静处理，不让连接错误冒泡成未捕获异常。
    req.on('error', () => {});
    const common = corsHeaders(req) || {};
    let path;
    try {
      path = new URL(req.url || '/', 'http://localhost').pathname;
    } catch {
      sendJson(res, 400, { ok: false, error: 'bad_request' }, common);
      return;
    }

    const isSave = path === '/api/save';
    const isHealth = path === '/api/health';
    if (!isSave && !isHealth) {
      if (req.method === 'POST') req.resume();
      sendJson(res, 404, { ok: false, error: 'not_found' }, common);
      return;
    }

    // 预检请求不依赖身份、不消耗限流额度。
    if (req.method === 'OPTIONS') {
      sendNoContent(res, common);
      return;
    }

    if (isHealth) {
      if (req.method !== 'GET') {
        req.resume();
        sendJson(res, 405, { ok: false, error: 'method_not_allowed' }, { ...common, Allow: 'GET, OPTIONS' });
        return;
      }
      handleHealth(req, res, common);
      return;
    }

    if (req.method !== 'GET' && req.method !== 'POST') {
      req.resume();
      sendJson(res, 405, { ok: false, error: 'method_not_allowed' }, { ...common, Allow: 'GET, POST, OPTIONS' });
      return;
    }

    const limited = checkRate(req, currentTime());
    if (limited) {
      if (req.method === 'POST') req.resume();
      sendJson(res, 429, { ok: false, error: 'rate_limited' }, { ...common, 'Retry-After': String(limited.retry) });
      return;
    }

    if (req.method === 'GET') {
      handleGetSave(req, res, common);
    } else {
      handlePostSave(req, res, common).catch((err) => {
        console.error('save-api post failed:', err);
        if (!res.headersSent) sendJson(res, 500, { ok: false, error: 'internal' }, common);
      });
    }
  });

  let closing = null;
  function close() {
    if (closing) return closing;
    closing = new Promise((resolve) => {
      const finish = () => {
        try {
          db.close();
        } catch {
          // 已关闭则忽略，保证 close() 幂等。
        }
        resolve();
      };
      if (server.listening) {
        server.close(() => finish());
      } else {
        finish();
      }
    });
    return closing;
  }

  return { server, db, close };
}

// 直接运行：监听 ZF_HOST / ZF_PORT，并在退出信号时优雅关闭。
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const host = process.env.ZF_HOST || '127.0.0.1';
  const port = Number(process.env.ZF_PORT || 8787);
  const dbPath = process.env.ZF_DB || 'saves.db';
  const app = createSaveServer({ dbPath });

  app.server.listen(port, host, () => {
    const address = app.server.address();
    const actualPort = address && typeof address === 'object' ? address.port : port;
    console.log(`save-api listening on http://${host}:${actualPort} (db: ${dbPath})`);
  });

  let shuttingDown = false;
  const shutdown = () => {
    if (shuttingDown) return;
    shuttingDown = true;
    app.close().then(() => process.exit(0));
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}
