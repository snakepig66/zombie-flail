// 天赋页：用金币升级十项永久天赋。

import { C, font, scaleOf } from '../ui/theme.js';
import { woodPanel, brassButton, roundRect, progressBar, shade, wrapText, drawLines, medallion } from '../ui/widgets.js';
import { drawIcon, drawRelicIcon, hasIconTexture } from '../ui/icons.js';
import { PageFrame } from './pageFrame.js';
import { TALENTS } from '../game/data.js';
import { clamp, Ease } from '../core/math.js';

const ICONS = { life: 'heart', gold: 'coin', luck: 'star', evolve: 'hero' };
const RELIC_ICONS = { sharp: 'sharp', balls: 'volley', bounce: 'bounce', crit: 'scope', blast: 'chain', fury: 'fire' };
// 和技能同名的天赋借用技能贴图（键名是 icon_ + 强化 id）；贴图到了才用，没到就画原来的图标
const SKILL_ICONS = { sharp: 'sharp', balls: 'giant', life: 'boss_vital', gold: 'magnet', bounce: 'wind', crit: 'scope', blast: 'chain', fury: 'fire' };
const SLOT = 'rgba(6,8,26,0.6)';           // 深色底槽
const DISABLED = 'rgba(6,8,26,0.55)';      // 不可点的小按钮底色

// 黄铜按钮上的价格：深色圆底 + 金币，避免铜色金币和黄铜按钮混在一起；金币不够时压暗描边
function coinOnBrass(ctx, cx, cy, r, dim) {
  medallion(ctx, cx, cy, r, dim ? 'rgba(150,158,205,0.45)' : 'rgba(201,150,46,0.85)');
  drawIcon(ctx, 'coin', cx, cy, r * 0.62);
}

export class Talents {
  constructor() {
    this.frame = new PageFrame('天赋');
    this.press = null;
    this.pulse = {};      // 刚升级的天赋做一次放大动效
    this.t = 0;
    this.toast = null;
  }

  enter() { this.press = null; this.toast = null; this.t = 0; }

  // 每一项天赋的位置
  rows(app) {
    const b = this.frame.body(app);
    const s = scaleOf(app.w, app.h);
    const h = 118 * s, gap = 12 * s;
    return TALENTS.map((t, i) => ({ t, x: b.x, y: b.y + i * (h + gap) - this.frame.scroll, w: b.w, h }));
  }

  update(dt) {
    this.t += dt;
    if (this.toast) { this.toast.t += dt; if (this.toast.t > 1.6) this.toast = null; }
    for (const k in this.pulse) { this.pulse[k] += dt * 3; if (this.pulse[k] >= 1) delete this.pulse[k]; }
  }

  onPress(x, y) {
    const app = this.app;
    if (this.frame.onDown(app, x, y)) { this.press = 'back'; return; }
    this.press = null;
    const b = this.frame.body(app);
    if (y < b.y || y > b.y + b.h) return;
    for (const r of this.rows(app)) {
      // 升级按钮在每一行的最右侧
      const s = scaleOf(app.w, app.h);
      const btn = { x: r.x + r.w - 108 * s, y: r.y + r.h - 54 * s, w: 96 * s, h: 42 * s };
      if (x >= btn.x && x <= btn.x + btn.w && y >= btn.y && y <= btn.y + btn.h) { this.press = r.t.id; return; }
    }
  }

  onMove(x, y) { this.frame.onMove(this.app, x, y); }

  onRelease(x, y) {
    const app = this.app;
    const p = this.press;
    this.press = null;
    if (this.frame.onUp() && p === 'back') { app.sound.uiBack(); app.go('home'); return; }
    if (!p || this.frame.moved) return;
    const r = this.rows(app).find(row => row.t.id === p);
    if (!r) return;
    const s = scaleOf(app.w, app.h);
    const btn = { x: r.x + r.w - 108 * s, y: r.y + r.h - 54 * s, w: 96 * s, h: 42 * s };
    if (x < btn.x || x > btn.x + btn.w || y < btn.y || y > btn.y + btn.h) return;
    const res = app.meta.buyTalent(p);
    if (res.ok) { app.sound.levelUp(); app.vibrate('medium'); this.pulse[p] = 0; }
    else if (res.reason === 'poor') { app.sound.uiBack(); this.toast = { text: '金币不够，还差 ' + (res.cost - app.save.data.coins), t: 0 }; }
    else if (res.reason === 'maxed') { app.sound.uiBack(); this.toast = { text: '这项天赋已经升满了', t: 0 }; }
  }

