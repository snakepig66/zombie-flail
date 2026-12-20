// 关卡的规则：每 5 波一关、每关换一张背景。只影响画面。

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STAGES, WAVES_PER_STAGE, stageOf } from '../src/game/stages.js';

test('关卡：每 5 波一关，前 15 波正好三关', () => {
  assert.equal(WAVES_PER_STAGE, 5);
  assert.deepEqual([1, 5, 6, 10, 11, 15].map(w => stageOf(w).no), [1, 1, 2, 2, 3, 3]);
  assert.deepEqual([1, 5, 6, 10, 11, 15].map(w => stageOf(w).first), [true, false, true, false, true, false]);
});

test('关卡：每关一张背景，前三关各不相同', () => {
  const keys = [1, 6, 11].map(w => stageOf(w).key);
  assert.equal(new Set(keys).size, 3);
  for (const k of keys) assert.ok(STAGES.some(s => s.key === k), '背景键名应当在清单里：' + k);
  assert.deepEqual([1, 6, 11].map(w => stageOf(w).name), ['荒地', '墓地', '废街']);
});

test('关卡：无尽模式从第 4 关起，四张背景轮着用', () => {
  assert.equal(stageOf(16).no, 4);
  assert.equal(stageOf(16).key, 'bg_castle');
  assert.equal(stageOf(20).no, 4);
  assert.equal(stageOf(21).no, 5);
  assert.equal(stageOf(21).key, stageOf(1).key, '第 5 关回到第 1 关的背景');
  assert.equal(stageOf(41).no, 9);
  assert.equal(stageOf(41).key, stageOf(1).key);
});

test('关卡：波次不是有效数字时按第 1 波算', () => {
  for (const bad of [undefined, null, NaN, 0, -3, '7', Infinity]) {
    assert.deepEqual(stageOf(bad), stageOf(1));
  }
  assert.equal(stageOf(7.9).no, 2, '小数波次向下取整');
});

test('关卡：stageOf 返回对应关卡机制与机制名', () => {
  assert.deepEqual([1, 6, 11, 16].map(w => stageOf(w).mechanic), ['barrels', 'tomb', 'tesla', 'pillar']);
  assert.deepEqual([1, 6, 11, 16].map(w => stageOf(w).mechanicName), ['油桶遍地', '招魂墓碑', '高压电网', '反弹石柱']);
});
