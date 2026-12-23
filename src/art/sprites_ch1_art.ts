// 第一章玩家机与敌机分镜。只登记已接入的家族，同族共享 PNG。
import type { SpriteDef } from './types';
import { bindActorSheet, trimActor } from './sheets';
import { stage1ExtraSprites } from './sprites_stage1_extra';
import { bindWorkshop } from './workshop';

const ENEMY_ART: Record<string, string> = {
  e_hornet: 'hornet', e_crane: 'crane', e_turtle: 'turtle',
  e_turret: 'turret', e_turtle_gun: 'turret',
  e_kite: 'kite', e_chariot: 'carrier',
  e_mountainape: 'ape',
};
/** 第一幕的机械和贴图分镜都由世界按机龄推进。 */
export const SHEETED = new Set(stage1ExtraSprites.filter(d => d.frames).map(d => d.id));

// 16 帧分镜里的平飞、左倾和右倾映射回旧画法的五种姿势。仅当 PNG 加载失败才使用。
const BANK = [2, 2, 2, 2, 1, 1, 0, 0, 2, 2, 2, 2, 3, 3, 4, 4];

// 共同透明边以源像素计。尽量落在 4 单位遮罩格的边上，保留轮廓、机心与炮口。
const RUNTIME: Record<string, [number, number, number?, number?]> = {
  hornet: [54.6, 48], crane: [72.8, 64, 9, 43], turtle: [99.4, 80, 20, 10], turret: [92, 64],
  kite: [118.7, 96, 17, 11], carrier: [145.6, 128, 7, 48], ape: [127.4, 112, 9, 26],
};

export function applyCh1Art(all: SpriteDef[]): void {
  for (const def of all) {
    if (def.id === 'player') {
      def.w = def.h = 145.134;
      bindActorSheet(def, 'player/xiaoman', 10, BANK);
      trimActor(def,48,0);
      continue;
    }
    if (bindWorkshop(def)) { SHEETED.add(def.id); continue; }
    const family = ENEMY_ART[def.id];
    if (!family) continue;
    const [frame, body, x=0, y=0] = RUNTIME[family];
    const k = Math.min(1.15, Math.max(0.75, def.w / body));
    def.w = def.h = frame * k;
    bindActorSheet(def, `enemies/ch1/${family}`, 10);
    if (x || y) trimActor(def,x,y);
    SHEETED.add(def.id);
  }
}
