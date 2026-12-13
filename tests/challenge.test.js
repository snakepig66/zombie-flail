// 好友挑战的测试：解析启动参数、生成分享 query、接受 / 查询 / 结算挑战、分享标题。

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Save } from '../src/core/save.js';
import {
  parseChallenge, buildChallengeQuery, acceptChallenge, pendingChallenge, settleChallenge, challengeTitle,
} from '../src/game/challenge.js';

// 每个测试用自己的假存储，互不影响
function fresh() {
  const store = {};
  const platform = {
    read: (k, f) => (k in store ? JSON.parse(store[k]) : f),
    write: (k, v) => { store[k] = JSON.stringify(v); },
  };
  return { save: new Save(platform), store };
}

// 把 query 字符串还原成 parseChallenge 需要的对象（与平台层解析出来的形状一致）
function toQuery(str) {
  const out = {};
  str.split('&').forEach(pair => {
    const i = pair.indexOf('=');
    out[pair.slice(0, i)] = pair.slice(i + 1);
  });
  return out;
}

// 固定的时间戳，测试不依赖真实时间
const NOW = new Date(2026, 11, 11, 10, 0).getTime();
const FRIEND = { wave: 18, seed: 123456, name: '小明' };

test('parseChallenge：合法的启动参数能解析出波次、种子和昵称', () => {
  assert.deepEqual(parseChallenge({ c: '18', seed: '123456', n: '小明' }), { wave: 18, seed: 123456, name: '小明' });
  assert.deepEqual(parseChallenge({ c: 18, seed: 123456 }), { wave: 18, seed: 123456, name: '' }, '数字也接受，没有 n 时昵称为空串');
  assert.deepEqual(parseChallenge({ c: '1', seed: '1', n: '' }), { wave: 1, seed: 1, name: '' }, '下边界');
  assert.deepEqual(parseChallenge({ c: '999', seed: '2147483646' }), { wave: 999, seed: 2147483646, name: '' }, '上边界');
});

test('parseChallenge：缺失、越界、小数、带字母的参数都不合法', () => {
  const bad = [
    {}, { c: '18' }, { seed: '123456' }, { n: '小明' },                              // 缺失
    { c: '', seed: '1' }, { c: ' ', seed: '1' }, { c: null, seed: '1' }, { c: undefined, seed: '1' },
    { c: 0, seed: '1' }, { c: '0', seed: '1' }, { c: -1, seed: '1' }, { c: 1000, seed: '1' }, { c: '1000', seed: '1' },   // 越界
    { c: '1.5', seed: '1' }, { c: 1.5, seed: '1' }, { c: '18abc', seed: '1' }, { c: 'abc', seed: '1' }, { c: '1e2', seed: '1' },   // 小数、带字母
    { c: ' 18 ', seed: '1' }, { c: NaN, seed: '1' }, { c: Infinity, seed: '1' }, { c: true, seed: '1' }, { c: ['18'], seed: '1' }, { c: {}, seed: '1' },
    { c: '18', seed: '' }, { c: '18', seed: null }, { c: '18', seed: 0 }, { c: '18', seed: 2147483647 }, { c: '18', seed: -5 },
    { c: '18', seed: '1.5' }, { c: '18', seed: '12x' }, { c: '18', seed: '99999999999999999999' }, { c: '18', seed: ['1'] },
  ];
  for (const q of bad) assert.equal(parseChallenge(q), null, '不合法的参数应当返回 null：' + JSON.stringify(q));
});

test('parseChallenge：query 不是对象、为 null、为数组时返回 null 且不抛错', () => {
  const bad = [null, undefined, 'c=18&seed=123456', 18, true, ['c=18', 'seed=1'], [{ c: '18', seed: '1' }], () => ({ c: '18', seed: '1' })];
  for (const q of bad) {
    assert.doesNotThrow(() => parseChallenge(q));
    assert.equal(parseChallenge(q), null);
  }
  // 读取属性时抛错的对象也要接住
  const hostile = new Proxy({}, { get() { throw new Error('boom'); } });
  assert.equal(parseChallenge(hostile), null);
});

