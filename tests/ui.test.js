// 升级自选界面的测试：四项四档稀有度都能画、「双锤」能画、少于四项能画、
// 传奇卡比普通卡多出一大截绘制调用、点击判定和画出来的卡片位置一致。

import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { drawChoices, drawResult, drawRevive, drawPause } from '../src/scenes/playOverlays.js';
import { choiceRects, hitChoice, attrMaxScroll, attrBand, overlayRects, playScale } from '../src/scenes/playLayout.js';
import { SWING_RELIC_BY_ID, SWING_TWIN, RARITY, RARITY_KEYS } from '../src/game/data.js';
import { setIconAssets } from '../src/ui/icons.js';
import { C } from '../src/ui/theme.js';

// 只记录、不绘制的画布：任何方法都能调，数值参数必须是有限数字，非有限的数字直接报错。
// 每次调用连同参数记进 ctx.calls（用来查画在哪、画了什么字），其余方法只记调用次数（ctx.counts）；
// 被赋值过的属性记在 ctx.assigned 里。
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
      if (key === 'canvas') return null;
      return (...args) => { check(key, args); obj.counts[key] = (obj.counts[key] || 0) + 1; obj.calls.push({ name: key, args }); };
    },
    set(obj, key, value) {
      if (value === undefined) throw new Error('ctx.' + String(key) + ' 被设成了 undefined');
      if (typeof value === 'number' && !Number.isFinite(value)) throw new Error('ctx.' + String(key) + ' 被设成了非有限的数字：' + value);
      if ((key === 'fillStyle' || key === 'strokeStyle' || key === 'shadowColor') && typeof value === 'string' && /NaN|undefined/.test(value)) throw new Error('ctx.' + key + ' 的颜色里带着 NaN：' + value);
      obj.assigned[key] = value;
      obj[key] = value;
      return true;
    },
  });
}

// 假的图片素材：images 里有的键返回那张假图（只要有 width / height），其余一律返回 null
function makeAssets(images) {
  return { get(key) { return Object.prototype.hasOwnProperty.call(images, key) ? images[key] : null; } };
}

// 每个测试结束都把素材清掉，免得模块里的状态带到下一个测试
afterEach(() => { setIconAssets(null); });

// 假的升级界面：app 给出屏幕尺寸与安全区，battle 给出选项、等级和已拿的层数
function makeScene(w, h, choices, opts) {
  const o = opts || {};
  const app = { w, h, dpr: 2, safeTop: o.safeTop || 0, safeBottom: o.safeBottom || 0, capsuleRight: 0, platform: { hasRewardedAd: () => !!o.rewarded } };
  const battle = {
    state: 'levelup',
    level: o.level == null ? 3 : o.level,
    pending: o.pending == null ? 1 : o.pending,
    choices,
    lv: id => (o.levels && o.levels[id]) || 0,
  };
  // game 指向同一份规则实例：升级界面的布局和点击判定都靠它来认出「这是升级界面」
  return { app, battle, game: battle, t: o.t == null ? 1.3 : o.t, press: o.press || null, attrScroll: 0 };
}

// 四项四档稀有度各占一格
const FOUR = [
  { id: 'wind', rarity: 'common' },
  { id: 'sharp', rarity: 'rare' },
  { id: 'chain', rarity: 'epic' },
  { id: 'giant', rarity: 'legendary' },
];

// 真正往画布上落笔的调用：填充、描边、文字、贴图
const PAINT = ['fill', 'stroke', 'fillRect', 'strokeRect', 'fillText', 'strokeText', 'drawImage'];
function paintCount(ctx) {
  return PAINT.reduce((n, k) => n + (ctx.counts[k] || 0), 0);
}

// 画在某个位置上的全部文字
function textsAt(ctx) {
  return ctx.calls.filter(c => c.name === 'fillText').map(c => c.args[0]);
}

// 落在某张卡片矩形里的文字：用来确认「这张卡确实画在了点击判定用的那个矩形里」
function textsIn(ctx, r) {
  return ctx.calls
    .filter(c => c.name === 'fillText' && c.args[1] >= r.x && c.args[1] <= r.x + r.w && c.args[2] >= r.y && c.args[2] <= r.y + r.h)
    .map(c => c.args[0]);
}

// 说明文字可能折成几行，断行处的空格会被去掉：比对前先把空白都挤掉
function squash(text) {
  return (Array.isArray(text) ? text.join('') : String(text)).replace(/\s+/g, '');
}

