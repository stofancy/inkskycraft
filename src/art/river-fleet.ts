// 灯舟救援。判定和演出沿用同一组坐标，断缆从玩家落笔处向两端回弹。
import { clamp, lerp, TAU } from '../core/math';
import type { Enemy } from '../game/enemy';
import type { World } from '../game/world';
import { BOARD_RADIUS, ESCORT_TIME, FERRY, MOORING, type LanternRun } from '../stages/stage2_rescue';
import { GATE, type ShoalRun } from '../stages/stage2_chase';
import { FLOAT_RADIUS, type Haul } from '../stages/stage2_haul';
import { drawBearer, drawBounty, drawCrossing, drawPassage } from './river-fork';
import { brushStroke, cueClock, pathFrom } from './style';

type Ctx = CanvasRenderingContext2D;
type Marker = (x: number, y: number, value: string, color: string) => void;
type Arrow = (x: number, y: number, angle: number, color: string) => void;
const gold = '#ffdc85', jade = '#83ffde', silk = '#fff4d7', ink = '#12222c', violet = '#dc91ff';

function stroke(c: Ctx, path: Path2D, color: string, width: number) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke(path);
}

function hoop(x: number, y: number, r: number, fraction = 1) {
  const p = new Path2D();
  p.arc(x, y, r, -Math.PI/2, TAU*fraction-Math.PI/2);
  return p;
}

function rope(c: Ctx, x: number, y: number, endX: number, endY: number, color: string, bend: number) {
  const cord = new Path2D();
  cord.moveTo(x, y);
  cord.quadraticCurveTo((x+endX)/2, (y+endY)/2+bend, endX, endY);
  stroke(c, cord, ink, 15);
  stroke(c, cord, color === jade ? '#276554' : color === gold ? '#925120' : '#783897', 11);
  // 麻股沿二次曲线的切线捻转。断开后仍跟随各自的端点。
  const braid = new Path2D(), rim = new Path2D();
  const n = Math.ceil((Math.hypot(endX-x,endY-y)+Math.abs(bend))/12);
  for (let i=0;i<n;i++) {
    const u=(i+.5)/n, px=lerp(x,endX,u), py=lerp(y,endY,u)+2*bend*u*(1-u);
    const a=Math.atan2(endY-y+2*bend*(1-2*u),endX-x);
    const dx=4*Math.cos(a),dy=4*Math.sin(a);
    braid.moveTo(px-dx-dy,py-dy+dx);
    braid.quadraticCurveTo(px-dx,py-dy,px+dx+dy,py+dy-dx);
    rim.moveTo(px-dx-dy,py-dy+dx);
    rim.lineTo(px-dx,py-dy);
  }
  stroke(c,braid,color,4.8);
  stroke(c,rim,silk,2.1);
}

function moored(c: Ctx, e: Enemy, w: World, label: Marker, arrow: Arrow) {
  const ready = e.data.weakWeapon === 'blue';
  const dir = Math.sign(e.x-e.data.boatX);
  const bow = e.data.boatX+dir*MOORING.bow, post = e.x-dir*MOORING.post;
  const x = (post+bow)/2, y = e.y;
  rope(c, bow, y, post, y, ready ? jade : violet, ready ? 0 : 4*Math.cos(w.t*6));
  if (!w.brush.active) {
    const u = Math.min(1, (w.real % 1.45) / 1.05);
    const tip = y - 64 + 140 * u;
    const guide = pathFrom([[x,y-78],[x,y+76]],false);
    stroke(c,guide,ink,8);
    c.setLineDash([8,11]); stroke(c,guide,silk,4); c.setLineDash([]);
    brushStroke(c,[[x,y-78],[x,(tip+y-78)/2],[x,tip-5]],.85,8,gold);
    arrow(x,tip,Math.PI/2,gold);
  }
  if (e.data.braces) {
    const near = Math.abs(w.player.x - x) < 94 && Math.abs(w.player.y - (y - 124)) < 90;
    cueClock(c, x, near ? y + 124 : y - 124, e.data.remaining, gold);
    return;
  }
  label(x,y-135,ready ? '松手放船' : '划断紫缆',ready ? jade : silk);
}

