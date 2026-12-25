// 纸龙战里的云梭。尾灯、修补过的机翼和撕下的通行签都跟随机身坐标。
import { TAU } from '../core/math';
import type { Enemy } from '../game/enemy';
import type { World } from '../game/world';
import { cloudWings } from '../stages/paper-harbor';
import { drawBridgeLamp, drawPorterTorso } from './rescue-bridge';

type Ctx = CanvasRenderingContext2D;
const jade = '#86ffdf', gold = '#ffd781';

function profile(c:Ctx, edge:string, width:number) {
  c.lineWidth = width+3;
  c.strokeStyle = '#1e1c22';
  c.stroke();
  c.strokeStyle = edge;
  c.lineWidth = width;
  c.stroke();
}

/** 上岸时举的那盏灯就系在肩后的杆子上。 */
function puller(c:Ctx, x:number, who:number, lamp:boolean, t:number) {
  c.save();
  c.translate(x,-1);
  c.scale(.65,.65);
  c.rotate(-.06);
  if (lamp) {
    c.beginPath(); c.moveTo(-11,0); c.lineTo(-23,-43); c.lineTo(-35,-43);
    profile(c,gold,1.8);
    drawBridgeLamp(c,-35,-32,33,t,true);
  }
  drawPorterTorso(c,who);
  c.beginPath(); c.moveTo(0,-15); c.lineTo(9,-5); c.lineTo(22,-14);
  profile(c,'#dfaa65',4.2);
  c.restore();
}

function insignia(c:Ctx, w:World, ship:Enemy, armor:number, swift:boolean) {
  c.save();
  c.translate(ship.x,ship.y);
  c.rotate(ship.angle);
  c.scale(ship.scaleX,ship.scaleY);
  const count = cloudWings(armor);
  const motion = w.brush.reducedMotion ? 0 : w.t;
  for (const side of [-1,1]) {
    c.save();
    c.translate(side*32,9);
    // 一盏灯能护住一束激光。没带回原甲的那一侧留下修船的金缮。
    if (count >= (side===-1 ? 2 : 1)) {
      const k = Math.sin(motion*4+side);
      c.rotate(side*motion*1.8);
      c.fillStyle = '#297869';
      c.beginPath(); c.arc(0,0,6,0,TAU); c.fill();
      for (let i=0;i<3;i++) {
        c.rotate(TAU/3);
        c.beginPath(); c.arc(0,0,10+k,0,TAU*.23);
        profile(c,jade,2.2);
      }
      c.fillStyle='#fffdd1';
      c.beginPath(); c.arc(0,0,3.3,0,TAU); c.fill();
    } else if (side===-1 && cloudWings(armor)===1) {
      c.beginPath();
      c.moveTo(-24,-4); c.lineTo(-11,-11); c.lineTo(-6,-4);
      c.lineTo(6,-13); c.lineTo(15,-6); c.lineTo(20,-12);
      profile(c,gold,1.8);
    }
    c.restore();
  }
  // 查封令在落印前被撕开，尚未盖章的签纸挂在左翼。
  if (swift) {
    c.save();
    c.translate(-41,17); c.rotate(.28+Math.sin(motion*5)*.17);
    c.beginPath(); c.moveTo(5,-7); c.lineTo(0,4);
    profile(c,gold,1);
    c.fillStyle='#ffe9b9'; c.strokeStyle='#7e281d'; c.lineWidth=2;
    c.fillRect(-7,0,14,28); c.strokeRect(-7,0,14,28);
    c.fillStyle='#9c271c'; c.font='bold 11px InkskyFangsong,serif';
    c.fillText('云',0,8); c.fillText('梭',0,19);
    c.restore();
  }
  const crew:number[] = ship.data.crew;
  const visible = ship.data.towing ? crew.length : Math.min(1,crew.length);
  for (let i=0;i<visible;i++) puller(c,(i-(visible-1)/2)*28,crew[i],i===0,w.t);
  c.restore();
}

export function drawCloudShip(c:Ctx,w:World,ship:Enemy,armor:number,swift:boolean) {
  insignia(c,w,ship,armor,swift);
}
