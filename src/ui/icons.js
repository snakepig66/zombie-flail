// 图标：默认全部用 Canvas 路径绘制；技能图标有贴图（assets/icon_*.png）时改画贴图。
// draw(ctx, name, x, y, size, color)
import { TAU } from '../core/math.js';
import { C } from './theme.js';
import { shade, roundRect, bindChipIcon } from './widgets.js';

// ---- 贴图 ----
// 技能图标除了程序化画法，还有生图模型画的贴图，键名是 'icon_' + 图标名。
// 贴图还没加载好、加载失败或者压根没有时，一律退回下面的程序化画法，所以这里任何一步都不能抛错。
let iconAssets = null;

// 把图片素材（app.assets）交给图标模块；之后 drawIcon / drawRelicIcon 有对应贴图就画贴图
export function setIconAssets(assets) {
  iconAssets = assets || null;
}

// 这个图标有没有加载好的贴图（调用方想自己决定画贴图还是画别的图标时用）
export function hasIconTexture(name) {
  return !!iconTexture(name);
}

// 取一张加载好的贴图；尺寸不是正数的图当作没有
function iconTexture(name) {
  const assets = iconAssets;
  if (!assets || typeof assets.get !== 'function') return null;
  let img = null;
  try { img = assets.get('icon_' + name); } catch (e) { img = null; }
  if (!img) return null;
  const w = img.width, h = img.height;
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return null;
  return img;
}

// 画贴图：图片中心对准 (x, y)，等比缩放，最长边约为 2.4 × s，和程序化图标的视觉大小差不多。
// 贴图自带颜色，不跟 color / rarityColor 走。画了返回 true，没贴图返回 false。
// 坐标按调用方当前的变换算（这里不 translate），外层的平移、缩放、透明度照旧生效
function drawTexture(ctx, name, x, y, s) {
  const img = iconTexture(name);
  if (!img) return false;
  const k = (2.4 * s) / Math.max(img.width, img.height);
  const w = img.width * k, h = img.height * k;
  // 算不出有限的正数（比如 s 是 NaN）就不画贴图，交给程序化画法
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return false;
  ctx.drawImage(img, x - w / 2, y - h / 2, w, h);
  return true;
}

function path(ctx, pts, close) {
  ctx.beginPath();
  pts.forEach((p, i) => { if (i === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]); });
  if (close !== false) ctx.closePath();
}

// shade() 只认 #rrggbb 六位十六进制颜色。别的写法一律退回默认色，
// 免得颜色里混进 NaN 把画布搞崩
function safeColor(c, fallback) {
  return typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c : fallback;
}

// 链锤的锤头：一颗带短刺和铆钉的铁球，右上角一道高光。颜色跟着传进来的色走
function hammerHead(ctx, x, y, r, col) {
  const base = safeColor(col, '#ffb03a');
  const rr = Math.max(0.5, r);
  // 短刺：先画，锤头盖住它们的根部
  ctx.fillStyle = shade(base, -0.3);
  ctx.strokeStyle = C.ink;
  ctx.lineWidth = Math.max(0.6, rr * 0.09);
  const n = 8;
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + 0.39 + i * TAU / n;
    const c = Math.cos(a), sn = Math.sin(a), w = rr * 0.24;
    ctx.beginPath();
    ctx.moveTo(x + c * rr * 0.82 - sn * w, y + sn * rr * 0.82 + c * w);
    ctx.lineTo(x + c * rr * 1.3, y + sn * rr * 1.3);
    ctx.lineTo(x + c * rr * 0.82 + sn * w, y + sn * rr * 0.82 - c * w);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  const g = ctx.createRadialGradient(x - rr * 0.3, y - rr * 0.35, rr * 0.1, x, y, rr);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.3, shade(base, 0.2));
  g.addColorStop(1, shade(base, -0.5));
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, rr, 0, TAU); ctx.fill();
  ctx.strokeStyle = C.ink; ctx.lineWidth = Math.max(0.8, rr * 0.13); ctx.stroke();
  // 铆钉：太小的时候不画，免得糊成一团
  if (rr >= 5) {
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    for (const p of [[0.4, 0.32], [-0.12, 0.5], [0.46, -0.14]]) {
      ctx.beginPath(); ctx.arc(x + p[0] * rr, y + p[1] * rr, Math.max(0.7, rr * 0.09), 0, TAU); ctx.fill();
    }
  }
  // 右上角的一道高光
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = Math.max(0.7, rr * 0.13);
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(x, y, rr * 0.6, -1.2, -0.45); ctx.stroke();
}

// 一把锤子：木柄加铁锤头。rot 是整把锤子的朝向，锤头在柄的顶端
function hammerTool(ctx, x, y, s, col, rot) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  // 柄
  ctx.fillStyle = C.woodLight;
  roundRect(ctx, -s * 0.13, -s * 0.25, s * 0.26, s * 1.2, s * 0.1); ctx.fill();
  ctx.strokeStyle = C.ink; ctx.lineWidth = s * 0.1; ctx.stroke();
  // 锤头
  ctx.fillStyle = col;
  roundRect(ctx, -s * 0.7, -s * 0.85, s * 1.4, s * 0.62, s * 0.14); ctx.fill();
  ctx.strokeStyle = C.ink; ctx.lineWidth = s * 0.1; ctx.stroke();
  // 锤头上的一道高光
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  roundRect(ctx, -s * 0.56, -s * 0.76, s * 1.12, s * 0.15, s * 0.07); ctx.fill();
  ctx.restore();
}

