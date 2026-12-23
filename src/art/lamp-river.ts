// 灯河锁名。宝塔用悬着铜环的三层飞檐，蜃开壳露玉鳃，姓名珠中收着一盏船灯。
import { body, ell, rrect, TONE, type Ctx } from './b2_helpers';
import { brushStroke, dryBrush, glowDot, goldTrim, inkOutline, PAL, type Pt } from './style';
import type { SpriteDef } from './types';

const ink = '#081820', sun = '#fff1b2', jade = '#64dcd0', brass = PAL.gold;
const tile = ['#8fb1a6','#336269','#142d39','#08151f'];
const bronze = ['#fff3a7','#d99848','#75391f','#3a2022','#e7a85a'];
const celadon = ['#fff7d9','#cddbb9','#629d94','#2b575d','#142931'];
const silk = ['#ff9947','#bf381c','#62121d','#210f17'];
type Surface = string | Path2D;
type Paint = string | CanvasGradient;

function shade(c: Ctx, from: Pt, to: Pt, colors: string[]) {
  const g = c.createLinearGradient(...from, ...to);
  colors.forEach((color, i) => g.addColorStop(i/(colors.length-1), color));
  return g;
}
function paint(c: Ctx, surface: Surface, color: Paint, edge = 0) {
  const p = typeof surface === 'string' ? new Path2D(surface) : surface;
  c.fillStyle = color;
  c.fill(p);
  if (edge) inkOutline(c, p, edge, ink);
  return p;
}
function line(c: Ctx, surface: Surface, color: Paint, width: number) {
  c.save();
  c.lineCap = c.lineJoin = 'round';
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke(typeof surface === 'string' ? new Path2D(surface) : surface);
  c.restore();
}
function mirror(c: Ctx, paintSide: () => void) {
  for (const side of [1,-1]) {
    c.save();
    c.scale(side,1);
    paintSide();
    c.restore();
  }
}
function pin(c: Ctx, x: number, y: number, r: number) {
  paint(c, ell(x,y,r).path, shade(c, [x,y-r], [x,y+r], bronze), 1.4);
}
function ring(c: Ctx, [x,y]: Pt, r: number) {
  const p = ell(x,y,r).path;
  line(c,p,ink,r*.83);
  line(c,p,shade(c,[x,y-r],[x,y+r],bronze),r*.5);
  line(c,p,sun,1);
}
function lamp(c: Ctx, x: number, y: number, size: number, glow: boolean) {
  c.save();
  c.translate(x,y);
  c.scale(size,size);
  if (glow) {
    paint(c, ell(0,0,7,10).path, '#e87118');
    glowDot(c, -2,-1,7,'#ffa947',.21);
  } else {
    line(c, 'M0 -22V21', ink, 5);
    line(c, 'M0 -20V21', brass, 2.5);
    paint(c, ell(0,0,12,14).path, shade(c, [-10,-10], [10,10], silk), 2.2);
    paint(c, ell(0,0,8,12).path, shade(c, [0,-11], [0,12], ['#ec6128','#ffe985','#ff9429']), 1);
    line(c, 'M-11 -5H11M-12 0H12M-11 5H11', '#7b2c1ba6', 1.4);
    line(c, 'M-7 -12H7M-7 12H7', brass, 3);
    line(c, 'M-2 20L-4 30M2 20L4 30M0 19V31', PAL.cinnabar, 2.6);
  }
  c.restore();
}

// 锁与船桩的轮廓分开。铜梁、朱漆锁身、透光钥孔，破锁之后整个组件消失。
const keyhole = 'M-2 7A6 6 0 1 1 2 7L5 17H-5Z';
function lock(c: Ctx) {
  const hook = 'M-16 -3V-13A16 15 0 0 1 16 -13V-3';
  line(c, hook, ink, 10);
  line(c, hook, shade(c, [-17,-12], [17,-12], bronze), 6);
  line(c, hook, sun, 1.5);
  const seal = paint(c, 'M-27 -9Q0 -16 27 -9Q34 5 25 20L12 18Q0 38 -12 18L-25 20Q-34 5 -27 -9Z',
    shade(c, [0,-14], [0,25], silk), 4);
  goldTrim(c, seal, 2.1);
  mirror(c, () => {
    line(c, 'M23 -3Q13 -7 15 3C17 11 24 4 19 1M13 12H22', brass, 2.3);
    pin(c,23,-8,2.2);
  });
  goldTrim(c, paint(c, 'M0 -11L16 3L0 23L-16 3Z', ink, 2), 1.7);
  paint(c, keyhole, sun);
}

