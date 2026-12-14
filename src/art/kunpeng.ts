// 衡天两相共用一座城、一架秤。主体、眼、鳍和翼分别烘焙，动作围绕肩轴发生。
import { dryBrush, glowDot, goldTrim, inkOutline, rng, type Pt } from './style';
import { ell, type Ctx } from './b2_helpers';
import type { SpriteDef } from './types';
import type { World } from '../game/world';
import type { Enemy } from '../game/enemy';
import { SIGN_RADIUS, type SignOffer } from '../stages/stage3_seals';

const ink = '#100f20', edge = '#523334', gold = '#e5b468', light = '#ffedb5';
const enamel = ['#8793b1', '#484c71', '#282243', '#11132a'];
const brass = ['#fff1b0', '#e0a153', '#7b4932', '#4b2931', '#df9842'];
const bone = ['#fffce1', '#ebdcb4', '#a98676', '#564159'];
const tide = '#79e9eb';
type Paint = string | CanvasGradient;

function grad(c: Ctx, a: Pt, b: Pt, colors: string[]) {
  const g = c.createLinearGradient(...a, ...b);
  colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
  return g;
}
function fill(c: Ctx, d: Path2D | string, color: Paint, width = 0) {
  const p = typeof d === 'string' ? new Path2D(d) : d;
  c.fillStyle = color;
  c.fill(p);
  if (width) inkOutline(c, p, width, ink);
  return p;
}
function trace(c: Ctx, d: Path2D | string, color: Paint, width: number) {
  c.save();
  c.strokeStyle = color;
  c.lineJoin = c.lineCap = 'round';
  c.lineWidth = width;
  c.stroke(typeof d === 'string' ? new Path2D(d) : d);
  c.restore();
}
function sides(c: Ctx, draw: () => void) {
  for (const sign of [-1, 1]) {
    c.save();
    c.scale(sign, 1);
    draw();
    c.restore();
  }
}
function rivet(c: Ctx, x: number, y: number, r: number) {
  fill(c, ell(x, y, r).path, grad(c, [x, y-r], [x, y+r], brass), 1.3);
}

// 旧漆斑驳、局部金粉。只在烘焙时绘制，确定性噪点跟随形变。
function lacquer(c: Ctx, p: Path2D, [x,y,w,h]: [number,number,number,number], seed: number) {
  const r = rng(seed);
  c.save();
  c.clip(p);
  for (const [color,size] of [['#2113311d',6],['#d6a9751f',6],['#f2bc7078',1.6],['#1b0f1c80',1.6]] as const) {
    c.fillStyle = color;
    for (let i=0; i<w*h/500; i++) {
      const a = x+r()*w, b = y+r()*h;
      c.beginPath();
      for (let j=0; j<4; j++) {
        const rx = a+12*r(), ry = b+9*r();
        c.moveTo(rx,ry);
        c.arc(rx,ry,size*(.2+r()),0,Math.PI*2);
      }
      c.fill();
    }
  }
  c.restore();
}

// 城檐以近大远小的三重天际线压进留白。发光层只重画灯窗，不照亮整片屋面。
function pavilion(c: Ctx, x: number, y: number, scale: number, floors: number, glow: boolean) {
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  for (let i = 0; i < floors; i++) {
    c.save();
    c.translate(0, -25 * i);
    c.scale(1 - i * .11, 1);
    if (!glow) {
      fill(c, 'M-28 2H28L26 -26H-26Z', grad(c, [0,-23], [0,2], [ink,'#6c2332','#d2522c',edge]), 2);
      trace(c, 'M-30 -3H30M-23 -18V1M23 -18V1M0 -18V1', edge, 3);
      fill(c, 'M-44 -29Q-31 -19 -12 -36L0 -43L12 -36Q31 -19 44 -29Q39 -21 28 -17H-28Q-39 -21 -44 -29Z',
        grad(c, [0,-40], [0,-16], ['#bac7bf','#314559',ink]), 2.5);
      trace(c, 'M-6 -36L-25 -22M-2 -36L-10 -22M2 -36L10 -22M6 -36L25 -22', '#ebce9d65', 1.3);
      trace(c, 'M-44 -29Q-37 -20 -26 -20H26Q37 -20 44 -29M-16 -35H16', gold, 2.1);
      trace(c, 'M-29 -17H29', '#591e25', 3);
      if (i === floors-1) {
        trace(c, 'M0 -36V-56', ink, 3);
        rivet(c, 0, -48, 4);
      }
    }
    if (!glow || i>0 || y>0) {
      c.fillStyle = glow ? '#bc5722' : light;
      for (const wx of [-18, -10, 6, 14]) c.fillRect(wx, -14, 4, 8);
    }
    c.restore();
  }
  c.restore();
}
function city(c: Ctx, y: number, size: number, glow: boolean) {
  c.save();
  c.translate(0, y);
  c.scale(size, size);
  if (!glow) {
    // 逆光日轮和远山。
    fill(c, ell(0, -65, 96).path, grad(c, [0,-161], [0,18], ['#fff1a2','#f8ad4a','#bd3941']), 3);
    goldTrim(c, ell(0, -65, 104).path, 2.5);
    sides(c, () => {
      fill(c, 'M0 34V-56L32 -80L38 -98Q45 -110 58 -82L72 -109L74 -125Q85 -151 96 -133L109 -97L117 -98L130 -70L147 -79L160 -34L207 -61L190 29Z',
        grad(c, [0,-134], [0,8], ['#44566b','#2d3d53','#131323']), 3);
      fill(c, 'M88 -138L72 -77L83 -89L99 -45L96 -76L119 -81L103 -103L98 -97Z', '#ac94ac69');
      trace(c, 'M81 -128L80 -110L66 -81M93 -130L98 -105M45 -98L39 -78M111 -89L118 -79', '#b2c7cf', 1.5);
      trace(c, 'M87 -85Q181 -97 161 -84Q157 -80 150 -84M85 -81H134M127 -41H186', '#ffeaba8a', 2.5);
      trace(c, 'M147 -5V-103', ink, 4);
      fill(c, 'M147 -98C171 -113 190 -79 211 -108Q207 -91 190 -87L206 -85C178 -67 166 -99 147 -76Z', '#bb3425', 2);
      trace(c, 'M149 -95Q167 -101 180 -92', light, 2);
    });
  }
  sides(c, () => {
    pavilion(c, 104, -23, .73, 3, glow);
    pavilion(c, 64, -16, .62, 1, glow);
  });
  pavilion(c, 0, -8, 1.2, 4, glow);
  if (!glow) {
    fill(c, 'M-208 -12Q0 -46 208 -12L198 48H-198Z', grad(c, [0,-24], [0,46], enamel), 4);
    trace(c, 'M-203 -10Q0 -45 203 -10', gold, 4);
  }
  sides(c, () => {
    pavilion(c, 159, 16, .86, 1, glow);
    pavilion(c, 78, 16, .96, 2, glow);
  });
  if (!glow) {
    pavilion(c, 0, 17, 1.13, 1, false);
    sides(c, () => {
      trace(c, 'M125 2V-12M194 3V-12M36 -10V-24', edge, 2);
      fill(c, ell(125,-3,3.5,5).path, '#e95221', 1.2);
      fill(c, ell(194,-3,3.5,5).path, '#e95221', 1.2);
      trace(c, 'M121 -4H129M190 -4H198', '#ffb555', 1.5);
    });
  }
  c.restore();
}

