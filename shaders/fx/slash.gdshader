shader_type canvas_item;
render_mode blend_premul_alpha, unshaded;
// 斩痕：一笔斩中敌机时沿笔画掠过的一道刀光。很细、两端收尖、中线白热、外面一层朱红的晕；
// 先从一端扫到另一端，随后整条收细熄灭。局部 X 是斩的方向。寿命由粒子驱动。

uniform vec3 hot = vec3(3.8, 3.0, 2.2);
uniform vec3 red = vec3(2.6, 0.34, 0.07);
// 刀光最粗处的半宽（相对方片半边长）。
uniform float thick = 0.045;

varying float v_life;

void vertex() {
	v_life = INSTANCE_CUSTOM.y;
}

void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	float t = v_life;
	// 扫过：前五分之一寿命里，亮的部分从一端推进到另一端。
	float x01 = p.x * 0.5 + 0.5;
	float front = t / 0.2 * 1.15;
	float sweep = 1.0 - smoothstep(front - 0.12, front, x01);
	// 两端收尖。
	float taper = pow(max(0.0, 1.0 - p.x * p.x), 0.6);
	float w = max(0.0005, taper * mix(thick, thick * 0.16, smoothstep(0.12, 1.0, t)));
	float y = abs(p.y) / w;
	float core = exp(-y * y * 1.6);
	float halo = exp(-abs(p.y) / (w * 2.6 + 0.012)) * taper;
	float k = sweep * (1.0 - smoothstep(0.45, 1.0, t)) * COLOR.a;
	vec3 col = hot * core * 1.3 + red * (core * 0.6 + halo * 0.55);
	float a = clamp(core * 0.95 + halo * 0.28, 0.0, 1.0);
	COLOR = vec4(col * k, a * k);
}
