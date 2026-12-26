// 网页版云存档引导：在 game.js 之前运行。
// 1) 先从 /api/save 拉回这个浏览器的云端存档。玩家身份是匿名的：服务端发一个 HttpOnly cookie；
//    浏览器禁用 cookie 时退回 localStorage 里的随机 id，通过 X-Player 头带过去，两边总有一个能用。
// 2) 拉取完成（或超时 / 失败）后再加载 game.js，保证游戏启动时读到的 localStorage 已经是较新的那一份。
// 3) 暴露 window.__zfCloudPush，游戏每次写存档后调用它，把存档防抖推回服务端。
// 这个文件不是 ES module：它要在 game.js 之前同步执行，也要能在不支持可选链等新语法的浏览器里安全降级。

(function () {
  'use strict';

  var KEY = 'marble_realm_save_v1';
  var PID_KEY = 'zf_player_id';
  var script = document.currentScript;
  var apiBase = ((script && script.getAttribute('data-api')) || '/api').replace(/\/+$/, '');
  var gameSrc = script && script.getAttribute('data-game');
  var boot = document.getElementById('boot');
  var player = '';
  var timer = null;
  var loaded = false;
  var pushing = false;
  var pullOk = false;
  var remoteTs = 0;
  var pendingForce = false;

  function store(fn, fallback) {
    try { return fn(); } catch (e) { return fallback; }
  }

  function makeId() {
    var id = '';
    var bytes = new Uint8Array(16);
    if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(bytes);
    else for (var i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    for (var j = 0; j < bytes.length; j++) id += ('0' + bytes[j].toString(16)).slice(-2);
    return id;
  }

  function playerId() {
    if (player) return player;
    var id = store(function () { return localStorage.getItem(PID_KEY); }, '');
    if (!/^[A-Za-z0-9_-]{16,64}$/.test(id || '')) {
      id = makeId();
      store(function () { localStorage.setItem(PID_KEY, id); });
    }
    player = id;
    return id;
  }

  function headers(extra) {
    var h = { 'X-Player': playerId() };
    if (extra) for (var k in extra) h[k] = extra[k];
    return h;
  }

  function readSave() {
    var raw = store(function () { return localStorage.getItem(KEY); }, null);
    if (!raw) return null;
    try { return JSON.parse(raw); } catch (e) { return null; }
  }

  function saveTime(save) {
    var t = save && Number(save.lastSeen);
    return Number.isFinite(t) && t > 0 ? t : 0;
  }

  // 拉取云端存档：云端比本地新才覆盖本地。lastSeen 是存档自己的写入时间，
  // 服务端的 updatedAt 只作为旧存档没有 lastSeen 时的兜底。
  function pull(done) {
    if (typeof fetch !== 'function') { done(); return; }
    var finished = false;
    var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    var timeout = setTimeout(function () { if (ctrl) ctrl.abort(); finish(); }, 2500);

    function finish() {
      if (finished) return;
      finished = true;
      clearTimeout(timeout);
      done();
    }

    fetch(apiBase + '/save', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: headers(),
      signal: ctrl ? ctrl.signal : undefined,
    }).then(function (res) {
      return res.ok ? res.json() : null;
    }).then(function (body) {
      if (!body) { finish(); return; }
      pullOk = true;
      // 服务端认 cookie，返回的 player 才是真正的身份；本地 id 跟着更新，cookie 被清掉时还能接上
      if (/^[A-Za-z0-9_-]{16,64}$/.test(body.player || '')) {
        player = body.player;
        store(function () { localStorage.setItem(PID_KEY, player); });
      }
      var remote = body.save && typeof body.save === 'object' ? body.save : null;
      if (remote) {
        var local = readSave();
        var localTs = saveTime(local);
        var rTs = saveTime(remote) || Number(body.updatedAt) || 0;
        remoteTs = rTs;
        if (!local || rTs > localTs) {
          store(function () { localStorage.setItem(KEY, JSON.stringify(remote)); });
        }
      } else {
        remoteTs = 0;
      }
      finish();
    }).catch(function () { finish(); });
  }

  var forceGen = 0;

  // 把当前 localStorage 里的存档推回云端。keepalive 用于页面隐藏 / 关闭时。
  function push(keepalive) {
    if (typeof fetch !== 'function') return;
    var save = readSave();
    if (!save) return;
    var sendForce = pendingForce;
    var sentGen = forceGen;
    var payload = sendForce ? { save: save, force: true } : { save: save };
    pushing = true;
    try {
      fetch(apiBase + '/save', {
        method: 'POST',
        credentials: 'same-origin',
        keepalive: !!keepalive,
        headers: headers({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload),
      }).then(function (res) {
        if (res && res.ok) {
          pullOk = true;
          var ts = saveTime(save);
          remoteTs = sendForce ? ts : Math.max(remoteTs, ts);
          if (sendForce && sentGen === forceGen) pendingForce = false;
        }
      }).catch(function () {
        // 网络不好就等下一次写存档再推，本地存档不受影响
      }).then(function () { pushing = false; }, function () { pushing = false; });
    } catch (e) {
      pushing = false;
    }
  }

  function flush(keepalive) {
    if (timer) { clearTimeout(timer); timer = null; }
    push(keepalive);
  }

  // 游戏每次保存都会调用这个（见 src/core/platform.js）。防抖 1.2 秒，避免一帧里连写多次。
  // 页面已经在后台或强制重置存档时不等防抖：切后台/重置的那一刻直接推上去。
  window.__zfCloudPush = function (opts) {
    if (opts && opts.force) {
      pendingForce = true;
      forceGen += 1;
      if (timer) { clearTimeout(timer); timer = null; }
      push(!!document.hidden);
      return;
    }
    if (timer) clearTimeout(timer);
    if (document.hidden) { timer = null; push(true); return; }
    timer = setTimeout(function () { timer = null; push(false); }, 1200);
  };
  // 调试和测试用：跳过防抖立刻推
  window.__zfCloudFlush = flush;
  window.__zfCloud = { pull: pull, push: push, flush: flush };

  function loadGame() {
    if (loaded || !gameSrc) return;
    loaded = true;
    var s = document.createElement('script');
    s.src = gameSrc;
    s.onerror = function () { if (boot) boot.textContent = '加载失败，请刷新页面重试'; };
    document.body.appendChild(s);
    // 只有拉取成功且本地确实比云端新（离线攒下了进度）时，才在启动后兜底补推一次。
    // 拉取失败或超时绝不盲推，避免网络抖动时拿空存档/旧存档覆盖云端进度。
    setTimeout(function () {
      if (!pushing && pullOk && saveTime(readSave()) > remoteTs) push(false);
    }, 2500);
  }

  if (boot && gameSrc) boot.textContent = '正在同步存档…';
  pull(loadGame);

  // 关页面时立刻推一次，不等防抖。keepalive 让请求在页面卸载后还能发出去。
  // 切后台由游戏自己的 onHide 触发：save.save() 写完 localStorage 后调用 __zfCloudPush，
  // 这时 document.hidden 已经是 true，会走上面的立即推送分支。这里不再额外挂 visibilitychange，
  // 否则会先推一份旧存档、再推一份新的，两个请求可能乱序到达。
  window.addEventListener('pagehide', function () { flush(true); });
})();
