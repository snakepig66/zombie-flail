// 补间：对任意对象的数值属性做时间插值。每帧 update 一次。
import { Ease } from './math.js';

export class Tweens {
  constructor() { this.list = []; }

  // target 上的 props 会被插值到指定值。opts: duration(秒), ease, delay, onDone, onUpdate
  to(target, props, opts) {
    const o = opts || {};
    const from = {};
    for (const k in props) from[k] = target[k];
    const tw = {
      target, from, to: props,
      t: -(o.delay || 0),
      duration: o.duration == null ? 0.3 : o.duration,
      ease: o.ease || Ease.outCubic,
      onDone: o.onDone, onUpdate: o.onUpdate,
      dead: false,
    };
    this.list.push(tw);
    return tw;
  }

  // 延迟若干秒后执行回调
  delay(seconds, fn) {
    return this.to({}, {}, { duration: 0.0001, delay: seconds, onDone: fn });
  }

  killOf(target) {
    for (const tw of this.list) if (tw.target === target) tw.dead = true;
    this.list = this.list.filter(tw => !tw.dead);
  }

  update(dt) {
    if (!this.list.length) return;
    const keep = [];
    for (const tw of this.list) {
      if (tw.dead) continue;
      tw.t += dt;
      if (tw.t < 0) { keep.push(tw); continue; }
      const p = tw.duration <= 0 ? 1 : Math.min(1, tw.t / tw.duration);
      const e = tw.ease(p);
      for (const k in tw.to) tw.target[k] = tw.from[k] + (tw.to[k] - tw.from[k]) * e;
      if (tw.onUpdate) tw.onUpdate(tw.target, e);
      if (p < 1) keep.push(tw);
      else if (tw.onDone) tw.onDone(tw.target);
    }
    this.list = keep;
  }
}
