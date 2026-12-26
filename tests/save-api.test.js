// 存档 API 的端到端测试：用 node:test 在内存数据库上跑真实 HTTP 请求。
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createSaveServer } from '../server/save-api.mjs';

let app;
let base;
let firstPlayer = '';
let firstCookie = '';

// 取出响应里下发的 zf_player cookie 值。
function cookieValue(res) {
  const raw = res.headers.get('set-cookie') || '';
  const match = raw.match(/zf_player=([a-f0-9]{32})/);
  return match ? match[1] : '';
}

async function getSave(headers = {}) {
  const res = await fetch(`${base}/api/save`, { headers });
  const body = await res.json();
  return { res, body };
}

async function postSave(save, headers = {}) {
  const res = await fetch(`${base}/api/save`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ save }),
  });
  const body = await res.json();
  return { res, body };
}

before(async () => {
  app = createSaveServer({ dbPath: ':memory:', rateLimit: 0 });
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  const address = app.server.address();
  base = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  await app.close();
});

test('健康检查返回 ok 和玩家数量', async () => {
  const res = await fetch(`${base}/api/health`);
  assert.equal(res.status, 200, '健康检查应返回 200');
  const body = await res.json();
  assert.equal(body.ok, true, '健康检查的 ok 应为 true');
  assert.equal(typeof body.players, 'number', '健康检查应返回数字类型的玩家数量');
  assert.equal(typeof body.uptime, 'number', '健康检查应返回数字类型的运行时长');
  assert.equal(res.headers.get('cache-control'), 'no-store', '响应应禁止缓存');
});

test('首次 GET 存档返回空存档并下发 HttpOnly cookie', async () => {
  const { res, body } = await getSave();
  assert.equal(res.status, 200, '首次 GET /api/save 应返回 200');
  assert.equal(body.ok, true, '首次 GET 的 ok 应为 true');
  assert.equal(body.save, null, '首次 GET 的 save 应为 null');
  assert.equal(body.updatedAt, 0, '首次 GET 的 updatedAt 应为 0');

  const setCookie = res.headers.get('set-cookie');
  assert.ok(setCookie, '首次 GET 应下发 Set-Cookie');
  assert.match(setCookie, /zf_player=[a-f0-9]{32}/, 'Set-Cookie 应包含 32 位小写十六进制玩家 id');
  assert.match(setCookie, /HttpOnly/, 'Set-Cookie 应包含 HttpOnly');
  assert.match(setCookie, /SameSite=Lax/, 'Set-Cookie 应包含 SameSite=Lax');

  firstPlayer = body.player;
  assert.match(firstPlayer, /^[a-f0-9]{32}$/, 'GET 返回的 player 应为 32 位小写十六进制');
  firstCookie = `zf_player=${cookieValue(res)}`;
  assert.equal(firstCookie, `zf_player=${firstPlayer}`, 'Cookie 值应与返回的 player 一致');
});

test('POST 后再 GET 能读回同一份存档', async () => {
  const save = { version: 3, coins: 42, name: '测试存档', nested: { stage: 2 }, list: [1, 2, 3] };
  const posted = await postSave(save, { cookie: firstCookie });
  assert.equal(posted.res.status, 200, '合法 POST 应返回 200');
  assert.equal(posted.body.ok, true, '合法 POST 的 ok 应为 true');
  assert.equal(posted.body.player, firstPlayer, 'POST 应写入 cookie 对应的玩家');
  assert.ok(posted.body.updatedAt > 0, 'POST 应返回大于 0 的 updatedAt');

  const row = app.db.prepare('SELECT version FROM saves WHERE player = ?').get(firstPlayer);
  assert.equal(row.version, 3, '数据库里的 version 应为 3');

  const got = await getSave({ cookie: firstCookie });
  assert.equal(got.res.status, 200, 'GET 存档应返回 200');
  assert.equal(got.body.player, firstPlayer, 'GET 应返回同一玩家');
  assert.deepEqual(got.body.save, save, 'GET 读回的存档应与 POST 的存档完全一致');
  assert.ok(got.body.updatedAt > 0, 'GET 应返回大于 0 的 updatedAt');
});

