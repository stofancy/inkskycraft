// 墨金长命锁。以锁眼为原点，锁梁和锁面一起沿笔锋断开。
import { clamp, TAU } from '../core/math';
import { PAL as P, brushStroke, dryBrush, goldTrim, inkOutline, pathFrom, rng } from './style';

type Ctx = CanvasRenderingContext2D;
const unit = (n: number) => clamp(n, 0, 1);
const glint = '#ffe5a1';
const cutAngle = -Math.PI / 4;

function stroke(c: Ctx, p: Path2D, color: string | CanvasGradient, width: number) {
  c.lineWidth = width;
  c.strokeStyle = color;
  c.stroke(p);
}

function plate(c: Ctx, p: Path2D, color: string | CanvasGradient, rim = 0) {
  c.fillStyle = color;
  c.fill(p);
  if (rim) inkOutline(c, p, rim);
}

function disk(x: number, y: number, radius: number) {
  const p = new Path2D();
  p.arc(x, y, radius, 0, TAU);
  return p;
}

function sheen(c: Ctx, top: number, bottom: number, colors: string[]) {
  const g = c.createLinearGradient(0, top, 0, bottom);
  colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
  return g;
}

// 反复使用的锻铁链节和锁身按两倍分辨率烘焙，保留铜锈和凿刻纹理。
function engrave(w: number, h: number, paint: (c: Ctx) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = w * 2;
  canvas.height = h * 2;
  const c = canvas.getContext('2d')!;
  c.scale(2, 2);
  c.translate(w / 2, h / 2);
  c.lineCap = c.lineJoin = 'round';
  paint(c);
  return canvas;
}

function forgeLink(c: Ctx, edge: boolean) {
  const r = edge ? 4 : 18;
  const p = new Path2D();
  p.roundRect(-36, -r, 72, r * 2, r);
  stroke(c, p, P.ink, 20);
  stroke(c, p, sheen(c, -r-8, r+8, ['#978765', P.iron2, '#161a1a', '#646259', P.iron2]), 13);
  c.save();
  c.translate(0, -4);
  stroke(c, p, '#baa57c9a', 1.7);
  c.restore();
  const random = rng(edge ? 77 : 2);
  for (let j = 0; j < 37; j++) {
    const x = random() * 35 - 18, y = (j%2 ? r : -r) + random()*11 - 5;
    stroke(c, pathFrom([[x, y], [x + random()*6, y-2]], false), j%4 ? '#1417189a' : '#f6d99177', 1);
  }
  for (const side of [-1, 1]) {
    const band = new Path2D();
    band.rect(-6, side*r - 7, 12, 14);
    plate(c, band, sheen(c, side*r-7, side*r+7, [glint, P.gold2, P.gold3]), 1.5);
    stroke(c, pathFrom([[-3,side*r-6], [-3,side*r+5]],false), P.gold, 1.7);
  }
}

