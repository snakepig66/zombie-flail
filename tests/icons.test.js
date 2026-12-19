// 技能图标贴图的测试：有贴图时画贴图，没有贴图时退回程序化画法，两种情况都不能报错。

import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { drawIcon, drawRelicIcon, setIconAssets, hasIconTexture } from '../src/ui/icons.js';
import { SWING_RELICS, SWING_BOSS_RELICS } from '../src/game/data.js';

// 原有 14 个带 PNG 贴图的技能图标（升级强化 8 种 + 僵尸王强化 6 种），以及新增 4 个纯程序化元素强化图标
const TEXTURED_SKILL_IDS = SWING_RELICS.filter(r => !['arc', 'frost', 'fire', 'leech'].includes(r.id)).map(r => r.id).concat(SWING_BOSS_RELICS.map(r => r.id));
const PROCEDURAL_SKILL_IDS = ['arc', 'frost', 'fire', 'leech'];
const SKILL_IDS = [...TEXTURED_SKILL_IDS, ...PROCEDURAL_SKILL_IDS];

// 只记录、不绘制的画布：任何方法都能调，数值参数必须是有限数字，非有限的数字直接报错。
// drawImage 的每次调用连同参数记进 ctx.calls；其余方法只记调用次数（ctx.counts），
// 用来区分「画了贴图」和「走了程序化画法」。被赋值过的属性记在 ctx.assigned 里。
function makeCtx() {
  const target = { calls: [], counts: {}, assigned: {} };
  const grad = {
    addColorStop(off, color) {
      if (!(off >= 0 && off <= 1)) throw new Error('addColorStop 的位置超出 0~1：' + off);
      if (typeof color !== 'string') throw new Error('addColorStop 的颜色不是字符串：' + color);
    },
  };
  const check = (key, args) => {
    args.forEach(a => {
      if (typeof a === 'number' && !Number.isFinite(a)) throw new Error(key + ' 收到了非有限的数字：' + a);
    });
  };
  return new Proxy(target, {
    get(obj, key) {
      if (key in obj) return obj[key];
      if (key === 'measureText') return s => { if (typeof s !== 'string') throw new Error('measureText 收到的文字不是字符串'); return { width: String(s).length * 10 }; };
      if (key === 'createLinearGradient' || key === 'createRadialGradient') return (...args) => { check(key, args); return grad; };
      if (key === 'drawImage') return (...args) => { check(key, args); obj.calls.push(args); };
      if (key === 'canvas') return null;
      return (...args) => { check(key, args); obj.counts[key] = (obj.counts[key] || 0) + 1; };
    },
    set(obj, key, value) {
      if (value === undefined) throw new Error('ctx.' + String(key) + ' 被设成了 undefined');
      if ((key === 'fillStyle' || key === 'strokeStyle') && typeof value === 'string' && /NaN|undefined/.test(value)) throw new Error('ctx.' + key + ' 的颜色里带着 NaN：' + value);
      obj.assigned[key] = value;
      obj[key] = value;
      return true;
    },
  });
}

// 假的图片素材：images 里有的键返回那张假图（只要有 width / height），其余一律返回 null
function makeAssets(images) {
  const asked = [];
  return {
    asked,
    get(key) {
      asked.push(key);
      return Object.prototype.hasOwnProperty.call(images, key) ? images[key] : null;
    },
  };
}

// 每个测试结束都把素材清掉，免得模块里的状态带到下一个测试
afterEach(() => { setIconAssets(null); });

test('假画布会对非有限的数字报错', () => {
  const ctx = makeCtx();
  assert.throws(() => ctx.drawImage({}, NaN, 0, 10, 10), /非有限/);
  assert.throws(() => ctx.arc(0, 0, Infinity, 0, 1), /非有限/);
  assert.equal(ctx.calls.length, 0);
});

