// 链锤与角色页：双页签切换「链锤」（8 把链锤解锁、装备与 1~5 星锻造）与「角色」（脑核进化 + 3 位女性主角皮肤）。

import { C, font, scaleOf } from '../ui/theme.js';
import { woodPanel, brassButton, woodButton, roundRect, fitText, medallion } from '../ui/widgets.js';
import { drawIcon, drawCustomHammerIcon } from '../ui/icons.js';
import { drawSprite } from '../ui/sprites.js';
import { PageFrame } from './pageFrame.js';
import { BALLS, BALL_EFFECT_INFO, BALL_MAX_STAR, HERO_SKINS } from '../game/data.js';

const ROW_H = 142;
const HERO_ROW_H = 112;
const GAP = 11;
const SLOT = 'rgba(6,8,26,0.6)';

function coinOnBrass(ctx, cx, cy, r, dim) {
  medallion(ctx, cx, cy, r, dim ? 'rgba(150,158,205,0.45)' : 'rgba(201,150,46,0.85)');
  drawIcon(ctx, 'coin', cx, cy, r * 0.62);
}

export class Balls {
  constructor() {
    this.frame = new PageFrame('链锤');
    this.tab = 'balls';
    this.press = null;
    this.t = 0;
    this.toast = null;
  }

  enter(params) {
    this.press = null;
    this.toast = null;
    this.t = 0;
    this.tab = params && params.tab === 'heroes' ? 'heroes' : 'balls';
    this.frame.title = this.tab === 'heroes' ? '主角角色' : '链锤';
    this.frame.scroll = 0;
  }

  layout(app) {
    const b = this.frame.body(app);
    const s = scaleOf(app.w, app.h);
    const tGap = 8 * s, tW = (b.w - tGap) / 2, tH = 34 * s;
    const tabs = [
      { id: 'balls', name: '链锤 (' + BALLS.length + ')', color: '#ffe27a', x: b.x, y: b.y, w: tW, h: tH },
      { id: 'heroes', name: '角色 (' + HERO_SKINS.length + ')', color: '#ff8ec8', x: b.x + tW + tGap, y: b.y, w: tW, h: tH },
    ];
    const listTop = b.y + tH + 8 * s;
    const listH = Math.max(120 * s, b.y + b.h - listTop);
    return { b, s, tabs, listTop, listH };
  }

  rows(app) {
    const L = this.layout(app);
    const { b, s } = L;
    const h = ROW_H * s;
    const y0 = L.listTop + 30 * s;
    return BALLS.map((ball, i) => {
      const y = y0 + i * (h + GAP * s);
      return {
        ball, x: b.x, y, w: b.w, h,
        btn: { x: b.x + b.w - 114 * s, y: y + h - 50 * s, w: 102 * s, h: 38 * s },
        starBtn: { x: b.x + 14 * s, y: y + h - 50 * s, w: Math.min(182 * s, b.w - 140 * s), h: 38 * s },
      };
    });
  }

  heroRows(app) {
    const L = this.layout(app);
    const { b, s } = L;
    const h = HERO_ROW_H * s;
    return HERO_SKINS.map((hero, i) => {
      const y = L.listTop + i * (h + GAP * s);
      return {
        hero, x: b.x, y, w: b.w, h,
        btn: { x: b.x + b.w - 116 * s, y: y + h - 48 * s, w: 104 * s, h: 38 * s },
      };
    });
  }

  hit(r, x, y) { return r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h; }

  update(dt) {
    this.t += dt;
    if (this.toast) { this.toast.t += dt; if (this.toast.t > 1.8) this.toast = null; }
  }

