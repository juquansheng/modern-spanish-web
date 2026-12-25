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
    if (p[0] === "u") return { kind: "unit", unit: Number(p[1]) || 0 };
    return { kind: "all", unit: 0 };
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
    bindCards();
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
