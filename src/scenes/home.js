// 主页：玩家进入游戏看到的第一个画面。
// 布局自上而下：货币栏、正在自动打一局的标题区、开始按钮、四个功能入口、成就与排行榜。
// 标题区里的微缩对局用的是真实的规则层（Swing），只是手指由一段周期动作代替，让人一眼看懂玩法。

import { C, font, scaleOf, contentBox } from '../ui/theme.js';
import { nightSky } from '../ui/backdrop.js';
import { woodPanel, brassButton, woodButton, glassButton, arcText, chip, medallion, titleText, roundRect, fitText } from '../ui/widgets.js';
import { drawIcon, drawCustomHammerIcon } from '../ui/icons.js';
import { drawSprite, drawBackdrop } from '../ui/sprites.js';
import { Particles } from '../core/particles.js';
import { BALL_BY_ID, BALL_EFFECT_INFO, FREE_AD_COINS, HERO_FORMS, HERO_SKINS, HERO_SKIN_BY_ID, DIFFICULTIES, DIFFICULTY_BY_ID, BALLS } from '../game/data.js';
import { campPending, claimCamp } from '../game/idle.js';
import { codexUnclaimedCount } from '../game/codex.js';
import { Swing } from '../game/swing.js';
import { pendingChallenge } from '../game/challenge.js';
import { dailyLeft } from '../game/daily.js';
import { drawSwing } from './swingDraw.js';

export class Home {
  enter() {
    this.t = 0;
    this.press = null;
    this.note = null;
    this.particles = new Particles();
    this.trail = [];
    this.startDemo();
    const app = this.app;
    // 统一离线回流战报：按营地独立挂机时长判断（不受签到/买天赋刷新 lastSeen 影响）
    const campInfo = campPending(app.save, Date.now());
    const away = campInfo.seconds;
    if (away >= 1800 && campInfo.coins > 0) {
      this.note = {
        kind: 'camp', title: '营地巡逻战报',
        text: '你离开了 ' + Math.round(away / 60) + ' 分钟，营地攒下了补给',
        hint: '金币 +' + campInfo.coins + (campInfo.gems > 0 ? ' · 钻石 +' + campInfo.gems : '') + (campInfo.chests > 0 ? ' · 宝箱 ' + campInfo.chests : ''),
        t: 0,
      };
    }
    // 好友挑战：存档里有还没赢过的挑战时，弹一张横幅；之后标题区里留一行入口
    this.challenge = pendingChallenge(app.save);
    if (!this.note && this.challenge && !this.challenge.dismissed) this.note = this.challengeNote();
  }

  challengeNote() {
    const ch = this.challenge;
    return {
      kind: 'challenge', title: '好友向你发起挑战',
      text: (ch.name ? ch.name : '你的好友') + ' 撑到了第 ' + ch.wave + ' 波',
      hint: '同一局僵尸。挑战模式不用天赋和链锤', t: 0,
    };
  }

  // 接受挑战：用好友那一局的种子开局，超过他的波次就算赢
  startChallenge() {
    const app = this.app;
    const ch = this.challenge || pendingChallenge(app.save);
    if (!ch) return;
    app.sound.uiTap();
    app.vibrate('light');
    app.go('play', { mode: 'challenge', seed: ch.seed, target: ch.wave });
  }

  exit() { this.note = null; this.demo = null; }

  // 屏幕尺寸变了：标题区的大小跟着变，微缩对局按新的尺寸重开一局
  onResize() { this.startDemo(); }