test('parseChallenge：昵称去掉首尾空白、最多保留 12 个字符、去掉控制字符', () => {
  const name = n => parseChallenge({ c: '1', seed: '1', n }).name;
  assert.equal(name('  小明  '), '小明', '首尾空白');
  assert.equal(name('　小明　'), '小明', '全角空格也算空白');
  assert.equal(name('   '), '', '只有空白时为空串');
  assert.equal(name('一二三四五六七八九十十一十二十三'), '一二三四五六七八九十十一', '13 个字只留 12 个');
  assert.equal(name('a\u0000b\u0007c\n'), 'abc', '控制字符一律去掉');
  assert.equal(name('😀'.repeat(13)), '😀'.repeat(12), '表情按字符数截断，不会从中间劈开');
  assert.equal(name(12345), '', '不是字符串时按没有昵称处理');
  assert.equal(name(null), '');
  assert.equal(name({}), '');
});

test('buildChallengeQuery：生成的 query 能被 parseChallenge 原样解析回来', () => {
  assert.equal(buildChallengeQuery(18, 123456), 'c=18&seed=123456');
  assert.equal(buildChallengeQuery('18', '123456'), 'c=18&seed=123456', '字符串参数也接受');
  for (const [wave, seed] of [[1, 1], [18, 123456], [999, 2147483646], [7, 2147483646]]) {
    const q = buildChallengeQuery(wave, seed);
    assert.notEqual(q, '');
    assert.deepEqual(parseChallenge(toQuery(q)), { wave, seed, name: '' }, '往返应当一致：' + q);
  }
});

test('buildChallengeQuery：参数不合法时返回空串', () => {
  const bad = [
    [0, 1], [1000, 1], [-1, 1], [1.5, 1], ['18abc', 1], ['1.5', 1], ['', 1], [NaN, 1], [null, 1], [undefined, 1], [true, 1],
    [18, 0], [18, 2147483647], [18, -5], [18, 1.5], [18, 'x'], [18, null], [18, undefined],
  ];
  for (const [wave, seed] of bad) assert.equal(buildChallengeQuery(wave, seed), '', '不合法的参数应当返回空串：' + wave + ' / ' + seed);
});

test('acceptChallenge：新的挑战写进存档并标记待写入，但不写盘', () => {
  const { save, store } = fresh();
  assert.equal(acceptChallenge(save, FRIEND, NOW), true, '第一次收到挑战应当算发生了变化');
  assert.deepEqual(save.data.challenge, { wave: 18, seed: 123456, name: '小明', at: NOW, beaten: false });
  assert.equal(save.dirty, true, '应当 mark()');
  assert.equal(Object.keys(store).length, 0, '是否 save() 由调用方决定，这里不应写盘');
  assert.equal(acceptChallenge(save, { wave: 3, seed: 9, name: '  小红  ' }, NOW + 1000), true);
  assert.equal(save.data.challenge.name, '小红', '昵称写进存档前同样要清洗');
  assert.equal(save.data.challenge.at, NOW + 1000, 'at 用调用方传入的时间');
});

test('acceptChallenge：同一个挑战不覆盖，保留已有的 beaten 状态', () => {
  const { save } = fresh();
  acceptChallenge(save, FRIEND, NOW);
  const first = { ...save.data.challenge };
  // 还没赢过：再来一次不覆盖，时间戳也不变
  assert.equal(acceptChallenge(save, { wave: 18, seed: 123456, name: '小明' }, NOW + 5000), false);
  assert.deepEqual(save.data.challenge, first);
  // 赢了之后再收到同一个挑战：beaten 必须保留
  assert.equal(settleChallenge(save, 19), true);
  assert.equal(acceptChallenge(save, { wave: 18, seed: 123456, name: '改了个名' }, NOW + 9000), false, 'wave 与 seed 都相同就算同一个挑战');
  assert.deepEqual(save.data.challenge, { wave: 18, seed: 123456, name: '小明', at: NOW, beaten: true });
});

