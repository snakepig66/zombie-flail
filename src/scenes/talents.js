// 天赋页：20 项永久天赋分为 4 大页签（进攻 / 生存 / 操控 / 财运），支持分类共鸣与满级钻石突破（★1~★3）。

import { C, font, scaleOf } from '../ui/theme.js';
import { woodPanel, brassButton, roundRect, progressBar, wrapText, drawLines, medallion, fitText } from '../ui/widgets.js';
import { drawIcon, drawRelicIcon, hasIconTexture } from '../ui/icons.js';
import { PageFrame } from './pageFrame.js';
import { TALENTS, TALENT_TABS, TALENT_MAX_TIER } from '../game/data.js';
import { talentPower, talentResonance } from '../game/metaValues.js';

const ICONS = {
  life: 'heart', gold: 'coin', luck: 'star', evolve: 'hero',
  aegis: 'star', revive_hp: 'heart', bossbane: 'trophy', xp: 'bolt', discount: 'gem',
};
const RELIC_ICONS = {
  sharp: 'sharp', balls: 'volley', bounce: 'bounce', crit: 'scope', blast: 'chain', fury: 'fire',
  break: 'break', leech: 'leech', whip: 'wind', knock: 'slam', magnet: 'magnet',
};
const SKILL_ICONS = {
  sharp: 'sharp', balls: 'giant', life: 'boss_vital', gold: 'magnet', bounce: 'wind',
  crit: 'scope', blast: 'chain', fury: 'fire', break: 'break', leech: 'leech', magnet: 'magnet',
};
const CAT_COLOR = { atk: '#ff7a5e', surv: '#6fd66b', ctrl: '#68d4ff', econ: '#ffe27a' };
const DISABLED = 'rgba(6,8,26,0.55)';

function coinOnBrass(ctx, cx, cy, r, dim) {
  medallion(ctx, cx, cy, r, dim ? 'rgba(150,158,205,0.45)' : 'rgba(201,150,46,0.85)');
  drawIcon(ctx, 'coin', cx, cy, r * 0.62);
}

