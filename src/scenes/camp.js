// 营地巡逻页：实时演示自动巡逻的挂机小剧场 + 待领金币/钻石/荒原补给箱 + 快速巡逻 + 3 项营地建筑升级。

import { C, font, scaleOf } from '../ui/theme.js';
import { woodPanel, brassButton, woodButton, roundRect, progressBar, medallion, fitText } from '../ui/widgets.js';
import { drawIcon, drawCustomHammerIcon } from '../ui/icons.js';
import { PageFrame, showToast, updateToast, drawToast } from './pageFrame.js';
import { BALL_BY_ID } from '../game/data.js';
import {
  CAMP_BUILDINGS, CAMP_MAX_CHESTS, CAMP_QUICK_GEM_COST,
  campCost, campPending, claimCamp, claimCampAirdrop, quickPatrol, upgradeCamp,
} from '../game/idle.js';

function fmtDur(sec) {
  const t = Math.max(0, Math.floor(sec));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  const p = n => String(n).padStart(2, '0');
  return h > 0 ? (h + 'h ' + p(m) + 'm') : (p(m) + ':' + p(s));
}

export class Camp {
  constructor() {
    this.frame = new PageFrame('营地巡逻');
    this.press = null;
    this.toast = null;
    this.t = 0;
    this.simCoins = [];
    this.simSparks = [];
    this.simZombie = { a: 0, hp: 1, flash: 0 };
    this.pulse = {};
  }

  enter() {
    this.press = null;
    this.toast = null;
    this.t = 0;
    this.frame.scroll = 0;
    this.simCoins = [];
    this.simSparks = [];
  }

  update(dt) {
    this.t += dt;
    updateToast(this, dt);
    for (const k in this.pulse) { this.pulse[k] += dt * 3; if (this.pulse[k] >= 1) delete this.pulse[k]; }
    // 微型挂机演出：链锤自动旋转，周期性敲飞僵尸并弹出金币飞向宝箱
    const prevHit = Math.floor((this.t - dt) / 1.15);
    const curHit = Math.floor(this.t / 1.15);
    if (curHit > prevHit) {
      this.simZombie.flash = 0.22;
      this.simZombie.a = (curHit * 2.1) % (Math.PI * 2);
      if (this.simCoins.length < 8) {
        this.simCoins.push({ t: 0, x0: (Math.cos(this.simZombie.a) * 0.6), y0: (Math.sin(this.simZombie.a) * 0.5) });
      }
      for (let i = 0; i < 6; i++) {
        this.simSparks.push({ t: 0, a: i * 1.04 + this.t, rx: Math.cos(this.simZombie.a) * 0.6, ry: Math.sin(this.simZombie.a) * 0.5 });
      }
    }
    if (this.simZombie.flash > 0) this.simZombie.flash = Math.max(0, this.simZombie.flash - dt);
    for (let i = this.simCoins.length - 1; i >= 0; i--) {
      this.simCoins[i].t += dt;
      if (this.simCoins[i].t > 1.0) this.simCoins.splice(i, 1);
    }
    for (let i = this.simSparks.length - 1; i >= 0; i--) {
      this.simSparks[i].t += dt;
      if (this.simSparks[i].t > 0.45) this.simSparks.splice(i, 1);
    }
  }

