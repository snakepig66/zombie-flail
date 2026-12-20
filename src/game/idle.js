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
export const CAMP_AIRDROP_CD = 7200;       // 每 2 小时刷新一次荒原空投/哥布林小偷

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
  if (typeof c.lastAirdrop !== 'number' || !Number.isFinite(c.lastAirdrop) || c.lastAirdrop < 0) c.lastAirdrop = 0;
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
  const ownedBalls = Array.isArray(data && data.balls) ? data.balls.length : 1;
  let totalStars = 0;
  if (data && data.ballStars && typeof data.ballStars === 'object' && Array.isArray(data.balls)) {
    for (const id of data.balls) totalStars += Math.max(0, Math.min(5, Math.floor(data.ballStars[id] || 0)));
  }
  const garrisonMult = 1 + 0.06 * Math.max(0, ownedBalls - 1) + 0.03 * totalStars;
  // 基础金币/分钟：保底 2 + 历史波次 * 0.45，乘以哨塔、驻守加成与财运天赋
  const coinsPerMin = (2 + Math.min(35, bestW) * 0.45) * (1 + 0.20 * tower) * garrisonMult * (1 + 0.08 * goldTp + 0.10 * discTp);
  const maxHours = CAMP_BASE_HOURS + forge;
  const gemMinutes = CAMP_GEM_BASE_MIN / (1 + 0.12 * forge);
  const chestMinutes = CAMP_CHEST_BASE_MIN / (1 + 0.10 * depot);
  const chestMult = 1 + 0.15 * depot;
  return {
    tower, forge, depot,
    ownedBalls,
    totalStars,
    garrisonMult,
    garrisonBonusPct: Math.round((garrisonMult - 1) * 100),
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
  const bestW = Math.max(1, (save.data && save.data.bestWave) || 1);
  const estOre = chests > 0 ? chests * Math.round((4 + Math.floor(bestW / 5)) * st.chestMult * st.garrisonMult) : 0;
  const airdrop = campAirdropState(save, ts);
  return {
    seconds: sec,
    maxSeconds: st.maxSeconds,
    full: sec >= st.maxSeconds - 1,
    coins,
    gems,
    chests,
    estOre,
    nextGemIn,
    nextChestIn,
    ready: sec >= 300 || gems > 0 || chests > 0 || airdrop.ready,
    airdropReady: airdrop.ready,
    stats: st,
    quickFreeLeft: Math.max(0, 1 - (c.quickUsed || 0)),
    quickAdLeft: Math.max(0, CAMP_QUICK_AD_LIMIT - (c.quickAdUsed || 0)),
  };
}

// 荒原空投/哥布林小偷状态：每 2 小时刷新一次（首次可立刻领取）
export function campAirdropState(save, now) {
  const ts = typeof now === 'number' && Number.isFinite(now) ? now : Date.now();
  const c = ensureCamp(save, ts);
  const last = c.lastAirdrop || 0;
  const leftSec = last <= 0 ? 0 : Math.max(0, Math.ceil(CAMP_AIRDROP_CD - (ts - last) / 1000));
  return { ready: leftSec <= 0, leftSec };
}

function addCampActivity(save, pts, now) {
  const d = save.data;
  const today = Save.dayKey(now);
  if (!d.activity || typeof d.activity !== 'object') d.activity = { day: today, pts: 0, claimed: [] };
  if (d.activity.day !== today) { d.activity.day = today; d.activity.pts = 0; d.activity.claimed = []; }
  d.activity.pts = Math.min(100, (d.activity.pts || 0) + pts);
}

