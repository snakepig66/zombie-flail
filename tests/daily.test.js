// 每日挑战的测试：种子、词条、次数、跨天重置、奖励与异常输入。

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Save } from '../src/core/save.js';
import {
  DAILY_TRIES, DAILY_REWARD_PER_WAVE, DAILY_CLEAR_BONUS, DAILY_MODIFIERS,
  dailySeed, dailyModifier, dailyState, dailyLeft, dailyStart, dailyFinish, dailyCountdown,
} from '../src/game/daily.js';

// 每个测试用自己的假存储，互不影响
function fresh() {
  const store = {};
  const platform = {
    read: (k, f) => (k in store ? JSON.parse(store[k]) : f),
    write: (k, v) => { store[k] = JSON.stringify(v); },
  };
  const save = new Save(platform);
  return { save, store };
}

// 固定的时间点（本地时区）：2026-12-11 上午 10 点与第二天。测试不依赖真实时间。
const DAY1 = new Date(2026, 11, 11, 10, 0, 0).getTime();
const DAY2 = new Date(2026, 11, 12, 10, 0, 0).getTime();
const DAY1_KEY = '2026-12-11';
const DAY2_KEY = '2026-12-12';

// 从 2026-01-01 起连续 n 天的日期字符串
function dayKeys(n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const d = new Date(Date.UTC(2026, 0, 1) + i * 86400000);
    const p = v => String(v).padStart(2, '0');
    out.push(d.getUTCFullYear() + '-' + p(d.getUTCMonth() + 1) + '-' + p(d.getUTCDate()));
  }
  return out;
}

// 词条各项数值的合理范围
const RANGES = {
  atk: [-0.5, 1.5], crit: [-0.5, 1.5], chain: [-0.5, 1.5], hand: [-0.5, 1.5], gold: [-0.5, 1.5],
  // 僵尸速度、僵尸生命可以是负数（更慢、更脆是「得」）
  life: [-2, 2], reach: [0.5, 2], size: [0.5, 2], shotSpeed: [-0.3, 0.5], shotHp: [-0.3, 0.5], count: [0.5, 2],
};

// 这一项对玩家是得（1）还是失（-1）
function effect(key, v) {
  switch (key) {
    // 加成类：正数是得，负数是失
    case 'atk': case 'crit': case 'chain': case 'hand': case 'gold': case 'life':
      return v > 0 ? 1 : v < 0 ? -1 : 0;
    // 链条更长、锤头更大是得
    case 'reach': case 'size':
      return v > 1 ? 1 : v < 1 ? -1 : 0;
    // 僵尸更多、更快、更硬是失
    case 'count':
      return v > 1 ? -1 : v < 1 ? 1 : 0;
    case 'shotSpeed': case 'shotHp':
      return v > 0 ? -1 : v < 0 ? 1 : 0;
    default:
      return 0;
  }
}

test('种子：同一天恒定，不同天不同，且落在 1..2147483646', () => {
  assert.equal(dailySeed(DAY1_KEY), dailySeed(DAY1_KEY));
  assert.notEqual(dailySeed('2026-12-11'), dailySeed('2026-12-12'), '相邻两天');
  assert.notEqual(dailySeed('2026-12-11'), dailySeed('2025-12-11'), '年份不同');
  assert.notEqual(dailySeed('2026-12-11'), dailySeed('2026-11-12'), '月和日对调');
  const seeds = dayKeys(400).map(k => dailySeed(k));
  for (const s of seeds) {
    assert.ok(Number.isInteger(s) && s >= 1 && s <= 2147483646, '种子 ' + s + ' 应当是 1..2147483646 的整数');
  }
  assert.equal(new Set(seeds).size, seeds.length, '不同日期的种子不应重复');
});

test('种子：异常输入也能得到合法种子', () => {
  for (const bad of [undefined, null, '', 0, 123, {}, [], NaN, true]) {
    const s = dailySeed(bad);
    assert.ok(Number.isInteger(s) && s >= 1 && s <= 2147483646, '输入 ' + String(bad) + ' 应当得到合法种子');
  }
});

