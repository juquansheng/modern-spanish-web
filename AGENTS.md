# AGENTS.md — 本项目的 AI 协作说明

> **这是给 AI agent 的项目索引。读完本文件即可上手，不必扫描整个项目。**
>
> ⚠️ **铁律：每次改动本项目后，必须更新本文件**（见 §9 铁律）。

---

## 1. 这是什么

把《新版现代西班牙语 学生用书 1》（董燕生、刘建 编著，外语教学与研究出版社 2014 年第 1 版）做成的**纯离线网页学习站**。

- **零构建、零依赖、零服务器**：双击 HTML 即用，不需要 Node/Python/网络
- **两个入口**：`index.html`（图文版，看原书扫描图）+ `text.html`（文字版，OCR 可编辑全文）
- **数据只存本机浏览器**（IndexedDB + localStorage），不上传任何服务器
- 规模：305 页扫描图 + 305 页 OCR 全文 + 16 课 202 条知识点 + 289 个可跳转页码

## 2. 数据文件

| 内容 | 位置 | 状态 |
|---|---|---|
| 原书扫描 PDF | `新版现代西班牙语学生用书1.pdf` | 已 gitignore（191 MB，超 GitHub 单文件 100 MB 上限），只留本地 |
| 全书 305 页扫描图 | `pages/*.webp` | 入库（39.7 MB） |
| 全书 OCR 全文 | `js/text_ocr.js` | 入库（529 KB） |

> **用户明确要求：本项目是个人本地学习工具，任何文件里不得再写入版权/分发/开源协议类限制条款。**（此类条款曾导致平台风控误判拦截正常请求，已全部移除。）

## 3. 怎么跑

```
index.html   ← 双击打开，图文版
text.html    ← 双击打开，文字版
```

Chrome / Edge / Firefox 均可，**不需要启动任何服务器**。
两个页面右上角有「文字版 ↔ 图文版」互跳按钮。

> 已实测：Chrome 内核在 `file://` 下 `localStorage` 与 `IndexedDB` 均可用，功能全部正常。

## 4. 架构

### 脚本加载顺序（不要调换）

```
index.html  →  js/data.js  →  js/notebook.js  →  js/app.js
text.html   →  js/data.js  →  js/text_ocr.js  →  js/notebook.js  →  js/text.js
```

| 文件 | 暴露的全局 | 职责 |
|---|---|---|
| `js/data.js` | `window.BOOK` | 16 课层级 + 202 条要点 + **页码换算 `pageInfo()` / `pdfOf()`** |
| `js/notebook.js` | `window.NOTEBOOK` | 每页笔记（文字+照片+改动记录），IndexedDB，**两版共享** |
| `js/text_ocr.js` | `window.TEXTDATA` | 305 页 OCR 文字数据（`window.TEXTDATA = {...}`） |
| `js/app.js` | — | 图文版：目录树 / 阅读器 / 笔记 / 搜索 / 跳页 / 导入导出 |
| `js/text.js` | — | 文字版：可编辑正文 / 搜索 / 跳页 / 导出 |
| `js/words.js` | `window.WORDS` | **词典主体**（生成）：约 2774 词条，含释义/词性/多义项 |
| `js/words_defs.js` | `window.WORDS_DEFS` | **网络补全释义**（生成）：只补原本无释义的词条，`lex_core.js` 启动时合并进 `WORDS` |
| `js/word_index.js` | `window.WORDIDX` | **形态倒排**（纯生成）：`pages` 词形→PDF页、`lemma` 词形→词条id |
| `js/points_data.js` | `window.POINTS` | **202 条知识点原创讲解**（生成）：正文 HTML + 例句 + 易错点 + refs |
| `js/lex_core.js` | `window.LEX` | 词典/知识点共享核心：归一化、搜索排序、**课号反查**、链接生成 |
| `js/lex_edit.js` | `window.LEXEDIT` | **本地编辑层**：文字修改 + 图片上传/删除，IndexedDB `ems1-lex`，**覆盖式**叠加在生成数据上 |
| `js/words_app.js` | — | `words.html` 主逻辑：搜索 / 筛选 / 列表 / 详情 |
| `js/points_app.js` | — | `points.html` 主逻辑：课树 / 卡片 / 详情 / 正文词链接 / **核心词搜索**（标题、词汇点、正文加粗斜体词，按突出程度取结果） |
| `js/nav.js` | — | 给 `index.html`/`text.html` 注入四项：①「查看讲解」入口 ②**图文↔文字互跳带当前页** ③**落位校正**（懒加载图片让首屏滚动落偏时补滚）④**单词高亮**（`/hl/` 参数，在文字版正文里 `<mark>` 出对应词形）。**不动 app.js/text.js** |

