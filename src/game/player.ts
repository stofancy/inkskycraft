// 玩家「朱雀」：移动、倾斜、三色主武器、追踪墨矢、泼墨炸弹、死亡与重生。
import { angleDiff, approach, clamp, deg } from '../core/math';
import { PK } from '../gl/particles';
import { RS } from '../gl/ribbons';
import { makeBolt, type Bolt } from './bolt';
import type { Renderer } from '../gl/renderer';
import type { SpriteInfo } from '../gl/atlas';
import { PLAY_H, PLAY_W, type WeaponColor } from '../types';
import type { Enemy } from './enemy';
import type { World } from './world';
import { MAX_POWER } from './items';

interface Shot {
  x: number; y: number; vx: number; vy: number;
  color: WeaponColor; visual?: boolean;
  missile?: boolean;
  dmg: number;
  age: number; dead: boolean;
  target: Enemy | null;
  pierce?:number; hits?:Set<number>;
}

/** 放电几何与其端点共存；重选目标不会改变缓存链条的拓扑。 */
interface ThunderBolt extends Bolt { from: Enemy | null; to: Enemy | null }

// 主炮四档；机身装甲沿用原有的外观等级。
const WEAPON_LEVEL = [1, 3, 6, 8];
const RED_COUNT = [3, 5, 7, 9];
const RED_SPREAD = [6, 12.6, 25, 37];
const BLUE_HALF_WIDTH = [9, 12, 16, 20];
const BLUE_DPS = [24, 28, 32, 36];
const THUNDER_N = [1, 2, 3, 4];
const THUNDER_DPS = [20, 23, 26, 30];
const WEAPON_CYCLE: readonly WeaponColor[] = ['red', 'blue', 'purple'];
const WEAPON_LABEL: Record<WeaponColor, string> = { red: '朱', blue: '青', purple: '紫' };
let boltPtsScratch = new Float32Array(128);
let boltWScratch = new Float32Array(64);
function scaleW(src: number[], k: number): Float32Array {
  const n = src.length;
  if (boltWScratch.length < n) boltWScratch = new Float32Array(n);
  for (let i = 0; i < n; i++) boltWScratch[i] = src[i] * k;
  return boltWScratch;
}
function movePts(src: number[], sx: number, sy: number, ex: number, ey: number, u?: number): Float32Array {
  const len = src.length, n = len >> 1;
  if (boltPtsScratch.length < len) boltPtsScratch = new Float32Array(len);
  if (u !== undefined) {
    const ox = sx + (ex - sx) * u, oy = sy + (ey - sy) * u;
    for (let i = 0; i < len; i += 2) { boltPtsScratch[i] = src[i] + ox; boltPtsScratch[i + 1] = src[i + 1] + oy; }
  } else {
    const inv = 1 / Math.max(1, n - 1);
    for (let i = 0; i < n; i++) {
      const f = i * inv;
      boltPtsScratch[i * 2] = src[i * 2] + sx + (ex - sx) * f;
      boltPtsScratch[i * 2 + 1] = src[i * 2 + 1] + sy + (ey - sy) * f;
    }
  }
  return boltPtsScratch;
}

export class Player {
  x = PLAY_W / 2;
  y = PLAY_H - 150;
  alive = true;
  /** 重生入场中（不可操作）。 */
  entering = 0;
  invuln = 0;
  respawnT = 0;
  lives = 3;
  /** 当前命的羽甲格数，掉光才掉命。 */
  armor = 3;
  /** 最近一次受击的时间戳（real 时钟），用于机身闪白。 */
  hurtAt = -9;
  /** 累计受击次数，界面据此触发边缘淡红闪。 */
  hurtSeq = 0;
  bombs = 3;
  /** 新游戏的初始残机 / 炸弹（由难度决定）。 */
  startLives = 3;
  startBombs = 3;
  private powerLevel = 1;
  get power(): number { return this.powerLevel; }
  private get weaponLevel(): number { return WEAPON_LEVEL[this.powerLevel - 1]; }
  set power(value: number) { this.powerLevel = Number.isFinite(value) ? clamp(Math.floor(value), 1, MAX_POWER) : 1; }
  private color:WeaponColor='red';
  private previousColor:WeaponColor='red';private colorChangedAt=-1;
  get weapon():WeaponColor{return this.color;}
  set weapon(value:WeaponColor){if(value===this.color)return;this.previousColor=this.color;this.color=value;this.colorChangedAt=this.w.presentationTime;}
  ink = 0.4;
  missile = 0;
  bank = 0;
  focus = false;
  firing = false;
  autoFire = false;
  /** 被关卡机制锁住：不能移动、不能翻滚，射击与技能照常。 */
  locked = false;
  bombT = 0;
  /** 85ms 决死泼墨回魂窗口（受致命击后允许瞬间按泼墨逆转）。 */
  private deathBombT = 0;
  private deathBombNoMiss = true;
  readonly hitR = 3.2;
  readonly grazeR = 26;
  private shots: Shot[] = [];
  private fireCd = 0;
  private missileCd = 0;
  private sfxCd = 0;
  private thunderTargets: Enemy[] = [];
  private thunderRetarget = 0;
  private bolts: ThunderBolt[][] = [];
  private boltT = 0;
  private laserOn = 0;
  private beamTilt=0;

