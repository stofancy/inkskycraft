import type { Co, G } from '../game/api';
import { signal } from '../art/nine-guide';
import type { Enemy } from '../game/enemy';

// 真鲤先打旧机位，紫影晚一拍照着河心翻转。两扇都留在上游起手。
function fan(g:G, fish:Enemy, angle:number, echo:boolean) {
  const y=fish.y+68;
  if(!g.player.alive || g.player.y<y+170)return;
  fish.frame=2;
  g.fan(fish.x,y,angle,echo?5:4,1.04,312,{
    color:echo?'violet':'cyan',shape:'petal',size:12,life:4.4,
  });
}

export function* koiDance(g:G,e:Enemy,side:number,counter:()=>void):Co {
  const {frame,glow}=e;
  const {hudHint,shotArmor}=e.data;
  let shadow:Enemy|undefined;
  try{
    for(;;side=-side){
      e.frame=0;e.glow=1;e.data.shotArmor=.82;
      e.data.hudHint='打碎紫影，截断回击';
      yield* e.moveTo(450+side*220,244,.84,'inOutSine');
      const dx=(900-2*e.x)/(e.mirror ? -e.scaleX : e.scaleX);
      const echo=shadow=g.attach(e,{sprite:'guard_koi',hp:38,radius:68,noCollide:true,score:0,onDeath:counter},[dx,0]);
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

      // 鱼鳍向外推开两道弧浪。回游途中就能追打，破影后多露一拍。
      e.data.hudHint=broken ? '破影！趁张鳍猛攻' : '穿中缝，趁张鳍猛攻';
      e.frame=2;e.glow=2;e.data.shotArmor=broken?1.9:1.12;
      yield* e.moveTo(450,358,1.05,'inOutSine');
      for(const d of [-1,1])g.fx.charge(e.x+d*82,e.y+32,42,.5,[.3,1.4,1.3]);
      yield* g.wait(.5);
      for(let i=0;i<3;i++){
        if(g.player.alive && g.player.y>e.y+210)for(const d of [-1,1]){
          g.shoot(e.x+d*82,e.y+32,Math.PI/2+d*(.18-i*.095),293,{
            shape:'rice',color:'cyan',size:11,angVel:-d*.24*g.difficulty.speed,life:4,
          });
        }
        yield* g.wait(.19);
      }
      yield* g.wait(broken?1.18:.62);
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
