(function () {
  const ROOT = (window.BTE = window.BTE || {});

  const EDGE_AUTH_URL = "https://edge.microsoft.com/translate/auth";
  const API_URL = "https://api.cognitive.microsofttranslator.com/translate";
  const API_VERSION = "3.0";
  const BING_HOME = "https://www.bing.com/translator";
  const BING_TOKEN_TTL_MS = 8 * 60 * 1000;
  // Tokens are shared between tabs for their lifetime.
  const SHARED_TOKENS_KEY = "bteMicrosoftTokensV1";

  function readSharedTokens() {
    const area = globalThis.chrome && chrome.storage && chrome.storage.local;
    if (!area) return Promise.resolve(null);
    return new Promise((resolve) => {
      try {
        area.get([SHARED_TOKENS_KEY], (data) => resolve((data && data[SHARED_TOKENS_KEY]) || null));
      } catch (_error) {
        resolve(null);
      }
    });
  }

  function writeSharedTokens(patch) {
    const area = globalThis.chrome && chrome.storage && chrome.storage.local;
    if (!area) return;
    readSharedTokens().then((current) => {
      try {
        area.set({ [SHARED_TOKENS_KEY]: { ...(current || {}), ...patch } }, () => void chrome.runtime.lastError);
      } catch (_error) {
      }
    });
  }

  function parseJsonSafe(text) {
    try {
      return text ? JSON.parse(text) : null;
    } catch (_error) {
      return null;
    }
  }


  function decodeJwtExpiry(token) {
    try {
      const parts = String(token || "").split(".");
      if (parts.length < 2) return Date.now() + 8 * 60 * 1000;
      const payload = parts[1].replace(/-/g, "+").replace(/_/g, "/");
      const normalized = payload + "=".repeat((4 - (payload.length % 4)) % 4);
      const decoded = atob(normalized);
      const json = JSON.parse(decoded);
      if (json && Number.isFinite(json.exp)) {
        return json.exp * 1000;
      }
    } catch (_error) {
    }
    return Date.now() + 8 * 60 * 1000;
  }

  function isArrayLikeTextList(texts) {
    return Array.isArray(texts) && texts.length > 0;
  }

  class MicrosoftEngine {
    constructor() {
      this.name = "microsoft";
      this.maxItemsPerRequest = 16;
      this.maxCharsPerRequest = 4500;
      this.baseIntervalMs = 120;
      this.minIntervalMs = 120;
      this.maxIntervalMs = 2000;
      this.consecutiveFailures = 0;
      this.lastRequestAt = 0;
      this.authToken = "";
      this.authExpiresAt = 0;
      this.authPromise = null;
      this.authFailedUntil = 0;
      this.authBaseCooldownMs = 2 * 60 * 1000;
      this.authMaxCooldownMs = 30 * 60 * 1000;
      this.authCooldownMs = this.authBaseCooldownMs;
      this.authFailStreak = 0;
      this.bing = { ig: "", iid: "", token: "", key: "", host: "https://www.bing.com/", at: 0, count: 0 };
      this.bingPromise = null;
      this.lastError = null;
    }

    async ensureBingTokens(force) {
      if (!force && this.bing.ig && this.bing.token && Date.now() - this.bing.at < BING_TOKEN_TTL_MS) {
        return this.bing;
      }
      if (this.bingPromise) return this.bingPromise;
      this.bingPromise = (async () => {
        if (!force) {
          const shared = await readSharedTokens();
          const bing = shared && shared.bing;
          if (bing && bing.ig && bing.token && Date.now() - (bing.at || 0) < BING_TOKEN_TTL_MS) {
            this.bing = { ...bing, count: 0 };
            return this.bing;
          }
        }
        const res = await this.request(BING_HOME, { method: "GET", credentials: "omit" });
        const html = String(res.text || "");
        const ig = (html.match(/IG:"([A-Za-z0-9]+)"/) || [])[1] || "";
        const abuse = html.match(/params_AbusePreventionHelper\s*=\s*\[([0-9]+),\s*"([^"]+)"/);
        const iid = (html.match(/data-iid="([^"]+)"/) || [])[1] || "translator.5023";
        if (!ig || !abuse) {
          throw Object.assign(new Error("Bing translator tokens unavailable"), { status: res.status || 0 });
        }
        this.bing = { ig, iid, key: abuse[1], token: abuse[2], host: "https://www.bing.com/", at: Date.now(), count: 0 };
        writeSharedTokens({ bing: { ig, iid, key: abuse[1], token: abuse[2], host: this.bing.host, at: this.bing.at } });
        return this.bing;
      })().finally(() => {
        this.bingPromise = null;
      });
      return this.bingPromise;
    }

    async translateWithBingWeb(texts, options) {
      const target = this.normalizeTarget(options?.targetLanguage);
      const rawSource = String(options?.sourceLanguage || "").trim();
      const from = !rawSource || rawSource === "auto" || rawSource === "auto-detect"
        ? "zh-Hans"
        : (rawSource.toLowerCase().startsWith("zh") ? "zh-Hans" : rawSource);
      await this.ensureBingTokens(false);

      // Built per attempt, so a retry after 205 (expired) uses the new token.
      const buildBody = (value) =>
        `&fromLang=${encodeURIComponent(from)}&to=${encodeURIComponent(target)}` +
        `&text=${encodeURIComponent(value)}` +
        `&token=${encodeURIComponent(this.bing.token)}&key=${encodeURIComponent(this.bing.key)}`;

      const post = async (value, retried) => {
        if (options.valid?.() === false) throw new Error("Cancelled");
        this.bing.count += 1;
        const tokens = this.bing;
        const url = `${tokens.host}ttranslatev3?isVertical=1&IG=${tokens.ig}&IID=${tokens.iid}.${this.bing.count}`;
        const res = await this.request(url, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: buildBody(value), signal:options.signal,
          credentials: "omit",
        });
        if (res.status === 429 || res.status === 401) {
          this.noteRateLimited();
          throw Object.assign(new Error(`Bing rate limited (${res.status})`), { status: res.status });
        }
        const payload = parseJsonSafe(res.text);
        const statusCode = payload?.StatusCode || payload?.statusCode || 200;
        if (statusCode === 205 && !retried) {
          await this.ensureBingTokens(true);
          return post(value, true);
        }
        if (!Array.isArray(payload)) {
          throw Object.assign(new Error(`Bing returned no translation (${res.status || "no response"})`), {
            status: res.status >= 400 ? res.status : 502,
          });
        }
        return payload?.[0]?.translations?.[0]?.text;
      };

      const flat = texts.map((t) => String(t || "").replace(/\s*\n+\s*/g, " "));
      if (!flat.some((t) => t.trim())) return texts.map(() => null);

      const SEP = "\n@@@\n";
      const SPLIT_RE = /\s*@@@\s*/;

      const translateChunkOfTexts = async (items, depth) => {
        const usable = items.filter((t) => t.trim());
        if (!usable.length) return items.map(() => null);
        if (items.length === 1) {
          const out = await post(items[0], false);
          return [this.sanitizeOutput(out, items[0])];
        }
        const joined = await post(items.join(SEP), false);
        const parts = typeof joined === "string" ? joined.split(SPLIT_RE) : [];
        if (parts.length === items.length && parts.every(part => part.trim())) {
          return items.map((input, i) => this.sanitizeOutput(parts[i], input));
        }
        throw Object.assign(new Error("Bing response lost boundaries"), {status:502, reason:"alignment"});
      };

      const out = await translateChunkOfTexts(flat, 0);
      this.noteSuccess();
      return out;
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

    async fetchEdgeAuthToken() {
      if (this.authPromise) return this.authPromise;
      this.authPromise = this.request(EDGE_AUTH_URL, {
        method: "GET",
        credentials: "omit",
      })
        .then(async (response) => {
          if (!response.ok) {
            throw Object.assign(new Error(`Edge auth failed (${response.status})`), { status: response.status });
          }
          const token = String(response.text || "").trim();
          if (!token) {
            throw new Error("Edge auth returned empty token");
          }
          this.authToken = token;
          this.authExpiresAt = decodeJwtExpiry(token);
          writeSharedTokens({ edge: { token, expiresAt: this.authExpiresAt } });
          this.authFailedUntil = 0;
          this.authFailStreak = 0;
          this.authCooldownMs = this.authBaseCooldownMs;
          return token;
        })
        .catch((error) => {
          this.authFailStreak = Math.min(this.authFailStreak + 1, 5);
          this.authCooldownMs = Math.min(
            this.authMaxCooldownMs,
            this.authBaseCooldownMs * Math.pow(2, this.authFailStreak - 1)
          );
          this.authFailedUntil = Date.now() + this.authCooldownMs;
          throw error;
        })
        .finally(() => {
          this.authPromise = null;
        });
      return this.authPromise;
    }

    async request(url, init) {
      return ROOT.transport(url,init,3200);
    }

    async ensureToken(force) {
      const skewMs = 60 * 1000;
      if (!force && this.authToken && Date.now() + skewMs < this.authExpiresAt) {
        return this.authToken;
      }
      const shared = force ? null : await readSharedTokens();
      const edge = shared && shared.edge;
      if (edge && edge.token && Date.now() + skewMs < Number(edge.expiresAt || 0)) {
        this.authToken = edge.token;
        this.authExpiresAt = Number(edge.expiresAt);
        return this.authToken;
      }
      if (Date.now() < this.authFailedUntil) {
        throw Object.assign(new Error("Edge auth temporarily unavailable"), { status: 503 });
      }
      return this.fetchEdgeAuthToken();
    }

    normalizeTarget(targetLanguage) {
      const raw = String(targetLanguage || "en").trim();
      return raw || "en";
    }

    sanitizeOutput(value, input) {
      if (typeof value !== "string") return null;
      const out = value.trim();
      if (!out || out === String(input || "").trim()) return null;
      return out;
    }

    buildUrl(targetLanguage, sourceLanguage) {
      const query = new URLSearchParams();
      query.set("api-version", API_VERSION);
      query.append("to", this.normalizeTarget(targetLanguage));
      let from = String(sourceLanguage || "").trim();
      // The v3 API only knows the script-tagged Chinese codes; "zh-CN" is rejected with a 400.
      if (/^zh/i.test(from)) {
        from = /^zh[-_](tw|hk|mo|hant)/i.test(from) ? "zh-Hant" : "zh-Hans";
      }
      if (from && from !== "auto" && from !== "auto-detect") {
        query.set("from", from);
      }
      return `${API_URL}?${query.toString()}`;
    }

    async performTranslateRequest(url, body, headers, signal) {
      const response = await this.request(url, {
        method: "POST",
        headers,
        body: JSON.stringify(body), signal,
      });
      const payload = parseJsonSafe(response.text);
      if (!response.ok) {
        const code = response.status;
        if (code === 429 || code === 503) this.noteRateLimited();
        const reason = payload?.error?.message || response.statusText || "request failed";
        throw Object.assign(new Error(`Microsoft translation failed (${code}): ${reason}`), {
          status: code,
          payload,
        });
      }
      this.noteSuccess();
      if (!Array.isArray(payload) || payload.length !== body.length || payload.some(row=>typeof row?.translations?.[0]?.text !== "string")) {
        throw Object.assign(new Error("Microsoft translation count mismatch"), {status:502});
      }
      return payload;
    }

    async translateWithAzure(texts, options) {
      const key = String(options?.microsoftApiKey || "").trim();
      if (!key) {
        throw new Error("Azure key is missing");
      }
      const region = String(options?.microsoftRegion || "").trim();
      const url = this.buildUrl(options?.targetLanguage, options?.sourceLanguage);
      const headers = {
        "Content-Type": "application/json",
        "Ocp-Apim-Subscription-Key": key,
      };
      if (region) {
        headers["Ocp-Apim-Subscription-Region"] = region;
      }
      const body = texts.map((text) => ({ Text: text }));
      const payload = await this.performTranslateRequest(url, body, headers, options.signal);
      return payload.map((row, index) => this.sanitizeOutput(row?.translations?.[0]?.text, texts[index]));
    }

    async translateWithEdgeToken(texts, options) {
      const token = await this.ensureToken();
      if (options.valid?.() === false) throw new Error("Cancelled");
      const url = this.buildUrl(options?.targetLanguage, options?.sourceLanguage);
      const headers = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      };
      const body = texts.map((text) => ({ Text: text }));
      try {
        const payload = await this.performTranslateRequest(url, body, headers, options.signal);
        return payload.map((row, index) => this.sanitizeOutput(row?.translations?.[0]?.text, texts[index]));
      } catch (error) {
        if (error?.status === 401 || error?.status === 403) {
          this.authToken = "";
          this.authExpiresAt = 0;
          const renewed = await this.ensureToken(true);
          if (options.valid?.() === false) throw new Error("Cancelled");
          headers.Authorization = `Bearer ${renewed}`;
          const retryPayload = await this.performTranslateRequest(url, body, headers, options.signal);
          return retryPayload.map((row, index) => this.sanitizeOutput(row?.translations?.[0]?.text, texts[index]));
        }
        throw error;
      }
    }

    buildGroups(texts) {
      const groups = [];
      let current = [];
      let charCount = 0;
      texts.forEach((text) => {
        const addition = text.length;
        if (current.length > 0 && (current.length >= this.maxItemsPerRequest || charCount + addition > this.maxCharsPerRequest)) {
          groups.push(current);
          current = [];
          charCount = 0;
        }
        current.push(text);
        charCount += addition;
      });
      if (current.length) groups.push(current);
      return groups;
    }

    async translate(texts, options) {
      if (!isArrayLikeTextList(texts)) return [];
      const safeTexts = texts.map((text) => String(text || ""));
      if (!safeTexts.some((text) => text.trim())) {
        return new Array(safeTexts.length).fill(null);
      }
      const priority = options?.priority;
      const groups = this.buildGroups(safeTexts);
      if (groups.length <= 1) {
        return this.schedule(() => this.translateChunk(safeTexts, options), priority, options?.valid);
      }
      return ROOT.runEngineGroups(groups, (group) =>
        this.schedule(() => this.translateChunk(group, options), priority, options?.valid)
      );
    }

    async translateChunk(safeTexts, options) {
      if (options?.microsoftUseAzure && String(options?.microsoftApiKey || "").trim()) {
        try {
          return await this.translateWithAzure(safeTexts, options);
        } catch (_azureError) {
        }
      }
      // Prefer the structured array response. Avoid a second web login on a network timeout.
      try {
        const out = await this.translateWithEdgeToken(safeTexts, options);
        this.lastError = null;
        return out;
      } catch (error) {
        this.lastError = error.status === 429 ? "rate-limited" : "unavailable";
        if (!error.status || error.status === 429 || options.valid?.() === false) throw error;
        const out = await this.translateWithBingWeb(safeTexts, options);
        this.lastError = null;
        return out;
      }
    }
  }

  ROOT.MicrosoftEngine = MicrosoftEngine;
})();
