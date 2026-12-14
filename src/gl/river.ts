import { drawRescueBridge, type BridgeWarning, type Retreats } from '../art/rescue-bridge';
import { PLAY_H, PLAY_W } from '../types';
import { Program, type GL } from './util';

// 仅覆盖山谷所在的纵向区间。纹理原点在左上角，桥墩和战机都按游戏坐标定位。
const TOP = 450, HEIGHT = 640;
const VS = `#version 300 es
out vec2 vUv;
void main() {
  vUv = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
  float y = (${TOP}.0 + vUv.y * ${HEIGHT}.0) / ${PLAY_H}.0;
  gl_Position = vec4(vUv.x * 2.0 - 1.0, 1.0 - y * 2.0, 0.0, 1.0);
}`;

// Canvas 以预乘色上传以保留半透明墨边。还原色值后近似转线性，再与 HDR 场景合成。
const FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uRiver;
uniform float uAlpha;
out vec4 o;
void main() {
  vec4 c = texture(uRiver, vUv);
  o = vec4(c.rgb * c.rgb / max(c.a, 0.001), c.a) * uAlpha;
}`;

export interface RiverFrame {
  time: number; progress: number; crossing: number; stroke: readonly number[];
  reverse: boolean; retreat: Retreats; alpha: number;
  warning?: BridgeWarning;
}

export class River {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly program: Program;
  private readonly texture: WebGLTexture;
  private painted?: RiverFrame;
  private lowering?: { worker: number; until: number };

  constructor(private readonly gl: GL) {
    const canvas = document.createElement('canvas');
    canvas.width = PLAY_W;
    canvas.height = HEIGHT;
    this.ctx = canvas.getContext('2d')!;
    this.ctx.translate(0, -TOP);
    this.program = new Program(gl, VS, FS);
    this.texture = gl.createTexture()!;
    this.program.tex('uRiver', this.texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, PLAY_W, HEIGHT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  reset(): void {
    this.painted = undefined;
    this.lowering = undefined;
  }

  draw(frame: RiverFrame): void {
    const { time, progress, crossing, stroke, reverse, retreat, alpha, warning } = frame;
    const prev = this.painted;
    const gl = this.gl;
    this.program.use().set('uAlpha', alpha).tex('uRiver', this.texture);
    // 淡入淡出走每帧的 uniform。行走时每帧位移约 3px，快速铺桥和撤离时提高刷新率。
    const fps = (progress > 0 && progress < 1) || retreat.some(r => r && time - r.time < 1.7) ? 60 : 30;
    if (!prev || time < prev.time || Math.floor(time * fps) !== Math.floor(prev.time * fps) ||
        prev.warning !== warning || prev.stroke !== stroke || prev.reverse !== reverse || (progress === 1 && prev.progress < 1)) {
      this.ctx.clearRect(0, TOP, PLAY_W, HEIGHT);
      // 拦下火球当帧消掉朱色预警，手臂仍需从护灯姿势舒展开。
      if (prev?.warning && !warning) {
        this.lowering = { worker: prev.warning.worker, until: prev.time + Math.min(.24, prev.warning.elapsed) };
      }
      if (this.lowering && (warning || prev?.stroke !== stroke || time < prev.time || time >= this.lowering.until)) {
        this.lowering = undefined;
      }
      drawRescueBridge(this.ctx, time, progress, crossing, stroke, reverse, retreat, warning, this.lowering);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      try {
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.ctx.canvas);
      } finally {
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      }
      this.painted = frame;
    }
    gl.bindVertexArray(null);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }
}
