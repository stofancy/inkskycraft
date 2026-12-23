shader_type spatial;
render_mode ambient_light_disabled, specular_disabled;
// 第一章山体：高度来自烘焙好的高度图，明暗按水墨画法处理（自网页版 shadeTerrain 移植）。
// 受光用引擎的方向光与阴影贴图；爆炸等动态光用引擎的点光叠加。
#include "res://shaders/bg/stage1_terrain.gdshaderinc"

uniform sampler2D hmap : filter_linear, repeat_disable;
// 高度图覆盖范围 (x0, y0, 宽, 高)，y 朝北。
uniform vec4 hrect = vec4(-120.0, -430.0, 1140.0, 7200.0);
// 晨光 0..1：0 冷白晓色，1 暖金朝霞。
uniform float dawn = 0.45;
// 水流速度倍率。
uniform float flow = 1.0;
// 指向太阳的方向（x 右，y 北，z 上）。
uniform vec3 sun_dir = vec3(-0.846, 0.130, 0.520);
// 山脊轮廓线的浓度。
uniform float rim_ink = 0.85;
// 动态光（爆炸、枪口）在山体上的强度。
uniform float dyn_gain = 0.30;

varying vec3 v_w;
varying vec3 f_p;
varying vec3 f_n;
varying float f_lap;
varying float f_ndv;

vec3 paper_tone() { return mix(hexc(0x92b3ac), hexc(0xf4cd8e), dawn); }

void vertex() {
	vec3 wp = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	vec2 w = vec2(wp.x, -wp.z);
	float h = textureLod(hmap, (w - hrect.xy) / hrect.zw, 0.0).r;
	VERTEX.y = h;
	v_w = vec3(w, h);
}

void fragment() {
	vec4 hm = textureLod(hmap, (v_w.xy - hrect.xy) / hrect.zw, 0.0);
	vec3 n = normalize(vec3(-hm.g, -hm.b, 1.0));
	f_p = vec3(v_w.xy, hm.r);
	f_n = n;
	f_lap = hm.a;
	vec3 nv = normalize((VIEW_MATRIX * vec4(n.x, n.z, -n.y, 0.0)).xyz);
	f_ndv = dot(nv, VIEW);
	NORMAL = nv;
	ALBEDO = vec3(1.0);
	ROUGHNESS = 1.0;
	METALLIC = 0.0;
	SPECULAR = 0.0;
}

