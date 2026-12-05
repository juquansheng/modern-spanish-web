(() => {
  "use strict";

  const BOOK = window.BOOK;
  const LS_NOTES = "ems1.notes.v1";
  const LS_UI = "ems1.ui.v1";

  const SEC_COLORS = {
    comunicacion: "#1d5f9e",
    fonetica: "#7a5cc2",
    gramatica: "#b5343a",
    ortografia: "#c98a1b",
    cultura: "#2f7d5b",
    vocabulario: "#0d8a8a",
  };

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pad3 = (n) => String(n).padStart(3, "0");

  function load(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  let notes = load(LS_NOTES, {});
  let ui = load(LS_UI, { theme: "auto", expanded: {}, openSec: {}, done: {}, last: null });

  const unitById = (id) => BOOK.units.find((u) => u.id === id) || null;
  const frontById = (id) => BOOK.front.find((f) => f.id === id) || null;
  const backById = (id) => BOOK.back.find((b) => b.id === id) || null;

  const nodeNotes = (id) => {
    if (!notes[id]) notes[id] = { text: "", pages: {}, updated: null };
    if (!notes[id].pages) notes[id].pages = {};
    return notes[id];
  };

  const debounce = (fn, ms) => {
    let t = 0;
    return (...a) => {
      clearTimeout(t);
      t = setTimeout(() => fn(...a), ms);
    };
  };

  let flagTimer = 0;
  function flashSaved() {
    const el = $("#saveFlag");
    if (!el) return;
    el.textContent = "已保存 " + new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
    el.classList.add("show");
    clearTimeout(flagTimer);
    flagTimer = setTimeout(() => el.classList.remove("show"), 1600);
  }

  const saveNotes = debounce(() => {
    localStorage.setItem(LS_NOTES, JSON.stringify(notes));
    flashSaved();
  }, 500);

  const saveUi = () => localStorage.setItem(LS_UI, JSON.stringify(ui));

  /* ---------------- theme ---------------- */

  function applyTheme() {
    const t = ui.theme || "auto";
    const dark = t === "dark" || (t === "auto" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
    $("#themeBtn").textContent = t === "auto" ? "◐" : t === "dark" ? "☾" : "☀";
  }

  $("#themeBtn").addEventListener("click", () => {
    ui.theme = ui.theme === "auto" ? "light" : ui.theme === "light" ? "dark" : "auto";
    saveUi();
    applyTheme();
  });

  /* ---------------- tree ---------------- */

  function treeRow({ nav, title, sub, cls = "", active = false }) {
    const row = document.createElement("div");
    row.className = "tree-row " + cls + (active ? " active" : "");
    row.dataset.nav = nav;
    row.setAttribute("role", "button");
    row.tabIndex = 0;
    row.innerHTML =
      `<span class="tr-dot"></span>` +
      `<span class="tr-title">${esc(title)}${sub ? `<small>${esc(sub)}</small>` : ""}</span>` +
      `<span class="tr-done">✓</span>`;
    row.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        row.click();
      }
    });
    return row;
  }

  function buildTree() {
    const tree = $("#tree");
    tree.innerHTML = "";

    const grp = (label) => {
      const d = document.createElement("div");
      d.className = "tree-group-label";
      d.textContent = label;
      tree.appendChild(d);
    };

    grp("前置内容");
    BOOK.front.forEach((f) => {
      const row = treeRow({ nav: `f/${f.id}`, title: f.title, sub: f.sub });
      tree.appendChild(row);
    });

    grp("课文 · UNIDADES");
    BOOK.units.forEach((u) => {
      const row = treeRow({ nav: `u/${u.num}`, title: u.cn, sub: `UNIDAD ${u.roman}`, cls: "unit" });
      if (ui.done[u.id]) row.classList.add("is-done");

      const chev = document.createElement("span");
      chev.className = "tr-chev" + (ui.expanded[u.id] ? " open" : "");
      chev.textContent = "▶";
      row.insertBefore(chev, row.firstChild);

      const holder = document.createElement("div");
      holder.className = "tree-children" + (ui.expanded[u.id] ? "" : " collapsed");

      u.sections.forEach((s) => {
        if (!s.items.length) return;
        const sub = document.createElement("div");
        sub.className = "tree-row sub-row";
        sub.dataset.nav = `u/${u.num}/s/${s.key}`;
        sub.setAttribute("role", "button");
        sub.tabIndex = 0;
        sub.innerHTML = `<span class="tr-dot" style="background:${SEC_COLORS[s.key] || "#999"}"></span><span class="tr-title">${esc(s.label)}</span>`;
        sub.addEventListener("keydown", (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            sub.click();
          }
        });
        holder.appendChild(sub);
      });

      chev.addEventListener("click", (e) => {
        e.stopPropagation();
        ui.expanded[u.id] = !ui.expanded[u.id];
        saveUi();
        holder.classList.toggle("collapsed");
        chev.classList.toggle("open");
      });

      tree.appendChild(row);
      tree.appendChild(holder);
    });

    grp("附录");
    BOOK.back.forEach((b) => tree.appendChild(treeRow({ nav: `b/${b.id}`, title: b.title, sub: b.sub })));
  }

  function markActive(nav) {
    $$(".tree-row").forEach((r) => r.classList.toggle("active", r.dataset.nav === nav));
  }

  $("#tree").addEventListener("click", (e) => {
    const row = e.target.closest("[data-nav]");
    if (!row) return;
    navigate(row.dataset.nav);
    if (window.innerWidth <= 900) $("#sidebar").classList.remove("open");
  });

  /* ---------------- routing ---------------- */

  function parseRoute() {
    const parts = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
    const page = parts[2] === "p" && parts[3] ? Number(parts[3]) : null;
    if (parts[0] === "u") {
      const id = "u" + parts[1];
      return { kind: "unit", id, sec: parts[2] === "s" ? parts[3] : null, page };
    }
    if (parts[0] === "f") return { kind: "front", id: parts[1], sec: null, page };
    if (parts[0] === "b") return { kind: "back", id: parts[1], sec: null, page };
    return { kind: "unit", id: "u1", sec: null, page: null };
  }

  function navigate(nav) {
    if (location.hash === "#/" + nav) {
      render();
    } else {
      location.hash = "#/" + nav;
    }
  }

  function route() {
    const r = parseRoute();
    if (r.kind === "unit" && !unitById(r.id)) r.id = "u1";
    if (r.kind === "front" && !frontById(r.id)) r.id = "cover";
    if (r.kind === "back" && !backById(r.id)) r.id = "glosario";
    render(r);
  }

  /* ---------------- rendering ---------------- */

  function render(r = parseRoute()) {
    buildTree();
    markActive(
      r.kind === "unit" ? (r.sec ? `u/${unitById(r.id).num}/s/${r.sec}` : `u/${unitById(r.id).num}`)
        : r.kind === "front" ? `f/${r.id}` : `b/${r.id}`
    );
    updateProgress();

    const main = $("#main");
    const view = $("#view");
    if (r.kind === "unit") renderUnit(unitById(r.id), r.sec);
    else if (r.kind === "front") renderDoc(frontById(r.id), "前置内容");
    else renderDoc(backById(r.id), "附录");

    if (r.page) {
      setCur(r.page);
      requestAnimationFrame(() => {
        const el = document.getElementById("pg-" + r.page);
        if (el) el.scrollIntoView({ block: "start", behavior: "smooth" });
      });
    } else if (!r.sec) {
      main.scrollTop = 0;
    } else {
      requestAnimationFrame(() => {
        const card = document.getElementById("sec-" + r.sec);
        if (card) {
          card.classList.add("open");
          card.scrollIntoView({ block: "start", behavior: "smooth" });
        }
      });
    }
    if (!r.page) refreshCur();
    saveLast(r);
  }

  function saveLast(r) {
    ui.last = r;
    saveUi();
  }

  function updateProgress() {
    const n = BOOK.units.filter((u) => ui.done[u.id]).length;
    $("#doneCount").textContent = n;
    const ring = $("#progressRing");
    ring.querySelector("span").textContent = n;
    ring.style.background = `conic-gradient(var(--accent) ${(n / BOOK.units.length) * 100}% , var(--line) 0)`;
  }

  function unitPageLabel(u, p) {
    return `本课 ${p - u.pdfStart + 1} / ${u.pdfEnd - u.pdfStart + 1}`;
  }

  function pageFigure(p, nodeId, totalLabel) {
    const info = BOOK.pageInfo(p);
    const fig = document.createElement("figure");
    fig.className = "pg";
    fig.id = "pg-" + p;
    fig.innerHTML = `
      <div class="pg-left">
        <div class="pg-bar">
          <span class="pg-id">${esc(info.label)}</span>
          <span>${esc(totalLabel || "")}</span>
          <span class="spacer"></span>
          <button class="pg-btn pg-zoom">⤢ 放大</button>
        </div>
        <img class="pg-img" loading="lazy" src="pages/p${pad3(p)}.webp" alt="第 ${p} 页">
      </div>`;

    fig.querySelector(".pg-zoom").addEventListener("click", () => openLightbox(p));
    fig.querySelector(".pg-img").addEventListener("click", () => openLightbox(p));

    const slot = document.createElement("div");
    slot.className = "pg-note-slot";
    fig.appendChild(slot);
    if (window.NOTEBOOK) window.NOTEBOOK.mount(slot, p);
    return fig;
  }

  function renderUnit(u, focusSec) {
    const view = $("#view");
    const total = u.pdfEnd - u.pdfStart + 1;
    const printedStart = u.pdfStart - BOOK.meta.pdfOffset;
    const printedEnd = u.pdfEnd - BOOK.meta.pdfOffset;

    view.innerHTML = `
      <div class="unit-head">
        <div class="unit-watermark">${u.roman}</div>
        <div class="unit-kicker">UNIDAD ${u.roman} · LECCIÓN ${u.num}</div>
        <h1 class="unit-title">${esc(u.cn)}<span class="roman">${u.roman}</span></h1>
        <div class="unit-meta">
          <span>共 ${total} 页</span>
          <span>P.${printedStart} – P.${printedEnd}</span>
        </div>
        <button class="done-toggle" id="doneToggle"></button>
      </div>
      <div class="hr"></div>
      <div class="block-title"><h2>本课要点</h2><span class="en">PUNTOS CLAVE</span></div>
      <div class="sec-grid" id="secGrid"></div>
      <div class="block-title"><h2>课文与练习</h2><span class="en">TEXTO Y EJERCICIOS</span></div>
      <div class="pages" id="pages"></div>
      <div class="notes-box">
        <div class="notes-head">
          <span class="t">✎ 本课笔记</span>
          <span class="h">自动保存到本机 · 可导出</span>
        </div>
        <div class="toolbar" id="toolbar"></div>
        <div class="editor" id="editor" contenteditable="true"
             data-placeholder="在这里记笔记：语法点、例句、易错点…　支持加粗 / 高亮 / 列表"></div>
        <div class="notes-foot">
          <span id="noteMeta"></span>
          <span class="spacer"></span>
          <button class="link-btn" id="clearNote">清空本课笔记</button>
        </div>
      </div>`;

    // done toggle
    const dt = $("#doneToggle");
    const syncDone = () => {
      const on = !!ui.done[u.id];
      dt.classList.toggle("on", on);
      dt.textContent = on ? "✓ 已学完本课" : "○ 标记为已学完";
    };
    syncDone();
    dt.addEventListener("click", () => {
      ui.done[u.id] = !ui.done[u.id];
      saveUi();
      syncDone();
      updateProgress();
      buildTree();
      markActive(`u/${u.num}`);
    });

    // section cards
    const grid = $("#secGrid");
    const openSet = ui.openSec[u.id] || {};
    u.sections.forEach((s) => {
      if (!s.items.length) return;
      const card = document.createElement("div");
      card.className = "sec-card" + (openSet[s.key] || focusSec === s.key ? " open" : "");
      card.id = "sec-" + s.key;
      card.innerHTML = `
        <button class="sec-head">
          <span class="sec-dot" style="background:${SEC_COLORS[s.key] || "#999"}"></span>
          <span class="sec-label">${esc(s.label)}</span>
          <span class="sec-es">${esc(s.es)}</span>
          <span class="sec-chev">▶</span>
        </button>
        <div class="sec-body"><ul>${s.items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul></div>`;
      card.querySelector(".sec-head").addEventListener("click", () => {
        card.classList.toggle("open");
        ui.openSec[u.id] = ui.openSec[u.id] || {};
        ui.openSec[u.id][s.key] = card.classList.contains("open");
        saveUi();
      });
      grid.appendChild(card);
    });
    if (!grid.children.length) grid.innerHTML = `<div class="sec-empty">本课暂无要点</div>`;

    // pages
    const pages = $("#pages");
    for (let p = u.pdfStart; p <= u.pdfEnd; p++) {
      pages.appendChild(pageFigure(p, u.id, unitPageLabel(u, p)));
    }

    // notes editor
    const ed = $("#editor");
    const rec = nodeNotes(u.id);
    ed.innerHTML = rec.text || "";
    const meta = $("#noteMeta");
    const setMeta = () => {
      meta.textContent = rec.updated ? "最后编辑 " + new Date(rec.updated).toLocaleString("zh-CN") : "尚未记录";
    };
    setMeta();
    ed.addEventListener("input", () => {
      rec.text = ed.innerHTML;
      rec.updated = Date.now();
      setMeta();
      saveNotes();
    });

    const toolbar = $("#toolbar");
    const tools = [
      { label: "<b>B</b>", cmd: "bold", title: "加粗" },
      { label: "<i>I</i>", cmd: "italic", title: "斜体" },
      { label: "<u>U</u>", cmd: "underline", title: "下划线" },
      { label: "H", cmd: "formatBlock", arg: "H3", title: "小标题" },
      { label: "•", cmd: "insertUnorderedList", title: "无序列表" },
      { label: "1.", cmd: "insertOrderedList", title: "有序列表" },
      { label: "▮", cmd: "hiliteColor", arg: "#f2c14e", title: "高亮" },
      { label: "⌫", cmd: "removeFormat", title: "清除格式" },
    ];
    tools.forEach((t) => {
      const b = document.createElement("button");
      b.className = "tb";
      b.innerHTML = t.label;
      b.title = t.title;
      b.addEventListener("mousedown", (e) => e.preventDefault());
      b.addEventListener("click", () => {
        ed.focus();
        try {
          if (t.cmd === "hiliteColor") document.execCommand("hiliteColor", false, t.arg);
          else if (t.cmd === "formatBlock") document.execCommand("formatBlock", false, t.arg);
          else document.execCommand(t.cmd, false, null);
        } catch (e) {}
        ed.dispatchEvent(new Event("input"));
      });
      toolbar.appendChild(b);
    });

    $("#clearNote").addEventListener("click", () => {
      if (!confirm("清空本课笔记？（页面批注不受影响）")) return;
      ed.innerHTML = "";
      rec.text = "";
      rec.updated = Date.now();
      setMeta();
      saveNotes();
    });
  }

  function renderDoc(doc, kicker) {
    const view = $("#view");
    view.innerHTML = `
      <div class="doc-head">
        <div class="doc-kicker">${esc(kicker)} · ${esc(doc.sub)}</div>
        <h1 class="doc-title">${esc(doc.title)}</h1>
      </div>
      <div class="hr"></div>
      <div class="pages" id="pages"></div>`;
    const pages = $("#pages");
    doc.pages.forEach((p) => pages.appendChild(pageFigure(p, doc.id, "")));
  }

  /* ---------------- lightbox ---------------- */

  let lbPages = [];
  let lbIndex = 0;
  let lbScale = 1;
  let lbX = 0, lbY = 0;

  function openLightbox(p) {
    const r = parseRoute();
    if (r.kind === "unit") {
      const u = unitById(r.id);
      lbPages = [];
      for (let i = u.pdfStart; i <= u.pdfEnd; i++) lbPages.push(i);
    } else if (r.kind === "front") {
      lbPages = frontById(r.id).pages.slice();
    } else {
      lbPages = backById(r.id).pages.slice();
    }
    lbIndex = Math.max(0, lbPages.indexOf(p));
    lbScale = 1; lbX = 0; lbY = 0;
    $("#lightbox").hidden = false;
    showLb();
  }

  function showLb() {
    const p = lbPages[lbIndex];
    const info = BOOK.pageInfo(p);
    $("#lbImg").src = `pages/p${pad3(p)}.webp`;
    $("#lbImg").alt = info.label + " 原页";
    $("#lbLabel").textContent = info.label + (info.kind === "body" ? ` · 第 ${lbIndex + 1} / ${lbPages.length} 张` : "");
    applyLbTransform();
  }

  function applyLbTransform() {
    $("#lbImg").style.transform = `translate(${lbX}px, ${lbY}px) scale(${lbScale})`;
  }

  function closeLb() {
    $("#lightbox").hidden = true;
    lbScale = 1; lbX = 0; lbY = 0;
  }

  $("#lbClose").addEventListener("click", closeLb);
  $("#lbPrev").addEventListener("click", () => { if (lbIndex > 0) { lbIndex--; lbScale = 1; lbX = lbY = 0; showLb(); } });
  $("#lbNext").addEventListener("click", () => { if (lbIndex < lbPages.length - 1) { lbIndex++; lbScale = 1; lbX = lbY = 0; showLb(); } });
  $("#lbZoomIn").addEventListener("click", () => { lbScale = Math.min(4, lbScale + .25); applyLbTransform(); });
  $("#lbZoomOut").addEventListener("click", () => { lbScale = Math.max(.5, lbScale - .25); applyLbTransform(); });

  $("#lbStage").addEventListener("wheel", (e) => {
    e.preventDefault();
    lbScale = Math.min(4, Math.max(.5, lbScale + (e.deltaY < 0 ? .15 : -.15)));
    applyLbTransform();
  }, { passive: false });

  let drag = null;
  $("#lbStage").addEventListener("mousedown", (e) => {
    drag = { x: e.clientX, y: e.clientY, ox: lbX, oy: lbY };
    $("#lbStage").classList.add("dragging");
  });
  window.addEventListener("mousemove", (e) => {
    if (!drag) return;
    lbX = drag.ox + (e.clientX - drag.x);
    lbY = drag.oy + (e.clientY - drag.y);
    applyLbTransform();
  });
  window.addEventListener("mouseup", () => { drag = null; $("#lbStage").classList.remove("dragging"); });

  document.addEventListener("keydown", (e) => {
    if (!$("#lightbox").hidden) {
      if (e.key === "Escape") closeLb();
      if (e.key === "ArrowLeft" && lbIndex > 0) { lbIndex--; showLb(); }
      if (e.key === "ArrowRight" && lbIndex < lbPages.length - 1) { lbIndex++; showLb(); }
      return;
    }
    if (e.key === "/" && document.activeElement !== $("#search") && document.activeElement !== $("#pageInput")) {
      e.preventDefault();
      $("#search").focus();
    }
  });

  /* ---------------- search ---------------- */

  function plainText(html) {
    const d = document.createElement("div");
    d.innerHTML = html || "";
    return d.textContent || "";
  }

  function buildIndex() {
    const idx = [];
    BOOK.units.forEach((u) => {
      idx.push({ nav: `u/${u.num}`, label: `${u.cn}`, text: `第${u.num}课 第${u.num}課 UNIDAD ${u.roman} ${u.cn}`, sec: null });
      u.sections.forEach((s) => {
        s.items.forEach((it) => idx.push({ nav: `u/${u.num}/s/${s.key}`, label: `${u.cn} · ${s.label}`, text: it, sec: s.key }));
      });
    });
    BOOK.front.forEach((f) => idx.push({ nav: `f/${f.id}`, label: f.title, text: `${f.title} ${f.sub}`, sec: null }));
    BOOK.back.forEach((b) => idx.push({ nav: `b/${b.id}`, label: b.title, text: `${b.title} ${b.sub}`, sec: null }));

    Object.entries(notes).forEach(([id, rec]) => {
      const u = unitById(id);
      const f = frontById(id) || backById(id);
      const label = u ? `${u.cn} · 笔记` : f ? `${f.title} · 笔记` : id;
      const nav = u ? `u/${u.num}` : frontById(id) ? `f/${id}` : `b/${id}`;
      if (rec.text) idx.push({ nav, label, text: plainText(rec.text), sec: null });
      Object.entries(rec.pages || {}).forEach(([p, val]) => {
        if (val) idx.push({ nav, label: `${label} · P.${p}`, text: val, sec: null });
      });
    });
    return idx;
  }

  const inp = $("#search");
  const results = $("#searchResults");

  function runSearch(q) {
    const query = q.trim().toLowerCase();
    if (query.length < 1) { results.hidden = true; results.innerHTML = ""; return; }
    const idx = buildIndex();
    const hits = [];
    for (const it of idx) {
      const pos = it.text.toLowerCase().indexOf(query);
      if (pos >= 0) {
        const start = Math.max(0, pos - 14);
        const snippet = (start > 0 ? "…" : "") + it.text.slice(start, pos + query.length + 34) + "…";
        hits.push({ ...it, snippet });
        if (hits.length >= 24) break;
      }
    }
    results.hidden = false;
    if (!hits.length) {
      results.innerHTML = `<div class="sr-empty">没有找到「${esc(q)}」</div>`;
      return;
    }
    results.innerHTML = hits.map((h, i) =>
      `<div class="sr-item" data-nav="${h.nav}" data-i="${i}">${esc(h.label)}<small>${esc(h.snippet)}</small></div>`
    ).join("");
  }

  inp.addEventListener("input", () => runSearch(inp.value));
  inp.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { results.hidden = true; inp.blur(); }
    if (e.key === "Enter") {
      const first = results.querySelector(".sr-item");
      if (first) { first.click(); }
    }
  });
  results.addEventListener("click", (e) => {
    const item = e.target.closest(".sr-item");
    if (!item) return;
    inp.value = "";
    results.hidden = true;
    navigate(item.dataset.nav);
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".search-wrap")) results.hidden = true;
  });

  /* ---------------- export / import ---------------- */

  function htmlToMd(html) {
    const root = document.createElement("div");
    root.innerHTML = html || "";
    const out = [];

    function walk(node, prefix = "") {
      if (node.nodeType === 3) {
        out.push(node.nodeValue.replace(/\s+/g, " "));
        return;
      }
      if (node.nodeType !== 1) return;
      const tag = node.tagName.toLowerCase();
      if (tag === "br") { out.push("\n"); return; }
      if (tag === "h3") { out.push("\n### "); node.childNodes.forEach((c) => walk(c)); out.push("\n"); return; }
      if (tag === "strong" || tag === "b") { out.push("**"); node.childNodes.forEach((c) => walk(c)); out.push("**"); return; }
      if (tag === "em" || tag === "i") { out.push("*"); node.childNodes.forEach((c) => walk(c)); out.push("*"); return; }
      if (tag === "u") { out.push("<u>"); node.childNodes.forEach((c) => walk(c)); out.push("</u>"); return; }
      if (tag === "mark") { out.push("=="); node.childNodes.forEach((c) => walk(c)); out.push("=="); return; }
      if (tag === "li") { out.push("\n- "); node.childNodes.forEach((c) => walk(c)); return; }
      if (tag === "ul" || tag === "ol") { out.push("\n"); node.childNodes.forEach((c) => walk(c)); out.push("\n"); return; }
      if (tag === "div" || tag === "p") { out.push("\n"); node.childNodes.forEach((c) => walk(c)); return; }
      node.childNodes.forEach((c) => walk(c));
    }

    root.childNodes.forEach((c) => walk(c));
    return out.join("").replace(/\n{3,}/g, "\n\n").trim();
  }

  $("#exportBtn").addEventListener("click", async () => {
    const nb = await window.NOTEBOOK.allTexts();
    const lines = [];
    lines.push(`# ${BOOK.meta.title} ${BOOK.meta.volume} · 学习笔记`);
    lines.push("");
    lines.push(`> ${BOOK.meta.authors}｜${BOOK.meta.edition}`);
    lines.push(`> 导出时间：${new Date().toLocaleString("zh-CN")}`);
    lines.push("");

    const pageNotes = (pages) => pages.filter((p) => nb[String(p)] && nb[String(p)].trim());
    const emitPages = (pages) => {
      pageNotes(pages).forEach((p) => {
        lines.push("", `### ${BOOK.pageInfo(p).label}`, "", nb[String(p)]);
      });
    };

    BOOK.front.forEach((f) => {
      const rec = notes[f.id] || {};
      const md = htmlToMd(rec.text || "");
      const ps = pageNotes(f.pages);
      if (!md && !ps.length) return;
      lines.push(`## ${f.title}（${f.sub}）`);
      if (md) lines.push("", md);
      emitPages(f.pages);
      lines.push("");
    });

    BOOK.units.forEach((u) => {
      const rec = notes[u.id] || {};
      const md = htmlToMd(rec.text || "");
      const pages = [];
      for (let p = u.pdfStart; p <= u.pdfEnd; p++) pages.push(p);
      const ps = pageNotes(pages);
      const done = ui.done[u.id] ? " ✓" : "";
      if (!md && !ps.length && !done) return;
      lines.push(`## ${u.cn} · UNIDAD ${u.roman}${done}`);
      if (md) lines.push("", md);
      emitPages(pages);
      lines.push("");
    });

    BOOK.back.forEach((b) => {
      const rec = notes[b.id] || {};
      const md = htmlToMd(rec.text || "");
      const ps = pageNotes(b.pages);
      if (!md && !ps.length) return;
      lines.push(`## ${b.title}（${b.sub}）`);
      if (md) lines.push("", md);
      emitPages(b.pages);
      lines.push("");
    });

    const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `现代西班牙语1-学习笔记-${new Date().toISOString().slice(0, 10)}.md`;
    a.click();
    URL.revokeObjectURL(a.href);
  });

  $("#backupBtn").addEventListener("click", async () => {
    const pageNotes = await window.NOTEBOOK.allTexts();
    const payload = { app: "ems1-study", exportedAt: new Date().toISOString(), notes, pageNotes, ui: { done: ui.done } };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `现代西班牙语1-笔记备份-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  });

  $("#importBtn").addEventListener("click", () => $("#importFile").click());
  $("#importFile").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const fr = new FileReader();
    fr.onload = () => {
      try {
        const data = JSON.parse(fr.result);
        if (!confirm("导入会覆盖当前全部笔记，继续？")) return;
        notes = data.notes || {};
        if (data.ui && data.ui.done) ui.done = data.ui.done;
        saveUi();
        localStorage.setItem(LS_NOTES, JSON.stringify(notes));
        if (data.pageNotes && window.NOTEBOOK) {
          Object.entries(data.pageNotes).forEach(([p, t]) => window.NOTEBOOK.setText(p, t));
        }
        render();
        alert("笔记已导入。");
      } catch (err) {
        alert("文件格式不正确。");
      }
      e.target.value = "";
    };
    fr.readAsText(file);
  });

  /* ---------------- misc ---------------- */

  /* ---------------- 当前页 / 跳页 ---------------- */

  function setCur(p) {
    const el = $("#curPage");
    if (!el) return;
    const info = p ? BOOK.pageInfo(p) : null;
    el.textContent = info ? info.label : "P.—";
    el.title = info
      ? info.kind === "body" ? `书上第 ${info.printed} 页 · PDF 第 ${p} 页` : `${info.label} · PDF 第 ${p} 页`
      : "当前页";
  }

  function refreshCur() {
    const figs = $$("#view .pg");
    if (!figs.length) { setCur(null); return; }
    const mtop = $("#main").getBoundingClientRect().top + 56;
    let cur = figs[0];
    for (const f of figs) {
      if (f.getBoundingClientRect().bottom > mtop) { cur = f; break; }
    }
    setCur(Number(String(cur.id).replace("pg-", "")));
  }

  function jumpToPdf(p) {
    const u = BOOK.units.find((x) => p >= x.pdfStart && p <= x.pdfEnd);
    const f = u ? null : BOOK.front.find((x) => x.pages.indexOf(p) >= 0);
    const b = u || f ? null : BOOK.back.find((x) => x.pages.indexOf(p) >= 0);
    const nav = u ? `u/${u.num}` : f ? `f/${f.id}` : b ? `b/${b.id}` : null;
    if (!nav) return;
    const target = `#/${nav}/p/${p}`;
    if (location.hash === target) render();
    else location.hash = target;
  }

  const jumpInput = $("#pageInput");
  if (jumpInput) {
    const DEFAULT_TIP = jumpInput.title;
    const doJump = () => {
      const raw = jumpInput.value.trim();
      if (!raw) return;
      const pdf = BOOK.pdfOf(raw);
      if (!pdf) {
        jumpInput.classList.add("err");
        jumpInput.title = `没有「${raw}」这一页，请输入书上页码 1–289`;
        setTimeout(() => {
          jumpInput.classList.remove("err");
          jumpInput.title = DEFAULT_TIP;
        }, 1500);
        return;
      }
      jumpInput.value = "";
      jumpInput.blur();
      jumpToPdf(pdf);
    };
    jumpInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); doJump(); }
      else if (e.key === "Escape") { jumpInput.value = ""; jumpInput.blur(); }
    });
  }

  const mainEl = $("#main");
  if (mainEl) {
    let ticking = false;
    mainEl.addEventListener("scroll", () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => { ticking = false; refreshCur(); });
    }, { passive: true });
  }

  $("#sidebarToggle").addEventListener("click", () => $("#sidebar").classList.toggle("open"));

  window.addEventListener("hashchange", route);
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (ui.theme === "auto") applyTheme();
  });

  applyTheme();
  route();
})();
