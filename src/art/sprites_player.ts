import type { SpriteDef } from './types';
import { ZHUQUE_PARTS } from './zhuque';
import { PAL, inkOutline, glowDot, pathFrom } from './style';
import { line, bevel, litFill } from './b1_helpers';

// 整机一张图，供图鉴、预览和挂点使用。战斗里由 zhuque.ts 的分件拼成会动的机体。
const player: SpriteDef = {
  id: 'player', w: 134, h: 119, pivot: [0, -35.6], radius: 3, image: 'art/player/phoenix/fighter.webp',
  draw(c) {
    c.fillStyle = PAL.cinnabar;
    c.beginPath(); c.moveTo(0, -58); c.lineTo(66, -24); c.lineTo(8, -14); c.lineTo(0, 58); c.lineTo(-8, -14); c.lineTo(-66, -24); c.fill();
  },
  anchors: { gun: [0, -38], gunL: [-7, -26], gunR: [7, -26], missileL: [-19, 6], missileR: [19, 6], engineL: [-3, 32], engineR: [3, 32] },
};

// ---- 墨矢 12x36（朝上） ----
const missile: SpriteDef = {
  id: 'player_missile', w: 12, h: 36, radius: 3,
  draw(ctx) {
    // 尾羽
    for (const sg of [-1, 1]) {
      const fp = pathFrom([[0, 4], [sg * 5.2, 9], [sg * 4.6, 15], [0, 12]], true, false);
      litFill(ctx, fp, [-5, 4, 10, 11], sg < 0 ? '#f0603a' : PAL.cinnabar, PAL.cinnabar, PAL.cinnabar3, { seed: 3 + sg, blots: 0 });
      inkOutline(ctx, fp, 0.9, PAL.ink, 5 + sg);
      line(ctx, [[sg * 0.5, 6], [sg * 4.2, 13]], 'rgba(255,220,180,0.6)', 0.5);
    }
    // 箭杆
    const shaft = pathFrom([[-1.6, -8], [1.6, -8], [1.9, 14], [-1.9, 14]], true);
    litFill(ctx, shaft, [-2, -8, 4, 22], '#4a4038', PAL.ink2, PAL.ink, { seed: 5, blots: 0 });
    inkOutline(ctx, shaft, 1, PAL.ink, 9);
    line(ctx, [[-0.6, -6], [-0.6, 12]], 'rgba(241,232,212,0.45)', 0.5);
    // 金环
    line(ctx, [[-1.9, 1], [1.9, 1]], PAL.gold, 1);
    // 笔锋形箭头
    const head = pathFrom([[0, -18], [3.6, -9], [1.8, -6.5], [-1.8, -6.5], [-3.6, -9]], true, false);
    litFill(ctx, head, [-3.6, -18, 7.2, 12], '#e9e2d0', '#8d867a', '#3a352f', { seed: 6, blots: 0 });
    bevel(ctx, head, 'rgba(255,255,255,0.6)', 'rgba(0,0,0,0.4)', 0.7, 1);
    inkOutline(ctx, head, 1.1, PAL.ink, 11);
    line(ctx, [[0, -16], [0, -7]], 'rgba(20,16,12,0.5)', 0.5);
  },
  glow(ctx) {
    glowDot(ctx, 0, 16, 6, PAL.glowFire, 0.3);
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createLinearGradient(0, 13, 0, 18);
    g.addColorStop(0, '#fff6e0'); g.addColorStop(0.5, '#ffb35a'); g.addColorStop(1, 'rgba(216,57,31,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(-1.6, 13); ctx.quadraticCurveTo(0, 20, 1.6, 13); ctx.fill();
    ctx.restore();
  },
};

// 白芯与碰撞半径一致，留一层浓墨，弹幕和泼墨掠过时仍能定位。
const focus: SpriteDef = {
  id: 'player_focus', w: 34, h: 34, radius: 3.2,
  draw(ctx) {
    ctx.fillStyle = '#051216';
    ctx.beginPath(); ctx.arc(0, 0, 7.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fffef1';
    ctx.beginPath(); ctx.arc(0, 0, this.radius!, 0, Math.PI * 2); ctx.fill();
  },
};

// 常态只取神兽原画中的一小片，在通用图集内烘焙，飞羽不再用实色三角片拼成。
const plume: SpriteDef = {
  id:'player_plume', w:24, h:64, image:'art/vfx/bomb/phoenix.webp',
  articulate(c,img) {
    const w=img.width/2, h=img.height/2;
    c.drawImage(img,w,h,w,h,-32,-32,64,64);
  },
  glow(c) {
    c.strokeStyle='#ff9c27';
    c.lineWidth=1.7;
    c.beginPath(); c.moveTo(-2,-28); c.bezierCurveTo(6,-8,-3,12,-3,27); c.stroke();
  },
  draw(c) {
    c.fillStyle='#bb3412';
    c.beginPath(); c.moveTo(0,-30); c.bezierCurveTo(12,0,8,9,-4,29);
    c.bezierCurveTo(-7,11,-10,-8,0,-30); c.fill();
  },
};
const wardHead: SpriteDef = {
  id:'player_ward_head', w:48, h:48, image:'art/vfx/bomb/azure.webp',
  draw(c) { glowDot(c,0,0,19,PAL.gold,.8); },
};
const wardBody: SpriteDef = {
  id:'player_ward_body', w:32, h:32, frames:2, image:'art/vfx/bomb/loong.webp',
  articulate(c,img,frame) {
    const w=img.width/2, h=img.height/2;
    c.drawImage(img,w*frame,0,w,h,-16,-16,32,32);
  },
  draw(c) { glowDot(c,0,0,14,'#52e8bf',.65); },
};

export const PLAYER_SPRITES: SpriteDef[] = [player, missile, focus, plume, wardHead, wardBody, ...ZHUQUE_PARTS];