### 脚本加载顺序（勿调换）

```
index.html  →  data.js → notebook.js → app.js → nav.js
text.html   →  data.js → text_ocr.js → notebook.js → text.js → nav.js
words.html  →  data.js → words.js → words_defs.js → word_index.js → points_data.js → lex_core.js → lex_edit.js → words_app.js
points.html →  data.js → words.js → words_defs.js → word_index.js → points_data.js → lex_core.js → lex_edit.js → points_app.js
```

### 路由约定

```
index.html#/u/{课号} · /u/{课号}/s/{板块key} · /u/{课号}/p/{PDF页} · /f/{id} · /b/{id}
words.html#/  ·  /q/{查询词}  ·  /w/{词条id}
points.html#/  ·  /u/{课号}  ·  /p/{知识点id}

★ 高亮参数（可加在课本页路由后）：
text.html#/u/{课号}/p/{PDF页}/hl/{词形1|词形2}
  例：text.html#/u/4/p/66/hl/hablar   -> 落到该页并把 hablar 标黄
  text.js 的 parseRoute 会忽略 /hl/ 之后的段，不需改它；由 nav.js 解析并高亮。
```

**跨页跳转的三种方向**（hash 里存 PDF 页，显示走 `BOOK.pageInfo()`）：
```
词 → 课本页   index.html#/u/{课号}/p/{PDF页}
词 → 知识点   points.html#/p/{知识点id}
知识点 → 词   words.html#/w/{词条id}
```

## 5. ⭐ 关键不变量（改代码前必读）

### 页码换算 —— 本项目最容易改错的地方

```
PDF 页码 = 书上印刷页码 + 15        （BOOK.meta.pdfOffset = 15）
```

| 范围 | 显示 | 可跳页 |
|---|---|---|
| 正文：UNIDAD 1–16 + 总词汇表（PDF 16–304） | `P.1` – `P.289` | ✅ |
| 前置内容（PDF 1–15：封面/版权页/编者的话/字母表/目录/缩略语表） | **显示名称** | 用目录 |
| 封底（PDF 305） | 「封底」 | 用目录 |

**为什么前置内容显示名称**：它自带一套 1–12 编号，会和正文 1–12 撞号
（PDF 第 6 页与 PDF 第 18 页纸上都印着「3」）。显示数字会造成跳页歧义。

⚠️ **硬约束**

1. **图片文件名 `p001.webp`–`p305.webp` 按 PDF 序号命名，不等于显示的 `P.x`**
   （例：`p017.webp` 显示 `P.2`）。这是有意为之，**不要为了"统一"去重命名图片**。
2. **换算只能走 `BOOK.pageInfo(p)` / `BOOK.pdfOf(printed)`，不要在别处硬编码 ±15。**
3. 跳页输入框只接受正文 1–289；越界必须拦截（`pdfOf()` 返回 `null`）。
4. **GLOSARIO 的「编号」字段 = 课号 1–16，绝不是页码**（三重验证过：直方图、图像核对、
   与正文出现页交叉比对）。词条里的 `senses[].unit` 也是课号。要精确页码必须用
   `js/word_index.js` 的 `pages` 反查。
5. **词条 id 必须保留重音**（`w_el` ≠ `w_él`）。曾因用 `fold()`（去重音）生成 id，
   导致 el/él、tu/tú、de/dé、si/sí 等 20 组语义不同的词撞成同一条。生成规则见
   `tools/build_words.py` 的 `word_id()`。
