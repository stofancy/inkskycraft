import { publicURL } from '../core/assets';
import { polyBounds } from '../core/math';
import { GOALS } from '../game/journey';
import type { ScreenData } from '../types';

const NAMES = [['晓山','接翼','桥工'], ['灯河','还名','灯舟'], ['云垣','封天','街灯']];

/** 直接落下本局轨迹。等比缩放保留方向、弯折和收笔处的缺口。 */
function writeStroke(c: CanvasRenderingContext2D, points: number[], x: number) {
  const b = polyBounds(points), w = b.maxX - b.minX, h = b.maxY - b.minY;
  const scale = Math.min(260 / Math.max(1,w), 145 / Math.max(1,h));
  const offsetX = x - (b.minX + w/2) * scale, offsetY = 136 - (b.minY + h/2) * scale;
  c.save();
  c.translate(offsetX, offsetY);
  // 一次铺色，避免重叠的线帽在每个采样点结成黑珠。
  c.lineCap = 'round';
  c.lineJoin = 'round';
  const stroke = new Path2D();
  const fibers = [new Path2D(),new Path2D(),new Path2D()];
  let x0 = points[0]*scale, y0 = points[1]*scale, radius = 10;
  for (let i = 2; i < points.length; i += 2) {
    const px = points[i]*scale, py = points[i+1]*scale, t = i / (points.length-2);
    const size = 1 + 11 * (1-t) ** .72 * (.84 + .16 * Math.sin(11*t));
    const len = Math.hypot(px-x0,py-y0);
    if (len === 0) continue;
    const nx = (py-y0)/len, ny = (x0-px)/len;
    stroke.moveTo(x0+nx*radius,y0+ny*radius);
    stroke.lineTo(px+nx*size,py+ny*size);
    stroke.lineTo(px-nx*size,py-ny*size);
    stroke.lineTo(x0-nx*radius,y0-ny*radius);
    stroke.closePath();
    stroke.moveTo(x0+radius,y0);
    stroke.arc(x0,y0,radius,0,Math.PI*2);
    fibers.forEach((hair,j) => {
      const delta = size * (j*.55-.52 + .13*Math.cos(t*8+j));
      if (i === 2 || (i+2*j)%14 === 0) hair.moveTo(px+nx*delta,py+ny*delta);
      else hair.lineTo(px+nx*delta,py+ny*delta);
    });
    x0=px; y0=py; radius=size;
  }
  c.globalCompositeOperation = 'multiply';
  c.fillStyle = '#b73c24';
  c.fill(stroke);
  c.globalCompositeOperation = 'source-over';
  c.lineWidth = 1;
  c.strokeStyle = '#fff0be56';
  fibers.forEach(hair => c.stroke(hair));
  c.restore();
}

/** 画卷只在尾声打开时创建。离线 HTML 也能在本机直接导出。 */
export async function paintJourney(canvas: HTMLCanvasElement, data: ScreenData, ending: string) {
  const art = new Image();
  art.src = publicURL('art/epilogue/journey.webp');
  const font = getComputedStyle(canvas).getPropertyValue('--font-body').trim() || 'serif';
  await Promise.all([art.decode(), document.fonts.load('36px ' + font)]);
  if (!canvas.isConnected) return;
  canvas.width = art.naturalWidth;
  canvas.height = art.naturalHeight;
  const c = canvas.getContext('2d')!;
  c.scale(canvas.width / 2172, canvas.height / 724);
  c.drawImage(art,0,0,2172,724);
  c.textBaseline = 'middle';
  c.textAlign = 'center';
  c.fillStyle = '#382314';
  c.font = 'bold 49px ' + font;
  for (const [i, letter] of Array.from(ending).entries()) c.fillText(letter,108,89+i*56);
  c.fillStyle = '#993421';
  c.fillRect(157,66,40,74);
  c.strokeStyle = '#ffda99';
  c.lineWidth = 1.2;
  c.strokeRect(160,69,34,68);
  c.fillStyle = '#fff3c6';
  c.font = 'bold 28px ' + font;
  c.fillText('墨',177,90);
  c.fillText('空',177,120);
  c.fillStyle = '#4d341e';
  c.font = '29px ' + font;
  c.textAlign = 'right';
  c.fillText('得分  ' + (data.finalScore ?? 0).toLocaleString('en-US'),2108,71);
  c.textAlign = 'center';
  NAMES.forEach(([name,action,goal],i) => {
    const x = 492 + i * 568, ink = data.signatures?.[i];
    if (ink && ink.length >= 4) {
      writeStroke(c,ink,x);
      const sx = x + 174;
      c.strokeStyle = c.fillStyle = '#9b3421';
      c.lineWidth = 2.7;
      c.strokeRect(sx-21,98,42,76);
      c.font = 'bold 30px ' + font;
      c.fillText(action[0],sx,119);
      c.fillText(action[1],sx,153);
    } else {
      c.fillStyle = '#866645';
      c.font = '28px ' + font;
      c.fillText('未留墨',x,136);
    }
    c.fillStyle = '#432813';
    c.font = 'bold 31px ' + font;
    c.fillText(name + '  ·  ' + goal + '  ' + (data.savedByStage?.[i] ?? 0) + ' / ' + GOALS[i],x,261);
  });
}

export function downloadJourney(canvas: HTMLCanvasElement, title: string) {
  canvas.toBlob(blob => {
    if (!blob) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = '墨空-' + title + '.png';
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }, 'image/png');
}

export const KEEPSAKE_CSS = `
.end-actions,.keepsake footer{display:flex;align-items:center;gap:1em;flex-wrap:wrap}
.end-actions:has(.view-scroll) .go{font-size:1.16em;padding-right:.8em;letter-spacing:.13em;min-height:44px}
.end-actions .view-scroll,.keepsake button{padding:.42em 1.05em;cursor:pointer;background:#101b22b0;min-height:44px;
  color:#f2da9f;border:1px solid #e3c38482;font:500 1em/1.46 var(--font-body);letter-spacing:.12em}
.end-actions .view-scroll:is(.on,:hover),.keepsake button:is(.on,:hover){background:#f5d394;color:#301c12;box-shadow:0 0 22px #f5ce8522}
.keepsake{position:absolute;inset:0;display:flex;flex-direction:column;justify-content:center;align-items:center;
  gap:min(3vw,3vh);background:#040d15eb;color:#eed5a9;font:400 clamp(14px,1.65vw,24px)/1.55 var(--font-body)}
.keepsake h2{font-size:1.52em;letter-spacing:.2em;font-weight:500}
.keepsake p{font-size:max(.86em,14px);text-align:center;letter-spacing:.07em}
.keepsake .paper{width:min(96vw,184vh,2172px);overflow-x:auto;touch-action:pan-x;box-shadow:0 8px 50px #0009}
.keepsake canvas{display:block;width:100%;aspect-ratio:3}
.keepsake button:disabled{opacity:.55;cursor:wait}
@media(max-aspect-ratio:11/10){
  .keepsake canvas{width:max(100%,min(136vh,1140px))}
  .keepsake p::after{content:'　左右滑动看全卷'}
  .keepsake .paper{width:100vw}
}
`;