// 灵台上的金衡。中央红宝石、横梁与悬盘在化鹏之后一同保留。
function balance(c: Ctx, y: number, scale: number, glow: boolean) {
  c.save();
  c.translate(0, y);
  c.scale(scale, scale);
  if (glow) {
    glowDot(c, 0, 0, 17, '#f33d25', .24);
    sides(c, () => trace(c, 'M54 26Q66 33 78 26', '#db7831', 3));
  } else {
    const pole = 'M-74 -5Q0 5 74 -5M0 -23V45';
    trace(c, pole, ink, 10);
    trace(c, pole, gold, 6);
    trace(c, 'M-70 -6Q0 2 70 -6M-1 -22V36', light, 2);
    sides(c, () => {
      trace(c, 'M50 26L66 -3L82 26M66 -3V26', gold, 1.8);
      fill(c, 'M46 24Q66 28 86 24Q69 51 46 24Z', grad(c, [0,24], [0,37], brass), 1.8);
      trace(c, 'M46 24Q66 27 86 24', light, 2);
      rivet(c, 66, -4, 5);
    });
    const gem = fill(c, 'M0 -17L14 0L0 17L-14 0Z', grad(c, [-7,-11], [6,12], ['#ffecaf','#e34224','#711436']), 5);
    goldTrim(c, gem, 2);
  }
  c.restore();
}

// 飞云卷纹。用相同纹样缀在鲸颊、鳍与翼上。
function cloud(c: Ctx, x: number, y: number, angle: number, scale: number) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.scale(scale, scale);
  const p = 'M0 0C35 -22 41 11 70 -14C92 -35 49 -43 54 -22C56 -15 67 -20 64 -25M17 -7C28 -38 50 -28 49 -16C48 -9 38 -10 41 -17M35 -28C49 -54 98 -37 80 -13Q69 1 46 0M70 -6Q78 -6 97 -20';
  trace(c, p, edge, 4);
  trace(c, p, '#ddb374', 2);
  c.restore();
}

const eyeL: Pt = [-210, 226], mouth: Pt = [0, 288];
const finL: Pt = [-199, 200], finRoot: Pt = [75, -13];
const wingL: Pt = [-90, 10], wingRoot: Pt = [151, 0];

