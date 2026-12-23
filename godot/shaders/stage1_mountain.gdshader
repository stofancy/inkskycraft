shader_type canvas_item;

// 第一幕 · 墨山晓（移植自 src/bg/stage1.ts）
// 蜿蜒山径 + 山涧溪流 + 干湿浓淡量化墨山 + 谷雾 + 玩家三色火力/爆炸实时动态光影

uniform float u_scroll = 0.0;
uniform float u_time = 0.0;
uniform float u_morning = 0.42;
uniform float u_fog = 0.45;
uniform float u_corrupt = 0.0;
uniform int u_light_count = 0;
uniform vec4 u_light_pos[16]; // xy = playfield (0..900, 0..1200), z = radius, w = intensity
uniform vec4 u_light_col[16]; // rgb = HDR color

float hash21(vec2 p) {
	p = fract(p * vec2(123.34, 456.21));
	p += dot(p, p + 45.32);
	return fract(p.x * p.y);
}

float vnoise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	vec2 u = f * f * (3.0 - 2.0 * f);
	float a = hash21(i);
	float b = hash21(i + vec2(1.0, 0.0));
	float c = hash21(i + vec2(0.0, 1.0));
	float d = hash21(i + vec2(1.0, 1.0));
	return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm(vec2 p) {
	float v = 0.0;
	float a = 0.5;
	mat2 rot = mat2(vec2(0.8, 0.6), vec2(-0.6, 0.8));
	for (int i = 0; i < 4; i++) {
		v += a * vnoise(p);
		p = rot * p * 2.03 + vec2(13.7, 9.2);
		a *= 0.5;
	}
	return v;
}

float ridged(vec2 p) {
	float v = 0.0;
	float a = 0.55;
	float weight = 1.0;
	mat2 rot = mat2(vec2(0.8, -0.6), vec2(0.6, 0.8));
	for (int i = 0; i < 4; i++) {
		float n = 1.0 - abs(vnoise(p) * 2.0 - 1.0);
		n = n * n * weight;
		weight = clamp(n * 1.8, 0.2, 1.0);
		v += n * a;
		p = rot * p * 2.12 + vec2(5.2, 11.4);
		a *= 0.5;
	}
	return v;
}

float path_c(float y) {
	return 450.0 + 34.0 * sin(y * 0.0011 + 4.0) + 12.0 * sin(y * 0.0037 + 1.0);
}

float stream_x(float y) {
	return path_c(y) + 76.0 * sin(y * 0.0045 + 2.0) + 9.0 * sin(y * 0.017);
}

float stream_w(float y) {
	return 30.0 + 7.0 * sin(y * 0.012) + 4.0 * sin(y * 0.031);
}

float terrain_h(vec2 w) {
	float pc = path_c(w.y);
	float ad = abs(w.x - pc);
	vec2 wq = w + 60.0 * vec2(vnoise(w * 0.004), vnoise(w * 0.004 + 9.0));
	float r = ridged(wq * 0.0032 + vec2(3.1, 7.7));
	r = 0.82 * r + 0.22 * ridged(wq * 0.0095 + vec2(1.7, 4.4));
	float n2 = fbm(w * 0.011 + 5.0);
	float rise = smoothstep(88.0, 330.0, ad);
	float mtn = (62.0 + 390.0 * pow(max(r, 0.0), 1.35) + 56.0 * n2) * rise;
	float valley = 2.0 + 10.0 * n2 * smoothstep(20.0, 140.0, ad);
	float h = valley + mtn;

	float bank = abs(w.x - stream_x(w.y)) - stream_w(w.y);
	float bed = (1.0 - smoothstep(-3.0, 14.0, bank)) * (1.0 - smoothstep(22.0, 62.0, h));
	return mix(h, -2.0, bed);
}

