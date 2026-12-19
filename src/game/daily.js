// 每日挑战的规则层：每天的种子、词条、挑战次数与奖励。只操作存档，不涉及绘制。
// 同一天所有玩家拿到同一个种子与词条，所以大家面对的是同一局僵尸。

import { Save } from '../core/save.js';
import { Rng } from '../core/rng.js';

export const DAILY_TRIES = 3;              // 每天可以挑战几次
export const DAILY_REWARD_PER_WAVE = 25;   // 刷新当日最好成绩时，每多撑一波奖励的金币
export const DAILY_CLEAR_BONUS = 300;      // 当天第一次通关（撑过第 15 波）的额外金币

const MAX_SEED = 2147483646;   // 种子的取值范围：1..2147483646
const MAX_WAVE = 99999;        // 波次的上限，防止被改坏的存档把数字撑爆
const DAY_MS = 86400000;

// 词条表：每一条都有得有失，难度大致持平。
// 数值是用 tools/swingsim.mjs 同一套机器人在「不用天赋」的条件下逐条实测后调出来的：
// 12 条里有 11 条把通关率落在基准（74%）附近，狂奔和铁头故意更难一些。
// 没有「链条加长」：实测它是陷阱（通关率 0%），链子越长链锤越甩不快。
// mods 的键由对局规则层解释：
//   atk / crit / chain / hand / gold 是加成（小数，0.8 = +80%）
//   life 是起始生命的增减（整数）
//   reach / size / count 是倍率（1.4 = 加长 40%）
//   shotSpeed / shotHp 是僵尸速度、僵尸生命的加成（与示例一致：0.1 = +10%）
export const DAILY_MODIFIERS = [
  { id: 'glass', name: '玻璃大炮', desc: '链锤伤害 +40%，起始生命 -1', mods: { atk: 0.4, life: -1 } },
  { id: 'goldrush', name: '淘金热', desc: '金币 +100%，僵尸生命 +6%', mods: { gold: 1.0, shotHp: 0.06 } },
  { id: 'calm', name: '慢动作', desc: '僵尸慢 20%，链锤伤害 -20%', mods: { shotSpeed: -0.2, atk: -0.2 } },
  { id: 'pocket', name: '小锤', desc: '锤头变小 15%，暴击率 +30%', mods: { size: 0.85, crit: 0.3 } },
  { id: 'swarm', name: '尸潮', desc: '僵尸多 30%，爆炸范围 +30%', mods: { count: 1.3, chain: 0.3 } },
  { id: 'gale', name: '麒麟臂', desc: '手臂发力 +60%，僵尸多 15%', mods: { hand: 0.6, count: 1.15 } },
  { id: 'hammer', name: '重锤', desc: '锤头变大 35%，手臂发力 -20%', mods: { size: 1.35, hand: -0.2 } },
  { id: 'rage', name: '狂奔', desc: '僵尸速度 +10%，金币 +80%', mods: { shotSpeed: 0.1, gold: 0.8 } },
  { id: 'chainburst', name: '连环炸', desc: '爆炸范围 +50%，链锤伤害 -10%', mods: { chain: 0.5, atk: -0.1 } },
  { id: 'shortchain', name: '短柄', desc: '链条缩短 25%，链锤伤害 +40%', mods: { reach: 0.75, atk: 0.4 } },
  { id: 'ironwall', name: '铁头', desc: '多一条命，链锤伤害 -10%', mods: { life: 1, atk: -0.1 } },
  { id: 'horde', name: '蜂拥', desc: '僵尸多 40%，金币 +80%', mods: { count: 1.4, gold: 0.8 } },
  { id: 'berserk', name: '暴击狂', desc: '暴击率 +45%，僵尸生命 +18%', mods: { crit: 0.45, shotHp: 0.18 } },
  { id: 'giantwave', name: '巨锤潮', desc: '锤头变大 55%，僵尸多 35%', mods: { size: 1.55, count: 1.35 } },
  { id: 'blitz', name: '极速战', desc: '手臂发力 +80%，僵尸快 15%', mods: { hand: 0.8, shotSpeed: 0.15 } },
  { id: 'bigboom', name: '大爆破', desc: '爆炸范围 +80%，僵尸生命 +20%', mods: { chain: 0.8, shotHp: 0.2 } },
];

// ---- 种子与词条 ----

// 字符串 → 32 位无符号整数（FNV-1a 之后再来两轮混合），让相邻日期的种子散得开
function hash32(text) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

// 日期字符串 'YYYY-MM-DD' → 1..2147483646 的整数种子。纯函数：同一天永远得到同一个种子。
export function dailySeed(dayKey) {
  return (hash32(String(dayKey == null ? '' : dayKey)) % MAX_SEED) + 1;
}

// 日期字符串 → 距 1970-01-01 的天数。不是 'YYYY-MM-DD' 时返回 null。
function dayOrdinal(dayKey) {
  const m = typeof dayKey === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayKey) : null;
  if (!m) return null;
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isFinite(ms) ? Math.round(ms / DAY_MS) : null;
}

// 天数 → 日期字符串
function ordinalKey(ordinal) {
  const d = new Date(ordinal * DAY_MS);
  const p = n => String(n).padStart(2, '0');
  return d.getUTCFullYear() + '-' + p(d.getUTCMonth() + 1) + '-' + p(d.getUTCDate());
}