test('假画布会对非有限的数字报错', () => {
  const ctx = makeCtx();
  assert.throws(() => ctx.arc(0, 0, NaN, 0, 1), /非有限/);
  assert.throws(() => ctx.fillRect(0, 0, Infinity, 1), /非有限/);
  assert.throws(() => { ctx.shadowBlur = NaN; }, /非有限/);
});

test('四项四档稀有度都能画，不抛错', () => {
  const scene = makeScene(390, 844, FOUR);
  const ctx = makeCtx();
  assert.doesNotThrow(() => drawChoices(ctx, scene));
  assert.ok(paintCount(ctx) > 0, '应当有绘制调用');
  assert.equal(ctx.counts.drawImage || 0, 0, '没有接素材时图标走程序化画法');
  const rects = choiceRects(scene);
  assert.equal(rects.length, 4);
  rects.forEach((r, i) => {
    const texts = textsIn(ctx, r);
    const def = SWING_RELIC_BY_ID[FOUR[i].id];
    // 这次选择会到达的等级：稀有度倍率决定一次抵几级
    const next = Math.min(def.max, (RARITY[FOUR[i].rarity] || { mult: 1 }).mult);
    assert.ok(texts.includes(def.name), r.id + ' 的名称应当画在它的矩形里');
    assert.ok(texts.includes(C.rarityName[FOUR[i].rarity]), r.id + ' 的稀有度标签应当画在它的矩形里');
    assert.ok(texts.some(t => /Lv\.|满级/.test(t)), r.id + ' 应当写出等级');
    assert.ok(squash(texts).includes(squash(def.desc.replace('{v}', def.per * next))), r.id + ' 的说明应当画全');
  });
});

test('稀有度越高，卡片越花哨：传奇的绘制调用明显多于普通', () => {
  // 同一项强化换四档稀有度，图标的开销完全一样，差出来的都是卡片自己的装饰
  const counts = {};
  for (const rarity of RARITY_KEYS) {
    const ctx = makeCtx();
    drawChoices(ctx, makeScene(390, 844, [{ id: 'wind', rarity }]));
    counts[rarity] = paintCount(ctx);
  }
  assert.ok(counts.common < counts.rare, '稀有要比普通多：' + JSON.stringify(counts));
  assert.ok(counts.rare < counts.epic, '史诗要比稀有多：' + JSON.stringify(counts));
  assert.ok(counts.epic < counts.legendary, '传奇要比史诗多：' + JSON.stringify(counts));
  assert.ok(counts.legendary >= counts.common * 1.5, '传奇至少是普通的一倍半：' + JSON.stringify(counts));
});

test('「双锤」能画：标题、说明、等级位置都按特殊选项来，外观走传奇档', () => {
  const scene = makeScene(390, 844, [{ id: 'wind', rarity: 'common' }, { id: SWING_TWIN.id, rarity: 'legendary' }]);
  const ctx = makeCtx();
  assert.doesNotThrow(() => drawChoices(ctx, scene));
  const texts = textsIn(ctx, choiceRects(scene)[1]);
  assert.ok(texts.includes(SWING_TWIN.name), '标题应当是「双锤」');
  assert.ok(squash(texts).includes(squash([SWING_TWIN.desc])), '说明应当用 SWING_TWIN.desc');
  assert.ok(texts.includes('新武器'), '没有等级，等级位置写「新武器」');
  assert.ok(!texts.some(t => /Lv\./.test(t)), '双锤不该写出等级');
  // 外观按传奇档：和同一张卡换成普通档相比，绘制调用一样多出传奇那一截
  const plain = makeCtx();
  drawChoices(plain, makeScene(390, 844, [{ id: SWING_TWIN.id, rarity: 'common' }]));
  assert.ok(paintCount(ctx) > paintCount(plain) * 1.5);
});

test('「双锤」有贴图时画贴图，没有贴图时退回程序化画法', () => {
  let ctx = makeCtx();
  drawChoices(ctx, makeScene(390, 844, [{ id: SWING_TWIN.id, rarity: 'legendary' }]));
  assert.equal(ctx.counts.drawImage || 0, 0, '没有贴图时不应调用 drawImage');
  assert.ok(ctx.counts.fill > 0 && ctx.counts.stroke > 0, '应当走程序化画法');

  const img = { width: 128, height: 128 };
  setIconAssets(makeAssets({ icon_twin: img }));
  ctx = makeCtx();
  drawChoices(ctx, makeScene(390, 844, [{ id: SWING_TWIN.id, rarity: 'legendary' }]));
  assert.equal(ctx.counts.drawImage, 1, '应当只画一张贴图');
  assert.equal(ctx.calls.find(c => c.name === 'drawImage').args[0], img);
});