test('acceptChallenge：wave 或 seed 不同就覆盖', () => {
  const { save } = fresh();
  acceptChallenge(save, FRIEND, NOW);
  settleChallenge(save, 19);
  assert.equal(acceptChallenge(save, { wave: 19, seed: 123456, name: '小红' }, NOW + 1), true, 'wave 不同');
  assert.deepEqual(save.data.challenge, { wave: 19, seed: 123456, name: '小红', at: NOW + 1, beaten: false }, '新挑战的 beaten 重新开始');
  assert.equal(acceptChallenge(save, { wave: 19, seed: 654321, name: '小红' }, NOW + 2), true, 'seed 不同');
  assert.equal(save.data.challenge.seed, 654321);
  assert.equal(acceptChallenge(save, { wave: 20, seed: 654321, name: '小红' }, NOW + 3), true, '两者都不同');
  assert.deepEqual(save.data.challenge, { wave: 20, seed: 654321, name: '小红', at: NOW + 3, beaten: false });
});

test('acceptChallenge：ch 为 null 或字段不合法时什么都不做并返回 false', () => {
  const bad = [null, undefined, 'x', 5, [], {}, { wave: 18 }, { seed: 123456 }, { wave: 0, seed: 1 }, { wave: 1000, seed: 1 }, { wave: 18, seed: 0 }, { wave: 18, seed: 2147483647 }, { wave: 1.5, seed: 1 }, { wave: '18abc', seed: 1 }];
  const { save } = fresh();
  for (const ch of bad) {
    assert.doesNotThrow(() => acceptChallenge(save, ch, NOW));
    assert.equal(acceptChallenge(save, ch, NOW), false);
  }
  assert.equal(save.data.challenge, undefined, '存档里不应出现挑战');
  assert.equal(save.dirty, false, '什么都没做就不该 mark()');
  // 存档里已有挑战时，收到不合法的 ch 也不应动它
  acceptChallenge(save, FRIEND, NOW);
  const before = { ...save.data.challenge };
  for (const ch of bad) assert.equal(acceptChallenge(save, ch, NOW), false);
  assert.deepEqual(save.data.challenge, before);
});

test('acceptChallenge：存档里的记录损坏时，新挑战直接覆盖', () => {
  const { save } = fresh();
  save.data.challenge = { wave: '18', seed: 123456, name: '小明', at: NOW, beaten: false };
  assert.equal(acceptChallenge(save, FRIEND, NOW + 1), true, '损坏的记录不算同一个挑战');
  assert.deepEqual(save.data.challenge, { wave: 18, seed: 123456, name: '小明', at: NOW + 1, beaten: false });
});

test('pendingChallenge：没有挑战时返回 null', () => {
  const { save } = fresh();
  assert.equal(save.data.challenge, undefined, '旧存档里没有 challenge 字段');
  assert.equal(pendingChallenge(save), null);
  assert.doesNotThrow(() => pendingChallenge(null));
  assert.equal(pendingChallenge(null), null);
});

test('pendingChallenge：还没完成的挑战原样返回，已成功的返回 null', () => {
  const { save } = fresh();
  acceptChallenge(save, FRIEND, NOW);
  assert.deepEqual(pendingChallenge(save), { wave: 18, seed: 123456, name: '小明', at: NOW, beaten: false });
  settleChallenge(save, 19);
  assert.equal(pendingChallenge(save), null, '已经超过的挑战不再待完成');
});

test('pendingChallenge：字段损坏时按「没有有效挑战」处理，不抛错', () => {
  const bad = [
    'x', 123, null, true, [],
    { wave: '18', seed: 1, name: '', at: 1, beaten: false },        // wave 是字符串
    { wave: 18, seed: '1', name: '', at: 1, beaten: false },        // seed 是字符串
    { wave: 0, seed: 1, name: '', at: 1, beaten: false },           // 越界
    { wave: 1000, seed: 1, name: '', at: 1, beaten: false },
    { wave: 18.5, seed: 1, name: '', at: 1, beaten: false },        // 小数
    { wave: 18, seed: 0, name: '', at: 1, beaten: false },
    { wave: 18, seed: 2147483647, name: '', at: 1, beaten: false },
    { wave: 18, seed: 1, name: '', at: 1, beaten: 'no' },           // beaten 不是布尔
    { wave: 18, seed: 1, name: '', at: 1 },                         // 缺少 beaten
    { wave: 18, seed: 1, beaten: false, at: 1 },                    // 缺少 name
    { wave: 18, seed: 1, name: 5, at: 1, beaten: false },           // name 不是字符串
  ];
  const { save } = fresh();
  for (const raw of bad) {
    save.data.challenge = raw;
    assert.doesNotThrow(() => pendingChallenge(save), '损坏的记录不应抛错：' + JSON.stringify(raw));
    assert.equal(pendingChallenge(save), null, '损坏的记录应当按没有挑战处理：' + JSON.stringify(raw));
    assert.equal(settleChallenge(save, 999), false, '损坏的记录不能被结算：' + JSON.stringify(raw));
  }
  // at 只是记录时间，不参与校验
  save.data.challenge = { wave: 18, seed: 1, name: '小明', beaten: false };
  assert.equal(pendingChallenge(save).wave, 18);
});

