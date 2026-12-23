shader_type spatial;
render_mode ambient_light_disabled, specular_disabled, cull_disabled;
// 水墨松：焦墨针叶与树干（自网页版 PINE_SHADE 移植）。
#include "res://shaders/bg/noise.gdshaderinc"

uniform float dyn_gain = 0.6;

varying float v_aux;
varying float v_rnd;
varying float f_nup;

void vertex() {
	v_aux = UV.x;
	v_rnd = INSTANCE_CUSTOM.x;
}

void fragment() {
	f_nup = (INV_VIEW_MATRIX * vec4(NORMAL, 0.0)).y;
	ALBEDO = vec3(1.0);
	ROUGHNESS = 1.0;
	METALLIC = 0.0;
	SPECULAR = 0.0;
}

void light() {
	if (LIGHT_IS_DIRECTIONAL) {
		float sunLit = max(dot(NORMAL, LIGHT), 0.0) * ATTENUATION;
		float lit = 0.18 + 0.22 * f_nup + 0.95 * sunLit;
		vec3 col;
		if (v_aux < -0.5) {
			// 树干：焦墨偏褐，受光面一线
			col = mix(hexc(0x14100c), hexc(0x5a4632), clamp(0.6 * (lit - 0.3), 0.0, 1.0));
		} else {
			// 针叶：焦墨，针尖与受光面略淡（飞白）
			float k = clamp(0.5 * (lit - 0.3) + 0.55 * v_aux + 0.2 * (v_rnd - 0.5), 0.0, 1.0);
			col = mix(hexc(0x0b100f), hexc(0x4a5a52), k * k);
		}
		DIFFUSE_LIGHT += col;
	} else {
		vec3 tint = v_aux < -0.5 ? vec3(0.15) : hexc(0x2a3530) * dyn_gain;
		DIFFUSE_LIGHT += (LIGHT_COLOR / PI) * ATTENUATION * tint;
	}
}
