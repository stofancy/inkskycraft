// 宝塔的分件贴图。图在 public/art/bosses/ch2/pagoda/，战场底图由 r.pictures 按需加载，不登记在这里。
// 怎么把它们拼成立体的塔，见 src/stages/boss-pagoda-draw.ts。
import type { SpriteDef } from '../types';

const DIR='art/bosses/ch2/pagoda/';
export const PAGODA_RIVER=DIR+'arena.webp';
const PI=Math.PI, SIDE=PI/4;

const soft=(ctx:CanvasRenderingContext2D,x:number,y:number,rx:number,ry:number,stops:[number,string][])=>{
  ctx.save(); ctx.translate(x,y); ctx.scale(rx,ry);
  const g=ctx.createRadialGradient(0,0,0,0,0,1);
  for(const [k,c] of stops) g.addColorStop(k,c);
  ctx.fillStyle=g; ctx.fillRect(-1,-1,2,2); ctx.restore();
};

export const PAGODA_PARTS: SpriteDef[] = [
  // 判定用的空件。命中圆由战斗逻辑给，贴图本身什么也没有。
  {id:'boss-pagoda-hit',w:8,h:8,radius:4,draw() {}},
  {id:'boss-pagoda-wall',w:560,h:280,image:DIR+'wall.webp'},
  {id:'boss-pagoda-roof',w:440,h:221,image:DIR+'roof.webp'},
  // 整截落水的塔檐，正脊朝上，檐口朝下。
  {id:'boss-pagoda-eave',w:250,h:109,image:DIR+'eave.webp'},
  {id:'boss-pagoda-lamp',w:210,h:201,image:DIR+'lamp.webp'},
  {id:'boss-pagoda-boat',w:60,h:236,image:DIR+'boat.webp'},
  {id:'boss-pagoda-hook',w:120,h:176,image:DIR+'hook.webp'},
  {id:'boss-pagoda-gold',w:64,h:32,draw(ctx) {
    const g=ctx.createLinearGradient(0,-16,0,16);
    g.addColorStop(0,'#fff0b8'); g.addColorStop(.35,'#d9a441'); g.addColorStop(.7,'#8a5a1c'); g.addColorStop(1,'#3c2408');
    ctx.fillStyle=g; ctx.fillRect(-32,-16,64,32);
  }},
  // 掉了瓦的层面：八根梁架在外圈，中间是天井，看得见底下烧着的灯。
  {id:'boss-pagoda-floor',w:144,h:144,draw(ctx) {
    ctx.scale(144/256,144/256);
    const ring=(r:number)=>{ ctx.beginPath(); for(let i=0;i<8;i++) ctx.lineTo(Math.cos(i*SIDE)*r,Math.sin(i*SIDE)*r); ctx.closePath(); };
    ctx.fillStyle='#2b1810'; ring(128); ctx.fill();
    ctx.save(); ctx.clip();
    for(let i=0;i<8;i++) {
      ctx.save(); ctx.rotate((i+.5)*SIDE);
      for(let n=0;n<7;n++) { ctx.fillStyle=n%2?'#4a2a1a':'#392014'; ctx.fillRect(48+n*11,-60,10,120); }
      ctx.restore();
    }
    for(let i=0;i<8;i++) {
      ctx.save(); ctx.rotate(i*SIDE);
      ctx.fillStyle='#160b07'; ctx.fillRect(36,-9,92,18); ctx.fillStyle='#7a3a22'; ctx.fillRect(36,-6,92,11); ctx.fillStyle='#b5673a'; ctx.fillRect(36,-6,92,3);
      ctx.restore();
    }
    ctx.restore();
    ctx.lineWidth=11; ctx.strokeStyle='#5d2c1b'; ring(121); ctx.stroke(); ctx.lineWidth=3; ctx.strokeStyle='#c99545'; ring(125); ctx.stroke();
    ctx.fillStyle='#0d0705'; ring(46); ctx.fill(); ctx.lineWidth=6; ctx.strokeStyle='#8a4a28'; ring(46); ctx.stroke();
  }},
  // 一盏河灯：木座托着纸罩，火在里头。
  {id:'boss-pagoda-lantern',w:64,h:76,draw(ctx) {
    ctx.fillStyle='#3a1d10'; ctx.beginPath(); ctx.ellipse(0,25,27,9,0,0,PI*2); ctx.fill();
    ctx.fillStyle='#8c4a26'; ctx.beginPath(); ctx.ellipse(0,22,25,7,0,0,PI*2); ctx.fill();
    const g=ctx.createLinearGradient(0,-28,0,22); g.addColorStop(0,'#f6d28a'); g.addColorStop(1,'#e58a35');
    ctx.fillStyle=g; ctx.beginPath(); ctx.moveTo(-14,-28); ctx.lineTo(14,-28); ctx.lineTo(19,20); ctx.lineTo(-19,20); ctx.closePath(); ctx.fill();
    ctx.strokeStyle='#7a2a18'; ctx.lineWidth=3; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0,-28); ctx.lineTo(0,20); ctx.lineWidth=1.6; ctx.stroke();
  }},
  {id:'boss-pagoda-slip',w:44,h:110,frames:4,draw(ctx,i) {
    const g=ctx.createLinearGradient(0,-55,0,55);
    g.addColorStop(0,'#f7e7b9'); g.addColorStop(1,'#dcbf7c');
    ctx.fillStyle=g; ctx.fillRect(-19,-52,38,104);
    ctx.strokeStyle='#b23a22'; ctx.lineWidth=2.4; ctx.strokeRect(-16,-49,32,98);
    ctx.fillStyle='#2a1a12'; ctx.font='bold 25px "Noto Serif SC","Songti SC",SimSun,serif'; ctx.textAlign='center'; ctx.textBaseline='middle';
    [...['林阿水','陈小渡','周满仓','何灯娘'][i]].forEach((c,n)=>ctx.fillText(c,0,-29+n*29));
  }},
  {id:'boss-pagoda-shade',w:128,h:128,draw(ctx) { soft(ctx,0,0,64,64,[[0,'rgba(3,8,14,.92)'],[.45,'rgba(3,8,14,.74)'],[.78,'rgba(3,8,14,.26)'],[1,'rgba(3,8,14,0)']]); }},
  // 倒塔前铺在水上的塔影：石座、四层檐、灯头，一眼认得出是塔。边缘糊开，放大用。
  {id:'boss-pagoda-shadow',w:88,h:200,draw(ctx) {
    ctx.filter='blur(2.4px)'; ctx.fillStyle='rgba(3,7,13,.95)';
    ctx.fillRect(-29,84,58,13);
    const y=[84,51,21,-7,-33];
    for(let i=0;i<4;i++) {
      const w=24-i*3.4, e=w*1.62, top=y[i+1];
      ctx.fillRect(-w,top,w*2,y[i]-top);
      ctx.beginPath(); ctx.moveTo(-w*.9,top-5); ctx.lineTo(w*.9,top-5); ctx.quadraticCurveTo(e*.8,top+3,e,top-3); ctx.lineTo(e*.93,top+9); ctx.lineTo(-e*.93,top+9); ctx.lineTo(-e,top-3); ctx.quadraticCurveTo(-e*.8,top+3,-w*.9,top-5); ctx.fill();
    }
    ctx.fillRect(-7,-46,14,14);
    ctx.beginPath(); ctx.arc(0,-62,17,0,PI*2); ctx.fill();
    ctx.lineWidth=5; ctx.strokeStyle='rgba(3,7,13,.95)'; ctx.beginPath(); ctx.arc(0,-70,21,.1,PI-.1); ctx.stroke();
  }},
];
