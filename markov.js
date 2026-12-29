// markov.js
// Markov-AI-ARU-NINGEN 用：文節配列コーパス対応マルコフ連鎖エンジン（最大文字数まで連続生成）

export class MarkovEngine {
  /**
   * @param {Object} options
   * @param {number} [options.order=1] マルコフ連鎖の次数（1, 2, 3...）
   * @param {boolean} [options.preventImmediateRepeat=true] 直前と同じ文節の連続を弾くか
   * @param {number} [options.maxSentenceTokens=40] 1文あたりの最大文節数
   */
  constructor(options = {}) {
    this.order = Math.max(1, Number(options.order) || 1);
    this.preventImmediateRepeat = options.preventImmediateRepeat !== false;
    this.maxSentenceTokens = Math.max(1, Number(options.maxSentenceTokens) || 40);

    this.startKeys = [];
    this.transitions = new Map(); // key -> Array<{ next: string, weight: number }>
    this.sourceSentences = [];
  }

  /**
   * data.json の corpus 配列（文節配列の配列、または文字列配列）を学習する
   * @param {Array<Array<string> | string>} corpus
   */
  train(corpus) {
    this.startKeys = [];
    this.transitions.clear();
    this.sourceSentences = [];

    if (!Array.isArray(corpus)) return;

    for (const item of corpus) {
      const tokens = this.#normalizeItem(item);
      if (tokens.length === 0) continue;

      this.sourceSentences.push(tokens);

      const startKey = this.#makeKey(tokens.slice(0, this.order));
      this.startKeys.push(startKey);

      for (let i = 0; i < tokens.length; i++) {
        const keyTokens = tokens.slice(i, i + this.order);
        if (keyTokens.length < this.order && i > 0) continue;

        const key = this.#makeKey(keyTokens);
        const nextToken = i + this.order < tokens.length ? tokens[i + this.order] : null;
        this.#addTransition(key, nextToken ?? "__END__", 1);
      }
    }
  }

  /**
   * 1文を生成する
   * @param {Object} [options]
   * @param {number} [options.maxTokens]
   * @returns {string}
   */
  generateSentence(options = {}) {
    if (this.startKeys.length === 0) return "";

    const maxTokens = Math.max(1, Number(options.maxTokens) || this.maxSentenceTokens);
    const startKey = this.#pickRandom(this.startKeys);
    const tokens = startKey.split("\u0000").filter(Boolean);

    let lastToken = tokens[tokens.length - 1] ?? "";

    for (let step = tokens.length; step < maxTokens; step++) {
      const contextKey = this.#makeKey(tokens.slice(-this.order));
      const candidates = this.transitions.get(contextKey);
      if (!candidates || candidates.length === 0) break;

      const picked = this.#pickNextCandidate(candidates, lastToken);
      if (!picked || picked === "__END__") break;

      tokens.push(picked);
      lastToken = picked;

      if (/[。！？]$/.test(picked)) {
        break;
      }
    }

    return tokens.join("").trim();
  }

  /**
   * 指定した最大文字数に達するまで文を繋ぎ続ける
   * @param {number} maxChars
   * @param {Object} [options]
   * @param {string} [options.separator="\n"] 文と文の区切り文字
   * @param {number} [options.maxSentences=200] 安全弁：最大文数
   * @param {number} [options.maxRetriesPerSentence=20] 1文生成の最大リトライ回数
   * @param {boolean} [options.avoidDuplicateSentence=true] 直前と同一文の連続を弾くか
   * @param {"clamp" | "skip"} [options.overflowMode="clamp"] 超過時の扱い
   * @returns {string}
   */
  generateUntilMaxChars(maxChars, options = {}) {
    const limit = Math.max(1, Number(maxChars) || 1);
    const {
      separator = "\n",
      maxSentences = 200,
      maxRetriesPerSentence = 20,
      avoidDuplicateSentence = true,
      overflowMode = "clamp",
    } = options;

    if (this.startKeys.length === 0) return "";

    let output = "";
    let prevSentence = "";
    let sentenceCount = 0;
    let totalAttempts = 0;
    const maxTotalAttempts = maxSentences * maxRetriesPerSentence;

    while (output.length < limit && sentenceCount < maxSentences && totalAttempts < maxTotalAttempts) {
      let sentence = "";

      for (let retry = 0; retry < maxRetriesPerSentence; retry++) {
        totalAttempts++;
        const candidate = this.generateSentence();
        if (!candidate) continue;

        if (avoidDuplicateSentence && candidate === prevSentence && retry < maxRetriesPerSentence - 1) {
          continue;
        }
        sentence = candidate;
        break;
      }

      if (!sentence) break;

      if (!/[。！？]$/.test(sentence)) {
        sentence += "。";
      }

      const nextOutput = output ? `${output}${separator}${sentence}` : sentence;

      if (nextOutput.length > limit) {
        if (!output) {
          output = nextOutput.slice(0, limit);
          break;
        }
        if (overflowMode === "skip") {
          break;
        }
        output = nextOutput.slice(0, limit);
        break;
      }

      output = nextOutput;
      prevSentence = sentence;
      sentenceCount++;
    }

    return output;
  }

