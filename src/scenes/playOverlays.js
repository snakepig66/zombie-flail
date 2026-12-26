// 对局画面（三）：盖在对局上方的弹层。
// 包括升级自选、僵尸王被打倒后的二选一、暂停、结算、复活。

import { TAU } from '../core/math.js';
import { C, font } from '../ui/theme.js';
import { woodPanel, brassButton, woodButton, roundRect, clipRound, outlinedText, fitText, wrapText, drawLines, medallion, titleText, shade } from '../ui/widgets.js';
import { drawIcon, drawRelicIcon } from '../ui/icons.js';
import { SWING_RELIC_BY_ID, SWING_BOSS_RELICS, SWING_TWIN, RARITY, SYNERGIES, BALL_EFFECT_INFO, CONTRACT_BY_ID, BOSS_DEFS, synergyHint } from '../game/data.js';
import { choiceRects, overlayRects, attrMaxScroll, playScale, rerollRect, pauseOverdriveRect } from './playLayout.js';
// 把面板后面的对局压暗
function dim(ctx, scene, alpha) {
  const app = scene.app;
  ctx.fillStyle = 'rgba(3,5,18,' + alpha + ')';
  ctx.fillRect(0, 0, app.w, app.h);
}

// 带标题的玻璃面板
function panel(ctx, scene, title, rect, s) {
  woodPanel(ctx, rect.x, rect.y, rect.w, rect.h, { radius: 20, rivets: true });
  if (title) titleText(ctx, title, scene.app.w / 2, rect.y + 36 * s, 26 * s);
}

// 弹层里的一颗按钮。kind 决定样式：brass 是主按钮，wood 是次按钮，danger 是提醒用的红色按钮
function button(ctx, scene, rect, label, kind, pressed, s) {
  if (kind === 'brass') brassButton(ctx, rect.x, rect.y, rect.w, rect.h, label, pressed ? 1 : 0, { size: 18 * s });
  else if (kind === 'danger') brassButton(ctx, rect.x, rect.y, rect.w, rect.h, label, pressed ? 1 : 0, { size: 16 * s, top: '#ffb0a0', bottom: '#d9604e', side: '#7a2a1e' });
  else woodButton(ctx, rect.x, rect.y, rect.w, rect.h, label, pressed ? 1 : 0, { size: 17 * s });
}

// 一行图标加文字，整体居中
function iconLine(ctx, scene, icon, color, text, cx, y, s, size) {
  ctx.font = font((size || 18) * s, 900);
  const tw = ctx.measureText(text).width;
  const total = 22 * s + tw;
  drawIcon(ctx, icon, cx - total / 2 + 9 * s, y, 10 * s, color);
  ctx.fillStyle = color;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, cx - total / 2 + 22 * s, y + 1);
}

// ---- 升级：每次给最多四项强化，玩家自己挑一项 ----
export function drawChoices(ctx, scene) {
  drawAttrs(ctx, scene);
}

// 升级卡片的圆角
const CARD_RADIUS = 16;

// 四档稀有度的卡片外观，四档一眼能分开：
//   普通：素色深蓝玻璃、灰色细边、小号灰标签，不发光；
//   稀有：偏蓝的渐变底、蓝色描边带一圈柔光、蓝色小药丸；
//   史诗：偏紫的渐变底、更粗的紫色描边、一道缓慢扫过的高光、图标底盘外的小星点、紫色小药丸；
//   传奇：偏金的渐变底、双层金色描边、持续呼吸的外发光、图标底盘后缓慢旋转的放射光、
//         两侧边缘上升的小光点、金色小药丸，并整体略微放大上浮。
// lift / grow 只是画的时候的视觉偏移，点击区域仍然以 playLayout 给出的矩形为准。
const CARD_LOOK = {
  common: { top: '#262e6a', bottom: '#131840', rim: 'rgba(185,179,166,0.62)', rimBottom: 'rgba(120,116,108,0.45)', rimW: 1.2, bar: 2.5, pill: false, halo: 'rgba(2,4,16,0.7)', blur: 14, lift: 0, grow: 0 },
  rare: { top: '#1c3f86', bottom: '#0f1a4a', rim: '#58b7ff', rimBottom: '#2a6fb8', rimW: 1.8, bar: 3, pill: true, halo: 'rgba(88,183,255,0.85)', blur: 16, lift: 0, grow: 0 },
  epic: { top: '#43298a', bottom: '#1a1146', rim: '#c47bff', rimBottom: '#7a3fc0', rimW: 2.4, bar: 3.5, pill: true, halo: 'rgba(196,123,255,0.9)', blur: 18, lift: 0, grow: 0 },
  legendary: { top: '#6e4d1c', bottom: '#2a1a0c', rim: '#ffb03a', rimBottom: '#b8761a', rimW: 2.6, bar: 4, pill: true, halo: 'rgba(255,176,58,0.95)', blur: 22, lift: 4, grow: 0.03 },
};

