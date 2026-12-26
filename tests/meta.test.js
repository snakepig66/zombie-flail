// 存档与局外进度的测试：迁移、天赋、弹珠、任务、成就、签到、结算。

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Save, migrate, defaultSave } from '../src/core/save.js';
import { Meta } from '../src/game/meta.js';
import '../src/game/metaDaily.js';
import { talentCost, talentPower, talentResonance } from '../src/game/metaValues.js';
import { TALENTS, TALENT_TABS, BALLS, ACHIEVEMENTS, DAILY_QUESTS, SWING } from '../src/game/data.js';
import { Swing } from '../src/game/swing.js';

// 每个测试用自己的假存储，互不影响
function fresh() {
  const store = {};
  const platform = {
    read: (k, f) => (k in store ? JSON.parse(store[k]) : f),
    write: (k, v) => { store[k] = JSON.stringify(v); },
  };
  const save = new Save(platform);
  return { save, store, meta: new Meta(save) };
}

test('新存档带全部默认值', () => {
  const d = defaultSave();
  assert.equal(d.coins, 0);
  assert.equal(d.ball, 'amber');
  assert.deepEqual(d.balls, ['amber']);
  assert.equal(d.settings.music, true);
  assert.equal(d.tutorialDone, false);
});

test('旧存档里无效的弹珠会被纠正', () => {
  assert.equal(migrate({ balls: ['ember'], ball: 'ember' }).ball, 'amber', '早期写错的 id 应当被换成初始弹珠');
  assert.deepEqual(migrate({ balls: ['x', 'jade'], ball: 'x' }).balls, ['jade']);
  assert.deepEqual(migrate({ balls: 'not-an-array', ball: 3 }).balls, ['amber']);
  assert.deepEqual(migrate({ balls: ['amber', 'sol'], ball: 'sol' }).balls, ['amber', 'sol'], '有效的存档不应被改动');
});

test('负数和不是数字的货币会被归零', () => {
  const d = migrate({ coins: -50, gems: 'abc', level: NaN });
  assert.equal(d.coins, 0);
  assert.equal(d.gems, 0);
  assert.equal(d.level, 1);
});

test('存档能写入再读回来', () => {
  const { save, store } = fresh();
  save.addCoins(123);
  save.data.bestWave = 7;
  save.save();
  const again = new Save({ read: (k, f) => (k in store ? JSON.parse(store[k]) : f), write: () => {} });
  assert.equal(again.data.coins, 123);
  assert.equal(again.data.bestWave, 7);
});

test('金币不会变成负数', () => {
  const { save } = fresh();
  save.addCoins(10);
  save.addCoins(-100);
  assert.equal(save.data.coins, 0);
});

test('天赋的花费随等级递增，上限 10 级', () => {
  for (const t of TALENTS) {
    assert.equal(t.max, 10);
    let last = 0;
    for (let lv = 0; lv < 10; lv++) {
      const cost = talentCost(t.id, lv);
      assert.ok(cost > last, t.name + ' 第 ' + lv + ' 级的花费应当比上一级高');
      last = cost;
    }
  }
});

test('买天赋会扣金币并升级', () => {
  const { meta, save } = fresh();
  save.data.coins = 1000;
  const cost = meta.talentCost('sharp');
  assert.deepEqual(meta.buyTalent('sharp'), { ok: true, level: 1 });
  assert.equal(save.data.coins, 1000 - cost);
  assert.equal(meta.talentLevel('sharp'), 1);
  assert.ok(meta.talentCost('sharp') > cost, '升级后下一次应当更贵');
});

test('金币不够、已满级、不存在时不能买天赋', () => {
  const { meta, save } = fresh();
  assert.equal(meta.buyTalent('sharp').reason, 'poor');
  save.data.coins = 999999;
  save.data.talents.gold = 10;
  assert.equal(meta.buyTalent('gold').reason, 'maxed');
  assert.equal(meta.buyTalent('no-such-talent').reason, 'no-talent');
  assert.equal(save.data.coins, 999999, '失败时不应扣金币');
});

