shader_type canvas_item;
render_mode blend_premul_alpha, unshaded;
// 一笔底下的淡墨：水从墨骨一侧向外漫进纸纤维，前沿留下断续的水线。
// 自网页版 src/gl/ribbons.ts 的 InkWash 样式移植。UV 含义与 stroke_body 相同。
#include "res://shaders/ink/ink_noise.gdshaderinc"

instance uniform float seed = 0.0;
instance uniform float spread = 0.0;
instance uniform float alpha = 1.0;
instance uniform float total_len = 100.0;
instance uniform float shrink = 1.0;

varying float v_half;
varying float v_side;

void vertex() {
	v_half = length(CUSTOM0.xy);
	v_side = UV.y * v_half;
	VERTEX -= CUSTOM0.xy * (1.0 - shrink);
}

void fragment() {
	float u = UV.x;
	// 同 stroke_body：横向位置逐像素算，避免笔带宽窄变化处出折线。
	float v = v_side / max(v_half, 0.001);
	float x = u + seed;
	float swirl = ink_noise(vec2(x * 0.016, v * 2.0)) - 0.5;
	vec2 p = vec2(x * 0.053, v * 3.3 + 0.67 * swirl);
	float fibre = ink_noise(p * vec2(4.0, 5.0));
	float tooth = ink_noise(vec2(x * 0.65, v * 46.0));
	float water = 0.52 * ink_noise(p) + 0.28 * fibre + 0.2 * tooth;
	float tip = smoothstep(0.0, min(67.0, total_len * 0.4), total_len - u);
	float reach = abs(v + 0.12 + 0.28 * swirl) + 0.35 * (0.5 - water);
	float edge = (0.34 + 0.11 * spread + 0.24 * water + 0.19 * swirl) * (0.23 + 0.77 * tip);
	float seam = 1.0 - smoothstep(0.0, 0.085, abs(reach - edge));
	float wet = 1.0 - smoothstep(0.09, edge + 0.22, reach);
	float a = (0.61 * wet + 0.43 * seam * water) * alpha * tip * smoothstep(0.0, 22.0, u);
	a *= (0.48 + 0.66 * water) * (1.0 - smoothstep(0.79, 0.98, abs(v)));
	vec3 tint = mix(vec3(0.29, 0.32, 0.30), vec3(0.018, 0.041, 0.048), 0.75 * wet + 0.24 * seam);
	COLOR = vec4(tint * a, a);
}
