// 末日图鉴页：展示已遭遇的僵尸 / 首领 / 强化，首次收录可领取 +5 钻石。

import { C, font, scaleOf } from '../ui/theme.js';
import { woodPanel, brassButton, roundRect, fitText, wrapText, drawLines } from '../ui/widgets.js';
import { drawIcon, drawRelicIcon } from '../ui/icons.js';
import { drawSprite } from '../ui/sprites.js';
import { PageFrame, showToast, updateToast, drawToast } from './pageFrame.js';
import { CODEX_TABS, CODEX_REWARD_GEMS, codexList, codexSummary, claimCodex, claimAllCodex } from '../game/codex.js';

export class Codex {
  constructor() {
    this.frame = new PageFrame('末日图鉴');
    this.tab = 'zombies';
    this.press = null;
    this.toast = null;
  }

  enter() {
    this.press = null;
    this.toast = null;
    this.frame.scroll = 0;
  }

  update(dt) { updateToast(this, dt); }

  layout(app) {
    const b = this.frame.body(app);
    const s = scaleOf(app.w, app.h);
    const head = { x: b.x, y: b.y, w: b.w, h: 40 * s };
    const claimAllBtn = { x: b.x + b.w - 104 * s, y: b.y + 6 * s, w: 94 * s, h: 28 * s };
    const tGap = 6 * s, tW = (b.w - tGap * 2) / 3;
    const tabs = CODEX_TABS.map((t, i) => ({ ...t, x: b.x + i * (tW + tGap), y: b.y + 46 * s, w: tW, h: 30 * s }));
    const listY = b.y + 84 * s;
    const items = codexList(app.save.data, this.tab);
    const gap = 8 * s, cw = (b.w - gap) / 2, ch = 78 * s;
    const cards = items.map((e, i) => ({
      entry: e,
      x: b.x + (i % 2) * (cw + gap),
      y: listY + Math.floor(i / 2) * (ch + gap) - this.frame.scroll,
      w: cw, h: ch,
    }));
    const rows = Math.ceil(items.length / 2);
    const total = rows * (ch + gap) + 12 * s;
    return { b, s, head, claimAllBtn, tabs, listY, cards, total };
  }

  hit(r, x, y) { return r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h; }

