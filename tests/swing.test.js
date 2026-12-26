// 《向僵尸抡锤》规则层的测试：支点与链条、惯性甩动、扫中打爆、连锁、连击、波次与复活。

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Swing, xpNeed, waveHpMult } from '../src/game/swing.js';
import { SWING, SWING_RELICS, SWING_BOSS_RELICS, SYNERGIES, synergyHint } from '../src/game/data.js';

const FIELD = { left: 14, right: 361, top: 70, bottom: 640 };

function make(seed) {
  const g = new Swing({ seed: seed || 1, field: FIELD });
  g.events.length = 0;
  return g;
}

// 推进 n 帧，并把事件按类型收集起来
function run(g, frames, each) {
  const seen = [];
  for (let i = 0; i < frames; i++) {
    if (each) each(g, i);
    g.update(1 / 60);
    for (const e of g.events) seen.push(e);
    g.events.length = 0;
  }
  return seen;
}

// 把一只僵尸放到链锤前方，静止不动
function putShot(g, x, y, hp) {
  g.shots.push({ id: 999 + g.shots.length, x, y, vx: 0, vy: 0, hp: hp || 10, maxHp: hp || 10, r: SWING.shotSize, boss: false, dead: false, hue: 40, hitFlash: 0 });
  return g.shots[g.shots.length - 1];
}

test('链锤被链子拴在支点上，甩不出去', () => {
  const g = make();
  // 把链锤用力向右甩
  g.core.vx = 2000;
  run(g, 90);
  const d = Math.hypot(g.core.x - g.pivot.x, g.core.y - g.pivot.y);
  assert.ok(d <= g.chainLen + 1, '星核离支点的距离不应超过链长，实际 ' + d.toFixed(1) + ' / ' + g.chainLen);
});

test('手指是支点：支点跟着手指走，链锤被链子拖着走', () => {
  const g = make();
  const x0 = g.core.x;
  // 把支点猛地拖到左边：链子绷直后会把链锤拽过去
  g.setPivot(FIELD.left + 10, g.pivot.y);
  run(g, 120);
  assert.ok(g.core.x < x0 - 60, '支点移到左边后，星核应当被拖过去，实际只移动了 ' + (g.core.x - x0).toFixed(1));
});

test('甩得快才算攻击：慢慢挪动链锤不会打爆僵尸', () => {
  const g = make();
  const s = putShot(g, g.core.x, g.core.y);
  g.core.vx = 0; g.core.vy = 0;
  run(g, 30);
  assert.equal(s.dead, false, '星核没有速度时不应打爆弹幕');
  assert.equal(s.hp, 10);
});

test('高速扫过会打爆僵尸，速度越快伤害越高', () => {
  const hit = speed => {
    const g = make(3);
    // 把僵尸放在链锤这一帧扫过的路径上：链锤垂在支点下方，向右甩时贴着底部弧线扫过去
    const startY = g.core.y;
    const s = putShot(g, g.core.x + 10, startY, 100000);
    g.core.vx = speed;
    g.update(1 / 60);
    return 100000 - s.hp;
  };
  const slow = hit(1200), fast = hit(3600);
  assert.ok(slow > 0, '扫中弹幕应当造成伤害');
  assert.ok(fast > slow * 2, '甩得更快应当造成更高伤害，实际 ' + fast.toFixed(1) + ' 对 ' + slow.toFixed(1));
});

test('打爆僵尸会掉金币，金币落到底部就被收走', () => {
  const g = make(4);
  const s = putShot(g, g.core.x + 60, g.core.y, 1);
  g.core.vx = 1500;
  const ev = run(g, 240);
  assert.ok(ev.some(e => e.type === 'kill'), '应当出现击杀事件');
  assert.ok(ev.some(e => e.type === 'boom'), '应当出现爆炸事件');
  assert.ok(g.coinCount > 0, '金币落到底部后应当被收走，实际 ' + g.coinCount);
});

test('连锁：一只僵尸爆炸会炸飞旁边的僵尸', () => {
  const g = make(5);
  const a = putShot(g, g.core.x + 60, g.core.y, 1);
  putShot(g, a.x + 30, a.y, 1);
  putShot(g, a.x + 60, a.y, 1);
  g.core.vx = 1500;
  const kills = run(g, 120).filter(e => e.type === 'kill').length;
  assert.equal(kills, 3, '三颗挨着的弹幕应当全部被连锁引爆，实际 ' + kills);
});

test('连击：短时间内连续引爆会累加，超时后清零', () => {
  const g = make(6);
  g.explode(putShot(g, 100, 100, 1), 0);
  g.explode(putShot(g, 300, 100, 1), 0);
  assert.equal(g.combo, 2);
  assert.equal(g.maxCombo, 2);
  run(g, Math.ceil(SWING.comboWindow * 60) + 5);
  assert.equal(g.combo, 0, '超过连击窗口后应当清零');
  assert.equal(g.maxCombo, 2, '最高连击应当保留');
});

test('漏掉僵尸会扣生命，生命用完就失败', () => {
  const g = make(7);
  g.toSpawn = 0;
  g.lives = 2;
  g.grace = 0;
  putShot(g, g.pivot.x, g.pivot.y, 10);
  run(g, 2);
  assert.equal(g.lives, 1);
  // 等被击中后的无敌时间过去，下一颗才会再次造成伤害
  run(g, Math.ceil(SWING.hitShield * 60) + 2);
  putShot(g, g.pivot.x + 5, g.pivot.y, 10);
  run(g, 2);
  assert.equal(g.lives, 0);
  assert.equal(g.state, 'over');
});

test('复活会恢复生命并清空场上僵尸，只能用一次', () => {
  const g = make(8);
  g.state = 'over'; g.lives = 0;
  putShot(g, 200, 200, 10);
  assert.equal(g.revive(), true);
  assert.equal(g.lives, SWING.lives);
  assert.equal(g.shots.length, 0, '复活后场上不应残留弹幕');
  g.state = 'over';
  assert.equal(g.revive(), false, '同一局不能复活两次');
});

test('升级后列出四项强化供自选，选了之后数值确实变化', () => {
  const g = make(9);
  g.pending = 1;
  g.state = 'levelup';
  g.choices = g.rollChoices();
  assert.equal(g.choices.length, SWING.choices, '每次应当列出四项强化');
  assert.equal(new Set(g.choices.map(c => c.id)).size, SWING.choices, '列出的强化不应当重复');
  for (const c of g.choices) assert.ok(SWING_RELICS.some(r => r.id === c.id), '列出的应当都是强化：' + c.id);
  // 连抽很多批：每一批都是四项、互不重复，而且八种强化都会轮到
  const seen = new Set();
  for (let i = 0; i < 60; i++) {
    const list = g.rollChoices();
    assert.equal(list.length, SWING.choices);
    assert.equal(new Set(list.map(c => c.id)).size, SWING.choices);
    for (const c of list) seen.add(c.id);
  }
  assert.equal(seen.size, SWING_RELICS.length, '每一项强化都应当有机会出现');
  // 拿满的强化不再出现；全部拿满时一项都不列
  g.relics.wind = 99;
  for (let i = 0; i < 30; i++) assert.ok(!g.rollChoices().some(c => c.id === 'wind'), '拿满的强化不应当再出现');
  for (const r of SWING_RELICS) g.relics[r.id] = r.max;
  assert.equal(g.rollChoices().length, 0, '全部拿满时不列任何强化');
  g.relics.wind = 0;
  const before = g.handBoost;
  g.choices = [{ id: 'wind', rarity: 'common' }];
  assert.equal(g.pickRelic('wind'), true);
  assert.ok(g.handBoost > before, '选了疾风之后手指的发力应当更强');
  assert.equal(g.pickRelic('wind'), false, '同一轮不能重复选');
});

test('双锤：到等级才出现，只能拿一次，拿到后有两个锤头', () => {
  const g = make(31);
  assert.equal(g.twinOffered(), false, '一级时不该出现');
  assert.equal(g.rollChoices().some(c => c.id === 'twin'), false);
  assert.equal(g.core2, null);
  g.level = SWING.twinLevel;
  const list = g.rollChoices();
  assert.equal(list.length, SWING.choices, '双锤占四项里的一格');
  assert.equal(list[list.length - 1].id, 'twin', '双锤排在最后');
  assert.equal(new Set(list.map(c => c.id)).size, list.length, '不应当重复');
  g.pending = 1;
  g.state = 'levelup';
  g.choices = list;
  assert.equal(g.pickRelic('twin'), true);
  assert.equal(g.twin, true);
  assert.ok(g.core2, '应当有第二个锤头');
  assert.ok(g.events.some(e => e.type === 'twin'), '应当发出拿到双锤的事件');
  assert.equal(g.twinOffered(), false, '拿过之后不再出现');
  for (let i = 0; i < 20; i++) assert.equal(g.rollChoices().some(c => c.id === 'twin'), false);
});

test('双锤：第二个锤头拴在第一个锤头后面，甩起来不会脱链、不会飞出场地', () => {
  const g = make(32);
  g.addTwin();
  let maxGap = 0, frames = 0;
  for (let i = 0; i < 900; i++) {
    g.setPivot(187 + Math.cos(i * 0.34) * 54, 400 + Math.sin(i * 0.34) * 54);
    g.update(1 / 60);
    if (g.state !== 'aim') { g.pickRelic(g.choices[0].id); continue; }
    frames++;
    const h = g.core2;
    assert.ok(Number.isFinite(h.x) && Number.isFinite(h.y) && Number.isFinite(g.core2Speed), '第二个锤头的位置和速度不能是 NaN');
    assert.ok(h.x >= FIELD.left && h.x <= FIELD.right && h.y >= FIELD.top && h.y <= FIELD.bottom, '第二个锤头不应当飞出场地');
    maxGap = Math.max(maxGap, Math.hypot(h.x - g.core.x, h.y - g.core.y));
  }
  assert.ok(frames > 300, '应当真的抡了几百帧，实际 ' + frames);
  assert.ok(maxGap <= g.chain2Len + 1e-6, '两节链子不会拉断，实际最长 ' + maxGap.toFixed(2));
  assert.ok(g.core2Speed > 0, '第二个锤头应当在动');
});

test('双锤：第二个锤头也能打爆僵尸', () => {
  const g = make(33);
  g.addTwin();
  g.toSpawn = 0;
  const s = putShot(g, g.core2.x + 10, g.core2.y, 1);
  g.core2.vx = 1500;
  g.update(1 / 60);
  assert.equal(s.dead, true, '第二个锤头应当能把僵尸打爆');
  assert.ok(g.events.some(e => e.type === 'boom'), '应当有爆炸事件');
  assert.ok(g.stats.bounces >= 1);
});

test('僵尸王强化会生效，叠层时效果递减', () => {
  const g = make(10);
  const atk = g.atk, len = g.chainLen, size = g.coreSize;
  g.bossRelics.push('boss_power');
  const one = g.atk;
  assert.ok(one > atk, '力量觉醒应当提高伤害');
  g.bossRelics.push('boss_power');
  const two = g.atk;
  assert.ok(two > one, '第二层仍然应当提高伤害');
  assert.ok(two - one < one - atk, '第二层的提升应当比第一层小');
  // 巨型锤头只放大锤头，不改链长：链子变长对匀速画圈的打法是陷阱
  g.bossRelics.push('boss_reach');
  assert.ok(g.coreSize > size);
  assert.equal(g.chainLen, len);
});

test('波次越高僵尸越硬', () => {
  let last = 0;
  for (let w = 1; w <= 15; w++) {
    assert.ok(waveHpMult(w) > last, '第 ' + w + ' 波的弹幕应当比上一波硬');
    last = waveHpMult(w);
  }
});

test('配置完整：强化与僵尸王强化都有名称和说明', () => {
  assert.ok(SWING_RELICS.length >= 7);
  assert.ok(SWING_BOSS_RELICS.length >= 2);
  for (const r of SWING_RELICS.concat(SWING_BOSS_RELICS)) assert.ok(r.id && r.name && r.desc, r.id + ' 缺少名称或说明');
});

test('同一个种子产生完全相同的一局', () => {
  const play = seed => {
    const g = new Swing({ seed, field: FIELD });
    for (let i = 0; i < 600; i++) {
      // 画圈甩动
      g.setPivot(187 + Math.cos(i * 0.12) * 90, 400 + Math.sin(i * 0.12) * 90);
      if (g.state === 'levelup') g.pickRelic(g.choices[0].id);
      else if (g.state === 'bossChoice') g.pickBossRelic(g.choices[0]);
      g.update(1 / 60);
    }
    return [g.wave, g.stats.kills.toFixed(3), g.coinCount.toFixed(3), g.maxCombo, g.lives].join('|');
  };
  assert.equal(play(77), play(77));
});

test('开局保护：头几秒僵尸碰到支点不扣生命', () => {
  const g = make(11);
  g.toSpawn = 0;
  putShot(g, g.pivot.x, g.pivot.y, 10);
  run(g, 2);
  assert.equal(g.lives, SWING.lives, '开局保护期内被弹幕碰到不应当扣生命');
});

