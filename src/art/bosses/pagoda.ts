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
  {id:'boss-pagoda-wall',w:560,h:280,image:DIR+'wall.webp',softGlow:true,glow(ctx) {
    ctx.scale(560/1024,280/512);
    // 只有窗洞发光，柱子和额枋不跟着亮。
    for(let i=0;i<8;i++) {
      const x=-448+i*128;
      ctx.save();
      ctx.beginPath(); ctx.moveTo(x-42,162); ctx.lineTo(x-42,-90); ctx.arc(x,-90,42,PI,0); ctx.lineTo(x+42,162); ctx.closePath(); ctx.clip();
      soft(ctx,x,40,74,190,[[0,'#ffcf6e'],[.5,'#f08a22'],[1,'#5a2205']]);
      ctx.restore();
    }
  }},
  {id:'boss-pagoda-roof',w:440,h:221,image:DIR+'roof.webp'},
  {id:'boss-pagoda-lamp',w:210,h:201,image:DIR+'lamp.webp',softGlow:true,glow(ctx) {
    ctx.scale(.5,.5);
    soft(ctx,0,13,88,88,[[0,'#fff3c8'],[.35,'#ffbe4c'],[.8,'#a84a08'],[1,'#000000']]);
  }},
  {id:'boss-pagoda-boat',w:60,h:236,image:DIR+'boat.webp',softGlow:true,glow(ctx) { soft(ctx,0,88,16,18,[[0,'#ffd080'],[.6,'#c25210'],[1,'#000000']]); }},
  {id:'boss-pagoda-hook',w:120,h:176,image:DIR+'hook.webp'},
  {id:'boss-pagoda-gold',w:64,h:32,draw(ctx) {
    const g=ctx.createLinearGradient(0,-16,0,16);
    g.addColorStop(0,'#fff0b8'); g.addColorStop(.35,'#d9a441'); g.addColorStop(.7,'#8a5a1c'); g.addColorStop(1,'#3c2408');
    ctx.fillStyle=g; ctx.fillRect(-32,-16,64,32);
  }},
  // 掉了瓦的层面：八根梁架在外圈，中间是天井，看得见底下烧着的灯。
  {id:'boss-pagoda-floor',w:144,h:144,softGlow:true,draw(ctx) {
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
  },glow(ctx) { soft(ctx,0,0,33,33,[[0,'#ffcf78'],[.45,'#d96f1c'],[1,'#000000']]); }},
  // 一盏河灯：木座托着纸罩，火在里头。
  {id:'boss-pagoda-lantern',w:64,h:76,softGlow:true,draw(ctx) {
    ctx.fillStyle='#3a1d10'; ctx.beginPath(); ctx.ellipse(0,25,27,9,0,0,PI*2); ctx.fill();
    ctx.fillStyle='#8c4a26'; ctx.beginPath(); ctx.ellipse(0,22,25,7,0,0,PI*2); ctx.fill();
    const g=ctx.createLinearGradient(0,-28,0,22); g.addColorStop(0,'#f6d28a'); g.addColorStop(1,'#e58a35');
    ctx.fillStyle=g; ctx.beginPath(); ctx.moveTo(-14,-28); ctx.lineTo(14,-28); ctx.lineTo(19,20); ctx.lineTo(-19,20); ctx.closePath(); ctx.fill();
    ctx.strokeStyle='#7a2a18'; ctx.lineWidth=3; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0,-28); ctx.lineTo(0,20); ctx.lineWidth=1.6; ctx.stroke();
  },glow(ctx) { soft(ctx,0,2,19,28,[[0,'#ffe2a0'],[.5,'#e07a22'],[1,'#000000']]); }},
  {id:'boss-pagoda-slip',w:44,h:110,frames:4,draw(ctx,i) {
    const g=ctx.createLinearGradient(0,-55,0,55);
    g.addColorStop(0,'#f7e7b9'); g.addColorStop(1,'#dcbf7c');
    ctx.fillStyle=g; ctx.fillRect(-19,-52,38,104);
    ctx.strokeStyle='#b23a22'; ctx.lineWidth=2.4; ctx.strokeRect(-16,-49,32,98);
    ctx.fillStyle='#2a1a12'; ctx.font='bold 25px "Noto Serif SC","Songti SC",SimSun,serif'; ctx.textAlign='center'; ctx.textBaseline='middle';
    [...['林阿水','陈小渡','周满仓','何灯娘'][i]].forEach((c,n)=>ctx.fillText(c,0,-29+n*29));
  }},
  {id:'boss-pagoda-shade',w:128,h:128,draw(ctx) { soft(ctx,0,0,64,64,[[0,'rgba(3,8,14,.92)'],[.45,'rgba(3,8,14,.74)'],[.78,'rgba(3,8,14,.26)'],[1,'rgba(3,8,14,0)']]); }},
  {id:'boss-pagoda-gleam',w:100,h:160,softGlow:true,draw() {},glow(ctx) {
    ctx.scale(.5,.5);
    // 窗光落在水上，被波纹切成一段段竖条。
    ctx.globalCompositeOperation='lighter';
    for(let i=0;i<34;i++) {
      const y=-150+i*9, k=1-i/34, x=22*Math.sin(i*2.4), w=(24+42*Math.abs(Math.sin(i*1.7)))*(.5+.5*k);
      soft(ctx,x,y,w,5,[[0,`rgba(255,170,70,${.5*k})`],[1,'rgba(0,0,0,0)']]);
    }
  }},
];
