// 末日图鉴：记录遭遇过的僵尸/首领与局内强化，首次收录可领取钻石奖励。

import { BOSS_DEFS, ELITE_DEFS, SWING_RELICS, SWING_BOSS_RELICS, SWING_TWIN } from './data.js';

export const CODEX_REWARD_GEMS = 5;

export const CODEX_TABS = [
  { id: 'zombies', name: '僵尸', color: '#8dff5e' },
  { id: 'bosses', name: '首领', color: '#ff6b5e' },
  { id: 'relics', name: '强化', color: '#ffe27a' },
];

const ZOMBIE_ENTRIES = [
  { id: 'basic', name: '普通僵尸', desc: '一瘸一拐逼近脑子，最容易连环炸', color: '#9ab88a' },
  { id: 'pot', name: '铁锅僵尸', desc: '头扣铁锅抵挡撞击，爆炸可震碎', color: '#9aa3ae' },
  { id: 'gold', name: '钱袋僵尸', desc: '横穿场地不伤人，打爆狂掉金币', color: '#ffe27a' },
  { id: 'split', name: '寄生僵尸', desc: '被打爆后分裂成 2 只小僵尸', color: '#c47bff' },
  { id: 'bomber', name: '炸弹僵尸', desc: '打飞点燃引信，连环炸裂震锅', color: '#ff7a45' },
  { id: 'shielder', name: '盾牌僵尸', desc: '正面防暴盾减伤，绕后或甩鞭破盾', color: '#68d4ff' },
  { id: 'dash', name: '狂奔僵尸', desc: '蓄力瞄准直线冲刺，移动即可躲开', color: '#ff5a4e' },
  { id: 'healer', name: '巫医僵尸', desc: '周期释放翠绿治疗环并加速友军', color: '#6eff9a' },
  { id: 'spitter', name: '酸液僵尸', desc: '远程吐酸液弹，挥锤可反弹反杀', color: '#8dff5e' },
  { id: 'jumper', name: '跳跳僵尸', desc: '抛物线跃进，滞空期间免撞脑子', color: '#ffae52' },
  { id: 'ghost', name: '幽灵僵尸', desc: '周期虚化免物理撞击，元素可命中', color: '#7ce8ff' },
  ...ELITE_DEFS.map(e => ({ id: e.id, name: '★' + e.name, desc: '波中精英小头目，击杀必掉战术补给', color: e.color })),
];

export const CODEX_ENTRIES = [
  ...ZOMBIE_ENTRIES.map(z => ({ key: 'z:' + z.id, id: z.id, tab: 'zombies', seenField: 'zombiesSeen', name: z.name, desc: z.desc, color: z.color })),
  ...BOSS_DEFS.map(b => ({ key: 'b:' + b.id, id: b.id, tab: 'bosses', seenField: 'bossesSeen', name: b.name, desc: b.sub + '（半血二阶段狂暴）', color: b.color })),
  ...SWING_RELICS.map(r => ({ key: 'r:' + r.id, id: r.id, tab: 'relics', seenField: 'relicsSeen', name: r.name, desc: r.desc.replace('{v}', String(r.per)), color: '#f3cf6d' })),
  ...SWING_BOSS_RELICS.map(r => ({ key: 'r:' + r.id, id: r.id, tab: 'relics', seenField: 'relicsSeen', name: '★' + r.name, desc: r.desc, color: '#c47bff' })),
  { key: 'r:' + SWING_TWIN.id, id: SWING_TWIN.id, tab: 'relics', seenField: 'relicsSeen', name: SWING_TWIN.name, desc: SWING_TWIN.desc, color: '#ffe27a' },
];

export const CODEX_BY_KEY = {};
for (const e of CODEX_ENTRIES) CODEX_BY_KEY[e.key] = e;

function isSeen(data, e) {
  const arr = data && data[e.seenField];
  return Array.isArray(arr) && arr.indexOf(e.id) >= 0;
}

export function codexList(data, tab) {
  const claimed = (data && Array.isArray(data.codexClaimed)) ? data.codexClaimed : [];
  return CODEX_ENTRIES
    .filter(e => !tab || e.tab === tab)
    .map(e => {
      const seen = isSeen(data, e);
      const got = claimed.indexOf(e.key) >= 0;
      return { ...e, seen, claimed: got, ready: seen && !got };
    });
}

export function codexSummary(data) {
  const all = codexList(data);
  return {
    total: all.length,
    seen: all.filter(x => x.seen).length,
    unclaimed: all.filter(x => x.ready).length,
  };
}

export function codexUnclaimedCount(data) {
  return codexSummary(data).unclaimed;
}

export function claimCodex(save, key) {
  const e = CODEX_BY_KEY[key];
  if (!e) return { ok: false, reason: 'no-entry' };
  const d = save.data;
  if (!Array.isArray(d.codexClaimed)) d.codexClaimed = [];
  if (!isSeen(d, e)) return { ok: false, reason: 'locked' };
  if (d.codexClaimed.indexOf(key) >= 0) return { ok: false, reason: 'claimed' };
  d.codexClaimed.push(key);
  save.addGems(CODEX_REWARD_GEMS);
  save.mark();
  save.save();
  return { ok: true, gems: CODEX_REWARD_GEMS };
}

export function claimAllCodex(save) {
  const ready = codexList(save.data).filter(x => x.ready);
  if (!ready.length) return { ok: false, reason: 'empty', count: 0, gems: 0 };
  const d = save.data;
  if (!Array.isArray(d.codexClaimed)) d.codexClaimed = [];
  let gems = 0;
  for (const e of ready) {
    d.codexClaimed.push(e.key);
    gems += CODEX_REWARD_GEMS;
  }
  save.addGems(gems);
  save.mark();
  save.save();
  return { ok: true, count: ready.length, gems };
}
