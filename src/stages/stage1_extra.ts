import type { Co, G, Laser } from '../game/api';
import type { Enemy, EnemyDef } from '../game/enemy';
const PI = Math.PI;
const clamp = (x:number)=>Math.max(75,Math.min(825,x));
function aim(e:Enemy,g:G,lead=0):number {
  const last=e.data.lastPlayer ?? g.player.x;
  const x=clamp(g.player.x+(g.player.x-last)*g.difficulty.intelligence*lead);
  e.data.lastPlayer=g.player.x;
  return Math.atan2(g.player.y-e.y,x-e.x);
}
function* exit(e:Enemy,g:G):Co { yield* g.wait(1);e.vel(-PI/2,160); }
function def(kind:string,hp:number,ai:(e:Enemy,g:G)=>Co):EnemyDef {
  return {name:kind,sprite:`e_${kind}`,hp,score:hp*30,explosion:hp>=200?'l':hp>=60?'m':'s',ai};
}
export const Swallow = def('swallow', 16, function*(e, g) {
  e.data.weakWeapon = 'blue';
  e.data.weakLabel = '流 · 旧位急转';
  e.vel(PI / 2, 230);
  yield* g.wait(.8);
  const tx = clamp(g.player.x);
  g.fx.charge(tx, 430, 22, .9, [.3, 1, 1]);
  // 被追击时压翼绕开直线火力。标记不再追人，可提前守在原落点。
  let bankAt = -1;
  const side = e.x < 220 ? 1 : e.x > 680 ? -1 : e.x < tx ? -1 : 1;
  for (let t = 0; t < .9; t += g.dt) {
    if (e.data.bank && t < .5 && e.hp < e.maxHp) {
      e.data.bank = false;
      if (e.lastDamageSource !== e.data.weakWeapon) bankAt = t;
    }
    if (bankAt >= 0) {
      const tilt = side * Math.sin(PI * Math.min(1, (t - bankAt) / .4));
      e.vx = 460 * tilt;
      e.angle = -.68 * tilt;
    }
    yield;
  }
  e.angle = 0;
  yield* e.moveTo(tx, 430, 1.1);
  g.shoot(e.x, e.y, aim(e, g, 1), 190, { color: 'cyan', shape: 'rice' });
  e.vel(PI / 2 + (tx < 450 ? .45 : -.45), 240);
});
// 封印会暂停敌人协程，预警线由遭遇协程撤回，防止封住炮口后仍发射。
export function* watchMountainBeams(e: Enemy): Co {
  while (!e.dead) {
    const canceled = e.sealed || e.data.decorative;
    if (canceled) e.data.beam?.kill();
    for (const node of e.children) if (canceled || node.sealed) node.data.beam?.kill();
    if (e.data.decorative) return;
    yield;
  }
}

export const SwordShuttle = def('swordshuttle', 20, function*(e, g) {
  e.data.weakWeapon = 'red';
  e.data.weakLabel = '刃 · 示线贯穿';
  yield* e.moveTo(e.x, 220, 1);
  const a = aim(e, g);
  const beam: Laser = e.data.beam = g.laser(e.x, e.y, a, { warn: 1, duration: .18, width: 4, color: 'cyan', follow: e });
  yield* g.until(() => beam.dead);
  e.vel(a, 440);
});
export const ShieldKite = def('shieldkite', 90, function*(e, g) {
  e.data.weakWeapon = 'red';
  e.data.weakLabel = '刃 · 盾翼';
  e.data.bodyPhase = 'shield';
  yield* e.moveTo(e.x, 272, 1.16);
  for (let k = 0; k < 2; k++) {
    // 盾翼滑到前锋身前。压住一侧，另一侧留给玩家反击。
    const wing = g.liveEnemies().find(n => n !== e && n.data.encounter === e.data.encounter &&
      !n.sealed && n.y > 32 && n.y < 300 && Math.abs(n.x - e.x) < 250);
    if (wing) {
      e.data.linkTo = wing.id;
      yield* e.moveTo(wing.x, 316, .36);
      const warn = .68 * g.difficulty.warn;
      e.data.windupUntil = g.t + warn;
      g.fx.charge(e.x, e.y, 44, warn, [1, .6, .2]);
      yield* g.wait(warn);
      e.data.linkTo = undefined;
      if (!wing.dead && !wing.sealed) {
        g.fan(e.x, e.y, PI / 2, 3, .55, 184, { color: 'amber', shape: 'crystal' });
      } else g.fx.burst(e.x, e.y, 12, 92, [.2, 1, 1.1]);
    }
    yield* e.moveTo(900 - e.x, 272, 1, 'inOutQuad');
  }
  e.vel(-PI / 2, 160);
});
// 印蜂沿山道依次投下三组墨印，悬停后压向旧机位。击落印蜂也能同时清掉它留下的印。
export const SealBee = def('sealbee', 72, function*(e, g) {
  e.data.weakWeapon = 'purple';
  e.data.weakLabel = '印 · 清阵记';
  yield* e.moveTo(e.x, 278, .56);
  const side = e.x < 450 ? 1 : -1;
  for (let k = 0; k < 3; k++) {
    const warn = .46 * g.difficulty.warn;
    e.data.windupUntil = g.t + warn;
    g.fx.charge(e.x, e.y, 32, warn, [1.35, .18, .95]);
    yield* g.wait(warn);
    const a = g.aim(e.x, e.y);
    g.fan(e.x, e.y, a, 3, .34, 165, {
      color: 'magenta', shape: 'big', delay: .42, life: 6,
      update: () => !e.dead && !e.sealed && !e.data.decorative,
    });
    yield* e.moveBy(side * 155, 84, .63);
  }
  yield* exit(e, g);
});