function ferry(c: Ctx, e: Enemy, w: World, label: Marker, arrow: Arrow) {
  const {x,dx,y,radius} = FERRY;
  for (const side of [-1,1]) {
    const cx = x+side*dx, active = e.data.side === side;
    const inside = Math.hypot(w.player.x-cx,w.player.y-y) <= radius;
    const color = side < 0 ? gold : jade;
    const ring = hoop(cx,y,radius);
    c.save();
    if (e.data.side && !active) c.globalAlpha = .45;
    c.fillStyle = color+'16'; c.fill(ring);
    stroke(c,ring,ink,8);
    c.setLineDash([19,9]); c.lineDashOffset=-w.real*28;
    stroke(c,ring,color,4);
    c.setLineDash([]);
    if (active) {
      stroke(c,hoop(cx,y,radius-9,e.data.progress),silk,9);
    } else {
      // 方向从战机指向选道区，中心保持空白以便看清自己的位置。
      arrow(cx-side*(36+Math.cos(w.real*4)*12),y,side>0 ? 0 : Math.PI,color);
    }
    c.restore();
    label(cx,y-radius-42,side < 0 ? '左岸 · 火力' : '右岸 · 补墨',color);
    if (active) label(x,445,inside ? '保持位置' : '回到光圈',color);
  }
  if (!e.data.side) label(x,445,'飞进光圈停稳',silk);
  // 选道圈叠在 WebGL 上方。让开同一镜头下的判定点，过界时也能看清机心。
  const p = w.player, post = w.r.post, zoom = post.zoom + post.inkMode * .028;
  const px = x + (p.x - x - post.shake[0]) * zoom, py = 600 + (p.y - 600 - post.shake[1]) * zoom;
  const fade = c.createRadialGradient(px, py, 22 * zoom, px, py, 58 * zoom);
  fade.addColorStop(0, ink);
  fade.addColorStop(1, ink + '00');
  c.save();
  c.globalCompositeOperation = 'destination-out';
  c.fillStyle = fade;
  c.fill(hoop(px, py, 58 * zoom));
  c.restore();
}

function seal(c: Ctx, e: Enemy, w: World, label: Marker, arrow: Arrow) {
  drawBearer(c,e.data.boat,w);
  const {x,y} = e, ready = e.data.ready;
  // 铜锁贯穿锁芯，完成闭环时锁舌弹起。
  c.save(); c.translate(x,y);
  const latch = new Path2D(ready ? 'M-15 0 V-21 Q-15 -48 15 -44 V-32' : 'M-15 0 V-18 A15 15 0 0 1 15 -18 V0');
  stroke(c,latch,ink,12); stroke(c,latch,ready ? jade : gold,6);
  const lock = new Path2D(); lock.roundRect(-22,-11,44,34,6);
  c.fillStyle=ready?'#15735f':'#603865'; c.fill(lock);
  stroke(c,lock,ink,7); stroke(c,lock,ready ? jade : gold,3);
  c.fillStyle=silk; c.fill(hoop(0,2,6)); c.fillRect(-3,5,6,10); c.restore();
  const ring = hoop(x,y,100);
  c.setLineDash([8,10]); stroke(c,ring,ready ? jade : violet,4); c.setLineDash([]);
  if (!w.brush.active) {
    const u = Math.min(w.real % 2.4/1.8,1);
    const guide = hoop(x,y,100,u), a = TAU*u;
    stroke(c,guide,ink,9); stroke(c,guide,gold,4);
    arrow(x+100*Math.sin(a),y-100*Math.cos(a),a,gold);
  } else if (!ready) {
    const [sx,sy] = w.brush.pts;
    stroke(c,hoop(sx,sy,17),ink,8);
    stroke(c,hoop(sx,sy,17),gold,4);
  }
  const key = w.input.device === 'gamepad' ? 'RT' : 'C';
  const hint = w.input.device === 'touch' ? '圈住锁芯' : '画圈或只按住 ' + key;
  label(x,y-150,ready ? '松手解锁' : w.brush.tracing ? '继续按住' : w.brush.active ? '回到起笔处' : hint,ready ? jade : silk);
}

