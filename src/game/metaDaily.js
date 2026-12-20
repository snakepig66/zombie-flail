// 局外逻辑（二）：每日任务、成就、签到、一局结束后的结算。
// 这些方法挂到 Meta 的原型上，和 meta.js 里的基础方法合起来使用。

import { Meta } from './meta.js';
import { Save } from '../core/save.js';
import { QUEST_BY_ID, ACHIEVEMENTS, CHECKIN, FREE_AD_COINS, DIFFICULTY_BY_ID, ACTIVITY_CHESTS } from './data.js';
import { statValue, talentPower, talentResonance } from './metaValues.js';

const DAILY_GEMS_COST = 10;   // 补签一次要花的钻石

// ---- 每日任务 ----

Meta.prototype.todayQuests = function () {
  const d = this.data;
  return (d.questsOrder || []).map(id => QUEST_BY_ID[id]).filter(Boolean).map(q => {
    const prog = Math.min(q.target, d.quests[q.id] || 0);
    return { ...q, progress: prog, done: prog >= q.target, claimed: d.questsClaimed.indexOf(q.id) >= 0 };
  });
};

// 一局结束时更新任务进度。runQuests 是这一局里各统计项的增量或最佳值。
Meta.prototype.reportRun = function (runQuests) {
  const d = this.data;
  for (const id of d.questsOrder || []) {
    const q = QUEST_BY_ID[id];
    if (!q || d.questsClaimed.indexOf(id) >= 0) continue;
    const add = runQuests[q.stat];
    // bestWaveRun 与 bestCombo 取较大值，其余累加
    d.quests[id] = q.stat === 'bestWaveRun' || q.stat === 'bestCombo'
      ? Math.max(d.quests[id] || 0, add || 0)
      : (d.quests[id] || 0) + (add || 0);
  }
  this.save.mark();
};

// ---- 每日活跃度宝箱 ----

Meta.prototype.activityState = function (now) {
  const d = this.data;
  const today = Save.dayKey(now);
  if (!d.activity || typeof d.activity !== 'object') d.activity = { day: today, pts: 0, claimed: [] };
  if (d.activity.day !== today) {
    d.activity.day = today;
    d.activity.pts = 0;
    d.activity.claimed = [];
    this.save.mark();
  }
  if (!Array.isArray(d.activity.claimed)) d.activity.claimed = [];
  return {
    pts: Math.max(0, d.activity.pts || 0),
    claimed: d.activity.claimed.slice(),
    chests: ACTIVITY_CHESTS.map((c, i) => ({
      ...c, index: i,
      ready: (d.activity.pts || 0) >= c.pts && d.activity.claimed.indexOf(i) < 0,
      done: d.activity.claimed.indexOf(i) >= 0,
    })),
  };
};

Meta.prototype.addActivity = function (pts, now) {
  if (!pts || pts <= 0) return;
  const d = this.data;
  this.activityState(now);
  d.activity.pts = Math.min(100, (d.activity.pts || 0) + Math.round(pts));
  this.save.mark();
};

Meta.prototype.claimActivityChest = function (idx, now) {
  const def = ACTIVITY_CHESTS[idx];
  if (!def) return { ok: false, reason: 'bad-chest' };
  const st = this.activityState(now);
  if (st.claimed.indexOf(idx) >= 0) return { ok: false, reason: 'claimed' };
  if (st.pts < def.pts) return { ok: false, reason: 'not-ready' };
  this.data.activity.claimed.push(idx);
  if (def.coins) this.save.addCoins(def.coins);
  if (def.gems) this.save.addGems(def.gems);
  if (def.ore) this.save.addOre(def.ore);
  if (def.tickets) {
    const m = this.modeState(now);
    m.bossrushBonus = (m.bossrushBonus || 0) + def.tickets;
  }
  this.save.mark();
  this.save.save();
  return { ok: true, reward: def };
};

