// 羽尖以下的风迹随飞羽转动，压在机身、敌弹后面。每笔写入光带后复用同一段缓冲。
import type { Renderer } from '../gl/renderer';
import { RS } from '../gl/ribbons';
import type { WeaponColor } from '../types';

const path = new Float32Array(18);
const wash = new Float32Array(9);
const spine = new Float32Array(9);

export function drawWingSlipstream(r: Renderer, weapon: WeaponColor, x: number, y: number,
  side: number, bank: number, time: number, fold: number, alpha: number) {
  const water = weapon === 'blue', fire = weapon === 'red';
  const n = r.quality === 'ultra' ? 8 : 5;
  const phase = time * (water ? 5 : fire ? 10 : 14) + side * .7;
  const sweep = 4 * fold * (1 - fold);
  const length = (water ? 53 : fire ? 44 : 40) + 4 * Math.sin(phase) - sweep * 9;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const bend = Math.sin(Math.PI * t);
    const wind = water ? 4 * Math.sin(phase - 5 * t)
      : fire ? 4 * Math.sin(phase - 9 * t) + 2 * Math.sin(phase * 1.7 - 12 * t)
      : (i % 2 ? 4 : -4) + 2 * Math.sin(phase - i * 2);
    // 收束时裹回双发后方。松手时随外翎翻出，墨尾迟一步被侧风带走。
    const dx = bend * (6 + wind) + t * t * (sweep * 21 - fold * 19);
    path[i * 2] = x + side * dx - bank * 15 * t * t;
    path[i * 2 + 1] = y + length * t;
    const width = (1 - t) * (3.8 + bend * (5 + 1.2 * Math.sin(phase - 6 * t)));
    wash[i] = width * (fire ? 1.17 : 1);
    spine[i] = width * (water ? .51 : fire ? .6 : .31);
  }
  const a = alpha * fold ** .75;
  const b = r.ribbonMid;
  b.strip(path, wash, RS.Calligraphy, fire ? .92 : .18, water ? .55 : .08, fire ? .02 : .68, .76 * a, n + 1);
  if (water) b.strip(path, spine, RS.Surf, .1, 1.25, .97, a, n + 1);
  else if (fire) b.strip(path, spine, RS.AuraFire, 1, .6, .1, a, n + 1);
  else b.strip(path, spine, RS.InkArrow, 1.33, .68, 1.84, .94 * a, n + 1);
}

// 擦弹半径只在两侧露一截金边，不封住前后弹路。
const edge = [.1, 1.2, 2.3, 2, 1.5, .7, .1];
export function drawGrazeEdges(r: Renderer, x: number, y: number, radius: number, yaw: number, alpha: number) {
  for (let side = -1; side <= 1; side += 2) {
    for (let i = 0; i < edge.length; i++) {
      const a = yaw + side * (i - 3) * .18;
      path[i * 2] = x + side * radius * Math.cos(a);
      path[i * 2 + 1] = y + side * radius * Math.sin(a);
    }
    r.ribbonTop.strip(path, edge, RS.Calligraphy, 1.7, 1.2, .58, .53 * alpha, edge.length);
  }
}

const boundary = new Float32Array(98);
const foam = new Float32Array(49);

/** 一秒消弹阵。整圈潮线标示真实判定，龙首沿内沿游过一周，金箔随剩余时间缩短。 */
export function drawWaterWard(r:Renderer, x:number, y:number, radius:number, left:number, reduced:boolean) {
  const elapsed = 1-left, tau = 2*Math.PI;
  const angle = -Math.PI*.5 - (reduced ? 0 : tau*elapsed);
  const fade = Math.min(1, left*8);
  const size = radius/104;
  for (let j=0;j<=48;j++) {
    const a = angle + tau*j/48;
    boundary[j*2] = x + Math.cos(a)*radius;
    boundary[j*2+1] = y + Math.sin(a)*radius;
    foam[j] = size * (7 + 2*Math.cos(a*5) + 3*Math.sin(a*7-elapsed*10));
  }
  const b = r.ribbonMid;
  b.strip(boundary, foam, RS.InkHalo, .022,.17,.19,.92*fade);
  b.strip(boundary, 4*size, RS.Glow, .14,1.1,.96,.85*fade);
  // 余弧从上方到龙首，最后一小段连续收尾。
  for (let j=0;j<=40;j++) {
    const a = -Math.PI*.5 + tau * left*j/40;
    boundary[j*2] = x + Math.cos(a)*radius;
    boundary[j*2+1] = y + Math.sin(a)*radius;
  }
  b.strip(boundary, 1.85*size, RS.Glow, 2,1.16,.37,fade,41);
  const body = r.atlas.get('player_ward_body');
  const head = r.atlas.get('player_ward_head');
  const alpha = fade * Math.min(1,.3+elapsed*12);
  const n = reduced ? 7 : 12;
  for (let i=n;i>=0;i--) {
    const u=i/n, a=angle+1.63*u;
    const rad = radius - size * (16+4*Math.sin(7*u + (reduced ? 0 : elapsed*13)));
    const w = (i===0 ? 1.12 : i===n ? 1.15 : .96-.38*u) * size;
    const rot = a + (reduced ? 0 : Math.cos(7*u+elapsed*13)*.17);
    r.player.push(i===0?head:body,x+Math.cos(a)*rad,y+Math.sin(a)*rad,rot,w,w,i===n?1:0,
      0,0,1.15,1.13,1.03,alpha*(1-.16*u));
  }
}
