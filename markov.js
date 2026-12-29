class MarkovEngine {
  constructor(order = 2) {
    this.order = Math.max(1, Number(order) || 2);
    this.transitions = new Map();
    this.starters = [];
  }

  tokenize(text) {
    const trimmed = text.trim();
    if (!trimmed) return [];
    if (/\s+/.test(trimmed)) {
      return trimmed.split(/\s+/);
    }
    return Array.from(trimmed);
  }

  train(corpusText) {
    this.transitions.clear();
    this.starters = [];

    const lines = corpusText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

    for (const line of lines) {
      const tokens = this.tokenize(line);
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

  let engine = new MarkovEngine(Number(orderSelect.value));
  let useSpaceJoin = false;

  const syncTabCount = () => {
    const tabCount = document.querySelectorAll(".tab-bar .tab").length;
    if (tabCount > 0) {
      document.documentElement.style.setProperty(
        "--tab-number-of-items",
        String(tabCount)
      );
    }
  };

  const runTrain = () => {
    const order = Number(orderSelect.value);
    const text = corpusInput.value;
    useSpaceJoin = /\s+/.test(text.trim());
    engine = new MarkovEngine(order);
    engine.train(text);
    statsText.textContent = `状態数: ${engine.transitions.size}`;
  };

  syncTabCount();
  trainBtn.addEventListener("click", runTrain);

  generateBtn.addEventListener("click", () => {
    if (engine.transitions.size === 0) {
      runTrain();
    }
    const maxLen = Math.max(10, Math.min(500, Number(lengthInput.value) || 120));
    const generated = engine.generate(maxLen, useSpaceJoin ? " " : "");
    outputText.textContent = generated || "学習データが短すぎるか空です。";
  });
});
