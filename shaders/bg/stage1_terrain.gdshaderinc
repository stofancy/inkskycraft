// 第一章「墨山晓」的地形函数（自网页版 src/bg/stage1.ts 移植，去掉了炮台平台和瀑布——瀑布从高处看是一道细长的白斜线，会被当成弹道）。
#include "res://shaders/bg/noise.gdshaderinc"

float pathC(float y) { return 450.0 + 34.0 * sin(y * 0.0011 + 4.0) + 12.0 * sin(y * 0.0037 + 1.0); }
float streamX(float y) { return pathC(y) + 76.0 * sin(y * 0.0045 + 2.0) + 9.0 * sin(y * 0.017); }
float streamWidth(float y) { return 30.0 + 7.0 * sin(y * 0.012) + 4.0 * sin(y * 0.031); }

// 几座加高的山峰：(离谷心的横向距离，y，加高多少)
const int NPEAK = 3;
const vec3 PEAK[3] = { vec3(215.0, 1777.0, 77.0), vec3(-215.0, 3070.0, 70.0), vec3(-215.0, 4640.0, 140.0) };

float terrainBase(vec2 w, int oct) {
	float pc = pathC(w.y);
	float ad = abs(w.x - pc);
	vec2 wq = w + 60.0 * vec2(vnoise(w * 0.004), vnoise(w * 0.004 + 9.0));
	float r = ridged(wq * 0.0032 + vec2(3.1, 7.7), min(oct, 5));
	r = 0.82 * r + 0.22 * ridged(wq * 0.0105 + vec2(1.7, 4.4), 2);
	float n2 = fbm(w * 0.012 + 5.0, min(oct, 3));
	// 山脚进退不齐，只往外退、不往河里挤。起坡的位置若只看离谷心多远，山脚就是一条几乎笔直的长线，
	// 明暗在线上齐刷刷断开，像两块图没拼好。只动山脚：离谷心 330 以外的山形不变。
	float foot = 84.0 * vnoise(w * vec2(0.0060, 0.0075) + 21.0) + 26.0 * vnoise(w * 0.026 + 4.0) - 8.0;
	float rise = smoothstep(90.0, 330.0, ad - foot * (1.0 - smoothstep(170.0, 330.0, ad)));
	float mtn = (60.0 + 400.0 * pow(r, 1.4) + 60.0 * n2) * rise;
	float valley = 2.0 + 9.0 * n2 * smoothstep(20.0, 140.0, ad);
	return valley + mtn;
}

float terrainH(vec2 w, int oct) {
	float h = terrainBase(w, oct);
	for (int i = 0; i < NPEAK; i++) {
		vec2 d = w - vec2(pathC(PEAK[i].y) + PEAK[i].x, PEAK[i].y);
		h += PEAK[i].z * exp(-dot(d, d) / (2.0 * 90.0 * 90.0));
	}
	// 溪床
	float bank = abs(w.x - streamX(w.y)) - streamWidth(w.y);
	float bed = (1.0 - smoothstep(-3.0, 13.0, bank)) * (1.0 - smoothstep(20.0, 60.0, h));
	return mix(h, -2.0, bed);
}
