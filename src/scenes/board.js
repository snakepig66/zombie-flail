// 排行榜：好友的最高波数排行。
// 微信只允许在开放数据域里读取好友数据，并且只能画到共享画布上，主域拿不到好友名单。
// 所以这里的做法是：通知开放数据域绘制排行榜，再把共享画布贴到页面上。
// 不在微信环境里、或者读取失败时，显示本机的最高纪录。

import { C, font, scaleOf } from '../ui/theme.js';
import { woodPanel, medallion, fitText } from '../ui/widgets.js';
import { drawIcon } from '../ui/icons.js';
import { PageFrame } from './pageFrame.js';
import { BALL_BY_ID } from '../game/data.js';

export class Board {
  constructor() {
    this.frame = new PageFrame('排行榜');
    this.shared = null;
  }

  enter() {
    const app = this.app;
    this.shared = null;
    // 先把自己的最高波数上报，再请开放数据域绘制
    app.platform.setLeaderboardScore('best_wave', app.save.data.bestWave);
    app.platform.getFriendScores('best_wave', app.save.data.bestWave, canvas => { this.shared = canvas; });
  }

  exit() { this.shared = null; }

  onPress(x, y) { this.frame.onDown(this.app, x, y); }
  onMove(x, y) { this.frame.onMove(this.app, x, y); }
  onRelease() {
    if (this.frame.onUp()) { this.app.sound.uiBack(); this.app.go('home'); }
  }

  draw(ctx) {
    const app = this.app;
    const s = scaleOf(app.w);
    this.frame.drawTop(ctx, app);
    const b = this.frame.body(app);
    // 自己的纪录
    const d = app.save.data;
    const myH = 92 * s;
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
    // 好友排行榜
    const fy = b.y + myH + 16 * s;
    const fh = b.y + b.h - fy;
    ctx.fillStyle = C.creamDim;
    ctx.font = font(14 * s, 700);
    ctx.textAlign = 'center';
    // 不在微信里：没有好友数据可读
    if (!app.platform.hasLeaderboard()) {
      woodPanel(ctx, b.x, fy, b.w, 150 * s, { radius: 14, shadow: false, top: '#1a2050', bottom: '#0d1130', rim: 'rgba(120,128,190,0.5)', rimBottom: 'rgba(120,128,190,0.3)' });
      medallion(ctx, app.w / 2, fy + 52 * s, 28 * s, C.brass);
      drawIcon(ctx, 'trophy', app.w / 2, fy + 52 * s, 14 * s);
      ctx.fillStyle = C.cream;
      const tipW = b.w - 30 * s;
      const tip = '在微信里打开，可以查看好友排行';
      ctx.font = font(fitText(ctx, tip, tipW, 15 * s, 700, s), 700, s);
      ctx.fillText(tip, app.w / 2, fy + 96 * s);
      return;
    }
    const sh = this.shared;
    // 共享画布要等开放数据域异步读取、绘制完成之后才有尺寸
    if (!sh || !sh.width || !sh.height) {
      ctx.fillText('正在读取好友排行…', app.w / 2, fy + 60 * s);
      return;
    }
    // 共享画布是整块窗口大小、按像素比放大的位图，这里等比贴到页面里并裁掉超出部分
    const scale = app.w / sh.width;
    const srcH = Math.min(sh.height, fh / scale);
    ctx.drawImage(sh, 0, 0, sh.width, srcH, b.x, fy, b.w, srcH * scale);
  }
}
