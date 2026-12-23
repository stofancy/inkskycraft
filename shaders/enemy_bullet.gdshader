shader_type canvas_item;
render_mode blend_premul_alpha, unshaded;
// 敌弹：白热的芯、饱和的色身、彩色辉光、顺着飞行方向的短尾，没有描边。局部 +x 是飞行方向，长度都是战场逻辑单位。
// 浅色山水上纯加色的光显不出来，所以每颗弹先垫一层柔和的墨晕，再在上面画弹体。
// 每颗弹画三个实例，INSTANCE_CUSTOM = (尾巴摆动相位 cos, 相位 sin, 形状 1 米粒 / 5 花瓣, 层 0 墨晕 / 1 色身 / 2 白芯)。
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
		// 墨色是带弹色的深色而不是死黑：亮山石上照样压得深，底子本来就暗时几乎不再变暗，只染上一点颜色。
		COLOR = vec4((COLOR.rgb * COLOR.rgb * 0.045 + vec3(0.03)) * wash, wash);
	} else {
		vec3 tint = COLOR.rgb;
		vec3 pure = tint * tint;
		// u：到弹体边缘的相对距离，0 在中轴、1 在边上；heat：白热的程度；body：不透明度。
		float u;
		float heat;
		float body;
		float flow = 0.0;
		if (rice) {
			// 米粒：细长，头圆尾尖，尾梢轻摆；白热从芯里顺着中轴一直拖进尾巴，越往后越细。
			float y = p.y + 0.05 * back * lick(p.x, 0.28, ph);
			float t = clamp((p.x + 30.0) / 30.0, 0.0, 1.0);
			float nose = clamp(p.x / 9.0, 0.0, 1.0);
			float w = 6.6 * pow(t, 1.4) * sqrt(1.0 - nose * nose) + 0.4;
			u = abs(y) / w;
			body = (1.0 - smoothstep(0.5, 1.0, u)) * smoothstep(-30.0, -10.0, p.x) * (1.0 - smoothstep(8.0, 9.4, p.x));
			vec2 q = vec2(p.x > 0.0 ? p.x / 6.6 : p.x / 16.0, y / (hit_radius * 0.9));
			heat = 1.0 - smoothstep(0.35, 1.0, length(q));
		} else {
			// 花瓣：一团圆胖的光，身后收成一条短尾，尾梢轻摆。从白芯到色身到外圈一路化开，哪里都没有边线。
			float y = p.y + 0.09 * back * lick(p.x, 0.3, ph);
			float m = length(vec2(p.x > 0.0 ? p.x : p.x * 0.5, y * (1.0 + 0.004 * back * back + 0.03 * back)));
			u = m / 12.8;
			body = 1.0 - smoothstep(0.3, 1.0, u);
			body *= body * 0.4 + 0.6;
			// 尾巴里有隐约的亮丝往后流。
			flow = sin(y * 1.5 + 1.6 * lick(p.x, 0.4, ph)) * smoothstep(1.0, 9.0, back);
			heat = 1.0 - smoothstep(0.3, 1.6, length(vec2(p.x > 0.0 ? p.x : p.x * 0.52, y * (1.0 + 0.07 * back))) / hit_radius);
		}
		if (v_c.w < 1.5) {
			// 色身：边上是最浓的本色，往里越来越亮。
			vec3 col = rice ? mix(tint * 0.85, pure * 0.36, smoothstep(0.1, 0.8, u))
					: mix(tint * 1.2 + vec3(0.25), pure * 0.6, smoothstep(0.2, 0.72, u - 0.06 * flow));
			// 彩色辉光：半遮半加，淡底上也有颜色。
			float glow = exp(-d * d / (rice ? 52.0 : 80.0));
			vec3 light = pure * glow * (rice ? 0.36 : 0.3);
			float a = body + (1.0 - body) * glow * (rice ? 0.5 : 0.3);
			COLOR = vec4(col * body + light * (1.0 - body), a) * COLOR.a;
		} else {
			// 芯：从弹色一路烧成白，中间没有分界线。单独一层画在所有色身上面，两颗弹叠在一起时两个芯都露得出来。
			float warm = smoothstep(0.0, 0.5, heat);
			float white = smoothstep(0.4, 1.0, heat);
			// 白芯只比 1 高一点：全屏泛光是按「超过 1 的部分」取光的，芯太亮会晕出一圈白，把弹色冲淡。
			vec3 col = (tint * 1.4 + vec3(0.12)) * warm * (1.0 - white) + (vec3(1.5) + tint * 0.3) * white;
			COLOR = vec4(col, 1.0 - (1.0 - warm) * (1.0 - white)) * body * COLOR.a;
		}
	}
}
