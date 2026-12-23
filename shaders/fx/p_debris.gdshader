shader_type canvas_item;
render_mode blend_premul_alpha, unshaded;
// 碎片：敌机炸开后的纸片和铜片。翻滚（横向缩放来回翻面）、越落越小越暗，像掉进山谷里。
// 一半是烧焦的深色，一半是原本的颜色；翻到背面时颜色更暗。
#include "res://shaders/fx/fx_noise.gdshaderinc"

uniform vec3 col_main = vec3(0.86, 0.72, 0.42);
uniform vec3 col_alt = vec3(0.62, 0.16, 0.07);
uniform vec3 col_char = vec3(0.03, 0.028, 0.026);
// 每秒翻几圈。
uniform float tumble = 2.6;

varying float v_life;
varying float v_rand;
varying float v_flip;

void vertex() {
	v_life = INSTANCE_CUSTOM.y;
	v_rand = fx_hash1(float(INSTANCE_ID));
	float phase = TIME * tumble * (0.6 + 0.9 * v_rand) * 6.2832 + v_rand * 31.0;
	v_flip = cos(phase);
	VERTEX.x *= max(0.12, abs(v_flip));
}

void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	// 形状：方片被四刀斜切，每片的刀口角度和深浅都不同，得到三角或不规则四边的碎片。
	float d = -10.0;
	for (int i = 0; i < 4; i++) {
		float fi = float(i);
		float ai = v_rand * 6.2832 + fi * 1.5708 + (fx_hash1(v_rand * 57.0 + fi) - 0.5) * 1.2;
		float di = 0.34 + 0.38 * fx_hash1(v_rand * 23.0 + fi * 3.0);
		d = max(d, dot(p, vec2(cos(ai), sin(ai))) - di);
	}
	float shape = 1.0 - smoothstep(-0.07, 0.01, d);
	float r1 = fx_hash1(v_rand * 91.0 + 1.0);
	vec3 base = mix(col_main, col_alt, step(0.55, r1));
	base = mix(base, col_char, step(0.62, v_rand) * smoothstep(-0.2, 0.5, p.y + (fx_noise(p * 3.0 + v_rand * 9.0) - 0.5)));
	// 背面更暗；越落越暗。
	base *= mix(0.45, 1.0, step(0.0, v_flip)) * (1.0 - 0.55 * v_life);
	// 刚炸开时还烧着：火从一头往另一头退，退过的地方留一道焦痕。只烧一头，不描一圈边，否则像空心的线框。
	float burn_dir = v_rand * 40.0;
	float along = dot(p, vec2(cos(burn_dir), sin(burn_dir))) + 0.8 * (fx_noise(p * 2.2 + v_rand * 19.0) - 0.5);
	float front = mix(-0.75, 1.35, smoothstep(0.0, 0.30, v_life * (0.7 + 0.9 * r1)));
	float hot = smoothstep(front, front + 0.55, along);
	base = mix(base, col_char, 0.55 * smoothstep(front - 0.60, front + 0.05, along));
	base = mix(base, mix(vec3(1.5, 0.12, 0.01), vec3(2.9, 0.95, 0.10), hot), smoothstep(0.0, 0.35, hot));
	float a = shape * (1.0 - smoothstep(0.75, 1.0, v_life)) * COLOR.a;
	COLOR = vec4(base * a, a);
}
