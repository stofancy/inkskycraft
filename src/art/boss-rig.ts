// 每个部件沿用自身挂点。这里的长宽为精灵局部坐标，镜像、侧倾和受击位移在提交时统一施加。
import { clamp } from '../core/math';
import type { Enemy } from '../game/enemy';
import type { Relief } from '../gl/relief';
import { skyParts } from './heaven-rig';

export type Part = (surface:Relief, piece:Enemy, motion:number, clock:number) => void;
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


// 塔檐以三根链口为准。暗瓦朝下、金脊翻向天光，亮锁的冲击沿椽子传至两只悬灯。
const eave:Part = (m,e,motion) => {
  const {windup=0,strike=0,sinking}=e.data;
  const hit=e.parent?.data.stagger??0;
  const pitch=motion*(strike*.59-windup*.44+hit*.24+(sinking ? .66 : 0));
  const sine=Math.sin(pitch),cos=Math.cos(pitch);
  m.grid(e.info,0,24,12,(u,v)=>{
    const x=(u-.5)*368, y=(v-.5)*138;
    const rim=unit((Math.abs(x)-92)/60);
    const lamp=rim*unit((y-3)/42);
    const curve=24*unit(1-sq((v-.47)*1.94)) + 26*(1-sq(x/184));
    const depth=curve+1.9*Math.cos(x*.58)*unit(2.4-v*4);
    const socket=1-unit(sq((y-29)/28));
    const pivot=(1-.88*socket)*pitch;
    const swing=Math.sin(e.age*5.2+x*.014)*motion+pitch*1.6;
    const heat=windup+.9*strike;
    const lintel=heat*(1-rim)*unit(1-sq((v-.76)*6));
    m.point(u,v,x+lamp*10*swing,(y-31)*cos+31-depth*sine*unit(2*Math.abs(pivot))+rim*12*hit,
      depth*cos+(y-31)*sine,.45*lintel+lamp*heat*.4,.16*lintel,.015*lintel);
  });
};

const spire:Part = (m,e,motion) => {
  const writ=e.data.writ;
  if(writ) {
    // 塔轴沿实际中缝对开。两边绕上方的吊环后翻，腹内的金光从断面透出来。
    const open=unit(writ.t/.38), flash=Math.sin(open*Math.PI);
    const turn=open*open*(3-2*open)*(.34+.68*motion);
    const sn=Math.sin(turn), cs=Math.cos(turn);
    m.spill(e.x,e.y+119,285,.86*flash,1.44,.74,.21);
    for (const side of [-1,1]) m.grid(e.info,0,6,22,(u,v)=>{
      const a=side<0 ? 1-u : u, h=376*v-42;
      const z=30*unit(1-sq(72*a/53)), spark=flash*unit(1-a*3);
      const x=72*a*cs+z*sn+sn*(16+.45*h);
      m.point(.5+side*a*.5,v,side*x,h*(1-.26*sn)-146,z*cs-sn*(72*a+h*.46),
        1.7*spark,.8*spark,.15*spark);
    });
    return;
  }
  const {windup=0,strike=0,stagger=0}=e.data;
  const recoil=motion*(windup*.76-strike*.9+stagger);
  m.grid(e.info,0,12,22,(u,v)=>{
    const x=144*(u-.5),y=376*(v-.5);
    const bell=unit((y-104)/55);
    const crest=unit((-y-105)/62);
    const light=unit(1-sq((y-130)*.044)-sq(x*.033))*(windup+strike+.18);
    m.point(u,v,x+bell*motion*Math.sin(e.age*3.4)*7+crest*recoil*14,y-bell*6*recoil,
      30*unit(1-sq(x/53))+y*.18*recoil,light,.39*light,.07*light);
  });
};

const valve:Part = (m,e,motion) => {
  const {windup=0,strike=0,stagger=0,open=0}=e.data;
  const body=e.parent?.data;
  const wind=windup+(body?.windup??0)*.38;
  const slam=strike+(body?.strike??0)*.43;
  const tilt=.2+motion*(.094*Math.sin(e.age*2)+.57*wind+.43*open+.43*stagger-.57*slam);
  m.grid(e.info,0,21,24,(u,v)=>{
    const x=(u-.5)*296,y=(v-.5)*328, radius=135-x;
    const angle=Math.atan2(y,Math.max(8,radius));
    const band=unit(radius/115);
    const vault=band*(9*Math.cos(18*angle)+44*Math.sin(Math.PI*u)*(1-.6*sq(y/164)));
    // 壳从铜轴掀开，侧面出现珠光。挂链的下珠在折线的固定段。
    const pin=unit(1-sq((x-1)/92)-sq((y-70)/90));
    const a=tilt*(1-pin);
    const sheen=unit(1-6*Math.abs(u-(.86-.79*wind)));
    const light=(wind+.6*slam)*(.28*sheen+pin*.25);
    m.point(u,v,135-radius*Math.cos(a)-vault*Math.sin(a),y+7*slam*band,
      vault*Math.cos(a)-radius*Math.sin(a),light*.38,light*.86,light*1.38);
  });
};

