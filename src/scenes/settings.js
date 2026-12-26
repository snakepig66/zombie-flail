// 设置页：音乐、音效、震动的开关，操作方式的两段式选择，以及重新开始（清空存档）。

import { C, font, scaleOf } from '../ui/theme.js';
import { woodPanel, brassButton, woodButton, roundRect, fitText } from '../ui/widgets.js';
import { PageFrame, showToast, updateToast, drawToast } from './pageFrame.js';

// 前三行是开关，第四行是操作方式
const TOGGLES = ['music', 'sfx', 'vibrate'];
const ROW_KEYS = ['music', 'sfx', 'vibrate', 'control'];
// 操作方式的两段。w 是 375 宽基准下各自的宽度，实际宽度再乘以缩放系数
const SEGMENTS = [
  { key: 'stick', label: '摇杆', w: 58 },
  { key: 'direct', label: '直接按住', w: 84 },
];
const CONTROL_TITLE = '操作方式';
const CONTROL_NOTE = '摇杆：手指不挡画面；直接按住：手指在哪，脑子就在哪';

export class Settings {
  constructor() {
    this.frame = new PageFrame('设置');
    this.press = null;
    this.confirming = false;    // 是否正在确认清空存档
  }

  enter() { this.press = null; this.toast = null; this.confirming = false; }

  // 四行的位置：前三行开关的位置和大小与原来一模一样；第四行「操作方式」高一行（84 而不是 72），
  // 因为说明文字要占满整行宽度，两段式选择只能放在标题那一行的右侧
  rows(app) {
    const b = this.frame.body(app);
    const s = scaleOf(app.w, app.h);
    return ROW_KEYS.map((key, i) => ({ key, x: b.x, y: b.y + i * 84 * s, w: b.w, h: (key === 'control' ? 84 : 72) * s }));
  }

  // 「操作方式」那一行里两段的位置：右对齐，离右边缘和开关一样是 18
  segments(app) {
    const r = this.rows(app)[TOGGLES.length];
    const s = scaleOf(app.w, app.h);
    const total = SEGMENTS.reduce((n, g) => n + g.w, 0) * s;
    let x = r.x + r.w - 18 * s - total;
    return SEGMENTS.map(g => {
      const seg = { key: g.key, label: g.label, x, y: r.y + 9 * s, w: g.w * s, h: 34 * s };
      x += g.w * s;
      return seg;
    });
  }

  // 暴走释放方式行（不改变 rows() 以保持原有单测断言兼容）
  overdriveRow(app) {
    const b = this.frame.body(app);
    const s = scaleOf(app.w, app.h);
    return { x: b.x, y: b.y + 344 * s, w: b.w, h: 44 * s };
  }

  // 「重新开始」按钮：排在暴走方式行下面（320x568 下仍完整留在版本信息上方）
  resetBtn(app) {
    const b = this.frame.body(app);
    const s = scaleOf(app.w, app.h);
    return { x: b.x + 20 * s, y: b.y + 398 * s, w: b.w - 40 * s, h: 44 * s };
  }

  update(dt) { updateToast(this, dt); }