Meta.prototype.claimQuest = function (id) {
  const d = this.data;
  const q = QUEST_BY_ID[id];
  if (!q || (d.questsOrder || []).indexOf(id) < 0) return { ok: false, reason: 'not-today' };
  if (d.questsClaimed.indexOf(id) >= 0) return { ok: false, reason: 'claimed' };
  if ((d.quests[id] || 0) < q.target) return { ok: false, reason: 'not-done' };
  d.questsClaimed.push(id);
  this.save.addCoins(q.reward);
  this.addActivity(25);
  this.save.save();
  return { ok: true, coins: q.reward };
};

// ---- 成就 ----

// 返回全部成就及当前状态
Meta.prototype.achievementList = function () {
  const d = this.data;
  return ACHIEVEMENTS.map(a => {
    const idx = d.achievements.indexOf(a.id);
    const value = statValue(d, a.stat);
    return { ...a, value, done: idx >= 0, reached: value >= a.target };
  });
};

// 检查并发放已达成的成就。返回本次新发放的成就列表。
Meta.prototype.claimAchievements = function () {
  const d = this.data;
  const got = [];
  for (const a of ACHIEVEMENTS) {
    if (d.achievements.indexOf(a.id) >= 0) continue;
    if (statValue(d, a.stat) < a.target) continue;
    d.achievements.push(a.id);
    if (a.coins) this.save.addCoins(a.coins);
    if (a.gems) this.save.addGems(a.gems);
    got.push(a);
  }
  if (got.length) this.save.save();
  return got;
};

// ---- 签到 ----

// 本轮签到的进度。每 7 天为一轮。
Meta.prototype.checkinState = function (now) {
  const d = this.data;
  const ts = now == null ? Date.now() : now;
  const month = Save.monthKey(ts);
  const today = Save.dayKey(ts);
  let days = d.checkinDays;
  // 换月或签满 7 天后新的一天重新开始一轮
  if (d.checkinMonth !== month || (days.length >= 7 && days.indexOf(today) < 0)) {
    d.checkinMonth = month;
    d.checkinDays = [];
    days = d.checkinDays;
    this.save.mark();
  }
  const claimed = days.length;
  const todayDone = days.indexOf(today) >= 0;
  const nextIndex = Math.min(6, claimed);
  // 计算本轮漏签天数：从本轮第一次签到到今天经过的天数 - 已签天数
  const dated = days.filter(k => /^\d{4}-\d{2}-\d{2}$/.test(k)).sort();
  let missed = 0;
  if (dated.length) {
    const first = new Date(dated[0] + 'T00:00:00');
    const cur = new Date(ts); cur.setHours(0, 0, 0, 0);
    const elapsed = Math.max(1, Math.round((cur - first) / 86400000) + 1);
    missed = Math.max(0, Math.min(7, elapsed) - days.length);
  }
  return { claimed, todayDone, nextIndex, missed, rewards: CHECKIN };
};

Meta.prototype.checkin = function (now) {
  const d = this.data;
  const st = this.checkinState(now);
  if (st.todayDone) return { ok: false, reason: 'done' };
  d.checkinDays.push(Save.dayKey(now));
  const r = CHECKIN[Math.min(6, st.claimed)];
  if (r.coins) this.save.addCoins(r.coins);
  if (r.gems) this.save.addGems(r.gems);
  this.save.save();
  return { ok: true, reward: r };
};

// ---- 每日免费金币（激励视频） ----
// 每天一次。看没看完由调用方判断，这里只负责「今天还能不能领」和发钱。

Meta.prototype.freeAdReady = function (now) {
  return this.data.freeAdDay !== Save.dayKey(now);
};

Meta.prototype.claimFreeAd = function (now) {
  if (!this.freeAdReady(now)) return 0;
  this.data.freeAdDay = Save.dayKey(now);
  this.save.addCoins(FREE_AD_COINS);
  this.save.save();
  return FREE_AD_COINS;
};

// 补签：花钻石把本轮里漏掉的天数补上。只补到昨天为止。
Meta.prototype.makeupCheckin = function (now) {
  const d = this.data;
  const ts = now == null ? Date.now() : now;
  const st = this.checkinState(ts);
  if (st.missed <= 0) return { ok: false, reason: 'none' };
  if (this.data.gems < DAILY_GEMS_COST) return { ok: false, reason: 'poor', cost: DAILY_GEMS_COST };
  this.save.addGems(-DAILY_GEMS_COST);
  // 补签不发奖励，只推进进度
  d.checkinDays.push('makeup-' + ts);
  this.save.save();
  return { ok: true };
};

