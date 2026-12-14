// 「链锤摇摆」的规则层：不涉及任何绘制。
//
// 玩法一句话：手指是支点，一颗沉重的链锤被链子拴在支点上；甩动手指，链锤靠惯性飞出去，
// 把涌来的僵尸扫飞。扫中的僵尸引爆并连锁，爆掉的僵尸变成金币落下。
//
// 与「瞄准发射」「自动攻击」都不同：这里没有按钮、没有冷却，武器的轨迹完全由玩家的手决定。

import { Rng } from '../core/rng.js';
import { clamp } from '../core/math.js';
import { SWING, SWING_RELICS, SWING_RELIC_BY_ID, SWING_BOSS_RELICS, SWING_TWIN, RARITY, RARITY_KEYS } from './data.js';

// 升到下一级需要的经验
export function xpNeed(level) { return SWING.xpPerLevel + (level - 1) * SWING.xpGrow; }

// 第 n 波里每颗僵尸的生命倍率
export function waveHpMult(n) { return 1 + SWING.hpGrow * (n - 1); }

export class Swing {
  constructor(opts) {
    const o = opts || {};
    this.rng = new Rng(o.seed || 1);
    this.field = o.field;                 // { left, right, top, bottom }
    // 场地：没有 world 时就是上面的矩形（主页的展示对局、只传 field 的测试与模拟）。
    // 有 world 时是一个比屏幕大的不规则椭圆，中心在世界原点；field 只用来说明屏幕有多大，镜头视野永远和屏幕一样大
    const w = o.world;
    this.world = w ? {
      wx: w.wx || SWING.worldW, wy: w.wy || SWING.worldH,
      wob2: SWING.worldWob2, wob3: SWING.worldWob3,
      ph2: (w.seed || 0) * 1.7, ph3: (w.seed || 0) * 2.3 + 1,   // 每一关的边界形状略有不同
      k: w.k || SWING.camK,
    } : null;
    this.cam = { x: 0, y: 0 };            // 镜头中心（世界坐标）
    this.camLP = { x: 0, y: 0 };          // 脑子的低通位置：镜头只跟它走，抡锤的小幅晃动不会带着画面抖
    this.view = { left: this.field.left, right: this.field.right, top: this.field.top, bottom: this.field.bottom };
    this.talents = o.talents || {};
    this.mods = o.mods || {};
    this.level = 1;
    this.xp = 0;
    this.pending = 0;                     // 待领取的升级次数
    // 起始生命：天赋加生命，每日词条可以增减，但至少留 1 点
    this.lives = Math.max(1, SWING.lives + Math.floor((this.talents.life || 0) / 4) + (this.mods.life || 0));
    this.maxLives = this.lives;
    this.relics = {};
    this.bossRelics = [];
    this.overloads = 0;                   // 强化全部拿满后折算成伤害的升级次数
    this.cleared = false;                 // 是否已经撑过 SWING.waves 波，之后进入无尽模式
    this.wave = 0;
    this.round = 0;
    this.state = 'aim';                   // aim / levelup / bossChoice / over / won
    this.choices = [];
    this.coinCount = 0;
    this.revived = false;
    this.time = 0;
    this.grace = SWING.openGrace;      // 开局保护：这段时间里僵尸碰到支点不扣生命
    this.shield = 0;                      // 被击中后的短暂无敌
    this.combo = 0;                       // 当前连击（短时间内连续引爆）
    this.comboTimer = 0;
    this.maxCombo = 0;
    this.bestSwing = 0;                   // 单次挥击最多扫中的僵尸数
    this.charge = 0;                      // 暴走槽：0~100，连击攒满后进入暴走
    this.overdrive = 0;                   // 暴走还剩多少秒
    this.overdrives = 0;                  // 这一局进入过几次暴走
    this.goldAt = -1;                     // 这一波放到第几颗时出现钱袋僵尸；-1 表示这一波没有
    // 支点：手指的目标位置（target）与实际位置（pivot）分开。
    // 支点用弹簧追随手指，所以手指一甩，支点就获得速度，再通过链子把力传给链锤。
    const px0 = this.world ? 0 : (this.field.left + this.field.right) / 2;
    const py0 = this.world ? 0 : this.field.bottom - SWING.chainLen - 40;
    this.target = { x: px0, y: py0 };
    this.pivot = { x: px0, y: py0, vx: 0, vy: 0 };
    // 摇杆操作：stick 是推杆的偏移（-1~1 的两个分量，推满为 1），anchor 是握住时脑子所在的位置。
    // 摇杆推多远，脑子就在 anchor 上挪多远；同时 anchor 沿推的方向持续行走。
    this.stick = null;
    this.stickAnchor = { x: px0, y: py0 };
    this.stickMean = { x: 0, y: 0 };
    this.walkScale = 1;                  // 行走速度按屏幕宽度换算（375 宽的手机为 1）；场景里设置
    // 链锤：被链子拴住的重锤
    // 链锤自然垂在支点下方：这是甩链锤的起手姿势，也是稳定平衡点
    this.core = { x: this.pivot.x, y: this.pivot.y + SWING.chainLen, vx: 0, vy: 0 };
    // 双锤：第二个锤头，拴在第一个锤头后面。拿到「双锤」之前是 null
    this.twin = false;
    this.core2 = null;
    this.core2Speed = 0;
    this.holding = false;
    this.events = [];
    this.shots = [];                      // 场上的僵尸
    this.coins = [];
    this.bolts = [];                      // 甩动时飞出的火星
    this.spawnTimer = 0;
    this.waveTimer = 0;
    this.stats = { kills: 0, bosses: 0, bossLeaks: 0, crits: 0, bounces: 0, maxCombo: 0, coins: 0, relics: 0, pickups: 0, damage: 0, shells: 0 };
    // demo：主页标题区里的展示对局。僵尸更密，也不会失败
    this.demo = !!o.demo;
    this.startWave(1);
  }

