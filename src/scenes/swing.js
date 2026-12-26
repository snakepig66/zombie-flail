// 《向僵尸抡锤》的对局场景：状态、输入与事件处理。绘制在 swingDraw.js，弹层沿用 playOverlays.js。
// 一次对局从 enter() 开始，到结算弹层里的「再来一局」或「回到主页」结束。

import { Swing } from '../game/swing.js';
import { inside, pauseRect, hitChoice, hitOverlay, overlayRects, choiceRects, attrMaxScroll, attrBand, playScale, rerollRect, overdriveBtnRect, ultBtnRect, contractRects, pauseOverdriveRect } from './playLayout.js';
import { Particles } from '../core/particles.js';
import { Save } from '../core/save.js';
import { SWING, DIFFICULTY_BY_ID, SPECIAL_MODES } from '../game/data.js';
import { dailyFinish } from '../game/daily.js';
import { stageOf } from '../game/stages.js';
import { settleChallenge, challengeTitle, buildChallengeQuery } from '../game/challenge.js';

let seedSerial = 0;
// 普通对局的种子按时间取；串一个序号，保证同一毫秒里连开的两局也不一样
function freshSeed() {
  seedSerial += 1;
  return ((Date.now() + seedSerial * 7919) % 2147483647) || 1;
}

export class SwingScene {
  // params：mode = 'normal' 普通对局 | 'daily' 每日挑战 | 'challenge' 好友挑战；
  // seed 是这一局的种子；mods 是每日词条；label 是词条名；target 是好友撑到的波次。
  enter(params) {
    const app = this.app;
    const d = app.save.data;
    const p = params || {};
    this.mode = p.mode || 'normal';
    this.difficulty = this.mode === 'normal' && p.difficulty && DIFFICULTY_BY_ID[p.difficulty] ? p.difficulty : 'normal';
    const diffDef = DIFFICULTY_BY_ID[this.difficulty];
    this.modeLabel = this.mode === 'daily' ? '每日挑战' + (p.label ? ' · ' + p.label : '')
      : this.mode === 'challenge' ? '好友挑战'
        : this.mode === 'bossrush' ? '首领讨伐'
          : this.mode === 'goldrush' ? '淘金狂潮'
            : this.difficulty !== 'normal' ? diffDef.name + ' · 金币×' + diffDef.coinMult : '';
    this.target = this.mode === 'challenge' ? (p.target || 0) : 0;
    this.targetPassed = false;
    // 普通对局每局换一个随机种子；挑战模式用传进来的种子（好友的种子或当天的种子）
    this.seed = p.seed || freshSeed();
    // 「再来一局」用这组参数重开：普通对局不带上种子（换一局新的），好友挑战带着种子（还是好友那一局）
    this.runParams = this.mode === 'normal' ? { mode: 'normal', difficulty: this.difficulty } : { mode: this.mode, seed: this.seed, mods: p.mods || {}, label: p.label || '', target: this.target };
    this.t = 0;
    this.press = null;
    this.particles = new Particles();
    this.shake = 0;
    this.hitStop = 0;
    this.hitStopAt = -1;     // 上一次顿帧的时刻，用来保证两次顿帧之间至少隔 0.25 秒
    this.stepAcc = 0;        // 攒下的时间：够一步（SWING.step）就让规则层走一步
    this.slowmo = 0;
    this.clearBanner = 0;   // 通关横幅还显示多少秒
    this.resumeHint = d.tutorialDone ? 3 : 0;   // 「按住屏幕继续」的提示还显示多少秒
    this.overlay = null;     // 'pause' | 'result' | 'revive' | null
    this.toast = null;
    this.result = null;
    this.reviveUsed = false;
    this.doubled = false;
    this.adWaiting = false;
    this.trail = [];         // 链锤最近十几帧的位置，用来画拖尾
    this.trail2 = [];        // 第二个锤头（双锤）的拖尾
    this.fx = [];            // 正在播放的特效（已改为全程序化发光渲染）
    this.decals = [];        // 地面焦痕与冲击弹坑，随时间淡出
    this.boltsFx = [];       // 连锁闪电折线特效
    // 装备的链锤决定锤头用哪张皮肤；每日挑战和好友挑战不用链锤，一律用最初的那把
    const useMeta = this.mode === 'normal' || this.mode === 'bossrush' || this.mode === 'goldrush';
    this.ball = useMeta ? d.ball : 'amber';
    this.weaponType = useMeta && app.meta.weaponType ? app.meta.weaponType() : 'flail';
    this.heroSkin = useMeta ? (d.heroSkin || 'classic') : 'classic';
    const bMods = useMeta ? app.meta.ballMods() : (p.mods || {});
    const hMods = useMeta && app.meta.heroMods ? app.meta.heroMods() : {};
    const mergedMods = Object.assign({}, bMods);
    for (const k of Object.keys(hMods)) mergedMods[k] = (mergedMods[k] || 0) + hMods[k];
    this.touch = null;       // 手指按住时的位置；没按住时为 null
    this.altTouch = null;    // 非链锤模式：点按发射坐标与拖拽走位状态
    this.altFireCd = 0;
    this.control = d.settings && d.settings.control === 'direct' ? 'direct' : 'stick';
    this.stick = null;
    this.started = false;    // 玩家首次按下屏幕后再开始刷怪，避免看新手引导时被贴脸
    this.guide = d.tutorialDone ? 2 : 1;
    this.finger = !d.tutorialDone;   // 第一次玩：画一只手指示范「按住画圈」，打爆 3 颗后淡出
    const s = playScale(app);
    // 对局用世界场地：比屏幕大的不规则椭圆，镜头跟着脑子走。规则层只需要知道屏幕有多大
    this.game = new Swing({
      seed: this.seed,
      field: { left: 0, right: app.w, top: 0, bottom: app.h },
      world: { wx: SWING.worldW * s, wy: SWING.worldH * s, seed: 1 + (this.seed % 4) },
      mode: this.mode,
      difficulty: this.difficulty,
      // 每日挑战和好友挑战不用天赋、不用链锤：所有人面对的是同一局僵尸
      talents: useMeta ? d.talents : {},
      talentTiers: useMeta ? (d.talentTiers || {}) : {},
      mods: mergedMods,
      effect: useMeta && app.meta.ballEffect ? app.meta.ballEffect() : 'none',
      weaponType: this.weaponType,
      heroSkin: this.heroSkin,
      heroBonus: useMeta && app.meta.heroBonus ? app.meta.heroBonus() : null,
      ballStar: useMeta && app.meta.ballStarLevel ? app.meta.ballStarLevel() : 0,
      overdriveMode: (d.settings && d.settings.overdriveMode) || 'auto',
    });
    this.game.walkScale = s;
    this.game.events.length = 0;
  }

  exit() { this.particles.clear(); }

  // 网页版里窗口大小会变（手机地址栏收起、浏览器窗口缩放）：告诉规则层屏幕现在多大
  onResize(w, h) {
    if (this.game) { this.game.resize({ left: 0, right: w, top: 0, bottom: h }); this.game.walkScale = playScale(this.app); }
  }

  stickRadius() { return SWING.stickRadius * playScale(this.app); }

  drive() { this.game.setStick(this.stick.dx, this.stick.dy); }

  // 状态栏、提示文字这些贴在屏幕上的东西，按这个矩形排：对局里场地是世界坐标，这一段仍然是屏幕坐标
  field() {
    const app = this.app;
    const w = app.w, h = app.h;
    const s = playScale(app);
    const side = Math.max(12, w * 0.04);
    return { left: side + 8, right: w - side - 8, top: app.safeTop + 84 * s, bottom: h - app.safeBottom - 36 * s };
  }

