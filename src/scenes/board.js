// 排行榜：好友的最高波数排行。
// 微信只允许在开放数据域里读取好友数据，并且只能画到共享画布上，主域拿不到好友名单。
// 所以这里的做法是：通知开放数据域绘制排行榜，再把共享画布贴到页面上。
// 不在微信环境里（网页版）时，展示本机最高纪录、战绩统计与好友挑战链接复制入口。

import { C, font, scaleOf } from '../ui/theme.js';
import { woodPanel, woodButton, medallion, fitText, roundRect } from '../ui/widgets.js';
import { drawIcon } from '../ui/icons.js';
import { PageFrame, showToast, updateToast, drawToast } from './pageFrame.js';
import { BALL_BY_ID, ACHIEVEMENTS } from '../game/data.js';
import { challengeTitle, buildChallengeQuery } from '../game/challenge.js';

export class Board {
  constructor() {
    this.frame = new PageFrame('排行榜');
    this.shared = null;
    this.press = null;
    this.toast = null;
  }

  enter() {
    const app = this.app;
    this.shared = null;
    this.press = null;
    this.toast = null;
    this.frame.scroll = 0;
    // 先把自己的最高波数上报，再请开放数据域绘制
    app.platform.setLeaderboardScore('best_wave', app.save.data.bestWave);
    app.platform.getFriendScores('best_wave', app.save.data.bestWave, canvas => { this.shared = canvas; });
  }

  exit() { this.shared = null; }

  update(dt) { updateToast(this, dt); }

  shareBtn(app) {
    const b = this.frame.body(app);
    const s = scaleOf(app.w, app.h);
    const myH = 92 * s;
    return { x: b.x + b.w - 102 * s, y: b.y + (myH - 36 * s) / 2, w: 88 * s, h: 36 * s };
  }

  onPress(x, y) {
    const app = this.app;
    if (this.frame.onDown(app, x, y)) { this.press = 'back'; return; }
    this.press = null;
    if (!app.platform.hasLeaderboard() && app.save.data.bestWave > 0) {
      const r = this.shareBtn(app);
      const sy = r.y - this.frame.scroll;
      if (x >= r.x && x <= r.x + r.w && y >= sy && y <= sy + r.h) this.press = 'share';
    }
  }

  onMove(x, y) { this.frame.onMove(this.app, x, y); }

  onRelease(x, y) {
    const app = this.app;
    const p = this.press;
    this.press = null;
    const back = this.frame.onUp();
    if (back && p === 'back') { app.sound.uiBack(); app.go('home'); return; }
    if (p === 'share' && !this.frame.moved && !app.platform.hasLeaderboard() && app.save.data.bestWave > 0) {
      const r = this.shareBtn(app);
      const sy = r.y - this.frame.scroll;
      if (x >= r.x && x <= r.x + r.w && y >= sy && y <= sy + r.h) {
        app.sound.uiTap();
        const d = app.save.data;
        app.platform.share({
          title: challengeTitle(d.bestWave),
          query: buildChallengeQuery(d.bestWave, d.bestSeed || 1),
        }).then(() => {
          if (this.app.currentName === 'board') showToast(this, '已复制挑战链接，发给好友比拼同一局');
        });
      }
    }
  }

