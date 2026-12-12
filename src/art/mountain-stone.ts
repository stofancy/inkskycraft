import type { SpriteDef } from './types';
import { COMMON_SPRITES } from './sprites_common';
import { PAL, inkOutline, pathFrom, rng, type Pt } from './style';

const ink = COMMON_SPRITES.find(s => s.id === 'item_ink')!;
const rim: Pt[] = [
  [-37, -13], [-22, -33], [-4, -39], [18, -36], [34, -21], [39, 3],
  [32, 19], [17, 34], [-6, 38], [-28, 30], [-39, 11],
];
const cracks: Pt[][] = [
  [[-33,-19], [-24,-16], [-20,-5], [-9,-3]],
  [[10,-37], [4,-28], [8,-23], [1,-14]],
  [[37,10], [22,12], [17,7], [6,9]],
  [[-14,34], [-8,27], [-13,21], [-5,11]],
];

// 金线沿石理开裂，石心嵌入与实际回收时同一颗墨珠。
export const mountainStoneSprite: SpriteDef = {
  id: 'e_inkstone', w: 84, h: 84, radius: 36, softGlow: true,
  draw(c) {
    const edge = pathFrom(rim);
    const rand = rng(1803);
    const wash = c.createLinearGradient(-18,-36,14,34);
    wash.addColorStop(0, '#bdb9a5');
    wash.addColorStop(.43, '#56666a');
    wash.addColorStop(1, '#1d292e');
    c.fillStyle = wash;
    c.fill(edge);
    c.save();
    c.clip(edge);
    for (let i = 0; i < rim.length; i++) {
      const [x,y] = rim[i], a = rim[(i+1)%rim.length], k = .57 + .24*rand();
      const facet = pathFrom([[x,y], a, [a[0]*k, a[1]*k], [x*.62, y*.62]]);
      c.fillStyle = i < 3 ? '#e9ebcc70' : i === 10 ? '#fff0ba58' : '#111b2370';
      c.fill(facet);
      c.strokeStyle = i < 4 ? '#fff9e099' : '#10191daa';
      c.lineWidth = 1.2;
      c.stroke(facet);
    }
    for (let i = 0; i < 160; i++) {
      c.fillStyle = i % 2 ? '#e8f0cc4a' : '#12171855';
      c.fillRect(rand()*80-40, rand()*80-40, .4+rand()*2.7, .4+rand());
    }
    c.lineJoin = 'round';
    for (const vein of cracks) {
      const path = pathFrom(vein, false);
      c.lineWidth = 4; c.strokeStyle = PAL.ink; c.stroke(path);
      c.lineWidth = 1.7; c.strokeStyle = PAL.gold; c.stroke(path);
    }
    c.restore();
    inkOutline(c, edge, 2.6);
    c.scale(1.45,1.45);
    c.beginPath();
    c.moveTo(0,-13); c.bezierCurveTo(3,-7,9,-2,9,5);
    c.bezierCurveTo(9,15,-9,15,-9,5); c.quadraticCurveTo(-9,0,0,-13);
    c.strokeStyle = '#ffdf98'; c.lineWidth = 4.8; c.stroke();
    ink.draw!(c,0);
  },
  glow(c) {
    c.strokeStyle = '#ff9f4e'; c.lineWidth = 1.3;
    for (const vein of cracks) c.stroke(pathFrom(vein, false));
    c.scale(1.45,1.45);
    ink.glow!(c,0);
  },
};

// 盾沿朝向来袭方向。铜包边、榫钉和中间的盾脊用来区别身后的白翼。
export const copperGuardSprite: SpriteDef = {
  id: 'fx_copper_guard', w: 72, h: 34, softGlow: true,
  draw(c) {
    c.scale(.8,.8);
    const plate = pathFrom([[-43,-17],[-18,-9],[0,-14],[18,-9],[43,-17],[35,1],[0,19],[-35,1]]);
    const bronze = c.createLinearGradient(0,-16,0,17);
    bronze.addColorStop(0, PAL.paper2);
    bronze.addColorStop(.24, PAL.bronze);
    bronze.addColorStop(.72, PAL.verdigris2);
    bronze.addColorStop(1, PAL.iron2);
    c.fillStyle = bronze;
    c.fill(plate);
    inkOutline(c, plate, 2.6);
    c.lineWidth = 2.1;
    c.strokeStyle = PAL.gold;
    c.stroke(pathFrom([[-39,-11],[-33,0],[0,16],[33,0],[39,-11]], false));
    for (const side of [-1,1]) {
      c.fillStyle = '#ffe6a5';
      for (const u of [16,27]) {
        c.beginPath();
        c.arc(u*side, 7-u*.38, 1.6, 0, 7);
        c.fill();
      }
      c.fillStyle = side < 0 ? PAL.gold : PAL.gold3;
      c.fill(pathFrom([[0,-14],[10*side,-5],[0,17]]));
    }
    const stud = pathFrom([[0,-9],[6,-3],[0,8],[-6,-3]]);
    c.fillStyle = PAL.cinnabar;
    c.fill(stud);
    inkOutline(c, stud, 1.4);
  },
  glow(c) {
    c.scale(.8,.8);
    c.strokeStyle = PAL.glowFire;
    c.lineWidth = 1.5;
    c.stroke(pathFrom([[-34,0],[0,16],[34,0]], false));
  },
};