vec3 shade_terrain(vec3 p, vec3 n, float sunLit, float lap, float ndv) {
	vec3 paper = paper_tone();
	vec3 inkT = hexc(0x28454a);
	float nz = n.z;
	vec2 g2 = -n.xy / max(nz, 0.2);
	float gl = length(g2);
	vec2 gd = g2 / (gl + 1e-4);
	float edgeX = pow(abs(p.x - 450.0) / 450.0, 2.0);
	float sideMul = mix(0.65, 1.15, edgeX);

	// 受光：太阳 + 天光
	float lit = 0.40 + 0.18 * nz + 0.85 * sunLit;
	float dn = clamp(1.25 - lit, 0.0, 1.0); // 0 亮 .. 1 暗
	// 墨块：明暗量化成几级，阈值随低频噪声抖动（干湿浓淡），边缘柔和
	float q = (dn + 0.12 * (vnoise(p.xy * 0.018 + 3.0) - 0.5)) * 3.0;
	float lvl = floor(q);
	float blockD = (lvl + smoothstep(0.30, 0.70, fract(q))) / 3.0;
	float wash = mix(dn, clamp(blockD, 0.0, 1.0), 0.28);
	// 皴：沿坡向（弧长坐标）的笔触
	float arc = dot(p.xy, gd) * nz + p.z * sqrt(max(0.0, 1.0 - nz * nz));
	float perp = dot(p.xy, vec2(-gd.y, gd.x));
	float st = vnoise(vec2(perp * 0.07, arc * 0.014)) * 0.75 + vnoise(vec2(perp * 0.09 + 5.0, arc * 0.018)) * 0.25;
	float stroke = smoothstep(0.40, 0.75, st);
	float slopeK = smoothstep(0.12, 0.7, gl);
	float alt = smoothstep(10.0, 260.0, p.z);
	float D = wash * 0.80 + slopeK * stroke * (0.05 + 0.24 * dn);
	D *= mix(0.40, 1.0, alt);
	// 山脊勾勒（浓）与沟壑（淡）：高度图曲率
	float dry = 0.55 + 0.45 * vnoise(vec2(perp * 0.25, arc * 0.06));
	D += (0.55 * smoothstep(0.5, 2.5, -lap) + 0.15 * smoothstep(0.6, 3.0, lap)) * dry * smoothstep(10.0, 70.0, p.z);
	// 轮廓线：视线与坡面接近相切处落一笔，代替网页版合成阶段的深度描边
	D += rim_ink * smoothstep(0.20, 0.03, ndv) * dry * smoothstep(20.0, 90.0, p.z);
	D *= sideMul;
	vec3 col = absorb(paper, inkT, D * 2.2);
	col *= mix(vec3(1.0), vec3(1.08, 1.0, 0.90), sunLit * (0.3 + 0.7 * dawn));

	// 溪水沿深槽流动，浅滩处有断续的白沫。水面纹理横向跟随河道。
	float x = p.x - streamX(p.y), width = streamWidth(p.y);
	float edge = width - abs(x) + 4.0 * (st - 0.5);
	float sm = smoothstep(-2.5, 2.5, edge) * (1.0 - smoothstep(8.0, 22.0, p.z));
	vec4 wf = wfMask(p.xy);
	float wcov = max(sm, wf.x);
	if (wcov > 0.0) {
		float y = p.y + TIME * 70.0 * flow;
		float fl = vnoise(vec2(0.24 * x, y * 0.033));
		float foam = (1.0 - smoothstep(1.0, 9.0, edge)) * smoothstep(0.23, 0.78, fl);
		float glint = smoothstep(0.83, 1.0, sin(y * 0.28 + 7.0 * fl)) * fl;
		vec3 wc = mix(hexc(0x164854), hexc(0x78b4aa), 0.27 + 0.36 * fl + 0.23 * sunLit);
		wc += hexc(0xffefb8) * (0.46 * foam + 0.27 * glint);
		if (wf.x > sm) {
			// 顺瀑布的源头流往潭底。平方根使水线在下落时拉长、加速。
			float hh = sqrt(wf.z) - TIME * 0.39 * flow;
			float streak = smoothstep(0.40, 0.8, vnoise(vec2(wf.w * 0.7, hh * 24.0)));
			wc = mix(hexc(0x73abae), hexc(0xfff4cd), 0.35 + 0.65 * streak);
			wc = absorb(wc, inkT, wf.y * 0.62);
		}
		col = mix(col, wc, wcov);
	}
	// 山径
	float zone = smoothstep(4800.0, 5300.0, p.y) * (1.0 - smoothstep(10600.0, 11000.0, p.y));
	float pc = pathC(p.y);
	float pd = abs(p.x - pc) - 14.0;
	float path = smoothstep(2.0, -2.0, pd) * zone * smoothstep(30.0, 12.0, p.z) * (1.0 - wcov);
	col = mix(col, paper * hexc(0xdcc79a) * 1.05, path * 0.85);
	col *= 1.0 - 0.18 * smoothstep(2.5, 0.0, abs(abs(p.x - pc) - 6.0)) * step(0.5, fract(p.y / 14.0)) * path;
	return col;
}

void light() {
	if (LIGHT_IS_DIRECTIONAL) {
		float ndl = max(dot(f_n, sun_dir), 0.0);
		float sunLit = ndl * ATTENUATION;
		DIFFUSE_LIGHT += shade_terrain(f_p, f_n, sunLit, f_lap, f_ndv);
	} else {
		float ndl = dot(NORMAL, LIGHT) * 0.5 + 0.5;
		DIFFUSE_LIGHT += (LIGHT_COLOR / PI) * (ATTENUATION * ndl * dyn_gain) * paper_tone();
	}
}
