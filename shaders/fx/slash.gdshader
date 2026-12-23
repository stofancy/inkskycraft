shader_type canvas_item;
render_mode blend_premul_alpha, unshaded;
// 斩痕：一笔斩中敌机时掠过的一道朱红刀光，中线白热，两端收成尖；边上带一点墨。
// 局部 X 是斩的方向。寿命由粒子驱动。

uniform vec3 hot = vec3(3.6, 2.8, 2.0);
uniform vec3 red = vec3(2.4, 0.30, 0.08);
uniform vec3 ink = vec3(0.02, 0.012, 0.010);

varying float v_life;

void vertex() {
	v_life = INSTANCE_CUSTOM.y;
}

void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	// 刀光从一端扫到另一端，随后整体收细。
	float sweep = smoothstep(-1.0, 1.0, (v_life * 4.0 - 1.0) * 2.0 - p.x + 1.0);
	float taper = pow(max(0.0, 1.0 - p.x * p.x), 0.7);
	float w = taper * mix(0.42, 0.05, smoothstep(0.1, 1.0, v_life));
	float y = abs(p.y) / max(w, 0.001);
	float core = exp(-y * y * 9.0);
	float body = 1.0 - smoothstep(0.6, 1.0, y);
	float edge = smoothstep(0.55, 0.95, y) * (1.0 - smoothstep(0.95, 1.25, y));
	float k = sweep * (1.0 - smoothstep(0.55, 1.0, v_life)) * COLOR.a;
	vec3 col = red * body + hot * core * core * 1.2;
	float a = clamp(body * 0.9 + edge * 0.5, 0.0, 1.0);
	COLOR = vec4((col * body + ink * edge * 0.5) * k, a * k);
}
