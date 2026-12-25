/* 词典 / 知识点 共享核心
 * 依赖：js/data.js (window.BOOK) -> js/words.js (WORDS) -> js/word_index.js (WORDIDX)
 *      -> js/points_data.js (POINTS)
 *
 * ⚠️ 页码换算只能走 BOOK.pageInfo() / BOOK.pdfOf()，本文件是唯一允许做课号反查的地方。
 * ⚠️ 重音折叠只发生在查询侧（fold），永不合并词条：el/él、de/dé、tu/tú、té/te 是不同词。
 */
(() => {
  "use strict";

  const BOOK = window.BOOK;
  const WORDS = window.WORDS || { list: [] };
  const WORDIDX = window.WORDIDX || { pages: {}, lemma: {} };
  const POINTS = window.POINTS || { list: [] };

  // 网络补全的释义（js/words_defs.js，由 tools/fetch_defs.py 生成）
  // 只补 senses 为空的词条，不覆盖书后词汇表已有释义。
  const WORDS_DEFS = window.WORDS_DEFS || {};
  WORDS.list.forEach((w) => {
    const d = WORDS_DEFS[w.id];
    if (d && !(w.senses || []).length && (d.senses || []).length) {
      w.senses = d.senses;
      if (!w.pos && d.pos) w.pos = d.pos;
      w.defSrc = d.source || "wiktionary";
    }
  });

  /* ---------- 归一化 ---------- */

  const fold = (s) => String(s == null ? "" : s)
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .trim();

  const norm = (s) => String(s == null ? "" : s).toLowerCase().trim();

  /* ---------- 索引（启动时建一次） ---------- */

  const byId = new Map();
  WORDS.list.forEach((w) => byId.set(w.id, w));

  // 词形继承原形释义。必须放在上面的 WORDS_DEFS 合并之后：原形的释义
  // 可能来自网络补全，构建阶段拿不到文本，只能运行时复制。
  // build_words.py 已保证 formOf 指向的词条本身带释义（senses / glosario / 网络释义）。
  WORDS.list.forEach((w) => {
    if (!w.formOf || (w.senses || []).length) return;
    let p = byId.get(w.formOf);
    for (let d = 0; p && !(p.senses || []).length && p.formOf && d < 8; d++) {
      p = byId.get(p.formOf);
    }
    if (p && (p.senses || []).length) {
      w.senses = p.senses;
      w.inheritFrom = p.id;
      if (!w.pos && p.pos) w.pos = p.pos;
    }
  });

  const formOwner = WORDIDX.lemma || {};      // 精确词形 -> 词条 id
  const formPages = WORDIDX.pages || {};      // 精确词形 -> [PDF页]

  // fold 形 -> [词形]（用于重音不敏感检索；不合并词条）
  const foldToForms = new Map();
  Object.keys(formPages).forEach((f) => {
    const k = fold(f);
    if (!foldToForms.has(k)) foldToForms.set(k, []);
    foldToForms.get(k).push(f);
  });

  // 词形 -> [词条 id]（用于"查 hablamos 命中 hablar"）
  const formToIds = new Map();
  Object.keys(formOwner).forEach((f) => {
    const id = formOwner[f];
    if (!formToIds.has(f)) formToIds.set(f, []);
    formToIds.get(f).push(id);
  });

  // 词 -> 知识点（由 POINTS[].refs 反演，只存正向边）
  const wordToPoints = new Map();
  POINTS.list.forEach((p) => {
    (p.refs || []).forEach((wid) => {
      if (!wordToPoints.has(wid)) wordToPoints.set(wid, []);
      wordToPoints.get(wid).push(p.id);
    });
  });

  const pointById = new Map();
  POINTS.list.forEach((p) => pointById.set(p.id, p));

  /* ---------- 页码 / 课号（唯一换算入口） ---------- */

  const labelOf = (pdf) => BOOK.pageInfo(pdf).label;
  const kindOf = (pdf) => BOOK.pageInfo(pdf).kind;

  function unitOfPdf(pdf) {
    const u = BOOK.units.find((x) => pdf >= x.pdfStart && pdf <= x.pdfEnd);
    return u ? u.num : null;
  }

  function unitLabelOfPdf(pdf) {
    const u = BOOK.units.find((x) => pdf >= x.pdfStart && pdf <= x.pdfEnd);
    return u ? u.cn : null;
  }

  /** 跨页跳到课本。version: "index" | "text"
   *  hlForms 可选：该词在目标页上实际出现的词形，会拼进 hash 让文字版高亮它们。 */
  function hrefToBook(pdf, version, hlForms) {
    const n = unitOfPdf(pdf);
    let base = n ? `${version}.html#/u/${n}/p/${pdf}` : `${version}.html#/b/glosario`;
    if (hlForms && hlForms.length) {
      base += `/hl/${encodeURIComponent(hlForms.join("|"))}`;
    }
    return base;
  }

  /** 该词条在指定 PDF 页上实际出现过的词形（用于精确高亮） */
  function formsOnPage(id, pdf) {
    const out = [];
    formsOf(id).forEach((f) => {
      if ((formPages[f] || []).indexOf(pdf) >= 0 && out.indexOf(f) < 0) out.push(f);
    });
    const w = byId.get(id);
    if (w && out.indexOf(w.lemma) < 0 && (formPages[w.lemma] || []).indexOf(pdf) >= 0) out.push(w.lemma);
    return out;
  }

  function hrefToPoint(id) { return `points.html#/p/${id}`; }
  function hrefToWord(id) { return `words.html#/w/${id}`; }

  /* ---------- 词查询 ---------- */

  /** 词条的全部实证词形（含自身） */
  function formsOf(id) {
    const out = [];
    Object.keys(formOwner).forEach((f) => {
      if (formOwner[f] === id) out.push(f);
    });
    return out.sort((a, b) => a.localeCompare(b, "es"));
  }

  /** 词条的出现页（PDF 页，去重升序） */
  function pagesOf(id) {
    const set = new Set();
    formsOf(id).forEach((f) => (formPages[f] || []).forEach((p) => set.add(p)));
    const w = byId.get(id);
    if (w) (formPages[w.lemma] || []).forEach((p) => set.add(p));
    return [...set].sort((a, b) => a - b);
  }

  const pointsOf = (id) => (wordToPoints.get(id) || []).map((pid) => pointById.get(pid)).filter(Boolean);

  /** 找到 id 对应的词形（用于"你查的词形"徽标） */
  function findFormHit(query) {
    const q = norm(query);
    if (formToIds.has(q)) return { form: q, ids: formToIds.get(q) };
    const fk = fold(query);
    const forms = foldToForms.get(fk) || [];
    const ids = [];
    forms.forEach((f) => (formToIds.get(f) || []).forEach((i) => { if (!ids.includes(i)) ids.push(i); }));
    return forms.length ? { form: forms[0], ids } : null;
  }

  /**
   * 搜索。返回 [{word, score, matchedForm}] 按分值降序。
   * 评分：lemma精确100 / lemma前缀80 / 词形精确70 / 词形前缀50 / lemma子串30 / 释义子串20
   */
  function search(query, opts = {}) {
    const limit = opts.limit || 50;
    const includeIndexOnly = opts.includeIndexOnly !== false;
    const q = String(query || "").trim();
    if (!q) return [];
    const qf = fold(q);
    const qn = norm(q);
    const out = [];

    for (const w of WORDS.list) {
      if (!includeIndexOnly && w.src === "index-only") continue;
      // 词形条目不单独进搜索结果：它的拼写已通过 WORDIDX.lemma 挂到原形，
      // 命中时原形会以 70 分（matchedForm）返回，用户直接落到原词页面。
      if (w.formOf) continue;
      let score = 0;
      let matchedForm = null;

      const lw = fold(w.lemma);
      const ld = fold(w.display || "");

      if (lw === qf || ld === qf) score = Math.max(score, 100);
      else if (lw.startsWith(qf) || ld.startsWith(qf)) score = Math.max(score, 80);
      else if (lw.includes(qf) || ld.includes(qf)) score = Math.max(score, 30);

      // 实证词形
      const forms = formsOf(w.id);
      for (const f of forms) {
        const ff = fold(f);
        if (ff === qf) { score = Math.max(score, 70); matchedForm = f; break; }
        if (ff.startsWith(qf)) { score = Math.max(score, 50); if (!matchedForm) matchedForm = f; }
      }

      // 中文释义
      if (!score && qn) {
        for (const s of (w.senses || [])) {
          if (s.zh && s.zh.includes(q)) { score = 20; break; }
        }
      }

      if (score > 0) out.push({ word: w, score, matchedForm });
    }

    // 前缀兜底：查询 >=4 字符且主路径结果少，补"可能相关"
    if (qf.length >= 4 && out.length < 8) {
      const extra = [];
      for (const w of WORDS.list) {
        if (w.formOf) continue;
        if (out.some((r) => r.word.id === w.id)) continue;
        if (fold(w.lemma).startsWith(qf) || fold(w.display || "").startsWith(qf)) {
          extra.push({ word: w, score: 15, matchedForm: null, maybe: true });
        }
        if (extra.length >= 10) break;
      }
      out.push(...extra);
    }

    out.sort((a, b) => b.score - a.score || a.word.lemma.localeCompare(b.word.lemma, "es"));
    return out.slice(0, limit);
  }

  /** 字母索引：A–Z + Ñ */
  function alphaIndex() {
    const buckets = new Map();
    WORDS.list.forEach((w) => {
      if (w.formOf) return;  // 词形不单独占字母索引位，统一从原形进入
      const c = (w.lemma[0] || "").toUpperCase();
      const k = /[A-ZÑ]/.test(c) ? c : "#";
      if (!buckets.has(k)) buckets.set(k, []);
      buckets.get(k).push(w);
    });
    return buckets;
  }

  /* ---------- 知识点 ---------- */

  const KIND_LABEL = {
    grammar: "语法", vocab: "词汇", phonetics: "语音",
    comm: "交际", culture: "文化", spelling: "正字法",
  };
  const SEC_LABEL = {
    gramatica: "语法", vocabulario: "词汇", fonetica: "语音",
    comunicacion: "交际", cultura: "文化", ortografia: "正字法",
  };

  function pointsByUnit() {
    const map = new Map();
    POINTS.list.forEach((p) => {
      if (!map.has(p.unit)) map.set(p.unit, []);
      map.get(p.unit).push(p);
    });
    return map;
  }

  /* ---------- 事件委托：正文里的西语词可点 ---------- */

  function bindWordLinks(root) {
    root.addEventListener("click", (e) => {
      const el = e.target.closest("[data-w]");
      if (!el) return;
      e.preventDefault();
      location.hash = "#/w/" + el.getAttribute("data-w");
      if (location.pathname.indexOf("words.html") < 0) {
        location.href = "words.html#/w/" + el.getAttribute("data-w");
      }
    });
  }

  /* ---------- 西语点击朗读（有道西语音频优先，离线回退浏览器 SpeechSynthesis） ---------- */

  let curAudio = null;
  let curBtn = null;

  function cleanForSpeech(raw) {
    let s = String(raw || "");
    s = s.replace(/\*\*/g, "").replace(/\*/g, "").replace(/[«»`]/g, "");
    s = s.replace(/\+\s*inf\.?/gi, "").replace(/\.\.\./g, " ");
    s = s.replace(/\bel\/la\b/gi, "el").replace(/\blos\/las\b/gi, "los");
    // 形如 "estudiado, da" / "nuevo, va" 取第一个主词形朗读
    if (/^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+,\s*[a-z]{1,3}$/.test(s.trim())) {
      s = s.split(",")[0];
    }
    return s.replace(/\s+/g, " ").trim();
  }

  function clearSpeaking() {
    if (curBtn) { curBtn.classList.remove("speaking"); curBtn = null; }
  }

  function speakFallback(text, btn) {
    if (!("speechSynthesis" in window)) { clearSpeaking(); return; }
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "es-ES";
      u.rate = 0.92;
      const voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
      const esv = voices.find((v) => /^es[-_]/i.test(v.lang)) || voices.find((v) => /spanish|español/i.test(v.name));
      if (esv) u.voice = esv;
      u.onend = clearSpeaking;
      u.onerror = clearSpeaking;
      if (btn) { curBtn = btn; btn.classList.add("speaking"); }
      window.speechSynthesis.speak(u);
    } catch (e) {
      clearSpeaking();
    }
  }

  function speak(rawText, btn) {
    const text = cleanForSpeech(rawText);
    if (!text) return;
    if (curAudio) {
      try { curAudio.pause(); curAudio.src = ""; } catch (e) {}
      curAudio = null;
    }
    if ("speechSynthesis" in window) {
      try { window.speechSynthesis.cancel(); } catch (e) {}
    }
    clearSpeaking();
    if (btn) { curBtn = btn; btn.classList.add("speaking"); }

    try {
      const a = new Audio("https://dict.youdao.com/dictvoice?audio=" + encodeURIComponent(text) + "&le=es");
      curAudio = a;
      let fellBack = false;
      const fallback = () => {
        if (fellBack || curAudio !== a) return;
        fellBack = true;
        curAudio = null;
        speakFallback(text, btn);
      };
      a.addEventListener("ended", () => { if (curAudio === a) { curAudio = null; clearSpeaking(); } });
      a.addEventListener("error", fallback);
      const p = a.play();
      if (p && typeof p.catch === "function") p.catch(fallback);
    } catch (e) {
      speakFallback(text, btn);
    }
  }

  function noteOf(w) {
    const map = window.WORD_NOTES || {};
    if (!w) return null;
    if (map[w.id]) return map[w.id];
    if (w.formOf && map[w.formOf]) return map[w.formOf];
    return null;
  }

  /* ---------- 移动端侧栏遮罩（不影响桌面端） ---------- */

  function initMobileBackdrop() {
    const sb = document.getElementById("sidebar");
    if (!sb || document.getElementById("sidebarBackdrop")) return;
    const bd = document.createElement("div");
    bd.id = "sidebarBackdrop";
    bd.className = "sidebar-backdrop";
    bd.addEventListener("click", () => sb.classList.remove("open"));
    document.body.appendChild(bd);
    const sync = () => bd.classList.toggle("show", sb.classList.contains("open"));
    new MutationObserver(sync).observe(sb, { attributes: true, attributeFilter: ["class"] });
    sync();
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initMobileBackdrop);
  } else {
    initMobileBackdrop();
  }

  window.LEX = {
    fold, norm, byId,
    labelOf, kindOf, unitOfPdf, unitLabelOfPdf,
    hrefToBook, hrefToPoint, hrefToWord,
    formsOf, pagesOf, pointsOf, findFormHit, search, alphaIndex,
    formsOnPage,
    pointsByUnit, pointById,
    KIND_LABEL, SEC_LABEL,
    bindWordLinks,
    speak, noteOf, cleanForSpeech,
    counts: {
      words: WORDS.list.length,
      forms: Object.keys(formPages).length,
      points: POINTS.list.length,
    },
  };
})();