test('settleChallenge：严格超过才算成功，平手不算', () => {
  const { save } = fresh();
  acceptChallenge(save, FRIEND, NOW);
  assert.equal(settleChallenge(save, 17), false, '没超过');
  assert.equal(settleChallenge(save, 18), false, '平手不算超过');
  assert.equal(settleChallenge(save, 18.5), false, '不是整数波不算');
  assert.equal(settleChallenge(save, NaN), false);
  assert.equal(settleChallenge(save, -1), false);
  assert.equal(save.data.challenge.beaten, false, '没成功之前 beaten 一直是 false');
  assert.equal(settleChallenge(save, 19), true, '超过一波就算成功');
  assert.equal(save.data.challenge.beaten, true);
  assert.equal(save.dirty, true, '成功时应当 mark()');
  assert.equal(pendingChallenge(save), null);
});

test('settleChallenge：已经成功过的挑战再调用返回 false，只成功一次', () => {
  const { save } = fresh();
  acceptChallenge(save, FRIEND, NOW);
  assert.equal(settleChallenge(save, 19), true);
  assert.equal(settleChallenge(save, 19), false, '重复调用不应再次成功');
  assert.equal(settleChallenge(save, 99), false);
  assert.equal(save.data.challenge.beaten, true);
});

test('settleChallenge：存档里没有挑战时返回 false，且不抛错', () => {
  const { save } = fresh();
  assert.equal(settleChallenge(save, 99), false);
  assert.equal(save.dirty, false, '没有挑战时什么都不做');
  assert.equal(save.data.challenge, undefined);
  assert.doesNotThrow(() => settleChallenge(null, 99));
  assert.equal(settleChallenge(null, 99), false);
});

test('挑战全流程：分享链接里的挑战能原样接受并结算', () => {
  const { save } = fresh();
  const q = buildChallengeQuery(18, 123456);
  const ch = parseChallenge(toQuery(q));
  assert.deepEqual(ch, { wave: 18, seed: 123456, name: '' });
  assert.equal(acceptChallenge(save, ch, NOW), true);
  assert.deepEqual(pendingChallenge(save), { wave: 18, seed: 123456, name: '', at: NOW, beaten: false });
  assert.equal(settleChallenge(save, 18), false, '和好友打成平手');
  assert.equal(settleChallenge(save, 19), true, '超过好友一波');
  assert.equal(pendingChallenge(save), null);
});

test('challengeTitle：有成绩时带波次，没有成绩时用通用文案', () => {
  assert.equal(challengeTitle(18), '我在《向僵尸抡锤》撑到了第 18 波，同一局僵尸，来超过我');
  assert.equal(challengeTitle(1), '我在《向僵尸抡锤》撑到了第 1 波，同一局僵尸，来超过我');
  assert.equal(challengeTitle(0), '一起来抡锤打僵尸，别让僵尸碰到脑子！');
  assert.equal(challengeTitle(-3), '一起来抡锤打僵尸，别让僵尸碰到脑子！');
  assert.equal(challengeTitle(undefined), '一起来抡锤打僵尸，别让僵尸碰到脑子！');
  assert.equal(challengeTitle(null), '一起来抡锤打僵尸，别让僵尸碰到脑子！');
  // 微信分享卡片的标题不超过 30 个字
  for (const wave of [1, 9, 99, 999]) assert.ok(Array.from(challengeTitle(wave)).length <= 30, '第 ' + wave + ' 波的标题过长');
  assert.ok(Array.from(challengeTitle(0)).length <= 30);
});
