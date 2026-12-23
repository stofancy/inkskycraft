shader_type canvas_item;
render_mode blend_premul_alpha, unshaded;
// 墨滴：边缘参差的一点浓墨，飞行时沿速度方向拉长，落定后被纸吸干淡去。
#include "res://shaders/fx/fx_noise.gdshaderinc"

uniform vec3 ink = vec3(0.010, 0.012, 0.014);
// 边缘带的一点颜色（朱砂溅墨时用），0 表示纯墨。
uniform vec3 tint = vec3(0.0);
uniform float fade_out = 0.35;
uniform float opacity = 0.94;

varying float v_life;
varying float v_rand;

void vertex() {
	v_life = INSTANCE_CUSTOM.y;
	v_rand = fx_hash1(float(INSTANCE_ID));
}

void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	float n = fx_noise(p * 2.3 + v_rand * 37.0);
	float d = length(p) + 0.34 * (n - 0.5);
	float body = 1.0 - smoothstep(0.52, 0.66, d);
	float halo = (1.0 - smoothstep(0.5, 0.95, d)) * 0.22;
	float a = (body * opacity + (1.0 - body) * halo) * (1.0 - smoothstep(1.0 - fade_out, 1.0, v_life)) * COLOR.a;
	vec3 col = mix(ink, tint, (1.0 - body) * step(0.001, dot(tint, vec3(1.0))));
	COLOR = vec4(col * a, a);
}
