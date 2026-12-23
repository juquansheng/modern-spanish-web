/* 跨页导航装饰（index.html / text.html 用）
 * ⚠️ 不修改 app.js / text.js —— 通过 DOM 注入补功能。
 * 依赖：js/data.js 的 window.BOOK（两个页面本来就已加载，很轻）。
 *
 * 两件事：
 *   1. 「查看讲解」入口（本课要点下方）
 *   2. ★ 图文版 ↔ 文字版 互跳时**带上当前正在看的那一页**，
 *      不用跳过去再手动找。链接跟着滚动位置实时更新。
 */
(() => {
  "use strict";

  const BOOK = window.BOOK;

  /** hash 里的课号兜底：#/u/5、#/u/5/s/gramatica、#/u/5/p/102 -> 5 */
  function unitFromHash() {
    const p = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
    if (p[0] === "u" && p[1]) return Number(p[1]) || 0;
    return 0;
  }

  /** 当前视口里正在看的 PDF 页码（与 app.js/text.js 的 refreshCur 同思路） */
  function currentPdfPage() {
    const main = document.getElementById("main");
    if (!main) return null;
    const figs = document.querySelectorAll("#view .pg, #view .tx-page");
    if (!figs.length) return null;
    const mtop = main.getBoundingClientRect().top + 56;
    let cur = null;
    for (const f of figs) {
      if (f.getBoundingClientRect().bottom > mtop) { cur = f; break; }
    }
    if (!cur) return null;
    const m = /(\d+)$/.exec(cur.id || "");
    return m ? Number(m[1]) : null;
  }

  /** 由 PDF 页反查目标 hash（含前置内容 / 附录），返回 '' 表示无从判断
   *  ⚠️ 必须带开头的 '#' —— 少了会被当成相对路径，导致链接逐次累加。 */
  function routeOfPdf(pdf) {
    if (!BOOK || !pdf) return "";
    const u = BOOK.units.find((x) => pdf >= x.pdfStart && pdf <= x.pdfEnd);
    if (u) return `#/u/${u.num}/p/${pdf}`;
    const f = BOOK.front.find((x) => x.pages.indexOf(pdf) >= 0);
    if (f) return `#/f/${f.id}`;
    const b = BOOK.back.find((x) => x.pages.indexOf(pdf) >= 0);
    if (b) return `#/b/${b.id}`;
    return "";
  }

  /** 目标 hash：优先用当前可见页，退化用地址栏 hash */
  function targetHash() {
    const r = routeOfPdf(currentPdfPage());
    return r || (location.hash || "");
  }

  /** 用 BOOK.pageInfo 把 PDF 页转成显示用的 P.x / 名称 */
  function labelOf(pdf) {
    try { return BOOK.pageInfo(pdf).label; } catch (e) { return ""; }
  }

  /* ---------- 1. 图文 ↔ 文字 互跳带上当前页 ---------- */

  const crossLinks = () => Array.from(document.querySelectorAll(".nav-link"))
    .filter((a) => /^text\.html|^index\.html/.test(a.getAttribute("href") || ""));

  function syncCrossLinks() {
    const hash = targetHash();
    const pdf = currentPdfPage();
    const label = pdf ? labelOf(pdf) : "";
    crossLinks().forEach((a) => {
      // 取干净的文件名作 base，绝不用当前 href 的前缀（否则会累加）
      const href = a.getAttribute("href") || "";
      const base = (href.split("#")[0].split("/").pop()) || (href.startsWith("index") ? "index.html" : "text.html");
      a.setAttribute("href", base + (hash || ""));
      if (label) {
        a.title = `跳到${base === "index.html" ? "图文版" : "文字版"}的同一页（${label}）`;
        if (!a.dataset.plain) a.dataset.plain = a.textContent.trim();
        a.textContent = `${a.dataset.plain} ${label}`;
      } else if (a.dataset.plain) {
        a.textContent = a.dataset.plain;
        a.title = base === "index.html" ? "返回图文阅读" : "切换到可编辑的文字版";
      }
    });
  }

  /* ---------- 2. ★ 落位校正 ----------
   * app.js/text.js 在 render() 里用 requestAnimationFrame + scrollIntoView 定位，
   * 但扫描页是 loading="lazy"，图片陆续加载会让布局高度持续变化，
   * 首次滚动常常落偏（实测偏 2700px）。这里在图片加载后再补滚到位。
   * ⚠️ 只在「刚跳转过」的时间窗内校正，不干扰用户自己滚动。
   */
  let settleUntil = 0;

  function hashPage() {
    const m = /#\/[ufb]\/[^/]+\/p\/(\d+)/.exec(location.hash || "");
    return m ? Number(m[1]) : 0;
  }

  function settleToHashPage() {
    if (Date.now() > settleUntil) return;
    const pdf = hashPage();
    if (!pdf) return;
    const el = document.getElementById("pg-" + pdf) || document.getElementById("tp-" + pdf);
    const main = document.getElementById("main");
    if (!el || !main) return;
    const off = el.getBoundingClientRect().top - main.getBoundingClientRect().top;
    if (Math.abs(off) > 40) el.scrollIntoView({ block: "start", behavior: "auto" });
  }

  function armSettle() {
    if (!hashPage()) return;
    settleUntil = Date.now() + 3000;
    // 图片陆续加载完，分几次校正
    [0, 120, 400, 900, 1600, 2600].forEach((t) => setTimeout(settleToHashPage, t));
  }

  // 图片加载完也要校正一次（capture 捕获冒泡的 load）
  document.addEventListener("load", (e) => {
    if (e.target && e.target.classList && e.target.classList.contains("pg-img")) settleToHashPage();
  }, true);

  /* ---------- 3. ★ 文字版：高亮单词详情跳过来的词 ----------
   * URL 形如 text.html#/u/6/p/102/hl/hablamos%7Chabla
   * （text.js 的 parseRoute 会忽略 /hl/ 之后的段，不需要改它）
   *
   * ⚠️ 正文 .tx-text 是 contentEditable，但 text.js 保存的是 innerText（会剥标签），
   *    所以用 <mark> 包词不会污染用户保存的文字。
   *    再加 beforeinput 清除，保证用户一打字高亮就消失，绝不被存进去。
   */
  const HL_STYLE_ID = "lex-hl-style";

  function ensureHlStyle() {
    if (document.getElementById(HL_STYLE_ID)) return;
    const s = document.createElement("style");
    s.id = HL_STYLE_ID;
    s.textContent =
      "mark.lex-hl{background:#ffe066;color:#111;padding:0 1px;border-radius:3px;}" +
      "mark.lex-hl-hot{background:#ffb454;box-shadow:0 0 0 2px #ffb454;}";
    document.head.appendChild(s);
  }

  const stripAcc = (s) => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "");

  function clearHl(box) {
    box.querySelectorAll("mark.lex-hl").forEach((m) => {
      const t = document.createTextNode(m.textContent);
      m.parentNode.replaceChild(t, m);
    });
    box.normalize();
  }

  function highlightForms() {
    const m = /#\/[ufb]\/[^/]+\/p\/(\d+)\/hl\/(.+)$/.exec(location.hash || "");
    if (!m) return;
    const pdf = Number(m[1]);
    let forms = [];
    try { forms = decodeURIComponent(m[2]).split("|").filter(Boolean); } catch (e) { return; }
    if (!forms.length) return;

    const block = document.getElementById("tp-" + pdf) || document.getElementById("pg-" + pdf);
    const box = block && (block.querySelector(".tx-text") || block.querySelector(".tx-content"));
    if (!box) return;

    ensureHlStyle();
    clearHl(box);

    // 匹配串：原形 + 去重音形（OCR 常丢重音），大小写不敏感
    const alts = [];
    forms.forEach((f) => {
      if (alts.indexOf(f) < 0) alts.push(f);
      const s = stripAcc(f);
      if (alts.indexOf(s) < 0) alts.push(s);
    });
    const esc2 = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(alts.map(esc2).join("|"), "gi");

    // 只在文本节点上包 <mark>，不碰已有的标签结构
    const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT, null);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    let hits = 0;
    nodes.forEach((n) => {
      const t = n.nodeValue;
      if (!t || !re.test(t)) return;
      re.lastIndex = 0;
      const frag = document.createDocumentFragment();
      let last = 0, mm;
      while ((mm = re.exec(t))) {
        if (mm.index > last) frag.appendChild(document.createTextNode(t.slice(last, mm.index)));
        const mk = document.createElement("mark");
        mk.className = "lex-hl";
        mk.textContent = mm[0];
        frag.appendChild(mk);
        hits++;
        last = mm.index + mm[0].length;
        if (mm[0].length === 0) re.lastIndex++;
      }
      if (last < t.length) frag.appendChild(document.createTextNode(t.slice(last)));
      n.parentNode.replaceChild(frag, n);
    });

    // 用户一开始编辑就把高亮清掉，避免写进正文
    if (hits && !box.dataset.hlBound) {
      box.dataset.hlBound = "1";
      box.addEventListener("beforeinput", () => clearHl(box), { once: false });
    }

    // 高亮后把第一个命中滚进视野
    const first = box.querySelector("mark.lex-hl");
    if (first) {
      first.scrollIntoView({ block: "center", behavior: "smooth" });
      first.classList.add("lex-hl-hot");
      setTimeout(() => first.classList.remove("lex-hl-hot"), 1600);
    }
  }

  /* ---------- 4. 本课要点下方的「查看讲解」 ---------- */

  function decoratePoints() {
    const unit = unitFromHash();
    if (!unit) return;
    const grid = document.getElementById("secGrid") || document.querySelector(".sec-grid");
    if (!grid) return;
    if (grid.querySelector(".nav-see-points")) return;

    const a = document.createElement("a");
    a.className = "nav-see-points";
    a.href = `points.html#/u/${unit}`;
    a.textContent = "查看本课全部讲解 ›";
    a.title = "在知识点页看原创讲解、例句与易错点";
    grid.parentNode.insertBefore(a, grid.nextSibling);
  }

  /* ---------- 5. 移动端侧栏遮罩与灯箱触屏缩放（不影响桌面端） ---------- */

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

  function initTouchLightbox() {
    const stage = document.getElementById("lbStage");
    const img = document.getElementById("lbImg");
    if (!stage || !img || stage.dataset.touchBound) return;
    stage.dataset.touchBound = "1";

    const readTf = () => {
      const m = /translate\(([-\d.]+)px,\s*([-\d.]+)px\)\s*scale\(([-\d.]+)\)/.exec(img.style.transform || "");
      return m ? { x: parseFloat(m[1]), y: parseFloat(m[2]), s: parseFloat(m[3]) } : { x: 0, y: 0, s: 1 };
    };
    const writeTf = (x, y, s) => {
      img.style.transform = `translate(${x}px, ${y}px) scale(${s})`;
    };
    const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);

    let mode = null, sx = 0, sy = 0, ox = 0, oy = 0, sd = 1, os = 1;
    stage.addEventListener("touchstart", (e) => {
      const cur = readTf();
      if (e.touches.length === 2) {
        mode = "pinch";
        sd = dist(e.touches) || 1;
        os = cur.s; ox = cur.x; oy = cur.y;
      } else if (e.touches.length === 1) {
        mode = "pan";
        sx = e.touches[0].clientX; sy = e.touches[0].clientY;
        ox = cur.x; oy = cur.y; os = cur.s;
      }
    }, { passive: true });

    stage.addEventListener("touchmove", (e) => {
      if (!mode) return;
      if (mode === "pinch" && e.touches.length === 2) {
        e.preventDefault();
        const ns = Math.min(4, Math.max(0.5, os * (dist(e.touches) / sd)));
        writeTf(ox, oy, ns);
      } else if (mode === "pan" && e.touches.length === 1) {
        e.preventDefault();
        const nx = ox + (e.touches[0].clientX - sx);
        const ny = oy + (e.touches[0].clientY - sy);
        writeTf(nx, ny, os);
      }
    }, { passive: false });

    stage.addEventListener("touchend", () => { mode = null; }, { passive: true });
    stage.addEventListener("touchcancel", () => { mode = null; }, { passive: true });
  }

  /* ---------- 调度 ---------- */

  let ticking = false;
  function tick() {
    syncCrossLinks();
    decoratePoints();
    armSettle();
    // 高亮等文字版把正文渲染出来后再做
    requestAnimationFrame(() => requestAnimationFrame(highlightForms));
  }
  function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => { ticking = false; syncCrossLinks(); });
  }

  window.addEventListener("hashchange", () => requestAnimationFrame(tick));
  window.addEventListener("load", tick);
  const main = document.getElementById("main");
  if (main) main.addEventListener("scroll", onScroll, { passive: true });
  initMobileBackdrop();
  initTouchLightbox();
  if (document.readyState !== "loading") tick();
})();
