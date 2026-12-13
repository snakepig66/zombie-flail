// 粒子系统：对象池 + 多种形状的粒子 + 文字飘字。
import { TAU, clamp } from './math.js';

const MAX_PARTICLES = 600;
const MAX_FLOATERS = 60;

function star(ctx, r) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 === 0 ? r : r * 0.45;
    if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
    else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
}

export class Particles {
  constructor() {
    this.items = [];
    this.floaters = [];
    this.pool = [];
    this.floaterPool = [];
  }

  _get() {
    return this.pool.pop() || {
      x: 0, y: 0, vx: 0, vy: 0, size: 4, life: 0, maxLife: 1, color: '#fff',
      gravity: 0, drag: 0, shape: 0, rot: 0, spin: 0, grow: 0, alpha: 1,
    };
  }

  // 发射一圈粒子
  burst(x, y, opts) {
    const o = opts || {};
    const count = o.count == null ? 10 : o.count;
    const colorList = Array.isArray(o.colors) ? o.colors : [o.color || '#fff'];
    for (let i = 0; i < count; i++) {
      const a = o.angle == null ? Math.random() * TAU : o.angle + (Math.random() - 0.5) * (o.spread == null ? TAU : o.spread);
      const sp = (o.speed == null ? 120 : o.speed) * (0.4 + Math.random() * 0.8);
      this.spawn({
        x: x + (Math.random() - 0.5) * (o.jitter || 0),
        y: y + (Math.random() - 0.5) * (o.jitter || 0),
        vx: Math.cos(a) * sp + (o.vx || 0),
        vy: Math.sin(a) * sp + (o.vy || 0),
        size: (o.size == null ? 4 : o.size) * (0.6 + Math.random() * 0.8),
        life: (o.life == null ? 0.5 : o.life) * (0.7 + Math.random() * 0.6),
        color: colorList[(Math.random() * colorList.length) | 0],
        gravity: o.gravity || 0,
        drag: o.drag == null ? 2 : o.drag,
        shape: o.shape || 0,
        spin: (Math.random() - 0.5) * 12,
        grow: o.grow || 0,
      });
    }
  }

  spawn(o) {
    if (this.items.length >= MAX_PARTICLES) this.items.shift();
    const p = this._get();
    p.x = o.x; p.y = o.y;
    p.vx = o.vx || 0; p.vy = o.vy || 0;
    p.size = o.size || 4;
    p.life = p.maxLife = o.life || 0.5;
    p.color = o.color || '#fff';
    p.gravity = o.gravity || 0;
    p.drag = o.drag || 0;
    p.shape = o.shape || 0;   // 0 圆点  1 方块  2 线条  3 星形  4 圆环  5 菱形
    p.rot = o.rot || 0;
    p.spin = o.spin || 0;
    p.grow = o.grow || 0;
    p.alpha = o.alpha == null ? 1 : o.alpha;
    this.items.push(p);
    return p;
  }

  // 飘字：用于伤害数字与提示。返回飘字对象，可继续修改。
  text(x, y, str, opts) {
    const o = opts || {};
    if (this.floaters.length >= MAX_FLOATERS) this.floaters.shift();
    const f = this.floaterPool.pop() || { x: 0, y: 0, vy: 0, life: 0, maxLife: 1, text: '', color: '#fff', size: 16, weight: 700, scale: 1, stroke: null, drift: 0 };
    f.x = x + (o.dx || 0);
    f.y = y;
    f.vy = o.vy == null ? -70 : o.vy;
    f.life = f.maxLife = o.life == null ? 0.8 : o.life;
    f.text = str;
    f.color = o.color || '#fff';
    f.size = o.size || 16;
    f.weight = o.weight || 700;
    f.scale = o.scale || 1;
    f.stroke = o.stroke === undefined ? 'rgba(0,0,0,0.55)' : o.stroke;
    f.drift = (Math.random() - 0.5) * 30;
    this.floaters.push(f);
    return f;
  }

