"""把 Windows OCR 的双语词框结果合并成按行排版的可编辑文本。

思路：
- 中文引擎负责版面顺序和汉字，西语引擎负责拉丁字母（重音、ñ 等）。
- 纯拉丁行采用西语引擎整行结果；含汉字的行保留汉字，只按词框位置替换其中的拉丁词。
- 按 y 聚类成行，行内按 x 排列；列间距大时输出制表符。

输入：ocr_job.ps1 输出的 TSV（page, lang, text, x, y, w, h）
输出：JSON {"pages": {"16": [[y, text], ...]}}
"""
import json
import re
import statistics
import sys

CJK = re.compile(r"[㐀-䶿一-鿿　-〿＀-￯]")
HAN = re.compile(r"[㐀-䶿一-鿿]")
LATIN = re.compile(r"[A-Za-zÁÉÍÓÚÜÑáéíóúüñ¿¡]")
LATIN_WORD = re.compile(r"^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ¿¡.,;:!?()\[\]¡¿'\"\-]+$")


def is_cjk(ch: str) -> bool:
    return bool(CJK.match(ch))


def load(path: str):
    pages = {}
    with open(path, "r", encoding="utf-8") as f:
        for line in f:
            parts = line.rstrip("\n").split("\t")
            if len(parts) != 7:
                continue
            idx, lang, text, x, y, w, h = parts
            if idx == "-1":
                continue
            pages.setdefault(int(idx), {}).setdefault(lang, []).append(
                {"t": text, "x": int(x), "y": int(y), "w": int(w), "h": int(h)}
            )
    return pages


def group_rows(words):
    if not words:
        return []
    words = sorted(words, key=lambda w: (w["y"] + w["h"] / 2, w["x"]))
    tol = max(10, statistics.median(w["h"] for w in words) * 0.62)
    rows = []
    for w in words:
        cy = w["y"] + w["h"] / 2
        if rows and abs(rows[-1]["cy"] - cy) <= tol:
            rows[-1]["words"].append(w)
            rows[-1]["cy"] = sum(x["y"] + x["h"] / 2 for x in rows[-1]["words"]) / len(rows[-1]["words"])
        else:
            rows.append({"cy": cy, "words": [w]})
    return rows


def join_words(words):
    words = sorted(words, key=lambda w: w["x"])
    widths = [w["w"] / max(1, len(w["t"])) for w in words]
    char_w = statistics.median(widths) if widths else 10
    out = ""
    prev = None
    for w in words:
        if prev is not None:
            gap = w["x"] - (prev["x"] + prev["w"])
            if gap > max(28, char_w * 2.6):
                out = out.rstrip() + "\t"
            elif out and is_cjk(out[-1]) and is_cjk(w["t"][0]):
                pass
            else:
                out += " "
        out += w["t"]
        prev = w
    return re.sub(r" +", " ", out).replace(" \t", "\t").replace("\t ", "\t")


def word_overlap(a, b):
    x1, x2 = max(a["x"], b["x"]), min(a["x"] + a["w"], b["x"] + b["w"])
    y1, y2 = max(a["y"], b["y"]), min(a["y"] + a["h"], b["y"] + b["h"])
    if x2 <= x1 or y2 <= y1:
        return 0.0
    inter = (x2 - x1) * (y2 - y1)
    return inter / max(1, min(a["w"] * a["h"], b["w"] * b["h"]))


def correct_latin(zh_words, es_words):
    """汉字行内，用位置重叠的西语词修正拉丁词形（重音、ñ、大小写）。"""
    fixed = []
    for w in zh_words:
        text = w["t"]
        if not HAN.search(text) and LATIN.search(text):
            best, best_score = None, 0.0
            for e in es_words:
                s = word_overlap(w, e)
                if s > best_score:
                    best, best_score = e, s
            if best is not None and best_score >= 0.42 and LATIN_WORD.match(best["t"]) and LATIN.search(best["t"]):
                w = dict(w)
                w["t"] = best["t"]
        fixed.append(w)
    return fixed


def merge_page(zh_rows, es_rows, es_words):
    out = []
    es_text = [(r["cy"], join_words(r["words"])) for r in es_rows]
    used_es = set()

    for row in zh_rows:
        cy = row["cy"]
        text = join_words(row["words"])
        han_n = len(HAN.findall(text))
        latin_n = len(re.findall(r"[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]", text))

        if han_n >= 2 or (han_n >= 1 and not (latin_n >= 6 and han_n <= 1)):
            out.append((cy, join_words(correct_latin(row["words"], es_words))))
            continue

        best, best_d = None, 1e9
        for i, (ecy, etext) in enumerate(es_text):
            d = abs(ecy - cy)
            if d < best_d:
                best_d, best = d, i
        if best is not None and best_d <= 40 and es_text[best][1].strip():
            out.append((cy, es_text[best][1]))
            used_es.add(best)
        else:
            out.append((cy, join_words(correct_latin(row["words"], es_words))))

    # 中文引擎整行漏掉的西语句子：作为补充追加
    for i, (ecy, etext) in enumerate(es_text):
        if i in used_es or not etext.strip():
            continue
        if not LATIN.search(etext) or len(etext.strip()) < 12:
            continue
        if min((abs(cy - ecy) for cy, _ in out), default=999) > 55:
            out.append((ecy, etext))
    out.sort(key=lambda x: x[0])
    return out


def main():
    src, dst = sys.argv[1], sys.argv[2]
    pages = load(src)
    result = {"pages": {}}
    for idx, langs in sorted(pages.items()):
        zh_words = langs.get("zh-Hans-CN", [])
        es_words = langs.get("es-ES", [])
        zh_rows = group_rows(zh_words)
        es_rows = group_rows(es_words)
        merged = merge_page(zh_rows, es_rows, es_words)
        result["pages"][str(idx)] = [[round(cy), t] for cy, t in merged if t.strip()]
    with open(dst, "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=0)
    print(f"pages: {len(result['pages'])}")


if __name__ == "__main__":
    main()
