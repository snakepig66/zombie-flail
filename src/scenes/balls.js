// 链锤页：解锁并装备链锤。每种链锤有一个被动效果。

import { C, font, scaleOf } from '../ui/theme.js';
import { woodPanel, brassButton, woodButton, roundRect, shade, fitText, medallion } from '../ui/widgets.js';
import { drawIcon } from '../ui/icons.js';
import { drawSprite } from '../ui/sprites.js';
import { PageFrame } from './pageFrame.js';
import { BALLS, BALL_EFFECT_INFO } from '../game/data.js';

const ROW_H = 124;
const GAP = 12;
const SLOT = 'rgba(6,8,26,0.6)';           // 深色底槽
const DISABLED = 'rgba(6,8,26,0.55)';      // 不可点的小按钮底色

// 黄铜按钮上的价格：深色圆底 + 金币，避免铜色金币和黄铜按钮混在一起；金币不够时压暗描边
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

  enter() { this.press = null; this.toast = null; this.t = 0; }

  // 每种链锤的行与按钮位置（未滚动的坐标）
  rows(app) {
    const b = this.frame.body(app);
    const s = scaleOf(app.w, app.h);
    const h = ROW_H * s;
    return BALLS.map((ball, i) => {
      const y = b.y + i * (h + GAP * s);
      return { ball, x: b.x, y, w: b.w, h, btn: { x: b.x + b.w - 118 * s, y: y + h - 54 * s, w: 104 * s, h: 42 * s } };
    });
  }

  update(dt) {
    this.t += dt;
    if (this.toast) { this.toast.t += dt; if (this.toast.t > 1.6) this.toast = null; }
  }

  onPress(x, y) {
    const app = this.app;
    if (this.frame.onDown(app, x, y)) { this.press = 'back'; return; }
    this.press = null;
    const dy = this.frame.scroll;
    for (const r of this.rows(app)) {
      const bx = r.btn.x, by = r.btn.y - dy;
      if (x >= bx && x <= bx + r.btn.w && y >= by && y <= by + r.btn.h) { this.press = r.ball.id; return; }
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
      else if (res.reason === 'poor') { app.sound.uiBack(); this.toast = { text: '金币不够，还差 ' + (res.cost - app.save.data.coins), t: 0 }; }
    }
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
    for (const r of rows) this.row(ctx, r, app, s);
    ctx.restore();
    this.frame.endClip(ctx);
    if (this.toast) this.drawToast(ctx, app, s);
  }

  row(ctx, r, app, s) {
    const { ball, x, y, w, h, btn } = r;
    const owned = app.meta.ownBall(ball.id);
    const equipped = app.save.data.ball === ball.id;
    const accent = equipped ? '#3a4590' : undefined;
    woodPanel(ctx, x, y, w, h, { radius: 14, shadow: false, top: accent, bottom: equipped ? '#1c2258' : undefined });
    // 链锤本体：装备中的那一把会轻轻上下浮动
    const bob = equipped ? Math.sin(this.t * 3) * 3 * s : 0;
    medallion(ctx, x + 50 * s, y + 46 * s, 30 * s, owned ? ball.core : C.panelEdge, owned ? ball.core + '4d' : null);
    // 有链锤皮肤的贴图就用贴图，否则用程序化的链锤图标
    if (!drawSprite(ctx, app.assets, 'hammer_' + ball.id, x + 50 * s, y + 46 * s + bob, 50 * s)) {
      drawIcon(ctx, 'ball', x + 50 * s, y + 46 * s + bob, (owned ? 25 : 22) * s, ball.core);
    }
    if (!owned) {
      ctx.fillStyle = 'rgba(6,8,26,0.62)';
      ctx.beginPath(); ctx.arc(x + 50 * s, y + 46 * s, 26 * s, 0, Math.PI * 2); ctx.fill();
      drawIcon(ctx, 'lock', x + 50 * s, y + 46 * s, 13 * s);
    }
    // 名称；装备中的在名称上方加一个小标签
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    if (equipped) {
      ctx.fillStyle = C.brassLight;
      ctx.font = font(11 * s, 800);
      ctx.fillText('使用中', x + 92 * s, y + 13 * s);
    }
    ctx.fillStyle = owned ? C.cream : C.creamDim;
    ctx.font = font(20 * s, 900);
    ctx.fillText(ball.name, x + 92 * s, y + 34 * s);
    // 元素特性标签
    const eff = BALL_EFFECT_INFO[ball.effect || 'none'];
    if (eff) {
      const tx = x + 92 * s + ctx.measureText(ball.name).width + 8 * s;
      ctx.font = font(10 * s, 800);
      const tw = ctx.measureText(eff.tag).width + 12 * s;
      if (tx + tw < x + w - 10 * s) {
        ctx.fillStyle = 'rgba(8,10,32,0.75)';
        roundRect(ctx, tx, y + 25 * s, tw, 18 * s, 9 * s); ctx.fill();
        ctx.strokeStyle = eff.color; ctx.lineWidth = 1; ctx.stroke();
        ctx.fillStyle = eff.color; ctx.textAlign = 'center';
        ctx.fillText(eff.tag, tx + tw / 2, y + 34.5 * s);
        ctx.textAlign = 'left';
      }
    }
    // 被动：单行自适应字号，保持在右下角按钮上方
    ctx.fillStyle = owned ? C.creamDim : '#8f8ab0';
    ctx.font = font(fitText(ctx, ball.passive, w - 108 * s, 13, 400, s), 400, s);
    ctx.fillText(ball.passive, x + 92 * s, y + 58 * s);
    // 按钮
    const pressed = this.press === ball.id ? 1 : 0;
    if (equipped) {
      ctx.fillStyle = SLOT;
      roundRect(ctx, btn.x, btn.y, btn.w, btn.h, 10 * s); ctx.fill();
      ctx.strokeStyle = 'rgba(201,150,46,0.55)'; ctx.lineWidth = 1.2;
      roundRect(ctx, btn.x + 0.6, btn.y + 0.6, btn.w - 1.2, btn.h - 1.2, 10 * s); ctx.stroke();
      ctx.fillStyle = C.brassLight; ctx.font = font(14 * s, 800); ctx.textAlign = 'center';
      ctx.fillText('已装备', btn.x + btn.w / 2, btn.y + btn.h / 2 + 1);
    } else if (owned) {
      woodButton(ctx, btn.x, btn.y, btn.w, btn.h, '装备', pressed, { size: 15 * s });
    } else {
      const oy = pressed ? 3 : 0;
      const afford = app.save.data.coins >= ball.cost;
      const btnOpts = afford ? { textColor: C.ink } : { top: '#3c4370', bottom: '#222748', side: '#13162e' };
      brassButton(ctx, btn.x, btn.y, btn.w, btn.h, null, pressed, btnOpts);
      coinOnBrass(ctx, btn.x + 23 * s, btn.y + btn.h / 2 - oy, 10 * s, !afford);
      ctx.fillStyle = afford ? C.ink : 'rgba(217,195,155,0.62)';
      ctx.font = font(14 * s, 900); ctx.textAlign = 'left';
      ctx.fillText(String(ball.cost), btn.x + 36 * s, btn.y + btn.h / 2 + 1 - oy);
    }
  }

  drawToast(ctx, app, s) {
    const t = this.toast.t;
    const a = t < 0.15 ? t / 0.15 : t > 1.2 ? Math.max(0, (1.6 - t) / 0.4) : 1;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = font(14 * s, 700);
    const tw = ctx.measureText(this.toast.text).width + 32 * s;
    const x = (app.w - tw) / 2, y = app.h - app.safeBottom - 54 * s;
    ctx.fillStyle = 'rgba(8,10,32,0.92)';
    roundRect(ctx, x, y, tw, 36 * s, 18 * s); ctx.fill();
    ctx.fillStyle = C.cream; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(this.toast.text, app.w / 2, y + 18 * s + 1);
    ctx.restore();
  }
}
