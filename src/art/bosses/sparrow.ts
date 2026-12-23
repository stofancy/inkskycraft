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
export const PLUME = { tip: 186 } as const;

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
  // 羽的上半截就是一整面铜镜，原点在镜心。
  {
    id: 'boss-sparrow-plume', w: 111.2, h: 270, radius: 30, image: piece('feather'), pivot: [0, -51], albedoScale: 1.5,
    glow(c) { ember(c, 0, -51, 44, 70, '#fff6d8', '#e0a94a'); },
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
];
