shader_type canvas_item;
render_mode blend_premul_alpha, unshaded;
// 冲击环：一圈向外扩开的细墨线，带飞白断口；刚出现时内沿有一道亮边。寿命由粒子驱动。
#include "res://shaders/fx/fx_noise.gdshaderinc"

instance uniform float seed = 0.0;
uniform vec3 ink = vec3(0.014, 0.016, 0.018);
uniform vec3 hot = vec3(2.6, 1.7, 0.7);
// 线宽（相对半径）。
uniform float width = 0.035;
uniform float ink_strength = 0.8;
uniform float hot_strength = 1.0;

varying float v_life;

void vertex() {
	v_life = INSTANCE_CUSTOM.y;
}

void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	float r = length(p);
	float ang = atan(p.y, p.x);
	// 半径先快后慢。
	float rad = 0.12 + 0.82 * (1.0 - pow(1.0 - v_life, 2.6));
	// 线的粗细沿圆周起伏，像提按着画出来的一圈；半径也略有起伏，不是正圆。
	float press = fx_noise(vec2(ang * 1.3 + seed * 4.0, seed));
	rad *= 1.0 + 0.035 * (fx_noise(vec2(ang * 2.0 + seed * 2.0, 3.0)) - 0.5);
	float w = width * (0.35 + 1.5 * press) * (1.0 + 1.6 * (1.0 - v_life));
	float d = abs(r - rad);
	float line = 1.0 - smoothstep(w * 0.4, w, d);
	// 干笔的断口：粗的一段墨足，细的一段飞白多；越扩越断。
	float dry = smoothstep(0.34, 0.62, fx_noise(vec2(ang * 7.0 + seed * 9.0, rad * 3.0)) * 0.6 + press * 0.55 + 0.25 * (1.0 - v_life));
	float fade = (1.0 - smoothstep(0.35, 1.0, v_life));
	float a = line * dry * fade * ink_strength * COLOR.a;
	float glow = exp(-d * d / (w * w * 2.5)) * (1.0 - smoothstep(0.0, 0.45, v_life)) * hot_strength * COLOR.a;
	COLOR = vec4(ink * a + hot * glow, a);
}
