// 游戏配置数据：强化、天赋、链锤、每日任务、成就、签到，以及对局数值。
// 数值依据 docs/design.md。

// 稀有度：出现概率与数值倍率
export const RARITY = {
  common: { name: '普通', odds: 55, mult: 1 },
  rare: { name: '稀有', odds: 27, mult: 2 },
  epic: { name: '史诗', odds: 13, mult: 3.5 },
  legendary: { name: '传奇', odds: 5, mult: 6 },
};
export const RARITY_KEYS = ['common', 'rare', 'epic', 'legendary'];

// 天赋分类页签（20 项天赋分为 4 类，每类 5 项）
export const TALENT_TABS = [
  { id: 'atk', name: '进攻', color: '#ff7a5e' },
  { id: 'surv', name: '生存', color: '#6fd66b' },
  { id: 'ctrl', name: '操控', color: '#68d4ff' },
  { id: 'econ', name: '财运', color: '#ffe27a' },
];

// 天赋分类共鸣里程碑：同页签累计等级达到 15 / 30 / 45 级激活永久加成
export const TALENT_RESONANCE = {
  atk: { name: '锋芒共鸣', thresholds: [15, 30, 45], bonuses: [0.06, 0.12, 0.20], fmt: v => '最终伤害 +' + Math.round(v * 100) + '%' },
  surv: { name: '不屈共鸣', thresholds: [15, 30, 45], bonuses: [0.6, 1.2, 2.0], fmt: v => '暴走时长 +' + v.toFixed(1) + 's' },
  ctrl: { name: '大师共鸣', thresholds: [15, 30, 45], bonuses: [0.08, 0.15, 0.22], fmt: v => '命中门槛 -' + Math.round(v * 100) + '%' },
  econ: { name: '聚宝共鸣', thresholds: [15, 30, 45], bonuses: [0.10, 0.22, 0.38], fmt: v => '最终金币 +' + Math.round(v * 100) + '%' },
};

// 满 10 级天赋可用钻石+金币进行突破升阶（最高 ★3，每阶让该天赋属性倍率 +25%）
export const TALENT_MAX_TIER = 3;
export const TALENT_BREAK_COSTS = [
  { gems: 15, coins: 2000 },
  { gems: 35, coins: 6000 },
  { gems: 70, coins: 15000 },
];

// 天赋：金币升级，共 20 项（4 大类 × 5 项），各 10 级，满级可突破 ★1~★3
export const TALENTS = [
  // ---- 进攻 ----
  { id: 'sharp', cat: 'atk', name: '重磅', desc: '链锤伤害 +{v}%', per: 8, max: 10, base: 35, grow: 1.56 },
  { id: 'crit', cat: 'atk', name: '鹰眼', desc: '暴击率 +{v}%，暴伤 +{v2}%', per: 1.5, max: 10, base: 100, grow: 1.56 },
  { id: 'blast', cat: 'atk', name: '爆破', desc: '爆炸波及范围 +{v}%', per: 3, max: 10, base: 110, grow: 1.56 },
  { id: 'break', cat: 'atk', name: '破甲', desc: '破壳增伤 +{v}%，每 5 级砸锅 +1', per: 5, max: 10, base: 130, grow: 1.58 },
  { id: 'bossbane', cat: 'atk', name: '屠王', desc: '对 Boss/精英伤害 +{v}%', per: 6, max: 10, base: 150, grow: 1.6 },
  // ---- 生存 ----
  { id: 'life', cat: 'surv', name: '续命', desc: '每 5 级起始生命 +1，突破每阶 +1', per: 0, max: 10, base: 160, grow: 1.6 },
  { id: 'evolve', cat: 'surv', name: '血脉', desc: '进化属性 +{v}%，每 3 级提前进化', per: 6, max: 10, base: 140, grow: 1.6 },
  { id: 'aegis', cat: 'surv', name: '圣盾', desc: '开局保护 +{v}%，每 5 级开局护盾 +1', per: 6, max: 10, base: 130, grow: 1.58 },
  { id: 'revive_hp', cat: 'surv', name: '坚韧', desc: '受击震退 +{v}%，无敌 +{v}%', per: 8, max: 10, base: 120, grow: 1.55 },
  { id: 'leech', cat: 'surv', name: '嗜血', desc: '每 10% 嗜血进度累计击杀回血', per: 10, max: 10, base: 170, grow: 1.6 },
  // ---- 操控 ----
  { id: 'balls', cat: 'ctrl', name: '大锤', desc: '锤头变大 +{v}%', per: 2, max: 10, base: 160, grow: 1.6 },
  { id: 'bounce', cat: 'ctrl', name: '麒麟臂', desc: '手臂发力 +{v}%', per: 4, max: 10, base: 130, grow: 1.56 },
  { id: 'whip', cat: 'ctrl', name: '鞭艺', desc: '甩鞭伤害 +{v}%，窗口延长', per: 6, max: 10, base: 120, grow: 1.56 },
  { id: 'knock', cat: 'ctrl', name: '重击', desc: '撞击与撞墙伤害 +{v}%', per: 8, max: 10, base: 110, grow: 1.55 },
  { id: 'fury', cat: 'ctrl', name: '战意', desc: '暴走充能 +{v}%，每 5 级刷新 +1', per: 5, max: 10, base: 120, grow: 1.58 },
  // ---- 财运 ----
  { id: 'gold', cat: 'econ', name: '拾荒', desc: '金币获取 +{v}%', per: 10, max: 10, base: 80, grow: 1.55 },
  { id: 'luck', cat: 'econ', name: '好运', desc: '稀有以上的强化概率 +{v}%', per: 2, max: 10, base: 120, grow: 1.6 },
  { id: 'xp', cat: 'econ', name: '悟性', desc: '经验获取 +{v}%（升级更快进化）', per: 5, max: 10, base: 120, grow: 1.56 },
  { id: 'magnet', cat: 'econ', name: '磁心', desc: '吸附范围与道具时长 +{v}%', per: 8, max: 10, base: 100, grow: 1.55 },
  { id: 'discount', cat: 'econ', name: '财源', desc: '过波奖金与离线收益 +{v}%', per: 10, max: 10, base: 140, grow: 1.58 },
];
export const TALENT_BY_ID = {};
for (const t of TALENTS) TALENT_BY_ID[t.id] = t;

