shader_type canvas_item;
render_mode blend_premul_alpha, unshaded;
// 墨晕：一小团墨落在纸上，迅速洇开，边洇边淡。起笔的笔尖落纸、敌弹化成墨都用它。
// glow 大于 0 时，最初是一粒带颜色的亮点（颜色由 tint 定），亮点缩进去的同时墨从里面洇出来。寿命由粒子驱动。
#include "res://shaders/fx/fx_noise.gdshaderinc"

uniform vec3 ink = vec3(0.010, 0.012, 0.014);
// 最浓时看上去的深浅（0 纸色，1 全黑）。
uniform float depth = 0.6;
uniform float glow = 0.0;
uniform vec3 tint = vec3(1.0);
// 开始和洇到最后的半径（相对方片半边长）。
uniform float from = 0.20;
uniform float to = 0.72;

varying flat float v_life;
// 每一粒自己的随机数，取自放出时抽的角度。不能用 INSTANCE_ID：实测在常驻池里它逐帧会变，形状跟着乱跳。
varying flat float v_seed;

void vertex() {
	v_life = INSTANCE_CUSTOM.y;
	v_seed = INSTANCE_CUSTOM.x;
}

void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	float r = length(p);
	if (r > 1.0) {
		discard;
	}
	float t = v_life;
	vec2 o = vec2(v_seed, fract(v_seed * 7.31)) * 60.0;
	float spread = 1.0 - pow(1.0 - t, 3.0);
	float rad = mix(from, to, spread);
	// 轮廓：大处不圆，小处沿纸的纤维往外钻；越洇越毛。
	// 取样前先转个随机角度、再扭一下：不然噪声的方格会在墨团上露出横平竖直的边。
	float turn = v_seed * 40.0;
	vec2 q = mat2(vec2(cos(turn), sin(turn)), vec2(-sin(turn), cos(turn))) * p;
	q += 0.55 * (vec2(fx_gfbm(q * 1.9 + o + 3.0), fx_gfbm(q.yx * 1.9 + o.yx + 21.0)) - 0.5);
	float big = fx_gnoise(q * 1.5 + o) - 0.5;
	float fibre = fx_gfbm(q * 3.6 + o.yx) - 0.5;
	float f = rad * (1.0 + 1.3 * big) + fibre * mix(0.10, 0.34, spread) - r;
	float px = fwidth(p.x);
	// 一边洇散了，一边还留着利落的墨边。
	float loose = spread * smoothstep(0.35, 0.65, fx_gnoise(q * 1.7 + o.yx + 9.0));
	float body = smoothstep(-px, px + 0.03 + 0.42 * loose, f);
	// 墨边积得略深，里面随墨洇开而变淡。
	float rim = exp(-max(f, 0.0) * 18.0) * 0.45 * (1.0 - loose);
	float load = (0.62 + 1.1 * fibre + 0.7 * big + rim) * mix(1.0, 0.36, spread);
	float dark = body * clamp(load, 0.0, 1.0) * depth * (1.0 - smoothstep(0.35, 1.0, t));
	float a = (1.0 - pow(1.0 - dark, 2.2)) * COLOR.a;
	vec3 col = ink * a;
	if (glow > 0.0) {
		float left = 1.0 - smoothstep(0.0, 0.19, t);
		float gr = mix(0.10, 0.48, left) * (1.0 + 0.7 * big);
		float g = (1.0 - smoothstep(gr * 0.35, gr, r)) * smoothstep(0.0, 0.25, left);
		vec3 light = tint * glow + vec3(1.5) * exp(-r * r / (gr * gr * 0.06 + 0.001)) * left;
		col = mix(col, light, g);
		a = mix(a, 1.0, g);
	}
	COLOR = vec4(col, a);
}
