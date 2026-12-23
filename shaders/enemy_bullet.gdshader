shader_type canvas_item;
render_mode blend_premul_alpha, unshaded;
// 敌弹（自网页版 src/gl/bullets.ts 移植）：白亮的珠心就是判定圆，外面是色芯、暗色弹身、一圈墨边和很淡的色晕。
// 浅色山水上靠墨边读轮廓，靠珠心读位置。局部 +x 是飞行方向。
// 每发子弹的数据：COLOR.rgb 弹色（线性，可大于 1），COLOR.a 透明度；
// INSTANCE_CUSTOM = (笔锋相位 cos, 相位 sin, 形状 1 米粒 / 5 花瓣, 判定圆半径 ÷ 弹体尺寸)。

uniform float intensity = 1.6;

varying vec2 v_p;
varying flat vec4 v_c;

void vertex() {
	v_p = (UV * 2.0 - 1.0) * 2.4;
	v_c = INSTANCE_CUSTOM;
}

void fragment() {
	vec2 p = v_p;
	vec2 phase = v_c.xy;
	int shape = int(v_c.z + 0.5);
	float hit = v_c.w;
	float rad = length(p);
	float px = length(dFdx(p));
	float aa = px * 0.65;
	float edge = clamp(1.55 * px, 0.12, 0.42);
	float back = max(-p.x, 0.0);
	float d;
	float wash = 1.0;
	if (shape == 1) {
		// 柳叶收尖，叶脉留白。
		float y = p.y + (0.12 + 0.09 * phase.y) * back * back;
		d = max(length(vec2((p.x + 0.46) * 0.49, y)) - 0.66, abs(y) + 0.39 * back - 0.66);
		wash = 1.62 - 0.88 * smoothstep(0.0, 0.16, abs(y + 0.13));
	} else if (shape == 5) {
		// 桃花瓣的凹口朝后，尾瓣轻摆。
		float y = p.y + (0.12 + 0.11 * phase.y) * back;
		vec2 q = vec2((p.x + 0.51) * 0.68, abs(y) - 0.39 * back);
		d = length(q) - 0.76 + 0.12 * back;
		wash = 0.64 + 0.72 * smoothstep(0.0, 0.5, abs(y));
	} else {
		d = rad - 0.88;
	}
	float dist = min(d, rad - hit);
	float mist = max(0.0, 1.0 - 1.22 * max(dist - edge, rad - 1.54));
	if (mist < 0.04) {
		discard;
	}
	float cover = 1.0 - smoothstep(-aa, aa, dist - edge);
	float fill = 1.0 - smoothstep(-aa, aa, dist);
	float center = 1.0 - smoothstep(hit - aa, hit + aa, rad);
	float pearl = 1.0 - smoothstep(hit * 0.56 - aa, hit * 0.56 + aa, rad);
	vec3 tint = COLOR.rgb;
	vec3 pigment = tint * tint * mix(0.18 * wash, 0.46, center);
	vec3 paint = pigment + vec3(1.35, 1.23, 1.08) * pearl;
	vec3 ink = mix(vec3(0.009, 0.005, 0.011), paint * intensity, fill);
	float halo = mist * mist * 0.14;
	COLOR = vec4(mix(tint * halo, ink, cover), cover) * COLOR.a;
}
