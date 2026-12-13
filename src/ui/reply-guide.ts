// 接弹四式与九阵招谱同向。动作按一轮的百分比排，静图把来向、落笔与结果叠在同一张上。
type Pose = [number, number, number];
type Key = [number, string | number];

const paper = '#fff3ce', gold = '#ffd267', jade = '#7aeed0';
const line = (d: string, color: string, width = 2) => `<path d="${d}" stroke="${color}" stroke-width="${width}"/>`;
const shape = (d: string, color: string) => `<path d="${d}" fill="${color}"/>`;
const at = (x: number, y: number, body: string) => `<g transform="translate(${x} ${y})">${body}</g>`;
const turn = (angle: number, body: string) => `<g transform="rotate(${angle})">${body}</g>`;
const pearl = '<circle r="4" fill="#fff7df"/>';
const flame = shape('M-7 4Q-12-2-9-12L-4-6Q-5-13 0-21L3-7 10-14Q7-9 9-3Q12 8 1 10Q-5 10-7 4Z','#f45428')
  + shape('M-6 2L-5-6-2-3 1-11 5-3Q10 6 0 8Q-6 7-6 2','#ffae44') + pearl;
const petal = (color: string) => shape('M0-9C-9-21-17-8-9 3Q0 16 9 3C17-8 9-21 0-9Z',color)
  + line('M0-6V-4M-7-9L-8-6',paper,1.6) + pearl;
const arrow = shape('M0-16L9 0 3-2 3 6 6 11 0 8-6 11-3 6-3-2-9 0Z',gold)
  + line('M0-9V5',paper,2.4) + line('M0 12V23','#cea654',1.7);
const brush = turn(32, shape('M-2-32H2L3-10H-3Z','#d68b52') + line('M-3-14H3M-3-10H3',gold)
  + shape('M-4-9H4Q5-2 0 2Q-6-2-4-9',paper) + line('M0-2L0 1','#fa6241',3));
const star = shape('M0-16L4-7 14-5 7 2 9 12 0 7-9 12-7 2-14-5-4-7Z',gold)
  + '<circle r="6.5" fill="#d86a1e"/>' + pearl;
const ship = shape('M0-19L7-5 24 7 16 6 18 11 7 7 5 14 0 10-5 14-7 7-18 11-16 6-24 7-7-5Z','#ed6032')
  + line('M-21 6L-6-5 0-17 6-5 21 6M-13 5L-6 1M13 5L6 1',gold)
  + shape('M0-13L6 1 0 12-6 1Z',paper) + '<circle r="4.8" fill="#251819"/><circle r="2.5" fill="#fff"/>';
const quill = shape('M0-11L5 2 0 8-5 2Z',gold) + line('M0-5V6',paper,1.5);