// 主线三难度（通关上一难度第 15 波解锁，高难度高倍金币与首通钻石）
export const DIFFICULTIES = [
  { id: 'normal', name: '普通', color: '#a8f0a4', hpMult: 1.0, spdMult: 1.0, cntMult: 1.0, coinMult: 1.0, firstClearGems: 0, unlockReq: null },
  { id: 'hard', name: '困难', color: '#ffae52', hpMult: 2.1, spdMult: 1.12, cntMult: 1.18, coinMult: 1.8, firstClearGems: 30, unlockReq: 'normal' },
  { id: 'hell', name: '炼狱', color: '#ff5a6e', hpMult: 3.6, spdMult: 1.24, cntMult: 1.32, coinMult: 3.0, firstClearGems: 80, unlockReq: 'hard' },
];
export const DIFFICULTY_BY_ID = {};
for (const d of DIFFICULTIES) DIFFICULTY_BY_ID[d.id] = d;

// 特色玩法模式配置（首领讨伐 / 淘金狂潮）
export const SPECIAL_MODES = {
  bossrush: {
    id: 'bossrush',
    name: '首领讨伐',
    desc: '连战六大关底首领，开局赠构筑，通关赢大量钻石',
    color: '#ff6b5e',
    freeTries: 2,
    extraGemCost: 15,
    bossCoins: 80,
    bossGems: 3,
    clearCoins: 200,
    clearGems: 15,
  },
  goldrush: {
    id: 'goldrush',
    name: '淘金狂潮',
    desc: '60 秒限时狂捞钱袋僵尸，不扣血纯爽暴富',
    color: '#ffe27a',
    freeTries: 2,
    extraGemCost: 15,
    duration: 60,
    maxBaseCoins: 900,
  },
};

// 脑核 -> 英雄人物 5 阶进化形态（局内按等级进化，局外「血脉」天赋可提前起始形态并放大加成）
export const HERO_FORMS = [
  { stage: 0, minLevel: 1, name: '觉醒脑核', color: '#ff9fbc', atk: 0, hand: 0, crit: 0, blast: 0 },
  { stage: 1, minLevel: 4, name: '萌芽实验体', color: '#78e6b4', atk: 0.08, hand: 0.08, crit: 0, blast: 0 },
  { stage: 2, minLevel: 7, name: '废土猎手', color: '#68d4ff', atk: 0.16, hand: 0.14, crit: 0.05, blast: 0 },
  { stage: 3, minLevel: 11, name: '重装狂战士', color: '#ff9e4a', atk: 0.26, hand: 0.20, crit: 0.10, blast: 0.15 },
  { stage: 4, minLevel: 15, name: '链锤战神', color: '#ffe27a', atk: 0.38, hand: 0.28, crit: 0.15, blast: 0.25 },
];

// 可选主角形象（默认「脑核进化」支持 5 阶变身；另含 3 位独立女性主角，圣辉女武神免费开放）
export const HERO_SKINS = [
  { id: 'classic', name: '脑核进化', tag: '经典', color: '#ff9fbc', cost: 0, costGems: 0, passive: '按局内等级 5 阶进化变身', mods: {} },
  { id: 'valkyrie', name: '圣辉女武神', tag: '女主', color: '#78d8ff', cost: 0, costGems: 0, passive: '伤害 +5% · 无敌/护盾时长 +10%', mods: { atk: 0.05 }, shieldBonus: 0.10 },
  { id: 'witch', name: '星穹魔女', tag: '女主', color: '#c89bff', cost: 8000, costGems: 20, passive: '爆炸 +10% · 经验 +10%', mods: { chain: 0.10 }, xpBonus: 0.10 },
  { id: 'cyber', name: '霓虹特工', tag: '女主', color: '#ff6eb4', cost: 18000, costGems: 35, passive: '暴击 +6% · 发力 +8%', mods: { crit: 0.06, hand: 0.08 } },
];
export const HERO_SKIN_BY_ID = {};
for (const h of HERO_SKINS) HERO_SKIN_BY_ID[h.id] = h;

// 六大关底专属主题 Boss（每 5 波按关卡循环登场，半血进入二阶段狂暴）
export const BOSS_DEFS = [
  { id: 'tyrant', name: '荒原暴君', sub: '蛮牛重踏冲锋', color: '#ff7a45', hpMult: 1.0, speedMult: 1.0, skillGap: 4.4 },
  { id: 'lich', name: '死灵尸王', sub: '冥骨护盾与魂火', color: '#c47bff', hpMult: 1.08, speedMult: 0.95, skillGap: 5.0 },
  { id: 'matriarch', name: '毒液母体', sub: '扇形酸液弹幕', color: '#8dff5e', hpMult: 1.15, speedMult: 0.92, skillGap: 3.9 },
  { id: 'lord', name: '猩红领主', sub: '暗影闪现与血月斩', color: '#ff4d6d', hpMult: 1.22, speedMult: 1.05, skillGap: 4.5 },
  { id: 'frost', name: '冰霜泰坦', sub: '极寒冰环与冰晶弹幕', color: '#68d4ff', hpMult: 1.28, speedMult: 0.90, skillGap: 4.3 },
  { id: 'mecha', name: '废土机甲魔', sub: '重装冲撞与熔岩爆弹', color: '#ff9e4a', hpMult: 1.35, speedMult: 0.96, skillGap: 4.0 },
];

// 普通波中期穿插的精英小头目（第 3、8、13... 波登场，必掉补给）
export const ELITE_DEFS = [
  { id: 'e_shield', kind: 'shielder', name: '狂暴盾卫', color: '#68d4ff' },
  { id: 'e_healer', kind: 'healer', name: '瘟疫巫医', color: '#6eff9a' },
  { id: 'e_bomber', kind: 'bomber', name: '爆裂督军', color: '#ff9e4a' },
];

// 武器类型元数据：决定战斗操控方式与新手引导文案
export const WEAPON_TYPES = {
  flail: { tag: '链锤', color: '#ffb03a', guide1: '按住屏幕，推摇杆抡起链锤', guide2: '转圈是原地抡，一直往一边推会带着脑子走', guide3: '甩得越快越痛，别让僵尸碰到脑子' },
  sword: { tag: '飞剑', color: '#68f2e8', guide1: '点按任意处射出「绝杀飞剑」，落点触发十字斩', guide2: '点按享 1.85x 伤害与暴击+30%，长按仅发普通剑', guide3: '拖动走位不自动追踪，未出鞘剑圈贴身自保' },
  boomerang: { tag: '回旋', color: '#ffd966', guide1: '点按屏幕任意位置，掷出回旋战刃', guide2: '抵达终点悬停绞杀，回归途中顺带聚金', guide3: '按住拖动可走位躲避并自动连掷' },
  orbit: { tag: '星环', color: '#78b8ff', guide1: '走位用环绕光刃持续割草', guide2: '点按任意位置瞬间扩环爆刺释放雷弧', guide3: '按住拖动可维持广域雷暴剑圈' },
  beam: { tag: '雷杖', color: '#64d8ff', guide1: '点按任意位置瞬发穿透雷光束', guide2: '无延迟直击沿途全尸潮并连锁跳电', guide3: '按住拖动可边走位边持续扫射激光' },
  drone: { tag: '浮游', color: '#7ce8ff', guide1: '浮游炮自动索敌高频点射寒霜弹', guide2: '点按任意位置放置集火信标大幅提速', guide3: '按住拖动可走位风筝尸潮' },
  mine: { tag: '雷阵', color: '#ff8a4c', guide1: '点按空投感应地雷，踩雷连环爆', guide2: '拖动走位可沿途连续铺设地雷阵', guide3: '满雷或点按自身触发主动震荡引爆' },
};