test('被击中后短暂无敌：连续两只僵尸同时闯进来只扣一次', () => {
  const g = make(12);
  g.toSpawn = 0;
  g.grace = 0;
  putShot(g, g.pivot.x, g.pivot.y, 10);
  putShot(g, g.pivot.x + 4, g.pivot.y, 10);
  run(g, 2);
  assert.equal(g.lives, SWING.lives - 1, '同时闯进来的两颗弹幕应当只扣 1 点生命，实际剩余 ' + g.lives);
});

test('僵尸一定会追上支点：把支点挪开也不会有僵尸永远留在场上', () => {
  const g = make(13);
  g.toSpawn = 0;
  g.grace = 0;
  g.lives = 99;
  // 放一圈静止的僵尸，然后把支点挪到角落
  const mine = [];
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2;
    mine.push(putShot(g, g.pivot.x + Math.cos(a) * 200, g.pivot.y + Math.sin(a) * 200, 10));
  }
  g.setPivot(FIELD.left + 10, FIELD.top + 10);
  // 只关掉后续生成，单独验证这 8 颗的去向
  g.spawnShot = () => {};
  run(g, 60 * 12);
  const left = mine.filter(x => !x.dead).length;
  assert.equal(left, 0, '12 秒后放进去的 8 颗弹幕应当全部被清掉，实际剩余 ' + left);
});

test('强化有稀有度：稀有度越高，一次选择抵的等级越多', () => {
  const g = make(14);
  let best = 0;
  const kinds = new Set();
  for (let i = 0; i < 200; i++) {
    const cs = g.rollChoices();
    for (const c of cs) {
      kinds.add(c.rarity);
      g.relics = {}; g.state = 'levelup'; g.pending = 1; g.choices = [c];
      g.pickRelic(c.id);
      best = Math.max(best, g.lv(c.id));
    }
  }
  assert.ok(kinds.size >= 3, '多次抽取应当出现多种稀有度，实际 ' + [...kinds].join(','));
  assert.ok(best >= 2, '高稀有度应当一次抵多级，实际最多 ' + best);
});

test('强化全部拿满后，升级折算成金币，不会卡在没有选项的三选一', () => {
  const g = make(15);
  for (const r of SWING_RELICS) g.relics[r.id] = r.max;
  g.pending = 1;
  g.state = 'aim';
  g.toSpawn = 0;
  g.wave = 3;
  g.events.length = 0;
  const coins = g.coinCount;
  g.endWave();
  assert.notEqual(g.state, 'levelup', '不应停在空的三选一');
  assert.equal(g.pending, 0);
  assert.ok(g.coinCount > coins, '应当折算成金币');
  assert.ok(g.events.some(e => e.type === 'relicFull'));
});

test('升级会在击杀时立刻弹出，选择期间战场暂停', () => {
  const g = make(21);
  g.toSpawn = 0;
  g.grace = 0;
  const s = putShot(g, g.core.x + 10, g.core.y, 1);
  g.core.vx = 1500;
  // 击杀前把经验推到只差 1 点
  g.xp = xpNeed(g.level) - 1;
  g.update(1 / 60);
  assert.equal(s.dead, true, '弹幕应当被打爆');
  assert.equal(g.state, 'levelup', '经验一满就应当弹出升级界面，实际状态 ' + g.state);
  assert.equal(g.choices.length, SWING.choices);
  const t0 = g.time;
  const lives = g.lives;
  g.update(1);
  g.update(1);
  assert.equal(g.time, t0, '选择期间时间不应当流逝');
  assert.equal(g.lives, lives, '选择期间不会受到伤害');
  assert.equal(g.pickRelic('nope'), false, '不能选列表里没有的强化');
  const id = g.choices[0].id;
  assert.equal(g.pickRelic(id), true);
  assert.equal(g.state, 'aim', '选完之后回到战斗');
  assert.equal(g.pickRelic(id), false, '同一轮不能重复选');
  g.update(1 / 60);
  assert.ok(g.time > t0, '选完后战场恢复');
});

test('自选强化：想加什么就加什么，稀有度决定一次加几级', () => {
  const g = make(22);
  g.pending = 1;
  g.state = 'levelup';
  g.choices = [{ id: 'sharp', rarity: 'legendary' }, { id: 'wind', rarity: 'common' }];
  const atk = g.atk;
  assert.equal(g.pickRelic('sharp'), true);
  assert.equal(g.lv('sharp'), 6, '传奇稀有度一次抵 6 级');
  assert.ok(g.atk > atk * 1.8, '伤害应当明显提高');
  assert.equal(g.lv('wind'), 0, '没选的强化不受影响');
});

test('铁锅僵尸：必须砸碎全部铁锅才能伤到本体', () => {
  const g = make(23);
  g.rng.next = () => 0.99;            // 不出暴击
  const s = putShot(g, g.core.x + 10, g.core.y, 10);
  s.shell = 3;
  g.core.vx = 2400;
  // 第一次撞击：碎一层壳，本体不掉血
  g.update(1 / 60);
  assert.equal(s.shell, 2, '一次撞击只碎一层壳');
  assert.equal(s.hp, 10, '还有甲壳时本体不掉血');
  assert.equal(s.dead, false);
  // 等击壳间隔过去，再撞两次
  for (let i = 0; i < 10; i++) g.update(1 / 60);
  g.core.x = s.x - 10; g.core.y = s.y; g.core.vx = 2400; g.core.vy = 0;
  g.update(1 / 60);
  assert.equal(s.shell, 1);
  for (let i = 0; i < 10; i++) g.update(1 / 60);
  g.core.x = s.x - 10; g.core.y = s.y; g.core.vx = 2400; g.core.vy = 0;
  g.update(1 / 60);
  assert.equal(s.shell, 0, '三次撞击碎完三层壳');
  // 壳碎完了，下一次撞击才伤到本体
  for (let i = 0; i < 10; i++) g.update(1 / 60);
  g.core.x = s.x - 10; g.core.y = s.y; g.core.vx = 2400; g.core.vy = 0;
  g.update(1 / 60);
  assert.ok(s.hp < 10 || s.dead, '甲壳碎完后本体应当受伤');
});

test('砸锅：每次撞击多砸碎几口铁锅，暴击也多砸碎一层', () => {
  const g = make(24);
  g.relics.break = 2;
  g.rng.next = () => 0.99;
  const s = putShot(g, g.core.x + 10, g.core.y, 10);
  s.shell = 5;
  g.core.vx = 2400;
  g.update(1 / 60);
  assert.equal(s.shell, 2, '破甲 2 级时一次撞击碎 3 层');
  assert.equal(g.stats.shells, 3);
});

test('爆炸会震掉相邻铁锅僵尸的全部铁锅，但打不到本体', () => {
  const g = make(25);
  const a = putShot(g, g.core.x + 60, g.core.y, 1);
  const b = putShot(g, a.x + 30, a.y, 5);
  b.shell = 2;
  g.core.vx = 1500;
  run(g, 3);
  assert.equal(a.dead, true, '没有甲壳的弹幕被打爆');
  assert.equal(b.dead, false, '有甲壳的弹幕不会被连锁直接引爆');
  assert.equal(b.shell, 0, '爆炸震掉全部甲壳');
  assert.equal(b.hp, 5, '爆炸打不到甲壳弹幕的本体');
});

test('第 3 波起会出现铁锅僵尸，通关前都是一层', () => {
  let armored = 0, total = 0, maxShell = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const g = new Swing({ seed, field: FIELD });
    for (let w = 1; w <= 15; w++) {
      if (w > 1) g.startWave(w);
      g.toSpawn = Math.min(g.toSpawn, 40);
      while (g.toSpawn > 0) { g.toSpawn--; g.spawnShot(); }
    }
    for (const s of g.shots) { total++; if (s.maxShell > 0) { armored++; maxShell = Math.max(maxShell, s.maxShell); } }
  }
  assert.ok(armored > 0, '第 3 波之后应当出现甲壳弹幕');
  assert.ok(armored / total > 0.15 && armored / total < 0.5, '甲壳弹幕占比应当适中，实际 ' + (armored / total * 100).toFixed(0) + '%');
  assert.equal(maxShell, 1, '通关前的甲壳应当只有一层：两层壳会让匀速画圈的打法直接停住');
});
test('铁锅层数：通关前一层，无尽模式里每 5 波加一层，最多三层', () => {
  const shells = w => { const g = make(5); g.wave = w; g.armorBudget = 1; g.toSpawn = 3; g.spawnShot('basic'); return g.shots[g.shots.length - 1].shell; };
  assert.equal(shells(2), 0, '第 2 波还没有甲壳');
  assert.equal(shells(3), 1);
  assert.equal(shells(8), 1);
  assert.equal(shells(15), 1, '通关前的最后一波仍是一层');
  assert.equal(shells(16), 2, '进入无尽模式后变成两层');
  assert.equal(shells(20), 2);
  assert.equal(shells(21), 3, '第 21 波起三层');
  assert.equal(shells(40), 3, '最多三层');
});


test('前两波没有铁锅僵尸', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const g = new Swing({ seed, field: FIELD });
    g.startWave(1);
    while (g.toSpawn > 0) { g.toSpawn--; g.spawnShot(); }
    g.startWave(2);
    while (g.toSpawn > 0) { g.toSpawn--; g.spawnShot(); }
    assert.equal(g.shots.filter(s => s.shell > 0).length, 0, '第 1、2 波不应当出现甲壳弹幕');
  }
});

test('无尽模式：撑过第 15 波后继续往下打，难度递增', () => {
  const g = make(26);
  g.wave = SWING.waves;
  g.state = 'aim';
  g.toSpawn = 0;
  g.shots.length = 0;
  g.pending = 0;
  g.bossDown = true;      // 第 15 波的僵尸王已经被打掉
  g.events.length = 0;
  g.endWave();
  assert.equal(g.cleared, true, '撑过第 15 波应当记为已通关');
  assert.ok(g.events.some(e => e.type === 'clear'), '通关时应当发出通关事件');
  // 第 15 波是僵尸王波：先选僵尸王强化
  assert.equal(g.state, 'bossChoice', '通关后仍然先选首领强化');
  assert.equal(g.pickBossRelic(g.choices[0]), true);
  assert.equal(g.state, 'aim');
  assert.equal(g.wave, SWING.waves + 1, '通关后进入下一波，实际第 ' + g.wave + ' 波');
  // 难度逐波递增
  let lastCount = 0, lastGap = 99, lastHp = 0, lastSpeed = 0;
  for (let w = 1; w <= 30; w++) {
    g.startWave(w);
    const count = g.toSpawn;
    assert.ok(count >= lastCount, '第 ' + w + ' 波的弹幕数不应少于上一波');
    assert.ok(g.spawnGap <= lastGap + 1e-9, '第 ' + w + ' 波的间隔不应长于上一波');
    lastCount = count; lastGap = g.spawnGap;
    // 只比较普通僵尸：指定种类，避开铁锅名额与僵尸王生成的时机
    g.wave = w; g.toSpawn = 3; g.armorBudget = 0;
    g.spawnShot('basic');
    const s = g.shots[g.shots.length - 1];
    if (w > 15) {
      assert.ok(s.hp > lastHp, '无尽模式里第 ' + w + ' 波的弹幕应当比上一波硬');
      assert.ok(Math.hypot(s.vx, s.vy) > lastSpeed, '无尽模式里第 ' + w + ' 波的弹幕应当比上一波快');
    }
    lastHp = s.hp; lastSpeed = Math.hypot(s.vx, s.vy);
  }
});

test('无尽模式里强化全部拿满后，升级折算成伤害与金币', () => {
  const g = make(27);
  for (const r of SWING_RELICS) g.relics[r.id] = r.max;
  g.pending = 2;
  g.state = 'aim';
  g.wave = 20;
  const atk = g.atk, coins = g.coinCount;
  g.events.length = 0;
  g.xp = 0;
  g.explode(putShot(g, 100, 100, 1), 0);
  g.explode(putShot(g, 300, 100, 1), 0);
  g.explode(putShot(g, 300, 300, 1), 0);
  g.update(1 / 60);
  assert.equal(g.state, 'aim', '没有可选的强化时不应停在升级界面');
  assert.equal(g.pending, 0);
  assert.equal(g.overloads, 2);
  assert.ok(g.atk > atk, '多出来的升级应当折算成伤害');
  assert.ok(g.coinCount > coins);
});

test('通关之后僵尸王波照样出现，僵尸王强化照样可选', () => {
  const g = make(28);
  g.wave = 20;
  g.state = 'aim';
  g.toSpawn = 0;
  g.shots.length = 0;
  g.cleared = true;
  g.bossDown = true;
  g.endWave();
  assert.equal(g.state, 'bossChoice', '无尽模式里每 5 波仍然有首领强化');
  assert.equal(g.pickBossRelic(g.choices[0]), true);
  assert.equal(g.wave, 21);
  assert.equal(g.state, 'aim');
});

// ---- 僵尸种类 ----