  layout() {
    const w = this.app.w, h = this.app.h;
    const s = scaleOf(w, h);
    const top = this.app.safeTop;
    const bottom = h - this.app.safeBottom;
    const cap = this.app.capsuleRight;
    const { side, cw } = contentBox(w, s);
    // 底部区域自下而上排列：底栏、五个入口、开始按钮、特色模式条、难度切换条
    const rowH = 44 * s;
    const rowY = bottom - rowH - 12 * s;
    const eH = 62 * s;
    const eY = rowY - eH - 12 * s;
    const startH = 56 * s;
    const startY = eY - startH - 16 * s;
    // 特色模式快捷条（首领讨伐 / 淘金狂潮）与主线难度切换条（普通 / 困难 / 炼狱）
    const modeH = 30 * s;
    const modeY = startY - modeH - 8 * s;
    const diffH = 28 * s;
    const diffY = modeY - diffH - 7 * s;
    // 配置了激励视频时，开始按钮右侧留一颗「看视频领金币」的小按钮
    const adShown = this.app.platform.hasRewardedAd();
    const adW = 78 * s;
    const btnW = adShown ? cw - adW - 10 * s : cw * 0.56;
    const startX = adShown ? side : (w - btnW) / 2;
    const mGap = 6 * s, mW = (cw - mGap * 2) / 3;
    const modePills = [
      { id: 'bossrush', label: '首领讨伐', color: '#ff6b5e', x: side, y: modeY, w: mW, h: modeH },
      { id: 'goldrush', label: '淘金狂潮', color: '#ffe27a', x: side + mW + mGap, y: modeY, w: mW, h: modeH },
      { id: 'camp', label: '营地挂机', color: '#6fd66b', x: side + (mW + mGap) * 2, y: modeY, w: mW, h: modeH },
    ];
    const dGap = 6 * s, dW = (cw - dGap * 2) / 3;
    const diffPills = DIFFICULTIES.map((df, i) => ({
      ...df, x: side + i * (dW + dGap), y: diffY, w: dW, h: diffH,
    }));
    const entries = [
      { id: 'talents', label: '天赋', icon: 'up' },
      { id: 'balls', label: '武器', icon: 'ball' },
      { id: 'quests', label: '任务', icon: 'scroll' },
      { id: 'checkin', label: '签到', icon: 'calendar' },
      { id: 'daily', label: '每日挑战', icon: 'bolt' },
    ];
    const eGap = 8 * s;
    const eW = (cw - eGap * 4) / 5;
    const rect = entries.map((e, i) => ({ ...e, x: side + i * (eW + eGap), y: eY, w: eW, h: eH }));
    // 标题区填满顶栏与难度条之间的空间
    const heroY = top + 52 * s + 8;
    const heroH = Math.max(180 * s, diffY - heroY - 10 * s);
    return {
      s, side, cw, top, bottom, cap, heroY, heroH, startH, startY, btnW,
      start: { x: startX, y: startY, w: btnW, h: startH },
      freeAd: adShown ? { x: startX + btnW + 10 * s, y: startY, w: adW, h: startH } : null,
      modePills,
      diffPills,
      entries: rect,
      // 标题区里「好友挑战」那一行的可点范围（只在有未完成的挑战时用）
      challenge: { x: side + cw * 0.18, y: heroY + heroH * 0.2 + 38 * s, w: cw * 0.64, h: 28 * s },
      achievements: { x: side, y: rowY, w: (cw - 16 * s) / 3, h: rowH },
      codex: { x: side + (cw - 16 * s) / 3 + 8 * s, y: rowY, w: (cw - 16 * s) / 3, h: rowH },
      board: { x: side + ((cw - 16 * s) / 3 + 8 * s) * 2, y: rowY, w: (cw - 16 * s) / 3, h: rowH },
      settings: { x: cap > 0 ? w - cap - 44 * s : side + cw - 40 * s, y: top + 8, w: 40 * s, h: 40 * s },
    };
  }

  update(dt) {
    this.t += dt;
    if (this.note) this.note.t += dt;
    // 标题区铺着主视觉插画时，底下的那局演示不用再跑
    if (!(this.app.assets && this.app.assets.get('home_poster'))) this.updateDemo(dt);
  }

  // 标题区里的微缩对局：用真实的规则层打一局，不写入存档，也不出声
  startDemo() {
    const L = this.layout();
    const m = 8 * L.s;
    this.demo = {
      field: { left: L.side + m, right: this.app.w - L.side - m, top: L.heroY + m, bottom: L.heroY + L.heroH - m },
      t: 0,
    };
    this.demo.game = new Swing({ seed: 7, field: this.demo.field, talents: {}, mods: { atk: 0.6, crit: 0.3 }, demo: true });
    this.particles.clear();
    this.trail.length = 0;
  }

  // 手指沿一个压扁的圆不停转圈，链锤就一直绕着支点甩
  updateDemo(dt) {
    const d = this.demo;
    if (!d) return;
    const g = d.game;
    d.t += dt;
    // 升级与僵尸王选择：直接点掉，保证它一直打下去
    if (g.state === 'levelup') { g.pickRelic(g.choices[0].id); g.events.length = 0; }
    if (g.state === 'bossChoice') { g.pickBossRelic(g.choices[0]); g.events.length = 0; }
    if (g.state === 'over') { this.startDemo(); return; }
    const f = d.field;
    // 标题区顶部的 40% 留给标题文字，底部的 56 像素留给当前链锤：对局只在中间这一段里活动
    const room = this.demoRoom();
    const a = d.t * 9.6;
    g.holding = true;
    g.target.x = room.cx + Math.cos(a) * room.rx;
    g.target.y = room.cy + Math.sin(a) * room.ry;
    g.update(dt);
    // 规则层的事件在这里只用来出粒子
    for (const e of g.events) {
      if (e.type === 'boom') {
        const col = 'hsl(' + e.hue + ',90%,66%)';
        this.particles.ring(e.x, e.y, col, 34, 0.3);
        this.particles.burst(e.x, e.y, { count: 7, colors: [col, '#ffffff', '#ffd27a'], speed: 150, size: 3, life: 0.4, gravity: 120 });
      }
    }
    g.events.length = 0;
    this.particles.update(dt);
    this.trail.push({ x: g.core.x, y: g.core.y });
    if (this.trail.length > 14) this.trail.shift();
  }

  // 微缩对局可以活动的范围（手指转圈的椭圆）
  demoRoom() {
    const d = this.demo;
    const s = this.layout().s;
    const f = d.field;
    const top = f.top + (f.bottom - f.top) * 0.4;
    const bottom = f.bottom - 60 * s;
    return { cx: (f.left + f.right) / 2, cy: (top + bottom) / 2, rx: (f.right - f.left) * 0.3, ry: Math.max(10, (bottom - top) / 2) };
  }

