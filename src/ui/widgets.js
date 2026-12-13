// 通用绘制组件：深蓝玻璃面板、黄铜按钮、玻璃弹珠、带描边的文字、货币栏、进度条。
// 全部用 Canvas 2D 代码绘制，不依赖任何图片素材。
//
// 整体风格是「深夜星空 + 黄铜」：面板是深蓝色的玻璃，描边和主按钮是黄铜色，
// 与对局里的夜空是同一套颜色。

import { C, font, RADIUS } from './theme.js';
import { TAU, clamp, Ease } from '../core/math.js';

export function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

// 圆角矩形裁剪
export function clipRound(ctx, x, y, w, h, r) {
  roundRect(ctx, x, y, w, h, r);
  ctx.clip();
}

// 面板：深蓝玻璃 + 黄铜描边。
// 函数名还叫 woodPanel（早期是木纹面板），调用方不用改。
// opts: radius 圆角；shadow=false 不画投影；top / bottom 渐变色；stroke 指定纯色描边；
//       rim / rimBottom 描边渐变；rimWidth 描边粗细；rivets=true 四角加铆钉
export function woodPanel(ctx, x, y, w, h, opts) {
  const o = opts || {};
  const r = o.radius == null ? RADIUS.panel : o.radius;
  ctx.save();
  if (o.shadow !== false) {
    ctx.shadowColor = 'rgba(2,4,16,0.62)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 6;
    ctx.fillStyle = 'rgba(2,4,16,0.6)';
    roundRect(ctx, x, y, w, h, r);
    ctx.fill();
    ctx.shadowColor = 'rgba(0,0,0,0)';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
  }
  // 玻璃底
  const g = ctx.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, o.top || C.panel);
  g.addColorStop(1, o.bottom || C.panelDark);
  ctx.fillStyle = g;
  roundRect(ctx, x, y, w, h, r);
  ctx.fill();
  ctx.save();
  clipRound(ctx, x, y, w, h, r);
  // 顶部柔光
  const sheenH = Math.min(h, 84);
  const sheen = ctx.createLinearGradient(x, y, x, y + sheenH);
  sheen.addColorStop(0, 'rgba(255,255,255,0.12)');
  sheen.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(x, y, w, sheenH);
  // 底部压暗
  const footH = Math.min(h, 26);
  const foot = ctx.createLinearGradient(x, y + h - footH, x, y + h);
  foot.addColorStop(0, 'rgba(4,6,22,0)');
  foot.addColorStop(1, 'rgba(4,6,22,0.38)');
  ctx.fillStyle = foot;
  ctx.fillRect(x, y + h - footH, w, footH);
  ctx.restore();
  // 描边：上亮下暗的黄铜
  if (o.stroke) {
    ctx.strokeStyle = o.stroke;
  } else {
    const rim = ctx.createLinearGradient(x, y, x, y + h);
    rim.addColorStop(0, o.rim || 'rgba(243,207,109,0.9)');
    rim.addColorStop(1, o.rimBottom || 'rgba(150,108,34,0.55)');
    ctx.strokeStyle = rim;
  }
  ctx.lineWidth = o.rimWidth || 1.5;
  roundRect(ctx, x + 0.75, y + 0.75, w - 1.5, h - 1.5, r);
  ctx.stroke();
  if (o.rivets) rivets(ctx, x, y, w, h, r);
  ctx.restore();
}

// 四角铆钉：黄铜钉头坐在一个深色底座上
export function rivets(ctx, x, y, w, h, r) {
  const d = 13;
  const pts = [[x + d, y + d], [x + w - d, y + d], [x + d, y + h - d], [x + w - d, y + h - d]];
  for (const [px, py] of pts) {
    ctx.fillStyle = 'rgba(6,8,26,0.7)';
    ctx.beginPath(); ctx.arc(px, py, 5.5, 0, TAU); ctx.fill();
    const g = ctx.createRadialGradient(px - 1.5, py - 1.5, 0.5, px, py, 4.5);
    g.addColorStop(0, '#fff0b8');
    g.addColorStop(0.55, C.brassLight);
    g.addColorStop(1, C.brassDark);
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(px, py, 3.8, 0, TAU); ctx.fill();
  }
}

