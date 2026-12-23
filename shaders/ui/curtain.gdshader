shader_type canvas_item;
// 换场遮罩：战场区域盖一层纸色（或淡墨），按噪声一块块化开；两侧栏全是小字，只做整体淡入。
// 战场边上的金色竖线留着不盖，换场时画面的框架不动。
#include "res://shaders/bg/noise.gdshaderinc"

// 遮罩的尺寸（逻辑单位），由脚本写入。
uniform vec2 area = vec2(2133.0, 1200.0);
// 盖住的程度：1 全盖住，0 全揭开。
uniform float cover = 0.0;
// 两侧栏盖住的程度。
uniform float side_cover = 0.0;
// 每次换场换一个偏移，化开的形状不重复。
uniform vec2 offset = vec2(0.0);
// 战场区遮罩最浓处的不透明度。
uniform float strength = 1.0;
uniform vec4 field_color : source_color = vec4(0.74, 0.725, 0.64, 1.0);
uniform vec4 side_color : source_color = vec4(0.02, 0.031, 0.027, 1.0);

const float HALF_FIELD = 450.5;
const float LINES = 10.0;
const float SOFT = 0.22;

void fragment() {
	vec2 p = UV * area;
	float dx = abs(p.x - area.x * 0.5);
	if (dx < HALF_FIELD) {
		float n = clamp((fbm(p * 0.0048 + offset, 5) - 0.2) / 0.55, 0.0, 1.0);
		float t = mix(1.0 + SOFT, -SOFT, cover);
		float a = smoothstep(t - SOFT, t + SOFT, n);
		// 化开的边缘略深一点，像水渍干在纸上。
		COLOR = vec4(field_color.rgb * (1.0 - 1.2 * a * (1.0 - a)), a * strength);
	} else {
		COLOR = vec4(side_color.rgb, dx < HALF_FIELD + LINES ? 0.0 : side_cover);
	}
}
