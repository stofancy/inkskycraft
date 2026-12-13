// P4 B 批：数字键主动技能。持续时间与冷却使用真实战斗秒，菜单暂停不推进。
import { HeavyCannon, CANNON_NAMES } from './heavy-cannon';
import { publicURL } from '../core/assets';
import { angleDiff, clamp, segDist2 } from '../core/math';
import { CURVES } from '../ui/motion';
import { PK } from '../gl/particles';
import { RS } from '../gl/ribbons';
import { PLAY_W, PLAY_H, type SkillSlot, type WeaponColor } from '../types';
import { Player } from './player';
import type { Enemy } from './enemy';
import type { Bullet } from './bullets';
import type { World } from './world';
import { auraLine, auraRing } from './aura';
export const SKILL_IDS=['chaifa','tishen','zhongpao','shenying','bilei'] as const;
export type SkillId=typeof SKILL_IDS[number];
export const SKILL_RULES={
 chaifa:{name:'炽翼',key:'1',cooldown:20,duration:5},
 tishen:{name:'替身',key:'2',cooldown:16,duration:6},
 zhongpao:{name:'重炮',key:'3',cooldown:18,duration:0},
 shenying:{name:'蜃影',key:'4',cooldown:22,duration:8},
 bilei:{name:'雷池',key:'5',cooldown:14,duration:3},
} as const;
export function filterSkills(value:unknown):SkillId[]{return Array.isArray(value)?[...new Set(value.filter((id):id is SkillId=>SKILL_IDS.includes(id)))]:[];}
interface Decoy {x:number;y:number;vx:number;hits:number;left:number;expires:number;age:number;fromX:number;fromY:number;openX:number;openY:number;rushing:boolean;dx:number;dy:number}
interface ReturnShot {x:number;y:number;vx:number;vy:number;target:Enemy|null;damage:number;homing:boolean}
interface Unlock {id:SkillId;x:number;y:number;age:number}
export class Skills {
 readonly arrivalTimes:Partial<Record<SkillId,number>>={};
 readonly unlocked=new Set<SkillId>(['chaifa']);
 readonly cooldowns:Record<SkillId,number>={chaifa:0,tishen:0,zhongpao:18,shenying:0,bilei:0};
 readonly stats={uses:{chaifa:0,tishen:0,zhongpao:0,shenying:0,bilei:0},decoyHits:0,reflected:0,perfect:0,damage:0};
 boostLeft=0;mirrorLeft=0;shieldLeft=0;mirrorFlash=0;
 cannonCharges=1;
 readonly cannonMaxCharges=3;
 readonly cannon:HeavyCannon;
 decoys:Decoy[]=[];returns:ReturnShot[]=[];
 readonly echo:Player;
 unlocks:Unlock[]=[];
 private flashes:{x:number;y:number;left:number}[]=[];
 private arcs:{pts:number[];left:number}[]=[];
 private heatClock=0;private mirrorAim=0;
 private mirrorAge=0;private pearls=0;
 private valveLeft=0;private rodAfter=0;
 private readiness=new Map<SkillId,boolean>();
 private readonly slotsCache: SkillSlot[] = SKILL_IDS.map(id => ({
  id, name: SKILL_RULES[id].name, key: SKILL_RULES[id].key, icon: publicURL(`art/icons/skills/${id}.png`),
  cooldown: 0, cooldownMax: SKILL_RULES[id].cooldown, ready: false, visible: false, active: 0,
 }));
 get mirrorPosition(){const p=this.w.player;let x=PLAY_W-p.x;if(Math.abs(x-p.x)<240)x=p.x<=PLAY_W/2?p.x+240:p.x-240;return{x:clamp(x,26,874),y:p.y};}
 constructor(readonly w:World){this.echo=new Player(w,true);this.cannon=new HeavyCannon(w);}
 get boosted(){return this.boostLeft>0;}
 // 冷却存弹沿用一级伤害与 Boss 额度，暂定。
 readonly cannonLevel=1 as const;
 get shieldRadius(){return 110;}
 resetRun():void{for(const id of SKILL_IDS)delete this.arrivalTimes[id];this.unlocked.clear();this.unlocked.add('chaifa');this.cannonCharges=1;for(const id of SKILL_IDS){this.cooldowns[id]=0;this.stats.uses[id]=0;}this.cooldowns.zhongpao=SKILL_RULES.zhongpao.cooldown;this.stats.decoyHits=this.stats.reflected=this.stats.perfect=this.stats.damage=0;this.clearEffects();}
 clearEffects():void{this.boostLeft=this.mirrorLeft=this.shieldLeft=this.mirrorFlash=0;this.decoys=[];this.cannon.clear();this.returns=[];this.arcs=[];this.flashes=[];this.unlocks=[];this.echo.reset(false);this.heatClock=this.mirrorAim=0;this.pearls=this.mirrorAge=this.valveLeft=this.rodAfter=0;this.readiness.clear();}
 setUnlocked(ids:unknown):void{this.unlocked.clear();for(const id of filterSkills(ids))this.unlocked.add(id);}
 unlock(id:SkillId,x=this.w.player.x,y=this.w.player.y):void{
  if(this.unlocked.has(id))return;
  this.unlocked.add(id);this.unlocks.push({id,x,y,age:0});
  this.w.audio.sfx('skill_unlock');
 }
 freezeTime(dt:number):void {for(const d of this.decoys)d.expires+=dt;}
 beginFrame(dt:number,readInput=true):void{
  for(const id of SKILL_IDS)if(id!=='zhongpao')this.cooldowns[id]=this.cooldowns[id]<=dt+1e-9?0:this.cooldowns[id]-dt;
  if(this.unlocked.has('zhongpao')&&this.cannonCharges<this.cannonMaxCharges){
   const interval=SKILL_RULES.zhongpao.cooldown;
   this.cooldowns.zhongpao-=dt;
   while(this.cooldowns.zhongpao<=1e-9&&this.cannonCharges<this.cannonMaxCharges){this.cannonCharges++;this.cooldowns.zhongpao+=interval;}
   if(this.cannonCharges===this.cannonMaxCharges)this.cooldowns.zhongpao=0;
  }
  const hot=this.boostLeft>0;this.boostLeft=this.boostLeft<=dt+1e-9?0:this.boostLeft-dt;
  if(hot&&!this.boostLeft){this.valveLeft=.3;const p=this.w.player;this.w.audio.sfx('hit_armor');for(let i=0;i<24;i++)this.w.fx.emitHigh({x:p.x,y:p.y+25,vx:(Math.random()-.5)*180,vy:60+Math.random()*100,life:.55,size:10,sizeEnd:35,r:.9,g:.95,b:1,a:.8,kind:PK.Smoke});}
  const mirrored=this.mirrorLeft>0,rod=this.shieldLeft>0;
  this.mirrorLeft=this.mirrorLeft<=dt+1e-9?0:this.mirrorLeft-dt;this.shieldLeft=this.shieldLeft<=dt+1e-9?0:this.shieldLeft-dt;this.mirrorFlash=Math.max(0,this.mirrorFlash-dt);
  if(mirrored&&!this.mirrorLeft)this.endMirror();if(rod&&!this.shieldLeft)this.rodAfter=.3;
  this.valveLeft=Math.max(0,this.valveLeft-dt);this.rodAfter=Math.max(0,this.rodAfter-dt);
  if(readInput&&this.w.player.alive&&this.w.player.entering<=0)for(const id of SKILL_IDS){const act=`skill${SKILL_RULES[id].key}` as 'skill1';if(this.w.input.buffered(act)&&this.use(id))this.w.input.consume(act);}
  for(const slot of this.slots()){if(this.w.player.alive&&this.w.player.entering<=0&&slot.visible&&slot.ready&&!this.readiness.get(slot.id as SkillId)&&(slot.id==='zhongpao'||slot.id==='shenying'||slot.id==='bilei'))this.w.audio.sfx('skill_unlock',{vol:.45});this.readiness.set(slot.id as SkillId,slot.ready);}
 }
 use(id:SkillId):boolean{
  const p=this.w.player,w=this.w,rules=SKILL_RULES[id];
  if(w.bossCombat.inputLocked||!p.alive||p.entering>0||!this.unlocked.has(id)||this.unlocks.some(u=>u.id===id&&u.age<1)||(id!=='zhongpao'&&this.cooldowns[id]>0))return false;
  if(id==='zhongpao'&&(this.cannonCharges<=0||this.cannon.active))return false;
  if(id!=='zhongpao')this.cooldowns[id]=rules.cooldown*w.skillCooldownScale;this.stats.uses[id]++;
  if(id==='chaifa')this.boostLeft=rules.duration;
  if(id==='tishen')this.decoys=[[-95,-20],[95,-20],[0,-120]].map(([dx,dy],i)=>({x:p.x,y:p.y,vx:i,hits:0,left:rules.duration,expires:w.real+rules.duration,age:0,fromX:p.x,fromY:p.y,openX:clamp(p.x+dx,26,874),openY:Math.max(30,p.y+dy),rushing:false,dx,dy}));
  if(id==='shenying'){this.mirrorLeft=rules.duration;this.mirrorAge=0;this.pearls=0;this.echo.syncEcho(p,true);this.echo.x=p.x;w.fx.shockwave(p.x,p.y,100,3,.3);}
  if(id==='bilei')this.shieldLeft=rules.duration;
  if(id==='zhongpao'){
   this.cannon.start(p.weapon,this.cannonLevel);this.cannonCharges--;
   if(this.cooldowns.zhongpao===0)this.cooldowns.zhongpao=rules.cooldown;
  }else w.audio.sfx(id==='bilei'?'thunder':'powerup');
  w.ui.popup(p.x,p.y-65,id==='zhongpao'?CANNON_NAMES[p.weapon]:rules.name,'info',`skill:${id}`);return true;
 }
 /** 瞄准与追踪共用：替身优先；蜃影交替接走半数瞄准。 */
 aimTarget(x:number,y:number,tracking=false):{x:number;y:number}{
  const available=this.decoys.filter(d=>d.left>0&&d.hits<14);
  if(available.length)return available.reduce((a,b)=>Math.hypot(a.x-x,a.y-y)<Math.hypot(b.x-x,b.y-y)?a:b);
  if(this.mirrorLeft>0&&!tracking&&this.mirrorAim++%2===0)return this.echo;
  return this.w.player;
 }
 update(realDt:number,dt:number):void{
  const w=this.w,p=w.player;
  if(!p.alive){this.clearEffects();return;}
  if(this.boosted){this.heatClock+=realDt;if(this.heatClock>=.08){this.heatClock%=.08;w.fx.shockwave(p.x,p.y,Math.max(p.sprite.w,p.sprite.h),1.6,.16);}for(const side of [-1,1])w.fx.emitHigh({x:p.x+side*13,y:p.y+45,vy:180,life:.18,size:7,sizeEnd:0,r:2.5,g:2.3,b:1.9,a:.8,kind:PK.Ember});}
  this.updateDecoys(realDt);
  if(this.mirrorLeft>0){this.mirrorAge+=realDt;this.echo.syncEcho(p);const pos=this.mirrorPosition,k=CURVES.cubic(clamp(this.mirrorAge/.3,0,1));this.echo.x=p.x+(pos.x-p.x)*k;this.echo.y=p.y;this.echo.updateEcho(dt);}
  this.cannon.update(dt>0?realDt:0);
  let rw = 0;
  for (let i = 0; i < this.returns.length; i++) {
   const shot = this.returns[i];
   const x = shot.x, y = shot.y;
   if (shot.homing) {
    if (!shot.target || !w.targetable(shot.target)) shot.target = this.nearest(shot.x, shot.y, null);
    if (!shot.target) continue;
    const angle = Math.atan2(shot.target.y - shot.y, shot.target.x - shot.x), speed = Math.hypot(shot.vx, shot.vy);
    shot.vx = Math.cos(angle) * speed; shot.vy = Math.sin(angle) * speed;
   }
   shot.x += shot.vx * dt; shot.y += shot.vy * dt;
   const e = w.shotHit(shot.x, shot.y, 5, x, y);
   if (e) { this.deal(e, shot.damage); continue; }
   if (shot.x > -80 && shot.x < 980 && shot.y > -80 && shot.y < 1280) this.returns[rw++] = shot;
  }
  this.returns.length = rw;
  let aw = 0;
  for (let i = 0; i < this.arcs.length; i++) { const a = this.arcs[i]; if ((a.left -= realDt) > 0) this.arcs[aw++] = a; }
  this.arcs.length = aw;
  let fw = 0;
  for (let i = 0; i < this.flashes.length; i++) { const f = this.flashes[i]; if ((f.left -= realDt) > 0) this.flashes[fw++] = f; }
  this.flashes.length = fw;

 }
 updateUnlocks(realDt:number):void {const w=this.w,p=w.player;
  let uw = 0;
  for (let i = 0; i < this.unlocks.length; i++) {
   const u = this.unlocks[i], old = u.age; u.age += realDt;
   if (old < 1 && u.age >= 1) { this.arrivalTimes[u.id] = w.presentationTime; w.ui.popup(p.x, p.y - 60, `${SKILL_RULES[u.id].name} 已解锁`, 'info', `skill:unlock:${u.id}`); }
   if (u.age < 1.8) this.unlocks[uw++] = u;
  }
  this.unlocks.length = uw;
 }
 private updateDecoys(dt:number):void {
  const w=this.w;
  let dw = 0;
  for (let i = 0; i < this.decoys.length; i++) {
   const d = this.decoys[i];
   const oldX=d.x,oldY=d.y;d.age+=dt;d.left=Math.max(0,d.expires-w.real);if(d.left<=1e-9||d.hits>=14)d.rushing=true;
   if(d.age<.25){const k=CURVES.cubic(d.age/.25);d.x=d.fromX+(d.openX-d.fromX)*k;d.y=d.fromY+(d.openY-d.fromY)*k;this.decoys[dw++]=d;continue;}
   if(d.rushing){
    const target=this.nearest(d.x,d.y,null);
    if(target){const dx=target.x-d.x,dy=target.y-d.y,dist=Math.hypot(dx,dy),k=Math.min(1,1200*dt/Math.max(.001,dist));d.x+=dx*k;d.y+=dy*k;
     if(w.hitSegment(target,oldX,oldY,d.x,d.y,24)||dist<=target.radius+24){this.explodeDecoy(d);d.left=-1;}}
    else{this.explodeDecoy(d);d.left=-1;}
    if (d.left >= 0) this.decoys[dw++] = d;
    continue;
   }
   const p=w.player,b=this.pickBullet(d);let tx=clamp(p.x+d.dx,26,874),ty=Math.max(30,p.y+d.dy),speed=700;
   if(b){tx=b.x;ty=b.y;speed=1500;}
   const dx=tx-d.x,dy=ty-d.y,dist=Math.hypot(dx,dy);if(dist>1e-6){const k=Math.min(1,speed*dt/dist);d.x+=dx*k;d.y+=dy*k;}
   if (d.left >= 0) this.decoys[dw++] = d;
  }
  this.decoys.length = dw;
 }
 /** 各管一个方向：左右扇区各占一侧，前方扇区朝上；挑离主角最近的普通敌弹。 */
 private pickBullet(d:Decoy):Bullet|null{
  const p=this.w.player,center=[Math.PI,0,-Math.PI/2];let best:Bullet|null=null,bd=220*220;
  for(const b of this.w.bullets.list){
   if(b.dead||b.hard||b.age<b.delay)continue;
   const dx=b.x-p.x,dy=b.y-p.y,dist=dx*dx+dy*dy;if(dist>=bd)continue;
   const a=Math.atan2(dy,dx);let own=0,bestDiff=9;for(let i=0;i<3;i++){const diff=Math.abs(angleDiff(a,center[i]));if(diff<bestDiff){bestDiff=diff;own=i;}}
   if(own!==d.vx)continue;best=b;bd=dist;
  }
  return best;
 }
 private explodeDecoy(d:Decoy):void {const w=this.w;w.fx.explosion(d.x,d.y,'m','fire');w.fx.shockwave(d.x,d.y,120,4,.3);w.audio.sfx('explode_m');for(let i=0;i<20;i++)w.fx.emit({x:d.x,y:d.y,vx:(Math.random()-.5)*240,vy:(Math.random()-.5)*240,life:.6,size:5,sizeEnd:0,r:.8,g:.65,b:.35,kind:PK.Shard});for(const e of w.enemies)if(w.targetable(e,true)&&Math.hypot(e.x-d.x,e.y-d.y)<=120+e.radius)this.deal(e,220);}
 private endMirror():void {const w=this.w,e=this.echo;for(let i=0;i<20;i++)w.fx.emitHigh({x:e.x,y:e.y,vx:(Math.random()-.5)*180,vy:(Math.random()-.5)*130,life:.65,size:15,sizeEnd:48,r:.55,g:.75,b:.85,a:.65,kind:PK.Smoke});
  for(let i=0;i<this.pearls;i++){const a=i*Math.PI*2/Math.max(1,this.pearls),target=this.nearest(e.x,e.y,null);if(target)this.returns.push({x:e.x+Math.cos(a)*72,y:e.y+Math.sin(a)*72,vx:Math.cos(a)*700,vy:Math.sin(a)*700,homing:true,target,damage:45});}this.pearls=0;
 }
 private nearest(x:number,y:number,seen:ReadonlySet<number>|null):Enemy|null{
  let best: Enemy | null = null, bd2 = Infinity;
  for (let i = 0; i < this.w.enemies.length; i++) {
   const e = this.w.enemies[i];
   if (seen?.has(e.id) || e.x < 0 || e.x > PLAY_W || e.y < 0 || e.y > PLAY_H || !this.w.targetable(e)) continue;
   const dx = e.x - x, dy = e.y - y, d2 = dx * dx + dy * dy;
   if (d2 < bd2) { bd2 = d2; best = e; }
  }
  return best;
 }
 private deal(e:Enemy,amount:number):void{const before=e.hp;this.w.damage(e,amount,e.x,e.y,true,'neutral');this.stats.damage+=Math.max(0,before-e.hp);}
 /** 子弹移动后、玩家碰撞前做扫掠拦截，高速弹也会命中替身与盾。 */
 intercept():void{
  const w=this.w,p=w.player;
  const hasShield = this.shieldLeft > 0, hasDecoys = this.decoys.length > 0, hasMirror = this.mirrorLeft > 0;
  if (!hasShield && !hasDecoys && !hasMirror) return;
  const bodyR = p.sprite.w * .22;
  for (let bi = 0; bi < w.bullets.list.length; bi++) {
   const b = w.bullets.list[bi];
   if (b.dead || b.hard || b.age < b.delay) continue;
   const ax = b.prevX, ay = b.prevY, bx = b.x, by = b.y;
   if (hasShield) {
    const sr = this.shieldRadius + b.radius, sr2 = sr * sr;
    if (segDist2(p.x, p.y, ax, ay, bx, by) <= sr2) {
     const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) * 0.25));
     let hx = bx, hy = by;
     for (let i = 0; i <= steps; i++) {
      const x = ax + (bx - ax) * i / steps, y = ay + (by - ay) * i / steps;
      const dx = x - p.x, dy = y - p.y;
      if (dx * dx + dy * dy <= sr2) { hx = x; hy = y; break; }
     }
     b.dead = true; this.stats.reflected++;
     let bestE: Enemy | null = null, bestD2 = 300 * 300;
     for (let ei = 0; ei < w.enemies.length; ei++) {
      const e = w.enemies[ei];
      if (!w.targetable(e)) continue;
      const dx = e.x - hx, dy = e.y - hy, d2 = dx * dx + dy * dy;
      if (d2 <= bestD2) { bestD2 = d2; bestE = e; }
     }
     if (bestE) { this.arcs.push({ pts: [hx, hy, (hx + bestE.x) / 2 + 14, (hy + bestE.y) / 2 - 10, bestE.x, bestE.y], left: .16 }); this.deal(bestE, 15); w.fx.hit(bestE.x, bestE.y, [.6, 1.2, 1.8], 3); }
     this.flashes.push({ x: hx, y: hy, left: .14 }); w.fx.burst(hx, hy, 8, 110, [.8, 1.1, 1.9], .2);
     continue;
    }
   }
   const br2 = (bodyR + b.radius) ** 2;
   for (let di = 0; di < this.decoys.length; di++) {
    const d = this.decoys[di];
    if (d.hits < 14 && segDist2(d.x, d.y, ax, ay, bx, by) < br2) {
     b.dead = true; d.hits++; this.stats.decoyHits++; w.fx.burst(b.x, b.y, 5, 70, [1.5, .6, .12], .15);
     if (d.hits === 14) d.rushing = true;
     break;
    }
   }
   if (!b.dead && hasMirror && segDist2(this.echo.x, this.echo.y, ax, ay, bx, by) < br2) {
    b.dead = true; this.mirrorFlash = .12; this.pearls = Math.min(20, this.pearls + 1); w.fx.shockwave(this.echo.x, this.echo.y, 75, 1.5, .25);
   }
  }
 }
 slots(): SkillSlot[] {
  const out = this.slotsCache;
  const cdScale = this.w.skillCooldownScale;
  for (let i = 0; i < SKILL_IDS.length; i++) {
   const id = SKILL_IDS[i], slot = out[i];
   let pendingUnlock = false, unlocking = false;
   for (let j = 0; j < this.unlocks.length; j++) {
    const u = this.unlocks[j];
    if (u.id === id) { if (u.age < 1) pendingUnlock = true; else unlocking = true; }
   }
   slot.name = id === 'zhongpao' ? CANNON_NAMES[this.cannon.color ?? this.w.player.weapon] : SKILL_RULES[id].name;
   slot.cooldown = this.cooldowns[id];
   slot.cooldownMax = SKILL_RULES[id].cooldown * (id === 'zhongpao' ? 1 : cdScale);
   slot.ready = id === 'zhongpao' ? this.cannonCharges > 0 && !this.cannon.active : this.cooldowns[id] === 0;
   slot.visible = this.unlocked.has(id) && !pendingUnlock;
   slot.active = id === 'chaifa' ? this.boostLeft : id === 'shenying' ? this.mirrorLeft : id === 'bilei' ? this.shieldLeft : 0;
   slot.value = id === 'zhongpao' ? `${this.cannonCharges}/${this.cannonMaxCharges} 发` : undefined;
   slot.fill = id === 'zhongpao' ? 1 - this.cooldowns.zhongpao / SKILL_RULES.zhongpao.cooldown : undefined;
   slot.unlocking = unlocking;
  }
  return out;
 }
 draw():void{
  const w=this.w,p=w.player,r=w.r;
  for(const d of this.decoys){const k=clamp(d.age/.25,0,1),sx=.7*Math.max(.06,Math.abs(Math.cos((1-k)*Math.PI*2))),rot=Math.sin(w.real*2+d.vx)*.12;
   r.air.add('paper_decoy',{x:d.x,y:d.y,frame:d.hits,sx,sy:.7,alpha:1,rot,glow:.1});

  }
  if(this.mirrorLeft>0){this.echo.draw(r,w.real);const e=this.echo,shimmer=Math.sin(w.real*9)*3;auraRing(r.ribbonTop,e.x,e.y,54+shimmer,68,[.65,1,1.2],.75,0,2.5);if(this.mirrorAge<.3)r.ribbonMid.line(p.x,p.y,e.x,e.y,26,RS.InkHalo,.55,.85,1,.5);
   for(let i=0;i<this.pearls;i++){const a=w.real*2+i*Math.PI*2/Math.max(1,this.pearls);r.bullets.add(e.x+Math.cos(a)*72,e.y+Math.sin(a)*72,0,5,0,1.1,1.4,1.8,1,.6,.25);}
   if(this.mirrorFlash>0)auraRing(r.ribbonTop,e.x,e.y,90*(1-this.mirrorFlash/.12)+20,70,[.6,1.2,1.5],this.mirrorFlash/.12);
  }
  this.cannon.draw();
  for(const s of this.returns){r.bullets.add(s.x,s.y,Math.atan2(s.vy,s.vx),7,1,.45,.9,1.8,w.real,1,.2);r.ribbonMid.line(s.x-s.vx*.025,s.y-s.vy*.025,s.x,s.y,2,s.homing?RS.Trail:RS.Lightning,.6,1.1,1.9,.9);}
  for(const a of this.arcs)auraLine(r.ribbonMid,a.pts,3,[.6,1.1,1.8],a.left/.16,RS.Lightning);
  for(const f of this.flashes){const k=f.left/.14;r.bullets.add(f.x,f.y,0,10+14*(1-k),0,1.8,1.6,2.6,1,1,.6);auraRing(r.ribbonTop,f.x,f.y,6+16*(1-k),6+16*(1-k),[1.3,1,2.2],k,0,1.5);}
  if(this.shieldLeft>0){const k=Math.min(1,(SKILL_RULES.bilei.duration-this.shieldLeft)/.15),fade=Math.min(1,this.shieldLeft/.5);
   r.leichi.set(p.x,p.y,this.shieldRadius,k,fade,w.real,this.flashes.slice(-8).map(f=>({x:f.x,y:f.y,age:.14-f.left})));
  }
  if(this.boosted){for(const side of [-1,1]){const pts:number[]=[];for(let i=0;i<=8;i++)pts.push(p.x+side*(38+Math.sin(w.real*25+i)*5),p.y-45+i*15);auraLine(r.ribbonTop,pts,2,[2,.45,.08],.65);}r.ribbonMid.line(p.x,p.y+35,p.x,p.y+130,17,RS.FireShot,2.4,.65,.12,.85);}
  if(this.valveLeft>0)for(const side of [-1,1])r.ribbonTop.line(p.x+side*22*this.valveLeft/.3,p.y+14,p.x+side*4,p.y+14,5,RS.Brush,.45,.3,.12,.9);
  for(const u of this.unlocks){const t=CURVES.cubic(clamp((u.age-.25)/.75,0,1)),x=u.x+(p.x-u.x)*t,y=u.y+(p.y-u.y)*t-Math.sin(t*Math.PI)*100;r.items.add(`skill_part_${u.id}`,{x,y,sx:1.2-t*.5,sy:1.2-t*.5,alpha:1-clamp((u.age-1)/.3,0,1),glow:1.5});auraRing(r.ribbonTop,x,y,30,30,[1.5,1.1,.35],Math.max(0,1-u.age/1.3),u.age*3,2);}
 }
}
