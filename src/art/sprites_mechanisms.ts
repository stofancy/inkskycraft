// 不同机关各有独立的发光区域。尤其灯舟的暖色光源要落在檐灯和窗纸上。
import type { SpriteDef } from './types';
import { PAL as P, brushStroke, dryBrush, goldTrim, inkOutline, pathFrom, type Pt } from './style';
import { body, ell, hatch, neon, ngon, orb, poly, rivetRing, seamLine, sym, TONE, type Ctx } from './b2_helpers';

const amber = '#ffd582';
const lamps: Pt[] = [[-38,-9],[27,-9],[75,-17]];

function paint(c: Ctx, path: Path2D, color: string, rim = 0) {
  c.fillStyle = color;
  c.fill(path);
  if (rim) inkOutline(c,path,rim);
}

function line(c: Ctx, path: Path2D, color: string, width: number) {
  c.lineWidth = width;
  c.strokeStyle = color;
  c.stroke(path);
}

// 船尾艄公压桨，船头两位乘客招手。靠明亮的衣领和面光保留小尺寸下的轮廓。
function passenger(c: Ctx, x: number, y: number, robe: string, pose: 'row' | 'sit' | 'wave') {
  c.save();
  c.translate(x,y);
  const boatman = pose === 'row';
  const arm: Pt[] = boatman ? [[-2,-7],[-10,-5],[-9,1]] :
    pose === 'wave' ? [[4,-6],[11,-11],[12,-23]] : [[4,-6],[7,-3],[4,2]];
  line(c,pathFrom(arm,false),P.ink,7);
  line(c,pathFrom(arm,false),robe,4);
  paint(c,ell(...arm[2],2.6).path,amber);
  paint(c,poly([[-6,-9],[3,-11],[8,12],[-9,12]]).path,robe,2);
  line(c,pathFrom([[-4,-9],[1,-2],[4,-8]],false),P.paper,2);
  paint(c,ell(0,-15,6,7).path,P.ink);
  paint(c,ell(boatman ? -2:2,-14,4,4.5).path,amber);
  if (boatman) {
    paint(c,poly([[-12,-18],[0,-26],[11,-18]]).path,P.gold,2);
    line(c,pathFrom([[-11,-18],[9,-18]],false),P.paper,1.5);
  } else {
    paint(c,ell(-2,-23,3.6).path,P.ink);
    line(c,pathFrom([[-6,-20],[2,-22]],false),P.gold,1.7);
  }
  c.restore();
}

function boat(c: Ctx) {
  c.lineCap = c.lineJoin = 'round';
  // 吃水线下的倒影和回水，给船身一条明确的水面基线。
  paint(c,ell(0,35,81,7).path,'#0b1529b0');
  for (const side of [-1,1]) {
    c.save(); c.scale(side,1);
    brushStroke(c,[[91,32],[64,38],[21,40]],.5,3,'#c6f6ed');
    brushStroke(c,[[76,42],[49,46],[24,45]],3,.4,'#78e1e8');
    c.restore();
  }
  for (let i = 0; i < 4; i++) {
    brushStroke(c,[[-31+i*4,41+i*4],[-5,42+i*4],[25-i*4,41+i*4]],3,1,'#ffbe51b0');
  }

  paint(c,new Path2D('M-84 4 Q-9 11 87 -1 L63 21 H-60Z'),P.bronze2,3);
  // 檐角、瓦垄和暖窗。
  c.fillStyle=P.cinnabar3;
  c.fillRect(-31,-23,50,39);
  c.fillStyle=amber;
  c.fillRect(-28,-18,45,28);
  for(let x=-27; x<=18; x+=7) {
    c.fillStyle=P.bronze2; c.fillRect(x,-21,2,34);
  }
  c.fillRect(-31,-6,50,2);
  for(const x of [-31,20]) {
    line(c,pathFrom([[x,-27],[x,14]],false),P.ink,6);
    line(c,pathFrom([[x-1,-24],[x-1,13]],false),P.cinnabar,2);
  }
  const roof = new Path2D('M-53 -35 Q-42 -28 -26 -45 H11 Q23 -31 39 -36 L29 -22 Q-6 -18 -43 -22 Z');
  paint(c,roof,'#223a40',3);
  dryBrush(c,roof,[-53,-45,92,28],P.paper3,{count:100,angle:1.5,len:7,alpha:.35});
  for(let i=-5;i<=5;i++) {
    line(c,pathFrom([[-7+i*3.3,-43],[-7+i*6.1,-23]],false),'#789691',1.2);
  }
  goldTrim(c,new Path2D('M-53 -35 Q-47 -16 -6 -21 Q34 -18 39 -36 M-30 -47 H14'),2.7);
  brushStroke(c,[[-34,-52],[-30,-47],[4,-47],[19,-52]],2,3,amber);
  line(c,new Path2D('M65 10 L65 -35 H80'),P.ink,4);
  line(c,new Path2D('M65 6 L65 -36 H80'),P.gold,1.7);
  for(const [x,y] of lamps) {
    line(c,pathFrom([[x,y-17],[x,y+15]],false),P.cinnabar3,3);
    paint(c,ell(x,y,8,10).path,P.cinnabar,1.7);
    paint(c,ell(x,y,5,9).path,amber);
    c.fillStyle='#c1492488';
    for (const dy of [-5,0,5]) c.fillRect(x-6,y+dy,12,1.3);
  }

  passenger(c,-58,3,'#468276','row');
  passenger(c,39,0,P.cinnabar,'sit');
  passenger(c,55,6,'#529bb0','wave');
  const hull = new Path2D('M-87 1 Q-11 27 89 -4 Q82 16 58 34 Q-2 39 -58 34 Q-79 22 -87 1Z');
  paint(c,hull,'#723220',3);
  dryBrush(c,hull,[-85,0,170,40],P.gold,{count:150,angle:0,alpha:.26,len:14});
  line(c,new Path2D('M-72 20 Q-9 38 76 15'),P.ink,6);
  goldTrim(c,new Path2D('M-86 2 Q-11 28 88 -3 M-69 20 Q-9 38 76 15'),2);
  brushStroke(c,[[-56,34],[-4,36],[57,34]],1,2,P.gold2);
  for (const x of [-44,-27,-10,7,24,41]) {
    paint(c,ell(x,20-.00155*x*x,1.8).path,amber);
  }
  line(c,new Path2D('M-48 -5 L-89 39'),P.ink,5);
  line(c,new Path2D('M-48 -5 L-89 39'),P.gold,2.1);
  paint(c,poly([[-78,21],[-74,25],[-86,43],[-93,38]]).path,P.bronze,1.5);
}