  constructor(readonly w: World,readonly echo=false) {}

  syncEcho(p:Player,reset=false):void{
    if(reset){this.reset(false);this.fireCd=p.fireCd;this.thunderRetarget=0;}
    this.x=PLAY_W-p.x;this.y=p.y;this.weapon=p.weapon;this.power=p.power;this.focus=p.focus;this.firing=p.firing;this.bank=-p.bank;this.alive=p.alive;
  }
  updateEcho(dt:number):void{this.fire(dt);this.updateShots(dt);}
  private primaryDamage(e:Enemy,amount:number,x:number,y:number,source:WeaponColor):void{
    const hit=this.w.targetable(e)&&amount>0;
    // 三色平射伤害 +30%；Boss 战时长按既有预算走，不加成。
    if(!this.w.progression.isBossPart(e))amount*=1.3;
    if(hit&&!this.echo)this.w.aura.gun.onHit(e,source);
    const bonus=this.w.companions.weaknessBonus(e);
    const actual=this.w.damage(e,amount,x,y,this.echo,source);
    if(!this.echo)this.w.companions.primaryHit(e,actual,bonus);
  }

  get sprite(): SpriteInfo {
    return this.w.r.atlas.get(`player_body_${this.weapon}`);
  }

  gun(name: string): { x: number; y: number } {
    const a = this.sprite.anchors[name];
    return a ? { x: this.x + a[0], y: this.y + a[1] } : { x: this.x, y: this.y - 30 };
  }

  reset(full: boolean): void {
    this.x = PLAY_W / 2;
    this.y = PLAY_H - 150;
    this.alive = true;
    this.entering = 0;
    this.invuln = 2;
    this.armor = 3;
    this.colorChangedAt=-1;this.previousColor=this.color;this.bombT = 0;this.deathBombT = 0;if(!this.echo)this.w.roll?.reset();
    this.shots = [];
    this.missileCd = 0;
    this.thunderTargets = [];
    this.laserOn=0;this.beamTilt=0;this.beamEndY=-40;this.fireCd=0;this.thunderRetarget=0;this.bolts=[];
    if (full) {
      this.lives = this.startLives;
      this.bombs = this.startBombs;
      this.power = 1;
      this.missile = 0;
      this.weapon = 'red';
      this.ink = 0.4;
    }
  }

  // ------------------------------------------------------------ 更新

