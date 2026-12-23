shader_type canvas_item;
render_mode blend_premul_alpha, unshaded;
// 墨点：起笔的积墨、停笔处的墨池、行笔甩出的墨星。边缘按纸纤维参差，外圈一道淡水痕。
// 自网页版 src/gl/ribbons.ts 的 InkDrop 样式移植。
// UV 是点内坐标 -1..1；CUSTOM0 = (离点心的偏移 xy, 纹理种子, 积墨量 0..1)；CUSTOM1.x 是这一点的浓度。
#include "res://shaders/ink/ink_noise.gdshaderinc"

instance uniform float alpha = 1.0;
instance uniform float shrink = 1.0;

varying flat vec3 v_param;

void vertex() {
	VERTEX -= CUSTOM0.xy * (1.0 - shrink);
	v_param = vec3(CUSTOM0.z, CUSTOM0.w, CUSTOM1.x);
}

void fragment() {
	vec2 q = UV;
	float sd = v_param.x;
	float hold = v_param.y;
	float p = ink_noise(q * 3.0 + sd);
	float threads = 0.7 * ink_noise(q * 9.0 + sd) + 0.3 * ink_hash(floor(q * 29.0) + sd);
	float d = length(q) + 0.32 * (p - 0.5) + 0.24 * (threads - 0.5);
	float ink = 1.0 - smoothstep(0.47 - 0.11 * hold, 0.66 - 0.08 * hold, d);
	float fade = 1.0 - smoothstep(0.89, 0.99, length(q));
	float rim = 1.0 - smoothstep(0.0, 0.085, abs(d - 0.7 - 0.07 * hold));
	float a = alpha * v_param.z * (ink + (0.32 + 0.13 * hold) * (1.0 - ink) * (1.0 - smoothstep(0.37, 0.99, d)) + 0.21 * rim) * fade;
	COLOR = vec4(mix(vec3(0.10, 0.135, 0.13), vec3(0.008, 0.011, 0.012), ink) * a, a);
}