// 以 (x, y) 为中心、s 为半径画图标
export function drawIcon(ctx, name, x, y, s, color) {
  // 有贴图就画贴图，后面的程序化画法一行都不走
  if (drawTexture(ctx, name, x, y, s)) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const ink = C.ink;
  switch (name) {
    case 'coin': {
      const g = ctx.createLinearGradient(0, -s, 0, s);
      g.addColorStop(0, '#ffe98a'); g.addColorStop(1, '#d99a1e');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0, 0, s, 0, TAU); ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = s * 0.16; ctx.stroke();
      ctx.strokeStyle = '#a86f10'; ctx.lineWidth = s * 0.12;
      ctx.beginPath(); ctx.arc(0, 0, s * 0.62, 0, TAU); ctx.stroke();
      // 中间一道高光
      ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = s * 0.12;
      ctx.beginPath(); ctx.arc(0, 0, s * 0.8, -2.3, -1.5); ctx.stroke();
      break;
    }
    case 'gem': {
      const g = ctx.createLinearGradient(0, -s, 0, s);
      g.addColorStop(0, '#b8ecff'); g.addColorStop(1, '#2a8fd6');
      ctx.fillStyle = g;
      path(ctx, [[0, -s], [s * 0.85, -s * 0.25], [0, s], [-s * 0.85, -s * 0.25]]);
      ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = s * 0.14; ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = s * 0.1;
      path(ctx, [[-s * 0.4, -s * 0.3], [0, -s * 0.6], [s * 0.4, -s * 0.3]], false); ctx.stroke();
      break;
    }
    case 'heart': {
      ctx.fillStyle = color || C.healRed;
      ctx.beginPath();
      ctx.moveTo(0, s * 0.85);
      ctx.bezierCurveTo(-s * 1.25, -s * 0.1, -s * 0.55, -s * 1.05, 0, -s * 0.35);
      ctx.bezierCurveTo(s * 0.55, -s * 1.05, s * 1.25, -s * 0.1, 0, s * 0.85);
      ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = s * 0.14; ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath(); ctx.ellipse(-s * 0.38, -s * 0.32, s * 0.2, s * 0.13, -0.6, 0, TAU); ctx.fill();
      break;
    }
    case 'pause': {
      ctx.fillStyle = C.cream;
      roundRect(ctx, -s * 0.62, -s * 0.8, s * 0.42, s * 1.6, s * 0.14); ctx.fill();
      roundRect(ctx, s * 0.2, -s * 0.8, s * 0.42, s * 1.6, s * 0.14); ctx.fill();
      break;
    }
    case 'play': {
      ctx.fillStyle = color || C.cream;
      path(ctx, [[-s * 0.55, -s * 0.8], [s * 0.8, 0], [-s * 0.55, s * 0.8]]);
      ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = s * 0.12; ctx.stroke();
      break;
    }
    case 'back': {
      ctx.strokeStyle = color || C.cream; ctx.lineWidth = s * 0.26;
      path(ctx, [[s * 0.35, -s * 0.7], [-s * 0.45, 0], [s * 0.35, s * 0.7]], false); ctx.stroke();
      break;
    }
    case 'close': {
      ctx.strokeStyle = color || C.cream; ctx.lineWidth = s * 0.24;
      path(ctx, [[-s * 0.6, -s * 0.6], [s * 0.6, s * 0.6]], false); ctx.stroke();
      path(ctx, [[s * 0.6, -s * 0.6], [-s * 0.6, s * 0.6]], false); ctx.stroke();
      break;
    }
    case 'gear': {
      ctx.fillStyle = color || C.brass;
      for (let i = 0; i < 8; i++) {
        ctx.save(); ctx.rotate(i * TAU / 8);
        roundRect(ctx, -s * 0.24, -s * 1.0, s * 0.48, s * 0.55, s * 0.07); ctx.fill();
        ctx.restore();
      }
      ctx.beginPath(); ctx.arc(0, 0, s * 0.7, 0, TAU); ctx.fill();
      // 中心挖一个通孔，看上去才是齿轮而不是太阳
      ctx.fillStyle = C.panelDeep;
      ctx.beginPath(); ctx.arc(0, 0, s * 0.36, 0, TAU); ctx.fill();
      ctx.strokeStyle = shade(safeColor(color, C.brass), -0.45); ctx.lineWidth = s * 0.08; ctx.stroke();
      break;
    }
    case 'trophy': {
      ctx.fillStyle = color || C.brassLight;
      path(ctx, [[-s * 0.6, -s * 0.9], [s * 0.6, -s * 0.9], [s * 0.45, s * 0.1], [0, s * 0.45], [-s * 0.45, s * 0.1]]);
      ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = s * 0.12; ctx.stroke();
      ctx.fillStyle = C.brassDark;
      roundRect(ctx, -s * 0.4, s * 0.5, s * 0.8, s * 0.22, s * 0.06); ctx.fill();
      roundRect(ctx, -s * 0.62, s * 0.76, s * 1.24, s * 0.24, s * 0.08); ctx.fill();
      // 两侧的把手
      ctx.strokeStyle = C.brass; ctx.lineWidth = s * 0.14;
      ctx.beginPath(); ctx.arc(-s * 0.72, -s * 0.35, s * 0.3, Math.PI * 0.5, Math.PI * 1.5); ctx.stroke();
      ctx.beginPath(); ctx.arc(s * 0.72, -s * 0.35, s * 0.3, -Math.PI * 0.5, Math.PI * 0.5); ctx.stroke();
      break;
    }
    case 'calendar': {
      ctx.fillStyle = C.cream;
      roundRect(ctx, -s * 0.9, -s * 0.75, s * 1.8, s * 1.6, s * 0.18); ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = s * 0.12; ctx.stroke();
      ctx.fillStyle = C.critRed;
      roundRect(ctx, -s * 0.9, -s * 0.75, s * 1.8, s * 0.5, s * 0.18); ctx.fill();
      ctx.fillRect(-s * 0.9, -s * 0.45, s * 1.8, s * 0.2);
      ctx.fillStyle = ink;
      roundRect(ctx, -s * 0.5, -s * 1.0, s * 0.16, s * 0.4, s * 0.06); ctx.fill();
      roundRect(ctx, s * 0.34, -s * 1.0, s * 0.16, s * 0.4, s * 0.06); ctx.fill();
      ctx.fillStyle = C.wood;
      for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) ctx.fillRect(-s * 0.55 + c * s * 0.42, s * 0.0 + r * s * 0.36, s * 0.22, s * 0.2);
      break;
    }
    case 'scroll': {
      ctx.fillStyle = color || '#f6e7c0';
      roundRect(ctx, -s * 0.7, -s * 0.9, s * 1.4, s * 1.8, s * 0.12); ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = s * 0.12; ctx.stroke();
      ctx.fillStyle = C.brass;
      roundRect(ctx, -s * 0.9, -s * 1.02, s * 1.8, s * 0.26, s * 0.1); ctx.fill();
      roundRect(ctx, -s * 0.9, s * 0.76, s * 1.8, s * 0.26, s * 0.1); ctx.fill();
      ctx.strokeStyle = '#a98a5c'; ctx.lineWidth = s * 0.1;
      for (let i = 0; i < 3; i++) { path(ctx, [[-s * 0.4, -s * 0.35 + i * s * 0.36], [s * 0.4, -s * 0.35 + i * s * 0.36]], false); ctx.stroke(); }
      break;
    }
    case 'ball': {
      // 链锤的锤头：调用方会传当前链锤的颜色
      hammerHead(ctx, 0, 0, s * 0.95, color);
      break;
    }
    case 'up': {
      ctx.fillStyle = color || C.hpGreen;
      path(ctx, [[0, -s * 0.8], [s * 0.75, s * 0.2], [s * 0.28, s * 0.2], [s * 0.28, s * 0.85], [-s * 0.28, s * 0.85], [-s * 0.28, s * 0.2], [-s * 0.75, s * 0.2]]);
      ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = s * 0.1; ctx.stroke();
      break;
    }
    case 'check': {
      ctx.strokeStyle = color || C.hpGreen; ctx.lineWidth = s * 0.28;
      path(ctx, [[-s * 0.7, s * 0.05], [-s * 0.2, s * 0.6], [s * 0.75, -s * 0.6]], false); ctx.stroke();
      break;
    }
    case 'lock': {
      ctx.fillStyle = C.brass;
      roundRect(ctx, -s * 0.75, -s * 0.1, s * 1.5, s * 1.1, s * 0.18); ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = s * 0.12; ctx.stroke();
      ctx.strokeStyle = '#dcd3c0'; ctx.lineWidth = s * 0.22;
      ctx.beginPath(); ctx.arc(0, -s * 0.2, s * 0.5, Math.PI, 0); ctx.stroke();
      ctx.fillStyle = ink;
      ctx.beginPath(); ctx.arc(0, s * 0.4, s * 0.15, 0, TAU); ctx.fill();
      ctx.fillRect(-s * 0.07, s * 0.4, s * 0.14, s * 0.3);
      break;
    }
    case 'share': {
      // 三个圆点用两条短线连起来
      const dot = (dx, dy) => { ctx.beginPath(); ctx.arc(dx, dy, s * 0.26, 0, TAU); ctx.fill(); };
      ctx.fillStyle = color || C.cream;
      ctx.strokeStyle = color || C.cream; ctx.lineWidth = s * 0.16;
      path(ctx, [[s * 0.45, -s * 0.55], [-s * 0.5, 0]], false); ctx.stroke();
      path(ctx, [[-s * 0.5, 0], [s * 0.45, s * 0.55]], false); ctx.stroke();
      dot(s * 0.5, -s * 0.6); dot(-s * 0.6, 0); dot(s * 0.5, s * 0.6);
      break;
    }
    case 'bolt': {
      ctx.fillStyle = color || '#ffe27a';
      path(ctx, [[s * 0.2, -s], [-s * 0.55, s * 0.1], [-s * 0.05, s * 0.1], [-s * 0.2, s], [s * 0.55, -s * 0.15], [s * 0.05, -s * 0.15]]);
      ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = s * 0.1; ctx.stroke();
      break;
    }
    case 'star': {
      ctx.fillStyle = color || C.brassLight;
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + i * Math.PI / 5;
        const rr = i % 2 === 0 ? s : s * 0.46;
        if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = s * 0.1; ctx.stroke();
      break;
    }
    case 'ore': {
      // 锻造矿石：紫金晶簇
      const g = ctx.createLinearGradient(-s, -s, s, s);
      g.addColorStop(0, '#e8c4ff'); g.addColorStop(0.55, '#a86eff'); g.addColorStop(1, '#5828a8');
      ctx.fillStyle = g;
      path(ctx, [[-s * 0.2, -s * 0.96], [s * 0.45, -s * 0.4], [s * 0.72, s * 0.52], [0, s * 0.88], [-s * 0.72, s * 0.52], [-s * 0.56, -s * 0.28]]);
      ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = s * 0.12; ctx.stroke();
      ctx.strokeStyle = 'rgba(255,248,255,0.72)'; ctx.lineWidth = s * 0.09;
      path(ctx, [[-s * 0.2, -s * 0.82], [-s * 0.02, -s * 0.05], [-s * 0.45, s * 0.35]], false); ctx.stroke();
      break;
    }
    case 'book': {
      // 末日图鉴：深色硬皮书卷 + 金边书脊
      ctx.fillStyle = color || '#ffe27a';
      roundRect(ctx, -s * 0.76, -s * 0.88, s * 1.52, s * 1.76, s * 0.18); ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = s * 0.13; ctx.stroke();
      ctx.fillStyle = '#2d3670';
      roundRect(ctx, -s * 0.52, -s * 0.78, s * 1.18, s * 1.56, s * 0.1); ctx.fill();
      ctx.strokeStyle = color || '#ffe27a'; ctx.lineWidth = s * 0.1;
      path(ctx, [[-s * 0.22, -s * 0.28], [s * 0.38, -s * 0.28]], false); ctx.stroke();
      path(ctx, [[-s * 0.22, s * 0.12], [s * 0.26, s * 0.12]], false); ctx.stroke();
      break;
    }
    case 'camp': {
      // 营地篝火：交叉柴火 + 两层暖色火焰
      ctx.strokeStyle = '#8b5a2b'; ctx.lineWidth = s * 0.24;
      path(ctx, [[-s * 0.72, s * 0.78], [s * 0.72, s * 0.42]], false); ctx.stroke();
      path(ctx, [[-s * 0.72, s * 0.42], [s * 0.72, s * 0.78]], false); ctx.stroke();
      ctx.fillStyle = color || '#ff8a4c';
      ctx.beginPath();
      ctx.moveTo(0, s * 0.56);
      ctx.bezierCurveTo(-s * 0.78, s * 0.24, -s * 0.48, -s * 0.42, 0, -s * 0.96);
      ctx.bezierCurveTo(s * 0.48, -s * 0.42, s * 0.78, s * 0.24, 0, s * 0.56);
      ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = s * 0.1; ctx.stroke();
      ctx.fillStyle = '#fff0a8';
      ctx.beginPath();
      ctx.moveTo(0, s * 0.44);
      ctx.bezierCurveTo(-s * 0.36, s * 0.22, -s * 0.2, -s * 0.2, 0, -s * 0.52);
      ctx.bezierCurveTo(s * 0.2, -s * 0.2, s * 0.36, s * 0.22, 0, s * 0.44);
      ctx.fill();
      break;
    }
    case 'hero': {
      // 战神头盔徽章：圆盔 + 护面 + 羽冠
      const hc = color || C.brassLight;
      ctx.fillStyle = shade(safeColor(hc, C.brassLight), -0.2);
      path(ctx, [[-s * 0.25, -s * 0.62], [0, -s * 1.0], [s * 0.28, -s * 0.62]]);
      ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = s * 0.1; ctx.stroke();
      ctx.fillStyle = hc;
      ctx.beginPath(); ctx.arc(0, -s * 0.05, s * 0.72, Math.PI, 0);
      ctx.lineTo(s * 0.68, s * 0.56); ctx.lineTo(0, s * 0.88); ctx.lineTo(-s * 0.68, s * 0.56);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = s * 0.12; ctx.stroke();
      ctx.fillStyle = ink;
      path(ctx, [[-s * 0.44, s * 0.02], [s * 0.44, s * 0.02], [s * 0.34, s * 0.22], [s * 0.08, s * 0.22], [s * 0.08, s * 0.54], [-s * 0.08, s * 0.54], [-s * 0.08, s * 0.22], [-s * 0.34, s * 0.22]]);
      ctx.fill();
      break;
    }
    default: {
      // 未知图标：画一个带问号的圆，方便在截图里发现遗漏
      ctx.fillStyle = '#ff00ff';
      ctx.beginPath(); ctx.arc(0, 0, s, 0, TAU); ctx.fill();
    }
  }
  ctx.restore();
}

