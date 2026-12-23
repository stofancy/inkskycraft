shader_type canvas_item;
render_mode blend_premul_alpha, unshaded;
// 溅墨：爆炸时泼在下面的一滩墨。刚落下时又黑又湿，随后不均匀地干掉：薄处先干成淡痕，
// 边缘积墨留得最久，外缘有渗化的毛边，甩出去的部分带飞白；最后一块一块地褪尽。
#include "res://shaders/fx/fx_noise.gdshaderinc"

instance uniform float seed = 0.0;
uniform vec3 ink = vec3(0.010, 0.012, 0.013);
uniform vec3 wash = vec3(0.075, 0.085, 0.085);
// 刚落下时的浓度。
uniform float opacity = 0.82;
// 干了以后留下的浅痕的浓度。
uniform float stain = 0.20;

varying float v_life;

void vertex() {
	v_life = INSTANCE_CUSTOM.y;
}

void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	float r0 = length(p);
	if (r0 > 1.0) {
		discard;
	}
	float t = v_life;
	vec2 o = vec2(fx_hash1(seed), fx_hash1(seed + 5.0)) * 70.0;
	// 从中心迅速泼开。
	float grow = 1.0 - pow(1.0 - min(1.0, t / 0.055), 3.0);
	vec2 q = p / max(mix(0.25, 1.0, grow), 0.05);
	// 泼墨有一个主方向：沿它长一些，另一侧短一些。
	float ax = seed * 1.7;
	vec2 dir = vec2(cos(ax), sin(ax));
	q -= dir * 0.10;
	q += dir * dot(q, dir) * -0.22;
	// 推歪取样位置：大的一层定轮廓的凹凸，小的一层是纸吃墨的参差。
	vec2 w = vec2(fx_noise(q * 2.4 + o), fx_noise(q * 2.4 + o.yx + 13.0)) - 0.5;
	vec2 qw = q + w * 0.46;
	float r = length(qw);
	float n = fx_fbm(q * 3.1 + o + 3.0);
	float fine = fx_noise(p * 34.0 + o);
	// 主墨团的「墨深」：正数在墨里，越大越靠里。
	float f = 0.36 - r + 0.42 * (n - 0.47);
	// 甩出去的墨：把墨团外面按角度和远近分格，每格最多一滴，沿径向拉长；离得近的和墨团连成颈子。
	float a_cell = (atan(qw.y, qw.x) / 6.2832 + 0.5) * 19.0;
	float l_cell = log(max(r, 0.02)) * 3.4 + 0.5 * mod(floor(a_cell), 2.0);
	vec2 cell = vec2(floor(a_cell), floor(l_cell));
	vec2 c = vec2(fract(a_cell), fract(l_cell)) - 0.5;
	float h = fx_hash(cell + o.x);
	float h2 = fx_hash(cell + o.y + 7.0);
	c -= (vec2(h2, fract(h * 7.0)) - 0.5) * 0.35;
	float size = (0.10 + 0.24 * h2) * step(0.48, h) * (1.0 - smoothstep(0.55, 0.95, r));
	float drop = (size - length(c * vec2(1.0, mix(0.35, 0.8, fract(h2 * 5.0))))) * r * 0.55;
	f = max(f, drop) + 0.02 * smoothstep(-0.06, 0.0, min(f, drop)) + 0.012 * (fine - 0.5);
	f -= smoothstep(0.85, 1.0, r0);
	// 轮廓线宽跟着屏幕精度走，4K 下也是利落的一条边。
	float px = fwidth(p.x) * 1.5;
	float body = smoothstep(-px, px, f);
	// 每处干得快慢不同：墨薄、噪声低的地方先干。
	float dry_at = 0.10 + 0.34 * n + 0.35 * clamp(f, 0.0, 0.3);
	float dry = smoothstep(dry_at, dry_at + 0.16, t);
	// 积墨边：干了以后边上一圈深；粗细和浓淡沿边起伏，有的地方断开。
	float rim_w = 0.010 + 0.018 * n;
	float rim = exp(-pow((f - rim_w) / rim_w, 2.0)) * smoothstep(0.30, 0.62, fx_noise(p * 7.0 + o.yx));
	// 纸纹：干了以后墨色里露出纸的纤维。
	float fiber = smoothstep(0.25, 0.75, fx_noise(p * vec2(95.0, 26.0) + w * 9.0 + o) * 0.6 + fine * 0.4);
	float wet_a = opacity * (0.72 + 0.5 * n);
	float dry_a = stain * (0.35 + 1.1 * n) * mix(0.55, 1.15, fiber) + stain * 1.5 * rim;
	// 渗化：墨边外洇出去的一圈毛边，随时间往外走。
	float reach = 0.012 + 0.05 * min(1.0, t * 3.0);
	float bleed = smoothstep(-reach, 0.0, f + (fine - 0.5) * reach * 1.1) * (1.0 - body) * stain * 0.8;
	// 褪尽：一块一块地淡掉，不是整片一起变淡。
	float gone_at = 0.58 + 0.34 * n;
	float fade = 1.0 - smoothstep(gone_at - 0.10, gone_at + 0.16, t + 0.10 * (fine - 0.5));
	fade *= 1.0 - smoothstep(0.85, 1.0, t);
	float a = (body * mix(wet_a, dry_a, dry) + bleed) * fade * COLOR.a;
	a = clamp(a, 0.0, 1.0);
	COLOR = vec4(mix(ink, wash, dry * (1.0 - rim * 0.8)) * a, a);
}