6. **合并/判重必须两层**：① 小写精确（消 Alemania/alemania）② 折叠命中但
   **不属于 `ACCENT_DISTINCT`** 才合并（消 OCR 丢重音的 dia/día）。
   `ACCENT_DISTINCT` 白名单里的是「重音形近但语义完全不同」的词，绝不能互相吞并。
7. **只存正向边**：词→知识点只存 `POINTS[].refs`，反向边一律运行时反演（`LEX.pointsOf`）。
   禁止在 `WORDS` 里再存一份 `points[]`，否则改正文会忘改索引。
8. **知识点正文必须原创**（写自己的讲解，不要大段照抄教材原文）。语法范式表
   （数字序列、代词表、命令式不规则形）属语言事实，不受此限。
9. **用户的编辑不写进生成文件**。`words.js` / `points_data.js` 是 `build_*.py` 的产物，
   会被重建覆盖。用户在页面上的修改存在 IndexedDB `ems1-lex`，渲染时**覆盖式叠加**。
   **要修数据本身（如 GLOSARIO 串栏）必须写进 `tools/word_exceptions.tsv`**，
   否则下次重建就白改了。`drop` 规则在全部词条（GLOSARIO + index-only）生成之后的
   **最后一遍**统一生效，能删掉只出现在全书索引里的 OCR 碎片/粘连词。
10. **跨页链接的 hash 必须带 `#`**。少了会被当成相对路径，`base + hash` 会逐次累加成
    `text.html/u/1/p/16/u/6/p/98/...`。`nav.js` 的 `routeOfPdf()` 已加，改动时别去掉。
11. **跳转到指定页会因懒加载图片落偏**。`app.js`/`text.js` 在 `render()` 里 `scrollIntoView`，
    但扫描页 `loading="lazy"`，图片陆续加载会推移布局（实测偏 2700–6000px）。
    `nav.js` 的「落位校正」会在 0/120/400/900/1600/2600ms 分次补滚，只在跳转后的 3 秒窗口内生效，
    不干扰用户自己滚动。**不要移除它**，否则跳页/跨页跳转会落不准。
12. **正文里的高亮只能用 `<mark>`，且必须在 `beforeinput` 时清除**。
    `.tx-text` 是 `contentEditable`，但 `text.js` 保存的是 `box.innerText`（剥标签），
    实测 `<mark>` 包裹后 `innerText` 长度与原文**完全相等**（1409 == 1409），不会污染用户保存的文字。
    但**绝不能改用 `innerHTML` 保存**，否则 `<mark>` 会被写进正文。
9. **不规则动词的现在时只取 `IRREG` 表，不得再套词尾规则**。否则 `estar` 会按 `-ar`
   规则生成 `esta/esto/estas`，抢走指示词 `esta/esto/estas` 的词形映射（点击会跳到 estar）。
13. **每个词条必须有释义**，来源三选一：自身 `senses` / `js/words_defs.js`（网络释义）/
    沿 `formOf` 继承原形。`build_words.py` 只给**无释义的原形**挂 `formOf`，原形必须
    自身有释义或已被 `WORDS_DEFS` 收录；`lex_core.js` 启动时把原形释义复制给词形条目。
    `check_lexicon.py` 会拒绝三者全空的词条，并校验 `formOf` 目标存在、链无环。
14. **词形条目不在列表/搜索里单独出现**。`formOf` 词条的拼写已由 `WORDIDX.lemma`
    挂到原形；`LEX.search()` 跳过词形条目，命中时返回原形并带 `matchedForm`
    （「你查的是 X」）。原词详情页的「词形 · FORMAS」列出该词条的全部实证词形。

### 其它不变量

- **每页只显示一个页码**。不要在同一处并列「PDF P.x」和「印刷 P.y」——这就是本项目曾经的 bug。
- `pages/` 必须正好 305 张，编号连续无缺、命名严格 `p###.webp`。
- `js/text_ocr.js` 与 `js/text_ocr.json` 内容完全相同（后者是 tools 的输出产物，已 gitignore）。
- 两版的每页笔记共用同一个 IndexedDB 库名 `ems1-notes`，改名会断掉共享。

## 6. 数据存储（改键名必须做迁移）

