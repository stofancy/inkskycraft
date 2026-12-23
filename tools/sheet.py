#!/usr/bin/env python3
"""把一组连续截图拼成一张对照图，方便逐帧看特效。
用法：tools/sheet.py <截图目录> <输出.png> [--crop=x0,y0,x1,y1] [--cols=6] [--pick=seq] [--scale=1.0] [--from=秒] [--to=秒]
裁剪坐标是截图像素。--pick 取文件名前缀（seq 或 shot）。"""
import sys, os, glob
from PIL import Image, ImageDraw

def main():
    src, out = sys.argv[1], sys.argv[2]
    crop = None; cols = 6; pick = 'seq'; scale = 1.0; t0 = -1e9; t1 = 1e9
    for a in sys.argv[3:]:
        if a.startswith('--crop='): crop = tuple(int(v) for v in a[7:].split(','))
        elif a.startswith('--cols='): cols = int(a[7:])
        elif a.startswith('--pick='): pick = a[7:]
        elif a.startswith('--scale='): scale = float(a[8:])
        elif a.startswith('--from='): t0 = float(a[7:])
        elif a.startswith('--to='): t1 = float(a[5:])
    files = sorted(glob.glob(os.path.join(src, pick + '_*.png')))
    files = [f for f in files if t0 <= float(os.path.basename(f)[len(pick) + 1:-4]) <= t1]
    if not files:
        print('没有找到截图'); sys.exit(1)
    ims = []
    for f in files:
        im = Image.open(f).convert('RGB')
        if crop: im = im.crop(crop)
        if scale != 1.0: im = im.resize((max(1, int(im.width * scale)), max(1, int(im.height * scale))), Image.LANCZOS)
        ImageDraw.Draw(im).text((4, 2), os.path.basename(f)[len(pick) + 1:-4], fill=(255, 255, 255))
        ims.append(im)
    w, h = ims[0].size
    rows = (len(ims) + cols - 1) // cols
    sheet = Image.new('RGB', (cols * w + (cols - 1) * 4, rows * h + (rows - 1) * 4), (0, 0, 0))
    for i, im in enumerate(ims):
        sheet.paste(im, ((i % cols) * (w + 4), (i // cols) * (h + 4)))
    sheet.save(out)
    print(out, sheet.size, len(ims), '帧')

main()
