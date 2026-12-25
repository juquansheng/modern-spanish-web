/* 单词查询主逻辑（words.html）
 * 依赖：data.js / words.js / word_index.js / points_data.js / lex_core.js
 */
(() => {
  "use strict";

  const LEX = window.LEX;
  const BOOK = window.BOOK;
  const ED = window.LEXEDIT || null;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const wView = (w) => (ED ? ED.applyWord(w) : w);

  /* ---------- 主题 ---------- */

  function applyTheme() {
    const raw = localStorage.getItem("ems1.lexui.v1");
    const ui = raw ? JSON.parse(raw) : {};
    const t = ui.theme || "auto";
    const dark = t === "dark" || (t === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
    $("#themeBtn").textContent = t === "auto" ? "◐" : t === "dark" ? "☾" : "☀";
  }
  function saveUi(patch) {
    const raw = localStorage.getItem("ems1.lexui.v1");
    const ui = raw ? JSON.parse(raw) : {};
    localStorage.setItem("ems1.lexui.v1", JSON.stringify(Object.assign(ui, patch)));
  }
  $("#themeBtn").addEventListener("click", () => {
    const raw = localStorage.getItem("ems1.lexui.v1");
    const ui = raw ? JSON.parse(raw) : {};
    const t = ui.theme === "auto" ? "light" : ui.theme === "light" ? "dark" : "auto";
    saveUi({ theme: t });
    applyTheme();
  });

  /* ---------- 路由 ---------- */

  function parseRoute() {
    const p = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
    if (p[0] === "w") return { kind: "word", id: p[1] || "" };
    if (p[0] === "q") return { kind: "search", q: decodeURIComponent(p.slice(1).join("/")) };
    return { kind: "list", q: "" };
  }
  const navigate = (h) => {
    if (location.hash === h) render();
    else location.hash = h;
  };

  /* ---------- 筛选状态 ---------- */

  const filt = { pos: "", unit: "", src: "", nogloss: true, alpha: "" };

  function matchFilter(w) {
    if (!filt.nogloss && w.src === "index-only") return false;
    if (filt.src && w.src !== filt.src) return false;
    if (filt.pos && (w.pos || "") !== filt.pos) return false;
    if (filt.unit) {
      const u = Number(filt.unit);
      const senses = w.senses || [];
      const forms = LEX.formsOf(w.id);
      const pages = LEX.pagesOf(w.id);
      const inUnit = senses.some((s) => s.unit === u) ||
        pages.some((p) => LEX.unitOfPdf(p) === u) ||
        forms.some((f) => (window.WORDIDX.pages[f] || []).some((p) => LEX.unitOfPdf(p) === u));
      if (!inUnit) return false;
    }
    if (filt.alpha && (w.lemma[0] || "").toUpperCase() !== filt.alpha) return false;
    return true;
  }

  /* ---------- 侧栏 ---------- */

  function buildSidebar() {
    const grid = $("#alphaGrid");
    grid.innerHTML = "";
    const buckets = LEX.alphaIndex();
    const all = "ABCDEFGHIJLMNOPRSTUVXÑ".split("");
    const show = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "L", "M",
      "N", "O", "P", "R", "S", "T", "U", "V", "X", "Ñ", "#"];
    show.forEach((c) => {
      const n = (buckets.get(c) || []).length;
      const b = document.createElement("button");
      b.className = "alpha-btn" + (filt.alpha === c ? " on" : "") + (n ? "" : " dim");
      b.textContent = c;
      b.title = n ? `${c} · ${n} 条` : "无";
      if (n) b.addEventListener("click", () => {
        filt.alpha = filt.alpha === c ? "" : c;
        navigate("#/");
        buildSidebar();
      });
      grid.appendChild(b);
    });

    // 词性 / 课次下拉
    const posSel = $("#fPos");
    const posSet = new Set();
    WORDS.list.forEach((w) => { const v = wView(w); if (v.pos) posSet.add(v.pos); });
    posSel.innerHTML = '<option value="">全部</option>' +
      [...posSet].sort().map((p) => `<option value="${esc(p)}">${esc(p)}</option>`).join("");
    posSel.value = filt.pos;

    const unitSel = $("#fUnit");
    unitSel.innerHTML = '<option value="">全部</option>' +
      BOOK.units.map((u) => `<option value="${u.num}">${esc(u.cn)}</option>`).join("");
    unitSel.value = filt.unit;

    $("#fSrc").value = filt.src;
    $("#fNogloss").checked = filt.nogloss;

    const gl = WORDS.list.filter((w) => (w.senses || []).length).length;
    $("#lexStat").innerHTML =
      `词条 <b>${LEX.counts.words}</b> 条<br>` +
      `词形 <b>${LEX.counts.forms}</b> 个<br>` +
      `有释义 <b>${gl}</b> 条<br>` +
      `知识点 <b>${LEX.counts.points}</b> 条`;
  }

  ["fPos", "fUnit", "fSrc"].forEach((id) => {
    $(document.getElementById(id) ? "#" + id : "#fPos") &&
      document.getElementById(id).addEventListener("change", (e) => {
        filt[id === "fPos" ? "pos" : id === "fUnit" ? "unit" : "src"] = e.target.value;
        navigate("#/");
      });
  });
  document.getElementById("fNogloss").addEventListener("change", (e) => {
    filt.nogloss = e.target.checked;
    navigate("#/");
  });

  /* ---------- 列表态 ---------- */

  function senseText(w) {
    const s = (w.senses || [])[0];
    return s && s.zh ? s.zh : "";
  }

  function wordRow(w0, matchedForm) {
    const w = wView(w0);
    const zh = senseText(w);
    const tags = [];
    if (w.src === "custom") tags.push('<span class="wl-tag">自定义</span>');
    else if (w.src === "index-only" && !(w.senses || []).length) tags.push('<span class="wl-tag nogloss">仅索引</span>');
    if (w.defSrc) tags.push('<span class="wl-tag">网络释义</span>');
    if (w.se) tags.push('<span class="wl-tag">代词式</span>');
    if (w.phrase) tags.push('<span class="wl-tag">短语</span>');
    if (ED && ED.getEdit(ED.keyOfWord(w.id))) tags.push('<span class="wl-tag">已编辑</span>');
    if (matchedForm && matchedForm !== w.lemma) tags.push(`<span class="wl-tag">你查的是 ${esc(matchedForm)}</span>`);
    return `<div class="wrow" data-id="${esc(w.id)}">
      <button type="button" class="spk-btn" data-speak="${esc(w.display || w.lemma)}" title="听读音" aria-label="听读音">🔊</button>
      <span class="wl-lemma">${esc(w.display || w.lemma)}</span>
      <span class="wl-pos">${esc(w.pos || "")}</span>
      <span class="wl-zh">${esc(zh || (w.src === "index-only" && !(w.senses || []).length ? "（无释义，点击查看出现页）" : "释义待补"))}</span>
      ${tags.join("")}
    </div>`;
  }

  /** 本地编辑过的词条也参与搜索（改过的释义 / 显示词形能立即查到）。 */
  function editedWordHits(q) {
    if (!ED) return [];
    const qn = q.trim(), qf = LEX.fold(qn);
    const out = [];
    ED.wordEdits().forEach(({ id }) => {
      const base = LEX.byId.get(id);
      if (!base) return;
      const w = ED.applyWord(base);
      const display = LEX.fold(w.display || w.lemma || "");
      const def = (w.senses || []).some((s) => s.zh && s.zh.includes(qn));
      if (display.includes(qf) || def) out.push(w);
    });
    return out;
  }
  function searchWords(q, limit) {
    const base = LEX.search(q, { limit }).map((r) => ({ w: wView(r.word), mf: r.matchedForm }));
    const seen = new Set(base.map((x) => x.w.id));
    const extra = editedWordHits(q).filter((w) => !seen.has(w.id)).map((w) => ({ w, mf: null }));
    return [...extra, ...base];
  }

  function renderList(q) {
    const view = $("#view");
    let list;
    if (q) {
      list = searchWords(q, 200).map((r) => ({ w: r.w, mf: r.mf }));
    } else {
      // 词形条目（formOf）不单独列：它们只在查询时以原形的 matchedForm 出现
      list = WORDS.list.filter((w) => !w.formOf).map(wView).filter(matchFilter)
        .map((w) => ({ w, mf: null }));
    }

    if (!list.length) {
      view.innerHTML = `<h1 class="lex-h1">单词查询</h1>
        <div class="lex-empty">没有找到 <b>${esc(q || "符合条件的词条")}</b><br>
        可以试试：只输入词干前几个字母 · 或用中文查释义（如「学生」）</div>`;
      return;
    }

    view.innerHTML = `
      <h1 class="lex-h1">${q ? `搜索「${esc(q)}」` : "单词查询"}</h1>
      <p class="lex-sub">${q ? `命中 ${list.length} 条，按相关度排序` :
        `共 ${list.length} 条${filt.alpha ? ` · 首字母 ${esc(filt.alpha)}` : ""} · 点词条看出现页与相关知识点`}</p>
      <div class="wlist">${list.map((x) => wordRow(x.w, x.mf)).join("")}</div>`;

    $$(".wrow", view).forEach((el) => {
      el.addEventListener("click", (e) => {
        const spk = e.target.closest(".spk-btn");
        if (spk) {
          e.stopPropagation();
          LEX.speak(spk.dataset.speak, spk);
          return;
        }
        navigate("#/w/" + el.dataset.id);
      });
    });
  }

  /* ---------- 详情态 ---------- */

  function renderDetail(id) {
    const view = $("#view");
    const w0 = LEX.byId.get(id);
    if (!w0) {
      view.innerHTML = `<div class="lex-empty">找不到词条 <b>${esc(id)}</b></div>`;
      return;
    }
    const w = wView(w0);

    const senses = w.senses || [];
    const forms = LEX.formsOf(w.id).filter((f) => f !== w.lemma);
    const pages = LEX.pagesOf(w.id);
    const pts = LEX.pointsOf(w.id);

    const badges = [];
    badges.push(`<span class="wd-badge">${esc(w.pos || "未标注词性")}</span>`);
    if (w.src === "custom") badges.push('<span class="wd-badge">自定义单词</span>');
    if (w.src === "index-only" && !senses.length) badges.push('<span class="wd-badge warn">未收录释义</span>');
    if (w.defSrc) badges.push('<span class="wd-badge">释义来源：Wiktionary</span>');
    if (w.inheritFrom) badges.push('<span class="wd-badge">释义继承自原形</span>');
    if (w.se) badges.push('<span class="wd-badge">代词式动词</span>');
    if (w.phrase) badges.push('<span class="wd-badge">短语</span>');
    const sensesUnits = [...new Set(senses.map((s) => s.unit).filter(Boolean))];
    sensesUnits.forEach((u) => {
      const un = BOOK.units.find((x) => x.num === u);
      if (un) badges.push(`<span class="wd-badge">第 ${u} 课</span>`);
    });

    const senseHtml = senses.length
      ? `<div class="sense-list">${senses.map((s, i) => {
          const un = s.unit ? BOOK.units.find((x) => x.num === s.unit) : null;
          return `<div class="sense">
            <span class="s-no">${i + 1}</span>
            <span class="s-zh">${esc(s.zh || "释义待补")}</span>
            ${un ? `<span class="s-unit" data-unit="${un.num}">${esc(un.cn)}</span>` : ""}
          </div>`;
        }).join("")}</div>`
      : `<div class="lex-empty" style="padding:18px 0;text-align:left">${w.src === "custom"
        ? "还没有释义 —— 点右上角「编辑」添加。"
        : "释义待补 —— 该词条在书后总词汇表里缺失或被 OCR 打断，可看下方出现页定位原文。"}</div>`;

    // 出现页按课分组
    const byUnit = new Map();
    pages.forEach((p) => {
      const u = LEX.unitOfPdf(p);
      if (!byUnit.has(u)) byUnit.set(u, []);
      byUnit.get(u).push(p);
    });
    const pageRows = [];
    [...byUnit.entries()].sort((a, b) => (a[0] || 0) - (b[0] || 0)).forEach(([u, ps]) => {
      const un = u ? BOOK.units.find((x) => x.num === u) : null;
      ps.slice(0, 24).forEach((p) => {
        // 该词在本页实际出现的词形 -> 文字版会把这些词高亮出来
        const forms = LEX.formsOnPage(w.id, p);
        pageRows.push(`<div class="pgrow">
          <span class="p-no">${esc(LEX.labelOf(p))}</span>
          <span class="p-unit">${un ? esc(un.cn) : "总词汇表"}</span>
          <a class="p-go" href="${LEX.hrefToBook(p, "index")}">图文</a>
          <a class="p-go" href="${LEX.hrefToBook(p, "text", forms)}" title="${forms.length ? "到文字版并高亮「" + esc(forms.join(" / ")) + "」" : "到文字版同一页"}">文字</a>
        </div>`);
      });
      if (ps.length > 24) pageRows.push(`<div class="pgrow"><span class="p-unit">…另有 ${ps.length - 24} 页</span></div>`);
    });

    /* ---------- 学习笔记（形态 / 辨析与词族 / 例句） ---------- */
    const mdInline = (raw, clickableCode = false) => {
      let s = esc(raw || "");
      s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
      s = s.replace(/\*([^*]+)\*/g, "<em>$1</em>");
      s = s.replace(/`([^`]+)`/g, (_, code) => {
        if (!clickableCode) return `<code class="wn-code">${code}</code>`;
        return `<button type="button" class="wn-code wn-speak-code" data-speak="${code}" title="点击听读音">${code}</button>`;
      });
      return s;
    };

    const wn = LEX.noteOf(w);
    const PERSONS = ["yo", "tú", "él/ella/Ud.", "nosotros", "vosotros", "ellos/Uds."];
    let noteHtml = "";
    if (wn) {
      const conjHtml = Array.isArray(wn.conj) && wn.conj.length === 6
        ? `<div class="wn-conj-block">
            <div class="wn-sublabel">陈述式现在时（点击可听读音，不规则加粗）</div>
            <div class="wn-conj-grid">${wn.conj.map((fm, i) => {
              const plain = fm.replace(/\*\*/g, "");
              const isIrreg = fm.includes("**");
              return `<button type="button" class="wn-conj-cell${isIrreg ? " irreg" : ""}" data-speak="${esc(plain)}" title="点击听 ${esc(plain)}">
                <span class="wn-p">${PERSONS[i]}</span>
                <span class="wn-f">${mdInline(fm)}</span>
              </button>`;
            }).join("")}</div>
            ${wn.pp ? `<div class="wn-pp"><span>p.p. 过去分词：</span><button type="button" class="wn-code wn-speak-code" data-speak="${esc(wn.pp.replace(/\*\*/g, "").replace(/（.*）/, ""))}" title="点击听读音">${mdInline(wn.pp)}</button></div>` : ""}
          </div>`
        : "";

      const famHtml = Array.isArray(wn.fam) && wn.fam.length
        ? `<div class="wn-row">
            <div class="wn-k">辨析 / 词族</div>
            <ul class="wn-fam">${wn.fam.map((line) => `<li>${mdInline(line, true)}</li>`).join("")}</ul>
          </div>`
        : "";

      const exItems = Array.isArray(wn.exs) && wn.exs.length ? wn.exs : (wn.ex && wn.ex.es ? [wn.ex] : []);
      const exHtml = exItems.length
        ? `<div class="wn-row">
            <div class="wn-k">例句${exItems.length > 1 ? `（共 ${exItems.length} 个义项）` : ""}</div>
            <div class="wn-ex-list">${exItems.map((ex) => `<div class="wn-ex">
              ${ex.sense ? `<div class="wn-ex-sense">【${esc(ex.sense)}】</div>` : ""}
              <div class="wn-ex-top">
                <div class="wn-ex-es">${mdInline(ex.es)}</div>
                <button type="button" class="spk-btn wn-ex-spk" data-speak="${esc(ex.es.replace(/\*\*/g, ""))}" title="听例句读音" aria-label="听例句读音">🔊</button>
              </div>
              ${ex.zh ? `<div class="wn-ex-zh">${esc(ex.zh)}</div>` : ""}
            </div>`).join("")}</div>
          </div>`
        : "";

      noteHtml = `<div class="wd-section">
        <h3>学习笔记 · NOTA DE ESTUDIO</h3>
        <div class="wn-card">
          ${wn.m ? `<div class="wn-row"><div class="wn-k">形态</div><div class="wn-v">${mdInline(wn.m, true)}${conjHtml}</div></div>` : ""}
          ${famHtml}
          ${exHtml}
        </div>
      </div>`;
    }

    view.innerHTML = `
      <div class="wdetail">
        <button class="wd-back" id="wdBack">‹ 返回列表</button>
        <div class="wd-head">
          <h1 class="wd-lemma wd-lemma-speak" id="wdLemma" title="点击听读音">${esc(w.display || w.lemma)}</h1>
          <button type="button" class="btn ghost wd-speak" id="wdSpeak" data-speak="${esc(w.display || w.lemma)}" title="点击听读音">🔊 听读音</button>
          ${w.note ? `<span class="wd-pos">${esc(w.note)}</span>` : ""}
          <div class="wd-badges">${badges.join("")}</div>
          <div class="wd-tools">
            ${ED ? '<button class="btn ghost wd-ghost" id="wdEdit">编辑</button>' : ""}
            ${w.formOf && LEX.byId.get(w.formOf)
              ? `<button class="btn ghost wd-ghost" id="wdParent">查看原形 ${esc(LEX.byId.get(w.formOf).lemma)}</button>` : ""}
            <button class="btn ghost wd-ghost" id="wdCopy">复制链接</button>
          </div>
        </div>

        <div class="wd-section"><h3>释义 · SIGNIFICADO</h3>${senseHtml}</div>

        ${noteHtml}

        <div class="wd-section lx-img-sec" id="wdImgSec" hidden>
          <h3>我的图片 · IMÁGENES</h3>
          <div class="lx-gallery lx-gallery-detail" id="wdImgs"></div>
        </div>

        ${forms.length ? `<div class="wd-section"><h3>词形 · FORMAS（${forms.length}）</h3>
          <div class="chips">${forms.map((f) => `<button type="button" class="chip" data-speak="${esc(f)}" title="点击听 ${esc(f)}">${esc(f)}</button>`).join("")}</div>
        </div>` : ""}

        <div class="wd-section"><h3>课本出现 · APARICIONES（${pages.length} 页）</h3>
          ${pageRows.length ? `<div class="pglist">${pageRows.join("")}</div>`
            : '<div class="lex-empty" style="padding:14px 0;text-align:left">正文里未检索到该词。</div>'}
        </div>

        ${pts.length ? `<div class="wd-section"><h3>相关知识点 · PUNTOS（${pts.length}）</h3>
          <div class="chips">${pts.map((p0) => {
            const p = ED ? ED.applyPoint(p0) : p0;
            return `<a class="chip" href="${LEX.hrefToPoint(p.id)}">${esc(p.title)}</a>`;
          }).join("")}</div>
        </div>` : ""}
      </div>`;

    const speakBtn = $("#wdSpeak");
    const lemmaEl = $("#wdLemma");
    if (speakBtn) speakBtn.addEventListener("click", () => LEX.speak(speakBtn.dataset.speak, speakBtn));
    if (lemmaEl && speakBtn) lemmaEl.addEventListener("click", () => LEX.speak(speakBtn.dataset.speak, speakBtn));
    $$("[data-speak]", view).forEach((el) => {
      if (el === speakBtn) return;
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        LEX.speak(el.dataset.speak, el);
      });
    });

    $("#wdBack").addEventListener("click", () => navigate("#/"));
    if (w.formOf && LEX.byId.get(w.formOf)) {
      $("#wdParent").addEventListener("click", () => navigate("#/w/" + w.formOf));
    }
    if (ED) {
      $("#wdEdit").addEventListener("click", () => ED.openWordEditor(w0));
      ED.getImages(ED.keyOfWord(w.id)).then((imgs) => {
        if (!imgs.length) return;
        const sec = $("#wdImgSec");
        const box = $("#wdImgs");
        if (!sec || !box) return;
        sec.hidden = false;
        box.innerHTML = imgs.map((rec) =>
          `<div class="lx-thumb"><img src="${esc(ED.imageUrl(rec))}" alt="${esc(rec.name)}"></div>`).join("");
        $$(".lx-thumb img", box).forEach((img, i) => {
          img.addEventListener("click", () => ED.openLightbox(imgs[i]));
        });
      }).catch(() => {});
    }
    $("#wdCopy").addEventListener("click", (e) => {
      const url = location.href.split("#")[0] + "#/w/" + w.id;
      const done = () => { e.target.textContent = "已复制"; setTimeout(() => (e.target.textContent = "复制链接"), 1400); };
      if (navigator.clipboard) navigator.clipboard.writeText(url).then(done, done);
      else done();
    });
    $$(".s-unit[data-unit]", view).forEach((el) => {
      el.addEventListener("click", () => {
        location.href = `index.html#/u/${el.dataset.unit}`;
      });
    });
  }

  /* ---------- 搜索框下拉 ---------- */

  const inp = $("#search");
  const drop = $("#searchResults");

  function runDrop(q) {
    if (!q.trim()) { drop.hidden = true; return; }
    const res = searchWords(q, 12);
    if (!res.length) {
      drop.hidden = false;
      drop.innerHTML = `<div class="sr-empty">没有找到「${esc(q)}」</div>`;
      return;
    }
    drop.hidden = false;
    drop.innerHTML = res.map((r) =>
      `<div class="sr-item" data-id="${esc(r.w.id)}">${esc(r.w.display || r.w.lemma)}
        <small>${esc((r.w.senses[0] && r.w.senses[0].zh) || r.w.pos || "仅索引")}</small></div>`).join("");
    $$(".sr-item", drop).forEach((el) => {
      el.addEventListener("click", () => {
        inp.value = "";
        drop.hidden = true;
        navigate("#/w/" + el.dataset.id);
      });
    });
  }

  inp.addEventListener("input", () => runDrop(inp.value));
  inp.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { drop.hidden = true; inp.blur(); }
    if (e.key === "Enter") {
      const first = drop.querySelector(".sr-item");
      if (first) first.click();
      else { drop.hidden = true; navigate("#/q/" + encodeURIComponent(inp.value.trim())); }
    }
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".search-wrap")) drop.hidden = true;
    if (!e.target.closest("[data-id]") && !e.target.closest("[data-w]") && !e.target.closest("#view")) return;
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "/" && document.activeElement !== inp) { e.preventDefault(); inp.focus(); }
  });

  const addWordBtn = $("#addWordBtn");
  if (addWordBtn && ED) addWordBtn.addEventListener("click", () => {
    ED.openNewWordEditor((w) => navigate("#/w/" + w.id));
  });

  $("#sidebarToggle").addEventListener("click", () => $("#sidebar").classList.toggle("open"));
  window.addEventListener("hashchange", render);

  /* ---------- 渲染入口 ---------- */

  function render() {
    const r = parseRoute();
    buildSidebar();
    if (r.kind === "word") renderDetail(r.id);
    else renderList(r.q);
    $("#main").scrollTop = 0;
  }

  function boot() {
    applyTheme();
    render();
    if (ED) {
      ED.subscribe((key) => {
        if (!key || key.startsWith("w:") || key.startsWith("p:")) render();
      });
    }
  }
  applyTheme();
  if (ED) ED.ready().then(boot).catch(boot); else boot();
})();
