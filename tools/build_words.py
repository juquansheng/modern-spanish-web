#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
build_words.py —— 生成 js/words.js 与 js/word_index.js

输入
  js/text_ocr.js              305 页 OCR（window.TEXTDATA = {...}）
  tools/pos_fix.tsv           词性乱码映射（raw -> clean）
  tools/word_exceptions.tsv   人工修复表（断词 / 并义 / 剔噪）

输出
  js/words.js                 window.WORDS     词典主体（可手改）
  js/word_index.js            window.WORDIDX   形态倒排（纯生成勿手改）
  tools/_report_words.md      构建报告（已 gitignore）

硬约束
  1. GLOSARIO 的「编号」字段 = 课号 1–16，**绝不是页码**
  2. 页码一律由全书词形索引反查，绝不硬编码 ±15
  3. 图片文件名 p###.webp 按 PDF 序号，不等于显示的 P 值
"""

import json
import os
import re
import sys
import unicodedata
from collections import defaultdict, OrderedDict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
JS = os.path.join(ROOT, "js")
TOOLS = os.path.join(ROOT, "tools")

GLOSARIO_PDF = range(294, 305)      # PDF 294–304
BODY_PDF = range(16, 294)           # PDF 16–293，唯一合法的页码来源
MAX_UNIT = 16                       # GLOSARIO 编号字段的合法上界（课号）

CJK = re.compile(r"[一-鿿㐀-䶿]")
LATIN = re.compile(r"[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]")
TOKEN_RE = re.compile(r"[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+(?:'[A-Za-z]+)?")


# ───────────────────────── 基础工具 ─────────────────────────

def fold(s):
    """去重音 + 小写 + 非字母数字转下划线。**仅用于重音不敏感检索，绝不用作 id**。"""
    s = unicodedata.normalize("NFD", str(s))
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    s = s.lower()
    s = re.sub(r"[^a-z0-9]+", "_", s).strip("_")
    return s or "x"


def word_id(lemma):
    """词条 id：小写 + **保留重音** + 非字母数字转下划线。
    ⚠️ 必须保留重音，否则 el/él、tu/tú、de/dé 会撞成同一条 id。"""
    s = re.sub(r"[^a-z0-9áéíóúüñ]+", "_", str(lemma).lower()).strip("_")
    return "w_" + (s or "x")


# 重音形近但**语义完全不同**的词根：合并时绝不能互相吞并。
# 其余形近（OCR 丢重音：dia/día、fonetica/fonética）按同词合并。
ACCENT_DISTINCT = {
    "el", "de", "si", "que", "como", "cuando", "donde", "cual",
    "esta", "estas", "este", "mi", "se", "mas", "tu", "te",
}

# 指示词词形：这些拼写永远是指示词，绝不能当作 estar 的变位去还原
# （está/estás 才是变位；esta/estas/esto/estos 是指示词，见 AGENTS.md §5 不变量）。
DEMO_FORMS = {"esta", "estas", "este", "esto", "estos"}

# 裸拼写即独立词、绝不再还原成别的词（está/dé/sé 等带重音拼写不在内，照常还原）。
AMBIGUOUS_FORMS = ACCENT_DISTINCT | DEMO_FORMS


def is_verbish(pos, se=False):
    """只有动词（或词性未知的 -ar/-er/-ir 词形）才做变位生成/还原。
    否则 'mar'（m.）会被当 -ar 动词造出 ma/mas/man，'regular'（adj.）会被造位。"""
    if se:
        return True
    if not pos:
        return True
    return any(k in pos for k in ("tr.", "intr.", "prnl.", "v."))


def load_textdata():
    src = open(os.path.join(JS, "text_ocr.js"), encoding="utf-8").read()
    m = re.match(r"^\s*window\.TEXTDATA\s*=\s*([\s\S]*?);?\s*$", src)
    if not m:
        sys.exit("FATAL: js/text_ocr.js 结构不符（找不到 window.TEXTDATA）")
    return json.loads(m.group(1))["pages"]


def load_tsv(path, mincols=2):
    """读 TSV，跳过 # 注释与空行。"""
    out = []
    if not os.path.exists(path):
        return out
    for ln in open(path, encoding="utf-8"):
        ln = ln.rstrip("\n")
        if not ln.strip() or ln.lstrip().startswith("#"):
            continue
        parts = ln.split("\t")
        if len(parts) >= mincols:
            out.append(parts)
    return out


