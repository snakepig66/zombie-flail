// 素材清单：每一项的键名、用途、生成参数与提示词。
// 键名同时是游戏里加载素材的名字（assets/<键名>.png 或 .jpg），所以键名不能随便改。
// 提示词分两段：画风（STYLE 系列）是共用的，subject 是这一项要画的东西。
// cat 是分类，生成脚本可以用 --cat 只跑某一类。

// 画风：扁平 Q 版卡通，粗黑描边，纯色加简单阴影。明确写上不要血、文字、水印。
const BASE = '扁平 Q 版卡通手机游戏美术风格，粗黑描边，纯色加简单的赛璐璐阴影，造型干净、圆润、可爱。';
const NO = '不要血、伤口、内脏，不要文字、字母、水印、签名、UI 界面、边框。';
// 角色、物体、图标带一点坏笑；特效和背景不带：带了这句，模型会在爆炸和地面上画出一张小脸、几个小人
export const STYLE = BASE + '带一点坏笑。' + NO;

export const SPRITE_STYLE = STYLE + '画面里只有一个角色，完整全身，居中，背景完全透明。';
export const OBJECT_STYLE = STYLE + '画面里只有一个物体，居中，背景完全透明。';
export const ICON_STYLE = STYLE + '一个手机游戏技能图标：画面里只有一个物体，居中，轮廓简单粗壮，主体颜色鲜明，缩小到很小也一眼认得出，背景完全透明。';
export const FX_STYLE = BASE + NO + '一个手机游戏特效图：画面里只有一个特效，居中，纯形状，没有脸和五官，背景完全透明。';
// 关卡背景：俯视的地面，杂物在四周，中间留空。模型偶尔会在中间画上小人，所以再强调一遍「绝对没有人」。
export const BG_STYLE = BASE + NO + '手机游戏的场地背景图，从正上方往下看的俯视角度，只画地面和地上的杂物。'
  + '画面里绝对没有任何人物、角色、生物、怪物和文字，一个都没有。没有围墙，没有篱笆，没有边框，地面一直铺到画面四边。'
  + '整体很暗、对比度低，画面中央的大片区域是空的地面，杂物只放在画面最外圈。';

export const ART_STYLE = STYLE + '完整的插画画面，构图饱满，色调以深夜蓝紫为主，暖橙色点缀。';
export const MENU_BG_STYLE = BASE + NO + '完整的手机游戏菜单背景插画，色调以深夜蓝紫为主，微弱暖光点缀。画面里绝对没有任何人物、角色、生物、怪物和文字，一个都没有。';

// 提示词 = 共用的画风 + 这一项要画的东西。subject 省略时用清单里写的。
export function buildPrompt(item, subject) {
  const style = item.kind === 'art' ? (item.cat === 'bg' ? BG_STYLE : item.cat === 'menu' ? MENU_BG_STYLE : ART_STYLE)
    : item.cat === 'icon' ? ICON_STYLE
    : item.cat === 'fx' ? FX_STYLE
    : item.kind === 'object' ? OBJECT_STYLE : SPRITE_STYLE;
  return style + (subject || item.subject);
}

// 受击：同一只僵尸被链锤打中时的样子。以原贴图为参考图（编辑接口）来画，角色造型保持不变。
const HIT = '把这只僵尸改成被链锤打中时的样子：两只眼睛变成叉叉眼，嘴巴张大，身体向后仰，头顶冒出两三颗小星星。保持同一个角色、同样的造型、配色、画风和粗黑描边，姿势和大小不变，画面里只有这一个角色，背景完全透明。';

// 链锤皮肤：同一颗带刺铁球换一种材质。
const SKIN = '把这颗带刺铁球换成另一种材质：{m}。保持同样的形状、大小、尖刺和表情，同样的粗黑描边和画风，背景完全透明。';