test('词条：同一天恒定，相邻两天不同', () => {
  const first = dailyModifier(DAY1_KEY);
  assert.deepEqual(dailyModifier(DAY1_KEY), first);
  assert.deepEqual(Object.keys(first).sort(), ['desc', 'id', 'mods', 'name']);
  assert.ok(DAILY_MODIFIERS.some(m => m.id === first.id), '词条应当来自词条表');
  // 返回的是副本：调用方改了不会弄脏词条表
  first.mods.atk = 999;
  first.name = '改了';
  assert.deepEqual(dailyModifier(DAY1_KEY).mods, dailyModifier(DAY1_KEY).mods);
  assert.notEqual(dailyModifier(DAY1_KEY).name, '改了');
  const ids = dayKeys(400).map(k => dailyModifier(k).id);
  assert.equal(new Set(ids).size, DAILY_MODIFIERS.length, '一段时间里每个词条都应当出现过');
  for (let i = 1; i < ids.length; i++) {
    assert.notEqual(ids[i], ids[i - 1], '相邻两天不应是同一个词条');
  }
});

test('词条表：至少 8 个，id 不重复，名字两到四个字，说明不超过 22 个字', () => {
  assert.ok(DAILY_MODIFIERS.length >= 8, '至少要有 8 个词条');
  assert.equal(new Set(DAILY_MODIFIERS.map(m => m.id)).size, DAILY_MODIFIERS.length, 'id 不应重复');
  for (const m of DAILY_MODIFIERS) {
    assert.equal(typeof m.id, 'string');
    const nameLen = Array.from(m.name).length;
    assert.ok(nameLen >= 2 && nameLen <= 4, m.name + ' 的名字应当是两到四个字');
    const hanzi = (m.desc.match(/[\u4e00-\u9fa5]/g) || []).length;
    assert.ok(hanzi <= 22 && Array.from(m.desc).length <= 22, m.name + ' 的说明应当不超过 22 个字');
  }
});

test('词条的 mods：键与数值都在合理范围内，每一条都有得有失', () => {
  for (const m of DAILY_MODIFIERS) {
    const keys = Object.keys(m.mods);
    assert.ok(keys.length >= 2, m.name + ' 应当至少有两条修正');
    let gains = 0, losses = 0;
    for (const k of keys) {
      const range = RANGES[k];
      assert.ok(range, m.name + ' 的键 ' + k + ' 不在约定之内');
      const v = m.mods[k];
      assert.equal(typeof v, 'number', m.name + ' 的 ' + k + ' 应当是数字');
      assert.ok(Number.isFinite(v) && v >= range[0] && v <= range[1], m.name + ' 的 ' + k + '=' + v + ' 超出合理范围');
      if (k === 'life') assert.ok(Number.isInteger(v), m.name + ' 的 life 应当是整数');
      const e = effect(k, v);
      if (e > 0) gains++;
      else if (e < 0) losses++;
    }
    assert.ok(gains >= 1, m.name + ' 应当有得');
    assert.ok(losses >= 1, m.name + ' 应当有失');
  }
});

test('每天 3 次：用完后 dailyStart 返回 no-tries，且写进存档', () => {
  const { save, store } = fresh();
  assert.equal(dailyLeft(save, DAY1), 3);
  for (let i = 1; i <= DAILY_TRIES; i++) {
    const st = dailyStart(save, DAY1);
    assert.equal(st.ok, true);
    assert.equal(st.day, DAY1_KEY);
    assert.equal(st.seed, dailySeed(DAY1_KEY));
    assert.deepEqual(st.modifier, dailyModifier(DAY1_KEY));
    assert.equal(dailyLeft(save, DAY1), DAILY_TRIES - i);
  }
  assert.deepEqual(dailyStart(save, DAY1), { ok: false, reason: 'no-tries' });
  assert.deepEqual(dailyState(save, DAY1), { day: DAY1_KEY, tries: 3, best: 0, cleared: false });
  // 写盘：换一个新存档读回来，次数还在
  const again = new Save({ read: (k, f) => (k in store ? JSON.parse(store[k]) : f), write: () => {} });
  assert.equal(dailyLeft(again, DAY1), 0);
  assert.equal(dailyStart(again, DAY1).ok, false);
});

test('只在开局时扣次数：只读取状态不会消耗次数', () => {
  const { save } = fresh();
  for (let i = 0; i < 10; i++) { dailyState(save, DAY1); dailyLeft(save, DAY1); }
  assert.equal(dailyState(save, DAY1).tries, 0);
  assert.equal(dailyLeft(save, DAY1), 3);
});

