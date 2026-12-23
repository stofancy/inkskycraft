// 蜃的分件贴图。图在 public/art/bosses/ch2/shen/，姿势、厚度和倒影在 src/stages/boss-mirage-draw.ts 里拼。
// 两张战场底图由 r.pictures 按需加载，不进图集。
import type { SpriteDef } from '../types';

const art=(name:string)=>'art/bosses/ch2/shen/'+name+'.webp';
export const LAGOON=art('arena'), HARBOR=art('under');

export const MIRAGE_PARTS: SpriteDef[] = [
  { id:'boss-mirage-spirit', w:340, h:290, radius:74, image:art('spirit') },
  // 只在收场和鳍、盖子上用，占小一点。
  { id:'boss-mirage-calm', w:204, h:174, image:art('calm') },
  { id:'boss-mirage-mane', w:128, h:256, image:art('mane') },
  { id:'boss-mirage-valve', w:700, h:468, image:art('valve') },
  { id:'boss-mirage-back', w:350, h:234.5, image:art('shellback') },
  { id:'boss-mirage-pearl', w:112, h:112, radius:50, image:art('pearl') },
  { id:'boss-mirage-tower', w:248, h:270, image:art('tower') },
  { id:'boss-mirage-boat', w:240, h:146, image:art('boat') },
  // 珊瑚的表皮：朱红底子上一层细孔，形状由 boss-mirage-draw.ts 一根根卷出来。
  { id:'boss-mirage-coral', w:96, h:96, draw(c) {
    const g=c.createLinearGradient(-48,0,48,0);
    g.addColorStop(0,'#8e2c2a'); g.addColorStop(.35,'#e0644e'); g.addColorStop(.6,'#f08a6c'); g.addColorStop(1,'#a23634');
    c.fillStyle=g; c.fillRect(-48,-48,96,96);
    for(let i=0;i<190;i++) {
      const x=(i*37.7)%96-48, y=(i*61.3+i*i*.37)%96-48, r=1.1+(i%4)*.55;
      c.fillStyle=i%3?'rgba(255,214,186,.5)':'rgba(96,20,26,.45)';
      c.beginPath(); c.arc(x,y,r,0,7); c.fill();
    }
  } },
  // 软光斑，做水雾、暗影和浪身。
  { id:'boss-mirage-soft', w:96, h:96, radius:40, draw(c) {
    const g=c.createRadialGradient(0,0,2,0,0,48);
    g.addColorStop(0,'rgba(255,255,255,1)'); g.addColorStop(.45,'rgba(255,255,255,.62)'); g.addColorStop(1,'rgba(255,255,255,0)');
    c.fillStyle=g; c.fillRect(-48,-48,96,96);
  } },
  // 上下两边化开的白带，做水纹和气泡的边。
  { id:'boss-mirage-band', w:32, h:32, draw(c) {
    const g=c.createLinearGradient(0,-16,0,16);
    g.addColorStop(0,'rgba(255,255,255,0)'); g.addColorStop(.5,'rgba(255,255,255,1)'); g.addColorStop(1,'rgba(255,255,255,0)');
    c.fillStyle=g; c.fillRect(-16,-16,32,32);
  } },
];