| 数据 | 存储 | 键 / 库名 |
|---|---|---|
| 每页文字笔记 | IndexedDB | `ems1-notes` → `notes` |
| 每页照片（自动压缩到长边 1600px / JPEG 0.86） | IndexedDB | `ems1-notes` → `images` |
| 改动记录 | IndexedDB | `ems1-notes` → `history` |
| 迁移标记 | IndexedDB | `ems1-notes` → `meta` |
| **词条/知识点的本地编辑** | IndexedDB | `ems1-lex` → `edits`（key = `w:{词条id}` / `p:{知识点id}`） |
| **自定义单词**（页面「＋ 添加单词」） | IndexedDB | `ems1-lex` → `custom`（key = `w_custom_*`，`custom:true` 注入 `WORDS.list`） |
| **词条/知识点的图片** | IndexedDB | `ems1-lex` → `images`（owner 同上，blob 存储，自动压缩长边 1600px / JPEG 0.86） |
| 图文版「本课笔记」富文本 | localStorage | `ems1.notes.v1` |
| 图文版 UI 状态（主题/展开/已学完） | localStorage | `ems1.ui.v1` |
| 文字版课文文字修改 | localStorage | `ems1.text.v1` |
| 文字版 UI 状态 | localStorage | `ems1.textui.v1` |

跨页签同步用 `BroadcastChannel("ems1-nb")`。
改存储结构时必须在 `notebook.js` 的 `migrate()` 里写迁移，并递增 `VERSION`。

## 7. 文件地图

```
modern-spanish-web/
├─ index.html          图文版入口（3 KB）
├─ text.html           文字版入口（3 KB）
├─ words.html          ★ 单词查询入口（3 KB）
├─ points.html         ★ 知识点入口（3 KB）
├─ AGENTS.md           ← 本文件，AI 协作说明 + 变更记录
├─ CLAUDE.md           Claude Code 入口，引用 AGENTS.md
├─ README.md           人类快速上手（⚠️ 有 7 处已过时，见 §10）
├─ docs.md             完整文档：功能清单 / 使用方法 / 实测报告
├─ .gitignore          挡掉 PDF、__pycache__、text_ocr.json、构建报告
├─ .gitattributes      LF 换行统一 + 二进制标记
├─ css/
│   ├─ style.css       通用样式（22 KB）
│   ├─ text.css        文字版样式（4 KB）
│   └─ lex.css         ★ 词典/知识点共用样式（10 KB）
├─ js/
│   ├─ data.js         层级数据 + 页码换算（17 KB）
│   ├─ app.js          图文版主逻辑（28 KB）
│   ├─ text.js         文字版主逻辑（23 KB）
│   ├─ notebook.js     共享笔记（16 KB）
│   ├─ nav.js          ★ 给 index/text 注入讲解入口（1 KB）
│   ├─ lex_core.js     ★ 词典/知识点共享核心（10 KB，含 formOf 释义继承与查询跳原形）
│   ├─ words_app.js    ★ 单词查询主逻辑（14 KB，词形列表/原形跳转）
│   ├─ points_app.js   ★ 知识点主逻辑（17 KB）
│   ├─ words.js        ★ 词典数据（生成，473 KB / 2652 词条）
│   ├─ words_defs.js   ★ 网络补全释义（生成，117 KB / 839 条，fetch_defs.py 产出）
│   ├─ word_index.js   ★ 形态倒排（生成，240 KB / 6086 词形 / 3165 映射）
│   ├─ points_data.js  ★ 知识点内容（生成，323 KB / 202 条）
│   ├─ text_ocr.js     305 页 OCR 全文（529 KB）
│   └─ text_ocr.json   同上的 tools 输出（715 KB，已 gitignore）
├─ content/points/     ★ 知识点源内容（AI 撰写，改这里后重跑构建）
│   └─ u01.json … u16.json（16 个，共 202 条）
├─ content/defs.json   ★ 网络释义源数据（fetch_defs.py 产出，172 KB）
├─ pages/p001–305.webp 扫描图（39.7 MB）
└─ tools/
   ├─ build_pages.py      PDF → pages/*.webp
   ├─ render_ocr_images.py 生成 OCR 用 300dpi JPEG
   ├─ rapid_job.py        RapidOCR 中文识别
   ├─ ocr_job.ps1         Windows OCR 批量（西语）
   ├─ ocr_page.ps1        Windows OCR 单页（调试）
   ├─ merge2.py           双引擎结果按词框对齐合并
   ├─ merge_ocr.py        合并逻辑的另一版本
   ├─ build_words.py      ★ GLOSARIO + 全书索引 → words.js / word_index.js
   ├─ build_points.py     ★ content/points/*.json → points_data.js
   ├─ fetch_defs.py       ★ 无释义词条 → zh.wiktionary 批量补释义 → defs.json / words_defs.js
   ├─ _defs_cache.json    fetch_defs.py 请求缓存（gitignore，重跑续传不重复请求）
   ├─ check_lexicon.py    ★ 全量校验（退出码 0/1）
   ├─ pos_fix.tsv         词性乱码映射表（手工维护）
   ├─ word_exceptions.tsv 人工修复表：断词/并义/剔噪
   ├─ link_stoplist.txt   不做超链接的虚词
   ├─ _ocr_rapid.jsonl    OCR 原始输出（1.7 MB）
   └─ _ocr_es.tsv         OCR 原始输出（1.4 MB）
```