test('钱袋僵尸：第 2 波起每波一只，不伤人，打中掉一大把金币', () => {
  // 第 1 波没有钱袋僵尸
  const first = make(30);
  first.lives = 99;
  const seen1 = [];
  for (let i = 0; i < 60 * 60 && first.wave === 1; i++) {
    first.update(1 / 60);
    for (const e of first.events) seen1.push(e);
    first.events.length = 0;
  }
  assert.ok(first.wave >= 2, '第 1 波应当已经打完');
  assert.equal(seen1.some(e => e.type === 'goldSpawn'), false, '第 1 波不应当出现金库弹');
  // 第 2 波放到一半时出现
  const g = make(30);
  g.startWave(2);
  g.lives = 99;
  let gold = null;
  for (let i = 0; i < 60 * 60 && !gold; i++) { g.update(1 / 60); g.events.length = 0; gold = g.shots.find(s => s.kind === 'gold'); }
  assert.ok(gold, '第 2 波应当出现金库弹');
  // 它飞到支点身上也不扣生命
  g.grace = 0;
  g.toSpawn = 0;
  g.shots = [gold];
  gold.x = g.pivot.x; gold.y = g.pivot.y;
  run(g, 5);
  assert.equal(g.lives, 99, '金库弹碰到支点不应当扣生命');
  assert.equal(gold.dead, false);
  // 打中：掉一大把金币，给 3 点经验
  g.shots = [gold];
  gold.x = g.core.x + 10; gold.y = g.core.y;
  g.core.vx = 2400; g.core.vy = 0;
  const xp = g.xp;
  g.update(1 / 60);
  assert.equal(gold.dead, true, '金库弹应当被打爆');
  assert.ok(g.coins.length >= SWING.goldCoins, '金库弹应当掉一大把金币，实际 ' + g.coins.length);
  assert.equal(g.xp - xp, SWING.goldXp);
});

test('钱袋僵尸：场上没有别的僵尸时会加速离开', () => {
  const g = make(31);
  g.toSpawn = 0;
  g.spawnGold();
  const gold = g.shots[0];
  const x0 = gold.x, y0 = gold.y;
  run(g, 30);
  const fast = Math.hypot(gold.x - x0, gold.y - y0);
  assert.ok(fast > SWING.goldSpeed * 2, '没有别的弹幕时应当加速离开，30 帧只飞了 ' + fast.toFixed(1));
});

test('寄生僵尸：打爆后裂成两只小僵尸，小僵尸不给经验', () => {
  const g = make(32);
  g.toSpawn = 0;
  const s = putShot(g, 100, 100, 1);
  s.kind = 'split';
  g.explode(s, 0);
  const shards = g.shots.filter(x => x.kind === 'shard');
  assert.equal(shards.length, SWING.splitCount, '应当裂成 ' + SWING.splitCount + ' 颗碎片');
  assert.ok(g.events.some(e => e.type === 'split'));
  const xp = g.xp;
  assert.equal(xp, 1, '分裂弹本身给 1 点经验');
  // 碎片刚裂出来时不吃爆炸
  for (const sh of shards) assert.ok(sh.fresh > 0);
  for (const sh of shards) g.explode(sh, 0);
  assert.equal(g.xp, xp, '碎片不应当给经验');
});

test('寄生僵尸：小僵尸刚裂出来的一小段时间里打不到、也伤不了人', () => {
  const g = make(33);
  g.toSpawn = 0;
  g.grace = 0;
  // 保护期内：链锤扫不到它
  const s = putShot(g, g.core.x + 10, g.core.y, 10);
  s.fresh = SWING.freshTime;
  g.core.vx = 2400; g.core.vy = 0;
  g.update(1 / 60);
  assert.equal(s.hp, 10, '保护期内星核不应当打中碎片');
  // 保护期内：它压在支点上也不扣生命
  const g2 = make(33);
  g2.toSpawn = 0;
  g2.grace = 0;
  const t = putShot(g2, g2.pivot.x, g2.pivot.y, 10);
  t.kind = 'shard';
  t.fresh = SWING.freshTime;
  run(g2, 10);
  assert.equal(g2.lives, SWING.lives, '保护期内碎片不应当伤人');
  run(g2, 30);
  assert.equal(g2.lives, SWING.lives - 1, '保护期过后碎片照样会伤人');
});

test('狂奔僵尸：靠近支点后蓄力，再沿直线冲出去，方向定死', () => {
  const g = make(34);
  g.toSpawn = 0;
  g.grace = 0;
  g.lives = 99;
  const s = putShot(g, g.pivot.x + 150, g.pivot.y, 100000);
  s.kind = 'dash'; s.phase = 'approach'; s.dashCd = 0; s.baseSpeed = SWING.shotSpeed; s.born = g.time;
  g.update(1 / 60);
  assert.equal(s.phase, 'windup', '进入蓄力范围后应当停下来蓄力');
  assert.ok(g.events.some(e => e.type === 'dashWarn'));
  const ev = run(g, Math.ceil(SWING.dashWindup * 60) + 1);
  assert.equal(s.phase, 'dash', '蓄力结束后应当冲出去');
  assert.ok(ev.some(e => e.type === 'dash'));
  const sp = Math.hypot(s.vx, s.vy);
  assert.ok(Math.abs(sp - SWING.shotSpeed * SWING.dashSpeed) < 30, '冲刺速度应当是基准速度的 ' + SWING.dashSpeed + ' 倍，实际 ' + sp.toFixed(0));
  // 冲刺途中把支点挪到另一边：方向不变
  const a0 = Math.atan2(s.vy, s.vx);
  g.target.x = FIELD.left + 5; g.target.y = FIELD.top + 5;
  run(g, 10);
  const a1 = Math.atan2(s.vy, s.vx);
  assert.ok(Math.abs(a1 - a0) < 1e-6, '冲刺途中不应当转向');
  // 冲完之后回到普通追踪，速度降回来
  run(g, Math.ceil(SWING.dashTime * 60));
  assert.equal(s.phase, 'approach');
  assert.ok(Math.hypot(s.vx, s.vy) < sp * 0.5, '冲完后速度应当降回正常水平');
});

test('僵尸王：每过几秒在身边放出小僵尸，场上数量有上限', () => {
  const g = make(35);
  g.wave = 5;
  g.toSpawn = 0;
  g.spawnShot();
  const boss = g.shots[g.shots.length - 1];
  assert.equal(boss.boss, true, '第 5 波的最后一只应当是首领');
  g.toSpawn = 0;
  g.lives = 99;
  g.grace = 0;
  // 僵尸王飞得慢：基准速度是普通僵尸的 bossSpeed 倍
  const basic = make(35);
  basic.wave = 5; basic.toSpawn = 10; basic.armorBudget = 0;
  basic.spawnShot('basic');
  assert.ok(Math.hypot(boss.vx, boss.vy) < Math.hypot(basic.shots[0].vx, basic.shots[0].vy) * 0.7, '首领应当比普通弹幕飞得慢');
  const ev = run(g, Math.ceil(SWING.bossSummonGap * 0.7 * 60) + 3);
  assert.ok(ev.some(e => e.type === 'summon'), '首领应当召唤小弹幕');
  assert.ok(g.shots.some(s => s.minion), '场上应当有小弹幕');
  // 反复召唤：场上小僵尸不超过上限
  for (let i = 0; i < 20; i++) g.summonMinions(boss);
  assert.ok(g.shots.filter(s => s.minion).length <= SWING.bossMinionMax, '小弹幕数量不应当超过上限');
});

// ---- 暴走 ----

test('暴走：连击攒满后进入，伤害、体型、范围都变大，慢速也能打爆', () => {
  const g = make(36);
  g.toSpawn = 0;
  g.charge = 99.5;
  const atk = g.atk, size = g.coreSize, blast = g.blastRadius;
  g.explode(putShot(g, 100, 100, 1), 0);
  assert.ok(g.overdrive > 0, '超载槽攒满后应当进入超载');
  assert.ok(g.events.some(e => e.type === 'overdrive'));
  assert.ok(g.atk > atk * 1.4 && g.coreSize > size * 1.2 && g.blastRadius > blast * 1.3);
  assert.equal(g.charge, 0, '进入超载后超载槽清零');
  // 慢速也能打：平时要 600 以上的速度，暴走时只要一半
  assert.ok(g.hitSpeed < SWING.minHitSpeed);
  const s = putShot(g, g.core.x + 10, g.core.y, 100000);
  g.core.vx = SWING.minHitSpeed * 0.7; g.core.vy = 0;
  g.update(1 / 60);
  assert.ok(s.hp < 100000, '超载时慢速扫过也应当造成伤害');
  // 结束
  g.shots.length = 0;
  const ev = run(g, Math.ceil(SWING.overdriveTime * 60) + 3);
  assert.equal(g.overdrive, 0);
  assert.ok(ev.some(e => e.type === 'overdriveEnd'));
  assert.equal(g.hitSpeed, SWING.minHitSpeed);
});

// ---- 僵尸王强化 ----

test('僵尸王强化：打掉僵尸王才有，从还没拿满的里面抽两项，全部拿满后不再打断', () => {
  const g = make(37);
  g.wave = 5; g.state = 'aim'; g.toSpawn = 0; g.shots.length = 0;
  g.endWave();
  assert.equal(g.state, 'aim', '首领没有被打掉时不应当弹出二选一');
  assert.ok(g.events.some(e => e.type === 'bossEscaped'));
  assert.equal(g.wave, 6);
  // 打掉了僵尸王
  g.wave = 10; g.state = 'aim'; g.toSpawn = 0; g.shots.length = 0; g.bossDown = true;
  g.endWave();
  assert.equal(g.state, 'bossChoice');
  assert.equal(g.choices.length, 2);
  for (const id of g.choices) {
    const def = SWING_BOSS_RELICS.find(r => r.id === id);
    assert.ok(def, '选项必须是首领强化表里的：' + id);
    assert.equal(g.bossCount(id), 0);
  }
  assert.notEqual(g.choices[0], g.choices[1], '两项不应当重复');
  // 全部拿满
  for (const r of SWING_BOSS_RELICS) for (let i = 0; i < (r.max || 1); i++) g.bossRelics.push(r.id);
  g.wave = 15; g.state = 'aim'; g.toSpawn = 0; g.shots.length = 0; g.pending = 0; g.bossDown = true;
  g.endWave();
  assert.equal(g.state, 'aim', '全部拿满后不应当再弹出空的二选一');
  assert.equal(g.wave, 16);
});

test('续命：生命上限 +1 并立刻回满', () => {
  const g = make(38);
  g.wave = 5; g.state = 'bossChoice'; g.choices = ['boss_vital'];
  g.lives = 1;
  assert.equal(g.pickBossRelic('boss_vital'), true);
  assert.equal(g.maxLives, SWING.lives + 1);
  assert.equal(g.lives, SWING.lives + 1);
});

test('全垒打：每 25 连击一次，震碎全场铁锅并重创所有僵尸', () => {
  const g = make(39);
  g.bossRelics.push('boss_nova');
  g.toSpawn = 0;
  g.combo = SWING.novaCombo - 1;
  const a = putShot(g, 300, 300, 100000);
  const b = putShot(g, 300, 320, 100000);
  b.shell = 2; b.maxShell = 2;
  g.explode(putShot(g, 100, 100, 1), 0);
  assert.ok(g.events.some(e => e.type === 'nova'), '第 25 连击应当触发星爆');
  assert.ok(a.hp < 100000, '星爆应当伤到远处的弹幕');
  assert.equal(b.shell, 0, '星爆应当震碎甲壳');
  assert.equal(b.hp, 100000, '甲壳碎掉的那一下不伤本体');
});

// ---- 每日词条 ----

test('每日词条：生命、链长、体型、僵尸速度、僵尸生命、僵尸数量都能改', () => {
  const base = new Swing({ seed: 1, field: FIELD });
  const g = new Swing({ seed: 1, field: FIELD, mods: { life: -1, reach: 1.5, size: 1.2, shotSpeed: 0.3, shotHp: 1, count: 1.5 } });
  assert.equal(g.lives, SWING.lives - 1);
  assert.equal(g.maxLives, SWING.lives - 1);
  assert.ok(Math.abs(g.chainLen - SWING.chainLen * 1.5) < 1e-9);
  assert.ok(Math.abs(g.coreSize - SWING.coreSize * 1.2) < 1e-9);
  assert.ok(g.toSpawn > base.toSpawn, '弹幕数量应当变多');
  g.wave = 3; g.toSpawn = 10; g.armorBudget = 0;
  base.wave = 3; base.toSpawn = 10; base.armorBudget = 0;
  g.spawnShot('basic');
  base.spawnShot('basic');
  const a = g.shots[g.shots.length - 1], b = base.shots[base.shots.length - 1];
  assert.ok(Math.abs(Math.hypot(a.vx, a.vy) / Math.hypot(b.vx, b.vy) - 1.3) < 1e-6, '弹幕速度应当是 1.3 倍');
  assert.ok(Math.abs(a.hp / b.hp - 2) < 1e-6, '弹幕生命应当是 2 倍');
  // 生命最多减到 1
  const poor = new Swing({ seed: 1, field: FIELD, mods: { life: -9 } });
  assert.equal(poor.lives, 1);
});

// ---- 世界场地与镜头 ----
// 对局用的场地：比屏幕大的不规则椭圆，中心在世界原点；field 只说明屏幕有多大
const SCREEN = { left: 0, right: 390, top: 0, bottom: 844 };

function makeWorld(seed) {
  const g = new Swing({ seed: seed || 1, field: SCREEN, world: { seed: seed || 1 } });
  g.events.length = 0;
  // 不放僵尸：物理与镜头测试里不需要它们
  g.toSpawn = 1; g.spawnTimer = 1e9; g.goldAt = -1;
  return g;
}

