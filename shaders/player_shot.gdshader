shader_type canvas_item;
render_mode blend_premul_alpha, unshaded;
// 自机的火羽弹：白热的芯、朱红的弹身、一截短尾。局部 +x 是飞行方向。
// 弹身不透明，压在浅色山水上颜色才不会被冲淡；芯和外晕的亮度超过 1，由泛光带出辉光。
// COLOR.rgb 弹色（线性，可大于 1），COLOR.a 透明度；INSTANCE_CUSTOM.x 是出膛后的秒数。

varying vec2 v_p;
varying flat float v_age;

void vertex() {
	v_p = UV * 2.0 - 1.0;
	v_age = INSTANCE_CUSTOM.x;
}

void fragment() {
	vec2 p = v_p;
	// 宽度：尾部收成一线，头部鼓起再收圆。
	float along = clamp((p.x + 1.0) * 0.5, 0.0, 1.0);
	float w = mix(0.05, 0.50, pow(along, 1.7)) * smoothstep(1.0, 0.62, p.x) + 0.02;
	float y = abs(p.y) / w;
	float tail = smoothstep(-1.0, -0.2, p.x);
	float body = (1.0 - smoothstep(0.75, 1.0, y)) * mix(0.35, 1.0, tail);
	float core = exp(-y * y * 11.0) * smoothstep(-0.9, 0.3, p.x) * smoothstep(1.0, 0.7, p.x);
	float halo = exp(-y * y * 0.40) * 0.42 * tail * smoothstep(1.0, 0.5, p.x);
	// 刚出膛的一瞬更亮，像火星弹出。
	float birth = 1.0 + 1.2 * exp(-v_age * 40.0);
	vec3 col = COLOR.rgb * body * 0.9 + vec3(3.4, 2.9, 2.2) * core * core * birth;
	float a = clamp(body * 0.92, 0.0, 1.0);
	COLOR = vec4((col * a + COLOR.rgb * halo + vec3(3.4, 2.9, 2.2) * core * core * (1.0 - a) * birth) * COLOR.a, a * COLOR.a);
}
