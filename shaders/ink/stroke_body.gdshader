shader_type canvas_item;
render_mode blend_premul_alpha, unshaded;
// 一笔的墨骨：起笔饱墨、行笔飞白、收笔出锋，边缘有水痕。留成墨墙时毛束之间泛出石青和金线。
// 自网页版 src/gl/ribbons.ts 的 Writing / InkWall 样式移植。
// UV.x 是沿笔程的弧长（战场单位）；CUSTOM0.xy 是这个顶点离笔路中心的偏移，z 是它离笔路中线的带符号垂直距离，
// w 是这里笔带名义上的半宽（拐弯处顶点会被收回来，这时 |z| 小于 w）。
// 纹理只跟笔程和纸面位置有关，不随时间变化：拖画和成墙时已经落下的毛束留在原处。
#include "res://shaders/ink/ink_noise.gdshaderinc"

instance uniform float seed = 0.0;
// 洇开量 0..1：运笔时为 0，收笔后水痕向外走。
instance uniform float spread = 0.0;
instance uniform float alpha = 1.0;
instance uniform float total_len = 100.0;
// 1 = 墨墙。
instance uniform float wall = 0.0;
// 墨墙刚立起时矿色更亮，0..1。
instance uniform float flash = 0.0;
// 墨墙消散时整体收窄的比例。
instance uniform float shrink = 1.0;
// 斩的刀光：x 是刀口现在走到的笔程（战场单位），y 是强度 0..1（0 = 没有）。
instance uniform vec2 cut = vec2(-100000.0, 0.0);

// 这一处笔带的半宽，和像素离笔路中心的带符号距离（都是战场单位）。
varying float v_half;
varying float v_side;

void vertex() {
	v_half = CUSTOM0.w;
	v_side = CUSTOM0.z;
	VERTEX -= CUSTOM0.xy * (1.0 - shrink);
}