// 黄铜主按钮。state: 0 松开，1 按下。
export function brassButton(ctx, x, y, w, h, label, state, opts) {
  const o = opts || {};
  const s = o.scale || 1;
  const pressed = state === 1;
  const depth = pressed ? 1 : 4;
  const oy = pressed ? 3 : 0;
  const radius = o.radius == null ? RADIUS.button * s : o.radius;
  ctx.save();
  // 松开时在按钮下面画一层投影
  if (!pressed) {
    ctx.fillStyle = 'rgba(2,4,16,0.42)';
    roundRect(ctx, x + 1, y + depth + 3, w, h, radius);
    ctx.fill();
  }
  // 厚边
  ctx.fillStyle = o.side || '#8a5c12';
  roundRect(ctx, x, y + depth, w, h, radius);
  ctx.fill();
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 2;
  ctx.stroke();
  // 按钮面：三段渐变，顶部最亮
  const g = ctx.createLinearGradient(x, y + oy, x, y + oy + h);
  g.addColorStop(0, o.top || '#fff0b0');
  g.addColorStop(0.45, o.top ? shade(o.top, -0.14) : '#f6c44c');
  g.addColorStop(1, o.bottom || '#d1931f');
  ctx.fillStyle = g;
  roundRect(ctx, x, y + oy, w, h, radius);
  ctx.fill();
  ctx.save();
  clipRound(ctx, x, y + oy, w, h, radius);
  // 上半部分的高光
  const gl = ctx.createLinearGradient(x, y + oy, x, y + oy + h * 0.55);
  gl.addColorStop(0, 'rgba(255,255,255,0.5)');
  gl.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gl;
  ctx.fillRect(x, y + oy, w, h * 0.55);
  ctx.restore();
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = 2;
  roundRect(ctx, x, y + oy, w, h, radius);
  ctx.stroke();
  // 内侧一圈亮线，让按钮面看起来有厚度
  ctx.strokeStyle = 'rgba(255,255,255,0.38)';
  ctx.lineWidth = 1;
  roundRect(ctx, x + 3, y + oy + 3, w - 6, h - 6, Math.max(2, radius - 3));
  ctx.stroke();
  if (label) {
    ctx.fillStyle = o.textColor || C.ink;
    ctx.font = font(o.size || 18, 900, s);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + w / 2, y + oy + h / 2 + 1);
  }
  ctx.restore();
}

// 次级按钮：深蓝玻璃面 + 黄铜描边。函数名沿用旧名。
export function woodButton(ctx, x, y, w, h, label, state, opts) {
  const o = opts || {};
  const pressed = state === 1;
  const oy = pressed ? 2 : 0;
  const radius = o.radius == null ? RADIUS.button : o.radius;
  ctx.save();
  if (!pressed) {
    ctx.fillStyle = 'rgba(2,4,16,0.4)';
    roundRect(ctx, x + 1, y + 4, w, h, radius);
    ctx.fill();
  }
  const g = ctx.createLinearGradient(x, y + oy, x, y + oy + h);
  g.addColorStop(0, pressed ? '#1c2256' : '#36408c');
  g.addColorStop(1, pressed ? '#10143a' : '#1a2052');
  ctx.fillStyle = g;
  roundRect(ctx, x, y + oy, w, h, radius);
  ctx.fill();
  ctx.save();
  clipRound(ctx, x, y + oy, w, h, radius);
  ctx.fillStyle = 'rgba(255,255,255,0.09)';
  ctx.fillRect(x, y + oy, w, h * 0.45);
  ctx.restore();
  ctx.strokeStyle = o.stroke || C.brass;
  ctx.lineWidth = 1.5;
  roundRect(ctx, x + 0.75, y + oy + 0.75, w - 1.5, h - 1.5, radius);
  ctx.stroke();
  if (label) {
    ctx.fillStyle = C.cream;
    ctx.font = font(o.size || 16, 700);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + w / 2, y + oy + h / 2 + 1);
  }
  ctx.restore();
}