// 檐面是一张图，三层各有自己的挂点和缩放。中轴始终完整，拆一层就显露一截藏契卷轴。
const chains: Pt[] = [[-88,29],[88,29],[0,32]];
const tiers: Pt[] = [[0,92],[0,12],[0,-68]];
const sizes = [1,.84,.68];
const lamps: Pt[] = [[-117,3],[117,3]];
const roof = 'M-135 -45Q-126 -23 -73 -39L-36 -54Q0 -47 36 -54L73 -39Q126 -23 135 -45Q129 -20 96 -12Q0 3 -96 -12Q-129 -20 -135 -45Z';
function tier(c: Ctx) {
  paint(c, 'M-92 -16H92L80 40H-80Z', shade(c, [0,-10], [0,43], ['#24151a','#9e3826','#461419']), 4);
  const window = shade(c, [0,-6], [0,27], ['#e8792d','#fff098','#e4a648']);
  mirror(c, () => {
    c.fillStyle = window;
    for (let i=0; i<6; i++) c.fillRect(13+i*10,-3,7,26);
    line(c, 'M8 4H74M8 17H74', '#743416', 2.5);
    for (const x of [9,42,74]) {
      c.save(); c.translate(x,0);
      body(c, rrect(-4,-14,8,47,1.5), TONE.lacquer, {line:1.5,bev:1});
      line(c, 'M-1 -9V24', '#ee5e28', 2);
      line(c, 'M-6 1H6M-6 23H6', brass, 2);
      c.restore();
    }
  });
  const base = paint(c, 'M-102 22Q0 29 102 22L87 42Q0 52 -87 42Z', shade(c, [0,22], [0,44], tile), 4);
  goldTrim(c, base, 1.8);
  for (let x=-72; x<=72; x+=12) {
    c.save(); c.translate(x,-.0005*x*x);
    line(c, 'M-3 31L2 35L-2 40', brass, 1.4);
    c.restore();
  }
  const eaves = paint(c, roof, shade(c,[0,-54],[0,-6],tile),4);
  c.save();
  c.clip(eaves);
  dryBrush(c, eaves, [-135,-54,270,60], sun, {angle:1.4,len:12,alpha:.22,count:266});
  for (let x=-12; x<=12; x++) {
    const rib = new Path2D();
    rib.moveTo(x*2.8,-54);
    rib.quadraticCurveTo(x*5,-24,x*10.6,-8-.088*x*x);
    line(c,rib,ink,4);
    line(c,rib,'#70a699',1.6);
  }
  c.restore();
  goldTrim(c, new Path2D('M-134 -43Q-127 -17 -89 -13Q0 0 89 -13Q127 -17 134 -43M-47 -57Q0 -44 47 -57'), 2.7);
  mirror(c, () => {
    paint(c, 'M86 -31Q120 -38 126 -54L131 -34Q114 -24 86 -31Z', shade(c,[115,-51],[121,-25],bronze), 1.9);
    line(c, 'M50 -47L95 -31L125 -39', '#e4b75b', 2.5);
    pin(c,103,-25,4);
  });
  for (const p of lamps) lamp(c,...p,1,false);
  for (const p of chains) ring(c,p,10);
}
function tierGlow(c: Ctx) {
  c.fillStyle='#d18036';
  for (let x=13; x<=63; x+=10) for (const side of [-1,1]) c.fillRect(side*x,6,side*6,10);
  for (const p of lamps) lamp(c,...p,1,true);
}
function pagoda(c: Ctx) {
  // 塔刹与水下的镇锁钟形在楼层脱落后保持直立。
  body(c, rrect(-45,-110,90,237,7), TONE.night, {line:4,bev:6});
  body(c, rrect(-28,-105,56,222,6), TONE.paper, {line:3,bev:4,angle:0});
  mirror(c, () => {
    line(c,'M36 -107V118',ink,10);
    line(c,'M36 -107V118',brass,4.5);
    line(c,'M21 -98V113',PAL.cinnabar,1.6);
    for (let i=0; i<10; i++) ring(c, [37, i*21-93], 6.5);
  });
  contractSeal(c);
  paint(c, 'M-52 -104Q-26 -108 -12 -122L0 -148L12 -122Q26 -108 52 -104L42 -95H-42Z', shade(c,[0,-132],[0,-96],tile), 3);
  goldTrim(c, new Path2D('M-53 -107Q0 -90 53 -107M0 -153V-118M-10 -132H10M-14 -124H14'), 3);
  pin(c,0,-145,8);
  const bell = paint(c,'M-47 108Q-63 121 -61 136Q0 157 61 136Q63 121 47 108Z', shade(c,[0,108],[0,146],bronze), 4);
  goldTrim(c,bell,2.1);
  mirror(c, () => {
    pin(c,38,130,5.5);
    brushStroke(c,[[62,148],[43,153],[17,152]],.6,3,'#7cc9c4');
  });
  ring(c,[0,133],15);
}
function contractSeal(c:Ctx) {
  // 原契从上到下印着「名归其主」。上、中、下三层分别遮住一、二、一字。
  const contract = [
    'M-3 -16L-13 -7M-7 -12H11Q4 -1 -14 4M-7 -7L-2 -3M-5 2H12V14H-5Z',
    'M-14 -9V4M-7 -15V2Q-7 11 -14 14M-1 -12H12V13H-2M-1 0H11',
    'M-14 -10H14M-8 -15V7M8 -15V7M-7 -5H7M-7 1H7M-16 7H16M-6 10L-13 15M6 10L13 15',
    'M-3 -16L2 -12M-13 -8H13M0 -8V13M-10 2H10M-16 13H16',
  ];
  for (const [i,glyph] of contract.entries()) {
    c.save(); c.translate(0,-72+i*51);
    const mark = paint(c, rrect(-19,-20,38,40,4).path, '#9b3227');
    dryBrush(c,mark,[-19,-20,38,40],sun,{count:70,len:5,alpha:.17,seed:17*i});
    line(c, glyph, sun, 3.3);
    c.restore();
  }
}
function pagodaGlow(c: Ctx) {
  glowDot(c,0,-145,10,'#fe8738',.3);
  glowDot(c,0,133,14,'#68cecc',.17);
}

