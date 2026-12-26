// 局外逻辑（一）：天赋购买、弹珠解锁与装备、每日刷新、离线奖励。
// 只操作存档，不涉及绘制。

import { Save } from '../core/save.js';
import { TALENT_BY_ID, BALL_BY_ID, DAILY_QUESTS, TALENT_MAX_TIER, TALENT_BREAK_COSTS, DIFFICULTY_BY_ID, SPECIAL_MODES, BALL_MAX_LEVEL, BALL_MAX_STAR, BALL_STAR_COSTS, ballLevelCost, HERO_SKIN_BY_ID } from './data.js';
import { talentCost, talentPower } from './metaValues.js';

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
    d.activity = { day: today, pts: 0, claimed: [] };
    this.save.mark();
    return true;
  }

  // 进入主页时结算离线奖励。返回要显示给玩家的提示。
  offlineReward(now) {
    const d = this.data;
    const away = Save.awaySeconds(d.lastSeen, now);
    if (away < 300) return null;
    const rate = 1 + 0.10 * talentPower(d.talents, d.talentTiers, 'gold') + 0.10 * talentPower(d.talents, d.talentTiers, 'discount');
    const coins = Math.floor(away / 60 * rate);
    if (coins <= 0) return null;
    this.save.addCoins(coins);
    this.save.save();
    return { seconds: away, coins };
  }

  // ---- 天赋 & 突破升阶 ----
  talentLevel(id) { return this.data.talents[id] || 0; }

  talentTier(id) { return (this.data.talentTiers && this.data.talentTiers[id]) || 0; }

  talentCost(id) { return talentCost(id, this.talentLevel(id)); }

  breakthroughCost(id) {
    const tier = this.talentTier(id);
    return tier >= TALENT_MAX_TIER ? null : TALENT_BREAK_COSTS[tier];
  }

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

  breakthroughTalent(id) {
    const t = TALENT_BY_ID[id];
    if (!t) return { ok: false, reason: 'no-talent' };
    if (this.talentLevel(id) < t.max) return { ok: false, reason: 'not-maxed' };
    const tier = this.talentTier(id);
    if (tier >= TALENT_MAX_TIER) return { ok: false, reason: 'max-tier' };
    const cost = TALENT_BREAK_COSTS[tier];
    if (this.data.gems < cost.gems) return { ok: false, reason: 'no-gems', cost };
    if (this.data.coins < cost.coins) return { ok: false, reason: 'poor', cost };
    this.save.addGems(-cost.gems);
    this.save.addCoins(-cost.coins);
    if (!this.data.talentTiers) this.data.talentTiers = {};
    this.data.talentTiers[id] = tier + 1;
    this.save.mark();
    this.save.save();
    return { ok: true, tier: tier + 1 };
  }

  // ---- 主线难度 ----
  isDiffUnlocked(diffId) {
    const def = DIFFICULTY_BY_ID[diffId];
    if (!def) return false;
    if (!def.unlockReq) return true;
    const cleared = this.data.clearedDiffs || [];
    return cleared.indexOf(def.unlockReq) >= 0;
  }

  selectDiff(diffId) {
    if (!this.isDiffUnlocked(diffId)) return false;
    this.data.selectedDiff = diffId;
    this.save.mark();
    this.save.save();
    return true;
  }

  // ---- 特色玩法模式（首领讨伐 / 淘金狂潮） ----
  modeState(now) {
    const today = Save.dayKey(now);
    const d = this.data;
    if (!d.modes || typeof d.modes !== 'object') {
      d.modes = { day: today, bossrushTries: 0, goldrushTries: 0, bossrushBonus: 0, goldrushBonus: 0, bossrushBest: 0, goldrushBest: 0, bossrushCleared: false };
    }
    if (d.modes.day !== today) {
      d.modes.day = today;
      d.modes.bossrushTries = 0;
      d.modes.goldrushTries = 0;
      d.modes.bossrushBonus = 0;
      d.modes.goldrushBonus = 0;
      this.save.mark();
    }
    return d.modes;
  }

  modeTriesLeft(modeId, now) {
    const def = SPECIAL_MODES[modeId];
    if (!def) return 0;
    const st = this.modeState(now);
    const used = st[modeId + 'Tries'] || 0;
    const bonus = st[modeId + 'Bonus'] || 0;
    return Math.max(0, def.freeTries + bonus - used);
  }

  startSpecialMode(modeId, now) {
    const def = SPECIAL_MODES[modeId];
    if (!def) return { ok: false, reason: 'bad-mode' };
    const st = this.modeState(now);
    if (this.modeTriesLeft(modeId, now) <= 0) return { ok: false, reason: 'no-tries' };
    st[modeId + 'Tries'] = (st[modeId + 'Tries'] || 0) + 1;
    this.save.mark();
    this.save.save();
    return { ok: true, left: this.modeTriesLeft(modeId, now) };
  }

  buyModeTryWithGems(modeId, now) {
    const def = SPECIAL_MODES[modeId];
    if (!def) return { ok: false, reason: 'bad-mode' };
    if (this.data.gems < def.extraGemCost) return { ok: false, reason: 'no-gems', cost: def.extraGemCost };
    const st = this.modeState(now);
    this.save.addGems(-def.extraGemCost);
    st[modeId + 'Bonus'] = (st[modeId + 'Bonus'] || 0) + 1;
    this.save.mark();
    this.save.save();
    return { ok: true, left: this.modeTriesLeft(modeId, now) };
  }

  grantModeTryByAd(modeId, now) {
    const def = SPECIAL_MODES[modeId];
    if (!def) return { ok: false, reason: 'bad-mode' };
    const st = this.modeState(now);
    st[modeId + 'Bonus'] = (st[modeId + 'Bonus'] || 0) + 1;
    this.save.mark();
    this.save.save();
    return { ok: true, left: this.modeTriesLeft(modeId, now) };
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
    if (b.costGems && this.data.gems < b.costGems) return { ok: false, reason: 'no-gems', costGems: b.costGems };
    if (this.data.coins < b.cost) return { ok: false, reason: 'poor', cost: b.cost };
    if (b.costGems) this.save.addGems(-b.costGems);
    this.save.addCoins(-b.cost);
    this.data.balls.push(id);
    this.save.mark();
    this.save.save();
    return { ok: true };
  }

  ballStar(id) {
    const v = (this.data.ballStars && this.data.ballStars[id]) || 0;
    return Math.max(0, Math.min(BALL_MAX_STAR, Math.floor(v)));
  }

  ballStarLevel() { return this.ballStar(this.data.ball); }

  ballStarCost(id) {
    const star = this.ballStar(id);
    return star >= BALL_MAX_STAR ? null : BALL_STAR_COSTS[star];
  }

  upgradeBallStar(id) {
    if (!BALL_BY_ID[id]) return { ok: false, reason: 'no-ball' };
    if (!this.ownBall(id)) return { ok: false, reason: 'locked' };
    const star = this.ballStar(id);
    if (star >= BALL_MAX_STAR) return { ok: false, reason: 'maxed' };
    const cost = BALL_STAR_COSTS[star];
    if ((this.data.ore || 0) < cost.ore) return { ok: false, reason: 'no-ore', cost };
    if (this.data.coins < cost.coins) return { ok: false, reason: 'poor', cost };
    this.save.addCoins(-cost.coins);
    this.save.addOre(-cost.ore);
    if (!this.data.ballStars) this.data.ballStars = {};
    this.data.ballStars[id] = star + 1;
    this.save.mark();
    this.save.save();
    return { ok: true, star: star + 1 };
  }

  ballLevel(id) {
    const v = (this.data.ballLevels && this.data.ballLevels[id]) || 1;
    return Math.max(1, Math.min(BALL_MAX_LEVEL, Math.floor(v)));
  }

  ballLevelCost(id) {
    return ballLevelCost(this.ballLevel(id));
  }

  upgradeBallLevel(id, steps) {
    if (!BALL_BY_ID[id]) return { ok: false, reason: 'no-ball' };
    if (!this.ownBall(id)) return { ok: false, reason: 'locked' };
    const want = Math.max(1, Math.floor(steps || 1));
    let lv = this.ballLevel(id);
    if (lv >= BALL_MAX_LEVEL) return { ok: false, reason: 'maxed', level: lv };
    let gained = 0, spent = 0, lastCost = null;
    while (gained < want && lv < BALL_MAX_LEVEL) {
      const c = ballLevelCost(lv);
      if (this.data.coins < c) { lastCost = c; break; }
      this.save.addCoins(-c);
      spent += c;
      lv += 1;
      gained += 1;
    }
    if (gained === 0) return { ok: false, reason: 'poor', cost: lastCost || ballLevelCost(lv), level: lv };
    if (!this.data.ballLevels) this.data.ballLevels = {};
    this.data.ballLevels[id] = lv;
    this.save.mark();
    this.save.save();
    return { ok: true, level: lv, gained, spent };
  }

  ballUpgradeStats(id, lvOpt, starOpt) {
    const level = Math.max(1, Math.min(BALL_MAX_LEVEL, Math.floor(lvOpt != null ? lvOpt : this.ballLevel(id))));
    const star = Math.max(0, Math.min(BALL_MAX_STAR, Math.floor(starOpt != null ? starOpt : this.ballStar(id))));
    const lvGain = level - 1;
    return {
      level,
      star,
      passiveMult: 1 + 0.15 * star,
      atk: 0.05 * lvGain + 0.06 * star,
      hand: 0.015 * lvGain,
      crit: level >= 5 ? 0.03 : 0,
      critMult: level >= 15 ? 0.25 : 0,
      ultCharge: level >= 10 ? 0.20 : 0,
      ultDmg: (level >= 20 ? 0.35 : 0) + (star >= 5 ? 0.25 : 0),
    };
  }

  // 开局时使用的武器加成：Lv.1 且 0 星直接返回原对象（兼容单测）；强化/升星后合并成长与里程碑
  ballMods() {
    const b = BALL_BY_ID[this.data.ball] || BALL_BY_ID.amber;
    const lv = this.ballLevel(b.id);
    const star = this.ballStar(b.id);
    if (lv <= 1 && star <= 0) return b.mods;
    const st = this.ballUpgradeStats(b.id, lv, star);
    const out = {};
    for (const k of Object.keys(b.mods || {})) out[k] = b.mods[k] * st.passiveMult;
    out.atk = (out.atk || 0) + st.atk;
    if (st.hand > 0) out.hand = (out.hand || 0) + st.hand;
    if (st.crit > 0) out.crit = (out.crit || 0) + st.crit;
    if (st.critMult > 0) out.critMult = (out.critMult || 0) + st.critMult;
    if (st.ultCharge > 0) out.ultCharge = (out.ultCharge || 0) + st.ultCharge;
    if (st.ultDmg > 0) out.ultDmg = (out.ultDmg || 0) + st.ultDmg;
    return out;
  }

  // 开局时使用的链锤元素特效
  ballEffect() {
    const b = BALL_BY_ID[this.data.ball] || BALL_BY_ID.amber;
    return b.effect || 'none';
  }

  // 开局时使用的武器类型（flail / sword / boomerang / orbit）
  weaponType() {
    const b = BALL_BY_ID[this.data.ball] || BALL_BY_ID.amber;
    return b.weaponType || 'flail';
  }

  // ---- 主角形象（脑核进化 / 女性主角皮肤） ----
  ownHero(id) {
    if (!HERO_SKIN_BY_ID[id]) return false;
    return Array.isArray(this.data.heroSkins) && this.data.heroSkins.indexOf(id) >= 0;
  }

  equipHero(id) {
    if (!this.ownHero(id)) return false;
    this.data.heroSkin = id;
    this.save.mark();
    this.save.save();
    return true;
  }

  buyHero(id) {
    const h = HERO_SKIN_BY_ID[id];
    if (!h) return { ok: false, reason: 'no-hero' };
    if (this.ownHero(id)) return { ok: false, reason: 'owned' };
    if (h.costGems && this.data.gems < h.costGems) return { ok: false, reason: 'no-gems', costGems: h.costGems };
    if (this.data.coins < h.cost) return { ok: false, reason: 'poor', cost: h.cost };
    if (h.costGems) this.save.addGems(-h.costGems);
    this.save.addCoins(-h.cost);
    if (!Array.isArray(this.data.heroSkins)) this.data.heroSkins = ['classic', 'valkyrie'];
    this.data.heroSkins.push(id);
    this.save.mark();
    this.save.save();
    return { ok: true };
  }

  heroMods() {
    const h = HERO_SKIN_BY_ID[this.data.heroSkin] || HERO_SKIN_BY_ID.classic;
    return h.mods || {};
  }

  heroBonus() {
    const h = HERO_SKIN_BY_ID[this.data.heroSkin] || HERO_SKIN_BY_ID.classic;
    return { shieldBonus: h.shieldBonus || 0, xpBonus: h.xpBonus || 0 };
  }
}
