#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
通过 Google AI Studio (Gemini API) 读取各课词汇表扫描页图片，按第四课精选笔记格式
批量生成每课「单词笔记」Markdown（content/unit_vocab_notes/uXX.md），并编译为
js/unit_vocab_notes.js 供 points.html 直接渲染。

用法：
  # 仅编译已有笔记（含第四课精选笔记）到 js/unit_vocab_notes.js：
  python tools/gen_unit_vocab_notes.py --build-only

  # 用 Google AI Studio 生成指定课（如第 1 课、第 2 课）：
  $env:GEMINI_API_KEY="你的_AI_Studio_Key"
  python tools/gen_unit_vocab_notes.py --unit 1 2

  # 批量生成全部尚未生成的课（跳过已有文件，或加 --force 覆盖）：
  python tools/gen_unit_vocab_notes.py --all
"""

import argparse
import base64
import json
import os
import re
import sys
import urllib.error
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NOTES_DIR = os.path.join(ROOT, "content", "unit_vocab_notes")
PAGES_DIR = os.path.join(ROOT, "pages")
OUT_JS = os.path.join(ROOT, "js", "unit_vocab_notes.js")

# 各课词汇表（VOCABULARIO）对应的 PDF 页码与书上页码（pdfOffset = 15）
UNIT_VOCAB_PAGES = {
    1:  {"cn": "第一课",   "pages": [18, 19],      "printed": "P.3–P.4"},
    2:  {"cn": "第二课",   "pages": [34, 35],      "printed": "P.19–P.20"},
    3:  {"cn": "第三课",   "pages": [50, 51],      "printed": "P.35–P.36"},
    4:  {"cn": "第四课",   "pages": [66, 67],      "printed": "P.51–P.52"},
    5:  {"cn": "第五课",   "pages": [82, 83],      "printed": "P.67–P.68"},
    6:  {"cn": "第六课",   "pages": [100, 101],    "printed": "P.85–P.86"},
    7:  {"cn": "第七课",   "pages": [116, 117],    "printed": "P.101–P.102"},
    8:  {"cn": "第八课",   "pages": [132, 133],    "printed": "P.117–P.118"},
    9:  {"cn": "第九课",   "pages": [148, 149],    "printed": "P.133–P.134"},
    10: {"cn": "第十课",   "pages": [166, 167],    "printed": "P.151–P.152"},
    11: {"cn": "第十一课", "pages": [182, 183, 184], "printed": "P.167–P.169"},
    12: {"cn": "第十二课", "pages": [200, 201, 202], "printed": "P.185–P.187"},
    13: {"cn": "第十三课", "pages": [218, 219, 220], "printed": "P.203–P.205"},
    14: {"cn": "第十四课", "pages": [238, 239, 240], "printed": "P.223–P.225"},
    15: {"cn": "第十五课", "pages": [260, 261, 262], "printed": "P.245–P.247"},
    16: {"cn": "第十六课", "pages": [278, 279, 280], "printed": "P.263–P.265"},
}

PROMPT_TEMPLATE = """你是一位资深的西班牙语教材教研专家。请仔细阅读附带的《现代西班牙语 学生用书1》{cn}（{printed}）词汇表扫描页图片，**按课本词汇表的原始顺序完整提取全部词条（一个不漏）**，并严格按照以下 Markdown 格式整理成「单词笔记」：

开头写一段简介和符号说明：
这份笔记涵盖了 **《现代西班牙语 学生用书1》{cn}（{printed}）词汇表的全部 N 个词条**，按课本顺序整理。

> **符号说明**：
> - `现在时`：默认给出陈述式现在时 **yo / tú / él / nosotros / vosotros / ellos** 的变位（不规则部分**加粗**）。
> - `p.p.`：过去分词；`复`：复数形式；`m./f.`：阳性/阴性；`prnl.`：自复动词。
> - `词族`：汇总该词对应的动词、名词、形容词、副词等衍生词。

---

按页码与左右栏分组（如 `# 第一部分：P.XX 左栏（1–...）`），每个词条严格使用如下结构：

### 序号. 西语词条 | *词性* 中文释义
- **形态**：（**所有动词无论规则还是不规则**，都必须写明规则/不规则类型，并换行缩进列出 `现在时` 6 人称与 `p.p.`，不规则部分用 **加粗**；名词写阴阳性与 `复：`；形容词写完整四形或双形变化；代词写格/性数对应；短语/虚词写搭配与注意事项）
- **词族**：（可选，有则列出常见同族动词/名词/形容词/副词或易混辨析，西语词用反引号 `...` 包裹）
- **例句**：
  - 单义词：直接写一句自然地道的西语例句（目标词**加粗**）。（中文翻译。）
  - **一词多义**：必须为**每一个主要义项**分别提供一条带中文翻译的例句，使用子列表格式：
    - 【义项1】自然地道的西语句子（目标词**加粗**）。（中文翻译。）
    - 【义项2】自然地道的西语句子（目标词**加粗**）。（中文翻译。）

