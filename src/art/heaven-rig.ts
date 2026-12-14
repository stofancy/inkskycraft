// 天门守将。光从蓄力的那只锤经肩甲打回眉心，再随落雷换到鼓面。
import type { Part } from './boss-rig';
import { clamp } from '../core/math';

const sq = (x:number) => x*x;
const unit = (x:number) => clamp(x,0,1);
const hill = (x:number,y:number) => unit(1-x*x-y*y);

const guardian:Part = (m,e,motion,t) => {
  const raised=e.children.find(c=>!c.dead && c.def.sprite==='m_leigong_hammer' && c.frame);
  const arm=raised ? Math.sign(raised.offX) : 0;
  const lift=raised ? unit((98-raised.offY)/62) : 0;
  const fork=raised?.data.fork;
  const pulse=fork ? unit((t-fork.start)/fork.warn) : 0;
  const roll=motion*(e.angle*.42+.068*Math.sin(e.age*3.8));
  const bow=e.data.writ ? Math.sin(Math.PI*unit(e.data.writ.t/.49)) : 0;
  const brow=motion*(Math.sin(e.age*3.1)*.12+lift*.35-pulse*.51-.54*bow);
  m.grid(e.info,0,32,26,(u,v)=>{
    const x=e.info.w*(u-.5),y=e.info.h*(v-.5),edge=Math.abs(x);
    const cheek=hill(x/116,(y+60)/101);
    const beak=hill(x/36,(y+26)/52);
    const face=53*cheek+43*beak;
    const shoulder=hill((edge-173)/116,(y-37)/104);
    const silk=unit((edge-110)/104)*unit((30-y)/74);
    const shiver=motion*silk*Math.sin(3.8*t+8*u+5*v);
    const up=arm===Math.sign(x) ? lift : -.47*lift;
    const height=face+49*shoulder+17*shiver;
    const rx=x+face*roll+13*shiver;
    const ry=y-brow*face-24*motion*up*shoulder+21*shiver;
    const flare=2*pulse*hill(x/28,(y+92)/32);
    const spark=Math.max(up,0)*shoulder*unit(1-4*Math.abs((y-26)/114-(edge-118)/98));
    m.point(u,v,rx,ry,height-roll*x+brow*(y+33)*cheek,
      .73*flare+.37*spark,.29*flare+.11*spark,flare+.045*spark);
  });
};

const lion:Part = (m,e,motion,t) => {
  const lift=unit((98-e.offY)/62);
  const fork=e.data.fork;
  const strike=fork ? unit(1-(t-fork.start)/.32) : 0;
  const bank=motion*(e.offRot*.64-.28*lift+.43*strike);
  const sn=Math.sin(bank),cs=Math.cos(bank);
  const open=lift+strike;
  if(open>0) m.spill(e.x,e.y,218,motion*(strike+.38*lift),1.25,.56,.18);
  m.grid(e.info,0,12,16,(u,v)=>{
    const x=(u-.5)*128,y=(v-.5)*136-12;
    const socket=hill(x/60,y/62);
    const jaw=hill(x/33,(y-16)/23);
    const depth=socket*31-jaw*18;
    const throat=jaw*(open*.96+(fork ? .58 : 0));
    const swing=motion*unit((x-15)/46)*unit((-y-39)/27);
    const dx=x+9*swing*Math.sin(e.age*9+u*6);
    const dy=cs*y-sn*(depth-25)+motion*jaw*open*5;
    m.point(u,v,dx,dy,depth*cs+y*sn,throat,throat*.31,(fork ? 1.8 : .08)*throat);
  });
};

