// 任务页：每天随机 3 个任务，完成后领取金币。

import { C, font, scaleOf } from '../ui/theme.js';
import { woodPanel, brassButton, woodButton, roundRect, progressBar, medallion } from '../ui/widgets.js';
import { drawIcon } from '../ui/icons.js';
import { PageFrame, showToast, updateToast, drawToast } from './pageFrame.js';

const ROW_H = 104;
const GAP = 10;
const ACT_H = 66;
const SLOT = 'rgba(6,8,26,0.6)';           // 深色底槽
const DISABLED = 'rgba(6,8,26,0.55)';      // 不可点的小按钮底色
const ACCENT = { top: '#3a4590', bottom: '#1c2258' };   // 已完成的卡片

export class Quests {
  constructor() {
    this.frame = new PageFrame('任务');
    this.press = null;
    this.toast = null;
    this.claimed = {};     // 刚领取的任务做一次闪烁
  }

  enter() { this.press = null; this.toast = null; this.claimed = {}; }

  actBoxes(app) {
    const b = this.frame.body(app);
    const s = scaleOf(app.w, app.h);
    const st = app.meta.activityState(Date.now());
    const px = b.x + 14 * s, pw = b.w - 28 * s, py = b.y + 38 * s;
    return st.chests.map((c) => {
      const cx = Math.min(px + pw - 10 * s, px + (c.pts / 100) * pw);
      return {
        chest: c,
        x: cx - 18 * s,
        y: py - 14 * s,
        w: 36 * s,
        h: 32 * s,
      };
    });
  }

  // 把任务进度填成不同状态，方便截图检查
  rows(app) {
    const b = this.frame.body(app);
    const s = scaleOf(app.w, app.h);
    const h = ROW_H * s;
    const yStart = b.y + ACT_H * s + 26 * s;
    return app.meta.todayQuests().map((q, i) => {
      const y = yStart + i * (h + GAP * s);
      return { q, x: b.x, y, w: b.w, h, btn: { x: b.x + b.w - 118 * s, y: y + h - 50 * s, w: 104 * s, h: 40 * s } };
    });
  }

  update(dt) {
    updateToast(this, dt);
    for (const k in this.claimed) { this.claimed[k] += dt; if (this.claimed[k] > 0.5) delete this.claimed[k]; }
  }

