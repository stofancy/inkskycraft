// 画在攻击实际落点。只标下一次可操作的位置，不遮住来弹和机心。
import { clamp, TAU } from '../core/math';
import type { Enemy } from '../game/enemy';
import type { World } from '../game/world';

type Tell =
  | { kind:'lion'; x:number; half:number; from:number; until:number }
  | { kind:'shadow'; echo:Enemy; from:number; until:number }
  | { kind:'gate'; x:number; from:number; until:number }
  | { kind:'coil'; x:number; y:number; from:number; until:number }
  | { kind:'sun'; x:number; from:number; until:number };

export function signal(e:Enemy,tell?:Tell) {
  e.data.cue=tell?'nine':undefined;
  e.data.tell=tell;
}

export function drawNineGuide(c:CanvasRenderingContext2D,w:World,e:Enemy) {
  const s:Tell|undefined = e.data.tell;
  if (!s || s.until<=w.t) return;
  const f=clamp((w.t-s.from)/(s.until-s.from),0,1);
  const dark='#17161bd4', mint='#90ffe0';
  c.save();
  c.lineCap='round';c.lineJoin='round';
  function stroke(color:string,size:number) {
    c.strokeStyle=dark;c.lineWidth=size+4;c.stroke();
    c.strokeStyle=color;c.lineWidth=size;c.stroke();
  }
  if (s.kind==='lion') {
    const x=s.x;
    // 虚线夹住落桩位置，箭尾落在金球发射点。横移到任一外侧或趁抬头落圈。
    const warn = f>.68 ? '#ff994c' : '#ffda90';
    c.globalAlpha=.68+.25*f;
    for(let side=-1;side<=1;side+=2){
      const edge=x+side*s.half;
      c.setLineDash([14,18]);
      c.beginPath();c.moveTo(edge,e.y+125);c.lineTo(edge,610);
      stroke(warn,2.5);
      c.setLineDash([]);
      if (x+side*140<12 || x+side*140>888) continue;
      c.beginPath();
      c.moveTo(edge,655);c.lineTo(x+side*134,655);
      c.moveTo(x+side*110,638);c.lineTo(x+side*134,655);c.lineTo(x+side*110,672);
      stroke(mint,4);
    }
    c.beginPath();
    c.arc(x,643,41,0,TAU);
    stroke(warn,2.5);
    c.beginPath();
    c.moveTo(x-17,631);c.lineTo(x,650);c.lineTo(x+17,631);
    stroke(warn,4);
  } else if (s.kind==='gate') {
    const y=clamp(w.player.y-156,440,940);
    for (const d of [-1,1]) {
      c.beginPath();c.moveTo(s.x+d*66,y-14);c.lineTo(s.x+d*48,y);c.lineTo(s.x+d*66,y+14);
      stroke(mint,4);
    }
  } else if (s.kind==='coil') {
    c.beginPath();c.arc(e.x,e.y,94,-TAU/4,TAU*(.75-f));stroke('#dfa9ff',4);
    const r=63-27*f;
    for (let i=0;i<4;i++) {
      const a=i*TAU/4;
      c.beginPath();c.arc(s.x,s.y,r,a+.18,a+TAU/4-.18);stroke('#ff9166',4);
    }
  } else if (s.kind==='shadow' && !s.echo.dead) {
    const x=s.echo.x,y=s.echo.y;
    c.globalAlpha=.87;
    c.beginPath();c.arc(x,y,96,-Math.PI/2,TAU*(1-f)-Math.PI/2);
    stroke(f>.72?'#ffd589':'#e3adff',4);
    for (const d of [-1,1]){
      c.beginPath();c.moveTo(x+d*127,y-13);c.lineTo(x+d*110,y);c.lineTo(x+d*127,y+13);
      stroke('#e3adff',4);
    }
  } else if (s.kind==='sun' && w.grazeBurst.feathers<3 && w.player.alive) {
    // 最内两列相距 120。青羽在内列向心 20，位于 11.6 的相撞圈外、34.4 的擦弹圈内。
    const y=clamp(w.player.y-115,560,960);
    const near=Math.abs(w.player.x-s.x)<10;
    if(!w.bullets.list.some(b=>!b.dead && Math.abs(b.x-s.x)<50 && Math.abs(b.y-y)<76)){
      c.translate(s.x,y);
      c.globalAlpha=near ? .57 : .95;
      c.beginPath();c.moveTo(0,26);c.quadraticCurveTo(-19,0,0,-37);
      c.quadraticCurveTo(19,-1,0,26);c.closePath();
      c.fillStyle='#0c4f4dcb';c.fill();stroke(mint,2.8);
      c.beginPath();c.moveTo(0,34);c.lineTo(0,-12);stroke(mint,2.3);
      if(!near){
        const d=w.player.x<s.x?-1:1;
        c.beginPath();c.moveTo(46*d,-12);c.lineTo(30*d,0);c.lineTo(46*d,12);
        stroke(mint,3.5);
      }
    }
  }
  c.restore();
}
