// 两次出场沿用同一艘云梭。尾灯、修补过的机翼和撕下的通行签都跟随机身坐标。
import { clamp, TAU } from '../core/math';
import type { Enemy } from '../game/enemy';
import type { World } from '../game/world';
import type { CloudEscort } from '../stages/stage1_boss';
import { canopyWidth, cloudWings, underCanopy } from '../stages/paper-harbor';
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

/** 桥工在收绳时往后坐，上岸时举的那盏灯就系在肩后的杆子上。 */
function puller(c:Ctx, x:number, who:number, pull:number, lamp:boolean, t:number) {
  c.save();
  c.translate(x,-1+pull*3);
  c.scale(.65,.65);
  c.rotate(-.06-pull*.42);
  if (lamp) {
    c.beginPath(); c.moveTo(-11,0); c.lineTo(-23,-43); c.lineTo(-35,-43);
    profile(c,gold,1.8);
    drawBridgeLamp(c,-35,-32,33,t,true);
  }
  drawPorterTorso(c,who);
  c.beginPath(); c.moveTo(0,-15); c.lineTo(9,-5); c.lineTo(22+7*pull,-14);
  profile(c,'#dfaa65',4.2);
  c.restore();
}

function insignia(c:Ctx, w:World, ship:Enemy, armor:number, swift:boolean, escort?:CloudEscort) {
  c.save();
  c.translate(ship.x,ship.y);
  c.rotate(ship.angle);
  c.scale(ship.scaleX,ship.scaleY);
  const count = escort?.guards ?? cloudWings(armor);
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
  const visible = ship.data.towing || escort?.counter ? crew.length : Math.min(1,crew.length);
  for (let i=0;i<visible;i++) {
    const r = escort?.pull;
    const sail = escort?.counter;
    const pull = r?.index===i ? Math.sin(Math.PI*clamp((w.t-r.at)/.27,0,1)) :
      sail?.rebound ? clamp(1-(w.t-sail.at-sail.warn)*4,0,1) : sail?.charge ?? 0;
    puller(c,(i-(visible-1)/2)*28,crew[i],pull,i===0,w.t);
  }
  c.restore();
}

