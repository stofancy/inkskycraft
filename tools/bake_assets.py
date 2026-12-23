#!/usr/bin/env python3
"""把网页版已有的美术整理成本工程用的贴图。

来源（都只读）：
  12-14 Godot 试验仓库里已经烘焙好的精灵条带  .../skycraft-godot/godot/assets/baked/sprites
  网页版仓库的侧栏长卷                          .../skycraft/public/art/panoramas/stage1-dawn.webp
产物写到 assets/sprites 和 assets/ui：
  1. 需要的精灵（自机只取朱色那一套部件，机首只留上面 48%，和网页版拼法一致）
  2. 每张精灵的法线贴图 *_n.png，用来接受 2D 动态光照（爆炸、枪口把旁边的机体照亮）
  3. 发光用的软圆、火花等基础贴图

用法：python3 tools/bake_assets.py
"""
import os
import sys

import numpy as np
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.expanduser('~/workspaces/skycraft-godot/godot/assets/baked/sprites')
WEB_ART = os.path.expanduser('~/workspaces/skycraft/public/art')
OUT = os.path.join(ROOT, 'assets', 'sprites')
OUT_UI = os.path.join(ROOT, 'assets', 'ui')
OUT_TEX = os.path.join(ROOT, 'assets', 'textures')


def gauss1d(sigma: float) -> np.ndarray:
    r = max(1, int(sigma * 3 + 0.5))
    x = np.arange(-r, r + 1, dtype=np.float32)
    k = np.exp(-(x * x) / (2 * sigma * sigma))
    return k / k.sum()


def blur(a: np.ndarray, sigma: float) -> np.ndarray:
    """可分离高斯模糊，边缘按 0 处理（精灵外面就是透明）。"""
    if sigma <= 0.01:
        return a
    k = gauss1d(sigma)
    r = len(k) // 2
    p = np.pad(a, ((0, 0), (r, r)))
    out = np.zeros_like(a)
    for i, w in enumerate(k):
        out += w * p[:, i:i + a.shape[1]]
    p = np.pad(out, ((r, r), (0, 0)))
    out2 = np.zeros_like(a)
    for i, w in enumerate(k):
        out2 += w * p[i:i + a.shape[0], :]
    return out2


def normal_from_frame(rgba: np.ndarray, strength: float, detail: float) -> np.ndarray:
    """由一帧的透明度轮廓做出圆鼓的高度，再叠一点明暗细节，转成法线贴图。

    Godot 的 2D 法线：R 向右为正，G 向上为正，B 朝向观众。
    """
    a = rgba[..., 3].astype(np.float32) / 255.0
    rgb = rgba[..., :3].astype(np.float32) / 255.0
    lum = rgb[..., 0] * 0.299 + rgb[..., 1] * 0.587 + rgb[..., 2] * 0.114
    size = float(min(a.shape))
    # 多个尺度叠加：大尺度给整体鼓起，小尺度保住翼尖、机首这类窄处的转折。
    h = 0.50 * blur(a, size * 0.085) + 0.32 * blur(a, size * 0.04) + 0.18 * blur(a, size * 0.015)
    h = h * a
    h = h + detail * blur(lum * a, 1.2)
    gy, gx = np.gradient(h)
    k = strength * size * 0.5
    nx = -gx * k
    ny = gy * k
    nz = np.ones_like(nx)
    ln = np.sqrt(nx * nx + ny * ny + nz * nz)
    out = np.zeros(rgba.shape[:2] + (4,), dtype=np.uint8)
    out[..., 0] = np.clip((nx / ln * 0.5 + 0.5) * 255.0 + 0.5, 0, 255)
    out[..., 1] = np.clip((ny / ln * 0.5 + 0.5) * 255.0 + 0.5, 0, 255)
    out[..., 2] = np.clip((nz / ln * 0.5 + 0.5) * 255.0 + 0.5, 0, 255)
    out[..., 3] = 255
    # 透明处给平法线，避免双线性采样时边缘发花。
    flat = a < 0.004
    out[flat] = (128, 128, 255, 255)
    return out