// 墨珠先横抛，再沿锁定的旧机位滴落。高处的弧线给玩家看清落点，接近机心时不再拐弯。
function flingInk(g: G, e: Enemy, target: number) {
  const speed = g.difficulty.speed;
  const dx = target - e.x;
  g.sfx('enemy_shot_big', { pan: (e.x - 450) / 500, vol: .52 });
  g.shoot(e.x, e.y + 26, Math.atan2(55, 2 * dx), Math.hypot(55, 2 * dx), {
    shape: 'big', color: 'magenta', size: 21, life: 5,
    update(b) {
      const u = Math.min(1, b.age * speed);
      const vx = 2 * dx * (1 - u), vy = 55 + 375 * u;
      b.x = target - dx * (1 - u) ** 2;
      b.angle = Math.atan2(vy, vx);
      b.speed = Math.hypot(vx, vy) * speed;
    },
  });
}

export const InkSnail = def('inksnail', 75, function*(e, g) {
  e.data.weakWeapon = 'blue';
  e.data.weakLabel = '流 · 断墨线';
  // 墨蜗贴山壁爬下。初见守住扇阵一端，复遇横穿两岸，带着墨獭从侧面封路。
  const sweep = e.data.sweep;
  yield* e.moveTo(e.x, 342, .38);
  for (let k = 0; k < 2; k++) {
    const warn = (k ? .66 : .39) * g.difficulty.warn;
    const target = clamp(g.player.x);
    g.fx.charge(e.x, e.y + 26, 48, warn, [1.4, .25, .9]);
    yield* g.wait(warn);
    if (g.player.y > e.y + 185) flingInk(g, e, target);
    if (!k) yield* e.moveTo(sweep ? 900 - e.x : 450, sweep ? 458 : 244, 1.34, 'inOutQuad');
  }
  yield* exit(e, g);
});
InkSnail.drops = 'ink';