export function replyGuide(kind: 'fox' | 'mirror' | 'drum' | 'coil'): string {
  const still = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function track(attr: 'translate' | 'scale' | 'opacity', keys: Key[]) {
    if (still) return '';
    const first = keys[0], last = keys[keys.length-1];
    if (first[0]) keys.unshift([0, first[1]]);
    if (last[0] < 100) keys.push([100, last[1]]);
    const tag = attr === 'opacity' ? 'animate attributeName="opacity"' : `animateTransform attributeName="transform" type="${attr}"`;
    return `<${tag} dur="3.5s" repeatCount="indefinite" keyTimes="${keys.map(k => k[0]/100).join(';')}" values="${keys.map(k => k[1]).join(';')}"/>`;
  }
  function move(body: string, x: number, y: number, frames: Pose[]) {
    return at(x,y,track('translate',frames.map(([t,a,b]) => [t, a+' '+b])) + body);
  }
  function fade(body: string, alpha: number, keys: Key[]) {
    if (still && !alpha) return '';
    return `<g opacity="${alpha}">${track('opacity',keys)}${body}</g>`;
  }

  // 笔尖从左往右推，松手后朱笔转成青墙。虚线给出尚未画到的位置。
  function stroke(x: number, end: number, delay = 0) {
    const width = end-x;
    const ink = (color: string) => shape(`M0 0Q${width*.36}-9 ${width} 0Q${width*.6} 7 4 3Z`,color);
    const wall = ink('#f34d30') + fade(ink('#1d927e'),0,[[35+delay,0],[40+delay,1]])
      + line(`M6-1Q${width*.48}-5 ${width-5}-1`,paper,1.6);
    return at(x,83,`<path d="M0 0H${width}" stroke="#ffd485" stroke-width="2" stroke-dasharray="4 6" opacity=".52"/>`
      + fade('<g>'+track('scale',[[5+delay,'.02 1'],[34+delay,'1 1']])+wall+'</g>',1,[[delay,0],[7+delay,1],[75,1],[91,0]])
      + fade(move(brush,width,0,[[5+delay,0,0],[34+delay,width,0],[41+delay,width,-4],[88,width,-4],[94,0,0]]),1,
        [[0,1],[36+delay,1],[44+delay,0],[94,0],[100,1]]));
  }
  function catchAt(x: number, t: number) {
    return at(x,80,fade(line('M-6-6L-13-13M0-10V-17M6-6L13-13M-5 6L-9 11M5 6L9 11',jade,2.5),
      .85,[[t-2,0],[t+3,1],[t+17,0]]));
  }

  let art = '';
  if (kind === 'drum') {
    // 星沿原线穿过。机心先向右移开，擦身后才齐羽、出扇。
    art += '<path d="M82 8V97M82 82Q106 82 126 63" stroke="#deb86f" stroke-width="2" stroke-dasharray="4 6" opacity=".6"/>'
      + line('M95 87L104 79 94 76',jade,2.5)
      + fade(move(star,82,59,[[4,82,18],[43,82,64],[72,82,126],[80,82,126],[81,82,-20],[100,82,18]]),1,[[72,1],[76,0],[84,0],[92,1]])
      + move(ship,126,65,[[8,82,82],[31,124,69],[43,126,65],[81,126,65],[100,82,82]]);
    for (const d of [-1,0,1]) {
      art += fade(at(126+d*14,93-4*Math.abs(d),turn(d*27,quill)),1,[[43,0],[51,1],[61,1],[68,0]]);
      const x = 126+d*40, y = d ? 24 : 18;
      art += fade(move(turn(d*48,arrow),x,y,[[61,126,47],[78,x,y],[91,x+d*27,y-32]]),.92,
        [[61,0],[68,1],[82,1],[91,0]]);
    }
  } else if (kind === 'coil') {
    // 空环先向内收，亮芯出现才沿扇面射出。
    const ring = '<circle r="9" stroke="#ff79d7" stroke-width="2.8"/>' + line('M-6-6L-3-8',paper);
    const orb = shape('M-7-2L0-15 7-2A7.3 7.3 0 1 1-7-2','#ed319b') + pearl;
    for (let i=-2; i<=2; i++) {
      const x = 120+i*37, y = 14+i*i*6, cx = 120+i*17, ex = 120+i*27;
      art += fade(move(ring,x,y,[[5,x,y],[33,cx,41],[72,cx,41],[78,x,y]]),.85,[[32,1],[39,0],[79,0],[100,1]])
        + fade(move(orb,ex,60,[[34,cx,41],[38,cx,41],[59,ex,76]]),1,[[33,0],[39,1],[59,1],[64,0]])
        + catchAt(ex,60);
    }
    art += stroke(42,198,18);
  } else {
    const fox = kind === 'fox';
    for (const x of fox ? [48,120,192] : [54,186]) {
      const caught = x === (fox ? 192 : 54);
      const body = fox ? flame : petal(caught ? '#b187fa' : '#51cfd0');
      art += fade(move(body,x,45,[[6,x,25],[50,x,73],[70,x,73],[78,x,25]]),1,[[49,1],[54,0],[fox ? 78 : 86,0],[99,1]]);
      if (caught) art += catchAt(x,50);
      if (fox && !caught) {
        const smoke = line('M-2 6C-17-4 10-6-2-17M6-2Q13-6 8-11M-9 3L-11 1','#dfad76',2.4) + shape('M-12-8L-10-15-7-10Z',gold);
        art += fade(move(smoke,x,79,[[49,x,73],[79,x+6,48]]),.84,[[49,0],[55,1],[65,.88],[79,0]]);
      } else if (!fox) {
        const side = caught ? 1 : -1;
        art += fade(move(turn(side*27,arrow),x+side*30,26,[[51,x,73],[80,x+side*31,20],[90,x+side*45,-12]]),1,
          [[49,0],[55,1],[81,1],[90,0]]);
      }
    }
    art += fox ? stroke(160,218) : stroke(23,86);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 108" aria-hidden="true" focusable="false" fill="none" stroke-linecap="round" stroke-linejoin="round">${art}</svg>`;
}
