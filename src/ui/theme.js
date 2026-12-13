// 设计令牌：所有颜色、字号、圆角都从这里取。依据 _research/ui-design.md。

export const C = {
  // 夜空：主页、列表页和对局共用。菜单页原来的深棕色木板是早期弹珠玩法留下的，已经不用了
  skyTop: '#0b1026',
  skyMid: '#151a3a',
  skyBottom: '#2a1c30',
  panel: '#252d66',
  panelDark: '#12173c',
  panelDeep: '#0b0f2a',
  panelEdge: '#3d4a9c',
  woodDark: '#2b1a10',
  wood: '#4a2c18',
  woodLight: '#7a4a26',
  brass: '#c9962e',
  brassLight: '#f3cf6d',
  brassDark: '#7a5512',
  cream: '#fff3d6',
  creamDim: '#d9c39b',
  felt: '#14202a',
  glass: '#1d3340',
  ink: '#120c08',
  hpGreen: '#6fd66b',
  critRed: '#ff5a4e',
  healRed: '#ff6b6b',
  gemBlue: '#5cc8ff',
  xpTeal: '#3fd0c9',
  rarity: { common: '#b9b3a6', rare: '#58b7ff', epic: '#c47bff', legendary: '#ffb03a' },
  rarityName: { common: '普通', rare: '稀有', epic: '史诗', legendary: '传奇' },
};

export const FONT = '"PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';

// 以 375 宽为基准的缩放系数：字号与间距随屏宽等比变化
export function scaleOf(w) { return Math.max(0.85, Math.min(1.25, w / 375)); }
export const font = (px, weight, s) => (weight || 400) + ' ' + Math.round(px * (s == null ? 1 : s)) + 'px ' + FONT;

export const RADIUS = { button: 10, panel: 16, full: 999 };

export const EASE_MS = { press: 80, release: 200, panelIn: 300 };
