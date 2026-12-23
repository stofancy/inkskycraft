shader_type canvas_item;
render_mode blend_premul_alpha, unshaded;
// 反击墨矢：被笔截下的敌弹化成一支青金色的短矢，追向最近的敌机。局部 +x 是飞行方向。
// 深青的墨身压在浅色山水上，头部一点白热的芯。COLOR.rgb 是矢色（线性），COLOR.a 是透明度。

varying vec2 v_p;

void vertex() {
	v_p = UV * 2.0 - 1.0;
}

void fragment() {
	vec2 p = v_p;
	// 0 在尾，1 在头。
	float along = (p.x + 1.0) * 0.5;
	float w = mix(0.06, 0.52, pow(along, 2.4)) * smoothstep(1.0, 0.82, p.x) + 0.03;
	float y = abs(p.y) / w;
	float body = (1.0 - smoothstep(0.7, 1.0, y)) * along;
	float core = exp(-y * y * 5.0) * smoothstep(0.35, 0.92, along) * smoothstep(1.0, 0.86, p.x);
	float halo = exp(-y * y * 0.5) * 0.25 * along * along * smoothstep(1.0, 0.6, p.x);
	vec3 ink = COLOR.rgb * 0.12;
	vec3 col = mix(ink, COLOR.rgb, smoothstep(0.2, 0.9, along) * 0.75) * body;
	float a = clamp(body * 0.9, 0.0, 1.0);
	vec3 hot = vec3(2.4, 3.0, 2.5) * core;
	COLOR = vec4((col + hot + COLOR.rgb * halo) * COLOR.a, a * COLOR.a);
}
