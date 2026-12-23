shader_type canvas_item;
render_mode blend_premul_alpha, unshaded;
// 一笔的墨骨：起笔饱墨、行笔飞白、收笔出锋，边缘有水痕。留成墨墙时毛束之间泛出石青和金线。
// 自网页版 src/gl/ribbons.ts 的 Writing / InkWall 样式移植。
// UV.x 是沿笔程的弧长（战场单位），UV.y 是横向位置 -1..1；CUSTOM0.xy 是这个顶点离笔路中心的偏移。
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

void vertex() {
	VERTEX -= CUSTOM0.xy * (1.0 - shrink);
}

void fragment() {
	float u = UV.x;
	float v = UV.y;
	float x = u + seed;
	float load = 1.0 - smoothstep(8.0, 89.0, u);
	float lift = 1.0 - smoothstep(0.0, min(74.0, 0.46 * total_len) + 0.01, total_len - u);
	float drag = ink_noise(vec2(x * 0.011, 5.3)) - 0.5;
	float turn = ink_noise(vec2(x * 0.027, 2.4)) - 0.5;
	float radius = (0.49 + 0.08 * load + 0.26 * drag + 0.12 * turn) * (1.0 - 0.94 * lift);
	float offset = (0.19 * turn + 0.21 * drag + 0.09 * lift) * (1.0 - lift);
	float across = (v - offset) / radius;
	float bundle = ink_noise(vec2(x * 0.014, across * 3.1 + turn));
	float hair = ink_noise(vec2(x * 0.031, across * 8.0 + bundle + 0.63 * turn));
	float paper = ink_noise(vec2(x * 0.20, v * 7.0));
	float grain = ink_hash(floor(vec2(x * 0.76, v * 29.0)));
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
	a *= alpha * (1.0 - smoothstep(0.85, 1.0, abs(v))) * smoothstep(0.0, 4.0, total_len - u);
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
	COLOR = vec4(pigment * a, a);
}
