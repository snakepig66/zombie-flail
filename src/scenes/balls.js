// 链锤与角色页：双页签切换「链锤」（8 把链锤解锁、装备与 1~5 星锻造）与「角色」（脑核进化 + 3 位女性主角皮肤）。

import { C, font, scaleOf } from '../ui/theme.js';
import { woodPanel, brassButton, woodButton, roundRect, fitText, medallion } from '../ui/widgets.js';
import { drawIcon, drawCustomHammerIcon } from '../ui/icons.js';
import { drawSprite } from '../ui/sprites.js';
import { PageFrame } from './pageFrame.js';
import { BALLS, BALL_EFFECT_INFO, BALL_MAX_LEVEL, BALL_MAX_STAR, BALL_LEVEL_MILESTONES, HERO_SKINS, WEAPON_TYPES, ULTIMATES } from '../game/data.js';

const ROW_H = 158;
const HERO_ROW_H = 112;
const GAP = 11;
const SLOT = 'rgba(6,8,26,0.6)';

function coinOnBrass(ctx, cx, cy, r, dim) {
  medallion(ctx, cx, cy, r, dim ? 'rgba(150,158,205,0.45)' : 'rgba(201,150,46,0.85)');
  drawIcon(ctx, 'coin', cx, cy, r * 0.62);
}

export class Balls {
  constructor() {
    this.frame = new PageFrame('武器');
    this.tab = 'balls';
    this.press = null;
    this.detailId = null;
    this.t = 0;
    this.toast = null;
  }

  enter(params) {
    this.press = null;
    this.detailId = null;
    this.toast = null;
    this.t = 0;
    this.tab = params && params.tab === 'heroes' ? 'heroes' : 'balls';
    this.frame.title = this.tab === 'heroes' ? '主角角色' : '武器';
    this.frame.scroll = 0;
  }

