(function () {
  const host = typeof window === "undefined" ? globalThis : window;
  const ROOT = (host.BTE = host.BTE || {});
  // The order is also the display order. A region has exactly one source of truth.
  const groups = {
    content: ["home", "video", "description", "related", "search", "suggestions", "comments",
      "replies", "dynamic", "article", "episodes", "tags", "danmaku", "captions"],
    people: ["uploader", "username", "mention", "signature", "badge", "location"],
    metadata: ["published", "date", "relative", "duration", "views", "actions", "followers"],
    interface: ["navigation", "categories", "sidebar", "controls", "playerMenu", "tips",
      "notifications", "creatorPages", "tab", "ads", "other"],
  };
  const keys = Object.values(groups).flat();
  groups.searchTools = ["inputPreview","suggestions"];
  groups.content = groups.content.filter(k=>k!=="suggestions");
  keys.push("inputPreview","collectionTitle","danmakuHeader");
  groups.content.splice(groups.content.indexOf("episodes"),0,"collectionTitle");
  groups.interface.splice(groups.interface.indexOf("playerMenu")+1,0,"danmakuHeader");
  const modes = ["original", "translated", "both", "hover", "compare"];
  const readable = new Set(groups.content.slice(0, -2));
  const extras = new Set(["navigation", "categories", "sidebar", "other","danmaku"]);
  const presets = ["content", "full", "immersion"];
  const family = (key) => (key === "replies" ? "comments" :
    ["comments", "dynamic", "danmaku", "captions"].includes(key) ? key : "page");

  function preset(name) {
    return Object.fromEntries(keys.map((key) => {
      const active = !["suggestions","inputPreview"].includes(key) && (name === "full" || readable.has(key) || (name === "immersion" && extras.has(key)));
      return [key, active ? "translated" : "original"];
    }));
  }

  function upgrade(scope) {
    if(!scope)return;
    if(!scope.collectionTitle)scope.collectionTitle=scope.episodes || "original";
    if(!scope.danmakuHeader)scope.danmakuHeader=scope.controls || "original";
  }
  function normalize(settings, legacy) {
    if(settings.regions?.episodes)upgrade(settings.regions);
    for(const plan of settings.plans||[])upgrade(plan.regions);
    const regions = preset("content");
    const input = settings.regions || {};
    for (const key of keys) {
      if (modes.includes(input[key])) regions[key] = input[key];
      else if (legacy) {
        const group = key === "creatorPages" ? key : family(key);
        if (settings.areas[group] === false) regions[key] = "original";
        else if (readable.has(key) || extras.has(key) || ["captions","danmaku","creatorPages"].includes(key)) {
          regions[key] = settings.bilingual[group] === "off" ? "translated" : "both";
        }
      }
    }
    // Browser tab titles do not receive mouse events and cannot contain a second line.
    if (!["original","translated"].includes(regions.tab)) regions.tab = "translated";
    for(const key of keys) if(!allowed(key).includes(regions[key])) regions[key]=regions[key]==="hover"?"original":"translated";
    settings.regions = regions;
    for (const key of Object.keys(settings.areas)) {
      const mode = regions[key === "page" ? "other" : key];
      settings.areas[key] = mode === "translated" || mode === "compare" || mode === "both";
    }
    settings.areas.creatorPages = regions.creatorPages !== "original";
    for (const group of Object.keys(settings.bilingual)) {
      const both = keys.some(k => family(k) === group && regions[k] === "both");
      settings.bilingual[group] = both ? (settings.bilingual[group] === "sideBySide" ? "sideBySide" : "stacked") : "off";
    }
  }
  function allowed(key) {
    if (groups.metadata.includes(key) || ["tab","inputPreview"].includes(key)) return modes.slice(0,2);
    if(key==="suggestions")return modes.slice(0,2).concat("hover");
    return groups.content.includes(key) ? modes : modes.filter(v=>v!=="both");
  }
  ROOT.Regions = { allowed, groups, keys, modes, presets, preset, family, normalize };
})();