void fragment() {
	float u = UV.x;
	// 横向位置用「离中线的距离 ÷ 名义半宽」逐像素算：笔带宽窄变化、或者拐弯处被裁掉一块时，
	// 顺着笔程走的细线（金线、飞白）不会跟着折成锯齿。
	float v = v_side / max(v_half, 0.001);
	float x = u + seed;
	float load = 1.0 - smoothstep(8.0, 89.0, u);
	float lift = 1.0 - smoothstep(0.0, min(74.0, 0.46 * total_len) + 0.01, total_len - u);
	float drag = ink_noise(vec2(x * 0.011, 5.3)) - 0.5;
	float turn = ink_noise(vec2(x * 0.027, 2.4)) - 0.5;
	float radius = (0.49 + 0.08 * load + 0.26 * drag + 0.12 * turn) * (1.0 - 0.94 * lift);
	// 起笔端收成圆头：笔带是从第一个采样点齐头开始的，不收的话墨墙的石青会露出一条竖直的切口。
	float cap = clamp(u / 30.0, 0.0, 1.0);
	radius = max(radius * sqrt(cap * (2.0 - cap)), 0.012);
	float offset = (0.19 * turn + 0.21 * drag + 0.09 * lift) * (1.0 - lift);
	float across = (v - offset) / radius;
	float bundle = ink_noise(vec2(x * 0.014, across * 3.1 + turn));
	float hair = ink_noise(vec2(x * 0.031, across * 8.0 + bundle + 0.63 * turn));
	float paper = ink_noise(vec2(x * 0.20, v * 7.0));
	// 纸的颗粒。用连续噪声：按格取整的话，高分屏上墨边是一格一格的硬台阶。
	float grain = ink_noise(vec2(x * 0.76, v * 29.0));
	float border = abs(v - offset) - radius + 0.17 * (0.5 - bundle) + 0.10 * (0.5 - paper) + 0.05 * (0.5 - grain);
	float dry = smoothstep(0.18, 0.86, abs(across + 0.21 + 0.56 * turn)) * (1.0 - 0.86 * load);
	float strand = ink_noise(vec2(x * 0.019, 11.0 * across + 0.72 * bundle + 0.69 * turn));
	float gaps = smoothstep(0.31, 0.63, 0.42 * hair + 0.33 * bundle + 0.25 * strand + 0.11 * (grain - 0.5));
	float streak = smoothstep(0.7, 0.98, strand + 0.21 * (hair - 0.5)) * smoothstep(23.0, 136.0, u);
	float ink = (1.0 - smoothstep(-0.045, 0.028, border)) * mix(1.0, gaps, dry) * (1.0 - 0.68 * streak);
	// 水先渗进纸纤维，墨粒停在毛束和水痕边缘；淡纸色把断锋衬出来。
	float bleed = (0.14 + 0.22 * paper + 0.16 * spread) * (1.0 - 0.87 * lift);
	float wet = 1.0 - smoothstep(-0.04, bleed, border);
	float rim = smoothstep(0.04, 0.14, border) * (1.0 - smoothstep(0.14, 0.33, border)) * (1.0 - lift) * paper;
	float a = ink + (1.0 - ink) * (0.34 * wet + 0.21 * rim) * (1.0 - 0.7 * dry);
	a *= alpha * (1.0 - smoothstep(0.85, 1.0, abs(v))) * smoothstep(0.0, 4.0, total_len - u) * smoothstep(0.0, 7.0, u);
	vec3 soot = mix(vec3(0.008, 0.011, 0.012), vec3(0.085, 0.119, 0.116), smoothstep(0.35, 1.0, across + 0.4 * (1.0 - bundle)) * (0.52 + 0.48 * paper));
	vec3 pigment = mix(vec3(0.69, 0.64, 0.48), soot, max(ink, 0.79 * wet));
	if (wall > 0.5) {
		// 墨墙：石青附在断毫和飞白之间，一条金线顺着毛束走。
		float moss = ink_noise(vec2(x * 0.028 + 0.37 * hair, 6.5 + 0.46 * across));
		float trace = smoothstep(0.21, 0.75, 0.5 * moss + 0.32 * hair + 0.18 * paper);
		float edge = smoothstep(0.12, 0.77, -across + 0.39 * turn);
		float vein = abs(across + 0.45 - 0.50 * turn - 0.39 * (bundle - 0.5));
		float flakes = smoothstep(0.44, 0.68, 0.38 * moss + 0.24 * hair + 0.23 * strand + 0.15 * grain);
		float gold = (1.0 - smoothstep(0.01, 0.06 + 0.14 * paper, vein)) * flakes;
		pigment += vec3(0.026, 0.32, 0.23) * (0.22 + trace) * edge * ink * (0.73 + 0.68 * flash);
		pigment += vec3(1.58, 1.02, 0.34) * gold * (0.82 + 0.43 * flash);
	}
	// 斩：收笔后一道朱砂色的刀光顺着这一笔扫过去。刀口白热，身后留一线带飞白的朱红，随后熄掉。
	vec3 lit = vec3(0.0);
	float la = 0.0;
	if (cut.y > 0.001) {
		float behind = cut.x - u;
		float on = smoothstep(-3.0, 9.0, behind);
		float head = on * exp(-max(behind, 0.0) / 56.0);
		float ends = smoothstep(0.0, 26.0, u) * smoothstep(0.0, 40.0, total_len - u);
		// 刀光走在笔腹里，跟着毛束微微摆动。
		float ac = across - 0.08 + 0.2 * turn;
		float core = exp(-ac * ac / (0.014 + 0.06 * head));
		float halo = exp(-abs(ac) / (0.42 + 0.4 * head));
		float fly = mix(1.0, gaps, 0.65) * (1.0 - 0.5 * streak);
		// 刀口前面一小团圆的光晕（按到刀口的距离算，没有直边）。
		float hv = (v - offset) * v_half;
		float bloom = exp(-(behind * behind + hv * hv * 3.0) / 1100.0) * min(1.0, cut.y * 3.0);
		la = (core + halo * 0.32 * fly) * on * ends * cut.y + bloom * 0.55 * ends;
		// 笔带边上淡出，免得光晕在网格边缘齐头断掉。
		la = clamp(la, 0.0, 1.0) * (1.0 - smoothstep(0.55, 0.98, abs(v)));
		vec3 red = vec3(2.9, 0.3, 0.05);
		vec3 hot = vec3(4.4, 3.5, 2.5);
		lit = mix(red, hot, clamp(core * (0.22 + 1.3 * head) + head * 0.4 + bloom * 0.6, 0.0, 1.0)) * (0.5 + 0.5 * cut.y);
	}
	COLOR = vec4(pigment * a * (1.0 - la) + lit * la, a + la * (1.0 - a));
}
