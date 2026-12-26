// 《向僵尸抡锤》的对局画面：夜空里的荒地、铁链与链锤、涌来的僵尸、爆炸与金币雨。
// 入口是 drawSwing(ctx, scene)，由场景每帧调用。

import { C, font } from '../ui/theme.js';
import { roundRect, outlinedText, progressBar, glassButton, woodPanel } from '../ui/widgets.js';
import { drawIcon } from '../ui/icons.js';
import { SWING, BALL_EFFECT_INFO, CONTRACT_BY_ID, HERO_SKIN_BY_ID, BOSS_DEFS, WEAPON_TYPES, ULTIMATES } from '../game/data.js';
import { xpNeed } from '../game/swing.js';
import { stageOf } from '../game/stages.js';
import { pauseRect, playScale, overdriveBtnRect, ultBtnRect, contractRects } from './playLayout.js';

function hue(h, s, l, a) {
  return 'hsla(' + (h | 0) + ',' + (s == null ? 85 : s) + '%,' + (l == null ? 60 : l) + '%,' + (a == null ? 1 : a) + ')';
}

function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || '');
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [255, 176, 58];
}

// 数值兜底：测试里会手工塞只有 id/x/y/vx/vy/hp/r/boss/dead/hue/hitFlash 的弹幕，
// 别的字段（kind、phase、timer、aim、summon、shell、maxShell、fresh、maxHp）都可能没有。
// 缺什么都不能让画布收到 NaN
function num(v, d) { return typeof v === 'number' && isFinite(v) ? v : d; }

// ---- 贴图 ----
// 有贴图时，僵尸、链锤、脑子整张画成图；贴图还没加载好或加载失败时，用下面原有的程序化画法。
// 贴图里的僵尸头朝右，往左走时水平翻转。
function assetOf(scene, key) {
  const app = scene && scene.app;
  return app && app.assets ? app.assets.get(key) : null;
}

// 白色剪影：受击闪白时盖在贴图上。按图片对象缓存，每张图只生成一次；平台不支持离屏画布时返回 null
const silhouettes = new WeakMap();
function silhouetteOf(scene, img) {
  let c = silhouettes.get(img);
  if (c !== undefined) return c;
  c = null;
  const platform = scene && scene.app && scene.app.platform;
  if (platform && platform.createOffscreen) {
    const off = platform.createOffscreen(img.width, img.height);
    const octx = off ? off.getContext('2d') : null;
    if (octx) {
      octx.drawImage(img, 0, 0);
      octx.globalCompositeOperation = 'source-in';
      octx.fillStyle = '#ffffff';
      octx.fillRect(0, 0, img.width, img.height);
      c = off;
    }
  }
  silhouettes.set(img, c);
  return c;
}

// 一只贴图僵尸。画在已经平移到僵尸中心的画布上；h 是整张图的高度（由碰撞半径折算），图心对准中心。
// 去掉了带 AI 杂物的 *_hit 贴图，改为干净的弹性挤压 + 受击后坐偏移 + 纯白剪影闪白 + 柔和径向接触阴影。
function drawZombieSprite(ctx, scene, sh, img, r, ang, h) {
  const t = num(scene.t, 0);
  const ph = t * 7 + num(sh.id, 0) * 0.7;
  const flash = num(sh.hitFlash, 0);
  const w = h * img.width / img.height;
  // 朝向：方向接近上下时保持上一次朝向，免得来回闪
  const c = Math.cos(ang);
  if (c > 0.2) sh._face = 1; else if (c < -0.2) sh._face = -1;
  const face = sh._face || 1;
  const bob = Math.abs(Math.sin(ph)) * r * 0.14;
  // 柔和径向接触阴影：贴地更自然，不再是一枚生硬黑椭圆
  const shR = w * (0.36 - bob / Math.max(10, h) * 0.15);
  const sg = ctx.createRadialGradient(0, h * 0.44, shR * 0.1, 0, h * 0.44, shR);
  sg.addColorStop(0, 'rgba(6,4,12,0.46)');
  sg.addColorStop(0.65, 'rgba(6,4,12,0.18)');
  sg.addColorStop(1, 'rgba(6,4,12,0)');
  ctx.fillStyle = sg;
  ctx.beginPath(); ctx.ellipse(0, h * 0.44, shR, Math.max(2, r * 0.22), 0, 0, Math.PI * 2); ctx.fill();

  ctx.save();
  // 受击弹性后坐与挤压变形（保留原本干净可爱的角色造型）
  const recoil = flash > 0 ? (flash / 0.12) * r * 0.16 : 0;
  ctx.translate(-Math.cos(ang) * recoil, -Math.sin(ang) * recoil - bob);
  // 狂奔僵尸冲出去时身体前倾
  ctx.rotate(Math.sin(ph) * 0.08 + (sh.phase === 'dash' ? 0.26 * face : 0));
  const sq = flash > 0 ? 1 + (flash / 0.12) * 0.16 : 1 + Math.sin(ph * 2) * 0.03;
  ctx.scale(face * (flash > 0 ? 2 - sq * 0.92 : sq), flash > 0 ? sq : 2 - sq);
  ctx.drawImage(img, -w / 2, -h / 2, w, h);
  if (flash > 0) {
    const sil = silhouetteOf(scene, img);
    if (sil) {
      ctx.globalAlpha = Math.min(0.88, (flash / 0.12) * 0.85);
      ctx.drawImage(sil, -w / 2, -h / 2, w, h);
      ctx.globalAlpha = 1;
    }
  }
  ctx.restore();
}

// 全程序化发光特效：彻底替代带黑粗边/错位五官的漫画贴图（fx_hit / fx_boom / fx_bite / fx_nova）。
// 使用 lighter 叠加混合，让光效自然融入暗色场地，不再有“硬贴上去的贴纸感”。
function drawFx(ctx, scene) {
  const list = scene.fx;
  if (!list || !list.length) return;
  for (const f of list) {
    const k = Math.max(0, Math.min(1, num(f.t, 0) / Math.max(0.01, num(f.life, 0.2))));
    const ease = 1 - (1 - k) * (1 - k);
    const fade = Math.max(0, 1 - k * k);
    const sz = Math.max(4, num(f.size, 48));
    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.rotate(num(f.rot, 0));
    if (f.key === 'fx_bite') {
      // 干净利落的猩红利爪划痕（无滑稽眼睛嘴巴！）
      ctx.globalAlpha = Math.max(0, 1 - k);
      ctx.lineCap = 'round';
      for (let i = -1; i <= 1; i++) {
        const oy = i * sz * 0.17;
        const len = sz * (0.42 + ease * 0.28) * (i === 0 ? 1.15 : 0.92);
        const w = Math.max(1.5, sz * 0.08 * (1 - k * 0.65));
        ctx.strokeStyle = 'rgba(255,60,72,0.85)';
        ctx.lineWidth = w * 1.6;
        ctx.beginPath();
        ctx.moveTo(-len * 0.55, oy - sz * 0.12);
        ctx.quadraticCurveTo(0, oy - sz * 0.02, len * 0.55, oy + sz * 0.14);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,214,210,0.95)';
        ctx.lineWidth = w * 0.55;
        ctx.stroke();
      }
    } else if (f.key === 'fx_hit') {
      // 锋利的命中耀斑 + 十字星芒 + 飞散火花
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = fade;
      const r = sz * (0.4 + ease * 0.45);
      const rg = ctx.createRadialGradient(0, 0, r * 0.05, 0, 0, r);
      rg.addColorStop(0, 'rgba(255,252,230,0.95)');
      rg.addColorStop(0.45, 'rgba(255,196,86,0.62)');
      rg.addColorStop(1, 'rgba(255,120,30,0)');
      ctx.fillStyle = rg;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,248,214,0.92)';
      ctx.lineWidth = Math.max(1.2, sz * 0.045 * (1 - k));
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r * 0.18, Math.sin(a) * r * 0.18);
        ctx.lineTo(Math.cos(a) * r * (0.9 + ease * 0.4), Math.sin(a) * r * (0.9 + ease * 0.4));
        ctx.stroke();
      }
    } else if (f.key === 'fx_nova') {
      // 全垒打金色冲击波环
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.max(0, 1 - k);
      const from = Math.max(0.05, num(f.from, 0.06));
      const r = sz * 0.5 * (from + (1 - from) * ease);
      ctx.strokeStyle = 'rgba(255,230,130,0.88)';
      ctx.lineWidth = Math.max(2, 18 * (1 - k));
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.92)';
      ctx.lineWidth = Math.max(1, 5 * (1 - k));
      ctx.beginPath(); ctx.arc(0, 0, r * 0.94, 0, Math.PI * 2); ctx.stroke();
    } else {
      // 柔和的火焰/能量爆绽（fx_boom）：体积光晕 + 双层冲击波 + 余烬
      ctx.globalCompositeOperation = 'lighter';
      const r = sz * (0.34 + ease * 0.62);
      ctx.globalAlpha = Math.max(0, (1 - k) * 0.95);
      const fg = ctx.createRadialGradient(0, 0, r * 0.06, 0, 0, r);
      fg.addColorStop(0, 'rgba(255,252,226,0.95)');
      fg.addColorStop(0.32, 'rgba(255,190,74,0.82)');
      fg.addColorStop(0.68, 'rgba(255,82,34,0.38)');
      fg.addColorStop(1, 'rgba(255,40,12,0)');
      ctx.fillStyle = fg;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,228,150,' + (fade * 0.8).toFixed(2) + ')';
      ctx.lineWidth = Math.max(1.2, 4.5 * (1 - k));
      ctx.beginPath(); ctx.arc(0, 0, r * (0.85 + ease * 0.3), 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  }
}

// 地面氛围微尘/火星（按关卡色系漂浮，纯数学确定性位置，无需额外对象池）
const STAGE_ATMOSPHERE = {
  bg_wasteland: { tint: 'rgba(180,118,52,0.08)', mote: '#ffd89a', edgeGlow: 'rgba(255,176,82,0.18)' },
  bg_graveyard: { tint: 'rgba(56,168,148,0.10)', mote: '#8ef5dc', edgeGlow: 'rgba(92,224,188,0.18)' },
  bg_street: { tint: 'rgba(104,132,196,0.09)', mote: '#ffdf9e', edgeGlow: 'rgba(128,168,255,0.16)' },
  bg_castle: { tint: 'rgba(196,58,64,0.11)', mote: '#ff8a6b', edgeGlow: 'rgba(255,90,96,0.20)' },
};

