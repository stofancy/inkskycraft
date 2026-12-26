import { BULLET_SHAPES } from '../gl/bullets';
import type { World } from '../game/world';

// 只给碰撞检测选出的近身弹压一层轮廓。小画布跟随机心，普通飞行不必重绘整张题签。
const SIZE = 320;
const HALF = SIZE / 2;

export class NearShots {
  private ctx?: CanvasRenderingContext2D;
  private scale = 0;
  private position = '';

  render(w: World, playing: boolean, guide?: HTMLCanvasElement) {
    const p = w.player, shots = w.closeShots;
    if (!playing || !p.alive || p.entering > 0 || p.invuln > 0 || p.deathbombT > 0 || p.bombT > 0 ||
        w.trial || w.stageSealed || w.transforming || w.mantra.cast || !shots.length) {
      if (this.ctx && !this.ctx.canvas.hidden) this.ctx.canvas.hidden = true;
      return;
    }
    if (!this.ctx) {
      const layer = document.createElement('canvas');
      layer.id = 'ink-sight';
      layer.ariaHidden = 'true';
      layer.style.cssText = 'position:fixed;inset:0 auto auto 0;pointer-events:none';
      (guide ?? w.r.canvas).after(layer);
      this.ctx = layer.getContext('2d', { willReadFrequently: true })!; // 理由同 ink-guide
    }
    const c = this.ctx, layer = c.canvas, rect = w.r.playCss;
    const post = w.r.post, zoom = post.zoom + post.inkMode * .028;
    const scale = rect.h / 1200;
    const x = 450 + (p.x - 450 - post.shake[0]) * zoom;
    const y = 600 + (p.y - 600 - post.shake[1]) * zoom;
    const size = Math.round(SIZE * Math.min(2, Math.max(1, scale * devicePixelRatio)));
    if (layer.width !== size) layer.width = layer.height = size;
    if (scale !== this.scale) {
      this.scale = scale;
      layer.style.width = SIZE * scale + 'px';
    }
    const position = `translate(${rect.x + (x - HALF) * scale}px,${rect.y + (y - HALF) * scale}px)`;
    if (position !== this.position) layer.style.transform = this.position = position;
    c.clearRect(0, 0, size, size);
    c.save();
    c.translate(size / 2, size / 2);
    c.scale(size / SIZE, size / SIZE);
    c.beginPath(); c.rect(-x, -y, 900, 1200); c.clip();
    c.scale(zoom, zoom);
    c.lineCap = c.lineJoin = 'round';
    let nearest = 0;
    for (const b of shots) {
      if (b.dead) continue;
      const dx = b.x - p.x, dy = b.y - p.y;
      const alpha = Math.min(1, (116 - Math.hypot(dx, dy)) / 40);
      if (alpha <= 0) continue;
      nearest = Math.max(nearest, alpha);
      // 吐息的焰心已勾出判定带，保留机心，不在连续的火流上压一串圆环。
      if (BULLET_SHAPES[b.shape]==='ember') continue;
      c.globalAlpha = alpha;
      c.beginPath();
      c.arc(dx, dy, b.radius, 0, 2 * Math.PI);
      // 硬弹在真实半径内加一道斜杠，弱色觉下也能与普通弹区分。
      if (b.hard) {
        const d = b.radius * Math.SQRT1_2;
        c.moveTo(dx - d, dy + d); c.lineTo(dx + d, dy - d);
      }
      // delay 是起飞时刻，经过它才开始移动。已起飞的延时弹也要显示来向。
      if (b.speed > 0 && b.age > b.delay) {
        c.moveTo(dx - b.dx * b.radius, dy - b.dy * b.radius);
        c.lineTo(dx - b.dx * (b.radius + 10), dy - b.dy * (b.radius + 10));
      }
      c.strokeStyle = '#191114'; c.lineWidth = 5; c.stroke();
      c.strokeStyle = b.hard ? '#ffba63' : '#fff2c1'; c.lineWidth = b.hard ? 2.6 : 2; c.stroke();
    }
    if (nearest) {
      c.globalAlpha = nearest;
      c.beginPath(); c.arc(0, 0, p.hitR, 0, 2 * Math.PI);
      c.strokeStyle = '#100f14'; c.lineWidth = 7; c.stroke();
      c.fillStyle = '#fffced'; c.fill();
    }
    c.restore();
    if (layer.hidden !== !nearest) layer.hidden = !nearest;
  }
}
