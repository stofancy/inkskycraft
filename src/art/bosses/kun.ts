// 鲲的分件贴图。图在 public/art/bosses/ch3/kun/，战场底图由 r.pictures 按需加载，不登记在这里。
// 这份清单会被 Node 端的资源检查读取，绘制放在 stages/boss-kun-draw.ts，别在这里引渲染模块。
import type { SpriteDef } from '../types';

const DIR='art/bosses/ch3/kun/';
const pic=(id:string,w:number,h:number,albedoScale=2):SpriteDef=>({id:'boss-kun-'+id,w,h,image:DIR+id+'.webp',albedoScale});
export const KUN_PARTS: SpriteDef[] = [
  pic('whole',435,753),
  pic('fin',330,219,1.5),
  pic('maw',350,202,1.6),
  pic('city',170,200,3),
  pic('nail',36,75,5),
  pic('house',118,150,2.2),
  pic('link',17,30,5),
  pic('gun',40,59,5),
  pic('cloud',300,82,1.3),
  {id:'boss-kun-puff',w:128,h:128,softGlow:true,draw(c){
    // 几团叠在一起的软云，边上带一点青。
    for(const [x,y,r,a] of [[0,4,60,.5],[-20,8,38,.4],[22,2,36,.42],[2,-14,34,.5]] as const) {
      const g=c.createRadialGradient(x,y,2,x,y,r);
      g.addColorStop(0,`rgba(250,248,242,${a})`); g.addColorStop(.5,`rgba(214,228,236,${a*.62})`); g.addColorStop(1,'rgba(150,184,204,0)');
      c.fillStyle=g; c.fillRect(-64,-64,128,128);
    }
  }},
];
// 化鹏最后几秒用大鹏的原画，尺寸和落位跟 boss-peng-rig 的静止姿势一致，换人的那一帧才接得上。
const PENG='art/bosses/ch3/peng/';
for(const [id,w,h,scale] of [['body',281,422,1.2],['wing',460,225.3,1],['tail',430,256,1],['feather',54,213,1],['decree',52,157,2]] as const) KUN_PARTS.push({id:'boss-kun-new-'+id,w,h,image:PENG+id+'.webp',albedoScale:scale});