// 遗物图标：按遗物 id 绘制，颜色跟随稀有度
export function drawRelicIcon(ctx, relicId, x, y, s, rarityColor) {
  // 有贴图就画贴图：贴图自带颜色，rarityColor 不参与
  if (drawTexture(ctx, relicId, x, y, s)) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const col = safeColor(rarityColor, C.brassLight);
  const ink = C.ink;
  const lw = s * 0.12;
  switch (relicId) {
    case 'plus': drawIcon(ctx, 'ball', 0, s * 0.1, s * 0.6, col); drawIcon(ctx, 'up', s * 0.45, -s * 0.5, s * 0.34, C.cream); break;
    case 'split': drawIcon(ctx, 'ball', -s * 0.45, s * 0.35, s * 0.42, col); drawIcon(ctx, 'ball', s * 0.45, s * 0.35, s * 0.42, col); drawIcon(ctx, 'ball', 0, -s * 0.45, s * 0.36, shade(col, 0.3)); break;
    case 'volley': drawIcon(ctx, 'ball', -s * 0.6, s * 0.3, s * 0.32, col); drawIcon(ctx, 'ball', 0, s * 0.3, s * 0.32, col); drawIcon(ctx, 'ball', s * 0.6, s * 0.3, s * 0.32, col); ctx.strokeStyle = col; ctx.lineWidth = lw; path(ctx, [[-s * 0.6, -s * 0.1], [-s * 0.6, -s * 0.75]], false); ctx.stroke(); path(ctx, [[0, -s * 0.1], [0, -s * 0.75]], false); ctx.stroke(); path(ctx, [[s * 0.6, -s * 0.1], [s * 0.6, -s * 0.75]], false); ctx.stroke(); break;
    case 'bounce': ctx.strokeStyle = col; ctx.lineWidth = lw * 1.3; path(ctx, [[-s * 0.85, s * 0.7], [-s * 0.4, -s * 0.6], [s * 0.1, s * 0.7], [s * 0.55, -s * 0.6], [s * 0.9, s * 0.2]], false); ctx.stroke(); break;
    case 'giant': {
      // 大锤：一颗大锤头，左下角拖着一小段铁链
      ctx.strokeStyle = '#6a7078'; ctx.lineWidth = lw * 1.3;
      ctx.beginPath(); ctx.ellipse(-s * 0.66, s * 0.66, s * 0.2, s * 0.11, 0.78, 0, TAU); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(-s * 0.38, s * 0.4, s * 0.2, s * 0.11, 0.78, 0, TAU); ctx.stroke();
      hammerHead(ctx, s * 0.1, -s * 0.1, s * 0.7, col);
      break;
    }
    case 'pierce': drawIcon(ctx, 'ball', -s * 0.6, 0, s * 0.38, col); ctx.strokeStyle = col; ctx.lineWidth = lw * 1.4; path(ctx, [[-s * 0.2, 0], [s * 0.95, 0]], false); ctx.stroke(); path(ctx, [[s * 0.5, -s * 0.35], [s * 0.95, 0], [s * 0.5, s * 0.35]], false); ctx.stroke(); break;
    case 'rubber': ctx.strokeStyle = col; ctx.lineWidth = lw * 1.3; ctx.beginPath(); ctx.ellipse(0, 0, s * 0.85, s * 0.5, 0.5, 0, TAU); ctx.stroke(); break;
    case 'feather': ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(-s * 0.7, s * 0.8); ctx.quadraticCurveTo(-s * 0.2, -s * 0.9, s * 0.8, -s * 0.7); ctx.quadraticCurveTo(s * 0.1, -s * 0.1, -s * 0.7, s * 0.8); ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = lw * 0.8; ctx.stroke(); break;
    case 'sharp': {
      // 重磅：一把锤子砸下来，锤头旁边几道冲击线
      hammerTool(ctx, s * 0.12, s * 0.06, s * 0.86, col, -0.5);
      ctx.strokeStyle = col; ctx.lineWidth = lw * 1.3;
      path(ctx, [[-s * 0.98, -s * 0.5], [-s * 0.62, -s * 0.42]], false); ctx.stroke();
      path(ctx, [[-s * 0.95, -s * 0.12], [-s * 0.6, -s * 0.12]], false); ctx.stroke();
      path(ctx, [[-s * 0.78, s * 0.26], [-s * 0.5, s * 0.16]], false); ctx.stroke();
      break;
    }
    case 'scope': {
      // 破绽：准星。中间一个点，四面四道刻度
      ctx.strokeStyle = col; ctx.lineWidth = lw * 1.3;
      ctx.beginPath(); ctx.arc(0, 0, s * 0.6, 0, TAU); ctx.stroke();
      for (let i = 0; i < 4; i++) {
        ctx.save(); ctx.rotate(i * Math.PI / 2);
        path(ctx, [[0, -s * 1.0], [0, -s * 0.28]], false); ctx.stroke();
        ctx.restore();
      }
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(0, 0, s * 0.14, 0, TAU); ctx.fill();
      break;
    }
    case 'heavy': {
      // 爆头：一颗炸开的骷髅头，四周是迸出去的碎屑线
      ctx.strokeStyle = col; ctx.lineWidth = lw * 1.2;
      for (let i = 0; i < 8; i++) {
        const a = i * TAU / 8 + 0.39;
        path(ctx, [[Math.cos(a) * s * 0.74, Math.sin(a) * s * 0.74], [Math.cos(a) * s * 1.0, Math.sin(a) * s * 1.0]], false); ctx.stroke();
      }
      ctx.fillStyle = C.cream;
      ctx.beginPath(); ctx.arc(0, -s * 0.12, s * 0.52, 0, TAU); ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = lw; ctx.stroke();
      roundRect(ctx, -s * 0.28, s * 0.24, s * 0.56, s * 0.32, s * 0.08); ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = lw; ctx.stroke();
      ctx.fillStyle = ink;
      ctx.beginPath(); ctx.arc(-s * 0.2, -s * 0.12, s * 0.14, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(s * 0.2, -s * 0.12, s * 0.14, 0, TAU); ctx.fill();
      break;
    }
    case 'fire': ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, s); ctx.bezierCurveTo(-s * 1.1, s * 0.1, -s * 0.35, -s * 0.3, -s * 0.15, -s); ctx.bezierCurveTo(s * 0.3, -s * 0.4, s * 0.95, -s * 0.05, 0, s); ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = lw; ctx.stroke(); ctx.fillStyle = '#fff3a8'; ctx.beginPath(); ctx.moveTo(0, s * 0.7); ctx.bezierCurveTo(-s * 0.4, s * 0.2, 0, -s * 0.1, s * 0.12, -s * 0.4); ctx.bezierCurveTo(s * 0.4, 0, s * 0.35, s * 0.3, 0, s * 0.7); ctx.fill(); break;
    case 'frost': ctx.strokeStyle = col; ctx.lineWidth = lw; for (let i = 0; i < 6; i++) { ctx.save(); ctx.rotate(i * Math.PI / 3); path(ctx, [[0, 0], [0, -s * 0.95]], false); ctx.stroke(); path(ctx, [[0, -s * 0.55], [-s * 0.25, -s * 0.75]], false); ctx.stroke(); path(ctx, [[0, -s * 0.55], [s * 0.25, -s * 0.75]], false); ctx.stroke(); ctx.restore(); } break;
    case 'arc': drawIcon(ctx, 'bolt', 0, 0, s * 0.9, col); break;
    case 'combo': ctx.strokeStyle = col; ctx.lineWidth = lw * 1.3; path(ctx, [[-s * 0.85, s * 0.6], [-s * 0.35, -s * 0.1], [s * 0.15, s * 0.35], [s * 0.8, -s * 0.7]], false); ctx.stroke(); path(ctx, [[s * 0.3, -s * 0.7], [s * 0.85, -s * 0.72], [s * 0.8, -s * 0.15]], false); ctx.stroke(); break;
    case 'leech': drawIcon(ctx, 'heart', 0, 0, s * 0.8, col); break;
    case 'magnet': {
      // 拾荒：磁铁把两枚金币吸过来
      ctx.strokeStyle = col; ctx.lineWidth = lw * 2.2;
      ctx.beginPath(); ctx.arc(0, s * 0.2, s * 0.48, 0, Math.PI); ctx.stroke();
      ctx.strokeStyle = '#dcd3c0'; ctx.lineWidth = lw * 2.2;
      path(ctx, [[-s * 0.48, s * 0.2], [-s * 0.48, -s * 0.22]], false); ctx.stroke();
      path(ctx, [[s * 0.48, s * 0.2], [s * 0.48, -s * 0.22]], false); ctx.stroke();
      drawIcon(ctx, 'coin', -s * 0.44, -s * 0.66, s * 0.26);
      drawIcon(ctx, 'coin', s * 0.44, -s * 0.66, s * 0.26);
      ctx.strokeStyle = col; ctx.lineWidth = lw * 0.9;
      path(ctx, [[-s * 0.18, -s * 0.5], [-s * 0.1, -s * 0.22]], false); ctx.stroke();
      path(ctx, [[s * 0.18, -s * 0.5], [s * 0.1, -s * 0.22]], false); ctx.stroke();
      break;
    }
    case 'slam': ctx.strokeStyle = col; ctx.lineWidth = lw * 1.3; path(ctx, [[0, -s * 0.9], [0, s * 0.2]], false); ctx.stroke(); path(ctx, [[-s * 0.35, -s * 0.1], [0, s * 0.25], [s * 0.35, -s * 0.1]], false); ctx.stroke(); path(ctx, [[-s * 0.9, s * 0.65], [-s * 0.5, s * 0.5]], false); ctx.stroke(); path(ctx, [[s * 0.9, s * 0.65], [s * 0.5, s * 0.5]], false); ctx.stroke(); path(ctx, [[-s * 0.6, s * 0.9], [-s * 0.35, s * 0.8]], false); ctx.stroke(); path(ctx, [[s * 0.6, s * 0.9], [s * 0.35, s * 0.8]], false); ctx.stroke(); break;
    case 'homing': ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.beginPath(); ctx.arc(0, 0, s * 0.85, 0.3, Math.PI * 1.7); ctx.stroke(); drawIcon(ctx, 'ball', s * 0.05, 0, s * 0.3, col); break;
    case 'echo': ctx.strokeStyle = col; ctx.lineWidth = lw * 1.4; ctx.beginPath(); ctx.arc(0, 0, s * 0.3, 0, TAU); ctx.stroke(); ctx.globalAlpha = 0.6; ctx.beginPath(); ctx.arc(0, 0, s * 0.6, 0, TAU); ctx.stroke(); ctx.globalAlpha = 0.3; ctx.beginPath(); ctx.arc(0, 0, s * 0.9, 0, TAU); ctx.stroke(); break;
    case 'break': {
      // 砸锅：一口裂开的铁锅，锅沿、把手都在
      ctx.fillStyle = '#5d646d';
      ctx.beginPath();
      ctx.moveTo(-s * 0.74, -s * 0.3);
      ctx.lineTo(s * 0.74, -s * 0.3);
      ctx.quadraticCurveTo(s * 0.7, s * 0.78, s * 0.3, s * 0.84);
      ctx.lineTo(-s * 0.3, s * 0.84);
      ctx.quadraticCurveTo(-s * 0.7, s * 0.78, -s * 0.74, -s * 0.3);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = lw; ctx.stroke();
      // 锅沿
      ctx.fillStyle = '#98a1ac';
      roundRect(ctx, -s * 0.88, -s * 0.56, s * 1.76, s * 0.26, s * 0.1); ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = lw; ctx.stroke();
      // 侧面的把手
      ctx.strokeStyle = '#98a1ac'; ctx.lineWidth = lw * 1.5;
      ctx.beginPath(); ctx.arc(s * 0.74, s * 0.12, s * 0.2, -1.2, 1.2); ctx.stroke();
      // 裂缝
      ctx.strokeStyle = C.cream; ctx.lineWidth = lw * 1.1;
      path(ctx, [[-s * 0.14, -s * 0.52], [s * 0.16, -s * 0.12], [-s * 0.14, s * 0.22], [s * 0.12, s * 0.8]], false); ctx.stroke();
      break;
    }
    case 'wind': {
      // 麒麟臂：一条绷紧的肌肉手臂——上臂横着，二头肌鼓起来，前臂竖起来，拳头举在上头
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      const arm = [[-s * 0.78, s * 0.3], [s * 0.28, s * 0.62], [s * 0.46, -s * 0.3]];
      ctx.strokeStyle = ink; ctx.lineWidth = s * 0.6;
      path(ctx, arm, false); ctx.stroke();
      ctx.strokeStyle = col; ctx.lineWidth = s * 0.42;
      path(ctx, arm, false); ctx.stroke();
      // 二头肌
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.ellipse(-s * 0.22, s * 0.26, s * 0.46, s * 0.36, 0.3, 0, TAU); ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = lw; ctx.stroke();
      // 拳头
      ctx.beginPath(); ctx.arc(s * 0.5, -s * 0.6, s * 0.34, 0, TAU); ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = lw; ctx.stroke();
      // 二头肌上的一道弧线
      ctx.strokeStyle = ink; ctx.lineWidth = lw * 0.8;
      ctx.beginPath(); ctx.arc(-s * 0.22, s * 0.26, s * 0.22, -2.6, -0.8); ctx.stroke();
      break;
    }
    case 'reach': drawIcon(ctx, 'ball', 0, s * 0.55, s * 0.4, col); ctx.strokeStyle = col; ctx.lineWidth = lw * 1.6; path(ctx, [[0, -s * 0.9], [0, s * 0.2]], false); ctx.stroke(); for (const yy of [-s * 0.6, -s * 0.2]) { ctx.beginPath(); ctx.arc(0, yy, s * 0.13, 0, TAU); ctx.stroke(); } break;
    case 'chain': {
      // 炸飞：一颗炸开的星形，中间一圈亮
      ctx.fillStyle = col;
      ctx.beginPath();
      for (let i = 0; i < 16; i++) {
        const a = -Math.PI / 2 + i * TAU / 16;
        const rr = i % 2 === 0 ? (i % 4 === 0 ? s * 1.0 : s * 0.72) : s * 0.34;
        if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
      }
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = ink; ctx.lineWidth = lw; ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.beginPath(); ctx.arc(0, 0, s * 0.2, 0, TAU); ctx.fill();
      break;
    }
    case 'twin': {
      // 双锤：两颗带刺铁球由一小段铁链连着，一颗在左下、一颗在右上。
      // 铁链先画，锤头盖住它的两头；中间那节侧着看过去，只剩一个小环
      ctx.strokeStyle = '#6a7078'; ctx.lineWidth = lw;
      for (const k of [-0.16, 0, 0.16]) {
        ctx.beginPath();
        ctx.ellipse(k * s * 0.8, -k * s * 0.6, s * (k === 0 ? 0.1 : 0.17), s * 0.11, -0.64, 0, TAU);
        ctx.stroke();
      }
      hammerHead(ctx, -s * 0.58, s * 0.44, s * 0.38, col);
      hammerHead(ctx, s * 0.58, -s * 0.44, s * 0.38, shade(col, 0.3));
      break;
    }
    case 'boss_reach': {
      // 巨型锤头：一颗特大锤头，四面是向外的箭头
      hammerHead(ctx, 0, 0, s * 0.48, col);
      ctx.strokeStyle = col; ctx.lineWidth = lw * 1.3;
      for (let i = 0; i < 4; i++) { ctx.save(); ctx.rotate(Math.PI / 4 + i * Math.PI / 2); path(ctx, [[-s * 0.2, -s * 0.76], [0, -s * 1.0], [s * 0.2, -s * 0.76]], false); ctx.stroke(); ctx.restore(); }
      break;
    }
    case 'boss_swift': {
      // 抡圆了：一把锤子拖着三道速度线
      hammerTool(ctx, s * 0.32, s * 0.04, s * 0.8, col, 0.5);
      ctx.strokeStyle = col; ctx.lineWidth = lw * 1.3;
      for (const yy of [-s * 0.42, 0, s * 0.42]) { path(ctx, [[-s * 0.95, yy], [-s * 0.28 - (yy === 0 ? 0 : s * 0.14), yy]], false); ctx.stroke(); }
      break;
    }
    case 'boss_nova': {
      // 全垒打：一圈圈往外推的冲击波
      ctx.strokeStyle = col;
      ctx.lineWidth = lw * 1.5;
      ctx.beginPath(); ctx.arc(0, 0, s * 0.94, 0, TAU); ctx.stroke();
      ctx.lineWidth = lw;
      ctx.globalAlpha = 0.75; ctx.beginPath(); ctx.arc(0, 0, s * 0.62, 0, TAU); ctx.stroke();
      ctx.globalAlpha = 0.5; ctx.beginPath(); ctx.arc(0, 0, s * 0.32, 0, TAU); ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(0, 0, s * 0.13, 0, TAU); ctx.fill();
      break;
    }
    case 'boss_vital': {
      // 续命：红心加一个加号
      drawIcon(ctx, 'heart', 0, s * 0.12, s * 0.82, C.healRed);
      ctx.strokeStyle = C.cream; ctx.lineWidth = lw * 1.6;
      path(ctx, [[0, -s * 0.32], [0, s * 0.24]], false); ctx.stroke();
      path(ctx, [[-s * 0.28, -s * 0.04], [s * 0.28, -s * 0.04]], false); ctx.stroke();
      break;
    }
    case 'boss_magnet': {
      // 搜刮：磁铁加金币
      ctx.strokeStyle = col; ctx.lineWidth = lw * 2.2;
      ctx.beginPath(); ctx.arc(0, s * 0.14, s * 0.5, 0, Math.PI); ctx.stroke();
      ctx.strokeStyle = '#dcd3c0'; ctx.lineWidth = lw * 2.2;
      path(ctx, [[-s * 0.5, s * 0.14], [-s * 0.5, -s * 0.38]], false); ctx.stroke();
      path(ctx, [[s * 0.5, s * 0.14], [s * 0.5, -s * 0.38]], false); ctx.stroke();
      drawIcon(ctx, 'coin', 0, -s * 0.56, s * 0.34);
      break;
    }
    case 'boss_combo': ctx.strokeStyle = col; ctx.lineWidth = lw * 1.3; for (const o of [0, -s * 0.5]) { ctx.beginPath(); ctx.moveTo(-s * 0.9 + o, s * 0.75); ctx.lineTo(-s * 0.4 + o, 0); ctx.lineTo(s * 0.05 + o, s * 0.4); ctx.lineTo(s * 0.6 + o, -s * 0.75); ctx.stroke(); } ctx.beginPath(); ctx.arc(s * 0.72, -s * 0.78, s * 0.1, 0, TAU); ctx.fillStyle = col; ctx.fill(); break;
    case 'boss_pierce': drawIcon(ctx, 'ball', -s * 0.7, 0, s * 0.36, col); ctx.strokeStyle = col; ctx.lineWidth = lw * 1.6; path(ctx, [[-s * 0.3, 0], [s * 0.95, 0]], false); ctx.stroke(); for (const yy of [-s * 0.5, s * 0.5]) { path(ctx, [[-s * 0.05, yy - s * 0.18], [-s * 0.05, yy + s * 0.18], [s * 0.55, yy + s * 0.18], [s * 0.55, yy - s * 0.18]]); ctx.stroke(); } break;
    case 'boss_plus': drawIcon(ctx, 'ball', 0, s * 0.15, s * 0.5, col); drawIcon(ctx, 'ball', -s * 0.62, -s * 0.35, s * 0.3, shade(col, 0.3)); drawIcon(ctx, 'ball', s * 0.62, -s * 0.35, s * 0.3, shade(col, 0.3)); break;
    case 'boss_power': {
      // 天生神力：举起的锤子，旁边一道闪电
      hammerTool(ctx, -s * 0.28, s * 0.12, s * 0.8, col, -0.22);
      drawIcon(ctx, 'bolt', s * 0.56, -s * 0.18, s * 0.5, '#ffe27a');
      break;
    }
    default: drawIcon(ctx, 'star', 0, 0, s * 0.8, col);
  }
  ctx.restore();
}

