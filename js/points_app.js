/* 知识点主逻辑（points.html）
 * 依赖：data.js / words.js / word_index.js / points_data.js / lex_core.js
 */
(() => {
  "use strict";

  const LEX = window.LEX;
  const BOOK = window.BOOK;
  const POINTS = window.POINTS || { list: [] };
  const ED = window.LEXEDIT || null;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pView = (p) => (ED ? ED.applyPoint(p) : p);

  const SEC_COLOR = {
    gramatica: "#b5343a", fonetica: "#7a5cc2", comunicacion: "#1d5f9e",
    ortografia: "#c98a1b", cultura: "#2f7d5b", vocabulario: "#0d8a8a",
  };

  /* ---------- 主题 ---------- */

  const uiKey = "ems1.lexui.v1";
  function uiGet() { try { return JSON.parse(localStorage.getItem(uiKey) || "{}"); } catch (e) { return {}; } }
  function uiSet(patch) { localStorage.setItem(uiKey, JSON.stringify(Object.assign(uiGet(), patch))); }

  function applyTheme() {
    const t = uiGet().theme || "auto";
    const dark = t === "dark" || (t === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
    $("#themeBtn").textContent = t === "auto" ? "◐" : t === "dark" ? "☾" : "☀";
  }
  $("#themeBtn").addEventListener("click", () => {
    const t = uiGet().theme === "auto" ? "light" : uiGet().theme === "light" ? "dark" : "auto";
    uiSet({ theme: t }); applyTheme();
  });

  /* ---------- 路由 ---------- */

  function parseRoute() {
    const p = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
    if (p[0] === "p") return { kind: "point", id: p[1] || "" };
    if (p[0] === "u" && p[2] === "vocab") return { kind: "vocab", unit: Number(p[1]) || 0 };
    if (p[0] === "u") return { kind: "unit", unit: Number(p[1]) || 0 };
    return { kind: "all", unit: 0 };
  }

  /* ---------- 各课「单词笔记」数据与 Google AI Studio 接口 ---------- */

  const UVN_BUNDLE = window.UNIT_VOCAB_NOTES || { meta: {}, notes: {} };
  const UVN_LS_KEY = "ems1.uvn.v1";
  const UVN_API_KEY = "ems1.aistudio.key.v1";

  function uvnLocalAll() {
    try { return JSON.parse(localStorage.getItem(UVN_LS_KEY) || "{}"); } catch (e) { return {}; }
  }
  function uvnSaveLocal(unit, rec) {
    const all = uvnLocalAll();
    all[String(unit)] = rec;
    localStorage.setItem(UVN_LS_KEY, JSON.stringify(all));
  }
  function uvnMeta(unit) {
    return (UVN_BUNDLE.meta && UVN_BUNDLE.meta[String(unit)]) || null;
  }
  function uvnNote(unit) {
    const loc = uvnLocalAll()[String(unit)];
    if (loc && loc.md) return loc;
    return (UVN_BUNDLE.notes && UVN_BUNDLE.notes[String(unit)]) || null;
  }
  const navigate = (h) => { if (location.hash === h) render(); else location.hash = h; };

  /* ---------- 侧栏课树 ---------- */

  function buildTree() {
    const tree = $("#tree");
    tree.innerHTML = "";
    const byUnit = LEX.pointsByUnit();
    const expanded = uiGet().expandedP || {};

    const grp = (label) => {
      const d = document.createElement("div");
      d.className = "tree-group-label";
      d.textContent = label;
      tree.appendChild(d);
    };

    grp("全部 · TODOS");
    const allRow = document.createElement("div");
    allRow.className = "tree-row" + (parseRoute().kind === "all" ? " active" : "");
    allRow.dataset.href = "#/";
    allRow.innerHTML = `<span class="tr-dot"></span><span class="tr-title">全部知识点<small>${POINTS.list.length} 条</small></span>`;
    tree.appendChild(allRow);

    grp("课文 · UNIDADES");
    BOOK.units.forEach((u) => {
      const list = byUnit.get(u.num) || [];
      const row = document.createElement("div");
      row.className = "tree-row unit";
      row.dataset.href = "#/u/" + u.num;
      row.innerHTML = `<span class="tr-dot"></span><span class="tr-title">${esc(u.cn)}<small>UNIDAD ${u.roman} · ${list.length} 条</small></span>`;

      const chev = document.createElement("span");
      chev.className = "tr-chev" + (expanded[u.num] ? " open" : "");
      chev.textContent = "▶";
      row.insertBefore(chev, row.firstChild);

      const holder = document.createElement("div");
      holder.className = "tree-children" + (expanded[u.num] ? "" : " collapsed");
      const bySec = {};
      list.forEach((p) => { (bySec[p.sec] = bySec[p.sec] || []).push(p); });
      ["comunicacion", "fonetica", "gramatica", "ortografia", "cultura", "vocabulario"].forEach((k) => {
        const arr = bySec[k];
        if (!arr || !arr.length) return;
        const sub = document.createElement("div");
        sub.className = "tree-row sub-row";
        sub.dataset.href = "#/u/" + u.num;
        sub.dataset.sec = k;
        sub.innerHTML = `<span class="tr-dot" style="background:${SEC_COLOR[k] || "#999"}"></span>` +
          `<span class="tr-title">${esc(LEX.SEC_LABEL[k] || k)}<small>${arr.length}</small></span>`;
        holder.appendChild(sub);
      });

      const vn = uvnNote(u.num);
      const vSub = document.createElement("div");
      vSub.className = "tree-row sub-row";
      vSub.dataset.href = "#/u/" + u.num + "/vocab";
      vSub.innerHTML = `<span class="tr-dot" style="background:#0d8a8a"></span>` +
        `<span class="tr-title">单词笔记<small>${vn ? (vn.count ? vn.count + " 词" : "已生成") : "AI 生成"}</small></span>`;
      holder.appendChild(vSub);

      chev.addEventListener("click", (e) => {
        e.stopPropagation();
        const ex = uiGet().expandedP || {};
        ex[u.num] = !ex[u.num];
        uiSet({ expandedP: ex });
        holder.classList.toggle("collapsed");
        chev.classList.toggle("open");
      });

      tree.appendChild(row);
      tree.appendChild(holder);
    });

    $$("[data-href]", tree).forEach((el) => {
      el.addEventListener("click", (e) => {
        if (e.target.classList.contains("tr-chev")) return;
        if (el.dataset.sec) {
          navigate(el.dataset.href);
          setTimeout(() => {
            const card = document.getElementById("pc-" + el.dataset.sec);
            if (card) card.scrollIntoView({ block: "start", behavior: "smooth" });
          }, 60);
        } else {
          navigate(el.dataset.href);
        }
        if (innerWidth <= 900) $("#sidebar").classList.remove("open");
      });
    });
  }

  /* ---------- 卡片 ---------- */

  function pointCard(p0) {
    const p = pView(p0);
    const refs = (p.refs || []).length;
    return `<div class="pcard" data-id="${esc(p.id)}">
      <div class="pc-top">
        <span class="pc-dot" style="background:${SEC_COLOR[p.sec] || "#999"}"></span>
        <span class="pc-kind">${esc(LEX.KIND_LABEL[p.kind] || p.sec)}</span>
        <span class="pc-unit">${esc(BOOK.units[p.unit - 1] ? BOOK.units[p.unit - 1].cn : "")}</span>
      </div>
      <div class="pc-title">${esc(p.title)}</div>
      <div class="pc-foot">
        <span class="pc-n">${(p.examples || []).length} 例句</span>
        <span class="pc-n">${refs} 词</span>
        ${(p.pitfalls || []).length ? '<span class="pc-n">易错点</span>' : ""}
      </div>
    </div>`;
  }

  function renderAll() {
    const byUnit = LEX.pointsByUnit();
    const parts = [];
    parts.push(`<h1 class="lex-h1">知识点 · PUNTOS CLAVE</h1>
      <p class="lex-sub">共 ${POINTS.list.length} 条原创讲解 · 按课浏览 · 正文里的西语词可点进单词查询</p>`);
    BOOK.units.forEach((u) => {
      const list = byUnit.get(u.num) || [];
      if (!list.length) return;
      parts.push(`<div class="wd-section" id="pc-unit-${u.num}">
        <h3>${esc(u.cn)} · UNIDAD ${u.roman}（${list.length} 条）</h3>
        <div class="pgrid">${list.map(pointCard).join("")}</div>
      </div>`);
    });
    $("#view").innerHTML = parts.join("");
    bindCards();
  }

  function renderUnit(unit) {
    const u = BOOK.units.find((x) => x.num === unit);
    const list = (LEX.pointsByUnit().get(unit) || []);
    const bySec = {};
    list.forEach((p) => { (bySec[p.sec] = bySec[p.sec] || []).push(p); });
    const parts = [];
    parts.push(`<button class="wd-back" id="backAll">‹ 全部知识点</button>
      <h1 class="lex-h1">${esc(u ? u.cn : "第 " + unit + " 课")}<span style="color:var(--muted);font-size:15px;font-weight:400"> · UNIDAD ${u ? u.roman : ""}</span></h1>
      <p class="lex-sub">${list.length} 条 · 点卡片看讲解</p>`);
    const vn = uvnNote(unit);
    const vm = uvnMeta(unit);
    parts.push(`<div class="wd-section" id="pc-vocab-notes">
      <h3>单词笔记 · NOTAS DE VOCABULARIO</h3>
      <div class="uvn-entry-card" id="openUnitVocab">
        <div class="pc-top">
          <span class="pc-dot" style="background:#0d8a8a"></span>
          <span class="pc-kind">单词笔记</span>
          <span class="pc-unit">${vm ? esc(vm.printed) : ""}</span>
        </div>
        <div class="pc-title">${esc(u ? u.cn : "第 " + unit + " 课")} · 课本词汇表逐词精讲（形态 · 变位 · 词族 · 例句）</div>
        <div class="pc-foot">
          ${vn
            ? `<span class="pc-n uvn-ready">${vn.source === "curated" ? "精选完整笔记" : "AI Studio 已生成"}${vn.count ? " · " + vn.count + " 词" : ""}</span>`
            : `<span class="pc-n">待生成 · 支持 Google AI Studio 一键获取</span>`}
          <span class="pc-n">点击可听读音</span>
        </div>
      </div>
    </div>`);

    ["comunicacion", "fonetica", "gramatica", "ortografia", "cultura", "vocabulario"].forEach((k) => {
      const arr = bySec[k];
      if (!arr || !arr.length) return;
      parts.push(`<div class="wd-section" id="pc-${k}">
        <h3>${esc(LEX.SEC_LABEL[k] || k)}（${arr.length}）</h3>
        <div class="pgrid">${arr.map(pointCard).join("")}</div>
      </div>`);
    });
    $("#view").innerHTML = parts.join("");
    $("#backAll").addEventListener("click", () => navigate("#/"));
    $("#openUnitVocab").addEventListener("click", () => navigate("#/u/" + unit + "/vocab"));
    bindCards();
  }

  /* ---------- 各课「单词笔记」渲染与 Google AI Studio 生成 ---------- */

  function findWordIdForHead(headText) {
    const clean = String(headText || "").split("|")[0].replace(/^\d+\.\s*/, "").trim();
    const first = clean.split(",")[0].split("+")[0].replace(/\.\.\./g, " ").trim();
    const tries = [clean, first, first.split(/\s+/)[0]].filter(Boolean);
    for (const t of tries) {
      const hit = LEX.findFormHit(t);
      if (hit && hit.ids && hit.ids.length) {
        const w = LEX.byId.get(hit.ids[0]);
        if (w) return w.formOf && LEX.byId.get(w.formOf) ? w.formOf : w.id;
      }
      const fk = LEX.fold(t);
      const found = (window.WORDS.list || []).find((x) => !x.formOf && LEX.fold(x.lemma) === fk);
      if (found) return found.id;
    }
    return null;
  }

  function uvnInline(raw) {
    return esc(raw || "")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\*([^*]+)\*/g, "<em>$1</em>")
      .replace(/`([^`]+)`/g, (_, code) =>
        `<button type="button" class="wn-code wn-speak-code" data-speak="${code}" title="点击听读音">${code}</button>`
      );
  }

  function renderVocabMarkdown(md) {
    const lines = String(md || "").replace(/\r\n/g, "\n").split("\n");
    const out = [];
    let inCard = false;
    let inList = false;
    let inQuote = false;
    let inExGroup = false;
    let tableRows = [];

    const closeList = () => { if (inList) { out.push("</ul>"); inList = false; } inExGroup = false; };
    const closeCard = () => { closeList(); if (inCard) { out.push("</div>"); inCard = false; } };
    const closeQuote = () => { if (inQuote) { out.push("</blockquote>"); inQuote = false; } };
    const flushTable = () => {
      if (!tableRows.length) return;
      const parseRow = (r) => r.replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      const head = parseRow(tableRows[0]);
      const body = tableRows.slice(2).map(parseRow);
      out.push('<div class="uvn-table-wrap"><table class="uvn-table"><thead><tr>' +
        head.map((h) => `<th>${uvnInline(h)}</th>`).join("") +
        "</tr></thead><tbody>" +
        body.map((cols) => "<tr>" + cols.map((c, idx) => {
          const plain = c.replace(/\*\*/g, "").replace(/`/g, "").trim();
          const speakable = idx !== 1 && /[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]{2,}/.test(plain);
          return speakable
            ? `<td><button type="button" class="uvn-cell-spk" data-speak="${esc(plain)}" title="点击听读音">${uvnInline(c)}</button></td>`
            : `<td>${uvnInline(c)}</td>`;
        }).join("") + "</tr>").join("") +
        "</tbody></table></div>");
      tableRows = [];
    };

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const trim = line.trim();

      if (trim.startsWith("|") && trim.endsWith("|")) {
        closeCard(); closeQuote();
        tableRows.push(trim);
        continue;
      } else if (tableRows.length) {
        flushTable();
      }

      if (!trim) {
        closeQuote();
        continue;
      }
      if (/^---+$/.test(trim)) {
        closeCard(); closeQuote();
        continue;
      }
      if (trim.startsWith(">")) {
        closeCard();
        if (!inQuote) { out.push('<blockquote class="uvn-quote">'); inQuote = true; }
        const qt = trim.replace(/^>\s?/, "");
        if (qt.startsWith("- ")) out.push(`<div class="uvn-qline">• ${uvnInline(qt.slice(2))}</div>`);
        else out.push(`<div>${uvnInline(qt)}</div>`);
        continue;
      }
      closeQuote();

      if (trim.startsWith("# ") || trim.startsWith("## ")) {
        closeCard();
        const title = trim.replace(/^#+\s+/, "");
        out.push(`<h2 class="uvn-part">${uvnInline(title)}</h2>`);
        continue;
      }

      if (trim.startsWith("### ")) {
        closeCard();
        const body = trim.slice(4).trim();
        const parts = body.split("|");
        const left = parts[0].trim();
        const right = parts.slice(1).join("|").trim();
        const speakText = left.replace(/^\d+\.\s*/, "").trim();
        const wid = findWordIdForHead(left);
        out.push(`<div class="uvn-card">
          <div class="uvn-card-head">
            <button type="button" class="spk-btn" data-speak="${esc(speakText)}" title="听读音" aria-label="听读音">🔊</button>
            <div class="uvn-card-title">
              <strong class="uvn-word">${uvnInline(left)}</strong>
              ${right ? `<span class="uvn-gloss">${uvnInline(right)}</span>` : ""}
            </div>
            ${wid ? `<a class="uvn-dict-link" href="${LEX.hrefToWord(wid)}">词典 ›</a>` : ""}
          </div>`);
        inCard = true;
        continue;
      }

      if (/^[-*]\s+/.test(trim)) {
        if (!inList) { out.push('<ul class="uvn-list">'); inList = true; }
        const content = trim.replace(/^[-*]\s+/, "");
        const isSub = /^\s{2,}[-*]\s+/.test(line);
        // 例句行（单句或多义项子列表）自动提取西语句子加朗读按钮
        const exMatch = /^\*\*例句\*\*[:：]\s*(.*)$/.exec(content);
        if (exMatch) {
          const exRaw = (exMatch[1] || "").trim();
          if (!exRaw) {
            inExGroup = true;
            out.push(`<li class="uvn-ex-head">${uvnInline(content)}</li>`);
          } else {
            inExGroup = false;
            const esOnly = exRaw.replace(/^【[^】]+】\s*/, "").split("（")[0].replace(/\*\*/g, "").trim();
            out.push(`<li class="uvn-ex-li"><span class="uvn-ex-txt">${uvnInline(content)}</span>` +
              (esOnly ? `<button type="button" class="spk-btn" data-speak="${esc(esOnly)}" title="听例句读音">🔊</button>` : "") +
              `</li>`);
          }
        } else if (isSub && inExGroup) {
          const esOnly = content.replace(/^【[^】]+】\s*/, "").split("（")[0].replace(/\*\*/g, "").trim();
          out.push(`<li class="uvn-ex-li uvn-ex-sub"><span class="uvn-ex-txt">${uvnInline(content)}</span>` +
            (esOnly ? `<button type="button" class="spk-btn" data-speak="${esc(esOnly)}" title="听例句读音">🔊</button>` : "") +
            `</li>`);
        } else {
          if (!isSub) inExGroup = false;
          out.push(`<li class="${isSub ? "uvn-sub-li" : ""}">${uvnInline(content)}</li>`);
        }
        continue;
      }

      closeList();
      out.push(`<p class="uvn-p">${uvnInline(trim)}</p>`);
    }

    flushTable();
    closeCard();
    closeQuote();
    return out.join("\n");
  }

  async function fetchImageBase64(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error("无法加载课本图片：" + url);
    const blob = await res.blob();
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result || "").split(",")[1] || "");
      fr.onerror = reject;
      fr.readAsDataURL(blob);
    });
  }

  async function generateUnitVocabViaAIStudio(unit, apiKey, model, onStatus) {
    const meta = uvnMeta(unit);
    if (!meta) throw new Error("未找到本课词汇表页码信息");
    onStatus(`正在读取 ${meta.cn}（${meta.printed}）课本词汇页图片…`);
    const prompt = `你是一位资深的西班牙语教材教研专家。请仔细阅读附带的《现代西班牙语 学生用书1》${meta.cn}（${meta.printed}）词汇表扫描页图片，按课本词汇表的原始顺序完整提取全部词条（一个不漏），严格按以下 Markdown 格式整理：

这份笔记涵盖了 **《现代西班牙语 学生用书1》${meta.cn}（${meta.printed}）词汇表的全部 N 个词条**，按课本顺序整理。

> **符号说明**：
> - \`现在时\`：默认给出陈述式现在时 **yo / tú / él / nosotros / vosotros / ellos** 的变位（不规则部分**加粗**）。
> - \`p.p.\`：过去分词；\`复\`：复数形式；\`m./f.\`：阳性/阴性；\`prnl.\`：自复动词。
> - \`词族\`：汇总该词对应的动词、名词、形容词、副词等衍生词。

---

按页码与左右栏分组（如 \`# 第一部分：P.XX 左栏（1–...）\`），每个词条严格使用：
### 序号. 西语词条 | *词性* 中文释义
- **形态**：（**所有动词无论规则还是不规则**，都必须写明规则/不规则类型，换行缩进列出 \`现在时\` 6 人称与 \`p.p.\`，不规则部分**加粗**；名词写阴阳性与 \`复：\`；形容词写完整性数变化；代词写格与性数）
- **词族**：（西语词用反引号包裹）
- **例句**：单义词写 1 句；**一词多义必须为每一个义项分别写 1 句**，用子列表 \`  - 【义项】西语句子（目标词**加粗**）。（中文翻译。）\`

最后附**本课全部动词变位速查表（不规则 + 规则，凡本课词汇表出现的动词无论是否规则都要完整收录）**（Markdown 表格，列：原形 | 变位类型 | yo | tú | él/ella/Ud. | nosotros | vosotros | ellos/Uds. | 过去分词）。只输出 Markdown 正文，不要多余寒暄。`;

    const parts = [{ text: prompt }];
    for (const p of meta.pages) {
      const pad = String(p).padStart(3, "0");
      const b64 = await fetchImageBase64(`pages/p${pad}.webp`);
      parts.push({ inline_data: { mime_type: "image/webp", data: b64 } });
    }

    onStatus(`正在调用 Google AI Studio（${model}）生成 ${meta.cn} 单词笔记，约需 15–40 秒…`);
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts }],
        generationConfig: { temperature: 0.2, maxOutputTokens: 16384 },
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error((data && data.error && data.error.message) || `HTTP ${res.status}`);
    }
    const cands = data.candidates || [];
    const md = cands.length
      ? (cands[0].content.parts || []).map((x) => x.text || "").join("\n").trim()
      : "";
    if (!md) throw new Error("Google AI Studio 返回内容为空");
    const count = (md.match(/^###\s+\d+\./gm) || []).length;
    uvnSaveLocal(unit, { source: "ai-studio", count, md, updatedAt: Date.now() });
    return md;
  }

  function renderUnitVocab(unit) {
    const u = BOOK.units.find((x) => x.num === unit);
    const meta = uvnMeta(unit);
    const note = uvnNote(unit);
    const savedKey = localStorage.getItem(UVN_API_KEY) || "";

    $("#view").innerHTML = `
      <div class="pdetail uvn-detail">
        <button class="wd-back" id="uvnBack">‹ 返回${u ? esc(u.cn) : ""}</button>
        <div class="pd-head">
          <div class="wd-badges" style="margin-bottom:10px">
            <span class="wd-badge" style="background:#0d8a8a;color:#fff">单词笔记</span>
            ${u ? `<span class="wd-badge">${esc(u.cn)} · UNIDAD ${u.roman}</span>` : ""}
            ${meta ? `<span class="wd-badge">${esc(meta.printed)}</span>` : ""}
            ${note ? `<span class="wd-badge">${note.source === "curated" ? "精选笔记" : "AI Studio 生成"}${note.count ? " · " + note.count + " 词" : ""}</span>` : ""}
          </div>
          <h1 class="pd-title">${esc(u ? u.cn : "第 " + unit + " 课")} · 单词笔记</h1>
          <div class="uvn-bar">
            <button type="button" class="btn lx-primary" id="uvnToggleAi">✨ AI Studio ${note ? "重新生成" : "一键生成本课笔记"}</button>
            ${meta ? `<a class="btn ghost nav-link" href="index.html#/u/${unit}/p/${meta.pages[0]}">看原书词汇页</a>` : ""}
            ${note ? `<button type="button" class="btn ghost" id="uvnExportMd">导出 Markdown</button>` : ""}
          </div>
        </div>

        <div class="uvn-ai-box" id="uvnAiBox" ${note ? "hidden" : ""}>
          <div class="uvn-ai-title">通过 Google AI Studio 接口直接读取本课词汇表图片并生成笔记</div>
          <div class="uvn-ai-row">
            <input type="password" class="lx-input" id="uvnKey" placeholder="粘贴你的 Google AI Studio API Key（仅保存在本机浏览器）" value="${esc(savedKey)}">
            <select class="lx-input uvn-model" id="uvnModel">
              <option value="gemini-2.5-flash">gemini-2.5-flash（推荐 · 快速）</option>
              <option value="gemini-2.5-pro">gemini-2.5-pro（更精细）</option>
            </select>
            <button type="button" class="btn lx-primary" id="uvnRunAi">开始生成</button>
          </div>
          <div class="uvn-ai-tip" id="uvnAiStatus">说明：API Key 仅保存在当前浏览器 localStorage；也可在本地命令行运行 <code>python tools/gen_unit_vocab_notes.py --all</code> 批量生成全部 16 课。</div>
        </div>

        <div class="uvn-content" id="uvnContent">
          ${note ? renderVocabMarkdown(note.md) : '<div class="lex-empty">本课尚未生成单词笔记。<br>在上方填入你的 Google AI Studio API Key，点击「开始生成」即可按第四课精选格式自动生成本课全部词条笔记。</div>'}
        </div>
      </div>`;

    $("#uvnBack").addEventListener("click", () => navigate("#/u/" + unit));
    $("#uvnToggleAi").addEventListener("click", () => {
      const box = $("#uvnAiBox");
      box.hidden = !box.hidden;
    });
    if ($("#uvnExportMd") && note) {
      $("#uvnExportMd").addEventListener("click", () => {
        const blob = new Blob([note.md], { type: "text/markdown;charset=utf-8" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `u${String(unit).padStart(2, "0")}.md`;
        a.click();
        URL.revokeObjectURL(a.href);
      });
    }
    $("#uvnRunAi").addEventListener("click", async () => {
      const key = $("#uvnKey").value.trim();
      const model = $("#uvnModel").value;
      const statusEl = $("#uvnAiStatus");
      const btn = $("#uvnRunAi");
      if (!key) { statusEl.textContent = "请先填写 Google AI Studio API Key。"; return; }
      localStorage.setItem(UVN_API_KEY, key);
      btn.disabled = true;
      btn.textContent = "生成中…";
      try {
        await generateUnitVocabViaAIStudio(unit, key, model, (msg) => { statusEl.textContent = msg; });
        renderUnitVocab(unit);
      } catch (err) {
        statusEl.textContent = "生成失败：" + (err && err.message ? err.message : String(err));
        btn.disabled = false;
        btn.textContent = "开始生成";
      }
    });

    $$("[data-speak]", $("#view")).forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        LEX.speak(btn.dataset.speak, btn);
      });
    });
  }

  function bindCards() {
    $$(".pcard[data-id]").forEach((el) => {
      el.addEventListener("click", () => navigate("#/p/" + el.dataset.id));
    });
  }

  /* ---------- 详情 ---------- */

  function renderDetail(id) {
    const p0 = LEX.pointById.get(id);
    if (!p0) {
      $("#view").innerHTML = `<div class="lex-empty">找不到知识点 <b>${esc(id)}</b></div>`;
      return;
    }
    const p = pView(p0);
    const u = BOOK.units[p.unit - 1];
    const refs = (p.refs || []).map((wid) => {
      const w0 = LEX.byId.get(wid);
      return w0 ? (ED ? ED.applyWord(w0) : w0) : null;
    }).filter(Boolean);

    $("#view").innerHTML = `
      <div class="pdetail">
        <button class="wd-back" id="back">‹ 返回${u ? esc(u.cn) : ""}</button>
        <div class="pd-head">
          <div class="wd-badges" style="margin-bottom:10px">
            <span class="wd-badge" style="background:${SEC_COLOR[p.sec] || "#999"};color:#fff">${esc(LEX.KIND_LABEL[p.kind] || p.sec)}</span>
            ${u ? `<span class="wd-badge">${esc(u.cn)} · UNIDAD ${u.roman}</span>` : ""}
            <div class="wd-tools">
              ${ED ? '<button class="btn ghost wd-ghost" id="pdEdit">编辑</button>' : ""}
              <button class="btn ghost wd-ghost" id="toBook">跳到课本 ›</button>
            </div>
          </div>
          <h1 class="pd-title">${esc(p.title)}</h1>
          ${p.titleEs ? `<p class="pd-title-es">${esc(p.titleEs)}</p>` : ""}
        </div>

        <div class="wd-section"><h3>讲解 · EXPLICACIÓN</h3>
          <div class="pd-body">${p.body}</div>
        </div>

        <div class="wd-section lx-img-sec" id="pdImgSec" hidden>
          <h3>我的图片 · IMÁGENES</h3>
          <div class="lx-gallery lx-gallery-detail" id="pdImgs"></div>
        </div>

        ${(p.examples || []).length ? `<div class="wd-section"><h3>例句 · EJEMPLOS</h3>
          <div class="ex-table">${p.examples.map((e) => {
            const plainEs = String(e.es || "").replace(/<[^>]+>/g, "");
            return `<div class="ex-row">
              <div class="ex-top">
                <div class="ex-es">${e.es}</div>
                <button type="button" class="spk-btn" data-speak="${esc(plainEs)}" title="听例句读音" aria-label="听例句读音">🔊</button>
              </div>
              <div class="ex-zh">${e.zh}</div>
            </div>`;
          }).join("")}</div>
        </div>` : ""}

        ${(p.pitfalls || []).length ? `<div class="wd-section"><h3>易错点 · CUIDADO</h3>
          <div class="pit-list">${p.pitfalls.map((x) => `<div class="pit"><span>${esc(x)}</span></div>`).join("")}</div>
        </div>` : ""}

        ${refs.length ? `<div class="wd-section"><h3>相关词汇 · LÉXICO（${refs.length}）</h3>
          <div class="chips">${refs.map((w) =>
            `<a class="chip" href="${LEX.hrefToWord(w.id)}">${esc(w.display || w.lemma)}${w.senses && w.senses[0] && w.senses[0].zh ? " · " + esc(w.senses[0].zh) : ""}</a>`).join("")}</div>
        </div>` : ""}
      </div>`;

    $("#back").addEventListener("click", () => navigate(u ? "#/u/" + u.num : "#/"));
    $$(".spk-btn[data-speak]", $("#view")).forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        LEX.speak(btn.dataset.speak, btn);
      });
    });
    $("#toBook").addEventListener("click", () => {
      location.href = u ? `index.html#/u/${u.num}/s/${p.sec}` : "index.html";
    });
    if (ED) {
      $("#pdEdit").addEventListener("click", () => ED.openPointEditor(p0));
      ED.getImages(ED.keyOfPoint(p.id)).then((imgs) => {
        if (!imgs.length) return;
        const sec = $("#pdImgSec");
        const box = $("#pdImgs");
        if (!sec || !box) return;
        sec.hidden = false;
        box.innerHTML = imgs.map((rec) =>
          `<div class="lx-thumb"><img src="${esc(ED.imageUrl(rec))}" alt="${esc(rec.name)}"></div>`).join("");
        $$(".lx-thumb img", box).forEach((img, i) => {
          img.addEventListener("click", () => ED.openLightbox(imgs[i]));
        });
      }).catch(() => {});
    }

    // 正文里的西语词链接：同页跳词典
    $$(".wl[data-w]", $("#view")).forEach((el) => {
      el.addEventListener("click", (e) => {
        e.preventDefault();
        location.href = LEX.hrefToWord(el.getAttribute("data-w"));
      });
    });
  }

  /* ---------- 搜索 ---------- */

  const inp = $("#search");
  const drop = $("#searchResults");

  /* 搜索只认“核心词”，不做“正文里出现过一次就算”：
   *   1. 知识点标题 / 西语标题里的词 —— 直接命中
   *   2. 词汇点自身的词条             —— 直接命中
   *   3. 正文中 **加粗 / 斜体** 的教学词 —— 按出现次数取最突出的一条（相对阈值）
   *   4. 都没有时才退到正文普通出现 ≥3 次，且明显高于其它知识点
   * 西语按词条 id 精确匹配（este ≠ esté），中文按字面与释义匹配。
   */

  const TOKEN_SRC = "[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]{2,}";
  function tokenize(text) {
    const re = new RegExp(TOKEN_SRC, "g");
    const out = [];
    let m;
    while ((m = re.exec(String(text || "")))) out.push(m[0]);
    return out;
  }
  function tokenId(tok) {
    const IDX = window.WORDIDX || { lemma: {} };
    return IDX.lemma[tok] || IDX.lemma[tok.toLowerCase()] || null;
  }
  function addTokens(map, text) {
    tokenize(text).forEach((tok) => {
      const kf = LEX.fold(tok), id = tokenId(tok);
      map[kf] = (map[kf] || 0) + 1;
      if (id) map["#" + id] = (map["#" + id] || 0) + 1;
    });
  }

  const SEARCH_STATS = new Map();
  function buildSearchStats() {
    SEARCH_STATS.clear();
    POINTS.list.forEach((p0) => {
      const p = pView(p0);
      const emText = Array.from(String(p.body || "").matchAll(/<(em|strong)>([\s\S]*?)<\/\1>/gi))
        .map((m) => m[2].replace(/<[^>]*>/g, " ")).join(" ");
      const plainText = [String(p.body || "").replace(/<[^>]*>/g, " "),
        ...(p.examples || []).map((e) => e.es), ...(p.pitfalls || [])].join(" ");
      const em = Object.create(null), plain = Object.create(null);
      addTokens(em, emText);
      addTokens(plain, plainText);
      SEARCH_STATS.set(p.id, { em, plain });
    });
  }

  function senseIds(query) {
    const ids = [];
    (window.WORDS.list || []).forEach((w0) => {
      const w = ED ? ED.applyWord(w0) : w0;
      if ((w.senses || []).some((s) => s.zh && s.zh.includes(query))) ids.push(w.id);
    });
    return ids;
  }
  function zhText(p) {
    return [p.title, String(p.body || "").replace(/<[^>]*>/g, " "),
      ...(p.examples || []).map((e) => e.zh), ...(p.pitfalls || [])].join(" ");
  }
  function countSub(text, q) {
    let n = 0, i = 0;
    while ((i = text.indexOf(q, i)) !== -1) { n++; i += q.length; }
    return n;
  }
  function titleHit(p, query, ids, latin, qFold) {
    if (!latin) return String(p.title || "").includes(query);
    const qid = ids[0];
    return tokenize(p.titleEs || "").some((tok) => {
      const id = tokenId(tok);
      return id && qid ? id === qid : LEX.fold(tok) === qFold;
    });
  }

  function runDrop(q) {
    const query = q.trim();
    if (!query) { drop.hidden = true; return; }

    const latin = !/[一-鿿]/.test(query);
    const qFold = LEX.fold(query);
    const qId = latin ? tokenId(query) : null;
    const ids = latin ? (qId ? [qId] : []) : senseIds(query);

    const titleHits = [], emHits = [], zhHits = [], plainHits = [];
    POINTS.list.forEach((p0) => {
      const p = pView(p0);
      if (titleHit(p, query, ids, latin, qFold)) {
        titleHits.push({ p, score: 100 });
        return;
      }
      const st = SEARCH_STATS.get(p.id);
      let em = 0, plain = 0;
      if (latin) {
        if (qId) {
          em = st.em["#" + qId] || 0;
          plain = st.plain["#" + qId] || 0;
        } else {
          em = st.em[qFold] || 0;
          plain = st.plain[qFold] || 0;
        }
      } else {
        ids.forEach((id) => {
          em += st.em["#" + id] || 0;
          plain += st.plain["#" + id] || 0;
        });
      }
      if (em) emHits.push({ p, n: em });
      else if (!latin) {
        const n = countSub(zhText(p), query);
        if (n) zhHits.push({ p, n });
      } else if (plain) plainHits.push({ p, n: plain });
    });

    let hits = [];
    let emptyMsg = `没有找到与「${esc(query)}」强相关的知识点`;
    if (titleHits.length) {
      hits = titleHits;
    } else if (emHits.length) {
      // 只保留和最高频那条差距不大的点（este 在指示词点 6 次，别处最多 1 次 → 只留前者）
      const max = Math.max(...emHits.map((h) => h.n));
      const cut = Math.max(1, Math.ceil(max * 0.7));
      hits = emHits.filter((h) => h.n >= cut).map((h) => ({ p: h.p, score: 60 + h.n, note: `核心词 ×${h.n}` }));
    } else if (zhHits.length) {
      const max = Math.max(...zhHits.map((h) => h.n));
      const cut = Math.max(1, Math.ceil(max * 0.7));
      hits = zhHits.filter((h) => h.n >= cut).map((h) => ({ p: h.p, score: 50 + h.n, note: `命中 ×${h.n}` }));
    } else if (plainHits.length) {
      const max = Math.max(...plainHits.map((h) => h.n));
      const cut = Math.max(3, Math.ceil(max * 0.7));
      hits = plainHits.filter((h) => h.n >= cut).map((h) => ({ p: h.p, score: 40 + h.n, note: `出现 ×${h.n}` }));
    }

    hits.sort((a, b) => b.score - a.score || a.p.unit - b.p.unit);
    if (!hits.length) {
      drop.hidden = false;
      drop.innerHTML = `<div class="sr-empty">${emptyMsg}</div>`;
      return;
    }
    drop.hidden = false;
    drop.innerHTML = hits.slice(0, 12).map((h) =>
      `<div class="sr-item" data-id="${esc(h.p.id)}">${esc(h.p.title)}
        <small>${esc(BOOK.units[h.p.unit - 1] ? BOOK.units[h.p.unit - 1].cn : "")} · ${esc(LEX.KIND_LABEL[h.p.kind] || h.p.sec)}${h.note ? " · " + esc(h.note) : ""}</small></div>`).join("");
    $$(".sr-item", drop).forEach((el) => {
      el.addEventListener("click", () => {
        inp.value = ""; drop.hidden = true;
        navigate("#/p/" + el.dataset.id);
      });
    });
  }

  inp.addEventListener("input", () => runDrop(inp.value));
  inp.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { drop.hidden = true; inp.blur(); }
    if (e.key === "Enter") {
      const first = drop.querySelector(".sr-item");
      if (first) first.click();
    }
  });
  document.addEventListener("click", (e) => { if (!e.target.closest(".search-wrap")) drop.hidden = true; });
  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && document.activeElement !== inp) { e.preventDefault(); inp.focus(); }
  });

  $("#sidebarToggle").addEventListener("click", () => $("#sidebar").classList.toggle("open"));
  window.addEventListener("hashchange", render);

  /* ---------- 渲染入口 ---------- */

  function render() {
    const r = parseRoute();
    buildTree();
    if (r.kind === "point") renderDetail(r.id);
    else if (r.kind === "vocab") renderUnitVocab(r.unit);
    else if (r.kind === "unit") renderUnit(r.unit);
    else renderAll();
    $("#main").scrollTop = 0;
  }

  function boot() {
    applyTheme();
    buildSearchStats();
    render();
    if (ED) {
      ED.subscribe((key) => {
        buildSearchStats();
        if (!key || key.startsWith("p:") || key.startsWith("w:")) render();
      });
    }
  }
  applyTheme();
  if (ED) ED.ready().then(boot).catch(boot); else boot();
})();