const drum:Part = (m,e,motion,t) => {
  const beat=e.data.beat;
  const phase=beat ? unit((t-beat.start)/beat.warn) : 0;
  const strike=unit((e.scaleX-1)/.24);
  if(phase+strike>0) m.spill(e.x,e.y,224,motion*(strike+.35*phase),.77,.31,1.46);
  m.grid(e.info,0,18,18,(u,v)=>{
    const x=(u-.5)*126,y=(v-.5)*126,r=Math.hypot(x,y);
    const wave=unit(1-r/45)*motion*(-phase*8+strike*16*Math.cos(.19*r-7*strike));
    const echo=unit(1-sq((r-48*(1-phase))/9))*phase;
    const z=16*unit(1-sq(r/62))+wave;
    m.point(u,v,x,y, z,.58*echo,.36*echo,echo);
  });
};


// 上颌的弧形唇线也是下颌的铰链。张口时在两者之间补出向后凹入的鲸须和咽喉。
// 两边眼眶与城楼分属头和背部，翻身时只有脊背和远端的尾鳍显著横移。
const whale:Part = (m,e,motion,t) => {
  const open=unit(e.data.gulp??0);
  const roll=motion*(.057*Math.sin(t*1.7)+e.angle*.57);
  const surge=motion*Math.sin(e.age*2.3);
  const seam=(x:number)=>.88-.026*sq(sq(x/224));
  const gape=(x:number)=>open*unit(1-sq(x/193));
  m.grid(e.info,0,32,26,(u,v)=>{
    const x=(u-.5)*520,z=seam(x)*v,y=720*(z-.5);
    const crown=hill(x/251,(y-130)/243);
    const tail=unit((-y-212)/137);
    const lip=unit((y-229)/42);
    const jaw=gape(x);
    const back=hill(x/254,(y+112)/148);
    const sail=tail*motion*Math.sin(e.age*2.5+u*1.73);
    const dx=roll*109*(crown*.63+back)*(1-lip)+26*sail;
    const shine=jaw*lip*lip;
    const palace=back*(.065+.058*Math.sin(x*.12+t*2));
    m.point(u,z,x+dx,y+tail*39*sail-jaw*29*lip+back*9*surge,
      95*crown+66*back+102*sail-roll*x-27*lip,
      palace,.42*shine+palace*.47,.66*shine);
  });
  if(open>.001) {
    m.grid(m.atlas.get('fx_whale_throat'),0,32,10,(u,v)=>{
      const x=(u-.5)*386,y=720*(seam(x)-.5);
      const jaw=gape(x);
      const trough=Math.sin(v*Math.PI);
      const glint=jaw*unit(1-v*3)*(.5+.5*Math.sin(t*13+u*19));
      m.point(u,v,x,y+jaw*(76*v-29),-135*jaw*trough-roll*x,0,.54*glint,.84*glint);
    });
  }
  m.grid(e.info,0,32,6,(u,v)=>{
    const x=(u-.5)*520,h=seam(x),z=h+(1-h)*v;
    const y=720*(z-.5);
    const jaw=gape(x),a=jaw*.8;
    const relief=unit(1-sq(x/241))*(17+32*Math.sin(v*Math.PI));
    const glow=jaw*unit(1-v*4);
    m.point(u,z,x,y+jaw*47-(z-h)*720*(1-Math.cos(a)),
      relief-roll*x-Math.sin(a)*(z-h)*720,.05*glow,.52*glow,.72*glow);
  });
};

const eye:Part = (m,e,motion,t) => {
  const hot=e.data.charging ? 1 : 0;
  const blind=e.data.stunned ? 1 : 0;
  const focus=motion*(e.data.aimed ? 0 : 6+3*Math.sin(t*2.3));
  m.grid(e.info,0,12,12,(u,v)=>{
    const x=(u-.5)*76,y=(v-.5)*76;
    const dome=hill(x/34,y/33);
    const spark=dome*unit(.76+.31*Math.cos(t*8)-Math.abs(x)*.021);
    m.point(u,v,x+dome*focus,y+3*dome,20*Math.sqrt(dome),
      blind*spark,.71*hot*spark,hot*spark);
  });
};