// 七大流派满屏清怪大招（支持局内充能或观看激励视频解锁 1 次；每局广告最多解锁 2 次）
export const ULTIMATES = {
  flail: { id: 'flail', name: '天崩陨锤', short: '陨锤', sub: '炽焰天降 · 震碎全场', color: '#ff9e4a', glow: '#ffe27a', dur: 2.0, desc: '12 道巨锤虚影与终极陨锤砸爆全场' },
  sword: { id: 'sword', name: '万剑归宗', short: '万剑', sub: '剑气纵横 · 满屏贯杀', color: '#68f2e8', glow: '#e2ffff', dur: 2.1, desc: '巨剑镇场与 64 柄灵剑覆盖斩尽尸潮' },
  boomerang: { id: 'boomerang', name: '八荒飓风刃', short: '飓风', sub: '风暴席卷 · 聚怪吸金', color: '#ffd966', glow: '#fff4c2', dur: 2.3, desc: '12 道金刃卷起满屏龙卷风聚杀吸金' },
  orbit: { id: 'orbit', name: '星河陨落阵', short: '星阵', sub: '万象星环 · 雷霆绞杀', color: '#78b8ff', glow: '#e2f2ff', dur: 2.1, desc: '三层逆旋星环剑阵连爆全屏雷霆' },
  beam: { id: 'beam', name: '九天神雷劫', short: '雷劫', sub: '雷霆万钧 · 贯日灭世', color: '#64d8ff', glow: '#ecfbff', dur: 2.1, desc: '24 道天罚巨雷与 12 道交叉光束清屏' },
  drone: { id: 'drone', name: '极寒歼灭阵', short: '歼灭', sub: '冰封锁定 · 齐射湮灭', color: '#7ce8ff', glow: '#f0fcff', dur: 2.0, desc: '全屏锁定 36 枚冰爆导弹齐射冰封' },
  mine: { id: 'mine', name: '末日核爆', short: '核爆', sub: '地毯轰炸 · 终末焦土', color: '#ff8a4c', glow: '#ffe59c', dur: 2.0, desc: '14 枚重型爆弹与终极核爆波横扫全场' },
};
export const ULT_CONFIG = {
  chargePerKill: 2.2,    // 每击杀 1 只普通僵尸积攒的大招能量（约 46 杀自然满格）
  chargePerBoss: 55,     // 击杀首领奖励大招能量
  maxCharges: 2,         // 同时最多储存的大招次数
  adMaxPerRun: 2,        // 每局最多通过激励视频解锁的大招次数
};

// 武器表（保留导出名 BALLS 兼容存档与测试）：前 8 把为链锤（flail），后 6 把为全新操作武器
export const BALL_MAX_LEVEL = 20;
export const BALL_LEVEL_MILESTONES = [
  { lv: 5, label: '暴击 +3%', key: 'crit', val: 0.03 },
  { lv: 10, label: '大招充能 +20%', key: 'ultCharge', val: 0.20 },
  { lv: 15, label: '暴伤 +25%', key: 'critMult', val: 0.25 },
  { lv: 20, label: '大招威力 +35%', key: 'ultDmg', val: 0.35 },
];
export function ballLevelCost(lv) {
  const cur = Math.max(1, Math.floor(lv || 1));
  if (cur >= BALL_MAX_LEVEL) return null;
  return Math.round(60 * Math.pow(1.36, cur - 1));
}
export const BALL_MAX_STAR = 5;
export const BALL_STAR_COSTS = [
  { coins: 600, ore: 5 },
  { coins: 1500, ore: 12 },
  { coins: 3200, ore: 24 },
  { coins: 6500, ore: 42 },
  { coins: 12000, ore: 70 },
];
export const BALLS = [
  { id: 'amber', weaponType: 'flail', name: '生锈铁锤', cost: 0, core: '#ffb03a', effect: 'none', passive: '扎实沉重，击飞与甩鞭稳定', star3Desc: '★3觉醒：甩鞭额外伤害 +15%', mods: {} },
  { id: 'jade', weaponType: 'flail', name: '青铜锤', cost: 800, core: '#58d68d', effect: 'shock', passive: '伤害 +10% · 雷霆连锁闪电', star3Desc: '★3觉醒：闪电链额外多跳 1 只', mods: { atk: 0.10 } },
  { id: 'ocean', weaponType: 'flail', name: '寒冰锤', cost: 3000, core: '#4fb3ff', effect: 'frost', passive: '爆炸 +12% · 霜冻减速打断', star3Desc: '★3觉醒：18% 概率冻结目标 0.9s', mods: { chain: 0.12 } },
  { id: 'crimson', weaponType: 'flail', name: '赤焰锤', cost: 8000, core: '#ff5a4e', effect: 'burn', passive: '暴击 +8% · 烈焰灼烧引爆', star3Desc: '★3觉醒：灼烧死亡触发范围火环', mods: { crit: 0.08 } },
  { id: 'stardust', weaponType: 'flail', name: '轻羽锤', cost: 20000, core: '#e6d6ff', effect: 'gale', passive: '发力 +20% · 疾风强甩击飞', star3Desc: '★3觉醒：击飞初速度 +25%', mods: { hand: 0.2 } },
  { id: 'sol', weaponType: 'flail', name: '黄金锤', cost: 50000, core: '#ffe27a', effect: 'gold', passive: '金币 +25% · 点金震荡收割', star3Desc: '★3觉醒：触发点金额外掉 2 金币', mods: { gold: 0.25, atk: 0.06 } },
  { id: 'void', weaponType: 'flail', name: '黑洞锤', cost: 28000, costGems: 40, core: '#a06eff', effect: 'void', passive: '伤害 +12% · 黑洞引力聚怪', star3Desc: '★3觉醒：引力范围 +40% 且持续灼伤', mods: { atk: 0.12 } },
  { id: 'reaper', weaponType: 'flail', name: '血月镰锤', cost: 60000, costGems: 80, core: '#ff4d6d', effect: 'reaper', passive: '暴击 +12% · 血月斩击穿透', star3Desc: '★3觉醒：暴击触发猩红冲击波并无视盾牌', mods: { crit: 0.12 } },
  // ---- 新武器流派（全新点按/投掷/环绕操作） ----
  { id: 'sword', weaponType: 'sword', name: '青霄飞剑', cost: 0, core: '#68f2e8', effect: 'sword', passive: '点按御剑穿透 · 飞回二次斩击', star3Desc: '★3觉醒：额外 +1 把飞剑并加速归鞘', mods: {} },
  { id: 'glaive', weaponType: 'boomerang', name: '回旋战刃', cost: 3600, core: '#ffd966', effect: 'gale', passive: '点按掷出回旋 · 终点悬停绞杀吸金', star3Desc: '★3觉醒：终点生成风暴漩涡卷拢尸潮', mods: { hand: 0.12 } },
  { id: 'mine', weaponType: 'mine', name: '爆裂震雷器', cost: 5200, costGems: 8, core: '#ff8a4c', effect: 'burn', passive: '点按布设感应雷 · 连环爆裂震荡波', star3Desc: '★3觉醒：爆炸范围 +35% 并留灼烧焦土', mods: { crit: 0.06 } },
  { id: 'staff', weaponType: 'beam', name: '苍穹雷杖', cost: 6800, costGems: 10, core: '#64d8ff', effect: 'shock', passive: '瞬发穿透雷光束 · 按住持续扫射', star3Desc: '★3觉醒：光束命中额外劈下 2 道天罚落雷', mods: { atk: 0.06 } },
  { id: 'drone', weaponType: 'drone', name: '哨卫浮游炮', cost: 9600, costGems: 12, core: '#7ce8ff', effect: 'frost', passive: '自动索敌寒霜弹 · 点按标记全炮集火', star3Desc: '★3觉醒：每 5 发齐射 1 枚追踪冰爆导弹', mods: { atk: 0.05 } },
  { id: 'orbit', weaponType: 'orbit', name: '星环圣刃', cost: 12000, costGems: 15, core: '#78b8ff', effect: 'shock', passive: '光刃常驻护体 · 点按扩环雷霆突刺', star3Desc: '★3觉醒：扩环留下 1s 雷暴残环麻痹敌人', mods: { atk: 0.08 } },
];
export const BALL_BY_ID = {};
for (const b of BALLS) BALL_BY_ID[b.id] = b;

