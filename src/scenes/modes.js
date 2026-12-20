// 特色玩法页：首领讨伐（Boss Rush）与淘金狂潮（限时刷金）。

import { C, font, scaleOf } from '../ui/theme.js';
import { woodPanel, brassButton, woodButton, roundRect, medallion, wrapText, drawLines, fitText } from '../ui/widgets.js';
import { drawIcon } from '../ui/icons.js';
import { PageFrame, showToast, updateToast, drawToast } from './pageFrame.js';
import { SPECIAL_MODES, BOSS_DEFS } from '../game/data.js';

const MODE_LIST = ['bossrush', 'goldrush'];

export class Modes {
  constructor() {
    this.frame = new PageFrame('特色玩法');
    this.press = null;
    this.toast = null;
    this.t = 0;
  }

  enter() {
    this.press = null;
    this.toast = null;
    this.t = 0;
    this.frame.scroll = 0;
  }

  update(dt) {
    this.t += dt;
    updateToast(this, dt);
  }

  layout(app) {
    const b = this.frame.body(app);
    const s = scaleOf(app.w, app.h);
    const cardH = 224 * s, gap = 16 * s;
    const cards = MODE_LIST.map((id, i) => {
      const def = SPECIAL_MODES[id];
      const y = b.y + i * (cardH + gap) - this.frame.scroll;
      const bw = b.w - 36 * s, bh = 46 * s;
      const hasAd = app.platform.hasRewardedAd();
      const left = app.meta.modeTriesLeft(id, Date.now());
      let startBtn = null, gemBtn = null, adBtn = null;
      if (left > 0) {
        startBtn = { x: b.x + 18 * s, y: y + cardH - 60 * s, w: bw, h: bh };
      } else if (hasAd) {
        const hw = (bw - 10 * s) / 2;
        gemBtn = { x: b.x + 18 * s, y: y + cardH - 60 * s, w: hw, h: bh };
        adBtn = { x: b.x + 18 * s + hw + 10 * s, y: y + cardH - 60 * s, w: hw, h: bh };
      } else {
        gemBtn = { x: b.x + 18 * s, y: y + cardH - 60 * s, w: bw, h: bh };
      }
      return { id, def, x: b.x, y, w: b.w, h: cardH, startBtn, gemBtn, adBtn };
    });
    return { b, s, cards, total: MODE_LIST.length * (cardH + gap) };
  }

  hit(r, x, y) { return r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h; }

  onPress(x, y) {
    const app = this.app;
    if (this.frame.onDown(app, x, y)) { this.press = 'back'; return; }
    this.press = null;
    const L = this.layout(app);
    for (const c of L.cards) {
      if (this.hit(c.startBtn, x, y)) { this.press = 'start:' + c.id; return; }
      if (this.hit(c.gemBtn, x, y)) { this.press = 'gem:' + c.id; return; }
      if (this.hit(c.adBtn, x, y)) { this.press = 'ad:' + c.id; return; }
    }
  }

  onMove(x, y) { this.frame.onMove(this.app, x, y); }

  onRelease(x, y) {
    const app = this.app;
    const p = this.press;
    this.press = null;
    if (this.frame.onUp() && p === 'back') { app.sound.uiBack(); app.go('home'); return; }
    if (!p || this.frame.moved) return;
    const [act, id] = p.split(':');
    const c = this.layout(app).cards.find(o => o.id === id);
    if (!c) return;
    if (act === 'start' && this.hit(c.startBtn, x, y)) {
      const res = app.meta.startSpecialMode(id, Date.now());
      if (res.ok) {
        app.sound.uiTap();
        app.vibrate('light');
        app.go('play', { mode: id });
      } else {
        app.sound.uiBack();
        showToast(this, '今日免费次数已用完');
      }
    } else if (act === 'gem' && this.hit(c.gemBtn, x, y)) {
      const res = app.meta.buyModeTryWithGems(id, Date.now());
      if (res.ok) { app.sound.coin(); showToast(this, '已购买 +1 挑战次数'); }
      else { app.sound.uiBack(); showToast(this, '钻石不够，需要 ' + c.def.extraGemCost + ' 钻石'); }
    } else if (act === 'ad' && this.hit(c.adBtn, x, y)) {
      app.sound.uiTap();
      app.platform.showRewardedAd().then(ok => {
        if (this.app.currentName !== 'modes') return;
        if (!ok) { showToast(this, '视频未看完，未获次数'); return; }
        app.meta.grantModeTryByAd(id, Date.now());
        app.sound.levelUp();
        showToast(this, '已获得 +1 挑战次数');
      });
    }
  }