  draw(ctx) {
    const app = this.app;
    const s = scaleOf(app.w, app.h);
    this.frame.drawTop(ctx, app);
    const b = this.frame.body(app);
    const d = app.save.data;
    const myH = 92 * s;
    const hasBoard = app.platform.hasLeaderboard();
    const statH = 224 * s;
    if (!hasBoard) this.frame.setContentHeight(myH + 16 * s + statH + 40 * s, app);
    else this.frame.setContentHeight(0, app);

    this.frame.beginClip(ctx, app);
    ctx.save();
    ctx.translate(0, -this.frame.scroll);

    // 自己的纪录
    woodPanel(ctx, b.x, b.y, b.w, myH, { radius: 14, shadow: false, top: '#3a4590', bottom: '#1c2258' });
    medallion(ctx, b.x + 44 * s, b.y + myH / 2, 24 * s, C.brassLight, 'rgba(243,207,109,0.35)');
    drawIcon(ctx, 'ball', b.x + 44 * s, b.y + myH / 2, 20 * s, (BALL_BY_ID[d.ball] || BALL_BY_ID.amber).core);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = C.cream;
    ctx.font = font(17 * s, 800);
    ctx.fillText('我的最高纪录', b.x + 78 * s, b.y + 32 * s);
    ctx.fillStyle = C.brassLight;
    ctx.font = font(24 * s, 900);
    ctx.fillText(d.bestWave > 0 ? '第 ' + d.bestWave + ' 波' : '还没有纪录', b.x + 78 * s, b.y + 62 * s);
    if (!hasBoard && d.bestWave > 0) {
      const sb = this.shareBtn(app);
      woodButton(ctx, sb.x, sb.y, sb.w, sb.h, '复制挑战', this.press === 'share' ? 1 : 0, { size: 13 * s });
    }

    // 好友排行榜（微信）或本机战绩统计（网页版）
    const fy = b.y + myH + 16 * s;
    const fh = b.y + b.h - fy;
    if (!hasBoard) {
      this.drawLocalStats(ctx, app, d, b.x, fy, b.w, statH, s);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = C.creamDim;
      const tip = '在微信小游戏内打开，可查看微信好友排行';
      ctx.font = font(fitText(ctx, tip, b.w - 16 * s, 12, 400, s), 400, s);
      ctx.fillText(tip, app.w / 2, fy + statH + 22 * s);
    } else {
      ctx.fillStyle = C.creamDim;
      ctx.font = font(14 * s, 700);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const sh = this.shared;
      // 共享画布要等开放数据域异步读取、绘制完成之后才有尺寸
      if (!sh || !sh.width || !sh.height) {
        ctx.fillText('正在读取好友排行…', app.w / 2, fy + 60 * s);
      } else {
        // 共享画布是整块窗口大小、按像素比放大的位图，这里等比贴到页面里并裁掉超出部分
        const scale = app.w / sh.width;
        const srcH = Math.min(sh.height, fh / scale);
        ctx.drawImage(sh, 0, 0, sh.width, srcH, b.x, fy, b.w, srcH * scale);
      }
    }

    ctx.restore();
    this.frame.endClip(ctx);
    drawToast(ctx, app, this);
  }

  drawLocalStats(ctx, app, d, x, y, w, h, s) {
    woodPanel(ctx, x, y, w, h, { radius: 14, shadow: false });
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = C.brassLight;
    ctx.font = font(15 * s, 900);
    ctx.fillText('本机战绩统计', x + 16 * s, y + 24 * s);
    ctx.fillStyle = 'rgba(243,207,109,0.22)';
    ctx.fillRect(x + 16 * s, y + 42 * s, w - 32 * s, 1);

    const st = d.stats || {};
    const items = [
      ['累计打爆', String(d.totalKills || 0)],
      ['最高连击', String(st.maxCombo || 0)],
      ['击败僵尸王', String(st.bosses || 0)],
      ['砸碎铁锅', String(st.shells || 0)],
      ['完成对局', String(d.totalRuns || 0)],
      ['已获成就', (d.achievements ? d.achievements.length : 0) + ' / ' + ACHIEVEMENTS.length],
    ];
    const pad = 14 * s;
    const gap = 8 * s;
    const cw = (w - pad * 2 - gap * 2) / 3;
    const ch = 74 * s;
    const y0 = y + 54 * s;
    items.forEach(([label, val], idx) => {
      const col = idx % 3, row = Math.floor(idx / 3);
      const cx = x + pad + col * (cw + gap);
      const cy = y0 + row * (ch + gap);
      ctx.fillStyle = 'rgba(6,8,26,0.55)';
      roundRect(ctx, cx, cy, cw, ch, 10 * s); ctx.fill();
      ctx.strokeStyle = 'rgba(201,150,46,0.28)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = C.cream;
      ctx.font = font(fitText(ctx, val, cw - 12 * s, 20, 900, s), 900, s);
      ctx.fillText(val, cx + cw / 2, cy + 28 * s);
      ctx.fillStyle = C.creamDim;
      ctx.font = font(fitText(ctx, label, cw - 10 * s, 11, 400, s), 400, s);
      ctx.fillText(label, cx + cw / 2, cy + 54 * s);
    });
  }
}