// 一轮里词条的出场顺序：按这一轮第一天的种子洗牌。
// avoid 是上一轮最后一个词条的序号，撞上了就把前两个换位，保证相邻两天不重样。
// （换位只动前两个，不影响最后一个，所以上一轮可以按同样的办法直接取。）
function cycleOrder(startKey, avoid) {
  const n = DAILY_MODIFIERS.length;
  const order = [];
  for (let i = 0; i < n; i++) order.push(i);
  new Rng(dailySeed(startKey)).shuffle(order);
  if (order[0] === avoid) { const t = order[0]; order[0] = order[1]; order[1] = t; }
  return order;
}

// 今日词条：同一天固定，不同天不同。返回 { id, name, desc, mods }。
// 词条由种子决定：把日期按词条数量分成一轮一轮，轮内的出场顺序由这一轮第一天的种子洗牌决定，
// 再保证相邻两天不出现同一个词条。同一天所有玩家拿到的是同一个词条。
export function dailyModifier(dayKey) {
  const n = DAILY_MODIFIERS.length;
  const ordinal = dayOrdinal(dayKey);
  let index;
  if (ordinal == null) {
    // 不是合法日期（正常情况下不会发生）：直接按种子取一个
    index = dailySeed(dayKey) % n;
  } else {
    const pos = ((ordinal % n) + n) % n;   // 今天是这一轮里的第几天
    const start = ordinal - pos;            // 这一轮的第一天
    const prevLast = cycleOrder(ordinalKey(start - n), -1)[n - 1];
    index = cycleOrder(ordinalKey(start), prevLast)[pos];
  }
  const def = DAILY_MODIFIERS[index];
  // 每次返回新对象，调用方改了也不会弄脏词条表
  return { id: def.id, name: def.name, desc: def.desc, mods: Object.assign({}, def.mods) };
}

// ---- 当日状态 ----

// 把一个值夹成 [min, max] 里的整数；不是有限数字时返回 fallback
function clampInt(value, min, max, fallback) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(value)));
}

// 毫秒时间戳；不是有限数字时退回当前时间
function timestamp(now) {
  return typeof now === 'number' && Number.isFinite(now) ? now : Date.now();
}

// 存档上的写盘与标记：假存档、被改坏的存档可能缺这两个方法，调用前先确认
function mark(save) { if (save && typeof save.mark === 'function') save.mark(); }
function persist(save) { if (save && typeof save.save === 'function') save.save(); }

// 让存档里的每日挑战状态保持最新：跨天时重置，字段被改坏时纠正。
// 存档字段 save.data.daily = { day, tries, best, cleared }，返回这个对象。
export function dailyState(save, now) {
  const today = Save.dayKey(timestamp(now));
  const data = save && save.data && typeof save.data === 'object' ? save.data : null;
  // 没有存档可写：只返回一个干净的状态
  if (!data) return { day: today, tries: 0, best: 0, cleared: false };
  let st = data.daily;
  // 没有这个字段、不是今天、或者根本不是对象：整个重置
  if (!st || typeof st !== 'object' || st.day !== today) {
    st = { day: today, tries: 0, best: 0, cleared: false };
    data.daily = st;
    mark(save);
    return st;
  }
  // 字段被改坏：次数夹在 0..DAILY_TRIES，最好波次不小于 0，通关只认 true
  const tries = clampInt(st.tries, 0, DAILY_TRIES, 0);
  const best = clampInt(st.best, 0, MAX_WAVE, 0);
  const cleared = st.cleared === true;
  if (tries !== st.tries || best !== st.best || cleared !== st.cleared) {
    st.tries = tries;
    st.best = best;
    st.cleared = cleared;
    mark(save);
  }
  return st;
}

// 今天还剩几次
export function dailyLeft(save, now) {
  return Math.max(0, DAILY_TRIES - dailyState(save, now).tries);
}

// 开始一次挑战：次数减一。只在真正开局（进入对局那一刻）时调用，调用后立刻写盘。
// 成功返回 { ok: true, day, seed, modifier }；次数用完返回 { ok: false, reason: 'no-tries' }。
export function dailyStart(save, now) {
  const st = dailyState(save, now);
  if (st.tries >= DAILY_TRIES) return { ok: false, reason: 'no-tries' };
  st.tries += 1;
  persist(save);
  return { ok: true, day: st.day, seed: dailySeed(st.day), modifier: dailyModifier(st.day) };
}

// 一局结束：wave 是到达的波次（整数），cleared 表示是否撑过第 15 波。
// 刷新当日最好成绩时按「比之前多撑了几波」发奖励；当天第一次通关再额外加一笔通关奖金。
// 返回 { best, improved, reward, triesLeft }。reward 只在 improved 时大于 0。
export function dailyFinish(save, wave, cleared, now) {
  const st = dailyState(save, now);
  const reached = clampInt(wave, 0, MAX_WAVE, 0);
  const before = st.best;
  const improved = reached > before;
  let reward = 0;
  if (improved) {
    reward = (reached - before) * DAILY_REWARD_PER_WAVE;
    st.best = reached;
    // 通关奖金随第一次通关一起发，只在刷新最好成绩的那一次发放
    if (cleared && !st.cleared) reward += DAILY_CLEAR_BONUS;
  }
  if (cleared) st.cleared = true;
  if (reward > 0 && save && typeof save.addCoins === 'function') save.addCoins(reward);
  persist(save);
  return { best: st.best, improved, reward, triesLeft: Math.max(0, DAILY_TRIES - st.tries) };
}

// 距离下一个零点的秒数（按设备本地时区），范围 0..86399
export function dailyCountdown(now) {
  const ts = timestamp(now);
  const d = new Date(ts);
  const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
  const left = Math.round((next - ts) / 1000);
  return Number.isFinite(left) ? Math.max(0, Math.min(86399, left)) : 0;
}
