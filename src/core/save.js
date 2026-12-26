// 本地存档：记录玩家的长期进度。带版本号与字段补全，旧存档在新增字段后也能正常读取。

import { BALLS, BALL_BY_ID, BALL_MAX_LEVEL, DIFFICULTY_BY_ID, HERO_SKIN_BY_ID } from '../game/data.js';

const KEY = 'marble_realm_save_v1';
export const SAVE_VERSION = 5;
const FIRST_BALL = 'amber';

export function defaultSave() {
  return {
    version: SAVE_VERSION,
    createdAt: Date.now(),
    // 货币
    coins: 0,
    gems: 0,
    ore: 0,             // 锻造矿石（由营地补给箱、快速巡逻、空投与活跃宝箱产出）
    // 成长
    level: 1,           // 玩家等级，靠局内获得的经验提升
    xp: 0,
    bestWave: 0,        // 历史最高波次
    bestSeed: 0,        // 打出历史最高波次那一局的种子（分享战绩时带上它）
    bestScore: 0,
    totalKills: 0,
    totalRuns: 0,
    totalPlaySeconds: 0,
    // 天赋：每项的等级与突破阶数（0~3）
    talents: {},
    talentTiers: {},
    // 主线三难度：已通关难度列表 & 当前选中难度
    clearedDiffs: [],
    selectedDiff: 'normal',
    // 特色模式每日次数与纪录（首领讨伐 / 淘金狂潮）
    modes: { day: '', bossrushTries: 0, goldrushTries: 0, bossrushBonus: 0, goldrushBonus: 0, bossrushBest: 0, goldrushBest: 0, bossrushCleared: false },
    // 营地巡逻挂机进度、建筑等级与荒原空投冷却
    camp: { lastClaim: Date.now(), tower: 0, forge: 0, depot: 0, quickDay: '', quickUsed: 0, quickAdUsed: 0, lastAirdrop: 0 },
    // 已解锁的武器、当前装备、强化等级（1~20）与锻造星级（0~5）
    balls: [FIRST_BALL],
    ball: FIRST_BALL,
    ballLevels: {},
    ballStars: {},
    // 可选主角形象（默认脑核进化；圣辉女武神免费开放）
    heroSkins: ['classic', 'valkyrie'],
    heroSkin: 'classic',
    // 末日图鉴：已遇见的强化/僵尸/首领与已领钻条目
    relicsSeen: [],
    zombiesSeen: [],
    bossesSeen: [],
    codexClaimed: [],
    // 每日活跃度与宝箱领取记录
    activity: { day: '', pts: 0, claimed: [] },
    // 每日
    lastDailyDay: '',   // 上次领取每日奖励的日期（YYYY-MM-DD）
    dailyStreak: 0,
    dailyClaimed: false,
    freeAdDay: '',      // 主页「看视频领金币」上次领取的日期
    checkinDays: [],    // 本月已签到的日期
    checkinMonth: '',
    // 任务：id -> 进度
    quests: {},
    questsDay: '',
    questsClaimed: [],
    // 成就：已完成的 id
    achievements: [],
    // 统计，供成就系统使用
    stats: { crits: 0, bounces: 0, bosses: 0, revives: 0, maxCombo: 0, wavesCleared: 0, coinsEarned: 0, pickups: 0, ballsFired: 0, damageDealt: 0, runsWon: 0, tripleSame: 0, shells: 0, synergies: 0, contracts: 0, airdrops: 0, specialRuns: 0 },
    // 设置
    // control：操作方式，'stick' 摇杆（默认）或 'direct' 直接按住
    // overdriveMode：暴走释放方式，'auto' 自动（默认）或 'manual' 手动
    settings: { music: true, sfx: true, vibrate: true, quality: 'high', control: 'stick', overdriveMode: 'auto' },
    // 新手引导
    tutorialDone: false,
    tiltLearned: false,     // 玩家是否已经用过晃台，用过之后就不再提示
    // 离线奖励的时间戳
    lastSeen: Date.now(),
  };
}

