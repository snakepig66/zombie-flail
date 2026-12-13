// 好友挑战：分享链接的 query 里带上「我撑到了第几波」和「这一局的种子」，好友点开后用同一个种子打一局。
// 同一个种子产生完全相同的一局（见 swing.js），所以双方的僵尸顺序完全一样，比的就是谁撑得远。
// 平台禁止诱导分享：挑战只是比拼，不发任何奖励。

// 波次、种子、昵称的取值范围
const MIN_WAVE = 1;
const MAX_WAVE = 999;
const MIN_SEED = 1;
const MAX_SEED = 2147483646;
const MAX_NAME = 12;

// 是不是 [min, max] 范围内的整数。只认真正的数字，字符串一律不算。
function isInt(v, min, max) {
  return typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
}

// 把启动参数或分享参数里的值解析成 [min, max] 范围内的整数，不合法返回 null。
// 字符串只认纯数字（'18abc'、'1.5'、'' 都不行），数字不能带小数。
function toInt(v, min, max) {
  if (typeof v === 'string') {
    if (!/^[0-9]+$/.test(v)) return null;
    v = Number(v);
  }
  return isInt(v, min, max) ? v : null;
}

// 好友昵称：去掉首尾空白，最多保留 12 个字符，再去掉控制字符。不是字符串时按没有昵称处理。
function cleanName(v) {
  if (typeof v !== 'string') return '';
  const kept = Array.from(v.trim()).slice(0, MAX_NAME).join('');
  return kept.replace(/[\u0000-\u001F\u007F-\u009F]/g, '');
}

// 存档里的挑战记录：必须是 { wave: 整数, seed: 整数, name: 字符串, beaten: 布尔 } 的形状，
// 任何一项不对都按「没有有效挑战」处理。at 只是记录时间，不参与校验。
function readRecord(save) {
  const raw = save && save.data ? save.data.challenge : null;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (!isInt(raw.wave, MIN_WAVE, MAX_WAVE) || !isInt(raw.seed, MIN_SEED, MAX_SEED)) return null;
  if (typeof raw.name !== 'string' || typeof raw.beaten !== 'boolean') return null;
  return raw;
}

// 从启动参数里解析挑战。query 形如 { c: '18', seed: '123456', n: '小明' }，
// 合法时返回 { wave: 18, seed: 123456, name: '小明' }（没有昵称时 name 为 ''），不合法返回 null。
export function parseChallenge(query) {
  if (!query || typeof query !== 'object' || Array.isArray(query)) return null;
  try {
    const wave = toInt(query.c, MIN_WAVE, MAX_WAVE);
    const seed = toInt(query.seed, MIN_SEED, MAX_SEED);
    if (wave === null || seed === null) return null;
    return { wave, seed, name: cleanName(query.n) };
  } catch (e) {
    // 启动参数来自外部：读取属性时万一抛错，也按「没有挑战」处理
    return null;
  }
}

// 生成放进分享链接的 query 字符串，例如 'c=18&seed=123456'。参数不合法时返回 ''。
export function buildChallengeQuery(wave, seed) {
  const w = toInt(wave, MIN_WAVE, MAX_WAVE);
  const s = toInt(seed, MIN_SEED, MAX_SEED);
  if (w === null || s === null) return '';
  return 'c=' + w + '&seed=' + s;
}

// 把挑战记进存档：save.data.challenge = { wave, seed, name, at, beaten: false }。
// 收到同一个挑战（wave 与 seed 都相同）时不覆盖，保留已有的 beaten 状态；换了新挑战就覆盖。
// 返回是否发生了变化。是否 save() 由调用方决定，这里只 mark()。
export function acceptChallenge(save, ch, now) {
  if (!save || !save.data || !ch || typeof ch !== 'object' || Array.isArray(ch)) return false;
  const wave = toInt(ch.wave, MIN_WAVE, MAX_WAVE);
  const seed = toInt(ch.seed, MIN_SEED, MAX_SEED);
  if (wave === null || seed === null) return false;
  const cur = readRecord(save);
  if (cur && cur.wave === wave && cur.seed === seed) return false;   // 同一个挑战：什么都不改
  save.data.challenge = {
    wave,
    seed,
    name: cleanName(ch.name),
    at: Number.isFinite(now) ? now : Date.now(),
    beaten: false,
  };
  save.mark();
  return true;
}

// 存档里还没完成的挑战；没有、字段损坏或已经超过（beaten）时返回 null。
export function pendingChallenge(save) {
  const rec = readRecord(save);
  return rec && !rec.beaten ? rec : null;
}

// 一局打到 wave 波之后调用：严格超过好友的波次（wave > 挑战的 wave）就算挑战成功。
// 成功时把存档里的 beaten 置为 true 并 mark()，返回 true；平手不算，已经成功过的再调用返回 false。
export function settleChallenge(save, wave) {
  const rec = pendingChallenge(save);
  if (!rec) return false;
  if (!Number.isInteger(wave) || wave <= rec.wave) return false;
  rec.beaten = true;
  save.mark();
  return true;
}

// 分享卡片的标题（微信分享卡片上的一句话，不超过 30 个汉字）
export function challengeTitle(wave) {
  return wave >= 1
    ? '我在《向僵尸抡锤》撑到了第 ' + wave + ' 波，同一局僵尸，来超过我'
    : '一起来抡锤打僵尸，别让僵尸碰到脑子！';
}