def dump_js(path, name, obj):
    """生成 window.XXX = {...}; 结构为可 diff 的稳定排序。"""
    # sort_keys=True：词形候选由 set 生成，插入顺序随进程哈希变化；键排序后
    # 连续两次 build 产物逐字节一致（§12 要求可重复执行）。
    body = json.dumps(obj, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        f.write("/* 由 tools/build_words.py 生成，勿手改。改释义请改这里后重跑构建。 */\n")
        f.write("window.%s = %s;\n" % (name, body))
    return os.path.getsize(path)


# ───────────────────────── GLOSARIO 解析 ─────────────────────────

POS_ROOTS = {
    "m": "m.", "f": "f.", "n": "n.", "tr": "tr.", "intr": "intr.",
    "prnl": "prnl.", "refl": "prnl.", "adj": "adj.", "adv": "adv.",
    "conj": "conj.", "prep": "prep.", "pron": "pron.", "interj": "interj.",
    "inf": "inf.", "loc": "loc.", "p": "p.", "pp": "p.p.", "cop": "v. cop.",
    "imp": "v. imp.", "s": "s.", "tv": "tr.", "iv": "intr.", "fl": "f.",
    "fi": "f.", "couj": "conj.", "adc": "adv.", "acle": "adv.",
    "adu": "adv.", "ad": "adj.", "y": None,
    "inteu": "interj.", "interi": "interj.", "interj": "interj.",
    "prn": "pron.", "prona": "pron.", "masc": "m.", "fem": "f.",
}

POS_RE = re.compile(
    r"^(?:(loc)\.?\s*)?"
    r"([a-zA-Z]{1,4})\.?"
    r"(?:\s*[:/.,;-]\s*(?:[a-zA-Z]{1,4}\.?))*$"
)


def clean_pos(raw):
    """三层：精确映射 -> 启发式 -> None。绝不静默猜测。"""
    raw = (raw or "").strip()
    if not raw:
        return None, ""
    key = raw.lower()
    key = re.sub(r"\.{2,}", ".", key).strip()
    # 1) 精确映射表
    for row in load_tsv(os.path.join(TOOLS, "pos_fix.tsv"), 3):
        if row[0].strip().lower() == key or row[0].strip() == raw:
            return row[1].strip(), raw
    # 2) 启发式：拆出标准词性根
    toks = re.split(r"[:/.,;\s-]+", key)
    roots = []
    for t in toks:
        if not t:
            continue
        # 同时试原形与去重音形（adÜ. -> adu -> adv.）
        r = POS_ROOTS.get(t) or POS_ROOTS.get(fold(t))
        if r:
            if r not in roots:
                roots.append(r)
    if roots:
        return " + ".join(roots), raw
    # 3) 整体再试一次
    r = POS_ROOTS.get(key.rstrip("."))
    if r:
        return r, raw
    return None, raw


def split_head_pos(seg):
    """把 'a la derecha loc.adc.' 拆成 ('a la derecha', 'loc.adc.')。"""
    seg = seg.strip()
    if not seg:
        return "", ""
    # 从尾部向前找 POS 段（含重音字母：adÜ. / inteÚ. 这类 OCR 乱码）
    m = re.search(
        r"[\s]+((?:loc\.)?[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]{1,5}\.?"
        r"(?:\s*[:/.,;-]\s*[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]{1,5}\.?)*)\s*$", seg)
    if m:
        head = seg[: m.start()].strip()
        tail = m.group(1).strip()
        # 保护：head 不能悬空（'acabar de +' 这类构造不能剥）
        if head and not head.endswith(("+", "-", "/")) and LATIN.search(head):
            return head, tail
    return seg, ""


def classify_seg(seg):
    """返回 [(kind, text), ...]。混合段（词 + 中文释义粘连）会拆开。"""
    s = seg.strip()
    if not s:
        return [("empty", s)]
    cm = CJK.search(s)
    if cm and LATIN.search(s):
        # 'computadora (Amer.) 电脑（拉美）' -> 词 + 释义
        left, right = s[: cm.start()].strip(), s[cm.start():].strip()
        out = []
        if left:
            out.append(("word", left))
        if right:
            out.append(("zh", right))
        return out or [("empty", s)]
    if not LATIN.search(s):
        return [("zh", s)] if CJK.search(s) else [("other", s)]
    if re.fullmatch(r"\d{1,3}", s):
        return [("num", s)]
    return [("word", s)]


def parse_glosario(pages):
    """返回 (entries, stats)。entries 是 dict 列表，含断词修复后的结果。"""
    raw_lines = []
    for p in GLOSARIO_PDF:
        rows = sorted(pages.get(str(p), []), key=lambda x: x[0])
        for y, t in rows:
            t = str(t).strip()
            if t:
                raw_lines.append((p, y, t))

    entries = []          # 已闭合的三元组
    pending = None        # 当前未闭合
    prev_orphan = None    # 上一行遗留的空释义条目（跨行断词）
    stats = defaultdict(int)

    for p, y, line in raw_lines:
        # 页眉 / 页脚 / 字母卡片噪音
        if not LATIN.search(line) and not CJK.search(line):
            continue
        if re.fullmatch(r"\d{3}", line.strip()):      # 279–289 页脚
            stats["页脚"] += 1
            continue
        if "GLOSARIO" in line or "学生用书" in line or "总词汇表" in line:
            stats["页眉"] += 1
            continue
        if re.fullmatch(r"[A-Z]", line.strip()):       # 独立字母行
            stats["字母卡"] += 1
            continue

        segs = [item for s in line.split("\t") for item in classify_seg(s)]

        # R5：tab 段数异常时按 zh/word/num 顺序重新配对（不在这里切，交给下面的状态机）
        for kind, text in segs:
            if kind == "empty":
                continue
            if kind == "num":
                n = int(text)
                if pending is not None:
                    if 1 <= n <= MAX_UNIT:
                        pending["unit"] = n
                    else:
                        pending["unit"] = 0
                        stats["编号越界"] += 1
                    entries.append(pending)
                    pending = None
                    prev_orphan = None
                else:
                    stats["孤立编号"] += 1
                continue

            if kind == "zh":
                if pending is not None and not pending["zh"]:
                    pending["zh"] = text
                elif pending is not None:
                    # 已有释义却又来一段中文 -> 前一条其实是残缺，本段是续行
                    pending["zh"] = (pending["zh"] + text).strip()
                    stats["释义拼接"] += 1
                elif prev_orphan is not None:
                    # R1/R4：上一行遗留的空释义条目，本行开头的中文是它的续行
                    prev_orphan["zh"] = (prev_orphan["zh"] + text).strip()
                    stats["跨行断词修复"] += 1
                    pending = prev_orphan
                    entries.remove(prev_orphan)
                    prev_orphan = None
                else:
                    stats["孤立释义"] += 1
                continue

            if kind == "word":
                head, tail = split_head_pos(text)
                if pending is not None and not pending["zh"]:
                    # R4 变体：上一条还没拿到释义就又出现词头 -> 上一条是残缺单栏
                    entries.append(pending)
                    stats["残缺单栏"] += 1
                    prev_orphan = None
                elif pending is not None:
                    entries.append(pending)
                pending = {
                    "raw": text, "lemma_raw": head, "pos_raw": tail,
                    "zh": "", "unit": 0,
                }
                prev_orphan = pending if not pending["zh"] else None

    if pending is not None:
        entries.append(pending)
        stats["尾部未闭合"] += 1

    return entries, stats


# ───────────────────────── 词形归一 ─────────────────────────

def norm_entry(e):
    """词条归一：阴阳性变体、(se) 动词、短语、POS 清洗、id 生成。"""
    lemma_raw = (e["lemma_raw"] or "").strip()
    lemma_raw = re.sub(r"\s{2,}", " ", lemma_raw)
    # 尾部 POS 渣：'enseñanza J:' / 'escoba J)' / 'época J.'' / 'escribir [r.'
    lemma_raw = re.sub(r"[\s\[\])}:;,'\"*.]+$", "", lemma_raw).strip()
    lemma_raw = re.sub(r"^[\[\](){}:;,'\"*.]+", "", lemma_raw).strip()
    # 中间还夹着非字母（'escribir [r'）-> 在第一个非字母处截断
    # 但放行 '+' —— 'acabar de + inf.' / 'al + inf.' 是语法构式记号，不是垃圾
    if re.search(r"[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ\s+]", lemma_raw):
        lemma_raw = re.split(r"[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ\s+]", lemma_raw)[0].strip()
        lemma_raw = re.sub(r"\s{2,}", " ", lemma_raw).rstrip()
    # 尾部孤立的 1–2 字母 POS 残渣（'enseñanza J' / 'escoba J' / 'época J'）
    # 真实短语的末词都 >=3 字母（'a la derecha' / 'a ver'），不会被误伤
    lemma_raw = re.sub(r"\s+[A-ZÁÉÍÓÚÜÑ]{1,2}\.?$", "", lemma_raw).strip()
    # 尾部小写 POS 残渣（'casa f' / 'botella f' / 'ah interj' / 'ella pron'）
    # 含 '+' 的语法构式（'acabar de + inf.'）不动，inf. 在那里是构式记号
    pos_tail = ""
    if "+" not in lemma_raw:
        m2 = re.search(r"\s+(m|f|n|tr|intr|prnl|adj|adv|conj|prep|pron|interj|pp|loc|s|inf)\.?$",
                       lemma_raw, re.I)
        if m2:
            pos_tail = m2.group(1)
            lemma_raw = lemma_raw[:m2.start()].strip()
    display = lemma_raw

    # 垃圾过滤：字母卡片、OCR 数字黏连（'10, la' / '10 mismo'）
    if not lemma_raw or re.match(r"^\d", lemma_raw) or re.fullmatch(r"[A-Za-z]", lemma_raw):
        return None
    if is_noise(lemma_raw) and " " not in lemma_raw:
        return None

    # 阴阳性变体：'amarillo, lla' / 'alumno, na' -> 逗号后是**阴性词的词尾**
    #   阴性 = 词干去掉末尾字母 + a   amarillo->amarilla  alumno->alumna  abuelo->abuela
    note = ""
    gm = re.match(r"^([^,]{3,}),\s*([a-záéíóúüñ]{1,4})\.?$", lemma_raw, re.I)
    if gm:
        stem = gm.group(1).strip()
        fem = (stem[:-1] + "a") if len(stem) > 1 else stem
        note = "f. " + fem
        lemma_raw = stem
        display = lemma_raw

    se = bool(re.search(r"\(se\)", lemma_raw, re.I))
    base = None
    if se:
        base = re.sub(r"\(se\)", "", lemma_raw, flags=re.I).strip()
        base = base.replace(" ", "")
        lemma = base + "se" if not base.endswith("se") else base
    else:
        lemma = lemma_raw

    phrase = (" " in lemma.strip()) and not se
    lemma = lemma.strip()
    if not lemma:
        return None

    pos, pos_raw = clean_pos(e["pos_raw"] or pos_tail)
    return {
        "id": word_id(lemma),
        "lemma": lemma,
        "display": display,
        "pos": pos,
        "posRaw": pos_raw,
        "phrase": phrase,
        "se": se,
        "base": base,
        "src": "glosario",
        "senses": [],
        "note": note,
        "zh_raw": (e["zh"] or "").strip(),
        "unit": e["unit"] if 1 <= e["unit"] <= MAX_UNIT else 0,
    }


# ───────────────────────── 噪音过滤 ─────────────────────────

# OCR 碎片 / 词性渣，直接不收
NOISE_FORMS = {
    "aclc", "acle", "adc", "adu", "couj", "fl", "fi", "ir", "tv", "iv",
    "ji", "j", "loc", "prnl", "adj", "adv", "conj", "prep", "pron",
    "inteu", "interj", "cop", "imp", "pp", "m", "f", "n", "s", "tr",
    "intr", "inf", "pl", "sing", "amer", "esp", "lat", "eeuu",
    # OCR 粘连串：空格/制表符丢失把多个词粘成一个
    # ⚠️ hispanohablante / latinoamericana / comportamientos 是真词，不能收进来
    "almismotiempoloc", "debuenasaprimerasloc", "detodosmodosloc",
    "devezencuandoloc", "porningunmotivoloc", "porelmomentoloc",
    "funcioncomunicativa", "imperativonegativo", "palabrasadicionales",
    "perifrasisverbal", "estabien", "enella", "esla",
    "deladjetivo", "delindicativo", "desustantivo",
}


def is_noise(form):
    """判断一个词形是否 OCR 噪音。"""
    f = (form or "").strip()
    if not f:
        return True
    # 西语功能词白名单：y（和）不含常规元音，a/e/o/u 等单字母虚词、常见叹词
    if f in {"y", "a", "e", "o", "u", "ah", "oh", "eh", "ay", "uy", "ha", "he", "hi"}:
        return False
    if f in NOISE_FORMS:
        return True
    # 整句粘连（OCR 把空格丢了）：西语单词极少超过 22 字母
    if len(f) > 22:
        return True
    # 夹带非字母（POS 渣 'enseñanza J:' / 'escoba J)' / 'época J.'）
    if re.search(r"[^A-Za-zÁÉÍÓÚÜÑáéíóúüñ]", f):
        return True
    # 纯辅音串 / 无元音（'aclc'、'bcdfg'）
    if not re.search(r"[aeiouáéíóúü]", f, re.I):
        return True
    # 单字母（保留 a/e/o/y/u 这些虚词）
    if len(f) == 1:
        return f not in {"a", "e", "o", "y", "u"}
    return False


# ───────────────────────── 全书词形索引 ─────────────────────────

def build_form_index(pages):
    """form(保留重音,小写) -> sorted [pdf]，仅正文 PDF 16–293。"""
    acc = defaultdict(set)
    for p in BODY_PDF:
        for _, t in pages.get(str(p), []):
            for w in TOKEN_RE.findall(str(t)):
                acc[w.lower()].add(p)
    return {k: sorted(v) for k, v in acc.items()}


# ───────────────────────── 词形还原（实证 + 规则生成求交） ─────────────────────────

IRREG = {
    "ser": ["soy", "eres", "es", "somos", "sois", "son", "era", "fui", "sido", "siendo"],
    "estar": ["estoy", "estás", "está", "estamos", "estáis", "están", "estuve", "estado"],
    "tener": ["tengo", "tienes", "tiene", "tenemos", "tenéis", "tienen", "tuve", "tenido"],
    "ir": ["voy", "vas", "va", "vamos", "vais", "van", "fui", "iba", "ido", "yendo"],
    "haber": ["he", "has", "ha", "hemos", "habéis", "han", "hay", "había", "hecho"],
    "hacer": ["hago", "haces", "hace", "hacemos", "hacéis", "hacen", "hice", "hecho"],
    "decir": ["digo", "dices", "dice", "decimos", "decís", "dicen", "dije", "dicho"],
    "poder": ["puedo", "puedes", "puede", "podemos", "podéis", "pueden", "pude", "podido"],
    "poner": ["pongo", "pones", "pone", "ponemos", "ponéis", "ponen", "puse", "puesto"],
    "saber": ["sé", "sabes", "sabe", "sabemos", "sabéis", "saben", "supe", "sabido"],
    "salir": ["salgo", "sales", "sale", "salimos", "salís", "salen", "salido"],
    "traer": ["traigo", "traes", "trae", "traemos", "traéis", "traen", "traje", "traído", "traído"],
    "venir": ["vengo", "vienes", "viene", "venimos", "venís", "vienen", "vine", "venido"],
    "ver": ["veo", "ves", "ve", "vemos", "veis", "ven", "vi", "visto", "veía"],
    "dar": ["doy", "das", "da", "damos", "dais", "dan", "di", "dado"],
    "oír": ["oigo", "oyes", "oye", "oímos", "oís", "oyen", "oí", "oído"],
    "querer": ["quiero", "quieres", "quiere", "queremos", "queréis", "quieren", "quise", "querido"],
    "pedir": ["pido", "pides", "pide", "pedimos", "pedís", "piden", "pedido"],
    "dormir": ["duermo", "duermes", "duerme", "dormimos", "dormís", "duermen", "dormido"],
    "empezar": ["empiezo", "empiezas", "empieza", "empezamos", "empezáis", "empiezan", "empezado"],
    "cerrar": ["cierro", "cierras", "cierra", "cerramos", "cerráis", "cierran", "cerrado"],
    "volver": ["vuelvo", "vuelves", "vuelve", "volvemos", "volvéis", "vuelven", "vuelto"],
    "encontrar": ["encuentro", "encuentras", "encuentra", "encontramos", "encontráis", "encuentran", "encontrado"],
    "contar": ["cuento", "cuentas", "cuenta", "contamos", "contáis", "cuentan", "contado"],
    "mostrar": ["muestro", "muestras", "muestra", "mostramos", "mostráis", "muestran", "mostrado"],
    "conocer": ["conozco", "conoces", "conoce", "conocemos", "conocéis", "conocen", "conocido"],
    "agradecer": ["agradezco", "agradeces", "agradece", "agradecemos", "agradecéis", "agradecen", "agradecido"],
    "incluir": ["incluyo", "incluyes", "incluye", "incluimos", "incluís", "incluyen", "incluido"],
    "sonreír": ["sonrío", "sonríes", "sonríe", "sonreímos", "sonreís", "sonríen", "sonreído"],
    "leer": ["leo", "lees", "lee", "leemos", "leéis", "leen", "leí", "leído"],
    "creer": ["creo", "crees", "cree", "creemos", "creéis", "creen", "creí", "creído"],
}

PRES_AR = ["o", "as", "a", "amos", "áis", "an"]
PRES_ER = ["o", "es", "e", "emos", "éis", "en"]
PRES_IR = ["o", "es", "e", "imos", "ís", "en"]


def gen_forms(lemma, pos, phrase, se):
    """生成候选词形，随后只保留语料中实证的。"""
    if phrase:
        return []
    out = set()
    lm = lemma.lower()
    if se and lm.endswith("se"):
        lm2 = lm[:-2]
    else:
        lm2 = lm

    irregular = lm in IRREG or lm2 in IRREG
    if lm in IRREG:
        out.update(IRREG[lm])
    if lm2 in IRREG:
        out.update(IRREG[lm2])
        if se:
            out.update(x + "se" for x in IRREG[lm2])

    # 规则变位（仅不定式）
    for suf, pres in (("ar", PRES_AR), ("er", PRES_ER), ("ir", PRES_IR)):
        if lm2.endswith(suf):
            stem = lm2[: -len(suf)]
            # 不规则动词的现在时已由 IRREG 完整给出，不能再按词尾规则套：
            # estar 会被套出 esta/esto/estas，抢走指示词的词形映射。
            if not irregular:
                out.update(stem + e for e in pres)
            out.add(stem + ("ando" if suf == "ar" else ("iendo" if suf == "er" else "iendo")))
            out.add(stem + ("ado" if suf == "ar" else "ido"))
            if se:
                out.update(x + "se" for x in list(out) if not x.endswith("se"))
            break

    # 名词/形容词复数（保守：只加 s / es）
    if pos and ("m." in pos or "f." in pos or "adj" in pos or "n." in pos):
        out.add(lm + "s")
        if lm.endswith(("s", "x")):
            pass
        elif lm.endswith(("z", "c")):
            out.add(lm[:-1] + "ces")
        elif lm.endswith("ón"):
            out.add(lm[:-2] + "ones")
        else:
            out.add(lm + "es")

    out.discard(lemma)
    return sorted(out)


# ───────────────────────── 词形反查（全变位 + 依附代词） ─────────────────────────
# 目的：index-only 词条若确认是某个原形的变位/复数，标 formOf=原形 id。
# 查询侧据此跳转原词；详情页据此列全词形；释义由原形继承，不再逐条补。
# 生成候选必须与全书词形索引求交，绝不做无实证的词干硬切。

PRET = {
    "ar": ["é", "aste", "ó", "amos", "asteis", "aron"],
    "er": ["í", "iste", "ió", "imos", "isteis", "ieron"],
    "ir": ["í", "iste", "ió", "imos", "isteis", "ieron"],
}
IMPF = {
    "ar": ["aba", "abas", "aba", "ábamos", "abais", "aban"],
    "er": ["ía", "ías", "ía", "íamos", "íais", "ían"],
    "ir": ["ía", "ías", "ía", "íamos", "íais", "ían"],
}
SUBJ = {
    "ar": ["e", "es", "e", "emos", "éis", "en"],
    "er": ["a", "as", "a", "amos", "áis", "an"],
    "ir": ["a", "as", "a", "amos", "áis", "an"],
}
FUT = ["é", "ás", "á", "emos", "éis", "án"]
COND = ["ía", "ías", "ía", "íamos", "íais", "ían"]
IMP = {"ar": ["a", "ad"], "er": ["e", "ed"], "ir": ["e", "id"]}

# 强变化词干：(现在时 1sg 词干, 虚拟式词干, 强过去时词干)
STRONG = {
    "tener": ("teng", "teng", "tuv"), "poner": ("pong", "pong", "pus"),
    "venir": ("veng", "veng", "vin"), "hacer": ("hag", "hag", "hic"),
    "decir": ("dig", "dig", "dij"), "salir": ("salg", "salg", None),
    "traer": ("traig", "traig", "traj"), "oír": ("oig", "oig", None),
    "conocer": ("conozc", "conozc", None), "ofrecer": ("ofrezc", "ofrezc", None),
    "parecer": ("parezc", "parez", None), "poder": ("pued", "pued", "pud"),
    "querer": ("quier", "quier", "quis"), "saber": ("sé", "sep", "sup"),
    "estar": (None, "est", "estuv"), "haber": (None, "hay", "hub"),
    "dar": (None, "d", None), "ver": (None, "ve", None),
    "ser": (None, "se", "fu"), "ir": (None, "vay", "fu"),
}
IRR_PART = {
    "hacer": "hecho", "decir": "dicho", "ver": "visto", "poner": "puesto",
    "volver": "vuelto", "abrir": "abierto", "escribir": "escrito",
    "romper": "roto", "morir": "muerto", "traer": "traído", "leer": "leído",
    "creer": "creído", "oír": "oído", "ir": "ido", "ser": "sido",
    "estar": "estado", "tener": "tenido",
}
IRR_GER = {
    "decir": "diciendo", "venir": "viniendo", "poder": "pudiendo",
    "dormir": "durmiendo", "morir": "muriendo", "creer": "creyendo",
    "leer": "leyendo", "oír": "oyendo", "traer": "trayendo", "ir": "yendo",
    "caer": "cayendo", "servir": "sirviendo",
}
FUT_STEM = {
    "poder": "podr", "tener": "tendr", "venir": "vendr", "salir": "saldr",
    "poner": "pondr", "haber": "habr", "querer": "querr", "saber": "sabr",
    "caber": "cabr", "decir": "dir", "hacer": "har", "valer": "valdr",
}
SHORT_IMP = {
    "decir": "di", "venir": "ven", "tener": "ten", "poner": "pon",
    "salir": "sal", "hacer": "haz", "ir": "ve", "ser": "sé",
    "dar": "da", "ver": "ve",
}
IR_SPECIAL = {
    "iré", "irás", "irá", "iremos", "iréis", "irán",
    "vaya", "vayas", "vayamos", "vayáis", "vayan",
    "iba", "ibas", "íbamos", "ibais", "iban",
}
SPECIAL_PRET = {
    "ser": ["fui", "fuiste", "fue", "fuimos", "fuisteis", "fueron",
            "fuera", "fueras", "fuéramos", "fuerais", "fueran",
            "fuese", "fueses", "fuésemos", "fueseis", "fuesen"],
    "ir": ["fui", "fuiste", "fue", "fuimos", "fuisteis", "fueron",
           "fuera", "fueras", "fuéramos", "fuerais", "fueran",
           "fuese", "fueses", "fuésemos", "fueseis", "fuesen"],
    "ver": ["vi", "viste", "vio", "vimos", "visteis", "vieron",
            "viera", "vieras", "viéramos", "vierais", "vieran",
            "viese", "vieses", "viésemos", "vieseis", "viesen"],
    "dar": ["di", "diste", "dio", "dimos", "disteis", "dieron",
            "diera", "dieras", "diéramos", "dierais", "dieran",
            "diese", "dieses", "diésemos", "dieseis", "diesen"],
}
SPECIAL_IMPF = {
    "ser": ["era", "eras", "éramos", "erais", "eran"],
    "ir": ["iba", "ibas", "íbamos", "ibais", "iban"],
    "ver": ["veía", "veías", "veíamos", "veíais", "veían"],
}


def _rreplace(s, old, new):
    return new.join(s.rsplit(old, 1))


def _stem_vars(stem, kind):
    """词干变体：e→ie / o→ue / u→ue；-ir 另加 e→i；再套正字法变体。"""
    base = {stem}
    for v, ch in (("e", "ie"), ("o", "ue"), ("u", "ue")):
        for s0 in list(base):
            if v in s0:
                base.add(_rreplace(s0, v, ch))
    if kind == "ir":
        for s0 in list(base):
            if "e" in s0:
                base.add(_rreplace(s0, "e", "i"))
    out = set()
    for s0 in base:
        out.add(s0)
        if s0.endswith("c"):
            out.add(s0[:-1] + "qu")
        if s0.endswith("g"):
            out.add(s0 + "u")
            out.add(s0[:-1] + "j")
        if s0.endswith("gu"):
            out.add(s0[:-2] + "g")
        if s0.endswith("qu"):
            out.add(s0[:-2] + "c")
        if s0.endswith("z"):
            out.add(s0[:-1] + "c")
    return out


def conjugate(base):
    """返回 base 的全部候选变位（未与语料求交）。"""
    out = set(IRREG.get(base, []))
    if base == "ir":
        out |= IR_SPECIAL
        return out
    kind = fold(base)[-2:]
    if kind not in ("ar", "er", "ir"):
        return out
    stem = base[:-2]
    if not stem:
        return out
    irr = STRONG.get(base)
    # 复合词：suponer / mantener / contener / convenir / deshacer / redecir…
    if not irr and len(base) > 4:
        for root, v in STRONG.items():
            if len(root) >= 4 and base.endswith(root):
                pre = base[:-len(root)]
                irr = tuple(pre + x if x else None for x in v)
                break
    pres = {"ar": PRES_AR, "er": PRES_ER, "ir": PRES_IR}[kind]
    if irr and irr[0]:
        out.add(irr[0] + "o")
    if kind == "er" and stem.endswith("c"):
        out.add(stem[:-1] + "zco")
        out.add(stem[:-1] + "zca")
    # 不规则动词的现在时只取 IRREG 表，不得再套词尾规则（AGENTS.md §5 不变量）：
    # 否则 estar 会生成 esta/esto/estas，抢走指示词映射。
    if base not in IRREG:
        for sv in _stem_vars(stem, kind):
            for e in pres:
                out.add(sv + e)
    subj_stem = irr[1] if irr and irr[1] else None
    for sv in ([subj_stem] if subj_stem else _stem_vars(stem, kind)):
        for e in SUBJ[kind]:
            out.add(sv + e)
    if base == "oír":
        out.update(["oí", "oíste", "oyó", "oímos", "oísteis", "oyeron"])
    if base in SPECIAL_PRET:
        out.update(SPECIAL_PRET[base])
    elif irr and irr[2]:
        st = irr[2]
        for e in ["e", "iste", "o", "imos", "isteis", "ieron"]:
            out.add(st + e)
            if st.endswith("c") and e == "o":
                out.add(st[:-1] + "zo")
        for e in ["ra", "ras", "ramos", "rais", "ran",
                  "se", "ses", "semos", "seis", "sen"]:
            out.add(st + e)
    else:
        for sv in _stem_vars(stem, kind):
            for e in PRET[kind]:
                out.add(sv + e)
    if base in SPECIAL_IMPF:
        out.update(SPECIAL_IMPF[base])
    else:
        for sv in _stem_vars(stem, kind):
            for e in IMPF[kind]:
                out.add(sv + e)
    fs = FUT_STEM.get(base, base)
    for e in FUT + COND:
        out.add(fs + e)
    if base in IRR_GER:
        out.add(IRR_GER[base])
    if base.endswith("uir"):
        out.add(stem + "yendo")
    for sv in _stem_vars(stem, kind):
        out.add(sv + ("ando" if kind == "ar" else "iendo"))
    part = IRR_PART.get(base)
    if part:
        out.update({part, part[:-1] + "a", part + "s", part[:-1] + "as"})
    else:
        for sv in _stem_vars(stem, kind):
            for e in (("ado", "ada", "ados", "adas") if kind == "ar"
                      else ("ido", "ida", "idos", "idas")):
                out.add(sv + e)
    for sv in _stem_vars(stem, kind):
        for e in IMP[kind]:
            out.add(sv + e)
    if base in SHORT_IMP:
        out.add(SHORT_IMP[base])
    out.discard(base)
    return out


CLITICS = [
    "selo", "sela", "selos", "selas", "melo", "mela", "melos", "melas",
    "telo", "tela", "telos", "telas", "noslo", "nosla", "oslo", "osla",
    "nolo", "nola", "se", "me", "te", "nos", "os", "lo", "la", "le",
    "les", "los", "las",
]


def strip_clitics(form):
    """去掉最多两层依附代词（decírmelo -> decir）。"""
    out, cur = {form}, {form}
    for _ in range(2):
        nxt = set()
        for c in cur:
            for x in CLITICS:
                if c.endswith(x) and len(c) - len(x) >= 2:
                    nxt.add(c[:-len(x)])
        out |= nxt
        cur = nxt
        if not nxt:
            break
    out.discard(form)
    return out


def _noun_candidates(f):
    c = []
    # 阴阳性变体：alumna->alumno、amarilla->amarillo（原表只处理复数/指小，缺这层）
    if f.endswith("a") and len(f) > 3:
        c.append(f[:-1] + "o")
    if f.endswith("o") and len(f) > 3:
        c.append(f[:-1] + "a")
    if f.endswith("ces"):
        c.append(f[:-3] + "z")
    if f.endswith("ones"):
        c.append(f[:-4] + "ón")
    if f.endswith("es"):
        c.append(f[:-2])
    if f.endswith("s"):
        c.append(f[:-1])
    if f.endswith("mente"):
        c += [f[:-5], f[:-5] + "o", f[:-5] + "a"]
    if f.endswith(("ito", "ita", "itos", "itas")):
        st = f[:-3] if f.endswith(("ito", "ita")) else f[:-4]
        c += [st, st + "o", st + "a"]
    if f.endswith(("illo", "illa", "illos", "illas")):
        st = f[:-4] if f.endswith(("illo", "illa")) else f[:-5]
        c += [st, st + "o", st + "a"]
    out = set()
    for x in c:
        out.add(x)
        if x.endswith("o"):
            out.add(x[:-1] + "a")
        if x.endswith("a"):
            out.add(x[:-1] + "o")
        out.add(x + "o")
        out.add(x + "a")
    return sorted(out, key=lambda x: (-len(x), x))


def build_resolver(words, def_ids):
    """返回 resolve(form) -> 原形词条 | None。原形必须带释义（或已有网络释义）。"""
    lemma_map = defaultdict(list)
    for w in words:
        lemma_map[fold(w["lemma"])].append(w)
        if w.get("base"):
            lemma_map[fold(w["base"])].append(w)

    def rank(w):
        return (0 if w["src"] == "glosario" else 1,
                0 if (w["senses"] or w["id"] in def_ids) else 1,
                0 if w.get("formOf") else 1,
                -len(w["lemma"]))

    for k in lemma_map:
        lemma_map[k] = sorted({w["id"]: w for w in lemma_map[k]}.values(), key=rank)

    verb_idx = defaultdict(list)
    for w in words:
        if w.get("formOf"):
            continue
        lm = w["lemma"]
        b = lm[:-2] if (lm.endswith("se") and len(lm) > 3) else lm
        if (len(b) >= 2 and fold(b)[-2:] in ("ar", "er", "ir")
                and is_verbish(w.get("pos"), w.get("se"))):
            verb_idx[fold(b)].append(w)
            for f in conjugate(b):
                verb_idx[fold(f)].append(w)
    for k in verb_idx:
        verb_idx[k] = sorted({w["id"]: w for w in verb_idx[k]}.values(), key=rank)

    def is_def(w):
        return bool(w["senses"]) or w["src"] == "glosario" or w["id"] in def_ids

    def raw(f):
        # 指示词/虚词的裸拼写是独立词，绝不还原（está/estás 才是 estar 变位）
        if f.lower() in AMBIGUOUS_FORMS:
            return None
        fk = fold(f)
        self_id = None
        for w in lemma_map.get(fk, []):
            if w["lemma"].lower() == f.lower():
                self_id = w["id"]
                continue
            if fk not in ACCENT_DISTINCT:
                return w
        # 词形本身也要查变位表（原先只查剥离依附代词后的形式，裸词形漏查）
        for r in sorted(strip_clitics(f) | {f}, key=lambda x: (-len(x), x)):
            hits = [w for w in verb_idx.get(fold(r), []) if w["id"] != self_id]
            if hits:
                return hits[0]
        for c in _noun_candidates(f):
            hits = [w for w in lemma_map.get(fold(c), []) if w["id"] != self_id]
            if hits:
                return hits[0]
        return None

    def resolve(f):
        p = raw(f)
        if not p or p["lemma"].lower() == f.lower():
            return None
        seen = set()
        for _ in range(4):
            if p["id"] in seen:
                return None
            seen.add(p["id"])
            if is_def(p):
                return p
            nxt = raw(p["lemma"])
            if not nxt or nxt["lemma"].lower() == p["lemma"].lower():
                return None
            p = nxt
        return None

    return resolve


def load_defs():
    """读取 js/words_defs.js 的完整内容（id -> {senses,...}）。"""
    path = os.path.join(JS, "words_defs.js")
    if not os.path.exists(path):
        return {}
    src = open(path, encoding="utf-8").read()
    m = re.search(r"window\.WORDS_DEFS\s*=\s*([\s\S]*?);?\s*$", src)
    if not m:
        return {}
    try:
        return json.loads(m.group(1))
    except Exception:
        return {}


# 「X 的变位形式 / 的复数」这类网络释义，本身说明它只是个词形，查询应落回原形。
FORMOF_LIKE = re.compile(
    r"的\s*(复数|单数|阴性|阳性|变位形式|变格形式|变位/变格形式|"
    r"过去分词|现在分词|副动词|比较级|最高级|指小形式|指大形式)")


def has_diacritic(s):
    return any(c in "áéíóúüñÁÉÍÓÚÜÑ" for c in str(s))


def apply_exceptions(words, exc, stats):
    """对**全部词条**（含 index-only）应用人工修复表。drop 在此统一生效。"""
    kept = []
    for w in words:
        rule = exc.get(w["lemma"]) or exc.get(w["display"])
        if not rule:
            kept.append(w)
            continue
        act, val = rule["act"], rule["val"]
        if act == "drop":
            stats["人工删除"] += 1
            continue
        if act == "pos":
            w["pos"] = val or None
        elif act == "zh":
            unit = w["senses"][0]["unit"] if w["senses"] else w.get("unit", 0)
            w["senses"] = [{"zh": val, "unit": unit}]
        elif act == "note":
            w["note"] = val
        kept.append(w)
    return kept


# ───────────────────────── 主流程 ─────────────────────────

def main():
    print("读取 js/text_ocr.js ...")
    pages = load_textdata()
    if len(pages) != 305:
        print("WARN: 页数 %d != 305" % len(pages))

    print("解析 GLOSARIO (PDF %d–%d) ..." % (GLOSARIO_PDF.start, GLOSARIO_PDF.stop - 1))
    raw_entries, stats = parse_glosario(pages)
    print("  原始条目 %d 条，统计 %s" % (len(raw_entries), dict(stats)))

    print("归一化词条 ...")
    normed = []
    for e in raw_entries:
        n = norm_entry(e)
        if n:
            normed.append(n)
    print("  归一后 %d 条" % len(normed))

    # 人工修复表
    exc = {}
    for row in load_tsv(os.path.join(TOOLS, "word_exceptions.tsv"), 3):
        exc[row[0].strip()] = {"act": row[1].strip(), "val": row[2].strip()}
    if exc:
        print("  应用人工修复表 %d 条" % len(exc))

    # 按 fold(lemma) 归并多义项
    merged = OrderedDict()
    for n in normed:
        k = fold(n["lemma"])
        # 重音形近但语义不同的词（el/él、tu/tú…）各自独立，不进同一合并组
        if k in ACCENT_DISTINCT:
            k = n["id"]
        if k in merged:
            m = merged[k]
            if n["zh_raw"] and n["zh_raw"] not in [s["zh"] for s in m["senses"]]:
                m["senses"].append({"zh": n["zh_raw"], "unit": n["unit"]})
            stats["多义项归并"] += 1
        else:
            n["senses"] = [{"zh": n["zh_raw"], "unit": n["unit"]}] if n["zh_raw"] else []
            merged[k] = n

    words = []
    for k, m in merged.items():
        m.pop("zh_raw", None)
        words.append(m)
    # 人工修复统一放到最后（见 apply_exceptions），确保 drop 也覆盖 index-only。

    print("建立全书词形索引 (PDF %d–%d) ..." % (BODY_PDF.start, BODY_PDF.stop - 1))
    form_index = build_form_index(pages)
    print("  词形 %d 个" % len(form_index))

    # 索引独有 + >=2 页 -> 追加进词库（只出现 1 页的 hapax 含 OCR 噪音，不收）
    # 判重两层：
    #   ① 小写精确 —— 消大小写变体（Alemania/alemania）
    #   ② 折叠命中且**不属于重音特异词** —— 消 OCR 丢重音（dia/día、fonetica/fonética）
    #      但保留 el/él、de/dé、tu/tú 的区分
    # ③ 同一 fold 有多个拼写时，**优先保留带重音/ñ 的正字**（día 优先于 dia），
    #    其余拼写作为别名写进 WORDIDX.lemma，查询 dia 仍落到 día。
    seen_lower = {w["lemma"].lower() for w in words}
    seen_fold = {fold(w["lemma"]) for w in words if fold(w["lemma"]) not in ACCENT_DISTINCT}
    groups = defaultdict(list)
    for f, pgs in form_index.items():
        if len(pgs) < 2 or f in seen_lower:
            continue
        if is_noise(f):
            stats["噪音剔除"] += 1
            continue
        k = fold(f)
        if k in seen_fold:
            continue
        groups["~" + f if k in ACCENT_DISTINCT else k].append(f)
    variant_aliases = {}
    added = 0
    for k, forms in sorted(groups.items()):
        rep = max(forms, key=lambda f: (has_diacritic(f), len(form_index[f]), f))
        words.append({
            "id": word_id(rep), "lemma": rep, "display": rep,
            "pos": None, "posRaw": "", "phrase": False, "se": False,
            "base": None, "src": "index-only", "senses": [], "note": "",
        })
        seen_lower.add(rep)
        if not k.startswith("~"):
            seen_fold.add(k)
            for f in forms:
                if f != rep:
                    variant_aliases[f] = word_id(rep)
        added += 1
    print("  追加 index-only 词条 %d 条（>=2 页，剔噪 %d 条，合并重音拼写 %d 组）"
          % (added, stats.get("噪音剔除", 0),
             len([1 for v in groups.values() if len(v) > 1])))

    # 人工修复统一作用于全部词条（含 index-only）
    print("应用人工修复表 %d 条 ..." % len(exc))
    words = apply_exceptions(words, exc, stats)

    # 重音合并时若代表词形被 drop，它的别名映射也要作废，否则 WORDIDX 会指向已删词条。
    live_ids = {w["id"] for w in words}
    variant_aliases = {a: i for a, i in variant_aliases.items() if i in live_ids}

    # 词形条目 -> 原形：只有确认能落到**有释义的原形**时才挂 formOf
    defs = load_defs()
    def_ids = set(defs)
    # 网络释义本身就是「X 的变位形式/复数」的词条，也按词形处理（查询跳原形）
    formlike = {
        i for i, rec in defs.items()
        if any(FORMOF_LIKE.search(s.get("zh") or "") for s in (rec.get("senses") or []))
    }
    resolve = build_resolver(words, def_ids)
    resolved = 0
    for w in words:
        if w["src"] != "index-only" or w.get("senses"):
            continue
        # 自己有真正的词典释义（不是「X 的变位形式」）就不挂原形，
        # 也避免性别/单复数启发式把两个独立词互相挂成环。
        if w["id"] in def_ids and w["id"] not in formlike:
            continue
        p = resolve(w["lemma"])
        if p and p["id"] != w["id"]:
            w["formOf"] = p["id"]
            resolved += 1
    print("  index-only 词形挂到原形 %d 条（原形有释义）" % resolved)

    # 防御性断环：启发式的阴阳性/单复数候选偶尔会造出 A→B→A。
    # 每个环里选出最像原形的一条（有释义 > 词更长 > 字典序），其余都指向它。
    byid = {w["id"]: w for w in words}

    def _is_base(w):
        return bool(w["senses"]) or w["src"] == "glosario" or w["id"] in def_ids

    broke = 0
    for w in words:
        if not w.get("formOf"):
            continue
        seen = []
        cur = w
        while cur.get("formOf") and cur["id"] not in [x["id"] for x in seen]:
            seen.append(cur)
            cur = byid.get(cur["formOf"])
        if cur.get("formOf"):  # 回到 seen 里某点，成环
            ring = seen[seen.index(cur):]
            base = max(ring, key=lambda z: (_is_base(z), len(z["lemma"]), z["lemma"]))
            for z in ring:
                if z["id"] == base["id"]:
                    z.pop("formOf", None)
                else:
                    z["formOf"] = base["id"]
            broke += 1
    if broke:
        print("  断开 formOf 环 %d 组" % broke)

    # 词形 -> 词条 id。只用**精确词形**匹配：
    # 生成形态后与语料求交（hablamos -> hablar），绝不做词干切割（tra- 会撞 trabajar）。
    # 也**不做重音折叠合并**：el/él、de/dé、tu/tú、té/te 是不同词。
    # 重音不敏感匹配交给查询侧折叠，只影响排序不合并词条。
    form2lemma = {}
    for w in words:
        id_ = w["id"]
        # 词形条目：它的拼写归原形，查询/词形表都从原形出发
        if w.get("formOf"):
            form2lemma[w["lemma"]] = w["formOf"]
            continue
        # 词条自身（及 (se) 的裸词干）一定指向自己
        for f in (w["lemma"], w.get("base") or ""):
            if f and f in form_index:
                form2lemma.setdefault(f, id_)
        # (se) 动词的裸词干即使语料里没单独出现也要可查（despedir -> despedirse）
        if w["se"] and w.get("base"):
            form2lemma.setdefault(w["base"], id_)
        # 代词式动词：词典形以 se 结尾且本身是动词 -> 裸形也可查
        if (not w["se"] and w["lemma"].endswith("se") and len(w["lemma"]) > 4
                and w.get("pos") and any(k in w["pos"] for k in ("tr.", "intr.", "prnl."))):
            form2lemma.setdefault(w["lemma"][:-2], id_)
        # 规则/不规则生成的候选形态，只收语料里真出现过的
        for f in gen_forms(w["lemma"], w.get("pos"), w["phrase"], w["se"]):
            if f in form_index:
                form2lemma.setdefault(f, id_)
        # 全变位 + 依附代词（只收语料里实证的）
        lm = w["lemma"]
        b = lm[:-2] if (lm.endswith("se") and len(lm) > 3) else lm
        if len(b) >= 2 and fold(b)[-2:] in ("ar", "er", "ir"):
            for f in conjugate(b):
                if f in form_index:
                    form2lemma.setdefault(f, id_)
    for alias, id_ in variant_aliases.items():
        form2lemma.setdefault(alias, id_)
    print("  词形→词条映射 %d 条" % len(form2lemma))

    words.sort(key=lambda w: fold(w["lemma"]))

    # 产出
    words_obj = {"version": 1, "list": words}
    idx_obj = {"version": 1, "pages": form_index, "lemma": form2lemma}

    sz_w = dump_js(os.path.join(JS, "words.js"), "WORDS", words_obj)
    sz_i = dump_js(os.path.join(JS, "word_index.js"), "WORDIDX", idx_obj)

    # 报告
    n_glos = sum(1 for w in words if w["src"] == "glosario")
    n_idx = sum(1 for w in words if w["src"] == "index-only")
    n_nopos = sum(1 for w in words if not w.get("pos"))
    n_form = sum(1 for w in words if w.get("formOf"))
    n_nogloss = sum(1 for w in words if not w["senses"])
    missing = [w for w in words
               if not w["senses"] and not w.get("formOf") and w["id"] not in def_ids]
    hapax = sum(1 for f, p in form_index.items() if len(p) == 1)
    rep = os.path.join(TOOLS, "_report_words.md")
    with open(rep, "w", encoding="utf-8", newline="\n") as f:
        f.write("# build_words.py 构建报告\n\n")
        f.write("| 项 | 数量 |\n|---|---|\n")
        f.write("| GLOSARIO 词条 | %d |\n" % n_glos)
        f.write("| index-only 词条 | %d |\n" % n_idx)
        f.write("| 词条合计 | %d |\n" % len(words))
        f.write("| 全书词形 | %d |\n" % len(form_index))
        f.write("| 其中 hapax(1 页) | %d |\n" % hapax)
        f.write("| 词形→词条映射 | %d |\n" % len(form2lemma))
        f.write("| 无词性 | %d |\n" % n_nopos)
        f.write("| 无释义（含继承原形的词形） | %d |\n" % n_nogloss)
        f.write("| 其中继承原形的词形 formOf | %d |\n" % n_form)
        f.write("| 真正缺释义（需 zh/drop） | %d |\n" % len(missing))
        f.write("\n## GLOSARIO 解析统计\n\n")
        for k, v in sorted(stats.items()):
            f.write("- %s：%d\n" % (k, v))
        f.write("\n## 无词性条目（前 40）\n\n")
        for w in [x for x in words if not x.get("pos")][:40]:
            f.write("- `%s` (src=%s)\n" % (w["lemma"], w["src"]))
        f.write("\n## 真正缺释义（前 300，补到 word_exceptions.tsv）\n\n")
        for w in missing[:300]:
            f.write("- `%s` (id=%s, src=%s)\n" % (w["lemma"], w["id"], w["src"]))

    print("\n完成")
    print("  js/words.js        %8.1f KB  词条 %d" % (sz_w / 1024, len(words)))
    print("  js/word_index.js   %8.1f KB  词形 %d / 映射 %d" % (sz_i / 1024, len(form_index), len(form2lemma)))
    print("  tools/_report_words.md")
    return 0


if __name__ == "__main__":
    sys.exit(main())
