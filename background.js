if (typeof importScripts === "function" && typeof window === "undefined") {
  try {
    importScripts("settings/Regions.js", "settings/Settings.js", "translation/cacheStore.js");
  } catch (_error) {
  }
}

const activeFetches = new Map();
// One quota gate per worker, shared by popup, tabs and frames. No credentials in the queue.
let youdaoActive=0, nextYoudao=0;
async function acquireYoudao(quota,signal){
  const gap=Math.max(10,Math.min(2000,Number(quota?.gap)||200));
  const limit=Math.max(1,Math.min(12,Number(quota?.limit)||1));
  for(;;){
    signal.throwIfAborted();
    const wait=nextYoudao-Date.now();
    if(wait<=0 && youdaoActive<limit){
      nextYoudao=Date.now()+gap;youdaoActive++;
      return ()=>{youdaoActive--};
    }
    await new Promise(resolve=>setTimeout(resolve,Math.max(20,wait)));
  }
}
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const key=[sender?.tab?.id,sender?.frameId,sender?.documentId,message?.payload?.requestId].join("/");
  if(message?.type==="bte:abort" && sender?.id===chrome.runtime.id){
    activeFetches.get(key)?.abort();sendResponse({ok:true});return false;
  }
  if (!message || message.type !== "bte:bgFetch" || !message.payload) {
    return false;
  }
  if (sender && sender.id && sender.id !== chrome.runtime.id) {
    return false;
  }

  const payload = message.payload;
  const url = String(payload.url || "");
  if (!url) {
    sendResponse({ ok: false, error: "Missing URL" });
    return true;
  }

  // A hung request would otherwise keep the content script's callback (and the engine queue
  // behind it) waiting forever.
  const controller = typeof AbortController === "function" ? new AbortController() : null;
  if(payload.requestId)activeFetches.set(key,controller);
  const timeoutMs = Math.min(30000, Math.max(1000, Number(payload.timeoutMs) || 15000));
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  const init = {
    method: payload.method || "GET",
    headers: payload.headers || {},
    body: payload.body,
    credentials: payload.credentials || "omit",
    redirect: "follow",
  };
  if (controller) init.signal = controller.signal;

  let release;
  Promise.resolve().then(async()=>{
    if(url.startsWith("https://openapi.youdao.com/"))release=await acquireYoudao(payload.quota,controller.signal);
    return fetch(url,init);
  })
    .then(async (response) => {
      const text = await response.text();
      sendResponse({
        ok: response.ok,
        status: response.status,
        statusText: response.statusText,
        text,
      });
    })
    .catch((error) => {
      sendResponse({
        ok: false,
        status: 0,
        statusText: "Network Error",
        error: String(error),
      });
    })
    .finally(() => {
      release?.();
      if(payload.requestId)activeFetches.delete(key);
      if (timer) clearTimeout(timer);
    });

  return true;
});

const SETTINGS_KEY = "bteSettingsV2";
// Serialize shortcuts and popup edits through a single queue, reading fresh state on each commit.
let writeTail = Promise.resolve();
function commitSettings(patch) {
  const task = writeTail.then(() => new globalThis.BTE.SettingsManager().commit(patch));
  writeTail = task.catch(() => {});
  return task;
}
chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type !== "bte:save") return false;
  if (sender.id !== chrome.runtime.id || sender.url !== chrome.runtime.getURL("popup.html")) return false;
  commitSettings(message.patch).then(() => respond({ok:true}), err => respond({ok:false, error:String(err)}));
  return true;
});
chrome.commands?.onCommand?.addListener((command) => {
  if (command === "toggle-translation") {
    commitSettings(s => ({enabled: !s.enabled})).catch(err => console.warn("BTE shortcut", err));
  }
});

let cacheCompaction = null;
chrome.runtime.onMessage.addListener((message, sender) => {
  if (!message || message.type !== "bte:cacheCompact") return false;
  if (sender && sender.id && sender.id !== chrome.runtime.id) return false;
  const host = typeof window !== "undefined" ? window : globalThis;
  const store = host.BTE && host.BTE.CacheStore;
  if (store && !cacheCompaction) {
    cacheCompaction = new Promise((resolve) => chrome.storage.sync.get(SETTINGS_KEY, resolve))
      .then((data) => {
        const cache = data && data[SETTINGS_KEY] && data[SETTINGS_KEY].cache;
        return store.compact(cache && cache.maxBytes);
      })
      .catch(() => {})
      .finally(() => {
        cacheCompaction = null;
      });
  }
  return false;
});

// After an update, pages that were already open lost their connection to the extension:
// load the new version into them so they keep translating without a reload.
if (chrome.runtime.onInstalled && chrome.scripting && chrome.scripting.executeScript) {
  chrome.runtime.onInstalled.addListener((details) => {
    if (details.reason !== "update") return;
    const scripts = (chrome.runtime.getManifest().content_scripts || []).find((cs) => !cs.world || cs.world === "ISOLATED");
    if (!scripts) return;
    chrome.tabs.query({ url: ["*://*.bilibili.com/*", "*://bilibili.com/*"] }, (tabs) => {
      if (chrome.runtime.lastError || !tabs) return;
      tabs.forEach((tab) => {
        if (tab.discarded) return;
        chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: scripts.js }).catch(() => {});
      });
    });
  });
}