// 鲲迎面上浮，鲸尾退到远景。承城梁顶住背部，额甲与肋沟以大弧面撑出重量。
function whale(c: Ctx) {
  sides(c, () => {
    fill(c, 'M0 -254Q44 -331 224 -349C137 -300 119 -218 53 -219L99 -75H0Z',
      grad(c, [118,-338], [46,-146], enamel), 5);
    trace(c, 'M6 -240Q47 -314 201 -340Q126 -308 106 -267', gold, 4);
    trace(c, 'M27 -248C80 -313 129 -284 176 -324M34 -230Q94 -232 130 -280', tide, 2);
    fill(c, 'M6 -235Q55 -225 84 -111H0Z', '#17182d');
    fill(c, 'M0 -156Q152 -157 212 11L230 133H0', grad(c, [78,-157], [64,51], enamel), 4);
    trace(c, 'M0 -147Q99 -144 137 -78M3 -133Q63 -130 87 -101', gold, 2);
  });
  city(c, 34, 1, false);
  sides(c, () => {
    // 向上翻起的耳羽在鳍卸下后仍保留，遮住肩接缝。
    for (let i=0; i<4; i++) {
      c.save();
      c.translate(0, i * 33);
      c.rotate(i * -.035);
      const fin = fill(c, 'M130 72Q205 63 240 -23Q245 52 210 102L172 125Z',
        grad(c, [199,2], [213,97], ['#b6e0dc','#56628b','#36345d','#131a30']), 4);
      trace(c, 'M159 88Q215 74 238 -12', gold, 3);
      dryBrush(c, fin, [151,0,86,112], light, { angle:-1.1, len:31, count:54, alpha:.22 });
      c.restore();
    }
  });
  const head = fill(c, 'M0 37C179 37 255 122 240 214C218 351 106 352 0 352S-218 351 -240 214C-255 122 -179 37 0 37Z',
    grad(c, [0,38], [0,333], ['#aca9ae','#484f73','#2b2746','#0f1325','#242039']), 6);
  dryBrush(c, head, [-240,19,488,338], light, {angle:-.6,len:33,alpha:.13,count:1050,seed:724});
  lacquer(c, head, [-240,36,480,305], 17);
  trace(c, 'M-228 147Q-196 53 0 42Q196 53 228 147', gold, 4);
  sides(c, () => {
    trace(c, 'M27 49C127 58 194 119 204 194M138 72Q227 125 216 210', '#23213c', 4);
    trace(c, 'M29 49C129 58 196 119 206 194M140 72Q229 125 218 210', '#e8c69f', 1.8);
    cloud(c, 91, 154, .16, 1.04);
    cloud(c, 91, 218, .15, .76);
    for (let i=0; i<5; i++) rivet(c, 87+i*24, 58+i*6+i*i*2.4, 3.3);
    // 眼甲击落后露出暗眼窝，保留内眼辨识。
    fill(c, 'M90 205Q165 177 218 156Q207 236 90 205Z', ink, 3);
    fill(c, 'M139 208L190 193Q174 221 139 208Z', '#ad573b');
    trace(c, 'M151 213L189 206', gold, 1.9);
    const brow = fill(c, 'M0 173C54 171 129 182 198 146Q238 128 246 94C250 165 180 201 66 201L0 192',
      grad(c, [145,161], [155,199], brass), 4);
    dryBrush(c, brow, [4,127,221,72], light, {angle:-.22,len:24,alpha:.25,count:90});
    trace(c, 'M3 174Q162 193 222 132M6 190Q190 220 236 126', '#ffdf98', 2.7);
  });
  balance(c, 113, 1, false);
  fill(c, 'M0 142L15 169L42 177Q13 181 0 199Q-13 181 -42 177L-15 169Z', grad(c, [0,150], [0,198], brass), 2.4);
  trace(c, 'M0 151L0 190M-24 177L24 177', light, 2.1);

  // 口裂向下张开，上颚留鲸须板，口心就是吸力与光束的发射点。
  const jaw = fill(c, 'M-205 261Q-181 324 -118 340Q0 368 118 340Q181 324 205 261Q0 161 -205 261Z',
    grad(c, [0,227], [0,350], bone), 4);
  lacquer(c, jaw, [-205,224,410,128], 316);
  c.save(); c.clip(jaw);
  sides(c, () => {
    for (let i=0; i<=12; i++) {
      c.save();
      c.translate(17*i, 333);
      c.rotate(.041*i);
      c.translate(0, -333);
      trace(c, 'M-3 222L-3 379', '#5b4444', 3.4);
      trace(c, 'M0 222L0 379', '#f1dfa1', 1.6);
      c.restore();
    }
  });
  c.restore();
  const gape = fill(c, 'M-185 261C-109 207 109 207 185 261C115 297 93 326 0 326S-115 297 -185 261Z',
    grad(c, [0,244], [0,328], ['#040a16','#0b162f','#174057','#3a6980']), 5);
  c.save();
  c.clip(gape);
  sides(c, () => {
    for (let i=0; i<11; i++) {
      const x=7+i*16;
      c.save();
      c.translate(x, 215+.00135*x*x);
      c.rotate(.032*i);
      fill(c, 'M-7 0H7L5 42L-5 47Z', grad(c, [0,15], [0,43], ['#2e2740','#b89573','#f4dfb5']), 1.4);
      c.restore();
    }
    trace(c, 'M153 265Q112 298 39 299C-7 300 -2 265 46 286', '#498a9f', 3);
    trace(c, 'M166 259Q123 315 13 318', tide, 2);
  });
  c.restore();
  sides(c, () => {
    fill(c, 'M0 212Q120 212 202 251Q227 239 230 210Q233 273 195 284Q142 233 0 230',
      grad(c, [0,219], [0,254], bone), 3);
    trace(c, 'M0 214Q92 211 202 252Q222 239 229 218', gold, 3);
    trace(c, 'M0 232Q114 232 193 281', '#f8df98', 3.5);
    trace(c, 'M0 353Q141 349 186 294', gold, 3.5);
    const whisker = fill(c, 'M211 247C226 314 142 297 129 322Q123 337 150 344Q106 348 116 322C127 289 203 286 198 253Z',
      grad(c, [194,250], [147,334], brass), 3.2);
    goldTrim(c, whisker, 1.7);
    trace(c, 'M208 278Q192 306 156 312Q136 315 143 326Q150 333 154 324', '#f1d196', 2.2);
    rivet(c, 205, 261, 9);
  });
  fill(c, ell(0,288,34,20).path, grad(c, [0,268], [0,309], ['#12445a', '#6debea','#254563']), 3);
  const pupil = fill(c, 'M-26 288L0 274L26 288L0 302Z', '#13243c', 2.5);
  goldTrim(c, pupil, 1.8);
  fill(c, 'M-12 288L0 279L12 288L0 297Z', light);
}
function whaleGlow(c: Ctx) {
  city(c, 34, 1, true);
  balance(c, 113, 1, true);
  sides(c, () => {
    trace(c, 'M166 259Q123 315 13 318', '#267997', 2);
    trace(c, 'M27 -248C80 -313 129 -284 176 -324', '#3974a4', 2);
  });
  c.save();
  c.translate(...mouth);
  c.scale(1, .47);
  glowDot(c, 0, 0, 19, '#40e6fa', .21);
  c.restore();
}

