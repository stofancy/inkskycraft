import { OPS } from '../core/ops';
import type { Co, G } from '../game/api';
import { signal } from '../art/nine-guide';
import { coil } from './stage3_extra';
import type { Enemy } from '../game/enemy';

const down = Math.PI / 2;

// 日出。三重日弧逐层落下，两列金羽永远直落。飞在鸟心下方可避开，稍偏一翼能连擦三羽。
function* sunrise(g: G, e: Enemy, side: number): Co {
  e.data.hudHint = side > 0 ? '靠右侧青羽，擦三弹' : '靠左侧青羽，擦三弹';
  e.data.shotArmor = .78;
  e.frame = 1;
  const target = 450 + side * 180;
  signal(e,{kind:'sun',x:target-side*40,from:g.t,until:g.t+1.89+1.9/g.difficulty.speed});
  g.fx.charge(target, 280, 160, .65, [1.8, .85, .25]);
  yield* e.moveTo(target, 280, .72, 'inOutQuad');
  e.frame = 2;
  for (let i = 0; i < 3; i++) {
    e.data.downbeat = e.age;
    g.sfx('boss:wingbeat', { take: 1, vol: i === 1 ? .44 : .62 });
    for (const d of [-1, 1]) {
      g.fx.burst(e.x + d * 115, e.y + 43, 9, 105, [2, 1, .25]);
      for (const r of [60, 120, 180, 255, 340, 430, 525, 615]) {
        const x = e.x + d * r, y = e.y + 108 - r * r * .0004;
        if (x < 10 || x > 890 || Math.hypot(x - g.player.x, y - g.player.y) < 185) continue;
        g.shoot(x, y, down, 460, { shape: r === 60 ? 'petal' : 'needle',
          color: r === 60 ? 'gold' : i === 1 ? 'red' : 'amber', size: 14 });
      }
    }
    yield* g.wait(.39);
  }
  // 最外列也越过底边再报横移，避免躲日蚀时撞上最后一羽。
  yield* e.moveTo(e.x, 205, 1.9 / g.difficulty.speed, 'inOutQuad');
  signal(e);
}

// 日蚀。锁住旧机位，翼下两道光与中线平行。三色回击都能单独破招。
function* eclipse(g: G, e: Enemy, counter:()=>void): Co {
  const { hp, tint } = e;
  const warn = 1.72, duration = .46;
  const a = Math.atan2(Math.max(320, g.player.y - e.y - 44), g.player.x - e.x);
  e.data.hudHint = OPS.on ? '横移避光' : '三羽点集中，或横移避光';
  e.frame = 1;
  e.tint = [.62, .48, .82];
  e.data.shotArmor = .18;
  e.data.charging = true;
  const beams = [-126, 0, 126].map(dx => g.laser(e.x + dx, e.y + 44, a,
    { warn, duration, width: dx ? 12 : 20, color: dx ? 'violet' : 'gold' }));
  let broken = false;
  try {
    e.onFeather = counter;
    g.fx.charge(e.x, e.y, 170, warn * g.difficulty.warn, [.95, .32, 1.6]);
    yield* g.until(() => hp - e.hp >= 30, warn * g.difficulty.warn - g.dt);
    broken = hp - e.hp >= 30;
    e.onFeather = undefined;
    if (!broken) yield* g.wait(duration + g.dt);
  } finally {
    e.onFeather = undefined;
    for (const beam of beams) beam.kill();
    e.data.charging = undefined;
    e.tint = tint;
  }
  if (broken) {
    g.fx.clearCharges();
    g.sfx('counter_success');
    g.fx.shockwave(e.x, e.y, 285, 7, .45);
  }
  e.frame = 0;
  e.data.hudHint = broken ? '日蚀已破，追打金乌' : '光束已熄，回身追打';
  e.data.shotArmor = broken ? 1.85 : 1.1;
  yield* e.moveBy(0, 76, .38, 'outBack');
  yield* g.wait(broken ? 1.18 : .65);
}

