class MarkovEngine {
  constructor(order = 2) {
    this.order = Math.max(1, Number(order) || 2);
    this.transitions = new Map();
    this.starters = [];
  }

  normalizeTokens(line) {
    if (Array.isArray(line)) {
      return line.map((t) => String(t).trim()).filter(Boolean);
    }
    const trimmed = String(line).trim();
    if (!trimmed) return [];
    if (/\s+/.test(trimmed)) {
      return trimmed.split(/\s+/);
    }
    return Array.from(trimmed);
  }

  train(corpus) {
    this.transitions.clear();
    this.starters = [];

    const lines = Array.isArray(corpus)
      ? corpus
      : String(corpus)
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);

    for (const rawLine of lines) {
      const tokens = this.normalizeTokens(rawLine);
      if (tokens.length <= this.order) continue;

      const padded = [
        ...Array(this.order).fill("^"),
        ...tokens,
        "$",
      ];

      for (let i = 0; i <= padded.length - this.order - 1; i++) {
        const state = padded.slice(i, i + this.order).join("\u0000");
        const nextToken = padded[i + this.order];

        if (!this.transitions.has(state)) {
          this.transitions.set(state, new Map());
        }
        const nextMap = this.transitions.get(state);
        nextMap.set(nextToken, (nextMap.get(nextToken) || 0) + 1);

        if (i === 0) {
          this.starters.push(state);
        }
      }
    }
  }

  pickWeighted(nextMap) {
    let total = 0;
    for (const count of nextMap.values()) {
      total += count;
    }
    let roll = Math.random() * total;
    for (const [token, count] of nextMap.entries()) {
      roll -= count;
      if (roll <= 0) return token;
    }
    return "$";
  }

  generate(maxLength = 120, joiner = "") {
    if (this.transitions.size === 0 || this.starters.length === 0) {
      return "";
    }

    let currentState =
      this.starters[Math.floor(Math.random() * this.starters.length)];
    const result = [];

    while (result.join(joiner).length < maxLength) {
      const nextMap = this.transitions.get(currentState);
      if (!nextMap) break;

      const nextToken = this.pickWeighted(nextMap);
      if (nextToken === "$") break;

      result.push(nextToken);
      const stateParts = currentState.split("\u0000");
      stateParts.shift();
      stateParts.push(nextToken);
      currentState = stateParts.join("\u0000");
    }

    return result.join(joiner);
  }
}

document.addEventListener("DOMContentLoaded", () => {
  const corpusInput = document.getElementById("corpus-input");
  const orderSelect = document.getElementById("order-select");
  const lengthInput = document.getElementById("length-input");
  const trainBtn = document.getElementById("train-btn");
  const generateBtn = document.getElementById("generate-btn");
  const outputText = document.getElementById("output-text");
  const statsText = document.getElementById("stats-text");

  const CORPUS_URL = "./data.json"; // 実際のファイル名が deta.json なら変更
  let engine = new MarkovEngine(Number(orderSelect?.value || 2));
  let loadedCorpus = null;

  const syncTabCount = () => {
    const tabCount = document.querySelectorAll(".tab-bar .tab").length;
    if (tabCount > 0) {
      document.documentElement.style.setProperty(
        "--tab-number-of-items",
        String(tabCount)
      );
    }
  };

  const trainFromCurrentSource = () => {
    const order = Number(orderSelect?.value || 2);
    engine = new MarkovEngine(order);

    const rawTextarea = corpusInput?.value.trim() || "";
    if (rawTextarea) {
      engine.train(rawTextarea);
    } else if (Array.isArray(loadedCorpus)) {
      engine.train(loadedCorpus);
    }

    if (statsText) {
      statsText.textContent = `状態数: ${engine.transitions.size}`;
    }
  };

  const loadJsonCorpus = async (url = CORPUS_URL) => {
    const resolvedUrl = new URL(url, window.location.href).href;

    if (outputText) {
      outputText.textContent = "読み込み中…";
    }
    if (statsText) {
      statsText.textContent = `取得中: ${resolvedUrl}`;
    }

    try {
      const res = await fetch(resolvedUrl, { cache: "no-store" });
      const rawText = await res.text();
      const preview = rawText.replace(/\s+/g, " ").slice(0, 120);

      if (!res.ok) {
        throw new Error(`HTTP ${res.status} / 先頭: ${preview}`);
      }

      const data = JSON.parse(rawText);
      const corpus = Array.isArray(data) ? data : data.corpus;
      if (!Array.isArray(corpus)) {
        throw new Error(`corpus 配列なし / 先頭: ${preview}`);
      }

      loadedCorpus = corpus;
      if (corpusInput) {
        corpusInput.placeholder = `${url} から ${corpus.length} 文を読み込み済み（手入力で上書き可）`;
      }
      trainFromCurrentSource();
      if (outputText) {
        outputText.textContent = "準備完了。「生成する」を押してください。";
      }
    } catch (err) {
      if (outputText) {
        outputText.textContent = "読み込みに失敗しました。";
      }
      if (statsText) {
        statsText.textContent = `JSON読み込み失敗 (${resolvedUrl}): ${err.message}`;
      }
    }
  };

  syncTabCount();
  loadJsonCorpus(CORPUS_URL);

  orderSelect?.addEventListener("change", trainFromCurrentSource);

  trainBtn?.addEventListener("click", () => {
    if (!corpusInput?.value.trim()) {
      loadJsonCorpus(CORPUS_URL);
      return;
    }
    trainFromCurrentSource();
  });

  generateBtn?.addEventListener("click", () => {
    if (engine.transitions.size === 0) {
      trainFromCurrentSource();
    }
    const maxLen = Math.max(10, Math.min(500, Number(lengthInput?.value) || 120));
    const generated = engine.generate(maxLen, "");
    if (outputText) {
      outputText.textContent = generated || "学習データが短すぎるか空です。";
    }
  });
});