function pursuit(c: Ctx, e: Enemy, w: World, label: Marker, arrow: Arrow) {
  if (e.data.boarding) {
    const ring = hoop(e.x,e.y,BOARD_RADIUS);
    c.fillStyle='#ffdc851a'; c.fill(ring);
    stroke(c,ring,ink,8); stroke(c,ring,gold,4);
    const a=Math.atan2(w.player.y-e.y,w.player.x-e.x);
    const r=BOARD_RADIUS+26+13*Math.cos(w.real*5);
    arrow(e.x+Math.cos(a)*r,e.y+Math.sin(a)*r,a+Math.PI,gold);
    label(e.x,e.y-BOARD_RADIUS-46,'飞到船边',gold);
    return;
  }
  for (const target of e.data.chasers as Enemy[]) {
    if (target.dead) continue;
    const side = Math.sign(target.x-e.x);
    const snare = new Path2D();
    for (let i=0;i<3;i++) {
      snare.moveTo(target.x+side*(i-1)*23,target.y+25);
      snare.quadraticCurveTo(target.x+side*i*18,(target.y+e.y)/2,e.x+side*(28+i*26),e.y-12);
    }
    c.save(); c.globalAlpha=.56;
    stroke(c,snare,ink,3);
    c.setLineDash([13,5]); c.lineDashOffset=-w.t*65;
    stroke(c,snare,violet,1.8); c.restore();
    for (const d of [-1,1]) {
      const shift = 68 + 8*Math.cos(target.age*5);
      arrow(target.x+d*shift,target.y,d>0 ? Math.PI : 0,gold);
    }
  }
  const urgent = e.data.remaining <= 3;
  const hint = w.brush.active ? (urgent ? '划过再松手' : '划过追兵再松手')
    : (urgent ? '横划斩追兵' : '横划或击落追兵');
  label(450,e.y-114,hint,w.brush.active ? jade : gold);
}

function castOff(c: Ctx, e: Enemy, w: World) {
  drawBearer(c,e,w);
  const t = w.t-e.data.savedAt;
  const {cutX,ropeX,ropeY,postX,savedX,savedY} = e.data;
  if (cutX !== undefined && t < .52) {
    const u=t/.52, pull=1-(1-u)**2, d=Math.sign(postX-ropeX);
    c.save(); c.globalAlpha=1-u*u;
    const bow = e.x+d*MOORING.bow, post = postX-d*MOORING.post;
    rope(c,bow,e.y,lerp(cutX,bow,pull),lerp(ropeY,e.y,pull)+38*Math.sin(Math.PI*u),gold,51*u);
    rope(c,post,ropeY,lerp(cutX,post,pull),ropeY-42*Math.sin(Math.PI*u),violet,-26*u);
    // 锁环断成六瓣，由撞击点向外飞散。
    for (let i=0;i<6;i++) {
      const a=i*TAU/6, r=19+pull*33;
      const piece = new Path2D();
      piece.arc(postX+Math.cos(a)*r,ropeY+Math.sin(a)*r+u*u*35,9,a+u*5,a+u*5+1.5);
      stroke(c,piece,ink,9); stroke(c,piece,gold,5);
    }
    c.restore();
  }
  // 莲灯从脱缆处顺流而下，船工掉头迎击时仍留在水面上。
  for (let i=0;i<3;i++) {
    const u=clamp((t-i*.11)/1.08,0,1);
    if (!u || u===1) continue;
    const x=lerp(savedX,450,.34*u)+(i-1)*(42+66*u), y=savedY+78+u*(235-i*10);
    c.save(); c.translate(x,y); c.globalAlpha=Math.sin(u*Math.PI)*e.alpha;
    lotus(c,u,gold);
    c.restore();
  }
  kite(c,e,w);
}

