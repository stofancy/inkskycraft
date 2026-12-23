shader_type spatial;
render_mode ambient_light_disabled, specular_disabled, cull_disabled, shadows_disabled, depth_draw_never;
// 水墨松：每棵是松树画稿（scripts/bg/pine_paint.gd）里的一格，在这里上色。
// 朝阳的坡上树色淡而暖，背阴的坡上重而偏石青；一棵一个浓淡，根脚化进自己坡上的云气。
// 最重处也比战场上的笔迹和敌机淡。
#include "res://shaders/bg/noise.gdshaderinc"

// 松树画稿：R 墨的浓淡，G 赭石，B 受光，A 盖住多少（颜色已乘过 A）。
uniform sampler2D atlas : filter_linear_mipmap_anisotropic, repeat_disable;
uniform vec2 atlas_grid = vec2(4.0, 2.0);
uniform sampler2D hmap : filter_linear, repeat_disable;
uniform sampler2D shade_map : filter_linear, repeat_disable, hint_default_white;
// 高度图覆盖范围 (x0, y0, 宽, 高)，y 朝北。
uniform vec4 hrect = vec4(-120.0, -430.0, 1140.0, 7200.0);
uniform vec3 sun_dir = vec3(-0.846, 0.130, 0.520);
uniform float dawn = 0.45;
uniform float fog_amount = 0.8;
// 动态光（爆炸、枪口）的强度。
uniform float dyn_gain = 0.75;

varying vec2 v_uv;
// 离树根的高度，约 0..1。
varying float v_up;
// 这棵树的浓淡、受光、被谷雾盖住多少。
varying flat float v_rnd;
varying flat float v_sun;
varying float v_mist;

void vertex() {
	vec3 root = MODEL_MATRIX[3].xyz;
	vec2 at = vec2(root.x, -root.z);
	vec4 hm = textureLod(hmap, (at - hrect.xy) / hrect.zw, 0.0);
	v_sun = max(dot(normalize(vec3(-hm.g, -hm.b, 1.0)), sun_dir), 0.0) * textureLod(shade_map, (at - hrect.xy) / hrect.zw, 0.0).r;
	// INSTANCE_CUSTOM：x 随机数，y 第几种树形，z 是否左右翻转
	vec2 cell = vec2(mod(INSTANCE_CUSTOM.y, atlas_grid.x), floor(INSTANCE_CUSTOM.y / atlas_grid.x));
	v_uv = (cell + vec2(mix(UV.x, 1.0 - UV.x, INSTANCE_CUSTOM.z), UV.y)) / atlas_grid;
	v_up = UV2.y;
	v_rnd = INSTANCE_CUSTOM.x;
	vec3 wp = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	// 树梢随风轻轻摆
	wp.x += 1.3 * v_up * v_up * sin(TIME * 0.9 + root.z * 0.011 + v_rnd * 6.28);
	v_mist = valley_mist(vec3(wp.x, -wp.z, root.y + 0.6 * (wp.y - root.y)), TIME, fog_amount);
	vec4 view = VIEW_MATRIX * vec4(wp, 1.0);
	POSITION = PROJECTION_MATRIX * view;
	// 树是一张竖着的画，两侧会插进坡里被切出直边。深度按往镜头靠近一截来比，只有前面真有山梁时才被挡住。
	vec4 closer = PROJECTION_MATRIX * vec4(view.xy, view.z + 70.0, 1.0);
	POSITION.z = closer.z / closer.w * POSITION.w;
}

void fragment() {
	vec4 t = texture(atlas, v_uv);
	if (t.a < 0.012) discard;
	t.rgb /= t.a;
	// 上色先放在 ALBEDO 里过一道，到 light() 里再取用
	float tone = clamp(t.r * mix(1.12, 0.78, smoothstep(0.1, 0.8, v_sun)) + 0.30 * (v_rnd - 0.55) - 0.10 * t.b, 0.0, 1.0);
	float cool = clamp(0.85 - 0.9 * v_sun + 0.5 * (v_rnd - 0.5), 0.0, 1.0);
	vec3 pale = mix(hexc(0xb4b8a2), hexc(0xa6b7b4), cool);
	vec3 deep = mix(hexc(0x55615a), hexc(0x44575e), cool);
	vec3 bark = mix(hexc(0xb7a48c), hexc(0x564b45), tone);
	vec3 col = mix(mix(pale, deep, tone), bark, t.g);
	vec3 paper = paper_of(dawn);
	ALBEDO = mix(col, paper, v_mist * 0.85);
	ALPHA = t.a * mix(0.72, 0.96, smoothstep(-0.05, 0.30, v_up)) * (1.0 - 0.5 * v_mist);
	ROUGHNESS = 1.0;
	METALLIC = 0.0;
	SPECULAR = 0.0;
}

void light() {
	if (LIGHT_IS_DIRECTIONAL) {
		DIFFUSE_LIGHT += vec3(1.0);
	} else {
		DIFFUSE_LIGHT *= flash_tint(LIGHT_COLOR, ATTENUATION, dyn_gain);
	}
}
