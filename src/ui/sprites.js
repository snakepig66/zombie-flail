// 在界面上画一张贴图：图片中心对准 (x, y)，最长边等于 size，保持宽高比。
// 没有这张图（没加载好或加载失败）时什么都不画并返回 false，调用方退回程序化画法。

export function drawSprite(ctx, assets, key, x, y, size) {
  const img = assets ? assets.get(key) : null;
  if (!img) return false;
  const k = size / Math.max(img.width, img.height);
  const w = img.width * k, h = img.height * k;
  ctx.drawImage(img, x - w / 2, y - h / 2, w, h);
  return true;
}

// 铺一张背景图：等比放大到铺满 w×h（多的部分裁掉），再压一层半透明的深色 veil。
// focusY 是画面在高度上的对齐位置（0 顶、0.5 居中、1 底），默认居中。没有这张图时返回 false。
export function drawBackdrop(ctx, assets, key, w, h, veil, focusY) {
  const img = assets ? assets.get(key) : null;
  if (!img) return false;
  const k = Math.max(w / img.width, h / img.height);
  const dw = img.width * k, dh = img.height * k;
  ctx.drawImage(img, (w - dw) / 2, (h - dh) * (typeof focusY === 'number' ? focusY : 0.5), dw, dh);
  if (veil) { ctx.fillStyle = veil; ctx.fillRect(0, 0, w, h); }
  return true;
}