  layout(app) {
    const b = this.frame.body(app);
    const s = scaleOf(app.w, app.h);
    const preview = { x: b.x, y: b.y - this.frame.scroll, w: b.w, h: 118 * s };
    const reward = { x: b.x, y: preview.y + preview.h + 8 * s, w: b.w, h: 168 * s };
    const hasAd = app.platform.hasRewardedAd();
    const pend = campPending(app.save, Date.now());
    const innerW = b.w - 28 * s;
    const bx = b.x + 14 * s;
    const row1Y = reward.y + 84 * s, rowH = 36 * s;
    let claimBtn, doubleBtn = null;
    if (hasAd && pend.coins > 0) {
      const hw = (innerW - 8 * s) / 2;
      claimBtn = { x: bx, y: row1Y, w: hw, h: rowH };
      doubleBtn = { x: bx + hw + 8 * s, y: row1Y, w: hw, h: rowH };
    } else {
      claimBtn = { x: bx, y: row1Y, w: innerW, h: rowH };
    }
    const row2Y = row1Y + rowH + 7 * s, row2H = 32 * s;
    const quickBtn = { x: bx, y: row2Y, w: innerW, h: row2H };

    const cardH = 74 * s, cardGap = 8 * s;
    const cardsY = reward.y + reward.h + 10 * s;
    const cards = CAMP_BUILDINGS.map((def, i) => {
      const y = cardsY + i * (cardH + cardGap);
      return { def, x: b.x, y, w: b.w, h: cardH, btn: { x: b.x + b.w - 102 * s, y: y + 17 * s, w: 90 * s, h: 40 * s } };
    });
    const airdropBtn = { x: preview.x + preview.w - 80 * s, y: preview.y + preview.h - 30 * s, w: 68 * s, h: 24 * s };
    const airdropAdBtn = hasAd ? { x: airdropBtn.x - 74 * s, y: airdropBtn.y, w: 68 * s, h: 24 * s } : null;
    const total = (cardsY + CAMP_BUILDINGS.length * (cardH + cardGap)) - (b.y - this.frame.scroll) + 8 * s;
    return { b, s, preview, reward, claimBtn, doubleBtn, quickBtn, airdropBtn, airdropAdBtn, cards, total, pend };
  }

  hit(r, x, y) { return r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h; }