// 节点能承受两轮散射擦伤，一笔横划仍能拆开整排并引爆阵盘。
const ArrayNode: EnemyDef = {
  sprite: 'e_sealbee', hp: 32, score: 150, noCollide: true,
  onDeath(node, g) {
    const disc = node.parent!;
    if (!disc.dead && disc.children.every(n => n.dead)) {
      g.damage(disc, disc.hp, disc.x, disc.y, true, node.lastDamageSource);
    }
  },
};
export const ArrayDisc = def('arraydisc', 126, function*(e, g) {
  e.data.weakWeapon = 'purple';
  e.data.weakLabel = '印 · 三点开路';
  const nodes = [-1, 0, 1].map(side => {
    const n = g.attach(e, ArrayNode, [side * 34, 64]);
    n.data.weakWeapon = 'purple';
    n.data.linkTo = e.id;
    n.run(n.tween('offX', side * 138, .78));
    return n;
  });
  yield* e.moveTo(e.x, 218, .82);
  for (let pass = 0; pass < 2; pass++) {
    const { x, y } = g.player;
    const beams: Laser[] = [];
    for (const n of nodes) {
      if (n.dead || n.sealed) continue;
      // 初见向外张开，复遇钳住旧机位。打掉任一节点就能拆出一整条通路。
      const target = e.data.pincer ? x + Math.sign(n.offX) * 100 : e.x + n.offX * 1.55;
      const a = Math.atan2(Math.max(365, y - n.y), target - n.x);
      n.data.beam = g.laser(n.x, n.y, a, { warn: 1.04, duration: .36, width: 6, color: 'magenta', follow: n });
      beams.push(n.data.beam);
    }
    if (!beams.length) break;
    yield* g.until(() => beams.every(b => b.dead));
    if (!pass) yield* e.moveTo(900 - e.x, 255, .82, 'inOutQuad');
  }
  e.vel(-PI / 2, 165);
});
export const DartSkater = def('dartskater', 22, function*(e, g) {
  yield* e.moveTo(e.x, 280, e.data.windup ? .56 : 1);
  for (let k = 0; k < 3; k++) {
    if (e.data.fire !== false) {
      const angle = aim(e, g, 2);
      let broken = false;
      // 第一瓣停在水面蓄势，锁定此刻的机位。蓝束可打散花心，不补发。
      if (!k && e.data.windup) {
        const warn = .43;
        g.fx.charge(e.x, e.y, 28, warn, [1.6, .82, .2]);
        broken = e.lastDamageSource === e.data.weakWeapon;
        for (let t = 0; t < warn; t += g.dt) {
          yield;
          broken ||= e.lastDamageSource === e.data.weakWeapon;
        }
        if (broken) g.fx.burst(e.x, e.y, 9, 96, [.2, 1, 1.1]);
      }
      if (!broken) g.shoot(e.x, e.y, angle, 180, { color: 'amber', shape: 'petal', angVel: .65, life: 5 });
    }
    yield* e.moveBy(e.x < 450 ? 140 : -140, 65, 1.1 / g.difficulty.aggression);
  }
  e.vel(PI / 2, 190);
});
// 钟舟先带一排僚机封路，再把后排调到玩家刚才避让的一边。
// 横划能整排拆掉，钟舟被封或击落时，剩余僚机直接退回山口。
export const BellBoat = def('bellboat', 145, function*(e, g) {
  e.data.weakWeapon = 'purple';
  yield* e.moveTo(e.x, 158, .75);
  for (let row = 0; row < 2; row++) {
    if (row) yield* e.moveTo(g.player.x < 450 ? 280 : 620, 185, .62);
    const wings = g.liveEnemies().filter(n => n.data.bell === e && n.data.row === row);
    const warn = .85 * g.difficulty.warn;
    e.data.windupUntil = g.t + warn;
    g.fx.charge(e.x, e.y, 56, warn, [1.6, .8, .2]);
    for (const n of wings) {
      n.data.linkTo = e.id;
      g.fx.charge(n.x, n.y, 22, warn, [1.6, .8, .2]);
    }
    yield* g.wait(warn);
    g.fx.shockwave(e.x, e.y, 220, 5, .46);
    for (const n of wings) {
      if (n.dead || n.sealed || n.data.retreat) continue;
      g.shoot(n.x, n.y, PI / 2, 218, { color: 'amber', shape: 'big' });
      n.data.retreat = true;
    }
    yield* g.wait(.8);
  }
  e.vel(-PI / 2, 190);
});

