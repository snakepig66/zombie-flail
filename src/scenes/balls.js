// 链锤页：解锁、装备与 1~5 星锻造升星（消耗金币 + 锻造矿石）。

import { C, font, scaleOf } from '../ui/theme.js';
import { woodPanel, brassButton, woodButton, roundRect, fitText, medallion } from '../ui/widgets.js';
import { drawIcon } from '../ui/icons.js';
import { drawSprite } from '../ui/sprites.js';
import { PageFrame } from './pageFrame.js';
import { BALLS, BALL_EFFECT_INFO, BALL_MAX_STAR } from '../game/data.js';

const ROW_H = 142;
const GAP = 11;
const SLOT = 'rgba(6,8,26,0.6)';

function coinOnBrass(ctx, cx, cy, r, dim) {
  medallion(ctx, cx, cy, r, dim ? 'rgba(150,158,205,0.45)' : 'rgba(201,150,46,0.85)');
  drawIcon(ctx, 'coin', cx, cy, r * 0.62);
}

export class Balls {
  constructor() {
    this.frame = new PageFrame('链锤');
    this.press = null;
    this.t = 0;
    this.toast = null;
  }

  enter() { this.press = null; this.toast = null; this.t = 0; this.frame.scroll = 0; }

  rows(app) {
    const b = this.frame.body(app);
    const s = scaleOf(app.w, app.h);
    const h = ROW_H * s;
    const y0 = b.y + 30 * s;
    return BALLS.map((ball, i) => {
      const y = y0 + i * (h + GAP * s);
      return {
        ball, x: b.x, y, w: b.w, h,
        btn: { x: b.x + b.w - 114 * s, y: y + h - 50 * s, w: 102 * s, h: 38 * s },
        starBtn: { x: b.x + 14 * s, y: y + h - 50 * s, w: Math.min(182 * s, b.w - 140 * s), h: 38 * s },
      };
    });
  }

  update(dt) {
    this.t += dt;
    if (this.toast) { this.toast.t += dt; if (this.toast.t > 1.8) this.toast = null; }
  }