function lotus(c: Ctx, u: number, color: string) {
  const glow=c.createRadialGradient(0,0,2,0,0,41);
  glow.addColorStop(0,color+'bb'); glow.addColorStop(1,color+'00');
  c.fillStyle=glow; c.fillRect(-41,-41,82,82);
  for (let j=0;j<4;j++) {
    const dx=Math.cos(j*4+u*13)*6;
    brushStroke(c,[[dx-13,11+j*4],[dx+12-j*3,11+j*4]],2,.5,color);
  }
  for (const d of [-1,1]) {
    c.fillStyle=color===jade ? '#189780' : '#e87246';
    const petal=pathFrom([[0,6],[d*12,3],[d*19,-7],[d*6,-3],[0,1]]);
    c.fill(petal); stroke(c,petal,color,1.8);
  }
  c.fillStyle=silk;
  c.fill(pathFrom([[-6,-3],[0,-18],[5,-3],[0,4]]));
}

function kite(c: Ctx, e: Enemy, w: World) {
  const leader = e.data.escortTarget as Enemy | undefined;
  if (!leader || leader.dead) return;
  // 接应航程末段，金色纸鸢从船头追上领队。
  const u = clamp(((w.t-e.data.escortStart)/ESCORT_TIME-.3)/.7,0,1);
  if (u > 0) {
    const bow = e.x+(e.mirror?-70:70)*e.scaleX;
    const head = (s:number): [number,number] => [lerp(bow,leader.x,s),lerp(e.y,leader.y,s)];
    const trail = [head(Math.max(0,u-.3)),head(Math.max(0,u-.12)),head(u)];
    brushStroke(c,trail,.3,12,gold);
    brushStroke(c,trail,.3,5,silk);
    drawPaperKite(c, ...trail[2], Math.atan2(leader.y-e.y, leader.x-bow), u);
  }
}

function lanternRun(c: Ctx, run: LanternRun, w: World, label: Marker, arrow: Arrow) {
  const {lamps,crew,radius,timeLeft,result,resolvedAt}=run;
  const t=w.t, age=t-resolvedAt;
  for(const boat of crew)kite(c,boat,w);
  for(const {x,y,kind} of lamps){
    const color=kind==='bomb' ? jade : gold;
    c.save();
    if(result){
      // 选中的灯荡起水纹，其余灯火变暗，沿水流散去。
      c.globalAlpha=clamp(1-age,0,1);
      if(kind===result){
        stroke(c,hoop(x,y,radius+age*90),color,4);
      }else{
        c.translate(0,age*age*145);
        c.globalAlpha*=.45;
      }
    }else{
      const dx=x-w.player.x,dy=y-w.player.y;
      const a=Math.atan2(dy,dx);
      const dist=Math.hypot(dx,dy);
      if(dist>radius+90){
        const ax=w.player.x+60*Math.cos(a),ay=w.player.y+60*Math.sin(a);
        const bx=x-(radius+20)*Math.cos(a),by=y-(radius+20)*Math.sin(a);
        const trace=pathFrom([[ax,ay],[bx,by]],false);
        c.save(); c.setLineDash([10,13]); c.lineDashOffset=-t*50;
        stroke(c,trace,ink,6);stroke(c,trace,color,2.5); c.restore();
        const u=(t*1.3)%1;
        arrow(lerp(ax,bx,u),lerp(ay,by,u),a,color);
      }
      const edge=hoop(x,y,radius);
      stroke(c,edge,ink,8);stroke(c,edge,color+'77',4);
      stroke(c,hoop(x,y,radius,timeLeft),timeLeft<.25 ? '#ff8262' : color,5);
      label(x,y-radius-38,kind==='start' ? '飞过金灯消弹' : kind==='bomb' ? '近 · 泼墨' : '远 · 追踪弹',color);
    }
    c.translate(x,y);
    c.scale(2.35,2.35);
    lotus(c,t*.32,color);
    c.restore();
  }
  if(result)label(450,660,result==='miss' ? '灯已漂远' : result==='bomb' ? '接到泼墨' : '接到追踪弹',result==='miss' ? silk : jade);
}