// 武器元素标签与拖尾色
export const BALL_EFFECT_INFO = {
  none: { tag: '重锤', color: '#ffb03a' },
  shock: { tag: '雷霆', color: '#6effb8' },
  frost: { tag: '霜冻', color: '#68d4ff' },
  burn: { tag: '烈焰', color: '#ff6e42' },
  gale: { tag: '疾风', color: '#d8bfff' },
  gold: { tag: '点金', color: '#ffe27a' },
  void: { tag: '引力', color: '#b488ff' },
  reaper: { tag: '血月', color: '#ff5277' },
  sword: { tag: '御剑', color: '#68f2e8' },
};

// 每日活跃度宝箱
export const ACTIVITY_CHESTS = [
  { pts: 30, coins: 150, ore: 3 },
  { pts: 60, coins: 300, gems: 8, ore: 6 },
  { pts: 100, coins: 600, gems: 15, ore: 12, tickets: 1 },
];

// 每日任务：id、名称、统计字段、目标数量、奖励金币
export const DAILY_QUESTS = [
  { id: 'q_kill', name: '打爆 {n} 只僵尸', stat: 'kills', target: 80, reward: 120 },
  { id: 'q_boss', name: '打倒 {n} 只僵尸王', stat: 'bosses', target: 2, reward: 150 },
  { id: 'q_wave', name: '单局撑到第 {n} 波', stat: 'bestWaveRun', target: 6, reward: 100 },
  { id: 'q_crit', name: '打出 {n} 次爆头', stat: 'crits', target: 30, reward: 100 },
  { id: 'q_coin', name: '收集 {n} 枚金币', stat: 'pickups', target: 25, reward: 90 },
  { id: 'q_relic', name: '选择 {n} 次链锤强化', stat: 'relics', target: 8, reward: 110 },
  { id: 'q_run', name: '完成 {n} 局游戏', stat: 'runs', target: 3, reward: 80 },
  { id: 'q_combo', name: '单局打出 {n} 连击', stat: 'bestCombo', target: 12, reward: 130 },
  { id: 'q_syn', name: '觉醒 {n} 次流派共鸣', stat: 'synergies', target: 1, reward: 140 },
  { id: 'q_airdrop', name: '领取 {n} 次营地空投', stat: 'airdrops', target: 1, reward: 100 },
  { id: 'q_special', name: '参与 {n} 次特色模式', stat: 'specialRuns', target: 1, reward: 120 },
];
export const QUEST_BY_ID = {};
for (const q of DAILY_QUESTS) QUEST_BY_ID[q.id] = q;

