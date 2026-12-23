shader_type canvas_item;
render_mode blend_premul_alpha, unshaded;
// 溅墨：爆炸时泼在下面的一滩墨。墨团由几个大小不一的圆融成，朝一个方向甩出几条墨丝和一片墨点。
// 刚落下时又黑又湿、浓淡不匀；火熄成烟的那段时间里整滩一起变淡，墨边松开、洇进纸里，
// 等烟散了，留在纸上的只是一片有浓淡的淡墨；最后一块一块地褪尽。
#include "res://shaders/fx/fx_noise.gdshaderinc"

instance uniform float seed = 0.0;
uniform vec3 ink = vec3(0.010, 0.012, 0.013);
uniform vec3 wash = vec3(0.045, 0.052, 0.052);
// 浓度都按看上去的深浅给（0 是纸色，1 是全黑）。wet 是刚落下时最浓处，stain 是干了以后留下的浅痕。
uniform float wet = 0.84;
uniform float stain = 0.125;
// 墨点的疏密：横跨这一滩的格子数。滩越大给得越多，墨点的实际大小才差不多。
uniform float cells = 7.0;
// 横着主方向压扁几倍：斩口的墨被刀带成长条用。1 是不压。
uniform float squeeze = 1.0;

varying float v_life;

void vertex() {
	v_life = INSTANCE_CUSTOM.y;
}

// 把两个距离场融在一起，相接处长出圆滑的颈子。
float melt(float a, float b, float k) {
	float h = max(k - abs(a - b), 0.0) / k;
	return min(a, b) - h * h * k * 0.25;
}

// 一层散落的墨点：每格最多一滴，大小悬殊，朝外的方向略微拉长。
// 返回 (距离，负数在墨里；这一滴的浓淡 0..1，越小的越淡；离滴边多深 0..1)。
vec3 drops(vec2 q, float grid, vec2 o, float lean, vec2 main) {
	vec2 g = q * grid + o;
	vec2 id = floor(g);
	float h = fx_hash(id);
	float h2 = fx_hash(id + 17.0);
	float h3 = fx_hash(id + 43.0);
	vec2 at = (id + 0.5 - o) / grid;
	float far = length(at);
	vec2 dir = at / max(far, 0.001);
	// 主方向上墨点多、飞得远。
	float reach = 0.52 + 0.36 * dot(dir, main);
	float chance = lean * (1.0 - smoothstep(reach * 0.55, reach + 0.08, far));
	if (h > chance) {
		return vec3(1.0, 0.0, 0.0);
	}
	float big = h2 * h2 * h2;
	float rad = 0.040 + 0.10 * big;
	// 拉长、推歪以后也不能越出自己的格子，否则会被格子边切出直线。
	float longer = 1.0 + 0.9 * h3;
	vec2 c = fract(g) - 0.5 - (vec2(h3, fract(h2 * 7.3)) - 0.5) * (0.74 - 2.0 * rad * longer);
	float along = dot(c, dir) / longer;
	float edge = length(vec2(along, dot(c, vec2(-dir.y, dir.x)))) - rad;
	return vec3(edge / grid, mix(0.14 + 0.40 * h3, 0.95, big), clamp(-edge / rad, 0.0, 1.0));
}

// 宣纸吃墨的颗粒：没有方向的细碎起伏，大小两层。返回 0..1，平均 0.5。
float grain(vec2 p, vec2 o) {
	return 0.6 * fx_gnoise(p + o) + 0.4 * fx_gnoise(p * 2.3 + o.yx + 7.0);
}