  #normalizeItem(item) {
    if (Array.isArray(item)) {
      return item.map((s) => String(s).trim()).filter(Boolean);
    }
    if (typeof item === "string") {
      const trimmed = item.trim();
      if (!trimmed) return [];
      const bySpace = trimmed.split(/\s+/).filter(Boolean);
      return bySpace.length > 1 ? bySpace : Array.from(trimmed);
    }
    return [];
  }

  #makeKey(tokens) {
    return tokens.join("\u0000");
  }

  #addTransition(key, next, weight) {
    let list = this.transitions.get(key);
    if (!list) {
      list = [];
      this.transitions.set(key, list);
    }
    const existing = list.find((entry) => entry.next === next);
    if (existing) {
      existing.weight += weight;
    } else {
      list.push({ next, weight });
    }
  }

  #pickNextCandidate(candidates, lastToken) {
    let filtered = candidates;
    if (this.preventImmediateRepeat && candidates.length > 1) {
      const nonRepeat = candidates.filter((c) => c.next !== lastToken);
      if (nonRepeat.length > 0) {
        filtered = nonRepeat;
      }
    }

    const totalWeight = filtered.reduce((sum, c) => sum + c.weight, 0);
    if (totalWeight <= 0) return this.#pickRandom(filtered).next;

    let r = Math.random() * totalWeight;
    for (const entry of filtered) {
      r -= entry.weight;
      if (r <= 0) return entry.next;
    }
    return filtered[filtered.length - 1].next;
  }

  #pickRandom(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }
}

/**
 * data.json を読み込んで UI 要素と接続する初期化ヘルパー
 * @param {Object} config
 * @param {string} config.dataUrl
 * @param {HTMLInputElement | HTMLTextAreaElement} config.maxCharsInput
 * @param {HTMLSelectElement} [config.orderSelect]
 * @param {HTMLButtonElement} config.generateButton
 * @param {HTMLElement} config.outputElement
 * @param {string} [config.separator="\n"]
 */
export async function initMarkovApp(config) {
  const {
    dataUrl = "./data.json",
    maxCharsInput,
    orderSelect,
    generateButton,
    outputElement,
    separator = "\n",
  } = config;

  const response = await fetch(dataUrl, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`Failed to load ${dataUrl}: ${response.status}`);
  }
  const data = await response.json();
  const corpus = Array.isArray(data) ? data : data.corpus;

  const getOrder = () => (orderSelect ? Number(orderSelect.value) || 1 : 1);
  const engine = new MarkovEngine({ order: getOrder() });
  engine.train(corpus);

  if (orderSelect) {
    orderSelect.addEventListener("change", () => {
      engine.order = Math.max(1, getOrder());
      engine.train(corpus);
    });
  }

  generateButton.addEventListener("click", () => {
    const rawMax = Number(maxCharsInput.value);
    const maxChars = Number.isFinite(rawMax) && rawMax > 0 ? Math.floor(rawMax) : 300;
    outputElement.textContent = engine.generateUntilMaxChars(maxChars, { separator });
  });
}