// 透明的壳与鳃上的轴心严格重合，掀起和压扁外壳时也只看见一枚铜钉。
const shellL: Pt = [-139,-8], root: Pt = [90,0];
const head: Pt = [0,27], pearl: Pt = [0,185];
const hinge: Pt = [-48,74], upperLamp: Pt = [-47,-67];

// 扇贝是沿铰轴放射的九瓣螺钿，瓣间压金丝，外唇保留深色海绿和不等深的缺口。
const lobes = 9;
function lip(t: number, scale: number): Pt {
  const a = (t/lobes-.5)*2.76;
  return [90-Math.cos(a)*196*scale, 146*Math.sin(a)*scale];
}
function scallops(scale: number) {
  const p = new Path2D();
  p.moveTo(...lip(0,scale*.94));
  for (let i=0; i<lobes; i++) p.quadraticCurveTo(...lip(i+.5,scale*1.15), ...lip(i+1,scale*.94));
  return p;
}
function shell(c: Ctx) {
  const fan = scallops(1);
  fan.quadraticCurveTo(135,0,...lip(0,.94));
  paint(c,fan,shade(c,[-70,-122],[58,145],tile),4);
  goldTrim(c,fan,2.2);
  for (let i=0; i<lobes; i++) {
    const p = new Path2D();
    p.moveTo(90,0);
    p.lineTo(...lip(i,.8));
    p.quadraticCurveTo(...lip(i+.5,1.035),...lip(i+1,.8));
    p.closePath();
    const colors = i%2
      ? ['#23444d','#4f9696','#e7e8c1','#a7c8b6','#466b76']
      : ['#355d61','#b0d4b8','#fff3cb','#e0b993','#577676'];
    paint(c,p,shade(c,lip(i,.69),lip(i+1,.69),colors),2.2);
    const crest = new Path2D();
    crest.moveTo(85,0);
    crest.quadraticCurveTo(...lip(i+.33,.68),...lip(i+.45,.88));
    line(c,crest,'#fff6ce98',2);
    const seam = new Path2D();
    seam.moveTo(85,0);
    seam.lineTo(...lip(i,.94));
    goldTrim(c,seam,1.6);
    pin(c,...lip(i+.5,.965),4);
  }
  dryBrush(c,fan,[-108,-153,192,306],sun,{count:470,len:23,angle:-.17,alpha:.2});
  for (const k of [.37,.52,.68,.75]) line(c,scallops(k),'#214e5859',1.6);
  goldTrim(c,scallops(.85),2);
  const inlay = scallops(.41);
  inlay.lineTo(106,0);
  inlay.closePath();
  paint(c,inlay,shade(c,[0,-54],[30,56],['#8cd8b5','#397a7c','#123643']),3);
  goldTrim(c,inlay,2.4);
  dryBrush(c,inlay,[0,-52,90,122],sun,{count:127,len:12,alpha:.22,angle:.3});
  line(c,'M60 -56Q35 -31 56 -12M63 51Q36 27 52 18Q68 10 59 26M52 -43Q31 -27 45 -9M21 0Q52 -21 64 7',brass,2.2);
  ripple(c,19,-2,.49,-.1);
  paint(c,'M84 -43Q66 -14 62 0Q66 14 84 43L112 17V-17Z',shade(c,[74,-34],[92,37],bronze),3);
  ring(c,root,15);
  pin(c,...root,7);
  ring(c,upperLamp,17);
  paint(c,ell(...upperLamp,13).path,ink);
  lamp(c,...upperLamp,.65,false);
  ring(c,hinge,18);
  paint(c,ell(...hinge,13).path,ink);
  ring(c,hinge,10);
}
function shellGlow(c: Ctx) {
  lamp(c,...upperLamp,.65,true);
  line(c,ell(...hinge,17).path,'#b3682a',2.2);
  line(c,scallops(.84),'#58877b',2);
  glowDot(c,...root,11,'#5ac0bf',.25);
}