// 链锤对局的升级界面：每次最多四项强化，排成两列两行，每项带一个稀有度，由玩家自己挑
function drawAttrs(ctx, scene) {
  const app = scene.app;
  const s = playScale(app);
  const b = scene.battle;
  // 压暗得比别的弹层更狠一些，让底下的对局状态栏（波次、生命）不再和标题抢注意力
  dim(ctx, scene, 0.9);
  const rects = choiceRects(scene);
  // 标题固定在顶部，不跟着列表滚动
  const titleY = app.safeTop + 22 * s;
  outlinedText(ctx, '升级！选一项强化', app.w / 2, titleY, 24 * s, C.brassLight);
  outlinedText(ctx, '等级 ' + b.level + (b.pending > 1 ? ' · 还可再选 ' + (b.pending - 1) + ' 次' : ''), app.w / 2, titleY + 24 * s, 13 * s, C.creamDim, { line: 0 });
  // 卡片只画在标题下面、提示上面这段区域里：滑出去的卡片不会盖住标题
  const clipTop = app.safeTop + 58 * s;
  const clipBottom = app.h - app.safeBottom - 46 * s;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, clipTop, app.w, clipBottom - clipTop);
  ctx.clip();
  // 先把所有卡片背后的光晕画完，再画卡片本体：后面那张卡的光不会盖住前面那张卡的描边
  b.choices.forEach((c, i) => { if (rects[i]) drawChoiceHalo(ctx, scene, rects[i], c, s); });
  b.choices.forEach((c, i) => { if (rects[i]) drawChoiceCard(ctx, scene, rects[i], c, s, i); });
  ctx.restore();
  // 卡片上方或下方空隙充足时，展示一行紧凑「已选构筑栏」
  if (attrMaxScroll(scene) === 0 && b.relics) {
    const owned = Object.keys(b.relics).filter(id => b.relics[id] > 0 && SWING_RELIC_BY_ID[id]);
    if (b.twin) owned.unshift('twin');
    if (owned.length) {
      const lowest = Math.max(...rects.map(r => r.y + r.h));
      if (clipBottom - lowest >= 34 * s) {
        const sy = lowest + (clipBottom - lowest) / 2;
        const maxShow = Math.min(owned.length, 8);
        const step = 30 * s;
        const x0 = app.w / 2 - ((maxShow - 1) * step) / 2;
        for (let k = 0; k < maxShow; k++) {
          const rid = owned[k];
          const px = x0 + k * step;
          ctx.fillStyle = 'rgba(10,14,42,0.85)';
          ctx.beginPath(); ctx.arc(px, sy, 12 * s, 0, TAU); ctx.fill();
          ctx.strokeStyle = rid === 'twin' ? '#ffe27a' : 'rgba(243,207,109,0.55)';
          ctx.lineWidth = 1;
          ctx.stroke();
          drawRelicIcon(ctx, rid, px, sy, 7 * s, '#ffe27a');
          if (rid !== 'twin') {
            ctx.fillStyle = '#ffe27a';
            ctx.font = font(8 * s, 900);
            ctx.textAlign = 'right';
            ctx.textBaseline = 'bottom';
            ctx.fillText(String(b.relics[rid]), px + 11 * s, sy + 12 * s);
          }
        }
      }
    }
  }
  // 内容比一屏长时，在底部提示可以滑动；否则若还有刷新次数，显示刷新强化按钮
  if (attrMaxScroll(scene) > 0) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = C.creamDim;
    ctx.font = font(12 * s, 400);
    ctx.fillText('上下滑动查看更多', app.w / 2, clipBottom + 24 * s);
  } else if (b.rerolls > 0) {
    const rr = rerollRect(scene);
    woodButton(ctx, rr.x, rr.y, rr.w, rr.h, '刷新强化 (' + b.rerolls + ')', scene.press === 'reroll' ? 1 : 0, { size: 13 * s });
  } else if (b.adRerollsLeft > 0 && app.platform.hasRewardedAd && app.platform.hasRewardedAd()) {
    const rr = rerollRect(scene);
    brassButton(ctx, rr.x, rr.y, rr.w, rr.h, '看视频刷新 (' + b.adRerollsLeft + ')', scene.press === 'adReroll' ? 1 : 0, { size: 12.5 * s });
  }
}

