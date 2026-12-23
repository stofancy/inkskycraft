shader_type canvas_item;
render_mode blend_premul_alpha, unshaded;
// 爆闪：炸开那一两帧从火球背后射出的光针。长短不一、又细又直，根部白热、梢部橙红；
// 画在火团的后面，中间留给火团自己，所以不会糊成一个没有结构的白球。
#include "res://shaders/fx/fx_noise.gdshaderinc"

const int NEEDLES = 15;

instance uniform float seed = 0.0;
uniform vec3 col_core = vec3(3.6, 3.0, 2.0);
uniform vec3 col_mid = vec3(3.0, 0.72, 0.06);
uniform vec3 col_tip = vec3(2.2, 0.17, 0.01);
// 光针根部的半宽。
uniform float width = 0.030;

varying float v_life;

void vertex() {
	v_life = INSTANCE_CUSTOM.y;
}

void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	float r = length(p);
	if (r > 1.0) {
		discard;
	}
	// 针从根部被抽走：放完即收，不是整片变淡。
	float hollow = smoothstep(0.25, 1.0, v_life);
	float shape = 0.0;
	float heat = 0.0;
	float aa = fwidth(p.x);
	for (int i = 0; i < NEEDLES; i++) {
		float fi = float(i);
		float h1 = fx_hash1(fi + seed * 3.1);
		float h2 = fx_hash1(fi * 1.7 + seed * 5.3 + 9.0);
		float ang = (fi + 0.9 * h1) * 6.2832 / float(NEEDLES) + seed;
		vec2 d = vec2(cos(ang), sin(ang));
		float along = dot(p, d);
		if (along <= 0.0) {
			continue;
		}
		// 少数几根很长，多数很短。
		float len = 0.26 + 0.70 * h2 * h2 * h2;
		float k = along / len;
		float half_w = width * (0.45 + 0.75 * h1) * (1.0 - k) * smoothstep(hollow - 0.25, hollow + 0.05, k + 0.001);
		float s = (1.0 - smoothstep(half_w * 0.55, half_w + aa, abs(dot(p, vec2(-d.y, d.x))))) * step(k, 1.0) * step(0.0002, half_w);
		shape = max(shape, s);
		heat = max(heat, s * (1.0 - k));
	}
	vec3 col = mix(col_tip, col_mid, smoothstep(0.05, 0.45, heat));
	col = mix(col, col_core, smoothstep(0.45, 0.85, heat));
	// 针根处一小团暖光，把火球的边托起来。
	float halo = exp(-r * r * 14.0) * 0.55 * (1.0 - v_life);
	float a = shape * (1.0 - smoothstep(0.6, 1.0, v_life));
	COLOR = vec4((col * a + col_mid * halo * (1.0 - a)) * COLOR.a, max(a * 0.92, halo * 0.6) * COLOR.a);
}