  // 冲击波圆环：击杀与暴击时用
  ring(x, y, color, radius, life) {
    this.spawn({ x, y, size: 6, life: life || 0.3, color, shape: 4, grow: (radius || 50) / (life || 0.3) });
  }

  clear() {
    for (const p of this.items) this.pool.push(p);
    for (const f of this.floaters) this.floaterPool.push(f);
    this.items.length = 0;
    this.floaters.length = 0;
  }

  update(dt) {
    const keep = [];
    for (const p of this.items) {
      p.life -= dt;
      if (p.life <= 0) { this.pool.push(p); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vy += p.gravity * dt;
      if (p.drag) { const f = Math.max(0, 1 - p.drag * dt); p.vx *= f; p.vy *= f; }
      p.rot += p.spin * dt;
      if (p.grow) p.size += p.grow * dt;
      keep.push(p);
    }
    this.items = keep;

    const keepF = [];
    for (const f of this.floaters) {
      f.life -= dt;
      if (f.life <= 0) { this.floaterPool.push(f); continue; }
      f.y += f.vy * dt;
      f.x += f.drift * dt;
      f.vy *= Math.max(0, 1 - 2.5 * dt);
      keepF.push(f);
    }
    this.floaters = keepF;
  }

  draw(ctx) {
    for (const p of this.items) {
      const k = p.life / p.maxLife;
      ctx.globalAlpha = clamp(k * 1.6, 0, 1) * p.alpha;
      ctx.fillStyle = p.color;
      ctx.save();
      ctx.translate(p.x, p.y);
      if (p.rot) ctx.rotate(p.rot);
      const s = Math.max(0.1, p.size * (p.shape === 4 ? 1 : 0.3 + k * 0.7));
      switch (p.shape) {
        case 1:
          ctx.fillRect(-s, -s, s * 2, s * 2);
          break;
        case 2: {
          // 线条：沿速度方向拉长
          const len = Math.hypot(p.vx, p.vy) * 0.035 + s;
          ctx.rotate(Math.atan2(p.vy, p.vx));
          ctx.fillRect(-len, -s * 0.35, len * 2, s * 0.7);
          break;
        }
        case 3:
          star(ctx, s);
          ctx.fill();
          break;
        case 4:
          ctx.lineWidth = Math.max(1, s * 0.25 * k);
          ctx.strokeStyle = p.color;
          ctx.beginPath();
          ctx.arc(0, 0, p.size, 0, TAU);
          ctx.stroke();
          break;
        case 5:
          ctx.beginPath();
          ctx.moveTo(0, -s * 1.4); ctx.lineTo(s, 0); ctx.lineTo(0, s * 1.4); ctx.lineTo(-s, 0);
          ctx.closePath();
          ctx.fill();
          break;
        default:
          ctx.beginPath();
          ctx.arc(0, 0, s, 0, TAU);
          ctx.fill();
      }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  // 飘字单独绘制，保证它在粒子和单位之上
  drawText(ctx) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const f of this.floaters) {
      const k = f.life / f.maxLife;
      const age = 1 - k;
      // 出现时弹性放大，之后随时间淡出并略微缩小
      const pop = age < 0.18 ? 0.6 + (age / 0.18) * 0.55 : 1.15 - Math.min(0.15, (age - 0.18) * 0.5);
      const scale = pop * f.scale;
      ctx.globalAlpha = clamp(k * 2.2, 0, 1);
      ctx.font = f.weight + ' ' + Math.round(f.size * scale) + 'px ' + (f.family || 'sans-serif');
      if (f.stroke) {
        ctx.lineWidth = Math.max(2, f.size * 0.16);
        ctx.strokeStyle = f.stroke;
        ctx.lineJoin = 'round';
        ctx.strokeText(f.text, f.x, f.y);
      }
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;
  }
}