// 把旧存档升级到当前版本，并补上缺失的字段
export function migrate(raw) {
  const base = defaultSave();
  if (!raw || typeof raw !== 'object') return base;
  const out = Object.assign({}, base, raw);
  out.settings = Object.assign({}, base.settings, raw.settings || {});
  // 操作方式只认摇杆和直接按住两种：老存档没有这个字段、或者写进了别的值，一律按默认的摇杆
  if (out.settings.control !== 'stick' && out.settings.control !== 'direct') out.settings.control = base.settings.control;
  if (out.settings.overdriveMode !== 'auto' && out.settings.overdriveMode !== 'manual') out.settings.overdriveMode = 'auto';
  out.stats = Object.assign({}, base.stats, raw.stats || {});
  out.talents = Object.assign({}, raw.talents || {});
  out.talentTiers = raw.talentTiers && typeof raw.talentTiers === 'object' ? Object.assign({}, raw.talentTiers) : {};
  out.clearedDiffs = Array.isArray(raw.clearedDiffs) ? raw.clearedDiffs.filter(id => DIFFICULTY_BY_ID[id]) : [];
  // 兼容旧存档：历史最高达到 15 波的老玩家自动解锁困难难度
  if (out.bestWave >= 15 && out.clearedDiffs.indexOf('normal') < 0) out.clearedDiffs.push('normal');
  out.selectedDiff = DIFFICULTY_BY_ID[raw.selectedDiff] ? raw.selectedDiff : 'normal';
  out.modes = Object.assign({}, base.modes, raw.modes && typeof raw.modes === 'object' ? raw.modes : {});
  out.camp = Object.assign({}, base.camp, raw.camp && typeof raw.camp === 'object' ? raw.camp : { lastClaim: raw.lastSeen || Date.now() });
  if (typeof out.camp.lastAirdrop !== 'number' || !Number.isFinite(out.camp.lastAirdrop) || out.camp.lastAirdrop < 0) out.camp.lastAirdrop = 0;
  // 弹珠的 id 以弹珠表为准：无效的条目一律丢弃，保证至少拥有初始弹珠
  if (!Array.isArray(out.balls)) out.balls = [];
  out.balls = out.balls.filter(id => BALL_BY_ID[id]);
  if (!out.balls.length) out.balls = [BALLS[0].id];
  if (out.balls.indexOf(out.ball) < 0) out.ball = out.balls[0];
  out.ballStars = {};
  if (raw.ballStars && typeof raw.ballStars === 'object') {
    for (const id of Object.keys(raw.ballStars)) {
      if (!BALL_BY_ID[id]) continue;
      const v = Math.floor(raw.ballStars[id]);
      if (Number.isFinite(v) && v > 0) out.ballStars[id] = Math.min(5, v);
    }
  }
  out.ballLevels = {};
  if (raw.ballLevels && typeof raw.ballLevels === 'object') {
    for (const id of Object.keys(raw.ballLevels)) {
      if (!BALL_BY_ID[id]) continue;
      const v = Math.floor(raw.ballLevels[id]);
      if (Number.isFinite(v) && v > 1) out.ballLevels[id] = Math.min(BALL_MAX_LEVEL, v);
    }
  }
  out.heroSkins = Array.isArray(raw.heroSkins) ? raw.heroSkins.filter(id => HERO_SKIN_BY_ID[id]) : [];
  if (out.heroSkins.indexOf('classic') < 0) out.heroSkins.unshift('classic');
  if (out.heroSkins.indexOf('valkyrie') < 0) out.heroSkins.push('valkyrie');
  out.heroSkin = out.heroSkins.indexOf(raw.heroSkin) >= 0 ? raw.heroSkin : 'classic';
  if (!Array.isArray(out.relicsSeen)) out.relicsSeen = [];
  if (!Array.isArray(out.zombiesSeen)) out.zombiesSeen = [];
  if (!Array.isArray(out.bossesSeen)) out.bossesSeen = [];
  if (!Array.isArray(out.codexClaimed)) out.codexClaimed = [];
  out.activity = Object.assign({}, base.activity, raw.activity && typeof raw.activity === 'object' ? raw.activity : {});
  if (!Array.isArray(out.activity.claimed)) out.activity.claimed = [];
  if (typeof out.activity.pts !== 'number' || !Number.isFinite(out.activity.pts) || out.activity.pts < 0) out.activity.pts = 0;
  if (!Array.isArray(out.achievements)) out.achievements = [];
  if (!Array.isArray(out.checkinDays)) out.checkinDays = [];
  if (!Array.isArray(out.questsClaimed)) out.questsClaimed = [];
  out.version = SAVE_VERSION;
  // 负数或非数值的货币一律归零
  for (const k of ['coins', 'gems', 'ore', 'xp', 'level', 'bestWave', 'bestScore']) {
    if (typeof out[k] !== 'number' || !Number.isFinite(out[k]) || out[k] < 0) out[k] = base[k];
  }
  return out;
}