test('少于四项时照常排：三项、两项、一项都能画', () => {
  const ids = ['wind', 'sharp', 'chain'];
  for (const n of [3, 2, 1]) {
    const choices = ids.slice(0, n).map((id, i) => ({ id, rarity: RARITY_KEYS[i] }));
    const scene = makeScene(390, 844, choices);
    const ctx = makeCtx();
    assert.doesNotThrow(() => drawChoices(ctx, scene), n + ' 项时不应抛错');
    const rects = choiceRects(scene);
    assert.equal(rects.length, n);
    rects.forEach((r, i) => {
      assert.ok(textsIn(ctx, r).includes(SWING_RELIC_BY_ID[choices[i].id].name), n + ' 项时第 ' + i + ' 张应当画在它的矩形里');
    });
    assert.equal(attrMaxScroll(scene), 0, n + ' 项时不应需要滚动');
  }
});

test('点击判定和卡片矩形一致', () => {
  const scene = makeScene(390, 844, FOUR);
  const rects = choiceRects(scene);
  rects.forEach(r => {
    assert.equal(hitChoice(scene, r.x + r.w / 2, r.y + r.h / 2), r.id, '卡片正中');
    assert.equal(hitChoice(scene, r.x + 1, r.y + 1), r.id, '左上角');
    assert.equal(hitChoice(scene, r.x + r.w - 1, r.y + r.h - 1), r.id, '右下角');
    assert.equal(hitChoice(scene, r.x - 2, r.y + r.h / 2), null, '左边缘外面两像素不算点中');
    assert.equal(hitChoice(scene, r.x + r.w + 2, r.y + r.h / 2), null, '右边缘外面两像素不算点中');
    assert.equal(hitChoice(scene, r.x + r.w / 2, r.y - 2), null, '上边缘外面两像素不算点中');
    assert.equal(hitChoice(scene, r.x + r.w / 2, r.y + r.h + 2), null, '下边缘外面两像素不算点中');
  });
  // 画出来的卡片也在同一个矩形里：每张卡的文字都落在自己的矩形内
  const ctx = makeCtx();
  drawChoices(ctx, scene);
  rects.forEach((r, i) => {
    const texts = textsIn(ctx, r);
    assert.ok(texts.includes(SWING_RELIC_BY_ID[FOUR[i].id].name));
  });
  // 标题和副标题不在任何卡片里
  assert.ok(textsAt(ctx).includes('升级！选一项强化'));
});

test('小屏到大屏四项都排得下、居中、不需要滚动', () => {
  for (const [w, h] of [[320, 568], [390, 844], [430, 932]]) {
    const scene = makeScene(w, h, FOUR);
    const rects = choiceRects(scene);
    const band = attrBand(scene);
    const tag = w + '×' + h;
    assert.equal(rects.length, 4, tag);
    assert.equal(attrMaxScroll(scene), 0, tag + ' 四项时不应需要滚动');
    rects.forEach(r => {
      assert.ok(r.y >= band.top && r.y + r.h <= band.bottom, tag + ' 卡片应当在标题下面、提示上面');
    });
    // 两列两行
    assert.equal(rects[0].x, rects[2].x, tag + ' 左列对齐');
    assert.equal(rects[1].x, rects[3].x, tag + ' 右列对齐');
    assert.equal(rects[0].y, rects[1].y, tag + ' 第一行对齐');
    assert.equal(rects[2].y, rects[3].y, tag + ' 第二行对齐');
    assert.ok(rects[2].y > rects[0].y + rects[0].h, tag + ' 两行之间留有空隙');
    assert.ok(rects[1].x > rects[0].x + rects[0].w, tag + ' 两列之间留有空隙');
    // 左右、上下都居中
    assert.ok(Math.abs(rects[0].x - (w - rects[3].x - rects[3].w)) < 0.01, tag + ' 左右居中');
    const mid = (rects[0].y + rects[3].y + rects[3].h) / 2;
    assert.ok(Math.abs(mid - (band.top + band.bottom) / 2) < 0.01, tag + ' 上下居中');
  }
});