// 青旗沿外侧水道指路。门开后，金色水流仅覆盖能抢道的水面。
function shoal(c: Ctx, run: ShoalRun, w: World, label: Marker, arrow: Arrow) {
  const {leader,side,x,warning,open,claimedAt,wakes}=run;
  const {y,half,depth}=GATE;
  const t=w.t-run.start,age=w.t-claimedAt;
  const post=w.r.post,zoom=post.zoom+post.inkMode*.028;
  c.translate(450,600); c.scale(zoom,zoom); c.translate(-450-post.shake[0],-600-post.shake[1]);

  // 浪头位置取实际判定线。只在预警时补半透明水沫，出浪后让出整条光束。
  if(t<warning){
    for(const wave of wakes){
      if(wave.dead)continue;
      c.save(); c.translate(wave.x,wave.y); c.rotate(wave.angle);
      const foam=new Path2D();
      for(let i=0;i<22;i++){
        const u=(i*51+t*345)%1100;
        const d=i%2?1:-1;
        foam.moveTo(u,d*7);
        foam.quadraticCurveTo(u-20,d*9,u-46,d*(13+Math.sin(i*13+t*6)*4));
      }
      c.globalAlpha=.35+.3*t/warning;
      stroke(c,foam,'#e76f51',5);stroke(c,foam,silk,1.6);
      c.restore();
    }
  }
  if(!open && !leader.dead && t<warning){
    const lx=leader.x,ly=leader.y;
    c.save(); c.translate(lx,ly); c.rotate(leader.angle);
    const wake=new Path2D('M-24 -21 Q-35 11 -27 63 T-47 166 M-19 35 Q-30 61 -26 105');
    const hull=new Path2D('M-2 -45 L-18 -10 L-15 22 L-24 40 M-3 -32 L-10 -20 M-5 9 L-6 21 L-14 30');
    for(const d of [1,-1]){
      c.scale(d,1);
      stroke(c,wake,'#5ee4ea80',9); stroke(c,wake,'#dcfffdcc',2);
      stroke(c,hull,ink,5);stroke(c,hull,gold,2);
      c.beginPath();
      for(let i=0;i<18;i++){
        const u=(i*.17+t*2)%1;
        const px=-27-16*u+Math.sin(i*2.6)*15,py=u*148;
        c.moveTo(px,py);c.lineTo(px-1,py-10*(1-u));
      }
      c.lineWidth=2.5;c.strokeStyle='#dbfffbce';c.stroke();
    }
    c.restore();
    const ring=hoop(lx,ly,69,1-t/warning);
    stroke(c,ring,ink,9);stroke(c,ring,gold,5);
    label(clamp(lx,135,765),ly-100,leader.invulnerable?'领梭出水':'圈住或击落领梭',gold);
  }
  if(!claimedAt && wakes.some(l=>!l.dead)){
    const outer=450+side*248;
    for(const d of [-1,1]){
      const px=outer+d*60,py=815;
      const pole=pathFrom([[px,py-31],[px,py+59]],false);
      stroke(c,pole,ink,7);stroke(c,pole,gold,3);
      const flag=pathFrom([[px,py-29],[px+d*49,py-8+5*Math.cos(8*t)],[px,py+8]]);
      c.fillStyle='#125348'; c.fill(flag);stroke(c,flag,jade,2.6);
    }
    for(let j=0;j<3;j++)arrow(outer,844+j*31-(t*62)%31,-Math.PI/2,jade);
    label(outer,754,'青旗绕行',jade);
  }
  if(!open){
    // 拦河木是领梭控制的闸门，和救舟时能用笔划断的紫缆区分开。
    const gate=pathFrom([[x-half+14,y],[x+half-14,y]],false);
    stroke(c,gate,ink,16);stroke(c,gate,'#864922',10);
    c.save();c.setLineDash([16,15]);stroke(c,gate,gold,8);c.restore();
    if(t>=warning)label(x,y-72,'近道已封',silk);
  }else{
    const p=w.player;
    const reward={p:p.power<8?'火力':'积分',missile:p.missile<4?'追踪弹':'积分',bomb:p.bombs<7?'泼墨':''}[run.prize];
    if(claimedAt)c.globalAlpha=clamp(1-age,0,1);
    c.save();c.translate(x,y);c.scale(half,depth);
    const bank=c.createRadialGradient(0,0,.2,0,0,1);
    bank.addColorStop(0,'#ffc048aa');bank.addColorStop(1,'#ffc04800');
    c.fillStyle=bank;c.fillRect(-1,-1,2,2);c.restore();
    if(!claimedAt){
      const left=half*(1-t/run.duration);
      stroke(c,pathFrom([[x-half,y+depth],[x+half,y+depth]],false),ink,7);
      stroke(c,pathFrom([[x-left,y+depth],[x+left,y+depth]],false),gold,4);
    }
    for(let j=0;j<3;j++){
      const py=y+depth-((t*95+j*44)%(depth*2-16));
      const chevron=pathFrom([[x-39,py],[x,py-15],[x+39,py]],false);
      stroke(c,chevron,ink,8);stroke(c,chevron,gold,4);
    }
    label(x,y-105,claimedAt?'抢道成功':reward?'穿门拿'+reward:'穿门冲刺',claimedAt?jade:gold);
  }
  // 镜头震动和运笔慢放期间，仍能看见穿过题签的弹体与自身机心。
  c.globalAlpha=1;c.globalCompositeOperation='destination-out';
  c.fillStyle=ink;c.beginPath();
  c.ellipse(w.player.x,w.player.y,40,49,0,0,TAU);
  for(const b of w.bullets.list)if(!b.dead){
    c.moveTo(b.x+b.size+7,b.y);c.arc(b.x,b.y,b.size+7,0,TAU);
  }
  c.fill();
}

