// 宝塔前的分水口。沿灯横移锁定接下来两阵的走向，漏过两盏灯仍可从中路走。
import type { Co, G } from '../game/api';
import type { Enemy, EnemyDef } from '../game/enemy';
import { STAGE2_ENEMIES } from './stage2_enemies';

type Kind = keyof typeof STAGE2_ENEMIES;
export interface ForkWave {
  fork: 'mouth' | 'bend' | 'exit';
  bodies: number;
  main: Kind;
  leader: Kind;
}
export interface Passage {
  side: number;
  path: 'open' | 'shelter' | 'bounty';
  start: number;
  time: number;
  hover: number;
  held: number;
  picked: number;
}
export const REACH = 219, HALF = 102, HOLD = .32;

function* steer(g: G, route: Passage): Co {
  const initial = g.player.x;
  let moved = false;
  while (g.t < route.start + route.time) {
    const dx = g.player.x - 450;
    // 选牌前已经站在某一岸时，原地不动不替玩家做选择。
    if (Math.abs(initial - g.player.x) > 25) moved = true;
    const inLane = Math.abs(Math.abs(dx) - REACH) <= HALF;
    const lane = moved && g.player.alive && inLane ? Math.sign(dx) : 0;
    if (route.hover !== lane) route.held = 0;
    route.hover = lane;
    if (lane) {
      route.held += g.dt;
      if (route.held >= HOLD && g.t >= route.start + .6) {
        route.picked = g.t;
        route.path = lane === route.side ? 'shelter' : 'bounty';
        const x = 450 + lane * REACH;
        g.sfx('lamp', {pan: lane * .52});
        g.fx.shockwave(x, 667, 178, 4, .45);
        g.fx.burst(x, 667, 30, 192, route.path === 'shelter' ? [.4,1.6,1.3] : [1.9,1.3,.32]);
        if (route.path === 'shelter') g.clearBullets(true);
        g.scrollSpeed(route.path === 'shelter' ? 83 : 166, .6);
        return;
      }
    }
    yield;
  }
}

function* cross(g: G, n: Enemy, side: number, leader: boolean, rank: number, path: Passage['path'], first: boolean): Co {
  const protectedBank = path === 'shelter';
  const x = 450 + side * (leader ? 242 : 70 + 62*(rank%4));
  const y = leader ? 208 : 322 + (rank % 2)*86;
  n.angle = leader ? 0 : side*.95;
  n.run(n.tween('angle', 0, .55));
  yield* n.moveTo(x,y,.59+rank*.048,'outQuad');
  if (!first && !n.dead) {
    // 青灯侧水道全程留空。金灯两翼向中间交错，扇面可用笔拦。
    if (leader) {
      g.fan(n.x,n.y,Math.PI/2,protectedBank ? 3 : 5,protectedBank ? .22 : .78,202,{color:'amber',shape:'orb'});
    } else if (rank < 2 || path === 'bounty') {
      g.shoot(n.x,n.y,Math.PI/2+(protectedBank ? 0 : side*.46),209+rank*9,{color:'cyan',shape:'rice'});
    }
  }
  yield* g.wait(leader ? .68 : .28);
  // 横越河心后回到岸边，和下一排错开，不在画面底部与选路中的机体重叠。
  const out = protectedBank || first ? side : -side;
  n.run(n.tween('angle', -out*1.4,.27));
  yield* n.moveTo(450+out*566, y+(leader ? 128 : 84),leader ? 1.6 : 1.21,'inOutSine');
  g.remove(n);
}

function enter(g: G, wave: ForkWave, side: number, route: Passage, i: number, single: boolean) {
  const kind = i ? wave.main : wave.leader;
  const first = wave.fork === 'mouth', prize = !first && !i && route.path === 'bounty';
  const def: EnemyDef = {...STAGE2_ENEMIES[kind], ai: undefined};
  if (!i) {
    def.hp = first ? 66 : prize ? 90 : 52;
    if (prize) def.drops = ['medal','medal','medal'];
  }
  const rank = i ? (single ? i-1 : Math.floor((i-1)/2)) : 0;
  const n = g.spawn(def, 450+side*494, i ? 207+(rank%5)*39 : 157, e => {
    e.data.contentRole = 'normal';
    e.data.enemyType = kind;
    e.data.riverPath = first ? 'mouth' : route.path;
    if (!i) {
      e.data.weakWeapon = first ? 'blue' : (wave.fork === 'bend' ? 'purple' : 'blue');
      e.scaleX = e.scaleY = first ? 1.12 : 1.5;
      if (prize) {
        e.data.weakLabel = '夺三印';
        e.data.cue = 'bounty';
        e.glow = 1.85;
      }
    }
  });
  n.run(cross(g,n,side,!i,rank,route.path,first));
  return n;
}

export function* passage(g: G, wave: ForkWave, route: Passage, openBank = 0): Co {
  const start = g.t, first = wave.fork === 'mouth';
  let sign: Enemy | undefined;
  if (first) {
    route.start = start;
    route.side = openBank || route.side;
    route.path = 'open';
    route.time = 3.45 * g.difficulty.warn;
    sign = g.spawn({sprite:'s2_node',hp:1,invulnerable:true,noCollide:true},450,667,e=>{
      e.alpha = 0;
      e.data.contentRole = 'prop';
      e.data.decorative = true;
      e.data.cue = 'fork';
      e.data.passage = route;
    });
    g.fork(steer(g,route));
  }
  const count = Math.round(wave.bodies * g.difficulty.quantity);
  const fleet: Enemy[] = [];
  const side = wave.fork === 'exit' ? 1 : -1;
  // 船工已经打开的一岸在岔口仍然畅通。选中青灯后另两阵都绕开这一岸。
  const flank = first ? openBank : route.path === 'shelter' ? route.side : 0;
  for (let i=0; i<count; i++) {
    fleet.push(enter(g,wave,flank ? -flank : (i%2 ? -side : side),route,i,!!flank));
    if (i+1 < count) {
      if (flank) yield* g.wait(first && !route.picked ? .21 : .17);
      else if (i%2 === 0) yield* g.wait(first && !route.picked ? .39 : .285);
    }
  }
  // 选定后让未发弹的纸鳐从身后散开，两岸的领队趁灯还亮着就进场。
  if (first) yield* g.until(()=>!!route.picked || g.t >= start+route.time,route.time);
  if (first) {
    g.chapterPath.lane = route.path;
  }
  if (sign && route.picked) {
    const until = Math.max(start+2.25,route.picked+.73);
    if (g.t < until) yield* g.wait(until-g.t);
  } else yield* g.until(()=>fleet.every(n=>n.dead),4.5);
  if (sign) g.remove(sign);
  if (wave.fork === 'exit') g.scrollSpeed(90,1);
}
