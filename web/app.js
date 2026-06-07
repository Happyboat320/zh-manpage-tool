const state = {
  entries: [],
  filtered: [],
  selectedId: "",
};

const els = {
  repoStatus: document.querySelector("#repoStatus"),
  filter: document.querySelector("#filter"),
  refreshBtn: document.querySelector("#refreshBtn"),
  packageBtn: document.querySelector("#packageBtn"),
  themeToggle: document.querySelector("#themeToggle"),
  entryCount: document.querySelector("#entryCount"),
  search: document.querySelector("#search"),
  entryList: document.querySelector("#entryList"),
  entryTitle: document.querySelector("#entryTitle"),
  entryMeta: document.querySelector("#entryMeta"),
  translateBtn: document.querySelector("#translateBtn"),
  applyBtn: document.querySelector("#applyBtn"),
  englishText: document.querySelector("#englishText"),
  chineseText: document.querySelector("#chineseText"),
  toast: document.querySelector("#toast"),
};

function initTheme() {
  const saved = window.localStorage.getItem("zhman-theme");
  const prefersDark = window.matchMedia?.("(prefers-color-scheme: dark)").matches;
  const theme = saved || (prefersDark ? "dark" : "light");
  document.documentElement.dataset.theme = theme;
  els.themeToggle.checked = theme === "dark";
}

function toggleTheme() {
  const theme = els.themeToggle.checked ? "dark" : "light";
  document.documentElement.dataset.theme = theme;
  window.localStorage.setItem("zhman-theme", theme);
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || `HTTP ${response.status}`);
  }
  return data;
}

function toast(message, isError = false) {
  els.toast.textContent = message;
  els.toast.classList.toggle("error", isError);
  els.toast.hidden = false;
  window.clearTimeout(toast.timer);
  toast.timer = window.setTimeout(() => {
    els.toast.hidden = true;
  }, 3600);
}

async function loadConfig() {
  const cfg = await api("/api/config");
  const status = [
    `英文：${cfg.english_dir}`,
    `中文：${cfg.chinese_dir}`,
    `翻译：${cfg.translation_provider}${cfg.translation_configured ? "" : "（未配置 key）"}`,
  ];
  els.repoStatus.textContent = status.join(" | ");
}

async function loadEntries() {
  els.entryList.textContent = "加载中...";
  const data = await api(`/api/entries?filter=${encodeURIComponent(els.filter.value)}`);
  state.entries = data.entries;
  renderEntries();
}

function renderEntries() {
  const keyword = els.search.value.trim().toLowerCase();
  state.filtered = state.entries.filter((entry) => {
    return !keyword || entry.id.toLowerCase().includes(keyword) || entry.name.toLowerCase().includes(keyword);
  });
  els.entryCount.textContent = String(state.filtered.length);
  els.entryList.replaceChildren();

  if (state.filtered.length === 0) {
    const empty = document.createElement("div");
    empty.className = "entryItem";
    empty.textContent = "没有匹配条目";
    els.entryList.append(empty);
    return;
  }

  for (const entry of state.filtered) {
    const item = document.createElement("button");
    item.type = "button";
    item.className = `entryItem${entry.id === state.selectedId ? " active" : ""}`;
    item.dataset.id = entry.id;

    const name = document.createElement("span");
    name.className = "entryName";
    name.textContent = `${entry.name}.${entry.section}`;
    const badge = document.createElement("span");
    badge.className = "badge";
    badge.textContent = entry.has_chinese ? "zh" : "待译";

    item.append(name, badge);
    item.addEventListener("click", () => selectEntry(entry.id));
    els.entryList.append(item);
  }
}

async function selectEntry(id) {
  state.selectedId = id;
  renderEntries();
  const entry = await api(`/api/entry?id=${encodeURIComponent(id)}`);
  els.entryTitle.textContent = `${entry.name}.${entry.section}`;
  els.entryMeta.textContent = [
    entry.english_path ? `英文：${entry.english_path}` : "英文：缺失",
    entry.chinese_path ? `中文：${entry.chinese_path}` : "中文：将新建",
  ].join(" | ");
  els.englishText.dataset.raw = entry.english || "";
  renderMarkdown(els.englishText, entry.english || "");
  els.chineseText.value = entry.chinese || "";
  els.translateBtn.disabled = !entry.has_english;
  els.applyBtn.disabled = false;
}

async function translateSelected() {
  if (!state.selectedId) return;
  const selectedText = getSelectedEnglishText();
  if (!selectedText.trim()) {
    toast("请先在英文原文区选中要翻译的文字。", true);
    return;
  }
  els.translateBtn.disabled = true;
  try {
    const data = await api("/api/translate", {
      method: "POST",
      body: JSON.stringify({ id: state.selectedId, text: selectedText }),
    });
    insertIntoChineseEditor(data.content);
    toast("已翻译选中文本，并插入到中文校对区。");
  } catch (err) {
    toast(err.message, true);
  } finally {
    els.translateBtn.disabled = false;
  }
}