// 圆角的玻璃小按钮：返回、设置、关闭这一类图标按钮。icon 画在正中间
export function glassButton(ctx, x, y, w, h, pressed, icon, iconColor, s) {
  const k = s || 1;
  const oy = pressed ? 2 : 0;
  const r = Math.min(w, h) * 0.3;
  const g = ctx.createLinearGradient(0, y + oy, 0, y + oy + h);
  g.addColorStop(0, pressed ? '#4a56b0' : '#36408c');
  g.addColorStop(1, pressed ? '#252d66' : '#1a2052');
  ctx.fillStyle = g;
  roundRect(ctx, x, y + oy, w, h, r);
  ctx.fill();
  ctx.strokeStyle = C.brass;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1;
  roundRect(ctx, x + 3 * k, y + oy + 3 * k, w - 6 * k, h - 6 * k, Math.max(2, r - 3 * k));
  ctx.stroke();
  if (icon) drawChipIcon(ctx, icon, x + w / 2, y + oy + h / 2, iconColor ? 11 * k : 0, iconColor);
  return oy;
}

// 带描边与错位阴影的文字
export function outlinedText(ctx, text, x, y, size, color, opts) {
  const o = opts || {};
  ctx.save();
  ctx.font = font(size, o.weight || 800, o.scale);
  ctx.textAlign = o.align || 'center';
  ctx.textBaseline = o.baseline || 'middle';
  const line = o.line == null ? Math.max(2, size * 0.1) : o.line;
  if (o.shadow !== false) {
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillText(text, x, y + Math.max(1, size * 0.07));
  }
  if (line > 0) {
    ctx.lineJoin = 'round';
    ctx.lineWidth = line;
    ctx.strokeStyle = o.stroke || C.ink;
    ctx.strokeText(text, x, y);
  }
  ctx.fillStyle = color || C.cream;
  ctx.fillText(text, x, y);
  ctx.restore();
}

// 标题：黄铜渐变的字面 + 深色描边 + 向下的投影。各个页面的标题都用它，保证风格一致
export function titleText(ctx, text, x, y, size) {
  ctx.save();
  ctx.font = font(size, 900);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.fillStyle = 'rgba(2,4,16,0.7)';
  ctx.fillText(text, x, y + Math.max(2, size * 0.09));
  ctx.lineWidth = Math.max(4, size * 0.2);
  ctx.strokeStyle = '#0a0c22';
  ctx.strokeText(text, x, y);
  const g = ctx.createLinearGradient(0, y - size * 0.5, 0, y + size * 0.5);
  g.addColorStop(0, '#fff6cf');
  g.addColorStop(0.5, C.brassLight);
  g.addColorStop(1, '#c98a1e');
  ctx.fillStyle = g;
  ctx.fillText(text, x, y);
  ctx.restore();
}

// 货币栏：一颗玻璃胶囊，左边是图标，右边是数字。返回它的宽度
export function chip(ctx, x, y, h, icon, text, s, fixedW) {
  ctx.save();
  ctx.font = font(15 * s, 800);
  const w = fixedW || (30 * s + ctx.measureText(text).width + 16 * s);
  const g = ctx.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, 'rgba(40,48,110,0.92)');
  g.addColorStop(1, 'rgba(14,18,50,0.92)');
  ctx.fillStyle = g;
  roundRect(ctx, x, y, w, h, h / 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(243,207,109,0.6)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  // 图标坐在一个更深的圆底上
  ctx.fillStyle = 'rgba(6,8,26,0.6)';
  ctx.beginPath(); ctx.arc(x + h / 2, y + h / 2, h * 0.38, 0, TAU); ctx.fill();
  drawChipIcon(ctx, icon, x + h / 2, y + h / 2, h * 0.26);
  ctx.fillStyle = icon === 'coin' ? C.brassLight : C.gemBlue;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + h + 4 * s, y + h / 2 + 1);
  ctx.restore();
  return w;
}

