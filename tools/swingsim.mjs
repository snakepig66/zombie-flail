// 《向僵尸抡锤》的数值模拟：让机器人站在场地中央画圈抡链锤，跑很多局，用来检查难度曲线与卡死。
// 用法：node tools/swingsim.mjs [局数=200] [天赋等级=0] [点法=spread|random|first] [场地=world|rect] [拇指=mid|low] [操作=direct|stick|kite]
//   操作   direct 手指直接按住画圈（默认）
//          stick  摇杆原地转圈：推杆离底座 54 像素，和直接按住画的圈一样大
//          kite   摇杆边走边抡：推杆转圈的同时整体偏向一侧，带着脑子绕大圈（用来检查「能一直走」会不会把难度打穿）
//   world  对局实际用的场地：比屏幕大的不规则椭圆，镜头跟着脑子走（默认）
//   rect   旧的矩形场地，只用来对照「换成大场地后难度变了多少」
//   拇指   手指画圈的圆心在屏幕上的高度：mid 屏幕中部（旧的矩形场地的中心），low 屏幕下部（单手握持的常见位置）
//   spread  均匀点：优先选等级最低的强化，等级相同选稀有度高的（当作「认真玩的普通玩家」）
//   random  随机点：每次随手点一项
//   first   永远点列表里的第一项
import { Swing } from '../src/game/swing.js';
import { SWING, TALENTS } from '../src/game/data.js';

const runs = Number(process.argv[2] || 200);
const talentLv = Number(process.argv[3] || 0);
const mode = process.argv[4] || 'spread';
const arena = process.argv[5] || 'world';
const thumb = process.argv[6] || 'mid';
const control = process.argv[7] || 'direct';
const diff = process.argv[8] || 'normal';
if (['direct', 'stick', 'kite'].indexOf(control) < 0) { console.log('未知操作：' + control + '（可选 direct / stick / kite）'); process.exit(2); }
// 屏幕 390×844；机器人像真人一样在屏幕中心附近画圈
const SCREEN = { left: 0, right: 390, top: 0, bottom: 844 };
const cx = 195, cy = thumb === 'low' ? 600 : 475;
const talents = {};
if (talentLv > 0) for (const t of TALENTS) talents[t.id] = talentLv;

const RANK = { common: 1, rare: 2, epic: 3, legendary: 4 };
// 僵尸王强化的偏好顺序：认真玩的玩家会先拿直接加伤害的，再拿爆发和容错
const BOSS_ORDER = ['boss_power', 'boss_reach', 'boss_vital', 'boss_nova', 'boss_swift', 'boss_magnet'];
const POLICIES = {
  spread: g => g.choices.slice().sort((a, b) => g.lv(a.id) - g.lv(b.id) || RANK[b.rarity] - RANK[a.rarity])[0].id,
  random: g => g.choices[Math.floor(Math.random() * g.choices.length)].id,
  first: g => g.choices[0].id,
};
// 僵尸王二选一：按偏好挑；随手点的玩家则随便挑一项
const BOSS_POLICIES = {
  spread: g => BOSS_ORDER.find(id => g.choices.indexOf(id) >= 0) || g.choices[0],
  random: g => g.choices[Math.floor(Math.random() * g.choices.length)],
  first: g => g.choices[0],
};
const pick = POLICIES[mode];
const pickBoss = BOSS_POLICIES[mode];
if (!pick) { console.log('未知点法：' + mode + '（可选 spread / random / first）'); process.exit(2); }

let cleared = 0, waves = 0, kills = 0, combos = 0, coins = 0, stuck = 0, deepest = 0, secs = 0, bossKills = 0, bossLeaks = 0, overdrives = 0;
for (let seed = 1; seed <= runs; seed++) {
  const g = arena === 'rect'
    ? new Swing({ seed, field: { left: 23.6, right: 366.4, top: 175.4, bottom: 774 }, talents, difficulty: diff })
    : new Swing({ seed, field: SCREEN, world: { seed: 1 }, talents, difficulty: diff });
  g.walkScale = 390 / 375;
  let i = 0;
  // 无尽模式没有「通关」这个终点：一局只会以失败结束
  while (g.state !== 'over' && i++ < 60 * 60 * 20) {
    if (g.state === 'levelup') g.pickRelic(pick(g));
    else if (g.state === 'bossChoice') g.pickBossRelic(pickBoss(g));
    else if (control === 'stick') g.setStick(Math.cos(i * 0.34) * 54, Math.sin(i * 0.34) * 54);
    else if (control === 'kite') {
      // 推杆整体偏向一个方向（绕得慢，0.6 弧度/秒），同时在上面转圈：脑子绕着大圈走，链锤照常抡
      const th = i / 60 * 0.6, ph = i * 0.34, R = SWING.stickRadius * 390 / 375;
      const u = 0.6 * R + 0.3 * R * Math.cos(ph), v = 0.3 * R * Math.sin(ph);
      g.setStick(u * Math.cos(th) - v * Math.sin(th), u * Math.sin(th) + v * Math.cos(th));
    }
    else if (arena === 'rect') g.setPivot(cx + Math.cos(i * 0.34) * 54, 486.7 + Math.sin(i * 0.34) * 54);
    else g.setPointer(cx + Math.cos(i * 0.34) * 54, cy + Math.sin(i * 0.34) * 54);
    g.update(1 / 60);
    g.events.length = 0;
  }
  if (g.state !== 'over') stuck++;
  // 撑过第 SWING.waves 波算通关
  if (g.cleared) cleared++;
  waves += g.wave; kills += g.stats.kills; combos += g.maxCombo; coins += g.coinCount; secs += i / 60;
  bossKills += g.stats.bosses; bossLeaks += g.stats.bossLeaks; overdrives += g.overdrives;
  deepest = Math.max(deepest, g.wave);
}
const NAME = { spread: '均匀点', random: '随机点', first: '永远点第一项' };
const CONTROL = { direct: '直接按住', stick: '摇杆原地抡', kite: '摇杆边走边抡' };
console.log('局数 ' + runs + '，天赋等级 ' + talentLv + '，难度：' + diff + '，点法：' + NAME[mode] + '，场地：' + (arena === 'rect' ? '矩形（旧的）' : '大椭圆（现用）') + '，拇指：' + (thumb === 'low' ? '屏幕下部' : '屏幕中部') + '，操作：' + CONTROL[control]);
console.log('通关率 ' + (cleared / runs * 100).toFixed(0) + '%，平均到达第 ' + (waves / runs).toFixed(1) + ' 波，最深第 ' + deepest + ' 波');
console.log('平均每局 ' + (secs / runs / 60).toFixed(1) + ' 分钟，平均击杀 ' + (kills / runs).toFixed(0) + '，平均最高连击 ' + (combos / runs).toFixed(1) + '，平均金币 ' + (coins / runs).toFixed(0));
console.log('僵尸王：每局打掉 ' + (bossKills / runs).toFixed(2) + ' 颗、漏掉 ' + (bossLeaks / runs).toFixed(2) + ' 颗；每局暴走 ' + (overdrives / runs).toFixed(1) + ' 次');
console.log('卡死或超时的局：' + (stuck ? stuck + ' 局' : '无'));