  onPress(x, y) {
    const app = this.app;
    if (this.frame.onDown(app, x, y)) { this.press = 'back'; return; }
    this.press = null;
    const L = this.layout(app);
    if (this.hit(L.claimAllBtn, x, y)) { this.press = 'claimAll'; return; }
    for (const t of L.tabs) if (this.hit(t, x, y)) { this.press = 'tab:' + t.id; return; }
    if (y >= L.listY && y <= L.b.y + L.b.h) {
      for (const c of L.cards) if (this.hit(c, x, y)) { this.press = 'card:' + c.entry.key; return; }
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
    if (p === 'claimAll' && this.hit(L.claimAllBtn, x, y)) {
      const res = claimAllCodex(app.save);
      if (res.ok) { app.sound.levelUp(); app.vibrate('medium'); showToast(this, '领取 ' + res.count + ' 项图鉴，+' + res.gems + ' 钻石！'); }
      else { app.sound.uiBack(); showToast(this, '暂无可领取的图鉴奖励'); }
      return;
    }
    if (p.indexOf('tab:') === 0) {
      const id = p.slice(4);
      const t = L.tabs.find(o => o.id === id);
      if (t && this.hit(t, x, y)) { this.tab = id; this.frame.scroll = 0; app.sound.uiTap(); }
      return;
    }
    if (p.indexOf('card:') === 0) {
      const key = p.slice(5);
      const c = L.cards.find(o => o.entry.key === key);
      if (!c || !this.hit(c, x, y)) return;
      const res = claimCodex(app.save, key);
      if (res.ok) { app.sound.coin(); app.vibrate('light'); showToast(this, '收录「' + c.entry.name + '」+' + res.gems + ' 钻！'); }
      else if (res.reason === 'locked') { app.sound.uiBack(); showToast(this, '在对局中遭遇或选择后解锁'); }
      else { app.sound.uiBack(); showToast(this, '已领取奖励'); }
    }
  }

  draw(ctx) {
    const app = this.app;
    const L = this.layout(app);
    const { s } = L;
    const sum = codexSummary(app.save.data);
    this.frame.drawTop(ctx, app);
    // 顶部汇总条
    woodPanel(ctx, L.head.x, L.head.y, L.head.w, L.head.h, { radius: 11, shadow: false });
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = C.brassLight; ctx.font = font(12.5 * s, 900);
    ctx.fillText('已收录 ' + sum.seen + ' / ' + sum.total, L.head.x + 14 * s, L.head.y + 14 * s);
    ctx.fillStyle = C.creamDim; ctx.font = font(10 * s, 500);
    ctx.fillText('每项首次解锁领 +' + CODEX_REWARD_GEMS + ' 钻石', L.head.x + 14 * s, L.head.y + 29 * s);
    if (sum.unclaimed > 0) {
      brassButton(ctx, L.claimAllBtn.x, L.claimAllBtn.y, L.claimAllBtn.w, L.claimAllBtn.h, '一键领(' + sum.unclaimed + ')', this.press === 'claimAll' ? 1 : 0, { size: 11 * s, radius: 14 * s });
    } else {
      ctx.fillStyle = 'rgba(8,10,32,0.55)';
      roundRect(ctx, L.claimAllBtn.x, L.claimAllBtn.y, L.claimAllBtn.w, L.claimAllBtn.h, 14 * s); ctx.fill();
      ctx.fillStyle = C.creamDim; ctx.font = font(11 * s, 700); ctx.textAlign = 'center';
      ctx.fillText('暂无待领', L.claimAllBtn.x + L.claimAllBtn.w / 2, L.claimAllBtn.y + L.claimAllBtn.h / 2 + 0.5);
    }

    // 页签
    for (const t of L.tabs) {
      const active = this.tab === t.id;
      ctx.fillStyle = active ? t.color + '2e' : 'rgba(10,14,40,0.75)';
      roundRect(ctx, t.x, t.y, t.w, t.h, 9 * s); ctx.fill();
      ctx.strokeStyle = active ? t.color : 'rgba(201,150,46,0.35)'; ctx.lineWidth = active ? 1.6 : 1; ctx.stroke();
      ctx.fillStyle = active ? t.color : C.creamDim;
      ctx.font = font(12.5 * s, active ? 900 : 700);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(t.name, t.x + t.w / 2, t.y + t.h / 2 + 0.5);
    }

    // 列表裁切区（保留顶部与页签固定）
    const listH = Math.max(80, L.b.y + L.b.h - L.listY);
    this.frame.maxScroll = Math.max(0, L.total - listH);
    this.frame.scroll = Math.min(this.frame.scroll, this.frame.maxScroll);
    ctx.save();
    ctx.beginPath(); ctx.rect(L.b.x - 4, L.listY - 2, L.b.w + 8, listH + 4); ctx.clip();
    for (const c of L.cards) this.drawCard(ctx, c, s);
    ctx.restore();
    drawToast(ctx, app, this);
  }

  drawCard(ctx, c, s) {
    const app = this.app;
    const { entry: e, x, y, w, h } = c;
    woodPanel(ctx, x, y, w, h, {
      radius: 12, shadow: false,
      top: e.ready ? '#4a3d1c' : e.seen ? '#262d68' : '#141734',
      bottom: e.ready ? '#261e0c' : '#0f1330',
      rim: e.ready ? '#ffe27a' : e.seen ? e.color + '88' : 'rgba(120,125,160,0.28)',
    });
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    if (!e.seen) {
      drawIcon(ctx, 'lock', x + 22 * s, y + h / 2, 10 * s, 'rgba(170,175,200,0.55)');
      ctx.fillStyle = 'rgba(170,175,200,0.58)'; ctx.font = font(13 * s, 800);
      ctx.fillText('???', x + 40 * s, y + h / 2 - 6 * s);
      ctx.font = font(10 * s, 500);
      ctx.fillText('未遭遇', x + 40 * s, y + h / 2 + 12 * s);
      return;
    }
    // 左侧缩略图 / 图标槽
    const ix = x + 25 * s, iy = y + h / 2;
    ctx.fillStyle = 'rgba(8,10,32,0.72)';
    ctx.beginPath(); ctx.arc(ix, iy, 17 * s, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = e.color + '99'; ctx.lineWidth = 1.2; ctx.stroke();
    if (e.tab === 'relics') {
      drawRelicIcon(ctx, e.id, ix, iy, 10.5 * s, e.color);
    } else if (e.tab === 'bosses') {
      const bMap = { tyrant: 'zombie_king', lich: 'boss_lich', matriarch: 'boss_matriarch', lord: 'boss_lord', frost: 'boss_frost', mecha: 'boss_mecha' };
      const bk = bMap[e.id] || 'zombie_king';
      if (!drawSprite(ctx, app.assets, bk, ix, iy, 29 * s)) drawIcon(ctx, 'trophy', ix, iy, 10 * s, e.color);
    } else {
      const zMap = {
        basic: 'zombie_basic', pot: 'zombie_pot', gold: 'zombie_bag', split: 'zombie_twin', dash: 'zombie_runner',
        bomber: 'zombie_bomber', shielder: 'zombie_shielder', healer: 'zombie_healer', spitter: 'zombie_spitter',
        jumper: 'zombie_jumper', ghost: 'zombie_ghost',
        e_shield: 'zombie_shielder', e_healer: 'zombie_healer', e_bomber: 'zombie_bomber',
      };
      const sk = zMap[e.id];
      if (!sk || !drawSprite(ctx, app.assets, sk, ix, iy, 28 * s)) {
        const ico = e.id === 'bomber' ? 'bolt' : e.id === 'healer' ? 'heart' : e.id.indexOf('e_') === 0 ? 'trophy' : 'star';
        drawIcon(ctx, ico, ix, iy, 9.5 * s, e.color);
      }
    }
    const tx = x + 49 * s;
    const textW = Math.max(40 * s, w - 58 * s);
    ctx.fillStyle = e.color; ctx.font = font(fitText(ctx, e.name, w - (e.ready ? 96 : 72) * s, 12.5, 900, s), 900, s);
    ctx.fillText(e.name, tx, y + 20 * s);
    ctx.fillStyle = C.creamDim; ctx.font = font(9.5 * s, 400);
    const lines = wrapText(ctx, e.desc, textW, 2);
    drawLines(ctx, lines, tx, y + 40 * s, 13 * s, 'left');
    if (e.ready) {
      ctx.fillStyle = '#ffe27a';
      roundRect(ctx, x + w - 42 * s, y + 9 * s, 35 * s, 17 * s, 8.5 * s); ctx.fill();
      ctx.fillStyle = '#2a1804'; ctx.font = font(9 * s, 900); ctx.textAlign = 'center';
      ctx.fillText('+' + CODEX_REWARD_GEMS + '钻', x + w - 24.5 * s, y + 18 * s);
    } else {
      drawIcon(ctx, 'check', x + w - 16 * s, y + 18 * s, 6.5 * s, C.hpGreen);
    }
  }
}
