// 两片巨壳。铰链在屏幕外，整片壳绕铰链翻：立着时只露一条壳唇，放平时唇碰唇，把整个水面含在嘴里。
// 壳唇的波浪取自原画的轮廓，画出来的唇和夹人的唇是同一条线。两侧各有一个豁口，合死了也钻得进人。
import { PI, smooth } from './boss-kit';

const HINGE=-150, REACH=750, SPAN=1340, EYE=1500;
/** 原画下缘在每一列落到多深，左右共 81 列。 */
const RIM=[0.579,0.62,0.639,0.649,0.659,0.677,0.716,0.776,0.801,0.819,0.83,0.838,0.842,0.844,0.844,0.839,0.838,0.841,0.846,0.86,0.883,
  0.914,0.933,0.944,0.953,0.959,0.961,0.961,0.956,0.95,0.943,0.937,0.936,0.94,0.952,0.968,0.981,0.99,0.996,1,1];
/** 立着的角度。0 是放平合死。 */
export const AJAR=.945, AWAY=1.42;

function rim(u:number) {
  const x=Math.min(1,Math.max(0,u<.5?u:1-u))*80, i=Math.min(39,Math.floor(x));
  return RIM[i]+(RIM[i+1]-RIM[i])*(x-i);
}
/** 把原画的扇面拉平一些，波浪留着，左右两侧各留一个豁口。 */
function reach(u:number) {
  const t=(u-.5)/.34, env=1-.165*t*t, side=smooth((Math.abs(t)-.64)/.16);
  return (1-.03*t*t)*(1-.07*side)*Math.pow(rim(u)/env,1.1)/rim(u);
}

/** 壳面上一点翻到 phi 角时落在屏幕哪里。side 为 1 是上壳，-1 是下壳。 */
export function onShell(u:number,v:number,phi:number,side:number,lift=0):[number,number,number] {
  const s=REACH*v*reach(u), x=(u-.5)*SPAN;
  const dome=(78*Math.sin(PI*Math.min(1,v*.96))*Math.cos((u-.5)*2.6)+lift)*Math.min(1,.35+v);
  const y=HINGE+s*Math.cos(phi)-dome*Math.sin(phi), z=s*Math.sin(phi)+dome*Math.cos(phi);
  const k=EYE/(EYE-Math.min(1100,z));
  const py=600+(y-600)*k;
  return [450+x*k,side>0?py:1200-py,z*.8];
}

/** 壳唇在屏幕 x 处的高度。 */
export function lip(x:number,phi:number,side:number) {
  let k=1, y=0;
  for(let i=0;i<4;i++) {
    const u=(x-450)/k/SPAN+.5, s=REACH*rim(u)*reach(u);
    const z=Math.min(1100,s*Math.sin(phi));
    k=EYE/(EYE-z);
    y=600+(HINGE+s*Math.cos(phi)-600)*k;
  }
  return side>0?y:1200-y;
}
/** x 处上下唇之间还剩多宽。 */
export const gape=(x:number,phi:number)=>lip(x,phi,-1)-lip(x,phi,1);

/** 几处唇尖，珠子和水从这里滴下来。 */
export const TEETH=[165,235,450,665,735];

/** 原画上的六道放射棱：根在铰链下的位置、梢在壳唇上的位置和高度。头尾两条是扇面的边。 */
const RIBS=[[.33,0,.5],[.431,.075,.64],[.4625,.2125,.785],[.481,.3875,.86],[.519,.6125,.86],[.5375,.7875,.785],[.569,.925,.64],[.67,1,.5]] as const;
export const SECTORS=RIBS.length-1;
/** 顺着棱走到 r 处。q 是第几道棱，两道棱之间取小数；r 从铰链 0 到壳唇 1。 */
export function ray(q:number,r:number):[number,number] {
  const i=Math.min(SECTORS-1,Math.max(0,Math.floor(q))), f=q-i, a=RIBS[i], b=RIBS[i+1];
  const at=(k:typeof RIBS[number])=>k[0]+(k[1]-k[0])*Math.pow(r,.62);
  const u=at(a)+(at(b)-at(a))*f, end=Math.max(.5,rim(Math.min(1,Math.max(0,a[1]+(b[1]-a[1])*f))));
  return [u,.07+(end-.07)*r];
}
