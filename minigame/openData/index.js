// 开放数据域：读取好友的最高波数，并把排行榜画到共享画布上。
// 微信规定好友数据只能在这个隔离环境里读取，主域只能拿到这里画好的画布。

// 配色与主域保持一致：深夜星空 + 黄铜
var C = {
  brass: '#c9962e', brassLight: '#f3cf6d', cream: '#fff3d6', creamDim: '#d9c39b', ink: '#120c08',
  silver: '#d7dde8', bronze: '#d08a5a',
};
var FONT = '"PingFang SC", "Microsoft YaHei", sans-serif';

// 画布的尺寸与主域屏幕一致
function fit() {
  // 新版基础库推荐 getWindowInfo，旧版退回到 getSystemInfoSync
  var info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
  var canvas = wx.getSharedCanvas();
  var dpr = Math.min(info.pixelRatio || 1, 2);
  canvas.width = info.windowWidth * dpr;
  canvas.height = info.windowHeight * dpr;
  var ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx: ctx, w: info.windowWidth, h: info.windowHeight };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// 图标底座：深色圆盘加一圈彩色描边，可选外发光
function medallion(ctx, x, y, r, color, glow) {
  if (glow) {
    var gl = ctx.createRadialGradient(x, y, r * 0.4, x, y, r * 1.9);
    gl.addColorStop(0, glow);
    gl.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gl;
    ctx.fillRect(x - r * 1.9, y - r * 1.9, r * 3.8, r * 3.8);
  }
  var g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.4, r * 0.1, x, y, r);
  g.addColorStop(0, 'rgba(58,70,150,0.95)');
  g.addColorStop(1, 'rgba(8,10,32,0.95)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.2, r * 0.09);
  ctx.stroke();
}

// 画一个头像：读不到图片时画一个带首字的圆形
function drawAvatar(ctx, url, name, x, y, r) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = C.brass;
  ctx.fill();
  ctx.clip();
  if (url) {
    var img = wx.createImage();
    img.onload = function () {
      // 图片加载完成后重画一次
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(img, x - r, y - r, r * 2, r * 2);
      ctx.restore();
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(201,150,46,0.85)';
      ctx.lineWidth = 2;
      ctx.stroke();
    };
    img.src = url;
  }
  ctx.fillStyle = '#0b0f2a';
  ctx.font = '900 ' + Math.round(r) + 'px ' + FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name ? name.charAt(0) : '?', x, y + 1);
  ctx.restore();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(201,150,46,0.85)';
  ctx.lineWidth = 2;
  ctx.stroke();
}