  hit(r, x, y) { return r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h; }

  // 好友挑战横幅上的两颗按钮
  noteButtons() {
    const L = this.layout();
    const s = L.s;
    const bw = L.cw * 0.82 - 40 * s, bx = (this.app.w - bw) / 2;
    const by = (this.app.h - 252 * s) / 2;
    return {
      accept: { x: bx, y: by + 132 * s, w: bw, h: 46 * s },
      later: { x: bx, y: by + 188 * s, w: bw, h: 38 * s },
    };
  }

  onPress(x, y) {
    const L = this.layout();
    this.press = null;
    this.notePress = null;
    if (this.note) {
      if (this.note.kind === 'challenge' || this.note.kind === 'camp') {
        const b = this.noteButtons();
        if (this.hit(b.accept, x, y)) this.notePress = 'accept';
        else if (this.hit(b.later, x, y)) this.notePress = 'later';
      }
      return;
    }
    if (this.hit(L.start, x, y)) this.press = 'start';
    else if (this.hit(L.freeAd, x, y)) this.press = 'freead';
    else if (this.hit(L.settings, x, y)) this.press = 'settings';
    else if (this.hit(L.achievements, x, y)) this.press = 'achievements';
    else if (this.hit(L.codex, x, y)) this.press = 'codex';
    else if (this.hit(L.board, x, y)) this.press = 'board';
    else if (this.challenge && this.hit(L.challenge, x, y)) this.press = 'challenge';
    else {
      for (const d of L.diffPills) if (this.hit(d, x, y)) { this.press = 'diff:' + d.id; return; }
      for (const m of L.modePills) if (this.hit(m, x, y)) { this.press = 'mode:' + m.id; return; }
      for (const e of L.entries) if (this.hit(e, x, y)) this.press = e.id;
    }
  }

  onRelease(x, y) {
    const L = this.layout();
    const p = this.press;
    this.press = null;
    if (this.note) {
      const np = this.notePress;
      this.notePress = null;
      const app = this.app;
      if (this.note.kind === 'camp') {
        const b = this.noteButtons();
        if (np === 'accept' && this.hit(b.accept, x, y)) {
          this.note = null;
          app.sound.uiTap();
          app.go('camp');
        } else if (np === 'later' && this.hit(b.later, x, y)) {
          claimCamp(app.save, Date.now(), 1);
          app.sound.coin();
          this.note = this.challenge && !this.challenge.dismissed ? this.challengeNote() : null;
        }
      } else if (this.note.kind === 'challenge') {
        const b = this.noteButtons();
        if (np === 'accept' && this.hit(b.accept, x, y)) { this.note = null; this.startChallenge(); }
        else if (np === 'later' && this.hit(b.later, x, y)) {
          // 以后再说：横幅不再弹，但标题区里留着入口
          if (this.challenge) { this.challenge.dismissed = true; app.save.mark(); app.save.save(); }
          app.sound.uiBack();
          this.note = null;
        }
      } else {
        // 普通提示点一下就关；关掉之后如果还有好友挑战，接着弹
        this.note = this.challenge && !this.challenge.dismissed ? this.challengeNote() : null;
      }
      return;
    }
    if (!p) return;
    let target = null;
    if (p === 'settings') target = L.settings;
    else if (p === 'start') target = L.start;
    else if (p === 'freead') target = L.freeAd;
    else if (p === 'achievements') target = L.achievements;
    else if (p === 'codex') target = L.codex;
    else if (p === 'board') target = L.board;
    else if (p === 'challenge') target = L.challenge;
    else if (p.indexOf('diff:') === 0) target = L.diffPills.find(o => o.id === p.slice(5));
    else if (p.indexOf('mode:') === 0) target = L.modePills.find(o => o.id === p.slice(5));
    else target = L.entries.find(e => e.id === p);
    if (!this.hit(target, x, y)) return;
    const app = this.app;
    if (p.indexOf('diff:') === 0) {
      const id = p.slice(5);
      if (app.meta.isDiffUnlocked(id)) {
        app.sound.uiTap();
        app.meta.selectDiff(id);
      } else {
        app.sound.uiBack();
        const req = DIFFICULTY_BY_ID[id].unlockReq;
        const reqName = req ? DIFFICULTY_BY_ID[req].name : '';
        this.note = { kind: 'info', title: '难度未解锁', text: '通关「' + reqName + '」第 15 波后解锁「' + DIFFICULTY_BY_ID[id].name + '」', amount: null, t: 0 };
      }
      return;
    }
    if (p.indexOf('mode:') === 0) {
      app.sound.uiTap();
      app.vibrate('light');
      app.go(p === 'mode:camp' ? 'camp' : 'modes');
      return;
    }
    app.sound.uiTap();
    app.vibrate('light');
    if (p === 'start') {
      const diff = app.save.data.selectedDiff && app.meta.isDiffUnlocked(app.save.data.selectedDiff) ? app.save.data.selectedDiff : 'normal';
      app.go('play', { mode: 'normal', difficulty: diff });
    }
    else if (p === 'freead') this.claimFreeAd();
    else if (p === 'challenge') this.startChallenge();
    else app.go(p);
  }

