// UI 按角色、表情和结局拼接的资源。构建检查复用同一份登记，文件丢失仍能报出路径。
// 已有绘制图标的天赋。其余使用天赋定义中的印字。
export const PASSIVE_IMG_IDS = new Set(['R1', 'R4', 'B1', 'B4', 'T1', 'T4', 'W1', 'W2', 'W4', 'I1', 'I2', 'I4', 'Q1', 'Q2', 'Q4']);

export const actorIds: Record<string, string> = {
  '小满': 'xiaoman', '朱雀': 'xiaoman', '曜雀': 'chiyan', '赤燕': 'chiyan', '老盾': 'laodun', '墨鸢': 'moyuan', '算盘': 'suanpan',
  '掌门': 'zhangmen', '铜雀': 'tongque', '纸龙': 'zhilong', '工头': 'gongtou', '藏灯': 'mirage', '蜃': 'mirage',
};
export const portraits: Record<string, string> = { '青璃': 'qingli', '衡天': 'hengtian', '雷公': 'leigong' };
export const expressions: Record<string, string> = { '平静': 'calm', '坚定': 'calm', '得意': 'smug', '着急': 'alarmed', '急切': 'alarmed' };

export const EPILOGUE_ART: Record<string, string> = {
  homecoming: 'art/epilogue/homecoming.webp',
  bridge: 'art/epilogue/bridge.webp',
  boat: 'art/epilogue/boat.webp',
  city: 'art/epilogue/city.webp',
};