// 图标由 widgets 调用会形成循环依赖，所以这里放一个最小的转发：真正的图标在 icons.js 里。
// chip() 接受一个已经画好的图标函数由调用方传入时更灵活，这里用延迟绑定避免循环引用。
let iconDrawer = null;
export function bindChipIcon(fn) { iconDrawer = fn; }
function drawChipIcon(ctx, icon, x, y, s, color) {
  if (iconDrawer && s > 0) iconDrawer(ctx, icon, x, y, s, color);
}

// 图标底座：一个深色圆盘加一圈彩色描边，图标画在它上面
export function medallion(ctx, x, y, r, color, glow) {
  ctx.save();
  if (glow) {
    const gl = ctx.createRadialGradient(x, y, r * 0.4, x, y, r * 1.9);
    gl.addColorStop(0, glow);
    gl.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gl;
    ctx.fillRect(x - r * 1.9, y - r * 1.9, r * 3.8, r * 3.8);
  }
  const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.4, r * 0.1, x, y, r);
  g.addColorStop(0, 'rgba(58,70,150,0.95)');
  g.addColorStop(1, 'rgba(8,10,32,0.95)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  ctx.strokeStyle = color || C.brass;
  ctx.lineWidth = Math.max(1.2, r * 0.09);
  ctx.stroke();
  ctx.restore();
}

// 分隔线：两头渐隐的黄铜细线，中间一颗菱形
export function divider(ctx, x, y, w, s) {
  ctx.save();
  const g = ctx.createLinearGradient(x, y, x + w, y);
  g.addColorStop(0, 'rgba(243,207,109,0)');
  g.addColorStop(0.5, 'rgba(243,207,109,0.7)');
  g.addColorStop(1, 'rgba(243,207,109,0)');
  ctx.fillStyle = g;
  ctx.fillRect(x, y - 0.5, w, 1);
  const d = 4 * s;
  ctx.fillStyle = C.brassLight;
  ctx.beginPath();
  ctx.moveTo(x + w / 2, y - d); ctx.lineTo(x + w / 2 + d, y); ctx.lineTo(x + w / 2, y + d); ctx.lineTo(x + w / 2 - d, y);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

// 玻璃弹珠。core 是内芯色。
export function marble(ctx, x, y, r, core) {
  ctx.save();
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.35, core);
  g.addColorStop(1, shade(core, -0.45));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
  // 玻璃内的彩色纹路
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = shade(core, -0.2);
  ctx.beginPath();
  ctx.ellipse(x + r * 0.15, y + r * 0.2, r * 0.45, r * 0.28, -0.6, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = 'rgba(6,8,26,0.6)';
  ctx.lineWidth = Math.max(1, r * 0.12);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.beginPath();
  ctx.ellipse(x - r * 0.38, y - r * 0.42, r * 0.22, r * 0.13, -0.7, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.beginPath();
  ctx.arc(x + r * 0.35, y + r * 0.4, r * 0.1, 0, TAU);
  ctx.fill();
  ctx.restore();
}

// 颜色明暗调整：amount 为正变亮，为负变暗
export function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  if (amount >= 0) {
    r += (255 - r) * amount; g += (255 - g) * amount; b += (255 - b) * amount;
  } else {
    r *= 1 + amount; g *= 1 + amount; b *= 1 + amount;
  }
  return 'rgb(' + Math.round(clamp(r, 0, 255)) + ',' + Math.round(clamp(g, 0, 255)) + ',' + Math.round(clamp(b, 0, 255)) + ')';
}

// 游戏标题：四个字排成一道浅拱，字面是黄铜渐变，带深色描边和投影
export function arcText(ctx, text, cx, y, size, color) {
  ctx.save();
  ctx.font = font(size, 900);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  const chars = Array.from(text);
  const step = size * 1.1;
  const x0 = cx - step * (chars.length - 1) / 2;
  chars.forEach((ch, i) => {
    const k = i - (chars.length - 1) / 2;
    ctx.save();
    ctx.translate(x0 + i * step, y - Math.cos(k * 0.75) * size * 0.34);
    ctx.rotate(k * 0.1);
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillText(ch, 0, size * 0.11);
    ctx.lineWidth = size * 0.17;
    ctx.strokeStyle = '#0a0c22';
    ctx.strokeText(ch, 0, 0);
    if (color) {
      ctx.fillStyle = color;
    } else {
      const g = ctx.createLinearGradient(0, -size * 0.5, 0, size * 0.5);
      g.addColorStop(0, '#fff8d8');
      g.addColorStop(0.5, C.brassLight);
      g.addColorStop(1, '#c98a1e');
      ctx.fillStyle = g;
    }
    ctx.fillText(ch, 0, 0);
    ctx.restore();
  });
  ctx.restore();
}

// 进度条：深色凹槽 + 带高光的填充
export function progressBar(ctx, x, y, w, h, ratio, fillColor, opts) {
  const o = opts || {};
  const k = clamp(ratio, 0, 1);
  ctx.fillStyle = 'rgba(6,8,28,0.78)';
  roundRect(ctx, x, y, w, h, h / 2);
  ctx.fill();
  if (k > 0) {
    ctx.save();
    clipRound(ctx, x, y, w, h, h / 2);
    const fw = Math.max(h, w * k);
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, shade(fillColor, 0.45));
    g.addColorStop(1, fillColor);
    ctx.fillStyle = g;
    ctx.fillRect(x, y, fw, h);
    ctx.fillStyle = 'rgba(255,255,255,0.34)';
    ctx.fillRect(x, y, fw, h * 0.42);
    ctx.restore();
  }
  if (o.frame !== false) {
    ctx.strokeStyle = o.frameColor || 'rgba(201,150,46,0.7)';
    ctx.lineWidth = 1.2;
    roundRect(ctx, x + 0.6, y + 0.6, w - 1.2, h - 1.2, h / 2);
    ctx.stroke();
  }
}

