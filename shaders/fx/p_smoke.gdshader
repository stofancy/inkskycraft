shader_type canvas_item;
render_mode blend_premul_alpha, unshaded;
// 墨烟：爆炸冷下来之后的一团淡墨，像墨在水里化开，越散越淡。
#include "res://shaders/fx/fx_noise.gdshaderinc"

uniform vec3 dark = vec3(0.012, 0.014, 0.016);
uniform vec3 pale = vec3(0.16, 0.17, 0.16);
uniform float opacity = 0.5;

varying float v_life;
varying float v_rand;

void vertex() {
	v_life = INSTANCE_CUSTOM.y;
	v_rand = fx_hash1(float(INSTANCE_ID));
}

void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	vec2 q = p * 1.6 + v_rand * 53.0;
	float n = fx_fbm(q + vec2(0.0, v_life * 0.6));
	float d = length(p) + 0.55 * (n - 0.5);
	float puff = 1.0 - smoothstep(0.25, 0.85, d);
	// 中间浓、边缘淡，随寿命整体变淡并被「蛀空」。
	float holes = smoothstep(v_life * 0.75 - 0.15, v_life * 0.75 + 0.25, n + 0.25 * (1.0 - length(p)));
	float a = puff * holes * opacity * (1.0 - smoothstep(0.55, 1.0, v_life)) * smoothstep(0.0, 0.08, v_life) * COLOR.a;
	vec3 col = mix(dark, pale, smoothstep(0.2, 0.9, d) * 0.7 + 0.3 * v_life);
	COLOR = vec4(col * a, a);
}
