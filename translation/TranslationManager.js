(function () {
  const ROOT = (window.BTE = window.BTE || {});

  const NEGATIVE_CACHE_SENTINEL = "__BTE_NO_TRANSLATION__";
  const NEGATIVE_CACHE_TTL_MS = 2 * 60 * 1000;

  const COUNT_LABEL_MAX_CHARS = 4;
  const COUNT_UNIT_VALUE = {
    亿: 1e8, 億: 1e8,
    千万: 1e7, 千萬: 1e7,
    百万: 1e6, 百萬: 1e6,
    十万: 1e5, 十萬: 1e5,
    万: 1e4, 萬: 1e4,
    千: 1e3,
  };
  const COUNT_UNIT = "亿|億|千万|千萬|百万|百萬|十万|十萬|万|萬|千";
  const COUNT_PART = new RegExp("(\\d+(?:\\.\\d+)?)\\s*(" + COUNT_UNIT + ")", "g");
  const CHINESE_COUNT = new RegExp("(?:\\d+(?:\\.\\d+)?\\s*(?:" + COUNT_UNIT + "))+", "g");

  function storageLocalSet(payload) {
    if (!globalThis.chrome || !globalThis.chrome.storage || !globalThis.chrome.storage.local) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      try {
        globalThis.chrome.storage.local.set(payload, resolve);
      } catch (_error) {
        resolve();
      }
    });
  }

  const CACHE_LOG_ROLL_CHARS = 256 * 1024;
  const CACHE_MAX_LOGS = 8;

  function requestCacheCompaction() {
    try {
      globalThis.chrome.runtime.sendMessage({ type: "bte:cacheCompact" }, () => void globalThis.chrome.runtime.lastError);
    } catch (_error) {
    }
  }

  function createDeferred() {
    let resolve;
    let reject;
    const promise = new Promise((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  }

  class LruCache {
    constructor(limit) {
      this.limit = Math.max(50, limit || 2000);
      this.map = new Map();
    }

    setLimit(limit) {
      this.limit = Math.max(50, limit || 2000);
      this.prune();
    }

    get(key) {
      if (!this.map.has(key)) return undefined;
      const value = this.map.get(key);
      this.map.delete(key);
      this.map.set(key, value);
      return value;
    }

    set(key, value) {
      if (this.map.has(key)) {
        this.map.delete(key);
      }
      this.map.set(key, value);
      this.prune();
    }

    delete(key) {
      this.map.delete(key);
    }

    clear() {
      this.map.clear();
    }

    prune() {
      while (this.map.size > this.limit) {
        const oldest = this.map.keys().next().value;
        this.map.delete(oldest);
      }
    }
  }

  const playerWords=new Map(Object.entries({
    "画质":"Quality","自动":"Auto","自动画质":"Auto","原画":"Source","流畅":"Low","标清":"SD",
    "准高清":"SD","高清":"HD","超清":"Full HD","超高清":"UHD","极清":"UHD","超高清晰":"UHD",
    "高清高帧率":"HD 60fps","高帧率":"High FPS","高码率":"High bitrate","高码率版":"High bitrate",
    "杜比视界":"Dolby Vision","杜比音效":"Dolby Audio","杜比全景声":"Dolby Atmos","真彩":"True Color",
    "臻彩":"True Color","超分辨率":"Super resolution","智能超分":"AI upscaling","清晰度":"Quality",
    "大会员":"Premium","大会员专享":"Premium","登录后观看":"Sign in to watch","登录后可用":"Sign in",
    "中文字幕":"Chinese subtitles","英文字幕":"English subtitles","字幕开关":"Subtitles","字幕翻译":"Translate subtitles",
    "字幕背景":"Background","字幕比例":"Text scale","字幕字体":"Font","字幕描边":"Outline","字幕透明度":"Opacity",
    "字体描边方式":"Outline style","描边方式":"Outline style","无描边":"None","重墨":"Heavy","投影":"Shadow",
    "半透明背景":"Translucent background","背景色":"Background","背景色透明度":"Background opacity",
    "顶端":"Top","底端":"Bottom","上方":"Top","下方":"Bottom","默认样式":"Default","自动切换":"Auto",
    "超高清增强":"Enhanced UHD","高清增强":"Enhanced HD","增强":"Enhanced","智能修复":"AI enhancement",
    "智能高清":"Smart HD","高帧率模式":"High frame rate","画质增强":"Enhance quality","画质优先":"Best quality",
    "流畅优先":"Smooth playback","超清试看":"Preview","试看":"Preview","会员":"Premium","标准画质":"Standard",
    "中文（中国）":"Chinese (China)","中文（简体中文）":"Chinese (Simplified)","中文（繁体中文）":"Chinese (Traditional)",
    "简中":"Simplified Chinese","繁中":"Traditional Chinese","中文（自动识别）":"Chinese · Auto",
    "字幕":"Subtitles","字幕设置":"Subtitle settings","字幕列表":"Subtitle list","字幕语言":"Subtitle language",
    "选择字幕":"Select subtitles","显示字幕":"Show subtitles","关闭字幕":"Subtitles off","开启字幕":"Subtitles on",
    "开启":"On","打开":"On","关闭":"Off","无":"None","默认":"Default","中文":"Chinese","简体":"Simplified",
    "繁体":"Traditional","简体中文":"Chinese (Simplified)","中文（简体）":"Chinese (Simplified)","中文（繁体）":"Chinese (Traditional)",
    "繁体中文":"Chinese (Traditional)","中文简体":"Chinese (Simplified)","中文繁体":"Chinese (Traditional)",
    "英语":"English","英文":"English","日语":"Japanese","韩语":"Korean","法语":"French","德语":"German",
    "西班牙语":"Spanish","俄语":"Russian","自动生成":"Auto-generated","智能字幕":"Auto captions",
    "自动字幕":"Auto captions","自动翻译":"Auto-translate","双语字幕":"Bilingual subtitles","双语":"Bilingual",
    "字幕大小":"Subtitle size","字幕颜色":"Text color","字幕位置":"Position","字幕样式":"Style","字幕管理":"Manage subtitles",
    "字体大小":"Font size","字号":"Size","字体颜色":"Text color","字体":"Font","字体描边":"Outline","描边":"Outline",
    "背景颜色":"Background","背景不透明度":"Background opacity","背景透明度":"Background opacity","不透明度":"Opacity",
    "透明度":"Transparency","背景":"Background","位置":"Position","顶部":"Top","底部":"Bottom","居中":"Center",
    "小":"Small","中":"Medium","大":"Large","特大":"Extra large","标准":"Standard","跟随视频":"Match video",
    "跟随屏幕缩放":"Scale with screen","跟随播放器缩放":"Scale with player","恢复默认":"Reset","恢复默认设置":"Reset",
    "重置":"Reset","更多设置":"More settings","反馈":"Feedback","字幕反馈":"Report issue","添加字幕":"Add subtitles",
    "上传字幕":"Upload subtitles","下载字幕":"Download subtitles","字幕校对":"Edit subtitles","暂无字幕":"No subtitles",
    "AI字幕":"AI captions","AI生成":"AI-generated","机器翻译":"Machine translation","原文":"Original","原语言":"Original",
    "字幕由AI生成":"AI-generated captions","字幕由AI自动生成":"AI-generated captions","优先使用":"Prefer"
  }));
  function englishPlayerLabel(source){
    const text=source.replace(/\s+/g,"").replace(/\(/g,"（").replace(/\)/g,"）");
    if(playerWords.has(text))return playerWords.get(text);
    const auto=text.match(/^自动（([0-9]+P)(?:流畅|标清|高清|超清)?）$/i);
    if(auto)return "Auto ("+auto[1]+")";
    const quality=text.match(/^(8K|4K|2160P|1440P|1080P|720P|480P|360P|240P|HDR(?:10)?\+?)(\+|60帧|120帧|60FPS|120FPS)?(.*)$/i);
    if(quality){
      const [,res,extra="",desc]=quality;
      const suffix=extra.replace("帧","fps");
      const detail=desc.replace(/^(?:超高清|超清|极清|准高清|高清|标清|流畅)/,"");
      const label=playerWords.get(detail)||detail.replace(/^(60|120)帧$/,"$1fps");
      if(!/[㐀-鿿]/.test(label))return [res,suffix,label].filter(Boolean).join(" ");
    }
    const lang=text.match(/^(.+?)（(自动生成|智能字幕|AI生成|机器翻译|自动翻译)）$/);
    if(lang && playerWords.has(lang[1]))return playerWords.get(lang[1])+" · "+playerWords.get(lang[2]);
    return null;
  }

  class TranslationManager {
    constructor(settingsManager) {
      this.settingsManager = settingsManager;
      this.settings = null;
      const googleEngine = typeof ROOT.GoogleEngine === "function" ? new ROOT.GoogleEngine() : null;
      const deeplEngine = typeof ROOT.DeepLEngine === "function" ? new ROOT.DeepLEngine() : null;
      const microsoftEngine = typeof ROOT.MicrosoftEngine === "function" ? new ROOT.MicrosoftEngine() : null;
      const yandexEngine = typeof ROOT.YandexEngine === "function" ? new ROOT.YandexEngine() : null;
      const baiduEngine = typeof ROOT.BaiduEngine === "function" ? new ROOT.BaiduEngine() : null;
      const youdaoEngine = typeof ROOT.YoudaoEngine === "function" ? new ROOT.YoudaoEngine() : null;
      const papagoEngine = typeof ROOT.PapagoEngine === "function" ? new ROOT.PapagoEngine() : null;
      this.engines = {
        google: googleEngine,
        deepl: deeplEngine,
        microsoft: microsoftEngine,
        yandex: yandexEngine,
        baidu: baiduEngine,
        youdao: youdaoEngine,
        papago: papagoEngine,
      };
      this.metrics={};
      for(const [name,engine] of Object.entries(this.engines)){
        if(engine && ROOT.measureEngine)this.metrics[name]=ROOT.measureEngine(engine);
      }
      this.memoryCache = new LruCache(2000);
      this.persistentCache = new Map();
      this.sessionCache = new Map();
      this.sessionBytes = 0;
      this.SESSION_TTL_MS = 10 * 60 * 1000;
      this.SESSION_MAX_BYTES = 1024 * 1024;
      this.SESSION_TARGET_BYTES = 700 * 1024;
      this._lastSessionSweep = 0;

      this.IMPORTANT_MAX_LEN = 40;
      this.EPHEMERAL_AREAS = new Set(["danmaku", "comments"]);
      this.seenCounts = new Map();
      this.SEEN_COUNTS_MAX = 4000;
      this.persistBytes = 0;
      this.persistDirty = 0;
      this.sessionLog = new Map();
      this.logDirty = false;
      this.logSession = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
      this.logSeq = 0;
      this.persistentLoad = null;
      this.PERSIST_DEBOUNCE_MS = 5000;
      this.PERSIST_MIN_DIRTY = 25;
      this.pending = new Map();
      this.pendingDeferreds = new Set();
      this.knownOutputs = new Map();
      this.persistTimer = null;
      this.ready = false;
      this.changeUnsubscribe = null;
      this.singleQueue = [];
      this.singleQueueTimer = null;
      this.singleQueueDelayMs = 16;
      this.maxConcurrentBatches = 3;
      this._batchDurationSamples = [];
      this.statusListener = null;
      this.lastStatusOk = true;
      this._failStreak = 0;
      this._statusErrorThreshold = 3;
      this._engineWarnAt = {};
      this.engineStatus = null;
      this.properNouns = typeof ROOT.ProperNounResolver === "function" ? new ROOT.ProperNounResolver() : null;
      this.nameListeners = new Set();
      if (this.properNouns) {
        this.properNouns.onResolved = (phrase, label) => this.nameListeners.forEach((fn) => {
          try { fn(phrase, label); } catch (_error) { }
        });
      }
      this.engineHealth = {};
      this.generation = 0;
      this.requests=new Set();
      this.lastHealthState={};
      this.healthSaved = {};
      this.termCache = new Map();
      this.fallbackSources = new Map();
      // Failed text waits before it is retried; several callers poll.
      this.failureBackoff = new Map();
      this.FAILURE_BACKOFF_MIN_MS = 1800;
      this.FAILURE_BACKOFF_MAX_MS = 20000;
    }

    isBackingOff(key) {
      const entry = this.failureBackoff.get(key);
      if (!entry) return false;
      if (Date.now() < entry.until) return true;
      return false;
    }

    noteFailure(key) {
      const prev = this.failureBackoff.get(key);
      const delay = prev ? Math.min(this.FAILURE_BACKOFF_MAX_MS, prev.delay * 2) : this.FAILURE_BACKOFF_MIN_MS;
      this.failureBackoff.delete(key);
      this.failureBackoff.set(key, { until: Date.now() + delay, delay });
      if (this.failureBackoff.size > 5000) {
        this.failureBackoff.delete(this.failureBackoff.keys().next().value);
      }
    }

    _health(name) {
      if (!this.engineHealth[name]) {
        this.engineHealth[name] = { ok: 0, fail: 0, avgMs: 0, cooldownUntil: 0 };
      }
      return this.engineHealth[name];
    }

    cancelRequests(){
      this.generation++;
      for(const controller of this.requests)controller.abort();
      this.requests.clear();
      this.engineStatus=null;
      this.notifyStatus("ok");
    }
    noteEngineResult(name, succeeded, ms) {
      const h = this._health(name);
      if (h.ok + h.fail > 8) {
        h.ok *= 0.7;
        h.fail *= 0.7;
      }
      if (succeeded) {
        h.ok += 1;
        h.cooldownUntil = 0;
        h.avgMs = h.avgMs ? Math.round(h.avgMs * 0.7 + ms * 0.3) : ms;
      } else {
        h.fail += 1;
        h.cooldownUntil = Date.now() + Math.min(5 * 60 * 1000, 15000 * Math.min(h.fail, 8));
      }
      h.at = Date.now();
      if (["google","microsoft","yandex"].includes(name) &&
          (this.lastHealthState[name]!==succeeded || !this.healthSaved[name] || h.at-this.healthSaved[name]>15000)) {
        try {
          this.lastHealthState[name]=succeeded;
          this.healthSaved[name] = h.at;
          globalThis.chrome?.storage?.local?.set({["bteHealth_"+name]:{...h}}, () => void chrome.runtime.lastError);
        } catch (_) {}
      }
    }

    // Per-provider observations expire quickly. No source text or URL is shared.
    loadHealth() {
      const local = globalThis.chrome?.storage?.local;
      if (!local) return Promise.resolve();
      return new Promise(resolve => {
        const names = ["google","microsoft","yandex"];
        const merge = (name, entry) => {
          if (entry?.at > Date.now()-600000 && entry.at > (this.engineHealth[name]?.at || 0))
            this.engineHealth[name] = { ...entry };
        };
        this.healthListener = (changes, area) => {
          if (area === "local") names.forEach(n => merge(n, changes["bteHealth_"+n]?.newValue));
        };
        globalThis.chrome.storage.onChanged?.addListener(this.healthListener);
        try {
          local.get(names.map(n => "bteHealth_"+n), data => {
            names.forEach(n => merge(n,data?.["bteHealth_"+n]));
            resolve();
          });
        } catch (_) { resolve(); }
      });
    }

    _engineScore(name) {
      const h = this._health(name);
      const inCooldown = Date.now() < h.cooldownUntil;
      const total = h.ok + h.fail;
      const failRate = total ? h.fail / total : 0;
      const latency = h.avgMs || 750;
      return (inCooldown ? 1e6 : 0) + failRate * 1500 + latency;
    }

    officialName(normalizedRaw) {
      if (!this.properNouns || !this.properNouns.enabled) return null;
      this.properNouns.observe(normalizedRaw);
      return this.properNouns.lookup(normalizedRaw) || null;
    }

    onNameResolved(listener) {
      this.nameListeners.add(listener);
      return () => this.nameListeners.delete(listener);
    }

    applyProperNoun(sourceText, translated) {
      if (!this.properNouns || !this.properNouns.enabled) return translated;
      const canonical = this.properNouns.lookup(sourceText);
      return canonical || translated;
    }

    getEngineStatus() {
      const metrics=Object.fromEntries(Object.entries(this.metrics).map(([key,get])=>[key,get()]));
      return {selected:null,active:null,fellBack:false,reason:null,ok:true,at:0,...this.engineStatus,metrics};
    }

    _recordEngineStatus(primaryEngine, usedEngineBatch, anyTranslated, threw) {
      // A batch where every engine answered but nothing changed (English titles, numbers,
      // usernames, emoji) is not an engine failure. Recording it as one made the popup report
      // "Google Translate is unavailable / reason: failed" while Google was working fine.
      if (!anyTranslated && !threw) return;
      const active = anyTranslated ? (usedEngineBatch.find((engine) => engine) || primaryEngine) : null;
      const fellBack = !!(anyTranslated && active && active !== primaryEngine);
      let reason = null;
      if (fellBack || !anyTranslated) {
        const engine = this.engines[primaryEngine];
        reason = (engine && engine.lastError) || (anyTranslated ? "unavailable" : "failed");
      }
      this.engineStatus = {
        selectionBasis: this.settings.engine!=="auto" ? "manual" : fellBack ? "fallback" :
          (this.settings.preferredEngines?.[this.settings.targetLanguage]===active ? "preference" : "availability"),
        selected: primaryEngine,
        active: active || primaryEngine,
        fellBack,
        reason,
        ok: !!anyTranslated,
        at: Date.now(),
      };
    }

    _warnEngineThrottled(engineName, error) {
      if (ROOT.isExtensionAlive && !ROOT.isExtensionAlive()) return;
      const now = Date.now();
      if (now - (this._engineWarnAt[engineName] || 0) < 30000) return;
      this._engineWarnAt[engineName] = now;
      console.warn(`BTE ${engineName} unavailable, falling back:`, error && error.message ? error.message : error);
    }

    setStatusListener(fn) {
      this.statusListener = typeof fn === "function" ? fn : null;
    }

    notifyStatus(state) {
      const s = state === true ? "ok" : state === false ? "error" : state;
      this.lastStatusOk = s !== "error";
      if (this.statusListener) {
        try {
          this.statusListener(s);
        } catch (_error) {
        }
      }
    }

    async initialize() {
      if (this.ready) return;
      this.settings = await this.settingsManager.initialize();
      this.memoryCache.setLimit(this.settings.cache.maxEntries);
      // Small frames (ads, widgets) rarely translate anything: they load the saved cache on first use.
      const health = this.loadHealth();
      // Do not hold up local UI work for a large cache or a suspended storage process.
      if (!this.isSubFrame() && this.settings.cache.enabled) this.ensurePersistentCache();
      await Promise.race([health, new Promise(resolve => setTimeout(resolve, 100))]);
      this.settings = this.settingsManager.getSettings();
      this.changeUnsubscribe = this.settingsManager.onChange((nextSettings) => {

        if (this.settings.learn?.properNouns !== nextSettings.learn?.properNouns || ["enabled","targetLanguage","engine","regions","bilingual","glossary","packs","preferredEngines",
          "deepl","microsoft","youdao","papago","baidu"].some(k =>
            JSON.stringify(this.settings[k]) !== JSON.stringify(nextSettings[k]))) {
          this.cancelRequests();
          this.failureBackoff.clear();
          this.termCache.clear();
          this.fallbackSources.clear();
          for (const deferred of this.pendingDeferreds) deferred.resolve(null);
          this.pending.clear();
          this.properNouns?.queue?.splice(0);
        }
        if(nextSettings.enabled && nextSettings.engine==="youdao" && (this.settings.engine!=="youdao" || !this.settings.enabled))this.preconnect("https://openapi.youdao.com");
        this.settings = nextSettings;
        if (this.properNouns) {
          this.properNouns.setEnabled(nextSettings.learn && nextSettings.learn.properNouns);
          this.properNouns.setTargetLanguage(nextSettings.targetLanguage);
        }
        this.memoryCache.setLimit(nextSettings.cache.maxEntries);
        if (!nextSettings.cache.enabled) {
          this.memoryCache.clear();
        }
        this.prunePersistentCache();
      });
      if (this.properNouns) {
        this.properNouns.setEnabled(this.settings.learn && this.settings.learn.properNouns);
        this.properNouns.setTargetLanguage(this.settings.targetLanguage);
      }
      this.ready = true;
      this.warmUpEngines();
    }

    warmUpEngines() {
      try {
        if (!this.settings?.enabled || this.isSubFrame() || !Object.values(this.settings.regions).some(v => v === "translated" || v === "compare" || v === "both")) return;
        const engine = this.resolveEngine(this.settings, null);
        if(engine==="youdao") this.preconnect("https://openapi.youdao.com");
        const microsoft = this.engines.microsoft;
        if (engine === "microsoft" && microsoft && typeof microsoft.ensureToken === "function") {
          Promise.resolve(microsoft.ensureToken()).catch(() => {});
        }
        const yandex = this.engines.yandex;
        if (engine === "yandex" && yandex && typeof yandex.ensureSid === "function") {
          Promise.resolve(yandex.ensureSid(false)).catch(() => {});
        }
        if (engine === "google" || (this.settings.engine === "auto" && !this._health("google").cooldownUntil)) this.preconnect("https://translate.googleapis.com");
      } catch (_error) {
      }
    }

    preconnect(origin) {
      try {
        if (typeof document === "undefined" || window.top !== window.self) return;
        const add = () => {
          if (!document.head || document.querySelector(`link[data-bte-preconnect="${origin}"]`)) return;
          const link = document.createElement("link");
          link.rel = "preconnect";
          link.href = origin;
          link.crossOrigin = "anonymous";
          link.setAttribute("data-bte-owned", "1");
          link.setAttribute("data-bte-preconnect", origin);
          document.head.appendChild(link);
        };
        if (document.head) add();
        else document.addEventListener("DOMContentLoaded", add, { once: true });
      } catch (_error) {
      }
    }

    destroy() {
      if (this.healthListener) globalThis.chrome?.storage?.onChanged?.removeListener(this.healthListener);
      if (this.changeUnsubscribe) {
        this.changeUnsubscribe();
        this.changeUnsubscribe = null;
      }
      if (this.persistTimer) {
        clearTimeout(this.persistTimer);
        this.persistTimer = null;
      }
      if (this.singleQueueTimer) {
        clearTimeout(this.singleQueueTimer);
        this.singleQueueTimer = null;
      }
      this.settlePendingWork();
    }

    normalizeWhitespacePreservingLines(text) {
      const s = String(text || "");
      if (!s) return "";
      if (!s.includes("\r") && !s.includes("\n")) {
        return s.replace(/\s+/g, " ").trim();
      }
      return s
        .replace(/\r/g, "")
        .split("\n")
        .map((line) => line.replace(/\s+/g, " ").trim())
        .filter((line) => line.length > 0)
        .join("\n")
        .trim();
    }

    normalizeText(text) {
      return this.normalizeWhitespacePreservingLines(text);
    }

    applyBoundarySpacing(text, options) {
      const s = String(text || "");
      if (!s) return s;
      if (/https?:\/\//.test(s)) return s;
      if (!/[A-Za-z0-9+\/|]/.test(s)) return s;
      const protected_ = [];
      const protect = (m) => {
        protected_.push(m);
        return `\x02${protected_.length - 1}\x03`;
      };
      let working = s.replace(/\bBV[1-9A-Za-z]{10}\b/g, protect);
      if (!options || options.cjkDigits !== false) {
        working = working
          .replace(/([\u4e00-\u9fff])(\d)/g, "$1 $2")
          .replace(/(\d)([\u4e00-\u9fff])/g, "$1 $2");
      }
      working = working
        .replace(/([A-Za-z0-9])([+|])([A-Za-z0-9])/g, "$1 $2 $3")
        .replace(/\s{2,}/g, " ");
      if (protected_.length) {
        working = working.replace(/\x02(\d+)\x03/g, (_, i) => protected_[Number(i)]);
      }
      return working;
    }

    groupDigits(value) {
      if (!Number.isFinite(value)) return String(value);
      return (Math.round(value * 100) / 100).toLocaleString("en-US");
    }

    formatCompactCount(value, targetLanguage, style) {
      if (!Number.isFinite(value)) return String(value);
      const long = style === "long";
      let out;
      try {
        out = new Intl.NumberFormat(String(targetLanguage || "en"), {
          notation: "compact",
          compactDisplay: long ? "long" : "short",
          maximumFractionDigits: 1,
        }).format(value);
      } catch (_error) {
        return this.groupDigits(value);
      }
      if (long) return out;
      return out;
    }

    countStyleFor(text) {
      const remainder = String(text || "")
        .replace(CHINESE_COUNT, "")
        .replace(/[\s　+＋~～\-—]/g, "");
      if (/[。．.!！?？,，、;；:：]/.test(remainder)) return "long";
      return remainder.length <= COUNT_LABEL_MAX_CHARS ? "short" : "long";
    }

    resolveTargetLanguage(targetLanguage) {
      if (targetLanguage) return targetLanguage;
      if (this.settings && this.settings.targetLanguage) return this.settings.targetLanguage;
      return window.languageManager && window.languageManager.getCurrentLanguage
        ? window.languageManager.getCurrentLanguage()
        : "en";
    }

    parseCountChain(chain) {
      let total = 0;
      let matched = false;
      COUNT_PART.lastIndex = 0;
      let part;
      while ((part = COUNT_PART.exec(chain)) !== null) {
        const unitValue = COUNT_UNIT_VALUE[part[2]];
        if (!unitValue) continue;
        total += Number(part[1]) * unitValue;
        matched = true;
      }
      return matched ? total : null;
    }

    expandChineseCounts(text, targetLanguage) {
      const s = String(text || "");
      if (!/[万亿萬億千]/.test(s)) return s;
      const style = this.countStyleFor(s);
      return s.replace(CHINESE_COUNT, (chain) => {
        const value = this.parseCountChain(chain);
        return value === null ? chain : this.formatCompactCount(value, targetLanguage, style);
      });
    }

    localizeCountOnly(normalizedRaw, targetLanguage) {
      if (!/[万亿萬億千]/.test(normalizedRaw)) return null;
      const remainder = normalizedRaw.replace(CHINESE_COUNT, "").replace(/[\s　+＋~～\-—]/g, "");
      if (remainder) return null;
      return this.expandChineseCounts(normalizedRaw, this.resolveTargetLanguage(targetLanguage)) || null;
    }

    preprocessInputText(text) {
      // Leave numbers, product names and colloquialisms in their original sentence.
      return this.normalizeText(text);
    }

    localAnswer(text, targetLanguage, area) {
      return this.localizeCountOnly(text, targetLanguage) || ROOT.Slang?.line(text, targetLanguage, area) || null;
    }

    toTitleCase(text) {
      const small = new Set(["a", "an", "the", "and", "or", "of", "in", "on", "at", "to", "for", "with", "by", "vs"]);
      return String(text || "")
        .split(/\s+/)
        .filter(Boolean)
        .map((word, index) => {
          if (/[A-Z]/.test(word)) return word.charAt(0).toUpperCase() + word.slice(1);
          if (index > 0 && small.has(word)) return word;
          return word.charAt(0).toUpperCase() + word.slice(1);
        })
        .join(" ");
    }

    shouldTitleCase(text) {
      const value = String(text || "").trim();
      if (!value) return false;
      if (/[.?!,:;]/.test(value)) return false;
      const words = value.split(/\s+/);
      if (words.length > 4) return false;
      return words.every((word) => /^[A-Za-z][A-Za-z-]*$/.test(word));
    }

    // Full-width punctuation a translator left next to Latin text: "done。" -> "done."
    westernPunctuation(text) {
      if (!/[。，！？：；、（）]/.test(text)) return text;
      const map = { "。": ".", "，": ",", "！": "!", "？": "?", "：": ":", "；": ";", "、": ",", "（": "(", "）": ")" };
      return text
        .replace(/([A-Za-z0-9'")\]])\s*([。，！？：；、）])/g, (_m, before, p) => before + map[p] + (/[。，！？：；、]/.test(p) ? " " : ""))
        .replace(/([A-Za-z0-9.,!?])?\s*（\s*([A-Za-z0-9])/g, (_m, before, ch) => (before ? before + " (" : "(") + ch)
        .replace(/ +$/g, "").replace(/ +\n/g, "\n");
    }

    decodeEntities(text, input) {
      if (!text.includes("&")) return text;
      const src = String(input || "");
      return text.replace(/&(#39|#x27|#34|quot|apos|amp|lt|gt|nbsp);/g, (m, name) => {
        if (src.includes(m)) return m;
        return { "#39": "'", "#x27": "'", "#34": '"', quot: '"', apos: "'", amp: "&", lt: "<", gt: ">", nbsp: " " }[name];
      });
    }

    postprocessTranslationText(value, input, options) {
      if (typeof value !== "string") return null;
      let out = this.normalizeWhitespacePreservingLines(this.decodeEntities(value, input));
      const target = String((options && options.targetLanguage) || "en").toLowerCase();

      if (!/^(ja|zh|ko)/.test(target)) out = this.westernPunctuation(out);
      out = out
        .replace(/\s+([,.;:!?])/g, "$1")
        .replace(/([([{])\s+/g, "$1")
        .replace(/\s+([)\]}])/g, "$1")
        .replace(/\s{2,}/g, " ")
        .replace(/(\w)\s+['\u2019\u02bc]\s*(\w)/g, "$1'$2")
        .replace(/(\w)\s*['\u2019\u02bc]\s+(\w)/g, "$1'$2")
        .replace(/[\u2019\u02bc]/g, "'")
        .replace(/(\d)\s+\/\s+([a-zA-Z])/g, "$1/$2")
        .replace(/\/\s+([a-zA-Z])/g, "/$1")
        .trim();
      if (input && input.includes("\n") && !out.includes("\n")) {
        const restored = out.replace(/\s+([\u2460-\u2473\u2474-\u2487\u2488-\u249b])/g, "\n$1");
        if (restored.includes("\n")) out = restored.trimStart();
      }

      out = this.applyProperNoun(input, out);

      if (target === "en" && options?.titleCase && this.shouldTitleCase(out)) {
        out = this.toTitleCase(out);
      }
      if (!out) return null;
      if (out === input) return null;
      return out;
    }

    buildResult(translation, source, fromCache) {
      return {
        translation: translation || null,
        source: source || null,
        engine: source || null,
        fromCache: !!fromCache,
      };
    }

    buildKey(engine, sourceLanguage, targetLanguage, text) {
      return `v4-${engine}::${sourceLanguage || "auto"}::${targetLanguage}::${text}`;
    }

    getDictionaryTranslation(text) {
      if (!window.languageManager || typeof window.languageManager.getTranslation !== "function") {
        return null;
      }
      return window.languageManager.getTranslation(text) || null;
    }

    resolveEngineChain(settings, options) {
      const selected = (options && options.engine) || settings.engine || "google";
      const chain = [];
      const deeplFallbackEnabled = settings?.deepl?.fallbackToGoogle !== false;
      const isConfigured = (name) => {
        if (name === "deepl") {
          return !!(settings.deepl && settings.deepl.apiKey && settings.deepl.apiKey.trim());
        }
        if (name === "baidu") {
          return !!(settings.baidu && settings.baidu.appid && settings.baidu.appid.trim() &&
            settings.baidu.secret && settings.baidu.secret.trim());
        }
        if (name === "youdao") {
          return !!(settings.youdao && settings.youdao.appKey && settings.youdao.appKey.trim() &&
            settings.youdao.appSecret && settings.youdao.appSecret.trim());
        }
        if (name === "papago") {
          return !!(settings.papago && settings.papago.clientId && settings.papago.clientId.trim() &&
            settings.papago.clientSecret && settings.papago.clientSecret.trim());
        }
        return true;
      };
      const add = (name) => {
        if (!name) return;
        if (chain.includes(name)) return;
        if (!this.engines[name]) return;
        // Credentials authorize the selected provider only, never an implicit paid retry.
        if (name !== selected && (!["google","microsoft","yandex"].includes(name) ||
            (name === "microsoft" && settings.microsoft?.useAzure !== false && settings.microsoft?.apiKey?.trim()))) return;
        if (!isConfigured(name)) return;
        chain.push(name);
      };

      if (options && options.engineOnly && options.engine) {
        add(options.engine);
        return chain;
      }

      if (selected === "auto") {
        // Prefer a structured array API on a cold start, then use measured availability.
        const keyless = ["microsoft", "google", "yandex"]
          .filter((name) => this.engines[name])
          .sort((a, b) => this._engineScore(a) - this._engineScore(b));
        const preferred=settings.preferredEngines?.[options?.targetLanguage || settings.targetLanguage];
        if(keyless.includes(preferred) && this._health(preferred).cooldownUntil<=Date.now()) add(preferred);
        keyless.forEach(add);
        return chain;
      }

      add(selected);
      if (selected === "deepl") {
        if (deeplFallbackEnabled) {
          add("microsoft");
          add("google");
        }
      } else if (selected === "yandex") {
        add("microsoft");
        add("google");
      } else if (selected === "baidu" || selected === "youdao") {
        if (settings[selected] && settings[selected].fallback !== false) {
          add("microsoft");
          add("google");
        }
      } else if (selected === "papago") {
        if (settings.papago && settings.papago.fallback !== false) {
          add("microsoft");
          add("google");
        }
      } else {
        add(selected === "google" ? "microsoft" : "google");
        add("microsoft");
      }
      return chain;
    }

    batchItemLimit() {
      const name = this.settings ? this.resolveEngine(this.settings, null) : null;
      const engine = name && this.engines[name];
      return (engine && engine.maxItemsPerRequest) || 25;
    }

    resolveEngine(settings, options) {
      const chain = this.resolveEngineChain(settings, options);
      if (chain.length) return chain[0];
      return null;
    }

    isKnownTranslated(text, targetLanguage) {
      const bucket = this.knownOutputs.get(targetLanguage);
      if (!bucket) return false;
      return bucket.set.has(text);
    }

    rememberKnownTranslated(text, targetLanguage) {
      const normalized = this.preprocessInputText(text);
      if (!normalized) return;
      if (!this.knownOutputs.has(targetLanguage)) {
        this.knownOutputs.set(targetLanguage, { set: new Set(), queue: [] });
      }
      const bucket = this.knownOutputs.get(targetLanguage);
      if (bucket.set.has(normalized)) return;
      bucket.set.add(normalized);
      bucket.queue.push(normalized);
      while (bucket.queue.length > 6000) {
        const oldest = bucket.queue.shift();
        bucket.set.delete(oldest);
      }
    }

    isExpired(entry) {
      if (!entry) return true;
      if (!entry.expiresAt) return false;
      return entry.expiresAt <= Date.now();
    }

    _entryBytes(key, value) {
      return (String(key).length + String(value).length) * 2 + 48;
    }

    pruneSessionCache(force) {
      const now = Date.now();
      if (!force && now - this._lastSessionSweep < 1000) return;
      this._lastSessionSweep = now;
      for (const [key, entry] of this.sessionCache) {
        if (now - entry.at > this.SESSION_TTL_MS) {
          this.sessionBytes -= entry.bytes;
          this.sessionCache.delete(key);
        }
      }
      if (this.sessionBytes <= this.SESSION_MAX_BYTES) return;
      for (const [key, entry] of this.sessionCache) {
        if (this.sessionBytes <= this.SESSION_TARGET_BYTES) break;
        this.sessionBytes -= entry.bytes;
        this.sessionCache.delete(key);
      }
    }

    lookupCache(key) {
      if (!this.settings?.cache?.enabled) return undefined;
      const sessionEntry = this.sessionCache.get(key);
      if (sessionEntry !== undefined) {
        if (Date.now() < sessionEntry.until) return sessionEntry.value;
        this.sessionBytes -= sessionEntry.bytes;
        this.sessionCache.delete(key);
      }
      if (!this.settings || !this.settings.cache || !this.settings.cache.enabled) return undefined;
      const memoryHit = this.memoryCache.get(key);
      if (memoryHit !== undefined) {
        if (this.isExpired(memoryHit)) {
          this.memoryCache.delete(key);
          this.persistentCache.delete(key);
          return undefined;
        }
        if (memoryHit.value == null) {
          this.memoryCache.delete(key);
          this.persistentCache.delete(key);
          return undefined;
        }
        memoryHit.updatedAt = Date.now();
        memoryHit.hits = (memoryHit.hits || 0) + 1;
        this.touchPersistent(key, memoryHit);
        return this.repairCachedCase(key, memoryHit);
      }
      if (!this.persistentCache.has(key)) {
        return undefined;
      }
      const persistentHit = this.persistentCache.get(key);
      if (this.isExpired(persistentHit)) {
        this.persistentCache.delete(key);
        return undefined;
      }
      if (persistentHit.value == null) {
        this.persistentCache.delete(key);
        return undefined;
      }
      persistentHit.updatedAt = Date.now();
      persistentHit.hits = (persistentHit.hits || 0) + 1;
      this.touchPersistent(key, persistentHit);
      this.memoryCache.set(key, persistentHit);
      return this.repairCachedCase(key, persistentHit);
    }

    repairCachedCase(_key, entry) {
      return entry.value;
    }

    isWorthPersisting(sourceText, area) {
      const text = String(sourceText || "");
      if (!text) return false;
      const seen = (this.seenCounts.get(text) || 0) + 1;
      if (this.seenCounts.size >= this.SEEN_COUNTS_MAX) {
        const oldest = this.seenCounts.keys().next().value;
        this.seenCounts.delete(oldest);
      }
      this.seenCounts.set(text, seen);
      if (seen >= 2) return true;
      if (this.EPHEMERAL_AREAS.has(area)) return false;
      if (area === "captions") return true;
      return text.length <= this.IMPORTANT_MAX_LEN;
    }

    _keyText(key) {
      const parts = String(key).split("::");
      return parts.length > 3 ? parts.slice(3).join("::") : "";
    }

    storeCache(key, value, ttlMsOverride, options) {
      if (value == null || !this.settings?.cache?.enabled) return;
      const bytes = this._entryBytes(key, value);
      const priorSession = this.sessionCache.get(key);
      if (priorSession) {
        this.sessionBytes -= priorSession.bytes;
        this.sessionCache.delete(key);
      }
      this.sessionCache.set(key, { value, at: Date.now(), until: Date.now()+Math.min(this.SESSION_TTL_MS,ttlMsOverride || this.settings.cache.ttlMs), bytes });
      this.sessionBytes += bytes;
      this.pruneSessionCache();
      if(options?.sessionOnly)return;
      if (!this.settings || !this.settings.cache || !this.settings.cache.enabled) return;
      const existing = this.persistentCache.get(key);
      const isNegative = value === NEGATIVE_CACHE_SENTINEL;
      if (!existing && !isNegative) {
        const area = options && options.area;
        if (!this.isWorthPersisting(this._keyText(key), area)) return;
      }
      const now = Date.now();
      const entry = {
        value,
        updatedAt: now,
        expiresAt: now + (Number.isFinite(ttlMsOverride) ? ttlMsOverride : this.settings.cache.ttlMs),
        hits: (existing && existing.hits) || 0,
      };
      if (existing) this.persistBytes -= this._entryBytes(key, existing.value);
      this.persistBytes += bytes;
      this.memoryCache.set(key, entry);
      this.persistentCache.set(key, entry);
      if (isNegative) return;
      this.sessionLog.set(key, entry);
      this.logDirty = true;
      this.persistDirty += 1;
      this.schedulePersist();
    }

    touchPersistent(key, entry) {
      if (entry.value === NEGATIVE_CACHE_SENTINEL || this.persistentCache.get(key) !== entry) return;
      this.sessionLog.set(key, entry);
      this.logDirty = true;
    }

    storeNegativeCache(key) {
      this.storeCache(key, NEGATIVE_CACHE_SENTINEL, NEGATIVE_CACHE_TTL_MS);
    }

    prunePersistentCache() {
      if (!ROOT.CacheStore) return;
      const cacheSettings = (this.settings && this.settings.cache) || {};
      this.persistBytes = ROOT.CacheStore.prune(this.persistentCache, cacheSettings.maxBytes);
    }

    schedulePersist() {
      if (this.persistTimer) {
        clearTimeout(this.persistTimer);
      }
      this.persistTimer = setTimeout(() => {
        this.persistTimer = null;
        if (this.persistDirty < this.PERSIST_MIN_DIRTY) return;
        this.writeSessionLog();
      }, this.PERSIST_DEBOUNCE_MS);
    }

    flushPersist() {
      if (this.persistTimer) {
        clearTimeout(this.persistTimer);
        this.persistTimer = null;
      }
      if (this.logDirty) this.writeSessionLog();
    }

    writeSessionLog() {
      this.persistDirty = 0;
      this.logDirty = false;
      if (!this.sessionLog.size || !this.settings?.cache?.enabled || !ROOT.CacheStore) return;
      const key = `${ROOT.CacheStore.LOG_PREFIX}${this.logSession}-${this.logSeq}`;
      const text = ROOT.CacheStore.encodeRows(this.sessionLog);
      void storageLocalSet({ [key]: text });
      if (text.length > CACHE_LOG_ROLL_CHARS) {
        this.logSeq += 1;
        this.sessionLog.clear();
        requestCacheCompaction();
      }
      if (this.persistBytes > (this.settings.cache.maxBytes || 0) * 1.25) this.prunePersistentCache();
    }

    async loadPersistentCache() {
      if (!ROOT.CacheStore) return;
      const { entries, logKeys, legacy } = await ROOT.CacheStore.readAll();
      this.persistentCache.forEach((entry, key) => entries.set(key, entry));
      this.persistentCache = entries;
      this.prunePersistentCache();
      if (legacy || logKeys.length > CACHE_MAX_LOGS) requestCacheCompaction();
    }

    settlePendingWork() {
      const droppedQueue = this.singleQueue.splice(0);
      droppedQueue.forEach((item) => {
        try {
          item.resolve(this.buildResult(null, null, false));
        } catch (_error) {
        }
      });
      const droppedDeferreds = Array.from(this.pendingDeferreds);
      this.pendingDeferreds.clear();
      droppedDeferreds.forEach((deferred) => {
        try {
          deferred.resolve(null);
        } catch (_error) {
        }
      });
    }

    async clearAllCaches() {
      this.cancelRequests();
      this.settlePendingWork();
      this.sessionCache.clear();
      this.fallbackSources.clear();
      this.sessionBytes = 0;
      this.memoryCache.clear();
      this.persistentCache.clear();
      this.persistBytes = 0;
      this.persistDirty = 0;
      this.sessionLog.clear();
      this.logDirty = false;
      this.seenCounts.clear();
      this.pending.clear();
      this.knownOutputs.clear();
      this.failureBackoff.clear();
      if (this.persistTimer) {
        clearTimeout(this.persistTimer);
        this.persistTimer = null;
      }
      if (this.singleQueueTimer) {
        clearTimeout(this.singleQueueTimer);
        this.singleQueueTimer = null;
      }
      if (ROOT.CacheStore) await ROOT.CacheStore.removeAll();
    }

    buildBatches(items, engine) {
      const single=engine?.name==="youdao" && !this.settings.youdao?.batch;
      const maxItems = single ? Math.min(4,this.settings.youdao?.qps||5) : engine?.maxItemsPerRequest || 25;
      const maxChars = engine?.maxCharsPerRequest || 4000;
      const batches = [];
      let current = [];
      let chars = 0;
      items.forEach((item) => {
        const add = item.text.length;
        if (current.length > 0 && (current.length >= maxItems || chars + add > maxChars)) {
          batches.push(current);
          current = [];
          chars = 0;
        }
        current.push(item);
        chars += add;
      });
      if (current.length) {
        batches.push(current);
      }
      return batches;
    }

    async callEngine(engineName, texts, options) {
      const engine = this.engines[engineName];
      if (!engine) {
        return new Array(texts.length).fill(null);
      }
      const engineOptions = {
        sourceLanguage: options.sourceLanguage || "auto",
        targetLanguage: options.targetLanguage || "en",
        priority: options.priority, valid:options.valid, signal:options.valid?.signal,
      };
      if (engineName === "deepl") {
        engineOptions.deeplApiKey = this.settings.deepl.apiKey;
        engineOptions.endpointMode = this.settings.deepl.endpointMode;
      } else if (engineName === "microsoft") {
        engineOptions.microsoftApiKey = this.settings.microsoft?.apiKey || "";
        engineOptions.microsoftRegion = this.settings.microsoft?.region || "";
        engineOptions.microsoftUseAzure = this.settings.microsoft?.useAzure !== false;
      } else if (engineName === "baidu") {
        engineOptions.baiduAppid = this.settings.baidu?.appid || "";
        engineOptions.baiduSecret = this.settings.baidu?.secret || "";
      } else if (engineName === "youdao") {
        engineOptions.youdao=this.settings.youdao;
        engineOptions.onItem=options.onItem;
        engineOptions.youdaoAppKey = this.settings.youdao?.appKey || "";
        engineOptions.youdaoAppSecret = this.settings.youdao?.appSecret || "";
      } else if (engineName === "papago") {
        engineOptions.papagoClientId = this.settings.papago?.clientId || "";
        engineOptions.papagoClientSecret = this.settings.papago?.clientSecret || "";
      }
      if (options.valid?.() === false) throw new Error("Obsolete translation");
      const output = await engine.translate(texts, engineOptions);
      if (!Array.isArray(output)) {
        return new Array(texts.length).fill(null);
      }
      return output;
    }

    async translateBatchWithFallback(engineChain, items, options) {
      const values = items.map(() => null);
      const usedEngine = items.map(() => null);
      let missing = items.map((_,i) => i);
      let threw = false, lastError;
      for (const name of engineChain) {
        if (!missing.length || !options.valid()) break;
        const engine = this.engines[name];
        if (options.auto && this._health(name).cooldownUntil > Date.now()) {
          threw = true;
          continue;
        }
        const start = Date.now();
        let timer, expired = false;
        const controller=new AbortController();
        this.requests.add(controller);
        const valid = () => !expired && !controller.signal.aborted && options.valid();
        valid.signal=controller.signal;
        try {
          const input = missing.map(i => items[i].text);
          const keyless = ["google","microsoft","yandex"].includes(name) && !(name === "microsoft" && this.settings.microsoft.useAzure);
          const timeout = keyless ? 4800 : 18000;
          const output = await Promise.race([
            this.callEngine(name,input,{...options,valid,onItem:(j,raw)=>{
              if(!valid())return;
              const i=missing[j],item=items[i];
              const value=ROOT.Terms.restore(this.postprocessTranslationText(raw,item.text,options),item.values);
              if(!value||value===item.source||values[i])return;
              values[i]=value;usedEngine[i]=name;options.onResult(item,value,name);
            }}),
            new Promise((_,reject) => { timer = setTimeout(() => {
              expired = true;controller.abort();
              reject(Object.assign(new Error("Translation timed out"),{reason:"timeout"}));
            },timeout); })
          ]);
          if (!options.valid()) break;
          if (!Array.isArray(output) || output.length !== input.length) throw new Error("Misaligned translation batch");
          const retry = [];
          let ok = 0;
          missing.forEach((i,j) => {
            const item = items[i];
            if(values[i]){ok++;return;}
            const raw = output[j];
            // Successful no-op results (e.g. borrowed names) do not justify three more requests.
            if (raw == null && engine.reportsErrors && !output.partialFailure && !item.values.length) return;
            const cleaned = typeof raw === "string" && raw.trim() ?
              this.postprocessTranslationText(raw,item.text,options) : null;
            const translation = ROOT.Terms.restore(cleaned, item.values);
            if (!translation || translation === item.source) {
              retry.push(i);
              return;
            }
            ok++;
            values[i] = translation;
            usedEngine[i] = name;
            options.onResult(item, translation, name);
          });
          if (retry.length && (output.partialFailure || retry.some(i => items[i].values.length))) threw = true;
          if (ok || output.partialFailure) this.noteEngineResult(name, !!ok, Date.now()-start);
          missing = retry;
        } catch (error) {
          if (!options.valid()) break;
          missing=missing.filter(i=>!values[i]);
          lastError = error;
          threw = true;
          if (error.reason) engine.lastError = error.reason;
          this.noteEngineResult(name,false,Date.now()-start);
        } finally {
          clearTimeout(timer);this.requests.delete(controller);
          expired = true;
        }
      }
      return {values,usedEngine,threw,lastError};
    }

    async runWithConcurrency(tasks, concurrency) {
      const output = new Array(tasks.length);
      let cursor = 0;
      const workers = Array.from({ length: Math.max(1, concurrency) }, async () => {
        while (true) {
          const index = cursor;
          cursor += 1;
          if (index >= tasks.length) break;
          try { output[index] = await tasks[index](); } catch (e) { console.warn("BTE batch failed",e); }
        }
      });
      await Promise.allSettled(workers);
      return output;
    }

    buildQueueSignature(options) {
      const payload = {
        targetLanguage: options?.targetLanguage || "",
        sourceLanguage: options?.sourceLanguage || "auto",
        area: options?.area || "page", region:options?.region,
        engine: options?.engine || "",
        engineOnly: !!options?.engineOnly,
        skipDictionary: !!options?.skipDictionary,
        skipKnownTranslated: options?.skipKnownTranslated !== false,
      };
      return JSON.stringify(payload);
    }

    enqueueSingleTranslate(text, options) {
      return new Promise((resolve) => {
        this.singleQueue.push({ text, options: options || {}, resolve });
        if (this.singleQueueTimer) return;
        this.singleQueueTimer = setTimeout(() => {
          this.singleQueueTimer = null;
          this.flushSingleQueue().catch((error) => {
            console.warn("BTE single queue flush failed:", error);
          });
        }, this.singleQueueDelayMs);
      });
    }

    async flushSingleQueue() {
      if (!this.singleQueue.length) return;
      const queue = this.singleQueue.splice(0, this.singleQueue.length);
      const grouped = new Map();
      queue.forEach((item) => {
        const signature = this.buildQueueSignature(item.options);
        if (!grouped.has(signature)) {
          grouped.set(signature, { options: item.options, items: [] });
        }
        grouped.get(signature).items.push(item);
      });
      const groupEntries = Array.from(grouped.values());
      await Promise.all(
        groupEntries.map(async (group) => {
          try {
            const texts = group.items.map((item) => item.text);
            const results = await this.translateMany(texts, group.options);
            group.items.forEach((item, index) => {
              item.resolve(results[index] || this.buildResult(null, null, false));
            });
          } catch (error) {
            console.warn("BTE queue group translation failed:", error);
            group.items.forEach((item) => item.resolve(this.buildResult(null, null, false)));
          }
        })
      );
    }

    lookupText(text, options, chain) {
      const lang = options.targetLanguage || this.settings.targetLanguage;
      const source = this.normalizeText(text);
      const hit = (value, engine) => ({result:this.buildResult(value,engine,true)});
      if (!source || !this.settings.enabled) return hit(null,null);
      if (lang === "en" && options.region === "views") {
        const count = source.match(/^([\d.]+)([万亿]?)(?:次播放|播放|观看)$/);
        if (count) {
          const n=Number(count[1])*({"":1,"万":1e4,"亿":1e8})[count[2]];
          if(Number.isFinite(n))return hit(new Intl.NumberFormat("en",{notation:"compact",maximumSignificantDigits:3}).format(n)+(n===1?" view":" views"),"dict");
        }
      }
      if (lang === "en" && options.region === "episodes") {
        const episode = source.match(/^(全|更新至第?)(\d+)集$/);
        if (episode) return hit(episode[1] === "全" ? episode[2]+(episode[2]==="1"?" episode":" episodes") : "Up to Ep. "+episode[2],"dict");
      }
      const fixed=ROOT.Regions.groups.interface.includes(options.region) && !["ads","tab","creatorPages"].includes(options.region);
      if(fixed){
        if(options.region==="playerMenu" && lang==="en"){
          const label=englishPlayerLabel(source);
          if(label)return hit(label,"dict");
        }
        if(options.region==="categories" && lang==="en"){
          const pages=source.match(/^共\s*(\d+)\s*页\s*[/／]\s*(\d+)\s*个[，,]\s*跳至$/);
          if(pages)return hit(pages[2]+" results · "+pages[1]+" pages · Go to","dict");
          const decade=source.match(/^(\d{4})年代$/);
          if(decade)return hit(decade[1]+"s","dict");
          const label=({
            "更多":"More","全部分区":"All categories","全部频道":"All channels","分区":"Categories","番剧":"Anime",
            "国创":"Donghua","动画":"Animation","漫画":"Comics","纪录片":"Docs","电影":"Movies","电视剧":"TV",
            "综艺":"Variety","游戏":"Gaming","鬼畜":"Remixes","音乐":"Music","舞蹈":"Dance","影视":"Film & TV",
            "娱乐":"Entertainment","知识":"Knowledge","科技":"Tech","数码":"Digital","资讯":"News","美食":"Food",
            "汽车":"Cars","时尚":"Fashion","美妆":"Beauty","动物圈":"Animals","动物":"Animals","萌宠":"Pets",
            "生活":"Lifestyle","搞笑":"Comedy","运动":"Sports","体育":"Sports","旅游":"Travel","旅行":"Travel",
            "户外":"Outdoors","绘画":"Art","手工":"Crafts","健身":"Fitness","三农":"Rural life","家装房产":"Home",
            "亲子":"Parenting","健康":"Health","情感":"Relationships","兴趣生活":"Hobbies","生活经验":"Life tips",
            "公益":"Charity","小剧场":"Short dramas","短剧":"Short dramas","电竞":"Esports","虚拟UP主":"VTubers",
            "人工智能":"AI","科学":"Science","人文历史":"History","时尚美妆":"Beauty","科技数码":"Tech","校园":"Campus",
            "舞台":"Stage","国创区":"Donghua","单机游戏":"PC & console","网络游戏":"Online games","手机游戏":"Mobile games",
            "桌游棋牌":"Tabletop","绘画手书":"Art","日常":"Daily life","穿搭":"Style","职业职场":"Careers","社科法律心理":"Society"
          })[source.replace(/\s+/g,"")];
          if(typeof label==="string")return hit(label,"dict");
        }
        if(options.region==="danmakuHeader" && lang==="en" && /^(弹幕列表|彈幕列表)/.test(source))
          return hit(source.replace(/^(弹幕列表|彈幕列表)/,"Danmaku list"),"dict");
        const special=lang==="en" && ({
          "订阅":options.region==="navigation"?"Subscriptions":"Subscribe",
          "订阅合集":"Subscribe","订阅本合集":"Subscribe","已订阅合集":"Subscribed","取消订阅合集":"Unsubscribe","收藏合集":"Save","直播":"Live","消息":"Inbox","我的消息":"Inbox","发消息":"Message",
          "个人中心":"Profile","我的收藏":"Saved","播放历史":"History","稍后再看":"Watch later"
        })[source];
        if(typeof special==="string") return hit(special,"dict");
        return hit(this.getDictionaryTranslation(source)?.trim()||null,"dict");
      }
      if(!this.termCache.has(lang)){
        const packs=(this.settings.packs||[]).filter(p=>p.enabled&&p.lang===lang).reverse().map(p=>p.text);
        this.termCache.set(lang,ROOT.Terms.compile([...packs,this.settings.glossary?.[lang]].join("\n")));
      }
      const glossary = this.termCache.get(lang);
      if (glossary.terms.has(source)) return hit(glossary.terms.get(source),"glossary");
      const item = ROOT.Terms.prepare(source, glossary, options.region === "mention");
      if (item.local) return hit(item.local,"local");
      if (!item.values.length) {
        if (lang === "en" && !options.skipDictionary && ["home","related","video","search","collectionTitle"].includes(options.region)
            && typeof enMediaTitles !== "undefined" && Object.hasOwn(enMediaTitles,source)) {
          return hit(enMediaTitles[source],"dict");
        }
        const local = this.localAnswer(source,lang,options.area);
        if (local) return hit(local,"local");
        const prose = ROOT.Regions.groups.content.includes(options.region) || ["inputPreview","suggestions"].includes(options.region) || options.area === "captions" || options.area === "comments" ||
          ["home","video","description","related","search","dynamic","article","episodes","uploader","username"].includes(options.region);
        if (!options.skipDictionary && !prose) {
          const dict = this.getDictionaryTranslation(source);
          if (dict) return hit(dict,"dict");
        }
        const name = ["inputPreview","selection"].includes(options.area) ? null : this.officialName(source);
        if (name) return hit(name,"names");
      }
      if (options.skipKnownTranslated !== false && this.isKnownTranslated(source,lang)) return hit(null,"known");
      // Protected values are restored per caller. Never persist them in shared translation logs.
      const src = (options.sourceLanguage || "auto") + (options.titleCase ? "-tag" : "");
      const cacheSource=item.values.length?JSON.stringify([source,item.body,item.values]):source;
      const keyFor = name => this.buildKey(name,src+(item.values.length?"-protected":""),lang,cacheSource);
      if (!["inputPreview","selection"].includes(options.area)) {
        const choices = (options.engine || this.settings.engine) === "auto" ? chain : chain.slice(0,1);
        // Only reuse a fallback actually used for this manual choice, not an unrelated Auto result.
        const previous = !options.engineOnly && this.fallbackSources?.get(keyFor(chain[0]));
        if (previous && chain.includes(previous) && !choices.includes(previous)) choices.push(previous);
        for (const engine of choices) {
          const cached = this.lookupCache(keyFor(engine));
          if (cached !== undefined) return hit(cached === NEGATIVE_CACHE_SENTINEL ? null : cached, engine);
        }
      }
      return {source, text:item.body, values:item.values, keyFor};
    }

    peekCached(text, options = {}) {
      if (!this.settings?.enabled) return this.buildResult(null,null,false);
      return this.lookupText(text,options,this.resolveEngineChain(this.settings,options)).result ||
        this.buildResult(null,null,false);
    }

    async translate(text, options) {
      await this.initialize();
      return this.enqueueSingleTranslate(text, options);
    }

    isSubFrame() {
      try {
        return window.top !== window.self;
      } catch (_error) {
        return true;
      }
    }

    ensurePersistentCache() {
      if (!this.persistentLoad) this.persistentLoad = this.loadPersistentCache().catch(() => {});
      return this.persistentLoad;
    }

    async translateMany(texts, options = {}) {
      const gen = this.generation;
      await this.initialize();
      const settings = this.settings;
      const valid = () => gen === this.generation && settings.enabled && options.valid?.() !== false &&
        (options.area !== "captions" || settings.areas.captions || options.region === "captions");
      const results = texts.map(() => this.buildResult(null,null,false));
      if (!valid()) return results;
      if (settings.cache.enabled) {
        await Promise.race([this.ensurePersistentCache(), new Promise(resolve => setTimeout(resolve,120))]);
      }
      if (!valid()) return results;
      const lang = options.targetLanguage || settings.targetLanguage;
      const chain = this.resolveEngineChain(settings, options);
      const primary = chain[0];
      const auto = (options.engine || settings.engine) === "auto";
      const fresh = [], waits = [];
      const publish = (i, result) => {
        if (!valid() || !result) return;
        results[i] = result;
        if (result.translation) {
          this.rememberKnownTranslated(result.translation,lang);
          try { options.onPartial?.({source:texts[i],translation:result.translation,engine:result.engine}); }
          catch(e) { console.warn("BTE render failed", e); }
        }
      };
      texts.forEach((text,i) => {
        const item = this.lookupText(text,options,chain);
        if (item.result) return publish(i,item.result);
        if (!primary) {
          const selected = options.engine || settings.engine;
          this.engineStatus = { selected, active:null, ok:false, reason:"missing-credentials", at:Date.now() };
          this.notifyStatus("error");
          return;
        }
        const id = JSON.stringify([item.keyFor(primary),chain,options.region || options.area,options.scope,item.values]);
        if (this.isBackingOff(id)) return;
        if (!this.pending.has(id)) {
          const deferred = createDeferred();
          this.pendingDeferreds.add(deferred);
          const promise = deferred.promise.finally(() => {
            if (this.pending.get(id) === promise) this.pending.delete(id);
            this.pendingDeferreds.delete(deferred);
          });
          this.pending.set(id,promise);
          fresh.push({...item,id,deferred});
        }
        waits.push(this.pending.get(id).then(result => publish(i,result)));
      });
      if (fresh.length) {
        const onResult = (item,value,name) => {
          if (!valid()) return;
          if (!["inputPreview","selection"].includes(options.area)) this.storeCache(item.keyFor(name),value,undefined,{area:options.area,sessionOnly:item.values.length>0});
          if (settings.cache.enabled && !auto && name !== primary && !["inputPreview","selection"].includes(options.area)) {
            this.fallbackSources.set(item.keyFor(primary),name);
            if (this.fallbackSources.size > 512) this.fallbackSources.delete(this.fallbackSources.keys().next().value);
          }
          this.failureBackoff.delete(item.id);
          item.deferred.resolve(this.buildResult(value,name,false));
        };
        const tasks = this.buildBatches(fresh,this.engines[primary]).map(batch => async () => {
          if (!valid()) { batch.forEach(item=>item.deferred.resolve(null)); return; }
          const start = Date.now();
          try {
            const out = await this.translateBatchWithFallback(chain,batch,{
              ...options, targetLanguage:lang, auto, valid, onResult
            });
            if (!valid()) return;
            this._recordBatchDuration(Date.now()-start);
            const ok = out.values.some(Boolean);
            this._recordEngineStatus(primary,out.usedEngine,ok,out.threw);
            this.notifyStatus(ok || !out.threw ? "ok" : "error");
            batch.forEach((item,index) => {
              if (out.values[index]) return;
              if (out.threw || item.values.length) this.noteFailure(item.id);
              else if (!["inputPreview","selection"].includes(options.area)) this.storeNegativeCache(item.keyFor(primary));
            });
          } finally { batch.forEach(item => item.deferred.resolve(null)); }
        });
        const busyTimer = setTimeout(() => { if (valid()) this.notifyStatus("busy"); },850);
        try {
          await this.runWithConcurrency(tasks,primary === "deepl" ? 2 : this.maxConcurrentBatches);
          this._adaptConcurrency();
        } finally {
          clearTimeout(busyTimer);
          if (!valid() && gen===this.generation) this.notifyStatus("ok");
          fresh.forEach(item => item.deferred.resolve(null));
        }
      }
      await Promise.all(waits);
      return results;
    }

    _recordBatchDuration(ms) {
      this._batchDurationSamples.push(ms);
      if (this._batchDurationSamples.length > 10) {
        this._batchDurationSamples.shift();
      }
    }

    _adaptConcurrency() {
      const samples = this._batchDurationSamples;
      if (samples.length < 3) return;
      const avg = samples.reduce((a, b) => a + b, 0) / samples.length;
      if (avg < 400 && this.maxConcurrentBatches < 6) {
        this.maxConcurrentBatches = Math.min(6, this.maxConcurrentBatches + 1);
      } else if (avg > 1200 && this.maxConcurrentBatches > 1) {
        this.maxConcurrentBatches = Math.max(1, this.maxConcurrentBatches - 1);
      }
    }
  }

  ROOT.TranslationManager = TranslationManager;
})();