  onPress(x, y) {
    const app = this.app;
    if (this.frame.onDown(app, x, y)) { this.press = 'back'; return; }
    this.press = null;
    const L = this.layout(app);
    for (const tb of L.tabs) {
      if (this.hit(tb, x, y)) { this.press = 'tab:' + tb.id; return; }
    }
    if (y < L.listTop || y > L.listTop + L.listH) return;
    const dy = this.frame.scroll;
    if (this.tab === 'heroes') {
      for (const r of this.heroRows(app)) {
        const by = r.btn.y - dy;
        if (x >= r.btn.x && x <= r.btn.x + r.btn.w && y >= by && y <= by + r.btn.h) {
          this.press = 'hero:' + r.hero.id; return;
        }
      }
      return;
    }
    for (const r of this.rows(app)) {
      const by = r.btn.y - dy;
      if (x >= r.btn.x && x <= r.btn.x + r.btn.w && y >= by && y <= by + r.btn.h) { this.press = r.ball.id; return; }
      if (app.meta.ownBall(r.ball.id)) {
        const sy = r.starBtn.y - dy;
        if (x >= r.starBtn.x && x <= r.starBtn.x + r.starBtn.w && y >= sy && y <= sy + r.starBtn.h) {
          this.press = 'star:' + r.ball.id; return;
        }
      }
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
    const L = this.layout(app);
    if (p.indexOf('tab:') === 0) {
      const next = p.slice(4);
      const tb = L.tabs.find(o => o.id === next);
      if (tb && this.hit(tb, x, y)) {
        app.sound.uiTap();
        this.tab = next;
        this.frame.title = next === 'heroes' ? '主角角色' : '链锤';
        this.frame.scroll = 0;
      }
      return;
    }
    if (y < L.listTop || y > L.listTop + L.listH) return;
    if (p.indexOf('hero:') === 0) {
      const id = p.slice(5);
      const r = this.heroRows(app).find(row => row.hero.id === id);
      if (!r) return;
      const by = r.btn.y - this.frame.scroll;
      if (x < r.btn.x || x > r.btn.x + r.btn.w || y < by || y > by + r.btn.h) return;
      if (app.meta.ownHero(id)) {
        if (app.meta.equipHero(id)) { app.sound.pick(); app.vibrate('light'); this.toast = { text: '已切换角色「' + r.hero.name + '」', t: 0 }; }
      } else {
        const res = app.meta.buyHero(id);
        if (res.ok) { app.sound.levelUp(); app.vibrate('medium'); app.meta.equipHero(id); this.toast = { text: '解锁并切换「' + r.hero.name + '」！', t: 0 }; }
        else if (res.reason === 'no-gems') { app.sound.uiBack(); this.toast = { text: '钻石不够，需要 ' + res.costGems + ' 钻石', t: 0 }; }
        else if (res.reason === 'poor') { app.sound.uiBack(); this.toast = { text: '金币不够，还差 ' + (res.cost - app.save.data.coins), t: 0 }; }
      }
      return;
    }
    if (p.indexOf('star:') === 0) {
      const id = p.slice(5);
      const r = this.rows(app).find(row => row.ball.id === id);
      if (!r) return;
      const sy = r.starBtn.y - this.frame.scroll;
      if (x < r.starBtn.x || x > r.starBtn.x + r.starBtn.w || y < sy || y > sy + r.starBtn.h) return;
      const res = app.meta.upgradeBallStar(id);
      if (res.ok) { app.sound.levelUp(); app.vibrate('medium'); this.toast = { text: r.ball.name + ' 锻造升至 ★' + res.star + '！', t: 0 }; }
      else if (res.reason === 'no-ore') { app.sound.uiBack(); this.toast = { text: '矿石不足，需要 ' + res.cost.ore + ' 矿石（营地/宝箱获取）', t: 0 }; }
      else if (res.reason === 'poor') { app.sound.uiBack(); this.toast = { text: '金币不够，还差 ' + (res.cost.coins - app.save.data.coins), t: 0 }; }
      else if (res.reason === 'maxed') { app.sound.uiBack(); this.toast = { text: '已满 ★' + BALL_MAX_STAR + ' 星', t: 0 }; }
      return;
    }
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
      else if (res.reason === 'no-gems') { app.sound.uiBack(); this.toast = { text: '钻石不够，需要 ' + res.costGems + ' 钻石', t: 0 }; }
      else if (res.reason === 'poor') { app.sound.uiBack(); this.toast = { text: '金币不够，还差 ' + (res.cost - app.save.data.coins), t: 0 }; }
    }
  }