// 卡片的位置变换：传奇卡整体略微放大并上浮，按下时往下压一点。
// 光晕和卡片本体用的是同一套变换，所以两张卡之间的间隙不会因为放大而错位
function cardTransform(ctx, r, look, pressed, s) {
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  ctx.translate(cx, cy + (pressed ? 2 : -look.lift * s));
  const k = 1 + look.grow;
  ctx.scale(k, k);
  ctx.translate(-cx, -cy);
}

// 卡片背后的一圈光：整块圆角矩形当光源描一遍阴影，卡片本体随后会把它整个盖住，只留下外面那一圈。
// 光源不能只描边：细线模糊之后淡得几乎看不见。阴影的模糊和偏移按设备像素算，不跟着画布的缩放走，所以要乘上 dpr
function drawChoiceHalo(ctx, scene, r, c, s) {
  const look = CARD_LOOK[c.rarity] || CARD_LOOK.common;
  if (!choiceDef(c)) return;
  const dpr = scene.app.dpr || 1;
  let color = look.halo, blur = look.blur;
  if (c.rarity === 'legendary') {
    // 传奇的外发光一直在呼吸：亮的时候更亮、晕得也更开
    const k = 0.5 + 0.5 * Math.sin((scene.t || 0) * 2.4);
    color = 'rgba(255,176,58,' + (0.55 + 0.45 * k).toFixed(3) + ')';
    blur = 16 + 12 * k;
  }
  ctx.save();
  cardTransform(ctx, r, look, scene.press === c.id, s);
  ctx.shadowColor = color;
  ctx.shadowBlur = blur * dpr;
  ctx.shadowOffsetY = (c.rarity === 'common' ? 5 : 2) * dpr;
  ctx.fillStyle = color;
  roundRect(ctx, r.x, r.y, r.w, r.h, CARD_RADIUS);
  ctx.fill();
  ctx.restore();
}

// 史诗卡上一道缓慢扫过的高光：一条斜着的亮带从左滑到右，滑出去之后隔一会儿再来
function drawSweep(ctx, r, s, t) {
  const k = (t % 3.6) / 1.6;
  if (k > 1) return;
  const band = 22 * s;
  ctx.save();
  clipRound(ctx, r.x, r.y, r.w, r.h, CARD_RADIUS);
  ctx.translate(r.x - band * 2 + (r.w + band * 4) * k, r.y + r.h / 2);
  ctx.rotate(0.32);
  const g = ctx.createLinearGradient(-band, 0, band, 0);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.28)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(-band, -r.h, band * 2, r.h * 2);
  ctx.restore();
}