  onPress(x, y) {
    const app = this.app;
    if (this.frame.onDown(app, x, y)) { this.press = 'back'; return; }
    this.press = null;
    const dy = this.frame.scroll;
    for (const r of this.rows(app)) {
      const by = r.btn.y - dy;
      if (x >= r.btn.x && x <= r.btn.x + r.btn.w && y >= by && y <= by + r.btn.h) { this.press = r.ball.id; return; }
      if (app.meta.ownBall(r.ball.id)) {
        const sy = r.starBtn.y - dy;
        if (x >= r.starBtn.x && x <= r.starBtn.x + r.starBtn.w && y >= sy && y <= sy + r.starBtn.h) {
          this.press = 'star:' + r.ball.id; return;
        }
      }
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
    if (p.indexOf('star:') === 0) {
      const id = p.slice(5);
      const r = this.rows(app).find(row => row.ball.id === id);
      if (!r) return;
      const sy = r.starBtn.y - this.frame.scroll;
      if (x < r.starBtn.x || x > r.starBtn.x + r.starBtn.w || y < sy || y > sy + r.starBtn.h) return;
      const res = app.meta.upgradeBallStar(id);
      if (res.ok) { app.sound.levelUp(); app.vibrate('medium'); this.toast = { text: r.ball.name + ' 锻造升至 ★' + res.star + '！', t: 0 }; }
      else if (res.reason === 'no-ore') { app.sound.uiBack(); this.toast = { text: '矿石不足，需要 ' + res.cost.ore + ' 矿石（营地/宝箱获取）', t: 0 }; }
      else if (res.reason === 'poor') { app.sound.uiBack(); this.toast = { text: '金币不够，还差 ' + (res.cost.coins - app.save.data.coins), t: 0 }; }
      else if (res.reason === 'maxed') { app.sound.uiBack(); this.toast = { text: '已满 ★' + BALL_MAX_STAR + ' 星', t: 0 }; }
      return;
    }
    const r = this.rows(app).find(row => row.ball.id === p);
    if (!r) return;
    const by = r.btn.y - this.frame.scroll;
    if (x < r.btn.x || x > r.btn.x + r.btn.w || y < by || y > by + r.btn.h) return;
    const owned = app.meta.ownBall(p);
    if (owned) {
      if (app.meta.equipBall(p)) { app.sound.pick(); app.vibrate('light'); this.toast = { text: '已装备「' + r.ball.name + '」', t: 0 }; }
    } else {
      const res = app.meta.buyBall(p);
      if (res.ok) { app.sound.levelUp(); app.vibrate('medium'); app.meta.equipBall(p); this.toast = { text: '解锁了「' + r.ball.name + '」', t: 0 }; }
      else if (res.reason === 'no-gems') { app.sound.uiBack(); this.toast = { text: '钻石不够，需要 ' + res.costGems + ' 钻石', t: 0 }; }
      else if (res.reason === 'poor') { app.sound.uiBack(); this.toast = { text: '金币不够，还差 ' + (res.cost - app.save.data.coins), t: 0 }; }
    }
  }

  draw(ctx) {
    const app = this.app;
    const s = scaleOf(app.w, app.h);
    this.frame.drawTop(ctx, app);
    const b = this.frame.body(app);
    const rows = this.rows(app);
    this.frame.setContentHeight(30 * s + rows.length * (ROW_H * s + GAP * s) + 8 * s, app);
    this.frame.beginClip(ctx, app);
    ctx.save();
    ctx.translate(0, -this.frame.scroll);
    // 矿石资源条
    ctx.fillStyle = 'rgba(14,12,42,0.78)';
    roundRect(ctx, b.x, b.y, b.w, 24 * s, 8 * s); ctx.fill();
    ctx.strokeStyle = 'rgba(168,110,255,0.45)'; ctx.lineWidth = 1; ctx.stroke();
    drawIcon(ctx, 'ore', b.x + 15 * s, b.y + 12 * s, 7 * s, '#c89bff');
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#e5beff'; ctx.font = font(11.5 * s, 800);
    ctx.fillText('锻造矿石：' + (app.save.data.ore || 0), b.x + 26 * s, b.y + 12.5 * s);
    ctx.textAlign = 'right'; ctx.fillStyle = C.creamDim; ctx.font = font(10 * s, 500);
    ctx.fillText('营地补给箱 / 空投 / 活跃宝箱获取', b.x + b.w - 10 * s, b.y + 12.5 * s);

    for (const r of rows) this.row(ctx, r, app, s);
    ctx.restore();
    this.frame.endClip(ctx);
    if (this.toast) this.drawToast(ctx, app, s);
  }

  row(ctx, r, app, s) {
    const { ball, x, y, w, h, btn, starBtn } = r;
    const owned = app.meta.ownBall(ball.id);
    const equipped = app.save.data.ball === ball.id;
    const star = app.meta.ballStar ? app.meta.ballStar(ball.id) : 0;
    const accent = equipped ? '#3a4590' : undefined;
    woodPanel(ctx, x, y, w, h, { radius: 14, shadow: false, top: accent, bottom: equipped ? '#1c2258' : undefined });
    const bob = equipped ? Math.sin(this.t * 3) * 3 * s : 0;
    medallion(ctx, x + 46 * s, y + 46 * s, 28 * s, owned ? ball.core : C.panelEdge, owned ? ball.core + '4d' : null);
    if (!drawSprite(ctx, app.assets, 'hammer_' + ball.id, x + 46 * s, y + 46 * s + bob, 46 * s)) {
      if (ball.effect === 'void') {
        const cx = x + 46 * s, cy = y + 46 * s + bob, r = 19 * s;
        ctx.save(); ctx.translate(cx, cy);
        ctx.strokeStyle = 'rgba(180,136,255,0.85)'; ctx.lineWidth = 2.2 * s;
        for (let i = 0; i < 2; i++) { const a0 = this.t * 3.6 + i * Math.PI; ctx.beginPath(); ctx.arc(0, 0, r * 1.18, a0, a0 + 1.8); ctx.stroke(); }
        const vg = ctx.createRadialGradient(-r * 0.2, -r * 0.2, r * 0.1, 0, 0, r * 0.9);
        vg.addColorStop(0, '#140826'); vg.addColorStop(0.7, '#4d2298'); vg.addColorStop(1, '#c89bff');
        ctx.fillStyle = vg; ctx.beginPath(); ctx.arc(0, 0, r * 0.9, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#efe2ff'; ctx.lineWidth = 1.4 * s; ctx.stroke();
        ctx.restore();
      } else if (ball.effect === 'reaper') {
        const cx = x + 46 * s, cy = y + 46 * s + bob, r = 19 * s;
        ctx.save(); ctx.translate(cx, cy); ctx.rotate(this.t * 1.8);
        ctx.strokeStyle = '#ff4d6d'; ctx.lineWidth = 3.6 * s; ctx.lineCap = 'round';
        for (let i = 0; i < 2; i++) { const a0 = i * Math.PI; ctx.beginPath(); ctx.arc(0, 0, r * 1.12, a0, a0 + 1.55); ctx.stroke(); }
        const rg = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r * 0.85);
        rg.addColorStop(0, '#ffd8de'); rg.addColorStop(0.45, '#ff3a5e'); rg.addColorStop(1, '#4a0818');
        ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(0, 0, r * 0.85, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#20040c'; ctx.lineWidth = 1.8 * s; ctx.stroke();
        ctx.restore();
      } else {
        drawIcon(ctx, 'ball', x + 46 * s, y + 46 * s + bob, (owned ? 23 : 20) * s, ball.core);
      }
    }
    if (!owned) {
      ctx.fillStyle = 'rgba(6,8,26,0.62)';
      ctx.beginPath(); ctx.arc(x + 46 * s, y + 46 * s, 25 * s, 0, Math.PI * 2); ctx.fill();
      drawIcon(ctx, 'lock', x + 46 * s, y + 46 * s, 12 * s);
    }
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    if (equipped) {
      ctx.fillStyle = C.brassLight; ctx.font = font(10 * s, 800);
      ctx.fillText('使用中', x + 84 * s, y + 14 * s);
    }
    ctx.fillStyle = owned ? C.cream : C.creamDim;
    ctx.font = font(18 * s, 900);
    ctx.fillText(ball.name, x + 84 * s, y + 32 * s);
    const nameW = ctx.measureText(ball.name).width;
    const eff = BALL_EFFECT_INFO[ball.effect || 'none'];
    let tagEnd = x + 84 * s + nameW + 6 * s;
    if (eff) {
      ctx.font = font(9.5 * s, 800);
      const tw = ctx.measureText(eff.tag).width + 10 * s;
      ctx.fillStyle = 'rgba(8,10,32,0.75)';
      roundRect(ctx, tagEnd, y + 24 * s, tw, 16 * s, 8 * s); ctx.fill();
      ctx.strokeStyle = eff.color; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = eff.color; ctx.textAlign = 'center';
      ctx.fillText(eff.tag, tagEnd + tw / 2, y + 32.5 * s);
      ctx.textAlign = 'left';
      tagEnd += tw + 8 * s;
    }
    if (owned && star > 0) {
      ctx.fillStyle = '#ffe27a'; ctx.font = font(11 * s, 900);
      ctx.fillText('★'.repeat(star), tagEnd, y + 32.5 * s);
    }
    ctx.fillStyle = owned ? C.creamDim : '#8f8ab0';
    ctx.font = font(fitText(ctx, ball.passive, w - 98 * s, 12, 400, s), 400, s);
    ctx.fillText(ball.passive, x + 84 * s, y + 54 * s);
    if (ball.star3Desc) {
      ctx.fillStyle = star >= 3 ? '#ffe27a' : 'rgba(196,155,255,0.85)';
      ctx.font = font(fitText(ctx, ball.star3Desc, w - 98 * s, 10.5, 600, s), 600, s);
      ctx.fillText(ball.star3Desc, x + 84 * s, y + 72 * s);
    }

    // 左侧锻造升星按钮（已拥有才显示）
    if (owned) {
      const sCost = app.meta.ballStarCost(ball.id);
      if (!sCost) {
        ctx.fillStyle = SLOT;
        roundRect(ctx, starBtn.x, starBtn.y, starBtn.w, starBtn.h, 9 * s); ctx.fill();
        ctx.fillStyle = '#ffe27a'; ctx.font = font(12 * s, 800); ctx.textAlign = 'center';
        ctx.fillText('已满 ★' + BALL_MAX_STAR + ' 星', starBtn.x + starBtn.w / 2, starBtn.y + starBtn.h / 2 + 1);
      } else {
        const ok = app.save.data.coins >= sCost.coins && (app.save.data.ore || 0) >= sCost.ore;
        woodButton(ctx, starBtn.x, starBtn.y, starBtn.w, starBtn.h, null, this.press === 'star:' + ball.id ? 1 : 0, {});
        const label = '升★' + (star + 1) + '  ' + sCost.coins + '金 ' + sCost.ore + '矿';
        ctx.fillStyle = ok ? '#e5beff' : 'rgba(217,195,155,0.58)';
        ctx.font = font(fitText(ctx, label, starBtn.w - 14 * s, 11.5, 800, s), 800, s);
        ctx.textAlign = 'center';
        ctx.fillText(label, starBtn.x + starBtn.w / 2, starBtn.y + starBtn.h / 2 + 1);
      }
    }

    // 右侧装备/购买按钮
    const pressed = this.press === ball.id ? 1 : 0;
    if (equipped) {
      ctx.fillStyle = SLOT;
      roundRect(ctx, btn.x, btn.y, btn.w, btn.h, 10 * s); ctx.fill();
      ctx.strokeStyle = 'rgba(201,150,46,0.55)'; ctx.lineWidth = 1.2;
      roundRect(ctx, btn.x + 0.6, btn.y + 0.6, btn.w - 1.2, btn.h - 1.2, 10 * s); ctx.stroke();
      ctx.fillStyle = C.brassLight; ctx.font = font(13.5 * s, 800); ctx.textAlign = 'center';
      ctx.fillText('已装备', btn.x + btn.w / 2, btn.y + btn.h / 2 + 1);
    } else if (owned) {
      woodButton(ctx, btn.x, btn.y, btn.w, btn.h, '装备', pressed, { size: 14 * s });
    } else {
      const oy = pressed ? 3 : 0;
      const afford = app.save.data.coins >= ball.cost && (!ball.costGems || app.save.data.gems >= ball.costGems);
      const btnOpts = afford ? { textColor: C.ink } : { top: '#3c4370', bottom: '#222748', side: '#13162e' };
      brassButton(ctx, btn.x, btn.y, btn.w, btn.h, null, pressed, btnOpts);
      if (ball.costGems) {
        const txt = ball.cost + '金+' + ball.costGems + '钻';
        ctx.fillStyle = afford ? C.ink : 'rgba(217,195,155,0.62)';
        ctx.font = font(fitText(ctx, txt, btn.w - 10 * s, 11, 900, s), 900, s);
        ctx.textAlign = 'center';
        ctx.fillText(txt, btn.x + btn.w / 2, btn.y + btn.h / 2 + 1 - oy);
      } else {
        coinOnBrass(ctx, btn.x + 21 * s, btn.y + btn.h / 2 - oy, 9 * s, !afford);
        ctx.fillStyle = afford ? C.ink : 'rgba(217,195,155,0.62)';
        ctx.font = font(13.5 * s, 900); ctx.textAlign = 'left';
        ctx.fillText(String(ball.cost), btn.x + 34 * s, btn.y + btn.h / 2 + 1 - oy);
      }
    }
  }

  drawToast(ctx, app, s) {
    const t = this.toast.t;
    const a = t < 0.15 ? t / 0.15 : t > 1.3 ? Math.max(0, (1.8 - t) / 0.5) : 1;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = font(13 * s, 700);
    const tw = Math.min(app.w - 28 * s, ctx.measureText(this.toast.text).width + 32 * s);
    const x = (app.w - tw) / 2, y = app.h - app.safeBottom - 54 * s;
    ctx.fillStyle = 'rgba(8,10,32,0.92)';
    roundRect(ctx, x, y, tw, 36 * s, 18 * s); ctx.fill();
    ctx.fillStyle = C.cream; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(this.toast.text, app.w / 2, y + 18 * s + 1);
    ctx.restore();
  }
}