  onPress(x, y) {
    const app = this.app;
    if (this.frame.onDown(app, x, y)) { this.press = 'back'; return; }
    this.press = null;
    const hit = (r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
    // 先认两段式选择：点的是哪一段就记哪一段
    for (const g of this.segments(app)) if (hit(g)) { this.press = 'seg:' + g.key; return; }
    for (const r of this.rows(app)) if (hit(r)) { this.press = r.key === 'control' ? null : r.key; return; }
    if (hit(this.overdriveRow(app))) { this.press = 'overdriveMode'; return; }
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
    const rows = this.rows(app);
    const seg = p.indexOf('seg:') === 0 ? this.segments(app).find(g => g.key === p.slice(4)) : null;
    if (p === 'music' && hit(rows[0])) {
      st.music = !st.music;
      app.music.setEnabled(st.music);
      app.sound.uiTap();
    } else if (p === 'sfx' && hit(rows[1])) {
      st.sfx = !st.sfx;
      app.sound.enabled = true;
      app.sound.uiTap();
      app.sound.enabled = st.sfx;
    } else if (p === 'vibrate' && hit(rows[2])) {
      st.vibrate = !st.vibrate;
      app.sound.uiTap();
      app.vibrate('medium');
    } else if (seg && hit(seg)) {
      // 操作方式：点哪一段就设成哪个值
      st.control = seg.key;
      app.sound.uiTap();
    } else if (p === 'overdriveMode' && hit(this.overdriveRow(app))) {
      st.overdriveMode = st.overdriveMode === 'manual' ? 'auto' : 'manual';
      app.sound.uiTap();
      showToast(this, st.overdriveMode === 'manual' ? '暴走已设为手动释放' : '暴走已设为自动释放');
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
    const s = scaleOf(app.w, app.h);
    this.frame.drawTop(ctx, app);
    const st = app.save.data.settings;
    const labels = { music: '背景音乐', sfx: '游戏音效', vibrate: '震动反馈' };
    const notes = { music: '界面和对局各有不同的曲子', sfx: '链锤命中、暴击和升级的声音', vibrate: '暴击、升级和打倒僵尸王时震动' };
    const rows = this.rows(app);
    for (const r of rows.slice(0, TOGGLES.length)) this.row(ctx, r, labels[r.key], notes[r.key], st[r.key], s);
    this.controlRow(ctx, rows[TOGGLES.length], st.control, s);
    // 暴走释放方式切换行
    const od = this.overdriveRow(app);
    const manual = st.overdriveMode === 'manual';
    woodPanel(ctx, od.x, od.y, od.w, od.h, { radius: 12, shadow: false, top: manual ? '#28446c' : undefined, bottom: manual ? '#152244' : undefined });
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = C.cream; ctx.font = font(14 * s, 800);
    ctx.fillText('暴走释放', od.x + 18 * s, od.y + od.h / 2 + 0.5);
    ctx.textAlign = 'right';
    ctx.fillStyle = manual ? '#8fe3ff' : C.brassLight; ctx.font = font(12.5 * s, 800);
    ctx.fillText(manual ? '手动（右下角按钮）' : '自动（满槽立即触发）', od.x + od.w - 18 * s, od.y + od.h / 2 + 0.5);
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
    const hasCloud = typeof window !== 'undefined' && typeof window.__zfCloudPush === 'function';
    ctx.fillText(hasCloud ? '进度保存在本机与云端（匿名同步）' : '进度只保存在这台设备上', app.w / 2, rb.y + rb.h + 24 * s);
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

  // 「操作方式」行：左边标题加一行说明，右边是两段式选择。
  // 选中的那段是黄铜色，没选中的那段是深蓝色，按住时往下压一点
  controlRow(ctx, r, value, s) {
    woodPanel(ctx, r.x, r.y, r.w, r.h, { radius: 14, shadow: false });
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = C.cream;
    ctx.font = font(17 * s, 800);
    ctx.fillText(CONTROL_TITLE, r.x + 20 * s, r.y + 26 * s);
    // 说明文字占满整行宽度（两段式选择只占右上方），太宽时自动缩小字号
    ctx.fillStyle = C.creamDim;
    ctx.font = font(fitText(ctx, CONTROL_NOTE, r.w - 40 * s, 12, 400, s), 400, s);
    ctx.fillText(CONTROL_NOTE, r.x + 20 * s, r.y + 58 * s);
    const segs = this.segments(this.app);
    for (const g of segs) {
      const on = value === g.key;
      const pressed = this.press === 'seg:' + g.key;
      const oy = pressed ? 2 * s : 0;
      const bg = ctx.createLinearGradient(0, g.y + oy, 0, g.y + oy + g.h);
      if (on) { bg.addColorStop(0, '#f3cf6d'); bg.addColorStop(1, '#b07a1c'); }
      else { bg.addColorStop(0, '#2a3370'); bg.addColorStop(1, '#141a44'); }
      ctx.fillStyle = bg;
      roundRect(ctx, g.x, g.y + oy, g.w, g.h, 10 * s); ctx.fill();
      ctx.strokeStyle = on ? C.brassLight : 'rgba(120,128,190,0.5)';
      ctx.lineWidth = on ? 2 : 1.5;
      roundRect(ctx, g.x, g.y + oy, g.w, g.h, 10 * s); ctx.stroke();
      ctx.fillStyle = on ? C.ink : C.cream;
      ctx.font = font(fitText(ctx, g.label, g.w - 8 * s, 13, 800, s), 800, s);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(g.label, g.x + g.w / 2, g.y + oy + g.h / 2 + 1);
    }
  }
}
