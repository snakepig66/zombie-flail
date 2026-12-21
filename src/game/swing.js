// 「链锤摇摆」的规则层：不涉及任何绘制。
//
// 玩法一句话：手指是支点，一颗沉重的链锤被链子拴在支点上；甩动手指，链锤靠惯性飞出去，
// 把涌来的僵尸扫飞。扫中的僵尸引爆并连锁，爆掉的僵尸变成金币落下。
//
// 与「瞄准发射」「自动攻击」都不同：这里没有按钮、没有冷却，武器的轨迹完全由玩家的手决定。

import { Rng } from '../core/rng.js';
import { clamp } from '../core/math.js';
import { SWING, SWING_RELICS, SWING_RELIC_BY_ID, SWING_BOSS_RELICS, SWING_TWIN, RARITY, RARITY_KEYS, SYNERGIES, HERO_FORMS, BOSS_DEFS, ELITE_DEFS, DIFFICULTY_BY_ID, SPECIAL_MODES, CONTRACTS, CONTRACT_BY_ID } from './data.js';
import { talentPower, talentResonance } from './metaValues.js';
import { stageOf } from './stages.js';

// 升到下一级需要的经验
export function xpNeed(level) { return SWING.xpPerLevel + (level - 1) * SWING.xpGrow; }