// 史诗卡图标底盘外的几颗小星点，一闪一闪的
function drawStars(ctx, cx, cy, r, s, t) {
  // [相对底盘中心的横向位置, 纵向位置, 闪烁相位]，都以底盘半径为单位
  const spots = [[-1.28, -0.5, 0], [1.22, -0.72, 1.3], [1.48, 0.3, 2.6], [-1.46, 0.46, 3.9], [0.22, -1.32, 5.2]];
  ctx.save();
  ctx.fillStyle = '#ffffff';
  for (const [dx, dy, ph] of spots) {
    const x = cx + dx * r, y = cy + dy * r, size = 3.4 * s;
    ctx.globalAlpha = 0.35 + 0.65 * Math.abs(Math.sin(t * 1.8 + ph));
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4, rr = i % 2 === 0 ? size : size * 0.32;
      if (i === 0) ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      else ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

// 传奇卡图标底盘后面缓慢旋转的放射光
function drawRays(ctx, cx, cy, r, t) {
  const n = 10;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(t * 0.4);
  // 径向渐变绕着圆心转起来不变样，所以一张渐变够所有光柱用
  const g = ctx.createRadialGradient(0, 0, r * 0.55, 0, 0, r * 1.75);
  g.addColorStop(0, 'rgba(255,216,120,0.78)');
  g.addColorStop(1, 'rgba(255,216,120,0)');
  ctx.fillStyle = g;
  for (let i = 0; i < n; i++) {
    ctx.rotate(TAU / n);
    ctx.beginPath();
    ctx.moveTo(-r * 0.2, 0);
    ctx.lineTo(0, -r * 1.75);
    ctx.lineTo(r * 0.2, 0);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

// 传奇卡两侧边缘上升的小光点：一边四颗，各自淡入、上升、淡出
function drawSparks(ctx, r, s, t) {
  ctx.save();
  ctx.fillStyle = '#fff2c4';
  for (let i = 0; i < 8; i++) {
    const life = (t * 0.42 + i * 0.37) % 1;
    const inset = (4 + 4 * ((i * 0.618) % 1)) * s;
    const x = (i % 2 === 0 ? r.x + inset : r.x + r.w - inset) + Math.sin(t * 2 + i) * 1.5 * s;
    const y = r.y + r.h - 8 * s - (r.h - 20 * s) * life;
    ctx.globalAlpha = 0.95 * Math.sin(life * Math.PI);
    ctx.beginPath();
    ctx.arc(x, y, (1.2 + 1.2 * ((i * 0.77) % 1)) * s, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

// 稀有度标签：稀有以上做成一颗小药丸，普通只是一行小号灰字
function rarityTag(ctx, label, cx, cy, col, s, pill) {
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = font(11 * s, 800);
  if (!pill) {
    ctx.fillStyle = col;
    ctx.fillText(label, cx, cy);
    return;
  }
  const w = ctx.measureText(label).width + 20 * s;
  const h = 17 * s;
  ctx.fillStyle = shade(col, -0.62);
  roundRect(ctx, cx - w / 2, cy - h / 2, w, h, h / 2);
  ctx.fill();
  ctx.strokeStyle = col;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.fillStyle = shade(col, 0.45);
  ctx.fillText(label, cx, cy + 0.5);
}

// 这张卡片用哪份定义：「双锤」是特殊选项，不在普通强化表里，名称、说明取它自己的定义。
// 认不出来的 id 返回 undefined，画卡片的两步都直接跳过，免得界面崩掉
function choiceDef(c) {
  return c.id === SWING_TWIN.id ? SWING_TWIN : SWING_RELIC_BY_ID[c.id];
}

// 画一张升级卡片：底板、稀有度装饰、图标、名称、稀有度标签、等级和说明
function drawChoiceCard(ctx, scene, r, c, s, i) {
  const b = scene.battle;
  const t = scene.t || 0;
  const look = CARD_LOOK[c.rarity] || CARD_LOOK.common;
  const col = C.rarity[c.rarity] || C.rarity.common;
  const twin = c.id === SWING_TWIN.id;
  const def = choiceDef(c);
  if (!def) return;
  const lv = twin ? 0 : b.lv(c.id);
  // 这次选择会让这项强化到达的等级
  const next = twin ? 1 : Math.min(def.max, lv + (RARITY[c.rarity] || { mult: 1 }).mult);
  const cx = r.x + r.w / 2;
  const iconY = r.y + 52 * s;
  const discR = 28 * s;

  ctx.save();
  cardTransform(ctx, r, look, scene.press === c.id, s);
  // 底板：普通是素色深蓝玻璃，越往上底色越偏稀有度色，描边也越粗
  woodPanel(ctx, r.x, r.y, r.w, r.h, {
    radius: CARD_RADIUS, shadow: false,
    top: look.top, bottom: look.bottom, rim: look.rim, rimBottom: look.rimBottom, rimWidth: look.rimW,
  });
  // 顶部的稀有度色条：稀有度越高越粗
  ctx.fillStyle = col;
  roundRect(ctx, r.x + 12 * s, r.y + 8 * s, r.w - 24 * s, look.bar * s, look.bar * s / 2);
  ctx.fill();
  if (c.rarity === 'legendary') {
    // 双层金边：外面一圈亮金，里面再套一圈细的
    ctx.strokeStyle = 'rgba(255,232,170,0.72)';
    ctx.lineWidth = 1.2 * s;
    roundRect(ctx, r.x + 5 * s, r.y + 5 * s, r.w - 10 * s, r.h - 10 * s, CARD_RADIUS - 4 * s);
    ctx.stroke();
  }
  if (c.rarity === 'epic') drawSweep(ctx, r, s, t + i * 0.9);
  // 图标底盘和它后面的装饰
  if (c.rarity === 'legendary') drawRays(ctx, cx, iconY, discR, t);
  else if (c.rarity === 'epic') drawStars(ctx, cx, iconY, discR, s, t);
  medallion(ctx, cx, iconY, discR, shade(col, -0.2), c.rarity === 'rare' ? 'rgba(88,183,255,0.32)' : c.rarity === 'epic' ? 'rgba(196,123,255,0.36)' : null);
  drawRelicIcon(ctx, c.id, cx, iconY, 19 * s, col);
  // 流派标签（左上角一枚小圆标：臂 / 锤 / 力 / 尸 / 元 / 双）
  const lineTag = twin ? '双' : (def.line || '');
  if (lineTag) {
    const tagCol = { 臂: '#8fe3ff', 锤: '#ffd27a', 力: '#ff8a6b', 尸: '#b4ff6e', 元: '#c49bff', 双: '#ffe27a' }[lineTag] || C.creamDim;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = shade(tagCol, -0.62);
    roundRect(ctx, r.x + 10 * s, r.y + 14 * s, 20 * s, 16 * s, 8 * s);
    ctx.fill();
    ctx.strokeStyle = tagCol;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = tagCol;
    ctx.font = font(10 * s, 800);
    ctx.fillText(lineTag, r.x + 20 * s, r.y + 22.5 * s);
  }
  // 流派共鸣提示：若再拿这一张就能立刻觉醒超武共鸣，在卡片内顶部打上醒目金色标记
  const syn = synergyHint(scene.battle, c.id);
  if (syn) {
    const pulse = 0.72 + Math.sin(t * 7) * 0.28;
    ctx.save();
    ctx.globalAlpha = pulse;
    ctx.fillStyle = '#ffe27a';
    roundRect(ctx, r.x + 33 * s, r.y + 14 * s, 44 * s, 15 * s, 7.5 * s);
    ctx.fill();
    ctx.fillStyle = '#1d1204';
    ctx.font = font(8.5 * s, 900);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('⚡觉醒', r.x + 55 * s, r.y + 22 * s);
    ctx.restore();
  }
  // 等级：这次选择会到达的等级。高稀有度可能一次就把它点满，这时明确写出「已满级」；双锤没有等级
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = !twin && next >= def.max ? C.rarity.legendary : C.brassLight;
  ctx.font = font(12 * s, 800);
  ctx.fillText(twin ? '新武器' : next >= def.max ? '满级 Lv.' + next : (lv > 0 ? lv + ' → ' + next : 'Lv.' + next), r.x + r.w - 12 * s, r.y + 22 * s);
  // 名称
  ctx.textAlign = 'center';
  ctx.fillStyle = C.cream;
  ctx.font = font(18 * s, 900);
  ctx.fillText(def.name, cx, r.y + 102 * s);
  // 稀有度
  rarityTag(ctx, C.rarityName[c.rarity] || '', cx, r.y + 124 * s, col, s, look.pill);
  // 效果说明，最多三行，在标签下面整体居中
  ctx.fillStyle = C.creamDim;
  ctx.font = font(12 * s, 400);
  const text = def.desc.indexOf('{v}') >= 0 ? def.desc.replace('{v}', def.per * next) : def.desc;
  const lines = wrapText(ctx, text, r.w - 22 * s, 3);
  drawLines(ctx, lines, cx, r.y + 140 * s + (3 - lines.length) * 7.5 * s, 15 * s, 'center');
  if (c.rarity === 'legendary') drawSparks(ctx, r, s, t);
  ctx.restore();
}

// ---- 僵尸王被打倒后的二选一 ----
export function drawBossChoice(ctx, scene) {
  const app = scene.app;
  const s = playScale(app);
  dim(ctx, scene, 0.8);
  const rects = choiceRects(scene);
  titleText(ctx, '僵尸王被打倒了', app.w / 2, rects[0].y - 46 * s, 26 * s);
  outlinedText(ctx, '选择一项强化', app.w / 2, rects[0].y - 18 * s, 14 * s, C.creamDim, { line: 0 });
  scene.battle.choices.forEach((id, i) => {
    const r = rects[i];
    const def = SWING_BOSS_RELICS.find(x => x.id === id);
    const pressed = scene.press === id;
    ctx.save();
    if (pressed) ctx.translate(0, 2);
    woodPanel(ctx, r.x, r.y, r.w, r.h, { radius: 18, top: '#3a3480', bottom: '#1a1a50', rim: 'rgba(196,123,255,0.85)' });
    medallion(ctx, r.x + r.w / 2, r.y + 62 * s, 38 * s, 'rgba(196,123,255,0.9)', 'rgba(196,123,255,0.3)');
    drawRelicIcon(ctx, id, r.x + r.w / 2, r.y + 62 * s, 28 * s, C.rarity.legendary);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const size = fitText(ctx, def.name, r.w - 20 * s, 20 * s, 900, s);
    outlinedText(ctx, def.name, r.x + r.w / 2, r.y + 120 * s, size, C.rarity.legendary);
    ctx.fillStyle = C.cream;
    ctx.font = font(14 * s, 400);
    const lines = wrapText(ctx, def.desc, r.w - 28 * s, 2);
    drawLines(ctx, lines, r.x + r.w / 2, r.y + 144 * s, 20 * s, 'center');
    // 已经拿过几层：叠层时效果递减，标出来免得玩家以为是新的
    const owned = scene.battle.bossCount(id);
    if (owned > 0) {
      ctx.fillStyle = C.creamDim;
      ctx.font = font(12 * s, 700);
      ctx.fillText('已有 ' + owned + ' 层', r.x + r.w / 2, r.y + 190 * s);
    }
    ctx.restore();
  });
}

// ---- 暂停 ----
export function drawPause(ctx, scene) {
  dim(ctx, scene, 0.62);
  const R = overlayRects(scene);
  const s = R.s;
  panel(ctx, scene, '暂停', R.panel, s);
  const g = scene.game;
  if (g && g.stats) {
    const cx = scene.app.w / 2;
    const x0 = R.panel.x + 20 * s;
    const boxW = R.panel.w - 40 * s;
    const y0 = R.panel.y + 62 * s;
    const eff = BALL_EFFECT_INFO[g.effect || 'none'] || BALL_EFFECT_INFO.none;
    ctx.fillStyle = 'rgba(8,10,32,0.55)';
    roundRect(ctx, x0, y0, boxW, 130 * s, 12 * s);
    ctx.fill();
    ctx.strokeStyle = 'rgba(201,150,46,0.3)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = C.brassLight;
    ctx.font = font(12 * s, 800);
    const formName = g.heroForm && g.heroForm.name ? g.heroForm.name : '觉醒脑核';
    ctx.fillText('本局构筑 · ' + formName, x0 + 10 * s, y0 + 17 * s);
    ctx.textAlign = 'right';
    ctx.fillStyle = eff.color;
    ctx.font = font(11 * s, 800);
    ctx.fillText('链锤：' + eff.tag + (g.twin ? ' · 双锤' : ''), x0 + boxW - 10 * s, y0 + 17 * s);

    // 已激活共鸣 & 强化清单
    const synNames = SYNERGIES.filter(sy => g.synergies && g.synergies[sy.id]).map(sy => sy.name);
    const contractNames = Object.keys(g.contracts || {}).map(id => CONTRACT_BY_ID[id] && CONTRACT_BY_ID[id].name).filter(Boolean);
    const relics = [];
    for (const id of Object.keys(g.relics || {})) {
      const def = SWING_RELIC_BY_ID[id];
      if (def && g.relics[id] > 0) relics.push(def.name + 'Lv.' + g.relics[id]);
    }
    for (const b of SWING_BOSS_RELICS) {
      const cnt = g.bossCount ? g.bossCount(b.id) : 0;
      if (cnt > 0) relics.push('★' + b.name + (cnt > 1 ? '×' + cnt : ''));
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = synNames.length ? '#ffe27a' : C.creamDim;
    const synTxt = '共鸣(' + synNames.length + '/' + SYNERGIES.length + ')：' + (synNames.length ? synNames.join(' · ') : '双锤+雷弧 / 冰环+爆燃 / 拾荒+雷弧等');
    ctx.font = font(fitText(ctx, synTxt, boxW - 20 * s, 11, 600, s), 600, s);
    ctx.fillText(synTxt, x0 + 10 * s, y0 + 40 * s);

    ctx.fillStyle = C.cream;
    const rTxt = relics.length ? relics.join('  ') : '暂未获得强化';
    const rLines = wrapText(ctx, rTxt, boxW - 20 * s, 2);
    drawLines(ctx, rLines, x0 + 10 * s, y0 + 62 * s, 16 * s, 'left');

    if (contractNames.length) {
      ctx.fillStyle = '#c47bff';
      ctx.font = font(fitText(ctx, '契约：' + contractNames.join(' · '), boxW - 20 * s, 10.5, 700, s), 700, s);
      ctx.fillText('契约：' + contractNames.join(' · '), x0 + 10 * s, y0 + 95 * s);
    }

    // 实战统计
    const st = g.stats;
    ctx.textAlign = 'center';
    ctx.fillStyle = C.creamDim;
    const statTxt = '击杀 ' + (st.kills || 0) + ' · 甩鞭 ' + (st.whips || 0) + ' · 反杀 ' + (st.deflects || 0) + ' · 爆桶 ' + (st.barrels || 0);
    ctx.font = font(fitText(ctx, statTxt, boxW - 16 * s, 11, 700, s), 700, s);
    ctx.fillText(statTxt, cx, y0 + 116 * s);

    // 暴走释放方式切换胶囊（自动 / 手动）
    const odr = pauseOverdriveRect(scene);
    const manual = g.overdriveMode === 'manual';
    ctx.fillStyle = manual ? 'rgba(104,212,255,0.22)' : 'rgba(243,207,109,0.16)';
    roundRect(ctx, odr.x, odr.y, odr.w, odr.h, 12 * s); ctx.fill();
    ctx.strokeStyle = manual ? '#68d4ff' : 'rgba(243,207,109,0.6)'; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.fillStyle = manual ? '#8fe3ff' : C.brassLight;
    ctx.font = font(11 * s, 800);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('暴走：' + (manual ? '手动释放' : '自动释放'), odr.x + odr.w / 2, odr.y + odr.h / 2 + 0.5);
  }
  button(ctx, scene, R.resume, '继续游戏', 'brass', scene.press === 'resume', s);
  button(ctx, scene, R.home, '回到主页', 'wood', scene.press === 'home', s);
}

// ---- 结算 ----
export function drawResult(ctx, scene) {
  const app = scene.app;
  const res = scene.result;
  dim(ctx, scene, 0.74);
  const R = overlayRects(scene);
  const s = R.s;
  woodPanel(ctx, R.panel.x, R.panel.y, R.panel.w, R.panel.h, { radius: 20, rivets: true });
  const cx = app.w / 2;
  const top = R.panel.y;
  // 标题：通关和失败用不同的文案与颜色
  // 标题：通关后进入无尽模式，所以「已通关」和「差一点」要分开
  const isRush = res.mode === 'bossrush' || res.mode === 'goldrush';
  const brTotal = res.bossRushTotal || BOSS_DEFS.length;
  const title = res.mode === 'bossrush'
    ? (res.bossRushWon ? '首领讨伐通关！' : '击败 ' + (res.bossRushSlain || 0) + '/' + brTotal + ' 首领')
    : res.mode === 'goldrush'
      ? '淘金狂潮结束'
      : res.won ? '已通关 · 无尽第 ' + res.wave + ' 波' : (res.wave >= 15 ? '差一点！' : '本局结束');
  outlinedText(ctx, title, cx, top + 40 * s, (res.won || isRush) ? 23 * s : 30 * s, (res.won || isRush) ? C.brassLight : C.cream);
  // 到达的波次
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = C.creamDim;
  ctx.font = font(14 * s, 400);
  ctx.fillText(res.mode === 'bossrush' ? '首领进度' : res.mode === 'goldrush' ? '狂潮时长' : '到达', cx, top + 76 * s);
  outlinedText(ctx, res.mode === 'bossrush' ? ((res.bossRushSlain || 0) + ' / ' + brTotal) : res.mode === 'goldrush' ? '60 秒' : ('第 ' + res.wave + ' 波'), cx, top + 106 * s, 32 * s, C.brassLight);
  // 三项数据
  const stats = [['打爆', res.kills], ['等级', res.level], ['最高连击', res.maxCombo]];
  stats.forEach(([label, value], i) => {
    const x = cx + (i - 1) * 104 * s;
    ctx.fillStyle = C.cream;
    ctx.font = font(20 * s, 900);
    ctx.fillText(String(value), x, top + 152 * s);
    ctx.fillStyle = C.creamDim;
    ctx.font = font(12 * s, 400);
    ctx.fillText(label, x, top + 174 * s);
  });
  // 分隔线
  ctx.fillStyle = 'rgba(201,150,46,0.35)';
  ctx.fillRect(R.panel.x + 28 * s, top + 198 * s, R.panel.w - 56 * s, 1);
  // 金币
  ctx.fillStyle = C.creamDim;
  ctx.font = font(13 * s, 400);
  ctx.fillText(scene.doubled ? '获得金币（已翻倍）' : '获得金币', cx, top + 218 * s);
  iconLine(ctx, scene, 'coin', C.brassLight, '+' + res.coins, cx, top + 244 * s, s, 24);
  // 战报亮点条（最高单锤 / 连锁炸飞 / 到达形态）
  const hlTxt = '单锤最高 ' + (res.maxHit || 0) + ' · 连锁炸飞 ' + (res.chainKills || 0) + ' · ' + (res.heroFormName || '觉醒脑核');
  ctx.fillStyle = 'rgba(243,207,109,0.10)';
  roundRect(ctx, R.panel.x + 24 * s, top + 262 * s, R.panel.w - 48 * s, 22 * s, 7 * s); ctx.fill();
  ctx.fillStyle = C.creamDim;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = font(fitText(ctx, hlTxt, R.panel.w - 60 * s, 10.5, 700, s), 700, s);
  ctx.fillText(hlTxt, cx, top + 273 * s + 0.5);
  // 金币下面的一行行结果：成就、每日挑战成绩、好友挑战结果。文字太长时缩小字号，保证不被面板边缘截掉
  const lines = res.lines || [];
  const stripW = R.panel.w - 56 * s;
  lines.forEach((ln, i) => {
    const y = top + 294 * s + i * 32 * s;
    ctx.fillStyle = ln.color === '#6fd66b' ? 'rgba(111,214,107,0.14)' : 'rgba(243,207,109,0.12)';
    roundRect(ctx, R.panel.x + 28 * s, y, stripW, 30 * s, 8 * s);
    ctx.fill();
    ctx.font = font(fitText(ctx, ln.text, stripW - 48 * s, 13, 700, s), 700, s);
    const tw = ctx.measureText(ln.text).width;
    const x0 = cx - (tw + 20 * s) / 2;
    drawIcon(ctx, ln.icon, x0 + 7 * s, y + 15 * s, 8 * s, C.brassLight);
    ctx.fillStyle = ln.color;
    ctx.textAlign = 'left';
    ctx.fillText(ln.text, x0 + 20 * s, y + 15 * s + 1);
  });
  // 右上角的分享按钮：把这一局的战绩发给好友
  const sr = R.share;
  const sp = scene.press === 'share';
  brassButton(ctx, sr.x, sr.y, sr.w, sr.h, '', sp ? 1 : 0, { radius: sr.h / 2 });
  drawIcon(ctx, 'share', sr.x + sr.w / 2, sr.y + (sp ? 3 : 0) + sr.h / 2, 8.5 * s, C.ink);
  // 按钮
  button(ctx, scene, R.again, '再来一局', 'brass', scene.press === 'again', s);
  if (R.double) button(ctx, scene, R.double, '看视频，金币翻倍', 'wood', scene.press === 'double', s);
  button(ctx, scene, R.home, '回到主页', 'wood', scene.press === 'home', s);
}

// ---- 复活 ----
export function drawRevive(ctx, scene) {
  const app = scene.app;
  dim(ctx, scene, 0.74);
  const R = overlayRects(scene);
  const s = R.s;
  woodPanel(ctx, R.panel.x, R.panel.y, R.panel.w, R.panel.h, { radius: 20, rivets: true });
  const cx = app.w / 2;
  const top = R.panel.y;
  outlinedText(ctx, '别放弃', cx, top + 42 * s, 30 * s, C.brassLight);
  drawIcon(ctx, 'heart', cx, top + 96 * s, 26 * s, C.healRed);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = C.cream;
  ctx.font = font(16 * s, 700);
  ctx.fillText('你已经打到第 ' + scene.result.wave + ' 波', cx, top + 146 * s);
  ctx.fillStyle = C.creamDim;
  ctx.font = font(14 * s, 400);
  ctx.fillText('复活后恢复全部生命，并清掉逼近的僵尸', cx, top + 172 * s);
  button(ctx, scene, R.revive, '看视频，原地复活', 'brass', scene.press === 'revive', s);
  button(ctx, scene, R.giveup, '就这样结束', 'wood', scene.press === 'giveup', s);
}