export function* bellRank(g: G, index: number, count: number, main: EnemyDef, escort: EnemyDef): Co {
  const bell = g.spawn(BellBoat, g.player.x < 450 ? 620 : 280, -55, e => {
    e.data.contentRole = 'normal';
    e.data.encounter = index;
  });
  for (let row = 0; row < 2; row++) {
    const size = row ? Math.floor((count - 1) / 2) : Math.ceil((count - 1) / 2);
    // 第一排留出双倍空隙，第二排根据玩家当下的位置在对侧开口。
    const gap = (row ? g.player.x : bell.x) < 450 ? size - 1 : 1;
    for (let i = 0; i < size; i++) {
      const x = 110 + 680 * (i < gap ? i : i + 1) / size;
      const n = g.spawn({ ...(i % 2 ? escort : main), ai: undefined }, x, -55, e => {
        e.data.contentRole = 'normal';
        e.data.encounter = index;
        e.data.bell = bell;
        e.data.row = row;
        e.data.weakWeapon = 'red';
      });
      n.run((function*() {
        yield* n.moveTo(x, row ? 350 : 302, .68);
        yield* g.until(() => n.data.retreat || bell.dead || !!bell.sealed);
        n.data.retreat = true;
        n.data.linkTo = undefined;
        n.vel(x < 450 ? -2.48 : -.66, 335);
      })());
    }
    if (!row) yield* g.wait(1.82);
  }
}
// 双钩托石的前三帧留给铜道蓄力。搬运动作和下一队的来向由同一场遭遇编排。
export const MountainApe: EnemyDef = { name:'mountainape', sprite:'e_mountainape', hp:160, score:6300, anim:.76, explosion:'m' };
// 墨獭把壳中余墨引到自己的竖列。墨线断开就松手放出墨珠补给。
export const InkOtter = def('inkotter', 18, function*(e, g) {
  const snail: Enemy = e.data.snail;
  yield* e.moveTo(e.x, snail.data.sweep ? 362 : 310 + Math.abs(e.x - 450) * .45, .7);
  const dry = () => snail.dead || snail.sealed > 0 || snail.data.decorative;
  if (!dry()) {
    e.data.linkTo = snail.id;
    const warn = .72 * g.difficulty.warn;
    g.fx.charge(e.x, e.y + 24, 36, warn, [.28, 1, 1.25]);
    yield* g.until(dry, warn);
    e.data.linkTo = undefined;
    if (!dry() && g.player.y > e.y + 180) {
      const angle = snail.data.sweep ? PI / 2 : PI / 2 - (e.x - 450) * .0008;
      g.shoot(e.x, e.y + 24, angle, 272, { color: 'cyan', shape: 'crystal', size: 12 });
    }
  }
  g.drop('ink', e.x, e.y);
  e.vel(e.x < 450 ? -2.72 : -.42, 300);
});
export const LanternFox=def('lanternfox',65,function*(e,g){
  e.data.weakWeapon='purple';
  e.data.cue='fox';
  yield* e.moveTo(e.x,200,.5);
  // 灯线先接上僚机，再朝锁定的旧位置发两轮齐射。所有在途弹随灯灭而消散。
  const lit=()=>!e.dead && !e.sealed && !e.data.decorative;
  for(let volley=0;volley<2;volley++){
    const wings=g.liveEnemies().filter(n=>n.data.encounter===e.data.encounter && n.data.fire===false && n.y>40 && n.y<520)
      .slice(0,2+g.difficulty.intelligence*2);
    const {x,y}=g.player;
    e.data.wings=wings;
    yield* g.wait(.56*g.difficulty.warn);
    const counter={kind:'fox'} as const;
    for(const n of wings){
      if(n.dead || n.sealed || n.y>620 || n.x<0 || n.x>900)continue;
      g.shoot(n.x,n.y,Math.atan2(y-n.y,x-n.x),310,{
        color:'amber',shape:'flame',size:10,counter,
        update:b=>{
          if(lit())return;
          g.fx.burst(b.x,b.y,5,86,[1.5,1,.4]);
          return false;
        },
      });
    }
    e.data.wings=undefined;
    yield* g.wait(1.05);
  }
  yield* exit(e,g);
});
export const BridgeBreaker=def('bridgebreaker',220,function*(e,g){
  e.data.weakWeapon='red';e.data.weakLabel='刃 · 桥吊';yield* e.moveTo(e.x,200,2);
  // 两场桥吊各封一侧。蓄力、预警和实弹共用炮口，收束后直接撤走。
  const muzzle=e.anchor('muzzle');
  e.data.windupUntil = g.t + 1;
  g.fx.charge(muzzle.x,muzzle.y,45,1,[1,.5,.2]);
  yield* g.wait(1);
  const beam=e.data.beam=g.laser(muzzle.x,muzzle.y,PI/2+(e.data.dir ?? -1)*.18,
    {warn:1,duration:1,width:12,color:'amber',follow:e,anchor:'muzzle'});
  yield* g.until(()=>beam.dead);
  e.vel(-PI/2,160);
});