function drawAmbientMotes(ctx, scene, s) {
  const g = scene.game;
  const v = g.world ? g.view : g.field;
  const w = Math.max(200, v.right - v.left);
  const h = Math.max(200, v.bottom - v.top);
  const t = num(scene.t, 0);
  const atm = STAGE_ATMOSPHERE[stageOf(g.wave).key] || STAGE_ATMOSPHERE.bg_wasteland;
  ctx.save();
  ctx.fillStyle = atm.mote;
  for (let i = 0; i < 16; i++) {
    const seed = i * 137.5;
    const x = v.left + (((seed * 7.3 + t * (12 + (i % 5) * 3)) % w) + w) % w;
    const y = v.top + (((seed * 13.7 - t * (8 + (i % 4) * 4)) % h) + h) % h;
    const a = 0.14 + 0.22 * (0.5 + 0.5 * Math.sin(t * 1.8 + i));
    ctx.globalAlpha = a;
    ctx.beginPath();
    ctx.arc(x, y, (1.2 + (i % 3) * 0.7) * s, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawDecals(ctx, list) {
  if (!list || !list.length) return;
  for (const d of list) {
    const k = Math.max(0, Math.min(1, d.life / Math.max(0.01, d.maxLife)));
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.rotate(num(d.rot, 0));
    const rg = ctx.createRadialGradient(0, 0, d.r * 0.12, 0, 0, d.r);
    rg.addColorStop(0, 'rgba(10,7,14,' + (0.48 * k).toFixed(3) + ')');
    rg.addColorStop(0.55, 'rgba(26,18,16,' + (0.28 * k).toFixed(3) + ')');
    rg.addColorStop(1, 'rgba(10,7,14,0)');
    ctx.fillStyle = rg;
    ctx.beginPath(); ctx.arc(0, 0, d.r, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

// 立体旋转金币：替代原本平扁的 drawIcon('coin')，带地面阴影与动态高光
function drawWorldCoin(ctx, c, t, s) {
  const spin = Math.cos(t * 6.5 + (c.x + c.y) * 0.04);
  const r = 6.8 * s;
  const rx = Math.max(1.8 * s, Math.abs(spin) * r);
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath(); ctx.ellipse(c.x, c.y + r * 1.1, r * 0.7, r * 0.25, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = spin >= 0 ? '#ffd966' : '#d49d2a';
  ctx.strokeStyle = '#5c3806';
  ctx.lineWidth = 1.2 * s;
  ctx.beginPath(); ctx.ellipse(c.x, c.y, rx, r, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  if (Math.abs(spin) > 0.35) {
    ctx.fillStyle = '#fff5c8';
    ctx.beginPath(); ctx.ellipse(c.x - rx * 0.25, c.y - r * 0.28, rx * 0.32, r * 0.22, -0.3, 0, Math.PI * 2); ctx.fill();
  }
}

export function drawSwing(ctx, scene) {
  const app = scene.app;
  const g = scene.game;
  const w = app.w, h = app.h;
  const s = playScale(app);
  const world = g.world || null;      // 世界场地（对局）或 null（主页展示对局的矩形场地）
  const choosing = g.state === 'levelup' || g.state === 'bossChoice';
  const hasHud = !choosing && !scene.noHud;
  const hudTop = hasHud ? screenRect(scene).top : 0;

  // 背景：每关一张场地背景图，没有图时是深夜的天空渐变。
  // scene.clearBg 为 true 时不画（主页的微缩对局直接画在夜空上）
  // 顶部状态栏底下不裁画面：状态栏是一块从上往下渐隐的玻璃（见 drawSwingHud），脑子、链锤、从上面过来的僵尸
  // 在它底下还看得见。中间有一版把这里改成了不透明的横条并裁掉横条以下的画面，屏幕顶部 100 多像素成了盲区：
  // 脑子靠近顶部时锤子甩上去就不见了，上面来的僵尸要晚一秒才看得到
  ctx.save();
  if (scene.shake > 0) {
    // 震屏用两条频率不同的正弦叠加，幅度按 shakeScale 收小。以前是每帧取随机数，画面每帧都在跳，
    // 幅度又大（场上有击飞、连爆时 shake 能到十几），看起来就是「镜头一直在乱晃」
    const t = num(scene.t, 0);
    const amp = scene.shake * SWING.shakeScale;
    const sx = (Math.sin(t * 57.1) * 0.65 + Math.sin(t * 93.7 + 1.3) * 0.35) * amp;
    const sy = (Math.sin(t * 63.3 + 2.1) * 0.6 + Math.sin(t * 101.9) * 0.4) * amp;
    ctx.translate(sx, sy);
  }
  // 世界场地：下面画的全是世界坐标，镜头把它们平移到屏幕上。视野比屏幕大（zoom < 1），所以先缩小再平移
  // 大招期间叠加短暂的电影感微缩放冲击（纯粹画面变换，不改动规则坐标）
  let ultZoom = 1;
  if (g.ultActive) {
    const uk = Math.max(0, Math.min(1, g.ultActive.t / Math.max(0.01, g.ultActive.dur)));
    ultZoom = 1 + 0.065 * Math.sin(Math.min(1, uk * 2.4) * Math.PI);
  }
  if (ultZoom > 1.001) {
    ctx.translate(w / 2, h / 2);
    ctx.scale(ultZoom, ultZoom);
    ctx.translate(-w / 2, -h / 2);
  }
  if (world) {
    ctx.scale(g.zoom, g.zoom);
    ctx.translate(-g.view.left, -g.view.top);
  }
  const bgImg = scene.clearBg ? null : assetOf(scene, stageOf(g.wave).key);
  if (world) {
    drawWorldGround(ctx, g, bgImg);
  } else if (bgImg) {
    // 四周多画出去一点，震屏时不会露出边
    const bw = w + 24, bh = h + 24;
    const k = Math.max(bw / bgImg.width, bh / bgImg.height);
    ctx.drawImage(bgImg, (w - bgImg.width * k) / 2, (h - bgImg.height * k) / 2, bgImg.width * k, bgImg.height * k);
    // 压暗一层：僵尸、链锤和金币才看得清
    ctx.fillStyle = 'rgba(8,10,30,0.4)';
    ctx.fillRect(-12, -12, bw, bh);
  } else if (!scene.clearBg) {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, C.skyTop);
    bg.addColorStop(0.55, C.skyMid);
    bg.addColorStop(1, C.skyBottom);
    ctx.fillStyle = bg;
    ctx.fillRect(-12, -12, w + 24, h + 24);
  }

  if (!world) drawArena(ctx, scene, !!bgImg);

  // 地面焦痕与主角脚下环境光池
  drawDecals(ctx, scene.decals);
  const heroCol = g.overdrive > 0 ? 'rgba(255,96,48,0.22)' : 'rgba(255,190,150,0.14)';
  const hg = ctx.createRadialGradient(g.pivot.x, g.pivot.y, 6 * s, g.pivot.x, g.pivot.y, 92 * s);
  hg.addColorStop(0, heroCol);
  hg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = hg;
  ctx.beginPath(); ctx.arc(g.pivot.x, g.pivot.y, 92 * s, 0, Math.PI * 2); ctx.fill();

  // 关卡专属机关（墓碑 / 高压电网 / 古堡石柱）、炸药桶与补给道具
  drawStageObjs(ctx, scene, s);
  for (const b of (g.barrels || [])) if (!b.dead) drawBarrel(ctx, scene, b, s);
  for (const p of (g.pickups || [])) if (!p.done) drawPickup(ctx, scene, p, s);

  // 僵尸
  for (const sh of g.shots) if (!sh.dead) drawShot(ctx, scene, sh);

  // 酸液弹（可反弹）
  for (const e of (g.enemyShots || [])) if (!e.dead) drawAcidShot(ctx, e, s, num(scene.t, 0));

  // 世界场地：场地外盖一层雾，边界一圈带铆钉黄铜护栏
  if (world) drawWorldEdge(ctx, g);

  // 环境漂浮微尘/余烬
  if (!scene.clearBg) drawAmbientMotes(ctx, scene, s);

  // 脑子和它的防护圈：僵尸闯进来就会扣生命
  drawGuard(ctx, scene);

  // 连锁闪电折线
  drawLightningFx(ctx, scene.boltsFx, s);

  // 金币（立体旋转+阴影）
  const coinT = num(scene.t, 0);
  for (const c of g.coins) drawWorldCoin(ctx, c, coinT, s);

  // 飞溅的火星
  for (const b of g.bolts) {
    const k = Math.max(0, Math.min(1, num(b.maxLife, 0) > 0 ? num(b.life, 0) / b.maxLife : 0));
    ctx.globalAlpha = k;
    ctx.fillStyle = '#fff3c8';
    ctx.beginPath(); ctx.arc(b.x, b.y, 2.6 * s * k, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;

  scene.particles.draw(ctx);
  scene.particles.drawText(ctx);
  drawFx(ctx, scene);

  // 满屏大招压暗背景 + 巨型法阵底盘（让亮色剑雨/雷劫/核爆瞬间炸裂）
  if (g.ultActive) drawUltBackdrop(ctx, scene, g, s);

  // 链条与链锤 / 飞剑 / 回旋战刃 / 星环圣刃画在最上面：它们是主角武器
  if (!g.weaponType || g.weaponType === 'flail') drawChain(ctx, scene);
  else drawAltWeapon(ctx, scene);

  // 手动精准点按锁敌准星（强化「点哪打哪」手感反馈）
  if (g.tapMarks && g.tapMarks.length) drawTapMarks(ctx, g, s);

  // 满屏大招视觉实体（万剑归宗/陨锤/飓风刃/核弹/星环）
  if (g.ultFx && g.ultFx.length) drawUltFx(ctx, scene, g, s);

  ctx.restore();

  // 暴走边缘暗红金光晕 & 场外目标雷达箭头（屏幕空间，裁在 HUD 下方）
  if (hasHud && g.overdrive > 0) drawOverdriveVignette(ctx, w, h, num(scene.t, 0), g.overdrive);
  if (hasHud && world) drawOffscreenRadar(ctx, scene, hudTop, s);

  // 升级或首领选择期间不画顶部状态栏：它的波次、等级是亮黄色大字，会和弹层标题叠在一起
  if (hasHud) {
    drawSwingHud(ctx, scene);
    const liveBoss = (g.shots || []).find(sh => sh.boss && !sh.dead);
    if (liveBoss) drawBossHudBar(ctx, scene, liveBoss);
  }
}

// 场地：夜里荒地上的一块空地，黄铜边框。铺着关卡背景图时只压一层很淡的暗色，地面细节透出来
function drawArena(ctx, scene, hasBg) {
  const app = scene.app;
  const f = scene.game.field;
  const s = playScale(app);
  const x = f.left - 8, y = f.top - 8, w = f.right - f.left + 16, h = f.bottom - f.top + 16;
  const g = ctx.createRadialGradient(app.w / 2, (f.top + f.bottom) / 2 - 40, 20, app.w / 2, (f.top + f.bottom) / 2, h * 0.7);
  g.addColorStop(0, hasBg ? 'rgba(16,30,36,0.16)' : 'rgba(44,76,64,0.6)');
  g.addColorStop(1, hasBg ? 'rgba(6,12,22,0.5)' : 'rgba(10,24,22,0.8)');
  ctx.fillStyle = g;
  roundRect(ctx, x, y, w, h, 18 * s);
  ctx.fill();
  // 地面上几圈淡淡的同心弧线
  ctx.save();
  roundRect(ctx, x, y, w, h, 18 * s);
  ctx.clip();
  ctx.strokeStyle = 'rgba(255,255,255,0.045)';
  ctx.lineWidth = 1;
  const cx = app.w / 2, cy = (f.top + f.bottom) / 2;
  for (let r = 54 * s; r < h; r += 54 * s) { ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke(); }
  ctx.restore();
  ctx.strokeStyle = C.brass;
  ctx.lineWidth = 3;
  roundRect(ctx, x, y, w, h, 18 * s);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,240,200,0.25)';
  ctx.lineWidth = 1;
  roundRect(ctx, x + 4 * s, y + 4 * s, w - 8 * s, h - 8 * s, 14 * s);
  ctx.stroke();
}

// 场地边界的一圈：按角度取半径连起来。pad 为正时向内收，append 为真时接在当前路径后面（用来挖洞）
function worldPath(ctx, g, pad, append) {
  if (!append) ctx.beginPath();
  const N = 96;
  for (let i = 0; i <= N; i++) {
    const a = i / N * Math.PI * 2;
    const r = g.worldR(a) - pad;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

// 世界场地的地面：整张地面图铺在场地范围内，场地外是雾
function drawWorldGround(ctx, g, bgImg) {
  const wd = g.world, v = g.view;
  const grow = 1 + wd.wob2 + wd.wob3;
  const bx = wd.wx * grow + 6, by = wd.wy * grow + 6;      // 地面图要盖住的包围盒
  // 包围盒之外先铺一层雾色：镜头滑到场地边缘时，屏幕外侧不会露出底色
  ctx.fillStyle = '#05070f';
  ctx.fillRect(v.left - 40, v.top - 40, v.right - v.left + 80, v.bottom - v.top + 80);
  if (bgImg) {
    const k = Math.max(2 * bx / bgImg.width, 2 * by / bgImg.height);
    ctx.drawImage(bgImg, -bgImg.width * k / 2, -bgImg.height * k / 2, bgImg.width * k, bgImg.height * k);
  } else {
    ctx.fillStyle = '#1d2c28';
    ctx.fillRect(-bx, -by, 2 * bx, 2 * by);
  }
  // 场地内压一层按关卡调色的氛围光，并叠加一层细微暗角让前景角色跳出来
  ctx.save();
  worldPath(ctx, g, 0);
  ctx.clip();
  const far = Math.max(bx, by);
  const atm = STAGE_ATMOSPHERE[stageOf(g.wave).key] || STAGE_ATMOSPHERE.bg_wasteland;
  const tint = ctx.createRadialGradient(0, 0, 40, 0, 0, far);
  tint.addColorStop(0, bgImg ? atm.tint : 'rgba(44,76,64,0.6)');
  tint.addColorStop(1, bgImg ? 'rgba(6,10,20,0.48)' : 'rgba(10,24,22,0.8)');
  ctx.fillStyle = tint;
  ctx.fillRect(-bx, -by, 2 * bx, 2 * by);
  ctx.strokeStyle = 'rgba(255,255,255,0.032)';
  ctx.lineWidth = 1;
  for (let r = 80; r < far; r += 80) { ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke(); }
  ctx.restore();
}

// 世界场地的边界：场地外盖一层雾，边界是带立体倒角与铆钉的双层黄铜护栏
function drawWorldEdge(ctx, g) {
  const v = g.view, m = 60;
  // 视野矩形减去场地，剩下的一圈用奇偶规则填满
  ctx.beginPath();
  ctx.rect(v.left - m, v.top - m, v.right - v.left + 2 * m, v.bottom - v.top + 2 * m);
  worldPath(ctx, g, 0, true);
  ctx.fillStyle = 'rgba(5,7,18,0.62)';
  ctx.fill('evenodd');
  // 边界内侧柔和暗边
  worldPath(ctx, g, -28);
  ctx.strokeStyle = 'rgba(5,7,18,0.34)';
  ctx.lineWidth = 54;
  ctx.stroke();
  // 深色外框底座
  worldPath(ctx, g, 0);
  ctx.strokeStyle = '#2d2010';
  ctx.lineWidth = 8;
  ctx.stroke();
  // 黄铜主护栏
  worldPath(ctx, g, 0);
  ctx.strokeStyle = C.brass;
  ctx.lineWidth = 3.2;
  ctx.stroke();
  // 亮高光内沿
  worldPath(ctx, g, 5);
  ctx.strokeStyle = 'rgba(255,244,208,0.28)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  // 护栏铆钉装饰
  ctx.fillStyle = '#ffe59c';
  ctx.strokeStyle = '#422c0c';
  ctx.lineWidth = 1;
  for (let i = 0; i < 24; i++) {
    const a = i / 24 * Math.PI * 2;
    const r = g.worldR(a);
    const rx = Math.cos(a) * r, ry = Math.sin(a) * r;
    if (rx < v.left - 12 || rx > v.right + 12 || ry < v.top - 12 || ry > v.bottom + 12) continue;
    ctx.beginPath(); ctx.arc(rx, ry, 2.8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
}

// 贴在屏幕上的界面（状态栏、提示、横幅）按这个矩形排：对局里由场景给出；主页展示对局没有场景对象，用场地本身
function screenRect(scene) {
  return typeof scene.field === 'function' ? scene.field() : scene.game.field;
}

// 支点：要护住的那颗脑子。外面那圈旋转的虚线是防护圈——别让僵尸碰到脑子
function drawGuard(ctx, scene) {
  const app = scene.app;
  const g = scene.game;
  const p = g.pivot;
  const s = playScale(app);
  const t = num(scene.t, 0);
  const R = SWING.guardRadius;
  const pulse = 0.5 + Math.sin(t * 4) * 0.2;
  ctx.save();
  ctx.strokeStyle = 'rgba(243,207,109,' + pulse.toFixed(2) + ')';
  ctx.lineWidth = 2 * s;
  ctx.setLineDash([6 * s, 8 * s]);
  ctx.lineDashOffset = -t * 30;
  ctx.beginPath(); ctx.arc(p.x, p.y, R, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);
  // 大磁铁激活：金色脉动波纹
  if (g.magnetTimer > 0) {
    const mr = R + 12 * s + ((t * 95) % (75 * s));
    const ma = Math.max(0, 1 - (mr - R - 12 * s) / (75 * s)) * 0.55;
    ctx.strokeStyle = 'rgba(255,226,122,' + ma.toFixed(2) + ')';
    ctx.lineWidth = 2.2 * s;
    ctx.beginPath(); ctx.arc(p.x, p.y, mr, 0, Math.PI * 2); ctx.stroke();
  }
  // 护盾道具激活：青蓝色能量泡
  if (g.brainShield) {
    ctx.fillStyle = 'rgba(104,212,255,0.16)';
    ctx.beginPath(); ctx.arc(p.x, p.y, R + 7 * s, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(130,224,255,' + (0.65 + Math.sin(t * 7) * 0.25).toFixed(2) + ')';
    ctx.lineWidth = 2.5 * s;
    ctx.beginPath(); ctx.arc(p.x, p.y, R + 7 * s, 0, Math.PI * 2); ctx.stroke();
  }
  const stage = Math.max(0, Math.min(4, Math.floor(num(g.heroStage, 0))));
  const skinId = g.heroSkin && g.heroSkin !== 'classic' && HERO_SKIN_BY_ID[g.heroSkin] ? g.heroSkin : '';
  const skinImg = skinId ? assetOf(scene, 'hero_' + skinId) : null;
  if (skinImg && skinImg.width > 0 && skinImg.height > 0) {
    const hDef = HERO_SKIN_BY_ID[skinId];
    const vx = num(p.vx, 0), vy = num(p.vy, 0);
    const moving = Math.hypot(vx, vy) > 25;
    const faceX = vx > 20 ? 1 : vx < -20 ? -1 : (g.core ? (g.core.x >= p.x ? 1 : -1) : 1);
    const bob = moving ? Math.abs(Math.sin(t * 14)) * 2.5 * s : Math.sin(t * 3.5) * 1.6 * s;
    const breath = 1 + Math.sin(t * 4) * 0.03;
    const tilt = moving ? Math.max(-0.14, Math.min(0.14, vx / 1200)) : 0;
    const targetH = (50 + stage * 2.5) * s;
    const dw = targetH * skinImg.width / skinImg.height;
    // 脚下光环（随等级阶段升级更华丽）
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.strokeStyle = hDef.color + '88';
    ctx.lineWidth = (1.6 + stage * 0.25) * s;
    ctx.beginPath(); ctx.arc(0, 0, (19 + stage * 1.5) * s, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(0,0,0,0.36)';
    ctx.beginPath(); ctx.ellipse(0, 16 * s, 14 * s, 4.5 * s, 0, 0, Math.PI * 2); ctx.fill();
    ctx.translate(0, -bob);
    ctx.rotate(tilt);
    ctx.scale(faceX * breath, breath);
    ctx.drawImage(skinImg, -dw / 2, -targetH * 0.62, dw, targetH);
    ctx.restore();
  } else if (stage <= 0) {
    // 觉醒脑核：保留原始贴图/矢量脑子，加一圈若隐若现的精神光晕预示进化
    ctx.strokeStyle = 'rgba(255,159,188,' + (0.25 + Math.sin(t * 5) * 0.12).toFixed(2) + ')';
    ctx.lineWidth = 1.6 * s;
    ctx.beginPath(); ctx.arc(p.x, p.y, 17 * s + Math.sin(t * 4) * 1.5 * s, 0, Math.PI * 2); ctx.stroke();
    const brain = assetOf(scene, 'brain');
    if (brain) {
      const bw = 31 * s, bh = bw * brain.height / brain.width;
      const k = 1 + Math.sin(t * 4) * 0.04;
      ctx.drawImage(brain, p.x - bw * k / 2, p.y - bh * k / 2, bw * k, bh * k);
    } else {
      drawBrain(ctx, p.x, p.y, 12.5 * s, s);
    }
  } else {
    drawHeroCharacter(ctx, scene, p, s, t, stage);
  }
  ctx.restore();
}

// 进化后的人物角色（1 萌芽实验体 / 2 废土猎手 / 3 重装狂战士 / 4 链锤战神）
function drawHeroCharacter(ctx, scene, p, s, t, stage) {
  const g = scene.game;
  const vx = num(p.vx, 0), vy = num(p.vy, 0);
  const spd = Math.hypot(vx, vy);
  const moving = spd > 25;
  const step = moving ? Math.sin(t * 14) : 0;
  const bob = moving ? Math.abs(Math.sin(t * 14)) * 2.5 * s : Math.sin(t * 3.5) * 1.1 * s;
  const faceX = vx > 20 ? 1 : vx < -20 ? -1 : (g.core ? (g.core.x >= p.x ? 1 : -1) : 1);
  const aimAng = g.core ? Math.atan2(g.core.y - p.y, g.core.x - p.x) : 0;

  ctx.save();
  ctx.translate(p.x, p.y);

  // 4 阶战神：脚下旋转符文阵与四翼金光
  if (stage >= 4) {
    ctx.save();
    ctx.rotate(t * 0.9);
    ctx.strokeStyle = 'rgba(255,226,122,0.58)';
    ctx.lineWidth = 1.6 * s;
    ctx.beginPath(); ctx.arc(0, 0, 26 * s, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([4 * s, 6 * s]);
    ctx.beginPath(); ctx.arc(0, 0, 21 * s, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // 地面阴影
  ctx.fillStyle = 'rgba(0,0,0,0.36)';
  ctx.beginPath(); ctx.ellipse(0, 16 * s, (12 + stage) * s, 4.5 * s, 0, 0, Math.PI * 2); ctx.fill();

  // 优先绘制 1~4 阶主角进化高清贴图（保留地面阴影、符文阵、呼吸起伏与朝向翻转）
  const heroImg = assetOf(scene, 'hero_' + stage);
  if (heroImg && heroImg.width > 0 && heroImg.height > 0) {
    const targetH = (stage >= 4 ? 58 : 44 + stage * 3.5) * s;
    const dw = targetH * heroImg.width / heroImg.height;
    const breath = 1 + Math.sin(t * 4) * 0.03;
    const tilt = moving ? Math.max(-0.14, Math.min(0.14, vx / 1200)) : 0;
    ctx.translate(0, -bob);
    ctx.rotate(tilt);
    ctx.scale(faceX * breath, breath);
    ctx.drawImage(heroImg, -dw / 2, -targetH * 0.62, dw, targetH);
    ctx.restore();
    return;
  }

  // 披风/围巾（2 阶起随移动反方向飘动）
  if (stage >= 2) {
    const capeAng = moving ? Math.atan2(-vy, -vx) : (faceX > 0 ? Math.PI : 0);
    const capeCol = stage >= 4 ? '#fff3d1' : stage === 3 ? '#c8342e' : '#3296d8';
    const capeLen = (18 + stage * 2.5) * s;
    const flap = Math.sin(t * 10) * 3.5 * s;
    ctx.save();
    ctx.rotate(capeAng);
    ctx.fillStyle = capeCol;
    ctx.strokeStyle = '#12162e';
    ctx.lineWidth = 1.5 * s;
    ctx.beginPath();
    ctx.moveTo(0, -6 * s);
    ctx.quadraticCurveTo(capeLen * 0.55, -10 * s + flap, capeLen, -5 * s + flap);
    ctx.lineTo(capeLen - 3 * s, flap * 0.5);
    ctx.lineTo(capeLen, 6 * s + flap);
    ctx.quadraticCurveTo(capeLen * 0.55, 10 * s + flap, 0, 6 * s);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  ctx.translate(0, -bob);

  // 4 阶战神：四片光翼
  if (stage >= 4) {
    const wingFlap = Math.sin(t * 6) * 0.12;
    ctx.save();
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.scale(side, 1);
      ctx.rotate(wingFlap);
      ctx.fillStyle = 'rgba(255,226,122,0.85)';
      ctx.strokeStyle = '#c88b1e';
      ctx.lineWidth = 1.1 * s;
      // 上翼
      ctx.beginPath();
      ctx.moveTo(6 * s, -4 * s);
      ctx.quadraticCurveTo(22 * s, -22 * s, 28 * s, -12 * s);
      ctx.quadraticCurveTo(20 * s, -4 * s, 9 * s, 1 * s);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      // 下翼
      ctx.beginPath();
      ctx.moveTo(6 * s, 1 * s);
      ctx.quadraticCurveTo(19 * s, -2 * s, 23 * s, 7 * s);
      ctx.quadraticCurveTo(16 * s, 8 * s, 7 * s, 5 * s);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  // 双脚（走动时交替迈步）
  const bootCol = stage >= 4 ? '#f3cf6d' : stage === 3 ? '#5a392c' : stage === 2 ? '#233252' : '#2f4b44';
  ctx.fillStyle = bootCol;
  ctx.strokeStyle = '#0e1120';
  ctx.lineWidth = 1.4 * s;
  for (const side of [-1, 1]) {
    const oy = side * step * 3.8 * s;
    roundRect(ctx, side * 5.2 * s - 3.6 * s, 9 * s + oy, 7.2 * s, 6.2 * s, 2.5 * s);
    ctx.fill(); ctx.stroke();
  }

  // 躯干与护甲
  const torsoCol = stage >= 4 ? '#f8edd2' : stage === 3 ? '#c8682c' : stage === 2 ? '#2a5a96' : '#4fa880';
  const trimCol = stage >= 4 ? '#ffbd3a' : stage === 3 ? '#6c727e' : stage === 2 ? '#68d4ff' : '#a8f0c8';
  const tw = (15 + stage * 1.4) * s, th = 14 * s;
  roundRect(ctx, -tw / 2, -2 * s, tw, th, 4.5 * s);
  ctx.fillStyle = torsoCol; ctx.fill();
  ctx.strokeStyle = '#0e1120'; ctx.lineWidth = 1.8 * s; ctx.stroke();
  // 胸口脑核宝石徽记
  ctx.fillStyle = trimCol;
  ctx.beginPath(); ctx.arc(0, 4.5 * s, 3.2 * s, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = stage >= 4 ? '#ffffff' : '#ff9fbc';
  ctx.beginPath(); ctx.arc(0, 4.5 * s, 1.8 * s, 0, Math.PI * 2); ctx.fill();

  // 3 阶以上重型肩甲
  if (stage >= 3) {
    ctx.fillStyle = stage >= 4 ? '#ffe27a' : '#858d99';
    ctx.strokeStyle = '#101220'; ctx.lineWidth = 1.5 * s;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(side * (tw / 2 + 1.2 * s), 1 * s, 5.2 * s, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
    }
  }

  // 朝向链锤挥出的手臂
  ctx.save();
  ctx.rotate(aimAng);
  ctx.strokeStyle = '#0e1120'; ctx.lineWidth = 6 * s; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(4 * s, 0); ctx.lineTo(13 * s, 0); ctx.stroke();
  ctx.strokeStyle = trimCol; ctx.lineWidth = 3.2 * s;
  ctx.beginPath(); ctx.moveTo(4 * s, 0); ctx.lineTo(13 * s, 0); ctx.stroke();
  ctx.restore();

  // 头部（Q版比例，保留脑核粉晶元素）
  const hr = (9.6 + stage * 0.4) * s;
  const hy = -9.5 * s;
  // 脑核光环（4 阶头顶）
  if (stage >= 4) {
    ctx.strokeStyle = '#ffe27a';
    ctx.lineWidth = 2.2 * s;
    ctx.beginPath(); ctx.ellipse(0, hy - hr - 5 * s, 9 * s, 2.8 * s, 0, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.fillStyle = stage === 1 ? '#ffe3ec' : '#ffd8be';
  ctx.strokeStyle = '#101220'; ctx.lineWidth = 1.8 * s;
  ctx.beginPath(); ctx.arc(0, hy, hr, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

  if (stage === 1) {
    // 萌芽实验体：粉嫩脑核帽 + 小绿芽
    ctx.fillStyle = '#ff9fbc';
    ctx.beginPath(); ctx.arc(0, hy - 1.5 * s, hr * 0.92, Math.PI, 0); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#58d68d'; ctx.lineWidth = 2 * s; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, hy - hr); ctx.quadraticCurveTo(3 * s, hy - hr - 6 * s, 6 * s, hy - hr - 5 * s); ctx.stroke();
    ctx.fillStyle = '#78e6b4';
    ctx.beginPath(); ctx.ellipse(6.5 * s, hy - hr - 5 * s, 3.5 * s, 1.8 * s, -0.4, 0, Math.PI * 2); ctx.fill();
  } else if (stage === 2) {
    // 废土猎手：头带 + 护目镜
    ctx.fillStyle = '#26345c';
    ctx.beginPath(); ctx.arc(0, hy - 1 * s, hr * 1.02, Math.PI * 1.05, Math.PI * 1.95); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#68d4ff';
    roundRect(ctx, -hr * 0.72, hy - 3.6 * s, hr * 1.44, 5.2 * s, 2.4 * s); ctx.fill();
    ctx.strokeStyle = '#0e1120'; ctx.lineWidth = 1.2 * s; ctx.stroke();
  } else if (stage === 3) {
    // 重装狂战士：双角铁盔 + 炽热眼缝
    ctx.fillStyle = '#5f6775';
    ctx.beginPath(); ctx.arc(0, hy - 1.2 * s, hr * 1.08, Math.PI * 0.98, Math.PI * 2.02); ctx.fill(); ctx.stroke();
    // 双角
    ctx.fillStyle = '#ffe5c4';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * (hr * 0.72), hy - hr * 0.55);
      ctx.lineTo(side * (hr * 1.32), hy - hr * 1.35);
      ctx.lineTo(side * (hr * 0.42), hy - hr * 0.92);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    ctx.fillStyle = '#ff9e4a';
    roundRect(ctx, -hr * 0.62, hy - 2.6 * s, hr * 1.24, 4.2 * s, 1.5 * s); ctx.fill();
  } else {
    // 链锤战神：金冠 + 圣光双眼
    ctx.fillStyle = '#ffe27a';
    ctx.strokeStyle = '#996010'; ctx.lineWidth = 1.3 * s;
    ctx.beginPath();
    ctx.moveTo(-hr * 0.78, hy - hr * 0.55);
    ctx.lineTo(-hr * 0.88, hy - hr * 1.35);
    ctx.lineTo(-hr * 0.35, hy - hr * 0.95);
    ctx.lineTo(0, hy - hr * 1.52);
    ctx.lineTo(hr * 0.35, hy - hr * 0.95);
    ctx.lineTo(hr * 0.88, hy - hr * 1.35);
    ctx.lineTo(hr * 0.78, hy - hr * 0.55);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ff6b7d';
    ctx.beginPath(); ctx.arc(0, hy - hr * 0.9, 2.2 * s, 0, Math.PI * 2); ctx.fill();
  }

  // 眼睛（1 阶和 4 阶露出双眼）
  if (stage === 1 || stage === 4) {
    ctx.fillStyle = stage === 4 ? '#fff6c2' : '#1b1d32';
    ctx.beginPath(); ctx.arc(faceX * 1.5 * s - 3 * s, hy + 1 * s, 1.9 * s, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(faceX * 1.5 * s + 3 * s, hy + 1 * s, 1.9 * s, 0, Math.PI * 2); ctx.fill();
  }

  ctx.restore();
}

// 脑子：左右两个半球、中间一道沟、几道弯曲的脑回
function drawBrain(ctx, x, y, r, s) {
  const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.4, r * 0.1, x, y, r * 1.2);
  g.addColorStop(0, '#ffe3ec');
  g.addColorStop(0.45, '#ff9fbc');
  g.addColorStop(1, '#e0668e');
  ctx.fillStyle = g;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  // 两个半球的轮廓：顶上和底下各有一个小凹口
  ctx.beginPath();
  ctx.moveTo(x, y - r * 0.8);
  ctx.bezierCurveTo(x + r * 0.36, y - r * 1.04, x + r * 0.98, y - r * 0.74, x + r * 0.97, y - r * 0.12);
  ctx.bezierCurveTo(x + r * 1.03, y + r * 0.44, x + r * 0.62, y + r * 0.88, x + r * 0.12, y + r * 0.84);
  ctx.lineTo(x, y + r * 0.76);
  ctx.lineTo(x - r * 0.12, y + r * 0.84);
  ctx.bezierCurveTo(x - r * 0.62, y + r * 0.88, x - r * 1.03, y + r * 0.44, x - r * 0.97, y - r * 0.12);
  ctx.bezierCurveTo(x - r * 0.98, y - r * 0.74, x - r * 0.36, y - r * 1.04, x, y - r * 0.8);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = C.ink; ctx.lineWidth = Math.max(1.5, 2 * s); ctx.stroke();
  // 中间那道沟
  ctx.strokeStyle = '#b4476f'; ctx.lineWidth = Math.max(1.2, 1.7 * s);
  ctx.beginPath();
  ctx.moveTo(x, y - r * 0.78);
  ctx.quadraticCurveTo(x + r * 0.09, y, x, y + r * 0.74);
  ctx.stroke();
  // 脑回：每个半球三道弯
  ctx.lineWidth = Math.max(1, 1.3 * s);
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(x + side * r * 0.16, y - r * 0.56);
    ctx.quadraticCurveTo(x + side * r * 0.56, y - r * 0.64, x + side * r * 0.72, y - r * 0.3);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + side * r * 0.2, y - r * 0.1);
    ctx.quadraticCurveTo(x + side * r * 0.62, y - r * 0.22, x + side * r * 0.8, y + r * 0.1);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + side * r * 0.18, y + r * 0.36);
    ctx.quadraticCurveTo(x + side * r * 0.52, y + r * 0.24, x + side * r * 0.62, y + r * 0.54);
    ctx.stroke();
  }
  // 一点高光
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath(); ctx.ellipse(x - r * 0.44, y - r * 0.5, r * 0.2, r * 0.11, -0.6, 0, Math.PI * 2); ctx.fill();
}

// 各路僵尸的配色与体型。skin 皮肤、dark 描边、cloth 衣服；
// headK 头占整只的多少，headX 头朝前进方向探出多少
const Z_BASIC = { skin: '#a9c08f', dark: '#1b2615', cloth: '#57485c', headK: 0.56, headX: 0.26 };
const Z_SHARD = { skin: '#b79bd8', dark: '#221334', cloth: '#3f3452', headK: 0.66, headX: 0.14, simple: true };
const Z_MINION = { skin: '#a4aeb4', dark: '#1a2024', cloth: '#474e55', headK: 0.66, headX: 0.14, simple: true };
const Z_SPLIT = { skin: '#c79cec', dark: '#24113a', cloth: '#4c2b68', headK: 0.74, headX: 0.06, cores: true };
const Z_DASH = { skin: '#f2895b', dark: '#381206', cloth: '#6c2b1c', headK: 0.56, headX: 0.28, lean: 0.24, band: true, angry: true };
const Z_BOMBER = { skin: '#e8c45e', dark: '#382006', cloth: '#8b2f1c', headK: 0.62, headX: 0.1, angry: true, bomber: true };
const Z_SPITTER = { skin: '#91d85a', dark: '#142c0c', cloth: '#2c5a28', headK: 0.58, headX: 0.2, spitter: true };
const Z_SHIELDER = { skin: '#8db4c8', dark: '#102230', cloth: '#2f4b66', headK: 0.56, headX: 0.16, angry: true };
const Z_HEALER = { skin: '#a8e6b8', dark: '#10301c', cloth: '#1f6448', headK: 0.58, headX: 0.16 };
const Z_JUMPER = { skin: '#f2b068', dark: '#381e06', cloth: '#7c441e', headK: 0.56, headX: 0.24, lean: 0.28, angry: true };
const Z_GHOST = { skin: '#b8f2ff', dark: '#1c4c66', cloth: '#2c7ea0', headK: 0.62, headX: 0.1, simple: true };
const Z_BOSS = { skin: '#93b07e', dark: '#151f10', cloth: '#3b2a52', headK: 0.52, headX: 0.2, bodyK: 1.5, cape: true, crown: true, angry: true };

// 贴图：每种僵尸用哪一张图，以及整张图的高度是碰撞半径的多少倍
const SPRITE_H = {
  zombie_basic: 2.7, zombie_pot: 2.7, zombie_bag: 2.9, zombie_twin: 2.7,
  zombie_runner: 2.8, zombie_small: 2.6, zombie_king: 2.6, zombie_ghost: 2.7,
  zombie_bomber: 2.75, zombie_shielder: 2.8, zombie_healer: 2.9, zombie_spitter: 2.75, zombie_jumper: 2.95,
  boss_lich: 2.75, boss_matriarch: 2.7, boss_lord: 2.75, boss_frost: 2.8, boss_mecha: 2.85,
};
function zombieKey(sh, kind) {
  if (sh.boss) {
    if (sh.bossId === 'lich') return 'boss_lich';
    if (sh.bossId === 'matriarch') return 'boss_matriarch';
    if (sh.bossId === 'lord') return 'boss_lord';
    if (sh.bossId === 'frost') return 'boss_frost';
    if (sh.bossId === 'mecha') return 'boss_mecha';
    return 'zombie_king';
  }
  if (kind === 'gold') return 'zombie_bag';
  if (kind === 'split') return 'zombie_twin';
  if (kind === 'dash') return 'zombie_runner';
  if (kind === 'ghost') return 'zombie_ghost';
  if (kind === 'bomber') return 'zombie_bomber';
  if (kind === 'shielder') return 'zombie_shielder';
  if (kind === 'healer') return 'zombie_healer';
  if (kind === 'spitter') return 'zombie_spitter';
  if (kind === 'jumper') return 'zombie_jumper';
  if (kind === 'shard' || sh.minion) return 'zombie_small';
  // 铁锅僵尸：壳还在的时候戴锅，壳碎了露出本来的样子
  return num(sh.shell, 0) > 0 ? 'zombie_pot' : 'zombie_basic';
}

// 僵尸：朝前进方向伸着两只小短手。不同种类有各自的造型：钱袋僵尸抱着钱袋，
// 寄生僵尸身体里有两个核，狂奔僵尸绑着红头带、蓄力时有瞄准线，铁锅僵尸头上扣着铁锅，
// 首领是戴王冠、披披风的僵尸王
function drawShot(ctx, scene, sh) {
  const app = scene.app;
  const s = playScale(app);
  const t = num(scene.t, 0);
  const kind = sh.kind || 'basic';
  const r = Math.max(1, num(sh.r, 16));
  if (kind === 'gold') { drawGoldShot(ctx, scene, sh, s, r); return; }

  const ang = Math.atan2(num(sh.vy, 0), num(sh.vx, 0));

  // 狂奔僵尸蓄力时：一条指向支点的闪烁瞄准线，告诉玩家它马上要冲过来
  if (kind === 'dash' && sh.phase === 'windup') {
    const k = Math.max(0, Math.min(1, 1 - Math.max(0, num(sh.timer, 0)) / (SWING.dashWindup > 0 ? SWING.dashWindup : 0.55)));
    const aim = num(sh.aim, ang);
    ctx.save();
    ctx.strokeStyle = 'rgba(255,90,78,' + (0.35 + 0.5 * k).toFixed(2) + ')';
    ctx.lineWidth = (2 + 2 * k) * s;
    ctx.setLineDash([10 * s, 8 * s]);
    ctx.lineDashOffset = -t * 90;
    ctx.beginPath();
    ctx.moveTo(sh.x, sh.y);
    ctx.lineTo(sh.x + Math.cos(aim) * 420 * s, sh.y + Math.sin(aim) * 420 * s);
    ctx.stroke();
    ctx.setLineDash([]);
    // 蓄力圈：越接近冲出去收得越紧
    ctx.strokeStyle = 'rgba(255,180,120,' + (0.9 - 0.5 * k).toFixed(2) + ')';
    ctx.lineWidth = 2 * s;
    ctx.beginPath(); ctx.arc(sh.x, sh.y, r * (2.6 - 1.4 * k), 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
  // 酸液僵尸蓄力：毒绿虚线瞄准线提示玩家挥锤反杀
  if (kind === 'spitter' && sh.phase === 'spitWindup') {
    const aim = num(sh.aim, ang);
    ctx.save();
    ctx.strokeStyle = 'rgba(141,255,94,0.52)';
    ctx.lineWidth = 2 * s;
    ctx.setLineDash([6 * s, 8 * s]);
    ctx.lineDashOffset = -t * 60;
    ctx.beginPath(); ctx.moveTo(sh.x, sh.y); ctx.lineTo(sh.x + Math.cos(aim) * 260 * s, sh.y + Math.sin(aim) * 260 * s); ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }
  // 炸弹僵尸引信点燃时：急速闪烁警示圈
  if (kind === 'bomber' && sh.armed) {
    const pulse = 0.5 + Math.sin(t * 36) * 0.5;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,110,48,' + (0.45 + 0.5 * pulse).toFixed(2) + ')';
    ctx.lineWidth = 3 * s;
    ctx.beginPath(); ctx.arc(sh.x, sh.y, r * (1.3 + 0.65 * pulse), 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
  // 跳跳僵尸蓄力起跳：落点瞄准圈与跳跃弧线提示
  if (kind === 'jumper' && sh.phase === 'jumpWindup' && sh.jumpTx != null) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,180,90,0.68)';
    ctx.lineWidth = 2 * s;
    ctx.setLineDash([6 * s, 6 * s]);
    ctx.beginPath(); ctx.moveTo(sh.x, sh.y); ctx.lineTo(sh.jumpTx, sh.jumpTy); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255,120,60,0.2)';
    ctx.beginPath(); ctx.arc(sh.jumpTx, sh.jumpTy, r * 1.1, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.restore();
  }
  // 瘟疫巫医：脚下扩散的翠绿治疗光环
  if (kind === 'healer') {
    const hr = (SWING.healerRadius || 150) * (0.28 + ((t * 0.65 + num(sh.id, 0) * 0.2) % 0.72));
    const ha = Math.max(0, 1 - hr / (SWING.healerRadius || 150)) * 0.35;
    ctx.save();
    ctx.strokeStyle = 'rgba(110,255,154,' + ha.toFixed(2) + ')';
    ctx.lineWidth = 2 * s;
    ctx.beginPath(); ctx.arc(sh.x, sh.y, hr, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
  // 暴君 Boss 冲锋蓄力：红色冲锋走廊警示
  if (sh.boss && sh.bossId === 'tyrant' && sh.skillPhase === 'chargeWindup') {
    const aim = num(sh.aim, ang);
    ctx.save();
    ctx.translate(sh.x, sh.y);
    ctx.rotate(aim);
    ctx.fillStyle = 'rgba(255,80,50,0.20)';
    ctx.strokeStyle = 'rgba(255,120,80,' + (0.6 + Math.sin(t * 28) * 0.3).toFixed(2) + ')';
    ctx.lineWidth = 2.4 * s;
    ctx.fillRect(0, -r * 0.85, 340 * s, r * 1.7);
    ctx.strokeRect(0, -r * 0.85, 340 * s, r * 1.7);
    ctx.restore();
  }
  // 毒液母体蓄力：扇形毒液预警线
  if (sh.boss && sh.bossId === 'matriarch' && sh.skillPhase === 'matriarchWindup') {
    const aim = num(sh.aim, ang);
    const cnt = sh.enraged ? 5 : 3;
    ctx.save();
    ctx.strokeStyle = 'rgba(141,255,94,0.62)';
    ctx.lineWidth = 2 * s;
    ctx.setLineDash([7 * s, 7 * s]);
    for (let i = 0; i < cnt; i++) {
      const ea = aim + (i - (cnt - 1) / 2) * 0.24;
      ctx.beginPath(); ctx.moveTo(sh.x, sh.y); ctx.lineTo(sh.x + Math.cos(ea) * 300 * s, sh.y + Math.sin(ea) * 300 * s); ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.restore();
  }
  // 精英小头目脚下旋转紫金光环
  if (sh.elite && !sh.boss) {
    ctx.save();
    ctx.translate(sh.x, sh.y);
    ctx.rotate(t * 1.8);
    ctx.strokeStyle = 'rgba(255,212,110,0.85)';
    ctx.lineWidth = 2.4 * s;
    ctx.setLineDash([8 * s, 6 * s]);
    ctx.beginPath(); ctx.arc(0, 0, r * 1.38, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // 尾迹的渐变只建一次，之后每帧靠平移、旋转来画。
  // 无尽模式后期同屏几十只僵尸，每帧每只都新建渐变会明显拖慢低端机
  if (!sh._paint || sh._paintR !== r || sh._paintHue !== sh.hue || sh._paintKind !== kind) {
    const tg = ctx.createLinearGradient(0, 0, -r * 2.6, 0);
    tg.addColorStop(0, hue(sh.hue, 30, 80, 0.32));
    tg.addColorStop(1, hue(sh.hue, 30, 80, 0));
    sh._paint = { tg }; sh._paintR = r; sh._paintHue = sh.hue; sh._paintKind = kind;
  }
  // 尾迹：身后扬起的一抹尘土，冲刺时拖得更长。僵尸王有披风指路，不用再画
  if (!sh.boss) {
    ctx.save();
    ctx.translate(sh.x, sh.y);
    ctx.rotate(ang);
    ctx.scale(sh.phase === 'dash' ? 1.75 : 1, 1);
    ctx.fillStyle = sh._paint.tg;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.55);
    ctx.lineTo(-r * 2.6, 0);
    ctx.lineTo(0, r * 0.55);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // 本体：僵尸。身体和手朝前进方向，头探在最前面
  const st = sh.boss ? Z_BOSS
    : kind === 'split' ? Z_SPLIT
    : kind === 'dash' ? Z_DASH
    : kind === 'bomber' ? Z_BOMBER
    : kind === 'spitter' ? Z_SPITTER
    : kind === 'shielder' ? Z_SHIELDER
    : kind === 'healer' ? Z_HEALER
    : kind === 'jumper' ? Z_JUMPER
    : kind === 'ghost' ? Z_GHOST
    : kind === 'shard' ? Z_SHARD
    : sh.minion ? Z_MINION
    : Z_BASIC;
  const key = zombieKey(sh, kind);
  // 全部僵尸种类均优先画对应 PNG 贴图，缺图时回退程序化造型
  const img = assetOf(scene, key);
  const jumpZ = kind === 'jumper' ? Math.max(0, num(sh.jumpZ, 0)) : 0;
  ctx.save();
  ctx.translate(sh.x, sh.y);
  // 跳跳僵尸滞空时地面留影，本体抬升并放大
  if (jumpZ > 0.01) {
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.beginPath(); ctx.ellipse(0, r * 0.65, r * (0.95 - jumpZ * 0.25), r * 0.28, 0, 0, Math.PI * 2); ctx.fill();
    ctx.translate(0, -jumpZ * 38 * s);
    ctx.scale(1 + jumpZ * 0.28, 1 + jumpZ * 0.28);
  }
  // 幽灵僵尸半透明虚化效果
  if (kind === 'ghost') {
    ctx.globalAlpha = sh.phased ? (0.24 + Math.sin(t * 20) * 0.06) : 0.80;
  }
  // Boss 二阶段狂暴火焰光环
  if (sh.boss && sh.enraged) {
    const auraCol = sh.bossId === 'lord' ? 'rgba(255,60,90,0.58)' : 'rgba(255,140,40,0.5)';
    ctx.strokeStyle = auraCol;
    ctx.lineWidth = (3 + Math.sin(t * 18) * 1.4) * s;
    ctx.beginPath(); ctx.arc(0, 0, r * (1.28 + Math.sin(t * 14) * 0.08), 0, Math.PI * 2); ctx.stroke();
  }
  if (img) {
    drawZombieSprite(ctx, scene, sh, img, r, ang, r * SPRITE_H[key]);
  } else {
    // 为矢量特殊僵尸补齐与贴图僵尸统一的柔和径向接触阴影，减少同屏风格割裂感
    const sr = r * 0.95;
    const zg = ctx.createRadialGradient(0, r * 0.72, sr * 0.1, 0, r * 0.72, sr);
    zg.addColorStop(0, 'rgba(6,4,12,0.44)');
    zg.addColorStop(0.65, 'rgba(6,4,12,0.16)');
    zg.addColorStop(1, 'rgba(6,4,12,0)');
    ctx.fillStyle = zg;
    ctx.beginPath(); ctx.ellipse(0, r * 0.72, sr, Math.max(2, r * 0.28), 0, 0, Math.PI * 2); ctx.fill();
    if (kind === 'ghost') {
      // 幽灵专属造型：灵体尾摆 + 冰青发光双眼
      const wob = Math.sin(t * 9 + num(sh.id, 0)) * r * 0.14;
      ctx.fillStyle = sh.hitFlash > 0 ? '#ffffff' : (sh.phased ? '#a8f8ff' : '#58d4f0');
      ctx.strokeStyle = '#14445c'; ctx.lineWidth = Math.max(1.4, r * 0.09);
      ctx.beginPath();
      ctx.arc(0, -r * 0.14, r * 0.82, Math.PI, 0);
      ctx.lineTo(r * 0.82, r * 0.78);
      ctx.lineTo(r * 0.36 + wob, r * 0.45);
      ctx.lineTo(0, r * 0.86);
      ctx.lineTo(-r * 0.36 + wob, r * 0.45);
      ctx.lineTo(-r * 0.82, r * 0.78);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.34)';
      ctx.beginPath(); ctx.ellipse(-r * 0.28, -r * 0.48, r * 0.28, r * 0.14, -0.45, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = sh.phased ? '#ffffff' : '#082032';
      ctx.beginPath(); ctx.arc(-r * 0.28, -r * 0.16, r * 0.18, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(r * 0.28, -r * 0.16, r * 0.18, 0, Math.PI * 2); ctx.fill();
    } else {
      drawZombie(ctx, scene, sh, s, r, st, ang);
      // 柔和头顶高光弧，向贴图 Q 版插画质感靠拢
      if (!(sh.hitFlash > 0)) {
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.beginPath(); ctx.ellipse(-r * 0.14, -r * 0.42, r * 0.26, r * 0.11, -0.4, 0, Math.PI * 2); ctx.fill();
      }
      if (kind === 'bomber') {
        // 胸口红灯爆裂芯
        const blink = sh.armed ? Math.sin(t * 36) > 0 : Math.sin(t * 6 + num(sh.id, 0)) > 0.2;
        ctx.fillStyle = blink ? '#fff2a6' : '#ff4d2e';
        ctx.beginPath(); ctx.arc(0, 0, r * 0.3, 0, Math.PI * 2); ctx.fill();
      } else if (kind === 'spitter') {
        // 两侧鼓起的毒绿颊囊
        ctx.fillStyle = '#b4ff6e';
        ctx.beginPath(); ctx.arc(-r * 0.26, r * 0.2, r * 0.16, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(r * 0.26, r * 0.2, r * 0.16, 0, Math.PI * 2); ctx.fill();
      } else if (kind === 'healer') {
        // 骨质面具纹路与翠绿法杖
        ctx.strokeStyle = '#6eff9a'; ctx.lineWidth = Math.max(2, r * 0.14);
        ctx.beginPath(); ctx.moveTo(r * 0.78, r * 0.55); ctx.lineTo(r * 0.78, -r * 0.95); ctx.stroke();
        ctx.fillStyle = '#b4ffd0';
        ctx.beginPath(); ctx.arc(r * 0.78, -r * 0.95, r * 0.24, 0, Math.PI * 2); ctx.fill();
      }
    }
  }
  ctx.globalAlpha = 1;

  // 盾牌僵尸：前方厚重防暴盾弧（仅在 sh.frontShield 为真时画出）
  if (kind === 'shielder' && sh.frontShield) {
    const face = num(sh.facing, ang);
    ctx.save();
    ctx.rotate(face);
    ctx.strokeStyle = '#182438'; ctx.lineWidth = Math.max(7, r * 0.42); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(0, 0, r * 1.12, -1.0, 1.0); ctx.stroke();
    ctx.strokeStyle = '#68d4ff'; ctx.lineWidth = Math.max(3.6, r * 0.22);
    ctx.beginPath(); ctx.arc(0, 0, r * 1.12, -0.96, 0.96); ctx.stroke();
    ctx.strokeStyle = '#ffe27a'; ctx.lineWidth = Math.max(1.8, r * 0.1);
    ctx.beginPath(); ctx.arc(0, 0, r * 1.18, -0.45, 0.45); ctx.stroke();
    ctx.restore();
  }

  // 四大主题 Boss 专属视觉叠加（保留贴图的同时一眼辨认）
  if (sh.boss && sh.bossId) {
    if (sh.bossId === 'tyrant') {
      ctx.fillStyle = '#5c4b44'; ctx.strokeStyle = '#1a100c'; ctx.lineWidth = 2 * s;
      for (const side of [-1, 1]) {
        ctx.beginPath(); ctx.arc(side * r * 0.92, -r * 0.15, r * 0.36, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
    } else if (sh.bossId === 'lich') {
      // 环绕冥骨护盾骷髅球
      const bones = Math.max(0, Math.floor(num(sh.boneShield, 0)));
      for (let i = 0; i < bones; i++) {
        const a = t * 2.4 + i * (Math.PI * 2 / Math.max(1, bones));
        const bx = Math.cos(a) * r * 1.38, by = Math.sin(a) * r * 1.18;
        ctx.fillStyle = '#e8d8ff'; ctx.strokeStyle = '#4c1f88'; ctx.lineWidth = 2 * s;
        ctx.beginPath(); ctx.arc(bx, by, 7.5 * s, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#6eff9a';
        ctx.beginPath(); ctx.arc(bx - 2 * s, by - 1 * s, 1.8 * s, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(bx + 2 * s, by - 1 * s, 1.8 * s, 0, Math.PI * 2); ctx.fill();
      }
    } else if (sh.bossId === 'matriarch' && !img) {
      for (const side of [-1, 1]) {
        ctx.fillStyle = '#8dff5e'; ctx.strokeStyle = '#1f5212'; ctx.lineWidth = 2 * s;
        ctx.beginPath(); ctx.arc(side * r * 0.85, r * 0.15, r * (0.28 + Math.sin(t * 7 + side) * 0.04), 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
    } else if (sh.bossId === 'lord' && !img) {
      ctx.fillStyle = 'rgba(200,28,58,0.82)'; ctx.strokeStyle = '#24050c'; ctx.lineWidth = 2 * s;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(side * r * 0.45, -r * 0.1);
        ctx.lineTo(side * r * 1.48, -r * 0.92);
        ctx.lineTo(side * r * 1.18, r * 0.18);
        ctx.closePath(); ctx.fill(); ctx.stroke();
      }
    }
  }
  // 冰霜减速 / 烈焰灼烧状态圈
  if (sh.slowTimer > 0) {
    ctx.strokeStyle = 'rgba(104,212,255,0.8)';
    ctx.lineWidth = 2.4 * s;
    ctx.beginPath(); ctx.arc(0, 0, r * 1.15, 0, Math.PI * 2); ctx.stroke();
  }
  if (sh.burnTimer > 0) {
    for (let i = 0; i < 3; i++) {
      const a = t * 5.2 + i * 2.1;
      ctx.fillStyle = i % 2 ? '#ff6e42' : '#ffe27a';
      ctx.beginPath(); ctx.arc(Math.cos(a) * r * 0.85, Math.sin(a) * r * 0.65 - r * 0.35, 3 * s, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
  // 头顶的位置：血条和铁锅层数的小盾牌都画在它上面
  const top = (img ? sh.y - r * SPRITE_H[key] / 2 : sh.y - r) - jumpZ * 38 * s;
  // 受伤普通/特殊僵尸 & 精英小头目：头顶血条与精英星标
  if (!sh.boss && num(sh.maxHp, 0) > 0 && (sh.elite || (num(sh.hp, 0) < sh.maxHp * 0.99 && num(sh.hp, 0) > 0))) {
    const bw = r * (sh.elite ? 1.9 : 1.5);
    const ratio = Math.max(0, Math.min(1, num(sh.hp, 0) / sh.maxHp));
    ctx.fillStyle = 'rgba(10,8,20,0.72)';
    roundRect(ctx, sh.x - bw / 2, top - 9 * s, bw, (sh.elite ? 4.8 : 3.6) * s, 2 * s); ctx.fill();
    ctx.fillStyle = sh.elite ? '#ffe27a' : kind === 'bomber' ? '#ffb03a' : kind === 'spitter' ? '#8dff5e' : kind === 'shielder' ? '#68d4ff' : kind === 'healer' ? '#6eff9a' : kind === 'ghost' ? '#7ce8ff' : '#ff6b5e';
    roundRect(ctx, sh.x - bw / 2, top - 9 * s, Math.max(1.5, bw * ratio), (sh.elite ? 4.8 : 3.6) * s, 2 * s); ctx.fill();
    if (sh.elite && sh.eliteName) {
      outlinedText(ctx, '★' + sh.eliteName, sh.x, top - 19 * s, 11 * s, '#ffe27a', { line: 2.5 * s });
    }
  }

  if (sh.boss) {
    // 即将召唤小僵尸时：外面一圈收缩的粉紫光环
    if (sh.summon != null && num(sh.summon, 1) < 0.9) {
      const k = Math.max(0, num(sh.summon, 0)) / 0.9;
      ctx.strokeStyle = 'rgba(255,140,220,' + (0.8 - 0.5 * k).toFixed(2) + ')';
      ctx.lineWidth = 3 * s;
      ctx.beginPath(); ctx.arc(sh.x, sh.y, r + 12 * s + 40 * s * k, 0, Math.PI * 2); ctx.stroke();
    }
    // 生命条
    const bw = r * 2.2;
    const maxHp = num(sh.maxHp, 0) > 0 ? sh.maxHp : Math.max(1, num(sh.hp, 1));
    const ratio = Math.max(0, Math.min(1, num(sh.hp, 0) / maxHp));
    ctx.fillStyle = 'rgba(10,8,20,0.7)';
    roundRect(ctx, sh.x - bw / 2, top - 14 * s, bw, 5 * s, 2.5 * s); ctx.fill();
    ctx.fillStyle = C.critRed;
    roundRect(ctx, sh.x - bw / 2, top - 14 * s, Math.max(1, bw * ratio), 5 * s, 2.5 * s); ctx.fill();
  }
  // 带甲壳的：头顶一排小盾牌，一个是一层壳，碎掉的变暗。画在钢板外面，不要贴着钢板边缘
  else if (num(sh.shell, 0) > 0 || num(sh.maxShell, 0) > 0) {
    const n = Math.max(1, Math.floor(num(sh.maxShell, 0) || num(sh.shell, 0)));
    const left = Math.max(0, Math.floor(num(sh.shell, 0)));
    const gw = 12 * s, gh = 7 * s, gap = 3 * s;
    const x0 = sh.x - (n * gw + (n - 1) * gap) / 2;
    const y = top - 26 * s;
    for (let i = 0; i < n; i++) {
      const x = x0 + i * (gw + gap);
      ctx.beginPath();
      ctx.moveTo(x + gw / 2, y);
      ctx.lineTo(x + gw, y + gh * 0.3);
      ctx.lineTo(x + gw * 0.78, y + gh * 0.85);
      ctx.lineTo(x + gw / 2, y + gh);
      ctx.lineTo(x + gw * 0.22, y + gh * 0.85);
      ctx.lineTo(x, y + gh * 0.3);
      ctx.closePath();
      ctx.fillStyle = i < left ? '#e8ecf2' : 'rgba(232,236,242,0.16)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(14,16,26,0.8)';
      ctx.lineWidth = 1.2 * s;
      ctx.stroke();
    }
  }
}

// 一只僵尸：身体和两只小短手朝前进方向（+x），头探在最前面。
// 头始终正着画——脸、乱发、铁锅、王冠才看得清；身体和手跟着速度方向转。
// 画在已经平移到弹幕中心的画布上，ang 是速度方向
function drawZombie(ctx, scene, sh, s, r, st, ang) {
  const t = num(scene.t, 0);
  const id = num(sh.id, 0);
  const flash = sh.hitFlash > 0;
  const skin = flash ? '#ffffff' : st.skin;
  const cloth = flash ? '#ffffff' : st.cloth;
  const dark = st.dark;
  const hr = r * st.headK;
  const hx = r * st.headX;
  const lw = Math.max(1.2, r * 0.09);
  const ph = t * 7 + id * 0.7;
  const sway = Math.sin(ph) * 0.16;              // 走起来左右摇摆
  const wave = Math.sin(ph * 1.3) * r * 0.06;    // 两只手一上一下地晃
  const layers = Math.max(0, Math.floor(num(sh.shell, 0)));

  ctx.save();
  ctx.rotate(sway);

  // 身体和手：转成前进方向朝 +x，拖在头的后面
  ctx.save();
  ctx.rotate(ang);
  // 披风（僵尸王）
  if (st.cape) drawCape(ctx, r, dark, lw, flash);
  // 身体：破衣服的深色圆角块，拖在头的后面（僵尸王的身体比头宽，是一副宽肩膀）
  const bw = r * (st.bodyK ? 1.0 : 0.95), bh = r * (st.bodyK || (st.simple ? 0.9 : 1.1));
  const bx = st.bodyK ? -r * 0.3 : -r * 0.525;
  ctx.save();
  ctx.translate(bx, 0);
  if (st.lean) ctx.rotate(st.lean);   // 狂奔僵尸身体前倾
  roundRect(ctx, -bw / 2, -bh / 2, bw, bh, r * 0.4);
  ctx.fillStyle = cloth; ctx.fill();
  ctx.strokeStyle = dark; ctx.lineWidth = lw; ctx.stroke();
  ctx.restore();
  // 两只小短手：朝前进方向伸着，从头两边探出来
  if (!st.simple) {
    const ay = r * (st.bodyK ? 0.62 : 0.45);
    ctx.lineCap = 'round';
    ctx.strokeStyle = dark; ctx.lineWidth = r * 0.32;
    ctx.beginPath();
    ctx.moveTo(-r * 0.12, -ay + wave); ctx.lineTo(r * 1.0, -ay * 0.88 - wave);
    ctx.moveTo(-r * 0.12, ay - wave); ctx.lineTo(r * 1.0, ay * 0.88 + wave);
    ctx.stroke();
    ctx.strokeStyle = skin; ctx.lineWidth = r * 0.18;
    ctx.beginPath();
    ctx.moveTo(-r * 0.12, -ay + wave); ctx.lineTo(r * 1.0, -ay * 0.88 - wave);
    ctx.moveTo(-r * 0.12, ay - wave); ctx.lineTo(r * 1.0, ay * 0.88 + wave);
    ctx.stroke();
  }
  ctx.restore();

  // 头：朝前进方向探出去，但始终正着画
  ctx.save();
  ctx.translate(Math.cos(ang) * hx, Math.sin(ang) * hx);
  ctx.fillStyle = skin;
  ctx.beginPath(); ctx.arc(0, 0, hr, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = dark; ctx.lineWidth = lw; ctx.stroke();
  // 脸
  drawFace(ctx, scene, sh, hr, st, dark, layers);
  // 头顶一撮乱发（扣着铁锅的时候被锅盖住，戴王冠的僵尸王也不画）
  if (!st.simple && layers === 0 && !st.crown) {
    ctx.strokeStyle = dark; ctx.lineWidth = Math.max(1.2, r * 0.09); ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-hr * 0.3, -hr * 0.9); ctx.lineTo(-hr * 0.5, -hr * 1.3);
    ctx.moveTo(0, -hr * 0.98); ctx.lineTo(hr * 0.08, -hr * 1.44);
    ctx.moveTo(hr * 0.3, -hr * 0.9); ctx.lineTo(hr * 0.54, -hr * 1.24);
    ctx.stroke();
  }
  // 红头带（狂奔僵尸）：横跨额头的一道红带，脑后飘着两根带子
  if (st.band) {
    ctx.lineCap = 'round';
    ctx.strokeStyle = flash ? '#ffffff' : '#d92b20';
    ctx.lineWidth = Math.max(2, hr * 0.3);
    ctx.beginPath(); ctx.arc(0, 0, hr * 0.8, -2.85, -0.29); ctx.stroke();
    ctx.lineWidth = Math.max(1.5, hr * 0.2);
    ctx.beginPath();
    ctx.moveTo(-hr * 0.78, -hr * 0.36); ctx.lineTo(-hr * 1.42, -hr * 0.7);
    ctx.moveTo(-hr * 0.8, -hr * 0.22); ctx.lineTo(-hr * 1.38, -hr * 0.06);
    ctx.stroke();
  }
  // 铁锅（带甲壳的）
  if (layers > 0) drawPot(ctx, hr, layers, dark, lw, flash);
  // 王冠（僵尸王）
  if (st.crown) drawCrown(ctx, hr, dark, lw);
  ctx.restore();

  // 最外层那一圈钢板：套在整只僵尸外面
  if (layers > 0) drawPlate(ctx, scene, r, layers, dark, s, flash);

  ctx.restore();
}

// 僵尸的脸：两只大小不一的白眼睛、一颗门牙。寄生僵尸身体里是两个深色的核。画在头的位置上
function drawFace(ctx, scene, sh, hr, st, dark, layers) {
  const t = num(scene.t, 0);
  if (st.cores) {
    // 两个深色的核，像两张并排的脸：一看就知道打爆会变成两只
    const wob = Math.sin(t * 6 + num(sh.id, 0)) * hr * 0.05;
    for (const side of [-1, 1]) {
      const cx = side * (hr * 0.46 - wob), cy = side * hr * 0.04, cr = hr * 0.37;
      ctx.fillStyle = 'rgba(46,12,74,0.92)';
      ctx.beginPath(); ctx.arc(cx, cy, cr, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = Math.max(0.8, hr * 0.07);
      ctx.stroke();
      // 每个核里一张脸：一只大眼、一只小眼、一颗牙
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(cx - cr * 0.34, cy - cr * 0.16, cr * 0.28, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(cx + cr * 0.34, cy - cr * 0.1, cr * 0.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillRect(cx - cr * 0.12, cy + cr * 0.3, cr * 0.24, cr * 0.24);
    }
    return;
  }
  // 扣着铁锅的时候眼睛往下挪一点，别被锅沿挡住
  const ey = layers > 0 ? 0.02 : -0.12;
  const big = { x: -hr * 0.22, y: hr * ey, r: hr * 0.32 };
  const small = { x: hr * 0.34, y: hr * (ey + 0.08), r: hr * 0.21 };
  // 眼白：一只大一只小
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = dark; ctx.lineWidth = Math.max(0.8, hr * 0.08);
  ctx.beginPath(); ctx.arc(big.x, big.y, big.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.arc(small.x, small.y, small.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  // 眼珠
  ctx.fillStyle = dark;
  ctx.beginPath(); ctx.arc(big.x + big.r * 0.2, big.y + big.r * 0.1, big.r * 0.42, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(small.x + small.r * 0.2, small.y + small.r * 0.1, small.r * 0.45, 0, Math.PI * 2); ctx.fill();
  // 凶相：眉毛往中间压
  if (st.angry) {
    ctx.strokeStyle = dark; ctx.lineWidth = Math.max(1, hr * 0.12); ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(big.x - big.r * 0.95, big.y - big.r * 1.25); ctx.lineTo(big.x + big.r * 0.75, big.y - big.r * 0.75);
    ctx.moveTo(small.x + small.r * 1.0, small.y - small.r * 1.5); ctx.lineTo(small.x - small.r * 0.8, small.y - small.r * 0.85);
    ctx.stroke();
  }
  // 嘴：一条短线，下面挂一颗门牙
  ctx.strokeStyle = dark; ctx.lineWidth = Math.max(1, hr * 0.1); ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-hr * 0.3, hr * 0.48); ctx.lineTo(hr * 0.3, hr * 0.48);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-hr * 0.08, hr * 0.48, hr * 0.16, hr * 0.2);
}

// 僵尸王的披风：从肩膀往后展开，后摆是波浪边。画在身体所在的（转成前进方向的）画布上
function drawCape(ctx, r, dark, lw, flash) {
  ctx.beginPath();
  ctx.moveTo(r * 0.1, -r * 0.86);
  ctx.quadraticCurveTo(-r * 0.75, -r * 1.2, -r * 1.32, -r * 0.78);
  ctx.quadraticCurveTo(-r * 1.6, -r * 0.4, -r * 1.26, -r * 0.16);
  ctx.quadraticCurveTo(-r * 1.62, r * 0.14, -r * 1.32, r * 0.5);
  ctx.quadraticCurveTo(-r * 1.5, r * 0.9, -r * 1.1, r * 0.98);
  ctx.quadraticCurveTo(-r * 0.6, r * 1.16, r * 0.1, r * 0.86);
  ctx.closePath();
  ctx.fillStyle = flash ? '#ffffff' : '#4a2a7c';
  ctx.fill();
  ctx.strokeStyle = dark; ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.stroke();
  if (!flash) {
    // 披风上的两道褶
    ctx.strokeStyle = 'rgba(18,6,38,0.55)'; ctx.lineWidth = lw; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-r * 0.1, -r * 0.5); ctx.quadraticCurveTo(-r * 0.7, -r * 0.56, -r * 1.1, -r * 0.42);
    ctx.moveTo(-r * 0.1, r * 0.5); ctx.quadraticCurveTo(-r * 0.7, r * 0.56, -r * 1.05, r * 0.6);
    ctx.stroke();
  }
}

// 铁锅僵尸头上扣的铁锅：锅底朝上，顶上一颗把手，两侧各一只锅耳。层数越多锅越厚。画在头的位置上
function drawPot(ctx, hr, layers, dark, lw, flash) {
  const pr = hr * (1.08 + 0.05 * layers);
  const rimY = -hr * 0.36;
  const th = Math.asin(Math.max(-0.9, Math.min(0, rimY / pr)));
  const half = pr * Math.cos(th);
  ctx.beginPath();
  ctx.arc(0, 0, pr, Math.PI - th, Math.PI * 2 + th);
  ctx.closePath();
  ctx.fillStyle = flash ? '#ffffff' : '#5d646d';
  ctx.fill();
  ctx.strokeStyle = dark; ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.stroke();
  // 锅沿：一道亮边，层数越多越厚
  ctx.strokeStyle = flash ? '#ffffff' : '#9aa3ae';
  ctx.lineWidth = Math.max(1.2, hr * 0.1 * (1 + 0.5 * (layers - 1)));
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-half, rimY); ctx.lineTo(half, rimY);
  ctx.stroke();
  // 两侧的锅耳
  ctx.strokeStyle = dark; ctx.lineWidth = Math.max(2, hr * 0.24);
  ctx.beginPath();
  ctx.moveTo(-half, rimY); ctx.lineTo(-half - hr * 0.2, rimY - hr * 0.12);
  ctx.moveTo(half, rimY); ctx.lineTo(half + hr * 0.2, rimY - hr * 0.12);
  ctx.stroke();
  ctx.strokeStyle = flash ? '#ffffff' : '#7c8590'; ctx.lineWidth = Math.max(1, hr * 0.12);
  ctx.beginPath();
  ctx.moveTo(-half, rimY); ctx.lineTo(-half - hr * 0.2, rimY - hr * 0.12);
  ctx.moveTo(half, rimY); ctx.lineTo(half + hr * 0.2, rimY - hr * 0.12);
  ctx.stroke();
  // 锅底的把手
  ctx.fillStyle = flash ? '#ffffff' : '#3d424a';
  ctx.beginPath(); ctx.arc(0, -pr - hr * 0.1, Math.max(1.5, hr * 0.18), 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = dark; ctx.lineWidth = lw * 0.8; ctx.stroke();
  if (!flash) {
    ctx.strokeStyle = 'rgba(255,255,255,0.45)'; ctx.lineWidth = Math.max(1, hr * 0.08);
    ctx.beginPath(); ctx.arc(0, 0, pr * 0.72, -2.3, -1.5); ctx.stroke();
  }
}

// 最外层的钢板：一圈带铆钉的铁环，跟着时间慢慢转，看上去有分量
function drawPlate(ctx, scene, r, layers, dark, s, flash) {
  const rr = r * 1.22;
  const thick = (3.2 + layers * 1.4) * s;
  ctx.save();
  ctx.rotate(num(scene.t, 0) * 0.6);
  ctx.strokeStyle = dark; ctx.lineWidth = thick + 2 * s;
  ctx.beginPath(); ctx.arc(0, 0, rr, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = flash ? '#ffffff' : '#aeb7c3';
  ctx.lineWidth = thick;
  ctx.beginPath(); ctx.arc(0, 0, rr, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = flash ? '#ffffff' : '#3d424a';
  const n = 6 + layers * 2;
  for (let i = 0; i < n; i++) {
    const a = i * Math.PI * 2 / n;
    ctx.beginPath(); ctx.arc(Math.cos(a) * rr, Math.sin(a) * rr, Math.max(1, thick * 0.28), 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

// 僵尸王的金王冠：三根尖，冠沿一道金边，中间一颗红宝石。画在头的位置上
function drawCrown(ctx, hr, dark, lw) {
  const cw = hr * 0.6, ch = hr * 0.4, cy = -hr * 0.95;
  ctx.beginPath();
  ctx.moveTo(-cw, cy + ch);
  ctx.lineTo(-cw * 0.95, cy);
  ctx.lineTo(-cw * 0.4, cy + ch * 0.55);
  ctx.lineTo(0, cy - ch * 0.2);
  ctx.lineTo(cw * 0.4, cy + ch * 0.55);
  ctx.lineTo(cw * 0.95, cy);
  ctx.lineTo(cw, cy + ch);
  ctx.closePath();
  ctx.fillStyle = C.brassLight; ctx.fill();
  ctx.strokeStyle = dark; ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.stroke();
  ctx.fillStyle = C.brass;
  ctx.fillRect(-cw, cy + ch - hr * 0.15, cw * 2, hr * 0.15);
  ctx.fillStyle = C.critRed;
  ctx.beginPath(); ctx.arc(0, cy + ch * 0.42, Math.max(1, hr * 0.09), 0, Math.PI * 2); ctx.fill();
}

// 钱袋僵尸：一只抱着鼓鼓的钱袋的僵尸，外面一圈呼吸的金色光环，四颗小星星绕着转
function drawGoldShot(ctx, scene, sh, s, r) {
  const t = num(scene.t, 0);
  const pulse = 0.5 + Math.sin(t * 7) * 0.5;
  ctx.save();
  ctx.strokeStyle = 'rgba(255,226,122,' + (0.25 + 0.45 * pulse).toFixed(2) + ')';
  ctx.lineWidth = 2 * s;
  ctx.beginPath(); ctx.arc(sh.x, sh.y, r * (1.5 + 0.3 * pulse), 0, Math.PI * 2); ctx.stroke();
  ctx.restore();

  const img = assetOf(scene, 'zombie_bag');
  if (img) {
    const ang = Math.atan2(num(sh.vy, 0), num(sh.vx, 0));
    ctx.save();
    ctx.translate(sh.x, sh.y);
    drawZombieSprite(ctx, scene, sh, img, r, ang, r * SPRITE_H.zombie_bag);
    ctx.restore();
  } else {
    drawGoldZombie(ctx, scene, sh, s, r);
  }

  for (let i = 0; i < 4; i++) {
    const a = t * 2.4 + i * Math.PI / 2;
    const k = 0.5 + 0.5 * Math.sin(t * 5 + i * 1.7);
    ctx.fillStyle = 'rgba(255,250,220,' + (0.35 + 0.6 * k).toFixed(2) + ')';
    ctx.beginPath(); ctx.arc(sh.x + Math.cos(a) * r * 1.9, sh.y + Math.sin(a) * r * 1.9, (1.2 + 1.4 * k) * s, 0, Math.PI * 2); ctx.fill();
  }
}

// 钱袋僵尸的程序化画法：站着抱一只钱袋
function drawGoldZombie(ctx, scene, sh, s, r) {
  const t = num(scene.t, 0);
  const flash = sh.hitFlash > 0;
  const skin = flash ? '#ffffff' : '#a9c08f';
  const dark = '#1b2615';
  const lw = Math.max(1.2, r * 0.09);
  const sway = Math.sin(t * 7 + num(sh.id, 0) * 0.7) * 0.14;
  const hr = r * 0.5, hy = -r * 0.42;
  ctx.save();
  ctx.translate(sh.x, sh.y);
  if (flash) ctx.scale(1.12, 1.12);
  ctx.rotate(sway);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  // 身体
  roundRect(ctx, -r * 0.56, -r * 0.16, r * 1.12, r * 0.95, r * 0.3);
  ctx.fillStyle = flash ? '#ffffff' : '#4b4356'; ctx.fill();
  ctx.strokeStyle = dark; ctx.lineWidth = lw; ctx.stroke();
  // 头
  ctx.fillStyle = skin;
  ctx.beginPath(); ctx.arc(0, hy, hr, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = dark; ctx.lineWidth = lw; ctx.stroke();
  // 脸：两只大小不一的白眼睛、一颗门牙
  ctx.fillStyle = '#ffffff'; ctx.lineWidth = Math.max(0.8, hr * 0.09);
  ctx.beginPath(); ctx.arc(-hr * 0.26, hy - hr * 0.14, hr * 0.32, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.arc(hr * 0.3, hy - hr * 0.06, hr * 0.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = dark;
  ctx.beginPath(); ctx.arc(-hr * 0.2, hy - hr * 0.12, hr * 0.13, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(hr * 0.34, hy - hr * 0.05, hr * 0.09, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = dark; ctx.lineWidth = Math.max(1, hr * 0.11);
  ctx.beginPath(); ctx.moveTo(-hr * 0.3, hy + hr * 0.42); ctx.lineTo(hr * 0.3, hy + hr * 0.42); ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-hr * 0.08, hy + hr * 0.42, hr * 0.16, hr * 0.2);
  // 钱袋
  drawMoneyBag(ctx, 0, r * 0.46, r * 0.72, dark, lw, flash);
  // 抱着钱袋的两只小短手
  ctx.strokeStyle = dark; ctx.lineWidth = r * 0.32;
  ctx.beginPath();
  ctx.moveTo(-r * 0.72, r * 0.1); ctx.lineTo(-r * 0.36, r * 0.5);
  ctx.moveTo(r * 0.72, r * 0.1); ctx.lineTo(r * 0.36, r * 0.5);
  ctx.stroke();
  ctx.strokeStyle = skin; ctx.lineWidth = r * 0.17;
  ctx.beginPath();
  ctx.moveTo(-r * 0.72, r * 0.1); ctx.lineTo(-r * 0.36, r * 0.5);
  ctx.moveTo(r * 0.72, r * 0.1); ctx.lineTo(r * 0.36, r * 0.5);
  ctx.stroke();
  ctx.restore();
}

// 钱袋：袋口扎着，下面鼓鼓的，袋子上一个「¥」
function drawMoneyBag(ctx, x, y, u, dark, lw, flash) {
  ctx.beginPath();
  ctx.moveTo(x - u * 0.3, y - u * 0.6);
  ctx.quadraticCurveTo(x - u * 1.02, y - u * 0.08, x - u * 0.66, y + u * 0.58);
  ctx.quadraticCurveTo(x, y + u * 1.0, x + u * 0.66, y + u * 0.58);
  ctx.quadraticCurveTo(x + u * 1.02, y - u * 0.08, x + u * 0.3, y - u * 0.6);
  ctx.closePath();
  ctx.fillStyle = flash ? '#ffffff' : '#e2b055';
  ctx.fill();
  ctx.strokeStyle = dark; ctx.lineWidth = lw; ctx.stroke();
  // 扎袋口的绳子
  ctx.strokeStyle = dark; ctx.lineWidth = Math.max(1, lw * 0.9); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x - u * 0.32, y - u * 0.6); ctx.lineTo(x + u * 0.32, y - u * 0.6); ctx.stroke();
  // 袋子上的「¥」：两撇一竖加两横
  const cy = y + u * 0.2, v = u * 0.52;
  ctx.strokeStyle = flash ? dark : '#5a3008';
  ctx.lineWidth = Math.max(1.2, u * 0.17);
  ctx.beginPath();
  ctx.moveTo(x - v * 0.62, cy - v * 0.85); ctx.lineTo(x, cy - v * 0.05); ctx.lineTo(x + v * 0.62, cy - v * 0.85);
  ctx.moveTo(x, cy - v * 0.05); ctx.lineTo(x, cy + v * 0.9);
  ctx.moveTo(x - v * 0.62, cy + v * 0.14); ctx.lineTo(x + v * 0.62, cy + v * 0.14);
  ctx.moveTo(x - v * 0.62, cy + v * 0.5); ctx.lineTo(x + v * 0.62, cy + v * 0.5);
  ctx.stroke();
}

// 链条与链锤：按最近十几帧的真实位置画拖尾，甩得越快拖尾越长越亮
function drawChain(ctx, scene) {
  const app = scene.app;
  const g = scene.game;
  const c = g.core;
  const p = g.pivot;
  const s = playScale(app);
  const t = num(scene.t, 0);
  const sp = g.coreSpeed || 0;
  const hot = Math.min(1, sp / SWING.launchRef);
  const od = g.overdrive > 0;

  // 拖尾：一条经过所有记录点的平滑曲线，从链锤往回越来越细、越来越透明。
  // 用中点二次贝塞尔把折线抹圆，再叠三层颜色：外层橙红光晕、中层金黄、内层白热的芯。
  // 拖尾：先画两个锤头的，再画链条和锤头
  const effInfo = BALL_EFFECT_INFO[g.effect || 'none'] || BALL_EFFECT_INFO.none;
  drawTrail(ctx, c, scene.trail, g.coreSize, od, t, effInfo.color);
  const h2 = g.core2 || null;
  if (h2) drawTrail(ctx, h2, scene.trail2, g.coreSize * 0.8, od, t, effInfo.color);

  // 链锤皮肤：装备了哪种链锤就用哪种外观，没有对应皮肤时用默认的那张（不再用带黑粗边的 fx_flame 贴图）
  const hammer = assetOf(scene, 'hammer_' + (scene.ball || 'amber')) || assetOf(scene, 'hammer');
  // 链条与锤头的地面投影（偏移到右下方，营造真实悬空重量感）
  drawChainShadow(ctx, p.x, p.y, c.x, c.y, g.coreSize, s);
  drawLinks(ctx, p.x, p.y, c.x, c.y, s, hot);
  drawHammer(ctx, c, p.x, p.y, hammer, g.coreSize, s, t, od, hot, g.whipTimer > 0, effInfo.color, g.effect);
  // 双锤：第二个锤头拴在第一个锤头后面
  if (h2) {
    drawChainShadow(ctx, c.x, c.y, h2.x, h2.y, g.coreSize * 0.9, s);
    drawLinks(ctx, c.x, c.y, h2.x, h2.y, s, Math.min(1, (g.core2Speed || 0) / SWING.launchRef));
    drawHammer(ctx, h2, c.x, c.y, hammer, g.coreSize * 0.92, s, t, od, Math.min(1, (g.core2Speed || 0) / SWING.launchRef), false, effInfo.color, g.effect);
  }
}

// 链条与锤头的柔和地面阴影：让武器明显浮在地面上方
function drawChainShadow(ctx, ax, ay, bx, by, r, s) {
  const ox = 6 * s, oy = 11 * s;
  ctx.save();
  ctx.strokeStyle = 'rgba(0,0,0,0.22)';
  ctx.lineWidth = 4.2 * s;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(ax + ox, ay + oy); ctx.lineTo(bx + ox, by + oy); ctx.stroke();
  const sg = ctx.createRadialGradient(bx + ox, by + oy, r * 0.1, bx + ox, by + oy, r * 1.15);
  sg.addColorStop(0, 'rgba(0,0,0,0.34)');
  sg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sg;
  ctx.beginPath(); ctx.ellipse(bx + ox, by + oy, r * 1.15, r * 0.72, 0, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// 拖尾：一条经过所有记录点的平滑曲线，从链锤往回越来越细、越来越透明。
// 用中点二次贝塞尔把折线抹圆，再叠三层颜色：外层橙红光晕、中层金黄、内层白热的芯。
// head 是锤头的当前位置，trail 是它最近十几帧的位置（从旧到新）
function drawTrail(ctx, head, trail, base, od, t, effectColor) {
  if (!trail || trail.length <= 2) return;
  // 过滤静止时堆叠在原地的点，避免急停或慢速挥动时拖尾鼓成色块
  const pts = [head];
  for (let i = trail.length - 1; i >= 0; i--) {
    const prev = pts[pts.length - 1];
    if (Math.hypot(trail[i].x - prev.x, trail[i].y - prev.y) >= 1.5) pts.push(trail[i]);
  }
  if (pts.length <= 2) return;
  // 按离链锤的距离决定每一节的粗细与透明度
  const lens = [0];
  for (let i = 1; i < pts.length; i++) lens.push(lens[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  const total = lens[lens.length - 1] || 1;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // 先用不过冲的中点二次贝塞尔把折线抹圆，再用圆头渐变线分段绘制：
  // 彻底消除 180° 急转/甩鞭换向时手工四边形法线翻转产生的三角尖角与折痕
  const curve = [];
  const SUB = 4;
  const kAt = i => 1 - lens[i] / total;   // 1 在链锤处，0 在尾尖
  const push = (x, y, k) => curve.push({ x, y, k });
  push(pts[0].x, pts[0].y, kAt(0));
  for (let i = 1; i < pts.length - 1; i++) {
    const p0 = pts[i - 1], p1 = pts[i], p2 = pts[i + 1];
    const ax = (p0.x + p1.x) / 2, ay = (p0.y + p1.y) / 2, bx = (p1.x + p2.x) / 2, by = (p1.y + p2.y) / 2;
    const ka = (kAt(i - 1) + kAt(i)) / 2, kb = (kAt(i) + kAt(i + 1)) / 2;
    for (let j = 0; j < SUB; j++) {
      const tt = (j + 1) / SUB, u = 1 - tt;
      const k = ka * (1 - tt) + kb * tt;
      push(u * u * ax + 2 * u * tt * p1.x + tt * tt * bx, u * u * ay + 2 * u * tt * p1.y + tt * tt * by, k);
    }
  }
  const last = pts.length - 1;
  push(pts[last].x, pts[last].y, kAt(last));
  // 按从尾到头顺序画圆头线段：急转弯处无缝圆角衔接，不会出现接缝亮斑或三角折刺
  const ribbon = (width, color, flame) => {
    for (let i = curve.length - 1; i > 0; i--) {
      const a = curve[i], b = curve[i - 1];
      const km = (a.k + b.k) / 2;
      if (km <= 0.03) continue;
      const wob = flame ? 1 + 0.16 * Math.sin(t * 26 + i * 0.9) : 1;
      const w = Math.max(1, width * km * wob);
      ctx.strokeStyle = color(km);
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  };
  // 轻微降低圆头分段叠加的不透明度，保证尾迹柔顺且不发灰过曝
  if (od) {
    // 暴走时整条拖尾变成鲜红的火焰：外层深红、中层橙红、内层亮黄
    ribbon(base * 3.5, k => 'rgba(186,24,14,' + (0.28 * k * k).toFixed(3) + ')', true);
    ribbon(base * 2.1, k => 'rgba(255,82,24,' + (0.48 * k * k).toFixed(3) + ')', true);
    ribbon(base * 1.0, k => 'rgba(255,236,130,' + (0.72 * k * k * k).toFixed(3) + ')', true);
  } else {
    const rgb = hexToRgb(effectColor);
    ribbon(base * 3.2, k => 'rgba(' + Math.round(rgb[0] * 0.72) + ',' + Math.round(rgb[1] * 0.55) + ',' + Math.round(rgb[2] * 0.55) + ',' + (0.18 * k * k).toFixed(3) + ')');
    ribbon(base * 2.0, k => 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + (0.40 * k * k).toFixed(3) + ')');
    ribbon(base * 0.95, k => 'rgba(255,248,226,' + (0.68 * k * k * k).toFixed(3) + ')');
  }
  ctx.restore();
}

// 一段链条：带金属高光与高速反光
function drawLinks(ctx, ax, ay, bx, by, s, hot) {
  const dx = bx - ax, dy = by - ay;
  const d = Math.hypot(dx, dy) || 1;
  const links = Math.max(4, Math.round(d / (12 * s)));
  ctx.save();
  ctx.translate(ax, ay);
  ctx.rotate(Math.atan2(dy, dx));
  for (let i = 1; i < links; i++) {
    const x = d * i / links;
    ctx.beginPath();
    if (i % 2) ctx.ellipse(x, 0, 6.6 * s, 3.5 * s, 0, 0, Math.PI * 2);
    else ctx.ellipse(x, 0, 3.5 * s, 6.6 * s, 0, 0, Math.PI * 2);
    ctx.strokeStyle = '#0d1016'; ctx.lineWidth = 3.8 * s; ctx.stroke();
    ctx.strokeStyle = (hot || 0) > 0.65 ? '#8f98a6' : '#646d7a'; ctx.lineWidth = 2.0 * s; ctx.stroke();
    ctx.strokeStyle = 'rgba(235,242,255,0.45)'; ctx.lineWidth = 0.8 * s; ctx.stroke();
  }
  ctx.restore();
}

// 一个锤头。(fromX, fromY) 是这条链的另一端：贴图跟着链条的方向转，锤头朝着链条绷出去的方向。
// 元素链锤在高速时叠加元素色的辉光，暴走时是程序化画的等离子火弧
function drawHammer(ctx, c, fromX, fromY, hammer, r, s, t, od, hot, whip, effColor, effect) {
  ctx.save();
  const plain = !effect || effect === 'none';
  if (plain) {
    // 最初的那把锤：甩得快时外层发一圈柔光。光晕跟着速度淡入淡出，锤头的轮廓始终清楚
    if (hot > 0.15) {
      ctx.globalAlpha = hot * 0.55;
      const gr = r * (2.2 + hot);
      const glow = ctx.createRadialGradient(c.x, c.y, r * 0.6, c.x, c.y, gr);
      glow.addColorStop(0, od ? 'rgba(255,214,180,0.9)' : 'rgba(255,240,180,0.9)');
      glow.addColorStop(1, od ? 'rgba(255,50,20,0)' : 'rgba(255,140,60,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(c.x, c.y, gr, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
  } else if (hot > 0.12 || od || effect === 'void' || effect === 'reaper') {
    // 元素链锤：融入元素色的辉光
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const rgb = hexToRgb(od ? '#ff5a2e' : (effColor || '#ffb03a'));
    const gr = r * (2.2 + hot * 1.1 + (od ? 0.5 : 0));
    const glow = ctx.createRadialGradient(c.x, c.y, r * 0.4, c.x, c.y, gr);
    glow.addColorStop(0, 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + (0.48 + (od ? 0.2 : hot * 0.2)).toFixed(2) + ')');
    glow.addColorStop(1, 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(c.x, c.y, gr, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  if (hammer) {
    // 若为黑洞锤/血月镰锤，在贴图外围叠一圈动态引力/血月光弧
    if (effect === 'void') {
      ctx.save(); ctx.translate(c.x, c.y);
      ctx.strokeStyle = 'rgba(180,136,255,0.75)'; ctx.lineWidth = 2.2 * s;
      for (let i = 0; i < 2; i++) { const a0 = t * 4.5 + i * Math.PI; ctx.beginPath(); ctx.arc(0, 0, r * 1.46, a0, a0 + 1.65); ctx.stroke(); }
      ctx.restore();
    } else if (effect === 'reaper') {
      ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(t * 2.2);
      ctx.strokeStyle = 'rgba(255,77,109,0.78)'; ctx.lineWidth = 3.0 * s; ctx.lineCap = 'round';
      for (let i = 0; i < 2; i++) { const a0 = i * Math.PI; ctx.beginPath(); ctx.arc(0, 0, r * 1.5, a0, a0 + 1.35); ctx.stroke(); }
      ctx.restore();
    }
    const maxD = effect === 'reaper' ? r * 3.1 : r * 2.7;
    const hw = hammer.width || 1, hh = hammer.height || 1;
    const k = maxD / Math.max(hw, hh);
    const dw = hw * k, dh = hh * k;
    // 贴图跟着链条的方向转（从支点指向锤头）。这是「锤子拴在链子上甩」的全部视觉依据：
    // 手指一带、链条一甩，锤头的朝向立刻跟着变，链子绷没绷、往哪边绷一眼就能看出来。
    // 中间有一版把它改成了「脸始终朝上，只随横向速度倾斜」：物理一点没动，
    // 但锤头看上去只是一张贴着拖尾平移的图，玩起来就是「没有弹簧感了」。
    // 血月镰锤是横着的双月刃：长轴横在链条上（像链子末端横着一把镰），其余锤头的长轴顺着链条
    const along = effect === 'reaper' ? Math.PI / 2 : 0;
    // 甩得越快，顺着链条方向拉得越长一点（最多 8%）：像被离心力往外拽
    const stretch = 1 + hot * 0.08;
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(Math.atan2(c.y - fromY, c.x - fromX) + along);
    if (along) ctx.scale(1 / Math.sqrt(stretch), stretch); else ctx.scale(stretch, 1 / Math.sqrt(stretch));
    ctx.drawImage(hammer, -dw / 2, -dh / 2, dw, dh);
    ctx.restore();
  } else if (effect === 'void') {
    // 黑洞锤兜底漩涡球芯 + 吸积光环
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.strokeStyle = 'rgba(180,136,255,0.75)'; ctx.lineWidth = 2.4 * s;
    for (let i = 0; i < 2; i++) {
      const a0 = t * 4.5 + i * Math.PI;
      ctx.beginPath(); ctx.arc(0, 0, r * 1.38, a0, a0 + 1.8); ctx.stroke();
    }
    const vg = ctx.createRadialGradient(-r * 0.2, -r * 0.2, r * 0.1, 0, 0, r * 1.05);
    vg.addColorStop(0, '#140826'); vg.addColorStop(0.7, '#4d2298'); vg.addColorStop(1, '#c89bff');
    ctx.fillStyle = vg;
    ctx.beginPath(); ctx.arc(0, 0, r * 1.05, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#efe2ff'; ctx.lineWidth = 1.6 * s; ctx.stroke();
    ctx.restore();
  } else if (effect === 'reaper') {
    // 血月镰锤兜底猩红双弯刃刺球
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(t * 2.2);
    ctx.strokeStyle = '#ff4d6d'; ctx.lineWidth = 4.2 * s; ctx.lineCap = 'round';
    for (let i = 0; i < 2; i++) {
      const a0 = i * Math.PI;
      ctx.beginPath(); ctx.arc(0, 0, r * 1.28, a0, a0 + 1.55); ctx.stroke();
    }
    const rg = ctx.createRadialGradient(0, 0, r * 0.1, 0, 0, r);
    rg.addColorStop(0, '#ffd8de'); rg.addColorStop(0.45, '#ff3a5e'); rg.addColorStop(1, '#4a0818');
    ctx.fillStyle = rg;
    ctx.beginPath(); ctx.arc(0, 0, r * 0.98, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#20040c'; ctx.lineWidth = 2 * s; ctx.stroke();
    ctx.restore();
  } else {
    drawHammerBall(ctx, c, r);
  }
  // 暴走：旋转的三弧等离子烈焰环（lighter 叠加，无黑边贴图感）
  if (od) {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const a0 = t * 5.2 + i * (Math.PI * 2 / 3);
      ctx.strokeStyle = i % 2 ? 'rgba(255,220,100,0.82)' : 'rgba(255,78,34,0.86)';
      ctx.lineWidth = (4.2 - i * 0.6) * s;
      ctx.beginPath(); ctx.arc(0, 0, r * (1.42 + Math.sin(t * 16 + i) * 0.12), a0, a0 + 1.35); ctx.stroke();
    }
    ctx.restore();
  }
  // 甩鞭蓄势：锐利白金脉冲环
  if (whip) {
    const wk = 0.5 + Math.sin(t * 28) * 0.5;
    ctx.strokeStyle = 'rgba(255,248,180,' + (0.65 + 0.35 * wk).toFixed(2) + ')';
    ctx.lineWidth = 2.6 * s;
    ctx.beginPath(); ctx.arc(c.x, c.y, r * (1.42 + 0.24 * wk), 0, Math.PI * 2); ctx.stroke();
  }
  ctx.restore();
}

// ---- 新武器绘制：青霄飞剑 / 回旋战刃 / 星环圣刃 ----
function drawAltWeapon(ctx, scene) {
  const g = scene.game;
  const s = playScale(scene.app);
  const t = num(scene.t, 0);
  const od = g.overdrive > 0;
  if (g.weaponType === 'sword') drawSwordWeapon(ctx, scene, g, s, t, od);
  else if (g.weaponType === 'boomerang') drawBoomerangWeapon(ctx, scene, g, s, t, od);
  else if (g.weaponType === 'orbit') drawOrbitWeapon(ctx, scene, g, s, t, od);
  else if (g.weaponType === 'beam') drawBeamWeapon(ctx, scene, g, s, t, od);
  else if (g.weaponType === 'drone') drawDroneWeapon(ctx, scene, g, s, t, od);
  else if (g.weaponType === 'mine') drawMineWeapon(ctx, scene, g, s, t, od);
}

function drawSpriteWeapon(ctx, img, x, y, ang, size, spinOffset) {
  const hw = img.width || 1, hh = img.height || 1;
  const k = size / Math.max(hw, hh);
  const dw = hw * k, dh = hh * k;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang + (spinOffset || 0));
  ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
  ctx.restore();
}

function drawSwordBlade(ctx, x, y, ang, len, col, glow, od) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(ang);
  // 灵气发光晕
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const rg = ctx.createRadialGradient(len * 0.1, 0, len * 0.08, len * 0.1, 0, len * 0.9);
  rg.addColorStop(0, od ? 'rgba(255,220,110,0.85)' : glow);
  rg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = rg;
  ctx.beginPath(); ctx.arc(len * 0.1, 0, len * 0.9, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  // 剑身（修长双刃晶体飞剑）
  const bladeCol = od ? '#ff7c3a' : col;
  ctx.fillStyle = bladeCol;
  ctx.strokeStyle = '#0e192a';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(len * 0.85, 0);
  ctx.lineTo(-len * 0.18, -len * 0.19);
  ctx.lineTo(-len * 0.34, 0);
  ctx.lineTo(-len * 0.18, len * 0.19);
  ctx.closePath();
  ctx.fill(); ctx.stroke();
  // 白亮剑脊高光
  ctx.strokeStyle = '#f8ffff';
  ctx.lineWidth = Math.max(1.2, len * 0.07);
  ctx.beginPath(); ctx.moveTo(-len * 0.24, 0); ctx.lineTo(len * 0.72, 0); ctx.stroke();
  // 金色护手与剑柄
  ctx.fillStyle = '#ffe27a';
  roundRect(ctx, -len * 0.32, -len * 0.26, len * 0.12, len * 0.52, 2); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = '#40260a'; ctx.lineWidth = Math.max(2, len * 0.11); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-len * 0.33, 0); ctx.lineTo(-len * 0.62, 0); ctx.stroke();
  ctx.fillStyle = '#68f2e8';
  ctx.beginPath(); ctx.arc(-len * 0.66, 0, Math.max(2, len * 0.09), 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawSwordWeapon(ctx, scene, g, s, t, od) {
  const img = assetOf(scene, 'weapon_sword');
  // 环绕待命飞剑
  for (let i = 0; i < (g.orbitBlades || []).length; i++) {
    const b = g.orbitBlades[i];
    const bob = Math.sin(t * 5 + i * 1.4) * 2.5 * s;
    const len = 26 * s * Math.min(1.5, g.projScale || 1);
    if (img) drawSpriteWeapon(ctx, img, b.x, b.y + bob, b.a, len * 1.15, Math.PI / 4);
    else drawSwordBlade(ctx, b.x, b.y + bob, b.a, 18 * s * Math.min(1.5, g.projScale || 1), '#7ef9f0', 'rgba(88,242,230,0.45)', od);
  }
  // 飞射中的飞剑与剑气拖尾（手动绝杀剑更大更亮带金青双重辉光）
  for (const p of (g.projectiles || [])) {
    if (p.trail && p.trail.length > 2) {
      drawTrail(ctx, p, p.trail, (p.r || 13) * (p.empowered ? 0.72 : 0.45), od, t, p.empowered ? '#8efff6' : '#58a8c0');
    }
    const len = (p.empowered ? 31 : 21) * s * Math.min(1.6, g.projScale || 1);
    if (p.state === 'spin') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = od ? 'rgba(255,214,96,0.85)' : p.empowered ? 'rgba(255,226,122,0.92)' : 'rgba(104,242,232,0.6)';
      ctx.lineWidth = (p.empowered ? 4 : 2.2) * s;
      ctx.beginPath(); ctx.arc(p.x, p.y, len * 0.96, p.ang, p.ang + Math.PI * 1.45); ctx.stroke();
      ctx.restore();
    }
    if (img) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const rg = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, len * (p.empowered ? 1.15 : 0.75));
      rg.addColorStop(0, od || p.empowered ? 'rgba(255,228,136,0.62)' : 'rgba(104,242,232,0.28)');
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rg;
      ctx.beginPath(); ctx.arc(p.x, p.y, len * (p.empowered ? 1.15 : 0.75), 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      drawSpriteWeapon(ctx, img, p.x, p.y, p.ang, len * 1.72, Math.PI / 4);
    } else {
      drawSwordBlade(ctx, p.x, p.y, p.ang, len, p.empowered ? '#a8fff8' : '#78b8c8', p.empowered ? 'rgba(104,242,232,0.78)' : 'rgba(104,242,232,0.3)', od);
    }
  }
}

function drawGlaiveBlade(ctx, x, y, spin, r, od) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(spin);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const rg = ctx.createRadialGradient(0, 0, r * 0.15, 0, 0, r * 1.45);
  rg.addColorStop(0, od ? 'rgba(255,96,38,0.65)' : 'rgba(255,217,102,0.52)');
  rg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = rg;
  ctx.beginPath(); ctx.arc(0, 0, r * 1.45, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  // 三弧弯月回旋战刃
  for (let i = 0; i < 3; i++) {
    ctx.save();
    ctx.rotate(i * (Math.PI * 2 / 3));
    ctx.fillStyle = od ? '#ff7c3a' : '#ffe27a';
    ctx.strokeStyle = '#2c1808'; ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.25);
    ctx.quadraticCurveTo(r * 0.92, -r * 0.72, r * 1.08, r * 0.28);
    ctx.quadraticCurveTo(r * 0.52, -r * 0.08, 0, r * 0.18);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(0, 0, r * 0.28, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#4f2c08'; ctx.lineWidth = 1.8; ctx.stroke();
  ctx.restore();
}

function drawBoomerangWeapon(ctx, scene, g, s, t, od) {
  const img = assetOf(scene, 'weapon_glaive');
  const ready = Math.max(0, (g.boomerangMax || 1) - (g.projectiles || []).length);
  if (ready > 0) {
    const a = t * 2.2;
    for (let i = 0; i < ready; i++) {
      const ang = a + i * (Math.PI * 2 / ready);
      const rx = g.pivot.x + Math.cos(ang) * 32 * s, ry = g.pivot.y + Math.sin(ang) * 32 * s;
      if (img) drawSpriteWeapon(ctx, img, rx, ry, t * 8, 28 * s, 0);
      else drawGlaiveBlade(ctx, rx, ry, t * 8, 12 * s, od);
    }
  }
  for (const b of (g.projectiles || [])) {
    if (b.trail && b.trail.length > 2) {
      drawTrail(ctx, b, b.trail, (b.r || 22) * 0.65, od, t, '#ffd966');
    }
    if (b.state === 'hover' && b.vortex) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = 'rgba(216,191,255,0.68)';
      ctx.lineWidth = 2.6 * s;
      for (let k = 0; k < 3; k++) {
        const a0 = t * 9 + k * (Math.PI * 2 / 3);
        ctx.beginPath(); ctx.arc(b.x, b.y, (36 + k * 20) * s, a0, a0 + 1.5); ctx.stroke();
      }
      ctx.restore();
    }
    if (img) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const rg = ctx.createRadialGradient(b.x, b.y, 2, b.x, b.y, b.r * 1.45);
      rg.addColorStop(0, od ? 'rgba(255,96,38,0.5)' : 'rgba(255,217,102,0.42)');
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rg;
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r * 1.45, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      drawSpriteWeapon(ctx, img, b.x, b.y, b.spin, b.r * 2.55, 0);
    } else {
      drawGlaiveBlade(ctx, b.x, b.y, b.spin, b.r * 0.96, od);
    }
  }
}

function drawOrbitWeapon(ctx, scene, g, s, t, od) {
  const img = assetOf(scene, 'weapon_orbit');
  const blades = g.orbitBlades || [];
  // ★3 觉醒滞留雷暴残环
  for (const rg of (g.orbitRings || [])) {
    const a = Math.max(0, rg.life / Math.max(0.01, rg.maxLife));
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = a * 0.85;
    ctx.strokeStyle = '#68d4ff';
    ctx.lineWidth = 4 * s;
    ctx.beginPath(); ctx.arc(rg.x, rg.y, rg.r, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.6 * s;
    ctx.setLineDash([10 * s, 8 * s]); ctx.lineDashOffset = -t * 80;
    ctx.beginPath(); ctx.arc(rg.x, rg.y, rg.r * 0.96, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
  if (blades.length) {
    ctx.save();
    ctx.strokeStyle = od ? 'rgba(255,140,60,0.45)' : 'rgba(120,216,255,0.34)';
    ctx.lineWidth = (g.orbitExpand > 0.2 ? 3.5 : 1.5) * s;
    ctx.setLineDash([8 * s, 6 * s]); ctx.lineDashOffset = -t * 40;
    ctx.beginPath(); ctx.arc(g.pivot.x, g.pivot.y, blades[0].rad || 80 * s, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
    for (const b of blades) {
      if (img) drawSpriteWeapon(ctx, img, b.x, b.y, b.a, b.r * 2.5, 0);
      else drawSwordBlade(ctx, b.x, b.y, b.a, b.r * 1.45, '#8ee8ff', 'rgba(110,200,255,0.58)', od);
    }
  }
}

function drawBeamWeapon(ctx, scene, g, s, t, od) {
  const img = assetOf(scene, 'weapon_staff');
  const p = g.pivot;
  const aim = scene.altTouch
    ? Math.atan2((g.view.top + scene.altTouch.y / g.zoom) - p.y, (g.view.left + scene.altTouch.x / g.zoom) - p.x)
    : (g.beams && g.beams.length ? Math.atan2(g.beams[0].y2 - g.beams[0].y1, g.beams[0].x2 - g.beams[0].x1) : -Math.PI / 2);
  // 浮在主角侧前方的苍穹雷杖
  const sx = p.x + Math.cos(aim) * 26 * s, sy = p.y + Math.sin(aim) * 26 * s;
  if (img) {
    drawSpriteWeapon(ctx, img, sx, sy, aim, 38 * s, Math.PI / 4);
  } else {
    ctx.save(); ctx.translate(sx, sy); ctx.rotate(aim);
    ctx.strokeStyle = '#9c6626'; ctx.lineWidth = 4 * s; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-14 * s, 0); ctx.lineTo(10 * s, 0); ctx.stroke();
    ctx.fillStyle = od ? '#ff9e4a' : '#64d8ff';
    ctx.beginPath(); ctx.arc(12 * s, 0, 6.5 * s, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  // 高压穿透雷光束（三层叠加 + 电弧锯齿）
  for (const bm of (g.beams || [])) {
    const k = Math.max(0, bm.life / Math.max(0.01, bm.maxLife));
    const colOuter = bm.od ? 'rgba(255,96,38,' : 'rgba(56,168,255,';
    const colMid = bm.od ? 'rgba(255,220,100,' : 'rgba(130,240,255,';
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    ctx.strokeStyle = colOuter + (0.55 * k).toFixed(2) + ')';
    ctx.lineWidth = bm.w * (0.9 + (1 - k) * 0.45);
    ctx.beginPath(); ctx.moveTo(bm.x1, bm.y1); ctx.lineTo(bm.x2, bm.y2); ctx.stroke();
    ctx.strokeStyle = colMid + (0.85 * k).toFixed(2) + ')';
    ctx.lineWidth = bm.w * 0.52 * k;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,' + (0.95 * k).toFixed(2) + ')';
    ctx.lineWidth = Math.max(2, bm.w * 0.22 * k);
    ctx.stroke();
    // 缠绕电弧折线
    const segs = 10;
    ctx.strokeStyle = colMid + (0.9 * k).toFixed(2) + ')';
    ctx.lineWidth = 2.2 * s;
    ctx.beginPath();
    ctx.moveTo(bm.x1, bm.y1);
    const nx = -(bm.y2 - bm.y1) / (Math.hypot(bm.x2 - bm.x1, bm.y2 - bm.y1) || 1);
    const ny = (bm.x2 - bm.x1) / (Math.hypot(bm.x2 - bm.x1, bm.y2 - bm.y1) || 1);
    for (let i = 1; i < segs; i++) {
      const f = i / segs;
      const jit = Math.sin(t * 90 + i * 7.3) * bm.w * 0.42;
      ctx.lineTo(bm.x1 + (bm.x2 - bm.x1) * f + nx * jit, bm.y1 + (bm.y2 - bm.y1) * f + ny * jit);
    }
    ctx.lineTo(bm.x2, bm.y2);
    ctx.stroke();
    ctx.restore();
  }
  // 天罚落雷：优先叠加 Gemini 手绘雷霆柱贴图，缺图回退程序化折线
  const boltImg = assetOf(scene, 'vfx_ult_lightning');
  for (const st of (g.skyStrikes || [])) {
    const k = Math.max(0, st.life / Math.max(0.01, st.maxLife));
    const seed = num(st.seed, st.x * 0.13);
    const h = (st.big ? 540 : 320) * s;
    if (boltImg && boltImg.width > 0) {
      const flip = (Math.floor(Math.abs(seed)) % 2 === 0) ? 1 : -1;
      const bw = h * (boltImg.width / boltImg.height) * (st.big ? 0.88 : 0.72);
      const scaleX = 0.85 + (1 - k) * 0.32;
      ctx.save();
      ctx.translate(st.x, st.y);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = Math.min(0.68, k * 0.78);
      ctx.scale(flip * scaleX, 1);
      ctx.drawImage(boltImg, -bw / 2, -h * 0.92, bw, h);
      ctx.restore();
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const rg = ctx.createRadialGradient(st.x, st.y, 4 * s, st.x, st.y, (st.big ? 78 : 50) * s);
      rg.addColorStop(0, 'rgba(200,245,255,' + (0.36 * k).toFixed(2) + ')');
      rg.addColorStop(0.5, 'rgba(62,172,255,' + (0.20 * k).toFixed(2) + ')');
      rg.addColorStop(1, 'rgba(30,90,220,0)');
      ctx.fillStyle = rg;
      ctx.beginPath(); ctx.arc(st.x, st.y, (st.big ? 78 : 50) * s, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(130,226,255,' + (0.42 * k).toFixed(2) + ')';
      ctx.lineWidth = (st.big ? 2.2 : 1.6) * s;
      ctx.beginPath(); ctx.arc(st.x, st.y, ((st.big ? 30 : 20) + (1 - k) * (st.big ? 58 : 32)) * s, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    } else {
      const pts = [];
      const segs = st.big ? 11 : 7;
      for (let i = 0; i <= segs; i++) {
        const f = i / segs;
        const jit = i === 0 || i === segs ? 0 : Math.sin(seed * 3.1 + i * 5.7 + t * 28) * (st.big ? 28 : 16) * s;
        pts.push({ x: st.x + jit, y: st.y - h * (1 - f) });
      }
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.beginPath();
      pts.forEach((pt, idx) => idx === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y));
      ctx.strokeStyle = 'rgba(72,186,255,' + (0.62 * k).toFixed(2) + ')';
      ctx.lineWidth = (st.big ? 20 : 12) * s * k;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(155,240,255,' + (0.9 * k).toFixed(2) + ')';
      ctx.lineWidth = (st.big ? 8 : 5) * s * k;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,' + k.toFixed(2) + ')';
      ctx.lineWidth = (st.big ? 3.5 : 2.2) * s * k;
      ctx.stroke();
      ctx.restore();
    }
  }
}

function drawDroneWeapon(ctx, scene, g, s, t, od) {
  const img = assetOf(scene, 'weapon_drone');
  // 战术集火信标圈
  if (g.focusMark) {
    const fm = g.focusMark;
    const pulse = 0.5 + Math.sin(t * 10) * 0.5;
    ctx.save();
    ctx.strokeStyle = 'rgba(124,232,255,' + (0.5 + pulse * 0.45).toFixed(2) + ')';
    ctx.lineWidth = 2.2 * s;
    ctx.setLineDash([7 * s, 6 * s]); ctx.lineDashOffset = -t * 45;
    ctx.beginPath(); ctx.arc(fm.x, fm.y, fm.r, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(fm.x - 10 * s, fm.y); ctx.lineTo(fm.x + 10 * s, fm.y);
    ctx.moveTo(fm.x, fm.y - 10 * s); ctx.lineTo(fm.x, fm.y + 10 * s);
    ctx.stroke();
    ctx.restore();
  }
  // 追踪冰爆导弹爆炸环
  for (const sw of (g.shockwaves || [])) {
    const k = Math.max(0, sw.life / Math.max(0.01, sw.maxLife));
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = sw.color || '#68d4ff';
    ctx.globalAlpha = k * 0.9;
    ctx.lineWidth = (5 + (1 - k) * 5) * s;
    ctx.beginPath(); ctx.arc(sw.x, sw.y, sw.r * (0.4 + (1 - k) * 0.6), 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
  // 子弹与冰爆导弹
  for (const sh of (g.droneShots || [])) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = sh.missile ? 'rgba(160,242,255,0.95)' : 'rgba(104,212,255,0.85)';
    ctx.lineWidth = (sh.missile ? 5 : 3.2) * s; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(sh.px, sh.py); ctx.lineTo(sh.x, sh.y); ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(sh.x, sh.y, sh.r * (sh.missile ? 0.85 : 0.72), 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  // 浮游炮机身
  for (const dr of (g.drones || [])) {
    const bob = Math.sin(t * 6 + dr.a) * 2.5 * s;
    if (img) {
      drawSpriteWeapon(ctx, img, dr.x, dr.y + bob, dr.a, 34 * s, 0);
    } else {
      ctx.save();
      ctx.translate(dr.x, dr.y + bob); ctx.rotate(dr.a);
      ctx.fillStyle = od ? '#ff9e4a' : '#7ce8ff';
      ctx.strokeStyle = '#101b30'; ctx.lineWidth = 1.8 * s;
      ctx.beginPath();
      ctx.moveTo(12 * s, 0); ctx.lineTo(-8 * s, -9 * s); ctx.lineTo(-4 * s, 0); ctx.lineTo(-8 * s, 9 * s); ctx.closePath();
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(2 * s, 0, 3 * s, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }
}

function drawMineWeapon(ctx, scene, g, s, t, od) {
  const img = assetOf(scene, 'weapon_mine');
  // ★3 燃烧焦土区
  for (const f of (g.mineFires || [])) {
    const k = Math.max(0, f.life / Math.max(0.01, f.maxLife));
    const fg = ctx.createRadialGradient(f.x, f.y, f.r * 0.1, f.x, f.y, f.r);
    fg.addColorStop(0, 'rgba(255,160,56,' + (0.45 * k).toFixed(2) + ')');
    fg.addColorStop(0.65, 'rgba(255,70,24,' + (0.28 * k).toFixed(2) + ')');
    fg.addColorStop(1, 'rgba(255,40,12,0)');
    ctx.fillStyle = fg;
    ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.fill();
  }
  // 震荡波扩散环
  for (const sw of (g.shockwaves || [])) {
    const k = Math.max(0, sw.life / Math.max(0.01, sw.maxLife));
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = sw.color || '#ff8a4c';
    ctx.globalAlpha = k * 0.92;
    ctx.lineWidth = (6 + (1 - k) * 4) * s;
    ctx.beginPath(); ctx.arc(sw.x, sw.y, sw.r * (0.25 + (1 - k) * 0.8), 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
  // 已部署感应地雷
  for (const m of (g.mines || [])) {
    const armed = !(m.arm > 0);
    const pulse = 0.5 + Math.sin(t * (armed ? 10 : 4) + m.x) * 0.5;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,120,64,' + (0.24 + pulse * 0.3).toFixed(2) + ')';
    ctx.lineWidth = 1.4 * s;
    ctx.setLineDash([5 * s, 5 * s]);
    ctx.beginPath(); ctx.arc(m.x, m.y, m.trigR, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
    if (img) {
      drawSpriteWeapon(ctx, img, m.x, m.y, 0, 34 * s * Math.min(1.5, g.projScale || 1), 0);
    } else {
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.fillStyle = od ? '#ffb03a' : '#42363c';
      ctx.strokeStyle = '#181014'; ctx.lineWidth = 2 * s;
      ctx.beginPath(); ctx.arc(0, 0, m.r * 0.85, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = pulse > 0.5 ? '#ff5a36' : '#ffe27a';
      ctx.beginPath(); ctx.arc(0, 0, m.r * 0.38, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }
}

// 链锤的程序化画法：短刺先画，铁球盖住它们的根部；铁球上几颗铆钉，右上角一道高光
function drawHammerBall(ctx, c, r) {
  ctx.fillStyle = '#3b4048';
  ctx.strokeStyle = C.ink; ctx.lineWidth = Math.max(1, r * 0.08);
  ctx.lineJoin = 'round';
  const spikes = 6;
  for (let i = 0; i < spikes; i++) {
    const a = -Math.PI / 2 + 0.52 + i * Math.PI * 2 / spikes;
    const cs = Math.cos(a), sn = Math.sin(a), w = r * 0.2;
    ctx.beginPath();
    ctx.moveTo(c.x + cs * r * 0.85 - sn * w, c.y + sn * r * 0.85 + cs * w);
    ctx.lineTo(c.x + cs * r * 1.3, c.y + sn * r * 1.3);
    ctx.lineTo(c.x + cs * r * 0.85 + sn * w, c.y + sn * r * 0.85 - cs * w);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
  }
  const cg = ctx.createRadialGradient(c.x - r * 0.3, c.y - r * 0.35, r * 0.1, c.x, c.y, r);
  cg.addColorStop(0, '#bcc5cf');
  cg.addColorStop(0.45, '#6a727d');
  cg.addColorStop(1, '#2c3037');
  ctx.fillStyle = cg;
  ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = C.ink; ctx.lineWidth = Math.max(2, r * 0.13); ctx.stroke();
  // 铆钉
  ctx.fillStyle = 'rgba(232,238,246,0.95)';
  for (const q of [[0.38, 0.34], [-0.14, 0.5], [0.5, -0.1], [-0.45, 0.12]]) {
    ctx.beginPath(); ctx.arc(c.x + q[0] * r, c.y + q[1] * r, Math.max(1.2, r * 0.1), 0, Math.PI * 2); ctx.fill();
  }
  // 右上角的一道高光
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.lineWidth = Math.max(1.2, r * 0.13);
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(c.x, c.y, r * 0.62, -1.25, -0.5); ctx.stroke();
}

// 顶部状态栏：波次、生命、金币、等级与经验条、暂停按钮
function drawSwingHud(ctx, scene) {
  const app = scene.app;
  const g = scene.game;
  const s = playScale(app);
  const w = app.w;
  const hud = screenRect(scene);
  const topH = hud.top;
  const t = num(scene.t, 0);
  // 状态栏：一块从上往下渐隐的深色玻璃。上面一截要挡住状态栏和胶囊按钮，所以几乎不透明；
  // 往下逐渐变透，下沿留一层薄纱让字读得清——脑子、链锤、从上面过来的僵尸在底下都还看得见。
  // 前提是 drawSwing 不再把状态栏底下的画面裁掉
  const grad = ctx.createLinearGradient(0, 0, 0, topH);
  grad.addColorStop(0, 'rgba(8,11,32,0.96)');
  grad.addColorStop(0.6, 'rgba(11,15,42,0.84)');
  grad.addColorStop(1, 'rgba(11,15,42,0.58)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, topH);
  const drop = ctx.createLinearGradient(0, topH, 0, topH + 10 * s);
  drop.addColorStop(0, 'rgba(4,6,18,0.24)');
  drop.addColorStop(1, 'rgba(4,6,18,0)');
  ctx.fillStyle = drop;
  ctx.fillRect(0, topH, w, 10 * s);
  const line = ctx.createLinearGradient(0, 0, w, 0);
  line.addColorStop(0, 'rgba(201,150,46,0)');
  line.addColorStop(0.5, 'rgba(201,150,46,0.85)');
  line.addColorStop(1, 'rgba(201,150,46,0)');
  ctx.fillStyle = line;
  ctx.fillRect(0, topH - 1.5, w, 1.5);

  const side = Math.max(12, w * 0.04);
  const p = pauseRect(scene);
  const rightLimit = p.x - 10 * s;
  const y1 = app.safeTop + 12 * s;
  const y2 = y1 + 32 * s;
  ctx.textBaseline = 'middle';
  // 第一行：波次 / 首领讨伐进度 / 淘金狂潮倒计时
  ctx.textAlign = 'left';
  ctx.fillStyle = g.mode === 'goldrush' ? '#ffe27a' : C.cream;
  ctx.font = font(20 * s, 900);
  const waveText = g.mode === 'goldrush'
    ? ('剩 ' + Math.max(0, num(g.rushTimer, 0)).toFixed(1) + 's')
    : g.mode === 'bossrush'
      ? ('首领 ' + Math.min(g.bossRushTotal || BOSS_DEFS.length, (g.bossRushIdx || 0) + 1) + '/' + (g.bossRushTotal || BOSS_DEFS.length))
      : ('第 ' + g.wave + ' 波');
  ctx.fillText(waveText, side, y1 + 10 * s);
  const waveRight = side + ctx.measureText(waveText).width;
  let ex = waveRight + 12 * s;
  ctx.font = font(12 * s, 400);
  const suffix = g.mode === 'goldrush' ? '淘金' : g.mode === 'bossrush' ? '讨伐' : (g.cleared ? '无尽' : '/ ' + SWING.waves);
  const suffixW = ctx.measureText(suffix).width;
  if (rightLimit - waveRight - 40 * s > suffixW + 70 * s) {
    ctx.fillStyle = g.cleared ? C.hpGreen : C.creamDim;
    ctx.fillText(suffix, waveRight + 5 * s, y1 + 12 * s);
    ex = waveRight + 5 * s + suffixW + 12 * s;
  }
  const ew = Math.max(36 * s, rightLimit - ex - 34 * s);
  const prog = g.xp / xpNeed(g.level);
  progressBar(ctx, ex, y1 + 5 * s, ew, 10 * s, prog, C.xpTeal);
  ctx.fillStyle = C.brassLight;
  ctx.font = font(13 * s, 800);
  ctx.textAlign = 'right';
  ctx.fillText('Lv.' + g.level, rightLimit, y1 + 10 * s + 1);
  // 第二行：金币
  ctx.textAlign = 'left';
  drawIcon(ctx, 'coin', side + 8 * s, y2, 8 * s);
  ctx.fillStyle = C.brassLight;
  ctx.font = font(14 * s, 800);
  const coinText = String(Math.floor(g.coinCount));
  ctx.fillText(coinText, side + 20 * s, y2 + 1);
  // 第二行：金币后面跟着当前关卡名
  const st = stageOf(g.wave);
  ctx.fillStyle = C.creamDim;
  ctx.font = font(11 * s, 500);
  ctx.fillText('第 ' + st.no + ' 关 · ' + st.name, side + 28 * s + ctx.measureText(coinText).width, y2 + 1);
  // 第二行：生命，从右边往左排
  let hx = rightLimit;
  const total = Math.max(g.maxLives, g.lives);
  for (let i = 0; i < total; i++) {
    hx -= 22 * s;
    drawIcon(ctx, 'heart', hx + 9 * s, y2, 9 * s, i < g.lives ? C.healRed : '#4a2a28');
  }
  // 暂停按钮
  const oy = glassButton(ctx, p.x, p.y, p.w, p.h, scene.press === 'pause', null, null, s);
  drawIcon(ctx, 'pause', p.x + p.w / 2, p.y + oy + p.h / 2, 10 * s, C.brassLight);

  // 暴走槽：压在状态栏下沿的一道细条。攒满后变成鲜红色的倒计时
  const ow = Math.min(w * 0.42, 170 * s), ox = (w - ow) / 2, oyBar = topH - 13 * s;
  const od = g.overdrive > 0;
  const odMax = Math.max(SWING.overdriveTime, g.overdriveDur || SWING.overdriveTime);
  const ratio = Math.max(0, Math.min(1, od ? g.overdrive / odMax : (g.charge || 0) / 100));
  ctx.fillStyle = 'rgba(8,11,32,0.78)';
  roundRect(ctx, ox, oyBar, ow, 6 * s, 3 * s); ctx.fill();
  if (ratio > 0.01) {
    ctx.fillStyle = od ? (Math.sin(t * 20) > 0 ? '#ffffff' : C.critRed) : C.brassLight;
    roundRect(ctx, ox, oyBar, Math.max(6 * s, ow * ratio), 6 * s, 3 * s); ctx.fill();
  }
  ctx.strokeStyle = 'rgba(243,207,109,0.5)';
  ctx.lineWidth = 1;
  roundRect(ctx, ox, oyBar, ow, 6 * s, 3 * s); ctx.stroke();
  ctx.fillStyle = od ? '#ffb0a0' : C.creamDim;
  ctx.font = font(10 * s, 700);
  ctx.textAlign = 'right';
  ctx.fillText(od ? '暴走中' : '暴走', ox - 6 * s, oyBar + 3 * s + 1);
  ctx.textAlign = 'left';
  ctx.fillText(String(g.overdrives || 0), ox + ow + 6 * s, oyBar + 3 * s + 1);

  // 每日挑战 / 好友挑战：场地左上角的一枚小标签；好友挑战在右上角显示要超过的波次；有 Boss 时下移避开血条
  const hasBossBar = (g.shots || []).some(sh => sh.boss && !sh.dead);
  const pillY = hud.top + (hasBossBar ? 46 : 10) * s;
  if (scene.modeLabel) {
    ctx.font = font(11 * s, 800);
    const tw = ctx.measureText(scene.modeLabel).width + 18 * s;
    const tx = hud.left + 6 * s;
    ctx.fillStyle = 'rgba(8,11,32,0.78)';
    roundRect(ctx, tx, pillY, tw, 22 * s, 11 * s); ctx.fill();
    ctx.strokeStyle = 'rgba(243,207,109,0.55)'; ctx.lineWidth = 1;
    roundRect(ctx, tx, pillY, tw, 22 * s, 11 * s); ctx.stroke();
    ctx.fillStyle = C.brassLight;
    ctx.textAlign = 'left';
    ctx.fillText(scene.modeLabel, tx + 9 * s, pillY + 11 * s + 1);
  }
  if (scene.target > 0) {
    const txt = scene.targetPassed ? '已超过好友' : '目标 第 ' + scene.target + ' 波';
    ctx.font = font(11 * s, 800);
    const tw = ctx.measureText(txt).width + 18 * s;
    const tx = hud.right - 6 * s - tw;
    ctx.fillStyle = 'rgba(8,11,32,0.78)';
    roundRect(ctx, tx, pillY, tw, 22 * s, 11 * s); ctx.fill();
    ctx.strokeStyle = scene.targetPassed ? 'rgba(111,214,107,0.8)' : 'rgba(255,107,94,0.7)'; ctx.lineWidth = 1;
    roundRect(ctx, tx, pillY, tw, 22 * s, 11 * s); ctx.stroke();
    ctx.fillStyle = scene.targetPassed ? C.hpGreen : '#ff9a8a';
    ctx.textAlign = 'left';
    ctx.fillText(txt, tx + 9 * s, pillY + 11 * s + 1);
  }
}

// Boss 顶部大血条（位于 HUD 下沿，含名字、狂暴徽章、半血刻度与冥骨护盾豆）
function drawBossHudBar(ctx, scene, boss) {
  const app = scene.app;
  const s = playScale(app);
  const hud = screenRect(scene);
  const bw = Math.min(app.w - 40 * s, 286 * s);
  const bx = (app.w - bw) / 2;
  const by = hud.top + 8 * s;
  const bh = 32 * s;
  const maxHp = num(boss.maxHp, 0) > 0 ? boss.maxHp : Math.max(1, num(boss.hp, 1));
  const ratio = Math.max(0, Math.min(1, num(boss.hp, 0) / maxHp));
  const col = boss.bossColor || '#ff5a4e';
  ctx.save();
  ctx.fillStyle = 'rgba(10,12,32,0.88)';
  roundRect(ctx, bx, by, bw, bh, 9 * s); ctx.fill();
  ctx.strokeStyle = boss.enraged ? '#ff4d6d' : col;
  ctx.lineWidth = 1.6;
  roundRect(ctx, bx, by, bw, bh, 9 * s); ctx.stroke();
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#fff5e0';
  ctx.font = font(11.5 * s, 900);
  const title = (boss.bossName || '僵尸王') + (boss.enraged ? ' · 狂暴' : '');
  ctx.fillText(title, bx + 10 * s, by + 11 * s);
  // 冥骨护盾点数
  const bones = Math.max(0, Math.floor(num(boss.boneShield, 0)));
  if (bones > 0) {
    for (let i = 0; i < bones; i++) {
      ctx.fillStyle = '#d4a6ff';
      ctx.beginPath(); ctx.arc(bx + bw - 14 * s - i * 11 * s, by + 11 * s, 3.8 * s, 0, Math.PI * 2); ctx.fill();
    }
  } else {
    ctx.textAlign = 'right';
    ctx.fillStyle = C.creamDim;
    ctx.font = font(10 * s, 700);
    ctx.fillText(Math.ceil(Math.max(0, num(boss.hp, 0))) + '/' + Math.ceil(maxHp), bx + bw - 10 * s, by + 11 * s);
  }
  const barX = bx + 10 * s, barY = by + 20 * s, barW = bw - 20 * s, barH = 7 * s;
  ctx.fillStyle = 'rgba(4,5,16,0.9)';
  roundRect(ctx, barX, barY, barW, barH, 3.5 * s); ctx.fill();
  if (ratio > 0.005) {
    ctx.fillStyle = boss.enraged ? '#ff4d6d' : col;
    roundRect(ctx, barX, barY, Math.max(5 * s, barW * ratio), barH, 3.5 * s); ctx.fill();
  }
  // 50% 狂暴刻度线
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.fillRect(barX + barW * 0.5 - 0.8, barY - 1, 1.6, barH + 2);
  ctx.restore();
}

// 连击数字：甩出一片的时候跳出来，越大越亮，附带段位徽章
export function drawCombo(ctx, scene) {
  const app = scene.app;
  const g = scene.game;
  if (!g || g.combo < 3 || g.comboTimer <= 0) return;
  const s = playScale(app);
  const left = g.comboTimer / SWING.comboWindow;
  const pop = Math.min(1, (1 - left) * 6 + 0.25);
  const size = (30 + Math.min(22, g.combo * 1.4)) * s * (0.7 + pop * 0.3);
  const rank = g.combo >= 55 ? ['SS 毁灭', '#ff6b5e'] : g.combo >= 35 ? ['S 战神', '#ffe27a'] : g.combo >= 22 ? ['A 无双', '#c47bff'] : g.combo >= 12 ? ['B 狂抡', '#68d4ff'] : g.combo >= 5 ? ['C 好手', '#a8f0a4'] : null;
  const hasBoss = (g.shots || []).some(sh => sh.boss && !sh.dead);
  ctx.save();
  ctx.globalAlpha = Math.min(1, left * 3);
  ctx.translate(app.w / 2, screenRect(scene).top + (hasBoss ? 90 : 56) * s);
  ctx.rotate(-0.06);
  outlinedText(ctx, g.combo + ' 连击', 0, 0, size, g.combo >= 10 ? '#ffb03a' : C.cream, { line: size * 0.16 });
  if (rank) outlinedText(ctx, rank[0], 0, size * 0.78, 13 * s, rank[1], { line: 3 * s });
  ctx.restore();
}

// ---- 新交互元素绘制：炸药桶 / 补给道具 / 酸液弹 / 闪电 / 暴走暗角 / 场外雷达 ----
function drawBarrel(ctx, scene, b, s) {
  const t = num(scene.t, 0);
  const r = num(b.r, 20);
  ctx.save();
  ctx.translate(b.x, b.y);
  // 地面柔和接触阴影、微光光晕与警戒圈
  const bsg = ctx.createRadialGradient(0, r * 0.85, r * 0.1, 0, r * 0.85, r * 1.15);
  bsg.addColorStop(0, 'rgba(0,0,0,0.44)');
  bsg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = bsg;
  ctx.beginPath(); ctx.ellipse(0, r * 0.85, r * 1.15, r * 0.34, 0, 0, Math.PI * 2); ctx.fill();
  const pulse = 0.5 + Math.sin(t * 5) * 0.5;
  ctx.strokeStyle = 'rgba(255,110,48,' + (0.28 + 0.32 * pulse).toFixed(2) + ')';
  ctx.lineWidth = 1.5 * s;
  ctx.beginPath(); ctx.arc(0, 0, r * (1.2 + 0.15 * pulse), 0, Math.PI * 2); ctx.stroke();
  // 红色铁桶（立体圆柱渐变）
  const bg = ctx.createLinearGradient(-r * 0.74, 0, r * 0.74, 0);
  bg.addColorStop(0, '#8f1e14');
  bg.addColorStop(0.35, '#e0422e');
  bg.addColorStop(0.7, '#b5281c');
  bg.addColorStop(1, '#68120c');
  roundRect(ctx, -r * 0.74, -r * 0.86, r * 1.48, r * 1.72, 5 * s);
  ctx.fillStyle = bg; ctx.fill();
  ctx.strokeStyle = '#1b0d0b'; ctx.lineWidth = 2 * s; ctx.stroke();
  // 两道金属箍
  ctx.fillStyle = '#4f5660';
  ctx.fillRect(-r * 0.76, -r * 0.44, r * 1.52, r * 0.2);
  ctx.fillRect(-r * 0.76, r * 0.26, r * 1.52, r * 0.2);
  // 黄色警示三角
  ctx.fillStyle = '#ffe27a';
  ctx.beginPath(); ctx.moveTo(0, -r * 0.2); ctx.lineTo(r * 0.32, r * 0.24); ctx.lineTo(-r * 0.32, r * 0.24); ctx.closePath(); ctx.fill();
  // 顶部引信火花
  ctx.strokeStyle = '#e8d8b0'; ctx.lineWidth = 2 * s;
  ctx.beginPath(); ctx.moveTo(0, -r * 0.86); ctx.quadraticCurveTo(4 * s, -r * 1.18, 9 * s, -r * 1.08); ctx.stroke();
  ctx.fillStyle = Math.sin(t * 24) > 0 ? '#ffffff' : '#ffe27a';
  ctx.beginPath(); ctx.arc(9 * s, -r * 1.08, 3.6 * s, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawPickup(ctx, scene, p, s) {
  const t = num(scene.t, 0);
  if (p.life < 3 && Math.sin(t * 20) < -0.1) return;
  const r = num(p.r, 16);
  const bob = Math.sin(t * 4.5 + p.x * 0.05) * 4 * s;
  const meta = {
    heal: { col: '#ff6b7d', icon: 'heart' },
    charge: { col: '#8fe3ff', icon: 'bolt' },
    magnet: { col: '#ffe27a', icon: 'magnet' },
    shield: { col: '#68d4ff', icon: 'star' },
  }[p.kind] || { col: '#ffe27a', icon: 'star' };
  ctx.save();
  ctx.translate(p.x, p.y + bob);
  ctx.strokeStyle = meta.col;
  ctx.lineWidth = 2 * s;
  ctx.fillStyle = 'rgba(12,16,44,0.84)';
  ctx.beginPath(); ctx.arc(0, 0, r * 1.08, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  drawIcon(ctx, meta.icon, 0, 0, r * 0.62, meta.col);
  ctx.restore();
}

function drawAcidShot(ctx, e, s, t) {
  const r = num(e.r, 10);
  const kind = e.kind || 'acid';
  const defCol = kind === 'orb' ? '#c47bff' : kind === 'crescent' ? '#ff4d6d' : kind === 'rock' ? '#ff9644' : kind === 'ice' ? '#68d4ff' : '#8dff5e';
  const defRim = kind === 'orb' ? '#4a1b88' : kind === 'crescent' ? '#66081d' : kind === 'rock' ? '#5e2408' : kind === 'ice' ? '#0c4a78' : '#246c18';
  const col = e.deflected ? '#ffe27a' : defCol;
  const rim = e.deflected ? '#ff8a2a' : defRim;
  ctx.save();
  // 拖尾
  ctx.strokeStyle = e.deflected ? 'rgba(255,226,122,0.72)' : (col + '77');
  ctx.lineWidth = r * (e.deflected ? 1.5 : 1.0);
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(e.px == null ? e.x : e.px, e.py == null ? e.y : e.py); ctx.lineTo(e.x, e.y); ctx.stroke();
  if (kind === 'crescent') {
    const ang = Math.atan2(num(e.vy, 0), num(e.vx, 1));
    ctx.translate(e.x, e.y);
    ctx.rotate(ang);
    ctx.fillStyle = col;
    ctx.strokeStyle = rim;
    ctx.lineWidth = 2 * s;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.15, -1.15, 1.15);
    ctx.quadraticCurveTo(r * 0.2, 0, r * 1.15 * Math.cos(-1.15), r * 1.15 * Math.sin(-1.15));
    ctx.closePath(); ctx.fill(); ctx.stroke();
  } else if (kind === 'ice') {
    const ang = Math.atan2(num(e.vy, 0), num(e.vx, 1));
    ctx.translate(e.x, e.y);
    ctx.rotate(ang);
    ctx.fillStyle = col; ctx.strokeStyle = rim; ctx.lineWidth = 2 * s;
    ctx.beginPath();
    ctx.moveTo(r * 1.45, 0);
    ctx.lineTo(0, r * 0.72);
    ctx.lineTo(-r * 1.25, 0);
    ctx.lineTo(0, -r * 0.72);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.beginPath(); ctx.moveTo(r * 0.9, 0); ctx.lineTo(0, -r * 0.35); ctx.lineTo(-r * 0.35, 0); ctx.closePath(); ctx.fill();
  } else if (kind === 'rock') {
    ctx.translate(e.x, e.y);
    ctx.rotate(t * 7);
    ctx.fillStyle = col; ctx.strokeStyle = rim; ctx.lineWidth = 2 * s;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3;
      const rr = r * (i % 2 ? 0.85 : 1.18);
      if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
      else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();
  } else {
    ctx.fillStyle = col;
    ctx.strokeStyle = rim;
    ctx.lineWidth = 2 * s;
    ctx.beginPath(); ctx.arc(e.x, e.y, r * (1 + Math.sin(t * 18) * 0.1), 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath(); ctx.arc(e.x - r * 0.3, e.y - r * 0.3, r * 0.25, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawLightningFx(ctx, list, s) {
  if (!list || !list.length) return;
  ctx.save();
  for (const fx of list) {
    const a = Math.max(0, fx.life / Math.max(0.01, fx.maxLife));
    ctx.globalAlpha = a;
    ctx.strokeStyle = '#6effb8';
    ctx.lineWidth = 4 * s;
    ctx.beginPath();
    const pts = fx.points;
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      const mx = (pts[i - 1].x + pts[i].x) / 2 + (Math.sin(i * 17 + fx.life * 90) * 14 * s);
      const my = (pts[i - 1].y + pts[i].y) / 2 + (Math.cos(i * 13 + fx.life * 90) * 14 * s);
      ctx.lineTo(mx, my);
      ctx.lineTo(pts[i].x, pts[i].y);
    }
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6 * s;
    ctx.stroke();
  }
  ctx.restore();
}

function drawOverdriveVignette(ctx, w, h, t, left) {
  const pulse = 0.22 + Math.sin(t * 14) * 0.08;
  const alpha = pulse * Math.min(1, left / 0.8);
  const rg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.72);
  rg.addColorStop(0, 'rgba(255,60,30,0)');
  rg.addColorStop(1, 'rgba(255,70,24,' + alpha.toFixed(3) + ')');
  ctx.fillStyle = rg;
  ctx.fillRect(0, 0, w, h);
}

function drawOffscreenRadar(ctx, scene, hudTop, s) {
  const g = scene.game;
  const v = g.view;
  const w = scene.app.w, h = scene.app.h;
  const pad = 18 * s;
  const cx = w / 2, cy = (hudTop + h) / 2;
  const targets = [];
  for (const sh of g.shots) {
    if (sh.dead) continue;
    if (sh.boss) targets.push({ x: sh.x, y: sh.y, col: '#ff5a4e', sz: 9 * s });
    else if (sh.elite) targets.push({ x: sh.x, y: sh.y, col: '#c47bff', sz: 8 * s });
    else if (sh.kind === 'gold') targets.push({ x: sh.x, y: sh.y, col: '#ffe27a', sz: 7.5 * s });
  }
  for (const p of (g.pickups || [])) {
    if (!p.done && p.kind === 'heal') targets.push({ x: p.x, y: p.y, col: '#ff7c8a', sz: 6.5 * s });
  }
  for (const b of (g.barrels || [])) {
    if (!b.dead) targets.push({ x: b.x, y: b.y, col: '#ff8f44', sz: 6.5 * s });
  }
  ctx.save();
  ctx.beginPath(); ctx.rect(0, hudTop, w, h - hudTop); ctx.clip();
  for (const tg of targets) {
    const sx = (tg.x - v.left) * g.zoom, sy = (tg.y - v.top) * g.zoom;
    if (sx >= 14 && sx <= w - 14 && sy >= hudTop + 14 && sy <= h - 14) continue;
    const dx = sx - cx, dy = sy - cy;
    const a = Math.atan2(dy, dx);
    const ix = Math.max(pad, Math.min(w - pad, sx));
    const iy = Math.max(hudTop + pad, Math.min(h - pad, sy));
    ctx.save();
    ctx.translate(ix, iy);
    ctx.rotate(a);
    ctx.fillStyle = tg.col;
    ctx.strokeStyle = '#0e1018';
    ctx.lineWidth = 1.6 * s;
    ctx.beginPath();
    ctx.moveTo(tg.sz, 0);
    ctx.lineTo(-tg.sz * 0.7, -tg.sz * 0.68);
    ctx.lineTo(-tg.sz * 0.4, 0);
    ctx.lineTo(-tg.sz * 0.7, tg.sz * 0.68);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

// 升级界面关闭后手指是松开的：提醒玩家重新按住，才接着抡链锤。一按下去就不再显示
export function drawResumeHint(ctx, scene) {
  const app = scene.app;
  const g = scene.game;
  if (scene.touch || scene.overlay || g.ultActive || g.state !== 'aim' || !(scene.resumeHint > 0)) return;
  const s = playScale(app);
  const alpha = Math.min(1, scene.resumeHint / 0.4) * (0.75 + Math.sin(num(scene.t, 0) * 5) * 0.25);
  ctx.save();
  ctx.globalAlpha = alpha;
  const hintTxt = g.weaponType === 'sword' ? '点按屏幕，发射飞剑'
    : g.weaponType === 'boomerang' ? '点按屏幕，掷出战刃'
      : g.weaponType === 'orbit' ? '走位割草，点按扩环雷暴'
        : g.weaponType === 'beam' ? '点按发射雷光束，按住扫射'
          : g.weaponType === 'drone' ? '点按标记集火，拖动走位'
            : g.weaponType === 'mine' ? '点按布雷，点自身震荡引爆'
              : '按住屏幕，继续抡链锤';
  outlinedText(ctx, hintTxt, app.w / 2, screenRect(scene).bottom - 54 * s, 17 * s, C.brassLight, { line: 4 * s });
  ctx.restore();
}

// 通关横幅：撑过全部波次时出现，告诉玩家已经进入无尽模式
export function drawClearBanner(ctx, scene) {
  if (!(scene.clearBanner > 0)) return;
  const app = scene.app;
  const s = playScale(app);
  const total = 4;
  const t = scene.clearBanner;
  // 前 0.3 秒从上滑入，最后 0.6 秒淡出
  const slide = Math.min(1, (total - t) / 0.3);
  const alpha = Math.min(1, t / 0.6);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(0, (1 - slide) * -60 * s);
  const bw = app.w * 0.82, bh = 92 * s;
  const bx = (app.w - bw) / 2, by = screenRect(scene).top + 30 * s;
  ctx.fillStyle = 'rgba(12,30,18,0.9)';
  roundRect(ctx, bx, by, bw, bh, 16 * s);
  ctx.fill();
  ctx.strokeStyle = 'rgba(111,214,107,0.7)';
  ctx.lineWidth = 2 * s;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  outlinedText(ctx, '通关！', app.w / 2, by + 32 * s, 28 * s, C.hpGreen);
  ctx.fillStyle = C.cream;
  ctx.font = font(14 * s, 700);
  ctx.fillText('已进入无尽模式，看你能撑到第几波', app.w / 2, by + 64 * s);
  ctx.restore();
}

// 摇杆的外观。透明度是「看得清摇杆」和「不挡战场」之间的取舍：
// 摇杆全程被手指压着，指尖周围只要能看出中心和推了多远就行，底下的僵尸必须透得出来。
// 各档透明度的实测（对比度、遮挡）见 PROGRESS.md 的「摇杆透明度」一节。
export const STICK_LOOK = {
  fade: 0.16,                    // 按下后从全透明淡入的秒数
  base: [255, 243, 214, 0.03],   // 底座圆盘：轻薄不遮挡战场
  ring: [243, 207, 109, 0.50],   // 底座外圈：轻量化避免抢镜
  inner: [255, 243, 214, 0.07],  // 内圈：死区的范围
  limit: [255, 243, 214, 0.55],  // 推杆到头时的高亮弧
  knob: [243, 207, 109, 0.42],   // 推杆
  edge: [60, 36, 6, 0.30],       // 推杆描边
  shine: [255, 250, 232, 0.28],  // 推杆高光
};
const stickColor = c => 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + c[3] + ')';

// 摇杆：底座在手指按下的位置，推杆跟着手指走（夹在底座的圆里）。半透明，画在手指下面，不挡战场
export function drawStick(ctx, scene) {
  const st = scene.stick;
  const alt = scene.altTouch;
  if (alt && !scene.overlay && scene.game && scene.game.weaponType !== 'flail') {
    const s = playScale(scene.app);
    const col = scene.game.weaponType === 'sword' ? 'rgba(104,242,232,0.75)' : scene.game.weaponType === 'boomerang' ? 'rgba(255,217,102,0.75)' : scene.game.weaponType === 'beam' ? 'rgba(100,216,255,0.8)' : scene.game.weaponType === 'drone' ? 'rgba(124,232,255,0.8)' : scene.game.weaponType === 'mine' ? 'rgba(255,138,76,0.82)' : 'rgba(120,184,255,0.75)';
    ctx.save();
    if (alt.dragged && scene.control !== 'direct') {
      const R = SWING.stickRadius * s;
      const dx = alt.x - alt.sx, dy = alt.y - alt.sy;
      const len = Math.hypot(dx, dy) || 1;
      const kx = alt.sx + (len > R ? dx / len * R : dx);
      const ky = alt.sy + (len > R ? dy / len * R : dy);
      ctx.globalAlpha = 0.55;
      ctx.strokeStyle = col; ctx.lineWidth = 1.8 * s;
      ctx.beginPath(); ctx.arc(alt.sx, alt.sy, R, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(kx, ky, 10 * s, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.globalAlpha = alt.dragged ? 0.55 : 0.85;
      ctx.strokeStyle = col; ctx.lineWidth = 1.8 * s;
      ctx.beginPath(); ctx.arc(alt.x, alt.y, 11 * s, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(alt.x, alt.y, 2.8 * s, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    return;
  }
  if (!st || scene.overlay) return;
  const s = playScale(scene.app);
  const R = SWING.stickRadius * s;
  const kx = st.x + st.dx, ky = st.y + st.dy;
  const appear = Math.min(1, num(st.t, 0) / STICK_LOOK.fade);     // 刚按下时淡入
  ctx.save();
  ctx.globalAlpha = appear;
  // 底座：深色圆盘加一圈黄铜边
  ctx.fillStyle = stickColor(STICK_LOOK.base);
  ctx.beginPath(); ctx.arc(st.x, st.y, R, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = stickColor(STICK_LOOK.ring);
  ctx.lineWidth = 2.5 * s;
  ctx.stroke();
  ctx.strokeStyle = stickColor(STICK_LOOK.inner);
  ctx.lineWidth = 1.5 * s;
  ctx.beginPath(); ctx.arc(st.x, st.y, R * 0.45, 0, Math.PI * 2); ctx.stroke();
  // 推杆到头：描一道高亮的弧，提示「再往外推也不会更远了」
  const len = Math.hypot(st.dx, st.dy);
  if (len > R * 0.92) {
    const a = Math.atan2(st.dy, st.dx);
    ctx.strokeStyle = stickColor(STICK_LOOK.limit);
    ctx.lineWidth = 4 * s;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(st.x, st.y, R, a - 0.5, a + 0.5); ctx.stroke();
  }
  // 推杆
  ctx.fillStyle = stickColor(STICK_LOOK.knob);
  ctx.beginPath(); ctx.arc(kx, ky, 21 * s, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = stickColor(STICK_LOOK.edge);
  ctx.lineWidth = 2.5 * s;
  ctx.stroke();
  ctx.fillStyle = stickColor(STICK_LOOK.shine);
  ctx.beginPath(); ctx.arc(kx - 5 * s, ky - 6 * s, 6 * s, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

// 新手引导：告诉玩家怎么甩
export function drawSwingGuide(ctx, scene) {
  const app = scene.app;
  const g = scene.game;
  if (g && g.ultActive) return;
  const s = playScale(app);
  const bw = app.w * 0.8, bh = 96 * s;
  // 放在场地上方：那里是空的，不会挡住链锤、链条和脑子
  const bx = (app.w - bw) / 2, by = screenRect(scene).top + 26 * s;
  woodPanel(ctx, bx, by, bw, bh, { radius: 14 * s, top: '#2f3878', bottom: '#161c4e' });
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = C.brassLight;
  ctx.font = font(17 * s, 900);
  const wInfo = WEAPON_TYPES[g.weaponType || 'flail'] || WEAPON_TYPES.flail;
  const stick = scene.control === 'stick';
  const isAlt = g.weaponType && g.weaponType !== 'flail';
  ctx.fillText(isAlt ? wInfo.guide1 : (stick ? wInfo.guide1 : '按住屏幕画圈，把链锤抡起来'), app.w / 2, by + 30 * s);
  ctx.fillStyle = C.cream;
  ctx.font = font(13 * s, 400);
  ctx.fillText(isAlt ? wInfo.guide2 : (stick ? wInfo.guide2 : '甩得越快越痛。别让僵尸碰到中间的脑子'), app.w / 2, by + 58 * s);
  ctx.fillStyle = C.creamDim;
  ctx.font = font(12 * s, 400);
  ctx.fillText(isAlt ? wInfo.guide3 : (stick ? wInfo.guide3 : '一只被打爆会炸飞旁边的，连得越多金币越多'), app.w / 2, by + 79 * s);
}

// 新手引导：一只半透明的手指沿圆圈移动，告诉玩家「按住画圈」。打爆 3 只僵尸后淡出
export function drawFingerHint(ctx, scene) {
  const g = scene.game;
  if (!scene.finger || scene.overlay || g.state !== 'aim') return;
  const fade = Math.max(0, 1 - g.stats.kills / 3);
  if (fade <= 0) return;
  const app = scene.app;
  const s = playScale(app);
  const stick = scene.control === 'stick';
  const isTapWeapon = g.weaponType === 'sword' || g.weaponType === 'boomerang' || g.weaponType === 'beam' || g.weaponType === 'drone' || g.weaponType === 'mine';
  if (isTapWeapon) {
    if (scene.altTouch) return;
    const tx = app.w * 0.68, ty = app.h * 0.42;
    const pulse = (num(scene.t, 0) * 1.4) % 1;
    ctx.save();
    ctx.globalAlpha = fade * (1 - pulse);
    ctx.strokeStyle = g.weaponType === 'sword' ? '#68f2e8' : '#ffd966';
    ctx.lineWidth = 3 * s;
    ctx.beginPath(); ctx.arc(tx, ty, (10 + pulse * 32) * s, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = fade * 0.85;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(tx, ty, 7 * s, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    return;
  }
  if (stick && scene.stick) return;
  const cx = stick ? app.w / 2 : (g.pivot.x - (g.world ? g.view.left : 0)) * (g.world ? g.zoom : 1);
  const cy = stick ? app.h - app.safeBottom - 150 * s : (g.pivot.y - (g.world ? g.view.top : 0)) * (g.world ? g.zoom : 1);
  const r = (stick ? SWING.stickRadius : 54) * s;
  const a = num(scene.t, 0) * 3.4;
  ctx.save();
  const hudTop = screenRect(scene).top;
  if (hudTop > 0 && hudTop < scene.app.h) {
    ctx.beginPath();
    ctx.rect(0, hudTop, scene.app.w, scene.app.h - hudTop);
    ctx.clip();
  }
  ctx.globalAlpha = fade;
  // 要画的圆
  ctx.strokeStyle = 'rgba(255,243,214,0.22)';
  ctx.lineWidth = 2 * s;
  ctx.setLineDash([4 * s, 7 * s]);
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);
  // 手指刚划过的一段弧线
  ctx.strokeStyle = 'rgba(255,243,214,0.7)';
  ctx.lineWidth = 4 * s;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(cx, cy, r, a - 1.1, a); ctx.stroke();
  // 手指：一个带描边的半透明圆点
  const fx = cx + Math.cos(a) * r, fy = cy + Math.sin(a) * r;
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath(); ctx.arc(fx, fy, 11 * s, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(18,12,8,0.7)';
  ctx.lineWidth = 2 * s;
  ctx.stroke();
  ctx.restore();
}

// 波次与首领出现的提示文字
export function drawPlayToast(ctx, scene) {
  const app = scene.app;
  const t = scene.toast;
  if (!t) return;
  const s = playScale(app);
  const dur = t.big ? 2.6 : 2.0;
  const a = t.t < 0.2 ? t.t / 0.2 : t.t > dur - 0.5 ? Math.max(0, (dur - t.t) / 0.5) : 1;
  const rise = Math.min(1, t.t / 0.3);
  ctx.save();
  ctx.globalAlpha = a;
  // big：通关这类重大提示用更大的字
  let size = (t.big ? 46 : 24) * s;
  ctx.font = font(size, 900);
  // 文字比屏幕还宽时按比例缩小字号。关卡名加上机关名（「第 2 关 · 墓地（招魂墓碑）」）有十几个字，
  // 以前大字版直接画出屏幕，左右各被裁掉一截
  const maxW = app.w - 32 * s;
  const tw = ctx.measureText(t.text).width;
  if (tw > maxW && tw > 0) { size *= maxW / tw; ctx.font = font(size, 900); }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  const y = scene.overlay
    ? (app.h - app.safeBottom - 54 * s)
    : (screenRect(scene).top + (t.big ? 130 : 70) * s + (1 - rise) * 14 * s);
  ctx.lineWidth = (t.big ? 10 : 6) * s;
  ctx.strokeStyle = C.ink;
  ctx.strokeText(t.text, app.w / 2, y);
  ctx.fillStyle = t.color;
  ctx.fillText(t.text, app.w / 2, y);
  // 第二行：关卡机关、波次事件这类说明，用小一号的字放在主提示下面
  if (t.sub) {
    let subSize = Math.max(15 * s, size * 0.46);
    ctx.font = font(subSize, 800);
    const subW = ctx.measureText(t.sub).width;
    if (subW > maxW && subW > 0) { subSize *= maxW / subW; ctx.font = font(subSize, 800); }
    const sy = y + size * 0.52 + subSize * 0.75;
    ctx.lineWidth = Math.max(4, subSize * 0.26);
    ctx.strokeText(t.sub, app.w / 2, sy);
    ctx.fillStyle = '#fff3d6';
    ctx.fillText(t.sub, app.w / 2, sy);
  }
  ctx.restore();
}

// 关卡专属场地机关绘制（墓地招魂墓碑 / 废街高压电网 / 古堡反弹石柱）
function drawStageObjs(ctx, scene, s) {
  const list = scene.game && scene.game.stageObjs;
  if (!list || !list.length) return;
  const t = num(scene.t, 0);
  for (const o of list) {
    if (o.dead) continue;
    ctx.save();
    ctx.translate(o.x, o.y);
    if (o.kind === 'tesla') {
      const pulse = 0.55 + Math.sin(t * 7 + o.x) * 0.25;
      const g = ctx.createRadialGradient(0, 0, o.r * 0.1, 0, 0, o.r);
      g.addColorStop(0, 'rgba(110,232,255,' + (0.28 * pulse).toFixed(2) + ')');
      g.addColorStop(0.8, 'rgba(56,168,255,' + (0.14 * pulse).toFixed(2) + ')');
      g.addColorStop(1, 'rgba(56,168,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0, 0, o.r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(130,238,255,' + (0.55 * pulse).toFixed(2) + ')';
      ctx.lineWidth = 1.6 * s;
      ctx.setLineDash([6 * s, 5 * s]);
      ctx.lineDashOffset = -t * 28;
      ctx.beginPath(); ctx.arc(0, 0, o.r, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      drawIcon(ctx, 'bolt', 0, 0, 9 * s, '#9cf4ff');
    } else if (o.kind === 'pillar') {
      ctx.fillStyle = 'rgba(0,0,0,0.34)';
      ctx.beginPath(); ctx.ellipse(3 * s, o.r * 0.72, o.r * 1.1, o.r * 0.55, 0, 0, Math.PI * 2); ctx.fill();
      const pg = ctx.createRadialGradient(-o.r * 0.25, -o.r * 0.3, o.r * 0.15, 0, 0, o.r);
      pg.addColorStop(0, o.hitFlash > 0 ? '#fff6d8' : '#b8b2a6');
      pg.addColorStop(0.65, '#68646e');
      pg.addColorStop(1, '#302c3a');
      ctx.fillStyle = pg;
      ctx.beginPath(); ctx.arc(0, 0, o.r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = o.hitFlash > 0 ? '#ffe27a' : '#c9962e';
      ctx.lineWidth = 2.4 * s; ctx.stroke();
      ctx.fillStyle = 'rgba(255,244,208,0.28)';
      ctx.beginPath(); ctx.arc(0, 0, o.r * 0.45, 0, Math.PI * 2); ctx.fill();
    } else if (o.kind === 'tomb') {
      ctx.fillStyle = 'rgba(0,0,0,0.38)';
      ctx.beginPath(); ctx.ellipse(0, o.r * 0.78, o.r * 0.95, o.r * 0.35, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = o.hitFlash > 0 ? '#ffffff' : '#585c6e';
      ctx.strokeStyle = '#1c1828'; ctx.lineWidth = 2 * s;
      roundRect(ctx, -o.r * 0.72, -o.r * 0.85, o.r * 1.44, o.r * 1.65, o.r * 0.55); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = '#6eff9a'; ctx.lineWidth = 1.6 * s;
      ctx.beginPath(); ctx.moveTo(-o.r * 0.32, -o.r * 0.18); ctx.lineTo(o.r * 0.32, -o.r * 0.18); ctx.moveTo(0, -o.r * 0.48); ctx.lineTo(0, o.r * 0.32); ctx.stroke();
      if (num(o.maxHp, 0) > 0) {
        const bw = o.r * 2.1;
        progressBar(ctx, -bw / 2, -o.r * 1.32, bw, 4 * s, Math.max(0, o.hp / o.maxHp), '#c47bff');
      }
    }
    ctx.restore();
  }
}

// 手动暴走大招按钮（仅手动模式且满能量时高亮呼吸显示）
export function drawOverdriveBtn(ctx, scene) {
  const g = scene.game;
  if (!g || g.overdriveMode !== 'manual' || g.overdrive > 0) return;
  const r = overdriveBtnRect(scene);
  const s = playScale(scene.app);
  const ready = g.charge >= 100;
  if (!ready && g.charge < 15) return;
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  const pulse = ready ? (0.5 + Math.sin(num(scene.t, 0) * 8) * 0.5) : 0;
  ctx.save();
  if (ready) {
    ctx.fillStyle = 'rgba(110,224,255,' + (0.2 + pulse * 0.25).toFixed(2) + ')';
    ctx.beginPath(); ctx.arc(cx, cy, r.r + 6 * s + pulse * 4 * s, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = ready ? '#1e4e7c' : 'rgba(14,18,46,0.72)';
  ctx.strokeStyle = ready ? '#8fe3ff' : 'rgba(201,150,46,0.45)';
  ctx.lineWidth = ready ? 2.4 * s : 1.5 * s;
  ctx.beginPath(); ctx.arc(cx, cy, r.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  if (!ready) {
    ctx.strokeStyle = '#ffe27a'; ctx.lineWidth = 3 * s;
    ctx.beginPath(); ctx.arc(cx, cy, r.r - 3 * s, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (g.charge / 100)); ctx.stroke();
  }
  ctx.fillStyle = ready ? '#fff5dc' : C.creamDim;
  ctx.font = font((ready ? 13 : 11) * s, 900);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(ready ? '暴走!' : Math.floor(g.charge) + '%', cx, cy + 0.5);
  ctx.restore();
}

// 手动点按落点精准锁敌准星（强化「点哪打哪」视觉回报）
function drawTapMarks(ctx, g, s) {
  for (const m of g.tapMarks) {
    const k = Math.max(0, Math.min(1, m.t / Math.max(0.01, m.dur)));
    const alpha = 1 - k;
    const rad = (24 - k * 10) * s;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = alpha * 0.95;
    ctx.strokeStyle = m.color || '#68f2e8';
    ctx.lineWidth = 2.2 * s;
    ctx.beginPath(); ctx.arc(m.x, m.y, Math.max(4, rad), 0, Math.PI * 2); ctx.stroke();
    const len = 10 * s;
    ctx.beginPath();
    ctx.moveTo(m.x - rad - 3 * s, m.y); ctx.lineTo(m.x - rad + len * 0.5, m.y);
    ctx.moveTo(m.x + rad - len * 0.5, m.y); ctx.lineTo(m.x + rad + 3 * s, m.y);
    ctx.moveTo(m.x, m.y - rad - 3 * s); ctx.lineTo(m.x, m.y - rad + len * 0.5);
    ctx.moveTo(m.x, m.y + rad - len * 0.5); ctx.lineTo(m.x, m.y + rad + 3 * s);
    ctx.stroke();
    ctx.restore();
  }
}

// 大招专属艺术氛围层：融合 Gemini 手绘高光 VFX 法阵/星河/风暴/冰霜 + 动态光影粒子
function drawUltBackdrop(ctx, scene, g, s) {
  const u = g.ultActive;
  const k = Math.max(0, Math.min(1, u.t / Math.max(0.01, u.dur)));
  const fade = k < 0.14 ? k / 0.14 : k > 0.78 ? (1 - k) / 0.22 : 1;
  const t = num(scene.t, 0);
  const v = g.view || g.field;
  const vw = v.right - v.left, vh = v.bottom - v.top;
  const vcx = (v.left + v.right) / 2, vcy = (v.top + v.bottom) / 2;
  const cx = g.pivot.x, cy = g.pivot.y;

  ctx.save();
  ctx.setLineDash([]);

  const moodMap = {
    sword: ['rgba(4,16,24,', 'rgba(16,66,74,'],
    flail: ['rgba(18,5,4,', 'rgba(84,22,8,'],
    boomerang: ['rgba(16,12,4,', 'rgba(78,52,10,'],
    orbit: ['rgba(4,8,24,', 'rgba(38,24,90,'],
    beam: ['rgba(3,9,22,', 'rgba(14,46,92,'],
    drone: ['rgba(4,14,24,', 'rgba(12,60,86,'],
    mine: ['rgba(20,5,4,', 'rgba(92,24,10,'],
  };
  const mood = moodMap[u.id] || moodMap.sword;
  const bg = ctx.createRadialGradient(cx, cy, 24 * s, vcx, vcy, Math.max(vw, vh) * 0.78);
  bg.addColorStop(0, mood[1] + (0.48 * fade).toFixed(2) + ')');
  bg.addColorStop(0.58, mood[0] + (0.76 * fade).toFixed(2) + ')');
  bg.addColorStop(1, mood[0] + (0.88 * fade).toFixed(2) + ')');
  ctx.fillStyle = bg;
  ctx.fillRect(v.left - 80, v.top - 80, vw + 160, vh + 160);

  ctx.globalCompositeOperation = 'lighter';

  if (u.id === 'sword') {
    const gImg = assetOf(scene, 'vfx_ult_galaxy');
    if (gImg && gImg.width > 0) {
      const sz = 430 * s;
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(t * 0.35);
      ctx.globalAlpha = fade * 0.24;
      ctx.drawImage(gImg, -sz / 2, -sz / 2, sz, sz);
      ctx.restore();
    }
    for (let i = 0; i < 3; i++) {
      const ph = (t * 0.55 + i / 3) % 1;
      const R = (68 + ph * 310) * s;
      ctx.strokeStyle = 'rgba(104,242,232,' + ((1 - ph) * 0.22 * fade).toFixed(3) + ')';
      ctx.lineWidth = (2.2 - ph * 1.4) * s;
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
    }
    for (let i = 0; i < 28; i++) {
      const sd = i * 47.3;
      const px = v.left + (((sd * 9.1 - t * (120 + (i % 5) * 35)) % vw) + vw) % vw;
      const py = v.top + (((sd * 13.7 + t * (180 + (i % 4) * 40)) % vh) + vh) % vh;
      ctx.save(); ctx.translate(px, py); ctx.rotate(0.75 + Math.sin(t * 3 + i) * 0.3);
      ctx.fillStyle = i % 4 === 0 ? 'rgba(255,232,140,' + (0.62 * fade).toFixed(2) + ')' : 'rgba(140,255,248,' + (0.52 * fade).toFixed(2) + ')';
      ctx.beginPath(); ctx.ellipse(0, 0, 6.5 * s, 1.4 * s, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  } else if (u.id === 'flail' || u.id === 'mine') {
    const heat = ctx.createLinearGradient(0, v.bottom, 0, v.top);
    heat.addColorStop(0, 'rgba(255,92,22,' + (0.40 * fade).toFixed(2) + ')');
    heat.addColorStop(0.45, 'rgba(180,38,14,' + (0.14 * fade).toFixed(2) + ')');
    heat.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = heat;
    ctx.fillRect(v.left - 40, v.top - 40, vw + 80, vh + 80);
    for (let i = 0; i < 40; i++) {
      const sd = i * 53.7;
      const px = v.left + (((sd * 7.3 + Math.sin(t * 2 + i) * 28) % vw) + vw) % vw;
      const py = v.bottom - (((sd * 11.9 + t * (95 + (i % 6) * 30)) % vh) + vh) % vh;
      const a = (0.35 + 0.52 * (0.5 + 0.5 * Math.sin(t * 9 + i))) * fade;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(255,238,140,' + a.toFixed(2) + ')' : 'rgba(255,110,36,' + a.toFixed(2) + ')';
      ctx.beginPath(); ctx.arc(px, py, (1.4 + (i % 3) * 1.15) * s, 0, Math.PI * 2); ctx.fill();
    }
  } else if (u.id === 'boomerang') {
    // 八荒飓风刃：Gemini 双层逆旋金色剑刃龙卷风
    const cycImg = assetOf(scene, 'vfx_ult_cyclone');
    if (cycImg && cycImg.width > 0) {
      const grow = Math.min(1, k * 4.2);
      const outerSz = (520 + Math.sin(t * 5) * 16) * s * (0.65 + 0.35 * grow);
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(-t * 2.5);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = fade * 0.86;
      ctx.drawImage(cycImg, -outerSz / 2, -outerSz / 2, outerSz, outerSz);
      ctx.restore();
      const innerSz = (290 + Math.cos(t * 7) * 12) * s * (0.7 + 0.3 * grow);
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(t * 3.8);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = fade * 0.24;
      ctx.drawImage(cycImg, -innerSz / 2, -innerSz / 2, innerSz, innerSz);
      ctx.restore();
    } else {
      ctx.save(); ctx.translate(cx, cy);
      for (let i = 0; i < 18; i++) {
        const layer = i / 18;
        ctx.strokeStyle = 'rgba(255,212,96,' + (0.28 * fade).toFixed(2) + ')';
        ctx.lineWidth = (2 + (1 - layer) * 4) * s;
        ctx.beginPath(); ctx.arc(0, 0, (48 + layer * 265) * s, -t * 3 + i, -t * 3 + i + 0.9); ctx.stroke();
      }
      ctx.restore();
    }
    for (let i = 0; i < 24; i++) {
      const a = t * 4.2 + i * 0.52;
      const rad = (90 + (i % 6) * 46) * s;
      ctx.fillStyle = 'rgba(255,244,178,' + (0.65 * fade).toFixed(2) + ')';
      ctx.beginPath(); ctx.arc(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad, (1.6 + (i % 2) * 1.2) * s, 0, Math.PI * 2); ctx.fill();
    }
  } else if (u.id === 'orbit') {
    // 星河陨落阵：Gemini 紫蓝星云圣剑星盘 + 漫天星辉
    const neb1 = ctx.createRadialGradient(cx, cy, 20 * s, cx, cy, 310 * s);
    neb1.addColorStop(0, 'rgba(130,90,255,' + (0.36 * fade).toFixed(2) + ')');
    neb1.addColorStop(0.55, 'rgba(68,146,255,' + (0.18 * fade).toFixed(2) + ')');
    neb1.addColorStop(1, 'rgba(20,20,80,0)');
    ctx.fillStyle = neb1; ctx.beginPath(); ctx.arc(cx, cy, 310 * s, 0, Math.PI * 2); ctx.fill();
    const gImg = assetOf(scene, 'vfx_ult_galaxy');
    if (gImg && gImg.width > 0) {
      const grow = Math.min(1, k * 4.0);
      const sz = (545 + Math.sin(t * 3.5) * 14) * s * (0.68 + 0.32 * grow);
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(t * 0.65);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = fade * 0.88;
      ctx.drawImage(gImg, -sz / 2, -sz / 2, sz, sz);
      ctx.restore();
      const sz2 = 285 * s * (0.72 + 0.28 * grow);
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(-t * 1.15);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = fade * 0.24;
      ctx.drawImage(gImg, -sz2 / 2, -sz2 / 2, sz2, sz2);
      ctx.restore();
    }
    for (let i = 0; i < 46; i++) {
      const sd = i * 71.3;
      const sx = v.left + (((sd * 13.1) % vw) + vw) % vw;
      const sy = v.top + (((sd * 19.7) % vh) + vh) % vh;
      const tw = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(t * 5 + i * 1.7));
      ctx.fillStyle = i % 3 === 0 ? 'rgba(185,220,255,' + (tw * 0.78 * fade).toFixed(2) + ')' : 'rgba(204,162,255,' + (tw * 0.65 * fade).toFixed(2) + ')';
      ctx.beginPath(); ctx.arc(sx, sy, (1.0 + (i % 3) * 0.9) * s, 0, Math.PI * 2); ctx.fill();
    }
  } else if (u.id === 'beam') {
    const pulse = 0.5 + 0.5 * Math.sin(t * 22);
    const sky = ctx.createLinearGradient(0, v.top - 40, 0, v.top + vh * 0.46);
    sky.addColorStop(0, 'rgba(92,196,255,' + ((0.24 + pulse * 0.22) * fade).toFixed(2) + ')');
    sky.addColorStop(1, 'rgba(12,32,68,0)');
    ctx.fillStyle = sky;
    ctx.fillRect(v.left - 40, v.top - 40, vw + 80, vh * 0.54);
    for (let i = 0; i < 5; i++) {
      const rx = v.left + (i / 4) * vw + Math.sin(t * 0.8 + i) * 18 * s;
      const ry = v.top + 38 * s + (i % 2) * 28 * s;
      const cg = ctx.createRadialGradient(rx, ry, 10 * s, rx, ry, 145 * s);
      cg.addColorStop(0, 'rgba(150,236,255,' + ((0.18 + pulse * 0.1) * fade).toFixed(2) + ')');
      cg.addColorStop(1, 'rgba(20,52,110,0)');
      ctx.fillStyle = cg;
      ctx.beginPath(); ctx.arc(rx, ry, 145 * s, 0, Math.PI * 2); ctx.fill();
    }
  } else if (u.id === 'drone') {
    // 极寒歼灭阵：Gemini 巨大旋转冰晶雪花阵 + 四角战术锁定角标
    const fImg = assetOf(scene, 'vfx_ult_frost');
    if (fImg && fImg.width > 0) {
      const sz = (500 + Math.sin(t * 3) * 14) * s * (0.68 + 0.32 * Math.min(1, k * 4));
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(t * 0.48);
      ctx.globalAlpha = fade * 0.44;
      ctx.drawImage(fImg, -sz / 2, -sz / 2, sz, sz);
      ctx.restore();
    }
    ctx.strokeStyle = 'rgba(124,232,255,' + (0.58 * fade).toFixed(2) + ')';
    ctx.lineWidth = 2.2 * s;
    const m = 28 * s, L = 34 * s;
    const corners = [
      [v.left + m, v.top + m + 75 * s, 1, 1],
      [v.right - m, v.top + m + 75 * s, -1, 1],
      [v.left + m, v.bottom - m - 35 * s, 1, -1],
      [v.right - m, v.bottom - m - 35 * s, -1, -1],
    ];
    for (const [bx, by, dx, dy] of corners) {
      ctx.beginPath();
      ctx.moveTo(bx, by + dy * L); ctx.lineTo(bx, by); ctx.lineTo(bx + dx * L, by);
      ctx.stroke();
    }
    for (let i = 0; i < 24; i++) {
      const sd = i * 61.7;
      const fx = v.left + (((sd * 9.3 + t * 24) % vw) + vw) % vw;
      const fy = v.top + (((sd * 14.1 + t * (40 + (i % 4) * 18)) % vh) + vh) % vh;
      ctx.fillStyle = 'rgba(195,248,255,' + (0.48 * fade).toFixed(2) + ')';
      ctx.beginPath(); ctx.arc(fx, fy, (1.6 + (i % 3) * 1.1) * s, 0, Math.PI * 2); ctx.fill();
    }
  }

  // 外缘极细速度线
  ctx.save();
  ctx.translate(vcx, vcy);
  const maxR = Math.max(vw, vh) * 0.8;
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2 + Math.sin(t * 9 + i) * 0.02;
    const len = (66 + ((i * 37) % 64)) * s;
    const r0 = maxR - len;
    ctx.strokeStyle = i % 2 === 0 ? (u.glow || '#ffffff') : (u.color || '#68f2e8');
    ctx.globalAlpha = fade * (0.12 + (i % 3) * 0.06);
    ctx.lineWidth = (1.0 + (i % 2) * 1.0) * s;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
    ctx.lineTo(Math.cos(a) * (maxR + 30 * s), Math.sin(a) * (maxR + 30 * s));
    ctx.stroke();
  }
  ctx.restore();
  ctx.restore();
}

// 满屏大招世界空间特效：全面接入 8 张 Gemini 手绘 AAA 特效贴图（lighter 叠加，零接缝零白边）
function drawUltFx(ctx, scene, g, s) {
  const swordImg = assetOf(scene, 'vfx_ult_sword');
  const slashImg = assetOf(scene, 'vfx_ult_slash');
  const meteorImg = assetOf(scene, 'vfx_ult_meteor');
  const frostImg = assetOf(scene, 'vfx_ult_frost');
  const nukeImg = assetOf(scene, 'vfx_ult_nuke');
  const glaiveImg = assetOf(scene, 'weapon_glaive');
  const orbitImg = assetOf(scene, 'weapon_orbit');

  for (const f of g.ultFx) {
    const k = Math.max(0, Math.min(1, f.t / Math.max(0.01, f.dur)));
    const alpha = Math.max(0, 1 - k * k);

    if (f.kind === 'slash') {
      if (slashImg && slashImg.width > 0) {
        const len = (f.len || 160 * s) * (0.85 + k * 0.35);
        const h = len * (slashImg.height / slashImg.width);
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate(f.ang + (k - 0.5) * 0.14);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = Math.max(0, 1 - k * 1.05);
        ctx.drawImage(slashImg, -len / 2, -h / 2, len, h);
        ctx.restore();
      } else {
        ctx.save();
        ctx.translate(f.x, f.y); ctx.rotate(f.ang);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = Math.max(0, 1 - k);
        ctx.fillStyle = f.color || '#68f2e8';
        const half = (f.len || 160 * s) * 0.5;
        ctx.beginPath(); ctx.moveTo(-half, 0); ctx.quadraticCurveTo(0, -6 * s, half, 0); ctx.quadraticCurveTo(0, 6 * s, -half, 0); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
    } else if (f.kind === 'giantSword') {
      const glowA = k < 0.72 ? 1 : (1 - k) / 0.28;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const pw = 80 * s * glowA;
      const pg = ctx.createLinearGradient(f.x - pw, 0, f.x + pw, 0);
      pg.addColorStop(0, 'rgba(80,235,230,0)');
      pg.addColorStop(0.42, 'rgba(90,235,230,' + (0.14 * glowA).toFixed(2) + ')');
      pg.addColorStop(0.5, 'rgba(210,255,252,' + (0.24 * glowA).toFixed(2) + ')');
      pg.addColorStop(0.58, 'rgba(90,235,230,' + (0.14 * glowA).toFixed(2) + ')');
      pg.addColorStop(1, 'rgba(80,235,230,0)');
      ctx.fillStyle = pg;
      ctx.fillRect(f.x - pw, f.y - 540 * s, pw * 2, 580 * s);
      const gg = ctx.createRadialGradient(f.x, f.y + 40 * s, 10 * s, f.x, f.y + 40 * s, 175 * s);
      gg.addColorStop(0, 'rgba(130,248,242,' + (0.24 * glowA).toFixed(2) + ')');
      gg.addColorStop(0.5, 'rgba(56,204,200,' + (0.12 * glowA).toFixed(2) + ')');
      gg.addColorStop(1, 'rgba(56,204,200,0)');
      ctx.fillStyle = gg;
      ctx.beginPath(); ctx.arc(f.x, f.y + 40 * s, 175 * s, 0, Math.PI * 2); ctx.fill();
      if (swordImg && swordImg.width > 0) {
        const sh = 420 * s;
        const sw = sh * (swordImg.width / swordImg.height);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = glowA * 0.96;
        ctx.drawImage(swordImg, f.x - sw / 2, f.y - sh * 0.56, sw, sh);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = glowA * 0.16;
        ctx.drawImage(swordImg, f.x - sw * 0.54, f.y - sh * 0.58, sw * 1.08, sh * 1.04);
      }
      ctx.restore();
    } else if (f.kind === 'sword') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.translate(f.x, f.y); ctx.rotate(f.ang);
      const tLen = 148 * s;
      const tg = ctx.createLinearGradient(-tLen, 0, 12 * s, 0);
      tg.addColorStop(0, 'rgba(80,238,232,0)');
      tg.addColorStop(0.62, 'rgba(104,242,232,' + (0.52 * (1 - k * 0.3)).toFixed(2) + ')');
      tg.addColorStop(1, 'rgba(240,255,255,' + (0.85 * (1 - k * 0.2)).toFixed(2) + ')');
      ctx.fillStyle = tg;
      ctx.beginPath();
      ctx.moveTo(-tLen, 0); ctx.lineTo(0, -3.2 * s); ctx.lineTo(14 * s, 0); ctx.lineTo(0, 3.2 * s);
      ctx.closePath(); ctx.fill();
      if (swordImg && swordImg.width > 0) {
        ctx.rotate(-Math.PI / 2);
        const sh = 86 * s;
        const sw = sh * (swordImg.width / swordImg.height);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 0.94 * (1 - k * 0.15);
        ctx.drawImage(swordImg, -sw / 2, -sh * 0.55, sw, sh);
      }
      ctx.restore();
    } else if (f.kind === 'meteor') {
      const drop = Math.max(0, 1 - k * 2.8);
      if (k < 0.55) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const bp = 1 - k / 0.55;
        const pw = f.r * 0.44;
        const pg = ctx.createLinearGradient(f.x - pw, 0, f.x + pw, 0);
        pg.addColorStop(0, 'rgba(255,100,20,0)');
        pg.addColorStop(0.42, 'rgba(255,156,48,' + (0.36 * bp).toFixed(2) + ')');
        pg.addColorStop(0.5, 'rgba(255,248,200,' + (0.62 * bp).toFixed(2) + ')');
        pg.addColorStop(0.58, 'rgba(255,156,48,' + (0.36 * bp).toFixed(2) + ')');
        pg.addColorStop(1, 'rgba(255,100,20,0)');
        ctx.fillStyle = pg;
        ctx.fillRect(f.x - pw, f.y - 460 * s, pw * 2, 460 * s);
        ctx.restore();
      }
      if (meteorImg && meteorImg.width > 0) {
        const size = f.r * (f.mega ? 2.15 : 2.0) * (0.45 + Math.min(1, k * 2.2) * 0.62);
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate((f.x * 0.01) + k * 0.25);
        ctx.globalAlpha = Math.min(1, (1 - k * 0.88) * 1.15);
        // source-over 保留暗黑熔岩陨石的立体厚重感，再用 lighter 叠加烈焰冲击波
        ctx.drawImage(meteorImg, -size / 2, -size / 2, size, size);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = alpha * 0.52;
        ctx.drawImage(meteorImg, -size * 0.56, -size * 0.56, size * 1.12, size * 1.12);
        ctx.restore();
      } else {
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        const rad = f.r * (0.32 + k * 0.72);
        const mg = ctx.createRadialGradient(f.x, f.y, rad * 0.06, f.x, f.y, rad);
        mg.addColorStop(0, 'rgba(255,252,220,' + (0.9 * alpha).toFixed(2) + ')');
        mg.addColorStop(0.45, 'rgba(255,120,30,' + (0.55 * alpha).toFixed(2) + ')');
        mg.addColorStop(1, 'rgba(180,20,8,0)');
        ctx.fillStyle = mg; ctx.beginPath(); ctx.arc(f.x, f.y, rad, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
      if (drop > 0.01) {
        const my = f.y - drop * 280 * s;
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        const cr = (f.mega ? 54 : 30) * s;
        const cg = ctx.createRadialGradient(f.x, my, cr * 0.1, f.x, my, cr * 2.0);
        cg.addColorStop(0, 'rgba(255,255,242,1)');
        cg.addColorStop(0.45, 'rgba(255,168,52,0.88)');
        cg.addColorStop(1, 'rgba(255,60,16,0)');
        ctx.fillStyle = cg; ctx.beginPath(); ctx.arc(f.x, my, cr * 2.0, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
    } else if (f.kind === 'glaive') {
      const isOrbit = f.ultId === 'orbit';
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = isOrbit ? 'rgba(140,204,255,0.46)' : 'rgba(255,222,110,0.46)';
      ctx.lineWidth = 3.0 * s; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(g.pivot.x, g.pivot.y, Math.hypot(f.x - g.pivot.x, f.y - g.pivot.y), f.ang - 0.85, f.ang); ctx.stroke();
      ctx.restore();
      const bImg = isOrbit ? orbitImg : glaiveImg;
      if (bImg && bImg.width > 0) {
        const sz = (isOrbit ? 44 : 52) * s;
        ctx.save();
        ctx.translate(f.x, f.y); ctx.rotate(f.spin);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.35;
        ctx.drawImage(bImg, -sz * 0.62, -sz * 0.62, sz * 1.24, sz * 1.24);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 0.94;
        ctx.drawImage(bImg, -sz / 2, -sz / 2, sz, sz);
        ctx.restore();
      }
    } else if (f.kind === 'ring') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const rr = f.r * (0.38 + k * 0.65);
      ctx.strokeStyle = f.color || '#78b8ff';
      ctx.globalAlpha = alpha * 0.42;
      ctx.lineWidth = (5.0 - k * 3.5) * s;
      ctx.beginPath(); ctx.arc(f.x, f.y, rr, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.globalAlpha = alpha * 0.40;
      ctx.lineWidth = 1.2 * s;
      ctx.beginPath(); ctx.arc(f.x, f.y, rr * 0.97, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    } else if (f.kind === 'missile') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.translate(f.x, f.y); ctx.rotate(f.ang);
      const tLen = 96 * s;
      const mg = ctx.createLinearGradient(-tLen, 0, 12 * s, 0);
      mg.addColorStop(0, 'rgba(104,212,255,0)');
      mg.addColorStop(0.55, 'rgba(110,224,255,0.62)');
      mg.addColorStop(1, 'rgba(240,255,255,0.96)');
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.moveTo(-tLen, 0); ctx.lineTo(-4 * s, -3.6 * s); ctx.lineTo(14 * s, 0); ctx.lineTo(-4 * s, 3.6 * s);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(15 * s, 0); ctx.lineTo(2 * s, -4.2 * s); ctx.lineTo(-3 * s, 0); ctx.lineTo(2 * s, 4.2 * s);
      ctx.closePath(); ctx.fill();
      ctx.restore();
      if (k > 0.45 && frostImg && frostImg.width > 0) {
        const bk = (k - 0.45) / 0.55;
        const sz = (56 + bk * 124) * s;
        ctx.save();
        ctx.translate(f.tx, f.ty); ctx.rotate(bk * 0.5 + f.tx * 0.01);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = Math.sin(bk * Math.PI) * 0.96;
        ctx.drawImage(frostImg, -sz / 2, -sz / 2, sz, sz);
        ctx.restore();
      }
    } else if (f.kind === 'nuke') {
      if (nukeImg && nukeImg.width > 0) {
        const sz = f.r * (f.mega ? 2.45 : 2.1) * (0.42 + k * 0.72);
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate((f.x * 0.02) + k * 0.45);
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = Math.min(1, alpha * 0.92);
        ctx.drawImage(nukeImg, -sz / 2, -sz / 2, sz, sz);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = alpha * (f.mega ? 0.42 : 0.20);
        ctx.drawImage(nukeImg, -sz * 0.58, -sz * 0.58, sz * 1.16, sz * 1.16);
        ctx.restore();
      } else {
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        const rr = f.r * (0.35 + k * 0.72);
        const ng = ctx.createRadialGradient(f.x, f.y, rr * 0.05, f.x, f.y, rr);
        ng.addColorStop(0, 'rgba(255,252,226,' + (0.85 * alpha).toFixed(2) + ')');
        ng.addColorStop(0.5, 'rgba(255,142,36,' + (0.5 * alpha).toFixed(2) + ')');
        ng.addColorStop(1, 'rgba(120,16,8,0)');
        ctx.fillStyle = ng; ctx.beginPath(); ctx.arc(f.x, f.y, rr, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = 'rgba(255,196,96,' + (alpha * 0.26).toFixed(2) + ')';
      ctx.lineWidth = (f.mega ? 9 : 5) * s;
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r * (0.42 + k * 0.74), 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
  }
}

// 大招释放时的极简通透水墨流光横幅（无廉价黑底霓虹框）
export function drawUltBanner(ctx, scene) {
  const g = scene.game;
  const u = g && g.ultActive;
  if (!u || scene.overlay) return;
  const app = scene.app;
  const s = playScale(app);
  const k = Math.max(0, Math.min(1, u.t / Math.max(0.01, u.dur)));
  const fade = k < 0.12 ? k / 0.12 : k > 0.78 ? (1 - k) / 0.22 : 1;
  ctx.save();
  if (u.flash > 0.01) {
    ctx.fillStyle = u.glow || '#ffffff';
    ctx.globalAlpha = Math.min(0.55, u.flash * 0.55);
    ctx.fillRect(0, 0, app.w, app.h);
  }
  ctx.globalAlpha = fade * 0.26;
  const vg = ctx.createRadialGradient(app.w / 2, app.h / 2, app.w * 0.24, app.w / 2, app.h / 2, app.h * 0.72);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, u.color || '#ffe27a');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, app.w, app.h);
  if (k < 0.62) {
    const ba = k < 0.1 ? k / 0.1 : Math.max(0, 1 - Math.max(0, k - 0.30) / 0.32);
    const drift = k < 0.12 ? (1 - k / 0.12) * -32 * s : 0;
    const by = app.safeTop + 128 * s;
    ctx.globalAlpha = ba;
    const hg = ctx.createLinearGradient(0, by, app.w, by);
    hg.addColorStop(0, 'rgba(0,0,0,0)');
    hg.addColorStop(0.5, 'rgba(6,10,22,0.58)');
    hg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = hg;
    ctx.fillRect(0, by - 30 * s, app.w, 60 * s);
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const lg = ctx.createLinearGradient(app.w * 0.1, by, app.w * 0.9, by);
    lg.addColorStop(0, 'rgba(255,255,255,0)');
    lg.addColorStop(0.5, u.color || '#ffe27a');
    lg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = lg;
    ctx.fillRect(app.w * 0.08 + drift, by - 1 * s, app.w * 0.84, 2.2 * s);
    ctx.restore();
    const spaced = (u.name || '').split('').join('  ');
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = font(31 * s, 900);
    ctx.fillStyle = u.color || '#68f2e8';
    ctx.globalAlpha = ba * 0.44;
    ctx.fillText(spaced, app.w / 2 + drift, by - 6 * s + 2 * s);
    ctx.globalAlpha = ba;
    ctx.fillStyle = '#fffef8';
    ctx.fillText(spaced, app.w / 2 + drift, by - 6 * s);
    if (u.sub) {
      ctx.fillStyle = u.glow || '#e8faff';
      ctx.font = font(11.5 * s, 700);
      ctx.globalAlpha = ba * 0.9;
      ctx.fillText(u.sub.split('').join(' '), app.w / 2 + drift, by + 20 * s);
    }
  }
  ctx.restore();
}

// 左下角满屏大招按钮：就绪时发光直放；空槽且允许看广告时提示「看广告解锁」
export function drawUltBtn(ctx, scene) {
  const g = scene.game;
  if (!g || scene.overlay || g.state !== 'aim') return;
  const def = g.ultDef || ULTIMATES.flail;
  const r = ultBtnRect(scene);
  const s = playScale(scene.app);
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  const fairMode = scene.mode === 'daily' || scene.mode === 'challenge';
  const ready = g.ultCharges > 0;
  const canAd = !fairMode && !ready && g.ultAdLeft > 0 && scene.app.platform.hasRewardedAd();
  const pct = Math.max(0, Math.min(1, (g.ultCharge || 0) / 100));
  const active = !!g.ultActive;
  const pulse = (ready || canAd) ? (0.5 + Math.sin(num(scene.t, 0) * (ready ? 8.5 : 4.2)) * 0.5) : 0;
  ctx.save();
  if (ready || active) {
    ctx.fillStyle = def.color + '44';
    ctx.beginPath(); ctx.arc(cx, cy, r.r + (6 + pulse * 5) * s, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = active ? 'rgba(40,48,80,0.5)' : ready ? '#1e2c52' : canAd ? '#2b1e48' : 'rgba(14,18,44,0.72)';
  ctx.strokeStyle = ready ? def.color : canAd ? '#ffe27a' : 'rgba(201,150,46,0.38)';
  ctx.lineWidth = (ready ? 2.6 : canAd ? 2.0 : 1.4) * s;
  ctx.beginPath(); ctx.arc(cx, cy, r.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  if (!ready && pct > 0.01) {
    ctx.strokeStyle = def.color;
    ctx.lineWidth = 3 * s;
    ctx.beginPath(); ctx.arc(cx, cy, r.r - 3.2 * s, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct); ctx.stroke();
  }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (active) {
    ctx.fillStyle = def.glow || '#fff8e8';
    ctx.font = font(11.5 * s, 900);
    ctx.fillText(def.short, cx, cy - 6 * s);
    ctx.fillStyle = def.color;
    ctx.font = font(8.8 * s, 800);
    ctx.fillText('释放中', cx, cy + 10 * s);
  } else if (ready) {
    ctx.fillStyle = def.glow || '#fff8e8';
    ctx.font = font(12.5 * s, 900);
    ctx.fillText(def.short, cx, cy - 6 * s);
    ctx.fillStyle = '#ffe27a';
    ctx.font = font(9.5 * s, 800);
    ctx.fillText(g.ultCharges > 1 ? '×' + g.ultCharges + ' 释放' : '大招!', cx, cy + 10 * s);
  } else if (canAd) {
    ctx.fillStyle = '#ffe27a';
    ctx.font = font(11 * s, 900);
    ctx.fillText(def.short, cx, cy - 8 * s);
    ctx.fillStyle = '#fff5dc';
    ctx.font = font(8.6 * s, 700);
    ctx.fillText('▶ 看广告', cx, cy + 8 * s);
  } else {
    ctx.fillStyle = C.creamDim;
    ctx.font = font(10.5 * s, 800);
    ctx.fillText(def.short, cx, cy - 6 * s);
    ctx.font = font(9.2 * s, 700);
    ctx.fillText(Math.floor(pct * 100) + '%', cx, cy + 9 * s);
  }
  ctx.restore();
}

// 非阻塞黑市契约限时双选项横幅
export function drawContractBanner(ctx, scene) {
  const g = scene.game;
  const cr = contractRects(scene);
  if (!cr || !g || !g.contractOffer) return;
  const s = playScale(scene.app);
  const p = cr.panel;
  ctx.save();
  woodPanel(ctx, p.x, p.y, p.w, p.h, { radius: 12, top: '#312056', bottom: '#17102e', rim: '#c47bff' });
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#e5beff'; ctx.font = font(11 * s, 900);
  ctx.fillText('黑市契约 · 限时 ' + Math.max(0, Math.ceil(g.contractOffer.timer)) + 's', p.x + 12 * s, p.y + 14 * s);
  ctx.textAlign = 'center'; ctx.fillStyle = C.creamDim; ctx.font = font(12 * s, 800);
  ctx.fillText('×', cr.close.x + cr.close.w / 2, cr.close.y + cr.close.h / 2 + 0.5);
  for (const c of cr.cards) {
    const def = CONTRACT_BY_ID[c.id];
    if (!def) continue;
    ctx.fillStyle = 'rgba(10,12,34,0.82)';
    roundRect(ctx, c.x, c.y, c.w, c.h, 8 * s); ctx.fill();
    ctx.strokeStyle = def.color + 'cc'; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = def.color; ctx.font = font(11.5 * s, 900);
    ctx.fillText(def.name, c.x + c.w / 2, c.y + 16 * s);
    ctx.fillStyle = C.creamDim; ctx.font = font(9.2 * s, 600);
    ctx.fillText(def.desc, c.x + c.w / 2, c.y + 34 * s);
  }
  ctx.restore();
}
