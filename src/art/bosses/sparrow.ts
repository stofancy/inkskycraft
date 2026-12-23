// 铜雀的分件贴图。图在 public/art/bosses/ch1/tongque/，战场底图由 r.pictures 按需加载，不登记在这里。
// 每件的原点就是它的转轴：身体在胸口锁眼，翅膀在翼根铜扣，尾屏在扇心，铜羽在镜心。
import type { SpriteDef } from '../types';

const piece = (name: string) => 'art/bosses/ch1/tongque/' + name + '.webp';
type Ctx = CanvasRenderingContext2D;

/** 一团由亮到暗的光，画在发光层上。 */
function ember(c: Ctx, x: number, y: number, rx: number, ry: number, core: string, rim: string) {
  c.save();
  c.translate(x, y); c.scale(rx, ry);
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, core); g.addColorStop(.45, rim); g.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = g; c.fillRect(-1, -1, 2, 2);
  c.restore();
}

/** 身体上几个要紧的位置，单位与原点同 boss-sparrow-body。 */
export const BODY = { gem: [0, -120], heart: [0, 0], beak: [0, 138], eyes: [21.5, 71], shoulder: [68, -9], tail: [0, -36] } as const;
/** 翼根挂铜锁的地方和六片翼尖，相对翼根铜扣，右翼。 */
export const WING = { lock: [27, -13], tips: [[202, -87], [197, -45], [187, -2], [159, 74], [147, 132], [73, 115]] } as const;
/** 尾屏上七只铜镜，相对扇心。 */
export const TAIL_EYES = [[-77, -17], [-66, -45], [-37, -65], [0, -84], [37, -65], [66, -45], [77, -17]] as const;
/** 铜羽从镜心到羽尖有多长。 */
export const PLUME = { tip: 218 } as const;
/** 铜羽上那面镜子：镜心在图上的位置，和半宽、半高各占整张图多少。 */
export const FACE = { u: .501, v: .3685, ru: .2505, rv: .1645 } as const;

/** 门扇浮雕那一块，锁眼在 (450, 378)。烘成上下两片，锁眼都贴着顶边，铜绿就能从锁眼往外褪。 */
export const RELIEF = { x: 450, y: 378, w: 852, up: 366, down: 258 } as const;
const GATE_W = 900, GATE_H = 1350;

