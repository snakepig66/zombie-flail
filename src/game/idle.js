// 营地巡逻（挂机收益系统）：离线下自动累积金币、保底钻石与荒原补给箱，
// 搭配 3 项可升级营地建筑（哨塔 / 炼金炉 / 补给站）与每日快速巡逻，形成「主线 ↔ 挂机」回流闭环。

import { Save } from '../core/save.js';
import { talentPower } from './metaValues.js';

export const CAMP_BUILDINGS = [
  { id: 'tower', name: '哨塔', desc: '挂机金币产出 +{v}%', per: 20, max: 10, base: 120, grow: 1.65, color: '#ffe27a', icon: 'trophy' },
  { id: 'forge', name: '炼金炉', desc: '挂机上限 +1h · 钻石提速 +{v}%', per: 12, max: 10, base: 160, grow: 1.70, color: '#68d4ff', icon: 'gem' },
  { id: 'depot', name: '补给站', desc: '宝箱加速 +10% · 开箱收益 +{v}%', per: 15, max: 10, base: 180, grow: 1.72, color: '#6fd66b', icon: 'scroll' },
];
export const CAMP_BUILDING_BY_ID = {};
for (const b of CAMP_BUILDINGS) CAMP_BUILDING_BY_ID[b.id] = b;

export const CAMP_BASE_HOURS = 12;
export const CAMP_GEM_BASE_MIN = 120;      // 基础每 2 小时产出 1 颗钻石
export const CAMP_CHEST_BASE_MIN = 240;    // 基础每 4 小时掉落 1 个荒原补给箱
export const CAMP_MAX_CHESTS = 3;
export const CAMP_QUICK_HOURS = 2;
export const CAMP_QUICK_GEM_COST = 15;
export const CAMP_QUICK_AD_LIMIT = 2;

export function campCost(id, level) {
  const b = CAMP_BUILDING_BY_ID[id];
  if (!b) return 999999;
  return Math.round(b.base * Math.pow(b.grow, level || 0));
}

export function ensureCamp(save, now) {
  const ts = typeof now === 'number' && Number.isFinite(now) ? now : Date.now();
  const today = Save.dayKey(ts);
  const d = save.data;
  if (!d.camp || typeof d.camp !== 'object') {
    d.camp = { lastClaim: d.lastSeen || ts, tower: 0, forge: 0, depot: 0, quickDay: today, quickUsed: 0, quickAdUsed: 0 };
  }
  const c = d.camp;
  if (typeof c.lastClaim !== 'number' || !Number.isFinite(c.lastClaim) || c.lastClaim <= 0) c.lastClaim = ts;
  if (c.lastClaim > ts) c.lastClaim = ts;
  for (const b of CAMP_BUILDINGS) {
    if (typeof c[b.id] !== 'number' || !Number.isFinite(c[b.id]) || c[b.id] < 0) c[b.id] = 0;
  }
  if (c.quickDay !== today) {
    c.quickDay = today;
    c.quickUsed = 0;
    c.quickAdUsed = 0;
  }
  return c;
}

export function campStats(data) {
  const c = (data && data.camp) || {};
  const tower = c.tower || 0;
  const forge = c.forge || 0;
  const depot = c.depot || 0;
  const bestW = Math.max(1, (data && data.bestWave) || 1);
  const goldTp = talentPower(data && data.talents, data && data.talentTiers, 'gold');
  const discTp = talentPower(data && data.talents, data && data.talentTiers, 'discount');
  // 基础金币/分钟：保底 2 + 历史波次 * 0.45，乘以哨塔与财运天赋
  const coinsPerMin = (2 + Math.min(35, bestW) * 0.45) * (1 + 0.20 * tower) * (1 + 0.08 * goldTp + 0.10 * discTp);
  const maxHours = CAMP_BASE_HOURS + forge;
  const gemMinutes = CAMP_GEM_BASE_MIN / (1 + 0.12 * forge);
  const chestMinutes = CAMP_CHEST_BASE_MIN / (1 + 0.10 * depot);
  const chestMult = 1 + 0.15 * depot;
  return {
    tower, forge, depot,
    coinsPerMin,
    coinsPerHour: Math.round(coinsPerMin * 60),
    maxHours,
    maxSeconds: maxHours * 3600,
    gemMinutes,
    chestMinutes,
    chestMult,
    totalLv: tower + forge + depot,
  };
}

