/* 每页共享笔记：文字 + 照片 + 改动记录
 * 数据存在 IndexedDB（同一浏览器里 index.html 与 text.html 共用）。
 */
(() => {
  "use strict";

  const DB_NAME = "ems1-notes";
  const VERSION = 2;
  let dbPromise = null;
  const urlCache = new Map();
  const listeners = new Set();
  const bc = ("BroadcastChannel" in window) ? new BroadcastChannel("ems1-nb") : null;

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      let req;
      try { req = indexedDB.open(DB_NAME, VERSION); } catch (e) { reject(e); return; }
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains("notes")) db.createObjectStore("notes", { keyPath: "page" });
        if (!db.objectStoreNames.contains("images")) {
          const s = db.createObjectStore("images", { keyPath: "id" });
          s.createIndex("page", "page", { unique: false });
        }
        if (!db.objectStoreNames.contains("meta")) db.createObjectStore("meta", { keyPath: "k" });
        if (!db.objectStoreNames.contains("history")) {
          const s = db.createObjectStore("history", { keyPath: "id", autoIncrement: true });
          s.createIndex("page", "page", { unique: false });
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

  async function getNote(page) {
    const db = await openDB();
    const rec = await reqP(db.transaction("notes", "readonly").objectStore("notes").get(Number(page)));
    return rec || { page: Number(page), text: "" };
  }

  function setText(page, text) {
    return txDone("notes", "readwrite", (s) => s.put({ page: Number(page), text, updated: Date.now() }));
  }

  async function getImages(page) {
    const db = await openDB();
    const idx = db.transaction("images", "readonly").objectStore("images").index("page");
    const list = await reqP(idx.getAll(Number(page)));
    return list.sort((a, b) => a.created - b.created);
  }

  const putImage = (rec) => txDone("images", "readwrite", (s) => s.put(rec));

  async function delImage(id) {
    await txDone("images", "readwrite", (s) => s.delete(id));
    const url = urlCache.get(id);
    if (url) { URL.revokeObjectURL(url); urlCache.delete(id); }
  }

  async function logHistory(page, action, detail) {
    try {
      await txDone("history", "readwrite", (s) => s.add({ page: Number(page), ts: Date.now(), action, detail: detail || "" }));
      notify(page, "history");
    } catch (e) {}
  }

  async function getHistory(page) {
    const db = await openDB();
    const idx = db.transaction("history", "readonly").objectStore("history").index("page");
    const list = await reqP(idx.getAll(Number(page)));
    return list.sort((a, b) => b.ts - a.ts);
  }

  function imageUrl(rec) {
    if (urlCache.has(rec.id)) return urlCache.get(rec.id);
    const url = URL.createObjectURL(rec.blob);
    urlCache.set(rec.id, url);
    return url;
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

  async function addFiles(page, files) {
    const list = Array.from(files || []).filter((f) => f && f.type && f.type.startsWith("image/"));
    let n = 0;
    for (const f of list) {
      const blob = await compress(f);
      const rec = {
        id: `${page}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        page: Number(page), name: f.name || "图片", type: blob.type || "image/jpeg",
        blob, created: Date.now(),
      };
      await putImage(rec);
      await logHistory(page, "添加照片", rec.name);
      n++;
    }
    if (n) notify(page, "images");
    return n;
  }

  function notify(page, kind) {
    listeners.forEach((fn) => fn({ page: Number(page), kind }));
    if (bc) { try { bc.postMessage({ page: Number(page), kind }); } catch (e) {} }
  }

  if (bc) bc.onmessage = (e) => {
    const d = e.data || {};
    listeners.forEach((fn) => fn({ page: Number(d.page), kind: d.kind, remote: true }));
  };

  /* ---------- 旧数据迁移 ---------- */
  async function migrate() {
    try {
      const db = await openDB();
      const done = await reqP(db.transaction("meta", "readonly").objectStore("meta").get("migrated"));
      if (done && done.v) return;
      const raw = localStorage.getItem("ems1.notes.v1");
      if (raw) {
        const obj = JSON.parse(raw);
        const pages = {};
        Object.values(obj).forEach((rec) => {
          if (rec && rec.pages) Object.entries(rec.pages).forEach(([p, t]) => {
            if (t && t.trim() && !pages[p]) pages[p] = t;
          });
        });
        for (const [p, t] of Object.entries(pages)) {
          const ex = await getNote(p);
          if (!ex.text) await setText(p, t);
        }
      }
      await txDone("meta", "readwrite", (s) => s.put({ k: "migrated", v: true }));
    } catch (e) {}
  }

  /* ---------- 图片查看器 ---------- */
  let viewer = null;
  function openViewer(url) {
    if (!viewer) {
      viewer = document.createElement("div");
      viewer.className = "np-viewer";
      viewer.hidden = true;
      viewer.innerHTML = `<button class="np-viewer-close">✕</button><img alt="照片">`;
      viewer.addEventListener("click", (e) => {
        if (e.target === viewer || e.target.classList.contains("np-viewer-close")) viewer.hidden = true;
      });
      document.body.appendChild(viewer);
      document.addEventListener("keydown", (e) => { if (e.key === "Escape") viewer.hidden = true; });
    }
    viewer.querySelector("img").src = url;
    viewer.hidden = false;
  }

  function fmtTime(ts) {
    const d = new Date(ts);
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getMonth() + 1}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function pageLabel(page) {
    const p = Number(page);
    const B = window.BOOK;
    if (B) {
      const u = B.units.find((u) => p >= u.pdfStart && p <= u.pdfEnd);
      if (u) return `${u.cn} · P.${p}`;
      const f = B.front.find((f) => f.pages.includes(p));
      if (f) return `${f.title} · P.${p}`;
      const b = B.back.find((b) => b.pages.includes(p));
      if (b) return `${b.title} · P.${p}`;
    }
    return `P.${p}`;
  }

  const short = (s, n = 32) => {
    s = String(s || "").replace(/\s+/g, " ").trim();
    return s.length > n ? s.slice(0, n) + "…" : s;
  };

  /* ---------- 改动记录弹窗 ---------- */
  let hm = null;

  function openHistoryModal() {
    if (!hm) {
      hm = document.createElement("div");
      hm.className = "np-hist-modal";
      hm.hidden = true;
      hm.innerHTML = `<div class="np-hist-panel">
        <div class="np-hist-head">改动记录 <span class="np-hist-sub"></span><button class="np-hist-close">✕</button></div>
        <div class="np-hist-list"></div></div>`;
      document.body.appendChild(hm);
      hm.addEventListener("click", (e) => {
        if (e.target === hm || e.target.classList.contains("np-hist-close")) hm.hidden = true;
      });
      document.addEventListener("keydown", (e) => { if (e.key === "Escape") hm.hidden = true; });
    }
    hm.hidden = false;
    const list = hm.querySelector(".np-hist-list");
    list.innerHTML = `<div class="np-hempty">加载中…</div>`;
    window.NOTEBOOK.allHistory().then((rows) => {
      hm.querySelector(".np-hist-sub").textContent = rows.length ? `共 ${rows.length} 条` : "";
      if (!rows.length) { list.innerHTML = `<div class="np-hempty">还没有任何改动</div>`; return; }
      const show = rows.slice(0, 300);
      list.innerHTML = show.map((h) =>
        `<div class="np-hrow"><span class="t">${fmtTime(h.ts)}</span><span class="pgl">${escapeHtml(pageLabel(h.page))}</span><span class="a">${escapeHtml(h.action)}</span><span class="d">${escapeHtml(short(h.detail, 60))}</span></div>`
      ).join("") + (rows.length > show.length ? `<div class="np-hempty">…仅显示最近 ${show.length} 条</div>` : "");
    }).catch(() => { list.innerHTML = `<div class="np-hempty">读取失败</div>`; });
  }

  /* ---------- 面板 ---------- */
  const panels = new Map();

  function mount(container, page, opts = {}) {
    page = Number(page);
    const panel = document.createElement("aside");
    panel.className = "np";
    panel.innerHTML = `
      <div class="np-head">
        <span class="np-title">✎ 笔记</span>
        <span class="np-state"></span>
        <span class="np-saved"></span>
        <button type="button" class="np-hist-btn">记录</button>
      </div>
      <textarea class="np-text" placeholder="${opts.placeholder || "写点笔记：生词、例句、语法点…（可直接粘贴截图）"}" spellcheck="false"></textarea>
      <div class="np-imgs"></div>
      <div class="np-foot">
        <button type="button" class="np-add">＋ 照片</button>
        <span class="np-tip">可拖入图片 / Ctrl+V 粘贴</span>
      </div>
      <input type="file" accept="image/*" multiple hidden>
      <div class="np-drop">松开，添加到本页笔记</div>`;
    container.appendChild(panel);

    const ta = panel.querySelector(".np-text");
    const imgs = panel.querySelector(".np-imgs");
    const stateEl = panel.querySelector(".np-state");
    const saved = panel.querySelector(".np-saved");
    const fileInput = panel.querySelector("input");
    const dropMask = panel.querySelector(".np-drop");
    const histBtn = panel.querySelector(".np-hist-btn");

    let lastSaved = "";
    let saveTimer = 0;
    let flagTimer = 0;

    const flashSaved = () => {
      saved.textContent = "已保存";
      saved.classList.add("show");
      clearTimeout(flagTimer);
      flagTimer = setTimeout(() => saved.classList.remove("show"), 1400);
    };

    async function renderImages() {
      const list = await getImages(page);
      imgs.innerHTML = "";
      imgs.classList.toggle("empty", !list.length);
      stateEl.textContent = list.length ? `${list.length} 张照片` : "";
      list.forEach((rec) => {
        const cell = document.createElement("div");
        cell.className = "np-img";
        const img = document.createElement("img");
        img.src = imageUrl(rec);
        img.alt = rec.name || "照片";
        img.loading = "lazy";
        const del = document.createElement("button");
        del.type = "button";
        del.className = "np-del";
        del.title = "删除这张照片";
        del.textContent = "✕";
        del.addEventListener("click", async (e) => {
          e.stopPropagation();
          if (!confirm("删除这张照片？")) return;
          await delImage(rec.id);
          await logHistory(page, "删除照片", rec.name);
          await renderImages();
          notify(page, "images");
        });
        cell.append(img, del);
        cell.addEventListener("click", () => openViewer(imageUrl(rec)));
        imgs.appendChild(cell);
      });
    }


    function save() {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(async () => {
        const val = ta.value;
        const prev = lastSaved;
        try {
          await setText(page, val);
          lastSaved = val;
          if (val !== prev) {
            const d = val.length - prev.length;
            await logHistory(page, "修改笔记", `字数 ${prev.length} → ${val.length}（${d >= 0 ? "+" : ""}${d}）${val ? "：" + short(val, 28) : "（已清空）"}`);
          }
          flashSaved();
        } catch (e) { saved.textContent = "保存失败"; }
      }, 500);
    }

    async function load() {
      try {
        const rec = await getNote(page);
        ta.value = rec.text || "";
        lastSaved = ta.value;
        await renderImages();
      } catch (e) { stateEl.textContent = "存储不可用"; }
    }

    ta.addEventListener("input", save);
    ta.addEventListener("blur", save);
    ta.addEventListener("input", () => notify(page, "text"));
    ta.addEventListener("paste", async (e) => {
      const items = e.clipboardData && e.clipboardData.items;
      if (!items) return;
      const files = [];
      for (const it of items) if (it.kind === "file" && it.type.startsWith("image/")) {
        const f = it.getAsFile();
        if (f) files.push(f);
      }
      if (files.length) {
        e.preventDefault();
        await addFiles(page, files);
        await renderImages();
      }
    });

    panel.querySelector(".np-add").addEventListener("click", () => fileInput.click());
    fileInput.addEventListener("change", async () => {
      if (fileInput.files && fileInput.files.length) {
        const n = await addFiles(page, fileInput.files);
        if (n) await renderImages();
      }
      fileInput.value = "";
    });

    histBtn.addEventListener("click", () => openHistoryModal(page));

    let dragDepth = 0;
    const hasFiles = (e) => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes("Files");
    panel.addEventListener("dragenter", (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault(); dragDepth++; dropMask.classList.add("show");
    });
    panel.addEventListener("dragover", (e) => {
      if (hasFiles(e)) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; }
    });
    panel.addEventListener("dragleave", () => {
      dragDepth = Math.max(0, dragDepth - 1);
      if (!dragDepth) dropMask.classList.remove("show");
    });
    panel.addEventListener("drop", async (e) => {
      e.preventDefault(); dragDepth = 0; dropMask.classList.remove("show");
      const files = e.dataTransfer && e.dataTransfer.files;
      if (files && files.length) {
        const n = await addFiles(page, files);
        if (n) await renderImages();
      }
    });

    listeners.add((ev) => {
      if (ev.page !== page || !ev.remote) return;
      if (ev.kind === "images") renderImages();
      if (ev.kind === "text" && document.activeElement !== ta) {
        getNote(page).then((rec) => { if (rec.text !== ta.value) { ta.value = rec.text || ""; lastSaved = ta.value; } });
      }
    });

    load();
    panels.set(page, { panel, reload: load });
    return { panel, reload: load };
  }

  window.NOTEBOOK = {
    get: getNote,
    setText,
    getImages,
    addFiles,
    deleteImage: delImage,
    imageUrl,
    mount,
    logHistory,
    getHistory,
    async allTexts() {
      const db = await openDB();
      const recs = await reqP(db.transaction("notes", "readonly").objectStore("notes").getAll());
      const map = {};
      recs.forEach((r) => { if (r.text && r.text.trim()) map[r.page] = r.text; });
      return map;
    },
    async allHistory() {
      const db = await openDB();
      const recs = await reqP(db.transaction("history", "readonly").objectStore("history").getAll());
      return recs.sort((a, b) => b.ts - a.ts);
    },
    async refresh(page) {
      const p = panels.get(Number(page));
      if (p) await p.reload();
    },
    ready: migrate(),
  };

  window.NOTEBOOK.ready.then(() => { panels.forEach((p) => p.reload()); });
})();