export function drawCloudShip(c:Ctx,w:World,ship:Enemy,armor:number,swift:boolean,escort?:CloudEscort) {
  const guard = escort?.guard ?? escort?.counter;
  const target = guard && ('pillar' in guard ? guard.pillar : guard.core);
  if (guard && target && !target.dead) {
    const age = w.t-guard.at, y = guard.stopY, x = 'pillar' in guard ? target.x : guard.x;
    const reduced = w.brush.reducedMotion;
    const strike = age<guard.warn || reduced ? 0 : Math.exp(-(age-guard.warn)*5);
    const width = canopyWidth(age);
    c.save();
    c.translate(x,y);
    c.globalAlpha = clamp(age/.56,0,1);
    // 绿影只落在船后，盾前仍有真正的光束判定。
    const joined = guard.rebound ?? underCanopy(w.player,x,y,age);
    const wake = c.createLinearGradient(0,52,0,605);
    wake.addColorStop(0,joined?'#ffdf815e':'#33ecc746');
    wake.addColorStop(.4,joined?'#35cb9960':'#148c8436'); wake.addColorStop(1,'#40d7ae00');
    c.fillStyle=wake;
    c.beginPath(); c.moveTo(-width,55); c.lineTo(width,55);
    c.lineTo(width,605); c.lineTo(-width,605); c.fill();
    for (let i=0;guard.rebound!==false && i<3;i++) {
      const t = ((reduced ? .18 : age*.81)+i/3)%1;
      c.save(); c.globalAlpha*=Math.sin(t*Math.PI)*.84;
      c.translate(0,165+(joined?1-t:t)*240);
      if (joined) c.rotate(Math.PI);
      c.beginPath(); c.moveTo(-24,-9); c.lineTo(0,0); c.lineTo(24,-9);
      profile(c,joined?gold:jade,3.8); c.restore();
    }
    // 金桁和青帆从两舷合拢。弧顶就是柱光的终点，帆面随冲击压弯。
    c.globalAlpha *= clamp((age-.37)/.28,0,1);
    const rim = 53+strike*16;
    const silk = c.createLinearGradient(0,0,0,86);
    silk.addColorStop(0,strike>.3 ? '#ffffdb' : '#baf5e8');
    silk.addColorStop(.22,'#337d83'); silk.addColorStop(.58,'#173e4b');
    silk.addColorStop(.82,'#356b70'); silk.addColorStop(1,'#90d8bd');
    for (let side=-1;side<=1;side+=2) {
      const end = side*width;
      c.beginPath(); c.moveTo(0,0); c.quadraticCurveTo(.5*end,0,end,rim);
      c.bezierCurveTo(.91*end,rim+15,.58*end,61,side*44,84);
      c.quadraticCurveTo(side*10,63,0,31); c.closePath();
      c.fillStyle=silk; c.fill();
      profile(c,gold,2.5);
      for (let j=0;j<7;j++) {
        const u = j/7;
        c.beginPath(); c.moveTo(end*u,rim*u*u); c.lineTo(side*42,79);
        c.strokeStyle = j%2 ? '#a1dfc8' : '#ffd992'; c.lineWidth=j%2?1.1:1.8; c.stroke();
      }
      c.beginPath(); c.arc(side*42,79,6,0,TAU);
      c.fillStyle='#67462b'; c.fill(); profile(c,gold,2);
      // 帆角坠穗随桅杆受力甩开。
      const tassel = end+side*(reduced ? 0 : Math.sin(age*8)*5+strike*13);
      c.beginPath(); c.moveTo(end,rim); c.lineTo(tassel,rim+24); profile(c,gold,1);
      c.beginPath(); c.moveTo(tassel-3,rim+12); c.lineTo(tassel+4,rim+12);
      c.lineTo(tassel+side*4,rim+32); c.closePath();
      c.fillStyle='#b52e1b'; c.fill(); c.lineWidth=1; c.strokeStyle=gold; c.stroke();
      if (guard.rebound) {
        // 桩光沿原路逆行。断供后每盏亮灯各送一道光，合到铜雀的胸核。
        if ('core' in guard && side<0 && escort?.guards===1) continue;
        const t = reduced ? 1 : clamp((age-guard.warn)/.5,0,1);
        c.beginPath();
        let tipX = 0, tipY = 0;
        for (let j=0;j<=9;j++) {
          const u = t*j/9;
          tipX = (target.x-x)*u*u+side*(1-u)*(54+160*u);
          tipY = 13-(y-target.y+13)*u;
          c.lineTo(tipX,tipY);
        }
        profile(c,'core' in guard ? gold : jade,5);
        c.strokeStyle='#fff9cd'; c.lineWidth=1.7; c.stroke();
        c.beginPath(); c.arc(tipX,tipY,7,0,TAU); c.fillStyle='#ffffdc'; c.fill();
      }
    }
    c.beginPath();
    c.moveTo(-width,rim); c.quadraticCurveTo(0,-rim,width,rim);
    profile(c,strike>.4?'#ffffff':jade,4+6*strike);
    if (guard.rebound===undefined) {
      // 帆尖外圈渐短。断供后，帆下合力的内圈跟随实际蓄力时长闭合。
      c.translate(0,2);
      c.beginPath(); c.arc(0,0,22,0,TAU);
      c.fillStyle='#163d44'; c.fill(); profile(c,'#705035',2);
      c.beginPath(); c.arc(0,0,22,-TAU/4,TAU*(.75-clamp(age/guard.warn,0,1)));
      profile(c,joined?gold:jade,4);
      if ('charge' in guard && guard.charge>0) {
        c.beginPath(); c.arc(0,0,14,-TAU/4,TAU*(guard.charge-.25));
        c.strokeStyle='#fff7bd'; c.lineWidth=4; c.stroke();
      }
      if (!joined) c.rotate(Math.PI);
      c.beginPath(); c.moveTo(-7,3); c.lineTo(0,-4); c.lineTo(7,3);
      profile(c,joined?gold:jade,3);
    }
    c.restore();
  }
  insignia(c,w,ship,armor,swift,escort);
}
