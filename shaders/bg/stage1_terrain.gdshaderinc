// 第一章「墨山晓」的地形函数（自网页版 src/bg/stage1.ts 移植，去掉了本切片用不到的炮台平台）。
#include "res://shaders/bg/noise.gdshaderinc"

float pathC(float y) { return 450.0 + 34.0 * sin(y * 0.0011 + 4.0) + 12.0 * sin(y * 0.0037 + 1.0); }
float streamX(float y) { return pathC(y) + 76.0 * sin(y * 0.0045 + 2.0) + 9.0 * sin(y * 0.017); }
float streamWidth(float y) { return 30.0 + 7.0 * sin(y * 0.012) + 4.0 * sin(y * 0.031); }

// 瀑布表：(y0, 侧 -1 左 / +1 右, 尺度, 种子)
const int NWF = 8;
const vec4 WF[8] = {
	vec4(4500.0, -1.0, 1.0, 1.0), vec4(11500.0, 1.0, 1.0, 2.0),
	vec4(1700.0, 1.0, 0.55, 3.0), vec4(3000.0, -1.0, 0.5, 4.0), vec4(7000.0, -1.0, 0.6, 5.0),
	vec4(8800.0, 1.0, 0.55, 6.0), vec4(13300.0, -1.0, 0.6, 7.0), vec4(14300.0, 1.0, 0.5, 8.0)
};
void wfEnds(vec4 f, out vec2 A, out vec2 B) {
	float pc = pathC(f.x);
	// 顺 -y 泻下：站在南侧的摄像机看到的是山体的朝南立面
	A = vec2(pc + f.y * 215.0, f.x + 140.0 * f.z);
	B = vec2(pc + f.y * 150.0, f.x - 100.0 * f.z);
}

float terrainBase(vec2 w, int oct) {
	float pc = pathC(w.y);
	float ad = abs(w.x - pc);
	vec2 wq = w + 60.0 * vec2(vnoise(w * 0.004), vnoise(w * 0.004 + 9.0));
	float r = ridged(wq * 0.0032 + vec2(3.1, 7.7), min(oct, 5));
	r = 0.82 * r + 0.22 * ridged(wq * 0.0105 + vec2(1.7, 4.4), 2);
	float n2 = fbm(w * 0.012 + 5.0, min(oct, 3));
	float rise = smoothstep(90.0, 330.0, ad);
	float mtn = (60.0 + 400.0 * pow(r, 1.4) + 60.0 * n2) * rise;
	float valley = 2.0 + 9.0 * n2 * smoothstep(20.0, 140.0, ad);
	return valley + mtn;
}

float terrainH(vec2 w, int oct) {
	float h = terrainBase(w, oct);
	for (int i = 0; i < NWF; i++) {
		vec4 f = WF[i];
		if (abs(w.y - f.x) > 380.0) continue;
		vec2 A, B;
		wfEnds(f, A, B);
		vec2 dA = w - A;
		h += 140.0 * f.z * exp(-dot(dA, dA) / (2.0 * 90.0 * 90.0)); // 源头处山峰
		vec2 ab = B - A;
		float t = clamp(dot(dA, ab) / dot(ab, ab), 0.0, 1.0);
		float dist = length(dA - ab * t);
		if (dist > 55.0) continue;
		float hA = terrainBase(A, 4) + 140.0 * f.z * 0.9;
		float hc = mix(hA, 3.0, smoothstep(0.05, 0.95, t)) + dist * dist * 0.03;
		h = mix(h, min(h, hc), smoothstep(55.0, 14.0, dist));
	}
	// 溪床
	float bank = abs(w.x - streamX(w.y)) - streamWidth(w.y);
	float bed = (1.0 - smoothstep(-3.0, 13.0, bank)) * (1.0 - smoothstep(20.0, 60.0, h));
	return mix(h, -2.0, bed);
}

// 瀑布遮罩：x 覆盖，y 边缘（1 = 水边），z 沿程 t，w 横向坐标（带符号，用于水纹）
vec4 wfMask(vec2 w) {
	vec4 best = vec4(0.0);
	for (int i = 0; i < NWF; i++) {
		vec4 f = WF[i];
		if (abs(w.y - f.x) > 260.0 * f.z + 60.0) continue;
		vec2 A, B;
		wfEnds(f, A, B);
		vec2 ab = B - A, dA = w - A;
		float t = clamp(dot(dA, ab) / dot(ab, ab), 0.0, 1.0);
		vec2 pr = dA - ab * t;
		float dist = length(pr);
		float ww = (6.0 + 8.0 * t) * f.z;
		float cover = smoothstep(ww, ww - 2.0, dist) * smoothstep(0.02, 0.07, t) * (1.0 - smoothstep(0.93, 0.99, t));
		if (cover > best.x) best = vec4(cover, smoothstep(ww * 0.55, ww, dist), t, dot(pr, vec2(-ab.y, ab.x)) / length(ab));
	}
	return best;
}

// 谷雾密度（p.xy 为平面坐标，p.z 为高度）。fog_amount 即网页版的「雾」参数 0..1。
float fogDensity(vec3 p, float time, float fog_amount) {
	float top = smoothstep(190.0, 20.0, p.z);
	float n = fbm(vec2(p.x * 0.0048 + time * 0.045, p.y * 0.009 + p.z * 0.004), 2);
	float d = top * (0.18 + 1.46 * smoothstep(0.23, 0.64, n)) * 0.0033 * (0.25 + 1.5 * fog_amount);
	for (int i = 0; i < NWF; i++) {
		vec4 f = WF[i];
		if (abs(p.y - f.x) > 260.0 * f.z + 100.0) continue;
		vec2 A, B;
		wfEnds(f, A, B);
		vec2 dB = p.xy - B;
		d += 0.02 * f.z * exp(-dot(dB, dB) / (2.0 * 45.0 * 45.0)) * exp(-p.z / 40.0);
	}
	return d;
}