// 重舰的双炮。第一轮留中路，第二轮把整道缝移向太阳刚升起的一岸。
// 展翼后再开火，射线不跟随换位。退场时立即收回预告与判定。
function* broadside(g:G,e:Enemy,side:number):Co {
  const warn=.92, duration=.38;
  for (const shift of [0,side*100]) {
    e.frame=1;
    e.data.hudHint=shift ? (side>0 ? '双炮右移，跟入青缝' : '双炮左移，跟入青缝') : '重舰双炮，穿过中缝';
    yield* e.moveTo(450+shift,shift ? 234 : 212,.49,'inOutQuad');
    const shots=[-100,100].map(dx=>g.laser(e.x+dx,e.y+38,down,
      {warn,duration,width:23,color:'amber'}));
    const prep=warn*g.difficulty.warn;
    signal(e,{kind:'gate',x:e.x,from:g.t,until:g.t+prep+duration});
    try {
      for (const dx of [-100,100]) g.fx.charge(e.x+dx,e.y+38,52,prep,[1.8,.58,.15]);
      yield* g.wait(prep);
      e.frame=2;
      yield* g.wait(duration);
    } finally {
      for (const shot of shots) shot.kill();
      signal(e);
    }
  }
}

// 磁环沿用前阵的弹道。蓄力时圈住鸟身能散掉尚未放飞的珠子，也可引到一边再回头。
function* sunCoil(g:G,e:Enemy,side:number):Co {
  for (const d of [side,-side]) {
    e.frame=1;
    e.data.hudHint='圈断磁环，或横移躲开';
    yield* e.moveTo(450+d*158,248,.65,'inOutSine');
    const mark=e.data.lastSealedAt, prep=coil(e,g,d);
    if (prep) {
      signal(e,{kind:'coil',x:g.player.x,y:g.player.y,from:g.t,until:g.t+prep});
      yield* g.until(()=>e.data.lastSealedAt!==mark,prep);
      signal(e);
    }
    e.frame=2;
    if (e.data.lastSealedAt!==mark) {
      g.fx.clearCharges();
      g.sfx('counter_success',{vol:.54});
      g.fx.shockwave(e.x,e.y,145,5,.37);
      e.data.hudHint='磁环已散，追打金乌';
    }
    yield* g.wait(.33);
  }
  // 上一轮落向底边后，才让金乌放下一列可擦的日羽。
  yield* g.wait(1.6/g.difficulty.speed);
}

// 天秤日冕。两翼同时卷起日珥，内缘向外弯，中路始终留给追击者。
export function* sunDance(g: G, e: Enemy, side: number, counter:()=>void, rank?:string): Co {
  const { frame } = e;
  const { shotArmor, hudHint } = e.data;
  try {
    for (;; side = -side) {
      yield* sunrise(g, e, side);
      yield* eclipse(g, e, counter);
      e.data.shotArmor = .85;
      if (rank==='重舰') { yield* broadside(g,e,side); continue; }
      if (rank==='磁环') { yield* sunCoil(g,e,side); continue; }
      e.data.hudHint = '回中路，穿过双翼追打';
      e.frame = 1;
      yield* e.moveTo(450, 220, .86, 'inOutQuad');
      e.frame = 2;
      g.sfx('rush');
      for (let i = 0; i < 3; i++) {
        for (const d of [-side, side]) {
          const x = e.x + d * 88, y = e.y + 35;
          if (Math.hypot(x - g.player.x, y - g.player.y) < 205) continue;
          g.fan(x, y, down - d * (.48 - i * .15), 7, .68, 340, {
            color: i === 1 ? 'magenta' : 'amber', shape: 'flame', size: 13,
            angVel: -d * .38, life: 3.4,
          });
        }
        yield* g.wait(.32);
      }
      yield* g.wait(1.48);
    }
  } finally {
    signal(e);
    e.data.shotArmor = shotArmor;
    e.data.hudHint = hudHint;
    e.frame = frame;
  }
}
