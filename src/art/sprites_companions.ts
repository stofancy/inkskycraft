import type { SpriteDef } from './types';

function sprite(kind: 'chiyan' | 'laodun' | 'moyuan' | 'suanpan', color: string): SpriteDef {
  return {
    id: `companion_${kind}`, w: 96, h: 96, frames: 3, radius: 10, anchors: { core: [0, 0] },
    draw(ctx, frame) {
      ctx.save(); ctx.strokeStyle = '#ba9a55'; ctx.lineWidth = 1.4;
      for (const side of [-1, 1]) for (let i = 0; i < 3 + frame; i++) {
        ctx.beginPath(); ctx.moveTo(side * 4, -6 + i * 3); ctx.lineTo(side * (24 + frame * 6 - i * 3), -20 + i * 11); ctx.lineTo(side * (19 + frame * 4 - i * 2), 17 + i * 3); ctx.lineTo(side * 5, 14); ctx.closePath(); ctx.fillStyle = i % 2 ? color : '#1d272d'; ctx.fill(); ctx.stroke();
      }
      ctx.beginPath(); ctx.moveTo(0, -27 - frame * 2); ctx.lineTo(10, -6); ctx.lineTo(7, 20); ctx.lineTo(0, 33 + frame * 4); ctx.lineTo(-7, 20); ctx.lineTo(-10, -6); ctx.closePath(); ctx.fillStyle = '#171d25'; ctx.fill(); ctx.stroke();
      ctx.fillStyle = color; ctx.beginPath(); ctx.ellipse(0, -5, 4 + frame, 11, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    },
    glow(ctx, frame) {
      ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(0, -5, 4 + frame, 11, 0, 0, Math.PI * 2); ctx.stroke();
    },
  };
}

export const companionSprites: SpriteDef[] = [
  sprite('chiyan', '#e05d28'),
  sprite('laodun', '#59dcc6'),
  sprite('moyuan', '#a786e2'),
  sprite('suanpan', '#d8ba69'),
];

const sheets = import.meta.glob('/public/art/companions/*/sheet.json', { eager: true, import: 'default' });
for (const def of companionSprites) {
  const kind = def.id.replace('companion_', '');
  const meta = sheets[`/public/art/companions/${kind}/sheet.json`] as { columns: number; rows: number; count: number; fps: number; mode: 'loop' | 'once' | 'pingpong'; frameSize: number[]; anchorPixel: number[] } | undefined;
  if (!meta) continue;
  def.sheet = { image: `art/companions/${kind}/sheet.png`, columns: meta.columns, rows: meta.rows, count: meta.count, fps: meta.fps, mode: meta.mode };
  def.frames = meta.count;
  delete def.image;
  delete def.imageScale;
  delete def.glow; // 正式 PNG 分镜清除旧程序化 3 帧 glow
  def.pivot = [(meta.anchorPixel[0] / meta.frameSize[0] - 0.5) * def.w, (meta.anchorPixel[1] / meta.frameSize[1] - 0.5) * def.h];
}