export const rescueBoat: SpriteDef = {
  id: 's2_rescueboat', w: 194, h: 120, radius: 18, draw: boat,
  glow(c) {
    for (const [x,y] of lamps) orb(c,x,y,13,'#ff6818',.4);
    for (let x=-23; x<=14; x+=7) {
      c.fillStyle='#d37a24';
      c.fillRect(x-2,-17,4,10);
      c.fillRect(x-2,-4,4,12);
    }
  },
};

// 缆桩也作镜架支点，保留原有六角底座和青玉轴心。
export const mooring: SpriteDef = {
  id:'s2_node', w:68, h:68, radius:18,
  draw(c) {
    const base = ngon(0,0,30,6,Math.PI/6);
    body(c,base,TONE.bronze,{bev:4});
    goldTrim(c,base.path,1.5);
    body(c,ell(0,0,20),TONE.iron,{line:2});
    rivetRing(c,0,0,24,6,2.2,P.gold,Math.PI/6);
    for (let i=0; i<3; i++) {
      c.save(); c.rotate(i*Math.PI/3);
      seamLine(c,[[-18,0],[18,0]],5,P.bronze,P.paper3);
      c.restore();
    }
    body(c,ell(0,0,11),TONE.verd);
    goldTrim(c,ell(0,0,12).path,2.4);
  },
  glow(c) { orb(c,0,0,8,'#69ded6',.7); },
};

const bolt: Pt[] = [[7,-16],[-6,1],[5,1],[-7,18]];
export const thunderPillar: SpriteDef = {
  id:'s3_pillar', w:70, h:110, radius:24,
  draw(c) {
    const shaft=sym([[10,-28],[15,33],[22,39],[22,46]]);
    body(c,shaft,TONE.verd,{bev:4});
    hatch(c,shaft,Math.PI/2,6,P.ink,1.2);
    body(c,sym([[1,-51],[8,-33],[15,-30],[23,-23],[15,-19]]),TONE.goldm);
    body(c,ell(0,-31,8),TONE.verd);
    for (const y of [-21,29,42]) {
      const w=y===42 ? 27 : 20;
      const ring=sym([[w-4,y-5],[w,y],[w-3,y+5]]);
      body(c,ring,TONE.bronze,{line:1.5});
      goldTrim(c,ring.path,1);
    }
    for (const d of [-1,1]) {
      c.save(); c.scale(d,1);
      brushStroke(c,[[19,-23],[28,-26],[30,-34]],5,.5,P.gold);
      brushStroke(c,[[17,30],[26,25],[26,17]],6,1,P.gold2);
      c.restore();
    }
    line(c,pathFrom(bolt,false),P.ink,8);
  },
  glow(c) {
    neon(c,bolt,'#62dded',3.5);
    orb(c,0,-31,9,'#62dded');
  },
};

export const thunderNode: SpriteDef = {
  id:'s3_node', w:56, h:56, radius:17, anchors:{root:[0,0]},
  draw(c) {
    const frame=ngon(0,0,24,4);
    body(c,frame,TONE.plum,{bev:3});
    goldTrim(c,frame.path,1.6);
    rivetRing(c,0,0,17,4,2,P.gold);
    body(c,ngon(0,0,13,8,Math.PI/8),TONE.night,{line:2});
    goldTrim(c,ngon(0,0,11,4).path,1.5);
  },
  glow(c) { orb(c,0,0,7,P.gold); },
};
