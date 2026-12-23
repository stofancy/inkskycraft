# 三维纸龙与石峰

`public/art/dragon3d/` 里的六个 GLB 由本项目自己的设定图转成三维，没有使用第三方模型。

| 文件 | 内容 | 设定图 | 图转三维 |
| --- | --- | --- | --- |
| `head.glb` | 龙首 | image_gen，参考旧版机关纸龙与长卷龙 | TRELLIS.2 |
| `body.glb` | 一节龙身，全身重复使用 | 同上 | TRELLIS.2 |
| `arm.glb` | 前臂 | 同上 | TRELLIS.2 |
| `tail.glb` | 尾羽 | 同上 | TRELLIS.2 |
| `claw.glb` | 五指龙爪 | 同上 | Pixal3D |
| `peak.glb` | 石峰 | image_gen，参考断桥峡谷背景 | Pixal3D |

TRELLIS.2 与 Pixal3D 均为 MIT 许可，在本机用 ComfyUI 运行。模型导出后用 glTF Transform 减面，并把贴图压成 WebP。

朝向、尺寸在 `src/gl/dragon/models.ts` 里校正；下颚、鬃片、背甲、指节、尾羽和碎石的活动写在 `src/gl/dragon/paint.ts` 的顶点着色器里。地址加 `?dragon=2d` 可以切回旧的折面龙作对照。