export const SPARROW_PARTS: SpriteDef[] = [
  {
    id: 'boss-sparrow-body', w: 204.8, h: 382, radius: 58, image: piece('body'), pivot: [0, 13], albedoScale: 1.8,
    glow(c) {
      const y = 13;
      ember(c, BODY.gem[0], BODY.gem[1] + y, 11, 14, '#e8ffd0', '#46d98a');
      for (const s of [-1, 1]) ember(c, s * BODY.eyes[0], BODY.eyes[1] + y, 12, 8, '#fff3b0', '#ff7a12');
    },
  },
  {
    id: 'boss-sparrow-wing', w: 267.5, h: 273.4, radius: 30, image: piece('wing'), pivot: [-95.6, -22.4], albedoScale: 1.6,
    glow(c) { ember(c, -95.6 + WING.lock[0], -22.4 + WING.lock[1], 24, 17, '#ffd2a0', '#ff2a10'); },
  },
  {
    id: 'boss-sparrow-tail', w: 336.9, h: 175.7, radius: 30, image: piece('tail'), pivot: [0, 62.2], albedoScale: 1.8,
    glow(c) { for (const [x, y] of TAIL_EYES) ember(c, x, y + 62.2, 11, 11, '#f4ffd8', '#58e08c'); },
  },
  // 羽的中上部嵌着一面暗铜镜，原点在镜心。发光层只在光照上去时用。
  {
    id: 'boss-sparrow-plume', w: 146.9, h: 345, radius: 30, image: piece('feather'), pivot: [.1, -45.4], albedoScale: 1.5,
    glow(c) { ember(c, 0, -45.4, 40, 62, '#fff6d8', '#e0a94a'); },
  },
  // 镜子里的铜雀：两翼齐全、只剩右翼，第三格是镜面上那道斜高光。
  {
    id: 'boss-sparrow-reflection', w: 135, h: 95, frames: 3, image: piece('reflection'), albedoScale: 1.6,
    articulate(c, img, f) {
      if (f < 2) { c.drawImage(img, 0, f * img.height / 2, img.width, img.height / 2, -67.5, -47.5, 135, 95); return; }
      const g = c.createLinearGradient(-60, 0, 60, 0);
      for (const [k, a] of [[.12, 0], [.3, .5], [.42, .85], [.47, .1], [.56, 0], [.64, .5], [.7, 0]]) g.addColorStop(k, `rgba(255,232,186,${a})`);
      c.fillStyle = g; c.fillRect(-60, -47.5, 120, 95);
    },
  },
  // 三格：整把锁、崩断后的锁身、飞出去的锁梁。
  {
    id: 'boss-sparrow-lock', w: 46.4, h: 62, frames: 3, image: piece('lock'), albedoScale: 2.6,
    articulate(c, img, f) {
      const cut = .387, y0 = f === 1 ? cut : 0, y1 = f === 2 ? cut + .012 : 1;
      c.drawImage(img, 0, y0 * img.height, img.width, (y1 - y0) * img.height, -23.2, -31 + y0 * 62, 46.4, (y1 - y0) * 62);
    },
  },
  { id: 'boss-sparrow-gate', w: GATE_W, h: GATE_H, image: piece('gate') },
  {
    id: 'boss-sparrow-relief', w: RELIEF.w, h: RELIEF.up, frames: 2, image: piece('gate'),
    articulate(c, img, f) {
      const k = img.width / GATE_W, x = RELIEF.x - RELIEF.w / 2, h = f ? RELIEF.down : RELIEF.up;
      const y = f ? RELIEF.y : RELIEF.y - h;
      c.save();
      if (!f) c.scale(1, -1);
      c.drawImage(img, x * k, y * k, RELIEF.w * k, h * k, -RELIEF.w / 2, f ? -RELIEF.up / 2 : RELIEF.up / 2 - h, RELIEF.w, h);
      c.restore();
    },
  },
  // 石板上的三道爪痕，横着画，用的时候拉到要的长度。暗的是沟，右下沿那条亮边是翻起来的石茬。
  {
    id: 'boss-sparrow-scar', w: 200, h: 44,
    draw(c) {
      for (const [y, wide, from, to] of [[-13, 3.4, -78, 88], [0, 5.4, -96, 97], [13, 3, -66, 80]]) for (const lip of [1, 0]) {
        c.fillStyle = lip ? 'rgba(244,240,230,.75)' : 'rgba(62,60,66,.82)';
        c.beginPath(); c.moveTo(from, y + lip * 2);
        for (const s of [-1, 1]) for (let i = 0; i <= 20; i++) {
          const u = s < 0 ? i / 20 : 1 - i / 20, body = Math.sin(Math.PI * Math.min(1, u * 1.35 + .05)) ** .5 || 0;
          c.lineTo(from + (to - from) * u, y + lip * 2 + s * wide * .5 * body * (.75 + .25 * Math.sin(i * 2.7 + y)) + 1.4 * Math.sin(u * 9 + y));
        }
        c.closePath(); c.fill();
      }
    },
  },
  // 喙和翅膀砸出来的裂纹。
  {
    id: 'boss-sparrow-crack', w: 190, h: 190,
    draw(c) {
      const rays = [84, 58, 90, 62, 78, 52, 88, 66, 70];
      for (const lip of [1, 0]) {
        c.strokeStyle = lip ? 'rgba(244,240,230,.7)' : 'rgba(58,56,62,.85)'; c.lineJoin = 'round';
        for (const [n, l] of rays.entries()) {
          let a = n / rays.length * Math.PI * 2, x = Math.cos(a) * 8 + lip * 1.6, y = Math.sin(a) * 8 + lip * 1.6;
          for (let i = 0; i < 5; i++) {
            c.lineWidth = 4.6 * (1 - i / 5.4); c.beginPath(); c.moveTo(x, y);
            a += .42 * Math.sin(n * 3.7 + i * 2.3); x += Math.cos(a) * l / 5; y += Math.sin(a) * l / 5;
            c.lineTo(x, y); c.stroke();
          }
        }
        c.fillStyle = lip ? 'rgba(244,240,230,.6)' : 'rgba(58,56,62,.8)';
        c.beginPath(); for (let i = 0; i < 9; i++) c.lineTo(Math.cos(i * .7) * (i % 2 ? 17 : 11) + lip * 2, Math.sin(i * .7) * (i % 2 ? 15 : 10) + lip * 2); c.closePath(); c.fill();
      }
    },
  },
  // 云影，软边。
  {
    id: 'boss-sparrow-cloud', w: 260, h: 150,
    draw(c) {
      for (const [x, y, rx, ry] of [[-62, 12, 62, 40], [-14, -14, 74, 50], [48, 4, 70, 46], [84, 22, 42, 28], [4, 26, 84, 34]]) {
        c.save(); c.translate(x, y); c.scale(rx, ry);
        const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
        g.addColorStop(0, 'rgba(58,72,104,.62)'); g.addColorStop(.55, 'rgba(58,72,104,.34)'); g.addColorStop(1, 'rgba(58,72,104,0)');
        c.fillStyle = g; c.fillRect(-1, -1, 2, 2); c.restore();
      }
    },
  },
  // 扬起来的土。
  {
    id: 'boss-sparrow-dust', w: 120, h: 100,
    draw(c) {
      for (const [x, y, q] of [[-18, 6, 38], [14, -10, 42], [26, 14, 30], [-6, -14, 30]]) {
        const g = c.createRadialGradient(x, y, 0, x, y, q);
        g.addColorStop(0, 'rgba(214,198,170,.6)'); g.addColorStop(.6, 'rgba(206,190,164,.28)'); g.addColorStop(1, 'rgba(200,184,160,0)');
        c.fillStyle = g; c.fillRect(-60, -50, 120, 100);
      }
    },
  },
  // 地上的零碎：两种落叶、两种碎石。
  {
    id: 'boss-sparrow-litter', w: 26, h: 26, frames: 4,
    draw(c, f) {
      if (f < 2) {
        c.fillStyle = f ? '#b4622c' : '#8a8f3e';
        c.beginPath(); c.moveTo(-11, 1); c.quadraticCurveTo(-3, -9, 11, -1); c.quadraticCurveTo(-1, 8, -11, 1); c.fill();
        c.strokeStyle = f ? '#6f3517' : '#525a22'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(-12, 1.4); c.lineTo(9, -.8); c.stroke();
        return;
      }
      const p = f === 2 ? [-9, 3, -5, -7, 4, -8, 10, 0, 4, 7, -5, 8] : [-7, -4, 1, -8, 8, -3, 6, 6, -3, 7];
      c.fillStyle = '#7d7f88'; c.beginPath(); for (let i = 0; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.closePath(); c.fill();
      c.fillStyle = '#c9c9cc'; c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(p[2], p[3]); c.lineTo(p[4], p[5]); c.lineTo(0, 0); c.closePath(); c.fill();
    },
  },
];
