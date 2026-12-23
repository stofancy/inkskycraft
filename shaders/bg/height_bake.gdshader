shader_type canvas_item;
render_mode blend_disabled, unshaded;
// 把地形高度烘焙进一张浮点贴图，启动时只画一次。
// 输出：R 高度，G 高度对 x 的偏导，B 高度对 y（北）的偏导，A 曲率（四邻平均高度减本点高度，取样距离 3）。
#include "res://shaders/bg/stage1_terrain.gdshaderinc"

// 贴图覆盖的范围：(x0, y0, 宽, 高)，y 朝北。贴图第 0 行对应 y0。
uniform vec4 rect = vec4(-120.0, -430.0, 1140.0, 7200.0);

void fragment() {
	vec2 w = vec2(rect.x + UV.x * rect.z, rect.y + UV.y * rect.w);
	float h = terrainH(w, 6);
	float hx = terrainH(w + vec2(1.5, 0.0), 6);
	float hy = terrainH(w + vec2(0.0, 1.5), 6);
	float e = 3.0;
	float lap = 0.25 * (terrainH(w + vec2(e, 0.0), 6) + terrainH(w - vec2(e, 0.0), 6) + terrainH(w + vec2(0.0, e), 6) + terrainH(w - vec2(0.0, e), 6)) - h;
	COLOR = vec4(h, (hx - h) / 1.5, (hy - h) / 1.5, lap);
}
