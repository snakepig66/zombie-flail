// 成就页：所有成就的完整列表。已达成的排在前面，并标出奖励。

import { C, font, scaleOf } from '../ui/theme.js';
import { woodPanel, roundRect, progressBar, shade, medallion } from '../ui/widgets.js';
import { drawIcon } from '../ui/icons.js';
import { PageFrame } from './pageFrame.js';

const ROW_H = 76;
const GAP = 10;

export class Achievements {
  constructor() {
    this.frame = new PageFrame('成就');
  }

  enter() { this.frame.scroll = 0; }

  // 已达成的排在前面，其余按完成度从高到低
  list(app) {
    return app.meta.achievementList().slice().sort((a, b) => {
      if (a.done !== b.done) return a.done ? -1 : 1;
      return b.value / b.target - a.value / a.target;
    });
  }

  onPress(x, y) { this.frame.onDown(this.app, x, y); }
  onMove(x, y) { this.frame.onMove(this.app, x, y); }

  onRelease() {
    if (this.frame.onUp()) { this.app.sound.uiBack(); this.app.go('home'); }
  }

  draw(ctx) {
    const app = this.app;
    const s = scaleOf(app.w, app.h);
    this.frame.drawTop(ctx, app);
    const b = this.frame.body(app);
    const list = this.list(app);
    const done = list.filter(a => a.done).length;
    // 顶部：总进度
    ctx.fillStyle = C.cream;
    ctx.font = font(15 * s, 700);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('已达成 ' + done + ' / ' + list.length, app.w / 2, b.y + 8 * s);
    progressBar(ctx, b.x + 30 * s, b.y + 24 * s, b.w - 60 * s, 9 * s, done / list.length, C.brassLight);
    const top = b.y + 46 * s;
    this.frame.setContentHeight(46 * s + list.length * (ROW_H * s + GAP * s), app);
    this.frame.beginClip(ctx, app);
    ctx.save();
    ctx.translate(0, -this.frame.scroll);
    list.forEach((a, i) => this.row(ctx, a, b.x, top + i * (ROW_H * s + GAP * s), b.w, ROW_H * s, s));
    ctx.restore();
    this.frame.endClip(ctx);
  }

  row(ctx, a, x, y, w, h, s) {
    const done = a.done;
    woodPanel(ctx, x, y, w, h, done
      ? { radius: 12, shadow: false, top: '#3a4590', bottom: '#1c2258' }
      : { radius: 12, shadow: false, top: '#1a2050', bottom: '#0d1130', rim: 'rgba(120,128,190,0.5)', rimBottom: 'rgba(120,128,190,0.3)' });
    // 奖章：已达成的黄铜描边加外发光，未达成的暗色描边
    const mx = x + 36 * s, my = y + h / 2;
    medallion(ctx, mx, my, 20 * s, done ? C.brassLight : 'rgba(120,128,190,0.5)', done ? 'rgba(243,207,109,0.35)' : null);
    drawIcon(ctx, done ? 'check' : 'star', mx, my, 10 * s, done ? C.hpGreen : '#8f98c8');
    // 名称与说明
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = done ? C.cream : C.creamDim;
    ctx.font = font(16 * s, 800);
    ctx.fillText(a.name, x + 68 * s, y + 22 * s);
    ctx.fillStyle = C.creamDim;
    ctx.font = font(12 * s, 400);
    ctx.fillText(a.desc, x + 68 * s, y + 44 * s);
    // 进度
    progressBar(ctx, x + 68 * s, y + h - 16 * s, w - 68 * s - 108 * s, 6 * s, Math.min(1, a.value / a.target), done ? C.hpGreen : C.xpTeal, { frame: true });
    // 奖励
    ctx.font = font(13 * s, 800);
    ctx.textAlign = 'right';
    const label = done ? '已领取' : (a.coins ? a.coins + '' : (a.gems + ' 钻'));
    ctx.globalAlpha = done ? 1 : (a.value > 0 ? 1 : 0.55);
    if (done) {
      ctx.fillStyle = C.hpGreen;
      ctx.fillText('已达成', x + w - 14 * s, y + 22 * s);
    } else {
      const isGem = !a.coins;
      drawIcon(ctx, isGem ? 'gem' : 'coin', x + w - 16 * s - ctx.measureText(label).width - 6 * s, y + h - 13 * s, 7 * s);
      ctx.fillStyle = isGem ? C.gemBlue : C.brassLight;
      ctx.fillText(label, x + w - 14 * s, y + h - 13 * s + 1);
    }
    ctx.globalAlpha = 1;
  }
}