test('世界场地：比屏幕大，边界有起伏，脑子和锤头都出不去', () => {
  const g = makeWorld(41);
  assert.ok(g.world, '应当有世界场地');
  assert.ok(g.worldR(0) > 195 && g.worldR(Math.PI) > 195, '左右边界应当在屏幕外');
  assert.ok(g.worldR(Math.PI / 2) > 422 && g.worldR(-Math.PI / 2) > 422, '上下边界应当在屏幕外');
  const radii = [];
  for (let i = 0; i < 36; i++) radii.push(g.worldR(i / 36 * Math.PI * 2));
  assert.ok(Math.max(...radii) - Math.min(...radii) > 100, '边界不应当是规整的圆或方框');
  // 手指一直往右边推：脑子停在边界内侧
  for (let i = 0; i < 400; i++) { g.setPointer(390, 422); g.update(1 / 60); }
  const p = g.pivot;
  assert.ok(Math.hypot(p.x, p.y) <= g.worldR(Math.atan2(p.y, p.x)) - SWING.guardRadius + 1e-6, '脑子不应当滑出边界');
  assert.ok(p.x > 300, '手指在右边缘时脑子应当到了场地右侧，实际 x=' + p.x.toFixed(0));
  // 链锤被甩出去以后同样出不去
  for (let i = 0; i < 600; i++) {
    g.setPointer(390, 422); g.update(1 / 60);
    const c = g.core;
    assert.ok(Math.hypot(c.x, c.y) <= g.worldR(Math.atan2(c.y, c.x)) - g.coreSize + 1e-6, '链锤不应当飞出边界');
  }
});

test('世界场地：锤头撞到边界会弹回来，没碰到时不动它', () => {
  const g = makeWorld(44);
  const a = 0.7, R = g.worldR(a);
  const c = { x: Math.cos(a) * (R + 30), y: Math.sin(a) * (R + 30), vx: 1500, vy: 0 };
  g.events.length = 0;
  assert.equal(g.bounceCore(c, 15), true);
  assert.ok(Math.hypot(c.x, c.y) <= R - 15 - 6 + 1e-6, '应当被拉回场内');
  const n = g.worldNormal(a);
  assert.ok(c.vx * n.x + c.vy * n.y < 0, '速度应当指向场内');
  assert.ok(g.events.some(e => e.type === 'wall'), '应当溅出火花');
  const c2 = { x: 10, y: 10, vx: 0, vy: 0 };
  assert.equal(g.bounceCore(c2, 15), false);
  assert.deepEqual(c2, { x: 10, y: 10, vx: 0, vy: 0 });
});

test('镜头：小范围移动时不动（死区），走出死区才滑过去；视野比屏幕大一圈', () => {
  const g = makeWorld(42);
  const circle = (n, ox, oy, r) => {
    for (let i = 0; i < n; i++) {
      g.setPointer(195 + ox + Math.cos(i * 0.34) * r, 422 + oy + Math.sin(i * 0.34) * r);
      g.update(1 / 60);
    }
  };
  circle(300, 0, 0, 54);
  assert.ok(Math.hypot(g.cam.x, g.cam.y) < 2, '圆心在屏幕中心画圈时镜头不应当动，实际 ' + Math.hypot(g.cam.x, g.cam.y).toFixed(1));
  // 圆心往右挪 40 像素、画小圈：还在死区（camDeadX）里，镜头仍然不动
  circle(240, 40, 0, 20);
  assert.ok(Math.hypot(g.cam.x, g.cam.y) < 2, '死区里的小幅移动不应当带着镜头走，实际镜头离原点 ' + Math.hypot(g.cam.x, g.cam.y).toFixed(1));
  // 手指停在屏幕中心下方 200 像素：出了死区，镜头按比例往下滑；脑子仍然停在手指下面
  for (let i = 0; i < 900; i++) { g.setPointer(195, 622); g.update(1 / 60); }
  assert.ok(g.pivot.y > 150, '脑子应当停在世界中心下方，实际 y=' + g.pivot.y.toFixed(0));
  assert.ok(g.pivot.y < g.worldR(Math.PI / 2) - SWING.guardRadius, '且仍在场地内');
  assert.ok(g.cam.y > 80, '脑子走出死区后镜头应当跟着往下滑，实际 cam.y=' + g.cam.y.toFixed(0));
  assert.ok(g.cam.y < g.pivot.y, '镜头只跟一部分，不会和脑子完全重合');
  // 镜头是「按比例」跟随：滑到位之后 cam ≈ 脑子 × camK，手指仍然指着脑子（屏幕 y≈622）
  assert.ok(Math.abs(g.cam.y - g.pivot.y * g.world.k) < 2, '镜头应当按 camK 跟着脑子，实际 cam.y=' + g.cam.y.toFixed(0) + '，脑子 y=' + g.pivot.y.toFixed(0));
  const sy = (g.pivot.y - g.view.top) * g.zoom;
  assert.ok(Math.abs(sy - 622) < 6, '脑子应当停在手指下面（屏幕 y≈622），实际 y=' + sy.toFixed(0));
  assert.ok(sy > 60 && sy < 780, '脑子留在屏幕里');
  // 视野拉远：视野宽度大于屏幕宽度，乘上 zoom 正好是屏幕宽度
  assert.equal(g.zoom, SWING.camZoom);
  assert.ok(g.view.right - g.view.left > 390, '视野应当比屏幕宽，实际 ' + (g.view.right - g.view.left).toFixed(0));
  assert.ok(Math.abs((g.view.right - g.view.left) * g.zoom - 390) < 1e-6, '视野宽度 × 缩放应当等于屏幕宽度');
});

test('世界场地：僵尸出现在视野外、离脑子够远，而且不会被误清', () => {
  const g = makeWorld(43);
  g.grace = 1e9;
  for (let n = 0; n < 60; n++) {
    // 手指停在屏幕各处
    const sx = 20 + (n * 53) % 350, sy = 120 + (n * 97) % 680;
    for (let i = 0; i < 20; i++) { g.setPointer(sx, sy); g.update(1 / 60); }
    g.shots.length = 0; g.toSpawn = 1; g.spawnTimer = 1e9;
    g.spawnShot('basic');
    const s = g.shots[g.shots.length - 1], v = g.view;
    assert.ok(s.x < v.left || s.x > v.right || s.y < v.top || s.y > v.bottom, '僵尸应当出现在视野外');
    const d = Math.hypot(s.x - g.pivot.x, s.y - g.pivot.y);
    assert.ok(d >= SWING.spawnMinDist - 1e-6 && d < SWING.farLimit, '出生距离 ' + d.toFixed(0));
    g.update(1 / 60);
    assert.equal(s.dead, false, '刚出生的僵尸不应当被清掉');
  }
});

test('摇杆：推多远脑子就挪多远，抡起来的链锤速度和直接按住一样', () => {
  const R = SWING.stickRadius;
  const peak = mode => {
    const g = makeWorld(61);
    let top = 0;
    for (let i = 0; i < 600; i++) {
      const t = i * 0.34;
      if (mode === 'stick') g.setStick(Math.cos(t) * R * 0.9, Math.sin(t) * R * 0.9);
      else g.setPointer(195 + Math.cos(t) * 54, 422 + Math.sin(t) * 54);
      g.update(1 / 60);
      g.events.length = 0;
      if (i > 120) top = Math.max(top, g.coreSpeed);
    }
    return top;
  };
  const direct = peak('direct'), stick = peak('stick');
  assert.ok(stick > 2500, '摇杆转圈应当把链锤抡到高速，实际 ' + stick.toFixed(0));
  assert.ok(Math.abs(stick - direct) / direct < 0.25, '两种操作的链锤峰值速度应当接近：直接 ' + direct.toFixed(0) + '，摇杆 ' + stick.toFixed(0));
  // 推杆的偏移相对转圈圆心而言，圆心不随按下或松手改变：推杆回到正中，脑子回到圆心。
  // 推杆停在死区里（不行走），所以来回挪动不会带着圆心走
  const g = makeWorld(62);
  for (let i = 0; i < 30; i++) { g.setStick(R * 0.15, 0); g.update(1 / 60); }
  assert.ok(g.pivot.x > 10 && g.pivot.x < 30, '推杆推到死区边缘，脑子应当跟着往右挪一截，实际 x=' + g.pivot.x.toFixed(1));
  for (let i = 0; i < 60; i++) { g.setStick(0, 0); g.update(1 / 60); }
  assert.ok(Math.hypot(g.pivot.x, g.pivot.y) < 4, '推杆回正后脑子应当回到原处，实际偏离 ' + Math.hypot(g.pivot.x, g.pivot.y).toFixed(1));
});

test('摇杆：一直往一边推，脑子沿着走；松手就停；推不满时走得更慢；出不了场地', () => {
  const R = SWING.stickRadius;
  const walk = (frac, frames) => {
    const g = makeWorld(63);
    for (let i = 0; i < frames; i++) { g.setStick(R * frac, 0); g.update(1 / 60); g.events.length = 0; }
    return g;
  };
  // 推杆的偏移直接换成脑子的位移（1 屏幕像素 = 1 / (1 − 镜头跟随比例) 世界像素），所以先量一下这个换算
  const gain = makeWorld(63).stickGain;
  // 推满半秒：基准应当往右走了一段（起步有约 0.2 秒的缓入）
  const a = walk(1, 30);
  assert.ok(a.stickAnchor.x > 30, '推满半秒基准应当往右走出 30 像素以上，实际 ' + a.stickAnchor.x.toFixed(0));
  assert.ok(Math.abs(a.pivot.y) < 6, '只往右推时脑子不应当上下跑，实际 y=' + a.pivot.y.toFixed(1));
  // 松手：不再走
  const x0 = a.pivot.x;
  a.release();
  for (let i = 0; i < 60; i++) { a.update(1 / 60); a.events.length = 0; }
  assert.ok(Math.abs(a.pivot.x - x0) < 12, '松手后脑子不应当再走，实际从 ' + x0.toFixed(0) + ' 到了 ' + a.pivot.x.toFixed(0));
  assert.equal(a.holding, false);
  // 推在死区里：不行走（基准不动），脑子只是被推杆带着挪了一截
  const inside = walk(0.15, 30);
  assert.ok(Math.hypot(inside.stickAnchor.x, inside.stickAnchor.y) < 1, '推杆在死区里时基准不应当动，实际挪了 ' + Math.hypot(inside.stickAnchor.x, inside.stickAnchor.y).toFixed(1));
  assert.ok(Math.abs(inside.pivot.x - 0.15 * gain) < 3, '脑子应当被推杆带着挪 ' + (0.15 * gain).toFixed(0) + ' 像素，实际 ' + inside.pivot.x.toFixed(0));
  // 推七成：也走，但比推满慢
  const part = walk(0.7, 60), full = walk(1, 60);
  assert.ok(part.stickAnchor.x > 30, '推七成一秒，基准应当往右走，实际 ' + part.stickAnchor.x.toFixed(0));
  assert.ok(part.stickAnchor.x < full.stickAnchor.x * 0.8, '推七成应当比推满走得慢：七成 ' + part.stickAnchor.x.toFixed(0) + '，满 ' + full.stickAnchor.x.toFixed(0));
  // 转圈 10 秒（推杆离中心 90%，朝向一直在变）：基准不漂走，链锤照样高速
  const spin = makeWorld(64);
  for (let i = 0; i < 600; i++) { const t = i * 0.34; spin.setStick(Math.cos(t) * R * 0.9, Math.sin(t) * R * 0.9); spin.update(1 / 60); spin.events.length = 0; }
  assert.ok(Math.hypot(spin.stickAnchor.x, spin.stickAnchor.y) < 3, '在摇杆上转圈 10 秒，基准不应当漂走，实际离出发点 ' + Math.hypot(spin.stickAnchor.x, spin.stickAnchor.y).toFixed(1));
  assert.ok(spin.coreSpeed > 2500, '转圈时链锤应当被抡到高速，实际 ' + spin.coreSpeed.toFixed(0));
  // 推杆偏在一边转圈：基准往那一边走
  const biased = makeWorld(66);
  for (let i = 0; i < 120; i++) { const t = i * 0.34; biased.setStick(R * 0.8 + Math.cos(t) * R * 0.2, Math.sin(t) * R * 0.2); biased.update(1 / 60); biased.events.length = 0; }
  assert.ok(biased.stickAnchor.x > 60, '推杆偏在右边转圈，基准应当往右走，实际 ' + biased.stickAnchor.x.toFixed(0));
  // 小圈转圈：基准完全不动，链锤照样高速
  const inner = makeWorld(65);
  for (let i = 0; i < 120; i++) { const t = i * 0.34; inner.setStick(Math.cos(t) * R * 0.4, Math.sin(t) * R * 0.4); inner.update(1 / 60); inner.events.length = 0; }
  assert.ok(Math.hypot(inner.stickAnchor.x, inner.stickAnchor.y) < 1, '在死区里转圈，基准不应当动');
  assert.ok(inner.coreSpeed > 1200, '小圈转圈也应当能把链锤抡起来，实际 ' + inner.coreSpeed.toFixed(0));
  // 一直推：停在边界内侧
  const far = walk(1, 900);
  const ang = Math.atan2(far.pivot.y, far.pivot.x);
  assert.ok(Math.hypot(far.pivot.x, far.pivot.y) <= far.worldR(ang) - SWING.guardRadius + 1e-6, '脑子不应当走出场地');
  assert.ok(far.pivot.x > 300, '一直往右推，脑子应当到了场地右侧，实际 x=' + far.pivot.x.toFixed(0));
});

