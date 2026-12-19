// 每日挑战页：今天的词条、我的成绩、剩余次数，以及今日好友排行。
// 规则都在 game/daily.js 里，这里只负责画和点。

import { C, font, scaleOf } from '../ui/theme.js';
import { woodPanel, brassButton, woodButton, titleText, medallion, fitText, shade } from '../ui/widgets.js';
import { drawIcon } from '../ui/icons.js';
import { PageFrame, showToast, updateToast, drawToast } from './pageFrame.js';
import { DAILY_REWARD_PER_WAVE, DAILY_CLEAR_BONUS, dailyState, dailyLeft, dailyStart, dailyModifier, dailyCountdown } from '../game/daily.js';

// 秒数 → HH:MM:SS
function clockText(seconds) {
  const t = Math.max(0, Math.floor(seconds));
  const p = n => String(n).padStart(2, '0');
  return p(Math.floor(t / 3600)) + ':' + p(Math.floor(t / 60) % 60) + ':' + p(t % 60);
}

export class Daily {
  constructor() {
    this.frame = new PageFrame('每日挑战');
    this.press = null;
    this.toast = null;
    this.shared = null;    // 开放数据域画好的好友排行
  }

  enter() {
    const app = this.app;
    this.press = null;
    this.toast = null;
    this.shared = null;
    this.frame.scroll = 0;
    const st = dailyState(app.save, Date.now());
    // 先把今日最好波次上报，再请开放数据域把好友排行画到共享画布上
    app.platform.setLeaderboardScore('daily_' + st.day, st.best);
    app.platform.getFriendScores('daily_' + st.day, st.best, canvas => { this.shared = canvas; });
  }

  exit() { this.shared = null; }

  update(dt) { updateToast(this, dt); }

  // 页面各部分的矩形（还没滚动时的位置）。绘制和点击都从这里取，两边对得上。
  layout(app) {
    const b = this.frame.body(app);
    const s = scaleOf(app.w, app.h);
    const gap = 12 * s;
    const head = { y: b.y, h: 46 * s };                                        // 顶部说明
    const mod = { x: b.x, y: head.y + head.h, w: b.w, h: 104 * s };            // 今日词条
    const score = { x: b.x, y: mod.y + mod.h + gap, w: b.w, h: 88 * s };       // 我的成绩
    const btn = { x: b.x + 20 * s, y: score.y + score.h + gap + 4 * s, w: b.w - 40 * s, h: 54 * s };   // 主按钮
    const note = { y: btn.y + btn.h + 20 * s };                                // 按钮下面的一行：奖励提示或倒计时
    const rank = { x: b.x, y: btn.y + btn.h + 44 * s, w: b.w };                // 「今日排行」标题
    const list = { x: b.x, y: rank.y + 26 * s, w: b.w, h: Math.max(230 * s, b.y + b.h - (rank.y + 26 * s)) };
    this.frame.setContentHeight(list.y + list.h - b.y, app);
    return { b, s, head, mod, score, btn, note, rank, list };
  }

  // 主按钮在屏幕上的位置（扣掉滚动）
  mainBtn(app) {
    const m = this.layout(app).btn;
    return { x: m.x, y: m.y - this.frame.scroll, w: m.w, h: m.h };
  }

  onPress(x, y) {
    const app = this.app;
    if (this.frame.onDown(app, x, y)) { this.press = 'back'; return; }
    this.press = null;
    const m = this.mainBtn(app);
    if (x >= m.x && x <= m.x + m.w && y >= m.y && y <= m.y + m.h) this.press = 'main';
  }

  onMove(x, y) { this.frame.onMove(this.app, x, y); }

  onRelease(x, y) {
    const app = this.app;
    const p = this.press;
    this.press = null;
    const back = this.frame.onUp();
    if (back && p === 'back') { app.sound.uiBack(); app.go('home'); return; }
    if (!p || this.frame.moved) return;
    const m = this.mainBtn(app);
    if (p !== 'main' || x < m.x || x > m.x + m.w || y < m.y || y > m.y + m.h) return;
    // 真正开局的那一刻才扣次数
    const st = dailyStart(app.save, Date.now());
    if (st.ok) {
      app.sound.uiTap();
      app.vibrate('light');
      app.go('play', { mode: 'daily', seed: st.seed, mods: st.modifier.mods, label: st.modifier.name });
    } else {
      app.sound.uiBack();
      showToast(this, '今天的挑战次数已经用完');
    }
  }

