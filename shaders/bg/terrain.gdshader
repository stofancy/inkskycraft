shader_type spatial;
render_mode ambient_light_disabled, specular_disabled;
// 第一章山体：高度来自烘焙好的高度图，按浅绛山水的画法上色——
// 谷地留白，山脚化进云气，越往上墨越足；背光面罩一层石青，受光面染一点赭石，山脊与石缝用焦墨勾。
// 受光用引擎的方向光，山影读启动时算好的图；爆炸等动态光用引擎的点光叠加。
#include "res://shaders/bg/stage1_terrain.gdshaderinc"

uniform sampler2D hmap : filter_linear, repeat_disable;
// 山影：1 照得到太阳，0 在影子里（shade_bake.gdshader）。
uniform sampler2D shade_map : filter_linear, repeat_disable, hint_default_white;
// 高度图覆盖范围 (x0, y0, 宽, 高)，y 朝北。
uniform vec4 hrect = vec4(-120.0, -430.0, 1140.0, 7200.0);
// 晨光 0..1：0 冷白晓色，1 暖金朝霞。
uniform float dawn = 0.45;
// 水流速度倍率。
uniform float flow = 1.0;
// 指向太阳的方向（x 右，y 北，z 上）。
uniform vec3 sun_dir = vec3(-0.846, 0.130, 0.520);
// 天光的主方向（从右前上方来，很弱）：让背着太阳的左山也有明暗起伏。
uniform vec3 fill_dir = vec3(0.64, -0.38, 0.67);
// 山脊轮廓线的浓度。
uniform float rim_ink = 0.85;
// 整体用墨量：越大山越重。
uniform float ink = 1.0;
// 河岸沙脊的浓度：再重就会抢子弹。
uniform float shoal = 0.13;
// 谷雾浓度 0..1。
uniform float fog_amount = 0.8;
// 动态光（爆炸、枪口）在山体上的强度。
uniform float dyn_gain = 1.0;

varying vec3 v_w;
// 大尺度凹凸：正为沟谷，负为山梁（取样距离 26）。
varying float v_relief;
varying vec3 f_p;
varying vec3 f_n;
varying float f_lap;
varying float f_open;
varying float f_ndv;
// 一个像素盖住多少地面单位：细丝比像素还密时收掉，免得卷动时闪。
varying float f_px;

float hm_at(vec2 w) { return textureLod(hmap, (w - hrect.xy) / hrect.zw, 0.0).r; }

void vertex() {
	vec3 wp = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	vec2 w = vec2(wp.x, -wp.z);
	float h = hm_at(w);
	v_relief = 0.25 * (hm_at(w + vec2(26.0, 0.0)) + hm_at(w - vec2(26.0, 0.0)) + hm_at(w + vec2(0.0, 26.0)) + hm_at(w - vec2(0.0, 26.0))) - h;
	VERTEX.y = h;
	v_w = vec3(w, h);
}

void fragment() {
	vec4 hm = textureLod(hmap, (v_w.xy - hrect.xy) / hrect.zw, 0.0);
	vec3 n = normalize(vec3(-hm.g, -hm.b, 1.0));
	f_p = vec3(v_w.xy, hm.r);
	f_n = n;
	f_lap = hm.a;
	f_open = textureLod(shade_map, (v_w.xy - hrect.xy) / hrect.zw, 0.0).r;
	f_px = length(fwidth(v_w.xy));
	vec3 nv = normalize((VIEW_MATRIX * vec4(n.x, n.z, -n.y, 0.0)).xyz);
	f_ndv = dot(nv, VIEW);
	NORMAL = nv;
	ALBEDO = vec3(1.0);
	ROUGHNESS = 1.0;
	METALLIC = 0.0;
	SPECULAR = 0.0;
}

// 第 k 个方位（每个 45 度）上的笔触：x 粗笔，y 断续，z 细丝。
vec3 brush_at(vec3 p, float k) {
	float a = k * (PI / 4.0);
	vec2 d = vec2(cos(a), sin(a));
	float perp = dot(p.xy, vec2(-d.y, d.x));
	float arc = dot(p.xy, d) - 0.8 * p.z;
	return vec3(vnoise(vec2(perp * 0.075, arc * 0.014)), vnoise(vec2(perp * 0.25, arc * 0.045) + 5.0), vnoise(vec2(perp * 0.70, arc * 0.06) + 9.0));
}

