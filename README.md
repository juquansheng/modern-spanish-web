# 现代西班牙语 学生用书 1 · 网页学习站

把本地扫描版《现代西班牙语 学生用书 1》做成了一个按课分层、可做笔记的离线网页。

## 怎么打开

两个页面，都双击即可（Chrome / Edge / Firefox 都行），不需要服务器、不需要联网：

| 页面 | 内容 |
|---|---|
| **`index.html`** | 图文版：原书扫描页 + 课层导航 + 笔记 |
| **`text.html`** | 文字版：每页 OCR 出来的**可编辑纯文字**，可对照原页修改 |

两个页面右上角都有互相跳转的按钮（图文版 ↔ 文字版）。

### 每页右侧的共享笔记

两个版本的每一页右侧都有同一块笔记面板，**内容完全共享**（同一个页码一份数据）：

- 文字笔记：输入即自动保存
- 照片：点「＋ 照片」选择图片，或直接把图片拖进面板、在笔记框里 Ctrl+V 粘贴截图
- 点照片可放大查看，悬停右上角 ✕ 可删除
- 照片在面板里按完整比例显示（不裁切），点开放大
- 每块面板右上角「记录」：查看全站所有页面的改动记录（时间、页码、动作、内容摘要）
- 数据存在浏览器 IndexedDB 中，图文版和文字版读写的是同一份；同时开两个页签时通过 BroadcastChannel 实时同步
- 「导出笔记 / 备份」会带上各页文字笔记；照片因为体积大不做进 JSON，仍保存在本机浏览器里

文字版的左栏可以在「文字 / 原页」之间切换，右侧笔记始终显示。

> 笔记和文字修改都存在浏览器 localStorage 里，跟着这个网页的目录走；
> 换电脑或清浏览器数据前，记得点右上角「备份」导出 JSON。

## 内容层级

```
书架
├─ 前置内容：封面 · 版权页 · 编者的话 · 字母表 · 目录 · 缩略语表
├─ UNIDAD 1–16（第一课…第十六课）
│   ├─ 本课要点（交际 / 语音 / 语法 / 正字法 / 社会文化常识 / 常用词汇例句）
│   ├─ 课文与练习（逐页原书扫描图，可放大）
│   └─ 本课笔记
└─ 附录：总词汇表（GLOSARIO）· 封底
```

- 左侧目录可折叠，点课名进入该课；每课下的要点标签可直接跳到对应板块。
- 「本课要点」按教材目录整理成可展开的知识点卡片（语法点、语音点、文化常识等）。
- 课文区是原书 305 页的高清扫描图，按课切分，支持点开放大、翻页、缩放。
- 每节课有大笔记框（加粗 / 斜体 / 小标题 / 列表 / 高亮），每一页还能单独写批注。
- 顶部搜索可查语法点、课文要点和你的全部笔记。
- 勾选「已学完」，左侧目录与进度环会更新进度。

## 文字版 `text.html`

- 305 页全部做了 OCR，按 PDF 页与课次排列；左边是原页缩略图，右边是可编辑文字，两者一一对应。
- 点文字直接改，自动保存；每页有「恢复原文」，每课有「恢复本课全部」。
- 顶部可搜索全部课文文字；「导出文字」把当前/全部内容存成 Markdown。
- 字号可切换 A− / A / A+，可隐藏缩略图、隐藏空白页。

> OCR 说明：中文用 RapidOCR（PP-OCRv4），西文用 Windows 内置西语识别引擎，再按词框对齐合并。
> 正文准确率较高；词汇表、练习横线、表格等版面会出现错位或缺字，直接在页面上改即可。

## 页面对照

教材印刷页码 = PDF 页码 − 15。各课起止页取自原书目录（Índice）：

| 课 | 印刷页 | PDF 页 |
|---|---|---|
| 1 | 1–16 | 16–31 |
| 2 | 17–32 | 32–47 |
| 3 | 33–48 | 48–63 |
| 4 | 49–64 | 64–79 |
| 5 | 65–82 | 80–97 |
| 6 | 83–98 | 98–113 |
| 7 | 99–114 | 114–129 |
| 8 | 115–130 | 130–145 |
| 9 | 131–148 | 146–163 |
| 10 | 149–164 | 164–179 |
| 11 | 165–182 | 180–197 |
| 12 | 183–200 | 198–215 |
| 13 | 201–220 | 216–235 |
| 14 | 221–242 | 236–257 |
| 15 | 243–260 | 258–275 |
| 16 | 261–278 | 276–293 |
| 总词汇表 | 279–289 | 294–304 |

## 文件结构

```
modern-spanish-web/
├─ index.html          图文版入口（双击打开）
├─ text.html           文字版入口（双击打开）
├─ css/style.css       基础样式
├─ css/text.css        文字版样式
├─ js/data.js          16 课的层级与要点数据
├─ js/app.js           图文版：目录树、阅读器、笔记、搜索、导入导出
├─ js/text.js          文字版：可编辑正文、搜索、导出
├─ js/notebook.js      两版共享的每页笔记（文字 + 照片，IndexedDB）
├─ js/text_ocr.js      305 页 OCR 文字数据（约 530 KB）
├─ js/text_ocr.json    同上，JSON 源文件
├─ pages/p001–305.webp 原书逐页图片（41.6 MB）
├─ tools/build_pages.py      由 PDF 生成页面图片
├─ tools/render_ocr_images.py 生成 OCR 用的 300dpi JPEG
├─ tools/rapid_job.py         RapidOCR 中文识别
├─ tools/ocr_job.ps1          Windows OCR（西语）
├─ tools/merge2.py            双引擎结果合并
├─ tools/_ocr_rapid.jsonl     OCR 原始结果（可重新合并）
├─ tools/_ocr_es.tsv          同上
├─ 新版现代西班牙语学生用书1.pdf  （你放入的原文件，网页不直接读取它）
└─ README.md
```

## 重新生成页面图片

换了 PDF 或想调清晰度：

```bash
pip install pymupdf pillow
python tools/build_pages.py
```

脚本会跳过已存在的图片；想全部重做就先删掉 `pages/`。

## 重新生成文字版

```bash
pip install pymupdf pillow rapidocr_onnxruntime
python tools/render_ocr_images.py                 # 300dpi JPEG
python tools/rapid_job.py tools/_ocr_img tools/_ocr_rapid.jsonl
powershell -ExecutionPolicy Bypass -File tools/ocr_job.ps1 `
  -Dir tools/_ocr_img -Out tools/_ocr_es.tsv -Langs es-ES
python tools/merge2.py tools/_ocr_rapid.jsonl tools/_ocr_es.tsv js/text_ocr.json
```

然后把 `js/text_ocr.json` 包成 `js/text_ocr.js`（`window.TEXTDATA = {...};`）。
全量 OCR 约需 25–30 分钟（RapidOCR 约 4 秒/页）。

## 说明

个人本地学习工具，数据只存本机浏览器，不上传任何服务器。