def bake_normal(img: Image.Image, frames: int, strength: float = 1.0, detail: float = 0.10) -> Image.Image:
    arr = np.asarray(img.convert('RGBA'))
    fw = arr.shape[1] // frames
    out = np.zeros_like(arr)
    for i in range(frames):
        out[:, i * fw:(i + 1) * fw] = normal_from_frame(arr[:, i * fw:(i + 1) * fw], strength, detail)
    return Image.fromarray(out, 'RGBA')


def save(img: Image.Image, name: str, folder: str = OUT) -> None:
    os.makedirs(folder, exist_ok=True)
    path = os.path.join(folder, name)
    img.save(path)
    print(f'  {os.path.relpath(path, ROOT):44s} {img.size[0]}x{img.size[1]}')


def strip_first(img: Image.Image, count: int) -> Image.Image:
    """三色部件条带里只取第一格（朱）。"""
    w = img.size[0] // count
    return img.crop((0, 0, w, img.size[1]))


def radial(size: int, fn) -> Image.Image:
    c = (size - 1) / 2.0
    y, x = np.mgrid[0:size, 0:size].astype(np.float32)
    d = np.sqrt((x - c) ** 2 + (y - c) ** 2) / (size / 2.0)
    v = np.clip(fn(d), 0.0, 1.0)
    arr = np.zeros((size, size, 4), dtype=np.uint8)
    arr[..., :3] = 255
    arr[..., 3] = (v * 255.0 + 0.5).astype(np.uint8)
    return Image.fromarray(arr, 'RGBA')


def main() -> int:
    print('精灵：')
    # ---- 自机 ----
    player = Image.open(os.path.join(SRC, 'player.png')).convert('RGBA')
    hull_h = int(round(player.size[1] * 0.48))
    hull = player.crop((0, 0, player.size[0], hull_h))
    save(hull, 'player_hull.png')
    # 法线按整帧算再裁切，裁口处才不会多出一条朝下的假棱。
    save(bake_normal(player, 16, 0.9).crop((0, 0, player.size[0], hull_h)), 'player_hull_n.png')
    for name, count in (('player_quill', 3), ('player_shoulder', 3), ('player_keel', 3)):
        part = strip_first(Image.open(os.path.join(SRC, name + '.png')).convert('RGBA'), count)
        save(part, name + '.png')
        save(bake_normal(part, 1, 0.9), name + '_n.png')
    for name in ('player_shadow', 'player_focus'):
        save(Image.open(os.path.join(SRC, name + '.png')).convert('RGBA'), name + '.png')
    save(Image.open(os.path.join(SRC, 'fx_brush_tip.png')).convert('RGBA'), 'brush_tip.png')
    # ---- 敌机 ----
    for name in ('e_hornet', 'e_kite'):
        img = Image.open(os.path.join(SRC, name + '.png')).convert('RGBA')
        out = name[2:]
        save(img, out + '.png')
        save(bake_normal(img, 16, 1.0), out + '_n.png')
    # ---- 侧栏长卷 ----
    print('界面：')
    pano = Image.open(os.path.join(WEB_ART, 'panoramas', 'stage1-dawn.webp')).convert('RGB')
    save(pano, 'stage1_dawn.png', OUT_UI)
    # ---- 基础贴图 ----
    print('基础贴图：')
    save(radial(128, lambda d: (1.0 - d) ** 2.0), 'soft_dot.png', OUT_TEX)
    save(radial(128, lambda d: np.exp(-d * d * 7.0) - np.exp(-7.0)), 'glow_dot.png', OUT_TEX)
    save(radial(256, lambda d: np.clip(1.0 - d, 0, 1) ** 1.4), 'light_falloff.png', OUT_TEX)
    return 0


if __name__ == '__main__':
    sys.exit(main())