function ripple(c: Ctx, x: number, y: number, scale: number, angle: number) {
  c.save(); c.translate(x,y); c.rotate(angle); c.scale(scale,scale);
  const w = 'M0 0C27 7 30 -16 45 -5Q53 4 42 7Q34 8 38 2M11 4Q23 5 31 1Q32 20 58 8M38 14Q50 19 70 3';
  line(c,w,'#305758',4);
  line(c,w,'#f8eab7',1.7);
  c.restore();
}
function mantle(c: Ctx) {
  mirror(c, () => {
    // 开壳后保留三条水袖和露出的鳃骨，断壳一侧仍能看见完整躯干。
    for (let i=0; i<3; i++) {
      c.save();
      c.translate(-11*i,-32*i);
      const silkFin = paint(c, 'M31 19Q113 -17 131 29C159 83 103 104 169 126Q137 132 121 112Q95 85 31 95Z',
        shade(c,[78,18],[101,123],['#acd8b8','#508886','#1e4949','#699989']), 3.5);
      dryBrush(c,silkFin,[52,21,114,99],sun,{angle:.7,count:116,alpha:.16});
      goldTrim(c,silkFin,1.4);
      ripple(c,91,66,.84,.64);
      c.restore();
    }
  });
  const crest = paint(c,'M0 -144Q26 -145 33 -123Q104 -130 110 -77Q182 -44 158 10Q177 84 104 89Q50 143 0 118Q-50 143 -104 89Q-177 84 -158 10Q-182 -44 -110 -77Q-104 -130 -33 -123Q-26 -145 0 -144Z',
    shade(c,[0,-144],[0,124],['#d1d3ac','#477c78','#132b34','#111e27','#5d945f']),4);
  goldTrim(c,crest,2.1);
  c.save();
  c.clip(crest);
  for (let i=-6;i<=6;i++) {
    c.save(); c.translate(0,14); c.rotate(i*.263);
    paint(c,'M0 14Q-24 -118 -20 -123Q-6 -163 7 -148Q25 -137 0 14',
      shade(c,[-17,-103],[21,-97],['#193739','#95b691','#ebe4ba','#618b83','#183343']),2);
    line(c,'M0 0L-8 -135',brass,1.5);
    c.restore();
  }
  dryBrush(c,crest,[-160,-151,320,280],sun,{angle:-1.14,count:661,alpha:.2});
  c.restore();
  mirror(c, () => {
    const guard = paint(c,'M25 -67Q93 -99 141 -32Q156 63 111 74L94 59Q100 -30 25 -67Z',
      shade(c,[100,-66],[141,49],bronze),4);
    dryBrush(c,guard,[25,-85,137,159],sun,{count:215,angle:.58,len:24,alpha:.21});
    // 铜弧托起三层青瓷鳞片，开壳后显出深色缝隙。
    for (let k=0; k<3; k++) {
      c.save(); c.translate(-15*k,-16*k);
      const plate = paint(c, 'M71 -31Q97 -55 124 -19C112 -19 108 -7 108 12Q82 3 71 -31Z',
        shade(c,[104,-39],[94,8],celadon),2.3);
      goldTrim(c,plate,1.4);
      line(c,'M83 -20Q90 -28 103 -21',sun,1.7);
      c.restore();
    }
    ripple(c,101,14,.61,.57);
    body(c,ell(-shellL[0],shellL[1],24),TONE.iron,{line:3,bev:3,wear:.7});
    ring(c,[-shellL[0],shellL[1]],15);
    pin(c,-shellL[0],shellL[1],7);
    for (let i=0; i<3; i++) {
      c.save(); c.translate(0,i*26);
      const gill = paint(c,'M36 46Q128 56 150 25Q142 70 36 91Z',shade(c,[78,30],[84,77],celadon),3);
      goldTrim(c,gill,1.3);
      line(c,'M59 72Q110 64 136 47',jade,2);
      c.restore();
    }
  });
  // 卷须托住实珠。珠子脱开后，两个空钩留在原处。
  mirror(c, () => {
    const lip = paint(c,'M66 80Q97 123 36 145Q46 129 21 107L15 73Z',shade(c,[71,97],[21,142],bronze),3.5);
    line(c,'M74 91Q76 124 41 141',sun,2);
    goldTrim(c,lip,1.6);
  });
  paint(c,'M-49 73Q0 56 49 73Q47 110 0 136Q-47 110 -49 73Z',shade(c,[0,71],[0,134],tile),3);
  goldTrim(c,new Path2D('M-45 88Q0 165 45 88'),2);
  lamp(c,0,-91,1.24,false);
}
function mantleGlow(c: Ctx) {
  mirror(c, () => {
    line(c,'M59 72Q110 64 136 47M59 98Q110 90 136 73M59 124Q110 116 136 99','#559d92',1.6);
    glowDot(c,-shellL[0],shellL[1],10,'#548780',.2);
  });
  lamp(c,0,-91,1.24,true);
}

