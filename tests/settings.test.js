// 设置页「操作方式」的测试：用假的 app / ctx 直接调 onPress / onRelease，
// 验证两段式选择写进存档、三个开关不受影响，以及存档迁移对老存档和非法值的处理。
// 这里不调用 draw（绘制要用到 app.assets 等一整套字段，这里用不到）。

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Settings } from '../src/scenes/settings.js';
import { defaultSave, migrate } from '../src/core/save.js';
import { scaleOf } from '../src/ui/theme.js';

// 假的 app：只给设置页的点击逻辑会用到的字段。每样副作用都记下来，方便断言
function makeApp(w, h, settings) {
  const log = { taps: 0, backs: 0, marks: 0, saves: 0, vibrates: [], music: [], went: [] };
  const data = { settings: Object.assign({}, defaultSave().settings, settings || {}) };
  const app = {
    w, h, dpr: 2, safeTop: 0, safeBottom: 0, capsuleRight: 0, time: 0, assets: null,
    log,
    save: {
      data,
      mark() { log.marks++; },
      save() { log.saves++; },
    },
    sound: {
      enabled: true,
      uiTap() { log.taps++; },
      uiBack() { log.backs++; },
    },
    music: { setEnabled(on) { log.music.push(on); } },
    vibrate(kind) { log.vibrates.push(kind); },
    go(name) { log.went.push(name); },
  };
  return app;
}

// 一个设置页实例，接上假的 app。返回场景和一份「点一下」的小工具：
// 按下、松开都落在同一个点上（不移动，页面不会把它当成滚动）
function makeScene(w, h, settings) {
  const scene = new Settings();
  const app = makeApp(w, h, settings);
  scene.app = app;
  scene.enter();
  const tap = (x, y) => { scene.onPress(x, y); scene.onRelease(x, y); };
  const center = r => tap(r.x + r.w / 2, r.y + r.h / 2);
  return { scene, app, tap, center };
}

test('默认存档的操作方式是摇杆', () => {
  assert.equal(defaultSave().settings.control, 'stick');
});

test('点「摇杆」把 control 设成 stick 并写进存档', () => {
  const { scene, app, center } = makeScene(390, 844, { control: 'direct' });
  const seg = scene.segments(app).find(g => g.key === 'stick');
  center(seg);
  assert.equal(app.save.data.settings.control, 'stick');
  assert.equal(app.log.taps, 1, '应当响一次点击音效');
  assert.ok(app.log.marks > 0 && app.log.saves > 0, '应当标记并保存');
});

test('点「直接按住」把 control 设成 direct 并写进存档', () => {
  const { scene, app, center } = makeScene(320, 568);
  assert.equal(app.save.data.settings.control, 'stick', '开局是默认的摇杆');
  const seg = scene.segments(app).find(g => g.key === 'direct');
  center(seg);
  assert.equal(app.save.data.settings.control, 'direct');
  assert.equal(app.log.taps, 1);
  assert.ok(app.log.marks > 0 && app.log.saves > 0);
});

test('两段各自都能点中，边缘内外都判得对', () => {
  const { scene, app, tap } = makeScene(375, 667);
  const [a, b] = scene.segments(app);
  const mid = g => g.y + g.h / 2;
  // 左上角、右下角算点中
  tap(a.x + 1, a.y + 1);
  assert.equal(app.save.data.settings.control, 'stick', '摇杆左上角');
  tap(b.x + b.w - 1, b.y + b.h - 1);
  assert.equal(app.save.data.settings.control, 'direct', '直接按住右下角');
  // 整行的左右外侧两像素不算点中
  tap(a.x - 2, mid(a));
  assert.equal(app.save.data.settings.control, 'direct', '左段左边缘外两像素不算点中');
  tap(b.x + b.w + 2, mid(b));
  assert.equal(app.save.data.settings.control, 'direct', '右段右边缘外两像素不算点中');
  // 两段紧挨着：压在分界线上算点中右边那段
  tap(a.x + a.w + 2, mid(a));
  assert.equal(app.save.data.settings.control, 'direct', '分界线右侧算「直接按住」');
  tap(a.x + a.w - 2, mid(a));
  assert.equal(app.save.data.settings.control, 'stick', '分界线左侧算「摇杆」');
  // 两段上下各留出一截，点在它们外面不算点中
  tap(a.x + a.w / 2, a.y - 2);
  assert.equal(app.save.data.settings.control, 'stick', '两段上边缘外两像素不算点中');
  tap(a.x + a.w / 2, a.y + a.h + 2);
  assert.equal(app.save.data.settings.control, 'stick', '两段下边缘外两像素不算点中');
});

test('两段互不重叠，也不压到标题和说明文字', () => {
  for (const [w, h] of [[320, 568], [390, 844]]) {
    const { scene, app } = makeScene(w, h);
    const s = scaleOf(w);
    const [a, b] = scene.segments(app);
    const row = scene.rows(app)[3];
    const tag = w + '×' + h;
    assert.ok(a.x + a.w <= b.x + 0.01, tag + ' 两段之间不重叠');
    assert.ok(a.x >= row.x + 20 * s + 4 * 17 * s, tag + ' 左段不能压到「操作方式」标题');
    assert.ok(b.x + b.w <= row.x + row.w, tag + ' 右段不能出行');
    assert.ok(a.y >= row.y && a.y + a.h <= row.y + row.h, tag + ' 两段都在这一行里');
    // 说明文字画在两段的下面一行
    assert.ok(a.y + a.h <= row.y + 58 * s - 6 * s, tag + ' 两段不能压到说明文字');
  }
});