  onPress(x, y) {
    const app = this.app;
    if (this.frame.onDown(app, x, y)) { this.press = 'back'; return; }
    this.press = null;
    for (const box of this.actBoxes(app)) {
      const by = box.y - this.frame.scroll;
      if (x >= box.x && x <= box.x + box.w && y >= by && y <= by + box.h) { this.press = 'act:' + box.chest.index; return; }
    }
    for (const r of this.rows(app)) {
      const by = r.btn.y - this.frame.scroll;
      if (x >= r.btn.x && x <= r.btn.x + r.btn.w && y >= by && y <= by + r.btn.h) { this.press = r.q.id; return; }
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
    if (p.indexOf('act:') === 0) {
      const idx = Number(p.slice(4));
      const res = app.meta.claimActivityChest(idx, Date.now());
      if (res.ok) {
        app.sound.levelUp(); app.vibrate('medium');
        const rw = res.reward;
        showToast(this, '活跃宝箱：+' + rw.coins + '金' + (rw.gems ? ' +' + rw.gems + '钻' : '') + (rw.ore ? ' +' + rw.ore + '矿' : '') + (rw.tickets ? ' +' + rw.tickets + '券' : ''));
      } else if (res.reason === 'claimed') {
        app.sound.uiBack(); showToast(this, '该宝箱已领取');
      } else {
        app.sound.uiBack(); showToast(this, '完成任务/对局/挂机提升活跃度');
      }
      return;
    }
    const r = this.rows(app).find(row => row.q.id === p);
    if (!r) return;
    const by = r.btn.y - this.frame.scroll;
    if (x < r.btn.x || x > r.btn.x + r.btn.w || y < by || y > by + r.btn.h) return;
    const res = app.meta.claimQuest(p);
    if (res.ok) { app.sound.coin(); app.vibrate('light'); this.claimed[p] = 0; showToast(this, '领取了 ' + res.coins + ' 金币'); }
    else { app.sound.uiBack(); showToast(this, '还没有完成'); }
  }

  draw(ctx) {
    const app = this.app;
    const s = scaleOf(app.w, app.h);
    this.frame.drawTop(ctx, app);
    const rows = this.rows(app);
    this.frame.setContentHeight(rows.length * (ROW_H * s + GAP * s), app);
    this.frame.beginClip(ctx, app);
    ctx.save();
    ctx.translate(0, -this.frame.scroll);
    const b = this.frame.body(app);
    // 今日活跃度宝箱条
    const act = app.meta.activityState(Date.now());
    woodPanel(ctx, b.x, b.y, b.w, ACT_H * s, { radius: 12, shadow: false });
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = C.brassLight; ctx.font = font(12.5 * s, 900);
    ctx.fillText('今日活跃 ' + act.pts + '/100', b.x + 14 * s, b.y + 15 * s);
    ctx.textAlign = 'right'; ctx.fillStyle = C.creamDim; ctx.font = font(10 * s, 600);
    ctx.fillText('领任务+25 · 对局+15 · 领营地+15', b.x + b.w - 14 * s, b.y + 15 * s);
    progressBar(ctx, b.x + 14 * s, b.y + 38 * s, b.w - 28 * s, 7 * s, act.pts / 100, '#ffe27a', { frame: true });
    for (const box of this.actBoxes(app)) {
      const c = box.chest;
      const cx = box.x + box.w / 2, cy = box.y + 12 * s;
      ctx.fillStyle = c.done ? 'rgba(111,214,107,0.22)' : c.ready ? '#ffe27a' : 'rgba(14,18,52,0.9)';
      ctx.beginPath(); ctx.arc(cx, cy, 11 * s, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = c.done ? C.hpGreen : c.ready ? '#fff5c8' : 'rgba(201,150,46,0.55)';
      ctx.lineWidth = 1.4; ctx.stroke();
      drawIcon(ctx, c.done ? 'check' : 'trophy', cx, cy, 6.5 * s, c.done ? C.hpGreen : c.ready ? '#3a2204' : '#ffe27a');
      ctx.fillStyle = c.ready ? '#ffe27a' : C.creamDim;
      ctx.font = font(9.5 * s, 800); ctx.textAlign = 'center';
      ctx.fillText(String(c.pts), cx, cy + 17 * s);
    }
    // 顶部提示：任务每天刷新
    ctx.fillStyle = C.creamDim;
    ctx.font = font(11.5 * s, 400);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('每天 0 点刷新，完成后记得领取', app.w / 2, b.y + ACT_H * s + 13 * s);
    for (const r of rows) this.row(ctx, r, app, s);
    // 下方：最接近完成的 3 个成就
    const achY = b.y + ACT_H * s + 26 * s + rows.length * (ROW_H * s + GAP * s) + 8 * s;
    ctx.fillStyle = C.brassLight;
    ctx.font = font(16 * s, 900);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('即将达成', b.x, achY + 10 * s);
    ctx.fillStyle = C.creamDim;
    ctx.font = font(12 * s, 400);
    ctx.textAlign = 'right';
    ctx.fillText('全部成就在主页查看', b.x + b.w, achY + 10 * s);
    const near = app.meta.achievementList().filter(a => !a.done).sort((a, b) => b.value / b.target - a.value / a.target).slice(0, 3);
    near.forEach((a, i) => {
      const ax = b.x, ay = achY + 28 * s + i * 46 * s, aw = b.w, ah = 38 * s;
      ctx.fillStyle = SLOT;
      roundRect(ctx, ax, ay, aw, ah, 10 * s); ctx.fill();
      ctx.strokeStyle = 'rgba(201,150,46,0.4)'; ctx.lineWidth = 1;
      roundRect(ctx, ax + 0.5, ay + 0.5, aw - 1, ah - 1, 10 * s); ctx.stroke();
      drawIcon(ctx, 'trophy', ax + 22 * s, ay + ah / 2, 11 * s, C.brassLight);
      ctx.fillStyle = C.cream;
      ctx.font = font(14 * s, 700);
      ctx.textAlign = 'left';
      ctx.fillText(a.name, ax + 40 * s, ay + ah / 2 + 1);
      ctx.fillStyle = C.creamDim;
      ctx.font = font(12 * s, 400);
      ctx.textAlign = 'right';
      ctx.fillText(Math.min(a.value, a.target) + ' / ' + a.target, ax + aw - 14 * s, ay + ah / 2 + 1);
      progressBar(ctx, ax + 40 * s + ctx.measureText(a.name).width + 14 * s, ay + ah / 2 - 3 * s, aw - 54 * s - ctx.measureText(a.name).width - 90 * s, 6 * s, a.value / a.target, C.xpTeal, { frame: true });
    });
    this.frame.setContentHeight(ACT_H * s + 26 * s + rows.length * (ROW_H * s + GAP * s) + 34 * s + 3 * 46 * s, app);
    ctx.restore();
    this.frame.endClip(ctx);
    drawToast(ctx, app, this);
  }

  row(ctx, r, app, s) {
    const { q, x, y, w, h, btn } = r;
    const claimed = q.claimed;
    // 完成待领取的卡片用亮一档的底色
    woodPanel(ctx, x, y, w, h, { radius: 14, shadow: false, top: q.done && !claimed ? ACCENT.top : undefined, bottom: q.done && !claimed ? ACCENT.bottom : undefined });
    if (claimed) { ctx.save(); ctx.globalAlpha = 0.7; }
    // 图标
    medallion(ctx, x + 46 * s, y + h / 2, 26 * s, claimed ? C.panelEdge : q.done ? C.hpGreen : C.brass, q.done && !claimed ? 'rgba(111,214,107,0.35)' : null);
    drawIcon(ctx, claimed ? 'check' : 'scroll', x + 46 * s, y + h / 2, 13 * s, claimed ? C.hpGreen : C.brassLight);
    // 任务名称
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = claimed ? C.creamDim : C.cream;
    ctx.font = font(17 * s, 800);
    ctx.fillText(q.name.replace('{n}', q.target), x + 82 * s, y + 26 * s);
    // 进度
    ctx.fillStyle = C.creamDim;
    ctx.font = font(13 * s, 400);
    ctx.fillText(q.progress + ' / ' + q.target, x + 82 * s, y + 50 * s);
    progressBar(ctx, x + 82 * s, y + 64 * s, Math.max(40 * s, w - 82 * s - 130 * s), 7 * s, q.progress / q.target, q.done ? C.hpGreen : C.xpTeal, { frame: true });
    if (claimed) ctx.restore();
    // 奖励与按钮
    const pressed = this.press === q.id ? 1 : 0;
    if (claimed) {
      ctx.fillStyle = DISABLED;
      roundRect(ctx, btn.x, btn.y, btn.w, btn.h, 10 * s); ctx.fill();
      ctx.strokeStyle = 'rgba(201,150,46,0.45)'; ctx.lineWidth = 1.2;
      roundRect(ctx, btn.x + 0.6, btn.y + 0.6, btn.w - 1.2, btn.h - 1.2, 10 * s); ctx.stroke();
      ctx.fillStyle = C.creamDim; ctx.font = font(14 * s, 800); ctx.textAlign = 'center';
      ctx.fillText('已领取', btn.x + btn.w / 2, btn.y + btn.h / 2 + 1);
    } else if (q.done) {
      brassButton(ctx, btn.x, btn.y, btn.w, btn.h, '领取', pressed, { size: 16 * s });
    } else {
      woodButton(ctx, btn.x, btn.y, btn.w, btn.h, null, pressed, {});
      // 未完成：上半行是状态，下半行是奖励。两行都以按钮中心对齐
      const oy = pressed ? 2 : 0;
      const cx = btn.x + btn.w / 2;
      const mid = btn.y + btn.h / 2 + oy;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = C.creamDim; ctx.font = font(10.5 * s, 400);
      ctx.fillText('未完成', cx, mid - 11 * s + 1);
      ctx.fillStyle = SLOT;
      ctx.fillRect(btn.x + 12 * s, mid, btn.w - 24 * s, 1);
      ctx.fillStyle = C.cream; ctx.font = font(14 * s, 800);
      const tw = ctx.measureText(String(q.reward)).width;
      const iw = 9 * s, gap = 5 * s, total = iw + gap + tw;
      drawIcon(ctx, 'coin', cx - total / 2 + iw / 2, mid + 11 * s, 8 * s);
      ctx.textAlign = 'left';
      ctx.fillText(String(q.reward), cx - total / 2 + iw + gap, mid + 11 * s + 1);
    }
  }
}
