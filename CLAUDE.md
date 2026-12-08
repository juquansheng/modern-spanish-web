# CLAUDE.md

**本项目的完整 AI 协作说明在 [`AGENTS.md`](AGENTS.md) —— 请先读它。**
（`AGENTS.md` 是跨厂商通用的 agent 说明文件，Claude Code / Cursor / Codex / Gemini CLI 都会读。）

@AGENTS.md

---

## 两条不能忘的

1. **🔴 每次改动后必须更新 `AGENTS.md`**（对应章节 + 底部「变更记录」追加一行），影响使用的改动还要同步 `docs.md`。详见 AGENTS.md §9。
2. **⭐ 页码换算只能走 `BOOK.pageInfo()` / `BOOK.pdfOf()`。** PDF 页 = 书上页 + 15；图片文件名按 PDF 序号，不等于显示的 `P.x`。不要硬编码 ±15，不要重命名 `pages/` 图片。

## 常用命令

```bash
cd "C:/TTBF/claude folder/projects/modern-spanish-web"
for f in js/*.js; do node --check "$f"; done          # JS 语法
python -m py_compile tools/*.py                        # 工具语法
```

项目**零构建、零依赖**，双击 `index.html` / `text.html` 即可运行，不需要启动服务器。
