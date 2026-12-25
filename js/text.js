(() => {
  "use strict";

  const BOOK = window.BOOK;
  const TEXTDATA = window.TEXTDATA || { pages: {} };
  const PAGES = TEXTDATA.pages || {};
  const LEX = window.LEX || null;

  const LS_UI = "ems1.textui.v1";

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pad3 = (n) => String(n).padStart(3, "0");

  const load = (k, d) => {
    try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; }
  };

  let ui = load(LS_UI, { theme: "auto", expanded: {}, font: "normal", leftMode: "text", hideBlank: false });

  const unitById = (id) => BOOK.units.find((u) => u.id === id) || null;
  const frontById = (id) => BOOK.front.find((f) => f.id === id) || null;
  const backById = (id) => BOOK.back.find((b) => b.id === id) || null;

  const pageText = (p) => (PAGES[String(p)] || []).map(([, t]) => t).join("\n");

  const saveUi = () => localStorage.setItem(LS_UI, JSON.stringify(ui));

  /* ---------- 词典反查与点击小窗 ---------- */

  const lemmaExact = new Map();
  const lemmaFold = new Map();
  if (LEX && window.WORDS && Array.isArray(window.WORDS.list)) {
    window.WORDS.list.forEach((w) => {
      if (w.formOf) return;
      const k = LEX.norm(w.lemma);
      if (k && !lemmaExact.has(k)) lemmaExact.set(k, w.id);
      const fk = LEX.fold(w.lemma);
      if (fk && !lemmaFold.has(fk)) lemmaFold.set(fk, w.id);
    });
  }

  function resolveWord(surface) {
    if (!LEX || !surface) return null;
    const raw = LEX.norm(surface);
    let id = null;

    // 1. 精确原形命中
    if (lemmaExact.has(raw)) id = lemmaExact.get(raw);
    // 2. 精确词形命中（如 hablamos -> hablar）
    if (!id) {
      const hit = LEX.findFormHit(surface);
      if (hit && hit.ids && hit.ids.length) id = hit.ids[0];
    }
    // 3. 去重音兜底（OCR 偶发丢重音）
    if (!id) {
      const fk = LEX.fold(surface);
      if (fk && lemmaFold.has(fk)) id = lemmaFold.get(fk);
    }
    if (!id) return null;

    let w = LEX.byId.get(id);
    if (w && w.formOf && LEX.byId.get(w.formOf)) {
      w = LEX.byId.get(w.formOf);
    }
    return w || null;
  }

  const WORD_RE = /[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+/g;
  const SINGLE_OK = new Set(["a", "y", "o", "e", "u"]);

  function buildInteractiveHtml(rawText) {
    if (!rawText) return "";
    let out = "";
    let last = 0;
    WORD_RE.lastIndex = 0;
    let m;
    while ((m = WORD_RE.exec(rawText))) {
      if (m.index > last) out += esc(rawText.slice(last, m.index));
      const tok = m[0];
      const low = tok.toLowerCase();
      if (tok.length === 1 && !SINGLE_OK.has(low)) {
        out += esc(tok);
      } else {
        const w = resolveWord(tok);
        const cls = w ? "tx-w known" : "tx-w";
        const widAttr = w ? ` data-wid="${esc(w.id)}"` : "";
        out += `<span class="${cls}" data-word="${esc(tok)}"${widAttr}>${esc(tok)}</span>`;
      }
      last = m.index + tok.length;
    }
    if (last < rawText.length) out += esc(rawText.slice(last));
    return out;
  }

  let popEl = null;
  let popBackdrop = null;
  let activeWordEl = null;

  function closeWordPop() {
    if (popEl) popEl.hidden = true;
    if (popBackdrop) popBackdrop.hidden = true;
    if (activeWordEl) {
      activeWordEl.classList.remove("active");
      activeWordEl = null;
    }
  }

  function ensureWordPop() {
    if (popEl) return popEl;
    popBackdrop = document.createElement("div");
    popBackdrop.className = "tx-pop-mask";
    popBackdrop.hidden = true;
    popBackdrop.addEventListener("click", closeWordPop);
    document.body.appendChild(popBackdrop);

    popEl = document.createElement("div");
    popEl.id = "wordPop";
    popEl.className = "tx-pop";
    popEl.hidden = true;
    popEl.setAttribute("role", "dialog");
    document.body.appendChild(popEl);
    return popEl;
  }

  function mdPlainInline(raw) {
    return esc(raw || "")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\*([^*]+)\*/g, "<em>$1</em>")
      .replace(/`([^`]+)`/g, '<code class="wn-code">$1</code>');
  }

  function openWordPop(el) {
    const surface = el.dataset.word || el.textContent.trim();
    const wid = el.dataset.wid || "";
    const w = (wid && LEX && LEX.byId.get(wid)) || resolveWord(surface);
    const pop = ensureWordPop();

    if (activeWordEl && activeWordEl !== el) activeWordEl.classList.remove("active");
    activeWordEl = el;
    el.classList.add("active");

    const lemma = w ? (w.display || w.lemma) : surface;
    const isInflected = w && LEX && LEX.norm(surface) !== LEX.norm(w.lemma);
    const senses = (w && w.senses) || [];
    const wn = w && LEX ? LEX.noteOf(w) : null;

    const sensesHtml = senses.length
      ? `<ol class="tx-pop-senses">${senses.slice(0, 4).map((s) =>
          `<li>${esc(s.zh || "释义待补")}</li>`).join("")}</ol>`
      : `<div class="tx-pop-empty">${w ? "词典暂无中文释义，可点下方查看详情或出现页。" : "词典未直接收录该词形，可听读音或去单词库搜索。"}</div>`;

    const morphHtml = wn && wn.m
      ? `<div class="tx-pop-morph"><span>形态：</span>${mdPlainInline(wn.m)}</div>`
      : "";

    const firstEx = wn && ((Array.isArray(wn.exs) && wn.exs[0]) || wn.ex);
    const exHtml = firstEx && firstEx.es
      ? `<div class="tx-pop-ex">
          <div class="tx-pop-ex-row">
            <span class="tx-pop-ex-es">${mdPlainInline(firstEx.es)}</span>
            <button type="button" class="spk-btn tx-pop-ex-spk" data-speak="${esc(firstEx.es.replace(/\*\*/g, ""))}" title="听例句">🔊</button>
          </div>
          ${firstEx.zh ? `<div class="tx-pop-ex-zh">${esc(firstEx.zh)}</div>` : ""}
        </div>`
      : "";

    const detailHref = w && LEX ? LEX.hrefToWord(w.id) : `words.html#/q/${encodeURIComponent(surface)}`;
    const detailLabel = w ? "查看单词详情 ›" : "去单词库搜索 ›";

    pop.innerHTML = `
      <div class="tx-pop-head">
        <div class="tx-pop-title">
          <strong class="tx-pop-lemma">${esc(lemma)}</strong>
          ${w && w.pos ? `<span class="tx-pop-pos">${esc(w.pos)}</span>` : ""}
          ${isInflected ? `<span class="tx-pop-form">文中：${esc(surface)}</span>` : ""}
        </div>
        <div class="tx-pop-hact">
          <button type="button" class="btn ghost tx-pop-spk" id="txPopSpk" data-speak="${esc(surface)}" title="听读音">🔊 读音</button>
          <button type="button" class="tx-pop-close" id="txPopClose" aria-label="关闭">✕</button>
        </div>
      </div>
      <div class="tx-pop-body">
        ${sensesHtml}
        ${morphHtml}
        ${exHtml}
      </div>
      <div class="tx-pop-foot">
        ${isInflected ? `<button type="button" class="btn ghost tx-pop-spk-base" data-speak="${esc(lemma)}" title="听原形读音">🔊 原形 ${esc(lemma)}</button>` : "<span></span>"}
        <a class="btn tx-pop-go" href="${detailHref}">${detailLabel}</a>
      </div>`;

    pop.hidden = false;
    const isMobile = window.innerWidth <= 640;
    popBackdrop.hidden = !isMobile;

    if (isMobile) {
      pop.style.left = "";
      pop.style.top = "";
    } else {
      const rect = el.getBoundingClientRect();
      const pw = Math.min(360, window.innerWidth - 24);
      pop.style.width = pw + "px";
      const ph = pop.offsetHeight || 220;
      let left = rect.left;
      if (left + pw > window.innerWidth - 12) left = window.innerWidth - pw - 12;
      if (left < 12) left = 12;
      let top = rect.bottom + 8;
      if (top + ph > window.innerHeight - 12) {
        top = Math.max(12, rect.top - ph - 8);
      }
      pop.style.left = Math.round(left) + "px";
      pop.style.top = Math.round(top) + "px";
    }

    const spkBtn = pop.querySelector("#txPopSpk");
    if (spkBtn && LEX) spkBtn.addEventListener("click", () => LEX.speak(spkBtn.dataset.speak, spkBtn));
    pop.querySelector("#txPopClose").addEventListener("click", closeWordPop);
    pop.querySelectorAll("[data-speak]").forEach((btn) => {
      if (btn === spkBtn) return;
      btn.addEventListener("click", () => LEX && LEX.speak(btn.dataset.speak, btn));
    });
  }

  document.addEventListener("click", (e) => {
    const wEl = e.target.closest(".tx-w");
    if (wEl) {
      e.stopPropagation();
      openWordPop(wEl);
      return;
    }
    if (popEl && !popEl.hidden && !e.target.closest("#wordPop")) {
      closeWordPop();
    }
  });

  /* ---------- theme / font ---------- */

  function applyTheme() {
    const t = ui.theme || "auto";
    const dark = t === "dark" || (t === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
    $("#themeBtn").textContent = t === "auto" ? "◐" : t === "dark" ? "☾" : "☀";
  }

  function applyLayout() {
    document.body.classList.toggle("tx-small", ui.font === "small");
    document.body.classList.toggle("tx-large", ui.font === "large");
  }

  $("#themeBtn").addEventListener("click", () => {
    ui.theme = ui.theme === "auto" ? "light" : ui.theme === "light" ? "dark" : "auto";
    saveUi(); applyTheme();
  });

  /* ---------- tree ---------- */

  function treeRow(nav, title, sub, unit) {
    const row = document.createElement("div");
    row.className = "tree-row" + (unit ? " unit" : "");
    row.dataset.nav = nav;
    row.setAttribute("role", "button");
    row.tabIndex = 0;
    row.innerHTML = `<span class="tr-dot"></span><span class="tr-title">${esc(title)}${sub ? `<small>${esc(sub)}</small>` : ""}</span>`;
    row.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); row.click(); } });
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
    BOOK.front.forEach((f) => tree.appendChild(treeRow(`f/${f.id}`, f.title, f.sub)));

    grp("课文 · UNIDADES");
    BOOK.units.forEach((u) => {
      const row = treeRow(`u/${u.num}`, u.cn, `UNIDAD ${u.roman}`, true);
      const chev = document.createElement("span");
      chev.className = "tr-chev" + (ui.expanded[u.id] ? " open" : "");
      chev.textContent = "▶";
      row.insertBefore(chev, row.firstChild);

      const holder = document.createElement("div");
      holder.className = "tree-children" + (ui.expanded[u.id] ? "" : " collapsed");
      // 本课页数
      const cnt = document.createElement("div");
      cnt.className = "tree-row sub-row tx-count";
      cnt.innerHTML = `<span class="tr-title">${u.pdfEnd - u.pdfStart + 1} 页文字</span>`;

      chev.addEventListener("click", (e) => {
        e.stopPropagation();
        ui.expanded[u.id] = !ui.expanded[u.id];
        saveUi();
        holder.classList.toggle("collapsed");
        chev.classList.toggle("open");
      });
      holder.appendChild(cnt);
      tree.appendChild(row);
      tree.appendChild(holder);
    });

    grp("附录");
    BOOK.back.forEach((b) => tree.appendChild(treeRow(`b/${b.id}`, b.title, b.sub)));
  }

  function markActive(nav) {
    $$(".tree-row").forEach((r) => r.classList.toggle("active", r.dataset.nav === nav));
  }

  $("#tree").addEventListener("click", (e) => {
    const row = e.target.closest("[data-nav]");
    if (!row) return;
    navigate(row.dataset.nav);
    if (innerWidth <= 900) $("#sidebar").classList.remove("open");
  });

  /* ---------- routing ---------- */

  function parseRoute() {
    const parts = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
    if (parts[0] === "u") {
      return { kind: "unit", id: "u" + parts[1], page: parts[2] === "p" ? Number(parts[3]) : null };
    }
    if (parts[0] === "f") return { kind: "front", id: parts[1], page: parts[2] === "p" ? Number(parts[3]) : null };
    if (parts[0] === "b") return { kind: "back", id: parts[1], page: parts[2] === "p" ? Number(parts[3]) : null };
    return { kind: "unit", id: "u1", page: null };
  }

  function navigate(nav) {
    if (location.hash === "#/" + nav) render();
    else location.hash = "#/" + nav;
  }

  function route() {
    const r = parseRoute();
    if (r.kind === "unit" && !unitById(r.id)) r.id = "u1";
    if (r.kind === "front" && !frontById(r.id)) r.id = "cover";
    if (r.kind === "back" && !backById(r.id)) r.id = "glosario";
    render(r);
  }

  /* ---------- rendering ---------- */

  function updateStat() {
    const n = Object.keys(PAGES).length;
    $("#txStat").textContent = n ? `共 ${n} / 305 页 · 点词查释义听读音` : "文字加载中…";
  }

  function render(r = parseRoute()) {
    buildTree();
    updateStat();
    markActive(r.kind === "unit" ? `u/${unitById(r.id).num}` : r.kind === "front" ? `f/${r.id}` : `b/${r.id}`);

    if (r.kind === "unit") renderUnit(unitById(r.id), r.page);
    else if (r.kind === "front") renderDoc(frontById(r.id), "前置内容", r.page);
    else renderDoc(backById(r.id), "附录", r.page);

    if (r.page) {
      setCur(r.page);
      requestAnimationFrame(() => {
        const el = document.getElementById("tp-" + r.page);
        if (el) {
          el.classList.add("target");
          el.scrollIntoView({ block: "start", behavior: "smooth" });
        }
      });
    } else {
      $("#main").scrollTop = 0;
      refreshCur();
    }
  }

  function pageBlock(p, totalLabel, blankAllowed = true) {
    const text = pageText(p);
    if (!text && ui.hideBlank) return null;

    const sec = document.createElement("section");
    sec.className = "tx-page" + (!text ? " blank" : "");
    sec.id = "tp-" + p;

    const info = BOOK.pageInfo(p);

    sec.innerHTML = `
      <div class="tx-phead">
        <span class="pid">${esc(info.label)}</span>
        <span>${esc(totalLabel || "")}</span>
        <span class="spacer"></span>
        <button class="tx-zoom">看原页</button>
      </div>
      <div class="tx-body">
        <div class="tx-content"></div>
        <div class="tx-note-slot"></div>
      </div>`;

    const content = sec.querySelector(".tx-content");
    const mode = ui.leftMode === "pdf" ? "pdf" : "text";

    if (mode === "pdf") {
      const img = document.createElement("img");
      img.className = "tx-pageimg";
      img.loading = "lazy";
      img.src = `pages/p${pad3(p)}.webp`;
      img.alt = `第 ${p} 页`;
      img.addEventListener("click", () => openLightbox(p));
      content.appendChild(img);
    } else {
      const box = document.createElement("div");
      box.className = "tx-text tx-readonly";
      if (text) {
        box.innerHTML = buildInteractiveHtml(text);
      } else {
        box.innerHTML = '<span class="tx-empty-page">（本页无正文文字，可点右上角「看原页」查看扫描页）</span>';
      }
      content.appendChild(box);
    }

    sec.querySelector(".tx-zoom").addEventListener("click", () => openLightbox(p));

    const slot = sec.querySelector(".tx-note-slot");
    if (window.NOTEBOOK) window.NOTEBOOK.mount(slot, p);
    return sec;
  }

  function renderUnit(u, page) {
    const total = u.pdfEnd - u.pdfStart + 1;
    const printedStart = u.pdfStart - BOOK.meta.pdfOffset;
    const printedEnd = u.pdfEnd - BOOK.meta.pdfOffset;

    $("#view").innerHTML = `
      <div class="tx-head">
        <div class="tx-kicker">UNIDAD ${u.roman} · LECCIÓN ${u.num}</div>
        <h1 class="tx-title">${esc(u.cn)}<span>${u.roman}</span></h1>
        <div class="tx-meta">
          <span>${total} 页</span>
          <span>P.${printedStart} – P.${printedEnd}</span>
        </div>
      </div>
      <div class="tx-toolbar">
        <button id="fontSmall">A−</button>
        <button id="fontNormal">A</button>
        <button id="fontLarge">A+</button>
        <span class="sep"></span>
        <button id="modeText" class="${ui.leftMode === "pdf" ? "" : "on"}">左栏：文字</button>
        <button id="modePdf" class="${ui.leftMode === "pdf" ? "on" : ""}">原页</button>
        <button id="toggleBlank">${ui.hideBlank ? "显示空白页" : "隐藏空白页"}</button>
        <span class="sep"></span>
        <button id="exportUnit">导出本课</button>
        <span class="hint">点击任意西语单词查释义与读音；右侧笔记两版共享</span>
      </div>
      <div id="txPages"></div>`;

    const holder = $("#txPages");
    for (let p = u.pdfStart; p <= u.pdfEnd; p++) {
      const b = pageBlock(p, `本课 ${p - u.pdfStart + 1}/${total}`);
      if (b) holder.appendChild(b);
    }

    $("#fontSmall").addEventListener("click", () => { ui.font = "small"; saveUi(); applyLayout(); });
    $("#fontNormal").addEventListener("click", () => { ui.font = "normal"; saveUi(); applyLayout(); });
    $("#fontLarge").addEventListener("click", () => { ui.font = "large"; saveUi(); applyLayout(); });
    $("#modeText").addEventListener("click", () => { ui.leftMode = "text"; saveUi(); renderUnit(u, null); });
    $("#modePdf").addEventListener("click", () => { ui.leftMode = "pdf"; saveUi(); renderUnit(u, null); });
    $("#toggleBlank").addEventListener("click", () => { ui.hideBlank = !ui.hideBlank; saveUi(); renderUnit(u, null); });
    $("#exportUnit").addEventListener("click", () => exportMarkdown([u]));
  }

  function renderDoc(doc, kicker, page) {
    $("#view").innerHTML = `
      <div class="tx-head">
        <div class="tx-kicker">${esc(kicker)} · ${esc(doc.sub)}</div>
        <h1 class="tx-title">${esc(doc.title)}</h1>
      </div>
      <div id="txPages"></div>`;
    const holder = $("#txPages");
    doc.pages.forEach((p) => {
      const b = pageBlock(p, "");
      if (b) holder.appendChild(b);
    });
  }

  /* ---------- lightbox ---------- */

  let lbPages = [], lbIndex = 0, lbScale = 1, lbX = 0, lbY = 0;

  function openLightbox(p) {
    const r = parseRoute();
    if (r.kind === "unit") {
      const u = unitById(r.id);
      lbPages = [];
      for (let i = u.pdfStart; i <= u.pdfEnd; i++) lbPages.push(i);
    } else if (r.kind === "front") lbPages = frontById(r.id).pages.slice();
    else lbPages = backById(r.id).pages.slice();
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
    $("#lbImg").style.transform = `translate(${lbX}px,${lbY}px) scale(${lbScale})`;
  }

  function closeLb() { $("#lightbox").hidden = true; lbScale = 1; lbX = 0; lbY = 0; }

  $("#lbClose").addEventListener("click", closeLb);
  $("#lbPrev").addEventListener("click", () => { if (lbIndex > 0) { lbIndex--; lbScale = 1; lbX = lbY = 0; showLb(); } });
  $("#lbNext").addEventListener("click", () => { if (lbIndex < lbPages.length - 1) { lbIndex++; lbScale = 1; lbX = lbY = 0; showLb(); } });
  $("#lbZoomIn").addEventListener("click", () => { lbScale = Math.min(4, lbScale + .25); showLb(); });
  $("#lbZoomOut").addEventListener("click", () => { lbScale = Math.max(.5, lbScale - .25); showLb(); });
  $("#lbStage").addEventListener("wheel", (e) => {
    e.preventDefault();
    lbScale = Math.min(4, Math.max(.5, lbScale + (e.deltaY < 0 ? .15 : -.15)));
    showLb();
  }, { passive: false });

  let drag = null;
  $("#lbStage").addEventListener("mousedown", (e) => { drag = { x: e.clientX, y: e.clientY, ox: lbX, oy: lbY }; });
  window.addEventListener("mousemove", (e) => {
    if (!drag) return;
    lbX = drag.ox + e.clientX - drag.x;
    lbY = drag.oy + e.clientY - drag.y;
    $("#lbImg").style.transform = `translate(${lbX}px,${lbY}px) scale(${lbScale})`;
  });
  window.addEventListener("mouseup", () => { drag = null; });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && popEl && !popEl.hidden) {
      closeWordPop();
      return;
    }
    if (!$("#lightbox").hidden) {
      if (e.key === "Escape") closeLb();
      if (e.key === "ArrowLeft" && lbIndex > 0) { lbIndex--; showLb(); }
      if (e.key === "ArrowRight" && lbIndex < lbPages.length - 1) { lbIndex++; showLb(); }
      return;
    }
    if (e.key === "/" && document.activeElement !== $("#search") && document.activeElement !== $("#pageInput")) { e.preventDefault(); $("#search").focus(); }
  });

  /* ---------- search ---------- */

  const searchIdx = [];
  function buildIndex() {
    searchIdx.length = 0;
    BOOK.units.forEach((u) => {
      for (let p = u.pdfStart; p <= u.pdfEnd; p++) {
        const t = pageText(p);
        if (t && t.trim()) searchIdx.push({ nav: `u/${u.num}/p/${p}`, label: `${u.cn} · P.${p}`, text: t });
      }
    });
    BOOK.front.forEach((f) => f.pages.forEach((p) => {
      const t = pageText(p);
      if (t && t.trim()) searchIdx.push({ nav: `f/${f.id}/p/${p}`, label: `${f.title} · P.${p}`, text: t });
    }));
    BOOK.back.forEach((b) => b.pages.forEach((p) => {
      const t = pageText(p);
      if (t && t.trim()) searchIdx.push({ nav: `b/${b.id}/p/${p}`, label: `${b.title} · P.${p}`, text: t });
    }));
  }

  const inp = $("#search"), results = $("#searchResults");

  function runSearch(q) {
    const query = q.trim().toLowerCase();
    if (!query) { results.hidden = true; return; }
    buildIndex();
    const hits = [];
    for (const it of searchIdx) {
      const pos = it.text.toLowerCase().indexOf(query);
      if (pos >= 0) {
        const s = Math.max(0, pos - 12);
        const snippet = (s > 0 ? "…" : "") + it.text.slice(s, pos + query.length + 40).replace(/\s+/g, " ") + "…";
        hits.push({ ...it, snippet });
        if (hits.length >= 22) break;
      }
    }
    results.hidden = false;
    if (!hits.length) { results.innerHTML = `<div class="sr-empty">没有找到「${esc(q)}」</div>`; return; }
    results.innerHTML = hits.map((h) => `<div class="sr-item" data-nav="${h.nav}">${esc(h.label)}<small>${esc(h.snippet)}</small></div>`).join("");
  }

  inp.addEventListener("input", () => runSearch(inp.value));
  inp.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { results.hidden = true; inp.blur(); }
    if (e.key === "Enter") { const f = results.querySelector(".sr-item"); if (f) f.click(); }
  });
  results.addEventListener("click", (e) => {
    const it = e.target.closest(".sr-item");
    if (!it) return;
    inp.value = ""; results.hidden = true;
    navigate(it.dataset.nav);
  });
  document.addEventListener("click", (e) => { if (!e.target.closest(".search-wrap")) results.hidden = true; });

  /* ---------- export / backup ---------- */

  function exportMarkdown(units) {
    const out = [];
    out.push(`# ${BOOK.meta.title} ${BOOK.meta.volume} · 文字版`);
    out.push("");
    out.push(`> 导出时间：${new Date().toLocaleString("zh-CN")}　（OCR 文字，可编辑）`);
    out.push("");

    const emitDoc = (title, sub, pages) => {
      out.push(`## ${title}（${sub}）`, "");
      pages.forEach((p) => {
        const t = pageText(p);
        out.push(`### ${BOOK.pageInfo(p).label}`, "", t || "（无文字）", "");
      });
    };

    if (!units) {
      BOOK.front.forEach((f) => emitDoc(f.title, f.sub, f.pages));
      BOOK.units.forEach((u) => {
        out.push(`## ${u.cn} · UNIDAD ${u.roman}`, "");
        for (let p = u.pdfStart; p <= u.pdfEnd; p++) {
          const t = pageText(p);
          out.push(`### ${BOOK.pageInfo(p).label}`, "", t || "（无文字）", "");
        }
      });
      BOOK.back.forEach((b) => emitDoc(b.title, b.sub, b.pages));
    } else {
      units.forEach((u) => {
        out.push(`## ${u.cn} · UNIDAD ${u.roman}`, "");
        for (let p = u.pdfStart; p <= u.pdfEnd; p++) {
          const t = pageText(p);
          out.push(`### ${BOOK.pageInfo(p).label}`, "", t || "（无文字）", "");
        }
      });
    }

    const blob = new Blob([out.join("\n")], { type: "text/markdown;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `现代西班牙语1-文字版-${new Date().toISOString().slice(0, 10)}.md`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const exportBtn = $("#exportBtn");
  if (exportBtn) exportBtn.addEventListener("click", () => exportMarkdown(null));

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
    const figs = $$("#view .tx-page");
    if (!figs.length) { setCur(null); return; }
    const mtop = $("#main").getBoundingClientRect().top + 56;
    let cur = figs[0];
    for (const f of figs) {
      if (f.getBoundingClientRect().bottom > mtop) { cur = f; break; }
    }
    setCur(Number(String(cur.id).replace("tp-", "")));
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
      if (popEl && !popEl.hidden && window.innerWidth > 640) closeWordPop();
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => { ticking = false; refreshCur(); });
    }, { passive: true });
  }

  $("#sidebarToggle").addEventListener("click", () => $("#sidebar").classList.toggle("open"));
  window.addEventListener("hashchange", route);
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { if (ui.theme === "auto") applyTheme(); });

  applyTheme();
  applyLayout();
  route();
})();
