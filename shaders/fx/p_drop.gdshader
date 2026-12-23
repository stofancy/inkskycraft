shader_type canvas_item;
render_mode blend_premul_alpha, unshaded;
// 飞墨：爆炸甩出去的墨滴。大小悬殊，多数是一闪就干的细点，少数是拖着尾巴的大滴：头圆而浓，尾巴越拖越细、越淡，
// 半路断成几截。用在「Y 轴对齐速度」的粒子上，贴图的下方是前进方向；飞得慢了，方片变短，尾巴跟着收回去。
#include "res://shaders/fx/fx_noise.gdshaderinc"

instance uniform float seed = 0.0;
uniform vec3 ink = vec3(0.010, 0.012, 0.014);
// 最小的墨点是最大的几分之几。
uniform float tiny = 0.20;
// 常驻粒子池用：给 1，大小按放出时给定的随机数抽（池子里的粒子编号不固定，拿它抽会逐帧乱跳）；一次性喷发用不着，保持 0。
uniform float shuffle = 0.0;

varying float v_life;
varying flat vec3 v_rand;
varying flat float v_big;

void vertex() {
	v_life = INSTANCE_CUSTOM.y;
	float id = mix(float(INSTANCE_ID) + seed * 4.1, INSTANCE_CUSTOM.w * 613.0, shuffle);
	v_rand = vec3(fx_hash1(id), fx_hash1(id + 29.0), fx_hash1(id + 71.0));
	// 三次方：八成的墨点都偏小，偶尔才有一颗大的。
	v_big = v_rand.x * v_rand.x * v_rand.x;
	VERTEX *= mix(tiny, 1.0, v_big) * vec2(1.0, mix(1.0, 1.7, v_rand.y * sqrt(v_big)));
}

void fragment() {
	vec2 uv = UV * 2.0 - 1.0;
	// 一个屏幕像素合多少贴图单位；两个方向之比就是方片现在的长宽比。
	float sx = length(vec2(dFdx(uv.x), dFdy(uv.x)));
	float sy = length(vec2(dFdx(uv.y), dFdy(uv.y)));
	float tall = max(1.0, sx / max(sy, 0.00001));
	vec2 p = vec2(uv.x, uv.y * tall);
	float head_y = tall - 0.66;
	// u：从头（0）到尾梢（1）。
	float u = clamp((head_y - p.y) / (head_y + tall), 0.0, 1.0);
	float bend = (fx_noise(vec2(u * 2.6 + v_rand.y * 31.0, v_rand.z * 17.0)) - 0.5) * 1.1 * u;
	float beads = fx_noise(vec2(u * 7.0 + v_rand.z * 23.0, v_rand.x * 41.0));
	float thin = 0.46 * pow(1.0 - u, mix(1.5, 3.0, v_rand.y)) * mix(1.0, 2.1 * smoothstep(0.38, 0.72, beads), smoothstep(0.18, 0.50, u));
	float n = fx_noise(p * 2.1 + v_rand.xy * 37.0) - 0.5;
	float d_head = length((p - vec2(bend * 0.3, head_y)) * vec2(1.0, 0.86)) - 0.48 + 0.34 * n;
	float d_tail = abs(p.x - bend) - thin + step(head_y, p.y) * 9.0;
	float d = min(d_head, d_tail);
	float body = 1.0 - smoothstep(-0.7 * sx, 0.9 * sx, d);
	// 浓淡：最前头浓，往尾巴去越来越淡，中间还有深浅。每滴的墨色也不一样，越小的越淡。
	float back = clamp((tall - p.y) / 2.0, 0.0, 1.0);
	float dark = mix(1.0, 0.42, smoothstep(0.10, 1.0, back)) * clamp(0.85 + 0.9 * n, 0.5, 1.0);
	dark *= mix(0.30 + 0.35 * v_rand.z, 0.90, sqrt(v_big));
	// 落下就被纸吸干：细点先没，大滴留得久些。
	float from = mix(0.10, 0.42, sqrt(v_big));
	float dry = smoothstep(from, from + 0.42, v_life);
	dark *= 1.0 - dry;
	float a = body * (1.0 - pow(1.0 - dark, 2.2)) * COLOR.a;
	COLOR = vec4(ink * a, a);
}