test('跨天后次数与最好成绩重置', () => {
  const { save } = fresh();
  dailyStart(save, DAY1);
  dailyFinish(save, 7, false, DAY1);
  assert.deepEqual(dailyState(save, DAY1), { day: DAY1_KEY, tries: 1, best: 7, cleared: false });
  // 第二天：次数、最好成绩、通关标记全部清零
  assert.deepEqual(dailyState(save, DAY2), { day: DAY2_KEY, tries: 0, best: 0, cleared: false });
  assert.equal(dailyLeft(save, DAY2), 3);
  const st = dailyStart(save, DAY2);
  assert.equal(st.ok, true);
  assert.equal(st.day, DAY2_KEY);
  assert.equal(st.seed, dailySeed(DAY2_KEY));
  // 昨天的成绩不会带到今天：今天撑到第 2 波也算刷新
  const r = dailyFinish(save, 2, false, DAY2);
  assert.equal(r.improved, true);
  assert.equal(r.reward, 2 * DAILY_REWARD_PER_WAVE);
  // 跨过零点的那一刻就算第二天
  const late = new Date(2026, 11, 11, 23, 59, 59).getTime();
  const early = new Date(2026, 11, 12, 0, 0, 1).getTime();
  assert.equal(dailyState(save, late).day, DAY1_KEY);
  assert.equal(dailyState(save, early).day, DAY2_KEY);
});

test('只有刷新最好成绩才发奖励：重复提交同波次或更低的波次不发', () => {
  const { save } = fresh();
  const first = dailyFinish(save, 5, false, DAY1);
  assert.deepEqual(first, { best: 5, improved: true, reward: 5 * DAILY_REWARD_PER_WAVE, triesLeft: 3 });
  assert.equal(save.data.coins, 125);
  const same = dailyFinish(save, 5, false, DAY1);
  assert.deepEqual(same, { best: 5, improved: false, reward: 0, triesLeft: 3 });
  const worse = dailyFinish(save, 3, false, DAY1);
  assert.equal(worse.improved, false);
  assert.equal(worse.reward, 0);
  assert.equal(worse.best, 5, '最好成绩不会被更差的成绩顶掉');
  const better = dailyFinish(save, 8, false, DAY1);
  assert.equal(better.reward, 3 * DAILY_REWARD_PER_WAVE, '只算比之前多撑的 3 波');
  assert.equal(better.best, 8);
  assert.equal(save.data.coins, 125 + 75);
  assert.equal(save.data.stats.coinsEarned, 200);
});

test('通关奖金当天只发一次，跨天后重新计算', () => {
  const { save } = fresh();
  const first = dailyFinish(save, 16, true, DAY1);
  assert.equal(first.reward, 16 * DAILY_REWARD_PER_WAVE + DAILY_CLEAR_BONUS);
  assert.equal(dailyState(save, DAY1).cleared, true);
  const second = dailyFinish(save, 17, true, DAY1);
  assert.equal(second.reward, DAILY_REWARD_PER_WAVE, '第二次通关不再发通关奖金');
  assert.equal(dailyFinish(save, 17, true, DAY1).reward, 0);
  assert.equal(save.data.coins, 16 * DAILY_REWARD_PER_WAVE + DAILY_CLEAR_BONUS + DAILY_REWARD_PER_WAVE);
  // 第二天重新开始
  const next = dailyFinish(save, 16, true, DAY2);
  assert.equal(next.reward, 16 * DAILY_REWARD_PER_WAVE + DAILY_CLEAR_BONUS);
});

test('通关但没有刷新最好成绩时不发奖励', () => {
  const { save } = fresh();
  dailyFinish(save, 20, false, DAY1);
  const coins = save.data.coins;
  const r = dailyFinish(save, 16, true, DAY1);
  assert.deepEqual(r, { best: 20, improved: false, reward: 0, triesLeft: 3 });
  assert.equal(save.data.coins, coins);
  assert.equal(dailyState(save, DAY1).cleared, true);
});

test('结算不扣次数：triesLeft 是今天剩下的次数', () => {
  const { save } = fresh();
  dailyStart(save, DAY1);
  assert.equal(dailyFinish(save, 4, false, DAY1).triesLeft, 2);
  assert.equal(dailyLeft(save, DAY1), 2);
  dailyStart(save, DAY1);
  dailyStart(save, DAY1);
  assert.equal(dailyFinish(save, 1, false, DAY1).triesLeft, 0);
});