  draw(ctx) {
    const app = this.app;
    const s = scaleOf(app.w, app.h);
    this.frame.drawTop(ctx, app);
    const rows = this.rows(app);
    const total = rows.length * (118 * s + 12 * s);
    this.frame.setContentHeight(total, app);
    this.frame.beginClip(ctx, app);
    // 行的位置按未滚动的坐标计算，这里整体向上平移滚动量
    ctx.save();
    ctx.translate(0, -this.frame.scroll);
    for (let i = 0; i < TALENTS.length; i++) this.row(ctx, TALENTS[i], i, app, s);
    ctx.restore();
    this.frame.endClip(ctx);
    if (this.toast) this.drawToast(ctx, app, s);
  }

  row(ctx, t, i, app, s) {
    const b = this.frame.body(app);
    const x = b.x, y = b.y + i * (118 * s + 12 * s), w = b.w, h = 118 * s;
    const lv = app.meta.talentLevel(t.id);
    const cost = app.meta.talentCost(t.id);
    const maxed = lv >= t.max;
    const k = this.pulse[t.id] == null ? 1 : 1 + 0.08 * Math.sin(this.pulse[t.id] * Math.PI);
    woodPanel(ctx, x, y, w, h, { radius: 14, shadow: false });
    // 图标
    ctx.save();
    ctx.translate(x + 44 * s, y + 44 * s);
    ctx.scale(k, k);
    const accent = t.id === 'life' ? C.hpGreen : t.id === 'luck' ? C.rarity.epic : t.id === 'evolve' ? '#ff9fbc' : t.id === 'fury' ? '#ff8a5a' : t.id === 'crit' ? '#68d4ff' : t.id === 'blast' ? '#ffb03a' : C.brassLight;
    medallion(ctx, 0, 0, 27 * s, accent, accent + '4d');
    // 重磅、大锤、麒麟臂借用强化图标；续命、拾荒、好运用界面图标。
    // 有技能贴图的（重磅、大锤、续命、拾荒、麒麟臂）直接画贴图；好运没有对应贴图，保持原样
    if (SKILL_ICONS[t.id] && hasIconTexture(SKILL_ICONS[t.id])) drawRelicIcon(ctx, SKILL_ICONS[t.id], 0, 0, 16 * s, C.brassLight);
    else if (RELIC_ICONS[t.id]) drawRelicIcon(ctx, RELIC_ICONS[t.id], 0, 0, 16 * s, C.brassLight);
    else drawIcon(ctx, ICONS[t.id] || 'star', 0, 0, 15 * s, accent);
    ctx.restore();
    // 名称与等级
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = C.cream;
    ctx.font = font(18 * s, 900);
    ctx.fillText(t.name, x + 82 * s, y + 22 * s);
    ctx.fillStyle = C.brassLight;
    ctx.font = font(13 * s, 700);
    ctx.textAlign = 'right';
    ctx.fillText(maxed ? '已满级' : '等级 ' + lv + ' / ' + t.max, x + w - 16 * s, y + 22 * s);
    // 效果说明：占满图标右侧到按钮左侧的宽度，避免贴到按钮
    const text = this.describe(t, lv, s);
    ctx.fillStyle = C.creamDim;
    ctx.font = font(13 * s, 400);
    const lines = wrapText(ctx, text, w - 82 * s - 116 * s, 2);
    drawLines(ctx, lines, x + 82 * s, y + 36 * s, 17 * s);
    // 等级条：在说明文字下方，宽度到按钮左侧为止
    progressBar(ctx, x + 20 * s, y + h - 30 * s, w - 150 * s, 8 * s, lv / t.max, C.xpTeal, { frame: true });
    // 升级按钮
    const bx = x + w - 108 * s, by = y + h - 54 * s, bw = 96 * s, bh = 42 * s;
    const pressed = this.press === t.id;
    const afford = app.save.data.coins >= cost;
    if (maxed) {
      ctx.fillStyle = DISABLED;
      roundRect(ctx, bx, by, bw, bh, 10 * s); ctx.fill();
      ctx.strokeStyle = 'rgba(201,150,46,0.45)'; ctx.lineWidth = 1.2;
      roundRect(ctx, bx + 0.6, by + 0.6, bw - 1.2, bh - 1.2, 10 * s); ctx.stroke();
      ctx.fillStyle = C.creamDim; ctx.font = font(14 * s, 800); ctx.textAlign = 'center';
      ctx.fillText('已满', bx + bw / 2, by + bh / 2 + 1);
    } else {
      const oy = pressed ? 3 : 0;
      const btnOpts = afford ? { textColor: C.ink } : { top: '#3c4370', bottom: '#222748', side: '#13162e' };
      brassButton(ctx, bx, by, bw, bh, null, pressed ? 1 : 0, btnOpts);
      coinOnBrass(ctx, bx + 21 * s, by + bh / 2 - oy, 9 * s, !afford);
      ctx.fillStyle = afford ? C.ink : 'rgba(217,195,155,0.62)';
      ctx.font = font(13 * s, 900); ctx.textAlign = 'left';
      ctx.fillText(String(cost), bx + 33 * s, by + bh / 2 + 1 - oy);
    }
  }

