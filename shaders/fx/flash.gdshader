shader_type canvas_item;
render_mode blend_add, unshaded;
// 闪光：爆炸最初几帧的一团白光，几道不等长的光芒。寿命由粒子驱动。
#include "res://shaders/fx/fx_noise.gdshaderinc"

instance uniform float seed = 0.0;
uniform vec3 tint = vec3(3.0, 2.3, 1.3);
// 光芒的条数，0 表示只要圆光。
uniform float rays = 6.0;

varying float v_life;

void vertex() {
	v_life = INSTANCE_CUSTOM.y;
}

void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	float r = length(p);
	float ang = atan(p.y, p.x);
	float fade = (1.0 - v_life) * (1.0 - v_life);
	float disc = exp(-r * r * 9.0);
	float star = 0.0;
	if (rays > 0.5) {
		float k = abs(sin(ang * rays * 0.5 + seed * 3.0));
		float len = 0.45 + 0.55 * fx_hash1(floor((ang + 3.1416 + seed) * rays / 6.2832) + seed * 13.0);
		star = pow(1.0 - k, 22.0) * (1.0 - smoothstep(0.0, len, r)) * 0.9;
	}
	float edge = 1.0 - smoothstep(0.8, 1.0, r);
	COLOR = vec4(tint * (disc + star) * fade * edge * COLOR.a, 1.0);
}