test('旧存档没有 daily 字段时不抛错，并自动补上', () => {
  const { save } = fresh();
  assert.equal(save.data.daily, undefined, '新存档里本来没有这个字段');
  const st = dailyState(save, DAY1);
  assert.deepEqual(st, { day: DAY1_KEY, tries: 0, best: 0, cleared: false });
  assert.equal(save.data.daily, st, '返回的就是存档里的那个对象');
  assert.equal(dailyLeft(save, DAY1), 3);
  assert.equal(dailyStart(save, DAY1).ok, true);
  assert.equal(dailyFinish(save, 3, false, DAY1).reward, 75);
  // 存档里真的缺这个字段时也一样
  delete save.data.daily;
  assert.equal(dailyState(save, DAY1).tries, 0);
});

test('被改坏的 daily 字段会被纠正', () => {
  const { save } = fresh();
  const clean = { day: DAY1_KEY, tries: 0, best: 0, cleared: false };
  const cases = [
    [null, clean],
    [undefined, clean],
    ['abc', clean],
    [42, clean],
    [[], clean],
    [{}, clean],
    [{ day: '2020-01-01', tries: 1, best: 9, cleared: true }, clean],
    [{ day: DAY1_KEY, tries: 'x', best: -5, cleared: 'yes' }, clean],
    [{ day: DAY1_KEY, tries: NaN, best: NaN }, clean],
    [{ day: DAY1_KEY, tries: 99, best: 6, cleared: true }, { day: DAY1_KEY, tries: 3, best: 6, cleared: true }],
    [{ day: DAY1_KEY, tries: 2.7, best: 4.9, cleared: 1 }, { day: DAY1_KEY, tries: 2, best: 4, cleared: false }],
    [{ day: DAY1_KEY, tries: -4, best: 3 }, { day: DAY1_KEY, tries: 0, best: 3, cleared: false }],
  ];
  for (const [bad, want] of cases) {
    save.data.daily = bad;
    const st = dailyState(save, DAY1);
    assert.deepEqual(st, want, '输入 ' + JSON.stringify(bad) + ' 应当被纠正');
    assert.equal(save.data.daily, st, '纠正后的状态要写回存档');
  }
  // 次数被改得很大：夹到 3，不能多给机会
  save.data.daily = { day: DAY1_KEY, tries: 99, best: 6, cleared: true };
  assert.equal(dailyLeft(save, DAY1), 0);
  assert.deepEqual(dailyStart(save, DAY1), { ok: false, reason: 'no-tries' });
  // 最好波次被改得很大：夹到一个有限整数
  save.data.daily = { day: DAY1_KEY, tries: 1, best: 1e12 };
  const big = dailyState(save, DAY1).best;
  assert.ok(Number.isInteger(big) && big > 0 && big <= 1e6, '离谱的波次应当被夹住');
});

test('异常输入不抛错：wave 不是整数、存档缺失、时间戳非法', () => {
  const { save } = fresh();
  for (const bad of [undefined, null, NaN, Infinity, -5, '5', {}, [], true]) {
    const r = dailyFinish(save, bad, false, DAY1);
    assert.deepEqual(r, { best: 0, improved: false, reward: 0, triesLeft: 3 }, '波次 ' + String(bad) + ' 不应刷新成绩');
  }
  // 小数波次取整
  assert.equal(dailyFinish(save, 3.7, false, DAY1).best, 3);
  // 完全没有存档对象
  assert.doesNotThrow(() => {
    dailyState(null, DAY1);
    dailyLeft(null, DAY1);
    dailyStart(null, DAY1);
    dailyFinish(null, 5, true, DAY1);
  });
  assert.deepEqual(dailyState(null, DAY1), { day: DAY1_KEY, tries: 0, best: 0, cleared: false });
  assert.equal(dailyStart(null, DAY1).ok, true);
  // 时间戳非法：退回当前时间，不抛错
  assert.doesNotThrow(() => {
    dailyState(save, NaN);
    dailyState(save, '今天');
    dailyLeft(save, undefined);
    dailyStart(save, Infinity);
  });
});

test('倒计时：距离零点还剩多少秒', () => {
  // 6 月中旬：各地都没有夏令时切换，剩多少秒可以直接算
  assert.equal(dailyCountdown(new Date(2026, 5, 15, 10, 0, 0).getTime()), 14 * 3600);
  assert.equal(dailyCountdown(new Date(2026, 5, 15, 23, 59, 30).getTime()), 30);
  assert.equal(dailyCountdown(new Date(2026, 5, 16, 0, 0, 1).getTime()), 86399);
  for (const bad of [NaN, Infinity, -1, 1e20, 'x']) {
    const left = dailyCountdown(bad);
    assert.ok(Number.isInteger(left) && left >= 0 && left <= 86399, '输入 ' + String(bad) + ' 应当得到 0..86399 的秒数');
  }
});