  draw(ctx) {
    const app = this.app;
    const L = this.layout(app);
    const { b, s } = L;
    this.frame.drawTop(ctx, app);
    this.frame.beginClip(ctx, app);
    ctx.save();
    ctx.translate(0, -this.frame.scroll);

    const now = Date.now();
    const st = dailyState(app.save, now);
    const mod = dailyModifier(st.day);
    const left = dailyLeft(app.save, now);

    // 顶部说明：今天的日期，以及「同一波僵尸」
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = font(14 * s, 700);
    const dateW = ctx.measureText(st.day).width;
    drawIcon(ctx, 'calendar', app.w / 2 - dateW / 2 - 13 * s, L.head.y + 12 * s, 8 * s);
    ctx.fillStyle = C.brassLight;
    ctx.fillText(st.day, app.w / 2, L.head.y + 12 * s);
    ctx.fillStyle = C.creamDim;
    ctx.font = font(13 * s, 400);
    ctx.fillText('今天所有人面对的是同一波僵尸', app.w / 2, L.head.y + 34 * s);

    // 今日词条：名字用黄铜色大字，下面是一句说明
    const m = L.mod;
    woodPanel(ctx, m.x, m.y, m.w, m.h, { radius: 14, shadow: false, top: shade(C.panel, 0.16), bottom: C.panelDark });
    ctx.textAlign = 'center';
    ctx.fillStyle = C.creamDim;
    ctx.font = font(13 * s, 700);
    ctx.fillText('今日词条', app.w / 2, m.y + 20 * s);
    titleText(ctx, mod.name, app.w / 2, m.y + 52 * s, 28 * s);
    ctx.fillStyle = C.cream;
    ctx.font = font(fitText(ctx, mod.desc, m.w - 28 * s, 14, 400, s), 400, s);
    ctx.fillText(mod.desc, app.w / 2, m.y + 84 * s);

    // 我的成绩
    const sc = L.score;
    woodPanel(ctx, sc.x, sc.y, sc.w, sc.h, { radius: 14, shadow: false });
    medallion(ctx, sc.x + 44 * s, sc.y + sc.h / 2, 24 * s, C.brassLight);
    drawIcon(ctx, 'trophy', sc.x + 44 * s, sc.y + sc.h / 2, 13 * s);
    ctx.textAlign = 'left';
    ctx.fillStyle = C.cream;
    ctx.font = font(15 * s, 800);
    ctx.fillText('我的成绩', sc.x + 78 * s, sc.y + 28 * s);
    const bestText = st.best > 0 ? '第 ' + st.best + ' 波' : '今天还没挑战';
    const bestSize = fitText(ctx, bestText, sc.w - 78 * s - 100 * s, st.best > 0 ? 24 : 17, 800, s);
    ctx.fillStyle = st.best > 0 ? C.brassLight : C.creamDim;
    ctx.font = font(bestSize, 800, s);
    ctx.fillText(bestText, sc.x + 78 * s, sc.y + 58 * s);
    // 右侧：还剩几次，以及今天是否已经通关
    ctx.textAlign = 'right';
    ctx.fillStyle = left > 0 ? C.cream : C.creamDim;
    ctx.font = font(13 * s, 700);
    ctx.fillText('还剩 ' + left + ' 次', sc.x + sc.w - 16 * s, sc.y + 28 * s);
    if (st.cleared) {
      ctx.fillStyle = C.hpGreen;
      ctx.font = font(14 * s, 800);
      const doneW = ctx.measureText('已通关').width;
      ctx.fillText('已通关', sc.x + sc.w - 16 * s, sc.y + 58 * s);
      drawIcon(ctx, 'check', sc.x + sc.w - 16 * s - doneW - 12 * s, sc.y + 58 * s, 7 * s, C.hpGreen);
    }

    // 主按钮：还能挑战时是黄铜按钮，次数用完时是木按钮
    const bt = L.btn;
    const pressed = this.press === 'main' ? 1 : 0;
    if (left > 0) brassButton(ctx, bt.x, bt.y, bt.w, bt.h, '开始挑战', pressed, { size: 20 * s });
    else woodButton(ctx, bt.x, bt.y, bt.w, bt.h, '今天次数已用完', pressed, { size: 17 * s });
    if (left > 0) {
      // 奖励规则
      const tip = '每多撑一波 +' + DAILY_REWARD_PER_WAVE + ' 金币，首次通关 +' + DAILY_CLEAR_BONUS;
      ctx.textAlign = 'center';
      ctx.fillStyle = C.creamDim;
      ctx.font = font(fitText(ctx, tip, b.w - 16 * s, 13, 400, s), 400, s);
      ctx.fillText(tip, app.w / 2, L.note.y);
    } else {
      // 次数用完：距离零点的倒计时。每次绘制都按当前时间算，秒数一变显示就跟着变
      const label = '距离零点 ';
      const clock = clockText(dailyCountdown(now));
      ctx.font = font(13 * s, 400);
      const labelW = ctx.measureText(label).width;
      ctx.font = font(15 * s, 800);
      const clockW = ctx.measureText(clock).width;
      const x0 = app.w / 2 - (labelW + clockW) / 2;
      ctx.textAlign = 'left';
      ctx.fillStyle = C.creamDim;
      ctx.font = font(13 * s, 400);
      ctx.fillText(label, x0, L.note.y);
      ctx.fillStyle = C.brassLight;
      ctx.font = font(15 * s, 800);
      ctx.fillText(clock, x0 + labelW, L.note.y);
    }

    // 今日排行
    const rk = L.rank;
    ctx.textAlign = 'left';
    ctx.fillStyle = C.brassLight;
    ctx.font = font(16 * s, 900);
    ctx.fillText('今日排行', rk.x, rk.y + 12 * s);
    ctx.textAlign = 'right';
    ctx.fillStyle = C.creamDim;
    ctx.font = font(12 * s, 400);
    ctx.fillText('按今天最好波次', rk.x + rk.w, rk.y + 12 * s);
    const ls = L.list;
    if (!app.platform.hasLeaderboard()) {
      // 不在微信里：没有好友数据可读
      woodPanel(ctx, ls.x, ls.y, ls.w, 150 * s, { radius: 14, shadow: false, top: C.panelDark, bottom: C.panelDeep, rim: C.panelEdge, rimBottom: C.panelEdge });
      medallion(ctx, app.w / 2, ls.y + 52 * s, 28 * s, C.brass);
      drawIcon(ctx, 'trophy', app.w / 2, ls.y + 52 * s, 14 * s);
      ctx.textAlign = 'center';
      ctx.fillStyle = C.cream;
      const tip = '在微信里打开，可以查看今日好友排行';
      ctx.font = font(fitText(ctx, tip, ls.w - 30 * s, 15, 700, s), 700, s);
      ctx.fillText(tip, app.w / 2, ls.y + 98 * s);
      ctx.fillStyle = C.creamDim;
      ctx.font = font(12 * s, 400);
      ctx.fillText('成绩越好，名次越高', app.w / 2, ls.y + 124 * s);
    } else {
      const sh = this.shared;
      // 共享画布要等开放数据域异步读取、绘制完成之后才有尺寸
      if (!sh || !sh.width || !sh.height) {
        ctx.textAlign = 'center';
        ctx.fillStyle = C.creamDim;
        ctx.font = font(14 * s, 700);
        ctx.fillText('正在读取好友排行…', app.w / 2, ls.y + 60 * s);
      } else {
        // 共享画布是整块窗口大小、按像素比放大的位图：等比贴到排行区域里，超出的部分裁掉
        const k = app.w / sh.width;
        const srcH = Math.min(sh.height, ls.h / k);
        ctx.drawImage(sh, 0, 0, sh.width, srcH, ls.x, ls.y, ls.w, srcH * k);
      }
    }

    ctx.restore();
    this.frame.endClip(ctx);
    drawToast(ctx, app, this);
  }
}