  // 限制手指支点不进入顶部状态栏，避免脑子走到 HUD 后方
  clampTouchY(y) {
    return Math.max(this.field().top + SWING.guardRadius + 6, y);
  }

  // 弹层与布局代码通过 scene.battle 读取对局状态；这里指向同一份规则实例
  get battle() { return this.game; }

  update(dt) {
    const app = this.app;
    const g = this.game;
    this.t += dt;
    if (this.toast) { this.toast.t += dt; if (this.toast.t > (this.toast.big ? 2.6 : 2)) this.toast = null; }
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 22);
    if (this.overlay || this.adWaiting) { this.particles.update(dt); this.updateFx(dt); return; }
    // 通关横幅的倒计时不受暂停与慢动作影响
    if (this.clearBanner > 0) this.clearBanner -= dt;
    if (this.hitStop > 0) { this.hitStop -= dt; return; }
    let gdt = dt;
    if (this.slowmo > 0) { this.slowmo -= dt; gdt = dt * 0.35; }
    // 按住时支点跟着手指走。每帧都重新设置，手指不动时支点也知道该停在哪。
    // 升级界面打开时战场暂停，手指不再发力
    if (this.touch && g.state === 'aim') {
      if (this.weaponType !== 'flail') {
        g.holding = true;
        if (this.altFireCd > 0) this.altFireCd -= dt;
        if (this.altFireCd <= 0 && (this.weaponType === 'sword' || this.weaponType === 'boomerang' || this.weaponType === 'beam' || this.weaponType === 'mine')) {
          const isDrag = !!(this.altTouch && this.altTouch.dragged);
          const fired = isDrag
            ? g.fireAuto()
            : g.fireAtScreen(this.touch.x, this.clampTouchY(this.touch.y), { hold: true });
          const gap = isDrag
            ? (this.weaponType === 'beam' ? 0.46 : this.weaponType === 'mine' ? 0.44 : 0.58)
            : (this.weaponType === 'sword' ? 0.28 : this.weaponType === 'beam' ? (g.overdrive > 0 ? 0.12 : 0.20) : this.weaponType === 'mine' ? 0.42 : 0.28);
          this.altFireCd = fired ? gap / g.fireRateMult : 0.08;
        }
      } else if (this.stick) {
        this.drive();
      } else {
        g.setPointer(this.touch.x, this.clampTouchY(this.touch.y));
      }
    }
    if (this.stick) this.stick.t += dt;
    // 玩家第一次触碰屏幕前暂缓刷怪并保持开局保护，避免还没看清引导就先掉血
    if (!this.started && g.wave === 1 && g.shots.length === 0 && !(g.coreSpeed > 100) && !(g.projectiles && g.projectiles.length) && !(g.beams && g.beams.length) && !(g.mines && g.mines.length)) {
      g.spawnTimer = Math.max(g.spawnTimer, 0.35);
      g.grace = SWING.openGrace;
      if (app.save.data.tutorialDone) this.resumeHint = Math.max(this.resumeHint, 0.8);
    }
    // 规则层严格按 SWING.step（1/60 秒）一步推进，和显示帧率脱钩（原因见 SWING.step）：
    // 帧率低于 60 时一帧走几步；高于 60 时有的帧一步都不走，画面重复一帧，看起来就是 60 帧的动画。
    // 攒下的时间四舍五入到整步、零头抹掉：不抹的话 60 帧的屏幕上帧时间稍一抖动，就会出现「这帧不动、下帧跳两步」。
    // 最多攒 4 步：卡了一下之后不追帧（主循环已经把一帧限制在 0.05 秒以内，这里只是兜底）
    this.stepAcc = Math.min(this.stepAcc + gdt, SWING.step * 4);
    const steps = Math.min(4, Math.max(0, Math.round(this.stepAcc / SWING.step)));
    this.stepAcc -= steps * SWING.step;
    for (let i = 0; i < steps; i++) g.update(SWING.step);
    // 动态配乐强度 & 高速破风声
    if (app.music && app.music.setIntensity) {
      app.music.setIntensity(g.overdrive > 0 ? 'overdrive' : g.shots.some(x => x.boss && !x.dead) ? 'boss' : 'normal');
    }
    if (g.state === 'aim' && g.holding && g.coreSpeed > 1800 && app.sound.whoosh) {
      app.sound.whoosh(g.coreSpeed);
    }
    // 击杀触发了升级：链锤松开手，等玩家选完再继续
    if (g.state === 'levelup' && this.touch) { this.touch = null; this.press = null; this.stick = null; g.release(); }
    // 从升级或僵尸王选择回到战斗、而手指没有按着：提醒玩家重新按住（最多提示 4 秒）
    const choosing = g.state === 'levelup' || g.state === 'bossChoice';
    if (this.wasChoosing && !choosing && !this.touch) this.resumeHint = 4;
    this.wasChoosing = choosing;
    if (this.resumeHint > 0) this.resumeHint -= dt;
    this.handleEvents();
    this.particles.update(gdt);
    this.updateFx(gdt);
    // 拖尾：记录链锤的位置
    this.trail.push({ x: g.core.x, y: g.core.y });
    if (this.trail.length > 14) this.trail.shift();
    if (g.core2) {
      this.trail2.push({ x: g.core2.x, y: g.core2.y });
      if (this.trail2.length > 10) this.trail2.shift();
    }
    // 好友挑战：撑过了好友的波次就报个喜
    if (this.target > 0 && !this.targetPassed && g.wave > this.target && g.state !== 'over') {
      this.targetPassed = true;
      this.showToast('超过了好友！', '#6fd66b', true);
      app.sound.win();
      app.vibrate('medium');
    }
    if (g.state === 'won') this.finish();
    else if (g.state === 'over') this.finish();
  }

  // 顿帧：整个战场定住 sec 秒。它会让一次重击显得「有分量」，但定住的时候手指的输入也进不了规则层
  // （update 开头直接返回），锤子和脑子跟着定住。所以只留给少见的大事：暴击、全垒打、进化。
  // 两次顿帧之间至少隔 0.25 秒：暴击率后期有五六成，连着定就成了卡顿。实测改之前一局累计定住 5 秒多。
  freeze(sec) {
    if (this.t - this.hitStopAt < 0.25) return;
    this.hitStopAt = this.t;
    this.hitStop = Math.max(this.hitStop, sec);
  }

  // 把规则层的事件转成声音、粒子、震屏
  handleEvents() {
    const app = this.app;
    const P = this.particles;
    const g = this.game;
    for (const e of g.events) {
      switch (e.type) {
        case 'hit': {
          const big = e.crit || e.whip;
          P.burst(e.x, e.y, { count: big ? 10 : 5, colors: e.whip ? ['#fff9d6', '#ffe27a', '#8fe3ff'] : big ? ['#ffd27a', '#ff5a4e', '#ffffff'] : ['#ffe9b0', '#ffffff'], speed: big ? 260 : 150, size: big ? 4 : 3, life: 0.3 });
          P.text(e.x, e.y - 14, String(Math.round(e.dmg)), { size: big ? 24 : 15, color: e.whip ? '#ffe27a' : e.crit ? '#ff6b5e' : '#ffffff' });
          this.addFx('fx_hit', e.x, e.y, (big ? 64 : 40) * playScale(app), big ? 0.22 : 0.16);
          if (e.crit) { app.sound.crit(); this.shake = Math.max(this.shake, 4); this.freeze(0.03); app.vibrate('light'); }
          else if (!e.whip) app.sound.hit();
          break;
        }
        case 'boom': {
          // 爆炸：一圈冲击波把附近的都点亮，颜色沿用僵尸自己的色相
          const col = 'hsl(' + e.hue + ',90%,66%)';
          const n = e.boss ? 44 : 16;
          P.burst(e.x, e.y, { count: n, colors: [col, '#ffffff', '#ffd27a'], speed: e.boss ? 360 : 230, size: e.boss ? 6 : 5, life: e.boss ? 0.9 : 0.5, gravity: 160, shape: 3 });
          P.ring(e.x, e.y, col, e.boss ? 150 : 70, e.boss ? 0.5 : 0.3);
          P.ring(e.x, e.y, '#ffffff', e.boss ? 90 : 44, 0.22);
          this.addFx('fx_boom', e.x, e.y, (e.boss ? 210 : 84) * playScale(app), e.boss ? 0.5 : 0.28);
          this.addDecal(e.x, e.y, (e.boss ? 58 : 24) * playScale(app), e.boss ? 12 : 7);
          if (e.boss) { this.shake = 12; this.slowmo = 0.6; app.sound.explode(); app.vibrate('heavy'); }
          else { this.shake = Math.max(this.shake, 3 + Math.min(6, e.combo * 0.5)); app.sound.boom(e.combo); }
          // 钱袋僵尸被打爆：一场更大的金币雨
          if (e.kind === 'gold') {
            P.burst(e.x, e.y, { count: 30, colors: ['#ffe27a', '#ffb03a', '#ffffff'], speed: 320, size: 6, life: 0.8, gravity: 260, shape: 3 });
            P.ring(e.x, e.y, '#ffe27a', 130, 0.45);
            P.text(e.x, e.y - 20, '钱袋！', { size: 26, color: '#ffe27a' });
            app.sound.goldSpawn();
            app.vibrate('medium');
          }
          break;
        }
        case 'breach':
          P.burst(e.x, e.y, { count: 14, colors: ['#ff5a4e', '#ff9a8a'], speed: 220, size: 4, life: 0.5, gravity: 300 });
          this.addFx('fx_bite', e.x, e.y, 72 * playScale(app), 0.4);
          this.shake = Math.max(this.shake, 8);
          app.sound.lose(); app.vibrate('heavy');
          break;
        case 'crack': {
          // 砸碎铁锅：铁锅碎片往外飞
          P.burst(e.x, e.y, { count: 6 + (e.crit ? 6 : 0), colors: ['#dcd3c0', '#9aa3b2', '#fff3c8'], speed: 240, size: 4, life: 0.45, gravity: 420, shape: 1 });
          P.text(e.x, e.y - 14, '砸锅', { size: 14, color: '#dcd3c0' });
          if (e.crit) { this.shake = Math.max(this.shake, 3); app.sound.clank(true); }
          else app.sound.clank(false);
          break;
        }
        case 'clear':
          this.showToast('通关！进入无尽模式', '#6fd66b', true);
          app.sound.win();
          this.clearBanner = 4;
          break;
        case 'wall':
          P.burst(e.x, e.y, { count: 8, colors: ['#ffd27a', '#fff3c8'], speed: 200, size: 3, life: 0.3, gravity: 200 });
          break;
        case 'deflect':
          P.burst(e.x, e.y, { count: 8, colors: ['#f3cf6d', '#fff3c8'], speed: 180, size: 3, life: 0.3 });
          break;
        case 'coin': app.sound.coin(); break;
        case 'wave': {
          // 每 5 波换一关：关卡的第一波报一次关卡名，其余只报波次
          const st = stageOf(e.wave);
          const evMap = { barrels: ' · 油桶补给', doubleGold: ' · 双倍钱袋', swarm: ' · 尸潮狂欢' };
          const evTxt = evMap[e.waveEvent] || '';
          if (st.first) {
            // 关卡名做大提示，机关名和这一波的事件放到第二行：全拼在一行里比屏幕还宽
            const sub = [st.mechanicName ? '本关机关 · ' + st.mechanicName : '', e.waveEvent ? evTxt.replace(/^ · /, '') : ''].filter(Boolean).join('　');
            this.showToast('第 ' + st.no + ' 关 · ' + st.name, '#f3cf6d', true, sub);
          } else this.showToast('第 ' + e.wave + ' 波' + evTxt, e.waveEvent === 'doubleGold' ? '#ffe27a' : e.waveEvent === 'swarm' ? '#ff9a8a' : '#fff3d6');
          break;
        }
        case 'bossWave': this.showToast('僵尸王出现了', '#ff6b5e'); app.sound.bossWarn(); app.sound.groan(); this.shake = 6; break;
        case 'levelup': app.sound.levelUp(); app.vibrate('medium'); this.attrScroll = 0; break;
        case 'pick': app.sound.pick(); break;
        case 'relicFull': this.showToast('强化已全部拿满，这次升级换成 ' + e.coins + ' 金币', '#f3cf6d'); app.sound.coin(); break;
        case 'bossChoice': app.sound.levelUp(); break;
        case 'bossKill':
          P.burst(e.x, e.y, { count: 44, colors: ['#ffd27a', '#ff8a5a', '#ffffff', '#c47bff'], speed: 360, size: 6, life: 0.9, gravity: 200, shape: 3 });
          break;
        // ---- 新僵尸种类与暴走 ----
        case 'goldSpawn':
          // 钱袋僵尸飞进场：在入口处飘出名字和一圈金光
          P.text(e.x, e.y, '钱袋僵尸', { size: 15, color: '#ffe27a', life: 1.1 });
          P.ring(e.x, e.y, '#ffe27a', 46, 0.4);
          app.sound.goldSpawn();
          break;
        case 'split':
          P.burst(e.x, e.y, { count: 12, colors: ['#d9a8ff', '#c47bff', '#ffffff'], speed: 260, size: 4, life: 0.4, shape: 5 });
          app.sound.split();
          break;
        case 'dashWarn': app.sound.dashWarn(); break;
        case 'dash': app.sound.dash(); break;
        case 'summon':
          P.ring(e.x, e.y, '#ff8cdc', 110, 0.45);
          app.sound.summon();
          break;
        case 'overdrive':
          this.showToast('暴走！', '#8fe3ff', true);
          P.ring(g.core.x, g.core.y, '#bff0ff', 260, 0.5);
          P.burst(g.core.x, g.core.y, { count: 26, colors: ['#bff0ff', '#ffffff', '#8fe3ff'], speed: 380, size: 5, life: 0.6, shape: 3 });
          this.shake = Math.max(this.shake, 9);
          app.sound.overdrive();
          app.vibrate('heavy');
          break;
        case 'twin':
          this.showToast('双锤！两个锤头一起抡', '#ffe27a', true);
          P.ring(g.core.x, g.core.y, '#ffe27a', 200, 0.5);
          P.burst(g.core.x, g.core.y, { count: 22, colors: ['#ffe27a', '#ffffff', '#ffb03a'], speed: 340, size: 5, life: 0.6, shape: 3 });
          app.sound.levelUp();
          app.vibrate('medium');
          break;
        case 'nova':
          // 全垒打：从触发点扩散到全场的冲击波
          P.ring(e.x, e.y, '#ffe27a', 900, 0.7);
          P.ring(e.x, e.y, '#ffffff', 620, 0.5);
          this.addFx('fx_nova', e.x, e.y, Math.max(app.w, app.h) * 1.7, 0.7, 0.06);
          this.shake = Math.max(this.shake, 14);
          this.freeze(0.05);
          app.sound.nova();
          app.vibrate('heavy');
          break;
        case 'bossEscaped':
          this.showToast('僵尸王摸到了脑子，这一波没有强化', '#ff9a8a');
          break;
        // ---- 新战斗反馈 ----
        case 'whipPrime':
          if (app.sound.whip) app.sound.whip(true);
          break;
        case 'whip':
          P.text(e.x, e.y - 34, '甩鞭!', { size: 19, color: '#fff2a6', life: 0.7 });
          P.ring(e.x, e.y, '#fff2a6', 54, 0.22);
          // 甩鞭、爆桶、反杀只震屏不顿帧：顿帧期间手指的输入进不了规则层，锤子会定住两三帧。
          // 这些事件一局里出现几十上百次，每次都定一下，抡起来就是一顿一顿的（见 freeze 的说明）
          this.shake = Math.max(this.shake, 5.5);
          if (app.sound.whip) app.sound.whip(false);
          app.vibrate('light');
          break;
        case 'knock':
          P.text(e.x, e.y - 18, '保龄撞!', { size: 14, color: '#ffd996', life: 0.55 });
          P.burst(e.x, e.y, { count: 5, colors: ['#ffe2a8', '#ffffff'], speed: 150, size: 3, life: 0.25 });
          if (app.sound.knock) app.sound.knock();
          break;
        case 'wallSlam':
          P.text(e.x, e.y - 20, '撞墙!', { size: 17, color: '#ffae70', life: 0.65 });
          P.ring(e.x, e.y, '#ffae70', 60, 0.26);
          P.burst(e.x, e.y, { count: 10, colors: ['#ffae70', '#ffffff', '#dcd3c0'], speed: 240, size: 4, life: 0.35 });
          this.shake = Math.max(this.shake, 6);
          if (app.sound.wallSlam) app.sound.wallSlam();
          app.vibrate('light');
          break;
        case 'bomberArm':
          P.text(e.x, e.y - 22, '点燃!', { size: 14, color: '#ffb03a', life: 0.55 });
          if (app.sound.burn) app.sound.burn();
          break;
        case 'bomberBoom':
        case 'barrelBoom':
          P.ring(e.x, e.y, e.type === 'barrelBoom' ? '#ff6e3a' : '#ffb03a', e.radius || 175, 0.42);
          P.ring(e.x, e.y, '#fff2b0', (e.radius || 175) * 0.65, 0.28);
          P.burst(e.x, e.y, { count: 32, colors: ['#ff5a36', '#ffb03a', '#fff2b0', '#555555'], speed: 340, size: 5.5, life: 0.65, gravity: 180, shape: 3 });
          P.text(e.x, e.y - 28, e.type === 'barrelBoom' ? '爆桶!' : '连环爆!', { size: 22, color: '#ffe27a', life: 0.85 });
          this.addFx('fx_boom', e.x, e.y, (e.radius || 175) * 1.4, 0.42);
          this.shake = Math.max(this.shake, 7);
          if (app.sound.barrelBoom) app.sound.barrelBoom();
          app.vibrate('medium');
          break;
        case 'spitWarn':
          P.ring(e.x, e.y, '#8dff5e', 30, 0.35);
          break;
        case 'deflectAcid':
          P.text(e.x, e.y - 22, '反杀!', { size: 20, color: '#8dff5e', life: 0.75 });
          P.ring(e.x, e.y, '#8dff5e', 56, 0.28);
          P.burst(e.x, e.y, { count: 12, colors: ['#8dff5e', '#ffe27a', '#ffffff'], speed: 240, size: 3.5, life: 0.35 });
          this.shake = Math.max(this.shake, 5);
          if (app.sound.deflectShot) app.sound.deflectShot();
          app.vibrate('light');
          break;
        case 'deflectHit':
          P.burst(e.x, e.y, { count: 14, colors: ['#8dff5e', '#fff2a6'], speed: 260, size: 4, life: 0.4 });
          P.text(e.x, e.y - 16, '-' + Math.round(e.dmg), { size: 19, color: '#8dff5e', life: 0.65 });
          break;
        case 'pickup': {
          const map = { heal: ['+1 生命', '#ff7c8a'], charge: ['暴走 +28', '#8fe3ff'], magnet: ['全图磁铁!', '#ffe27a'], shield: ['护盾已就绪', '#68d4ff'] };
          const info = map[e.kind] || ['补给!', '#ffe27a'];
          P.text(e.x, e.y - 20, info[0], { size: 18, color: info[1], life: 0.9 });
          P.ring(e.x, e.y, info[1], 56, 0.35);
          if (e.kind === 'heal' && app.sound.heal) app.sound.heal();
          else if (app.sound.pickup) app.sound.pickup();
          app.vibrate('light');
          break;
        }
        case 'shieldBreak':
          P.text(e.x, e.y - 26, '护盾挡伤!', { size: 20, color: '#68d4ff', life: 0.9 });
          P.ring(e.x, e.y, '#68d4ff', 100, 0.4);
          P.burst(e.x, e.y, { count: 20, colors: ['#68d4ff', '#ffffff', '#bceeff'], speed: 260, size: 4, life: 0.45 });
          this.shake = Math.max(this.shake, 7);
          if (app.sound.shieldBreak) app.sound.shieldBreak();
          app.vibrate('medium');
          break;
        case 'arc':
          if (e.points && e.points.length > 1) {
            this.boltsFx.push({ points: e.points, life: 0.22, maxLife: 0.22 });
            if (app.sound.zap) app.sound.zap();
          }
          break;
        case 'melt':
          P.text(e.x, e.y - 28, '融化!', { size: 18, color: '#ff8a5a', life: 0.7 });
          P.burst(e.x, e.y, { count: 10, colors: ['#68d4ff', '#ff6e42', '#ffffff'], speed: 220, size: 3.5, life: 0.35 });
          if (app.sound.burn) app.sound.burn();
          break;
        case 'goldWave':
          P.ring(e.x, e.y, '#ffe27a', 320, 0.55);
          P.text(e.x, e.y - 28, '点金震荡!', { size: 22, color: '#ffe27a', life: 0.95 });
          if (app.sound.goldWave) app.sound.goldWave();
          break;
        case 'synergy':
          this.showToast('共鸣觉醒 · ' + e.name, e.color || '#ffe27a', true);
          P.ring(g.pivot.x, g.pivot.y, e.color || '#ffe27a', 260, 0.55);
          if (app.sound.synergy) app.sound.synergy();
          app.vibrate('medium');
          break;
        case 'perfectWave':
          this.showToast('无伤通关！+' + e.bonus + ' 金币', '#6fd66b');
          if (app.sound.perfectWave) app.sound.perfectWave();
          break;
        case 'reroll':
          if (app.sound.reroll) app.sound.reroll();
          break;
        // ---- 英雄进化 / 新僵尸 / Boss 事件 ----
        case 'heroEvolve':
          this.showToast('形态进化 · ' + e.name + '！', e.color || '#ffe27a', true);
          P.ring(e.x, e.y, e.color || '#ffe27a', 260, 0.6);
          P.ring(e.x, e.y, '#ffffff', 160, 0.35);
          P.burst(e.x, e.y, { count: 32, colors: [e.color || '#ffe27a', '#ffffff', '#ffd27a'], speed: 340, size: 5.5, life: 0.75, shape: 3 });
          this.shake = Math.max(this.shake, 9);
          this.freeze(0.03);
          if (app.sound.evolve) app.sound.evolve();
          app.vibrate('heavy');
          break;
        case 'godPulse':
          P.ring(e.x, e.y, '#ffe27a', 230, 0.45);
          P.ring(e.x, e.y, '#ffffff', 150, 0.28);
          this.shake = Math.max(this.shake, 5);
          if (app.sound.nova) app.sound.nova();
          break;
        case 'shieldBlock':
          P.text(e.x, e.y - 18, '格挡!', { size: 13, color: '#9ed8ff', life: 0.45 });
          P.burst(e.x, e.y, { count: 5, colors: ['#9ed8ff', '#dcd3c0'], speed: 160, size: 3, life: 0.22 });
          if (app.sound.shieldBlock) app.sound.shieldBlock();
          break;
        case 'zombieHeal':
          P.ring(e.x, e.y, '#6eff9a', e.radius || 160, 0.45);
          if (app.sound.healerPulse) app.sound.healerPulse();
          break;
        case 'ghostMiss':
          P.text(e.x, e.y - 16, '穿透', { size: 12, color: '#98f0ff', life: 0.4 });
          break;
        case 'eliteSpawn':
          this.showToast('精英来袭 · ' + e.name, e.color || '#ffe27a');
          P.ring(e.x, e.y, e.color || '#ffe27a', 95, 0.48);
          if (app.sound.bossSkill) app.sound.bossSkill();
          break;
        case 'bossSpawn':
          this.showToast('首领降临 · ' + e.name, e.color || '#ff6b5e', true);
          this.shake = Math.max(this.shake, 8);
          break;
        case 'critInferno':
          P.ring(e.x, e.y, '#ff6e3a', 120, 0.35);
          P.burst(e.x, e.y, { count: 14, colors: ['#ff5a36', '#ffe27a', '#ffffff'], speed: 240, size: 4, life: 0.42 });
          if (app.sound.burn) app.sound.burn();
          break;
        case 'stageObjBreak':
          P.ring(e.x, e.y, '#c47bff', 95, 0.4);
          P.burst(e.x, e.y, { count: 18, colors: ['#dcd3c0', '#c47bff', '#ffe27a'], speed: 260, size: 4.5, life: 0.55 });
          this.showToast('墓碑已摧毁！+6 金币', '#ffe27a');
          app.sound.clank(true);
          app.vibrate('light');
          break;
        case 'contractOffer':
          // 黑市契约不是首领来袭：以前这里放的是僵尸王出现的警报声，第 4 / 9 / 12 波听着像出了 Boss
          if (app.sound.uiTap) app.sound.uiTap();
          break;
        case 'contract':
          this.showToast('签下契约 · ' + e.name, e.color || '#c47bff', true);
          app.sound.levelUp();
          app.vibrate('medium');
          break;
        case 'overdriveReady':
          this.showToast('暴走就绪！点右下角释放', '#8fe3ff');
          app.sound.pickup && app.sound.pickup();
          break;
        case 'bossEnrage':
          this.showToast(e.name + ' 狂暴！', '#ff5a4e', true);
          P.ring(e.x, e.y, '#ff4d4d', 220, 0.55);
          P.burst(e.x, e.y, { count: 28, colors: ['#ff4d4d', '#ffb03a', '#ffffff'], speed: 320, size: 5.5, life: 0.6 });
          this.shake = Math.max(this.shake, 11);
          if (app.sound.bossEnrage) app.sound.bossEnrage();
          app.vibrate('heavy');
          break;
        case 'bossCharge':
          P.burst(e.x, e.y, { count: 16, colors: [e.color || '#ff7a45', '#ffe27a'], speed: 240, size: 4.5, life: 0.4 });
          this.shake = Math.max(this.shake, 6);
          if (app.sound.bossSkill) app.sound.bossSkill();
          break;
        case 'bossBlink':
          P.ring(e.ox, e.oy, e.color || '#c47bff', 70, 0.35);
          P.ring(e.x, e.y, e.color || '#c47bff', 90, 0.4);
          if (app.sound.bossSkill) app.sound.bossSkill();
          break;
        case 'swordFire':
          P.ring(e.x, e.y, '#68f2e8', 32, 0.2);
          P.burst(e.x, e.y, { count: 4, colors: ['#68f2e8', '#ffffff'], speed: 120, size: 2.5, life: 0.2 });
          if (app.sound.shoot) app.sound.shoot();
          break;
        case 'glaiveThrow':
          P.ring(e.x, e.y, '#ffd966', 44, 0.26);
          if (app.sound.whoosh) app.sound.whoosh(2400);
          break;
        case 'orbitBurst':
          P.ring(e.x, e.y, '#78d8ff', 175 * playScale(app), 0.38);
          P.ring(e.x, e.y, '#ffffff', 120 * playScale(app), 0.22);
          this.shake = Math.max(this.shake, 4.5);
          if (app.sound.zap) app.sound.zap();
          app.vibrate('light');
          break;
        case 'beamFire':
          P.ring(e.x, e.y, '#64d8ff', 28, 0.18);
          this.shake = Math.max(this.shake, 2.2);
          if (app.sound.zap) app.sound.zap();
          break;
        case 'droneMark':
          P.ring(e.x, e.y, '#7ce8ff', 68, 0.3);
          if (app.sound.pickup) app.sound.pickup();
          break;
        case 'droneFire':
          if (app.sound.shoot && Math.random() < 0.45) app.sound.shoot();
          break;
        case 'mineDrop':
          P.ring(e.x, e.y, '#ff8a4c', 36, 0.25);
          if (app.sound.uiTap) app.sound.uiTap();
          break;
        case 'mineBoom':
          P.ring(e.x, e.y, '#ff6e3a', e.radius || 138, 0.36);
          P.burst(e.x, e.y, { count: 22, colors: ['#ff6e3a', '#ffe27a', '#ffffff'], speed: 290, size: 5, life: 0.52, gravity: 140 });
          this.addDecal(e.x, e.y, 34 * playScale(app), 7);
          this.shake = Math.max(this.shake, 6.5);
          if (app.sound.barrelBoom) app.sound.barrelBoom();
          app.vibrate('medium');
          break;
        case 'mineWave':
          P.ring(g.pivot.x, g.pivot.y, '#ffe27a', 150, 0.32);
          if (app.sound.nova) app.sound.nova();
          break;
        case 'ultReady':
          this.showToast((e.ad ? '广告解锁成功！' : '大招充能已满！') + e.name, e.color || '#ffe27a', true);
          if (app.sound.levelUp) app.sound.levelUp();
          app.vibrate('medium');
          break;
        case 'ultCast':
          P.ring(e.x, e.y, e.color || '#ffe27a', 480, 0.72);
          P.ring(e.x, e.y, '#ffffff', 300, 0.45);
          P.burst(e.x, e.y, { count: 48, colors: [e.color || '#ffe27a', '#ffffff', '#ffd27a'], speed: 490, size: 6.2, life: 0.78, shape: 3 });
          this.shake = Math.max(this.shake, 16);
          this.freeze(0.06);
          if (app.sound.nova) app.sound.nova();
          if (app.sound.overdrive) app.sound.overdrive();
          app.vibrate('heavy');
          break;
        case 'ultImpact':
          P.ring(e.x, e.y, e.color || '#ffe27a', Math.min(180, (e.r || 90) * 0.9), e.big ? 0.38 : 0.24);
          P.burst(e.x, e.y, { count: e.big ? 16 : 6, colors: [e.color || '#ffe27a', '#ffffff'], speed: e.big ? 300 : 180, size: e.big ? 4.5 : 3, life: e.big ? 0.45 : 0.24 });
          if (e.big) {
            this.shake = Math.max(this.shake, 7.5);
            this.addDecal(e.x, e.y, 32 * playScale(app), 7);
            if (app.sound.barrelBoom) app.sound.barrelBoom();
          } else if (e.id === 'beam' && app.sound.zap) app.sound.zap();
          break;
      }
    }
    g.events.length = 0;
  }

  showToast(text, color, big, sub) { this.toast = { text, color: color || '#fff3d6', t: 0, big: !!big, sub: sub || '' }; }

  // 播一张特效贴图。贴图缺失时 drawSwing 会跳过它，粒子效果不受影响。
  // from 是刚出现时的大小比例（默认 0.4），全垒打那种要从很小扩到全场的用更小的值
  addFx(key, x, y, size, life, from) {
    if (this.fx.length > 40) this.fx.shift();
    this.fx.push({ key, x, y, size, life, t: 0, rot: Math.random() * Math.PI * 2, from: from || 0.4 });
  }

  addDecal(x, y, r, life) {
    if (this.decals.length > 26) this.decals.shift();
    this.decals.push({ x, y, r: r || 26, life: life || 8, maxLife: life || 8, rot: Math.random() * Math.PI * 2 });
  }

  updateFx(dt) {
    const list = this.fx;
    for (let i = list.length - 1; i >= 0; i--) {
      list[i].t += dt;
      if (list[i].t >= list[i].life) list.splice(i, 1);
    }
    if (this.decals) {
      for (let i = this.decals.length - 1; i >= 0; i--) {
        this.decals[i].life -= dt;
        if (this.decals[i].life <= 0) this.decals.splice(i, 1);
      }
    }
    if (this.boltsFx) {
      for (let i = this.boltsFx.length - 1; i >= 0; i--) {
        this.boltsFx[i].life -= dt;
        if (this.boltsFx[i].life <= 0) this.boltsFx.splice(i, 1);
      }
    }
  }

  // 一局结束：还能看视频复活时只弹复活面板；这一局真正结束时才记账并弹出结算。
  // 复活后对局会继续，所以不能在这里就写存档，否则同一局会被记两次。
  finish() {
    if (this.overlay) return;
    const app = this.app;
    const g = this.game;
    if (g.state === 'won') {
      app.sound.win();
      this.settle();
      return;
    }
    app.sound.lose();
    if (this.mode !== 'goldrush' && !this.reviveUsed && app.platform.hasRewardedAd()) {
      this.result = { won: g.cleared, wave: g.wave, kills: g.stats.kills, level: g.level, coins: Math.round(g.coinCount), maxCombo: g.maxCombo, achievements: [], mode: this.mode };
      this.overlay = 'revive';
      return;
    }
    this.settle();
  }

  // 真正结束这一局：写入存档、上报排行榜、弹出结算
  settle() {
    const app = this.app;
    const g = this.game;
    const prevBest = app.save.data.bestWave || 0;
    let extraCoins = 0, extraGems = 0;
    const lines = [];
    if (this.mode === 'bossrush') {
      const def = SPECIAL_MODES.bossrush;
      const slain = g.bossRushWon ? g.bossRushTotal : g.bossRushIdx;
      extraCoins = slain * def.bossCoins + (g.bossRushWon ? def.clearCoins : 0);
      extraGems = slain * def.bossGems + (g.bossRushWon ? def.clearGems : 0);
      const st = app.meta.modeState(Date.now());
      if (slain > (st.bossrushBest || 0)) st.bossrushBest = slain;
      if (g.bossRushWon) st.bossrushCleared = true;
      if (extraGems > 0) app.save.addGems(extraGems);
      lines.push({ icon: 'trophy', color: g.bossRushWon ? '#6fd66b' : '#ffe27a', text: (g.bossRushWon ? '首领讨伐全通！' : '击败 ' + slain + '/' + g.bossRushTotal + ' 首领') + ' · 奖励 +' + extraGems + ' 钻' });
    }
    const res = app.meta.finishRun({
      wave: g.wave, kills: g.stats.kills, crits: g.stats.crits, bounces: g.stats.bounces,
      bosses: g.stats.bosses, maxCombo: g.maxCombo, coins: g.coinCount + extraCoins, won: g.cleared,
      relics: g.stats.relics, pickups: g.stats.pickups, shells: g.stats.shells,
      synergies: g.stats.synergies || 0, contracts: g.stats.contracts || 0,
      specialRuns: (this.mode === 'bossrush' || this.mode === 'goldrush') ? 1 : 0,
      seed: this.seed, fair: this.mode !== 'normal', difficulty: this.difficulty,
      relicsSeen: Object.keys(g.seenRelics || {}),
      zombiesSeen: Object.keys(g.seenZombies || {}),
      bossesSeen: Object.keys(g.seenBosses || {}),
    });
    if (this.mode === 'goldrush') {
      const st = app.meta.modeState(Date.now());
      const hauled = Math.round(res.coins);
      if (hauled > (st.goldrushBest || 0)) { st.goldrushBest = hauled; app.save.mark(); app.save.save(); }
      lines.push({ icon: 'coin', color: '#ffe27a', text: '淘金狂潮结束 · 累计搜刮 ' + hauled + ' 金币' });
    }
    this.particles.clear();
    const isNewBest = this.mode === 'normal' && g.wave > prevBest && g.wave >= 2;
    this.result = {
      won: g.cleared, wave: g.wave, kills: g.stats.kills, level: g.level,
      coins: res.coins, maxCombo: g.maxCombo, achievements: res.achievements,
      mode: this.mode, difficulty: this.difficulty, seed: this.seed, isNewBest,
      maxHit: g.stats.maxHit || 0,
      chainKills: g.stats.chainKills || 0,
      heroFormName: (g.heroForm && g.heroForm.name) || '觉醒脑核',
      bossRushSlain: g.bossRushWon ? g.bossRushTotal : g.bossRushIdx,
      bossRushTotal: g.bossRushTotal,
      bossRushWon: !!g.bossRushWon,
    };
    if (isNewBest) {
      lines.push({ icon: 'star', color: '#ffe27a', text: '历史新纪录！第 ' + g.wave + ' 波' });
    }
    if (res.firstClearGems > 0) {
      lines.push({ icon: 'gem', color: '#68d4ff', text: '首通「' + DIFFICULTY_BY_ID[this.difficulty].name + '」奖励 +' + res.firstClearGems + ' 钻石！' });
    }
    const hl = [];
    if (g.stats.whips > 0) hl.push('甩鞭' + g.stats.whips);
    if (g.stats.deflects > 0) hl.push('反杀' + g.stats.deflects);
    if (g.stats.barrels > 0) hl.push('爆桶' + g.stats.barrels);
    if (g.stats.ults > 0) hl.push('大招' + g.stats.ults);
    if (g.stats.perfectWaves > 0) hl.push('无伤' + g.stats.perfectWaves + '波');
    if (hl.length) {
      lines.push({ icon: 'bolt', color: '#ffe27a', text: hl.join(' · ') });
    }
    if (res.achievements && res.achievements.length) {
      const a = res.achievements[0];
      lines.push({ icon: 'trophy', color: '#6fd66b', text: '新成就：' + a.name + (res.achievements.length > 1 ? ' 等 ' + res.achievements.length + ' 项' : '') });
    }
    // 每日挑战：更新今天的最好成绩，刷新时发奖励
    if (this.mode === 'daily') {
      const daily = dailyFinish(app.save, g.wave, g.cleared, Date.now());
      this.result.daily = daily;
      app.platform.setLeaderboardScore('daily_' + Save.dayKey(), daily.best);
      lines.push({ icon: 'star', color: '#ffe27a', text: daily.improved ? '今日最好 第 ' + daily.best + ' 波 · 奖励 +' + daily.reward : '今日最好 第 ' + daily.best + ' 波' });
    }
    // 好友挑战：超过好友的波次就算挑战成功
    if (this.mode === 'challenge' && this.target > 0) {
      const passed = settleChallenge(app.save, g.wave);
      this.result.challenge = { target: this.target, passed };
      app.save.save();
      lines.push(passed
        ? { icon: 'trophy', color: '#6fd66b', text: '挑战成功！超过了好友的第 ' + this.target + ' 波' }
        : { icon: 'bolt', color: '#ff9a8a', text: '还差 ' + (this.target - g.wave + 1) + ' 波超过好友' });
    }
    this.result.lines = lines;
    // 只有普通对局的成绩进历史最高榜
    if (this.mode === 'normal') app.platform.setLeaderboardScore('best_wave', app.save.data.bestWave);
    this.overlay = 'result';
  }

  revive() {
    const app = this.app;
    app.platform.showRewardedAd().then(ok => {
      if (this.app.currentName !== 'play' || this.overlay !== 'revive') return;
      if (!ok) { this.showToast('视频没有看完，无法复活'); return; }
      this.reviveUsed = true;
      this.game.revive();
      this.overlay = null;
      this.showToast('复活了，继续战斗', '#6fd66b');
      app.sound.levelUp();
    });
  }

  doubleCoins() {
    const app = this.app;
    app.platform.showRewardedAd().then(ok => {
      if (this.app.currentName !== 'play' || this.overlay !== 'result' || !this.result) return;
      if (!ok) { this.showToast('视频没有看完，金币没有翻倍'); return; }
      app.save.addCoins(this.result.coins);
      app.save.save();
      this.result.coins *= 2;
      this.doubled = true;
      app.sound.coin();
    });
  }

  shareResult() {
    const app = this.app;
    const res = this.result;
    const card = app.meta.shareCard();
    if (res) {
      card.title = challengeTitle(res.wave);
      // 分享链接里带上这一局的种子：好友点开就能打完全相同的一局僵尸。
      // 每日挑战的种子只对当天的挑战有效，链接里不带，免得好友用天赋去打「同一局」
      card.query = this.mode === 'daily' ? '' : buildChallengeQuery(res.wave, this.seed);
    }
    app.platform.share(card).then(ok => {
      if (this.app.currentName !== 'play' || this.overlay !== 'result') return;
      // ok 为 null 表示微信没有回调，不知道有没有真的分享出去：提示里只说链接已经带上
      this.showToast(ok === false ? '分享没有完成' : '已带上挑战链接，好友点开就能打同一局', ok === false ? '#ff9a8a' : '#6fd66b');
    });
  }

  watchAdForUlt() {
    const app = this.app;
    const g = this.game;
    if (this.adWaiting || !g) return;
    this.adWaiting = true;
    this.touch = null; this.stick = null; this.altTouch = null;
    if (g.setAltMove) g.setAltMove(0, 0);
    g.release();
    app.platform.showRewardedAd().then(ok => {
      this.adWaiting = false;
      if (this.app.currentName !== 'play' || this.game !== g || g.state !== 'aim') return;
      if (!ok) { this.showToast('视频没有看完，未解锁大招'); return; }
      if (g.grantUltAd()) this.handleEvents();
    });
  }

  leaveAfterRun() {
    const app = this.app;
    app.go('home');
    app.platform.showInterstitial(120000);
  }

  saveTutorial() {
    const app = this.app;
    if (app.save.data.tutorialDone) return;
    app.save.data.tutorialDone = true;
    app.save.save();
  }

  // 弹层上各个按钮此刻的位置，供自动化测试与绘制使用
  rects() { return overlayRects(this); }
  choiceBoxes() { return choiceRects(this); }
  choiceMaxScroll() { return attrMaxScroll(this); }
  choiceBand() { return attrBand(this); }

  // ---- 输入 ----
  onPress(x, y) {
    const app = this.app;
    const g = this.game;
    this.press = null;
    // 升级界面里的列表：记下按下时的位置，用来区分「滑动列表」和「点选卡片」
    this.drag = null;
    if (this.overlay) {
      if (this.overlay === 'pause' && g && g.stats && inside(pauseOverdriveRect(this), x, y)) { this.press = 'toggleOd'; return; }
      this.press = hitOverlay(this, x, y);
      return;
    }
    if (g.state === 'levelup' || g.state === 'bossChoice') {
      const canAdReroll = g.state === 'levelup' && g.rerolls === 0 && g.adRerollsLeft > 0 && app.platform.hasRewardedAd();
      if (g.state === 'levelup' && (g.rerolls > 0 || canAdReroll) && inside(rerollRect(this), x, y)) {
        this.press = g.rerolls > 0 ? 'reroll' : 'adReroll';
        return;
      }
      this.press = hitChoice(this, x, y);
      // 只有没点在卡片上时才可能是滑动列表；点在卡片上时按下即选中项，小幅抖动不算滑动
      this.drag = { x, y, scroll: this.attrScroll || 0, moved: false };
      return;
    }
    const pause = pauseRect(this);
    if (inside(pause, x, y)) { this.press = 'pause'; return; }
    // 手动暴走按钮
    if (g.overdriveMode === 'manual' && g.overdrive <= 0 && g.charge >= 100 && inside(overdriveBtnRect(this), x, y)) {
      this.press = 'overdrive';
      return;
    }
    // 满屏大招按钮（有次数可释放；无次数且支持激励视频的非公平模式可看广告解锁 1 次）
    const fairMode = this.mode === 'daily' || this.mode === 'challenge';
    const canUltAd = !fairMode && g.ultCharges <= 0 && g.ultAdLeft > 0 && app.platform.hasRewardedAd();
    if (!g.ultActive && (g.ultCharges > 0 || canUltAd) && inside(ultBtnRect(this), x, y)) {
      this.press = 'ult';
      return;
    }
    // 非阻塞黑市契约横幅点击判定
    const cr = contractRects(this);
    if (cr) {
      if (inside(cr.close, x, y)) { this.press = 'contractClose'; return; }
      for (const card of cr.cards) {
        if (inside(card, x, y)) { this.press = 'contract:' + card.id; return; }
      }
    }
    // 其余任何位置：链锤按住握住支点；飞剑/回旋/星环立刻触发点按技，拖动超过阈值再切走位
    this.started = true;
    this.touch = { x, y };
    if (this.weaponType !== 'flail') {
      this.stick = null;
      this.altTouch = { sx: x, sy: y, x, y, dragged: false };
      g.holding = true;
      g.fireAtScreen(x, this.clampTouchY(y));
      const gap = this.weaponType === 'sword' ? 0.16 : this.weaponType === 'beam' ? (g.overdrive > 0 ? 0.12 : 0.20) : this.weaponType === 'mine' ? 0.42 : 0.28;
      this.altFireCd = gap / g.fireRateMult;
      this.handleEvents();
    } else if (this.control === 'stick') {
      this.stick = { x, y, dx: 0, dy: 0, t: 0 };
      g.setStick(0, 0);
    } else {
      this.stick = null;
      g.setPointer(x, this.clampTouchY(y));
    }
    if (this.guide === 1) this.guide = 2;
  }

  onWheel(dy) {
    if (!this.game || this.game.state !== 'levelup' || this.overlay) return;
    const max = attrMaxScroll(this);
    if (max <= 0) return;
    this.attrScroll = Math.max(0, Math.min(max, (this.attrScroll || 0) + dy * 0.65));
  }

  onMove(x, y) {
    // 升级界面里上下拖动：滚动属性列表
    if (this.drag && this.game.state === 'levelup') {
      const dy = y - this.drag.y;
      if (Math.abs(dy) > 8) this.drag.moved = true;
      this.attrScroll = this.drag.scroll - dy;
      const max = attrMaxScroll(this);
      if (this.attrScroll < 0) this.attrScroll = 0;
      if (this.attrScroll > max) this.attrScroll = max;
      if (this.drag.moved) this.press = null;
      return;
    }
    // 只有按住时移动才算拖动支点 / 非链锤走位
    if (!this.touch) return;
    this.touch.x = x; this.touch.y = y;
    if (this.weaponType !== 'flail' && this.altTouch) {
      this.altTouch.x = x; this.altTouch.y = y;
      const dx = x - this.altTouch.sx, dy = y - this.altTouch.sy;
      if (Math.hypot(dx, dy) >= 12) {
        this.altTouch.dragged = true;
        this.game.setAltMove(dx, dy);
      }
      return;
    }
    if (this.stick) {
      const st = this.stick;
      const R = this.stickRadius();
      let dx = x - st.x, dy = y - st.y;
      const len = Math.hypot(dx, dy);
      if (len > R) { dx *= R / len; dy *= R / len; }
      st.dx = dx; st.dy = dy;
    }
  }

  onRelease(x, y) {
    const app = this.app;
    const g = this.game;
    const p = this.press;
    this.press = null;
    this.drag = null;
    this.touch = null;
    this.stick = null;
    this.altTouch = null;
    if (g.setAltMove) g.setAltMove(0, 0);
    g.release();

    if (this.overlay) {
      if (p === 'toggleOd' && this.overlay === 'pause' && inside(pauseOverdriveRect(this), x, y)) {
        const next = g.overdriveMode === 'manual' ? 'auto' : 'manual';
        g.overdriveMode = next;
        app.save.data.settings.overdriveMode = next;
        app.save.mark(); app.save.save();
        app.sound.uiTap();
        this.showToast(next === 'manual' ? '暴走已切换为手动释放' : '暴走已切换为自动释放', '#8fe3ff');
        return;
      }
      if (p && hitOverlay(this, x, y) === p) {
        app.sound.uiTap();
        if (p === 'resume') { this.overlay = null; app.sound.uiBack(); }
        else if (p === 'again') {
          this.saveTutorial();
          // 每日挑战和特色模式有每日次数限制：回到对应入口页
          if (this.mode === 'daily') app.go('daily');
          else if (this.mode === 'bossrush' || this.mode === 'goldrush') app.go('modes');
          else this.enter(this.runParams);
        }
        else if (p === 'home') {
          if (this.overlay === 'result') this.leaveAfterRun();
          else { this.saveTutorial(); app.go('home'); }
        }
        else if (p === 'double') this.doubleCoins();
        else if (p === 'share') this.shareResult();
        else if (p === 'revive') this.revive();
        else if (p === 'giveup') { this.settle(); app.sound.uiBack(); }
      }
      return;
    }
    if (p === 'pause') { if (inside(pauseRect(this), x, y)) { app.sound.uiTap(); this.overlay = 'pause'; } return; }
    if (p === 'overdrive') {
      if (inside(overdriveBtnRect(this), x, y) && g.triggerOverdrive()) this.handleEvents();
      return;
    }
    if (p === 'ult') {
      if (!inside(ultBtnRect(this), x, y) || g.ultActive) return;
      if (g.ultCharges > 0) {
        if (g.castUltimate()) this.handleEvents();
        return;
      }
      const fairMode = this.mode === 'daily' || this.mode === 'challenge';
      if (!fairMode && g.ultAdLeft > 0 && app.platform.hasRewardedAd()) {
        this.watchAdForUlt();
      }
      return;
    }
    if (p === 'contractClose') { g.dismissContract(); app.sound.uiBack(); return; }
    if (p && p.indexOf('contract:') === 0) {
      const cid = p.slice(9);
      if (g.acceptContract(cid)) this.handleEvents();
      return;
    }
    // 升级界面是在击杀时突然弹出的，这时手指往往还按在屏幕上。
    // 这一下松手只是因为弹出了界面，不算点击，更不能当成选中了手指底下那张卡片
    if (p === 'reroll' && g.state === 'levelup') {
      if (inside(rerollRect(this), x, y) && g.rerollChoices()) {
        app.vibrate('light');
        this.handleEvents();
      }
      return;
    }
    if (p === 'adReroll' && g.state === 'levelup') {
      if (inside(rerollRect(this), x, y)) {
        app.sound.uiTap();
        app.platform.showRewardedAd().then(ok => {
          if (this.app.currentName !== 'play' || this.game.state !== 'levelup') return;
          if (!ok) { this.showToast('视频没有看完，未刷新强化'); return; }
          if (this.game.grantAdRerollAndRoll()) {
            app.vibrate('medium');
            this.handleEvents();
            this.showToast('已刷新强化选项！', '#ffe27a');
          }
        });
      }
      return;
    }
    if (p && (g.state === 'levelup' || g.state === 'bossChoice')) {
      if (hitChoice(this, x, y) === p) {
        app.sound.uiTap();
        if (g.state === 'levelup') g.pickRelic(p);
        else g.pickBossRelic(p);
      }
    }
  }
}