  layout(app) {
    const b = this.frame.body(app);
    const s = scaleOf(app.w, app.h);
    const tGap = 8 * s, tW = (b.w - tGap) / 2, tH = 34 * s;
    const tabs = [
      { id: 'balls', name: '武器 (' + BALLS.length + ')', color: '#ffe27a', x: b.x, y: b.y, w: tW, h: tH },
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
      const bx = b.x + 12 * s;
      const bw = b.w - 24 * s;
      const gap = 6 * s;
      const eqW = 86 * s;
      const stW = 94 * s;
      const lvW = Math.max(82 * s, bw - eqW - stW - gap * 2);
      const by = y + h - 48 * s;
      const bh = 36 * s;
      return {
        ball, x: b.x, y, w: b.w, h,
        lvBtn: { x: bx, y: by, w: lvW, h: bh },
        starBtn: { x: bx + lvW + gap, y: by, w: stW, h: bh },
        btn: { x: bx + lvW + stW + gap * 2, y: by, w: eqW, h: bh },
      };
    });
  }

  detailLayout(app) {
    const s = scaleOf(app.w, app.h);
    const pw = Math.min(app.w - 24 * s, 360 * s);
    const maxH = Math.max(360, app.h - app.safeTop - app.safeBottom - 28 * s);
    const ph = Math.min(maxH, 504 * s);
    const px = (app.w - pw) / 2;
    const py = app.safeTop + (app.h - app.safeTop - app.safeBottom - ph) / 2;
    const gap = 8 * s;
    const half = (pw - 32 * s - gap) / 2;
    const r2y = py + ph - 52 * s;
    const r1y = r2y - 46 * s;
    return {
      s,
      panel: { x: px, y: py, w: pw, h: ph },
      close: { x: px + pw - 40 * s, y: py + 10 * s, w: 30 * s, h: 30 * s },
      lv1: { x: px + 16 * s, y: r1y, w: half, h: 38 * s },
      lv5: { x: px + 16 * s + half + gap, y: r1y, w: half, h: 38 * s },
      star: { x: px + 16 * s, y: r2y, w: half, h: 38 * s },
      equip: { x: px + 16 * s + half + gap, y: r2y, w: half, h: 38 * s },
    };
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
    if (this.detailId) {
      const D = this.detailLayout(app);
      if (this.hit(D.close, x, y) || !this.hit(D.panel, x, y)) { this.press = 'dclose'; return; }
      if (this.hit(D.lv1, x, y)) { this.press = 'dlv1'; return; }
      if (this.hit(D.lv5, x, y)) { this.press = 'dlv5'; return; }
      if (this.hit(D.star, x, y)) { this.press = 'dstar'; return; }
      if (this.hit(D.equip, x, y)) { this.press = 'dequip'; return; }
      this.press = 'dinside';
      return;
    }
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
        const ly = r.lvBtn.y - dy;
        if (x >= r.lvBtn.x && x <= r.lvBtn.x + r.lvBtn.w && y >= ly && y <= ly + r.lvBtn.h) {
          this.press = 'lv:' + r.ball.id; return;
        }
        const sy = r.starBtn.y - dy;
        if (x >= r.starBtn.x && x <= r.starBtn.x + r.starBtn.w && y >= sy && y <= sy + r.starBtn.h) {
          this.press = 'star:' + r.ball.id; return;
        }
        const cy = r.y - dy;
        if (x >= r.x && x <= r.x + r.w && y >= cy && y <= cy + r.h) {
          this.press = 'detail:' + r.ball.id; return;
        }
      }
    }
  }

  onMove(x, y) {
    if (this.detailId) return;
    this.frame.onMove(this.app, x, y);
  }

  doUpgradeLevel(id, steps) {
    const app = this.app;
    const ball = BALLS.find(b => b.id === id);
    if (!ball) return;
    const res = app.meta.upgradeBallLevel(id, steps);
    if (res.ok) {
      app.sound.levelUp(); app.vibrate(res.gained > 1 ? 'medium' : 'light');
      this.toast = { text: ball.name + ' 强化至 Lv.' + res.level + (res.gained > 1 ? ' (+' + res.gained + ')' : '') + '！', t: 0 };
    } else if (res.reason === 'poor') {
      app.sound.uiBack();
      this.toast = { text: '金币不够，需要 ' + res.cost + ' 金币', t: 0 };
    } else if (res.reason === 'maxed') {
      app.sound.uiBack();
      this.toast = { text: '已满 Lv.' + BALL_MAX_LEVEL + ' 级', t: 0 };
    }
  }

  doUpgradeStar(id) {
    const app = this.app;
    const ball = BALLS.find(b => b.id === id);
    if (!ball) return;
    const res = app.meta.upgradeBallStar(id);
    if (res.ok) { app.sound.levelUp(); app.vibrate('medium'); this.toast = { text: ball.name + ' 锻造升至 ★' + res.star + '！', t: 0 }; }
    else if (res.reason === 'no-ore') { app.sound.uiBack(); this.toast = { text: '矿石不足，需要 ' + res.cost.ore + ' 矿石（营地/宝箱获取）', t: 0 }; }
    else if (res.reason === 'poor') { app.sound.uiBack(); this.toast = { text: '金币不够，还差 ' + (res.cost.coins - app.save.data.coins), t: 0 }; }
    else if (res.reason === 'maxed') { app.sound.uiBack(); this.toast = { text: '已满 ★' + BALL_MAX_STAR + ' 星', t: 0 }; }
  }

  onRelease(x, y) {
    const app = this.app;
    const p = this.press;
    this.press = null;
    if (this.detailId) {
      const id = this.detailId;
      const D = this.detailLayout(app);
      if (p === 'dclose' && (this.hit(D.close, x, y) || !this.hit(D.panel, x, y))) { app.sound.uiBack(); this.detailId = null; }
      else if (p === 'dlv1' && this.hit(D.lv1, x, y)) this.doUpgradeLevel(id, 1);
      else if (p === 'dlv5' && this.hit(D.lv5, x, y)) this.doUpgradeLevel(id, 5);
      else if (p === 'dstar' && this.hit(D.star, x, y)) this.doUpgradeStar(id);
      else if (p === 'dequip' && this.hit(D.equip, x, y)) {
        const ball = BALLS.find(b => b.id === id);
        if (ball && app.meta.equipBall(id)) { app.sound.pick(); app.vibrate('light'); this.toast = { text: '已装备「' + ball.name + '」', t: 0 }; }
      }
      return;
    }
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
        this.detailId = null;
        this.frame.title = next === 'heroes' ? '主角角色' : '武器';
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
    if (p.indexOf('detail:') === 0) {
      const id = p.slice(7);
      if (app.meta.ownBall(id)) { app.sound.uiTap(); this.detailId = id; }
      return;
    }
    if (p.indexOf('lv:') === 0) {
      const id = p.slice(3);
      const r = this.rows(app).find(row => row.ball.id === id);
      if (!r) return;
      const ly = r.lvBtn.y - this.frame.scroll;
      if (x < r.lvBtn.x || x > r.lvBtn.x + r.lvBtn.w || y < ly || y > ly + r.lvBtn.h) return;
      this.doUpgradeLevel(id, 1);
      return;
    }
    if (p.indexOf('star:') === 0) {
      const id = p.slice(5);
      const r = this.rows(app).find(row => row.ball.id === id);
      if (!r) return;
      const sy = r.starBtn.y - this.frame.scroll;
      if (x < r.starBtn.x || x > r.starBtn.x + r.starBtn.w || y < sy || y > sy + r.starBtn.h) return;
      this.doUpgradeStar(id);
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
    if (this.detailId) this.drawDetail(ctx, app);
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
    const { ball, x, y, w, h, btn, lvBtn, starBtn } = r;
    const owned = app.meta.ownBall(ball.id);
    const equipped = app.save.data.ball === ball.id;
    const lv = app.meta.ballLevel ? app.meta.ballLevel(ball.id) : 1;
    const star = app.meta.ballStar ? app.meta.ballStar(ball.id) : 0;
    const accent = equipped ? '#3a4590' : undefined;
    woodPanel(ctx, x, y, w, h, { radius: 14, shadow: false, top: accent, bottom: equipped ? '#1c2258' : undefined });
    const bob = equipped ? Math.sin(this.t * 3) * 3 * s : 0;
    medallion(ctx, x + 46 * s, y + 46 * s, 28 * s, owned ? ball.core : C.panelEdge, owned ? ball.core + '4d' : null);
    const iconKey = ball.weaponType && ball.weaponType !== 'flail' ? ('weapon_' + ball.id) : ('hammer_' + ball.id);
    if (!drawSprite(ctx, app.assets, iconKey, x + 46 * s, y + 46 * s + bob, 46 * s)) {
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
    const wType = WEAPON_TYPES[ball.weaponType || 'flail'];
    const eff = BALL_EFFECT_INFO[ball.effect || 'none'];
    let tagEnd = x + 84 * s + nameW + 6 * s;
    if (wType && ball.weaponType && ball.weaponType !== 'flail') {
      ctx.font = font(9.5 * s, 800);
      const wtw = ctx.measureText(wType.tag).width + 10 * s;
      ctx.fillStyle = wType.color + '28';
      roundRect(ctx, tagEnd, y + 24 * s, wtw, 16 * s, 8 * s); ctx.fill();
      ctx.strokeStyle = wType.color; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = wType.color; ctx.textAlign = 'center';
      ctx.fillText(wType.tag, tagEnd + wtw / 2, y + 32.5 * s);
      ctx.textAlign = 'left';
      tagEnd += wtw + 5 * s;
    }
    if (eff && (!ball.weaponType || ball.weaponType === 'flail' || eff.tag !== '御剑')) {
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
    if (owned) {
      const lvCol = lv >= BALL_MAX_LEVEL ? '#ffe27a' : '#68f2e8';
      ctx.fillStyle = 'rgba(8,10,32,0.82)';
      const lvTxt = 'Lv.' + lv;
      ctx.font = font(9.5 * s, 900);
      const lw = ctx.measureText(lvTxt).width + 10 * s;
      roundRect(ctx, tagEnd, y + 24 * s, lw, 16 * s, 8 * s); ctx.fill();
      ctx.strokeStyle = lvCol; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = lvCol; ctx.textAlign = 'center';
      ctx.fillText(lvTxt, tagEnd + lw / 2, y + 32.5 * s);
      ctx.textAlign = 'left';
      tagEnd += lw + 5 * s;
      if (star > 0) {
        ctx.fillStyle = '#ffe27a'; ctx.font = font(10.5 * s, 900);
        ctx.fillText('★'.repeat(star), tagEnd, y + 32.5 * s);
      }
      ctx.textAlign = 'right';
      ctx.fillStyle = 'rgba(255,240,200,0.45)';
      ctx.font = font(9.2 * s, 600);
      ctx.fillText('点卡片详看 ›', x + w - 12 * s, y + 14 * s);
      ctx.textAlign = 'left';
    }
    ctx.fillStyle = owned ? C.creamDim : '#8f8ab0';
    ctx.font = font(fitText(ctx, ball.passive, w - 98 * s, 12, 400, s), 400, s);
    ctx.fillText(ball.passive, x + 84 * s, y + 54 * s);
    if (ball.star3Desc) {
      ctx.fillStyle = star >= 3 ? '#ffe27a' : 'rgba(196,155,255,0.85)';
      ctx.font = font(fitText(ctx, ball.star3Desc, w - 98 * s, 10.5, 600, s), 600, s);
      ctx.fillText(ball.star3Desc, x + 84 * s, y + 72 * s);
    }
    const ult = ULTIMATES[ball.weaponType || 'flail'];
    if (ult) {
      const ultLine = '大招「' + ult.name + '」· ' + ult.desc;
      ctx.fillStyle = ult.color;
      ctx.font = font(fitText(ctx, ultLine, w - 98 * s, 10.2, 700, s), 700, s);
      ctx.fillText(ultLine, x + 84 * s, y + 89 * s);
    }

    // 左侧金币强化等级按钮 + 中间锻造升星按钮（已拥有才显示）
    if (owned) {
      const lvCost = app.meta.ballLevelCost ? app.meta.ballLevelCost(ball.id) : null;
      if (lvCost == null) {
        ctx.fillStyle = SLOT;
        roundRect(ctx, lvBtn.x, lvBtn.y, lvBtn.w, lvBtn.h, 9 * s); ctx.fill();
        ctx.fillStyle = '#ffe27a'; ctx.font = font(11 * s, 800); ctx.textAlign = 'center';
        ctx.fillText('已满 Lv.' + BALL_MAX_LEVEL, lvBtn.x + lvBtn.w / 2, lvBtn.y + lvBtn.h / 2 + 1);
      } else {
        const ok = app.save.data.coins >= lvCost;
        const btnOpts = ok ? { textColor: C.ink, top: '#68f2e8', bottom: '#239ca8', side: '#114d58' } : { top: '#3c4370', bottom: '#222748', side: '#13162e' };
        brassButton(ctx, lvBtn.x, lvBtn.y, lvBtn.w, lvBtn.h, null, this.press === 'lv:' + ball.id ? 1 : 0, btnOpts);
        const label = '强化 ' + lvCost + '金';
        ctx.fillStyle = ok ? '#091b22' : 'rgba(217,195,155,0.58)';
        ctx.font = font(fitText(ctx, label, lvBtn.w - 10 * s, 11.2, 900, s), 900, s);
        ctx.textAlign = 'center';
        ctx.fillText(label, lvBtn.x + lvBtn.w / 2, lvBtn.y + lvBtn.h / 2 + 1 - (this.press === 'lv:' + ball.id ? 2 : 0));
      }

      const sCost = app.meta.ballStarCost(ball.id);
      if (!sCost) {
        ctx.fillStyle = SLOT;
        roundRect(ctx, starBtn.x, starBtn.y, starBtn.w, starBtn.h, 9 * s); ctx.fill();
        ctx.fillStyle = '#ffe27a'; ctx.font = font(11 * s, 800); ctx.textAlign = 'center';
        ctx.fillText('满 ★' + BALL_MAX_STAR, starBtn.x + starBtn.w / 2, starBtn.y + starBtn.h / 2 + 1);
      } else {
        const ok = app.save.data.coins >= sCost.coins && (app.save.data.ore || 0) >= sCost.ore;
        woodButton(ctx, starBtn.x, starBtn.y, starBtn.w, starBtn.h, null, this.press === 'star:' + ball.id ? 1 : 0, {});
        const label = '升★' + (star + 1) + ' ' + sCost.ore + '矿';
        ctx.fillStyle = ok ? '#e5beff' : 'rgba(217,195,155,0.58)';
        ctx.font = font(fitText(ctx, label, starBtn.w - 10 * s, 10.8, 800, s), 800, s);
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
      } else if (ball.cost === 0) {
        ctx.fillStyle = C.ink;
        ctx.font = font(13 * s, 900); ctx.textAlign = 'center';
        ctx.fillText('免费领取', btn.x + btn.w / 2, btn.y + btn.h / 2 + 1 - oy);
      } else {
        coinOnBrass(ctx, btn.x + 21 * s, btn.y + btn.h / 2 - oy, 9 * s, !afford);
        ctx.fillStyle = afford ? C.ink : 'rgba(217,195,155,0.62)';
        ctx.font = font(13.5 * s, 900); ctx.textAlign = 'left';
        ctx.fillText(String(ball.cost), btn.x + 34 * s, btn.y + btn.h / 2 + 1 - oy);
      }
    }
  }

  drawDetail(ctx, app) {
    const ball = BALLS.find(b => b.id === this.detailId);
    if (!ball) { this.detailId = null; return; }
    const D = this.detailLayout(app);
    const { s, panel, close, lv1, lv5, star: starBtn, equip } = D;
    const lv = app.meta.ballLevel(ball.id);
    const st = app.meta.ballStar(ball.id);
    const cur = app.meta.ballUpgradeStats(ball.id, lv, st);
    const nxt = lv < BALL_MAX_LEVEL ? app.meta.ballUpgradeStats(ball.id, lv + 1, st) : cur;
    const lvCost = app.meta.ballLevelCost(ball.id);
    const sCost = app.meta.ballStarCost(ball.id);
    const equipped = app.save.data.ball === ball.id;
    const ult = ULTIMATES[ball.weaponType || 'flail'];

    ctx.save();
    ctx.fillStyle = 'rgba(4,6,18,0.72)';
    ctx.fillRect(0, 0, app.w, app.h);
    woodPanel(ctx, panel.x, panel.y, panel.w, panel.h, { radius: 18, top: '#2b326c', bottom: '#111536', rim: ball.core });

    // 关闭按钮
    ctx.fillStyle = 'rgba(10,12,34,0.75)';
    roundRect(ctx, close.x, close.y, close.w, close.h, 15 * s); ctx.fill();
    ctx.strokeStyle = 'rgba(255,240,200,0.35)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = C.cream; ctx.font = font(18 * s, 700);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('×', close.x + close.w / 2, close.y + close.h / 2 + 1);

    // 武器头像 + 标题 + 等级进度条
    const ix = panel.x + 56 * s, iy = panel.y + 56 * s;
    medallion(ctx, ix, iy, 36 * s, ball.core, ball.core + '44');
    const iconKey = ball.weaponType && ball.weaponType !== 'flail' ? ('weapon_' + ball.id) : ('hammer_' + ball.id);
    if (!drawSprite(ctx, app.assets, iconKey, ix, iy + Math.sin(this.t * 3) * 2.5 * s, 56 * s)) {
      drawCustomHammerIcon(ctx, ball, ix, iy, 22 * s, this.t);
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = C.cream; ctx.font = font(20 * s, 900);
    ctx.fillText(ball.name, panel.x + 104 * s, panel.y + 34 * s);
    ctx.fillStyle = '#ffe27a'; ctx.font = font(12 * s, 800);
    ctx.fillText('Lv.' + lv + ' / ' + BALL_MAX_LEVEL + '   ' + (st > 0 ? '★'.repeat(st) : '☆') + ' (' + st + '/' + BALL_MAX_STAR + ')', panel.x + 104 * s, panel.y + 56 * s);
    const barX = panel.x + 104 * s, barY = panel.y + 70 * s, barW = panel.w - 124 * s, barH = 10 * s;
    ctx.fillStyle = 'rgba(6,8,26,0.8)';
    roundRect(ctx, barX, barY, barW, barH, 5 * s); ctx.fill();
    ctx.fillStyle = lv >= BALL_MAX_LEVEL ? '#ffe27a' : '#68f2e8';
    roundRect(ctx, barX, barY, Math.max(8 * s, barW * (lv / BALL_MAX_LEVEL)), barH, 5 * s); ctx.fill();

    // 属性对比框（当前 → 下一级）
    const sx = panel.x + 16 * s, sy = panel.y + 106 * s, sw = panel.w - 32 * s, sh = 112 * s;
    ctx.fillStyle = 'rgba(8,10,30,0.72)';
    roundRect(ctx, sx, sy, sw, sh, 12 * s); ctx.fill();
    ctx.strokeStyle = 'rgba(201,150,46,0.35)'; ctx.lineWidth = 1; ctx.stroke();
    const statRows = [
      ['伤害加成', '+' + Math.round(cur.atk * 100) + '%', lv < BALL_MAX_LEVEL ? '+' + Math.round(nxt.atk * 100) + '%' : 'MAX'],
      ['发力 / 攻速', '+' + (cur.hand * 100).toFixed(1) + '%', lv < BALL_MAX_LEVEL ? '+' + (nxt.hand * 100).toFixed(1) + '%' : 'MAX'],
      ['暴击 / 暴伤', '+' + Math.round(cur.crit * 100) + '% / +' + Math.round(cur.critMult * 100) + '%', lv < 5 ? 'Lv.5 解锁' : lv < 15 ? 'Lv.15 解锁' : '已满'],
      ['大招充能 / 威力', '+' + Math.round(cur.ultCharge * 100) + '% / +' + Math.round(cur.ultDmg * 100) + '%', lv < 10 ? 'Lv.10 解锁' : lv < 20 ? 'Lv.20 解锁' : st < 5 ? '★5 +25%' : 'MAX'],
    ];
    for (let i = 0; i < statRows.length; i++) {
      const ry = sy + 20 * s + i * 24 * s;
      ctx.textAlign = 'left'; ctx.fillStyle = C.creamDim; ctx.font = font(11.5 * s, 600);
      ctx.fillText(statRows[i][0], sx + 12 * s, ry);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#fff5dc'; ctx.font = font(11 * s, 800);
      ctx.fillText(statRows[i][1], sx + sw - 98 * s, ry);
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255,226,122,0.75)';
      ctx.fillText('→', sx + sw - 84 * s, ry);
      ctx.textAlign = 'right';
      ctx.fillStyle = statRows[i][2] === 'MAX' || statRows[i][2] === '已满' ? '#ffe27a' : '#68f2e8';
      ctx.fillText(statRows[i][2], sx + sw - 12 * s, ry);
    }

    // 4 个等级里程碑徽章
    const my = sy + sh + 12 * s, mgap = 6 * s, mw = (sw - mgap * 3) / 4;
    for (let i = 0; i < BALL_LEVEL_MILESTONES.length; i++) {
      const m = BALL_LEVEL_MILESTONES[i];
      const hit = lv >= m.lv;
      const mx = sx + i * (mw + mgap);
      ctx.fillStyle = hit ? 'rgba(255,214,96,0.18)' : 'rgba(8,10,30,0.68)';
      roundRect(ctx, mx, my, mw, 48 * s, 9 * s); ctx.fill();
      ctx.strokeStyle = hit ? '#ffe27a' : 'rgba(255,255,255,0.16)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillStyle = hit ? '#ffe27a' : C.creamDim; ctx.font = font(10.5 * s, 900);
      ctx.fillText('Lv.' + m.lv, mx + mw / 2, my + 16 * s);
      ctx.fillStyle = hit ? '#fff6dc' : '#8f8ab0';
      ctx.font = font(fitText(ctx, m.label, mw - 12 * s, 8.6, 700, s), 700, s);
      ctx.fillText(m.label, mx + mw / 2, my + 34 * s);
    }

    // 觉醒与大招说明框
    const ay = my + 60 * s, ah = Math.max(60 * s, lv1.y - ay - 12 * s);
    ctx.fillStyle = 'rgba(8,10,30,0.62)';
    roundRect(ctx, sx, ay, sw, ah, 12 * s); ctx.fill();
    ctx.textAlign = 'left';
    ctx.fillStyle = st >= 3 ? '#ffe27a' : '#d2a8ff';
    ctx.font = font(fitText(ctx, ball.star3Desc || '★3 觉醒解锁专属质变', sw - 20 * s, 10.8, 700, s), 700, s);
    ctx.fillText(ball.star3Desc || '★3 觉醒解锁专属质变', sx + 12 * s, ay + 18 * s);
    ctx.fillStyle = st >= 5 ? '#ffe27a' : C.creamDim;
    ctx.font = font(10.5 * s, 600);
    ctx.fillText('★5精通：被动放大 +75% · 大招威力额外 +25%', sx + 12 * s, ay + 38 * s);
    if (ult) {
      ctx.fillStyle = ult.color;
      ctx.font = font(fitText(ctx, '大招「' + ult.name + '」· ' + ult.desc, sw - 20 * s, 10.6, 700, s), 700, s);
      ctx.fillText('大招「' + ult.name + '」· ' + ult.desc, sx + 12 * s, ay + 58 * s);
    }

    // 强化 +1 / 连升 +5
    if (lvCost == null) {
      ctx.fillStyle = SLOT;
      roundRect(ctx, lv1.x, lv1.y, lv1.w, lv1.h, 10 * s); ctx.fill();
      roundRect(ctx, lv5.x, lv5.y, lv5.w, lv5.h, 10 * s); ctx.fill();
      ctx.textAlign = 'center'; ctx.fillStyle = '#ffe27a'; ctx.font = font(12 * s, 800);
      ctx.fillText('已满级', lv1.x + lv1.w / 2, lv1.y + lv1.h / 2 + 1);
      ctx.fillText('Lv.' + BALL_MAX_LEVEL, lv5.x + lv5.w / 2, lv5.y + lv5.h / 2 + 1);
    } else {
      const ok1 = app.save.data.coins >= lvCost;
      brassButton(ctx, lv1.x, lv1.y, lv1.w, lv1.h, '强化+1  ' + lvCost + '金', this.press === 'dlv1' ? 1 : 0, ok1 ? { textColor: '#091b22', top: '#68f2e8', bottom: '#239ca8', side: '#114d58', size: 11.5 * s } : { top: '#3c4370', bottom: '#222748', side: '#13162e', size: 11.5 * s });
      woodButton(ctx, lv5.x, lv5.y, lv5.w, lv5.h, '连升 +5', this.press === 'dlv5' ? 1 : 0, { size: 12.5 * s });
    }
    // 升星锻造 / 装备
    if (!sCost) {
      ctx.fillStyle = SLOT;
      roundRect(ctx, starBtn.x, starBtn.y, starBtn.w, starBtn.h, 10 * s); ctx.fill();
      ctx.textAlign = 'center'; ctx.fillStyle = '#ffe27a'; ctx.font = font(12 * s, 800);
      ctx.fillText('已满 ★' + BALL_MAX_STAR, starBtn.x + starBtn.w / 2, starBtn.y + starBtn.h / 2 + 1);
    } else {
      const okS = app.save.data.coins >= sCost.coins && (app.save.data.ore || 0) >= sCost.ore;
      woodButton(ctx, starBtn.x, starBtn.y, starBtn.w, starBtn.h, '升★' + (st + 1) + ' ' + sCost.coins + '金' + sCost.ore + '矿', this.press === 'dstar' ? 1 : 0, { size: 10.2 * s, textColor: okS ? '#e5beff' : undefined });
    }
    if (equipped) {
      ctx.fillStyle = SLOT;
      roundRect(ctx, equip.x, equip.y, equip.w, equip.h, 10 * s); ctx.fill();
      ctx.strokeStyle = 'rgba(201,150,46,0.55)'; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.textAlign = 'center'; ctx.fillStyle = C.brassLight; ctx.font = font(12.5 * s, 800);
      ctx.fillText('已装备', equip.x + equip.w / 2, equip.y + equip.h / 2 + 1);
    } else {
      brassButton(ctx, equip.x, equip.y, equip.w, equip.h, '装备出战', this.press === 'dequip' ? 1 : 0, { textColor: C.ink, size: 12.5 * s });
    }
    ctx.restore();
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