test('点三个开关行照旧生效，不碰操作方式', () => {
  const { scene, app, center } = makeScene(390, 844);
  const rows = scene.rows(app);
  assert.deepEqual(rows.map(r => r.key), ['music', 'sfx', 'vibrate', 'control'], '前三行是开关，第四行是操作方式');

  center(rows[0]);
  assert.equal(app.save.data.settings.music, false);
  assert.deepEqual(app.log.music, [false], '关掉音乐时要通知音乐模块');
  center(rows[1]);
  assert.equal(app.save.data.settings.sfx, false);
  assert.equal(app.sound.enabled, false, '关掉音效后音效模块应当停用');
  center(rows[2]);
  assert.equal(app.save.data.settings.vibrate, false);
  assert.deepEqual(app.log.vibrates, ['medium']);

  assert.equal(app.save.data.settings.control, 'stick', '点开关不会改动操作方式');
  assert.equal(app.log.taps, 3, '每次点开关响一次点击音效');
  assert.ok(app.log.saves >= 3, '每次点开关都会保存');

  // 再点一遍：开关都回到开
  center(rows[0]);
  center(rows[1]);
  center(rows[2]);
  assert.equal(app.save.data.settings.music, true);
  assert.equal(app.save.data.settings.sfx, true);
  assert.equal(app.save.data.settings.vibrate, true);
  assert.equal(app.save.data.settings.control, 'stick');
});

test('三个开关的位置和大小没变', () => {
  for (const [w, h] of [[320, 568], [390, 844]]) {
    const { scene, app } = makeScene(w, h);
    const s = scaleOf(w);
    const side = Math.max(12, w * 0.04);
    const top = app.safeTop + 96 * s + 8 * s;
    scene.rows(app).slice(0, 3).forEach((r, i) => {
      assert.equal(r.x, side, w + ' 第 ' + i + ' 行 x');
      assert.equal(r.y, top + i * 84 * s, w + ' 第 ' + i + ' 行 y');
      assert.equal(r.w, w - side * 2, w + ' 第 ' + i + ' 行宽');
      assert.equal(r.h, 72 * s, w + ' 第 ' + i + ' 行高');
    });
  }
});

test('点「操作方式」行的空白处不会改掉任何设置', () => {
  const { scene, app, tap } = makeScene(390, 844);
  const row = scene.rows(app)[3];
  // 标题下面、说明文字所在的那半行
  tap(row.x + 30, row.y + row.h - 10);
  assert.equal(app.save.data.settings.control, 'stick');
  assert.equal(app.log.taps, 0, '没点中任何控件就不该响音效');
  assert.equal(app.log.saves, 0, '没点中任何控件就不该写盘');
});

test('按住后滑开再松手不算点中', () => {
  const { scene, app } = makeScene(390, 844);
  const seg = scene.segments(app).find(g => g.key === 'direct');
  scene.onPress(seg.x + seg.w / 2, seg.y + seg.h / 2);
  scene.onMove(seg.x + seg.w / 2, seg.y + seg.h / 2 + 30);   // 手指滑开超过 8 像素：页面在滚动
  scene.onRelease(seg.x + seg.w / 2, seg.y + seg.h / 2 + 30);
  assert.equal(app.save.data.settings.control, 'stick', '滑动后松手不该改设置');
});

test('老存档没有 control 字段时补成摇杆', () => {
  assert.equal(migrate({ settings: { music: true, sfx: false, vibrate: true } }).settings.control, 'stick');
  assert.equal(migrate({}).settings.control, 'stick', '完全没有 settings 的存档也补成摇杆');
  assert.equal(migrate(null).settings.control, 'stick');
  assert.equal(migrate({ settings: { music: true, sfx: false } }).settings.music, true, '别的设置项照旧保留');
  assert.equal(migrate({ settings: { music: true, sfx: false } }).settings.sfx, false);
});

test('control 是非法值时回落到摇杆，合法的原样保留', () => {
  for (const bad of ['x', 123, null, undefined, true, '', 'STICK', { a: 1 }, ['stick']]) {
    assert.equal(migrate({ settings: { control: bad } }).settings.control, 'stick', '非法值 ' + JSON.stringify(bad) + ' 应当回落');
  }
  assert.equal(migrate({ settings: { control: 'stick' } }).settings.control, 'stick');
  assert.equal(migrate({ settings: { control: 'direct' } }).settings.control, 'direct');
});

test('320×568 和 390×844 下四行和「重新开始」都放得下、不重叠', () => {
  for (const [w, h] of [[320, 568], [390, 844]]) {
    const { scene, app } = makeScene(w, h);
    const tag = w + '×' + h;
    const rows = scene.rows(app);
    const rb = scene.resetBtn(app);
    const s = scaleOf(w);
    const body = scene.frame.body(app);
    rows.forEach((r, i) => {
      assert.ok(r.y >= body.y, tag + ' 第 ' + i + ' 行在顶栏下面');
      if (i > 0) assert.ok(r.y >= rows[i - 1].y + rows[i - 1].h, tag + ' 第 ' + i + ' 行与上一行不重叠');
      assert.ok(r.x >= 0 && r.x + r.w <= w, tag + ' 第 ' + i + ' 行不出屏');
    });
    assert.ok(rb.y >= rows[3].y + rows[3].h, tag + ' 按钮在第四行下面');
    // 按钮下面那行「进度只保存在这台设备上」，再下面是版本信息
    const noteY = rb.y + rb.h + 24 * s;
    assert.ok(noteY + 8 * s <= app.h, tag + ' 底部文字在屏幕内');
    assert.ok(noteY + 8 * s <= app.h - app.safeBottom - 54 * s, tag + ' 底部文字不压到版本信息');
    assert.ok(rb.y + rb.h <= app.h - app.safeBottom, tag + ' 按钮在安全区内');
  }
});
