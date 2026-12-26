// 平台适配层：微信小游戏与浏览器共用同一套游戏代码。
// 只暴露游戏用得到的能力；任何一项在缺失时都必须安全降级，不能抛错。

const CLOUD_SAVE_KEY = 'marble_realm_save_v1';

export function createPlatform() {
  const isWechat = typeof wx !== 'undefined' && typeof wx.createCanvas === 'function';
  let canvas = null;
  let pointerHandlers = null;
  const hiddenHandlers = [];
  const shownHandlers = [];
  let hideBound = false;
  let showBound = false;
  let rewardedAd = null;
  let rewardedAdUnit = '';
  let rewardedPending = null;
  let interstitial = null;
  let interstitialUnit = '';
  let interstitialUnitOf = '';
  let interstitialPending = null;
  let interstitialReadyAt = 0;
  let lastRewardedAt = 0;   // 最近一次看完激励视频的时间，用来避免紧接着再弹插屏

  function safe(fn, fallback) {
    try { return fn(); } catch (e) { return fallback; }
  }

  // 结算当前这次激励视频。关闭事件与出错事件可能先后到达，只认第一个。
  function finishAd(ok) {
    const done = rewardedPending;
    rewardedPending = null;
    // 记录看完的时间：插屏广告据此避免紧跟在激励视频后面
    if (ok) lastRewardedAt = Date.now();
    if (done) done(ok);
  }

  // 网页版画布的逻辑尺寸（游戏排版用的坐标）：页面脚本写在 data-logical-w / data-logical-h 上；
  // 页面没有给（调试页）就等于显示尺寸。宽窗口里画布保持手机比例并被 CSS 放大，所以显示尺寸和逻辑尺寸不一样。
  function logicalSize(rect) {
    const r = rect || canvas.getBoundingClientRect();
    const w = parseFloat(canvas.dataset ? canvas.dataset.logicalW : '') || r.width;
    const h = parseFloat(canvas.dataset ? canvas.dataset.logicalH : '') || r.height;
    return { w, h };
  }

  // 指针事件的位置换算成逻辑坐标：画布被放大或缩小后，浏览器给的还是显示坐标
  function browserPoint(e) {
    const rect = canvas.getBoundingClientRect();
    const l = logicalSize(rect);
    const kx = rect.width > 0 ? l.w / rect.width : 1, ky = rect.height > 0 ? l.h / rect.height : 1;
    return { x: (e.clientX - rect.left) * kx, y: (e.clientY - rect.top) * ky };
  }

  function mountPointer() {
    if (isWechat) {
      wx.onTouchStart(e => { const p = e.touches[0]; if (p) pointerHandlers.down(p.clientX, p.clientY); });
      wx.onTouchMove(e => { const p = e.touches[0]; if (p) pointerHandlers.move(p.clientX, p.clientY); });
      wx.onTouchEnd(e => { const p = e.changedTouches[0]; if (p) pointerHandlers.up(p.clientX, p.clientY); });
      wx.onTouchCancel(() => pointerHandlers.cancel());
      return;
    }
    canvas.addEventListener('pointerdown', e => {
      e.preventDefault();
      try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* 部分浏览器不支持 */ }
      const r = browserPoint(e);
      pointerHandlers.down(r.x, r.y);
    });
    canvas.addEventListener('pointermove', e => {
      const r = browserPoint(e);
      pointerHandlers.move(r.x, r.y);
    });
    const finish = e => { const r = browserPoint(e); pointerHandlers.up(r.x, r.y); };
    canvas.addEventListener('pointerup', finish);
    canvas.addEventListener('pointercancel', () => pointerHandlers.cancel());
    canvas.addEventListener('wheel', e => {
      if (!pointerHandlers || typeof pointerHandlers.wheel !== 'function') return;
      e.preventDefault();
      pointerHandlers.wheel(e.deltaY || 0);
    }, { passive: false });
  }

  function parseQuery(search) {
    const out = {};
    String(search || '').replace(/^\?/, '').split('&').forEach(pair => {
      if (!pair) return;
      const i = pair.indexOf('=');
      const k = i < 0 ? pair : pair.slice(0, i);
      const v = i < 0 ? '' : pair.slice(i + 1);
      out[decodeURIComponent(k)] = decodeURIComponent(v);
    });
    return out;
  }

  return {
    isWechat,
    createCanvas() {
      canvas = isWechat ? wx.createCanvas() : document.getElementById('game');
      return canvas;
    },
    getCanvas() { return canvas; },
    getSize() {
      if (isWechat) {
        const info = typeof wx.getWindowInfo === 'function' ? wx.getWindowInfo() : wx.getSystemInfoSync();
        let safeTop = info.safeArea ? info.safeArea.top : 0;
        let safeBottom = info.safeArea ? Math.max(0, info.windowHeight - info.safeArea.bottom) : 0;
        let capsuleRight = 0;
        safe(() => {
          const c = wx.getMenuButtonBoundingClientRect();
          if (c && c.bottom > 0) safeTop = Math.max(safeTop, c.bottom + 8);
          if (c && c.width > 0) capsuleRight = info.windowWidth - c.left + 8;
        });
        return { width: info.windowWidth, height: info.windowHeight, dpr: Math.min(info.pixelRatio || 1, 3), safeTop, safeBottom, capsuleRight };
      }
      // 网页版：画布显示出来的 CSS 尺寸（宽窗口里画布保持手机比例、居中）；逻辑尺寸由页面脚本写在 data-logical-w / data-logical-h 上。
      // 页面没有给出逻辑尺寸时（调试页），就按显示尺寸算。安全区取自页面的 env(safe-area-inset-*)（刘海、底部横条）
      const rect = canvas.getBoundingClientRect();
      const l = logicalSize(rect);
      const logicalW = l.w, logicalH = l.h;
      const css = (name, fallback) => {
        try {
          const v = parseFloat(getComputedStyle(canvas).getPropertyValue(name));
          return Number.isFinite(v) ? v : fallback;
        } catch (e) { return fallback; }
      };
      return {
        width: logicalW, height: logicalH,
        // 逻辑尺寸比显示尺寸小多少倍，像素比就补多少倍：宽窗口里画布被 CSS 放大 2 倍，位图也按 2 倍渲染，文字不糊。
        // 位图尺寸取整，所以画布比逻辑尺寸大出不到 1 像素；ctx 多缩放一点点把这部分裁掉，布局不会被撑开
        dpr: Math.min((window.devicePixelRatio || 1) * (rect.width > 0 ? rect.width / logicalW : 1), 3),
        safeTop: css('--safe-top', 0), safeBottom: css('--safe-bottom', 0), capsuleRight: 0,
      };
    },
    // 加载图片素材用。浏览器里是 Image，微信里是 wx.createImage()；都没有时返回 null，画面退回程序化画法。
    createImage() {
      if (isWechat) return safe(() => (typeof wx.createImage === 'function' ? wx.createImage() : null), null);
      return typeof Image === 'function' ? new Image() : null;
    },
    // 另开一块画布（给贴图做缓存用），不占用主画布；不支持时返回 null
    createOffscreen(width, height) {
      const make = () => {
        const c = isWechat ? wx.createCanvas() : document.createElement('canvas');
        c.width = width; c.height = height;
        return c;
      };
      return safe(make, null);
    },
    // 素材目录相对页面的位置：微信里相对小游戏根目录，浏览器调试页在 web/ 下面
    assetBase() {
      if (isWechat) return 'assets/';
      return typeof location !== 'undefined' && /\/web\//.test(location.pathname) ? '../assets/' : 'assets/';
    },
    audioContext() {
      if (isWechat) {
        return safe(() => (typeof wx.createWebAudioContext === 'function' ? wx.createWebAudioContext() : null), null);
      }
      const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
      return AC ? new AC() : null;
      // 注意：浏览器在用户手势之前创建的 AudioContext 处于 suspended，unlock() 会负责 resume
    },
    read(key, fallback) {
      return safe(() => {
        if (isWechat) {
          const v = wx.getStorageSync(key);
          return v === '' || v === undefined || v === null ? fallback : v;
        }
        const raw = localStorage.getItem(key);
        return raw === null ? fallback : JSON.parse(raw);
      }, fallback);
    },
    write(key, value, opts) {
      safe(() => {
        if (isWechat) wx.setStorageSync(key, value);
        else localStorage.setItem(key, JSON.stringify(value));
      });
      // 网页版：存档写进 localStorage 后通知云存档引导脚本（web/cloud.js）防抖推送。
      // 微信里没有这个全局函数，开发页里也没有定义，判断一下就好。
      if (!isWechat && key === CLOUD_SAVE_KEY && typeof window !== 'undefined' && typeof window.__zfCloudPush === 'function') {
        safe(() => window.__zfCloudPush(opts));
      }
    },
    remove(key) {
      safe(() => {
        if (isWechat) wx.removeStorageSync(key);
        else localStorage.removeItem(key);
      });
    },
    requestFrame(cb) {
      if (typeof requestAnimationFrame === 'function') return requestAnimationFrame(cb);
      return setTimeout(() => cb(Date.now()), 16);
    },
    onPointer(handlers) {
      pointerHandlers = handlers;
      mountPointer();
    },
    // 系统的切后台 / 回前台事件只挂一次监听，之后只增删处理函数。返回取消函数。
    onHide(fn) {
      hiddenHandlers.push(fn);
      if (isWechat) {
        if (!hideBound) { hideBound = true; wx.onHide(() => hiddenHandlers.slice().forEach(h => h())); }
      } else if (!hideBound) {
        hideBound = true;
        document.addEventListener('visibilitychange', () => { if (document.hidden) hiddenHandlers.slice().forEach(h => h()); });
      }
      return () => { const i = hiddenHandlers.indexOf(fn); if (i >= 0) hiddenHandlers.splice(i, 1); };
    },
    onShow(fn) {
      shownHandlers.push(fn);
      if (isWechat) {
        // 微信回到前台时会带上这次的启动参数（从分享卡片点进来时里面有分享者的 query）
        if (!showBound) { showBound = true; wx.onShow(res => shownHandlers.slice().forEach(h => h(res))); }
      } else if (!showBound) {
        showBound = true;
        document.addEventListener('visibilitychange', () => { if (!document.hidden) shownHandlers.slice().forEach(h => h(null)); });
      }
      return () => { const i = shownHandlers.indexOf(fn); if (i >= 0) shownHandlers.splice(i, 1); };
    },
    onResize(fn) {
      if (isWechat) safe(() => wx.onWindowResize && wx.onWindowResize(fn));
      else window.addEventListener('resize', fn);
    },
    now() { return Date.now(); },
    vibrate(strength) {
      if (!isWechat) {
        // 网页版：安卓 Chrome 支持 navigator.vibrate；iPhone 的 Safari 不支持，点了只是没反应
        safe(() => {
          if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(strength === 'heavy' ? 60 : 20);
        });
        return;
      }
      safe(() => {
        if (strength === 'heavy' && wx.vibrateLong) wx.vibrateLong();
        else if (wx.vibrateShort) wx.vibrateShort({ type: strength === 'light' ? 'light' : 'medium' });
      });
    },
    toast(msg, duration) {
      if (!isWechat) return;
      safe(() => wx.showToast({ title: String(msg), icon: 'none', duration: duration || 1500 }));
    },
    confirm(title, content) {
      if (!isWechat) return Promise.resolve(false);
      if (typeof wx.showModal !== 'function') return Promise.resolve(false);
      return new Promise(resolve => safe(() => wx.showModal({
        title, content,
        success: r => resolve(!!r.confirm),
        fail: () => resolve(false),
      }), () => resolve(false)));
    },
    // 被动分享：点右上角菜单时触发。朋友圈的分享只有标题和图片，没有回调。
    setupShare(getCard) {
      if (!isWechat) return;
      safe(() => {
        wx.showShareMenu({ withShareTicket: true, menus: ['shareAppMessage', 'shareTimeline'] });
        wx.onShareAppMessage(() => {
          const card = getCard();
          return { title: card.title, imageUrl: card.imageUrl || '', query: card.query || '' };
        });
        if (typeof wx.onShareTimeline === 'function') {
          wx.onShareTimeline(() => {
            const card = getCard();
            return { title: card.title, imageUrl: card.imageUrl || '', query: card.query || '' };
          });
        }
      });
    },
    // 主动分享：必须由用户点击触发。
    // 网页版：把卡片里的 query 拼到当前网址后面，复制到剪贴板（剪贴板不可用时用系统的复制对话框兜底）。
    // 微信早已不再保证 shareAppMessage 的 success / fail 会回调，所以不能干等它们：
    // 3 秒内没有任何回调就按「不知道有没有分享出去」结算（返回 null），界面照常给提示。
    share(card) {
      if (!isWechat) {
        return new Promise(resolve => {
          try {
            const url = location.origin + location.pathname + (card.query ? '?' + card.query : '');
            const fallback = () => { try { window.prompt('复制这个链接发给好友', url); } catch (e) { /* 没有弹窗的环境 */ } resolve(true); };
            if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
              navigator.clipboard.writeText(url).then(() => resolve(true), fallback);
            } else fallback();
          } catch (e) { resolve(true); }
        });
      }
      return new Promise(resolve => {
        let done = false;
        let timer = null;
        const finish = ok => {
          if (done) return;
          done = true;
          if (timer != null) safe(() => clearTimeout(timer));
          resolve(ok);
        };
        timer = setTimeout(() => finish(null), 3000);
        // 测试进程里不要因为这个定时器多等 3 秒
        if (timer && typeof timer.unref === 'function') timer.unref();
        safe(() => wx.shareAppMessage({
          title: card.title,
          imageUrl: card.imageUrl || '',
          query: card.query || '',
          success: () => finish(true),
          fail: () => finish(false),
        }), () => finish(false));
      });
    },
    // 广告位 ID 由配置传入；未配置或加载失败时一律回调 false。
    configAds(opts) {
      rewardedAdUnit = (opts && opts.rewarded) || '';
      interstitialUnit = (opts && opts.interstitial) || '';
    },
    hasRewardedAd() {
      return isWechat && !!rewardedAdUnit && typeof wx.createRewardedVideoAd === 'function';
    },
    showRewardedAd() {
      if (!this.hasRewardedAd()) return Promise.resolve(false);
      return new Promise(resolve => safe(() => {
        // 一段视频还没播完又被触发（例如连点）：不重复发起，直接判为未完成
        if (rewardedPending) { resolve(false); return; }
        if (!rewardedAd) {
          rewardedAd = wx.createRewardedVideoAd({ adUnitId: rewardedAdUnit });
          // 同一次展示只结算一次：关闭与出错都可能触发，以 pending 是否还在为准。
          rewardedAd.onClose(res => finishAd(!!(res && res.isEnded)));
          rewardedAd.onError(() => finishAd(false));
        }
        rewardedPending = resolve;
        // 首次 show 会自动拉取；失败时显式 load 后再试一次。
        rewardedAd.show().catch(() => rewardedAd.load().then(() => rewardedAd.show())).catch(() => finishAd(false));
      }, () => resolve(false)));
    },
    // 插屏广告：同一个广告位只创建一个实例反复使用，两次之间至少间隔 minGapMs。
    showInterstitial(minGapMs) {
      const gap = minGapMs == null ? 60000 : minGapMs;
      if (!isWechat || !interstitialUnit || typeof wx.createInterstitialAd !== 'function') return Promise.resolve(false);
      // 刚看完激励视频就弹插屏属于广告叠广告，体验很差：60 秒内一律不弹
      if (Date.now() - lastRewardedAt < 60000) return Promise.resolve(false);
      // 上一条还在展示，或者间隔还没到：不弹
      if (interstitialPending || Date.now() < interstitialReadyAt) return Promise.resolve(false);
      return new Promise(resolve => safe(() => {
        // 关闭与出错都可能触发，这里只结算一次
        const finish = ok => {
          interstitialReadyAt = Date.now() + gap;
          const done = interstitialPending;
          interstitialPending = null;
          if (done) done(ok);
        };
        if (!interstitial || interstitialUnitOf !== interstitialUnit) {
          interstitial = wx.createInterstitialAd({ adUnitId: interstitialUnit });
          interstitialUnitOf = interstitialUnit;
          interstitial.onClose(() => finish(true));
          interstitial.onError(() => finish(false));
        }
        interstitialPending = resolve;
        interstitial.show().catch(() => finish(false));
      }, () => resolve(false)));
    },
    // 开放数据域：好友排行榜。
    hasLeaderboard() {
      return isWechat && typeof wx.getOpenDataContext === 'function';
    },
    setLeaderboardScore(key, score) {
      if (!isWechat || typeof wx.setUserCloudStorage !== 'function') return;
      safe(() => wx.setUserCloudStorage({
        KVDataList: [{ key, value: JSON.stringify({ wxgame: { score, update_time: Date.now() } }) }],
      }));
    },
    // 微信只允许开放数据域读好友数据，且只能把结果画到共享画布上。
    // 这里通知开放数据域绘制（并告诉它主域自己的分数，用来标出「我」那一行），回调共享画布供界面贴图；不支持时回调 null。
    // selfScore 可以省略：省略时按两参数调用处理。
    getFriendScores(key, selfScore, callback) {
      if (typeof selfScore === 'function') { callback = selfScore; selfScore = null; }
      if (!this.hasLeaderboard()) { callback(null); return; }
      safe(() => {
        const open = wx.getOpenDataContext();
        open.postMessage({ type: 'friendScores', key, selfScore });
        callback(wx.getSharedCanvas ? wx.getSharedCanvas() : null);
      }, () => callback(null));
    },
    launchQuery() {
      return safe(() => (isWechat ? wx.getLaunchOptionsSync().query : parseQuery(location.search)), {});
    },
  };
}