// 鱼龙首用瓷白长吻、分叉角、铜须，眼眶与青璃的玉面同色。所有胡须随颈部转动。
const socket = 'M11 -12Q29 -25 52 -23Q44 3 16 1Z';
function dragon(c: Ctx) {
  mirror(c, () => {
    const horn = paint(c, 'M30 -26Q37 -55 68 -76L59 -52L80 -64Q71 -37 40 -29Z',
      shade(c,[52,-74],[62,-32],bronze),3);
    goldTrim(c,horn,1.4);
    for (let i=0;i<3;i++) {
      c.save();
      c.translate(0,i*18);
      paint(c,'M25 -25Q64 -16 85 -39L74 -8Q60 13 27 16Z',shade(c,[53,-30],[66,7],celadon),2.6);
      line(c,'M47 -12Q64 -11 77 -24',sun,1.4);
      c.restore();
    }
  });
  const face = paint(c,'M0 -60Q59 -57 59 -14Q62 15 40 32Q36 70 0 72Q-36 70 -40 32Q-62 15 -59 -14Q-59 -57 0 -60Z',
    shade(c,[0,-51],[0,65],celadon),4);
  dryBrush(c,face,[-50,-64,100,130],sun,{count:194,len:13,alpha:.21,angle:.35});
  mirror(c, () => {
    paint(c,socket,ink,3);
    const iris = ell(32,-11,9,10).path;
    paint(c,iris,'#f6b343');
    paint(c,ell(30,-9,4,7).path,ink);
    paint(c,ell(34,-14,2.5).path,sun);
    line(c,'M23 6Q44 7 52 -15',brass,2);
    const brow = paint(c,'M3 -30C32 -46 62 -24 72 -49Q69 -24 49 -25Q21 -21 6 -7Z',
      shade(c,[36,-42],[42,-16],bronze),2);
    goldTrim(c,brow,1.3);
    pin(c,53,5,6);
    line(c,'M55 13Q53 24 39 27M62 20Q57 30 45 34',sun,1.6);
    line(c,'M46 4Q43 16 20 16M48 10Q44 23 26 23', '#bda470',1.7);
  });
  paint(c,'M-16 -30L0 -57L16 -30L0 -5Z', shade(c,[-10,-46],[12,-17],tile),2.5);
  ring(c,[0,-33],11);
  pin(c,0,-33,7);
  const nose = paint(c,'M0 -14Q17 17 36 28Q50 51 21 52Q0 47 -21 52Q-50 51 -36 28Q-17 17 0 -14Z',
    shade(c,[0,8],[0,61],celadon),2.5);
  dryBrush(c,nose,[-33,0,66,48],sun,{count:105,angle:-.3,alpha:.22,len:9});
  mirror(c, () => {
    line(c,'M0 12Q8 6 12 14M1 20Q14 14 21 22', '#ae9266',1.6);
    line(c,'M0 10Q8 4 12 12M1 18Q14 12 21 20', '#f9edc0',1.3);
    paint(c, ell(17,32,7,4,-.52).path,ink,1.5);
    const whisker = 'M23 44C50 29 54 74 76 41Q86 25 75 10';
    line(c,whisker,ink,6.5);
    line(c,whisker,brass,3.5);
    brushStroke(c,[[25,43],[48,47],[63,52],[78,38]],2,.5,sun);
    line(c,'M26 53Q34 68 69 67',ink,4);
    line(c,'M26 53Q34 68 69 67',brass,2.1);
    paint(c,'M19 55L16 68L26 55Z',sun,1.5);
  });
  paint(c,'M-10 60L0 53L10 60L0 68Z',jade);
}
function dragonGlow(c: Ctx) {
  mirror(c, () => {
    glowDot(c,35,-12,8,'#ff932e',.23);
  });
  glowDot(c,0,-33,9,'#4bb9a6',.21);
  glowDot(c,0,60,14,'#46cdc0',.2);
}

