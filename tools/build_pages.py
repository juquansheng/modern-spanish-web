"""把扫描版 PDF 按页渲染成网页用 WebP 图片。

用法：python tools/build_pages.py
输入：项目根目录的 新版现代西班牙语学生用书1.pdf
输出：pages/p001.webp ... pNNN.webp
"""
import io
import os
import sys

import pymupdf
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PDF = os.path.join(ROOT, "新版现代西班牙语学生用书1.pdf")
OUT = os.path.join(ROOT, "pages")

DPI = 170
QUALITY = 82


def main() -> None:
    os.makedirs(OUT, exist_ok=True)
    doc = pymupdf.open(PDF)
    total = doc.page_count
    print(f"pages: {total}, dpi={DPI}, quality={QUALITY}")

    for i in range(total):
        path = os.path.join(OUT, f"p{i + 1:03d}.webp")
        if os.path.exists(path) and os.path.getsize(path) > 0:
            continue
        pix = doc[i].get_pixmap(dpi=DPI)
        img = Image.open(io.BytesIO(pix.tobytes("png"))).convert("RGB")
        img.save(path, "WEBP", quality=QUALITY, method=4)
        if (i + 1) % 25 == 0 or i == 0:
            print(f"  {i + 1}/{total}")

    doc.close()
    size = sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT)) / 1e6
    print(f"done: {total} pages, {size:.1f} MB")


if __name__ == "__main__":
    main()