// 一行好友。y 是这一行的上沿
function row(ctx, item, i, side, w, rowH) {
  var y = i * rowH;
  var rank = i + 1;
  var isMe = !!item.isMe;
  // 自己那一行更亮，描边是黄铜色
  var g = ctx.createLinearGradient(0, y + 4, 0, y + rowH - 4);
  g.addColorStop(0, isMe ? '#3a4590' : '#2a3270');
  g.addColorStop(1, isMe ? '#1c2258' : '#141a46');
  ctx.fillStyle = g;
  roundRect(ctx, side, y + 4, w - side * 2, rowH - 8, 12);
  ctx.fill();
  ctx.strokeStyle = isMe ? C.brassLight : 'rgba(201,150,46,0.45)';
  ctx.lineWidth = isMe ? 1.6 : 1;
  ctx.stroke();
  // 名次：前三名是黄铜 / 银 / 铜的徽章
  var cx = side + 24;
  var cy = y + rowH / 2;
  var medal = rank === 1 ? C.brassLight : (rank === 2 ? C.silver : (rank === 3 ? C.bronze : null));
  if (medal) {
    medallion(ctx, cx, cy, 14, medal, rank === 1 ? 'rgba(243,207,109,0.4)' : null);
  } else {
    medallion(ctx, cx, cy, 13, 'rgba(120,128,190,0.5)');
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 ' + (medal ? 15 : 14) + 'px ' + FONT;
  ctx.fillStyle = medal ? C.ink : C.creamDim;
  ctx.fillText(String(rank), cx, cy + 1);
  drawAvatar(ctx, item.avatar, item.name, side + 58, cy, 20);
  // 昵称
  ctx.textAlign = 'left';
  ctx.fillStyle = C.cream;
  ctx.font = '700 15px ' + FONT;
  var name = item.name || '玩家';
  ctx.fillText(name, side + 90, cy + 1);
  if (isMe) {
    ctx.fillStyle = C.brassLight;
    ctx.font = '700 11px ' + FONT;
    ctx.fillText('（我）', side + 94 + ctx.measureText(name).width, cy + 1);
  }
  // 波数
  ctx.textAlign = 'right';
  ctx.fillStyle = isMe ? C.brassLight : C.cream;
  ctx.font = '900 17px ' + FONT;
  ctx.fillText(item.wave > 0 ? '第 ' + item.wave + ' 波' : '还没有纪录', w - side - 16, cy + 1);
}

function draw(list) {
  var f = fit();
  var ctx = f.ctx;
  var w = f.w;
  // 整块画布透明：主域会把它贴在排行榜页面的好友区域上
  ctx.clearRect(0, 0, w, f.h);
  var top = 0;
  var side = Math.max(12, w * 0.04);
  var rowH = 62;
  // 最多显示 20 位好友，超出部分提示还有多少人
  var shown = list.slice(0, 20);
  if (!shown.length) {
    var g = ctx.createLinearGradient(0, top, 0, top + 120);
    g.addColorStop(0, '#252d66');
    g.addColorStop(1, '#12173c');
    ctx.fillStyle = g;
    roundRect(ctx, side, top, w - side * 2, 120, 14);
    ctx.fill();
    ctx.strokeStyle = 'rgba(201,150,46,0.6)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = C.cream;
    ctx.font = '700 15px ' + FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('还没有好友玩过这个游戏', w / 2, top + 48);
    ctx.fillStyle = C.creamDim;
    ctx.font = '400 13px ' + FONT;
    ctx.fillText('分享给好友，看看谁撑得更久', w / 2, top + 76);
    return;
  }
  shown.forEach(function (item, i) {
    row(ctx, item, i, side, w, rowH);
  });
  if (list.length > shown.length) {
    ctx.fillStyle = C.creamDim;
    ctx.font = '400 12px ' + FONT;
    ctx.textAlign = 'center';
    ctx.fillText('还有 ' + (list.length - shown.length) + ' 位好友没有显示', w / 2, top + shown.length * rowH + 16);
  }
}

// 从好友数据里取出指定 key 的分数（主域上报时用的格式是 { wxgame: { score } }）
function readScore(list, key) {
  try {
    for (var i = 0; list && i < list.length; i++) {
      if (list[i].key !== key) continue;
      var inner = JSON.parse(list[i].value);
      return (inner.wxgame && inner.wxgame.score) || 0;
    }
  } catch (e) { /* 数据格式不对时按 0 处理 */ }
  return 0;
}

// 当前要画哪一张榜（'best_wave' 历史最高，或 'daily_YYYY-MM-DD' 每日挑战），以及主域自己的分数
var currentKey = 'best_wave';
var selfScore = null;

function load() {
  wx.getFriendCloudStorage({
    keyList: [currentKey],
    success: function (res) {
      var list = (res.data || []).map(function (u) {
        return { name: u.nickname, avatar: u.avatarUrl, wave: readScore(u.KVDataList, currentKey), isMe: false };
      });
      list.sort(function (a, b) { return b.wave - a.wave; });
      // 好友列表里包含自己，但开放数据域里拿不到自己的 openid，无法直接标出哪一行是自己。
      // 退而求其次：主域把刚上报的分数发过来，列表里恰好只有一行是这个分数时，那一行就是自己；
      // 有好几行同分时无法分辨，谁都不标
      if (typeof selfScore === 'number') {
        var same = list.filter(function (x) { return x.wave === selfScore; });
        if (same.length === 1) same[0].isMe = true;
      }
      draw(list);
    },
    fail: function () { draw([]); },
  });
}

// 主域发来消息后开始绘制
wx.onMessage(function (msg) {
  if (!msg || msg.type !== 'friendScores') return;
  currentKey = typeof msg.key === 'string' && msg.key ? msg.key : 'best_wave';
  selfScore = typeof msg.selfScore === 'number' ? msg.selfScore : null;
  load();
});
