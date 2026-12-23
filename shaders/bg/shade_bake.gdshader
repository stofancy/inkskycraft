shader_type canvas_item;
render_mode blend_disabled, unshaded;
// 山影：地形和太阳都不动，所以启动时沿着日光往回走一遍，把每处照不照得到太阳存成一张图。
// 输出 R：1 照得到，0 在山影里，影子的边离遮挡物越远越软。
uniform sampler2D hmap : filter_linear, repeat_disable;
// 高度图覆盖范围 (x0, y0, 宽, 高)，y 朝北。
uniform vec4 rect = vec4(-120.0, -430.0, 1140.0, 7200.0);
uniform vec3 sun_dir = vec3(-0.846, 0.130, 0.520);

void fragment() {
	vec2 w = rect.xy + UV * rect.zw;
	float h = textureLod(hmap, UV, 0.0).r + 1.5;
	vec2 dir = normalize(sun_dir.xy);
	float climb = sun_dir.z / length(sun_dir.xy);
	float open = 1.0;
	float t = 5.0;
	for (int i = 0; i < 120; i++) {
		vec2 uv = (w + dir * t - rect.xy) / rect.zw;
		if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) break;
		float over = h + climb * t - textureLod(hmap, uv, 0.0).r;
		open = min(open, 0.5 + 6.0 * over / t);
		t = t * 1.03 + 1.0;
	}
	COLOR = vec4(vec3(smoothstep(0.0, 1.0, open)), 1.0);
}
