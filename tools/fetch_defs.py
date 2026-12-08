#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
fetch_defs.py —— 只给「没有释义」的词条补中文释义

数据源：zh.wiktionary.org 的 MediaWiki action=query（批量取 wikitext）
- 每个请求最多 50 个词条，不做逐词请求
- 只取页面正文（prop=revisions），不取分类/链出/搜索等无关接口
- 已查过的词写入 tools/_defs_cache.json，重跑不会重复请求
- 默认 2 秒一次请求；遇到 429 按 Retry-After 退避，不硬刷

产出：
  content/defs.json      源数据（可提交）
  js/words_defs.js       window.WORDS_DEFS（由 lex_core.js 合并到词典）
  tools/_defs_cache.json 请求缓存（gitignore）

用法：
  python tools/fetch_defs.py                 # 补全所有无释义词条
  python tools/fetch_defs.py --limit 20      # 只试前 20 个
  python tools/fetch_defs.py --force         # 忽略缓存重新查
"""

import argparse
import html
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
JS = os.path.join(ROOT, "js")
CONTENT = os.path.join(ROOT, "content")
TOOLS = os.path.join(ROOT, "tools")
CACHE = os.path.join(TOOLS, "_defs_cache.json")
OUT_JSON = os.path.join(CONTENT, "defs.json")
OUT_JS = os.path.join(JS, "words_defs.js")

API = "https://zh.wiktionary.org/w/api.php"
UA = "modern-spanish-web/0.1 (offline study tool; local only)"

BATCH = 50
DELAY = 2.0

# 中文维基词典的西班牙语小节（标题可带 [[链接]]、尾部容许「（西）」这类注记）
LANG_HEAD = re.compile(r"(?m)^==\s*\[?\[?(?:西班牙語|西班牙语|\{\{langue\|es\}\})\]?\]?[^=\n]*==\s*$")
NEXT_L2 = re.compile(r"(?m)^==[^=].*==\s*$")
HEAD3 = re.compile(r"(?m)^===\s*(.+?)\s*===\s*$")

# 定义行：# 或 ## 开头；排除 #: 注释与 #* 引例
DEF_LINE = re.compile(r"^#{1,2}(?![:*])\s*(.+)$")
# 旧式裸定义行：词性缩写开头，如「m.  修道院院长，神父」
BARE_DEF = re.compile(r"^([a-z]{1,8}\.)\s+(\S.*)$", re.I)
CJK = re.compile(r"[一-鿿]")
# 词性标题模板：{{-n-}} / {{-v-}} / {{-adj-}} 等（zh.wiktionary 常见）
POS_TPL = re.compile(r"\{\{-([a-z]+)-\}\}", re.I)
# 纯括号注释行（用法说明，不是释义）
FULLPAREN = re.compile(r"^[（(].*[)）]$")
POS_TPL_MAP = {
    "n": "n.", "v": "v.", "adj": "adj.", "adv": "adv.", "prep": "prep.",
    "conj": "conj.", "pron": "pron.", "interj": "interj.", "num": "num.",
    "art": "art.", "phrase": "expr.", "expr": "expr.", "abbr": "abbr.",
    "part": "part.", "suffix": "suf.", "prefix": "pref.",
}
# 非词性小节（这些段落里的中文说明不算释义）
NOT_POS_HEAD = re.compile(
    r"(词源|詞源|字源|发音|發音|音韻|音韵|变位|變位|参考|參考|延伸|外部|附录|附錄|"
    r"参见|參見|同义|同義|反义|反義|相关|相關|用法|注释|註釋|来源|來源|演变|演變|"
    r"其他写法|其他寫法|拼写|拼寫|出处|出處)", re.I)
# 裸释义行的排除：分类/模板/链接/表格等 wiki 噪音行
BARE_NOISE = re.compile(r"^(\{\{|\[\[(?:Category|category|分類|分类)|\[(?!\[)|<|----|\||!|;|:|\}\})")

# 「X 的复数」这类词形释义：X 本身有中文释义时可并入
FORMOF_RE = re.compile(
    r"^(.+?)\s*的\s*(复数|单数|阴性单数|阴性复数|阳性单数|阳性复数|阴性形|阳性形|"
    r"形容词变格形式|动词变位形式|过去分词形式|现在分词形式|副动词形式|"
    r"比较级|最高级|指小形式|指大形式|变位/变格形式|变位形式)$")

# 旧式词性缩写 -> 输出词性
POS_ABBR = {
    "m.": "n.", "f.": "n.", "mf.": "n.", "n.": "n.",
    "tr.": "v.", "intr.": "v.", "prnl.": "v.", "v.": "v.",
    "adj.": "adj.", "adv.": "adv.", "prep.": "prep.",
    "conj.": "conj.", "pron.": "pron.", "interj.": "interj.",
    "art.": "art.", "num.": "num.", "expr.": "expr.",
}

POS_MAP = {
    "名詞": "n.", "名词": "n.", "動詞": "v.", "动词": "v.",
    "形容詞": "adj.", "形容词": "adj.", "副詞": "adv.", "副词": "adv.",
    "代詞": "pron.", "代词": "pron.", "介詞": "prep.", "介词": "prep.",
    "前置詞": "prep.", "连词": "conj.", "連詞": "conj.",
    "感嘆詞": "interj.", "感叹词": "interj.", "嘆詞": "interj.", "叹词": "interj.",
    "數詞": "num.", "数词": "num.", "冠詞": "art.", "冠词": "art.",
    "短語": "expr.", "短语": "expr.", "片語": "expr.", "片语": "expr.",
    "助詞": "part.", "助词": "part.", "縮寫": "abbr.", "缩写": "abbr.",
}


def load_words():
    src = open(os.path.join(JS, "words.js"), encoding="utf-8").read()
    m = re.search(r"window\.WORDS\s*=\s*([\s\S]*?);\s*$", src)
    if not m:
        sys.exit("FATAL: js/words.js 里找不到 window.WORDS")
    return json.loads(m.group(1))["list"]


def load_cache():
    if os.path.exists(CACHE):
        try:
            return json.load(open(CACHE, encoding="utf-8"))
        except Exception:
            pass
    return {"version": 1, "entries": {}}


def save_cache(cache):
    os.makedirs(TOOLS, exist_ok=True)
    tmp = CACHE + ".tmp"
    with open(tmp, "w", encoding="utf-8", newline="\n") as f:
        json.dump(cache, f, ensure_ascii=False, indent=1)
    os.replace(tmp, CACHE)


def request_batch(titles):
    """一次请求最多 50 个词条的 wikitext。返回 query 对象。"""
    params = {
        "action": "query",
        "prop": "revisions",
        "rvprop": "content",
        "rvslots": "main",
        "titles": "|".join(titles),
        "redirects": "1",
        "format": "json",
        "formatversion": "2",
    }
    body = urllib.parse.urlencode(params).encode("utf-8")
    attempt = 0
    while True:
        attempt += 1
        req = urllib.request.Request(API, data=body, headers={
            "User-Agent": UA,
            "Accept": "application/json",
            "Content-Type": "application/x-www-form-urlencoded",
        })
        try:
            with urllib.request.urlopen(req, timeout=40) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code == 429 and attempt <= 3:
                wait = 30
                try:
                    wait = max(10, int(e.headers.get("Retry-After", "30")))
                except Exception:
                    pass
                print("  ! 429 Too Many Requests，等待 %d 秒后重试" % wait)
                time.sleep(min(wait, 180))
                continue
            raise
        except (urllib.error.URLError, TimeoutError) as e:
            if attempt <= 2:
                print("  ! 网络错误 %s，5 秒后重试" % e)
                time.sleep(5)
                continue
            raise


def es_section(wikitext):
    """拼出全部西语 L2 小节（有的词条把西语拆成多段，只取一段会漏释义）。"""
    text = wikitext or ""
    parts = []
    for m in LANG_HEAD.finditer(text):
        start = m.end()
        nxt = NEXT_L2.search(text, start)
        parts.append(text[start:nxt.start()] if nxt else text[start:])
    return "\n".join(parts)


def strip_templates(s):
    """去掉 {{...}}（支持嵌套），并在去掉前处理常见变位/词形模板。"""
    s = re.sub(r"\{\{es-verb form of\|([^}|]+)(?:[^}]*)\}\}", r"\1 的变位形式", s, flags=re.I)
    s = re.sub(r"\{\{inflection of\|[^|]*\|([^}|]+)(?:[^}]*)\}\}", r"\1 的变位形式", s, flags=re.I)
    # {{plural of|es|mochila}} / {{adj form of|es|agradecido||m|p}} / {{feminine singular of|es|x}} 等
    formof_label = {
        "plural of": "复数", "singular of": "单数",
        "feminine of": "阴性形", "masculine of": "阳性形",
        "feminine singular of": "阴性单数", "feminine plural of": "阴性复数",
        "masculine singular of": "阳性单数", "masculine plural of": "阳性复数",
        "adj form of": "形容词变格形式", "adjective form of": "形容词变格形式",
        "past participle of": "过去分词形式", "present participle of": "现在分词形式",
        "gerund of": "副动词形式", "verb form of": "动词变位形式",
        "comparative of": "比较级", "superlative of": "最高级",
    }
    def _formof(m):
        label = formof_label.get(m.group(1).lower())
        base = (m.group(2) or "").strip()
        return "%s 的%s" % (base, label) if label and base else s0(m)
    def s0(m):
        return ""   # 未知变位模板整块丢弃
    s = re.sub(r"\{\{((?:[a-z][a-z\- ]*)? ?(?:of))\|[^|]*\|([^|}]+)[^}]*\}\}", _formof, s, flags=re.I)
    while "{{" in s:
        i = s.find("{{")
        depth, j = 0, i
        while j < len(s):
            if s[j:j + 2] == "{{":
                depth += 1
                j += 2
            elif s[j:j + 2] == "}}":
                depth -= 1
                j += 2
                if depth == 0:
                    break
            else:
                j += 1
        s = s[:i] + s[j:]
    return s


def clean_def(s):
    s = re.sub(r"<ref[^>]*>[\s\S]*?</ref>", "", s)
    s = re.sub(r"<[^>]+>", "", s)
    s = strip_templates(s)
    s = re.sub(r"\[\[([^\]|]+)\|([^\]]+)\]\]", r"\2", s)
    s = re.sub(r"\[\[([^\]]+)\]\]", r"\1", s)
    s = re.sub(r"\[https?://[^\s\]]+\s+([^\]]+)\]", r"\1", s)
    s = re.sub(r"\[https?://[^\]]+\]", "", s)
    s = s.replace("'''", "").replace("''", "")
    s = html.unescape(s)
    s = re.sub(r"[*_`#>]+", "", s)
    s = re.sub(r"\s+", " ", s).strip(" ;,，。·-")
    return s[:180].strip()


def parse_page(wikitext):
    """返回 [(中文释义, 词性)]。词性跟着它所在的小标题/词性模板走。

    zh.wiktionary 的西语释义有三种写法，都要收：
      1. ===名詞=== 小节下的 # 列表项
      2. 旧式裸行：m.  修道院院长
      3. {{-n-}} 词性模板下的裸行（如「水」），无 # 无词性缩写
    词源/发音/变位等非词性小节里的中文说明不算释义。"""
    sec = es_section(wikitext)
    if not sec:
        return []
    pos = ""
    in_pos = True    # 词性小节上下文；词条开头常直接裸写释义（如「水」），先默认可收
    senses = []
    seen = set()
    for raw in sec.splitlines():
        line = raw.strip()
        if not line:
            continue
        hm = HEAD3.match(line)
        if hm:
            name = hm.group(1).strip()
            if NOT_POS_HEAD.search(name):
                in_pos = False
                continue
            hit = False
            for k, v in POS_MAP.items():
                if k in name:
                    pos = v
                    hit = True
                    break
            in_pos = hit
            continue
        pt = POS_TPL.search(line)
        if pt and pt.start() == 0:
            pos = POS_TPL_MAP.get(pt.group(1).lower()) or pos
            in_pos = True
            rest = line[pt.end():].strip()
            if not rest:
                continue
            line = rest   # {{-n-}} 与释义同行（少见但有）
        elif pt:
            continue      # 模板出现在行中间，整行不作释义
        hm2 = re.search(r"\{\{head\|es\|([^}]+)\}\}", line, re.I)
        if hm2:
            for k, v in POS_MAP.items():
                if k in hm2.group(1):
                    pos = v
                    break
            in_pos = True
            continue
        dm = DEF_LINE.match(line)
        line_pos = pos
        if dm:
            body = dm.group(1)
        else:
            bm = BARE_DEF.match(line)
            if bm:
                line_pos = POS_ABBR.get(bm.group(1).lower()) or pos
                body = bm.group(2)
            elif (in_pos and CJK.search(line) and not BARE_NOISE.match(line)
                    and not FULLPAREN.match(line)):
                body = line          # {{-n-}} 模板下的裸行释义
            else:
                continue
        text = clean_def(body)
        if not text or not CJK.search(text) or text in seen:
            continue
        seen.add(text)
        senses.append((text, line_pos))
        if len(senses) >= 5:
            break
    return senses


def resolve_titles(query):
    """把请求时的标题经 normalized/redirects 映射到最终页面标题（跟随多跳重定向）。"""
    mapping = {}
    for key in ("normalized", "redirects"):
        for item in query.get(key, []):
            mapping[item.get("from")] = item.get("to")
    # 打平多跳重定向：任一 from 都直接落到链尾
    out = {}
    for src in mapping:
        t = src
        seen = set()
        while mapping.get(t) and t not in seen:
            seen.add(t)
            t = mapping[t]
        out[src] = t
    return out


def main():
    ap = argparse.ArgumentParser(description="补全无释义词条（仅中文维基词典释义）")
    ap.add_argument("--limit", type=int, default=0, help="最多处理多少个待补词条（0=全部）")
    ap.add_argument("--batch", type=int, default=BATCH, help="每批请求词条数（上限 50）")
    ap.add_argument("--delay", type=float, default=DELAY, help="批次之间等待秒数")
    ap.add_argument("--force", action="store_true", help="忽略缓存重新请求")
    args = ap.parse_args()

    words = load_words()
    cache = load_cache()
    entries = cache.setdefault("entries", {})

    targets = [w for w in words if not (w.get("senses") or [])]
    pending = [w for w in targets if args.force or w["id"] not in entries]
    if args.limit:
        pending = pending[:args.limit]

    cached_hit = sum(1 for w in targets if w["id"] in entries)
    print("词条 %d 条；无释义 %d 条；本次待查 %d 条（缓存已有 %d 条）"
          % (len(words), len(targets), len(pending), cached_hit))
    if not pending:
        write_outputs(entries, words)
        print("没有需要请求的词条。")
        return 0

    batch_n = max(1, min(50, args.batch))
    total = (len(pending) + batch_n - 1) // batch_n
    for bi in range(total):
        chunk = pending[bi * batch_n:(bi + 1) * batch_n]
        titles = [w.get("lemma") or w.get("display") or w["id"] for w in chunk]
        print("[%d/%d] 请求 %d 词：%s%s" % (bi + 1, total, len(titles),
              ", ".join(titles[:6]), " …" if len(titles) > 6 else ""))
        try:
            data = request_batch(titles)
        except Exception as e:
            print("  ! 本批失败：%s（已保存缓存，可稍后重跑）" % e)
            save_cache(cache)
            write_outputs(entries, words)
            return 1

        query = (data.get("query") or {})
        pages = {p.get("title"): p for p in query.get("pages", [])}
        norm = resolve_titles(query)
        for w in chunk:
            title = w.get("lemma") or w.get("display") or w["id"]
            final = norm.get(title, title)
            page = pages.get(final)
            if page is None:
                for t, p in pages.items():
                    if t and t.casefold() == final.casefold():
                        page = p
                        break
            if not page or page.get("missing"):
                entries[w["id"]] = {"title": title, "senses": [], "pos": "", "missing": True}
                continue
            try:
                wt = page["revisions"][0]["slots"]["main"]["content"]
            except Exception:
                entries[w["id"]] = {"title": title, "senses": [], "pos": "", "missing": True}
                continue
            senses = parse_page(wt)
            pos = next((p for _, p in senses if p), "")
            entries[w["id"]] = {
                "title": page.get("title") or title,
                "senses": [{"zh": x, "pos": p} for x, p in senses],
                "pos": pos,
                "missing": not bool(senses),
            }

        save_cache(cache)
        write_outputs(entries, words)
        print("  缓存 %d 条，已有释义 %d 条"
              % (len(entries), sum(1 for r in entries.values() if r.get("senses"))))
        if bi + 1 < total and args.delay > 0:
            time.sleep(args.delay)

    write_outputs(entries, words)
    found = sum(1 for r in entries.values() if r.get("senses"))
    print("\n完成：缓存 %d 条，其中 %d 条拿到释义。" % (len(entries), found))
    return 0


def write_outputs(entries, words):
    """只输出当前词库里仍然无释义、且网络查到的词条，避免覆盖已有释义。"""
    ids_no_sense = {w["id"] for w in words if not (w.get("senses") or [])}
    # 原形 -> 首条中文释义（书后词汇表 + 已抓到的），用于补全「X 的复数」这类词形
    zh_of = {}
    for w in words:
        ss = w.get("senses") or []
        if ss and ss[0].get("zh"):
            zh_of.setdefault(w.get("lemma") or "", ss[0]["zh"])
    for wid, rec in entries.items():
        ss = rec.get("senses") or []
        if ss and ss[0].get("zh"):
            zh_of.setdefault(rec.get("title") or "", ss[0]["zh"])
    for wid, rec in entries.items():
        for s in rec.get("senses") or []:
            m = FORMOF_RE.match(s.get("zh") or "")
            if m:
                zh_of.setdefault(m.group(1).strip(), "")
    out = {}
    for wid, rec in entries.items():
        if wid not in ids_no_sense:
            continue
        senses = rec.get("senses") or []
        if not senses:
            continue
        merged = []
        for s in senses:
            zh = s.get("zh") or ""
            m = FORMOF_RE.match(zh)
            if m:
                base_zh = zh_of.get(m.group(1).strip()) or ""
                if base_zh and base_zh != zh:
                    zh = "%s（%s）" % (base_zh, zh)
            merged.append({"zh": zh, "pos": s.get("pos") or ""})
        out[wid] = {
            "senses": merged,
            "pos": rec.get("pos") or "",
            "source": "zh.wiktionary",
            "title": rec.get("title") or "",
        }

    os.makedirs(CONTENT, exist_ok=True)
    with open(OUT_JSON, "w", encoding="utf-8", newline="\n") as f:
        json.dump({
            "version": 1,
            "source": "zh.wiktionary.org",
            "words": out,
        }, f, ensure_ascii=False, indent=1)

    body = json.dumps(out, ensure_ascii=False, separators=(",", ":"))
    with open(OUT_JS, "w", encoding="utf-8", newline="\n") as f:
        f.write("/* 由 tools/fetch_defs.py 从 zh.wiktionary.org 抓取，勿手改。\n")
        f.write(" * 仅补写原本无释义的词条；来源 zh.wiktionary.org。 */\n")
        f.write("window.WORDS_DEFS = %s;\n" % body)
    print("  写出 content/defs.json 与 js/words_defs.js（%d 条释义）" % len(out))


if __name__ == "__main__":
    sys.exit(main())
