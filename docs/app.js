const state = {
  index: [],
  filter: "all",
  selectedId: "",
};

const els = {
  status: document.querySelector("#status"),
  themeToggle: document.querySelector("#themeToggle"),
  provider: document.querySelector("#provider"),
  settingsBtn: document.querySelector("#settingsBtn"),
  settings: document.querySelector("#settings"),
  saveSettings: document.querySelector("#saveSettings"),
  clearCache: document.querySelector("#clearCache"),
  googleEndpoint: document.querySelector("#googleEndpoint"),
  msKey: document.querySelector("#msKey"),
  msRegion: document.querySelector("#msRegion"),
  deeplKey: document.querySelector("#deeplKey"),
  deeplEndpoint: document.querySelector("#deeplEndpoint"),
  search: document.querySelector("#search"),
  entryList: document.querySelector("#entryList"),
  title: document.querySelector("#title"),
  meta: document.querySelector("#meta"),
  english: document.querySelector("#english"),
  translation: document.querySelector("#translation"),
  translateBtn: document.querySelector("#translateBtn"),
  toast: document.querySelector("#toast"),
};

initTheme();
loadSettings();
bindEvents();
loadIndex();

function bindEvents() {
  els.themeToggle.addEventListener("change", () => {
    const theme = els.themeToggle.checked ? "dark" : "light";
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("manpage-theme", theme);
  });

  els.search.addEventListener("input", renderEntryList);
  els.provider.addEventListener("change", () => localStorage.setItem("translator-provider", els.provider.value));
  els.settingsBtn.addEventListener("click", () => els.settings.showModal());
  els.saveSettings.addEventListener("click", saveSettings);
  els.clearCache.addEventListener("click", clearTranslationCache);
  els.translateBtn.addEventListener("click", translateSelection);

  for (const button of document.querySelectorAll(".filter")) {
    button.addEventListener("click", () => {
      state.filter = button.dataset.filter;
      document.querySelectorAll(".filter").forEach((item) => item.classList.toggle("active", item === button));
      renderEntryList();
    });
  }
}

function initTheme() {
  const saved = localStorage.getItem("manpage-theme");
  const prefersDark = window.matchMedia?.("(prefers-color-scheme: dark)").matches;
  const theme = saved || (prefersDark ? "dark" : "light");
  document.documentElement.dataset.theme = theme;
  els.themeToggle.checked = theme === "dark";
}

function loadSettings() {
  els.provider.value = localStorage.getItem("translator-provider") || "google";
  els.googleEndpoint.value = localStorage.getItem("translator-google-endpoint") || "https://translate.googleapis.com";
  els.msKey.value = localStorage.getItem("translator-ms-key") || "";
  els.msRegion.value = localStorage.getItem("translator-ms-region") || "";
  els.deeplKey.value = localStorage.getItem("translator-deepl-key") || "";
  els.deeplEndpoint.value = localStorage.getItem("translator-deepl-endpoint") || "https://api-free.deepl.com/v2/translate";
}

function saveSettings() {
  localStorage.setItem("translator-provider", els.provider.value);
  localStorage.setItem(
    "translator-google-endpoint",
    normalizeEndpoint(els.googleEndpoint.value.trim() || "https://translate.googleapis.com"),
  );
  localStorage.setItem("translator-ms-key", els.msKey.value.trim());
  localStorage.setItem("translator-ms-region", els.msRegion.value.trim());
  localStorage.setItem("translator-deepl-key", els.deeplKey.value.trim());
  localStorage.setItem(
    "translator-deepl-endpoint",
    els.deeplEndpoint.value.trim() || "https://api-free.deepl.com/v2/translate",
  );
  toast("API 设置已保存到当前浏览器。");
}

async function loadIndex() {
  try {
    const response = await fetch("./data/index.json");
    if (!response.ok) {
      throw new Error("未找到 data/index.json，请先运行构建脚本生成静态数据。");
    }
    const data = await response.json();
    state.index = data.entries || [];
    els.status.textContent = `已加载 ${state.index.length} 个条目`;
    renderEntryList();
  } catch (err) {
    els.status.textContent = err.message;
    els.entryList.textContent = "暂无数据";
  }
}

