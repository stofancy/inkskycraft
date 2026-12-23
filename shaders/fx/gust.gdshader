shader_type canvas_item;
render_mode blend_premul_alpha, unshaded;
// 冲击的一瞥：两三笔断开的飞白，像干笔在空中扫过，一闪就没。
// 每笔各有自己的圆心、远近、弧长和粗细，合不成一个圈；主要的冲击感由画面扭曲（Fx.wave）来给。
#include "res://shaders/fx/fx_noise.gdshaderinc"

const int STROKES = 3;

instance uniform float seed = 0.0;
uniform vec3 ink = vec3(0.02, 0.022, 0.024);
uniform float opacity = 0.34;

varying float v_life;

void vertex() {
	v_life = INSTANCE_CUSTOM.y;
}

void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	if (dot(p, p) > 1.0) {
		discard;
	}
	float open = 1.0 - pow(1.0 - v_life, 2.4);
	float a = 0.0;
	for (int i = 0; i < STROKES; i++) {
		float fi = float(i);
		float h1 = fx_hash1(fi * 3.7 + seed * 2.1);
		float h2 = fx_hash1(fi * 5.1 + seed * 4.3 + 3.0);
		float mid = seed + (fi + 0.8 * h1) * 6.2832 / float(STROKES);
		vec2 c = vec2(cos(mid), sin(mid)) * (0.16 * h2 - 0.10);
		vec2 v = p - c;
		float r = length(v);
		// 离这一笔中点的角度，折到 -π..π。
		float da = mod(atan(v.y, v.x) - mid + 3.1416, 6.2832) - 3.1416;
		float span = mix(0.32, 0.75, h1);
		float u = da / span;
		if (abs(u) > 1.0) {
			continue;
		}
		// 起笔粗、收笔细，弧还略微往外甩。
		float rad = (0.26 + 0.50 * open) * (0.80 + 0.34 * h2) + 0.05 * u * u + 0.03 * u;
		float w = 0.075 * (0.5 + 0.7 * h2) * sqrt(1.0 - u * u) * (0.65 - 0.35 * u);
		float x = (r - rad) / max(w, 0.0005);
		float band = 1.0 - smoothstep(0.72, 1.0, abs(x));
		// 飞白：沿笔路拉长的干笔丝，越到收笔露底越多。
		float hair = 0.45 * fx_noise(vec2(x * 3.5 + h1 * 40.0, da * 5.0)) + 0.30 * fx_noise(vec2(x * 9.0 + h2 * 40.0, da * 8.0)) + 0.25 * fx_noise(vec2(x * 5.0, da * 26.0));
		a = max(a, band * smoothstep(0.42, 0.62, hair + 0.10 - 0.12 * u - 0.10 * v_life));
	}
	a *= opacity * (1.0 - v_life) * smoothstep(0.10, 0.28, v_life) * COLOR.a;
	COLOR = vec4(ink * a, a);
}