export function campPending(save, now) {
  const ts = typeof now === 'number' && Number.isFinite(now) ? now : Date.now();
  const c = ensureCamp(save, ts);
  const st = campStats(save.data);
  const rawSec = Math.max(0, (ts - c.lastClaim) / 1000);
  const sec = Math.min(st.maxSeconds, rawSec);
  const mins = sec / 60;
  const coins = Math.floor(mins * st.coinsPerMin);
  const gems = Math.floor(mins / st.gemMinutes);
  const chests = Math.min(CAMP_MAX_CHESTS, Math.floor(mins / st.chestMinutes));
  const nextGemIn = Math.max(0, Math.round((st.gemMinutes - (mins % st.gemMinutes)) * 60));
  const nextChestIn = chests >= CAMP_MAX_CHESTS ? 0 : Math.max(0, Math.round((st.chestMinutes - (mins % st.chestMinutes)) * 60));
  return {
    seconds: sec,
    maxSeconds: st.maxSeconds,
    full: sec >= st.maxSeconds - 1,
    coins,
    gems,
    chests,
    nextGemIn,
    nextChestIn,
    ready: sec >= 300 || gems > 0 || chests > 0,
    stats: st,
    quickFreeLeft: Math.max(0, 1 - (c.quickUsed || 0)),
    quickAdLeft: Math.max(0, CAMP_QUICK_AD_LIMIT - (c.quickAdUsed || 0)),
  };
}

// 开宝箱：固定给大量金币 + 钻石，并有机会送 1 张特色模式额外挑战券
function openChests(save, count, chestMult, bestWave) {
  let coins = 0, gems = 0, tickets = 0;
  for (let i = 0; i < count; i++) {
    coins += Math.round((90 + Math.min(30, bestWave) * 14) * chestMult);
    gems += Math.round((3 + Math.floor(bestWave / 8)) * (chestMult >= 1.6 ? 1.4 : 1));
    if (i === 0 || (i % 2 === 1)) tickets += 1;
  }
  if (tickets > 0) {
    const d = save.data;
    if (!d.modes || typeof d.modes !== 'object') {
      d.modes = { day: Save.dayKey(), bossrushTries: 0, goldrushTries: 0, bossrushBonus: 0, goldrushBonus: 0, bossrushBest: 0, goldrushBest: 0, bossrushCleared: false };
    }
    d.modes.bossrushBonus = (d.modes.bossrushBonus || 0) + tickets;
  }
  return { coins, gems, tickets };
}

export function claimCamp(save, now, mult) {
  const ts = typeof now === 'number' && Number.isFinite(now) ? now : Date.now();
  const p = campPending(save, ts);
  if (p.coins <= 0 && p.gems <= 0 && p.chests <= 0) return { ok: false, reason: 'empty' };
  const k = mult && mult > 1 ? mult : 1;
  const chestBonus = p.chests > 0 ? openChests(save, p.chests, p.stats.chestMult, save.data.bestWave || 1) : { coins: 0, gems: 0, tickets: 0 };
  const coins = Math.round(p.coins * k) + chestBonus.coins;
  const gems = p.gems + chestBonus.gems;
  if (coins > 0) save.addCoins(coins);
  if (gems > 0) save.addGems(gems);
  save.data.camp.lastClaim = ts;
  save.mark();
  save.save();
  return { ok: true, coins, gems, chests: p.chests, tickets: chestBonus.tickets, doubled: k > 1 };
}

// 快速巡逻：立刻获得 2 小时挂机收益（每天 1 次免费，之后可用广告或 15 钻）
export function quickPatrol(save, source, now) {
  const ts = typeof now === 'number' && Number.isFinite(now) ? now : Date.now();
  const c = ensureCamp(save, ts);
  const st = campStats(save.data);
  if (source === 'free') {
    if ((c.quickUsed || 0) >= 1) return { ok: false, reason: 'no-free' };
    c.quickUsed = (c.quickUsed || 0) + 1;
  } else if (source === 'ad') {
    if ((c.quickAdUsed || 0) >= CAMP_QUICK_AD_LIMIT) return { ok: false, reason: 'no-ad' };
    c.quickAdUsed = (c.quickAdUsed || 0) + 1;
  } else if (source === 'gem') {
    if (save.data.gems < CAMP_QUICK_GEM_COST) return { ok: false, reason: 'no-gems', cost: CAMP_QUICK_GEM_COST };
    save.addGems(-CAMP_QUICK_GEM_COST);
  } else {
    return { ok: false, reason: 'bad-source' };
  }
  const mins = CAMP_QUICK_HOURS * 60;
  const coins = Math.round(mins * st.coinsPerMin);
  const gems = Math.floor(mins / st.gemMinutes + 1e-9);
  if (coins > 0) save.addCoins(coins);
  if (gems > 0) save.addGems(gems);
  save.mark();
  save.save();
  return { ok: true, coins, gems };
}

export function upgradeCamp(save, id, now) {
  const b = CAMP_BUILDING_BY_ID[id];
  if (!b) return { ok: false, reason: 'no-building' };
  const c = ensureCamp(save, now);
  const lv = c[id] || 0;
  if (lv >= b.max) return { ok: false, reason: 'maxed' };
  const cost = campCost(id, lv);
  if (save.data.coins < cost) return { ok: false, reason: 'poor', cost };
  save.addCoins(-cost);
  c[id] = lv + 1;
  save.mark();
  save.save();
  return { ok: true, level: c[id] };
}
