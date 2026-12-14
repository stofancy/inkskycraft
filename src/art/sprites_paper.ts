// 纸扎龙灯。战场、纸替身和碰撞都使用同一套灯笼原画。
import type { SpriteDef } from './types';

const piece = (name: string) => 'art/bosses/ch1/zhilong3/' + name + '.png';
export const PAPER_SPRITES: SpriteDef[] = [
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
    id:'pd-head', w:128, h:139, radius:46, albedoScale:1.75,
    image:['head-closed','head-turn','head-open'].map(piece),
    anchors:{neck:[0,-48], eye:[0,35], mouth:[0,57]},
  },
  {
    id:'pd-body', w:90, h:132, radius:35, albedoScale:1.25,
    image:['body-closed','body-open'].map(piece),
    anchors:{jointIn:[0,-39], jointOut:[0,39], clawL:[-27,0], clawR:[27,0], tail:[0,44]},
    // 纸壳在铜框内透出篾骨。颜色只落在原画已有的不透明度上，碰撞遮罩不变。
    articulate(c,image,frame) {
      c.drawImage(image,-45,-66,90,132);
      if (frame) return;
      c.save();
      c.globalCompositeOperation='source-atop';
      const edge=c.createRadialGradient(0,0,5,0,0,39);
      edge.addColorStop(0,'#ffd97518');
      edge.addColorStop(.58,'#da712757');
      edge.addColorStop(.82,'#85311a8c');
      edge.addColorStop(1,'#69281620');
      c.fillStyle=edge; c.fillRect(-32,-39,64,78);
      c.lineWidth=1.35;
      for (const y of [-26,-13,0,13,26]) {
        c.beginPath(); c.moveTo(-30,y);
        c.quadraticCurveTo(0,y*1.31,30,y);
        c.strokeStyle='#803d1857'; c.stroke();
      }
      for (const d of [-1,1]) {
        c.beginPath(); c.moveTo(d*10,-34); c.quadraticCurveTo(d*17,0,d*10,34);
        c.strokeStyle='#7b341944'; c.stroke();
      }
      c.restore();
    },
    glow(c, frame) {
      if (!frame) return;
      const light = c.createRadialGradient(0,0,2,0,0,35);
      light.addColorStop(0,'#ffffff');
      light.addColorStop(.28,'#fff6d9');
      light.addColorStop(.65,'#b89548');
      light.addColorStop(1,'#000000');
      c.fillStyle = light;
      c.fillRect(-35,-40,70,80);
    },
  },
  { id:'pd-claw', w:80, h:96, radius:30, image:piece('claw'), anchors:{root:[12,-36]} },
  { id:'pd-tail', w:95, h:109, radius:32, image:piece('tail'), pivot:[0,-42], anchors:{root:[0,0]} },
  { id:'pd-ship', w:144, h:122, image:piece('migration-ship') },
  { id:'pd-island', w:154, h:231, image:piece('rock-medium-vine') },
  { id:'pd-bridge', w:378, h:126, image:'art/bosses/ch1/zhilong3/jade-bridge.webp' },
  { id:'pd-scroll', w:304, h:286, image:'art/bosses/ch1/register/scroll.png' },
  { id:'pd-register', w:164, h:49, image:'art/bosses/ch1/register/ship-tag.png' },
  {
    id:'pd-stamp', w:132, h:128, radius:51,
    draw(c) {
      const gold = c.createLinearGradient(-48,-50,53,14);
      gold.addColorStop(0,'#ffd48a'); gold.addColorStop(.3,'#ac682c');
      gold.addColorStop(.6,'#ffe6a3'); gold.addColorStop(1,'#9b612d');
      c.lineJoin = 'round';
      c.fillStyle = '#442119'; c.strokeStyle = gold; c.lineWidth = 5;
      c.beginPath(); c.roundRect(-32,-59,64,44,13); c.fill(); c.stroke();
      c.beginPath(); c.roundRect(-17,-48,34,17,6); c.stroke();
      c.fillStyle = '#491a15';
      c.beginPath(); c.roundRect(-61,-29,122,88,8); c.fill(); c.stroke();
      const red = c.createLinearGradient(0,-40,0,50);
      red.addColorStop(0,'#f97443'); red.addColorStop(.22,'#be361b'); red.addColorStop(1,'#731620');
      c.fillStyle = red;
      c.beginPath(); c.roundRect(-61,-42,122,88,8); c.fill(); c.stroke();
      c.lineWidth = 2; c.strokeRect(-53,-35,106,73);
      c.fillStyle = '#ffefbe'; c.font = 'bold 59px serif';
      c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('封',0,4);
    },
  },
];
