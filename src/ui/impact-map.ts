// 最后一次失手的近景。只回放本次相撞的两条轨迹，省去爆炸、得分字样和旁观的弹幕。
import { clamp, lerp, TAU } from '../core/math';
import type { Impact, ImpactPoint } from '../game/impact';

const causes = {
  bullet: ['敌弹', '横划留墙，拦下敌弹'],
  hard: ['硬弹', '墨墙挡不住，侧移避开'],
  laser: ['光束', '在虚线变亮前飞出去'],
  body: ['撞击', '拉开距离，从侧面绕过'],
};
const vermilion = '#ff7353', jade = '#71ffe2', cream = '#ffedb9', ink = '#0c191e';
type Ctx = CanvasRenderingContext2D;

function ring(c: Ctx, x: number, y: number, r: number, color: string, width: number) {
  c.beginPath(); c.arc(x,y,r,0,TAU);
  c.strokeStyle=color; c.lineWidth=width; c.stroke();
}

function blend(a: ImpactPoint, b: ImpactPoint, t: number): ImpactPoint {
  const f = b.t > a.t ? clamp((t-a.t)/(b.t-a.t),0,1) : 1;
  return {t, x:lerp(a.x,b.x,f), y:lerp(a.y,b.y,f), r:lerp(a.r,b.r,f),
    px:lerp(a.px,b.px,f), py:lerp(a.py,b.py,f), pr:lerp(a.pr,b.pr,f),
    ex:a.ex != null && b.ex != null ? lerp(a.ex,b.ex,f) : undefined,
    ey:a.ey != null && b.ey != null ? lerp(a.ey,b.ey,f) : undefined,
    warning:f<1 ? a.warning : b.warning};
}

// 命中位置为取景中心，保留近距离曲线，同时让小屏幕上的机心可见。
function trail(c: Ctx, points: ImpactPoint[], end: ImpactPoint, own: boolean, k: number) {
  const color = own ? jade : vermilion;
  c.beginPath();
  for (const p of points) {
    if (p.t >= end.t) break;
    c.lineTo(own ? p.px : p.x,own ? p.py : p.y);
  }
  c.lineTo(own ? end.px : end.x,own ? end.py : end.y);
  c.lineWidth=12/k; c.strokeStyle=ink; c.stroke();
  c.lineWidth=6/k; c.strokeStyle=color; c.stroke();
  c.setLineDash([1/k, 22/k]); c.lineWidth=3/k; c.strokeStyle=cream; c.stroke(); c.setLineDash([]);
}

function threat(c: Ctx, q: ImpactPoint, k: number, type: Impact['kind']) {
  c.save();
  if (type === 'laser') {
    c.beginPath(); c.moveTo(q.x,q.y); c.lineTo(q.ex!,q.ey!);
    if (q.warning) c.setLineDash([10/k,14/k]);
    c.lineWidth=Math.max(5/k,q.r*2); c.strokeStyle=q.warning ? cream : '#ff623990'; c.stroke();
    if (!q.warning) {c.lineWidth=2/k; c.strokeStyle='#fff4b4'; c.stroke();}
  } else {
    c.fillStyle='#c5342c';
    // 轮廓外的四道短芒在远景中标出来向，实色圆的半径跟随判定。
    if (type !== 'body') {
      const gap = 7/k+q.r;
      c.beginPath();
      for(let i=0;i<4;i++) {
        const a=i*Math.PI/2, x=Math.cos(a), y=Math.sin(a);
        c.moveTo(q.x+x*gap,q.y+y*gap); c.lineTo(q.x+x*(gap+10/k),q.y+y*(gap+10/k));
      }
      c.strokeStyle=vermilion; c.lineWidth=3/k; c.stroke();
    }
    ring(c,q.x,q.y,q.r,ink,7/k); c.fill();
    ring(c,q.x,q.y,q.r,'#ffb168',2.5/k);
    if (type === 'hard') {
      c.translate(q.x,q.y); c.rotate(Math.PI/4);
      c.strokeStyle=vermilion; c.lineWidth=3/k;
      const h=q.r+4/k; c.strokeRect(-h,-h,h*2,h*2);
    } else if (type==='body') {
      c.clip(); c.beginPath();
      for(let d=-q.r*2;d<q.r*2;d+=15/k) {
        c.moveTo(q.x+d-q.r,q.y+q.r); c.lineTo(q.x+d+q.r,q.y-q.r);
      }
      c.lineWidth=3/k; c.strokeStyle='#ff95624f'; c.stroke();
    }
  }
  c.restore();
}

