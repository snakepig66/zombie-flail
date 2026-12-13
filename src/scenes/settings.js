// 设置页：音乐、音效、震动的开关，以及重新开始（清空存档）。

import { C, font, scaleOf } from '../ui/theme.js';
import { woodPanel, brassButton, woodButton, roundRect } from '../ui/widgets.js';
import { PageFrame, showToast, updateToast, drawToast } from './pageFrame.js';

export class Settings {
  constructor() {
    this.frame = new PageFrame('设置');
    this.press = null;
    this.confirming = false;    // 是否正在确认清空存档
  }

  enter() { this.press = null; this.toast = null; this.confirming = false; }

  // 开关行的位置
  rows(app) {
    const b = this.frame.body(app);
    const s = scaleOf(app.w);
    return ['music', 'sfx', 'vibrate'].map((key, i) => ({ key, x: b.x, y: b.y + i * 84 * s, w: b.w, h: 72 * s }));
  }

  resetBtn(app) {
    const b = this.frame.body(app);
    const s = scaleOf(app.w);
    return { x: b.x + 20 * s, y: b.y + 3 * 84 * s + 30 * s, w: b.w - 40 * s, h: 50 * s };
  }

  update(dt) { updateToast(this, dt); }

  onPress(x, y) {
    const app = this.app;
    if (this.frame.onDown(app, x, y)) { this.press = 'back'; return; }
    this.press = null;
    const hit = (r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
    for (const r of this.rows(app)) if (hit(r)) { this.press = r.key; return; }
    if (hit(this.resetBtn(app))) this.press = 'reset';
  }

  onMove(x, y) { this.frame.onMove(this.app, x, y); }

  onRelease(x, y) {
    const app = this.app;
    const p = this.press;
    this.press = null;
    const back = this.frame.onUp();
    if (back && p === 'back') { app.sound.uiBack(); app.go('home'); return; }
    if (!p || this.frame.moved) return;
    const hit = (r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
    const st = app.save.data.settings;
    if (p === 'music' && hit(this.rows(app)[0])) {
      st.music = !st.music;
      app.music.setEnabled(st.music);
      app.sound.uiTap();
    } else if (p === 'sfx' && hit(this.rows(app)[1])) {
      st.sfx = !st.sfx;
      app.sound.enabled = true;
      app.sound.uiTap();
      app.sound.enabled = st.sfx;
    } else if (p === 'vibrate' && hit(this.rows(app)[2])) {
      st.vibrate = !st.vibrate;
      app.sound.uiTap();
      app.vibrate('medium');
    } else if (p === 'reset' && hit(this.resetBtn(app))) {
      if (this.confirming) {
        app.save.reset();
        app.meta.ensureDay();
        app.music.setEnabled(app.save.data.settings.music);
        app.sound.enabled = app.save.data.settings.sfx;
        this.confirming = false;
        showToast(this, '已经重新开始');
        app.sound.uiBack();
      } else {
        this.confirming = true;
        app.sound.uiTap();
      }
    }
    app.save.mark();
    app.save.save();
  }

  draw(ctx) {
    const app = this.app;
    const s = scaleOf(app.w);
    this.frame.drawTop(ctx, app);
    const st = app.save.data.settings;
    const labels = { music: '背景音乐', sfx: '游戏音效', vibrate: '震动反馈' };
    const notes = { music: '界面和对局各有不同的曲子', sfx: '链锤命中、暴击和升级的声音', vibrate: '暴击、升级和打倒僵尸王时震动' };
    for (const r of this.rows(app)) this.row(ctx, r, labels[r.key], notes[r.key], st[r.key], s);
    // 清空存档
    const rb = this.resetBtn(app);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (this.confirming) {
      brassButton(ctx, rb.x, rb.y, rb.w, rb.h, '再点一次，确认清空全部进度', this.press === 'reset' ? 1 : 0, { size: 15 * s, top: '#ffb0a0', bottom: '#d9604e', side: '#7a2a1e' });
    } else {
      woodButton(ctx, rb.x, rb.y, rb.w, rb.h, '重新开始', this.press === 'reset' ? 1 : 0, { size: 15 * s });
    }
    ctx.fillStyle = C.creamDim;
    ctx.font = font(12 * s, 400);
    ctx.fillText('进度只保存在这台设备上', app.w / 2, rb.y + rb.h + 24 * s);
    // 底部：版本信息
    ctx.fillStyle = C.brass;
    ctx.font = font(13 * s, 700);
    ctx.fillText('向僵尸抡锤', app.w / 2, app.h - app.safeBottom - 54 * s);
    ctx.fillStyle = 'rgba(217,195,155,0.6)';
    ctx.font = font(12 * s, 400);
    ctx.fillText('版本 1.0.0', app.w / 2, app.h - app.safeBottom - 32 * s);
    drawToast(ctx, app, this);
  }

  row(ctx, r, label, note, on, s) {
    const pressed = this.press === r.key;
    woodPanel(ctx, r.x, r.y, r.w, r.h, { radius: 14, shadow: false, top: on ? '#3a4590' : undefined, bottom: on ? '#1c2258' : undefined });
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = C.cream;
    ctx.font = font(17 * s, 800);
    ctx.fillText(label, r.x + 20 * s, r.y + 26 * s);
    ctx.fillStyle = C.creamDim;
    ctx.font = font(12 * s, 400);
    ctx.fillText(note, r.x + 20 * s, r.y + 48 * s);
    // 玻璃胶囊开关：开是黄铜轨道加奶白滑块，关是深蓝轨道加灰蓝滑块
    const tw = 54 * s, th = 30 * s;
    const tx = r.x + r.w - tw - 18 * s, ty = r.y + (r.h - th) / 2 + (pressed ? 2 : 0);
    const kr = th / 2 - 3 * s;
    const tg = ctx.createLinearGradient(0, ty, 0, ty + th);
    if (on) { tg.addColorStop(0, '#f3cf6d'); tg.addColorStop(1, '#b07a1c'); }
    else { tg.addColorStop(0, '#2a3370'); tg.addColorStop(1, '#141a44'); }
    ctx.fillStyle = tg;
    roundRect(ctx, tx, ty, tw, th, th / 2); ctx.fill();
    // 内侧凹槽
    ctx.strokeStyle = 'rgba(6,8,26,0.55)';
    ctx.lineWidth = 1.5 * s;
    roundRect(ctx, tx + 2 * s, ty + 2 * s, tw - 4 * s, th - 4 * s, th / 2 - 2 * s); ctx.stroke();
    ctx.strokeStyle = on ? C.brassLight : 'rgba(120,128,190,0.5)';
    ctx.lineWidth = 2;
    roundRect(ctx, tx, ty, tw, th, th / 2); ctx.stroke();
    // 开关滑块
    const kx = on ? tx + tw - th / 2 : tx + th / 2;
    const kg = ctx.createRadialGradient(kx - 3 * s, ty + th / 2 - 3 * s, 1, kx, ty + th / 2, kr);
    kg.addColorStop(0, '#ffffff');
    kg.addColorStop(1, on ? '#fff3d6' : '#9aa4d6');
    ctx.fillStyle = kg;
    ctx.beginPath(); ctx.arc(kx, ty + th / 2, kr, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = on ? '#8a5c12' : '#2a3370';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
}