export function drawPaperKite(c: Ctx, x: number, y: number, angle: number, u: number) {
  c.save(); c.translate(x, y); c.rotate(angle + Math.PI/2);
  for(const d of [-1,1]) {
    const span=d*(21+5*Math.sin(u*TAU*2));
    const wing=pathFrom([[0,-19],[span,10],[d*7,5],[d*5,14],[0,8]]);
    c.fillStyle=gold; c.fill(wing); stroke(c,wing,ink,2.4);
    stroke(c,pathFrom([[0,-14],[d*7,5]],false),silk,3);
  }
  c.restore();
}

// 上游的浮子跟飞机横向移动，收网时网口、鱼群和判定共用一条水线。
function drawHaul(c: Ctx, boat: Enemy, w: World, label: Marker, arrow: Arrow) {
  const {side,endX,prize,lineY:y,sweep,timeLeft,caught}: Haul = boat.data.net;
  const post = w.r.post, zoom = post.zoom + post.inkMode * .028;
  c.translate(450,600); c.scale(zoom,zoom); c.translate(-450-post.shake[0],-600-post.shake[1]);
  const reward = (caught ? '收网 ×'+caught+' · ' : '捞到')+(prize==='missile'?'追踪弹':'泼墨');
  if(timeLeft===0){
    label(450,558,sweep ? reward : '索头滑脱',sweep ? gold : '#ffaf8b');
    return;
  }
  const bow = boat.x - side*MOORING.bow;
  const u = Math.min(1,sweep*5);
  const left = lerp(bow,450+side*415,u), right = lerp(w.player.x,450-side*415,u);
  const span = Math.abs(right-left);
  // 索下的菱形网眼逐格展开，不盖住战机。
  c.save();
  const low = Math.min(left,right), bend = Math.min(19,span*.08) * (sweep ? 0 : 1);
  // 水下网眼朝上游收窄，随河流起伏。下缘始终缝在船头的缆绳上。
  c.beginPath(); c.moveTo(low,y);
  c.quadraticCurveTo(low+span*.5,y+bend,low+span,y);
  c.lineTo(low+span*.92,y-68);
  c.quadraticCurveTo(low+span*.5,y-105+9*Math.sin(5*w.real),low+span*.08,y-68);
  c.closePath(); c.clip();
  const wash = c.createLinearGradient(0,y-86,0,y);
  wash.addColorStop(0,'#81ffdc00'); wash.addColorStop(1,'#267f89a8');
  c.fillStyle=wash; c.fillRect(0,y-96,900,110);
  const net = new Path2D();
  for(let x=-90;x<1000;x+=51) {
    const drape=10*Math.sin(x*.018+w.real*3);
    net.moveTo(x-87+drape,y-97); net.lineTo(x,y+10); net.lineTo(x+87+drape,y-97);
  }
  stroke(c,net,'#12516499',4); stroke(c,net,'#e9ffe699',1.8);
  c.restore();
  rope(c,left,y,right,y,sweep ? jade : gold,bend);
  if(sweep) {
    for(let i=0;i<12;i++) {
      const x=42+i*74, dy=16*Math.sin(i*2+w.t*16);
      brushStroke(c,[[x-30,y+dy],[x,y-9+dy],[x+19,y+dy]],4,.85,silk);
    }
    label(450,558,reward,gold);
    return;
  }
  const bob = 4*Math.sin(w.real*5);
  rope(c,bow,boat.y,bow,y,gold,0);
  const end = Math.max(60,Math.min(840,right));
  if (Math.abs(w.player.y-y)>66) {
    const stop = w.player.y-Math.sign(w.player.y-y)*49;
    rope(c,right,y,w.player.x,stop,jade,0);
  }
  c.save(); c.translate(right,y); lotus(c,w.real,gold); c.restore();
  const beacon = hoop(endX,y,FLOAT_RADIUS);
  c.fillStyle='#153332c9'; c.fill(beacon); stroke(c,beacon,ink,10);
  stroke(c,hoop(endX,y,FLOAT_RADIUS,timeLeft),timeLeft<.28?'#ff926d':gold,6);
  c.save(); c.translate(endX,y+bob); c.scale(1.4,1.4); lotus(c,w.real,jade); c.restore();
  for(let i=0;i<3;i++) {
    const x=lerp(end,endX,((w.real*.86+i/3)%1));
    if(Math.abs(x-endX)>55 && Math.abs(x-end)>28) arrow(x,y,side===1?Math.PI:0,gold);
  }
  label(endX,y-102,(side<0?'向右':'向左')+'拉网 · '+(prize==='missile'?'追踪弹':'泼墨'),gold);
}