test('摇杆：松手再按下，转圈圆心不变；只有往一边推才移动圆心', () => {
  const R = SWING.stickRadius;
  const g = makeWorld(67);
  const spin = frames => { for (let i = 0; i < frames; i++) { const t = i * 0.34; g.setStick(Math.cos(t) * R * 0.9, Math.sin(t) * R * 0.9); g.update(1 / 60); g.events.length = 0; } };
  spin(120);
  const ax = g.stickAnchor.x, ay = g.stickAnchor.y;
  assert.ok(Math.hypot(ax, ay) < 3, '转圈 2 秒，圆心应当留在原处，实际离出发点 ' + Math.hypot(ax, ay).toFixed(1));
  // 升级时游戏会松开手指，升级完再按下：圆心不能挪到脑子当时所在的位置
  g.release();
  for (let i = 0; i < 30; i++) { g.update(1 / 60); g.events.length = 0; }
  g.setStick(0, 0);
  assert.ok(Math.hypot(g.stickAnchor.x - ax, g.stickAnchor.y - ay) < 1e-9, '重新按下不应当移动圆心');
  // 反复 40 次「转圈 → 松手 → 按下」：圆心始终在原处
  for (let k = 0; k < 40; k++) { spin(20); g.release(); g.setStick(0, 0); }
  assert.ok(Math.hypot(g.stickAnchor.x - ax, g.stickAnchor.y - ay) < 1e-9, '反复松手重按 40 次，圆心不应当漂走，实际离出发点 ' + Math.hypot(g.stickAnchor.x - ax, g.stickAnchor.y - ay).toFixed(2));
  // 往一边推走了一段之后松手重按：圆心留在走过的地方，不会跳回原处
  for (let i = 0; i < 60; i++) { g.setStick(R, 0); g.update(1 / 60); g.events.length = 0; }
  const bx = g.stickAnchor.x;
  assert.ok(bx - ax > 50, '推满一秒，圆心应当往右走出一段，实际 ' + (bx - ax).toFixed(0));
  g.release();
  g.setStick(0, 0);
  assert.ok(Math.abs(g.stickAnchor.x - bx) < 1e-9, '走过之后重新按下，圆心应当留在走过的地方');
});

test('摇杆：边走边抡时链锤照样高速，位置始终是有限数', () => {
  const g = new Swing({ seed: 78, field: SCREEN, world: { seed: 3 } });
  const R = SWING.stickRadius;
  let i = 0, top = 0;
  for (; g.state !== 'over' && i < 60 * 60 * 2; i++) {
    if (g.state === 'levelup') g.pickRelic(g.choices[0].id);
    else if (g.state === 'bossChoice') g.pickBossRelic(g.choices[0]);
    else {
      const th = i / 60 * 0.6, ph = i * 0.34;
      const u = 0.4 * R + 0.45 * R * Math.cos(ph), v = 0.45 * R * Math.sin(ph);
      g.setStick(u * Math.cos(th) - v * Math.sin(th), u * Math.sin(th) + v * Math.cos(th));
    }
    g.update(1 / 60);
    g.events.length = 0;
    if (g.state === 'aim') top = Math.max(top, g.coreSpeed);
  }
  assert.ok(g.stats.kills > 20, '应当打爆了不少僵尸，实际 ' + g.stats.kills);
  assert.ok(top > 2500, '边走边抡时链锤应当到过高速，实际 ' + top.toFixed(0));
  for (const v of [g.pivot.x, g.pivot.y, g.core.x, g.core.y, g.core.vx, g.core.vy, g.stickAnchor.x, g.stickAnchor.y, g.cam.x, g.cam.y]) assert.ok(Number.isFinite(v));
});

test('世界场地：完整打一局，位置和速度始终是有限数', () => {
  const g = new Swing({ seed: 77, field: SCREEN, world: { seed: 2 } });
  let i = 0;
  for (; g.state !== 'over' && i < 60 * 60 * 3; i++) {
    if (g.state === 'levelup') g.pickRelic(g.choices[0].id);
    else if (g.state === 'bossChoice') g.pickBossRelic(g.choices[0]);
    else g.setPointer(195 + Math.cos(i * 0.34) * 54, 600 + Math.sin(i * 0.34) * 54);
    g.update(1 / 60);
    g.events.length = 0;
  }
  assert.ok(g.stats.kills > 20, '应当打爆了不少僵尸，实际 ' + g.stats.kills);
  assert.ok(g.wave >= 3, '应当打到了第 3 波以后，实际第 ' + g.wave + ' 波');
  for (const v of [g.pivot.x, g.pivot.y, g.core.x, g.core.y, g.core.vx, g.core.vy, g.cam.x, g.cam.y]) assert.ok(Number.isFinite(v));
});

// ---- 深度玩法优化测试 ----

test('甩鞭蓄势与暴击：急转提速后命中触发额外伤害与 whip 事件', () => {
  const g = makeWorld(101);
  g.holding = true;
  g.coreSpeed = 1600;
  g.core.vx = 1600; g.core.vy = 0;
  g.prevCoreDir = { x: 0, y: 1 };
  g.prevCoreSpeed = 1200;
  g.updateWhip(1 / 60);
  assert.ok(g.whipTimer > 0, '高速急转应当触发甩鞭蓄势');
  assert.ok(g.events.some(e => e.type === 'whipPrime'));
  const target = putShot(g, g.core.x + 8, g.core.y, 1000);
  target.shell = 0;
  g.collideHead(g.core, 1800, 1);
  assert.equal(g.whipTimer, 0, '甩鞭命中后应当消耗蓄势');
  assert.equal(g.stats.whips, 1);
  assert.ok(g.events.some(e => e.type === 'whip'));
});

test('保龄球击飞与撞墙：非致死命中击飞僵尸，撞上其他僵尸造成伤害，撞墙额外受伤', () => {
  const g = makeWorld(102);
  const a = putShot(g, 0, 0, 10000);
  const b = putShot(g, 28, 0, 10000);
  g.applyKnock(a, 1, 0, 2400, true);
  assert.ok(a.knockTimer > 0 && a.knockVx > 300);
  run(g, 6);
  assert.ok(b.hp < 10000 || b.knockTimer > 0, '击飞的僵尸应当撞伤并击飞前方同伴');
  assert.ok(g.stats.damage > 0);
  // 贴近右边界高速撞墙
  const wR = g.worldR(0);
  const c = putShot(g, wR - 20, 0, 10000);
  g.applyKnock(c, 1, 0, 2400, true);
  run(g, 3);
  assert.ok(g.stats.wallSlams >= 1, '击飞撞到世界边界应当触发撞墙判定');
  assert.ok(c.hp < 10000);
});

test('炸弹僵尸与炸药桶：打飞炸弹尸点燃引信，连环引爆附近炸药桶并震碎铁锅', () => {
  const g = makeWorld(103);
  const bomber = putShot(g, 0, 0, 5000);
  bomber.kind = 'bomber';
  bomber.armed = false;
  g.applyKnock(bomber, 1, 0, 1800, false);
  assert.equal(bomber.armed, true, '命中炸弹尸应当点燃引信');
  const near = putShot(g, 50, 0, 5000);
  near.shell = 2; near.maxShell = 2;
  g.barrels.push({ x: 80, y: 0, r: SWING.barrelSize, dead: false, born: 0 });
  g.explodeBomber(bomber, 0);
  assert.equal(near.shell, 0, '炸弹尸爆炸应当震碎铁锅');
  assert.ok(near.hp < 5000);
  assert.equal(g.stats.barrels, 1, '炸弹尸爆炸应当连锁引爆附近炸药桶');
  assert.ok(g.events.some(e => e.type === 'barrelBoom'));
});

test('酸液僵尸与弹丸反杀：高速链锤可将酸液弹抽飞击中僵尸并清壳', () => {
  const g = makeWorld(104);
  g.grace = 0;
  const z = putShot(g, g.core.x + 120, g.core.y, 10000);
  z.shell = 1; z.maxShell = 1;
  g.enemyShots.push({ x: g.core.x + 4, y: g.core.y, vx: -180, vy: 0, px: g.core.x + 4, py: g.core.y, r: SWING.acidSize, deflected: false, life: 3, dead: false });
  g.core.px = g.core.x - 10; g.core.py = g.core.y;
  g.collideHead(g.core, 1800, 1);
  assert.equal(g.stats.deflects, 1, '链锤扫中酸液弹应当反弹');
  assert.equal(g.enemyShots[0].deflected, true);
  assert.ok(g.events.some(e => e.type === 'deflectAcid'));
  run(g, 30);
  assert.equal(z.shell, 0, '反弹的酸液弹命中应当震碎铁锅');
  assert.ok(z.hp < 10000);
});

test('战术补给道具：回血 / 充能 / 磁铁 / 护盾均按预期生效', () => {
  const g = makeWorld(105);
  g.lives = 1; g.maxLives = 3;
  g.collectPickup({ kind: 'heal', x: 0, y: 0, done: false });
  assert.equal(g.lives, 2);
  g.collectPickup({ kind: 'charge', x: 0, y: 0, done: false });
  assert.ok(g.charge >= 28 || g.overdrive > 0);
  g.collectPickup({ kind: 'magnet', x: 0, y: 0, done: false });
  assert.ok(g.magnetTimer > 0);
  g.collectPickup({ kind: 'shield', x: 0, y: 0, done: false });
  assert.equal(g.brainShield, true);
  const livesBefore = g.lives;
  g.breach({ x: 0, y: 0 });
  assert.equal(g.brainShield, false, '护盾应当抵挡一次伤害');
  assert.equal(g.lives, livesBefore);
  assert.ok(g.events.some(e => e.type === 'shieldBreak'));
});

test('元素链锤特效、新强化与组合共鸣觉醒、刷新强化与确定性复现', () => {
  const g = new Swing({ seed: 202, field: SCREEN, world: { seed: 2 }, effect: 'shock' });
  g.relics.arc = 2;
  const a = putShot(g, 0, 0, 1000);
  const b = putShot(g, 80, 0, 1000);
  const c = putShot(g, 150, 0, 1000);
  g.applyElementalHit(a, false);
  assert.ok(b.hp < 1000 && c.hp < 1000, '雷霆链锤+雷弧应当连续跳电多名目标');
  assert.ok(g.events.some(e => e.type === 'arc'));

  g.addTwin();
  assert.equal(g.hasSynergy('thunder_twin'), true, '双锤+雷弧2应当觉醒雷霆双锤共鸣');
  g.relics.frost = 2; g.relics.fire = 2;
  g.checkSynergies();
  assert.equal(g.hasSynergy('melt'), true, '冰环2+爆燃2应当觉醒冰火两重天共鸣');
  g.relics.chain = 2; g.relics.break = 1;
  g.checkSynergies();
  assert.equal(g.hasSynergy('blast_master'), true, '炸飞2+砸锅1应当觉醒爆破狂徒共鸣');

  // 冰霜减速与灼烧融合
  b.slowTimer = 1; b.burnTimer = 1;
  const hpBefore = b.hp;
  g.applyElementalHit(b, false);
  assert.ok(b.hp < hpBefore, '冰火融化共鸣应当造成额外伤害');

  // 刷新强化
  g.openLevelUp();
  assert.equal(g.state, 'levelup');
  const r0 = g.rerolls;
  assert.equal(g.rerollChoices(), true);
  assert.equal(g.rerolls, r0 - 1);
  assert.ok(g.events.some(e => e.type === 'reroll'));

  // 确定性复现（含所有新系统）
  const sim = seed => {
    const s = new Swing({ seed, field: SCREEN, world: { seed: 3 }, effect: 'gold' });
    for (let i = 0; i < 900 && s.state !== 'over'; i++) {
      if (s.state === 'levelup') {
        if (i === 400 && s.rerolls > 0) s.rerollChoices();
        s.pickRelic(s.choices[0].id);
      } else if (s.state === 'bossChoice') s.pickBossRelic(s.choices[0]);
      else s.setPointer(195 + Math.cos(i * 0.34) * 54, 422 + Math.sin(i * 0.34) * 54);
      s.update(1 / 60);
    }
    return [s.wave, s.stats.kills, Math.round(s.coinCount), Math.round(s.core.x), Math.round(s.core.y), s.stats.whips, s.stats.barrels];
  };
  assert.deepEqual(sim(31415), sim(31415));
});