  // 每级生效的天赋：0 级写每级效果，有等级写当前累计值
  static lineText(label, per, lv, max) {
    if (lv >= max) return label + ' +' + per * lv + '%，已满级';
    if (lv === 0) return label + ' +' + per + '% / 级';
    return label + ' +' + per * lv + '%，每级 +' + per + '%';
  }

  // 按档生效的天赋：每 every 级提升一次。未到档位时只写下一档，不显示 0
  static tierText(label, every, gain, unit, lv, max) {
    const cur = Math.floor(lv / every) * gain;
    const need = every - lv % every;
    const curText = label + ' +' + cur + unit;
    if (lv >= max) return curText + '，已满级';
    const prog = lv % every > 0 ? '（进度 ' + (lv % every) + '/' + every + '）' : '';
    if (cur === 0) return '再升 ' + need + ' 级：' + label + ' +' + gain + unit + prog;
    return curText + '，再升 ' + need + ' 级 +' + gain + unit + prog;
  }

  // 数值与 game/swing.js 里的实际规则一致；上限从 TALENTS 取
  describe(t, lv) {
    switch (t.id) {
      case 'sharp': return Talents.lineText('链锤伤害', 8, lv, t.max);
      case 'balls': return Talents.lineText('锤头变大', 2, lv, t.max);
      case 'life': return Talents.tierText('起始生命', 5, 1, ' 点', lv, t.max);
      case 'gold': return Talents.lineText('金币获取', 10, lv, t.max);
      case 'bounce': return Talents.lineText('手臂发力', 4, lv, t.max);
      case 'luck': return Talents.lineText('高稀有度概率', 2, lv, t.max);
      case 'crit': return lv >= t.max ? '暴击率 +15%，暴伤 +60%，已满级' : lv === 0 ? '暴击率 +1.5%、暴伤 +6% / 级' : '暴击率 +' + (lv * 1.5) + '%，暴伤 +' + (lv * 6) + '%';
      case 'blast': return Talents.lineText('爆炸范围', 3, lv, t.max);
      case 'fury': return '暴走充能 +' + (lv * 5) + '% · ' + Talents.tierText('刷新次数', 5, 1, ' 次', lv, t.max);
      case 'evolve': return '进化属性 +' + (lv * 6) + '% · ' + Talents.tierText('起始阶数', 3, 1, ' 阶', lv, t.max);
      default: return t.desc;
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