test('有贴图时 drawIcon 画贴图，程序化画法一行都不走', () => {
  const ctx = makeCtx();
  const img = { width: 128, height: 128 };
  setIconAssets(makeAssets({ icon_wind: img }));
  drawIcon(ctx, 'wind', 100, 50, 20, '#ffcc00');
  assert.equal(ctx.calls.length, 1, '应当只画一张贴图');
  const [drawn, x, y, w, h] = ctx.calls[0];
  assert.equal(drawn, img);
  // 中心对准 (100, 50)，最长边 2.4 × 20 = 48
  assert.deepEqual([x, y, w, h], [100 - 24, 50 - 24, 48, 48]);
  assert.equal(ctx.counts.fill, undefined, '有贴图时不应再填充路径');
  assert.equal(ctx.counts.stroke, undefined, '有贴图时不应再描边路径');
});

test('贴图保持宽高比，中心对准给定的位置', () => {
  const ctx = makeCtx();
  setIconAssets(makeAssets({ icon_giant: { width: 256, height: 128 } }));
  drawIcon(ctx, 'giant', 40, 60, 10, '#ffcc00');
  const [, x, y, w, h] = ctx.calls[0];
  assert.equal(Math.max(w, h), 24, '最长边约为 2.4 × s');
  assert.equal(w / h, 2, '宽高比不能变');
  assert.equal(x + w / 2, 40);
  assert.equal(y + h / 2, 60);
});

test('14 个原有技能图标都有贴图时画贴图，4 个新元素强化图标可走程序化画法', () => {
  assert.equal(TEXTURED_SKILL_IDS.length, 14);
  const images = {};
  for (const id of TEXTURED_SKILL_IDS) images['icon_' + id] = { width: 128, height: 120 };
  const assets = makeAssets(images);
  setIconAssets(assets);
  for (const id of TEXTURED_SKILL_IDS) {
    const ctx = makeCtx();
    drawRelicIcon(ctx, id, 30, 40, 12, '#58b7ff');
    assert.equal(ctx.calls.length, 1, id + ' 应当画一张贴图');
    assert.equal(ctx.calls[0][0], images['icon_' + id], id + ' 画的应当是它自己的贴图');
    const [, x, y, w, h] = ctx.calls[0];
    assert.ok(Math.abs(Math.max(w, h) - 28.8) < 1e-9, id + ' 的最长边约为 2.4 × s');
    assert.ok(Math.abs(x + w / 2 - 30) < 1e-9 && Math.abs(y + h / 2 - 40) < 1e-9, id + ' 的中心应当对准 (30, 40)');
    assert.equal(ctx.counts.fill, undefined, id + ' 不应再走程序化画法');
    assert.ok(assets.asked.includes('icon_' + id), '应当按 icon_ + id 的键名取图');
  }
  for (const id of PROCEDURAL_SKILL_IDS) {
    const ctx = makeCtx();
    drawRelicIcon(ctx, id, 30, 40, 12, '#6effb8');
    assert.equal(ctx.calls.length, 0, id + ' 没有 PNG 贴图时应当走程序化画法');
    assert.ok((ctx.counts.fill || 0) + (ctx.counts.stroke || 0) > 0, id + ' 应当绘制矢量路径');
  }
});

test('有贴图时不上色：稀有度颜色和图标颜色都不参与', () => {
  const ctx = makeCtx();
  setIconAssets(makeAssets({ icon_boss_power: { width: 128, height: 128 } }));
  drawRelicIcon(ctx, 'boss_power', 50, 50, 20, '#ffb03a');
  assert.equal(ctx.calls.length, 1);
  assert.equal(ctx.assigned.fillStyle, undefined, '贴图自带颜色，不应当改填充色');
  assert.equal(ctx.assigned.strokeStyle, undefined, '贴图自带颜色，不应当改描边色');
});

test('贴图跟着调用方当前的变换走，自己不平移', () => {
  const ctx = makeCtx();
  setIconAssets(makeAssets({ icon_sharp: { width: 128, height: 128 } }));
  ctx.save();
  ctx.translate(200, 300);
  drawRelicIcon(ctx, 'sharp', 10, 20, 10, '#b9b3a6');
  ctx.restore();
  assert.equal(ctx.calls.length, 1);
  const [, x, y, w, h] = ctx.calls[0];
  // 坐标是当前变换下的局部坐标：2.4 × 10 = 24，中心在 (10, 20)
  assert.deepEqual([x, y, w, h], [10 - 12, 20 - 12, 24, 24]);
  assert.equal(ctx.counts.save, 1, '只有调用方自己的那一次 save');
  assert.equal(ctx.counts.restore, 1, '只有调用方自己的那一次 restore');
});