function renderEntryList() {
  const keyword = els.search.value.trim().toLowerCase();
  const entries = state.index
    .filter((entry) => {
      if (state.filter === "missing_zh" && entry.has_chinese) return false;
      if (state.filter === "has_zh" && !entry.has_chinese) return false;
      return !keyword || entry.id.toLowerCase().includes(keyword) || entry.name.toLowerCase().includes(keyword);
    })
    .slice(0, 500);

  els.entryList.replaceChildren();
  for (const entry of entries) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `entry${entry.id === state.selectedId ? " active" : ""}`;
    button.addEventListener("click", () => loadEntry(entry));

    const name = document.createElement("span");
    name.className = "entryName";
    name.textContent = `${entry.name}.${entry.section}`;
    const badge = document.createElement("span");
    badge.className = "badge";
    badge.textContent = entry.has_chinese ? "zh" : "待译";

    button.append(name, badge);
    els.entryList.append(button);
  }
}

async function loadEntry(entry) {
  state.selectedId = entry.id;
  renderEntryList();
  const response = await fetch(`./data/pages/${entry.data_path}`);
  if (!response.ok) {
    toast("条目数据加载失败");
    return;
  }
  const data = await response.json();
  els.title.textContent = `${entry.name}.${entry.section}`;
  els.meta.textContent = entry.has_chinese ? "已有中文，可对照翻译。" : "当前中文缺失，可选择英文片段生成译文。";
  renderMarkdown(els.english, data.english || "");
  els.translation.value = data.chinese || "";
  els.translateBtn.disabled = false;
}

async function translateSelection() {
  const text = getSelectedText();
  if (!text.trim()) {
    toast("请先在英文内容中选中要翻译的文字。");
    return;
  }
  try {
    els.translateBtn.disabled = true;
    const cached = readTranslationCache(text);
    if (cached) {
      insertTranslation(cached);
      toast("已使用本地缓存译文。");
      return;
    }
    const result = await translateText(text);
    writeTranslationCache(text, result);
    insertTranslation(result);
  } catch (err) {
    toast(err.message);
  } finally {
    els.translateBtn.disabled = false;
  }
}

function translateText(text) {
  if (els.provider.value === "google") return translateWithGoogle(text);
  if (els.provider.value === "deepl") return translateWithDeepL(text);
  return translateWithMicrosoft(text);
}

function getSelectedText() {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return "";
  const range = selection.getRangeAt(0);
  if (!els.english.contains(range.commonAncestorContainer)) return "";
  return selection.toString();
}

async function translateWithMicrosoft(text) {
  const key = localStorage.getItem("translator-ms-key") || "";
  const region = localStorage.getItem("translator-ms-region") || "";
  if (!key) throw new Error("请先填写 Microsoft Translator Key。");

  const headers = {
    "Content-Type": "application/json",
    "Ocp-Apim-Subscription-Key": key,
  };
  if (region) headers["Ocp-Apim-Subscription-Region"] = region;

  const response = await fetch("https://api.cognitive.microsofttranslator.com/translate?api-version=3.0&to=zh-Hans", {
    method: "POST",
    headers,
    body: JSON.stringify([{ Text: text }]),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message || "Microsoft Translator 调用失败。");
  return data[0]?.translations?.[0]?.text || "";
}

async function translateWithGoogle(text) {
  const endpoint = normalizeEndpoint(localStorage.getItem("translator-google-endpoint") || "https://translate.googleapis.com");
  const url = new URL(`${endpoint}/translate_a/single`);
  url.search = new URLSearchParams({
    client: "gtx",
    sl: "auto",
    tl: "zh-CN",
    hl: "en",
    dt: "t",
    source: "bh",
    q: text,
  }).toString();

  const response = await fetch(url.toString());
  const data = await response.json();
  if (!response.ok) throw new Error("Google Translate 调用失败。");
  return (data[0] || []).map((item) => item?.[0] || "").join("");
}

async function translateWithDeepL(text) {
  const key = localStorage.getItem("translator-deepl-key") || "";
  if (!key) throw new Error("请先填写 DeepL API Key。");
  const endpoint = localStorage.getItem("translator-deepl-endpoint") || "https://api-free.deepl.com/v2/translate";

  const body = new URLSearchParams({
    auth_key: key,
    text,
    target_lang: "ZH",
  });
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || "DeepL 调用失败。");
  return data.translations?.[0]?.text || "";
}