vec3 shade_terrain(vec3 p, vec3 n, float sunLit, float open, float lap, float ndv) {
	vec3 paper = paper_of(dawn);
	float nz = n.z;
	vec2 g2 = -n.xy / max(nz, 0.2);
	float gl = length(g2);
	vec2 gd = g2 / (gl + 1e-4);

	// 云气：谷地是白的，墨随高度慢慢显出来，边缘被低频噪声推得有进有退。
	float drift = vnoise(p.xy * 0.0065 + 2.0);
	float air = smoothstep(8.0, 150.0, p.z + 70.0 * (drift - 0.5));

	// 受光：太阳 + 从右前方来的天光
	float fill = max(dot(n, fill_dir), 0.0);
	float lit = 0.20 + 0.70 * sunLit + 0.62 * fill * mix(0.85, 1.0, open);
	float dn = clamp(1.12 - lit, 0.0, 1.0); // 0 亮 .. 1 暗
	// 墨块：明暗量化成几级，阈值随低频噪声抖动（干湿浓淡），边缘柔和
	float q = (dn + 0.12 * (vnoise(p.xy * 0.018 + 3.0) - 0.5)) * 3.0;
	float lvl = floor(q);
	float blockD = (lvl + smoothstep(0.30, 0.70, fract(q))) / 3.0;
	float wash = mix(dn, clamp(blockD, 0.0, 1.0), 0.35);
	// 皴：顺着坡往下走的笔触。笔的走向只取八个方位，在相邻两个之间过渡。
	// 若让坐标跟着坡向连续旋转，离原点越远甩得越厉害，凑近看是一圈圈木纹。
	float slopeK = smoothstep(0.12, 0.7, gl);
	float turn = atan(gd.y, gd.x) * (4.0 / PI);
	float turn0 = floor(turn);
	float turnK = smoothstep(0.25, 0.75, turn - turn0);
	vec3 brush = mix(brush_at(p, turn0), brush_at(p, turn0 + 1.0), turnK);
	float st = brush.x;
	// 飞白：笔锋里的断续与细丝，凑近看才显
	float dry = 0.55 + 0.45 * brush.y;
	float hair = mix(0.5, brush.z, smoothstep(1.3, 0.7, f_px));
	// 笔触边缘被细丝咬得参差，像笔锋开叉
	float stroke = smoothstep(0.42, 0.66, st + 0.34 * (hair - 0.5));
	// 皴线：细长的墨线，时断时续
	float cun = smoothstep(0.075, 0.015, abs(st - 0.5 + 0.06 * (hair - 0.5))) * smoothstep(0.35, 0.65, brush.y) * slopeK;

	float D = 0.72 * smoothstep(0.10, 0.95, wash) + slopeK * stroke * (0.06 + 0.30 * dn) * (0.7 + 0.6 * hair);
	// 山梁着墨、沟谷留云：远看才有一层压一层的山形
	D += 0.30 * smoothstep(1.0, 16.0, -v_relief) * (0.35 + 0.65 * dn);
	D *= 1.0 - 0.55 * smoothstep(2.0, 20.0, v_relief);
	D *= air;
	// 山脊勾勒（浓）与沟壑（淡）：高度图曲率
	float line = (0.75 * smoothstep(0.5, 2.5, -lap) + 0.22 * smoothstep(0.6, 3.0, lap)) * dry;
	// 轮廓线：视线与坡面接近相切处落一笔
	// 坡面已经背过去的地方不落：那里是网格的边，落了笔就露出一排锯齿。
	line += rim_ink * smoothstep(0.20, 0.05, ndv) * smoothstep(-0.06, 0.05, ndv) * smoothstep(80.0, 160.0, p.z) * dry;
	line += 0.42 * cun * (0.35 + 0.65 * dn);
	line *= smoothstep(45.0, 140.0, p.z) * (0.6 + 0.4 * hair);

	// 两种墨：罩染用偏石青的淡墨，勾线用焦墨。浓度有上限，再重也重不过战场上的笔迹。
	float dw = 1.0 - exp(-1.5 * D * ink);
	float dl = 1.0 - exp(-1.5 * line * ink);
	float hue = vnoise(p.xy * 0.0031 + 7.0);
	vec3 washT = mix(hexc(0x53707a), hexc(0x66706e), hue);
	vec3 col = mix(paper, washT, dw);
	// 赭石：受光的坡面薄染一层，深浅随处不同
	col *= mix(vec3(1.0), hexc(0xf8ead6), air * smoothstep(0.15, 0.8, sunLit) * (0.25 + 0.75 * smoothstep(0.25, 0.75, hue)));
	col = mix(col, hexc(0x343c41), 0.86 * dl);

	// 溪水：清透的淡灰白，浅滩处有断续的白沫。水面纹理横向跟随河道。
	float x = p.x - streamX(p.y), width = streamWidth(p.y);
	// 汀渚：河两岸一道道顺着水势的沙脊，朝水的一侧清、背水的一侧化开。只比纸深一点点，给留白的谷地一点层次。
	float land = (abs(x) - width) * (1.0 - smoothstep(18.0, 70.0, p.z));
	if (land > 6.0) {
		// 横向的起伏不能比离岸的距离变得快，否则沙脊会自己合拢成一个个圈
		float t = (land + 44.0 * vnoise(p.xy * vec2(0.0105, 0.0070) + 31.0) + 70.0 * vnoise(vec2(p.y * 0.0043, 3.0 + step(0.0, x) * 7.0)) + 5.0 * st) / 58.0;
		float f = fract(t);
		float some = smoothstep(0.36, 0.62, vnoise(vec2(floor(t) * 3.7 + x * 0.002, p.y * 0.0062)));
		float bar = smoothstep(0.0, 0.09, f) * exp(-3.4 * f) * (1.0 - smoothstep(0.85, 1.0, f));
		col *= 1.0 - shoal * some * bar * smoothstep(6.0, 30.0, land) * smoothstep(150.0, 60.0, land) * (0.75 + 0.5 * hair) * vec3(0.62, 0.86, 1.25);
	}
	float edge = width - abs(x) + 4.0 * (st - 0.5);
	float sm = smoothstep(-2.5, 2.5, edge) * (1.0 - smoothstep(8.0, 22.0, p.z));
	// 岸线：水边一道淡墨
	col *= 1.0 - 0.20 * smoothstep(9.0, 0.0, abs(edge + 2.0)) * (0.5 + 0.5 * dry) * (1.0 - smoothstep(8.0, 22.0, p.z));
	if (sm > 0.0) {
		float y = p.y + TIME * 70.0 * flow;
		// 每一缕水错开一截，深浅不会齐着一条横线变
		y += 46.0 * vnoise(vec2(x * 0.13, p.y * 0.004));
		float fl = vnoise(vec2(0.24 * x, y * 0.033));
		float foam = (1.0 - smoothstep(1.0, 9.0, edge)) * smoothstep(0.23, 0.78, fl);
		float glint = smoothstep(0.83, 1.0, sin(y * 0.28 + 7.0 * fl)) * fl;
		vec3 wc = mix(hexc(0xb9c2c1), hexc(0xd9dedb), 0.15 + 0.70 * fl);
		wc = mix(wc, hexc(0xf6f3ea), clamp(0.75 * foam + 0.35 * glint, 0.0, 1.0));
		col = mix(col, wc, sm);
	}
	return mix(col, paper * 1.01, valley_mist(p, TIME, fog_amount));
}

void light() {
	if (LIGHT_IS_DIRECTIONAL) {
		float ndl = max(dot(f_n, sun_dir), 0.0);
		float sunLit = ndl * f_open;
		DIFFUSE_LIGHT += shade_terrain(f_p, f_n, sunLit, f_open, f_lap, f_ndv);
	} else {
		// 引擎先算方向光、后算点光，这里的 DIFFUSE_LIGHT 已经是画好的山水
		float ndl = dot(NORMAL, LIGHT) * 0.5 + 0.5;
		// 光在谷地的云气里散得有厚有薄，落在山石上才完整
		vec2 pq = rot2(0.6) * f_p.xy * 0.011 + TIME * 0.12;
		float puff = mix(0.55 + 0.65 * vnoise(pq) + 0.35 * vnoise(pq * 2.7 + 4.0), 1.0, smoothstep(30.0, 120.0, f_p.z));
		DIFFUSE_LIGHT *= flash_tint(LIGHT_COLOR, ATTENUATION, ndl * dyn_gain * puff);
	}
}