const lens = 'M-30 -14C-6 -9 14 -10 30 7Q-11 28 -30 -14Z';
function eye(c: Ctx) {
  fill(c, lens, grad(c, [0,-10], [0,14], ['#8c1e2a','#ff7b27','#ffda70']), 5);
  fill(c, ell(0,1,9,10).path, '#ffe68b');
  fill(c, 'M0 -7Q8 1 0 11Q-6 3 0 -7Z', ink);
  trace(c, 'M-32 -22Q-8 -13 25 -4Q-16 -5 -32 -22', light, 3.5);
  trace(c, 'M-25 4Q-7 30 30 11', gold, 3);
}
function eyeGlow(c: Ctx) {
  fill(c, lens, '#812c18');
  fill(c, 'M0 -7Q8 1 0 11Q-6 3 0 -7Z', ink);
  glowDot(c, -7, -1, 8, '#ff982d', .17);
}

// 两相共用的云雷枢，风力从此发出。卸甲时与整个部件一起脱离。
function hub(c: Ctx, scale: number, glow: boolean) {
  c.save();
  c.scale(scale, scale);
  if (glow) {
    glowDot(c, 0, 0, 14, '#44b3ca', .21);
    trace(c, 'M-24 -5A24 24 0 0 1 21 -12M24 5A24 24 0 0 1 -21 12', '#ac813b', 2);
  } else {
    fill(c, ell(0,0,34).path, grad(c, [0,-34], [0,34], brass), 4);
    const ring = fill(c, ell(0,0,26).path, grad(c, [-11,-28], [12,25], enamel), 2);
    goldTrim(c, ring, 1.6);
    for (let i=0; i<3; i++) {
      c.rotate(Math.PI*2/3);
      fill(c, 'M0 -24Q20 -21 12 11Q11 -13 -8 -9Z', gold, 1);
      rivet(c, 0, -30, 3);
    }
    fill(c, ell(0,0,10).path, grad(c, [-2,-9], [3,9], ['#ffefbc',tide,'#25516e']), 2);
  }
  c.restore();
}

function fin(c: Ctx) {
  fill(c, 'M84 -50C8 -40 -34 -55 -92 -122Q-91 -39 -72 -7L-89 -18Q-71 48 -37 65L-53 63Q-21 111 28 124L22 103L53 113C22 38 85 67 93 -13Z',
    grad(c, [-39,-92], [8,113], ['#88cac6','#383961','#1a2038','#30647b','#16192c']), 5);
  trace(c, 'M50 107Q-14 2 83 9M24 119Q-2 64 -27 57Q-56 45 -66 9M-70 -14Q-84 -55 -87 -110', gold, 3);
  const rays: Pt[] = [[-88,-103],[-71,-52],[-78,-5],[-50,34],[-32,73],[17,111]];
  rays.forEach(([x,y],i) => {
    c.save();
    c.rotate((i-2) * -.045);
    const p = fill(c, 'M27 -4Q-17 -2 '+x+' '+y+'Q-35 24 27 14Z', grad(c, [0,12], [x,y], enamel), 2.4);
    goldTrim(c, p, 1.1);
    c.restore();
  });
  const plate = fill(c, 'M93 -51Q-22 -21 -85 -102C-54 -9 -2 20 14 73Q33 33 89 27Z',
    grad(c, [-4,-35], [18,61], ['#9f8bb3','#44365f','#13162c','#624472']), 4);
  lacquer(c, plate, [-67,-55,159,113], 267);
  trace(c, 'M88 -47Q-25 -16 -77 -90M15 71Q34 24 89 26', gold, 4);
  cloud(c, 18, -14, .21, .66);
  trace(c, 'M12 34Q-4 15 -31 -2Q-55 -18 -68 -48', '#86c6dc', 3);
  trace(c, 'M6 52Q-3 25 -49 4M49 27Q30 28 13 56', gold, 2);
  hub(c, .9, false);
}
function finGlow(c: Ctx) {
  trace(c, 'M12 34Q-4 15 -31 -2Q-55 -18 -68 -48', '#35849c', 2);
  hub(c, .9, true);
}

