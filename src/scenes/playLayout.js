// 对局画面的布局：按钮和选项的位置，以及点击判定。
// 单独放在一个文件里，是因为 swing.js、swingDraw.js、playOverlays.js 都要用到这些位置，
// 而它们之间不应该互相引用。

// 屏幕缩放系数：竖屏手机按屏宽比例，宽屏或矮屏同时受限于屏高，避免弹层和 HUD 溢出
export function playScale(app) {
  const sw = app.w / 375;
  const sh = app.h > 0 ? app.h / 660 : sw;
  return Math.min(sw, sh, 1.35);
}

// 点是否落在矩形范围内
export function inside(r, x, y) {
  return !!r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

// 暂停按钮的位置：避开右上角的胶囊按钮
export function pauseRect(scene) {
  const app = scene.app;
  const s = playScale(app);
  const size = 40 * s;
  return { x: app.w - app.capsuleRight - size - 12 * s, y: app.safeTop + 10 * s, w: size, h: size };
}

// 升级界面里属性卡片的排列：两列，高度固定。
// 每次最多四项，排成两行两列；卡片比原来高，图标、名称、说明各自占一行，四项在小屏上也放得下。
// 一屏放得下时整体居中；放不下（以后选项变多时）就排成可以上下滑动的长列表。
// scene.attrScroll 是已经向上滑过的像素数。
export const ATTR_CARD_H = 190;

export function attrRects(scene, ids) {
  const app = scene.app;
  const s = playScale(app);
  const top = app.safeTop + 58 * s;
  const bottom = app.h - app.safeBottom - 46 * s;
  const n = Math.max(1, ids.length);
  const rows = Math.ceil(n / 2);
  const gap = 10 * s;
  const w = Math.min(app.w * 0.92, 350 * s);
  const cw = (w - gap) / 2;
  const ch = ATTR_CARD_H * s;
  const x0 = (app.w - w) / 2;
  const totalH = rows * ch + gap * (rows - 1);
  const room = bottom - top;
  // 可滚动的距离：内容比可用高度多出来的部分
  const maxScroll = Math.max(0, totalH - room);
  const scroll = Math.max(0, Math.min(maxScroll, scene.attrScroll || 0));
  const y0 = totalH > room ? top - scroll : (top + bottom) / 2 - totalH / 2;
  return ids.map((id, i) => ({ id, x: x0 + (i % 2) * (cw + gap), y: y0 + Math.floor(i / 2) * (ch + gap), w: cw, h: ch }));
}

// 升级界面里卡片可以占用的区域：标题下方到底部提示上方
export function attrBand(scene) {
  const app = scene.app;
  const s = playScale(app);
  return { top: app.safeTop + 58 * s, bottom: app.h - app.safeBottom - 46 * s };
}

// 升级界面还能向上滑动多少像素。
// 固定按「还没滚动」的状态来量：卡片位置本身会随滚动上移，如果带着当前滚动值去量，
// 量出来的剩余距离会越滑越小，刚设好的滚动值又被它夹回去，列表就永远滑不动
export function attrMaxScroll(scene) {
  const saved = scene.attrScroll;
  scene.attrScroll = 0;
  let value;
  try {
    const rects = attrRects(scene, scene.battle.choices.map(c => c.id));
    value = Math.max(0, Math.max(...rects.map(r => r.y + r.h)) - attrBand(scene).bottom);
  } finally {
    scene.attrScroll = saved;
  }
  return value;
}

export function attrLayout(scene) {
  const rects = attrRects(scene, scene.battle.choices.map(c => c.id));
  return { rects, rows: Math.ceil(rects.length / 2), gap: rects.length > 1 ? rects[1].x - rects[0].x - rects[0].w : 0 };
}

// 三选一与僵尸王二选一里，每个选项的位置
export function choiceRects(scene) {
  const app = scene.app;
  const s = playScale(app);
  const b = scene.battle;
  if (b.state === 'bossChoice') {
    const gap = 12 * s;
    const w = (Math.min(app.w * 0.92, 350 * s) - gap) / 2;
    const h = 210 * s;
    const x0 = (app.w - (w * 2 + gap)) / 2;
    const y = (app.h - h) / 2 - 16 * s;
    return b.choices.map((id, i) => ({ id, x: x0 + i * (w + gap), y, w, h }));
  }
  if (scene.game) return attrRects(scene, b.choices.map(c => c.id));
  const w = Math.min(app.w * 0.92, 350 * s);
  const h = 104 * s, gap = 12 * s;
  const x = (app.w - w) / 2;
  const y0 = (app.h - (h * 3 + gap * 2)) / 2 - 20 * s;
  return b.choices.map((c, i) => ({ id: c.id, x, y: y0 + i * (h + gap), w, h }));
}

// 点中了哪个选项；没点中时返回 null。
// 升级界面的列表可以滚动：卡片被标题或底部提示遮住的那一部分露不出来，点在那里不算点中卡片
export function hitChoice(scene, x, y) {
  const scrolling = !!scene.game && scene.battle.state === 'levelup';
  const band = scrolling ? attrBand(scene) : null;
  for (const r of choiceRects(scene)) {
    if (!inside(r, x, y)) continue;
    if (band && (y < band.top || y > band.bottom)) continue;
    return r.id;
  }
  return null;
}

// 结算面板上「分享战绩」按钮的位置：做成标题右侧的一枚圆形小按钮，不占内容区
export function shareRect(scene, panelTop, sOpt) {
  const app = scene.app;
  const s = sOpt || playScale(app);
  const w = Math.min(app.w * 0.86, 340 * s);
  const size = 38 * s;
  return { x: (app.w - w) / 2 + w - 16 * s - size, y: panelTop + 21 * s, w: size, h: size };
}

// 升级界面底部「刷新强化」按钮的位置：坐在卡片区下沿与安全区之间，不压住任何卡片
export function rerollRect(scene) {
  const app = scene.app;
  const s = playScale(app);
  const w = Math.min(app.w * 0.48, 168 * s);
  const h = 34 * s;
  const clipBottom = app.h - app.safeBottom - 46 * s;
  return { x: (app.w - w) / 2, y: clipBottom + 7 * s, w, h };
}

// 手动暴走按钮：右下角圆形大招键（仅手动模式且能量攒满时亮起可点）
export function overdriveBtnRect(scene) {
  const app = scene.app;
  const s = playScale(app);
  const r = 30 * s;
  return { x: app.w - Math.max(14, app.w * 0.04) - r * 2, y: app.h - app.safeBottom - r * 2 - 22 * s, w: r * 2, h: r * 2, r };
}

// 满屏大招按钮：左下角圆形技能键（与右下角手动暴走对称，留出足够中心操作空间）
export function ultBtnRect(scene) {
  const app = scene.app;
  const s = playScale(app);
  const r = 30 * s;
  return { x: Math.max(14, app.w * 0.04), y: app.h - app.safeBottom - r * 2 - 22 * s, w: r * 2, h: r * 2, r };
}

// 非阻塞黑市契约横幅与两个选项卡片位置（贴在顶部 HUD 下方，不影响摇杆操作）
export function contractRects(scene) {
  const app = scene.app;
  const s = playScale(app);
  const g = scene.game;
  const offer = g && g.contractOffer;
  if (!offer || !offer.choices || !offer.choices.length) return null;
  if (g.shots && g.shots.some(sh => sh.boss && !sh.dead)) return null;
  const w = Math.min(app.w - 24 * s, 350 * s);
  const h = 84 * s;
  const x = (app.w - w) / 2;
  const hasPill = !!scene.modeLabel || scene.target > 0;
  const y = app.safeTop + (hasPill ? 120 : 92) * s;
  const gap = 8 * s;
  const cw = (w - 24 * s - gap) / 2;
  return {
    panel: { x, y, w, h },
    close: { x: x + w - 26 * s, y: y + 4 * s, w: 22 * s, h: 20 * s },
    cards: offer.choices.map((id, i) => ({ id, x: x + 12 * s + i * (cw + gap), y: y + 26 * s, w: cw, h: 48 * s })),
  };
}

// 暂停面板内暴走模式切换胶囊位置
export function pauseOverdriveRect(scene) {
  const R = overlayRects(scene);
  const s = R.s;
  const w = 132 * s, h = 24 * s;
  return { x: (scene.app.w - w) / 2, y: R.panel.y + 198 * s, w, h };
}

// 弹层上的按钮位置
export function overlayRects(scene) {
  const app = scene.app;
  const canDouble = scene.overlay === 'result' && !scene.doubled && app.platform.hasRewardedAd();
  const rows = scene.overlay === 'result' ? 2 + (canDouble ? 1 : 0) : 2;
  let baseH;
  if (scene.overlay === 'result') {
    // 面板高度按内容撑开：金币行下面可能有战报亮点条、成就、每日挑战、好友挑战几行，按钮数量也随广告入口变化。
    const res = scene.result;
    const nLines = res && res.lines ? res.lines.length : 0;
    const baseEnd = nLines ? 294 + nLines * 32 : 284;
    baseH = baseEnd + 20 + rows * 52 + (rows - 1) * 12 + 24;
  } else if (scene.overlay === 'pause') {
    baseH = scene.game && scene.game.stats ? 386 : 230;
  } else {
    baseH = scene.overlay === 'revive' ? 360 : 230;
  }
  const availH = Math.max(180, app.h - app.safeTop - app.safeBottom - 16);
  const s = Math.min(playScale(app), availH / baseH);
  const w = Math.min(app.w * 0.86, 340 * s);
  const bw = w - 48 * s, bh = 52 * s;
  const bx = (app.w - bw) / 2;
  const ph = baseH * s;
  const minY = app.safeTop + 8;
  const maxY = Math.max(minY, app.h - app.safeBottom - ph - 8);
  const py = Math.max(minY, Math.min(maxY, (app.h - ph) / 2));
  // 按钮从面板底部往上排
  const y0 = py + ph - 24 * s - rows * bh - (rows - 1) * 12 * s;
  const row = i => ({ x: bx, y: y0 + i * (bh + 12 * s), w: bw, h: bh });
  if (scene.overlay === 'pause') return { s, panel: { x: (app.w - w) / 2, y: py, w, h: ph }, resume: row(0), home: row(1) };
  if (scene.overlay === 'revive') return { s, panel: { x: (app.w - w) / 2, y: py, w, h: ph }, revive: row(0), giveup: row(1) };
  return { s, panel: { x: (app.w - w) / 2, y: py, w, h: ph }, again: row(0), double: canDouble ? row(1) : null, home: row(rows - 1), share: shareRect(scene, py, s) };
}

// 点中了弹层上的哪个按钮
export function hitOverlay(scene, x, y) {
  const R = overlayRects(scene);
  for (const k of ['resume', 'again', 'double', 'home', 'share', 'revive', 'giveup']) if (R[k] && inside(R[k], x, y)) return k;
  return null;
}