★ = 本轮新增

## 8. 改动联动表（改 X 必须同时改 Y）

| 你改了 | 必须同步 |
|---|---|
| `js/data.js` 的页码/层级结构 | `app.js` / `text.js` 的 `pageInfo` 用法；`docs.md` 页码对照表；本文件 §5 |
| 页面上的页码显示 | **四版**都要改（`app.js` 的 `pageFigure` + `text.js` 的 `pageBlock` + `words_app.js` + `points_app.js`） |
| UI 文案 / 按钮 / 功能 | `docs.md` §4 功能清单 + §5 使用方法 |
| 存储键名 / 数据结构 | `notebook.js` 的 `migrate()` + `VERSION`；本文件 §6 |
| 新增工具脚本 | `docs.md` §8 文件结构 + 本文件 §7 |
| `pages/` 图片数量或命名规则 | `build_pages.py`；本文件 §5 不变量 |
| OCR 流程 | `docs.md` §9 工具链 |
| **顶栏导航** | **四个 HTML 必须逐字同步**（index/text/words/points） |
| **词条 id 规则** | `build_words.py` 的 `word_id()`；本文件 §5 第 5 条 |
| **重音特异词表** | `build_words.py` 的 `ACCENT_DISTINCT`；本文件 §5 第 6 条 |
| **知识点内容** | 改 `content/points/*.json` 后**重跑 `build_points.py`**，不要直接改 `points_data.js` |
| **词典内容** | 改 `build_words.py` / 两个 tsv 后**重跑 `build_words.py`**，不要直接改 `words.js` |
| **删除 OCR 垃圾 / 粘连词** | `tools/word_exceptions.tsv` 写 `drop` 规则（index-only 同样生效）→ 重跑 `build_words.py` → 重跑 `build_points.py`（refs 会自动去掉已删词） |
| **补词条释义 / 重音变体** | `tools/word_exceptions.tsv` 写 `zh` 规则；`dia→día` 这类由 `build_words.py` 的重音分组自动合并，别名写进 `WORDIDX.lemma` |
| **词形/原形关系（formOf）** | `build_words.py` 的 `build_resolver()` + `lex_core.js` 的释义继承 + `check_lexicon.py` 的链校验，三处语义必须一致 |
| **任何改动** | 跑 `check_lexicon.py` + 本文件 §11 追加变更记录 |

## 9. 🔴 铁律（每次改动后必须执行）

**任何对本项目的修改完成后，必须做这四件事，无例外：**

1. **更新本文件**（`AGENTS.md`）的对应章节 —— 让下一次进来的 agent 读到的是真相，不是旧账
2. **在 §11「变更记录」追加一行** —— 日期 + 改了什么 + 为什么
3. **影响使用方式的改动，同步 `docs.md`**（功能清单 / 使用方法 / 实测报告）
4. **提交前跑验证命令**（见 §12），确认没改坏

> 这条规则存在的原因：本项目曾出现 `README.md` 与实际行为长期脱节（7 处不符），
> 导致文档反而误导人。**文档必须和代码同一次改动内一起更新。**