  // ---- 由强化、天赋、链锤被动推导出的数值 ----
  lv(id) { return this.relics[id] || 0; }
  hasBoss(id) { return this.bossRelics.indexOf(id) >= 0; }
  // 僵尸王强化可以叠层：第一层是牌面上写的效果，之后每层递减（见 SWING_BOSS_RELICS 的 max）
  bossCount(id) { let n = 0; for (const b of this.bossRelics) if (b === id) n++; return n; }
  // 第一层给足，之后每层只给一部分：n 层时的倍率 = 1 + 满额 + 递减 × (n − 1)
  stack(id, full, extra) { const n = this.bossCount(id); return n <= 0 ? 1 : 1 + full + extra * (n - 1); }
  get atk() {
    return SWING.damage * (1 + 0.15 * this.lv('sharp')) * (1 + (this.mods.atk || 0)) * (1 + 0.08 * (this.talents.sharp || 0))
      * this.stack('boss_power', 0.6, 0.35) * this.overload * (this.overdrive > 0 ? SWING.overdriveAtk : 1);
  }
  // 链条长度：只有每日词条能改。僵尸王强化里曾经有「链条加长」，实测对匀速画圈的打法是陷阱
  // （链子越长链锤越甩不快，伤害越低），已经换成只放大链锤
  get chainLen() { return SWING.chainLen * (this.mods.reach || 1); }
  // 第二个锤头的链长：同样跟着每日词条伸缩
  get chain2Len() { return SWING.chain2Len * (this.mods.reach || 1); }
  // 麒麟臂：手臂的拖拽更有力，链锤更容易被甩到高速（高速才有高伤害）。
  // 麒麟臂天赋每 3 级同样 +12%，两者相加后最多 3.6 倍
  get handBoost() {
    const k = this.lv('wind') + Math.floor((this.talents.bounce || 0) / 3);
    return Math.min(3.6, 1 + 0.12 * k + (this.stack('boss_swift', 0.4, 0.2) - 1));
  }
  get coreSize() {
    return SWING.coreSize * (1 + 0.14 * this.lv('giant')) * (1 + 0.06 * Math.floor((this.talents.balls || 0) / 3))
      * this.stack('boss_reach', 0.45, 0.2) * (this.mods.size || 1) * (this.overdrive > 0 ? SWING.overdriveSize : 1);
  }
  get critChance() { return Math.min(0.8, SWING.critChance + 0.06 * this.lv('scope') + (this.mods.crit || 0)); }
  get critMult() { return SWING.critMult + 0.30 * this.lv('heavy'); }
  get luck() { return 0.02 * (this.talents.luck || 0) + (this.mods.luck || 0); }
  get goldMult() { return 1 + 0.20 * this.lv('magnet') + 0.10 * (this.talents.gold || 0) + (this.mods.gold || 0) + 0.8 * this.bossCount('boss_magnet'); }
  // 爆炸波及半径：连锁强化、每日词条、暴走都会放大它
  get blastRadius() { return SWING.chainRadius * (1 + 0.25 * this.lv('chain') + (this.mods.chain || 0)) * (this.overdrive > 0 ? SWING.overdriveChain : 1); }
  // 暴走时慢速也能打爆僵尸
  get hitSpeed() { return this.overdrive > 0 ? SWING.minHitSpeed * 0.5 : SWING.minHitSpeed; }
  // 僵尸的基准速度：每日词条可以整体调快调慢（0.3 表示快 30%）
  get shotSpeedBase() { return SWING.shotSpeed * (1 + (this.mods.shotSpeed || 0)); }
  // 僵尸的生命倍率：每日词条用（0.2 表示多 20%）
  get shotHpBase() { return 1 + (this.mods.shotHp || 0); }
  // 强化全部拿满之后，多出来的升级折算成伤害：无尽模式里玩家还在成长
  get overload() { return 1 + SWING.overload * (this.overloads || 0); }

  // ---- 输入 ----
  // 手指按下或移动：记下手指想去的位置。支点会在下一帧朝它加速。
  setPivot(x, y) {
    this.holding = true;
    this.target.x = x; this.target.y = y;
    this.clampPoint(this.target, this.world ? SWING.guardRadius : 0);
  }
  // 手指在屏幕上的位置（相对视野左上角）：有镜头时先换算成世界坐标
  setPointer(sx, sy) { this.setPivot(this.view.left + sx, this.view.top + sy); }
  release() { this.holding = false; this.stick = null; }

  // 摇杆：dx、dy 是推杆相对底座的偏移（屏幕像素，推满时长度等于 stickRadius × walkScale）。
  // 推杆偏移是相对「转圈圆心」（stickAnchor）而言的。圆心只有往一边推着走时才会移动；
  // 按下、松手、升级后重新按下都不会改变它。
  // 以前每次按下都把圆心重置到脑子当时的位置：升级时游戏会松开手指，脑子停在圆上的随机一点，
  // 重新按下后圆心就往那边跳约 100 像素，几十次升级后漂到场地边缘（实测单局均值 11 波，不松手是 20 波）。
  setStick(dx, dy) {
    if (!this.holding || !this.stick) {
      this.stickMean.x = 0; this.stickMean.y = 0;      // 推杆朝向的滑动平均：它指向哪边，脑子就往哪边走
      this.stick = { x: 0, y: 0 };
    }
    this.holding = true;
    const r = SWING.stickRadius * this.walkScale || 1;
    let x = dx / r, y = dy / r;
    const len = Math.hypot(x, y);
    if (len > 1) { x /= len; y /= len; }
    this.stick.x = x; this.stick.y = y;
    this.placeStick();
  }
  // 推杆偏移 1 个屏幕像素，脑子在世界里要挪多少像素。
  // 直接按住时，手指在屏幕上挪 1 像素，镜头追上之后脑子正好停在手指下面：脑子在世界里挪的是 1 / (1 − 镜头跟随比例)。
  // 摇杆用同样的换算，两种操作的手感才一样。没有镜头（矩形场地）时就是 1:1。
  get stickGain() { return SWING.stickRadius * this.walkScale / (this.world ? 1 - this.world.k : 1); }
  // 脑子要去的位置 = 行走基准 + 推杆偏移
  placeStick() {
    const k = this.stickGain, st = this.stick, a = this.stickAnchor;
    this.target.x = a.x + st.x * k; this.target.y = a.y + st.y * k;
    this.clampPoint(this.target, this.world ? SWING.guardRadius : 0);
  }

  // ---- 场地 ----
  // 世界场地在角度 a 处的半径：椭圆，再叠两瓣起伏，边界就不是规整的圆或方框
  worldR(a) {
    const w = this.world;
    const c = Math.cos(a), s = Math.sin(a);
    const base = (w.wx * w.wy) / Math.sqrt((w.wy * c) * (w.wy * c) + (w.wx * s) * (w.wx * s));
    return base * (1 + w.wob2 * Math.sin(2 * a + w.ph2) + w.wob3 * Math.sin(3 * a + w.ph3));
  }

  // 世界场地在角度 a 处的朝外法线（边界有起伏，法线不是径向）
  worldNormal(a) {
    const e = 0.002;
    const dR = (this.worldR(a + e) - this.worldR(a - e)) / (2 * e);
    const R = this.worldR(a);
    const nx = R * Math.cos(a) + dR * Math.sin(a), ny = R * Math.sin(a) - dR * Math.cos(a);
    const len = Math.hypot(nx, ny) || 1;
    return { x: nx / len, y: ny / len };
  }

  // 把一个点拉回场地内（pad 是离边界至少多远）。被拉回来了就返回边界在那一处的朝外法线，否则返回 null
  clampPoint(p, pad) {
    if (!this.world) {
      const f = this.field;
      let n = null;
      if (p.x < f.left + pad) { p.x = f.left + pad; n = { x: -1, y: 0 }; }
      else if (p.x > f.right - pad) { p.x = f.right - pad; n = { x: 1, y: 0 }; }
      if (p.y < f.top + pad) { p.y = f.top + pad; if (!n) n = { x: 0, y: -1 }; }
      else if (p.y > f.bottom - pad) { p.y = f.bottom - pad; if (!n) n = { x: 0, y: 1 }; }
      return n;
    }
    const d = Math.hypot(p.x, p.y);
    const a = Math.atan2(p.y, p.x);
    const lim = Math.max(1, this.worldR(a) - pad);
    if (d <= lim) return null;
    p.x = Math.cos(a) * lim; p.y = Math.sin(a) * lim;
    return this.worldNormal(a);
  }