export function claimCampAirdrop(save, now, mult) {
  const ts = typeof now === 'number' && Number.isFinite(now) ? now : Date.now();
  const st = campAirdropState(save, ts);
  if (!st.ready) return { ok: false, reason: 'cooldown', leftSec: st.leftSec };
  const cs = campStats(save.data);
  const k = mult && mult > 1 ? mult : 1;
  const bestW = Math.max(1, save.data.bestWave || 1);
  const coins = Math.round((80 + Math.min(25, bestW) * 12) * cs.garrisonMult * k);
  const ore = Math.max(3, Math.round((3 + Math.floor(bestW / 6)) * cs.garrisonMult * k));
  save.addCoins(coins);
  if (save.addOre) save.addOre(ore);
  else save.data.ore = (save.data.ore || 0) + ore;
  save.data.camp.lastAirdrop = ts;
  if (!save.data.stats) save.data.stats = {};
  save.data.stats.airdrops = (save.data.stats.airdrops || 0) + 1;
  if (save.data.questsOrder && save.data.questsOrder.indexOf('q_airdrop') >= 0 && (!save.data.questsClaimed || save.data.questsClaimed.indexOf('q_airdrop') < 0)) {
    if (!save.data.quests) save.data.quests = {};
    save.data.quests.q_airdrop = (save.data.quests.q_airdrop || 0) + 1;
  }
  addCampActivity(save, 10, ts);
  save.mark();
  save.save();
  return { ok: true, coins, ore, doubled: k > 1 };
}

// 开宝箱：固定给大量金币 + 钻石 + 锻造矿石，并送「首领讨伐」挑战券
function openChests(save, count, chestMult, bestWave, garrisonMult) {
  let coins = 0, gems = 0, ore = 0, tickets = 0;
  const gm = garrisonMult || 1;
  for (let i = 0; i < count; i++) {
    coins += Math.round((90 + Math.min(30, bestWave) * 14) * chestMult);
    gems += Math.round((3 + Math.floor(bestWave / 8)) * (chestMult >= 1.6 ? 1.4 : 1));
    ore += Math.round((4 + Math.floor(bestWave / 5)) * chestMult * gm);
    if (i === 0 || (i % 2 === 1)) tickets += 1;
  }
  if (tickets > 0) {
    const d = save.data;
    if (!d.modes || typeof d.modes !== 'object') {
      d.modes = { day: Save.dayKey(), bossrushTries: 0, goldrushTries: 0, bossrushBonus: 0, goldrushBonus: 0, bossrushBest: 0, goldrushBest: 0, bossrushCleared: false };
    }
    d.modes.bossrushBonus = (d.modes.bossrushBonus || 0) + tickets;
  }
  return { coins, gems, ore, tickets };
}

export function claimCamp(save, now, mult) {
  const ts = typeof now === 'number' && Number.isFinite(now) ? now : Date.now();
  const p = campPending(save, ts);
  if (p.coins <= 0 && p.gems <= 0 && p.chests <= 0) return { ok: false, reason: 'empty' };
  const k = mult && mult > 1 ? mult : 1;
  const chestBonus = p.chests > 0 ? openChests(save, p.chests, p.stats.chestMult, save.data.bestWave || 1, p.stats.garrisonMult) : { coins: 0, gems: 0, ore: 0, tickets: 0 };
  const coins = Math.round(p.coins * k) + chestBonus.coins;
  const gems = p.gems + chestBonus.gems;
  const ore = chestBonus.ore;
  if (coins > 0) save.addCoins(coins);
  if (gems > 0) save.addGems(gems);
  if (ore > 0) {
    if (save.addOre) save.addOre(ore);
    else save.data.ore = (save.data.ore || 0) + ore;
  }
  save.data.camp.lastClaim = ts;
  addCampActivity(save, 15, ts);
  save.mark();
  save.save();
  return { ok: true, coins, gems, ore, chests: p.chests, tickets: chestBonus.tickets, doubled: k > 1 };
}

// 快速巡逻：立刻获得 2 小时挂机收益与锻造矿石（每天 1 次免费，之后可用广告或 15 钻）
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
  const ore = Math.max(2, Math.round(2 * st.garrisonMult));
  if (coins > 0) save.addCoins(coins);
  if (gems > 0) save.addGems(gems);
  if (save.addOre) save.addOre(ore);
  else save.data.ore = (save.data.ore || 0) + ore;
  save.mark();
  save.save();
  return { ok: true, coins, gems, ore };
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