function normalizeEndpoint(value) {
  return value.replace(/\/+$/, "");
}

function cacheNamespace() {
  const provider = els.provider.value;
  const endpoint =
    provider === "google"
      ? localStorage.getItem("translator-google-endpoint") || "https://translate.googleapis.com"
      : provider === "deepl"
        ? localStorage.getItem("translator-deepl-endpoint") || "https://api-free.deepl.com/v2/translate"
        : "https://api.cognitive.microsofttranslator.com/translate";
  return `${provider}|${normalizeEndpoint(endpoint)}|zh-CN`;
}

function translationCacheKey(text) {
  return `translation-cache:${hashText(`${cacheNamespace()}|${text}`)}`;
}

function readTranslationCache(text) {
  return localStorage.getItem(translationCacheKey(text));
}

function writeTranslationCache(text, result) {
  if (!result) return;
  localStorage.setItem(translationCacheKey(text), result);
}

function clearTranslationCache() {
  const keys = [];
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index);
    if (key?.startsWith("translation-cache:")) keys.push(key);
  }
  keys.forEach((key) => localStorage.removeItem(key));
  toast(`已清空 ${keys.length} 条翻译缓存。`);
}

function hashText(text) {
  let hash = 5381;
  for (let index = 0; index < text.length; index += 1) {
    hash = (hash * 33) ^ text.charCodeAt(index);
  }
  return (hash >>> 0).toString(36);
}

function insertTranslation(text) {
  const editor = els.translation;
  const start = editor.selectionStart ?? editor.value.length;
  const end = editor.selectionEnd ?? editor.value.length;
  const prefix = editor.value.slice(0, start);
  const suffix = editor.value.slice(end);
  const insert = `${prefix && !prefix.endsWith("\n") ? "\n" : ""}${text.trimEnd()}${suffix ? "\n" : ""}`;
  editor.value = prefix + insert + suffix;
  const cursor = prefix.length + insert.length;
  editor.focus();
  editor.setSelectionRange(cursor, cursor);
}

function renderMarkdown(target, raw) {
  target.replaceChildren();
  for (const block of splitBlocks(raw)) {
    target.append(renderBlock(block));
  }
}

function splitBlocks(raw) {
  const lines = raw.split("\n");
  const blocks = [];
  let current = [];
  for (const line of lines) {
    if (line.trim() === "") {
      if (current.length) {
        blocks.push(current.join("\n"));
        current = [];
      }
      continue;
    }
    current.push(line);
  }
  if (current.length) blocks.push(current.join("\n"));
  return blocks;
}

function renderBlock(block) {
  const heading = block.match(/^(#{1,2})\s+(.+)$/);
  if (heading) {
    const node = document.createElement(`h${heading[1].length}`);
    renderInline(node, heading[2]);
    return node;
  }
  if (/^( {4}|\t)/.test(block)) {
    const pre = document.createElement("pre");
    const code = document.createElement("code");
    code.textContent = block.replace(/^( {4}|\t)/gm, "");
    pre.append(code);
    return pre;
  }
  if (/^[-*]\s+/m.test(block)) {
    const ul = document.createElement("ul");
    for (const line of block.split("\n")) {
      const match = line.match(/^[-*]\s+(.+)$/);
      if (!match) continue;
      const li = document.createElement("li");
      renderInline(li, match[1]);
      ul.append(li);
    }
    return ul;
  }
  const p = document.createElement("p");
  renderInline(p, block.replace(/\n/g, " "));
  return p;
}

function renderInline(parent, text) {
  const tokenRe = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let last = 0;
  for (const match of text.matchAll(tokenRe)) {
    if (match.index > last) parent.append(document.createTextNode(text.slice(last, match.index)));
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
  if (last < text.length) parent.append(document.createTextNode(text.slice(last)));
}

function toast(message) {
  els.toast.textContent = message;
  els.toast.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => {
    els.toast.hidden = true;
  }, 3600);
}