  draw(ctx) {
    const app = this.app;
    const L = this.layout(app);
    const { s, b, tabs, listTop, listH } = L;
    this.frame.drawTop(ctx, app);

    // 双页签：链锤 / 角色
    for (const tb of tabs) {
      const active = tb.id === this.tab;
      ctx.save();
      ctx.fillStyle = active ? tb.color + '30' : 'rgba(12,16,44,0.78)';
      roundRect(ctx, tb.x, tb.y, tb.w, tb.h, 10 * s); ctx.fill();
      ctx.strokeStyle = active ? tb.color : 'rgba(201,150,46,0.35)';
      ctx.lineWidth = active ? 2 : 1;
      roundRect(ctx, tb.x, tb.y, tb.w, tb.h, 10 * s); ctx.stroke();
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = active ? '#fff8e8' : C.creamDim;
      ctx.font = font(13.5 * s, active ? 900 : 700);
      ctx.fillText(tb.name, tb.x + tb.w / 2, tb.y + tb.h / 2 + 0.5);
      ctx.restore();
    }

    const total = this.tab === 'heroes'
      ? HERO_SKINS.length * (HERO_ROW_H * s + GAP * s) + 12 * s
      : 30 * s + BALLS.length * (ROW_H * s + GAP * s) + 8 * s;
    this.frame.maxScroll = Math.max(0, total - listH);
    this.frame.scroll = Math.min(this.frame.scroll, this.frame.maxScroll);

    ctx.save();
    ctx.beginPath(); ctx.rect(b.x - 4, listTop - 2, b.w + 8, listH + 4); ctx.clip();
    ctx.translate(0, -this.frame.scroll);
    if (this.tab === 'heroes') {
      for (const r of this.heroRows(app)) this.drawHeroRow(ctx, r, app, s);
    } else {
      // 矿石资源条
      ctx.fillStyle = 'rgba(14,12,42,0.78)';
      roundRect(ctx, b.x, listTop, b.w, 24 * s, 8 * s); ctx.fill();
      ctx.strokeStyle = 'rgba(168,110,255,0.45)'; ctx.lineWidth = 1; ctx.stroke();
      drawIcon(ctx, 'ore', b.x + 15 * s, listTop + 12 * s, 7 * s, '#c89bff');
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#e5beff'; ctx.font = font(11.5 * s, 800);
      ctx.fillText('锻造矿石：' + (app.save.data.ore || 0), b.x + 26 * s, listTop + 12.5 * s);
      ctx.textAlign = 'right'; ctx.fillStyle = C.creamDim; ctx.font = font(10 * s, 500);
      ctx.fillText('营地补给箱 / 空投 / 活跃宝箱获取', b.x + b.w - 10 * s, listTop + 12.5 * s);
      for (const r of this.rows(app)) this.row(ctx, r, app, s);
    }
    ctx.restore();
    if (this.toast) this.drawToast(ctx, app, s);
  }