// 专属无贴图/兜底链锤图标（黑洞锤漩涡 / 血月镰锤双月刃），供链锤页与主页装备栏共用
export function drawCustomHammerIcon(ctx, ballOrEffect, x, y, r, t) {
  const eff = typeof ballOrEffect === 'string' ? ballOrEffect : (ballOrEffect && ballOrEffect.effect) || 'none';
  const wType = typeof ballOrEffect === 'object' && ballOrEffect ? (ballOrEffect.weaponType || '') : '';
  const tt = typeof t === 'number' && Number.isFinite(t) ? t : 0;
  if (eff === 'void') {
    ctx.save(); ctx.translate(x, y);
    ctx.strokeStyle = 'rgba(180,136,255,0.85)'; ctx.lineWidth = Math.max(1.2, r * 0.12);
    for (let i = 0; i < 2; i++) {
      const a0 = tt * 3.6 + i * Math.PI;
      ctx.beginPath(); ctx.arc(0, 0, r * 1.18, a0, a0 + 1.8); ctx.stroke();
    }
    const vg = ctx.createRadialGradient(-r * 0.2, -r * 0.2, r * 0.1, 0, 0, r * 0.9);
    vg.addColorStop(0, '#140826'); vg.addColorStop(0.7, '#4d2298'); vg.addColorStop(1, '#c89bff');
    ctx.fillStyle = vg; ctx.beginPath(); ctx.arc(0, 0, r * 0.9, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#efe2ff'; ctx.lineWidth = Math.max(1, r * 0.08); ctx.stroke();
    ctx.restore();
    return true;
  }
  if (eff === 'reaper') {
    ctx.save(); ctx.translate(x, y); ctx.rotate(tt * 1.8);
    ctx.strokeStyle = '#ff4d6d'; ctx.lineWidth = Math.max(1.8, r * 0.19); ctx.lineCap = 'round';
    for (let i = 0; i < 2; i++) {
      const a0 = i * Math.PI;
      ctx.beginPath(); ctx.arc(0, 0, r * 1.12, a0, a0 + 1.55); ctx.stroke();
    }
    const rg = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r * 0.85);
    rg.addColorStop(0, '#ffd8de'); rg.addColorStop(0.45, '#ff3a5e'); rg.addColorStop(1, '#4a0818');
    ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(0, 0, r * 0.85, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#20040c'; ctx.lineWidth = Math.max(1, r * 0.09); ctx.stroke();
    ctx.restore();
    return true;
  }
  if (wType === 'sword' || eff === 'sword') {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.65 + Math.sin(tt * 3) * 0.08);
    ctx.fillStyle = '#68f2e8'; ctx.strokeStyle = '#0d1b28'; ctx.lineWidth = Math.max(1, r * 0.09);
    ctx.beginPath();
    ctx.moveTo(r * 1.15, 0); ctx.lineTo(-r * 0.25, -r * 0.28); ctx.lineTo(-r * 0.45, 0); ctx.lineTo(-r * 0.25, r * 0.28); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = Math.max(1, r * 0.08);
    ctx.beginPath(); ctx.moveTo(-r * 0.25, 0); ctx.lineTo(r * 0.9, 0); ctx.stroke();
    ctx.fillStyle = '#ffe27a';
    ctx.fillRect(-r * 0.45, -r * 0.36, r * 0.16, r * 0.72);
    ctx.strokeStyle = '#4f300a'; ctx.lineWidth = Math.max(1.5, r * 0.14); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-r * 0.46, 0); ctx.lineTo(-r * 0.88, 0); ctx.stroke();
    ctx.restore();
    return true;
  }
  if (wType === 'boomerang') {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tt * 1.8);
    for (let i = 0; i < 3; i++) {
      ctx.save(); ctx.rotate(i * (Math.PI * 2 / 3));
      ctx.fillStyle = '#ffd966'; ctx.strokeStyle = '#2e1a08'; ctx.lineWidth = Math.max(1, r * 0.08);
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.24);
      ctx.quadraticCurveTo(r * 0.9, -r * 0.7, r * 1.05, r * 0.28);
      ctx.quadraticCurveTo(r * 0.48, -r * 0.06, 0, r * 0.18);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(0, 0, r * 0.26, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    return true;
  }
  if (wType === 'orbit') {
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = '#78b8ff'; ctx.lineWidth = Math.max(1.2, r * 0.12);
    ctx.beginPath(); ctx.arc(0, 0, r * 0.78, 0, Math.PI * 2); ctx.stroke();
    for (let i = 0; i < 3; i++) {
      const a = tt * 1.8 + i * (Math.PI * 2 / 3);
      const bx = Math.cos(a) * r * 0.78, by = Math.sin(a) * r * 0.78;
      ctx.save(); ctx.translate(bx, by); ctx.rotate(a + Math.PI / 2);
      ctx.fillStyle = '#a8f0ff'; ctx.beginPath();
      ctx.moveTo(r * 0.36, 0); ctx.lineTo(-r * 0.18, -r * 0.14); ctx.lineTo(-r * 0.18, r * 0.14); ctx.closePath();
      ctx.fill(); ctx.restore();
    }
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(0, 0, r * 0.18, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    return true;
  }
  if (wType === 'beam') {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.6);
    ctx.strokeStyle = '#9c6626'; ctx.lineWidth = Math.max(2, r * 0.2); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-r * 0.9, 0); ctx.lineTo(r * 0.45, 0); ctx.stroke();
    ctx.fillStyle = '#ffe27a';
    ctx.beginPath(); ctx.moveTo(r * 0.35, -r * 0.34); ctx.lineTo(r * 0.72, 0); ctx.lineTo(r * 0.35, r * 0.34); ctx.lineTo(r * 0.48, 0); ctx.closePath(); ctx.fill();
    const og = ctx.createRadialGradient(r * 0.68, -r * 0.08, 1, r * 0.68, 0, r * 0.38);
    og.addColorStop(0, '#ffffff'); og.addColorStop(0.5, '#64d8ff'); og.addColorStop(1, '#1a68c8');
    ctx.fillStyle = og; ctx.beginPath(); ctx.arc(r * 0.68, 0, r * 0.36, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#0e1b30'; ctx.lineWidth = Math.max(1, r * 0.08); ctx.stroke();
    ctx.restore();
    return true;
  }
  if (wType === 'drone') {
    ctx.save(); ctx.translate(x, y); ctx.rotate(-0.2 + Math.sin(tt * 3) * 0.08);
    ctx.fillStyle = '#7ce8ff'; ctx.strokeStyle = '#101b30'; ctx.lineWidth = Math.max(1, r * 0.1);
    ctx.beginPath();
    ctx.moveTo(r * 0.95, 0); ctx.lineTo(-r * 0.65, -r * 0.72); ctx.lineTo(-r * 0.25, 0); ctx.lineTo(-r * 0.65, r * 0.72); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(r * 0.15, 0, r * 0.26, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    return true;
  }
  if (wType === 'mine') {
    ctx.save(); ctx.translate(x, y);
    ctx.fillStyle = '#483a42'; ctx.strokeStyle = '#1b1014'; ctx.lineWidth = Math.max(1.2, r * 0.11);
    ctx.beginPath(); ctx.arc(0, 0, r * 0.8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3;
      ctx.fillStyle = '#ff8a4c';
      ctx.beginPath(); ctx.arc(Math.cos(a) * r * 0.78, Math.sin(a) * r * 0.78, r * 0.18, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#ffe27a'; ctx.beginPath(); ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    return true;
  }
  return false;
}

// widgets 不能直接引用这里的图标（会形成循环依赖），所以在加载时把图标函数交过去
bindChipIcon(drawIcon);
