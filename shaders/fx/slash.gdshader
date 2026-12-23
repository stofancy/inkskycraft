shader_type canvas_item;
render_mode blend_premul_alpha, unshaded;
// 斩口的刀光：两头尖、中间略粗的一道，芯白热，刃上一层朱红。出现那一格就是整道（顿帧时停在这一格），
// 随后尾端追着刀尖收过去，越收越细，灭在刀的去向上。
// 用在「Y 轴对齐速度」的粒子上，贴图的下方是刀的去向。寿命由粒子驱动。

uniform vec3 hot = vec3(4.2, 3.3, 2.4);
uniform vec3 edge = vec3(1.9, 0.10, 0.012);
// 方片的长宽（战场单位）与刀光最粗处的半宽。
uniform vec2 box = vec2(48.0, 192.0);
uniform float half_width = 4.0;

varying flat float v_life;

void vertex() {
	v_life = INSTANCE_CUSTOM.y;
}

void fragment() {
	// 第一格先不收，让整道刀光完整地亮出来。
	float t = max(0.0, v_life - 0.16) / 0.84;
	vec2 p = (UV * 2.0 - 1.0) * box * 0.5;
	float half_len = box.y * 0.5;
	// 一点点弧度，像挥出来的，不是尺子画的。
	float u0 = p.y / half_len;
	float x = p.x - 5.0 * (1.0 - u0 * u0) + 2.5;
	float tail = mix(-1.0, 0.86, 1.0 - pow(1.0 - t, 2.2));
	float s = clamp((u0 - tail) / (1.0 - tail), 0.0, 1.0);
	// 最粗处偏向刀尖一侧，两头收成针尖。
	float q = pow(s, 1.35);
	float taper = pow(4.0 * q * (1.0 - q), 1.5);
	float w = half_width * taper * pow(1.0 - t, 0.8);
	float px = length(vec2(dFdx(p.x), dFdy(p.x)));
	float thin = clamp(w / (0.8 * px), 0.0, 1.0);
	w = max(w, 0.8 * px);
	float d = abs(x);
	float core = 1.0 - smoothstep(w * 0.05, w * 0.80, d);
	float blade = 1.0 - smoothstep(w - 0.7 * px, w + 0.7 * px, d);
	float haze = exp(-d / (1.2 + 1.5 * w)) * 0.35 * taper;
	float a = max(blade, haze) * thin * COLOR.a;
	COLOR = vec4(mix(edge, hot, core * (1.0 - 0.6 * t)) * a, a);
}