function forgeLock(c: Ctx) {
  c.translate(0, 46);
  const brass = sheen(c, -80, 77, [glint, P.gold2, P.gold3, P.gold, P.bronze]);
  const bow = new Path2D('M-73 -54 V-111 A73 73 0 0 1 73 -111 V-54');
  stroke(c, bow, P.ink, 40);
  stroke(c, bow, sheen(c,-196,-60,['#ac9969',P.iron2,'#17191b','#464440',P.ink]), 32);
  c.save();
  c.translate(-5,-8);
  stroke(c, bow, '#e6c67c88', 3.5);
  c.restore();
  for (const side of [-1, 1]) {
    for (const y of [-111, -91]) {
      const collar = new Path2D();
      collar.roundRect(side*73-21, y, 42, 12, 3);
      plate(c, collar, sheen(c,y,y+12,[glint,P.gold2,P.bronze2]), 3);
    }
    const eye = disk(143*side, 0, 25);
    stroke(c, eye, P.ink, 24);
    stroke(c, eye, brass, 15);
    stroke(c, eye, P.gold, 2);
  }

  const body = new Path2D('M-93 -77 H93 L107 -63 H136 L148 -51 V49 L135 60 H104 L83 78 H34 L22 90 H-22 L-34 78 H-83 L-104 60 H-135 L-148 49 V-51 L-136 -63 H-107 Z');
  c.save(); c.translate(0, 8);
  plate(c, body, P.bronze2, 5);
  c.restore();
  plate(c, body, brass, 5);
  c.save(); c.scale(.95,.9);
  plate(c, body, sheen(c,-63,58,['#242625','#314140',P.iron2,'#191c1d']), 3);
  dryBrush(c,body,[-159,-78,318,162],P.paper2,{count:440,angle:-.7,len:19,alpha:.18});
  c.scale(.95,.91);
  stroke(c,body,P.gold2,1.6);
  c.restore();

  // 左右两片卷云透雕，八枚包铜铆钉。
  const scroll = new Path2D('M78 43 Q100 35 102 15 C104 3 124 5 119 17 C117 23 108 19 113 14 M103 10 C130 1 132 -20 110 -20 C107 -48 80 -40 88 -23 C91 -16 102 -18 99 -26 M127 -6 Q133 -31 114 -31 M78 25 Q94 24 88 1 Q82 -9 95 -6 Q100 -7 98 2');
  for (const side of [-1, 1]) {
    c.save(); c.scale(side, 1);
    stroke(c, scroll, P.ink, 7);
    goldTrim(c, scroll, 2.5);
    for (const y of [-40,40]) {
      for (const x of [80,125]) {
        plate(c, disk(x, y, 5), brass, 1.5);
        plate(c, disk(x-1, y-2, 1.8), glint);
      }
    }
    c.restore();
  }

  plate(c, disk(0,0,83), P.ink, 3);
  stroke(c, disk(0,0,77), P.bronze, 9);
  goldTrim(c, disk(0,0,82), 2.3);
  for (let i = 0; i < 24; i++) {
    c.rotate(TAU/24);
    const tooth = pathFrom([[-5,-71],[-7,-78],[6,-78],[4,-72]]);
    plate(c,tooth, i%3 ? P.bronze2 : P.gold2, 1.5);
    stroke(c,pathFrom([[-6,-78],[5,-78]],false),P.gold,1.2);
  }
  const core = disk(0,0,65);
  plate(c, core, sheen(c, -65,65,['#fa6234',P.cinnabar,P.cinnabar2,P.cinnabar3]), 6);
  dryBrush(c,core,[-65,-65,130,130],glint,{count:175,alpha:.2,angle:-.7});
  goldTrim(c,core,3);
  stroke(c, disk(0,0,55), '#ffc788a0', 1.8);
  const hole = new Path2D('M-10 3 A21 21 0 1 1 10 3 L18 34 H-18 Z');
  plate(c,hole,'#100e12',6);
  goldTrim(c,hole,3);
  brushStroke(c,[[-13,-19],[-9,-26],[4,-29]],1,3,P.bronze);
}

let sprites: ReturnType<typeof forge> | undefined;
function forge() {
  return {
    lock: engrave(370,332,forgeLock),
    broad: engrave(100,60,c => forgeLink(c,false)),
    narrow: engrave(100,60,c => forgeLink(c,true)),
  };
}

function chains(c: Ctx, t: number, age: number, { broad, narrow }: ReturnType<typeof forge>) {
  for (const side of [-1,1]) {
    c.save();
    c.scale(side,1);
    // 每节受力稍晚，近端先向外甩，远端再跟着收紧。
    for (const i of [1,3,5,7,0,2,4,6]) {
      const u = Math.max(0, age - .023*i);
      const x = 179 + i*51 + u*(205 + 215*u);
      const y = -i*i*2.3 + Math.sin(t*4 + i*.46)*2 + 570*u*u - u*(141 + 21*side);
      if (x > 507) continue;
      c.save();
      c.translate(x,y);
      c.rotate(-i*.083 + u*(i%2 ? 1.9 : -.87));
      c.drawImage(i%2 ? broad : narrow,-50,-30,100,60);
      c.restore();
    }
    c.restore();
  }
}