// ---- 绘制 ----
import { drawSwing, drawCombo, drawSwingGuide, drawFingerHint, drawClearBanner, drawResumeHint, drawPlayToast, drawStick, drawOverdriveBtn, drawUltBtn, drawUltBanner, drawContractBanner } from './swingDraw.js';
import { drawChoices, drawBossChoice, drawPause, drawResult, drawRevive } from './playOverlays.js';

SwingScene.prototype.draw = function (ctx) {
  const g = this.game;
  drawSwing(ctx, this);
  if (!this.overlay && g.state !== 'levelup' && g.state !== 'bossChoice') {
    drawCombo(ctx, this);
    // 通关横幅和新手引导在同一位置：横幅出现的那几秒先不画引导
    if (this.guide === 1 && !(this.clearBanner > 0)) drawSwingGuide(ctx, this);
    drawFingerHint(ctx, this);
    drawClearBanner(ctx, this);
    drawResumeHint(ctx, this);
    drawStick(ctx, this);
    drawUltBanner(ctx, this);
    drawUltBtn(ctx, this);
    drawOverdriveBtn(ctx, this);
    drawContractBanner(ctx, this);
  }
  if (g.state === 'levelup') drawChoices(ctx, this);
  else if (g.state === 'bossChoice') drawBossChoice(ctx, this);
  if (this.overlay === 'pause') drawPause(ctx, this);
  else if (this.overlay === 'result') drawResult(ctx, this);
  else if (this.overlay === 'revive') drawRevive(ctx, this);
  // 提示文字画在最上层
  drawPlayToast(ctx, this);
};