test('弹珠：未拥有不能装备，买了才能装备', () => {
  const { meta, save } = fresh();
  assert.equal(meta.equipBall('jade'), false);
  assert.equal(meta.buyBall('jade').reason, 'poor');
  save.data.coins = BALLS[1].cost;
  assert.deepEqual(meta.buyBall('jade'), { ok: true });
  assert.equal(save.data.coins, 0);
  assert.equal(meta.buyBall('jade').reason, 'owned', '同一颗弹珠不能买两次');
  assert.equal(meta.equipBall('jade'), true);
  assert.deepEqual(meta.ballMods(), { atk: 0.1 }, '装备后的被动应当生效');
});

test('每天抽 3 个不重复的任务，同一天不会重抽', () => {
  const { meta } = fresh();
  const first = meta.data.questsOrder;
  assert.equal(first.length, 3);
  assert.equal(new Set(first).size, 3);
  for (const id of first) assert.ok(DAILY_QUESTS.some(q => q.id === id), '任务 ' + id + ' 应当存在于任务池');
  assert.equal(meta.ensureDay(), false, '同一天再调用不应刷新');
  assert.deepEqual(meta.data.questsOrder, first);
});

test('任务进度：累加类任务累加，最佳类任务取较大值', () => {
  const { meta } = fresh();
  meta.data.questsOrder = ['q_kill', 'q_wave'];
  meta.reportRun({ kills: 30, bestWaveRun: 4 });
  meta.reportRun({ kills: 25, bestWaveRun: 2 });
  const q = Object.fromEntries(meta.todayQuests().map(x => [x.id, x.progress]));
  assert.equal(q.q_kill, 55, '击杀数应当累加');
  assert.equal(q.q_wave, 4, '单局最高波次应当取较大值');
});

test('任务：没完成不能领，领过不能再领，不属于今天也不能领', () => {
  const { meta, save } = fresh();
  save.data.coins = 0;
  meta.data.questsOrder = ['q_run'];
  assert.equal(meta.claimQuest('q_run').reason, 'not-done');
  assert.equal(meta.claimQuest('q_kill').reason, 'not-today');
  meta.reportRun({ runs: 3 });
  const res = meta.claimQuest('q_run');
  assert.equal(res.ok, true);
  assert.equal(save.data.coins, res.coins);
  assert.equal(meta.claimQuest('q_run').reason, 'claimed');
  assert.equal(save.data.coins, res.coins, '重复领取不应再加金币');
});

test('成就达成后自动发放奖励，且只发一次', () => {
  const { meta, save } = fresh();
  save.data.totalKills = 50;
  const got = meta.claimAchievements();
  assert.deepEqual(got.map(a => a.id), ['a_kill1']);
  assert.equal(save.data.coins, 100);
  assert.equal(meta.claimAchievements().length, 0, '第二次不应重复发放');
  assert.equal(save.data.coins, 100);
});

test('成就统计的每一项都有对应的取值', () => {
  const { save } = fresh();
  const { statValue } = require_metaValues();
  for (const a of ACHIEVEMENTS) assert.equal(typeof statValue(save.data, a.stat), 'number', '成就 ' + a.id + ' 的统计项 ' + a.stat + ' 应当返回数字');
});

test('一局结束后写入纪录、任务进度并发放金币', () => {
  const { meta, save } = fresh();
  meta.data.questsOrder = ['q_kill'];
  const res = meta.finishRun({ wave: 6, kills: 70, crits: 9, bounces: 40, bosses: 1, maxCombo: 15, coins: 80, won: false, relics: 3, pickups: 12 });
  assert.equal(res.coins, 80, '本局的金币收入');
  // 这一局同时达成了几个成就，它们的奖励会和本局收入一起发放
  const achievementCoins = res.achievements.reduce((sum, a) => sum + (a.coins || 0), 0);
  assert.ok(achievementCoins > 0, '这一局应当达成至少一个成就');
  assert.equal(save.data.coins, 80 + achievementCoins, '总金币 = 本局收入 + 成就奖励');
  assert.equal(save.data.bestWave, 6);
  assert.equal(save.data.totalRuns, 1);
  assert.equal(save.data.totalKills, 70);
  assert.equal(save.data.stats.bosses, 1);
  assert.equal(save.data.stats.maxCombo, 15);
  assert.equal(meta.data.quests.q_kill, 70);
  assert.ok(res.achievements.some(a => a.id === 'a_boss1'), '击败首领应当达成「巨人杀手」');
});

