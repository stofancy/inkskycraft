#!/usr/bin/env python3
"""把机体贴图压成一张模糊的剪影，当作落在纸面上的淡墨影子。

用法：python3 tools/bake_shadows.py
敌机直接读 assets/sprites/ 下的机体序列帧（按格处理）；自机是几块拼的，读一张整机剪影
（tools/reference/player_silhouette.png，来自网页版的代码绘图）。输出 assets/sprites/*_shadow.png：
白色、只有透明度有内容，颜色在游戏里用调色给。每格四周各加一圈留白，模糊不会被格子边切掉。
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

BASE = Path(__file__).resolve().parent.parent
ROOT = BASE / "assets" / "sprites"
REF = BASE / "tools" / "reference"

# 名字, 来源图, 序列帧格数, 每格四周加的留白（像素）, 模糊半径（像素）
JOBS = [
    ("hornet_shadow.png", "hornet.png", 16, 14, 4.0),
    ("kite_shadow.png", "kite.png", 16, 16, 5.0),
    ("player_shadow.png", REF / "player_silhouette.png", 1, 20, 6.5),
]


def bake(out: str, src, frames: int, pad: int, radius: float) -> None:
    im = Image.open(src if isinstance(src, Path) else ROOT / src).convert("RGBA")
    w, h = im.size
    fw = w // frames
    alpha = np.asarray(im)[..., 3]
    cw, ch = fw + pad * 2, h + pad * 2
    sheet = np.zeros((ch, cw * frames), dtype=np.uint8)
    for i in range(frames):
        cell = np.zeros((ch, cw), dtype=np.uint8)
        cell[pad:pad + h, pad:pad + fw] = alpha[:, i * fw:(i + 1) * fw]
        blurred = Image.fromarray(cell).filter(ImageFilter.GaussianBlur(radius))
        sheet[:, i * cw:(i + 1) * cw] = np.asarray(blurred)
    rgba = np.full((ch, cw * frames, 4), 255, dtype=np.uint8)
    rgba[..., 3] = sheet
    Image.fromarray(rgba, "RGBA").save(ROOT / out, optimize=True)
    print(f"{out}: {cw * frames}x{ch}，每格 {cw}x{ch}")


if __name__ == "__main__":
    for job in JOBS:
        bake(*job)
