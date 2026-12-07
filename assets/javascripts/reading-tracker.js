(function () {
  "use strict";
  if (window.dailyArxivReadingTracker) return;
  window.dailyArxivReadingTracker = true;
  const S = window.PaperReadingState;
  const base = new URL("../../", document.currentScript.src);
  let catalog = null, storageError = "", pending = null, pendingRaw = null;
  const icons = {
    read: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path class="rt-check" d="m7 12 3 3 7-7"/></svg>',
    deepRead: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v18l-6-4-6 4z"/></svg>'
  };
  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }
  function status(text) {
    let node = document.getElementById("reading-status");
    if (!node) {
      node = element("p", "", "reading-status");
      node.id = "reading-status";
      node.setAttribute("role", "status");
      (document.querySelector("article.md-content__inner") || document.body).prepend(node);
    }
    node.textContent = text;
  }
  function raw() { return localStorage.getItem(S.KEY); }
  function load() {
    storageError = "";
    try {
      const value = raw();
      const result = value ? S.validate(JSON.parse(value)) : S.empty();
      const probe = S.KEY + "-probe";
      localStorage.setItem(probe, "1");
      localStorage.removeItem(probe);
      return result;
    } catch (error) {
      storageError = "阅读状态不可用：" + error.message + "。请先备份原始数据，再处理浏览器存储设置。";
      return S.empty();
    }
  }
  function persist(data) {
    localStorage.setItem(S.KEY, JSON.stringify(S.validate(data)));
  }
  function controls(key) {
    const box = element("span", undefined, "reading-controls");
    box.dataset.readingId = S.id(key);
    for (const field of S.fields) {
      const button = element("button", undefined, "reading-toggle");
      button.type = "button";
      button.dataset.readingField = field;
      button.innerHTML = icons[field];
      box.append(button);
    }
    return box;
  }
  function initLists() {
    document.querySelectorAll(".paper-list").forEach(list => {
      if (!list.querySelector(".paper-card[data-paper-id]") || list.dataset.readingReady) return;
      list.dataset.readingReady = "true";
      const bar = element("div", undefined, "reading-filter");
      for (const [field, label] of [["unread", "仅看未读"], ["deep", "仅看精读"]]) {
        const wrapper = element("label");
        const input = element("input");
        input.type = "checkbox";
        input.dataset.readingFilter = field;
        wrapper.append(input, document.createTextNode(label));
        bar.append(wrapper);
      }
      bar.append(element("span", "", "reading-count"));
      list.before(bar);
      const empty = element("p", "没有符合当前筛选条件的论文。", "reading-empty");
      empty.hidden = true;
      list.after(empty);
      list.querySelectorAll(".paper-card[data-paper-id]").forEach(card => card.prepend(controls(card.dataset.paperId)));
    });
    document.querySelectorAll("[data-reading-detail]").forEach(node => {
      if (!node.querySelector(".reading-controls")) node.append(controls(node.dataset.readingDetail));
    });
    document.querySelectorAll("[data-collection-report]").forEach(initCollection);
  }
  function initCollection(report) {
    if (report.collectionEntries) return;
    const cards = [...report.querySelectorAll("[data-entry-id]")];
    if (!cards.length) return;
    report.collectionEntries = cards.map((card, rank) => ({card, rank}));
    const panel = element("div", undefined, "reading-filter collection-filter");
    report.before(panel);
    function field(key, label, values) {
      const wrapper = element("label", label + " ");
      const input = element(values ? "select" : "input");
      if (values) for (const [value, text] of values) {
        const option = element("option", text); option.value = value; input.append(option);
      }
      else { input.type = "search"; input.placeholder = "标题、标签、分析"; }
      input.dataset.collectionFilter = key;
      wrapper.append(input); panel.append(wrapper);
    }
    function choices(key) {
      return [["", "全部"], ...[...new Set(cards.flatMap(c => key === "year" ? c.dataset.entryPublished.slice(0, 4) :
        key === "entryChapter" && report.hasAttribute("data-collection-all") ? c.dataset[key].split(" / ") : c.dataset[key]))]
        .map(v => [v, v])];
    }
    field("query", "查找");
    field("state", "阅读状态", [["", "全部"], ["unread", "未读"], ["deep", "精读"], ["star", "★ 核心必读"]]);
    field("chapter", report.hasAttribute("data-collection-all") ? "专题" : "章节", choices("entryChapter"));
    field("type", "类型", choices("entryPaperType"));
    field("year", "年份", choices("year"));
    field("sort", "排序", [["", "原文顺序"], ["new", "首发时间（新到旧）"]]);
    const exports = element("div", undefined, "reading-transfer");
    for (const [key, label] of [["all", "全部"], ["unread", "未读"], ["deep", "精读"], ["star", "核心必读"], ["visible", "筛选结果"]]) {
      const button = element("button", "导出" + label);
      button.type = "button"; button.dataset.collectionExport = key; exports.append(button);
    }
    panel.append(exports, element("span", "", "collection-count"));
    report.collectionPanel = panel;
    panel.addEventListener("input", render);
  }
  function collectionMatches(mode, card, state) {
    const record = S.get(state, card.dataset.entryId);
    return mode === "unread" ? !record.read : mode === "deep" ? record.deepRead :
      mode === "star" ? card.dataset.entryStar === "True" : mode === "visible" ? !card.hidden : true;
  }
  function renderCollections(state) {
    function progress(node, ids) {
      const records = ids.map(id => S.get(state, id));
      const read = records.filter(v => v.read).length;
      node.textContent = " 已读 " + read + " / " + records.length + " · 未读 " +
        (records.length - read) + " · 精读 " + records.filter(v => v.deepRead).length;
    }
    document.querySelectorAll("[data-collection-progress]").forEach(n => progress(n, n.dataset.collectionProgress.split(" ")));
    document.querySelectorAll(".collection-route-progress").forEach(n =>
      progress(n, [...n.parentElement.querySelectorAll("[data-route-id]")].map(a => a.dataset.routeId)));
    document.querySelectorAll("[data-collection-report]").forEach(report => {
      if (!report.collectionEntries) return;
      const panel = report.collectionPanel;
      const f = Object.fromEntries([...panel.querySelectorAll("[data-collection-filter]")].map(n => [n.dataset.collectionFilter, n.value]));
      const buckets = new Map();
      let visible = 0;
      for (const item of report.collectionEntries) {
        const card = item.card, d = card.dataset;
        const chapters = report.hasAttribute("data-collection-all") ? d.entryChapter.split(" / ") : [d.entryChapter];
        card.hidden = !collectionMatches(f.state, card, state) || Boolean(f.chapter && !chapters.includes(f.chapter)) ||
          Boolean(f.type && d.entryPaperType !== f.type) || Boolean(f.year && !d.entryPublished.startsWith(f.year)) ||
          Boolean(f.query && !card.textContent.toLowerCase().includes(f.query.trim().toLowerCase()));
        if (!card.hidden) visible++;
        const key = report.hasAttribute("data-collection-all") ? "" : d.entryChapter;
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key).push(item);
      }
      if (report.dataset.collectionSort !== f.sort) {
        for (const items of buckets.values()) {
          const current = [...items].sort((a,b) => a.card.compareDocumentPosition(b.card) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);
          const sorted = [...items].sort((a,b) => (f.sort === "new" ? b.card.dataset.entryPublished.localeCompare(a.card.dataset.entryPublished) : 0) || a.rank-b.rank);
          const markers = current.map(({card}) => {
            const marker = document.createComment("collection entry");
            card.replaceWith(marker); return marker;
          });
          markers.forEach((m, i) => m.replaceWith(sorted[i].card));
        }
        report.dataset.collectionSort = f.sort;
      }
      panel.querySelector(".collection-count").textContent = visible ? "显示 " + visible + " / " + report.collectionEntries.length + " 篇" : "没有符合当前条件的论文";
    });
  }
  function render() {
    const state = load();
    renderCollections(state);
    if (storageError) status(storageError);
    document.querySelectorAll(".reading-controls").forEach(box => {
      const record = S.get(state, box.dataset.readingId);
      box.querySelectorAll("button").forEach(button => {
        const field = button.dataset.readingField;
        button.setAttribute("aria-pressed", String(record[field]));
        const label = field === "read" ? (record.read ? "取消已读" : "标记已读") : (record.deepRead ? "移出精读清单" : "加入精读清单");
        button.setAttribute("aria-label", label);
        button.title = label;
        button.disabled = Boolean(storageError);
      });
    });
    document.querySelectorAll(".paper-list[data-reading-ready]").forEach(list => {
      const bar = list.previousElementSibling;
      const unread = bar.querySelector('[data-reading-filter="unread"]').checked;
      const deep = bar.querySelector('[data-reading-filter="deep"]').checked;
      const cards = [...list.querySelectorAll(".paper-card[data-paper-id]")];
      let readCount = 0, visible = 0;
      cards.forEach(card => {
        const record = S.get(state, card.dataset.paperId);
        if (record.read) readCount++;
        card.hidden = unread && record.read || deep && !record.deepRead;
        if (!card.hidden) visible++;
      });
      const unit = list.hasAttribute("data-reading-all") ? " 条" : " 篇";
      bar.querySelector(".reading-count").textContent = "已读 " + readCount + " / " + cards.length + unit + " · 显示 " + visible + unit;
      list.nextElementSibling.hidden = visible !== 0;
    });
    const stats = document.querySelector("[data-reading-stats]");
    if (stats && catalog) {
      const read = catalog.filter(p => S.get(state, p.id).read).length;
      const deep = catalog.filter(p => S.get(state, p.id).deepRead).length;
      stats.textContent = storageError ? "存储异常，请先恢复数据" : "全站 " + catalog.length + " 条（论文 " + catalog.filter(p => p.kind !== "announcement").length + "，官方发布 " + catalog.filter(p => p.kind === "announcement").length + "）· 已读 " + read + " · 未读 " + (catalog.length - read) + " · 精读 " + deep;
    }
  }
  function download(name, content, type = "text/markdown;charset=utf-8") {
    const url = URL.createObjectURL(new Blob([content], {type}));
    const link = element("a");
    link.href = url; link.download = name; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function preview() {
    const panel = document.querySelector("[data-reading-preview]");
    panel.replaceChildren();
    const local = load();
    if (storageError) throw new Error(storageError);
    const plan = S.plan(local, pending, new Set(catalog.map(p => p.id)));
    pendingRaw = raw();
    const different = new Set([...plan.newRecords, ...[...plan.changes, ...plan.conflicts].map(change => change.id)]).size;
    panel.append(element("p", "文件有效，共 " + plan.count + " 条；与本地不同 " + different + " 条；可自动合并 " + plan.changes.length + " 个字段；冲突 " + plan.conflicts.length + " 个；未知 ID " + plan.unknown.length + " 条。"));
    panel.append(element("p", "时间戳只作参考。冲突默认保留本地，可逐项选择导入值；点击确认才会写入。"));
    for (const [i, conflict] of plan.conflicts.entries()) {
      const row = element("label", conflict.id + " · " + (conflict.field === "read" ? "已读" : "精读") + "：本地 " + conflict.local + "（" + conflict.localTime + "），导入 " + conflict.incoming + "（" + conflict.incomingTime + "）", "reading-conflict");
      const select = element("select");
      select.dataset.conflict = i;
      for (const [value, label] of [["local", "保留本地"], ["incoming", "采用导入"]]) {
        const option = element("option", label); option.value = value; select.append(option);
      }
      row.append(select); panel.append(row);
    }
    if (plan.unknown.length) panel.append(element("p", "暂未收录的 ID 将保留：" + plan.unknown.join("、")));
    const button = element("button", "确认合并阅读状态", "reading-action");
    button.type = "button"; button.dataset.readingApply = "true"; panel.append(button);
    panel.hidden = false;
  }
  async function initialize() {
    initLists(); render();
    if (!document.querySelector("[data-reading-manager]")) return;
    try {
      if (!catalog) {
        const response = await fetch(new URL("assets/papers-index.json", base));
        if (!response.ok) throw new Error("全站索引加载失败");
        const index = await response.json();
        if (index.schemaVersion !== 1 || !Array.isArray(index.papers)) throw new Error("全站索引版本不兼容");
        catalog = index.papers;
      }
      const list = document.querySelector("[data-reading-all]");
      if (!list) return;
      if (!list.dataset.loaded) {
        for (const paper of catalog) {
          const card = element("article", undefined, "paper-card");
          card.dataset.paperId = paper.id;
          const heading = element("h3");
          const link = element("a", paper.title);
          link.href = new URL(paper.url, base).href; heading.append(link);
          card.append(heading, element("p", paper.id + " · 收录 " + paper.date + " · " + paper.tags.join("、")));
          list.append(card);
        }
        list.dataset.loaded = "true";
      }
      initLists(); render();
    } catch (error) { status(error.message); }
  }
  document.addEventListener("click", event => {
    const button = event.target.closest("button");
    if (!button) return;
    try {
      if (button.dataset.readingField) {
        event.preventDefault(); event.stopPropagation();
        const state = load();
        if (storageError) throw new Error(storageError);
        const key = button.parentElement.dataset.readingId;
        const field = button.dataset.readingField;
        const next = S.toggle(state, key, field);
        persist(next);
        render(); status(field === "read" ? (S.get(next, key).read ? "已标记为已读" : "已标记为未读") : (S.get(next, key).deepRead ? "已加入精读清单" : "已移出精读清单"));
      }
      if (button.dataset.readingExport) {
        const state = load();
        if (storageError || !catalog) throw new Error(storageError || "索引尚未加载");
        const type = button.dataset.readingExport;
        const names = {state: "reading-state.md", unread: "unread-papers.md", deep: "deep-reading.md"};
        download(names[type], S.exportMarkdown(state, catalog, type, base.href));
      }
      if (button.dataset.collectionExport) {
        const report = button.closest(".collection-filter").nextElementSibling;
        const state = load();
        if (storageError) throw new Error(storageError);
        const mode = button.dataset.collectionExport;
        const cards = [...report.querySelectorAll("[data-entry-id]")].filter(card => collectionMatches(mode, card, state));
        const lines = cards.map(card => {
          const d = card.dataset, record = S.get(state, d.entryId);
          const title = d.entryTitle.replace(/[\\[\]]/g, "\\$&");
          return "- [" + (record.read ? "x" : " ") + "] " + title + " · " + d.entryChapter + " · " +
            d.entryPaperType + "\n  - 原文 " + d.entrySourceUrl + "\n  - " + d.entryReason + "\n";
        });
        download("collection-" + mode + ".md", "# 专题论文清单\n\n" + lines.join("\n"));
      }
      if (button.dataset.readingRaw) download("reading-state-raw.json", raw() || "{}", "application/json");
      if (button.dataset.readingApply) {
        if (raw() !== pendingRaw) { preview(); status("本地状态已变化，请重新检查预览后确认"); return; }
        const state = load();
        if (storageError) throw new Error(storageError);
        const plan = S.plan(state, pending, new Set(catalog.map(p => p.id)));
        const choices = [...document.querySelectorAll("[data-conflict]")].map(select => select.value);
        persist(S.merge(state, plan, choices));
        document.querySelector("[data-reading-preview]").hidden = true;
        pending = null; render(); status("阅读状态已导入");
      }
    } catch (error) { status(error.message); }
  });
  document.addEventListener("change", async event => {
    if (event.target.dataset.readingFilter || event.target.dataset.collectionFilter) render();
    if (event.target.matches("[data-reading-import]")) {
      const file = event.target.files[0];
      if (!file) return;
      try {
        if (file.size > 5 * 1024 * 1024) throw new Error("文件超过 5 MB");
        pending = S.parseMarkdown(await file.text());
        if (!catalog) throw new Error("请等待全站索引加载完成");
        preview();
      } catch (error) {
        pending = null;
        const panel = document.querySelector("[data-reading-preview]");
        if (panel) { panel.hidden = true; panel.replaceChildren(); }
        status(error.message);
      }
      event.target.value = "";
    }
  });
  window.addEventListener("storage", event => { if (event.key === S.KEY || event.key === null) render(); });
  window.addEventListener("pageshow", render);
  if (typeof document$ !== "undefined") document$.subscribe(initialize);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initialize);
  else initialize();
})();