test('脑核→英雄人物 5 阶进化、血脉天赋与战神震波', () => {
  const g = makeWorld(301);
  assert.equal(g.heroStage, 0);
  const steps = [[4, 1], [7, 2], [11, 3], [15, 4]];
  for (const [lv, expectStage] of steps) {
    g.level = lv;
    g.checkHeroEvolution();
    assert.equal(g.heroStage, expectStage, 'Lv.' + lv + ' 应当进化到 ' + expectStage + ' 阶');
    assert.ok(g.events.some(e => e.type === 'heroEvolve' && e.stage === expectStage));
  }
  const near = putShot(g, g.pivot.x + 80, g.pivot.y, 1000);
  g.godPulseTimer = 0.01;
  g.update(0.02);
  assert.ok(near.hp < 1000, '4 阶链锤战神周期震波应当伤害附近僵尸');
  assert.ok(g.events.some(e => e.type === 'godPulse'));
  const shifted = new Swing({ seed: 302, field: SCREEN, world: { seed: 1 }, talents: { evolve: 3 } });
  assert.equal(shifted.heroStage, 1, '血脉 3 级开局应当为 1 阶萌芽实验体');
});

test('盾牌僵尸正面减伤与甩鞭破盾、巫医治疗光环', () => {
  const g = makeWorld(303);
  g.grace = 0;
  // 正面格挡：facing 朝 +x，锤头从 +x 打入
  const sh = putShot(g, 0, 0, 5000);
  sh.kind = 'shielder'; sh.frontShield = true; sh.facing = 0;
  g.core.x = 12; g.core.y = 0; g.core.px = 20; g.core.py = 0;
  g.collideHead(g.core, 1600, 1);
  assert.equal(sh.frontShield, true, '普通正面命中不应直接破盾');
  assert.ok(g.events.some(e => e.type === 'shieldBlock'));
  const hpAfterBlock = sh.hp;
  // 侧面绕击：不触发 shieldBlock，全额伤害
  g.events.length = 0;
  sh.hitCd = 0;
  g.core.x = 0; g.core.y = 12; g.core.px = 0; g.core.py = 20;
  g.collideHead(g.core, 1600, 1);
  assert.ok(!g.events.some(e => e.type === 'shieldBlock'), '侧面命中不应触发正面格挡');
  const flankDmg = hpAfterBlock - sh.hp;
  assert.ok(flankDmg > (5000 - hpAfterBlock) * 2.5, '侧面伤害应当明显高于正面格挡伤害');
  // 甩鞭正面破盾
  sh.hitCd = 0;
  g.whipTimer = 0.4;
  g.core.x = 12; g.core.y = 0; g.core.px = 20; g.core.py = 0;
  g.collideHead(g.core, 1600, 1);
  assert.equal(sh.frontShield, false, '甩鞭应当震碎正面盾牌');

  // 巫医治疗附近受伤僵尸并加速
  const healer = putShot(g, 0, 0, 500);
  healer.kind = 'healer'; healer.healCd = 0.01;
  const ally = putShot(g, 60, 0, 200); ally.maxHp = 500;
  g.updateHealer(healer, 0.02);
  assert.ok(ally.hp > 200, '巫医应当治疗附近僵尸');
  assert.ok(ally.hasteTimer > 0, '巫医应当给附近僵尸短暂加速');
  assert.ok(g.events.some(e => e.type === 'zombieHeal'));
});

test('跳跳僵尸滞空免撞脑子、幽灵虚化与近身显形、精英小头目必掉补给', () => {
  const g = makeWorld(304);
  g.grace = 0;
  const lives0 = g.lives;
  const jp = putShot(g, g.pivot.x, g.pivot.y, 500);
  jp.kind = 'jumper'; jp.phase = 'jumping'; jp.jumpZ = 0.8; jp.timer = 0.25;
  g.shots = [jp];
  g.update(0.016);
  assert.equal(g.lives, lives0, '跳跳僵尸高空跳跃时不应撞伤脑子');

  // 幽灵虚化与近身显形
  const gh = putShot(g, 200, 0, 500);
  gh.kind = 'ghost'; gh.ghostClock = SWING.ghostPeriod - 0.5;
  g.updateGhost(gh, 0.01);
  assert.equal(gh.phased, true, '幽灵应当进入虚化阶段');
  g.core.x = gh.x + 8; g.core.y = gh.y; g.core.px = gh.x; g.core.py = gh.y;
  g.collideHead(g.core, 1600, 1);
  assert.equal(gh.hp, 500, '虚化期间非元素物理攻击应当穿透');
  assert.ok(g.events.some(e => e.type === 'ghostMiss'));
  gh.x = g.pivot.x + 40; gh.y = g.pivot.y;
  g.updateGhost(gh, 0.01);
  assert.equal(gh.phased, false, '幽灵靠近脑子时应当强制显形');

  // 精英小头目必掉补给
  const el = g.spawnElite('e_shield');
  assert.equal(el.elite, true);
  assert.ok(g.events.some(e => e.type === 'eliteSpawn' && e.id === 'e_shield'));
  const pickBefore = g.pickups.length;
  el.hp = 0;
  g.explode(el, 0);
  assert.equal(g.pickups.length, pickBefore + 1, '击杀精英小头目应当必掉 1 个补给道具');
});

test('四大关底主题 Boss 登场、半血二阶段狂暴与死灵骨盾破除', () => {
  const g = makeWorld(305);
  const expected = [
    [5, 'tyrant'],
    [10, 'lich'],
    [15, 'matriarch'],
    [20, 'lord'],
  ];
  for (const [w, expectId] of expected) {
    g.shots = [];
    g.events.length = 0;
    g.startWave(w);
    g.toSpawn = 0;
    const boss = g.spawnShot();
    assert.equal(boss.boss, true);
    assert.equal(boss.bossId, expectId, '第 ' + w + ' 波 Boss 应当为 ' + expectId);
    assert.ok(g.events.some(e => e.type === 'bossSpawn' && e.bossId === expectId));
    boss.hp = boss.maxHp * 0.4;
    g.updateBossSkill(boss, 0.016);
    assert.equal(boss.enraged, true, expectId + ' 半血后应当进入二阶段狂暴');
    assert.ok(g.events.some(e => e.type === 'bossEnrage' && e.bossId === expectId));
    if (expectId === 'lich') {
      assert.ok(boss.boneShield >= 2, '死灵尸王狂暴后应当强化冥骨护盾');
      const b0 = boss.boneShield;
      g.core.x = boss.x + 10; g.core.y = boss.y; g.core.px = boss.x; g.core.py = boss.y;
      boss.hitCd = 0;
      g.collideHead(g.core, 1600, 1);
      assert.equal(boss.boneShield, b0 - 1, '链锤命中死灵尸王应当消耗冥骨护盾');
    }
  }
});

test('前易后难曲线、新 10 项天赋与突破倍率、分类共鸣、广告刷新', () => {
  // 僵尸要脆：一只挨一两锤就爆。通关前普通僵尸的血量不超过第 1 波的 6 倍
  // （最初那一版 5.2 倍；中间「打不动」的那一版第 15 波是第 1 波的 26 倍）。难度靠出怪密、跑得快
  assert.ok(waveHpMult(15) / waveHpMult(1) <= 6, '第 15 波的僵尸太肉了：是第 1 波的 ' + (waveHpMult(15) / waveHpMult(1)).toFixed(1) + ' 倍');
  assert.ok(waveHpMult(15) > waveHpMult(6), '第 15 波应当比第 6 波硬');
  const g0 = new Swing({ seed: 401, field: SCREEN, world: { seed: 1 }, talents: {} });
  const gT = new Swing({
    seed: 401, field: SCREEN, world: { seed: 1 },
    talents: { sharp: 10, crit: 5, aegis: 10, revive_hp: 5, whip: 5, knock: 5, xp: 5, magnet: 5, discount: 5, break: 5, bossbane: 5 },
    talentTiers: { sharp: 2 },
  });
  // sharp 10 级突破 ★2 => 等效 15 级 => 1 + 0.08*15 = 2.2，叠加进攻共鸣（累计 25 => Lv.1 +6%）
  assert.ok(Math.abs(gT.atk / g0.atk - 2.2 * 1.06) < 1e-6, '突破阶数与分类共鸣应当准确乘算');
  assert.equal(gT.shieldCount, 2, '圣盾 10 级开局应当自带 2 层护盾');
  assert.equal(gT.brainShield, true);
  gT.breach({ x: 0, y: 0 });
  assert.equal(gT.shieldCount, 1, '首次受击应当只消耗 1 层圣盾');
  assert.equal(gT.brainShield, true);
  gT.breach({ x: 0, y: 0 });
  assert.equal(gT.brainShield, false);
  assert.ok(gT.xpMult > 1.24 && gT.whipMult > SWING.whipMult * 1.29 && gT.knockDmgMult > 1.39);
  assert.ok(gT.bossDmgMult > 1.29 && gT.extraBreak === 1 && gT.discountMult > 1.49);

  // 广告刷新
  g0.openLevelUp();
  const ad0 = g0.adRerollsLeft;
  assert.equal(g0.grantAdRerollAndRoll(), true);
  assert.equal(g0.adRerollsLeft, ad0 - 1);
  assert.equal(g0.grantAdRerollAndRoll(), true);
  assert.equal(g0.grantAdRerollAndRoll(), false, '超过每局广告刷新上限后不可继续刷新');
});

test('主线三难度倍率、首领讨伐连战六Boss通关、淘金狂潮限时免死结算', () => {
  const n = new Swing({ seed: 501, field: SCREEN, world: { seed: 1 }, difficulty: 'normal' });
  const h = new Swing({ seed: 501, field: SCREEN, world: { seed: 1 }, difficulty: 'hard' });
  const x = new Swing({ seed: 501, field: SCREEN, world: { seed: 1 }, difficulty: 'hell' });
  n.startWave(5); h.startWave(5); x.startWave(5);
  assert.ok(h.shotHpBase > n.shotHpBase && x.shotHpBase > h.shotHpBase);
  assert.ok(h.shotSpeedBase > n.shotSpeedBase && x.shotSpeedBase > h.shotSpeedBase);
  assert.ok(h.toSpawn > n.toSpawn && x.toSpawn > h.toSpawn);

  // 首领讨伐：开局 Lv.6、2 次升级 + 1 次 Boss 强化 -> 连战 4 只 Boss 胜利
  const br = new Swing({ seed: 502, field: SCREEN, world: { seed: 1 }, mode: 'bossrush' });
  assert.equal(br.level, 6);
  assert.equal(br.state, 'levelup');
  assert.equal(br.shots.filter(s => s.boss).length, 1);
  assert.equal(br.shots.find(s => s.boss).bossId, 'tyrant');
  br.pickRelic(br.choices[0].id);
  br.pickRelic(br.choices[0].id);
  assert.equal(br.state, 'bossChoice', '选完 2 次开局强化后应当弹出 Boss 强化二选一');
  br.pickBossRelic(br.choices[0]);
  assert.equal(br.state, 'aim');
  for (let i = 0; i < br.bossRushTotal; i++) {
    const b = br.shots.find(s => s.boss && !s.dead);
    assert.ok(b, '第 ' + (i + 1) + ' 只首领应当存在');
    b.hp = 0; br.explode(b, 0);
    br.shots = br.shots.filter(s => !s.dead);
    br.endWave();
    if (i < br.bossRushTotal - 1) {
      assert.equal(br.state, 'levelup');
      br.pickRelic(br.choices[0].id);
      if (br.state === 'bossChoice') br.pickBossRelic(br.choices[0]);
    }
  }
  assert.equal(br.bossRushWon, true);
  assert.equal(br.state, 'won', '击败全部 ' + br.bossRushTotal + ' 只首领后应当胜利结算');

  // 淘金狂潮：不扣血，60 秒结束胜利
  const gr = new Swing({ seed: 503, field: SCREEN, world: { seed: 1 }, mode: 'goldrush' });
  const lives0 = gr.lives;
  gr.breach({ x: 0, y: 0 });
  assert.equal(gr.lives, lives0, '淘金狂潮不应当扣血');
  gr.rushTimer = 0.01;
  gr.update(0.02);
  assert.equal(gr.state, 'won', '淘金狂潮倒计时归零应当正常结算');
});

