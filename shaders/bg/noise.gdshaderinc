// 山水背景共用的噪声与水墨工具函数（自网页版 src/bg/header.ts、src/bg/lib.ts 移植）。
// 坐标约定：w = (x, y)，x 向右 0..900，y 朝北（卷动方向），高度记作 z。

vec3 srgb(vec3 c) { return pow(c, vec3(2.2)); }
vec3 hexc(int h) { return srgb(vec3(float((h >> 16) & 255), float((h >> 8) & 255), float(h & 255)) / 255.0); }
mat2 rot2(float a) { float c = cos(a), s = sin(a); return mat2(vec2(c, -s), vec2(s, c)); }

// Dave Hoskins 的无正弦哈希：输入宜为格点坐标，返回 0..1。
float hash21(vec2 p) {
	vec3 p3 = fract(vec3(p.xyx) * 0.1031);
	p3 += dot(p3, p3.yzx + 33.33);
	return fract((p3.x + p3.y) * p3.z);
}
vec2 hash22(vec2 p) {
	vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
	p3 += dot(p3, p3.yzx + 33.33);
	return fract((p3.xx + p3.yz) * p3.zy);
}
float vnoise(vec2 p) {
	vec2 i = floor(p), f = fract(p);
	vec2 u = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p, int oct) {
	float s = 0.0, a = 0.5;
	mat2 r = rot2(0.5);
	for (int i = 0; i < 8; i++) {
		if (i >= oct) break;
		s += a * vnoise(p);
		p = r * p * 2.03 + 17.1;
		a *= 0.5;
	}
	return s;
}
// 带导数的值噪声：x 为值，yz 为对 p 的偏导。
vec3 noised(vec2 p) {
	vec2 i = floor(p), f = fract(p);
	vec2 u = f * f * (3.0 - 2.0 * f), du = 6.0 * f * (1.0 - f);
	float a = hash21(i), b = hash21(i + vec2(1.0, 0.0)), c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));
	float k = a - b - c + d;
	return vec3(a + (b - a) * u.x + (c - a) * u.y + k * u.x * u.y, du.x * ((b - a) + k * u.y), du.y * ((c - a) + k * u.x));
}
// 山脊噪声：返回值在 x。
float ridged(vec2 p, int oct) {
	float a = 0.5, s = 0.0;
	mat2 m = mat2(vec2(1.0, 0.0), vec2(0.0, 1.0));
	mat2 mfb = mat2(vec2(1.6, -1.2), vec2(1.2, 1.6));
	for (int i = 0; i < 8; i++) {
		if (i >= oct) break;
		float n = noised(m * p + float(i) * 5.17).x;
		float t = 2.0 * n - 1.0;
		s += a * (1.0 - abs(t));
		m = mfb * m;
		a *= 0.5;
	}
	return s;
}
// 宣纸底纹：返回乘在颜色上的系数。
float paper_k(vec2 fp) {
	float mott = fbm(fp * 0.012, 3);
	float fib = vnoise(fp * vec2(0.5, 2.3)) * vnoise(fp * vec2(2.1, 0.45));
	float grain = vnoise(fp * 1.7);
	return 0.93 + 0.10 * mott + 0.05 * fib + 0.03 * (grain - 0.5);
}
// 纸色：晨光 0 是冷白的熟宣，1 是带一点暖的生宣。两端都是近白的纸，中间不会混出橄榄色。
vec3 paper_of(float dawn) { return mix(hexc(0xdbddd9), hexc(0xf0e3cb), dawn); }

// 谷雾：p 处的山石、水、松枝被它前面的雾遮住多少，0..1。雾伏在谷底，越高越薄，缓缓横移。
// 引擎的体积雾按左右上下对称的视锥推算位置，而这里的镜头是斜切视锥，雾会整体错开一千多单位，所以自己算。
float valley_mist(vec3 p, float time, float amount) {
	float thick = smoothstep(165.0, 10.0, p.z);
	if (thick <= 0.0) return 0.0;
	// 视线从 p 往镜头走是往南斜着升高的，取它穿过雾层中部的位置：雾和山有前后，卷动时会错开
	vec2 m = vec2(p.x, p.y - 0.875 * 0.5 * max(150.0 - p.z, 0.0));
	// 雾团又大又缓，斜着铺：噪声的格子若和画面横竖对齐，浓淡会在一条横线上一起变，河像被拦腰截成两段。
	m = rot2(0.6) * m;
	m += 90.0 * vec2(vnoise(m * 0.009 + 3.0), vnoise(m * 0.009 + 11.0));
	float n = fbm(vec2(m.x * 0.0030 + time * 0.030, m.y * 0.0046 + p.z * 0.003), 2) / 0.75;
	return (1.0 - exp(-amount * thick * (0.22 + 1.25 * smoothstep(0.22, 0.86, n)))) * 0.88;
}

// 爆炸的光给纸面罩的颜色。淡底再加光只会泛白，所以是乘上去：近处的纸、石、墨线一起染成火色，深浅关系还在。
// att 是引擎给的衰减（灯的 omni_attenuation 设为 0，只剩一个到作用半径为止的平顶窗），这里反解出离灯的远近，换成柔和的光斑。
vec3 flash_tint(vec3 light_color, float att, float gain) {
	float d = sqrt(sqrt(max(1.0 - sqrt(clamp(att, 0.0, 1.0)), 0.0)));
	vec3 e = light_color / PI * (gain * (1.0 - d) * (1.0 - d));
	float top = max(e.r, max(e.g, e.b));
	// 开方把颜色冲淡一档：火光染在纸上是琥珀色，原色乘上去会发粉
	return mix(vec3(1.0), pow(e / max(top, 1e-4), vec3(0.5)) * vec3(1.12, 1.06, 1.0), 1.0 - exp(-top));
}