test('两个不同的 X-Player 玩家数据相互隔离', async () => {
  const playerA = 'player-A-000000000000';
  const playerB = 'player-B-000000000000';

  const saveA = { version: 1, owner: 'A' };
  const postedA = await postSave(saveA, { 'x-player': playerA });
  assert.equal(postedA.res.status, 200, '玩家 A 的 POST 应返回 200');
  assert.equal(postedA.body.player, playerA, 'POST 应使用 X-Player 指定的玩家 A');

  const beforeB = await getSave({ 'x-player': playerB });
  assert.equal(beforeB.body.player, playerB, 'GET 应使用 X-Player 指定的玩家 B');
  assert.equal(beforeB.body.save, null, '玩家 B 尚未存档时应返回 null');

  const saveB = { version: 2, owner: 'B' };
  const postedB = await postSave(saveB, { 'x-player': playerB });
  assert.equal(postedB.res.status, 200, '玩家 B 的 POST 应返回 200');

  const gotA = await getSave({ 'x-player': playerA });
  const gotB = await getSave({ 'x-player': playerB });
  assert.deepEqual(gotA.body.save, saveA, '玩家 A 应读回自己的存档');
  assert.deepEqual(gotB.body.save, saveB, '玩家 B 应读回自己的存档');
});

test('有效 cookie 优先于 X-Player', async () => {
  const playerB = 'priority-player-000000';
  const both = await getSave({ cookie: firstCookie, 'x-player': playerB });
  assert.equal(both.body.player, firstPlayer, '同时带 cookie 和 X-Player 时应使用 cookie 的玩家');
  assert.notEqual(both.body.save, null, 'cookie 对应的存档不应为空');
  assert.equal(both.res.headers.get('set-cookie'), null, '已有有效 cookie 时不应重复下发 Set-Cookie');

  const onlyB = await getSave({ 'x-player': playerB });
  assert.equal(onlyB.body.player, playerB, '只带 X-Player 时应使用 X-Player 的玩家');
  assert.equal(onlyB.body.save, null, '只带玩家 B 的请求不应看到玩家 A 的存档');
});

test('第二次 POST 覆盖旧存档并保留 created_at', async () => {
  const beforeRow = app.db.prepare('SELECT created_at FROM saves WHERE player = ?').get(firstPlayer);
  assert.ok(beforeRow, '覆盖测试前玩家应已有存档');

  const replacement = { version: 4, coins: 99, stage: 7 };
  const posted = await postSave(replacement, { cookie: firstCookie });
  assert.equal(posted.res.status, 200, '覆盖存档的 POST 应返回 200');

  const afterRow = app.db.prepare('SELECT created_at FROM saves WHERE player = ?').get(firstPlayer);
  assert.equal(afterRow.created_at, beforeRow.created_at, '覆盖存档时应保留 created_at');

  const got = await getSave({ cookie: firstCookie });
  assert.deepEqual(got.body.save, replacement, 'GET 应读回覆盖后的新存档');
});

test('非法 JSON 请求体返回 400 bad_json', async () => {
  const res = await fetch(`${base}/api/save`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-player': 'validation-aaaaaaaaaaaa' },
    body: '{ 这不是合法 JSON',
  });
  assert.equal(res.status, 400, '非法 JSON 应返回 400');
  const body = await res.json();
  assert.equal(body.error, 'bad_json', '非法 JSON 的错误码应为 bad_json');
});

test('缺少 save 字段返回 400 bad_save', async () => {
  const res = await fetch(`${base}/api/save`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-player': 'validation-bbbbbbbbbbbb' },
    body: JSON.stringify({ version: 1 }),
  });
  assert.equal(res.status, 400, '缺少 save 字段应返回 400');
  const body = await res.json();
  assert.equal(body.error, 'bad_save', '缺少 save 字段的错误码应为 bad_save');
});

test('save 为数组时返回 400 bad_save', async () => {
  const res = await fetch(`${base}/api/save`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-player': 'validation-cccccccccccc' },
    body: JSON.stringify({ save: [1, 2, 3] }),
  });
  assert.equal(res.status, 400, 'save 为数组应返回 400');
  const body = await res.json();
  assert.equal(body.error, 'bad_save', 'save 为数组的错误码应为 bad_save');
});

test('save.version 缺失时返回 400 bad_save', async () => {
  const res = await fetch(`${base}/api/save`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-player': 'validation-dddddddddddd' },
    body: JSON.stringify({ save: { coins: 1 } }),
  });
  assert.equal(res.status, 400, '缺少 version 应返回 400');
  const body = await res.json();
  assert.equal(body.error, 'bad_save', '缺少 version 的错误码应为 bad_save');
});

