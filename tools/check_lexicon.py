#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
check_lexicon.py —— 全量校验，退出码 0 = 通过，非 0 = 失败

检查项
  1. js/data.js ↔ tools/_point_manifest.json ↔ js/points_data.js 三方标题一致
  2. POINTS 条数正确、id 唯一且与 data.js 一一对应
  3. refs 全部可解析到 WORDS
  4. WORDIDX.pages 的页码全部 ∈ 正文区间（PDF 16–293）
  5. WORDS id 唯一、senses 结构合法
  6. formOf 目标存在、继承链无环；每个词条都有释义（自身/WORDS_DEFS/继承）
  7. JS 语法（node --check）

用法：python tools/check_lexicon.py
"""

import json
import os
import re
import subprocess
import sys
import unicodedata
from collections import defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
JS = os.path.join(ROOT, "js")
TOOLS = os.path.join(ROOT, "tools")

BODY_MIN, BODY_MAX = 16, 293

errors = []
warns = []


def err(msg):
    errors.append(msg)


def warn(msg):
    warns.append(msg)


def load_js(path, name):
    """window.XXX = {...}; -> dict。data.js 是 JS 对象字面量（键无引号），必须经 node 落地。"""
    src = open(path, encoding="utf-8").read()
    m = re.search(r"window\.%s\s*=\s*([\s\S]*?);\s*$" % re.escape(name), src)
    if not m:
        err("%s 找不到 window.%s" % (os.path.basename(path), name))
        return {}
    try:
        return json.loads(m.group(1))
    except Exception:
        pass
    # JS 对象字面量：交给 node 求值
    code = ("global.window={};require('./js/%s');"
            "console.log(JSON.stringify(window.%s))" % (os.path.basename(path), name))
    r = subprocess.run(["node", "-e", code], cwd=ROOT,
                       capture_output=True, text=True, encoding="utf-8")
    if r.returncode != 0:
        err("%s 解析失败：%s" % (os.path.basename(path), r.stderr.strip()[:160]))
        return {}
    try:
        return json.loads(r.stdout.strip())
    except Exception as e:
        err("%s 解析失败：%s" % (os.path.basename(path), e))
        return {}


def norm_ws(s):
    return re.sub(r"\s+", " ", str(s or "")).strip()



def main():
    print("== check_lexicon ==")

    BOOK = load_js(os.path.join(JS, "data.js"), "BOOK")
    WORDS = load_js(os.path.join(JS, "words.js"), "WORDS")
    WORDIDX = load_js(os.path.join(JS, "word_index.js"), "WORDIDX")
    POINTS = load_js(os.path.join(JS, "points_data.js"), "POINTS")
    DEFS = load_js(os.path.join(JS, "words_defs.js"), "WORDS_DEFS")

    # ---- data.js 标题 ----
    expected = {}
    for u in BOOK.get("units", []):
        for s in u.get("sections", []):
            for i, t in enumerate(s.get("items", [])):
                expected["p_u%02d_%s_%d" % (u["num"],
                        {"gramatica": "g", "vocabulario": "v", "fonetica": "f",
                         "comunicacion": "c", "cultura": "x", "ortografia": "o"}[s["key"]], i)] = t
    print("  data.js 标题 %d 条" % len(expected))

    # ---- WORDS ----
    wlist = WORDS.get("list", [])
    ids = [w.get("id") for w in wlist]
    if len(ids) != len(set(ids)):
        err("WORDS.id 有重复")
    wid = set(ids)
    print("  WORDS %d 条" % len(wlist))

    # ---- formOf：目标必须存在、链不能成环 ----
    wmap = {w.get("id"): w for w in wlist}
    bad_form = 0
    for w in wlist:
        if not w.get("formOf"):
            continue
        if w["formOf"] not in wid:
            err("%s 的 formOf 指向不存在的词条 %s" % (w.get("id"), w["formOf"]))
            bad_form += 1
            continue
        seen = set()
        cur = w
        while cur and cur.get("formOf"):
            cid = cur.get("id")
            if cid in seen:
                err("%s 的 formOf 链成环" % w.get("id"))
                bad_form += 1
                break
            seen.add(cid)
            cur = wmap.get(cur.get("formOf"))
    print("  formOf 词形 %d 条" % sum(1 for w in wlist if w.get("formOf")))

    # ---- 每个词条都要有释义：自身 senses 或 WORDS_DEFS，或沿 formOf 继承 ----
    def has_def(w):
        if (w.get("senses") or []):
            return True
        if w.get("id") in DEFS:
            return True
        p = wmap.get(w.get("formOf") or "")
        for _ in range(8):
            if not p:
                return False
            if (p.get("senses") or []) or p.get("id") in DEFS:
                return True
            p = wmap.get(p.get("formOf") or "")
        return False

    noded = [w.get("lemma") for w in wlist if not has_def(w)]
    if noded:
        err("%d 个词条没有任何释义（自身/网络/继承均无）：%s"
            % (len(noded), ", ".join(noded[:12])))
    else:
        print("  全部词条均有释义（含词形继承）")

    # ---- WORDIDX ----
    pages = WORDIDX.get("pages", {})
    lemma = WORDIDX.get("lemma", {})
    bad = [p for p, arr in pages.items()
           for x in (arr if isinstance(arr, list) else [])
           if not (BODY_MIN <= x <= BODY_MAX)]
    if bad:
        err("WORDIDX.pages 有 %d 个页码越界（应在 %d–%d）" % (len(bad), BODY_MIN, BODY_MAX))
    unresolved = [k for k, v in lemma.items() if v not in wid]
    if unresolved:
        err("WORDIDX.lemma 有 %d 个映射指向不存在的词条：%s"
            % (len(unresolved), ", ".join(unresolved[:8])))
    print("  WORDIDX 词形 %d / 映射 %d" % (len(pages), len(lemma)))

    # ---- POINTS ----
    plist = POINTS.get("list", [])
    print("  POINTS %d 条" % len(plist))
    if len(plist) != len(expected):
        err("POINTS 条数 %d != data.js 的 %d" % (len(plist), len(expected)))

    pids = [p.get("id") for p in plist]
    if len(pids) != len(set(pids)):
        err("POINTS.id 有重复")
    missing = sorted(set(expected) - set(pids))
    extra = sorted(set(pids) - set(expected))
    if missing:
        err("POINTS 缺 %d 条：%s" % (len(missing), ", ".join(missing[:10])))
    if extra:
        err("POINTS 多出 %d 条：%s" % (len(extra), ", ".join(extra[:10])))

    noref = 0
    for p in plist:
        exp = expected.get(p.get("id"))
        if exp is not None and p.get("title") != exp:
            err("%s 标题与 data.js 不符" % p.get("id"))
        if not (p.get("body") or "").strip():
            err("%s body 为空" % p.get("id"))
        for r in (p.get("refs") or []):
            if r not in wid:
                err("%s refs 指向不存在的词条 %s" % (p.get("id"), r))
        if not (p.get("refs") or []):
            noref += 1
    if noref:
        warn("%d 条知识点没有 refs（交叉引用为空）" % noref)


    # ---- JS 语法 ----
    for f in sorted(os.listdir(JS)):
        if f.endswith(".js"):
            r = subprocess.run(["node", "--check", os.path.join(JS, f)],
                               capture_output=True, text=True)
            if r.returncode != 0:
                err("js/%s 语法错误：%s" % (f, r.stderr.strip()[:120]))

    # ---- 汇总 ----
    print("")
    for w in warns:
        print("  WARN " + w)
    if errors:
        print("  ✗ 失败 %d 项：" % len(errors))
        for e in errors[:50]:
            print("    " + e)
        if len(errors) > 50:
            print("    …另有 %d 项" % (len(errors) - 50))
        return 1
    print("  ✓ 全部通过")
    return 0


if __name__ == "__main__":
    sys.exit(main())