// 成就：id、名称、说明、统计字段、目标、奖励（金币或钻石）
export const ACHIEVEMENTS = [
  { id: 'a_kill1', name: '初次挥锤', desc: '累计打爆 50 只僵尸', stat: 'totalKills', target: 50, coins: 100 },
  { id: 'a_kill2', name: '横扫千军', desc: '累计打爆 500 只僵尸', stat: 'totalKills', target: 500, coins: 300 },
  { id: 'a_kill3', name: '僵尸粉碎机', desc: '累计打爆 3000 只僵尸', stat: 'totalKills', target: 3000, coins: 1000 },
  { id: 'a_kill4', name: '末世传说', desc: '累计打爆 10000 只僵尸', stat: 'totalKills', target: 10000, gems: 20 },
  { id: 'a_wave1', name: '站稳脚跟', desc: '撑到第 5 波', stat: 'bestWave', target: 5, coins: 150 },
  { id: 'a_wave2', name: '中流砥柱', desc: '撑到第 10 波', stat: 'bestWave', target: 10, coins: 400 },
  { id: 'a_wave3', name: '营地守望者', desc: '通关第 15 波', stat: 'bestWave', target: 15, gems: 30 },
  { id: 'a_wave4', name: '无尽旅人', desc: '无尽模式中撑到第 20 波', stat: 'bestWave', target: 20, gems: 40 },
  { id: 'a_wave5', name: '无尽行者', desc: '无尽模式中撑到第 30 波', stat: 'bestWave', target: 30, gems: 80 },
  { id: 'a_shell1', name: '砸锅高手', desc: '累计砸碎 100 口铁锅', stat: 'shells', target: 100, coins: 250 },
  { id: 'a_shell2', name: '铁锅克星', desc: '累计砸碎 1000 口铁锅', stat: 'shells', target: 1000, gems: 30 },
  { id: 'a_run1', name: '再来一局', desc: '完成 5 局游戏', stat: 'totalRuns', target: 5, coins: 120 },
  { id: 'a_run2', name: '抡锤常客', desc: '完成 50 局游戏', stat: 'totalRuns', target: 50, coins: 500 },
  { id: 'a_run3', name: '千锤百炼', desc: '完成 200 局游戏', stat: 'totalRuns', target: 200, gems: 30 },
  { id: 'a_crit1', name: '要害打击', desc: '累计打出 100 次爆头', stat: 'crits', target: 100, coins: 120 },
  { id: 'a_crit2', name: '爆头大师', desc: '累计打出 1000 次爆头', stat: 'crits', target: 1000, coins: 400 },
  { id: 'a_crit3', name: '致命一击', desc: '累计打出 5000 次爆头', stat: 'crits', target: 5000, gems: 25 },
  { id: 'a_bounce1', name: '锤无虚发', desc: '链锤累计命中 500 次', stat: 'bounces', target: 500, coins: 100 },
  { id: 'a_bounce2', name: '势不可挡', desc: '链锤累计命中 5000 次', stat: 'bounces', target: 5000, coins: 350 },
  { id: 'a_boss1', name: '僵尸王终结者', desc: '打倒 1 只僵尸王', stat: 'bosses', target: 1, coins: 200 },
  { id: 'a_boss2', name: '僵尸王克星', desc: '累计打倒 20 只僵尸王', stat: 'bosses', target: 20, coins: 600 },
  { id: 'a_boss3', name: '尸潮清扫者', desc: '累计打倒 60 只僵尸王', stat: 'bosses', target: 60, gems: 40 },
  { id: 'a_combo', name: '连锁反应', desc: '单局打出 20 连击', stat: 'maxCombo', target: 20, coins: 200 },
  { id: 'a_ball1', name: '军火库', desc: '解锁 3 种链锤', stat: 'ballCount', target: 3, coins: 300 },
  { id: 'a_ball2', name: '链锤大全', desc: '收集 6 种链锤', stat: 'ballCount', target: 6, gems: 50 },
  { id: 'a_ball3', name: '神兵阁主', desc: '解锁 8 把武器', stat: 'ballCount', target: 8, gems: 80 },
  { id: 'a_coin', name: '小有积蓄', desc: '累计获得 10000 金币', stat: 'coinsEarned', target: 10000, coins: 500 },
  { id: 'a_talent', name: '精益求精', desc: '任意天赋升到 10 级', stat: 'maxTalent', target: 10, coins: 400 },
  { id: 'a_win', name: '通关！', desc: '撑过全部 15 波', stat: 'runsWon', target: 1, gems: 60 },
  { id: 'a_codex1', name: '图鉴新手', desc: '末日图鉴收录 12 项', stat: 'codexSeen', target: 12, gems: 15 },
  { id: 'a_codex2', name: '博物大师', desc: '末日图鉴收录 30 项', stat: 'codexSeen', target: 30, gems: 40 },
  { id: 'a_star1', name: '锻造名匠', desc: '任意链锤锻造至 ★3', stat: 'maxBallStar', target: 3, coins: 600 },
  { id: 'a_syn1', name: '流派觉醒', desc: '累计觉醒 5 次流派共鸣', stat: 'synergies', target: 5, gems: 20 },
  { id: 'a_contract1', name: '黑市赌徒', desc: '累计签下 3 次黑市契约', stat: 'contracts', target: 3, coins: 350 },
  { id: 'a_airdrop1', name: '空投猎人', desc: '累计领取 5 次荒原空投', stat: 'airdrops', target: 5, gems: 15 },
];
export const ACHIEVEMENT_BY_ID = {};
for (const a of ACHIEVEMENTS) ACHIEVEMENT_BY_ID[a.id] = a;

// 签到：7 天一轮循环
export const CHECKIN = [
  { day: 1, coins: 100 },
  { day: 2, coins: 150 },
  { day: 3, coins: 200, gems: 5 },
  { day: 4, coins: 250 },
  { day: 5, coins: 300 },
  { day: 6, coins: 350, gems: 5 },
  { day: 7, coins: 800, gems: 20 },
];

// 主页每天一次「看视频领金币」的金额
export const FREE_AD_COINS = 60;

// 《向僵尸抡锤》的强化：手指是支点，链锤被链子拴在支点上，甩动它去扫飞僵尸。
// line: 臂 / 锤 / 力 / 尸 / 元
export const SWING_RELICS = [
  { id: 'wind', name: '麒麟臂', line: '臂', desc: '手臂发力 +{v}%，链锤更容易甩到高速', per: 12, max: 5, icon: 'wind' },
  { id: 'giant', name: '大锤', line: '锤', desc: '锤头变大 {v}%，更容易扫中僵尸', per: 14, max: 5, icon: 'giant' },
  { id: 'sharp', name: '重磅', line: '力', desc: '链锤伤害 +{v}%', per: 15, max: 9, icon: 'sharp' },
  { id: 'scope', name: '破绽', line: '力', desc: '暴击率 +{v}%', per: 6, max: 8, icon: 'scope' },
  { id: 'heavy', name: '爆头', line: '力', desc: '暴击伤害 +{v}%', per: 30, max: 5, icon: 'heavy' },
  { id: 'break', name: '砸锅', line: '力', desc: '每次撞击多砸碎 {v} 口铁锅', per: 1, max: 3, icon: 'break' },
  { id: 'chain', name: '炸飞', line: '尸', desc: '爆炸范围 +{v}%，一次扫飞更多僵尸', per: 25, max: 5, icon: 'chain' },
  { id: 'magnet', name: '拾荒', line: '尸', desc: '金币与吸附范围 +{v}%', per: 20, max: 3, icon: 'magnet' },
  { id: 'arc', name: '雷弧', line: '元', desc: '命中触发连锁闪电（跳击 {v} 只）', per: 1, max: 5, icon: 'arc' },
  { id: 'frost', name: '冰环', line: '元', desc: '命中与爆炸冰霜减速（{v}%）', per: 8, max: 4, icon: 'frost' },
  { id: 'fire', name: '爆燃', line: '元', desc: '点燃僵尸持续灼烧（{v}% 攻击/秒）', per: 18, max: 5, icon: 'fire' },
  { id: 'leech', name: '狂怒', line: '元', desc: '暴走充能 +{v}%，攒满击杀还可回血', per: 12, max: 3, icon: 'leech' },
];
export const SWING_RELIC_BY_ID = {};
for (const r of SWING_RELICS) SWING_RELIC_BY_ID[r.id] = r;

