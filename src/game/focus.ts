// 集中飞行时的擦弹边和青龙护罩。
import type { Renderer } from '../gl/renderer';
import { RS } from '../gl/ribbons';
import type { WeaponColor } from '../types';

const path = new Float32Array(18);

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
