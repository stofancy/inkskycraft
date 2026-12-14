// 每个部件沿用自身挂点。这里的长宽为精灵局部坐标，镜像、侧倾和受击位移在提交时统一施加。
import { clamp } from '../core/math';
import type { Enemy } from '../game/enemy';
import type { Relief } from '../gl/relief';

type Part = (surface:Relief, piece:Enemy, motion:number) => void;
const sq = (x:number) => x*x;
const unit = (x:number) => clamp(x,0,1);

const breast:Part = (m,e,motion) => {
  const {load=0,kick=0,side=0}=e.data.sparrowPose??{};
  // 胸轴鎏金的一面随出招偏向亮翼。蓄满时俯首，弹出后仰起，机心仍卡在轴上。
  const tilt=motion*(Math.sin(e.age*3.2)*.055+side*(load*.22-kick*.19));
  const bow=motion*(Math.sin(e.age*4)*.036+.22*load-.33*kick);
  const hot=load+.7*Math.abs(kick);
  m.grid(e.info,0,20,22,(u,v)=>{
    const x=(u-.5)*250, y=(v-.5)*312;
    const depth=54*unit(1-sq(x/114)-sq((y-19)/163)) + 22*unit((y-60)/67)*(1-Math.abs(x)/125);
    const snout=unit((y-54)/64);
    const ridge=hot*unit(1-sq(x/24)-sq((y+14)/64));
    m.point(u,v,x+tilt*(depth-43),y-snout*(bow*depth+kick*6),
      depth-tilt*x+bow*(y-48),ridge*.55,ridge*.17,.025*ridge);
  });
};

// 单片翎羽绕根节开合，有独立的弧面与出平面的倾角。
function feather(m:Relief,x:number,y:number,a:number,bend:number,len:number,width:number,heat:number) {
  const sn=Math.sin(a),cs=Math.cos(a);
  m.grid(m.atlas.get('fx_peacock_feather'),0,4,10,(u,v)=>{
    const tip=1-v;
    const stem=len*tip*Math.cos(bend*tip*.62);
    const plume=(u-.5)*width;
    const gem=heat*unit(1-85*sq(v-.3)-14*sq(u-.5));
    m.point(u,v,x+sn*stem+cs*plume,y-cs*stem+sn*plume,
      tip*len*Math.sin(bend*tip)*.58-9*Math.abs(u-.5),gem*.04,gem,gem*.55);
  });
}

const peacockWing:Part = (m,e,motion) => {
  const {load=0,kick=0,side=0}=e.parent?.data.sparrowPose??{};
  const active=side===0 || side===(e.mirror?1:-1);
  const tension=active ? load : -load*.35;
  const lift=motion*(tension*.54-kick*(active ? .81 : .29));
  const fire=active && e.glow>1 ? Math.max(load,Math.abs(kick)) : 0;
  for(let i=0;i<5;i++) {
    const lag=Math.sin(e.age*4.3-i*.5)*motion;
    const width=1+(i-2)*.045;
    feather(m,54,29,-1.55+i*.205+lift*.25+lag*.048,lift+lag*.32,
      (235+25*Math.sin(.9*i))*width,67,fire*unit(2-Math.abs(4*load-i)));
  }
  m.grid(e.info,0,24,16,(u,v)=>{
    const x=(u-.5)*300, y=(v-.5)*224;
    const reach=unit((120-x)/270), free=unit((25-y)/75);
    // 只转翼骨外的飞羽，下方的三组炮管仍对准预警线。翼尖滞后一拍。
    const flap=lift+motion*.21*Math.sin(e.age*4.3-reach*1.65);
    const bank=flap*reach*free;
    const axis=18-.11*(120-x);
    const crest=11*Math.cos((y-x*.31)*.104)*free;
    const edge=fire*unit(1-18*Math.abs(reach-.92*tension))*free;
    m.point(u,v,120+(x-120)*Math.cos(bank*.57),axis+(y-axis)*Math.cos(bank)-reach*bank*26,
      crest+(axis-y)*Math.sin(bank)-sq((y-axis)/22)+22*reach*flap,
      .07*edge,.45*edge,.32*edge);
  });
  const lamp=m.atlas.get('fx_peacock_lamp');
  for (let i=0;i<3;i++) {
    const [x,y]=e.info.anchors['gun'+(i+1)];
    // 三连发每隔 .11 秒点亮下一枚，出火后按各自的行程回座。
    const flash=fire*unit(1-4*Math.abs(1-kick-i*.26));
    const h=(i===1?78:61)-flash*10*motion;
    m.grid(lamp,0,8,10,(u,v)=>{
      const dome=unit(1-4*sq(u-.5)-6*sq(v-.56));
      const hot=fire*.47*unit(2*dome-1)+flash*2*unit(1-sq((v-.95)/.34)-sq((u-.5)/.25));
      m.point(u,v,x+h*(u-.5)*.88,y+h*(v-.96),11+17*dome,hot,.36*hot,.075*hot);
    });
  }
};

const peacockTail:Part = (m,e,motion) => {
  const {load=0,kick=0}=e.parent?.data.sparrowPose??{};
  for(let i=4;i>=0;i--) {
    const lag=Math.sin(e.age*3.5-i*.6);
    const a=i*(.232+motion*(.096*load-.053*kick+.015*lag));
    const bend=motion*(.34*load-.57*kick+.18*lag);
    const hot=unit(1-.65*Math.abs(i-4*load))*load;
    feather(m,0,62,a,bend,172-i*9,47,hot);
    if(i) feather(m,0,62,-a,bend,172-i*9,47,hot);
  }
};

export const bossParts:Record<string,Part> = {
  b_sparrow_body:breast,
  b_sparrow_wing:peacockWing,
  b_sparrow_tail:peacockTail,
};
