"""用 RapidOCR（PP-OCRv4 中文模型）识别每页，输出行级文字框 JSONL。

用法：python tools/rapid_job.py <图片目录> <输出.jsonl>
图片命名为 pNNN.jpg / pNNN.png。
"""
import glob
import json
import os
import re
import sys

from rapidocr_onnxruntime import RapidOCR


def main():
    src_dir, out_path = sys.argv[1], sys.argv[2]
    files = sorted(glob.glob(os.path.join(src_dir, "p*.*")))
    ocr = RapidOCR()
    done = set()
    if os.path.exists(out_path):
        with open(out_path, "r", encoding="utf-8") as f:
            for line in f:
                try:
                    done.add(json.loads(line)["page"])
                except Exception:
                    pass

    with open(out_path, "a", encoding="utf-8") as out:
        for i, path in enumerate(files):
            m = re.search(r"p(\d+)\.", os.path.basename(path))
            if not m:
                continue
            page = int(m.group(1))
            if page in done:
                continue
            result, _ = ocr(path)
            cells = []
            for box, text, score in (result or []):
                xs = [p[0] for p in box]
                ys = [p[1] for p in box]
                cells.append({
                    "t": text,
                    "s": round(float(score), 3),
                    "x0": int(min(xs)), "y0": int(min(ys)),
                    "x1": int(max(xs)), "y1": int(max(ys)),
                })
            out.write(json.dumps({"page": page, "cells": cells}, ensure_ascii=False) + "\n")
            out.flush()
            if (i + 1) % 10 == 0:
                print(f"{i + 1}/{len(files)}", flush=True)


if __name__ == "__main__":
    main()