  // 链锤撞到场地边界：拉回场内并反弹，溅出火花。返回有没有撞到
  bounceCore(c, R) {
    const f = this.field, pad = 6;
    if (!this.world) {
      let hit = false;
      if (c.x - R < f.left + pad) { c.x = f.left + pad + R; c.vx = Math.abs(c.vx) * 0.7; this.events.push({ type: 'wall', x: f.left + pad, y: c.y }); hit = true; }
      else if (c.x + R > f.right - pad) { c.x = f.right - pad - R; c.vx = -Math.abs(c.vx) * 0.7; this.events.push({ type: 'wall', x: f.right - pad, y: c.y }); hit = true; }
      if (c.y - R < f.top + pad) { c.y = f.top + pad + R; c.vy = Math.abs(c.vy) * 0.7; this.events.push({ type: 'wall', x: c.x, y: f.top + pad }); hit = true; }
      else if (c.y + R > f.bottom - pad) { c.y = f.bottom - pad - R; c.vy = -Math.abs(c.vy) * 0.7; this.events.push({ type: 'wall', x: c.x, y: f.bottom - pad }); hit = true; }
      return hit;
    }
    const n = this.clampPoint(c, R + pad);
    if (!n) return false;
    const vn = c.vx * n.x + c.vy * n.y;
    if (vn > 0) { c.vx -= 1.7 * vn * n.x; c.vy -= 1.7 * vn * n.y; }
    this.events.push({ type: 'wall', x: c.x + n.x * R, y: c.y + n.y * R });
    return true;
  }

  // 僵尸离场地太远：矩形场地看四条边；世界场地看离脑子多远（僵尸从屏幕外走进来，离脑子最远也不到 900）
  tooFar(s) {
    if (!this.world) {
      const f = this.field, m = 160;
      return s.x < f.left - m || s.x > f.right + m || s.y < f.top - m || s.y > f.bottom + m;
    }
    const dx = s.x - this.pivot.x, dy = s.y - this.pivot.y;
    return dx * dx + dy * dy > SWING.farLimit * SWING.farLimit;
  }

  // 金币落到多低就收进袋里：矩形场地是场地底边，世界场地是视野底边
  floorY() { return this.world ? this.view.bottom : this.field.bottom; }

  // 镜头：只跟脑子的低通位置走一部分。手指在屏幕上相对中心偏多少，脑子就停在世界里离中心多远的地方；
  // 抡锤时镜头不动（画面是稳的），把手指的圆心往哪边挪，镜头就往哪边滑
  updateCamera(dt) {
    if (!this.world) return;
    const p = this.pivot, lp = this.camLP, f = this.field;
    const a = 1 - Math.exp(-dt / SWING.camLag);
    lp.x += (p.x - lp.x) * a; lp.y += (p.y - lp.y) * a;
    let cx = lp.x * this.world.k, cy = lp.y * this.world.k;
    // 硬约束：不管镜头多滞后，脑子都要留在屏幕里
    const hw = (f.right - f.left) / 2, hh = (f.bottom - f.top) / 2;
    const lx = Math.max(40, hw - SWING.camMargin), ly = Math.max(60, hh - SWING.camMargin * 1.5);
    if (p.x - cx > lx) cx = p.x - lx; else if (p.x - cx < -lx) cx = p.x + lx;
    if (p.y - cy > ly) cy = p.y - ly; else if (p.y - cy < -ly) cy = p.y + ly;
    this.cam.x = cx; this.cam.y = cy;
    const v = this.view;
    v.left = cx - hw; v.right = cx + hw; v.top = cy - hh; v.bottom = cy + hh;
  }

  // 屏幕尺寸变了（网页版里窗口大小、手机地址栏收起都会变）：field 只用来说明屏幕有多大，
  // 视野每帧由镜头重新算出，所以这里只改四个数，脑子和链锤的世界坐标不动
  resize(field) {
    const f = this.field, n = field || {};
    for (const k of ['left', 'right', 'top', 'bottom']) if (Number.isFinite(n[k])) f[k] = n[k];
  }

  // 拿到「双锤」：第二个锤头出现在第一个锤头下方，初始速度跟着第一个锤头
  addTwin() {
    this.twin = true;
    const c = this.core, f = this.field, R = this.coreSize;
    this.core2 = {
      x: c.x,
      y: Math.min(f.bottom - 6 - R, c.y + this.chain2Len),
      vx: c.vx * 0.5, vy: c.vy * 0.5,
    };
    this.core2Speed = 0;
    this.events.push({ type: 'twin' });
  }

  // 升级列表里现在会不会出现「双锤」
  twinOffered() { return !this.twin && this.level >= SWING.twinLevel; }

  // ---- 波次 ----
  startWave(n) {
    this.wave = n;
    this.waveTimer = 0;
    this.spawnTimer = 0.2;
    // 前 10 波平缓加压，最后 5 波明显变密：通关要靠真本事
    const late = Math.max(0, n - 10);
    const beyond = Math.max(0, n - SWING.waves);          // 无尽模式：通关之后又打了几波
    // 无尽模式每波只多几颗：加压靠僵尸更硬、更快、铁锅更厚，而不是把一局拖得越来越长
    this.toSpawn = Math.round((SWING.perWave + n * SWING.perWaveGrow + Math.min(late, 5) * Math.min(late, 5) * SWING.perWaveLate + beyond * SWING.perWaveEndless) * (this.mods.count || 1));
    this.spawnGap = Math.max(SWING.minSpawnGap, SWING.spawnGap * Math.pow(0.93, n - 1) * Math.pow(0.9, late) * Math.pow(1 - SWING.endlessSpeed, beyond));
    // 每一波里铁锅僵尸的名额：最多占一半，僵尸王波少一些
    this.armorBudget = n < SWING.armorWave ? 0 : Math.floor(this.toSpawn * Math.min(SWING.armorShareMax, 0.1 + n * 0.04));
    // 钱袋僵尸：这一波放到一半左右时出现一颗；前两波没有
    this.goldAt = n >= SWING.goldWave ? Math.floor(this.toSpawn * 0.5) : -1;
    // 这一波的僵尸王有没有被打掉：决定波次结束时有没有僵尸王强化
    this.bossDown = false;
    this.state = 'aim';
    this.events.push({ type: 'wave', wave: n });
    if (n % 5 === 0) this.events.push({ type: 'bossWave', name: '僵尸王' });
    // 展示对局：僵尸密集一些，画面上才一直有东西可打
    if (this.demo) { this.toSpawn = 40; this.spawnGap = 0.22; this.armorBudget = 8; this.goldAt = 14; }
  }

  // 僵尸出现的位置：沿角度 a 从支点射出去，落在「场地向外扩 m 像素」的矩形边上。
  // 早期版本是「以支点为圆心、固定半径的圆」上取点。场地比那个圆小得多：实测支点在中心时
  // 只有 62% 的僵尸能活下来，靠边时只有 42%，其余一出生就被「飞出场地太远」的规则清掉——
  // 僵尸王经常因此直接消失。现在每颗僵尸都从场外不远处出现，一个都不会被白白清掉。
  spawnPoint(a, m) {
    const f = this.view, p = this.pivot;
    const dx = Math.cos(a), dy = Math.sin(a);
    let t = Infinity;
    if (dx > 1e-6) t = Math.min(t, (f.right + m - p.x) / dx);
    else if (dx < -1e-6) t = Math.min(t, (f.left - m - p.x) / dx);
    if (dy > 1e-6) t = Math.min(t, (f.bottom + m - p.y) / dy);
    else if (dy < -1e-6) t = Math.min(t, (f.top - m - p.y) / dy);
    if (!Number.isFinite(t) || t < 0) t = 0;
    return { x: p.x + dx * t, y: p.y + dy * t, dist: t };
  }

  // 随机挑一个出现位置。离支点太近的位置（支点贴着场地边、角度又朝外）会让僵尸一出生就贴脸，
  // 所以太近时换一个角度重挑；实在挑不到，就朝场地中心的方向出现。
  pickSpawn(m, minDist) {
    const f = this.view, p = this.pivot;
    for (let i = 0; i < 8; i++) {
      const a = this.rng.range(0, Math.PI * 2);
      const pt = this.spawnPoint(a, m);
      if (pt.dist >= minDist) return pt;
    }
    return this.spawnPoint(Math.atan2((f.top + f.bottom) / 2 - p.y, (f.left + f.right) / 2 - p.x), m);
  }

