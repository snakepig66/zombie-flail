// 关卡：每 5 波算一关，每关换一张场地背景与专属关卡机制。
// 第 1~15 波正好三关；无尽模式从第 4 关起，四张背景轮着用。

export const STAGES = [
  { key: 'bg_wasteland', name: '荒地', mechanic: 'barrels', mechanicName: '油桶遍地' },
  { key: 'bg_graveyard', name: '墓地', mechanic: 'tomb', mechanicName: '招魂墓碑' },
  { key: 'bg_street', name: '废街', mechanic: 'tesla', mechanicName: '高压电网' },
  { key: 'bg_castle', name: '古堡', mechanic: 'pillar', mechanicName: '反弹石柱' },
];

export const WAVES_PER_STAGE = 5;

// 第几关、这一关的背景、是不是这一关的第一波。wave 从 1 开始；不是数字时按第 1 波算。
export function stageOf(wave) {
  const w = typeof wave === 'number' && isFinite(wave) && wave >= 1 ? Math.floor(wave) : 1;
  const no = Math.floor((w - 1) / WAVES_PER_STAGE) + 1;
  const stage = STAGES[(no - 1) % STAGES.length];
  return { no, key: stage.key, name: stage.name, mechanic: stage.mechanic, mechanicName: stage.mechanicName, first: (w - 1) % WAVES_PER_STAGE === 0 };
}
