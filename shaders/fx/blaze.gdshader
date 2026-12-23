shader_type canvas_item;
render_mode blend_premul_alpha, unshaded;
// 爆闪：炸开那一两帧的星形火芒。中间一点白热，向外是长短不一、带弯的尖芒，由黄转橙。
// 有实色打底，所以在浅色山水上看得出芒刺的形状，不会糊成一个白球。
#include "res://shaders/fx/fx_noise.gdshaderinc"

instance uniform float seed = 0.0;
uniform vec3 col_core = vec3(3.6, 3.0, 2.0);
uniform vec3 col_mid = vec3(3.0, 1.25, 0.16);
uniform vec3 col_tip = vec3(2.5, 0.42, 0.03);
// 芒刺的疏密。
uniform float spikes = 4.0;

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
	vec2 dir = p / max(r, 0.001);
	// 越往外略微偏转，芒刺带一点弯。
	float bend = (fx_noise(p * 1.4 + seed) - 0.5) * 0.7 * r;
	dir = vec2(dir.x * cos(bend) - dir.y * sin(bend), dir.x * sin(bend) + dir.y * cos(bend));
	// 长芒：少而长；短芒：多而短。沿圆周取样，绕一圈首尾相接。
	float big = smoothstep(0.50, 0.95, fx_noise(dir * spikes + seed * 3.0));
	float small = fx_noise(dir * spikes * 3.3 + seed * 7.0);
	float reach = 0.13 + 0.80 * big * big + 0.16 * small * small;
	// 放完即收：芒刺从根部被抽走。
	float hollow = smoothstep(0.35, 1.0, v_life) * 0.6;
	float k = 1.0 - r / reach;
	float shape = smoothstep(0.0, 0.10, k) * smoothstep(hollow - 0.12, hollow + 0.02, r + 0.001);
	float heat = clamp(k * 1.25 - 0.55 * v_life, 0.0, 1.0);
	vec3 col = mix(col_tip, col_mid, smoothstep(0.05, 0.45, heat));
	col = mix(col, col_core, smoothstep(0.5, 0.9, heat));
	float fade = 1.0 - smoothstep(0.55, 1.0, v_life);
	float a = shape * fade * COLOR.a;
	COLOR = vec4(col * a, a * 0.9);
}