void fragment() {
	vec2 p = UV * 2.0 - 1.0;
	// 轮廓线宽跟着屏幕精度走，4K 下也是利落的一条边。
	float px = fwidth(p.x) * 1.2 * (1.0 + 0.7 * (squeeze - 1.0));
	float r0 = length(p);
	if (r0 > 1.0) {
		discard;
	}
	float t = v_life;
	vec2 o = vec2(fx_hash1(seed), fx_hash1(seed + 5.0)) * 70.0;
	float ax = seed * 1.7;
	vec2 main = vec2(cos(ax), sin(ax));
	vec2 across = vec2(-main.y, main.x);
	p += across * dot(p, across) * (squeeze - 1.0);
	// 从中心迅速泼开。
	float grow = 1.0 - pow(1.0 - min(1.0, t / 0.075), 3.0);
	vec2 q = p / mix(0.30, 1.0, grow);
	// 纸吃墨的参差：大的一层让轮廓松动，小的一层把边啃得毛糙。
	vec2 w = vec2(fx_gnoise(q * 4.2 + o), fx_gnoise(q * 4.2 + o.yx + 13.0)) - 0.5;
	vec2 fine = vec2(fx_gnoise(q * 12.0 + o), fx_gnoise(q * 12.0 + o.yx + 5.0)) - 0.5;
	vec2 v = q + w * 0.17 + fine * 0.045;
	// 墨团：几个圆融在一起，偏向主方向。
	float d = length(v - main * 0.05) - 0.155;
	for (int i = 0; i < 5; i++) {
		float fi = float(i);
		float h1 = fx_hash1(seed + fi * 2.3 + 1.0);
		float h2 = fx_hash1(seed + fi * 3.9 + 8.0);
		float an = ax + (h1 - 0.5) * 5.6;
		d = melt(d, length(v - vec2(cos(an), sin(an)) * (0.11 + 0.19 * h2)) - (0.035 + 0.12 * h1 * (1.0 - h2) + 0.03 * h2), 0.08);
	}
	// near：1 是墨团，0 是甩出去的墨丝。墨丝细，洇得少、干得快。
	float near = smoothstep(0.10, 0.0, d);
	// 墨丝：根部融进墨团，越远越细，中途被拉断成几截和一串小珠。滩越大，丝相对越细。
	float slim = min(1.0, 7.0 / cells);
	for (int i = 0; i < 6; i++) {
		float fi = float(i);
		float h1 = fx_hash1(seed + fi * 4.7 + 21.0);
		float h2 = fx_hash1(seed + fi * 6.1 + 33.0);
		float an = ax + (h1 - 0.5) * (i < 4 ? 2.2 : 6.0) + (h2 - 0.5) * 0.9 * length(v);
		vec2 dir = vec2(cos(an), sin(an));
		float len = 0.30 + 0.42 * h2 * h2;
		float u = clamp(dot(v, dir) / len, 0.0, 1.0);
		float beads = fx_noise(vec2(u * (6.0 + 6.0 * h1) + h2 * 30.0, fi));
		float wid = mix(0.034, 0.004, sqrt(u)) * mix(1.0, smoothstep(0.30, 0.75, beads) * 1.35, smoothstep(0.15, 0.45, u)) * slim - 0.002;
		d = melt(d, length(v - dir * u * len) - wid, 0.030);
	}
	// 墨点：大小两层，各有各的浓淡。
	vec2 e = q + w * 0.05 + fine * 0.022;
	vec3 d_big = drops(e, cells, o, 0.20, main);
	vec3 d_small = drops(e, cells * 2.4, o.yx + 5.0, 0.26, main);
	vec3 drop = d_big.x < d_small.x ? d_big : d_small;
	if (min(d, drop.x) > 0.09) {
		discard;
	}
	// 整滩变干的进度：薄处略早，厚处略晚，但差得不多——烟散的时候整滩都已经淡了，不会单独剩一块实心的黑。
	float n = fx_gfbm(q * 2.7 + o + 3.0);
	float crinkle = fx_gfbm(q * 8.5 + o + 21.0) - 0.5;
	float gr = grain(p * cells * 7.0, o);
	// f：离墨边的距离，正数在墨里。边缘先被起伏推来推去，再顺着纸的颗粒啃出毛边。
	float f = -d + (0.085 * crinkle + 0.030 * (fx_gfbm(q * 21.0 + o.yx) - 0.5)) * smoothstep(-0.05, 0.03, -d) + 0.007 * (gr - 0.5) - smoothstep(0.88, 1.0, r0) * 0.5;
	float thick = smoothstep(0.0, 0.15, f);
	// 浓淡：靠里积得厚，再叠上大小两层起伏。
	float load = clamp(0.34 + 0.48 * thick + 1.6 * (n - 0.5) + 0.7 * crinkle, 0.0, 1.0);
	// 水迹：湿墨往里收的时候在半路停过一下，留下一道断续的深线。
	float tide = exp(-abs(f - 0.055 - 0.10 * (n - 0.4)) * 95.0) * smoothstep(0.50, 0.64, fx_gnoise(p * 4.3 + o + 31.0));
	float dry_at = 0.045 + 0.06 * load + 0.10 * (n - 0.5);
	float dry = smoothstep(dry_at, dry_at + 0.21, t);
	// 墨边：湿的时候是利落的一条；干的时候一段一段地松开，有的地方化成一片，有的地方还留着边。
	float loose = dry * smoothstep(0.42, 0.62, fx_gnoise(p * 3.1 + o.yx + 2.0)) * mix(0.25, 1.0, near);
	float seep = 0.010 + 0.034 * dry;
	float body = smoothstep(-px - seep * loose, px + 0.055 * loose, f + 0.035 * loose * (gr - 0.5));
	// 积墨边：里侧慢慢化开，深浅沿边起伏，松开的地方没有；最后跟着整滩一起淡掉，不留下空心的线框。
	float rim = exp(-max(f, 0.0) / (0.010 + 0.016 * n)) * smoothstep(0.40, 0.62, fx_gnoise(p * 5.0 + o.yx)) * (1.0 - loose);
	// 墨薄的地方，纸的颗粒没吃满墨，透出细碎的白。
	float bare = smoothstep(0.42, 0.78, gr) * (1.0 - smoothstep(0.15, 0.65, load));
	float deep = mix(wet * mix(0.34, 1.0, load), stain * mix(0.50, 1.15, load), dry);
	deep = deep * (1.0 - 0.26 * bare) + rim * mix(0.10, 0.075, dry) + tide * mix(0.10, 0.045, dry);
	deep *= mix(1.0 - smoothstep(0.16, 0.40, t), 1.0, near);
	// 渗化：墨边外洇出去的一圈淡墨，宽窄不匀。
	float bleed = near * smoothstep(-seep * (0.4 + 1.2 * gr), 0.0, f + 0.03 * crinkle) * (1.0 - body) * stain * 0.55;
	// 墨点干得比墨团快，越小越快。
	float spot = (1.0 - smoothstep(-px, px, drop.x)) * clamp(0.80 + 2.0 * crinkle, 0.40, 1.0) * mix(1.0, 0.86, smoothstep(0.1, 0.6, drop.z)) * mix(wet * drop.y, stain * drop.y, smoothstep(0.03, 0.10 + 0.16 * drop.y, t));
	float dark = max(body * deep + bleed, spot);
	// 褪尽：一块一块地淡掉，不是整片一起变淡。
	float gone_at = 0.34 + 0.55 * n;
	dark *= 1.0 - smoothstep(gone_at - 0.16, gone_at + 0.18, t);
	dark *= 1.0 - smoothstep(0.78, 1.0, t);
	// 看上去的深浅换算成线性空间里的不透明度。
	float a = (1.0 - pow(1.0 - clamp(dark, 0.0, 0.98), 2.2)) * COLOR.a;
	COLOR = vec4(mix(ink, wash, dry) * a, a);
}