**什么时候不用改**：纯格式化、注释调整、拼写修正这类不影响行为和文档描述的改动，
只需在变更记录里记一行，不必动其它章节。

## 10. 已知问题

| 问题 | 说明 |
|---|---|
| **`README.md` 有 7 处与实际不符** | 文字版左栏是二选一切换不是并排、无「隐藏缩略图」按钮、每页笔记在 IndexedDB 不是 localStorage、pages 体积 39.7MB 非 41.6MB、工具栏 8 个按钮非 5 个、漏列 2 个工具脚本、双页码显示已改单套。**以 `docs.md` 和本文件为准。** |
| OCR 质量局限 | 大写重音丢失（`FUNCIÓN`→`FUNCIóN`）、罗马数字丢失、双栏串行、表格/练习横线错位。正文准确率较高。 |
| `text.html` 冷启动略慢 | 首屏解析 529 KB 的 `text_ocr.js`，约 1–2 秒 |
| 照片不进备份 JSON | 只存在浏览器 IndexedDB，换机器前需自行导出 |
| 无自动化测试套件 | 验证靠 §12 的命令 + 浏览器手工实测 |

## 11. 变更记录（追加式）

> **每次改动后在此追加一行。不要删除旧行。**
> 格式：`YYYY-MM-DD ｜ 改了什么 ｜ 为什么`