function namePearl(c: Ctx) {
  const p = ell(0,0,43).path;
  const g = c.createRadialGradient(-18,-23,2,0,0,43);
  g.addColorStop(0,'#fffadc');
  g.addColorStop(.33,'#a0efdb');
  g.addColorStop(.65,'#3caaa7');
  g.addColorStop(.86,'#184b65');
  g.addColorStop(1,'#163144');
  paint(c,p,g,5);
  goldTrim(c,p,2.3);
  line(c, 'M-36 3Q-28 39 8 37Q25 34 32 20M29 -21Q17 -34 3 -35', '#fff3cf', 3);
  line(c, 'M-32 2Q-20 -24 -3 -22Q16 -23 27 -6', '#409698',1.8);
  paint(c, ell(-22,-23,9,4,-.68).path, '#fffde2');
  paint(c, ell(20,20,3).path, '#f2db8c');
  paint(c, ell(0,0,23).path,'#1a3847',1.8);
  ring(c,[0,0],23);
  lamp(c,0,-2,1.03,false);
}
function pearlGlow(c: Ctx) {
  lamp(c,0,-2,1.03,true);
  glowDot(c,-22,-23,12,'#8cece1',.28);
  line(c, 'M-36 3Q-28 39 8 37Q25 34 32 20', '#59bbb1', 2);
}