  // 僵尸王的出现位置：场地外沿上离支点最远的方向。它飞得慢，要给玩家足够的时间把它打掉
  farSpawn(m) {
    const f = this.view, p = this.pivot;
    const mid = Math.atan2((f.top + f.bottom) / 2 - p.y, (f.left + f.right) / 2 - p.x);
    let best = null;
    for (let i = 0; i < 24; i++) {
      const pt = this.spawnPoint(mid + (i / 24) * Math.PI * 2, m);
      if (!best || pt.dist > best.dist) best = pt;
    }
    // 稍微偏一点，不是每次都从同一个角落出来
    return this.spawnPoint(Math.atan2(best.y - p.y, best.x - p.x) + this.rng.range(-0.25, 0.25), m);
  }

  // 生成一颗僵尸。forceKind 省略时按波次随机决定种类（普通 / 分裂 / 冲刺）。
  spawnShot(forceKind) {
    const f = this.field;
    // 僵尸王：每 5 波的最后一只。它永远不会带铁锅
    const boss = this.wave % 5 === 0 && this.toSpawn === 0;
    // 从场外出现，朝支点飞过来。目标会自己送上门，玩家只需要挥出去扫。
    // 展示对局的场地很小：僵尸从紧贴场地边缘的一圈出现
    const pt = boss && !this.demo ? this.farSpawn(SWING.spawnMargin) : this.pickSpawn(this.demo ? 14 : SWING.spawnMargin, this.demo ? 0 : SWING.spawnMinDist);
    const x = pt.x, y = pt.y;
    const aim = Math.atan2(this.pivot.y - y, this.pivot.x - x) + this.rng.range(-0.12, 0.12);
    const roll = this.rng.next();
    const hue = this.rng.int(0, 359);
    // 种类：普通 / 分裂 / 冲刺。展示对局里只有普通僵尸，首页的小画面才不会被新东西抢戏
    let kind = forceKind || 'basic';
    if (!forceKind && !boss && !this.demo) {
      const splitShare = this.wave >= SWING.splitWave ? Math.min(SWING.splitShareMax, SWING.splitShare + (this.wave - SWING.splitWave) * 0.02) : 0;
      const dashShare = this.wave >= SWING.dashWave ? Math.min(SWING.dashShareMax, SWING.dashShare + (this.wave - SWING.dashWave) * 0.02) : 0;
      if (roll < splitShare) kind = 'split';
      else if (roll < splitShare + dashShare) kind = 'dash';
    }
    // 铁锅僵尸：外面包着几层钢板，必须撞碎壳才能打爆本体。只有普通僵尸会带铁锅
    const armored = !boss && kind === 'basic' && this.wave >= SWING.armorWave && this.armorBudget > 0;
    if (armored) this.armorBudget--;
    const beyond = Math.max(0, this.wave - SWING.waves);
    const sp = this.shotSpeedBase * (1 + 0.025 * (this.wave - 1)) * Math.pow(1 + SWING.endlessSpeed, beyond) * (boss ? SWING.bossSpeed : 1);
    const hp = waveHpMult(this.wave) * (1 + SWING.endlessHp * beyond) * this.shotHpBase
      * (boss ? SWING.bossHp : SWING.shotHp) * (armored ? SWING.armorHp : 1)
      * (kind === 'split' ? SWING.splitHp : 1) * (kind === 'dash' ? SWING.dashHp : 1);
    const r = (boss ? SWING.bossSize : SWING.shotSize) * this.rng.range(0.85, 1.15) * (kind === 'split' ? 1.25 : kind === 'dash' ? 0.9 : 1);
    this.shots.push({
      id: this.rng.int(1, 1e9), x, y, vx: Math.cos(aim) * sp, vy: Math.sin(aim) * sp, hp, maxHp: hp,
      r, boss, dead: false, kind,
      // 寄生僵尸固定是紫色、狂奔僵尸固定是橙红色：靠颜色和造型一眼分得出来
      hue: kind === 'split' ? 285 : kind === 'dash' ? 12 : hue, hitFlash: 0, chain: 0, born: this.time,
      // 每颗僵尸自己的基准速度：僵尸王比普通僵尸慢，不能被「不低于基准速度」的规则抬回去
      baseSpeed: sp,
      // 僵尸王匀速飞行：不加速
      noAccel: boss,
      // 铁锅层数：通关前都是一层（要撞两次才能打爆），通关之后每 5 波加一层，最多三层。
      // 两层以上的壳很硬：实测两层壳出现在哪一波，匀速画圈的打法就停在哪一波，
      // 所以把它放在无尽模式里当加压手段，不挡在通关之前
      shell: armored ? (this.wave <= SWING.waves ? 1 : Math.min(SWING.shellMax, 2 + Math.floor((this.wave - SWING.waves - 1) / 5))) : 0,
      // 狂奔僵尸的状态：approach 追踪 → windup 蓄力 → dash 冲刺
      phase: 'approach', timer: 0, dashCd: 0, aim: aim,
      // 僵尸王的召唤计时
      summon: SWING.bossSummonGap * 0.7,
    });
    this.shots[this.shots.length - 1].maxShell = this.shots[this.shots.length - 1].shell;
    if (armored) this.events.push({ type: 'spawn', x, y, boss: false, armored: true });
  }

  // 钱袋僵尸：从视野的一条边外飞进来，横穿场地，从另一边飞出去。
  // 不会伤人，打中就掉一大把金币；飞出场地就消散。
  spawnGold() {
    const f = this.view;
    const horizontal = this.rng.next() < 0.5;
    const fromStart = this.rng.next() < 0.5;
    const m = 30;
    const drift = this.rng.range(-14, 14);
    let x, y, vx, vy;
    if (horizontal) {
      y = this.rng.range(f.top + m, f.bottom - m);
      x = fromStart ? f.left - 40 : f.right + 40;
      vx = (fromStart ? 1 : -1) * SWING.goldSpeed; vy = drift;
    } else {
      x = this.rng.range(f.left + m, f.right - m);
      y = fromStart ? f.top - 40 : f.bottom + 40;
      vx = drift; vy = (fromStart ? 1 : -1) * SWING.goldSpeed;
    }
    this.shots.push({
      id: this.rng.int(1, 1e9), x, y, vx, vy, hp: 1, maxHp: 1, r: SWING.goldSize, boss: false, dead: false,
      kind: 'gold', hue: 45, hitFlash: 0, chain: 0, born: this.time, baseSpeed: SWING.goldSpeed, shell: 0, maxShell: 0,
      phase: 'approach', timer: 0, dashCd: 0, aim: 0, summon: 0,
    });
    this.events.push({ type: 'goldSpawn', x, y });
  }

