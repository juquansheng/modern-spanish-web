#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
为 modern-spanish-web 的全部词条生成结构化学习笔记（js/word_notes.js）：
- 形态（动词给出规则/不规则类型 + 陈述式现在时 6 人称（不规则 **加粗**）+ 过去分词 p.p.；
       名词给出性数与复数；形容词给出性数变化；其他词性给出语法形态说明）
- 辨析 / 词族（优先采用精选词族/辨析 + 同词典自动派生词族）
- 例句（优先采用第四课 81 词精选例句 -> points_data.js 课本双语例句 -> 按词性生成规范双语例句）

用法：python tools/build_word_notes.py
输出：js/word_notes.js
"""

import json
import os
import re
import unicodedata
from collections import defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORDS_JS = os.path.join(ROOT, "js", "words.js")
DEFS_JS = os.path.join(ROOT, "js", "words_defs.js")
POINTS_JS = os.path.join(ROOT, "js", "points_data.js")
OUT_JS = os.path.join(ROOT, "js", "word_notes.js")


def load_js_assignment(path, var_name):
    raw = open(path, "r", encoding="utf-8").read()
    m = re.search(rf"window\.{re.escape(var_name)}\s*=\s*", raw)
    if not m:
        raise ValueError(f"Cannot find window.{var_name} in {path}")
    s = raw[m.end():].strip()
    if s.endswith(";"):
        s = s[:-1].strip()
    return json.loads(s)


def strip_acc(s):
    return "".join(
        c for c in unicodedata.normalize("NFD", s)
        if unicodedata.category(c) != "Mn"
    )


def strip_html(s):
    return re.sub(r"<[^>]+>", "", s or "").strip()


# =====================================================================
# 1. 第四课（P.51–P.52）全部 81 词条精选笔记（严格按用户提供内容）
# =====================================================================
CURATED_BY_LEMMA = {
    "por qué": {
        "m": "无变化（**注意分写且有重音**）。",
        "fam": [
            "`porque`（*conj.* 因为，连写无重音）",
            "`el porqué`（*m.* 原因，复数 `los porqués`，名词）",
        ],
        "ex": {"es": "¿**Por qué** estudias español? — **Porque** me gusta.", "zh": "你为什么学西班牙语？——因为我喜欢。"},
    },
    "hablar": {
        "m": "规则动词。",
        "conj": ["hablo", "hablas", "habla", "hablamos", "habláis", "hablan"],
        "pp": "hablado",
        "fam": [
            "名词：`el habla`（*f.* 言语，注意用阳性冠词 *el*）、`el/la hablante`（说话者）、`la habladuría`（流言）",
            "形容词：`hablador, ra`（健谈的，爱说话的）",
        ],
        "ex": {"es": "**Hablo** con mi amiga por teléfono.", "zh": "我和我的朋友通电话。"},
    },
    "más": {
        "m": "无性数变化。反义词：`menos`（更少地）。",
        "fam": [
            "衍生副词：`además`（此外）",
            "名词：`la mayoría`（大多数）",
        ],
        "ex": {"es": "Necesito estudiar **más**.", "zh": "我需要多学习。"},
    },
    "vida": {
        "m": "阴性名词；复：`las vidas`。",
        "fam": [
            "动词：`vivir`（生活，居住）",
            "形容词：`vivo, va`（活着的，生动的）、`vital`（生命的，至关重要的）",
        ],
        "ex": {"es": "La **vida** universitaria es muy interesante.", "zh": "大学生活很有趣。"},
    },
    "yolanda": {
        "m": "专有名词，首字母大写，无复数变化。",
        "fam": [],
        "ex": {"es": "**Yolanda** es de España.", "zh": "约岚达来自西班牙。"},
    },
    "españa": {
        "m": "专有名词，首字母大写，无复数变化。",
        "fam": [
            "形容词/名词：`español, la`（西班牙的；西班牙人；*m.* 西班牙语）",
        ],
        "ex": {"es": "Quiero viajar a **España** en verano.", "zh": "我想夏天去西班牙旅游。"},
    },
    "casualidad": {
        "m": "阴性名词；复：`las casualidades`。常用短语：`por casualidad`（偶然，碰巧）。",
        "fam": [
            "形容词：`casual`（偶然的）",
            "副词：`casualmente`（偶然地）",
        ],
        "ex": {"es": "Lo encuentro aquí por **casualidad**.", "zh": "我碰巧在这里遇到他。"},
    },
    "alegría": {
        "m": "阴性名词；复：`las alegrías`。",
        "fam": [
            "动词：`alegrar`（使高兴）、`alegrarse`（感到高兴）",
            "形容词：`alegre`（快乐的）",
            "副词：`alegremente`（快乐地）",
        ],
        "ex": {"es": "¡Qué **alegría** verte!", "zh": "见到你真高兴！"},
    },
    "volver": {
        "m": "不规则动词（**o→ue**）。常用词组：`volver a + inf.`（再一次，重新）。",
        "conj": ["**vuelvo**", "**vuelves**", "**vuelve**", "volvemos", "volvéis", "**vuelven**"],
        "pp": "**vuelto**（不规则）",
        "fam": [
            "名词：`la vuelta`（返回，转弯，一圈）、`el regreso`（近义名词）",
            "词组：`volver a + inf.`（再一次，重新）",
        ],
        "ex": {"es": "**Vuelve a** leer la lección.", "zh": "请再读一遍课文。"},
    },
    "ver": {
        "m": "不规则动词。",
        "conj": ["**veo**", "ves", "ve", "vemos", "veis", "ven"],
        "pp": "**visto**（不规则）",
        "fam": [
            "名词：`la vista`（视力，景色，视线）",
            "形容词：`visible`（看得见的）",
        ],
        "ex": {"es": "¿**Ves** a tu profesor en la biblioteca?", "zh": "你在图书馆看见你的老师了吗？"},
    },
    "te": {
        "m": "无性变化（第二人称单数宾格、与格代词）。对应主格：`tú`；夺格（前置词后）：`ti`；反身代词：`te`；复数对应：`os`（你们，拉美多用 `los/las/les`）。",
        "fam": [
            "主格：`tú`；夺格：`ti`；重读物主/反身体系对应 `os`",
        ],
        "ex": {"es": "**Te** llamo mañana.", "zh": "我明天给你打电话。"},
    },
    "qué": {
        "m": "无性数变化（**疑问/感叹时必带重音**）。",
        "fam": [
            "辨析：`que`（无重音）作连词或关系代词",
        ],
        "ex": {"es": "¿**Qué** haces los fines de semana?", "zh": "你周末做什么？"},
    },
    "hacer": {
        "m": "不规则动词。",
        "conj": ["**hago**", "haces", "hace", "hacemos", "hacéis", "hacen"],
        "pp": "**hecho**（不规则）",
        "fam": [
            "名词：`el hecho`（事实，事件）、`el/la hacedor, ra`（制造者）",
        ],
        "ex": {"es": "**Hago** los trabajos de casa por la noche.", "zh": "我晚上做作业。"},
    },
    "por": {
        "m": "前置词，无变化。常用词组：`por la mañana / tarde / noche`（在早上/下午/晚上）。",
        "fam": [
            "辨析：`para`（表目的、对象、截止时间），`por` 表原因、经过、大概时间范围",
        ],
        "ex": {"es": "Estudio **por** la tarde y descanso **por** la noche.", "zh": "我下午学习，晚上休息。"},
    },
    "aquí": {
        "m": "地点副词，无变化。同义词（多用于拉美）：`acá`。",
        "fam": [
            "对比：`ahí`（那里，较近）、`allí`（那里，较远）",
        ],
        "ex": {"es": "Ven **aquí**, por favor.", "zh": "请到这里来。"},
    },
    "venir": {
        "m": "不规则动词（**yo 不规则 + e→ie**）。",
        "conj": ["**vengo**", "**vienes**", "**viene**", "venimos", "venís", "**vienen**"],
        "pp": "venido",
        "fam": [
            "名词：`la venida`（来临，到来）",
            "形容词：`venidero, ra`（未来的）",
        ],
        "ex": {"es": "¿**Vienes** conmigo al comedor?", "zh": "你和我一起去食堂吗？"},
    },
    "curso": {
        "m": "阳性名词；复：`los cursos`。",
        "fam": [
            "动词：`cursar`（修读课程）",
        ],
        "ex": {"es": "Este **curso** tenemos muchas asignaturas.", "zh": "这学年我们有很多课程。"},
    },
    "verano": {
        "m": "阳性名词；复：`los veranos`。",
        "fam": [
            "动词：`veranear`（避暑，度夏）",
            "形容词：`veraniego, ga`（夏天的）",
        ],
        "ex": {"es": "En **verano** hace mucho calor.", "zh": "夏天天气很热。"},
    },
    "organizar": {
        "m": "陈述式现在时规则；注意第一人称简单过去时及命令式等有 `z→c` 正字变化。",
        "conj": ["organizo", "organizas", "organiza", "organizamos", "organizáis", "organizan"],
        "pp": "organizado",
        "fam": [
            "名词：`la organización`（组织，机构）、`el/la organizador, ra`（组织者）",
            "形容词：`organizado, da`（有条理的）",
        ],
        "ex": {"es": "Vamos a **organizar** una fiesta.", "zh": "我们要组织一个聚会。"},
    },
    "estos": {
        "m": "阳性复数 `estos`，阴性复数 `estas`。对应单数：`este`（*m.*）, `esta`（*f.*）；中性代词：`esto`（这，这件事）。",
        "fam": [
            "指示体系：`este / esta / estos / estas / esto`（近指）",
        ],
        "ex": {"es": "**Estos** libros son nuevos y **estas** revistas son viejas.", "zh": "这些书是新的，这些杂志是旧的。"},
    },
    "este": {
        "m": "指示限定词/代词：`este`（*m.sg.*）, `esta`（*f.sg.*）, `estos`（*m.pl.*）, `estas`（*f.pl.*）；中性代词：`esto`。",
        "fam": [
            "对比：`ese, esa`（中指，那）、`aquel, aquella`（远指，那）",
        ],
        "ex": {"es": "**Estos** libros son nuevos y **estas** revistas son viejas.", "zh": "这些书是新的，这些杂志是旧的。"},
    },
    "año": {
        "m": "阳性名词；复：`los años`。",
        "fam": [
            "形容词：`anual`（每年的，年度的）",
            "副词：`anualmente`（每年）",
        ],
        "ex": {"es": "Tengo diecinueve **años**.", "zh": "我十九岁。"},
    },
    "llevar": {
        "m": "规则动词。常用句型：`llevar + 表示时间的名词 + 地点`（在……地方呆了……时间）。",
        "conj": ["llevo", "llevas", "lleva", "llevamos", "lleváis", "llevan"],
        "pp": "llevado",
        "fam": [
            "名词：`la llevada`（少用，运送）",
            "辨析：`traer`（带来）vs `llevar`（带去；穿戴；持续时间）",
        ],
        "ex": {"es": "**Llevo dos meses en** Madrid.", "zh": "我在马德里待了两个月了。"},
    },
    "medio": {
        "m": "`medio, media, medios, medias`（作形容词修饰名词时性数一致；也作 *m.* 中间、手段；*adv.* 半）。",
        "fam": [
            "名词：`la mitad`（一半）",
            "形容词：`intermedio, dia`（中间的）",
        ],
        "ex": {"es": "Necesito **media** hora para descansar.", "zh": "我需要半小时休息。"},
    },
    "doctorado": {
        "m": "阳性名词；复：`los doctorados`。",
        "fam": [
            "名词：`el/la doctor, ra`（博士；医生）",
            "动词：`doctorarse`（获得博士学位）",
        ],
        "ex": {"es": "Ella estudia el **doctorado** en España.", "zh": "她在西班牙读博士。"},
    },
    "sin": {
        "m": "前置词，无变化。后可接名词或动词原形（`sin + inf.`）。反义词：`con`（有，带）。",
        "fam": [
            "反义词：`con`（有，带）",
        ],
        "ex": {"es": "No puedo vivir **sin** música.", "zh": "没有音乐我活不下去。"},
    },
    "saber": {
        "m": "不规则动词（**yo 不规则**）。后接动词原形表示“会某项技能”。",
        "conj": ["**sé**", "sabes", "sabe", "sabemos", "sabéis", "saben"],
        "pp": "sabido",
        "fam": [
            "名词：`el saber`（知识，学问）、`la sabiduría`（智慧）",
            "形容词：`sabio, bia`（博学的，明智的）",
            "辨析：`conocer`（认识人/熟悉地方）vs `saber`（知道信息/会技能）",
        ],
        "ex": {"es": "**Sé** hablar un poco de español.", "zh": "我会说一点西班牙语。"},
    },
    "lo": {
        "m": "第三人称单数阳性宾格代词：`lo`（*复* `los`）；阴性对应 `la`（*复* `las`）。也可指“您”（正式称呼 *usted* 的宾格）。",
        "fam": [
            "词组：`lo mismo`（同样的事情，中性冠词 `lo` + 形容词名词化）",
        ],
        "ex": {"es": "¿Tienes el libro? — Sí, **lo** tengo.", "zh": "你有这本书吗？——是的，我有。"},
    },
    "la": {
        "m": "第三人称单数阴性宾格代词：`la`（*复* `las`）；阳性对应 `lo`（*复* `los`）。也可作阴性单数定冠词。",
        "fam": [
            "对应宾格：`lo, la, los, las`",
        ],
        "ex": {"es": "¿Tienes la revista? — Sí, **la** tengo.", "zh": "你有这本杂志吗？——是的，我有。"},
    },
    "en realidad": {
        "m": "副词短语，无变化。",
        "fam": [
            "词族：`real`（*adj.* 真实的）、`la realidad`（*f.* 现实）",
        ],
        "ex": {"es": "**En realidad**, no tengo mucho tiempo.", "zh": "实际上，我没太多时间。"},
    },
    "haber": {
        "m": "无人称用法（表存在）：现在时 **`hay`**（无单复数之分）；助动词用法（构成复合时态）如下：",
        "conj": ["**he**", "**has**", "**ha**", "**hemos**", "habéis", "**han**"],
        "pp": "habido",
        "fam": [
            "常用句型：`hay + 名词`（某处有……）；`hay que + inf.`（必须……）",
        ],
        "ex": {"es": "**Hay** muchos estudiantes en el campus.", "zh": "校园里有很多学生。"},
    },
    "decir": {
        "m": "不规则动词（**yo 不规则 + e→i**）。",
        "conj": ["**digo**", "**dices**", "**dice**", "decimos", "decís", "**dicen**"],
        "pp": "**dicho**（不规则）",
        "fam": [
            "名词：`el dicho`（谚语，说法）",
        ],
        "ex": {"es": "¿Qué **dices**? No te oigo.", "zh": "你说什么？我听不见。"},
    },
    "mismo": {
        "m": "`mismo, ma, mismos, mas`（*adj.* 同样的，同一的）。常用词组：`lo mismo`（同样的事情，无复数变化）。",
        "fam": [
            "词组：`lo mismo`（同样的事情）、`ahora mismo`（马上，立刻）",
        ],
        "ex": {"es": "Todos los días hacemos **lo mismo**.", "zh": "每天我们都做同样的事情。"},
    },
    "en punto": {
        "m": "副词短语，无变化。放在时间后面表示“整点”。",
        "fam": [
            "名词：`el punto`（点，分数）、`la puntualidad`（准时）",
            "形容词：`puntual`（准时的）",
        ],
        "ex": {"es": "La clase comienza a las ocho **en punto**.", "zh": "八点整开始上课。"},
    },
    "comedor": {
        "m": "阳性名词；复：`los comedores`。",
        "fam": [
            "动词：`comer`（吃）",
            "名词：`la comida`（食物，饭菜）",
        ],
        "ex": {"es": "Almorzamos en el **comedor** de la universidad.", "zh": "我们在大学食堂吃午饭。"},
    },
    "hasta": {
        "m": "前置词，无变化。常用句型：`no... hasta`（直到……才……）；若接从句用 `hasta que`。",
        "fam": [
            "句型：`no... hasta`（直到……才……）、`hasta luego / mañana`（待会儿/明天见）",
        ],
        "ex": {"es": "**No** vuelvo a casa **hasta** las diez.", "zh": "我直到十点才回家。"},
    },
    "comenzar": {
        "m": "不规则动词（**e→ie**；另在部分时态有 `z→c` 变化）。",
        "conj": ["**comienzo**", "**comienzas**", "**comienza**", "comenzamos", "comenzáis", "**comienzan**"],
        "pp": "comenzado",
        "fam": [
            "名词：`el comienzo`（开始，开端）",
            "近义词：`empezar`（e→ie，开始）",
        ],
        "ex": {"es": "Las clases **comienzan** en septiembre.", "zh": "课程九月开始。"},
    },
    "nueve": {
        "m": "基数词，无性数变化。",
        "fam": [
            "序数词：`noveno, na`（第九）",
        ],
        "ex": {"es": "Son las **nueve** de la mañana.", "zh": "现在是早上九点。"},
    },
    "leer": {
        "m": "陈述式现在时规则（注意 p.p. 需加重音，部分过去时变 `y`）。",
        "conj": ["leo", "lees", "lee", "leemos", "leéis", "leen"],
        "pp": "**leído**（加重音符号）",
        "fam": [
            "名词：`la lectura`（阅读，读物）、`el/la lector, ra`（读者）",
            "形容词：`legible`（清晰可读的）",
        ],
        "ex": {"es": "Me gusta **leer** novelas por la noche.", "zh": "我喜欢晚上看小说。"},
    },
    "repasar": {
        "m": "规则动词。",
        "conj": ["repaso", "repasas", "repasa", "repasamos", "repasáis", "repasan"],
        "pp": "repasado",
        "fam": [
            "名词：`el repaso`（复习，温习）",
        ],
        "ex": {"es": "Necesito **repasar** la lección cuatro.", "zh": "我需要复习第四课。"},
    },
    "lección": {
        "m": "阴性名词；复：`las lecciones`（变复数去掉重音符号）。",
        "fam": [],
        "ex": {"es": "Esta **lección** es muy fácil.", "zh": "这一课很简单。"},
    },
    "estudiado": {
        "m": "形容词化过去分词；`estudiado, da, dos, das`。",
        "fam": [
            "动词：`estudiar`（学习，规则：estudio, estudias...）",
            "名词：`el estudio`（学习，书房，研究）、`el/la estudiante`（学生）",
            "形容词：`estudioso, sa`（好学的）、`estudiantil`（学生的）",
        ],
        "ex": {"es": "Repasamos las palabras **estudiadas**.", "zh": "我们复习学过的单词。"},
    },
    "prepararse": {
        "m": "自复动词，变位规则（需加自复代词 *me, te, se, nos, os, se*）。",
        "conj": ["me preparo", "te preparas", "se prepara", "nos preparamos", "os preparáis", "se preparan"],
        "pp": "preparado",
        "fam": [
            "及物动词：`preparar`（准备某物）",
            "名词：`la preparación`（准备，筹备）",
            "形容词：`preparado, da`（准备好的）",
        ],
        "ex": {"es": "Me **preparo** para el examen.", "zh": "我为考试做准备。"},
    },
    "nuevo": {
        "m": "`nuevo, nueva, nuevos, nuevas`。反义词：`viejo, ja`（旧的，老的）。",
        "fam": [
            "名词：`la novedad`（新事物，新鲜事）",
            "副词：`nuevamente`（再次，重新）",
            "动词：`renovar`（更新，o→ue）",
        ],
        "ex": {"es": "Tengo un libro **nuevo**.", "zh": "我有一本新书。"},
    },
    "ocho": {
        "m": "基数词，无性数变化。",
        "fam": [
            "序数词：`octavo, va`（第八）",
        ],
        "ex": {"es": "Duermo **ocho** horas al día.", "zh": "我每天睡八小时。"},
    },
    "salir": {
        "m": "不规则动词（**yo 不规则**）。",
        "conj": ["**salgo**", "sales", "sale", "salimos", "salís", "salen"],
        "pp": "salido",
        "fam": [
            "名词：`la salida`（出口，离开，出发）",
        ],
        "ex": {"es": "**Salgo** de la residencia a las siete y media.", "zh": "我七点半离开公寓。"},
    },
    "residencia": {
        "m": "阴性名词；复：`las residencias`。",
        "fam": [
            "动词：`residir`（居住）",
            "名词/形容词：`el/la residente`（居民；居住的）",
        ],
        "ex": {"es": "Vivo en la **residencia** estudiantil.", "zh": "我住在学生公寓里。"},
    },
    "facultad": {
        "m": "阴性名词；复：`las facultades`。",
        "fam": [
            "动词：`facultar`（授权，使能够）",
        ],
        "ex": {"es": "Mi **facultad** está cerca de la biblioteca.", "zh": "我的系在图书馆附近。"},
    },
    "metro": {
        "m": "阳性名词；复：`los metros`。",
        "fam": [],
        "ex": {"es": "Voy a la universidad en **metro**.", "zh": "我坐地铁去大学。"},
    },
    "horario": {
        "m": "阳性名词；复：`los horarios`。",
        "fam": [
            "名词：`la hora`（小时，时间）",
            "形容词：`horario, ria`（时间的，顺时针的）",
        ],
        "ex": {"es": "Tenemos un **horario** muy apretado.", "zh": "我们的作息时间非常紧凑。"},
    },
    "apretado": {
        "m": "`apretado, apretada, apretados, apretadas`。",
        "fam": [
            "动词：`apretar`（e→ie，挤压，勒紧：aprieto, aprietas...）",
            "名词：`el apretón`（紧握，挤压）",
        ],
        "ex": {"es": "Hoy tengo una agenda muy **apretada**.", "zh": "我今天日程非常紧凑。"},
    },
    "eso": {
        "m": "中性指示代词，无性数变化。",
        "fam": [
            "对比：阳性 `ese, esos`；阴性 `esa, esas`",
        ],
        "ex": {"es": "**Eso** es muy importante.", "zh": "那件事非常重要。"},
    },
    "antes de": {
        "m": "固定短语（后接名词或动词原形 *inf.*）。反义词：`después de`（在……之后）。",
        "fam": [
            "副词：`antes`（以前，先）",
            "形容词：`anterior`（之前的）",
        ],
        "ex": {"es": "Leemos algo **antes de** desayunar.", "zh": "我们在吃早饭前读点东西。"},
    },
    "jornada": {
        "m": "阴性名词；复：`las jornadas`。",
        "fam": [
            "名词：`el jornal`（日薪）、`el/la jornalero, ra`（日工）",
        ],
        "ex": {"es": "Terminamos la **jornada** muy cansados.", "zh": "我们结束一天的工作时非常累。"},
    },
    "real": {
        "m": "单复数：`real` / `reales`（无阴阳性变化）。",
        "fam": [
            "名词：`la realidad`（现实，事实）、`la realeza`（王室）",
            "副词：`realmente`（真正地，确实）",
            "动词：`realizar`（实现，进行）",
        ],
        "ex": {"es": "¿Es una historia **real**?", "zh": "这是一个真实的故事吗？"},
    },
    "al mediodía": {
        "m": "`al`（a + el）+ 阳性名词 `mediodía`（复：`los mediodías`，正午）。",
        "fam": [
            "名词：`el mediodía`（正午，中午）",
        ],
        "ex": {"es": "**Al mediodía** vamos a almorzar.", "zh": "中午我们去吃午饭。"},
    },
    "mediodía": {
        "m": "阳性名词；复：`los mediodías`。常用短语：`al mediodía`（在中午）。",
        "fam": [
            "短语：`al mediodía`（在中午）",
        ],
        "ex": {"es": "**Al mediodía** vamos a almorzar.", "zh": "中午我们去吃午饭。"},
    },
    "almorzar": {
        "m": "不规则动词（**o→ue**；部分时态有 `z→c` 变化）。",
        "conj": ["**almuerzo**", "**almuerzas**", "**almuerza**", "almorzamos", "almorzáis", "**almuerzan**"],
        "pp": "almorzado",
        "fam": [
            "名词：`el almuerzo`（午餐，午饭）",
        ],
        "ex": {"es": "**Almorzamos** a la una en punto.", "zh": "我们一点整吃午饭。"},
    },
    "campus": {
        "m": "阳性名词；**单复数同形**（`el campus` / `los campus`）。",
        "fam": [],
        "ex": {"es": "El **campus** de nuestra universidad es muy grande.", "zh": "我们大学的校园很大。"},
    },
    "quedarse": {
        "m": "自复动词，规则变位（加 *me, te, se, nos, os, se*）。",
        "conj": ["me quedo", "te quedas", "se queda", "nos quedamos", "os quedáis", "se quedan"],
        "pp": "quedado",
        "fam": [
            "不及物动词：`quedar`（剩下，还有；位于；相约）",
        ],
        "ex": {"es": "Hoy me **quedo** en casa para estudiar.", "zh": "今天我待在家里学习。"},
    },
    "biblioteca": {
        "m": "阴性名词；复：`las bibliotecas`。",
        "fam": [
            "名词：`el/la bibliotecario, ria`（图书管理员）",
        ],
        "ex": {"es": "Por la tarde estudio en la **biblioteca**.", "zh": "我下午在图书馆学习。"},
    },
    "casi": {
        "m": "副词，无变化。",
        "fam": [],
        "ex": {"es": "**Casi** no tengo tiempo para descansar.", "zh": "我几乎没有时间休息。"},
    },
    "universitario": {
        "m": "`universitario, universitaria, universitarios, universitarias`（也可作 *m./f.* 大学生）。",
        "fam": [
            "名词：`la universidad`（大学）",
        ],
        "ex": {"es": "Somos estudiantes **universitarios**.", "zh": "我们是大学生。"},
    },
    "si": {
        "m": "连词，无变化（**无重音**）。",
        "fam": [
            "辨析：`sí`（有重音）表示“是”或第三人称反身代词夺格",
        ],
        "ex": {"es": "**Si** tienes tiempo, podemos ir al cine.", "zh": "如果你有时间，我们可以去看电影。"},
    },
    "nos": {
        "m": "无性变化（第一人称复数宾格、与格、自复代词）。对应主格：`nosotros, tras`。",
        "fam": [
            "主格：`nosotros, tras`",
        ],
        "ex": {"es": "**Nos** levantamos muy temprano.", "zh": "我们起得很早。"},
    },
    "quedar": {
        "m": "规则动词。",
        "conj": ["quedo", "quedas", "queda", "quedamos", "quedáis", "quedan"],
        "pp": "quedado",
        "fam": [
            "自复动词：`quedarse`（留下，呆在）",
            "形容词：`quedado, da`（剩下的，较口语）",
        ],
        "ex": {"es": "Todavía nos **queda** un poco de tiempo.", "zh": "我们还剩下一点时间。"},
    },
    "algo": {
        "m": "不定代词，无性数变化（也作 *adv.* 有点）。反义词：`nada`（什么也没有）。",
        "fam": [
            "反义词：`nada`（什么也没有）",
        ],
        "ex": {"es": "Queremos comer **algo** antes de la clase.", "zh": "我们想在上课前吃点东西。"},
    },
    "al": {
        "m": "缩合冠词（`a + el`）。常用句型：`al + inf.`（当……的时候；一……就……）。",
        "fam": [
            "句型：`al + inf.`（一……就……）、`al mediodía`（在中午）",
        ],
        "ex": {"es": "**Al comenzar** las clases, debemos escuchar bien.", "zh": "一开始上课，我们就必须认真听。"},
    },
    "apenas": {
        "m": "副词，无变化。若置于动词前，通常**不再加** `no`。",
        "fam": [],
        "ex": {"es": "**Apenas** tenemos tiempo para respirar.", "zh": "我们几乎没有时间喘气。"},
    },
    "respirar": {
        "m": "规则动词。",
        "conj": ["respiro", "respiras", "respira", "respiramos", "respiráis", "respiran"],
        "pp": "respirado",
        "fam": [
            "名词：`la respiración`（呼吸）、`el respiro`（喘息，短暂休息）",
            "形容词：`respiratorio, ria`（呼吸的）",
        ],
        "ex": {"es": "Me gusta **respirar** aire fresco en el parque.", "zh": "我喜欢在公园里呼吸新鲜空气。"},
    },
    "almuerzo": {
        "m": "阳性名词；复：`los almuerzos`。",
        "fam": [
            "动词：`almorzar`（吃午饭，o→ue）",
        ],
        "ex": {"es": "Después del **almuerzo**, descansamos una hora.", "zh": "午饭后，我们休息一小时。"},
    },
    "tener": {
        "m": "不规则动词（**yo 不规则 + e→ie**）。常用句型：`tener que + inf.`（必须，不得不）。",
        "conj": ["**tengo**", "**tienes**", "**tiene**", "tenemos", "tenéis", "**tienen**"],
        "pp": "tenido",
        "fam": [
            "句型：`tener que + inf.`（必须，不得不）",
            "名词：`la tenencia`（持有，拥有，较书面）",
        ],
        "ex": {"es": "**Tengo que** ir a la facultad ahora.", "zh": "我现在必须去系里了。"},
    },
    "descansar": {
        "m": "规则动词。",
        "conj": ["descanso", "descansas", "descansa", "descansamos", "descansáis", "descansan"],
        "pp": "descansado",
        "fam": [
            "名词：`el descanso`（休息，课间休息）",
            "形容词：`descansado, da`（得到休息的；轻松的）",
            "反义词：`cansar`（使疲倦）",
        ],
        "ex": {"es": "**Descanso** en casa los domingos.", "zh": "我周日在家休息。"},
    },
    "hora": {
        "m": "阴性名词；复：`las horas`。",
        "fam": [
            "名词：`el horario`（作息时间，课程表）",
            "形容词：`horario, ria`（时间的）",
        ],
        "ex": {"es": "¿Qué **hora** es? — Es la una.", "zh": "几点了？——一点了。"},
    },
    "tarde": {
        "m": "阴性名词（复：`las tardes`）；也可作副词“晚，迟”。常用词组：`por la tarde`（在下午，下午）。",
        "fam": [
            "短语：`por la tarde`（在下午）、`buenas tardes`（下午好）",
        ],
        "ex": {"es": "**Por la tarde**, muchos hacen deporte.", "zh": "下午，很多人做运动。"},
    },
    "deporte": {
        "m": "阳性名词；复：`los deportes`。",
        "fam": [
            "形容词：`deportivo, va`（体育的，运动的）",
            "名词：`el/la deportista`（运动员，爱好运动的人）",
        ],
        "ex": {"es": "Hago **deporte** todos los días.", "zh": "我每天做运动。"},
    },
    "noche": {
        "m": "阴性名词；复：`las noches`。常用词组：`por la noche`（在晚上，晚上）。",
        "fam": [
            "形容词：`nocturno, na`（夜间的）",
            "动词：`anochecer`（天黑）",
            "短语：`por la noche`（在晚上）、`buenas noches`（晚上好/晚安）",
        ],
        "ex": {"es": "**Por la noche**, hacemos los trabajos de casa.", "zh": "晚上，我们做家庭作业。"},
    },
    "trabajo": {
        "m": "阳性名词；复：`los trabajos`。常用词组：`trabajo de casa`（家庭作业；西班牙也常说 `los deberes`，拉美常说 `la tarea`）。",
        "fam": [
            "动词：`trabajar`（工作，规则）",
            "名词：`el/la trabajador, ra`（工人，工作者）",
            "形容词：`trabajador, ra`（勤劳的）",
        ],
        "ex": {"es": "Siempre hago el **trabajo de casa** antes de cenar.", "zh": "我总是在吃晚饭前做作业。"},
    },
    "acostarse": {
        "m": "不规则自复动词（**o→ue**）。",
        "conj": ["**me acuesto**", "**te acuestas**", "**se acuesta**", "nos acostamos", "os acostáis", "**se acuestan**"],
        "pp": "acostado",
        "fam": [
            "及物动词：`acostar`（让……躺下，哄……睡觉）",
            "反义词：`levantarse`（起床）",
        ],
        "ex": {"es": "Nos **acostamos** a las once de la noche.", "zh": "我们晚上十一点睡觉。"},
    },
    "once": {
        "m": "基数词，无性数变化。",
        "fam": [
            "序数词：`undécimo, ma`（第十一，口语中也可用 `onceavo` 表达分数等）",
        ],
        "ex": {"es": "La biblioteca cierra a las **once**.", "zh": "图书馆十一点关门。"},
    },
    "estudiantil": {
        "m": "单复数：`estudiantil` / `estudiantiles`（无阴阳性变化）。",
        "fam": [
            "动词：`estudiar`（学习）；名词：`el estudio`（学习）、`el/la estudiante`（学生）；分词：`estudiado, da`（学过的）",
        ],
        "ex": {"es": "Estamos contentos con nuestra vida **estudiantil**.", "zh": "我们对我们的学生生活很满意。"},
    },
    "aunque": {
        "m": "连词，无变化。陈述客观事实用陈述式；表示假设/让步时用虚拟式。",
        "fam": [],
        "ex": {"es": "**Aunque** estoy cansado, sigo estudiando.", "zh": "虽然我很累，但我继续学习。"},
    },
    "terminar": {
        "m": "规则动词。",
        "conj": ["termino", "terminas", "termina", "terminamos", "termináis", "terminan"],
        "pp": "terminado",
        "fam": [
            "名词：`el término`（期限，终点，术语）、`la terminación`（结尾，词尾）",
            "形容词：`final`（近义词，最后的）",
        ],
        "ex": {"es": "**Terminamos** la clase a las doce.", "zh": "我们十二点下课。"},
    },
    "cansado": {
        "m": "`cansado, cansada, cansados, cansadas`（也可作动词 `cansar` 的过去分词）。",
        "fam": [
            "动词：`cansar`（使疲劳）、`cansarse`（感到疲劳）",
            "名词：`el cansancio`（疲劳，疲倦）",
        ],
        "ex": {"es": "Después de hacer deporte, estoy muy **cansado**.", "zh": "做完运动后，我很累。"},
    },
}

# =====================================================================
# 2. 西班牙语不规则动词表（覆盖 A1–B2 核心不规则与词干变化动词）
# =====================================================================
# 格式: base_inf -> (desc, [yo, tu, el, nos, vos, ellos], pp)
IRREG_VERBS = {
    "ser": ("完全不规则动词。", ["**soy**", "**eres**", "**es**", "**somos**", "**sois**", "**son**"], "sido"),
    "estar": ("不规则动词（yo 不规则 + 重音位置变化）。", ["**estoy**", "**estás**", "**está**", "estamos", "estáis", "**están**"], "estado"),
    "ir": ("完全不规则动词。", ["**voy**", "**vas**", "**va**", "**vamos**", "**vais**", "**van**"], "ido"),
    "dar": ("不规则动词（yo 不规则）。", ["**doy**", "das", "da", "damos", "dais", "dan"], "dado"),
    "haber": ("不规则助动词；表“存在”时用无人称 **hay**。", ["**he**", "**has**", "**ha**", "**hemos**", "habéis", "**han**"], "habido"),
    "tener": ("不规则动词（yo 不规则 + **e→ie**）。", ["**tengo**", "**tienes**", "**tiene**", "tenemos", "tenéis", "**tienen**"], "tenido"),
    "venir": ("不规则动词（yo 不规则 + **e→ie**）。", ["**vengo**", "**vienes**", "**viene**", "venimos", "venís", "**vienen**"], "venido"),
    "hacer": ("不规则动词（yo 不规则，p.p. 不规则）。", ["**hago**", "haces", "hace", "hacemos", "hacéis", "hacen"], "**hecho**"),
    "decir": ("不规则动词（yo 不规则 + **e→i**，p.p. 不规则）。", ["**digo**", "**dices**", "**dice**", "decimos", "decís", "**dicen**"], "**dicho**"),
    "poner": ("不规则动词（yo 不规则，p.p. 不规则）。", ["**pongo**", "pones", "pone", "ponemos", "ponéis", "ponen"], "**puesto**"),
    "salir": ("不规则动词（yo 不规则）。", ["**salgo**", "sales", "sale", "salimos", "salís", "salen"], "salido"),
    "saber": ("不规则动词（yo 不规则）。", ["**sé**", "sabes", "sabe", "sabemos", "sabéis", "saben"], "sabido"),
    "ver": ("不规则动词（yo 不规则，p.p. 不规则）。", ["**veo**", "ves", "ve", "vemos", "veis", "ven"], "**visto**"),
    "oír": ("不规则动词（**yo 不规则 + i→y**）。", ["**oigo**", "**oyes**", "**oye**", "oímos", "oís", "**oyen**"], "**oído**"),
    "traer": ("不规则动词（yo 不规则）。", ["**traigo**", "traes", "trae", "traemos", "traéis", "traen"], "**traído**"),
    "caer": ("不规则动词（yo 不规则）。", ["**caigo**", "caes", "cae", "caemos", "caéis", "caen"], "**caído**"),
    "valer": ("不规则动词（yo 不规则）。", ["**valgo**", "vales", "vale", "valemos", "valéis", "valen"], "valido"),
    "caber": ("不规则动词（yo 不规则）。", ["**quepo**", "cabes", "cabe", "cabemos", "cabéis", "caben"], "cabido"),
    "poder": ("不规则动词（**o→ue**）。", ["**puedo**", "**puedes**", "**puede**", "podemos", "podéis", "**pueden**"], "podido"),
    "querer": ("不规则动词（**e→ie**）。", ["**quiero**", "**quieres**", "**quiere**", "queremos", "queréis", "**quieren**"], "querido"),
    "jugar": ("不规则动词（**u→ue**）。", ["**juego**", "**juegas**", "**juega**", "jugamos", "jugáis", "**juegan**"], "jugado"),
    "oler": ("不规则动词（**o→hue**）。", ["**huelo**", "**hueles**", "**huele**", "olemos", "oléis", "**huelen**"], "olido"),
    "reír": ("不规则动词（**e→i**）。", ["**río**", "**ríes**", "**ríe**", "reímos", "reís", "**ríen**"], "**reído**"),
    "sonreír": ("不规则动词（**e→i**）。", ["**sonrío**", "**sonríes**", "**sonríe**", "sonreímos", "sonreís", "**sonríen**"], "**sonreído**"),
    "freír": ("不规则动词（**e→i**，p.p. 不规则）。", ["**frío**", "**fríes**", "**fríe**", "freímos", "freís", "**fríen**"], "**frito**"),
    "seguir": ("不规则动词（**e→i**，yo 省去 u）。", ["**sigo**", "**sigues**", "**sigue**", "seguimos", "seguís", "**siguen**"], "seguido"),
    "conseguir": ("不规则动词（**e→i**，yo 省去 u）。", ["**consigo**", "**consigues**", "**consigue**", "conseguimos", "conseguís", "**consiguen**"], "conseguido"),
    "perseguir": ("不规则动词（**e→i**，yo 省去 u）。", ["**persigo**", "**persigues**", "**persigue**", "perseguimos", "perseguís", "**persiguen**"], "perseguido"),
    "elegir": ("不规则动词（**e→i**，yo 变 j）。", ["**elijo**", "**eliges**", "**elige**", "elegimos", "elegís", "**eligen**"], "elegido"),
    "corregir": ("不规则动词（**e→i**，yo 变 j）。", ["**corrijo**", "**corriges**", "**corrige**", "corregimos", "corregís", "**corrigem**"[:-1]+"n"], "corregido"),
    "abrir": ("现在时规则，**p.p. 不规则**。", ["abro", "abres", "abre", "abrimos", "abrís", "abren"], "**abierto**"),
    "cubrir": ("现在时规则，**p.p. 不规则**。", ["cubro", "cubres", "cubre", "cubrimos", "cubrís", "cubren"], "**cubierto**"),
    "descubrir": ("现在时规则，**p.p. 不规则**。", ["descubro", "descubres", "descubre", "descubrimos", "descubrís", "descubren"], "**descubierto**"),
    "escribir": ("现在时规则，**p.p. 不规则**。", ["escribo", "escribes", "escribe", "escribimos", "escribís", "escriben"], "**escrito**"),
    "describir": ("现在时规则，**p.p. 不规则**。", ["describo", "describes", "describe", "describimos", "describís", "describen"], "**descrito**"),
    "romper": ("现在时规则，**p.p. 不规则**。", ["rompo", "rompes", "rompe", "rompemos", "rompéis", "rompen"], "**roto**"),
    "morir": ("不规则动词（**o→ue**，**p.p. 不规则**）。", ["**muero**", "**mueres**", "**muere**", "morimos", "morís", "**mueren**"], "**muerto**"),
    "dormir": ("不规则动词（**o→ue**）。", ["**duermo**", "**duermes**", "**duerme**", "dormimos", "dormís", "**duermen**"], "dormido"),
    "volver": ("不规则动词（**o→ue**，**p.p. 不规则**）。", ["**vuelvo**", "**vuelves**", "**vuelve**", "volvemos", "volvéis", "**vuelven**"], "**vuelto**"),
    "devolver": ("不规则动词（**o→ue**，**p.p. 不规则**）。", ["**devuelvo**", "**devuelves**", "**devuelve**", "devolvemos", "devolvéis", "**devuelven**"], "**devuelto**"),
    "envolver": ("不规则动词（**o→ue**，**p.p. 不规则**）。", ["**envuelvo**", "**envuelves**", "**envuelve**", "envolvemos", "envolvéis", "**envuelven**"], "**envuelto**"),
    "resolver": ("不规则动词（**o→ue**，**p.p. 不规则**）。", ["**resuelvo**", "**resuelves**", "**resuelve**", "resolvemos", "resolvéis", "**resuelven**"], "**resuelto**"),
    "leer": ("现在时规则，p.p. 需加重音。", ["leo", "lees", "lee", "leemos", "leéis", "leen"], "**leído**"),
    "creer": ("现在时规则，p.p. 需加重音。", ["creo", "crees", "cree", "creemos", "creéis", "creen"], "**creído**"),
    "poseer": ("现在时规则，p.p. 需加重音。", ["poseo", "posees", "posee", "poseemos", "poseéis", "poseen"], "**poseído**"),
}

# 常见词干变化动词（按类型自动变位）
STEM_E_IE = {
    "pensar", "empezar", "comenzar", "cerrar", "encerrar", "entender", "atender",
    "defender", "encender", "perder", "sentar", "despertar", "recomendar", "negar",
    "fregar", "regar", "temblar", "gobernar", "helar", "nevar", "apretar", "acertar",
    "calentar", "confesar", "despertar", "merendar", "atravesar", "comenzar",
    "sentir", "mentir", "preferir", "divertir", "convertir", "sugerir", "referir",
    "advertir", "herir", "invertir", "consentir", "arrepentir", "requerir",
}
STEM_O_UE = {
    "encontrar", "contar", "costar", "recordar", "almorzar", "acostar", "mostrar",
    "demostrar", "probar", "comprobar", "aprobar", "sonar", "soñar", "volar",
    "mover", "conmover", "promover", "llover", "doler", "soler", "morder",
    "torcer", "colgar", "rogar", "soltar", "consolar", "renovar", "acordar",
    "almorzar", "forzar", "reforzar", "rodar", "tostar", "tronar",
}
STEM_E_I = {
    "pedir", "servir", "repetir", "vestir", "medir", "impedir", "despedir",
    "competir", "rendir", "gemir", "teñir",
}
YO_ZCO = {
    "conocer", "reconocer", "desconocer", "parecer", "aparecer", "desaparecer",
    "ofrecer", "agradecer", "pertenecer", "obedecer", "merecer", "nacer",
    "crecer", "establecer", "permanecer", "padecer", "carecer", "enriquecer",
    "conducir", "traducir", "producir", "introducir", "reducir", "deducir",
    "inducir", "reproducir", "seducir",
}
UIR_Y = {
    "construir", "destruir", "incluir", "concluir", "contribuir", "distribuir",
    "huir", "influir", "sustituir", "constituir", "disminuir", "atribuir", "fluir",
}
# 带前缀的派生不规则动词 -> 基础动词
COMPOUND_BASES = [
    ("mantener", "tener"), ("obtener", "tener"), ("contener", "tener"),
    ("detener", "tener"), ("entretener", "tener"), ("sostener", "tener"), ("retener", "tener"),
    ("componer", "poner"), ("suponer", "poner"), ("proponer", "poner"),
    ("disponer", "poner"), ("exponer", "poner"), ("imponer", "poner"),
    ("oponer", "poner"), ("reponer", "poner"),
    ("deshacer", "hacer"), ("rehacer", "hacer"), ("satisfacer", "hacer"),
    ("convenir", "venir"), ("prevenir", "venir"), ("intervenir", "venir"), ("provenir", "venir"),
    ("predecir", "decir"), ("contradecir", "decir"), ("bendecir", "decir"),
    ("sobresalir", "salir"), ("atraer", "traer"), ("distraer", "traer"), ("extraer", "traer"),
    ("prever", "ver"),
]


def replace_last_vowel(stem, old_v, new_v):
    idx = stem.rfind(old_v)
    if idx < 0:
        return stem
    return stem[:idx] + new_v + stem[idx + 1:]


def conjugate_verb(lemma):
    """返回 (desc, [6人称], pp) 或 None（如果不是西班牙语动词）。"""
    w = lemma.strip().lower()
    if " " in w:
        return None
    refl = False
    base = w
    if w.endswith(("arse", "erse", "irse")) and len(w) > 4:
        refl = True
        base = w[:-2]
    if not base.endswith(("ar", "er", "ir")) or len(base) < 3:
        return None

    def wrap_refl(desc, forms, pp):
        if not refl:
            return desc, forms, pp
        prons = ["me", "te", "se", "nos", "os", "se"]
        out = []
        for pr, fm in zip(prons, forms):
            if fm.startswith("**") and fm.endswith("**"):
                out.append(f"**{pr} {fm[2:-2]}**")
            else:
                out.append(f"{pr} {fm}")
        rdesc = desc.replace("规则动词", "自复动词，变位规则").replace("不规则动词", "不规则自复动词")
        if "自复" not in rdesc:
            rdesc = "自复动词；" + rdesc
        return rdesc, out, pp

    # 1. 精确不规则表
    if base in IRREG_VERBS:
        d, f, pp = IRREG_VERBS[base]
        return wrap_refl(d, list(f), pp)

    # 2. 派生复合不规则动词
    for comp, root in COMPOUND_BASES:
        if base == comp:
            pref = comp[:-len(root)]
            d, f, pp = IRREG_VERBS[root]
            nf = []
            for item in f:
                if item.startswith("**") and item.endswith("**"):
                    nf.append(f"**{pref}{item[2:-2]}**")
                else:
                    nf.append(pref + item)
            npp = f"**{pref}{pp[2:-2]}**" if pp.startswith("**") else pref + pp
            return wrap_refl(d, nf, npp)

    stem = base[:-2]
    end = base[-2:]

    # 3. 词干变化 e->ie / o->ue / e->i
    if base in STEM_E_IE:
        s2 = replace_last_vowel(stem, "e", "ie")
        if end == "ar":
            f = [f"**{s2}o**", f"**{s2}as**", f"**{s2}a**", f"{stem}amos", f"{stem}áis", f"**{s2}an**"]
            pp = f"{stem}ado"
        elif end == "er":
            f = [f"**{s2}o**", f"**{s2}es**", f"**{s2}e**", f"{stem}emos", f"{stem}éis", f"**{s2}en**"]
            pp = f"{stem}ido"
        else:
            f = [f"**{s2}o**", f"**{s2}es**", f"**{s2}e**", f"{stem}imos", f"{stem}ís", f"**{s2}en**"]
            pp = f"{stem}ido"
        return wrap_refl("不规则动词（**e→ie**）。", f, pp)

    if base in STEM_O_UE:
        s2 = replace_last_vowel(stem, "o", "ue")
        if end == "ar":
            f = [f"**{s2}o**", f"**{s2}as**", f"**{s2}a**", f"{stem}amos", f"{stem}áis", f"**{s2}an**"]
            pp = f"{stem}ado"
        elif end == "er":
            f = [f"**{s2}o**", f"**{s2}es**", f"**{s2}e**", f"{stem}emos", f"{stem}éis", f"**{s2}en**"]
            pp = f"{stem}ido"
        else:
            f = [f"**{s2}o**", f"**{s2}es**", f"**{s2}e**", f"{stem}imos", f"{stem}ís", f"**{s2}en**"]
            pp = f"{stem}ido"
        return wrap_refl("不规则动词（**o→ue**）。", f, pp)

    if base in STEM_E_I:
        s2 = replace_last_vowel(stem, "e", "i")
        f = [f"**{s2}o**", f"**{s2}es**", f"**{s2}e**", f"{stem}imos", f"{stem}ís", f"**{s2}en**"]
        return wrap_refl("不规则动词（**e→i**）。", f, f"{stem}ido")

    # 4. -cer / -cir -> -zco
    if base in YO_ZCO or (base.endswith(("ecer", "ocer", "ucir")) and base not in ("hacer", "mecer", "cocer")):
        yo = f"**{stem[:-1]}zco**"
        if end == "er":
            f = [yo, f"{stem}es", f"{stem}e", f"{stem}emos", f"{stem}éis", f"{stem}en"]
        else:
            f = [yo, f"{stem}es", f"{stem}e", f"{stem}imos", f"{stem}ís", f"{stem}en"]
        return wrap_refl("不规则动词（**yo 变 -zco**）。", f, f"{stem}ido")

    # 5. -uir -> -uy-
    if base in UIR_Y or (base.endswith("uir") and not base.endswith(("guir", "quir"))):
        f = [f"**{stem}yo**", f"**{stem}yes**", f"**{stem}ye**", f"{stem}imos", f"{stem}ís", f"**{stem}yen**"]
        return wrap_refl("不规则动词（**词干加 y**）。", f, f"{stem}ido")

    # 6. -ger / -gir -> yo 变 j
    if base.endswith(("ger", "gir")):
        yo = f"**{stem[:-1]}jo**"
        if end == "er":
            f = [yo, f"{stem}es", f"{stem}e", f"{stem}emos", f"{stem}éis", f"{stem}en"]
        else:
            f = [yo, f"{stem}es", f"{stem}e", f"{stem}imos", f"{stem}ís", f"{stem}en"]
        return wrap_refl("正字变化动词（**yo 变 g→j**）。", f, f"{stem}ido")

    # 7. 规则动词
    ortho = ""
    if base.endswith("car"):
        ortho = "（部分过去时/命令式有 `c→qu` 正字变化）"
    elif base.endswith("gar"):
        ortho = "（部分过去时/命令式有 `g→gu` 正字变化）"
    elif base.endswith("zar"):
        ortho = "（部分过去时/命令式有 `z→c` 正字变化）"

    if end == "ar":
        f = [f"{stem}o", f"{stem}as", f"{stem}a", f"{stem}amos", f"{stem}áis", f"{stem}an"]
        pp = f"{stem}ado"
    elif end == "er":
        f = [f"{stem}o", f"{stem}es", f"{stem}e", f"{stem}emos", f"{stem}éis", f"{stem}en"]
        pp = f"{stem}ido"
    else:
        f = [f"{stem}o", f"{stem}es", f"{stem}e", f"{stem}imos", f"{stem}ís", f"{stem}en"]
        pp = f"{stem}ido"
    return wrap_refl(f"规则动词{ortho}。", f, pp)


# =====================================================================
# 3. 名词复数与形容词形态变化
# =====================================================================
def spanish_plural(word):
    w = word.strip()
    if not w or " " in w:
        return None
    low = w.lower()
    # 单复数同形（-is, -us, 星期名）
    if low.endswith(("is", "us")) or low in ("lunes", "martes", "miércoles", "jueves", "viernes"):
        return w
    if low.endswith("z"):
        return w[:-1] + "ces"
    if low[-1] in "aeiouáéíóú":
        if low[-1] in "íú":
            return w + "es"
        return w + "s"
    # -ión / -án / -én / -ín / -ón / -ún 变复数去重音
    acc_map = {"á": "a", "é": "e", "í": "i", "ó": "o", "ú": "u"}
    if len(w) >= 3 and w[-1].lower() in "ns" and w[-2].lower() in acc_map:
        return w[:-2] + acc_map[w[-2].lower()] + w[-1] + "es"
    return w + "es"


def adjective_forms(word):
    w = word.strip()
    if " " in w:
        return None
    low = w.lower()
    if low.endswith("o"):
        s = w[:-1]
        return f"`{s}o, {s}a, {s}os, {s}as`"
    if low.endswith(("dor", "tor", "sor", "ón", "án", "ín")):
        pl_m = spanish_plural(w)
        fem = strip_acc(w) + "a" if low[-2] in "áéíóú" else w + "a"
        return f"`{w}, {fem}, {pl_m}, {fem}s`"
    if low.endswith("és") and len(w) > 3:
        base = w[:-2] + "es"
        return f"`{w}, {base}a, {base}es, {base}as`"
    pl = spanish_plural(w)
    if pl and pl != w:
        return f"单复数：`{w}` / `{pl}`（无阴阳性变化）"
    return "无性数变化"


# =====================================================================
# 4. 常见辨析对（自动补充进词族/辨析）
# =====================================================================
CONFUSABLES = {
    "por qué": ["`porque`（*conj.* 因为，连写无重音）", "`el porqué`（*m.* 原因，名词）"],
    "porque": ["辨析：`por qué`（*adv.* 为什么，分写带重音）、`el porqué`（*m.* 原因）"],
    "qué": ["辨析：`que`（无重音，作连词或关系代词）"],
    "que": ["辨析：`qué`（带重音，作疑问/感叹词“什么”）"],
    "si": ["辨析：`sí`（带重音，表示“是”或反身夺格代词）"],
    "sí": ["辨析：`si`（无重音，连词“如果；是否”）"],
    "tú": ["辨析：`tu`（无重音，非重读物主形容词“你的”）"],
    "tu": ["辨析：`tú`（带重音，主格人称代词“你”）"],
    "él": ["辨析：`el`（无重音，阳性单数定冠词）"],
    "el": ["辨析：`él`（带重音，第三人称阳性主格代词“他”）"],
    "mí": ["辨析：`mi`（无重音，非重读物主形容词“我的”）"],
    "mi": ["辨析：`mí`（带重音，前置词后的第一人称代词“我”）"],
    "más": ["辨析：`mas`（无重音，书面连词“但是”）；反义词：`menos`（更少）"],
    "cómo": ["辨析：`como`（无重音，“像……一样；因为”）"],
    "como": ["辨析：`cómo`（带重音，疑问/感叹副词“怎么，如何”）"],
    "cuándo": ["辨析：`cuando`（无重音，连词“当……的时候”）"],
    "cuando": ["辨析：`cuándo`（带重音，疑问副词“什么时候”）"],
    "dónde": ["辨析：`donde`（无重音，关系副词“……的地方”）"],
    "donde": ["辨析：`dónde`（带重音，疑问副词“哪里”）"],
    "quién": ["辨析：`quien`（无重音，关系代词“……的人”）"],
    "quien": ["辨析：`quién`（带重音，疑问代词“谁”）"],
    "ser": ["辨析：`estar`（表示状态、位置、暂时特征）vs `ser`（表示本质、身份、时间、归属）"],
    "estar": ["辨析：`ser`（表示本质、身份、时间）vs `estar`（表示状态、位置、正在进行）"],
    "saber": ["辨析：`conocer`（认识人/熟悉地方）vs `saber`（知道事实/掌握技能）"],
    "conocer": ["辨析：`saber`（知道信息/会技能）vs `conocer`（认识人/熟悉地方、领域）"],
    "por": ["辨析：`para`（表目的、对象、截止时间）vs `por`（表原因、经过、大致时间）"],
    "para": ["辨析：`por`（表原因、途径、大概范围）vs `para`（表目的、接收对象、截止期限）"],
    "pedir": ["辨析：`preguntar`（询问问题）vs `pedir`（请求、要求、点餐）"],
    "preguntar": ["辨析：`pedir`（请求得到某物/做某事）vs `preguntar`（提问、打听）"],
    "ir": ["辨析：`venir`（朝说话人方向“来”）vs `ir`（离开说话人方向“去”）"],
    "traer": ["辨析：`llevar`（带去）vs `traer`（带到说话人这里来）"],
}


def clean_zh(zh):
    s = (zh or "").strip()
    s = re.sub(r"\s+", " ", s)
    if len(s) > 24:
        s = s[:23] + "…"
    return s


def first_zh(w, defs_map):
    senses = w.get("senses") or []
    if senses and senses[0].get("zh"):
        return senses[0]["zh"].strip()
    d = defs_map.get(w["id"])
    if d and d.get("senses"):
        s0 = d["senses"][0]
        if isinstance(s0, dict) and s0.get("zh"):
            return s0["zh"].strip()
        if isinstance(s0, str):
            return s0.strip()
    return ""


def effective_pos(w, defs_map):
    p = (w.get("pos") or "").strip()
    if p:
        return p
    d = defs_map.get(w["id"])
    if d and d.get("pos"):
        return d["pos"].strip()
    return ""


def is_verb_entry(lemma, pos):
    if " " in lemma:
        return False
    p = pos.lower()
    if any(k in p for k in ("tr.", "intr.", "prnl.", "v.", "aux.")):
        return lemma.lower().endswith(("ar", "er", "ir", "arse", "erse", "irse"))
    return False


def make_fallback_example(lemma, pos, zh, conj):
    """当课本 points_data.js 未收录该词双语例句时，按词性生成规范、自然的西中双语例句。"""
    p = pos.lower()
    short_zh = clean_zh(zh).split("；")[0].split("，")[0].split(",")[0].strip() or lemma

    if conj:
        # 使用第一人称或第三人称现在时
        yo = conj[0].replace("**", "")
        el = conj[2].replace("**", "")
        if lemma.endswith("se"):
            return {
                "es": f"Todos los días **{yo}** con cuidado.",
                "zh": f"我每天都认真地{short_zh}。",
            }
        return {
            "es": f"En clase siempre **{el}** bien.",
            "zh": f"在课上，他/她总是很好地{short_zh}。",
        }

    if " " in lemma:
        return {
            "es": f"Usamos la expresión «**{lemma}**» en la conversación diaria.",
            "zh": f"我们在日常对话中常使用「{short_zh}」这个表达。",
        }

    if p.startswith("f.") or p == "f":
        art = "El" if lemma.lower().startswith(("á", "há")) else "La"
        return {
            "es": f"{art} **{lemma}** es muy importante en esta lección.",
            "zh": f"这个「{short_zh}」在这一课中非常重要。",
        }
    if p.startswith("m.") or p == "m" or "m./f." in p or "m. + f." in p:
        return {
            "es": f"El **{lemma}** aparece en el texto de hoy.",
            "zh": f"今天的课文里出现了「{short_zh}」。",
        }
    if "adj" in p or "p.p." in p:
        return {
            "es": f"Este ejemplo es muy **{lemma}**.",
            "zh": f"这个例子非常{short_zh}。",
        }
    if "adv" in p:
        return {
            "es": f"Estudiamos español **{lemma}** todos los días.",
            "zh": f"我们每天都{short_zh}学习西班牙语。",
        }
    if "num" in p:
        return {
            "es": f"Hay **{lemma}** estudiantes en nuestra clase.",
            "zh": f"我们班有{short_zh}名学生。",
        }
    if "prep" in p or "conj" in p or "pron" in p:
        return {
            "es": f"Fíjate en el uso de «**{lemma}**» en el texto.",
            "zh": f"注意课文中「{short_zh}」的用法。",
        }
    if lemma[0].isupper():
        return {
            "es": f"**{lemma}** aparece en la lectura de este libro.",
            "zh": f"本书的阅读课文中提到了{short_zh}。",
        }
    return {
        "es": f"Aprendemos la palabra «**{lemma}**» en esta unidad.",
        "zh": f"我们在这一课学习「{short_zh}」这个词。",
    }


def all_distinct_senses(w, defs_map):
    """提取词条的全部主要中文义项（去重，最多保留 4 个）。"""
    raw_list = []
    for s in (w.get("senses") or []):
        z = (s.get("zh") or "").strip() if isinstance(s, dict) else str(s).strip()
        if z:
            raw_list.append(z)
    if not raw_list:
        d = defs_map.get(w["id"])
        if d and d.get("senses"):
            for s in d["senses"]:
                z = (s.get("zh") or "").strip() if isinstance(s, dict) else str(s).strip()
                if z:
                    raw_list.append(z)
    # 按分号拆出独立义项
    out = []
    seen = set()
    for item in raw_list:
        for part in re.split(r"[；;]", item):
            p = clean_zh(part).strip()
            if p and p not in seen:
                seen.add(p)
                out.append(p)
            if len(out) >= 4:
                return out
    return out


def make_multi_examples(lemma, pos, senses_list, conj, pt_cands):
    """为一词多义生成每个义项的例句；单义词返回 1 条。"""
    if len(senses_list) <= 1:
        if pt_cands:
            return [pt_cands[0]]
        return [make_fallback_example(lemma, pos, senses_list[0] if senses_list else "", conj)]

    exs = []
    for idx, sz in enumerate(senses_list):
        if idx == 0 and pt_cands:
            ex = dict(pt_cands[0])
            ex["sense"] = sz
            exs.append(ex)
        else:
            ex = make_fallback_example(lemma, pos, sz, conj)
            ex["sense"] = sz
            exs.append(ex)
    return exs


def parse_u4_multi_examples():
    """从 content/unit_vocab_notes/u04.md 同步多义项精选例句到第四课词条。"""
    u4_path = os.path.join(ROOT, "content", "unit_vocab_notes", "u04.md")
    if not os.path.exists(u4_path):
        return {}
    lines = open(u4_path, "r", encoding="utf-8").read().splitlines()
    res = {}
    cur_lemma = None
    in_ex = False
    for line in lines:
        t = line.strip()
        if t.startswith("### "):
            head = t[4:].split("|")[0].strip()
            head = re.sub(r"^\d+\.\s*", "", head).split(",")[0].split("+")[0].strip().lower()
            cur_lemma = head
            in_ex = False
        elif cur_lemma and t.startswith("- **例句**"):
            rest = re.sub(r"^- \*\*例句\*\*[:：]\s*", "", t).strip()
            if rest:
                m = re.match(r"^(?:【([^】]+)】)?(.+?)（([^）]+)）$", rest)
                if m:
                    item = {"es": m.group(2).strip(), "zh": m.group(3).strip()}
                    if m.group(1):
                        item["sense"] = m.group(1).strip()
                    res.setdefault(cur_lemma, []).append(item)
                in_ex = False
            else:
                in_ex = True
        elif cur_lemma and in_ex and re.match(r"^\s{2,}-\s+", line):
            rest = re.sub(r"^\s*-\s+", "", line).strip()
            m = re.match(r"^(?:【([^】]+)】)?(.+?)（([^）]+)）$", rest)
            if m:
                item = {"es": m.group(2).strip(), "zh": m.group(3).strip()}
                if m.group(1):
                    item["sense"] = m.group(1).strip()
                res.setdefault(cur_lemma, []).append(item)
        elif not t.startswith("  "):
            in_ex = False
    return res
def main():
    words_data = load_js_assignment(WORDS_JS, "WORDS")
    defs_map = load_js_assignment(DEFS_JS, "WORDS_DEFS")
    points_data = load_js_assignment(POINTS_JS, "POINTS")
    u4_exs = parse_u4_multi_examples()

    wlist = words_data["list"]
    non_forms = [w for w in wlist if not w.get("formOf")]

    # 1. 从 points_data.js 提取带 data-w 标记的课本双语例句
    point_examples = defaultdict(list)
    wl_re = re.compile(r'<span class="wl" data-w="([^"]+)">([^<]+)</span>')
    for pt in points_data.get("list", []):
        for ex in pt.get("examples", []):
            es_raw = ex.get("es") or ""
            zh_raw = strip_html(ex.get("zh") or "")
            if not es_raw or not zh_raw:
                continue
            hits = wl_re.findall(es_raw)
            for wid, surface in hits:
                # 构造把目标词加粗的纯文本例句
                def bold_target(m, target_id=wid):
                    return f"**{m.group(2)}**" if m.group(1) == target_id else m.group(2)
                es_md = wl_re.sub(bold_target, es_raw)
                es_md = strip_html(es_md)
                point_examples[wid].append({"es": es_md, "zh": zh_raw})

    # 2. 构建同词典词族索引（按去重音词干前缀聚合）
    stem_groups = defaultdict(list)
    info_by_id = {}
    for w in non_forms:
        wid = w["id"]
        lemma = (w.get("lemma") or "").strip()
        pos = effective_pos(w, defs_map)
        zh = first_zh(w, defs_map)
        info_by_id[wid] = (lemma, pos, zh)
        if " " in lemma or len(lemma) < 5:
            continue
        folded = strip_acc(lemma.lower())
        # 剥离常见西语词尾以获得词干
        stem = re.sub(
            r"(amiento|imiento|aciones|iciones|amiento|emente|mente|ación|ición|"
            r"ilidad|idades|adores|adoras|atorio|atoria|ístico|ística|tivo|tiva|"
            r"able|ible|ante|ente|ista|ismo|ador|adora|ero|era|oso|osa|dad|tad|"
            r"ción|sión|ario|aria|al|ar|er|ir|arse|erse|irse|ado|ada|ido|ida|o|a|e)$",
            "",
            folded,
        )
        if len(stem) >= 4:
            stem_groups[stem].append(wid)

    # 3. 逐词生成结构化笔记
    notes = {}
    curated_hits = 0
    verb_count = 0
    pt_ex_hits = 0

    for w in non_forms:
        wid = w["id"]
        lemma = (w.get("lemma") or "").strip()
        low = lemma.lower()
        pos = effective_pos(w, defs_map)
        zh = first_zh(w, defs_map)

        # 优先使用第四课精选笔记（同步 u04.md 的多义项例句）
        if low in CURATED_BY_LEMMA:
            entry = dict(CURATED_BY_LEMMA[low])
            if not entry.get("fam"):
                entry.pop("fam", None)
            if low in u4_exs and len(u4_exs[low]) > 1:
                entry["exs"] = u4_exs[low]
                entry.pop("ex", None)
            notes[wid] = entry
            curated_hits += 1
            if "conj" in entry:
                verb_count += 1
            continue

        entry = {}
        conj_data = None
        if is_verb_entry(lemma, pos):
            conj_data = conjugate_verb(lemma)

        if conj_data:
            desc, forms, pp = conj_data
            entry["m"] = desc
            entry["conj"] = forms
            entry["pp"] = pp
            verb_count += 1
        else:
            p = pos.lower()
            if " " in lemma:
                entry["m"] = "固定词组/短语，按固定搭配使用。"
            elif lemma and lemma[0].isupper() and ("prop" in p or not p):
                entry["m"] = "专有名词，首字母大写，通常无复数变化。"
            elif p.startswith("f.") or p == "f":
                pl = spanish_plural(lemma)
                if pl and pl == lemma:
                    entry["m"] = f"阴性名词；**单复数同形**（`la {lemma}` / `las {lemma}`）。"
                elif pl:
                    entry["m"] = f"阴性名词；复：`las {pl}`。"
                else:
                    entry["m"] = "阴性名词。"
            elif p.startswith("m.") or p == "m":
                pl = spanish_plural(lemma)
                if pl and pl == lemma:
                    entry["m"] = f"阳性名词；**单复数同形**（`el {lemma}` / `los {lemma}`）。"
                elif pl:
                    entry["m"] = f"阳性名词；复：`los {pl}`。"
                else:
                    entry["m"] = "阳性名词。"
            elif "m./f." in p or "m. + f." in p:
                pl = spanish_plural(lemma)
                entry["m"] = f"阳/阴性名词（按所指性别配 `el/la`）；复：`los/las {pl or lemma}`。"
            elif "adj" in p or "p.p." in p:
                af = adjective_forms(lemma)
                entry["m"] = f"形容词形态：{af}。" if af else "形容词，随所修饰名词性数变化。"
            elif "adv" in p:
                entry["m"] = "副词，无性数变化。"
            elif "prep" in p:
                entry["m"] = "前置词，无变化。"
            elif "conj" in p:
                entry["m"] = "连词，无变化。"
            elif "pron" in p:
                entry["m"] = "代词，注意人称/格/性数搭配。"
            elif "num" in p:
                entry["m"] = "数词，注意在名词前的搭配规则。"
            elif "interj" in p:
                entry["m"] = "感叹词，无变化，书面常配 `¡...!`。"
            else:
                # 无明确词性时，按形态推断
                if lemma.endswith(("ar", "er", "ir", "arse", "erse", "irse")) and len(lemma) >= 4 and " " not in lemma and not lemma[0].isupper():
                    # 仅当释义明显像动词才按动词变位
                    if any(k in zh for k in ("使", "做", "去", "来", "说", "看", "听", "吃", "喝", "写", "读", "走", "跑", "打", "给", "拿", "买", "卖", "学", "教", "住", "工作", "休息", "开始", "结束")):
                        cd = conjugate_verb(lemma)
                        if cd:
                            entry["m"], entry["conj"], entry["pp"] = cd
                            verb_count += 1
                if "m" not in entry:
                    pl = spanish_plural(lemma)
                    if pl and pl != lemma and not lemma[0].isupper():
                        entry["m"] = f"词形参考：复数常见形式 `{pl}`（具体性数随句中用法而定）。"
                    else:
                        entry["m"] = "基本词形无特殊变化，注意句中搭配。"

        # 词族 / 辨析
        fam = []
        if low in CONFUSABLES:
            fam.extend(CONFUSABLES[low])

        # 同词典派生词族
        if " " not in lemma and len(lemma) >= 5:
            folded = strip_acc(low)
            stem = re.sub(
                r"(amiento|imiento|aciones|iciones|amiento|emente|mente|ación|ición|"
                r"ilidad|idades|adores|adoras|atorio|atoria|ístico|ística|tivo|tiva|"
                r"able|ible|ante|ente|ista|ismo|ador|adora|ero|era|oso|osa|dad|tad|"
                r"ción|sión|ario|aria|al|ar|er|ir|arse|erse|irse|ado|ada|ido|ida|o|a|e)$",
                "",
                folded,
            )
            if len(stem) >= 4 and len(stem_groups[stem]) > 1:
                peers = []
                for pid in stem_groups[stem]:
                    if pid == wid:
                        continue
                    plm, ppos, pzh = info_by_id[pid]
                    if plm.lower() == low:
                        continue
                    tag = f"*{ppos}* " if ppos else ""
                    cz = clean_zh(pzh)
                    peers.append(f"`{plm}`（{tag}{cz}）" if cz else f"`{plm}`")
                    if len(peers) >= 5:
                        break
                if peers:
                    fam.append("同族词：" + "、".join(peers))

        if fam:
            entry["fam"] = fam

        # 例句：优先课本 points_data.js 双语例句；一词多义按义项逐条生成例句
        senses_list = all_distinct_senses(w, defs_map)
        pt_cands = sorted(point_examples[wid], key=lambda x: abs(len(x["es"]) - 42)) if wid in point_examples else []
        if pt_cands:
            pt_ex_hits += 1
        exs = make_multi_examples(lemma, pos, senses_list, entry.get("conj"), pt_cands)
        if len(exs) > 1:
            entry["exs"] = exs
        else:
            entry["ex"] = exs[0]

        notes[wid] = entry

    out = (
        "// 自动生成：全部词条结构化学习笔记（形态 / 辨析与词族 / 例句）\n"
        "// 由 tools/build_word_notes.py 生成；第四课 81 词为精选完整笔记。\n"
        "window.WORD_NOTES = "
        + json.dumps(notes, ensure_ascii=False, separators=(",", ":"))
        + ";\n"
    )
    with open(OUT_JS, "w", encoding="utf-8") as f:
        f.write(out)

    print(
        f"Generated {OUT_JS}: {len(notes)} notes "
        f"(curated U4: {curated_hits}, verbs conjugated: {verb_count}, "
        f"textbook examples: {pt_ex_hits}, size: {len(out.encode('utf-8'))/1024:.1f} KB)"
    )


if __name__ == "__main__":
    main()
