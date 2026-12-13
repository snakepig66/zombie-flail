// 《向僵尸抡锤》的消融模拟：逐项关掉新加的规则，看每一项各自把难度推高了多少。
// 调数值时用：node tools/ablate.mjs [局数=100] [天赋等级=0]
// 做法是在进程里直接改 SWING 常量（不改源文件），所以跑完不会留下任何副作用。

import { Swing } from '../src/game/swing.js';
import { SWING } from '../src/game/data.js';

const runs = Number(process.argv[2] || 100);
const talentLv = Number(process.argv[3] || 0);
const FIELD = { left: 23.6, right: 366.4, top: 175.4, bottom: 774 };
const talents = {};
if (talentLv > 0) for (const id of ['sharp', 'balls', 'life', 'gold', 'bounce', 'luck']) talents[id] = talentLv;
const cx = (FIELD.left + FIELD.right) / 2, cy = FIELD.top + (FIELD.bottom - FIELD.top) * 0.52;
const RANK = { common: 1, rare: 2, epic: 3, legendary: 4 };
const spread = g => g.choices.slice().sort((a, b) => g.lv(a.id) - g.lv(b.id) || RANK[b.rarity] - RANK[a.rarity])[0].id;
// 僵尸王强化的偏好顺序：认真玩的玩家会先拿直接加伤害的，再拿爆发和容错
const BOSS_ORDER = ['boss_power', 'boss_reach', 'boss_vital', 'boss_nova', 'boss_swift', 'boss_magnet'];
const prefer = g => BOSS_ORDER.find(id => g.choices.indexOf(id) >= 0) || g.choices[0];

const BASE = JSON.parse(JSON.stringify(SWING));
const OFF = () => { SWING.splitWave = 999; SWING.dashWave = 999; SWING.bossMinions = 0; SWING.goldWave = 999; };

// 每个方案：进入前把 SWING 改成什么样，以及僵尸王强化怎么选
const SCENARIOS = [
  { name: '全部新规则', set: () => {}, boss: prefer },
  { name: '关掉寄生僵尸', set: () => { SWING.splitWave = 999; }, boss: prefer },
  { name: '关掉狂奔僵尸', set: () => { SWING.dashWave = 999; }, boss: prefer },
  { name: '关掉僵尸王召唤', set: () => { SWING.bossMinions = 0; }, boss: prefer },
  { name: '关掉钱袋僵尸', set: () => { SWING.goldWave = 999; }, boss: prefer },
  { name: '关掉暴走', set: () => { SWING.overdriveTime = 0; }, boss: prefer },
  { name: '僵尸王强化固定力量觉醒', set: () => {}, boss: () => 'boss_power' },
  { name: '全部关掉', set: OFF, boss: prefer },
  { name: '全部关掉 + 僵尸王不减速', set: () => { OFF(); SWING.bossSpeed = 1; }, boss: prefer },
  { name: '全部关掉 + 僵尸王固定力量觉醒', set: OFF, boss: () => 'boss_power' },
];

function restore() {
  for (const k of Object.keys(BASE)) SWING[k] = BASE[k];
}

function play(seed, boss) {
  const g = new Swing({ seed, field: FIELD, talents });
  let i = 0;
  while (g.state !== 'over' && i++ < 60 * 60 * 20) {
    if (g.state === 'levelup') g.pickRelic(spread(g));
    else if (g.state === 'bossChoice') {
      const id = boss(g);
      if (!g.pickBossRelic(id)) g.pickBossRelic(g.choices[0]);
    } else g.setPivot(cx + Math.cos(i * 0.34) * 54, cy + Math.sin(i * 0.34) * 54);
    g.update(1 / 60);
    g.events.length = 0;
  }
  return { cleared: g.cleared, wave: g.wave, overdrives: g.overdrives, stuck: g.state !== 'over', coins: g.coinCount };
}

console.log('局数 ' + runs + '，天赋等级 ' + talentLv + '，点法：均匀点');
for (const sc of SCENARIOS) {
  restore();
  sc.set();
  let cleared = 0, waves = 0, od = 0, stuck = 0, coins = 0;
  for (let seed = 1; seed <= runs; seed++) {
    const r = play(seed, sc.boss);
    if (r.cleared) cleared++;
    if (r.stuck) stuck++;
    waves += r.wave; od += r.overdrives; coins += r.coins;
  }
  console.log(
    sc.name.padEnd(14, '　') + ' 通关率 ' + (cleared / runs * 100).toFixed(0).padStart(3) + '%'
    + '  平均第 ' + (waves / runs).toFixed(1).padStart(4) + ' 波'
    + '  暴走 ' + (od / runs).toFixed(1) + ' 次'
    + '  金币 ' + (coins / runs).toFixed(0)
    + (stuck ? '  卡死 ' + stuck + ' 局' : ''),
  );
}
restore();
