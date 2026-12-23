shader_type canvas_item;
render_mode blend_premul_alpha, unshaded;
// 火团粒子：爆炸的火由一簇这样的粒子堆出来。先是白热，随后冷成橙；火从边缘和褶皱处先烧黑，
// 卷成有浓有淡的墨烟，再被气流扯长、扯碎、散掉。
// 颜色是线性 HDR：超过 1 的部分在屏幕上会被截成白或黄，所以橙色的绿分量要压在 0.5 上下，才不会整团发黄。
// 取样位置先被噪声推歪，后段的形状全由噪声决定，不随「到圆心的距离」变，才不会露出一圈圈的同心圆。
// 粒子不要给初始角度和自转：着色器里的 y 就是屏幕的下方，墨烟沿它拉长。
#include "res://shaders/fx/fx_noise.gdshaderinc"

instance uniform float seed = 0.0;
uniform vec3 col_hot = vec3(3.4, 2.5, 1.2);
uniform vec3 col_fire = vec3(2.7, 0.50, 0.035);
uniform vec3 col_deep = vec3(0.80, 0.045, 0.008);
uniform vec3 col_ink = vec3(0.010, 0.011, 0.013);
uniform vec3 col_pale = vec3(0.17, 0.175, 0.17);
// 火冷下来的快慢：越大火越短、墨越早出现。
uniform float cool = 1.0;
// 冷却后墨烟的浓度。
uniform float soot = 0.8;

varying float v_life;
varying flat vec4 v_rand;

void vertex() {
	v_life = INSTANCE_CUSTOM.y;
	float id = float(INSTANCE_ID) + seed * 3.7;
	v_rand = vec4(fx_hash1(id), fx_hash1(id + 31.7), fx_hash1(id + 63.1), fx_hash1(id + 97.3));
	// 后段沿屏幕纵向拉长一点。
	float late = smoothstep(0.3, 1.0, v_life);
	VERTEX *= vec2(1.0 - 0.10 * late, 1.0 + 0.16 * late);
}

void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	float t = v_life;
	if (dot(p, p) > 1.0) {
		discard;
	}
	float late = smoothstep(0.22, 0.75, t);
	vec2 o = v_rand.xy * 61.0;
	// 先把取样位置推歪：越到后面推得越厉害，像被气流搅动。
	vec2 w = vec2(fx_noise(p * 1.9 + o + vec2(0.0, -t * 1.6)), fx_noise(p * 1.9 + o.yx + vec2(19.0, t * 1.3))) - 0.5;
	vec2 q = p + w * mix(0.30, 0.95, late);
	float r = length(q);
	// 每团转一个随机角度取样；随寿命放大（花纹向外翻开），后段沿纵向拉长。
	float ang = v_rand.z * 6.2832 + (v_rand.w - 0.5) * 1.6 * t;
	vec2 qr = mat2(vec2(cos(ang), sin(ang)), vec2(-sin(ang), cos(ang))) * q;
	vec2 s = mix(qr * 2.6 * (1.0 - 0.35 * t), q * vec2(2.7, 1.45), late) + o;
	// 鼓包：一个个圆鼓的包，之间是锐利的折痕。pocket 是另一层疏密，决定哪里先冷、哪里还烧着。
	float n = fx_billow(s) * 1.45;
	float pocket = fx_fbm(s * 0.9 + 7.7);
	// 密度：前段中心高边缘低；后段只剩一个平顶的范围，里面的形状全由噪声定。
	float core = 1.0 - r / 0.84;
	float flat_top = 0.50 * (1.0 - smoothstep(0.35, 0.98, r));
	float dens = mix(core, flat_top, late) + (n - 0.45) * mix(0.62, 0.95, late) + (pocket - 0.47) * mix(0.35, 1.5, late);
	// 贴近方片边缘处强制归零，免得被方片的边切出直线。
	dens -= smoothstep(0.70, 1.0, length(p)) * 1.1;
	// 蛀空：阈值随寿命升高，团块从边缘和薄处开始消失。
	float th = mix(0.04, 0.92, smoothstep(0.18, 1.0, t));
	float depth = dens - th;
	float a = smoothstep(0.0, mix(0.10, 0.34, late), depth);
	// 热度：边缘、褶皱先冷，厚处和 pocket 高处后冷；每团快慢不同，所以同一时刻有的还烧着、有的已经黑了。
	float front = -0.55 + t * cool * mix(3.2, 5.4, v_rand.y);
	float temp = 0.30 + 1.05 * min(depth, 0.9) + 1.5 * (pocket - 0.47) - front;
	vec3 fire = mix(col_deep, col_fire, smoothstep(0.02, 0.20, temp));
	fire = mix(fire, col_hot, smoothstep(0.55, 1.15, temp) * (1.0 - smoothstep(0.16, 0.42, t)));
	float glow = smoothstep(-0.03, 0.07, temp);
	// 墨烟：厚处浓、薄处淡；鼓包朝左上的一面亮一点，折痕里最黑。
	float thick = smoothstep(0.02, 0.55, depth);
	vec2 g = vec2(dFdx(n) / max(dFdx(p.x), 1e-5), dFdy(n) / max(dFdy(p.y), 1e-5));
	float lit = clamp(0.5 + 0.16 * (g.x * 0.6 + g.y * 0.8), 0.0, 1.0);
	float pale = clamp((1.0 - thick) * 0.75 + (lit - 0.35) * 0.7, 0.0, 1.0) * mix(0.35, 1.0, late);
	vec3 smoke = mix(col_ink, col_pale, pale);
	float soot_a = soot * mix(0.42, 1.0, thick) * (1.0 - 0.75 * smoothstep(0.6, 1.0, t));
	vec3 col = mix(smoke * soot_a, fire * 0.96, glow);
	float alpha = mix(soot_a, 0.94, glow);
	COLOR = vec4(col * a * COLOR.a, alpha * a * COLOR.a);
}
