// 特效着色器共用的噪声。
float fx_hash(vec2 p) {
	vec3 p3 = fract(vec3(p.xyx) * 0.1031);
	p3 += dot(p3, p3.yzx + 33.33);
	return fract((p3.x + p3.y) * p3.z);
}

float fx_hash1(float n) {
	return fract(sin(n * 12.9898 + 4.1414) * 43758.5453);
}

// 一格四个角的随机数，依次是左上、右上、左下、右下。用整数算：相邻两格算同一个角，结果必须一位不差，
// 用浮点哈希会差出一点点，噪声就沿格子边断开一道直缝，画在淡烟里看得见。
vec4 fx_corners(vec2 i) {
	ivec2 c = ivec2(i);
	uvec2 x = uvec2(uint(c.x), uint(c.x + 1)) * 374761393u;
	uvec2 y = uvec2(uint(c.y), uint(c.y + 1)) * 668265263u;
	uvec4 h = x.xyxy + y.xxyy;
	h = (h ^ (h >> uvec4(13u))) * 1274126177u;
	h ^= h >> uvec4(16u);
	return vec4(h & uvec4(16777215u)) / 16777216.0;
}

float fx_noise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = p - i;
	vec2 u = f * f * (3.0 - 2.0 * f);
	vec4 h = fx_corners(i);
	return mix(mix(h.x, h.y, u.x), mix(h.z, h.w, u.x), u.y);
}

float fx_fbm(vec2 p) {
	float a = 0.5;
	float s = 0.0;
	for (int i = 0; i < 4; i++) {
		s += a * fx_noise(p);
		p = p * 2.03 + vec2(17.3, 9.1);
		a *= 0.5;
	}
	return s;
}

// 鼓包状的噪声：一个个圆鼓的包，之间是锐利的折痕，像翻滚的浓烟。返回值大致 0..1，平均约 0.3。
float fx_billow(vec2 p) {
	float a = 0.5;
	float s = 0.0;
	for (int i = 0; i < 5; i++) {
		s += a * abs(fx_noise(p) * 2.0 - 1.0);
		p = p * 2.07 + vec2(11.7, 5.3);
		a *= 0.5;
	}
	return s;
}

// 梯度噪声：没有方格感，适合定大轮廓和扭曲取样位置。返回 0..1，平均 0.5。
float fx_gnoise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = p - i;
	vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
	vec4 a = 6.2832 * fx_corners(i);
	vec4 g = cos(a) * vec4(f.x, f.x - 1.0, f.x, f.x - 1.0) + sin(a) * vec4(f.y, f.y, f.y - 1.0, f.y - 1.0);
	return 0.5 + 0.75 * mix(mix(g.x, g.y, u.x), mix(g.z, g.w, u.x), u.y);
}

// 四层叠加的梯度噪声，每层转一个角度，不露方向。返回 0..1，平均 0.5。
float fx_gfbm(vec2 p) {
	const mat2 turn = mat2(vec2(1.62, 1.22), vec2(-1.22, 1.62));
	float s = 0.5 * fx_gnoise(p);
	p = turn * p + 7.3;
	s += 0.26 * fx_gnoise(p);
	p = turn * p + 3.1;
	s += 0.15 * fx_noise(p);
	p = turn * p + 11.9;
	return s + 0.09 * fx_noise(p);
}

// 鼓包状的噪声，每层转一个角度，放大了也看不出横竖格线。返回值大致 0..1，平均约 0.4。
float fx_gbillow(vec2 p) {
	const mat2 turn = mat2(vec2(1.62, 1.22), vec2(-1.22, 1.62));
	float s = 0.52 * abs(fx_gnoise(p) * 2.0 - 1.0) * 1.7;
	p = turn * p + 7.3;
	s += 0.26 * abs(fx_gnoise(p) * 2.0 - 1.0) * 1.7;
	p = turn * p + 3.1;
	s += 0.14 * abs(fx_noise(p) * 2.0 - 1.0);
	p = turn * p + 11.9;
	return s + 0.08 * abs(fx_noise(p) * 2.0 - 1.0);
}