export const ITEMS = [
  // ---- 僵尸与物体 ----
  {
    key: 'zombie_basic', kind: 'sprite', cat: 'hero', size: 192,
    subject: '一只普通的小僵尸：灰绿色皮肤，圆脑袋，两只大小不一的白眼睛，一颗门牙，头顶三根乱发，穿破旧的深紫色衣服，两只小短手向前伸着，身体朝右走。',
  },
  {
    key: 'zombie_pot', kind: 'sprite', cat: 'hero', size: 192,
    subject: '一只小僵尸，头上扣着一口深灰色铁锅当头盔（锅底朝上，锅顶有一个圆钮把手），灰绿色皮肤，两只大小不一的白眼睛，一颗门牙，穿破旧的深紫色衣服，两只小短手向前伸着，身体朝右走。',
  },
  {
    key: 'zombie_bag', kind: 'sprite', cat: 'hero', size: 192,
    subject: '一只小僵尸，怀里抱着一只鼓鼓的米黄色钱袋，钱袋正面印着一个很大的金色人民币符号「¥」，灰绿色皮肤，圆脑袋，两只大小不一的白眼睛，一颗门牙，穿破旧的深紫色衣服。',
  },
  {
    key: 'zombie_twin', kind: 'sprite', cat: 'hero', size: 192,
    subject: '一只紫色调的双生小僵尸：一个身体上并排长着两个深紫色的圆脑袋，两张脸都有一大一小两只白眼睛和一颗门牙，穿深紫色的破衣服，两只小短手向前伸着。',
  },
  {
    key: 'zombie_runner', kind: 'sprite', cat: 'hero', size: 192,
    subject: '一只橙红色调的狂奔小僵尸：额头绑着一条红色头带，头带在脑后飘出两根带子，眉毛压低，表情凶，身体前倾像在冲刺，两只小短手向前伸着。',
  },
  {
    key: 'zombie_small', kind: 'sprite', cat: 'hero', size: 128,
    subject: '一只很小的小僵尸：灰绿色皮肤，圆脑袋，两只大小不一的白眼睛，一颗门牙，穿深色破衣服，没有手，没有头发。',
  },
  {
    key: 'zombie_king', kind: 'sprite', cat: 'hero', size: 384,
    subject: '一只体型高大的僵尸王：灰绿色皮肤，宽肩膀，头上戴着一顶金色三尖王冠，王冠中间一颗红宝石，身后披着深紫色披风，眉毛压低，表情凶，穿深色破衣服，两只短手向前伸着。',
  },
  {
    key: 'hammer', kind: 'object', cat: 'hero', size: 192,
    subject: '一把链锤的锤头：一颗深灰色铁球，表面有几颗铆钉和六根短刺，右上角一道白色高光。',
  },
  {
    key: 'brain', kind: 'object', cat: 'hero', size: 128,
    subject: '一颗粉色的大脑：左右两个半球，中间一道沟，几道弯曲的脑回，圆润可爱。',
  },

  // ---- 受击 ----
  { key: 'zombie_basic_hit', kind: 'sprite', cat: 'hit', size: 160, ref: 'zombie_basic', subject: HIT },
  { key: 'zombie_pot_hit', kind: 'sprite', cat: 'hit', size: 160, ref: 'zombie_pot', subject: HIT },
  { key: 'zombie_bag_hit', kind: 'sprite', cat: 'hit', size: 160, ref: 'zombie_bag', subject: HIT },
  { key: 'zombie_twin_hit', kind: 'sprite', cat: 'hit', size: 160, ref: 'zombie_twin', subject: HIT },
  { key: 'zombie_runner_hit', kind: 'sprite', cat: 'hit', size: 160, ref: 'zombie_runner', subject: HIT },
  { key: 'zombie_small_hit', kind: 'sprite', cat: 'hit', size: 112, ref: 'zombie_small', subject: HIT },
  { key: 'zombie_king_hit', kind: 'sprite', cat: 'hit', size: 256, ref: 'zombie_king', subject: HIT },

  // ---- 特效 ----
  {
    key: 'fx_boom', kind: 'object', cat: 'fx', size: 256,
    subject: '一团卡通爆炸：一圈不规则的尖刺状爆炸星芒，外圈橙红色，中间亮黄色，中心白色，周围带几颗飞溅的小火花。',
  },
  {
    key: 'fx_hit', kind: 'object', cat: 'fx', size: 128,
    subject: '一个卡通撞击火花：白色和亮黄色的多角星芒，中心一点白，四周一圈短短的放射线。',
  },
  {
    key: 'fx_bite', kind: 'object', cat: 'fx', size: 128,
    subject: '一个卡通的红色爪痕：三道并排的红色抓痕，边缘带一点白色高光。',
  },
  {
    key: 'fx_nova', kind: 'object', cat: 'fx', size: 256,
    subject: '一圈卡通的环形冲击波：一个金红色的粗圆环，环的边缘是不规则的锯齿状，环上带几道短的白色放射线，中间是空的。',
  },
  {
    key: 'fx_flame', kind: 'object', cat: 'fx', size: 128,
    subject: '一圈卡通的红色火焰光环：中间是空的圆环形状，外沿是一圈向上窜的橙红色火舌，内沿是亮黄色。',
  },

  // ---- 链锤皮肤（对应 6 种链锤）----
  { key: 'hammer_amber', kind: 'object', cat: 'skin', size: 160, ref: 'hammer', subject: SKIN.replace('{m}', '生锈的铁，颜色偏暖橙棕，表面有锈斑') },
  { key: 'hammer_jade', kind: 'object', cat: 'skin', size: 160, ref: 'hammer', subject: SKIN.replace('{m}', '青铜，铜绿色带一点金色光泽') },
  { key: 'hammer_ocean', kind: 'object', cat: 'skin', size: 160, ref: 'hammer', subject: SKIN.replace('{m}', '寒冰，冰蓝色，表面有冰晶和白色霜') },
  { key: 'hammer_crimson', kind: 'object', cat: 'skin', size: 160, ref: 'hammer', subject: SKIN.replace('{m}', '赤焰，鲜红色，表面有橙黄色火焰纹') },
  { key: 'hammer_stardust', kind: 'object', cat: 'skin', size: 160, ref: 'hammer', subject: SKIN.replace('{m}', '轻羽，珍珠白带淡紫色，表面有羽毛般柔软的纹路') },
  { key: 'hammer_sol', kind: 'object', cat: 'skin', size: 160, ref: 'hammer', subject: SKIN.replace('{m}', '黄金，亮金色，表面有高光和几颗小宝石') },

  // ---- 技能图标 ----
  { key: 'icon_wind', kind: 'object', cat: 'icon', size: 128, subject: '一只鼓起的肌肉手臂，握着拳头，手臂周围有两道弧形的速度线。' },
  { key: 'icon_giant', kind: 'object', cat: 'icon', size: 128, subject: '一把带刺铁球的链锤，锤头后面有一个向外扩张的蓝色双箭头，表示变大。' },
  { key: 'icon_sharp', kind: 'object', cat: 'icon', size: 128, subject: '一只很重的黑色砝码，顶上有一个提环，砝码下面压出几道裂纹。' },
  { key: 'icon_scope', kind: 'object', cat: 'icon', size: 128, subject: '一个红色的准星（十字瞄准圈），圈住一只小眼睛。' },
  { key: 'icon_heavy', kind: 'object', cat: 'icon', size: 128, subject: '一颗被重击打中的骷髅头，头顶有一道裂纹，旁边迸出几颗星星。' },
  { key: 'icon_break', kind: 'object', cat: 'icon', size: 128, subject: '一口裂成两半的深灰色铁锅，碎片飞溅。' },
  { key: 'icon_chain', kind: 'object', cat: 'icon', size: 128, subject: '一团橙黄色的爆炸，爆炸里飞出两三只小小的绿色僵尸。' },
  { key: 'icon_magnet', kind: 'object', cat: 'icon', size: 128, subject: '一块红色的马蹄形磁铁，吸着一枚金币。' },
  { key: 'icon_boss_power', kind: 'object', cat: 'icon', size: 128, subject: '一只戴着金色护腕的拳头，拳背迸出金色光芒。' },
  { key: 'icon_boss_reach', kind: 'object', cat: 'icon', size: 128, subject: '一颗巨大的带刺铁球，占满画面，边缘有金色光芒。' },
  { key: 'icon_boss_swift', kind: 'object', cat: 'icon', size: 128, subject: '一个旋转的漩涡状速度线，中心是一颗小铁球。' },
  { key: 'icon_boss_nova', kind: 'object', cat: 'icon', size: 128, subject: '一圈金红色的环形冲击波，从中心向外扩散，中心一颗小铁球。' },
  { key: 'icon_boss_vital', kind: 'object', cat: 'icon', size: 128, subject: '一颗鲜红的爱心，旁边一个绿色的小加号。' },
  { key: 'icon_boss_magnet', kind: 'object', cat: 'icon', size: 128, subject: '一只装满金币和宝石的破旧宝箱。' },
  { key: 'icon_twin', kind: 'object', cat: 'icon', size: 128, subject: '两颗带刺的深灰色铁球，由一小段铁链连在一起，一前一后。' },

  // ---- 关卡背景（每 5 波换一张）----
  {
    key: 'bg_wasteland', kind: 'art', cat: 'bg', aspect: '9:16', resolution: '2K', width: 1152, height: 2048, format: 'jpg',
    subject: '深夜的一块荒废空地：干裂的深褐色泥地，裂缝里长着几丛枯草，四周边缘散落着几块碎石、一个破木箱和几块木板。',
  },
  {
    key: 'bg_graveyard', kind: 'art', cat: 'bg', aspect: '9:16', resolution: '2K', width: 1152, height: 2048, format: 'jpg',
    subject: '深夜的墓地：深色的泥土，四周零星有几块平躺的灰色墓碑石板、几片枯叶和几根蜡烛，蜡烛发出微弱的暖光。',
  },
  {
    key: 'bg_street', kind: 'art', cat: 'bg', aspect: '9:16', resolution: '2K', width: 1152, height: 2048, format: 'jpg',
    subject: '深夜一条废弃的街道：深灰色的柏油路面，中间有一道褪色的黄色虚线，四周的路面有裂纹、一个井盖、几张废纸和几块碎砖。',
  },
  {
    key: 'bg_castle', kind: 'art', cat: 'bg', aspect: '9:16', resolution: '2K', width: 1152, height: 2048, format: 'jpg',
    subject: '一座古堡的庭院：深紫色的石板地面，石板缝里有裂纹，四周散落着几块碎石、几面破旧的紫色旗帜和几根熄灭的蜡烛，地上有一圈暗红色的地毯残片。',
  },

  // ---- 主页背景 ----
  {
    key: 'bg_menu', kind: 'art', cat: 'menu', aspect: '9:16', resolution: '1K', width: 720, height: 1280, format: 'jpg',
    subject: '游戏主页的背景插画：深夜的废墟城市远景，上方是大片星空和一轮弯月，中间是破败高楼的剪影，下方是堆着杂物的空地。画面很暗，没有人物。',
  },

  // ---- 主视觉 ----
  {
    key: 'home_poster', kind: 'art', cat: 'art', aspect: '1:1', resolution: '1K', width: 750, height: 750, format: 'jpg',
    subject: '游戏主视觉插画。深夜的废弃空地，远处是星空和破败城市的剪影。画面正中偏下：一颗粉色的大脑，外面套着一圈金色虚线的圆形光环；一根铁链从大脑伸出来，拴着一颗带刺的深灰色铁球锤头，锤头正甩向右侧，身后拖着一道暖橙色的弧形光。四周是一群朝大脑涌来的 Q 版小僵尸（灰绿色皮肤、大大圆圆的白眼睛、破旧的深紫色衣服），最前面是一只戴金色三尖王冠、披紫色披风的僵尸王。画面上方三分之一是空的深蓝色夜空，那里没有任何角色。',
  },
  {
    key: 'share_card', kind: 'art', cat: 'art', aspect: '4:3', resolution: '1K', width: 1000, height: 800, format: 'jpg',
    subject: '游戏分享图插画。深夜的废弃空地，远处是星空和破败城市的剪影。画面中央：一颗粉色的大脑，外面套着一圈金色虚线的圆形光环；一根铁链从大脑伸出来，拴着一颗带刺的深灰色铁球锤头，锤头正甩向右侧，身后拖着一道暖橙色的弧形光。四周是一群被扫飞的 Q 版小僵尸（灰绿色皮肤、大小不一的白眼睛、破旧的深紫色衣服），远处有一只戴金色三尖王冠、披紫色披风的僵尸王。构图居中，主体突出。',
  },
  {
    key: 'app_icon', kind: 'art', cat: 'art', aspect: '1:1', resolution: '1K', width: 512, height: 512, format: 'png',
    subject: '游戏图标：一只 Q 版小僵尸的脸占满画面，灰绿色皮肤，两只大小不一的大眼睛，一颗门牙，头顶一撮乱发；背景是深蓝色。主体居中，四周留一点边，缩小后也要看得清。',
  },
];

// 生成请求体：角色与物体用透明底 png，插画用不透明底
export function requestBody(item, model = 'seedream-5.5', subject) {
  const body = { model, prompt: buildPrompt(item, subject) };
  // watermark、optimize_prompt 只有 seedream 系列有，别的模型传了会被拒绝
  if (model.startsWith('seedream')) { body.watermark = false; body.optimize_prompt = false; }
  if (item.kind === 'art') {
    body.output = { aspect_ratio: item.aspect, resolution: item.resolution };
    body.output_format = item.format === 'jpg' ? 'jpeg' : 'png';
    body.background = 'opaque';
  } else {
    body.output = { aspect_ratio: '1:1', resolution: '1K' };
    body.output_format = 'png';
    body.background = 'transparent';
    // 这个模型不接受 negative_prompt，「不要血、不要文字」已经写在提示词里
  }
  return body;
}

for (const it of ITEMS) {
  it.prompt = buildPrompt(it);
}
