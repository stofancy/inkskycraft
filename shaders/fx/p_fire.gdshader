shader_type canvas_item;
render_mode blend_premul_alpha, unshaded;
// 火团粒子：爆炸的火由一簇这样的粒子堆出来。每一团先是白热，随后冷成橙、朱红、暗红，
// 最后变成一团浓墨，从薄的地方开始被蛀空、散掉。
// 颜色是线性 HDR：超过 1 的部分在屏幕上会被截成白或黄，所以橙色的绿分量要压在 0.5 上下，才不会整团发黄。
#include "res://shaders/fx/fx_noise.gdshaderinc"

uniform vec3 col_hot = vec3(3.6, 2.9, 1.7);
uniform vec3 col_fire = vec3(2.7, 0.50, 0.035);
uniform vec3 col_deep = vec3(1.05, 0.035, 0.006);
uniform vec3 col_char = vec3(0.17, 0.008, 0.004);
uniform vec3 col_ink = vec3(0.012, 0.013, 0.015);
uniform vec3 col_pale = vec3(0.15, 0.15, 0.14);
// 火冷下来的快慢：越大火越短、墨越早出现。
uniform float cool = 1.0;
// 冷却后墨烟的浓度。
uniform float soot = 0.8;

varying float v_life;
varying float v_rand;

void vertex() {
	v_life = INSTANCE_CUSTOM.y;
	v_rand = fx_hash1(float(INSTANCE_ID));
}

void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	float r = length(p);
	float t = v_life;
	// 每团各自的噪声，随时间向外翻卷。n 定大轮廓，n2 是更碎的一层。
	vec2 q = p * 2.1 + v_rand * 61.0;
	vec2 flow = (p / max(r, 0.001)) * t * 0.6;
	// 轮廓用鼓包状的噪声掺一半：边缘是一个个圆鼓的包，包与包之间有折痕，高分屏上也有细节。
	// 到后段少掺一些，免得散开的墨烟里出现一圈圈的环。
	float late = smoothstep(0.35, 1.0, t);
	float n = mix(fx_fbm(q - flow), fx_billow(q * 1.25 - flow * 1.2 + 3.1) * 1.55 + 0.03, mix(0.55, 0.18, late));
	float n2 = fx_fbm(q * 2.3 - flow * 1.7 + 7.7);
	// 密度：中心高、边缘低，噪声把轮廓咬成不规则的团；越到后面噪声占比越大，整团散成一缕一缕。
	float dens = (1.0 - r / 0.84) * mix(1.0, 0.62, late) + (n - 0.5) * mix(1.0, 1.45, late) + (n2 - 0.47) * 0.5 * late;
	// 贴近方片边缘处强制归零，免得被方片的边切出直线。
	dens -= smoothstep(0.78, 1.0, r) * 0.9;
	// 蛀空：阈值随寿命升高，团块从边缘和薄处开始消失。
	float th = mix(0.04, 0.62, smoothstep(0.10, 1.0, t));
	float a = smoothstep(th, th + 0.17, dens);
	// 热度：越靠团心越热，整体随寿命冷下来；外壳先冷成暗红和墨，冷到一半时团里出现明暗交错的火纹。
	float heat = clamp(dens * 1.6 - 0.08, 0.0, 1.25) * exp(-t * 4.2 * cool);
	heat *= mix(1.0, 0.45 + 1.15 * n2, smoothstep(0.08, 0.35, t));
	vec3 fire = mix(col_char, col_deep, smoothstep(0.10, 0.24, heat));
	fire = mix(fire, col_fire, smoothstep(0.24, 0.52, heat));
	fire = mix(fire, col_hot, smoothstep(0.58, 1.0, heat));
	float glow = smoothstep(0.05, 0.13, heat);
	// 冷掉的部分是浓墨；寿命后段薄处才泛淡，最后整体淡去。
	float soot_a = soot * (1.0 - smoothstep(0.80, 1.0, t));
	float thin = 1.0 - smoothstep(th, th + 0.40, dens);
	vec3 smoke = mix(col_ink, col_pale, thin * smoothstep(0.45, 1.0, t));
	vec3 col = mix(smoke * soot_a, fire, glow);
	float alpha = mix(soot_a, 0.9, glow);
	COLOR = vec4(col * a * COLOR.a, alpha * a * COLOR.a);
}