  // 寄生僵尸被打爆后裂成的小僵尸：背离支点飞出去，再像普通僵尸一样绕回来
  spawnShards(s) {
    const base = Math.atan2(s.y - this.pivot.y, s.x - this.pivot.x);
    const sp = this.shotSpeedBase * SWING.shardSpeed;
    const beyond = Math.max(0, this.wave - SWING.waves);
    const hp = waveHpMult(this.wave) * (1 + SWING.endlessHp * beyond) * this.shotHpBase * SWING.shotHp * SWING.shardHp;
    for (let i = 0; i < SWING.splitCount; i++) {
      const a = base + (i % 2 === 0 ? -1 : 1) * (0.6 + 0.3 * Math.floor(i / 2));
      this.shots.push({
        id: this.rng.int(1, 1e9), x: s.x + Math.cos(a) * s.r * 0.5, y: s.y + Math.sin(a) * s.r * 0.5,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, hp, maxHp: hp, r: SWING.shotSize * 0.62, boss: false, dead: false,
        kind: 'shard', hue: s.hue, hitFlash: 0, chain: 0, born: this.time, baseSpeed: this.shotSpeedBase, shell: 0, maxShell: 0,
        phase: 'approach', timer: 0, dashCd: 0, aim: a, summon: 0,
        // 刚裂出来的这一小段时间里：链锤打不到它、爆炸波及不到它、它也伤不了人。
        // 否则在支点身边打爆寄生僵尸，小僵尸会在同一帧里直接撞上支点
        fresh: SWING.freshTime,
      });
    }
    this.events.push({ type: 'split', x: s.x, y: s.y });
  }

  // 僵尸王在身边放出几只小僵尸。小僵尸不会再次召唤，场上同时最多 bossMinionMax 只
  summonMinions(boss) {
    let alive = 0;
    for (const o of this.shots) if (o.minion && !o.dead) alive++;
    const n = Math.min(SWING.bossMinions, SWING.bossMinionMax - alive);
    if (n <= 0) return;
    const sp = this.shotSpeedBase * 1.1;
    const hp = waveHpMult(this.wave) * this.shotHpBase * SWING.shotHp * SWING.minionHp;
    for (let i = 0; i < n; i++) {
      const a = this.rng.range(0, Math.PI * 2);
      this.shots.push({
        id: this.rng.int(1, 1e9), x: boss.x + Math.cos(a) * boss.r, y: boss.y + Math.sin(a) * boss.r,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, hp, maxHp: hp, r: SWING.shotSize * 0.7, boss: false, dead: false,
        kind: 'basic', minion: true, hue: this.rng.int(0, 359), hitFlash: 0, chain: 0, born: this.time, baseSpeed: this.shotSpeedBase,
        shell: 0, maxShell: 0, phase: 'approach', timer: 0, dashCd: 0, aim: a, summon: 0,
        // 刚从僵尸王身上出来的一瞬间不伤人、也不吃爆炸
        fresh: SWING.freshTime,
      });
    }
    this.events.push({ type: 'summon', x: boss.x, y: boss.y, n });
  }

  // 普通僵尸：朝支点飞，并缓慢转向。狂奔僵尸靠近支点后会停下来蓄力
  moveHoming(s, dt, canDash) {
    // 没有这一步的话，玩家把支点挪开之后，僵尸会从原来的位置擦过去继续往前飞，再也碰不到任何东西，整局就卡在这一波。
    // 硬保险：僵尸在场上待得太久，就直线冲向支点，保证每一颗都一定会了结
    const late = this.time - (s.born || 0) > SWING.shotLifetime;
    const sp = Math.hypot(s.vx, s.vy) || 1;
    const want = Math.atan2(this.pivot.y - s.y, this.pivot.x - s.x);
    let cur = Math.atan2(s.vy, s.vx);
    if (late || sp < 1) cur = want;
    let diff = want - cur;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const turn = late ? 0 : clamp(diff, -1, 1) * SWING.shotTurn * dt;
    const ns = Math.max(sp, s.baseSpeed || this.shotSpeedBase) * (1 + (s.noAccel ? 0 : SWING.shotAccel * dt));
    s.vx = Math.cos(cur + turn) * ns; s.vy = Math.sin(cur + turn) * ns;
    s.x += s.vx * dt; s.y += s.vy * dt;
    if (canDash && !late) {
      s.dashCd = (s.dashCd || 0) - dt;
      if (s.dashCd <= 0 && Math.hypot(this.pivot.x - s.x, this.pivot.y - s.y) < SWING.dashRange) {
        s.phase = 'windup';
        s.timer = SWING.dashWindup;
        s.vx = 0; s.vy = 0;
        s.aim = want;
        this.events.push({ type: 'dashWarn', x: s.x, y: s.y });
      }
    }
  }

  // 狂奔僵尸的蓄力与冲刺：蓄力时停在原地瞄准，冲刺时沿直线飞、不转向
  moveDash(s, dt) {
    s.timer -= dt;
    if (s.phase === 'windup') {
      s.vx = 0; s.vy = 0;
      s.aim = Math.atan2(this.pivot.y - s.y, this.pivot.x - s.x);
      if (s.timer <= 0) {
        s.phase = 'dash';
        s.timer = SWING.dashTime;
        const sp = this.shotSpeedBase * SWING.dashSpeed;
        s.vx = Math.cos(s.aim) * sp; s.vy = Math.sin(s.aim) * sp;
        this.events.push({ type: 'dash', x: s.x, y: s.y });
      }
      return;
    }
    s.x += s.vx * dt; s.y += s.vy * dt;
    if (s.timer <= 0) {
      // 冲完了：回到普通追踪，速度降回正常水平
      s.phase = 'approach';
      s.dashCd = SWING.dashCooldown;
      const sp = (s.baseSpeed || this.shotSpeedBase) * 1.3;
      s.vx = Math.cos(s.aim) * sp; s.vy = Math.sin(s.aim) * sp;
    }
  }

  // 钱袋僵尸：不追支点，沿直线横穿场地。场上没有别的僵尸时加速离开，不让玩家干等
  moveGold(s, dt) {
    let k = 1;
    if (this.toSpawn <= 0) {
      k = 6;
      for (const o of this.shots) if (!o.dead && o.kind !== 'gold') { k = 1; break; }
    }
    s.x += s.vx * k * dt; s.y += s.vy * k * dt;
  }

  // 暴走槽攒满：进入暴走
  startOverdrive() {
    this.charge = 0;
    this.overdrive = SWING.overdriveTime;
    this.overdrives++;
    this.events.push({ type: 'overdrive' });
  }

  // 全垒打（僵尸王强化）：每 25 连击一次的冲击波，震碎全场铁锅并重创所有僵尸
  nova(x, y) {
    this.events.push({ type: 'nova', x, y });
    for (const o of this.shots) {
      if (o.dead || o.fresh > 0) continue;
      if (o.shell > 0) {
        this.stats.shells += o.shell;
        this.events.push({ type: 'crack', x: o.x, y: o.y, left: 0, n: o.shell, byChain: true });
        o.shell = 0;
        continue;
      }
      o.hp -= this.atk * SWING.chainDamage * SWING.novaDamage;
      if (o.hp <= 0) this.explode(o, SWING.chainDepth, true);
    }
  }

  // 僵尸王强化：把还没拿满的洗一遍，取前两项
  rollBossChoices() {
    const avail = SWING_BOSS_RELICS.filter(r => this.bossCount(r.id) < (r.max || 1));
    this.rng.shuffle(avail);
    return avail.slice(0, 2).map(r => r.id);
  }