test('金币加成天赋会提高一局的金币收入', () => {
  const a = fresh(), b = fresh();
  b.save.data.talents.gold = 10;   // 金币 +100%
  const ra = a.meta.finishRun({ wave: 1, coins: 100 });
  const rb = b.meta.finishRun({ wave: 1, coins: 100 });
  assert.equal(ra.coins, 100);
  assert.equal(rb.coins, 200);
});

test('签到：每天只能签一次，奖励按天数递增', () => {
  const { meta, save } = fresh();
  const day1 = new Date(2026, 11, 9, 10, 0).getTime();
  assert.equal(meta.checkin(day1).ok, true);
  assert.equal(meta.checkin(day1).reason, 'done', '同一天不能签第二次');
  assert.equal(save.data.coins, 100);
  meta.checkin(day1 + 86400000);
  assert.equal(save.data.coins, 250, '第二天的奖励是 150');
});

test('签到第 7 天有钻石大奖', () => {
  const { meta, save } = fresh();
  const start = new Date(2026, 11, 3, 10, 0).getTime();
  for (let i = 0; i < 7; i++) meta.checkin(start + i * 86400000);
  assert.equal(save.data.gems, 30, '第 3、6、7 天各有一天钻石：5 + 5 + 20');
});

test('离线奖励：离开超过 5 分钟才有，按分钟计算', () => {
  const { meta, save } = fresh();
  const now = Date.now();
  save.data.lastSeen = now - 60 * 1000;
  assert.equal(meta.offlineReward(now), null, '离开 1 分钟没有奖励');
  save.data.lastSeen = now - 2 * 3600 * 1000;
  assert.deepEqual(meta.offlineReward(now), { seconds: 7200, coins: 120 });
  assert.equal(save.data.coins, 120);
});

// 成就统计的取值函数
function require_metaValues() {
  return { statValue: statValueRef };
}
import { statValue as statValueRef } from '../src/game/metaValues.js';

test('每日免费金币：一天只能领一次，跨天恢复', () => {
  const { meta, save } = fresh();
  const day1 = new Date(2026, 11, 9, 10, 0).getTime();
  assert.equal(meta.freeAdReady(day1), true);
  assert.equal(meta.claimFreeAd(day1), 60, '第一次领取应当发 60 金币');
  assert.equal(save.data.coins, 60);
  assert.equal(meta.freeAdReady(day1), false, '同一天不能领第二次');
  assert.equal(meta.claimFreeAd(day1), 0, '重复领取不应当发钱');
  assert.equal(save.data.coins, 60);
  assert.equal(meta.freeAdReady(day1 + 86400000), true, '第二天恢复');
  assert.equal(meta.claimFreeAd(day1 + 86400000), 60);
  assert.equal(save.data.coins, 120);
});

test('旧存档没有 freeAdDay 字段时按「今天没领过」处理', () => {
  const old = migrate({ coins: 5 });
  assert.equal(old.freeAdDay, '');
});

