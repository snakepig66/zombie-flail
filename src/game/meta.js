// 局外逻辑（一）：天赋购买、弹珠解锁与装备、每日刷新、离线奖励。
// 只操作存档，不涉及绘制。

import { Save } from '../core/save.js';
import { TALENT_BY_ID, BALL_BY_ID, DAILY_QUESTS } from './data.js';
import { talentCost } from './metaValues.js';

export class Meta {
  constructor(save) {
    this.save = save;
    this.ensureDay();
  }

  get data() { return this.save.data; }

  // ---- 每日刷新 ----
  // 跨天时重新抽取每日任务。返回是否发生了跨天。
  ensureDay() {
    const d = this.data;
    const today = Save.dayKey();
    if (d.questsDay === today) return false;
    d.questsDay = today;
    d.questsClaimed = [];
    d.quests = {};
    // 从任务池里随机抽 3 个
    const pool = DAILY_QUESTS.slice();
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
    }
    d.questsOrder = pool.slice(0, 3).map(q => q.id);
    this.save.mark();
    return true;
  }

  // 进入主页时结算离线奖励。返回要显示给玩家的提示。
  offlineReward(now) {
    const d = this.data;
    const away = Save.awaySeconds(d.lastSeen, now);
    if (away < 300) return null;
    const rate = 1 + 0.10 * (d.talents.gold || 0);
    const coins = Math.floor(away / 60 * rate);
    if (coins <= 0) return null;
    this.save.addCoins(coins);
    this.save.save();
    return { seconds: away, coins };
  }

  // ---- 天赋 ----
  talentLevel(id) { return this.data.talents[id] || 0; }

  talentCost(id) { return talentCost(id, this.talentLevel(id)); }

  buyTalent(id) {
    const t = TALENT_BY_ID[id];
    if (!t) return { ok: false, reason: 'no-talent' };
    const lv = this.talentLevel(id);
    if (lv >= t.max) return { ok: false, reason: 'maxed' };
    const cost = talentCost(id, lv);
    if (this.data.coins < cost) return { ok: false, reason: 'poor', cost };
    this.save.addCoins(-cost);
    this.data.talents[id] = lv + 1;
    this.save.mark();
    this.save.save();
    return { ok: true, level: lv + 1 };
  }

  // ---- 弹珠 ----
  ownBall(id) { return this.data.balls.indexOf(id) >= 0; }

  equipBall(id) {
    if (!this.ownBall(id)) return false;
    this.data.ball = id;
    this.save.mark();
    this.save.save();
    return true;
  }

  buyBall(id) {
    const b = BALL_BY_ID[id];
    if (!b) return { ok: false, reason: 'no-ball' };
    if (this.ownBall(id)) return { ok: false, reason: 'owned' };
    if (this.data.coins < b.cost) return { ok: false, reason: 'poor', cost: b.cost };
    this.save.addCoins(-b.cost);
    this.data.balls.push(id);
    this.save.mark();
    this.save.save();
    return { ok: true };
  }

  // 开局时使用的弹珠被动
  ballMods() {
    const b = BALL_BY_ID[this.data.ball] || BALL_BY_ID.amber;
    return b.mods;
  }

  // 开局时使用的链锤元素特效
  ballEffect() {
    const b = BALL_BY_ID[this.data.ball] || BALL_BY_ID.amber;
    return b.effect || 'none';
  }
}
