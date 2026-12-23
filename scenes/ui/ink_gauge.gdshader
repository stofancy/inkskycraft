shader_type canvas_item;
// 圆形墨量盘：外圈金线，盘里是墨，水位按墨量升降；起笔门槛画成一条横线。

uniform float level : hint_range(0.0, 1.0) = 1.0;
uniform float min_level : hint_range(0.0, 1.0) = 0.238;
// 0 为够用，1 为低于门槛。
uniform float low : hint_range(0.0, 1.0) = 0.0;
// 界面用的真实时间，不随慢镜变慢。
uniform float flow = 0.0;

uniform vec4 dish : source_color = vec4(0.027, 0.043, 0.039, 1.0);
uniform vec4 ink_top : source_color = vec4(0.169, 0.424, 0.408, 1.0);
uniform vec4 ink_deep : source_color = vec4(0.063, 0.196, 0.196, 1.0);
uniform vec4 ink_edge : source_color = vec4(0.522, 0.733, 0.690, 1.0);
uniform vec4 ink_low : source_color = vec4(0.165, 0.188, 0.180, 1.0);
uniform vec4 gold : source_color = vec4(0.788, 0.643, 0.361, 1.0);
uniform vec4 red : source_color = vec4(0.824, 0.290, 0.196, 1.0);

const float R_IN = 0.86;

float line(float d, float half_w, float aa) {
	return 1.0 - smoothstep(half_w - aa, half_w + aa, abs(d));
}

void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	float r = length(p);
	float aa = fwidth(p.x);
	float disc = 1.0 - smoothstep(R_IN - aa, R_IN + aa, r);

	// 水位线，y 向下为正；两层慢波错开。
	float wave = sin(p.x * 5.0 + flow * 1.6) * 0.012 + sin(p.x * 9.0 - flow * 1.1) * 0.006;
	float surf = R_IN * (1.0 - 2.0 * level) + wave * smoothstep(0.0, 0.05, level) * smoothstep(1.0, 0.95, level);
	float under = smoothstep(-aa, aa, p.y - surf);
	float depth = clamp((p.y - surf) / 1.1, 0.0, 1.0);
	vec3 ink = mix(ink_top.rgb, ink_deep.rgb, sqrt(depth));
	ink = mix(ink, ink_low.rgb, low);
	vec3 edge = mix(ink_edge.rgb, ink_low.rgb * 2.5, low);
	vec3 col = mix(dish.rgb, ink, under);
	col = mix(col, edge, line(p.y - surf - 0.008, 0.008, aa) * 0.8 * smoothstep(0.0, 0.02, level));

	// 起笔门槛：贯穿盘面的细线。
	float gate_y = R_IN * (1.0 - 2.0 * min_level);
	vec3 gate_col = mix(gold.rgb, red.rgb, low);
	col = mix(col, gate_col, line(p.y - gate_y, 0.009, aa) * mix(0.55, 1.0, low));
	float a = disc;

	// 金圈：外圈实线，内圈细线，中间十二道刻度。
	float ring = line(r - 0.965, 0.012, aa);
	float ring_in = line(r - R_IN, 0.006, aa) * 0.55;
	float ang = atan(p.x, -p.y) / TAU * 12.0;
	float tick = line((fract(ang + 0.5) - 0.5) * TAU / 12.0 * r, 0.009, aa) * step(0.90, r) * step(r, 0.965) * 0.7;
	// 门槛在外圈上的短刻度，和右边的「起笔」二字对齐。
	float gate_tick = line(p.y - gate_y, 0.012, aa) * step(R_IN, r) * step(r, 0.965) * step(0.0, p.x);
	float g = max(max(ring, ring_in), tick);
	col = mix(col, gold.rgb, g);
	a = max(a, g);
	col = mix(col, gate_col, gate_tick);
	a = max(a, gate_tick);
	COLOR = vec4(col, a * COLOR.a);
}