const gills:Part = (m,e,motion) => {
  const {windup=0,strike=0,stagger=0}=e.data;
  m.grid(e.info,0,18,16,(u,v)=>{
    const x=(u-.5)*376,y=(v-.5)*318;
    const tassel=unit((Math.abs(x)-75)/53)*unit((y-2)/121);
    const breath=(.028*Math.sin(e.age*2.2)+windup*.11-strike*.07)*motion;
    const swish=motion*(Math.sin(e.age*3.8+x*.021)-stagger*3);
    const shadow=unit(1-sq(x/185)-sq(y/175));
    m.point(u,v,x*(1+breath)+tassel*13*swish,y+21*strike*tassel,shadow*64+12*tassel*swish);
  });
};

const riverLord:Part = (m,e,motion) => {
  const {windup=0,strike=0,stagger=0}=e.data;
  const snarl=unit(.15+.1*Math.sin(e.age*3.6)+.78*windup+strike+.31*stagger);
  const turn=motion*(-e.offRot+.092*Math.sin(e.age*3.4));
  m.grid(e.info,0,24,26,(u,v)=>{
    const x=282*(u-.5), y=262*(v-.5);
    const cheek=unit(1-sq(x/106)-sq((y+12)/125));
    const nose=unit(1-sq(x/52)-sq((y-27)/51));
    const beard=unit((Math.abs(x)-55)/65)*unit((y+50)/80);
    const curl=motion*(Math.sin(e.age*5-7*v+3*u)-.86*strike);
    const height=cheek*43+nose*47+beard*curl*27;
    // 上颚与下颚分开运动，露出后方的潮光。合口时下巴沿口缘压紧。
    const lip=unit(1-sq(x/59));
    const jaw=unit((v-.655)/.165);
    const throat=lip*unit(1-sq((v-.73)/.083))*snarl;
    const lift=(1-snarl)*lip*(18-34*jaw)*unit((y-12)/20);
    m.point(u,v,x+height*turn+7*beard*curl,y+lift+beard*curl*9+motion*snarl*nose*(-7),
      height-x*turn-31*throat+24*lip*jaw,.07*throat,throat*.89,throat*1.27);
  });
};

const pearl:Part = (m,e,motion) => {
  // 珠心折射的光斑跟着开瓣加快，金托不跟转。
  const bloom=e.data.bloom??0;
  const a=(e.age*.76+bloom*1.53)*motion;
  const cs=Math.cos(a),sn=Math.sin(a);
  m.grid(e.info,0,14,14,(u,v)=>{
    const x=u-.5,y=v-.454;
    const depth=unit(1-6.8*(x*x+y*y));
    const spot=depth*unit(1-64*(sq(x-.21*cs)+sq(y-.17*sn)));
    const heat=bloom*unit(1-28*(x*x+y*y));
    m.point(u,v,100*x,(v-.5)*100,32*Math.sqrt(depth),heat+.19*spot,heat*.74+.72*spot,heat*.25+spot);
  });
};

/** 官印的印钮、印面、流苏用同一张原画。印面是硬的，甩动时只有穗子滞后。 */
export function reliefStamp(m:Relief, tilt:number, press:number, time:number, strength:number) {
  const ca=Math.cos(tilt), sa=Math.sin(tilt);
  m.grid(m.atlas.get('pd-stamp'),0,20,16,(u,v)=>{
    const cord=unit((u-.835)*26)*unit((v-.26)*2.65);
    const tip=cord*cord*strength;
    const x=(u-.475)*132+tip*(27*tilt+8*Math.sin(time*5-v*5));
    const y=(v-.56)*132;
    const z=18*unit((.32-v)*8)+Math.min(1,u*16,(1-u)*16,v*16,(1-v)*16)*6;
    const glow=Math.max(0,1-13*Math.abs(u+v*.28-.38-.61*tilt))*strength*Math.abs(tilt);
    const heat=press*v*v;
    m.point(u,v,x*ca+z*sa,y*(1-.16*press)+tip*7,z*ca-x*sa,glow+.39*heat,.61*glow,.15*glow);
  });
}
const decree:Part=(m,e,motion,t)=>{
  const roll=e.data.tumble??0;
  const tilt=motion*(roll*.87+.09*Math.cos(t*3));
  reliefStamp(m,tilt,e.data.drop??0,t,motion);
};

export const bossParts:Record<string,Part> = {
  'pd-stamp':decree,
  b_sparrow_body:breast,
  b_sparrow_wing:peacockWing,
  b_sparrow_tail:peacockTail,
  m_pagoda:spire,
  m_pagoda_tier:eave,
  b_mirage_shell:valve,
  b_mirage_body:gills,
  b_mirage_head:riverLord,
  b_mirage_pearl:pearl,
  ...skyParts,
};