test('8 条流派共鸣与 synergyHint、4 关专属机制、黑市契约、手动暴走与神锤觉醒', () => {
  assert.equal(SYNERGIES.length, 8, '流派共鸣应当扩充至 8 条');
  const g = new Swing({ seed: 601, field: SCREEN, world: { seed: 1 }, effect: 'reaper', ballStar: 3, overdriveMode: 'manual' });
  g.relics.magnet = 2; g.relics.arc = 1;
  const hint = synergyHint(g, 'arc');
  assert.ok(hint && hint.id === 'mag_storm', '再升 1 级雷弧应当提示磁暴收割即将觉醒');
  g.relics.arc = 2;
  g.relics.frost = 2; g.relics.break = 1;
  g.relics.giant = 2; g.relics.wind = 2;
  g.relics.leech = 2; g.relics.sharp = 3;
  g.relics.scope = 2; g.relics.fire = 2;
  g.checkSynergies();
  assert.ok(g.hasSynergy('mag_storm') && g.hasSynergy('shatter') && g.hasSynergy('bowling_fury') && g.hasSynergy('blood_god') && g.hasSynergy('crit_inferno'));

  // 手动暴走：攒满 100 不自动触发，调用 triggerOverdrive 才释放
  g.addCharge(100);
  assert.equal(g.overdrive, 0, '手动模式下满能量不应自动开暴走');
  assert.equal(g.charge, 100);
  assert.equal(g.triggerOverdrive(), true);
  assert.ok(g.overdrive > 0);

  // ★3 血月镰锤无视盾牌僵尸正面减伤，并统计 maxHit
  g.events.length = 0;
  const sh = putShot(g, 0, 0, 5000);
  sh.kind = 'shielder'; sh.frontShield = true; sh.facing = 0; sh.hitCd = 0;
  g.core.x = 12; g.core.y = 0; g.core.px = 20; g.core.py = 0;
  g.collideHead(g.core, 1600, 1);
  assert.ok(!g.events.some(e => e.type === 'shieldBlock'), '★3 血月镰锤应当无视正面盾牌');
  assert.ok(g.stats.maxHit > 0);

  // 4 关专属场地机关：墓地墓碑 / 废街电网 / 古堡石柱
  g.startWave(6); // 第 2 关：墓地
  g.spawnTomb();
  assert.ok(g.stageObjs.some(o => o.kind === 'tomb'));
  g.startWave(11); // 第 3 关：废街
  assert.ok(g.stageObjs.some(o => o.kind === 'tesla'));
  g.startWave(16); // 第 4 关：古堡
  assert.ok(g.stageObjs.some(o => o.kind === 'pillar'));

  // 黑市契约：第 4 波非阻塞弹出（状态仍为 aim），接受后生效
  const gc = new Swing({ seed: 602, field: SCREEN, world: { seed: 1 } });
  gc.startWave(4);
  assert.equal(gc.state, 'aim');
  assert.ok(gc.contractOffer && gc.contractOffer.choices.length === 2);
  const pickId = gc.contractOffer.choices[0];
  assert.equal(gc.acceptContract(pickId), true);
  assert.equal(gc.contractOffer, null);
  assert.equal(gc.contracts[pickId], true);

  // 第 9 波未选契约进入第 10 波（Boss 波）时自动收起，不遮挡 Boss 血条
  gc.startWave(9);
  assert.ok(gc.contractOffer);
  gc.startWave(10);
  assert.equal(gc.contractOffer, null);

  // 砸碎招魂墓碑立即检查经验升级
  g.startWave(6);
  g.stageObjs = [];
  g.spawnTomb();
  const tomb = g.stageObjs[0];
  tomb.hp = 1; tomb.hitCd = 0;
  g.xp = xpNeed(g.level) - 1;
  g.core.x = tomb.x; g.core.y = tomb.y; g.core.px = tomb.x - 10; g.core.py = tomb.y;
  g.collideHead(g.core, 1600, 1);
  assert.equal(g.state, 'levelup', '砸碎墓碑满经验后应当立刻弹出升级选择');
});

test('修复验证：局内 goldMult 不重复乘算拾荒天赋与财运共鸣，续命突破每阶 +1 生命', () => {
  const g0 = new Swing({ seed: 701, field: SCREEN, talents: {} });
  const g1 = new Swing({ seed: 701, field: SCREEN, talents: { gold: 10, luck: 10, xp: 10, magnet: 10, discount: 10 }, talentTiers: { gold: 3 } });
  assert.equal(g1.goldMult, g0.goldMult, '局内 goldMult 不应当重复乘算拾荒天赋与财运共鸣（统一在 finishRun 结算）');

  const l0 = new Swing({ seed: 702, field: SCREEN, talents: { life: 10 }, talentTiers: {} });
  const l1 = new Swing({ seed: 702, field: SCREEN, talents: { life: 10 }, talentTiers: { life: 1 } });
  const l3 = new Swing({ seed: 702, field: SCREEN, talents: { life: 10 }, talentTiers: { life: 3 } });
  const lLow = new Swing({ seed: 702, field: SCREEN, talents: { life: 5 }, talentTiers: { life: 2 } });
  assert.equal(l0.lives, SWING.lives + 2);
  assert.equal(l1.lives, SWING.lives + 3);
  assert.equal(l3.lives, SWING.lives + 5);
  assert.equal(lLow.lives, SWING.lives + 1, '未满 10 级时不吃突破加命');
});

test('六大首领扩展：冰霜泰坦冰晶弹幕、废土机甲魔冲撞爆弹与女角属性加成', () => {
  const gr = new Swing({ seed: 801, field: SCREEN, world: { seed: 1 }, mode: 'bossrush', heroSkin: 'valkyrie', heroBonus: { shieldBonus: 0.1, xpBonus: 0.1 } });
  assert.equal(gr.bossRushTotal, 6);
  assert.ok(Math.abs(gr.xpMult - 1.1) < 1e-6);
  assert.ok(Math.abs(gr.hitShieldDur - SWING.hitShield * 1.1) < 1e-6);
  // 冰霜泰坦
  const frost = gr.spawnRushBoss(4);
  assert.equal(frost.bossId, 'frost');
  frost.skillCd = 0;
  gr.enemyShots = [];
  gr.updateBossSkill(frost, 0.016);
  assert.ok(gr.enemyShots.some(e => e.kind === 'ice'), '冰霜泰坦应当发射冰晶弹');
  // 废土机甲魔
  const mecha = gr.spawnRushBoss(5);
  assert.equal(mecha.bossId, 'mecha');
  mecha.skillCd = 0;
  gr.updateBossSkill(mecha, 0.016);
  assert.equal(mecha.skillPhase, 'chargeWindup', '废土机甲魔首次技能应当蓄力冲撞');
  mecha.skillPhase = 'idle'; mecha.skillCd = 0;
  gr.enemyShots = [];
  gr.updateBossSkill(mecha, 0.016);
  assert.ok(gr.enemyShots.some(e => e.kind === 'rock'), '废土机甲魔第二次技能应当齐射熔岩爆弹');
});

// ---- 手感回归 ----
// 2026-12-21 玩家反馈「没有上个版本的手感了」「锤子没有弹簧感」。查下来抡锤的物理（弹簧、阻尼、链长、摇杆）
// 一行没动、逐帧一致，变的是锤头贴图不再跟着链条转（见打包产物测试）、以及下面这几条。

test('击飞有冷却：冷却期里的命中只掉血，不再把僵尸推出锤子的轨道', () => {
  const g = makeWorld(104);
  assert.ok(SWING.knockCd > 0, '击飞应当有冷却');
  const a = putShot(g, 200, 0, 10000);
  g.applyKnock(a, 1, 0, 2400, false);
  assert.ok(a.knockVx > 0 && a.knockTimer > 0, '第一下应当击飞');
  // 冷却过了一多半：这时再打一下，僵尸不该又被推走
  run(g, Math.round(SWING.knockCd * 60 * 0.6));
  a.knockVx = 0; a.knockTimer = 0;
  g.applyKnock(a, 0, 1, 2400, false);
  assert.equal(a.knockVx, 0, '冷却还没过，第二下不应再击飞');
  run(g, 30);
  a.knockVx = 0; a.knockTimer = 0;
  g.applyKnock(a, 0, 1, 2400, false);
  assert.ok(a.knockVy > 0, '冷却过了就恢复击飞');
  // 这个冷却只管锤子，和保龄球撞击自己的受击冷却（knockCd）互不相干：
  // 刚被锤子打过的僵尸，照样吃得到别的僵尸撞过来的伤害；刚被撞过的僵尸，照样能被锤子打飞
  const fly = putShot(g, 119, -300, 10000), target = putShot(g, 150, -300, 10000), bystander = putShot(g, 143, -280, 10000);
  g.applyKnock(target, 0, 1, 2400, false);
  assert.ok(target.pushCd > 0, '锤子击飞应当开始计冷却');
  assert.ok(!(target.knockCd > 0), '锤子击飞的冷却不该占用保龄球撞击的受击冷却');
  const hpBefore = target.hp;
  fly.knockVx = 600; fly.knockVy = 0; fly.knockTimer = 0.3;
  g.updateKnock(fly, 1 / 60);
  assert.ok(target.hp < hpBefore, '刚被锤子打过的僵尸也应当吃保龄球撞击伤害');
  assert.equal(bystander.knockCd, 0.25, '被撞的僵尸进入保龄球自己的受击冷却');
  bystander.knockVx = 0; bystander.knockTimer = 0;
  g.applyKnock(bystander, 1, 0, 2400, false);
  assert.ok(bystander.knockVx > 0, '刚被撞过的僵尸也应当能被锤子打飞');
});

test('甩鞭按「每秒」算转向和提速：同样的匀速画圈，帧率高低都不触发', () => {
  // 每秒转 20.4 弧度、速度稳定在 3300 的画圈动作，分别用 60、30、24 帧/秒跑同一套动作。
  // 以前按「一帧」算：24 帧/秒时一帧转 49°，超过 44° 的门槛，匀速画圈也每 0.65 秒触发一次甩鞭（顿帧 + 震屏）
  for (const fps of [60, 30, 24]) {
    const g = makeWorld(105);
    g.holding = true;
    g.prevCoreSpeed = 3300;
    g.prevCoreDir = { x: 1, y: 0 };
    let primes = 0;
    for (let i = 0; i < fps * 4; i++) {
      const ang = i * 20.4 / fps;
      g.coreSpeed = 3300;
      g.core.vx = Math.cos(ang) * 3300; g.core.vy = Math.sin(ang) * 3300;
      g.updateWhip(1 / fps);
      primes += g.events.filter(e => e.type === 'whipPrime').length;
      g.events.length = 0;
    }
    assert.equal(primes, 0, fps + ' 帧/秒下匀速画圈不应触发甩鞭');
  }
});

test('手感回归：摇杆原地抡 100 局，僵尸不会「打不动」', { timeout: 180000 }, () => {
  // 与 tools/swingsim.mjs 同一个机器人：零天赋、普通难度、屏幕中心附近转圈、升级时均匀点
  const RANK = { common: 1, rare: 2, epic: 3, legendary: 4 };
  const pick = g => g.choices.slice().sort((a, c) => g.lv(a.id) - g.lv(c.id) || RANK[c.rarity] - RANK[a.rarity])[0].id;
  const BOSS = ['boss_power', 'boss_reach', 'boss_vital', 'boss_nova', 'boss_swift', 'boss_magnet'];
  const runs = 100;
  let waves = 0, kills = 0, bosses = 0;
  for (let seed = 1; seed <= runs; seed++) {
    const g = new Swing({ seed, field: SCREEN, world: { seed: 1 }, talents: {}, difficulty: 'normal' });
    g.walkScale = 390 / 375;
    for (let i = 0; g.state !== 'over' && i < 60 * 60 * 20; i++) {
      if (g.state === 'levelup') g.pickRelic(pick(g));
      else if (g.state === 'bossChoice') g.pickBossRelic(BOSS.find(id => g.choices.indexOf(id) >= 0) || g.choices[0]);
      else g.setStick(Math.cos(i * 0.34) * 54, Math.sin(i * 0.34) * 54);
      g.update(1 / 60);
      g.events.length = 0;
    }
    waves += g.wave; kills += g.stats.kills; bosses += g.stats.bosses;
  }
  // 「打不动」的那一版：平均 14.1 波、每局击杀 207、僵尸王每局只打掉 0.9 颗
  assert.ok(waves / runs >= 22, '平均只到第 ' + (waves / runs).toFixed(1) + ' 波');
  assert.ok(kills / runs >= 800, '每局平均只击杀 ' + Math.round(kills / runs) + ' 只');
  assert.ok(bosses / runs >= 4, '僵尸王每局平均只打掉 ' + (bosses / runs).toFixed(2) + ' 颗');
});