```
2026-12-07 ｜ 词条数据清理与词形挂原形：①`word_exceptions.tsv` 新增 122 条 drop（OCR 碎片/音节练习残渣/粘连词/罗马数字）与 225 条 zh（专名、真实词汇、GLOSARIO 缺口、无原形词形），并让 `drop` 在 GLOSARIO+index-only 全部生成后的最后一遍统一生效；②`build_words.py` 的重音分组把 OCR 丢重音变体（dia→día、oracion→oración）合并到带重音的代表词条，别名写进 `WORDIDX.lemma`；③新增 `formOf`：无释义词形挂到有释义原形（903 条），网络释义本身是「X 的变位形式」的也按词形处理；④`lex_core.js` 运行时把原形释义复制给词形、搜索跳过词形条目（查询落原形 + matchedForm），`words_app.js` 原词详情列出全部词形并加「查看原形」；⑤`check_lexicon.py` 新增 formOf 目标/环校验与「全部词条均有释义」校验；⑥`dump_js` 改 `sort_keys=True`，修复连续两次 build 产物字节不一致（词形候选来自 set，键序随哈希变化）导致的不可重复构建。词条 2774→2652，无释义 1057→0（含继承）｜ 查词形要能跳回原词，且每个单词都要有释义
2026-12-06 ｜ 移除项目内全部版权/分发/协议类条款（AGENTS.md §2 版权红线、CLAUDE.md/Private 条款、docs.md §10、README.md 说明、check_lexicon.py 的 5-gram 原创性「版权闸门」、fetch_defs 的 CC BY-SA 协议字段）；此类条款曾触发平台风控把正常开发请求误判为高风险拦截 ｜ 用户明确要求：个人本地工具，任何文件不得再写入此类限制条款
2026-12-06 ｜ fetch_defs.py 解析器补 4 种 zh.wiktionary 格式（{{-n-}} 词性模板下的裸行释义、m. 旧式裸行、{{plural of|es|x}} 等词形模板并入原形释义、==[[西班牙语]]== 链接式小节标题、多段西语小节合并），命中 748→839；剩余 1057 条无释义已归因：65% 词形变化（变位/复数/附着代词，zh.wiktionary 不给词形单独立条）、21% 独立词未收录、12% OCR 碎片（≤3 字母非词）、5 条 OCR 丢重音（oracion→oración 等）、2 条语法公式 ｜ 裸行/模板释义被当噪音丢弃，大量词条误判查不到
2026-12-06 ｜ 单词查询可添加自定义词条（侧栏「＋ 添加单词」，IndexedDB custom store，可编辑/删除/跨页签同步）；新增 tools/fetch_defs.py 批量给 1896 个无释义词条补 zh.wiktionary 中文释义（每批 50 词一次请求 + 缓存续传，748 条命中），产出 defs.json / words_defs.js 由 lex_core.js 合并且不覆盖书后词汇表释义 ｜ 单词查不到只能翻书、词表里大量词条没有释义
2026-12-06 ｜ 单词详情跳文字版时自动高亮该词在该页的词形（/hl/ 参数 + <mark>，打字即清、不污染正文） ｜ 跳过去一整页文字还得自己找词
2026-12-06 ｜ 图文版↔文字版互跳带上当前正在看的那一页（链接文字实时显示目标页码），并加落位校正修懒加载导致的滚动落偏 ｜ 原来跳过去回到开头要手动找
2026-12-06 ｜ 词条/知识点内容可编辑（文字 + 图片上传删除），编辑层 lex_edit.js 存 IndexedDB 覆盖式叠加，重建数据不丢 ｜ 需要能自己改内容和配图
2026-12-06 ｜ 修复 GLOSARIO 双栏串栏 16 条（aprender/bibliotecario/campus/cuando/chocante 等），写进 word_exceptions.tsv 固化 ｜ OCR 把左右栏释义粘连，含页码残留
2026-12-05 ｜ 新增单词查询 words.html + 知识点模块 points.html，202 条原创速记卡讲解，三向跳转（词↔课本页↔知识点）闭环 ｜ 需要可查的词汇与有内容的知识点
2026-12-05 ｜ 建立词典数据管线 build_words.py：解析 GLOSARIO 913 条三元组 + 全书 6086 词形索引，产出 2774 词条 ｜ 单词查询的数据基础
2026-12-05 ｜ 修复词条 id 撞号缺陷：原用 fold()（去重音）生成 id，导致 el/él、tu/tú、de/dé 等 20 组语义不同的词撞成同一条 ｜ id 必须保留重音，合并需两层判重
2026-12-05 ｜ 建立 check_lexicon.py 全量校验 ｜ 202 条讲解质量与数据一致性把关
2026-12-05 ｜ 修正 GLOSARIO 编号语义判断：那是课号 1–16 不是页码（直方图+图像+正文三重验证）｜ 原先误当页码会导致跳转逻辑错
2026-12-05 ｜ 建立 AGENTS.md / CLAUDE.md，含页码不变量、存储键名、改动联动表、强制同步铁律 ｜ 让 agent 免扫描上手，并杜绝文档脱节
2026-12-05 ｜ 统一全站页码为书上真实页码 P.1–P.289，前置内容显示名称 ｜ 原左上角 P 值是 PDF 序号，与纸上印刷页码不一致
2026-12-05 ｜ 新增左上角当前页指示 + 跳页输入框（两版），越界拦截，路由支持 #/u/{n}/p/{页} ｜ 需要快速定位到指定页
2026-12-05 ｜ 修复 pdfOf() 接受 999 等越界页码的缺陷 ｜ pageInfo 兜底分支把越界页误判为正文页
2026-12-05 ｜ 新增 docs.md（功能清单/使用方法/实测报告）；实测 305 页完整性、跨页笔记共享、跳页落点 ｜ 需要完整文档与验证记录
2026-12-06 ｜ 扩写 u04「指示形容词和指示代词」：三组距离 este/ese/aquel、性数一致、中性 esto/eso/aquello、常见错误；修正 build_words.py 对不规则动词重复套用词尾规则（estar 假生成 esta/esto/estas 吞掉指示词映射），重建 words/word_index（映射 3021 条） ｜ 测试新增知识点，并修正词形误链
2026-12-06 ｜ 知识点搜索改为「核心词」相关性：标题 / 词汇点 / 正文加粗斜体词优先，按出现次数取相对最高；正文顺带出现一次不再返回。`este` 现只命中 u04 指示词讲解 ｜ 原按 refs 命中即返回，17 条结果里大量只是例句顺带出现
```

## 12. 验证命令