  onPress(x, y) {
    const app = this.app;
    if (this.frame.onDown(app, x, y)) { this.press = 'back'; return; }
    this.press = null;
    const L = this.layout(app);
    if (y < L.b.y || y > L.b.y + L.b.h) return;
    if (this.hit(L.claimBtn, x, y)) { this.press = 'claim'; return; }
    if (this.hit(L.doubleBtn, x, y)) { this.press = 'double'; return; }
    if (this.hit(L.quickBtn, x, y)) { this.press = 'quick'; return; }
    if (L.pend.airdropReady && this.hit(L.airdropAdBtn, x, y)) { this.press = 'airdropAd'; return; }
    if (L.pend.airdropReady && this.hit(L.airdropBtn, x, y)) { this.press = 'airdrop'; return; }
    for (const c of L.cards) {
      if (this.hit(c.btn, x, y)) { this.press = 'up:' + c.def.id; return; }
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
    if (p === 'airdropAd' && this.hit(L.airdropAdBtn, x, y)) {
      app.sound.uiTap();
      app.platform.showRewardedAd().then(ok => {
        if (this.app.currentName !== 'camp') return;
        if (!ok) { showToast(this, '视频未看完，未翻倍'); return; }
        const res = claimCampAirdrop(app.save, Date.now(), 2);
        if (res.ok) {
          app.sound.levelUp(); app.vibrate('heavy');
          showToast(this, '双倍空投！+' + res.coins + '金 +' + res.ore + '矿石');
        }
      });
      return;
    }
    if (p === 'airdrop' && this.hit(L.airdropBtn, x, y)) {
      const res = claimCampAirdrop(app.save, Date.now(), 1);
      if (res.ok) {
        app.sound.levelUp(); app.vibrate('medium');
        showToast(this, '领取荒原空投：+' + res.coins + '金 +' + res.ore + '矿石');
      } else {
        app.sound.uiBack(); showToast(this, '空投冷却中');
      }
      return;
    }
    if (p === 'claim' && this.hit(L.claimBtn, x, y)) {
      const res = claimCamp(app.save, Date.now(), 1);
      if (res.ok) {
        app.sound.coin(); app.vibrate('medium');
        showToast(this, '领取 +' + res.coins + '金' + (res.gems > 0 ? ' +' + res.gems + '钻' : '') + (res.ore > 0 ? ' +' + res.ore + '矿' : '') + (res.tickets > 0 ? ' +' + res.tickets + '券' : ''));
      } else { app.sound.uiBack(); showToast(this, '刚刚收过啦，再挂一会儿吧'); }
      return;
    }
    if (p === 'double' && this.hit(L.doubleBtn, x, y)) {
      app.sound.uiTap();
      app.platform.showRewardedAd().then(ok => {
        if (this.app.currentName !== 'camp') return;
        if (!ok) { showToast(this, '视频未看完，未翻倍'); return; }
        const res = claimCamp(app.save, Date.now(), 2);
        if (res.ok) {
          app.sound.levelUp(); app.vibrate('heavy');
          showToast(this, '双倍领取！+' + res.coins + '金' + (res.gems > 0 ? ' +' + res.gems + '钻' : ''));
        }
      });
      return;
    }
    if (p === 'quick' && this.hit(L.quickBtn, x, y)) {
      const pend = L.pend;
      if (pend.quickFreeLeft > 0) {
        const res = quickPatrol(app.save, 'free', Date.now());
        if (res.ok) { app.sound.coin(); showToast(this, '快速巡逻 +2h：+' + res.coins + '金' + (res.gems > 0 ? ' +' + res.gems + '钻' : '') + (res.ore > 0 ? ' +' + res.ore + '矿' : '')); }
      } else if (pend.quickAdLeft > 0 && app.platform.hasRewardedAd()) {
        app.sound.uiTap();
        app.platform.showRewardedAd().then(ok => {
          if (this.app.currentName !== 'camp') return;
          if (!ok) { showToast(this, '视频未看完，未获得收益'); return; }
          const res = quickPatrol(app.save, 'ad', Date.now());
          if (res.ok) { app.sound.levelUp(); showToast(this, '快速巡逻 +2h：+' + res.coins + '金' + (res.gems > 0 ? ' +' + res.gems + '钻' : '') + (res.ore > 0 ? ' +' + res.ore + '矿' : '')); }
        });
      } else {
        const res = quickPatrol(app.save, 'gem', Date.now());
        if (res.ok) { app.sound.coin(); showToast(this, '快速巡逻 +2h：+' + res.coins + '金' + (res.gems > 0 ? ' +' + res.gems + '钻' : '') + (res.ore > 0 ? ' +' + res.ore + '矿' : '')); }
        else { app.sound.uiBack(); showToast(this, '钻石不够，需要 ' + CAMP_QUICK_GEM_COST + ' 钻石'); }
      }
      return;
    }
    if (p.indexOf('up:') === 0) {
      const id = p.slice(3);
      const card = L.cards.find(o => o.def.id === id);
      if (!card || !this.hit(card.btn, x, y)) return;
      const res = upgradeCamp(app.save, id, Date.now());
      if (res.ok) { app.sound.levelUp(); app.vibrate('medium'); this.pulse[id] = 0; showToast(this, card.def.name + ' 升至 Lv.' + res.level + '！'); }
      else if (res.reason === 'poor') { app.sound.uiBack(); showToast(this, '金币不够，还差 ' + (res.cost - app.save.data.coins)); }
      else if (res.reason === 'maxed') { app.sound.uiBack(); showToast(this, card.def.name + ' 已满级'); }
    }
  }

  draw(ctx) {
    const app = this.app;
    const L = this.layout(app);
    this.frame.drawTop(ctx, app);
    this.frame.setContentHeight(L.total, app);
    this.frame.beginClip(ctx, app);
    this.drawPreview(ctx, L, app);
    this.drawRewardCard(ctx, L, app);
    for (const c of L.cards) this.drawBuilding(ctx, c, app, L.s);
    this.frame.endClip(ctx);
    drawToast(ctx, app, this);
  }

  drawPreview(ctx, L, app) {
    const { x, y, w, h } = L.preview;
    const s = L.s;
    const cx = x + w * 0.33, cy = y + 72 * s;
    woodPanel(ctx, x, y, w, h, { radius: 14, top: '#242038', bottom: '#121022' });
    ctx.save();
    roundRect(ctx, x + 2, y + 2, w - 4, h - 4, 12);
    ctx.clip();
    // 营地暖色篝火地光
    const glow = ctx.createRadialGradient(cx, cy, 8 * s, cx, cy, 120 * s);
    glow.addColorStop(0, 'rgba(255,176,82,0.22)');
    glow.addColorStop(0.55, 'rgba(120,76,48,0.10)');
    glow.addColorStop(1, 'rgba(10,12,24,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x, y, w, h);

    // 顶部营地标题与产出速率
    ctx.fillStyle = 'rgba(255,240,200,0.85)';
    ctx.font = font(11 * s, 800);
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText('自动巡逻中 · ' + L.pend.stats.coinsPerHour + ' 金币/时', x + 14 * s, y + 16 * s);
    const gPct = L.pend.stats.garrisonBonusPct || 0;
    ctx.textAlign = 'right';
    ctx.fillStyle = gPct > 0 ? '#ffe27a' : C.creamDim;
    ctx.fillText('驻守 +' + gPct + '% · 矿石 ' + (app.save.data.ore || 0), x + w - 14 * s, y + 16 * s);

    // 自动挥舞链锤（绕脑核旋转）
    const a = this.t * 3.8;
    const r = 32 * s;
    const hx = cx + Math.cos(a) * r, hy = cy + Math.sin(a) * r * 0.58;
    ctx.strokeStyle = 'rgba(255,204,102,0.34)';
    ctx.lineWidth = 6 * s;
    ctx.beginPath(); ctx.ellipse(cx, cy, r, r * 0.58, 0, a - 1.2, a); ctx.stroke();
    ctx.strokeStyle = '#757d8a'; ctx.lineWidth = 2.5 * s;
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(hx, hy); ctx.stroke();

    // 脑核/英雄进化/女性主角贴图
    const skinId = app.save.data.heroSkin && app.save.data.heroSkin !== 'classic' ? app.save.data.heroSkin : '';
    const evolveLv = (app.save.data.talents && app.save.data.talents.evolve) || 0;
    const startStage = Math.min(4, Math.floor(evolveLv / 3));
    const heroImg = app.assets && (skinId ? app.assets.get('hero_' + skinId) : (startStage > 0 ? app.assets.get('hero_' + startStage) : null));
    const brain = heroImg || (app.assets && app.assets.get('brain'));
    if (brain) {
      const maxH = heroImg ? 38 * s : 24 * s;
      const k = maxH / Math.max(brain.width, brain.height);
      const bw = brain.width * k, bh = brain.height * k;
      ctx.drawImage(brain, cx - bw / 2, cy - bh / 2, bw, bh);
    } else {
      ctx.fillStyle = '#ff8fb1';
      ctx.beginPath(); ctx.arc(cx, cy, 11 * s, 0, Math.PI * 2); ctx.fill();
    }
    // 当前装备武器图标（支持飞剑/回旋/星环与链锤贴图）
    const curBall = BALL_BY_ID[app.save.data.ball] || BALL_BY_ID.amber;
    const iconKey = curBall.weaponType && curBall.weaponType !== 'flail' ? ('weapon_' + curBall.id) : ('hammer_' + curBall.id);
    const hImg = app.assets && app.assets.get(iconKey);
    if (hImg) {
      const hs = 20 * s;
      ctx.drawImage(hImg, hx - hs / 2, hy - hs / 2, hs, hs);
    } else if (!drawCustomHammerIcon(ctx, curBall, hx, hy, 10 * s, this.t)) {
      ctx.fillStyle = curBall.core || '#ffb03a';
      ctx.beginPath(); ctx.arc(hx, hy, 7.5 * s, 0, Math.PI * 2); ctx.fill();
    }

    // 周期靠近的僵尸（限制在左侧巡逻区，避免遮挡顶部文字与右侧空投按钮）
    const zx = cx + Math.cos(this.simZombie.a) * 44 * s;
    const zy = cy + Math.sin(this.simZombie.a) * 19 * s;
    const zImg = app.assets && app.assets.get('zombie_basic');
    if (zImg) {
      ctx.save();
      ctx.translate(zx, zy);
      if (this.simZombie.flash > 0) { ctx.scale(1.15, 0.88); }
      const zw = 24 * s, zh = zw * zImg.height / zImg.width;
      ctx.drawImage(zImg, -zw / 2, -zh / 2, zw, zh);
      ctx.restore();
    }

    // 右侧营地宝箱与定时空投按钮（垂直上下分离，避免奖杯与按钮重叠）
    const chestX = L.airdropAdBtn ? (L.airdropAdBtn.x + L.airdropBtn.x + L.airdropBtn.w) / 2 : (L.airdropBtn.x + L.airdropBtn.w / 2);
    const chestY = y + 54 * s;
    ctx.fillStyle = 'rgba(255,214,102,0.18)';
    ctx.beginPath(); ctx.arc(chestX, chestY, 18 * s + Math.sin(this.t * 4) * 2 * s, 0, Math.PI * 2); ctx.fill();
    drawIcon(ctx, 'trophy', chestX, chestY, 12 * s, '#ffe27a');
    if (L.pend.airdropReady) {
      const ab = L.airdropBtn;
      const pulse = Math.sin(this.t * 6) * 1.2 * s;
      brassButton(ctx, ab.x, ab.y + pulse, ab.w, ab.h, '领取空投', this.press === 'airdrop' ? 1 : 0, { size: 10.5 * s, radius: 12 * s });
      if (L.airdropAdBtn) {
        const ad = L.airdropAdBtn;
        brassButton(ctx, ad.x, ad.y + pulse, ad.w, ad.h, '双倍空投', this.press === 'airdropAd' ? 1 : 0, { size: 10 * s, radius: 12 * s, top: '#d4a2ff', bottom: '#7a3fc0', side: '#3d1968', textColor: '#fff' });
      }
    }

    // 飞入宝箱的金币与打击火花
    for (const c of this.simCoins) {
      const k = Math.min(1, c.t);
      const sx = cx + c.x0 * 50 * s, sy = cy + c.y0 * 30 * s;
      const px = sx + (chestX - sx) * k;
      const py = sy + (chestY - sy) * k - Math.sin(k * Math.PI) * 20 * s;
      drawIcon(ctx, 'coin', px, py, 6 * s);
    }
    ctx.fillStyle = '#fff5b8';
    for (const sp of this.simSparks) {
      const k = sp.t / 0.45;
      ctx.globalAlpha = Math.max(0, 1 - k);
      ctx.beginPath();
      ctx.arc(cx + sp.rx * 50 * s + Math.cos(sp.a) * 18 * s * k, cy + sp.ry * 30 * s + Math.sin(sp.a) * 18 * s * k, 2.5 * s * (1 - k), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  drawRewardCard(ctx, L, app) {
    const { x, y, w, h } = L.reward;
    const s = L.s, p = L.pend;
    woodPanel(ctx, x, y, w, h, { radius: 14, rivets: false });

    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = C.brassLight;
    ctx.font = font(13 * s, 900);
    ctx.fillText('当前挂机收益', x + 16 * s, y + 18 * s);
    ctx.textAlign = 'right';
    ctx.fillStyle = p.full ? '#ff9a8a' : C.creamDim;
    ctx.font = font(11 * s, 700);
    ctx.fillText((p.full ? '已满 ' : '') + fmtDur(p.seconds) + ' / ' + p.stats.maxHours + 'h', x + w - 16 * s, y + 18 * s);

    // 三项收益：金币 / 钻石 / 荒原补给箱
    const cols = [
      { icon: 'coin', col: '#ffe27a', val: '+' + p.coins, sub: p.stats.coinsPerHour + '/时' },
      { icon: 'gem', col: '#68d4ff', val: '+' + p.gems, sub: '下次 ' + fmtDur(p.nextGemIn) },
      { icon: 'trophy', col: p.chests > 0 ? '#6fd66b' : '#d0c4ff', val: p.chests + '/' + CAMP_MAX_CHESTS, sub: p.estOre > 0 ? ('含 ~' + p.estOre + ' 矿石') : (p.chests >= CAMP_MAX_CHESTS ? '已满速领' : '下箱 ' + fmtDur(p.nextChestIn)) },
    ];
    cols.forEach((it, i) => {
      const cw = (w - 28 * s) / 3;
      const cx = x + 14 * s + cw * i + cw / 2;
      ctx.fillStyle = 'rgba(8,10,32,0.52)';
      roundRect(ctx, x + 14 * s + cw * i + 3 * s, y + 32 * s, cw - 6 * s, 44 * s, 9 * s); ctx.fill();
      drawIcon(ctx, it.icon, cx - 22 * s, y + 48 * s, 7 * s, it.col);
      ctx.textAlign = 'left';
      ctx.fillStyle = it.col;
      ctx.font = font(fitText(ctx, it.val, cw / 2 + 8 * s, 14, 900, s), 900, s);
      ctx.fillText(it.val, cx - 8 * s, y + 48 * s);
      ctx.textAlign = 'center';
      ctx.fillStyle = C.creamDim;
      ctx.font = font(9.5 * s, 600);
      ctx.fillText(it.sub, cx, y + 66 * s);
    });

    // 领取 / 双倍领取
    brassButton(ctx, L.claimBtn.x, L.claimBtn.y, L.claimBtn.w, L.claimBtn.h, '一键领取', this.press === 'claim' ? 1 : 0, { size: 14.5 * s });
    if (L.doubleBtn) {
      brassButton(ctx, L.doubleBtn.x, L.doubleBtn.y, L.doubleBtn.w, L.doubleBtn.h, '看视频双倍', this.press === 'double' ? 1 : 0, { size: 14 * s, top: '#d4a2ff', bottom: '#7a3fc0', side: '#3d1968', textColor: '#fff' });
    }
    // 快速巡逻 +2h
    const qLabel = p.quickFreeLeft > 0
      ? '快速巡逻 +2h（今日免费 1 次）'
      : (p.quickAdLeft > 0 && app.platform.hasRewardedAd())
        ? '看视频 · 快速巡逻 +2h（剩 ' + p.quickAdLeft + ' 次）'
        : CAMP_QUICK_GEM_COST + ' 钻石 · 快速巡逻 +2h';
    woodButton(ctx, L.quickBtn.x, L.quickBtn.y, L.quickBtn.w, L.quickBtn.h, qLabel, this.press === 'quick' ? 1 : 0, { size: 12.5 * s });
  }

  drawBuilding(ctx, c, app, s) {
    const { def, x, y, w, h, btn } = c;
    const lv = (app.save.data.camp && app.save.data.camp[def.id]) || 0;
    const maxed = lv >= def.max;
    const cost = campCost(def.id, lv);
    const afford = app.save.data.coins >= cost;
    const k = this.pulse[def.id] == null ? 1 : 1 + 0.08 * Math.sin(this.pulse[def.id] * Math.PI);

    woodPanel(ctx, x, y, w, h, { radius: 12, shadow: false });
    ctx.save();
    ctx.translate(x + 34 * s, y + h / 2);
    ctx.scale(k, k);
    medallion(ctx, 0, 0, 21 * s, def.color, def.color + '40');
    drawIcon(ctx, def.icon, 0, 0, 12 * s, def.color);
    ctx.restore();

    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = C.cream;
    ctx.font = font(15 * s, 900);
    ctx.fillText(def.name + '  Lv.' + lv + '/' + def.max, x + 64 * s, y + 23 * s);

    const n = lv || 1;
    const desc = (lv === 0 ? '每级：' : '当前：') + (
      def.id === 'forge' ? ('上限 +' + n + 'h · 钻石提速 +' + (def.per * n) + '%')
      : def.id === 'depot' ? ('宝箱加速 +' + (10 * n) + '% · 开箱收益 +' + (def.per * n) + '%')
      : def.desc.replace('{v}', String(def.per * n))
    );
    ctx.fillStyle = C.creamDim;
    ctx.font = font(fitText(ctx, desc, w - 178 * s, 11, 500, s), 500, s);
    ctx.fillText(desc, x + 64 * s, y + 43 * s);
    progressBar(ctx, x + 64 * s, y + h - 14 * s, w - 178 * s, 5 * s, lv / def.max, def.color);

    if (maxed) {
      ctx.fillStyle = 'rgba(6,8,26,0.55)';
      roundRect(ctx, btn.x, btn.y, btn.w, btn.h, 9 * s); ctx.fill();
      ctx.fillStyle = '#ffe27a'; ctx.font = font(12.5 * s, 800); ctx.textAlign = 'center';
      ctx.fillText('已满级', btn.x + btn.w / 2, btn.y + btn.h / 2 + 1);
    } else {
      const btnOpts = afford ? { textColor: C.ink } : { top: '#3c4370', bottom: '#222748', side: '#13162e' };
      brassButton(ctx, btn.x, btn.y, btn.w, btn.h, null, this.press === 'up:' + def.id ? 1 : 0, btnOpts);
      drawIcon(ctx, 'coin', btn.x + 19 * s, btn.y + btn.h / 2 - (this.press === 'up:' + def.id ? 2 : 0), 7 * s);
      ctx.fillStyle = afford ? C.ink : 'rgba(217,195,155,0.62)';
      ctx.font = font(12 * s, 900); ctx.textAlign = 'left';
      ctx.fillText(cost >= 10000 ? (cost / 1000).toFixed(1) + 'k' : String(cost), btn.x + 30 * s, btn.y + btn.h / 2 + 1 - (this.press === 'up:' + def.id ? 2 : 0));
    }
  }
}
