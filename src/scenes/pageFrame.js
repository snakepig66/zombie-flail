// 列表页的公共框架：背景、顶栏（返回按钮、标题、货币）、可滚动的内容区。
// 天赋、链锤、任务、成就、签到这些页面都用它，避免每个页面各写一遍。

import { C, font, scaleOf, contentBox } from '../ui/theme.js';
import { chip, titleText, glassButton, roundRect } from '../ui/widgets.js';
import { nightSky } from '../ui/backdrop.js';
import { drawIcon } from '../ui/icons.js';
import { drawBackdrop } from '../ui/sprites.js';

export class PageFrame {
  constructor(title) {
    this.title = title;
    this.scroll = 0;
    this.maxScroll = 0;
    this.dragY = null;
    this.pressBack = false;
  }

  // 顶栏高度
  topH(app) { return app.safeTop + 96 * scaleOf(app.w, app.h); }

  backRect(app) {
    const s = scaleOf(app.w, app.h);
    const { side } = contentBox(app.w, s);
    return { x: side, y: app.safeTop + 52 * s, w: 40 * s, h: 40 * s };
  }

  // 内容区的范围
  body(app) {
    const s = scaleOf(app.w, app.h);
    const { side, cw } = contentBox(app.w, s);
    return { x: side, y: this.topH(app) + 8 * s, w: cw, h: app.h - app.safeBottom - this.topH(app) - 16 * s };
  }

  // 由页面设置内容总高度，用来限制滚动范围
  setContentHeight(h, app) {
    const b = this.body(app);
    this.maxScroll = Math.max(0, h - b.h);
    this.scroll = Math.min(this.scroll, this.maxScroll);
  }

  // 返回 true 表示这次触摸落在了返回按钮上
  onDown(app, x, y) {
    const r = this.backRect(app);
    this.pressBack = x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
    if (this.pressBack) return true;
    this.dragY = y;
    this.dragStartScroll = this.scroll;
    this.moved = false;
    return false;
  }

  // 返回 true 表示这次移动只是在滚动页面
  onMove(app, x, y) {
    if (this.dragY == null) return false;
    const dy = y - this.dragY;
    if (Math.abs(dy) > 8) this.moved = true;
    if (this.moved) {
      this.scroll = Math.max(0, Math.min(this.maxScroll, this.dragStartScroll - dy));
      return true;
    }
    return false;
  }

  onUp() {
    this.dragY = null;
    const wasBack = this.pressBack;
    this.pressBack = false;
    return wasBack;
  }

  // 把内容区限制在可见范围内，调用方绘制完内容后要调用 endClip
  beginClip(ctx, app) {
    const b = this.body(app);
    ctx.save();
    ctx.beginPath();
    ctx.rect(b.x - 4, b.y - 2, b.w + 8, b.h + 4);
    ctx.clip();
  }

  endClip(ctx) { ctx.restore(); }

  drawTop(ctx, app) {
    const w = app.w;
    const s = scaleOf(w, app.h);
    const top = app.safeTop;
    // 背景：主页背景图（压暗一层，界面才看得清）；没有图时和对局是同一片夜空
    if (!drawBackdrop(ctx, app.assets, 'bg_menu', w, app.h, 'rgba(8,10,30,0.55)')) nightSky(ctx, w, app.h, app.time);
    // 货币
    const d = app.save.data;
    const { side } = contentBox(w, s);
    this.chip(ctx, side, top + 10 * s, 34 * s, 'coin', d.coins, s);
    this.chip(ctx, side + 118 * s, top + 10 * s, 34 * s, 'gem', d.gems, s);
    // 返回按钮：深蓝玻璃的圆角方块，按住时下压并变亮
    const r = this.backRect(app);
    glassButton(ctx, r.x, r.y, r.w, r.h, this.pressBack, 'back', C.brassLight, s);
    // 标题
    titleText(ctx, this.title, w / 2, r.y + r.h / 2, 28 * s);
  }

  // 货币数字太长时用「万」缩写
  chipLabel(value) {
    return value >= 100000 ? (value / 10000).toFixed(1) + '万' : String(value);
  }

  chip(ctx, x, y, h, icon, value, s) {
    chip(ctx, x, y, h, icon, this.chipLabel(value), s);
  }
}

// 底部提示气泡：页面调用 showToast(scene, text) 后，在 update 里推进 t，在 draw 末尾调用 drawToast。
export function showToast(scene, text) {
  scene.toast = { text, t: 0 };
}

export function updateToast(scene, dt) {
  if (!scene.toast) return;
  scene.toast.t += dt;
  if (scene.toast.t > 1.6) scene.toast = null;
}

export function drawToast(ctx, app, scene) {
  if (!scene.toast) return;
  const s = scaleOf(app.w, app.h);
  const t = scene.toast.t;
  const a = t < 0.15 ? t / 0.15 : t > 1.2 ? Math.max(0, (1.6 - t) / 0.4) : 1;
  ctx.save();
  ctx.globalAlpha = a;
  ctx.font = font(14 * s, 700);
  const tw = ctx.measureText(scene.toast.text).width + 32 * s;
  const x = (app.w - tw) / 2, y = app.h - app.safeBottom - 54 * s;
  const bg = ctx.createLinearGradient(0, y, 0, y + 36 * s);
  bg.addColorStop(0, '#36408c');
  bg.addColorStop(1, '#161c4c');
  ctx.fillStyle = bg;
  roundRect(ctx, x, y, tw, 36 * s, 18 * s);
  ctx.fill();
  ctx.strokeStyle = 'rgba(243,207,109,0.7)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.fillStyle = C.cream;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(scene.toast.text, app.w / 2, y + 18 * s + 1);
  ctx.restore();
}