test('新武器流派：点按飞剑穿透往返二次斩击、回旋战刃悬停漩涡聚金、星环圣刃扩环雷暴', () => {
  // 1) 青霄飞剑：点按发射穿透僵尸，飞抵终点旋斩再飞回造成第二次伤害
  const sw = new Swing({ seed: 701, field: SCREEN, world: { seed: 1 }, weaponType: 'sword', effect: 'sword' });
  sw.toSpawn = 0; sw.goldAt = -1; sw.grace = 0; sw.lives = 99;
  const target = { id: 9001, x: sw.pivot.x + 120, y: sw.pivot.y, vx: 0, vy: 0, hp: 1000, maxHp: 1000, r: 18, boss: false, dead: false, hue: 40, hitFlash: 0, born: 0, baseSpeed: 0 };
  const far = { id: 9002, x: sw.pivot.x + 185, y: sw.pivot.y, vx: 0, vy: 0, hp: 1000, maxHp: 1000, r: 18, boss: false, dead: false, hue: 40, hitFlash: 0, born: 0, baseSpeed: 0 };
  sw.shots = [target, far];
  sw.events.length = 0;
  assert.equal(sw.fireAt(sw.pivot.x + 220, sw.pivot.y), true);
  assert.ok(sw.events.some(e => e.type === 'swordFire'), '发射飞剑应当抛出 swordFire 事件');
  assert.equal(sw.projectiles.length, 1);
  // 推进足够帧让飞剑飞出穿透两只僵尸并飞回主角身边归鞘
  let outHp = 1000;
  for (let i = 0; i < 65; i++) {
    sw.update(1 / 60);
    if (i === 12) outHp = target.hp;
  }
  assert.ok(outHp < 1000 && far.hp < 1000, '飞剑去程应当穿透沿途两只僵尸');
  assert.ok(target.hp < outHp, '飞剑回鞘途应当造成第二次斩击伤害');
  assert.equal(sw.projectiles.length, 0, '飞剑应当顺利飞回主角身边归鞘');

  // 2) 回旋战刃：飞抵终点悬停绞杀并磁吸金币，★3 漩涡卷拢僵尸
  const gl = new Swing({ seed: 702, field: SCREEN, world: { seed: 1 }, weaponType: 'boomerang', effect: 'gale', ballStar: 3 });
  gl.toSpawn = 0; gl.goldAt = -1; gl.grace = 0; gl.lives = 99;
  const gTarget = { id: 9101, x: gl.pivot.x + 200, y: gl.pivot.y, vx: 0, vy: 0, hp: 1000, maxHp: 1000, r: 18, boss: false, dead: false, hue: 40, hitFlash: 0, born: 0, baseSpeed: 0 };
  gl.shots = [gTarget];
  gl.coins = [{ x: gl.pivot.x + 150, y: gl.pivot.y, vx: 0, vy: 0, value: 1, done: false, age: 0, pull: false }];
  assert.equal(gl.fireAt(gl.pivot.x + 200, gl.pivot.y), true);
  for (let i = 0; i < 95; i++) gl.update(1 / 60);
  assert.ok(gTarget.hp < 960, '回旋战刃应当击中目标');
  assert.equal(gl.projectiles.length, 0, '回旋战刃应当自动飞回手中');

  // 3) 星环圣刃：点按触发扩环爆发与 ★3 滞留雷暴残环
  const ob = new Swing({ seed: 703, field: SCREEN, world: { seed: 1 }, weaponType: 'orbit', effect: 'shock', ballStar: 3 });
  ob.toSpawn = 0; ob.goldAt = -1; ob.grace = 0; ob.lives = 99;
  const oTarget = { id: 9201, x: ob.pivot.x + 140, y: ob.pivot.y, vx: 0, vy: 0, hp: 1000, maxHp: 1000, r: 18, boss: false, dead: false, hue: 40, hitFlash: 0, born: 0, baseSpeed: 0 };
  ob.shots = [oTarget];
  ob.events.length = 0;
  assert.equal(ob.fireAt(ob.pivot.x + 140, ob.pivot.y), true);
  assert.ok(ob.events.some(e => e.type === 'orbitBurst'));
  assert.equal(ob.orbitRings.length, 1, '★3 星环扩环应当留下滞留雷暴残环');
  for (let i = 0; i < 45; i++) ob.update(1 / 60);
  assert.ok(oTarget.hp < 1000, '星环圣刃与残环应当击中周围僵尸');
  assert.ok(ob.orbitBlades.length >= 3);

  // 4) 苍穹雷杖：瞬发穿透雷光束，双锤变三连扇形激光，★3 追加天罚落雷
  const bm = new Swing({ seed: 704, field: SCREEN, world: { seed: 1 }, weaponType: 'beam', effect: 'shock', ballStar: 3 });
  bm.toSpawn = 0; bm.goldAt = -1; bm.grace = 0; bm.lives = 99;
  const b1 = { id: 9301, x: bm.pivot.x + 120, y: bm.pivot.y, vx: 0, vy: 0, hp: 1000, maxHp: 1000, r: 18, boss: false, dead: false, hue: 40, hitFlash: 0, born: 0, baseSpeed: 0 };
  const b2 = { id: 9302, x: bm.pivot.x + 280, y: bm.pivot.y, vx: 0, vy: 0, hp: 1000, maxHp: 1000, r: 18, boss: false, dead: false, hue: 40, hitFlash: 0, born: 0, baseSpeed: 0 };
  bm.shots = [b1, b2];
  bm.events.length = 0;
  assert.equal(bm.fireAt(bm.pivot.x + 300, bm.pivot.y), true);
  assert.ok(bm.events.some(e => e.type === 'beamFire'));
  assert.equal(bm.beams.length, 1);
  assert.ok(b1.hp < 1000 && b2.hp < 1000, '雷光束应当无延迟穿透沿途全部僵尸');
  assert.ok(bm.skyStrikes.length >= 1, '★3 苍穹雷杖应当额外触发天罚落雷');
  bm.addTwin();
  bm.fireAt(bm.pivot.x + 300, bm.pivot.y);
  assert.equal(bm.beams.length, 4, '拿双锤后雷光束应当齐射三道扇形激光');

  // 5) 哨卫浮游炮：自动索敌开火、点按标记集火加速、★3 第 5 发追踪冰爆导弹
  const dr = new Swing({ seed: 705, field: SCREEN, world: { seed: 1 }, weaponType: 'drone', effect: 'frost', ballStar: 3 });
  dr.toSpawn = 0; dr.goldAt = -1; dr.grace = 0; dr.lives = 99;
  const dTgt = { id: 9401, x: dr.pivot.x + 150, y: dr.pivot.y, vx: 0, vy: 0, hp: 1000, maxHp: 1000, r: 18, boss: false, dead: false, hue: 40, hitFlash: 0, born: 0, baseSpeed: 0 };
  dr.shots = [dTgt];
  assert.equal(dr.fireAt(dTgt.x, dTgt.y), true);
  assert.ok(dr.focusMark, '点按应当放置集火信标');
  for (let i = 0; i < 110; i++) dr.update(1 / 60);
  assert.ok(dr.drones.length >= 2, '浮游炮数量应 >= 2');
  assert.ok(dTgt.hp < 960, '浮游炮自动索敌寒霜弹与冰爆导弹应当持续造成伤害');

  // 6) 爆裂震雷器：点按布雷、连环引爆与主动震荡波、★3 留下焦土
  const mn = new Swing({ seed: 706, field: SCREEN, world: { seed: 1 }, weaponType: 'mine', effect: 'burn', ballStar: 3 });
  mn.toSpawn = 0; mn.goldAt = -1; mn.grace = 0; mn.lives = 99;
  const mTgt = { id: 9501, x: mn.pivot.x + 160, y: mn.pivot.y, vx: 0, vy: 0, hp: 1000, maxHp: 1000, r: 18, boss: false, dead: false, hue: 40, hitFlash: 0, born: 0, baseSpeed: 0 };
  mn.shots = [mTgt];
  assert.equal(mn.fireAt(mn.pivot.x + 150, mn.pivot.y), true);
  assert.equal(mn.fireAt(mn.pivot.x + 185, mn.pivot.y), true);
  assert.equal(mn.mines.length, 2, '应当成功布设 2 枚感应地雷');
  // 点按主角自身主动震荡波引爆全部地雷
  assert.equal(mn.fireAt(mn.pivot.x, mn.pivot.y), true);
  assert.equal(mn.mines.length, 0, '主动震荡波应当连环引爆场上全部地雷');
  assert.ok(mTgt.hp < 960, '连环地雷爆炸应当重创目标');
  assert.ok(mn.mineFires.length >= 1, '★3 爆裂震雷器应当留下灼烧焦土');
});

test('手感优化：飞剑彻底取消拖动自动追踪、点按绝杀与长按普通分层、地雷满雷不误爆', () => {
  // 1) 飞剑：拖动走位绝不自动发射追踪剑（只靠护体剑圈自保）；
  //    新鲜点按射出 empowered 绝杀飞剑（无扇角偏移，直达落点 + 准星），
  //    原地长按仅发射普通飞剑（empowered: false，带轻微扇角）
  const sw = new Swing({ seed: 801, field: SCREEN, world: { seed: 1 }, weaponType: 'sword', effect: 'sword', ballStar: 0 });
  sw.toSpawn = 0; sw.goldAt = -1; sw.grace = 0; sw.lives = 99;
  sw.shots = [{ id: 1, x: sw.pivot.x + 180, y: sw.pivot.y, vx: 0, vy: 0, hp: 500, maxHp: 500, r: 18, boss: false, dead: false, hue: 40, hitFlash: 0, born: 0, baseSpeed: 0 }];
  sw.setAltMove(-50, 0);
  assert.equal(sw.fireAuto(), false, '飞剑拖动走位不应再自动发射追踪飞剑');
  assert.equal(sw.projectiles.length, 0, '未手动点按时飞剑槽应全部保留');
  assert.equal(sw.fireAt(sw.pivot.x + 260, sw.pivot.y - 40), true, '手动点按可立刻射出绝杀飞剑');
  assert.equal(sw.projectiles[0].empowered, true, '新鲜点按飞剑应带 empowered 绝杀强化');
  assert.ok(sw.tapMarks.length >= 1, '手动点按应产生准星锁敌反馈');
  // 原地长按只射出普通飞剑（不享绝杀强化），且带轻微扇角避免重叠
  const sw2 = new Swing({ seed: 803, field: SCREEN, world: { seed: 1 }, weaponType: 'sword', effect: 'sword', ballStar: 0 });
  sw2.fireAt(sw2.pivot.x + 220, sw2.pivot.y, { hold: true });
  sw2.fireAt(sw2.pivot.x + 220, sw2.pivot.y, { hold: true });
  assert.equal(sw2.projectiles[0].empowered, false, '原地长按不应触发点按绝杀强化');
  assert.equal(sw2.projectiles[1].empowered, false, '原地长按连发不应触发点按绝杀强化');
  assert.notEqual(sw2.projectiles[0].ang, sw2.projectiles[1].ang, '按住连发飞剑应带轻微扇角');

  // 2) 地雷自动拖走位到达 mineMax 时不误爆雷阵
  const mn = new Swing({ seed: 802, field: SCREEN, world: { seed: 1 }, weaponType: 'mine', effect: 'burn', ballStar: 0 });
  mn.toSpawn = 0; mn.goldAt = -1; mn.grace = 0; mn.lives = 99;
  for (let i = 0; i < mn.mineMax; i++) {
    assert.equal(mn.fireAt(mn.pivot.x + 80 + i * 60, mn.pivot.y, { allowDetonate: false }), true);
  }
  assert.equal(mn.mines.length, mn.mineMax);
  mn.shots = [{ id: 2, x: mn.pivot.x - 140, y: mn.pivot.y, vx: 0, vy: 0, hp: 500, maxHp: 500, r: 18, boss: false, dead: false, hue: 40, hitFlash: 0, born: 0, baseSpeed: 0 }];
  assert.equal(mn.fireAuto(), false, '自动布雷满上限时不应误触发全引爆');
  assert.equal(mn.mines.length, mn.mineMax, '原有雷阵应保持完好');
  assert.equal(mn.fireAt(mn.pivot.x, mn.pivot.y), true, '玩家手动点按自身仍可主动引爆');
  assert.equal(mn.mines.length, 0);
});

test('七大流派满屏大招：万剑归宗等清屏破壳、自然充能、广告解锁上限与未看完保护', () => {
  const types = ['flail', 'sword', 'boomerang', 'orbit', 'beam', 'drone', 'mine'];
  for (const wt of types) {
    const g = new Swing({ seed: 901, field: SCREEN, world: { seed: 1 }, weaponType: wt });
    g.toSpawn = 0; g.goldAt = -1; g.grace = 0; g.lives = 5;
    // 放入铁锅尸与普通尸及敌方酸液弹
    const z1 = { id: 1, x: g.pivot.x + 80, y: g.pivot.y, vx: 0, vy: 0, hp: 20, maxHp: 20, r: 16, shell: 2, maxShell: 2, boss: false, dead: false, hue: 40, hitFlash: 0, born: 0, baseSpeed: 0 };
    const z2 = { id: 2, x: g.pivot.x - 100, y: g.pivot.y + 40, vx: 0, vy: 0, hp: 20, maxHp: 20, r: 16, shell: 0, maxShell: 0, boss: false, dead: false, hue: 40, hitFlash: 0, born: 0, baseSpeed: 0 };
    g.shots = [z1, z2];
    g.enemyShots = [{ x: g.pivot.x + 40, y: g.pivot.y, px: 0, py: 0, vx: -50, vy: 0, r: 10, deflected: false, life: 3, dead: false }];
    assert.equal(g.castUltimate(), false, wt + ' 无充能时不应释放大招');
    // 广告解锁 1 次大招
    assert.equal(g.grantUltAd(), true);
    assert.equal(g.ultCharges, 1);
    assert.equal(g.ultAdLeft, 1);
    assert.equal(g.castUltimate(), true, wt + ' 解锁后应当成功释放大招');
    assert.equal(g.enemyShots.length, 0, wt + ' 大招应清空敌方弹幕');
    assert.equal(z1.shell, 0, wt + ' 大招应瞬时震碎全场铁锅');
    assert.ok(g.shield > 0.5, wt + ' 大招施放期间应提供短暂保护');
    assert.equal(g.stats.ults, 1);
    // 推进大招完整持续时间
    for (let i = 0; i < 140; i++) g.update(1 / 60);
    assert.equal(g.ultActive, null, wt + ' 大招结束后应复位状态');
    assert.ok(g.stats.kills >= 1, wt + ' 满屏大招应当击杀场上僵尸');
    // 验证每局广告次数上限
    assert.equal(g.grantUltAd(), true);
    assert.equal(g.grantUltAd(), false, '超过每局广告上限后不应继续发奖');
    // 验证击杀自然充能
    g.ultCharges = 0; g.ultCharge = 0;
    g.addUltCharge(100);
    assert.equal(g.ultCharges, 1, '自然充能满 100 应获得 1 次大招');
  }
});
