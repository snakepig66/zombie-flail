// 可复现的伪随机数（mulberry32）。种下同一个种子，就能重放同一局，测试与回放都依赖这一点。
export class Rng {
  constructor(seed) {
    this.seed = (seed >>> 0) || 1;
    this.state = this.seed;
  }

  next() {
    let t = (this.state = (this.state + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  // [min, max) 的浮点数
  range(min, max) { return min + (max - min) * this.next(); }

  // [min, max] 的整数
  int(min, max) { return Math.floor(this.range(min, max + 1)); }

  chance(p) { return this.next() < p; }

  pick(list) { return list[Math.floor(this.next() * list.length)]; }

  // 按权重取一项：items 为 [{ weight, ... }] 或任意对象数组，weight 为取权重函数
  weighted(items, weightOf) {
    let total = 0;
    const get = weightOf || (it => it.weight || 1);
    for (const it of items) total += get(it);
    if (total <= 0) return items[0];
    let r = this.next() * total;
    for (const it of items) {
      r -= get(it);
      if (r <= 0) return it;
    }
    return items[items.length - 1];
  }

  shuffle(list) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      const tmp = list[i]; list[i] = list[j]; list[j] = tmp;
    }
    return list;
  }
}