function flight(c: Ctx, q: ImpactPoint, k: number) {
  c.save(); c.translate(q.px,q.py);
  // 两片边翼只标朝向，内圈半径来自这一帧的机心判定。
  const r=q.pr, w=25/k;
  for (const s of [-1,1]) {
    c.beginPath();
    c.moveTo(s*(r+4/k),-w*.62);
    c.lineTo(s*(r+w),w*.65); c.lineTo(s*(r+w*.2),w*.4);
    c.closePath(); c.fillStyle=jade; c.fill();
  }
  ring(c,0,0,r,ink,8/k); c.fillStyle='#ffffed'; c.fill();
  ring(c,0,0,r,jade,2.5/k); c.restore();
}

// 只在失去控制的复飞间隙标出刚才相撞的两条线。再次出发前完全撤下。
export function hitMark(c: Ctx, event: Impact, remaining: number) {
  const {kind,points}=event, q=points[points.length-1];
  c.save();
  c.globalAlpha=clamp(Math.min((1.35-remaining)*4.5,remaining*5-1),0,1);
  if (kind!=='laser') trail(c,points,q,false,1);
  else {
    c.setLineDash([18,18]); c.lineWidth=5; c.strokeStyle=vermilion;
    c.beginPath(); c.moveTo(q.x,q.y); c.lineTo(q.ex!,q.ey!); c.stroke(); c.setLineDash([]);
  }
  trail(c,points,q,true,1);
  ring(c,q.px,q.py,41,ink,9);
  ring(c,q.px,q.py,41,cream,4);
  const label = {bullet:'敌弹 · 横划可挡',hard:'硬弹 · 侧移避开',body:'撞击 · 拉开距离',laser:'光束 · 提前离线'}[kind];
  c.font='bold 34px InkskyFangsong, serif';
  const width=c.measureText(label).width+68;
  const x=clamp(q.px,width*.5+12,888-width*.5);
  const y=q.py<330 ? q.py+115 : q.py-115;
  const swash=c.createLinearGradient(x-width*.5,0,x+width*.5,0);
  swash.addColorStop(0,'#190e1200'); swash.addColorStop(.12,'#301716ef');
  swash.addColorStop(.88,'#301716ef'); swash.addColorStop(1,'#190e1200');
  c.fillStyle=swash; c.fillRect(x-width*.5,y-31,width,62);
  c.fillStyle='#ffeaca'; c.fillText(label,x,y);
  c.restore();
}

export function impactMap(host: HTMLElement, event: Impact, reduced: boolean) {
  const {kind,points}=event, first=points[0], last=points[points.length-1];
  const [name,hint]=causes[kind];
  const panel=document.createElement('div');
  panel.className='impact-map'; panel.dataset.kind=kind;
  panel.innerHTML='<div class="impact-legend"><span>机心</span><span>'+name+'</span></div>'+
    '<canvas width="540" height="720" aria-hidden="true"></canvas><div class="impact-tip">'+hint+'</div>';
  host.append(panel);
  const c=panel.querySelector('canvas')!.getContext('2d')!;
  const start=performance.now();
  const duration=-first.t;
  const radius=Math.max(1,...points.map(p=>Math.max(Math.abs(p.px-last.px),Math.abs(p.py-last.py),
    kind==='laser' ? 0 : Math.max(Math.abs(p.x-last.px),Math.abs(p.y-last.py)))));
  const scale=clamp(214/radius,.82,3.2);
  const still=reduced || duration<.05;
  let drawn=NaN;
  function draw(now: number) {
    const elapsed=(now-start)/1000;
    const t=still ? 0 : Math.min(0,first.t + (elapsed%(duration*2.75 + 1.08))/2.75);
    if (drawn===t) return;
    drawn=t;
    const index=points.findIndex(p=>p.t>=t);
    const q=index>0 ? blend(points[index-1],points[index],t) : t===0 ? last : first;
    c.save();
    c.clearRect(0,0,540,720);
    c.lineCap='round'; c.lineJoin='round';
    c.beginPath(); c.rect(0,92,540,502); c.clip();
    c.setLineDash([4,10]);
    for (let d=54;d<330;d+=54) ring(c,270,350,d,'#c8ceae39',1.65);
    c.setLineDash([]);
    c.translate(270,350); c.scale(scale,scale); c.translate(-last.px,-last.py);
    if (kind!=='laser') trail(c,points,q,false,scale);
    threat(c,q,scale,kind);
    trail(c,points,q,true,scale);
    flight(c,q,scale);
    if (t===0) {
      ring(c,last.px,last.py,44/scale,cream,3/scale);
      ring(c,last.px,last.py,53/scale,'#ffab6380',2/scale);
    }
    c.restore();
    c.fillStyle='#e2d4aa44'; c.fillRect(38,604,464,3);
    c.fillStyle=cream; c.fillRect(38,603,464*(t===0 ? 1 : 1+t/duration),5);
  }
  draw(start);
  return draw;
}