void fragment() {
	// Playfield coordinates: x in [0, 900], y in [0, 1200] (top = 0, bottom = 1200)
	vec2 screen_pos = UV * vec2(900.0, 1200.0);
	// Slight top-down perspective compression toward horizon
	float persp = mix(1.18, 0.94, UV.y);
	vec2 w = vec2(450.0 + (screen_pos.x - 450.0) * persp, u_scroll + (1200.0 - screen_pos.y) * mix(1.22, 0.96, UV.y));

	float h = terrain_h(w);
	float eps = 7.5;
	float hx = terrain_h(w + vec2(eps, 0.0));
	float hy = terrain_h(w + vec2(0.0, eps));
	vec3 n = normalize(vec3((h - hx) / eps, (h - hy) / eps, 1.0));

	vec3 sun_dir = normalize(vec3(-0.78, 0.12, 0.52));
	float sun_lit = clamp(dot(n, sun_dir), 0.0, 1.0);

	// Dynamic combat illumination (player weapons, brush sparks, explosions)
	vec3 dyn = vec3(0.0);
	for (int i = 0; i < 16; i++) {
		if (i >= u_light_count) break;
		vec2 d = screen_pos - u_light_pos[i].xy;
		float rad = max(u_light_pos[i].z, 1.0);
		float att = exp(-dot(d, d) / (rad * rad * 0.55)) * u_light_pos[i].w;
		dyn += u_light_col[i].rgb * att;
	}

	vec3 paper = mix(vec3(0.573, 0.702, 0.675), vec3(0.957, 0.804, 0.557), u_morning);
	vec3 ink_tone = vec3(0.145, 0.255, 0.278);

	float lit = 0.42 + 0.18 * n.z + 0.82 * sun_lit + dot(dyn, vec3(0.32));
	float dn = clamp(1.24 - lit, 0.0, 1.0);
	float q = (dn + 0.12 * (vnoise(w * 0.018 + 3.0) - 0.5)) * 3.0;
	float lvl = floor(q);
	float block_d = (lvl + smoothstep(0.30, 0.70, fract(q))) / 3.0;

	// Ink ridge outlines (cunfa dry-brush contours)
	float slope = length(n.xy) / max(n.z, 0.25);
	float contour = smoothstep(0.45, 1.35, slope) * (0.45 + 0.55 * vnoise(w * 0.055));
	vec3 col = mix(paper, ink_tone, clamp(block_d * 0.82 + contour * 0.28, 0.0, 0.96));

	// Darken deep valleys slightly, brighten high sunlit ridges
	col *= mix(0.86, 1.08, smoothstep(30.0, 320.0, h));

	// Pine canopy stippling on mid-slopes
	float pine_zone = smoothstep(45.0, 130.0, h) * (1.0 - smoothstep(230.0, 320.0, h));
	float pine_dots = smoothstep(0.62, 0.78, vnoise(w * 0.065 + vec2(4.0, 2.0)));
	col = mix(col, vec3(0.10, 0.18, 0.15), pine_zone * pine_dots * 0.45);

	// Winding mountain river in the gorge
	float stream_mask = 1.0 - smoothstep(-1.5, 4.5, h);
	if (stream_mask > 0.01) {
		float ripple = vnoise(vec2(w.x * 0.045, w.y * 0.024 + u_time * 1.4));
		float spec = smoothstep(0.68, 0.92, ripple) * (0.55 + 0.45 * u_morning);
		vec3 water = mix(vec3(0.18, 0.34, 0.37), vec3(0.66, 0.76, 0.71), 0.35 + 0.45 * ripple);
		water += vec3(0.95, 0.86, 0.62) * spec * 0.32 + dyn * 0.22;
		col = mix(col, water, stream_mask);
	}

	// Drifting mountain valley mist
	float mist_n = fbm(vec2(w.x * 0.0045 - u_time * 0.06, w.y * 0.0032 - u_time * 0.03));
	float valley_mist = (1.0 - smoothstep(10.0, 190.0, h)) * mist_n * u_fog;
	float horizon_mist = smoothstep(0.32, 0.0, UV.y) * 0.34;
	vec3 mist_col = mix(vec3(0.76, 0.84, 0.81), vec3(0.96, 0.89, 0.76), u_morning);
	col = mix(col, mist_col, clamp(valley_mist * 0.72 + horizon_mist, 0.0, 0.78));

	// Dynamic light tinting on terrain and mist
	col += dyn * 0.16;

	// Subtle corruption veins (when boss phase escalates)
	if (u_corrupt > 0.01) {
		float vein = smoothstep(0.74, 0.86, ridged(w * 0.014)) * smoothstep(120.0, 260.0, h);
		col = mix(col, vec3(1.2, 0.36, 0.14), vein * u_corrupt * 0.65);
	}

	// Keep backdrop slightly subdued so bullets, Zhuque, and ink strokes stay razor-clear
	col = mix(col, col * 0.72, 0.28);

	COLOR = vec4(col, 1.0);
}
