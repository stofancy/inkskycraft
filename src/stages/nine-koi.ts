import type { Co, G } from '../game/api';
import { signal } from '../art/nine-guide';
import type { Enemy } from '../game/enemy';

// 真鲤先打旧机位，紫影晚一拍照着河心翻转。两扇都留在上游起手。
function fan(g:G, fish:Enemy, angle:number, echo:boolean) {
  const y=fish.y+68;
  if(!g.player.alive || g.player.y<y+170)return;
  fish.frame=2;
  g.sfx(echo?'boss:pearl':'boss:surf',{vol:.79,pan:(fish.x-450)/540});
  g.fan(fish.x,y,angle,echo?5:4,1.04,312,{
    color:echo?'violet':'cyan',shape:'petal',size:12,life:4.4,
  });
}

// 伞骨先向外撑，再折向河心。紫影把伞柄压成直落的针，破影后留出整条中路。
function* umbrella(g:G,e:Enemy,broken:boolean):Co {
  for(const d of [-1,1])g.fx.charge(e.x+d*82,e.y+32,42,.5,[.3,1.4,1.3]);
  if(!broken)g.fx.charge(e.x,e.y+68,52,.88,[1.35,.34,1.8]);
  yield* g.wait(.5);
  for(let i=0;i<2;i++){
    const spread=i ? .38 : .62;
    if(i && !broken)e.frame=1;
    if(!i)g.sfx('boss:surf',{vol:.7,pan:(e.x-450)/540});
    if(g.player.alive && g.player.y>e.y+210)for(const d of [-1,1]){
      g.shoot(e.x+d*82,e.y+32,Math.PI/2-d*spread,330,{
        shape:'petal',color:'cyan',size:13,angVel:d*.285*g.difficulty.speed,life:4.5,
      });
    }
    yield* g.wait(.19);
  }
  e.frame=2;
  if(!broken)g.sfx('boss:pearl',{vol:.7,pan:(e.x-450)/540});
  for(let i=0;i<2;i++){
    if(!broken && g.player.alive && g.player.y>e.y+238){
      g.shoot(e.x,e.y+68,Math.PI/2,408,{shape:'needle',color:'violet',size:16});
    }
    if(!i)yield* g.wait(.19);
  }
  yield* g.wait(broken?1.18:.62);
}

// 从真身所在一侧先抛三道弧，另一鳍迟一拍倒织。破影只剩单向梭珠，可贴着起手鳍追打。
function* web(g:G,e:Enemy,side:number,broken:boolean):Co {
  g.fx.charge(e.x+side*82,e.y+32,50,.5,[.3,1.4,1.3]);
  if(!broken)g.fx.charge(e.x-side*82,e.y+32,50,1.07,[1.35,.34,1.8]);
  yield* g.wait(.5);
  for(const d of broken ? [side] : [side,-side]){
    g.sfx(d===side?'boss:surf':'boss:pearl',{vol:.7,pan:(e.x+d*82-450)/540});
    for(const slant of [.435,.65,.83]){
      if(g.player.alive && g.player.y>e.y+210){
        g.shoot(e.x+d*82,e.y+32,Math.PI/2+d*slant,286,{
          shape:'ring',color:d===side?'cyan':'violet',size:13,angVel:-d*.28*g.difficulty.speed,life:5.2,
        });
      }
      yield* g.wait(.19);
    }
  }
  // 倒织占用原先收鳍前的 .57 秒，保留整段追打时长。
  yield* g.wait(broken?1.18:.05);
}

export function* koiDance(g:G,e:Enemy,side:number,counter:()=>void,rank?:string):Co {
  const {frame,glow}=e;
  const {hudHint,shotArmor}=e.data;
  let shadow:Enemy|undefined;
  try{
    for(;;side=-side){
      e.frame=0;e.glow=1;e.data.shotArmor=.82;
      e.data.hudHint='打碎紫影，截断回击';
      yield* e.moveTo(450+side*220,244,.84,'inOutSine');
      const dx=(900-2*e.x)/(e.mirror ? -e.scaleX : e.scaleX);
      const echo=shadow=g.attach(e,{sprite:'guard_koi',hp:34,radius:68,noCollide:true,score:0,onDeath:counter},[dx,0]);
      echo.data.contentRole='part';
      echo.alpha=.69;echo.tint=[1.38,.42,1.65];echo.scaleX=echo.scaleY=.83;
      g.fx.burst(echo.x,echo.y,18,138,[1.2,.36,1.6]);
      const angle=Math.atan2(Math.max(260,g.player.y-e.y-68),g.player.x-e.x);
      const warn=.8*g.difficulty.warn;
      signal(e,{kind:'shadow',echo,from:g.t,until:g.t+2*warn});
      e.frame=1;
      g.fx.charge(e.x,e.y+68,56,warn,[.25,1.45,1.3]);
      yield* g.wait(warn);
      fan(g,e,angle,false);
      if(!echo.dead){
        echo.frame=1;echo.glow=2;
        g.fx.charge(echo.x,echo.y+68,56,warn,[1.35,.34,1.8]);
        yield* g.until(()=>echo.dead,warn);
      }
      signal(e);
      const broken=echo.dead;
      if(!broken){
        fan(g,echo,Math.PI-angle,true);
        echo.data.decorative=true;
        yield* echo.tween('alpha',0,.28);
        g.remove(echo);
      }else{
        g.fx.clearCharges();
        g.sfx('counter_success',{vol:.65});
        g.fx.shockwave(e.x,e.y,174,4,.35);
      }
      shadow=undefined;

      // 回游途中就能追打，破影后多露一拍。
      if(rank==='纸伞')e.data.hudHint=broken ? '破影无针，穿伞心' : '伞心落针，偏开一步';
      else if(rank==='蛛网')e.data.hudHint=broken ? (side>0?'破影断网，靠右鳍':'破影断网，靠左鳍') : '双鳍结网，绕到外侧';
      else e.data.hudHint=broken ? '破影！趁张鳍猛攻' : '穿中缝，趁张鳍猛攻';
      e.frame=2;e.glow=2;e.data.shotArmor=broken?1.9:1.12;
      yield* e.moveTo(450,358,1.05,'inOutSine');
      if(rank==='纸伞')yield* umbrella(g,e,broken);
      else if(rank==='蛛网')yield* web(g,e,side,broken);
      else{
        for(const d of [-1,1])g.fx.charge(e.x+d*82,e.y+32,42,.5,[.3,1.4,1.3]);
        yield* g.wait(.5);
        g.sfx('boss:surf',{vol:.7,pan:(e.x-450)/540});
        for(let i=0;i<3;i++){
          if(g.player.alive && g.player.y>e.y+210)for(const d of [-1,1]){
            g.shoot(e.x+d*82,e.y+32,Math.PI/2+d*(.18-i*.095),293,{
              shape:'rice',color:'cyan',size:11,angVel:-d*.24*g.difficulty.speed,life:4,
            });
          }
          yield* g.wait(.19);
        }
        yield* g.wait(broken?1.18:.62);
      }
      e.frame=0;e.glow=1;e.data.shotArmor=1;
      e.data.hudHint='准备换岸';
      yield* e.moveTo(450,260,.58);
    }
  }finally{
    signal(e);
    if(shadow && !shadow.dead)g.remove(shadow);
    e.frame=frame;e.glow=glow;
    e.data.shotArmor=shotArmor;e.data.hudHint=hudHint;
  }
}
