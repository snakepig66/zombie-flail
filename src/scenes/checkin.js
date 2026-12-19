// 签到页：7 天一轮的签到奖励，第 7 天是大奖。漏签可以用钻石补签。

import { C, font, scaleOf } from '../ui/theme.js';
import { woodPanel, brassButton, woodButton, roundRect, shade, medallion } from '../ui/widgets.js';
import { drawIcon } from '../ui/icons.js';
import { PageFrame, showToast, updateToast, drawToast } from './pageFrame.js';
import { CHECKIN } from '../game/data.js';

export class Checkin {
  constructor() {
    this.frame = new PageFrame('签到');
    this.press = null;
    this.t = 0;
    this.burst = 0;       // 签到成功时的放大动效
  }

  enter() { this.press = null; this.toast = null; this.t = 0; this.burst = 0; this.frame.scroll = 0; }

  update(dt) {
    this.t += dt;
    updateToast(this, dt);
    if (this.burst > 0) this.burst = Math.max(0, this.burst - dt * 2);
  }

  // 7 个日子的格子，排成两行：前 4 个一行，后 3 个一行
  cells(app) {
    const b = this.frame.body(app);
    const s = scaleOf(app.w, app.h);
    const st = app.meta.checkinState();
    const gap = 10 * s;
    const cw = (b.w - gap * 3) / 4;
    const ch = 110 * s;
    const y0 = b.y + 22 * s;
    const out = [];
    for (let i = 0; i < 7; i++) {
      const row = i < 4 ? 0 : 1;
      // 第二行的 3 个格子居中
      const col = i < 4 ? i : i - 4 + 0.5;
      out.push({ i, x: b.x + col * (cw + gap), y: y0 + row * (ch + gap), w: cw, h: ch, claimed: i < st.claimed, isNext: i === st.claimed && !st.todayDone, reward: CHECKIN[i] });
    }
    return out;
  }

  mainBtn(app) {
    const b = this.frame.body(app);
    const s = scaleOf(app.w, app.h);
    const w = b.w - 40 * s, h = 54 * s;
    return { x: b.x + 20 * s, y: b.y + 22 * s + 2 * (110 * s + 10 * s) + 30 * s, w, h };
  }

  makeupBtn(app) {
    const m = this.mainBtn(app);
    const s = scaleOf(app.w, app.h);
    return { x: m.x, y: m.y + m.h + 12 * s, w: m.w, h: 44 * s };
  }

  onPress(x, y) {
    const app = this.app;
    if (this.frame.onDown(app, x, y)) { this.press = 'back'; return; }
    this.press = null;
    const st = app.meta.checkinState();
    const dy = this.frame.scroll;
    const m = this.mainBtn(app);
    if (x >= m.x && x <= m.x + m.w && y >= m.y - dy && y <= m.y - dy + m.h) { this.press = 'main'; return; }
    if (st.todayDone && st.missed > 0) {
      const mk = this.makeupBtn(app);
      if (x >= mk.x && x <= mk.x + mk.w && y >= mk.y - dy && y <= mk.y - dy + mk.h) this.press = 'makeup';
    }
  }

  onMove(x, y) { this.frame.onMove(this.app, x, y); }

  onRelease(x, y) {
    const app = this.app;
    const p = this.press;
    this.press = null;
    const back = this.frame.onUp();
    if (back && p === 'back') { app.sound.uiBack(); app.go('home'); return; }
    if (!p || this.frame.moved) return;
    const dy = this.frame.scroll;
    const inside = (r) => x >= r.x && x <= r.x + r.w && y >= r.y - dy && y <= r.y - dy + r.h;
    if (p === 'main' && inside(this.mainBtn(app))) {
      const res = app.meta.checkin();
      if (res.ok) { app.sound.win(); app.vibrate('medium'); this.burst = 1; showToast(this, '签到成功！获得 ' + res.reward.coins + ' 金币' + (res.reward.gems ? ' 和 ' + res.reward.gems + ' 钻石' : '')); }
      else { app.sound.uiBack(); showToast(this, '今天已经签过了'); }
    } else if (p === 'makeup' && inside(this.makeupBtn(app))) {
      const res = app.meta.makeupCheckin();
      if (res.ok) { app.sound.pick(); showToast(this, '补签成功'); }
      else if (res.reason === 'poor') { app.sound.uiBack(); showToast(this, '钻石不够，补签需要 ' + res.cost + ' 钻石'); }
      else { app.sound.uiBack(); showToast(this, '没有需要补签的日子'); }
    }
  }

