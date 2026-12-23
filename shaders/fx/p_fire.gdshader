shader_type canvas_item;
render_mode blend_premul_alpha, unshaded;
// 火团粒子：爆炸的火由一簇这样的粒子堆出来。前段黄芯到橙红、轮廓翻卷；随后每一处各有自己的
// 熄灭时刻，火从边缘和薄处先烧黑，烧黑的前沿往里啃，啃过的地方卷成有浓有淡的墨烟，再被气流扯长、扯碎。
// 颜色是线性 HDR：超过 1 的部分在屏幕上会被截成白或黄，所以橙色的绿分量要压在 0.5 上下，才不会整团发黄。
// 取样位置先被噪声推歪，越往后推得越狠，形状由噪声决定而不随「到圆心的距离」变，才不会露出一圈圈的同心圆。
// 粒子不要给初始角度和自转：着色器里的 y 就是屏幕的下方，墨烟沿它拉长，明暗也按固定的方向打。
#include "res://shaders/fx/fx_noise.gdshaderinc"

instance uniform float seed = 0.0;
uniform vec3 col_ink = vec3(0.010, 0.011, 0.013);
uniform vec3 col_pale = vec3(0.15, 0.155, 0.15);
// 火冷下来的快慢：越大火越短、墨越早出现。
uniform float cool = 1.0;
// 冷却后墨烟的浓度。
uniform float soot = 0.8;
// 整场爆炸的火球半径（战场单位），定「哪里先灭」那张大图的疏密。
uniform float extent = 64.0;
// 花纹的疏密：火团越大给得越高，凑近看才不会是一大块平的。
uniform float detail = 2.1;

varying float v_life;
varying flat vec4 v_rand;
varying vec2 v_place;

void vertex() {
	v_life = INSTANCE_CUSTOM.y;
	float id = float(INSTANCE_ID) + seed * 3.7;
	v_rand = vec4(fx_hash1(id), fx_hash1(id + 31.7), fx_hash1(id + 63.1), fx_hash1(id + 97.3));
	// 后段沿屏幕纵向拉长一点。
	float late = smoothstep(0.3, 1.0, v_life);
	VERTEX *= vec2(1.0 - 0.10 * late, 1.0 + 0.16 * late);
	// 在战场上的位置：同一场爆炸里的火团按同一张图熄灭，重叠的几层在同一处一起黑、一起还烧着。
	v_place = (MODEL_MATRIX * vec4(VERTEX, 0.0, 1.0)).xy / extent;
}

// 火的颜色：温度从 0 到 1 连续走过 暗红 → 朱红 → 橙 → 黄 → 白热，中间没有平台，不会出现一整块平涂。
vec3 fire_color(float k) {
	return vec3(3.3 * pow(k, 0.75), 2.6 * pow(k, 2.55), 1.7 * pow(k, 6.0));
}

void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	float t = v_life;
	if (dot(p, p) > 1.0) {
		discard;
	}
	float late = smoothstep(0.20, 0.66, t);
	vec2 o = v_rand.xy * 61.0;
	vec2 w = vec2(fx_gnoise(p * 1.7 + o + vec2(0.0, -t * 1.3)), fx_gnoise(p * 1.7 + o.yx + vec2(19.0, t * 1.1))) - 0.5;
	vec2 q = p + w * mix(0.14, 0.46, late);
	// 后段的范围是一块歪长的，不是圆：单独飘出去的一团烟才不会露出圆片的边。
	vec2 lean = vec2(q.x + q.y * (v_rand.z - 0.5) * 1.1, q.y * 0.92);
	float r = length(mix(q, lean * vec2(1.35, 1.0), late));
	// 花纹随寿命放大，像在向外翻开；纵向放得更多，烟就被扯长。
	vec2 zoom = detail * vec2(1.0 - 0.15 * t, 1.0 - 0.45 * t);
	// 火的花纹只轻轻推歪，推狠了会被拉成一根根长条；墨烟推两次，第二次借用火的花纹，
	// 每次都不重：一次推狠了，花纹会折叠成一圈套一圈的环。
	vec2 sf = (p + w * mix(0.14, 0.30, late)) * zoom + o;
	// n 定轮廓：一半是柔和的起伏，一半是鼓包（一个个圆鼓的包，之间是折痕）。
	float bil = fx_gbillow(sf * 1.05 + 3.1) * 1.35;
	float pocket = fx_gfbm(sf * 1.3 + 7.7);
	vec2 s = q * zoom + o + vec2(pocket - 0.5, bil - 0.4) * 0.55 * late;
	float n = mix(fx_gfbm(s) - 0.02, bil, mix(0.48, 0.28, late));
	// place 定整场爆炸里哪一片先灭、哪一片还烧着。
	vec2 at = v_place + w * 0.35;
	float place = 0.65 * fx_gnoise(at * 1.5 + seed) + 0.35 * fx_gnoise(at * 3.7 + seed * 1.3 + 5.0);
	// 密度：前段中心高、边缘低；后段只剩一个平顶的范围，里面的形状全由噪声定。
	float dens = mix(1.0 - r / 0.84, 0.46 * (1.0 - smoothstep(0.30, 1.0, r)), late);
	dens += (n - 0.5) * mix(1.0, 1.55, late) + (pocket - 0.5) * mix(0.12, 1.1, late);
	// 贴近方片边缘处强制归零，免得被方片的边切出直线。
	dens -= smoothstep(0.72, 1.0, length(p)) * 1.0;
	// 蛀空：阈值随寿命升高，团块从边缘和薄处开始消失。
	float th = mix(0.04, 0.66, smoothstep(0.12, 1.0, t));
	float depth = dens - th;
	float a = smoothstep(0.0, mix(0.11, 0.42, late), depth);
	// 温度：越靠团心越热；每一处有自己的熄灭时刻，边缘、薄处、疏处先灭，灭的前后只有很短一段是红的。
	float core = clamp(mix(dens * 1.6 - 0.06, 0.28 + dens * 0.95, late), 0.0, 1.15);
	// 各团冷热不一：有的是黄芯，有的一出来就偏红，叠在一起才有主次。
	float heat = core * exp(-t * 2.9 * cool) * (0.70 + 0.60 * pocket) * mix(0.70, 1.22, v_rand.w);
	float out_at = 0.20 + 0.28 * clamp(dens, 0.0, 0.8) + 0.62 * (place - 0.5) + 0.30 * (pocket - 0.5) + 0.24 * (bil - 0.4);
	heat *= smoothstep(-0.03, 0.26, out_at / cool - t) * mix(1.0, 0.35 + 1.45 * bil, late);
	float glow = smoothstep(0.06, mix(0.17, 0.34, late), heat);
	// 墨烟：厚处浓、薄处淡；鼓包的顶上透一点亮，折痕里最黑；朝左上的一侧略亮。
	float thick = smoothstep(0.0, 0.62, depth);
	float pale = clamp((1.0 - thick) * 0.55 + (bil - 0.42) * 0.9 - dot(p, vec2(0.16, 0.24)), 0.0, 1.0) * mix(0.20, 1.0, late);
	vec3 smoke = mix(col_ink, col_pale, pale);
	float soot_a = soot * mix(0.16, 1.0, thick) * (1.0 - smoothstep(0.48, 0.97, t));
	vec3 col = mix(smoke * soot_a, fire_color(heat) * 0.94, glow);
	float alpha = mix(soot_a, 0.92, glow);
	COLOR = vec4(col * a * COLOR.a, alpha * a * COLOR.a);
}
