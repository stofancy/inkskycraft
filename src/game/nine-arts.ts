// 阵主传招只跟随本次九阵。招式各有弹道，同次出招共享命中和消弹次数。
import { clamp } from '../core/math';
import type { Enemy } from './enemy';
import type { Talent } from './progression';
import type { Renderer } from '../gl/renderer';

const gifts = {
  双炮: ['brocade','双狮戏珠','珠','换色时，双珠向外绕开再交叉，扫过两翼。'],
  三环: ['rings','三环开道','环','换色时，金环沿前方三列穿过敌阵。'],
  铜铃: ['bells','双响追风','铃','换色后横移。第一响扫原路，第二响扫新位置。'],
  镜鱼: ['twin','照水分身','鲤','收笔时，锦鲤在对岸再画一笔，左右相映。'],
  纸伞: ['parasol','青伞翻浪','伞','收笔时，双鲤从笔尖向两侧翻起，扫开前方。'],
  蛛网: ['cross','双鲤织波','网','收笔时，双鲤从笔画的两端交叉游向对岸。'],
} as const;
type Rank = keyof typeof gifts;
type Form = typeof gifts[Rank][0];
type Gift = Talent & { rank:Rank; form:Form; lion:boolean; action:string };
export const NINE_ARTS: Gift[] = (Object.keys(gifts) as Rank[]).map(rank=>{
  const [form,name,icon,action]=gifts[rank];
  const lion=rank==='双炮' || rank==='三环' || rank==='铜铃';
  return {id:'nine-'+form,name,icon,rank,form,lion,action,preview:form,max:1,
    route:(lion?'醒狮':'照水鲤')+' · '+rank,
    description:action+'可消四枚普通弹，隔 3 秒再用。'};
});

export function lessonFor(rank:string) {
  return NINE_ARTS.find(t=>t.rank===rank);
}

export interface Borrowed {
  form:Form;
  wave:number;
  cleared:number;
  seen:Set<Enemy>;
}

// 坐标序列同时决定笔锋轨迹与受击位置。传招只发短促一轮，不会再递归触发其他招式。
type Send = (points:number[],delay:number,seconds:number,follow?:boolean)=>void;
export function castNine(form:Form, x:number, y:number, stroke:number[], send:Send) {
  const last=stroke.length-2;
  const curve=(at:(u:number)=>[number,number], seconds:number)=>{
    const points:number[]=[];
    for(let k=0;k<=18;k++)points.push(...at(k/18));
    send(points,0,seconds);
  };
  if(form==='bells') {
    send([x,y,x,-30],0,.58);
    send([x,y,x,-30],.46,.58,true);
  } else if(form==='rings') {
    for(const d of [-1,0,1]) {
      const lane=clamp(x,168,732)+d*148;
      send([x,y,lane,Math.max(0,y-174),lane,-30],0,.62);
    }
  } else if(form==='brocade') {
    const center=clamp(x,242,658);
    for(const d of [-1,1])curve(u=>[
      x+(center-x)*Math.min(1,u*4)+d*(18+196*Math.sin(1.39*Math.PI*u)), y-(y+42)*u,
    ],.74);
  } else if(form==='twin') {
    send(stroke.map((v,i)=>i%2?v:900-v),.08,.56);
  } else if(form==='parasol') {
    const px=stroke[last],py=stroke[last+1];
    const rise=Math.min(215,Math.max(60,py-42)), across=clamp(px,282,618);
    for(const d of [-1,1])curve(u=>[
      px+(across+d*280-px)*(1-Math.cos(u*Math.PI/2)),py-rise*Math.sin(u*Math.PI/1.37),
    ],.56);
  } else {
    // 水平笔画也有纵深。两道鱼迹斜穿，短笔由左右相映的笔尖撑开。
    const meet=clamp((stroke[1]+stroke[last+1])*.5-130,80,1030);
    for(const k of [0,last]) {
      const px=stroke[k],py=stroke[k+1];
      const dy=py<190?260:-260;
      const target=Math.abs(px-450)<84 ? 450+(k===0?190:-190) : 900-px;
      send([px,py,450,meet,target,py+dy],0,.6);
    }
  }
}

export function drawGift(r:Renderer, form:Form,x:number,y:number,angle:number,age:number,fade:number,reduced:boolean) {
  const layer=r.player, swing=reduced?0:Math.sin(age*23);
  if(form==='twin'||form==='cross'||form==='parasol'){
    const rot=angle+Math.PI, scale=.46, c=Math.cos(rot)*scale, s=Math.sin(rot)*scale;
    layer.push(r.atlas.get('guard_tail'),x+s*80,y-c*80,rot+swing*.44,scale,scale,0,0,.5,.58,1.2,1.14,fade);
    for(const side of [-1,1]){
      const dx=25*side, dy=33;
      layer.push(r.atlas.get('guard_fin'),x+c*dx-s*dy,y+s*dx+c*dy,rot-side*(.28+swing*.2),
        side*scale,scale,0,0,.5,.76,1.16,1.12,fade);
    }
    layer.push(r.atlas.get('guard_koi'),x,y,rot,scale,scale,0,0,.72,.61,1.17,1.13,fade);
    return;
  }
  if(form==='bells'){
    const a=swing*.18;
    // 轴心在红结上，铃身下方留出流苏。
    layer.push(r.atlas.get('guard_bell'),x+Math.sin(a)*26,y-Math.cos(a)*26,a,1.67,1.67,0,0,0,1.15,1.1,1,fade);
    layer.push(r.atlas.get('guard_ring'),x,y,0,.94,.94,0,0,0,1,1,1,fade*.6);
  } else if(form==='rings'){
    layer.push(r.atlas.get('guard_ring'),x,y,reduced?0:age*5.2,1,1,0,0,0,1.18,1.15,1,fade);
  } else {
    const sx=Math.sin(angle), sy=-Math.cos(angle);
    for(const side of [-1,1])layer.push(r.atlas.get('guard_ribbon'),x-sx*14,y-sy*14,
      angle+side*.26+swing*.14,side*.6,.65,0,0,0,1.2,1,1,fade);
    layer.push(r.atlas.get('guard_brocade'),x,y,reduced?0:age*7,1,1,0,0,0,1.25,1.16,1,fade);
  }
}
