"""渲染 PDF 每页为 JPEG（OCR 用），输出到 tools/_ocr_img/pNNN.jpg。"""
import io
import os
import sys

import pymupdf
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PDF = os.path.join(ROOT, "新版现代西班牙语学生用书1.pdf")
OUT = os.path.join(ROOT, "tools", "_ocr_img")

DPI = 300
QUALITY = 88


def main():
    os.makedirs(OUT, exist_ok=True)
    doc = pymupdf.open(PDF)
    for i in range(doc.page_count):
        path = os.path.join(OUT, f"p{i + 1:03d}.jpg")
        if os.path.exists(path):
            continue
        pix = doc[i].get_pixmap(dpi=DPI)
        img = Image.open(io.BytesIO(pix.tobytes("png"))).convert("RGB")
        img.save(path, "JPEG", quality=QUALITY, optimize=True)
        if (i + 1) % 50 == 0:
            print(f"{i + 1}/{doc.page_count}", flush=True)
    print("render done", flush=True)


if __name__ == "__main__":
    main()
