// 画卷纸龙。战斗关节的命中遮罩取自同一批纸面，动态蒙皮和纸替身共用原画。
import type { SpriteDef } from './types';

const piece = (name: string) => 'art/bosses/ch1/zhilong3/' + name + '.png';
const roll = (name:string) => 'art/bosses/ch1/long-scroll/'+name+'.webp';
export const PAPER_SPRITES: SpriteDef[] = [
  { id:'pd-gorge', w:720, h:1080, image:roll('gorge') },
  { id:'pd-scroll-face', w:556, h:556, image:[roll('crown'),roll('front'),roll('nape'),roll('asleep')], imageScale:[.972,.972,.972,.972] },
  { id:'pd-scroll-parts', w:720, h:720, image:roll('limbs') },
  { id:'pd-vellum', w:384, h:384, image:roll('vellum') },
  { id:'pd-bloom', w:408, h:408, image:roll('blot') },
  { id:'pd-pearl', w:176, h:176, image:roll('pearl') },
  { id:'pd-xuan', w:460, h:460, image:roll('scroll') },
  {
    id:'pd-shade', w:192, h:192,
    draw(c) {
      const shade=c.createRadialGradient(0,4,20,0,4,92);
      shade.addColorStop(0,'#160c11f7'); shade.addColorStop(.63,'#200f1b94'); shade.addColorStop(1,'#20111900');
      c.fillStyle=shade; c.fillRect(-96,-96,192,192);
    },
  },
  {
    id:'pd-mist', w:128, h:64,
    draw(c) {
      c.scale(1,.5);
      const haze=c.createRadialGradient(0,0,4,0,0,62);
      haze.addColorStop(0,'#86aeb4c8'); haze.addColorStop(.45,'#5f8f988a'); haze.addColorStop(1,'#3d6f7a00');
      c.fillStyle=haze; c.fillRect(-64,-64,128,128);
    },
  },
  {
    id:'pd-silk', w:16, h:64,
    draw(c) {
      const thread=c.createLinearGradient(-8,0,8,0);
      thread.addColorStop(0,'#621f1400'); thread.addColorStop(.11,'#722719');
      thread.addColorStop(.31,'#cf6823'); thread.addColorStop(.54,'#ffeb96');
      thread.addColorStop(.70,'#ffe8a7'); thread.addColorStop(.89,'#923914');
      thread.addColorStop(1,'#54221300');
      c.fillStyle=thread; c.fillRect(-8,-32,16,64);
    },
  },
  {
    id:'pd-head', w:128, h:139, radius:46,
    image:roll('front'),
    anchors:{neck:[0,-48], eye:[0,35], mouth:[0,57]},
  },
  {
    id:'pd-body', w:90, h:132, radius:35,
    image:roll('vellum'),
    anchors:{jointIn:[0,-39], jointOut:[0,39], clawL:[-27,0], clawR:[27,0], tail:[0,44]},
    articulate(c,img) {
      // 一节的龙躯长 78。只取纸筒正面，飞动的背鳍与飘带不算命中。
      c.drawImage(img,-28,-39,56,78);
    },
  },
  {
    id:'pd-claw', w:80, h:96, radius:30, image:roll('limbs'), anchors:{root:[12,-36]},
    articulate(c,img) { c.drawImage(img,0,0,img.width/2,img.height/2,-40,-48,80,96); },
  },
  {
    id:'pd-tail', w:132, h:110, radius:32, image:roll('limbs'), pivot:[0,-42], anchors:{root:[0,0]},
    articulate(c,img) { c.drawImage(img,0,img.height/2,img.width/2,img.height/2,-54,-55,108,110); },
  },
  { id:'pd-ship', w:144, h:122, image:piece('migration-ship') },
  { id:'pd-pillar', w:154, h:308, albedoScale:1.6,
    sheet:{image:roll('pillar'),columns:3,rows:1,count:3,fps:1,mode:'once'} },
  { id:'pd-bridge', w:378, h:126, albedoScale:1.65, image:roll('span') },
  { id:'pd-register', w:164, h:49, image:'art/bosses/ch1/register/ship-tag.png' },
  { id:'pd-stamp', w:132, h:132, radius:51, image:roll('decree'), albedoScale:2.2 },
];
