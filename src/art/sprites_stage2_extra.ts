import type { SpriteDef } from './types';
import { mooring, rescueBoat } from './sprites_mechanisms';
import {body,poly,ell,TONE,seamLine,rivetLine,rivetRing,orb,neon,stroke,PAL} from './b2_helpers';
import { bellEel, lampBoat, mirrorFish, umbrella, glowBell, glowBoat, glowMirror, glowUmbrella } from './stage2_rivercraft';
type C = CanvasRenderingContext2D;
const plate=(c:C,p:[number,number][],paper=false)=>body(c,poly(p,true),paper?TONE.paper:TONE.bronze,{line:2,bev:2,blots:2,seed:67});
const core=(c:C,x=0,y=0)=>{body(c,ell(x,y,9),TONE.verd,{line:2,bev:2});rivetRing(c,x,y,12,6,1,'#d8b879');};

// 纸鳐的腹甲朝向来机，朱砂折线切开纸面。关节和铜边让薄翼在暗水上也读得出朝向。
function paperRay(c: C) {
  c.lineJoin='round';
  for (const d of [-1,1]) {
    c.save(); c.scale(d,1);
    stroke(c,[[3,-16],[8,-32],[5,-43]],5,.5,PAL.cinnabar);
    const wing=poly([[4,-22],[22,-13],[55,-26],[45,5],[23,20],[9,15]]);
    body(c,wing,TONE.paper,{line:2.5,bev:2.5,seed:144});
    body(c,poly([[5,-22],[22,-13],[55,-26],[29,-2],[15,1]]),TONE.lacquer,{line:1.5,bev:1});
    seamLine(c,[[53,-23],[30,-2],[18,17]],1.6);
    stroke(c,[[50,-17],[39,2],[24,13]],4,1,PAL.cinnabar);
    stroke(c,[[48,-22],[30,-7],[20,-9]],1.3,2,PAL.gold);
    rivetLine(c,[16,3],[24,12],3,1.2,PAL.bronze);
    c.restore();
  }
  body(c,poly([[0,-31],[14,-8],[13,13],[0,36],[-13,13],[-14,-8]]),TONE.bronze,{line:2,bev:3});
  stroke(c,[[0,13],[0,31]],4,.5,PAL.gold);
  core(c);
}

// 收网的追兵用弯钩夹住猎物。相邻的足节以亮暗两道铜线分开。
function netSpider(c: C) {
  for (const d of [-1,1]) {
    c.save(); c.scale(d,1);
    for (let i=0;i<4;i++) {
      const y=i*19-28, x=32+Math.sin(i)*11;
      const limb: [number,number][]=[[10,y*.42],[x,y*1.25],[54,y*.65]];
      stroke(c,limb,8,2,PAL.ink);
      stroke(c,limb,5,1,PAL.gold2);
      stroke(c,limb,1.8,.5,PAL.paper2);
      body(c,ell(x,y*1.25,4),TONE.verd,{line:1.5,bev:1});
    }
    body(c,poly([[10,8],[29,21],[23,36],[9,42],[17,30],[8,21]]),TONE.lacquer,{line:2,bev:3});
    stroke(c,[[24,20],[21,33],[9,42]],3,.4,PAL.cinnabar);
    c.restore();
  }
  body(c,ell(0,-7,18,26),TONE.plum,{line:2,bev:3});
  for(const y of [-22,-16]) seamLine(c,[[-10,y],[0,y+4],[10,y]],2,PAL.ink,PAL.gold);
  core(c);
}

function taxCrab(c: C) {
  for (const d of [-1,1]) {
    c.save(); c.scale(d,1);
    for (let i=0;i<3;i++) {
      const y=i*9, reach=50-i*5;
      const leg: [number,number][]=[[14,y-7],[reach-6,y-3],[reach,y+14]];
      stroke(c,leg,10,1,PAL.ink); stroke(c,leg,6,1,PAL.gold2);
      body(c,ell(reach-6,y-3,4),TONE.iron,{line:1,bev:1});
    }
    body(c,poly([[17,-6],[29,-18],[40,-13],[24,7]]),TONE.bronze,{line:2});
    const claw=poly([[27,-16],[32,-26],[46,-33],[40,-21],[46,-17],[54,-25],[53,-9],[43,-3],[31,-5]]);
    body(c,claw,TONE.lacquer,{line:2,bev:2});
    stroke(c,[[31,-18],[39,-10],[49,-12]],2,3,PAL.cinnabar);
    stroke(c,[[32,-25],[44,-31]],2,.4,PAL.gold);
    c.restore();
  }
  body(c,poly([[-28,-4],[-18,-18],[0,-22],[18,-18],[28,-4],[22,14],[8,21],[-8,21],[-22,14]]),TONE.bronze,{line:2,bev:3});
  for(const d of [-1,1]){
    rivetLine(c,[d*12,-13],[d*22,-4],3,1.5,PAL.gold);
    neon(c,[[d*18,7],[d*11,12]],'#ff663a',3);
  }
  core(c);
}

const sprites: [string, number, number, (c:C)=>void, SpriteDef['glow']?][] = [
 ['e_lampboat',90,130,lampBoat,glowBoat],
 ['e_paperray',118,92,paperRay],
 ['e_taxcrab',116,76,taxCrab],
 ['e_mirrorfish',94,108,mirrorFish,glowMirror],
 ['e_netspider',116,94,netSpider],
 ['e_tideshuttle',58,110,c=>{plate(c,[[0,-50],[-20,-8],[-12,30],[-23,42],[0,29],[23,42],[12,30],[20,-8]]);seamLine(c,[[0,-42],[0,27]],2);core(c,0,-3);}],
 ['e_belleel',66,154,bellEel,glowBell],
 ['e_umbrellaguest',100,120,umbrella,glowUmbrella],
];
export const stage2ExtraSprites: SpriteDef[] = sprites.map(([id,w,h,draw,glow])=>({
  id,w,h,radius:id==='e_paperray'?25:18,draw,
  glow: glow ?? (c => orb(c,0,0,8,'#69ded6',.7)),
}));
stage2ExtraSprites.push(mooring, rescueBoat);
