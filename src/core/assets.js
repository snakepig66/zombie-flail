// 图片素材：按清单加载 assets/ 里的图。
// 加载失败、平台不支持、清单为空时一律当作没有这张图，画面退回程序化画法，
// 所以这里任何一步都不能抛错。

import { ASSET_FILES } from './assets.manifest.js';

export class Assets {
  constructor(platform, base) {
    this.platform = platform;
    this.base = base || platform.assetBase();
    this.images = {};
    this.ready = false;   // 全部加载结束（成功或失败都算）
  }

  // 返回的 Promise 总是会完成，不会因为某张图失败而拒绝。
  load() {
    const keys = Object.keys(ASSET_FILES);
    if (!keys.length) { this.ready = true; return Promise.resolve(this); }
    return new Promise(resolve => {
      let left = keys.length;
      const done = () => { if (--left <= 0) { this.ready = true; resolve(this); } };
      for (const key of keys) {
        let img = null;
        try { img = this.platform.createImage(); } catch (e) { img = null; }
        if (!img) { done(); continue; }
        let settled = false;
        const finish = () => { if (!settled) { settled = true; done(); } };
        img.onload = () => { this.images[key] = img; finish(); };
        img.onerror = finish;
        try { img.src = this.base + ASSET_FILES[key]; } catch (e) { finish(); }
      }
    });
  }

  // 拿到加载好的图；没加载好或加载失败时返回 null
  get(key) {
    const img = this.images[key];
    return img && img.width > 0 ? img : null;
  }

  // 清单里这张图对应的本地路径（分享卡片图用）；没有这张图时返回空串
  path(key) {
    return ASSET_FILES[key] ? this.base + ASSET_FILES[key] : '';
  }
}