test('没有贴图时退回程序化画法，不报错', () => {
  const ctx = makeCtx();
  setIconAssets(makeAssets({}));
  for (const id of SKILL_IDS) {
    drawRelicIcon(ctx, id, 30, 40, 12, '#58b7ff');
    drawIcon(ctx, id, 30, 40, 12, '#58b7ff');
  }
  assert.equal(ctx.calls.length, 0, '没有贴图时不应调用 drawImage');
  assert.ok(ctx.counts.fill > 0, '应当走程序化画法');
  assert.ok(ctx.counts.stroke > 0, '应当走程序化画法');
});

test('没接上素材时和原来一样走程序化画法', () => {
  const ctx = makeCtx();
  setIconAssets(null);
  assert.equal(hasIconTexture('heavy'), false);
  drawRelicIcon(ctx, 'heavy', 10, 10, 8, '#ffb03a');
  drawIcon(ctx, 'heavy', 10, 10, 8, '#ffb03a');
  assert.equal(ctx.calls.length, 0);
  assert.ok(ctx.counts.fill > 0);
});

test('别的图标不受影响：有技能贴图时金币、爱心照样画路径', () => {
  const ctx = makeCtx();
  const images = {};
  for (const id of SKILL_IDS) images['icon_' + id] = { width: 128, height: 128 };
  setIconAssets(makeAssets(images));
  drawIcon(ctx, 'coin', 10, 10, 8);
  drawIcon(ctx, 'heart', 10, 10, 8, '#e0453c');
  drawRelicIcon(ctx, 'volley', 10, 10, 8, '#58b7ff');
  assert.equal(ctx.calls.length, 0);
  assert.ok(ctx.counts.fill > 0);
});

test('尺寸不合法的图当作没有贴图', () => {
  const ctx = makeCtx();
  setIconAssets(makeAssets({
    icon_wind: { width: 0, height: 128 },
    icon_giant: { width: NaN, height: 128 },
    icon_sharp: { width: 128 },
    icon_scope: { width: 128, height: -1 },
    icon_heavy: { width: Infinity, height: 128 },
  }));
  for (const id of ['wind', 'giant', 'sharp', 'scope', 'heavy']) {
    assert.equal(hasIconTexture(id), false, id + ' 的图尺寸不合法');
    drawRelicIcon(ctx, id, 30, 40, 12, '#58b7ff');
  }
  assert.equal(ctx.calls.length, 0);
  assert.ok(ctx.counts.fill > 0);
});

test('素材读取出错时退回程序化画法，不抛错', () => {
  const ctx = makeCtx();
  setIconAssets({ get() { throw new Error('假装读取失败'); } });
  assert.doesNotThrow(() => drawRelicIcon(ctx, 'chain', 30, 40, 12, '#58b7ff'));
  assert.equal(ctx.calls.length, 0);
  assert.ok(ctx.counts.fill > 0);
});

test('s 不是正数时不画贴图，交给程序化画法', () => {
  const ctx = makeCtx();
  setIconAssets(makeAssets({ icon_heavy: { width: 128, height: 128 } }));
  drawRelicIcon(ctx, 'heavy', 30, 40, 0, '#58b7ff');
  drawRelicIcon(ctx, 'heavy', 30, 40, -5, '#58b7ff');
  assert.equal(ctx.calls.length, 0);
  assert.ok(ctx.counts.fill > 0);
});

test('hasIconTexture 跟着素材的加载情况走', () => {
  setIconAssets(null);
  assert.equal(hasIconTexture('wind'), false);
  setIconAssets(makeAssets({ icon_wind: { width: 128, height: 128 } }));
  assert.equal(hasIconTexture('wind'), true);
  assert.equal(hasIconTexture('giant'), false);
});