function fmtPct(v) {
  const r = Math.round(v * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

export class Talents {
  constructor() {
    this.frame = new PageFrame('天赋');
    this.tab = 'atk';
    this.press = null;
    this.pulse = {};
    this.t = 0;
    this.toast = null;
  }

  enter() {
    this.press = null;
    this.toast = null;
    this.t = 0;
    if (!TALENT_TABS.some(x => x.id === this.tab)) this.tab = 'atk';
  }

  activeTalents() { return TALENTS.filter(t => t.cat === this.tab); }

  // 顶部页签 + 共鸣条 + 列表可视区域
  layout(app) {
    const b = this.frame.body(app);
    const s = scaleOf(app.w, app.h);
    const tabGap = 6 * s;
    const tabW = (b.w - tabGap * 3) / 4;
    const tabH = 34 * s;
    const tabs = TALENT_TABS.map((tb, i) => ({
      ...tb, x: b.x + i * (tabW + tabGap), y: b.y, w: tabW, h: tabH,
    }));
    const resBar = { x: b.x, y: b.y + tabH + 8 * s, w: b.w, h: 30 * s };
    const listTop = resBar.y + resBar.h + 8 * s;
    const listH = Math.max(120 * s, b.y + b.h - listTop);
    const rowH = 104 * s, rowGap = 10 * s;
    return { b, s, tabs, resBar, listTop, listH, rowH, rowGap };
  }

  rows(app) {
    const L = this.layout(app);
    const list = this.activeTalents();
    return list.map((t, i) => ({
      t, x: L.b.x, y: L.listTop + i * (L.rowH + L.rowGap) - this.frame.scroll, w: L.b.w, h: L.rowH,
    }));
  }

  update(dt) {
    this.t += dt;
    if (this.toast) { this.toast.t += dt; if (this.toast.t > 1.8) this.toast = null; }
    for (const k in this.pulse) { this.pulse[k] += dt * 3; if (this.pulse[k] >= 1) delete this.pulse[k]; }
  }

  btnRect(r, s) {
    return { x: r.x + r.w - 112 * s, y: r.y + r.h - 50 * s, w: 100 * s, h: 39 * s };
  }

  onPress(x, y) {
    const app = this.app;
    if (this.frame.onDown(app, x, y)) { this.press = 'back'; return; }
    this.press = null;
    const L = this.layout(app);
    for (const tb of L.tabs) {
      if (x >= tb.x && x <= tb.x + tb.w && y >= tb.y && y <= tb.y + tb.h) {
        this.press = 'tab:' + tb.id;
        return;
      }
    }
    if (y < L.listTop || y > L.listTop + L.listH) return;
    for (const r of this.rows(app)) {
      const btn = this.btnRect(r, L.s);
      if (x >= btn.x && x <= btn.x + btn.w && y >= btn.y && y <= btn.y + btn.h) {
        this.press = r.t.id;
        return;
      }
    }
  }

  onMove(x, y) { this.frame.onMove(this.app, x, y); }

  onRelease(x, y) {
    const app = this.app;
    const p = this.press;
    this.press = null;
    if (this.frame.onUp() && p === 'back') { app.sound.uiBack(); app.go('home'); return; }
    if (!p || this.frame.moved) return;
    const L = this.layout(app);
    if (p.indexOf('tab:') === 0) {
      const next = p.slice(4);
      const tb = L.tabs.find(o => o.id === next);
      if (tb && x >= tb.x && x <= tb.x + tb.w && y >= tb.y && y <= tb.y + tb.h) {
        app.sound.uiTap();
        this.tab = next;
        this.frame.scroll = 0;
      }
      return;
    }
    if (y < L.listTop || y > L.listTop + L.listH) return;
    const r = this.rows(app).find(row => row.t.id === p);
    if (!r) return;
    const btn = this.btnRect(r, L.s);
    if (x < btn.x || x > btn.x + btn.w || y < btn.y || y > btn.y + btn.h) return;
    const lv = app.meta.talentLevel(p);
    if (lv >= r.t.max) {
      const br = app.meta.breakthroughTalent(p);
      if (br.ok) {
        app.sound.levelUp(); app.vibrate('heavy'); this.pulse[p] = 0;
        this.toast = { text: p === 'life' ? r.t.name + ' 突破至 ★' + br.tier + '（起始生命额外 +1）' : r.t.name + ' 突破至 ★' + br.tier + '（效果再提升 25%）', t: 0 };
      }
      else if (br.reason === 'no-gems') { app.sound.uiBack(); this.toast = { text: '钻石不够，需要 ' + br.cost.gems + ' 钻石', t: 0 }; }
      else if (br.reason === 'poor') { app.sound.uiBack(); this.toast = { text: '金币不够，需要 ' + br.cost.coins + ' 金币', t: 0 }; }
      else if (br.reason === 'max-tier') { app.sound.uiBack(); this.toast = { text: '这项天赋已经满破 ★3', t: 0 }; }
      return;
    }
    const res = app.meta.buyTalent(p);
    if (res.ok) { app.sound.levelUp(); app.vibrate('medium'); this.pulse[p] = 0; }
    else if (res.reason === 'poor') { app.sound.uiBack(); this.toast = { text: '金币不够，还差 ' + (res.cost - app.save.data.coins), t: 0 }; }
  }

  draw(ctx) {
    const app = this.app;
    const L = this.layout(app);
    const { s } = L;
    const d = app.save.data;
    this.frame.drawTop(ctx, app);

    // 4 大分类页签
    for (const tb of L.tabs) {
      const active = tb.id === this.tab;
      const sum = talentResonance(d.talents, tb.id).total;
      ctx.save();
      ctx.fillStyle = active ? tb.color + '33' : 'rgba(12,16,44,0.78)';
      roundRect(ctx, tb.x, tb.y, tb.w, tb.h, 10 * s); ctx.fill();
      ctx.strokeStyle = active ? tb.color : 'rgba(201,150,46,0.35)';
      ctx.lineWidth = active ? 2 : 1;
      roundRect(ctx, tb.x, tb.y, tb.w, tb.h, 10 * s); ctx.stroke();
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = active ? '#fff8e8' : C.creamDim;
      ctx.font = font(13 * s, active ? 900 : 700);
      ctx.fillText(tb.name + ' ' + sum, tb.x + tb.w / 2, tb.y + tb.h / 2 + 0.5);
      ctx.restore();
    }

    // 分类共鸣里程碑条（15 / 30 / 45 级激活）
    const res = talentResonance(d.talents, this.tab);
    const col = CAT_COLOR[this.tab] || C.brassLight;
    ctx.save();
    ctx.fillStyle = 'rgba(8,11,34,0.82)';
    roundRect(ctx, L.resBar.x, L.resBar.y, L.resBar.w, L.resBar.h, 9 * s); ctx.fill();
    ctx.strokeStyle = res.stage > 0 ? col : 'rgba(201,150,46,0.3)';
    ctx.lineWidth = 1;
    roundRect(ctx, L.resBar.x, L.resBar.y, L.resBar.w, L.resBar.h, 9 * s); ctx.stroke();
    const curTxt = res.stage > 0 ? res.def.name + ' Lv.' + res.stage + '：' + res.def.fmt(res.bonus) : res.def.name + '：' + res.total + '/15 解锁 ' + res.def.fmt(res.def.bonuses[0]);
    const nextTxt = res.stage > 0 && res.next ? '（下一档 ' + res.total + '/' + res.next + '）' : '';
    const lineTxt = curTxt + nextTxt;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = res.stage > 0 ? col : C.creamDim;
    ctx.font = font(fitText(ctx, lineTxt, L.resBar.w - 18 * s, 11.5, 700, s), 700, s);
    ctx.fillText(lineTxt, L.resBar.x + L.resBar.w / 2, L.resBar.y + L.resBar.h / 2 - 1 * s);
    const pct = res.next ? Math.min(1, res.total / res.next) : 1;
    progressBar(ctx, L.resBar.x + 12 * s, L.resBar.y + L.resBar.h - 5 * s, L.resBar.w - 24 * s, 3 * s, pct, col);
    ctx.restore();

    // 可滚动的 5 项天赋卡片
    const list = this.activeTalents();
    const total = list.length * (L.rowH + L.rowGap);
    this.frame.maxScroll = Math.max(0, total - L.listH);
    this.frame.scroll = Math.min(this.frame.scroll, this.frame.maxScroll);

    ctx.save();
    ctx.beginPath();
    ctx.rect(L.b.x - 4, L.listTop - 2, L.b.w + 8, L.listH + 4);
    ctx.clip();
    ctx.translate(0, -this.frame.scroll);
    for (let i = 0; i < list.length; i++) this.row(ctx, list[i], i, app, L);
    ctx.restore();

    if (this.toast) this.drawToast(ctx, app, s);
  }

  row(ctx, t, i, app, L) {
    const { s } = L;
    const x = L.b.x, y = L.listTop + i * (L.rowH + L.rowGap), w = L.b.w, h = L.rowH;
    const lv = app.meta.talentLevel(t.id);
    const tier = app.meta.talentTier(t.id);
    const maxed = lv >= t.max;
    const maxBreak = maxed && tier >= TALENT_MAX_TIER;
    const cost = app.meta.talentCost(t.id);
    const bCost = app.meta.breakthroughCost(t.id);
    const k = this.pulse[t.id] == null ? 1 : 1 + 0.08 * Math.sin(this.pulse[t.id] * Math.PI);
    const accent = CAT_COLOR[t.cat] || C.brassLight;

    woodPanel(ctx, x, y, w, h, { radius: 13, shadow: false });
    ctx.save();
    ctx.translate(x + 38 * s, y + 40 * s);
    ctx.scale(k, k);
    medallion(ctx, 0, 0, 24 * s, tier > 0 ? '#ffe27a' : accent, (tier > 0 ? '#ffe27a' : accent) + '40');
    if (SKILL_ICONS[t.id] && hasIconTexture(SKILL_ICONS[t.id])) drawRelicIcon(ctx, SKILL_ICONS[t.id], 0, 0, 14 * s, C.brassLight);
    else if (RELIC_ICONS[t.id]) drawRelicIcon(ctx, RELIC_ICONS[t.id], 0, 0, 14 * s, accent);
    else drawIcon(ctx, ICONS[t.id] || 'star', 0, 0, 14 * s, accent);
    ctx.restore();

    // 名称与突破星标
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = C.cream;
    ctx.font = font(17 * s, 900);
    const starTxt = tier > 0 ? ' ' + '★'.repeat(tier) : '';
    ctx.fillText(t.name, x + 72 * s, y + 21 * s);
    if (starTxt) {
      const nw = ctx.measureText(t.name).width;
      ctx.fillStyle = '#ffe27a';
      ctx.font = font(12 * s, 900);
      ctx.fillText(starTxt, x + 72 * s + nw, y + 21 * s);
    }

    ctx.fillStyle = maxBreak ? '#ffe27a' : maxed ? '#c47bff' : C.brassLight;
    ctx.font = font(12 * s, 700);
    ctx.textAlign = 'right';
    ctx.fillText(maxBreak ? '已满破 ★3' : maxed ? '满级可突破' : '等级 ' + lv + ' / ' + t.max, x + w - 14 * s, y + 21 * s);

    // 效果说明
    const text = this.describe(t, lv, tier);
    ctx.fillStyle = C.creamDim;
    ctx.font = font(12 * s, 400);
    const lines = wrapText(ctx, text, w - 72 * s - 118 * s, 2);
    drawLines(ctx, lines, x + 72 * s, y + 36 * s, 16 * s);

    // 等级条
    progressBar(ctx, x + 16 * s, y + h - 24 * s, w - 146 * s, 7 * s, lv / t.max, maxed ? '#ffe27a' : C.xpTeal, { frame: true });

    // 右侧按钮：升级 / 钻石突破 / 已满破
    const btn = this.btnRect({ x, y, w, h }, s);
    const pressed = this.press === t.id;
    if (maxBreak) {
      ctx.fillStyle = DISABLED;
      roundRect(ctx, btn.x, btn.y, btn.w, btn.h, 10 * s); ctx.fill();
      ctx.strokeStyle = 'rgba(255,226,122,0.5)'; ctx.lineWidth = 1.2;
      roundRect(ctx, btn.x + 0.6, btn.y + 0.6, btn.w - 1.2, btn.h - 1.2, 10 * s); ctx.stroke();
      ctx.fillStyle = '#ffe27a'; ctx.font = font(13 * s, 800); ctx.textAlign = 'center';
      ctx.fillText('已满破', btn.x + btn.w / 2, btn.y + btn.h / 2 + 1);
    } else if (maxed && bCost) {
      const canBreak = app.save.data.gems >= bCost.gems && app.save.data.coins >= bCost.coins;
      const btnOpts = canBreak
        ? { top: '#d4a2ff', bottom: '#7a3fc0', side: '#3d1968', textColor: '#ffffff' }
        : { top: '#3c4370', bottom: '#222748', side: '#13162e' };
      const oy = pressed ? 3 : 0;
      brassButton(ctx, btn.x, btn.y, btn.w, btn.h, null, pressed ? 1 : 0, btnOpts);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = canBreak ? '#fff8ff' : 'rgba(217,195,155,0.68)';
      ctx.font = font(11 * s, 900);
      ctx.fillText('突破 ★' + (tier + 1), btn.x + btn.w / 2, btn.y + 12 * s - oy);
      const cTxt = bCost.coins >= 1000 ? (bCost.coins / 1000) + 'k' : String(bCost.coins);
      const costLine = bCost.gems + '钻 ' + cTxt + '金';
      ctx.font = font(fitText(ctx, costLine, btn.w - 10 * s, 10, 800, s), 800, s);
      ctx.fillText(costLine, btn.x + btn.w / 2, btn.y + 27 * s - oy);
    } else {
      const afford = app.save.data.coins >= cost;
      const oy = pressed ? 3 : 0;
      const btnOpts = afford ? { textColor: C.ink } : { top: '#3c4370', bottom: '#222748', side: '#13162e' };
      brassButton(ctx, btn.x, btn.y, btn.w, btn.h, null, pressed ? 1 : 0, btnOpts);
      coinOnBrass(ctx, btn.x + 20 * s, btn.y + btn.h / 2 - oy, 8.5 * s, !afford);
      ctx.fillStyle = afford ? C.ink : 'rgba(217,195,155,0.62)';
      ctx.font = font(12.5 * s, 900); ctx.textAlign = 'left';
      ctx.fillText(cost >= 10000 ? (cost / 1000).toFixed(1) + 'k' : String(cost), btn.x + 32 * s, btn.y + btn.h / 2 + 1 - oy);
    }
  }

  static lineText(label, per, effLv, max, rawLv) {
    if (rawLv === 0) return label + ' +' + fmtPct(per) + '% / 级';
    return label + ' +' + fmtPct(per * effLv) + '%' + (rawLv >= max ? '（已满）' : '，每级 +' + fmtPct(per) + '%');
  }

  static tierText(label, every, gain, unit, lv, max) {
    const cur = Math.floor(lv / every) * gain;
    const need = every - lv % every;
    const curText = label + ' +' + cur + unit;
    if (lv >= max) return curText;
    const prog = lv % every > 0 ? '（' + (lv % every) + '/' + every + '）' : '';
    return cur === 0 ? '再升 ' + need + ' 级' + label + ' +' + gain + unit + prog : curText + '，再升 ' + need + ' 级+' + gain + unit + prog;
  }

  describe(t, lv, tier) {
    const eff = talentPower({ [t.id]: lv }, { [t.id]: tier || 0 }, t.id);
    switch (t.id) {
      case 'sharp': return Talents.lineText('链锤伤害', 8, eff, t.max, lv);
      case 'balls': return Talents.lineText('锤头变大', 2, eff, t.max, lv);
      case 'life': {
        const base = Talents.tierText('起始生命', 5, 1, ' 点', lv, t.max);
        return tier > 0 ? base + '（突破额外 +' + tier + ' 点）' : (lv >= t.max ? base + '（突破每阶额外 +1 点）' : base);
      }
      case 'gold': return Talents.lineText('金币获取', 10, eff, t.max, lv);
      case 'bounce': return Talents.lineText('手臂发力', 4, eff, t.max, lv);
      case 'luck': return Talents.lineText('高稀有概率', 2, eff, t.max, lv);
      case 'crit': return lv === 0 ? '暴击率 +1.5%、暴伤 +6% / 级' : '暴击率 +' + fmtPct(eff * 1.5) + '%，暴伤 +' + fmtPct(eff * 6) + '%';
      case 'blast': return Talents.lineText('爆炸范围', 3, eff, t.max, lv);
      case 'fury': return '暴走充能 +' + fmtPct(eff * 5) + '% · ' + Talents.tierText('刷新', 5, 1, ' 次', lv, t.max);
      case 'evolve': return '进化属性 +' + fmtPct(eff * 6) + '% · ' + Talents.tierText('起始阶数', 3, 1, ' 阶', lv, t.max);
      case 'break': return '破盾增伤 +' + fmtPct(eff * 5) + '% · ' + Talents.tierText('砸锅', 5, 1, ' 口', lv, t.max);
      case 'bossbane': return Talents.lineText('对Boss/精英伤害', 6, eff, t.max, lv);
      case 'aegis': return '开局保护 +' + fmtPct(eff * 6) + '% · ' + Talents.tierText('开局护盾', 5, 1, ' 层', lv, t.max);
      case 'revive_hp': return Talents.lineText('受击无敌/震退', 8, eff, t.max, lv);
      case 'leech': return lv === 0 ? '累计击杀回血（每级加速 10%）' : '嗜血回血效率 +' + fmtPct(eff * 10) + '%';
      case 'whip': return lv === 0 ? '甩鞭伤害 +6%、窗口 +4% / 级' : '甩鞭伤害 +' + fmtPct(eff * 6) + '%，窗口 +' + fmtPct(eff * 4) + '%';
      case 'knock': return Talents.lineText('击飞/撞墙伤害', 8, eff, t.max, lv);
      case 'xp': return Talents.lineText('经验获取', 5, eff, t.max, lv);
      case 'magnet': return Talents.lineText('吸附与道具时长', 8, eff, t.max, lv);
      case 'discount': return Talents.lineText('过波奖金与离线', 10, eff, t.max, lv);
      default: return t.desc;
    }
  }

  drawToast(ctx, app, s) {
    const t = this.toast.t;
    const a = t < 0.15 ? t / 0.15 : t > 1.4 ? Math.max(0, (1.8 - t) / 0.4) : 1;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = font(13 * s, 700);
    const tw = Math.min(app.w - 32 * s, ctx.measureText(this.toast.text).width + 32 * s);
    const x = (app.w - tw) / 2, y = app.h - app.safeBottom - 54 * s;
    ctx.fillStyle = 'rgba(8,10,32,0.92)';
    roundRect(ctx, x, y, tw, 36 * s, 18 * s); ctx.fill();
    ctx.fillStyle = C.cream; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(this.toast.text, app.w / 2, y + 18 * s + 1);
    ctx.restore();
  }
}