  update(realDt: number, dt: number): void {
    const w = this.w, inp = w.input;
    this.invuln = Math.max(0, this.invuln - realDt);
    this.sfxCd -= realDt;

    if (this.deathBombT > 0) {
      // 85ms 决死泼墨回魂窗口：按下泼墨且满足释放条件时免死回甲并还原本次 noMiss
      if (inp.buffered('bomb') && !w.bossCombat.inputLocked && !w.mantra.bombBlocked && this.bombs > 0 && this.bombT <= 0) {
        inp.consume('bomb');
        this.deathBombT = 0;
        this.alive = true;
        this.armor = 1;
        w.noMiss = this.deathBombNoMiss;
        this.invuln = Math.max(this.invuln, 3.4);
        this.bomb();
        w.audio.sfx('counter_success', { vol: 0.7 });
        w.ui.popup(this.x, this.y - 60, '决死 · 泼墨回魂', 'seal');
        w.aura.update(realDt);
        this.updateShots(dt);
        w.mantra.update(realDt);
        return;
      }
      this.deathBombT -= realDt;
      if (this.deathBombT <= 0) this.finalizeLose();
      w.aura.update(realDt); w.mantra.update(realDt);
      this.updateShots(dt);
      return;
    }

    if (!this.alive) {
      w.aura.update(realDt);w.mantra.update(realDt);
      this.respawnT -= realDt;
      if (this.respawnT <= 0 && this.lives >= 0) this.respawn();
      this.updateShots(dt);
      return;
    }
    if (this.entering > 0) {
      this.entering -= realDt;
      this.y = approach(this.y, PLAY_H - 170, 5, realDt);
    } else {
      this.focus=inp.down('focus');w.roll.update(realDt);
      const sp=w.roll.frameActive||this.locked?0:420*(w.skills.boosted?1.1:1)*(w.bossCombat.inputLocked?.3:1);
      this.x = clamp(this.x + inp.axisX * sp * realDt, 26, PLAY_W - 26);
      this.y = clamp(this.y + inp.axisY * sp * realDt, 50, PLAY_H - 36);
      this.bank = approach(this.bank, inp.axisX, 11, realDt);
      if (inp.buffered('weapon')) {
        inp.consume('weapon');
        this.weapon = WEAPON_CYCLE[(WEAPON_CYCLE.indexOf(this.weapon) + 1) % 3];
        this.thunderTargets.length = 0;
        w.ui.popup(this.x, this.y - 70, WEAPON_LABEL[this.weapon], 'info');
      }
      if (inp.buffered('bomb') && !w.bossCombat.inputLocked) {
        inp.consume('bomb');
        this.bomb();
      }
    }
    this.firing = (inp.down('shoot') || this.autoFire) && !inp.down('brush') && this.entering <= 0 && !w.bossCombat.inputLocked;
    this.ink = Math.min(1, this.ink + realDt * 0.012);
    if(!w.bossCombat.inputLocked)w.aura.update(realDt);
    this.fire(dt);
    this.updateShots(dt);
    if(!w.bossCombat.inputLocked)w.mantra.update(realDt);
  }

  // ------------------------------------------------------------ 射击

  get baseThunderTargets(){return THUNDER_N[this.power-1];}
  get thunderDps(){return THUNDER_DPS[this.power-1];}