test('补签不传时间参数时第 1 天不会出现 NaN 误判，漏签时能正常补签', () => {
  const { meta, save } = fresh();
  save.data.gems = 30;
  assert.equal(meta.checkin().ok, true);
  assert.equal(meta.checkinState().missed, 0);
  assert.deepEqual(meta.makeupCheckin(), { ok: false, reason: 'none' });
  assert.equal(save.data.gems, 30, '没有漏签时不应当扣钻石');

  // 模拟 3 天前签过第 1 天、今天签了第 2 天（中间漏签 2 天）
  const { meta: m2, save: s2 } = fresh();
  s2.data.gems = 20;
  const d1 = new Date(2026, 11, 10, 10, 0).getTime();
  const d4 = new Date(2026, 11, 13, 10, 0).getTime();
  assert.equal(m2.checkin(d1).ok, true);
  assert.equal(m2.checkin(d4).ok, true);
  assert.equal(m2.checkinState(d4).missed, 2);
  assert.deepEqual(m2.makeupCheckin(d4), { ok: true });
  assert.equal(s2.data.gems, 10);
  assert.equal(m2.checkinState(d4).missed, 1);
});

test('大锤与麒麟臂天赋每级平滑生效，续命每 5 级加 1 点生命', () => {
  const f = { left: 0, right: 390, top: 0, bottom: 844 };
  const base = new Swing({ seed: 1, field: f, talents: {} });
  const lv1 = new Swing({ seed: 1, field: f, talents: { balls: 1, bounce: 1, life: 4 } });
  assert.ok(Math.abs(lv1.coreSize - SWING.coreSize * 1.02) < 1e-6);
  assert.ok(Math.abs(lv1.handBoost - 1.04) < 1e-6);
  assert.equal(lv1.lives, base.lives, '续命 4 级未满 5 级不加生命');
  const lv5 = new Swing({ seed: 1, field: f, talents: { balls: 5, bounce: 5, life: 5 } });
  assert.ok(Math.abs(lv5.coreSize - SWING.coreSize * 1.10) < 1e-6);
  assert.ok(Math.abs(lv5.handBoost - 1.20) < 1e-6);
  assert.equal(lv5.lives, base.lives + 1, '续命 5 级应当 +1 起始生命');
  const lv10 = new Swing({ seed: 1, field: f, talents: { life: 10 } });
  assert.equal(lv10.lives, base.lives + 2, '续命 10 级应当 +2 起始生命');
});

test('新增天赋（共 20 项、4 分类）、鹰眼/爆破/战意/血脉数值正确生效', () => {
  assert.equal(TALENTS.length, 20, '天赋总数应当为 20 项');
  for (const tb of TALENT_TABS) {
    assert.equal(TALENTS.filter(t => t.cat === tb.id).length, 5, tb.name + ' 分类应当包含 5 项天赋');
  }
  const f = { left: 0, right: 390, top: 0, bottom: 844 };
  const base = new Swing({ seed: 2, field: f, talents: {} });
  const t5 = new Swing({ seed: 2, field: f, talents: { crit: 5, blast: 5, fury: 5, evolve: 6 } });
  assert.ok(Math.abs(t5.critChance - (base.critChance + 0.075 + t5.heroForm.crit * t5.evolveScale)) < 1e-6);
  assert.ok(Math.abs(t5.critMult - (base.critMult + 0.30)) < 1e-6);
  assert.ok(Math.abs(t5.blastRadius - SWING.chainRadius * (1 + 0.15 + t5.heroForm.blast * t5.evolveScale)) < 1e-6);
  assert.ok(Math.abs(t5.chargeMult - 1.25) < 1e-6);
  assert.equal(t5.rerolls, base.rerolls + 1, '战意 5 级应当多 1 次刷新');
  assert.equal(t5.heroStage, 2, '血脉 6 级开局应当直接进入第 2 阶形态');
  const t10 = new Swing({ seed: 2, field: f, talents: { fury: 10, evolve: 10 } });
  assert.equal(t10.rerolls, base.rerolls + 2, '战意 10 级应当多 2 次刷新');
  assert.equal(t10.heroStage, 3, '血脉 10 级开局应当进入第 3 阶形态');
});