  draw(ctx) {
    const app = this.app;
    const s = scaleOf(app.w, app.h);
    this.frame.drawTop(ctx, app);
    const st = app.meta.checkinState();
    const b = this.frame.body(app);
    const showMakeup = st.todayDone && st.missed > 0;
    const m = this.mainBtn(app);
    const lastBtn = showMakeup ? this.makeupBtn(app) : m;
    const tipY = lastBtn.y + lastBtn.h + 28 * s;
    this.frame.setContentHeight((tipY + 64 * s) - b.y, app);
    this.frame.beginClip(ctx, app);
    ctx.save();
    ctx.translate(0, -this.frame.scroll);
    // 标题下的说明
    ctx.fillStyle = C.creamDim;
    ctx.font = font(13 * s, 400);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('每 7 天一轮，第 7 天有大奖', app.w / 2, b.y + 6 * s);
    for (const c of this.cells(app)) this.cell(ctx, c, s);
    // 主按钮
    const pressed = this.press === 'main' ? 1 : 0;
    const k = 1 + 0.05 * Math.sin(this.burst * Math.PI);
    ctx.save();
    ctx.translate(m.x + m.w / 2, m.y + m.h / 2);
    ctx.scale(k, k);
    ctx.translate(-(m.x + m.w / 2), -(m.y + m.h / 2));
    if (st.todayDone) woodButton(ctx, m.x, m.y, m.w, m.h, '今天已签到', pressed, { size: 17 * s });
    else brassButton(ctx, m.x, m.y, m.w, m.h, '签到', pressed, { size: 20 * s });
    ctx.restore();
    // 补签按钮：只在今天已签并且真正有漏签时出现
    if (showMakeup) {
      const mk = this.makeupBtn(app);
      const mkPressed = this.press === 'makeup' ? 1 : 0;
      woodButton(ctx, mk.x, mk.y, mk.w, mk.h, null, mkPressed, {});
      const oy = mkPressed ? 2 : 0;
      drawIcon(ctx, 'gem', mk.x + mk.w / 2 - 52 * s, mk.y + mk.h / 2 - oy, 8 * s);
      ctx.fillStyle = C.creamDim;
      ctx.font = font(14 * s, 700);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('补签漏掉的日子（10 钻石）', mk.x + mk.w / 2 - 40 * s, mk.y + mk.h / 2 + 1 - oy);
    }
    // 底部：规则说明与鼓励
    const tip = st.claimed >= 6 ? '下一次签到就能领到 800 金币和 20 钻石' : '已经签到 ' + st.claimed + ' 天，再签 ' + (7 - st.claimed) + ' 天可以领到大奖';
    ctx.fillStyle = C.brassLight;
    ctx.font = font(15 * s, 700);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(tip, app.w / 2, tipY);
    ctx.fillStyle = C.creamDim;
    ctx.font = font(13 * s, 400);
    ctx.fillText('漏签的日子可以用钻石补上', app.w / 2, tipY + 26 * s);
    ctx.fillText('签满 7 天后，从第 1 天重新开始一轮', app.w / 2, tipY + 48 * s);
    ctx.restore();
    this.frame.endClip(ctx);
    drawToast(ctx, app, this);
  }

  cell(ctx, c, s) {
    const r = c.reward;
    const hi = c.claimed || c.isNext;
    woodPanel(ctx, c.x, c.y, c.w, c.h, hi
      ? { radius: 12, shadow: false, top: '#3a4590', bottom: '#1c2258' }
      : { radius: 12, shadow: false, top: '#1a2050', bottom: '#0d1130', rim: 'rgba(120,128,190,0.5)', rimBottom: 'rgba(120,128,190,0.3)' });
    // 第 7 天的格子加一圈黄铜描边，突出大奖
    if (c.i === 6) { ctx.strokeStyle = C.brassLight; ctx.lineWidth = 2.5 * s; roundRect(ctx, c.x + 1.5 * s, c.y + 1.5 * s, c.w - 3 * s, c.h - 3 * s, 11 * s); ctx.stroke(); }
    // 第几天
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = c.claimed ? C.creamDim : (c.isNext ? C.brassLight : C.creamDim);
    ctx.font = font(13 * s, 800);
    ctx.fillText(c.isNext ? '今天' : '第 ' + r.day + ' 天', c.x + c.w / 2, c.y + 16 * s);
    // 奖励：图标加数字，整体在格子里水平居中
    ctx.font = font(14 * s, 800);
    const coinsText = String(r.coins);
    const half = (13 * s + 3 * s + ctx.measureText(coinsText).width) / 2;
    drawIcon(ctx, 'coin', c.x + c.w / 2 - half + 6 * s, c.y + 52 * s, 11 * s);
    ctx.fillStyle = hi ? C.brassLight : C.creamDim;
    ctx.textAlign = 'left';
    ctx.fillText(coinsText, c.x + c.w / 2 - half + 19 * s, c.y + 52 * s + 1);
    if (r.gems) {
      const gemsText = String(r.gems);
      const ghalf = (10 * s + 3 * s + ctx.measureText(gemsText).width) / 2;
      drawIcon(ctx, 'gem', c.x + c.w / 2 - ghalf + 5 * s, c.y + 80 * s, 9 * s);
      ctx.fillStyle = C.gemBlue;
      ctx.fillText(gemsText, c.x + c.w / 2 - ghalf + 17 * s, c.y + 80 * s + 1);
    }
    // 已签到的格子盖上一个勾
    if (c.claimed) {
      ctx.save();
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = 'rgba(6,8,26,0.5)';
      roundRect(ctx, c.x, c.y, c.w, c.h, 12 * s); ctx.fill();
      medallion(ctx, c.x + c.w - 15 * s, c.y + c.h - 15 * s, 9 * s, C.hpGreen);
      drawIcon(ctx, 'check', c.x + c.w - 15 * s, c.y + c.h - 15 * s, 5.5 * s, C.hpGreen);
      ctx.restore();
    }
  }
}
