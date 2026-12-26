(function () {
  const ROOT = (window.BTE = window.BTE || {});

  const API_URL = "https://openapi.youdao.com/api";

  function parseJsonSafe(text) {
    try {
      return text ? JSON.parse(text) : null;
    } catch (_error) {
      return null;
    }
  }


  async function sha256Hex(str) {
    if (!globalThis.crypto || !globalThis.crypto.subtle) {
      throw new Error("SubtleCrypto unavailable (insecure context)");
    }
    const data = new TextEncoder().encode(str);
    const buf = await globalThis.crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }

  function truncateInput(q) {
    const chars = Array.from(q);
    const len = chars.length;
    if (len <= 20) return q;
    return chars.slice(0, 10).join("") + len + chars.slice(len - 10).join("");
  }

  class YoudaoEngine {
    constructor() {
      this.name = "youdao";
      this.maxItemsPerRequest = 12;
      this.maxCharsPerRequest = 1500;
      this.baseIntervalMs = 120;
      this.minIntervalMs = 120;
      this.maxIntervalMs = 2000;
      this.consecutiveFailures = 0;
      this.lastRequestAt = 0;
      this.lastError = null;
    }

    noteRateLimited() {
      this.maxConcurrent=1;
      (ROOT.RateGovernor || {}).rateLimited?.(this);
    }

    noteSuccess() {
      this.maxConcurrent=Math.min(this.limit,this.maxConcurrent+1);
      (ROOT.RateGovernor || {}).success?.(this);
    }

    schedule(task, priority, valid) {
      return ROOT.RateGovernor.schedule(this, task, priority, valid);
    }

    async request(url, init) {
      return ROOT.transport(url,{...init,quota:{gap:this.minIntervalMs,limit:this.maxConcurrent}},7500);
    }

    toYoudaoLang(lang) {
      const lower = String(lang || "").toLowerCase().trim();
      if (!lower || lower === "auto" || lower === "auto-detect") return "auto";
      const map = {
        zh: "zh-CHS", "zh-cn": "zh-CHS", "zh-hans": "zh-CHS", "zh-hant": "zh-CHT", "zh-tw": "zh-CHT",
        en: "en", ja: "ja", fr: "fr", ru: "ru", vi: "vi", id: "id", ko: "ko",
        es: "es", de: "de", pt: "pt", it: "it",
      };
      return map[lower] || lower.split("-")[0];
    }

    configure(cfg={}) {
      const gap=Math.ceil(1000/Math.min(100,Math.max(1,Number(cfg.qps)||5)));
      if(this.baseIntervalMs!==gap){
        this.baseIntervalMs=gap;
        this.minIntervalMs=this.consecutiveFailures?Math.max(gap,this.minIntervalMs):gap;
      }
      this.limit=Math.min(12,Math.max(1,Math.floor(Number(cfg.concurrency)||3)));
      this.maxConcurrent=this.consecutiveFailures?1:this.limit;
      this.reserveSlots=0;
    }

    async translate(texts, options) {
      if (!Array.isArray(texts) || texts.length === 0) return [];
      const appKey = String(options?.youdaoAppKey || "").trim();
      const appSecret = String(options?.youdaoAppSecret || "").trim();
      if (!appKey || !appSecret) {
        this.lastError = "missing-credentials";
        return new Array(texts.length).fill(null);
      }
      this.lastError = null;
      const from = this.toYoudaoLang(options?.sourceLanguage);
      const to = this.toYoudaoLang(options?.targetLanguage) || "en";
      this.configure(options.youdao);
      const ctx = {signal:options.signal, appKey, appSecret, from, to };
      if(options.youdao?.batch) {
        return this.schedule(()=>this.translateBatch(texts,ctx),options.priority,options.valid);
      }
      const priority = options?.priority;
      const settled = await Promise.allSettled(
        texts.map((text,i) => this.schedule(async()=>{
          const value=await this.translateSingle(String(text),ctx);
          if(value && options.valid?.()!==false)options.onItem?.(i,value);
          return value;
        },priority,options.valid))
      );
      return ROOT.fromSettledResults(settled);
    }

    async translateBatch(texts,ctx){
      const salt=globalThis.crypto.randomUUID(),curtime=String(Math.floor(Date.now()/1000));
      const sign=await sha256Hex(ctx.appKey+truncateInput(texts.join(""))+salt+curtime+ctx.appSecret);
      const body=new URLSearchParams({from:ctx.from,to:ctx.to,appKey:ctx.appKey,salt,curtime,sign,signType:"v3",detectLevel:"1"});
      texts.forEach(t=>body.append("q",t));
      const res=await this.request("https://openapi.youdao.com/v2/api",{
        method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},
        body:body.toString(),credentials:"omit",signal:ctx.signal});
      const data=parseJsonSafe(res.text);
      const code=String(data?.errorCode??res.status);
      if(!res.ok || code!=="0" || !Array.isArray(data.translateResults)){
        this.lastError=code;
        if(res.status===429 || ["411","412","304"].includes(code))this.noteRateLimited();
        throw Error("Youdao batch "+code);
      }
      const byQuery=new Map();
      for(const result of data.translateResults){
        if(typeof result?.translation==="string" && result.translation.trim())
          byQuery.set(result.query,result.translation.trim());
      }
      const errors=new Set(data.errorIndex||[]);
      const out=texts.map((q,i)=>errors.has(i)?null:byQuery.get(q)||null);
      if(out.includes(null))out.partialFailure=true;
      if(!out.some(Boolean))throw Error("No matching Youdao results");
      this.noteSuccess();
      return out;
    }

    async translateSingle(text, ctx) {
      const q = text;
      if (!q.trim()) return null;
      const salt = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
      const curtime = String(Math.round(Date.now() / 1000));
      const sign = await sha256Hex(ctx.appKey + truncateInput(q) + salt + curtime + ctx.appSecret);
      const body = new URLSearchParams({
        q,
        from: ctx.from,
        to: ctx.to,
        appKey: ctx.appKey,
        salt,
        sign,
        signType: "v3",
        curtime,
      });
      const res = await this.request(API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: body.toString(),signal:ctx.signal,
        credentials: "omit",
      });
      const data = parseJsonSafe(res.text);
      const code = data ? String(data.errorCode) : "";
      if (!data || code !== "0") {
        this.lastError = code || `http-${res.status}`;
        if (res.status===429 || code === "411" || code === "412" || code === "304") {
          this.noteRateLimited();
        }
        throw new Error(`Youdao error ${code || res.status}`);
      }
      const translation = Array.isArray(data.translation) ? data.translation.join("\n").trim() : "";
      this.noteSuccess();
      return translation && translation !== q.trim() ? translation : null;
    }
  }

  ROOT.YoudaoEngine = YoudaoEngine;
})();