test('满级天赋钻石突破（★1~★3）与分类共鸣里程碑', () => {
  const { meta, save } = fresh();
  assert.equal(meta.breakthroughTalent('sharp').reason, 'not-maxed');
  save.data.talents.sharp = 10;
  save.data.gems = 10;
  save.data.coins = 50000;
  assert.equal(meta.breakthroughTalent('sharp').reason, 'no-gems');
  save.data.gems = 200;
  assert.deepEqual(meta.breakthroughTalent('sharp'), { ok: true, tier: 1 });
  assert.equal(meta.talentTier('sharp'), 1);
  assert.equal(talentPower(save.data.talents, save.data.talentTiers, 'sharp'), 12.5);
  assert.deepEqual(meta.breakthroughTalent('sharp'), { ok: true, tier: 2 });
  assert.deepEqual(meta.breakthroughTalent('sharp'), { ok: true, tier: 3 });
  assert.equal(meta.breakthroughTalent('sharp').reason, 'max-tier');
  assert.equal(talentPower(save.data.talents, save.data.talentTiers, 'sharp'), 17.5);

  // 分类共鸣：进攻类累计达到 15 / 30 / 45
  save.data.talents.crit = 5;
  assert.equal(talentResonance(save.data.talents, 'atk').stage, 1);
  save.data.talents.blast = 10; save.data.talents.break = 5;
  assert.equal(talentResonance(save.data.talents, 'atk').stage, 2);
  save.data.talents.bossbane = 10; save.data.talents.break = 10;
  assert.equal(talentResonance(save.data.talents, 'atk').stage, 3);
});

test('主线三难度解锁与首通钻石、老存档迁移及特色模式次数管理', () => {
  const old = migrate({ bestWave: 16 });
  assert.ok(old.clearedDiffs.includes('normal'), '历史最高波次>=15的老存档应当自动解锁困难');

  const { meta, save } = fresh();
  assert.equal(meta.isDiffUnlocked('normal'), true);
  assert.equal(meta.isDiffUnlocked('hard'), false);
  assert.equal(meta.selectDiff('hard'), false);
  meta.finishRun({ wave: 15, won: true, coins: 100, difficulty: 'normal' });
  assert.equal(meta.isDiffUnlocked('hard'), true);
  assert.equal(meta.selectDiff('hard'), true);
  const g0 = save.data.gems;
  const hardRes = meta.finishRun({ wave: 15, won: true, coins: 100, difficulty: 'hard' });
  assert.equal(hardRes.firstClearGems, 30);
  assert.equal(save.data.gems, g0 + 30);
  assert.equal(meta.isDiffUnlocked('hell'), true);
  // 再次通关困难不再重复发首通钻石
  const hardAgain = meta.finishRun({ wave: 15, won: true, coins: 100, difficulty: 'hard' });
  assert.equal(hardAgain.firstClearGems, 0);

  // 特色模式每日免费 2 次、钻石购买、看视频 +1 次
  const day = new Date(2026, 11, 20, 12, 0).getTime();
  assert.equal(meta.modeTriesLeft('bossrush', day), 2);
  assert.equal(meta.startSpecialMode('bossrush', day).ok, true);
  assert.equal(meta.startSpecialMode('bossrush', day).ok, true);
  assert.equal(meta.startSpecialMode('bossrush', day).reason, 'no-tries');
  save.data.gems = 20;
  assert.equal(meta.buyModeTryWithGems('bossrush', day).ok, true);
  assert.equal(save.data.gems, 5);
  assert.equal(meta.modeTriesLeft('bossrush', day), 1);
  assert.equal(meta.grantModeTryByAd('bossrush', day).ok, true);
  assert.equal(meta.modeTriesLeft('bossrush', day), 2);
  assert.equal(meta.modeTriesLeft('bossrush', day + 86400000), 2, '跨天应当重置免费次数');
});

import { codexList, claimCodex, claimAllCodex, codexUnclaimedCount } from '../src/game/codex.js';