// 第 n 波里每颗僵尸的生命倍率：线性增长 × 中后期（第 hpMidWave / hpLateWave 波之后）的平方加压。
// 三个系数都在 SWING 里：这条曲线决定「几锤能敲死一只」，是手感的第一道闸门，调之前先跑数值模拟。
export function waveHpMult(n) {
  const base = 1 + SWING.hpGrow * (n - 1);
  const mid = Math.max(0, n - SWING.hpMidWave);
  const late = Math.max(0, n - SWING.hpLateWave);
  return base * (1 + SWING.hpMidGrow * mid * mid + SWING.hpLateGrow * late * late);
}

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
    // 镜头缩放：小于 1 是拉远，视野比屏幕大，场上看得更全。主页的展示对局（没有 world）保持 1:1
    this.zoom = w ? (w.zoom || SWING.camZoom) : 1;
    this.cam = { x: 0, y: 0 };            // 镜头中心（世界坐标）
    this.camLP = { x: 0, y: 0 };          // 脑子的低通位置：镜头跟它走，抡锤的小幅晃动不会带着画面抖
    // 初始视野：世界场地以原点为中心，镜头也从原点开始
    const vhw = (this.field.right - this.field.left) / 2 / this.zoom;
    const vhh = (this.field.bottom - this.field.top) / 2 / this.zoom;
    this.view = w
      ? { left: -vhw, right: vhw, top: -vhh, bottom: vhh }
      : { left: this.field.left, right: this.field.right, top: this.field.top, bottom: this.field.bottom };
    this.talents = o.talents || {};
    this.talentTiers = o.talentTiers || {};
    this.mode = o.mode || 'normal';
    this.difficulty = DIFFICULTY_BY_ID[o.difficulty] ? o.difficulty : 'normal';
    this.diffDef = DIFFICULTY_BY_ID[this.difficulty];
    this.mods = o.mods || {};
    this.effect = o.effect || 'none';     // 装备链锤的元素特效（每日/好友挑战为 'none'）
    this.heroSkin = o.heroSkin || 'classic';
    this.heroShieldBonus = (o.heroBonus && o.heroBonus.shieldBonus) || 0;
    this.heroXpBonus = (o.heroBonus && o.heroBonus.xpBonus) || 0;
    this.ballStar = Math.max(0, Math.min(5, Math.floor(o.ballStar || 0)));
    this.overdriveMode = o.overdriveMode === 'manual' ? 'manual' : 'auto';
    this.overdriveReadySent = false;
    this.overdriveExtend = 0;
    this.level = 1;
    this.xp = 0;
    this.pending = 0;                     // 待领取的升级次数
    this.rerolls = SWING.rerolls + Math.floor((this.talents.fury || 0) / 5); // 升级界面刷新次数（战意每 5 级 +1，击杀僵尸王 +1）
    this.adRerollsLeft = SWING.adRerolls; // 每局升级界面看广告额外刷新次数
    // 起始生命：天赋每 5 级加 1 点生命，满级突破每阶额外 +1 点，每日词条可以增减，但至少留 1 点
    const lifeLv = this.talents.life || 0;
    const lifeTier = lifeLv >= 10 ? ((this.talentTiers && this.talentTiers.life) || 0) : 0;
    this.lives = Math.max(1, SWING.lives + Math.floor(lifeLv / 5) + lifeTier + (this.mods.life || 0));
    this.maxLives = this.lives;
    this.relics = {};
    this.bossRelics = [];
    this.synergies = {};                  // 已觉醒的流派组合共鸣
    this.overloads = 0;                   // 强化全部拿满后折算成伤害的升级次数
    this.cleared = false;                 // 是否已经撑过 SWING.waves 波，之后进入无尽模式
    this.wave = 0;
    this.round = 0;
    this.state = 'aim';                   // aim / levelup / bossChoice / over / won
    this.choices = [];
    this.coinCount = 0;
    this.revived = false;
    this.time = 0;
    this.grace = SWING.openGrace * (1 + 0.06 * this.tp('aegis'));      // 开局保护：这段时间里僵尸碰到支点不扣生命
    this.shield = 0;                      // 被击中后的短暂无敌
    this.shieldCount = Math.floor((this.talents.aegis || 0) / 5); // 圣盾天赋每 5 级开局自带 1 层护盾
    this.magnetTimer = 0;                 // 拾取大磁铁后全图吸金币
    this.leechMeter = 0;                  // 狂怒强化累计回血槽
    this.goldKillCount = 0;               // 黄金锤点金震荡计数
    this.whipTimer = 0;                   // 甩鞭蓄势窗口
    this.whipCd = 0;                      // 甩鞭触发冷却
    this.prevCoreDir = null;
    this.prevCoreSpeed = 0;
    this.waveDamaged = false;             // 本波是否受过伤（用于无伤奖励）
    this.waveEvent = '';                  // 本波特殊事件：barrels / doubleGold / swarm
    this.extraGoldAt = -1;
    this.swarmBonus = 0;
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
    // 摇杆操作：stick 是推杆的偏移（-1~1 的两个分量，推满为 1），stickAnchor 是转圈圆心。
    this.stick = null;
    this.stickAnchor = { x: px0, y: py0 };
    this.stickMean = { x: 0, y: 0 };
    this.walkScale = 1;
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
    this.barrels = [];                    // 场上的炸药桶
    this.stageObjs = [];                  // 关卡专属机关（墓碑 / 电网 / 石柱）
    this.stageObjTimer = 4.0;
    this.contracts = {};                  // 本局已签的黑市契约
    this.contractOffer = null;            // 非阻塞黑市契约限时横幅
    this.contractsOffered = 0;
    this.seenZombies = {};
    this.seenBosses = {};
    this.seenRelics = {};
    this.pickups = [];                    // 场上的战术补给道具
    this.enemyShots = [];                 // 酸液僵尸吐出的弹丸（可被链锤反杀）
    this.barrelTimer = SWING.barrelGap * 0.55;
    this.spawnTimer = 0;
    this.waveTimer = 0;
    this.stats = {
      kills: 0, bosses: 0, bossLeaks: 0, crits: 0, bounces: 0, maxCombo: 0, coins: 0,
      relics: 0, pickups: 0, damage: 0, shells: 0, maxHit: 0, chainKills: 0,
      whips: 0, knockKills: 0, wallSlams: 0, deflects: 0, barrels: 0, perfectWaves: 0, pickupsGot: 0,
      synergies: 0, contracts: 0,
    };
    // demo：主页标题区里的展示对局。僵尸更密，也不会失败
    this.demo = !!o.demo;
    // 脑核 -> 英雄进化形态（局外「血脉」天赋可提前起始形态）
    this.heroStage = this.calcHeroStage();
    this.godPulseTimer = SWING.godPulseGap;
    this.elitePending = false;
    // 特色模式状态（首领讨伐 / 淘金狂潮）
    this.bossRushIdx = 0;
    this.bossRushTotal = BOSS_DEFS.length;
    this.bossRushWon = false;
    this.bossChoiceQueued = false;
    this.rushTimer = this.mode === 'goldrush' ? SPECIAL_MODES.goldrush.duration : 0;
    this.rushSpawnCd = 0.25;
    if (this.mode === 'bossrush' && !this.demo) this.initBossRush();
    else if (this.mode === 'goldrush' && !this.demo) this.initGoldRush();
    else this.startWave(1);
  }

  get brainShield() { return this.shieldCount > 0; }
  set brainShield(v) { this.shieldCount = v ? Math.max(1, this.shieldCount || 1) : 0; }
  tp(id) { return talentPower(this.talents, this.talentTiers, id); }
  get resAtk() { return talentResonance(this.talents, 'atk').bonus; }
  get resSurv() { return talentResonance(this.talents, 'surv').bonus; }
  get resCtrl() { return talentResonance(this.talents, 'ctrl').bonus; }
  get resEcon() { return talentResonance(this.talents, 'econ').bonus; }
  get overdriveDur() { return SWING.overdriveTime + this.resSurv; }
  get xpMult() { return (1 + 0.05 * this.tp('xp') + this.heroXpBonus) * this.contractMult('xpMult', 1); }
  get whipMult() { return SWING.whipMult * (1 + 0.06 * this.tp('whip')) * (this.effect === 'none' && this.ballStar >= 3 ? 1.15 : 1); }
  get whipWin() { return SWING.whipWindow * (1 + 0.04 * this.tp('whip')); }
  get knockDmgMult() { return (1 + 0.08 * this.tp('knock')) * (this.hasSynergy('bowling_fury') ? 1.55 : 1); }
  get bossDmgMult() { return 1 + 0.06 * this.tp('bossbane'); }
  get breakDmgMult() { return 1 + 0.05 * this.tp('break'); }
  get extraBreak() { return Math.floor((this.talents.break || 0) / 5); }
  get hitShieldDur() { return SWING.hitShield * (1 + 0.08 * this.tp('revive_hp') + this.heroShieldBonus) * (this.contracts && this.contracts.berserk ? 0.5 : 1); }
  get pickupLifeDur() { return SWING.pickupLife * (1 + 0.08 * this.tp('magnet')); }
  get discountMult() { return 1 + 0.10 * this.tp('discount'); }
  contractMult(key, def) {
    let m = def == null ? 1 : def;
    if (!this.contracts) return m;
    for (const id of Object.keys(this.contracts)) {
      const c = CONTRACT_BY_ID[id];
      if (c && typeof c[key] === 'number') m *= c[key];
    }
    return m;
  }
  contractAdd(key) {
    let sum = 0;
    if (!this.contracts) return sum;
    for (const id of Object.keys(this.contracts)) {
      const c = CONTRACT_BY_ID[id];
      if (c && typeof c[key] === 'number') sum += c[key];
    }
    return sum;
  }
  addCharge(n) {
    if (this.overdrive > 0 || !n || n <= 0) return;
    this.charge = Math.min(100, this.charge + n);
    if (this.charge >= 100) {
      if (this.overdriveMode === 'manual') {
        if (!this.overdriveReadySent) {
          this.overdriveReadySent = true;
          this.events.push({ type: 'overdriveReady' });
        }
      } else {
        this.startOverdrive();
      }
    }
  }
  triggerOverdrive() {
    if (this.overdrive > 0 || this.charge < 100) return false;
    this.startOverdrive();
    return true;
  }
  acceptContract(id) {
    const def = CONTRACT_BY_ID[id];
    if (!def || !this.contractOffer || this.contractOffer.choices.indexOf(id) < 0) return false;
    this.contracts[id] = true;
    this.stats.contracts = (this.stats.contracts || 0) + 1;
    this.contractOffer = null;
    if (def.lifeDelta) {
      this.maxLives = Math.max(1, this.maxLives + def.lifeDelta);
      if (this.lives > this.maxLives) this.lives = this.maxLives;
    }
    this.events.push({ type: 'contract', id: def.id, name: def.name, desc: def.desc, color: def.color });
    return true;
  }
  dismissContract() { this.contractOffer = null; }

  // ---- 由强化、天赋、链锤被动推导出的数值 ----
  lv(id) { return this.relics[id] || 0; }
  hasBoss(id) { return this.bossRelics.indexOf(id) >= 0; }
  // 僵尸王强化可以叠层：第一层是牌面上写的效果，之后每层递减（见 SWING_BOSS_RELICS 的 max）
  bossCount(id) { let n = 0; for (const b of this.bossRelics) if (b === id) n++; return n; }
  // 第一层给足，之后每层只给一部分：n 层时的倍率 = 1 + 满额 + 递减 × (n − 1)
  stack(id, full, extra) { const n = this.bossCount(id); return n <= 0 ? 1 : 1 + full + extra * (n - 1); }
  // 脑核 -> 英雄人物进化属性（局外「血脉」天赋每级放大 6%，突破阶数再放大，每 3 级提前一阶）
  get evolveShift() { return Math.floor((this.talents.evolve || 0) / 3); }
  get evolveScale() { return 1 + 0.06 * this.tp('evolve'); }
  calcHeroStage() {
    const shift = this.evolveShift;
    let st = 0;
    for (let i = 0; i < HERO_FORMS.length; i++) {
      if (this.level >= HERO_FORMS[i].minLevel) st = i;
    }
    return Math.min(HERO_FORMS.length - 1, st + shift);
  }
  get heroForm() { return HERO_FORMS[this.heroStage] || HERO_FORMS[0]; }
  checkHeroEvolution() {
    const next = this.calcHeroStage();
    if (next <= this.heroStage) return;
    this.heroStage = next;
    const form = this.heroForm;
    if (next === 2 && this.overdrive <= 0) {
      this.addCharge(25);
    } else if (next === 3) {
      this.brainShield = true;
    } else if (next >= 4) {
      this.brainShield = true;
      if (this.overdrive <= 0) this.addCharge(50);
      for (const o of this.shots) {
        if (!o.dead && o.shell > 0 && Math.hypot(o.x - this.pivot.x, o.y - this.pivot.y) < 260) {
          this.stats.shells += o.shell;
          this.events.push({ type: 'crack', x: o.x, y: o.y, left: 0, n: o.shell, byChain: true });
          o.shell = 0;
        }
      }
    }
    // 进化爆气：震退周围僵尸
    for (const o of this.shots) {
      if (o.dead || o.fresh > 0 || o.kind === 'gold') continue;
      const dx = o.x - this.pivot.x, dy = o.y - this.pivot.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d < 240 && !o.boss) this.applyKnock(o, dx / d, dy / d, 1900, true);
    }
    this.events.push({ type: 'heroEvolve', stage: next, name: form.name, color: form.color, x: this.pivot.x, y: this.pivot.y });
  }
  get atk() {
    return SWING.damage * (1 + 0.15 * this.lv('sharp')) * (1 + (this.mods.atk || 0)) * (1 + 0.08 * this.tp('sharp'))
      * (1 + this.resAtk)
      * (1 + this.heroForm.atk * this.evolveScale)
      * this.stack('boss_power', 0.6, 0.35) * this.overload
      * (this.overdrive > 0 ? SWING.overdriveAtk * (this.hasSynergy('blood_god') ? 1.2 : 1) : 1)
      * this.contractMult('atkMult', 1);
  }
  // 链条长度：只有每日词条能改。僵尸王强化里曾经有「链条加长」，实测对匀速画圈的打法是陷阱
  // （链子越长链锤越甩不快，伤害越低），已经换成只放大链锤
  get chainLen() { return SWING.chainLen * (this.mods.reach || 1); }
  // 第二个锤头的链长：同样跟着每日词条伸缩
  get chain2Len() { return SWING.chain2Len * (this.mods.reach || 1); }
  // 麒麟臂：手臂的拖拽更有力，链锤更容易被甩到高速（高速才有高伤害）。
  // 麒麟臂天赋每级 +4%，与局内强化、进化加成相加后最多 3.8 倍
  get handBoost() {
    return Math.min(3.8, 1 + 0.12 * this.lv('wind') + 0.04 * this.tp('bounce') + this.heroForm.hand * this.evolveScale + (this.stack('boss_swift', 0.4, 0.2) - 1));
  }
  get coreSize() {
    return SWING.coreSize * (1 + 0.14 * this.lv('giant')) * (1 + 0.02 * this.tp('balls'))
      * this.stack('boss_reach', 0.45, 0.2) * (this.mods.size || 1) * (this.overdrive > 0 ? SWING.overdriveSize : 1);
  }
  get critChance() {
    return Math.min(0.85, SWING.critChance + 0.06 * this.lv('scope') + 0.015 * this.tp('crit') + this.heroForm.crit * this.evolveScale + (this.mods.crit || 0) + this.contractAdd('crit'));
  }
  get critMult() { return SWING.critMult + 0.30 * this.lv('heavy') + 0.06 * this.tp('crit') + this.contractAdd('critMult'); }
  get luck() { return 0.02 * this.tp('luck') + (this.mods.luck || 0); }
  // 局内金币倍率：拾荒天赋与财运共鸣统一在结算 finishRun() 中乘算，避免双重平方膨胀
  get goldMult() { return (1 + 0.20 * this.lv('magnet') + (this.mods.gold || 0) + 0.8 * this.bossCount('boss_magnet')) * this.contractMult('coinMult', 1); }
  // 爆炸波及半径：连锁强化、爆破天赋、进化加成、每日词条、暴走都会放大它
  get blastRadius() {
    return SWING.chainRadius * (1 + 0.25 * this.lv('chain') + 0.03 * this.tp('blast') + this.heroForm.blast * this.evolveScale + (this.mods.chain || 0)) * (this.overdrive > 0 ? SWING.overdriveChain : 1);
  }
  // 暴走时慢速也能打爆僵尸；操控共鸣进一步降低命中速度门槛
  get hitSpeed() { return (this.overdrive > 0 ? SWING.minHitSpeed * 0.5 : SWING.minHitSpeed) * (1 - this.resCtrl); }
  // 僵尸的基准速度：每日词条、主线难度与黑市契约共同调整
  get shotSpeedBase() { return SWING.shotSpeed * (1 + (this.mods.shotSpeed || 0)) * this.diffDef.spdMult * this.contractMult('spdMult', 1); }
  // 僵尸的生命倍率：每日词条、主线难度与黑市契约共同调整
  get shotHpBase() { return (1 + (this.mods.shotHp || 0)) * this.diffDef.hpMult * this.contractMult('hpMult', 1); }
  // 强化全部拿满之后，多出来的升级折算成伤害：无尽模式里玩家还在成长
  get overload() { return 1 + SWING.overload * (this.overloads || 0); }
  // 元素与流派衍生数值
  get arcTargets() { return (this.effect === 'shock' ? 2 + (this.ballStar >= 3 ? 1 : 0) : 0) + this.lv('arc'); }
  get frostRatio() { return Math.min(0.45, (this.effect === 'frost' ? 0.28 : 0) + this.lv('frost') * 0.08); }
  get burnRate() { return (this.effect === 'burn' ? 0.22 : 0) + this.lv('fire') * 0.18; }
  get chargeMult() { return 1 + this.lv('leech') * 0.12 + 0.05 * this.tp('fury'); }
  get blastBonus() { return this.hasSynergy('blast_master') ? 1.25 : 1; }
  get coinMagnetR() {
    return ((SWING.coinMagnetR + this.lv('magnet') * 45) * (this.effect === 'gale' ? 1.35 : 1) + this.bossCount('boss_magnet') * 70) * (1 + 0.08 * this.tp('magnet')) * (this.hasSynergy('mag_storm') ? 1.6 : 1);
  }
  hasSynergy(id) { return !!(this.synergies && this.synergies[id]); }
  checkSynergies() {
    for (const syn of SYNERGIES) {
      if (this.synergies[syn.id]) continue;
      if (syn.need(this)) {
        this.synergies[syn.id] = true;
        this.stats.synergies = (this.stats.synergies || 0) + 1;
        this.events.push({ type: 'synergy', id: syn.id, name: syn.name, desc: syn.desc, color: syn.color });
      }
    }
  }

  // ---- 输入 ----
  // 手指按下或移动：记下手指想去的位置。支点会在下一帧朝它加速。
  setPivot(x, y) {
    this.holding = true;
    this.target.x = x; this.target.y = y;
    this.clampPoint(this.target, this.world ? SWING.guardRadius : 0);
  }
  // 手指在屏幕上的位置：按当前镜头换算成世界坐标。镜头有死区，手指小幅移动时镜头不动，换算不会漂；
  // 手指拖出死区后镜头按比例跟过去一部分，脑子仍停在手指下面，同时把更远的世界带进屏幕，边界够得着
  setPointer(sx, sy) { this.setPivot(this.view.left + sx / this.zoom, this.view.top + sy / this.zoom); }
  release() { this.holding = false; this.stick = null; }

  setStick(dx, dy) {
    if (!this.holding || !this.stick) {
      this.stickMean.x = 0; this.stickMean.y = 0;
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
  get stickGain() { return SWING.stickRadius * this.walkScale * SWING.stickGain; }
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

  // 镜头：旧版按比例跟着脑子的低通位置走（镜头 = camLP × camK），但加了一道死区：
  // 脑子在屏幕上离镜头中心没超过 camDeadX / camDeadY 时镜头完全不动，抡锤转圈不会带着画面抖；
  // 走出死区镜头才滑过去。跟的是按比例的位置，所以手指/摇杆到脑子的换算关系不变：
  // 屏幕上脑子的位移仍约等于手指位移，世界边界也够得着（见 stickGain 和 setPointer）。
  // 视野比屏幕大（zoom < 1），拉远之后场上看得更全，镜头移动折算到屏幕上也没那么明显。
  // 最后还有一道硬约束：不管镜头多滞后，脑子都留在屏幕里。
  updateCamera(dt) {
    if (!this.world) return;
    const p = this.pivot, f = this.field;
    const z = this.zoom;
    const hw = (f.right - f.left) / 2 / z;       // 视野半宽（世界坐标）
    const hh = (f.bottom - f.top) / 2 / z;
    const a = 1 - Math.exp(-dt / SWING.camLag);
    // 低通：抡锤时脑子的高频小晃动被滤掉，镜头只跟稳定的位移
    const lp = this.camLP;
    lp.x += (p.x - lp.x) * a;
    lp.y += (p.y - lp.y) * a;
    // 按比例跟随：镜头滑到脑子低通位置的这个比例处（不是 1:1，屏幕上脑子会比手指走得少一点）
    const tx = lp.x * this.world.k, ty = lp.y * this.world.k;
    // 死区：脑子离镜头中心没超过阈值就不动手机器；屏幕上极窄的对局也至少留出余量
    const deadX = Math.min(SWING.camDeadX / z, hw * 0.55);
    const deadY = Math.min(SWING.camDeadY / z, hh * 0.5);
    const dx = p.x - this.cam.x, dy = p.y - this.cam.y;
    if (dx > deadX || dx < -deadX || dy > deadY || dy < -deadY) {
      this.cam.x += (tx - this.cam.x) * a;
      this.cam.y += (ty - this.cam.y) * a;
    }
    // 硬约束：脑子离屏幕边缘至少 camMargin 像素
    const mx = Math.max(40 / z, hw - SWING.camMargin / z);
    const my = Math.max(60 / z, hh - SWING.camMargin / z);
    if (p.x - this.cam.x > mx) this.cam.x = p.x - mx;
    else if (p.x - this.cam.x < -mx) this.cam.x = p.x + mx;
    if (p.y - this.cam.y > my) this.cam.y = p.y - my;
    else if (p.y - this.cam.y < -my) this.cam.y = p.y + my;
    const v = this.view;
    v.left = this.cam.x - hw; v.right = this.cam.x + hw;
    v.top = this.cam.y - hh; v.bottom = this.cam.y + hh;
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
    this.checkSynergies();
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
    this.toSpawn = Math.round((SWING.perWave + n * SWING.perWaveGrow + Math.min(late, 5) * Math.min(late, 5) * SWING.perWaveLate + beyond * SWING.perWaveEndless) * (this.mods.count || 1) * this.diffDef.cntMult);
    this.spawnGap = Math.max(SWING.minSpawnGap, SWING.spawnGap * Math.pow(0.93, n - 1) * Math.pow(0.9, late) * Math.pow(1 - SWING.endlessSpeed, beyond));
    // 每一波里铁锅僵尸的名额：最多占一半，僵尸王波少一些
    this.armorBudget = n < SWING.armorWave ? 0 : Math.floor(this.toSpawn * Math.min(SWING.armorShareMax, 0.1 + n * 0.04));
    // 钱袋僵尸：这一波放到一半左右时出现一颗；前两波没有
    this.goldAt = n >= SWING.goldWave ? Math.floor(this.toSpawn * 0.5) : -1;
    // 这一波的僵尸王有没有被打掉：决定波次结束时有没有僵尸王强化
    this.bossDown = false;
    this.waveDamaged = false;
    this.waveEvent = '';
    this.extraGoldAt = -1;
    this.swarmBonus = 0;
    this.elitePending = !!(this.world && !this.demo && n >= 3 && n % 5 === 3);
    // Boss 波自动收起未选的黑市契约横幅，避免与顶部 Boss 血条重叠
    if (n % 5 === 0) this.contractOffer = null;
    // 关卡专属机关（仅大场地正式对局生成，不影响矩形测试）
    if (this.world && !this.demo) this.setupStageObjs(n);
    // 非阻塞黑市契约（第 4 / 9 / 12 波弹出，每局最多 2 次，不影响自动模拟/测试）
    if (this.world && !this.demo && this.mode === 'normal' && this.contractsOffered < 2 && (n === 4 || n === 9 || n === 12)) {
      const pool = CONTRACTS.filter(c => !this.contracts[c.id]);
      if (pool.length >= 2) {
        this.rng.shuffle(pool);
        this.contractOffer = { choices: [pool[0].id, pool[1].id], timer: 12, maxTimer: 12 };
        this.contractsOffered++;
        this.events.push({ type: 'contractOffer', choices: this.contractOffer.choices.slice() });
      }
    }
    // 世界场地里的特殊波次事件（保持矩形测试模式的波次单调性不受影响）
    if (this.world && !this.demo && n >= 4 && (n % 5 === 4 || (n > 5 && this.rng.chance(0.28)))) {
      const r = this.rng.next();
      if (r < 0.34) {
        this.waveEvent = 'barrels';
        this.spawnBarrel();
        this.spawnBarrel();
      } else if (r < 0.67) {
        this.waveEvent = 'doubleGold';
        this.extraGoldAt = Math.max(1, Math.floor(this.toSpawn * 0.25));
      } else {
        this.waveEvent = 'swarm';
        this.swarmBonus = Math.max(2, Math.round(this.toSpawn * 0.25));
      }
    }
    this.state = 'aim';
    this.events.push({ type: 'wave', wave: n, waveEvent: this.waveEvent });
    if (n % 5 === 0) this.events.push({ type: 'bossWave', name: '僵尸王' });
    // 展示对局：僵尸密集一些，画面上才一直有东西可打
    if (this.demo) { this.toSpawn = 40; this.spawnGap = 0.22; this.armorBudget = 8; this.goldAt = 14; }
  }

  // ---- 特色模式初始化与首领召唤 ----
  initBossRush() {
    this.level = 6;
    this.heroStage = this.calcHeroStage();
    this.bossRushIdx = 0;
    this.bossRushTotal = BOSS_DEFS.length;
    this.bossRushWon = false;
    this.wave = 5;
    this.toSpawn = 0;
    this.armorBudget = 0;
    this.goldAt = -1;
    this.bossDown = false;
    this.shots = [];
    this.spawnRushBoss(0);
    this.pending = 2;
    this.bossChoiceQueued = true;
    this.openLevelUp();
  }

  spawnRushBoss(idx) {
    const def = BOSS_DEFS[idx % BOSS_DEFS.length];
    this.wave = (idx + 1) * 5;
    this.toSpawn = 0;
    this.bossDown = false;
    const savedWave = this.wave;
    const boss = this.spawnShot(null);
    // 强制应用指定索引的主题 Boss（保证 4 大首领按顺序逐个挑战）
    boss.bossId = def.id;
    this.seenBosses[def.id] = true;
    boss.bossName = def.name;
    boss.bossSub = def.sub;
    boss.bossColor = def.color;
    boss.skillGap = def.skillGap;
    boss.skillCd = def.skillGap * 0.7;
    boss.skillPhase = 'idle';
    boss.skillTimer = 0;
    boss.enraged = false;
    boss.boneShield = def.id === 'lich' ? 1 : 0;
    // 首领讨伐曲线：逐只提升，鼓励玩家配出爆发共鸣
    const mult = 0.85 + idx * 0.22;
    boss.hp = Math.max(220, waveHpMult(savedWave) * SWING.bossHp * def.hpMult * mult * 0.72);
    boss.maxHp = boss.hp;
    boss.baseSpeed = this.shotSpeedBase * SWING.bossSpeed * def.speedMult * (1 + idx * 0.04);
    this.events.push({ type: 'bossWave', name: def.name });
    this.events.push({ type: 'bossSpawn', bossId: def.id, name: def.name, sub: def.sub, color: def.color });
    return boss;
  }

  initGoldRush() {
    this.wave = 1;
    this.toSpawn = 0;
    this.armorBudget = 0;
    this.goldAt = -1;
    this.rushTimer = SPECIAL_MODES.goldrush.duration;
    this.rushSpawnCd = 0.2;
    this.shots = [];
    this.barrels = [];
    this.spawnBarrel();
    this.spawnBarrel();
    this.spawnGold();
    this.spawnGold();
    this.events.push({ type: 'wave', wave: 1, waveEvent: 'doubleGold' });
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

  // 生成一颗僵尸。forceKind 省略时按波次随机决定种类（普通 / 寄生 / 狂奔 / 炸弹 / 酸液）。
  // angleOpt 与 distOpt 用来成群刷怪时让几只僵尸从同一方向紧挨着冲出来
  spawnShot(forceKind, angleOpt) {
    const f = this.field;
    // 僵尸王：每 5 波的最后一只。它永远不会带铁锅
    const boss = !forceKind && this.wave % 5 === 0 && this.toSpawn === 0;
    // 从场外出现，朝支点飞过来。目标会自己送上门，玩家只需要挥出去扫。
    // 展示对局的场地很小：僵尸从紧贴场地边缘的一圈出现
    const pt = boss && !this.demo
      ? this.farSpawn(SWING.spawnMargin)
      : angleOpt != null
        ? this.spawnPoint(angleOpt, this.demo ? 14 : SWING.spawnMargin)
        : this.pickSpawn(this.demo ? 14 : SWING.spawnMargin, this.demo ? 0 : SWING.spawnMinDist);
    const x = pt.x, y = pt.y;
    const aim = Math.atan2(this.pivot.y - y, this.pivot.x - x) + this.rng.range(-0.12, 0.12);
    const roll = this.rng.next();
    const hue = this.rng.int(0, 359);
    // 种类：普通 / 寄生 / 狂奔 / 炸弹 / 酸液 / 盾牌 / 巫医 / 跳跳 / 幽灵。展示对局里只有普通僵尸
    let kind = forceKind || 'basic';
    if (!forceKind && !boss && !this.demo) {
      if (this.world) {
        const splitShare = this.wave >= SWING.splitWave ? Math.min(0.10, SWING.splitShare + (this.wave - SWING.splitWave) * 0.01) : 0;
        const dashShare = this.wave >= SWING.dashWave ? Math.min(0.08, SWING.dashShare + (this.wave - SWING.dashWave) * 0.01) : 0;
        const bomberShare = this.wave >= SWING.bomberWave ? Math.min(0.07, 0.04 + (this.wave - SWING.bomberWave) * 0.008) : 0;
        const spitterShare = this.wave >= SWING.spitterWave ? Math.min(0.05, 0.03 + (this.wave - SWING.spitterWave) * 0.006) : 0;
        const shielderShare = this.wave >= SWING.shielderWave ? Math.min(0.05, 0.03 + (this.wave - SWING.shielderWave) * 0.006) : 0;
        const healerShare = this.wave >= SWING.healerWave ? Math.min(0.04, 0.025 + (this.wave - SWING.healerWave) * 0.005) : 0;
        const jumperShare = this.wave >= SWING.jumperWave ? Math.min(0.04, 0.025 + (this.wave - SWING.jumperWave) * 0.005) : 0;
        const ghostShare = this.wave >= SWING.ghostWave ? Math.min(0.04, 0.025 + (this.wave - SWING.ghostWave) * 0.005) : 0;
        let acc = splitShare;
        if (roll < acc) kind = 'split';
        else if (roll < (acc += dashShare)) kind = 'dash';
        else if (roll < (acc += bomberShare)) kind = 'bomber';
        else if (roll < (acc += spitterShare)) kind = 'spitter';
        else if (roll < (acc += shielderShare)) kind = 'shielder';
        else if (roll < (acc += healerShare)) kind = 'healer';
        else if (roll < (acc += jumperShare)) kind = 'jumper';
        else if (roll < (acc += ghostShare)) kind = 'ghost';
      } else {
        const splitShare = this.wave >= SWING.splitWave ? Math.min(0.14, SWING.splitShare + (this.wave - SWING.splitWave) * 0.015) : 0;
        const dashShare = this.wave >= SWING.dashWave ? Math.min(0.12, SWING.dashShare + (this.wave - SWING.dashWave) * 0.015) : 0;
        let acc = splitShare;
        if (roll < acc) kind = 'split';
        else if (roll < (acc += dashShare)) kind = 'dash';
      }
    }
    const bdef = boss ? BOSS_DEFS[(stageOf(this.wave).no - 1) % BOSS_DEFS.length] : null;
    // 铁锅僵尸：外面包着几层钢板，必须撞碎壳才能打爆本体。只有普通僵尸会带铁锅
    const armored = !boss && kind === 'basic' && this.wave >= SWING.armorWave && this.armorBudget > 0;
    if (armored) this.armorBudget--;
    const beyond = Math.max(0, this.wave - SWING.waves);
    const kindSpd = boss ? SWING.bossSpeed * bdef.speedMult
      : kind === 'bomber' ? 0.78
        : kind === 'spitter' ? 0.92
          : kind === 'shielder' ? 0.76
            : kind === 'healer' ? 0.74
              : kind === 'jumper' ? 0.96
                : kind === 'ghost' ? 0.95
                  : 1;
    const sp = this.shotSpeedBase * (1 + 0.025 * (this.wave - 1)) * Math.pow(1 + SWING.endlessSpeed, beyond) * kindSpd;
    const hp = waveHpMult(this.wave) * (1 + SWING.endlessHp * beyond) * this.shotHpBase
      * (boss ? SWING.bossHp * bdef.hpMult : SWING.shotHp) * (armored ? SWING.armorHp : 1)
      * (kind === 'split' ? SWING.splitHp : 1)
      * (kind === 'dash' ? SWING.dashHp : 1)
      * (kind === 'bomber' ? SWING.bomberHp : 1)
      * (kind === 'spitter' ? SWING.spitterHp : 1)
      * (kind === 'shielder' ? SWING.shielderHp : 1)
      * (kind === 'healer' ? SWING.healerHp : 1)
      * (kind === 'jumper' ? SWING.jumperHp : 1)
      * (kind === 'ghost' ? SWING.ghostHp : 1);
    const r = (boss ? SWING.bossSize : SWING.shotSize) * this.rng.range(0.85, 1.15)
      * (kind === 'split' ? 1.25 : kind === 'dash' ? 0.9 : kind === 'bomber' ? 1.22 : kind === 'shielder' ? 1.18 : kind === 'healer' ? 1.08 : kind === 'jumper' ? 0.94 : kind === 'ghost' ? 1.05 : 1);
    const shot = {
      id: this.rng.int(1, 1e9), x, y, vx: Math.cos(aim) * sp, vy: Math.sin(aim) * sp, hp, maxHp: hp,
      r, boss, dead: false, kind,
      hue: kind === 'split' ? 285 : kind === 'dash' ? 12 : kind === 'bomber' ? 36 : kind === 'spitter' ? 105
        : kind === 'shielder' ? 205 : kind === 'healer' ? 140 : kind === 'jumper' ? 54 : kind === 'ghost' ? 188 : hue,
      hitFlash: 0, chain: 0, born: this.time,
      baseSpeed: sp,
      noAccel: boss,
      shell: armored ? (this.wave <= SWING.waves ? 1 : Math.min(SWING.shellMax, 2 + Math.floor((this.wave - SWING.waves - 1) / 5))) : 0,
      phase: 'approach', timer: 0, dashCd: 0, spitCd: SWING.spitterCd * 0.55, aim: aim,
      armed: false, fuse: 0,
      // 新僵尸状态字段
      frontShield: kind === 'shielder', facing: aim,
      healCd: SWING.healerGap * 0.85, hasteTimer: 0,
      jumpCd: 1.6, jumpZ: 0, jumpTx: 0, jumpTy: 0,
      ghostClock: this.rng.range(0, 1.2), phased: false,
      // 击飞保龄球物理 & 元素状态
      knockVx: 0, knockVy: 0, knockTimer: 0, knockCd: 0, pushCd: 0,
      slowTimer: 0, slowAmt: 0, burnTimer: 0, burnDps: 0,
      // 僵尸王的召唤计时与主题 Boss 技能状态
      summon: SWING.bossSummonGap * 0.7,
    };
    shot.maxShell = shot.shell;
    if (bdef) {
      shot.bossId = bdef.id;
      this.seenBosses[bdef.id] = true;
      shot.bossName = bdef.name;
      shot.bossSub = bdef.sub;
      shot.bossColor = bdef.color;
      shot.skillCd = bdef.skillGap * 0.75;
      shot.skillGap = bdef.skillGap;
      shot.skillPhase = 'idle';
      shot.skillTimer = 0;
      shot.enraged = false;
      shot.boneShield = bdef.id === 'lich' ? 1 : 0;
      this.events.push({ type: 'bossSpawn', bossId: bdef.id, name: bdef.name, sub: bdef.sub, color: bdef.color });
    }
    this.shots.push(shot);
    if (!boss && !this.demo) {
      if (armored) this.seenZombies.pot = true;
      else this.seenZombies[kind] = true;
    }
    if (armored) this.events.push({ type: 'spawn', x, y, boss: false, armored: true });
    return shot;
  }

  // 生成精英小头目（普通波中期穿插登场，必掉补给）
  spawnElite(forceDefId) {
    const def = (forceDefId && ELITE_DEFS.find(e => e.id === forceDefId))
      || ELITE_DEFS[this.rng.int(0, ELITE_DEFS.length - 1)];
    const s = this.spawnShot(def.kind);
    s.elite = true;
    s.eliteId = def.id;
    s.eliteName = def.name;
    s.eliteColor = def.color;
    s.r *= 1.55;
    s.hp *= SWING.eliteHpMult;
    s.maxHp = s.hp;
    s.shell = 0;
    s.maxShell = 0;
    this.seenZombies[def.id] = true;
    this.events.push({ type: 'eliteSpawn', id: def.id, name: def.name, color: def.color, x: s.x, y: s.y });
    return s;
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
    if (!this.demo) this.seenZombies.gold = true;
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
    const slow = s.slowTimer > 0 ? (1 - (s.slowAmt || 0)) : 1;
    const haste = s.hasteTimer > 0 ? 1.25 : 1;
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
    s.facing = cur + turn;
    s.x += s.vx * slow * haste * dt; s.y += s.vy * slow * haste * dt;
    if (canDash && !late) {
      s.dashCd = (s.dashCd || 0) - dt * slow;
      if (s.dashCd <= 0 && Math.hypot(this.pivot.x - s.x, this.pivot.y - s.y) < SWING.dashRange) {
        s.phase = 'windup';
        s.timer = SWING.dashWindup * (s.slowTimer > 0 ? 1.45 : 1);
        s.vx = 0; s.vy = 0;
        s.aim = want;
        this.events.push({ type: 'dashWarn', x: s.x, y: s.y });
      }
    }
  }

  // 酸液僵尸：停在射程处蓄力，吐出可被链锤抽飞反杀的酸液弹
  moveSpitter(s, dt) {
    const slow = s.slowTimer > 0 ? (1 - (s.slowAmt || 0)) : 1;
    const dx = this.pivot.x - s.x, dy = this.pivot.y - s.y;
    const dist = Math.hypot(dx, dy) || 1;
    const want = Math.atan2(dy, dx);
    if (s.phase === 'spitWindup') {
      s.aim = want;
      s.timer -= dt * slow;
      if (s.timer <= 0) {
        s.phase = 'approach';
        s.spitCd = SWING.spitterCd;
        const spd = SWING.acidSpeed * (1 + 0.015 * Math.min(20, this.wave));
        this.enemyShots.push({
          x: s.x + Math.cos(want) * (s.r + 6),
          y: s.y + Math.sin(want) * (s.r + 6),
          vx: Math.cos(want) * spd,
          vy: Math.sin(want) * spd,
          px: s.x, py: s.y,
          r: SWING.acidSize,
          deflected: false,
          life: 4.5,
          dead: false,
        });
        this.events.push({ type: 'spit', x: s.x, y: s.y });
      }
      return;
    }
    const late = this.time - (s.born || 0) > SWING.shotLifetime * 1.6;
    if (dist > SWING.spitterRange || late) {
      const sp = s.baseSpeed || this.shotSpeedBase;
      s.vx = Math.cos(want) * sp; s.vy = Math.sin(want) * sp;
      s.x += s.vx * slow * dt; s.y += s.vy * slow * dt;
    } else {
      s.vx = 0; s.vy = 0;
    }
    s.spitCd = (s.spitCd || 0) - dt * slow;
    if (!late && dist <= SWING.spitterRange + 85 && s.spitCd <= 0) {
      s.phase = 'spitWindup';
      s.timer = SWING.spitterWindup * (s.slowTimer > 0 ? 1.35 : 1);
      s.aim = want;
      this.events.push({ type: 'spitWarn', x: s.x, y: s.y });
    }
  }

  // 狂奔僵尸的蓄力与冲刺：蓄力时停在原地瞄准，冲刺时沿直线飞、不转向
  moveDash(s, dt) {
    const slow = s.slowTimer > 0 ? (1 - (s.slowAmt || 0) * 0.6) : 1;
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
    s.x += s.vx * slow * dt; s.y += s.vy * slow * dt;
    if (s.timer <= 0) {
      // 冲完了：回到普通追踪，速度降回正常水平
      s.phase = 'approach';
      s.dashCd = SWING.dashCooldown;
      const sp = (s.baseSpeed || this.shotSpeedBase) * 1.3;
      s.vx = Math.cos(s.aim) * sp; s.vy = Math.sin(s.aim) * sp;
    }
  }

  // 跳跳僵尸：蓄力锁定落点后抛物线跃起（半空不撞伤脑子，落地短暂停顿）
  moveJumper(s, dt) {
    const slow = s.slowTimer > 0 ? (1 - (s.slowAmt || 0) * 0.5) : 1;
    if (s.phase === 'jumpWindup') {
      s.timer -= dt * slow;
      s.vx = 0; s.vy = 0; s.jumpZ = 0;
      if (s.timer <= 0) {
        s.phase = 'jumping';
        s.timer = SWING.jumperTime;
        const a = Math.atan2(s.jumpTy - s.y, s.jumpTx - s.x);
        const dist = Math.hypot(s.jumpTx - s.x, s.jumpTy - s.y);
        const sp = Math.max(180, dist / SWING.jumperTime);
        s.vx = Math.cos(a) * sp; s.vy = Math.sin(a) * sp;
      }
      return;
    }
    if (s.phase === 'jumping') {
      s.timer -= dt;
      const prog = clamp(1 - Math.max(0, s.timer) / SWING.jumperTime, 0, 1);
      s.jumpZ = Math.sin(prog * Math.PI);
      s.x += s.vx * dt; s.y += s.vy * dt;
      if (s.timer <= 0) {
        s.phase = 'jumpRecover';
        s.timer = 0.38;
        s.jumpZ = 0;
        s.vx = 0; s.vy = 0;
      }
      return;
    }
    if (s.phase === 'jumpRecover') {
      s.timer -= dt;
      if (s.timer <= 0) {
        s.phase = 'approach';
        s.jumpCd = SWING.jumperCooldown;
        const a = Math.atan2(this.pivot.y - s.y, this.pivot.x - s.x);
        const sp = s.baseSpeed || this.shotSpeedBase;
        s.vx = Math.cos(a) * sp; s.vy = Math.sin(a) * sp;
      }
      return;
    }
    s.jumpZ = 0;
    s.jumpCd = (s.jumpCd || 0) - dt * slow;
    const late = this.time - (s.born || 0) > SWING.shotLifetime;
    const d = Math.hypot(this.pivot.x - s.x, this.pivot.y - s.y);
    if (!late && s.jumpCd <= 0 && d < SWING.jumperRange && d > 75) {
      s.phase = 'jumpWindup';
      s.timer = SWING.jumperWindup;
      const a = Math.atan2(this.pivot.y - s.y, this.pivot.x - s.x);
      const landD = Math.max(40, d - 58);
      s.jumpTx = s.x + Math.cos(a) * landD;
      s.jumpTy = s.y + Math.sin(a) * landD;
      s.vx = 0; s.vy = 0;
      return;
    }
    this.moveHoming(s, dt, false);
  }

  // 巫医僵尸：周期性释放绿色治疗环，回复附近僵尸生命并短暂加速
  updateHealer(s, dt) {
    s.healCd = (s.healCd == null ? SWING.healerGap : s.healCd) - dt;
    if (s.healCd > 0) return;
    s.healCd = SWING.healerGap;
    let healed = 0;
    for (const o of this.shots) {
      if (o.dead || o === s || o.kind === 'gold') continue;
      if (Math.hypot(o.x - s.x, o.y - s.y) <= SWING.healerRadius + o.r) {
        if (o.maxHp > 0 && o.hp < o.maxHp) o.hp = Math.min(o.maxHp, o.hp + o.maxHp * 0.22);
        o.hasteTimer = 1.5;
        healed++;
      }
    }
    if (healed > 0) this.events.push({ type: 'zombieHeal', x: s.x, y: s.y, radius: SWING.healerRadius });
  }

  // 幽灵僵尸：周期性虚化；靠近脑子或超时时强制显形，确保绝不卡波
  updateGhost(s, dt) {
    s.ghostClock = (s.ghostClock || 0) + dt;
    const near = Math.hypot(this.pivot.x - s.x, this.pivot.y - s.y) < 85;
    const late = this.time - (s.born || 0) > SWING.shotLifetime;
    const cyc = s.ghostClock % SWING.ghostPeriod;
    s.phased = !near && !late && cyc >= (SWING.ghostPeriod - SWING.ghostPhaseDur);
  }

  // 闪现辅助：把 Boss 传送到离脑子足够远且在场地内的安全角度
  blinkBoss(s, targetDist) {
    const baseA = this.rng.range(0, Math.PI * 2);
    for (const off of [0, Math.PI, Math.PI / 2, -Math.PI / 2]) {
      const a = baseA + off;
      let nx = this.pivot.x + Math.cos(a) * targetDist;
      let ny = this.pivot.y + Math.sin(a) * targetDist;
      if (this.world) {
        const pt = { x: nx, y: ny };
        this.clampPoint(pt, s.r + 20);
        nx = pt.x; ny = pt.y;
      }
      if (Math.hypot(nx - this.pivot.x, ny - this.pivot.y) >= 220) {
        const ox = s.x, oy = s.y;
        s.x = nx; s.y = ny;
        this.events.push({ type: 'bossBlink', ox, oy, x: nx, y: ny, color: s.bossColor });
        return;
      }
    }
  }

  // 四大主题 Boss 专属技能与半血二阶段狂暴
  updateBossSkill(s, dt) {
    if (!s.bossId) return;
    // 半血狂暴触发一次
    if (!s.enraged && s.hp > 0 && s.hp <= s.maxHp * 0.5) {
      s.enraged = true;
      this.events.push({ type: 'bossEnrage', x: s.x, y: s.y, bossId: s.bossId, name: s.bossName, color: s.bossColor });
      if (s.bossId === 'lich') {
        s.boneShield = Math.min(3, (s.boneShield || 0) + 1);
        this.blinkBoss(s, 270);
      } else if (s.bossId === 'matriarch' || s.bossId === 'mecha') {
        const a = Math.atan2(this.pivot.y - s.y, this.pivot.x - s.x) + 0.6;
        const b = this.spawnShot('bomber', a);
        b.x = s.x + Math.cos(a) * 52; b.y = s.y + Math.sin(a) * 52;
        if (this.world) this.clampPoint(b, b.r + 16);
        b.fresh = 0.45;
      } else if (s.bossId === 'frost') {
        // 冰霜泰坦半血狂暴：爆发极寒冰晶弹环
        const cnt = 8, spd = SWING.acidSpeed * 0.92;
        for (let i = 0; i < cnt; i++) {
          const ea = i * (Math.PI * 2 / cnt);
          this.enemyShots.push({ x: s.x + Math.cos(ea) * s.r, y: s.y + Math.sin(ea) * s.r, px: s.x, py: s.y, vx: Math.cos(ea) * spd, vy: Math.sin(ea) * spd, r: 11, kind: 'ice', deflected: false, life: 4.5, dead: false });
        }
        this.events.push({ type: 'spit', x: s.x, y: s.y });
      }
    }
    const aim = Math.atan2(this.pivot.y - s.y, this.pivot.x - s.x);
    // 技能蓄力/执行中
    if (s.skillPhase === 'chargeWindup') {
      s.aim = aim; s.vx = 0; s.vy = 0;
      s.skillTimer -= dt;
      if (s.skillTimer <= 0) {
        s.skillPhase = 'bossCharge';
        s.skillTimer = 0.65;
        const sp = this.shotSpeedBase * 4.4;
        s.vx = Math.cos(s.aim) * sp; s.vy = Math.sin(s.aim) * sp;
        this.events.push({ type: 'bossCharge', x: s.x, y: s.y, aim: s.aim, color: s.bossColor });
      }
      return;
    }
    if (s.skillPhase === 'bossCharge') {
      s.x += s.vx * dt; s.y += s.vy * dt;
      s.skillTimer -= dt;
      if (s.skillTimer <= 0) {
        s.skillPhase = 'idle';
        s.skillCd = s.skillGap * (s.enraged ? 0.8 : 1);
        const sp = s.baseSpeed || this.shotSpeedBase * SWING.bossSpeed;
        s.vx = Math.cos(aim) * sp; s.vy = Math.sin(aim) * sp;
        if (s.enraged) {
          for (const off of [-0.32, 0.32]) {
            const ea = aim + off, spd = SWING.acidSpeed * 1.1;
            this.enemyShots.push({ x: s.x, y: s.y, px: s.x, py: s.y, vx: Math.cos(ea) * spd, vy: Math.sin(ea) * spd, r: 12, kind: 'rock', deflected: false, life: 4.5, dead: false });
          }
        }
      }
      return;
    }
    if (s.skillPhase === 'matriarchWindup') {
      s.aim = aim; s.vx = 0; s.vy = 0;
      s.skillTimer -= dt;
      if (s.skillTimer <= 0) {
        s.skillPhase = 'idle';
        s.skillCd = s.skillGap * (s.enraged ? 0.82 : 1);
        const cnt = s.enraged ? 5 : 3;
        const spd = SWING.acidSpeed * 1.05;
        for (let i = 0; i < cnt; i++) {
          const ea = aim + (i - (cnt - 1) / 2) * 0.24;
          this.enemyShots.push({ x: s.x + Math.cos(ea) * s.r, y: s.y + Math.sin(ea) * s.r, px: s.x, py: s.y, vx: Math.cos(ea) * spd, vy: Math.sin(ea) * spd, r: SWING.acidSize, kind: 'acid', deflected: false, life: 4.5, dead: false });
        }
        this.events.push({ type: 'spit', x: s.x, y: s.y });
      }
      return;
    }
    s.skillCd = (s.skillCd == null ? s.skillGap : s.skillCd) - dt;
    if (s.skillCd > 0) return;
    if (s.bossId === 'tyrant') {
      s.skillPhase = 'chargeWindup';
      s.skillTimer = 0.85;
      s.aim = aim; s.vx = 0; s.vy = 0;
      this.events.push({ type: 'dashWarn', x: s.x, y: s.y });
    } else if (s.bossId === 'lich') {
      s.skillCd = s.skillGap * (s.enraged ? 0.82 : 1);
      s.boneShield = Math.min(3, (s.boneShield || 0) + (s.enraged ? 2 : 1));
      const cnt = s.enraged ? 3 : 1;
      const spd = SWING.acidSpeed * 0.95;
      for (let i = 0; i < cnt; i++) {
        const ea = aim + (i - (cnt - 1) / 2) * 0.34;
        this.enemyShots.push({ x: s.x + Math.cos(ea) * s.r, y: s.y + Math.sin(ea) * s.r, px: s.x, py: s.y, vx: Math.cos(ea) * spd, vy: Math.sin(ea) * spd, r: 12, kind: 'orb', deflected: false, life: 4.8, dead: false });
      }
      this.events.push({ type: 'summon', x: s.x, y: s.y, n: cnt });
    } else if (s.bossId === 'matriarch') {
      s.skillPhase = 'matriarchWindup';
      s.skillTimer = 0.75;
      s.aim = aim; s.vx = 0; s.vy = 0;
      this.events.push({ type: 'spitWarn', x: s.x, y: s.y });
    } else if (s.bossId === 'lord') {
      s.skillCd = s.skillGap * (s.enraged ? 0.8 : 1);
      this.blinkBoss(s, 265);
      const nAim = Math.atan2(this.pivot.y - s.y, this.pivot.x - s.x);
      const cnt = s.enraged ? 4 : 3;
      const spd = SWING.acidSpeed * 1.25;
      for (let i = 0; i < cnt; i++) {
        const ea = nAim + (i - (cnt - 1) / 2) * 0.22;
        this.enemyShots.push({ x: s.x + Math.cos(ea) * s.r, y: s.y + Math.sin(ea) * s.r, px: s.x, py: s.y, vx: Math.cos(ea) * spd, vy: Math.sin(ea) * spd, r: 11, kind: 'crescent', deflected: false, life: 4.4, dead: false });
      }
      this.events.push({ type: 'spit', x: s.x, y: s.y });
    } else if (s.bossId === 'frost') {
      // 冰霜泰坦：释放环形极寒冰晶弹
      s.skillCd = s.skillGap * (s.enraged ? 0.8 : 1);
      const cnt = s.enraged ? 7 : 5;
      const spd = SWING.acidSpeed * 0.95;
      for (let i = 0; i < cnt; i++) {
        const ea = aim + (i - (cnt - 1) / 2) * 0.42;
        this.enemyShots.push({ x: s.x + Math.cos(ea) * s.r, y: s.y + Math.sin(ea) * s.r, px: s.x, py: s.y, vx: Math.cos(ea) * spd, vy: Math.sin(ea) * spd, r: 11, kind: 'ice', deflected: false, life: 4.6, dead: false });
      }
      this.events.push({ type: 'spit', x: s.x, y: s.y });
    } else if (s.bossId === 'mecha') {
      // 废土机甲魔：交替触发重装冲撞与熔岩爆弹齐射
      s.mechaStep = ((s.mechaStep || 0) + 1) % 2;
      if (s.mechaStep === 1) {
        s.skillPhase = 'chargeWindup';
        s.skillTimer = 0.78;
        s.aim = aim; s.vx = 0; s.vy = 0;
        this.events.push({ type: 'dashWarn', x: s.x, y: s.y });
      } else {
        s.skillCd = s.skillGap * (s.enraged ? 0.78 : 1);
        const cnt = s.enraged ? 5 : 3;
        const spd = SWING.acidSpeed * 1.15;
        for (let i = 0; i < cnt; i++) {
          const ea = aim + (i - (cnt - 1) / 2) * 0.25;
          this.enemyShots.push({ x: s.x + Math.cos(ea) * s.r, y: s.y + Math.sin(ea) * s.r, px: s.x, py: s.y, vx: Math.cos(ea) * spd, vy: Math.sin(ea) * spd, r: 12, kind: 'rock', deflected: false, life: 4.6, dead: false });
        }
        this.events.push({ type: 'spit', x: s.x, y: s.y });
      }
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

  // 统一经验入账与升级/进化检查（击杀僵尸与砸碎招魂墓碑共用）
  gainXp(raw) {
    if (!raw || raw <= 0) return;
    this.xp += raw * this.xpMult;
    let leveled = false;
    while (this.xp >= xpNeed(this.level)) { this.xp -= xpNeed(this.level); this.level++; this.pending++; leveled = true; }
    if (leveled) this.checkHeroEvolution();
    if (this.pending > 0) this.openLevelUp();
  }

  // ---- 场地交互：关卡专属机关 / 炸药桶 / 补给道具 / 点金震荡 / 甩鞭 / 保龄球 / 元素 ----
  setupStageObjs(wave) {
    const st = stageOf(wave);
    this.stageObjs = [];
    this.stageObjTimer = 4.5;
    if (st.key === 'bg_wasteland') {
      // 荒地：油桶遍地
      this.spawnBarrel();
    } else if (st.key === 'bg_graveyard') {
      // 墓地：开波后由 updateStageObjs 定期升起招魂墓碑
      this.stageObjTimer = 4.0;
    } else if (st.key === 'bg_street') {
      // 废街：生成 2 处高压电网区，把僵尸撞进去触发雷击麻痹
      for (let i = 0; i < 2; i++) {
        const a = this.rng.range(0, Math.PI * 2);
        const dist = this.rng.range(135, 250);
        const obj = { kind: 'tesla', x: this.pivot.x + Math.cos(a) * dist, y: this.pivot.y + Math.sin(a) * dist, r: 42, cd: 0, dead: false };
        this.clampPoint(obj, 65);
        this.stageObjs.push(obj);
      }
    } else if (st.key === 'bg_castle') {
      // 古堡：生成 2 根反弹石柱，链锤与击飞僵尸撞柱弹射
      for (let i = 0; i < 2; i++) {
        const a = i * Math.PI + this.rng.range(-0.5, 0.5);
        const dist = this.rng.range(155, 230);
        const obj = { kind: 'pillar', x: this.pivot.x + Math.cos(a) * dist, y: this.pivot.y + Math.sin(a) * dist, r: 20, hitFlash: 0, dead: false };
        this.clampPoint(obj, 70);
        this.stageObjs.push(obj);
      }
    }
  }

  spawnTomb() {
    if (!this.world || this.demo) return;
    if (this.stageObjs.some(o => !o.dead && o.kind === 'tomb')) return;
    const a = this.rng.range(0, Math.PI * 2);
    const dist = this.rng.range(185, 300);
    const hp = Math.max(25, waveHpMult(this.wave) * SWING.shotHp * 3.5);
    const obj = { kind: 'tomb', x: this.pivot.x + Math.cos(a) * dist, y: this.pivot.y + Math.sin(a) * dist, r: 22, hp, maxHp: hp, summonCd: 4.5, hitFlash: 0, dead: false };
    this.clampPoint(obj, 60);
    this.stageObjs.push(obj);
  }

  updateStageObjs(dt) {
    if (!this.world || this.demo) return;
    const st = stageOf(this.wave);
    if (st.key === 'bg_graveyard' && this.toSpawn > 0) {
      this.stageObjTimer -= dt;
      if (this.stageObjTimer <= 0) {
        this.stageObjTimer = 14;
        this.spawnTomb();
      }
    }
    for (const o of this.stageObjs) {
      if (o.dead) continue;
      if (o.hitFlash > 0) o.hitFlash -= dt;
      if (o.hitCd > 0) o.hitCd -= dt;
      if (o.kind === 'tomb') {
        o.summonCd -= dt;
        if (o.summonCd <= 0) {
          o.summonCd = 4.5;
          if (this.shots.filter(s => !s.dead && s.kind === 'shard').length < 8) {
            const a = this.rng.range(0, Math.PI * 2);
            const sp = this.shotSpeedBase * 1.1;
            const hp = waveHpMult(this.wave) * SWING.shotHp * 0.45 * this.shotHpBase;
            this.shots.push({
              id: this.rng.int(1, 1e9), x: o.x + Math.cos(a) * 24, y: o.y + Math.sin(a) * 24,
              vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, hp, maxHp: hp, r: 12, boss: false, dead: false,
              kind: 'shard', hue: 155, hitFlash: 0, chain: 0, born: this.time, baseSpeed: sp, shell: 0, maxShell: 0,
              fresh: SWING.freshTime, phase: 'approach', timer: 0, dashCd: 0, aim: a, summon: 0,
              knockVx: 0, knockVy: 0, knockTimer: 0, knockCd: 0, pushCd: 0, slowTimer: 0, slowAmt: 0, burnTimer: 0, burnDps: 0,
            });
            this.events.push({ type: 'summon', x: o.x, y: o.y });
          }
        }
      } else if (o.kind === 'tesla') {
        o.cd -= dt;
        if (o.cd <= 0) {
          o.cd = 0.7;
          const pts = [];
          const dmg = this.atk * 1.4;
          for (const s of this.shots) {
            if (s.dead || s.fresh > 0 || s.kind === 'gold') continue;
            if (Math.hypot(s.x - o.x, s.y - o.y) <= o.r + s.r) {
              s.hp -= dmg; s.hitFlash = 0.1; s.slowTimer = Math.max(s.slowTimer || 0, 0.6); s.slowAmt = Math.max(s.slowAmt || 0, 0.75);
              this.stats.damage += dmg;
              pts.push({ x: s.x, y: s.y });
              if (s.hp <= 0) this.explode(s, 1, false);
            }
          }
          if (pts.length) this.events.push({ type: 'arc', points: [{ x: o.x, y: o.y }, ...pts] });
        }
      }
    }
    this.stageObjs = this.stageObjs.filter(o => !o.dead);
  }

  spawnBarrel() {
    if (!this.world || this.demo) return;
    const isWaste = stageOf(this.wave).key === 'bg_wasteland';
    const cap = SWING.barrelMax + (this.waveEvent === 'barrels' ? 1 : 0) + (isWaste ? 1 : 0);
    if (this.barrels.length >= cap) return;
    for (let i = 0; i < 10; i++) {
      const a = this.rng.range(0, Math.PI * 2);
      const dist = this.rng.range(115, 330);
      let x = this.pivot.x + Math.cos(a) * dist;
      let y = this.pivot.y + Math.sin(a) * dist;
      const wa = Math.atan2(y, x);
      const maxR = Math.max(40, this.worldR(wa) - 65);
      const wd = Math.hypot(x, y);
      if (wd > maxR) { x = Math.cos(wa) * maxR; y = Math.sin(wa) * maxR; }
      if (Math.hypot(x - this.pivot.x, y - this.pivot.y) < 95) continue;
      if (this.barrels.some(b => !b.dead && Math.hypot(b.x - x, b.y - y) < 85)) continue;
      this.barrels.push({ x, y, r: SWING.barrelSize, dead: false, born: this.time });
      this.events.push({ type: 'barrelSpawn', x, y });
      return;
    }
  }

  detonateBarrel(b, depth) {
    if (!b || b.dead) return;
    b.dead = true;
    const d0 = depth || 0;
    const radius = SWING.barrelRadius * this.blastBonus;
    const dmg = SWING.barrelDmg * this.atk;
    this.stats.barrels++;
    this.events.push({ type: 'barrelBoom', x: b.x, y: b.y, radius });
    for (const o of this.shots) {
      if (o.dead || o.fresh > 0) continue;
      const dx = o.x - b.x, dy = o.y - b.y;
      const dist = Math.hypot(dx, dy);
      if (dist < radius + o.r) {
        if (o.shell > 0) {
          this.stats.shells += o.shell;
          this.events.push({ type: 'crack', x: o.x, y: o.y, left: 0, n: o.shell, byChain: true });
          o.shell = 0;
        }
        if (o.boneShield > 0) {
          this.events.push({ type: 'crack', x: o.x, y: o.y, left: 0, n: o.boneShield, byChain: true });
          o.boneShield = 0;
        }
        if (o.frontShield) o.frontShield = false;
        o.hp -= dmg;
        o.hitFlash = 0.14;
        if (o.hp <= 0) this.explode(o, Math.min(SWING.chainDepth, d0 + 1), false);
        else if (!o.boss && o.kind !== 'gold') {
          const nd = dist || 1;
          this.applyKnock(o, dx / nd, dy / nd, 1500, false);
        }
      }
    }
    if (d0 < 3) {
      for (const other of this.barrels) {
        if (!other.dead && Math.hypot(other.x - b.x, other.y - b.y) < radius + other.r) {
          this.detonateBarrel(other, d0 + 1);
        }
      }
    }
  }

  spawnPickup(x, y, forceKind) {
    if (!this.world || this.demo) return;
    if (this.pickups.length >= 4) return;
    let kind = forceKind;
    if (!kind) {
      const r = this.rng.next();
      const hurt = this.lives < this.maxLives;
      if (r < (hurt ? 0.28 : 0.12)) kind = 'heal';
      else if (r < (hurt ? 0.56 : 0.45)) kind = 'charge';
      else if (r < (hurt ? 0.80 : 0.75)) kind = 'magnet';
      else kind = 'shield';
    }
    const life = this.pickupLifeDur;
    const p = { x, y, r: 16, kind, life, maxLife: life, done: false };
    this.clampPoint(p, 48);
    this.pickups.push(p);
    this.events.push({ type: 'pickupSpawn', x: p.x, y: p.y, kind });
  }

  collectPickup(p) {
    if (!p || p.done) return;
    p.done = true;
    this.stats.pickupsGot++;
    if (p.kind === 'heal') {
      if (this.lives < this.maxLives) this.lives++;
      else {
        const bonus = 30;
        this.coinCount += bonus; this.stats.coins += bonus;
        if (this.overdrive <= 0) this.addCharge(20);
      }
    } else if (p.kind === 'charge') {
      if (this.overdrive <= 0) {
        this.addCharge(28);
      } else {
        this.overdrive = Math.min(this.overdriveDur + 1.5, this.overdrive + 1.2);
      }
    } else if (p.kind === 'magnet') {
      this.magnetTimer = SWING.magnetTime;
    } else if (p.kind === 'shield') {
      this.brainShield = true;
    }
    this.events.push({ type: 'pickup', kind: p.kind, x: p.x, y: p.y });
  }

  goldWave() {
    this.events.push({ type: 'goldWave', x: this.pivot.x, y: this.pivot.y });
    for (const c of this.coins) {
      if (!c.done) { c.done = true; this.collect(c.value); }
    }
    for (const s of this.shots) {
      if (s.dead || s.fresh > 0 || s.kind === 'gold') continue;
      const dx = s.x - this.pivot.x, dy = s.y - this.pivot.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d < 290 && !s.boss) this.applyKnock(s, dx / d, dy / d, 1400, false);
    }
  }

  explodeBomber(s, depth) {
    if (s.exploded) return;
    s.exploded = true;
    const radius = SWING.bomberRadius * this.blastBonus;
    const dmg = SWING.bomberDmg * this.atk;
    this.events.push({ type: 'bomberBoom', x: s.x, y: s.y, radius });
    for (const o of this.shots) {
      if (o.dead || o === s || o.fresh > 0) continue;
      const dx = o.x - s.x, dy = o.y - s.y;
      const dist = Math.hypot(dx, dy);
      if (dist < radius + o.r) {
        if (o.shell > 0) {
          this.stats.shells += o.shell;
          this.events.push({ type: 'crack', x: o.x, y: o.y, left: 0, n: o.shell, byChain: true });
          o.shell = 0;
        }
        if (o.boneShield > 0) {
          this.events.push({ type: 'crack', x: o.x, y: o.y, left: 0, n: o.boneShield, byChain: true });
          o.boneShield = 0;
        }
        if (o.frontShield) o.frontShield = false;
        o.hp -= dmg;
        o.hitFlash = 0.14;
        if (o.hp <= 0) this.explode(o, Math.min(SWING.chainDepth, (depth || 0) + 1), false);
        else if (!o.boss && o.kind !== 'gold') {
          const nd = dist || 1;
          this.applyKnock(o, dx / nd, dy / nd, 1300, false);
        }
      }
    }
    for (const b of this.barrels) {
      if (!b.dead && Math.hypot(b.x - s.x, b.y - s.y) < radius + b.r) {
        this.detonateBarrel(b, (depth || 0) + 1);
      }
    }
  }

  rerollChoices() {
    if (this.state !== 'levelup' || this.rerolls <= 0) return false;
    this.rerolls--;
    this.choices = this.rollChoices();
    this.events.push({ type: 'reroll', left: this.rerolls });
    return true;
  }

  grantAdRerollAndRoll() {
    if (this.state !== 'levelup' || this.adRerollsLeft <= 0) return false;
    this.adRerollsLeft--;
    this.choices = this.rollChoices();
    this.events.push({ type: 'reroll', left: this.rerolls, ad: true });
    return true;
  }

  updateWhip(dt) {
    if (this.whipTimer > 0) this.whipTimer -= dt;
    if (this.whipCd > 0) this.whipCd -= dt;
    const c = this.core;
    const sp = this.coreSpeed || 0;
    const minSp = SWING.whipMinSpeed * (this.effect === 'gale' ? 0.85 : 1);
    if (sp > 200) {
      const dirX = c.vx / sp, dirY = c.vy / sp;
      if (this.holding && this.whipCd <= 0 && sp >= minSp) {
        const dot = this.prevCoreDir ? (dirX * this.prevCoreDir.x + dirY * this.prevCoreDir.y) : 1;
        // 转向的快慢和提速的快慢都按「每秒」算（60 帧下一帧转 44° 就是 46 弧度/秒、一帧提 360 就是 21600 像素/秒²）。
        // 以前按「一帧」算：帧率一低，同一套动作一帧里转过的角度变大，匀速画圈也会不停触发甩鞭
        const step = Math.max(dt, 1e-4);
        const turnRate = this.prevCoreDir ? Math.acos(Math.max(-1, Math.min(1, dot))) / step : 0;
        const accel = (sp - this.prevCoreSpeed) / step;
        const sharpTurn = turnRate > 46 && this.prevCoreSpeed > 900;
        const surge = accel > 21600;
        if (sharpTurn || surge) {
          this.whipTimer = this.whipWin;
          this.whipCd = SWING.whipCd;
          this.events.push({ type: 'whipPrime', x: c.x, y: c.y });
        }
      }
      this.prevCoreDir = { x: dirX, y: dirY };
    } else {
      this.prevCoreDir = null;
    }
    this.prevCoreSpeed = sp;
  }

  applyElementalHit(s, isSecondary) {
    const fr = this.frostRatio;
    const br = this.burnRate;
    const hadSlow = s.slowTimer > 0;
    const hadBurn = s.burnTimer > 0;
    if (fr > 0) {
      s.slowTimer = Math.max(s.slowTimer || 0, 2.4);
      s.slowAmt = Math.max(s.slowAmt || 0, fr);
      if (this.effect === 'frost' && this.ballStar >= 3 && !isSecondary && this.rng.chance(0.18)) {
        s.slowTimer = Math.max(s.slowTimer, 0.9);
        s.slowAmt = Math.max(s.slowAmt, 0.92);
      }
    }
    if (br > 0) {
      s.burnTimer = Math.max(s.burnTimer || 0, 3.0);
      s.burnDps = Math.max(s.burnDps || 0, this.atk * br);
    }
    if (this.hasSynergy('melt') && !isSecondary && ((hadSlow && br > 0) || (hadBurn && fr > 0))) {
      const meltDmg = this.atk * 0.5;
      s.hp -= meltDmg;
      this.stats.damage += meltDmg;
      this.events.push({ type: 'melt', x: s.x, y: s.y });
    }
    const jumps = this.arcTargets;
    if (jumps > 0 && !isSecondary) {
      const seen = new Set([s]);
      const points = [{ x: s.x, y: s.y }];
      let cur = s;
      const arcDmg = this.atk * 0.38 * (this.hasSynergy('thunder_twin') ? 1.4 : 1);
      for (let j = 0; j < jumps; j++) {
        let best = null, bestD = 165;
        for (const o of this.shots) {
          if (o.dead || o.fresh > 0 || seen.has(o)) continue;
          const d = Math.hypot(o.x - cur.x, o.y - cur.y);
          if (d < bestD) { bestD = d; best = o; }
        }
        if (!best) break;
        seen.add(best);
        points.push({ x: best.x, y: best.y });
        if (best.shell > 0) {
          best.shell--;
          this.stats.shells++;
          this.events.push({ type: 'crack', x: best.x, y: best.y, left: best.shell, n: 1, byChain: true });
        } else {
          best.hp -= arcDmg;
          best.hitFlash = 0.08;
          this.stats.damage += arcDmg;
          if (fr > 0) { best.slowTimer = Math.max(best.slowTimer || 0, 1.8); best.slowAmt = Math.max(best.slowAmt || 0, fr * 0.8); }
          if (best.hp <= 0) {
            if (this.hasSynergy('mag_storm')) this.dropCoins(best.x, best.y, 1);
            this.explode(best, 1, false);
          }
        }
        cur = best;
      }
      if (points.length > 1) this.events.push({ type: 'arc', points });
    }
  }

  applyKnock(s, ux, uy, sp, isWhip) {
    if (!s || s.dead || s.kind === 'gold') return;
    if (s.kind === 'bomber' && !s.armed) {
      s.armed = true;
      s.fuse = SWING.bomberFuse;
      this.events.push({ type: 'bomberArm', x: s.x, y: s.y });
    }
    // 刚被锤子击飞过的僵尸在 knockCd 秒内不再被锤子击飞：这段时间里锤子打上去只掉血、不往外推，
    // 僵尸留在锤子的轨道里挨下一下，而不是每挨一下就被推出轨道、要追着打。
    // 记在 pushCd 上，不借用 knockCd：那是保龄球撞击自己的受击冷却（见 updateKnock），两者不能互相屏蔽
    if (SWING.knockCd > 0 && s.pushCd > 0) return;
    const mult = (isWhip ? 1.35 : 1) * (this.effect === 'gale' ? (this.ballStar >= 3 ? 1.62 : 1.3) : 1) * (s.boss ? 0.14 : 1);
    const kSp = clamp(SWING.knockBase * (0.65 + sp / 2400) * mult, 0, SWING.knockMax);
    s.knockVx = ux * kSp;
    s.knockVy = uy * kSp;
    s.knockTimer = s.boss ? 0.14 : 0.42;
    if (SWING.knockCd > 0) s.pushCd = Math.max(s.pushCd || 0, SWING.knockCd);
  }

  updateKnock(s, dt) {
    if (s.knockTimer <= 0) return;
    s.knockTimer -= dt;
    s.x += s.knockVx * dt;
    s.y += s.knockVy * dt;
    const damp = Math.exp(-SWING.knockDecay * dt);
    s.knockVx *= damp;
    s.knockVy *= damp;
    const kSp = Math.hypot(s.knockVx, s.knockVy);
    if (this.world) {
      const n = this.clampPoint(s, s.r + 4);
      if (n && kSp >= SWING.knockMinHit) {
        const dmg = this.atk * SWING.wallSlamMult * this.knockDmgMult;
        if (s.shell > 0) {
          s.shell--; this.stats.shells++;
          this.events.push({ type: 'crack', x: s.x, y: s.y, left: s.shell, n: 1 });
        }
        s.hp -= dmg; s.hitFlash = 0.14;
        this.stats.damage += dmg;
        this.stats.wallSlams++;
        s.knockVx = -s.knockVx * 0.35; s.knockVy = -s.knockVy * 0.35; s.knockTimer = 0;
        this.events.push({ type: 'wallSlam', x: s.x, y: s.y, dmg });
        if (s.kind === 'bomber' && s.armed && s.hp > 0) s.fuse = Math.min(s.fuse, 0.01);
        if (s.hp <= 0) { this.stats.knockKills++; this.explode(s, 0, false); }
        return;
      }
      // 古堡反弹石柱：被击飞的僵尸撞柱触发额外撞墙伤害并反弹
      if (kSp >= SWING.knockMinHit && this.stageObjs && this.stageObjs.length) {
        for (const obj of this.stageObjs) {
          if (obj.dead || obj.kind !== 'pillar') continue;
          const pdx = s.x - obj.x, pdy = s.y - obj.y;
          const pd = Math.hypot(pdx, pdy) || 1;
          if (pd < obj.r + s.r) {
            const pnx = pdx / pd, pny = pdy / pd;
            s.x = obj.x + pnx * (obj.r + s.r + 1);
            s.y = obj.y + pny * (obj.r + s.r + 1);
            const vn = s.knockVx * pnx + s.knockVy * pny;
            if (vn < 0) { s.knockVx -= 1.8 * vn * pnx; s.knockVy -= 1.8 * vn * pny; }
            const pDmg = this.atk * SWING.wallSlamMult * this.knockDmgMult;
            s.hp -= pDmg; s.hitFlash = 0.14; obj.hitFlash = 0.15;
            this.stats.damage += pDmg; this.stats.wallSlams++;
            this.events.push({ type: 'wallSlam', x: s.x, y: s.y, dmg: pDmg });
            if (s.hp <= 0) { this.stats.knockKills++; this.explode(s, 0, false); return; }
          }
        }
      }
    }
    if (kSp >= SWING.knockMinHit && !s.dead) {
      for (const o of this.shots) {
        if (o === s || o.dead || o.fresh > 0 || o.knockCd > 0) continue;
        const dx = o.x - s.x, dy = o.y - s.y;
        const rr = s.r + o.r;
        if (dx * dx + dy * dy <= rr * rr) {
          o.knockCd = 0.25;
          const dmg = this.atk * SWING.bowlingMult * this.knockDmgMult;
          if (o.shell > 0) {
            o.shell--; this.stats.shells++;
            this.events.push({ type: 'crack', x: o.x, y: o.y, left: o.shell, n: 1, byChain: true });
          } else {
            o.hp -= dmg; o.hitFlash = 0.12;
            this.stats.damage += dmg;
          }
          const d = Math.hypot(dx, dy) || 1;
          o.knockVx = (dx / d) * kSp * 0.72;
          o.knockVy = (dy / d) * kSp * 0.72;
          o.knockTimer = o.boss ? 0.12 : 0.45;
          s.knockVx *= 0.65; s.knockVy *= 0.65;
          this.events.push({ type: 'knock', x: o.x, y: o.y, dmg });
          if (s.kind === 'bomber' && s.armed) s.fuse = Math.min(s.fuse, 0.01);
          if (o.hp <= 0 && !o.dead) { this.stats.knockKills++; this.explode(o, 1, false); }
        }
      }
    }
    if (s.knockTimer <= 0 || kSp < 45) { s.knockTimer = 0; s.knockVx = 0; s.knockVy = 0; }
  }

  // 暴走槽攒满：进入暴走
  startOverdrive() {
    this.charge = 0;
    this.overdriveReadySent = false;
    this.overdriveExtend = 0;
    this.overdrive = this.overdriveDur;
    this.overdrives++;
    // 清空敌方未反弹弹丸并震开贴脸尸群
    this.enemyShots = this.enemyShots.filter(e => e.deflected);
    for (const s of this.shots) {
      if (s.dead || s.fresh > 0 || s.kind === 'gold') continue;
      const dx = s.x - this.pivot.x, dy = s.y - this.pivot.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d < 210 && !s.boss) this.applyKnock(s, dx / d, dy / d, 1800, true);
    }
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
    if (this.magnetTimer > 0) this.magnetTimer -= dt;
    if (this.overdrive > 0) {
      this.overdrive -= dt;
      if (this.overdrive <= 0) { this.overdrive = 0; this.events.push({ type: 'overdriveEnd' }); }
    }
    // 连击有时间窗口，超时清零
    if (this.comboTimer > 0) { this.comboTimer -= dt; if (this.comboTimer <= 0) this.combo = 0; }
    if (this.contractOffer) {
      this.contractOffer.timer -= dt;
      if (this.contractOffer.timer <= 0) this.contractOffer = null;
    }
    this.updateCamera(dt);
    this.updatePivot(dt);
    this.updateCore(dt);
    this.updateStageObjs(dt);
    // 周期刷新炸药桶（荒地油桶遍地加快刷新）
    if (this.world && !this.demo && this.wave >= 2) {
      this.barrelTimer -= dt;
      if (this.barrelTimer <= 0) {
        const isWaste = stageOf(this.wave).key === 'bg_wasteland';
        this.barrelTimer = SWING.barrelGap * (isWaste ? 0.65 : 1);
        this.spawnBarrel();
      }
    }
    // 本波僵尸还没放完（第 3 波起偶发小群齐冲，增强割草爽感；淘金狂潮改为限时刷钱袋）
    if (this.mode === 'goldrush' && !this.demo) {
      this.rushTimer -= dt;
      this.wave = Math.min(4, 1 + Math.floor((SPECIAL_MODES.goldrush.duration - Math.max(0, this.rushTimer)) / 15));
      this.rushSpawnCd -= dt;
      if (this.rushSpawnCd <= 0) {
        this.rushSpawnCd = Math.max(0.55, 1.35 - this.wave * 0.16);
        const liveGold = this.shots.filter(o => !o.dead && o.kind === 'gold').length;
        if (liveGold < 10) this.spawnGold();
        if (this.shots.length < 16 && this.rng.chance(0.45)) this.spawnShot('basic');
      }
      if (this.rushTimer <= 0) {
        this.rushTimer = 0;
        this.cleared = true;
        this.state = 'won';
        this.events.push({ type: 'clear', wave: this.wave });
        return;
      }
    } else if (this.toSpawn > 0 || this.swarmBonus > 0) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnTimer += this.spawnGap;
        if (this.toSpawn > 0) {
          if (this.world && !this.demo && this.wave >= 3 && this.toSpawn >= 3 && this.wave % 5 !== 0 && this.rng.chance(0.26)) {
            const clumpA = this.rng.range(0, Math.PI * 2);
            const n = Math.min(3, this.toSpawn);
            for (let k = 0; k < n; k++) {
              this.toSpawn--;
              this.spawnShot(null, clumpA + (k - 1) * 0.14);
            }
          } else {
            this.toSpawn--;
            this.spawnShot();
          }
        } else if (this.swarmBonus > 0) {
          this.swarmBonus--;
          this.spawnShot();
        }
      }
    }
    // 战神形态（4 阶）：每 10 秒释放一次金光战神震波
    if (this.heroStage >= 4 && !this.demo) {
      this.godPulseTimer -= dt;
      if (this.godPulseTimer <= 0) {
        this.godPulseTimer = SWING.godPulseGap;
        this.events.push({ type: 'godPulse', x: this.pivot.x, y: this.pivot.y });
        for (const o of this.shots) {
          if (o.dead || o.fresh > 0 || o.kind === 'gold') continue;
          const dx = o.x - this.pivot.x, dy = o.y - this.pivot.y;
          const d = Math.hypot(dx, dy) || 1;
          if (d < 220 + o.r) {
            const pDmg = this.atk * 1.6 * (o.boss || o.elite ? this.bossDmgMult : 1);
            o.hp -= pDmg; o.hitFlash = 0.12; this.stats.damage += pDmg;
            if (o.hp <= 0) this.explode(o, 1, false);
            else if (!o.boss) this.applyKnock(o, dx / d, dy / d, 1400, false);
          }
        }
      }
    }
    // 钱袋僵尸：这一波放到一半时出现一颗（doubleGold 事件再加一颗）
    if (this.goldAt >= 0 && this.toSpawn <= this.goldAt) { this.goldAt = -1; this.spawnGold(); }
    if (this.extraGoldAt >= 0 && this.toSpawn <= this.extraGoldAt) { this.extraGoldAt = -1; this.spawnGold(); }
    if (this.elitePending && this.toSpawn <= 2) { this.elitePending = false; this.spawnElite(); }
    for (const s of this.shots) {
      if (s.dead) continue;
      if (s.hitFlash > 0) s.hitFlash -= dt;
      if (s.hitCd > 0) s.hitCd -= dt;
      if (s.fresh > 0) s.fresh -= dt;
      if (s.knockCd > 0) s.knockCd -= dt;
      if (s.pushCd > 0) s.pushCd -= dt;
      if (s.hasteTimer > 0) s.hasteTimer -= dt;
      if (s.slowTimer > 0) { s.slowTimer -= dt; if (s.slowTimer <= 0) s.slowAmt = 0; }
      if (s.burnTimer > 0) {
        s.burnTimer -= dt;
        const bDmg = (s.burnDps || 0) * dt;
        s.hp -= bDmg;
        this.stats.damage += bDmg;
        if (s.hp <= 0) { this.explode(s, 0, false); continue; }
      }
      if (s.armed && s.kind === 'bomber') {
        s.fuse -= dt;
        if (s.fuse <= 0) { this.explode(s, 0, false); continue; }
      }
      if (s.knockTimer > 0) {
        this.updateKnock(s, dt);
        if (s.dead) continue;
      }
      const kind = s.kind || 'basic';
      if (kind === 'healer') this.updateHealer(s, dt);
      if (kind === 'ghost') this.updateGhost(s, dt);
      if (s.boss && this.world && !this.demo) this.updateBossSkill(s, dt);
      if (kind === 'gold') this.moveGold(s, dt);
      else if (kind === 'spitter') this.moveSpitter(s, dt);
      else if (kind === 'jumper') this.moveJumper(s, dt);
      else if (s.boss && (s.skillPhase === 'chargeWindup' || s.skillPhase === 'bossCharge' || s.skillPhase === 'matriarchWindup')) { /* Boss 技能接管移动 */ }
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
    // 酸液弹更新：未反弹命中脑子，已反弹击中僵尸或引爆炸药桶
    for (const e of this.enemyShots) {
      if (e.dead) continue;
      e.px = e.x; e.py = e.y;
      e.x += e.vx * dt; e.y += e.vy * dt;
      e.life -= dt;
      if (e.life <= 0) { e.dead = true; continue; }
      if (!e.deflected) {
        const rr = e.r + SWING.guardRadius;
        const dx = e.x - this.pivot.x, dy = e.y - this.pivot.y;
        if (dx * dx + dy * dy < rr * rr) {
          e.dead = true;
          if (this.grace > 0 || this.shield > 0 || this.demo) {
            this.events.push({ type: 'deflect', x: e.x, y: e.y });
          } else {
            this.breach(e);
          }
        }
      } else {
        for (const s of this.shots) {
          if (s.dead || s.fresh > 0) continue;
          const rr = e.r + s.r;
          if ((s.x - e.x) * (s.x - e.x) + (s.y - e.y) * (s.y - e.y) <= rr * rr) {
            e.dead = true;
            if (s.shell > 0) {
              this.stats.shells += s.shell;
              this.events.push({ type: 'crack', x: s.x, y: s.y, left: 0, n: s.shell, byChain: true });
              s.shell = 0;
            }
            const dmg = SWING.acidDeflectDmg * this.atk;
            s.hp -= dmg; s.hitFlash = 0.14; this.stats.damage += dmg;
            this.events.push({ type: 'deflectHit', x: s.x, y: s.y, dmg });
            if (s.hp <= 0) this.explode(s, 0, false);
            else this.applyKnock(s, e.vx / (Math.hypot(e.vx, e.vy) || 1), e.vy / (Math.hypot(e.vx, e.vy) || 1), 1600, true);
            break;
          }
        }
        if (!e.dead) {
          for (const b of this.barrels) {
            if (!b.dead && Math.hypot(b.x - e.x, b.y - e.y) <= b.r + e.r) {
              e.dead = true;
              this.detonateBarrel(b, 0);
              break;
            }
          }
        }
      }
    }
    this.enemyShots = this.enemyShots.filter(e => !e.dead);
    // 补给道具更新：支点或任意锤头擦过即拾取
    for (const p of this.pickups) {
      if (p.done) continue;
      p.life -= dt;
      if (p.life <= 0) { p.done = true; continue; }
      const rp = p.r + SWING.guardRadius;
      const rc = p.r + this.coreSize + 6;
      const nearPivot = (p.x - this.pivot.x) ** 2 + (p.y - this.pivot.y) ** 2 <= rp * rp;
      const nearCore = (p.x - this.core.x) ** 2 + (p.y - this.core.y) ** 2 <= rc * rc;
      const nearCore2 = this.core2 && ((p.x - this.core2.x) ** 2 + (p.y - this.core2.y) ** 2 <= rc * rc);
      if (nearPivot || nearCore || nearCore2) this.collectPickup(p);
    }
    this.pickups = this.pickups.filter(p => !p.done);
    this.barrels = this.barrels.filter(b => !b.dead);
    // 僵尸冲到支点身边还没被打掉，就算被击中：扣一点生命
    for (const s of this.shots) {
      if (s.dead) continue;
      // 钱袋僵尸不伤人；刚裂出来的小僵尸和刚被召唤出来的小僵尸有一小段保护期；半空的跳跳僵尸不撞脑子
      if (s.kind === 'gold' || s.fresh > 0 || (s.phase === 'jumping' && s.jumpZ > 0.25)) continue;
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
    // 金币：矩形测试模式保留重力落地；世界场地改成四散 + 磁力吸回脑子
    if (!this.world) {
      for (const c of this.coins) {
        c.vy += 900 * dt; c.x += c.vx * dt; c.y += c.vy * dt;
        if (c.y >= this.floorY() - 20 && !c.done) { c.done = true; this.collect(c.value); }
      }
    } else {
      const magR = this.coinMagnetR;
      for (const c of this.coins) {
        if (c.done) continue;
        c.age = (c.age || 0) + dt;
        const dx = this.pivot.x - c.x, dy = this.pivot.y - c.y;
        const d = Math.hypot(dx, dy) || 1;
        const nearCore = Math.hypot(this.core.x - c.x, this.core.y - c.y) < 95
          || (this.core2 && Math.hypot(this.core2.x - c.x, this.core2.y - c.y) < 95);
        if (this.magnetTimer > 0 || c.age >= SWING.coinAutoTime || d <= magR || nearCore) {
          c.pull = true;
        }
        if (c.pull) {
          const pullSp = this.magnetTimer > 0 ? 780 : 620;
          c.vx += ((dx / d) * pullSp - c.vx) * Math.min(1, dt * 10);
          c.vy += ((dy / d) * pullSp - c.vy) * Math.min(1, dt * 10);
        } else {
          const drag = Math.exp(-SWING.coinDrag * dt);
          c.vx *= drag; c.vy *= drag;
        }
        c.x += c.vx * dt; c.y += c.vy * dt;
        if (d <= 26 || c.age > 6.5) { c.done = true; this.collect(c.value); }
      }
    }
    this.coins = this.coins.filter(c => !c.done);
    this.bolts = this.bolts.filter(b => (b.life -= dt) > 0);
    // 本波清空了（淘金狂潮靠 60 秒倒计时结算，不走 endWave）
    if (this.mode !== 'goldrush' && this.toSpawn <= 0 && this.swarmBonus <= 0 && this.shots.length === 0 && this.state === 'aim') this.endWave();
  }

  updatePivot(dt) {
    if (this.holding && this.stick) {
      const sx = this.stick.x, sy = this.stick.y;
      const len = Math.hypot(sx, sy);
      if (len > SWING.stickDead) {
        const a = this.stickAnchor;
        const m = this.stickMean;
        const ease = 1 - Math.exp(-dt / 0.25);
        m.x += (sx - m.x) * ease; m.y += (sy - m.y) * ease;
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
    // 古堡石柱：链锤撞柱高速弹射
    if (this.stageObjs && this.stageObjs.length) {
      for (const obj of this.stageObjs) {
        if (obj.dead || obj.kind !== 'pillar') continue;
        const pdx = c.x - obj.x, pdy = c.y - obj.y;
        const pd = Math.hypot(pdx, pdy) || 1;
        const rr = obj.r + this.coreSize;
        if (pd < rr) {
          const nx = pdx / pd, ny = pdy / pd;
          c.x = obj.x + nx * rr; c.y = obj.y + ny * rr;
          const vn = c.vx * nx + c.vy * ny;
          if (vn < 0) { c.vx -= 1.85 * vn * nx; c.vy -= 1.85 * vn * ny; }
          obj.hitFlash = 0.16;
          this.events.push({ type: 'wall', x: obj.x + nx * obj.r, y: obj.y + ny * obj.r });
        }
      }
    }
    // 甩得越快，链锤越烫：速度决定伤害
    const sp = Math.hypot(c.vx, c.vy);
    this.coreSpeed = sp;
    // 黑洞锤：挥动时把附近僵尸拉向锤头聚怪（★3 范围 +40% 且附加灼伤）
    if (this.effect === 'void' && sp > 420 && !this.demo) {
      const pullR = this.ballStar >= 3 ? 168 : 120;
      for (const s of this.shots) {
        if (s.dead || s.fresh > 0 || s.boss || s.kind === 'gold') continue;
        const sdx = c.x - s.x, sdy = c.y - s.y;
        const sd = Math.hypot(sdx, sdy) || 1;
        if (sd < pullR && sd > 18) {
          const k = (1 - sd / pullR) * 260 * dt;
          s.x += (sdx / sd) * k; s.y += (sdy / sd) * k;
          if (this.ballStar >= 3) {
            s.burnTimer = Math.max(s.burnTimer || 0, 1.0);
            s.burnDps = Math.max(s.burnDps || 0, this.atk * 0.16);
          }
        }
      }
    }
    this.updateWhip(dt);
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

  // 一个锤头对场上僵尸、弹丸与炸药桶的碰撞。sp 是它这一帧的速度，mul 是它的伤害系数（第二个锤头低一些）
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
    // 1) 反弹酸液弹：瞄准最近的僵尸或原路反抽
    for (const e of this.enemyShots) {
      if (e.dead || e.deflected) continue;
      let t = ab2 > 0 ? ((e.x - ax) * abx + (e.y - ay) * aby) / ab2 : 0;
      t = clamp(t, 0, 1);
      const qx = ax + abx * t, qy = ay + aby * t;
      const rr = R + e.r + 6;
      if ((e.x - qx) * (e.x - qx) + (e.y - qy) * (e.y - qy) > rr * rr) continue;
      e.deflected = true;
      e.life = 2.6;
      let best = null, bestD = 420;
      for (const s of this.shots) {
        if (s.dead || s.fresh > 0 || s.kind === 'gold') continue;
        const d = Math.hypot(s.x - e.x, s.y - e.y);
        if (d < bestD) { bestD = d; best = s; }
      }
      const aimA = best ? Math.atan2(best.y - e.y, best.x - e.x) : Math.atan2(-e.vy, -e.vx);
      e.vx = Math.cos(aimA) * SWING.acidDeflectSpeed;
      e.vy = Math.sin(aimA) * SWING.acidDeflectSpeed;
      this.stats.deflects++;
      if (this.overdrive <= 0) this.addCharge(6 * this.chargeMult);
      this.events.push({ type: 'deflectAcid', x: e.x, y: e.y });
    }
    // 2) 引爆炸药桶与砸碎招魂墓碑
    for (const b of this.barrels) {
      if (b.dead) continue;
      let t = ab2 > 0 ? ((b.x - ax) * abx + (b.y - ay) * aby) / ab2 : 0;
      t = clamp(t, 0, 1);
      const qx = ax + abx * t, qy = ay + aby * t;
      const rr = R + b.r;
      if ((b.x - qx) * (b.x - qx) + (b.y - qy) * (b.y - qy) <= rr * rr) {
        this.detonateBarrel(b, 0);
      }
    }
    if (this.stageObjs && this.stageObjs.length) {
      for (const obj of this.stageObjs) {
        if (obj.dead || obj.kind !== 'tomb') continue;
        let t = ab2 > 0 ? ((obj.x - ax) * abx + (obj.y - ay) * aby) / ab2 : 0;
        t = clamp(t, 0, 1);
        const qx = ax + abx * t, qy = ay + aby * t;
        const rr = R + obj.r;
        if ((obj.x - qx) * (obj.x - qx) + (obj.y - qy) * (obj.y - qy) <= rr * rr && !(obj.hitCd > 0)) {
          obj.hitCd = 0.08;
          const tDmg = this.atk * clamp(sp / SWING.launchRef, 0.4, SWING.powerMax) * mul;
          obj.hp -= tDmg; obj.hitFlash = 0.14;
          this.events.push({ type: 'hit', x: obj.x, y: obj.y, dmg: tDmg, crit: false, whip: false });
          if (obj.hp <= 0) {
            obj.dead = true;
            this.dropCoins(obj.x, obj.y, 6);
            this.events.push({ type: 'stageObjBreak', kind: 'tomb', x: obj.x, y: obj.y });
            this.gainXp(3);
          }
        }
      }
    }
    // 3) 打击僵尸
    const cLen = Math.hypot(c.vx, c.vy) || 1;
    const vxDir = c.vx / cLen, vyDir = c.vy / cLen;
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
      const isWhip = this.whipTimer > 0 && c === this.core;
      // 幽灵虚化：普通物理直击穿透，元素/暴走/爆炸可命中
      if (s.phased && this.overdrive <= 0 && this.effect === 'none' && this.arcTargets <= 0 && this.frostRatio <= 0 && this.burnRate <= 0) {
        if (!(s.hitCd > 0)) { s.hitCd = 0.25; this.events.push({ type: 'ghostMiss', x: s.x, y: s.y }); }
        continue;
      }
      // 死灵尸王的冥骨护盾：像铁锅一样吸收直击（甩鞭多破 1 层，破甲天赋每 5 级多破 1 层）
      if (s.boneShield > 0) {
        if (s.hitCd > 0) continue;
        s.hitCd = SWING.hitGap;
        const n = Math.min(s.boneShield, 1 + this.extraBreak + (isWhip ? 1 : 0));
        s.boneShield -= n;
        s.hitFlash = 0.12;
        if (isWhip) { this.whipTimer = 0; this.stats.whips++; this.events.push({ type: 'whip', x: s.x, y: s.y }); }
        this.events.push({ type: 'crack', x: s.x, y: s.y, left: s.boneShield, n });
        hitThisFrame++;
        continue;
      }
      // 速度越快伤害越高：最低 0.4 倍，最高 powerMax 倍；寒冰碎甲对减速目标暴击 +20% 并多破壳 1 层
      const power = clamp(sp / SWING.launchRef, 0.4, SWING.powerMax);
      const shatterOn = this.hasSynergy('shatter') && s.slowTimer > 0;
      const crit = this.rng.next() < Math.min(0.95, this.critChance + (shatterOn ? 0.20 : 0));
      // 还有铁锅时，这一击全部用来击碎铁锅，不伤本体。
      // 每次撞击只算一次：链锤压在僵尸上连续划过好几帧，也只碎一层
      if (s.shell > 0) {
        if (s.hitCd > 0) continue;
        s.hitCd = SWING.hitGap;
        const n = Math.min(s.shell, 1 + this.lv('break') + this.extraBreak + (crit ? SWING.pierceCrit : 0) + (isWhip ? 1 : 0) + (shatterOn ? 1 : 0));
        s.shell -= n;
        s.hitFlash = 0.12;
        this.stats.shells += n;
        if (isWhip) { this.whipTimer = 0; this.stats.whips++; this.events.push({ type: 'whip', x: s.x, y: s.y }); }
        this.events.push({ type: 'crack', x: s.x, y: s.y, left: s.shell, n, crit });
        this.applyElementalHit(s, false);
        this.applyKnock(s, vxDir, vyDir, sp, isWhip);
        hitThisFrame++;
        continue;
      }
      // 盾牌僵尸正面减伤（甩鞭与 ★3 血月镰锤无视盾牌，绕后/侧面打全额伤害）
      let blocked = false;
      const ignoreShield = this.effect === 'reaper' && this.ballStar >= 3;
      if (s.frontShield && !ignoreShield) {
        const hitAng = Math.atan2(qy - s.y, qx - s.x);
        let diff = hitAng - (s.facing || 0);
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        if (Math.abs(diff) <= 1.1) {
          if (isWhip) {
            s.frontShield = false;
            this.events.push({ type: 'crack', x: s.x, y: s.y, left: 0, n: 1 });
          } else {
            blocked = true;
            this.events.push({ type: 'shieldBlock', x: s.x, y: s.y });
          }
        }
      }
      const vsBoss = s.boss || s.elite ? this.bossDmgMult : 1;
      const vsArmor = s.frontShield || s.kind === 'shielder' ? this.breakDmgMult : 1;
      let dmg = this.atk * power * mul * (crit ? this.critMult : 1) * (isWhip ? this.whipMult : 1) * (blocked ? 0.3 : 1) * vsBoss * vsArmor;
      s.hp -= dmg;
      s.hitFlash = 0.12;
      this.stats.damage += dmg;
      if (dmg > (this.stats.maxHit || 0)) this.stats.maxHit = Math.round(dmg);
      if (crit) {
        this.stats.crits++;
        if (this.effect === 'gold') this.dropCoins(s.x, s.y, this.ballStar >= 3 ? 3 : 1);
        // 血月镰锤：暴击触发猩红斩击波（★3 伤害 +40%）
        if (this.effect === 'reaper') {
          const rDmg = this.atk * (this.ballStar >= 3 ? 1.68 : 1.2);
          for (const o of this.shots) {
            if (o === s || o.dead || o.fresh > 0) continue;
            if (Math.hypot(o.x - s.x, o.y - s.y) <= 115 + o.r) {
              o.hp -= rDmg; o.hitFlash = 0.1; this.stats.damage += rDmg;
              if (o.hp <= 0) this.explode(o, 1, false);
            }
          }
          this.events.push({ type: 'whip', x: s.x, y: s.y });
        }
        // 爆炎裁决共鸣：暴击引爆周围灼烧僵尸
        if (this.hasSynergy('crit_inferno')) {
          const anyBurn = s.burnTimer > 0 || this.shots.some(o => !o.dead && o.burnTimer > 0 && Math.hypot(o.x - s.x, o.y - s.y) <= 110);
          if (anyBurn) {
            const infDmg = this.atk * 1.8;
            for (const o of this.shots) {
              if (o === s || o.dead || o.fresh > 0) continue;
              if (Math.hypot(o.x - s.x, o.y - s.y) <= 125 + o.r) {
                o.hp -= infDmg; o.hitFlash = 0.12; this.stats.damage += infDmg;
                if (o.hp <= 0) this.explode(o, 1, false);
              }
            }
            this.events.push({ type: 'critInferno', x: s.x, y: s.y });
          }
        }
      }
      if (isWhip) { this.whipTimer = 0; this.stats.whips++; this.events.push({ type: 'whip', x: s.x, y: s.y }); }
      this.events.push({ type: 'hit', x: s.x, y: s.y, dmg, crit, whip: isWhip });
      this.applyElementalHit(s, false);
      if (s.hp <= 0) this.explode(s, 0);
      else this.applyKnock(s, vxDir, vyDir, sp * (blocked ? 0.4 : 1), isWhip);
      hitThisFrame++;
    }
    if (hitThisFrame) {
      if (hitThisFrame > this.bestSwing) this.bestSwing = hitThisFrame;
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
    if (depth > 0) this.stats.chainKills = (this.stats.chainKills || 0) + 1;
    if (this.overdrive > 0 && this.hasSynergy('blood_god') && this.overdriveExtend < 3) {
      this.overdrive += 0.12;
      this.overdriveExtend += 0.12;
    }
    if (s.boss) { this.stats.bosses++; this.bossDown = true; this.events.push({ type: 'bossKill', x: s.x, y: s.y }); }
    else this.events.push({ type: 'kill', x: s.x, y: s.y, hue: s.hue, kind });
    // 连击：短时间内的连续引爆会叠加
    this.combo++;
    this.comboTimer = SWING.comboWindow;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;
    if (this.combo > this.stats.maxCombo) this.stats.maxCombo = this.combo;
    // 小僵尸不给经验：否则寄生僵尸会变成刷经验的机器；悟性天赋提高经验获取；首领讨伐模式由过关统一发放构筑
    const rawXp = (this.mode === 'bossrush' && s.boss) ? 0 : s.boss ? 12 : s.elite ? 5 : kind === 'gold' ? SWING.goldXp : kind === 'shard' ? 0 : 1;
    this.gainXp(rawXp);
    // 暴走槽：连击越高攒得越快；暴走期间不再攒
    if (this.overdrive <= 0 && kind !== 'shard') {
      this.addCharge((SWING.chargeKill + Math.min(this.combo, 25) * SWING.chargeCombo) * this.chargeMult);
    }
    // 狂怒强化与嗜血天赋：攒满一定击杀数回血（满血则给金币和充能）
    const leechGain = this.lv('leech') + 0.1 * this.tp('leech');
    if (leechGain > 0 && kind !== 'shard') {
      this.leechMeter += leechGain;
      if (this.leechMeter >= SWING.leechGoal) {
        this.leechMeter -= SWING.leechGoal;
        if (this.lives < this.maxLives) { this.lives++; this.events.push({ type: 'pickup', kind: 'heal', x: this.pivot.x, y: this.pivot.y }); }
        else { this.coinCount += 25; this.stats.coins += 25; if (this.overdrive <= 0) this.charge = Math.min(99, this.charge + 20); }
      }
    }
    // 黄金锤：累计击杀触发点金震荡波，瞬间吸光所有金币
    if (this.effect === 'gold' && kind !== 'shard') {
      this.goldKillCount++;
      if (this.goldKillCount >= SWING.goldWaveKills) {
        this.goldKillCount = 0;
        this.goldWave();
      }
    }
    // 僵尸王掉落：刷新次数 +1，并掉落补给（血不满高概率回血，满血掉充能）；精英必掉补给
    if (s.boss) {
      this.rerolls++;
      this.spawnPickup(s.x, s.y, this.lives < this.maxLives && this.rng.chance(0.5) ? 'heal' : 'charge');
    } else if (s.elite) {
      this.spawnPickup(s.x, s.y);
    } else if (kind === 'gold') {
      if (this.rng.chance(0.25)) this.spawnPickup(s.x, s.y);
    } else if (kind === 'bomber') {
      if (this.rng.chance(0.08)) this.spawnPickup(s.x, s.y);
    } else if (kind !== 'shard' && this.world && !this.demo) {
      if (this.rng.chance(0.014)) this.spawnPickup(s.x, s.y);
    }
    // 寄生僵尸：裂成两只小僵尸
    if (kind === 'split') this.spawnShards(s);
    // 炸弹僵尸：触发大爆炸
    if (kind === 'bomber') this.explodeBomber(s, depth);
    // 赤焰锤 ★3 觉醒：灼烧目标死亡额外爆出火环
    if (this.effect === 'burn' && this.ballStar >= 3 && s.burnTimer > 0 && depth < SWING.chainDepth) {
      const fDmg = this.atk * 1.5;
      for (const o of this.shots) {
        if (o.dead || o.fresh > 0 || Math.hypot(o.x - s.x, o.y - s.y) > 115 + o.r) continue;
        o.hp -= fDmg; o.burnTimer = Math.max(o.burnTimer || 0, 2.2); o.burnDps = Math.max(o.burnDps || 0, this.atk * 0.25);
        if (o.hp <= 0) this.explode(o, depth + 1, quiet);
      }
      this.events.push({ type: 'critInferno', x: s.x, y: s.y });
    }
    // 连锁：爆炸波及附近的僵尸
    const chainR = this.blastRadius * (s.boss ? 1.8 : 1);
    const hasFrost = this.frostRatio > 0;
    const burnPop = s.burnTimer > 0 && this.burnRate > 0;
    if (depth < SWING.chainDepth) {
      for (const o of this.shots) {
        if (o.dead) continue;
        if (o.fresh > 0) continue;
        const d = Math.hypot(o.x - s.x, o.y - s.y);
        if (d < chainR + o.r) {
          if (hasFrost) { o.slowTimer = Math.max(o.slowTimer || 0, 2.0); o.slowAmt = Math.max(o.slowAmt || 0, this.frostRatio * 0.85); }
          // 爆炸会震掉铁锅僵尸的全部铁锅（打不到本体）：
          // 所以「先打爆它旁边那一颗」就是破壳的办法，砸锅不是唯一出路
          if (o.shell > 0) {
            this.stats.shells += o.shell;
            this.events.push({ type: 'crack', x: o.x, y: o.y, left: 0, n: o.shell, byChain: true });
            o.shell = 0;
            continue;
          }
          if (o.boneShield > 0) {
            this.events.push({ type: 'crack', x: o.x, y: o.y, left: 0, n: o.boneShield, byChain: true });
            o.boneShield = 0;
            continue;
          }
          if (o.frontShield) o.frontShield = false;
          o.hp -= this.atk * (SWING.chainDamage + (burnPop ? 0.9 : 0));
          if (o.hp <= 0) this.explode(o, depth + 1, quiet);
        }
      }
      // 连锁引爆附近炸药桶
      for (const b of this.barrels) {
        if (!b.dead && Math.hypot(b.x - s.x, b.y - s.y) < chainR + b.r) {
          this.detonateBarrel(b, depth + 1);
        }
      }
    }
    // 全垒打：每 25 连击一次
    if (!quiet && this.bossCount('boss_nova') > 0 && this.combo > 0 && this.combo % SWING.novaCombo === 0) this.nova(s.x, s.y);
    const coins = s.boss ? 12 : s.elite ? 7 : kind === 'gold' ? SWING.goldCoins + Math.floor(this.wave / 2) : kind === 'shard' ? 1 : (1 + Math.min(4, Math.floor(this.combo / 8)));
    this.dropCoins(s.x, s.y, coins);
    this.events.push({ type: 'boom', x: s.x, y: s.y, hue: s.hue, boss: s.boss, combo: this.combo, radius: chainR, kind });
  }

  dropCoins(x, y, n) {
    for (let i = 0; i < n; i++) {
      const a = this.world ? this.rng.range(0, Math.PI * 2) : this.rng.range(-Math.PI * 0.85, -Math.PI * 0.15);
      const sp = this.world ? this.rng.range(90, 230) : this.rng.range(120, 320);
      this.coins.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, value: 1, done: false, age: 0, pull: false });
    }
  }

  collect(value) {
    const gain = value * this.goldMult;
    if (this.mode === 'goldrush') {
      const cap = SPECIAL_MODES.goldrush.maxBaseCoins * this.goldMult;
      const added = Math.max(0, Math.min(gain, cap - this.coinCount));
      this.coinCount += added;
      this.stats.coins += added;
    } else {
      this.coinCount += gain;
      this.stats.coins += gain;
    }
    this.stats.pickups++;
    this.events.push({ type: 'coin' });
  }

  breach(s) {
    // 淘金狂潮模式不扣血，只断连击并震开周围怪，保持纯爽刷金体验
    if (this.mode === 'goldrush') {
      this.combo = 0;
      this.shield = Math.max(this.shield, 0.8);
      for (const o of this.shots) {
        if (o.dead || o.kind === 'gold') continue;
        const dx = o.x - this.pivot.x, dy = o.y - this.pivot.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d < 160) this.applyKnock(o, dx / d, dy / d, 1400, false);
      }
      this.events.push({ type: 'deflect', x: s.x, y: s.y });
      return;
    }
    if (this.shieldCount > 0) {
      this.shieldCount--;
      this.shield = this.hitShieldDur;
      this.events.push({ type: 'shieldBreak', x: this.pivot.x, y: this.pivot.y });
      return;
    }
    this.waveDamaged = true;
    this.lives--;
    // 被击中后短暂无敌，避免几颗僵尸同时闯进来瞬间扣光生命；坚韧天赋延长无敌并震开近身僵尸
    this.shield = this.hitShieldDur;
    if (this.tp('revive_hp') > 0) {
      const kr = 180 * (1 + 0.08 * this.tp('revive_hp'));
      for (const o of this.shots) {
        if (o.dead || o.boss || o.kind === 'gold') continue;
        const dx = o.x - this.pivot.x, dy = o.y - this.pivot.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d < kr) this.applyKnock(o, dx / d, dy / d, 1700, true);
      }
    }
    this.events.push({ type: 'breach', x: s.x, y: s.y });
    if (this.lives <= 0) { this.lives = 0; this.state = 'over'; this.events.push({ type: 'lose' }); }
  }

  endWave() {
    if (this.state !== 'aim') return;
    // 首领讨伐：击败第 4 只 Boss 直接胜利；否则发构筑奖励并进入下一只
    if (this.mode === 'bossrush' && !this.demo) {
      if (!this.bossDown) { this.spawnRushBoss(this.bossRushIdx); return; }
      if (this.bossRushIdx >= this.bossRushTotal - 1) {
        this.bossRushWon = true;
        this.cleared = true;
        this.state = 'won';
        this.events.push({ type: 'clear', wave: this.wave });
        return;
      }
      this.bossRushIdx++;
      if (this.lives < this.maxLives) this.lives++;
      this.spawnRushBoss(this.bossRushIdx);
      this.pending++;
      this.bossChoiceQueued = true;
      this.openLevelUp();
      return;
    }
    // 过波金币奖励 & 无伤波次奖励（受财源天赋影响）
    if (!this.demo && this.wave >= 1) {
      const base = (6 + Math.min(20, this.wave) * 1.5) * this.goldMult * this.discountMult;
      this.coinCount += base; this.stats.coins += base;
      if (!this.waveDamaged && this.wave >= 2) {
        const bonus = (10 + Math.min(20, this.wave) * 2.0) * this.goldMult * this.discountMult;
        this.coinCount += bonus; this.stats.coins += bonus;
        this.stats.perfectWaves++;
        this.events.push({ type: 'perfectWave', wave: this.wave, bonus: Math.round(bonus) });
      }
    }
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
    this.seenRelics[id] = true;
    this.events.push({ type: 'pick', id, rarity });
    this.checkSynergies();
    if (this.pending > 0) {
      const next = this.rollChoices();
      if (next.length) { this.choices = next; return true; }
      while (this.pending > 0) this.relicFull();
    }
    if (this.bossChoiceQueued) {
      this.bossChoiceQueued = false;
      const bChoices = this.rollBossChoices();
      if (bChoices.length) {
        this.state = 'bossChoice';
        this.choices = bChoices;
        this.events.push({ type: 'bossChoice' });
        return true;
      }
    }
    // 选择期间战场是暂停的，回去继续打这一波
    this.state = 'aim';
    return true;
  }

  pickBossRelic(id) {
    if (this.state !== 'bossChoice' || this.choices.indexOf(id) < 0) return false;
    this.bossRelics.push(id);
    this.seenRelics[id] = true;
    // 续命：生命上限 +1，并立刻回满
    if (id === 'boss_vital') { this.maxLives++; this.lives = this.maxLives; }
    this.events.push({ type: 'pickBoss', id });
    this.checkSynergies();
    this.state = 'aim';
    if (this.mode === 'bossrush' && this.shots.some(s => s.boss && !s.dead)) return true;
    this.startWave(this.wave + 1);
    return true;
  }


  revive() {
    if (this.state !== 'over' || this.revived) return false;
    this.revived = true;
    this.lives = this.maxLives;
    this.grace = SWING.openGrace;
    this.shield = 0;
    this.brainShield = true;
    for (const s of this.shots) s.dead = true;
    this.shots.length = 0;
    this.enemyShots.length = 0;
    this.state = 'aim';
    this.events.push({ type: 'revive' });
    return true;
  }
}
