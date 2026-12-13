// 夜空背景：主页、各个列表页和对局共用同一片天，保证整个游戏看起来是一个整体。
// 渐变 + 星云 + 会闪烁的星点 + 四周压暗。星点的位置固定（按屏幕尺寸缓存），每帧只改变亮度。

import { C } from './theme.js';
import { Rng } from '../core/rng.js';
import { TAU } from '../core/math.js';

const fields = new Map();

// 某个屏幕尺寸下的星点。位置、亮度、闪烁节奏都由固定种子生成，刷新页面也不会变
function starField(w, h) {
  const key = Math.round(w) + 'x' + Math.round(h);
  if (fields.has(key)) return fields.get(key);
  const rng = new Rng(20240917);
  const n = Math.max(40, Math.min(170, Math.round(w * h / 3600)));
  const stars = [];
  for (let i = 0; i < n; i++) {
    const r = 0.6 + Math.pow(rng.next(), 2.4) * 1.6;
    const tint = rng.next();
    stars.push({
      x: rng.next(), y: rng.next() * 0.94,
      r,
      a: 0.3 + rng.next() * 0.6,
      sp: 0.5 + rng.next() * 2.4,
      ph: rng.next() * TAU,
      color: tint < 0.16 ? '#ffe6ad' : tint < 0.5 ? '#cfe2ff' : '#ffffff',
      big: r > 1.55,
    });
  }
  if (fields.size > 12) fields.clear();
  fields.set(key, stars);
  return stars;
}

// opts.nebula / opts.vignette 设为 false 可以关掉星云或四周压暗
export function nightSky(ctx, w, h, t, opts) {
  const o = opts || {};
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, C.skyTop);
  g.addColorStop(0.55, C.skyMid);
  g.addColorStop(1, C.skyBottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  if (o.nebula !== false) {
    const nebula = (x, y, r, color) => {
      const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, color);
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rg;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    };
    nebula(w * 0.16, h * 0.2, h * 0.4, 'rgba(104,74,196,0.24)');
    nebula(w * 0.88, h * 0.48, h * 0.36, 'rgba(38,128,172,0.17)');
    nebula(w * 0.42, h * 0.88, h * 0.42, 'rgba(176,72,134,0.17)');
  }

  const stars = starField(w, h);
  for (const s of stars) {
    const tw = 0.62 + Math.sin(t * s.sp + s.ph) * 0.38;
    ctx.globalAlpha = s.a * tw;
    ctx.fillStyle = s.color;
    const x = s.x * w, y = s.y * h;
    if (s.big) {
      // 亮星画成带星芒的十字
      ctx.beginPath(); ctx.arc(x, y, s.r * 0.75, 0, TAU); ctx.fill();
      ctx.fillRect(x - s.r * 2.4, y - 0.4, s.r * 4.8, 0.8);
      ctx.fillRect(x - 0.4, y - s.r * 2.4, 0.8, s.r * 4.8);
    } else {
      ctx.fillRect(x - s.r / 2, y - s.r / 2, s.r, s.r);
    }
  }
  ctx.globalAlpha = 1;

  if (o.vignette !== false) {
    const v = ctx.createRadialGradient(w / 2, h * 0.45, Math.min(w, h) * 0.36, w / 2, h * 0.5, Math.max(w, h) * 0.78);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(2,3,12,0.58)');
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, w, h);
  }
}