  drawHeroRow(ctx, r, app, s) {
    const { hero, x, y, w, h, btn } = r;
    const owned = app.meta.ownHero(hero.id);
    const equipped = (app.save.data.heroSkin || 'classic') === hero.id;
    woodPanel(ctx, x, y, w, h, { radius: 14, shadow: false, top: equipped ? '#3a2b5c' : undefined, bottom: equipped ? '#1a1438' : undefined });
    const bob = equipped ? Math.sin(this.t * 3) * 2.5 * s : 0;
    const ix = x + 48 * s, iy = y + h / 2;
    medallion(ctx, ix, iy, 32 * s, owned ? hero.color : C.panelEdge, owned ? hero.color + '44' : null);
    const spriteKey = hero.id === 'classic' ? 'hero_4' : ('hero_' + hero.id);
    if (!drawSprite(ctx, app.assets, spriteKey, ix, iy + bob, 56 * s)) {
      drawIcon(ctx, 'hero', ix, iy + bob, 22 * s, hero.color);
    }
    if (!owned) {
      ctx.fillStyle = 'rgba(6,8,26,0.58)';
      ctx.beginPath(); ctx.arc(ix, iy, 30 * s, 0, Math.PI * 2); ctx.fill();
      drawIcon(ctx, 'lock', ix, iy, 12 * s);
    }
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    if (equipped) {
      ctx.fillStyle = C.brassLight; ctx.font = font(10 * s, 800);
      ctx.fillText('出战中', x + 90 * s, y + 18 * s);
    }
    ctx.fillStyle = owned ? C.cream : C.creamDim;
    ctx.font = font(17 * s, 900);
    ctx.fillText(hero.name, x + 90 * s, y + 36 * s);
    const nw = ctx.measureText(hero.name).width;
    ctx.font = font(9.5 * s, 800);
    const tw = ctx.measureText(hero.tag).width + 10 * s;
    ctx.fillStyle = 'rgba(8,10,32,0.75)';
    roundRect(ctx, x + 96 * s + nw, y + 28 * s, tw, 16 * s, 8 * s); ctx.fill();
    ctx.strokeStyle = hero.color; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = hero.color; ctx.textAlign = 'center';
    ctx.fillText(hero.tag, x + 96 * s + nw + tw / 2, y + 36.5 * s);
    ctx.textAlign = 'left';
    ctx.fillStyle = owned ? C.creamDim : '#8f8ab0';
    ctx.font = font(fitText(ctx, hero.passive, w - 106 * s, 11.5, 400, s), 400, s);
    ctx.fillText(hero.passive, x + 90 * s, y + 58 * s);

    const pressed = this.press === 'hero:' + hero.id ? 1 : 0;
    if (equipped) {
      ctx.fillStyle = SLOT;
      roundRect(ctx, btn.x, btn.y, btn.w, btn.h, 10 * s); ctx.fill();
      ctx.strokeStyle = 'rgba(201,150,46,0.55)'; ctx.lineWidth = 1.2;
      roundRect(ctx, btn.x + 0.6, btn.y + 0.6, btn.w - 1.2, btn.h - 1.2, 10 * s); ctx.stroke();
      ctx.fillStyle = C.brassLight; ctx.font = font(13 * s, 800); ctx.textAlign = 'center';
      ctx.fillText('出战中', btn.x + btn.w / 2, btn.y + btn.h / 2 + 1);
    } else if (owned) {
      woodButton(ctx, btn.x, btn.y, btn.w, btn.h, '切换', pressed, { size: 14 * s });
    } else {
      const oy = pressed ? 3 : 0;
      const afford = app.save.data.coins >= hero.cost && (!hero.costGems || app.save.data.gems >= hero.costGems);
      const btnOpts = afford ? { textColor: C.ink } : { top: '#3c4370', bottom: '#222748', side: '#13162e' };
      brassButton(ctx, btn.x, btn.y, btn.w, btn.h, null, pressed, btnOpts);
      const txt = hero.costGems ? (hero.cost + '金+' + hero.costGems + '钻') : String(hero.cost);
      ctx.fillStyle = afford ? C.ink : 'rgba(217,195,155,0.62)';
      ctx.font = font(fitText(ctx, txt, btn.w - 10 * s, 11, 900, s), 900, s);
      ctx.textAlign = 'center';
      ctx.fillText(txt, btn.x + btn.w / 2, btn.y + btn.h / 2 + 1 - oy);
    }
  }