  // 每日免费金币：看完激励视频才发奖，一天一次
  claimFreeAd() {
    const app = this.app;
    if (!app.platform.hasRewardedAd()) return;
    if (!app.meta.freeAdReady()) {
      this.note = { kind: 'freead', title: '今天已经领过了', text: '明天再来，链锤每天都能搜刮一次金币', amount: null, t: 0 };
      app.sound.uiBack();
      return;
    }
    app.sound.uiTap();
    app.platform.showRewardedAd().then(ok => {
      // 等广告期间玩家可能已经离开主页
      if (this.app.currentName !== 'home') return;
      if (!ok) {
        this.note = { kind: 'freead', title: '视频没有看完', text: '看完整段视频才能领取 ' + FREE_AD_COINS + ' 金币', amount: null, t: 0 };
        return;
      }
      const got = app.meta.claimFreeAd();
      app.sound.coin();
      this.note = { kind: 'freead', title: '免费金币', text: '看完了视频，搜刮到', amount: got, t: 0 };
    });
  }

  draw(ctx) {
    const app = this.app;
    const L = this.layout();
    const { s, side } = L;
    const w = app.w, h = app.h;
    // 背景：主页背景图（压暗一层，界面才看得清）；没有图时和对局是同一片夜空
    if (!drawBackdrop(ctx, app.assets, 'bg_menu', w, h, 'rgba(8,10,30,0.5)')) nightSky(ctx, w, h, this.t);

    // ---- 顶栏：货币 ----
    const d = app.save.data;
    const barY = L.top + 10 * s;
    const barH = 34 * s;
    const coinW = chip(ctx, side, barY, barH, 'coin', this.chipLabel(d.coins), s);
    // 宝石栏紧跟在金币后面，按文字自然宽度收缩；空间不够时再压缩，并给设置按钮让位
    const gemX = side + coinW + 8 * s;
    ctx.font = font(15 * s, 800);
    const gemNatural = barH + 8 * s + ctx.measureText(this.chipLabel(d.gems)).width;
    const gemMax = Math.max(62 * s, L.settings.x - 8 * s - gemX);
    chip(ctx, gemX, barY, barH, 'gem', this.chipLabel(d.gems), s, Math.min(gemNatural, gemMax));

    // ---- 标题区：一小局正在进行的对局 ----
    this.hero(ctx, L);

    // ---- 难度切换条 & 特色模式快捷条 ----
    const selDiff = app.save.data.selectedDiff && app.meta.isDiffUnlocked(app.save.data.selectedDiff) ? app.save.data.selectedDiff : 'normal';
    for (const df of L.diffPills) {
      const unlocked = app.meta.isDiffUnlocked(df.id);
      const active = selDiff === df.id;
      ctx.save();
      ctx.fillStyle = active ? df.color + '30' : 'rgba(10,14,40,0.72)';
      roundRect(ctx, df.x, df.y, df.w, df.h, 8 * s); ctx.fill();
      ctx.strokeStyle = active ? df.color : unlocked ? 'rgba(201,150,46,0.35)' : 'rgba(140,145,175,0.28)';
      ctx.lineWidth = active ? 1.8 : 1;
      roundRect(ctx, df.x, df.y, df.w, df.h, 8 * s); ctx.stroke();
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = active ? df.color : unlocked ? C.creamDim : 'rgba(170,175,200,0.55)';
      ctx.font = font(11.5 * s, active ? 900 : 700);
      const label = unlocked ? (df.name + (df.coinMult > 1 ? ' ×' + df.coinMult : '')) : df.name;
      if (unlocked) {
        ctx.fillText(label, df.x + df.w / 2, df.y + df.h / 2 + 0.5);
      } else {
        ctx.fillText(label, df.x + df.w / 2 - 7 * s, df.y + df.h / 2 + 0.5);
        drawIcon(ctx, 'lock', df.x + df.w / 2 + ctx.measureText(label).width / 2 + 4 * s, df.y + df.h / 2, 6 * s, 'rgba(170,175,200,0.65)');
      }
      ctx.restore();
    }
    const campInfo = campPending(app.save, Date.now());
    for (const mp of L.modePills) {
      const isCamp = mp.id === 'camp';
      const left = isCamp ? (campInfo.chests > 0 ? campInfo.chests : campInfo.coins) : app.meta.modeTriesLeft(mp.id, Date.now());
      const badgeHot = isCamp ? campInfo.ready : left > 0;
      const badgeTxt = isCamp
        ? (campInfo.chests > 0 ? campInfo.chests + '箱' : campInfo.coins > 0 ? '+' + (campInfo.coins >= 1000 ? (campInfo.coins / 1000).toFixed(1) + 'k' : campInfo.coins) : '挂机')
        : (left + '次');
      ctx.save();
      ctx.fillStyle = this.press === 'mode:' + mp.id ? 'rgba(30,36,82,0.92)' : 'rgba(14,18,52,0.84)';
      roundRect(ctx, mp.x, mp.y, mp.w, mp.h, 9 * s); ctx.fill();
      ctx.strokeStyle = mp.color + (badgeHot ? 'cc' : '77'); ctx.lineWidth = badgeHot ? 1.4 : 1.0;
      roundRect(ctx, mp.x, mp.y, mp.w, mp.h, 9 * s); ctx.stroke();
      drawIcon(ctx, isCamp ? 'camp' : mp.id === 'bossrush' ? 'trophy' : 'coin', mp.x + 12 * s, mp.y + mp.h / 2, 6 * s, mp.color);
      ctx.font = font(9.5 * s, 800);
      const badgeW = ctx.measureText(badgeTxt).width;
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fff5dc';
      ctx.font = font(fitText(ctx, mp.label, Math.max(24 * s, mp.w - 30 * s - badgeW), 10.5, 800, s), 800, s);
      ctx.fillText(mp.label, mp.x + 21 * s, mp.y + mp.h / 2 + 0.5);
      ctx.textAlign = 'right';
      ctx.fillStyle = badgeHot ? '#6fd66b' : C.creamDim;
      ctx.font = font(9.5 * s, 800);
      ctx.fillText(badgeTxt, mp.x + mp.w - 6 * s, mp.y + mp.h / 2 + 0.5);
      if (badgeHot) {
        const k = 0.55 + Math.sin(this.t * 5) * 0.45;
        ctx.fillStyle = 'rgba(255,90,78,' + (0.5 + k * 0.5).toFixed(2) + ')';
        ctx.beginPath(); ctx.arc(mp.x + mp.w - 4 * s, mp.y + 4 * s, 3.2 * s, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }

    // ---- 开始按钮 ----
    brassButton(ctx, L.start.x, L.start.y, L.start.w, L.start.h, '开始游戏', this.press === 'start' ? 1 : 0, { size: 24 * s });
    if (L.freeAd) this.freeAdButton(ctx, L.freeAd);

    // ---- 四个入口 ----
    for (const e of L.entries) this.entry(ctx, e, this.press === e.id);

    // ---- 底部一行：成就 / 末日图鉴 / 排行榜 ----
    if (L.achievements.h > 30) {
      const drawFoot = (rect, id, icon, label, badge, countTxt) => {
        ctx.save();
        ctx.globalAlpha = this.press === id ? 0.7 : 1;
        woodPanel(ctx, rect.x, rect.y, rect.w, rect.h, { radius: 12 * s, shadow: false });
        medallion(ctx, rect.x + 19 * s, rect.y + rect.h / 2, 12 * s, 'rgba(201,150,46,0.7)');
        drawIcon(ctx, icon, rect.x + 19 * s, rect.y + rect.h / 2, 7.2 * s, C.brassLight);
        ctx.fillStyle = C.cream;
        ctx.font = font(fitText(ctx, label, rect.w - (countTxt ? 58 : 38) * s, 13, 800, s), 800, s);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, rect.x + 35 * s, rect.y + rect.h / 2 + 0.5);
        if (countTxt) {
          ctx.fillStyle = C.creamDim;
          ctx.font = font(10 * s, 600);
          ctx.textAlign = 'right';
          ctx.fillText(countTxt, rect.x + rect.w - 8 * s, rect.y + rect.h / 2 + 0.5);
        }
        if (badge) {
          const k = 0.55 + Math.sin(this.t * 5) * 0.45;
          ctx.fillStyle = 'rgba(255,90,78,' + (0.5 + k * 0.5).toFixed(2) + ')';
          ctx.beginPath(); ctx.arc(rect.x + rect.w - 7 * s, rect.y + 7 * s, 3.6 * s, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
      };
      const list = app.meta.achievementList();
      drawFoot(L.achievements, 'achievements', 'trophy', '成就', false, list.filter(x => x.done).length + '/' + list.length);
      const codexReady = codexUnclaimedCount(app.save.data);
      drawFoot(L.codex, 'codex', 'book', '图鉴', codexReady > 0, codexReady > 0 ? '+' + codexReady : '');
      drawFoot(L.board, 'board', 'star', '排行', false, '');
    }

    // ---- 设置按钮 ----
    const g = L.settings;
    glassButton(ctx, g.x, g.y, g.w, g.h, this.press === 'settings', 'gear', C.brassLight, s);

    // ---- 离线奖励弹层 ----
    if (this.note) this.noteBox(ctx, L);
  }

  // 货币数字太长时用「万」缩写
  chipLabel(value) {
    return value >= 100000 ? (value / 10000).toFixed(1) + '万' : String(value);
  }

  // 开始按钮旁边的「看视频领金币」小按钮
  freeAdButton(ctx, r) {
    const s = scaleOf(this.app.w, this.app.h);
    const ready = this.app.meta.freeAdReady();
    woodButton(ctx, r.x, r.y, r.w, r.h, '', this.press === 'freead' ? 1 : 0);
    ctx.save();
    if (!ready) ctx.globalAlpha = 0.4;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    drawIcon(ctx, 'play', r.x + 16 * s, r.y + 21 * s, 6 * s, C.brassLight);
    ctx.fillStyle = C.brassLight;
    ctx.font = font(16 * s, 900);
    ctx.fillText('+' + FREE_AD_COINS, r.x + 27 * s, r.y + 22 * s);
    ctx.fillStyle = 'rgba(217,195,155,0.85)';
    ctx.font = font(10 * s, 700);
    ctx.fillText('看视频', r.x + 15 * s, r.y + 41 * s);
    ctx.restore();
    // 今天还没领：角上一个呼吸的小红点
    if (ready) {
      const k = 0.55 + Math.sin(this.t * 5) * 0.45;
      ctx.fillStyle = 'rgba(255,90,78,' + (0.5 + k * 0.5).toFixed(2) + ')';
      ctx.beginPath(); ctx.arc(r.x + r.w - 7 * s, r.y + 8 * s, 4 * s, 0, Math.PI * 2); ctx.fill();
    }
  }

  hasEntryBadge(id) {
    if (id === 'daily') return dailyLeft(this.app.save, Date.now()) > 0;
    if (id === 'checkin') return !this.app.meta.checkinState().todayDone;
    if (id === 'quests') {
      return this.app.meta.todayQuests().some(q => q.done && !q.claimed)
        || this.app.meta.activityState(Date.now()).chests.some(c => c.ready);
    }
    if (id === 'balls') {
      const d = this.app.save.data;
      const canBuy = BALLS.some(b => !this.app.meta.ownBall(b.id) && d.coins >= b.cost && (!b.costGems || d.gems >= b.costGems));
      const canStar = d.balls.some(bid => {
        const c = this.app.meta.ballStarCost && this.app.meta.ballStarCost(bid);
        return c && d.coins >= c.coins && (d.ore || 0) >= c.ore;
      });
      const canLv = this.app.meta.ballLevelCost && (() => {
        const c = this.app.meta.ballLevelCost(d.ball);
        return c != null && d.coins >= c;
      })();
      const canHero = HERO_SKINS.some(h => this.app.meta.ownHero && !this.app.meta.ownHero(h.id) && d.coins >= h.cost && (!h.costGems || d.gems >= h.costGems));
      return canBuy || canLv || canStar || canHero;
    }
    return false;
  }

  entry(ctx, e, pressed) {
    const s = scaleOf(this.app.w, this.app.h);
    const oy = pressed ? 2 : 0;
    woodPanel(ctx, e.x, e.y + oy, e.w, e.h, { radius: 14 * s, shadow: false, top: pressed ? '#1c2256' : '#2f3878', bottom: pressed ? '#0f1334' : '#161b48' });
    // 图标坐在黄铜圈里
    medallion(ctx, e.x + e.w / 2, e.y + oy + 23 * s, 15 * s, 'rgba(201,150,46,0.75)');
    drawIcon(ctx, e.icon, e.x + e.w / 2, e.y + oy + 23 * s, 10 * s, e.icon === 'ball' ? BALL_BY_ID[this.app.save.data.ball].core : C.brassLight);
    ctx.fillStyle = C.cream;
    // 五个入口并排时「每日挑战」四个字在小屏上放不下：按宽度缩小字号
    ctx.font = font(fitText(ctx, e.label, e.w - 8 * s, 13, 700, s), 700, s);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(e.label, e.x + e.w / 2, e.y + oy + 49 * s);
    // 有可领奖励或剩余挑战次数：角上一个呼吸的小红点
    if (this.hasEntryBadge(e.id)) {
      const k = 0.55 + Math.sin(this.t * 5) * 0.45;
      ctx.fillStyle = 'rgba(255,90,78,' + (0.5 + k * 0.5).toFixed(2) + ')';
      ctx.beginPath(); ctx.arc(e.x + e.w - 9 * s, e.y + oy + 9 * s, 4 * s, 0, Math.PI * 2); ctx.fill();
    }
  }

  // 标题区：一小局真实的对局。链锤一直绕着支点甩，僵尸从四周涌来，被扫爆后炸成金币
  hero(ctx, L) {
    const poster = this.app.assets ? this.app.assets.get('home_poster') : null;
    if (poster) this.posterBackdrop(ctx, L, poster);
    else if (this.demo) this.demoBackdrop(ctx, L);
    else return;
    this.heroText(ctx, L);
  }

  // 标题区的底：主视觉插画铺满整块（等比放大到填满，多的部分裁掉），再压一层暗角，文字才看得清。
  // 画面缓慢推近，像在呼吸
  posterBackdrop(ctx, L, img) {
    const { heroY: y, heroH: hh, side: x, cw: w, s } = L;
    ctx.save();
    roundRect(ctx, x, y, w, hh, 22 * s);
    ctx.clip();
    const k = Math.max(w / img.width, hh / img.height) * (1.04 + Math.sin(this.t * 0.6) * 0.02);
    const dw = img.width * k, dh = img.height * k;
    ctx.drawImage(img, x + (w - dw) / 2, y + (hh - dh) / 2, dw, dh);
    const veil = (y0, y1, c0, c1) => {
      const g = ctx.createLinearGradient(0, y0, 0, y1);
      g.addColorStop(0, c0); g.addColorStop(1, c1);
      ctx.fillStyle = g;
      ctx.fillRect(x, y0, w, y1 - y0);
    };
    veil(y, y + hh * 0.46, 'rgba(10,13,40,0.9)', 'rgba(10,13,40,0)');
    veil(y + hh - 100 * s, y + hh, 'rgba(8,10,32,0)', 'rgba(8,10,32,0.95)');
    ctx.restore();
    // 黄铜边框
    ctx.strokeStyle = C.brass;
    ctx.lineWidth = 3;
    roundRect(ctx, x, y, w, hh, 22 * s);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,240,200,0.25)';
    ctx.lineWidth = 1;
    roundRect(ctx, x + 4 * s, y + 4 * s, w - 8 * s, hh - 8 * s, 18 * s);
    ctx.stroke();
  }

  // 标题区的底：一小局真实的对局。链锤一直绕着支点甩，僵尸从四周涌来，被扫爆后炸成金币。
  // 主视觉插画还没加载好（或没有）时用它
  demoBackdrop(ctx, L) {
    const d = this.demo;
    const { heroY: y, heroH: hh, side: x, cw: w, s } = L;
    // 底板：一块悬浮在夜空里的深蓝玻璃
    woodPanel(ctx, x, y, w, hh, { radius: 22 * s, top: '#1a2050', bottom: '#0d1130' });
    // 借用对局的绘制：拖尾、僵尸、链条、链锤、爆炸。只画在这一块里
    // 对局只画在标题下方这一段里，再向下渐隐：链锤和爆炸不会压到标题文字
    const playTop = y + hh * 0.33;
    const fadeH = 34 * s;
    ctx.save();
    roundRect(ctx, x, y, w, hh, 22 * s);
    ctx.clip();
    const view = { app: this.app, game: d.game, t: this.t, shake: 0, trail: this.trail, particles: this.particles, clearBg: true, noHud: true };
    drawSwing(ctx, view);
    ctx.restore();
    const veil = (y0, y1, c0, c1) => {
      const g = ctx.createLinearGradient(0, y0, 0, y1);
      g.addColorStop(0, c0); g.addColorStop(1, c1);
      ctx.fillStyle = g;
      ctx.fillRect(x, y0, w, y1 - y0);
    };
    veil(y, playTop, 'rgba(18,24,66,1)', 'rgba(18,24,66,1)');
    veil(playTop, playTop + fadeH, 'rgba(18,24,66,1)', 'rgba(18,24,66,0)');
    veil(y + hh - 72 * s, y + hh, 'rgba(13,17,48,0)', 'rgba(13,17,48,0.96)');
  }

  // 标题区上的文字：标题、副标题、纪录或好友挑战、当前装备的链锤
  heroText(ctx, L) {
    const { heroY: y, heroH: hh, side: x, cw: w, s } = L;
    // 标题
    const ty = y + hh * 0.2;
    arcText(ctx, '向僵尸抡锤', x + w / 2, ty, 38 * s);
    // 副标题
    ctx.fillStyle = C.creamDim;
    ctx.font = font(13 * s, 500);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('抡起链锤，把涌来的僵尸扫成金币雨', x + w / 2, ty + 30 * s);
    // 这一行：有还没赢过的好友挑战时显示挑战入口，否则显示最高纪录
    if (this.challenge) {
      ctx.fillStyle = 'rgba(255,154,138,' + (0.85 + Math.sin(this.t * 3) * 0.15).toFixed(2) + ')';
      ctx.font = font(14 * s, 800);
      ctx.fillText('好友挑战：超过第 ' + this.challenge.wave + ' 波 ›', x + w / 2, ty + 52 * s);
    } else {
      const best = this.app.save.data.bestWave;
      ctx.fillStyle = 'rgba(255,243,214,' + (0.8 + Math.sin(this.t * 2) * 0.12).toFixed(2) + ')';
      ctx.font = font(14 * s, 700);
      ctx.fillText(best > 0 ? '最高纪录 第 ' + best + ' 波' : '第一局，看看你能撑到第几波', x + w / 2, ty + 52 * s);
    }
    // 当前主角角色 / 起始进化形态（受局外「血脉」天赋影响）
    const hSkin = this.app.save.data.heroSkin && this.app.save.data.heroSkin !== 'classic' ? HERO_SKIN_BY_ID[this.app.save.data.heroSkin] : null;
    const evolveLv = (this.app.save.data.talents && this.app.save.data.talents.evolve) || 0;
    const startStage = Math.min(HERO_FORMS.length - 1, Math.floor(evolveLv / 3));
    const form = HERO_FORMS[startStage] || HERO_FORMS[0];
    const fLabel = hSkin ? ('当前角色：' + hSkin.name + '（' + hSkin.tag + '）') : ('起始形态：' + form.name + (startStage > 0 ? ' (★' + startStage + ')' : ''));
    const fCol = hSkin ? hSkin.color : form.color;
    ctx.font = font(10.5 * s, 800);
    const ftw = ctx.measureText(fLabel).width + 18 * s;
    const ftx = x + (w - ftw) / 2, fty = ty + 73 * s;
    ctx.fillStyle = 'rgba(8,10,32,0.72)';
    roundRect(ctx, ftx, fty - 10 * s, ftw, 20 * s, 10 * s); ctx.fill();
    ctx.strokeStyle = fCol + 'bb'; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = fCol;
    ctx.textAlign = 'center';
    ctx.fillText(fLabel, x + w / 2, fty + 0.5);
    // 底部：当前装备的链锤和它的被动
    const ball = BALL_BY_ID[this.app.save.data.ball] || BALL_BY_ID.amber;
    const by = y + hh - 22 * s;
    const boxW = Math.min(w - 32 * s, 250 * s), boxH = 34 * s;
    const bx = x + w / 2 - boxW / 2;
    ctx.fillStyle = 'rgba(8,10,32,0.78)';
    roundRect(ctx, bx, by - boxH / 2, boxW, boxH, boxH / 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(243,207,109,0.45)';
    ctx.lineWidth = 1;
    ctx.stroke();
    const iconKey = ball.weaponType && ball.weaponType !== 'flail' ? ('weapon_' + ball.id) : ('hammer_' + ball.id);
    if (!drawSprite(ctx, this.app.assets, iconKey, bx + 20 * s, by, 26 * s)) {
      if (!drawCustomHammerIcon(ctx, ball, bx + 20 * s, by, 10.5 * s, this.t)) {
        drawIcon(ctx, 'ball', bx + 20 * s, by, 12 * s, ball.core);
      }
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = C.cream;
    ctx.font = font(13 * s, 800);
    ctx.fillText(ball.name, bx + 38 * s, by + 1);
    const eff = BALL_EFFECT_INFO[ball.effect || 'none'];
    const nameW = ctx.measureText(ball.name).width;
    let rightStart = bx + 38 * s + nameW + 6 * s;
    if (eff) {
      ctx.font = font(9.5 * s, 800);
      const tw = ctx.measureText(eff.tag).width + 10 * s;
      ctx.fillStyle = eff.color + '26';
      roundRect(ctx, rightStart, by - 7.5 * s, tw, 15 * s, 7.5 * s); ctx.fill();
      ctx.strokeStyle = eff.color; ctx.lineWidth = 0.9; ctx.stroke();
      ctx.fillStyle = eff.color; ctx.textAlign = 'center';
      ctx.fillText(eff.tag, rightStart + tw / 2, by + 0.5);
      rightStart += tw + 6 * s;
    }
    // 被动说明太长时缩小字号，保证完整显示
    ctx.fillStyle = C.creamDim;
    const maxW = Math.max(40 * s, (bx + boxW - 14 * s) - rightStart - 4 * s);
    let size = 10.5 * s;
    ctx.font = font(size, 400);
    while (ctx.measureText(ball.passive).width > maxW && size > 8 * s) { size -= 0.5 * s; ctx.font = font(size, 400); }
    ctx.textAlign = 'right';
    ctx.fillText(ball.passive, bx + boxW - 14 * s, by + 1);
  }

  // 离线奖励提示 / 好友挑战横幅
  noteBox(ctx, L) {
    const w = this.app.w, h = this.app.h, s = L.s;
    const isCh = this.note.kind === 'challenge';
    const isCamp = this.note.kind === 'camp';
    const twoBtn = isCh || isCamp;
    ctx.fillStyle = 'rgba(2,3,12,0.66)';
    ctx.fillRect(0, 0, w, h);
    const bw = L.cw * 0.82, bh = (twoBtn ? 252 : 176) * s;
    const bx = (w - bw) / 2, by = (h - bh) / 2;
    woodPanel(ctx, bx, by, bw, bh, { rivets: true });
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    titleText(ctx, this.note.title, w / 2, by + 36 * s, 22 * s);
    ctx.fillStyle = C.cream;
    // 文字太长时缩小字号，保证完整显示
    ctx.font = font(fitText(ctx, this.note.text, bw - 28 * s, 15, 400, s), 400, s);
    ctx.fillText(this.note.text, w / 2, by + (twoBtn ? 80 : 76) * s);
    if (twoBtn) {
      ctx.fillStyle = isCamp ? '#ffe27a' : C.creamDim;
      ctx.font = font(fitText(ctx, this.note.hint, bw - 28 * s, 13, isCamp ? 800 : 400, s), isCamp ? 800 : 400, s);
      ctx.fillText(this.note.hint, w / 2, by + 106 * s);
      const b = this.noteButtons();
      brassButton(ctx, b.accept.x, b.accept.y, b.accept.w, b.accept.h, isCamp ? '前往双倍领取' : '接受挑战', this.notePress === 'accept' ? 1 : 0, { size: 17 * s });
      woodButton(ctx, b.later.x, b.later.y, b.later.w, b.later.h, isCamp ? '直接领取' : '以后再说', this.notePress === 'later' ? 1 : 0, { size: 14 * s });
      return;
    }
    if (this.note.amount != null) {
      drawIcon(ctx, 'coin', w / 2 - 28 * s, by + 112 * s, 13 * s);
      ctx.fillStyle = C.brassLight;
      ctx.font = font(28 * s, 900);
      ctx.textAlign = 'left';
      ctx.fillText('+' + this.note.amount, w / 2 - 6 * s, by + 112 * s);
    }
    ctx.fillStyle = C.creamDim;
    ctx.font = font(13 * s, 400);
    ctx.textAlign = 'center';
    ctx.fillText(this.note.amount != null ? '点击任意位置收下' : '点击任意位置关闭', w / 2, by + bh - 24 * s);
  }
}