// 鹏的六枚指羽沿翼尖张开，内侧覆羽收拢。羽轴从根部先贴骨走，再向外翻。
function feather(c: Ctx, from: Pt, to: Pt, width: number, sweep: number, pale = false) {
  const dx = to[0]-from[0], dy = to[1]-from[1], length = Math.hypot(dx, dy);
  c.save();
  c.translate(...from);
  c.rotate(Math.atan2(dy, dx));
  const pt = (t: number, height: number): Pt => [length*t, sweep*4*t*(1-t) + height*width];
  const quill = new Path2D();
  quill.moveTo(0,0);
  quill.bezierCurveTo(...pt(.17,-.46), ...pt(.37,-.56), ...pt(.58,-.43));
  quill.lineTo(...pt(.49,-.21));
  quill.lineTo(...pt(.64,-.4));
  quill.quadraticCurveTo(...pt(.77,-.33), length,0);
  quill.quadraticCurveTo(...pt(.83,.16), ...pt(.7,.28));
  quill.lineTo(...pt(.57,.14));
  quill.lineTo(...pt(.65,.32));
  quill.bezierCurveTo(...pt(.31,.59), ...pt(.15,.43), 0,0);
  quill.closePath();
  const end = Math.abs(sweep);
  const colors = pale ? bone : ['#bfc3cc','#726f9f','#393954','#252043','#111224'];
  fill(c, quill, grad(c, pt(.45,-.5), pt(.45,.42), colors), 3.3);
  c.save();
  c.clip(quill);
  fill(c, quill, grad(c, [0,0], [length,sweep], ['#100e25cb','#080f2600','#25263417',pale?'#ffefb992':'#97cbcc7a']));
  dryBrush(c, quill, [0,-width/2-end,length,width+end*2], light, {count:Math.round(length*.73),len:20,angle:-.4,alpha:.2,seed:Math.round(length*7)});
  for (let i=1; i<14; i++) {
    const [x,y] = pt(i/16,0);
    const barbs = new Path2D();
    barbs.moveTo(x+width*.47, y-width*.48);
    barbs.lineTo(x, y);
    barbs.lineTo(x+width*.48, y+width*.39);
    trace(c, barbs, i%2 ? '#f6dcb63b' : '#20153169', 1.3);
  }
  c.restore();
  const spine = new Path2D();
  spine.moveTo(0,0);
  spine.quadraticCurveTo(length*.44,sweep*2+width*.06,length,0);
  trace(c, spine, '#211526', 3.2);
  trace(c, spine, pale ? '#bc7c38' : '#e2bc7e', 1.8);
  c.restore();
}

const wingCuts = 'M-134 -44Q-66 -74 -16 -30Q66 28 144 -16';
const guns: Pt[] = [[92,29], [0,0], [-87,-24]];
function wing(c: Ctx) {
  // 翼尖之间透出云海，避免一排等长金属刃。
  const outer: [Pt,Pt,number,number][] = [
    [[-34,-29],[-176,-140],50,-9], [[-24,-38],[-184,-83],60,-13],
    [[-31,-32],[-185,-14],63,-16], [[-33,-31],[-182,55],61,-15],
    [[-22,-24],[-161,94],65,-16], [[-16,-28],[-128,132],66,-16],
    [[3,-35],[-85,143],61,-18], [[24,-28],[-32,134],64,-14],
    [[45,-16],[25,134],70,-10], [[81,-10],[66,129],61,-12], [[110,-6],[110,107],59,-6],
  ];
  for (let i=outer.length-1; i>=0; i--) feather(c, ...outer[i], i===0 || i===1);
  for (let i=0; i<8; i++) {
    const x=-70+i*32;
    feather(c, [x,-29+i*3], [x-57+i*5,35+44*Math.sin(i*.36)], 53, -10, true);
  }
  const shoulder = fill(c, 'M179 -41C82 -64 109 -14 16 -50Q-72 -93 -155 -90Q-109 -71 -102 -44Q-79 -7 -40 -7Q-13 34 13 34Q37 61 75 56Q123 95 169 45Z',
    grad(c, [0,-66], [0,71], ['#dad9cb','#676d94','#312744','#131328','#515375']), 4);
  dryBrush(c, shoulder, [-145,-90,320,165], light, {count:460,angle:.33,len:18,alpha:.16});
  lacquer(c, shoulder, [-120,-76,300,140], 948);
  trace(c, 'M176 -37C108 -61 93 -20 16 -52Q-77 -94 -145 -88M-97 -41Q-77 -12 -41 -10Q-13 31 13 31Q39 59 76 53Q120 89 168 41', gold, 3);
  cloud(c, 33, 26, .13, 1.18);
  cloud(c, -112, -51, .35, .76);
  fill(c, 'M-172 -133C-100 -55 -31 -88 39 -54Q86 -33 117 -65Q91 -5 32 -20C-36 -46 -124 -30 -172 -133Z',
    grad(c, [0,-86], [0,-19], bone), 3.6);
  trace(c, 'M-161 -119C-97 -50 -34 -84 37 -50Q71 -30 112 -59M-115 -75Q-80 -59 -25 -54', light, 3.2);
  trace(c, 'M-104 -77Q-73 -60 -39 -65Q-1 -70 24 -51M-96 -71Q-64 -58 -42 -62Q-12 -67 8 -53', '#9368348f', 1.6);
  trace(c, 'M-135 -91Q-107 -54 -38 -48Q42 -43 64 -12', edge, 4);
  trace(c, 'M-135 -91Q-107 -54 -38 -48Q42 -43 64 -12', gold, 2);
  trace(c, wingCuts, '#6198b1', 2);
  // 根轴在外甲内，展翼和收拢时仍压住肩窝。
  const plate = fill(c, 'M171 -42Q110 -52 83 -6Q107 -6 101 29Q134 17 145 51Q176 37 182 4Z',
    grad(c, [150,-43], [127,48], brass), 4);
  lacquer(c, plate, [86,-46,88,92], 33);
  trace(c, 'M170 -36Q128 -50 95 -9Q124 -13 116 18Q139 12 145 42', light, 2.4);
  const mount = fill(c, 'M176 -22Q134 -29 114 -14Q130 -9 126 9Q140 6 151 32Q172 18 176 -22Z', grad(c, [146,-28], [150,29], enamel), 2);
  goldTrim(c, mount, 1.5);
  rivet(c, ...wingRoot, 10);
  trace(c, 'M-128 -64Q-89 -35 -41 -34M-119 -55Q-89 -29 -59 -33', '#854125', 3);
  // 绶带随肩甲挥动，勾出发力的弧线。
  fill(c, 'M101 31C82 77 37 61 -16 95Q-1 73 16 67L-4 66Q56 48 87 28Z',
    grad(c, [26,55],[38,87], ['#87212b','#dd4724','#5c1522']), 2.3);
  trace(c, 'M93 34Q78 53 14 69M33 67L21 68L25 72L12 76', '#eeb167', 1.5);
  hub(c, 1, false);
  for (const [x,y] of [guns[0],guns[2]]) rivet(c, x, y, 7);
}
function wingGlow(c: Ctx) {
  trace(c, wingCuts, '#225574', 1.6);
  for (const [x,y] of [guns[0],guns[2]]) glowDot(c, x, y, 10, '#e7802c', .18);
  hub(c, 1, true);
}