test('请求体超过 maxBody 时返回 413 too_large', async () => {
  const oversized = JSON.stringify({ save: { version: 1, padding: 'x'.repeat(262144) } });
  assert.ok(oversized.length > 262144, '测试请求体应大于默认 maxBody');
  const res = await fetch(`${base}/api/save`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-player': 'validation-eeeeeeeeeeee' },
    body: oversized,
  });
  assert.equal(res.status, 413, '超大请求体应返回 413');
  const body = await res.json();
  assert.equal(body.error, 'too_large', '超大请求体的错误码应为 too_large');
});

test('非空但格式错误的 X-Player 返回 400 bad_player', async () => {
  const { res, body } = await getSave({ 'x-player': 'bad player!' });
  assert.equal(res.status, 400, '非法 X-Player 应返回 400');
  assert.equal(body.error, 'bad_player', '非法 X-Player 的错误码应为 bad_player');
  assert.equal(res.headers.get('set-cookie'), null, '非法 X-Player 不应下发新 cookie');
});

test('非法 cookie 会生成新的合法 cookie 和玩家 id', async () => {
  const badValue = 'NOT_A_VALID_COOKIE';
  const { res, body } = await getSave({ cookie: `zf_player=${badValue}` });
  assert.equal(res.status, 200, '非法 cookie 不应导致请求失败');
  const setCookie = res.headers.get('set-cookie');
  assert.ok(setCookie, '非法 cookie 时应下发新的 Set-Cookie');
  assert.match(setCookie, /zf_player=[a-f0-9]{32}/, '新 Set-Cookie 应包含合法玩家 id');
  assert.equal(cookieValue(res), body.player, '新 cookie 的值应与返回的玩家 id 一致');
  assert.match(body.player, /^[a-f0-9]{32}$/, '新生成的玩家 id 应为 32 位小写十六进制');
  assert.notEqual(body.player, badValue, '新玩家 id 不应沿用非法 cookie 的值');
});

test('同一 IP 超过每分钟限额返回 429，health 不受限', async () => {
  const limited = createSaveServer({ dbPath: ':memory:', rateLimit: 2 });
  await new Promise((resolve) => limited.server.listen(0, '127.0.0.1', resolve));
  const port = limited.server.address().port;
  const url = `http://127.0.0.1:${port}`;
  const headers = { 'x-real-ip': '203.0.113.9' };
  try {
    for (let i = 0; i < 2; i++) {
      const res = await fetch(`${url}/api/save`, { headers });
      assert.equal(res.status, 200, '限额内的第 ' + (i + 1) + ' 次 GET 应返回 200');
    }
    const third = await fetch(`${url}/api/save`, { headers });
    assert.equal(third.status, 429, '超过限额的 GET 应返回 429');
    const body = await third.json();
    assert.equal(body.error, 'rate_limited', '超限错误码应为 rate_limited');
    assert.ok(Number(third.headers.get('retry-after')) > 0, '429 应带正的 Retry-After');
    const health = await fetch(`${url}/api/health`);
    assert.equal(health.status, 200, 'health 不应被存档限流影响');
  } finally {
    await limited.close();
  }
});

test('内存数据库服务可以创建并幂等关闭', async () => {
  const extra = createSaveServer({ dbPath: ':memory:', rateLimit: 0 });
  assert.ok(extra.server, '应返回 http server');
  assert.ok(extra.db, '应返回 sqlite 数据库');
  await extra.close();
  await extra.close();
});

test('旧 lastSeen 的 POST 返回 409 stale_save，带 force:true 可重置覆盖', async () => {
  const player = 'monotonic-player-0000';
  const fresh = { version: 5, lastSeen: 5000, coins: 300 };
  const stale = { version: 5, lastSeen: 1000, coins: 5 };
  const r1 = await postSave(fresh, { 'x-player': player });
  assert.equal(r1.res.status, 200);
  assert.equal(r1.res.headers.get('set-cookie'), null, '非 32 位十六进制 X-Player 不应回发无效 cookie');

  const r2 = await postSave(stale, { 'x-player': player });
  assert.equal(r2.res.status, 409, '较旧存档应被拒绝');
  assert.equal(r2.body.error, 'stale_save');
  assert.equal(r2.body.serverLastSeen, 5000);

  const kept = await getSave({ 'x-player': player });
  assert.equal(kept.body.save.coins, 300, '服务端仍应保留新存档');

  const forced = await fetch(`${base}/api/save`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-player': player },
    body: JSON.stringify({ save: stale, force: true }),
  });
  assert.equal(forced.status, 200, '主动重置带 force:true 应放行');
  const after = await getSave({ 'x-player': player });
  assert.equal(after.body.save.coins, 5);
});
