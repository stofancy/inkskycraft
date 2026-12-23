shader_type canvas_item;
render_mode blend_premul_alpha, unshaded;
// 敌弹：白热的芯、饱和的色身、彩色辉光、顺着飞行方向的短尾，没有描边。局部 +x 是飞行方向，长度都是战场逻辑单位。
// 浅色山水上纯加色的光显不出来，所以每颗弹先垫一层柔和的墨晕，再在上面画弹体。
// 每颗弹画两个实例，INSTANCE_CUSTOM = (火舌相位 cos, 相位 sin, 形状 1 米粒 / 5 花瓣, 层 0 墨晕 / 1 弹体)。
// COLOR.rgb 弹色（线性，可大于 1），COLOR.a 透明度。

// 方片范围：中心沿 x 的偏移、半长、半宽。由 enemy_bullets.gd 写入。
uniform vec3 rice_box = vec3(-5.0, 26.5, 19.5);
uniform vec3 petal_box = vec3(-1.5, 25.5, 22.0);
// 判定圆半径；亮芯按它画。
uniform float hit_radius = 4.2;
// 墨晕最深处的不透明度。
uniform float wash_depth = 0.8;

varying vec2 v_p;
varying flat vec4 v_c;

void vertex() {
	v_c = INSTANCE_CUSTOM;
	vec3 box = v_c.z < 3.0 ? rice_box : petal_box;
	v_p = (UV * 2.0 - 1.0) * box.yz + vec2(box.x, 0.0);
}

// 沿尾巴往后跑的波：k 是疏密，h 是第几倍频。
float lick(float x, float k, vec2 ph) {
	return sin(x * k) * ph.x + cos(x * k) * ph.y;
}

void fragment() {
	vec2 p = v_p;
	vec2 ph = v_c.xy;
	vec2 ph2 = vec2(ph.x * ph.x - ph.y * ph.y, 2.0 * ph.x * ph.y);
	bool rice = v_c.z < 3.0;
	float back = max(-p.x, 0.0);

	// 到弹体中轴的距离，辉光和墨晕都按它散开；轴往尾巴方向收细。
	float spine = rice ? 11.0 : 5.0;
	float d = length(vec2(p.x - clamp(p.x, -spine, 2.0), p.y));

	if (v_c.w < 0.5) {
		// 散到这个距离正好收到零，不会在方片边上切出一条直边。
		float reach = rice ? 17.0 : 19.0;
		// 边缘略有起伏，像墨在纸上洇开。
		float a = atan(p.y, p.x + spine * 0.5);
		d *= 1.0 + 0.07 * sin(a * 3.0 + ph.x * 0.6) + 0.05 * sin(a * 5.0 - ph.y * 0.8);
		float fade = max(1.0 - d * d / (reach * reach), 0.0);
		float wash = wash_depth * fade * fade * COLOR.a;
		// 墨里带一点弹色，不是死黑。
		COLOR = vec4(COLOR.rgb * COLOR.rgb * 0.012 * wash, wash);
	} else {
		vec3 tint = COLOR.rgb;
		vec3 pure = tint * tint;
		vec3 hot = vec3(3.0) + tint * 0.6;
		float body;
		float u;
		float core;
		if (rice) {
			// 米粒：细长，头圆尾尖，尾梢轻摆。
			float y = p.y + 0.05 * back * lick(p.x, 0.28, ph);
			float t = clamp((p.x + 30.0) / 30.0, 0.0, 1.0);
			float nose = clamp(p.x / 9.0, 0.0, 1.0);
			float w = 5.6 * pow(t, 1.4) * sqrt(max(1.0 - nose * nose, 0.0)) + 0.01;
			u = abs(y) / w;
			body = (1.0 - smoothstep(0.7, 1.0, u)) * smoothstep(-30.0, -12.0, p.x);
			vec2 q = vec2(p.x > 0.0 ? p.x / 5.4 : p.x / 10.0, y / (hit_radius * 0.68));
			core = 1.0 - smoothstep(0.5, 1.0, length(q));
		} else {
			// 花瓣：一团圆胖的火，身后拖三道短火舌。
			float wob = lick(p.x, 0.42, ph) + 0.5 * lick(p.x, 0.9, ph2);
			float y = p.y + wob * back * 0.10;
			float r = 8.8;
			float reach = 14.5 + 5.5 * cos(y * 1.0) + 1.6 * ph.x;
			vec2 q = vec2(p.x > 0.0 ? p.x / r : p.x / reach, y / r);
			u = length(q);
			body = 1.0 - smoothstep(0.78, 1.0, u);
			core = 1.0 - smoothstep(0.62, 1.05, length(vec2(p.x > 0.0 ? p.x : p.x * 0.72, y)) / hit_radius);
		}
		// 色身：贴着芯最亮，往外越来越浓，到边上柔和地散进墨晕。
		vec3 col = mix(tint * 0.95, pure * 0.32, smoothstep(0.15, 0.85, u));
		col = mix(col, hot, core);
		body = max(body, core);
		// 彩色辉光：半遮半加，淡底上也有颜色。
		float glow = exp(-d * d / (rice ? 48.0 : 80.0));
		vec3 light = pure * glow * 0.28;
		float a = body + (1.0 - body) * glow * 0.3;
		COLOR = vec4(col * body + light * (1.0 - body), a) * COLOR.a;
	}
}