const eyeSlit = 'M20 96Q42 84 71 78Q60 107 20 96Z';
function roc(c: Ctx) {
  city(c, -68, .65, false);
  const chest = fill(c, 'M0 -50Q109 -80 138 7L114 105L0 175L-114 105L-138 7Q-109 -80 0 -50Z',
    grad(c, [0,-46], [0,172], enamel), 5);
  dryBrush(c, chest, [-140,-42,280,180], light, {angle:.61,len:23,count:300,alpha:.17});
  sides(c, () => {
    cloud(c, 0,-36,.16,.77);
    // 翼断之后，肩甲和颈部仍有清楚的分层。
    for (let i=0; i<4; i++) {
      feather(c, [80-i*17,42+i*12], [137-i*22,123+i*18], 52, 0);
    }
    feather(c, [62,31], [143,-94], 41, 0, true);
    feather(c, [21,43], [99,-83], 43, 0, true);
    fill(c, 'M16 91Q89 45 118 49L140 89L122 79L134 113Q101 98 78 94Q108 109 117 134L82 118L86 145Q63 124 28 144Z',
      grad(c, [75,71], [83,142], bone), 3.3);
    trace(c, 'M52 103Q86 98 114 126M35 118Q59 115 80 138', '#946544', 2.3);
  });
  // 白额、重眉、深目与反钩喙。
  const skull = fill(c, 'M0 -24C73 -13 102 20 94 77Q92 113 43 123L0 157L-43 123Q-92 113 -94 77C-102 20 -73 -13 0 -24Z',
    grad(c, [0,-5], [0,146], ['#f8eac6','#aea5ac','#533f56','#211527','#0c1020']), 4);
  dryBrush(c, skull, [-96,-3,195,145], light, {count:220,angle:1.29,len:22,alpha:.2});
  sides(c, () => {
    fill(c, 'M0 89Q27 39 94 58Q78 119 41 111L46 131Z', ink, 3);
    fill(c, eyeSlit, grad(c, [33,86], [39,100], ['#fff8bc','#fdc12e','#fb5b15']));
    fill(c, ell(47,90,5,7).path, ink);
    fill(c, ell(44,88,2.7).path, '#fff9ce');
    trace(c, 'M30 104Q66 110 76 80', gold, 2);
    const brow = fill(c, 'M0 88Q24 37 77 37Q104 29 130 -4Q123 37 99 51L129 40Q110 68 85 71L96 81Q56 67 15 102Z',
      grad(c, [65,29], [54,90], ['#fffce6','#fff0b7','#c5944c','#74422f']), 3.3);
    dryBrush(c, brow, [6,23,114,77], light, {angle:-.4,alpha:.3,count:73});
    trace(c, 'M11 85Q29 63 69 59Q99 56 120 20M35 57Q67 39 91 37', '#fffcdb', 3);
  });
  const crown = fill(c, 'M0 -36Q19 -4 62 -3L47 13L67 21Q27 37 0 85Q-27 37 -67 21L-47 13L-62 -3Q-19 -4 0 -36Z',
    grad(c, [0,-18], [0,83], enamel), 6);
  goldTrim(c, crown, 2.2);
  balance(c, 16, .51, false);
  fill(c, 'M0 88Q38 91 39 121L18 163L0 181L-18 163L-39 121Q-38 91 0 88Z',
    grad(c, [-35,116], [32,132], ['#795041','#ffca5b','#fff0a2','#db8632','#3b2031']), 4);
  sides(c, () => {
    fill(c, 'M35 117Q43 153 0 181Q29 134 35 117', ink);
    fill(c, 'M27 115Q13 103 14 126Z', edge);
    trace(c, 'M0 92Q13 104 8 133L0 159', light, 2.3);
  });
  fill(c, 'M0 141Q16 154 14 166L0 182L-14 166Q-16 154 0 141Z',
    grad(c, [0,145], [0,178], ['#8a4b2d','#351d25',ink]));
}
function rocGlow(c: Ctx) {
  city(c, -68, .65, true);
  balance(c, 16, .51, true);
  sides(c, () => {
    fill(c, eyeSlit, '#752912');
    fill(c, ell(47,90,5,7).path, ink);
    glowDot(c, 39, 92, 9, '#ff972a', .2);
  });
}