async function applySelected() {
  if (!state.selectedId) return;
  try {
    const data = await api("/api/apply", {
      method: "POST",
      body: JSON.stringify({ id: state.selectedId, content: els.chineseText.value }),
    });
    toast(`已保存 Markdown 并写入 ${data.path}`);
    await loadEntries();
  } catch (err) {
    toast(err.message, true);
  }
}

function getSelectedEnglishText() {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) {
    return "";
  }
  const range = selection.getRangeAt(0);
  if (!els.englishText.contains(range.commonAncestorContainer)) {
    return "";
  }
  return selection.toString();
}

function insertIntoChineseEditor(text) {
  const editor = els.chineseText;
  const start = editor.selectionStart ?? editor.value.length;
  const end = editor.selectionEnd ?? editor.value.length;
  const prefix = editor.value.slice(0, start);
  const suffix = editor.value.slice(end);
  const separatorBefore = prefix && !prefix.endsWith("\n") ? "\n" : "";
  const separatorAfter = suffix && !text.endsWith("\n") ? "\n" : "";
  const insert = separatorBefore + text.trimEnd() + separatorAfter;
  editor.value = prefix + insert + suffix;
  const cursor = prefix.length + insert.length;
  editor.focus();
  editor.setSelectionRange(cursor, cursor);
}

function renderMarkdown(target, raw) {
  target.replaceChildren();
  const blocks = splitMarkdownBlocks(raw);
  for (const block of blocks) {
    target.append(renderMarkdownBlock(block));
  }
}

function splitMarkdownBlocks(raw) {
  const lines = raw.split("\n");
  const blocks = [];
  let current = [];
  let inCode = false;

  for (const line of lines) {
    if (line.startsWith("```")) {
      current.push(line);
      inCode = !inCode;
      continue;
    }
    if (!inCode && line.trim() === "") {
      if (current.length) {
        blocks.push(current.join("\n"));
        current = [];
      }
      continue;
    }
    current.push(line);
  }
  if (current.length) {
    blocks.push(current.join("\n"));
  }
  return blocks;
}

function renderMarkdownBlock(block) {
  const heading = block.match(/^(#{1,3})\s+(.+)$/);
  if (heading) {
    const node = document.createElement(`h${heading[1].length}`);
    renderInlineMarkdown(node, heading[2]);
    return node;
  }

  if (block.startsWith("```")) {
    const pre = document.createElement("pre");
    const code = document.createElement("code");
    code.textContent = block.replace(/^```[^\n]*\n?/, "").replace(/\n?```$/, "");
    pre.append(code);
    return pre;
  }

  if (/^( {4}|\t)/.test(block)) {
    const pre = document.createElement("pre");
    const code = document.createElement("code");
    code.textContent = block.replace(/^( {4}|\t)/gm, "");
    pre.append(code);
    return pre;
  }

  if (/^[-*]\s+/m.test(block)) {
    const list = document.createElement("ul");
    for (const line of block.split("\n")) {
      const item = line.match(/^[-*]\s+(.+)$/);
      if (!item) continue;
      const li = document.createElement("li");
      renderInlineMarkdown(li, item[1]);
      list.append(li);
    }
    return list;
  }

  const p = document.createElement("p");
  renderInlineMarkdown(p, block.replace(/\n/g, " "));
  return p;
}

function renderInlineMarkdown(parent, text) {
  const tokenRe = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let last = 0;
  for (const match of text.matchAll(tokenRe)) {
    if (match.index > last) {
      parent.append(document.createTextNode(text.slice(last, match.index)));
    }
    const token = match[0];
    if (token.startsWith("`")) {
      const code = document.createElement("code");
      code.textContent = token.slice(1, -1);
      parent.append(code);
    } else if (token.startsWith("**")) {
      const strong = document.createElement("strong");
      strong.textContent = token.slice(2, -2);
      parent.append(strong);
    } else {
      const em = document.createElement("em");
      em.textContent = token.slice(1, -1);
      parent.append(em);
    }
    last = match.index + token.length;
  }
  if (last < text.length) {
    parent.append(document.createTextNode(text.slice(last)));
  }
}

async function packageChineseRepo() {
  try {
    const data = await api("/api/package", { method: "POST", body: "{}" });
    toast(`已生成 ${data.path}`);
  } catch (err) {
    toast(err.message, true);
  }
}

els.filter.addEventListener("change", loadEntries);
els.refreshBtn.addEventListener("click", loadEntries);
els.search.addEventListener("input", renderEntries);
els.translateBtn.addEventListener("click", translateSelected);
els.applyBtn.addEventListener("click", applySelected);
els.packageBtn.addEventListener("click", packageChineseRepo);
els.themeToggle.addEventListener("change", toggleTheme);

initTheme();
loadConfig().catch((err) => toast(err.message, true));
loadEntries().catch((err) => toast(err.message, true));
