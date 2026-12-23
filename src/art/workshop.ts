import type { SpriteDef } from './types';
import type { Enemy } from '../game/enemy';

// 胶片只保留每台机关的一幅原画。按关节组装分镜，在加载时做一次，战斗时只换帧。
// 图纸用 512×512 的坐标系，(256,256) 是机心。各个立轴、吊点和扇钉固定在主体上。
type Ctx = CanvasRenderingContext2D;
type Cut = (c: Ctx) => void;
type Rig = (c: Ctx, art: () => void, t: number) => void;

function clipped(c: Ctx, cut: Cut, paint: () => void, inverse=false) {
  c.save();
  c.beginPath();
  if (inverse) c.rect(0,0,512,512);
  cut(c);
  c.clip('evenodd');
  paint();
  c.restore();
}

function turn(c: Ctx, x: number, y: number, angle: number, paint: () => void) {
  c.save();
  c.translate(x,y); c.rotate(angle); c.translate(-x,-y);
  paint();
  c.restore();
}

function wings(bee: boolean): Rig {
  // 燕翼绕肩向后扫，双翅蜂的两对纸翅绕红印左右的小轴扇动。
  const points = bee ? [[0,42],[121,45],[192,218],[192,282],[101,382],[0,391]]
    : [[0,62],[129,67],[209,277],[210,401],[183,434],[0,441]];
  const wing = (c: Ctx, side: number) => {
    for (const [i,[x,y]] of points.entries()) {
      const u=side<0 ? x : 512-x;
      if (!i) c.moveTo(u,y); else c.lineTo(u,y);
    }
    c.closePath();
  };
  const offset = bee ? 66 : 50;
  const y = bee ? 253 : 333;
  return (c,art,t) => {
    const angle=(bee ? .25 : .18)*Math.sin(t);
    for (const side of [-1,1]) {
      const u=256+side*offset;
      c.fillStyle='#6b4120';
      c.beginPath(); c.ellipse(u,y,20,bee?39:68,0,0,Math.PI*2); c.fill();
      turn(c,u,y,angle*side,()=>clipped(c,c=>wing(c,side),art));
    }
    clipped(c,c=>{ wing(c,-1); wing(c,1); },art,true);
  };
}

const snail: Rig = (c,art,t) => {
  art();
  // 外圈的四个铜箍钉在甲上，只有内圈的墨涡倒转。
  clipped(c,c=>c.arc(256,218,128,0,Math.PI*2),()=>turn(c,256,218,-t,art));
};

const fan: Rig = (c,art,t) => {
  const rib=(c:Ctx,side:number)=>{
    c.moveTo(256,339); c.lineTo(256+side*112,0); c.lineTo(256+side*256,0);
    c.lineTo(256+side*256,512); c.lineTo(256+side*136,512); c.closePath();
  };
  clipped(c,c=>{rib(c,-1);rib(c,1);},art,true);
  // 外侧扇骨向内叠，扇钉不动。
  for (const side of [-1,1]) turn(c,256,339,-side*.125*(1-Math.cos(t)),()=>clipped(c,c=>rib(c,side),art));
  clipped(c,c=>c.arc(256,339,33,0,Math.PI*2),art);
};

const bell: Rig = (c,art,t) => {
  const dome:Cut=c=>{
    c.moveTo(224,153);c.lineTo(279,153);c.lineTo(305,180);c.lineTo(316,265);
    c.lineTo(340,323);c.lineTo(165,323);c.lineTo(190,263);c.lineTo(201,180);c.closePath();
  };
  art();
  clipped(c,dome,()=>{
    c.fillStyle='#241a18';c.fillRect(159,150,187,181);
  });
  turn(c,252,150,.19*Math.sin(t),()=>clipped(c,dome,art));
};

const winch: Rig = (c,art,t) => {
  const clamps:Cut=c=>{ c.rect(56,312,119,198); c.rect(337,312,119,198); };
  clipped(c,clamps,art,true);
  c.save();
  c.translate(0,-13*(1-Math.cos(t)));
  clipped(c,clamps,art);
  c.restore();
  // 卷筒上沿的铜缆交替吃光，预热的橙色出口始终在光束起点上方。
  const x=222+68*t/Math.PI;
  c.strokeStyle='#ffde84'; c.lineWidth=7;
  c.beginPath(); c.moveTo(x+14,192); c.lineTo(x-11,271); c.stroke();
};

const rigs: Record<string,[number,number,Rig]> = {
  e_swallow:[80,3,wings(false)], e_sealbee:[64,3,wings(true)], e_inksnail:[92,6,snail],
  e_shieldkite:[100,3,fan], e_bellboat:[104,3,bell], e_bridgebreaker:[104,3,winch],
};

export function bindWorkshop(def: SpriteDef): boolean {
  const rig=rigs[def.id];
  if (!rig) return false;
  const [size,count,bake]=rig;
  def.w=def.h=size;
  def.frames=count;
  def.image='art/enemies/ch1/workshop/'+def.id.slice(2)+'.png';
  delete def.glow;
  def.articulate=(c,img,frame)=>{
    c.save();
    c.scale(size/512,size/512);
    c.translate(-256,-256);
    const angle=bake===snail ? frame/count*Math.PI*2
      : (bake===fan || bake===winch ? frame : frame-1)*Math.PI/2;
    bake(c,()=>c.drawImage(img,0,0,512,512),angle);
    c.restore();
  };
  return true;
}

// 三格往返共用中间姿势。收扇、卷绳、敲钟取实际招式时钟，封住机关立即停下。
const beat=[1,2,1,0];
export function workshopFrame(e: Enemy, t: number, reduced: boolean): number | undefined {
  const still=reduced || e.sealed>0;
  const remaining=(e.data.windupUntil ?? -1)-t;
  switch (e.info.id) {
    case 'e_swallow': return still ? 1 : beat[Math.floor(e.age*7)%4];
    case 'e_sealbee': return still ? 1 : beat[Math.floor(e.age*(remaining>0 ? 14:9))%4];
    case 'e_inksnail': return still ? 0 : Math.floor(e.age*5)%6;
    case 'e_shieldkite': return remaining>0 ? 0 : e.data.linkTo ? 1 : 2;
    case 'e_bellboat':
      if (still || remaining<-.35) return 1;
      return remaining>0 ? 0 : 2;
    case 'e_bridgebreaker':
      if (e.data.beam && !e.data.beam.dead) return 2;
      return remaining>0 ? (remaining>.5 ? 0 : 1) : 0;
  }
}