// 预览与实战用同一批锚点。镜像前先扣掉部件的转轴偏移。
function pair(c: Ctx, socket: Pt, root: Pt, draw: (c: Ctx) => void) {
  sides(c, () => {
    c.translate(socket[0]-root[0], socket[1]-root[1]);
    draw(c);
  });
}
function previewKun(c: Ctx, glow: boolean) {
  (glow ? whaleGlow : whale)(c);
  pair(c, finL, finRoot, glow ? finGlow : fin);
  pair(c, eyeL, [0,0], glow ? eyeGlow : eye);
}
function previewPeng(c: Ctx, glow: boolean) {
  (glow ? rocGlow : roc)(c);
  pair(c, wingL, wingRoot, glow ? wingGlow : wing);
}

// 口腔深处的暗部先画在上下颌之间，波光和弯曲的须板另由口缘受光。
function maw(c:Ctx) {
  const water=c.createLinearGradient(0,-44,0,44);
  for(const [at,color] of [[0,'#b3ffff'],[.08,'#178799'],[.24,'#092436'],[.46,'#090c1d'],[.68,'#071524'],[.89,'#145267'],[1,'#6ce9ff']] as const)
    water.addColorStop(at,color);
  c.fillStyle=water;c.fillRect(-196,-44,392,88);
  for(let i=-39;i<=39;i++) {
    const x=i*5, len=8+7*Math.cos(i*4.1);
    c.beginPath();c.moveTo(x,-44);
    c.quadraticCurveTo(x*.985,-39,x*.97,-34+len);
    c.strokeStyle=i%3 ? '#91fffe88' : '#39c7cc88';
    c.lineWidth=1.7;c.stroke();
  }
}

export const KUNPENG_SPRITES: SpriteDef[] = [
  { id:'fx_whale_throat',w:392,h:88,draw:maw },
  { id:'fx_roc_gold',w:82,h:320,image:'art/bosses/ch3/gold-quill.webp' },
  { id:'fx_roc_star',w:82,h:320,image:'art/bosses/ch3/star-quill.webp' },
  {
    id: 'b_kun_body', w: 520, h: 720, radius: 180, draw: whale,
    image:'art/bosses/ch3/heaven-whale.webp',
    articulate(c,img) {
      // 闭口时天城和眼眶随上颌，鳃褶从吸口红线的同一条边垂下。
      const lip=Math.round(img.height*.81);
      c.drawImage(img,0,0,img.width,lip,-260,-360,520,648);
      c.drawImage(img,0,lip,img.width,img.height-lip,-260,288,520,72);
      balance(c,108,.78,false);
    },
    glow(c) { balance(c,108,.78,true); },
    anchors: {
      finL, eyeL, mouth, blow: [0,113],
      gun1: [-104, 13], gun2: [104, 13], gun3: [-159, 44], gun4: [159, 44], gun5: [-205,261], gun6: [205,261],
    },
  },
  { id: 'b_kun_fin', w: 258, h: 224, radius: 70, draw: fin,
    image:'art/bosses/ch3/crescent-fin.webp', anchors: { root: [94,22] } },
  { id: 'b_kun_eye', w: 76, h: 76, radius: 30, draw: eye,
    image:'art/bosses/ch3/eye.webp' },
  { id: 'b_peng_body', w: 300, h: 380, radius: 90, draw: roc,
    image:'art/bosses/ch3/crowned-roc.webp',
    glow(c) {
      glowDot(c,-26,69,11,'#ff9121',.51);
      glowDot(c,36,69,11,'#ff9121',.51);
    },
    anchors: { wingL, core: [0,136], beak: [0,174] } },
  {
    id: 'b_peng_wing', w: 380, h: 300, radius: 110, draw: wing,
    image:'art/bosses/ch3/pinion.webp',
    articulate(c,img) {
      c.drawImage(img,-188,-118,359,240);
      hub(c,.84,false);
      for(const [x,y] of [guns[0],guns[2]]) rivet(c,x,y,10);
    },
    glow(c) {
      hub(c,.84,true);
      for(const [x,y] of [guns[0],guns[2]]) glowDot(c,x,y,12,'#ffbe44',.66);
    },
    anchors: { root: wingRoot, gun1: guns[0], gun2: guns[1], gun3: guns[2] },
  },
  { id: 'preview_kun', w: 800, h: 740, draw: c => previewKun(c, false), glow: c => previewKun(c, true) },
  { id: 'preview_peng', w: 960, h: 480, draw: c => previewPeng(c, false), glow: c => previewPeng(c, true) },
];

