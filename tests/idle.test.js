// 营地巡逻（挂机系统）与存档迁移单元测试

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Save, migrate } from '../src/core/save.js';
import {
  CAMP_MAX_CHESTS, CAMP_QUICK_GEM_COST, CAMP_AIRDROP_CD,
  campCost, campPending, campStats, campAirdropState, claimCamp, claimCampAirdrop, quickPatrol, upgradeCamp,
} from '../src/game/idle.js';

function makePlatform() {
  const store = {};
  return {
    read(k, fallback) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : fallback; },
    write(k, v) { store[k] = JSON.parse(JSON.stringify(v)); },
  };
}

function makeSave(patch, now) {
  const p = makePlatform();
  const save = new Save(p);
  Object.assign(save.data, patch || {});
  if (!patch || !patch.camp) save.data.camp.lastClaim = now;
  return save;
}

test('旧存档迁移会补全 camp 并用 lastSeen 初始化 lastClaim', () => {
  const seen = 1700000000000;
  const d = migrate({ version: 3, lastSeen: seen, coins: 120 });
  assert.equal(d.camp.lastClaim, seen);
  assert.equal(d.camp.tower, 0);
  assert.equal(d.camp.forge, 0);
  assert.equal(d.camp.depot, 0);
});

test('campPending 正常累积金币、钻石与补给箱，并遵守 12h + 炼金炉 上限', () => {
  const t0 = new Date('2026-12-20T00:00:00Z').getTime();
  const save = makeSave({ bestWave: 10 }, t0);
  // 2 小时：1 颗钻石，0 个宝箱
  const p2 = campPending(save, t0 + 2 * 3600 * 1000);
  assert.ok(p2.coins > 0);
  assert.equal(p2.gems, 1);
  assert.equal(p2.chests, 0);
  assert.equal(p2.ready, true);
  assert.equal(p2.full, false);
  // 20 小时：超出 12h 上限，宝箱上限 3
  const p20 = campPending(save, t0 + 20 * 3600 * 1000);
  assert.equal(p20.full, true);
  assert.equal(p20.seconds, 12 * 3600);
  assert.equal(p20.gems, 6);
  assert.equal(p20.chests, CAMP_MAX_CHESTS);
});

test('claimCamp 普通/双倍领取正确发放金币、钻石、宝箱及讨伐券，并重置 lastClaim', () => {
  const t0 = new Date('2026-12-20T00:00:00Z').getTime();
  const save = makeSave({ bestWave: 16 }, t0);
  const tClaim = t0 + 12 * 3600 * 1000;
  const pending = campPending(save, tClaim);
  assert.equal(pending.chests, 3);
  const res = claimCamp(save, tClaim, 2);
  assert.equal(res.ok, true);
  assert.equal(res.doubled, true);
  assert.equal(res.chests, 3);
  assert.equal(res.tickets, 2);
  assert.ok(res.coins > pending.coins * 2);
  assert.ok(res.gems > pending.gems);
  assert.equal(save.data.coins, res.coins);
  assert.equal(save.data.gems, res.gems);
  assert.equal(save.data.modes.bossrushBonus, 2);
  assert.equal(save.data.camp.lastClaim, tClaim);
  // 立刻再领返回 empty
  assert.deepEqual(claimCamp(save, tClaim, 1), { ok: false, reason: 'empty' });
});

test('quickPatrol 支持免费 1 次、广告 2 次、钻石 15/次，跨日自动重置', () => {
  const t0 = new Date(2026, 11, 20, 10, 0, 0).getTime();
  const save = makeSave({ bestWave: 5, gems: 20 }, t0);
  const rFree = quickPatrol(save, 'free', t0);
  assert.equal(rFree.ok, true);
  assert.ok(rFree.coins > 0);
  assert.equal(rFree.gems, 1);
  assert.deepEqual(quickPatrol(save, 'free', t0), { ok: false, reason: 'no-free' });
  assert.equal(quickPatrol(save, 'ad', t0).ok, true);
  assert.equal(quickPatrol(save, 'ad', t0).ok, true);
  assert.deepEqual(quickPatrol(save, 'ad', t0), { ok: false, reason: 'no-ad' });
  assert.equal(quickPatrol(save, 'gem', t0).ok, true);
  assert.equal(save.data.gems, 20 + 4 - CAMP_QUICK_GEM_COST);
  assert.equal(quickPatrol(save, 'gem', t0).reason, 'no-gems');
  // 跨日重置免费与广告次数
  const t1 = new Date(2026, 11, 21, 9, 0, 0).getTime();
  assert.equal(quickPatrol(save, 'free', t1).ok, true);
  assert.equal(campPending(save, t1).quickAdLeft, 2);
});

test('upgradeCamp 扣除金币并提升建筑产出与上限', () => {
  const t0 = new Date('2026-12-20T00:00:00Z').getTime();
  const save = makeSave({ bestWave: 8, coins: 1000 }, t0);
  const before = campStats(save.data);
  const cTower = campCost('tower', 0);
  assert.equal(upgradeCamp(save, 'tower', t0).ok, true);
  assert.equal(upgradeCamp(save, 'forge', t0).ok, true);
  assert.equal(upgradeCamp(save, 'depot', t0).ok, true);
  const after = campStats(save.data);
  assert.ok(after.coinsPerMin > before.coinsPerMin);
  assert.equal(after.maxHours, before.maxHours + 1);
  assert.ok(after.gemMinutes < before.gemMinutes);
  assert.ok(after.chestMinutes < before.chestMinutes);
  assert.ok(after.chestMult > before.chestMult);
  assert.equal(save.data.coins, 1000 - cTower - campCost('forge', 0) - campCost('depot', 0));
  assert.equal(upgradeCamp(save, 'tower', t0).ok, true);
  assert.equal(upgradeCamp(save, 'bad_id', t0).reason, 'no-building');
});

test('营地驻守加成放大产出、开箱与快速巡逻产出矿石、定时空投冷却生效', () => {
  const t0 = new Date('2026-12-20T00:00:00Z').getTime();
  const sBase = makeSave({ bestWave: 10, balls: ['amber'], ballStars: {} }, t0);
  const sGar = makeSave({ bestWave: 10, balls: ['amber', 'jade', 'ocean'], ballStars: { amber: 2, jade: 3 } }, t0);
  const bSt = campStats(sBase.data);
  const gSt = campStats(sGar.data);
  assert.ok(gSt.garrisonMult > bSt.garrisonMult);
  assert.ok(gSt.coinsPerMin > bSt.coinsPerMin);
  assert.equal(gSt.totalStars, 5);

  const q = quickPatrol(sGar, 'free', t0);
  assert.ok(q.ore >= 2);
  const claimed = claimCamp(sGar, t0 + 12 * 3600 * 1000, 1);
  assert.ok(claimed.ore > 0);
  assert.ok((sGar.data.ore || 0) >= q.ore + claimed.ore);

  // 荒原空投首次可领，之后进入 2 小时冷却，并记入统计与每日任务
  sGar.data.questsOrder = ['q_airdrop'];
  assert.equal(campAirdropState(sGar, t0).ready, true);
  const a1 = claimCampAirdrop(sGar, t0, 1);
  assert.equal(a1.ok, true);
  assert.ok(a1.coins > 0 && a1.ore >= 3);
  assert.equal(sGar.data.stats.airdrops, 1);
  assert.equal(sGar.data.quests.q_airdrop, 1);
  assert.equal(claimCampAirdrop(sGar, t0 + 60 * 1000, 1).reason, 'cooldown');
  assert.equal(campAirdropState(sGar, t0 + CAMP_AIRDROP_CD * 1000).ready, true);
});
