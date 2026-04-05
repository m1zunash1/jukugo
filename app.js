const MODE = {
  INDIVIDUAL: "individual",
  TOTAL: "total",
};

const state = {
  mode: MODE.INDIVIDUAL,
  strokeMap: new Map(),
  words: [],
  indexByPattern: new Map(),
  indexByTotal: new Map(),
  ready: false,
};

const individualModeBtn = document.getElementById("individualModeBtn");
const totalModeBtn = document.getElementById("totalModeBtn");
const modeDescriptionEl = document.getElementById("modeDescription");
const queryInputEl = document.getElementById("queryInput");
const totalLengthRowEl = document.getElementById("totalLengthRow");
const minCharsEl = document.getElementById("minChars");
const maxCharsEl = document.getElementById("maxChars");
const maxResultsEl = document.getElementById("maxResults");
const searchBtnEl = document.getElementById("searchBtn");
const summaryEl = document.getElementById("summary");
const resultsEl = document.getElementById("results");
const errorBoxEl = document.getElementById("errorBox");
const searchProgressEl = document.getElementById("searchProgress");
const progressTextEl = document.getElementById("progressText");
const progressFillEl = document.getElementById("progressFill");

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function normalizeInput(value) {
  return String(value || "")
    .normalize("NFKC")
    .trim()
    .replaceAll("、", ",")
    .replaceAll("，", ",");
}

function splitChars(value) {
  return Array.from(String(value || ""));
}

function setSearchProgress(active, ratio = 0, text = "検索中...") {
  if (!active) {
    searchProgressEl.classList.remove("active");
    progressFillEl.style.width = "0%";
    progressTextEl.textContent = "検索中...";
    return;
  }

  const clamped = Math.max(0, Math.min(1, ratio));
  searchProgressEl.classList.add("active");
  progressFillEl.style.width = `${Math.round(clamped * 100)}%`;
  progressTextEl.textContent = text;
}

function nextFrame() {
  return new Promise((resolve) => {
    requestAnimationFrame(() => resolve());
  });
}

function formatNumber(value) {
  return Number(value).toLocaleString("ja-JP");
}

function setMode(mode) {
  state.mode = mode;

  const isIndividual = mode === MODE.INDIVIDUAL;
  individualModeBtn.classList.toggle("active", isIndividual);
  totalModeBtn.classList.toggle("active", !isIndividual);
  individualModeBtn.setAttribute("aria-selected", String(isIndividual));
  totalModeBtn.setAttribute("aria-selected", String(!isIndividual));
  totalLengthRowEl.classList.toggle("hidden", isIndividual);

  if (isIndividual) {
    modeDescriptionEl.textContent = "それぞれの画数をカンマ区切りで入力してください";
    queryInputEl.placeholder = "";
  } else {
    modeDescriptionEl.textContent = "熟語全体の合計画数を数字ひとつで入力してください";
    queryInputEl.placeholder = "";
  }
}

function parseIndividualQuery(value) {
  const normalized = normalizeInput(value);
  if (!normalized) {
    throw new Error("画数を入力してください。");
  }

  const parts = normalized.split(",").map((item) => item.trim()).filter(Boolean);
  if (parts.length === 0) {
    throw new Error("個別モードでは 2,2,7 のように入力してください。");
  }

  const numbers = parts.map((part) => {
    const valueNum = Number(part);
    if (!Number.isInteger(valueNum) || valueNum <= 0) {
      throw new Error("個別モードの画数は正の整数で入力してください。");
    }
    return valueNum;
  });

  return numbers;
}

function parseTotalQuery(value) {
  const normalized = normalizeInput(value);
  if (!/^\d+$/.test(normalized)) {
    throw new Error("合計モードでは 26 のように整数ひとつで入力してください。");
  }

  const total = Number(normalized);
  if (!Number.isInteger(total) || total <= 0) {
    throw new Error("合計画数は正の整数で入力してください。");
  }

  return total;
}

function parseLengthRange() {
  const minRaw = String(minCharsEl.value || "").trim();
  const maxRaw = String(maxCharsEl.value || "").trim();

  if (!minRaw && !maxRaw) {
    return null;
  }

  const minChars = minRaw ? Number(minRaw) : 1;
  const maxChars = maxRaw ? Number(maxRaw) : Number.MAX_SAFE_INTEGER;

  if (
    !Number.isInteger(minChars) ||
    !Number.isInteger(maxChars) ||
    minChars <= 0 ||
    maxChars <= 0
  ) {
    throw new Error("文字数は1以上の整数で入力してください。");
  }

  if (minChars > maxChars) {
    throw new Error("文字数は 下限 <= 上限 にしてください。");
  }

  return { minChars, maxChars };
}

function validateSearch() {
  if (!state.ready) {
    throw new Error("辞書を準備中です。少し待ってから検索してください。");
  }

  const maxResults = Number(maxResultsEl.value);
  if (!Number.isInteger(maxResults) || maxResults <= 0) {
    throw new Error("最大表示件数は1以上の整数で入力してください。");
  }

  if (state.mode === MODE.INDIVIDUAL) {
    const strokes = parseIndividualQuery(queryInputEl.value);
    return {
      mode: state.mode,
      strokes,
      key: strokes.join(","),
      maxResults,
    };
  }

  const total = parseTotalQuery(queryInputEl.value);
  const lengthRange = parseLengthRange();
  return {
    mode: state.mode,
    total,
    key: String(total),
    minChars: lengthRange ? lengthRange.minChars : null,
    maxChars: lengthRange ? lengthRange.maxChars : null,
    maxResults,
  };
}