  row(ctx, r, app, s) {
    const { ball, x, y, w, h, btn, starBtn } = r;
    const owned = app.meta.ownBall(ball.id);
    const equipped = app.save.data.ball === ball.id;
    const star = app.meta.ballStar ? app.meta.ballStar(ball.id) : 0;
    const accent = equipped ? '#3a4590' : undefined;
    woodPanel(ctx, x, y, w, h, { radius: 14, shadow: false, top: accent, bottom: equipped ? '#1c2258' : undefined });
    const bob = equipped ? Math.sin(this.t * 3) * 3 * s : 0;
    medallion(ctx, x + 46 * s, y + 46 * s, 28 * s, owned ? ball.core : C.panelEdge, owned ? ball.core + '4d' : null);
    if (!drawSprite(ctx, app.assets, 'hammer_' + ball.id, x + 46 * s, y + 46 * s + bob, 46 * s)) {
      if (!drawCustomHammerIcon(ctx, ball, x + 46 * s, y + 46 * s + bob, 19 * s, this.t)) {
        drawIcon(ctx, 'ball', x + 46 * s, y + 46 * s + bob, (owned ? 23 : 20) * s, ball.core);
      }
    }
    if (!owned) {
      ctx.fillStyle = 'rgba(6,8,26,0.62)';
      ctx.beginPath(); ctx.arc(x + 46 * s, y + 46 * s, 25 * s, 0, Math.PI * 2); ctx.fill();
      drawIcon(ctx, 'lock', x + 46 * s, y + 46 * s, 12 * s);
    }
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    if (equipped) {
      ctx.fillStyle = C.brassLight; ctx.font = font(10 * s, 800);
      ctx.fillText('使用中', x + 84 * s, y + 14 * s);
    }
    ctx.fillStyle = owned ? C.cream : C.creamDim;
    ctx.font = font(18 * s, 900);
    ctx.fillText(ball.name, x + 84 * s, y + 32 * s);
    const nameW = ctx.measureText(ball.name).width;
    const eff = BALL_EFFECT_INFO[ball.effect || 'none'];
    let tagEnd = x + 84 * s + nameW + 6 * s;
    if (eff) {
      ctx.font = font(9.5 * s, 800);
      const tw = ctx.measureText(eff.tag).width + 10 * s;
      ctx.fillStyle = 'rgba(8,10,32,0.75)';
      roundRect(ctx, tagEnd, y + 24 * s, tw, 16 * s, 8 * s); ctx.fill();
      ctx.strokeStyle = eff.color; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = eff.color; ctx.textAlign = 'center';
      ctx.fillText(eff.tag, tagEnd + tw / 2, y + 32.5 * s);
      ctx.textAlign = 'left';
      tagEnd += tw + 8 * s;
    }
    if (owned && star > 0) {
      ctx.fillStyle = '#ffe27a'; ctx.font = font(11 * s, 900);
      ctx.fillText('★'.repeat(star), tagEnd, y + 32.5 * s);
    }
    ctx.fillStyle = owned ? C.creamDim : '#8f8ab0';
    ctx.font = font(fitText(ctx, ball.passive, w - 98 * s, 12, 400, s), 400, s);
    ctx.fillText(ball.passive, x + 84 * s, y + 54 * s);
    if (ball.star3Desc) {
      ctx.fillStyle = star >= 3 ? '#ffe27a' : 'rgba(196,155,255,0.85)';
      ctx.font = font(fitText(ctx, ball.star3Desc, w - 98 * s, 10.5, 600, s), 600, s);
      ctx.fillText(ball.star3Desc, x + 84 * s, y + 72 * s);
    }

    // 左侧锻造升星按钮（已拥有才显示）
    if (owned) {
      const sCost = app.meta.ballStarCost(ball.id);
      if (!sCost) {
        ctx.fillStyle = SLOT;
        roundRect(ctx, starBtn.x, starBtn.y, starBtn.w, starBtn.h, 9 * s); ctx.fill();
        ctx.fillStyle = '#ffe27a'; ctx.font = font(12 * s, 800); ctx.textAlign = 'center';
        ctx.fillText('已满 ★' + BALL_MAX_STAR + ' 星', starBtn.x + starBtn.w / 2, starBtn.y + starBtn.h / 2 + 1);
      } else {
        const ok = app.save.data.coins >= sCost.coins && (app.save.data.ore || 0) >= sCost.ore;
        woodButton(ctx, starBtn.x, starBtn.y, starBtn.w, starBtn.h, null, this.press === 'star:' + ball.id ? 1 : 0, {});
        const label = '升★' + (star + 1) + '  ' + sCost.coins + '金 ' + sCost.ore + '矿';
        ctx.fillStyle = ok ? '#e5beff' : 'rgba(217,195,155,0.58)';
        ctx.font = font(fitText(ctx, label, starBtn.w - 14 * s, 11.5, 800, s), 800, s);
        ctx.textAlign = 'center';
        ctx.fillText(label, starBtn.x + starBtn.w / 2, starBtn.y + starBtn.h / 2 + 1);
      }
    }

    // 右侧装备/购买按钮
    const pressed = this.press === ball.id ? 1 : 0;
    if (equipped) {
      ctx.fillStyle = SLOT;
      roundRect(ctx, btn.x, btn.y, btn.w, btn.h, 10 * s); ctx.fill();
      ctx.strokeStyle = 'rgba(201,150,46,0.55)'; ctx.lineWidth = 1.2;
      roundRect(ctx, btn.x + 0.6, btn.y + 0.6, btn.w - 1.2, btn.h - 1.2, 10 * s); ctx.stroke();
      ctx.fillStyle = C.brassLight; ctx.font = font(13.5 * s, 800); ctx.textAlign = 'center';
      ctx.fillText('已装备', btn.x + btn.w / 2, btn.y + btn.h / 2 + 1);
    } else if (owned) {
      woodButton(ctx, btn.x, btn.y, btn.w, btn.h, '装备', pressed, { size: 14 * s });
    } else {
      const oy = pressed ? 3 : 0;
      const afford = app.save.data.coins >= ball.cost && (!ball.costGems || app.save.data.gems >= ball.costGems);
      const btnOpts = afford ? { textColor: C.ink } : { top: '#3c4370', bottom: '#222748', side: '#13162e' };
      brassButton(ctx, btn.x, btn.y, btn.w, btn.h, null, pressed, btnOpts);
      if (ball.costGems) {
        const txt = ball.cost + '金+' + ball.costGems + '钻';
        ctx.fillStyle = afford ? C.ink : 'rgba(217,195,155,0.62)';
        ctx.font = font(fitText(ctx, txt, btn.w - 10 * s, 11, 900, s), 900, s);
        ctx.textAlign = 'center';
        ctx.fillText(txt, btn.x + btn.w / 2, btn.y + btn.h / 2 + 1 - oy);
      } else {
        coinOnBrass(ctx, btn.x + 21 * s, btn.y + btn.h / 2 - oy, 9 * s, !afford);
        ctx.fillStyle = afford ? C.ink : 'rgba(217,195,155,0.62)';
        ctx.font = font(13.5 * s, 900); ctx.textAlign = 'left';
        ctx.fillText(String(ball.cost), btn.x + 34 * s, btn.y + btn.h / 2 + 1 - oy);
      }
    }
  }

  drawToast(ctx, app, s) {
    const t = this.toast.t;
    const a = t < 0.15 ? t / 0.15 : t > 1.3 ? Math.max(0, (1.8 - t) / 0.5) : 1;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = font(13 * s, 700);
    const tw = Math.min(app.w - 28 * s, ctx.measureText(this.toast.text).width + 32 * s);
    const x = (app.w - tw) / 2, y = app.h - app.safeBottom - 54 * s;
    ctx.fillStyle = 'rgba(8,10,32,0.92)';
    roundRect(ctx, x, y, tw, 36 * s, 18 * s); ctx.fill();
    ctx.fillStyle = C.cream; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(this.toast.text, app.w / 2, y + 18 * s + 1);
    ctx.restore();
  }
}