// 虚珠没有灯芯，连边缘都是断开的，中央直接透出河面。
function ghost(c: Ctx) {
  const arc = 'M-39 -9A40 40 0 0 1 16 -37M25 -31A40 40 0 0 1 33 23M24 32A40 40 0 0 1 -40 1';
  line(c,arc,ink,9);
  line(c,arc,'#b4b3eb',4);
  line(c,'M-32 -6A32 32 0 0 1 8 -31M24 19A31 31 0 0 1 -15 27','#76bab3',2.5);
  paint(c,ell(-23,-26,9,4,-.66).path,'#eadafc');
  paint(c,ell(31,25,3).path,'#fed5d9');
}

function assembled(c: Ctx, glow: boolean) {
  c.save();
  c.translate(0,-34);
  (glow ? mantleGlow : mantle)(c);
  mirror(c, () => {
    c.translate(shellL[0]-root[0],shellL[1]-root[1]);
    (glow ? shellGlow : shell)(c);
  });
  c.save(); c.translate(...head);
  (glow ? dragonGlow : dragon)(c);
  c.restore();
  c.translate(...pearl);
  (glow ? pearlGlow : namePearl)(c);
  c.restore();
}
function tower(c: Ctx, glow: boolean) {
  (glow ? pagodaGlow : pagoda)(c);
  for (let i=2; i>=0; i--) {
    c.save();
    c.translate(...tiers[i]);
    c.scale(sizes[i],sizes[i]);
    (glow ? tierGlow : tier)(c);
    c.restore();
  }
}

export const RIVER_BOSSES: SpriteDef[] = [
  {
    id: 'm_pagoda', w: 144, h: 376, radius: 63, draw: pagoda, glow: pagodaGlow,
    image:'art/bosses/ch2/steeple.webp',
    articulate(c,img) {
      c.drawImage(img,-93,-185,186,345);
      contractSeal(c);
    },
    anchors: {
      tier1: tiers[0], tier2: tiers[1], tier3: tiers[2], core: [0,133],
      gun1: [-117,95], gun2: [117,95], gun3: [-98,15], gun4: [98,15], gun5: [-80,-66], gun6: [80,-66],
    },
  },
  {
    id: 'm_pagoda_tier', w: 368, h: 138, radius: 50, draw: tier,
    image:'art/bosses/ch2/eave.webp',
    articulate(c,img) {
      c.drawImage(img,-184,-68,368,130);
      for(const p of chains) ring(c,p,9);
    },
    glow(c) {
      for(const side of [-1,1]) glowDot(c,side*147,34,13,'#ff4b16',.42);
    },
    anchors: { chainL: chains[0], chainR: chains[1], chain: chains[2] },
  },
  { id: 's2_lock', w: 68, h: 68, radius: 18, draw: lock,
    image:'art/bosses/ch2/padlock.webp',
    glow(c) { glowDot(c,0,4,7,'#ffc65c',.61); } },
  {
    id: 'b_mirage_body', w: 376, h: 318, radius: 110, draw: mantle,
    image:'art/bosses/ch2/mantle.webp',
    anchors: { shellL, pearl, head },
  },
  {
    id: 'b_mirage_shell', w: 296, h: 328, radius: 100, draw: shell,
    image:'art/bosses/ch2/valve.webp',
    anchors: { root:[135,0], hinge:[1,70], gun1:[-2,-80], gun2:[1,70] },
    glow(c) {
      glowDot(c,-2,-80,15,'#70cafa',.19);
      glowDot(c,1,70,17,'#dd71fa',.24);
    },
  },
  { id: 'b_mirage_pearl', w: 100, h: 100, radius: 40, draw: namePearl,
    image:'art/bosses/ch2/river-pearl.webp' },
  { id: 'b_mirage_ghost', w: 92, h: 92, radius: 40, draw: ghost },
  { id: 'b_mirage_head', w: 282, h: 262, radius: 60, draw: dragon,
    image:'art/bosses/ch2/sea-lord.webp',
    anchors: { mouth:[0,60], neck:[0,-56] },
    glow(c) { for(const side of [-1,1])glowDot(c,35*side,-4,11,'#11e7ff',.66); } },
  { id: 'preview_mirage', w: 760, h: 440, draw: c=>assembled(c,false), glow: c=>assembled(c,true) },
  { id: 'preview_pagoda', w: 300, h: 340, draw: c=>tower(c,false), glow: c=>tower(c,true) },
];