function describeWord(word) {
  const chars = splitChars(word);
  const strokes = chars.map((ch) => state.strokeMap.get(ch));
  const total = strokes.reduce((sum, value) => sum + value, 0);
  return {
    chars,
    strokes,
    total,
    pattern: strokes.join(","),
  };
}

function renderResults(words) {
  if (words.length === 0) {
    resultsEl.innerHTML = '<div class="result-item empty">ヒットなし</div>';
    return;
  }

  resultsEl.innerHTML = words
    .map((word, index) => {
      const detail = describeWord(word);
      const label = `個別: ${detail.pattern} / 合計: ${detail.total}`;

      return `
        <div class="result-item">
          <div class="result-top">
            <span class="cap-label">${index + 1}</span>
            <span class="result-word">${escapeHtml(word)}</span>
          </div>
          <div class="result-meta">${escapeHtml(label)}</div>
        </div>
      `;
    })
    .join("");
}

function buildResultSummary(query, hitCount, shownCount) {
  if (query.mode === MODE.INDIVIDUAL) {
    if (hitCount === shownCount) {
      return `個別一致 ${formatNumber(hitCount)}件`;
    }
    return `個別一致 ${formatNumber(hitCount)}件 / 表示 ${formatNumber(shownCount)}件`;
  }

  if (hitCount === shownCount) {
    return `合計一致 ${formatNumber(hitCount)}件`;
  }
  return `合計一致 ${formatNumber(hitCount)}件 / 表示 ${formatNumber(shownCount)}件`;
}

async function prepareData() {
  if (
    typeof JUKUGO_STROKE_DATA !== "object" ||
    JUKUGO_STROKE_DATA === null ||
    typeof JUKUGO_STROKE_DATA.wordsText !== "string"
  ) {
    throw new Error("辞書データが見つかりません。dict-data.js を確認してください。");
  }

  searchBtnEl.disabled = true;
  setSearchProgress(true, 0, "辞書を準備中...");

  for (const [char, stroke] of Object.entries(JUKUGO_STROKE_DATA.strokeMap || {})) {
    state.strokeMap.set(char, stroke);
  }

  const words = JUKUGO_STROKE_DATA.wordsText.split("\n").filter(Boolean);
  state.words = words;

  const batchSize = 2000;
  for (let start = 0; start < words.length; start += batchSize) {
    const batch = words.slice(start, start + batchSize);
    for (const word of batch) {
      const detail = describeWord(word);
      if (!state.indexByPattern.has(detail.pattern)) {
        state.indexByPattern.set(detail.pattern, []);
      }
      state.indexByPattern.get(detail.pattern).push(word);

      if (!state.indexByTotal.has(detail.total)) {
        state.indexByTotal.set(detail.total, []);
      }
      state.indexByTotal.get(detail.total).push(word);
    }

    const ratio = (start + batch.length) / words.length;
    setSearchProgress(true, ratio, `辞書を準備中... ${formatNumber(start + batch.length)} / ${formatNumber(words.length)}`);
    await nextFrame();
  }

  state.ready = true;
  searchBtnEl.disabled = false;
  setSearchProgress(false);
  summaryEl.textContent = "検索できます";
}

async function search() {
  errorBoxEl.textContent = "";
  resultsEl.innerHTML = "";
  searchBtnEl.disabled = true;
  setSearchProgress(true, 0.2, "検索中...");

  try {
    const query = validateSearch();
    const hits = query.mode === MODE.INDIVIDUAL
      ? (state.indexByPattern.get(query.key) || [])
      : (state.indexByTotal.get(query.total) || []).filter((word) => {
          if (query.minChars == null || query.maxChars == null) {
            return true;
          }
          const length = splitChars(word).length;
          return length >= query.minChars && length <= query.maxChars;
        });

    const sortedHits = [...hits].sort((a, b) => {
      const lenDiff = a.length - b.length;
      if (lenDiff !== 0) {
        return lenDiff;
      }
      return a.localeCompare(b, "ja");
    });

    const shown = sortedHits.slice(0, query.maxResults);

    setSearchProgress(true, 0.7, "結果を整形中...");
    await nextFrame();

    summaryEl.textContent = buildResultSummary(query, sortedHits.length, shown.length);
    renderResults(shown);
  } catch (error) {
    summaryEl.textContent = "入力エラー";
    errorBoxEl.textContent = error.message || String(error);
  } finally {
    searchBtnEl.disabled = !state.ready;
    setSearchProgress(false);
  }
}

function attachEvents() {
  individualModeBtn.addEventListener("click", () => setMode(MODE.INDIVIDUAL));
  totalModeBtn.addEventListener("click", () => setMode(MODE.TOTAL));
  searchBtnEl.addEventListener("click", search);
  queryInputEl.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      search();
    }
  });
}

async function init() {
  setMode(MODE.INDIVIDUAL);
  attachEvents();

  try {
    await prepareData();
  } catch (error) {
    summaryEl.textContent = "辞書読み込みエラー";
    errorBoxEl.textContent = error.message || String(error);
    setSearchProgress(false);
  }
}

init();