// ---- 一局结束 ----

// 把这一局的结果写进存档：纪录、累计统计、任务进度。返回本次新达成的成就。
// result.fair 为 true 表示这是挑战模式（每日挑战 / 好友挑战）：不用天赋与链锤，
// 成绩不计入个人最高纪录，也不参与历史最高榜。
Meta.prototype.finishRun = function (result) {
  const d = this.data;
  d.totalRuns++;
  d.totalKills += result.kills || 0;
  d.stats.crits += result.crits || 0;
  d.stats.bounces += result.bounces || 0;
  d.stats.bosses += result.bosses || 0;
  // 砸碎铁锅的累计口数（旧存档里没有这一项）
  d.stats.shells = (d.stats.shells || 0) + (result.shells || 0);
  d.stats.synergies = (d.stats.synergies || 0) + (result.synergies || 0);
  d.stats.contracts = (d.stats.contracts || 0) + (result.contracts || 0);
  d.stats.specialRuns = (d.stats.specialRuns || 0) + (result.specialRuns || 0);
  d.stats.maxCombo = Math.max(d.stats.maxCombo, result.maxCombo || 0);
  if (result.won) d.stats.runsWon++;
  let firstClearGems = 0;
  if (!result.fair && result.wave > d.bestWave) {
    d.bestWave = result.wave;
    // 记下打出最高纪录那一局的种子：分享战绩时带上它，好友就能打完全相同的一局
    if (result.seed) d.bestSeed = result.seed;
  }
  if (!result.fair && result.won) {
    const diffId = result.difficulty && DIFFICULTY_BY_ID[result.difficulty] ? result.difficulty : 'normal';
    if (!Array.isArray(d.clearedDiffs)) d.clearedDiffs = [];
    if (d.clearedDiffs.indexOf(diffId) < 0) {
      d.clearedDiffs.push(diffId);
      const diffDef = DIFFICULTY_BY_ID[diffId];
      if (diffDef && diffDef.firstClearGems > 0) {
        firstClearGems = diffDef.firstClearGems;
        this.save.addGems(firstClearGems);
      }
    }
  }
  const goldMult = (1 + 0.10 * talentPower(d.talents, d.talentTiers, 'gold')) * (1 + talentResonance(d.talents, 'econ').bonus);
  const diffCoinMult = !result.fair && result.difficulty && DIFFICULTY_BY_ID[result.difficulty] ? DIFFICULTY_BY_ID[result.difficulty].coinMult : 1;
  const coins = Math.round((result.coins || 0) * goldMult * diffCoinMult);
  this.save.addCoins(coins);
  this.reportRun({
    kills: result.kills || 0, bosses: result.bosses || 0, crits: result.crits || 0,
    bestWaveRun: result.wave || 0, bestCombo: result.maxCombo || 0,
    pickups: result.pickups || 0, relics: result.relics || 0, runs: 1,
    synergies: result.synergies || 0, specialRuns: result.specialRuns || 0,
  });
  this.addActivity(result.fair ? 20 : 15);
  // 记录末日图鉴已遇见条目
  const mergeUnique = (arrName, items) => {
    if (!Array.isArray(items) || !items.length) return;
    if (!Array.isArray(d[arrName])) d[arrName] = [];
    for (const id of items) {
      if (id && d[arrName].indexOf(id) < 0) d[arrName].push(id);
    }
  };
  mergeUnique('relicsSeen', result.relicsSeen);
  mergeUnique('zombiesSeen', result.zombiesSeen);
  mergeUnique('bossesSeen', result.bossesSeen);
  this.save.save();
  return { coins, firstClearGems, achievements: this.claimAchievements() };
};

// 分享卡片上的文字
Meta.prototype.shareCard = function () {
  const d = this.data;
  return {
    title: d.bestWave > 0 ? '我在《向僵尸抡锤》撑到了第 ' + d.bestWave + ' 波，你能超过我吗？' : '一起来抡锤打僵尸，别让僵尸碰到脑子！',
    query: '',
  };
};