// 流派组合共鸣（超武）：拿齐指定强化后自动觉醒，改变战斗体验
export const SYNERGIES = [
  { id: 'thunder_twin', name: '雷霆双锤', desc: '双锤同时释放强化雷弧，闪电伤害 +40%', color: '#6effb8', need: g => g.twin && g.lv('arc') >= 2 },
  { id: 'melt', name: '冰火两重天', desc: '冰霜与灼烧叠加引发融化，伤害 +50%', color: '#ff8a5a', need: g => g.lv('frost') >= 2 && g.lv('fire') >= 2 },
  { id: 'blast_master', name: '爆破狂徒', desc: '炸药桶与炸弹尸范围 +25%，并直接震碎铁锅', color: '#ffe27a', need: g => g.lv('chain') >= 2 && g.lv('break') >= 1 },
  { id: 'mag_storm', name: '磁暴收割', desc: '吸附范围 +60%，雷弧击杀额外掉落金币', color: '#78e8ff', need: g => g.lv('magnet') >= 2 && g.lv('arc') >= 2 },
  { id: 'shatter', name: '寒冰碎甲', desc: '对减速目标暴击率 +20%，并额外破壳 1 层', color: '#8fd8ff', need: g => g.lv('frost') >= 2 && g.lv('break') >= 1 },
  { id: 'bowling_fury', name: '保龄风暴', desc: '击飞保龄球与撞墙伤害 +55%', color: '#d8bfff', need: g => g.lv('giant') >= 2 && g.lv('wind') >= 2 },
  { id: 'blood_god', name: '血怒战神', desc: '暴走击杀延长时间(上限+3s)，暴走伤害 +20%', color: '#ff6b7a', need: g => g.lv('leech') >= 2 && g.lv('sharp') >= 3 },
  { id: 'crit_inferno', name: '爆炎裁决', desc: '暴击引爆周围灼烧僵尸，造成 180% 爆燃', color: '#ff9e4a', need: g => g.lv('scope') >= 2 && g.lv('fire') >= 2 },
];

// 检查若再拿 1 级 relicId（或双锤），是否立刻解锁新的流派共鸣；用于升级选卡「⚡觉醒」提示
export function synergyHint(game, relicId) {
  if (!game || !relicId) return null;
  const active = game.synergies || {};
  const fake = {
    twin: !!game.twin || relicId === 'twin',
    lv: id => (game.lv ? game.lv(id) : ((game.relics && game.relics[id]) || 0)) + (id === relicId ? 1 : 0),
  };
  for (const sy of SYNERGIES) {
    if (active[sy.id]) continue;
    if (sy.need(fake)) return sy;
  }
  return null;
}

// 局内黑市契约（高风险高回报赌局，每次随机抽 2 项作为非阻塞限时横幅）
export const CONTRACTS = [
  { id: 'greed', name: '贪婪血约', desc: '金币 +60% · 僵尸移速 +15%', color: '#ffe27a', coinMult: 1.6, spdMult: 1.15 },
  { id: 'berserk', name: '狂战契约', desc: '伤害 +35% · 护盾/无敌减半', color: '#ff6b5e', atkMult: 1.35, shieldPenalty: true },
  { id: 'glass', name: '玻璃战神', desc: '暴击+18% 暴伤+40% · 生命上限-1', color: '#c47bff', crit: 0.18, critMult: 0.4, lifeDelta: -1 },
  { id: 'frenzy', name: '尸潮悬赏', desc: '经验+45% 金币+35% · 僵尸血量+22%', color: '#68d4ff', xpMult: 1.45, coinMult: 1.35, hpMult: 1.22 },
];
export const CONTRACT_BY_ID = {};
for (const c of CONTRACTS) CONTRACT_BY_ID[c.id] = c;

// 僵尸王强化：每打完第 5 的倍数波，从还没拿满的里面抽两项二选一。
// max 是同一局里最多能拿几层；超过一层时效果递减（见 swing.js 的 bossCount 用法）。
export const SWING_BOSS_RELICS = [
  { id: 'boss_power', name: '天生神力', desc: '链锤伤害 +60%', max: 3 },
  { id: 'boss_reach', name: '巨型锤头', desc: '锤头变大 45%', max: 3 },
  { id: 'boss_swift', name: '抡圆了', desc: '手臂发力 +40%，更容易甩到高速', max: 2 },
  { id: 'boss_nova', name: '全垒打', desc: '每 25 连击抡出一记冲击波：震碎全场铁锅，重创所有僵尸', max: 1 },
  { id: 'boss_vital', name: '续命', desc: '生命上限 +1，并立刻回满', max: 2 },
  { id: 'boss_magnet', name: '搜刮', desc: '金币获取 +80%', max: 2 },
];

// 双锤：升到一定等级后出现在升级列表里的特殊选项，只能拿一次。
// 第二个锤头拴在第一个锤头后面（像一根两节的链子），由第一个锤头甩着走
export const SWING_TWIN = { id: 'twin', name: '双锤', desc: '再拴上一把链锤：两个锤头一起抡', max: 1 };

