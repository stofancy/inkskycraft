shader_type canvas_item;
render_mode blend_disabled, unshaded;
// 松树落点：每个格子（14 单位）算一次，结果读回 CPU 生成实例。
// 输出：RG 落点相对格心的偏移，B 地面高度，A 树高（0 表示这格没有树）。
#include "res://shaders/bg/stage1_terrain.gdshaderinc"

// (x0, y0, 格距, 密度倍率)
uniform vec4 grid = vec4(-120.0, -430.0, 14.0, 1.0);
uniform vec2 cells = vec2(82.0, 514.0);

void fragment() {
	vec2 ij = floor(UV * cells);
	vec2 c = grid.xy + ij * grid.z;
	vec2 hh = hash22(c * 0.37 + 11.0);
	vec2 off = (hh - 0.5) * 20.0;
	vec2 xy = c + off;
	float rnd = hash21(c + 7.7);
	float h = terrainH(xy, 6);
	vec2 slope = vec2(terrainH(xy + vec2(1.5, 0.0), 6) - h, terrainH(xy + vec2(0.0, 1.5), 6) - h) / 1.5;
	// 只长在露出墨色的山石上：再低就化进谷地的留白，树会像悬在半空。
	// 成簇：低频噪声选出松林斑块；山脊（凸）与坡腰优先，平地与凹沟稀疏
	float lap = 0.25 * (terrainH(xy + vec2(14.0, 0.0), 6) + terrainH(xy - vec2(14.0, 0.0), 6) + terrainH(xy + vec2(0.0, 14.0), 6) + terrainH(xy - vec2(0.0, 14.0), 6)) - h;
	float ridge = 0.25 + 0.75 * smoothstep(0.5, 5.0, -lap);
	float sl = 0.5 + 0.5 * smoothstep(0.08, 0.4, length(slope));
	float dens = smoothstep(0.50, 0.66, fbm(xy * 0.0052 + 9.0, 3)) * grid.w * ridge * sl * smoothstep(96.0, 150.0, h) * (1.0 - smoothstep(260.0, 380.0, h));
	float sc = 62.0 + 40.0 * hash21(c + 3.3);
	// 要用 >=：随机数会恰好取到 0，用 > 的话河面上会漏出几棵孤零零的树
	if (rnd >= dens * 1.3 || length(slope) > 1.5) sc = 0.0;
	COLOR = vec4(off, h - 1.0, sc);
}