// 翼根和长羽取自鹏的肩甲轮廓。手势先从中间掠到一侧，再把印钉在那一翼上。
function previewWings(c: Ctx, y: number, t: number) {
  c.save();
  c.translate(450, y);
  c.textBaseline = 'middle'; c.textAlign = 'center';
  c.font = 'bold 28px serif';
  c.lineWidth = 8; c.strokeStyle = ink; c.strokeText('横划敌印，封住同侧翼',0,0);
  c.fillStyle = light; c.fillText('横划敌印，封住同侧翼',0,0);
  const target = Math.floor(t / 1.4) % 2 ? 1 : -1;
  for (const d of [-1,1]) {
    const k = d===target ? Math.min(1,t%1.4/.68) : 0;
    c.save(); c.scale(d,1);
    c.translate(274,0);
    c.rotate(.21*k);
    c.beginPath(); c.moveTo(-31,-7); c.quadraticCurveTo(-2,-14,57,-38);
    c.lineTo(30,-7); c.lineTo(49,-12); c.lineTo(17,12); c.lineTo(31,14);
    c.quadraticCurveTo(-13,40,-31,-7);
    c.fillStyle = k===1 ? gold : '#9eacc6'; c.fill();
    c.lineWidth = 4; c.strokeStyle = ink; c.stroke();
    c.beginPath(); c.moveTo(-19,0); c.lineTo(34,-19);
    c.moveTo(-13,6); c.lineTo(14,2); c.lineWidth = 3; c.stroke();
    c.restore();
    c.save(); c.scale(d,1);
    c.beginPath(); c.moveTo(155,0); c.lineTo(223,0);
    c.moveTo(211,-9); c.lineTo(223,0); c.lineTo(211,9);
    c.lineWidth = 8; c.strokeStyle = ink; c.stroke();
    c.lineWidth = 3; c.strokeStyle = gold; c.stroke();
    if (k) {
      c.translate(156+115*k,-16*Math.sin(k*Math.PI));
      c.rotate(Math.PI/4);
      c.fillStyle = '#9c241c'; c.fillRect(-12,-12,24,24);
      c.strokeStyle = light; c.strokeRect(-12,-12,24,24);
      c.fillStyle = gold; c.fillRect(-4,-4,8,8);
    }
    c.restore();
  }
  c.restore();
}

// 三垣择一。外环等于实际停驻半径，战机入圈后金色进度沿环走满才生效。
export function drawSignOffer(c: Ctx, e: Enemy, w: World) {
  const body = e.parent, cue: SignOffer = body?.data.offer;
  if (!body || !cue) return;
  const done = body.data.firstNode != null;
  c.save();
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  for (const n of body.children) {
    if (n.data.bodyPhase !== 'revoke') continue;
    const selected = n === cue.focus;
    const color = ['#ff996f', '#74fbff', '#f4acff'][n.data.sign];
    c.save();
    c.translate(n.x, n.y);
    if (cue.focus && !selected) c.globalAlpha = done ? .27 : .64;
    c.beginPath();
    c.arc(0, 0, SIGN_RADIUS, 0, Math.PI * 2);
    c.fillStyle = color + (selected ? '37' : '0b');
    c.fill();
    c.lineWidth = 8; c.strokeStyle = '#0c0a20a0'; c.stroke();
    c.lineWidth = selected ? 5 : 3; c.strokeStyle = color; c.stroke();
    if (selected) {
      c.save();
      c.rotate(w.t * 1.6);
      for (let j = 0; j < 4; j++) {
        c.beginPath(); c.moveTo(-11, -111); c.lineTo(0, -99); c.lineTo(11, -111);
        c.strokeStyle = light; c.stroke();
        c.rotate(Math.PI / 2);
      }
      c.restore();
      if (cue.progress || done) {
        c.beginPath();
        c.arc(0, 0, SIGN_RADIUS - 8, -Math.PI / 2, Math.PI * 2 * ((done ? 1 : cue.progress) - .25));
        c.lineWidth = 10; c.strokeStyle = ink; c.stroke();
        c.lineWidth = 6; c.strokeStyle = light; c.stroke();
      }
    }
    if (done && selected) {
      c.beginPath(); c.moveTo(-29, 0); c.lineTo(-8, 21); c.lineTo(34, -20);
      c.strokeStyle = ink; c.lineWidth = 16; c.stroke();
      c.strokeStyle = light; c.lineWidth = 9; c.stroke();
    }
    c.translate(0, -169);
    if (Math.abs(n.x - w.player.x) < 146 && Math.abs(n.y - 169 - w.player.y) < 80) c.globalAlpha *= .42;
    c.beginPath();
    c.moveTo(-95, -46); c.lineTo(95, -46); c.lineTo(110, -31); c.lineTo(110, 29);
    c.lineTo(94, 45); c.lineTo(-94, 45); c.lineTo(-110, 29); c.lineTo(-110, -31); c.closePath();
    c.fillStyle = '#131022ef'; c.fill();
    c.strokeStyle = selected ? light : color; c.lineWidth = selected ? 5 : 2; c.stroke();
    c.font = 'bold 35px serif'; c.fillStyle = color; c.fillText(n.data.weakLabel, 0, -17);
    c.font = 'bold 27px serif'; c.fillStyle = light; c.fillText(n.data.benefit, 0, 20);
    c.restore();
  }
  const y = e.y + 189;
  // 先让飞行员看清选印操作，驻足查看时才示范化鹏后的回击。
  if (!done && e.age > 2.4 && Math.abs(w.player.y-y-82)>75) previewWings(c,y+82,e.age-2.4);
  c.translate(450, y);
  c.font = 'bold 33px serif';
  const width = c.measureText(cue.prompt).width / 2 + 74;
  if (Math.abs(w.player.x - 450) < width) c.globalAlpha = Math.min(1, .36 + Math.abs(w.player.y - y) / 125);
  c.fillStyle = grad(c, [-width, 0], [width, 0], ['#110f2200', '#110f22f0', '#110f22f0', '#110f22f0', '#110f2200']);
  c.fillRect(-width, -32, width * 2, 64);
  c.fillStyle = cue.focus ? '#baffd3' : light;
  c.fillText(cue.prompt, 0, 0);
  c.restore();
}