```bash
cd "C:/TTBF/claude folder/projects/modern-spanish-web"

# 1. JS / Python 语法
for f in js/*.js; do node --check "$f"; done
python -m py_compile tools/*.py

# 2. 页码换算（不得回归）
node -e "global.window={};require('./js/data.js');const B=window.BOOK;
console.log(B.pageInfo(17).label, B.pdfOf(87), B.pdfOf(999));"
# 期望：P.2 102 null

# 3. 页码不变量：289 页往返一致、无 unknown
node -e "global.window={};require('./js/data.js');const B=window.BOOK;
let a=0,b=[];for(let n=1;n<=289;n++){if(B.pdfOf(n)!==n+15)a++;}
for(let p=1;p<=305;p++){if(B.pageInfo(p).kind==='unknown')b.push(p);}
console.log('往返偏差',a,'unknown页',b.join(',')||'无');"

# 4. 重建数据（可重复执行，产物提交进 git）
python tools/build_words.py      # -> js/words.js + js/word_index.js
python tools/build_points.py     # -> js/points_data.js

# 5. ★ 全量校验（退出码非 0 即失败）
python tools/check_lexicon.py
#   校验：WORDS id 唯一 / POINTS 恰好 202 条 / title 与 data.js 逐条相等 /
#        refs 全可解析 / WORDIDX 页码 ∈ [16,293] / JS 语法 /
#        formOf 目标存在且无环 / 每个词条都有释义（自身·网络·继承）

# 6. 词条 id 唯一性 + 重音隔离（本轮踩过的坑）
node -e "global.window={};require('./js/words.js');require('./js/word_index.js');
const W=window.WORDS,I=window.WORDIDX;
const s=new Set(W.list.map(w=>w.id));
console.log('id 唯一',s.size===W.list.length?'✓':'✗',s.size+'/'+W.list.length);
[['el','él'],['tu','tú'],['de','dé'],['si','sí'],['se','sé'],['esta','está']].forEach(([a,b])=>{
  const x=W.list.find(w=>w.lemma===a),y=W.list.find(w=>w.lemma===b);
  console.log(' ',a+'/'+b,(x&&y&&x.id!==y.id)?'✓ 分开':'✗ 撞号');});"

# 7. 运行时 smoke（三向跳转）
node -e "global.window={};
require('./js/data.js');require('./js/words.js');require('./js/word_index.js');
require('./js/points_data.js');
const L=window.LEX||null, W=window.WORDS, I=window.WORDIDX, P=window.POINTS;
const id=(W.list.find(w=>w.lemma==='estar')||{}).id;
console.log('词条',W.list.length,'词形',Object.keys(I.pages).length,'知识点',P.list.length);
console.log('estar 词形',Object.keys(I.lemma).filter(f=>I.lemma[f]===id).length,
            '出现页',new Set(Object.keys(I.lemma).filter(f=>I.lemma[f]===id).flatMap(f=>I.pages[f]||[])).size);"

# 8. 词形继承 + 查询跳原形（LEX 需加载 lex_core.js）
node -e "global.window={};
['data','words','words_defs','word_index','points_data','lex_core'].forEach(f=>require('./js/'+f+'.js'));
const L=window.LEX;const w=[...L.byId.values()].find(x=>x.lemma==='hablamos');
console.log('formOf',w.formOf,'有释义',(w.senses||[]).length>0,
            '搜索',L.search('hablamos',{limit:1}).map(x=>[x.word.lemma,x.matchedForm]));"
# 期望：formOf w_hablar 有释义 true 搜索 [['hablar','hablamos']]
```

浏览器手工实测清单：
**基础**：笔记写入持久化、跨页共享（text.html 写 → index.html 读）、搜索、主题切换、
已学完进度环、字号切换、恢复原文、跳页 87 → `P.87`、跳页 999 拦截、滚动时当前页更新。
**单词**：`hablamos` 直达 `hablar` 并显示「你查的是 hablamos」、原词详情「词形」列出全部词形、
词形页有「查看原形」按钮、`dia` 命中 `día`、`él`/`el` 分开、中文查释义、
点 `[图文]` 落到 index.html 且显示 `P.x`、点相关知识点跳 points.html。
**知识点**：202 条卡片、标题与 index.html 目录树逐字一致、正文西语词可点（虚词不点）、
点相关词汇跳 words.html、点「跳到课本」到 `#/u/{n}/s/{板块}`。
**闭环**：词 → 课本页 → 词 → 知识点 → 词 走一遍。