const fin:Part = (m,e,motion,t) => {
  const crest=e.data.exposed ? 1 : unit(e.glow-1);
  const tilt=motion*(.37*Math.sin(e.age*3.4)+e.offRot*.44);
  m.grid(e.info,0,20,16,(u,v)=>{
    const x=(u-.5)*258,y=(v-.5)*224, span=unit((94-x)/218);
    const wave=motion*Math.sin(t*4.3+2.8*u);
    const a=span*(tilt+.24*wave);
    const bone=22*hill(x/124,y/100);
    const edge=crest*unit(1-sq((v-.47-.28*u)*6));
    m.point(u,v,94+(x-94)*Math.cos(a*.67),22+(y-22)*Math.cos(a)+28*wave*span,
      bone+(94-x)*Math.sin(a)*.6,edge*.13,edge*.57,edge*.76);
  });
};

// 身体与天城连在一起。振翅传到肩甲后才昂首，眼睛始终朝向战场。
const roc:Part = (m,e,motion,t) => {
  const pitch=motion*(.13*Math.sin(t*3.4)+.52*e.angle);
  const lurk=unit((e.y-306)/94);
  m.grid(e.info,0,22,23,(u,v)=>{
    const x=(u-.5)*300,y=(v-.5)*380;
    const cheek=hill(x/143,(y-20)/124),bill=hill(x/42,(y-87)/103);
    const city=unit((-y-51)/101);
    const elevation=49*cheek+32*bill;
    const light=lurk*hill(x/37,(y-135)/35);
    m.point(u,v,x+(elevation+city*32)*pitch,y-13*city*pitch-bill*12*lurk,
      elevation+27*city-pitch*x,light,.39*light,.08*light);
  });
};

const pinion:Part = (m,e,motion,t) => {
  const up=e.offRot*(e.mirror ? -1 : 1);
  const hot=unit(e.glow-1);
  // 前排金翎领拍，后排星羽缓一瞬才绷直。羽根在翼面之下，三处风眼不跟着翼尖飘。
  for(let i=0;i<7;i++) {
    const even=i%2===0;
    const lag=Math.sin(t*4.8-.48*i);
    const a=(i-1)*.211+motion*(.15*lag-.28*up);
    const sn=Math.sin(a),cs=Math.cos(a);
    const bow=motion*(.38*lag+.93*up);
    const length=310-i*19;
    const baseX=127-9*i,baseY=-42+8*i;
    m.grid(m.atlas.get(even?'fx_roc_star':'fx_roc_gold'),0,5,9,(u,v)=>{
      const tip=1-v, span=length*tip*Math.cos(bow*tip*.68);
      const feather=(u-.5)*(83-3*i);
      const z=tip*tip*length*Math.sin(bow)*.57-9*Math.abs(u-.5);
      const fire=hot*unit((tip-.57)*2.4);
      m.point(u,v,baseX-cs*span+sn*feather,baseY+sn*span+cs*feather+bow*tip*18,
        z,fire*.72,fire*.45,fire*.12);
    });
  }
  m.grid(e.info,0,24,18,(u,v)=>{
    const x=(u-.5)*380,y=(v-.5)*300;
    const axis=.298*x, span=unit((151-x)/322);
    const bend=span*motion*(.27*Math.sin(t*4.8+2*u)+.76*up);
    const depth=23*hill(x/175,(y-axis)/109)+Math.sin(y*.068-x*.024)*5;
    const edge=hot*unit(1-sq((y-axis+62)/24));
    m.point(u,v,x,axis+(y-axis)*Math.cos(bend),depth+(y-axis)*Math.sin(bend)+43*bend,
      edge*.57,edge*.32,edge*.09);
  });
};

export const skyParts:Record<string,Part> = {
  m_leigong:guardian,
  m_leigong_hammer:lion,
  m_leigong_drum:drum,
  b_kun_body:whale,
  b_kun_eye:eye,
  b_kun_fin:fin,
  b_peng_body:roc,
  b_peng_wing:pinion,
};