  private beamEndY=-40;
  private fire(dt: number): void {
    const w = this.w;
    this.fireCd -= dt;
    this.missileCd -= dt;
    this.laserOn = this.firing && this.weapon === 'blue' ? Math.min(1, this.laserOn + dt * 8) : Math.max(0, this.laserOn - dt * 10);
    if (!this.firing) {
      this.thunderTargets = [];
      return;
    }
    const lv = this.power,boost=w.skills.boosted;
    this.beamTilt=0;
    if (this.weapon === 'red' && this.fireCd <= 0) {
      this.fireCd = 0.105/(boost?1.6:1);
      const n = RED_COUNT[lv - 1]+(boost?2:0), spread = deg(RED_SPREAD[lv - 1])*(boost?1.6:1);
      const g = this.gun('gun');
      for (let i = 0; i < n; i++) {
        const k = n === 1 ? 0 : i / (n - 1) - 0.5;
        const a = -Math.PI / 2 + k * spread;
        this.shots.push({ x: g.x + k * 26, y: g.y + Math.abs(k) * 14, vx: Math.cos(a) * 1500, vy: Math.sin(a) * 1500, color: 'red', dmg: 1.25,  age: 0, dead: false, target: null,pierce:boost?1:0,hits:new Set() });
      }
      if (this.sfxCd <= 0) { w.audio.sfx('shot_red', { vol: 0.5 }); this.sfxCd = 0.09; }
    }
    // 青与紫沿既有光束/锁敌通路播放短弹脉冲，伤害仍由原主炮结算。
    if (this.weapon !== 'red' && this.fireCd <= 0) {
      this.fireCd=.075/(boost?1.6:1);const g=this.gun('gun');
      const ends=this.weapon==='purple'&&this.thunderTargets.length?this.thunderTargets.map(e=>({x:e.x,y:e.y+e.radius*.65})): [{x:g.x,y:-40}];
      for(const end of ends){const d=Math.hypot(end.x-g.x,end.y-g.y)||1;
       for(let k=0;k<(this.weapon==='blue'?3:1);k++)this.shots.push({x:g.x+(k-1)*(this.weapon==='blue'?6:0),y:g.y,vx:(end.x-g.x)/d*1800,vy:(end.y-g.y)/d*1800,color:this.weapon,visual:true,dmg:0,age:0,dead:false,target:this.weapon==='purple'?this.thunderTargets.find(e=>e.x===end.x)??null:null});
      }
    }
    if(this.shots.length>256)this.shots.splice(0,this.shots.length-256);
    if (this.weapon === 'blue') {
      if (this.sfxCd <= 0) { w.audio.sfx('shot_blue', { vol: 0.45 }); this.sfxCd = 0.14; }
    }
    if (this.weapon === 'purple') {
      this.thunderRetarget -= dt;
      if (this.thunderRetarget <= 0) {
        this.thunderRetarget = 0.12;
        const n = this.baseThunderTargets + (boost ? 2 : 0) + (w.progression.has('liansuo') ? 2 : 0);
        const cands: Enemy[] = [];
        const maxD2 = 760 * 760, maxY = this.y + 60;
        for (let i = 0; i < w.enemies.length; i++) {
          const e = w.enemies[i];
          if (e.y < maxY && w.targetable(e, true)) {
            const dx = e.x - this.x, dy = e.y - this.y;
            if (dx * dx + dy * dy < maxD2) cands.push(e);
          }
        }
        cands.sort((a, b) => ((a.x - this.x) ** 2 + (a.y - this.y) ** 2) - ((b.x - this.x) ** 2 + (b.y - this.y) ** 2));
        if (cands.length > n) cands.length = n;
        this.thunderTargets = cands;
        w.progression.onDischarge(this.thunderTargets);
      }
      let tw = 0;
      for (let i = 0; i < this.thunderTargets.length; i++) if (!this.thunderTargets[i].dead) this.thunderTargets[tw++] = this.thunderTargets[i];
      this.thunderTargets.length = tw;
      if (this.sfxCd <= 0) { w.audio.sfx('shot_purple', { vol: 0.45 }); this.sfxCd = 0.12; }
    }
    // V2 追踪墨矢：左右展开后加速转向，与主武器颜色独立。
    if (!this.echo && this.missile > 0 && this.missileCd <= 0) {
      this.missileCd = 0.75;
      for (let i = 0; i < this.missile * 2; i++) {
        const left = i % 2 === 0;
        const g = this.gun(left ? 'missileL' : 'missileR');
        const a = -Math.PI / 2 + (left ? -1 : 1) * (0.6 + 0.25 * Math.floor(i / 2));
        this.shots.push({ x: g.x, y: g.y, vx: Math.cos(a) * 380, vy: Math.sin(a) * 380, color: 'red', missile: true, dmg: 7, age: 0, dead: false, target: null });
      }
      w.audio.sfx('missile', { vol: 0.5 });
    }
  }

  private updateShots(dt: number): void {
    const w = this.w;
    const lv = this.power;
    for (const s of this.shots) {
      s.age += dt;
      if (s.missile) {
        if (!s.target || s.target.dead || !w.targetable(s.target, true)) {
          s.target = w.nearestEnemy(s.x, s.y, s.y + 100);
        }
        const sp = Math.min(1150, Math.hypot(s.vx, s.vy) + 1800 * dt);
        let a = Math.atan2(s.vy, s.vx);
        if (s.target && s.age > 0.12) {
          const ta = Math.atan2(s.target.y - s.y, s.target.x - s.x);
          a += clamp(angleDiff(a, ta), -7 * dt, 7 * dt);
        } else if (s.age > 0.12) {
          a += clamp(angleDiff(a, -Math.PI / 2), -3 * dt, 3 * dt);
        }
        s.vx = Math.cos(a) * sp;
        s.vy = Math.sin(a) * sp;
        if (w.frameNo % 2 === 0) {
          w.fx.emit({ x: s.x, y: s.y, vx: -s.vx * 0.05, vy: -s.vy * 0.05, life: 0.5, drag: 2, size: 3.2, sizeEnd: 1, r: 0.02, g: 0.02, b: 0.02, a: 0.7, kind: PK.Ink });
          w.fx.emitHigh({ x: s.x, y: s.y, life: 0.12, size: 5, sizeEnd: 2, r: 2.0, g: 0.5, b: 0.15, kind: PK.Dot });
        }
      }
      const px0 = s.x, py0 = s.y;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.y < -40 || s.y > PLAY_H + 40 || s.x < -40 || s.x > PLAY_W + 40 || s.age > 3) s.dead = true;
      if (s.dead) continue;
      if (s.missile) {
        const hit = w.shotHit(s.x, s.y, 8, px0, py0);
        if (hit) {
          s.x = w.hitX; s.y = w.hitY;
          w.damage(hit, s.dmg, s.x, s.y, false, 'neutral');
          s.dead = true;
        }
        continue;
      }
      if(s.visual){
        if(s.target && (s.target.dead||Math.hypot(s.x-s.target.x,s.y-s.target.y)<35||s.y<s.target.y))s.dead=true;
        if(s.color==='blue'&&s.y<this.beamEndY)s.dead=true;
        continue;
      }
      while(!s.dead){
        const hit=w.shotHit(s.x,s.y,7,px0,py0,s.hits);
        if(!hit)break;
        this.primaryDamage(hit,s.dmg,w.hitX,w.hitY,'red');
        s.hits?.add(hit.id);
        if((s.pierce??0)>0&&!hit.invulnerable)s.pierce!--;
        else{s.x=w.hitX;s.y=w.hitY;s.dead=true;}
      }
    }
    let sw = 0;
    for (let i = 0; i < this.shots.length; i++) if (!this.shots[i].dead) this.shots[sw++] = this.shots[i];
    this.shots.length = sw;