最后附一张**本课全部动词变位速查表（不规则 + 规则，凡本课词汇表出现的动词无论是否规则都要完整收录，一个不漏）**：
# 附：本课全部动词变位速查表（不规则 + 规则）
| 原形 | 变位类型 | yo | tú | él/ella/Ud. | nosotros | vosotros | ellos/Uds. | 过去分词 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
...

只输出 Markdown 正文，不要加多余寒暄或结尾提问。"""


def call_gemini(api_key, model, unit_num, meta):
    parts = [{"text": PROMPT_TEMPLATE.format(cn=meta["cn"], printed=meta["printed"])}]
    for p in meta["pages"]:
        img_path = os.path.join(PAGES_DIR, f"p{p:03d}.webp")
        if not os.path.exists(img_path):
            continue
        b64 = base64.b64encode(open(img_path, "rb").read()).decode("ascii")
        parts.append({"inline_data": {"mime_type": "image/webp", "data": b64}})

    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
    payload = {
        "contents": [{"role": "user", "parts": parts}],
        "generationConfig": {"temperature": 0.2, "maxOutputTokens": 16384},
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=180) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        err_body = e.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"HTTP {e.code}: {err_body[:400]}")

    cands = data.get("candidates") or []
    if not cands:
        raise RuntimeError(f"Empty response: {data}")
    texts = [p.get("text", "") for p in cands[0].get("content", {}).get("parts", []) if "text" in p]
    md = "\n".join(texts).strip()
    if not md:
        raise RuntimeError("No text in Gemini response")
    return md


def build_bundle():
    os.makedirs(NOTES_DIR, exist_ok=True)
    bundle = {"meta": UNIT_VOCAB_PAGES, "notes": {}}
    for u in range(1, 17):
        md_path = os.path.join(NOTES_DIR, f"u{u:02d}.md")
        if not os.path.exists(md_path):
            continue
        md = open(md_path, "r", encoding="utf-8").read().strip()
        count = len(re.findall(r"^###\s+\d+\.", md, flags=re.M))
        bundle["notes"][str(u)] = {
            "source": "curated" if u == 4 else "ai-studio",
            "count": count,
            "md": md,
        }

    out = (
        "// 自动生成：各课「单词笔记」模块数据（由 tools/gen_unit_vocab_notes.py 生成）\n"
        "window.UNIT_VOCAB_NOTES = "
        + json.dumps(bundle, ensure_ascii=False, separators=(",", ":"))
        + ";\n"
    )
    with open(OUT_JS, "w", encoding="utf-8") as f:
        f.write(out)
    print(f"Built {OUT_JS}: {len(bundle['notes'])}/16 units populated ({len(out.encode('utf-8'))/1024:.1f} KB)")


def main():
    ap = argparse.ArgumentParser(description="通过 Google AI Studio 生成各课单词笔记")
    ap.add_argument("--api-key", default=os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY") or "")
    ap.add_argument("--model", default="gemini-2.5-flash")
    ap.add_argument("--unit", type=int, nargs="*", help="指定要生成的课号（1-16）")
    ap.add_argument("--all", action="store_true", help="生成全部尚未生成的课")
    ap.add_argument("--force", action="store_true", help="覆盖已有笔记文件")
    ap.add_argument("--build-only", action="store_true", help="仅重新打包现有笔记到 js/unit_vocab_notes.js")
    args = ap.parse_args()

    os.makedirs(NOTES_DIR, exist_ok=True)
    if args.build_only:
        build_bundle()
        return

    targets = args.unit or (list(range(1, 17)) if args.all else [])
    if not targets:
        build_bundle()
        print("提示：传入 --unit 1 2 或 --all 并设置 GEMINI_API_KEY 即可通过 Google AI Studio 自动生成。")
        return

    if not args.api_key:
        print("错误：未提供 Google AI Studio API Key，请设置环境变量 GEMINI_API_KEY 或传 --api-key。", file=sys.stderr)
        sys.exit(1)

    for u in targets:
        if u not in UNIT_VOCAB_PAGES:
            continue
        md_path = os.path.join(NOTES_DIR, f"u{u:02d}.md")
        if os.path.exists(md_path) and not args.force:
            print(f"[跳过] 第 {u} 课已存在：{md_path}（加 --force 可覆盖）")
            continue
        meta = UNIT_VOCAB_PAGES[u]
        print(f"[生成中] {meta['cn']}（{meta['printed']}，模型 {args.model}）...")
        md = call_gemini(args.api_key, args.model, u, meta)
        with open(md_path, "w", encoding="utf-8") as f:
            f.write(md + "\n")
        print(f"[完成] 已写入 {md_path}（{len(md)} 字符）")
        build_bundle()


if __name__ == "__main__":
    main()
