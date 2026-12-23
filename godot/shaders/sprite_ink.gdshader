shader_type canvas_item;

// 精灵水墨材质：支持烘焙 Albedo + 独立 HDR Glow 图层、受击闪白与高亮染色

uniform sampler2D u_glow_tex : filter_linear;
uniform float u_has_glow = 0.0;
uniform float u_glow_strength = 1.2;
uniform float u_hit_flash = 0.0;
uniform vec3 u_tint = vec3(1.0, 1.0, 1.0);

void fragment() {
	vec4 base = texture(TEXTURE, UV);
	vec3 col = base.rgb * u_tint;
	float alpha = base.a * COLOR.a;

	if (u_has_glow > 0.5) {
		vec4 g = texture(u_glow_tex, UV);
		col += g.rgb * u_glow_strength * 1.4;
		alpha = max(alpha, g.a * COLOR.a * 0.85);
	}

	// Hit flash (warm Xuan gold-white)
	col = mix(col, vec3(1.6, 1.48, 1.25), clamp(u_hit_flash, 0.0, 1.0));
	COLOR = vec4(col * COLOR.rgb, alpha);
}