export function drawRiverFleet(c: Ctx, e: Enemy, w: World, marker: Marker, arrow: Arrow) {
  const {cue,remaining} = e.data;
  const label: Marker = (x,y,message,color) => {
    const urgent = remaining>0 && remaining<=3 && (cue!=='ferry' || x===FERRY.x);
    // 让开贴近提示的玩家，保留脚下的光圈或可切断的绳索。
    const near = Math.abs(w.player.x-x)<156 && Math.abs(w.player.y-y)<80;
    marker(x,near ? y-112 : y,urgent ? message+' · '+Math.ceil(remaining) : message,urgent ? gold : color);
  };
  c.save();
  if (cue === 'rope') {
    drawBearer(c,e.data.boat,w);
    moored(c,e,w,label,arrow);
  }
  if (cue === 'ferry') ferry(c,e,w,label,arrow);
  if (cue === 'riverSeal') seal(c,e,w,label,arrow);
  if (cue === 'pursuit') pursuit(c,e,w,label,arrow);
  if (cue === 'castOff') castOff(c,e,w);
  if (cue === 'lanternRun') lanternRun(c,e.data.run,w,label,arrow);
  if (cue === 'shoalRun') shoal(c,e.data.race,w,label,arrow);
  if (cue === 'fork') drawPassage(c,e.data.passage,w,label);
  if (cue === 'riverEscort') drawCrossing(c,e.data.crossing,w,label,drawPaperKite);
  if (cue === 'bounty') drawBounty(c,e,w);
  if (cue === 'haul') drawHaul(c,e,w,label,arrow);
  c.restore();
}
