(function () {
  const ROOT = (window.BTE = window.BTE || {});

  const API_URL = "https://naveropenapi.apigw.ntruss.com/nmt/v1/translation";

  function parseJsonSafe(text) {
    try {
      return text ? JSON.parse(text) : null;
    } catch (_error) {
      return null;
    }
  }


  class PapagoEngine {
    constructor() {
      this.name = "papago";
      this.maxItemsPerRequest = 10;
      this.maxCharsPerRequest = 1000;
      this.baseIntervalMs = 120;
      this.minIntervalMs = 120;
      this.maxIntervalMs = 2000;
      this.consecutiveFailures = 0;
      this.lastRequestAt = 0;
      this.lastError = null;
    }

    noteRateLimited() {
      (ROOT.RateGovernor || {}).rateLimited?.(this);
    }

    noteSuccess() {
      (ROOT.RateGovernor || {}).success?.(this);
    }

    schedule(task, priority, valid) {
      return ROOT.RateGovernor.schedule(this, task, priority, valid);
    }

    async request(url, init) {
      return ROOT.transport(url,init,7500);
    }

    toPapagoLang(lang) {
      const lower = String(lang || "").toLowerCase().trim();
      const map = {
        zh: "zh-CN", "zh-cn": "zh-CN", "zh-hans": "zh-CN",
        "zh-hant": "zh-TW", "zh-tw": "zh-TW",
        en: "en", ja: "ja", ko: "ko", fr: "fr", ru: "ru", vi: "vi", id: "id",
        es: "es", de: "de", it: "it", pt: "pt", th: "th",
      };
      return map[lower] || lower.split("-")[0];
    }

    async translate(texts, options) {
      if (!Array.isArray(texts) || texts.length === 0) return [];
      const clientId = String(options?.papagoClientId || "").trim();
      const clientSecret = String(options?.papagoClientSecret || "").trim();
      if (!clientId || !clientSecret) {
        this.lastError = "missing-credentials";
        return new Array(texts.length).fill(null);
      }
      this.lastError = null;
      const rawSource = String(options?.sourceLanguage || "").toLowerCase().trim();
      const source = !rawSource || rawSource === "auto" || rawSource === "auto-detect"
        ? "zh-CN"
        : this.toPapagoLang(rawSource);
      const target = this.toPapagoLang(options?.targetLanguage) || "en";
      if (source === target) {
        return new Array(texts.length).fill(null);
      }
      const ctx = {signal:options.signal, clientId, clientSecret, source, target };
      const priority = options?.priority;
      const settled = await Promise.allSettled(
        texts.map((text) => this.schedule(() => this.translateSingle(String(text), ctx), priority, options?.valid))
      );
      return ROOT.fromSettledResults(settled);
    }

    async translateSingle(text, ctx) {
      if (!text.trim()) return null;
      const body = new URLSearchParams({ source: ctx.source, target: ctx.target, text });
      const res = await this.request(API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-NCP-APIGW-API-KEY-ID": ctx.clientId,
          "X-NCP-APIGW-API-KEY": ctx.clientSecret,
        },
        body: body.toString(),signal:ctx.signal,
        credentials: "omit",
      });
      const data = parseJsonSafe(res.text);
      if (!res.ok || !data || data.error || !data.message) {
        const code = data?.error?.errorCode || res.status;
        this.lastError = String(code || "unknown");
        if (res.status === 429) this.noteRateLimited();
        throw new Error(`Papago error ${code}`);
      }
      const translated = String(data.message?.result?.translatedText || "").trim();
      this.noteSuccess();
      return translated && translated !== text.trim() ? translated : null;
    }
  }

  ROOT.PapagoEngine = PapagoEngine;
})();
