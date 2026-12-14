// 画卷纸龙。原件保留纸替身与战斗骨架的挂点，立体纸面有独立的取样精度。
import type { SpriteDef } from './types';

const piece = (name: string) => 'art/bosses/ch1/zhilong3/' + name + '.png';
const roll = (name:string) => 'art/bosses/ch1/long-scroll/'+name+'.webp';
export const PAPER_SPRITES: SpriteDef[] = [
  { id:'pd-gorge', w:720, h:1080, image:roll('gorge') },
  { id:'pd-scroll-face', w:556, h:556, image:[roll('crown'),roll('front'),roll('nape')], imageScale:[.972,.972,.972] },
  { id:'pd-scroll-parts', w:720, h:720, image:roll('limbs') },
  { id:'pd-vellum', w:384, h:384, image:roll('vellum') },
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
    id:'pd-head', w:128, h:139, radius:46, albedoScale:2.25,
    image:['head-closed','head-turn','head-open'].map(piece),
    anchors:{neck:[0,-48], eye:[0,35], mouth:[0,57]},
  },
  {
    id:'pd-body', w:90, h:132, radius:35, albedoScale:1.4,
    image:['body-closed','body-open'].map(piece),
    anchors:{jointIn:[0,-39], jointOut:[0,39], clawL:[-27,0], clawR:[27,0], tail:[0,44]},
    // 篾骨只遮住灯芯透出的光，熄灯时还原素纸。命中仍看原来的纸壳。
    glow(c, frame) {
      const light=c.createRadialGradient(0,0,2,0,0,40);
      light.addColorStop(0,frame ? '#fff' : '#fff597');
      light.addColorStop(.38,frame ? '#fff6d9':'#ffce57');
      light.addColorStop(.72,frame ? '#b89548':'#b86d0f');
      light.addColorStop(1,'#000');
      c.fillStyle=light; c.fillRect(-32,-39,64,78);
      if (frame) return;
      c.lineWidth=1.65;
      c.strokeStyle='#3a1e04c9';
      for (const y of [-26,-13,0,13,26]) {
        c.beginPath(); c.moveTo(-30,y);
        c.quadraticCurveTo(0,y*1.31,30,y);
        c.stroke();
      }
      for (const d of [-1,1]) {
        c.beginPath(); c.moveTo(d*10,-34); c.quadraticCurveTo(d*17,0,d*10,34);
        c.stroke();
      }
    },
  },
  { id:'pd-claw', w:80, h:96, radius:30, image:piece('claw'), anchors:{root:[12,-36]} },
  { id:'pd-tail', w:132, h:110, radius:32, image:'art/bosses/ch1/zhilong/tail.png', pivot:[0,-42], anchors:{root:[0,0]} },
  { id:'pd-ship', w:144, h:122, image:piece('migration-ship') },
  { id:'pd-island', w:154, h:231, albedoScale:1.6,
    sheet:{image:roll('karst'),columns:3,rows:1,count:3,fps:1,mode:'once'} },
  { id:'pd-bridge', w:378, h:126, albedoScale:1.65, image:roll('span') },
  { id:'pd-scroll', w:304, h:286, image:'art/bosses/ch1/register/scroll.png' },
  { id:'pd-register', w:164, h:49, image:'art/bosses/ch1/register/ship-tag.png' },
  { id:'pd-stamp', w:132, h:132, radius:51, image:roll('decree'), albedoScale:2.2 },
];