function tassel(c: Ctx, t: number, age: number) {
  c.save();
  c.translate(0, 97);
  c.rotate(.11*Math.sin(t*2.5) + age*.48);
  stroke(c,disk(0,6,11),P.ink,7);
  stroke(c,disk(0,6,11),P.gold2,4);
  plate(c,disk(0,21,9), P.cinnabar2, 3);
  for (let i=-8;i<=8;i++) {
    const dx = 11*Math.sin(t*3+i*.07) + 22*age;
    const strand = new Path2D();
    strand.moveTo(i*.73,26);
    strand.quadraticCurveTo(i*1.3-dx*.35,45,i*1.5+dx,84 - (i*i)%13);
    stroke(c,strand,i%4 ? P.cinnabar2 : P.cinnabar, 2.8);
  }
  for (let i=0;i<3;i++) stroke(c,pathFrom([[-8,26+i*3],[8,26+i*3]],false),P.gold,2);
  c.restore();
}

// 沿同一条切线裁出上下两块锁体，保留断面亮边。
function halves(c: Ctx, time: number, age: number, lock: HTMLCanvasElement) {
  const u = Math.max(0, age-.05);
  for (const side of [-1,1]) {
    c.save();
    c.globalAlpha *= unit((1.18-u)*3);
    c.translate(side*238*u, side*188*u + 560*u*u - 176*u);
    c.rotate(side*u*1.55 + cutAngle);
    c.beginPath();
    c.rect(-290,0,580,side*300);
    c.clip();
    c.rotate(-cutAngle);
    if (side === 1) tassel(c,time,u);
    c.drawImage(lock,-185,-212,370,332);
    c.rotate(cutAngle);
    c.globalAlpha *= unit((.65-u)*3);
    stroke(c,pathFrom([[-109,0],[108,0]],false),glint,8);
    c.restore();
  }
}

function burst(c: Ctx, age: number) {
  const random = rng(137);
  const fade = unit(1-age/.32);
  if (fade>0) {
    c.save();
    c.rotate(cutAngle);
    c.globalAlpha *= fade;
    const x = Math.min(390,age*6400+58);
    const slash = pathFrom([[-354,2],[-85,-9],[0,-17],[x,0],[-23,11]]);
    plate(c,slash,glint);
    plate(c,pathFrom([[-310,1],[0,-6],[x,0],[17,6]]),P.glowWhite);
    c.restore();
  }
  for (let i=0; i<66; i++) {
    const a = random()*TAU, v = 90 + random()*488;
    const size = 1+random()**3*9, life = .42 + random()*.95;
    if (age>=life) continue;
    c.save();
    c.translate(Math.cos(a)*(49+v*age),Math.sin(a)*(49+v*age) + 410*age*age - 174*age);
    c.rotate(a+age*(i%9-4));
    c.scale(size,size);
    c.globalAlpha *= unit((life-age)*4);
    plate(c,pathFrom([[-1,0],[.1,-.62],[2,.3],[.6,.7]]),[P.ink,P.gold2,P.cinnabar,glint][i%4]);
    c.restore();
  }
}

export function drawInkLock(c: CanvasRenderingContext2D, time: number, breakTime: number): void {
  if (breakTime >= 1.4) return;
  sprites ??= forge();
  c.save();
  c.translate(450,650);
  c.lineCap = c.lineJoin = 'round';
  chains(c,time,breakTime,sprites);
  if (breakTime<0) {
    tassel(c,time,0);
    c.drawImage(sprites.lock,-185,-212,370,332);
    const pulse = .5+.5*Math.sin(time*5);
    c.globalAlpha *= .35 + .55*pulse;
    stroke(c, disk(0,0,56),glint,1.2+pulse*2.1);
    stroke(c, disk(0,0,61),P.cinnabar,3);
  } else {
    halves(c,time,breakTime,sprites.lock);
    burst(c,breakTime);
  }
  c.restore();
}