  update(dt) {
    // 升级选择、僵尸王选择期间整个战场暂停
    if (this.state !== 'aim') return;
    this.time += dt;
    if (this.grace > 0) this.grace -= dt;
    if (this.shield > 0) this.shield -= dt;
    if (this.overdrive > 0) {
      this.overdrive -= dt;
      if (this.overdrive <= 0) { this.overdrive = 0; this.events.push({ type: 'overdriveEnd' }); }
    }
    // 连击有时间窗口，超时清零
    if (this.comboTimer > 0) { this.comboTimer -= dt; if (this.comboTimer <= 0) this.combo = 0; }
    this.updateCamera(dt);
    this.updatePivot(dt);
    this.updateCore(dt);
    // 本波僵尸还没放完
    if (this.toSpawn > 0) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) { this.spawnTimer += this.spawnGap; this.toSpawn--; this.spawnShot(); }
    }
    // 钱袋僵尸：这一波放到一半时出现一颗
    if (this.goldAt >= 0 && this.toSpawn <= this.goldAt) { this.goldAt = -1; this.spawnGold(); }
    for (const s of this.shots) {
      if (s.dead) continue;
      if (s.hitFlash > 0) s.hitFlash -= dt;
      if (s.hitCd > 0) s.hitCd -= dt;
      if (s.fresh > 0) s.fresh -= dt;
      const kind = s.kind || 'basic';
      if (kind === 'gold') this.moveGold(s, dt);
      else if (s.phase === 'windup' || s.phase === 'dash') this.moveDash(s, dt);
      else this.moveHoming(s, dt, kind === 'dash');
      // 飞出场地太远就消散，绝不让任何僵尸永远留在场上
      if (this.tooFar(s)) s.dead = true;
    }
    // 僵尸王：每过几秒在身边放出几只小僵尸（放在移动之后，新出现的小僵尸下一帧再移动）
    if (!this.demo) {
      for (const s of this.shots) {
        if (s.dead || !s.boss) continue;
        s.summon -= dt;
        if (s.summon <= 0) { s.summon = SWING.bossSummonGap; this.summonMinions(s); }
      }
    }
    this.collide();
    // 僵尸冲到支点身边还没被打掉，就算被击中：扣一点生命
    for (const s of this.shots) {
      if (s.dead) continue;
      // 钱袋僵尸不伤人；刚裂出来的小僵尸和刚被召唤出来的小僵尸有一小段保护期
      if (s.kind === 'gold' || s.fresh > 0) continue;
      const dx = s.x - this.pivot.x, dy = s.y - this.pivot.y;
      const rr = s.r + SWING.guardRadius;
      if (dx * dx + dy * dy < rr * rr) {
        s.dead = true;
        // 开局保护或刚被击中过：僵尸被弹开，但不扣生命
        // 展示对局永远不会失败：漏掉的僵尸只是被弹开
        if (this.grace > 0 || this.shield > 0 || this.demo) { this.events.push({ type: 'deflect', x: s.x, y: s.y }); continue; }
        if (s.boss) { this.stats.bossLeaks++; this.events.push({ type: 'bossLeak', x: s.x, y: s.y }); }
        this.breach(s);
      }
    }
    this.shots = this.shots.filter(s => !s.dead);
    // 金币落到底部就收进袋里
    for (const c of this.coins) {
      c.vy += 900 * dt; c.x += c.vx * dt; c.y += c.vy * dt;
      if (c.y >= this.floorY() - 20 && !c.done) { c.done = true; this.collect(c.value); }
    }
    this.coins = this.coins.filter(c => !c.done);
    this.bolts = this.bolts.filter(b => (b.life -= dt) > 0);
    // 本波清空了
    if (this.toSpawn <= 0 && this.shots.length === 0 && this.state === 'aim') this.endWave();
  }

  updatePivot(dt) {
    // 摇杆：推杆超过死区时，脑子的「行走基准」沿推的方向持续前进，推得越远走得越快。
    // 走路的是基准而不是手指目标点：手指目标点始终相对基准，所以边走边抡不会越抡越偏。
    if (this.holding && this.stick) {
      const sx = this.stick.x, sy = this.stick.y;
      const len = Math.hypot(sx, sy);
      if (len > SWING.stickDead) {
        const k = Math.min(1, (len - SWING.stickDead) / (1 - SWING.stickDead)) / len;
        const a = this.stickAnchor;
        // 推杆朝向推出去的平均方向走：一直往一边推，平均方向就是那一边，脑子持续前进；
        // 在摇杆上转圈时推杆朝向一直在变，平均方向远小于推杆本身，脑子只在原地绕一个小圈。
        // 这个平均方向是缓变的（约 0.25 秒），所以从「转圈」变成「往一边推」很快，从「往一边推」变回「转圈」会先滑行一小段。
        const m = this.stickMean;
        const ease = 1 - Math.exp(-dt / 0.25);
        m.x += (sx - m.x) * ease; m.y += (sy - m.y) * ease;
        // 平均方向超过 stickDrift 的一半才算在走：纯转圈时平均方向只有推杆的 2~3 成，达不到
        const ml = Math.hypot(m.x, m.y);
        if (ml > SWING.stickDrift / 100) {
          const step = SWING.stickWalk * this.walkScale * dt * Math.min(1, (ml - SWING.stickDrift / 100) / (1 - SWING.stickDrift / 100));
          a.x += m.x / ml * step; a.y += m.y / ml * step;
          this.clampPoint(a, this.world ? SWING.guardRadius : 0);
          this.placeStick();
        }
      }
    }
    // 支点像被一根硬弹簧拉着追手指：加速度正比于差距，再用阻尼收敛。
    // 这样手指突然一甩，支点会先冲过头再弹回来，把动量传给链锤。
    const p = this.pivot, t = this.target;
    p.vx += (t.x - p.x) * SWING.pivotSpring * dt;
    p.vy += (t.y - p.y) * SWING.pivotSpring * dt;
    const damp = Math.pow(SWING.pivotDamp, dt * 60);
    p.vx *= damp; p.vy *= damp;
    // 支点追手指有速度上限。手指甩得比它快时支点追不上，链条才会绷直，链锤才会被甩出去。
    // 没有这个上限的话，支点会跟着手指原地打转，链锤只是挂在下面跟着走，永远打不到东西。
    const pv = Math.hypot(p.vx, p.vy);
    if (pv > SWING.pivotMaxSpeed) { p.vx *= SWING.pivotMaxSpeed / pv; p.vy *= SWING.pivotMaxSpeed / pv; }
    p.x += p.vx * dt; p.y += p.vy * dt;
    // 世界场地：脑子不会滑出边界；贴边时去掉向外的速度
    if (this.world) {
      const n = this.clampPoint(p, SWING.guardRadius + 4);
      if (n) {
        const vn = p.vx * n.x + p.vy * n.y;
        if (vn > 0) { p.vx -= vn * n.x; p.vy -= vn * n.y; }
      }
    }
    // 按住时，手臂的拖拽力直接作用在链锤上：这是「抡」的发力来源。
    // 「手臂发力」类强化（麒麟臂天赋、麒麟臂强化）加的是这股力，而不是让支点追得更快：
    // 支点追得太快就永远落后于手指，铁链反而绷不直（实测会让成绩越点越差）
    if (this.holding) {
      const power = SWING.handPower * this.handBoost * (1 + (this.mods.hand || 0));
      this.core.vx += p.vx * power * dt;
      this.core.vy += p.vy * power * dt;
      // 第二个锤头也吃一部分拖拽力，不然它只是被动地挂在后面，甩不起来
      if (this.core2) {
        this.core2.vx += p.vx * power * SWING.twinHand * dt;
        this.core2.vy += p.vy * power * SWING.twinHand * dt;
      }
    }
  }

  // 链锤：被链子拴在支点上。链子只能拉、不能推，所以链锤可以自由飘动，直到链子绷直。
  updateCore(dt) {
    const c = this.core;
    const p = this.pivot;
    const len = this.chainLen;
    // 记下这一帧开始时的位置：高速挥击时链锤一帧能飞出几十像素，
    // 只看它当前的位置会直接穿过僵尸，所以碰撞要按它扫过的整条线段来算
    c.px = c.x; c.py = c.y;
    c.vy += SWING.gravity * dt * 0.35;
    c.vx *= Math.pow(SWING.airDrag, dt * 60);
    c.vy *= Math.pow(SWING.airDrag, dt * 60);
    c.x += c.vx * dt; c.y += c.vy * dt;
    let dx = c.x - p.x, dy = c.y - p.y;
    let d = Math.hypot(dx, dy);
    if (d > len) {
      // 链子绷直：把链锤拉回链长处，并去掉沿链子方向向外的速度
      const nx = dx / d, ny = dy / d;
      c.x = p.x + nx * len; c.y = p.y + ny * len;
      // 链锤相对支点的速度才是链子关心的：支点自己移动不应该被当成链锤外飞
      const rvx = c.vx - p.vx, rvy = c.vy - p.vy;
      const radial = rvx * nx + rvy * ny;
      if (radial > 0) {
        // 绷直的绳子会反弹：把向外的分量反过来，留一点弹性
        const bounce = radial * SWING.chainBounce;
        c.vx -= (radial + bounce) * nx;
        c.vy -= (radial + bounce) * ny;
      }
    }
    // 场地边界：链锤撞到边缘就弹回来，并溅出火花，不让它飞出场外
    this.bounceCore(c, this.coreSize);
    // 甩得越快，链锤越烫：速度决定伤害
    const sp = Math.hypot(c.vx, c.vy);
    this.coreSpeed = sp;
    // 高速时甩出火星
    if (sp > SWING.sparkSpeed && this.rng.chance(dt * 30)) {
      this.bolts.push({ x: c.x, y: c.y, vx: -c.vx * 0.15 + this.rng.range(-60, 60), vy: -c.vy * 0.15 + this.rng.range(-60, 60), life: 0.3, maxLife: 0.3 });
    }
    if (this.core2) this.updateCore2(dt);
  }

  // 第二个锤头：拴在第一个锤头上的一节短链。规则和第一个锤头一样，只是支点换成了第一个锤头
  updateCore2(dt) {
    const h = this.core2;
    const c = this.core;
    const len = this.chain2Len;
    h.px = h.x; h.py = h.y;
    h.vy += SWING.gravity * dt * 0.35;
    h.vx *= Math.pow(SWING.airDrag, dt * 60);
    h.vy *= Math.pow(SWING.airDrag, dt * 60);
    h.x += h.vx * dt; h.y += h.vy * dt;
    const dx = h.x - c.x, dy = h.y - c.y;
    const d = Math.hypot(dx, dy);
    if (d > len) {
      const nx = dx / d, ny = dy / d;
      h.x = c.x + nx * len; h.y = c.y + ny * len;
      const rvx = h.vx - c.vx, rvy = h.vy - c.vy;
      const radial = rvx * nx + rvy * ny;
      if (radial > 0) {
        const bounce = radial * SWING.chainBounce;
        h.vx -= (radial + bounce) * nx;
        h.vy -= (radial + bounce) * ny;
      }
    }
    // 场地边界：和第一个锤头一样，撞到边缘弹回来
    this.bounceCore(h, this.coreSize);
    this.core2Speed = Math.hypot(h.vx, h.vy);
  }

  collide() {
    this.collideHead(this.core, this.coreSpeed || 0, 1);
    if (this.core2) this.collideHead(this.core2, this.core2Speed || 0, SWING.twinDamage);
  }

  // 一个锤头对场上僵尸的碰撞。sp 是它这一帧的速度，mul 是它的伤害系数（第二个锤头低一些）
  collideHead(c, sp, mul) {
    // 只有甩得够快才能打爆僵尸。慢吞吞地挪动链锤不算攻击。暴走时门槛减半
    if (sp < this.hitSpeed) return;
    const R = this.coreSize;
    let hitThisFrame = 0;
    // 链锤这一帧扫过的线段
    const ax = c.px == null ? c.x : c.px, ay = c.py == null ? c.y : c.py;
    const bx = c.x, by = c.y;
    const abx = bx - ax, aby = by - ay;
    const ab2 = abx * abx + aby * aby;
    for (const s of this.shots) {
      if (s.dead) continue;
      // 刚裂出来的小僵尸和刚被召唤出来的小僵尸有一小段保护期
      if (s.fresh > 0) continue;
      // 僵尸中心到这条线段的最近距离
      let t = ab2 > 0 ? ((s.x - ax) * abx + (s.y - ay) * aby) / ab2 : 0;
      t = clamp(t, 0, 1);
      const qx = ax + abx * t, qy = ay + aby * t;
      const dx = s.x - qx, dy = s.y - qy;
      const rr = R + s.r;
      if (dx * dx + dy * dy > rr * rr) continue;
      // 速度越快伤害越高
      // 甩得越快伤害越高：最低 0.4 倍，最高 powerMax 倍
      const power = clamp(sp / SWING.launchRef, 0.4, SWING.powerMax);
      const crit = this.rng.next() < this.critChance;
      // 还有铁锅时，这一击全部用来击碎铁锅，不伤本体。
      // 每次撞击只算一次：链锤压在僵尸上连续划过好几帧，也只碎一层
      if (s.shell > 0) {
        if (s.hitCd > 0) continue;
        s.hitCd = SWING.hitGap;
        const n = Math.min(s.shell, 1 + this.lv('break') + (crit ? SWING.pierceCrit : 0));
        s.shell -= n;
        s.hitFlash = 0.12;
        this.stats.shells += n;
        this.events.push({ type: 'crack', x: s.x, y: s.y, left: s.shell, n, crit });
        hitThisFrame++;
        continue;
      }
      let dmg = this.atk * power * mul * (crit ? this.critMult : 1);
      s.hp -= dmg;
      s.hitFlash = 0.12;
      this.stats.damage += dmg;
      if (crit) this.stats.crits++;
      this.events.push({ type: 'hit', x: s.x, y: s.y, dmg, crit });
      if (s.hp <= 0) this.explode(s, 0);
      hitThisFrame++;
    }
    if (hitThisFrame) {
      this.stats.bounces += hitThisFrame;
      this.events.push({ type: 'smash', x: c.x, y: c.y, count: hitThisFrame });
    }
  }

  // 引爆一颗僵尸。depth 用来限制连锁的层数；quiet 表示这次引爆不再触发全垒打（全垒打自己引爆的僵尸）
  explode(s, depth, quiet) {
    if (s.dead) return;
    s.dead = true;
    const kind = s.kind || 'basic';
    this.stats.kills++;
    if (s.boss) { this.stats.bosses++; this.bossDown = true; this.events.push({ type: 'bossKill', x: s.x, y: s.y }); }
    else this.events.push({ type: 'kill', x: s.x, y: s.y, hue: s.hue, kind });
    // 连击：短时间内的连续引爆会叠加
    this.combo++;
    this.comboTimer = SWING.comboWindow;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;
    if (this.combo > this.stats.maxCombo) this.stats.maxCombo = this.combo;
    // 小僵尸不给经验：否则寄生僵尸会变成刷经验的机器
    this.xp += s.boss ? 12 : kind === 'gold' ? SWING.goldXp : kind === 'shard' ? 0 : 1;
    while (this.xp >= xpNeed(this.level)) { this.xp -= xpNeed(this.level); this.level++; this.pending++; }
    // 经验一满就暂停对局，让玩家马上挑强化。时间不再流逝，僵尸也停在原地
    if (this.pending > 0) this.openLevelUp();
    // 暴走槽：连击越高攒得越快；暴走期间不再攒
    if (this.overdrive <= 0 && kind !== 'shard') {
      this.charge += SWING.chargeKill + Math.min(this.combo, 25) * SWING.chargeCombo;
      if (this.charge >= 100) this.startOverdrive();
    }
    // 寄生僵尸：裂成两只小僵尸
    if (kind === 'split') this.spawnShards(s);
    // 连锁：爆炸波及附近的僵尸
    const chainR = this.blastRadius * (s.boss ? 1.8 : 1);
    if (depth < SWING.chainDepth) {
      for (const o of this.shots) {
        if (o.dead) continue;
        if (o.fresh > 0) continue;
        const d = Math.hypot(o.x - s.x, o.y - s.y);
        if (d < chainR + o.r) {
          // 爆炸会震掉铁锅僵尸的全部铁锅（打不到本体）：
          // 所以「先打爆它旁边那一颗」就是破壳的办法，砸锅不是唯一出路
          if (o.shell > 0) {
            this.stats.shells += o.shell;
            this.events.push({ type: 'crack', x: o.x, y: o.y, left: 0, n: o.shell, byChain: true });
            o.shell = 0;
            continue;
          }
          o.hp -= this.atk * SWING.chainDamage;
          if (o.hp <= 0) this.explode(o, depth + 1, quiet);
        }
      }
    }
    // 全垒打：每 25 连击一次
    if (!quiet && this.bossCount('boss_nova') > 0 && this.combo > 0 && this.combo % SWING.novaCombo === 0) this.nova(s.x, s.y);
    const coins = s.boss ? 14 : kind === 'gold' ? SWING.goldCoins + Math.floor(this.wave / 2) : kind === 'shard' ? 1 : (1 + Math.floor(this.combo / 4));
    this.dropCoins(s.x, s.y, coins);
    this.events.push({ type: 'boom', x: s.x, y: s.y, hue: s.hue, boss: s.boss, combo: this.combo, radius: chainR, kind });
  }

  dropCoins(x, y, n) {
    for (let i = 0; i < n; i++) {
      const a = this.rng.range(-Math.PI * 0.85, -Math.PI * 0.15);
      const sp = this.rng.range(120, 320);
      this.coins.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, value: 1, done: false });
    }
  }

  collect(value) {
    const gain = value * this.goldMult;
    this.coinCount += gain;
    this.stats.coins += gain;
    this.stats.pickups++;
    this.events.push({ type: 'coin' });
  }

  breach(s) {
    this.lives--;
    // 被击中后短暂无敌，避免几颗僵尸同时闯进来瞬间扣光生命
    this.shield = SWING.hitShield;
    this.events.push({ type: 'breach', x: s.x, y: s.y });
    if (this.lives <= 0) { this.lives = 0; this.state = 'over'; this.events.push({ type: 'lose' }); }
  }

  endWave() {
    if (this.state !== 'aim') return;
    // 撑过 SWING.waves 波算通关，但不停：之后进入无尽模式，一直打到失败为止
    if (this.wave >= SWING.waves && !this.cleared) {
      this.cleared = true;
      this.events.push({ type: 'clear', wave: this.wave });
    }
    // 升级选择在击杀时就会弹出；这里是保险：万一还攒着没选的升级，波次结束时补出来
    if (this.pending > 0) { this.openLevelUp(); if (this.state === 'levelup') return; }
    if (this.wave % 5 === 0) {
      // 僵尸王强化：只有把僵尸王打掉了才有，从还没拿满的里面抽两项。
      // 僵尸王撞进了保护圈：扣了生命，这一波就没有强化；全部拿满后也不再打断玩家
      if (this.bossDown) {
        const choices = this.rollBossChoices();
        if (choices.length) { this.state = 'bossChoice'; this.choices = choices; this.events.push({ type: 'bossChoice' }); return; }
      } else {
        this.events.push({ type: 'bossEscaped' });
      }
    }
    this.startWave(this.wave + 1);
  }

  // 打开升级界面：把所有还没拿满的强化列出来，每一项带一个随机稀有度，由玩家自己挑
  openLevelUp() {
    const choices = this.rollChoices();
    if (!choices.length) { while (this.pending > 0) this.relicFull(); return; }
    this.state = 'levelup';
    this.choices = choices;
    this.events.push({ type: 'levelup', level: this.level });
  }

  // 强化全部拿满：把这一次升级折算成伤害和金币，无尽模式里玩家仍然在成长
  relicFull() {
    this.pending--;
    this.overloads++;
    const gain = 30 + this.wave * 4;
    this.coinCount += gain;
    this.stats.coins += gain;
    this.events.push({ type: 'relicFull', coins: gain });
  }

  // 每次升级列出四项：从没拿满的强化里随机抽四项，每项抽一个稀有度。
  // 稀有度越高，一次选择抵的等级越多；幸运天赋提高高稀有度的概率。
  // 「双锤」到了等级就占其中一格（排在最后），直到被拿走。
  rollChoices() {
    const avail = SWING_RELICS.filter(r => (this.relics[r.id] || 0) < r.max - 0.01);
    this.rng.shuffle(avail);
    const luck = this.luck;
    const w = [55 * (1 - luck), 27, 13 * (1 + luck), 5 * (1 + luck * 2)];
    const list = avail.slice(0, SWING.choices).map(r => {
      let roll = this.rng.next() * (w[0] + w[1] + w[2] + w[3]);
      let rarity = 'common';
      for (const k of RARITY_KEYS) { if (roll < w[RARITY_KEYS.indexOf(k)]) { rarity = k; break; } roll -= w[RARITY_KEYS.indexOf(k)]; }
      return { id: r.id, rarity };
    });
    if (this.twinOffered()) {
      if (list.length >= SWING.choices) list.pop();
      list.push({ id: SWING_TWIN.id, rarity: 'legendary' });
    }
    return list;
  }

  // 点选一项强化。还攒着升级时，换一批新的接着挑
  pickRelic(id) {
    if (this.state !== 'levelup' || !this.choices.some(c => c.id === id)) return false;
    const rarity = this.choices.find(c => c.id === id).rarity;
    if (id === SWING_TWIN.id) {
      this.addTwin();
    } else {
      const def = SWING_RELIC_BY_ID[id];
      // 稀有度让一次选择抵多级，但不会超过该强化的上限
      this.relics[id] = Math.min(def.max, (this.relics[id] || 0) + (RARITY[rarity] || { mult: 1 }).mult);
    }
    this.pending--;
    this.stats.relics++;
    this.events.push({ type: 'pick', id, rarity });
    if (this.pending > 0) {
      const next = this.rollChoices();
      if (next.length) { this.choices = next; return true; }
      while (this.pending > 0) this.relicFull();
    }
    // 选择期间战场是暂停的，回去继续打这一波
    this.state = 'aim';
    return true;
  }

  pickBossRelic(id) {
    if (this.state !== 'bossChoice' || this.choices.indexOf(id) < 0) return false;
    this.bossRelics.push(id);
    // 续命：生命上限 +1，并立刻回满
    if (id === 'boss_vital') { this.maxLives++; this.lives = this.maxLives; }
    this.events.push({ type: 'pickBoss', id });
    this.state = 'aim';
    this.startWave(this.wave + 1);
    return true;
  }


  revive() {
    if (this.state !== 'over' || this.revived) return false;
    this.revived = true;
    this.lives = this.maxLives;
    this.grace = SWING.openGrace;
    this.shield = 0;
    for (const s of this.shots) s.dead = true;
    this.shots.length = 0;
    this.state = 'aim';
    this.events.push({ type: 'revive' });
    return true;
  }
}
