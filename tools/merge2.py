"""合并 RapidOCR 的行框与 Windows 西语词框，得到可编辑文本。

- 纯拉丁行的文字用西语引擎按词框重建（保留重音、ñ、正确空格）。
- 含汉字的行保留 RapidOCR 的中文结果，其中拉丁词用西语词框按归一化匹配纠正。
- 同一水平线的多个单元格用制表符分隔（适配词汇表）。

输入：rapid.jsonl + es.tsv
输出：{"pages": {"16": [[y, text], ...]}}
"""
import difflib
import json
import re
import statistics
import sys
import unicodedata

HAN = re.compile(r"[㐀-䶿一-鿿]")
LATIN = re.compile(r"[A-Za-zÁÉÍÓÚÜÑáéíóúüñ¿¡]")
TOKEN = re.compile(r"[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+(?:['’][A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+)?")


def norm(s: str) -> str:
    s = unicodedata.normalize("NFD", s)
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    return s.lower()


def load_rapid(path):
    pages = {}
    with open(path, "r", encoding="utf-8") as f:
        for line in f:
            obj = json.loads(line)
            pages[obj["page"]] = obj["cells"]
    return pages


def load_es(path):
    pages = {}
    with open(path, "r", encoding="utf-8") as f:
        for line in f:
            parts = line.rstrip("\n").split("\t")
            if len(parts) != 7 or parts[1] != "es-ES":
                continue
            idx, _, text, x, y, w, h = parts
            if idx == "-1":
                continue
            pages.setdefault(int(idx), []).append(
                {"t": text, "x": int(x), "y": int(y), "w": int(w), "h": int(h)}
            )
    return pages


def inside(w, cell, pad=4):
    cx, cy = w["x"] + w["w"] / 2, w["y"] + w["h"] / 2
    return cell["x0"] - pad <= cx <= cell["x1"] + pad and cell["y0"] - pad <= cy <= cell["y1"] + pad


def join_es_words(words):
    words = sorted(words, key=lambda w: w["x"])
    out = ""
    prev = None
    for w in words:
        if prev is not None:
            gap = w["x"] - (prev["x"] + prev["w"])
            out += " " if gap > 2 else ""
        out += w["t"]
        prev = w
    return re.sub(r" +", " ", out).strip()


def rebuild(cell, es_words):
    words = [w for w in es_words if inside(w, cell)]
    if not words:
        return None
    return join_es_words(words)


def fix_tokens(text, cell, es_words):
    candidates = [w for w in es_words if inside(w, cell)]
    if not candidates:
        return text
    by_norm = {}
    for w in candidates:
        for tok in TOKEN.findall(w["t"]):
            by_norm.setdefault(norm(tok), tok)

    def repl(m):
        tok = m.group(0)
        key = norm(tok)
        if key in by_norm:
            return by_norm[key]
        hit = difflib.get_close_matches(key, by_norm.keys(), n=1, cutoff=0.82)
        return by_norm[hit[0]] if hit else tok

    return TOKEN.sub(repl, text)


def dedupe(cells):
    out = []
    for c in sorted(cells, key=lambda c: -c["s"]):
        if all(not (c["x0"] < o["x1"] and o["x0"] < c["x1"] and c["y0"] < o["y1"] and o["y0"] < c["y1"]) for o in out):
            out.append(c)
    return out


def group_rows(cells):
    if not cells:
        return []
    cells = sorted(cells, key=lambda c: ((c["y0"] + c["y1"]) / 2, c["x0"]))
    tol = max(8, statistics.median(c["y1"] - c["y0"] for c in cells) * 0.45)
    rows = []
    for c in cells:
        cy = (c["y0"] + c["y1"]) / 2
        if rows and abs(rows[-1]["cy"] - cy) <= tol:
            rows[-1]["cells"].append(c)
            rows[-1]["cy"] = statistics.mean((x["y0"] + x["y1"]) / 2 for x in rows[-1]["cells"])
        else:
            rows.append({"cy": cy, "cells": [c]})
    return rows


HAN_RANGE = "㐀-鿿"
SCRIPT_GAP = re.compile(rf"([A-Za-z0-9ÁÉÍÓÚÜÑáéíóúüñ）)])([{HAN_RANGE}])|([{HAN_RANGE}])([A-Za-zÁÉÍÓÚÜÑáéíóúüñ])")


def space_scripts(text):
    text = SCRIPT_GAP.sub(lambda m: (m.group(1) or m.group(3)) + " " + (m.group(2) or m.group(4)), text)
    return re.sub(r"[ \t]*\n", "\n", re.sub(r"  +", " ", text))


def join_row(cells):
    cells = sorted(cells, key=lambda c: c["x0"])
    out = ""
    prev = None
    for c in cells:
        if prev is not None:
            gap = c["x0"] - prev["x1"]
            out = out.rstrip() + ("\t" if gap > 26 else " ")
        out += c["text"]
        prev = c
    return space_scripts(re.sub(r" +", " ", out).strip())


def main():
    rapid_path, es_path, out_path = sys.argv[1], sys.argv[2], sys.argv[3]
    rapid = load_rapid(rapid_path)
    es = load_es(es_path)
    result = {"pages": {}}
    for page, cells in sorted(rapid.items()):
        es_words = es.get(page, [])
        prepared = []
        for c in dedupe(cells):
            text = c["t"].strip()
            if not text:
                continue
            han_n = len(HAN.findall(text))
            latin_n = len(LATIN.findall(text))
            if han_n == 0 and latin_n >= 2:
                rb = rebuild(c, es_words)
                if rb and len(rb) >= len(text) * 0.5:
                    text = rb
                else:
                    text = fix_tokens(text, c, es_words)
            else:
                text = fix_tokens(text, c, es_words)
            prepared.append({"text": text, "x0": c["x0"], "x1": c["x1"], "y0": c["y0"], "y1": c["y1"]})
        rows = group_rows(prepared)
        result["pages"][str(page)] = [[round(r["cy"]), join_row(r["cells"])] for r in rows if join_row(r["cells"])]
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=1)
    print(f"pages: {len(result['pages'])}")


if __name__ == "__main__":
    main()
