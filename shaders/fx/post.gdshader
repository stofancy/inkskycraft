shader_type canvas_item;
render_mode unshaded, blend_disabled;
// 战场整幅画面的后处理，画在战场所有内容之上、泛光之前：
//   1. 冲击波：爆炸处一圈向外扩开的折射，把背景和敌机一起推歪再弹回。
//   2. 执笔：画面褪成水墨（保留朱红），四周压暗并泛一点赭红。
//   3. 全屏闪光、受创时整幅染朱红和色散、四角暗角。
// 读的是引擎提供的屏幕贴图（线性 HDR），输出仍是 HDR，后面的泛光照常生效。

uniform sampler2D screen_tex : hint_screen_texture, repeat_disable, filter_linear;

// 屏幕 UV 换算成战场坐标：world = SCREEN_UV * uv_scale + uv_offset。
uniform vec2 uv_scale = vec2(2133.0, 1200.0);
uniform vec2 uv_offset = vec2(-616.0, 0.0);
// 冲击波：xy 圆心（战场坐标），z 当前半径，w 推开的强度（战场单位）。
uniform vec4 waves[8];
uniform float wave_width[8];
uniform int wave_count = 0;
// 执笔强度 0..1。
uniform float ink_mode = 0.0;
uniform vec3 flash_color = vec3(1.0, 0.95, 0.85);
uniform float flash = 0.0;
// 整幅染色（自机坠毁时染朱红）：按原来的明暗换成这个颜色的深浅。
uniform vec3 stain_color = vec3(1.0, 0.2, 0.1);
uniform float stain = 0.0;
// 色散强度。
uniform float aberration = 0.0;
// 暗角强度。
uniform float vignette = 0.09;

void fragment() {
	vec2 uv = SCREEN_UV;
	vec2 world = uv * uv_scale + uv_offset;
	vec2 push = vec2(0.0);
	for (int i = 0; i < wave_count; i++) {
		vec4 w = waves[i];
		vec2 d = world - w.xy;
		float r = length(d);
		float x = (r - w.z) / wave_width[i];
		push += (d / max(r, 1.0)) * (x * exp(-x * x * 2.0) * w.w);
	}
	uv += push / uv_scale;
	// 战场中心为原点的坐标，用来算暗角和色散方向。
	vec2 pq = (world - vec2(450.0, 600.0)) / vec2(900.0, 1200.0);
	vec3 col;
	if (aberration > 0.0005) {
		vec2 shift = pq * aberration * (0.4 + dot(pq, pq) * 3.0) * vec2(900.0, 1200.0) / uv_scale;
		col.r = texture(screen_tex, uv + shift).r;
		col.g = texture(screen_tex, uv).g;
		col.b = texture(screen_tex, uv - shift).b;
	} else {
		col = texture(screen_tex, uv).rgb;
	}
	float edge = smoothstep(0.25, 0.85, length(pq * vec2(1.0, 0.9)) * 1.25);
	if (ink_mode > 0.0) {
		float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
		float redness = clamp((col.r - max(col.g, col.b)) / max(col.r, 0.001), 0.0, 1.0);
		// 又亮又鲜艳的东西（敌弹、墨墙的石青、火）也留着本色：正要瞄着敌弹落笔，它不能跟着背景一起变灰。
		float top = max(col.r, max(col.g, col.b));
		float chroma = (top - min(col.r, min(col.g, col.b))) / max(top, 0.001);
		// 山水偏黄褐，蓝总是最低的一路；敌弹的青和品红蓝都高，亮度门槛放低，连外圈的辉光一起留住。
		float cool = smoothstep(0.1, 0.4, (col.b - min(col.r, col.g)) / max(top, 0.001));
		float vivid = smoothstep(0.5, 0.8, chroma) * max(smoothstep(0.45, 0.9, top), cool * smoothstep(0.12, 0.35, top));
		vec3 tone = mix(vec3(0.02, 0.018, 0.016), vec3(0.93, 0.88, 0.78), smoothstep(0.0, 1.0, pow(max(lum, 0.0), 0.8)));
		vec3 keep = mix(tone, col, max(smoothstep(0.35, 0.8, redness), vivid));
		col = mix(col, keep, ink_mode * 0.88);
	}
	if (stain > 0.0005) {
		// 四周染成朱红、中间只带一点，中间的敌弹照样看得清。按原来的明暗换成朱红的深浅：
		// 直接加一层红的话，淡底会发粉。
		float l2 = min(dot(col, vec3(0.2126, 0.7152, 0.0722)), 1.0);
		col = mix(col, stain_color * (0.2 + 0.8 * l2), stain * (0.22 + 0.78 * edge));
	}
	col += flash_color * flash;
	col *= 1.0 - (vignette + ink_mode * 0.14) * edge;
	col *= mix(vec3(1.0), vec3(1.0, 0.93, 0.84), edge * ink_mode * 0.8);
	COLOR = vec4(max(col, vec3(0.0)), 1.0);
}
