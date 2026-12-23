shader_type canvas_item;
render_mode blend_premul_alpha, unshaded;
// 小闪光：火羽命中、敌机开火、墨矢命中时迸出的一小下。中间一粒参差的亮斑，四周几根长短、粗细、疏密都不一的光刺，
// 光刺从根部往外断开、越收越细——靠缩小来熄灭，不靠整片变淡，免得在浅底上留下一块粉白。
// 颜色先盖住纸色再上色，所以在浅底上看得出是什么颜色。寿命由粒子驱动。
#include "res://shaders/fx/fx_noise.gdshaderinc"

uniform vec3 tint = vec3(2.0, 0.4, 0.03);
// 中心白热的亮度，0 表示没有。
uniform float hot = 2.4;
// 光刺的根数（格数，每格一根）与粗细。
uniform float rays = 9.0;
uniform float thick = 0.06;
// 中间亮斑的半径。
uniform float core = 0.24;
// 一层柔和的弹色光晕的浓度：敌机开火用。
uniform float halo = 0.0;
// 中间空出来的大小：敌机开火时留给刚出膛的弹。
uniform float hollow = 0.0;

varying flat float v_life;
// 每一粒自己的随机数，取自放出时抽的角度。不能用 INSTANCE_ID：实测在常驻池里它逐帧会变，形状跟着乱跳。
varying flat float v_seed;

void vertex() {
	v_life = INSTANCE_CUSTOM.y;
	v_seed = INSTANCE_CUSTOM.x;
}

void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	float r = length(p);
	if (r > 1.0) {
		discard;
	}
	float t = v_life;
	float px = fwidth(p.x);
	float left = 1.0 - t;
	float leaf = (atan(p.y, p.x) / 6.28318 + 0.5) * rays;
	float id = floor(leaf);
	float h1 = fx_hash1(id + v_seed * 57.0);
	float h2 = fx_hash1(id + v_seed * 91.0 + 7.0);
	// 这一格的光刺在格子里的位置随机，约三分之一的格子空着。
	float off = (fract(leaf) - mix(0.32, 0.68, h2)) * 6.28318 / rays;
	float len = mix(0.35, 0.98, h1 * h1) * step(0.30, h2);
	float open = 1.0 - pow(left, 2.2);
	float root = 0.92 * len * open;
	float s = clamp((r - root) / max(len - root, 0.001), 0.0, 1.0);
	float w = thick * (0.6 + 0.8 * h2) * pow(4.0 * s * (1.0 - s) + 0.0001, 0.8) * (0.35 + 0.65 * left);
	float needle = (1.0 - smoothstep(w - px, w + px, abs(r * sin(off)))) * step(root, r) * step(r, len) * step(abs(off), 1.2);
	// 尾巴淡、尖头实，像甩出去的一笔，不是一粒粒的色块。
	needle *= clamp(w / px, 0.0, 1.0) * mix(0.15, 1.0, smoothstep(0.0, 0.6, s));
	// 中间的亮斑：边缘被噪声啃过。
	float n = fx_noise(p * (1.0 / max(core, 0.1)) + v_seed * 40.0) - 0.5;
	float cr = core * (1.0 - t * t) * (1.0 + 1.5 * n);
	float blob = 1.0 - smoothstep(cr * 0.6, cr + px, r);
	float body = max(needle, blob * step(0.001, core));
	float ring = mix(1.0, smoothstep(hollow * 0.4, hollow + 0.001, r), step(0.001, hollow));
	float soft = halo * exp(-r * r * 8.0) * (1.0 - smoothstep(0.75, 1.0, r)) * left * left * (1.0 + 0.8 * n);
	float a = max(body, soft) * ring * COLOR.a;
	float heat = exp(-r * r / (0.35 * cr * cr + 0.0005)) * left + 0.25 * needle * (1.0 - s) * left;
	COLOR = vec4((tint * mix(1.0, 0.55, t) + vec3(1.0, 0.84, 0.62) * hot * heat) * a, a);
}
