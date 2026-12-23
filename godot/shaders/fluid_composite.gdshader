shader_type canvas_item;

// 墨流体合成着色器（移植自 src/gl/fluid.ts COMPOSITE）
// 渲染墨汁浓淡边缘（水墨渗边 + 宣纸噪点）与 HDR 自发光层叠加

uniform sampler2D u_ink_tex : filter_linear, repeat_disable;
uniform sampler2D u_glow_tex : filter_linear, repeat_disable;
uniform vec2 u_texel = vec2(0.002778, 0.002083);
uniform float u_opacity = 0.92;
uniform float u_glow_mul = 1.35;

float paper_hash(vec2 p) {
	vec3 p3 = fract(vec3(p.xyx) * 0.1031);
	p3 += dot(p3, p3.yzx + 33.33);
	return fract((p3.x + p3.y) * p3.z);
}

void fragment() {
	vec4 ink = texture(u_ink_tex, UV);
	float a = ink.a;
	vec3 glow = texture(u_glow_tex, UV).rgb * u_glow_mul;

	if (a < 0.002 && max(glow.r, max(glow.g, glow.b)) < 0.002) {
		COLOR = vec4(0.0);
	} else if (a < 0.002) {
		// Additive-like glow with soft alpha
		float lum = clamp(max(glow.r, max(glow.g, glow.b)), 0.0, 1.0);
		COLOR = vec4(glow, lum * 0.85);
	} else {
		vec2 t = u_texel * 1.5;
		float gx = texture(u_ink_tex, UV + vec2(t.x, 0.0)).a - texture(u_ink_tex, UV - vec2(t.x, 0.0)).a;
		float gy = texture(u_ink_tex, UV + vec2(0.0, t.y)).a - texture(u_ink_tex, UV - vec2(0.0, t.y)).a;
		float edge = clamp(length(vec2(gx, gy)) * 4.0, 0.0, 1.0);
		float grain = paper_hash(floor(UV / u_texel * 2.0)) * 0.24 + 0.88;
		float final_a = clamp((a * 0.85 + edge * 0.48 * smoothstep(0.02, 0.2, a)) * grain * u_opacity, 0.0, 0.92);
		vec3 pig = ink.rgb / max(a, 0.001);
		// Edge darkening (ink bleed pooling at boundary)
		pig = mix(pig, pig * 0.55, edge * 0.5);
		COLOR = vec4(pig + glow / max(final_a, 0.25), final_a);
	}
}
