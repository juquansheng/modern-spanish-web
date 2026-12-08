/* 词条 / 知识点本地编辑层（words.html、points.html 共用）
 * 数据只存本机浏览器 IndexedDB（ems1-lex），不改动生成数据文件。
 *   edits  : key "w:{词条id}" / "p:{知识点id}" -> { data, updated }
 *   images : owner 同上，一条图片一行，blob 存 IndexedDB
 * 编辑内容在渲染时覆盖 words.js / points_data.js 的原文；图片单独管理。
 */
(() => {
  "use strict";

  const DB_NAME = "ems1-lex";
  const VERSION = 2;
  const bc = ("BroadcastChannel" in window) ? new BroadcastChannel("ems1-lex") : null;
  let dbPromise = null;
  let loaded = false;
  const edits = new Map();        // key -> data
  const customs = new Map();      // 自定义词 id -> { id, word, created }
  const listeners = new Set();
  const urlCache = new Map();     // image id -> objectURL

  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  const keyOfWord = (id) => "w:" + id;
  const keyOfPoint = (id) => "p:" + id;

  /* ---------- IndexedDB ---------- */

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      let req;
      try { req = indexedDB.open(DB_NAME, VERSION); } catch (e) { reject(e); return; }
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains("edits")) {
          db.createObjectStore("edits", { keyPath: "key" });
        }
        if (!db.objectStoreNames.contains("images")) {
          const s = db.createObjectStore("images", { keyPath: "id" });
          s.createIndex("owner", "owner", { unique: false });
        }
        if (!db.objectStoreNames.contains("custom")) {
          db.createObjectStore("custom", { keyPath: "id" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }

  const reqP = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

  async function txDone(name, mode, fn) {
    const db = await openDB();
    return new Promise((res, rej) => {
      const tx = db.transaction(name, mode);
      fn(tx.objectStore(name));
      tx.oncomplete = () => res(true);
      tx.onerror = () => rej(tx.error);
    });
  }

  async function loadAll() {
    const db = await openDB();
    const recs = await reqP(db.transaction("edits", "readonly").objectStore("edits").getAll());
    edits.clear();
    recs.forEach((r) => { if (r && r.key) edits.set(r.key, r.data || {}); });

    const cs = await reqP(db.transaction("custom", "readonly").objectStore("custom").getAll());
    customs.clear();
    cs.forEach((r) => { if (r && r.id && r.word) customs.set(r.id, r); });
    loaded = true;
  }

  /** 把自定义词并进全局 WORDS / LEX.byId，让搜索、列表、详情都能看到。
   *  同时清掉已被删除（含其它页签删除）的自定义词。 */
  function injectCustomWords() {
    const W = window.WORDS, L = window.LEX;
    if (!W || !L) return;
    for (let i = W.list.length - 1; i >= 0; i--) {
      const w = W.list[i];
      if (w && w.custom && !customs.has(w.id)) {
        W.list.splice(i, 1);
        L.byId.delete(w.id);
      }
    }
    customs.forEach((rec) => {
      const w = rec.word;
      const i = W.list.findIndex((x) => x.id === w.id);
      if (i >= 0) W.list[i] = w; else W.list.push(w);
      L.byId.set(w.id, w);
    });
    if (L.counts) L.counts.words = W.list.length;
  }

  function removeCustomWordFromIndex(id) {
    const W = window.WORDS, L = window.LEX;
    if (W) {
      const i = W.list.findIndex((x) => x.id === id);
      if (i >= 0) W.list.splice(i, 1);
    }
    if (L) {
      L.byId.delete(id);
      if (L.counts) L.counts.words = W.list.length;
    }
  }

  async function ready() {
    if (loaded) return;
    try { await loadAll(); } catch (e) { loaded = true; }
    injectCustomWords();
  }

  function emit(key) {
    listeners.forEach((fn) => { try { fn(key); } catch (e) {} });
    if (bc) { try { bc.postMessage({ key }); } catch (e) {} }
  }

  if (bc) {
    bc.onmessage = async () => {
      try { await loadAll(); } catch (e) { return; }
      injectCustomWords();
      listeners.forEach((fn) => { try { fn(null); } catch (e) {} });
    };
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function getEdit(key) { return edits.get(key) || null; }

  async function putText(key, data) {
    await txDone("edits", "readwrite", (s) => s.put({ key, data, updated: Date.now() }));
    edits.set(key, data);
  }

  async function clearText(key) {
    await txDone("edits", "readwrite", (s) => s.delete(key));
    edits.delete(key);
  }

  function wordEdits() {
    return [...edits.entries()]
      .filter(([k]) => k.startsWith("w:"))
      .map(([k, data]) => ({ id: k.slice(2), data }));
  }

  /* ---------- 自定义单词 ---------- */

  function makeCustomWord(id, data) {
    const lemma = String(data.display || "").trim();
    const note = String(data.note || "").trim();
    return {
      id, lemma, display: lemma,
      pos: String(data.pos || "").trim(), note,
      src: "custom", custom: true,
      // 代词式动词以 -arse/-erse/-irse 结尾；不能只看 -se，否则 base/fase 会被误标
      se: /(?:ar|er|ir)se$/i.test(lemma), phrase: /\s/.test(lemma), base: null,
      senses: (data.senses || []).map((s) => ({
        zh: String(s.zh || "").trim(), pos: String(s.pos || "").trim(),
        unit: Number(s.unit) || undefined,
      })).filter((s) => s.zh || s.pos),
    };
  }

  /** 词典里是否已有同形词条（小写精确比较，保留重音区分 el/él）。 */
  function findLemmaDup(lemma) {
    const W = window.WORDS;
    if (!W) return null;
    const k = lemma.toLowerCase();
    return W.list.find((x) => String(x.lemma || "").toLowerCase() === k) || null;
  }

  async function createCustomWord(data) {
    const lemma = String(data.display || "").trim();
    if (!lemma) throw new Error("单词不能为空");
    const dup = findLemmaDup(lemma);
    if (dup && !confirm("词典里已有「" + (dup.display || dup.lemma) + "」，确定要再添加一条吗？")) return null;
    const id = "w_custom_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6);
    const word = makeCustomWord(id, data);
    const rec = { id, word, created: Date.now() };
    await txDone("custom", "readwrite", (s) => s.put(rec));
    customs.set(id, rec);
    injectCustomWords();
    emit(keyOfWord(id));
    return word;
  }

  async function updateCustomWord(id, data) {
    const rec = customs.get(id);
    if (!rec) throw new Error("不是自定义单词");
    const word = makeCustomWord(id, data);
    const next = { id, word, created: rec.created, updated: Date.now() };
    await txDone("custom", "readwrite", (s) => s.put(next));
    customs.set(id, next);
    injectCustomWords();
    emit(keyOfWord(id));
    return word;
  }

  async function deleteCustomWord(id) {
    const key = keyOfWord(id);
    try {
      const imgs = await getImages(key);
      for (const rec of imgs) await deleteImage(rec.id);
    } catch (e) {}
    await txDone("custom", "readwrite", (s) => s.delete(id));
    customs.delete(id);
    removeCustomWordFromIndex(id);
    try { await clearText(key); } catch (e) {}
    emit(key);
  }

  const isCustom = (id) => customs.has(id);
  function customWords() {
    return [...customs.values()].map((r) => r.word);
  }

  /* ---------- 覆盖原文（同步，缓存已在 ready() 载入） ---------- */

  function applyWord(w) {
    if (!w) return w;
    const e = edits.get(keyOfWord(w.id));
    if (!e) return w;
    return Object.assign({}, w, e);
  }

  function applyPoint(p) {
    if (!p) return p;
    const e = edits.get(keyOfPoint(p.id));
    if (!e) return p;
    return Object.assign({}, p, {
      title: e.title != null ? e.title : p.title,
      titleEs: e.titleEs != null ? e.titleEs : p.titleEs,
      body: renderMd(e.bodyMd || ""),
      examples: (e.examples || []).map((x) => ({ es: esc(x.es), zh: esc(x.zh) })),
      pitfalls: e.pitfalls || [],
    });
  }

  /* ---------- Markdown-lite（与 tools/build_points.py 的语法一致） ---------- */

  function inlineMd(s) {
    let out = esc(s);
    out = out.replace(/`([^`]+)`/g, "<code>$1</code>");
    out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    out = out.replace(/\*([^*]+)\*/g, "<em>$1</em>");
    return out;
  }

  function renderMd(md) {
    const lines = String(md == null ? "" : md).split(/\r?\n/);
    const out = [];
    let buf = [];
    let list = [];
    const flushP = () => {
      if (buf.length) { out.push("<p>" + inlineMd(buf.join(" ")) + "</p>"); buf = []; }
    };
    const flushList = () => {
      if (list.length) { out.push("<ul>" + list.join("") + "</ul>"); list = []; }
    };
    lines.forEach((raw) => {
      const line = raw.trim();
      if (!line) { flushP(); flushList(); return; }
      if (line.startsWith("## ")) {
        flushP(); flushList();
        out.push("<h3>" + inlineMd(line.slice(3).trim()) + "</h3>");
        return;
      }
      if (line.startsWith("- ")) {
        flushP();
        list.push("<li>" + inlineMd(line.slice(2).trim()) + "</li>");
        return;
      }
      flushList();
      buf.push(line);
    });
    flushP(); flushList();
    return out.join("");
  }

  function inlineToMd(node) {
    return Array.from(node.childNodes || []).map((n) => {
      if (n.nodeType === 3) return n.nodeValue || "";
      if (n.nodeType !== 1) return "";
      const tag = n.tagName.toLowerCase();
      const inner = inlineToMd(n);
      if (tag === "em" || tag === "i") return inner.trim() ? "*" + inner + "*" : inner;
      if (tag === "strong" || tag === "b") return inner.trim() ? "**" + inner + "**" : inner;
      if (tag === "code") return inner ? "`" + inner + "`" : "";
      if (tag === "br") return " ";
      return inner;
    }).join("").replace(/\s+/g, " ").trim();
  }

  /** 把已生成的 HTML 正文还原成可编辑的 markdown-lite，保留标题/列表/重点标记。 */
  function htmlToMd(html) {
    const d = document.createElement("div");
    d.innerHTML = html || "";
    const parts = [];
    d.querySelectorAll("h3, p, li").forEach((node) => {
      const tag = node.tagName.toLowerCase();
      if (tag === "h3") parts.push("## " + inlineToMd(node));
      else if (tag === "li") parts.push("- " + inlineToMd(node));
      else parts.push(inlineToMd(node));
    });
    return parts.filter((x) => x.trim()).join("\n\n");
  }

  /* ---------- 图片 ---------- */

  function imageUrl(rec) {
    if (!rec || !rec.blob) return "";
    if (urlCache.has(rec.id)) return urlCache.get(rec.id);
    const url = URL.createObjectURL(rec.blob);
    urlCache.set(rec.id, url);
    return url;
  }

  async function getImages(owner) {
    const db = await openDB();
    const idx = db.transaction("images", "readonly").objectStore("images").index("owner");
    const list = await reqP(idx.getAll(owner));
    return list.sort((a, b) => a.created - b.created);
  }

  async function compress(file) {
    if (file.size < 260 * 1024 || !("createImageBitmap" in window)) return file;
    try {
      const bmp = await createImageBitmap(file);
      const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
      if (scale === 1 && file.size < 900 * 1024) return file;
      const c = document.createElement("canvas");
      c.width = Math.round(bmp.width * scale);
      c.height = Math.round(bmp.height * scale);
      c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
      return (await new Promise((r) => c.toBlob(r, "image/jpeg", 0.86))) || file;
    } catch (e) { return file; }
  }

  async function addImageBlob(owner, blob, name, type) {
    const rec = {
      id: owner + "-" + Date.now() + "-" + Math.random().toString(36).slice(2, 8),
      owner, name: name || "图片", type: type || blob.type || "image/jpeg",
      blob, created: Date.now(),
    };
    await txDone("images", "readwrite", (s) => s.put(rec));
    return rec;
  }

  async function deleteImage(id) {
    await txDone("images", "readwrite", (s) => s.delete(id));
    const url = urlCache.get(id);
    if (url) { URL.revokeObjectURL(url); urlCache.delete(id); }
  }

  async function saveImageChanges(owner, added, removed) {
    for (const id of removed || []) await deleteImage(id);
    for (const item of added || []) await addImageBlob(owner, item.blob, item.name, item.type);
  }

  /* ---------- 弹窗基础 ---------- */

  function closeOverlay(ov) {
    if (!ov) return;
    ov.remove();
    document.removeEventListener("keydown", onEsc);
  }
  function onEsc(e) {
    if (e.key === "Escape") {
      const ov = document.querySelector(".lx-ov");
      if (ov) { ov.remove(); document.removeEventListener("keydown", onEsc); }
    }
  }

  function openWordEditor(w) {
    const key = keyOfWord(w.id);
    const cur = applyWord(w);
    void startEditor({
      title: "编辑词条 · " + (cur.display || cur.lemma || w.id),
      key,
      kind: "word",
      mode: "edit",
      custom: !!cur.custom,
      initialText: {
        display: cur.display || cur.lemma || "",
        pos: cur.pos || "",
        note: cur.note || "",
        senses: (cur.senses || []).map((s) => ({ zh: s.zh || "", pos: s.pos || "", unit: s.unit || "" })),
      },
    });
  }

  function openNewWordEditor(onCreated) {
    void startEditor({
      title: "添加单词",
      key: null,
      kind: "word",
      mode: "new",
      onCreated,
      initialText: { display: "", pos: "", note: "", senses: [{ zh: "", pos: "", unit: "" }] },
    });
  }

  function openPointEditor(p) {
    const key = keyOfPoint(p.id);
    const e = getEdit(key);
    void startEditor({
      title: "编辑知识点 · " + (e && e.title ? e.title : p.title),
      key,
      kind: "point",
      initialText: {
        title: e && e.title != null ? e.title : p.title,
        titleEs: e && e.titleEs != null ? e.titleEs : (p.titleEs || ""),
        bodyMd: e ? (e.bodyMd || "") : htmlToMd(p.body),
        examples: e ? (e.examples || []).map((x) => ({ es: x.es, zh: x.zh }))
          : (p.examples || []).map((x) => ({ es: stripTags(x.es), zh: stripTags(x.zh) })),
        pitfalls: e ? (e.pitfalls || []) : (p.pitfalls || []).map((x) => stripTags(x)),
      },
      initialBody: "",
    });
  }

  function stripTags(s) {
    const d = document.createElement("div");
    d.innerHTML = String(s == null ? "" : s);
    return d.textContent || "";
  }

  /* ---------- 编辑器 ---------- */

  async function startEditor(opt) {
    // 防止重复点击叠出多个弹窗（弹窗里字段 id 相同，叠层会互相抢）
    document.querySelectorAll(".lx-ov").forEach((o) => o.remove());
    let images = [];
    if (opt.key) { try { images = await getImages(opt.key); } catch (e) {} }
    const st = {
      added: [],          // {blob, name, type, url}
      removed: new Set(),
      existing: images,
      text: opt.initialText,
    };

    const ov = document.createElement("div");
    ov.className = "lx-ov";
    const kindFields = opt.kind === "word" ? wordFieldsHtml(st.text) : pointFieldsHtml(st.text);
    ov.innerHTML = `
      <div class="lx-modal" role="dialog" aria-modal="true">
        <div class="lx-head">
          <div class="lx-title">${esc(opt.title)}</div>
          <button class="lx-x" type="button" title="关闭">×</button>
        </div>
        <div class="lx-body">
          ${kindFields}
          <section class="lx-sec">
            <h4>图片 · IMÁGENES <small>仅存本机，不上传</small></h4>
            <div class="lx-gallery" id="lxGal"></div>
            <label class="lx-addimg">＋ 添加图片
              <input id="lxFile" type="file" accept="image/*" multiple hidden>
            </label>
          </section>
        </div>
        <div class="lx-foot">
          ${opt.mode === "new" ? "" :
            (opt.kind === "word" && opt.custom
              ? '<button class="btn ghost lx-delete" type="button">删除单词</button>'
              : '<button class="btn ghost lx-reset" type="button">恢复原文</button>')}
          <div class="lx-actions">
            <button class="btn lx-cancel" type="button">取消</button>
            <button class="btn lx-primary lx-save" type="button">保存</button>
          </div>
        </div>
      </div>`;
    document.body.appendChild(ov);

    const close = (cancel) => {
      if (cancel) st.added.forEach((x) => URL.revokeObjectURL(x.url));
      closeOverlay(ov);
    };
    ov.addEventListener("click", (e) => { if (e.target === ov) close(true); });
    document.addEventListener("keydown", onEsc);
    ov.querySelector(".lx-x").addEventListener("click", () => close(true));
    ov.querySelector(".lx-cancel").addEventListener("click", () => close(true));

    /* 释义 / 例句 / 易错点动态行 */
    const senseWrap = ov.querySelector("#lxSenses");
    const exWrap = ov.querySelector("#lxExamples");
    const pitWrap = ov.querySelector("#lxPits");
    const addSense = () => senseWrap && senseWrap.appendChild(senseRow({}));
    const addExample = () => exWrap && exWrap.appendChild(exampleRow({}));
    const addPit = () => pitWrap && pitWrap.appendChild(pitRow(""));

    ov.querySelector("#lxAddSense")?.addEventListener("click", addSense);
    ov.querySelector("#lxAddExample")?.addEventListener("click", addExample);
    ov.querySelector("#lxAddPit")?.addEventListener("click", addPit);

    ov.addEventListener("click", (e) => {
      const del = e.target.closest(".lx-del");
      if (del) { del.closest(".lx-rowline").remove(); return; }
      const pend = e.target.closest("[data-pending]");
      if (pend) {
        const i = Number(pend.dataset.pending);
        const item = st.added[i];
        if (item) URL.revokeObjectURL(item.url);
        st.added.splice(i, 1);
        renderGallery();
        return;
      }
      const delImg = e.target.closest("[data-delimg]");
      if (delImg) {
        const id = delImg.dataset.delimg;
        st.removed.add(id);
        renderGallery();
      }
    });

    /* 图片预览 */
    const gal = ov.querySelector("#lxGal");
    function renderGallery() {
      const saved = st.existing.filter((x) => !st.removed.has(x.id));
      const cells = [];
      saved.forEach((rec) => {
        cells.push(`<div class="lx-thumb">
          <img src="${esc(imageUrl(rec))}" alt="${esc(rec.name)}">
          <button class="lx-thumb-x" type="button" data-delimg="${esc(rec.id)}" title="删除图片">×</button>
        </div>`);
      });
      st.added.forEach((item, i) => {
        cells.push(`<div class="lx-thumb">
          <img src="${esc(item.url)}" alt="${esc(item.name)}">
          <button class="lx-thumb-x" type="button" data-pending="${i}" title="移除待上传图片">×</button>
        </div>`);
      });
      gal.innerHTML = cells.length ? cells.join("") :
        '<div class="lx-img-empty">还没有图片。上传的图片会自动压缩到长边 1600px。</div>';
    }
    renderGallery();

    const fileInput = ov.querySelector("#lxFile");
    fileInput.addEventListener("change", async () => {
      const files = Array.from(fileInput.files || []).filter((f) => f.type.startsWith("image/"));
      fileInput.value = "";
      for (const f of files) {
        const blob = await compress(f);
        st.added.push({ blob, name: f.name || "图片", type: blob.type || f.type, url: URL.createObjectURL(blob) });
      }
      renderGallery();
    });

    /* 恢复原文 */
    const resetBtn = ov.querySelector(".lx-reset");
    if (resetBtn) resetBtn.addEventListener("click", async () => {
      if (!confirm("恢复原文？本词条/知识点的文字修改会被清除，已上传的图片会保留。")) return;
      try { await clearText(opt.key); } catch (e) { alert("恢复失败：" + e); return; }
      close(true);
      emit(opt.key);
    });

    /* 删除自定义单词 */
    const delBtn = ov.querySelector(".lx-delete");
    if (delBtn) delBtn.addEventListener("click", async () => {
      if (!confirm("删除这个自定义单词？文字和图片都会删除，无法恢复。")) return;
      try { await deleteCustomWord(opt.key.slice(2)); } catch (e) { alert("删除失败：" + e); return; }
      close(true);
    });

    /* 保存 */
    ov.querySelector(".lx-save").addEventListener("click", async () => {
      let data;
      try {
        data = opt.kind === "word" ? collectWord(ov) : collectPoint(ov);
      } catch (e) { alert(e.message || e); return; }
      let key = opt.key;
      let created = null;
      try {
        if (opt.mode === "new") {
          const word = await createCustomWord(data);
          if (!word) return;   // 重复词条时用户取消
          key = keyOfWord(word.id);
          created = word;
        } else if (opt.kind === "word" && opt.custom) {
          await updateCustomWord(key.slice(2), data);
          await clearText(key);
        } else {
          await putText(key, data);
        }
        await saveImageChanges(key, st.added, st.removed);
      } catch (e) {
        alert("保存失败：" + (e.message || e));
        return;
      }
      st.added.forEach((x) => URL.revokeObjectURL(x.url));
      close(false);
      emit(key);
      if (created && opt.onCreated) { try { opt.onCreated(created); } catch (e) {} }
    });
  }

  function wordFieldsHtml(t) {
    return `
      <section class="lx-sec">
        <h4>基本信息</h4>
        <div class="lx-row"><label>显示词形</label><input class="lx-input" id="lxDisplay" value="${esc(t.display)}"></div>
        <div class="lx-row"><label>词性</label><input class="lx-input" id="lxPos" value="${esc(t.pos)}" placeholder="如 tr. / intr. / adj."></div>
        <div class="lx-row"><label>备注</label><input class="lx-input" id="lxNote" value="${esc(t.note)}" placeholder="个人备注、搭配等"></div>
      </section>
      <section class="lx-sec">
        <h4>释义 <small>可增删多条</small></h4>
        <div id="lxSenses">${(t.senses || []).map(senseRow).join("")}</div>
        <button class="lx-add" type="button" id="lxAddSense">＋ 添加释义</button>
      </section>`;
  }

  function pointFieldsHtml(t) {
    return `
      <section class="lx-sec">
        <h4>标题</h4>
        <div class="lx-row"><label>中文标题</label><input class="lx-input" id="lxTitle" value="${esc(t.title)}"></div>
        <div class="lx-row"><label>西语标题</label><input class="lx-input" id="lxTitleEs" value="${esc(t.titleEs || "")}"></div>
      </section>
      <section class="lx-sec">
        <h4>讲解正文 <small>空行分段 · ## 小标题 · - 列表 · *斜体* · **加粗**</small></h4>
        <textarea class="lx-textarea" id="lxBody" rows="12">${esc(t.bodyMd || "")}</textarea>
      </section>
      <section class="lx-sec">
        <h4>例句 <small>可增删</small></h4>
        <div id="lxExamples">${(t.examples || []).map(exampleRow).join("")}</div>
        <button class="lx-add" type="button" id="lxAddExample">＋ 添加例句</button>
      </section>
      <section class="lx-sec">
        <h4>易错点 <small>可增删</small></h4>
        <div id="lxPits">${(t.pitfalls || []).map((x) => pitRow(x)).join("")}</div>
        <button class="lx-add" type="button" id="lxAddPit">＋ 添加易错点</button>
      </section>`;
  }

  function senseRow(s) {
    return `<div class="lx-rowline lx-sense">
      <input class="lx-input lx-s-zh" placeholder="中文释义" value="${esc(s.zh || "")}">
      <input class="lx-input lx-s-pos" placeholder="词性" value="${esc(s.pos || "")}">
      <input class="lx-input lx-s-unit" type="number" min="1" max="16" placeholder="课号" value="${s.unit ? esc(s.unit) : ""}">
      <button class="lx-mini lx-del" type="button" title="删除">×</button>
    </div>`;
  }

  function exampleRow(x) {
    return `<div class="lx-rowline lx-ex">
      <input class="lx-input lx-ex-es" placeholder="西语例句" value="${esc(x.es || "")}">
      <input class="lx-input lx-ex-zh" placeholder="中文翻译" value="${esc(x.zh || "")}">
      <button class="lx-mini lx-del" type="button" title="删除">×</button>
    </div>`;
  }

  function pitRow(x) {
    return `<div class="lx-rowline lx-pit">
      <input class="lx-input lx-pit-x" placeholder="易错点说明" value="${esc(x || "")}">
      <button class="lx-mini lx-del" type="button" title="删除">×</button>
    </div>`;
  }

  function collectWord(ov) {
    const senses = Array.from(ov.querySelectorAll("#lxSenses .lx-sense")).map((row) => {
      const zh = row.querySelector(".lx-s-zh").value.trim();
      const pos = row.querySelector(".lx-s-pos").value.trim();
      const unit = Number(row.querySelector(".lx-s-unit").value) || undefined;
      return { zh, pos, unit };
    }).filter((s) => s.zh || s.pos || s.unit);
    return {
      display: ov.querySelector("#lxDisplay").value.trim(),
      pos: ov.querySelector("#lxPos").value.trim(),
      note: ov.querySelector("#lxNote").value.trim(),
      senses,
    };
  }

  function collectPoint(ov) {
    const examples = Array.from(ov.querySelectorAll("#lxExamples .lx-ex")).map((row) => ({
      es: row.querySelector(".lx-ex-es").value.trim(),
      zh: row.querySelector(".lx-ex-zh").value.trim(),
    })).filter((x) => x.es || x.zh);
    const pitfalls = Array.from(ov.querySelectorAll("#lxPits .lx-pit"))
      .map((row) => row.querySelector(".lx-pit-x").value.trim())
      .filter(Boolean);
    const title = ov.querySelector("#lxTitle").value.trim();
    if (!title) throw new Error("标题不能为空");
    return {
      title,
      titleEs: ov.querySelector("#lxTitleEs").value.trim(),
      bodyMd: ov.querySelector("#lxBody").value,
      examples,
      pitfalls,
    };
  }

  /* ---------- 图片预览 ---------- */

  function openLightbox(rec) {
    if (!rec) return;
    const ov = document.createElement("div");
    ov.className = "lx-imgov";
    ov.innerHTML = `<img src="${esc(imageUrl(rec))}" alt="${esc(rec.name || "")}">
      <div class="lx-imgcap">${esc(rec.name || "")}</div>`;
    ov.addEventListener("click", () => ov.remove());
    document.body.appendChild(ov);
  }

  /* ---------- 对外接口 ---------- */

  window.LEXEDIT = {
    ready,
    subscribe,
    keyOfWord,
    keyOfPoint,
    getEdit,
    applyWord,
    applyPoint,
    wordEdits,
    getImages,
    openWordEditor,
    openNewWordEditor,
    openPointEditor,
    openLightbox,
    imageUrl,
    renderMd,
    htmlToMd,
    saveImageChanges,
    createCustomWord,
    updateCustomWord,
    deleteCustomWord,
    customWords,
    isCustom,
  };
})();