test('神锤购买、1~5 星锻造与矿石消耗（0 星保持 ballMods 不变）', () => {
  const { meta, save } = fresh();
  save.data.coins = 100000;
  save.data.gems = 20;
  assert.equal(meta.buyBall('void').reason, 'no-gems');
  save.data.gems = 50;
  assert.equal(meta.buyBall('void').ok, true);
  assert.equal(meta.ownBall('void'), true);
  assert.equal(save.data.gems, 10);
  // 0 星返回原对象引用内容（初始生锈铁锤为 {}）
  assert.deepEqual(meta.ballMods(), {});
  meta.equipBall('void');
  assert.deepEqual(meta.ballMods(), { atk: 0.12 });
  // 矿石不足不能升星
  assert.equal(meta.upgradeBallStar('void').reason, 'no-ore');
  save.data.ore = 200;
  assert.deepEqual(meta.upgradeBallStar('void'), { ok: true, star: 1 });
  assert.equal(meta.ballStar('void'), 1);
  assert.ok(meta.ballMods().atk > 0.12 + 0.06);
});

test('每日活跃度宝箱与末日图鉴批量领钻', () => {
  const { meta, save } = fresh();
  const day = new Date(2026, 11, 20, 12, 0).getTime();
  assert.equal(meta.activityState(day).pts, 0);
  meta.addActivity(65, day);
  assert.equal(meta.claimActivityChest(0, day).ok, true);
  assert.equal(meta.claimActivityChest(0, day).reason, 'claimed');
  assert.equal(meta.claimActivityChest(1, day).ok, true);
  assert.equal(meta.claimActivityChest(2, day).reason, 'not-ready');
  assert.ok(save.data.ore >= 9 && save.data.gems >= 8);
  // 跨天重置
  assert.equal(meta.activityState(day + 86400000).pts, 0);

  // 图鉴：finishRun 记录遭遇条目，首次可领钻
  meta.finishRun({ wave: 5, kills: 10, coins: 20, relicsSeen: ['sharp', 'chain'], zombiesSeen: ['basic', 'pot'], bossesSeen: ['tyrant'] });
  assert.equal(codexUnclaimedCount(save.data), 5);
  const g0 = save.data.gems;
  const r1 = claimCodex(save, 'z:basic');
  assert.equal(r1.ok, true);
  assert.equal(save.data.gems, g0 + 5);
  assert.equal(claimCodex(save, 'z:basic').reason, 'claimed');
  const all = claimAllCodex(save);
  assert.equal(all.ok, true);
  assert.equal(all.count, 4);
  assert.equal(all.gems, 20);
  assert.equal(codexList(save.data, 'bosses').find(x => x.id === 'tyrant').claimed, true);
});

test('链锤成就覆盖 6 种与全部 8 种链锤', () => {
  const { meta, save } = fresh();
  const list0 = meta.achievementList();
  const b2 = list0.find(a => a.id === 'a_ball2');
  const b3 = list0.find(a => a.id === 'a_ball3');
  assert.ok(b2 && b2.target === 6 && !b2.desc.includes('全部 6'));
  assert.ok(b3 && b3.target === 8 && b3.gems === 80);
  save.data.balls = ['amber', 'jade', 'ocean', 'crimson', 'stardust', 'sol', 'void', 'reaper'];
  const got = meta.claimAchievements().map(a => a.id);
  assert.ok(got.includes('a_ball2') && got.includes('a_ball3'));
});

test('女性主角皮肤：默认开放圣辉女武神，支持购买与切换并生效加成', () => {
  const { meta, save } = fresh();
  assert.equal(meta.ownHero('classic'), true);
  assert.equal(meta.ownHero('valkyrie'), true);
  assert.equal(meta.ownHero('witch'), false);
  assert.equal(meta.equipHero('valkyrie'), true);
  assert.equal(save.data.heroSkin, 'valkyrie');
  assert.equal(meta.heroMods().atk, 0.05);
  assert.equal(meta.heroBonus().shieldBonus, 0.10);
  assert.equal(meta.buyHero('witch').reason, 'no-gems');
  save.addGems(20);
  save.addCoins(8000);
  assert.equal(meta.buyHero('witch').ok, true);
  assert.equal(meta.equipHero('witch'), true);
  assert.equal(meta.heroBonus().xpBonus, 0.10);
});

