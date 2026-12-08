#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
build_points.py —— 从 content/points/*.json 生成 js/points_data.js

输入
  content/points/u01.json … u16.json   AI 撰写的原创讲解（源文件，勿改产物）
  js/data.js                            标题对表（经 node 导出）
  js/words.js / js/word_index.js        词条与形态映射（用于交叉引用）
  tools/link_stoplist.txt               不做超链接的虚词

输出
  js/points_data.js        window.POINTS（生成，勿手改）
  tools/_report_points.md  构建报告（已 gitignore）

硬约束
  1. 每条 title 必须与 data.js 的 items[itemIndex] **逐字符相同**
  2. id 在源 JSON 写死后**冻结**，本脚本只校验不重写
  3. 正文必须原创 —— tools/check_lexicon.py 会做 8-gram 重合检测
"""

import html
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
CONTENT = os.path.join(ROOT, "content", "points")

TOKEN_RE = re.compile(r"[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]{2,}")


def fold(s):
    s = unicodedata.normalize("NFD", str(s))
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    return re.sub(r"[^a-z0-9]+", "", s.lower())


def load_js_global(path, name):
    """把 window.XXX = {...}; 读成 Python 对象（经 node 落地 JSON，保证与前端一致）。"""
    src = open(path, encoding="utf-8").read()
    m = re.search(r"window\.%s\s*=\s*([\s\S]*?);\s*$" % re.escape(name), src)
    if not m:
        sys.exit("FATAL: %s 里找不到 window.%s" % (path, name))
    return json.loads(m.group(1))


def load_expected_titles():
    """用 node 从 js/data.js 导出 202 条标题（保证与运行时完全一致）。"""
    code = (
        "global.window={};require('./js/data.js');"
        "const B=window.BOOK;const A={gramatica:'g',vocabulario:'v',fonetica:'f',"
        "comunicacion:'c',cultura:'x',ortografia:'o'};const out=[];"
        "B.units.forEach(u=>u.sections.forEach(s=>s.items.forEach((t,i)=>out.push({"
        "id:'p_u'+String(u.num).padStart(2,'0')+'_'+A[s.key]+'_'+i,"
        "unit:u.num,sec:s.key,itemIndex:i,title:t}))));"
        "console.log(JSON.stringify(out))"
    )
    r = subprocess.run(["node", "-e", code], cwd=ROOT,
                       capture_output=True, text=True, encoding="utf-8")
    if r.returncode != 0:
        sys.exit("FATAL: 无法从 js/data.js 导出标题\n" + r.stderr)
    return json.loads(r.stdout.strip())


# ───────────────────────── Markdown-lite -> HTML ─────────────────────────

MD_BOLD = re.compile(r"\*\*(.+?)\*\*")
MD_ITAL = re.compile(r"(?<!\*)\*([^*]+?)\*(?!\*)")
MD_DEL = re.compile(r"~~(.+?)~~")
MD_CODE = re.compile(r"`([^`]+?)`")


def md_inline(s):
    """行内标记。**输入必须已经过 html.escape**，标记符本身不含 HTML 特殊字符。"""
    s = MD_CODE.sub(r"<code>\1</code>", s)
    s = MD_BOLD.sub(r"<strong>\1</strong>", s)
    s = MD_DEL.sub(r"<del>\1</del>", s)
    s = MD_ITAL.sub(r"<em>\1</em>", s)
    return s


def md_blocks(lines):
    """段落 / ## 小标题 / - 列表 -> HTML。"""
    out = []
    buf = []

    def flush():
        if buf:
            out.append("<p>" + md_inline(" ".join(buf)) + "</p>")
            buf.clear()

    for raw in lines:
        line = str(raw).strip()
        if not line:
            flush()
            continue
        if line.startswith("## "):
            flush()
            out.append("<h3>" + md_inline(html.escape(line[3:].strip())) + "</h3>")
            continue
        if line.startswith("- "):
            flush()
            out.append("<li>" + md_inline(html.escape(line[2:].strip())) + "</li>")
            continue
        buf.append(html.escape(line))
    flush()

    # 合并连续 <li>
    merged = []
    run = []
    for blk in out:
        if blk.startswith("<li>"):
            run.append(blk)
        else:
            if run:
                merged.append("<ul>" + "".join(run) + "</ul>")
                run = []
            merged.append(blk)
    if run:
        merged.append("<ul>" + "".join(run) + "</ul>")
    return "".join(merged)


# ───────────────────────── 西语词抽取与链接注入 ─────────────────────────

def load_stoplist():
    out = set()
    p = os.path.join(TOOLS, "link_stoplist.txt")
    if os.path.exists(p):
        for ln in open(p, encoding="utf-8"):
            ln = ln.strip()
            if not ln or ln.startswith("#"):
                continue
            out.add(fold(ln))
    return out


def build_word_lookup():
    """form -> wordId，以及 fold(form) -> [form]（重音不敏感）。"""
    w = load_js_global(os.path.join(JS, "words.js"), "WORDS")
    idx = load_js_global(os.path.join(JS, "word_index.js"), "WORDIDX")
    form2id = dict(idx.get("lemma", {}))
    # WORDS 里的词条自身也保证可解析
    for e in w["list"]:
        form2id.setdefault(e["lemma"], e["id"])
    return form2id, w["list"]


def inject_links(html_text, form2id, stop):
    """把 HTML 文本节点里的西语 token 包成 <span class="wl" data-w="id">。"""
    parts = re.split(r"(<[^>]+>)", html_text)
    for i, seg in enumerate(parts):
        if seg.startswith("<"):
            continue

        def repl(m):
            tok = m.group(0)
            if fold(tok) in stop:
                return tok
            wid = form2id.get(tok) or form2id.get(tok.lower())
            if not wid:
                return tok
            return '<span class="wl" data-w="%s">%s</span>' % (wid, tok)

        parts[i] = TOKEN_RE.sub(repl, seg)
    return "".join(parts)


# ───────────────────────── 主流程 ─────────────────────────

def main():
    expected = {t["id"]: t for t in load_expected_titles()}
    print("js/data.js 标题 %d 条" % len(expected))

    form2id, wordlist = build_word_lookup()
    stop = load_stoplist()
    print("词表 %d 条 / 可链接词形 %d / 虚词屏蔽 %d"
          % (len(wordlist), len(form2id), len(stop)))

    if not os.path.isdir(CONTENT):
        sys.exit("FATAL: 找不到目录 " + CONTENT)

    files = sorted(f for f in os.listdir(CONTENT) if re.fullmatch(r"u\d{2}\.json", f))
    print("源文件 %d 个：%s" % (len(files), " ".join(files)))

    items = []
    errors = []
    stats = defaultdict(int)

    for fn in files:
        data = json.load(open(os.path.join(CONTENT, fn), encoding="utf-8"))
        for it in data.get("items", []):
            pid = it.get("id", "")
            if pid not in expected:
                errors.append("%s: id 不在 data.js 清单里" % pid)
                continue
            exp = expected[pid]
            if it.get("title") != exp["title"]:
                errors.append("%s: title 不一致\n    源: %r\n    期望: %r"
                              % (pid, it.get("title"), exp["title"]))
                continue
            if it.get("sec") != exp["sec"] or it.get("itemIndex") != exp["itemIndex"]:
                errors.append("%s: sec/itemIndex 与 data.js 不符" % pid)
                continue

            body_md = it.get("bodyMd") or []
            if len(body_md) < 3:
                errors.append("%s: bodyMd 只有 %d 段，至少 3 段" % (pid, len(body_md)))
                continue

            body_html = md_blocks(body_md)
            examples = it.get("examples") or []
            if not examples:
                errors.append("%s: 缺 examples" % pid)
                continue

            # 例句也做词链接
            ex_html = []
            for ex in examples:
                es = html.escape(str(ex.get("es", "")))
                zh = html.escape(str(ex.get("zh", "")))
                ex_html.append({"es": inject_links(es, form2id, stop), "zh": zh})

            # 抽取西语词做 refs（不手填，避免漏改）
            corpus = " ".join([str(it.get("titleEs", "")), " ".join(map(str, body_md)),
                               " ".join(str(e.get("es", "")) for e in examples)])
            refs = []
            for tok in TOKEN_RE.findall(corpus):
                wid = form2id.get(tok) or form2id.get(tok.lower())
                if wid and wid not in refs:
                    refs.append(wid)
            stats["refs"] += len(refs)

            items.append({
                "id": pid,
                "unit": exp["unit"],
                "sec": exp["sec"],
                "itemIndex": exp["itemIndex"],
                "title": exp["title"],
                "titleEs": str(it.get("titleEs", "")),
                "kind": str(it.get("kind", "grammar")),
                "body": inject_links(body_html, form2id, stop),
                "examples": ex_html,
                "pitfalls": [str(x) for x in (it.get("pitfalls") or []) if str(x).strip()],
                "refs": refs,
            })
            stats["ok"] += 1

    missing = [k for k in expected if k not in {i["id"] for i in items}]
    if missing:
        errors.append("缺 %d 条未写：%s" % (len(missing), ", ".join(sorted(missing)[:12])))

    if errors:
        print("\n✗ 校验未通过（%d 项）：" % len(errors))
        for e in errors[:40]:
            print("  - " + e)
        if len(errors) > 40:
            print("  …另有 %d 项" % (len(errors) - 40))
        print("\n产物未生成。请先修正 content/points/ 下的源文件。")
        return 1

    items.sort(key=lambda x: (x["unit"], x["itemIndex"]))
    out = {"version": 1, "list": items}
    body = json.dumps(out, ensure_ascii=False, separators=(",", ":"))
    path = os.path.join(JS, "points_data.js")
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write("/* 由 tools/build_points.py 从 content/points/*.json 生成，勿手改。\n")
        f.write(" * 改内容请改源 JSON 后重跑构建。正文为原创，勿复述教材原文。 */\n")
        f.write("window.POINTS = %s;\n" % body)
    sz = os.path.getsize(path)

    # 报告
    rep = os.path.join(TOOLS, "_report_points.md")
    with open(rep, "w", encoding="utf-8", newline="\n") as f:
        f.write("# build_points.py 构建报告\n\n")
        f.write("| 项 | 数量 |\n|---|---|\n")
        f.write("| 知识点 | %d |\n" % len(items))
        f.write("| 平均 refs | %.1f |\n" % (stats["refs"] / max(1, len(items))))
        f.write("| 产物体积 | %.1f KB |\n" % (sz / 1024))
        f.write("\n## 按课分布\n\n")
        byu = defaultdict(int)
        for i in items:
            byu[i["unit"]] += 1
        for u in sorted(byu):
            f.write("- 第 %d 课：%d 条\n" % (u, byu[u]))
        f.write("\n## 按板块\n\n")
        bys = defaultdict(int)
        for i in items:
            bys[i["sec"]] += 1
        for k in sorted(bys):
            f.write("- %s：%d 条\n" % (k, bys[k]))
        f.write("\n## refs 数最少的 10 条\n\n")
        for i in sorted(items, key=lambda x: len(x["refs"]))[:10]:
            f.write("- `%s` %s → refs %d\n" % (i["id"], i["title"], len(i["refs"])))

    print("\n✓ 通过")
    print("  知识点 %d 条 / 平均 refs %.1f / js/points_data.js %.1f KB"
          % (len(items), stats["refs"] / max(1, len(items)), sz / 1024))
    return 0


if __name__ == "__main__":
    sys.exit(main())
