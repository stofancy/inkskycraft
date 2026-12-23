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
// 墨的吸收：c 是纸色，t 是墨色，d 是浓度。
vec3 absorb(vec3 c, vec3 t, float d) { return c * pow(t, vec3(d)); }