// 统计文字宽度
export function textWidth(ctx, text, size, weight, scale) {
  ctx.font = font(size, weight, scale);
  return ctx.measureText(String(text)).width;
}

// 文字超宽时自动缩小
export function fitText(ctx, text, maxWidth, size, weight, scale) {
  let s = size;
  while (s > 9 && textWidth(ctx, text, s, weight, scale) > maxWidth) s -= 1;
  return s;
}

// 入场动效的缩放与透明度：t 从 0 到 1
export function popIn(t) {
  return { scale: 0.9 + 0.1 * Ease.outBack(clamp(t, 0, 1)), alpha: clamp(t * 2.5, 0, 1) };
}

// 按宽度把文字拆成多行。中文按字断开，英文和数字尽量不拆开。
// 返回每行的文字。maxLines 给定时，超出的部分以省略号结尾。
export function wrapText(ctx, text, maxWidth, maxLines) {
  const lines = [];
  let line = '';
  const tokens = String(text).match(/[A-Za-z0-9%.]+|[\s]|./gu) || [];
  for (const tok of tokens) {
    const next = line + tok;
    if (line && ctx.measureText(next).width > maxWidth) {
      lines.push(line);
      line = tok.trimStart();
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  if (maxLines && lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    let last = kept[maxLines - 1];
    while (last.length > 1 && ctx.measureText(last + '…').width > maxWidth) last = last.slice(0, -1);
    kept[maxLines - 1] = last + '…';
    return kept;
  }
  return lines;
}

// 绘制多行文字，返回用掉的宽度与高度
export function drawLines(ctx, lines, x, y, lineHeight, align) {
  const w = Math.max(0, ...lines.map(l => ctx.measureText(l).width));
  ctx.textAlign = align || 'left';
  ctx.textBaseline = 'middle';
  lines.forEach((l, i) => ctx.fillText(l, x, y + lineHeight * (i + 0.5)));
  return { w, h: lineHeight * lines.length };
}