export class Save {
  constructor(platform) {
    this.platform = platform;
    this.data = migrate(platform.read(KEY, null));
    this.dirty = false;
  }

  // 标记为待写入。真正的写入延迟到 save()，避免一帧内多次写盘。
  mark() { this.dirty = true; }

  save(opts) {
    this.dirty = false;
    const now = Date.now();
    const prev = (this.data && typeof this.data.lastSeen === 'number' && Number.isFinite(this.data.lastSeen)) ? this.data.lastSeen : 0;
    this.data.lastSeen = opts && opts.force ? Math.max(now, prev) : now;
    this.platform.write(KEY, this.data, opts);
  }

  reset() {
    const prev = (this.data && typeof this.data.lastSeen === 'number' && Number.isFinite(this.data.lastSeen)) ? this.data.lastSeen : 0;
    this.data = defaultSave();
    this.data.lastSeen = Math.max(Date.now(), prev + 1);
    this.save({ force: true });
  }

  addCoins(n) {
    this.data.coins = Math.max(0, Math.round(this.data.coins + n));
    if (n > 0) this.data.stats.coinsEarned += n;
    this.mark();
  }

  addGems(n) {
    this.data.gems = Math.max(0, Math.round(this.data.gems + n));
    this.mark();
  }

  addOre(n) {
    this.data.ore = Math.max(0, Math.round((this.data.ore || 0) + n));
    this.mark();
  }

  // 本地日期，格式 YYYY-MM-DD。按设备的本地时区计算。
  static dayKey(ts) {
    const d = new Date(ts == null ? Date.now() : ts);
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return d.getFullYear() + '-' + m + '-' + day;
  }

  static monthKey(ts) {
    const d = new Date(ts == null ? Date.now() : ts);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  }

  // 跨天判断：上次登录与今天不是同一天
  static isNewDay(prevDay, ts) {
    return prevDay !== Save.dayKey(ts);
  }

  // 连续登录是否中断：上次登录早于昨天
  static isStreakBroken(prevDay, ts) {
    if (!prevDay) return true;
    const now = new Date(ts == null ? Date.now() : ts);
    now.setHours(0, 0, 0, 0);
    const prev = new Date(prevDay + 'T00:00:00');
    const diff = Math.round((now - prev) / 86400000);
    return diff > 1 || diff < 0;
  }

  // 离开多久（秒）。上限 12 小时，离线奖励按这个时长结算。
  static awaySeconds(lastSeen, ts) {
    if (!lastSeen) return 0;
    return Math.max(0, Math.min(12 * 3600, ((ts == null ? Date.now() : ts) - lastSeen) / 1000));
  }
}
