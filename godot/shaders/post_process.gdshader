shader_type canvas_item;

// 后处理着色器（移植自 src/gl/post.ts）
// 冲击波扭曲 + 执笔子弹时间水墨晕染与微缩放 + 宣纸细纹 + 暗角 + HDR 色调映射

uniform int u_wave_count = 0;
uniform vec4 u_waves[8]; // xy = UV center, z = current radius (UV), w = strength
uniform float u_ink_mode = 0.0; // 0..1 when drawing with brush
uniform float u_flash = 0.0;
uniform vec3 u_flash_col = vec3(1.0, 0.92, 0.78);
uniform float u_ca = 0.0;
uniform float u_time = 0.0;
uniform vec2 u_shake = vec2(0.0);

float grain(vec2 p) {
	vec3 p3 = fract(vec3(p.xyx) * 0.1031);
	p3 += dot(p3, p3.yzx + 33.33);
	return fract((p3.x + p3.y) * p3.z);
}

// Khronos PBR Neutral-inspired tonemap preserving vivid cinnabar & cyan HDR glow
vec3 tonemap_neutral(vec3 color) {
	const float start_compression = 0.8 - 0.04;
	const float desaturation = 0.15;
	float x = min(color.r, min(color.g, color.b));
	float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
	color -= offset;
	float peak = max(color.r, max(color.g, color.b));
	if (peak < start_compression) return color;
	float d = 1.0 - start_compression;
	float new_peak = 1.0 - d * d / (peak + d - start_compression);
	color *= new_peak / peak;
	float g = 1.0 - 1.0 / (desaturation * (peak - new_peak) + 1.0);
	return mix(color, vec3(new_peak), g);
}

void fragment() {
	vec2 uv = UV;
	// Subtle camera zoom during ink bullet-time + screen shake
	float zoom = 1.0 - u_ink_mode * 0.022;
	uv = (uv - 0.5) * zoom + 0.5 + u_shake;

	// Shockwave ring distortion
	vec2 aspect = vec2(900.0 / 1200.0, 1.0);
	vec2 disp = vec2(0.0);
	for (int i = 0; i < 8; i++) {
		if (i >= u_wave_count) break;
		vec2 d = (uv - u_waves[i].xy) * aspect;
		float dist = length(d);
		float band = exp(-pow((dist - u_waves[i].z) / 0.035, 2.0));
		disp += normalize(d + vec2(1e-4)) * band * u_waves[i].w * 0.018;
	}
	vec2 suv = clamp(uv + disp, vec2(0.001), vec2(0.999));

	vec3 col;
	if (u_ca > 0.0005) {
		vec2 off = (suv - 0.5) * u_ca * 0.015;
		col.r = texture(TEXTURE, clamp(suv + off, vec2(0.0), vec2(1.0))).r;
		col.g = texture(TEXTURE, suv).g;
		col.b = texture(TEXTURE, clamp(suv - off, vec2(0.0), vec2(1.0))).b;
	} else {
		col = texture(TEXTURE, suv).rgb;
	}

	// Soft 5-tap bloom extraction for bright HDR elements (glow sprites, lasers, mantra, fireballs)
	vec2 px = TEXTURE_PIXEL_SIZE * 3.0;
	vec3 bloom = vec3(0.0);
	vec3 s1 = max(texture(TEXTURE, suv + vec2(px.x, 0.0)).rgb - vec3(0.85), vec3(0.0));
	vec3 s2 = max(texture(TEXTURE, suv - vec2(px.x, 0.0)).rgb - vec3(0.85), vec3(0.0));
	vec3 s3 = max(texture(TEXTURE, suv + vec2(0.0, px.y)).rgb - vec3(0.85), vec3(0.0));
	vec3 s4 = max(texture(TEXTURE, suv - vec2(0.0, px.y)).rgb - vec3(0.85), vec3(0.0));
	vec3 s5 = max(texture(TEXTURE, suv + px * 1.8).rgb - vec3(0.85), vec3(0.0));
	vec3 s6 = max(texture(TEXTURE, suv - px * 1.8).rgb - vec3(0.85), vec3(0.0));
	vec3 s7 = max(texture(TEXTURE, suv + vec2(px.x, -px.y) * 1.8).rgb - vec3(0.85), vec3(0.0));
	vec3 s8 = max(texture(TEXTURE, suv + vec2(-px.x, px.y) * 1.8).rgb - vec3(0.85), vec3(0.0));
	bloom = (s1 + s2 + s3 + s4 + (s5 + s6 + s7 + s8) * 0.7) * 0.16;
	col += bloom * 0.65;

	// Ink bullet-time wash (desaturate into warm Xuan ink tone while preserving bright cinnabar/gold/cyan cues)
	if (u_ink_mode > 0.001) {
		float luma = dot(col, vec3(0.299, 0.587, 0.114));
		float sat = max(col.r, max(col.g, col.b)) - min(col.r, min(col.g, col.b));
		float keep_accent = smoothstep(0.28, 0.75, sat);
		vec3 wash = mix(vec3(luma * 0.92, luma * 0.90, luma * 0.84), col, 0.35 + 0.65 * keep_accent);
		col = mix(col, wash, u_ink_mode * 0.78);
	}

	// Flash overlay
	col = mix(col, u_flash_col, clamp(u_flash, 0.0, 0.65));

	// Vignette (deepens softly during brush time)
	vec2 vc = (UV - 0.5) * vec2(1.0, 1.05);
	float vig = 1.0 - dot(vc, vc) * (0.42 + u_ink_mode * 0.55);
	col *= clamp(vig, 0.38, 1.0);

	// Subtle Xuan paper micro-grain
	float g = (grain(floor(UV * vec2(900.0, 1200.0) * 0.5) + floor(u_time * 12.0)) - 0.5) * 0.022;
	col += g;

	col = tonemap_neutral(max(col, vec3(0.0)));
	COLOR = vec4(col, 1.0);
}
