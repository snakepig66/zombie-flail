// 看一张 png 的透明通道情况：四角是否透明、主体占多大、边缘有没有半透明杂边。
// 用法：node tools/pnginfo.mjs assets/raw/zombie_basic.png
//
// 只支持 8 位 RGB / RGBA、非隔行的 png（生成图和处理后的贴图都是这一类）。

import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';

export function decodePng(file) {
  const buf = readFileSync(file);
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('不是 png：' + file);
  let pos = 8, width = 0, height = 0, depth = 0, colorType = 0, interlace = 0;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('latin1', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0); height = data.readUInt32BE(4);
      depth = data[8]; colorType = data[9]; interlace = data[12];
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    pos += 12 + len;
  }
  if (depth !== 8 || (colorType !== 6 && colorType !== 2) || interlace) {
    throw new Error('只支持 8 位 RGB/RGBA 非隔行 png（depth=' + depth + ' colorType=' + colorType + ' interlace=' + interlace + '）');
  }
  const bpp = colorType === 6 ? 4 : 3;
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * bpp;
  const out = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)];
    const src = y * (stride + 1) + 1;
    const dst = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? out[dst + x - bpp] : 0;
      const b = y > 0 ? out[dst + x - stride] : 0;
      const c = x >= bpp && y > 0 ? out[dst + x - stride - bpp] : 0;
      let v = raw[src + x];
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      out[dst + x] = v & 255;
    }
  }
  return { width, height, bpp, data: out };
}

export function alphaStats(img, threshold = 16) {
  const { width, height, bpp, data } = img;
  if (bpp !== 4) return { opaque: true };
  let clear = 0, solid = 0, partial = 0;
  let x0 = width, y0 = height, x1 = -1, y1 = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const a = data[(y * width + x) * 4 + 3];
      if (a <= threshold) { clear++; continue; }
      if (a >= 250) solid++; else partial++;
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  }
  const at = (x, y) => data[(y * width + x) * 4 + 3];
  const n = width * height;
  return {
    opaque: false,
    clearPct: +(clear / n * 100).toFixed(1),
    partialPct: +(partial / n * 100).toFixed(2),
    solidPct: +(solid / n * 100).toFixed(1),
    bbox: x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 },
    corners: [at(0, 0), at(width - 1, 0), at(0, height - 1), at(width - 1, height - 1)],
  };
}

if (process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('tools/pnginfo.mjs')) {
  for (const file of process.argv.slice(2)) {
    const img = decodePng(file);
    console.log(file + '  ' + img.width + 'x' + img.height + '  ' + JSON.stringify(alphaStats(img)));
  }
}