test('有刘海和底部安全区时四项仍然排得下', () => {
  const scene = makeScene(390, 844, FOUR, { safeTop: 47, safeBottom: 34 });
  const band = attrBand(scene);
  choiceRects(scene).forEach(r => {
    assert.ok(r.y >= band.top && r.y + r.h <= band.bottom);
  });
  assert.equal(attrMaxScroll(scene), 0);
});

test('选项变多时仍然可以上下滑动', () => {
  const ids = Object.keys(SWING_RELIC_BY_ID);
  const choices = ids.map(id => ({ id, rarity: 'common' }));
  const scene = makeScene(320, 568, choices);
  const max = attrMaxScroll(scene);
  assert.ok(max > 0, '八项在小屏上应当超出可用高度');
  const ctx = makeCtx();
  drawChoices(ctx, scene);
  assert.ok(textsAt(ctx).includes('上下滑动查看更多'), '应当提示可以滑动');
  // 滚动之后卡片跟着上移，但点击判定跟着矩形走
  scene.attrScroll = max;
  const rects = choiceRects(scene);
  assert.equal(hitChoice(scene, rects[ids.length - 1].x + 5, rects[ids.length - 1].y + 5), ids[ids.length - 1]);
});

test('认不出来的强化 id 不会让界面崩掉', () => {
  const scene = makeScene(390, 844, [{ id: 'no_such_relic', rarity: 'epic' }, { id: 'wind', rarity: 'common' }]);
  const ctx = makeCtx();
  assert.doesNotThrow(() => drawChoices(ctx, scene));
  const rects = choiceRects(scene);
  assert.ok(textsIn(ctx, rects[1]).includes(SWING_RELIC_BY_ID.wind.name), '旁边那张照常画');
  assert.deepEqual(textsIn(ctx, rects[0]), [], '认不出来的那张不画任何文字');
});

test('宽屏与矮屏下结算/复活/暂停弹层和升级卡片都完整留在屏幕内', () => {
  const lines3 = [
    { icon: 'trophy', color: '#6fd66b', text: '新成就：初次挥锤 等 2 项' },
    { icon: 'star', color: '#ffe27a', text: '今日最好 第 8 波 · 奖励 +25' },
    { icon: 'bolt', color: '#ff9a8a', text: '挑战成功！超过了好友' },
  ];
  for (const [w, h] of [[844, 817], [844, 500]]) {
    // 四张升级卡片
    const lvlScene = makeScene(w, h, FOUR);
    const rects = choiceRects(lvlScene);
    assert.equal(rects.length, 4);
    for (const r of rects) {
      assert.ok(r.y >= 0 && r.y + r.h <= h, w + 'x' + h + ' 升级卡片不应当溢出屏幕');
    }
    assert.doesNotThrow(() => drawChoices(makeCtx(), lvlScene));

    // 三种弹层
    for (const [overlay, drawFn, rewarded] of [
      ['result', drawResult, true],
      ['revive', drawRevive, true],
      ['pause', drawPause, false],
    ]) {
      const sc = makeScene(w, h, FOUR, { rewarded });
      sc.overlay = overlay;
      sc.result = { won: false, wave: 8, kills: 99, level: 5, coins: 120, maxCombo: 18, lines: lines3 };
      const R = overlayRects(sc);
      assert.ok(R.panel.y >= 0 && R.panel.y + R.panel.h <= h + 0.01, w + 'x' + h + ' ' + overlay + ' 弹层应当完整在屏内，实际 y=' + R.panel.y + ' bottom=' + (R.panel.y + R.panel.h));
      assert.doesNotThrow(() => drawFn(makeCtx(), sc));
    }
  }
  // 标准竖屏 390×844 保持原比例（s = 390 / 375）
  const pScene = makeScene(390, 844, FOUR);
  assert.equal(playScale(pScene.app), 390 / 375);
  pScene.overlay = 'result';
  pScene.result = { won: false, wave: 1, kills: 0, level: 1, coins: 0, maxCombo: 0, lines: [] };
  const pr = overlayRects(pScene);
  assert.equal(pr.s, 390 / 375);
  // 含战报亮点条后标准竖屏面板高度为 444 * (390 / 375)
  assert.ok(Math.abs(pr.panel.h - 444 * (390 / 375)) < 0.01);
});