  draw(ctx) {
    const app = this.app;
    const L = this.layout(app);
    const { s } = L;
    this.frame.drawTop(ctx, app);
    this.frame.setContentHeight(L.total, app);
    this.frame.beginClip(ctx, app);
    for (const c of L.cards) this.drawCard(ctx, c, app, s);
    this.frame.endClip(ctx);
    drawToast(ctx, app, this);
  }

  drawCard(ctx, c, app, s) {
    const { def, x, y, w, h } = c;
    const st = app.meta.modeState(Date.now());
    const left = app.meta.modeTriesLeft(c.id, Date.now());
    woodPanel(ctx, x, y, w, h, { radius: 16, rivets: true });

    medallion(ctx, x + 42 * s, y + 46 * s, 26 * s, def.color, def.color + '40');
    drawIcon(ctx, c.id === 'bossrush' ? 'trophy' : 'coin', x + 42 * s, y + 46 * s, 15 * s, def.color);

    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = def.color;
    ctx.font = font(21 * s, 900);
    ctx.fillText(def.name, x + 80 * s, y + 34 * s);

    ctx.fillStyle = left > 0 ? '#6fd66b' : '#ff9a8a';
    ctx.font = font(12 * s, 800);
    ctx.textAlign = 'right';
    ctx.fillText('今日次数 ' + left + '/' + (def.freeTries + (st[c.id + 'Bonus'] || 0)), x + w - 18 * s, y + 34 * s);

    ctx.textAlign = 'left';
    ctx.fillStyle = C.creamDim;
    ctx.font = font(12.5 * s, 400);
    const lines = wrapText(ctx, def.desc, w - 98 * s, 2);
    drawLines(ctx, lines, x + 80 * s, y + 54 * s, 17 * s);

    // 纪录与奖励条
    ctx.fillStyle = 'rgba(8,10,32,0.58)';
    roundRect(ctx, x + 18 * s, y + 96 * s, w - 36 * s, 50 * s, 10 * s); ctx.fill();
    ctx.strokeStyle = def.color + '55'; ctx.lineWidth = 1; ctx.stroke();

    const totalB = BOSS_DEFS.length;
    const bestTxt = c.id === 'bossrush'
      ? (st.bossrushCleared ? '最高纪录：已全通 ' + totalB + '/' + totalB + ' 首领' : '最高纪录：击败 ' + (st.bossrushBest || 0) + '/' + totalB + ' 首领')
      : '最高纪录：单局 +' + (st.goldrushBest || 0) + ' 金币';
    const rewardTxt = c.id === 'bossrush'
      ? '奖励：每首领 +' + def.bossCoins + '金 +' + def.bossGems + '钻 · 全通 +' + def.clearCoins + '金 +' + def.clearGems + '钻'
      : '规则：不扣血纯刷金 · 单局金币与天赋加成叠加';
    ctx.fillStyle = C.cream;
    ctx.font = font(fitText(ctx, bestTxt, w - 54 * s, 12.5, 800, s), 800, s);
    ctx.fillText(bestTxt, x + 28 * s, y + 112 * s);
    ctx.fillStyle = '#ffe27a';
    ctx.font = font(fitText(ctx, rewardTxt, w - 54 * s, 11, 600, s), 600, s);
    ctx.fillText(rewardTxt, x + 28 * s, y + 132 * s);

    if (c.startBtn) {
      brassButton(ctx, c.startBtn.x, c.startBtn.y, c.startBtn.w, c.startBtn.h, '开始' + def.name, this.press === 'start:' + c.id ? 1 : 0, { size: 17 * s });
    }
    if (c.gemBtn) {
      woodButton(ctx, c.gemBtn.x, c.gemBtn.y, c.gemBtn.w, c.gemBtn.h, def.extraGemCost + '钻 +1次', this.press === 'gem:' + c.id ? 1 : 0, { size: 14 * s });
    }
    if (c.adBtn) {
      brassButton(ctx, c.adBtn.x, c.adBtn.y, c.adBtn.w, c.adBtn.h, '看视频 +1次', this.press === 'ad:' + c.id ? 1 : 0, { size: 14 * s });
    }
  }
}