// 《向僵尸抡锤》的基础数值
export const SWING = {
  damage: 9,            // 链锤基础伤害（再乘以甩动速度）
  coreSize: 15,         // 锤头半径
  chainLen: 120,        // 链条长度
  lives: 3,             // 生命：漏掉一只僵尸扣 1 点
  critChance: 0.08,
  critMult: 2,
  gravity: 900,         // 链锤受到的重力（会让它自然垂在支点下方）
  airDrag: 0.985,       // 空气阻力，每帧保留的速度比例
  minHitSpeed: 440,     // 低于这个速度扫到僵尸不算命中（适度下调避免轻划与换向变成哑锤）
  launchRef: 2400,      // 伤害的参考速度：达到它时伤害为 1 倍
  sparkSpeed: 1800,     // 超过这个速度开始甩出火星
  powerMax: 4,           // 甩得飞快时伤害最多到这个倍数
  chainRadius: 120,     // 爆炸波及半径：够大才能一次炸飞一整片
  chainDepth: 2,        // 连锁层数
  chainDamage: 6,       // 连锁伤害是链锤伤害的倍数
  comboWindow: 1.1,     // 连击的时间窗口（秒）
  xpPerLevel: 10,
  xpGrow: 4,
  waves: 15,            // 撑过这么多波算通关，之后进入无尽模式，一直打到失败为止
  endlessHp: 0.22,      // 通关之后每再打一波，僵尸生命额外增长的比例
  endlessSpeed: 0.065,  // 通关之后每再打一波，僵尸速度额外增长的比例
  armorWave: 3,         // 从这一波开始出现铁锅僵尸
  armorHp: 0.6,         // 铁锅僵尸去掉铁锅之后的生命，是普通僵尸的多少倍
  armorShareMax: 0.5,   // 铁锅僵尸最多占一半
  shellMax: 3,          // 铁锅最多有几口（无尽模式里才会出现三口）
  pierceCrit: 1,        // 爆头时额外砸碎的铁锅层数
  overload: 0.04,       // 强化全部拿满后，每次升级链锤伤害提升的比例
  perWave: 4,           // 每波基础僵尸数
  perWaveGrow: 0.65,    // 每多一波多几只
  perWaveLate: 0.36,    // 第 10 波之后每波额外多几只（按「超出第 10 波几波」的平方累加）
  perWaveEndless: 2.4,  // 无尽模式里每再打一波多几只
  spawnGap: 1.95,       // 两只僵尸的间隔（秒），随波次缩短
  minSpawnGap: 0.32,    // 间隔的下限
  // 僵尸从场地外多远处出现。必须小于「飞出场地多远就消散」的 160，否则僵尸一出生就被清掉
  spawnMargin: 110,
  spawnMinDist: 220,    // 出现位置离支点至少多远：太近的僵尸一出生就贴脸，玩家来不及反应
  shotSpeed: 104,       // 僵尸飞行速度
  shotSize: 16,
  shotHp: 9,
  bossHp: 130,
  bossSize: 38,
  bossSpeed: 0.42,       // 僵尸王的飞行速度是普通僵尸的多少倍（匀速，不加速）
  // 第 n 波普通僵尸的生命 = shotHp × waveHpMult(n)，见 swing.js 的 waveHpMult：
  // 线性增长（hpGrow）再乘中后期的平方加压（hpMidWave / hpMidGrow、hpLateWave / hpLateGrow，现在是 0，等于不加压）。
  // 这条曲线决定「一只僵尸要挨几锤才爆」，是这个游戏手感的根：僵尸要脆，一抡一片；难度靠出怪密、跑得快，
  // 不靠把僵尸做肉。中间有一版调成了 0.42 × (1 + 0.025·(n−6)² + 0.032·(n−10)²)，第 15 波的僵尸是第 1 波的 26 倍，
  // 模拟里第 13~15 波一只僵尸从挨第一锤到被打爆要 0.28 秒（这版 0.03 秒），僵尸王每局只打掉 0.9 颗、漏掉 1.6 颗（这版打掉 6.2 颗、漏掉 2.5 颗）。
  // 改这几个数之前先跑 node tools/swingsim.mjs 200 0 spread world mid stick normal：
  // 这版的机器人平均 29.6 波、每局 6.4 分钟、通关率 89%，最初那一版是 19.7 波、5.3 分钟、56%
  hpGrow: 0.30,         // 每多一波，僵尸生命线性增长的比例
  hpMidWave: 6,         // 第 6 波之后开始第一段平方加压
  hpMidGrow: 0,         // 第一段加压的强度：倍率里加上 hpMidGrow × (超出的波数)²
  hpLateWave: 10,       // 第 10 波之后开始第二段平方加压
  hpLateGrow: 0,        // 第二段加压的强度
  relicMax: 9,
  choices: 4,           // 每次升级列几项强化（从没拿满的里面随机抽）
  twinLevel: 8,         // 从这一级开始，升级列表里会出现「双锤」，直到被拿走
  chain2Len: 70,        // 第二个锤头的链长
  twinDamage: 0.7,      // 第二个锤头的伤害是第一个的多少倍
  twinHand: 0.6,        // 手指拖拽力作用在第二个锤头上的比例
  // ---- 场地与镜头 ----
  // 对局的场地是一个比屏幕大的不规则椭圆（世界）。镜头是带死区的跟随镜头：脑子在屏幕中间一小块区域里活动时镜头完全不动，
  // 走出这块区域镜头才滑过去把它带回来。没有传 world 的对局（主页的展示对局、只传 field 的测试）场地就是那个矩形，镜头不动。
  worldW: 430,           // 场地半宽（屏幕宽 390 时约 2.2 倍）
  worldH: 700,           // 场地半高
  worldWob2: 0.05,       // 边界的两瓣起伏
  worldWob3: 0.035,      // 边界的三瓣起伏
  camZoom: 0.88,         // 镜头拉远：视野是屏幕的 1/0.88 ≈ 1.14 倍，场上看得更全，镜头移动在屏幕上也没那么晃
  camK: 0.56,            // 镜头跟着脑子的比例：镜头滑到脑子位置的这个比例处（输入换算也用它，见 stickGain）
  camDeadX: 110,         // 镜头死区的一半宽度（屏幕像素）：脑子在这个范围里动，镜头不动
  camDeadY: 85,          // 镜头死区的一半高度
  camLag: 0.45,          // 镜头真要移动时的时间常数（秒）：滑过去，不瞬移
  camMargin: 72,         // 硬约束：不管镜头怎么动，脑子离屏幕边缘至少这么远（屏幕像素）
  shakeScale: 0.3,       // 震屏幅度系数：以前的幅度是按 1 调的，太晃
  farLimit: 1200,        // 僵尸离脑子这么远就消散（世界比屏幕大，旧的「飞出场地 160」会把刚出生的僵尸清掉）
  pivotSpring: 640,     // 支点追手指的弹簧强度
  pivotDamp: 0.80,      // 支点的阻尼（每帧保留的速度比例）
  pivotMaxSpeed: 960,   // 支点追手指的最高速度：手指甩得比它快，链锤才会被甩出去
  handPower: 10.8,      // 手指拖拽力直接作用在链锤上的强度
  // 规则层每一步走多久（秒）。抡锤的手感是按「一步 1/60 秒」调出来的：链子每一步才把锤头拉回链长一次，
  // 步长一变，同样一圈里拉的次数就变了，锤子就不是同一把锤子。
  // 实测同样的画圈：显示帧率掉到 30 时锤速只剩四成、机器人第 2 波就败（60 帧能到 30 波），20 帧第 1 波都过不去；
  // 帧率高于 60 也不对——180 帧时锤子多半拖着跟在脑子后面、不绕整圈，三局里两局第 9~10 波就败（90 / 120 / 144 帧的手机正是这种情况）。
  // 手指采样稀到 20 帧、规则层仍按 60 帧走，则完全没有影响。
  // 所以对局场景按固定步长推进（见 scenes/swing.js 的 update），帧率低了拆成几步，帧率高了重复画面，规则层始终是这个步长
  step: 1 / 60,
  // ---- 摇杆操作 ----
  stickRadius: 60,      // 摇杆推到头的距离（屏幕像素，按 375 宽的手机换算）
  stickWalk: 280,       // 推满时脑子的行走速度（世界像素/秒，按 375 宽换算）
  stickDead: 0.15,      // 推杆没有超过这个比例（0~1）时不行走，只是原地抡锤
  stickDrift: 34,       // 推杆朝向的平均值超过这个百分比（0~100）才算在往一边走
  // 推杆推到头的偏移换算成脑子在世界里的位移（再乘一个手感系数）。镜头有死区，正常抡锤时镜头不动，
  // 所以屏幕上脑子扫过的幅度约等于推杆幅度 × stickGain × camZoom（约 1.23 倍）；走远了镜头再按比例跟。
  // 1.4 是折中：锤子能抡起来，脑子又不会比手指快太多
  stickGain: 1.4,
  chainBounce: 0.35,    // 链子绷直时保留的弹性
  guardRadius: 30,      // 脑子周围的保护圈：僵尸闯进来就算被击中
  openGrace: 4,          // 开局保护（秒）：这段时间僵尸碰到脑子不扣生命
  hitShield: 1.2,        // 被击中后的无敌时间（秒）
  hitGap: 0.05,          // 同一只僵尸两次砸碎铁锅之间的最短间隔（秒）
  shotTurn: 1.6,         // 僵尸转向脑子的速度（弧度/秒）
  shotAccel: 0.12,       // 僵尸越走越快的加速度（每秒）
  shotLifetime: 9,        // 僵尸在场上最多待这么久，之后直线冲向脑子
  // ---- 僵尸种类 ----
  // 钱袋僵尸：每波一只，横穿场地，不伤人；打中就掉一大把金币。场上没有别的僵尸时它会加速离开
  goldWave: 2,           // 从这一波开始出现
  goldSpeed: 62,
  goldSize: 15,
  goldCoins: 10,         // 基础掉落，再加「波次 / 2」
  goldXp: 3,
  // 寄生僵尸：被打爆后裂成两只小僵尸，小僵尸飞出去再绕回来
  splitWave: 4,          // 从这一波开始出现
  splitShare: 0.08,      // 第 4 波时占这一波僵尸的比例，每波 +0.02
  splitShareMax: 0.18,
  splitHp: 1.4,          // 寄生僵尸的生命是普通僵尸的多少倍
  splitCount: 2,         // 裂成几只小僵尸
  shardHp: 0.35,         // 小僵尸生命是普通僵尸的多少倍
  shardSpeed: 1.5,       // 小僵尸飞出去的速度是普通僵尸的多少倍
  freshTime: 0.35,       // 小僵尸刚裂出来的这段时间里不会被链锤打中、不会被爆炸波及、也不会伤人
  // 狂奔僵尸：靠近脑子后停下来瞄准，然后沿直线冲过去；方向在冲出去的那一刻定死，可以躲
  dashWave: 6,
  dashShare: 0.06,       // 第 6 波时占这一波僵尸的比例，每波 +0.02
  dashShareMax: 0.16,
  dashHp: 0.7,
  dashRange: 170,        // 离脑子多近时开始蓄力
  dashWindup: 0.55,      // 蓄力（瞄准）多久
  dashTime: 0.8,         // 冲刺多久
  dashSpeed: 5.8,        // 冲刺速度是普通僵尸的多少倍
  dashCooldown: 3,       // 两次冲刺之间至少隔多久
  // 僵尸王：每过几秒在身边放出几只小僵尸
  bossSummonGap: 5,
  bossMinions: 4,
  bossMinionMax: 10,     // 场上同时最多有几只小僵尸
  minionHp: 0.6,
  // ---- 暴走 ----
  // 连击攒满暴走槽后进入暴走：锤头变大、伤害更高、爆炸更远、慢速也能打爆僵尸
  chargeKill: 1,         // 每打爆一只僵尸攒多少
  chargeCombo: 0.04,     // 连击每高 1 点额外攒多少（最多按 25 连击算）
  overdriveTime: 6,
  overdriveAtk: 1.5,
  overdriveSize: 1.25,
  overdriveChain: 1.4,
  // ---- 全垒打（僵尸王强化） ----
  novaCombo: 25,         // 每多少连击触发一次
  novaDamage: 1.5,       // 冲击波伤害是连锁伤害的多少倍
  // ---- 甩鞭暴击 & 击飞保龄球 ----
  whipMinSpeed: 1050,   // 触发甩鞭蓄势所需的最低锤速
  whipWindow: 0.52,     // 甩鞭蓄势持续时间（秒）
  whipCd: 0.58,         // 甩鞭蓄势冷却
  whipMult: 1.55,        // 甩鞭命中伤害倍率
  knockBase: 340,        // 非致死命中的基础击飞速度
  knockMax: 700,         // 击飞速度上限
  knockDecay: 2.8,       // 击飞滑行阻力
  knockMinHit: 180,      // 高于这个速度才会撞伤其他僵尸
  knockCd: 0.5,          // 同一只僵尸两次被锤子击飞之间的最短间隔（秒）。0 表示每一下非致死命中都击飞。
                         // 记在僵尸的 pushCd 上；保龄球撞击另有自己的受击冷却 knockCd，两者互不相干
  bowlingMult: 0.9,      // 保龄球撞击伤害倍率（× 链锤基础伤害）
  wallSlamMult: 1.35,    // 撞墙伤害倍率（× 链锤基础伤害）
  // ---- 炸弹僵尸（第 4 波起，打飞后变身流动炸弹） ----
  bomberWave: 4,
  bomberShare: 0.07,
  bomberShareMax: 0.13,
  bomberHp: 1.8,
  bomberFuse: 0.68,
  bomberRadius: 145,
  bomberDmg: 4.0,
  // ---- 酸液僵尸（第 7 波起，远程吐酸液，可用链锤抽飞反杀） ----
  spitterWave: 7,
  spitterShare: 0.07,
  spitterShareMax: 0.14,
  spitterHp: 1.0,
  spitterRange: 270,
  spitterWindup: 0.8,
  spitterCd: 2.8,
  acidSpeed: 265,
  acidSize: 10,
  acidDeflectSpeed: 560,
  acidDeflectDmg: 2.8,
  // ---- 场地交互：炸药桶 & 道具 & 磁吸金币 ----
  barrelMax: 1,
  barrelGap: 24,
  barrelRadius: 145,
  barrelDmg: 4.2,
  barrelSize: 20,
  pickupLife: 11,
  magnetTime: 6.0,
  coinMagnetR: 120,
  coinAutoTime: 3.8,
  coinDrag: 3.2,
  // ---- 升级刷新 & 回血 ----
  rerolls: 2,
  adRerolls: 2,          // 每局升级界面看广告额外刷新次数上限
  leechGoal: 160,
  goldWaveKills: 15,
  // ---- 新僵尸：盾牌 / 巫医 / 跳跳 / 幽灵 & 精英 & 战神震波 ----
  shielderWave: 5,
  shielderHp: 1.45,
  healerWave: 6,
  healerHp: 1.15,
  healerGap: 2.6,
  healerRadius: 160,
  jumperWave: 8,
  jumperHp: 0.95,
  jumperRange: 230,
  jumperWindup: 0.48,
  jumperTime: 0.52,
  jumperCooldown: 3.6,
  ghostWave: 9,
  ghostHp: 0.9,
  ghostPeriod: 3.8,
  ghostPhaseDur: 1.1,
  eliteHpMult: 5.5,
  godPulseGap: 10,
};
