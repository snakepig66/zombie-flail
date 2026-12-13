// 局外数值：天赋花费与成就统计的取值。都是纯函数，不依赖存档对象。

import { TALENT_BY_ID } from './data.js';

// 天赋从 level 级升到下一级要花的金币
export function talentCost(talentId, level) {
  const t = TALENT_BY_ID[talentId];
  return Math.round(t.base * Math.pow(t.grow, level));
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
    case 'runsWon': return data.stats.runsWon;
    case 'totalRuns': return data.totalRuns;
    default: return 0;
  }
}