    if (!this.alive) return;
    // 青光束：贯穿
    if (this.laserOn > 0 && this.weapon==='blue' && this.firing) {
      const g = this.gun('gun');
      const hw = BLUE_HALF_WIDTH[lv-1] * this.laserOn*(w.progression.has('guanri')?1.5:1)*(w.skills.boosted?2:1);
      const dps = BLUE_DPS[lv-1]*(w.skills.boosted?1.6:1);
      const hits:{e:Enemy;x:number;y:number}[]=[];
      for(const e of w.enemies)if(w.targetable(e,true)&&w.hitSegment(e,g.x,g.y,g.x+Math.tan(this.beamTilt)*(g.y+60),-60,hw))hits.push({e,x:w.hitX,y:w.hitY});
      hits.sort((a,b)=>b.y-a.y);
      let split=false;this.beamEndY=-40;
      for(let i=0;i<hits.length;i++){
        const h=hits[i],amount=dps*dt*this.laserOn*(w.progression.has('guanri')?1:Math.pow(.66,i));
        if(!h.e.invulnerable&&w.progression.has('guanri'))w.progression.trigger('guanri',h.x,h.y);
        if(!split&&w.progression.isLarge(h.e)){split=true;w.progression.splitBeam(h.e,h.x,h.y,hw,amount);}
        this.primaryDamage(h.e,amount,h.x,h.y,'blue');
        if(h.e.invulnerable){this.beamEndY=h.y;break;}
      }
    }
    // 雷弧
    if (this.weapon === 'purple' && this.firing) {
      const per = THUNDER_DPS[lv-1]*(w.skills.boosted?1.6:1);
      for (const e of this.thunderTargets) {
        this.primaryDamage(e, per * dt, e.x, e.y + e.radius*.65,'purple');

      }
      if (!this.thunderTargets.length) {
        // 无目标：向前喷出短雷弧，扫到的敌人受伤
        const g = this.gun('gun');
        const struck=new Set<Enemy>();
        for (const side of [-1, 1]) {
          const ex = g.x + side * 70, ey = g.y - 280;
          for (const e of w.enemies) {
            if (!struck.has(e) && w.targetable(e,true) && w.hitSegment(e,g.x,g.y,ex,ey,18)) {struck.add(e);this.primaryDamage(e,per*.6*dt,w.hitX,w.hitY,'purple');}
          }
        }
      }
    }
  }

  // ------------------------------------------------------------ 炸弹「泼墨」

  bomb(): void {
    const w = this.w;
    if(w.bossCombat.inputLocked||w.mantra.bombBlocked||this.bombT>0){w.audio.sfx('menu_back',{vol:.3});return;}
    if (this.bombs <= 0 || !this.alive) return;
    this.bombs--;
    this.bombT = 3.0;
    this.invuln = Math.max(this.invuln, 3.4);
    w.clearBullets(true);
    w.bombsUsed++;
    w.progression.onBomb();
    w.combos.record('bomb');
    w.bossCombat.budget.beginBomb(this.weapon);w.mantra.start();
  }

  // ------------------------------------------------------------ 死亡与重生

  /** 撞机扣 1 格羽甲并弹开，不掉火力；普通敌机承受碰撞伤害。 */
  collideWith(enemy: Enemy): void {
    const w = this.w;
    if (!this.alive || this.invuln > 0 || w.brush.protected) return;
    this.hit();
    if (!this.alive) return;
    const x = this.x, y = this.y;
    let dx = x - enemy.x, dy = y - enemy.y;
    const length = Math.hypot(dx, dy);
    if (length === 0) { dx = 0; dy = 1; }
    else { dx /= length; dy /= length; }
    this.x = clamp(x + dx * 60, 26, PLAY_W - 26);
    this.y = clamp(y + dy * 60, 50, PLAY_H - 36);
    let body = enemy;
    while (body.parent) body = body.parent;
    if (!body.def.boss && !enemy.phaseLock) w.damage(enemy, 50, x, y, false, 'neutral');
    w.fx.shockwave(x, y, 60, 6, .3);
    w.fx.shake(.2);
    w.ui.popup(this.x, this.y - 40, '撞机 · 弹开', 'info');
  }

  /** 所有致死入口（弹幕、激光、撞机、Boss 机制判死）统一走这里：扣 1 格羽甲，掉光才掉命。 */
  hit(): void {
    const w = this.w;
    if (!this.alive || this.deathBombT > 0 || this.invuln > 0 || w.brush.protected) return;
    if(w.companions.absorbHit())return;
    const boss=w.enemies.find(e=>e.data.bossCombat&&!e.dead);if(boss)boss.data.playerHits=(boss.data.playerHits??0)+1;
    const wasNoMiss = w.noMiss;
    w.noMiss = false;
    this.armor--;
    this.hurtAt = w.real;
    this.hurtSeq++;
    if (this.armor <= 0) { this.lose(wasNoMiss); return; }
    this.invuln = 1.5;
    w.fx.flash(0.12, [1, 0.25, 0.2]);
    w.fx.shake(0.2);
    w.fx.burst(this.x, this.y, 10, 120, [1, 0.9, 0.8], 0.4);
    w.audio.sfx('graze', { vol: 0.8 });
  }

  private lose(wasNoMiss = false): void {
    const w = this.w;
    if (!this.echo && this.bombs > 0 && this.bombT <= 0 && !w.bossCombat.inputLocked && !w.mantra.bombBlocked) {
      // 开启 85ms 决死泼墨窗口，延后掉命、掉 P 点与涅槃结算，防刷道具且保留生死一线反杀手感
      this.alive = false;
      this.deathBombT = 0.085;
      this.deathBombNoMiss = wasNoMiss;
      w.fx.flash(0.28, [1, 0.35, 0.2]);
      w.fx.shake(0.35);
      return;
    }
    this.finalizeLose();
  }

  private finalizeLose(): void {
    const w = this.w;
    this.deathBombT = 0;
    this.alive = false;
    this.lives--;
    this.respawnT = 1.4;
    w.fx.explosion(this.x, this.y, 'l', 'fire');
    w.fx.flash(0.6, [1, 0.3, 0.2]);
    w.fx.aberration(1);
    w.audio.sfx('player_die');
    w.brush.cancel();w.roll.cancel();w.skills.clearEffects();
    const preserved=w.progression.onDeath();
    w.items.spawn('p', this.x, this.y);
    if(!preserved)this.power = Math.max(1, this.power - 2);
    this.missile = Math.max(0, this.missile - 1);
    if(!preserved)w.clearBullets(false);
    if (this.lives < 0) w.onGameOver();
  }

  respawn(): void {
    this.alive = true;
    this.x = PLAY_W / 2;
    this.y = PLAY_H + 60;
    this.entering = 0.9;
    this.invuln = 3.2;
    this.armor = 3;
    this.bombs = Math.max(this.bombs, 3);
    this.bank = 0;
  }

  // ------------------------------------------------------------ 绘制

  draw(r: Renderer, time: number): void {
    const w = this.w;
    for (const s of this.shots) {
      if (s.missile) {
        r.air.add('player_missile', { x: s.x, y: s.y, rot: Math.atan2(s.vy, s.vx) + Math.PI / 2, glow: 1.5 });
        continue;
      }
      if (s.color === 'red') {
        r.shots.add('player_shot_red', { x: s.x, y: s.y, rot: Math.atan2(s.vy, s.vx) + Math.PI / 2, glow: 1.2 });
        continue;
      }
      const size = (w.skills.boosted ? 1.65 : 1) * 4.2;
      const c = s.color === 'blue' ? [.04,.85,.72] : [.65,.12,1.4];
      r.bullets.add(s.x, s.y, Math.atan2(s.vy,s.vx), size, 9, c[0], c[1], c[2], s.age, 1, .5, Math.hypot(s.vx,s.vy));
    }
    if (!this.alive) return;
    let frame = clamp(Math.round((this.bank + 1) * 2), 0, 4);
    if (this.sprite.frames.length === 16) { // 正式分镜：平滑消除倾转死区，待机 0-3 循环，微倾即平滑入左 4-7 / 右 12-15
      const ab = Math.abs(this.bank);
      if (ab > 0.08) {
        const idx = Math.min(3, Math.floor((ab - 0.08) * 4.4));
        frame = this.bank < 0 ? 4 + idx : 12 + idx;
      } else {
        frame = Math.floor(time * 10) % 4;
      }
    }
    const ward=this.echo?0:w.companions.talismanProtection;
    const blink = !ward && !this.echo && w.roll.protectionRemaining<=0 && this.invuln > 0 && Math.floor(time * 20) % 2 === 0;
    const inkBody=!this.echo&&w.brush.protected,restore=inkBody?1-clamp(w.brush.protectionRemaining/.3,0,1):1;
    const alpha = this.echo?(w.skills.mirrorFlash>0?.9:.45):inkBody ? .55+.45*restore : blink ? .35 : 1;
    const bankScale = 1 - Math.abs(this.bank) * 0.06;
    const bankRot = this.bank * 0.13;
    if(inkBody)r.player.add(this.sprite,{x:this.x,y:this.y,frame,rot:bankRot,sx:1.09*bankScale,sy:1.09,r:.12,g:.18,b:.17,alpha:.28*(1-restore),glow:0});
    r.shadows.add(this.sprite, { x: this.x, y: this.y, frame, rot: bankRot, sx: bankScale, alpha });
    const tint=inkBody?.18+.82*restore:1;
    const mix=clamp((w.presentationTime-this.colorChangedAt)/.15,0,1);
    const recoil=this.echo?0:w.skills.cannon.recoil;
    const body={x:this.x,y:this.y+recoil,frame,rot:bankRot,sx:(this.echo?1+Math.sin(time*9)*.018:w.roll.scaleX)*bankScale,sy:this.echo?1+Math.cos(time*8)*.018:1-recoil*.008,flash:this.echo?w.skills.mirrorFlash*5:Math.max(ward*.3,w.roll.flash,clamp(1-(w.real-this.hurtAt)/.2,0,1)*3),r:tint,g:tint*(!this.echo&&w.skills.boosted?.4:1),b:tint*(!this.echo&&w.skills.boosted?.2:1),glow:inkBody?restore*(.7+this.weaponLevel*.045):.7+this.weaponLevel*.045};
    if(ward)r.player.add(this.sprite,{...body,sx:body.sx*1.045,sy:body.sy*1.045,flash:3,alpha:ward*.8});
    if(mix<1)r.player.add(r.atlas.get(`player_body_${this.previousColor}`),{...body,alpha:alpha*(1-mix)});
    r.player.add(!this.echo&&w.skills.boosted?'player_body_red':this.sprite,{...body,alpha:alpha*mix});
    if(!this.echo)r.impact.armor(this.x,this.y,this.weaponLevel,this.weapon,this.bank,inkBody?alpha*restore:alpha);
    if (this.focus || w.brush.active) {
      r.bullets.add(this.x, this.y, 0, 4.5, 0, 1.6, 0.25, 0.15, 1, 1, 0.5);
    }
    // 青光束
    if (this.laserOn > 0) {
      const g = this.gun('gun');
      const level = this.power;
      const hw = BLUE_HALF_WIDTH[level-1] * this.laserOn*(w.progression.has('guanri')?1.5:1)*(w.skills.boosted?2:1);
      const endX = g.x+Math.tan(this.beamTilt)*(g.y-this.beamEndY);
      const flick = .94 + .06 * Math.sin(time * 90);
      r.ribbonMid.line(g.x,g.y,endX,this.beamEndY,hw*1.6,RS.Glow,.02,.55,.42,.32);
      r.ribbonMid.line(g.x,g.y,endX,this.beamEndY,hw*flick,RS.Beam,.035,.75,.62,.55);
      r.ribbonMid.line(g.x,g.y,endX,this.beamEndY,hw*(.16+level*.035),RS.Beam,.55,1.3,1.15,.35+level*.12);
      // 每升一档，两侧各添一道窄剑光，均落在光束判定宽度内。
      for(let i=1;i<level;i++)for(const side of [-1,1]){
        const offset=side*hw*(.34+i*.17),startY=g.y-14-i*9;
        r.ribbonMid.line(g.x+offset,startY,endX+offset,this.beamEndY,1.0+level*.2,RS.Beam,.25,1.15,.9,.52);
      }

    }
    // 雷弧
    if (this.weapon === 'purple' && this.firing) this.drawThunder(r, time);
    else this.bolts.length = 0;
  }

  private drawThunder(r: Renderer, time: number): void {
    const lv = this.power;
    const g = this.gun('gun');
    if (time - this.boltT >= 0.05 || this.boltT > time) {
      this.boltT = time;
      const hw = 4.0 + lv * 1.8;
      const set: ThunderBolt[] = [];
      const hits: [number, number][] = [];
      if (this.thunderTargets.length) {
        let px = g.x, py = g.y;
        this.thunderTargets.forEach((e, i) => {
          const from = i > 0 && Math.hypot(e.x - px, e.y - py) < 320 ? this.thunderTargets[i - 1] : null;
          const fx = from ? px : g.x, fy = from ? py : g.y;
          set.push({ ...makeBolt(fx, fy, e.x, e.y+e.radius*.65, hw * (i > 0 ? 0.75 : 1), lv), from, to: e });
          hits.push([e.x, e.y+e.radius*.65]);
          px = e.x; py = e.y+e.radius*.65;
        });
      } else {
        const k = lv + 1;
        for (let i = 0; i < k; i++) {
          const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.1;
          const l = 90 + Math.random() * 130;
          set.push({ ...makeBolt(g.x, g.y - 6, g.x + Math.cos(a) * l, g.y + Math.sin(a) * l, hw * 0.7, lv), from: null, to: null });
        }
      }
      this.bolts.unshift(set);
      if (this.bolts.length > 2) this.bolts.length = 2;
      if (hits.length) r.lights.pulse(g.x, g.y - 30, 150, 0.6, 0.35, 1.1, 0.1);
    }
    for (let gi = this.bolts.length - 1; gi >= 0; gi--) {
      for (let bi = 0; bi < this.bolts[gi].length; bi++) {
        const b = this.bolts[gi][bi];
        const t = b.trunk, branches = b.branches;
        const ptsSrc = t.pts, ptCount = ptsSrc.length >> 1;
        // 余像仅留下弱紫辉，主形保留单次放电的清晰体积。
        if (gi > 0) {
          r.ribbonMid.strip(ptsSrc, scaleW(t.w, 2.3), RS.Glow, 0.25, 0.035, 0.6, 0.11, ptCount);
          continue;
        }
        const last = ptsSrc.length - 2;
        const { from, to } = b;
        const sx = (from ? from.x : g.x) - ptsSrc[0], sy = (from ? from.y + from.radius * .65 : g.y) - ptsSrc[1];
        const ex = to ? to.x - ptsSrc[last] : sx, ey = to ? to.y + to.radius * .65 - ptsSrc[last + 1] : sy;
        const tPts = movePts(ptsSrc, sx, sy, ex, ey);
        r.ribbonMid.strip(tPts, scaleW(t.w, 3.8), RS.Glow, 0.33, 0.06, 0.78, 0.28, ptCount);
        r.ribbonMid.strip(tPts, scaleW(t.w, .62), RS.Beam, .48, .08, 1.3, .55 + lv * .1, ptCount);
        r.ribbonMid.strip(tPts, scaleW(t.w, .16), RS.Beam, 1.1, .85, 1.9, .4 + lv * .12, ptCount);
        for (let i = 2; i < ptCount - 2; i += 5) {
          r.lights.add(tPts[i * 2], tPts[i * 2 + 1], 130, 0.32, 0.14, 0.68);
        }
        for (let j = 0; j < branches.length; j++) {
          const br = branches[j], bCount = br.pts.length >> 1;
          const bPts = movePts(br.pts, sx, sy, ex, ey, br.attachFrac ?? 0.5);
          r.ribbonMid.strip(bPts, scaleW(br.w, 3), RS.Glow, 0.35, 0.06, 0.8, 0.18 + lv * .04, bCount);
          r.ribbonMid.strip(bPts, scaleW(br.w, .8), RS.Beam, .85, .35, 1.7, .5 + lv * .1, bCount);
        }
      }
    }
  }
}
