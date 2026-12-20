// 局外数值：天赋花费与成就统计的取值。都是纯函数，不依赖存档对象。

import { TALENTS, TALENT_BY_ID, TALENT_RESONANCE, TALENT_MAX_TIER } from './data.js';

// 天赋从 level 级升到下一级要花的金币
export function talentCost(talentId, level) {
  const t = TALENT_BY_ID[talentId];
  return Math.round(t.base * Math.pow(t.grow, level));
}

// 某项天赋的生效等效等级：满 10 级后每突破 1 阶（★1~★3）额外放大 25%
export function talentPower(talents, tiers, id) {
  const lv = (talents && talents[id]) || 0;
  if (lv <= 0) return 0;
  const tier = Math.max(0, Math.min(TALENT_MAX_TIER, Math.floor((tiers && tiers[id]) || 0)));
  return lv * (1 + 0.25 * tier);
}

// 某一分类下全部天赋的原始等级之和（用于分类共鸣里程碑）
export function talentCatSum(talents, cat) {
  let sum = 0;
  for (const t of TALENTS) {
    if (t.cat === cat) sum += Math.max(0, Math.floor((talents && talents[t.id]) || 0));
  }
  return sum;
}

// 某一分类当前生效的共鸣档位与加成
export function talentResonance(talents, cat) {
  const def = TALENT_RESONANCE[cat];
  const total = talentCatSum(talents, cat);
  if (!def) return { total, stage: 0, bonus: 0, next: null };
  let stage = 0, bonus = 0, next = def.thresholds[0];
  for (let i = 0; i < def.thresholds.length; i++) {
    if (total >= def.thresholds[i]) { stage = i + 1; bonus = def.bonuses[i]; next = def.thresholds[i + 1] || null; }
  }
  return { total, stage, bonus, next, def };
}

// 某一项成就统计在存档里的当前值
export function statValue(data, stat) {
  switch (stat) {
    case 'totalKills': return data.totalKills;
    case 'bestWave': return data.bestWave;
    case 'crits': return data.stats.crits;
    case 'bounces': return data.stats.bounces;
    case 'bosses': return data.stats.bosses;
    case 'shells': return data.stats.shells || 0;
    case 'maxCombo': return data.stats.maxCombo;
    case 'ballCount': return data.balls.length;
    case 'coinsEarned': return data.stats.coinsEarned;
    case 'maxTalent': return Math.max(0, ...Object.values(data.talents));
    case 'maxBallStar': return Math.max(0, ...Object.values(data.ballStars || {}));
    case 'codexSeen': {
      const z = Array.isArray(data.zombiesSeen) ? data.zombiesSeen.length : 0;
      const b = Array.isArray(data.bossesSeen) ? data.bossesSeen.length : 0;
      const r = Array.isArray(data.relicsSeen) ? data.relicsSeen.length : 0;
      return z + b + r;
    }
    case 'synergies': return (data.stats && data.stats.synergies) || 0;
    case 'contracts': return (data.stats && data.stats.contracts) || 0;
    case 'airdrops': return (data.stats && data.stats.airdrops) || 0;
    case 'specialRuns': return (data.stats && data.stats.specialRuns) || 0;
    case 'runsWon': return data.stats.runsWon;
    case 'totalRuns': return data.totalRuns;
    default: return 0;
  }
}