test('新武器解锁与类型识别：青霄飞剑免费领取、回旋战刃与星环圣刃可购切换', () => {
  const { meta, save } = fresh();
  assert.equal(meta.weaponType(), 'flail');
  assert.equal(meta.buyBall('sword').ok, true, '青霄飞剑应可 0 金免费领取');
  assert.equal(meta.equipBall('sword'), true);
  assert.equal(meta.weaponType(), 'sword');
  save.addCoins(50000);
  save.addGems(60);
  assert.equal(meta.buyBall('glaive').ok, true);
  assert.equal(meta.equipBall('glaive'), true);
  assert.equal(meta.weaponType(), 'boomerang');
  assert.equal(meta.buyBall('mine').ok, true);
  assert.equal(meta.equipBall('mine'), true);
  assert.equal(meta.weaponType(), 'mine');
  assert.equal(meta.buyBall('drone').ok, true);
  assert.equal(meta.equipBall('drone'), true);
  assert.equal(meta.weaponType(), 'drone');
  assert.equal(meta.buyBall('orbit').ok, true);
  assert.equal(meta.equipBall('orbit'), true);
  assert.equal(meta.weaponType(), 'orbit');
  assert.equal(meta.buyBall('staff').ok, true);
  assert.equal(meta.equipBall('staff'), true);
  assert.equal(meta.weaponType(), 'beam');
});

test('武器升级系统：金币强化 Lv.1~20、连升 +5、里程碑生效、★5 大招增伤与存档清洗', () => {
  const { meta, save } = fresh();
  assert.equal(meta.ballLevel('amber'), 1);
  assert.equal(meta.ballLevelCost('amber'), 60);
  assert.equal(meta.upgradeBallLevel('amber', 1).reason, 'poor');
  assert.equal(meta.upgradeBallLevel('jade', 1).reason, 'locked');

  save.addCoins(200000);
  assert.deepEqual(meta.upgradeBallLevel('amber', 1).level, 2);
  assert.ok(Math.abs(meta.ballMods().atk - 0.05) < 1e-9);
  assert.ok(Math.abs(meta.ballMods().hand - 0.015) < 1e-9);

  const r5 = meta.upgradeBallLevel('amber', 5);
  assert.equal(r5.ok, true);
  assert.equal(r5.level, 7);
  assert.equal(meta.ballMods().crit, 0.03, 'Lv.5 里程碑应激活暴击 +3%');

  const rMax = meta.upgradeBallLevel('amber', 30);
  assert.equal(rMax.ok, true);
  assert.equal(rMax.level, 20, '强化等级应上限封顶 Lv.20');
  assert.equal(meta.ballLevelCost('amber'), null);
  assert.equal(meta.upgradeBallLevel('amber', 1).reason, 'maxed');
  const mods = meta.ballMods();
  assert.ok(Math.abs(mods.atk - 0.95) < 1e-9);
  assert.equal(mods.crit, 0.03);
  assert.equal(mods.ultCharge, 0.20, 'Lv.10 里程碑应激活大招充能 +20%');
  assert.equal(mods.critMult, 0.25, 'Lv.15 里程碑应激活暴伤 +25%');
  assert.equal(mods.ultDmg, 0.35, 'Lv.20 里程碑应激活大招威力 +35%');

  // 叠加 ★5 精通大招增伤
  save.data.ore = 500;
  for (let i = 0; i < 5; i++) assert.equal(meta.upgradeBallStar('amber').ok, true);
  assert.ok(Math.abs(meta.ballMods().ultDmg - 0.60) < 1e-9, 'Lv.20 + ★5 合计大招威力 +60%');

  // 存档迁移清洗异常等级
  save.data.ballLevels = { amber: 99, ghost_id: 10, sword: 1, jade: -3 };
  const cleaned = migrate(save.data);
  assert.equal(cleaned.ballLevels.amber, 20);
  assert.equal(cleaned.ballLevels.ghost_id, undefined);
  assert.equal(cleaned.ballLevels.sword, undefined);
  assert.equal(cleaned.ballLevels.jade, undefined);
});
