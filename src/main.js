// 游戏入口：组装平台、存档、音效、场景，并启动主循环。
// 微信小游戏的打包产物和浏览器调试页都调用同一个 boot()。

import { App } from './core/app.js';
import { Sound } from './core/sound.js';
import { Music } from './core/music.js';
import { Save } from './core/save.js';
import { ADS } from './core/ads.config.js';
import { Assets } from './core/assets.js';
import { Meta } from './game/meta.js';
import './game/metaDaily.js';
import { parseChallenge, buildChallengeQuery, acceptChallenge, challengeTitle } from './game/challenge.js';
import { Home } from './scenes/home.js';
import { SwingScene } from './scenes/swing.js';
import { Talents } from './scenes/talents.js';
import { Balls } from './scenes/balls.js';
import { Quests } from './scenes/quests.js';
import { Achievements } from './scenes/achievements.js';
import { Checkin } from './scenes/checkin.js';
import { Settings } from './scenes/settings.js';
import { Board } from './scenes/board.js';
import { Daily } from './scenes/daily.js';
import { Modes } from './scenes/modes.js';
import { Camp } from './scenes/camp.js';
import { Codex } from './scenes/codex.js';
import { setIconAssets } from './ui/icons.js';

export function boot(platform, opts) {
  const o = opts || {};
  const save = new Save(platform);
  const sound = new Sound(platform);
  sound.enabled = save.data.settings.sfx;
  const music = new Music(platform);
  music.enabled = save.data.settings.music;
  const meta = new Meta(save);
  const app = new App(platform, { sound, music, save });
  app.meta = meta;
  // 图片素材：后台加载，不等它。加载好之前画面用程序化画法，加载好之后自动换成贴图
  const assets = new Assets(platform, o.assetBase);
  app.assets = assets;
  assets.load();
  setIconAssets(assets);
  // 广告位：优先用启动时传入的配置，否则用 ads.config.js 里的默认值。
  // 启动参数里带 ad=1 时启用测试广告位，方便在开发工具和真机上调试复活与翻倍的流程。
  const q = platform.launchQuery() || {};
  const testAds = q.ad === '1' || o.testAds === true ? { rewarded: 'test-rewarded', interstitial: 'test-interstitial' } : {};
  app.ads = Object.assign({}, ADS, testAds, o.ads || {});
  app.register('home', new Home());
  // 对局场景：名字沿用 play，主页、排行榜与测试都通过这个名字进入对局
  app.register('play', new SwingScene());
  app.register('talents', new Talents());
  app.register('balls', new Balls());
  app.register('quests', new Quests());
  app.register('achievements', new Achievements());
  app.register('checkin', new Checkin());
  app.register('settings', new Settings());
  app.register('board', new Board());
  app.register('daily', new Daily());
  app.register('modes', new Modes());
  app.register('camp', new Camp());
  app.register('codex', new Codex());
  platform.configAds(app.ads);
  // 好友挑战：从分享卡片点进来时，启动参数里带着对方的波次和那一局的种子。
  // 记进存档，主页会弹出挑战横幅；接受后用同一个种子打一局，超过对方的波次就算赢。
  const takeChallenge = query => {
    const ch = parseChallenge(query);
    if (!ch) return false;
    if (acceptChallenge(save, ch, Date.now())) save.save();
    return true;
  };
  takeChallenge(q);
  // 被动分享（右上角菜单）：带上自己的最高纪录，以及打出它的那一局的种子
  platform.setupShare(() => {
    const d = save.data;
    const card = d.bestWave > 0 && d.bestSeed
      ? { title: challengeTitle(d.bestWave), query: buildChallengeQuery(d.bestWave, d.bestSeed) }
      : meta.shareCard();
    card.imageUrl = assets.path('share_card');
    return card;
  });
  // 切到后台时停掉背景音乐，并把还没落盘的存档写掉（lastSeen 也顺带更新，离线奖励按真实离开时间算）
  platform.onHide(() => {
    music.pause();
    save.save();
  });
  platform.onShow(res => {
    music.resume();
    // 游戏在后台时又从分享卡片点进来：同样接收挑战，并让主页重新弹出横幅
    if (res && takeChallenge(res.query) && app.currentName === 'home') app.go('home');
  });
  app.start('home');
  return app;
}
